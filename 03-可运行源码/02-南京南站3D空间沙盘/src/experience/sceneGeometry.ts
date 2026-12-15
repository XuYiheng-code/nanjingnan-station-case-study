import * as T from 'three';
import {LEVEL} from '../finale/hubModel';
import {getParking, SHARED_ENTRY} from '../finale/transportData';
import type {FocusId, ProjectedVehicle, QueueId, RoleView, TeamView, WalkingPassenger} from './types';

export const GEOMETRY_NOTICE = '教学改编 · P2模型示意 · 门位与路径待核，非真实导航';
export const P2 = getParking('P2');
export const P2_FLOOR = LEVEL.parking;
export const QUEUE_IDS: QueueId[] = ['outside', 'pickup', 'exit', 'road'];
export const QUEUE_FOCUS: Record<QueueId, FocusId> = {outside: 'entry', pickup: 'pickup', exit: 'exit', road: 'road'};
export const DRAW_LIMIT: Record<QueueId, number> = {outside: 24, pickup: 8, exit: 14, road: 26};
export const SAMPLE_STRIDE: Record<QueueId, number> = {outside: 6, pickup: 3, exit: 3, road: 3};
export const PERSON_STRIDE = 3;

export type TeachingNode = {
  id: FocusId;
  label: string;
  position: T.Vector3Tuple;
  personnel: T.Vector3Tuple;
  layer: 'arrival' | 'parking' | 'site';
  queue?: QueueId;
  evidence: 'teaching_assumption';
  geometry: 'unverified_geometry';
  support: string;
};

export const SCENE_NODES: Record<FocusId, TeachingNode> = {
  hub: {id: 'hub', label: '全站', position: [0, 28, 0], personnel: [26, .04, 55], layer: 'arrival', evidence: 'teaching_assumption', geometry: 'unverified_geometry', support: 'ArrivalConcourse'},
  arrival: {id: 'arrival', label: '到达层', position: [26, .04, 55], personnel: [26, .04, 55], layer: 'arrival', evidence: 'teaching_assumption', geometry: 'unverified_geometry', support: 'ArrivalConcourse'},
  entry: {id: 'entry', label: '入库', position: [395, .12, 180], personnel: [335, .08, 177], layer: 'site', queue: 'outside', evidence: 'teaching_assumption', geometry: 'unverified_geometry', support: 'SurfaceAndElevatedApproaches; P1_P2_SharedEntry'},
  pickup: {id: 'pickup', label: '接人', position: [480, -6.12, 72.5], personnel: [474, -6.16, 72.5], layer: 'parking', queue: 'pickup', evidence: 'teaching_assumption', geometry: 'unverified_geometry', support: 'Parking_P2, original floor at -6.2 m'},
  exit: {id: 'exit', label: '出口', position: [369, -6.12, -10], personnel: [360, -6.16, -9], layer: 'parking', queue: 'exit', evidence: 'teaching_assumption', geometry: 'unverified_geometry', support: 'Parking_P2; Entrances_P2'},
  road: {id: 'road', label: '下游', position: [348, .12, -100], personnel: [335, .08, -105], layer: 'site', queue: 'road', evidence: 'teaching_assumption', geometry: 'unverified_geometry', support: 'SurfaceAndElevatedApproaches, roadside observation only'},
};

export type SupportedPath = {points: T.Vector3[]; distances: number[]; length: number; support: string};
export type ScenePose = {position: T.Vector3; tangent: T.Vector3; yaw: number; pitch: number};

function path(points: T.Vector3[], support: string): SupportedPath {
  const distances = [0];
  for (let i = 1; i < points.length; i++) distances.push(distances[i - 1] + points[i].distanceTo(points[i - 1]));
  return {points, distances, length: distances.at(-1) ?? 0, support};
}

export function linePath(points: readonly T.Vector3Tuple[], support = 'teaching path on retained support'): SupportedPath {
  return path(points.map(p => new T.Vector3(...p)), support);
}

function rampPath(points: T.Vector3Tuple[], pedestrian = false): SupportedPath {
  // The source road ribbon uses this exact centripetal curve and parameterization.
  const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)), false, 'centripetal');
  return path(Array.from({length: 145}, (_, i) => {
    const p = curve.getPoint(i / 144), d = curve.getTangent(i / 144);
    if (pedestrian) p.addScaledVector(new T.Vector3(-d.z, 0, d.x).normalize(), -3.2);
    p.y += pedestrian ? .04 : .02;
    return p;
  }), pedestrian ? 'Entrances_P2 road-edge teaching footway, inside existing ribbon' : 'Entrances_P2 original road ribbon');
}

export function joinPaths(...paths: SupportedPath[]): SupportedPath {
  return path(paths.flatMap(p => p.points.map(v => v.clone())), paths.map(p => p.support).join('; '));
}

export function reversePath(route: SupportedPath): SupportedPath {
  return path([...route.points].reverse().map(p => p.clone()), route.support);
}

export function pathPose(route: SupportedPath, progress: number): ScenePose {
  const distance = T.MathUtils.clamp(progress, 0, 1) * route.length;
  let lo = 1, hi = route.distances.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (route.distances[mid] < distance) lo = mid + 1; else hi = mid;
  }
  const b = route.points[lo] ?? route.points[0], a = route.points[Math.max(0, lo - 1)];
  const span = (route.distances[lo] ?? 0) - (route.distances[lo - 1] ?? 0);
  const position = a.clone().lerp(b, span ? (distance - route.distances[lo - 1]) / span : 0);
  const tangent = b.clone().sub(a).normalize();
  return {position, tangent, yaw: Math.atan2(tangent.x, tangent.z), pitch: -Math.atan2(tangent.y, Math.hypot(tangent.x, tangent.z))};
}

export const ENTRY_RAMP = rampPath(P2.entrances.find(e => e.role === 'shared')!.points);
export const EXIT_RAMP = rampPath(P2.entrances.find(e => e.role === 'exit')!.points);
export const EXIT_FOOTWAY = rampPath(P2.entrances.find(e => e.role === 'exit')!.points, true);
const shared = rampPath(SHARED_ENTRY);
export const ENTRY_ROUTE = joinPaths(linePath([[348, .12, 180], [348, .12, 170]], 'six-dynasty road'), shared, ENTRY_RAMP,
  linePath([[490, -6.14, 135], [480, -6.22, 128], [480, -6.22, 72.5]], 'P2 east aisle, between stall rows'));
export const INTERNAL_EXIT_ROUTE = linePath([[480, -6.22, 72.5], [384, -6.22, 72.5], [384, -6.22, -10], [369, -6.14, -10]],
  'P2 centre cross aisle at z=72.5 and west aisle at x=384; avoids columns at z=69 and x=389');
export const VEHICLE_ROUTES = {entry: ENTRY_ROUTE, internal: INTERNAL_EXIT_ROUTE, exit: EXIT_RAMP};

export function queuePose(node: QueueId, slot: number): ScenePose {
  const i = T.MathUtils.clamp(slot, 0, DRAW_LIMIT[node] - 1);
  if (node === 'outside') return pathPose(linePath([[348, .05, 180 + i * 6.7], [348, .05, 170]]), 0);
  if (node === 'pickup') return pathPose(linePath([[480, -6.22, 72.5 + i * 6.7], [480, -6.22, 70]]), 0);
  if (node === 'road') return pathPose(linePath([[348, .05, -274 + i * 6.7], [348, .05, -281]]), 0);
  const queue = reversePath(INTERNAL_EXIT_ROUTE);
  const pose = pathPose(queue, Math.min(i * 6.7 / queue.length, 1));
  pose.tangent.negate(); pose.yaw = Math.atan2(pose.tangent.x, pose.tangent.z);
  return pose;
}

function transitPath(vehicle: ProjectedVehicle, slot: number): {route: SupportedPath; observableLength: number} {
  const transit = vehicle.transit!;
  const from = queuePose(transit.from, 0).position.toArray(), to = queuePose(transit.to, slot).position.toArray();
  if (transit.from === 'outside' && transit.to === 'pickup') {
    const route = joinPaths(ENTRY_ROUTE, linePath([[480, -6.22, 72.5], to]));
    // Entering vehicles stop at the assigned tail; they never drive past it and reverse.
    const end = route.points.findIndex((p, i) => i > ENTRY_RAMP.points.length && p.x === 480 && p.z <= to[2]);
    return {route: end > 0 ? path([...route.points.slice(0, end), new T.Vector3(...to)], route.support) : route, observableLength: Infinity};
  }
  if (transit.from === 'pickup' && transit.to === 'exit') {
    const reversed = reversePath(INTERNAL_EXIT_ROUTE);
    const distanceFromExit = Math.min(slot * 6.7, reversed.length);
    const cutoff = INTERNAL_EXIT_ROUTE.length - distanceFromExit;
    const points = INTERNAL_EXIT_ROUTE.points.filter((_, i) => INTERNAL_EXIT_ROUTE.distances[i] < cutoff);
    return {route: path([...points, new T.Vector3(...to)], INTERNAL_EXIT_ROUTE.support), observableLength: Infinity};
  }
  if (transit.from === 'exit' && transit.to === 'road') {
    const route = joinPaths(EXIT_RAMP, linePath([[348, .10, -92], [348, .05, -100], to], 'six-dynasty downstream road'));
    return {route, observableLength: EXIT_RAMP.length};
  }
  return {route: linePath([from, to]), observableLength: Infinity};
}

export type VehicleDraw = {vehicle: ProjectedVehicle; slot: number; pose: ScenePose; snapshot: boolean; at: number; progress: number};
export type VehicleProjection = {draws: VehicleDraw[]; nodeCounts: Record<QueueId, {reported: number | null; projected: number; shown: number; stride: number; snapshot: boolean}>};

export function projectVehicles(view: RoleView): VehicleProjection {
  const draws: VehicleDraw[] = [];
  const guiding = view.teams.some(team => team.status === 'guiding' && team.target === 'pickup');
  const isSnapshot = (id: QueueId) => id === 'road' || view.queues[id].stale || (id === 'pickup' && !guiding);
  const nodeCounts = Object.fromEntries(QUEUE_IDS.map(id => [id, {reported: view.queues[id].count, projected: 0, shown: 0, stride: SAMPLE_STRIDE[id], snapshot: isSnapshot(id)}])) as VehicleProjection['nodeCounts'];
  const seen = new Set<number>();
  for (const node of QUEUE_IDS) {
    if (view.queues[node].count === null) continue;
    // This is exclusively the role projection. No world state, debrief history or inferred traffic.
    const vehicles = view.vehicles.filter(v => v.node === node && !seen.has(v.id)).sort((a, b) => a.queueIndex - b.queueIndex || a.id - b.id);
    nodeCounts[node].projected = vehicles.length;
    const sampled = vehicles.filter(v => v.queueIndex % SAMPLE_STRIDE[node] === 0 && v.queueIndex / SAMPLE_STRIDE[node] < DRAW_LIMIT[node]);
    for (const vehicle of sampled) {
      const i = vehicle.queueIndex / SAMPLE_STRIDE[node];
      seen.add(vehicle.id);
      const snapshot = isSnapshot(node);
      const at = snapshot ? vehicle.observedAt : view.time;
      const transit = vehicle.transit;
      const progress = transit ? T.MathUtils.clamp((at - transit.startedAt) / Math.max(.001, transit.arrivesAt - transit.startedAt), 0, 1) : 0;
      let pose = queuePose(node, i);
      if (transit) {
        const {route, observableLength} = transitPath(vehicle, i);
        if (transit.to === 'road' && progress * route.length > observableLength) continue;
        pose = pathPose(route, progress);
      }
      // Coincident reports/transits are sampled out, never displaced into a parking bay.
      if (draws.some(d => Math.abs(d.pose.position.y - pose.position.y) < 1.8 && d.pose.position.distanceTo(pose.position) < 5.8)) continue;
      draws.push({vehicle, slot: i, pose, snapshot, at, progress});
      nodeCounts[node].shown++;
    }
  }
  return {draws, nodeCounts};
}

const stairs = linePath([[26, .04, 55], [26, .04, 11], [4, .04, 11], [4, -6.16, -11], [4, -6.16, 0], [29, -6.16, 0], [358, -6.16, 0]],
  'ArrivalConcourse -> retained east escalator at x=4 -> metro concourse -> Walkway_P2');
const pickupWalk = linePath([[358, -6.16, 0], [360, -6.16, 0], [360, -6.16, 66], [474, -6.16, 66], [474, -6.16, 72.5]],
  'P2 pedestrian strip at z=66, separated from vehicle cross aisle at z=72.5');
const pickupBaseWalk = linePath([[358, -6.16, 0], [360, -6.16, 0], [360, -6.16, 66], [470, -6.16, 66]], pickupWalk.support);
const exitWalk = linePath([[358, -6.16, 0], [360, -6.16, 0], [360, -6.16, -9]], 'P2 west pedestrian edge');
const roadWalk = joinPaths(exitWalk, linePath([[360, -6.16, -9], EXIT_FOOTWAY.points[0].toArray()]), EXIT_FOOTWAY,
  linePath([EXIT_FOOTWAY.points.at(-1)!.toArray(), [335, .08, -92], [335, .08, -105]], 'surface roadside'));
const entryWalk = joinPaths(roadWalk, linePath([[335, .08, -105], [335, .08, 177]], 'surface roadside, outside traffic lane'));
const fromArrival: Record<FocusId, SupportedPath> = {
  hub: linePath([SCENE_NODES.hub.personnel, SCENE_NODES.hub.personnel]),
  arrival: linePath([SCENE_NODES.arrival.personnel, SCENE_NODES.arrival.personnel]),
  pickup: joinPaths(stairs, pickupBaseWalk), exit: joinPaths(stairs, exitWalk), road: joinPaths(stairs, roadWalk), entry: joinPaths(stairs, entryWalk),
};

export function teamRoute(origin: FocusId, target: FocusId): SupportedPath {
  if (origin === target) return linePath([SCENE_NODES[target].personnel, SCENE_NODES[target].personnel]);
  // Trim their common supported corridor so transfers do not return to the station first.
  const a = fromArrival[origin].points, b = fromArrival[target].points;
  let sharedIndex = 0;
  while (sharedIndex + 1 < a.length && sharedIndex + 1 < b.length && a[sharedIndex + 1].distanceTo(b[sharedIndex + 1]) < .001) sharedIndex++;
  return path([...a.slice(sharedIndex).reverse(), ...b.slice(sharedIndex + 1)].map(p => p.clone()), 'retained pedestrian corridors; ' + fromArrival[target].support);
}

export function teamPose(team: TeamView, index = 0): ScenePose {
  const moving = team.status === 'travelling' || team.status === 'returning';
  const pickupLocal = linePath([[470, -6.16, 66], [474, -6.16, 66], SCENE_NODES.pickup.personnel], 'P2 supported local team base -> pedestrian service point');
  const local = team.origin === 'pickup' && team.target === 'pickup';
  const route = local ? (team.status === 'returning' ? reversePath(pickupLocal) : pickupLocal) : teamRoute(team.origin, team.target);
  const pose = pathPose(route, moving ? team.progress : 1);
  if (local && team.status === 'idle') pose.position.copy(pickupLocal.points[0]);
  if (moving && pose.position.x === 4 && pose.position.y < .04 && pose.position.y > -6.16 && pose.position.z !== 0) {
    const t = (11 - pose.position.z) / 22;
    pose.position.y = -6.2 * (Math.floor(T.MathUtils.clamp(t, 0, .999) * 31) + .5) / 31 + .025;
  }
  pose.position.x += index * .85;
  return pose;
}

export function passengerPose(index: number): ScenePose {
  const position = new T.Vector3(472.8 - Math.floor(index / 8) * 1.05, -6.16, 67 + (index % 8) * .85);
  return {position, tangent: new T.Vector3(1, 0, 0), yaw: Math.PI / 2, pitch: 0};
}

export function approachingPose(person: WalkingPassenger, at: number): ScenePose {
  const lane = (Math.floor(person.id / PERSON_STRIDE) % 3) * .55;
  const route = linePath([[410, -6.16, 65.5 + lane], [465, -6.16, 65.5 + lane], [471.8, -6.16, 67 + lane]], 'P2 final pedestrian approach on retained floor');
  return pathPose(route, (at - person.startedAt) / Math.max(1, person.arrivesAt - person.startedAt));
}

export function isInTeachingArea(x: number, z: number, padding = 7): boolean {
  const routes = [ENTRY_ROUTE, INTERNAL_EXIT_ROUTE, pickupWalk];
  return routes.some(route => route.points.slice(1).some((b, i) => {
    const a = route.points[i], dx = b.x - a.x, dz = b.z - a.z;
    const t = T.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(x - a.x - t * dx, z - a.z - t * dz) < padding;
  }));
}

export type FocusCamera = {position: T.Vector3Tuple; target: T.Vector3Tuple; fov: number; near: number; far: number};
export function focusCamera(focus: FocusId, aspect: number): FocusCamera {
  const mobile = aspect < 1.15;
  const poses: Record<FocusId, {position: T.Vector3Tuple; target: T.Vector3Tuple}> = {
    hub: {position: [1050, 920, 1220], target: [35, 1, 0]},
    arrival: {position: [119, 80, 135], target: [20, -2, 12]},
    entry: {position: [587, 118, 288], target: [428, -3, 167]},
    pickup: {position: [486, -2.65, 107], target: [474, -4.85, 72]},
    exit: {position: [444, 84, 51], target: [370, -3, -30]},
    road: {position: [491, 153, -22], target: [348, 0, -168]},
  };
  const pose = poses[focus], target = new T.Vector3(...pose.target), position = new T.Vector3(...pose.position);
  // Fit a whole-station sphere to the smaller viewport dimension, including portrait.
  if (focus === 'hub') {
    const halfFov = T.MathUtils.degToRad(42 / 2);
    const halfHorizontal = Math.atan(Math.tan(halfFov) * aspect);
    const direction = position.clone().sub(target).normalize();
    const right = new T.Vector3().crossVectors(T.Object3D.DEFAULT_UP, direction).normalize();
    const up = new T.Vector3().crossVectors(direction, right).normalize();
    let distance = 0;
    for (const x of [-580, 580]) for (const y of [-22, 45]) for (const z of [-430, 430]) {
      const corner = new T.Vector3(x, y, z).sub(target), depth = corner.dot(direction);
      distance = Math.max(distance, depth + Math.abs(corner.dot(right)) / Math.tan(halfHorizontal), depth + Math.abs(corner.dot(up)) / Math.tan(halfFov));
    }
    position.copy(direction).multiplyScalar(distance * (mobile ? 1.18 : 1.12)).add(target);
  } else if (mobile) position.sub(target).multiplyScalar(Math.max(1.25, 1 / Math.sqrt(aspect))).add(target);
  return {position: position.toArray(), target: target.toArray(), fov: 42, near: focus === 'hub' ? 1 : .12, far: focus === 'hub' ? 12000 : 4200};
}
