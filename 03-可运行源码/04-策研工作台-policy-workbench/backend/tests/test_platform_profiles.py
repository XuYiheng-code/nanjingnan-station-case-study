import csv
import json

import pytest

from app.services.simulation_manager import SimulationManager, SimulationState


def _manager(tmp_path, *, twitter, reddit):
    manager = SimulationManager()
    manager.SIMULATION_DATA_DIR = str(tmp_path)
    state = SimulationState(
        simulation_id="sim_test",
        project_id="proj_test",
        graph_id="graph_test",
        enable_twitter=twitter,
        enable_reddit=reddit,
    )
    manager._save_simulation_state(state)
    return manager, tmp_path / "sim_test"


def test_twitter_default_reads_generated_csv(tmp_path):
    manager, sim_dir = _manager(tmp_path, twitter=True, reddit=False)
    with (sim_dir / "twitter_profiles.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["agent_id", "name"])
        writer.writeheader()
        writer.writerow({"agent_id": "0", "name": "Alice"})

    assert manager.get_profiles("sim_test") == [{"agent_id": "0", "name": "Alice"}]


def test_reddit_default_preserves_json_behavior(tmp_path):
    manager, sim_dir = _manager(tmp_path, twitter=False, reddit=True)
    profiles = [{"user_id": 0, "username": "alice"}]
    (sim_dir / "reddit_profiles.json").write_text(json.dumps(profiles), encoding="utf-8")

    assert manager.get_profiles("sim_test") == profiles


def test_explicit_platform_overrides_dual_platform_default(tmp_path):
    manager, sim_dir = _manager(tmp_path, twitter=True, reddit=True)
    with (sim_dir / "twitter_profiles.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["agent_id", "name"])
        writer.writeheader()
        writer.writerow({"agent_id": "1", "name": "Bob"})

    assert manager.get_profiles("sim_test", platform="twitter")[0]["name"] == "Bob"


def test_invalid_platform_is_rejected(tmp_path):
    manager, _ = _manager(tmp_path, twitter=True, reddit=True)

    with pytest.raises(ValueError, match="不支持的平台"):
        manager.get_profiles("sim_test", platform="../state")


def test_parallel_agent_prompts_read_each_channel_database(tmp_path, monkeypatch):
    """Explicit OASIS database_path must also reach prompt helper reads."""
    import asyncio
    import importlib.util
    import sqlite3
    from pathlib import Path
    from types import SimpleNamespace
    from oasis.social_agent.agent_environment import SocialEnvironment
    import oasis.social_agent.agent_environment as helper

    spec=importlib.util.spec_from_file_location('policy_platform_factory',Path(__file__).parents[1]/'scripts/platform_factory.py')
    factory=importlib.util.module_from_spec(spec);spec.loader.exec_module(factory)
    monkeypatch.setattr(helper,'get_db_path',lambda: (_ for _ in ()).throw(PermissionError('read-only package')))
    agents=[]
    for name,followers,followings in [('twitter',7,3),('reddit',11,5)]:
        db=tmp_path/(name+'.db')
        with sqlite3.connect(db) as conn:
            conn.execute('CREATE TABLE user(agent_id INTEGER, num_followers INTEGER, num_followings INTEGER)')
            conn.execute('INSERT INTO user VALUES(0,?,?)',(followers,followings))
        agent=SimpleNamespace(env=SocialEnvironment(SimpleNamespace(agent_id=0)))
        factory.bind_agent_databases(SimpleNamespace(get_agents=lambda:[(0,agent)]),str(db));agents.append(agent)
    assert asyncio.run(agents[0].env.get_followers_env())=='I have 7 followers.'
    assert asyncio.run(agents[1].env.get_followers_env())=='I have 11 followers.'
    assert asyncio.run(agents[0].env.get_follows_env())=='I have 3 follows.'
    assert asyncio.run(agents[1].env.get_follows_env())=='I have 5 follows.'
