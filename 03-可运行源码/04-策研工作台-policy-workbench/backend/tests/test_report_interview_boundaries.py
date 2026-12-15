"""Mocked provider/IPC checks; never create an interview or alter a live run."""
from types import SimpleNamespace
import json

import pytest

from app.services.report_agent import ReportAgent, ReportOutline, ReportSection
from app.services.simulation_ipc import SimulationIPCClient
from app.services.simulation_runner import SimulationRunner
from app.services.zep_tools import AgentInterview, ZepToolsService


def forbidden(*args, **kwargs):
    pytest.fail('Closed/empty interviews must not request new model answers')


def interview_service(monkeypatch, alive=False):
    service = object.__new__(ZepToolsService)
    service._llm_client = SimpleNamespace(chat=forbidden, chat_json=forbidden)
    profiles = [{'realname': '合成主体甲', 'profession': '合成角色', 'bio': '测试画像'}]
    monkeypatch.setattr(service, '_load_agent_profiles', lambda simulation_id: profiles)
    monkeypatch.setattr(SimulationIPCClient, 'check_env_alive', lambda self: alive)
    return service, profiles


def test_closed_empty_interview_is_explicitly_empty_without_model_or_live_api(monkeypatch):
    service, _ = interview_service(monkeypatch)
    monkeypatch.setattr(SimulationRunner, 'get_interview_history', lambda *a, **k: [])
    monkeypatch.setattr(SimulationRunner, 'interview_agents_batch', forbidden)
    result = service.interview_agents('sim_fixture', '新的问题')
    assert result.interviewed_count == 0 and result.interviews == []
    assert result.source_mode == 'archived_simulated_interview'
    assert result.to_dict()['evidence_type'] == 'simulated_agent_interview'
    text = result.to_text()
    assert '0 / 1' in text and '不能补造采访回答' in text
    assert '不是真人证言' in text and '不执行新提问' in text
    assert '报告期画像问答' in text and '不得当作原轮次' in text


def test_archived_reply_keeps_saved_question_timestamp_and_stage_separate(monkeypatch):
    service, _ = interview_service(monkeypatch)
    row = {'agent_id': 0, 'platform': 'reddit', 'timestamp': '2026-01-02T03:04:05',
           'prompt': '已存问题', 'response': '合成保存回答；尚需确认职责。'}
    monkeypatch.setattr(SimulationRunner, 'get_interview_history', lambda *a, **k: [row])
    monkeypatch.setattr(SimulationRunner, 'interview_agents_batch', forbidden)
    result = service.interview_agents('sim_fixture', '另一新问题')
    assert result.interviewed_count == 1
    item = result.interviews[0]
    assert item.question == row['prompt'] and item.response.endswith(row['response'])
    assert row['timestamp'] in item.response and '非原轮次动作' in item.response
    assert '可能不覆盖当前请求的新问题' in result.summary


def test_successful_api_without_replies_does_not_count_attempts_as_interviews(monkeypatch):
    service, profiles = interview_service(monkeypatch, alive=True)
    monkeypatch.setattr(service, '_select_agents_for_interview', lambda **k: (profiles, [0], '合成选择'))
    monkeypatch.setattr(SimulationRunner, 'interview_agents_batch', lambda **k: {'success': True, 'result': {'results': {}}})
    result = service.interview_agents('sim_fixture', '条件', custom_questions=['问题'])
    assert result.source_mode == 'live_simulation_interview'
    assert result.interviewed_count == 0 and result.interviews == []


def assert_evidence_rules(prompt):
    assert '模拟采访是额外模型问答' in prompt
    assert '报告期画像问答' in prompt and '0份记录不可补造' in prompt
    assert '未激活主体' in prompt and '没有实际执行记录' in prompt
    assert '成本测量' in prompt and '不得声称' in prompt
    assert '没有实际执行baseline' in prompt
    assert '预测准确率或现实发生概率' in prompt
    assert '不据此推定2026年现行权限' in prompt


def test_outline_and_section_requests_receive_evidence_rules(monkeypatch):
    agent = object.__new__(ReportAgent)
    agent.graph_id = 'fixture_graph'
    agent.report_logger = None
    agent.simulation_requirement = '合成方案'
    agent.zep_tools = SimpleNamespace(get_simulation_context=lambda **k: {})
    captured = []
    agent.llm = SimpleNamespace(chat=lambda **k: (captured.append(k['messages'][0]['content']) or json.dumps({
        'title': '条件分析', 'summary': '待验证', 'sections': [{'title': '一'}, {'title': '二'}]}, ensure_ascii=False)))
    outline = agent.plan_outline()
    assert_evidence_rules(captured[0])

    class CaptureStop(Exception):
        pass

    def capture_section(**kwargs):
        assert kwargs['require_complete'] is True and kwargs['max_tokens'] == 10240
        captured.append(kwargs['messages'][0]['content'])
        raise CaptureStop

    monkeypatch.setattr(agent, '_get_tools_description', lambda: '测试工具')
    agent.llm = SimpleNamespace(chat=capture_section)
    with pytest.raises(CaptureStop):
        agent._generate_section_react(ReportSection(title='一'), outline, [])
    assert_evidence_rules(captured[-1])
    assert '68%' not in captured[-1]


def test_interview_summary_request_carries_simulation_not_real_testimony_boundary(monkeypatch):
    service, _ = interview_service(monkeypatch)
    captured = []
    service._llm_client = SimpleNamespace(chat=lambda **k: (captured.append(k['messages']) or '测试摘要'))
    response = service._generate_interview_summary([
        AgentInterview('合成主体', '合成角色', '画像', '问题', '没有测量实际办理时间。')], '条件')
    assert response == '测试摘要'
    system = captured[0][0]['content']
    assert '不是真人证言或历史事实' in system
    assert '没有实际baseline' in system and '未测量的耗时' in system
    assert '不得当作原轮次' in system


def test_tool_description_does_not_call_model_interviews_non_simulated():
    from app.services.report_agent import TOOL_DESC_INTERVIEW_AGENTS
    assert '这不是LLM模拟' not in TOOL_DESC_INTERVIEW_AGENTS
    assert '不是真人证言' in TOOL_DESC_INTERVIEW_AGENTS
    assert '本工具不提供关闭后的画像问答' in TOOL_DESC_INTERVIEW_AGENTS


@pytest.mark.parametrize('content', ['', '正文在此停止，', '完整句子。\n\n参考（Ostrom，2009，来源', '他说：“合成未闭合内容。', '> "未闭合采访。'])
def test_clear_report_cutoffs_are_rejected(content):
    from app.services.report_agent import validate_report_section
    from app.utils.llm_client import LLMResponseError
    with pytest.raises(LLMResponseError) as captured:
        validate_report_section(content)
    assert captured.value.category == 'incomplete_report_section'
    assert content not in str(captured.value) if content else True


@pytest.mark.parametrize('content', ['结论为待验证推断。', '他说：“仅合成保存内容。”（模拟动作；trace:26）', '**边界**\n\n- 无真实对照；\n- 未测量耗时。'])
def test_complete_sections_with_quotes_and_locators_remain_accepted(content):
    from app.services.report_agent import validate_report_section
    validate_report_section(content)


def test_cutoff_section_persists_failed_report_before_section_publication(monkeypatch, tmp_path):
    from app.services.report_agent import ReportManager, ReportStatus
    agent = object.__new__(ReportAgent)
    agent.simulation_id = 'sim_fixture'
    agent.graph_id = 'fixture_graph'
    agent.simulation_requirement = '合成条件'
    agent.report_logger = None
    agent.console_logger = None
    monkeypatch.setattr(agent, 'plan_outline', lambda **k: ReportOutline('标题', '待验证', [ReportSection('章节')]))
    monkeypatch.setattr(agent, '_generate_section_react', lambda **k: '完整段落。\n\n参考（Ostrom，2009，来源')
    report = agent.generate_report(report_id='report_fixture')
    assert report.status == ReportStatus.FAILED and 'incomplete' in report.error
    assert ReportManager.get_report('report_fixture').status == ReportStatus.FAILED
    assert not (tmp_path/'uploads'/'reports'/'report_fixture'/'section_01.md').exists()


def test_report_chat_rejects_provider_cutoff_but_accepts_short_unpunctuated_answer(monkeypatch):
    from app.services.report_agent import ReportManager
    from app.utils.llm_client import LLMClient, LLMResponseError
    monkeypatch.setattr(ReportManager, 'get_report_by_simulation', lambda _: None)
    agent = object.__new__(ReportAgent)
    agent.simulation_id = 'sim_fixture'
    agent.simulation_requirement = '合成条件'
    monkeypatch.setattr(agent, '_get_tools_description', lambda: '')
    client = object.__new__(LLMClient)
    agent.llm = client
    response = SimpleNamespace(choices=[SimpleNamespace(finish_reason='length', message=SimpleNamespace(content='合成私有截断'))])
    monkeypatch.setattr(client, '_create_completion', lambda **k: response)
    with pytest.raises(LLMResponseError) as captured:
        agent.chat('为什么？')
    assert captured.value.category == 'truncated_text'
    response.choices[0].finish_reason = 'stop'
    response.choices[0].message.content = '需核对'
    assert agent.chat('为什么？')['response'] == '需核对'
