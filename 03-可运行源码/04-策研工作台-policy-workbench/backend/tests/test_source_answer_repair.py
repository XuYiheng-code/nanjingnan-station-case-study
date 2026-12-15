"""Bounded source-answer repair with mocked SDK completions only."""
from copy import deepcopy
import io
import json
from types import SimpleNamespace

import pytest

from app.api import workbench
from app.config import Config
from app.utils.llm_client import LLMClient, LLMResponseError


MATERIALS=[{'id':'C_contract','text':'登记费用承担须按合同资料核实。','locator':'合成第1段'}]
GOOD={'response':'登记费用承担仍需按合同核实。[C_contract]','refs':['C_contract']}


def fake_answers(monkeypatch, answers):
    calls=[]
    monkeypatch.setattr(LLMClient,'__init__',lambda self: None)
    def chat_json(self,messages,**kwargs):
        calls.append((deepcopy(messages),kwargs))
        item=answers[len(calls)-1]
        if isinstance(item,Exception):raise item
        return deepcopy(item)
    monkeypatch.setattr(LLMClient,'chat_json',chat_json)
    return calls


@pytest.mark.parametrize('bad,code',[
    ({'response':'错误编号。[E_example]','refs':['E_example']},'refs_not_allowed'),
    ({'response':'伪序号。[1]','refs':['C_contract']},'body_refs_not_allowed'),
    ({'response':'未登记正文编号。[E_example]','refs':['C_contract']},'body_refs_not_allowed'),
    ({'response':'只有声明来源没有正文标记。','refs':['C_contract']},'missing_body_citation'),
    ({'response':'无refs字段。[C_contract]'},'refs_must_be_array'),
    ({'response':'错误类型。[C_contract]','refs':'C_contract'},'refs_must_be_array'),
    ({'response':'空引用。[C_contract]','refs':[]},'missing_refs'),
    ({'response':'','refs':['C_contract']},'missing_response_string'),
])
def test_source_errors_get_one_complete_repair_without_local_citation_substitution(monkeypatch,bad,code):
    original=deepcopy(bad);calls=fake_answers(monkeypatch,[bad,GOOD])
    result=workbench.answer_from_sources('登记费用承担',MATERIALS,[])
    assert len(calls)==2 and result['response']==GOOD['response']
    assert result['refs']==GOOD['refs'] and result['citations'][0]['id']=='C_contract'
    assert result['citations'][0]['text']==MATERIALS[0]['text'] and bad==original
    repair=json.loads(calls[1][0][-1]['content'])
    assert repair['allowed_citation_ids']==['C_contract']
    assert repair['previous_answer']==original and repair['validation_error']['code']==code
    assert '重新完整生成' in repair['task'] and '不能仅删除或替换引用' in repair['task']
    for _,options in calls:
        assert options['max_attempts']==1 and options['required_array_keys']==['refs']
        assert options['max_tokens']==6000


def test_two_invalid_answers_stop_and_never_manufacture_an_answer(monkeypatch):
    bad={'response':'伪引用。[E_example]','refs':['E_example']}
    calls=fake_answers(monkeypatch,[bad,bad])
    with pytest.raises(ValueError,match='经过一次修复后仍未通过'):
        workbench.answer_from_sources('登记费用承担',MATERIALS,[])
    assert len(calls)==2


def test_valid_answer_uses_one_request_and_preserves_literal_citation(monkeypatch):
    calls=fake_answers(monkeypatch,[GOOD])
    assert workbench.answer_from_sources('登记费用承担',MATERIALS,[])['response']==GOOD['response']
    assert len(calls)==1


def test_registered_refs_must_equal_body_not_hide_unused_source(monkeypatch):
    sources=MATERIALS+[{'id':'C_other','text':'登记费用属于其他合成条款。','locator':'第2段'}]
    bad={'response':'据合同核实。[C_contract]','refs':['C_contract','C_other']}
    calls=fake_answers(monkeypatch,[bad,GOOD])
    workbench.answer_from_sources('登记费用',sources,[])
    assert json.loads(calls[1][0][-1]['content'])['validation_error']['code']=='body_refs_differ_from_refs'


def test_actual_chat_json_rejects_length_and_disables_sdk_retry_before_bounded_repair(monkeypatch):
    calls=[];retry_options=[]
    class FakeSDK:
        def __init__(self):self.chat=SimpleNamespace(completions=SimpleNamespace(create=self.create))
        def with_options(self,**options):retry_options.append(options);return self
        def create(self,**kwargs):
            calls.append(kwargs)
            return SimpleNamespace(choices=[SimpleNamespace(finish_reason='length' if len(calls)==1 else 'stop',message=SimpleNamespace(content=json.dumps(GOOD)))])
    sdk=FakeSDK()
    def init(self):self.client=sdk;self.model='test-recording-only'
    monkeypatch.setattr(LLMClient,'__init__',init)
    result=workbench.answer_from_sources('登记费用承担',MATERIALS,[])
    assert result['response']==GOOD['response'] and len(calls)==2
    assert retry_options==[{'max_retries':0}]
    repair=json.loads(calls[1]['messages'][-1]['content'])
    assert repair['validation_error']['finish_reason']=='length' and repair['previous_answer'] is None
    assert all(c['max_tokens']==6000 for c in calls)


def test_second_structural_or_length_failure_does_not_trigger_third_request(monkeypatch):
    calls=fake_answers(monkeypatch,[LLMResponseError('safe schema error',category='invalid_json_schema'),LLMResponseError('safe cutoff',finish_reason='length')])
    with pytest.raises(ValueError,match='经过一次修复后仍未通过'):
        workbench.answer_from_sources('登记费用承担',MATERIALS,[])
    assert len(calls)==2


def test_failed_discussion_saves_no_assistant_and_receipt_prevents_paid_repeat(monkeypatch):
    monkeypatch.setenv('WORKBENCH_OPEN_ACCESS','true')
    monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED','false')
    monkeypatch.setenv('WORKBENCH_SECURE_COOKIE','false')
    monkeypatch.setenv('WORKBENCH_COOKIE_PATH','/')
    monkeypatch.setattr(Config,'GRAPH_BACKEND','local')
    from app import create_app
    client=create_app().test_client()
    csrf=client.get('/api/workbench/session').json['data']['csrf_token'];headers={'X-Workspace-CSRF':csrf}
    result=client.post('/api/workbench/projects',data={'name':'合成合同资料','question':'登记费用承担','files':(io.BytesIO('登记费用承担须按合同资料核实。'.encode()),'fixture.txt')},headers=headers)
    assert result.status_code==200
    project_id=result.json['data']['project_id']
    bad={'response':'错误编号。[E_example]','refs':['E_example']}
    calls=fake_answers(monkeypatch,[bad,bad])
    url='/api/workbench/projects/'+project_id+'/policy-dialogue'
    payload={'message':'讨论登记费用承担','launch':False,'request_id':'failed-source-discussion'}
    assert client.post(url,json=payload,headers=headers).status_code==400
    history=client.get(url).json['data']['messages']
    assert len(history)==1 and history[0]['role']=='user' and history[0]['status']=='pending'
    assert client.post(url,json=payload,headers=headers).status_code==409
    assert len(calls)==2 and all(x['role']!='assistant' for x in client.get(url).json['data']['messages'])
