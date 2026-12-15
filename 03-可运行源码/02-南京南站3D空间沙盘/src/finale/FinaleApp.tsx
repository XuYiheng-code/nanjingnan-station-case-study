import { useEffect, useState } from 'react';
import { ArrowRight, Check, Eye, Expand, MapPin, RotateCcw, Send, Users, Waypoints } from 'lucide-react';
import FinaleScene, { type Focus } from './FinaleScene';
import { decide, initialDemo, summary, type Decision, type DemoState } from './scenario';
import './finale.css';

const actions: {id:Decision;label:string;detail:string;icon:typeof Eye}[] = [
  {id:'inspect',label:'核验场内外',detail:'补充道路与出口现场依据',icon:Eye},
  {id:'dispatch',label:'调派场内人员',detail:'交控万物在已承接范围内派单',icon:Users},
  {id:'road',label:'请求道路协同',detail:'由道路管理方判断并执行',icon:Send},
  {id:'redirect',label:'加快入口放行',detail:'入口减压，接人区可能承压',icon:Waypoints},
];

function Load({label,value,color}:{label:string;value:number|null;color:string}) {
  return <div className="finale-load"><span>{label}</span><div className="finale-load-track" role={value===null?undefined:'meter'} aria-label={label} aria-valuenow={value??undefined} aria-valuemin={value===null?undefined:0} aria-valuemax={value===null?undefined:24}><i style={{width:value===null?'0%':`${Math.min(100,value/24*100)}%`,background:color}}/></div><strong>{value===null?'待查':value<9?'低':value<17?'中':'高'}</strong></div>;
}

export default function FinaleApp() {
  const [state,setState] = useState<DemoState>(initialDemo);
  const [focus,setFocus] = useState<Focus>('all');
  const [viewRevision,setViewRevision] = useState(0);
  const [history,setHistory] = useState<Decision[]>([]);
  const selectFocus = (id:Focus) => {setFocus(id);setViewRevision(v=>v+1);};
  const act = (id:Decision) => {
    if (state.minute >= 16) return;
    setState(prev => decide(prev,id)); setHistory(prev => [...prev,id]);
    if (id==='road') selectFocus('road');
    if (id==='dispatch') selectFocus('garage');
  };
  const reset = () => {setState(initialDemo());setHistory([]);selectFocus('all');};
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('qa')) return;
    (window as any).__FINALE_TEST__={getState:()=>state,act,reset,setFocus:selectFocus};
    return () => {delete (window as any).__FINALE_TEST__;};
  },[state]);
  const finished=state.minute>=16;
  const clock=`${String(18+Math.floor((40+state.minute)/60)).padStart(2,'0')}:${String((40+state.minute)%60).padStart(2,'0')}`;
  return <main className="finale-app" id="controls">
    <div className="finale-scene"><FinaleScene state={state} focus={focus} revision={viewRevision}/></div>
    <header className="finale-header">
      <div className="finale-brand"><span className="finale-mark">南</span><div><strong>南京南站</strong><small>决策情景 · 教学演示</small></div></div>
      <nav aria-label="观察位置">{([['all','全景'],['garage','车库内'],['road','外部道路']] as const).map(([id,label])=><button key={id} aria-pressed={focus===id} onClick={()=>selectFocus(id)}>{label}</button>)}</nav>
      <div className="finale-tools"><span className="finale-clock">{clock}</span><button title="重新开始" aria-label="重新开始" onClick={reset}><RotateCcw size={18}/></button><button title="全屏" aria-label="全屏" onClick={()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()}><Expand size={18}/></button></div>
    </header>
    <div className="finale-location"><MapPin size={14}/><span>接驳场景局部示意 · 未指定实际车库编号与道路点位</span></div>
    <div className="finale-scene-label garage"><span>01</span><strong>场内接人区</strong><small>交控万物 · 已承接服务</small></div>
    <div className="finale-scene-label road"><span>02</span><strong>公共道路</strong><small>道路管理方 · 独立权限</small></div>
    <aside className="finale-panel" aria-label="决策台">
      <div className="finale-panel-head"><small>CASE / PARKING INTERFACE</small><h1>同一股车流，<br/>两套行动链。</h1><p>场内等待增加，出口回堵。你是现场协调者，此刻能掌握哪些信息、调动哪些人？</p></div>
      <section className="finale-facts" aria-label="当前可见信息"><h2>已知线索 <span>{state.inspected?'现场已核验':'外部道路待核验'}</span></h2><p>{state.inspected?'道路通行缓慢已由现场人员确认；铁路实时客流和晚点信息未接入平台。':'车库报告接人等待与离场减速；仅凭场内数据无法判断外围道路具体原因。'}</p></section>
      <section className="finale-loads" aria-label="模拟队列强度"><h2>现场压力 <small>教学模型 · 相对强度</small></h2><Load label="入库队列" value={state.outside} color="#c99e63"/><Load label="场内接人" value={state.pickup} color="#4d9a86"/><Load label="场内离场" value={state.exit} color="#c36b5a"/><Load label="下游道路" value={state.inspected?state.downstream:null} color="#ca8271"/></section>
      <section className="finale-actions" aria-label="选择行动"><h2>下一步行动</h2><div>{actions.map(({id,label,detail,icon:Icon})=><button key={id} onClick={()=>act(id)} disabled={finished} title={detail}><Icon size={18}/><span><strong>{label}</strong><small>{detail}</small></span><ArrowRight className="action-arrow" size={16}/></button>)}</div></section>
      <div className="finale-bottom"><button onClick={()=>act('wait')} disabled={finished}>推进两分钟 <ArrowRight size={15}/></button><span>{String(state.minute).padStart(2,'0')} / 16 分钟</span></div>
    </aside>
    <section className="finale-story" aria-label="决策结果" aria-live="polite"><div className="finale-story-index">{finished?<Check size={20}/>:String(history.length+1).padStart(2,'0')}</div><div><small>{finished?'阶段复盘':'当前反馈'}</small><strong>{summary(state)}</strong><p>{state.log.at(-1)}</p></div></section>
    <div className="finale-disclosure">案例机制改编 · 空间与参数为示意 · 非实际运营回放</div>
  </main>;
}
