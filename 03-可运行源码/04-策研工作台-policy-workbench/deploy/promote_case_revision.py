"""Promote a verified, curated source graph without changing the public case URL.

Run in the configured backend environment. The bundle contains public-safe case
paragraphs and a completed source graph, never the raw interview files.
"""
from pathlib import Path
import argparse
import copy
import json
import shutil
import sys
import uuid
from datetime import datetime, timezone

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--bundle', type=Path, required=True)
    parser.add_argument('--target', default='proj_15ae75747f91')
    args = parser.parse_args()
    from app.config import Config
    from app.models.project import ProjectManager, ProjectStatus
    from app.services.local_graph import LocalGraphClient, remap_attribute_evidence
    from app.services.graph_builder import GraphBuilderService
    from app.api.workbench import read, write, meta, date
    from app.services.policy_workflow import file_lock

    bundle = json.loads(args.bundle.read_text())
    source = bundle['project']
    graph = bundle['graph']
    assert source['status'] == 'graph_completed' and graph['nodes']
    assert graph['graph_id'] == source['graph_id']
    assert graph.get('source_episodes') and source.get('ontology')
    target = ProjectManager.get_project(args.target)
    assert target, 'The canonical case must already exist'
    entry = meta(args.target)
    assert not entry.get('simulation_ids'), 'Existing simulations need a frozen source revision before promotion'
    public = read('public.json', {'projects': []})
    snapshot = next(x for x in public['projects'] if x['project']['project_id'] == args.target)
    assert not any(snapshot.get(key) for key in ['simulation', 'report', 'run', 'run_graph', 'experiment']), 'Published runs must be archived as an independent source revision first'
    assert target.status != ProjectStatus.GRAPH_BUILDING, 'Cannot replace an active source graph build'
    backup = Path(Config.UPLOAD_FOLDER) / 'backups' / ('source-revision-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S'))
    backup.mkdir(parents=True, exist_ok=False)
    for filename, value in [('project.json', target.to_dict()), ('workspace.json', entry), ('public-case.json', snapshot)]:
        (backup / filename).write_text(json.dumps(value, ensure_ascii=False, indent=2))
    old_text = Path(ProjectManager._get_project_text_path(args.target))
    if old_text.exists():
        shutil.copy2(old_text, backup / 'extracted_text.txt')

    g = LocalGraphClient().graph
    gid = 'policy_' + uuid.uuid4().hex[:16]
    g.create(gid, '南京南站案例知识图谱')
    GraphBuilderService().set_ontology(gid, source['ontology'])
    refs = {key: uuid.uuid4().hex for key in graph['source_episodes']}
    nodes = {node['uuid']: uuid.uuid4().hex for node in graph['nodes']}
    for key, episode in graph['source_episodes'].items():
        g.store.put('episode', refs[key], gid, {'uuid_': refs[key], 'graph_id': gid, 'data': episode['text'], 'created_at': episode.get('created_at') or date(), 'processed': True, 'metadata': {**episode.get('metadata', {}), 'source_revision_graph': graph['graph_id'], 'original_episode_id': key}})
    for node in graph['nodes']:
        value = copy.deepcopy(node)
        value['uuid_'] = nodes[value.pop('uuid')]
        value['attributes'] = remap_attribute_evidence(value.get('attributes', {}), refs)
        g.store.put('node', value['uuid_'], gid, value)
    for edge in graph['edges']:
        assert edge['source_node_uuid'] in nodes and edge['target_node_uuid'] in nodes
        value = copy.deepcopy(edge)
        value['uuid_'] = uuid.uuid4().hex
        value.pop('uuid')
        value.update(source_node_uuid=nodes[edge['source_node_uuid']], target_node_uuid=nodes[edge['target_node_uuid']], episodes=[refs[x] for x in edge.get('episodes', []) if x in refs], attributes=remap_attribute_evidence(edge.get('attributes', {}), refs))
        g.store.put('edge', value['uuid_'], gid, value)

    target.name = '南京南站：跨区域协同案例'
    target.status = ProjectStatus.GRAPH_COMPLETED
    target.graph_id = gid
    target.ontology = source['ontology']
    target.analysis_summary = source.get('analysis_summary')
    target.graph_build_task_id = None
    target.zep_batch_id = target.zep_batch_operation_id = None
    target.error = None
    workspace = source['workspace']
    fresh_analysis = workspace.get('analysis')
    if fresh_analysis:
        material_chunks = {chunk['id']: chunk['text'] for chunk in workspace['chunks']}
        assert all(chunk['id'] in material_chunks and chunk['text'] == material_chunks[chunk['id']]
                   for chunk in fresh_analysis.get('source_chunks', [])), 'Analysis must cite this source revision'
        allowed_refs = set(material_chunks) | set(entry.get('library_ids', []))
        assert all(set(item.get('refs', [])) <= allowed_refs
                   for key in ['findings', 'mechanisms', 'gaps', 'hypotheses']
                   for item in fresh_analysis.get(key, [])), 'Analysis has foreign reference IDs'
    for key in ['question', 'mode', 'material_scope', 'sources', 'chunks']:
        entry[key] = copy.deepcopy(workspace[key])
    entry['analysis'] = copy.deepcopy(fresh_analysis)  # Never carry analysis from the archived source.
    source_review = workspace.get('case_source_review')
    if source_review:
        entry['case_source_review'] = copy.deepcopy(source_review)
    else:
        entry.pop('case_source_review', None)
    semantic_review = workspace.get('case_semantic_review')
    if semantic_review:
        entry['case_semantic_review'] = copy.deepcopy(semantic_review)
    else:
        entry.pop('case_semantic_review', None)
    entry['source_revision'] = {'updated_at': date(), 'previous_graph_id': snapshot['project'].get('graph_id'), 'source_graph_id': graph['graph_id'], 'input_hashes': bundle.get('inputs', [])}
    if source_review:
        entry['source_revision']['review_basis'] = {'source_graph_id': graph['graph_id'],
            'version': source_review.get('version'), 'record_ids_scope': 'original_source_revision'}
        if semantic_review:
            entry['source_revision']['review_basis']['semantic_review_version'] = semantic_review.get('version')
    target.simulation_requirement = entry['question']
    target.total_text_length = sum(len(x['text']) for x in entry['chunks'])
    target.files = [{'filename': x['filename'], 'size': x['characters']} for x in entry['sources']]
    target.chunk_size = source.get('chunk_size', 1800)
    target.chunk_overlap = source.get('chunk_overlap', 120)
    replacement_graph = GraphBuilderService().get_graph_data(gid)
    assert len(replacement_graph['nodes']) == len(graph['nodes']) and len(replacement_graph['edges']) == len(graph['edges'])
    snapshot.update(project=target.to_dict(), workspace=entry, graph=replacement_graph)
    # The HTTP publish route shares this OS lease. Read the list again inside
    # the commit boundary so another case's publication cannot be overwritten.
    with file_lock('public'):
        latest = read('public.json', {'projects': []})
        try:
            ProjectManager.save_extracted_text(args.target, '\n\n'.join(f"[{x['id']}] {x['text']}" for x in entry['chunks']))
            ProjectManager.save_project(target)
            write('projects/' + args.target + '.json', entry)
            latest['projects'] = [x for x in latest['projects'] if x['project']['project_id'] != args.target] + [snapshot]
            write('public.json', latest)
        except Exception:
            shutil.copy2(backup / 'project.json', ProjectManager._get_project_meta_path(args.target))
            shutil.copy2(backup / 'workspace.json', Path(Config.UPLOAD_FOLDER) / 'workbench/projects' / (args.target + '.json'))
            if (backup / 'extracted_text.txt').exists():
                shutil.copy2(backup / 'extracted_text.txt', old_text)
            else:
                old_text.unlink(missing_ok=True)
            # A failed atomic public write leaves the old list. If it did
            # succeed, restore just this case and preserve all other entries.
            recovery = read('public.json', {'projects': []})
            previous = json.loads((backup / 'public-case.json').read_text())
            recovery['projects'] = [x for x in recovery['projects'] if x['project']['project_id'] != args.target] + [previous]
            write('public.json', recovery)
            raise
    print(json.dumps({'project_id': args.target, 'graph_id': gid, 'node_count': len(graph['nodes']), 'edge_count': len(graph['edges']), 'backup': str(backup)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
