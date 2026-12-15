"""Durable orchestration of real profile, interaction, graph and report services.

JSON checkpoints and OS file leases make retries explicit. A process restart
never automatically repeats a partially billed stage or a simulation run.
"""
from __future__ import annotations

import csv
import fcntl
import hashlib
import json
import math
import os
import re
import threading
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from ..config import Config
from ..models.project import ProjectManager, ProjectStatus
from ..utils.locale import set_locale
from ..utils.logger import get_logger
from ..utils.zep_lifecycle import graph_lifecycle_lock, register_graph_reader, unregister_graph_reader
from .simulation_manager import SimulationManager
from .simulation_runner import SimulationRunner, RunnerStatus
from .report_agent import ReportAgent, ReportManager, ReportStatus
from .zep_entity_reader import ZepEntityReader
from .zep_graph_memory_updater import ZepGraphMemoryManager, ZepGraphMemoryUpdater, AgentActivity

logger = get_logger('policy.workflow')
ACTIVE = {'queued', 'running', 'cancelling'}
TERMINAL = {'completed', 'failed', 'cancelled', 'interrupted'}
ID_PATTERN = r'workflow_[a-f0-9]{12}'
STAGE_LABELS = {'queued': '等待启动', 'prepare': '生成主体与实验配置', 'simulate': '主体互动',
                'save': '保存模拟图谱', 'report': '生成分析报告', 'completed': '报告已完成'}


class WorkflowConflict(ValueError):
    pass


class WorkflowCancelled(Exception):
    pass


def date():
    return datetime.now(timezone.utc).isoformat()


def root():
    path = Path(Config.UPLOAD_FOLDER) / 'workbench' / 'policy_workflows'
    path.mkdir(parents=True, exist_ok=True)
    return path


@contextmanager
def file_lock(name, blocking=True):
    path = root() / ('_' + name + '.lock')
    with path.open('a') as handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | (0 if blocking else fcntl.LOCK_NB))
        except BlockingIOError:
            yield None
            return
        try:
            yield handle
        finally:
            fcntl.flock(handle, fcntl.LOCK_UN)


def atomic_write(path, value):
    temporary = path.with_name(path.name + '.' + uuid.uuid4().hex + '.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2))
    temporary.replace(path)


def validate_options(data):
    rounds = data.get('rounds', 2)
    if not isinstance(rounds, int) or isinstance(rounds, bool) or not 1 <= rounds <= 40:
        raise ValueError('推演轮次需要为1到40之间的整数')
    count = data.get('actor_count')
    if count is not None and (not isinstance(count, int) or isinstance(count, bool) or count < 2):
        raise ValueError('参与主体数量需要为不少于2的整数；不填写时使用全部行动角色')
    types = data.get('entity_types')
    if types is not None and (not isinstance(types, list) or not types or not all(isinstance(x, str) and 0 < len(x) < 100 for x in types)):
        raise ValueError('主体类型需要为非空类型名称数组')
    ensure = data.get('ensure_all_actors', False)
    if not isinstance(ensure, bool):
        raise ValueError('ensure_all_actors需要为布尔值')
    key = data.get('request_id')
    if key is not None and (not isinstance(key, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', key)):
        raise ValueError('请求编号需要为1到100位字母、数字、下划线或连字符')
    return {'rounds': rounds, 'actor_count': count, 'entity_types': sorted(set(types)) if types else None,
            'ensure_all_actors': ensure, 'request_id': key}


class PolicyRuntime:
    """Small boundary around existing real services, injectable only in tests."""
    def actors(self, project_id, entity_types=None):
        project = ProjectManager.get_project(project_id)
        if not project or not project.graph_id or project.status != ProjectStatus.GRAPH_COMPLETED:
            raise ValueError('请先完整构建材料图谱，再启动政策推演')
        selected = ZepEntityReader().filter_defined_entities(project.graph_id, defined_entity_types=entity_types,
                                                            ontology=project.ontology, enrich_with_edges=False)
        return [{'uuid': e.uuid, 'name': e.name, 'type': e.get_entity_type()} for e in sorted(selected.entities, key=lambda e: (e.name, e.uuid))]

    def allocate(self, workflow):
        from ..api.workbench import create_policy_simulation
        return create_policy_simulation(workflow['project_id'], workflow['instruction'], workflow['workspace_id'],
                                        workflow['id'], selection={key: workflow[key] for key in ('entity_types', 'actor_count', 'ensure_all_actors', 'rounds')})

    def requirement(self, workflow):
        project = ProjectManager.get_project(workflow['project_id'])
        if not project or project.status != ProjectStatus.GRAPH_COMPLETED:
            raise ValueError('材料图谱已改变或尚未完整构建')
        simdir = Path(Config.OASIS_SIMULATION_DATA_DIR) / workflow['simulation_id']
        experiment = json.loads((simdir / 'experiment.json').read_text())
        return ((project.simulation_requirement or '') + '\n本次研究者提出的条件性政策方案（不是已发生的事实）：\n'
                + workflow['instruction'] + '\n冻结实验与理论参考（理论不是材料事实）：\n' + json.dumps(experiment, ensure_ascii=False))

    def prepared(self, workflow):
        state = SimulationManager().get_simulation(workflow['simulation_id'])
        path = Path(Config.OASIS_SIMULATION_DATA_DIR) / workflow['simulation_id']
        return bool(state and state.profiles_generated and state.config_generated
                    and all((path / filename).is_file() for filename in ('reddit_profiles.json', 'twitter_profiles.csv', 'simulation_config.json')))

    def prepare(self, workflow, progress):
        return SimulationManager().prepare_simulation(
            simulation_id=workflow['simulation_id'], simulation_requirement=self.requirement(workflow),
            document_text=ProjectManager.get_extracted_text(workflow['project_id']) or '',
            defined_entity_types=workflow['entity_types'], max_agents=workflow['actor_count'],
            use_llm_for_profiles=True, parallel_profile_count=2, progress_callback=progress,
            allow_legacy_profile_recovery=bool(workflow.get('retry_paid_stage')))

    def configure(self, workflow):
        """Inject the actual policy instruction in both runtime profile formats."""
        simdir = Path(Config.OASIS_SIMULATION_DATA_DIR) / workflow['simulation_id']
        block = '\n【本次政策预演指引；研究者提出的条件，非已发生事实】\n' + workflow['instruction'] + '\n先阅读其它主体真实可见的观点，再实名回应和协商；反馈轮通过评论或引用帖子回应具体他者。权限、经历和现实数据仅依据材料，不把设定当史实；不能编造未见发言或已达成共识。'
        marker = '\n【本次政策预演指引；'
        profiles = json.loads((simdir / 'reddit_profiles.json').read_text())
        for profile in profiles:
            profile['persona'] = str(profile.get('persona') or '').split(marker)[0] + block
        atomic_write(simdir / 'reddit_profiles.json', profiles)
        with (simdir / 'twitter_profiles.csv').open(newline='') as handle:
            reader = csv.DictReader(handle); fieldnames = reader.fieldnames; rows = list(reader)
        for row in rows:
            row['user_char'] = row.get('user_char', '').split(marker)[0] + block
        csvpath = simdir / ('profiles-' + uuid.uuid4().hex + '.tmp')
        with csvpath.open('w', newline='') as handle:
            writer = csv.DictWriter(handle, fieldnames=fieldnames); writer.writeheader(); writer.writerows(rows)
        csvpath.replace(simdir / 'twitter_profiles.csv')
        config = json.loads((simdir / 'simulation_config.json').read_text())
        agents = config.get('agent_configs', [])
        if len(agents) < 2 or len(profiles) != len(agents) or len(rows) != len(agents):
            raise ValueError('需至少两名行动主体，且画像与运行配置数量一致')
        config['simulation_requirement'] = self.requirement(workflow)
        config['policy_instruction'] = workflow['instruction']
        config['policy_workflow_id'] = workflow['id']
        config['policy_interaction_protocol'] = 'expression_then_feedback'
        config['recommendation_strategy'] = 'random'
        event = config.setdefault('event_config', {})
        event['narrative_direction'] = '条件性政策预演：' + workflow['instruction']
        # One transparent initial condition for the group; initial posts are settings,
        # not observations or model-generated interaction actions.
        event['initial_posts'] = [{'poster_agent_id': agents[0]['agent_id'], 'content': '【研究者实验设定，非历史事实；首名主体代贴讨论条件，不代表其立场】' + workflow['instruction']}]
        timing = config.setdefault('time_config', {})
        minutes = timing.get('minutes_per_round', 60)
        if not isinstance(minutes, (int, float)) or isinstance(minutes, bool) or minutes <= 0:
            raise ValueError('每轮模拟时长参数无效')
        timing['total_simulation_hours'] = math.ceil(max(timing.get('total_simulation_hours', 0), workflow['rounds'] * minutes / 60))
        if workflow['ensure_all_actors']:
            timing.update(start_hour=9, agents_per_hour_min=len(agents), agents_per_hour_max=len(agents),
                          peak_activity_multiplier=1, off_peak_activity_multiplier=1)
            for agent in agents:
                agent.update(activity_level=1, active_hours=list(range(24)))
        for agent in agents:
            agent['policy_instruction'] = workflow['instruction']
        atomic_write(simdir / 'simulation_config.json', config)
        manifest = json.loads((simdir / 'experiment.json').read_text())
        manifest.update(policy_instruction=workflow['instruction'], policy_workflow_id=workflow['id'],
                        actual_actor_count=len(agents), rounds=workflow['rounds'], recommendation_strategy='random',
                        ensure_all_actors=workflow['ensure_all_actors'],
                        policy_interaction_protocol='首轮自由表达，后续轮次用真实评论/引用回应；无可见他者内容时可不行动。反馈是研究者实验协议，不是自然现实传播。',
                        instruction_injected_into=['simulation_requirement', 'reddit.persona', 'twitter.user_char', 'event_config.initial_posts'],
                        activation_note='全主体每轮激活是研究者实验参数，不是现实行为频率' if workflow['ensure_all_actors'] else '模型生成活动配置；未强制每轮全部主体活跃')
        atomic_write(simdir / 'experiment.json', manifest)
        return len(agents)

    def start(self, workflow):
        state = SimulationManager().get_simulation(workflow['simulation_id'])
        return SimulationRunner.start_simulation(state.simulation_id, platform='parallel', max_rounds=workflow['rounds'],
                                                  enable_graph_memory_update=True, graph_id=state.graph_id)

    def run_state(self, workflow):
        # Another WSGI worker may own the runner and update this checkpoint.
        # Its in-memory cache in this worker can otherwise remain stale forever.
        path = Path(SimulationRunner.RUN_STATE_DIR) / workflow['simulation_id'] / 'run_state.json'
        try:
            persisted = json.loads(path.read_text())
            if (isinstance(persisted, dict) and persisted.get('simulation_id') == workflow['simulation_id']
                    and persisted.get('runner_status') in {status.value for status in RunnerStatus}):
                return persisted
        except (OSError, ValueError):
            pass
        state = SimulationRunner.get_run_state(workflow['simulation_id'])
        return state.to_dict() if state else None

    def graph_pending(self, workflow):
        if ZepGraphMemoryManager.get_updater(workflow['simulation_id']) is not None:
            return True
        if Config.GRAPH_BACKEND != 'local':
            return False
        checkpoint = self.memory_checkpoint(workflow)
        return bool(checkpoint['pending_episodes'] or checkpoint['pending_batches'] or checkpoint['missing_actions'])

    def memory_checkpoint(self, workflow):
        """Read durable simulation-only extraction and original-action coverage."""
        from .local_graph import LocalGraphClient
        state = SimulationManager().get_simulation(workflow['simulation_id'])
        if not state:
            raise ValueError('模拟记录不存在，不能确认图谱保存完整')
        client = LocalGraphClient(); store = client.graph.store
        episodes = [e for e in store.all('episode', state.graph_id)
                    if e.get('metadata', {}).get('simulation_id') == workflow['simulation_id']
                    and e.get('metadata', {}).get('source') == 'policy_simulation']
        ids = {e['uuid_'] for e in episodes}
        batches = []
        items = store.all('item', state.graph_id)
        for batch in store.all('batch', state.graph_id):
            refs = {i['episode_uuid'] for i in items if i['batch_id'] == batch['batch_id']}
            if batch.get('metadata', {}).get('simulation_id') != workflow['simulation_id'] and not refs.intersection(ids):
                continue
            if refs - ids:
                raise ValueError('模拟恢复批次混有其它来源，不能跨来源重试')
            if batch['status'] != 'succeeded':batches.append(batch)
        actions = [a for a in SimulationRunner.get_all_actions(workflow['simulation_id']) if a.action_type != 'DO_NOTHING']
        # Every original activity begins with this exact header. It survives the
        # upstream 9500-character text limit and cannot be inferred from counts.
        markers = {line for e in episodes for line in e.get('data', '').splitlines()}
        missing = [a for a in actions if not any(line.startswith(
            f'[{a.timestamp}] [{a.platform} round {a.round_num}] {a.agent_name}: ') for line in markers)]
        return {'graph_id': state.graph_id, 'episodes': episodes,
                'pending_episodes': [e for e in episodes if not e.get('processed')],
                'pending_batches': batches, 'missing_actions': missing, 'expected_actions': len(actions)}

    def memory_progress(self, workflow):
        """Expose durable coverage without treating stored text as extracted knowledge."""
        if Config.GRAPH_BACKEND != 'local':
            return None
        checkpoint = self.memory_checkpoint(workflow)
        expected = checkpoint['expected_actions']
        episodes = checkpoint['episodes']
        pending = len(checkpoint['pending_episodes'])
        return {'substage': 'extracting_memory',
                'saved_actions': max(0, expected - len(checkpoint['missing_actions'])),
                'expected_actions': expected,
                'processed_episodes': len(episodes) - pending,
                'total_episodes': len(episodes),
                'pending_episodes': pending,
                'pending_batches': len(checkpoint['pending_batches'])}

    def can_recover_memory(self, workflow):
        if Config.GRAPH_BACKEND != 'local' or ZepGraphMemoryManager.get_updater(workflow['simulation_id']) is not None:
            return False
        executor = workflow.get('executor_pid')
        if isinstance(executor, int) and executor > 0 and executor != os.getpid():
            try:
                os.kill(executor, 0)
            except ProcessLookupError:
                pass
            except (PermissionError, OSError):
                return False
            else:
                return False  # Another WSGI process may still own the graph writer.
        run = self.run_state(workflow)
        if not run or not run.get('twitter_completed') or not run.get('reddit_completed'):
            return False
        if min(run.get('twitter_current_round', 0), run.get('reddit_current_round', 0)) < workflow['rounds']:
            return False
        pid = run.get('process_pid')
        if not isinstance(pid, int) or isinstance(pid, bool) or pid <= 0:
            return run['runner_status'] in {'completed', 'stopped'}
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return True
        except (PermissionError, OSError):
            return False
        return False  # PID reuse is deliberately treated as active/unknown.

    def recover_graph_memory(self, workflow, progress):
        """Explicit paid retry of pending extraction, never rerun OASIS actions."""
        from .local_graph import LocalGraphClient, now
        if not workflow.get('retry_paid_stage') or not self.can_recover_memory(workflow):
            raise WorkflowConflict('恢复图谱需明确允许重试费用、两方轮次完成且原进程已退出')
        checkpoint = self.memory_checkpoint(workflow)
        client = LocalGraphClient(); store = client.graph.store; graph_id = checkpoint['graph_id']
        # Recreate only queue entries whose exact activity headers were not
        # persisted before process exit. Deterministic IDs make retries safe.
        formatter = object.__new__(ZepGraphMemoryUpdater)
        for platform in ('twitter', 'reddit'):
            actions = [a for a in checkpoint['missing_actions'] if a.platform == platform]
            activities = [AgentActivity(a.platform, a.agent_id, a.agent_name, a.action_type, a.action_args, a.round_num, a.timestamp) for a in actions]
            for group, text in formatter._build_episode_payloads(activities):
                identity = hashlib.sha256((workflow['simulation_id']+'\n'+text).encode()).hexdigest()
                episode = {'uuid_': identity, 'graph_id': graph_id, 'data': text, 'processed': False,
                           'created_at': now(), 'source_description': '策研工作台模拟动作恢复批次',
                           'metadata': {'source': 'policy_simulation', 'simulation_id': workflow['simulation_id'],
                                        'platform': platform, 'activity_count': len(group), 'recovered_from_action_log': True}}
                store.put('episode', identity, graph_id, episode)
        checkpoint = self.memory_checkpoint(workflow)
        for batch in checkpoint['pending_batches']:
            progress('memory_recovery', 0, '明确授权恢复未完成图谱批次')
            client.batch.process(batch['batch_id'])  # succeeded batches excluded.
        pending = self.memory_checkpoint(workflow)['pending_episodes']
        # The local extractor already supports bounded groups of eight simulated
        # episodes and retains each source ID. Reuse that path during recovery.
        for offset in range(0, len(pending), 8):
            progress('memory_recovery', int(100 * offset / max(1, len(pending))), '明确授权恢复未处理模拟资料')
            client.graph.extract(graph_id, pending[offset:offset + 8])
        remaining = self.memory_checkpoint(workflow)
        if remaining['pending_episodes'] or remaining['pending_batches'] or remaining['missing_actions']:
            raise ValueError('恢复后仍有未处理活动，不能标记模拟图谱完整')
        self.audit_actions(workflow)  # Actual DB-backed records, no generated success.
        run = self.run_state(workflow)
        run.update(runner_status='stopped', completed_at=date(), updated_at=date(), error=None,
                   twitter_running=False, reddit_running=False, process_pid=None,
                   recovery={'kind': 'graph_extraction_only', 'completed_at': date(), 'expected_actions': remaining['expected_actions']})
        atomic_write(Path(SimulationRunner.RUN_STATE_DIR)/workflow['simulation_id']/'run_state.json', run)
        SimulationRunner._run_states.pop(workflow['simulation_id'], None)
        SimulationRunner._sync_simulation_status(workflow['simulation_id'], RunnerStatus.STOPPED)

    def close(self, workflow):
        return SimulationRunner.close_simulation_env(workflow['simulation_id'], timeout=30)

    def stop(self, workflow):
        state = self.run_state(workflow)
        if state and state['runner_status'] in {'starting', 'running', 'paused', 'stopping'}:
            SimulationRunner.stop_simulation(workflow['simulation_id'])

    def audit_actions(self, workflow):
        actions = [action.to_dict() for action in SimulationRunner.get_all_actions(workflow['simulation_id']) if action.round_num > 0]
        successful = [a for a in actions if a['success']]
        if not successful or any(not a['success'] for a in actions):
            raise ValueError('主体互动没有成功记录或存在失败动作，不能标记为完整推演')
        if {a['platform'] for a in successful} != {'twitter', 'reddit'}:
            raise ValueError('两个讨论环境未都产生真实互动记录')
        if len({a['agent_id'] for a in successful}) < 2:
            raise ValueError('实际记录中未验证至少两个主体参与，不能称为多主体互动')
        if workflow['ensure_all_actors']:
            config = SimulationManager().get_simulation_config(workflow['simulation_id'])
            ids = {a['agent_id'] for a in config['agent_configs']}
            for platform in ('twitter', 'reddit'):
                for round_num in range(1, workflow['rounds'] + 1):
                    if {a['agent_id'] for a in successful if a['platform'] == platform and a['round_num'] == round_num} != ids:
                        raise ValueError('未验证全部主体在两个环境的每一轮均有真实动作')
        responses=[];condition_responses=0
        for action in successful:
            target=action['action_args'].get('post_author_id') if action['action_type']=='CREATE_COMMENT' else action['action_args'].get('original_author_id') if action['action_type']=='QUOTE_POST' else None
            if isinstance(target,int) and target!=action['agent_id']:
                target_content=action['action_args'].get('post_content') if action['action_type']=='CREATE_COMMENT' else action['action_args'].get('original_content')
                if isinstance(target_content,str) and '【研究者实验设定' in target_content:
                    condition_responses+=1
                    continue
                responses.append({'platform':action['platform'],'round':action['round_num'],'actor_id':action['agent_id'],
                                  'target_actor_id':target,'type':action['action_type'],
                                  'trace_rowid':action['action_args'].get('trace_rowid'),
                                  'post_id':action['action_args'].get('post_id') or action['action_args'].get('quoted_id')})
        audit={'non_initial_actions': len(actions), 'successful_actions': len(successful),
               'successful_non_noop_actions': sum(a['action_type'] != 'DO_NOTHING' for a in successful),
               'successful_noop_actions': sum(a['action_type'] == 'DO_NOTHING' for a in successful),
               'participating_actor_ids': sorted({a['agent_id'] for a in successful}), 'platforms': ['twitter', 'reddit'],
               'cross_actor_responses':responses,'cross_actor_response_count':len(responses),
               'researcher_condition_response_count':condition_responses,
               'interaction_observed':bool(responses),
               'interpretation':'实际观察到跨主体回复，不等于达成共识、验证博弈均衡或估计政策效果。' if responses else '未观察到跨主体评论或引用；本次仅验证独立表达，未验证协商、博弈或政策效果。'}
        run = self.run_state(workflow)
        # Recovery first audits while the old checkpoint is still stopping.
        # Its final terminal audit, after drain, supplies the response graph.
        if Config.GRAPH_BACKEND == 'local' and run and run['runner_status'] in {'completed', 'stopped'}:
            from .response_graph import build_response_graph
            response_graph = build_response_graph(workflow['simulation_id'])
            audit.update(response_graph=response_graph,
                         cross_actor_responses=response_graph['responses'],
                         cross_actor_response_count=response_graph['edge_count'],
                         researcher_condition_response_count=response_graph['excluded']['researcher_condition_responses'],
                         interaction_observed=bool(response_graph['edge_count']),
                         interpretation='实际观察到跨主体回复，不等于达成共识、验证博弈均衡或估计政策效果。' if response_graph['edge_count'] else '数据库核验未观察到跨主体评论或引用；未验证协商、博弈或政策效果。')
        simdir=Path(Config.OASIS_SIMULATION_DATA_DIR)/workflow['simulation_id']
        manifest=json.loads((simdir/'experiment.json').read_text())
        manifest['action_audit']=audit
        atomic_write(simdir/'experiment.json',manifest)
        return audit

    def cached_report(self, workflow):
        report = ReportManager.get_report_by_simulation(workflow['simulation_id'])
        return report if report and report.status == ReportStatus.COMPLETED else None

    def report(self, workflow, progress):
        state = SimulationManager().get_simulation(workflow['simulation_id'])
        report_id = workflow['report_id']
        with graph_lifecycle_lock(state.graph_id):
            run = self.run_state(workflow)
            if self.graph_pending(workflow) or not run or run['runner_status'] not in {'completed', 'stopped'}:
                raise WorkflowConflict('主体互动或图谱写入仍在进行，不能生成报告')
            register_graph_reader(state.graph_id, report_id)
        try:
            from .report_action_context import report_action_context
            report = ReportAgent(state.graph_id, state.simulation_id, self.requirement(workflow) + report_action_context(state.simulation_id)).generate_report(progress_callback=progress, report_id=report_id)
            if report.status != ReportStatus.COMPLETED:
                raise ValueError('报告未完整生成，请查看报告任务记录')
            manifest=json.loads((Path(Config.OASIS_SIMULATION_DATA_DIR)/state.simulation_id/'experiment.json').read_text())
            audit=manifest.get('action_audit',{})
            report.markdown_content+='\n\n### 讨论协议与解释范围\n\n第1轮保留自由表达，后续由研究者安排主体反馈轮，模型通过真实可见帖子和平台评论/引用工具作出回应；无可见他者内容时允许不行动。此为实验组织方式，不能推断现实政策行为频率、自然传播概率或已发生的协商结果。'
            report.markdown_content+='\n\n### 实际主体回应核验\n\n' + audit.get('interpretation','未完成跨主体回应核验。')
            report.markdown_content+=f"\n\n排除研究者初始条件后，实际记录到{audit.get('successful_actions',0)}条成功动作、{audit.get('cross_actor_response_count',0)}条跨主体评论或引用。"
            if 'successful_noop_actions' in audit:
                report.markdown_content+=f"其中{audit['successful_noop_actions']}条为不行动（DO_NOTHING），其余{audit['successful_non_noop_actions']}条为实际平台动作；成功动作总数不等于发言或协商次数。"
            for entry in audit.get('cross_actor_responses',[])[:12]:
                report.markdown_content+=f"\n\n- {entry['platform']} 第{entry['round']}轮：主体{entry['actor_id']}回应主体{entry['target_actor_id']}；{entry['type']}；帖子{entry['post_id']}；数据库trace.rowid={entry['trace_rowid']}。"
            ReportManager.save_report(report)
            return report
        finally:
            unregister_graph_reader(state.graph_id, report_id)


class PolicyWorkflowService:
    def __init__(self, runtime=None):
        self.runtime = runtime or PolicyRuntime()

    def get(self, identifier):
        if not isinstance(identifier, str) or not re.fullmatch(ID_PATTERN, identifier):
            raise ValueError('工作流编号无效')
        path = root() / (identifier + '.json')
        return json.loads(path.read_text()) if path.exists() else None

    def list(self, project_id, owner):
        return sorted([entry for path in root().glob('workflow_*.json')
                       if (entry := json.loads(path.read_text())).get('project_id') == project_id and entry.get('workspace_id') == owner],
                      key=lambda entry: entry['created_at'], reverse=True)

    def update(self, identifier, **changes):
        with file_lock('journal'):
            workflow = self.get(identifier)
            workflow.update(changes, updated_at=date())
            atomic_write(root() / (identifier + '.json'), workflow)
            return workflow

    def stage(self, identifier, stage, progress, **changes):
        # Profile/config generation report their own percentages, which restart
        # at zero for each substep. Keep the overall phase monotonic atomically,
        # while allowing detail to show the current actual substep.
        with file_lock('journal'):
            workflow = self.get(identifier)
            complete = stage == 'completed' and changes.get('status', workflow['status']) == 'completed'
            overall = 100 if complete else max(0, min(99, progress))
            if not complete and workflow['stage'] == stage:
                overall = max(overall, min(99, workflow.get('progress', 0)))
            if workflow['stage'] != stage and 'detail' not in changes:
                changes['detail'] = None
            workflow.update(changes, stage=stage, stage_label=STAGE_LABELS.get(stage, stage),
                            progress=overall, updated_at=date())
            atomic_write(root() / (identifier + '.json'), workflow)
            return workflow

    def checkpoint(self, identifier, **changes):
        with file_lock('journal'):
            workflow = self.get(identifier)
            workflow['checkpoints'].update(changes)
            workflow['updated_at'] = date()
            atomic_write(root() / (identifier + '.json'), workflow)
            return workflow

    def runtime_active(self, workflow):
        """A journal failure/cancellation does not terminate its child or graph queue."""
        if not workflow.get('simulation_id'):
            return False
        run = self.runtime.run_state(workflow)
        return bool((run and run['runner_status'] in {'starting', 'running', 'paused', 'stopping'})
                    or self.runtime.graph_pending(workflow))

    def blocks_launch(self, workflow):
        return workflow['status'] in ACTIVE or workflow['status'] == 'interrupted' or self.runtime_active(workflow)

    def create(self, project_id, owner, instruction, data):
        if not isinstance(instruction, str) or not 1 <= len(instruction.strip()) <= 6000:
            raise ValueError('请填写1到6000字的政策推演指引')
        options = validate_options(data)
        signature = hashlib.sha256(json.dumps({'instruction': instruction.strip(), **options}, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
        with file_lock('creation'):
            history = self.list(project_id, owner)
            if options['request_id']:
                previous = next((w for w in history if w.get('request_id') == options['request_id']), None)
                if previous:
                    if previous['request_signature'] != signature:
                        raise WorkflowConflict('该请求编号已用于不同方案，请使用新的请求编号')
                    return previous
            if any(self.blocks_launch(w) for w in history):
                raise WorkflowConflict('该案例已有进行中或待恢复的政策推演，请先查看、恢复或取消')
            actors = self.runtime.actors(project_id, options['entity_types'])
            if len(actors) < 2:
                raise ValueError('材料图谱需至少两个明确is_actor=true的行动角色')
            if options['actor_count'] and options['actor_count'] > len(actors):
                raise ValueError('选择的主体数量超过可用行动角色数量')
            identifier = 'workflow_' + uuid.uuid4().hex[:12]
            workflow = {'id': identifier, 'project_id': project_id, 'workspace_id': owner,
                        'instruction': instruction.strip(), **options, 'request_signature': signature,
                        'status': 'queued', 'stage': 'queued', 'stage_label': STAGE_LABELS['queued'], 'progress': 0,
                        'available_actor_count': len(actors), 'actor_count': options['actor_count'] or len(actors),
                        'selected_actors': actors[:options['actor_count']] if options['actor_count'] else actors,
                        'simulation_id': None, 'report_id': None, 'error': None, 'checkpoints': {},
                        'cancel_requested': False, 'recoverable': False, 'retry_paid_stage': False,
                        'created_at': date(), 'updated_at': date(), 'model': Config.LLM_MODEL_NAME}
            atomic_write(root() / (identifier + '.json'), workflow)
            self.dispatch(identifier)
            return self.get(identifier)

    def dispatch(self, identifier):
        # Claim before returning queued state: another server process cannot
        # mistake a not-yet-scheduled thread for an interrupted workflow.
        lease = (root() / ('_worker_' + identifier + '.lock')).open('a')
        try:
            fcntl.flock(lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            lease.close()
            raise WorkflowConflict('工作流已在另一执行进程中运行')
        def run():
            try:
                self.run(identifier)
            finally:
                fcntl.flock(lease, fcntl.LOCK_UN); lease.close()
        try:
            threading.Thread(target=run, daemon=True, name=identifier).start()
        except Exception:
            lease.close()
            self.update(identifier, status='interrupted', recoverable=True, error={'type': 'StartupError', 'message': '任务未启动，可安全恢复'})
            raise

    def reconcile(self):
        for path in root().glob('workflow_*.json'):
            entry = json.loads(path.read_text())
            if entry['status'] not in ACTIVE:
                continue
            with file_lock('worker_' + entry['id'], blocking=False) as lease:
                if lease is not None:
                    latest = self.get(entry['id'])
                    if latest['status'] in ACTIVE:
                        self.update(entry['id'], status='interrupted', recoverable=True,
                                    error={'type': 'ProcessInterrupted', 'message': '执行进程已停止；未自动重复模型调用。请查看已完成步骤后明确恢复。'})

    def resume(self, identifier, retry_paid_stage=False):
        if not isinstance(retry_paid_stage, bool):
            raise ValueError('retry_paid_stage需要为布尔值')
        with file_lock('creation'):
            workflow = self.get(identifier)
            if not workflow or workflow['status'] not in {'interrupted', 'failed'}:
                raise WorkflowConflict('仅中断或失败的工作流可恢复')
            if any(w['id'] != identifier and self.blocks_launch(w)
                   for w in self.list(workflow['project_id'], workflow['workspace_id'])):
                raise WorkflowConflict('该案例另有进行中或待恢复的推演，不能同时恢复收费任务')
            checkpoints = workflow['checkpoints']
            sim = workflow.get('simulation_id')
            run = self.runtime.run_state(workflow) if sim else None
            recover_memory = False
            # Older runtime test doubles do not expose the new durable method.
            if sim and hasattr(self.runtime, 'can_recover_memory'):
                recover_memory = self.runtime.graph_pending(workflow) or bool(run and run['runner_status'] == 'stopping')
            allowed_recovery = recover_memory and retry_paid_stage and self.runtime.can_recover_memory(workflow)
            if self.runtime_active(workflow):
                if not allowed_recovery:
                    raise WorkflowConflict('原推演仍在运行或保存图谱；恢复未完成提取需原进程退出并明确retry_paid_stage=true')
            if checkpoints.get('simulation_started') and not allowed_recovery and not (run and run['runner_status'] in {'completed', 'stopped'}):
                raise WorkflowConflict('已有运行记录但未完整结束；不能覆盖动作重跑，请取消后建立新的实验')
            needs_repeat = ((checkpoints.get('prepare_started') and sim and not self.runtime.prepared(workflow))
                            or (checkpoints.get('report_started') and sim and not self.runtime.cached_report(workflow)))
            if needs_repeat and not retry_paid_stage:
                raise WorkflowConflict('该阶段已有模型调用但未完整保存；恢复可能重复该阶段费用，需明确retry_paid_stage=true或取消')
            self.update(identifier, status='queued', cancel_requested=False, error=None, recoverable=False,
                        retry_paid_stage=retry_paid_stage, recover_graph_memory=bool(allowed_recovery))
            self.dispatch(identifier)
            return self.get(identifier)

    def cancel(self, identifier):
        with file_lock('creation'):
            workflow = self.get(identifier)
            if not workflow:
                raise ValueError('工作流不存在')
            if workflow['status'] in {'completed', 'cancelled'}:
                return workflow
            with file_lock('worker_' + identifier, blocking=False) as lease:
                if lease is not None:
                    if workflow.get('simulation_id'):
                        if self.runtime_active(workflow):
                            raise WorkflowConflict('原运行仍有活动，请先等待其终态，保留现有记录')
                    return self.update(identifier, status='cancelled', cancel_requested=True, recoverable=False)
            return self.update(identifier, status='cancelling', cancel_requested=True)

    def check_cancel(self, identifier):
        if self.get(identifier)['cancel_requested']:
            raise WorkflowCancelled()

    def run(self, identifier):
        set_locale('zh')
        try:
            self.check_cancel(identifier)
            workflow = self.update(identifier, status='running', executor_pid=os.getpid())
            if not workflow['simulation_id']:
                state = self.runtime.allocate(workflow)
                workflow = self.update(identifier, simulation_id=state.simulation_id)
            self.check_cancel(identifier)
            if not self.runtime.prepared(workflow):
                self.stage(identifier, 'prepare', 5)
                self.checkpoint(identifier, prepare_started=True)
                def prepare_progress(stage, percent, message, **details):
                    self.check_cancel(identifier)
                    self.stage(identifier, 'prepare', 5 + int(percent * .35), detail={'substage': stage, 'percent': percent, **details})
                self.runtime.prepare(workflow, prepare_progress)
                if not self.runtime.prepared(workflow):
                    raise ValueError('准备阶段未完整保存画像和配置')
            self.checkpoint(identifier, prepare_completed=True)
            self.check_cancel(identifier)
            workflow = self.get(identifier)
            run = self.runtime.run_state(workflow)
            if workflow.get('recover_graph_memory'):
                self.stage(identifier, 'save', 70)
                self.checkpoint(identifier, memory_recovery_started=True)
                def recovery_progress(*args):
                    self.check_cancel(identifier)
                    detail = self.runtime.memory_progress(workflow)
                    if detail is not None:
                        self.stage(identifier, 'save', 70, detail=detail)
                self.runtime.recover_graph_memory(workflow, recovery_progress)
                self.checkpoint(identifier, memory_recovery_completed=True)
                workflow = self.update(identifier, recover_graph_memory=False)
                run = self.runtime.run_state(workflow)
            if not run:
                count = self.runtime.configure(workflow)
                workflow = self.stage(identifier, 'simulate', 45, actor_count=count)
                self.checkpoint(identifier, simulation_started=True)
                self.runtime.start(workflow)
            elif run['runner_status'] not in {'completed', 'stopped'}:
                raise WorkflowConflict('运行已有记录但未完成，拒绝覆盖历史动作')
            while True:
                self.check_cancel(identifier)
                workflow = self.get(identifier)
                run = self.runtime.run_state(workflow)
                if not run or run['runner_status'] == 'failed':
                    raise ValueError('模拟运行失败；动作与服务记录已保留')
                both_complete = run.get('twitter_completed') and run.get('reddit_completed')
                if both_complete:
                    break
                if run['runner_status'] in {'completed', 'stopped'}:
                    raise ValueError('模拟未完成两方环境的全部轮次')
                self.stage(identifier, 'simulate', min(69, 45 + int(24 * min(run.get('twitter_current_round', 0), run.get('reddit_current_round', 0)) / workflow['rounds'])),
                           detail={'rounds': workflow['rounds'], 'twitter_round': run.get('twitter_current_round', 0), 'reddit_round': run.get('reddit_current_round', 0),
                                   'actions_count': run.get('twitter_actions_count', 0) + run.get('reddit_actions_count', 0)})
                time.sleep(2)
            self.stage(identifier, 'save', 70)
            if run['runner_status'] not in {'completed', 'stopped'}:
                self.runtime.close(workflow)
            while True:
                self.check_cancel(identifier)
                run = self.runtime.run_state(workflow)
                if not run or run['runner_status'] == 'failed':
                    raise ValueError('模拟图谱写入未完整完成')
                if run['runner_status'] in {'completed', 'stopped'} and not self.runtime.graph_pending(workflow):
                    break
                if hasattr(self.runtime, 'memory_progress'):
                    detail = self.runtime.memory_progress(workflow)
                    if detail is not None:
                        self.stage(identifier, 'save', 70, detail=detail)
                time.sleep(2)
            audit = self.runtime.audit_actions(workflow)
            self.checkpoint(identifier, simulation_completed=True, action_audit=audit)
            self.check_cancel(identifier)
            report = self.runtime.cached_report(workflow)
            if not report:
                report_id = workflow['report_id'] or ('report_' + uuid.uuid4().hex[:12])
                workflow = self.stage(identifier, 'report', 80, report_id=report_id)
                self.checkpoint(identifier, report_started=True)
                def report_progress(stage, percent, message):
                    self.check_cancel(identifier)
                    self.stage(identifier, 'report', 80 + int(max(0, min(100, percent)) * .19), detail={'substage': stage, 'percent': percent})
                report = self.runtime.report(workflow, report_progress)
            self.check_cancel(identifier)
            self.checkpoint(identifier, report_completed=True)
            self.stage(identifier, 'completed', 100, status='completed', report_id=report.report_id, completed_at=date(), recoverable=False)
        except WorkflowCancelled:
            workflow = self.get(identifier)
            if workflow.get('simulation_id'):
                try:
                    self.runtime.stop(workflow)
                except Exception as error:
                    self.update(identifier, status='interrupted', recoverable=True, error={'type': type(error).__name__, 'message': '取消请求已记录，运行结束处理尚未完成；请保留任务并核对终态'})
                    return
            self.update(identifier, status='cancelled', recoverable=False, completed_at=date())
        except Exception as error:
            # Avoid returning provider bodies, credentials, or internal paths.
            logger.error('Policy workflow %s failed (%s)', identifier, type(error).__name__)
            self.update(identifier, status='failed', recoverable=True,
                        error={'type': type(error).__name__, 'message': '工作流未完成；已保存步骤和真实记录。可查看中断位置后恢复或取消。'})
