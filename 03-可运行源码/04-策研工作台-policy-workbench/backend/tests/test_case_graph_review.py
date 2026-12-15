"""Review runs on temporary stores only; no model/provider requests."""
import copy
import importlib.util
import json
import sqlite3
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('case_graph_review', ROOT / 'qa/review_nanjing_graph.py')
review = importlib.util.module_from_spec(spec)
spec.loader.exec_module(review)
MATERIAL = (ROOT / 'cases/nanjing-south/case-materials-extended.md').read_text()


@pytest.fixture
def bundle(tmp_path, monkeypatch):
    gid, pid = 'policy_fixture', 'proj_fixture'
    sec = review.sections(MATERIAL)
    texts = [''] * 12
    number_ref = {}
    for index, (number, section) in enumerate(sec.items()):
        slot = index % 12
        number_ref[number] = 'ep' + str(slot)
        texts[slot] += '\n### ' + number + '\n' + section['original_excerpt'] + '\n' + section['material_summary'] + '\n'
    # The real imported episode contains adjacent T02-P168/P169 together.
    # Preserve that identity-proof contract in the positive fixture.
    texts[10] += '\n' + sec['E48']['original_excerpt'] + '\n'
    types = ['ServiceEnterprise', 'ResourceInput', 'Facility', 'EvidenceRecord', 'WorkflowProcess',
             'GovernmentDepartment', 'CoordinationBody', 'SourceDocument', 'PolicyDocument', 'OperationalRule',
             'DigitalPlatform', 'DataInterface', 'RailwayAuthority', 'AdministrativeRegion', 'ServiceDomain']
    schemas = {
        'DOCUMENTED_IN': [('ServiceEnterprise', 'SourceDocument'), ('CoordinationBody', 'SourceDocument')],
        'ESTABLISHES': [('PolicyDocument', 'CoordinationBody')],
        'FOLLOWS_RULE': [('WorkflowProcess', 'OperationalRule')],
        'COLLABORATES_WITH': [('ServiceEnterprise', 'ServiceEnterprise')],
        'OPERATES': [('ServiceEnterprise', 'DigitalPlatform')],
        'DATA_NOT_PROVIDED_TO': [('RailwayAuthority', 'ServiceEnterprise')],
        'PARTICIPATES_IN': [('AdministrativeRegion', 'CoordinationBody')],
        'AUDITED_BY': [('ServiceDomain', 'GovernmentDepartment')],
    }
    external = {'entity_types': [{'name': t, 'is_actor': t in ['ServiceEnterprise', 'CoordinationBody', 'GovernmentDepartment'], 'description': t, 'attributes': []} for t in types],
                'edge_types': [{'name': n, 'description': n, 'attributes': [], 'source_targets': [{'source': a, 'target': b} for a, b in pairs]} for n, pairs in schemas.items()]}
    ontology = {'entities': {t: t for t in types}, 'entity_attributes': {t: {} for t in types},
                'entity_actor_flags': {t: t in ['ServiceEnterprise', 'CoordinationBody', 'GovernmentDepartment'] for t in types},
                'edges': list(schemas), 'edge_schema': {n: {'description': n, 'attributes': {}, 'source_targets': [{'source': a, 'target': b} for a, b in pairs]} for n, pairs in schemas.items()}}
    records = [['graph', gid, gid, {'graph_id': gid, 'ontology': ontology}]]
    records += [['episode', 'ep' + str(i), gid, {'uuid_': 'ep' + str(i), 'graph_id': gid, 'data': text, 'processed': True, 'metadata': {}}] for i, text in enumerate(texts)]

    def node(ident, name, typ, number):
        quote = sec[number]['original_excerpt']
        ref = number_ref[number]
        value = {'uuid_': ident, 'name': name, 'labels': ['Entity', typ], 'summary': name + '原摘要', 'created_at': '2026-01-01',
                 'attributes': {'is_actor': ontology['entity_actor_flags'][typ], 'source_id': ref, 'source_quote': quote,
                                'source_evidence': [{'episode_id': ref, 'source_quote': quote}]}}
        records.append(['node', ident, gid, value])

    node('full', review.FULL_NAME, 'ServiceEnterprise', 'E05')
    node('short', review.ALIAS, 'ServiceEnterprise', 'E10')
    node('committee', '综合管理委员会', 'CoordinationBody', 'E03')
    node('office', '综合管理办公室', 'CoordinationBody', 'E03')
    node('law', '《南京市铁路南京南站地区综合管理办法》', 'PolicyDocument', 'E03')
    node('doc', 'S01', 'SourceDocument', 'E05')
    node('periodic', '周期性任务', 'WorkflowProcess', 'E28')
    node('rules', '工单规则', 'OperationalRule', 'E25')

    def edge(ident, src, tgt, relation, number, fact):
        ref, quote = number_ref[number], sec[number]['original_excerpt']
        value = {'uuid_': ident, 'source_node_uuid': src, 'target_node_uuid': tgt, 'name': relation, 'fact_type': relation, 'fact': fact,
                 'episodes': [ref], 'attributes': {'source_id': ref, 'source_quote': quote, 'source_evidence': [{'episode_id': ref, 'source_quote': quote}]}}
        records.append(['edge', ident, gid, value])

    edge('document-full', 'full', 'doc', 'DOCUMENTED_IN', 'E05', '作者记载企业')
    edge('document-short', 'short', 'doc', 'DOCUMENTED_IN', 'E05', '作者记载企业')
    edge('company-self', 'full', 'short', 'COLLABORATES_WITH', 'E05', '模型误拆同一主体')
    edge('establishes', 'law', 'committee', 'ESTABLISHES', 'E03', '文件设立委员会')
    edge('committee-doc', 'committee', 'doc', 'DOCUMENTED_IN', 'E03', '作者记载委员会')
    edge('period-rule', 'periodic', 'rules', 'FOLLOWS_RULE', 'E28', '周期性任务遵循工单规则')
    project = {'project_id': pid, 'graph_id': gid, 'status': 'graph_completed', 'ontology': external}
    workspace = {'project_id': pid, 'workspace_id': 'ws_private', 'simulation_ids': [], 'chunks': [{'id': 'C_original', 'text': '原分析片段'}], 'analysis': {'summary': '保持原分析'}}
    upload = tmp_path / 'isolated-store'
    upload.mkdir()
    from app.config import Config
    monkeypatch.setattr(Config, 'UPLOAD_FOLDER', str(upload))
    with sqlite3.connect(upload / 'graph.sqlite3') as db:
        db.execute('CREATE TABLE objects(kind TEXT,id TEXT,graph_id TEXT,body TEXT,PRIMARY KEY(kind,id))')
        db.executemany('INSERT INTO objects VALUES(?,?,?,?)', [(a, b, c, json.dumps(d, ensure_ascii=False)) for a, b, c, d in records])
    for path, value in [(upload / 'projects' / pid / 'project.json', project), (upload / 'workbench/projects' / (pid + '.json'), workspace)]:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, ensure_ascii=False))
    return upload, project, workspace, records, number_ref


def test_pure_review_merges_identity_and_references_without_mutating_input(bundle):
    _, project, workspace, records, refs = bundle
    before = copy.deepcopy(records)
    result, revised_project, revised_workspace, changelog = review.prepare_review(records, project, workspace, MATERIAL)
    assert records == before
    nodes = {r[1]: r[3] for r in result if r[0] == 'node'}
    edges = {r[1]: r[3] for r in result if r[0] == 'edge'}
    assert 'short' not in nodes and 'company-self' not in edges and 'establishes' not in edges and 'period-rule' not in edges
    assert nodes['full']['attributes']['aliases'] == ['交控万物']
    assert nodes['full']['attributes']['alias_evidence'][0]['episode_id'] == refs['E05']
    assert {p['episode_id'] for p in nodes['full']['attributes']['source_evidence']} >= {refs['E05'], refs['E10']}
    assert len([e for e in edges.values() if e['name'] == 'DOCUMENTED_IN' and e['source_node_uuid'] == 'full']) == 1
    assert nodes['committee']['attributes']['is_actor'] is False
    assert nodes['office']['attributes']['is_actor'] is False
    assert nodes['committee']['attributes']['source_quote'] == review.HISTORY
    assert '2026' in edges['committee-doc']['fact'] and edges['committee-doc']['attributes']['source_quote'] == review.HISTORY
    assert revised_workspace['analysis'] == workspace['analysis']
    assert revised_workspace['chunks'] == workspace['chunks']
    assert changelog['review_status'] == 'ai_source_review'
    assert {x['name'] for x in revised_project['ontology']['edge_types']} >= set(review.SCHEMAS)
    review.validate_records(result)


def test_grounded_additions_have_narrow_schema_and_correct_sources(bundle):
    _, project, workspace, records, refs = bundle
    result, _, _, _ = review.prepare_review(records, project, workspace, MATERIAL)
    nodes = {r[1]: r[3] for r in result if r[0] == 'node'}
    edges = [r[3] for r in result if r[0] == 'edge']
    assert len([e for e in edges if e['name'] == 'INTRODUCES_RESOURCE']) == 3
    assert len([e for e in edges if e['name'] == 'HAS_ASSET_RECORD']) == 5
    assert len([e for e in edges if e['name'] == 'NEXT_STEP']) == 3
    assert len([e for e in edges if e['name'] == 'PRODUCES_RECORD']) == 1
    for edge in edges:
        if edge['name'] in review.SCHEMAS:
            src, tgt, _ = review.SCHEMAS[edge['name']]
            assert src in nodes[edge['source_node_uuid']]['labels'] and tgt in nodes[edge['target_node_uuid']]['labels']
            assert edge['attributes']['review_status'] == 'ai_source_review'
    archive = next(n for n in nodes.values() if n['name'] == '编码档案')
    assert archive['attributes']['category_abstraction'] is True and archive['attributes']['source_id'] == refs['E17']
    record = next(n for n in nodes.values() if n['name'] == '作业记录')
    assert record['attributes']['source_id'] == refs['E35']
    for name in ['市交通', '城管', '公安', '规划']:
        obj = next(n for n in nodes.values() if n['name'] == name)
        assert obj['attributes']['current_authority_status'] == 'unverified'
        assert obj['attributes']['source_nature'] == 'CaseAuthorClaim'
        assert not any(obj['uuid_'] in (e['source_node_uuid'], e['target_node_uuid']) for e in edges)


def test_missing_quote_skips_addition_instead_of_inventing_episode(bundle):
    _, project, workspace, records, refs = bundle
    rows = copy.deepcopy(records)
    quote = '案例列举消防喷淋、路灯、电梯、垃圾箱和井盖等设施的编码档案，包含位置型号、状态、养护和维修记录。'
    for row in rows:
        if row[0] == 'episode':
            row[3]['data'] = row[3]['data'].replace(quote, '')
    result, _, _, notes = review.prepare_review(rows, project, workspace, MATERIAL)
    assert not any(r[0] == 'edge' and r[3]['name'] == 'HAS_ASSET_RECORD' for r in result)
    assert any(x['section'] == 'E17' for x in notes['skipped'])


def test_foreign_proof_and_invalid_direction_block_review(bundle):
    _, project, workspace, records, _ = bundle
    result, _, _, _ = review.prepare_review(records, project, workspace, MATERIAL)
    broken = copy.deepcopy(result)
    obj = next(r[3] for r in broken if r[0] == 'node')
    obj['attributes']['source_evidence'].append({'episode_id': 'other_graph', 'source_quote': '伪引用'})
    with pytest.raises(ValueError, match='foreign accumulated'):
        review.validate_records(broken)
    broken = copy.deepcopy(result)
    edge = next(r[3] for r in broken if r[0] == 'edge' and r[3]['name'] == 'INTRODUCES_RESOURCE')
    edge['source_node_uuid'], edge['target_node_uuid'] = edge['target_node_uuid'], edge['source_node_uuid']
    with pytest.raises(ValueError, match='direction'):
        review.validate_records(broken)


def test_dry_run_does_not_write_or_create_backup(bundle):
    upload, project, _, _, _ = bundle
    before = {str(p.relative_to(upload)): p.read_bytes() for p in upload.rglob('*') if p.is_file()}
    result = review.execute(upload, project['project_id'], MATERIAL)
    after = {str(p.relative_to(upload)): p.read_bytes() for p in upload.rglob('*') if p.is_file()}
    assert result['dry_run'] is True and before == after
    assert not (upload / 'backups').exists()


def test_fixture_apply_backups_and_second_apply_are_idempotent(bundle):
    upload, project, workspace, rows, _ = bundle
    first = review.execute(upload, project['project_id'], MATERIAL, apply=True)
    backup = Path(first['backup'])
    assert review.read_json(backup / 'project.json') == project
    assert review.read_json(backup / 'workspace.json') == workspace
    assert review.read_json(backup / 'original-model-native-graph.json') == sorted(rows, key=lambda r: (r[0], r[1]))
    with sqlite3.connect(backup / 'graph.sqlite3') as db:
        assert review.load_rows(db, project['graph_id']) == sorted(rows, key=lambda r: (r[0], r[1]))
    with sqlite3.connect(upload / 'graph.sqlite3') as db:
        before = review.load_rows(db, project['graph_id'])
    second = review.execute(upload, project['project_id'], MATERIAL, apply=True)
    with sqlite3.connect(upload / 'graph.sqlite3') as db:
        assert review.load_rows(db, project['graph_id']) == before
    assert second['already_applied'] is True and len(list((upload / 'backups').iterdir())) == 1


@pytest.mark.parametrize('boundary', ['building', 'pending_episode', 'simulation', 'report', 'published', 'derived_run', 'active_reader'])
def test_apply_refuses_in_use_or_incomplete_source(bundle, boundary):
    upload, project, workspace, _, _ = bundle
    if boundary == 'building':
        project['status'] = 'graph_building'
        review.atomic_json(upload / 'projects' / project['project_id'] / 'project.json', project)
    elif boundary == 'pending_episode':
        with sqlite3.connect(upload / 'graph.sqlite3') as db:
            row = json.loads(db.execute("SELECT body FROM objects WHERE kind='episode' LIMIT 1").fetchone()[0])
            row['processed'] = False
            db.execute("UPDATE objects SET body=? WHERE kind='episode' AND id=?", (json.dumps(row), row['uuid_']))
    elif boundary == 'simulation':
        workspace['simulation_ids'] = ['sim_old']
        review.atomic_json(upload / 'workbench/projects' / (project['project_id'] + '.json'), workspace)
    elif boundary == 'report':
        folder = upload / 'reports/rep_old'
        folder.mkdir(parents=True)
        review.atomic_json(folder / 'report.json', {'graph_id': project['graph_id']})
    elif boundary == 'published':
        review.atomic_json(upload / 'workbench/public.json', {'projects': [{'project': project}]})
    elif boundary == 'derived_run':
        with sqlite3.connect(upload / 'graph.sqlite3') as db:
            db.execute('INSERT INTO objects VALUES(?,?,?,?)', ('episode', 'run_ep', 'rungraph_old', json.dumps({'metadata': {'source_graph_id': project['graph_id']}})))
    else:
        from app.utils.zep_lifecycle import register_graph_reader
        register_graph_reader(project['graph_id'], 'fixture_reader')
    try:
        with pytest.raises(ValueError):
            review.execute(upload, project['project_id'], MATERIAL, apply=True)
        assert not (upload / 'backups').exists()
    finally:
        if boundary == 'active_reader':
            from app.utils.zep_lifecycle import unregister_graph_reader
            unregister_graph_reader(project['graph_id'], 'fixture_reader')


def test_metadata_failure_rolls_back_fixture_database_and_files(bundle, monkeypatch):
    upload, project, workspace, rows, _ = bundle
    original = review.atomic_json
    def fail_workspace(path, value):
        if path == upload / 'workbench/projects' / (project['project_id'] + '.json'):
            raise OSError('fixture workspace failure')
        original(path, value)
    monkeypatch.setattr(review, 'atomic_json', fail_workspace)
    with pytest.raises(OSError, match='fixture workspace failure'):
        review.execute(upload, project['project_id'], MATERIAL, apply=True)
    with sqlite3.connect(upload / 'graph.sqlite3') as db:
        assert review.load_rows(db, project['graph_id']) == sorted(rows, key=lambda r: (r[0], r[1]))
    assert review.read_json(upload / 'projects' / project['project_id'] / 'project.json') == project
    assert review.read_json(upload / 'workbench/projects' / (project['project_id'] + '.json')) == workspace


def test_existing_verified_alias_does_not_hide_duplicate_node(bundle):
    _, project, workspace, rows, _ = bundle
    nodes = {r[1]: r[3] for r in rows if r[0] == 'node'}
    nodes['full']['attributes']['aliases'] = ['交控万物']
    nodes['short']['attributes'].pop('source_evidence')
    nodes['short']['attributes']['attribute_evidence'] = {'scope': {'episode_id': nodes['short']['attributes']['source_id'], 'source_quote': nodes['short']['attributes']['source_quote']}}
    result, _, _, _ = review.prepare_review(rows, project, workspace, MATERIAL)
    assert not any(r[0] == 'node' and r[1] == 'short' for r in result)
    full = next(r[3] for r in result if r[0] == 'node' and r[1] == 'full')
    originals = full['attributes']['merged_original_attributes']
    assert originals[0]['attributes']['attribute_evidence']['scope'] == nodes['short']['attributes']['attribute_evidence']['scope']
    assert any(p['episode_id'] == nodes['short']['attributes']['source_id'] for p in full['attributes']['source_evidence'])


def test_nested_field_evidence_is_also_bound_to_this_graph(bundle):
    _, project, workspace, rows, _ = bundle
    result, _, _, _ = review.prepare_review(rows, project, workspace, MATERIAL)
    node = next(r[3] for r in result if r[0] == 'node')
    node['attributes']['attribute_evidence'] = {'scope': {'episode_id': 'foreign_episode', 'source_quote': '引用不属于本图'}}
    with pytest.raises(ValueError, match='foreign accumulated'):
        review.validate_records(result)


def test_changed_material_version_requires_new_source_revision(bundle):
    _, project, workspace, rows, _ = bundle
    result, project, workspace, _ = review.prepare_review(rows, project, workspace, MATERIAL)
    with pytest.raises(ValueError, match='different material version'):
        review.prepare_review(result, project, workspace, MATERIAL + '\n新的资料版本')


def test_unreviewed_historical_relation_blocks_instead_of_certifying_authority(bundle):
    _, project, workspace, rows, _ = bundle
    row = next(r for r in rows if r[0] == 'edge' and r[1] == 'committee-doc')
    row[3]['name'] = row[3]['fact_type'] = 'MANAGES'
    with pytest.raises(ValueError, match='historical institution relation'):
        review.prepare_review(rows, project, workspace, MATERIAL)


def test_other_graph_is_unchanged_by_fixture_apply(bundle):
    upload, project, _, _, _ = bundle
    with sqlite3.connect(upload / 'graph.sqlite3') as db:
        db.execute('INSERT INTO objects VALUES(?,?,?,?)', ('graph', 'unrelated', 'unrelated', json.dumps({'opaque': 'unrelated research'})))
    review.execute(upload, project['project_id'], MATERIAL, apply=True)
    with sqlite3.connect(upload / 'graph.sqlite3') as db:
        assert review.load_rows(db, 'unrelated') == [['graph', 'unrelated', 'unrelated', {'opaque': 'unrelated research'}]]


@pytest.mark.parametrize('arguments', [['--project', '../../another-project'], ['--expected-episodes', '11'], ['--output', 'occupied.json']])
def test_cli_invalid_parameters_never_reach_store_or_apply(tmp_path, monkeypatch, arguments):
    import sys
    from app.config import Config
    monkeypatch.setattr(Config, 'GRAPH_BACKEND', 'local')
    monkeypatch.chdir(tmp_path)
    (tmp_path / 'occupied.json').write_text('{"preserve":true}')
    monkeypatch.setattr(sys, 'argv', ['review', *arguments])
    monkeypatch.setattr(review, 'execute', lambda *args, **kwargs: pytest.fail('invalid CLI must not touch store'))
    with pytest.raises(SystemExit) as error:
        review.main()
    assert error.value.code == 2
    assert (tmp_path / 'occupied.json').read_text() == '{"preserve":true}'


def reviewed_document_fixture(bundle, edge_id):
    _, project, workspace, original, _ = bundle
    rows = copy.deepcopy(original)
    name, target_name, number, locator, ref, fact, _ = review.DOCUMENT_DELETIONS[edge_id]
    section = review.sections(MATERIAL)[number]
    header = '来源：' + locator + '；性质：' + section['nature'] + '。'
    data = header + '\n' + section['original_excerpt'] + '\n' + section['material_summary']
    rows.append(['episode', ref, project['graph_id'], {'uuid_': ref, 'data': data, 'processed': True, 'metadata': {}}])
    source = 'full'
    if name != review.FULL_NAME:
        source = 'review_source'
        rows.append(['node', source, project['graph_id'], {'uuid_': source, 'name': name, 'labels': ['Entity', 'OperationalRule'], 'summary': name,
                     'attributes': {'source_id': ref, 'source_quote': section['original_excerpt']}}])
    target = 'review_document'
    rows.append(['node', target, project['graph_id'], {'uuid_': target, 'name': target_name, 'labels': ['Entity', 'SourceDocument'], 'summary': target_name,
                 'attributes': {'source_id': ref, 'source_quote': header}}])
    rows.append(['edge', edge_id, project['graph_id'], {'uuid_': edge_id, 'name': 'DOCUMENTED_IN', 'fact_type': 'DOCUMENTED_IN', 'fact': fact,
                 'source_node_uuid': source, 'target_node_uuid': target, 'episodes': [ref],
                 'attributes': {'source_id': ref, 'source_quote': header, 'source_evidence': [{'episode_id': ref, 'source_quote': header}]}}])
    return project, workspace, rows


@pytest.mark.parametrize('edge_id', list(review.DOCUMENT_DELETIONS))
def test_only_individually_reviewed_unsupported_document_edges_are_deleted(bundle, edge_id):
    project, workspace, rows = reviewed_document_fixture(bundle, edge_id)
    result, _, _, audit = review.prepare_review(rows, project, workspace, MATERIAL)
    assert not any(row[0] == 'edge' and row[1] == edge_id for row in result)
    note = next(n for n in audit['changes'] if n.get('uuid') == edge_id and n['action'] == 'delete_edge')
    assert note['reason'] and note['original_primary_proof']['source_quote'] and note['review_status'] == 'ai_source_review'


def test_reviewed_document_uuid_cannot_delete_a_changed_claim(bundle):
    edge_id = next(iter(review.DOCUMENT_DELETIONS))
    project, workspace, rows = reviewed_document_fixture(bundle, edge_id)
    next(r[3] for r in rows if r[0] == 'edge' and r[1] == edge_id)['fact'] = '一条新的未经审阅的事实'
    with pytest.raises(ValueError, match='deletion changed'):
        review.prepare_review(rows, project, workspace, MATERIAL)


def test_unknown_unsupported_document_relation_still_blocks(bundle):
    edge_id = '1b2e1c3aef7abae29471d4f97b27f31a'
    project, workspace, rows = reviewed_document_fixture(bundle, edge_id)
    row = next(r for r in rows if r[0] == 'edge' and r[1] == edge_id)
    row[1] = row[3]['uuid_'] = 'an_unknown_document_edge'
    with pytest.raises(ValueError, match='supported DOCUMENTED_IN'):
        review.prepare_review(rows, project, workspace, MATERIAL)


def test_meeting_mechanism_keeps_type_but_cannot_become_simulation_actor(bundle):
    _, project, workspace, original, refs = bundle
    rows = copy.deepcopy(original)
    section = review.sections(MATERIAL)['E53']
    rows.append(['node', review.MEETING_NODE, project['graph_id'], {'uuid_': review.MEETING_NODE, 'name': '联系会议', 'labels': ['Entity', 'CoordinationBody'], 'summary': '模型将联系会议误设为协调组织',
                 'attributes': {'is_actor': True, 'source_id': refs['E53'], 'source_quote': section['original_excerpt']}}])
    result, _, _, _ = review.prepare_review(rows, project, workspace, MATERIAL)
    node = next(r[3] for r in result if r[0] == 'node' and r[1] == review.MEETING_NODE)
    assert node['labels'] == ['Entity', 'CoordinationBody']
    assert node['attributes']['is_actor'] is False
    assert node['attributes']['source_quote'] == section['material_summary']
    assert node['attributes']['mechanism_status'] == 'interview_described_unverified'
    assert '并非专为运营企业服务' in node['summary']


def test_company_document_does_not_attribute_interview_funding_to_case_author(bundle):
    _, project, workspace, original, _ = bundle
    rows = copy.deepcopy(original)
    obj = copy.deepcopy(next(r[3] for r in rows if r[0] == 'edge' and r[1] == 'document-full'))
    obj['uuid_'] = 'c501e4560d2c977134a1de9d2f54e585'
    obj['fact'] = '正式案例稿记载交控万物成立于2024年，两方出资。'
    rows.append(['edge', obj['uuid_'], project['graph_id'], obj])
    result, _, _, _ = review.prepare_review(rows, project, workspace, MATERIAL)
    revised = next(r[3] for r in result if r[0] == 'edge' and r[1] == obj['uuid_'])
    assert '作者记载交控万物成立于2024年' in revised['fact']
    assert '不将访谈两方出资归为正式稿独立证明' in revised['fact']


def test_core_platform_interface_and_railway_limit_keep_identity_and_time_scope(bundle):
    _, project, workspace, rows, refs = bundle
    result, _, _, _ = review.prepare_review(rows, project, workspace, MATERIAL)
    nodes = {r[1]: r[3] for r in result if r[0] == 'node'}
    edges = [r[3] for r in result if r[0] == 'edge']
    platform = next(n for n in nodes.values() if n['name'] == '全域智能运营平台')
    assert platform['labels'] == ['Entity', 'DigitalPlatform']
    assert '城市小脑' not in platform['attributes'].get('aliases', [])
    assert platform['attributes']['source_id'] == refs['E14']
    assert platform['attributes']['evidence_kind'] == 'original_excerpt'
    assert any(e['name'] == 'OPERATES' and e['source_node_uuid'] == 'full' and e['target_node_uuid'] == platform['uuid_'] for e in edges)
    interface = next(n for n in nodes.values() if n['name'] == '企业与政府平台接口')
    assert interface['labels'] == ['Entity', 'DataInterface']
    assert interface['attributes']['connection_status'] == 'not_connected'
    assert interface['attributes']['source_date'] == '2025-10-22'
    assert interface['attributes']['latest_status'] == 'unverified'
    assert not any(e['name'] in ['HAS_INTERFACE_WITH', 'HAS_INFORMATION_INTERFACE'] for e in edges)
    negative = next(e for e in edges if e['name'] == 'DATA_NOT_PROVIDED_TO')
    assert nodes[negative['source_node_uuid']]['name'] == '铁路方面' and negative['target_node_uuid'] == 'full'
    assert negative['attributes']['source_date'] == '2026-01-28'
    assert negative['attributes']['identity_resolution_method'] == 'adjacent_edited_transcript_pronoun'
    assert '未逐音频核验' in negative['fact']
    assert {p['source_locator'].split('/')[0] for p in negative['attributes']['source_evidence']} >= {'E47', 'E48'}


def test_railway_negative_edge_requires_explicit_adjacent_identity_annotation(bundle):
    _, project, workspace, rows, _ = bundle
    quote = review.sections(MATERIAL)['E48']['original_excerpt']
    for row in rows:
        if row[0] == 'episode':
            row[3]['data'] = row[3]['data'].replace(quote, '')
    result, _, _, audit = review.prepare_review(rows, project, workspace, MATERIAL)
    assert not any(r[0] == 'edge' and r[3]['name'] == 'DATA_NOT_PROVIDED_TO' for r in result)
    assert any(n['section'] == 'E47/E48' for n in audit['skipped'])


def test_core_platform_requires_current_literal_name_instead_of_title(bundle):
    _, project, workspace, rows, _ = bundle
    quote = review.sections(MATERIAL)['E14']['original_excerpt']
    for row in rows:
        if row[0] == 'episode':
            row[3]['data'] = row[3]['data'].replace(quote, '')
    result, _, _, audit = review.prepare_review(rows, project, workspace, MATERIAL)
    assert not any(r[0] == 'node' and r[3]['name'] == '全域智能运营平台' for r in result)
    assert any(n['section'] == 'E14' for n in audit['skipped'])


def public_rule_fixture(bundle, edge_id):
    _, project, workspace, original, _ = bundle
    rows = copy.deepcopy(original)
    relation, source_name, target_name, section, fact, _ = review.PUBLIC_RULES[edge_id]
    data = '\n\n'.join(review.PUBLIC_SUMMARIES.values())
    rows.append(['episode', review.PUBLIC_EPISODE, project['graph_id'], {'uuid_': review.PUBLIC_EPISODE, 'data': data, 'processed': True, 'metadata': {}}])
    quote = review.PUBLIC_SUMMARIES[section]
    def obtain(name, is_source):
        existing = next((r[1] for r in rows if r[0] == 'node' and r[3]['name'] == name), None)
        if existing:
            return existing
        if name in ['雨花台区', '江宁区']:
            typ = 'AdministrativeRegion'
        elif name == review.GROUP_OFFICE:
            typ = 'CoordinationBody'
        elif name in ['市政设施养护', '环境卫生', '绿化养护']:
            typ = 'ServiceDomain'
        elif name == '南京市审计局':
            typ = 'GovernmentDepartment'
        elif name == '铁路相关区域':
            typ = 'RailwayAuthority'
        else:
            typ = 'SourceDocument'
        ident = 'af088c829d3d4cb2a4919afbf8c981f4' if name == '铁路相关区域' else ('public_source' if is_source else 'public_target')
        rows.append(['node', ident, project['graph_id'], {'uuid_': ident, 'name': name, 'labels': ['Entity', typ], 'summary': name,
                     'attributes': {'is_actor': typ != 'AdministrativeRegion', 'source_id': review.PUBLIC_EPISODE, 'source_quote': quote}}])
        return ident
    src, tgt = obtain(source_name, True), obtain(target_name, False)
    rows.append(['edge', edge_id, project['graph_id'], {'uuid_': edge_id, 'name': relation, 'fact_type': relation, 'fact': fact,
                 'source_node_uuid': src, 'target_node_uuid': tgt, 'episodes': [review.PUBLIC_EPISODE],
                 'attributes': {'source_id': review.PUBLIC_EPISODE, 'source_quote': quote}}])
    return project, workspace, rows


@pytest.mark.parametrize('edge_id', list(review.PUBLIC_RULES))
def test_last_thirteen_public_edges_use_exact_review_rules_and_dates(bundle, edge_id):
    project, workspace, rows = public_rule_fixture(bundle, edge_id)
    result, _, _, audit = review.prepare_review(rows, project, workspace, MATERIAL)
    rule = review.PUBLIC_RULES[edge_id]
    if rule[-1] is None:
        assert not any(r[0] == 'edge' and r[1] == edge_id for r in result)
        assert any(n['action'] == 'delete_edge' and n['uuid'] == edge_id for n in audit['changes'])
    else:
        edge = next(r[3] for r in result if r[0] == 'edge' and r[1] == edge_id)
        assert edge['fact'] == rule[-1]
        assert edge['attributes']['source_quote'] == review.PUBLIC_SUMMARIES[rule[3]]
        assert edge['attributes']['source_id'] == review.PUBLIC_EPISODE
        assert edge['attributes']['evidence_kind'] == 'public_summary'
        assert edge['attributes']['source_date'] == review.PUBLIC_DATES[rule[3]]
        assert review.HISTORY not in edge['attributes']['source_quote']
    if rule[2] == '铁路相关区域':
        region = next(r[3] for r in result if r[0] == 'node' and r[3]['name'] == '铁路相关区域')
        assert region['labels'] == ['Entity', 'AdministrativeRegion']
        assert region['attributes']['is_actor'] is False
        assert region['attributes']['original_model_classification']['labels'] == ['Entity', 'RailwayAuthority']


def test_changed_public_edge_uuid_requires_new_review(bundle):
    edge_id = '401ba3275be90aab2e289e9e6ba6a71c'
    project, workspace, rows = public_rule_fixture(bundle, edge_id)
    next(r[3] for r in rows if r[0] == 'edge' and r[1] == edge_id)['fact'] = '新的正式合同明确运营权'
    with pytest.raises(ValueError, match='public relation changed'):
        review.prepare_review(rows, project, workspace, MATERIAL)
