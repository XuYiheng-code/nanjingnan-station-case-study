"""Durable graph barriers across restart; extraction is explicitly mocked."""
import json
from pathlib import Path
from types import SimpleNamespace
import pytest
from app.config import Config
from app.services.local_graph import LocalGraphClient, Graph
from app.services.policy_workflow import PolicyRuntime, WorkflowConflict
from app.services.simulation_manager import SimulationManager
from app.services.simulation_runner import SimulationRunner, AgentAction
from app.services.zep_graph_memory_updater import AgentActivity, ZepGraphMemoryManager


@pytest.fixture
def memory(monkeypatch):
    monkeypatch.setattr(Config,'GRAPH_BACKEND','local')
    identifier='sim_123456789abc';graph_id='graph-recovery-fixture'
    state=SimpleNamespace(simulation_id=identifier,graph_id=graph_id)
    monkeypatch.setattr(SimulationManager,'get_simulation',lambda self,sim:state)
    monkeypatch.setattr(ZepGraphMemoryManager,'get_updater',lambda _:None)
    monkeypatch.setattr(SimulationRunner,'_sync_simulation_status',lambda *args:None)
    client=LocalGraphClient();client.graph.create(graph_id)
    actions=[AgentAction(i,'time-'+str(i),'reddit',i,'角色'+str(i),'CREATE_POST',{'content':'实际动作'+str(i)}) for i in range(1,4)]
    monkeypatch.setattr(SimulationRunner,'get_all_actions',lambda _:actions)
    simdir=Path(SimulationRunner.RUN_STATE_DIR)/identifier;simdir.mkdir(parents=True)
    run={'simulation_id':identifier,'runner_status':'stopping','twitter_completed':True,'reddit_completed':True,
         'twitter_current_round':2,'reddit_current_round':2,'process_pid':987654}
    (simdir/'run_state.json').write_text(json.dumps(run))
    workflow={'simulation_id':identifier,'rounds':2,'retry_paid_stage':True}
    def episode(action,processed=False,sim=identifier,id=None):
        activity=AgentActivity(action.platform,action.agent_id,action.agent_name,action.action_type,action.action_args,action.round_num,action.timestamp)
        value={'uuid_':id or 'episode-'+str(action.agent_id),'graph_id':graph_id,'data':activity.to_episode_text(),
               'processed':processed,'metadata':{'source':'policy_simulation','simulation_id':sim,'activity_count':1}}
        client.graph.store.put('episode',value['uuid_'],graph_id,value);return value
    return PolicyRuntime(),workflow,client,actions,episode,simdir


def test_empty_memory_singleton_does_not_hide_pending_episode_or_lost_queue(memory):
    runtime,workflow,client,actions,episode,simdir=memory
    episode(actions[0],True);episode(actions[1],False)
    # A foreign run's matching text cannot satisfy this simulation's coverage.
    episode(actions[2],True,sim='sim_abcdefabcdef',id='foreign')
    checkpoint=runtime.memory_checkpoint(workflow)
    assert [e['uuid_'] for e in checkpoint['pending_episodes']]==['episode-2']
    assert [a.agent_id for a in checkpoint['missing_actions']]==[3]
    assert runtime.graph_pending(workflow)


def test_explicit_recovery_skips_saved_work_and_never_restarts_model_interaction(memory,monkeypatch):
    runtime,workflow,client,actions,episode,simdir=memory
    saved=episode(actions[0],True);pending=episode(actions[1],False)
    batch=client.batch.create({'graph_id':'graph-recovery-fixture','simulation_id':workflow['simulation_id']})
    client.graph.store.put('item',pending['uuid_'],'graph-recovery-fixture',
                           {'batch_id':batch.batch_id,'episode_uuid':pending['uuid_'],'source_uuid':pending['uuid_'],
                            'sequence_index':0,'status':'pending','error':None})
    extracted=[]
    def extract(graph,graph_id,episodes):
        for item in episodes:
            extracted.append(item['uuid_']);item['processed']=True;graph.store.put('episode',item['uuid_'],graph_id,item)
    monkeypatch.setattr(Graph,'extract',extract)
    monkeypatch.setattr(SimulationRunner,'start_simulation',lambda *a,**k:pytest.fail('Actual interaction must not restart'))
    audits=[];monkeypatch.setattr(runtime,'audit_actions',lambda w:audits.append(w['simulation_id']))
    monkeypatch.setattr('app.services.policy_workflow.os.kill',lambda *args:None)
    with pytest.raises(WorkflowConflict):runtime.recover_graph_memory(workflow,lambda *a:None)
    def exited(*args):raise ProcessLookupError()
    monkeypatch.setattr('app.services.policy_workflow.os.kill',exited)
    with pytest.raises(WorkflowConflict):runtime.recover_graph_memory({**workflow,'retry_paid_stage':False},lambda *a:None)
    assert extracted==[]
    runtime.recover_graph_memory(workflow,lambda *a:None)
    assert saved['uuid_'] not in extracted and pending['uuid_'] in extracted and len(extracted)==2
    assert client.batch.get(batch.batch_id).status=='succeeded' and not runtime.graph_pending(workflow)
    assert len(audits)==1
    run=json.loads((simdir/'run_state.json').read_text())
    assert run['runner_status']=='stopped' and run['recovery']['kind']=='graph_extraction_only'
    assert run['twitter_current_round']==2 and run['reddit_current_round']==2


def test_recovery_refuses_incomplete_real_rounds_even_after_child_exit(memory,monkeypatch):
    runtime,workflow,client,actions,episode,simdir=memory
    run=json.loads((simdir/'run_state.json').read_text());run['reddit_completed']=False
    (simdir/'run_state.json').write_text(json.dumps(run))
    def exited(*args):raise ProcessLookupError()
    monkeypatch.setattr('app.services.policy_workflow.os.kill',exited)
    assert not runtime.can_recover_memory(workflow)


def test_recovery_refuses_other_live_executor_even_when_child_has_exited(memory,monkeypatch):
    runtime,workflow,client,actions,episode,simdir=memory
    workflow['executor_pid']=987655
    def alive_executor(pid,signal):
        if pid==987655:return None
        raise ProcessLookupError()
    monkeypatch.setattr('app.services.policy_workflow.os.kill',alive_executor)
    assert not runtime.can_recover_memory(workflow)
