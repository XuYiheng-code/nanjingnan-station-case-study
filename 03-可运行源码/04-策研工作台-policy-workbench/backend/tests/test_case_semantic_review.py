"""Supplemental review uses isolated fixture stores; no provider calls."""
import copy
import importlib.util
import json
import sqlite3
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('semantic_review_test', ROOT / 'qa/review_nanjing_semantics.py')
review = importlib.util.module_from_spec(spec)
spec.loader.exec_module(review)
MATERIAL = (ROOT / 'cases/nanjing-south/case-materials-extended.md').read_text()
COMPANY_SUMMARY = review.COMPANY_OLD + '；南京交控万物城市运营服务有限公司的简称，由正式案例作者定义。；受访者称会根据历史数据分析适时做优化调整，并称综管办定期询问相关数据；南京交控万物城市运营服务有限公司的简称，由正式案例作者定义。；受访者称会根据历史数据分析适时做优化调整，并称综管办定期询问相关数据'


@pytest.fixture
def fixture(tmp_path, monkeypatch):
    gid, pid = review.GRAPH, review.PROJECT
    marker = {'version': 'nanjing-source-review-v2', 'material_sha256': review.MATERIAL_SHA, 'changes': [{'reason': 'original v2 audit'}]}
    ontology = {'entities': {'ServiceEnterprise': '企业'}, 'edges': ['MANAGES_SUPPLIER'],
                'edge_schema': {'MANAGES_SUPPLIER': {'source_targets': [{'source': 'ServiceEnterprise', 'target': 'ServiceEnterprise'}]}}}
    rows = [['graph', gid, gid, {'graph_id': gid, 'ontology': ontology, 'case_source_review': marker}]]
    for i in range(12):
        ref = review.EPISODE if i == 0 else 'fixture_episode_' + str(i)
        rows.append(['episode', ref, gid, {'data': review.QUOTE + ' ' + review._storage.FULL_NAME, 'processed': True, 'metadata': {}}])
    for ident, name, summary, source_summary in [(review.COMPANY, review._storage.FULL_NAME, COMPANY_SUMMARY, review.COMPANY_OLD), (review.SUPPLIER, '下游供应商', review.SUPPLIER_OLD, review.SUPPLIER_OLD)]:
        rows.append(['node', ident, gid, {'uuid_': ident, 'name': name, 'labels': ['Entity', 'ServiceEnterprise'], 'summary': summary,
                     'attributes': {'is_actor': True, 'source_id': review.EPISODE, 'source_quote': review.QUOTE,
                                    'source_summaries': [{'episode_id': review.EPISODE, 'summary': source_summary}]}}])
    rows.append(['edge', review.EDGE, gid, {'uuid_': review.EDGE, 'name': 'MANAGES_SUPPLIER', 'fact_type': 'MANAGES_SUPPLIER',
                 'source_node_uuid': review.COMPANY, 'target_node_uuid': review.SUPPLIER,
                 'fact': '受访者描述企业管理下游供应商，通过岗位业务接单组织服务', 'episodes': [review.EPISODE],
                 'attributes': {'source_id': review.EPISODE, 'source_quote': review.QUOTE}}])
    workspace = {'project_id': pid, 'simulation_ids': [], 'analysis': {'summary': '独立分析保持'}, 'case_source_review': copy.deepcopy(marker)}
    project = {'project_id': pid, 'graph_id': gid, 'status': 'graph_completed', 'workspace': copy.deepcopy(workspace)}
    upload = tmp_path / 'isolated'; upload.mkdir()
    from app.config import Config
    monkeypatch.setattr(Config, 'UPLOAD_FOLDER', str(upload))
    with sqlite3.connect(upload / 'graph.sqlite3') as db:
        db.execute('CREATE TABLE objects(kind TEXT,id TEXT,graph_id TEXT,body TEXT,PRIMARY KEY(kind,id))')
        db.executemany('INSERT INTO objects VALUES(?,?,?,?)', [(a,b,c,json.dumps(d,ensure_ascii=False)) for a,b,c,d in rows])
    for path,value in [(upload/'projects'/pid/'project.json',project),(upload/'workbench/projects'/(pid+'.json'),workspace)]:
        path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(value,ensure_ascii=False))
    return upload, rows, project, workspace


def test_only_wrong_edge_removed_and_original_v2_kept(fixture):
    _,rows,p,w=fixture; before=copy.deepcopy(rows)
    out,newp,neww,audit=review.prepare_review(rows,p,w,MATERIAL)
    assert rows==before and len(out)==len(rows)-1
    assert not any(r[0]=='edge' for r in out)
    assert neww['case_source_review']==w['case_source_review']
    assert neww['analysis']==w['analysis']
    assert audit['version']==review.VERSION and len(audit['changes'])==3
    nodes={r[1]:r[3] for r in out if r[0]=='node'}
    assert nodes[review.SUPPLIER]['summary']==review.SUPPLIER_NEW
    assert nodes[review.SUPPLIER]['attributes']['original_model_summary']==review.SUPPLIER_OLD
    assert nodes[review.COMPANY]['attributes']['original_model_summary']==COMPANY_SUMMARY
    assert nodes[review.COMPANY]['attributes']['source_summaries'][0]['summary']==review.COMPANY_NEW
    assert newp['workspace']['case_semantic_review']==neww['case_semantic_review']


@pytest.mark.parametrize('change',['summary','source_summary','node_name','edge_endpoint','edge_fact','edge_episode','edge_quote','v2','project','material'])
def test_changed_inputs_are_blocked(fixture,change):
    _,rows,p,w=fixture;rows=copy.deepcopy(rows);p=copy.deepcopy(p);w=copy.deepcopy(w);material=MATERIAL
    n=next(r[3] for r in rows if r[0]=='node' and r[1]==review.SUPPLIER)
    e=next(r[3] for r in rows if r[0]=='edge')
    if change=='summary': n['summary']+='变更'
    elif change=='source_summary': n['attributes']['source_summaries'][0]['summary']+='变更'
    elif change=='node_name': n['name']='另一个供应商'
    elif change=='edge_endpoint': e['target_node_uuid']=review.COMPANY
    elif change=='edge_fact': e['fact']+='变更'
    elif change=='edge_episode': e['episodes'].append('fixture_episode_1')
    elif change=='edge_quote': e['attributes']['source_quote']='外部引文'
    elif change=='v2': w['case_source_review']['version']='wrong'
    elif change=='project': p['project_id']='proj_other'
    elif change=='material': material+='changed'
    with pytest.raises(ValueError):review.prepare_review(rows,p,w,material)


def test_readonly_preview_never_writes(fixture):
    upload,_,p,_=fixture
    before={str(x.relative_to(upload)):x.read_bytes() for x in upload.rglob('*') if x.is_file()}
    result=review.execute(upload,p['project_id'],MATERIAL)
    assert result['dry_run'] and result['before']['edge']==1 and result['after']['edge']==0
    assert before=={str(x.relative_to(upload)):x.read_bytes() for x in upload.rglob('*') if x.is_file()}


def test_fixture_apply_backups_and_second_apply_are_idempotent(fixture):
    upload,rows,p,w=fixture
    result=review.execute(upload,p['project_id'],MATERIAL,apply=True)
    assert result['committed']
    backup=Path(result['backup'])
    assert review._storage.read_json(backup/'workspace.json')==w
    assert review._storage.read_json(backup/'project.json')==p
    assert review.execute(upload,p['project_id'],MATERIAL,apply=True)['already_applied']
    assert len(list((upload/'backups').iterdir()))==1


@pytest.mark.parametrize('boundary',['incomplete','history','published'])
def test_apply_unused_barriers_remain_active(fixture,boundary):
    upload,_,p,w=fixture
    if boundary=='incomplete':
        with sqlite3.connect(upload/'graph.sqlite3') as db:
            row=json.loads(db.execute("SELECT body FROM objects WHERE kind='episode' AND id=?",(review.EPISODE,)).fetchone()[0]);row['processed']=False
            db.execute("UPDATE objects SET body=? WHERE kind='episode' AND id=?",(json.dumps(row),review.EPISODE))
    elif boundary=='history':
        w['simulation_ids']=['sim_existing'];review._storage.atomic_json(upload/'workbench/projects'/(p['project_id']+'.json'),w)
    else:review._storage.atomic_json(upload/'workbench/public.json',{'projects':[{'project':{'project_id':p['project_id']}}]})
    with pytest.raises(ValueError):review.execute(upload,p['project_id'],MATERIAL,apply=True)


def test_file_failure_rolls_back_sql_and_metadata(fixture,monkeypatch):
    upload,rows,p,w=fixture
    atomic=review._storage.atomic_json
    def fail_workspace(path,value):
        if path==upload/'workbench/projects'/(p['project_id']+'.json'):raise OSError('fixture write failure')
        return atomic(path,value)
    monkeypatch.setattr(review._storage,'atomic_json',fail_workspace)
    with pytest.raises(OSError):review.execute(upload,p['project_id'],MATERIAL,apply=True)
    with sqlite3.connect(upload/'graph.sqlite3') as db:assert review._storage.load_rows(db,p['graph_id'])==sorted(rows,key=lambda r:(r[0],r[1]))
    assert review._storage.read_json(upload/'projects'/p['project_id']/'project.json')==p
    assert review._storage.read_json(upload/'workbench/projects'/(p['project_id']+'.json'))==w


def test_idempotency_rejects_changed_applied_summary(fixture):
    _,rows,p,w=fixture
    out,newp,neww,_=review.prepare_review(rows,p,w,MATERIAL)
    next(r[3] for r in out if r[0]=='node' and r[1]==review.SUPPLIER)['summary']='错误地重新指定归属'
    with pytest.raises(ValueError,match='Applied node audit guard'):
        review.prepare_review(out,newp,neww,MATERIAL)


def test_native_project_without_api_workspace_uses_separate_workspace(fixture):
    _,rows,p,w=fixture
    del p['workspace']
    out,newp,neww,_=review.prepare_review(rows,p,w,MATERIAL)
    assert 'workspace' not in newp and newp==p
    assert review.prepare_review(out,newp,neww,MATERIAL)[3]['already_reviewed']
