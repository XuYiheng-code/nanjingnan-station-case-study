"""Dated role review only writes disposable fixture stores."""
import copy
import importlib.util
import json
import sqlite3
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('office_review_test', ROOT / 'qa/review_nanjing_office_actor.py')
review = importlib.util.module_from_spec(spec); spec.loader.exec_module(review)
MATERIAL = (ROOT / 'cases/nanjing-south/case-materials-extended.md').read_text()


@pytest.fixture
def fixture(tmp_path, monkeypatch):
    gid, pid = review.GRAPH, review.PROJECT
    marker = {'version': 'nanjing-source-review-v2', 'material_sha256': review.MATERIAL_SHA, 'changes': ['unchanged base']}
    semantic = {'version': 'nanjing-semantic-review-v1', 'material_sha256': review.MATERIAL_SHA, 'changes': ['unchanged semantic'], 'statement': 'original'}
    ontology = {'entities': {'CoordinationBody': '协调机构', 'SourceDocument': '文档'}, 'entity_actor_flags': {'CoordinationBody': True, 'SourceDocument': False},
                'edges': ['DOCUMENTED_IN'], 'edge_schema': {'DOCUMENTED_IN': {'source_targets': [{'source': 'CoordinationBody', 'target': 'SourceDocument'}]}}}
    rows = [['graph', gid, gid, {'graph_id': gid, 'ontology': ontology, 'case_source_review': marker, 'case_semantic_review': semantic}]]
    for i in range(12):
        ref = review.EPISODE if i == 0 else 'fixture_' + str(i)
        rows.append(['episode', ref, gid, {'data': '\n'.join(review._storage.PUBLIC_SUMMARIES.values()), 'processed': True, 'metadata': {}}])
    rows.append(['node', review.HISTORICAL_OFFICE, gid, {'uuid_': review.HISTORICAL_OFFICE, 'name': '综合管理办公室', 'labels': ['Entity','CoordinationBody'], 'summary': '2013历史机构，2026待核',
                 'attributes': {'is_actor': False, 'source_id': review.EPISODE, 'source_quote': review._storage.PUBLIC_SUMMARIES['O01']}}])
    for ident,(number,target,fact) in review.RULES.items():
        quote = review._storage.PUBLIC_SUMMARIES[number]
        rows.append(['node', target, gid, {'uuid_': target, 'name': review._storage.PUBLIC_DOCUMENTS[number], 'labels': ['Entity','SourceDocument'], 'summary': '来源',
                     'attributes': {'is_actor': False, 'source_id': review.EPISODE, 'source_quote': quote}}])
        rows.append(['edge', ident, gid, {'uuid_': ident, 'name': 'DOCUMENTED_IN', 'fact_type': 'DOCUMENTED_IN', 'source_node_uuid': review.HISTORICAL_OFFICE,
                     'target_node_uuid': target, 'fact': fact, 'episodes': [review.EPISODE], 'attributes': {'source_id': review.EPISODE, 'source_quote': quote}}])
    project = {'project_id': pid, 'graph_id': gid, 'status': 'graph_completed'}
    workspace = {'project_id': pid, 'simulation_ids': [], 'analysis': {'summary': 'unchanged'}, 'case_source_review': copy.deepcopy(marker), 'case_semantic_review': copy.deepcopy(semantic)}
    upload = tmp_path/'isolated';upload.mkdir()
    from app.config import Config
    monkeypatch.setattr(Config,'UPLOAD_FOLDER',str(upload))
    with sqlite3.connect(upload/'graph.sqlite3') as db:
        db.execute('CREATE TABLE objects(kind TEXT,id TEXT,graph_id TEXT,body TEXT,PRIMARY KEY(kind,id))')
        db.executemany('INSERT INTO objects VALUES(?,?,?,?)',[(a,b,c,json.dumps(d,ensure_ascii=False)) for a,b,c,d in rows])
    for path,value in [(upload/'projects'/pid/'project.json',project),(upload/'workbench/projects'/(pid+'.json'),workspace)]:
        path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(value,ensure_ascii=False))
    return upload,rows,project,workspace


def test_one_dated_role_and_three_source_edges_no_identity_merge(fixture):
    _,rows,p,w=fixture;before=copy.deepcopy(rows)
    out,newp,neww,audit=review.prepare_review(rows,p,w,MATERIAL)
    assert rows==before and len(out)==len(rows)+1 and newp==p
    node=next(r[3] for r in out if r[0]=='node' and r[1]==review.OFFICE)
    assert node['attributes']['is_actor'] and node['attributes']['aliases']==[]
    assert node['attributes']['current_authority_status']=='unverified'
    assert node['attributes']['identity_with_2013_office']=='unverified_not_merged'
    assert len(node['attributes']['source_evidence'])==3
    assert next(r[3] for r in out if r[1]==review.HISTORICAL_OFFICE)['attributes']['is_actor'] is False
    assert all(r[3]['source_node_uuid']==review.OFFICE for r in out if r[0]=='edge')
    old=copy.deepcopy(neww['case_semantic_review']);del old['actor_scope_review']
    assert old==w['case_semantic_review'] and neww['case_source_review']==w['case_source_review']
    assert neww['analysis']==w['analysis'] and len(audit['changes'])==4


@pytest.mark.parametrize('change',['historical_actor','target','fact','proof','missing_edge','existing_actor','missing_quote','semantic_marker','material'])
def test_unreviewed_changes_block(fixture,change):
    _,rows,p,w=fixture;rows=copy.deepcopy(rows);w=copy.deepcopy(w);material=MATERIAL
    e=next(r[3] for r in rows if r[0]=='edge')
    if change=='historical_actor': next(r[3] for r in rows if r[1]==review.HISTORICAL_OFFICE)['attributes']['is_actor']=True
    elif change=='target':e['target_node_uuid']=next(r[1] for r in rows if r[0]=='node' and r[1]!=e['target_node_uuid'] and r[1]!=review.HISTORICAL_OFFICE)
    elif change=='fact':e['fact']+='现场授权'
    elif change=='proof':e['attributes']['source_quote']='南站综管办'
    elif change=='missing_edge':rows=[r for r in rows if not(r[0]=='edge' and r[1]==e['uuid_'])]
    elif change=='existing_actor':next(r[3] for r in rows if r[0]=='node' and r[1]!=review.HISTORICAL_OFFICE)['name']='南站综管办'
    elif change=='missing_quote':
        for r in rows:
            if r[0]=='episode':r[3]['data']=r[3]['data'].replace(review._storage.PUBLIC_SUMMARIES['O03'],'')
    elif change=='semantic_marker':w['case_semantic_review']['version']='other'
    elif change=='material':material+='changed'
    with pytest.raises(ValueError):review.prepare_review(rows,p,w,material)


def test_dryrun_never_writes(fixture):
    upload,_,p,_=fixture
    before={str(x.relative_to(upload)):x.read_bytes() for x in upload.rglob('*') if x.is_file()}
    r=review.execute(upload,p['project_id'],MATERIAL)
    assert r['dry_run'] and r['after']['node']==r['before']['node']+1 and r['after']['edge']==r['before']['edge']
    assert before=={str(x.relative_to(upload)):x.read_bytes() for x in upload.rglob('*') if x.is_file()}


def test_fixture_apply_backup_then_idempotent(fixture):
    upload,_,p,w=fixture
    result=review.execute(upload,p['project_id'],MATERIAL,apply=True)
    assert result['committed'] and review._storage.read_json(Path(result['backup'])/'workspace.json')==w
    assert review.execute(upload,p['project_id'],MATERIAL,apply=True)['already_applied']
    assert len(list((upload/'backups').iterdir()))==1


def test_simulation_history_blocks_apply(fixture):
    upload,_,p,w=fixture;w['simulation_ids']=['sim_previous']
    review._storage.atomic_json(upload/'workbench/projects'/(p['project_id']+'.json'),w)
    with pytest.raises(ValueError,match='history'):review.execute(upload,p['project_id'],MATERIAL,apply=True)


def test_idempotency_blocks_changed_reviewed_fact(fixture):
    _,rows,p,w=fixture
    out,newp,neww,_=review.prepare_review(rows,p,w,MATERIAL)
    next(r[3] for r in out if r[0]=='edge')['fact']='2026现行全面管理权'
    with pytest.raises(ValueError,match='Reviewed source edge changed'):
        review.prepare_review(out,newp,neww,MATERIAL)
