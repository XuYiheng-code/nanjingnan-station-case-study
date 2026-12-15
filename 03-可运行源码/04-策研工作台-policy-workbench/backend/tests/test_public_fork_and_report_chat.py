from types import SimpleNamespace
import pytest
from app.config import Config
from app.models.project import ProjectManager,ProjectStatus
from app.api import workbench
from app.services.local_graph import LocalGraphClient

@pytest.fixture
def browser(monkeypatch):
    monkeypatch.setenv('WORKBENCH_OPEN_ACCESS','true')
    monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED','false')
    monkeypatch.setattr(Config,'GRAPH_BACKEND','local')
    from app import create_app
    client=create_app().test_client()
    token=client.get('/api/workbench/session').json['data']['csrf_token']
    return client,{'X-Workspace-CSRF':token}

def publish_case():
    p=ProjectManager.create_project('南京南站：跨区域协同案例（资料整理稿）')
    p.graph_id='policy_1234567890abcdef';p.status=ProjectStatus.GRAPH_COMPLETED
    p.ontology={'entity_types':[{'name':'Organization','description':'组织','is_actor':True,'attributes':[]}],'edge_types':[]}
    ProjectManager.save_project(p)
    workbench.write('projects/'+p.project_id+'.json',{'workspace_id':'ws_'+'a'*32,'project_id':p.project_id,'private_note':'不公开','simulation_ids':[]})
    graph=LocalGraphClient().graph;graph.create(p.graph_id)
    graph.store.put('node','private-node',p.graph_id,{'uuid_':'private-node','name':'尚未公开'})
    public_graph={'graph_id':p.graph_id,'source_episodes':{'ep':{'text':'甲组织参与研究。','metadata':{},'created_at':'2026'}},'nodes':[{'uuid':'public-node','name':'甲组织','labels':['Entity','Organization'],'summary':'公开组织','created_at':'2026','attributes':{'is_actor':True,'source_id':'ep','source_quote':'甲组织参与研究。'}}],'edges':[]}
    snapshot={'project':p.to_dict(),'workspace':{'question':'研究协同方案','mode':'analysis','material_scope':'case_material','sources':[],'chunks':[{'id':'C_example','source_id':'S_example','locator':'第1段','text':'甲组织参与研究。'}],'library_ids':[],'analysis':None,'simulation_ids':[]},'graph':public_graph,'reference_knowledge':[]}
    workbench.write('public.json',{'projects':[snapshot]})
    return p,snapshot

def test_fork_copies_only_published_content_with_owned_evidence(browser):
    client,headers=browser;original,snapshot=publish_case()
    assert client.get('/api/workbench/projects/'+original.project_id).status_code==404
    url='/api/workbench/public/'+original.project_id+'/fork'
    result=client.post(url,json={'request_id':'repeat-1'},headers=headers)
    assert result.status_code==200
    value=result.json['data'];assert value['name']=='南京南站：跨区域协同案例'
    assert value['workspace']['simulation_ids']==[] and 'private_note' not in value['workspace']
    graph=LocalGraphClient().graph;nodes=graph.store.all('node',value['graph_id'])
    assert len(nodes)==1 and nodes[0]['name']=='甲组织' and nodes[0]['uuid_']!='public-node'
    proof=graph.episode.get(nodes[0]['attributes']['source_id'])
    assert proof.graph_id==value['graph_id'] and proof.data=='甲组织参与研究。'
    assert workbench.read('public.json')['projects'][0]==snapshot
    assert client.get('/api/workbench/projects/'+value['project_id']).status_code==200
    assert client.post(url,json={'request_id':'repeat-1'},headers=headers).json['data']['project_id']==value['project_id']

def test_fork_requires_csrf_and_published_source(browser):
    client,headers=browser;original,_=publish_case()
    assert client.post('/api/workbench/public/'+original.project_id+'/fork',json={}).status_code==403
    assert client.post('/api/workbench/public/proj_ffffffffffff/fork',json={},headers=headers).status_code==404

def test_foreign_workflow_is_hidden(browser):
    client,headers=browser;original,_=publish_case()
    workbench.write('policy_workflows/workflow_aaaaaaaaaaaa.json',{'workspace_id':'ws_'+'a'*32,'project_id':original.project_id})
    assert client.get('/api/workbench/policy-workflows/workflow_aaaaaaaaaaaa').status_code==404

def test_report_chat_persists_and_deduplicates(browser,monkeypatch):
    client,headers=browser;original,_=publish_case()
    owned=client.post('/api/workbench/public/'+original.project_id+'/fork',json={},headers=headers).json['data']
    state=workbench.create_policy_simulation(owned['project_id'],'比较协同方案',owned['workspace']['workspace_id'],None)
    from app.services.report_agent import ReportManager,ReportStatus,ReportAgent
    from app.services import report_provenance
    monkeypatch.setattr(ReportManager,'get_report_by_simulation',lambda _:SimpleNamespace(status=ReportStatus.COMPLETED))
    calls=[]
    def chat(self,message,chat_history):
        calls.append((message,chat_history));return {'response':'依据模拟动作分析。','sources':['实际动作'],'tool_calls':[]}
    monkeypatch.setattr(ReportAgent,'__init__',lambda self,**kwargs:None)
    monkeypatch.setattr(ReportAgent,'chat',chat)
    monkeypatch.setattr(report_provenance,'load_evidence',lambda *a:{})
    monkeypatch.setattr(report_provenance,'review_quotes',lambda text,evidence:text)
    url='/api/workbench/simulations/'+state.simulation_id+'/report-chat'
    result=client.post(url,json={'message':'方案为什么可能失败？','request_id':'question-1'},headers=headers)
    assert result.status_code==200 and len(result.json['data']['messages'])==2
    assert client.get(url).json['data']['messages'][0]['content']=='方案为什么可能失败？'
    assert client.post(url,json={'message':'方案为什么可能失败？','request_id':'question-1'},headers=headers).status_code==200
    assert len(calls)==1
    client.post(url,json={'message':'有什么前提？','request_id':'question-2'},headers=headers)
    assert len(calls[-1][1])==2
    other=client.application.test_client();other.get('/api/workbench/session')
    assert other.get(url).status_code==404


def test_truncated_report_chat_is_retryable_without_saving_partial_history(browser, monkeypatch):
    from app.services.report_agent import ReportAgent, ReportManager, ReportStatus
    from app.utils.llm_client import LLMResponseError
    client, headers = browser
    original, _ = publish_case()
    owned = client.post('/api/workbench/public/'+original.project_id+'/fork', json={}, headers=headers).json['data']
    state = workbench.create_policy_simulation(owned['project_id'], '合成条件', owned['workspace']['workspace_id'], None)
    monkeypatch.setattr(ReportManager, 'get_report_by_simulation', lambda _: SimpleNamespace(status=ReportStatus.COMPLETED))
    monkeypatch.setattr(ReportAgent, '__init__', lambda self, **kwargs: None)
    def truncated(self, **kwargs):
        raise LLMResponseError('LLM returned truncated text', finish_reason='length', category='truncated_text')
    monkeypatch.setattr(ReportAgent, 'chat', truncated)
    url='/api/workbench/simulations/'+state.simulation_id+'/report-chat'
    result=client.post(url, json={'message':'为什么？','request_id':'retryable-question'}, headers=headers)
    assert result.status_code == 502
    assert client.get(url).json['data']['messages'] == []


def test_report_chat_receives_saved_action_and_verifies_quote_before_persistence(browser, monkeypatch):
    from app.services.report_agent import ReportAgent, ReportManager, ReportStatus
    from app.services import report_provenance
    client, headers = browser
    original, _ = publish_case()
    owned = client.post('/api/workbench/public/'+original.project_id+'/fork', json={}, headers=headers).json['data']
    state = workbench.create_policy_simulation(owned['project_id'], '合成条件', owned['workspace']['workspace_id'], None)
    monkeypatch.setattr(ReportManager, 'get_report_by_simulation', lambda _: SimpleNamespace(status=ReportStatus.COMPLETED,markdown_content='模型报告称费用规则已落实。'))
    speech='费用承担安排尚需核实。'
    label='模拟动作；reddit；第2轮；agent_id:3；reddit/actions.jsonl:21'
    evidence={'actions':[{'text':speech,'label':label,'success':True,'round':2,'platform':'reddit','agent_id':3,'name':'合成主体','trace_rowid':28,'action_type':'CREATE_COMMENT','locator':'reddit/actions.jsonl:21'}],
              'sources':[{'text':speech,'label':label}],'edges':[]}
    calls=[]
    monkeypatch.setattr(report_provenance,'load_evidence',lambda *args: (calls.append(args) or evidence))
    requirements=[]
    monkeypatch.setattr(ReportAgent,'__init__',lambda self,**kwargs: requirements.append(kwargs['simulation_requirement']))
    monkeypatch.setattr(ReportAgent,'chat',lambda self,**kwargs: {'response':'> '+speech,'sources':[],'tool_calls':[]})
    url='/api/workbench/simulations/'+state.simulation_id+'/report-chat'
    result=client.post(url,json={'message':'请引用费用承担的实际回应。','request_id':'raw-evidence'},headers=headers)
    assert result.status_code==200 and len(calls)==1
    prompt=requirements[0]
    raw_context=prompt.split('按问题检索的已保存成功模拟动作原文',1)[1]
    assert speech in raw_context and '已落实' not in raw_context and '"trace_rowid": 28' in raw_context
    assert '来源性质：'+label in result.json['data']['response']
    assert client.get(url).json['data']['messages'][-1]['content']==result.json['data']['response']

def test_workflow_allocation_reuses_frozen_simulation_after_journal_restart(browser):
    client,headers=browser;original,_=publish_case()
    owned=client.post('/api/workbench/public/'+original.project_id+'/fork',json={},headers=headers).json['data']
    owner=owned['workspace']['workspace_id'];pid=owned['project_id']
    first=workbench.create_policy_simulation(pid,'比较方案',owner,'workflow_111111111111')
    second=workbench.create_policy_simulation(pid,'比较方案',owner,'workflow_111111111111')
    assert first.simulation_id==second.simulation_id
    assert workbench.meta(pid)['simulation_ids']==[first.simulation_id]
    with pytest.raises(ValueError,match='冻结'):
        workbench.create_policy_simulation(pid,'另一方案',owner,'workflow_111111111111')

def test_report_followup_can_retrieve_conclusion_beyond_intro_limit():
    content='# 案例报告\n\n'+'早期材料描述。'*3500+'\n\n## 后续实施障碍\n\n供应商退出风险需要独立验证。\n\n## 实际互评方法\n\n本次未安排对照组。'
    context=workbench.relevant_report_context(SimpleNamespace(markdown_content=content),'供应商退出有哪些风险？')
    assert '供应商退出风险需要独立验证。' in context
    assert '本次未安排对照组。' in context
    assert '## 后续实施障碍' in context
