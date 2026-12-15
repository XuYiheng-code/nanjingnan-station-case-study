"""Knowledge ingestion and Q&A contracts, with no external model requests."""
import io
import json
import threading
from types import SimpleNamespace

import pytest

from app.config import Config
from app.api import workbench
from app.utils.llm_client import LLMClient


SOURCE_TEXT = '信息共享能够帮助不同主体核对公共服务需求，但仍需明确责任边界。'
SOURCE_QUOTE = '信息共享能够帮助不同主体核对公共服务需求'


@pytest.fixture
def knowledge_space(monkeypatch):
    monkeypatch.setenv('WORKBENCH_OPEN_ACCESS', 'true')
    monkeypatch.setenv('WORKBENCH_AUTH_REQUIRED', 'false')
    monkeypatch.setenv('WORKBENCH_COOKIE_PATH', '/')
    monkeypatch.setenv('WORKBENCH_SECURE_COOKIE', 'false')
    monkeypatch.setattr(Config, 'GRAPH_BACKEND', 'local')
    monkeypatch.setattr(LLMClient, '__init__', lambda self, *args, **kwargs: None)
    def unexpected_model_call(*args, **kwargs):
        raise AssertionError('Every test must explicitly mock its model response')
    monkeypatch.setattr(LLMClient, 'chat_json', unexpected_model_call)
    from app import create_app
    app = create_app()
    app.config['TESTING'] = True
    # Run the production job closure synchronously, retaining the real launch
    # journal/error handling but avoiding thread scheduling in contract tests.
    class InlineThread:
        def __init__(self, target, daemon=False):
            self.target = target
        def start(self):
            self.target()
    monkeypatch.setattr(workbench, 'threading', SimpleNamespace(Thread=InlineThread, RLock=threading.RLock))
    a, b = app.test_client(), app.test_client()
    sa = a.get('/api/workbench/session').json['data']
    sb = b.get('/api/workbench/session').json['data']
    return a, b, sa, sb


def headers(session):
    return {'X-Workspace-CSRF':session['csrf_token']}


def import_document(client, session, text=SOURCE_TEXT):
    response = client.post('/api/workbench/library/import', data={
        'files':(io.BytesIO(text.encode()), '合成文献.txt'),
        'kind':'theory', 'name':'合成文献图谱', 'source_url':'https://example.org/synthetic-reference',
    }, headers=headers(session))
    assert response.status_code == 200
    task_id = response.json['data']['id']
    task = client.get('/api/workbench/tasks/'+task_id)
    assert task.status_code == 200
    return task.json['data']


def valid_extraction(*args, **kwargs):
    chunk = json.loads(args[1][1]['content'])['materials'][0]
    proof = {'source_quote':SOURCE_QUOTE, 'chunk_id':chunk['id']}
    return {
        'entries':[
            {'title':'信息共享机制','content':'信息共享帮助主体核对需求，责任边界仍需明确。',**proof},
            {'title':'虚假逐字引用','content':'不应入库','source_quote':'资料中根本不存在的虚构连续原文','chunk_id':chunk['id']},
            {'title':'虚假来源编号','content':'不应入库','source_quote':SOURCE_QUOTE,'chunk_id':'KC_'+'0'*12},
        ],
        'concepts':[
            {'name':'信息共享','description':'主体交换和核对需求。',**proof},
            {'name':'责任边界','description':'协作仍需明确责任。',**proof},
            {'name':'虚构概念','description':'没有原文支持','source_quote':'资料中根本不存在的虚构连续原文','chunk_id':chunk['id']},
        ],
        'relations':[
            {'source':'信息共享','target':'责任边界','relation':'协作时仍需明确',**proof},
            {'source':'信息共享','target':'责任边界','relation':'虚构关系','source_quote':'资料中根本不存在的虚构连续原文','chunk_id':chunk['id']},
        ],
    }


def create_project(client, session, library_ids):
    return client.post('/api/workbench/projects', data={
        'name':'合成案例','question':'如何理解信息共享机制？','mode':'analysis',
        'library_ids':json.dumps(library_ids),
        'files':(io.BytesIO('居民代表希望核对公共服务需求。'.encode()), '合成案例.txt'),
    }, headers=headers(session))


def test_import_retains_only_exact_quotes_and_traceable_graph(knowledge_space, monkeypatch):
    a, b, sa, sb = knowledge_space
    monkeypatch.setattr(LLMClient, 'chat_json', valid_extraction)
    task = import_document(a, sa)
    assert task['status'] == 'completed'
    entries = task['result']['entries']
    assert [entry['title'] for entry in entries] == ['信息共享机制']
    entry = entries[0]
    assert entry['source_quote'] == SOURCE_QUOTE
    assert entry['source_quote'] in entry['source_chunk']['text']
    assert entry['source_locator'] == '第1段·片段1'
    assert entry['review_status'] == 'model_generated'
    assert len(entry['source_id']) > 0
    assert entry['source_filename'] == '合成文献.txt'
    mapping = task['result']['map']
    assert {item['name'] for item in mapping['concepts']} == {'信息共享','责任边界'}
    assert len(mapping['relations']) == 1
    assert all(item['source_quote'] == SOURCE_QUOTE and item['source_id'] for item in mapping['concepts'])
    assert b.get('/api/workbench/tasks/'+task['id']).status_code == 404
    assert all(item['id'] != entry['id'] for item in b.get('/api/workbench/library').json['data'])
    assert b.get('/api/workbench/library/maps').json['data'] == []


def test_import_with_only_invented_quotes_fails_without_new_knowledge(knowledge_space, monkeypatch):
    a, _, sa, _ = knowledge_space
    before = a.get('/api/workbench/library').json['data']
    def invented(*args, **kwargs):
        chunk = json.loads(args[1][1]['content'])['materials'][0]
        return {'entries':[{'title':'虚构条目','content':'无来源解释','source_quote':'资料中根本不存在的虚构连续原文','chunk_id':chunk['id']}], 'concepts':[], 'relations':[]}
    monkeypatch.setattr(LLMClient, 'chat_json', invented)
    task = import_document(a, sa)
    assert task['status'] == 'failed'
    assert task['error_type'] == 'ValueError'
    assert a.get('/api/workbench/library').json['data'] == before
    assert a.get('/api/workbench/library/maps').json['data'] == []


def test_generated_knowledge_requires_owner_review_before_project_use(knowledge_space, monkeypatch):
    a, b, sa, sb = knowledge_space
    monkeypatch.setattr(LLMClient, 'chat_json', valid_extraction)
    entry = import_document(a, sa)['result']['entries'][0]
    assert create_project(a, sa, [entry['id']]).status_code == 400
    url = '/api/workbench/library/'+entry['id']+'/review'
    assert b.put(url, json={}, headers=headers(sb)).status_code == 404
    reviewed = a.put(url, json={}, headers=headers(sa))
    assert reviewed.status_code == 200
    assert reviewed.json['data']['review_status'] == 'owner_checked'
    project = create_project(a, sa, [entry['id']])
    assert project.status_code == 200
    assert project.json['data']['workspace']['library_ids'] == [entry['id']]
    assert create_project(b, sb, [entry['id']]).status_code == 400


def _private_knowledge(space, identifier, content):
    return {'id':identifier,'workspace_id':space['workspace_id'],'title':'专属青柚配额','content':content,
            'kind':'theory','source_url':'https://example.org/synthetic','review_status':'owner_checked'}


def test_knowledge_qa_retrieves_own_confirmed_sources_only(knowledge_space, monkeypatch):
    a, _, sa, sb = knowledge_space
    own_id, foreign_id, unreviewed_id = 'K_'+'1'*12, 'K_'+'2'*12, 'K_'+'3'*12
    own = _private_knowledge(sa, own_id, '专属青柚配额按合成规则分配。')
    foreign = _private_knowledge(sb, foreign_id, '专属青柚配额含另一空间私有规则。')
    unreviewed = dict(_private_knowledge(sa, unreviewed_id, '专属青柚配额未经确认。'), review_status='model_generated')
    workbench.write('library.json', [own,foreign,unreviewed])
    inspected = []
    def answer(*args, **kwargs):
        payload = json.loads(args[1][1]['content'])
        inspected.append(payload)
        assert [item['id'] for item in payload['reference_knowledge']] == [own_id]
        return {'response':'按合成规则分配。['+own_id+']','refs':[own_id]}
    monkeypatch.setattr(LLMClient, 'chat_json', answer)
    response = a.post('/api/workbench/library/ask', json={'message':'专属青柚配额'}, headers=headers(sa))
    assert response.status_code == 200
    assert inspected
    assert [item['id'] for item in response.json['data']['citations']] == [own_id]


@pytest.mark.parametrize('model_result', [
    {'response':'伪造引用。','refs':['K_'+'f'*12]},
    {'response':'看似有引用，实际没有编号。','refs':[]},
    {'response':'正文中的伪造引用。[K_'+('f'*12)+']','refs':['K_'+'1'*12]},
    {'response':'正文引用了未在refs登记的编号。[KC_'+('f'*12)+']','refs':['K_'+'1'*12]},
])
def test_qa_rejects_missing_or_fabricated_reference_ids(knowledge_space, monkeypatch, model_result):
    a, _, sa, _ = knowledge_space
    workbench.write('library.json', [_private_knowledge(sa, 'K_'+'1'*12, '专属青柚配额按合成规则分配。')])
    monkeypatch.setattr(LLMClient, 'chat_json', lambda *args, **kwargs:model_result)
    response = a.post('/api/workbench/library/ask', json={'message':'专属青柚配额'}, headers=headers(sa))
    assert response.status_code == 400
    assert response.json['success'] is False


def test_unrelated_qa_returns_no_sources_without_calling_model(knowledge_space):
    a, _, sa, _ = knowledge_space
    workbench.write('library.json', [_private_knowledge(sa, 'K_'+'1'*12, '专属青柚配额按合成规则分配。')])
    response = a.post('/api/workbench/library/ask', json={'message':'银河系恒星光谱'}, headers=headers(sa))
    assert response.status_code == 200
    assert response.json['data']['refs'] == []
    assert response.json['data']['citations'] == []


def test_case_chat_uses_selected_own_knowledge_and_rejects_other_browser(knowledge_space, monkeypatch):
    a, b, sa, sb = knowledge_space
    own_id, foreign_id = 'K_'+'1'*12, 'K_'+'2'*12
    workbench.write('library.json', [
        _private_knowledge(sa, own_id, '专属青柚配额按合成规则分配。'),
        _private_knowledge(sb, foreign_id, '专属青柚配额含另一空间的私有规则。'),
    ])
    project = create_project(a, sa, [own_id]).json['data']
    calls = []
    def answer(*args, **kwargs):
        payload = json.loads(args[1][1]['content'])
        calls.append(payload)
        assert [item['id'] for item in payload['reference_knowledge']] == [own_id]
        return {'response':'按合成规则分配。['+own_id+']','refs':[own_id]}
    monkeypatch.setattr(LLMClient, 'chat_json', answer)
    url = '/api/workbench/projects/'+project['project_id']+'/chat'
    assert b.post(url, json={'message':'专属青柚配额'}, headers=headers(sb)).status_code == 404
    assert calls == []
    response = a.post(url, json={'message':'专属青柚配额'}, headers=headers(sa))
    assert response.status_code == 200
    assert len(calls) == 1
    assert [item['id'] for item in response.json['data']['citations']] == [own_id]


def test_project_list_filters_workspace_before_applying_display_limit(knowledge_space, monkeypatch):
    a, _, sa, sb = knowledge_space
    from app.models.project import ProjectManager
    # Simulate globally newest-first ordering: another browser's projects fill
    # the first 101 positions, followed by this browser's older project.
    identifiers = ['proj_' + format(index, '012x') for index in range(102)]
    projects = [SimpleNamespace(project_id=identifier, to_dict=lambda identifier=identifier:{'project_id':identifier})
                for identifier in identifiers]
    for identifier in identifiers[:-1]:
        workbench.write('projects/'+identifier+'.json', {'workspace_id':sb['workspace_id']})
    own_id = identifiers[-1]
    workbench.write('projects/'+own_id+'.json', {'workspace_id':sa['workspace_id']})
    def list_projects(cls, limit=50):
        return projects if limit is None else projects[:limit]
    monkeypatch.setattr(ProjectManager, 'list_projects', classmethod(list_projects))
    response = a.get('/api/workbench/projects')
    assert response.status_code == 200
    assert [project['project_id'] for project in response.json['data']] == [own_id]
