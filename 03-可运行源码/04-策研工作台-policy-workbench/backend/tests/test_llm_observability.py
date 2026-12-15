"""Safe request lifecycle logging; all providers here are explicit test doubles."""
from types import SimpleNamespace
import pytest
from app.utils import llm_client as module


class Records:
    def __init__(self):self.lines=[]
    def info(self,template,*args):self.lines.append(template % args)
    def warning(self,template,*args):self.lines.append(template % args)


@pytest.mark.parametrize('failed',[False,True])
def test_request_lifecycle_identifies_wait_without_logging_content(monkeypatch,failed):
    records=Records();monkeypatch.setattr(module,'logger',records)
    error=RuntimeError('PROVIDER_BODY_SECRET api_key=KEY_SECRET')
    response=SimpleNamespace(choices=[SimpleNamespace(finish_reason='stop',message=SimpleNamespace(content='RESPONSE_SECRET'))])
    def send(*args,**kwargs):
        assert kwargs['messages'][0]['content']=='PROMPT_SECRET'
        if failed:raise error
        return response
    monkeypatch.setattr(module,'create_chat_completion',send)
    client=object.__new__(module.LLMClient);client.client=object();client.model='fixture-model'
    kwargs=dict(messages=[{'role':'user','content':'PROMPT_SECRET'}],temperature=.3,max_tokens=None,response_format=None)
    if failed:
        with pytest.raises(RuntimeError) as raised:client._create_completion(**kwargs)
        assert raised.value is error
    else:assert client._create_completion(**kwargs) is response
    assert len(records.lines)==2
    first,last=records.lines
    request_id=first.split('request_id=')[1].split()[0]
    assert request_id in last and 'fixture-model' in first and 'thread=' in first
    assert 'started_at=' in first and 'ended_at=' in last and 'elapsed_seconds=' in last
    assert ('error_type=RuntimeError' if failed else 'finish_reason=stop') in last
    assert not any(secret in '\n'.join(records.lines) for secret in ['PROMPT_SECRET','RESPONSE_SECRET','PROVIDER_BODY_SECRET','KEY_SECRET'])


def test_unset_transport_options_preserve_sdk_defaults_and_explicit_env_is_applied(monkeypatch):
    calls=[]
    monkeypatch.setattr(module,'OpenAI',lambda **kwargs:calls.append(kwargs) or object())
    for key in ['LLM_REQUEST_TIMEOUT_SECONDS','LLM_MAX_RETRIES']:monkeypatch.delenv(key,raising=False)
    module.LLMClient(api_key='test-only-key',base_url='https://fixture.invalid',model='fixture')
    assert 'timeout' not in calls[-1] and 'max_retries' not in calls[-1]
    monkeypatch.setenv('LLM_REQUEST_TIMEOUT_SECONDS','1200');monkeypatch.setenv('LLM_MAX_RETRIES','0')
    module.LLMClient(api_key='test-only-key',base_url='https://fixture.invalid',model='fixture')
    assert calls[-1]['timeout']==1200 and calls[-1]['max_retries']==0


@pytest.mark.parametrize('name,value',[('LLM_REQUEST_TIMEOUT_SECONDS','0'),('LLM_REQUEST_TIMEOUT_SECONDS','nan'),
                                      ('LLM_REQUEST_TIMEOUT_SECONDS','bad'),('LLM_MAX_RETRIES','-1'),('LLM_MAX_RETRIES','1.5')])
def test_invalid_transport_configuration_fails_before_provider_initialization(monkeypatch,name,value):
    for key in ['LLM_REQUEST_TIMEOUT_SECONDS','LLM_MAX_RETRIES']:monkeypatch.delenv(key,raising=False)
    monkeypatch.setenv(name,value)
    monkeypatch.setattr(module,'OpenAI',lambda **kwargs:pytest.fail('SDK must not initialize with invalid transport options'))
    with pytest.raises(ValueError,match=name):module.LLMClient(api_key='test-only-key')
