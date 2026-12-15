import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import skyUrl from './assets/kloppenheim_06_puresky_1k.hdr?url';
import RAPIER from '@dimforge/rapier3d-compat';
import { createWorld, createCarParts, random, signTexture, OBSTACLES, ZONES } from './world';
import type { CameraMode, GameState, ZoneId } from './types';

export interface SceneInput { state: GameState; round: number; paused: boolean; speed: number; mode: CameraMode; zone: ZoneId; quality: 'high'|'low'; move: Set<string>; onZone: (zone:ZoneId)=>void; }
let rapierReady:Promise<void>|undefined;
const initPhysics=()=>rapierReady??=RAPIER.init();
const dummy=new T.Object3D();
const trafficPoses=Array.from({length:70},()=>({position:new T.Vector3(0,-100,0),yaw:0}));

function World() {
  const world=useMemo(createWorld,[]);
  return <primitive object={world} />;
}

function path(points:T.Vector3Tuple[]) {
  const p=new T.CurvePath<T.Vector3>();
  for(let i=1;i<points.length;i++)p.add(new T.LineCurve3(new T.Vector3(...points[i-1]),new T.Vector3(...points[i])));
  return p;
}
const queuePath=path([[123,0.12,129.5],[174,0.12,129.5],[180,0.12,136],[180,0.12,410]]);
const walkPath=path([[79,0.05,104],[80,0.05,117],[112,0.05,119],[116,0.05,150],[151,0.05,150],[159,0.05,147]]);
const responderPath=path([[110,0.1,169],[115,0.1,169],[115,0.1,149],[142,0.1,149],[144,0.1,145]]);

function Traffic({state,round,paused,speed,quality}:SceneInput) {
  const parts=useMemo(createCarParts,[]);
  const meshes=useRef<(T.InstancedMesh|null)[]>([]);
  const smoothed=useRef({departed:state.departed,time:state.time});
  useEffect(()=>{smoothed.current={departed:state.departed,time:state.time};},[round]);
  const colors=useMemo(()=>['#edf0eb','#d6dfdb','#2d4b57','#9caeb6','#244d49','#b5b1a9','#8c3e38'].map(v=>new T.Color(v)),[]);
  const count=quality==='low'?48:70;
  useFrame((_,delta)=>{
    const s=smoothed.current;
    if(state.time<s.time-2)s.departed=state.departed;
    s.departed=T.MathUtils.damp(s.departed,state.departed,6,delta);
    if(!paused)s.time+=Math.min(delta,0.08)*speed;
    if(Math.abs(s.time-state.time)>2)s.time=state.time;
    const waiting=Math.min(count-18,Math.ceil(state.queue));
    for(let i=0;i<count;i++){
      let pos:T.Vector3,angle:number;
      if(i<waiting){
        const queueIndex=waiting>1?i*(Math.ceil(state.queue)-1)/(waiting-1):0;
        const t=Math.min(0.99,(queueIndex*5.2+(1-s.departed%1)*5.2)/queuePath.getLength());
        pos=queuePath.getPoint(t);const tangent=queuePath.getTangent(t);angle=Math.atan2(-tangent.x,-tangent.z);
      } else if(i<waiting+8){
        const travel=(s.departed*5.2+(i-waiting)*22)%130;
        pos=new T.Vector3(120-travel,0.12,129.5);angle=-Math.PI/2;
      } else if(i<waiting+18){
        const travel=(s.time*5+(i-waiting)*29)%440;
        pos=new T.Vector3(190,0.12,240-travel);angle=Math.PI;
      }else {pos=new T.Vector3(0,-100,0);angle=0;}
      dummy.position.copy(pos);dummy.rotation.set(0,angle,0);dummy.scale.setScalar(1);dummy.updateMatrix();
      trafficPoses[i].position.copy(pos);trafficPoses[i].yaw=angle;
      parts.forEach((p,j)=>{const mesh=meshes.current[j];if(mesh){mesh.setMatrixAt(i,dummy.matrix);if(p.paint)mesh.setColorAt(i,colors[i%colors.length]);}});
    }
    meshes.current.forEach(m=>{if(m){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}});
    for(let i=count;i<70;i++)trafficPoses[i].position.set(0,-100,0);
  });
  return <group name="Traffic"><>{parts.map((p,i)=><instancedMesh key={i} ref={m=>{meshes.current[i]=m;}} args={[p.geometry,p.material,count]} castShadow receiveShadow frustumCulled={false}/>)}</></group>;
}

function People({state,round,paused,speed,quality}:SceneInput){
  const meshes=useRef<(T.InstancedMesh|null)[]>([]);
  const clock=useRef(0);
  useEffect(()=>{clock.current=state.time;},[round]);
  const geometries=useMemo(()=>[
    new T.CapsuleGeometry(0.19,0.40,3,6),new T.SphereGeometry(0.135,8,6),
    new T.CapsuleGeometry(0.07,0.47,2,5),new T.CapsuleGeometry(0.07,0.47,2,5),
    new T.CapsuleGeometry(0.065,0.42,2,5),new T.CapsuleGeometry(0.065,0.42,2,5),
    new T.BoxGeometry(0.32,0.52,0.23),new T.BoxGeometry(0.30,0.055,0.22),
  ],[]);
  const materials=useMemo(()=>['#ffffff','#ceaa8a','#354344','#354344','#ffffff','#ffffff','#7d6870','#26302f'].map(color=>new T.MeshStandardMaterial({color,roughness:0.85})),[]);
  const palette=useMemo(()=>['#ddd8c9','#3e6975','#9f5553','#e2e6e4','#536b54','#4c4d5d','#c2945f'].map(c=>new T.Color(c)),[]);
  const count=quality==='low'?60:100;
  useFrame((_,delta)=>{
    if(!paused&&state.status==='playing')clock.current+=Math.min(delta,0.08)*speed;
    for(let i=0;i<count;i++){
      const travel=(clock.current*1.3+i*1.61)%walkPath.getLength();
      const p=walkPath.getPoint(travel/walkPath.getLength());
      const tangent=walkPath.getTangent(travel/walkPath.getLength());
      const queueing=i<Math.min(42,Math.ceil(state.pedestrians));
      if(queueing){p.set(132+(i%12)*1.6,0.05,150+Math.floor(i/12)*0.85);}
      else {p.x+=random(i)*1.4-0.7;p.z+=random(i+40)*1.4-0.7;}
      const yaw=queueing?Math.PI/2:Math.atan2(tangent.x,tangent.z);
      const swing=queueing?0:Math.sin(clock.current*7+i)*0.38;
      const scale=0.94+random(i+5)*0.18;
      const parts=[{y:1.03,x:0,z:0,rx:0},{y:1.6,x:0,z:0,rx:0},{y:0.36,x:-0.11,z:0,rx:swing},{y:0.36,x:0.11,z:0,rx:-swing},{y:1.00,x:-0.27,z:0,rx:-swing},{y:1.00,x:0.27,z:0,rx:swing},{y:0.28,x:0.39,z:-0.35,rx:0},{y:0.025,x:0,z:0,rx:0}];
      parts.forEach((part,j)=>{
        const local=new T.Vector3(part.x,part.y,part.z).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw);
        dummy.position.copy(p).add(local);dummy.rotation.set(part.rx,yaw,0);dummy.scale.setScalar(j===6&&i%3===0?0:scale);dummy.updateMatrix();
        const mesh=meshes.current[j];if(mesh){mesh.setMatrixAt(i,dummy.matrix);if(j===0||j===4||j===5)mesh.setColorAt(i,palette[i%palette.length]);}
      });
    }
    meshes.current.forEach(m=>{if(m){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}});
  });
  return <group name="Passengers">{geometries.map((g,i)=><instancedMesh key={i} ref={m=>{meshes.current[i]=m;}} args={[g,materials[i],count]} castShadow frustumCulled={false}/>)}</group>;
}

function Officer({position,walking=false,time=0}:{position:T.Vector3Tuple;walking?:boolean;time?:number}){
  const swing=walking?Math.sin(time*7)*0.4:0;
  return <group position={position}>
    <mesh position={[0,1.02,0]} castShadow><capsuleGeometry args={[0.21,0.43,3,8]}/><meshStandardMaterial color="#b7c858" roughness={0.85}/></mesh>
    <mesh position={[0,1.09,0.19]}><boxGeometry args={[0.38,0.10,0.03]}/><meshStandardMaterial color="#edf3e8"/></mesh>
    <mesh position={[0,1.62,0]} castShadow><sphereGeometry args={[0.14,12,8]}/><meshStandardMaterial color="#cea681"/></mesh>
    <mesh position={[0,1.73,0]}><cylinderGeometry args={[0.17,0.17,0.09,12]}/><meshStandardMaterial color="#f1f3ee"/></mesh>
    {[-1,1].map(sign=><group name={`officer-leg-${sign}`} key={sign} position={[sign*0.115,0.69,0]} rotation={[swing*sign,0,0]}><mesh position={[0,-0.3,0]} castShadow><capsuleGeometry args={[0.085,0.45,3,6]}/><meshStandardMaterial color="#33484c"/></mesh><mesh position={[0,-0.62,0.07]}><boxGeometry args={[0.17,0.12,0.3]}/><meshStandardMaterial color="#202b2e"/></mesh></group>)}
    {[-1,1].map(sign=><mesh name={`officer-arm-${sign}`} key={sign} position={[sign*0.29,1,0]} rotation={[-swing*sign,0,sign*0.15]} castShadow><capsuleGeometry args={[0.075,0.47,3,6]}/><meshStandardMaterial color="#c0d6de"/></mesh>)}
  </group>;
}

function Responders({state}:SceneInput){
  const progress=state.verification==='active'?Math.max(0,1-(state.verifyAt-state.time)/12):state.verified?1:0;
  const p=responderPath.getPoint(T.MathUtils.clamp(progress,0,1)).toArray();
  const reliefProgress=state.relief==='idle'?0:state.relief==='done'?1:T.MathUtils.clamp(1-(state.reliefAt-36-state.time)/6,0,1);
  const reliefPoint:T.Vector3Tuple=[112+23*reliefProgress,0.1,168-16*reliefProgress];
  return <group name="Responders"><Officer position={p} walking={state.verification==='active'} time={state.time}/><Officer position={[128,0.1,145]} walking={false} time={state.time}/><Officer position={reliefPoint} walking={state.relief==='active'&&reliefProgress<1} time={state.time}/>{state.coordination==='done'&&<Officer position={[193,0.1,157]} time={state.time}/>}</group>;
}

function Gate({state}:SceneInput){
  const arm=useRef<T.Group>(null);
  useFrame((_,delta)=>{if(arm.current)arm.current.rotation.x=T.MathUtils.damp(arm.current.rotation.x,state.guiding?-1.2:state.departed%1>0.25?-1.0:-0.05,4,delta);});
  const label=useMemo(()=>signTexture('出口','EXIT', '#264d50'),[]);
  return <group position={[125,0.12,126]}>
    <mesh position={[0,0.7,0]} castShadow><boxGeometry args={[0.7,1.4,0.6]}/><meshStandardMaterial color="#ddb944"/></mesh>
    <group ref={arm} position={[0,1.35,0]}><mesh position={[0,0,2]} castShadow><boxGeometry args={[0.12,0.13,4]}/><meshStandardMaterial color="#f3eee0"/></mesh>{[0.6,1.6,2.6,3.6].map(z=><mesh key={z} position={[0,0,z]}><boxGeometry args={[0.13,0.14,0.38]}/><meshStandardMaterial color="#c94e3d"/></mesh>)}</group>
    <mesh position={[0.38,1.1,0]} rotation={[0,Math.PI/2,0]}><planeGeometry args={[0.4,0.55]}/><meshBasicMaterial map={label}/></mesh>
    <mesh position={[0,1.5,0]}><sphereGeometry args={[0.12,8,6]}/><meshBasicMaterial color={state.guiding?'#6ac993':'#dc684b'}/></mesh>
  </group>;
}

function Hotspots({zone,onZone,state}:SceneInput){
  return <group>{Object.entries(ZONES).map(([id,z],i)=><group key={id} position={z.position}>
    <mesh rotation={[-Math.PI/2,0,0]} position={[0,0.10,0]}><ringGeometry args={[2.2,2.35,36]}/><meshBasicMaterial color={zone===id?'#2c9b87':'#e3dfc6'} transparent opacity={0.65}/></mesh>
    <Html position={[0,5.5,0]} center zIndexRange={[9,0]}><button className={`world-tag ${zone===id?'selected':''} ${id==='road'&&state.overflowSeconds>0?'overflow':''}`} onClick={()=>onZone(id as ZoneId)}><span>{String(i+1).padStart(2,'0')}</span>{id==='road'&&state.overflowSeconds>0?`队列外溢 · ${Math.ceil(state.queue)} 辆`:z.label}</button></Html>
  </group>)}</group>;
}

function Controls({mode,zone,round,move,paused}:SceneInput){
  const {camera,gl,size}=useThree();
  const orbit=useRef<any>(null);
  const player=useRef<T.Group>(null);
  const location=useRef(new T.Vector3(145,1.8,154));
  const yaw=useRef(Math.PI),pitch=useRef(0);
  const physics=useRef<{world:RAPIER.World;collider:RAPIER.Collider;cars:RAPIER.Collider[];controller:RAPIER.KinematicCharacterController}|null>(null);
  const target=useRef(new T.Vector3(0,8,32));
  const desired=useRef(new T.Vector3(285,185,350));
  const transitioning=useRef(true);
  const walkClock=useRef(0);
  useEffect(()=>{
    let cancelled=false;
    void initPhysics().then(()=>{
      if(cancelled)return;
      const world=new RAPIER.World({x:0,y:0,z:0});
      for(const b of OBSTACLES)world.createCollider(RAPIER.ColliderDesc.cuboid(b.w/2,b.h/2,b.d/2).setTranslation(b.x,b.h/2,b.z));
      const collider=world.createCollider(RAPIER.ColliderDesc.capsule(0.5,0.3).setTranslation(location.current.x,1,location.current.z));
      const cars=trafficPoses.map(()=>world.createCollider(RAPIER.ColliderDesc.cuboid(1.08,0.78,2.3).setTranslation(0,-100,0)));
      const controller=world.createCharacterController(0.04);controller.setSlideEnabled(true);world.step();physics.current={world,collider,cars,controller};
    });
    return()=>{cancelled=true;physics.current?.world.free();physics.current=null;};
  },[]);
  useEffect(()=>{
    const p=ZONES[zone].position;
    location.current.set(p[0]+6,1.8,p[2]+12);yaw.current=Math.PI+0.2;pitch.current=0;
    if(mode==='overview'){
      desired.current.set(265,130,330);target.current.set(20,9,49);
      if(size.width<760){desired.current.set(310,210,455);target.current.set(80,0,100);}
      if(zone!=='parking'){desired.current.set(p[0]+130,100,p[2]+160);target.current.set(p[0]-20,1,p[2]-30);}
    }
    transitioning.current=true;
    walkClock.current=0;
  },[mode,zone,round,size.width]);
  useEffect(()=>{
    let drag=false,lastX=0,lastY=0;
    const down=(e:PointerEvent)=>{if(mode==='overview')return;drag=true;lastX=e.clientX;lastY=e.clientY;gl.domElement.setPointerCapture(e.pointerId);};
    const motion=(e:PointerEvent)=>{if(!drag)return;yaw.current-=(e.clientX-lastX)*0.005;pitch.current=T.MathUtils.clamp(pitch.current-(e.clientY-lastY)*0.004,-0.7,0.6);lastX=e.clientX;lastY=e.clientY;};
    const up=()=>{drag=false;};
    gl.domElement.addEventListener('pointerdown',down);gl.domElement.addEventListener('pointermove',motion);gl.domElement.addEventListener('pointerup',up);gl.domElement.addEventListener('pointercancel',up);
    return()=>{gl.domElement.removeEventListener('pointerdown',down);gl.domElement.removeEventListener('pointermove',motion);gl.domElement.removeEventListener('pointerup',up);gl.domElement.removeEventListener('pointercancel',up);};
  },[mode,gl]);
  useFrame((_,dt)=>{
    dt=Math.min(dt,0.06);
    if(mode==='overview'){
      if(transitioning.current){camera.position.lerp(desired.current,1-Math.exp(-dt*4));orbit.current?.target.lerp(target.current,1-Math.exp(-dt*4));if(camera.position.distanceTo(desired.current)<0.2)transitioning.current=false;}
    } else {
      const forward=Number(move.has('forward'))-Number(move.has('back'));
      const side=Number(move.has('right'))-Number(move.has('left'));
      if(!paused&&(forward||side)&&physics.current){
        const displacement=new T.Vector3(Math.sin(yaw.current)*forward-Math.cos(yaw.current)*side,0,Math.cos(yaw.current)*forward+Math.sin(yaw.current)*side).normalize().multiplyScalar(dt*9);
        const ph=physics.current;ph.collider.setTranslation({x:location.current.x,y:1,z:location.current.z});
        ph.cars.forEach((c,i)=>{const p=trafficPoses[i];c.setTranslation({x:p.position.x,y:p.position.y+0.8,z:p.position.z});c.setRotation(new T.Quaternion().setFromAxisAngle(T.Object3D.DEFAULT_UP,p.yaw));});
        ph.world.step();ph.controller.computeColliderMovement(ph.collider,displacement);
        const m=ph.controller.computedMovement();location.current.x=T.MathUtils.clamp(location.current.x+m.x,-235,230);location.current.z=T.MathUtils.clamp(location.current.z+m.z,-230,245);
      }
      const look=new T.Vector3(Math.sin(yaw.current),pitch.current,Math.cos(yaw.current));
      const pos=location.current.clone();if(mode==='follow')pos.addScaledVector(look,-7).add(new T.Vector3(0,3,0));
      camera.position.lerp(pos,1-Math.exp(-dt*12));camera.lookAt(location.current.clone().addScaledVector(look,20));
    }
    if(player.current){
      player.current.position.copy(location.current).setY(0.1);player.current.rotation.y=yaw.current;player.current.visible=mode==='follow';
      const moving=!paused&&move.size>0;if(moving)walkClock.current+=dt;
      for(const sign of [-1,1]){const leg=player.current.getObjectByName(`officer-leg-${sign}`),arm=player.current.getObjectByName(`officer-arm-${sign}`);const swing=moving?Math.sin(walkClock.current*9)*0.4*sign:0;if(leg)leg.rotation.x=swing;if(arm)arm.rotation.x=-swing;}
    }
    if(new URLSearchParams(locationSearch()).has('qa'))(window as any).__PLAYER_POSITION__=location.current.toArray();
  });
  return <><OrbitControls ref={orbit} enabled={mode==='overview'} enableDamping minDistance={35} maxDistance={650} minPolarAngle={0.15} maxPolarAngle={Math.PI/2-0.04} target={[15,7,43]} onStart={()=>{transitioning.current=false;}}/><group ref={player}><Officer position={[0,0,0]}/></group></>;
}
function locationSearch(){return window.location.search;}

function Diagnostics({state}:SceneInput){
  const {gl,scene}=useThree();const last=useRef(0),frames=useRef(0);
  useFrame((_,delta)=>{last.current+=delta;frames.current++;if(last.current>1){(window as any).__THREE_GAME_DIAGNOSTICS__={renderer:{...gl.info.render,...gl.info.memory,render:gl.info.render,memory:gl.info.memory},state:{time:state.time,status:state.status,queue:state.queue},fps:frames.current/last.current,sceneObjects:scene.children.length,physics:{engine:'rapier',timestep:1/60,colliders:OBSTACLES.length+71},dpr:gl.getPixelRatio()};last.current=0;frames.current=0;}});
  return null;
}

function Reflections(){
  const {gl,scene}=useThree();
  useEffect(()=>{
    let cancelled=false;let env:T.WebGLRenderTarget|undefined,sky:T.DataTexture|undefined;
    new HDRLoader().load(skyUrl,texture=>{
      if(cancelled){texture.dispose();return;}
      sky=texture;texture.mapping=T.EquirectangularReflectionMapping;
      const pmrem=new T.PMREMGenerator(gl);env=pmrem.fromEquirectangular(texture);pmrem.dispose();
      scene.environment=env.texture;scene.environmentIntensity=0.7;scene.background=texture;scene.backgroundIntensity=0.75;
    });
    return()=>{cancelled=true;scene.environment=null;scene.background=new T.Color('#b8d0d4');env?.dispose();sky?.dispose();};
  },[gl,scene]);
  return null;
}

export default function GameScene(props:SceneInput){
  return <Canvas shadows={props.quality==='high'} dpr={props.quality==='high'?[1,1.5]:1} camera={{position:[285,185,350],fov:46,near:0.2,far:2000}} gl={{antialias:true,preserveDrawingBuffer:true}} onCreated={({gl})=>{gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=0.95;gl.outputColorSpace=T.SRGBColorSpace;}}>
    <color attach="background" args={['#b8d0d4']}/><fog attach="fog" args={['#bfd0ce',530,1250]}/>
    <hemisphereLight args={['#d5e6ed','#72766a',1.1]}/>
    <directionalLight position={[-130,220,170]} intensity={2.0} color="#fff4d9" castShadow={props.quality==='high'} shadow-mapSize={[2048,2048]} shadow-camera-left={-290} shadow-camera-right={290} shadow-camera-top={290} shadow-camera-bottom={-290} shadow-camera-far={650} shadow-normalBias={0.2} shadow-bias={-0.0001}/>
    <directionalLight position={[140,80,-100]} intensity={0.7} color="#c0d6e3"/>
    <Reflections/><World/><Traffic {...props}/><People {...props}/><Responders {...props}/><Gate {...props}/><Hotspots {...props}/><Controls {...props}/><Diagnostics {...props}/>
  </Canvas>;
}
