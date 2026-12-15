"""Deterministic evidence labels for report quotations; no model-made citations."""
import json
import re
from pathlib import Path
from ..config import Config
from ..models.project import ProjectManager

def normalized(text):
    return re.sub(r'\s+','',str(text)).strip('"“”「」‘’')

def load_evidence(simulation_id,graph_id):
    folder=Path(Config.OASIS_SIMULATION_DATA_DIR)/simulation_id
    state=json.loads((folder/'state.json').read_text())
    run_state=json.loads((folder/'run_state.json').read_text()) if (folder/'run_state.json').exists() else {}
    manifest=json.loads((folder/'experiment.json').read_text()) if (folder/'experiment.json').exists() else {}
    config=json.loads((folder/'simulation_config.json').read_text()) if (folder/'simulation_config.json').exists() else {}
    # The saved execution config is authoritative for recommendation order.
    if config.get('recommendation_strategy'):manifest['recommendation_strategy']=config['recommendation_strategy']
    sources=[];actions=[];edges=[]
    material=ProjectManager.get_extracted_text(state['project_id']) or ''
    if material:sources.append({'text':material,'label':'原始材料；逐字摘引仍需结合原文上下文核对'})
    if manifest.get('knowledge_context'):sources.append({'text':manifest['knowledge_context'],'label':'参考知识库；理论不是案例事实'})
    for platform in ('twitter','reddit'):
        path=folder/platform/'actions.jsonl'
        if not path.exists():continue
        for line_num,line in enumerate(path.read_text().splitlines(),1):
            try:item=json.loads(line)
            except ValueError:continue
            if not item.get('action_type'):continue
            args=item.get('action_args',{})
            label=f"模拟动作；{platform}；第{item.get('round',0)}轮；agent_id:{item.get('agent_id')}；{item.get('timestamp','')}；{platform}/actions.jsonl:{line_num}"
            if item['action_type'] == 'CREATE_INITIAL_POST' or item.get('round', 0) == 0:
                label='研究者初始设定（非主体自然表态）；'+label
            if item.get('success') is False:
                label='失败动作尝试（不能确认发表成功）；'+label
            elif item.get('success') is not True:
                label+='；旧记录未保存成功状态，不能确认发表成功'
            for field in ('content','post_content','comment_content','quote_content'):
                if isinstance(args.get(field),str) and args[field]:
                    source_label=label
                    if item['action_type']=='QUOTE_POST' and field!='quote_content':
                        source_label='被引用原帖上下文（不是引用者的新发言，原作者须另行核对）；'+label
                    sources.append({'text':args[field],'label':source_label})
            # A quote's visible new speech is quote_content; content can carry
            # the quoted root post, which must not be attributed to this actor.
            speech=args.get('quote_content') if item['action_type']=='QUOTE_POST' else args.get('content')
            if isinstance(speech,str) and speech:
                actions.append({'text':speech,'label':label,'agent_id':item.get('agent_id'),'platform':platform,'round':item.get('round',0),'name':item.get('agent_name',''),
                                'success':item.get('success'),'action_type':item['action_type'],'trace_rowid':args.get('trace_rowid'),
                                'timestamp':item.get('timestamp',''),'locator':f'{platform}/actions.jsonl:{line_num}'})
    from .simulation_runner import SimulationRunner
    for row in SimulationRunner.get_interview_history(simulation_id):
        if isinstance(row.get('response'),str):sources.append({'text':row['response'],'label':f"已存模拟采访；{row['platform']}；agent_id:{row['agent_id']}；{row['timestamp']}"})
    if Config.GRAPH_BACKEND=='local':
        from .local_graph import LocalGraphClient
        edges=LocalGraphClient().graph.store.all('edge',graph_id)
    return {'sources':sources,'actions':actions,'edges':edges,'manifest':manifest,'run_state':run_state}

def review_quotes(content,evidence):
    # Recheck a saved report without stacking old, deterministic labels.
    clean=[];skip_separator=False
    for line in content.splitlines():
        if re.match(r'^\s*>\s*\*\*来源性质：',line):
            skip_separator=True;continue
        if skip_separator and line.strip()=='>':
            skip_separator=False;continue
        skip_separator=False;clean.append(line)
    lines=[]
    for line in clean:
        line=re.sub(r'^(\s*>\s*)来源性质：',r'\1来源参考：',line)
        quote=re.match(r'^\s*>\s*(.+)$',line)
        citation_metadata=quote and (re.match(r'^[（(]\s*(?:材料主张|模拟观察|已存采访|来源|模拟动作)[；;：:]',quote.group(1)) or quote.group(1).startswith('来源参考：'))
        if quote and not citation_metadata and not quote.group(1).startswith(('**来源性质：','模型生成摘要：')):
            text=normalized(quote.group(1));match=next((x for x in evidence['sources'] if text and text in normalized(x['text'])),None)
            if match:label=match['label']
            else:
                edge=next((x for x in evidence['edges'] if text and text in normalized(x.get('fact',''))),None)
                label='模型整理的图谱摘要（非逐字引文）'+(f"；edge:{edge['uuid_']}" if edge else '；尚未匹配原始逐字记录')
            lines.extend([f"> **来源性质：{label}**",'>'])
        lines.append(line)
    return '\n'.join(lines)

def wrap_report(content,evidence):
    marker='<!-- policy-evidence-review-v1 -->'
    run=evidence.get('run_state',{})
    scope=(f"**实际运行范围：** 本次保存的运行记录止于第{run['current_round']}轮，共{run.get('total_actions_count',0)}条动作。配置中的总模拟时长是计划参数，解释范围以本次记录为准。" if 'current_round' in run else '')
    random_note='本次采用随机推荐顺序，展示顺序影响信息可见度，不能推断真实社媒传播规律。' if evidence['manifest'].get('recommendation_strategy')=='random' else ''
    if marker in content:
        additions=[text for text in (scope,random_note) if text and text not in content]
        return content if not additions else content.replace(marker,marker+'\n\n'+'\n\n'.join(additions),1)
    note=(marker+'\n\n**证据范围与解释边界**\n\n本报告区分材料主张、模型生成设定、模拟观察和未验证推断。知识库提供理论解释框架，不是案例事实或已测量的参数。'
          '当前实验模拟意见交流，不执行真实行政决策。单次互动不能证明政策效果或现实发生概率；角色发言仍可能存在身份偏移，应逐条复核。'
          '下文未与原始记录逐字匹配的引用明确标为模型整理摘要；正文中的概括与推断仍需研究者审查。')
    if scope:note+='\n\n'+scope
    if random_note:note+=' '+random_note
    first,separator,rest=content.partition('\n')
    content=first+'\n\n'+note+'\n\n'+rest if separator else note+'\n\n'+content
    chosen=[];seen=set()
    for item in evidence['actions']:
        identity=(item['platform'],item['agent_id'])
        if item['round']>0 and item.get('success') is not False and identity not in seen:
            seen.add(identity);chosen.append(item)
        if len(chosen)==8:break
    if chosen:
        content+='\n\n## 原始模拟动作摘录与定位\n\n以下记录是模拟产物，不代表现实主体的立场或真实政策效果。\n\n'
        for item in chosen:
            content+=f"**{item['name']}** — {item['label']}\n\n"+'\n'.join('> '+line for line in item['text'].splitlines())+'\n\n'
    return content
