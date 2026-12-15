import json
from pathlib import Path

from app.api.workbench import relevant_action_context
from app.config import Config
from app.services.report_provenance import load_evidence, review_quotes


def action(text, **fields):
    return dict(text=text,success=True,round=2,platform='reddit',agent_id=3,name='合成主体',
                label='模拟动作；reddit；第2轮；agent_id:3；reddit/actions.jsonl:8',
                locator='reddit/actions.jsonl:8',action_type='CREATE_COMMENT',timestamp='2026-01-02',**fields)


def packets(context):
    return json.loads(context.rsplit('\n',1)[-1])


def test_raw_action_context_ranks_related_speech_with_bounded_verbatim_excerpt():
    text='普通背景。'*600+'登记费用承担需按合同核对。'+'其他事项。'*600
    selected=packets(relevant_action_context({'actions':[action('植被养护。'),action(text,trace_rowid=28)]},'登记费用承担'))
    first=selected[0]
    assert '登记费用承担需按合同核对。' in first['text']
    assert len(first['text'])<=2600 and first['excerpted'] is True
    start,end=first['character_range']
    assert first['text']==text[start-1:end]
    assert first['trace_rowid']==28 and first['locator']=='reddit/actions.jsonl:8'


def test_context_excludes_failed_unknown_and_researcher_condition_speech():
    failed=action('失败工具未发表的句子。');failed['success']=False
    unknown=action('未确认成功的句子。');unknown.pop('success')
    initial=action('研究者指定登记必然成功。');initial['round']=0
    context=relevant_action_context({'actions':[failed,unknown,initial,action('费用仍需核实。')]},'费用')
    assert len(packets(context))==1
    assert not any(x in context for x in ('失败工具未发表的句子','未确认成功的句子','研究者指定登记必然成功'))
    assert '待核不等于未满足' in context and '不来自生成报告' in context


def test_context_has_at_most_four_actions_and_does_not_invent_trace():
    rows=[action('登记接口需进一步核实。'+str(n),trace_rowid=None) for n in range(8)]
    selected=packets(relevant_action_context({'actions':rows},'登记接口'))
    assert len(selected)==4 and all('trace_rowid' not in x for x in selected)
    assert '不能补造原话' in relevant_action_context({},'登记接口')


def test_saved_quote_uses_actual_new_speech_and_matchable_source_locator(monkeypatch):
    folder=Path(Config.OASIS_SIMULATION_DATA_DIR)/'sim_fixture'
    (folder/'twitter').mkdir(parents=True)
    (folder/'state.json').write_text(json.dumps({'project_id':'proj_fixture'}))
    quote='合同范围与费用承担仍需核实。'
    record={'round':2,'agent_id':1,'agent_name':'合成企业','timestamp':'2026-01-02',
            'success':True,'action_type':'QUOTE_POST','action_args':{
                'trace_rowid':23,'quote_content':quote,'content':'被引用者的原始帖子。'}}
    (folder/'twitter'/'actions.jsonl').write_text(json.dumps(record,ensure_ascii=False)+'\n')
    from app.services.simulation_runner import SimulationRunner
    monkeypatch.setattr(SimulationRunner,'get_interview_history',lambda _:[])
    evidence=load_evidence('sim_fixture','graph_fixture')
    selected=packets(relevant_action_context(evidence,'费用承担'))
    assert selected[0]['text']==quote and selected[0]['trace_rowid']==23
    assert '被引用者的原始帖子' not in selected[0]['text']
    reviewed=review_quotes('> '+quote+'\n\n> 企业主张费用规则已经落实。',evidence)
    assert '来源性质：模拟动作；twitter；第2轮；agent_id:1' in reviewed
    assert 'twitter/actions.jsonl:1' in reviewed
    assert '尚未匹配原始逐字记录' in reviewed
