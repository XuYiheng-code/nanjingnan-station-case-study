"""The real preparation path must expose actual internal configuration steps."""
import csv
import json
from pathlib import Path
from types import SimpleNamespace

from app.services import oasis_profile_generator as profile_module
from app.services import simulation_config_generator as config_module
from app.services import simulation_manager as manager_module
from app.services.oasis_profile_generator import OasisAgentProfile, OasisProfileGenerator
from app.services.simulation_config_generator import AgentActivityConfig, SimulationParameters
from app.services.simulation_manager import SimulationManager, SimulationStatus
from app.services.zep_entity_reader import EntityNode, FilteredEntities


def test_prepare_forwards_actual_config_steps_and_counts(monkeypatch):
    from app.config import Config
    from app.models.project import ProjectManager
    monkeypatch.setattr(Config, 'GRAPH_BACKEND', 'local')
    entities = [EntityNode('entity-a', '主体甲', ['Company'], '已知职责甲', {'is_actor': True}),
                EntityNode('entity-b', '主体乙', ['Company'], '已知职责乙', {'is_actor': True})]
    ontology = {'entity_types': [{'name': 'Company', 'is_actor': True}]}
    monkeypatch.setattr(ProjectManager, 'get_project', lambda identifier: SimpleNamespace(ontology=ontology))
    graph_reads = []
    monkeypatch.setattr(manager_module, '_frozen_profile_graph_hash',
                        lambda identifier: graph_reads.append(identifier) or 'test-frozen-graph-sha256')

    def forbidden_model(**kwargs):
        raise AssertionError('This integration test must not construct a real model client')
    monkeypatch.setattr(profile_module, 'OpenAI', forbidden_model)
    monkeypatch.setattr(config_module, 'LLMClient', forbidden_model)

    class Reader:
        def filter_defined_entities(self, **kwargs):
            assert kwargs['graph_id'] == 'rungraph_test_config_progress'
            assert kwargs['enrich_with_edges'] is True and kwargs['ontology'] is ontology
            return FilteredEntities(list(entities), {'Company'}, 2, 2)

    class Profiles:
        model_name = 'test-model'
        def __init__(self, graph_id):
            assert graph_id == 'rungraph_test_config_progress'

        def generate_profiles_from_entities(self, **kwargs):
            result = []
            for index, entity in enumerate(kwargs['entities']):
                result.append(OasisAgentProfile(index, f'test-{index}', entity.name, '已知职责', '测试模型边界',
                    source_entity_uuid=entity.uuid, source_entity_type='Company'))
                kwargs['progress_callback'](index + 1, 2, f'已保存测试画像 {index + 1}/2')
            return result

        def save_profiles(self, **kwargs):
            object.__new__(OasisProfileGenerator).save_profiles(**kwargs)

    steps = [(1, 5, '时间配置已完成'), (2, 5, '事件配置已完成'),
             (2, 5, '正在生成主体参数：主体甲、主体乙'),
             (4, 5, '主体参数已完成'), (5, 5, '平台配置已完成')]
    observed = []; config_calls = []

    class ConfigGenerator:
        def generate_config(self, **kwargs):
            config_calls.append(kwargs)
            assert {entity.uuid for entity in kwargs['entities']} == {entity.uuid for entity in entities}
            assert kwargs['document_text'] == '测试材料' and kwargs['simulation_requirement'] == '测试指引'
            for current, total, name in steps:
                kwargs['progress_callback'](current, total, name)
                # Verify immediate forwarding while config is still incomplete.
                last = observed[-1]
                assert last['stage'] == 'generating_config' and last['message'] == name
                assert last['details'] == {'current': current, 'total': total, 'item_name': name}
                assert manager.get_simulation(state.simulation_id).config_generated is False
            return SimulationParameters(simulation_id=kwargs['simulation_id'], project_id=kwargs['project_id'],
                graph_id=kwargs['graph_id'], simulation_requirement=kwargs['simulation_requirement'],
                agent_configs=[AgentActivityConfig(index, entity.uuid, entity.name, 'Company')
                               for index, entity in enumerate(kwargs['entities'])],
                generation_reasoning='确定性测试，未调用真实模型')

    monkeypatch.setattr(manager_module, 'ZepEntityReader', Reader)
    monkeypatch.setattr(manager_module, 'OasisProfileGenerator', Profiles)
    monkeypatch.setattr(manager_module, 'SimulationConfigGenerator', ConfigGenerator)
    manager = SimulationManager(); state = manager.create_simulation('project-test', 'rungraph_test_config_progress')

    def observe(stage, percent, message, **details):
        observed.append({'stage': stage, 'percent': percent, 'message': message, 'details': details})

    prepared = manager.prepare_simulation(state.simulation_id, '测试指引', '测试材料', max_agents=2, progress_callback=observe)
    actual_steps = [(event['details']['current'], event['details']['total'], event['details']['item_name'])
                    for event in observed if event['stage'] == 'generating_config' and 'item_name' in event['details']]
    assert actual_steps == steps
    assert all(0 <= event['percent'] < 70 for event in observed
               if event['stage'] == 'generating_config' and 'item_name' in event['details'])
    assert len(config_calls) == 1 and graph_reads == ['rungraph_test_config_progress']
    assert prepared.status == SimulationStatus.READY and prepared.profiles_count == 2
    assert prepared.profiles_generated is True and prepared.config_generated is True
    directory = Path(manager._get_simulation_dir(state.simulation_id))
    persisted = json.loads((directory/'state.json').read_text())
    assert persisted['status'] == 'ready' and persisted['config_generated'] is True
    config = json.loads((directory/'simulation_config.json').read_text())
    assert len(config['agent_configs']) == 2 and config['recommendation_strategy'] == 'random'
    assert len(json.loads((directory/'reddit_profiles.json').read_text())) == 2
    with (directory/'twitter_profiles.csv').open(newline='') as handle:
        assert len(list(csv.DictReader(handle))) == 2
