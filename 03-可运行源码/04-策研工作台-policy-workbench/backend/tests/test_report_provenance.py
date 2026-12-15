import json
from pathlib import Path
import pytest
from app.config import Config
from app.models.project import ProjectManager
from app.services.simulation_runner import SimulationRunner
from app.services.report_provenance import load_evidence,review_quotes,wrap_report


def test_rechecking_preserves_sources_and_actual_execution_scope():
    evidence={'sources':[{'text':'需要先明确现场协助职责。','label':'模拟动作；reddit/actions.jsonl:9'}],
              'edges':[],'actions':[],'manifest':{'recommendation_strategy':'random'},
              'run_state':{'current_round':2,'total_actions_count':72}}
    model_text=('# 条件化预演\n\n> 模型生成摘要：需要核对信息。\n\n'
                '> “需要先明确现场协助职责。”\n> （模拟观察；episodes:one；edge:two）\n\n'
                '> “各方已全面落实方案。”')
    once=review_quotes(model_text,evidence)
    assert review_quotes(once,evidence)==once
    assert once.count('**来源性质：')==2
    assert '模拟动作；reddit/actions.jsonl:9' in once
    assert '模型整理的图谱摘要（非逐字引文）' in once
    assert '> （模拟观察；episodes:one；edge:two）' in once
    full=wrap_report(once,evidence)
    assert '止于第2轮，共72条动作' in full
    assert wrap_report(full,evidence)==full


def quote_fixture(monkeypatch,quote_content):
    """Persist a synthetic action log; no model or live research data is used."""
    simulation_id='sim-quote-fixture'
    folder=Path(Config.OASIS_SIMULATION_DATA_DIR)/simulation_id
    (folder/'twitter').mkdir(parents=True)
    (folder/'state.json').write_text(json.dumps({'project_id':'project-fixture'}))
    action={'action_type':'QUOTE_POST','round':2,'agent_id':3,'agent_name':'合成主体',
            'timestamp':'fixture-time','action_args':{'quote_content':quote_content,'content':'被引用根帖原文'}}
    (folder/'twitter'/'actions.jsonl').write_text(json.dumps(action,ensure_ascii=False)+'\n')
    monkeypatch.setattr(ProjectManager,'get_extracted_text',lambda _:None)
    monkeypatch.setattr(SimulationRunner,'get_interview_history',lambda _:[])
    return load_evidence(simulation_id,'unused-graph')


def test_quote_post_speech_is_verified_and_appendix_attributes_the_response_not_root(monkeypatch):
    quote='请先明确一线反馈由谁确认，再讨论试行范围。'
    evidence=quote_fixture(monkeypatch,quote)
    source=next(item for item in evidence['sources'] if item['text']==quote)
    assert '模拟动作；twitter；第2轮；agent_id:3' in source['label']
    assert 'twitter/actions.jsonl:1' in source['label']
    reviewed=review_quotes('> “'+quote+'”\n\n> “没有保存过的模型发言。”',evidence)
    assert '来源性质：模拟动作；twitter；第2轮' in reviewed
    assert reviewed.count('尚未匹配原始逐字记录')==1
    assert [{key:item[key] for key in ('text','label','agent_id','platform','round','name')} for item in evidence['actions']]==[{'text':quote,'label':source['label'],'agent_id':3,'platform':'twitter','round':2,'name':'合成主体'}]
    assert evidence['actions'][0]['action_type']=='QUOTE_POST'
    assert evidence['actions'][0]['locator']=='twitter/actions.jsonl:1'
    assert evidence['actions'][0]['success'] is None  # Legacy records do not fabricate confirmed success.
    assert '不能确认发表成功' in source['label']
    wrapped=wrap_report(reviewed,evidence)
    appendix=wrapped.split('## 原始模拟动作摘录与定位',1)[1]
    assert quote in appendix and '被引用根帖原文' not in appendix


def test_quoted_root_context_is_not_attributed_as_the_quoting_actors_new_speech(monkeypatch):
    evidence=quote_fixture(monkeypatch,'这才是引用者的新回应。')
    root=next(item for item in evidence['sources'] if item['text']=='被引用根帖原文')
    assert root['label'].startswith('被引用原帖上下文（不是引用者的新发言')
    reviewed=review_quotes('> 被引用根帖原文',evidence)
    assert '不是引用者的新发言，原作者须另行核对' in reviewed


def test_initial_conditions_and_failed_attempts_cannot_be_presented_as_successful_actor_speech(monkeypatch):
    evidence=quote_fixture(monkeypatch,'失败的引用内容。')
    folder=Path(Config.OASIS_SIMULATION_DATA_DIR)/'sim-quote-fixture'
    actions=[{'action_type':'CREATE_INITIAL_POST','round':0,'agent_id':0,'agent_name':'合成主体',
              'success':True,'action_args':{'content':'研究者设置的方案起点。'}},
             {'action_type':'QUOTE_POST','round':2,'agent_id':3,'agent_name':'合成主体',
              'success':False,'action_args':{'quote_content':'失败的引用内容。'}}]
    (folder/'twitter'/'actions.jsonl').write_text('\n'.join(json.dumps(x,ensure_ascii=False) for x in actions)+'\n')
    evidence=load_evidence('sim-quote-fixture','unused-graph')
    assert evidence['sources'][0]['label'].startswith('研究者初始设定（非主体自然表态）')
    assert evidence['sources'][1]['label'].startswith('失败动作尝试（不能确认发表成功）')
    wrapped=wrap_report('# 合成报告',evidence)
    assert '## 原始模拟动作摘录与定位' not in wrapped


@pytest.mark.parametrize('invalid_quote',[None,'',{'fabricated':'reply'}])
def test_missing_or_nontext_quote_speech_is_not_replaced_by_the_root(monkeypatch,invalid_quote):
    evidence=quote_fixture(monkeypatch,invalid_quote)
    assert evidence['actions']==[]
    assert [source['text'] for source in evidence['sources']]==['被引用根帖原文']
