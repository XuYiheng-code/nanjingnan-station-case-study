"""OASIS model construction and real CAMEL request shapes without provider I/O."""
import ast
import asyncio
import os
from pathlib import Path
from types import SimpleNamespace
from typing import Any,Dict
import pytest
from app.utils.openai_chat_compat import qwen_thinking_options


@pytest.mark.parametrize('filename',['run_parallel_simulation.py','run_twitter_simulation.py','run_reddit_simulation.py'])
@pytest.mark.parametrize('model',['qwen3.8-max','legacy-model'])
def test_all_simulation_entrypoints_pass_budget_only_for_supported_model(monkeypatch,filename,model):
    path=Path(__file__).parents[1]/'scripts'/filename;tree=ast.parse(path.read_text())
    method=next(n for n in ast.walk(tree) if isinstance(n,ast.FunctionDef) and n.name==('create_model' if filename=='run_parallel_simulation.py' else '_create_model'))
    calls=[]
    namespace={'os':os,'Any':Any,'Dict':Dict,'ModelFactory':SimpleNamespace(create=lambda **kw:calls.append(kw) or object()),'ModelPlatformType':SimpleNamespace(OPENAI='openai')}
    exec(compile(ast.Module(body=[method],type_ignores=[]),str(path),'exec'),namespace)
    monkeypatch.setenv('LLM_API_KEY','test-only-key');monkeypatch.setenv('OPENAI_API_KEY','test-only-key')
    monkeypatch.setenv('LLM_MODEL_NAME',model);monkeypatch.setenv('LLM_BASE_URL','https://fixture.invalid');monkeypatch.setenv('OPENAI_API_BASE_URL','https://fixture.invalid')
    monkeypatch.setenv('QWEN_THINKING_BUDGET','8192')
    if filename=='run_parallel_simulation.py':namespace['create_model']({})
    else:namespace['_create_model'](SimpleNamespace(config={}))
    assert calls[0]['model_type']==model
    assert calls[0]['model_config_dict']==({'extra_body':{'enable_thinking':True,'thinking_budget':8192}} if model=='qwen3.8-max' else None)
    assert 'max_tokens' not in (calls[0]['model_config_dict'] or {})


def test_installed_camel_preserves_budget_in_sync_and_async_sdk_requests(monkeypatch):
    from camel.models import ModelFactory
    from camel.types import ModelPlatformType
    monkeypatch.setenv('QWEN_THINKING_BUDGET','8192')
    model=ModelFactory.create(model_platform=ModelPlatformType.OPENAI,model_type='qwen3.8-max',
                              model_config_dict={'extra_body':qwen_thinking_options('qwen3.8-max')},
                              api_key='test-only-key',url='https://fixture.invalid')
    calls=[];result=object()
    def record(**kwargs):calls.append(kwargs);return result
    async def arecord(**kwargs):return record(**kwargs)
    model._client=SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=record)))
    model._async_client=SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=arecord)))
    tools=[{'type':'function','function':{'name':'quote_post','parameters':{'type':'object'}}}]
    assert model._request_chat_completion([{'role':'user','content':'fixture'}],tools) is result
    assert asyncio.run(model._arequest_chat_completion([{'role':'user','content':'fixture'}],tools)) is result
    assert len(calls)==2
    for call in calls:
        assert call['extra_body']=={'enable_thinking':True,'thinking_budget':8192} and call['tools']==tools
        assert 'max_tokens' not in call
