import type { ActionAvailability, ActionId, GameState } from './types';

/* Teaching source: docs/09-首关情景与决策设计.md, extending SC-01's
 * “停车场里的博弈”. All waves, staffing, rates, delays and thresholds below
 * are synthetic teaching parameters, NOT observed station operating data.
 * Loop: verify the bottleneck, allocate three workers, await confirmation,
 * protect pedestrian service, then observe recovery after the final wave.
 * One-second fluid-flow ticks conserve cars, including the initial queue.
 * Fractional time is carried in GameState.time; only crossed whole-second
 * boundaries execute ticks. No hidden accumulator, clock or mutable RNG.
 */
const INITIAL_QUEUE = 18;
const WAVE_END = 160;
const DEADLINE = 300;
const STORAGE = 42;
const OVERFLOW_LIMIT = 40;
const RELIEF_DURATION = 36;
const RELIEF_TRAVEL = 6;
const rounded = (n: number) => Math.round(n * 1e9) / 1e9;

function noise(seed: number, tick: number): number {
  let x = (seed ^ Math.imul(tick + 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function arrivals(time: number, seed: number): number {
  const base = time < 30 ? 0.8 : time < 65 ? 1.9 : time < 95 ? 0.65
    : time < 130 ? 1.8 : time < WAVE_END ? 1.1 : 0;
  return rounded(base * (0.94 + noise(seed, time) * 0.12));
}

function pedestrianArrivals(time: number): number {
  return time < 45 ? 0.55 : time < 100 ? 1.1 : time < 140 ? 0.9
    : time < WAVE_END ? 0.6 : 0.12;
}

function reliefServing(s: GameState): boolean {
  return s.relief === 'active' && s.time >= s.reliefAt - RELIEF_DURATION;
}

function pedestrianCapacity(s: GameState): number {
  return 0.55 - (s.guiding ? 0.15 : 0) + (reliefServing(s) ? 1.3 : 0);
}

function dischargeCapacity(s: GameState): number {
  // A confirmed request needs another 12 seconds to open the downstream route.
  const opening = s.coordination === 'done'
    ? Math.min(1, Math.max(0, (s.time - s.coordinateAt) / 12)) : 0;
  const downstream = 0.9 + opening * 0.7;
  const gate = s.guiding ? 1.35 : 0.7;
  const pedestrianConflict = s.pedestrians > 18 ? 0.65 : 1;
  const spillback = s.queue > STORAGE ? 0.8 : 1;
  return rounded(Math.min(gate, downstream) * pedestrianConflict * spillback);
}

function refresh(s: GameState): void {
  s.staffBusy = Number(s.verification === 'active') + Number(s.guiding)
    + Number(s.coordination === 'active') + Number(s.relief === 'active');
  s.capacity = dischargeCapacity(s);
  s.arrivalRate = arrivals(Math.floor(s.time), s.seed);
  s.pedestrianWait = rounded(s.pedestrians / pedestrianCapacity(s));
}

function log(s: GameState, title: string, detail: string, kind: 'info' | 'success' | 'warning' = 'info'): void {
  s.logs.push({ time: s.time, title, detail, kind });
}

function copy(s: GameState): GameState {
  return { ...s, logs: [...s.logs], history: [...s.history], actions: [...s.actions] };
}

export function createGame(seed = 41): GameState {
  const s: GameState = {
    time: 0, seed: Number.isFinite(seed) ? seed >>> 0 : 41, status: 'playing',
    queue: INITIAL_QUEUE, arrived: INITIAL_QUEUE, departed: 0, peakQueue: INITIAL_QUEUE, waitTotal: 0,
    pedestrians: 6, pedestrianWait: 0, overflowSeconds: 0, stableSeconds: 0,
    verified: false, verification: 'idle', verifyAt: 0,
    guiding: false, coordination: 'idle', coordinateAt: 0,
    relief: 'idle', reliefAt: 0, staffBusy: 0, staffTotal: 3,
    capacity: 0, arrivalRate: 0, logs: [], history: [{ time: 0, queue: INITIAL_QUEUE, departed: 0 }], actions: [],
  };
  refresh(s);
  log(s, '晚点列车即将到达', '教学模拟：现有18辆车；30秒、95秒到达高峰，160秒结束。3名人员可调配。');
  log(s, '恢复条件', '核验完成，波次结束后队列不超过8辆、行人不超过8人且预计等待不超过12秒，持续12秒。');
  log(s, '外溢风险', '队列超过42辆会阻塞出口；连续外溢40秒或300秒仍未恢复则失败。', 'warning');
  return s;
}

export function actionAvailability(s: GameState, id: ActionId): ActionAvailability {
  const no = (reason: string): ActionAvailability => ({ enabled: false, reason });
  if (s.status !== 'playing') return no('本轮已结束，请重新开始');
  if (id === 'release') return s.guiding
    ? { enabled: true, reason: '撤回停车引导，释放1人并恢复常规行人服务；车辆通行会减慢' }
    : no('没有可撤回的停车引导人员');
  if (id === 'verify' && s.verification !== 'idle') return no(s.verified ? '现场已核验' : '现场核验中，需12秒');
  if (id === 'guide' && s.guiding) return no('已有1人持续引导');
  if (id === 'coordinate') {
    if (!s.verified) return no('请先完成现场核验');
    if (s.coordination !== 'idle') return no(s.coordination === 'active' ? '正在等待24秒协同回执' : '协同已确认，下游正在按计划通行');
  }
  if (id === 'relief' && s.relief === 'active') return no('行人支援尚未结束');
  if (!['verify', 'guide', 'coordinate', 'relief'].includes(id)) return no('未知行动');
  if (s.staffBusy >= s.staffTotal) return no('3名人员均在执行任务，请等待或撤回引导');
  const reasons = {
    verify: '派1人核验，12秒后回报并归队',
    guide: '派1人持续引导；受下游容量限制，可随时撤回',
    coordinate: '派1人联系外部主体，24秒确认后再用12秒逐步调整通行',
    relief: '派1人支援行人，6秒到场、服务36秒后自动归队',
  };
  return { enabled: true, reason: reasons[id as keyof typeof reasons] };
}

export function act(state: GameState, id: ActionId): GameState {
  if (!actionAvailability(state, id).enabled) return state;
  const s = copy(state);
  s.actions.push({ time: s.time, id });
  switch (id) {
    case 'verify': s.verification = 'active'; s.verifyAt = s.time + 12; break;
    case 'guide': s.guiding = true; break;
    case 'coordinate': s.coordination = 'active'; s.coordinateAt = s.time + 24; break;
    case 'relief': s.relief = 'active'; s.reliefAt = s.time + RELIEF_TRAVEL + RELIEF_DURATION; break;
    case 'release': s.guiding = false; break;
  }
  log(s, { verify: '开始现场核验', guide: '停车引导到位', coordinate: '已发出协同请求', relief: '行人支援出发', release: '撤回停车引导' }[id],
    actionAvailability(state, id).reason);
  refresh(s);
  return s;
}

function tick(s: GameState, end: number): void {
  // Integrate [end-1,end) using previously available resources; completions at
  // end cannot retrospectively serve that interval or teleport cars out.
  s.time = end - 1;
  refresh(s);
  const oldQueue = s.queue;
  const incoming = arrivals(end - 1, s.seed);
  const outgoing = Math.min(s.queue + incoming, s.capacity);
  s.arrived = rounded(s.arrived + incoming);
  s.departed = rounded(s.departed + outgoing);
  s.queue = rounded(s.arrived - s.departed);
  s.waitTotal = rounded(s.waitTotal + (oldQueue + s.queue) / 2);
  s.peakQueue = Math.max(s.peakQueue, s.queue);
  s.pedestrians = rounded(Math.max(0, s.pedestrians + pedestrianArrivals(end - 1) - pedestrianCapacity(s)));
  s.overflowSeconds = s.queue > STORAGE ? s.overflowSeconds + 1 : 0;
  s.time = end;
  if (s.verification === 'active' && end >= s.verifyAt) {
    s.verification = 'done'; s.verified = true;
    log(s, '核验完成', '现场人员回报：停车接口与下游通行共同限制流量，可提出协同请求。核验人员归队。', 'success');
  }
  if (s.coordination === 'active' && end >= s.coordinateAt) {
    s.coordination = 'done';
    log(s, '收到协同确认', '外部主体确认调整，未来12秒逐步增加下游容量；协调人员归队。', 'success');
  }
  if (s.relief === 'active' && end >= s.reliefAt) {
    s.relief = 'done';
    log(s, '行人支援结束', '支援人员归队，可再次派遣；请检查行人等待是否回升。');
  } else if (s.relief === 'active' && end - 1 < s.reliefAt - RELIEF_DURATION && end >= s.reliefAt - RELIEF_DURATION) {
    log(s, '行人支援到场', '开始服务行人，持续36秒。');
  }
  if (end === 25 || end === 90) log(s, '到达高峰预告', '5秒后车辆集中到达，请检查下游通行和人员安排。', 'warning');
  if (end === 45) log(s, '行人服务需求上升', '步行连接处需求将持续增加，停车引导会占用常规服务人手。', 'warning');
  if (end === WAVE_END) log(s, '末波到达结束', '后续不再增加车辆，保持安全通行并检查恢复条件。');
  if (s.overflowSeconds === 1) log(s, '队列外溢', '队列超过42辆，下游受到阻塞，实际通行能力下降。', 'warning');
  refresh(s);
  const safe = end > WAVE_END && s.queue <= 8 && s.verified
    && s.pedestrians <= 8 && s.pedestrianWait <= 12;
  s.stableSeconds = safe ? s.stableSeconds + 1 : 0;
  if (s.overflowSeconds >= OVERFLOW_LIMIT) {
    s.status = 'lost';
    log(s, '持续外溢，处置失败', '队列连续40秒超出存储空间。可尝试提前核验、等待协同落实并保留行人支援。', 'warning');
  } else if (s.stableSeconds >= 12) {
    s.status = 'won';
    log(s, '通行恢复', '到达波次结束，车辆与行人连续12秒满足恢复条件。', 'success');
  } else if (end >= DEADLINE) {
    s.status = 'lost';
    log(s, '观察期限已到', '300秒内未达到持续恢复条件，请复盘核验、通行和行人服务。', 'warning');
  }
  s.history.push({ time: end, queue: s.queue, departed: s.departed });
}

/** dt is simulation seconds, not milliseconds. Negative/nonfinite dt is a no-op.
 * History and flow update at whole-second boundaries; time retains fractions.
 * A terminal state is frozen, including when a large dt crosses the ending. */
export function stepGame(state: GameState, dt: number): GameState {
  if (state.status !== 'playing' || !Number.isFinite(dt) || dt <= 0) return state;
  const target = Math.min(DEADLINE, rounded(state.time + dt));
  const s = copy(state);
  for (let end = Math.floor(state.time) + 1; end <= Math.floor(target); end++) {
    tick(s, end);
    if (s.status !== 'playing') return s;
  }
  s.time = target;
  return s;
}

export function formatTime(seconds: number): string {
  const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(whole / 60).toString().padStart(2, '0')}:${(whole % 60).toString().padStart(2, '0')}`;
}
