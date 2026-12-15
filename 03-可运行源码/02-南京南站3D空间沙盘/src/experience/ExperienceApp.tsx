import { Component, Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, ChevronUp, CircleAlert,
  Clock3, DoorOpen, Eye, Flag, Gauge, Info, List, LoaderCircle, MapPin, Maximize,
  MessageSquare, Minimize, Pause, Play, Radio, RotateCcw, Route, Send, Settings2,
  SkipForward, TrainFront, Undo2, Users, Volume2, VolumeX, Waypoints, X,
  type LucideIcon,
} from 'lucide-react';
import ExperienceScene from './ExperienceScene';
import useExperience from './useExperience';
import ScenarioSelect from './ScenarioSelect';
import DebriefExport from './DebriefExport';
import SessionFinish from './SessionFinish';
import LeaveRun from './LeaveRun';
import StepGuide, {WorkProcess} from './StepGuide';
import {parkingGuidance} from './stepGuidance';
import StakeholderPanel from './StakeholderPanel';
import {ParkingStakeholderResults} from './StakeholderResults';
import {ScenarioDesignNotes, ScenarioProgress} from './ScenarioStory';
import {TeachingReflection} from './TeachingFocus';
import {getMission, type ExperienceSessionProps, type ScenarioId} from './sessionConfig';
import {
  formatTime, QUEUE_LABELS, REQUEST_LABELS, TEAM_LABELS,
  type ActionAvailability, type ActionId, type Debrief, type ExperienceController,
  type ExperienceEvent, type FixtureId, type FocusId, type HistoryPoint, type QueueId, type RoleHistoryPoint, type RoleView, type TeamId,
} from './types';
import './experience.css';

const LOCATIONS: { id: FocusId; label: string; icon: LucideIcon }[] = [
  { id: 'hub', label: '全站', icon: TrainFront },
  { id: 'arrival', label: '到达', icon: ArrowDownToLine },
  { id: 'entry', label: '入口', icon: DoorOpen },
  { id: 'pickup', label: '接人', icon: Users },
  { id: 'exit', label: '出口', icon: Route },
  { id: 'road', label: '道路', icon: Waypoints },
];
const FOCUS_TITLES: Record<FocusId, string> = {
  hub: getMission('parking-01').title, arrival: '到达层 · 步行接驳', entry: '场内入口 · 入库等待',
  pickup: '任务段 A · 接人区域', exit: '车库出口 · 汇入观察点', road: '下游道路 · 协作范围',
};
const FOCUS_QUEUES: Record<FocusId, QueueId[]> = {
  hub: ['pickup', 'exit'], arrival: [], entry: ['outside', 'pickup'],
  pickup: ['pickup'], exit: ['exit', 'road'], road: ['road', 'exit'],
};
const ACTION_ICONS: Record<ActionId, LucideIcon> = {
  inspect: Eye, guide: Users, entry_slow: Gauge, entry_fast: Gauge,
  request: Send, brief_request: MessageSquare, follow_up: Radio, verify: Check, recall: Undo2,
};
const ACTION_NAMES: Record<ActionId, string> = {
  inspect: '现场核查', guide: '接人引导', entry_slow: '放缓入口', entry_fast: '加快入口',
  request: '完整协同请求', brief_request: '简要协同请求', follow_up: '请求跟进', verify: '现场复核', recall: '召回队伍',
};
const EVIDENCE = [
  { id: 'E01', title: '服务整合', location: '印刷 p10 附近 · 20260131A', text: '合同内已承接的事务可统一组织执行，内部派单不凭空增加外部审批。' },
  { id: 'E02', title: '产权混合', location: '印刷 p11 附近', text: '企业可按政府要求配合开闸；这不等于拥有公共道路交通指挥权。' },
  { id: 'E03', title: '运营集成与现场校验', location: '印刷 p12–22', text: '信息归集、任务编排、接单到场、人工核查与回传分别发生，机器线索不能代替现场结论。' },
  { id: 'E04', title: '停车场里的博弈', location: '印刷 p23–24 · 20251022C', text: '部分场内运营与外围道路指挥分属不同主体，沟通、反馈和执行是不同状态。' },
  { id: 'E05', title: '云城队长的禁区', location: '印刷 p23', text: '现场队伍可以核查、劝导、上报；无权自行处罚或强制执法。' },
  { id: 'E06', title: '物业服务的壁垒', location: '20251022E · 正文表 5', text: '资产、运营与管养关系需分别核对，相邻资源不能直接调用，长期合同谈判不能在几分钟内完成。' },
  { id: 'E07', title: '数据融通的制度壁垒', location: '印刷 p25–26 · 20251022B/C/D', text: '案例叙述中铁路实时客流与延误信息未接入企业平台；计划、人工通报和实际运行数据需区分。' },
  { id: 'E08', title: '跨部门流程再造', location: '印刷 p26 · 20250122B', text: '雨花台、江宁两套协调链需要时间和人力投入，协调能力不是无限资源。' },
  { id: 'E09', title: '标准与考核', location: '印刷 p27', text: '作业完成、各方验收和整体缓解分别记录，不能用一个总分替代。' },
  { id: 'E10', title: '历史与权责边界', location: '脚注 5 · 正文表 1 · 附录表 7', text: '三区交界历史背景与两区运营叙述需区分，历史职责不自动成为现行授权；区位色块不决定权限。' },
];
const CHAPTERS = [
  { title: '事情发生在哪里', text: '南京南站连接铁路、地铁、停车和城市道路。旅客的行程连续，服务与管理由多个主体分别承担。我们从车库的一条现场报告进入。' },
  { title: '先处理哪里', text: '看到出口慢，还不能确定堵在哪里。先核查、先安排接人引导，或在许可条件下调整入口，各有时间和人员成本。' },
  { title: '平台让哪一段动起来', text: '已承接的服务可以进入统一的任务流程。队伍需要到场，现场需要回传；接人区的作业与出口通行要分别观察。' },
  { title: '已经请求，为什么还在等待', text: '请求走出企业服务范围，道路方也要评估自己的任务和资源。平台能把请求说清楚，执行与恢复仍需分别确认。' },
  { title: '没有完全恢复时，还能做什么', text: '继续提供范围内的服务，更新现场观察，按约定跟进。把仍需其他主体处理的事项讲清楚，并保留在记录中。' },
  { title: '把结果与依据放在一起', text: '把队列变化、任务执行与协作状态放到同一时间轴。分清已经改善的部分、仍未完成的部分，以及当时尚不知道的信息。' },
];
const OUTCOMES: { id: Debrief['outcome']; title: string; text: string }[] = [
  { id: 'BR1', title: '整体持续缓解', text: '多个节点在判定窗口持续改善。需求回落也可能促成缓解，不能自动归因于平台或协作。' },
  { id: 'BR2', title: '局部改善，约束持续', text: '场内服务改善，但出口或道路仍受限。已执行的任务与仍需协作的事项分别记录。' },
  { id: 'BR3', title: '压力转移', text: '局部改善伴随其他节点积压，须由流量与存储记录支持；两条曲线反向变化本身不是因果证据。' },
  { id: 'BR4', title: '风险、恶化或尚未完成', text: '可能涉及风险、混合结果或证据不足。具体原因由本轮记录说明，不统一归责于玩家。' },
];
type ModalKind = 'sources' | 'settings' | 'debrief' | 'leave' | 'actors' | 'story' | null;

function stationSpaceUrl() {
  if (/^https?:$/.test(window.location.protocol)) return new URL('app.html?view=finale', window.location.href).href;
  const url = new URL(window.location.href);
  url.searchParams.set('view', 'finale');
  url.hash = 'finale';
  return url.href;
}

class ExperienceBoundary extends Component<{ children: ReactNode; onRetry?: () => void; onError?: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError?.(); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="experience-failure" role="alert">
      <CircleAlert size={30} aria-hidden="true" />
      <h2>现场暂未载入</h2>
      <p>本次加载没有完成，请重新载入现场。</p>
      <button className="experience-command" onClick={() => {
        if (this.props.onRetry) { this.setState({ failed: false }); this.props.onRetry(); }
        else window.location.reload();
      }}><RotateCcw size={17} aria-hidden="true" />重新载入</button>
    </div>;
  }
}

function IconButton({ label, icon: Icon, onClick, pressed, disabled = false }: {
  label: string; icon: LucideIcon; onClick: () => void; pressed?: boolean; disabled?: boolean;
}) {
  return <button type="button" className="experience-icon" aria-label={label} title={label}
    aria-pressed={pressed} disabled={disabled} onClick={onClick}>
    <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
    <span className="experience-tooltip" role="tooltip">{label}</span>
  </button>;
}

function Modal({ title, eyebrow, children, onClose, wide = false }: {
  title: string; eyebrow: string; children: ReactNode; onClose: () => void; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    return () => { dialog?.close(); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={ref} className={`experience-modal${wide ? ' experience-modal-wide' : ''}`}
    aria-labelledby="experience-modal-title" onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) {
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
    } }}>
    <header className="experience-modal-header">
      <div><span className="experience-eyebrow">{eyebrow}</span><h2 id="experience-modal-title">{title}</h2></div>
      <IconButton label="关闭" icon={X} onClick={onClose} />
    </header>
    <div className="experience-modal-body">{children}</div>
  </dialog>;
}

function Observation({ queue, view }: { queue: QueueId; view: Pick<RoleView, 'queues'> }) {
  const observation = view.queues[queue];
  return <div className="experience-observation" data-queue={queue} data-stale={observation.stale} data-unknown={observation.count === null}>
    <div className="experience-observation-value"><span>{QUEUE_LABELS[queue]}</span>
      <strong>{observation.count === null ? '待核实' : <>{observation.count}<small>辆</small></>}</strong>
    </div>
    {observation.count === null ? <p>尚无有效现场报告</p> : <p>{observation.source || '现场报告'}{observation.stale && <b> · 旧观察</b>}</p>}
    <div className="experience-report-times">
      <span title="观察时刻，相对本轮起点">观察 {observation.observedAt === null ? '未记录' : formatTime(observation.observedAt)}</span>
      <span title="收到时刻，相对本轮起点">收到 {observation.receivedAt === null ? '未记录' : formatTime(observation.receivedAt)}</span>
    </div>
  </div>;
}

function ActionButton({ action, act, compact = false }: {
  action: ActionAvailability | undefined; act: (id: ActionId) => void; compact?: boolean;
}) {
  const reasonId = useId();
  if (!action) return null;
  const Icon = ACTION_ICONS[action.id];
  return <div className={compact ? 'experience-action-wrap experience-action-compact' : 'experience-action-wrap'}>
    <button type="button" className="experience-action" data-action={action.id} data-kind={action.kind} disabled={!action.enabled}
      title={action.enabled ? action.detail : action.reason} aria-describedby={reasonId} onClick={() => act(action.id)}>
      <Icon size={18} aria-hidden="true" /><span>{action.label}</span><ArrowRight size={15} aria-hidden="true" />
    </button>
    <p id={reasonId}>{action.enabled ? action.detail : action.reason || '当前不可执行'}</p>
  </div>;
}

function EventList({ events, select, sources, concise = false }: {
  events: ExperienceEvent[]; select?: (focus: FocusId) => void; sources?: (id?: string) => void; concise?: boolean;
}) {
  return <ol className={`experience-events${concise ? ' experience-events-concise' : ''}`}>
    {events.map(event => <li key={event.id}>
      <time>T+{formatTime(event.at)}</time>
      <div>{select ? <button type="button" className="experience-event-text" onClick={() => select(event.focus)}>{event.text}</button> : <p>{event.text}</p>}
        {!concise && sources && event.evidenceRefs.length > 0 && <div className="experience-evidence-refs">
          {event.evidenceRefs.map(id => <button type="button" key={id} onClick={() => sources(id)}><BookOpen size={12} aria-hidden="true" />{id}</button>)}
        </div>}
      </div>
    </li>)}
    {events.length === 0 && <li className="experience-empty">这个时段暂无已记录事件。</li>}
  </ol>;
}

const SERIES: { key: QueueId; color: string; dash?: string }[] = [
  { key: 'outside', color: '#276449' }, { key: 'pickup', color: '#947014', dash: '7 3' },
  { key: 'exit', color: '#b1453b', dash: '3 3' }, { key: 'road', color: '#4b6574', dash: '10 3 2 3' },
];

function HistoryChart({ history, at }: { history: HistoryPoint[]; at: number }) {
  const [visible, setVisible] = useState<QueueId[]>(SERIES.map(series => series.key));
  const chartRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(760);
  const hasHistory = history.length > 0;
  useEffect(() => {
    const node = chartRef.current;
    if (!node) return;
    const measure = () => setWidth(Math.max(240, Math.floor(node.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasHistory]);
  if (history.length === 0) return <p className="experience-empty">本轮未保留队列曲线。</p>;
  const height = 225, left = 35, right = 18, top = 20, bottom = 35;
  const end = Math.max(1, history[history.length - 1].at);
  const max = Math.max(5, ...history.flatMap(point => SERIES.map(series => point[series.key])));
  const ceiling = Math.ceil(max / 5) * 5;
  const x = (seconds: number) => left + seconds / end * (width - left - right);
  const y = (count: number) => height - bottom - count / ceiling * (height - top - bottom);
  return <div ref={chartRef} className="experience-history-chart">
    <div className="experience-chart-key">{SERIES.map(series => <button type="button" key={series.key}
      aria-pressed={visible.includes(series.key)} onClick={() => setVisible(current => current.includes(series.key) ? current.filter(key => key !== series.key) : [...current, series.key])}>
      <span className="experience-swatch" style={{ background: series.color }} />{QUEUE_LABELS[series.key]}
      {visible.includes(series.key) && <Check size={13} aria-hidden="true" />}
    </button>)}</div>
    <svg viewBox={`0 0 ${width} ${height}`} style={{ aspectRatio: `${width} / ${height}` }} role="img" aria-labelledby="experience-chart-title experience-chart-description">
      <title id="experience-chart-title">四类队列的世界记录</title>
      <desc id="experience-chart-description">横轴为相对模拟时间，纵轴为等待车辆数。曲线为世界记录，不能代表角色当时已经知道的状态。</desc>
      {[0, 1, 2, 3, 4].map(tick => <g key={tick}>
        <line x1={left} x2={width - right} y1={y(ceiling * tick / 4)} y2={y(ceiling * tick / 4)} stroke="#dce2dd" />
        <text x={left - 9} y={y(ceiling * tick / 4) + 4} textAnchor="end">{Math.round(ceiling * tick / 4)}</text>
        <text x={x(end * tick / 4)} y={height - 10} textAnchor="middle">{formatTime(end * tick / 4)}</text>
      </g>)}
      <text x={left} y={12}>辆</text>
      {SERIES.filter(series => visible.includes(series.key)).map(series => <polyline key={series.key}
        points={history.map(point => `${x(point.at)},${y(point[series.key])}`).join(' ')}
        fill="none" stroke={series.color} strokeWidth={2.4} strokeDasharray={series.dash} strokeLinejoin="round" />)}
      <line x1={x(at)} x2={x(at)} y1={top} y2={height - bottom} stroke="#26332f" strokeWidth={1.2} strokeDasharray="4 4" />
    </svg>
  </div>;
}

function RoleSnapshot({ point }: { point: RoleHistoryPoint | undefined }) {
  if (!point) return <p className="experience-caption">这个时点尚无角色信息快照。</p>;
  return <section className="experience-role-snapshot" data-at={point.at} aria-label="角色当时可得信息">
    <div className="experience-section-title"><h3>角色当时可得信息</h3><span>快照 T+{formatTime(point.at)}</span></div>
    <div className="experience-role-queues">{SERIES.map(series => <Observation key={series.key} queue={series.key} view={point} />)}</div>
    <div className="experience-passenger-report"><Users size={17} aria-hidden="true" /><span>旅客等待</span>
      <strong>{point.passengerWaiting === null ? '待核实' : `${point.passengerWaiting} 人`}</strong>
      <small>{point.passengerObservedAt === null ? '尚无有效现场报告' : `观察 T+${formatTime(point.passengerObservedAt)}`}</small>
    </div>
    <dl className="experience-role-teams">{point.teams.map(team => <div key={team.id}>
      <dt><Users size={15} aria-hidden="true" />{team.name}<span>{TEAM_LABELS[team.status]}</span></dt>
      <dd>{team.task ? `${ACTION_NAMES[team.task]} · ${FOCUS_TITLES[team.target]}` : team.specialty}
        {team.arrivesAt > point.at && <span>预计到达 T+{formatTime(team.arrivesAt)}</span>}
      </dd>
    </div>)}</dl>
    <div className="experience-role-request"><div><Send size={15} aria-hidden="true" /><strong>当时道路请求</strong><span>{REQUEST_LABELS[point.request.status]}</span></div>
      {point.request.message && <p>{point.request.message}</p>}
      {point.request.updatedAt !== null && <small>更新 T+{formatTime(point.request.updatedAt)}{point.request.id ? ` · ${point.request.id}` : ''}</small>}
    </div>
  </section>;
}

function DebriefPanel({ controller, leave, openSources, onPrepare, onMenu }: {
  controller: ExperienceController; leave: () => void; openSources: (id?: string) => void;
} & ExperienceSessionProps) {
  const debrief = controller.view.debrief!;
  const end = debrief.history.at(-1)?.at ?? controller.view.time;
  const [at, setAt] = useState(end);
  const [record, setRecord] = useState<'world' | 'role'>('world');
  const point = [...debrief.history].reverse().find(item => item.at <= at) ?? debrief.history[0];
  const rolePoint = [...debrief.roleHistory].reverse().find(item => item.at <= at);
  const events = (record === 'world' ? debrief.events : debrief.roleEvents).filter(event => event.at <= at);
  const checkpoints = debrief.commands.filter(command => ['inspect', 'guide', 'request', 'brief_request', 'entry_fast', 'entry_slow'].includes(command.id)).slice(0, 3);
  const runAgain = (action: () => void) => { leave(); action(); };
  return <div className="experience-debrief" data-outcome={debrief.outcome}>
    <section className="experience-outcome">
      <span className="experience-result-code">{debrief.outcome}</span>
      <div><h3>{debrief.title}</h3><p>{debrief.summary}</p></div>
    </section>
    {!debrief.completeRun && <p className="experience-notice"><CircleAlert size={16} aria-hidden="true" />本轮记录未完整运行至结束点，结论以已有记录为限。</p>}
    <ParkingStakeholderResults debrief={debrief}/>
    <section className="experience-debrief-section experience-pending">
      <h3><Flag size={16} aria-hidden="true" />仍需继续处理</h3>
      {debrief.pending.length > 0 ? <ul>{debrief.pending.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p>本轮内核未列出待办事项，不代表各方已正式验收。</p>}
    </section>
    <ScenarioDesignNotes scenario="parking-01"/>
    <details className="experience-debrief-details"><summary><List size={17} aria-hidden="true"/>详细复盘与重演<ChevronDown size={17} aria-hidden="true"/></summary>
    <div className="experience-debrief-layout">
      <div>
        <section className="experience-debrief-section">
          <div className="experience-section-title"><h3>现场变化</h3><span className="experience-tag">世界记录</span></div>
          <p className="experience-caption">仿真全程记录；角色在当时可能尚未收到这些信息。</p>
          <HistoryChart history={debrief.history} at={at} />
          <label className="experience-time-scrub"><Clock3 size={16} aria-hidden="true" /><span className="experience-sr-only">查看记录时刻</span>
            <input type="range" min={0} max={Math.max(1, end)} step={1} value={at} onChange={event => setAt(Number(event.target.value))} />
            <output>T+{formatTime(at)}</output>
          </label>
          {point && <dl className="experience-point-values">{SERIES.map(series => <div key={series.key}><dt>{QUEUE_LABELS[series.key]}</dt><dd>{point[series.key]} 辆</dd></div>)}</dl>}
          <div className="experience-process-record">
            <span><Users size={15} aria-hidden="true" />接人引导：{point ? point.guidanceActive ? '执行中' : '未在执行' : '无记录'}</span>
            <span><Send size={15} aria-hidden="true" />协同：{point ? REQUEST_LABELS[point.requestStatus] : '无记录'}</span>
          </div>
        </section>
        <section className="experience-debrief-section">
          <div className="experience-section-title"><h3>事件时间线</h3><span>T+{formatTime(at)} 及以前</span></div>
          <div className="experience-segmented experience-record-switch" role="group" aria-label="记录视角">
            <button type="button" aria-pressed={record === 'world'} onClick={() => setRecord('world')}><List size={15} aria-hidden="true" />世界事件</button>
            <button type="button" aria-pressed={record === 'role'} onClick={() => setRecord('role')}><Eye size={15} aria-hidden="true" />角色当时观察</button>
          </div>
          {record === 'role' && <>
            <p className="experience-caption">按所选时间显示最近的角色信息快照及完整已收到事件，保留未知与旧观察；不据事后世界曲线倒推角色应当知道。</p>
            <RoleSnapshot point={rolePoint} />
          </>}
          <div className="experience-timeline"><EventList events={events} sources={openSources} /></div>
        </section>
      </div>
      <div>
        <section className="experience-debrief-section">
          <h3>结果依据</h3><ul className="experience-reasons">{debrief.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
          <dl className="experience-run-metrics">
            <div><dt>完成接送</dt><dd>{debrief.completedTrips}<small> 趟</small></dd></div>
            <div><dt>已接上旅客</dt><dd>{debrief.boardedPassengers}<small> 人</small></dd></div>
            <div><dt>车辆累计等待</dt><dd>{debrief.vehicleWaitMinutes.toFixed(1)}<small> 车·分钟</small></dd></div>
            <div><dt>旅客累计等待</dt><dd>{debrief.passengerWaitMinutes.toFixed(1)}<small> 人·分钟</small></dd></div>
            <div><dt>队伍占用时间</dt><dd>{debrief.teamMinutes.toFixed(1)}<small> 分钟</small></dd></div>
            <div><dt>协调时间</dt><dd>{formatTime(debrief.coordinationSeconds)}</dd></div>
          </dl>
        </section>
        <section className="experience-debrief-section experience-pending">
          <h3><Flag size={16} aria-hidden="true" />道路协作记录</h3>
          <p className="experience-request-final">道路协作 · {REQUEST_LABELS[debrief.request.status]}</p>
          {debrief.request.message && <p>{debrief.request.message}</p>}
          {debrief.pending.length > 0 ? <ul>{debrief.pending.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p>本轮内核未列出待办事项。</p>}
        </section>
        <section className="experience-debrief-section">
          <h3>回到命令检查点</h3>
          <div className="experience-checkpoints">{checkpoints.map((command, index) => <button type="button" key={`${index}-${command.at}`} onClick={() => runAgain(() => controller.retryDecision(index))}>
            <Undo2 size={16} aria-hidden="true" /><span><b>{index + 1} · {ACTION_NAMES[command.id]}</b><small>T+{formatTime(command.at)} · 恢复后重新选择</small></span><ArrowRight size={15} aria-hidden="true" />
          </button>)}</div>
          {checkpoints.length === 0 && <p className="experience-caption">本轮未提交命令，可从相同初始条件再试。</p>}
          <div className="experience-retry-actions">
            <button type="button" className="experience-command" onClick={() => runAgain(() => controller.restart('play', debrief.fixture))}><RotateCcw size={16} aria-hidden="true" />再试一次</button>
            <button type="button" className="experience-command experience-command-secondary" onClick={() => runAgain(controller.replay)}><Play size={16} aria-hidden="true" />重放本轮</button>
          </div>
          <p className="experience-caption">同一机制 · 种子 {debrief.seed} · 教学仿真</p>
        </section>
      </div>
    </div>
    <details className="experience-discussion"><summary><MessageSquare size={16} aria-hidden="true" />课堂讨论<ChevronDown size={16} aria-hidden="true" /></summary>
      <ol>
        <li>回到第一次行动的时刻：哪些信息已经掌握，哪些仍未知？为何先处理这一处？</li>
        <li>本轮哪些变化来自场内服务，哪些需要道路方执行？需求回落是否也有影响？</li>
        <li>保持道路条件和队伍不变，从一个检查点改选：谁的等待减少了，谁的压力增加了？还缺什么证据？</li>
      </ol>
    </details>
    <details className="experience-outcome-guide"><summary><Info size={16} aria-hidden="true" />四类结果说明<ChevronDown size={16} aria-hidden="true" /></summary>
      <dl>{OUTCOMES.map(outcome => <div key={outcome.id} data-current={outcome.id === debrief.outcome}><dt>{outcome.id} · {outcome.title}</dt><dd>{outcome.text}</dd></div>)}</dl>
      <p className="experience-caption">判定顺序：记录不足 → 风险 → 压力转移 → 整体缓解 → 局部改善 → 其余结果。阈值与窗口均为教学参数。</p>
    </details>
    </details>
    <TeachingReflection scenario="parking-01"/>
    <DebriefExport record={{scenario: 'S01', title: debrief.title, seed: debrief.seed,
      conditions: debrief.fixture === 'constrained' ? '道路方本轮资源受限' : '本轮可安排协助',
      reasons: debrief.reasons, pending: debrief.pending, events: debrief.events}}/>
    <SessionFinish scenario="parking-01" onPrepare={onPrepare} onMenu={onMenu}/>
  </div>;
}

function ExperienceShell({config, onConfigChange, onNewRound, onPrepare, onMenu}: ExperienceSessionProps) {
  const controller = useExperience(config, onNewRound, onConfigChange);
  const { view, focus, paused } = controller;
  const rootRef = useRef<HTMLElement>(null);
  const controllerRef = useRef(controller);
  controllerRef.current = controller;
  const [modal, setModal] = useState<ModalKind>(null);
  const [returnModal, setReturnModal] = useState<ModalKind>(null);
  const [destination, setDestination] = useState<ScenarioId | 'menu'>('menu');
  const [evidenceFocus, setEvidenceFocus] = useState<string | undefined>();
  const resumeAfterModal = useRef(false);
  const resumeAfterRecovery = useRef(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [selectedTeam, setSelectedTeam] = useState<TeamId | 'auto'>('auto');
  const [expanded, setExpanded] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [sound, setSound] = useState(false);
  const [reducedMotion, setMotion] = useState(() => config?.reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const setReducedMotion = (value: boolean) => {setMotion(value); onConfigChange?.({reducedMotion: value});};
  const setSpeed = (value: number) => {controller.setSpeed(value); onConfigChange?.({speed: value});};
  const [message, setMessage] = useState('');
  const [sceneRevision, setSceneRevision] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneProblem, setSceneProblem] = useState('');
  const ready = controller.ready && sceneReady && !sceneProblem;
  const [loadSlow, setLoadSlow] = useState(false);
  const [presentationSeconds, setPresentationSeconds] = useState(0);
  const audioRef = useRef<AudioContext | null>(null);
  const seenEvent = useRef<number | undefined>(view.events.at(-1)?.id);
  const shownDebrief = useRef<Debrief | null>(null);
  const recent = view.events.slice(-3).reverse();
  const latest = [...view.events].reverse().find(event => event.focus === focus) ?? view.events.at(-1);
  const beat = Math.max(0, Math.min(CHAPTERS.length - 1, controller.presentationBeat));
  const chapter = CHAPTERS[beat];
  const action = (id: ActionId) => {
    const available = view.actions.find(item => item.id === id);
    if (!available) return;
    const teamId = ['inspect', 'guide', 'verify', 'recall'].includes(id) && selectedTeam !== 'auto' ? selectedTeam : undefined;
    const checked = controller.checkAction({id, teamId});
    return {...available, enabled: checked.ok, reason: checked.reason};
  };
  const guidance = parkingGuidance(view);
  const requestAction = view.request.status === 'none'
    ? action('request')?.enabled ? action('request') : action('brief_request') ?? action('request')
    : view.request.status === 'needs_information' && action('request')?.enabled ? action('request') : action('follow_up');
  const selected = view.teams.find(team => team.id === selectedTeam);

  useEffect(() => {
    for (const selector of ['.experience-side', '.experience-operation-body']) {
      const panel = rootRef.current?.querySelector(selector);
      if (panel) panel.scrollTop = 0;
    }
  }, [guidance.title]);

  useEffect(() => {
    if (!view.debrief) { shownDebrief.current = null; return; }
    if (shownDebrief.current === view.debrief) return;
    shownDebrief.current = view.debrief;
    resumeAfterModal.current = false;
    setModal('debrief');
  }, [view.debrief]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 6000);
    return () => window.clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    if (controller.lastResult?.reason) setMessage(controller.lastResult.reason);
  }, [controller.lastResult]);
  useEffect(() => {
    if (ready) { setLoadSlow(false); return; }
    const timer = window.setTimeout(() => setLoadSlow(true), 18000);
    return () => window.clearTimeout(timer);
  }, [ready, sceneRevision]);
  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  useEffect(() => {
    const root = rootRef.current;
    const lost = (event: Event) => {
      event.preventDefault();
      suspendScene('图形上下文已中断，请重新载入 3D 现场。');
    };
    root?.addEventListener('webglcontextlost', lost, true);
    return () => root?.removeEventListener('webglcontextlost', lost, true);
  }, []);
  useEffect(() => {
    if (!ready || modal || !resumeAfterRecovery.current) return;
    resumeAfterRecovery.current = false;
    const current = controllerRef.current;
    if (current.paused && !current.view.ended) current.togglePause();
  }, [ready, modal]);
  useEffect(() => {
    if (controller.mode !== 'presentation' || paused || !ready || view.ended) return;
    const timer = window.setInterval(() => setPresentationSeconds(seconds => seconds + 1), 1000);
    return () => window.clearInterval(timer);
  }, [controller.mode, paused, ready, view.ended]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || modal || !ready || controllerRef.current.view.ended) return;
      if ((event.target as HTMLElement).closest('button, input, select, textarea, summary, a, [contenteditable="true"]')) return;
      event.preventDefault();
      controllerRef.current.togglePause();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, ready]);
  useEffect(() => {
    const eventId = view.events.at(-1)?.id;
    if (eventId === seenEvent.current) return;
    seenEvent.current = eventId;
    const context = audioRef.current;
    if (!sound || paused || !context || context.state !== 'running') return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(620, context.currentTime);
    oscillator.frequency.setValueAtTime(780, context.currentTime + 0.08);
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.025, context.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.2);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.22);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }, [view.events, sound, paused]);
  useEffect(() => () => { void audioRef.current?.close(); }, []);

  function openModal(kind: Exclude<ModalKind, null>) {
    if (!modal) {
      resumeAfterModal.current = !controllerRef.current.paused && !controllerRef.current.view.ended;
      if (resumeAfterModal.current) controllerRef.current.togglePause();
    }
    setModal(kind);
  }
  function closeModal(restore = true) {
    setModal(null);
    setReturnModal(null);
    if (restore && resumeAfterModal.current && !controllerRef.current.view.ended) {
      if (ready && controllerRef.current.paused) controllerRef.current.togglePause();
      else if (!ready) resumeAfterRecovery.current = true;
    }
    if (!restore) resumeAfterRecovery.current = false;
    resumeAfterModal.current = false;
  }
  function openSources(id?: string) {
    setEvidenceFocus(id);
    if (modal === 'debrief') setReturnModal('debrief');
    openModal('sources');
  }
  function requestPreparation(next: ScenarioId | 'menu') {
    if (view.ended) {if (next === 'menu') onMenu?.(); else onPrepare?.(next); return;}
    setDestination(next); openModal('leave');
  }
  function leaveRun() {
    closeModal(false);
    if (destination === 'menu') onMenu?.(); else onPrepare?.(destination);
  }
  function selectFocus(next: FocusId) {
    controller.setFocus(next);
    setDrawerOpen(true);
    setExpanded(false);
  }
  function act(id: ActionId) {
    const needsTeam = ['inspect', 'guide', 'verify', 'recall'].includes(id);
    const result = controller.act(needsTeam && selectedTeam !== 'auto' ? { id, teamId: selectedTeam } : { id });
    setMessage(result.reason || (result.ok ? '行动已提交，等待现场反馈。' : '本次行动未执行。'));
  }
  function restart(mode = controller.mode, fixture: FixtureId = view.fixture) {
    closeModal(false);
    setPresentationSeconds(0);
    setSelectedTeam('auto');
    setExpanded(false);
    setMessage('');
    controller.restart(mode, fixture);
    if (!ready) {
      controller.togglePause();
      resumeAfterRecovery.current = true;
    }
  }
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (rootRef.current?.requestFullscreen) await rootRef.current.requestFullscreen();
      else setMessage('当前浏览器未提供全屏模式。');
    } catch { setMessage('全屏请求未完成，现场仍可操作。'); }
  }
  async function toggleSound() {
    if (sound) { setSound(false); return; }
    try {
      if (!audioRef.current || audioRef.current.state === 'closed') audioRef.current = new AudioContext();
      await audioRef.current.resume();
      setSound(true);
    } catch { setMessage('声音暂不可用，报告仍以文字呈现。'); }
  }
  function suspendScene(problem: string) {
    const current = controllerRef.current;
    if (!current.paused && !current.view.ended) {
      resumeAfterRecovery.current = true;
      current.togglePause();
    }
    setSceneReady(false);
    setSceneProblem(problem);
  }
  function retryScene() {
    const current = controllerRef.current;
    if (!current.paused && !current.view.ended) {resumeAfterRecovery.current = true; current.togglePause();}
    setSceneReady(false);
    setSceneProblem('');
    setLoadSlow(false);
    setSceneRevision(revision => revision + 1);
  }

  return <main ref={rootRef} className="experience-app" data-ready={ready} data-mode={controller.mode} data-drawer-open={drawerOpen} data-reduced-motion={reducedMotion}>
    <div className="experience-world" aria-label="南京南站教学现场">
      <ExperienceBoundary key={sceneRevision} onRetry={retryScene} onError={() => suspendScene('3D 现场未能载入，请重新尝试。')}>
        <Suspense fallback={null}><ExperienceScene view={view} focus={focus} paused={paused || modal !== null}
          reducedMotion={reducedMotion} onSelect={selectFocus} onReady={() => {setSceneReady(true); controllerRef.current.setReady();}} /></Suspense>
      </ExperienceBoundary>
    </div>
    <header className="experience-header">
      <div className="experience-brand"><h1>南京南站<span>：协同现场</span></h1><p>交控万物 · 当班运营协调员</p></div>
      <div className="experience-clock"><span><i data-paused={paused || view.ended} />{view.ended ? '本轮结束' : paused ? '现场暂停' : '现场运行'}</span>
        <div className="experience-clock-controls"><strong>T+{formatTime(view.time)}<small> / {formatTime(view.duration)}</small></strong>
          <label className="experience-speed"><span className="experience-sr-only">模拟速度</span><select aria-label="现场模拟速度" value={controller.speed} onChange={event => setSpeed(Number(event.target.value))}><option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option><option value={6}>6×</option><option value={12}>12×</option></select></label>
        </div>
      </div>
      <div className="experience-tools">
        <IconButton label={paused ? '继续运行' : '暂停运行'} icon={paused ? Play : Pause} onClick={controller.togglePause} disabled={!ready || view.ended} />
        <IconButton label="复位本轮" icon={RotateCcw} onClick={() => restart()} />
        <IconButton label={sound ? '关闭提示音' : '开启提示音'} icon={sound ? Volume2 : VolumeX} onClick={() => void toggleSound()} pressed={sound} />
        <IconButton label={fullscreen ? '退出全屏' : '进入全屏'} icon={fullscreen ? Minimize : Maximize} onClick={() => void toggleFullscreen()} />
        <IconButton label="体验设置" icon={Settings2} onClick={() => openModal('settings')} />
        <IconButton label="案例依据" icon={BookOpen} onClick={() => openSources()} />
      </div>
    </header>

    <nav className="experience-locations" aria-label="现场位置">
      {LOCATIONS.map(location => <button type="button" key={location.id} data-focus={location.id} aria-pressed={focus === location.id} onClick={() => selectFocus(location.id)}>
        <location.icon size={16} aria-hidden="true" /><span>{location.label}</span>
      </button>)}
    </nav>
    <div className="experience-scene-caption"><ScenarioSelect value="parking-01" onSelect={onPrepare ? requestPreparation : undefined} onMenu={onMenu ? () => requestPreparation('menu') : undefined}/><small>教学改编 · P2 模型示意 · 路径待核</small></div>
    <a className="experience-return experience-icon" href={stationSpaceUrl()} aria-label="回到全站空间" title="回到全站空间"><ArrowLeft size={19} aria-hidden="true" /><span className="experience-tooltip" role="tooltip">回到全站空间</span></a>

    {(!ready || sceneProblem) && <div className="experience-load-state" role={sceneProblem ? 'alert' : 'status'}>
      {sceneProblem ? <CircleAlert size={27} aria-hidden="true" /> : <LoaderCircle size={25} className="experience-spinner" aria-hidden="true" />}
      <h2>{sceneProblem ? '3D 现场已中断' : '正在载入协同现场'}</h2>
      <p>{sceneProblem || (loadSlow ? '加载时间较长，可重新尝试。模拟时钟等待现场就绪。' : '准备空间、队伍与现场报告。')}</p>
      {(loadSlow || sceneProblem) && <button type="button" className="experience-command" onClick={retryScene}><RotateCcw size={16} aria-hidden="true" />重试加载</button>}
    </div>}
    {message && !drawerOpen && <div className="experience-toast" role="status"><Radio size={17} aria-hidden="true" /><p>{message}</p><IconButton label="关闭反馈" icon={X} onClick={() => setMessage('')} /></div>}
    {paused && ready && !modal && !view.ended && <div className="experience-pause-marker"><Pause size={15} aria-hidden="true" />现场暂停<button type="button" onClick={controller.togglePause}>继续<Play size={13} aria-hidden="true" /></button></div>}

    <div className="experience-operations" id="controls">
      <button type="button" className="experience-drawer-handle" aria-expanded={drawerOpen} aria-controls="experience-operation-body" onClick={() => setDrawerOpen(open => !open)}>
        <span><Radio size={16} aria-hidden="true" />现场报告与行动</span><strong>{guidance.title}</strong>{drawerOpen ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronUp size={18} aria-hidden="true" />}
      </button>
      <div className="experience-operation-body" id="experience-operation-body">
        <aside className="experience-side" aria-label="现场报告与行动">
          {controller.mode === 'presentation' && <section className="experience-presentation">
            <div className="experience-section-title"><span className="experience-eyebrow">讲述模式 · {beat + 1} / 6 幕</span><time>演示 {formatTime(presentationSeconds)}</time></div>
            <h2>{chapter.title}</h2><p>{chapter.text}</p>
            <div className="experience-presentation-controls"><label><input type="checkbox" checked={controller.presentationAuto} onChange={event => controller.setPresentationAuto(event.target.checked)} />自动推进</label>
              <button type="button" onClick={controller.nextBeat} disabled={!ready || view.ended}><span>{beat === 5 ? '完成讲述' : '下一幕'}</span><SkipForward size={16} aria-hidden="true" /></button>
            </div>
          </section>}
          <StepGuide scenario="parking-01" guidance={guidance} onParticipants={() => openModal('actors')} onStory={() => openModal('story')}/>
          {view.ended ? <section className="experience-current-actions"><h3>本轮已结束</h3><p className="experience-caption">现场记录已保存，结果与未完成事项见复盘。</p><button type="button" className="experience-command" disabled={!view.debrief} onClick={() => openModal('debrief')}><List size={17} aria-hidden="true" />查看本轮复盘</button></section> :
            <section className="experience-current-actions" aria-label="当前主要行动">
              <div className="experience-section-title"><h3>当前行动</h3></div>
              {guidance.primary.map(id => <ActionButton key={id} action={action(id)} act={act}/>)}
              {selectedTeam !== 'auto' && <label className="experience-team-picker"><span>指定队伍</span><select aria-label="当前执行队伍" value={selectedTeam} onChange={event => setSelectedTeam(event.target.value as TeamId | 'auto')}><option value="auto">自动匹配空闲队伍</option>{view.teams.map(team => <option key={team.id} value={team.id}>{team.name} · {TEAM_LABELS[team.status]}</option>)}</select></label>}
              {message && <p className="experience-inline-feedback" role="status">{message}</p>}
            </section>}
          <WorkProcess scenario="parking-01" guidance={guidance}/>
          <details className="experience-work-details"><summary><Eye size={15} aria-hidden="true"/>现场报告 · {FOCUS_TITLES[focus]}<ChevronDown size={15} aria-hidden="true"/></summary>
          <section className="experience-focus-report">
            <div className="experience-section-title"><span className="experience-eyebrow"><MapPin size={13} aria-hidden="true" />当前现场</span>
              <button type="button" className="experience-inline-icon" aria-label="查看当前现场的案例依据" title="案例依据" onClick={() => openSources(focus === 'road' || focus === 'exit' ? 'E04' : 'E03')}><BookOpen size={16} aria-hidden="true" /></button>
            </div>
            <h2>{FOCUS_TITLES[focus]}</h2>
            {view.stage === 0 && <p className="experience-caption">当班目标：减少旅客等待。</p>}
            <p className="experience-authority">任务段 A 服务可调度；公共道路需协作。</p>
            <div className="experience-observations">{FOCUS_QUEUES[focus].map(queue => <Observation key={queue} queue={queue} view={view} />)}</div>
            {(focus === 'arrival' || focus === 'pickup') && <div className="experience-passenger-report"><Users size={17} aria-hidden="true" /><span>旅客等待</span>
              <strong>{view.passengerWaiting === null ? '待核实' : `${view.passengerWaiting} 人`}</strong>
              <small>{view.passengerObservedAt === null ? '尚无有效现场报告' : `观察 T+${formatTime(view.passengerObservedAt)}`}</small>
            </div>}
            {latest && <div className="experience-dialogue"><div><MessageSquare size={14} aria-hidden="true" /><span>情景报告 · 教学创作</span><time>T+{formatTime(latest.at)}</time></div><p>{latest.text}</p></div>}
          </section>
          </details>
          {!view.ended && <section className="experience-current-actions">
              <button type="button" className="experience-more-toggle" aria-expanded={expanded} aria-controls="experience-object-actions" onClick={() => setExpanded(open => !open)}><Settings2 size={15} aria-hidden="true" /><span>对象详情与其他行动</span>{expanded ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}</button>
              {expanded && <div className="experience-object-actions" id="experience-object-actions">
                <section><h4>执行队伍</h4><label className="experience-team-picker"><span>队伍选择</span><select aria-label="执行队伍" value={selectedTeam} onChange={event => setSelectedTeam(event.target.value as TeamId | 'auto')}><option value="auto">自动匹配队伍</option>{view.teams.map(team => <option key={team.id} value={team.id}>{team.name} · {TEAM_LABELS[team.status]}</option>)}</select></label>
                  <p className="experience-team-specialty">{selected ? `${selected.specialty}${selected.status !== 'idle' ? ' · 转派或中断条件由现场规则检查' : ''}` : view.teams.map(team => `${team.name}：${team.specialty}`).join('；')}</p>
                  <p>当前采用{selected ? selected.name : '自动匹配'}；队伍行程与任务时间不变。</p>
                </section>
                {(focus === 'entry' || focus === 'hub') && <section><h4>场内入口</h4><p>当前节奏：{view.entryMode === 'normal' ? '常规' : view.entryMode === 'slow' ? '放缓' : '加快'}</p><ActionButton action={action('entry_slow')} act={act} compact /><ActionButton action={action('entry_fast')} act={act} compact /></section>}
                {focus !== 'entry' && focus !== 'hub' && <button type="button" className="experience-detail-link" onClick={() => { controller.setFocus('entry'); }}><DoorOpen size={15} aria-hidden="true" />查看入口节奏<ArrowRight size={15} aria-hidden="true" /></button>}
                <section><h4>复核与队伍</h4><ActionButton action={action('verify')} act={act} compact /><ActionButton action={action('recall')} act={act} compact /></section>
                <section><h4>道路协同</h4><p>请求位置：车库出口汇入 · 道路协作方</p><p>资料、措施与请求内容由本轮现场记录生成，受理与执行分别等待反馈。</p>{view.request.status === 'none' && <>
                  {requestAction?.id !== 'request' && <ActionButton action={action('request')} act={act} compact />}
                  {requestAction?.id !== 'brief_request' && <ActionButton action={action('brief_request')} act={act} compact />}
                </>}
                  {view.request.status !== 'none' && <ActionButton action={action('request')} act={act} compact />}
                  {!guidance.primary.includes('follow_up') && <ActionButton action={action('follow_up')} act={act} compact />}
                  {view.request.id && <dl><div><dt>请求编号</dt><dd>{view.request.id}</dd></div><div><dt>提交</dt><dd>{view.request.submittedAt === null ? '未记录' : `T+${formatTime(view.request.submittedAt)}`}</dd></div><div><dt>更新</dt><dd>{view.request.updatedAt === null ? '未记录' : `T+${formatTime(view.request.updatedAt)}`}</dd></div><div><dt>跟进</dt><dd>{view.request.followUps} 次</dd></div></dl>}
                </section>
              </div>}
            </section>}
          <div className="experience-participant-section"><StakeholderPanel scenario="parking-01" compact activeIds={guidance.activeIds} statuses={guidance.statuses}
            onLocate={location => {if (['hub', 'pickup', 'exit', 'road'].includes(location)) selectFocus(location as FocusId);}}/></div>
        </aside>
        <footer className="experience-bottom" aria-label="现场资源与事件">
          <div className="experience-resources">
            <div className="experience-team-roster" role="group" aria-label="选择执行队伍">{view.teams.map(team => <button type="button" key={team.id} aria-pressed={selectedTeam === team.id} onClick={() => {setSelectedTeam(current => current === team.id ? 'auto' : team.id); setDrawerOpen(true);}}>
              <div className="experience-team-top"><Users size={17} aria-hidden="true" /><strong>{team.name}</strong><span>{TEAM_LABELS[team.status]}</span></div>
              <p>{team.status === 'idle' ? team.specialty : `${FOCUS_TITLES[team.target]}${team.arrivesAt > view.time ? ` · 到达 T+${formatTime(team.arrivesAt)}` : ''}`}</p>
              <div className="experience-team-track" role="progressbar" aria-label={`${team.name}任务进度`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(team.progress * 100)}><span style={{ width: `${Math.max(0, Math.min(1, team.progress)) * 100}%` }} /></div>
            </button>)}</div>
            <button type="button" className="experience-request-strip" data-status={view.request.status} onClick={() => { controller.setFocus('road'); setExpanded(true); setDrawerOpen(true); }}>
              <div><Send size={16} aria-hidden="true" /><strong>道路协作</strong><span>{REQUEST_LABELS[view.request.status]}</span></div>
              <p>{view.request.message || '可提交协同请求，具体执行由道路协作方评估。'}</p>
            </button>
          </div>
          <div className="experience-recent-log"><span className="experience-eyebrow"><Radio size={13} aria-hidden="true" />现场记录</span><EventList events={recent} select={selectFocus} concise /></div>
        </footer>
      </div>
    </div>

    {modal === 'sources' && <Modal title="案例依据与教学设定" eyebrow="来源说明 · 阅读期间暂停" onClose={() => returnModal ? (setModal(returnModal), setReturnModal(null)) : closeModal()}>
      <p className="experience-source-intro">依据《从平台化到智能化：政企共创平台企业何以化解行政分割难题？——以南京南站跨区域公共交通枢纽为例》及项目证据清单整理。页码指 66 页 PDF 的印刷页定位，不等同于现行授权核验。</p>
      <dl className="experience-truth-markers"><div><dt>案例依据</dt><dd>已有记载的服务整合、信息流与权责边界。</dd></div><div><dt>教学设定</dt><dd>两支队伍、任务段 A、对白、反应时间、需求和判定参数；并非某日事故还原。</dd></div><div><dt>待核空间</dt><dd>P2 为演示载体，真实门位、路径、合同红线和行政区界仍待核实。</dd></div></dl>
      <div className="experience-source-list">{EVIDENCE.map(item => <details key={item.id} open={evidenceFocus === item.id || undefined}>
        <summary><span>{item.id}</span><strong>{item.title}</strong><ChevronDown size={16} aria-hidden="true" /></summary><p>{item.text}</p><small>{item.location}</small>
      </details>)}</div>
      <p className="experience-caption">来源说明保留案例叙述的范围，不宣称本关事件发生于 P2，也不将历史职责当作 2026 年的现行授权。</p>
    </Modal>}
    {modal === 'story' && <Modal title="前情与本轮进展" eyebrow="S01 · 已收到的信息 · 阅读期间暂停" onClose={() => closeModal()}>
      <ScenarioProgress scenario="parking-01" guidance={guidance} events={view.events}/>
    </Modal>}
    {modal === 'actors' && <Modal title="参与者与诉求" eyebrow="S01 · 阅读期间暂停" onClose={() => closeModal()}>
      <StakeholderPanel scenario="parking-01" activeIds={guidance.activeIds} statuses={guidance.statuses}
        onLocate={location => {if (['hub', 'pickup', 'exit', 'road'].includes(location)) {selectFocus(location as FocusId); closeModal();}}}/>
    </Modal>}
    {modal === 'settings' && <Modal title="体验设置" eyebrow="S01 · 教学仿真" onClose={() => closeModal()}>
      <div className="experience-settings-row"><span>运行模式</span><div className="experience-segmented" role="group" aria-label="运行模式">
        <button type="button" aria-pressed={controller.mode === 'play'} onClick={() => restart('play')}><Users size={16} aria-hidden="true" />自由体验</button>
        <button type="button" aria-pressed={controller.mode === 'presentation'} onClick={() => restart('presentation')}><Play size={16} aria-hidden="true" />六幕讲述</button>
      </div></div>
      <label className="experience-settings-row"><span>教学道路条件</span><select aria-label="教学道路条件" value={view.fixture} onChange={event => restart(controller.mode, event.target.value as FixtureId)}><option value="constrained">道路方本轮资源受限</option><option value="cooperative">本轮可安排协助</option></select></label>
      <p className="experience-caption">改变外部条件并重新开局；不是同条件行动比较，也不是平台获得新权限。</p>
      <label className="experience-settings-row"><span>减少镜头运动</span><input type="checkbox" checked={reducedMotion} onChange={event => setReducedMotion(event.target.checked)} /></label>
      <label className="experience-settings-row"><span>现场提示音</span><input type="checkbox" checked={sound} onChange={() => void toggleSound()} /></label>
      <label className="experience-settings-row"><span>模拟速度</span><select value={controller.speed} onChange={event => setSpeed(Number(event.target.value))}><option value={1}>慢速 1×</option><option value={2}>2×</option><option value={4}>4×</option><option value={6}>6×</option><option value={12}>快速 12×</option></select></label>
      <p className="experience-caption">切换运行模式会从本轮初始条件重新开始。声音只作提示，所有报告均有文字记录。</p>
    </Modal>}
    {modal === 'debrief' && view.debrief && <Modal title="本轮复盘" eyebrow="S01 · 世界记录与角色观察" onClose={() => closeModal()} wide>
      <DebriefPanel key={`${view.debrief.seed}-${view.debrief.commands.length}-${view.debrief.history.length}`} controller={controller} leave={() => { closeModal(false); setPresentationSeconds(0); }} openSources={openSources} onPrepare={onPrepare} onMenu={onMenu}/>
    </Modal>}
    {modal === 'leave' && <Modal title="返回准备？" eyebrow="S01 · 当前轮次暂停" onClose={() => closeModal()}>
      <LeaveRun destination={destination === 'menu' ? 'menu' : 'briefing'} onCancel={() => closeModal()} onConfirm={leaveRun}/>
    </Modal>}
  </main>;
}

export default function ExperienceApp(props: ExperienceSessionProps) {
  return <ExperienceBoundary><ExperienceShell {...props}/></ExperienceBoundary>;
}
