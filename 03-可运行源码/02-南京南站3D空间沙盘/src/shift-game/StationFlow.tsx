import {useEffect,useMemo,useRef} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as T from 'three';
import {MeshKit,disposeModel} from '../architecture/meshKit';
import {createHubTrain,TRACK_Z,PLATFORM_Z,board} from '../finale/hubModel';
import {createCarParts} from '../game/world';
import {getMetro,METRO_OPENING_SOURCE,type MetroId} from '../finale/transportData';
import {linePath,pathPose,VEHICLE_ROUTES} from '../experience/sceneGeometry';
import {FLOW_JOURNEYS,SECURITY_LANES,WAITING_SEAT_HEIGHT,flowPlacementAssertions,type FlowJourney,type FlowLayer} from './flowSpatial';

export type StationTour='station'|'security'|'waiting'|'rail'|'metro'|'arrival'|'parking';
export type FlowControl={mode:string;layer:string;region:string;explode:number;tour?:StationTour};
const modulo=(v:number,n:number)=>((v%n)+n)%n;
export function railStage(time:number){const t=modulo(time,72);return t<20?'arriving':t<46?'stopped':'departing';}
export function metroStage(time:number){const t=modulo(time,42);return t<16?'arriving':t<28?'stopped':'departing';}
/** Describes only the illustrated loop, never a live train service or measured queue. */
export function flowStatus(tour:StationTour,time:number):string{
  switch(tour){
    case 'security':return modulo(time,24)<10?'旅客在安检门前排队，依次等待通行。':'安检通道放行，旅客经过门后进入候车区。';
    case 'waiting':return '旅客入座候车，也有人沿通道前往检票口。';
    case 'rail':return {arriving:'示意高铁驶入站台，旅客在安全线内候车。',stopped:'示意高铁停靠，旅客在安全线内等候；到达旅客沿扶梯出站。',departing:'示意高铁驶离，站台旅客继续流动。'}[railStage(time)];
    case 'metro':return '两组示意列车各自进站、停靠和离站；6/S1贯通继续乘车，跨组旅客沿通道换乘。';
    case 'arrival':return '出站旅客通过到达层，分别前往地铁和接人通道。';
    case 'parking':return '车辆沿示意坡道进入P2，接客后经独立出口驶离。';
    default:return '客流、铁路、地铁和停车在各自的空间持续运行。';
  }
}
export function flowLayerVisible(layer:FlowLayer,c:FlowControl){
  if(c.tour){const sets:Record<StationTour,FlowLayer[]>={station:['site','rail'],security:['site','waiting'],waiting:['waiting'],rail:['rail'],metro:['metro'],arrival:['arrival'],parking:['parking','site']};return sets[c.tour].includes(layer);}
  if(c.mode==='layers')return (c.layer==='all'&&layer!=='site')||c.layer===layer||(c.layer==='roof'&&layer==='rail');
  if(c.mode==='regions')return c.region==='metro'?layer==='metro':c.region==='arrival'?layer==='arrival':c.region==='rail-core'?['waiting','rail'].includes(layer):/^P[24567]$/.test(c.region)||c.region==='parking'?layer==='parking'||layer==='site':['site','rail'].includes(layer);
  return ['site','rail'].includes(layer);
}
const LIFTS:Record<FlowLayer,number>={site:0,waiting:108,rail:52,arrival:0,parking:-44,metro:-84};
const lift=(layer:FlowLayer,c:FlowControl)=>c.mode==='layers'&&c.layer==='all'?LIFTS[layer]*c.explode:0;
type Journey=FlowJourney;
type PersonPose={x:number;y:number;z:number;yaw:number;walking:boolean;seated:boolean;hidden?:boolean};
const PAINT=['#347b82','#be794b','#79915a','#ceb361','#53627b','#8e676e'];
const crowdPlan=(layer:FlowLayer)=>FLOW_JOURNEYS[layer];
export function poseFor(p:Journey,time:number,index:number,out:PersonPose){
  const phase=modulo(time+p.offset,p.duration)/p.duration;let progress=phase;
  out.seated=!!p.seat&&phase<(p.hold??0);out.walking=!out.seated;out.hidden=false;
  if(p.security){const cycle=modulo(time,24);const rank=p.queueRank??0;const q=T.MathUtils.clamp((cycle-10-rank*.7)/8,0,1);progress=q;out.walking=cycle>=10&&q>0&&q<1;}
  else if(p.seat){progress=0;out.walking=false;}
  else if(p.hold||p.holdEnd){const start=p.hold??0,end=1-(p.holdEnd??0);progress=T.MathUtils.clamp((phase-start)/(end-start),0,1);out.walking=progress>0&&progress<1;}
  let total=0;const points=p.points;for(let i=1;i<points.length;i++)total+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1],points[i][2]-points[i-1][2]);
  let remaining=progress*total;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],length=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);if(remaining<=length||i===points.length-1){const t=length?Math.min(remaining/length,1):0;out.x=T.MathUtils.lerp(a[0],b[0],t);out.y=T.MathUtils.lerp(a[1],b[1],t);out.z=T.MathUtils.lerp(a[2],b[2],t);out.yaw=p.seatYaw??Math.atan2(b[0]-a[0],b[2]-a[2]);return out;}remaining-=length;}
  return out;
}
function journeyHidden(p:Journey,control:FlowControl){
 if(p.vertical&&control.mode==='layers'&&control.layer==='all'&&control.explode>0.01)return true;
 const metroView=(window as any).__SHIFT_RENDER__?.metroView||'main';
 return control.tour==='metro'&&!!p.metroGroup&&p.metroGroup!=='transfer'&&p.metroGroup!==metroView;
}
function Crowd({layer,time,control,reduced}:{layer:FlowLayer;time:number;control:FlowControl;reduced:boolean}){
 const plan=useMemo(()=>crowdPlan(layer),[layer]);const refs=useRef<(T.InstancedMesh|null)[]>([]);const group=useRef<T.Group>(null);
 const resources=useMemo(()=>({geometry:[new T.CapsuleGeometry(.22,.42,2,6),new T.SphereGeometry(.19,8,6),...Array.from({length:4},()=>new T.BoxGeometry(.14,.34,.17)),new T.BoxGeometry(.28,.45,.18)],material:[new T.MeshStandardMaterial({color:'#ffffff',roughness:.88}),new T.MeshStandardMaterial({color:'#dbbda0',roughness:.85}),...Array.from({length:4},()=>new T.MeshStandardMaterial({color:'#394952',roughness:.9})),new T.MeshStandardMaterial({color:'#4d666c',roughness:.82})],dummy:new T.Object3D(),color:new T.Color(),pose:{x:0,y:0,z:0,yaw:0,walking:false,seated:false,hidden:false}}),[]);
 useEffect(()=>{refs.current[0]?.instanceColor?.setUsage(T.StaticDrawUsage);for(let i=0;i<plan.length;i++)refs.current[0]?.setColorAt(i,resources.color.set(PAINT[plan[i].color]));if(refs.current[0]?.instanceColor)refs.current[0].instanceColor.needsUpdate=true;return()=>{resources.geometry.forEach(g=>g.dispose());resources.material.forEach(m=>m.dispose());};},[resources,plan]);
 useFrame(()=>{if(!group.current)return;group.current.visible=flowLayerVisible(layer,control);group.current.position.y=lift(layer,control);if(!group.current.visible)return;
  const{dummy,pose}=resources;for(let i=0;i<plan.length;i++){const p=plan[i];poseFor(p,time,i,pose);pose.hidden=journeyHidden(p,control);const swing=pose.walking&&!reduced?Math.sin(time*7+i)*.28:0,cos=Math.cos(pose.yaw),sin=Math.sin(pose.yaw);
   if(pose.seated)pose.z-=.035;
   for(let part=0;part<7;part++){const mesh=refs.current[part];if(!mesh)continue;let dx=0,dz=0,y=part===0?1.05:part===1?1.63:.48,rx=0,sy=1;
    if(part>=2&&part<=5){const left=part===2||part===4;dx=left?-.115:.115;const thigh=part<4;
     if(pose.seated){if(thigh){y=WAITING_SEAT_HEIGHT+.07;dz=.17;rx=-Math.PI/2;}else{y=WAITING_SEAT_HEIGHT/2;dz=.35;sy=WAITING_SEAT_HEIGHT/.34;}}
     else{rx=left?swing:-swing;const down=thigh?.17:.51;y=.68-down*Math.cos(rx);dz=-down*Math.sin(rx);}
    }
    if(part===6){dx=.40;dz=pose.seated?.35:-.18;y=.26;}
    if(pose.seated&&part===0)y=WAITING_SEAT_HEIGHT+.43;if(pose.seated&&part===1)y=WAITING_SEAT_HEIGHT+1.01;
    dummy.position.set(pose.x+dx*cos+dz*sin,pose.y+y,pose.z-dx*sin+dz*cos);dummy.rotation.set(0,pose.yaw,0);dummy.rotateX(rx);dummy.scale.set(pose.hidden?0:1,pose.hidden?0:sy,pose.hidden?0:1);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
   }
  }refs.current.forEach(m=>{if(m)m.instanceMatrix.needsUpdate=true;});
 });
 return <group ref={group} name={`TeachingFlow_${layer}`} userData={{illustrative:true,source:'retained exact seats, platform/track axes and vertical connections; all counts/timings are teaching assumptions'}}>{resources.geometry.map((g,i)=><instancedMesh key={i} ref={m=>{refs.current[i]=m}} args={[g,resources.material[i],plan.length]} frustumCulled={false}/>)}</group>;
}
function createScreening(){
  const k=new MeshKit('TeachingSecurity_SouthHall');const steel=new T.MeshStandardMaterial({color:'#729494',roughness:.55,metalness:.15}),dark=new T.MeshStandardMaterial({color:'#31494d',roughness:.8}),belt=new T.MeshStandardMaterial({color:'#c7a76b',roughness:.75});
  for(const x of SECURITY_LANES){const y=22.4,z=184;for(const side of [-1,1])k.box(steel,x+side*.75,y+1.3,z,.22,2.6,.55);k.box(steel,x,y+2.7,z,1.72,.24,.55);k.box(dark,x,y+2.71,z+.29,1.3,.15,.04);k.box(dark,x+3,y+.65,z,2.3,1.3,2.8);k.box(steel,x+3,y+.78,z+2.3,2.15,.12,2);k.box(steel,x+3,y+.78,z-2.3,2.15,.12,2);k.box(belt,x+3,y+.88,z,1.72,.1,6.8);for(const dz of [3,7,11,15])for(const side of [-1,1])k.pole(steel,x+side*.95,y+.6,z+dz,.065,1.2);for(const side of [-1,1])k.box(belt,x+side*.95,y+1.15,z+9,.045,.1,12);}
  const group=k.finish();group.userData={illustrative:true,accuracy:'Teaching screening equipment; not measured gate positions or operational device specifications'};group.traverse(o=>{if(o instanceof T.Mesh)o.castShadow=false});return group;
}
function Screening({time,control}:{time:number;control:FlowControl}){const kit=useMemo(createScreening,[]);const light=useRef<T.InstancedMesh>(null);const dummy=useMemo(()=>new T.Object3D(),[]);const color=useMemo(()=>new T.Color(),[]);useEffect(()=>()=>disposeModel(kit),[kit]);useFrame(()=>{kit.visible=flowLayerVisible('waiting',control);kit.position.y=lift('waiting',control);if(!light.current)return;light.current.visible=kit.visible;for(let i=0;i<5;i++){dummy.position.set(-24+i*12,25.1+lift('waiting',control),184.32);dummy.updateMatrix();light.current.setMatrixAt(i,dummy.matrix);light.current.setColorAt(i,color.set(modulo(time,24)<10?'#d0a24f':'#4a9b7d'));}light.current.instanceMatrix.needsUpdate=true;if(light.current.instanceColor)light.current.instanceColor.needsUpdate=true;});return <><primitive object={kit}/><instancedMesh ref={light} args={[undefined,undefined,5]} frustumCulled={false}><boxGeometry args={[.65,.12,.04]}/><meshBasicMaterial/></instancedMesh></>}
function createMetroTrain(color:string,group:'main'|'north',lines:MetroId[],service:string){const k=new MeshKit('TeachingMetroTrain');const white=new T.MeshStandardMaterial({color:'#e7eeea',roughness:.48}),window=new T.MeshStandardMaterial({color:'#254650',roughness:.3}),stripe=new T.MeshStandardMaterial({color,roughness:.65}),gear=new T.MeshStandardMaterial({color:'#3a4548',roughness:.9});for(let i=0;i<6;i++){const x=(i-2.5)*19;k.box(white,x,1.8,0,18.4,2.8,2.9);k.box(gear,x,.3,0,17,.55,2.3);for(const s of [-1,1]){k.box(stripe,x,1.05,s*1.46,18,.32,.025);for(let j=-6;j<=6;j+=3)k.box(window,x+j,2.25,s*1.46,2.25,.85,.045);}if(i<5)k.box(gear,x+9.5,1.5,0,.6,2.1,2.6);}for(const s of [-1,1])k.box(window,s*56.5,2.1,0,.045,1.1,2.4);if(lines.includes('6')){const label=board('6 / S1','贯通 · 无需下车');label.side=T.FrontSide;for(const x of [-47.5,47.5])for(const side of [-1,1])k.add(new T.PlaneGeometry(5.7,1.05),label,[x,2.25,side*1.493],[0,side>0?0:Math.PI,0]);}const root=k.finish();const axis=group==='main'?new T.Vector3(0,0,1):new T.Vector3(1,0,0),limit=group==='main'?204:138.5;const clip=[new T.Plane(axis,limit),new T.Plane(axis.clone().negate(),limit)];root.userData={illustrative:true,group,lines,service,throughService:lines.includes('6')&&lines.includes('S1'),serviceSource:lines.includes('6')?METRO_OPENING_SOURCE:null,trackAssignmentVerified:false,trackClipAxis:group==='main'?'z':'x',trackClipRange:[-limit,limit],source:'transportModel.ts: main tracks 408 m; north tracks 277 m'};root.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=false;for(const m of Array.isArray(o.material)?o.material:[o.material])m.clippingPlanes=clip;}});return root;}
function createTourTrain(){const train=createHubTrain();const doors=new MeshKit('TeachingOpenedEMUDoors');const dark=new T.MeshStandardMaterial({color:'#203c40',roughness:.86});for(let i=0;i<8;i++)for(const side of [-1,1])doors.box(dark,(i-3.5)*25+9,2,side*1.692,.94,2.1,.018);const group=doors.finish();group.traverse(o=>{if(o instanceof T.Mesh)o.castShadow=false});train.add(group);const planes=[new T.Plane(new T.Vector3(1,0,0),325),new T.Plane(new T.Vector3(-1,0,0),325)];train.userData={...train.userData,trackClipAxis:'x',trackClipRange:[-325,325],illustrative:true};train.traverse(o=>{if(o instanceof T.Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material])m.clippingPlanes=planes;});return train;}
function Transit({time,control}:{time:number;control:FlowControl}){
  const lastSample=useRef('');const highSpeed=useMemo(()=>[createTourTrain(),createTourTrain()],[]);const metro=useMemo(()=>[createMetroTrain(getMetro('1').color,'main',['1'],'1号线'),createMetroTrain(getMetro('3').color,'main',['3'],'3号线'),createMetroTrain(getMetro('6').color,'north',['6','S1'],'6/S1贯通'),createMetroTrain(getMetro('S3').color,'north',['S3'],'S3宁和线')],[]);
  useEffect(()=>()=>[...highSpeed,...metro].forEach(disposeModel),[highSpeed,metro]);
  useFrame(()=>{highSpeed.forEach((m,i)=>{const t=modulo(time+i*36,72);const pos=t<20?-650+650*(1-Math.pow(1-t/20,2)):t<46?0:650*Math.pow((t-46)/26,2);m.position.set(i?-pos:pos,11.4+lift('rail',control),TRACK_Z[i?7:20]);m.visible=flowLayerVisible('rail',control)&&Math.abs(pos)<432;const doors=m.getObjectByName('TeachingOpenedEMUDoors');if(doors)doors.visible=t>=20&&t<46;});metro.forEach((m,i)=>{const cycle=Math.floor((time+i*11)/42),t=modulo(time+i*11,42);const p=t<16?-460+460*(1-Math.pow(1-t/16,2)):t<28?0:460*Math.pow((t-28)/14,2);const sign=cycle%2?-1:1;m.rotation.y=i<2?Math.PI/2:0;if(i<2)m.position.set(i?22:-4,-12.85+lift('metro',control),sign*p);else m.position.set(sign*p,-12.85+lift('metro',control),i===2?-302:-273);const main=i<2,limit=main?204:138.5,view=(window as any).__SHIFT_RENDER__?.metroView||'main';const inView=control.tour!=='metro'||(main?view==='main':view==='north');m.visible=flowLayerVisible('metro',control)&&inView&&Math.abs(p)<limit+57;});const sampleKey=[time,control.tour,control.mode,control.layer,control.region,(window as any).__SHIFT_RENDER__?.metroView].join('|');if(lastSample.current!==sampleKey){lastSample.current=sampleKey;const render=(window as any).__SHIFT_RENDER__;if(render)render.trainSamples={highSpeed:highSpeed.map(m=>({visible:m.visible,position:m.position.toArray(),clipAxis:'x',clipRange:[-325,325],visibleSpan:m.visible?[Math.max(-325,m.position.x-107),Math.min(325,m.position.x+107)]:null})),metro:metro.map((m,i)=>{const range=m.userData.trackClipRange as [number,number],axis=m.userData.trackClipAxis as 'x'|'z',p=m.position[axis];return{visible:m.visible,position:m.position.toArray(),group:m.userData.group,lines:m.userData.lines,service:m.userData.service,throughService:m.userData.throughService,serviceSource:m.userData.serviceSource,trackAssignmentVerified:false,phase:metroStage(time+i*11),clipAxis:axis,clipRange:range,visibleSpan:m.visible?[Math.max(range[0],p-57),Math.min(range[1],p+57)]:null};})};}});
  return <group name="TeachingTrainLoops">{[...highSpeed,...metro].map((m,i)=><primitive key={i} object={m}/>)}</group>;
}
function FlowCars({time,control}:{time:number;control:FlowControl}){
  const parts=useMemo(createCarParts,[]);const refs=useRef<(T.InstancedMesh|null)[]>([]);const dummy=useMemo(()=>new T.Object3D(),[]);const color=useMemo(()=>new T.Color(),[]);const road=useMemo(()=>linePath([[348,.05,310],[348,.05,160],[348,.05,-320]]),[]);
  useEffect(()=>()=>parts.forEach(p=>{p.geometry.dispose();p.material.dispose();}),[parts]);
  useFrame(()=>{const poses:ReturnType<typeof pathPose>[]=[];if(flowLayerVisible('parking',control)){for(const [route,duration,offset]of [[VEHICLE_ROUTES.entry,40,0],[VEHICLE_ROUTES.internal,42,14],[VEHICLE_ROUTES.exit,38,23]] as const)for(let i=0;i<4;i++){const pose=pathPose(route,modulo(time+offset+i*duration/4,duration)/duration);pose.position.y+=lift('parking',control);poses.push(pose);}}if(flowLayerVisible('site',control))for(let i=0;i<6;i++)poses.push(pathPose(road,modulo(time+i*9,54)/54));refs.current.forEach((mesh,part)=>{if(!mesh)return;mesh.count=poses.length;for(let i=0;i<poses.length;i++){dummy.position.copy(poses[i].position);dummy.rotation.set(poses[i].pitch,poses[i].yaw,0);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);if(parts[part].paint)mesh.setColorAt(i,color.set(['#e9eee8','#417b83','#d5b36a','#9bb8a8'][i%4]));}mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;});});
  return <group name="TeachingParkingTraffic">{parts.map((p,i)=><instancedMesh key={i} ref={m=>{refs.current[i]=m}} args={[p.geometry,p.material,24]} frustumCulled={false}/>)}</group>;
}
function effectiveVisible(o:T.Object3D){for(let p:T.Object3D|null=o;p;p=p.parent)if(!p.visible)return false;return true;}
function FlowDiagnostics({time,control}:{time:number;control:FlowControl}){
 const scene=useThree(s=>s.scene);const last=useRef('');const active=useRef({time,control});active.current={time,control};
 useEffect(()=>{
  const render=(window as any).__SHIFT_RENDER__;if(!render)return;
  render.runFlowPlacementAudit=(options:{times?:number[];onlyVisible?:boolean}={})=>{
   const {time:now,control:c}=active.current;scene.updateMatrixWorld(true);
   const meshes:T.Mesh[]=[];scene.traverse(o=>{if(!(o instanceof T.Mesh)||o instanceof T.InstancedMesh)return;let isFlow=false;for(let p:T.Object3D|null=o;p;p=p.parent)if(p.name==='AutomaticStationShowcase')isFlow=true;if(!isFlow&&(!options.onlyVisible||effectiveVisible(o)))meshes.push(o);});
   const times=options.times||[0,8,12,20,24,35,46,60,72];const ray=new T.Raycaster();ray.far=.75;const unsupported:unknown[]=[];let count=0,maxError=0;
   for(const layer of Object.keys(FLOW_JOURNEYS) as FlowLayer[]){if(options.onlyVisible&&!flowLayerVisible(layer,c))continue;for(const j of FLOW_JOURNEYS[layer])for(const t of times){
    if(journeyHidden(j,c))continue;const p=poseFor(j,t,0,{x:0,y:0,z:0,yaw:0,walking:false,seated:false});const y=p.y+lift(layer,c);ray.set(new T.Vector3(p.x,y+.32,p.z),new T.Vector3(0,-1,0));const hits=ray.intersectObjects(meshes,false).filter(h=>Math.abs(h.point.y-y)<.25);count++;
    if(!hits.length)unsupported.push({id:j.id,activity:j.activity,time:t,position:[p.x,y,p.z],support:j.support});else maxError=Math.max(maxError,Math.abs(hits[0].point.y-y));
   }}
   return {time:now,tour:c.tour,onlyVisible:!!options.onlyVisible,times,samples:count,maxFootError:Number(maxError.toFixed(4)),unsupported,assertions:flowPlacementAssertions()};
  };
  return()=>{delete render.runFlowPlacementAudit;};
 },[scene]);
 useFrame(()=>{const key=[time,control.tour,control.mode,control.layer,control.region,(window as any).__SHIFT_RENDER__?.metroView].join('|');if(key===last.current)return;last.current=key;const render=(window as any).__SHIFT_RENDER__;if(!render)return;
  const samples=Object.fromEntries(Object.entries(FLOW_JOURNEYS).map(([layer,plan])=>{const p=poseFor(plan[0],time,0,{x:0,y:0,z:0,yaw:0,walking:false,seated:false});return[layer,{count:plan.length,visible:flowLayerVisible(layer as FlowLayer,control),position:[p.x,p.y+lift(layer as FlowLayer,control),p.z],walking:p.walking,seated:p.seated}];}));
  const actors=Object.entries(FLOW_JOURNEYS).flatMap(([layer,plan])=>plan.map(j=>{const p=poseFor(j,time,0,{x:0,y:0,z:0,yaw:0,walking:false,seated:false});return{id:j.id,layer,activity:j.activity,position:[p.x,p.y+lift(layer as FlowLayer,control),p.z],seated:p.seated,walking:p.walking,visible:flowLayerVisible(layer as FlowLayer,control)&&!journeyHidden(j,control),vertical:!!j.vertical,support:j.support};}));
  render.flow={time,tour:control.tour||'archive',samples,actors,assertions:flowPlacementAssertions(),securityStage:modulo(time,24)<10?'queue':'release',railStage:railStage(time),metroStage:metroStage(time),notice:'Teaching loops; no real counts or timetable'};
 });return null;
}
/** Automatic illustrated flow. Time is the only animation input; no dispatch state. */
export default function StationFlow({time,paused,reduced,control}:{time:number;paused:boolean;reduced:boolean;control:FlowControl}){
  const stableTime=useRef(time);if(!paused)stableTime.current=time;const at=stableTime.current;
  return <group name="AutomaticStationShowcase" userData={{illustrative:true,source:'architectural layer geometry and public-source station relationships; all animated counts, timings and routes are teaching illustrations'}}><Screening time={at} control={control}/>{(['site','waiting','rail','arrival','parking','metro'] as const).map(layer=><Crowd key={layer} layer={layer} time={at} control={control} reduced={reduced}/>)}<Transit time={at} control={control}/><FlowCars time={at} control={control}/><FlowDiagnostics time={at} control={control}/></group>;
}
