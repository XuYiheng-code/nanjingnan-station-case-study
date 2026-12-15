import type {
  ActionAvailability, ActionIntent, ActionResult, Debrief, ExperienceEvent,
  FixtureId, HistoryPoint, ProjectedVehicle, QueueId, QueueObservation,
  RequestView, RoleHistoryPoint, RoleView, RunCommand, TeamId, TeamView, Vehicle, WalkingPassenger,
} from './types';

// These values author a teaching scenario; they are not measured station traffic or staffing.
export const SCENARIO = {
  version: 'parking-01.20261002.1', duration: 720, stepSeconds: 1,
  capacities: {pickup: 42, exit: 36, road: 44}, initial: {outside: 18, pickup: 24, exit: 16, road: 24},
  entryRates: {normal: .135, slow: .068, fast: .235}, pickupRate: .052,
  guidanceRate: .17, secondTeamRate: .042, exitRate: .22,
  constrainedRoadRate: .104, cooperativeRoadRate: .36, backgroundRate: .061,
  reportLatency: 10, staleAfter: 90, requestFreshness: 240,
  inspectTravel: 95, guideTravel: 32, inspectionSeconds: 24, returnTravel: 60,
  decisionSeconds: [20, 160, 300],
} as const;

type Team = Omit<TeamView, 'progress'> & {finishAt: number};
type Report = {node: QueueId; count: number; observedAt: number; receivedAt: number; source: string; vehicles: Vehicle[]; passengers: number; approaching: WalkingPassenger[]; purpose: 'inspect' | 'verify'};
type Request = RequestView & {phaseAt: number; responseAt: number; nextAt: number; executionAt: number | null};
export type WorldState = {
  version: string; time: number; duration: number; seed: number; rng: number; fixture: FixtureId;
  vehicles: Vehicle[]; nextVehicleId: number; generatedVehicles: number; departedVehicles: number; completedTrips: number;
  generatedPassengers: number; passengerWaiting: number; boardedPassengers: number;
  walking: {id: number; count: number; startedAt: number; arrivesAt: number}[];
  teams: Team[]; request: Request; entryMode: 'normal' | 'slow' | 'fast'; coordinatorBusyUntil: number;
  reports: Partial<Record<QueueId, Report>>; pendingReports: Report[];
  events: ExperienceEvent[]; commands: RunCommand[]; history: HistoryPoint[]; roleHistory: RoleHistoryPoint[];
  meters: {arrival: number; background: number; entry: number; pickup: number; exit: number; road: number; passenger: number};
  vehicleWaitSeconds: number; passengerWaitSeconds: number; teamSeconds: number; coordinationSeconds: number;
  flowTotals: {entry: number; pickup: number; exit: number; road: number};
  fastEntryStartedAt: number | null; fastEntryBaseline: {outside: number; pickup: number; entryFlow: number} | null;
  transferObserved: boolean; riskObserved: boolean;
};

const nodes: QueueId[] = ['outside', 'pickup', 'exit', 'road'];
const random = (s: WorldState) => {s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0; return s.rng / 4294967296;};
const event = (s: WorldState, type: string, text: string, focus: ExperienceEvent['focus'], evidenceRefs: string[] = []) => {
  s.events.push({id: s.events.length + 1, at: s.time, type, text, focus, evidenceRefs});
};
const waitingAt = (s: WorldState, node: QueueId) => s.vehicles.filter(v => v.node === node && !v.transit && (node !== 'outside' || v.kind === 'pickup'));
export const queueCounts = (s: WorldState): Record<QueueId, number> => Object.fromEntries(nodes.map(n => [n, waitingAt(s, n).length])) as Record<QueueId, number>;
const reservedAt = (s: WorldState, node: QueueId) => waitingAt(s, node).length + s.vehicles.filter(v => v.transit?.to === node).length;
const availableSpace = (s: WorldState, node: 'pickup' | 'exit' | 'road') => Math.max(0, SCENARIO.capacities[node] - reservedAt(s, node));

function newVehicle(s: WorldState, node: QueueId, kind: Vehicle['kind'] = 'pickup') {
  s.vehicles.push({id: s.nextVehicleId++, node, kind, enteredAt: s.time, passengerCount: 0, transit: null});
  s.generatedVehicles++;
}

function snapshot(s: WorldState, node: QueueId, source: string, immediate = false, purpose: Report['purpose'] = 'inspect') {
  const vehicles = s.vehicles.filter(v => v.node === node && (node !== 'outside' || v.kind === 'pickup')).map(v => ({...v, transit: v.transit ? {...v.transit} : null}));
  const report: Report = {
    node, count: waitingAt(s, node).length, observedAt: s.time, receivedAt: s.time + (immediate ? 0 : SCENARIO.reportLatency),
    source, vehicles, passengers: s.passengerWaiting, approaching: approachingPassengers(s), purpose,
  };
  if (immediate) s.reports[node] = report;
  else s.pendingReports.push(report);
}

const approachingPassengers = (s: WorldState): WalkingPassenger[] => s.walking.flatMap(group =>
  Array.from({length: group.count}, (_, i) => ({id: group.id + i, startedAt: group.startedAt, arrivesAt: group.arrivesAt})));

function historyPoint(s: WorldState): HistoryPoint {
  return {at: s.time, ...queueCounts(s), completedTrips: s.completedTrips, passengerWaiting: s.passengerWaiting,
    guidanceActive: s.teams.some(t => t.status === 'guiding'), requestStatus: s.request.status};
}

export function createWorld(seed = 20261002, fixture: FixtureId = 'constrained'): WorldState {
  const s: WorldState = {
    version: SCENARIO.version, time: 0, duration: SCENARIO.duration, seed, rng: seed >>> 0, fixture,
    vehicles: [], nextVehicleId: 1, generatedVehicles: 0, departedVehicles: 0, completedTrips: 0,
    generatedPassengers: 38, passengerWaiting: 28, boardedPassengers: 0, walking: [{id: 29, count: 10, startedAt: -15, arrivesAt: 42}],
    teams: [
      {id: 'team_1', name: '核查联络队', specialty: '核查 · 联络', status: 'idle', task: null, origin: 'pickup', target: 'pickup', startedAt: 0, arrivesAt: 0, finishAt: 0},
      {id: 'team_2', name: '接人引导队', specialty: '引导 · 秩序', status: 'idle', task: null, origin: 'pickup', target: 'pickup', startedAt: 0, arrivesAt: 0, finishAt: 0},
    ],
    request: {id: null, status: 'none', submittedAt: null, updatedAt: null, complete: false, message: '道路情况尚未核实，可先取得现场依据。', followUps: 0, verifiedAt: null, phaseAt: 0, responseAt: 0, nextAt: 0, executionAt: null},
    entryMode: 'normal', coordinatorBusyUntil: 0, reports: {}, pendingReports: [], events: [], commands: [], history: [], roleHistory: [],
    meters: {arrival: 0, background: 0, entry: 0, pickup: 0, exit: 0, road: 0, passenger: 0},
    vehicleWaitSeconds: 0, passengerWaitSeconds: 0, teamSeconds: 0, coordinationSeconds: 0,
    flowTotals: {entry: 0, pickup: 0, exit: 0, road: 0}, fastEntryStartedAt: null, fastEntryBaseline: null,
    transferObserved: false, riskObserved: false,
  };
  for (const n of nodes) for (let i = 0; i < SCENARIO.initial[n]; i++) newVehicle(s, n, n === 'road' && i % 2 ? 'background' : 'pickup');
  snapshot(s, 'outside', '入口值守报告', true);
  snapshot(s, 'pickup', '接人区现场报告', true);
  snapshot(s, 'exit', '出口值守报告', true);
  event(s, 'REPORT_RECEIVED', '接人区等待增多，出口车流减慢；下游道路尚未核实。', 'pickup', ['E03', 'E04']);
  s.history.push(historyPoint(s));
  recordRoleState(s);
  return s;
}

function move(s: WorldState, from: QueueId, to: QueueId, meter: 'entry' | 'pickup' | 'exit', travel: number, canBoard = false) {
  const candidates = waitingAt(s, from);
  let count = Math.min(Math.floor(s.meters[meter]), candidates.length, availableSpace(s, to as 'pickup' | 'exit' | 'road'));
  if (canBoard) count = Math.min(count, s.passengerWaiting);
  for (const v of candidates.slice(0, count)) {
    if (canBoard) {v.passengerCount = Math.min(s.passengerWaiting, 1 + (random(s) > .7 ? 1 : 0)); s.passengerWaiting -= v.passengerCount; s.boardedPassengers += v.passengerCount;}
    v.transit = {from, to, startedAt: s.time, arrivesAt: s.time + travel};
    s.flowTotals[meter]++; s.meters[meter]--;
  }
  // Unused service cannot be accumulated into an instantaneous mass release.
  s.meters[meter] = Math.min(s.meters[meter], 1);
}

function stepTeams(s: WorldState) {
  for (const t of s.teams) {
    if (t.status === 'idle') continue;
    s.teamSeconds++;
    if (t.status === 'travelling' && s.time >= t.arrivesAt) {
      t.origin = t.target;
      t.status = t.task === 'guide' ? 'guiding' : t.task === 'verify' ? 'verifying' : 'observing';
      t.finishAt = s.time + SCENARIO.inspectionSeconds;
      event(s, 'TEAM_ARRIVED', `${t.name}已到场${t.task === 'guide' ? '，开始接人引导' : '，正在核对现场情况'}。`, t.target, ['E03']);
      if (t.status === 'guiding') event(s, 'SERVICE_STARTED', '引导任务开始执行；出口道路的接纳能力没有随之改变。', 'pickup', ['E01', 'E04']);
    }
    if (t.status === 'guiding' && s.time % 15 === 0) snapshot(s, 'pickup', t.name);
    if ((t.status === 'observing' || t.status === 'verifying') && s.time >= t.finishAt) {
      snapshot(s, 'exit', t.name, false, t.task === 'verify' ? 'verify' : 'inspect');
      snapshot(s, 'road', t.name, false, t.task === 'verify' ? 'verify' : 'inspect');
      event(s, 'OBSERVATION_RECORDED', `${t.name}已记录出口与下游道路，报告正在回传。`, 'road', ['E03', 'E04']);
      t.status = 'returning'; t.origin = 'road'; t.target = 'pickup'; t.startedAt = s.time; t.arrivesAt = s.time + SCENARIO.returnTravel;
    }
    if (t.status === 'returning' && s.time >= t.arrivesAt) {
      t.status = 'idle'; t.task = null; t.origin = 'pickup'; t.target = 'pickup';
      event(s, 'TEAM_AVAILABLE', `${t.name}返回，可接受新的任务。`, 'pickup', ['E03']);
    }
  }
}

function stepRequest(s: WorldState) {
  const r = s.request;
  if (r.status === 'submitted' && s.time >= r.responseAt) {
    r.status = r.complete ? 'accepted' : 'needs_information'; r.updatedAt = s.time;
    r.message = r.complete ? '已收到位置和现场依据，正在评估可用资源。' : '请补充出口观察时间及下游受阻情况。';
    r.nextAt = s.time + 38;
    event(s, r.complete ? 'COORDINATION_ACCEPTED' : 'COORDINATION_NEEDS_INFORMATION', r.message, 'road', ['E04']);
  }
  if (r.status === 'accepted' && s.time >= r.nextAt) {
    r.updatedAt = s.time;
    if (s.fixture === 'constrained') {
      r.status = 'deferred'; r.message = '目前还有其他交通保障任务，暂不能到场；有新情况请继续补充。';
      event(s, 'COORDINATION_DEFERRED', r.message, 'road', ['E04', 'E08']);
    } else {
      r.status = 'scheduled'; r.message = '已安排人员，尚未开始现场执行。'; r.nextAt = s.time + 38;
      event(s, 'COORDINATION_SCHEDULED', r.message, 'road', ['E04']);
    }
  }
  if (r.status === 'scheduled' && s.time >= r.nextAt) {
    r.status = 'executing'; r.updatedAt = s.time; r.executionAt = s.time; r.nextAt = s.time + 70;
    r.message = '道路方开始现场交通组织，通行效果仍需复核。';
    event(s, 'EXTERNAL_ACTION_STARTED', r.message, 'road', ['E04']);
  }
  if (r.status === 'executing' && s.time >= r.nextAt) {
    r.status = 'receipt_received'; r.updatedAt = s.time; r.message = '道路方已回执，出口是否缓解仍需现场复核。';
    event(s, 'EXTERNAL_ACTION_FINISHED', r.message, 'road', ['E04', 'E09']);
  }
}

function step(s: WorldState) {
  if (s.time >= s.duration) return;
  s.time++;
  const eventCount = s.events.length;
  stepTeams(s); stepRequest(s);
  for (const v of s.vehicles) if (v.transit && s.time >= v.transit.arrivesAt) {v.node = v.transit.to; v.transit = null; v.enteredAt = s.time;}
  const arrivals = s.time < 480 ? .13 : s.time < 610 ? .07 : .025;
  s.meters.arrival += arrivals * (.9 + random(s) * .2);
  while (s.meters.arrival >= 1) {newVehicle(s, 'outside'); s.meters.arrival--;}
  s.meters.background += SCENARIO.backgroundRate;
  while (s.meters.background >= 1) {newVehicle(s, 'outside', 'background'); s.meters.background--;}
  // Background demand is held at the boundary until the downstream road can receive it.
  const background = s.vehicles.filter(v => v.kind === 'background' && v.node === 'outside' && !v.transit);
  for (const v of background.slice(0, Math.min(availableSpace(s, 'road'), 1))) {v.node = 'road'; v.enteredAt = s.time;}
  s.meters.passenger += s.time < 490 ? .205 : .065;
  while (s.meters.passenger >= 1) {s.walking.push({id: s.generatedPassengers + 1, count: 1, startedAt: s.time, arrivesAt: s.time + 44 + Math.floor(random(s) * 22)}); s.generatedPassengers++; s.meters.passenger--;}
  for (const group of s.walking) if (s.time >= group.arrivesAt) s.passengerWaiting += group.count;
  s.walking = s.walking.filter(group => s.time < group.arrivesAt);
  const guides = s.teams.filter(t => t.status === 'guiding');
  const roadRate = s.request.executionAt !== null ? SCENARIO.cooperativeRoadRate : SCENARIO.constrainedRoadRate;
  s.meters.road += roadRate;
  const leaving = waitingAt(s, 'road').slice(0, Math.floor(s.meters.road));
  const leavingIds = new Set(leaving.map(v => v.id));
  s.vehicles = s.vehicles.filter(v => !leavingIds.has(v.id));
  s.departedVehicles += leaving.length; s.completedTrips += leaving.filter(v => v.kind === 'pickup').length;
  s.flowTotals.road += leaving.length; s.meters.road = Math.min(1, s.meters.road - leaving.length);
  s.meters.exit += SCENARIO.exitRate;
  move(s, 'exit', 'road', 'exit', 20);
  s.meters.pickup += SCENARIO.pickupRate + (guides.length ? SCENARIO.guidanceRate * (guides.some(t => t.id === 'team_2') ? 1 : .75) : 0) + (guides.length > 1 ? SCENARIO.secondTeamRate : 0);
  move(s, 'pickup', 'exit', 'pickup', 18, true);
  s.meters.entry += SCENARIO.entryRates[s.entryMode];
  move(s, 'outside', 'pickup', 'entry', 38);
  const receivedReports = s.pendingReports.filter(r => r.receivedAt <= s.time);
  for (const r of receivedReports) {
    const previous = s.reports[r.node];
    if (!previous || r.observedAt >= previous.observedAt) {
      s.reports[r.node] = r;
      if (r.node === 'road') event(s, 'OBSERVATION_UPDATED', `收到下游观察：${r.count}辆在该观察段等待（观察T+${Math.floor(r.observedAt / 60)}分）。`, 'road', ['E03', 'E04']);
      if (r.node === 'road' && r.purpose === 'verify' && s.request.status === 'receipt_received' && r.observedAt >= s.request.nextAt) {
        s.request.status = 'verified'; s.request.verifiedAt = s.time; s.request.updatedAt = s.time;
        s.request.message = '执行后的现场观察已回传；已回执、现场变化与各方验收分别记录。';
        event(s, 'EXTERNAL_RESULT_OBSERVED', '道路回执后的现场复核完成；这不等于各方已验收，也不保证拥堵全部消除。', 'exit', ['E03', 'E09']);
      }
    }
  }
  s.pendingReports = s.pendingReports.filter(r => r.receivedAt > s.time);
  snapshot(s, 'outside', '入口值守观察', true);
  snapshot(s, 'exit', '出口值守观察', true);
  const q = queueCounts(s);
  s.vehicleWaitSeconds += s.vehicles.filter(v => !v.transit).length;
  s.passengerWaitSeconds += s.passengerWaiting;
  if (s.time <= s.coordinatorBusyUntil) s.coordinationSeconds++;
  if (s.fastEntryBaseline && s.fastEntryStartedAt !== null) {
    const elapsed = s.time - s.fastEntryStartedAt;
    const extraInput = s.flowTotals.entry - s.fastEntryBaseline.entryFlow - SCENARIO.entryRates.normal * elapsed;
    if (elapsed > 60 && q.outside < s.fastEntryBaseline.outside - 3 && q.pickup > s.fastEntryBaseline.pickup + 7 && extraInput > 5) s.transferObserved = true;
  }
  // A full lane is a constraint; prolonged uncontrolled overflow is a separate risk.
  if (q.outside > 125 || s.passengerWaiting > 160) s.riskObserved = true;
  if (s.time % 15 === 0 || s.time === s.duration) s.history.push(historyPoint(s));
  if (s.time === s.duration) event(s, 'DEBRIEF_READY', '本轮结束，查看实际运行与当时掌握的信息。', 'hub', ['E09']);
  if (s.time % 15 === 0 || s.events.length !== eventCount || receivedReports.length) recordRoleState(s);
}

export function advanceWorld(input: WorldState, seconds: number): WorldState {
  const s = structuredClone(input);
  const count = Math.min(Math.max(0, Math.floor(seconds)), s.duration - s.time);
  for (let i = 0; i < count; i++) step(s);
  return s;
}

const descriptions: Record<ActionIntent['id'], {label: string; detail: string; kind: 'direct' | 'request'}> = {
  inspect: {label: '核查出口与道路', detail: '派一支队伍到场，取得带时间的观察报告', kind: 'direct'},
  guide: {label: '安排接人引导', detail: '人员到场后改善接人服务；占用一支队伍', kind: 'direct'},
  entry_slow: {label: '放缓入库节奏', detail: '保留场内空间，入口等待可能增加', kind: 'direct'},
  entry_fast: {label: '加快入库节奏', detail: '按剩余空间放行，场内等待可能增加', kind: 'direct'},
  request: {label: '提交完整协同请求', detail: '附出口与下游报告，请道路方评估协助', kind: 'request'},
  brief_request: {label: '先发简要求助', detail: '先联系道路方，资料不足时需要补充', kind: 'request'},
  follow_up: {label: '补充并跟进请求', detail: '更新原请求，新情况不会自动增加对方资源', kind: 'request'},
  verify: {label: '复核出口变化', detail: '派队取得新观察，区分回执与通行结果', kind: 'direct'},
  recall: {label: '撤回引导队', detail: '服务中断，人员返回后才能接受新任务', kind: 'direct'},
};

function pickTeam(s: WorldState, id: ActionIntent['id'], selected?: TeamId): Team | undefined {
  if (selected) return s.teams.find(t => t.id === selected && (id === 'recall' ? t.status === 'guiding' : t.status === 'idle'));
  const preferred: TeamId = id === 'guide' || id === 'recall' ? 'team_2' : 'team_1';
  return s.teams.find(t => t.id === preferred && (id === 'recall' ? t.status === 'guiding' : t.status === 'idle')) ?? s.teams.find(t => id === 'recall' ? t.status === 'guiding' : t.status === 'idle');
}

export function validateAction(s: WorldState, intent: ActionIntent): ActionResult {
  if (s.time >= s.duration) return {ok: false, reason: '本轮已结束，可复盘或从决策点重演。'};
  if (s.coordinatorBusyUntil > s.time) return {ok: false, reason: '协调员正在整理或传递信息，请等待当前操作完成。'};
  const id = intent.id;
  if (!Object.hasOwn(descriptions, id)) return {ok: false, reason: '该行动不在当前角色的服务权限内。'};
  if (['inspect', 'guide', 'verify', 'recall'].includes(id) && !pickTeam(s, id, intent.teamId)) return {ok: false, reason: id === 'recall' ? '当前没有可撤回的引导任务。' : '该队不空闲，转派前需结束当前任务或选择另一队。'};
  if (id === 'entry_fast' && (s.entryMode === 'fast' || availableSpace(s, 'pickup') < 6)) return {ok: false, reason: s.entryMode === 'fast' ? '入口已经按加快节奏运行。' : '场内接纳余量不足，不能继续加快输入。'};
  if (id === 'entry_slow' && s.entryMode === 'slow') return {ok: false, reason: '入口已经按放缓节奏运行。'};
  if (id === 'request') {
    const road = s.reports.road, exit = s.reports.exit;
    if (!road || !exit || s.time - road.observedAt > SCENARIO.requestFreshness || s.time - exit.observedAt > SCENARIO.requestFreshness) return {ok: false, reason: '需要有效的出口与下游观察；可以先发简要求助或安排核查。'};
    if (s.request.complete && !['none', 'needs_information'].includes(s.request.status)) return {ok: false, reason: '已有完整请求，请更新同一请求，避免重复派单。'};
  }
  if (id === 'brief_request' && s.request.id !== null) return {ok: false, reason: '已有请求记录，请补充或跟进原请求。'};
  if (id === 'follow_up') {
    if (!s.request.id) return {ok: false, reason: '尚无请求，可提交简要求助。'};
    if (s.request.status === 'verified') return {ok: false, reason: '原请求已取得现场复核；仍需观察现场及保留未验收事项。'};
    if (s.request.status === 'submitted' || s.time - (s.request.updatedAt ?? 0) < 60) return {ok: false, reason: '尚未到跟进时间；有新的核查报告时可补充完整资料。'};
  }
  return {ok: true, reason: '可执行'};
}

export function applyAction(input: WorldState, intent: ActionIntent): {state: WorldState; result: ActionResult} {
  const result = validateAction(input, intent);
  if (!result.ok) return {state: input, result};
  const s = structuredClone(input), id = intent.id;
  s.commands.push({...intent, at: s.time});
  if (id === 'inspect' || id === 'verify' || id === 'guide') {
    const t = pickTeam(s, id, intent.teamId)!;
    t.task = id; t.status = 'travelling'; t.origin = 'pickup'; t.target = id === 'guide' ? 'pickup' : 'road';
    t.startedAt = s.time; t.arrivesAt = s.time + (id === 'guide' ? SCENARIO.guideTravel : SCENARIO.inspectTravel);
    s.coordinatorBusyUntil = s.time + 6;
    event(s, 'TASK_ACCEPTED', `${t.name}接单，${id === 'guide' ? '赶赴接人服务点' : '前往出口与道路观察点'}。`, t.target, ['E01', 'E03']);
  } else if (id === 'recall') {
    const t = pickTeam(s, id, intent.teamId)!;
    t.status = 'returning'; t.startedAt = s.time; t.arrivesAt = s.time + 25; t.origin = 'pickup'; t.target = 'pickup';
    s.coordinatorBusyUntil = s.time + 6;
    event(s, 'SERVICE_INTERRUPTED', `${t.name}正在返回，接人引导服务已中断。`, 'pickup', ['E03']);
  } else if (id === 'entry_fast' || id === 'entry_slow') {
    s.entryMode = id === 'entry_fast' ? 'fast' : 'slow'; s.coordinatorBusyUntil = s.time + 8;
    if (id === 'entry_fast') {s.fastEntryStartedAt = s.time; const q = queueCounts(s); s.fastEntryBaseline = {outside: q.outside, pickup: q.pickup, entryFlow: s.flowTotals.entry};}
    event(s, 'ENTRY_RATE_CHANGED', `${id === 'entry_fast' ? '加快' : '放缓'}教学任务段A入口；仍受场内接纳余量限制。`, 'entry', ['E02', 'E04']);
  } else if (id === 'request' || id === 'brief_request') {
    const existed = s.request.id !== null;
    s.request.id ??= 'REQ-001'; s.request.status = 'submitted'; s.request.submittedAt ??= s.time;
    s.request.updatedAt = s.time; s.request.phaseAt = s.time; s.request.responseAt = s.time + 28;
    s.request.complete = id === 'request'; s.coordinatorBusyUntil = s.time + (id === 'request' ? 16 : 8);
    s.request.message = id === 'request' ? '完整现场依据已提交，等待道路方评估。' : '简要线索已提交，可能需要补充观察资料。';
    event(s, existed ? 'COORDINATION_UPDATED' : 'COORDINATION_SUBMITTED', s.request.message, 'road', ['E04', 'E08']);
  } else if (id === 'follow_up') {
    s.request.followUps++; s.request.updatedAt = s.time; s.coordinatorBusyUntil = s.time + 10;
    s.request.message = '已更新原请求；外部执行仍取决于道路方任务与可用资源。';
    event(s, 'COORDINATION_FOLLOWED_UP', s.request.message, 'road', ['E04', 'E08']);
  }
  recordRoleState(s);
  return {state: s, result: {ok: true, reason: s.events.at(-1)?.text ?? '行动已登记。'}};
}

function requestView(r: Request): RequestView {
  return {id: r.id, status: r.status, submittedAt: r.submittedAt, updatedAt: r.updatedAt, complete: r.complete, message: r.message, followUps: r.followUps, verifiedAt: r.verifiedAt};
}

export function getObservation(s: WorldState): RoleView {
  const observed = knownRoleState(s);
  const queues = observed.queues;
  const visibleReports = {...s.reports};
  const guiding = s.teams.some(t => t.status === 'guiding');
  if (guiding) {
    visibleReports.pickup = {node: 'pickup', count: waitingAt(s, 'pickup').length, observedAt: s.time, receivedAt: s.time,
      source: '在场引导队', passengers: s.passengerWaiting, approaching: approachingPassengers(s), vehicles: s.vehicles.filter(v => v.node === 'pickup'), purpose: 'inspect'};
  }
  const unique = new Map<number, ProjectedVehicle>();
  for (const node of nodes) {
    const r = visibleReports[node];
    r?.vehicles.forEach((v, queueIndex) => {
      const old = unique.get(v.id);
      if (!old || old.observedAt < r.observedAt) unique.set(v.id, {...structuredClone(v), queueIndex, observedAt: r.observedAt});
    });
  }
  return {
    time: s.time, duration: s.duration, ended: s.time >= s.duration, fixture: s.fixture, seed: s.seed,
    queues, vehicles: [...unique.values()].filter(v => queues[v.node].count !== null),
    passengerWaiting: observed.passengerWaiting, passengerObservedAt: observed.passengerObservedAt, approaching: observed.approaching,
    teams: observed.teams, request: observed.request, events: s.events.slice(-40),
    actions: Object.entries(descriptions).map(([id, d]) => {const r = validateAction(s, {id: id as ActionIntent['id']}); return {id: id as ActionIntent['id'], ...d, enabled: r.ok, reason: r.ok ? d.detail : r.reason} satisfies ActionAvailability;}),
    entryMode: s.entryMode, coordinatorBusyUntil: s.coordinatorBusyUntil,
    stage: s.time >= s.duration ? 5 : ['deferred', 'receipt_received', 'verified'].includes(s.request.status) ? 4 : s.request.id ? 3 : guiding ? 2 : s.reports.road ? 1 : 0,
    debrief: s.time >= s.duration ? buildDebrief(s) : null,
  };
}

function knownRoleState(s: WorldState): RoleHistoryPoint {
  const queues = Object.fromEntries(nodes.map(node => {
    const r = s.reports[node];
    const q: QueueObservation = r ? {count: r.count, observedAt: r.observedAt, receivedAt: r.receivedAt, source: r.source, stale: s.time - r.observedAt > SCENARIO.staleAfter}
      : {count: null, observedAt: null, receivedAt: null, source: '尚无有效现场报告', stale: false};
    return [node, q];
  })) as Record<QueueId, QueueObservation>;
  const guiding = s.teams.some(t => t.status === 'guiding');
  if (guiding) {
    queues.pickup = {count: waitingAt(s, 'pickup').length, observedAt: s.time, receivedAt: s.time, source: '在场引导队', stale: false};
  }
  const pickup = s.reports.pickup;
  return {
    at: s.time, queues,
    passengerWaiting: guiding ? s.passengerWaiting : pickup?.passengers ?? null,
    passengerObservedAt: guiding ? s.time : pickup?.observedAt ?? null,
    approaching: guiding ? approachingPassengers(s) : structuredClone(pickup?.approaching ?? []),
    teams: s.teams.map(({finishAt: _, ...t}) => ({...t, progress: t.status === 'travelling' || t.status === 'returning' ? Math.min(1, Math.max(0, (s.time - t.startedAt) / (t.arrivesAt - t.startedAt || 1))) : 1})),
    request: requestView(s.request),
  };
}

function recordRoleState(s: WorldState) {
  const point = knownRoleState(s);
  if (s.roleHistory.at(-1)?.at === s.time) s.roleHistory[s.roleHistory.length - 1] = point;
  else s.roleHistory.push(point);
}

export function buildDebrief(s: WorldState): Debrief {
  const initial = s.history[0], latest = s.history.at(-1) ?? historyPoint(s);
  const recent = s.history.filter(p => p.at >= s.time - 90);
  const previous = s.history.filter(p => p.at >= s.time - 180 && p.at < s.time - 90);
  const mean = (list: HistoryPoint[], key: QueueId) => list.reduce((a, p) => a + p[key], 0) / Math.max(1, list.length);
  const together = nodes.every(n => mean(recent, n) < mean(previous, n) - .5 || (mean(recent, n) <= 1 && mean(previous, n) <= 1));
  const pickupImproved = latest.pickup < initial.pickup - 4 || s.boardedPassengers > 35 && latest.pickup <= initial.pickup;
  const complete = s.time >= s.duration;
  let outcome: Debrief['outcome'], title: string, summary: string;
  if (!complete || recent.length < 4 || previous.length < 4) {
    outcome = 'BR4'; title = '结果尚不能确定'; summary = '当前观察窗口不足，保留过程和待办，尚不能判断持续效果。';
  } else if (s.riskObserved) {
    outcome = 'BR4'; title = '压力仍在扩大'; summary = '等待曾超过本关教学风险阈值，需要进一步处理。区分资源限制与可以改进的选择。';
  } else if (s.transferObserved) {
    outcome = 'BR3'; title = '局部等待减少，压力向内转移'; summary = '入口放行增加，场内接人积压上升且出口接纳受限。流量记录支持这一转移。';
  } else if (together) {
    outcome = 'BR1'; title = '内外等待持续缓解'; summary = '最后两个观察窗口显示内外队列共同回落或已经清空。需求变化和实际执行分别列出。';
  } else if (pickupImproved && (latest.exit > 6 || latest.road > 8)) {
    outcome = 'BR2'; title = '场内有所改善，出口仍需协同'; summary = '接人服务有改善记录，出口或道路仍然承压。内部任务完成与整体恢复是两件事。';
  } else {
    outcome = 'BR4'; title = '现场尚未充分缓解'; summary = '这一轮未形成稳定的整体改善；请结合信息、人员部署和外部执行逐项复盘。';
  }
  const reasons = [
    `接人等待由${initial.pickup}辆变为${latest.pickup}辆；离场等待由${initial.exit}辆变为${latest.exit}辆。`,
    `完成离场${s.completedTrips}辆接客车辆，${s.boardedPassengers}名旅客完成接送匹配。`,
    s.request.executionAt !== null ? '道路方实际开始执行，通行条件随后改变；效果仍由运行结果检验。' : '道路方未开始实际执行，受理或跟进本身没有改变通行容量。',
    'T+08:00后合成需求逐步回落；需求回落不能自动算作平台贡献。',
  ];
  const pending = [
    ...(latest.exit > 6 || latest.road > 8 ? ['出口及外围道路仍需继续观察与协调。'] : []),
    ...(s.request.id && s.request.executionAt === null ? ['REQ-001尚未执行，保留现场依据及跟进安排。'] : []),
    ...(s.passengerWaiting > 5 ? [`仍有${s.passengerWaiting}名教学旅客等待接送。`] : []),
    '本轮没有确认各方验收完成；实际合同、门位和区界仍以证据台账为准。',
  ];
  return {outcome, title, summary, reasons, pending, completedTrips: s.completedTrips, boardedPassengers: s.boardedPassengers,
    vehicleWaitMinutes: Math.round(s.vehicleWaitSeconds / 60), passengerWaitMinutes: Math.round(s.passengerWaitSeconds / 60),
    teamMinutes: Math.round(s.teamSeconds / 60), coordinationSeconds: s.coordinationSeconds,
    history: structuredClone(s.history), roleHistory: structuredClone(s.roleHistory), roleEvents: structuredClone(s.events),
    events: structuredClone(s.events), commands: structuredClone(s.commands), request: requestView(s.request),
    completeRun: complete, fixture: s.fixture, seed: s.seed};
}

export function replayCommands(seed: number, fixture: FixtureId, commands: RunCommand[], until = SCENARIO.duration): WorldState {
  let s = createWorld(seed, fixture);
  for (const command of commands) {
    if (command.at > until) break;
    s = advanceWorld(s, command.at - s.time);
    const result = applyAction(s, command);
    if (!result.result.ok) throw new Error(`重演命令无效：${command.id}@${command.at} ${result.result.reason}`);
    s = result.state;
  }
  return advanceWorld(s, until - s.time);
}

export function auditWorld(s: WorldState): string[] {
  const errors: string[] = [];
  if (s.generatedVehicles !== s.vehicles.length + s.departedVehicles) errors.push('vehicle conservation');
  if (s.generatedPassengers !== s.passengerWaiting + s.walking.reduce((a, p) => a + p.count, 0) + s.boardedPassengers) errors.push('passenger conservation');
  if (new Set(s.vehicles.map(v => v.id)).size !== s.vehicles.length) errors.push('duplicate vehicle ID');
  for (const n of ['pickup', 'exit', 'road'] as const) if (reservedAt(s, n) > SCENARIO.capacities[n]) errors.push(`${n} capacity`);
  if (s.passengerWaiting < 0 || s.time > s.duration) errors.push('negative count or time overflow');
  return errors;
}
