"""Browser-scoped anonymous research spaces; published snapshots stay public.

Enable with WORKBENCH_OPEN_ACCESS=true. Legacy password deployments retain
their existing access guard. Ownership comes from server-side project metadata,
never from an ID supplied by a visitor.
"""
from __future__ import annotations

import hmac
import json
import os
import re
import uuid
from pathlib import Path

from flask import jsonify, request, session

from ..config import Config


PATTERNS = {
    'workspace_id': r'ws_[a-f0-9]{32}',
    'project_id': r'proj_[a-f0-9]{12}',
    'simulation_id': r'sim_[a-f0-9]{12}',
    'report_id': r'report_[a-f0-9]{12}',
    'task_id': r'(?:job_[a-f0-9]{12}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})',
    'graph_id': r'(?:policy_[a-f0-9]{16}|rungraph_[a-f0-9]{12})',
    'item_id': r'K_[a-f0-9]{12}',
    'workflow_id': r'workflow_[a-f0-9]{12}',
}


def current_workspace() -> str:
    """Return a signed-cookie workspace ID, creating a fresh browser space."""
    # Keep the same anonymous workspace after the browser closes. Flask's
    # default permanent lifetime is 31 days and remains app-configurable.
    session.permanent = True
    value = session.get('workspace_id')
    if not isinstance(value, str) or not re.fullmatch(PATTERNS['workspace_id'], value):
        value = 'ws_' + uuid.uuid4().hex
        session['workspace_id'] = value
    session.setdefault('csrf', uuid.uuid4().hex)
    return value


def _metadata(project_id):
    if not _valid('project_id', project_id):
        return {}
    path = Path(Config.UPLOAD_FOLDER) / 'workbench' / 'projects' / (project_id + '.json')
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}


def _valid(kind, value):
    return isinstance(value, str) and re.fullmatch(PATTERNS[kind], value) is not None


def _owned_projects(workspace_id):
    root = Path(Config.UPLOAD_FOLDER) / 'workbench' / 'projects'
    for path in root.glob('proj_*.json'):
        entry = _metadata(path.stem)
        if entry.get('workspace_id') == workspace_id:
            yield path.stem, entry


def owns_resource(kind, value, workspace_id=None) -> bool:
    """Resolve projects, runs, reports and tasks to a workspace-owned project."""
    if not _valid(kind, value):
        return False
    workspace_id = workspace_id or current_workspace()
    if kind == 'project_id':
        return _metadata(value).get('workspace_id') == workspace_id
    if kind == 'workflow_id':
        path=Path(Config.UPLOAD_FOLDER)/'workbench'/'policy_workflows'/(value+'.json')
        try:workflow=json.loads(path.read_text())
        except (OSError,ValueError):return False
        return (workflow.get('workspace_id')==workspace_id
                and owns_resource('project_id',workflow.get('project_id'),workspace_id))
    if kind == 'item_id':
        path = Path(Config.UPLOAD_FOLDER) / 'workbench' / 'library.json'
        try:
            entries = json.loads(path.read_text())
        except (OSError, ValueError):
            return False
        return any(item.get('id') == value and item.get('workspace_id') == workspace_id for item in entries)
    if kind == 'simulation_id':
        from ..services.simulation_manager import SimulationManager
        state = SimulationManager().get_simulation(value)
        return bool(state and owns_resource('project_id', state.project_id, workspace_id)
                    and value in _metadata(state.project_id).get('simulation_ids', []))
    if kind == 'report_id':
        from ..services.report_agent import ReportManager
        report = ReportManager.get_report(value)
        return bool(report and owns_resource('simulation_id', report.simulation_id, workspace_id))
    if kind == 'graph_id':
        from ..models.project import ProjectManager
        from ..services.simulation_manager import SimulationManager
        for project_id, entry in _owned_projects(workspace_id):
            project = ProjectManager.get_project(project_id)
            if project and project.graph_id == value:
                return True
            for simulation_id in entry.get('simulation_ids', []):
                if not _valid('simulation_id', simulation_id):
                    continue
                state = SimulationManager().get_simulation(simulation_id)
                if state and state.project_id == project_id and state.graph_id == value:
                    return True
        return False
    if kind == 'task_id':
        if value.startswith('job_'):
            path = Path(Config.UPLOAD_FOLDER) / 'workbench' / 'tasks' / (value + '.json')
            try:
                task = json.loads(path.read_text())
            except (OSError, ValueError):
                return False
            if task.get('kind') == 'knowledge':
                return (task.get('workspace_id') == workspace_id
                        and isinstance(task.get('project_id'), str)
                        and re.fullmatch(r'knowledge_[a-f0-9]{12}', task['project_id']) is not None)
            if task.get('workspace_id') is not None and task['workspace_id'] != workspace_id:
                return False
            return owns_resource('project_id', task.get('project_id'), workspace_id)
        from ..models.task import TaskManager
        task = TaskManager().get_task(value)
        if not task:
            return False
        metadata = task.metadata or {}
        # A report task allocates its report ID before the report file exists.
        # Its server-assigned simulation/graph are sufficient ownership anchors.
        resources = [(key, metadata[key]) for key in ('project_id', 'simulation_id', 'graph_id') if key in metadata]
        if not resources and 'report_id' in metadata:
            resources = [('report_id', metadata['report_id'])]
        if resources:
            return all(owns_resource(key, identifier, workspace_id) for key, identifier in resources)
        # Upstream graph builds have no task metadata, but journal the task on
        # their project before returning the task ID to the browser.
        from ..models.project import ProjectManager
        return any((project := ProjectManager.get_project(project_id))
                   and project.graph_build_task_id == value
                   for project_id, _ in _owned_projects(workspace_id))
    return False


def _allowed_request():
    """Only expose UI paths; upstream global lists and creation bypasses close."""
    path, method = request.path, request.method
    if path.startswith('/api/workbench/'):
        patterns = [
            (r'/api/workbench/(?:projects|library)', ('GET', 'POST')),
            (r'/api/workbench/(?:library/import|knowledge/import)', ('POST',)),
            (r'/api/workbench/library/maps', ('GET',)),
            (r'/api/workbench/library/[^/]+/review', ('PUT',)),
            (r'/api/workbench/library/ask', ('POST',)),
            (r'/api/workbench/projects/[^/]+', ('GET',)),
            (r'/api/workbench/projects/[^/]+/(?:analysis|ontology|publish|review|chat)', ('POST', 'PUT')),
            (r'/api/workbench/projects/[^/]+/export', ('GET',)),
            (r'/api/workbench/projects/[^/]+/knowledge', ('GET','PUT')),
            (r'/api/workbench/tasks/[^/]+', ('GET',)),
            (r'/api/workbench/simulations', ('POST',)),
            (r'/api/workbench/simulations/[^/]+/experiment', ('GET',)),
            (r'/api/workbench/simulations/[^/]+/config', ('PUT',)),
            (r'/api/workbench/public/proj_[a-f0-9]{12}/fork', ('POST',)),
            (r'/api/workbench/projects/[^/]+/(?:policy-dialogue|policy-workflows)', ('GET','POST')),
            (r'/api/workbench/policy-workflows/[^/]+', ('GET',)),
            (r'/api/workbench/policy-workflows/[^/]+/(?:cancel|resume)', ('POST',)),
            (r'/api/workbench/simulations/[^/]+/report-chat', ('GET','POST')),
        ]
    elif path.startswith('/api/graph/'):
        patterns = [(r'/api/graph/build', ('POST',)),
                    (r'/api/graph/(?:data|task)/[^/]+', ('GET',))]
    elif path.startswith('/api/simulation/'):
        patterns = [(r'/api/simulation/(?:prepare|prepare/status|start|stop|interview|interview/history|env-status|close-env)', ('POST',)),
                    (r'/api/simulation/sim_[a-f0-9]{12}(?:/(?:profiles|profiles/realtime|config|config/realtime|config/download|run-status|run-status/detail|actions|timeline|agent-stats|posts|comments))?', ('GET',)),
                    (r'/api/simulation/entities/[^/]+(?:/[^/]+|/by-type/[^/]+)?', ('GET',))]
    elif path.startswith('/api/report/'):
        patterns = [(r'/api/report/(?:generate|generate/status|chat)', ('POST',)),
                    (r'/api/report/(?:by-simulation|check)/[^/]+', ('GET',)),
                    (r'/api/report/report_[a-f0-9]{12}(?:/(?:download|progress|sections|section/[0-9]+|agent-log|console-log))?', ('GET',))]
    else:
        return False
    return any(method in methods and re.fullmatch(pattern, path) for pattern, methods in patterns)


def register_access_hooks(app):
    """Call after registering all API blueprints and the workbench guard."""
    if app.extensions.get('workspace_access'):
        return
    app.extensions['workspace_access'] = True

    @app.before_request
    def workspace_guard():
        if os.environ.get('WORKBENCH_OPEN_ACCESS') != 'true':
            return None
        workspace_id = current_workspace()
        path = request.path
        if not path.startswith('/api/'):
            return None
        if path in ('/api/workbench/status', '/api/workbench/public', '/api/workbench/source') and request.method in ('GET', 'HEAD'):
            return None
        if path == '/api/workbench/session' and request.method in ('GET', 'POST', 'DELETE'):
            return None
        if not _allowed_request():
            return jsonify(success=False, error='接口不可用'), 404
        if request.method not in ('GET', 'HEAD', 'OPTIONS'):
            if not hmac.compare_digest(request.headers.get('X-Workspace-CSRF', ''), session.get('csrf', 'missing')):
                return jsonify(success=False, error='请求校验失败，请刷新工作台后重试'), 403
        provided = dict(request.args)
        data = request.get_json(silent=True)
        if isinstance(data, dict):
            provided.update({key: value for key, value in data.items() if key in PATTERNS})
        provided.update(request.view_args or {})
        # Fake apps/tests may omit view_args; real Flask routes supply them.
        for key, value in provided.items():
            if key=='project_id' and re.fullmatch(r'/api/workbench/public/proj_[a-f0-9]{12}/fork',path):
                # The fork handler accepts only a currently published snapshot;
                # no permission is granted to read the private source project.
                continue
            if key in PATTERNS and key != 'workspace_id' and not owns_resource(key, value, workspace_id):
                return jsonify(success=False, error='资源不存在'), 404
        # The inherited entity-detail handler fetches a node globally by UUID;
        # an owned graph ID alone does not prove that node belongs to the graph.
        if 'entity_uuid' in provided:
            from ..services.graph_builder import GraphBuilderService
            identifier = provided['entity_uuid']
            if not isinstance(identifier, str) or not re.fullmatch(r'(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})', identifier):
                return jsonify(success=False, error='资源不存在'), 404
            nodes = GraphBuilderService().get_graph_data(provided['graph_id']).get('nodes', [])
            if not any(node.get('uuid') == identifier for node in nodes):
                return jsonify(success=False, error='资源不存在'), 404
        if path == '/api/simulation/start':
            rounds = provided.get('max_rounds', (data or {}).get('max_rounds'))
            if not isinstance(rounds, int) or isinstance(rounds, bool) or not 1 <= rounds <= 40:
                return jsonify(success=False, error='推演轮次需要为1到40之间的整数'), 400
        return None
