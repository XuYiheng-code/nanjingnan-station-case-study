import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as T from 'three';
import { MeshKit } from '../architecture/meshKit';
import { createStationArchitecture } from '../architecture/stationModel';
import { createCarParts } from '../game/world';
import type { DemoState } from './scenario';

export type Focus = 'all' | 'garage' | 'road';
const surface = (name: string, color: string, roughness = .8, metalness = 0) => {
  const m = new T.MeshStandardMaterial({ color, roughness, metalness }); m.name = name; return m;
};

function sign(text: string, sub: string, color: string) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = color; ctx.fillRect(0, 0, 1024, 256);
  ctx.fillStyle = '#f6f6f0'; ctx.textAlign = 'center';
  ctx.font = 'bold 96px "PingFang SC", sans-serif'; ctx.fillText(text, 512, 116, 980);
  ctx.font = '44px "PingFang SC", sans-serif'; ctx.fillText(sub, 512, 206, 980);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  const m = new T.MeshBasicMaterial({ map: t, side: T.DoubleSide }); m.name = `DemoSign_${sub}`;
  return m;
}

function pavementTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#b9bcb7'; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1100; i++) {
    const x = (i * 43) % 256, y = (i * 89) % 256;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,.05)' : 'rgba(60,70,69,.035)';
    ctx.fillRect(x, y, i % 5 + 1, i % 4 + 1);
  }
  ctx.strokeStyle = '#999f9c'; ctx.lineWidth = 1;
  for (let x = 0; x < 256; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke(); }
  for (let y = 0; y < 256; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke(); }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(5, 7); t.colorSpace = T.SRGBColorSpace; return t;
}

function createSet() {
  const root = new T.Group(); root.name = 'DecisionDemo_Set';
  root.userData = { status: 'teaching reconstruction', geometry: 'illustrative parking interface; not surveyed', sources: 'station-sim-3d docs/10, 15, 17' };
  const station = createStationArchitecture();
  for (const child of [...station.children]) if (!['roof', 'facade'].includes(child.name)) station.remove(child);
  station.name = 'StationExterior_Reference'; root.add(station);
  const k = new MeshKit('ParkingAndRoad_Illustrative');
  const concrete = surface('Demo_Concrete', '#bfc2bc');
  const road = surface('Demo_Asphalt', '#424c4c');
  const dark = surface('Demo_Stone', '#687675');
  const ivory = surface('Demo_Ivory', '#e3e4db');
  const metal = surface('Demo_BrushedMetal', '#829695', .45, .6);
  const canopy = surface('Demo_Canopy', '#a9b7b5', .48, .25);
  const amber = surface('Demo_SafetyYellow', '#d7ad4c');
  const rust = surface('Demo_Alert', '#ad5148');
  const plant = surface('Demo_Plant', '#637e62');
  const tile = new T.MeshStandardMaterial({ map: pavementTexture(), color: '#ffffff', roughness: .87 }); tile.name = 'Demo_PavingTexture';
  k.box(concrete, 0, -.38, 302, 212, .7, 185);
  k.box(tile, -8, .01, 253, 22, .06, 82);
  k.box(road, 61, .05, 302, 80, .12, 184);
  k.box(road, -57, .055, 301, 77, .12, 112);
  k.box(road, 6, .06, 281, 58, .12, 12);
  k.box(road, 6, .06, 332, 58, .12, 12);
  k.box(dark, -19, .18, 296, 1.1, .36, 102);
  k.box(dark, 20, .18, 304, 1.1, .36, 168);
  k.box(ivory, 101, .25, 302, 1.4, .5, 180);
  for (const x of [43, 80]) for (let z = 222; z < 391; z += 12) k.box(ivory, x, .13, z, .16, .02, 5);
  for (let z = 250; z < 352; z += 8) {
    k.box(ivory, -81, .13, z, .13, .02, 4);
    k.box(amber, -44, .13, z, 3.6, .035, .2);
  }
  // Open cutaway garage: the visible arrangement is a teaching sample, not a named facility.
  k.box(concrete, -96, 2.9, 296, 1.2, 5.8, 112);
  k.box(concrete, -57, 2.9, 246, 78, 5.8, 1.2);
  k.box(concrete, -57, 5.8, 265, 78, .5, 38);
  for (const x of [-87, -52, -25]) for (const z of [254, 290, 328]) {
    k.box(concrete, x, 2.9, z, 1.3, 5.8, 1.3);
    k.box(amber, x, 1.22, z, 1.34, .18, 1.34);
  }
  for (const z of [252, 267, 282]) k.box(canopy, -57, 5.43, z, 78, .08, .22);
  for (const x of [-86, -27]) for (const z of [260, 281, 303, 325]) {
    k.box(ivory, x, 5.42, z, 3.4, .07, .6);
    k.box(metal, x, 5.35, z, 3.45, .04, .05);
  }
  for (let z = 254; z <= 344; z += 12) {
    k.box(ivory, -29, .15, z, 16, .025, .13);
    k.box(amber, -22, .15, z, .18, .025, 6.5);
  }
  for (const x of [-9, -3, 3, 9]) for (const z of [229, 238, 247]) {
    k.box(ivory, x, .14, z, 1.3, .025, 5.6);
  }
  for (const z of [256, 273, 289, 305, 321, 337, 353]) {
    k.pole(metal, 26, 2.8, z, .07, 5.6);
    k.box(ivory, 26, 5.42, z, .75, .12, 1.6);
    k.box(metal, 26, 5.6, z, 3.4, .12, .08);
  }
  for (const z of [248, 268, 288, 308, 328, 348]) {
    k.box(concrete, 15, .5, z, 5.5, 1, 1.3);
    k.box(plant, 15, 1.15, z, 4.9, .32, .95);
  }
  for (const z of [258, 318, 371]) {
    k.pole(metal, 91, 4.4, z, .16, 8.8);
    k.beam(metal, [91, 8.4, z], [82, 8.4, z], .15);
    k.box(ivory, 82, 8.35, z, 2.2, .15, .58);
  }
  // Painted demarcation communicates responsibilities, not a physical wall or mapped jurisdiction line.
  for (let z = 247; z < 360; z += 8) k.box(rust, 20, .135, z, .19, .025, 4.3);
  k.box(dark, -70, .2, 349, 13, .35, 1.1);
  k.pole(metal, -64, 1.1, 349, .16, 2.2);
  k.box(amber, -60, 2.1, 349, 7, .12, .18);
  k.add(new T.PlaneGeometry(15, 3.75), sign('停车接驳', '空间示意', '#335255'), [-56, 5.35, 244.7]);
  k.add(new T.PlaneGeometry(17, 4.25), sign('道路协同', '权限另属', '#804f45'), [58, 7.8, 215]);
  const set = k.finish(); root.add(set);
  return root;
}

const colors = ['#f1f3ef', '#bfc8c7', '#3c656a', '#d9d2c4', '#ad6652', '#536563'];
function Traffic({state}: {state: DemoState}) {
  const parts = useMemo(createCarParts, []);
  const refs = useRef<(T.InstancedMesh | null)[]>([]);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current += Math.min(dt, .06);
    const positions: [number, number, number, number][] = [];
    const count = (n:number) => Math.min(16,Math.ceil(n * .68));
    for (let i = 0; i < count(state.outside); i++) positions.push([43, .14, 378 - i * 7.5 + Math.sin(t.current + i) * .08, Math.PI]);
    for (let i = 0; i < count(state.pickup); i++) positions.push([-78 + (i % 2) * 14, .14, 337 - Math.floor(i / 2) * 8, Math.PI]);
    for (let i = 0; i < count(state.exit); i++) positions.push([-32, .14, 342 - i * 6, 0]);
    for (let i = 0; i < count(state.downstream); i++) positions.push([76, .14, 267 + i * 7.5 + Math.sin(t.current + i) * .08, 0]);
    for (let i = 0; i < 3; i++) positions.push([89, .14, 218 + (t.current * 8 + i * 57) % 168, 0]);
    const d = new T.Object3D();
    for (let i = 0; i < 67; i++) {
      const [x, y, z, yaw] = positions[i] ?? [0, -100, 0, 0];
      d.position.set(x, y, z); d.rotation.set(0, yaw, 0); d.updateMatrix();
      for (let p = 0; p < refs.current.length; p++) {
        const m = refs.current[p]; if (!m) continue;
        m.setMatrixAt(i, d.matrix);
        if (parts[p].paint) m.setColorAt(i, new T.Color(colors[i % colors.length]));
      }
    }
    for (const m of refs.current) if (m) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  });
  return <group name="DecisionDemo_Traffic">{parts.map((p, i) => <instancedMesh key={i} ref={m => { refs.current[i] = m; }} args={[p.geometry, p.material, 67]} frustumCulled={false} castShadow />)}</group>;
}

function CameraRig({focus,revision}:{focus:Focus;revision:number}) {
  const {camera, size} = useThree();
  const controls = useRef<any>(null);
  const target = useRef(new T.Vector3(0, 12, 292));
  const manual = useRef(false);
  useEffect(() => { manual.current = false; }, [focus,revision]);
  useFrame((_,dt) => {
    if (manual.current) return;
    const mobile = size.width < 650;
    const poses: Record<Focus,[T.Vector3Tuple,T.Vector3Tuple]> = {
      all: [mobile ? [205, 115, 490] : [150, 95, 455], [0, 12, 285]],
      garage: [mobile ? [-95, 75, 468] : [-80, 62, 416], [-54, 2, 299]],
      road: [mobile ? [212, 85, 485] : [162, 58, 414], [60, 1, 305]],
    };
    const [p,q] = poses[focus];
    camera.position.lerp(new T.Vector3(...p), 1-Math.exp(-dt*2.5));
    target.current.lerp(new T.Vector3(...q), 1-Math.exp(-dt*2.5));
    if (controls.current) { controls.current.target.copy(target.current); controls.current.update(); }
  });
  return <OrbitControls ref={controls} onStart={() => { manual.current = true; }} enableDamping minDistance={35} maxDistance={580} maxPolarAngle={Math.PI/2-.03} />;
}

export default function FinaleScene({state,focus,revision}:{state:DemoState;focus:Focus;revision:number}) {
  const model = useMemo(createSet, []);
  useEffect(() => () => { model.traverse(o => { if (o instanceof T.Mesh) { o.geometry.dispose(); for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose(); } }); }, [model]);
  return <Canvas camera={{position:[150,95,455],fov:47,near:.3,far:1500}} dpr={[1,Math.min(1.5,window.devicePixelRatio)]} shadows={window.innerWidth>760} gl={{antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'}} onCreated={({gl})=>{gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=1;}}>
    <color attach="background" args={['#c9d6d7']}/>
    <hemisphereLight args={['#e8f0f2','#78817a',2]}/>
    <ambientLight intensity={.8}/>
    <directionalLight position={[90,150,260]} intensity={2.1} castShadow shadow-mapSize={[1024,1024]} shadow-camera-left={-160} shadow-camera-right={160} shadow-camera-top={220} shadow-camera-bottom={-140} shadow-camera-near={10} shadow-camera-far={500}/>
    <primitive object={model}/><Traffic state={state}/><CameraRig focus={focus} revision={revision}/>
  </Canvas>;
}
