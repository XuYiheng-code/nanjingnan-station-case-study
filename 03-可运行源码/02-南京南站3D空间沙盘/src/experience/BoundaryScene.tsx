import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Canvas, useFrame, useThree, type ThreeEvent} from '@react-three/fiber';
import {Html, Line, OrbitControls} from '@react-three/drei';
import {RotateCcw} from 'lucide-react';
import * as T from 'three';
import type {OrbitControls as OrbitControlsImpl} from 'three-stdlib';
import HubLighting, {type EnvironmentStatus} from '../finale/HubLighting';
import {HubRenderFinish} from '../finale/HubScene';
import {createHubModel, LEVEL, type HubModel} from '../finale/hubModel';
import {MeshKit, disposeModel} from '../architecture/meshKit';
import {BOUNDARY_KNOWLEDGE_LABELS, type BoundarySceneProps, type BoundaryFocus, type BoundaryTeam, type BoundaryView} from './boundaryTypes';

type Point = T.Vector3Tuple;
type SafeArea = {left: number; top: number; width: number; height: number};
type Pose = {position: Point; yaw: number; walking: boolean; guiding?: boolean; role: 'service' | 'passenger' | 'vendor' | 'authority'; key: string};
type Runtime = {
  sourceModel: Record<string, unknown>; hdr: EnvironmentStatus; safe: SafeArea;
  cameraTarget: number[]; layers: string[]; supports: {point: Point; y: number | null; mesh: string | null}[];
  teampositions: {id: string; task: string | null; status: string; progress: number; position: Point; members: Point[]}[];
  people: {shown: number; reported: number; stride: number; observedAt: number; snapshot: boolean; positions: Point[]};
  authority: {visible: boolean; position: Point | null}; cart: {kind: string; position: Point}; guided: boolean;
};

// The source plaza slab tops out at y=0. Its centre strip is clear of the
// southern planting (|x| >= 22.5) and the elevated deck ends at z=244.
const SITE: Point = [12, LEVEL.arrival, 252];
const EDGE: Point = [20, LEVEL.arrival, 254];
const DIRECT: Point[] = [[12, 0, 205], [12, 0, 244], SITE, [12, 0, 279]];
const DIVERSION: Point[] = [[12, 0, 205], [12, 0, 243], [18, 0, 247], [18, 0, 260], [12, 0, 266], [12, 0, 279]];
const NOTICE = '南侧出站外通道 · 教学位置，非实测事件点';
const qaEnabled = () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('qa') === '1';
const stamp = (at: number) => `T+${Math.floor(at / 60).toString().padStart(2, '0')}:${Math.floor(at % 60).toString().padStart(2, '0')}`;
const isClear = (view: BoundaryView) => ['voluntary_clear', 'reported_clear', 'verified_clear'].includes(view.knowledge);
const isGuided = (view: BoundaryView) => view.teams.some(team => team.task === 'guide' && team.status === 'guiding' && view.time >= team.arrivesAt);

function along(points: Point[], progress: number): {position: Point; yaw: number} {
  const lengths = points.slice(1).map((b, i) => new T.Vector3(...b).distanceTo(new T.Vector3(...points[i])));
  let remaining = T.MathUtils.clamp(progress, 0, 1) * lengths.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i] || i === lengths.length - 1) {
      const a = points[i], b = points[i + 1], f = T.MathUtils.clamp(remaining / Math.max(.001, lengths[i]), 0, 1);
      return {position: [T.MathUtils.lerp(a[0], b[0], f), T.MathUtils.lerp(a[1], b[1], f), T.MathUtils.lerp(a[2], b[2], f)], yaw: Math.atan2(b[0] - a[0], b[2] - a[2])};
    }
    remaining -= lengths[i];
  }
  return {position: points[0], yaw: 0};
}

function teamRoute(team: BoundaryTeam): Point[] {
  const service = team.id === '服务队';
  const home: Point = service ? [18, 0, 215] : [8, 0, 213];
  const work: Point = team.task === 'guide' ? [17, 0, 245] : team.task === 'persuade' ? [9.2, 0, 252] : team.task === 'recheck' ? [10, 0, 255] : [9.5, 0, 249];
  return [home, [home[0], 0, 240], work];
}

function teamPose(team: BoundaryTeam, time: number) {
  const route = teamRoute(team), moving = team.status === 'travelling' || team.status === 'returning';
  const progress = moving ? T.MathUtils.clamp((time - team.startedAt) / Math.max(1, team.arrivesAt - team.startedAt), 0, 1) : 1;
  const pose = team.status === 'idle' ? {position: route[0], yaw: 0} : team.status === 'returning' ? along([...route].reverse(), progress) : along(route, progress);
  return {...pose, progress, walking: moving && progress < 1};
}

function evictHiddenGpu(root: T.Object3D) {
  const visible = new Set<T.BufferGeometry>(), hidden = new Set<T.BufferGeometry>();
  const visibleTextures = new Set<T.Texture>(), hiddenTextures = new Set<T.Texture>();
  root.traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    let shown = true;
    for (let parent: T.Object3D | null = object; parent; parent = parent.parent) if (!parent.visible) {shown = false; break;}
    (shown ? visible : hidden).add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      for (const value of Object.values(material)) if (value instanceof T.Texture) (shown ? visibleTextures : hiddenTextures).add(value);
    }
  });
  // dispose() evicts GPU buffers; it leaves source attributes/images intact.
  hidden.forEach(geometry => {if (!visible.has(geometry)) geometry.dispose();});
  hiddenTextures.forEach(texture => {if (!visibleTextures.has(texture)) texture.dispose();});
}

function probeSupport(model: HubModel): Runtime['supports'] {
  model.root.updateMatrixWorld(true);
  const ray = new T.Raycaster(), down = new T.Vector3(0, -1, 0);
  const points = [SITE, EDGE, ...DIRECT, ...DIVERSION, ...(['巡查队', '服务队'] as const).flatMap(id => teamRoute({id, task: id === '服务队' ? 'guide' : 'confirm', status: 'idle', startedAt: 0, arrivesAt: 0, finishesAt: 0, progress: 1}))];
  return points.map(point => {
    ray.set(new T.Vector3(point[0], .4, point[2]), down);
    const hit = ray.intersectObjects([model.layers.site, model.layers.arrival], true).find(hit => Math.abs(hit.point.y - point[1]) < .08);
    return {point, y: hit?.point.y ?? null, mesh: hit?.object.name ?? null};
  });
}

function localSourceGeometry(model: HubModel) {
  const lod: {mesh: T.Mesh; full: T.BufferGeometry; local: T.BufferGeometry}[] = [];
  const outside: {mesh: T.Mesh; visible: boolean}[] = [];
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  model.root.updateMatrixWorld(true);
  for (const id of ['rail', 'arrival', 'parking', 'site', 'connections', 'access'] as const) model.layers[id].traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    const full = object.geometry, position = full.getAttribute('position'), count = full.index?.count ?? position.count;
    if (count < 9000) {
      full.computeBoundingBox();
      const bounds = full.boundingBox?.clone().applyMatrix4(object.matrixWorld);
      if (bounds && (bounds.max.x < -150 || bounds.min.x > 150 || bounds.max.z < 165 || bounds.min.z > 325)) outside.push({mesh: object, visible: object.visible});
      return;
    }
    const indices: number[] = [];
    for (let i = 0; i < count; i += 3) {
      const ids = [0, 1, 2].map(j => full.index ? full.index.getX(i + j) : i + j);
      a.fromBufferAttribute(position, ids[0]).applyMatrix4(object.matrixWorld);
      b.fromBufferAttribute(position, ids[1]).applyMatrix4(object.matrixWorld);
      c.fromBufferAttribute(position, ids[2]).applyMatrix4(object.matrixWorld);
      if (Math.max(a.x, b.x, c.x) < -150 || Math.min(a.x, b.x, c.x) > 150 || Math.max(a.z, b.z, c.z) < 165 || Math.min(a.z, b.z, c.z) > 325) continue;
      indices.push(...ids);
    }
    if (indices.length === count) return;
    const local = new T.BufferGeometry();
    // Keep exact source vertices, including every slab triangle spanning the
    // view. Only distant triangles stop reaching the GPU in the close cutaway.
    for (const name of Object.keys(full.attributes)) local.setAttribute(name, full.getAttribute(name));
    local.setIndex(indices); local.computeBoundingBox(); local.computeBoundingSphere();
    lod.push({mesh: object, full, local});
  });
  return {lod, outside};
}

function Station({focus, runtime, onSelect}: {focus: BoundaryFocus; runtime: Runtime; onSelect: BoundarySceneProps['onSelect']}) {
  const model = useMemo(() => {
    const source = createHubModel();
    source.root.traverse(object => {
      if (object instanceof T.Mesh) object.castShadow = (Array.isArray(object.material) ? object.material : [object.material]).some(material => material.name === 'RoofMetal');
    });
    runtime.sourceModel = {...source.root.userData, teachingSite: SITE, geometryVerified: false, floorDisplacement: 0, teachingNotice: NOTICE};
    runtime.supports = probeSupport(source);
    return {...source, ...localSourceGeometry(source)};
  }, [runtime]);
  useEffect(() => () => {
    disposeModel(model.root);
    model.lod.forEach(({full, local}) => {full.dispose(); local.dispose();});
  }, [model]);
  useEffect(() => {
    model.lod.forEach(({mesh, full, local}) => {mesh.geometry = focus === 'hub' ? full : local; (focus === 'hub' ? local : full).dispose();});
    model.outside.forEach(({mesh, visible}) => {mesh.visible = focus === 'hub' && visible;});
    for (const [id, layer] of Object.entries(model.layers)) {
      layer.visible = !['metro', 'context'].includes(id) && (focus === 'hub' || !['roof', 'waiting'].includes(id));
    }
    runtime.layers = Object.entries(model.layers).filter(([, group]) => group.visible).map(([id]) => id);
    evictHiddenGpu(model.root);
  }, [focus, model, runtime]);
  const click = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelect(event.point.z > 240 && Math.abs(event.point.x - SITE[0]) < 24 ? 'incident' : 'approach');
  };
  return <primitive object={model.root} dispose={null} onClick={click}/>;
}

function contactShadow(width: number, depth: number) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d')!, gradient = context.createRadialGradient(32, 32, 4, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(25,35,28,.5)'); gradient.addColorStop(.55, 'rgba(25,35,28,.22)'); gradient.addColorStop(1, 'rgba(25,35,28,0)');
  context.fillStyle = gradient; context.fillRect(0, 0, 64, 64);
  const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace;
  const material = new T.MeshBasicMaterial({name: 'GroundContact', map, transparent: true, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1});
  const geometry = new T.PlaneGeometry(width, depth); geometry.rotateX(-Math.PI / 2);
  return {geometry, material};
}

function createCart(luggage: boolean) {
  const kit = new MeshKit(luggage ? 'S02_ReportedLuggageTrolley' : 'S02_NeutralCart');
  const steel = new T.MeshStandardMaterial({name: 'CartSteel', color: '#9eadaa', roughness: .38, metalness: .68});
  const rubber = new T.MeshStandardMaterial({name: 'CartTyres', color: '#293431', roughness: .98});
  const body = new T.MeshStandardMaterial({name: 'NeutralCartBody', color: '#b4bcb4', roughness: .84});
  const shadow = contactShadow(2.3, 1.65); kit.add(shadow.geometry, shadow.material, [0, .01, 0]);
  kit.box(steel, 0, .27, 0, 1.42, .09, .88);
  for (const x of [-.55, .55]) for (const z of [-.34, .34]) {
    kit.add(new T.CylinderGeometry(.145, .145, .08, 12), rubber, [x, .145, z], [0, 0, Math.PI / 2]);
    kit.box(steel, x, .27, z, .07, .22, .09);
  }
  for (const x of [-.62, .62]) kit.beam(steel, [x, .3, -.4], [x, 1.04, -.53], .035);
  kit.beam(steel, [-.62, 1.04, -.53], [.62, 1.04, -.53], .04);
  if (luggage) {
    const bag = new T.MeshStandardMaterial({name: 'LuggageFabric', color: '#526f69', roughness: .95});
    const second = new T.MeshStandardMaterial({name: 'SecondSuitcase', color: '#91694f', roughness: .91});
    kit.box(bag, -.22, .63, .04, .5, .65, .38);
    kit.box(second, .37, .53, .05, .42, .45, .46);
    for (const x of [-.36, -.08]) kit.pole(steel, x, 1.07, .02, .014, .32);
    kit.beam(steel, [-.36, 1.23, .02], [-.08, 1.23, .02], .021);
    kit.box(rubber, .37, .78, .05, .16, .04, .055);
  } else {
    kit.box(body, 0, .64, 0, 1.4, .57, .8);
    kit.box(steel, 0, .95, 0, 1.5, .065, .9);
    for (const x of [-.63, .63]) kit.box(steel, x, .74, .416, .035, .35, .035);
  }
  const root = kit.finish();
  root.traverse(object => {if (object instanceof T.Mesh) object.castShadow = object.material !== shadow.material;});
  return root;
}

function createVendorDetails() {
  const kit = new MeshKit('S02_IdentifiedVendorDetails');
  const frame = new T.MeshStandardMaterial({name: 'AwningFrame', color: '#75857d', roughness: .52, metalness: .48});
  const fabric = new T.MeshStandardMaterial({name: 'VendorAwning', color: '#68816b', roughness: .97, side: T.DoubleSide});
  const crate = new T.MeshStandardMaterial({name: 'VendorBoxes', color: '#b5a078', roughness: .98});
  for (const x of [-.66, .66]) kit.pole(frame, x, 1.4, -.32, .022, .95);
  kit.box(fabric, 0, 1.91, 0, 1.72, .045, 1.3);
  kit.box(fabric, 0, 1.81, .64, 1.72, .18, .035);
  for (const x of [-.4, .25]) {
    kit.box(crate, x, 1.09, .04, .43, .2, .37);
    kit.box(frame, x, 1.195, .04, .43, .016, .37);
  }
  return kit.finish();
}

function Cart({view, runtime, onSelect}: Pick<BoundarySceneProps, 'view' | 'onSelect'> & {runtime: Runtime}) {
  const carts = useMemo(() => ({neutral: createCart(false), luggage: createCart(true), vendor: createVendorDetails()}), []);
  useEffect(() => () => Object.values(carts).forEach(disposeModel), [carts]);
  const knownVendor = ['occupied', 'awaiting_authority', 'voluntary_clear', 'reported_clear', 'verified_clear'].includes(view.knowledge);
  const luggage = view.knowledge === 'false_alarm', position = isClear(view) ? EDGE : SITE;
  runtime.cart = {kind: luggage ? 'luggage_trolley' : knownVendor ? 'identified_vendor' : 'neutral_cart', position};
  return <group name="S02_KnownObject" position={position} onClick={event => {event.stopPropagation(); onSelect('incident');}} userData={{knowledge: view.knowledge, source: 'BoundaryView.knowledge only'}}>
    <primitive object={luggage ? carts.luggage : carts.neutral} dispose={null}/>
    {knownVendor && !luggage && <primitive object={carts.vendor} dispose={null}/>}
  </group>;
}

function Markings({view, focus, runtime}: Pick<BoundarySceneProps, 'view' | 'focus'> & {runtime: Runtime}) {
  const guided = isGuided(view), suspected = view.knowledge === 'suspected', clear = isClear(view) || view.knowledge === 'false_alarm';
  runtime.guided = guided;
  const footprint: Point[] = [[10.8, .025, 250.9], [13.2, .025, 250.9], [13.2, .025, 253.1], [10.8, .025, 253.1], [10.8, .025, 250.9]];
  const route = (guided ? DIVERSION : DIRECT).map(([x, y, z]) => [x, y + .035, z] as Point);
  return <group name="S02_RoleObservationMarkings" userData={{teaching: true, guided, knowledge: view.knowledge}}>
    <Line points={route} color={guided ? '#3e7965' : '#647e78'} lineWidth={focus === 'hub' ? 1.5 : 2.2} dashed={!guided} dashSize={1.4} gapSize={1.1}/>
    <Line points={footprint} color={clear ? '#547c69' : suspected ? '#ae892d' : view.knowledge === 'awaiting_authority' ? '#a45747' : '#a17d27'} lineWidth={2} dashed={suspected || view.knowledge === 'reported_clear' || view.knowledge === 'voluntary_clear'} dashSize={.3} gapSize={.25}/>
    {view.knowledge === 'awaiting_authority' && [-1, 1].map(side => <Line key={side} points={[[12 + side * 1.5, .03, 251.2], [12 + side * 1.5, .03, 252.8]]} color="#a45747" lineWidth={3}/>)}
    {view.knowledge === 'verified_clear' && <Line points={[[11, .04, 252], [11.8, .04, 252.8], [13.2, .04, 251.2]]} color="#36795b" lineWidth={3}/>}
  </group>;
}

type PersonPart = {geometry: T.BufferGeometry; material: T.MeshStandardMaterial | T.MeshBasicMaterial; offset: Point; pivot?: Point; swing?: number; castShadow?: boolean; zone?: 'shirt' | 'badge' | 'clipboard' | 'hair' | 'luggage'};
function personParts(): PersonPart[] {
  const cloth = new T.MeshStandardMaterial({name: 'PeopleFabric', color: '#ffffff', roughness: .96});
  const trousers = new T.MeshStandardMaterial({name: 'PeopleTrousers', color: '#33413b', roughness: .97});
  const skin = new T.MeshStandardMaterial({name: 'PeopleSkin', color: '#ba9074', roughness: .88});
  const hair = new T.MeshStandardMaterial({name: 'PeopleHair', color: '#473d33', roughness: .95});
  const trim = new T.MeshStandardMaterial({name: 'ServiceTrim', color: '#dddabb', roughness: .89});
  const board = new T.MeshStandardMaterial({name: 'AuthorityClipboard', color: '#d9dcd1', roughness: .87});
  return [
    {geometry: new T.CapsuleGeometry(.19, .37, 3, 8), material: cloth, offset: [0, 1.11, 0], zone: 'shirt', castShadow: true},
    {geometry: new T.BoxGeometry(.3, .2, .22), material: trousers, offset: [0, .77, 0], castShadow: true},
    {geometry: new T.SphereGeometry(.14, 10, 8), material: skin, offset: [0, 1.65, 0], castShadow: true},
    {geometry: new T.SphereGeometry(.145, 10, 6, 0, Math.PI * 2, 0, Math.PI * .53), material: hair, offset: [0, 1.66, 0], zone: 'hair'},
    ...[-1, 1].flatMap(side => [
      {geometry: new T.CapsuleGeometry(.07, .52, 3, 6), material: trousers, offset: [0, -.32, 0] as Point, pivot: [side * .11, .75, 0] as Point, swing: side, castShadow: true},
      {geometry: new T.CapsuleGeometry(.058, .4, 3, 6), material: cloth, offset: [0, -.22, 0] as Point, pivot: [side * .26, 1.35, 0] as Point, swing: -side * 2, zone: 'shirt' as const, castShadow: true},
      {geometry: new T.SphereGeometry(.066, 6, 5), material: skin, offset: [0, -.49, 0] as Point, pivot: [side * .26, 1.35, 0] as Point, swing: -side * 2},
      {geometry: new T.BoxGeometry(.17, .12, .28), material: trousers, offset: [0, -.68, .06] as Point, pivot: [side * .11, .75, 0] as Point, swing: side},
    ]),
    {geometry: new T.BoxGeometry(.38, .065, .28), material: trim, offset: [0, 1.07, 0], zone: 'badge'},
    {geometry: new T.BoxGeometry(.055, .15, .028), material: trim, offset: [.105, 1.29, .185], zone: 'badge'},
    {geometry: new T.BoxGeometry(.26, .33, .04), material: board, offset: [.3, 1.0, .24], zone: 'clipboard'},
    {geometry: new T.BoxGeometry(.28, .4, .2), material: trousers, offset: [.39, .24, -.15], zone: 'luggage'},
    {...contactShadow(1.15, .95), offset: [0, .012, 0]},
  ];
}

function peopleProjection(view: BoundaryView, time: number): {poses: Pose[]; stride: number; passengerPositions: Point[]; teams: Runtime['teampositions']; authority: Runtime['authority']} {
  const poses: Pose[] = [], teams: Runtime['teampositions'] = [];
  view.teams.forEach(team => {
    const base = teamPose(team, time), members: Point[] = [];
    for (let i = 0; i < 2; i++) {
      const position: Point = [base.position[0] + Math.cos(base.yaw) * (i ? .46 : -.46), base.position[1], base.position[2] - Math.sin(base.yaw) * (i ? .46 : -.46)];
      members.push(position);
      poses.push({...base, position, key: `${team.id}-${i}`, role: 'service', guiding: team.status === 'guiding' && team.task === 'guide'});
    }
    teams.push({id: team.id, task: team.task, status: team.status, progress: base.progress, position: base.position, members});
  });
  const reported = Number.isFinite(view.report.waiting) ? Math.max(0, view.report.waiting) : 0;
  const stride = Math.max(1, Math.ceil(reported / 24)), shown = Math.min(24, Math.ceil(reported / stride));
  const passengerPositions: Point[] = [], guided = isGuided(view), observationTime = view.stale ? view.report.at : time;
  for (let i = 0; i < shown; i++) {
    const moving = i < Math.min(4, shown) && !view.stale;
    const motion = (observationTime * .09 + i * 2.3) % 10 / 10;
    const passage = guided ? DIVERSION.slice(1) : isClear(view) || view.knowledge === 'false_alarm' ? DIRECT.slice(1) : [[12, 0, 242], [12, 0, 249]] as Point[];
    const base = moving ? along(passage, motion) : {position: [10.3 + (i % 3) * 1.15, 0, 241 - Math.floor(i / 3) * 1.05] as Point, yaw: 0};
    passengerPositions.push(base.position);
    poses.push({...base, walking: moving, role: 'passenger', key: `reported-${i}`});
  }
  if (view.knowledge !== 'suspected' && view.knowledge !== 'false_alarm') {
    const cart = isClear(view) ? EDGE : SITE;
    poses.push({position: [cart[0], 0, cart[2] - .9], yaw: Math.PI, walking: false, role: 'vendor', key: 'known-vendor'});
  }
  const arrived = view.request.status === 'on_site';
  const authorityPosition = arrived ? along([[20, 0, 280], [20, 0, 260], [15.6, 0, 254]], T.MathUtils.clamp((time - (view.request.updatedAt ?? view.time)) / 12, 0, 1)) : null;
  if (authorityPosition) {
    poses.push({...authorityPosition, role: 'authority', walking: time - (view.request.updatedAt ?? view.time) < 12, key: 'delegated-actor'});
  }
  return {poses, teams, stride, passengerPositions, authority: {visible: arrived, position: authorityPosition?.position ?? null}};
}

function People({view, paused, reducedMotion, runtime, onSelect}: BoundarySceneProps & {runtime: Runtime}) {
  const parts = useMemo(personParts, []), refs = useRef<(T.InstancedMesh | null)[]>([]);
  const dummy = useMemo(() => new T.Object3D(), []), color = useMemo(() => new T.Color(), []);
  const displayedTime = useRef(view.time), previous = useRef({time: view.time, seed: view.seed});
  useEffect(() => () => {
    new Set(parts.map(part => part.geometry)).forEach(geometry => geometry.dispose());
    new Set(parts.map(part => part.material)).forEach(material => {material.map?.dispose(); material.dispose();});
  }, [parts]);
  useFrame((_, dt) => {
    const reset = view.seed !== previous.current.seed || view.time < previous.current.time;
    if (reset || reducedMotion || paused || view.ended) displayedTime.current = view.time;
    else displayedTime.current = T.MathUtils.lerp(displayedTime.current, view.time, 1 - Math.exp(-dt * 14));
    previous.current = {time: view.time, seed: view.seed};
    const time = displayedTime.current, projection = peopleProjection(view, time);
    runtime.teampositions = projection.teams;
    runtime.people = {shown: projection.passengerPositions.length, reported: view.report.waiting, stride: projection.stride, observedAt: view.report.at, snapshot: view.stale, positions: projection.passengerPositions};
    runtime.authority = projection.authority;
    projection.poses.forEach((pose, index) => {
      const phase = reducedMotion ? 0 : (pose.role === 'passenger' && view.stale ? view.report.at : time) * 4.4 + index * 1.7;
      parts.forEach((part, piece) => {
        const arm = Math.abs(part.swing ?? 0) === 2;
        const swing = pose.walking ? Math.sin(phase) * .32 * Math.sign(part.swing ?? 0) : pose.guiding && arm ? -.65 : 0;
        const offset = new T.Vector3(...part.offset).applyAxisAngle(new T.Vector3(1, 0, 0), swing);
        if (part.pivot) offset.add(new T.Vector3(...part.pivot));
        offset.applyAxisAngle(T.Object3D.DEFAULT_UP, pose.yaw);
        dummy.position.set(...pose.position).add(offset);
        dummy.rotation.set(swing, pose.yaw, pose.guiding && arm ? -.18 : 0, 'YXZ');
        const visible = (part.zone !== 'badge' || pose.role === 'service') && (part.zone !== 'clipboard' || pose.role === 'authority') && (part.zone !== 'luggage' || pose.role === 'passenger' && index % 3 === 0);
        dummy.scale.setScalar(visible ? 1 : 0); dummy.updateMatrix();
        const mesh = refs.current[piece];
        if (mesh) {
          mesh.setMatrixAt(index, dummy.matrix);
          if (part.zone === 'shirt') mesh.setColorAt(index, color.set(pose.role === 'service' ? '#527d72' : pose.role === 'authority' ? '#9b794f' : pose.role === 'vendor' ? '#79716b' : ['#c7b89f', '#945e57', '#74908a', '#d4d7cb'][index % 4]));
          if (part.zone === 'shirt' && pose.role === 'passenger' && view.stale) mesh.setColorAt(index, color.set('#9ca7a0'));
        }
      });
    });
    refs.current.forEach(mesh => {
      if (!mesh) return;
      mesh.count = projection.poses.length; mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  });
  return <group name="S02_ServiceAndReportedPeople" userData={{source: 'BoundaryView.report.waiting; knowledge; teams; request.on_site', hats: false}}>
    {parts.map((part, i) => <instancedMesh key={i} ref={mesh => {refs.current[i] = mesh;}} args={[part.geometry, part.material, 32]} frustumCulled={false} dispose={null}
      castShadow={part.castShadow ?? false} receiveShadow={!(part.material instanceof T.MeshBasicMaterial)}
      onClick={event => {event.stopPropagation(); onSelect(event.instanceId !== undefined && event.instanceId < 4 ? 'approach' : 'incident');}}/>)}
  </group>;
}

function ObservationLabels({view, focus, onSelect, runtime}: BoundarySceneProps & {runtime: Runtime}) {
  const {size} = useThree(), delegated = useRef<T.Group>(null);
  useFrame(() => {
    if (delegated.current && runtime.authority.position) delegated.current.position.set(runtime.authority.position[0], 2.35, runtime.authority.position[2]);
  });
  const mobile = size.width < 700;
  const style = {background: 'rgba(248,251,246,.96)', color: '#31483c', border: '1px solid #98aaa0', borderRadius: 3, padding: '6px 8px', font: '600 12px/1.45 "PingFang SC",sans-serif', letterSpacing: 0, textAlign: 'left' as const, cursor: 'pointer', minHeight: 44, maxWidth: mobile ? 158 : 192};
  const report = `${view.report.waiting}人 · ${stamp(view.report.at)}${view.stale ? ' · 旧报告快照' : ' · 最近报告'}`;
  return <group name="S02_KnowledgeLabels">
    {(focus === 'hub' || focus === 'incident' && !mobile) && <Html position={focus === 'hub' ? [12, 34, 252] : [6, 3.5, 253]} center zIndexRange={[3, 0]}>
      <button type="button" data-focus="incident" style={style} onClick={() => onSelect('incident')} title={NOTICE} aria-label={`教学事件点：${BOUNDARY_KNOWLEDGE_LABELS[view.knowledge]}`}>
        {focus === 'hub' ? '南侧出站外通道' : BOUNDARY_KNOWLEDGE_LABELS[view.knowledge]}
        <span style={{display: 'block', fontSize: 11, fontWeight: 500}}>企业核查劝导 · 有权主体决定处置</span>
        <span style={{display: 'block', fontSize: 11, fontWeight: 400, marginTop: 2}}>{focus === 'hub' ? 'S02 · 教学事件点' : view.knowledge === 'false_alarm' ? '旅客行李推车' : view.knowledge === 'reported_clear' ? '按处理反馈展示 · 尚待现场复核' : view.knowledge === 'verified_clear' ? '现场复核已回传' : view.knowledge === 'voluntary_clear' ? '自愿移到通道边缘' : '以已收到的角色信息展示'}</span>
      </button>
    </Html>}
    {focus !== 'hub' && !mobile && <Html position={[7, 3.3, 238]} center zIndexRange={[3, 0]}>
      <button type="button" data-focus="approach" style={style} onClick={() => onSelect('approach')} aria-label={`出站接驳等待报告：${report}`}>
        旅客接驳 · {report}
        <span style={{display: 'block', fontSize: 11, fontWeight: 400}}>图形抽样 1:{Math.max(1, Math.ceil(Math.max(0, view.report.waiting) / 24))} · {isGuided(view) ? '绕行引导已到场' : '1F 出站步行接驳'}</span>
      </button>
    </Html>}
    {focus !== 'hub' && view.request.status === 'on_site' && <group ref={delegated}>
      <Html center zIndexRange={[2, 0]} style={{pointerEvents: 'none'}}><span style={{...style, display: 'block', minHeight: 0, padding: '3px 5px', borderColor: '#9b794f', whiteSpace: 'nowrap'}}>有权主体 · 独立处置</span></Html>
    </group>}
  </group>;
}

function TeachingShadows({focus}: {focus: BoundaryFocus}) {
  const {scene} = useThree();
  useEffect(() => {
    const key = scene.children.find((object): object is T.DirectionalLight => object instanceof T.DirectionalLight && object.castShadow);
    if (!key || focus === 'hub') return;
    const shadow = key.shadow, camera = shadow.camera;
    const original = {left: camera.left, right: camera.right, top: camera.top, bottom: camera.bottom, bias: shadow.bias, normalBias: shadow.normalBias};
    key.updateWorldMatrix(true, false); key.target.updateWorldMatrix(true, false); shadow.updateMatrices(key);
    const centre = new T.Vector3(12, 0, 244).applyMatrix4(camera.matrixWorldInverse);
    // Reuse the shared key and map. A 94 m near-view footprint gives the cart
    // and people useful shadow texels without changing the station's lighting.
    camera.left = centre.x - 47; camera.right = centre.x + 47;
    camera.bottom = centre.y - 47; camera.top = centre.y + 47;
    shadow.bias = -.00003; shadow.normalBias = .025;
    camera.updateProjectionMatrix(); shadow.needsUpdate = true;
    return () => {Object.assign(camera, {left: original.left, right: original.right, top: original.top, bottom: original.bottom}); shadow.bias = original.bias; shadow.normalBias = original.normalBias; camera.updateProjectionMatrix(); shadow.needsUpdate = true;};
  }, [scene, focus]);
  return null;
}

function CameraRig({focus, revision, runtime, onSafe}: {focus: BoundaryFocus; revision: number; runtime: Runtime; onSafe: (safe: SafeArea) => void}) {
  const {camera, gl, size} = useThree(), controls = useRef<OrbitControlsImpl>(null), manual = useRef(false);
  const [safe, setSafe] = useState<SafeArea>({left: 12, top: 12, width: size.width - 24, height: size.height - 24});
  useEffect(() => {
    const canvas = gl.domElement, root = canvas.closest('.boundary-app,.experience-app') ?? canvas.parentElement?.parentElement;
    const measure = () => {
      const frame = canvas.getBoundingClientRect();
      let top = 12, left = 12, right = size.width - 12, bottom = size.height - 12;
      const selector = '.boundary-header,.boundary-locations,.boundary-scene-caption,.boundary-side,.boundary-operations,.boundary-resources,.boundary-bottom,.boundary-pause-marker,.boundary-toast,.experience-header,.experience-locations,.experience-scene-caption,.experience-side,.experience-operations,.experience-bottom,[data-scene-occluder]';
      root?.querySelectorAll(selector).forEach(element => {
        const rect = element.getBoundingClientRect(), computed = getComputedStyle(element);
        if (rect.width < 1 || rect.height < 1 || computed.visibility === 'hidden' || computed.display === 'none') return;
        const x = rect.left - frame.left, y = rect.top - frame.top;
        if (element.matches('.boundary-header,.boundary-locations,.boundary-scene-caption,.experience-header,.experience-locations,.experience-scene-caption') || size.width < 700 && element.matches('.boundary-pause-marker,.boundary-toast')) top = Math.max(top, rect.bottom - frame.top + 12);
        else if (y < size.height * .3 && rect.width > size.width * .42 && rect.height < size.height * .42) top = Math.max(top, rect.bottom - frame.top + 12);
        else if (x > size.width * .5 && rect.height > size.height * .3 && rect.width < size.width * .65) right = Math.min(right, x - 12);
        else if (y > size.height * .42 && rect.width > size.width * .65) bottom = Math.min(bottom, y - 12);
        else if (x < 4 && rect.height > size.height * .5 && rect.width < size.width * .3) left = Math.max(left, rect.right - frame.left + 12);
      });
      const next = {left, top, width: Math.max(120, right - left), height: Math.max(100, bottom - top)};
      setSafe(old => Object.keys(next).every(key => old[key as keyof SafeArea] === next[key as keyof SafeArea]) ? old : next);
    };
    const observer = new ResizeObserver(measure), mutation = new MutationObserver(measure);
    if (root) {observer.observe(root); root.querySelectorAll('header,nav,aside,footer,.experience-operations,.boundary-operations,[data-scene-occluder]').forEach(element => observer.observe(element)); mutation.observe(root, {childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'data-open']});}
    measure();
    return () => {observer.disconnect(); mutation.disconnect();};
  }, [gl, size.width, size.height]);
  useEffect(() => {runtime.safe = safe; onSafe(safe); manual.current = false;}, [safe, runtime, onSafe]);
  useEffect(() => {manual.current = false;}, [focus, revision]);
  useEffect(() => {
    const canvas = gl.domElement, key = (event: KeyboardEvent) => {if (event.key === 'Home') {event.preventDefault(); manual.current = false;}};
    canvas.tabIndex = 0; canvas.setAttribute('aria-label', '南京南站 S02 教学三维场景'); canvas.style.touchAction = 'none'; canvas.addEventListener('keydown', key);
    return () => canvas.removeEventListener('keydown', key);
  }, [gl]);
  useFrame(() => {
    if (!(camera instanceof T.PerspectiveCamera)) return;
    const hub = focus === 'hub', target = hub ? new T.Vector3(0, 0, 0) : focus === 'approach' ? new T.Vector3(12, 1, 237) : new T.Vector3(12, .8, 251);
    const direction = hub ? new T.Vector3(1, .87, 1.15).normalize() : focus === 'approach' ? new T.Vector3(.65, .33, 1.3).normalize() : new T.Vector3(.85, 1.05, 1.3).normalize();
    camera.fov = hub ? 42 : 43;
    const vertical = T.MathUtils.degToRad(camera.fov / 2), aspect = safe.width / Math.max(1, safe.height), horizontal = Math.atan(Math.tan(vertical) * aspect);
    const radius = hub ? 690 : focus === 'approach' ? (size.width < 700 ? 15 : 25) : size.width < 700 ? 6.5 : 10.5;
    const distance = radius / Math.sin(Math.min(vertical, horizontal));
    camera.near = Math.max(.1, hub ? distance / 2000 : .15); camera.far = Math.max(2600, distance * 4);
    camera.setViewOffset(safe.width, safe.height, -safe.left, -safe.top, size.width, size.height);
    if (!manual.current) {camera.position.copy(target).addScaledVector(direction, distance); controls.current?.target.copy(target); controls.current?.update();}
    runtime.cameraTarget = controls.current?.target.toArray() ?? target.toArray();
    camera.updateProjectionMatrix();
  });
  return <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={.08} minDistance={5} maxDistance={focus === 'hub' ? 10000 : 160} maxPolarAngle={Math.PI * .49} minPolarAngle={.06} onStart={() => {manual.current = true;}}/>;
}

function ReadyAndDiagnostics({view, focus, paused, runtime, onReady}: BoundarySceneProps & {runtime: Runtime}) {
  const {gl, camera, scene, size} = useThree(), ready = useRef(false), callback = useRef(onReady), elapsed = useRef(0), frames = useRef(0);
  callback.current = onReady;
  const owner = useMemo(() => ({}), []), last = useRef<object | null>(null);
  useEffect(() => () => {
    if (!qaEnabled()) return;
    const globals = window as unknown as Record<string, unknown>;
    if (globals.__BOUNDARY_RENDER__ === last.current) delete globals.__BOUNDARY_RENDER__;
    const diagnostics = globals.__THREE_GAME_DIAGNOSTICS__ as {owner?: object} | undefined;
    if (diagnostics?.owner === owner) delete globals.__THREE_GAME_DIAGNOSTICS__;
  }, [owner]);
  // Priority 2 runs after the shared compositor's priority-1 render.
  useFrame((_, dt) => {
    if (!ready.current) {ready.current = true; callback.current();}
    if (!qaEnabled()) return;
    elapsed.current += dt; frames.current++;
    if (elapsed.current < .5) return;
    const materials = new Set<T.Material>();
    scene.traverseVisible(object => {if (object instanceof T.Mesh) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => materials.add(material));});
    const fps = Math.round(frames.current / elapsed.current), renderer = {calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures, materials: materials.size};
    const key = scene.children.find((object): object is T.DirectionalLight => object instanceof T.DirectionalLight && object.castShadow);
    const siteInShadow = key ? new T.Vector3(...SITE).project(key.shadow.camera) : null;
    const casters = (name: string) => {
      let count = 0; scene.getObjectByName(name)?.traverseVisible(object => {if (object instanceof T.Mesh && object.castShadow) count++;}); return count;
    };
    const details = {focus, time: view.time, paused, knowledge: view.knowledge, request: view.request.status, ...renderer, fps, memory: {...gl.info.memory}, pixelRatio: gl.getPixelRatio(), viewport: {width: size.width, height: size.height},
      camera: {position: camera.position.toArray(), target: runtime.cameraTarget, near: (camera as T.PerspectiveCamera).near, far: (camera as T.PerspectiveCamera).far}, safeViewport: runtime.safe,
      sourceModel: runtime.sourceModel, layers: {visible: runtime.layers, verticalDisplacement: 0, roofVisible: runtime.layers.includes('roof'), waitingVisible: runtime.layers.includes('waiting'), sourceCpuRetained: true, submittedSourceRegion: focus === 'hub' ? 'whole' : {x: [-150, 150], z: [165, 325]}}, supports: runtime.supports,
      people: {...runtime.people, observationAt: runtime.people.observedAt}, peoplepositions: runtime.people.positions, passengers: runtime.people, teampositions: runtime.teampositions, authority: runtime.authority, cart: runtime.cart, guided: runtime.guided, hdr: runtime.hdr, teaching: NOTICE,
      lighting: 'shared HubLighting / ACES / HDR / HubRenderFinish adaptive', postPasses: size.width > 760 ? 3 : 2, shadowMapSize: key?.shadow.mapSize.x ?? null,
      shadows: {enabled: gl.shadowMap.enabled, mapReady: Boolean(key?.shadow.map), cartCasters: casters('S02_KnownObject'), peopleCasters: casters('S02_ServiceAndReportedPeople'), siteCovered: siteInShadow ? Math.max(Math.abs(siteInShadow.x), Math.abs(siteInShadow.y), Math.abs(siteInShadow.z)) <= 1 : false,
        siteNdc: siteInShadow?.toArray() ?? null, bounds: key ? {left: key.shadow.camera.left, right: key.shadow.camera.right, top: key.shadow.camera.top, bottom: key.shadow.camera.bottom} : null, normalBias: key?.shadow.normalBias ?? null}};
    const globals = window as unknown as Record<string, unknown>;
    last.current = details; globals.__BOUNDARY_RENDER__ = details;
    globals.__THREE_GAME_DIAGNOSTICS__ = {owner, renderer, fps, memory: {...gl.info.memory}, sourceModel: runtime.sourceModel, people: runtime.people, teampositions: runtime.teampositions, state: {time: view.time, focus, paused, knowledge: view.knowledge}};
    elapsed.current = 0; frames.current = 0;
  }, 2);
  return null;
}

export default function BoundaryScene(props: BoundarySceneProps) {
  const [revision, setRevision] = useState(0), [safe, setSafe] = useState<SafeArea>({left: 12, top: 12, width: 120, height: 100});
  const runtime = useMemo<Runtime>(() => ({sourceModel: {}, hdr: 'fallback', safe, cameraTarget: [], layers: [], supports: [], teampositions: [], people: {shown: 0, reported: 0, stride: 1, observedAt: 0, snapshot: false, positions: []}, authority: {visible: false, position: null}, cart: {kind: 'neutral_cart', position: SITE}, guided: false}), []);
  const onEnvironment = useCallback((status: EnvironmentStatus) => {runtime.hdr = status;}, [runtime]);
  const select = useCallback((focus: BoundaryFocus) => {props.onSelect(focus); setRevision(value => value + 1);}, [props.onSelect]);
  const sceneProps = {...props, onSelect: select};
  return <div className="experience-scene boundary-scene" style={{position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: '#dce5e0'}}>
    <Canvas style={{position: 'absolute', inset: 0}} camera={{position: [1050, 920, 1220], fov: 42, near: 1, far: 12000}} dpr={[1, 1.5]} shadows={{type: T.PCFShadowMap}}
      gl={{antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: qaEnabled()}} onCreated={({gl}) => {gl.outputColorSpace = T.SRGBColorSpace; gl.toneMapping = T.ACESFilmicToneMapping;}}>
      <color attach="background" args={['#dce5e6']}/>
      <HubLighting view="overview" parkingId="P2" metroId="3" onEnvironment={onEnvironment}/>
      <TeachingShadows focus={props.focus}/>
      <Station focus={props.focus} runtime={runtime} onSelect={select}/>
      <Markings view={props.view} focus={props.focus} runtime={runtime}/>
      <Cart view={props.view} runtime={runtime} onSelect={select}/>
      <People {...sceneProps} runtime={runtime}/>
      <ObservationLabels {...sceneProps} runtime={runtime}/>
      <CameraRig focus={props.focus} revision={revision} runtime={runtime} onSafe={setSafe}/>
      <HubRenderFinish view={props.focus === 'hub' ? 'overview' : 'arrival'} adaptive/>
      <ReadyAndDiagnostics {...sceneProps} runtime={runtime}/>
    </Canvas>
    <button type="button" title="恢复当前镜头" aria-label="恢复 S02 当前镜头" onClick={() => setRevision(value => value + 1)}
      style={{position: 'absolute', top: safe.top + 4, left: safe.left + 4, width: 44, height: 44, display: 'grid', placeItems: 'center', border: '1px solid #a5b1a7', borderRadius: 4, background: '#f7f9f5', color: '#40574b', cursor: 'pointer', zIndex: 4}}><RotateCcw size={18} aria-hidden="true"/></button>
    {safe.width < 700 && props.focus !== 'hub' && <div style={{position: 'absolute', top: safe.top + 5, left: safe.left + 60, maxWidth: safe.width - 64, font: '11px/1.4 "PingFang SC",sans-serif', color: '#31483c', background: 'rgba(248,251,246,.9)', padding: '2px 4px', pointerEvents: 'none', zIndex: 2}}>
      {props.view.report.waiting}人等待 · {stamp(props.view.report.at)}{props.view.stale ? ' · 旧报告快照' : ''}
    </div>}
  </div>;
}
