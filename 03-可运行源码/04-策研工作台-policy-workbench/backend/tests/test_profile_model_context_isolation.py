"""Isolate retained rejected history from profile prompts without source edits."""
from copy import deepcopy
import json
from types import SimpleNamespace

import pytest

from app.services import oasis_profile_generator as module
from app.services.oasis_profile_generator import OasisProfileGenerator, _model_input_attributes
from app.services.zep_entity_reader import EntityNode


ATTRIBUTES = {
    "is_actor": True, "source_date": "2025-10-22", "source_quote": "接口尚未打通。",
    "source_evidence": [{"episode_id": "episode_current", "source_quote": "仍需核实合同责任。",
                         "original_model_summary": "REJECTED_NESTED_CLAIM"}],
    "source_summaries": [{"episode_id": "episode_current", "summary": "当前材料支持的摘要。"}],
    "current_source_summaries": [{"summary": "当前复核摘要。"}],
    "latest_status": "not_connected", "supplier_company_relationship": "unverified",
    "current_authority_status": "unverified", "data_available": False, "available_count": 0,
    "declared_scope": {"approval_authority": "unknown", "data_share_confirmed": False},
    "review_note": "现行职责尚未核实。",
    "original_model_summary": "REJECTED_OLD_SUMMARY",
    "original_model_source_summaries": [{"summary": "REJECTED_OLD_SOURCE_SUMMARY"}],
    "original_model_classification": "REJECTED_OLD_CLASSIFICATION",
    "original_model_future_field": "REJECTED_FUTURE_HISTORY_FIELD",
    "merged_original_attributes": [{"attributes": {"assertion": "REJECTED_MERGED_ATTRS"}}],
    "original_primary_proof": {"source_quote": "REJECTED_OLD_PROOF"},
    "semantic_review": {"statement": "仅来源时点说明，非现行授权确认。",
                        "review_note": "未知关系不得补成责任关系。",
                        "changes": [{"before": "REJECTED_REVIEW_BEFORE", "after": "REJECTED_AUDIT_RAW_BODY"}]},
    "case_source_review": {"statement": "辅助来源核对；非政策效果验证。",
                           "original_records": {"claim": "REJECTED_ORIGINAL_RECORD"}},
    "external_audit": {"file": "REJECTED_PRIVATE_AUDIT_PATH", "raw": "REJECTED_PRIVATE_AUDIT_BODY"},
}


def entity(typ="Company"):
    return EntityNode("actor_context_test", "合成主体", ["Entity", typ], "当前有来源的主体摘要。",
                      deepcopy(ATTRIBUTES), related_edges=[{"fact": "材料仅记载沟通联系。"}],
                      related_nodes=[{"name": "相关主体", "labels": ["Entity", "Company"], "summary": "相关当前摘要。"}])


def generator(monkeypatch):
    value = object.__new__(OasisProfileGenerator)
    value.model_name = "recorded-only"
    value.client = object()
    monkeypatch.setattr(value, "_search_zep_for_entity", lambda _: {"facts": [], "node_summaries": []})
    return value


def assert_history_absent(value):
    text = json.dumps(value, ensure_ascii=False) if not isinstance(value, str) else value
    assert "REJECTED_" not in text
    assert "original_model_" not in text
    assert "merged_original_attributes" not in text and "original_primary_proof" not in text


def test_current_facts_and_negative_states_retained_history_removed_without_mutation():
    original = deepcopy(ATTRIBUTES)
    filtered = _model_input_attributes(ATTRIBUTES)
    assert_history_absent(filtered)
    for key in ("source_date", "source_quote", "source_summaries", "current_source_summaries",
                "latest_status", "supplier_company_relationship", "current_authority_status",
                "data_available", "available_count", "declared_scope", "review_note"):
        assert filtered[key] == original[key]
    assert filtered["source_evidence"][0]["episode_id"] == "episode_current"
    assert filtered["source_evidence"][0]["source_quote"] == "仍需核实合同责任。"
    assert "仅来源时点说明，非现行授权确认。" in filtered["current_review_notes"]
    assert "未知关系不得补成责任关系。" in filtered["current_review_notes"]
    assert ATTRIBUTES == original
    filtered["declared_scope"]["approval_authority"] = "test copy mutation"
    filtered["source_summaries"][0]["summary"] = "test copy mutation"
    assert ATTRIBUTES == original


def test_filter_is_idempotent_and_nested_history_cannot_reenter():
    first = _model_input_attributes(ATTRIBUTES)
    assert _model_input_attributes(first) == first
    value = {"nested": [{"Original_Model_Summary": "REJECTED_CASEFOLD", "source_quote": "当前引文。",
                         "review_audit": {"changes": ["REJECTED_NESTED_AUDIT"]}}]}
    assert _model_input_attributes(value) == {"nested": [{"source_quote": "当前引文。"}]}


def test_entity_context_uses_current_attrs_and_keeps_false_zero_and_related_facts(monkeypatch):
    value, source = generator(monkeypatch), entity()
    original = deepcopy(source.to_dict())
    context = value._build_entity_context(source)
    assert_history_absent(context)
    for text in ("2025-10-22", "接口尚未打通", "not_connected", "unverified", "data_available: False",
                 "available_count: 0", "材料仅记载沟通联系", "相关当前摘要", "现行职责尚未核实"):
        assert text in context
    assert source.to_dict() == original


@pytest.mark.parametrize("method", ["_build_individual_persona_prompt", "_build_group_persona_prompt"])
def test_both_direct_prompt_builders_share_history_filter_and_authority_boundaries(monkeypatch, method):
    value = generator(monkeypatch)
    original = deepcopy(ATTRIBUTES)
    prompt = getattr(value, method)("合成主体", "Company", "当前摘要。", ATTRIBUTES, "当前来源上下文。")
    assert_history_absent(prompt)
    assert "接口尚未打通" in prompt and "unverified" in prompt
    assert "沟通、联系或配合不等于审批、隶属或授权" in prompt
    assert "未知关系不得升级为行政职权或合同责任" in prompt
    assert "不能替代来源证据" in prompt
    assert ATTRIBUTES == original


def test_profile_entry_does_not_pass_raw_history_to_model_generation(monkeypatch):
    value, source = generator(monkeypatch), entity()
    original = deepcopy(source.to_dict())
    calls = []
    def capture(**kwargs):
        calls.append(deepcopy(kwargs))
        return {"bio": "合成摘要", "persona": "当前材料构造的合成主体。"}
    monkeypatch.setattr(value, "_generate_profile_with_llm", capture)
    profile = value.generate_profile_from_entity(source, user_id=0)
    assert profile.source_entity_uuid == source.uuid and len(calls) == 1
    assert_history_absent(calls[0]["entity_attributes"])
    assert_history_absent(calls[0]["context"])
    assert calls[0]["entity_summary"] == source.summary
    assert source.to_dict() == original


@pytest.mark.parametrize("typ", ["Person", "Company"])
def test_direct_model_entry_for_both_entity_kinds_uses_filtered_prompts(monkeypatch, typ):
    value = generator(monkeypatch)
    calls = []
    answer = {"bio": "合成主体", "persona": "仅当前资料的合成设定。", "age": None,
              "gender": None, "mbti": None, "country": None, "profession": None, "interested_topics": []}
    def completion(*args, **kwargs):
        calls.append(deepcopy(kwargs))
        return SimpleNamespace(choices=[SimpleNamespace(finish_reason="stop",
            message=SimpleNamespace(content=json.dumps(answer, ensure_ascii=False)))])
    monkeypatch.setattr(module, "create_chat_completion", completion)
    original = deepcopy(ATTRIBUTES)
    assert value._generate_profile_with_llm("合成主体", typ, "当前摘要。", ATTRIBUTES, "当前来源。") == answer
    assert len(calls) == 1 and calls[0]["max_tokens"] == 6144
    assert_history_absent(calls[0]["messages"])
    assert "未知关系不得升级为行政职权或合同责任" in calls[0]["messages"][0]["content"]
    assert ATTRIBUTES == original


def test_source_storage_export_keeps_full_audit_history():
    source = entity()
    filtered = _model_input_attributes(source.attributes)
    assert_history_absent(filtered)
    exported = source.to_dict()["attributes"]
    assert exported == ATTRIBUTES
    assert exported["original_model_summary"] == "REJECTED_OLD_SUMMARY"
    assert exported["semantic_review"]["changes"][0]["before"] == "REJECTED_REVIEW_BEFORE"
