import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Canvas, useFrame, useThree, type ThreeEvent} from '@react-three/fiber';
import {Html, Line, OrbitControls} from '@react-three/drei';
import {RotateCcw} from 'lucide-react';
import * as T from 'three';
import type {OrbitControls as OrbitControlsImpl} from 'three-stdlib';
import HubLighting, {type EnvironmentStatus} from '../finale/HubLighting';
import {HubRenderFinish} from '../finale/HubScene';
import type {HubRenderView} from '../finale/hubTypes';
import {createHubModel, LEVEL, type HubModel} from '../finale/hubModel';
import {parkingSpaces} from '../finale/transportData';
import {createCarParts} from '../game/world';
import {MeshKit, disposeModel} from '../architecture/meshKit';
import {formatTime, TEAM_LABELS, type ExperienceSceneProps, type FocusId} from './types';
import {
  DRAW_LIMIT, ENTRY_ROUTE, EXIT_RAMP, GEOMETRY_NOTICE,
  P2, PERSON_STRIDE, QUEUE_FOCUS, QUEUE_IDS, SCENE_NODES, approachingPose, focusCamera, isInTeachingArea, passengerPose, projectVehicles, teamPose,
  type ScenePose, type VehicleProjection,
} from './sceneGeometry';

const PALETTE = ['#e7e9e4', '#69776f', '#ad584d', '#303a3c', '#a1a9a4', '#cdc4a5'];
const SIGNAL = '#a97925';
const LIGHTING_VIEW: Record<FocusId, HubRenderView> = {hub: 'overview', arrival: 'arrival', entry: 'transport', pickup: 'parking', exit: 'parking', road: 'transport'};
const qaEnabled = () => new URLSearchParams(window.location.search).get('qa') === '1';
type Select = (focus: FocusId) => void;
type Runtime = {
  vehicles: VehicleProjection;
  teampositions: {id: string; status: string; task: string | null; position: number[]; progress: number; support: string}[];
  passengers: {shown: number; reported: number | null; observedAt: number | null; stride?: number; approaching?: number; approachPositions?: number[][]};
  hdr: 'fallback' | 'loaded' | 'failed';
  layers: Record<string, unknown>;
  resetCamera?: () => void;
};

function LightRig({focus, runtime}: {focus: FocusId; runtime: Runtime}) {
  const onEnvironment = useCallback((status: EnvironmentStatus) => {runtime.hdr = status;}, [runtime]);
  return <HubLighting view={LIGHTING_VIEW[focus]} parkingId="P2" metroId="3" onEnvironment={onEnvironment}/>;
}

type ExperienceHub = HubModel & {connectionLOD: {mesh: T.Mesh; full: T.BufferGeometry; local: T.BufferGeometry}[]};
function releaseHiddenGpuBuffers(root: T.Object3D) {
  const visibleGeometry = new Set<T.BufferGeometry>(), hiddenGeometry = new Set<T.BufferGeometry>();
  const visibleTextures = new Set<T.Texture>(), hiddenTextures = new Set<T.Texture>();
  root.traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    let visible = true;
    for (let parent: T.Object3D | null = object; parent; parent = parent.parent) if (!parent.visible) {visible = false; break;}
    (visible ? visibleGeometry : hiddenGeometry).add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      for (const value of Object.values(material)) if (value instanceof T.Texture) (visible ? visibleTextures : hiddenTextures).add(value);
    }
  });
  // Evict only unused GPU caches. Source geometry and images stay in memory for
  // the next whole-station view; shared visible resources are never disposed.
  for (const geometry of hiddenGeometry) if (!visibleGeometry.has(geometry)) geometry.dispose();
  for (const texture of hiddenTextures) if (!visibleTextures.has(texture)) texture.dispose();
}
function prepareModel(): ExperienceHub {
  const model = createHubModel();
  const connectionLOD: ExperienceHub['connectionLOD'] = [];
  const stairGroup = model.root.getObjectByName('VerticalConnections');
  stairGroup?.traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    const full = object.geometry, vertices = full.getAttribute('position'), indices: number[] = [];
    const count = full.index?.count ?? vertices.count;
    // Retain the source underground stairs and landings; upper-storey escalators
    // do not belong in the P2 cutaway and otherwise cost 120k hidden triangles.
    for (let i = 0; i < count; i += 3) {
      const ids = [0, 1, 2].map(j => full.index ? full.index.getX(i + j) : i + j);
      if (ids.every(id => Math.abs(vertices.getX(id)) < 21 && vertices.getY(id) < 1.7)) indices.push(...ids);
    }
    const local = full.clone(); local.setIndex(indices);
    connectionLOD.push({mesh: object, full, local});
  });
  model.root.traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    object.castShadow = object.name === 'Parking_P2_Concrete' || materials.some(material => material.name === 'RoofMetal');
  });
  const bounds = P2.bounds!;
  const cut = [
    new T.Plane(new T.Vector3(1, 0, 0), -(bounds.x + bounds.width / 2 + 3)),
    new T.Plane(new T.Vector3(-1, 0, 0), bounds.x - bounds.width / 2 - 3),
    new T.Plane(new T.Vector3(0, 0, 1), -(bounds.z + bounds.depth / 2 + 3)),
    new T.Plane(new T.Vector3(0, 0, -1), bounds.z - bounds.depth / 2 - 3),
    new T.Plane(new T.Vector3(0, -1, 0), -1),
  ];
  // Cut a local aperture through the source ground, without moving or replacing P2.
  const copies = new Map<T.Material, T.Material>();
  model.layers.site.traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    const clone = (material: T.Material) => {
      let copy = copies.get(material);
      if (!copy) {
        copy = material.clone(); copy.onBeforeCompile = material.onBeforeCompile;
        copy.customProgramCacheKey = material.customProgramCacheKey;
        copy.clippingPlanes = cut; copy.clipIntersection = true; copy.clipShadows = true;
        copies.set(material, copy);
      }
      return copy;
    };
    object.material = Array.isArray(object.material) ? object.material.map(clone) : clone(object.material);
  });
  model.materials.push(...copies.values());
  model.root.userData.experience = {notice: GEOMETRY_NOTICE, facility: 'P2', floorY: LEVEL.parking, groundAperture: bounds};
  return {...model, connectionLOD};
}

function Station({focus, runtime, select, onReady}: {focus: FocusId; runtime: Runtime; select: Select; onReady: () => void}) {
  const model = useMemo(prepareModel, []);
  const ready = useRef(onReady); ready.current = onReady;
  const announced = useRef(false);
  useEffect(() => () => {
    disposeModel(model.root);
    model.connectionLOD.forEach(({full, local}) => {full.dispose(); local.dispose();});
  }, [model]);
  useEffect(() => {
    const overview = focus === 'hub';
    model.connectionLOD.forEach(lod => {
      lod.mesh.geometry = overview ? lod.full : lod.local;
      (overview ? lod.local : lod.full).dispose();
    });
    for (const [id, group] of Object.entries(model.layers)) {
      group.position.y = 0;
      group.visible = overview ? !['metro', 'context'].includes(id) : ['arrival', 'parking', 'site', 'access', 'connections'].includes(id);
    }
    model.root.traverse(object => {
      if (!(object instanceof T.Group)) return;
      if (object.name === 'Parking_P1' || object.name === 'P8_OverheadCover') object.visible = false;
      if (/^Parking_P[1-8]$/.test(object.name)) object.visible = object.name === 'Parking_P2' || overview;
      if (/^Walkway_P[1-8]$/.test(object.name)) object.visible = overview || object.name === 'Walkway_P2';
      if (/^Entrances_P[1-8]$/.test(object.name)) object.visible = overview || object.name === 'Entrances_P2';
      if (object.name === 'Parking_P1') object.visible = false;
    });
    releaseHiddenGpuBuffers(model.root);
    runtime.layers = {
      visible: Object.entries(model.layers).filter(([, g]) => g.visible).map(([id]) => id),
      levels: LEVEL, p2Floor: LEVEL.parking, p2Bounds: P2.bounds, verticalDisplacement: 0,
      p1Visible: false, roofVisible: model.layers.roof.visible,
      aperture: 'local covering ground removed; source garage floor and ramp retained',
      geometryStatus: 'unverified_geometry',
      sourceModel: model.root.userData,
      lighting: 'shared HubLighting / ACES / HDR / HubRenderFinish; mobile game omits AO only',
    };
  }, [focus, model, runtime]);
  useFrame(() => {
    if (!announced.current) {announced.current = true; ready.current();}
  });
  const click = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    for (let object: T.Object3D | null = event.object; object; object = object.parent) {
      if (object.name === 'Parking_P2') {select('pickup'); return;}
      if (object.name === 'Entrances_P2') {select(event.point.z > 90 ? 'entry' : 'exit'); return;}
      if (object.name === 'Walkway_P2' || object.name === 'ArrivalConcourse') {select('arrival'); return;}
    }
  };
  return <primitive object={model.root} onClick={click} dispose={null}/>;
}

function TeachingSurfaces({focus}: {focus: FocusId}) {
  const kit = useMemo(() => {
    const k = new MeshKit('S01_TeachingSurfaceMarkings');
    const foot = new T.MeshStandardMaterial({color: '#d4dacd', roughness: .94, polygonOffset: true, polygonOffsetFactor: -1});
    const marking = new T.MeshStandardMaterial({color: '#dec785', roughness: .88});
    const steel = new T.MeshStandardMaterial({color: '#687774', metalness: .6, roughness: .43});
    // Thin markings sit on the existing floor, not a new raised garage deck.
    k.box(foot, 417, -6.18, 66, 114, .018, 1.65);
    k.box(foot, 474, -6.18, 70, 1.65, .018, 8);
    for (let x = 362; x < 473; x += 4) k.box(marking, x, -6.16, 65.02, 2, .018, .11);
    for (const z of [64, 76]) {
      k.pole(steel, 476, -5.73, z, .065, .9);
      k.box(marking, 476, -5.4, z, .14, .1, .14);
    }
    const result = k.finish(); result.userData = {teaching: true, support: 'original P2 floor, y=-6.2'};
    return result;
  }, []);
  useEffect(() => () => disposeModel(kit), [kit]);
  const overview = focus === 'hub';
  const b = P2.bounds!;
  const outline: T.Vector3Tuple[] = [[b.x-b.width/2,-6.17,b.z-b.depth/2],[b.x+b.width/2,-6.17,b.z-b.depth/2],[b.x+b.width/2,-6.17,b.z+b.depth/2],[b.x-b.width/2,-6.17,b.z+b.depth/2],[b.x-b.width/2,-6.17,b.z-b.depth/2]];
  return <group name="S01_TeachingBindings">
    <primitive object={kit} dispose={null}/>
    <Line points={outline} color={SIGNAL} lineWidth={overview ? 1.5 : 1} dashed dashSize={4} gapSize={3}/>
    {(overview || focus === 'entry') && <Line points={ENTRY_ROUTE.points} color="#bb933d" lineWidth={2} dashed dashSize={3} gapSize={3}/>}
    {(overview || focus === 'exit' || focus === 'road') && <Line points={EXIT_RAMP.points} color="#bb933d" lineWidth={2} dashed dashSize={3} gapSize={3}/>}
    {focus === 'arrival' && <Line points={P2.walkway!.map(p => [p[0], p[1] + .06, p[2]] as T.Vector3Tuple)} color="#527b65" lineWidth={2} dashed dashSize={4} gapSize={3}/>}
  </group>;
}

function contactPart(width: number, depth: number) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 5, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(15,23,20,.4)'); gradient.addColorStop(.6, 'rgba(15,23,20,.18)'); gradient.addColorStop(1, 'rgba(15,23,20,0)');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64);
  const map = new T.CanvasTexture(canvas);
  const material = new T.MeshBasicMaterial({map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1});
  const geometry = new T.PlaneGeometry(width, depth); geometry.rotateX(-Math.PI / 2); geometry.translate(0, .018, 0);
  return {geometry, material};
}

function blendPose(previous: ScenePose | undefined, target: ScenePose, mix: number): ScenePose {
  if (!previous || mix === 1) return {...target, position: target.position.clone()};
  const angle = Math.atan2(Math.sin(target.yaw - previous.yaw), Math.cos(target.yaw - previous.yaw));
  return {...target, position: previous.position.clone().lerp(target.position, mix), yaw: previous.yaw + angle * mix, pitch: T.MathUtils.lerp(previous.pitch, target.pitch, mix)};
}

function Vehicles({view, paused, reducedMotion, runtime, select}: ExperienceSceneProps & {runtime: Runtime; select: Select}) {
  const parts = useMemo(() => [...createCarParts(), {...contactPart(3.4, 5.8), paint: false}], []);
  const staleParts = useMemo(() => parts.map(part => ({...part, material: part.material.clone()})), [parts]);
  const refs = useRef<(T.InstancedMesh | null)[]>([]), staleRefs = useRef<(T.InstancedMesh | null)[]>([]);
  const parked = useMemo(() => parkingSpaces(P2).filter((s, i) => i % 8 === 0 && !isInTeachingArea(s.x, s.z, 8)), []);
  const dummy = useMemo(() => new T.Object3D(), []);
  const colors = useMemo(() => PALETTE.map(c => new T.Color(c)), []);
  const lastView = useRef(view), lastProjection = useRef<VehicleProjection | null>(null);
  const rendered = useRef(new Map<number, ScenePose>());
  const hitIds = useRef<{live: FocusId[]; stale: FocusId[]}>({live: [], stale: []});
  useEffect(() => {
    return () => {
      parts.forEach(p => {p.geometry.dispose(); if ('map' in p.material && p.material.map) p.material.map.dispose(); p.material.dispose();});
      staleParts.forEach(p => p.material.dispose());
    };
  }, [parts, staleParts]);
  useFrame((_, dt) => {
    const reset = view.time < lastView.current.time || view.seed !== lastView.current.seed;
    const changed = view !== lastView.current;
    if (changed || !lastProjection.current) {
      lastProjection.current = projectVehicles(view); lastView.current = view;
    }
    const projection = lastProjection.current!; runtime.vehicles = projection;
    const live = projection.draws.filter(d => !d.snapshot), stale = projection.draws.filter(d => d.snapshot);
    const mix = reducedMotion || reset || paused && changed ? 1 : paused ? 0 : 1 - Math.exp(-dt * 12);
    const smooth = live.map(d => {
      const pose = blendPose(rendered.current.get(d.vehicle.id), d.pose, mix);
      rendered.current.set(d.vehicle.id, pose); return pose;
    });
    const ids = new Set(live.map(d => d.vehicle.id));
    for (const id of rendered.current.keys()) if (!ids.has(id)) rendered.current.delete(id);
    hitIds.current = {live: live.map(d => QUEUE_FOCUS[d.vehicle.node]), stale: stale.map(d => QUEUE_FOCUS[d.vehicle.node])};
    const update = (meshes: (T.InstancedMesh | null)[], poses: ScenePose[], ids: number[], faded: boolean) => {
      poses.forEach((pose, index) => {
        dummy.position.copy(pose.position); dummy.rotation.set(pose.pitch, pose.yaw, 0, 'YXZ'); dummy.scale.setScalar(1); dummy.updateMatrix();
        meshes.forEach((mesh, piece) => {
          if (!mesh) return;
          mesh.setMatrixAt(index, dummy.matrix);
          if (parts[piece].paint) mesh.setColorAt(index, faded ? new T.Color('#8d9895') : colors[Math.abs(ids[index]) % colors.length]);
        });
      });
      meshes.forEach(mesh => {if (mesh) {mesh.count = poses.length; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;}});
    };
    const fixed = parked.map(s => ({position: new T.Vector3(s.x, LEVEL.parking - .02, s.z), tangent: new T.Vector3(1, 0, 0), yaw: s.yaw, pitch: 0}));
    update(refs.current, [...smooth, ...fixed], [...live.map(d => d.vehicle.id), ...parked.map((_, i) => i)], false);
    update(staleRefs.current, stale.map(d => d.pose), stale.map(d => d.vehicle.id), true);
  });
  const capacity = Object.values(DRAW_LIMIT).reduce((a, b) => a + b, 0) + parked.length;
  const click = (event: ThreeEvent<MouseEvent>, snapshot: boolean) => {
    if (event.instanceId === undefined) return;
    event.stopPropagation(); select((snapshot ? hitIds.current.stale : hitIds.current.live)[event.instanceId] ?? 'pickup');
  };
  return <group name="S01_RoleVehicles" userData={{staticParkedCars: parked.length, trafficSource: 'RoleView.vehicles only'}}>
    {parts.map((part, i) => <instancedMesh key={`live-${i}`} ref={m => {refs.current[i] = m;}} args={[part.geometry, part.material, capacity]}
      frustumCulled={false} castShadow={i < parts.length - 1} receiveShadow onClick={e => click(e, false)} dispose={null}/>)}
    {staleParts.map((part, i) => <instancedMesh key={`snapshot-${i}`} ref={m => {staleRefs.current[i] = m;}} args={[part.geometry, part.material, capacity]}
      frustumCulled={false} onClick={e => click(e, true)} dispose={null}/>)}
  </group>;
}

type PersonPart = {geometry: T.BufferGeometry; material: T.MeshStandardMaterial | T.MeshBasicMaterial; offset: T.Vector3Tuple; limb?: number; uniformOnly?: boolean; luggage?: boolean; color?: boolean};
function People({view, paused, reducedMotion, runtime, select}: ExperienceSceneProps & {runtime: Runtime; select: Select}) {
  const parts = useMemo<PersonPart[]>(() => {
    const cloth = new T.MeshStandardMaterial({color: '#ffffff', roughness: .96});
    const dark = new T.MeshStandardMaterial({color: '#343e3e', roughness: .9});
    const skin = new T.MeshStandardMaterial({color: '#bf967a', roughness: .87});
    const tape = new T.MeshStandardMaterial({color: '#dedbc3', roughness: .62, metalness: .08});
    const cap = new T.MeshStandardMaterial({color: '#415955', roughness: .92});
    return [
      {geometry: new T.CapsuleGeometry(.2, .38, 3, 8), material: cloth, offset: [0, 1.11, 0], color: true},
      {geometry: new T.SphereGeometry(.145, 10, 8), material: skin, offset: [0, 1.66, 0]},
      ...[-1, 1].map(side => ({geometry: new T.CapsuleGeometry(.072, .55, 3, 6), material: dark, offset: [side * .12, .43, 0] as T.Vector3Tuple, limb: side})),
      ...[-1, 1].map(side => ({geometry: new T.CapsuleGeometry(.062, .42, 3, 6), material: cloth, offset: [side * .28, 1.1, 0] as T.Vector3Tuple, limb: -side * 2, color: true})),
      ...[-1, 1].map(side => ({geometry: new T.BoxGeometry(.18, .14, .29), material: dark, offset: [side * .12, .035, .06] as T.Vector3Tuple, limb: side * 3})),
      {geometry: new T.CylinderGeometry(.155, .17, .095, 10), material: cap, offset: [0, 1.79, 0], uniformOnly: true},
      {geometry: new T.BoxGeometry(.26, .035, .25), material: cap, offset: [0, 1.755, .1], uniformOnly: true},
      {geometry: new T.BoxGeometry(.4, .06, .32), material: tape, offset: [0, 1.05, 0], uniformOnly: true},
      {geometry: new T.BoxGeometry(.06, .24, .025), material: tape, offset: [.1, 1.22, .207], uniformOnly: true},
      {geometry: new T.BoxGeometry(.3, .44, .22), material: dark, offset: [.42, .24, -.1], luggage: true},
      {...contactPart(.8, .8), offset: [0, 0, 0]},
    ];
  }, []);
  const refs = useRef<(T.InstancedMesh | null)[]>([]), dummy = useMemo(() => new T.Object3D(), []);
  const stored = useRef<{view: typeof view; poses: ScenePose[]; keys: string[]; phase: number; waiting: number; approaching: number} | null>(null);
  const rendered = useRef(new Map<string, ScenePose>()), visualTime = useRef(view.time);
  const color = useMemo(() => new T.Color(), []);
  useEffect(() => () => {
    new Set(parts.map(p => p.geometry)).forEach(g => g.dispose());
    new Set(parts.map(p => p.material)).forEach(m => {m.map?.dispose(); m.dispose();});
  }, [parts]);
  useFrame((_, dt) => {
    const reset = stored.current && (view.time < stored.current.view.time || view.seed !== stored.current.view.seed);
    const changed = !stored.current || view !== stored.current.view;
    if (changed) {
      const waiting = view.passengerWaiting === null ? 0 : Math.min(54, Math.ceil(Math.max(0, view.passengerWaiting) / PERSON_STRIDE));
      const approaching = view.approaching.filter(p => p.id % PERSON_STRIDE === 0).slice(0, 12);
      stored.current = {view, poses: [...view.teams.map(teamPose), ...Array.from({length: waiting}, (_, i) => passengerPose(i)),
        ...approaching.map(p => approachingPose(p, view.passengerObservedAt ?? 0))],
        keys: [...view.teams.map(t => t.id), ...Array.from({length: waiting}, (_, i) => `waiting-${i}`), ...approaching.map(p => `walking-${p.id}`)],
        phase: view.time, waiting, approaching: approaching.length};
    }
    const state = stored.current!, teamCount = state.view.teams.length;
    const mix = reducedMotion || reset || paused && changed ? 1 : paused ? 0 : 1 - Math.exp(-dt * 12);
    visualTime.current = T.MathUtils.lerp(visualTime.current, state.phase, mix);
    const poses = state.poses.map((target, i) => {
      const pose = blendPose(rendered.current.get(state.keys[i]), target, mix);
      rendered.current.set(state.keys[i], pose); return pose;
    });
    const keys = new Set(state.keys);
    for (const key of rendered.current.keys()) if (!keys.has(key)) rendered.current.delete(key);
    runtime.teampositions = state.view.teams.map((team, i) => ({id: team.id, status: team.status, task: team.task, position: poses[i].position.toArray(), progress: team.progress, support: 'retained arrival floor, escalator, Walkway_P2, P2 floor or road edge'}));
    runtime.passengers = {shown: state.waiting, reported: state.view.passengerWaiting, observedAt: state.view.passengerObservedAt,
      stride: PERSON_STRIDE, approaching: state.approaching, approachPositions: poses.slice(teamCount + state.waiting).map(p => p.position.toArray())};
    poses.forEach((pose, index) => {
      const uniform = index < teamCount, team = state.view.teams[index];
      const walking = uniform ? team.status === 'travelling' || team.status === 'returning' : index >= teamCount + state.waiting;
      const guiding = uniform && team.status === 'guiding';
      const phase = reducedMotion ? 0 : visualTime.current * 4.5 + index * 1.7;
      parts.forEach((part, piece) => {
        const limb = part.limb ?? 0, swing = walking ? Math.sin(phase) * .3 * Math.sign(limb) : 0;
        const shoe = Math.abs(limb) === 3, arm = Math.abs(limb) === 2;
        const offset = new T.Vector3(...part.offset);
        if (shoe) {offset.z += swing * .5; offset.y += walking ? Math.max(0, Math.sin(phase + (limb < 0 ? Math.PI : 0))) * .07 : 0;}
        if (Math.abs(limb) === 1) {offset.z += swing * .25; offset.y += .36 * (1 - Math.cos(swing));}
        if (guiding && arm) offset.z += .16;
        offset.applyAxisAngle(T.Object3D.DEFAULT_UP, pose.yaw);
        dummy.position.copy(pose.position).add(offset); dummy.rotation.set(arm ? -swing : shoe ? 0 : swing, pose.yaw, 0, 'YXZ');
        const visible = (!part.uniformOnly || uniform) && (!part.luggage || !uniform);
        dummy.scale.setScalar(visible ? 1 : 0); dummy.updateMatrix();
        const mesh = refs.current[piece];
        if (mesh) {
          mesh.setMatrixAt(index, dummy.matrix);
          if (part.color) mesh.setColorAt(index, color.set(uniform ? (team.task === 'guide' ? '#53745f' : '#4d6267') : ['#b7b6a9', '#986951', '#60716e', '#924e45'][index % 4]));
        }
      });
    });
    refs.current.forEach(mesh => {if (mesh) {mesh.count = state.poses.length; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;}});
  });
  return <group name="S01_ServiceTeamsAndReportedPassengers">
    {parts.map((part, i) => <instancedMesh key={i} ref={m => {refs.current[i] = m;}} args={[part.geometry, part.material, 72]} frustumCulled={false}
      castShadow={i < parts.length - 1} dispose={null} onClick={event => {
        event.stopPropagation(); const team = event.instanceId === undefined ? undefined : stored.current?.view.teams[event.instanceId];
        select(team?.target ?? 'pickup');
      }}/>) }
  </group>;
}

const labelStyle = {border: '1px solid #9baba3', borderRadius: 3, background: 'rgba(249,251,247,.97)', color: '#293c35', padding: '6px 9px', cursor: 'pointer', font: '600 13px/1.45 "PingFang SC",sans-serif', letterSpacing: 0, textAlign: 'left' as const, width: 'max-content', minWidth: 125, maxWidth: 186};
function SceneLabels({view, focus, select}: ExperienceSceneProps & {select: Select}) {
  const {size} = useThree();
  const mobile = size.width < 700;
  const visible: FocusId[] = focus === 'hub' ? ['arrival', 'pickup'] : focus === 'exit' || focus === 'road' ? ['exit', 'road'] : [focus];
  const filtered: FocusId[] = mobile ? [focus === 'hub' ? 'pickup' : focus] : visible;
  return <group name="S01_ObservationLabels">
    {filtered.map(id => {
      const node = SCENE_NODES[id], observation = node.queue ? view.queues[node.queue] : null;
      const projected = node.queue ? projectVehicles(view).nodeCounts[node.queue] : null;
      const at = observation?.observedAt;
      const unknown = observation?.count === null;
      const detail = observation ? unknown ? '道路情况尚未核实' : `${observation.count}辆 · ${at === null ? '时间待核' : formatTime(at!)} ${observation.stale ? '旧报告' : projected?.snapshot ? '快照' : '观察'}` : '1F → 地下步行连接';
      const sample = projected && !unknown ? `车辆抽样 1:${projected.stride}${id === 'pickup' ? ` · 人群 1:${PERSON_STRIDE}` : ''}` : null;
      const p: T.Vector3Tuple = id === 'pickup' ? (focus === 'hub' ? [480, 10, 74] : [480, -2.2, 66]) : [node.position[0], node.position[1] + (focus === 'hub' ? 12 : 4), node.position[2]];
      return <Html key={id} position={p} center zIndexRange={[4, 0]} style={{pointerEvents: 'auto'}}>
        <button type="button" data-focus={id} style={{...labelStyle, borderColor: focus === id ? SIGNAL : '#9baba3'}} onClick={() => select(id)} aria-label={`定位${node.label}，${detail}`} title={sample ? `${detail}；${sample}；图形不是全部车辆或旅客` : detail}>
          <b>{id === 'pickup' && focus === 'hub' ? 'P2 · 地下 -6.2m' : node.label}</b>
          <span style={{display: 'block', fontSize: 11, fontWeight: 500}}>{id === 'road' ? '道路方独立安排 · 平台请求协作' : id === 'pickup' ? '交控万物场内服务 · 旅客与司机接驳' : id === 'exit' ? '司机离场 · 场内与道路交接' : id === 'entry' ? '场内入口 · 接人车辆入库' : '旅客步行接驳'}</span>
          <span style={{display: 'block', fontSize: 12, fontWeight: 400, color: unknown ? '#58665e' : '#40584b'}}>{detail}</span>
          {sample && <span style={{display: 'block', fontSize: 11, fontWeight: 400, color: '#59665e'}}>{sample}</span>}
        </button>
      </Html>;
    })}
  </group>;
}

function TeamLabels({view, focus, runtime}: {view: ExperienceSceneProps['view']; focus: FocusId; runtime: Runtime}) {
  const groups = useRef<(T.Group | null)[]>([]);
  useFrame(() => groups.current.forEach((group, i) => {
    const p = runtime.teampositions[i]?.position;
    if (group && p) group.position.set(p[0], p[1] + 2.2, p[2]);
  }));
  if (focus === 'hub') return null;
  const active = view.teams.findIndex(team => team.status !== 'idle' && team.status !== 'guiding' && (team.target === focus || team.origin === focus));
  return <>{view.teams.map((team, i) => i === active && <group key={team.id} ref={g => {groups.current[i] = g;}}>
    <Html center zIndexRange={[3, 0]} style={{pointerEvents: 'none'}}>
      <div style={{font: '600 12px/1.4 "PingFang SC",sans-serif', color: '#31473c', background: 'rgba(248,250,245,.96)', borderLeft: '2px solid #587961', padding: '3px 5px', whiteSpace: 'nowrap'}}>{team.name} · {TEAM_LABELS[team.status]}</div>
    </Html>
  </group>)}</>;
}

function CameraRig({focus, reducedMotion, revision, runtime}: {focus: FocusId; reducedMotion: boolean; revision: number; runtime: Runtime}) {
  const {camera, size, gl} = useThree(), controls = useRef<OrbitControlsImpl>(null);
  const manual = useRef(false), snap = useRef(true), target = useMemo(() => new T.Vector3(), []);
  const [safe, setSafe] = useState({left: 0, top: 0, width: size.width, height: size.height});
  useEffect(() => {
    const root = gl.domElement.closest('.experience-app');
    if (!root) {setSafe({left: 0, top: 0, width: size.width, height: size.height}); return;}
    const frame = gl.domElement.getBoundingClientRect();
    const measure = () => {
      const rect = (selector: string) => root.querySelector(selector)?.getBoundingClientRect();
      const header = rect('.experience-header'), nav = rect('.experience-locations'), caption = rect('.experience-scene-caption');
      const side = rect('.experience-side'), operations = rect('.experience-operations'), bottom = rect('.experience-bottom');
      const mobile = size.width <= 760 || size.width <= 1000 && size.height <= 510;
      const landscapePanel = mobile && size.width > size.height && operations && operations.width < size.width - 24;
      const top = Math.max(header?.bottom ?? frame.top, nav?.bottom ?? frame.top, caption?.bottom ?? frame.top) - frame.top + 12;
      const right = landscapePanel ? operations.left - frame.left - 16 : !mobile && side && side.width ? side.left - frame.left - 16 : size.width - 12;
      const floor = landscapePanel ? frame.bottom : mobile ? operations?.top ?? frame.bottom : bottom?.top ?? frame.bottom;
      const next = {left: 12, top, width: Math.max(180, right - 12), height: Math.max(140, floor - frame.top - top - 12)};
      setSafe(old => Object.keys(next).every(key => old[key as keyof typeof old] === next[key as keyof typeof next]) ? old : next);
    };
    const observer = new ResizeObserver(measure);
    for (const element of root.querySelectorAll('.experience-header,.experience-locations,.experience-operations,.experience-side,.experience-bottom')) observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [gl, size.width, size.height]);
  const destination = useMemo(() => focusCamera(focus, safe.width / Math.max(1, safe.height)), [focus, safe.width, safe.height]);
  useEffect(() => {manual.current = false; snap.current = true;}, [destination, revision]);
  useEffect(() => {
    runtime.resetCamera = () => {manual.current = false; snap.current = true;};
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Home' && event.target === gl.domElement) {event.preventDefault(); runtime.resetCamera?.();}
    };
    gl.domElement.tabIndex = 0; gl.domElement.setAttribute('aria-label', '南京南站教学三维场景');
    gl.domElement.style.touchAction = 'none'; gl.domElement.addEventListener('keydown', key);
    return () => {gl.domElement.removeEventListener('keydown', key); runtime.resetCamera = undefined;};
  }, [gl, runtime]);
  useFrame((_, dt) => {
    if (!(camera instanceof T.PerspectiveCamera)) return;
    camera.fov = destination.fov; camera.near = destination.near; camera.far = destination.far;
    camera.setViewOffset(safe.width, safe.height, -safe.left, -safe.top, size.width, size.height);
    if (!manual.current) {
      const aim = new T.Vector3(...destination.target), position = new T.Vector3(...destination.position);
      if (snap.current || reducedMotion) {camera.position.copy(position); target.copy(aim); snap.current = false;}
      else {camera.position.lerp(position, 1 - Math.exp(-dt * 5)); target.lerp(aim, 1 - Math.exp(-dt * 5));}
      controls.current?.target.copy(target); controls.current?.update();
    }
    runtime.layers.cameraTarget = controls.current?.target.toArray() ?? destination.target;
    runtime.layers.safeViewport = safe;
    camera.updateProjectionMatrix();
  });
  return <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={.09} minDistance={8} maxDistance={9000}
    minPolarAngle={.05} maxPolarAngle={Math.PI * .49} enablePan onStart={() => {manual.current = true;}}/>;
}

function Diagnostics({view, focus, paused, runtime}: ExperienceSceneProps & {runtime: Runtime}) {
  const {gl, camera, scene, size} = useThree();
  const elapsed = useRef(0), frames = useRef(0), gpu = useRef('unavailable');
  useEffect(() => {
    if (!qaEnabled()) return;
    const ctx = gl.getContext(), extension = ctx.getExtension('WEBGL_debug_renderer_info');
    gpu.current = extension ? String(ctx.getParameter(extension.UNMASKED_RENDERER_WEBGL)) : String(ctx.getParameter(ctx.RENDERER));
    return () => {
      delete (window as unknown as Record<string, unknown>).__EXPERIENCE_RENDER__;
      delete (window as unknown as Record<string, unknown>).__THREE_GAME_DIAGNOSTICS__;
    };
  }, [gl]);
  useEffect(() => {
    if (!qaEnabled()) return;
    const meshes: {name: string; triangles: number; shadow: boolean}[] = [];
    scene.traverseVisible(object => {
      if (object instanceof T.Mesh) meshes.push({name: object.name, triangles: (object.geometry.index?.count ?? object.geometry.getAttribute('position').count) / 3 * (object instanceof T.InstancedMesh ? object.count : 1), shadow: object.castShadow});
    });
    runtime.layers.heavyMeshes = meshes.sort((a, b) => b.triangles - a.triangles).slice(0, 10);
  }, [scene, focus, runtime]);
  useFrame((_, dt) => {
    if (!qaEnabled()) return;
    elapsed.current += dt; frames.current++;
    if (elapsed.current < .5) return;
    (window as unknown as Record<string, unknown>).__EXPERIENCE_RENDER__ = {
      focus, time: view.time, paused,
      camera: {position: camera.position.toArray(), target: gl.domElement ? runtime.layers.cameraTarget : null, near: (camera as T.PerspectiveCamera).near, far: (camera as T.PerspectiveCamera).far},
      calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures,
      fps: Math.round(frames.current / elapsed.current), gpu: gpu.current, pixelRatio: gl.getPixelRatio(), viewport: {width: size.width, height: size.height},
      visibleVehicles: runtime.vehicles.draws.map(d => ({id: d.vehicle.id, node: d.vehicle.node, observedAt: d.vehicle.observedAt, sampledAt: d.at, snapshot: d.snapshot, transit: d.vehicle.transit, progress: d.progress, position: d.pose.position.toArray()})),
      nodeCounts: runtime.vehicles.nodeCounts, teampositions: runtime.teampositions, passengers: runtime.passengers, layers: runtime.layers, hdr: runtime.hdr,
      teaching: GEOMETRY_NOTICE,
    };
    (window as unknown as Record<string, unknown>).__THREE_GAME_DIAGNOSTICS__ = {
      renderer: {calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures},
      state: {time: view.time, focus, paused},
    };
    frames.current = 0; elapsed.current = 0;
  }, 0);
  return null;
}

export default function ExperienceScene(props: ExperienceSceneProps) {
  const [revision, setRevision] = useState(0);
  const runtime = useMemo<Runtime>(() => ({vehicles: projectVehicles(props.view), teampositions: [], passengers: {shown: 0, reported: null, observedAt: null}, hdr: 'fallback', layers: {}}), []);
  const select = useCallback((focus: FocusId) => {props.onSelect(focus); setRevision(v => v + 1);}, [props.onSelect]);
  return <div className="experience-scene" style={{position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: '#dde3dd'}}>
    <Canvas style={{position: 'absolute', inset: 0}} camera={{position: [1050, 920, 1220], fov: 42, near: 1, far: 12000}}
      shadows={{type: T.PCFShadowMap}} dpr={[1, 1.5]} gl={{antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: qaEnabled()}}
      onCreated={({gl}) => {gl.localClippingEnabled = true; gl.outputColorSpace = T.SRGBColorSpace; gl.toneMapping = T.ACESFilmicToneMapping;}}>
      <color attach="background" args={['#dce5e6']}/>
      <LightRig focus={props.focus} runtime={runtime}/>
      <Station focus={props.focus} runtime={runtime} select={select} onReady={props.onReady}/>
      <TeachingSurfaces focus={props.focus}/>
      <Vehicles {...props} runtime={runtime} select={select}/>
      <People {...props} runtime={runtime} select={select}/>
      <SceneLabels {...props} select={select}/>
      <TeamLabels view={props.view} focus={props.focus} runtime={runtime}/>
      <CameraRig focus={props.focus} reducedMotion={props.reducedMotion} revision={revision} runtime={runtime}/>
      <Diagnostics {...props} runtime={runtime}/>
      <HubRenderFinish view={LIGHTING_VIEW[props.focus]} adaptive/>
    </Canvas>
    <button type="button" title="恢复当前镜头" aria-label="恢复当前镜头" onClick={() => setRevision(v => v + 1)}
      style={{position: 'absolute', top: 12, right: 12, width: 36, height: 36, display: 'grid', placeItems: 'center', border: '1px solid #a5b1a7', borderRadius: 4, background: '#f7f9f5', color: '#40574b', cursor: 'pointer', zIndex: 5}}><RotateCcw size={16}/></button>
    <div style={{position: 'absolute', bottom: 7, left: 10, maxWidth: 'calc(100% - 20px)', color: '#40574b', background: 'rgba(247,249,244,.88)', padding: '3px 6px', borderRadius: 2, font: '10px/1.4 "PingFang SC",sans-serif', pointerEvents: 'none', zIndex: 2}}>{GEOMETRY_NOTICE}<br/>图形抽样，数量以报告为准</div>
  </div>;
}
