"""Mocked prompt checks; these do not certify model output or forecast accuracy."""
import json
from types import SimpleNamespace

import pytest

from app.services.report_agent import (
    PLAN_USER_PROMPT_TEMPLATE, REACT_OBSERVATION_TEMPLATE, RESEARCH_BOUNDARIES,
    ReportAgent, ReportOutline, ReportSection, SECTION_SYSTEM_PROMPT_TEMPLATE,
    TOOL_DESC_INSIGHT_FORGE, TOOL_DESC_PANORAMA_SEARCH,
)


INSTRUCTION = "评估统一事项登记；不新增行政授权；分析条件成立、受阻与第二轮反馈调整。"


def assert_conditional_contract(text):
    assert "条件 → 实际回应证据及精确定位 → 机制解释 → 可能走向 → 可检验指标" in text
    assert "同一运行记录上的条件性推断，不是多个已运行方案" in text
    assert "不能只输出缺口表或空洞免责" in text
    assert "不能把新增调度授权或新增审批权列为方案成立的必要条件" in text
    assert "权限待核不等于授权不足，接口状态待核不等于未打通" in text
    assert "沟通、联系或配合不等于审批、隶属或授权" in text


def assert_record_contract(text):
    assert "本次run/config/audit及已保存动作记录" in text
    assert "不能从图谱节点数、摘要或模型估计猜出" in text
    assert "核对分项总和与总数一致" in text
    assert "缺失目标只能写讨论对象或角色自述" in text
    assert "实际reply/quote关系和保存的目标ID" in text
    assert "供应商归属、交警或其他专业部门的法定职权" in text
    assert "标注模型偏差" in text
    assert "没有实测数据、真实对照" in text and "不能给效果、频率或概率" in text


def test_actual_outline_request_preserves_instruction_and_condition_paths():
    agent = object.__new__(ReportAgent)
    agent.graph_id = "synthetic_graph"
    agent.simulation_requirement = INSTRUCTION
    agent.zep_tools = SimpleNamespace(get_simulation_context=lambda **kwargs: {})
    calls = []
    def chat(**kwargs):
        calls.append(kwargs)
        return json.dumps({"title": "统一登记的条件性路径", "summary": "合成记录的条件性讨论。",
                           "sections": [{"title": "条件、回应与可能走向"}]}, ensure_ascii=False)
    agent.llm = SimpleNamespace(chat=chat)
    assert len(agent.plan_outline().sections) == 1
    text = "\n".join(message["content"] for message in calls[0]["messages"])
    assert INSTRUCTION in text
    assert_conditional_contract(text)
    assert_record_contract(text)
    assert "上帝视角" not in text and "1–3" in text
    assert calls[0]["max_tokens"] == 6144 and calls[0]["require_complete"] is True


def test_actual_section_request_receives_path_evidence_and_role_drift_rules(monkeypatch):
    agent = object.__new__(ReportAgent)
    agent.simulation_requirement = INSTRUCTION
    agent.report_logger = None
    monkeypatch.setattr(agent, "_get_tools_description", lambda: "合成检索工具")
    calls = []
    class StopBeforeModel(Exception):
        pass
    def chat(**kwargs):
        calls.append(kwargs)
        raise StopBeforeModel
    agent.llm = SimpleNamespace(chat=chat)
    with pytest.raises(StopBeforeModel):
        agent._generate_section_react(ReportSection("条件性走向"),
            ReportOutline("合成报告", "条件性推断", [ReportSection("条件性走向")]), [])
    text = "\n".join(message["content"] for message in calls[0]["messages"])
    assert INSTRUCTION in text
    assert_conditional_contract(text)
    assert_record_contract(text)
    assert "少量逐字短引文或带定位的转述" in text
    assert "不能把翻译当逐字原话" in text
    assert "上帝视角" not in text and "大量引用原文来展示模拟效果" not in text
    assert calls[0]["max_tokens"] == 10240 and calls[0]["require_complete"] is True


def test_templates_still_format_without_new_placeholders_or_fabricated_counts():
    plan = PLAN_USER_PROMPT_TEMPLATE.format(simulation_requirement=INSTRUCTION, total_nodes=3,
        total_edges=2, entity_types=["Company"], total_entities=3, related_facts_json="[]")
    section = SECTION_SYSTEM_PROMPT_TEMPLATE.format(report_title="合成", report_summary="合成",
        simulation_requirement=INSTRUCTION, section_title="路径", tools_description="合成工具")
    observation = REACT_OBSERVATION_TEMPLATE.format(tool_name="quick_search", result="合成已存记录。",
        tool_calls_count=1, max_tool_calls=5, used_tools_str="quick_search", unused_hint="")
    assert INSTRUCTION in plan and INSTRUCTION in section
    assert "有定位的转述" in observation
    assert "6/3/1" not in RESEARCH_BOUNDARIES and "7/3/1" not in RESEARCH_BOUNDARIES
    assert "不保证模型语义正确" in RESEARCH_BOUNDARIES


def test_graph_tool_descriptions_do_not_certify_semantic_search_or_temporal_validity():
    assert "BM25" in TOOL_DESC_INSIGHT_FORGE
    assert "最全面" not in TOOL_DESC_INSIGHT_FORGE and "最深度" not in TOOL_DESC_INSIGHT_FORGE
    assert "valid_at" in TOOL_DESC_PANORAMA_SEARCH and "None" in TOOL_DESC_PANORAMA_SEARCH
    assert "不自动认证现行有效性" in TOOL_DESC_PANORAMA_SEARCH
    for description in (TOOL_DESC_INSIGHT_FORGE, TOOL_DESC_PANORAMA_SEARCH):
        assert "source_quote" in description and "模型整理" in description
