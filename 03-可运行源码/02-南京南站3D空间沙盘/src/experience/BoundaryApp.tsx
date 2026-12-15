import { Component, Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight,
  CircleAlert, Clock3, Eye, Flag, List, LoaderCircle, MapPin, Maximize, MessageSquare,
  Minimize, Pause, Play, Radio, RotateCcw, Route, Send, Settings2, TrainFront, Undo2,
  Users, X, type LucideIcon,
} from 'lucide-react';
import BoundaryScene from './BoundaryScene';
import useBoundaryExperience from './useBoundaryExperience';
import ScenarioSelect, { scenarioUrl } from './ScenarioSelect';
import DebriefExport from './DebriefExport';
import SessionFinish from './SessionFinish';
import LeaveRun from './LeaveRun';
import StepGuide, {WorkProcess} from './StepGuide';
import {boundaryGuidance} from './stepGuidance';
import StakeholderPanel from './StakeholderPanel';
import {BoundaryStakeholderResults} from './StakeholderResults';
import {ScenarioDesignNotes, ScenarioProgress} from './ScenarioStory';
import {TeachingReflection} from './TeachingFocus';
import {getMission, type ExperienceSessionProps, type ScenarioId} from './sessionConfig';
import {
  BOUNDARY_KNOWLEDGE_LABELS, BOUNDARY_REQUEST_LABELS,
  type AuthorityFixture, type BoundaryAction, type BoundaryController, type BoundaryEvent,
  type BoundaryFixture, type BoundaryFocus, type BoundaryResult, type BoundarySample,
  type BoundaryTeam, type BoundaryView,
} from './boundaryTypes';
import './experience.css';
import './boundary.css';

type ModalKind = 'sources' | 'settings' | 'debrief' | 'leave' | 'actors' | 'story' | null;
type AvailableAction = BoundaryView['actions'][number];
const MISSION = getMission('boundary-02');

const ACTION_ICONS: Record<BoundaryAction, LucideIcon> = {
  confirm: Eye, persuade: MessageSquare, guide: Route, request: Send,
  follow_up: Radio, recheck: Check, recall: Undo2,
};
const ACTION_NAMES: Record<BoundaryAction, string> = {
  confirm: '现场核查', persuade: '现场劝导', guide: '服务分流', request: '请求有权主体',
  follow_up: '跟进请求', recheck: '现场复核', recall: '召回队伍',
};
const TEAM_STATUS: Record<BoundaryTeam['status'], string> = {
  idle: '可调度', travelling: '前往现场', working: '现场作业', guiding: '分流中', returning: '返回中',
};
const LOCATIONS: { id: BoundaryFocus; label: string; icon: LucideIcon }[] = [
  { id: 'hub', label: '全景', icon: TrainFront },
  { id: 'incident', label: '线索现场', icon: MapPin },
  { id: 'approach', label: '旅客来向', icon: Route },
];
const SOURCES = [
  { id: 'E03', title: '机器线索与人工核查', location: '案例印刷 p12–22', text: '平台归集线索、编排任务；队伍到场核查后，才形成现场报告。机器发现与人工确认分别记录。' },
  { id: 'E05', title: '现场队伍的处置边界', location: '案例印刷 p23 ·「云城队长的禁区」', text: '案例中的企业现场队伍可以核查、劝导、上报，不能自行罚款或没收物品。劝导未奏效后，需请求有权主体处理。' },
  { id: 'E09', title: '作业完成与验收', location: '案例印刷 p27 · 标准与考核', text: '作业完成、反馈收到、现场复核和各方验收是不同状态。平台记录已完成，不能直接等同于现场恢复或各方接受。' },
];
const QUESTIONS = [
  '机器提示疑似占用时，哪些事实仍需人工核查？当时的报告与事后记录有哪些差别？',
  '劝导未奏效、外部请求仍在等待时，服务队还能做什么？两支队伍如何分配？',
  '反馈「已处理」之后，还需要哪些复核与验收？从一个检查点改选，你想比较什么？',
];
const FIXTURE_LABELS: Record<BoundaryFixture, string> = {
  refusal: '劝导未奏效', cooperative: '配合劝导', false_alarm: '机器误报',
};
const AUTHORITY_LABELS: Record<AuthorityFixture, string> = { busy: '任务繁忙', available: '可以安排' };

function formatTime(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 60).toString().padStart(2, '0')}:${(value % 60).toString().padStart(2, '0')}`;
}

function stationUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set('view', 'finale');
  url.searchParams.delete('scenario');
  url.hash = 'finale';
  return url.href;
}

class BoundaryErrorBoundary extends Component<{
  children: ReactNode; onRetry?: () => void; onError?: () => void; fullScreen?: boolean;
}, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError?.(); }
  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.onError && !this.props.fullScreen) return null;
    const recovery = <section className="boundary-recovery" role="alert">
      <CircleAlert size={28} aria-hidden="true" /><h2>现场暂未载入</h2>
      <p>本次加载未完成，可重新载入后继续。</p>
      <button type="button" className="boundary-command" data-action="reload" onClick={() => {
        if (this.props.onRetry) { this.setState({ failed: false }); this.props.onRetry(); }
        else window.location.reload();
      }}><RotateCcw size={17} aria-hidden="true" />重新载入</button>
    </section>;
    return this.props.fullScreen
      ? <main className="experience-app boundary-app" data-ready="false">{recovery}</main>
      : recovery;
  }
}

function IconButton({ label, icon: Icon, onClick, pressed, disabled, action }: {
  label: string; icon: LucideIcon; onClick: () => void; pressed?: boolean; disabled?: boolean; action?: string;
}) {
  return <button type="button" className="experience-icon boundary-icon" aria-label={label} title={label}
    aria-pressed={pressed} disabled={disabled} data-action={action} onClick={onClick}>
    <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
    <span className="experience-tooltip" role="tooltip">{label}</span>
  </button>;
}

function Modal({ kind, title, children, onClose }: {
  kind: Exclude<ModalKind, null>; title: string; children: ReactNode; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('[data-action="close-dialog"]')?.focus({ preventScroll: true });
  }, [kind]);
  return <dialog ref={ref} className={`experience-modal boundary-dialog${kind === 'debrief' ? ' boundary-dialog-wide' : ''}`}
    data-dialog={kind} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
    }}>
    <header className="boundary-dialog-header">
      <div><span className="experience-eyebrow">{MISSION.code} · {MISSION.title}</span><h2 id={titleId}>{title}</h2></div>
      <IconButton label="关闭" icon={X} action="close-dialog" onClick={onClose} />
    </header>
    <div className="boundary-dialog-body">{children}</div>
  </dialog>;
}

function ActionButton({ action, act, ready }: { action: AvailableAction; act: (id: BoundaryAction) => void; ready: boolean }) {
  const reasonId = useId();
  const Icon = ACTION_ICONS[action.id];
  const description = !ready ? '等待现场载入' : action.enabled ? action.detail : action.reason || '当前不可执行';
  return <div className="boundary-action-wrap">
    <button type="button" className="experience-action boundary-action" data-action={action.id}
      disabled={!ready || !action.enabled} aria-describedby={reasonId} title={description} onClick={() => act(action.id)}>
      <Icon size={18} aria-hidden="true" /><span>{action.label}</span><ArrowRight size={15} aria-hidden="true" />
    </button>
    <p id={reasonId}>{description}</p>
  </div>;
}

function EventList({ events, openSources }: { events: BoundaryEvent[]; openSources?: (id?: string) => void }) {
  return <ol className="boundary-events">{events.map(event => <li key={event.id} data-event-kind={event.kind}>
    <time>T+{formatTime(event.at)}</time><div><p>{event.text}</p>
      {openSources && event.refs.length > 0 && <div className="boundary-evidence-links">{event.refs.map(id =>
        <button type="button" key={id} onClick={() => openSources(id)} aria-label={`查看案例依据 ${id}`}>
          <BookOpen size={13} aria-hidden="true" />{id}
        </button>)}</div>}
    </div>
  </li>)}{events.length === 0 && <li className="boundary-empty">这个时段暂无已记录事件。</li>}</ol>;
}

function TeamStrip({ view }: { view: BoundaryView }) {
  return <footer className="boundary-resources boundary-bottom" data-scene-occluder aria-label="队伍与外部请求">
    <div className="boundary-teams">{view.teams.map(team => <section key={team.id} className="boundary-team"
      data-team={team.id} data-status={team.status} aria-label={`${team.id}，${TEAM_STATUS[team.status]}`}>
      <div className="boundary-team-heading"><Users size={16} aria-hidden="true" /><strong>{team.id}</strong><span>{TEAM_STATUS[team.status]}</span></div>
      <p>{team.task ? ACTION_NAMES[team.task] : team.id === '巡查队' ? '核查 · 劝导 · 复核' : '旅客引导 · 通道分流'}
        {team.status === 'travelling' && <time>预计 T+{formatTime(team.arrivesAt)}</time>}</p>
      <progress max={1} value={team.status === 'idle' ? 0 : Math.max(0, Math.min(1, team.progress))}
        aria-label={`${team.id}任务进度`} />
    </section>)}</div>
    <section className="boundary-request" data-request={view.request.status} aria-label="有权主体请求状态">
      <div><Send size={16} aria-hidden="true" /><strong>外部请求</strong><span>{BOUNDARY_REQUEST_LABELS[view.request.status]}</span></div>
      <p>{view.request.message || '劝导未奏效后，可请求有权主体。'}</p>
    </section>
  </footer>;
}

function HistoryChart({ history, sample }: { history: BoundarySample[]; sample: BoundarySample | undefined }) {
  const titleId = useId();
  if (!history.length) return <p className="boundary-empty">本轮暂无可对照的历史记录。</p>;
  const width = 680, height = 190, left = 42, right = 16, top = 18, bottom = 34;
  const end = Math.max(1, history.at(-1)?.at ?? 1);
  const ceiling = Math.max(5, Math.ceil(Math.max(...history.map(point => Math.max(point.waiting, point.roleWaiting))) / 5) * 5);
  const x = (at: number) => left + at / end * (width - left - right);
  const y = (waiting: number) => height - bottom - waiting / ceiling * (height - top - bottom);
  return <div className="boundary-history-chart">
    <div className="boundary-chart-key"><span><i />世界记录</span><span><i />角色报告</span></div>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={titleId}>
      <title id={titleId}>等待人数随时间变化。实线为世界记录，虚线为角色当时最近报告中的人数。</title>
      {[0, 1, 2, 3, 4].map(tick => <g key={tick}>
        <line x1={left} x2={width - right} y1={y(ceiling * tick / 4)} y2={y(ceiling * tick / 4)} stroke="#d8dedb" />
        <text x={left - 10} y={y(ceiling * tick / 4) + 4} textAnchor="end">{Math.round(ceiling * tick / 4)}</text>
        <text x={x(end * tick / 4)} y={height - 9} textAnchor="middle">{formatTime(end * tick / 4)}</text>
      </g>)}
      <text x={left} y={12}>人</text>
      <polyline points={history.map(point => `${x(point.at)},${y(point.waiting)}`).join(' ')} stroke="#28604c" fill="none" strokeWidth={2.4} strokeLinejoin="round" />
      <polyline points={history.map(point => `${x(point.at)},${y(point.roleWaiting)}`).join(' ')} stroke="#ad513d" fill="none" strokeWidth={2.4} strokeDasharray="6 4" strokeLinejoin="round" />
      {sample && <line x1={x(sample.at)} x2={x(sample.at)} y1={top} y2={height - bottom} stroke="#283831" strokeDasharray="3 3" />}
    </svg>
  </div>;
}

function Debrief({ controller, runAgain, openSources, onPrepare, onMenu }: {
  controller: BoundaryController; runAgain: (action: () => void) => void; openSources: (id?: string) => void;
} & ExperienceSessionProps) {
  const result = controller.view.result!;
  const [index, setIndex] = useState(Math.max(0, result.history.length - 1));
  const sample = result.history[Math.min(index, result.history.length - 1)];
  const at = sample?.at ?? controller.view.time;
  const events = result.events.filter(event => event.at <= at);
  return <div className="boundary-debrief" data-at={at}>
    <section className="boundary-outcome"><Flag size={24} aria-hidden="true" /><div><h3>{result.title}</h3><p>{result.summary}</p></div></section>
    <BoundaryStakeholderResults view={controller.view}/>
    <section className="boundary-debrief-section"><h3><Flag size={16} aria-hidden="true"/>仍需继续处理</h3>
      {result.pending.length ? <ul>{result.pending.map((pending, i) => <li key={i}>{pending}</li>)}</ul> : <p>本轮记录未列出待办事项，不代表各方已正式验收。</p>}
    </section>
    <ScenarioDesignNotes scenario="boundary-02"/>
    <details className="experience-debrief-details"><summary><List size={17} aria-hidden="true"/>详细复盘与重演<ChevronDown size={17} aria-hidden="true"/></summary>
    <div className="boundary-debrief-layout"><div>
      <section className="boundary-debrief-section">
        <h3>现场变化与当时信息</h3>
        <HistoryChart history={result.history} sample={sample} />
        <div className="boundary-scrub">
          <IconButton label="上一条快照" icon={ChevronLeft} action="history-previous" disabled={!sample || index === 0} onClick={() => setIndex(value => value - 1)} />
          <label><span className="experience-sr-only">复盘历史时刻</span><input type="range" aria-label="复盘历史时刻"
            min={0} max={Math.max(0, result.history.length - 1)} step={1} value={index} disabled={!sample}
            onChange={event => setIndex(Number(event.target.value))} /></label>
          <IconButton label="下一条快照" icon={ChevronRight} action="history-next" disabled={!sample || index >= result.history.length - 1} onClick={() => setIndex(value => value + 1)} />
          <output>T+{formatTime(at)}</output>
        </div>
        {sample && <div className="boundary-snapshots">
          <section data-record="world" data-at={sample.at}><span className="experience-eyebrow"><List size={14} aria-hidden="true" />世界记录</span>
            <h4>等待 <strong>{sample.waiting}</strong> 人</h4><p>记录 T+{formatTime(sample.at)}</p>
            <dl><div><dt>通道占用</dt><dd>{sample.blocked ? '仍在占用' : '未被占用'}</dd></div>
              <div><dt>服务分流</dt><dd>{sample.guided ? '执行中' : '未在执行'}</dd></div>
              <div><dt>外部请求</dt><dd>{BOUNDARY_REQUEST_LABELS[sample.request]}</dd></div></dl>
          </section>
          <section data-record="role" data-observed-at={sample.observedAt}><span className="experience-eyebrow"><Eye size={14} aria-hidden="true" />角色当时报告</span>
            <h4>报告所见 <strong>{sample.roleWaiting}</strong> 人</h4>
            <p>观察 {sample.observedAt < 0 ? '尚未记录' : `T+${formatTime(sample.observedAt)}`}</p>
            <p className="boundary-snapshot-note">{sample.observedAt < sample.at ? '这份报告早于所选时刻，后续变化仍待核查。' : '这份报告与所选快照同一时刻。'}</p>
          </section>
        </div>}
      </section>
      <section className="boundary-debrief-section"><div className="boundary-section-heading"><h3>事件记录</h3><span>T+{formatTime(at)} 及以前</span></div>
        <div className="boundary-timeline"><EventList events={events} openSources={openSources} /></div>
      </section>
    </div><div>
      <section className="boundary-debrief-section"><h3>结果依据</h3>
        {result.reasons.length ? <ul>{result.reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul> : <p className="boundary-empty">本轮未列出结果依据。</p>}
        <dl className="boundary-metrics"><div><dt>完成通行</dt><dd>{result.completed}<small> 人</small></dd></div>
          <div><dt>累计等待</dt><dd>{result.waitMinutes.toFixed(1)}<small> 人·分钟</small></dd></div>
          <div><dt>队伍占用</dt><dd>{result.teamMinutes.toFixed(1)}<small> 队·分钟</small></dd></div></dl>
      </section>
      <section className="boundary-debrief-section"><h3><Flag size={16} aria-hidden="true" />未完成事项</h3>
        {result.pending.length ? <ul>{result.pending.map((pending, i) => <li key={i}>{pending}</li>)}</ul> : <p>本轮记录未列出待办事项。</p>}
        <button type="button" className="boundary-source-command" onClick={() => openSources('E09')}><BookOpen size={15} aria-hidden="true" />E09 · 完成与验收</button>
      </section>
      <section className="boundary-debrief-section"><h3>回到行动检查点</h3>
        <div className="boundary-checkpoints">{controller.checkpoints.map((checkpoint, i) => <button type="button" key={`${i}-${checkpoint.at}`}
          data-action="retry-checkpoint" data-checkpoint={i} onClick={() => runAgain(() => controller.retry(i))}>
          <Undo2 size={17} aria-hidden="true" /><span><strong>{i + 1} · {ACTION_NAMES[checkpoint.action]}</strong><small>T+{formatTime(checkpoint.at)}</small></span><ArrowRight size={15} aria-hidden="true" />
        </button>)}</div>
        {!controller.checkpoints.length && <p className="boundary-empty">本轮暂无行动检查点，可从相同初始条件再试。</p>}
        <div className="boundary-retry-actions"><button type="button" className="boundary-command" data-action="retry" onClick={() => runAgain(() => controller.restart())}>
          <RotateCcw size={16} aria-hidden="true" />再试一次</button>
          <button type="button" className="boundary-command boundary-command-secondary" data-action="replay" onClick={() => runAgain(controller.replay)}><Play size={16} aria-hidden="true" />重放本轮</button></div>
      </section>
    </div></div>
    <section className="boundary-discussion"><h3><MessageSquare size={17} aria-hidden="true" />课堂讨论</h3>
      <ol>{QUESTIONS.map((fallback, i) => <li key={i}>{result.questions[i] || fallback}</li>)}</ol>
    </section>
    </details>
    <TeachingReflection scenario="boundary-02"/>
    <DebriefExport record={{ scenario: 'S02', title: result.title, seed: controller.view.seed,
      conditions: `现场条件：${FIXTURE_LABELS[controller.view.fixture]}；有权主体资源：${AUTHORITY_LABELS[controller.view.authorityFixture]}`,
      reasons: result.reasons, pending: result.pending, events: result.events }} />
    <div className="boundary-debrief-footer"><span>教学仿真 · 种子 {controller.view.seed}</span>
      {!onPrepare && <a className="boundary-command boundary-command-secondary" data-action="next-s01" href={scenarioUrl('parking-01')}><ArrowRight size={16} aria-hidden="true" />进入 S01 · {getMission('parking-01').title}</a>}
    </div>
    <SessionFinish scenario="boundary-02" onPrepare={onPrepare} onMenu={onMenu}/>
  </div>;
}

function Sources({ focus }: { focus?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (focus) ref.current?.querySelector(`[data-source="${SOURCES.find(source => source.id === focus)?.id ?? 'E03'}"]`)?.scrollIntoView({ block: 'nearest' }); }, [focus]);
  return <div ref={ref} className="boundary-sources">
    <p className="boundary-source-note"><CircleAlert size={17} aria-hidden="true" />本情景按案例中的职责关系改编。摊贩、对话、人数、耗时和响应条件均为教学合成；具体地点未知，不对应案例中的某次真实事件。</p>
    <section className="boundary-actor-sources"><h3>主体与职责</h3><dl>
      <div><dt>平台协调员</dt><dd>组织已承接服务，汇集证据。</dd></div>
      <div><dt>巡查队</dt><dd>核查、劝导与现场回传。</dd></div>
      <div><dt>服务队</dt><dd>旅客引导与服务分流。</dd></div>
      <div><dt>有权主体</dt><dd>依法判断与处理；具体归口需核验。</dd></div>
      <div><dt>机器</dt><dd>提供问题线索，不直接形成结论。</dd></div>
    </dl></section>
    {SOURCES.map(source => <section key={source.id} data-source={source.id} data-selected={source.id === focus}>
      <div><span>{source.id}</span><h3>{source.title}</h3></div><small>{source.location}</small><p>{source.text}</p>
    </section>)}
    <p className="boundary-source-caption">以上为案例依据摘要，不是逐字引文。页面表达案例材料中的权限边界，不推定现行法律授权；现场位置与空间关系为示意。</p>
  </div>;
}

function Settings({ controller, reducedMotion, setReducedMotion, apply }: {
  controller: BoundaryController; reducedMotion: boolean; setReducedMotion: (value: boolean) => void;
  apply: (fixture: BoundaryFixture, authority: AuthorityFixture) => void;
}) {
  const [fixture, setFixture] = useState(controller.view.fixture);
  const [authority, setAuthority] = useState(controller.view.authorityFixture);
  return <div className="boundary-settings">
    <label className="boundary-settings-row"><span>模拟速度</span><select aria-label="现场模拟速度" value={controller.speed} onChange={event => controller.setSpeed(Number(event.target.value))}>
      {[1, 2, 4, 6, 12].map(speed => <option key={speed} value={speed}>{speed}×</option>)}</select></label>
    <label className="boundary-settings-row boundary-switch"><span>减少镜头运动</span><input type="checkbox" role="switch" checked={reducedMotion} onChange={event => setReducedMotion(event.target.checked)} /></label>
    <button type="button" className="boundary-command boundary-command-secondary boundary-settings-reset" data-action="restart"
      onClick={() => apply(controller.view.fixture, controller.view.authorityFixture)}><RotateCcw size={17} aria-hidden="true" />复位本轮</button>
    <fieldset><legend>教学条件</legend>
      <label className="boundary-settings-row"><span>现场预设</span><select aria-label="现场预设" value={fixture} onChange={event => setFixture(event.target.value as BoundaryFixture)}>
        <option value="refusal">劝导未奏效</option><option value="cooperative">配合劝导</option><option value="false_alarm">机器误报</option>
      </select></label>
      <label className="boundary-settings-row"><span>有权主体资源</span><select aria-label="有权主体资源" value={authority} onChange={event => setAuthority(event.target.value as AuthorityFixture)}>
        <option value="busy">任务繁忙</option><option value="available">可以安排</option>
      </select></label>
      <button type="button" className="boundary-command" data-action="apply-settings" onClick={() => apply(fixture, authority)}><RotateCcw size={17} aria-hidden="true" />应用并复位</button>
    </fieldset>
  </div>;
}

function BoundaryShell({config, onConfigChange, onNewRound, onPrepare, onMenu}: ExperienceSessionProps) {
  const controller: BoundaryController = useBoundaryExperience(config, onNewRound, onConfigChange);
  const { view, paused } = controller;
  const controllerRef = useRef(controller);
  controllerRef.current = controller;
  const rootRef = useRef<HTMLElement>(null);
  const [focus, setFocus] = useState<BoundaryFocus>('incident');
  const [modal, setModal] = useState<ModalKind>(null);
  const [returnModal, setReturnModal] = useState<ModalKind>(null);
  const [destination, setDestination] = useState<ScenarioId | 'menu'>('menu');
  const [sourceFocus, setSourceFocus] = useState<string | undefined>();
  const [reportOpen, setReportOpen] = useState(false);
  const [reducedMotion, setMotion] = useState(() => config?.reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const setReducedMotion = (value: boolean) => {setMotion(value); onConfigChange?.({reducedMotion: value});};
  const persistSpeed = (value: number) => {controller.setSpeed(value); onConfigChange?.({speed: value});};
  const [fullscreen, setFullscreen] = useState(false);
  const [sceneRevision, setSceneRevision] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneProblem, setSceneProblem] = useState('');
  const [loadSlow, setLoadSlow] = useState(false);
  const [localMessage, setLocalMessage] = useState('');
  const [dismissedMessage, setDismissedMessage] = useState('');
  const resumeAfterModal = useRef(false);
  const resumeAfterRecovery = useRef(false);
  const previousFocus = useRef<HTMLElement | null>(null);
  const shownResult = useRef<BoundaryResult | null>(null);
  const ready = controller.ready && sceneReady && !sceneProblem;
  const guidance = boundaryGuidance(view);
  const primary = guidance.primary.map(id => view.actions.find(action => action.id === id)).filter((action): action is AvailableAction => !!action);
  const otherActions = view.actions.filter(action => !guidance.primary.includes(action.id));
  const notification = localMessage || (controller.message !== dismissedMessage ? controller.message : '');

  useEffect(() => {
    const panel = rootRef.current?.querySelector('.boundary-side');
    if (panel) panel.scrollTop = 0;
  }, [guidance.title]);

  useEffect(() => {
    if (!notification) return;
    const timer = window.setTimeout(() => {setLocalMessage(''); setDismissedMessage(controller.message);}, 6000);
    return () => window.clearTimeout(timer);
  }, [notification, controller.message]);

  useEffect(() => {
    if (!view.result) { shownResult.current = null; return; }
    if (shownResult.current === view.result) return;
    shownResult.current = view.result;
    resumeAfterModal.current = false;
    if (!controllerRef.current.paused) controllerRef.current.togglePause();
    if (!modal) previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setReturnModal(null);
    setModal('debrief');
  }, [view.result]);
  useEffect(() => {
    if (ready) { setLoadSlow(false); return; }
    const timer = window.setTimeout(() => setLoadSlow(true), 15000);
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
      const current = controllerRef.current;
      resumeAfterRecovery.current = !current.paused && !current.view.ended;
      if (resumeAfterRecovery.current) current.togglePause();
      setSceneReady(false);
      setSceneProblem('图形连接已中断，请重新载入现场。');
    };
    root?.addEventListener('webglcontextlost', lost, true);
    return () => root?.removeEventListener('webglcontextlost', lost, true);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || modal || !ready || controllerRef.current.view.ended) return;
      if (event.target instanceof Element && event.target.closest('button, input, select, textarea, summary, a, [contenteditable]')) return;
      event.preventDefault();
      controllerRef.current.togglePause();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, ready]);

  function openModal(kind: Exclude<ModalKind, null>) {
    if (!modal) {
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      resumeAfterModal.current = !controllerRef.current.paused && !controllerRef.current.view.ended;
      if (resumeAfterModal.current) controllerRef.current.togglePause();
    }
    setModal(kind);
  }
  function closeModal(restore = true) {
    if (returnModal && restore) { setModal(returnModal); setReturnModal(null); return; }
    setModal(null);
    setReturnModal(null);
    if (restore && resumeAfterModal.current && !controllerRef.current.view.ended) {
      if (ready && controllerRef.current.paused) controllerRef.current.togglePause();
      else if (!ready) resumeAfterRecovery.current = true;
    }
    resumeAfterModal.current = false;
    const previous = previousFocus.current;
    requestAnimationFrame(() => { if (previous?.isConnected) previous.focus({ preventScroll: true }); });
  }
  function openSources(id?: string) {
    setSourceFocus(id);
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
  function runAgain(action: () => void) {
    closeModal(false);
    setFocus('incident');
    setLocalMessage('');
    setDismissedMessage('');
    action();
    if (!ready) {
      controller.togglePause();
      resumeAfterRecovery.current = true;
    }
  }
  function act(id: BoundaryAction) {
    controller.act(id);
    setFocus(id === 'guide' || id === 'recall' ? 'approach' : 'incident');
  }
  function retryScene() {
    const current = controllerRef.current;
    if (!current.paused && !current.view.ended) { resumeAfterRecovery.current = true; current.togglePause(); }
    setSceneReady(false);
    setSceneProblem('');
    setLoadSlow(false);
    setSceneRevision(value => value + 1);
  }
  function onSceneReady() {
    setSceneReady(true);
    controllerRef.current.setReady();
    if (resumeAfterRecovery.current && controllerRef.current.paused && !modal && !controllerRef.current.view.ended) controllerRef.current.togglePause();
    resumeAfterRecovery.current = false;
  }
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (rootRef.current?.requestFullscreen) await rootRef.current.requestFullscreen();
      else setLocalMessage('当前浏览器未提供全屏模式。');
    } catch { setLocalMessage('全屏请求未完成，现场仍可操作。'); }
  }

  return <main ref={rootRef} className="experience-app boundary-app" data-ready={ready} data-scenario="boundary-02"
    data-paused={paused || !!modal || !ready} data-reduced-motion={reducedMotion}>
    <div className="experience-world boundary-world" aria-label="人行通道教学现场">
      <BoundaryErrorBoundary key={sceneRevision} onRetry={retryScene} onError={() => {
        const current = controllerRef.current;
        resumeAfterRecovery.current = !current.paused && !current.view.ended;
        if (resumeAfterRecovery.current) current.togglePause();
        setSceneReady(false);
        setSceneProblem('3D 现场加载未完成，请重试。');
      }}><Suspense fallback={null}><BoundaryScene view={view} focus={focus} paused={paused || !!modal || !ready}
        reducedMotion={reducedMotion} onSelect={setFocus} onReady={onSceneReady} /></Suspense></BoundaryErrorBoundary>
    </div>
    <header className="boundary-header">
      <div className="boundary-brand"><h1>南京南站：协同现场</h1><p>交控万物 · 当班运营协调员</p></div>
      <div className="boundary-scenario"><ScenarioSelect value="boundary-02" onSelect={onPrepare ? requestPreparation : undefined} onMenu={onMenu ? () => requestPreparation('menu') : undefined}/></div>
      <div className="boundary-clock"><span>{view.ended ? '本轮结束' : !ready ? '准备现场' : paused || modal ? '现场暂停' : '现场运行'}</span><strong>T+{formatTime(view.time)}</strong></div>
      <div className="boundary-tools">
        <IconButton label={paused ? '继续运行' : '暂停运行'} icon={paused ? Play : Pause} action="pause" onClick={controller.togglePause} disabled={!ready || view.ended} />
        <IconButton label="复位本轮" icon={RotateCcw} action="restart" onClick={() => runAgain(() => controller.restart())} />
        <IconButton label={fullscreen ? '退出全屏' : '进入全屏'} icon={fullscreen ? Minimize : Maximize} action="fullscreen" onClick={() => void toggleFullscreen()} />
        <IconButton label="体验设置" icon={Settings2} action="settings" onClick={() => openModal('settings')} />
        <IconButton label="案例依据" icon={BookOpen} action="sources" onClick={() => openSources()} />
      </div>
    </header>
    <nav className="boundary-locations" aria-label="现场位置">{LOCATIONS.map(location => <button type="button" key={location.id}
      data-focus={location.id} data-action={`focus-${location.id}`} aria-pressed={focus === location.id} onClick={() => setFocus(location.id)}>
      <location.icon size={16} aria-hidden="true" /><span>{location.label}</span>
    </button>)}<a className="experience-icon boundary-icon boundary-return" href={stationUrl()} aria-label="回到全站空间" title="回到全站空间"><ArrowLeft size={18} aria-hidden="true" /></a></nav>
    <div className="boundary-scene-caption"><span>{MISSION.code} · {MISSION.title}</span><small>教学合成情景 · 地点未知 · 空间示意</small></div>
    {(!ready || sceneProblem) && <section className="boundary-recovery" role={sceneProblem ? 'alert' : 'status'}>
      {sceneProblem ? <CircleAlert size={27} aria-hidden="true" /> : <LoaderCircle size={25} className="experience-spinner" aria-hidden="true" />}
      <h2>{sceneProblem ? '现场需要重新载入' : '正在准备现场'}</h2><p>{sceneProblem || (loadSlow ? '加载时间较长，可重新尝试。' : '模拟时钟等待 3D 现场就绪。')}</p>
      {(sceneProblem || loadSlow) && <button type="button" className="boundary-command" data-action="reload" onClick={retryScene}><RotateCcw size={16} aria-hidden="true" />重试加载</button>}
    </section>}
    <div className="boundary-operations">
      <aside className="boundary-side" aria-label="现场报告与行动">
        <StepGuide scenario="boundary-02" guidance={guidance} onParticipants={() => openModal('actors')} onStory={() => openModal('story')}/>
        <section className="boundary-actions" aria-label="当前主要行动">
          {view.ended ? <button type="button" className="boundary-command" disabled={!view.result} data-action="debrief" onClick={() => openModal('debrief')}><List size={17} aria-hidden="true" />查看本轮复盘</button> : <>
            <h2 className="experience-sr-only">当前行动</h2><div className="boundary-primary">{primary.map(action => <ActionButton key={action.id} action={action} ready={ready} act={act} />)}</div>
            {notification && <p className="boundary-inline-feedback" role="status">{notification}</p>}
            {otherActions.length > 0 && <details className="boundary-more-actions"><summary><List size={15} aria-hidden="true" />其他行动<ChevronDown size={15} aria-hidden="true" /></summary>
              <div>{otherActions.map(action => <ActionButton key={action.id} action={action} ready={ready} act={act} />)}</div>
            </details>}
          </>}
        </section>
        <WorkProcess scenario="boundary-02" guidance={guidance}/>
        <section className="boundary-report" data-stale={view.stale}>
          <div className="boundary-section-heading"><span className="experience-eyebrow"><Radio size={14} aria-hidden="true" />{BOUNDARY_KNOWLEDGE_LABELS[view.knowledge]}</span>
            <IconButton label={reportOpen ? '收起现场报告' : '展开现场报告'} icon={ChevronDown} action="toggle-report" pressed={reportOpen} onClick={() => setReportOpen(value => !value)} /></div>
          <div className="boundary-report-details" data-open={reportOpen}>
            <p className="boundary-authority">{view.authority}</p>
            <div className="boundary-observation"><span>{view.report.source || '最近报告'}{view.stale && <b> · 旧观察</b>}</span><strong>{view.report.waiting}<small> 人等待</small></strong></div>
            <div className="boundary-report-times"><span>观察 T+{formatTime(view.report.at)}</span><span>收到 T+{formatTime(view.report.receivedAt)}</span></div>
            <p className="boundary-report-text">{view.report.text}</p>
            {view.events.at(-1) && <p className="boundary-latest-event"><Clock3 size={13} aria-hidden="true" /><time>T+{formatTime(view.events.at(-1)!.at)}</time><span>{view.events.at(-1)!.text}</span></p>}
          </div>
        </section>
        <div className="experience-participant-section"><StakeholderPanel scenario="boundary-02" compact activeIds={guidance.activeIds} statuses={guidance.statuses}
          onLocate={location => {if (['hub', 'incident', 'approach'].includes(location)) setFocus(location as BoundaryFocus);}}/></div>
      </aside>
      <TeamStrip view={view} />
    </div>
    {modal && <Modal kind={modal} title={modal === 'sources' ? '案例依据与改编范围' : modal === 'settings' ? '体验设置' : modal === 'leave' ? '返回准备？' : modal === 'actors' ? '参与者与诉求' : modal === 'story' ? '前情与本轮进展' : '本轮复盘'} onClose={() => closeModal()}>
      {modal === 'sources' && <Sources focus={sourceFocus} />}
      {modal === 'settings' && <Settings controller={{...controller, setSpeed: persistSpeed}} reducedMotion={reducedMotion} setReducedMotion={setReducedMotion} apply={(fixture, authority) => runAgain(() => controller.restart(fixture, authority))} />}
      {modal === 'leave' && <LeaveRun destination={destination === 'menu' ? 'menu' : 'briefing'} onCancel={() => closeModal()} onConfirm={leaveRun}/>}
      {modal === 'actors' && <StakeholderPanel scenario="boundary-02" activeIds={guidance.activeIds} statuses={guidance.statuses}
        onLocate={location => {if (['hub', 'incident', 'approach'].includes(location)) {setFocus(location as BoundaryFocus); closeModal();}}}/>}
      {modal === 'story' && <ScenarioProgress scenario="boundary-02" guidance={guidance} events={view.events}/>}
      {view.result && <div hidden={modal !== 'debrief'}><Debrief controller={controller} runAgain={runAgain} openSources={openSources} onPrepare={onPrepare} onMenu={onMenu}/></div>}
    </Modal>}
  </main>;
}

export default function BoundaryApp(props: ExperienceSessionProps) {
  return <BoundaryErrorBoundary fullScreen><BoundaryShell {...props}/></BoundaryErrorBoundary>;
}
