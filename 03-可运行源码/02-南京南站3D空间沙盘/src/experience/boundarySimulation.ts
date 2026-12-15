import type {AuthorityFixture, BoundaryAction, BoundaryCommand, BoundaryEvent, BoundaryFixture, BoundaryKnowledge, BoundaryReport, BoundaryRequest, BoundaryResult, BoundarySample, BoundaryTeam, BoundaryView} from './boundaryTypes';

export const BOUNDARY_SCENARIO = {version: 'boundary-02.20261002.1', duration: 480, reportDelay: 8, staleAfter: 60, evidenceFreshness: 180} as const;
type PendingReport = BoundaryReport & {due: number; knowledge?: BoundaryKnowledge};
export interface BoundaryWorld {
  time: number; seed: number; fixture: BoundaryFixture; authorityFixture: AuthorityFixture;
  blocked: boolean; knowledge: BoundaryKnowledge; confirmedAt: number | null; persuaded: boolean;
  waiting: number; generated: number; completed: number; waitSeconds: number; teamSeconds: number;
  inputBudget: number; outputBudget: number; busyUntil: number;
  report: BoundaryReport; pendingReports: PendingReport[]; teams: BoundaryTeam[];
  request: BoundaryRequest; authorityArrived: boolean; authorityActed: boolean; verifiedClear: boolean;
  events: BoundaryEvent[]; commands: BoundaryCommand[]; history: BoundarySample[];
}
const ACTIONS: Record<BoundaryAction, {label: string; detail: string}> = {
  confirm: {label: '核查机器线索', detail: '巡查队到场观察，再回传事实。'},
  persuade: {label: '现场沟通劝导', detail: '请求自愿移开；不处罚、不扣押。'},
  guide: {label: '安排旅客绕行', detail: '服务队到场后，沿教学替代通道引导。'},
  request: {label: '请求有权主体协作', detail: '提交核查与劝导记录，等待对方安排。'},
  follow_up: {label: '跟进原请求', detail: '更新同一记录，不自动增加执法资源。'},
  recheck: {label: '现场复核与回传', detail: '重新观察通道，不以处理反馈代替现场结论。'},
  recall: {label: '撤回绕行服务', detail: '服务停止，队伍返回后才能再派。'},
};
function log(s: BoundaryWorld, kind: BoundaryEvent['kind'], text: string, refs = ['E03']) {
  s.events.push({id: s.events.length + 1, at: s.time, kind, text, refs});
}
function guiding(s: BoundaryWorld) {return s.teams.some(t => t.status === 'guiding');}
function record(s: BoundaryWorld) {
  const sample: BoundarySample = {at: s.time, waiting: s.waiting, roleWaiting: s.report.waiting, observedAt: s.report.at, blocked: s.blocked, guided: guiding(s), request: s.request.status};
  if (s.history.at(-1)?.at === s.time) s.history[s.history.length - 1] = sample;
  else s.history.push(sample);
}
export function createBoundaryWorld(seed = 20261002, fixture: BoundaryFixture = 'refusal', authorityFixture: AuthorityFixture = 'busy'): BoundaryWorld {
  const s: BoundaryWorld = {
    time: 0, seed, fixture, authorityFixture, blocked: fixture !== 'false_alarm', knowledge: 'suspected', confirmedAt: null, persuaded: false,
    waiting: 26, generated: 26, completed: 0, waitSeconds: 0, teamSeconds: 0, inputBudget: 0, outputBudget: 0, busyUntil: 0,
    report: {at: 0, receivedAt: 0, waiting: 26, source: '值守人员初报', text: '到达层外接驳通道出现等待；机器标记一处疑似流动摊点占用，性质尚未确认。'}, pendingReports: [],
    teams: ['巡查队', '服务队'].map(id => ({id, task: null, status: 'idle', startedAt: 0, arrivesAt: 0, finishesAt: 0, progress: 1})) as BoundaryTeam[],
    request: {id: null, status: 'none', submittedAt: null, updatedAt: null, followUps: 0, message: ''},
    authorityArrived: false, authorityActed: false, verifiedClear: false, events: [], commands: [], history: [],
  };
  log(s, 'clue', s.report.text, ['E03', 'E05']); record(s); return s;
}
function queueReport(s: BoundaryWorld, text: string, source: string, knowledge?: BoundaryKnowledge) {
  s.pendingReports.push({at: s.time, receivedAt: s.time + BOUNDARY_SCENARIO.reportDelay, due: s.time + BOUNDARY_SCENARIO.reportDelay, waiting: s.waiting, text, source, knowledge});
}
function step(s: BoundaryWorld) {
  s.time++;
  const phase = (s.seed >>> 0) % 7;
  s.inputBudget += s.time < 330 ? .27 : .16;
  while (s.inputBudget >= 1) {s.inputBudget--; s.generated++; s.waiting++;}
  const rate = s.blocked ? guiding(s) ? .42 : .22 : .65;
  s.outputBudget = Math.min(2, s.outputBudget + rate);
  while (s.outputBudget >= 1 && s.waiting > 0) {s.outputBudget--; s.waiting--; s.completed++;}
  s.waitSeconds += s.waiting;
  for (const t of s.teams) {
    if (t.status !== 'idle') s.teamSeconds++;
    if (t.status === 'travelling' && s.time >= t.arrivesAt) {
      t.status = t.task === 'guide' ? 'guiding' : 'working'; t.startedAt = s.time;
      log(s, 'service', `${t.id}已到场，${t.task === 'guide' ? '开始提供替代通道引导。' : '开始现场作业；结论仍待观察与回传。'}`);
    }
    if (t.status === 'working' && s.time >= t.finishesAt) {
      if (t.task === 'confirm') {
        const falseAlarm = s.fixture === 'false_alarm';
        queueReport(s, falseAlarm ? '现场为旅客行李推车，未发现教学设定中的摊点占用。机器线索已纠正。' : '巡查队确认有流动摊点占用部分通道；只记录事实，尚未认定违法或作出处罚。', '巡查队核查', falseAlarm ? 'false_alarm' : 'occupied');
      } else if (t.task === 'persuade') {
        s.persuaded = true;
        if (s.fixture === 'cooperative') {
          s.blocked = false;
          queueReport(s, '沟通后当事人自愿移开物品。现场通行仍需重新观察。', '巡查队劝导反馈', 'voluntary_clear');
        } else queueReport(s, '当事人未自愿移开；巡查队保持沟通，不采取处罚或扣押措施。', '巡查队劝导反馈', 'awaiting_authority');
      } else if (t.task === 'recheck') {
        const knowledge = !s.blocked ? 'verified_clear' : s.persuaded ? 'awaiting_authority' : 'occupied';
        queueReport(s, s.blocked ? '复核时占用仍在，保留协作请求，继续范围内服务。' : '复核时教学通道已经恢复；现场作业复核不等于各方正式验收。', '巡查队复核', knowledge);
      }
      t.status = 'returning'; t.startedAt = s.time; t.arrivesAt = s.time + 24;
    }
    if (t.status === 'returning' && s.time >= t.arrivesAt) {t.status = 'idle'; t.task = null; log(s, 'service', `${t.id}已返回，可以接新任务。`);}
    t.progress = t.status === 'travelling' || t.status === 'returning' ? Math.min(1, (s.time - t.startedAt) / Math.max(1, t.arrivesAt - t.startedAt)) : 1;
  }
  if (guiding(s) && s.time % 30 === phase) queueReport(s, '服务队回传绕行等待观察；这一服务不移走占用物，也不代替有权主体处置。', '服务队观察');
  const at = s.request.submittedAt;
  if (at !== null) {
    const elapsed = s.time - at;
    if (s.request.status === 'submitted' && elapsed >= 24) {
      s.request.status = 'accepted'; s.request.updatedAt = s.time;
      s.request.message = '已受理现场材料；具体处置由有权主体判断，平台不拥有处罚权。';
      log(s, 'request', s.request.message, ['E05']);
    }
    if (s.authorityFixture === 'available') {
      if (s.request.status === 'accepted' && elapsed >= 50) {
        s.request.status = 'scheduled'; s.request.updatedAt = s.time; s.request.message = '对方已安排到场；目前仍未执行。'; log(s, 'request', s.request.message, ['E05']);
      }
      if (s.request.status === 'scheduled' && elapsed >= 105) {
        s.request.status = 'on_site'; s.authorityArrived = true; s.request.updatedAt = s.time; s.request.message = '有权主体已到场，独立判断与处理；企业继续旅客服务。'; log(s, 'request', s.request.message, ['E05']);
      }
      if (s.authorityArrived && !s.authorityActed && elapsed >= 145) {s.authorityActed = true; s.blocked = false;}
      if (s.request.status === 'on_site' && elapsed >= 158) {
        s.request.status = 'receipt'; s.request.updatedAt = s.time; s.request.message = '收到已处理反馈，尚不能代替企业的现场复核。';
        if (s.knowledge !== 'verified_clear') s.knowledge = 'reported_clear';
        log(s, 'request', s.request.message, ['E05', 'E09']);
      }
    }
  }
  const delivered = s.pendingReports.filter(r => r.due <= s.time);
  s.pendingReports = s.pendingReports.filter(r => r.due > s.time);
  for (const report of delivered) {
    const {due: _, knowledge, ...data} = report;
    // Keep later observations when two reporting chains arrive out of order.
    if (data.at >= s.report.at) s.report = data;
    if (knowledge) {
      s.knowledge = knowledge; s.confirmedAt = data.at;
      if (knowledge === 'verified_clear') s.verifiedClear = true;
    }
    log(s, 'report', report.text, knowledge ? ['E03', 'E05'] : ['E03']);
  }
  if (s.time === 90) log(s, 'clue', '现场咨询增加：旅客希望尽快接驳。核查、服务和协作仍需分别推进。');
  if (s.time % 10 === 0 || s.time === BOUNDARY_SCENARIO.duration) record(s);
}
export function advanceBoundary(input: BoundaryWorld, seconds: number): BoundaryWorld {
  const s = structuredClone(input);
  for (let i = 0, n = Math.max(0, Math.floor(seconds)); i < n && s.time < BOUNDARY_SCENARIO.duration; i++) step(s);
  return s;
}
export function validateBoundaryAction(s: BoundaryWorld, id: BoundaryAction): {ok: boolean; reason: string} {
  if (!Object.hasOwn(ACTIONS, id)) return {ok: false, reason: '该行动不属于运营服务权限；本关不提供处罚、扣押或强制清场。'};
  if (s.time >= BOUNDARY_SCENARIO.duration) return {ok: false, reason: '本轮已结束，请复盘或重演。'};
  if (s.time < s.busyUntil) return {ok: false, reason: '协调员正在传递当前任务，请稍候。'};
  const patrol = s.teams[0], service = s.teams[1];
  if (['confirm', 'persuade', 'recheck'].includes(id) && patrol.status !== 'idle') return {ok: false, reason: '巡查队尚未返回，不能同时承接另一个现场任务。'};
  if (id === 'confirm' && s.knowledge !== 'suspected') return {ok: false, reason: '已有人工核查，请按现场状态安排劝导或复核。'};
  if (id === 'persuade' && (s.knowledge !== 'occupied' || s.persuaded)) return {ok: false, reason: '需要确认占用事实；已有劝导记录时不要重复派同一任务。'};
  if (id === 'guide' && service.status !== 'idle') return {ok: false, reason: '服务队正在执行或返回；引导需要真实的空闲队伍。'};
  if (id === 'request') {
    if (s.request.id) return {ok: false, reason: '已有协作记录，请跟进原请求，不重复派单。'};
    if (s.knowledge !== 'awaiting_authority') return {ok: false, reason: '先核查事实并取得无效劝导记录；机器线索本身不是执法结论。'};
    if (s.confirmedAt === null || s.time - s.confirmedAt > BOUNDARY_SCENARIO.evidenceFreshness) return {ok: false, reason: '现场依据已超过教学时效，请复核后提交。'};
  }
  if (id === 'follow_up' && (!s.request.id || s.request.status === 'receipt' || s.time - (s.request.updatedAt ?? 0) < 60)) return {ok: false, reason: s.request.status === 'receipt' ? '已收到处理反馈，应安排现场复核。' : '跟进需要原请求，且距上次更新至少一分钟。'};
  if (id === 'recheck' && ['suspected', 'false_alarm'].includes(s.knowledge)) return {ok: false, reason: '疑似线索应先核查；已纠正误报不需按占用事件重复处理。'};
  if (id === 'recall' && service.status !== 'guiding') return {ok: false, reason: '尚无正在执行的绕行服务可撤回。'};
  return {ok: true, reason: ACTIONS[id].detail};
}
export function applyBoundaryAction(input: BoundaryWorld, id: BoundaryAction): {state: BoundaryWorld; result: {ok: boolean; reason: string}} {
  const result = validateBoundaryAction(input, id);
  if (!result.ok) return {state: input, result};
  const s = structuredClone(input); s.commands.push({id, at: s.time}); s.busyUntil = s.time + 6;
  if (['confirm', 'persuade', 'recheck', 'guide'].includes(id)) {
    const t = s.teams[id === 'guide' ? 1 : 0];
    const travel = id === 'confirm' ? 40 : id === 'persuade' ? 18 : 30;
    t.task = id as BoundaryTeam['task']; t.status = 'travelling'; t.startedAt = s.time; t.arrivesAt = s.time + travel;
    t.finishesAt = t.arrivesAt + (id === 'persuade' ? 30 : id === 'confirm' ? 18 : 16); t.progress = 0;
    log(s, 'dispatch', `${t.id}接单：${ACTIONS[id].label}。预计 T+${Math.floor(t.arrivesAt / 60).toString().padStart(2, '0')}:${(t.arrivesAt % 60).toString().padStart(2, '0')} 到场。`);
  } else if (id === 'recall') {
    const t = s.teams[1]; t.status = 'returning'; t.startedAt = s.time; t.arrivesAt = s.time + 24; t.progress = 0;
    log(s, 'service', '绕行引导已停止，服务队返回途中；通道情况仍以核查记录为准。');
  } else if (id === 'request') {
    s.request = {id: 'S02-REQ-001', status: 'submitted', submittedAt: s.time, updatedAt: s.time, followUps: 0, message: '已提交事实核查、无效劝导与现场服务记录；等待有权主体响应。'};
    s.busyUntil = s.time + 12; log(s, 'request', s.request.message, ['E05']);
  } else {
    s.request.followUps++; s.request.updatedAt = s.time; s.busyUntil = s.time + 8;
    s.request.message = s.authorityFixture === 'busy' ? '对方本轮仍受任务安排约束，尚未开始执行；企业继续范围内服务。' : '已更新原请求，仍按对方已有安排推进；跟进不加速既定到场时间。';
    log(s, 'request', s.request.message, ['E05']);
  }
  record(s); return {state: s, result: {ok: true, reason: s.events.at(-1)!.text}};
}
function result(s: BoundaryWorld): BoundaryResult {
  const corrected = s.knowledge === 'false_alarm';
  const improvementReported = ['voluntary_clear', 'reported_clear'].includes(s.knowledge);
  const title = corrected ? '误报被纠正，未启动强制处置' : s.verifiedClear ? '现场已经复核，权责分别留痕' : improvementReported ? '收到改善信息，仍待现场复核' : !s.blocked ? '事后记录未见占用，角色尚未确认' : guiding(s) ? '服务有所缓解，占用仍待协作' : '问题尚未闭环，保留事实与待办';
  return {title, summary: '分别查看事实确认、旅客服务、协作执行和复核，不用一个总分替代治理结果。',
    reasons: [s.confirmedAt === null ? '本轮未收到人工核查结论，不能把机器判断当成事实。' : `最近一次人工事件观察发生于 T+${s.confirmedAt} 秒。`,
      corrected ? '现场确认对象为旅客行李推车；误报纠正保留在记录中。' : s.fixture === 'cooperative' && s.persuaded ? '当事人自愿移开，不是企业强制清场。' : s.authorityActed ? '通道恢复发生在有权主体到场处理之后；平台未获得新权限。' : '无效劝导、请求受理和请求跟进均未自动移走占用物。',
      `累计 ${s.completed} 人通过教学通道；仍有 ${s.waiting} 人等待。`, 'T+05:30后教学合成输入减少；这部分变化不是平台贡献。'],
    pending: [...(s.blocked ? [s.knowledge === 'suspected' ? '事后记录显示占用仍在；当时仍需先核查事实，再安排相应行动。' : '占用仍在，需要依现场依据请求或跟进有权主体，并维持范围内服务。'] : []),
      ...(s.knowledge === 'suspected' ? ['机器线索尚未人工核查，事件性质未确认。'] : !corrected && !s.verifiedClear ? ['未取得通道恢复的现场复核。'] : []),
      ...(s.waiting > 0 ? [`仍有 ${s.waiting} 人等待接驳。`] : []), '本关没有确认正式验收、违法认定或处罚结果；真实位置和属地归口需另行核验。'],
    completed: s.completed, waitMinutes: Math.round(s.waitSeconds / 60), teamMinutes: Math.round(s.teamSeconds / 60),
    history: structuredClone(s.history), events: structuredClone(s.events), commands: structuredClone(s.commands),
    questions: ['机器发现线索后，哪些环节仍需要人的判断？误报纠正应如何计入工作成果？', '无效劝导后，继续绕行服务与等待有权主体各有什么成本？', '请求受理、到场处理、现场复核与正式验收，分别能证明什么？'],
  };
}
export function getBoundaryView(s: BoundaryWorld): BoundaryView {
  const primary: BoundaryAction[] = s.knowledge === 'suspected' ? ['confirm', 'guide', 'request'] : s.knowledge === 'occupied' ? ['persuade', 'guide', 'recheck'] : ['voluntary_clear', 'reported_clear', 'verified_clear', 'false_alarm'].includes(s.knowledge) ? ['recheck', 'guide', 'recall'] : ['request', 'guide', 'follow_up'];
  return {time: s.time, duration: BOUNDARY_SCENARIO.duration, ended: s.time >= BOUNDARY_SCENARIO.duration, seed: s.seed, fixture: s.fixture, authorityFixture: s.authorityFixture,
    knowledge: s.knowledge, report: {...s.report}, stale: s.time - s.report.at > BOUNDARY_SCENARIO.staleAfter,
    teams: structuredClone(s.teams), request: {...s.request}, events: s.events.slice(-40),
    actions: Object.entries(ACTIONS).map(([id, d]) => {const check = validateBoundaryAction(s, id as BoundaryAction); return {id: id as BoundaryAction, ...d, enabled: check.ok, reason: check.reason};}), primary,
    briefing: '核实通道线索，维持旅客接驳；需要处置时向有权主体提供依据。', authority: '企业可核查、劝导、引导和上报；不提供处罚、扣押或强制清场。', busyUntil: s.busyUntil,
    result: s.time >= BOUNDARY_SCENARIO.duration ? result(s) : null};
}
export function replayBoundary(seed: number, fixture: BoundaryFixture, authority: AuthorityFixture, commands: BoundaryCommand[], until = BOUNDARY_SCENARIO.duration) {
  let s = createBoundaryWorld(seed, fixture, authority);
  for (const command of commands) {
    if (command.at > until) break;
    s = advanceBoundary(s, command.at - s.time);
    const next = applyBoundaryAction(s, command.id);
    if (!next.result.ok) throw new Error(`Invalid S02 replay: ${command.id}@${command.at}`);
    s = next.state;
  }
  return advanceBoundary(s, until - s.time);
}
