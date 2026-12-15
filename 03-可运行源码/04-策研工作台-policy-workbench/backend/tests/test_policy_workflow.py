"""Orchestration contracts with test doubles; no provider or OASIS calls."""
import csv
import io
import json
from pathlib import Path
from types import SimpleNamespace
import pytest
from app.config import Config
from app.services.policy_workflow import PolicyWorkflowService, PolicyRuntime, WorkflowConflict, file_lock, validate_options


class RuntimeDouble:
    def __init__(self):
        self.events=[];self.ready=False;self.run=None;self.pending=False;self.cached=None;self.success=True;self.cancel_callback=None
    def actors(self,*args):
        return [{'uuid':str(i),'name':f'角色{i}','type':'Actor'} for i in range(6)]
    def allocate(self,workflow):
        self.events.append('allocate');return SimpleNamespace(simulation_id='sim_123456789abc')
    def prepared(self,workflow):return self.ready
    def prepare(self,workflow,progress):
        self.events.append('prepare')
        if self.cancel_callback:self.cancel_callback()
        progress('generating_profiles',50,'test-only');self.ready=True
    def configure(self,workflow):self.events.append('configure');return workflow['actor_count']
    def start(self,workflow):
        self.events.append('start');self.run={'runner_status':'running','twitter_completed':True,'reddit_completed':True};self.pending=True
    def run_state(self,workflow):return self.run
    def graph_pending(self,workflow):return self.pending
    def close(self,workflow):
        self.events.append('close');self.run['runner_status']='completed';self.pending=False
    def stop(self,workflow):self.events.append('stop');self.pending=False
    def audit_actions(self,workflow):
        self.events.append('audit')
        if not self.success:raise ValueError('test-only failed actions')
        return {'successful_actions':24}
    def cached_report(self,workflow):return self.cached
    def report(self,workflow,progress):
        assert not self.pending and self.run['runner_status'] in {'completed','stopped'}
        self.events.append('report');progress('planning',20,'test-only')
        self.cached=SimpleNamespace(report_id='report_123456789abc');return self.cached


@pytest.fixture
def workflow(monkeypatch):
    monkeypatch.setattr(PolicyWorkflowService,'dispatch',lambda self,identifier:None)
    runtime=RuntimeDouble();service=PolicyWorkflowService(runtime)
    return service,runtime


def create(service,**extra):
    return service.create('proj_123456789abc','ws_'+'a'*32,'试行预约并保留现场帮助',{'request_id':'launch-one',**extra})


def test_full_sequence_waits_for_graph_and_preserves_more_than_five_roles(workflow):
    service,runtime=workflow;entry=create(service)
    assert entry['actor_count']==6
    service.run(entry['id']);entry=service.get(entry['id'])
    assert runtime.events==['allocate','prepare','configure','start','close','audit','report']
    assert entry['status']=='completed' and entry['report_id']=='report_123456789abc'
    assert entry['checkpoints']['simulation_completed'] and entry['checkpoints']['report_completed']
    assert entry['checkpoints']['action_audit']=={'successful_actions':24}


@pytest.mark.parametrize('retry_paid_stage,expected', [(None, False), (False, False), (True, True)])
def test_legacy_profile_migration_requires_explicit_unfinished_stage_retry(monkeypatch, retry_paid_stage, expected):
    runtime = PolicyRuntime()
    monkeypatch.setattr(runtime, 'requirement', lambda _: 'frozen research instruction')
    monkeypatch.setattr('app.services.policy_workflow.ProjectManager.get_extracted_text', lambda _: 'frozen material')
    captured = {}
    class Manager:
        def prepare_simulation(self, **kwargs):
            captured.update(kwargs)
    monkeypatch.setattr('app.services.policy_workflow.SimulationManager', Manager)
    value = {'project_id': 'proj_123456789abc', 'simulation_id': 'sim_123456789abc',
             'entity_types': None, 'actor_count': 12}
    if retry_paid_stage is not None:
        value['retry_paid_stage'] = retry_paid_stage
    runtime.prepare(value, lambda *_args, **_kwargs: None)
    assert captured['allow_legacy_profile_recovery'] is expected
    assert captured['use_llm_for_profiles'] is True


def test_substep_reset_keeps_phase_progress_but_updates_actual_detail(workflow):
    service,runtime=workflow;entry=create(service)
    service.stage(entry['id'],'prepare',31,detail={'substage':'generating_profiles','percent':75})
    current=service.stage(entry['id'],'prepare',15,detail={'substage':'generating_config','percent':0})
    assert current['progress']==31 and current['detail']=={'substage':'generating_config','percent':0}
    assert service.stage(entry['id'],'simulate',45)['progress']==45
    assert service.stage(entry['id'],'report',100)['progress']==99
    assert service.stage(entry['id'],'completed',100,status='completed')['progress']==100


def test_memory_progress_distinguishes_saved_activity_and_finished_extraction(monkeypatch):
    monkeypatch.setattr(Config, 'GRAPH_BACKEND', 'local')
    runtime = PolicyRuntime()
    checkpoint = {'expected_actions': 50, 'missing_actions': [object()] * 43,
                  'episodes': [{'processed': True}, {'processed': False}],
                  'pending_episodes': [object()], 'pending_batches': [object()]}
    monkeypatch.setattr(runtime, 'memory_checkpoint', lambda _: checkpoint)
    detail = runtime.memory_progress({'simulation_id': 'sim_123456789abc'})
    assert detail == {'substage': 'extracting_memory', 'saved_actions': 7,
                      'expected_actions': 50, 'processed_episodes': 1,
                      'total_episodes': 2, 'pending_episodes': 1, 'pending_batches': 1}
    # All action headers can be durable while extraction remains unfinished.
    checkpoint['missing_actions'] = []
    assert runtime.memory_progress({})['saved_actions'] == 50
    assert runtime.memory_progress({})['pending_episodes'] == 1
    monkeypatch.setattr(Config, 'GRAPH_BACKEND', 'zep')
    assert runtime.memory_progress({}) is None


def test_save_stage_exposes_memory_detail_before_report(workflow, monkeypatch):
    service, runtime = workflow
    entry = create(service)
    def close(_workflow):
        runtime.events.append('close')
        runtime.run['runner_status'] = 'stopping'
    runtime.close = close
    detail = {'substage': 'extracting_memory', 'saved_actions': 7,
              'expected_actions': 50, 'processed_episodes': 1, 'total_episodes': 2,
              'pending_episodes': 1, 'pending_batches': 1}
    runtime.memory_progress = lambda _: detail
    observed = []
    def drain(_seconds):
        current = service.get(entry['id'])
        observed.append(current)
        assert current['stage'] == 'save' and current['detail'] == detail
        assert 'report' not in runtime.events
        runtime.run['runner_status'] = 'completed'
        runtime.pending = False
    monkeypatch.setattr('app.services.policy_workflow.time.sleep', drain)
    service.run(entry['id'])
    assert len(observed) == 1
    assert service.get(entry['id'])['status'] == 'completed'


def test_request_id_reuses_run_but_conflicting_payload_and_parallel_launch_fail(workflow):
    service,runtime=workflow;entry=create(service)
    assert create(service)['id']==entry['id']
    with pytest.raises(WorkflowConflict):create(service,rounds=3)
    with pytest.raises(WorkflowConflict):create(service,request_id='second-launch')
    assert runtime.events==[]


@pytest.mark.parametrize('run,pending', [({'runner_status':'running'},False),
                                        ({'runner_status':'completed'},True), (None,True)])
def test_failed_journal_still_blocks_launch_until_child_and_graph_are_inactive(workflow,run,pending):
    service,runtime=workflow;entry=create(service)
    service.update(entry['id'],status='failed',simulation_id='sim_123456789abc')
    runtime.run=run;runtime.pending=pending
    with pytest.raises(WorkflowConflict):create(service,request_id='second-launch')
    assert runtime.events==[]
    runtime.run={'runner_status':'failed'};runtime.pending=False
    assert create(service,request_id='second-launch')['id']!=entry['id']


def test_failed_workflow_cannot_resume_beside_new_active_experiment(workflow):
    service,runtime=workflow;entry=create(service)
    service.update(entry['id'],status='failed')
    replacement=create(service,request_id='replacement')
    with pytest.raises(WorkflowConflict,match='同时恢复'):service.resume(entry['id'],True)
    assert service.get(replacement['id'])['status']=='queued' and runtime.events==[]


def test_runtime_reads_fresh_persisted_state_across_workers(tmp_path,monkeypatch):
    from app.services.simulation_runner import SimulationRunner
    identifier='sim_123456789abc';simdir=tmp_path/identifier;simdir.mkdir()
    monkeypatch.setattr(SimulationRunner,'RUN_STATE_DIR',str(tmp_path))
    stale={'simulation_id':identifier,'runner_status':'running'}
    monkeypatch.setattr(SimulationRunner,'get_run_state',lambda _:SimpleNamespace(to_dict=lambda:stale))
    path=simdir/'run_state.json';current={**stale,'runner_status':'completed','twitter_completed':True,'reddit_completed':True}
    path.write_text(json.dumps(current))
    runtime=PolicyRuntime();workflow={'simulation_id':identifier}
    assert runtime.run_state(workflow)==current
    path.write_text('{partial write')
    assert runtime.run_state(workflow)==stale
    path.write_text(json.dumps({**current,'simulation_id':'sim_abcdefabcdef'}))
    assert runtime.run_state(workflow)==stale


def test_restart_requires_explicit_retry_of_partially_paid_prepare(workflow):
    service,runtime=workflow;entry=create(service)
    service.update(entry['id'],status='running',simulation_id='sim_123456789abc')
    service.checkpoint(entry['id'],prepare_started=True)
    service.reconcile();assert service.get(entry['id'])['status']=='interrupted'
    with pytest.raises(WorkflowConflict,match='费用'):service.resume(entry['id'])
    assert runtime.events==[]
    assert service.resume(entry['id'],True)['status']=='queued'


def test_restart_reuses_prepared_profiles_completed_run_and_completed_report(workflow):
    service,runtime=workflow;entry=create(service)
    runtime.ready=True;runtime.run={'runner_status':'completed','twitter_completed':True,'reddit_completed':True}
    runtime.cached=SimpleNamespace(report_id='report_abcdefabcdef')
    service.update(entry['id'],status='interrupted',simulation_id='sim_123456789abc')
    service.checkpoint(entry['id'],prepare_started=True,simulation_started=True,report_started=True)
    service.resume(entry['id']);service.run(entry['id'])
    assert runtime.events==['audit']
    assert service.get(entry['id'])['report_id']=='report_abcdefabcdef'


def test_explicit_graph_recovery_does_not_rerun_prepared_profiles_or_interaction(workflow):
    service,runtime=workflow;entry=create(service)
    runtime.ready=True;runtime.run={'runner_status':'stopping','twitter_completed':True,'reddit_completed':True};runtime.pending=True
    runtime.can_recover_memory=lambda w:True
    def restore(w,progress):
        assert w['retry_paid_stage'];runtime.events.append('recover-memory');runtime.pending=False;runtime.run['runner_status']='stopped'
    runtime.recover_graph_memory=restore
    service.update(entry['id'],status='interrupted',simulation_id='sim_123456789abc')
    service.checkpoint(entry['id'],prepare_completed=True,simulation_started=True)
    with pytest.raises(WorkflowConflict,match='retry_paid_stage'):service.resume(entry['id'])
    resumed=service.resume(entry['id'],True);assert resumed['recover_graph_memory']
    service.run(entry['id'])
    assert runtime.events==['recover-memory','audit','report']
    assert service.get(entry['id'])['checkpoints']['memory_recovery_completed']


def test_partial_simulation_never_overwrites_actions_on_resume(workflow):
    service,runtime=workflow;entry=create(service)
    service.update(entry['id'],status='interrupted',simulation_id='sim_123456789abc')
    service.checkpoint(entry['id'],simulation_started=True)
    runtime.run={'runner_status':'failed'}
    with pytest.raises(WorkflowConflict,match='覆盖动作'):service.resume(entry['id'],True)
    assert not runtime.events


def test_failure_actions_prevents_report(workflow):
    service,runtime=workflow;entry=create(service);runtime.success=False
    service.run(entry['id'])
    assert service.get(entry['id'])['status']=='failed' and 'report' not in runtime.events


def test_cancel_running_prepare_waits_for_callback_and_preserves_checkpoint(workflow):
    service,runtime=workflow;entry=create(service)
    runtime.cancel_callback=lambda:service.update(entry['id'],cancel_requested=True,status='cancelling')
    service.run(entry['id'])
    assert service.get(entry['id'])['status']=='cancelled'
    assert runtime.events==['allocate','prepare','stop']
    assert service.get(entry['id'])['checkpoints']['prepare_started']


def test_reconcile_does_not_interrupt_another_live_worker(workflow):
    service,runtime=workflow;entry=create(service)
    with file_lock('worker_'+entry['id']):
        service.reconcile()
        assert service.get(entry['id'])['status']=='queued'
    service.reconcile();assert service.get(entry['id'])['status']=='interrupted'


@pytest.mark.parametrize('data',[{'rounds':True},{'rounds':41},{'actor_count':1},{'entity_types':[]},{'ensure_all_actors':'true'},{'request_id':'../x'}])
def test_invalid_options_rejected_without_side_effects(data):
    with pytest.raises(ValueError):validate_options(data)


def test_runtime_instruction_is_in_both_actual_profile_formats_and_initial_posts(tmp_path,monkeypatch):
    from app.services.simulation_manager import SimulationManager
    runtime=PolicyRuntime();monkeypatch.setattr(runtime,'requirement',lambda w:'案例材料与本次指引：'+w['instruction'])
    simdir=Path(Config.OASIS_SIMULATION_DATA_DIR)/'sim_123456789abc';simdir.mkdir(parents=True)
    profiles=[{'name':'甲','persona':'原始职责甲'},{'name':'乙','persona':'原始职责乙'}]
    (simdir/'reddit_profiles.json').write_text(json.dumps(profiles))
    with (simdir/'twitter_profiles.csv').open('w',newline='') as handle:
        writer=csv.DictWriter(handle,fieldnames=['user_id','user_char','name']);writer.writeheader();writer.writerows([{'user_id':i,'user_char':p['persona'],'name':p['name']} for i,p in enumerate(profiles)])
    config={'time_config':{'total_simulation_hours':2,'minutes_per_round':60},'agent_configs':[{'agent_id':i,'activity_level':.3} for i in range(2)]}
    (simdir/'simulation_config.json').write_text(json.dumps(config));(simdir/'experiment.json').write_text('{}')
    entry={'id':'workflow_123456789abc','simulation_id':'sim_123456789abc','instruction':'改为预约并保留人工帮助','ensure_all_actors':True,'rounds':2}
    assert runtime.configure(entry)==2
    assert runtime.configure(entry)==2  # Injection is idempotent, no growing persona.
    profiles=json.loads((simdir/'reddit_profiles.json').read_text())
    assert all(p['persona'].count(entry['instruction'])==1 for p in profiles)
    with (simdir/'twitter_profiles.csv').open(newline='') as handle:rows=list(csv.DictReader(handle))
    assert all(entry['instruction'] in row['user_char'] for row in rows)
    config=json.loads((simdir/'simulation_config.json').read_text())
    assert entry['instruction'] in config['simulation_requirement']
    assert all(entry['instruction'] in p['content'] and '非历史事实' in p['content'] for p in config['event_config']['initial_posts'])
    assert config['time_config']['agents_per_hour_min']==2 and all(agent['activity_level']==1 for agent in config['agent_configs'])
    manifest=json.loads((simdir/'experiment.json').read_text())
    assert 'twitter.user_char' in manifest['instruction_injected_into']


@pytest.fixture
def client_project(monkeypatch):
    from app import create_app
    from app.models.project import ProjectManager,ProjectStatus
    from app.services.local_graph import LocalGraphClient
    monkeypatch.setenv('WORKBENCH_OPEN_ACCESS','true');monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED','false')
    monkeypatch.setattr(Config,'GRAPH_BACKEND','local')
    monkeypatch.setattr(PolicyWorkflowService,'dispatch',lambda *args:None)
    app=create_app();app.config['TESTING']=True;client=app.test_client()
    csrf=client.get('/api/workbench/session').json['data']['csrf_token'];headers={'X-Workspace-CSRF':csrf}
    response=client.post('/api/workbench/projects',data={'name':'政策方案测试','question':'预约方案下不同主体如何回应？','material_scope':'synthetic','files':(io.BytesIO('甲和乙是两个虚构参与者，存在预约信息缺口。'.encode()),'fixture.md')},headers=headers)
    project_id=response.json['data']['project_id'];project=ProjectManager.get_project(project_id)
    project.status=ProjectStatus.GRAPH_COMPLETED;project.graph_id='policy_abcdef1234567890'
    project.ontology={'entity_types':[{'name':'Actor','is_actor':True},{'name':'Facility','is_actor':False}]}
    ProjectManager.save_project(project)
    graph=LocalGraphClient().graph;graph.create(project.graph_id)
    for i in range(3):
        graph.store.put('node',str(i),project.graph_id,{'uuid_':str(i),'name':('甲','乙','停车场')[i],'labels':['Entity','Actor' if i<2 else 'Facility'],'summary':'合成材料','attributes':{}})
    return app,client,project_id,headers


def test_policy_api_owner_csrf_history_and_idempotent_launch(client_project):
    app,client,project_id,headers=client_project
    path=f'/api/workbench/projects/{project_id}/policy-dialogue'
    response=client.get(path);assert response.json['data']['actor_count']==2
    body={'message':'预约并保留人工帮助','launch':True,'rounds':2,'request_id':'same-launch'}
    assert client.post(path,json=body).status_code==403
    first=client.post(path,json=body,headers=headers)
    assert first.status_code==200
    workflow=first.json['data']['workflow'];identifier=workflow['id']
    second=client.post(path,json=body,headers=headers)
    assert second.json['data']['workflow']['id']==identifier and len(second.json['data']['messages'])==2
    assert client.get('/api/workbench/policy-workflows/'+identifier).json['data']['project_id']==project_id
    outsider=app.test_client();othercsrf=outsider.get('/api/workbench/session').json['data']['csrf_token']
    assert outsider.get(path).status_code==404
    assert outsider.get('/api/workbench/policy-workflows/'+identifier).status_code==404
    assert outsider.post('/api/workbench/policy-workflows/'+identifier+'/cancel',json={},headers={'X-Workspace-CSRF':othercsrf}).status_code==404
    cancel=client.post('/api/workbench/policy-workflows/'+identifier+'/cancel',json={},headers=headers)
    assert cancel.json['data']['status']=='cancelled'


def test_policy_discussion_reads_actual_project_chunks_and_does_not_launch(client_project,monkeypatch):
    app,client,project_id,headers=client_project
    calls=[]
    def answer(prompt,materials,knowledge):
        calls.append(materials);assert materials and '预约信息缺口' in materials[0]['text']
        return {'response':'可讨论预约方案，尚未运行推演。','citations':materials[:1],'model':'test-only'}
    from app.api import workbench
    monkeypatch.setattr(workbench,'answer_from_sources',answer)
    path=f'/api/workbench/projects/{project_id}/policy-dialogue'
    body={'message':'请分析预约方案的信息缺口','launch':False,'request_id':'discussion-1'}
    response=client.post(path,json=body,headers=headers)
    assert response.status_code==200 and response.json['data']['messages'][-1]['sources']
    assert client.post(path,json=body,headers=headers).status_code==200 and len(calls)==1
    history=client.get(path).json['data'];assert history['workflows']==[] and len(history['messages'])==2


def test_long_discussion_keeps_latest_explicit_policy_instruction(client_project):
    from app.api.policy_workflow import append_message,instruction_from_history
    app,client,project_id,headers=client_project
    for i in range(8):append_message(project_id,{'role':'assistant','content':'历史上下文'*400})
    instruction=instruction_from_history(project_id,'最新明确方案：关闭预约，保留线下办理')
    assert len(instruction)<=6000 and instruction.startswith('研究者本次明确启动的方案指引：\n最新明确方案')
