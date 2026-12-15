"""Deterministic checkpoint/repair contracts; no real model or live stores."""
import json
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier, Event
from types import SimpleNamespace
import pytest
from app.services import oasis_profile_generator as module
from app.services.oasis_profile_generator import OasisAgentProfile, OasisProfileGenerator, ProfileCheckpoint
from app.services.zep_entity_reader import EntityNode


def actors(n=3):
    return [EntityNode(f'uuid-{i}', f'主体{i}', ['Company'], f'职责{i}', {'is_actor': True}) for i in range(n)]


def profile(entity, index):
    return OasisAgentProfile(index, f'user-{index}', entity.name, '实际简介', '完整模型设定',
        source_entity_uuid=entity.uuid, source_entity_type=entity.get_entity_type(),
        generation_provenance={'kind': 'model_generated', 'model': 'test-model'})


def checkpoint(path, entities=None, **kwargs):
    return ProfileCheckpoint(path, entities or actors(), graph_id=kwargs.get('graph_id', 'frozen-graph'),
        model=kwargs.get('model', 'test-model'), use_llm=kwargs.get('use_llm', True),
        frozen_context=kwargs.get('context', {'input_hash': 'immutable'}))


def generator(monkeypatch):
    value = object.__new__(OasisProfileGenerator)
    value.model_name = 'test-model'; value.graph_id = 'frozen-graph'
    monkeypatch.setattr(value, '_print_generated_profile', lambda *args: None)
    return value


def test_retry_generates_only_missing_preserving_complete_profile(monkeypatch, tmp_path):
    entities = actors(); path = tmp_path/'profile_checkpoints.json'; original = profile(entities[0], 0)
    checkpoint(path).save(0, original)
    value = generator(monkeypatch); calls = []
    def generate(**kwargs):
        calls.append(kwargs['user_id']); return profile(kwargs['entity'], kwargs['user_id'])
    monkeypatch.setattr(value, 'generate_profile_from_entity', generate)
    result = value.generate_profiles_from_entities(entities, realtime_output_path=str(tmp_path/'reddit_profiles.json'),
        frozen_context={'input_hash': 'immutable'}, parallel_count=2)
    assert sorted(calls) == [1, 2] and result[0].to_dict() == original.to_dict()
    assert sorted(checkpoint(path).load()) == [0, 1, 2]
    assert path.stat().st_mode & 0o777 == 0o600
    assert len(json.loads((tmp_path/'reddit_profiles.json').read_text())) == 3


@pytest.mark.parametrize('change', ['model', 'graph_id', 'use_llm', 'context', 'order', 'summary', 'uuid', 'type'])
def test_changed_contract_refuses_reuse(tmp_path, change):
    path = tmp_path/'checkpoint.json'; checkpoint(path).save(0, profile(actors()[0], 0))
    entities = actors(); kwargs = {}
    if change == 'order': entities.reverse()
    elif change == 'summary': entities[0].summary += ' changed'
    elif change == 'uuid': entities[0].uuid = 'other'
    elif change == 'type': entities[0].labels = ['GovernmentAgency']
    elif change == 'use_llm': kwargs['use_llm'] = False
    elif change == 'context': kwargs['context'] = {'input_hash': 'changed'}
    else: kwargs[change] = 'changed'
    with pytest.raises(ValueError, match='拒绝复用'): checkpoint(path, entities, **kwargs)


def test_inflight_success_saved_even_when_other_future_fails(monkeypatch, tmp_path):
    entities = actors(2); barrier = Barrier(2); failed = Event(); value = generator(monkeypatch)
    def generate(**kwargs):
        barrier.wait(timeout=3)
        if kwargs['user_id'] == 0: failed.set(); raise RuntimeError('secret-provider-response')
        assert failed.wait(timeout=3)
        return profile(kwargs['entity'], kwargs['user_id'])
    monkeypatch.setattr(value, 'generate_profile_from_entity', generate)
    path = tmp_path/'reddit_profiles.json'
    with pytest.raises(ValueError, match='没有用备用人设替代'):
        value.generate_profiles_from_entities(entities, realtime_output_path=str(path), parallel_count=2)
    saved = checkpoint(tmp_path/'profile_checkpoints.json', entities, context={}).load()
    assert sorted(saved) == [1] and saved[1].persona == '完整模型设定'
    assert [row['user_id'] for row in json.loads(path.read_text())] == [1]


def test_parallel_saves_atomic_without_lost_profiles(tmp_path):
    entities = actors(10); path = tmp_path/'checkpoint.json'; store = checkpoint(path, entities)
    with ThreadPoolExecutor(max_workers=8) as workers:
        list(workers.map(lambda index: store.save(index, profile(entities[index], index)), range(10)))
    assert len(checkpoint(path, entities).load()) == 10 and not list(tmp_path.glob('*.tmp'))


def legacy_contract(store):
    return {'unstarted_frozen_clone': True, 'entity_order': store.identity, 'checkpoint_contract_hash': store.contract_hash}


def test_legacy_explicit_contract_and_missing_field_provenance(tmp_path):
    path = tmp_path/'old.json'; row = profile(actors()[1], 1).to_reddit_format(); path.write_text(json.dumps([row]))
    store = checkpoint(tmp_path/'checkpoint.json')
    with pytest.raises(ValueError, match='冻结实验'): store.recover_legacy_reddit(path, {})
    store.recover_legacy_reddit(path, legacy_contract(store)); recovered = store.load()[1]
    assert recovered.source_entity_uuid == 'uuid-1' and recovered.persona == row['persona']
    provenance = recovered.generation_provenance
    assert provenance['kind'] == 'legacy_partial_recovered'
    assert provenance['model_output_completeness'] == 'legacy_fields_only'
    assert provenance['technical_defaults'] == {'friend_count': 100, 'follower_count': 150, 'statuses_count': 500}
    assert 'gender' in provenance['not_saved_in_legacy']
    assert 'generation_provenance' not in recovered.to_reddit_format()


@pytest.mark.parametrize('damage', ['name', 'id', 'duplicate', 'uuid', 'type', 'persona', 'ambiguous'])
def test_unsafe_legacy_refused_before_any_checkpoint_write(tmp_path, damage):
    entities = actors(); rows = [profile(entities[1], 1).to_reddit_format()]
    if damage == 'name': rows[0]['name'] = entities[0].name
    elif damage == 'id': rows[0]['user_id'] = True
    elif damage == 'duplicate': rows.append(dict(rows[0]))
    elif damage == 'uuid': rows[0]['source_entity_uuid'] = entities[0].uuid
    elif damage == 'type': rows[0]['source_entity_type'] = 'Person'
    elif damage == 'persona': rows[0]['persona'] = ''
    elif damage == 'ambiguous': entities[0].name = entities[1].name
    path = tmp_path/'old.json'; path.write_text(json.dumps(rows)); store = checkpoint(tmp_path/'checkpoint.json', entities)
    with pytest.raises(ValueError, match='拒绝复用'): store.recover_legacy_reddit(path, legacy_contract(store))
    assert not store.path.exists() and store.load() == {}


def valid_output():
    return {'bio': '来源职责', 'persona': '权限信息缺口', 'age': None, 'gender': None, 'mbti': None,
            'country': None, 'profession': None, 'interested_topics': []}


def response(body, reason='stop'):
    return SimpleNamespace(choices=[SimpleNamespace(finish_reason=reason, message=SimpleNamespace(content=body))])


def llm_generator(monkeypatch, outputs):
    value = generator(monkeypatch); value.client = object(); calls = []; sleeps = []; pending = iter(outputs)
    def create(*args, **kwargs):
        calls.append(kwargs); item = next(pending)
        if isinstance(item, Exception): raise item
        return item
    monkeypatch.setattr(module, 'create_chat_completion', create); monkeypatch.setattr(module.time, 'sleep', sleeps.append)
    return value, calls, sleeps


@pytest.mark.parametrize('bad,reason', [(response('{broken'), 'profile_json_decode_error'),
    (response(json.dumps({'bio': 'b'})), 'profile_missing_fields:persona'),
    (response(json.dumps(valid_output()), 'length'), 'profile_output_truncated'),
    (TimeoutError('sk-secret complete response'), 'profile_request_timeout')])
def test_retry_contract_and_safe_specific_reason(monkeypatch, bad, reason):
    value, calls, sleeps = llm_generator(monkeypatch, [bad, response(json.dumps(valid_output()))]); notices = []
    result = value._generate_profile_with_llm('主体', 'Company', '职责', {}, '', retry_notice=lambda *args: notices.append(args))
    assert result == valid_output() and len(calls) == 2 and reason in calls[1]['messages'][1]['content']
    assert '必须包含 bio、persona' in calls[0]['messages'][1]['content'] and calls[0]['max_tokens'] == 6144
    assert notices[0][0:2] == (1, 3) and sleeps == [1]
    assert 'sk-secret' not in json.dumps(calls, ensure_ascii=False)


def test_no_fake_json_repair_no_fallback_and_no_provider_secret(monkeypatch, caplog):
    value, calls, sleeps = llm_generator(monkeypatch, [response('{"bio":"partial","persona":"unfinished'),
        response(json.dumps({'bio': 'partial'})), ValueError('profile_missing_fields: sk-secret-secret')])
    monkeypatch.setattr(value, '_generate_profile_rule_based', lambda **kwargs: pytest.fail('no fallback'))
    with pytest.raises(ValueError, match='没有用规则画像替代') as error:
        value._generate_profile_with_llm('主体', 'Company', '职责', {}, '')
    assert len(calls) == 3 and sleeps == [1, 2]
    assert 'sk-secret' not in str(error.value) + caplog.text + json.dumps(calls, ensure_ascii=False)
    assert 'profile_provider_error:ValueError' in str(error.value)


@pytest.mark.parametrize('timeout,retries,expected', [(None, None, {'max_retries': 0}),
    ('90', '2', {'timeout': 90.0, 'max_retries': 2})])
def test_client_shared_settings_and_no_hidden_default_retry(monkeypatch, timeout, retries, expected):
    seen = []
    monkeypatch.delenv('LLM_REQUEST_TIMEOUT_SECONDS', raising=False); monkeypatch.delenv('LLM_MAX_RETRIES', raising=False)
    if timeout is not None: monkeypatch.setenv('LLM_REQUEST_TIMEOUT_SECONDS', timeout)
    if retries is not None: monkeypatch.setenv('LLM_MAX_RETRIES', retries)
    monkeypatch.setattr(module, 'OpenAI', lambda **kwargs: seen.append(kwargs) or object())
    OasisProfileGenerator(api_key='test-only', zep_api_key='')
    assert {k: seen[0][k] for k in expected} == expected


@pytest.mark.parametrize('key,value', [('LLM_REQUEST_TIMEOUT_SECONDS', 'nan'), ('LLM_REQUEST_TIMEOUT_SECONDS', '-1'),
    ('LLM_REQUEST_TIMEOUT_SECONDS', 'secret-invalid'), ('LLM_MAX_RETRIES', '-1'), ('LLM_MAX_RETRIES', 'secret-invalid')])
def test_invalid_client_settings_refused_without_provider_call(monkeypatch, key, value):
    monkeypatch.setenv(key, value); monkeypatch.setattr(module, 'OpenAI', lambda **kwargs: pytest.fail('not called'))
    with pytest.raises(ValueError) as error: OasisProfileGenerator(api_key='test-only', zep_api_key='')
    assert value not in str(error.value)


def make_local_clone(monkeypatch):
    from app.config import Config
    from app.services.local_graph import LocalGraphClient
    monkeypatch.setattr(Config, 'GRAPH_BACKEND', 'local')
    client = LocalGraphClient(); client.graph.create('base', '测试图谱')
    store = client.graph.store
    store.put('episode', 'source', 'base', {'uuid_': 'source', 'graph_id': 'base', 'data': '甲管理乙。',
        'metadata': {'source_kind': 'material', 'original_episode_id': 'earlier-source', 'source_graph_id': 'earlier-public'},
        'processed': True, 'created_at': '2026-01-01'})
    for identifier, name in [('a', '甲'), ('b', '乙')]:
        store.put('node', identifier, 'base', {'uuid_': identifier, 'graph_id': 'base', 'name': name,
            'labels': ['Company'], 'summary': '职责', 'attributes': {'is_actor': True,
                'source_evidence': [{'episode_id': 'source', 'source_quote': '甲管理乙。'}]}})
    store.put('edge', 'edge', 'base', {'uuid_': 'edge', 'graph_id': 'base', 'source_node_uuid': 'a',
        'target_node_uuid': 'b', 'fact': '甲管理乙。', 'name': 'MANAGES', 'episodes': ['source'], 'attributes': {}})
    client.graph.clone('base', 'rungraph_test')
    return store


def test_legacy_clone_verifier_accepts_exact_public_fork_clone(monkeypatch):
    from app.services.simulation_manager import _verify_unmodified_local_clone, _frozen_profile_graph_hash
    store = make_local_clone(monkeypatch)
    _verify_unmodified_local_clone('base', 'rungraph_test')
    assert _frozen_profile_graph_hash('rungraph_test') == _frozen_profile_graph_hash('rungraph_test')
    row = store.all('node', 'rungraph_test')[0]; row['summary'] += '修改'
    before = _frozen_profile_graph_hash('rungraph_test'); store.put('node', row['uuid_'], 'rungraph_test', row)
    assert _frozen_profile_graph_hash('rungraph_test') != before


@pytest.mark.parametrize('change', ['added_episode', 'episode_text', 'node', 'edge', 'ontology'])
def test_modified_clone_refused_for_legacy_recovery(monkeypatch, change):
    from app.services.simulation_manager import _verify_unmodified_local_clone
    store = make_local_clone(monkeypatch)
    if change == 'added_episode':
        store.put('episode', 'new', 'rungraph_test', {'uuid_': 'new', 'graph_id': 'rungraph_test', 'data': 'simulation'})
    elif change == 'ontology':
        row = store.get('graph', 'rungraph_test'); row['ontology'] = {'changed': True}
        store.put('graph', 'rungraph_test', 'rungraph_test', row)
    else:
        kind = 'episode' if change == 'episode_text' else change
        row = store.all(kind, 'rungraph_test')[0]
        row['data' if kind == 'episode' else 'summary' if kind == 'node' else 'fact'] += 'changed'
        store.put(kind, row['uuid_'], 'rungraph_test', row)
    with pytest.raises(ValueError, match='拒绝旧画像恢复'):
        _verify_unmodified_local_clone('base', 'rungraph_test')


def test_retry_notice_does_not_inflate_actual_completed_count(monkeypatch, tmp_path):
    value, calls, sleeps = llm_generator(monkeypatch, [response('{bad'), response(json.dumps(valid_output()))])
    monkeypatch.setattr(value, '_build_entity_context', lambda entity: '')
    progress = []
    value.generate_profiles_from_entities(actors(1), parallel_count=1, realtime_output_path=str(tmp_path/'reddit.json'),
        progress_callback=lambda *args: progress.append(args))
    assert progress[0][0:2] == (0, 1) and 'profile_json_decode_error' in progress[0][2]
    assert progress[-1][0:2] == (1, 1) and len(calls) == 2


def test_retry_notice_cancellation_keeps_control_signal(monkeypatch):
    from app.services.policy_workflow import WorkflowCancelled
    value, calls, sleeps = llm_generator(monkeypatch, [response('{bad')])
    monkeypatch.setattr(value, '_build_entity_context', lambda entity: '')
    def cancel(*args): raise WorkflowCancelled()
    with pytest.raises(WorkflowCancelled):
        value.generate_profiles_from_entities(actors(1), parallel_count=1, progress_callback=cancel)
    assert len(calls) == 1 and sleeps == []
