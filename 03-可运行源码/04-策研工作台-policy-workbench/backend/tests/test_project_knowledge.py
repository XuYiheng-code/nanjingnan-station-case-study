"""Reference selection must be scoped, versioned, and independent of frozen runs."""
import copy
import json
from pathlib import Path
from contextlib import contextmanager
from app.api import workbench
from app.config import Config
from app.models.project import ProjectManager, ProjectStatus
import pytest


@pytest.fixture
def owned(monkeypatch):
    monkeypatch.setenv('WORKBENCH_OPEN_ACCESS','true')
    monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED','false')
    monkeypatch.setattr(Config,'GRAPH_BACKEND','local')
    from app import create_app
    client=create_app().test_client()
    session=client.get('/api/workbench/session').json['data']
    owner=session['workspace_id'];headers={'X-Workspace-CSRF':session['csrf_token']}
    project=ProjectManager.create_project('通用案例研究')
    entry={'workspace_id':owner,'project_id':project.project_id,'library_ids':['K_selected'], 'sources':[], 'chunks':[], 'question':'协同机制如何形成','simulation_ids':[], 'analysis':{'summary':'旧分析','library_ids':['K_selected']}}
    workbench.write('projects/'+project.project_id+'.json',entry)
    records=[{'id':identifier,'title':identifier,'content':'参考文献观点','kind':'theory','source_url':'https://example.org/paper','source_id':source,'workspace_id':workspace,'review_status':status}
             for identifier,source,workspace,status in [('K_selected','KS_selected',owner,'owner_checked'),('K_other','KS_other',owner,'owner_checked'),('K_unreviewed','KS_unreviewed',owner,'model_generated'),('K_foreign','KS_foreign','ws_foreign','owner_checked')]]
    workbench.write('library.json',records)
    mapping={'id':'KM_example','name':'文献观点','workspace_id':owner,'private_secret':'不应出现在项目地图','review_status':'model_generated',
             'concepts':[{'name':'协作','description':'所选来源','source_id':'KS_selected','source_quote':'概念原文','workspace_id':owner}, {'name':'分权','source_id':'KS_selected'}, {'name':'私有概念','source_id':'KS_other'}],
             'relations':[{'source':'协作','target':'分权','relation':'关联','source_id':'KS_selected'}, {'source':'协作','target':'私有概念','relation':'不能泄漏','source_id':'KS_other'}, {'source':'协作','target':'私有概念','relation':'端点不完整','source_id':'KS_selected'}],
             'sources':[{'id':'KS_selected','filename':'所选文献.txt','workspace_id':owner}, {'id':'KS_other','filename':'未选文献.txt'}]}
    workbench.write('knowledge/maps/KM_example.json',mapping)
    other=copy.deepcopy(mapping);other.update(id='KM_foreign',workspace_id='ws_foreign')
    workbench.write('knowledge/maps/KM_foreign.json',other)
    return client,headers,owner,project,entry


def url(project):return '/api/workbench/projects/'+project.project_id+'/knowledge'


def test_maps_only_selected_sources_and_owned(owned):
    client,_,owner,project,_=owned
    value=client.get(url(project)).json['data']
    assert value['revision']==0 and [x['id'] for x in value['entries']]==['K_selected']
    assert len(value['maps'])==1
    mapping=value['maps'][0]
    assert {x['name'] for x in mapping['concepts']}=={'协作','分权'}
    assert len(mapping['relations'])==1 and len(mapping['sources'])==1
    assert mapping['case_fact'] is False
    assert owner not in json.dumps(mapping) and 'private_secret' not in mapping
    other=client.application.test_client();other.get('/api/workbench/session')
    assert other.get(url(project)).status_code==404


@pytest.mark.parametrize('ids', [['K_unreviewed'], ['K_foreign'], ['K_missing'], 'K_selected', [1]])
def test_rejects_unreviewed_foreign_and_malformed(owned,ids):
    client,headers,_,project,entry=owned
    response=client.put(url(project),headers=headers,json={'library_ids':ids})
    assert response.status_code==400
    assert workbench.meta(project.project_id)==entry


def test_revision_dedup_and_history_source_immutable(owned):
    client,headers,_,project,entry=owned
    from app.services.local_graph import LocalGraphClient
    project.graph_id='policy_frozen';project.status=ProjectStatus.GRAPH_COMPLETED;ProjectManager.save_project(project)
    LocalGraphClient().graph.create(project.graph_id)
    LocalGraphClient().graph.store.put('node','source-node',project.graph_id,{'uuid_':'source-node','name':'材料角色'})
    state=workbench.create_policy_simulation(project.project_id,'合成测试条件',entry['workspace_id'],None)
    experiment_path=Path(workbench.SimulationManager()._get_simulation_dir(state.simulation_id))/'experiment.json'
    frozen=experiment_path.read_bytes()
    assert json.loads(frozen)['library_ids']==['K_selected']
    assert json.loads(frozen)['knowledge_revision']==0
    assert len(json.loads(frozen)['reference_knowledge_maps'])==1
    assert {c['source_id'] for c in json.loads(frozen)['reference_knowledge_maps'][0]['concepts']}=={'KS_selected'}
    response=client.put(url(project),headers=headers,json={'library_ids':['K_other','K_other'],'expected_revision':0})
    assert response.status_code==200
    value=response.json['data']
    assert value['library_ids']==['K_other'] and value['revision']==1 and value['changed'] and value['analysis_outdated']
    assert workbench.meta(project.project_id)['analysis']==entry['analysis']
    assert experiment_path.read_bytes()==frozen
    assert len(LocalGraphClient().graph.store.all('node',project.graph_id))==1
    assert client.put(url(project),headers=headers,json={'library_ids':[],'expected_revision':0}).status_code==409
    same=client.put(url(project),headers=headers,json={'library_ids':['K_other'],'expected_revision':1}).json['data']
    assert same['revision']==1 and not same['changed']
    assert len(workbench.meta(project.project_id)['knowledge_revisions'])==1
    newer=workbench.create_policy_simulation(project.project_id,'新的合成测试条件',entry['workspace_id'],None)
    new_experiment=json.loads((Path(workbench.SimulationManager()._get_simulation_dir(newer.simulation_id))/'experiment.json').read_text())
    assert new_experiment['knowledge_revision']==1 and new_experiment['library_ids']==['K_other']
    assert all(c['source_id']=='KS_other' for m in new_experiment['reference_knowledge_maps'] for c in m['concepts'])
    assert experiment_path.read_bytes()==frozen


@pytest.mark.parametrize('activity',['building','task','workflow','interrupted'])
def test_active_project_cannot_change_reference_selection(owned,monkeypatch,activity):
    client,headers,owner,project,entry=owned
    if activity=='building':project.status=ProjectStatus.GRAPH_BUILDING;ProjectManager.save_project(project)
    if activity=='task':workbench.write('tasks/job_example.json',{'project_id':project.project_id,'status':'running'})
    if activity in {'workflow','interrupted'}:
        workbench.write('policy_workflows/workflow_123456789abc.json',{'id':'workflow_123456789abc','project_id':project.project_id,'workspace_id':owner,'status':'queued' if activity=='workflow' else 'interrupted','created_at':'2026'})
    response=client.put(url(project),headers=headers,json={'library_ids':[],'expected_revision':0})
    assert response.status_code==409 and workbench.meta(project.project_id)==entry


def test_put_holds_workflow_and_graph_claim_locks(owned,monkeypatch):
    from app.services import policy_workflow
    from app.api import graph
    client,headers,_,project,_=owned
    locks=[]
    @contextmanager
    def lock(name,*args,**kwargs):
        locks.append(('enter',name));yield True;locks.append(('exit',name))
    monkeypatch.setattr(policy_workflow,'file_lock',lock)
    monkeypatch.setattr(graph,'_project_build_lock',lambda identifier:lock(identifier))
    assert client.put(url(project),headers=headers,json={'library_ids':[]}).status_code==200
    assert locks==[('enter','creation'),('enter',project.project_id),('exit',project.project_id),('exit','creation')]


def test_seed_manual_reference_no_source_maps(owned):
    client,headers,_,project,_=owned
    records=workbench.read('library.json');records.append({'id':'K_seed','title':'方法','content':'概念定义','source_url':'https://example.org','kind':'method','review_status':'platform_method_note'})
    workbench.write('library.json',records)
    response=client.put(url(project),headers=headers,json={'library_ids':['K_seed']})
    assert response.status_code==200 and response.json['data']['maps']==[]


def test_publish_export_and_fork_maps_are_filtered_isolated(owned):
    client,headers,owner,project,_=owned
    response=client.post('/api/workbench/projects/'+project.project_id+'/publish',headers=headers,json={})
    assert response.status_code==200
    snapshot=workbench.read('public.json')['projects'][0]
    assert len(snapshot['reference_knowledge_maps'])==1
    assert owner not in json.dumps(snapshot['reference_knowledge_maps'])
    assert owner not in json.dumps(snapshot['reference_knowledge'])
    exported=client.get('/api/workbench/projects/'+project.project_id+'/export').json['data']
    assert exported['reference_knowledge_maps']==snapshot['reference_knowledge_maps']
    visitor=client.application.test_client();session=visitor.get('/api/workbench/session').json['data']
    fork=visitor.post('/api/workbench/public/'+project.project_id+'/fork',headers={'X-Workspace-CSRF':session['csrf_token']},json={})
    assert fork.status_code==200
    created=fork.json['data'];frozen=created['workspace']['reference_knowledge_maps']
    assert frozen[0]['id']!='KM_example'
    selected=visitor.get('/api/workbench/projects/'+created['project_id']+'/knowledge').json['data']
    assert len(selected['entries'])==1 and len(selected['maps'])==1
    source_id=selected['entries'][0]['source_id']
    assert source_id!='KS_selected'
    assert {x['source_id'] for x in selected['maps'][0]['concepts']}=={source_id}
    assert owner not in json.dumps(selected)
    assert '私有概念' not in json.dumps(selected,ensure_ascii=False)
    assert workbench.read('public.json')['projects'][0]==snapshot
    workbench.write('knowledge/maps/KM_example.json',{'id':'KM_example','workspace_id':owner,'concepts':[]})
    assert visitor.get('/api/workbench/projects/'+created['project_id']+'/knowledge').json['data']['maps']==selected['maps']
    cleared=visitor.put('/api/workbench/projects/'+created['project_id']+'/knowledge',headers={'X-Workspace-CSRF':session['csrf_token']},json={'library_ids':[]})
    assert cleared.status_code==200 and cleared.json['data']['maps']==[]


def test_publication_workspace_cannot_leak_deselected_frozen_maps(owned):
    client,headers,_,project,entry=owned
    entry['reference_knowledge_maps']=[{'id':'KM_frozen','name':'不应公开','concepts':[{'name':'被取消选择的私密概念','source_id':'KS_unselected'}],'relations':[],'sources':[]}]
    workbench.write('projects/'+project.project_id+'.json',entry)
    assert client.post('/api/workbench/projects/'+project.project_id+'/publish',headers=headers,json={}).status_code==200
    snapshot=workbench.read('public.json')['projects'][0]
    assert '被取消选择的私密概念' not in json.dumps(snapshot,ensure_ascii=False)
    assert len(workbench.meta(project.project_id)['reference_knowledge_maps'])==1


def test_direct_simulation_without_workflow_also_blocks_change(owned,monkeypatch):
    from types import SimpleNamespace
    from app.services.simulation_runner import SimulationRunner
    client,headers,_,project,entry=owned
    entry['simulation_ids']=['sim_123456789abc'];workbench.write('projects/'+project.project_id+'.json',entry)
    monkeypatch.setattr(workbench.SimulationManager,'get_simulation',lambda *_:None)
    monkeypatch.setattr(SimulationRunner,'get_run_state',lambda *_:SimpleNamespace(runner_status=SimpleNamespace(value='running')))
    assert client.put(url(project),headers=headers,json={'library_ids':[]}).status_code==409
    assert workbench.meta(project.project_id)==entry
