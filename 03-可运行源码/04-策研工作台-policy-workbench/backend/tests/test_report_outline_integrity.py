"""Mock-only checks: unusable outlines cannot become generic success."""
from copy import deepcopy
import json
from types import SimpleNamespace

import pytest

from app.services import report_agent as module
from app.services.report_agent import ReportAgent, ReportManager, ReportStatus
from app.utils.llm_client import LLMClient, LLMResponseError


GOOD = {"title": "登记机制的条件推演", "summary": "基于合成模拟记录讨论可核验条件。",
        "sections": [{"title": "互动记录与分歧"}, {"title": "约束与待验证条件"}]}


def agent_with(answers):
    agent = object.__new__(ReportAgent)
    agent.simulation_id = "sim_outline_fixture"
    agent.graph_id = "graph_outline_fixture"
    agent.simulation_requirement = "合成统一登记机制"
    agent.zep_tools = SimpleNamespace(get_simulation_context=lambda **kwargs: {})
    agent.report_logger = None
    agent.console_logger = None
    agent.calls = []
    def chat(**kwargs):
        agent.calls.append(deepcopy(kwargs))
        answer = answers[len(agent.calls) - 1]
        if isinstance(answer, Exception):
            raise answer
        return json.dumps(answer, ensure_ascii=False) if isinstance(answer, (list, dict)) else answer
    agent.llm = SimpleNamespace(chat=chat)
    return agent


def test_valid_outline_has_bounded_complete_request_and_preserved_progress():
    agent = agent_with([GOOD])
    progress = []
    outline = agent.plan_outline(lambda *args: progress.append(args))
    assert outline.title == GOOD["title"] and outline.summary == GOOD["summary"]
    assert [s.title for s in outline.sections] == [s["title"] for s in GOOD["sections"]]
    assert len(agent.calls) == 1 and agent.calls[0]["max_tokens"] == 6144
    assert agent.calls[0]["require_complete"] is True
    assert agent.calls[0]["response_format"] == {"type": "json_object"}
    assert [item[1] for item in progress] == [0, 30, 80, 100]


@pytest.mark.parametrize("bad", [
    {}, [], {**GOOD, "title": " "}, {**GOOD, "summary": ""},
    {**GOOD, "summary": None}, {**GOOD, "sections": []},
    {**GOOD, "sections": "章节"}, {**GOOD, "sections": [{"title": " "}]},
    {**GOOD, "sections": ["章节"]}, {**GOOD, "sections": [{"title": "同一章"}, {"title": " 同一章 "}]},
    {**GOOD, "sections": [{"title": "重复章节"}, {"title": "重复 章节"}]},
    {**GOOD, "sections": [{"title": str(i)} for i in range(4)]},
    '{"title": "不完整 JSON", "sections": [',
    LLMResponseError("truncated secret content", finish_reason="length", category="truncated_text"),
])
def test_bad_outline_gets_one_whole_regeneration_with_no_default(bad):
    agent = agent_with([bad, GOOD])
    outline = agent.plan_outline()
    assert outline.title == GOOD["title"] and len(agent.calls) == 2
    assert "重新完整生成" in agent.calls[1]["messages"][-1]["content"]
    assert all(call["require_complete"] is True for call in agent.calls)


def test_two_bad_outlines_raise_and_never_emit_success_callback():
    agent = agent_with([{}, {}])
    progress = []
    with pytest.raises(LLMResponseError) as captured:
        agent.plan_outline(lambda *args: progress.append(args))
    assert captured.value.category == "incomplete_report_outline"
    assert len(agent.calls) == 2 and all(item[1] != 100 for item in progress)


def test_transport_failure_propagates_immediately():
    agent = agent_with([TimeoutError("private provider error")])
    with pytest.raises(TimeoutError):
        agent.plan_outline()
    assert len(agent.calls) == 1


def test_logs_do_not_echo_bad_output_or_private_error(monkeypatch):
    messages = []
    monkeypatch.setattr(module.logger, "warning", lambda *args: messages.append(args))
    agent = agent_with([LLMResponseError("sk-private-provider-content"), GOOD])
    agent.plan_outline()
    assert "sk-private-provider-content" not in str(messages)
    assert "LLMResponseError" in str(messages)


def test_shared_llm_rejects_length_even_when_json_is_structurally_valid(monkeypatch):
    llm = object.__new__(LLMClient)
    responses = []
    def completion(**kwargs):
        responses.append(kwargs)
        return SimpleNamespace(choices=[SimpleNamespace(
            finish_reason="length" if len(responses) == 1 else "stop",
            message=SimpleNamespace(content=json.dumps(GOOD, ensure_ascii=False)))])
    monkeypatch.setattr(llm, "_create_completion", completion)
    agent = agent_with([])
    agent.llm = llm
    assert agent.plan_outline().title == GOOD["title"] and len(responses) == 2


def test_report_marks_outline_failure_without_publishing_outline_or_section(tmp_path):
    agent = agent_with([{}, {}])
    report = agent.generate_report(report_id="report_outline_failure_fixture")
    assert report.status == ReportStatus.FAILED
    assert ReportManager.get_report(report.report_id).status == ReportStatus.FAILED
    assert "outline" in report.error and len(agent.calls) == 2
    report_path = tmp_path / "uploads" / "reports" / report.report_id
    assert not (report_path / "outline.json").exists()
    assert not (report_path / "section_01.md").exists()
    assert not (report_path / "full_report.md").exists()
