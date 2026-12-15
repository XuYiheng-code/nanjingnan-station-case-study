"""Real SQLite fixtures: deterministic response proof, isolation and drain guards.

These are explicitly synthetic tests and never make model requests.
"""
import json
import sqlite3
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.config import Config
from app.models.project import ProjectManager
from app.services.graph_builder import GraphBuilderService
from app.services.local_graph import LocalGraphClient
from app.services.policy_workflow import PolicyRuntime
from app.services.response_graph import build_response_graph, ResponseGraphConflict
from app.services.simulation_manager import SimulationManager
from app.services.simulation_runner import AgentAction, SimulationRunner
from app.services.zep_graph_memory_updater import AgentActivity, ZepGraphMemoryManager
from app.utils.zep_lifecycle import register_graph_reader, unregister_graph_reader


@pytest.fixture
def response_fixture(monkeypatch):
    monkeypatch.setattr(Config, 'GRAPH_BACKEND', 'local')
    sim = 'sim_abcdef123456'; graph = 'rungraph-test'; source = 'materials-test'
    state = SimpleNamespace(simulation_id=sim, graph_id=graph, project_id='proj-test')
    monkeypatch.setattr(SimulationManager, 'get_simulation', lambda self, _: state)
    monkeypatch.setattr(ProjectManager, 'get_project', lambda _: SimpleNamespace(graph_id=source))
    monkeypatch.setattr(ZepGraphMemoryManager, 'get_updater', lambda _: None)
    store = LocalGraphClient().graph.store
    client = LocalGraphClient(); client.graph.create(graph); client.graph.create(source)
    g = store.get('graph', graph)
    g['ontology'] = {'entities': {'Participant': '角色'}, 'edges': [], 'edge_schema': {}}
    store.put('graph', graph, graph, g)
    agents = [{'agent_id': i, 'entity_uuid': 'run-node-'+str(i), 'entity_name': '角色'+str(i), 'entity_type': 'Participant'} for i in range(4)]
    for a in agents:
        node = {'uuid_': a['entity_uuid'], 'name': a['entity_name'], 'labels': ['Participant'],
                'summary': '原材料摘要', 'attributes': {'is_actor': True}, 'created_at': 'original'}
        store.put('node', node['uuid_'], graph, node)
    path = Path(Config.OASIS_SIMULATION_DATA_DIR)/sim; path.mkdir(parents=True)
    config = {'graph_id': graph, 'agent_configs': agents}
    (path/'simulation_config.json').write_text(json.dumps(config))
    (path/'experiment.json').write_text('{}')
    run = {'simulation_id': sim, 'runner_status': 'stopped', 'twitter_completed': True, 'reddit_completed': True,
           'twitter_current_round': 2, 'reddit_current_round': 2, 'process_pid': None}
    (path/'run_state.json').write_text(json.dumps(run))
    actions = []
    for platform, pairs in [('twitter', [(1, 0), (0, 2)]), ('reddit', [(1, 0), (0, 2), (2, 0), (3, 0), (2, 0), (0, 0)])]:
        with sqlite3.connect(path/(platform+'_simulation.db')) as db:
            db.execute('CREATE TABLE user(user_id INTEGER,agent_id INTEGER)')
            db.execute('CREATE TABLE post(post_id INTEGER,user_id INTEGER,original_post_id INTEGER,content TEXT,quote_content TEXT)')
            db.execute('CREATE TABLE comment(comment_id INTEGER,post_id INTEGER,user_id INTEGER,content TEXT)')
            db.execute('CREATE TABLE trace(user_id INTEGER,action TEXT,info TEXT)')
            db.executemany('INSERT INTO user VALUES(?,?)', [(10+i, i) for i in range(4)])
            db.executemany('INSERT INTO post VALUES(?,?,?,?,?)', [(1,10,None,'【研究者实验设定，非历史事实】',None),
                (2,10,None,'角色0的真实帖子',None), (3,12,1,'【研究者实验设定，根帖不可误用】','角色2的实际引用发言')])
            for index, (actor, target) in enumerate(pairs, 1):
                post_id = 1 if platform == 'reddit' and index == 5 else 2 if target == 0 else 3
                quote = f'{platform}回复{index}，这是完整原文。'
                if platform == 'twitter':
                    info = {'quoted_id': post_id, 'new_post_id': 20+index}
                    db.execute('INSERT INTO post VALUES(?,?,?,?,?)', (20+index,10+actor,1,'根帖文本',quote))
                    args = {**info, 'quote_content': quote, 'original_author_id': 99, 'original_content': '错误缓存'}
                    typ = 'QUOTE_POST'
                else:
                    info = {'comment_id': index, 'content': quote}
                    db.execute('INSERT INTO comment VALUES(?,?,?,?)', (index,post_id,10+actor,quote))
                    args = {**info, 'post_author_id': 99, 'post_content': '错误缓存'}
                    typ = 'CREATE_COMMENT'
                trace = db.execute('INSERT INTO trace VALUES(?,?,?)', (10+actor,typ.lower(),json.dumps(info))).lastrowid
                args['trace_rowid'] = trace
                action = AgentAction(2,'time-'+platform+str(index),platform,actor,'实际昵称'+str(actor),typ,args)
                actions.append(action)
                text = AgentActivity(platform,actor,action.agent_name,typ,args,2,action.timestamp).to_episode_text()
                # One stored batch has the header but a truncated reply. Its
                # complete evidence must be recovered from the actual database.
                if platform == 'reddit' and index == 4:
                    text = text.split(': ',1)[0]+': 截断片段'
                ep = {'uuid_': 'memory-'+platform+str(index), 'graph_id': graph, 'processed': True, 'data': text, 'created_at': 'fixture-time',
                      'metadata': {'source': 'policy_simulation', 'simulation_id': sim}}
                store.put('episode',ep['uuid_'],graph,ep)
    monkeypatch.setattr(SimulationRunner,'get_all_actions',lambda _:actions)
    monkeypatch.setattr(SimulationManager,'get_simulation_config',lambda self, _: config)
    return SimpleNamespace(sim=sim, graph=graph, source=source, state=state, store=store, path=path,
                           config=config, actions=actions, run=run)


def test_six_database_verified_edges_export_full_quotes_and_are_idempotent(response_fixture):
    f = response_fixture
    original_source = f.store.get('graph',f.source); original_nodes = f.store.all('node',f.graph)
    result = build_response_graph(f.sim)
    assert result['edge_count'] == 6
    assert result['excluded'] == {'self_responses': 1, 'researcher_condition_responses': 1}
    assert result['review_status'] == 'action_verified'
    first_edges = f.store.all('edge',f.graph)
    assert build_response_graph(f.sim)['edge_ids'] == result['edge_ids']
    assert f.store.all('edge',f.graph) == first_edges
    assert f.store.all('node',f.graph) == original_nodes and f.store.get('graph',f.source) == original_source
    assert f.store.all('edge',f.source) == []
    exported = GraphBuilderService().get_graph_data(f.graph)
    for edge in exported['edges']:
        attrs = edge['attributes']; source = exported['source_episodes'][attrs['source_id']]
        assert attrs['source_quote'] in source['text']
        assert attrs['review_status'] == 'action_verified' and attrs['provenance_method'] == 'deterministic_action_evidence'
        assert attrs['data_status'] == 'simulated'
    # quote-of-quote targets the actually quoted author (2), not the root author (0).
    assert any(e['attributes']['platform']=='twitter' and e['attributes']['target_actor_id']==2 for e in first_edges)
    dedicated = [e for e in f.store.all('episode',f.graph) if e['metadata']['source']=='deterministic_action_evidence']
    assert len(dedicated)==1 and dedicated[0]['processed'] is True
    assert dedicated[0]['metadata']['review_status']=='action_verified'


@pytest.mark.parametrize('guard',['pending_episode','pending_batch','updater','reader','persisted_report','active_run','live_pid','incomplete_rounds','material_graph','foreign_uuid','non_actor','changed_quote'])
def test_refuses_pending_leases_foreign_nodes_or_unverified_content(response_fixture,monkeypatch,guard):
    f=response_fixture
    if guard=='pending_episode':
        e=f.store.all('episode',f.graph)[0];e['processed']=False;f.store.put('episode',e['uuid_'],f.graph,e)
    elif guard=='pending_batch':
        f.store.put('batch','pending',f.graph,{'batch_id':'pending','graph_id':f.graph,'status':'processing','metadata':{'simulation_id':f.sim}})
    elif guard=='updater':monkeypatch.setattr(ZepGraphMemoryManager,'get_updater',lambda _:object())
    elif guard=='reader':register_graph_reader(f.graph,'report-test')
    elif guard=='persisted_report':
        from app.services.report_agent import ReportManager, ReportStatus
        monkeypatch.setattr(ReportManager,'list_reports',lambda **_: [SimpleNamespace(graph_id=f.graph,status=ReportStatus.GENERATING)])
    elif guard=='active_run':
        f.run['runner_status']='stopping';(f.path/'run_state.json').write_text(json.dumps(f.run))
    elif guard=='live_pid':
        f.run['process_pid']=12345;(f.path/'run_state.json').write_text(json.dumps(f.run))
        monkeypatch.setattr('app.services.response_graph.os.kill',lambda *args:None)
    elif guard=='incomplete_rounds':
        (f.path/'experiment.json').write_text(json.dumps({'rounds':3}))
    elif guard=='material_graph':f.state.graph_id=f.source
    elif guard=='foreign_uuid':
        f.config['agent_configs'][0]['entity_uuid']='source-node';(f.path/'simulation_config.json').write_text(json.dumps(f.config))
    elif guard=='non_actor':
        node=f.store.get('node','run-node-0');node['attributes']['is_actor']=False;f.store.put('node',node['uuid_'],f.graph,node)
    elif guard=='changed_quote':f.actions[0].action_args['quote_content']='编造回复'
    try:
        with pytest.raises(ResponseGraphConflict):build_response_graph(f.sim)
        assert f.store.all('edge',f.graph)==[] and 'RESPONDS_TO' not in f.store.get('graph',f.graph)['ontology']['edges']
    finally:
        if guard=='reader':unregister_graph_reader(f.graph,'report-test')


def test_terminal_audit_uses_database_proof_instead_of_cached_metadata(response_fixture):
    f=response_fixture
    audit=PolicyRuntime().audit_actions({'simulation_id':f.sim,'rounds':2,'ensure_all_actors':False})
    assert audit['cross_actor_response_count']==6
    assert audit['researcher_condition_response_count']==1
    assert audit['response_graph']['provenance_method']=='deterministic_action_evidence'
    assert all(e['target_actor_id']!=99 for e in audit['cross_actor_responses'])
    assert json.loads((f.path/'experiment.json').read_text())['action_audit']==audit


def test_recovery_intermediate_stopping_audit_does_not_write_response_edges(response_fixture):
    f=response_fixture
    f.run['runner_status']='stopping';(f.path/'run_state.json').write_text(json.dumps(f.run))
    audit=PolicyRuntime().audit_actions({'simulation_id':f.sim,'rounds':2,'ensure_all_actors':False})
    assert 'response_graph' not in audit and f.store.all('edge',f.graph)==[]


def test_existing_run_ontology_fields_survive_response_extension(response_fixture):
    f=response_fixture
    graph=f.store.get('graph',f.graph)
    graph['ontology']['edges']=['RESPONDS_TO']
    graph['ontology']['edge_schema']['RESPONDS_TO']={'attributes':{'reason':{'type':'text'}},'source_targets':[{'source':'Company','target':'Participant'}]}
    f.store.put('graph',f.graph,f.graph,graph)
    build_response_graph(f.sim)
    schema=f.store.get('graph',f.graph)['ontology']['edge_schema']['RESPONDS_TO']
    assert schema['attributes']=={'reason':{'type':'text'}}
    assert {'source':'Company','target':'Participant'} in schema['source_targets']


@pytest.mark.parametrize('status',['pending','planning','generating'])
def test_persisted_report_read_stages_block_a_separate_process_write(response_fixture,monkeypatch,status):
    from app.services.report_agent import ReportManager, ReportStatus
    f=response_fixture
    monkeypatch.setattr(ReportManager,'list_reports',lambda **_: [SimpleNamespace(graph_id=f.graph,status=ReportStatus(status))])
    with pytest.raises(ResponseGraphConflict,match='持久报告记录'):build_response_graph(f.sim)
    assert f.store.all('edge',f.graph)==[]


def test_planning_state_is_persisted_before_first_model_request(response_fixture):
    from app.services.report_agent import ReportAgent, ReportManager, ReportStatus
    f=response_fixture
    agent=object.__new__(ReportAgent)
    agent.simulation_id=f.sim;agent.graph_id=f.graph;agent.simulation_requirement='合成验收说明'
    seen=[]
    def plan(**kwargs):
        seen.append(ReportManager.get_report('report-planning-fixture').status)
        raise RuntimeError('Synthetic interruption; no model call')
    agent.plan_outline=plan
    def progress(stage,percent,message):
        if stage=='planning':
            assert ReportManager.get_report('report-planning-fixture').status==ReportStatus.PLANNING
    result=agent.generate_report(report_id='report-planning-fixture',progress_callback=progress)
    assert seen==[ReportStatus.PLANNING] and result.status==ReportStatus.FAILED
    assert ReportManager.get_report('report-planning-fixture').status==ReportStatus.FAILED
