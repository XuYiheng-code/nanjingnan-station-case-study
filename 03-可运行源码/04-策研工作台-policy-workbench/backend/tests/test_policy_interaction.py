"""Shared-observation feedback and source/action boundaries without model calls."""
import ast
import asyncio
import json
import os
import sqlite3
from pathlib import Path
from types import SimpleNamespace
from typing import Any,Dict,List,Tuple,Optional
import pytest


def script_functions():
    source=Path(__file__).parents[1]/'scripts/run_parallel_simulation.py'
    tree=ast.parse(source.read_text())
    selected=[node for node in tree.body if isinstance(node,(ast.FunctionDef,ast.AsyncFunctionDef)) and node.name in {'retry_missing_policy_actions','get_trace_cursor','set_policy_round_context','bounded_policy_observation','fetch_new_actions_from_db'}]
    namespace={'sqlite3':sqlite3,'os':os,'json':json,'Dict':Dict,'Any':Any,'List':List,'Tuple':Tuple,
               'FILTERED_ACTIONS':{'sign_up','refresh'},'ACTION_TYPE_MAP':{'create_post':'CREATE_POST','create_comment':'CREATE_COMMENT'},
               '_enrich_action_context':lambda *args:None}
    exec(compile(ast.Module(body=selected,type_ignores=[]),str(source),'exec'),namespace)
    return namespace


def test_initial_manual_posts_are_not_replayed_as_first_model_round(tmp_path):
    functions=script_functions();path=tmp_path/'trace.db'
    with sqlite3.connect(path) as db:
        db.execute('CREATE TABLE trace(user_id INTEGER,action TEXT,info TEXT)')
        db.execute('INSERT INTO trace VALUES(0,?,?)',('create_post',json.dumps({'content':'研究者初始设定'})))
    cursor=functions['get_trace_cursor'](str(path))
    with sqlite3.connect(path) as db:
        db.execute('INSERT INTO trace VALUES(1,?,?)',('create_comment',json.dumps({'content':'模型实际回应','post_id':1})))
    actions,last=functions['fetch_new_actions_from_db'](str(path),cursor,{0:'甲',1:'乙'})
    assert len(actions)==1 and actions[0]['agent_name']=='乙'
    assert actions[0]['action_args']['content']=='模型实际回应' and actions[0]['action_args']['trace_rowid']==2
    assert last==2
    tree=ast.parse((Path(__file__).parents[1]/'scripts/run_parallel_simulation.py').read_text())
    for name in ('run_twitter_simulation','run_reddit_simulation'):
        routine=next(node for node in tree.body if isinstance(node,ast.AsyncFunctionDef) and node.name==name)
        initial_end=next(node.lineno for node in ast.walk(routine) if isinstance(node,ast.Call) and isinstance(node.func,ast.Attribute) and node.func.attr=='log_round_end' and isinstance(node.args[0],ast.Constant) and node.args[0].value==0)
        boundary=next(node.lineno for node in ast.walk(routine) if isinstance(node,ast.Call) and isinstance(node.func,ast.Name) and node.func.id=='get_trace_cursor')
        model_step=next(node.lineno for node in ast.walk(routine) if isinstance(node,ast.Call) and isinstance(node.func,ast.Name) and node.func.id=='set_policy_round_context')
        assert initial_end<boundary<model_step


@pytest.mark.parametrize('platform,response_tool',[('reddit','create_comment'),('twitter','quote_post')])
def test_feedback_uses_actual_observation_and_only_real_reply_tools(platform,response_tool):
    configure=script_functions()['set_policy_round_context']
    def tool(name):return SimpleNamespace(func=SimpleNamespace(__name__=name))
    tools=[tool(name) for name in ('create_post','create_comment','quote_post','do_nothing','refresh')]
    class Agent:
        def __init__(self):
            self.action_tools=tools;self.tools={tool.func.__name__:tool for tool in tools}
            async def observed():return '真实可见帖子：post_id=17，作者=乙，内容=需要澄清。'
            self.env=SimpleNamespace(to_text_prompt=observed)
        def remove_tools(self,names):
            for name in names:self.tools.pop(name,None)
        def add_tools(self,tools):self.tools.update({tool.func.__name__:tool for tool in tools})
    agent=Agent();config={'policy_interaction_protocol':'expression_then_feedback'}
    configure([(0,agent)],config,1,platform);assert 'create_post' in agent.tools
    configure([(0,agent)],config,2,platform)
    assert response_tool in agent.tools and 'create_post' not in agent.tools and 'do_nothing' in agent.tools
    observation=asyncio.run(agent.env.to_text_prompt())
    assert 'post_id=17' in observation and '作者=乙' in observation and response_tool in observation
    assert '不能伪造互动' in observation
    configure([(0,agent)],config,1,platform);assert 'create_post' in agent.tools


def test_manual_simulation_retains_original_free_action_behavior():
    configure=script_functions()['set_policy_round_context']
    agent=SimpleNamespace()  # No modification or dependency when switch absent.
    configure([(0,agent)],{},2,'reddit')
    assert vars(agent)=={}


def test_reply_metadata_uses_comment_parent_and_quoted_authors_actual_speech(tmp_path):
    source=Path(__file__).parents[1]/'scripts/run_parallel_simulation.py'
    tree=ast.parse(source.read_text())
    selected=[node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name in {'_enrich_action_context','_get_post_info'}]
    namespace={'Dict':Dict,'Optional':Optional,'Any':Any}
    exec(compile(ast.Module(body=selected,type_ignores=[]),str(source),'exec'),namespace)
    with sqlite3.connect(':memory:') as db:
        db.execute('CREATE TABLE user(user_id INTEGER,agent_id INTEGER,name TEXT,user_name TEXT)')
        db.executemany('INSERT INTO user VALUES(?,?,?,?)',[(0,0,'甲','a'),(1,1,'乙','b')])
        db.execute('CREATE TABLE post(post_id INTEGER,user_id INTEGER,content TEXT,quote_content TEXT)')
        db.executemany('INSERT INTO post VALUES(?,?,?,?)',[(1,0,'【研究者实验设定】',''),(2,1,'【研究者实验设定】','乙的实际模型发言')])
        db.execute('CREATE TABLE comment(comment_id INTEGER,post_id INTEGER,content TEXT)')
        db.execute('INSERT INTO comment VALUES(7,2,?)',('甲的实际回复',))
        args={'comment_id':7,'content':'甲的实际回复','trace_rowid':10}
        namespace['_enrich_action_context'](db.cursor(),'CREATE_COMMENT',args,{0:'甲',1:'乙'})
        assert args['post_id']==2 and args['post_author_id']==1
        assert args['post_content']=='乙的实际模型发言' and args['content']=='甲的实际回复' and args['trace_rowid']==10
        quoted={'quoted_id':2,'new_post_id':1}
        namespace['_enrich_action_context'](db.cursor(),'QUOTE_POST',quoted,{0:'甲',1:'乙'})
        assert quoted['original_content']=='乙的实际模型发言' and quoted['original_author_id']==1


def test_real_profile_failure_is_not_hidden_by_batch_fallback(monkeypatch):
    from app.services.oasis_profile_generator import OasisProfileGenerator
    from app.services.zep_entity_reader import EntityNode
    generator=object.__new__(OasisProfileGenerator);calls=[]
    def fail(**kwargs):calls.append(kwargs['entity'].name);raise ValueError('test-only provider failure')
    monkeypatch.setattr(generator,'generate_profile_from_entity',fail)
    entities=[EntityNode(str(i),'角色'+str(i),['Actor'],'职责',{}) for i in range(10)]
    with pytest.raises(ValueError,match='没有用备用人设替代'):
        generator.generate_profiles_from_entities(entities,use_llm=True,parallel_count=1)
    assert calls==['角色0']


def test_profile_cancel_callback_propagates_and_cancels_queued_jobs(monkeypatch):
    from threading import Event
    from app.services.oasis_profile_generator import OasisProfileGenerator,OasisAgentProfile
    from app.services.zep_entity_reader import EntityNode
    from app.services.policy_workflow import WorkflowCancelled
    generator=object.__new__(OasisProfileGenerator);calls=[];released=Event()
    monkeypatch.setattr(generator,'_print_generated_profile',lambda *args:None)
    def generate(**kwargs):
        identifier=kwargs['user_id'];calls.append(identifier)
        if identifier>0:released.wait(timeout=2)
        return OasisAgentProfile(identifier,'actor'+str(identifier),'角色','职责','真实模型返回')
    monkeypatch.setattr(generator,'generate_profile_from_entity',generate)
    def cancel(*args):released.set();raise WorkflowCancelled()
    entities=[EntityNode(str(i),'角色'+str(i),['Actor'],'职责',{}) for i in range(20)]
    with pytest.raises(WorkflowCancelled):
        generator.generate_profiles_from_entities(entities,use_llm=True,parallel_count=1,progress_callback=cancel)
    assert len(calls)<=2


def test_cross_actor_reply_audit_excludes_self_replies_and_initial_posts(tmp_path,monkeypatch):
    from app.config import Config
    from app.services.policy_workflow import PolicyRuntime
    from app.services.simulation_runner import SimulationRunner,AgentAction
    folder=Path(Config.OASIS_SIMULATION_DATA_DIR)/'sim_123456789abc';folder.mkdir(parents=True)
    (folder/'experiment.json').write_text('{}')
    def action(round,actor,platform,typ,args):return AgentAction(round,'2026',platform,actor,str(actor),typ,args)
    actions=[action(0,0,'reddit','CREATE_POST',{'content':'初始设定'}),
             action(1,0,'reddit','CREATE_COMMENT',{'post_id':1,'post_author_id':0,'trace_rowid':2}),
             action(2,1,'reddit','CREATE_COMMENT',{'post_id':1,'post_author_id':0,'trace_rowid':3}),
             action(2,0,'twitter','QUOTE_POST',{'quoted_id':2,'original_author_id':1,'trace_rowid':4})]
    actions.append(action(2,1,'twitter','DO_NOTHING',{}))
    monkeypatch.setattr(SimulationRunner,'get_all_actions',lambda *args:actions)
    runtime=PolicyRuntime();entry={'simulation_id':'sim_123456789abc','ensure_all_actors':False}
    audit=runtime.audit_actions(entry)
    assert audit['cross_actor_response_count']==2 and audit['non_initial_actions']==4
    assert audit['successful_actions']==4
    assert audit['successful_non_noop_actions']==3 and audit['successful_noop_actions']==1
    assert audit['cross_actor_responses'][0]['actor_id']==1 and audit['cross_actor_responses'][0]['target_actor_id']==0
    assert json.loads((folder/'experiment.json').read_text())['action_audit']==audit
    for item in actions:
        if item.action_type=='CREATE_COMMENT':item.action_args['post_author_id']=item.agent_id
        elif item.action_type=='QUOTE_POST':item.action_args['original_author_id']=item.agent_id
    audit=runtime.audit_actions(entry)
    assert audit['cross_actor_response_count']==0 and '仅验证独立表达' in audit['interpretation']


def test_long_visible_threads_keep_ids_and_literal_excerpts_with_bounded_context():
    bound=script_functions()['bounded_policy_observation']
    posts=[{'post_id':i,'author':'角色'+str(i),'content':'逐字原文'+('很长的原始内容'*1000),'comments':[{'comment_id':n,'content':'评论原文'*2000} for n in range(10)]} for i in range(12)]
    original='No groups.\nAfter refreshing, you see some posts '+json.dumps(posts,ensure_ascii=False)+'\npick one'
    result=bound(original)
    assert len(result)<=24000 and '未显示部分不得补造' in result
    start=result.index('After refreshing, you see some posts ')+len('After refreshing, you see some posts ')
    visible,_=json.JSONDecoder().raw_decode(result[start:])
    assert visible and [p['post_id'] for p in visible]==list(range(len(visible)))
    for post in visible:
        assert post['author']==posts[post['post_id']]['author']
        assert posts[post['post_id']]['content'].startswith(post['content'].split('【')[0])
    assert len(posts)==12 and len(posts[0]['content'])>5000  # source records unchanged


def test_missing_actor_retry_uses_real_calls_and_keeps_original_records():
    f=script_functions();calls=[];agent=type('TestAgent',(),{})();agent.env=SimpleNamespace()
    async def prompt():return '真实可见的post_id=2'
    agent.env.to_text_prompt=prompt
    async def step(actions):
        calls.append(list(actions));assert '工具声明的参数名' in await agent.env.to_text_prompt()
    f['fetch_new_actions_from_db']=lambda *a:([{'agent_id':1,'action_type':'DO_NOTHING'}],12)
    originals=[{'agent_id':0,'action_type':'CREATE_POST'}]
    result,cursor=asyncio.run(f['retry_missing_policy_actions'](SimpleNamespace(step=step),[(0,SimpleNamespace()),(1,agent)],{'policy_interaction_protocol':'expression_then_feedback'},'unused',11,{},originals,lambda:object()))
    assert len(calls)==1 and calls[0]==[agent] and cursor==12
    assert result==[{'agent_id':0,'action_type':'CREATE_POST'},{'agent_id':1,'action_type':'DO_NOTHING'}]
    assert agent.env.to_text_prompt is prompt


def test_missing_actor_is_not_fabricated_after_retry_limit():
    f=script_functions();calls=[];agent=type('TestAgent',(),{})();agent.env=SimpleNamespace()
    async def prompt():return '实际可见的发言'
    agent.env.to_text_prompt=prompt
    async def step(actions):calls.append(actions)
    f['fetch_new_actions_from_db']=lambda *a:([],11)
    actions,cursor=asyncio.run(f['retry_missing_policy_actions'](SimpleNamespace(step=step),[(1,agent)],{'policy_interaction_protocol':'expression_then_feedback'},'unused',11,{},[],lambda:object()))
    assert len(calls)==3 and actions==[] and cursor==11 and agent.env.to_text_prompt is prompt
