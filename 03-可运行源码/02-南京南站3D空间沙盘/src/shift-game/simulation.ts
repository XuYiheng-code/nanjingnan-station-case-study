import {SHIFT_SCENARIO as C} from './scenario';
import type {ShiftAction, ShiftFocus, ShiftHandover, ShiftState, ShiftView} from './types';

const random = (s: ShiftState) => {s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0; return s.rng / 4294967296;};
const tell = (s: ShiftState, text: string, source: string, focus: ShiftFocus) => s.messages.push({id: s.messages.length + 1, at: s.time, text, source, focus});
const stamp = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
const observe = (s: ShiftState, focus: ShiftFocus, source: string, delayed = false) => {
  const report = {count: s.world.queues[focus], at: s.time, receivedAt: s.time + (delayed ? C.travel.report : 0), source,
    ...(focus === 'road' ? {departed: s.world.flows.departed} : {})};
  if (delayed) s.pendingReports.push({focus, report}); else s.reports[focus] = report;
};

export function createShift(seed = 20261006): ShiftState {
  const safeSeed = Number.isFinite(seed) ? Math.trunc(seed) : 20261006;
  const s: ShiftState = {
    time: 0, duration: C.duration, seed: safeSeed, ended: false, rng: safeSeed >>> 0,
    teams: (['A', 'B'] as const).map(id => ({id, task: null, status: 'idle', target: null, origin: 'base', startedAt: 0, arrivesAt: 0, finishAt: 0, returnFromProgress: 0})),
    request: {status: 'none', message: '尚未联系道路方。', submittedAt: null, updatedAt: null, followUps: 0, nextAt: 0, complete: false, executedAt: null, lastFollowupAt: null},
    reports: {}, pendingReports: [], messages: [], choices: [], handover: null, coordinatorBusyUntil: 0,
    world: {
      queues: {entry: C.initial.entry, pickup: C.initial.pickup, exit: C.initial.exit, road: C.initial.road}, transit: [],
      passengers: C.initial.passengers, boarded: 0, generatedPassengers: C.initial.passengers,
      generatedVehicles: C.initial.entry + C.initial.pickup + C.initial.exit + C.initial.road, departedVehicles: 0,
      flows: {entry: 0, pickup: 0, exit: 0, departed: 0},
      meters: {arrival: 0, background: 0, entry: 0, pickup: 0, exit: 0, road: 0, passenger: 0},
      collaboration: 'cooperative', wave: 0, guidedVehicles: 0, exitGuidedVehicles: 0, inspected: 0,
    },
  };
  // Both branches are reproducible; the player's reports do not reveal this condition.
  s.world.collaboration = random(s) < .55 ? 'cooperative' : 'busy';
  observe(s, 'pickup', '接人区现场初报'); observe(s, 'exit', '出口值守初报');
  tell(s, '接人区旅客等候接车，出口车流减慢。两队可安排，下游尚未核实。', '交班值守人员', 'pickup');
  return s;
}

function returnTeam(s: ShiftState, team: ShiftState['teams'][number]) {
  // Recall while travelling retraces the elapsed journey rather than teleporting to base.
  team.returnFromProgress = team.status === 'travelling'
    ? Math.max(0, Math.min(1, (s.time - team.startedAt) / Math.max(1, team.arrivesAt - team.startedAt))) : 1;
  const travel = team.status === 'travelling' ? Math.max(1, s.time - team.startedAt) : C.travel.return;
  team.origin = team.target ?? 'base'; team.status = 'returning';
  team.startedAt = s.time; team.arrivesAt = s.time + travel; team.finishAt = team.arrivesAt;
}

function teamsStep(s: ShiftState) {
  for (const t of s.teams) {
    if (t.status === 'travelling' && s.time >= t.arrivesAt) {
      t.status = 'working'; t.startedAt = s.time; t.finishAt = s.time + C.travel.inspection;
      tell(s, `${t.id}队到场，${t.task === 'guide' ? '开始现场引导。' : '正在核查出口与下游。'}`, `${t.id}队现场`, t.target ?? 'exit');
    }
    if (t.status === 'working' && t.task === 'inspect' && s.time >= t.finishAt) {
      observe(s, 'exit', `${t.id}队核查`, true); observe(s, 'road', `${t.id}队下游核查`, true);
      tell(s, `${t.id}队已记录现场，报告回传中。`, `${t.id}队现场`, 'exit'); returnTeam(s, t);
    }
    if (t.status === 'returning' && s.time >= t.arrivesAt) {
      t.status = 'idle'; t.task = null; t.target = null; t.origin = 'base'; t.returnFromProgress = 0;
      tell(s, `${t.id}队返回，可再安排。`, '调度记录', 'pickup');
    }
  }
}

function requestStep(s: ShiftState) {
  const r = s.request;
  if (s.time < r.nextAt) return;
  if (r.status === 'submitted') {
    r.status = r.complete ? 'accepted' : 'needs_information'; r.updatedAt = s.time;
    r.message = r.complete ? '位置和现场依据已收到，正在评估人手。' : '请补充下游现场观察和时间，再提交。';
    r.nextAt = s.time + C.request.assessment; tell(s, r.message, '道路方联络回信', 'road');
  } else if (r.status === 'accepted') {
    r.status = s.world.collaboration === 'busy' ? 'deferred' : 'scheduled'; r.updatedAt = s.time;
    r.message = r.status === 'deferred' ? '还有其他交通保障任务，暂不能到场。请继续补充现场变化。' : '同意协作，已安排人手；尚未开始执行。';
    r.nextAt = s.time + C.request.dispatch; tell(s, r.message, '道路方联络回信', 'road');
  } else if (r.status === 'scheduled') {
    r.status = 'executing'; r.executedAt = s.time; r.updatedAt = s.time; r.nextAt = s.time + C.request.execution;
    r.message = '道路方开始现场交通组织，出口变化仍需观察。'; tell(s, r.message, '道路方执行通报', 'road');
  } else if (r.status === 'executing') {
    r.status = 'receipt_received'; r.updatedAt = s.time;
    r.message = '道路方已回执；是否缓解还需新的现场核查。'; tell(s, r.message, '道路方执行回执', 'road');
  }
}

const space = (s: ShiftState, node: 'pickup' | 'exit' | 'road') => C.capacity[node] - s.world.queues[node] - s.world.transit.filter(t => t.to === node).reduce((n, t) => n + t.count, 0);
function transfer(s: ShiftState, from: 'entry' | 'pickup' | 'exit', to: 'pickup' | 'exit' | 'road', travel: number) {
  const w = s.world;
  let n = Math.min(Math.floor(w.meters[from]), w.queues[from], space(s, to));
  if (from === 'pickup') n = Math.min(n, w.passengers);
  if (n > 0) {
    w.queues[from] -= n; w.meters[from] -= n; w.transit.push({from, to, count: n, arrivesAt: s.time + travel}); w.flows[from] += n;
    if (from === 'pickup') {w.passengers -= n; w.boarded += n; if (s.teams.some(t => t.status === 'working' && t.task === 'guide' && t.target === 'pickup')) w.guidedVehicles += n;}
    if (from === 'exit' && s.teams.some(t => t.status === 'working' && t.task === 'guide' && t.target === 'exit')) w.exitGuidedVehicles += n;
  }
  // Unused service is lost; it cannot be saved for an instant release later.
  w.meters[from] = Math.min(1, w.meters[from]);
}

function finish(s: ShiftState) {
  s.ended = true;
  const w = s.world, r = s.request, improved: string[] = [], pending: string[] = [];
  if (w.guidedVehicles) improved.push(`引导在场期间，${w.guidedVehicles}辆接人车辆完成接人并驶向出口。`);
  if (w.exitGuidedVehicles) improved.push(`出口引导在场期间，${w.exitGuidedVehicles}辆车汇入下游。`);
  if (w.inspected) improved.push(`收到${w.inspected}次现场核查，获得了原先未知的下游情况。`);
  if (r.executedAt !== null) improved.push('道路方已实际执行协作；受理与执行分别留下记录。');
  if (w.passengers) pending.push(`接人区仍有${w.passengers}位旅客等候。`);
  if (w.queues.exit) pending.push(`出口值守末次报告：${w.queues.exit}辆车仍在等待。`);
  if (!s.reports.road) pending.push('下游道路仍没有现场核查报告。');
  else if (s.time - s.reports.road.at > 35) pending.push(`下游报告停留在${stamp(s.reports.road.at)}，交班前还需更新。`);
  if (r.status === 'deferred') pending.push('道路方暂忙，协作没有开始执行。');
  else if (r.executedAt === null) pending.push('道路协作尚未实际执行。');
  else if (!s.reports.road || s.reports.road.at < r.executedAt) pending.push('道路执行后的效果尚未现场复核。');
  for (const t of s.teams) if (t.status !== 'idle') pending.push(`${t.id}队${t.status === 'returning' ? '仍在返程' : t.status === 'travelling' ? '仍在途中' : '仍在现场工作'}，交给下一班接续。`);
  const handover: ShiftHandover = {
    summary: improved.length ? '这一班取得了局部进展，仍有工作需要接续。' : '这一班到时交接，现场压力仍需继续处理。',
    improved, pending, choices: [...s.choices],
  };
  s.handover = handover; tell(s, '四分钟到时。请交接仍在等待的人、车和未完成事项。', '交班提醒', 'pickup');
}

function step(s: ShiftState) {
  s.time++; teamsStep(s); requestStep(s);
  const w = s.world;
  if (s.time === C.waves[1]) {
    w.wave = 1;
    const occupied = s.teams.filter(t => t.status !== 'idle').length;
    tell(s, `新一批旅客走到接人区。${occupied === 2 ? '两支队伍都还在任务中。' : occupied === 1 ? '一支队伍仍在任务中。' : '两支队伍还在等待安排。'}`, '接人区现场通报', 'pickup');
  }
  if (s.time === C.waves[2]) {
    w.wave = 2;
    tell(s, w.queues.exit > 0 ? '出口仍有车辆等候；司机询问还能等多久。请根据当前报告判断。' : '出口这一段暂时没有排队。接人区等待是否缓解，还要一起看。', '出口值守通报', 'exit');
  }
  for (const t of w.transit) if (t.arrivesAt <= s.time) w.queues[t.to] += t.count;
  w.transit = w.transit.filter(t => t.arrivesAt > s.time);
  // Fixed draws each second keep traffic demand identical across action sequences.
  const jitter = .85 + random(s) * .30;
  w.meters.arrival += (w.wave === 0 ? .18 : w.wave === 1 ? .24 : .10) * jitter;
  w.meters.background += .10;
  while (w.meters.arrival >= 1) {w.queues.entry++; w.generatedVehicles++; w.meters.arrival--;}
  // Background traffic waits at the road boundary if the segment has no space.
  if (w.meters.background >= 1 && space(s, 'road') > 0) {w.queues.road++; w.generatedVehicles++; w.meters.background--;}
  w.meters.passenger += w.wave === 0 ? .27 : w.wave === 1 ? .40 : .13;
  while (w.meters.passenger >= 1) {w.passengers++; w.generatedPassengers++; w.meters.passenger--;}
  w.meters.road += s.request.executedAt === null ? C.service.road : C.service.cooperativeRoad;
  const departing = Math.min(w.queues.road, Math.floor(w.meters.road));
  w.queues.road -= departing; w.departedVehicles += departing; w.flows.departed += departing; w.meters.road = Math.min(1, w.meters.road - departing);
  const guides = s.teams.filter(t => t.status === 'working' && t.task === 'guide');
  const pickupGuides = guides.filter(t => t.target === 'pickup').length;
  w.meters.exit += C.service.exit + (guides.some(t => t.target === 'exit') ? C.service.exitGuide : 0);
  transfer(s, 'exit', 'road', 5);
  w.meters.pickup += C.service.pickup + (pickupGuides > 0 ? C.service.guide : 0) + (pickupGuides > 1 ? C.service.secondGuide : 0);
  transfer(s, 'pickup', 'exit', 6);
  w.meters.entry += C.service.entry; transfer(s, 'entry', 'pickup', 8);
  if (s.time % 12 === 0 || s.time === s.duration) {observe(s, 'pickup', '接人区现场值守'); observe(s, 'exit', '出口值守');}
  for (const p of s.pendingReports.filter(p => p.report.receivedAt <= s.time)) {
    if (!s.reports[p.focus] || s.reports[p.focus]!.at <= p.report.at) s.reports[p.focus] = p.report;
    if (p.focus === 'road') {w.inspected++; tell(s, `下游核查回传：${p.report.count}辆等待，观察时间${stamp(p.report.at)}。`, p.report.source, 'road');}
  }
  s.pendingReports = s.pendingReports.filter(p => p.report.receivedAt > s.time);
  if (s.time === s.duration) finish(s);
}

export function tickShift(input: ShiftState, seconds: number): ShiftState {
  const s = structuredClone(input);
  const count = Number.isFinite(seconds) ? Math.min(Math.max(0, Math.floor(seconds)), s.duration - s.time) : 0;
  for (let i = 0; i < count && !s.ended; i++) step(s);
  return s;
}

export function applyShiftAction(input: ShiftState, action: ShiftAction): {state: ShiftState; ok: boolean; message: string} {
  const s = structuredClone(input);
  const fail = (message: string) => ({state: input, ok: false, message});
  if (s.ended) return fail('已经交班，请开始新的一班。');
  if (s.time < s.coordinatorBusyUntil) return fail('正在传达上一项安排，请稍等。');
  const team = action.teamId ? s.teams.find(t => t.id === action.teamId) : s.teams.find(t => t.status === 'idle');
  let message: string, focus: ShiftFocus = 'pickup';
  if (action.id === 'guide' || action.id === 'inspect') {
    if (!team || team.status !== 'idle') return fail('这支队伍尚未返回，不能同时承担另一项任务。');
    const target = action.id === 'inspect' ? 'exit' : action.target ?? 'pickup';
    if (target !== 'pickup' && target !== 'exit') return fail('请选择接人区或出口。');
    team.task = action.id; team.target = target; team.origin = 'base'; team.status = 'travelling'; team.startedAt = s.time; team.returnFromProgress = 0;
    team.arrivesAt = s.time + C.travel[target]; team.finishAt = team.arrivesAt + C.travel.inspection;
    focus = target; message = `${team.id}队出发，前往${target === 'pickup' ? '接人区引导' : action.id === 'inspect' ? '出口核查下游' : '出口引导'}。`; s.coordinatorBusyUntil = s.time + 4;
  } else if (action.id === 'recall') {
    const chosen = action.teamId ? s.teams.find(t => t.id === action.teamId) : s.teams.find(t => t.status === 'working' || t.status === 'travelling');
    if (!chosen || chosen.status === 'idle' || chosen.status === 'returning') return fail('没有可召回的队伍。');
    focus = chosen.target ?? 'pickup'; returnTeam(s, chosen); message = `${chosen.id}队停止当前任务，开始返程；返回后才能再派。`; s.coordinatorBusyUntil = s.time + 4;
  } else if (action.id === 'request') {
    const r = s.request;
    if (r.status !== 'none' && r.status !== 'needs_information') return fail('已有协作请求，请跟进该请求。');
    const report = s.reports.road;
    r.complete = Boolean(report && s.time - report.at <= C.request.freshness);
    r.status = 'submitted'; r.submittedAt ??= s.time; r.updatedAt = s.time; r.nextAt = s.time + C.request.response;
    message = r.complete ? '提交位置与下游现场依据，等待道路方回复。' : '先发简要求助：下游尚无有效核查依据，等待对方回复。';
    r.message = message; s.coordinatorBusyUntil = s.time + 8; focus = 'road';
  } else if (action.id === 'followup') {
    const r = s.request;
    if (r.status === 'none') return fail('先提交协作请求。');
    if (r.lastFollowupAt !== null && s.time - r.lastFollowupAt < C.request.followupCooldown) return fail('刚收到跟进记录，稍后再联系。');
    r.followUps++; r.lastFollowupAt = s.time; r.updatedAt = s.time;
    message = r.status === 'needs_information' ? '对方仍需现场依据，取得报告后请补充提交。' : r.status === 'deferred' ? '道路方确认暂忙；有变化可继续补充，场内服务仍需接续。' : r.status === 'receipt_received' ? '已收到执行回执；可派队取得新的现场观察。' : '已跟进原请求，当前安排未改变；受理不等于现场执行。';
    r.message = message; s.coordinatorBusyUntil = s.time + 5; focus = 'road';
  } else return fail('未识别的安排。');
  s.choices.push(`${stamp(s.time)} ${message}`); tell(s, message, '你的当班安排', focus);
  return {state: s, ok: true, message};
}

export function getShiftView(s: ShiftState): ShiftView {
  return {
    time: s.time, duration: s.duration, ended: s.ended, seed: s.seed,
    teams: s.teams.map(({finishAt, ...t}) => ({...t, progress: t.status === 'idle' ? 0 : t.status === 'working' && t.task === 'guide' ? 1 : Math.max(0, Math.min(1, (s.time - t.startedAt) / Math.max(1, (t.status === 'working' ? finishAt : t.arrivesAt) - t.startedAt)))})),
    queues: {pickup: s.reports.pickup?.count ?? null, exit: s.reports.exit?.count ?? null, road: s.reports.road?.count ?? null},
    roadKnown: Boolean(s.reports.road), request: {status: s.request.status, message: s.request.message, submittedAt: s.request.submittedAt, updatedAt: s.request.updatedAt, followUps: s.request.followUps},
    messages: s.messages.map(m => ({...m})), handover: s.handover ? structuredClone(s.handover) : null,
    passengers: s.world.passengers, boarded: s.world.boarded,
    flows: {...s.world.flows, departed: s.reports.road?.departed ?? null},
    reports: structuredClone(s.reports), coordinatorBusyUntil: s.coordinatorBusyUntil,
  };
}
