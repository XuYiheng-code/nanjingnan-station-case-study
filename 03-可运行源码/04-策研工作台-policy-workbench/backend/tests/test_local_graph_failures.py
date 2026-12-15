import json
from types import SimpleNamespace as NS
import pytest
from app.config import Config
from app.services import local_graph as module
from app.services.graph_builder import GraphBuilderService,BatchSubmission
from app.services.local_graph import LocalGraphClient
from app.utils import llm_client as llm_module
from app.utils.llm_client import LLMClient,LLMResponseError


@pytest.fixture
def graph(tmp_path,monkeypatch):
    monkeypatch.setattr(Config,'GRAPH_BACKEND','local')
    monkeypatch.setattr(Config,'UPLOAD_FOLDER',str(tmp_path))
    client=LocalGraphClient();client.graph.create('case')
    client.graph.set_ontology(['case'],{'Facility':type('Facility',(),{'__is_actor__':False})},{})
    return client


def completions(monkeypatch,*responses):
    calls=[];iterator=iter(responses);client=object.__new__(LLMClient)
    def create(**kwargs):calls.append(kwargs);return next(iterator)
    client._create_completion=create
    monkeypatch.setattr(llm_module,'LLMClient',lambda:client)
    return calls


def response(content,reason='stop'):
    return NS(choices=[NS(finish_reason=reason,message=NS(content=content))])


def batch(graph,count,simulation=False):
    identity=graph.batch.create({'graph_id':'case'}).batch_id
    graph.batch.add(identity,[NS(data=f'原始分块{n}',metadata={'simulation_id':'sim-fixture'} if simulation else {}) for n in range(count)])
    return identity


def test_extraction_retries_truncated_response_without_fixed_token_cap(graph,monkeypatch):
    calls=completions(monkeypatch,response('{"nodes":[','length'),response(json.dumps({'nodes':[{'name':'停车设施','type':'Facility','summary':'材料设施'}],'edges':[]})))
    episode=graph.graph.add('case','材料中的停车设施。')
    assert episode.processed is True
    assert len(calls)==2 and all(call['max_tokens'] is None for call in calls)
    assert graph.graph.store.all('node','case')[0]['attributes']['is_actor'] is False


def test_deferred_simulation_memory_is_durable_before_model_extraction(graph,monkeypatch):
    calls=[]
    monkeypatch.setattr(graph.graph,'extract',lambda *args:calls.append(args))
    source='主体实际发言：仍需另行确认服务事项的接收责任人。'
    episode=graph.graph.add('case',source,metadata={'source':'policy_simulation','simulation_id':'sim-fixture'},defer_extraction=True)
    saved=graph.graph.store.all('episode','case')
    assert calls==[] and episode.processed is False and len(saved)==1
    assert saved[0]['data']==source and saved[0]['processed'] is False
    assert saved[0]['metadata']['simulation_id']=='sim-fixture'
    # A new client sees the exact pending source, even before any extraction runs.
    assert LocalGraphClient().graph.episode.get(episode.uuid_).data==source


@pytest.mark.parametrize('options',[
    {'metadata':{'source':'case_material'},'defer_extraction':True},
    {'metadata':{'source':'policy_simulation'},'defer_extraction':'yes'},
])
def test_deferred_memory_rejects_material_sources_and_non_boolean_flag(graph,options):
    with pytest.raises(ValueError):graph.graph.add('case','不应保存的输入',**options)
    assert graph.graph.store.all('episode','case')==[]


def test_graph_schema_retry_happens_before_any_node_or_edge_upsert(graph,monkeypatch):
    writes=[];original_put=graph.graph.store.put
    def put(kind,*args):
        if kind in ('node','edge'):writes.append(kind)
        return original_put(kind,*args)
    monkeypatch.setattr(graph.graph.store,'put',put)
    results=[response('{"ontology":[],"PRIVATE":"DO-NOT-REPEAT"}'),
             response('{"nodes":[{"name":"停车设施","type":"Facility","summary":"来源设施"}],"edges":[]}')]
    client=object.__new__(LLMClient);calls=[]
    def create(**kwargs):
        calls.append(kwargs)
        assert writes==[]  # Neither invalid response nor retry has been upserted.
        return results.pop(0)
    client._create_completion=create;monkeypatch.setattr(llm_module,'LLMClient',lambda:client)
    ep=graph.graph.add('case','原材料记载停车设施。')
    assert ep.processed is True and writes==['node'] and len(calls)==2
    assert 'JSON 数组' in calls[0]['messages'][0]['content']
    assert 'DO-NOT-REPEAT' not in str(calls[1]['messages'])


def test_two_wrong_graph_schemas_preserve_pending_source_and_safe_failure(graph,monkeypatch):
    calls=completions(monkeypatch,response('{"nodes":{},"edges":[],"private":"DO-NOT-LEAK"}'),response('{"entities":[]}'))
    identity=batch(graph,1)
    with pytest.raises(LLMResponseError,match='invalid JSON schema'):graph.batch.process(identity)
    assert len(calls)==2 and not graph.graph.store.all('node','case') and not graph.graph.store.all('edge','case')
    item=graph.batch.list_items(identity).items[0]
    assert item.status=='failed' and item.error['category']=='invalid_json_schema' and item.error['finish_reason']=='stop'
    assert graph.graph.store.all('episode','case')[0]['processed'] is False
    assert 'DO-NOT-LEAK' not in json.dumps(graph.graph.store.all('batch')+graph.graph.store.all('item'))


@pytest.mark.parametrize('bad',[{}, {'nodes':[]}, {'edges':[]}, {'nodes':{},'edges':[]}])
def test_graph_defensive_guard_rejects_mock_helper_schema_without_defaulting_arrays(graph,monkeypatch,bad):
    monkeypatch.setattr(LLMClient,'chat_json',lambda *a,**k:bad)
    identity=batch(graph,1)
    with pytest.raises(LLMResponseError,match='invalid JSON schema'):graph.batch.process(identity)
    assert graph.batch.get(identity).error['category']=='invalid_json_schema'
    assert not graph.graph.store.all('node','case') and not graph.graph.store.all('edge','case')


def test_legitimate_empty_graph_result_is_inspected_when_graph_already_has_nodes(graph,monkeypatch):
    calls=completions(monkeypatch,response('{"nodes":[{"name":"停车设施","type":"Facility","summary":"来源设施"}],"edges":[]}'),response('{"nodes":[],"edges":[]}'))
    graph.graph.add('case','原材料记载停车设施。')
    empty=graph.graph.add('case','此片无新的实体或关系。')
    assert empty.processed is True and len(calls)==2
    assert len(graph.graph.store.all('node','case'))==1 and graph.graph.store.all('edge','case')==[]


def test_exhausted_truncation_is_diagnostic_and_does_not_expose_model_content(graph,monkeypatch):
    partial='{"private_source":"PRIVATE-SENTINEL"'
    calls=completions(monkeypatch,response(partial,'length'),response(partial,'length'))
    logs=[];monkeypatch.setattr(module.logger,'error',lambda *args:logs.append(args))
    identity=batch(graph,2)
    with pytest.raises(LLMResponseError):graph.batch.process(identity)
    assert len(calls)==2
    details=graph.batch.list_items(identity).items
    assert all(item.status=='failed' and item.error['type']=='LLMResponseError' and item.error['finish_reason']=='length' for item in details)
    assert graph.batch.get(identity).status=='failed'
    assert graph.batch.get(identity).progress.failed_items==2
    assert not any(episode['processed'] for episode in graph.graph.store.all('episode','case'))
    persisted=json.dumps(graph.graph.store.all('batch')+graph.graph.store.all('item'))
    assert 'PRIVATE-SENTINEL' not in persisted and 'PRIVATE-SENTINEL' not in str(logs)
    builder=object.__new__(GraphBuilderService);builder.client=graph
    with pytest.raises(RuntimeError,match='first_error=.*LLMResponseError'):
        builder._wait_for_batch(BatchSubmission(identity,'operation',[],2))


def test_simulation_partial_failure_preserves_successful_groups_and_marks_unattempted_items(graph,monkeypatch):
    class ProviderError(RuntimeError):
        status_code=401
    error=ProviderError('PRIVATE-KEY-AND-PROVIDER-RESPONSE')
    logs=[];monkeypatch.setattr(module.logger,'error',lambda *args:logs.append(args))
    groups=[]
    def extract(graph_id,episodes):
        groups.append(episodes)
        if len(groups)==2:raise error
        for episode in episodes:
            episode['processed']=True;graph.graph.store.put('episode',episode['uuid_'],graph_id,episode)
    monkeypatch.setattr(graph.graph,'extract',extract)
    identity=batch(graph,18,simulation=True)
    with pytest.raises(ProviderError):graph.batch.process(identity)
    details=graph.batch.list_items(identity).items
    assert all(item.status=='succeeded' and item.error is None for item in details[:8])
    assert all(item.status=='failed' and item.error['attempted'] for item in details[8:16])
    assert all(item.status=='failed' and not item.error['attempted'] for item in details[16:])
    summary=graph.batch.get(identity)
    assert summary.progress.succeeded_items==8 and summary.progress.failed_items==10
    assert summary.error['type']=='ProviderError' and summary.error['status_code']==401
    assert len(graph.graph.store.all('episode','case'))==18
    assert sum(episode['processed'] for episode in graph.graph.store.all('episode','case'))==8
    assert 'PRIVATE-KEY-AND-PROVIDER-RESPONSE' not in str(logs)
    assert 'PRIVATE-KEY-AND-PROVIDER-RESPONSE' not in json.dumps(graph.graph.store.all('batch')+graph.graph.store.all('item'))
