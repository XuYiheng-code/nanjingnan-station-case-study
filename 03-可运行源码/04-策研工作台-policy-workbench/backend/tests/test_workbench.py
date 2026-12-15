from types import SimpleNamespace
import io
import json
import pytest
from app.config import Config
from app.services.local_graph import LocalGraphClient

@pytest.fixture
def local(tmp_path,monkeypatch):
    monkeypatch.setattr(Config,'UPLOAD_FOLDER',str(tmp_path))
    monkeypatch.setattr(Config,'GRAPH_BACKEND','local')
    return LocalGraphClient()

def test_run_graph_cannot_modify_case_graph(local):
    g=local.graph;g.create('base');g.store.put('node','n','base',{'uuid_':'n','name':'甲','labels':['Entity','Actor'],'summary':'原始资料','attributes':{},'created_at':'2026'})
    g.clone('base','run')
    node=g.store.all('node','run')[0];node['summary']='模拟意见';g.store.put('node',node['uuid_'],'run',node)
    assert g.store.all('node','base')[0]['summary']=='原始资料'
    assert g.store.all('node','run')[0]['uuid_']!='n'

def test_graph_extraction_requires_real_source_refs(local,monkeypatch):
    from app.utils.llm_client import LLMClient
    g=local.graph;g.create('base');g.set_ontology(['base'],{'Actor':type('Actor',(),{})},{'WORKS_WITH':()})
    monkeypatch.setattr(LLMClient,'chat_json',lambda *a,**k:{'nodes':[{'name':'甲','type':'Actor','summary':'资料中的甲'},{'name':'乙','type':'Actor','summary':'资料中的乙'}],'edges':[{'source':'甲','target':'乙','type':'WORKS_WITH','fact':'模型编造关系','episode_ids':['nonexistent']}]})
    g.add('base','甲和乙是两个参与者')
    assert len(g.store.all('node','base'))==2
    assert g.store.all('edge','base')==[]

def test_retrieval_does_not_fill_unrelated_results(local):
    g=local.graph;g.create('base');g.store.put('node','a','base',{'uuid_':'a','name':'预约服务','summary':'排队与预约','labels':['Actor'],'attributes':{}})
    assert not g.search('base','天文学研究',scope='nodes').nodes
    assert g.search('base','预约',scope='nodes').nodes[0].uuid_=='a'

def test_private_api_requires_session_and_csrf(local,monkeypatch):
    from app import create_app
    monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED','true');monkeypatch.setenv('WORKBENCH_PASSWORD','test-only-password')
    app=create_app();app.config['TESTING']=True
    client=app.test_client()
    assert client.get('/api/workbench/projects').status_code==401
    token=client.post('/api/workbench/session',json={'password':'test-only-password'}).json['data']['csrf_token']
    assert client.post('/api/workbench/library',json={}).status_code==403
    assert client.get('/api/workbench/projects').status_code==200
    assert client.post('/api/workbench/library',json={},headers={'X-Workspace-CSRF':token}).status_code==400

def test_built_frontend_prefix_reaches_anonymous_api(local,monkeypatch):
    from app import create_app
    monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED','false')
    monkeypatch.setenv('WORKBENCH_OPEN_ACCESS','true')
    client=create_app().test_client()
    result=client.get('/studio/api/workbench/session')
    assert result.status_code==200 and result.json['data']['authenticated'] is True
    assert client.get('/studio/api/workbench/projects').status_code==200

def test_clone_retains_source_episodes_after_base_deleted(local):
    g=local.graph; g.create('base')
    g.store.put('episode','ep','base',{'uuid_':'ep','graph_id':'base','data':'甲与乙协作','metadata':{},'processed':True})
    for key in ('a','b'):
        g.store.put('node',key,'base',{'uuid_':key,'name':key,'labels':['Actor'],'summary':'','attributes':{}})
    g.store.put('edge','e','base',{'uuid_':'e','source_node_uuid':'a','target_node_uuid':'b','episodes':['ep']})
    g.clone('base','run'); g.delete('base')
    reference=g.store.all('edge','run')[0]['episodes'][0]
    assert reference != 'ep'
    assert g.episode.get(reference).data=='甲与乙协作'
    assert g.episode.get(reference).metadata['source_graph_id']=='base'

def test_extraction_rejects_wrong_relationship_direction(local,monkeypatch):
    from app.utils.llm_client import LLMClient
    g=local.graph;g.create('base')
    pair=SimpleNamespace(source='Actor',target='Institution')
    g.set_ontology(['base'],{'Actor':type('Actor',(),{}),'Institution':type('Institution',(),{})},{'MANAGES':(type('Manages',(),{'__doc__':'管理'}),[pair])})
    def extract(*args,**kwargs):
        source=json.loads(args[1][1]['content'])['source']; ref=source.split(']')[0].split(':')[1]
        return {'nodes':[{'name':'甲','type':'Actor','summary':'主任'},{'name':'机构','type':'Institution','summary':'服务机构'}], 'edges':[{'source':'机构','target':'甲','type':'MANAGES','fact':'错误方向','episode_ids':[ref]}]}
    monkeypatch.setattr(LLMClient,'chat_json',extract)
    g.add('base','甲管理机构')
    assert not g.store.all('edge','base')

def test_manual_config_review_preserves_identity_and_rejects_running(local,monkeypatch):
    from app import create_app
    from app.services.simulation_manager import SimulationManager,SimulationStatus
    monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED','false')
    manager=SimulationManager();state=manager.create_simulation('proj_123456789abc','graph')
    state.status=SimulationStatus.READY;manager._save_simulation_state(state)
    config={'simulation_id':state.simulation_id,'project_id':state.project_id,'graph_id':'graph','time_config':{'total_simulation_hours':24,'minutes_per_round':60},'agent_configs':[{'agent_id':0,'activity_level':.5}],'event_config':{},'twitter_config':{},'reddit_config':{},'llm_model':'test','llm_base_url':'https://model.example'}
    from pathlib import Path
    path=Path(manager._get_simulation_dir(state.simulation_id))/'simulation_config.json';path.write_text(json.dumps(config))
    client=create_app().test_client();url='/api/workbench/simulations/'+state.simulation_id+'/config'
    assert client.put(url,json=dict(config,graph_id='another')).status_code==400
    changed=dict(config);changed['agent_configs']=[{'agent_id':0,'activity_level':.8}]
    assert client.put(url,json=changed).status_code==200
    assert path.with_suffix('.previous.json').exists()
    state.status=SimulationStatus.RUNNING;manager._save_simulation_state(state)
    assert client.put(url,json=changed).status_code==409

def test_reference_library_keeps_policy_separate_from_facts(local,monkeypatch):
    from app import create_app
    monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED','false')
    items=create_app().test_client().get('/api/workbench/library').json['data']
    assert any(item['kind']=='policy' and item['source_url'].startswith('https://xzfg.moj.gov.cn/') for item in items)
    assert all(item.get('source_url') for item in items)

def test_reddit_profile_preserves_unknown_demographics(tmp_path):
    from app.services.oasis_profile_generator import OasisAgentProfile,OasisProfileGenerator
    profile=OasisAgentProfile(user_id=0,user_name='actor',name='甲',bio='主任',persona='关注居民能力信息缺口。')
    path=tmp_path/'profiles.json'
    generator=object.__new__(OasisProfileGenerator)
    generator._save_reddit_json([profile],str(path))
    row=json.loads(path.read_text())[0]
    assert all(row[key] is None for key in ('age','gender','mbti','country'))

def test_simulated_summary_does_not_replace_source_role(local,monkeypatch):
    from app.utils.llm_client import LLMClient
    g=local.graph;g.create('base');g.set_ontology(['base'],{'Actor':type('Actor',(),{})},{})
    g.store.put('node','a','base',{'uuid_':'a','name':'甲','labels':['Entity','Actor'],'summary':'居民代表','attributes':{'data_status':'source_claim'},'created_at':'2026'})
    monkeypatch.setattr(LLMClient,'chat_json',lambda *a,**k:{'nodes':[{'name':'甲','type':'Actor','summary':'模型误称主任'}],'edges':[]})
    g.add('base','甲在模拟中发言',metadata={'simulation_id':'run'})
    node=g.store.get('node','a')
    assert node['summary']=='居民代表'
    assert node['attributes']['latest_simulation_summary']=='模型误称主任'
    assert node['attributes']['data_status']=='source_claim'

def test_closed_environment_replays_actual_interview_instead_of_inventing(local,tmp_path,monkeypatch):
    from app.services.zep_tools import ZepToolsService
    from app.services.simulation_runner import SimulationRunner
    from app.services.simulation_ipc import SimulationIPCClient
    monkeypatch.setattr(Config,'OASIS_SIMULATION_DATA_DIR',str(tmp_path))
    monkeypatch.setattr(SimulationIPCClient,'check_env_alive',lambda self:False)
    monkeypatch.setattr(SimulationRunner,'get_interview_history',lambda *a,**k:[{'agent_id':0,'prompt':'原来的问题','response':'真实旧答复','timestamp':'2026-10-06','platform':'reddit'}])
    tool=object.__new__(ZepToolsService)
    monkeypatch.setattr(tool,'_load_agent_profiles',lambda *a:[{'name':'甲','profession':'居民代表','bio':'居民代表'}])
    result=tool.interview_agents('sim_archive','新的问题')
    assert result.interviewed_count == 1
    assert result.interviews[0].question=='原来的问题'
    assert '真实旧答复' in result.interviews[0].response
    assert 'agent_id:0' in result.interviews[0].response
    assert '不执行新提问' in result.selection_reasoning

def test_report_quotes_distinguish_verbatim_from_model_summaries():
    from app.services.report_provenance import review_quotes,wrap_report
    evidence={'sources':[{'text':'居民需要现场帮助。','label':'模拟动作；reddit；第1轮；agent_id:3'}],'edges':[{'uuid_':'edge-1','fact':'居民代表强调现场可及性。'}],'actions':[],'manifest':{'recommendation_strategy':'random'}}
    reviewed=review_quotes('> "居民需要现场帮助。"\n\n> "居民代表强调现场可及性。"\n\n> "没有对应来源的话"',evidence)
    assert '模拟动作；reddit' in reviewed
    assert '非逐字引文' in reviewed and 'edge:edge-1' in reviewed
    assert '尚未匹配原始逐字记录' in reviewed
    final=wrap_report('# 报告\n'+reviewed,evidence)
    assert '随机推荐顺序' in final and '单次互动不能证明政策效果' in final
    assert wrap_report(final,evidence)==final

def test_public_snapshot_preserves_separate_source_and_run_graphs(local,monkeypatch):
    from app import create_app
    from app.models.project import ProjectManager,ProjectStatus
    monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED','false')
    monkeypatch.setenv('WORKBENCH_OPEN_ACCESS','true')
    client=create_app().test_client()
    token=client.get('/api/workbench/session').json['data']['csrf_token']
    headers={'X-Workspace-CSRF':token}
    response=client.post('/api/workbench/projects',data={
        'name':'来源图与推演图隔离','question':'观察甲乙互动，不推断现实结果。',
        'material_scope':'synthetic','files':(io.BytesIO('甲和乙是材料中的角色。'.encode()),'case.md')},headers=headers)
    assert response.status_code==200
    project_id=response.json['data']['project_id']
    project=ProjectManager.get_project(project_id)
    local.graph.create('source_snapshot')
    local.graph.store.put('node','node_a','source_snapshot',{'uuid_':'node_a','name':'甲','labels':['Entity','Actor'],'summary':'材料角色','attributes':{}})
    project.graph_id='source_snapshot'
    project.status=ProjectStatus.GRAPH_COMPLETED
    ProjectManager.save_project(project)
    response=client.post('/api/workbench/simulations',json={'project_id':project_id,'intervention':'仅测试图隔离'},headers=headers)
    assert response.status_code==200
    run_id=response.json['data']['graph_id']
    local.graph.store.put('node','run_only',run_id,{'uuid_':'run_only','name':'模拟新增','labels':['Entity','Actor'],'summary':'模拟内容','attributes':{'origin':'simulation'}})
    # API fixture only: a saved log exceeding the old 200-entry snapshot cap.
    from app.services.simulation_runner import SimulationRunner, AgentAction
    actions=[AgentAction(1,'2026-10-11T12:00:00+00:00','reddit',i%2,str(i%2),
                         'CREATE_POST',{'content':f'fixture action {i}','trace_rowid':i+1})
             for i in range(251)]
    monkeypatch.setattr(SimulationRunner,'get_all_actions',lambda _id:actions)
    monkeypatch.setattr(SimulationRunner,'get_actions',lambda *a,**k:pytest.fail('snapshot/export must not use capped action retrieval'))
    response=client.post(f'/api/workbench/projects/{project_id}/publish',json={},headers=headers)
    assert response.status_code==200
    snapshot=client.get('/api/workbench/public').json['data']['projects'][0]
    assert snapshot['workspace']['material_scope']=='synthetic'
    assert snapshot['graph']['graph_id']=='source_snapshot'
    assert snapshot['run_graph']['graph_id']==run_id
    assert {n['name'] for n in snapshot['graph']['nodes']}=={'甲'}
    assert {n['name'] for n in snapshot['run_graph']['nodes']}=={'甲','模拟新增'}
    assert snapshot['actions']==[action.to_dict() for action in actions]
    exported=client.get(f'/api/workbench/projects/{project_id}/export').json['data']
    assert exported['runs'][0]['actions']==snapshot['actions']

def test_generated_ontology_cannot_replace_built_graph_schema(local,monkeypatch):
    from app import create_app
    from app.models.project import ProjectManager
    from app.services.ontology_generator import OntologyGenerator
    monkeypatch.setenv('WORKBENCH_OPEN_ACCESS','true')
    monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED','false')
    client=create_app().test_client()
    token=client.get('/api/workbench/session').json['data']['csrf_token']
    headers={'X-Workspace-CSRF':token}
    response=client.post('/api/workbench/projects',data={'name':'保留材料图版本','question':'梳理材料','files':(io.BytesIO('甲使用平台。'.encode()),'case.md')},headers=headers)
    project_id=response.json['data']['project_id']
    project=ProjectManager.get_project(project_id)
    project.graph_id='existing_source_graph'
    project.ontology={'entity_types':[{'name':'Actor','is_actor':True}],'edge_types':[]}
    ProjectManager.save_project(project)
    def unexpected_call(*args,**kwargs):
        raise AssertionError('Existing graph must not trigger schema replacement or model calls')
    monkeypatch.setattr(OntologyGenerator,'generate',unexpected_call)
    assert client.post(f'/api/workbench/projects/{project_id}/ontology',json={},headers=headers).status_code==409
    assert ProjectManager.get_project(project_id).ontology==project.ontology

def test_failed_material_graph_is_not_a_simulation_start_point(local,monkeypatch):
    from app import create_app
    from app.models.project import ProjectManager,ProjectStatus
    monkeypatch.setenv('WORKBENCH_OPEN_ACCESS','true')
    monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED','false')
    client=create_app().test_client()
    token=client.get('/api/workbench/session').json['data']['csrf_token'];headers={'X-Workspace-CSRF':token}
    response=client.post('/api/workbench/projects',data={'name':'未完成材料图','question':'材料分析','files':(io.BytesIO('甲使用平台。'.encode()),'case.md')},headers=headers)
    project_id=response.json['data']['project_id'];project=ProjectManager.get_project(project_id)
    project.graph_id='incomplete_graph';project.status=ProjectStatus.FAILED;ProjectManager.save_project(project)
    assert client.post('/api/workbench/simulations',json={'project_id':project_id,'intervention':'测试'},headers=headers).status_code==400
    assert client.get(f'/api/workbench/projects/{project_id}').json['data']['workspace']['simulation_ids']==[]
