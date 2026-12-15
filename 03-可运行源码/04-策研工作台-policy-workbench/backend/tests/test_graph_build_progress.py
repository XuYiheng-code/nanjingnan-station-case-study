"""Display durable extraction coverage without claiming unfinished batches succeeded."""
from types import SimpleNamespace as NS
from flask import Flask
import pytest
from app.api import graph as api
from app.config import Config
from app.models.task import TaskStatus
from app.services.local_graph import LocalGraphClient


@pytest.fixture
def environment(tmp_path, monkeypatch):
    monkeypatch.setattr(Config, 'GRAPH_BACKEND', 'local')
    monkeypatch.setattr(Config, 'UPLOAD_FOLDER', str(tmp_path))
    client = LocalGraphClient(); client.graph.create('case')
    project = NS(graph_build_task_id='task', graph_id='case')
    monkeypatch.setattr(api.ProjectManager, 'get_project', lambda _: project)
    return client


def query(monkeypatch, status=TaskStatus.PROCESSING):
    original = {'progress': 55, 'message': 'waiting', 'progress_detail': {}, 'status': status.value}
    task = NS(status=status, metadata={'project_id': 'project'}, to_dict=lambda: dict(original))
    monkeypatch.setattr(api, 'TaskManager', lambda: NS(get_task=lambda _: task))
    with Flask(__name__).app_context():
        result = api.get_task('task').get_json()['data']
    assert original['progress'] == 55
    return result


def test_only_finished_material_extraction_counts_even_before_batch_commit(environment, monkeypatch):
    store = environment.graph.store
    for identity, metadata in [('done', {'extraction': {'mode': 'material_per_episode'}}),
                               ('waiting', {}), ('sim', {'simulation_id': 'sim', 'extraction': {'mode': 'material_per_episode'}})]:
        store.put('episode', identity, 'case', {'uuid_': identity, 'processed': False, 'metadata': metadata})
    value = query(monkeypatch)
    assert value['status'] == 'processing' and value['progress'] == 72
    assert value['progress_detail'] == {'source_chunks_inspected': 1, 'source_chunks_total': 2}
    assert '1/2' in value['message']


def test_waiting_and_failed_extraction_does_not_advance_coverage(environment, monkeypatch):
    environment.graph.store.put('episode', 'waiting', 'case', {'metadata': {'extraction_error': 'ValueError'}})
    value = query(monkeypatch)
    assert value['progress'] == 55 and value['message'] == 'waiting'


def test_terminal_status_keeps_saved_result(environment, monkeypatch):
    environment.graph.store.put('episode', 'done', 'case', {'metadata': {'extraction': {'mode': 'material_per_episode'}}})
    value = query(monkeypatch, TaskStatus.COMPLETED)
    assert value['status'] == 'completed' and value['message'] == 'waiting'
