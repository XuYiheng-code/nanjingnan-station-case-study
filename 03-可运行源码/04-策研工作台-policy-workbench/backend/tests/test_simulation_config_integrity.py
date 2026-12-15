"""Complete configuration generation using recorded mocks; no paid model calls."""
from copy import deepcopy
import json
from types import SimpleNamespace

import pytest

from app.services import simulation_config_generator as module
from app.services.simulation_config_generator import SimulationConfigGenerator
from app.services.zep_entity_reader import EntityNode
from app.utils.llm_client import LLMClient, LLMResponseError


ENTITIES = [EntityNode(f"actor-{i}", f"合成主体{i}", ["Entity", "GovernmentAgency"], "合成材料", {}) for i in range(2)]
TIME = {"total_simulation_hours": 24, "minutes_per_round": 60, "agents_per_hour_min": 1,
        "agents_per_hour_max": 2, "peak_hours": [19], "off_peak_hours": [0],
        "morning_hours": [8], "work_hours": [9, 10], "reasoning": "研究参数，可调整。"}
EVENT = {"hot_topics": ["登记机制"], "narrative_direction": "讨论协同条件。",
         "initial_posts": [{"content": "假设讨论统一登记机制。", "poster_type": "GovernmentAgency"}],
         "reasoning": "研究者设置的初始情景。"}


def actor_config(actor_id):
    return {"agent_id": actor_id, "activity_level": 0.5, "posts_per_hour": 1,
            "comments_per_hour": 2, "active_hours": [9, 10], "response_delay_min": 5,
            "response_delay_max": 60, "sentiment_bias": 0, "stance": "neutral", "influence_weight": 1}


AGENTS = {"agent_configs": [actor_config(0), actor_config(1)]}


def generator(answers):
    result = SimulationConfigGenerator.__new__(SimulationConfigGenerator)
    result.model_name = "recorded-only-model"
    result.base_url = "https://example.invalid/v1"
    result.calls = []
    def chat(**kwargs):
        result.calls.append(deepcopy(kwargs))
        answer = answers[len(result.calls) - 1]
        if isinstance(answer, Exception):
            raise answer
        return json.dumps(answer, ensure_ascii=False) if isinstance(answer, (dict, list)) else answer
    result.llm = SimpleNamespace(chat=chat)
    return result


def test_valid_complete_config_retains_interface_and_explicit_sources():
    gen = generator([TIME, EVENT, AGENTS])
    params = gen.generate_config("sim_test", "proj_test", "graph_test", "评估登记机制", "合成原始材料", ENTITIES)
    value = params.to_dict()
    assert len(value["agent_configs"]) == 2 and [a["entity_uuid"] for a in value["agent_configs"]] == [e.uuid for e in ENTITIES]
    assert value["event_config"]["initial_posts"][0]["poster_agent_id"] == 0
    assert [call["max_tokens"] for call in gen.calls] == [2048, 6144, 8192]
    assert all(call["require_complete"] is True for call in gen.calls)
    metadata = value["generation_metadata"]
    assert len(metadata["input_sha256"]) == 64
    assert metadata["time_config"]["source"] == "model_research_parameter"
    assert metadata["event_config"]["initial_posts"] == "researcher_setting_not_observed_action"
    assert metadata["agent_configs"]["agent_ids"] == [0, 1]
    assert metadata["platform_configs"]["source"] == "technical_default"
    assert "not_real_world_measurements" in metadata["measurement_status"]
    assert json.loads(params.to_json())["simulation_id"] == "sim_test"


@pytest.mark.parametrize("bad", [
    {"agent_configs": [actor_config(0)]},
    {"agent_configs": [actor_config(0), actor_config(0)]},
    {"agent_configs": [actor_config(0), actor_config(99)]},
    {"agent_configs": [actor_config(0), {**actor_config(1), "agent_id": True}]},
    {"agent_configs": [actor_config(0), {**actor_config(1), "entity_uuid": "foreign-actor"}]},
    {"agent_configs": [actor_config(0), {**actor_config(1), "stance": "支持"}]},
    {"agent_configs": [actor_config(0), {**actor_config(1), "activity_level": 1.1}]},
    {"agent_configs": [actor_config(0), {**actor_config(1), "active_hours": [9, 24]}]},
    {"agent_configs": [actor_config(0), {**actor_config(1), "response_delay_max": 1}]},
    {"agent_configs": [actor_config(0), {**actor_config(1), "sentiment_bias": float("nan")}]},
    {"agent_configs": []},
    {"agent_configs": {}},
])
def test_agent_missing_duplicate_foreign_or_invalid_never_becomes_rule_success(monkeypatch, bad):
    gen = generator([bad, bad])
    monkeypatch.setattr(gen, "_generate_agent_config_by_rule", lambda _: pytest.fail("silent rule fallback"))
    with pytest.raises(ValueError, match="一次完整重试"):
        gen._generate_agent_configs_batch("上下文", ENTITIES, 0, "登记机制")
    assert len(gen.calls) == 2


def test_agent_batch_ids_are_exact_and_nonzero_batches_work():
    gen = generator([{"agent_configs": [actor_config(15), actor_config(16)]}])
    values = gen._generate_agent_configs_batch("上下文", ENTITIES, 15, "登记机制")
    assert [v.agent_id for v in values] == [15, 16]
    assert [v.entity_uuid for v in values] == [e.uuid for e in ENTITIES]


@pytest.mark.parametrize("bad", [
    {}, {**TIME, "agents_per_hour_max": 3}, {**TIME, "minutes_per_round": 0},
    {**TIME, "work_hours": [9, 9]}, {**TIME, "total_simulation_hours": "24"},
    {**TIME, "agents_per_hour_min": 2, "agents_per_hour_max": 1},
])
def test_invalid_time_never_silently_clipped_or_falls_back(monkeypatch, bad):
    gen = generator([bad, bad])
    monkeypatch.setattr(gen, "_get_default_time_config", lambda _: pytest.fail("silent time fallback"))
    with pytest.raises(ValueError, match="一次完整重试"):
        gen._generate_time_config("上下文", 2)
    with pytest.raises(ValueError):
        gen._parse_time_config(bad, 2)


@pytest.mark.parametrize("bad", [
    {}, {**EVENT, "initial_posts": []}, {**EVENT, "hot_topics": "关键词"},
    {**EVENT, "initial_posts": [{"content": "条件", "poster_type": "ForeignType"}]},
    {**EVENT, "initial_posts": [{"content": "条件", "poster_type": "GovernmentAgency", "poster_agent_id": 9}]},
    {**EVENT, "scheduled_events": [{"content": "尚未支持的定时设置"}]},
])
def test_event_must_have_real_types_and_supported_structure(bad):
    gen = generator([bad, bad])
    with pytest.raises(ValueError, match="一次完整重试"):
        gen._generate_event_config("上下文", "登记机制", ENTITIES)


@pytest.mark.parametrize("bad", [
    '{"agent_configs": [{"agent_id": 0', [actor_config(0)],
    LLMResponseError("truncated", finish_reason="length", category="truncated_text"),
])
def test_partial_json_or_length_requires_whole_regeneration_not_bracket_patch(monkeypatch, bad):
    gen = generator([bad, AGENTS])
    monkeypatch.setattr(gen, "_fix_truncated_json", lambda _: pytest.fail("local partial repair"))
    monkeypatch.setattr(gen, "_try_fix_config_json", lambda _: pytest.fail("local partial repair"))
    values = gen._generate_agent_configs_batch("上下文", ENTITIES, 0, "登记机制")
    assert len(values) == 2 and len(gen.calls) == 2
    assert "重新完整生成" in gen.calls[-1]["messages"][-1]["content"]


@pytest.mark.parametrize("stage", ["time", "event", "agents"])
def test_transport_failure_propagates_without_automatic_content_retry_or_fallback(stage):
    gen = generator([TimeoutError("secret-provider-message-never-log")])
    with pytest.raises(TimeoutError):
        if stage == "time":
            gen._generate_time_config("上下文", 2)
        elif stage == "event":
            gen._generate_event_config("上下文", "登记机制", ENTITIES)
        else:
            gen._generate_agent_configs_batch("上下文", ENTITIES, 0, "登记机制")
    assert len(gen.calls) == 1


def test_content_error_logs_do_not_expose_response_or_provider_secret(monkeypatch):
    warnings = []
    monkeypatch.setattr(module.logger, "warning", lambda *args: warnings.append(args))
    gen = generator([LLMResponseError("sk-private-content-secret"), TIME])
    assert gen._generate_time_config("private prompt text", 2) == TIME
    assert "sk-private-content-secret" not in str(warnings) and "private prompt" not in str(warnings)


def test_initialization_uses_shared_timeout_retry_client(monkeypatch):
    recorded = []
    monkeypatch.setenv("LLM_REQUEST_TIMEOUT_SECONDS", "37")
    monkeypatch.setenv("LLM_MAX_RETRIES", "0")
    monkeypatch.setattr("app.utils.llm_client.OpenAI", lambda **kwargs: recorded.append(kwargs) or SimpleNamespace())
    gen = SimulationConfigGenerator(api_key="sk-recording-only", base_url="https://example.invalid/v1", model_name="recorded")
    assert isinstance(gen.llm, LLMClient)
    assert recorded[0]["timeout"] == 37 and recorded[0]["max_retries"] == 0
    assert gen.client is gen.llm.client


def test_shared_chat_rejects_valid_but_truncated_json_before_validation(monkeypatch):
    from app.utils import llm_client
    llm = LLMClient.__new__(LLMClient)
    llm.client = SimpleNamespace()
    llm.model = "recording-only"
    calls = []
    def completion(*args, **kwargs):
        calls.append(kwargs)
        return SimpleNamespace(choices=[SimpleNamespace(finish_reason="length" if len(calls) == 1 else "stop",
            message=SimpleNamespace(content=json.dumps(TIME)))])
    monkeypatch.setattr(llm_client, "create_chat_completion", completion)
    gen = generator([])
    gen.llm = llm
    assert gen._generate_time_config("上下文", 2) == TIME and len(calls) == 2


def test_explicit_default_helper_is_identified_and_single_actor_supported():
    gen = generator([])
    value = gen._get_default_time_config(1)
    assert value["configuration_source"] == "explicit_technical_default"
    parsed = gen._parse_time_config(value, 1)
    assert parsed.agents_per_hour_min == parsed.agents_per_hour_max == 1


@pytest.mark.parametrize("entities", [[], [ENTITIES[0], ENTITIES[0]]])
def test_input_actors_must_be_nonempty_unique_before_any_call(entities):
    gen = generator([])
    with pytest.raises(ValueError, match="UUID 唯一"):
        gen.generate_config("s", "p", "g", "需求", "材料", entities)
    assert gen.calls == []
