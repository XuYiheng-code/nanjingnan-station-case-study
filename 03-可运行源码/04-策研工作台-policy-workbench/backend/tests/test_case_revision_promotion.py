import importlib.util
import json
from pathlib import Path
import sys
import pytest

from app.config import Config
from app.models.project import ProjectManager
from app.api.workbench import meta, read, write
from app.services.local_graph import LocalGraphClient


@pytest.mark.parametrize('boundary', ['normal', 'existing_history', 'failed_write', 'concurrent_publication', 'fresh_analysis', 'source_review'])
def test_promote_curated_revision_preserves_case_identity_and_backups(tmp_path, monkeypatch, boundary):
    monkeypatch.setattr(Config, 'UPLOAD_FOLDER', str(tmp_path))
    monkeypatch.setattr(Config, 'GRAPH_BACKEND', 'local')
    monkeypatch.setattr(Config, 'ZEP_API_KEY', 'local')
    monkeypatch.setattr(ProjectManager, 'PROJECTS_DIR', str(tmp_path / 'projects'))
    project = ProjectManager.create_project('南京南站：跨区域协同案例（资料整理稿）')
    ProjectManager.save_extracted_text(project.project_id, '旧来源正文')
    write('projects/' + project.project_id + '.json', {'project_id': project.project_id, 'workspace_id': 'owner-original', 'library_ids': ['K-evidence-method'], 'simulation_ids': [], 'chunks': [{'id': 'old', 'text': '旧来源正文'}]})
    old = {'project': project.to_dict(), 'workspace': meta(project.project_id), 'graph': None, 'reference_knowledge': []}
    write('public.json', {'projects': [old]})
    quote = '甲部门按事项登记。'
    bundle = {'project': {'status': 'graph_completed', 'graph_id': 'revision-source', 'ontology': {'entity_types': [{'name': 'Organization', 'description': '组织', 'is_actor': True, 'attributes': []}], 'edge_types': []}, 'workspace': {'question': '观察登记', 'mode': 'prediction', 'material_scope': 'case_material', 'sources': [{'filename': 'curated.md', 'characters': len(quote)}], 'chunks': [{'id': 'new', 'text': quote}]}}, 'graph': {'graph_id': 'revision-source', 'nodes': [{'uuid': 'n1', 'name': '甲部门', 'labels': ['Entity', 'Organization'], 'summary': quote, 'attributes': {'source_id': 'e1', 'source_quote': quote, 'source_evidence': [{'episode_id': 'e1', 'source_quote': quote}]}}], 'edges': [], 'source_episodes': {'e1': {'text': quote, 'metadata': {}}}}}
    path = tmp_path / 'bundle.json'
    if boundary == 'fresh_analysis':
        bundle['project']['workspace']['analysis'] = {'summary': '仅分析新材料', 'source_chunks': [{'id': 'new', 'text': quote}], 'findings': [{'text': quote, 'refs': ['new']}], 'mechanisms': [], 'gaps': [], 'hypotheses': []}
    if boundary == 'source_review':
        bundle['project']['workspace']['case_source_review'] = {'version': 'source-review-v2', 'review_status': 'ai_source_review', 'changes': [{'uuid': 'n1', 'source_id': 'e1', 'reason': '来源修订审计'}]}
        bundle['project']['workspace']['case_semantic_review'] = {'version': 'semantic-review-v1', 'review_status': 'ai_source_review', 'changes': [{'operation': 'narrow_node_summary', 'uuid': 'n1'}]}
    path.write_text(json.dumps(bundle, ensure_ascii=False))
    module_path = Path(__file__).resolve().parents[2] / 'deploy' / 'promote_case_revision.py'
    spec = importlib.util.spec_from_file_location('promote_case_revision', module_path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setattr(sys, 'argv', ['promote', '--bundle', str(path), '--target', project.project_id])
    if boundary == 'existing_history':
        entry = meta(project.project_id)
        entry['simulation_ids'] = ['sim_existing']
        write('projects/' + project.project_id + '.json', entry)
        with pytest.raises(AssertionError, match='frozen source revision'):
            module.main()
        assert ProjectManager.get_extracted_text(project.project_id) == '旧来源正文'
        assert read('public.json')['projects'][0] == old
        return
    if boundary == 'failed_write':
        from app.api import workbench
        actual_write = workbench.write
        failures = []
        def fail_once(name, value):
            if name == 'public.json' and not failures:
                failures.append(name)
                raise OSError('simulated publication failure')
            return actual_write(name, value)
        monkeypatch.setattr(workbench, 'write', fail_once)
        with pytest.raises(OSError, match='publication failure'):
            module.main()
        assert ProjectManager.get_extracted_text(project.project_id) == '旧来源正文'
        assert ProjectManager.get_project(project.project_id).graph_id is None
        assert read('public.json')['projects'][0] == old
        assert meta(project.project_id)['chunks'] == old['workspace']['chunks']
        return
    if boundary == 'concurrent_publication':
        from app.services.graph_builder import GraphBuilderService
        actual_export = GraphBuilderService.get_graph_data
        def publish_other_during_export(self, graph_id):
            result = actual_export(self, graph_id)
            latest = read('public.json')
            latest['projects'].append({'project': {'project_id': 'proj_other', 'name': '另一案例'}})
            write('public.json', latest)
            return result
        monkeypatch.setattr(GraphBuilderService, 'get_graph_data', publish_other_during_export)
    module.main()
    published = read('public.json')['projects']
    result = next(x for x in published if x['project']['project_id'] == project.project_id)
    if boundary == 'concurrent_publication':
        assert any(x['project']['project_id'] == 'proj_other' for x in published)
    assert result['project']['project_id'] == project.project_id
    assert result['project']['name'] == '南京南站：跨区域协同案例'
    assert meta(project.project_id)['workspace_id'] == 'owner-original'
    assert meta(project.project_id)['chunks'] == bundle['project']['workspace']['chunks']
    assert meta(project.project_id)['analysis'] == bundle['project']['workspace'].get('analysis')
    if boundary == 'source_review':
        assert result['workspace']['case_source_review'] == bundle['project']['workspace']['case_source_review']
        assert result['workspace']['case_semantic_review'] == bundle['project']['workspace']['case_semantic_review']
        assert result['workspace']['source_revision']['review_basis'] == {'source_graph_id': 'revision-source', 'version': 'source-review-v2', 'record_ids_scope': 'original_source_revision', 'semantic_review_version': 'semantic-review-v1'}
    node = result['graph']['nodes'][0]
    new_episode = node['attributes']['source_id']
    assert new_episode != 'e1'
    assert result['graph']['source_episodes'][new_episode]['text'] == quote
    assert node['attributes']['source_evidence'][0]['episode_id'] == new_episode
    backup = next((tmp_path / 'backups').iterdir())
    assert (backup / 'extracted_text.txt').read_text() == '旧来源正文'
    assert json.loads((backup / 'public-case.json').read_text())['project']['graph_id'] is None
    assert LocalGraphClient().graph.store.get('graph', result['graph']['graph_id'])
