from types import SimpleNamespace

import pytest

from app.utils.openai_chat_compat import (
    create_chat_completion,
    extract_chat_completion_text,
    is_gpt5_family,
)


class CompletionRecorder:
    def __init__(self, result=None, error=None):
        self.result = result or object()
        self.error = error
        self.calls = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        if self.error is not None:
            raise self.error
        return self.result


def client_for(recorder):
    return SimpleNamespace(chat=SimpleNamespace(completions=recorder))


def test_gpt5_uses_completion_token_limit_without_temperature():
    recorder = CompletionRecorder()
    messages = [{"role": "user", "content": "hello"}]

    result = create_chat_completion(
        client_for(recorder),
        model="gpt-5-2025-08-07",
        messages=messages,
        temperature=0.2,
        max_tokens=123,
        response_format={"type": "json_object"},
    )

    assert result is recorder.result
    assert recorder.calls == [
        {
            "model": "gpt-5-2025-08-07",
            "messages": messages,
            "max_completion_tokens": 123,
            "response_format": {"type": "json_object"},
        }
    ]


def test_legacy_model_preserves_original_request_shape():
    recorder = CompletionRecorder()
    messages = [{"role": "user", "content": "hello"}]

    create_chat_completion(
        client_for(recorder),
        model="third-party-chat-model",
        messages=messages,
        temperature=0.7,
        max_tokens=456,
        response_format={"type": "json_object"},
    )

    assert recorder.calls == [
        {
            "model": "third-party-chat-model",
            "messages": messages,
            "temperature": 0.7,
            "max_tokens": 456,
            "response_format": {"type": "json_object"},
        }
    ]


def test_provider_error_is_propagated_without_guessing_or_retrying():
    provider_error = RuntimeError("unsupported max_tokens due to a server outage")
    recorder = CompletionRecorder(error=provider_error)

    with pytest.raises(RuntimeError) as captured:
        create_chat_completion(
            client_for(recorder),
            model="legacy-model",
            messages=[],
            max_tokens=10,
        )

    assert captured.value is provider_error
    assert len(recorder.calls) == 1


@pytest.mark.parametrize('model',['qwen3.8-max','qwen3.8-max-0902'])
@pytest.mark.parametrize('format,budget',[(None,8192),({'type':'json_object'},4096),({'type':'json_schema'},4096)])
def test_qwen38_budget_keeps_thinking_and_preserves_answer_token_limit(monkeypatch,model,format,budget):
    for key in ['QWEN_THINKING_BUDGET','QWEN_STRUCTURED_THINKING_BUDGET']:monkeypatch.delenv(key,raising=False)
    recorder=CompletionRecorder()
    create_chat_completion(client_for(recorder),model=model,messages=[],max_tokens=16000,response_format=format)
    assert recorder.calls[0]['extra_body']=={'enable_thinking':True,'thinking_budget':budget}
    assert recorder.calls[0]['max_tokens']==16000 and 'stream' not in recorder.calls[0]


def test_explicit_structured_budget_survives_prompt_only_json_fallback(monkeypatch):
    monkeypatch.setenv('QWEN_THINKING_BUDGET','12345');monkeypatch.setenv('QWEN_STRUCTURED_THINKING_BUDGET','6000')
    recorder=CompletionRecorder()
    create_chat_completion(client_for(recorder),model='qwen3.8-max',messages=[],structured_output=True)
    assert recorder.calls[0]['extra_body']['thinking_budget']==6000 and 'response_format' not in recorder.calls[0]
    create_chat_completion(client_for(recorder),model='qwen3.8-max',messages=[])
    assert recorder.calls[1]['extra_body']['thinking_budget']==12345


@pytest.mark.parametrize('model',['qwen3.7-max','qwen3.8-omni-flash','qwen-plus','proxy/qwen3.8-max','gpt-5'])
def test_qwen_budget_never_leaks_into_unsupported_model_requests(monkeypatch,model):
    monkeypatch.setenv('QWEN_THINKING_BUDGET','invalid')
    recorder=CompletionRecorder();create_chat_completion(client_for(recorder),model=model,messages=[])
    assert 'extra_body' not in recorder.calls[0]


@pytest.mark.parametrize('value',['0','-1','1.5','nan'])
def test_invalid_qwen_budget_rejected_before_provider_call(monkeypatch,value):
    monkeypatch.setenv('QWEN_THINKING_BUDGET',value)
    recorder=CompletionRecorder()
    with pytest.raises(ValueError,match='QWEN_THINKING_BUDGET'):create_chat_completion(client_for(recorder),model='qwen3.8-max',messages=[])
    assert recorder.calls==[]


@pytest.mark.parametrize(
    ("model", "expected"),
    [
        ("gpt-5", True),
        (" GPT-5.1-mini ", True),
        ("gpt-4.1", False),
        ("my-gpt-5-proxy", False),
        (None, False),
    ],
)
def test_gpt5_family_detection(model, expected):
    assert is_gpt5_family(model) is expected


def test_extracts_text_from_supported_content_shapes():
    response = SimpleNamespace(
        choices=[
            SimpleNamespace(
                message=SimpleNamespace(
                    content=[
                        {"text": {"value": "first"}},
                        {"content": " second"},
                        SimpleNamespace(text=" third"),
                    ]
                )
            )
        ]
    )

    assert extract_chat_completion_text(response) == "first second third"
    assert extract_chat_completion_text(SimpleNamespace(choices=[])) == ""
