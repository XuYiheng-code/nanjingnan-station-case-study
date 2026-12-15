"""Workspace-owned policy dialogue and explicit real-workflow launch endpoints."""
from __future__ import annotations
import hashlib
import json
import re
import uuid
from pathlib import Path
from flask import Blueprint, request, jsonify
from ..config import Config
from .workspace_access import current_workspace, owns_resource
from ..services.policy_workflow import PolicyWorkflowService, WorkflowConflict, atomic_write, date, file_lock, root, validate_options

bp = Blueprint('policy_workflow', __name__, url_prefix='/api/workbench')


def ok(value):
    return jsonify(success=True, data=value)


def fail(error, code=400):
    return jsonify(success=False, error=str(error)), code


def owned_project(project_id):
    return owns_resource('project_id', project_id, current_workspace())


def owned_workflow(identifier):
    workflow = PolicyWorkflowService().get(identifier)
    return workflow if workflow and workflow.get('workspace_id') == current_workspace() and owned_project(workflow['project_id']) else None


def dialogue_path(project_id):
    return root() / ('dialogue_' + project_id + '.json')


def messages(project_id):
    path = dialogue_path(project_id)
    return json.loads(path.read_text()) if path.exists() else []


def append_message(project_id, value):
    with file_lock('dialogue_' + project_id):
        history = messages(project_id)
        history.append({'id': 'message_' + uuid.uuid4().hex[:12], 'created_at': date(), **value})
        atomic_write(dialogue_path(project_id), history)
        return history


def instruction_from_history(project_id, message):
    prior = messages(project_id)[-8:]
    if not prior:
        return message
    context = '\n'.join(f"{'研究者' if item['role']=='user' else '方案讨论助手'}：{item['content'][:1500]}" for item in prior)
    main = '研究者本次明确启动的方案指引：\n' + message
    supplement = '\n既有方案讨论（模型意见是待验证建议，不是材料事实）：\n'
    return main + supplement + context[-max(0, 6000-len(main)-len(supplement)):]


def legacy_runs(project_id, workflows):
    from .workbench import meta
    from ..services.simulation_manager import SimulationManager
    from ..services.simulation_runner import SimulationRunner
    from ..services.report_agent import ReportManager, ReportStatus
    tracked={workflow.get('simulation_id') for workflow in workflows}
    result=[]
    for identifier in meta(project_id).get('simulation_ids',[]):
        if identifier in tracked or not owns_resource('simulation_id',identifier,current_workspace()):continue
        state=SimulationManager().get_simulation(identifier)
        if not state:continue
        path=Path(Config.OASIS_SIMULATION_DATA_DIR)/identifier/'experiment.json'
        experiment=json.loads(path.read_text()) if path.exists() else {}
        report=ReportManager.get_report_by_simulation(identifier)
        run=SimulationRunner.get_run_state(identifier)
        completed=bool(report and report.status==ReportStatus.COMPLETED)
        status='completed' if completed else run.runner_status.value if run else state.status.value
        result.append({'id':identifier,'legacy':True,'simulation_id':identifier,'project_id':project_id,
                       'instruction':experiment.get('policy_instruction') or experiment.get('intervention') or experiment.get('question') or '已有手动推演',
                       'status':status,'stage':'completed' if completed else 'simulate' if run else 'prepare',
                       'rounds':run.total_rounds if run else None,'actor_count':state.profiles_count,
                       'created_at':state.created_at,'report_id':report.report_id if completed else None})
    return sorted(result,key=lambda entry:entry['created_at'],reverse=True)


@bp.route('/projects/<project_id>/policy-dialogue', methods=['GET', 'POST'])
def policy_dialogue(project_id):
    if not owned_project(project_id):
        return fail('资源不存在', 404)
    service = PolicyWorkflowService()
    if request.method == 'GET':
        try:
            actors = service.runtime.actors(project_id)
        except ValueError:
            actors = []
        workflows=service.list(project_id,current_workspace())
        return ok({'messages': messages(project_id), 'workflows': workflows, 'legacy_runs':legacy_runs(project_id,workflows), 'actors': actors, 'actor_count': len(actors)})
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return fail('请求需要为JSON对象')
    message = data.get('message')
    launch = data.get('launch', False)
    if not isinstance(message, str) or not 1 <= len(message.strip()) <= 4000:
        return fail('请填写1到4000字的消息')
    if not isinstance(launch, bool):
        return fail('launch需要为布尔值')
    try:
        options = validate_options(data)
        if launch:
            # Retry uses the original frozen instruction; later messages must
            # not change the payload associated with the same request key.
            with file_lock('launch_' + project_id):
                existing = next((w for w in service.list(project_id, current_workspace()) if options['request_id'] and w.get('request_id') == options['request_id']), None)
                if existing:
                    if existing.get('launch_message') != message:
                        raise WorkflowConflict('请求编号已用于不同启动消息')
                    workflow = service.create(project_id, current_workspace(), existing['instruction'], data)
                else:
                    instruction = instruction_from_history(project_id, message)
                    workflow = service.create(project_id, current_workspace(), instruction, data)
                    workflow = service.update(workflow['id'], launch_message=message)
                    append_message(project_id, {'role': 'user', 'content': message, 'workflow_id': workflow['id']})
                    append_message(project_id, {'role': 'assistant', 'content': '政策推演已启动。将生成主体画像、执行真实互动、保存模拟图谱并生成报告。', 'workflow_id': workflow['id'], 'kind': 'workflow_acknowledgement'})
            return ok({'messages': messages(project_id), 'workflow': workflow, 'workflow_id': workflow['id']})
        key = options['request_id']
        signature = hashlib.sha256(message.encode()).hexdigest()
        # Serialize each dialogue request. A crash after a paid call leaves a
        # pending record: a retry shows interruption instead of repeating it.
        with file_lock('discussion_' + project_id):
            previous = next((m for m in messages(project_id) if key and m.get('request_id') == key), None)
            if previous:
                if previous.get('signature') != signature:
                    raise WorkflowConflict('请求编号已用于不同消息')
                if previous.get('status') != 'completed':
                    raise WorkflowConflict('这条讨论请求未完整保存；未自动重复模型调用。请使用新消息编号明确重试')
                return ok({'messages': messages(project_id)})
            request_message = {'role': 'user', 'content': message, 'request_id': key, 'signature': signature, 'status': 'pending'}
            history = append_message(project_id, request_message)
            user_id = history[-1]['id']
            from .workbench import answer_from_sources, read, library, meta
            entry = meta(project_id)
            knowledge = [item for item in library(current_workspace()) if item['id'] in entry.get('library_ids', [])]
            prompt = '请协助整理条件性政策推演方案，说明拟改变的条件、主体回应与信息缺口。尚未启动模拟，不得声称已观察到互动或产生结果。讨论上下文：\n' + '\n'.join(x['content'][:1500] for x in history[-8:])
            answer = answer_from_sources(prompt, entry.get('chunks', []), knowledge)
            append_message(project_id, {'role': 'assistant', 'content': answer['response'], 'sources': answer.get('citations', []), 'model': answer.get('model'), 'kind': 'policy_plan'})
            with file_lock('dialogue_' + project_id):
                history = messages(project_id)
                for item in history:
                    if item['id'] == user_id:item['status'] = 'completed'
                atomic_write(dialogue_path(project_id), history)
            return ok({'messages': history})
    except WorkflowConflict as error:
        return fail(error, 409)
    except ValueError as error:
        return fail(error)
    except Exception:
        return fail('方案讨论未完整完成；请保留消息记录并核对任务状态', 502)


@bp.route('/projects/<project_id>/policy-workflows', methods=['GET', 'POST'])
def project_workflows(project_id):
    if not owned_project(project_id):
        return fail('资源不存在', 404)
    service = PolicyWorkflowService()
    if request.method == 'GET':
        return ok({'workflows': service.list(project_id, current_workspace())})
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return fail('请求需要为JSON对象')
    try:
        workflow = service.create(project_id, current_workspace(), data.get('instruction'), data)
        return ok({'workflow': workflow, 'workflow_id': workflow['id']})
    except WorkflowConflict as error:
        return fail(error, 409)
    except ValueError as error:
        return fail(error)


@bp.route('/policy-workflows/<workflow_id>', methods=['GET'])
def get_workflow(workflow_id):
    try:
        workflow = owned_workflow(workflow_id)
    except ValueError:
        workflow = None
    return ok(workflow) if workflow else fail('资源不存在', 404)


@bp.route('/policy-workflows/<workflow_id>/<operation>', methods=['POST'])
def change_workflow(workflow_id, operation):
    if operation not in {'cancel', 'resume'}:
        return fail('接口不存在', 404)
    try:
        if not owned_workflow(workflow_id):
            return fail('资源不存在', 404)
        service = PolicyWorkflowService()
        if operation == 'cancel':
            return ok(service.cancel(workflow_id))
        data = request.get_json(silent=True) or {}
        return ok(service.resume(workflow_id, data.get('retry_paid_stage', False)))
    except WorkflowConflict as error:
        return fail(error, 409)
    except ValueError as error:
        return fail(error)


def register(app):
    app.register_blueprint(bp)
    PolicyWorkflowService().reconcile()
