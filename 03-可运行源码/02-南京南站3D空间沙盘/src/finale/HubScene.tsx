import {useEffect,useMemo,useRef} from 'react';
import {Canvas,useFrame,useThree} from '@react-three/fiber';
import {OrbitControls,Html,Line} from '@react-three/drei';
import * as T from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {SMAAPass} from 'three/addons/postprocessing/SMAAPass.js';
import {fitHubDepth} from './cameraDepth';
import HubLighting from './HubLighting';
import {createCarParts} from '../game/world';
import {disposeModel} from '../architecture/meshKit';
import {createHubModel,createHubTrain,LEVEL,TRACK_Z,type HubLayer} from './hubModel';
import type {HubSceneProps,HubRenderView as HubView} from './hubTypes';
import GovernanceLayer from './GovernanceLayer';
import { associationSpaces, visibleSpaces } from './governanceData';
import {PARKING,METRO_LINES,getParking,getMetro,parkingSpaces} from './transportData';

const LIFT:Record<HubLayer,number>={roof:180,waiting:115,rail:55,arrival:0,parking:-46,metro:-86,site:0,connections:0,access:0,context:0};
const labels:{layer:HubLayer;position:T.Vector3Tuple;level:string;text:string;color:string}[]=[
  {layer:'waiting',position:[85,23,170],level:'3F',text:'高架候车 · 检票',color:'#a78748'},
  {layer:'rail',position:[220,13,170],level:'2F',text:'铁路站台 · 15台28线',color:'#496c7c'},
  {layer:'arrival',position:[86,1,175],level:'1F',text:'到达 · 综合换乘',color:'#448777'},
  {layer:'parking',position:[450,-6,140],level:'B1',text:'地下停车 · 接驳',color:'#b57547'},
  {layer:'metro',position:[25,-13,180],level:'B2',text:'地铁站台',color:'#905663'},
];

function Building({view,cut,transportTab,transportFocus,parkingId,governance,inspection='default',onReady}:HubSceneProps) {
  const model=useMemo(createHubModel,[]);
  const {gl}=useThree();
  const clip=useMemo(()=>new T.Plane(new T.Vector3(0,0,-1),0),[]);
  useEffect(()=>{onReady?.();return()=>disposeModel(model.root);},[model]);
  useEffect(()=>{
    clip.constant=cut;
    const active=view==='section';
    gl.clippingPlanes=active?[clip]:[];
    for(const m of model.materials){m.clipShadows=true;}
    const governanceLayers=new Set<HubLayer>(['context','access']);
    const objects=governance.space==='all'
      ? [...visibleSpaces(governance),...associationSpaces(governance)].map(space=>space.id)
      : [governance.space];
    // Remove covering layers without removing the responsibility object itself.
    for(const object of objects.length?objects:['rail-core']){
      if(object==='parking'||/^P[1-8]$/.test(object))governanceLayers.add('parking');
      else if(object==='metro')governanceLayers.add('metro');
      else if(['arrival','station-exterior','metro-thresholds'].includes(object)){
        for(const layer of ['arrival','parking','metro','connections'] as const)governanceLayers.add(layer);
      }else{
        for(const layer of ['waiting','rail','arrival','site','connections'] as const)governanceLayers.add(layer);
      }
    }
    for(const [id,g] of Object.entries(model.layers)){
      g.visible=id!=='context'&&!(view==='exploded'&&(id==='site'||id==='connections'));
      // The hall floor must occlude the railway even when the overview is zoomed inside.
      if(view==='overview'&&['parking','metro'].includes(id))g.visible=false;
      if(view==='waiting')g.visible=['roof','waiting','rail','connections','site','access'].includes(id);
      if(view==='governance')g.visible=governance.lens==='actors'&&governance.cutaway?governanceLayers.has(id as HubLayer):!['context','parking','metro'].includes(id);
      if(view==='transport')g.visible=['context',...(transportTab==='parking'?['parking','access']:['metro'])].includes(id);
    }
    model.root.traverse(g=>{
      if(g.name.endsWith('_Concourse'))g.visible=view!=='transport'||transportFocus==='entrance';
      if(g.name==='P8_OverheadCover')g.visible=view!=='transport'&&!(view==='governance'&&governance.lens==='actors'&&governance.cutaway);
      if(g.name.startsWith('Entrances_')||g.name.startsWith('Walkway_'))g.visible=view!=='exploded';
      if(g.name==='Parking_P1')g.visible=!(view==='transport'&&transportFocus==='facility'&&parkingId==='P2');
    });
    model.root.userData.visibleLayers=Object.entries(model.layers).filter(([,group])=>group.visible).map(([id])=>id);
  },[model,view,cut,clip,gl,transportTab,transportFocus,parkingId,governance,inspection]);
  useFrame((_,dt)=>{
    for(const [id,g] of Object.entries(model.layers))g.position.y=T.MathUtils.damp(g.position.y,view==='exploded'?LIFT[id as HubLayer]:0,5,dt);
  });
  return <primitive object={model.root}/>;
}

function LevelLabels({view}:{view:HubView}) {
  if(view!=='exploded')return null;
  return <group>{labels.map(l=><Html key={l.layer} position={[l.position[0],l.position[1]+LIFT[l.layer],l.position[2]]} center distanceFactor={undefined} zIndexRange={[5,0]}><div className="hub-world-label" style={{borderColor:l.color}}><b style={{color:l.color}}>{l.level}</b><span>{l.text}</span></div></Html>)}</group>;
}

function TransportMarkers({view,transportTab,transportFocus,parkingId,metroId,onSelectParking,onSelectMetro}:HubSceneProps){
  if(view!=='transport')return null;
  const selected=getParking(parkingId),b=selected.bounds!;
  const buttonStyle={minWidth:44,height:38,display:'flex',flexDirection:'column' as const,alignItems:'center',justifyContent:'center',lineHeight:'14px',borderWidth:1,borderStyle:'solid' as const,borderColor:'#9eafaf',borderRadius:4,background:'#f4f7f6',color:'#233d42',font:'600 12px/14px sans-serif',cursor:'pointer'};
  const activeStyle={...buttonStyle,background:'#245f65',borderColor:'#245f65',color:'#fff'};
  return <group name="Transport_Selection">
    {transportTab==='parking'?<>
      <Line points={[[b.x-b.width/2,b.displayY+.2,b.z-b.depth/2],[b.x+b.width/2,b.displayY+.2,b.z-b.depth/2],[b.x+b.width/2,b.displayY+.2,b.z+b.depth/2],[b.x-b.width/2,b.displayY+.2,b.z+b.depth/2],[b.x-b.width/2,b.displayY+.2,b.z-b.depth/2]]} color="#df8f37" lineWidth={2} dashed dashSize={4} gapSize={2}/>
      {selected.entrances.map(e=><Line key={e.id} points={e.points.map(p=>[p[0],p[1]+.25,p[2]])} color="#dd9745" lineWidth={3} dashed dashSize={3} gapSize={2}/>)}
      {selected.walkway&&<Line points={selected.walkway.map(p=>[p[0],p[1]+.25,p[2]])} color="#258d94" lineWidth={3} dashed dashSize={3} gapSize={2}/>}
      {transportFocus==='network'&&PARKING.map(p=><Html key={p.id} position={[p.bounds!.x+(p.id==='P1'?38:0),p.bounds!.displayY+8,p.id==='P1'?20:p.id==='P2'?150:p.bounds!.z]} center zIndexRange={[5,0]}><button type="button" style={p.id===parkingId?activeStyle:buttonStyle} aria-label={`定位${p.id}`} onClick={()=>onSelectParking?.(p.id)}>{p.id} <small>{p.level==='surface'?'地面':'地下'}</small></button></Html>)}
    </>:<>
      {[{group:'main',position:[0,0,40] as T.Vector3Tuple},{group:'north',position:[0,0,-292] as T.Vector3Tuple}].map(g=><Html key={g.group} position={g.position} center zIndexRange={[5,0]}><div style={{display:'flex',gap:4}}>{METRO_LINES.filter(l=>l.group===g.group).map(l=><button key={l.id} type="button" style={{...(metroId===l.id?activeStyle:buttonStyle),boxShadow:`inset 0 3px ${l.color}`}} aria-label={`定位${l.name}`} onClick={()=>onSelectMetro?.(l.id)}>{l.id}</button>)}</div></Html>)}
      <Line points={[[0,-6,-205],[0,-6,-263]]} color="#299da5" lineWidth={3} dashed dashSize={3} gapSize={2}/>
    </>}
  </group>;
}

function Trains({running,view,cut}:{running:boolean;view:HubView;cut:number}) {
  const models=useMemo(()=>Array.from({length:4},createHubTrain),[]);
  const clock=useRef(0);
  useEffect(()=>()=>models.forEach(disposeModel),[models]);
  useEffect(()=>{
    const planes=[new T.Plane(new T.Vector3(1,0,0),326),new T.Plane(new T.Vector3(-1,0,0),326)];
    if(view==='section')planes.push(new T.Plane(new T.Vector3(0,0,-1),cut));
    for(const model of models)model.traverse(o=>{if(o instanceof T.Mesh){const m=o.material as T.Material;m.clippingPlanes=planes;m.clipShadows=true;m.needsUpdate=true;}});
  },[models,view,cut]);
  useFrame((_,dt)=>{
    if(running)clock.current+=Math.min(dt,.1);
    models.forEach((m,i)=>{
      const t=(clock.current+i*19)%90;
      let x=0;
      if(t<25){const a=t/25;x=-550*(1-a)**2;}
      else if(t>56){const a=(t-56)/34;x=550*a*a;}
      if(i%2)x=-x;
      m.position.set(x,11.4+(view==='exploded'?LIFT.rail:0),TRACK_Z[[2,9,18,25][i]]);
      m.visible=!['waiting','transport','governance'].includes(view);
    });
  });
  return <group name="AnimatedEMUs">{models.map((m,i)=><primitive key={i} object={m}/>)}</group>;
}

function Cars({running,view,state,parkingId,transportTab}:HubSceneProps) {
  const parts=useMemo(()=>{
    const pieces=createCarParts();
    const c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d')!;
    const gradient=ctx.createRadialGradient(32,32,6,32,32,32);gradient.addColorStop(0,'rgba(0,0,0,.5)');gradient.addColorStop(.65,'rgba(0,0,0,.24)');gradient.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
    const texture=new T.CanvasTexture(c);const shadow=new T.MeshStandardMaterial({map:texture,transparent:true,depthWrite:false,roughness:1});
    const geometry=new T.PlaneGeometry(3.3,6);geometry.rotateX(-Math.PI/2);geometry.translate(0,.015,0);
    pieces.push({geometry,material:shadow});return pieces;
  },[]),refs=useRef<(T.InstancedMesh|null)[]>([]),clock=useRef(0);
  const palette=useMemo(()=>['#e5ebeb','#cbd5d5','#455e69','#414849','#a16354','#b6b8b1'].map(c=>new T.Color(c)),[]);
  const dummy=useMemo(()=>new T.Object3D(),[]);
  const parked=useMemo(()=>PARKING.filter(p=>p.id!=='P1').flatMap(p=>parkingSpaces(p).filter((_,i)=>i%4===0).map(s=>({...s,id:p.id,level:p.level}))),[]);
  useEffect(()=>()=>{parts.forEach(p=>{p.geometry.dispose();p.material.map?.dispose();p.material.dispose();});},[parts]);
  useFrame((_,dt)=>{
    if(running)clock.current+=Math.min(dt,.1);
    const visible=parked.filter(p=>view==='overview'?p.level==='surface':view==='parking'?p.id===parkingId:view==='transport'?transportTab==='parking':['exploded','section'].includes(view));
    const traffic=['overview','section'].includes(view)?48:0,queue=(view==='parking'&&parkingId==='P2')||view==='section'?Math.min(22,Math.ceil(state.exit*.8)+1):0;
    const count=visible.length+traffic+queue;
    for(let index=0;index<count;index++){
      const i=index-visible.length;
      let x=0,y=-100,z=0,yaw=0;
      if(i<0){
        const p=visible[index];({x,y,z,yaw}=p);if(view==='exploded'&&p.level==='underground')y+=LIFT.parking;
      }else if(i<24&&traffic){
        const side=i%2?1:-1,travel=(clock.current*6+i*59)%700;x=side*348+(i%4<2?-4:4);z=side>0?350-travel:travel-350;y=.09;yaw=side>0?Math.PI:0;
      }else if(i<48&&traffic){
        const side=i%2?1:-1;x=((clock.current*4+(i-24)*23)%266)-133;z=side*232+(i%3-1)*4.5;y=side>0?22.52:12.52;yaw=-Math.PI/2;
      }else{
        const j=i-traffic;x=432;z=144-j*6.7;y=LEVEL.parking+.1;yaw=0;
      }
      dummy.position.set(x,y,z);dummy.rotation.set(0,yaw,0);dummy.scale.setScalar(y===-100?0:1);dummy.updateMatrix();
      refs.current.forEach((m,j)=>{if(m){m.setMatrixAt(index,dummy.matrix);if(parts[j].paint)m.setColorAt(index,palette[index%palette.length]);}});
    }
    refs.current.forEach(m=>{if(m){m.count=count;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}});
  });
  return <group name="SurfaceAndUndergroundCars">{parts.map((p,i)=><instancedMesh key={i} ref={m=>{refs.current[i]=m;}} args={[p.geometry,p.material,parked.length+70]} frustumCulled={false} castShadow={i<parts.length-1} receiveShadow/>)}</group>;
}

function Passengers({running,view}:{running:boolean;view:HubView}) {
  const {scene}=useThree(),group=useRef<T.Group>(null);
  const refs=useRef<(T.InstancedMesh|null)[]>([]),clock=useRef(0),dummy=useMemo(()=>new T.Object3D(),[]);
  const parts=useMemo(()=>[
    {g:new T.CapsuleGeometry(.18,.36,3,8),m:new T.MeshStandardMaterial({color:'#627b82',roughness:.9}),y:1.12,x:0,limb:0},
    {g:new T.SphereGeometry(.135,8,6),m:new T.MeshStandardMaterial({color:'#cba789',roughness:.85}),y:1.62,x:0,limb:0},
    ...[-1,1].map(side=>({g:new T.CapsuleGeometry(.07,.59,3,6),m:new T.MeshStandardMaterial({color:'#344247',roughness:.8}),y:.42,x:side*.105,limb:side})),
    ...[-1,1].map(side=>({g:new T.CapsuleGeometry(.065,.43,3,6),m:new T.MeshStandardMaterial({color:'#75898d',roughness:.9}),y:1.13,x:side*.255,limb:-side})),
    {g:new T.BoxGeometry(.32,.5,.23),m:new T.MeshStandardMaterial({color:'#8a6961',roughness:.7}),y:.26,x:.48,limb:0},
  ],[]);
  useEffect(()=>()=>parts.forEach(p=>{p.g.dispose();p.m.dispose();}),[parts]);
  useFrame((_,dt)=>{
    if(running)clock.current+=Math.min(dt,.1);
    const model=scene.getObjectByName('NanjingSouth_IntegratedHub');
    const levels=['waiting','arrival','metro'] as const;
    const layers=Object.fromEntries(levels.map(id=>[id,model?.children.find(g=>g.name===id)]));
    const active=levels.filter(id=>layers[id]?.visible&&(
      ['overview','section','exploded'].includes(view)||view===id
    ));
    const countByLayer={waiting:0,arrival:0,metro:0};
    const floorY={waiting:LEVEL.waiting+(layers.waiting?.position.y??0),arrival:LEVEL.arrival+(layers.arrival?.position.y??0),metro:-12.2+(layers.metro?.position.y??0)};
    let count=0;
    for(let i=0;i<192;i++){
      const level=i<80?'waiting':i<144?'arrival':'metro';
      if(!active.includes(level))continue;
      const waiting=i<80,j=waiting?i:i-80;
      const y=floorY[level];
      let z=((j*29+clock.current*(i%2?1:-1))%340+340)%340-170;
      const baseX=waiting?((j%7)-3)*4:((j%5)-2)*5;
      const distance=Math.min(...[-140,0,140].map(h=>Math.abs(z-h)));
      const detour=waiting?0:1-T.MathUtils.smoothstep(distance,16,29);
      const side=i%2?1:-1;
      let x=T.MathUtils.lerp(baseX,side*(22+j%3*1.5),detour);
      if(i>=144){
        if(i<168)x=i%2?-14.6:14.6;
        else {x=((j*29+clock.current*(i%2?1:-1))%256+256)%256-128;z=-289.4;}
      }
      parts.forEach((p,n)=>{
        const swing=Math.sin(clock.current*4+i)*.31*p.limb;
        dummy.position.set(x+p.x,y+p.y,z+(n===6?.35:0));dummy.rotation.set(swing,i%2?0:Math.PI,0);dummy.updateMatrix();refs.current[n]?.setMatrixAt(count,dummy.matrix);
        if(n===0)refs.current[n]?.setColorAt(count,new T.Color(['#718796','#b08d65','#a35857','#b3b6aa','#476159'][i%5]));
      });
      count++;countByLayer[level]++;
    }
    if(group.current)group.current.userData={countByLayer,floorY};
    refs.current.forEach(m=>{if(m){m.count=count;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}});
  });
  return <group ref={group} name="Passengers">{parts.map((p,i)=><instancedMesh key={i} ref={m=>{refs.current[i]=m;}} args={[p.g,p.m,192]} castShadow frustumCulled={false}/>)}</group>;
}

function Camera({view,revision,parkingId,metroId,transportTab,transportFocus,governance,inspection='default',compactPreview=false}:HubSceneProps) {
  const {camera,size}=useThree(),controls=useRef<any>(null),manual=useRef(false),target=useRef(new T.Vector3(0,5,0));
  const reset=useRef(true);
  useEffect(()=>{manual.current=false;reset.current=true;},[view,revision,parkingId,metroId,transportTab,transportFocus,size.width,size.height,governance.lens]);
  useFrame((_,dt)=>{
    const mobile=size.width<700;
    const probe=new URLSearchParams(location.search).has('qa')?(window as any).__HUB_DEBUG__:undefined;
    if(probe?.pose){
      camera.position.fromArray(probe.pose[0]);
      if(controls.current){controls.current.target.fromArray(probe.pose[1]);controls.current.update();}
      if(camera instanceof T.PerspectiveCamera){
        fitHubDepth(camera,new T.Vector3(...probe.pose[1]));
        if(probe.near){camera.near=probe.near;camera.updateProjectionMatrix();}
      }
      return;
    }
    const poses:Record<HubView,[T.Vector3Tuple,T.Vector3Tuple]>={
      overview:[[790,490,850],[0,8,0]],
      section:[[190,180,780],[0,6,-65]],
      exploded:[[690,440,740],[0,80,0]],
      waiting:[[2,26,165],[0,30,-50]],
      rail:[[238,15.5,139.3],[-70,14.5,139.3]],
      arrival:[[24,3.2,185],[20,3,-50]],
      parking:[[237,-3.8,148],[230,-3.2,20]],
      metro:[[16,-9.7,172],[13,-10,-28]],
      transport:[[680,960,720],[0,-5,0]],
      governance:[[880,860,1040],[0,0,0]],
    };
    const pFacility=getParking(parkingId),b=pFacility.bounds!,line=getMetro(metroId),north=line.group==='north';
    const entry=pFacility.entrances[0].points[0];
    const aisleX=b.x-b.width/2+29+Math.round((b.width/2-29)/24)*24;
    if(view==='parking')poses.parking=pFacility.level==='surface'?[[b.x+50,42,b.z+65],[b.x,1,b.z]]:[[aisleX+3.4,b.displayY+2.5,b.z+Math.min(70,b.depth*.35)],[aisleX+3.4,b.displayY+2.2,b.z-30]];
    if(view==='metro')poses.metro=north?[[112,-9.7,-290],[-80,-10,-290]]:[[line.id==='1'?-12.5:12.5,-9.7,172],[line.id==='1'?-12.5:12.5,-10,-28]];
    if(transportFocus==='entrance'&&(view==='parking'||(view==='transport'&&transportTab==='parking')))poses[view]=[[entry[0]+50,38,entry[2]+55],[entry[0],0,entry[2]]];
    if(parkingId==='P8'&&transportFocus==='entrance'&&(view==='parking'||(view==='transport'&&transportTab==='parking')))poses[view]=[[-235,112,-90],[-368,1,-225]];
    if(view==='transport'){
      if(transportTab==='metro')poses.transport=transportFocus==='network'?[[460,600,460],[0,-8,-95]]:north?[[180,125,-190],[0,-12,-292]]:[[100,220,210],[0,-12,0]];
      else if(transportFocus==='facility')poses.transport=[[b.x+b.width,b.displayY+Math.max(b.width,b.depth)*1.35,b.z+b.depth],[b.x,b.displayY,b.z]];
    }
    if(transportFocus==='entrance'&&(view==='metro'||(view==='transport'&&transportTab==='metro')))poses[view]=north?[[45,-3.7,-274],[-15,-3.8,-300]]:[[20,-3.7,165],[0,-3.8,-40]];
    if(view==='overview'&&inspection==='south-facade')poses.overview=[[104,48,355],[0,35,209]];
    if(view==='overview'&&inspection==='south-entry')poses.overview=[[53,25,222],[18,34,209]];
    if(view==='waiting'&&inspection==='waiting-side')poses.waiting=[[41,24.2,140],[66,29,68]];
    const [p,q]=poses[view];
    const dest=new T.Vector3(...p),aim=new T.Vector3(...q);
    if(view==='governance'&&size.width>=1100){
      dest.sub(aim).multiplyScalar(Math.max(1.03,900/(size.width-600))*(governance.lens==='districts'?1.16:1)).add(aim);
      // Reserve the fixed-width inspector in screen space, including narrow desktop windows.
      const distance=dest.distanceTo(aim),fov=(camera as T.PerspectiveCamera).fov;
      const offset=distance*Math.tan(T.MathUtils.degToRad(fov/2))*418/size.height;
      const shift=new T.Vector3().subVectors(dest,aim).cross(camera.up).normalize().multiplyScalar(-offset);dest.add(shift);aim.add(shift);
    }
    if(view==='governance'&&size.width<1100)dest.sub(aim).multiplyScalar(Math.max(1.15,1.35*size.height/size.width)*(governance.lens==='districts'?1.15:1)).add(aim);
    if(view==='transport'&&!mobile&&transportFocus!=='entrance'){
      dest.sub(aim).multiplyScalar(transportFocus==='network'?1.08:1).add(aim);
      const shift=new T.Vector3(1,0,0).applyQuaternion(camera.quaternion).multiplyScalar(transportFocus==='network'?150:35);
      dest.add(shift);aim.add(shift);
    }
    const interior=['waiting','rail','arrival','parking','metro'].includes(view)||(view==='transport'&&transportTab==='metro'&&transportFocus==='entrance');
    if(mobile&&!interior&&view!=='governance')dest.sub(aim).multiplyScalar(compactPreview?Math.max(1.8,1.6*size.height/size.width):inspection==='south-entry'?1:inspection==='south-facade'?1.65:view==='transport'?(transportFocus==='network'?2.3:1.7):view==='exploded'?2.35:2.9).add(aim);
    if(manual.current){if(camera instanceof T.PerspectiveCamera)fitHubDepth(camera,controls.current?.target??target.current);return;}
    if(reset.current&&interior){camera.position.copy(dest);target.current.copy(aim);reset.current=false;}
    else {camera.position.lerp(dest,1-Math.exp(-dt*4));target.current.lerp(aim,1-Math.exp(-dt*4));reset.current=false;}
    if(controls.current){controls.current.target.copy(target.current);controls.current.update();}
    if(camera instanceof T.PerspectiveCamera)fitHubDepth(camera,target.current);
  });
  return <OrbitControls ref={controls} enableDamping dampingFactor={.09} minDistance={2} maxDistance={4400} minPolarAngle={.02} maxPolarAngle={Math.PI-.05} onStart={()=>{manual.current=true;}}/>;
}

function Diagnostics({view}:{view:HubView}) {
  const {gl,scene,camera}=useThree();const timer=useRef(0),frames=useRef(0);
  useFrame((_,dt)=>{
    timer.current+=dt;frames.current++;
    if(timer.current>.8){
      if(new URLSearchParams(location.search).has('qa'))(window as any).__HUB_RENDER__={view,calls:gl.info.render.calls,triangles:gl.info.render.triangles,geometries:gl.info.memory.geometries,textures:gl.info.memory.textures,fps:frames.current/timer.current,camera:camera.position.toArray(),depth:camera instanceof T.PerspectiveCamera?{near:camera.near,far:camera.far}:null,pixelRatio:gl.getPixelRatio(),trains:scene.getObjectByName('AnimatedEMUs')?.children.map(c=>c.position.toArray()),passengers:scene.getObjectByName('Passengers')?.userData,model:scene.getObjectByName('NanjingSouth_IntegratedHub')?.userData,governance:scene.getObjectByName('Governance_Overlay')?.userData};
      frames.current=0;timer.current=0;
    }
  });return null;
}

export function HubRenderFinish({view, adaptive = false}:{view:HubView; adaptive?: boolean}) {
  const {gl,scene,camera,size}=useThree();
  const pipeline=useMemo(()=>{
    const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType});
    const composer=new EffectComposer(gl,target);
    const render=new RenderPass(scene,camera);
    const ao=new GTAOPass(scene,camera,1,1);
    ao.updateGtaoMaterial({radius:2.8,distanceExponent:1,thickness:1,scale:1,samples:8});
    ao.updatePdMaterial({samples:8,radius:4});
    ao.blendIntensity=.72;
    const output=new OutputPass(),antialias=new SMAAPass();
    composer.addPass(render);composer.addPass(ao);composer.addPass(antialias);composer.addPass(output);
    return {composer,ao,render,output,antialias};
  },[gl,scene,camera]);
  useEffect(()=>{
    const ratio=gl.getPixelRatio();
    pipeline.composer.setPixelRatio(ratio);
    pipeline.composer.setSize(size.width,size.height);
    // Contact shading is low frequency; keep geometry/color/SMAA at full resolution.
    pipeline.ao.setSize(Math.ceil(size.width*ratio*.65),Math.ceil(size.height*ratio*.65));
  },[pipeline,gl,size]);
  useEffect(()=>{pipeline.ao.updateGtaoMaterial({radius:['overview','section','exploded'].includes(view)?7:2.8});},[pipeline,view]);
  useEffect(()=>{gl.info.autoReset=false;return()=>{gl.info.autoReset=true;pipeline.ao.dispose();pipeline.output.dispose();pipeline.antialias.dispose();pipeline.composer.dispose();};},[pipeline,gl]);
  useFrame((_,dt)=>{
    gl.info.reset();
    const probe=new URLSearchParams(location.search).has('qa')?(window as any).__HUB_DEBUG__:undefined;
    gl.shadowMap.enabled=!probe?.noShadows;
    pipeline.ao.enabled=!probe?.noAO&&(!adaptive||size.width>760);
    if(probe?.raw)gl.render(scene,camera);else pipeline.composer.render(dt);
  },1);
  return null;
}

export default function HubScene(props:HubSceneProps) {
  return <Canvas camera={{position:[650,400,725],fov:40,near:.16,far:8000}} shadows={{type:T.PCFShadowMap}} dpr={[1,1.5]} gl={{antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'}} onCreated={({gl})=>{gl.localClippingEnabled=true;gl.toneMapping=T.ACESFilmicToneMapping;gl.outputColorSpace=T.SRGBColorSpace;}}>
    <color attach="background" args={['#dce5e6']}/>
    <HubLighting {...props}/><Building {...props}/><TransportMarkers {...props}/><GovernanceLayer {...props}/>
    <Trains running={props.running} view={props.view} cut={props.cut}/><Cars {...props}/><Passengers running={props.running} view={props.view}/>
    <LevelLabels view={props.view}/><Camera {...props}/><Diagnostics view={props.view}/><HubRenderFinish view={props.view}/>
  </Canvas>;
}
