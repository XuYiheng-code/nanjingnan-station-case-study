from types import SimpleNamespace
import pytest
from app.config import Config
from app.services.graph_builder import GraphBuilderService
from app.services.local_graph import LocalGraphClient
from app.services.zep_entity_reader import ZepEntityReader
from app.services.oasis_profile_generator import OasisProfileGenerator
from app.utils.llm_client import LLMClient


@pytest.fixture
def material_graph(tmp_path,monkeypatch):
    monkeypatch.setattr(Config,'GRAPH_BACKEND','local')
    monkeypatch.setattr(Config,'UPLOAD_FOLDER',str(tmp_path))
    client=LocalGraphClient();client.graph.create('case')
    builder=object.__new__(GraphBuilderService);builder.client=client
    ontology={'entity_types':[{'name':'Agency','is_actor':True},
                              {'name':'DigitalPlatform','is_actor':False},
                              {'name':'Facility','is_actor':False},
                              {'name':'OperationalKnowledge','is_actor':False}],
              'edge_types':[]}
    builder.set_ontology('case',ontology)
    monkeypatch.setattr(LLMClient,'chat_json',lambda *a,**k:{'nodes':[
        {'name':'协作部门','type':'Agency','summary':'参与协调'},
        {'name':'城市小脑','type':'DigitalPlatform','summary':'协同工具'},
        {'name':'停车场','type':'Facility','summary':'设施'},
        {'name':'作业规则','type':'OperationalKnowledge','summary':'资料中的操作规则'}], 'edges':[]})
    client.graph.add('case','协作部门使用城市小脑协调停车场，依据作业规则处理。')
    reader=object.__new__(ZepEntityReader);reader.client=client
    return client,reader,ontology


def test_all_material_objects_stay_in_graph_but_only_roles_become_agents(material_graph):
    client,reader,ontology=material_graph
    assert len(client.graph.store.all('node','case'))==4
    filtered=reader.filter_defined_entities('case',enrich_with_edges=False)
    assert [entity.name for entity in filtered.entities]==['协作部门']
    assert filtered.entities[0].attributes['is_actor'] is True
    assert reader.filter_defined_entities('case',defined_entity_types=['Facility'],enrich_with_edges=False).filtered_count==0
    assert reader.filter_defined_entities('case',defined_entity_types=[],enrich_with_edges=False).filtered_count==0


def test_reviewed_project_ontology_filters_old_nodes_without_flags(material_graph):
    client,reader,ontology=material_graph
    for node in client.graph.store.all('node','case'):
        node['attributes'].pop('is_actor',None);client.graph.store.put('node',node['uuid_'],'case',node)
    graph=client.graph.store.get('graph','case');graph['ontology'].pop('entity_actor_flags');client.graph.store.put('graph','case','case',graph)
    filtered=reader.filter_defined_entities('case',ontology=ontology,enrich_with_edges=False)
    assert [entity.name for entity in filtered.entities]==['协作部门']
    assert reader.filter_defined_entities('case',ontology={'entity_types':[{'name':'Agency'}]},enrich_with_edges=False).filtered_count==0


def test_local_ontology_above_cloud_limit_preserves_objects(tmp_path,monkeypatch):
    monkeypatch.setattr(Config,'GRAPH_BACKEND','local');monkeypatch.setattr(Config,'UPLOAD_FOLDER',str(tmp_path))
    client=LocalGraphClient();client.graph.create('case')
    builder=object.__new__(GraphBuilderService);builder.client=client
    definitions=[{'name':f'Object{i}','is_actor':False} for i in range(12)]
    builder.set_ontology('case',{'entity_types':definitions,'edge_types':[]})
    assert len(client.graph.get('case').ontology['entities'])==12
    cloud=object.__new__(GraphBuilderService);cloud.client=SimpleNamespace(graph=SimpleNamespace(set_ontology=lambda **k:pytest.fail('Must reject before mutation')))
    with pytest.raises(ValueError,match='Zep.*未静默截断'):
        cloud.set_ontology('case',{'entity_types':definitions,'edge_types':[]})


def test_profile_generation_rejects_nonactor_before_any_model_call():
    generator=object.__new__(OasisProfileGenerator)
    with pytest.raises(ValueError,match='is_actor=false'):
        generator.generate_profile_from_entity(SimpleNamespace(attributes={'is_actor':False}),user_id=0)
