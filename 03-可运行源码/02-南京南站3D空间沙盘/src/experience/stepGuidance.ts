import type {RoleView, ActionId} from './types';
import type {BoundaryView, BoundaryAction} from './boundaryTypes';
import type {ScenarioId} from './sessionConfig';

export interface WorkStep {title: string; description: string}
export const WORK_STEPS: Record<ScenarioId, WorkStep[]> = {
  'parking-01': [
    {title: '核查堵点', description: '派队观察出口与下游道路，先弄清哪里在排队。'},
    {title: '安排接人服务', description: '调队引导旅客与司机；人员到场后才开始服务。'},
    {title: '联系道路方', description: '带上现场依据提出请求，场内派单不能指挥公共道路。'},
    {title: '跟进执行', description: '看对方是否实际行动；等待期间继续安排场内服务。'},
    {title: '复核与复盘', description: '重新看出口变化，分别记录改善、压力转移和未完成事项。'},
  ],
  'boundary-02': [
    {title: '核查线索', description: '派巡查队到场；机器标记可能有误，不能直接认定占用。'},
    {title: '服务与劝导', description: '服务队引导旅客，确认占用后由巡查队沟通劝导。'},
    {title: '必要时请求协作', description: '劝导无效时提交依据；企业不能自行处罚或扣物。'},
    {title: '等待与跟进', description: '由有权主体判断并安排处置，企业继续旅客服务。'},
    {title: '复核与复盘', description: '核对通道是否恢复；误报要纠正，处理反馈也要复核。'},
  ],
};
export interface StepGuidance<A extends string = string> {
  step: number;
  title: string;
  situation: string;
  next: string;
  tension: string;
  activeIds: string[];
  statuses: Record<string, string>;
  primary: A[];
}

// Guidance uses only delivered role information, never the hidden fixture or world state.
export function parkingGuidance(view: RoleView): StepGuidance<ActionId> {
  const guiding = view.teams.some(team => team.status === 'guiding');
  const guideTask = view.teams.find(team => team.task === 'guide' && team.status !== 'idle');
  const inspecting = view.teams.find(team => team.task === 'inspect' && team.status !== 'idle');
  const verifying = view.teams.find(team => team.task === 'verify' && team.status !== 'idle');
  const request = view.request.status;
  const requestReady = view.actions.find(action => action.id === 'request')?.enabled;
  const requestAction: ActionId = request === 'none' ? requestReady ? 'request' : 'brief_request'
    : request === 'needs_information' && requestReady ? 'request' : 'follow_up';
  const guide: StepGuidance<ActionId> = {
    step: 0, title: '先核实堵在哪里',
    situation: '出口与下游情况尚未核实，不能只看接人区就判断全局。',
    next: '可派队核查，也可同时安排另一队接人引导。',
    tension: '旅客想尽快接上车，司机想尽快进出；两支队伍要在核查和服务之间分配。',
    activeIds: ['platform', 'teams', 'passengers', 'drivers'],
    statuses: {
      platform: view.coordinatorBusyUntil > view.time ? '正在传递任务' : '可安排场内服务',
      teams: `${view.teams.filter(team => team.status === 'idle').length} 支可调度`,
      passengers: view.passengerWaiting === null ? '等待人数待核' : `最近所见 ${view.passengerWaiting} 人等待`,
      drivers: view.queues.exit.count === null ? '出口情况待核' : `出口最近所见 ${view.queues.exit.count} 辆`,
      authority: '尚未联系',
    },
    primary: ['inspect', 'guide', requestAction],
  };
  if (request !== 'none') {
    guide.statuses.authority = {submitted: '收到请求，待回应', needs_information: '需要补充依据', accepted: '受理，待安排',
      deferred: '暂不能执行', scheduled: '已安排，未执行', executing: '正在执行', receipt_received: '已反馈，待复核', verified: '已回传现场复核'}[request];
    guide.activeIds = ['platform', 'authority', 'passengers', 'drivers'];
    guide.tension = '场内希望尽快疏通，道路方还要顾及外围车流和其他任务；受理不等于能立即执行。';
    guide.step = 3;
    guide.title = {submitted: '请求已发出，等待道路方回应', needs_information: '补齐道路方需要的现场依据',
      accepted: '道路方已受理，尚未安排执行', deferred: '道路方暂不能执行，场内服务继续',
      scheduled: '道路方已安排，等待开始执行', executing: '道路方正在执行，继续观察出口',
      receipt_received: '收到回执，还要看出口变化', verified: '现场复核已回传，仍需观察'}[request];
    guide.situation = view.request.message;
    guide.next = '继续场内服务，有新情况再更新原请求；不要把等待当成道路已经恢复。';
    if (request === 'needs_information') {
      guide.step = 2; guide.title = '补齐道路方需要的现场依据';
      guide.next = requestReady ? '已有可用报告，可补充完整请求；也可继续安排接人引导。'
        : inspecting ? '核查队正在执行，等带时间的报告回传后补充请求。' : '重新核查出口与下游，再补充同一请求。';
    }
    if (request === 'receipt_received' || request === 'verified') {
      guide.step = 4; guide.title = request === 'verified' ? '现场复核已回传，仍需观察' : '收到回执，还要看出口变化';
      guide.next = request === 'verified' ? '继续观察不同位置的等待；现场复核不代表各方已正式验收。'
        : verifying ? '复核队正在执行，等新观察回传；回执不能代替通行结果。' : '安排现场复核，核对出口与道路是否改善。';
      guide.primary = ['verify', 'guide', 'inspect'];
    }
  } else if (view.queues.road.count !== null && view.queues.exit.count !== null) {
    guide.step = guiding ? 2 : 1;
    guide.title = guiding ? '服务已到场，考虑道路协作' : '有了现场报告，安排下一步';
    guide.situation = `最近收到的观察：出口 ${view.queues.exit.count} 辆、下游观察段 ${view.queues.road.count} 辆等待${view.queues.road.stale || view.queues.exit.stale ? '；这是旧观察，不是实时全景' : ''}。`;
    guide.next = requestReady ? '可继续引导，也可附报告请求道路协作；两者解决的不是同一段问题。' : '报告需更新后才能完整请求，也可先发简要求助。';
    guide.tension = '接人速度提高后，出口仍可能积压；司机进得快，不一定离场快。';
  } else if (inspecting) {
    guide.title = inspecting.status === 'returning' ? '核查报告正在回传' : '核查队正在执行任务';
    guide.situation = inspecting.status === 'returning' ? '队伍已完成现场观察，尚未收到的内容仍保留未知。' : '队伍需要行程与观察时间，现在还没有新的核查结论。';
    guide.next = '等待报告，同时可安排空闲队伍提供接人服务。';
  } else if (guiding) {
    guide.step = 1; guide.title = '接人引导在进行，道路仍待核';
    guide.situation = '引导人员已到场，服务改善不自动改变道路容量。';
    guide.next = '可以派另一队核查出口，避免只看接人区判断全局。';
  } else if (guideTask) {
    guide.step = 1;
    guide.title = guideTask.status === 'returning' ? '引导已中止，队伍正在返回' : '引导队已接单，尚未到场';
    guide.situation = guideTask.status === 'returning' ? '引导服务已停止，队伍返回后才可再次安排。' : '队伍正在前往接人点，接单本身尚未增加现场服务能力。';
    guide.next = '可安排另一队核查出口；服务与信息核实分别推进。';
  }
  return view.ended ? {...guide, step: 4, title: '本轮结束，分别看各方结果',
    situation: '运行记录已结束，局部改善、道路执行和未完成事项要分开判断。',
    next: '复盘旅客等待、车辆排队与协作记录，再决定重试或进入另一关。', primary: []} : guide;
}

export function boundaryGuidance(view: BoundaryView): StepGuidance<BoundaryAction> {
  const patrol = view.teams.find(team => team.id === '巡查队')!;
  const service = view.teams.find(team => team.id === '服务队')!;
  const knowledge = view.knowledge, request = view.request.status;
  const requestAction = view.actions.find(action => action.id === 'request')!;
  const guide: StepGuidance<BoundaryAction> = {
    step: 0, title: '先查清通道线索',
    situation: '只有疑似线索，尚无人工占用结论。',
    next: '可派巡查队核查，同时安排服务队引导旅客。',
    tension: '旅客希望通道畅通，当事人不能仅因机器标记就被处置；事实核查和旅客服务都需要人。',
    activeIds: ['platform', 'teams', 'passengers', 'party'],
    statuses: {platform: view.busyUntil > view.time ? '正在传递任务' : '可组织服务',
      teams: `巡查${patrol.status === 'idle' ? '可调度' : '执行中'} · 服务${service.status === 'idle' ? '可调度' : '执行中'}`,
      passengers: `最近所见 ${view.report.waiting} 人等待`,
      party: {suspected: '线索待核，不作认定', false_alarm: '机器误报已纠正', occupied: '确认占用，等待沟通',
        awaiting_authority: '劝导未奏效', voluntary_clear: '已自愿移开，待复核', reported_clear: '已收到改善反馈', verified_clear: '现场复核已回传'}[knowledge],
      authority: {none: '尚未请求', submitted: '已提交，待回应', accepted: '已受理，待安排', scheduled: '已安排，未到场', on_site: '到场独立处理', receipt: '已收到处理反馈'}[request]},
    primary: ['confirm', 'guide', 'request'],
  };
  const finish = () => view.ended ? {...guide, step: 4, title: '本轮结束，区分服务与处置',
    situation: '运行已结束。事实确认、旅客服务和外部处置需要分别看记录。',
    next: '复盘哪些问题已核清、哪些得到改善、哪些还需协作。', primary: []} : guide;
  if (knowledge === 'suspected') {
    if (patrol.task === 'confirm' && patrol.status !== 'idle') {
      guide.title = patrol.status === 'returning' ? '核查报告正在回传' : '巡查队正在核查';
      guide.situation = '人工结论尚未收到，不把画面中的道具当成已核实事实。';
      guide.next = '等报告回传；等待期间仍可安排服务队引导。';
    } else if (service.task === 'guide' && service.status !== 'idle') {
      guide.title = service.status === 'guiding' ? '旅客引导已到场，线索仍待核' : service.status === 'returning' ? '服务队正在返回，线索仍待核' : '服务队已出发，线索仍待核';
      guide.situation = '服务安排不产生占用结论；机器标记仍需巡查队到场核查。';
      guide.next = '可派巡查队核查，不能从等待人数或画面推定当事人违法。';
    }
    return finish();
  }
  if (knowledge === 'false_alarm') {
    Object.assign(guide, {step: 4, title: '误报已纠正，不升级处置',
    situation: '人工报告未发现本关设定的摊点占用。', next: '不再按占用事件请求处置；仍可关注旅客通行与服务需求。',
    tension: '及时纠正误报保护当事人，也让有限人员回到实际服务需求。',
    statuses: {...guide.statuses, authority: request === 'none' ? '无需按占用请求' : guide.statuses.authority}, primary: ['guide', 'recall', 'request']});
    return finish();
  }
  if (knowledge === 'occupied') {
    guide.step = 1; guide.title = patrol.task === 'persuade' && patrol.status !== 'idle' ? '巡查队正在沟通劝导' : '确认占用后，沟通并维持服务';
    guide.situation = '已确认通道部分被占用；这是现场事实，不是违法或处罚结论。';
    guide.next = '巡查队可劝导当事人，服务队可引导旅客；两队职责分别推进。';
    guide.statuses.party = '确认占用，等待沟通';
    if (patrol.task === 'persuade' && patrol.status !== 'idle') {
      guide.title = patrol.status === 'travelling' ? '巡查队已接单，正在前往劝导' : patrol.status === 'returning' ? '劝导结果正在回传' : '巡查队正在沟通劝导';
      guide.situation = patrol.status === 'returning' ? '现场沟通已结束，协调员还未收到当事人的回应。' : '已确认占用事实，队伍按任务开展沟通；尚无劝导结果。';
      guide.next = '等沟通结果回传，服务队可独立维持旅客通行。';
      guide.statuses.party = patrol.status === 'travelling' ? '等待现场沟通' : '劝导结果待回传';
    }
    guide.primary = ['persuade', 'guide', 'recheck'];
    return finish();
  }
  if (knowledge === 'voluntary_clear' || knowledge === 'reported_clear' || knowledge === 'verified_clear') {
    guide.step = 4; guide.title = knowledge === 'verified_clear' ? '现场复核已回传' : '已有改善反馈，还要现场复核';
    guide.situation = knowledge === 'voluntary_clear' ? '当事人已自愿移开物品，没有发生企业强制处置。' : knowledge === 'reported_clear' ? '已收到处理反馈，现场通行仍需独立核对。' : '最近复核报告显示教学通道恢复；不等于各方正式验收。';
    guide.next = knowledge === 'verified_clear' ? '继续关注旅客通行，并在本轮结束时保留依据与待办。' : patrol.task === 'recheck' && patrol.status !== 'idle' ? '巡查队正在复核，等新报告回传；服务队仍可继续引导。' : '安排巡查队复核通道，分别观察占用和旅客等待。';
    guide.tension = '当事人配合或部门反馈，不能代替旅客实际通行和独立复核。';
    guide.activeIds = ['party', 'teams', 'passengers', ...(request === 'none' ? [] : ['authority'])];
    guide.primary = ['recheck', 'guide', 'recall'];
  } else if (request === 'none') {
    guide.step = 2; guide.title = '劝导未奏效，需要外部协作';
    guide.situation = '企业人员没有自行处罚、扣押或强制清场的权限。';
    guide.next = !requestAction.enabled && requestAction.reason.includes('时效') ? '现场依据已过时，先复核再提交；旅客服务可以继续。' : '可提交核查和劝导记录，请有权主体判断并安排处置。';
    guide.tension = '旅客希望迅速恢复通行，平台能组织服务，却不能替有权部门作出处置决定。';
    guide.activeIds = ['platform', 'party', 'authority', 'passengers'];
    guide.primary = !requestAction.enabled && requestAction.reason.includes('时效') ? ['recheck', 'guide', 'request'] : ['request', 'guide', 'recheck'];
  } else {
    guide.step = 3; guide.title = request === 'on_site' ? '有权主体已到场，独立处理' : request === 'submitted' ? '协作请求已提交，等待回应'
      : request === 'accepted' ? '有权主体已受理，尚未到场' : '已安排到场，旅客服务继续';
    guide.situation = view.request.message;
    guide.next = '继续旅客引导，有新情况按原请求跟进；受理和安排均不等于通道已恢复。';
    guide.tension = '有权主体按自身任务安排处置，企业承担等待期间的旅客服务；双方不是上下级派单关系。';
    guide.activeIds = ['platform', 'authority', 'passengers'];
    guide.primary = ['follow_up', 'guide', 'recheck'];
  }
  return finish();
}
