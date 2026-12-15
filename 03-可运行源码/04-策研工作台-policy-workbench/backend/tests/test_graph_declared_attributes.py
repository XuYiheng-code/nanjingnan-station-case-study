import json
import pytest
from app.config import Config
from app.services.graph_builder import GraphBuilderService
from app.services.local_graph import LocalGraphClient
from app.utils.llm_client import LLMClient


@pytest.fixture
def declared_graph(tmp_path,monkeypatch):
    monkeypatch.setattr(Config,'GRAPH_BACKEND','local');monkeypatch.setattr(Config,'UPLOAD_FOLDER',str(tmp_path))
    client=LocalGraphClient();client.graph.create('case')
    builder=object.__new__(GraphBuilderService);builder.client=client
    def field(name,description):return {'name':name,'type':'text','description':description}
    builder.set_ontology('case',{'entity_types':[
        {'name':'Agency','is_actor':True,'attributes':[field('full_name','材料中的完整名称'),field('role','材料中的职责'),field('source_scope','材料覆盖范围')]+[field(x,'不得覆盖') for x in ('is_actor','data_status','review_status','uuid_')]},
        {'name':'Facility','is_actor':False,'attributes':[field('full_name','设施名称')]},
        {'name':'DigitalPlatform','is_actor':False,'attributes':[field('source_scope','材料范围')]}],
        'edge_types':[{'name':'MANAGES','source_targets':[{'source':'Agency','target':'Facility'}],'attributes':[field('duty','明确职责')]}]})
    return client,builder


def inject(monkeypatch,graph,build):
    calls=[]
    def completion(self,messages,*args,**kwargs):
        calls.append(messages)
        # Episode IDs are opaque; use the actual ID carried by the request.
        source=json.loads(messages[1]['content'])['source']
        episode_id=source.split(']',1)[0].removeprefix('[episode:')
        episode=graph.graph.store.get('episode',episode_id)
        return build(episode)
    monkeypatch.setattr(LLMClient,'chat_json',completion)
    return calls


def evidence(episode,fields):
    return {field:{'episode_id':episode['uuid_'],'source_quote':episode['data']} for field in fields}


def add_material(graph,monkeypatch):
    def build(episode):
        attrs={'full_name':'甲机构','role':'协调员','source_scope':'不在原文的范围','unknown':'注入','is_actor':'false','data_status':'simulated','review_status':'verified','uuid_':'fake'}
        proof=evidence(episode,attrs);proof['source_scope']['source_quote']='不在原文的范围'
        return {'nodes':[{'name':'甲','type':'Agency','summary':'来源说明','attributes':attrs,'attribute_evidence':proof},
                         {'name':'停车场','type':'Facility','summary':'设施'},
                         {'name':'小脑','type':'DigitalPlatform','summary':'协同工具'}],
                'edges':[{'source':'甲','target':'停车场','type':'MANAGES','fact':'甲机构管理停车场','episode_ids':[episode['uuid_']],
                          'evidence':[{'episode_id':episode['uuid_'],'source_quote':episode['data']}],
                          'attributes':{'duty':'现场协调','unknown':'猜测'},'attribute_evidence':evidence(episode,['duty','unknown'])}]}
    calls=inject(monkeypatch,graph,build)
    source=graph.graph.add('case','甲机构的角色是协调员，管理停车场并负责现场协调；小脑为工具。')
    return source,calls


def test_declared_attributes_have_literal_evidence_and_cannot_override_controls(declared_graph,monkeypatch):
    graph,builder=declared_graph;source,calls=add_material(graph,monkeypatch)
    schema=graph.graph.get('case').ontology
    assert schema['entity_attributes']['Agency']['full_name']['description']=='材料中的完整名称'
    assert 'is_actor' not in schema['entity_attributes']['Agency']
    assert 'source_scope' in json.loads(calls[0][1]['content'])['ontology']['entity_attributes']['Agency']
    node=next(x for x in graph.graph.store.all('node','case') if x['name']=='甲')
    assert node['attributes']['full_name']=='甲机构' and node['attributes']['role']=='协调员'
    assert 'source_scope' not in node['attributes'] and 'unknown' not in node['attributes']
    assert node['uuid_']!='fake' and node['attributes']['is_actor'] is True
    assert node['attributes']['data_status']=='source_claim' and node['attributes']['review_status']=='model_extracted'
    assert node['attributes']['attribute_evidence']['role']['episode_id']==source.uuid_
    edge=graph.graph.store.all('edge','case')[0]
    assert edge['attributes']['duty']=='现场协调' and 'unknown' not in edge['attributes']
    assert edge['attributes']['attribute_evidence']['duty']['source_quote']==source.data


def test_simulated_attributes_never_replace_material_values_or_source_relations(declared_graph,monkeypatch):
    graph,builder=declared_graph;source,_=add_material(graph,monkeypatch)
    node=next(x for x in graph.graph.store.all('node','case') if x['name']=='甲')
    node['attributes']['review_status']='owner_checked';graph.graph.store.put('node',node['uuid_'],'case',node)
    original_edge=graph.graph.store.all('edge','case')[0]
    def build(episode):
        return {'nodes':[{'name':'甲','type':'Agency','summary':'模拟新增摘要','attributes':{'role':'模拟发言者'},'attribute_evidence':evidence(episode,['role'])}],
                'edges':[{'source':'甲','target':'停车场','type':'MANAGES','fact':'甲机构管理停车场','episode_ids':[episode['uuid_']],
                          'evidence':[{'episode_id':episode['uuid_'],'source_quote':episode['data']}],
                          'attributes':{'duty':'临时分流'},'attribute_evidence':evidence(episode,['duty'])}]}
    inject(monkeypatch,graph,build)
    simulated=graph.graph.add('case','甲自称模拟发言者，提出临时分流。',metadata={'simulation_id':'test'})
    updated=graph.graph.store.get('node',node['uuid_'])
    assert updated['summary']=='来源说明' and updated['attributes']['role']=='协调员'
    assert updated['attributes']['review_status']=='owner_checked'
    assert updated['attributes']['attribute_evidence']['role']['episode_id']==source.uuid_
    assert updated['attributes']['simulation_attributes']['role']=='模拟发言者'
    assert updated['attributes']['simulation_attribute_evidence']['role']['episode_id']==simulated.uuid_
    assert graph.graph.store.get('edge',original_edge['uuid_'])==original_edge
    added=next(x for x in graph.graph.store.all('edge','case') if x['attributes']['data_status']=='simulated')
    assert added['attributes']['simulation_attributes']['duty']=='临时分流'
    exported=builder.get_graph_data('case')
    assert exported['source_episodes'][simulated.uuid_]['text']==simulated.data
    graph.graph.clone('case','simulation-copy');graph.graph.delete('case')
    copied=builder.get_graph_data('simulation-copy')
    for item in copied['nodes']+copied['edges']:
        for container in ('attribute_evidence','simulation_attribute_evidence'):
            for proof in item['attributes'].get(container,{}).values():
                assert proof['episode_id'] in copied['source_episodes']
                assert proof['source_quote'] in copied['source_episodes'][proof['episode_id']]['text']


def test_isolated_node_attribute_sources_are_exported_and_survive_clone(declared_graph,monkeypatch):
    graph,builder=declared_graph;add_material(graph,monkeypatch)
    inject(monkeypatch,graph,lambda episode:{'nodes':[{'name':'小脑','type':'DigitalPlatform','summary':'工具资料','attributes':{'source_scope':'独立资料'},'attribute_evidence':evidence(episode,['source_scope'])}],'edges':[]})
    source=graph.graph.add('case','小脑的说明来自独立资料。')
    exported=builder.get_graph_data('case')
    assert source.uuid_ in exported['source_episodes']
    assert not any(source.uuid_ in edge['episodes'] for edge in exported['edges'])
    graph.graph.clone('case','copy');graph.graph.delete('case')
    copied=builder.get_graph_data('copy')
    platform=next(node for node in copied['nodes'] if node['name']=='小脑')
    proof=platform['attributes']['attribute_evidence']['source_scope']
    assert proof['episode_id']!=source.uuid_
    assert copied['source_episodes'][proof['episode_id']]['text']==source.data
    for item in copied['nodes']+copied['edges']:
        for proof in item['attributes'].get('attribute_evidence',{}).values():
            assert proof['episode_id'] in copied['source_episodes']


def test_attributes_without_valid_declared_source_are_omitted(declared_graph,monkeypatch):
    graph,builder=declared_graph
    inject(monkeypatch,graph,lambda episode:{'nodes':[{'name':'甲','type':'Agency','summary':'材料角色','attributes':{'full_name':'甲机构','role':'协调员'},
        'attribute_evidence':{'full_name':{'episode_id':'other-project','source_quote':episode['data']}}}],'edges':[]})
    graph.graph.add('case','甲机构的角色是协调员。')
    attrs=graph.graph.store.all('node','case')[0]['attributes']
    assert 'full_name' not in attrs and 'role' not in attrs and 'attribute_evidence' not in attrs


def test_direct_isolated_source_is_remapped_and_exported_after_base_deletion(declared_graph,monkeypatch):
    graph,builder=declared_graph;source,_=add_material(graph,monkeypatch)
    isolated={**vars(source),'uuid_':'isolated-direct-episode','data':'独立材料：小脑只是协同工具。'}
    graph.graph.store.put('episode',isolated['uuid_'],'case',isolated)
    nodes=graph.graph.store.all('node','case')
    platform=next(node for node in nodes if node['name']=='小脑')
    platform['attributes'].update(source_id=isolated['uuid_'],source_quote='小脑只是协同工具',source_locator='说明·第1段')
    graph.graph.store.put('node',platform['uuid_'],'case',platform)
    agency=next(node for node in nodes if node['name']=='甲')
    agency['attributes'].update(source_id='literature:public-policy-2026',source_quote='文献引用原文')
    graph.graph.store.put('node',agency['uuid_'],'case',agency)
    edge=graph.graph.store.all('edge','case')[0]
    edge['attributes'].update(source_id=source.uuid_,source_quote='甲机构的角色是协调员',source_locator='正文·第1段')
    graph.graph.store.put('edge',edge['uuid_'],'case',edge)
    original=builder.get_graph_data('case')
    assert isolated['uuid_'] in original['source_episodes']
    assert not any(isolated['uuid_'] in item['episodes'] for item in original['edges'])
    graph.graph.clone('case','direct-copy');graph.graph.delete('case')
    copied=builder.get_graph_data('direct-copy')
    platform=next(node for node in copied['nodes'] if node['name']=='小脑')
    attrs=platform['attributes'];ref=attrs['source_id']
    assert ref!=isolated['uuid_'] and copied['source_episodes'][ref]['text']==isolated['data']
    assert attrs['source_quote']=='小脑只是协同工具' and attrs['source_locator']=='说明·第1段'
    agency=next(node for node in copied['nodes'] if node['name']=='甲')
    assert agency['attributes']['source_id']=='literature:public-policy-2026'
    assert agency['attributes']['source_quote']=='文献引用原文'
    assert 'literature:public-policy-2026' not in copied['source_episodes']
    attrs=copied['edges'][0]['attributes']
    assert attrs['source_id']!=source.uuid_ and copied['source_episodes'][attrs['source_id']]['text']==source.data
    assert attrs['source_quote']=='甲机构的角色是协调员' and attrs['source_locator']=='正文·第1段'


def test_source_export_never_loads_foreign_graph_episodes(declared_graph,monkeypatch):
    graph,builder=declared_graph;source,_=add_material(graph,monkeypatch)
    foreign={**vars(source),'uuid_':'foreign-private-episode','graph_id':'foreign','data':'其他项目的私有资料'}
    graph.graph.create('foreign');graph.graph.store.put('episode',foreign['uuid_'],'foreign',foreign)
    platform=next(node for node in graph.graph.store.all('node','case') if node['name']=='小脑')
    platform['attributes'].update(source_id=foreign['uuid_'],source_quote='其他项目的私有资料',
        attribute_evidence={'source_scope':{'episode_id':foreign['uuid_'],'source_quote':foreign['data']}})
    graph.graph.store.put('node',platform['uuid_'],'case',platform)
    edge=graph.graph.store.all('edge','case')[0];edge['episodes'].append(foreign['uuid_'])
    graph.graph.store.put('edge',edge['uuid_'],'case',edge)
    exported=builder.get_graph_data('case')
    assert source.uuid_ in exported['source_episodes'] and foreign['uuid_'] not in exported['source_episodes']
    graph.graph.clone('case','isolated-copy')
    copied=builder.get_graph_data('isolated-copy')
    platform=next(node for node in copied['nodes'] if node['name']=='小脑')
    assert platform['attributes']['source_id']==foreign['uuid_']
    assert foreign['uuid_'] not in copied['source_episodes']
    assert all(item['metadata'].get('source_graph_id')=='case' for item in copied['source_episodes'].values())


@pytest.mark.parametrize('object_kind',['node','edge'])
@pytest.mark.parametrize('container',['alias_evidence','simulation_alias_evidence'])
def test_alias_only_episode_is_exported_remapped_and_never_reads_a_foreign_source(declared_graph,monkeypatch,object_kind,container):
    graph,builder=declared_graph;source,_=add_material(graph,monkeypatch)
    text='城市小脑（以下简称小脑）为协同工具。'
    alias_episode={**vars(source),'uuid_':'alias-only-source','data':text}
    graph.graph.store.put('episode',alias_episode['uuid_'],'case',alias_episode)
    graph.graph.create('foreign')
    foreign={**vars(source),'uuid_':'foreign-alias-source','graph_id':'foreign','data':'另一研究空间的资料：乙公司以下简称乙。'}
    graph.graph.store.put('episode',foreign['uuid_'],'foreign',foreign)
    record=(next(n for n in graph.graph.store.all('node','case') if n['name']=='小脑')
            if object_kind=='node' else graph.graph.store.all('edge','case')[0])
    record['attributes'][container]=[
        {'name':'城市小脑','episode_id':alias_episode['uuid_'],'source_quote':'城市小脑（以下简称小脑）'},
        {'name':'乙','episode_id':foreign['uuid_'],'source_quote':'乙公司以下简称乙'}]
    graph.graph.store.put(object_kind,record['uuid_'],'case',record)
    looked_up=[];original_get=graph.graph.episode.get
    def lookup(identifier):
        looked_up.append(identifier)
        return original_get(identifier)
    monkeypatch.setattr(graph.graph.episode,'get',lookup)
    # No edge/direct/property/source evidence references this alias episode.
    assert not any(alias_episode['uuid_'] in edge['episodes'] for edge in graph.graph.store.all('edge','case'))
    exported=builder.get_graph_data('case')
    assert alias_episode['uuid_'] in looked_up and foreign['uuid_'] in looked_up
    assert exported['source_episodes'][alias_episode['uuid_']]['text']==text
    assert foreign['uuid_'] not in exported['source_episodes']
    graph.graph.clone('case','alias-proof-copy');graph.graph.delete('case')
    copied=builder.get_graph_data('alias-proof-copy')
    record=next(item for item in copied['nodes' if object_kind=='node' else 'edges'] if container in item['attributes'])
    own_proof,foreign_proof=record['attributes'][container]
    assert own_proof['episode_id']!=alias_episode['uuid_']
    assert own_proof['source_quote']=='城市小脑（以下简称小脑）'
    assert copied['source_episodes'][own_proof['episode_id']]['text']==text
    assert foreign_proof['episode_id']==foreign['uuid_']
    assert foreign['uuid_'] not in copied['source_episodes']


def test_export_rejects_episode_body_from_another_graph_even_with_a_wrong_store_partition(declared_graph,monkeypatch):
    graph,builder=declared_graph;source,_=add_material(graph,monkeypatch)
    invalid={**vars(source),'uuid_':'mispartitioned-foreign','graph_id':'foreign','data':'不得跨图读取的原文'}
    graph.graph.store.put('episode',invalid['uuid_'],'case',invalid)
    node=next(n for n in graph.graph.store.all('node','case') if n['name']=='小脑')
    node['attributes']['alias_evidence']=[{'name':'另名','episode_id':invalid['uuid_'],'source_quote':invalid['data']}]
    graph.graph.store.put('node',node['uuid_'],'case',node)
    assert invalid['uuid_'] not in builder.get_graph_data('case')['source_episodes']
