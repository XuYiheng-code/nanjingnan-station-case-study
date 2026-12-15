"""Anonymous spaces must not expose another browser's research artifacts."""
import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from flask import Flask, jsonify, session

from app.config import Config
from app.api.workspace_access import current_workspace, owns_resource, register_access_hooks


@pytest.fixture
def spaces(monkeypatch):
    monkeypatch.setenv('WORKBENCH_OPEN_ACCESS', 'true')
    app = Flask(__name__)
    app.secret_key = 'isolated-unit-test-only'
    app.config['TESTING'] = True
    @app.route('/api/workbench/session')
    def anonymous_session():
        return jsonify(workspace_id=current_workspace(), csrf_token=session['csrf'])
    @app.route('/api/workbench/projects/<project_id>', methods=['GET', 'POST'])
    def project(project_id):
        return jsonify(project_id=project_id)
    @app.route('/api/workbench/projects/<project_id>/chat', methods=['POST'])
    def project_chat(project_id):
        return jsonify(project_id=project_id)
    @app.route('/api/workbench/library/maps')
    def knowledge_maps():
        return jsonify(success=True)
    @app.route('/api/workbench/library/ask', methods=['POST'])
    def knowledge_ask():
        return jsonify(success=True)
    @app.route('/api/workbench/library/<item_id>/review', methods=['PUT'])
    def knowledge_review(item_id):
        return jsonify(item_id=item_id)
    @app.route('/api/workbench/tasks/<task_id>')
    def workspace_task(task_id):
        return jsonify(task_id=task_id)
    @app.route('/api/graph/data/<graph_id>')
    def graph(graph_id):
        return jsonify(graph_id=graph_id)
    @app.route('/api/simulation/entities/<graph_id>/<entity_uuid>')
    def entity(graph_id, entity_uuid):
        return jsonify(entity_uuid=entity_uuid)
    @app.route('/api/graph/task/<task_id>')
    def task(task_id):
        return jsonify(task_id=task_id)
    @app.route('/api/report/generate/status', methods=['POST'])
    def report_status():
        return jsonify(success=True)
    @app.route('/api/simulation/start', methods=['POST'])
    def start():
        return jsonify(success=True)
    @app.route('/api/workbench/projects', methods=['POST'])
    def upload():
        return jsonify(success=True)
    @app.route('/api/graph/ontology/generate', methods=['POST'])
    def legacy_create():
        return jsonify(success=True)
    @app.route('/api/simulation/list')
    def global_list():
        return jsonify(success=True)
    register_access_hooks(app)
    a, b = app.test_client(), app.test_client()
    sa, sb = a.get('/api/workbench/session').json, b.get('/api/workbench/session').json
    from app.models.project import ProjectManager
    p = ProjectManager.create_project('合成项目')
    p.graph_id = 'policy_' + '1' * 16
    ProjectManager.save_project(p)
    folder = Path(Config.UPLOAD_FOLDER) / 'workbench' / 'projects'
    folder.mkdir(parents=True)
    (folder / (p.project_id + '.json')).write_text(json.dumps({'workspace_id':sa['workspace_id'], 'simulation_ids':[]}))
    return a, b, sa, sb, p


def test_anonymous_cookie_is_stable_and_separate(spaces):
    a, b, sa, sb, _ = spaces
    assert sa['workspace_id'] != sb['workspace_id']
    assert a.get('/api/workbench/session').json == sa


def test_anonymous_workspace_cookie_survives_browser_restart(spaces):
    a, _, _, _, _ = spaces
    fresh = a.application.test_client()
    response = fresh.get('/api/workbench/session')
    initial = response.json
    cookie = response.headers['Set-Cookie']
    assert 'Expires=' in cookie
    assert 'HttpOnly' in cookie
    with fresh.session_transaction() as stored:
        assert stored.permanent is True
        assert stored['workspace_id'] == initial['workspace_id']
        assert stored['csrf'] == initial['csrf_token']
    # A new browser process which keeps its cookie jar can recover the same
    # workspace and CSRF token, without entering an access password.
    restored = a.application.test_client()
    restored.set_cookie('session', fresh.get_cookie('session').value)
    assert restored.get('/api/workbench/session').json == initial


def test_cross_browser_project_graph_and_mixed_payload_rejected(spaces):
    a, b, sa, sb, p = spaces
    url = '/api/workbench/projects/' + p.project_id
    assert a.get(url).status_code == 200
    assert b.get(url).status_code == 404
    assert a.get('/api/graph/data/' + p.graph_id).status_code == 200
    assert b.get('/api/graph/data/' + p.graph_id).status_code == 404
    assert b.post('/api/report/generate/status', json={'project_id':p.project_id}, headers={'X-Workspace-CSRF':sb['csrf_token']}).status_code == 404


def test_csrf_required_for_anonymous_upload_and_global_bypasses_closed(spaces):
    a, _, sa, _, _ = spaces
    assert a.post('/api/workbench/projects').status_code == 403
    assert a.post('/api/workbench/projects', headers={'X-Workspace-CSRF':sa['csrf_token']}).status_code == 200
    assert a.post('/api/graph/ontology/generate', headers={'X-Workspace-CSRF':sa['csrf_token']}).status_code == 404
    assert a.get('/api/simulation/list').status_code == 404


def test_graph_task_and_running_report_task_use_server_ownership(spaces, monkeypatch):
    a, b, sa, sb, p = spaces
    from app.models.task import TaskManager
    from app.models.project import ProjectManager
    task_id = TaskManager().create_task('graph-build')
    p.graph_build_task_id = task_id
    ProjectManager.save_project(p)
    assert a.get('/api/graph/task/' + task_id).status_code == 200
    assert b.get('/api/graph/task/' + task_id).status_code == 404
    simulation_id = 'sim_' + '2' * 12
    entry = Path(Config.UPLOAD_FOLDER) / 'workbench' / 'projects' / (p.project_id + '.json')
    entry.write_text(json.dumps({'workspace_id':sa['workspace_id'], 'simulation_ids':[simulation_id]}))
    from app.services.simulation_manager import SimulationManager
    monkeypatch.setattr(SimulationManager, 'get_simulation', lambda self, id: SimpleNamespace(project_id=p.project_id, graph_id='rungraph_'+'3'*12) if id == simulation_id else None)
    report_task = TaskManager().create_task('report_generate', {'simulation_id':simulation_id,'report_id':'report_'+'4'*12,'graph_id':'rungraph_'+'3'*12})
    payload = {'task_id':report_task}
    assert a.post('/api/report/generate/status', json=payload, headers={'X-Workspace-CSRF':sa['csrf_token']}).status_code == 200
    assert b.post('/api/report/generate/status', json=payload, headers={'X-Workspace-CSRF':sb['csrf_token']}).status_code == 404


def test_no_owner_assignment_by_request_and_missing_round_limit_rejected(spaces):
    a, b, sa, sb, p = spaces
    assert b.get('/api/workbench/projects/'+p.project_id, query_string={'workspace_id':sa['workspace_id']}).status_code == 404
    assert a.post('/api/simulation/start', json={}, headers={'X-Workspace-CSRF':sa['csrf_token']}).status_code == 400
    assert not owns_resource('project_id', '../outside', sa['workspace_id'])


def test_foreign_node_cannot_be_read_through_owned_graph(spaces, monkeypatch):
    a, _, _, _, p = spaces
    from app.services.graph_builder import GraphBuilderService
    monkeypatch.setattr(GraphBuilderService, 'get_graph_data', lambda self, graph_id: {'nodes':[{'uuid':'5'*32}]})
    assert a.get('/api/simulation/entities/'+p.graph_id+'/'+('5'*32)).status_code == 200
    assert a.get('/api/simulation/entities/'+p.graph_id+'/'+('6'*32)).status_code == 404


def test_new_knowledge_and_case_chat_routes_still_require_csrf_and_ownership(spaces):
    a, b, sa, sb, p = spaces
    root = Path(Config.UPLOAD_FOLDER) / 'workbench'
    item_id = 'K_' + '7' * 12
    (root / 'library.json').write_text(json.dumps([{'id':item_id,'workspace_id':sa['workspace_id']}]))
    assert a.get('/api/workbench/library/maps').status_code == 200
    assert a.post('/api/workbench/library/ask').status_code == 403
    assert a.post('/api/workbench/library/ask', json={'message':'合成问题'}, headers={'X-Workspace-CSRF':sa['csrf_token']}).status_code == 200
    review = '/api/workbench/library/' + item_id + '/review'
    assert a.put(review, json={}, headers={'X-Workspace-CSRF':sa['csrf_token']}).status_code == 200
    assert b.put(review, json={}, headers={'X-Workspace-CSRF':sb['csrf_token']}).status_code == 404
    chat = '/api/workbench/projects/' + p.project_id + '/chat'
    assert a.post(chat, json={'message':'合成问题'}, headers={'X-Workspace-CSRF':sa['csrf_token']}).status_code == 200
    assert b.post(chat, json={'message':'合成问题'}, headers={'X-Workspace-CSRF':sb['csrf_token']}).status_code == 404


def test_knowledge_jobs_use_workspace_and_other_jobs_also_need_project_owner(spaces):
    a, b, sa, sb, p = spaces
    root = Path(Config.UPLOAD_FOLDER) / 'workbench' / 'tasks'
    root.mkdir(parents=True)
    knowledge_id = 'job_' + '8' * 12
    normal_id = 'job_' + '9' * 12
    (root / (knowledge_id+'.json')).write_text(json.dumps({'kind':'knowledge','project_id':'knowledge_'+'a'*12,'workspace_id':sa['workspace_id']}))
    assert a.get('/api/workbench/tasks/'+knowledge_id).status_code == 200
    assert b.get('/api/workbench/tasks/'+knowledge_id).status_code == 404
    (root / (normal_id+'.json')).write_text(json.dumps({'kind':'analysis','project_id':p.project_id,'workspace_id':sa['workspace_id']}))
    assert a.get('/api/workbench/tasks/'+normal_id).status_code == 200
    # A forged/mismatched job owner cannot grant access to somebody else's project.
    (root / (normal_id+'.json')).write_text(json.dumps({'kind':'analysis','project_id':p.project_id,'workspace_id':sb['workspace_id']}))
    assert b.get('/api/workbench/tasks/'+normal_id).status_code == 404
    assert a.get('/api/workbench/tasks/'+normal_id).status_code == 404
