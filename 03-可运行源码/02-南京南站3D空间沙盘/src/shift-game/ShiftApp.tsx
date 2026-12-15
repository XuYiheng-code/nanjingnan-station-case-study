import {useCallback,useEffect,useRef,useState} from 'react';
import {Pause,Play,ChevronDown,ChevronUp,Eye,Layers3,TrainFront,Users,ScanLine,Route,Car,Maximize,Accessibility,Radio} from 'lucide-react';
import ShiftScene,{type SceneControl,type SceneLayer} from './ShiftScene';
import {flowStatus,type StationTour} from './StationFlow';
import {EXHIBIT_SPACES,METRO_FLOW_SPACES} from './flowSpatial';
import SpatialLocator,{parkingLocator,type LocatorInfo} from './SpatialLocator';
import {PARKING,METRO_OPENING_SOURCE} from '../finale/transportData';
import {DISTRICTS,GOVERNANCE_SPACES} from '../finale/governanceData';
import './shift.css';
import './station-exhibit.css';
import stationMark from './assets/station-mark.svg';
import {decisionPressure} from './decisionNarratives';
import DecisionPressure from './DecisionPressure';
import {presentationConfig} from '../presentation';
const STOPS:{id:StationTour;name:string;level:string;duration:number;icon:typeof Eye;detail:string}[]=[
 {id:'station',name:'全站',level:'南京南站',duration:6,icon:Eye,detail:'客流从进站、安检、候车和检票进入铁路；出站后接续地铁与停车接驳。'},
 {id:'security',name:'进站安检',level:'3F · 候车层',duration:14,icon:ScanLine,detail:'旅客沿通道排队，经过安检门后进入候车区。'},
 {id:'waiting',name:'候车检票',level:'3F · 候车层',duration:14,icon:Users,detail:'候车旅客等待，检票口分批放行；旅客继续前往站台。'},
 {id:'rail',name:'高铁发车',level:'2F · 铁路站台',duration:14,icon:TrainFront,detail:'高铁驶入、停靠并驶离，旅客在站台与下行通道流动。'},
 {id:'metro',name:'地铁换乘',level:'地下 · 站厅与站台',duration:14,icon:TrainFront,detail:'1、3、6、S1、S3五线汇聚；6/S1贯通无需下车，两组站体经通道联系。'},
 {id:'arrival',name:'到达出站',level:'1F · 到达层',duration:12,icon:Route,detail:'到达旅客从出站通道分流，接续地铁、广场和停车场。'},
 {id:'parking',name:'停车接驳',level:'地下 · P2停车接驳',duration:14,icon:Car,detail:'地下接人、出库和外围道路持续有车流，旅客步行接续。'}
];
const LAYERS:{id:SceneLayer;name:string}[]=[{id:'all',name:'全部层级'},{id:'roof',name:'站房屋盖'},{id:'waiting',name:'候车层'},{id:'rail',name:'铁路站台'},{id:'arrival',name:'到达层'},{id:'parking',name:'停车分区'},{id:'metro',name:'地铁'}];
const initial=():SceneControl=>({mode:'overview',layer:'all',region:'all',focus:'overview',explode:1,cameraOverride:null,tour:'station'});
const CYCLE=STOPS.reduce((n,s)=>n+s.duration,0);
function stopAt(time:number){let p=time%CYCLE;for(const s of STOPS){if(p<s.duration)return s.id;p-=s.duration;}return 'station' as StationTour;}
export default function ShiftApp(){
 const [presentation]=useState(presentationConfig);
 const [control,setControl]=useState<SceneControl>(initial),[time,setTime]=useState(0),[ready,setReady]=useState(false),[paused,setPaused]=useState(false),[automatic,setAutomatic]=useState(true),[facts,setFacts]=useState(()=>innerWidth>760),[pressure,setPressure]=useState(()=>presentation.enabled&&innerWidth>760),[reduced,setReduced]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
 const clock=useRef(0),tourClock=useRef(0),run=useRef({paused,automatic,ready}),controlRef=useRef(control);run.current={paused,automatic,ready};controlRef.current=control;
 const onReady=useCallback(()=>setReady(true),[]);
 useEffect(()=>{document.title='南京南站 · 流动车站';let frame=0,last=performance.now(),draw=0;const loop=(now:number)=>{const dt=Math.min((now-last)/1000,presentation.enabled?1:.1);last=now;if(run.current.ready&&!run.current.paused&&!document.hidden){clock.current+=dt*presentation.speed;if(run.current.automatic)tourClock.current+=dt*presentation.speed;if(now-draw>50){draw=now;setTime(clock.current);if(run.current.automatic){const next=stopAt(tourClock.current);setControl(c=>c.tour===next?c:{...initial(),tour:next});}}}frame=requestAnimationFrame(loop);};frame=requestAnimationFrame(loop);return()=>cancelAnimationFrame(frame);},[]);
 const observe=useCallback((id:StationTour)=>{setAutomatic(false);run.current.automatic=false;setControl({...initial(),tour:id});},[]);
 const resume=useCallback(()=>{setPaused(false);run.current.paused=false;tourClock.current=0;setAutomatic(true);run.current.automatic=true;setControl(initial());},[]);
 function archive(layer:SceneLayer){document.querySelector('.exhibit-archive')?.removeAttribute('open');setAutomatic(false);run.current.automatic=false;setControl({...initial(),mode:'layers',layer,tour:undefined});}
 function region(id:string){document.querySelector('.exhibit-archive')?.removeAttribute('open');setAutomatic(false);run.current.automatic=false;setControl({...initial(),mode:'regions',region:id,tour:undefined});}
 useEffect(()=>{const down=(e:KeyboardEvent)=>{if((e.target as Element).closest('button,input,select,a,textarea,summary'))return;if(e.code==='Space'){e.preventDefault();setPaused(v=>!v);}if(e.key==='Escape')resume();};window.addEventListener('keydown',down);return()=>window.removeEventListener('keydown',down)},[resume]);
 useEffect(()=>{if(new URLSearchParams(location.search).get('demo')!=='1'&&!presentation.enabled)return;(window as any).__STATION_EXHIBIT__={observe,resume,setPaused,getState:()=>({time:clock.current,tourTime:tourClock.current,presentation:presentation.enabled,speed:presentation.speed,control:controlRef.current,...run.current,render:(window as any).__SHIFT_RENDER__})};return()=>{delete(window as any).__STATION_EXHIBIT__}},[observe,resume]);
 const stop=STOPS.find(s=>s.id===control.tour)||STOPS.find(s=>s.id===(control.mode==='regions'&&/^P/.test(control.region)?'parking':({waiting:'waiting',rail:'rail',arrival:'arrival',parking:'parking',metro:'metro'} as Record<string,StationTour>)[control.layer]))||STOPS[0];
 const parking=PARKING.find(p=>p.id===control.region),district=DISTRICTS.find(d=>d.id===control.region),space=GOVERNANCE_SPACES.find(s=>s.id===control.region);
 const title=control.mode==='layers'?LAYERS.find(l=>l.id===control.layer)?.name:control.mode==='regions'?parking?`${parking.id} · ${parking.level==='surface'?'地面停车':'地下停车'}`:district?.name||space?.name||'空间关系':stop.name;
 const level=control.mode==='regions'?parking?(parking.level==='surface'?'地面停车':'地下停车'):'地域与设施关联':control.mode==='layers'?({all:'垂直层级',roof:'站房屋盖',waiting:'3F · 候车层',rail:'2F · 铁路站台',arrival:'1F · 到达层',parking:'地面 / 地下',metro:'地下 · 站厅与站台'} as Record<string,string>)[control.layer]:stop.level;
 const detail=control.mode==='regions'?parking?`${parking.purpose}。${parking.access}`:district?.detail||space?.note||stop.detail:control.mode==='layers'?({all:'按功能层展开，观察上下关系；层间拉开距离仅用于展示。',roof:'中央屋盖覆盖站房，东西两翼雨棚覆盖铁路站台。',waiting:'高架候车大厅内设座椅与检票设施，检票后向下到达站台。',rail:'铁路站台位于候车层下方，到达旅客继续下行出站。',arrival:'到达层分流出站旅客，接续地下地铁、停车和地面广场。',parking:'P1/P3/P8为地面停车，P2/P4/P5/P6/P7为地下停车。',metro:'1/3在主站房下方，6/S1/S3在北广场下方；6/S1贯通，两组经通道联系。'} as Record<string,string>)[control.layer]:stop.detail;
 const metroView=(window as any).__SHIFT_RENDER__?.metroView==='north'?'north':'main';
 const locationNames:Record<StationTour,string>={station:'主站房 · 南北广场',security:'南侧进站平台内侧 · 候车层',waiting:'主站房中央 · 候车大厅',rail:'候车层下方 · 铁路站台',metro:'地下地铁站体',arrival:'铁路站台下方 · 到达换乘层',parking:'站东侧地下 · P2接人区（示意）'};
 let locator:LocatorInfo={...EXHIBIT_SPACES[stop.id],level,location:locationNames[stop.id]};
 if(control.tour==='metro'){const m=METRO_FLOW_SPACES[metroView];locator={...locator,connects:metroView==='north'?'6/S1继续乘车；换乘1/3经通道；S3在北组接续':'1/3同组换乘；经通道联系北广场6/S1/S3',label:m.label,location:metroView==='north'?'北广场下方 · 6/S1/S3站体':'主站房下方 · 1/3号线站体',anchor:m.anchor,contents:metroView==='north'?['6/S1贯通列车','S3宁和线','站厅连接扶梯']:['1/3同台换乘组','屏蔽门','站厅连接扶梯']};}
 if(parking)locator=parkingLocator(parking);
 else if(control.mode==='regions')locator={label:title||'空间关系',level,location:district?'站区地域关系，区界未配准':space?.name||'地域与设施关系',contents:[district?'案例中的属地衔接':space?.note||'设施之间的关联'],connects:'查看已有模型的相邻与换乘关系',anchor:null};
 else if(control.mode==='layers'&&control.layer==='parking')locator={label:'停车分区',level,location:'南北广场及站房东西侧',contents:['地面 P1/P3/P8','地下 P2/P4/P5/P6/P7'],connects:'各场分别通过车行入口和步行连接接续车站',anchor:null};
 else if(control.mode==='layers'&&control.layer==='metro')locator={...locator,location:'主站房与北广场下方 · 两组站体',anchor:null};
 else if(control.mode==='layers'&&control.layer==='roof')locator={label:'站房屋盖',level,location:'主站房上方；两翼雨棚覆盖站台',contents:['中央主屋盖','东西两翼雨棚','檐下支撑'],connects:'屋盖与候车层、站台层结构相接',anchor:[0,38,0]};
 const narrative=decisionPressure({...control,metroView},parking,district?.name||space?.name);
 const locatorParking=parking||(control.tour==='parking'?PARKING.find(p=>p.id==='P2'):undefined);
 const locatorLayer=control.tour==='station'||control.mode==='layers'&&control.layer==='all'?'all':parking?'parking':control.mode==='layers'?control.layer:undefined;
 return <main className="station-exhibit" data-presentation={presentation.enabled} data-speed={presentation.speed} data-paused={paused} data-auto={automatic} data-stop={control.tour||control.mode}>
  <header className="exhibit-header"><div className="exhibit-brand"><img src={stationMark} alt="南京南站标志"/><h1>南京南站<small>流动车站</small></h1></div><button className={`exhibit-auto ${automatic?'active':''}`} onClick={resume} aria-pressed={automatic}><Radio size={16}/>{automatic?'自动巡览中':'继续自动巡览'}</button><details className="exhibit-archive"><summary><Layers3 size={17}/><span>空间档案</span></summary><div><b>建筑层级</b>{LAYERS.map(l=><button key={l.id} onClick={()=>archive(l.id)}>{l.name}</button>)}<b>停车分区</b><section>{PARKING.map(p=><button key={p.id} onClick={()=>region(p.id)}>{p.id}<small>{p.level==='surface'?'地面':'地下'}</small></button>)}</section><b>地域与设施</b><section className="exhibit-districts">{DISTRICTS.map(d=><button key={d.id} onClick={()=>region(d.id)}>{d.name}</button>)}</section><label>其他空间<select aria-label="观察其他空间" value={control.mode==='regions'&&space&&!/^P/.test(space.id)?space.id:'all'} onChange={e=>region(e.target.value)}><option value="all">全部空间关系</option>{GOVERNANCE_SPACES.filter(s=>!/^P/.test(s.id)).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label></div></details><div className="exhibit-tools"><button aria-label={paused?'继续动画':'暂停动画'} title={paused?'继续动画':'暂停动画'} onClick={()=>setPaused(v=>!v)}>{paused?<Play size={18}/>:<Pause size={18}/>}</button><button aria-label="减少镜头动画" title="减少镜头动画" aria-pressed={reduced} onClick={()=>setReduced(v=>!v)}><Accessibility size={18}/></button><button className="exhibit-fullscreen" aria-label="全屏" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen();else void document.documentElement.requestFullscreen?.()}}><Maximize size={18}/></button></div></header>
  <section className="exhibit-scene" aria-label="自动运行的南京南站模型"><ShiftScene control={control} time={time} paused={paused} reduced={reduced} onReady={onReady} onFocus={()=>observe('parking')} onRegion={region} onInspect={s=>{if(s.region)region(s.region);else if(s.focus)observe('parking');else if(s.layer)archive(s.layer)}}/>
   {!ready&&<div className="exhibit-loading"><span className="shift-spinner"/>正在载入车站</div>}
   <div className="exhibit-stage"><i className={paused?'paused':''}/><span>{paused?'动画暂停':automatic?'自动演示':'自由观察'}</span><b>{title}</b><small>{level}</small></div>
   <aside className="exhibit-board exhibit-facts" data-open={facts}><button aria-label={facts?'收起事实看板':'展开事实看板'} aria-expanded={facts} aria-controls="exhibit-facts" onClick={()=>setFacts(v=>!v)}><Eye size={17}/><b>现场事实</b>{facts?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</button><div id="exhibit-facts" hidden={!facts}><span className="exhibit-kicker">{level}</span><h2>{title}</h2><p>{detail}</p><div className="exhibit-flow-status"><i/>{control.tour?flowStatus(control.tour,time):'原模型层级与区位关系保留，活动继续。'}</div><SpatialLocator info={locator} parking={locatorParking} parkingGroup={control.mode==='layers'&&control.layer==='parking'} layer={locatorLayer}/><small className="exhibit-source">教学动画，不表示实时客流或实际列车时刻。</small>{(control.tour==='metro'||control.layer==='metro'||control.region==='metro')&&<a className="exhibit-source" href={METRO_OPENING_SOURCE.url} target="_blank" rel="noreferrer">2026-09-29 · 6号线开通及6/S1贯通依据</a>}</div></aside>
   <aside className="exhibit-board exhibit-pressure" data-open={pressure}><button aria-label={pressure?'收起压力看板':'展开压力看板'} aria-expanded={pressure} aria-controls="exhibit-pressure" onClick={()=>setPressure(v=>!v)}><Radio size={17}/><b>决策压力</b>{pressure?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</button><div key={narrative.id} id="exhibit-pressure" data-narrative={narrative.id} hidden={!pressure}><DecisionPressure narrative={narrative}/></div></aside>
   <div className="exhibit-model-note">建筑形态依原模型重建；地下标高与路径为展示估计</div>
  </section>
  <footer className="exhibit-footer"><nav aria-label="观察车站各部分">{STOPS.map(s=>{const Icon=s.icon;return <button key={s.id} aria-pressed={control.tour===s.id} onClick={()=>observe(s.id)}><Icon size={17}/><span>{s.name}</span></button>})}</nav><div className="exhibit-caption"><span>{automatic?'画面会自动切换，可点击观察任一部分':'动画继续运行，可恢复自动巡览'}</span><small>拖动旋转 · 滚轮缩放</small></div></footer>
 </main>
}
