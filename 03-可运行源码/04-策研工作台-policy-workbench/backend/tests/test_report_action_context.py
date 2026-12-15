"""Deterministic original-round excerpts; no models, interviews or live writes."""
from copy import deepcopy
import json

from app.config import Config
from app.services.report_action_context import build_action_context, report_action_context
from app.services.simulation_runner import SimulationRunner


def action(trace=1, actor=0, target=1, number=2, kind="CREATE_COMMENT", text="条件成立仍须核实责任。", **extra):
    args = {"trace_rowid": trace, "content": text, "post_author_id": target, "post_id": 5,
            "post_content": "这是他者原帖，不能当作当前主体发言。"}
    if kind == "QUOTE_POST":
        args = {"trace_rowid": trace, "quote_content": text, "content": "ROOT_CONTENT_NEVER_ATTRIBUTED",
                "original_author_id": target, "quoted_id": 5, "original_content": "他者引用目标原话。"}
    return {"platform": "reddit", "round": number, "agent_id": actor, "agent_name": f"合成角色{actor}",
            "timestamp": f"synthetic-{trace}", "action_type": kind, "action_args": args, "success": True, **extra}


def audit(row):
    return {"platform": row["platform"], "round": row["round"], "actor_id": row["agent_id"],
            "target_actor_id": row["action_args"].get("post_author_id", row["action_args"].get("original_author_id")),
            "type": row["action_type"], "trace_rowid": row["action_args"]["trace_rowid"], "post_id": 5}


def context(rows, approved=None):
    manifest = {"action_audit": {"cross_actor_responses": approved or [], "cross_actor_response_count": len(approved or [])}}
    raw = [{"record": deepcopy(row), "locator": f"sim_fixture/{row['platform']}/actions.jsonl:{i+1}"} for i, row in enumerate(rows)]
    return build_action_context("sim_fixture", rows, manifest, raw)


def test_exact_cross_actor_trace_match_and_quote_own_speech_not_root():
    comment, quote = action(), action(2, actor=2, target=0, kind="QUOTE_POST", text="仅引用者新发言。")
    result = context([comment, quote], [audit(comment), audit(quote)])
    assert result["counts"]["matched_verified_cross_actor_responses"] == 2
    assert result["counts"]["verified_response_distribution_by_actor"] == {"0": 1, "2": 1}
    assert result["counts"]["verified_response_distribution_by_target"] == {"1": 1, "0": 1}
    records = result["records"]
    assert all(record["verified_cross_actor_response"] for record in records)
    quoted = next(record for record in records if record["type"] == "QUOTE_POST")
    assert quoted["own_speech"] == "仅引用者新发言。" and quoted["speech_field"] == "quote_content"
    assert quoted["target_actor_id"] == 0 and quoted["trace_rowid"] == 2
    assert quoted["source_locator"].endswith("actions.jsonl:2")
    assert "ROOT_CONTENT_NEVER_ATTRIBUTED" not in json.dumps(result, ensure_ascii=False)


def test_self_failed_unknown_round_zero_initial_and_unknown_platform_excluded_from_replies():
    rows = [action(), action(2, target=0), action(3, success=False), action(4, success=None),
            action(5, number=0), action(6, kind="CREATE_INITIAL_POST"), action(7, platform="unknown")]
    result = context(rows, [audit(row) for row in rows])
    assert result["counts"]["matched_verified_cross_actor_responses"] == 1
    assert result["counts"]["successful_own_speech_actions"] == 2
    assert len(result["records"]) == 2
    self_record = next(record for record in result["records"] if record["trace_rowid"] == 2)
    assert self_record["verified_cross_actor_response"] is False and "target_actor_id" not in self_record
    assert result["audit_match_gap_count"] > 0


def test_approved_key_mismatch_or_researcher_target_is_gap_not_inferred_reply():
    first = action()
    second = action(2, actor=2)
    second["action_args"]["post_content"] = "【研究者实验设定，非历史事实】讨论条件"
    wrong = {**audit(first), "trace_rowid": 99}
    result = context([first, second], [wrong, audit(second)])
    assert result["counts"]["matched_verified_cross_actor_responses"] == 0
    assert result["audit_match_gap_count"] >= 2
    assert all(not record["verified_cross_actor_response"] for record in result["records"])
    assert all("target_actor_id" not in record for record in result["records"])


def test_budget_contiguous_range_latest_feedback_and_actor_diversity_counts_are_full():
    rows = [action(i+1, actor=i % 10, target=99, number=1 if i < 4 else 2,
                   text=f"原始{i}：" + "甲乙丙丁" * 2000) for i in range(12)]
    result = context(rows, [audit(row) for row in rows])
    assert result["counts"]["successful_non_initial_actions"] == 12
    assert result["counts"]["matched_verified_cross_actor_responses"] == 12
    assert result["counts"]["selected_records"] == 8
    assert sum(result["counts"]["verified_response_distribution_by_actor"].values()) == 12
    assert len({record["actor_id"] for record in result["records"]}) == 8
    assert result["records"][0]["round"] == 2
    lookup = {row["action_args"]["trace_rowid"]: row for row in rows}
    for record in result["records"]:
        original = lookup[record["trace_rowid"]]["action_args"]["content"]
        assert record["own_speech"] == original[:2400]
        assert record["excerpted"] is True and record["character_range"] == {"start": 0, "end_exclusive": 2400}
        assert record["original_character_count"] == len(original)
    assert sum(len(record["own_speech"]) for record in result["records"]) <= 8 * 2400
    assert "抽样数不是总体" in result["scope"]


def test_no_verified_reply_still_supplies_successful_original_speech_without_claiming_target():
    row = action(kind="CREATE_POST", text="我声称在回应另一个人，不是数据库证明。")
    result = context([row])
    assert result["records"][0]["own_speech"] == row["action_args"]["content"]
    assert result["counts"]["matched_verified_cross_actor_responses"] == 0
    assert result["records"][0]["verified_cross_actor_response"] is False


def test_target_distribution_is_full_audit_count_not_eight_record_sample():
    targets = [90] * 6 + [91] * 3 + [92]
    rows = [action(i + 1, actor=i, target=target) for i, target in enumerate(targets)]
    result = context(rows, [audit(row) for row in rows])
    assert result["counts"]["verified_response_distribution_by_target"] == {"90": 6, "91": 3, "92": 1}
    assert sum(result["counts"]["verified_response_distribution_by_target"].values()) == 10
    assert result["counts"]["selected_records"] == 8


def test_two_existing_platforms_sampled_before_reddit_actor_fill_without_invented_rows():
    rows = [action(i + 1, actor=i, target=99) for i in range(10)]
    twitter = action(11, actor=11, target=99, kind="QUOTE_POST", text="公司第二轮条件性路径。" * 100,
                     platform="twitter")
    rows.append(twitter)
    result = context(rows, [audit(row) for row in rows])
    assert len(result["records"]) == 8
    assert {record["platform"] for record in result["records"]} == {"reddit", "twitter"}
    included = next(record for record in result["records"] if record["platform"] == "twitter")
    assert included["trace_rowid"] == 11 and included["own_speech"] == twitter["action_args"]["quote_content"]
    assert included["verified_cross_actor_response"] is True
    assert len({record["actor_id"] for record in result["records"]}) == 8
    one_platform = context(rows[:-1], [audit(row) for row in rows[:-1]])
    assert {record["platform"] for record in one_platform["records"]} == {"reddit"}


def test_platform_coverage_can_include_real_expression_without_calling_it_verified_reply():
    rows = [action(i + 1, actor=i, target=99) for i in range(10)]
    twitter = action(11, actor=11, kind="CREATE_POST", platform="twitter", text="真实保存的独立表达。")
    result = context(rows + [twitter], [audit(row) for row in rows])
    included = next(record for record in result["records"] if record["platform"] == "twitter")
    assert included["verified_cross_actor_response"] is False and "target_actor_id" not in included
    assert result["counts"]["matched_verified_cross_actor_responses"] == 10


def test_loader_unknown_success_default_cannot_become_success(monkeypatch, tmp_path):
    folder = tmp_path / "sim_fixture" / "reddit"
    folder.mkdir(parents=True)
    known = action()
    unknown = action(2)
    unknown.pop("success")
    (folder / "actions.jsonl").write_text(json.dumps(known)+"\n"+json.dumps(unknown)+"\n")
    monkeypatch.setattr(Config, "OASIS_SIMULATION_DATA_DIR", str(tmp_path))
    parsed = [deepcopy(known), {**unknown, "success": True}]
    calls = []
    monkeypatch.setattr(SimulationRunner, "get_all_actions", lambda simulation_id: calls.append(simulation_id) or parsed)
    monkeypatch.setattr(SimulationRunner, "get_interview_history", lambda *_: (_ for _ in ()).throw(AssertionError("must not read interviews")))
    text = report_action_context("sim_fixture")
    value = json.loads(text.rsplit("\n", 1)[-1])
    assert calls == ["sim_fixture"]
    assert value["counts"]["successful_own_speech_actions"] == 1
    assert value["records"][0]["source_locator"] == "sim_fixture/reddit/actions.jsonl:1"


def test_empty_fixture_safe_and_no_model_required(monkeypatch, tmp_path):
    monkeypatch.setattr(Config, "OASIS_SIMULATION_DATA_DIR", str(tmp_path))
    monkeypatch.setattr(SimulationRunner, "get_all_actions", lambda _: [])
    text = report_action_context("sim_fixture")
    assert '"selected_records": 0' in text and '"records": []' in text
