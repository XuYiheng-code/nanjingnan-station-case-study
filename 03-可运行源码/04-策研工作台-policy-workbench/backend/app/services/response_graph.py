"""Deterministic simulated response edges, verified against real OASIS databases.

This is action evidence, not LLM extraction, a real-world relationship or a
causal policy estimate. Only an isolated, fully drained local run graph is
writable. No model is called and no material node or source graph is changed.
"""
from __future__ import annotations

import hashlib
import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path

from ..config import Config
from ..models.project import ProjectManager
from ..utils.zep_lifecycle import graph_lifecycle_lock, get_graph_readers
from .local_graph import LocalGraphClient, now
from .simulation_manager import SimulationManager
from .simulation_runner import SimulationRunner
from .zep_graph_memory_updater import ZepGraphMemoryManager


class ResponseGraphConflict(ValueError):
    pass


def _identity(kind, simulation_id, platform, trace):
    return hashlib.sha256(f'{kind}/{simulation_id}/{platform}/{trace}'.encode()).hexdigest()


def _post(db, post_id):
    row = db.execute('SELECT p.user_id, u.agent_id, p.content, p.quote_content '
                     'FROM post p JOIN user u ON u.user_id=p.user_id WHERE p.post_id=?', (post_id,)).fetchone()
    if row is None:
        raise ResponseGraphConflict('回复目标帖子或主体不存在')
    return row[0], row[1], row[3] or row[2] or ''


def _verify_response(db, action):
    """Resolve actual trace/SQLite records; never trust enriched log metadata."""
    args = action['action_args']; trace = args.get('trace_rowid')
    if not isinstance(trace, int) or isinstance(trace, bool) or trace < 1:
        raise ResponseGraphConflict('回复动作缺少真实 trace 定位')
    row = db.execute('SELECT t.user_id, u.agent_id, t.action, t.info FROM trace t '
                     'JOIN user u ON u.user_id=t.user_id WHERE t.rowid=?', (trace,)).fetchone()
    if not row or row[1] != action['agent_id'] or row[2].upper() != action['action_type']:
        raise ResponseGraphConflict('回复日志与数据库主体或动作不一致')
    info = json.loads(row[3]); user_id = row[0]
    if action['action_type'] == 'CREATE_COMMENT':
        comment_id = info.get('comment_id')
        comment = db.execute('SELECT post_id,user_id,content FROM comment WHERE comment_id=?', (comment_id,)).fetchone()
        if not comment or comment[1] != user_id or args.get('comment_id') != comment_id:
            raise ResponseGraphConflict('评论日志与真实评论记录不一致')
        post_id, _, quote = comment
        if quote != info.get('content') or quote != args.get('content'):
            raise ResponseGraphConflict('评论原文与日志不一致')
    else:
        post_id = info.get('quoted_id'); new_id = info.get('new_post_id')
        quoted = db.execute('SELECT user_id,quote_content FROM post WHERE post_id=?', (new_id,)).fetchone()
        if not quoted or quoted[0] != user_id or args.get('quoted_id') != post_id or args.get('new_post_id') != new_id:
            raise ResponseGraphConflict('引用日志与真实帖子记录不一致')
        quote = quoted[1]
        if quote != args.get('quote_content'):
            raise ResponseGraphConflict('引用发言原文与日志不一致')
    if not isinstance(quote, str) or not quote.strip():
        raise ResponseGraphConflict('真实回复原文为空')
    _, target, target_quote = _post(db, post_id)
    return {'platform': action['platform'], 'round': action['round_num'], 'actor_id': action['agent_id'],
            'target_actor_id': target, 'type': action['action_type'], 'trace_rowid': trace,
            'post_id': post_id, 'source_quote': quote, 'target_quote': target_quote,
            'timestamp': action['timestamp'], 'agent_name': action['agent_name']}


def build_response_graph(simulation_id):
    """Verify and atomically upsert one event edge per actual cross-actor reply.

    May also be used after an older process completed a run. It refuses active
    graph readers/writers and durable pending work; it never retries extraction.
    """
    if Config.GRAPH_BACKEND != 'local':
        raise ResponseGraphConflict('确定性回应图仅支持隔离的自托管运行图')
    state = SimulationManager().get_simulation(simulation_id)
    if not state:
        raise ResponseGraphConflict('模拟记录不存在')
    project = ProjectManager.get_project(state.project_id)
    if not project or not project.graph_id or not state.graph_id or state.graph_id == project.graph_id:
        raise ResponseGraphConflict('回应关系不能写入原材料图')
    path = Path(Config.OASIS_SIMULATION_DATA_DIR) / simulation_id
    config = json.loads((path / 'simulation_config.json').read_text())
    experiment = json.loads((path / 'experiment.json').read_text())
    if config.get('graph_id') != state.graph_id:
        raise ResponseGraphConflict('运行配置与隔离图编号不一致')
    # Lazy import avoids a service cycle and reuses the durable coverage barrier.
    from .policy_workflow import PolicyRuntime
    runtime = PolicyRuntime(); workflow = {'simulation_id': simulation_id}
    with graph_lifecycle_lock(state.graph_id):
        run = runtime.run_state(workflow)
        if (not run or run['runner_status'] not in {'completed', 'stopped'}
                or not run.get('twitter_completed') or not run.get('reddit_completed')):
            raise ResponseGraphConflict('两个环境尚未完成并关闭，不能构建回应图')
        requested_rounds = experiment.get('rounds', 1)
        if (not isinstance(requested_rounds, int) or isinstance(requested_rounds, bool) or requested_rounds < 1
                or min(run.get('twitter_current_round', 0), run.get('reddit_current_round', 0)) < requested_rounds):
            raise ResponseGraphConflict('实际双环境轮次未达到本次登记要求')
        pid = run.get('process_pid')
        if isinstance(pid, int) and not isinstance(pid, bool) and pid > 0:
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                pass
            except OSError as error:
                raise ResponseGraphConflict('无法确认原模拟进程已退出') from error
            else:
                raise ResponseGraphConflict('原模拟进程尚未退出，不能写入回应图')
        if get_graph_readers(state.graph_id) or ZepGraphMemoryManager.get_updater(simulation_id) is not None:
            raise ResponseGraphConflict('图谱仍有读写任务，不能构建回应关系')
        # A separate CLI/WSGI process cannot see process-local reader leases.
        # Persisted generation checkpoints also prevent changing its evidence.
        from .report_agent import ReportManager, ReportStatus
        if any(report.graph_id == state.graph_id and report.status in {ReportStatus.PENDING, ReportStatus.PLANNING, ReportStatus.GENERATING}
               for report in ReportManager.list_reports(simulation_id=simulation_id, limit=None)):
            raise ResponseGraphConflict('持久报告记录仍在生成；确认其结束或中断后才能改写回应图')
        if runtime.graph_pending(workflow):
            raise ResponseGraphConflict('模拟图谱尚未排空，不能构建回应关系')
        store = LocalGraphClient().graph.store
        graph = store.get('graph', state.graph_id)
        nodes = {n['uuid_']: n for n in store.all('node', state.graph_id)}
        actors = {}
        for agent in config.get('agent_configs', []):
            node = nodes.get(agent.get('entity_uuid'))
            if (not node or node['name'] != agent.get('entity_name')
                    or agent.get('entity_type') not in node.get('labels', [])
                    or node.get('attributes', {}).get('is_actor') is not True
                    or agent['agent_id'] in actors):
                raise ResponseGraphConflict('行动主体配置与运行图 UUID、名称或分类不一致')
            actors[agent['agent_id']] = node
        if len(actors) < 2:
            raise ResponseGraphConflict('回应图需要至少两个经核验的行动主体')
        events = []; excluded = {'self_responses': 0, 'researcher_condition_responses': 0}
        actions = [a.to_dict() for a in SimulationRunner.get_all_actions(simulation_id)
                   if a.round_num > 0 and a.action_type in {'CREATE_COMMENT', 'QUOTE_POST'}]
        seen = set()
        for platform in ('twitter', 'reddit'):
            platform_actions = [a for a in actions if a['platform'] == platform]
            if not platform_actions:
                continue
            dbpath = path / (platform + '_simulation.db')
            with closing(sqlite3.connect(dbpath.resolve().as_uri() + '?mode=ro', uri=True)) as db:
                for action in platform_actions:
                    if not action['success']:
                        raise ResponseGraphConflict('存在失败回复动作，不能伪造已核验关系')
                    event = _verify_response(db, action)
                    if event['actor_id'] not in actors or event['target_actor_id'] not in actors:
                        raise ResponseGraphConflict('真实回复主体不在本次运行配置中')
                    if event['actor_id'] == event['target_actor_id']:
                        excluded['self_responses'] += 1; continue
                    if '【研究者实验设定' in event['target_quote']:
                        excluded['researcher_condition_responses'] += 1; continue
                    key = (platform, event['trace_rowid'])
                    if key not in seen:
                        seen.add(key); events.append(event)
        episodes = store.all('episode', state.graph_id)
        objects = []
        for event in events:
            edge_id = _identity('response_edge', simulation_id, event['platform'], event['trace_rowid'])
            locator = f"{simulation_id}/{event['platform']}/trace#{event['trace_rowid']}"
            header = f"[{event['timestamp']}] [{event['platform']} round {event['round']}] {event['agent_name']}: "
            source = next((e for e in episodes if e.get('metadata', {}).get('simulation_id') == simulation_id
                           and header in e.get('data', '') and event['source_quote'] in e.get('data', '')), None)
            if source is None:
                episode_id = _identity('response_source', simulation_id, event['platform'], event['trace_rowid'])
                source = {'uuid_': episode_id, 'graph_id': state.graph_id,
                          'data': f"{header}数据库核验回复（{locator}）\n{event['source_quote']}",
                          'processed': True, 'created_at': now(),
                          'source_description': '真实模拟回复的完整数据库原文；确定性核验，未调用模型抽取',
                          'metadata': {'source': 'deterministic_action_evidence', 'simulation_id': simulation_id,
                                       'platform': event['platform'], 'trace_rowid': event['trace_rowid'],
                                       'review_status': 'action_verified'}}
                objects.append(('episode', episode_id, source))
            src, tgt = actors[event['actor_id']], actors[event['target_actor_id']]
            attrs = {'data_status': 'simulated', 'review_status': 'action_verified',
                     'provenance_method': 'deterministic_action_evidence', 'simulation_id': simulation_id,
                     'platform': event['platform'], 'round': event['round'], 'action_type': event['type'],
                     'trace_rowid': event['trace_rowid'], 'target_post_id': event['post_id'],
                     'actor_id': event['actor_id'], 'target_actor_id': event['target_actor_id'],
                     'source_id': source['uuid_'], 'source_quote': event['source_quote'], 'source_locator': locator,
                     'simulation_source_evidence': [{'episode_id': source['uuid_'], 'source_quote': event['source_quote']}],
                     'interpretation': '真实工具动作的模拟回应记录；不是现实关系、因果效应或模型抽取。'}
            edge = {'uuid_': edge_id, 'name': 'RESPONDS_TO', 'fact_type': 'RESPONDS_TO',
                    'fact': f"模拟第{event['round']}轮，{src['name']}通过{event['type']}回应{tgt['name']}。",
                    'source_node_uuid': src['uuid_'], 'target_node_uuid': tgt['uuid_'],
                    'episodes': [source['uuid_']], 'attributes': attrs, 'created_at': now(),
                    'valid_at': None, 'invalid_at': None, 'expired_at': None}
            objects.append(('edge', edge_id, edge))
        if events:
            ontology = graph.setdefault('ontology', {})
            ontology['edges'] = list(dict.fromkeys([*ontology.get('edges', []), 'RESPONDS_TO']))
            schema = ontology.setdefault('edge_schema', {}).setdefault('RESPONDS_TO', {'attributes': {}})
            pairs = {(p['source'], p['target']) for p in schema.get('source_targets', [])}
            pairs.update((config_agent_type(config, e['actor_id']), config_agent_type(config, e['target_actor_id'])) for e in events)
            schema.update(description='模拟中由数据库实际评论或引用动作核验的回应；不是现实关系或因果推断。',
                          source_targets=[{'source': s, 'target': t} for s, t in sorted(pairs)],
                          provenance_method='deterministic_action_evidence')
            objects.append(('graph', state.graph_id, graph))
        # Single transaction prevents readers seeing edges without their proof.
        with store.conn() as db:
            db.execute('BEGIN IMMEDIATE')
            pending = db.execute("SELECT body FROM objects WHERE graph_id=? AND kind IN ('episode','batch')", (state.graph_id,)).fetchall()
            for (body,) in pending:
                value = json.loads(body)
                if ('processed' in value and not value['processed']) or ('status' in value and value['status'] != 'succeeded'):
                    raise ResponseGraphConflict('图谱出现新的未完成写入，回应关系未保存')
            for kind, identity, body in objects:
                # Preserve evidence timestamps on an identical idempotent replay.
                previous = db.execute('SELECT body,graph_id FROM objects WHERE kind=? AND id=?', (kind, identity)).fetchone()
                if previous:
                    if previous[1] != state.graph_id:
                        raise ResponseGraphConflict('确定性对象编号属于其它图谱')
                    body['created_at'] = json.loads(previous[0]).get('created_at', body.get('created_at'))
                db.execute('INSERT OR REPLACE INTO objects VALUES(?,?,?,?)', (kind, identity, state.graph_id, json.dumps(body, ensure_ascii=False)))
        return {'graph_id': state.graph_id, 'edge_count': len(events),
                'edge_ids': [_identity('response_edge', simulation_id, e['platform'], e['trace_rowid']) for e in events],
                'review_status': 'action_verified', 'provenance_method': 'deterministic_action_evidence',
                'responses': [{k: v for k, v in e.items() if k not in {'source_quote', 'target_quote', 'timestamp', 'agent_name'}} for e in events],
                'excluded': excluded, 'interpretation': '数据库逐条核验的模拟回应；不证明现实关系、协商共识或政策效果。'}


def config_agent_type(config, actor_id):
    return next(a['entity_type'] for a in config['agent_configs'] if a['agent_id'] == actor_id)
