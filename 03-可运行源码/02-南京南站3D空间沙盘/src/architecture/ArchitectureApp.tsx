import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { ArrowDownToLine, Box, Building2, Check, Eye, FileText, Layers3, Maximize, Minus, Plus, RotateCcw, X, TrainFront, Play, Pause } from 'lucide-react';
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createStationArchitecture, type BuildingLayer, BUILDING_LAYERS } from './stationModel';
import { BUILDING_EVIDENCE } from './buildingSpec';
import { RailTraffic } from './RailTraffic';
import { ENGINEERING_CALLS, SAMPLE_DAY, clockLabel, railPose } from './railReplay';
import { createInteriorStudies, DETAIL_LABELS, type InteriorDetail } from './interiorStudies';
import './architecture.css';

type View='exterior'|'hall'|'section'|'rail';
const VIEW_LABELS:Record<View,string>={exterior:'站房外观',hall:'候车大厅',section:'分层剖视',rail:'列车运行'};
function Scene({model,view,detail,revision,zoom}:{model:T.Group;view:View;detail:InteriorDetail;revision:number;zoom:number}) {
  const controls=useRef<any>(null);
  const {camera,gl,size}=useThree();
  const elapsed=useRef(0),frames=useRef(0);
  useEffect(()=>{
    const mobile=size.width<760;
    const poses:Record<View,[T.Vector3Tuple,T.Vector3Tuple]>={
      exterior:[[450,285,580],[0,18,0]],hall:[[0,24,150],[0,30,-85]],section:[[490,290,600],[0,15,0]],rail:[[450,285,-580],[0,18,0]],
    };
    let [position,target]=poses[view];
    if(view==='hall'&&detail==='gates'){position=[mobile?24:42,22.4,83.5714285714];target=[62,21.8,83.5714285714];}
    if(view==='hall'&&detail==='connections'){position=mobile?[164,70,122]:[109,34,57];target=[65,11,0];}
    if(view==='hall'&&['arrival','metro'].includes(detail)){position=[28,18,43];target=[0,1,0];}
    if(view==='hall'&&detail==='garage'){position=[34,25,65];target=[0,1,10];}
    camera.position.set(...position);
    if(mobile&&view!=='hall')camera.position.multiplyScalar(3);
    if(mobile&&view==='hall'&&['arrival','metro','garage'].includes(detail))camera.position.multiplyScalar(3.1);
    if(controls.current)controls.current.maxDistance=4000;
    (camera as T.PerspectiveCamera).far=5000;
    (camera as T.PerspectiveCamera).zoom=zoom;(camera as T.PerspectiveCamera).updateProjectionMatrix();
    controls.current?.target.set(...target);controls.current?.update();
  },[view,detail,revision,size.width,camera,zoom]);
  useEffect(()=>{
    gl.clippingPlanes=view==='hall'&&detail==='connections' ? [new T.Plane(new T.Vector3(1,0,0),-38),new T.Plane(new T.Vector3(-1,0,0),94),new T.Plane(new T.Vector3(0,0,1),9),new T.Plane(new T.Vector3(0,0,-1),0.4)] : [];
    return()=>{gl.clippingPlanes=[];};
  },[gl,view,detail]);
  useFrame((_,delta)=>{
    elapsed.current+=delta;frames.current++;
    if(elapsed.current>1){
      (window as any).__THREE_GAME_DIAGNOSTICS__={renderer:{...gl.info.render,...gl.info.memory},fps:frames.current/elapsed.current,state:{view},dpr:gl.getPixelRatio()};
      elapsed.current=0;frames.current=0;
    }
  });
  const study=view==='hall'&&['arrival','metro','garage'].includes(detail);
  return <><primitive object={model}/><OrbitControls ref={controls} makeDefault minDistance={3} maxDistance={1500} maxPolarAngle={view==='hall'?Math.PI-0.02:Math.PI*0.49} enableDamping/><hemisphereLight args={['#e8f2ff','#8b8d82',study?.9:2.0]}/>{view==='hall'&&<ambientLight intensity={study?.35:1.8}/>}<directionalLight position={[-160,240,200]} intensity={study?1.6:2.5} castShadow shadow-mapSize={[2048,2048]} shadow-camera-left={-320} shadow-camera-right={320} shadow-camera-top={320} shadow-camera-bottom={-320} shadow-camera-far={700} shadow-normalBias={0.18}/><directionalLight position={[120,90,-180]} intensity={0.9} color="#d5e3ff"/><color attach="background" args={['#dce4e8']}/></>;
}

export default function ArchitectureApp(){
  const model=useMemo(()=>{const m=createStationArchitecture();m.add(createInteriorStudies());return m;},[]);
  const [view,setView]=useState<View>('exterior');
  const [detail,setDetail]=useState<InteriorDetail>('overview');
  const [revision,setRevision]=useState(0),[zoom,setZoom]=useState(1);
  const [layers,setLayers]=useState<Set<BuildingLayer>>(new Set(BUILDING_LAYERS.map(l=>l.id)));
  const [evidence,setEvidence]=useState(false),[exporting,setExporting]=useState(false),[error,setError]=useState('');
  const [showLayers,setShowLayers]=useState(window.innerWidth>760);
  const [engineering,setEngineering]=useState(false),[playing,setPlaying]=useState(false);
  const [seconds,setSeconds]=useState(8*3600-45),[speed,setSpeed]=useState(1);
  useEffect(()=>{if(seconds>=86400)setPlaying(false);},[seconds]);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const query=matchMedia('(max-width:760px)');const change=()=>setShowLayers(!query.matches);query.addEventListener('change',change);return()=>query.removeEventListener('change',change);},[]);
  useEffect(()=>{if(evidence)dialog.current?.showModal();else dialog.current?.close();},[evidence]);
  useEffect(()=>{
    for(const layer of BUILDING_LAYERS){const node=model.getObjectByName(layer.id);if(node){node.visible=layers.has(layer.id);node.position.y=view==='section'?layer.explode:0;}}
    const roof=model.getObjectByName('roof'),facade=model.getObjectByName('facade'),context=model.getObjectByName('context');
    const ceiling=model.getObjectByName('interior-ceiling');if(ceiling)ceiling.visible=view!=='section';
    if(view==='section'){if(roof)roof.visible=false;if(facade)facade.visible=false;if(context)context.visible=false;}
    if(view==='hall'&&context)context.visible=false;
    if(view==='rail')for(const id of ['roof','facade','context','interior','arrival','underground']){const node=model.getObjectByName(id);if(node)node.visible=false;}
    const studies=model.getObjectByName('interior-studies')!;
    const studying=view==='hall'&&['arrival','garage','metro'].includes(detail);
    studies.visible=studying;
    studies.children.forEach(n=>{n.visible=n.name===`study-${detail}`;});
    if(studying)for(const layer of BUILDING_LAYERS)model.getObjectByName(layer.id)!.visible=false;
    if(view==='hall'&&detail==='connections'){
      for(const id of ['roof','facade','context','underground','interior-ceiling']){const node=model.getObjectByName(id);if(node)node.visible=false;}
    }
    const circulation=model.getObjectByName('circulation');
    if(circulation)circulation.visible=!studying&&view!=='section'&&view!=='rail'&&['interior','rail','arrival'].every(id=>layers.has(id as BuildingLayer));
  },[layers,view,detail,model]);
  useEffect(()=>{
    if(!new URLSearchParams(location.search).has('qa'))return;
    (window as any).__ARCHITECTURE_TEST__={setView,model};
    return()=>{delete(window as any).__ARCHITECTURE_TEST__;};
  },[model]);
  async function exportGLB(){
    setExporting(true);setError('');
    try {
      // Export the assembled model, independently of hidden layers and exploded display offsets.
      const copy=model.clone(true);const studies=copy.getObjectByName('interior-studies');if(studies)copy.remove(studies);copy.traverse(n=>{n.visible=true;});copy.children.forEach(n=>{n.position.y=0;});
      const result=await new GLTFExporter().parseAsync(copy,{binary:true,onlyVisible:false});
      const blob=new Blob([result as ArrayBuffer],{type:'model/gltf-binary'}),url=URL.createObjectURL(blob);
      const link=document.createElement('a');link.href=url;link.download='nanjing-south-evidence-model.glb';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){setError(e instanceof Error?e.message:'模型导出失败');}finally{setExporting(false);}
  }
  function choose(v:View){setView(v);setPlaying(false);setZoom(1);setRevision(r=>r+1);if(v==='rail')setShowLayers(false);}
  return <main className="architecture-app" id="controls" tabIndex={-1}>
    <div className="architecture-canvas"><Canvas shadows={window.innerWidth>760} dpr={[1,window.innerWidth>760?1.5:1]} camera={{position:[440,245,430],fov:43,near:0.2,far:5000}} gl={{antialias:true,preserveDrawingBuffer:true}} onCreated={({gl})=>{gl.localClippingEnabled=true;gl.outputColorSpace=T.SRGBColorSpace;gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=0.85;}}><Scene model={model} view={view} detail={detail} revision={revision} zoom={zoom}/>{view==='rail'&&engineering&&<RailTraffic seconds={seconds} playing={playing&&seconds<86400} speed={speed} onTime={setSeconds} visible={layers.has('rail')}/>}</Canvas></div>
    <header className="architecture-header"><div className="architecture-brand"><Building2/><div><h1>南京南站</h1><span>建筑校核 · 公开资料重建</span></div></div><nav aria-label="建筑视图">{(Object.keys(VIEW_LABELS) as View[]).map(v=><button key={v} aria-pressed={view===v} onClick={()=>choose(v)}>{v==='exterior'?<Building2/>:v==='hall'?<Eye/>:v==='rail'?<TrainFront/>:<Layers3/>}<span>{VIEW_LABELS[v]}</span></button>)}</nav><div className="architecture-actions"><button onClick={()=>setEvidence(true)} title="资料与精度" aria-label="资料与精度"><FileText/></button><button onClick={exportGLB} disabled={exporting} title="导出 GLB" aria-label="导出 GLB"><ArrowDownToLine/></button><a href="?view=game" title="返回游戏" aria-label="返回游戏"><Box/></a></div></header>
    <aside className={`architecture-layers ${showLayers?'':'is-closed'}`} aria-label="建筑图层"><h2>建筑图层</h2>{BUILDING_LAYERS.map(layer=>{const hidden=view==='section'&&['roof','facade','context'].includes(layer.id)||view==='hall'&&(layer.id==='context'||['arrival','metro','garage'].includes(detail)||(detail==='connections'&&['roof','facade','underground'].includes(layer.id)))||view==='rail'&&layer.id!=='rail';return <label key={layer.id}><input type="checkbox" disabled={hidden} checked={!hidden&&layers.has(layer.id)} onChange={()=>setLayers(old=>{const next=new Set(old);next.has(layer.id)?next.delete(layer.id):next.add(layer.id);return next;})}/><span>{layer.label}</span><small>{hidden?'本视图隐藏':layer.grade}</small></label>;})}</aside>
    {view==='hall'&&<div className="interior-detail"><select aria-label="内部空间" value={detail} onChange={e=>{setDetail(e.target.value as InteriorDetail);setShowLayers(false);setZoom(1);}}>{Object.entries(DETAIL_LABELS).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select><small>{detail==='connections'?'整站模型局部剖切 · 连接点位示意':detail==='overview'||detail==='gates'?'历史图纸参考 · 设施布局示意':'独立构件样段 · 未配准至整站'}</small></div>}
    <div className="architecture-view-title"><span>0{view==='exterior'?1:view==='hall'?2:view==='section'?3:4}</span><h2>{view==='hall'?DETAIL_LABELS[detail]:VIEW_LABELS[view]}</h2>{view==='section'&&<p>楼层展开 · 非实际层间距离</p>}</div>
    {view==='rail'&&<section className="rail-replay" aria-label="列车回放">
      <div className="rail-replay-status"><strong>{engineering?'工程样例 · 非真实车次':'真实运行资料待接入'}</strong><span>拟定样本日 {SAMPLE_DAY} · 全天数据未核实</span><label><input type="checkbox" checked={engineering} onChange={e=>{setEngineering(e.target.checked);setPlaying(false);setSeconds(8*3600-45);}}/>工程样例</label></div>
      {engineering?<><div className="rail-transport"><button title={playing?'暂停列车':'播放列车'} aria-label={playing?'暂停列车':'播放列车'} onClick={()=>{if(seconds>=86400)setSeconds(0);setPlaying(p=>!p);}}>{playing?<Pause/>:<Play/>}</button><button title="重置列车时间" aria-label="重置列车时间" onClick={()=>{setPlaying(false);setSeconds(8*3600-45);}}><RotateCcw/></button><output>{clockLabel(seconds)}</output><input aria-label="全天时间轴" type="range" min={0} max={86400} step={1} value={seconds} onChange={e=>{setPlaying(false);setSeconds(Number(e.target.value));}}/><select aria-label="回放倍速" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[1,10,60,300].map(n=><option key={n} value={n}>{n}×</option>)}</select></div><div className="rail-call-list">{ENGINEERING_CALLS.map(c=><div key={c.id}><strong>{c.id}</strong><span>{clockLabel(c.arrival)} → {clockLabel(c.departure)}</span><span>{railPose(c,seconds).phase}</span><small>站台／线路未核实</small></div>)}</div></>:<p className="rail-empty">已核实车次 0 · 站台分配 0 · 进路映射 0</p>}
    </section>}
    <div className="architecture-camera"><button aria-label="建筑图层" title="建筑图层" aria-expanded={showLayers} onClick={()=>setShowLayers(v=>!v)}><Layers3/></button><button aria-label="放大" title="放大" onClick={()=>setZoom(v=>Math.min(2.5,v+0.2))}><Plus/></button><button aria-label="缩小" title="缩小" onClick={()=>setZoom(v=>Math.max(0.5,v-0.2))}><Minus/></button><button aria-label="重置视角" title="重置视角" onClick={()=>{setZoom(1);setRevision(r=>r+1);}}><RotateCcw/></button><button aria-label="全屏" title="全屏" onClick={()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()}><Maximize/></button></div>
    <footer className="architecture-footer"><span><i/>来源约束模型 · 非测绘成果</span><span>{exporting?'正在导出 GLB…':error||'细部、设备与地下轮廓待图纸核准'}</span></footer>
    <dialog ref={dialog} className="architecture-evidence" onCancel={()=>setEvidence(false)} onClose={()=>setEvidence(false)}><div className="architecture-dialog-head"><h2>资料与精度</h2><button autoFocus aria-label="关闭资料" onClick={()=>setEvidence(false)}><X/></button></div><p>外部轮廓与内部结构依据分开记录。公开尺寸不能证明每个门、柱、扶梯及设备的位置；标记为示意的部分不作为现场导航依据。</p>{BUILDING_EVIDENCE.map(e=><section key={e.id}><h3><Check size={14}/>{e.label}</h3><p>{e.finding}</p><small>{e.status}</small><a href={e.url} target="_blank" rel="noreferrer">{e.source}</a></section>)}<p>GLB 保留建筑图层和来源元数据，可导入 Blender。当前模型由 Three.js 生成，尚未经过 Blender 人工精修。</p></dialog>
  </main>;
}
