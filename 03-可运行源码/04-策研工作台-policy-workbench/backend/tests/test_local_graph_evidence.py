"""Graph evidence contracts: deterministic mocks, no provider calls."""
import json
import re
from types import SimpleNamespace as NS
import pytest
from app.config import Config
from app.services.graph_builder import GraphBuilderService
from app.services.local_graph import LocalGraphClient, now, verified_aliases, verified_alias_evidence
from app.utils.llm_client import LLMClient


@pytest.fixture
def graph(tmp_path, monkeypatch):
    monkeypatch.setattr(Config, 'GRAPH_BACKEND', 'local')
    monkeypatch.setattr(Config, 'UPLOAD_FOLDER', str(tmp_path))
    monkeypatch.setenv('LOCAL_GRAPH_EXTRACTION_PASSES', '1')
    monkeypatch.setattr(LLMClient, '__init__', lambda self: None)
    client = LocalGraphClient(); client.graph.create('case')
    builder = object.__new__(GraphBuilderService); builder.client = client
    relations = ['MANAGES', 'OPERATES', 'WORKS_WITH', 'HAS_INFORMATION_INTERFACE', 'DATA_NOT_PROVIDED', 'INFORMATION_NOT_CONNECTED', 'HAS_INTERFACE_WITH', 'DATA_NOT_PROVIDED_TO', 'INTERFACE_NOT_CONNECTED_TO']
    builder.set_ontology('case', {'entity_types': [
        {'name': 'Agency', 'is_actor': True, 'attributes': []},
        {'name': 'Facility', 'is_actor': False, 'attributes': []}],
        'edge_types': [{'name': x, 'source_targets': [{'source': 'Agency', 'target': 'Facility'}], 'attributes': []} for x in relations]})
    return client, builder


def episode(client, text, identity, simulation=False):
    obj = {'uuid_': identity, 'graph_id': 'case', 'data': text, 'metadata': {'simulation_id': 'sim'} if simulation else {}, 'processed': False, 'created_at': now()}
    client.graph.store.put('episode', identity, 'case', obj)
    return obj


def mock(monkeypatch, client, callback):
    calls = []
    def complete(self, messages, **kwargs):
        data = json.loads(messages[1]['content']); calls.append(data)
        eps = [client.graph.store.get('episode', x) for x in re.findall(r'\[episode:([^\]]+)\]', data['source'])]
        return callback(eps, data)
    monkeypatch.setattr(LLMClient, 'chat_json', complete)
    return calls


def nodes(ep, agency='甲', facility='停车场'):
    return [{'name': agency, 'type': 'Agency', 'summary': agency, 'episode_id': ep['uuid_'], 'source_quote': ep['data']},
            {'name': facility, 'type': 'Facility', 'summary': facility, 'episode_id': ep['uuid_'], 'source_quote': ep['data']}]


def edge(ep, relation='MANAGES', fact='甲管理停车场', **extra):
    return {'source': '甲', 'target': '停车场', 'type': relation, 'fact': fact,
            'evidence': [{'episode_id': ep['uuid_'], 'source_quote': ep['data']}], **extra}


def test_materials_are_individually_extracted_and_all_coverage_exported(graph, monkeypatch):
    client, builder = graph
    eps = [episode(client, f'甲管理停车场；材料{i}', f'ep{i}') for i in range(11)]
    calls = mock(monkeypatch, client, lambda es, _: {'nodes': nodes(es[0]), 'edges': [edge(es[0])]})
    client.graph.extract('case', eps)
    assert len(calls) == 11 and all(len(re.findall(r'\[episode:', x['source'])) == 1 for x in calls)
    exported = builder.get_graph_data('case')
    assert len(exported['source_episodes']) == 11
    assert all(x['metadata']['extraction']['mode'] == 'material_per_episode' for x in exported['source_episodes'].values())
    assert len(exported['nodes']) == 2 and len(exported['edges']) == 1
    assert len(exported['edges'][0]['attributes']['source_evidence']) == 11


def test_foreign_misassigned_forged_and_id_only_relation_proofs_are_rejected(graph, monkeypatch):
    client, _ = graph; ep = episode(client, '甲管理停车场', 'own')
    other = episode(client, '乙管理车库', 'other')
    def response(es, _):
        item = es[0]
        return {'nodes': nodes(item), 'edges': [edge(item),
            edge(item, fact='伪造', evidence=[{'episode_id': item['uuid_'], 'source_quote': '原文不存在'}]),
            edge(item, fact='错位', evidence=[{'episode_id': other['uuid_'], 'source_quote': item['data']}]),
            edge(item, fact='只有ID', evidence=[], episode_ids=[item['uuid_']])]}
    mock(monkeypatch, client, response); client.graph.extract('case', [ep])
    assert len(client.graph.store.all('edge', 'case')) == 1
    stats = client.graph.store.get('episode', 'own')['metadata']['extraction']
    assert stats['rejected_edges'] == 3 and stats['rejection_reasons']['missing_literal_relation_evidence'] == 3


def test_explicit_abbreviation_reuses_identity_and_preserves_evidence(graph, monkeypatch):
    client, _ = graph
    first = episode(client, '甲机构全称，简称甲机构。甲机构管理停车场。', 'first')
    second = episode(client, '甲机构负责维护停车场。', 'second')
    def response(es, _):
        ep = es[0]
        name = '甲机构全称' if ep['uuid_'] == 'first' else '甲机构'
        item = nodes(ep, agency=name)[0]
        if name == '甲机构全称': item['aliases'] = [{'name': '甲机构', 'episode_id': ep['uuid_'], 'source_quote': ep['data']}]
        return {'nodes': [item], 'edges': []}
    mock(monkeypatch, client, response); client.graph.extract('case', [first, second])
    stored = client.graph.store.all('node', 'case')
    assert len(stored) == 1 and stored[0]['name'] == '甲机构全称'
    assert stored[0]['attributes']['aliases'] == ['甲机构']
    assert len(stored[0]['attributes']['source_evidence']) == 2
    assert client.graph.search('case', '甲机构', scope='nodes').nodes[0].uuid_ == stored[0]['uuid_']


def test_cooccurrence_is_not_alias_and_known_type_cannot_be_overwritten(graph, monkeypatch):
    client, _ = graph; ep = episode(client, '甲即将与乙合作。停车场是一处设施。', 'ep')
    candidate = {'aliases': [{'name': '乙', 'episode_id': 'ep', 'source_quote': ep['data']}]}
    assert verified_aliases(candidate, '甲', [ep]) == []
    mock(monkeypatch, client, lambda es, _: {'nodes': nodes(es[0]), 'edges': []}); client.graph.extract('case', [ep])
    original = next(x for x in client.graph.store.all('node', 'case') if x['name'] == '甲')
    mock(monkeypatch, client, lambda es, _: {'nodes': [{**nodes(es[0])[0], 'type': 'Facility'}], 'edges': []})
    client.graph.extract('case', [ep])
    assert client.graph.store.get('node', original['uuid_'])['labels'] == ['Entity', 'Agency']


@pytest.mark.parametrize('marker',['以下称为','以下称','以下简称','以下简称为','下文称为','下称','简称','简称为','又称'])
def test_explicit_chinese_alias_contracts_require_both_literal_names(graph,marker):
    client,_=graph
    full='南京交控万物城市运营服务有限公司';short='交控万物'
    text=f'{full}（{marker}“{short}”）参与运营。'
    ep=episode(client,text,'alias-variant')
    item={'aliases':[{'name':short,'episode_id':ep['uuid_'],'source_quote':text}]}
    assert verified_aliases(item,full,[ep])==[short]
    assert verified_aliases({'aliases':[{'name':short,'episode_id':ep['uuid_'],'source_quote':short}]},full,[ep])==[]
    assert verified_aliases({'aliases':[{'name':short,'episode_id':ep['uuid_'],'source_quote':full}]},full,[ep])==[]


@pytest.mark.parametrize('short_first',[False,True])
def test_omitted_model_aliases_still_merge_an_explicit_source_contract(graph,monkeypatch,short_first):
    client,builder=graph
    full='南京交控万物城市运营服务有限公司';short='交控万物'
    text=f'{full}（以下称为“{short}”）。{short}参与运营。'
    ep=episode(client,text,'explicit-contract')
    names=[short,full] if short_first else [full,short]
    def response(es,_):
        return {'nodes':[{'name':name,'type':'Agency','summary':name,'episode_id':ep['uuid_'],
                         'source_quote':text,'aliases':[]} for name in names],'edges':[]}
    mock(monkeypatch,client,response);client.graph.extract('case',[ep])
    stored=client.graph.store.all('node','case')
    assert len(stored)==1 and stored[0]['attributes']['is_actor'] is True
    alternate=full if stored[0]['name']==short else short
    assert alternate in stored[0]['attributes']['aliases']
    proofs=stored[0]['attributes']['alias_evidence']
    assert proofs and all(full in p['source_quote'] and short in p['source_quote'] and p['source_quote'] in text for p in proofs)
    assert all(p['episode_id']==ep['uuid_'] for p in proofs)
    # Persisted alias proof must remain local and usable after clone/delete.
    client.graph.clone('case','alias-copy');client.graph.delete('case')
    copy=client.graph.store.all('node','alias-copy')[0]
    exported=builder.get_graph_data('alias-copy')
    for proof in copy['attributes']['alias_evidence']:
        assert proof['episode_id']!=ep['uuid_']
        assert proof['source_quote'] in exported['source_episodes'][proof['episode_id']]['text']


@pytest.mark.parametrize('text,name,value',[
    ('甲机构与乙机构合作。乙机构简称丙机构。','甲机构','丙机构'),
    ('甲机构与乙机构合作，简称合作项目。','甲机构','合作项目'),
    ('甲机构（并非简称乙机构）。','甲机构','乙机构'),
    ('甲机构（以下简称乙公司）。','甲机构','乙'),
])
def test_alias_contract_does_not_bridge_cooccurrence_negation_or_partial_name(graph,text,name,value):
    client,_=graph;ep=episode(client,text,'not-alias')
    item={'aliases':[{'name':value,'episode_id':ep['uuid_'],'source_quote':text}]}
    assert verified_aliases(item,name,[ep],candidate_names=[value])==[]


def test_automatic_alias_candidate_requires_an_actual_naming_clause(graph):
    client,_=graph
    ep=episode(client,'甲机构和乙机构联合行动，并向丙机构反馈。','co-occurrence')
    assert verified_alias_evidence({},'甲机构',[ep],['乙机构','丙机构'])==[]


def test_simulated_alias_statement_does_not_overwrite_material_alias_proof(graph,monkeypatch):
    client,_=graph;material=episode(client,'甲机构管理停车场','original')
    mock(monkeypatch,client,lambda es,_:{'nodes':nodes(es[0],agency='甲机构'),'edges':[]})
    client.graph.extract('case',[material])
    sim=episode(client,'甲机构（以下简称甲）管理停车场','simulation-alias',simulation=True)
    mock(monkeypatch,client,lambda es,_:{'nodes':[
        {'name':name,'type':'Agency','summary':name,'episode_id':sim['uuid_'],'source_quote':sim['data'],'aliases':[]}
        for name in ('甲机构','甲')],'edges':[]})
    client.graph.extract('case',[sim])
    stored=next(n for n in client.graph.store.all('node','case') if n['name']=='甲机构')
    assert stored['attributes']['aliases']==[] and 'alias_evidence' not in stored['attributes']
    assert stored['attributes']['simulation_alias_evidence']
    assert all(p['episode_id']==sim['uuid_'] for p in stored['attributes']['simulation_alias_evidence'])


def test_optional_supplement_pass_deduplicates_without_conflating_relation_types(graph, monkeypatch):
    client, _ = graph; monkeypatch.setenv('LOCAL_GRAPH_EXTRACTION_PASSES', '2')
    ep = episode(client, '甲管理并运营停车场', 'ep')
    calls = mock(monkeypatch, client, lambda es, _: {'nodes': nodes(es[0]), 'edges': [edge(es[0]), edge(es[0], relation='OPERATES')]})
    client.graph.extract('case', [ep])
    assert len(calls) == 2 and calls[1]['extraction_pass'] == 2
    assert len(calls[1]['existing_relations']) == 2
    assert len(client.graph.store.all('edge', 'case')) == 2


def test_negative_states_require_literal_support_and_never_positive_interface(graph, monkeypatch):
    client, _ = graph
    ep = episode(client, '甲的平台与停车场尚未打通，停车场未提供详细数据。', 'negative')
    mock(monkeypatch, client, lambda es, _: {'nodes': nodes(es[0]), 'edges': [
        edge(es[0], 'HAS_INFORMATION_INTERFACE', '甲与停车场已共享数据'),
        edge(es[0], 'DATA_NOT_PROVIDED', '停车场未提供详细数据'),
        edge(es[0], 'INFORMATION_NOT_CONNECTED', '甲与停车场尚未打通')]})
    client.graph.extract('case', [ep])
    edges = client.graph.store.all('edge', 'case')
    assert {x['name'] for x in edges} == {'DATA_NOT_PROVIDED', 'INFORMATION_NOT_CONNECTED'}
    positive = episode(client, '甲与停车场已接通，详细数据已经提供。', 'positive')
    mock(monkeypatch, client, lambda es, _: {'nodes': [], 'edges': [edge(es[0], 'DATA_NOT_PROVIDED', '没有提供详细数据')]})
    client.graph.extract('case', [positive])
    assert len(client.graph.store.all('edge', 'case')) == 2


def test_generated_interface_names_preserve_negative_meaning(graph, monkeypatch):
    client, _ = graph
    ep = episode(client, '甲的平台与停车场尚未打通，停车场未提供详细数据。', 'negative_alias')
    mock(monkeypatch, client, lambda es, _: {'nodes': nodes(es[0]), 'edges': [
        edge(es[0], 'HAS_INTERFACE_WITH', '甲与停车场已共享数据'),
        edge(es[0], 'HAS_INTERFACE_WITH', '甲的平台与停车场尚未打通，停车场未提供详细数据。'),
        edge(es[0], 'DATA_NOT_PROVIDED_TO', '停车场未提供详细数据'),
        edge(es[0], 'INTERFACE_NOT_CONNECTED_TO', '甲与停车场尚未打通')]})
    client.graph.extract('case', [ep])
    saved = client.graph.store.all('edge', 'case')
    assert len(saved) == 3
    assert {x['name']: x['attributes']['interface_status'] for x in saved} == {
        'HAS_INTERFACE_WITH': 'not_connected', 'DATA_NOT_PROVIDED_TO': 'not_provided',
        'INTERFACE_NOT_CONNECTED_TO': 'not_connected'}
    assert client.graph.store.get('episode', ep['uuid_'])['metadata']['extraction']['rejected_edges'] == 1
    positive = episode(client, '甲与停车场已接通，详细数据已经提供。', 'positive_alias')
    mock(monkeypatch, client, lambda es, _: {'nodes': [], 'edges': [
        edge(es[0], 'HAS_INTERFACE_WITH', '甲与停车场尚未接通'),
        edge(es[0], 'DATA_NOT_PROVIDED_TO', '没有提供详细数据'),
        edge(es[0], 'INTERFACE_NOT_CONNECTED_TO', '尚未接通')]})
    client.graph.extract('case', [positive])
    assert len(client.graph.store.all('edge', 'case')) == 3


def test_clone_remaps_full_evidence_and_exports_inspected_empty_sources(graph, monkeypatch):
    client, builder = graph; ep = episode(client, '甲管理停车场', 'ep'); empty = episode(client, '没有新增实体。', 'empty')
    mock(monkeypatch, client, lambda es, _: {'nodes': nodes(es[0]), 'edges': [edge(es[0])]})
    client.graph.extract('case', [ep])
    mock(monkeypatch, client, lambda es, _: {'nodes': [], 'edges': []}); client.graph.extract('case', [empty])
    client.graph.clone('case', 'copy'); client.graph.delete('case')
    exported = builder.get_graph_data('copy')
    assert len(exported['source_episodes']) == 2
    for item in exported['nodes'] + exported['edges']:
        for proof in item['attributes'].get('source_evidence', []):
            assert proof['episode_id'] not in {'ep', 'empty'}
            assert proof['source_quote'] in exported['source_episodes'][proof['episode_id']]['text']
        for proof in item['attributes'].get('source_summaries', []):
            assert proof['episode_id'] in exported['source_episodes']


def test_failed_batch_retry_skips_successful_items_and_success_is_idempotent(graph, monkeypatch):
    client, _ = graph; batch = client.batch.create(metadata={'graph_id': 'case'})
    client.batch.add(batch.batch_id, [NS(data=f'甲管理停车场{i}', metadata={}) for i in range(9)])
    fail = {'enabled': True}
    def response(es, _):
        if fail['enabled'] and es[0]['data'].endswith('8'): raise ValueError('mock failure')
        return {'nodes': nodes(es[0]), 'edges': [edge(es[0])]}
    calls = mock(monkeypatch, client, response)
    with pytest.raises(ValueError, match='mock failure'): client.batch.process(batch.batch_id)
    assert client.batch.get(batch.batch_id).status == 'failed' and len(calls) == 9
    fail['enabled'] = False; client.batch.process(batch.batch_id)
    assert client.batch.get(batch.batch_id).status == 'succeeded' and len(calls) == 10
    client.batch.process(batch.batch_id); assert len(calls) == 10


def test_material_third_of_nine_failure_preserves_each_prior_paid_checkpoint(graph,monkeypatch):
    client,_=graph; batch=client.batch.create({'graph_id':'case'})
    items=client.batch.add(batch.batch_id,[NS(data=f'甲管理停车场；来源{i}',metadata={}) for i in range(9)])
    failed={'enabled':True}
    def response(es,_):
        assert len(es)==1
        if failed['enabled'] and es[0]['data'].endswith('来源2'):
            assert client.batch.get(batch.batch_id).progress.succeeded_items==2
            assert all(i.status=='succeeded' for i in client.batch.list_items(batch.batch_id).items[:2])
            raise ValueError('third synthetic source failed')
        return {'nodes':nodes(es[0]),'edges':[edge(es[0])]}
    calls=mock(monkeypatch,client,response)
    with pytest.raises(ValueError,match='third synthetic'):client.batch.process(batch.batch_id)
    saved=client.batch.list_items(batch.batch_id).items
    assert [i.status for i in saved]==['succeeded']*2+['failed']*7
    assert saved[2].error['attempted'] is True and all(not i.error['attempted'] for i in saved[3:])
    assert [client.graph.store.get('episode',i.episode_uuid)['processed'] for i in saved]==[True]*2+[False]*7
    failed['enabled']=False;client.batch.process(batch.batch_id)
    assert len(calls)==10 and client.batch.get(batch.batch_id).progress.succeeded_items==9
    for item in items[:2]:assert sum(item.episode_uuid in c['source'] for c in calls)==1


def test_legacy_failed_material_group_reconciles_only_finished_source_evidence(graph,monkeypatch):
    client,_=graph; batch=client.batch.create({'graph_id':'case'})
    items=client.batch.add(batch.batch_id,[NS(data=f'甲管理停车场；旧来源{i}',metadata={}) for i in range(9)])
    failed={'enabled':True}
    def response(es,_):
        if failed['enabled'] and es[0]['data'].endswith('旧来源2'):raise ValueError('legacy synthetic failure')
        return {'nodes':nodes(es[0]),'edges':[edge(es[0])]}
    calls=mock(monkeypatch,client,response)
    # Reproduce the old multi-material extract: metadata and real node/edge
    # evidence for sources 0/1 exist, while processed remains false for all.
    eps=[client.graph.store.get('episode',i.episode_uuid) for i in items]
    with pytest.raises(ValueError):client.graph.extract('case',eps[:8])
    assert not any(client.graph.store.get('episode',i.episode_uuid)['processed'] for i in items)
    for item in items:
        item.status='failed';item.error={'type':'ValueError'}
        client.graph.store.put('item',item.episode_uuid,'case',vars(item))
    value=client.graph.store.get('batch',batch.batch_id);value['status']='failed';client.graph.store.put('batch',batch.batch_id,'case',value)
    failed['enabled']=False;client.batch.process(batch.batch_id)
    assert len(calls)==10
    for item in items[:2]:
        assert sum(item.episode_uuid in c['source'] for c in calls)==1
        ep=client.graph.store.get('episode',item.episode_uuid)
        assert ep['processed'] is True
        assert ep['metadata']['checkpoint_recovery']=='completed_material_extraction_with_literal_evidence'


@pytest.mark.parametrize('corruption',['mode_only','counter_mismatch','wrong_group','missing_literal_proof','simulation','incomplete_passes'])
def test_incomplete_legacy_metadata_cannot_claim_processed_without_extraction(graph,monkeypatch,corruption):
    client,_=graph; batch=client.batch.create({'graph_id':'case'})
    item=client.batch.add(batch.batch_id,[NS(data='甲管理停车场',metadata={})])[0]
    calls=mock(monkeypatch,client,lambda es,_:{'nodes':nodes(es[0]),'edges':[edge(es[0])]})
    client.graph.extract('case',[client.graph.store.get('episode',item.episode_uuid)])
    ep=client.graph.store.get('episode',item.episode_uuid);ep['processed']=False
    stats=ep['metadata']['extraction']
    if corruption=='mode_only':ep['metadata']['extraction']={'mode':'material_per_episode'}
    elif corruption=='counter_mismatch':stats['candidate_nodes']+=1
    elif corruption=='wrong_group':stats['group_id']='not-this-episode'
    elif corruption=='missing_literal_proof':
        for node in client.graph.store.all('node','case'):
            node['attributes']['source_evidence']=[];client.graph.store.put('node',node['uuid_'],'case',node)
    elif corruption=='simulation':ep['metadata']['simulation_id']='sim-test'
    elif corruption=='incomplete_passes':monkeypatch.setenv('LOCAL_GRAPH_EXTRACTION_PASSES','2')
    client.graph.store.put('episode',item.episode_uuid,'case',ep)
    client.batch.process(batch.batch_id)
    assert len(calls)==(3 if corruption=='incomplete_passes' else 2)
    assert client.graph.store.get('episode',item.episode_uuid)['processed'] is True
    assert 'checkpoint_recovery' not in client.graph.store.get('episode',item.episode_uuid)['metadata']


def test_batch_simulation_still_uses_eight_then_one_episode_group(graph,monkeypatch):
    client,_=graph; batch=client.batch.create({'graph_id':'case'})
    client.batch.add(batch.batch_id,[NS(data=f'甲管理停车场；模拟{i}',metadata={'simulation_id':'sim-test'}) for i in range(9)])
    calls=mock(monkeypatch,client,lambda es,_:{'nodes':nodes(es[0]),'edges':[edge(es[0])]})
    client.batch.process(batch.batch_id)
    assert [len(re.findall(r'\[episode:',c['source'])) for c in calls]==[8,1]
    assert client.batch.get(batch.batch_id).progress.succeeded_items==9


def test_simulation_groups_are_bounded_and_do_not_use_supplement_passes(graph, monkeypatch):
    client, _ = graph; monkeypatch.setenv('LOCAL_GRAPH_EXTRACTION_PASSES', '3')
    eps = [episode(client, f'甲管理停车场；模拟{i}', f'sim{i}', simulation=True) for i in range(9)]
    calls = mock(monkeypatch, client, lambda es, _: {'nodes': nodes(es[0]), 'edges': [edge(es[0])]})
    client.graph.extract('case', eps)
    assert len(calls) == 2
    assert [len(re.findall(r'\[episode:', x['source'])) for x in calls] == [8, 1]
    assert all(client.graph.store.get('episode', x['uuid_'])['metadata']['extraction']['passes'] == 1 for x in eps)
    assert all(client.graph.store.get('episode', x['uuid_'])['metadata']['extraction']['mode'] == 'simulation_bounded_batch' for x in eps)


def test_literal_quote_cannot_ground_a_fabricated_entity_name(graph, monkeypatch):
    client, _ = graph; ep = episode(client, '甲管理停车场', 'ep')
    mock(monkeypatch, client, lambda es, _: {'nodes': [*nodes(es[0]),
        {**nodes(es[0])[0], 'name': '根本未出现的机构'}], 'edges': []})
    client.graph.extract('case', [ep])
    assert {x['name'] for x in client.graph.store.all('node', 'case')} == {'甲', '停车场'}
    assert client.graph.store.get('episode', 'ep')['metadata']['extraction']['rejection_reasons']['entity_name_not_in_cited_source'] == 1


@pytest.mark.parametrize('invalid', [{}, {'ontology': {}}, {'nodes': []}, {'edges': []}])
def test_existing_nodes_do_not_make_wrong_response_schema_complete(graph, monkeypatch, invalid):
    client, _ = graph
    original = episode(client, '甲管理停车场', 'original')
    mock(monkeypatch, client, lambda es, _: {'nodes': nodes(es[0]), 'edges': [edge(es[0])]})
    client.graph.extract('case', [original])
    pending = episode(client, '甲的新资料', 'pending')
    mock(monkeypatch, client, lambda es, _: invalid)
    with pytest.raises(ValueError, match='nodes and edges arrays'):
        client.graph.extract('case', [pending])
    assert client.graph.store.get('episode', 'pending')['processed'] is False
    assert 'extraction' not in client.graph.store.get('episode', 'pending')['metadata']
