import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, AudioLines, Check, ChevronDown, ChevronUp, CircleHelp, ClipboardCheck, Download, Eye, Footprints, HandHeart, Info, Map, MapPin, Pause, Play, Radio, RotateCcw, Settings2, TrainFront, Undo2, Users, VolumeX, X } from 'lucide-react';
import type { ActionId, CameraMode, HudProps, ZoneId } from './types';
import { actionAvailability, formatTime } from './simulation';
import './game.css';

const actions: { id: ActionId; label: string; icon: typeof Eye }[] = [
  { id: 'verify', label: '核验现场', icon: ClipboardCheck },
  { id: 'guide', label: '场内引导', icon: Footprints },
  { id: 'coordinate', label: '请求道路协同', icon: Radio },
  { id: 'relief', label: '旅客支援', icon: HandHeart },
  { id: 'release', label: '撤回引导', icon: Undo2 },
];
const zones: { id: ZoneId; label: string; code: string }[] = [
  { id: 'arrival', label: '到达口', code: 'A' }, { id: 'parking', label: '停车接口', code: 'B' },
  { id: 'road', label: '道路接续', code: 'C' }, { id: 'service', label: '值守点', code: 'D' },
];
const cameras: { id: CameraMode; label: string; icon: typeof Eye }[] = [
  { id: 'overview', label: '全站俯视', icon: Map }, { id: 'street', label: '现场行走', icon: Footprints }, { id: 'follow', label: '跟随角色', icon: Eye },
];
type Direction = Parameters<HudProps['onMove']>[0];
const directions: { id: Direction; label: string; icon: typeof Eye }[] = [
  { id: 'forward', label: '向前', icon: ArrowUp }, { id: 'left', label: '向左', icon: ArrowLeft },
  { id: 'back', label: '向后', icon: ArrowDown }, { id: 'right', label: '向右', icon: ArrowRight },
];

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); previous?.focus(); };
  }, []);
  return <dialog ref={ref} className="sg-dialog" aria-label={title} onCancel={(event) => { event.preventDefault(); onClose(); }} onKeyDown={(event) => event.stopPropagation()} onKeyUp={(event) => event.stopPropagation()}>
    <header className="sg-dialog-heading"><h2>{title}</h2><button autoFocus className="sg-icon" onClick={onClose} title="关闭" aria-label="关闭"><X size={18} /></button></header>
    {children}
  </dialog>;
}

export default function GameHUD(props: HudProps) {
  const { state, paused, speed, muted, cameraMode, zone, quality } = props;
  const [expanded, setExpanded] = useState(false);
  const [modal, setModal] = useState<'help' | 'sources' | 'restart' | 'result' | null>(null);
  const held = useRef(new Set<Direction>());
  const moveRef = useRef(props.onMove);
  moveRef.current = props.onMove;
  const stopMovement = () => { held.current.forEach((direction) => moveRef.current(direction, false)); held.current.clear(); };
  useEffect(() => {
    const stop = () => { held.current.forEach((direction) => moveRef.current(direction, false)); held.current.clear(); };
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stop);
    return () => { stop(); window.removeEventListener('blur', stop); document.removeEventListener('visibilitychange', stop); };
  }, []);
  useEffect(() => { stopMovement(); }, [cameraMode, paused, modal, state.status]);
  useEffect(() => { if (state.status !== 'playing') setModal('result'); else setModal(null); }, [state.status]);

  const remaining = (at: number) => formatTime(Math.max(0, Math.ceil(at - state.time)));
  const statusFor = (id: ActionId) => {
    if (id === 'verify' && state.verification === 'active') return `核验中 · ${remaining(state.verifyAt)}`;
    if (id === 'verify' && state.verified) return '已核验';
    if (id === 'guide' && state.guiding) return '引导执行中';
    if (id === 'coordinate' && state.coordination === 'active') return `等待回执 · ${remaining(state.coordinateAt)}`;
    if (id === 'coordinate' && state.coordination === 'done') return '已收到道路侧回执';
    if (id === 'relief' && state.relief === 'active') return `${state.time < state.reliefAt - 36 ? '支援途中' : '现场服务中'} · ${remaining(state.reliefAt)}`;
    if (id === 'relief' && state.relief === 'done') return '支援已完成';
    return '';
  };
  const restart = () => { stopMovement(); setModal(null); setExpanded(false); props.onRestart(); };
  const latest = state.logs[state.logs.length - 1];
  const maxQueue = Math.max(1, ...state.history.map((point) => point.queue));
  const maxTime = Math.max(1, state.time, ...state.history.map((point) => point.time));
  const graph = state.history.map((point) => `${12 + point.time / maxTime * 436},${104 - point.queue / maxQueue * 90}`).join(' ');
  const resultMetrics = [
    ['当前队列', `${Math.round(state.queue)} 辆`], ['队列峰值', `${Math.round(state.peakQueue)} 辆`],
    ['累计到达', `${Math.round(state.arrived)} 辆`], ['累计离开', `${Math.round(state.departed)} 辆`],
    ['车辆累计等待', `${(state.waitTotal / 60).toFixed(1)} 车·分钟`], ['旅客预计等待', `${Math.round(state.pedestrianWait)} 秒`],
    ['外溢持续', formatTime(state.overflowSeconds)], ['持续稳定', formatTime(state.stableSeconds)],
  ];

  return <div className="sg-hud">
    <header className="sg-topbar">
      <div className="sg-brand"><TrainFront size={28} aria-hidden="true" /><div><h1>南京南站</h1><span>NANJING SOUTH</span></div></div>
      <div className="sg-chapter"><span>第一章 · 接驳时刻</span><small>旧版教学原型 · 建筑待替换</small></div>
      <div className="sg-tools">
        <button className="sg-icon" title={muted ? '开启声音' : '关闭声音'} aria-label={muted ? '开启声音' : '关闭声音'} aria-pressed={!muted} onClick={props.onMute}>{muted ? <VolumeX /> : <AudioLines />}</button>
        <button className="sg-icon" title={`画质：${quality === 'high' ? '精细' : '流畅'}，点击切换`} aria-label={`切换画质，当前${quality === 'high' ? '精细' : '流畅'}`} aria-pressed={quality === 'high'} onClick={props.onQuality}><Settings2 /></button>
        <button className="sg-icon" title="案例来源" aria-label="案例来源" onClick={() => setModal('sources')}><Info /></button>
        <button className="sg-icon" title="操作帮助" aria-label="操作帮助" onClick={() => setModal('help')}><CircleHelp /></button>
        <button className="sg-icon" title="重新开始" aria-label="重新开始" onClick={() => setModal('restart')}><RotateCcw /></button>
      </div>
    </header>

    <div className="sg-scene-label"><MapPin size={14} /><span>{zones.find((item) => item.id === zone)?.label}</span><span className="sg-teaching">教学推演</span></div>

    <aside id="controls" tabIndex={-1} className={`sg-mission ${expanded ? 'is-expanded' : ''}`} aria-label="现场任务">
      <button className="sg-mission-toggle" aria-expanded={expanded} aria-controls="sg-mission-body" onClick={() => setExpanded(!expanded)}><span><span className="sg-dot" />接驳疏导 <small>{Math.round(state.queue)} 辆等待</small></span>{expanded ? <ChevronDown size={18} /> : <ChevronUp size={18} />}</button>
      <div className="sg-mission-body" id="sg-mission-body">
        <div className="sg-mission-heading"><span>01 / 现场任务</span><span className="sg-teaching">教学推演</span></div>
        <h2>让接驳重新畅通</h2><p className="sg-objective">核实瓶颈，安排人员，跟进道路侧回执。</p>
        <dl className="sg-live-metrics"><div><dt>排队车辆</dt><dd>{Math.round(state.queue)}<small> 辆</small></dd></div><div><dt>待援旅客</dt><dd>{Math.round(state.pedestrians)}<small> 人</small></dd></div></dl>
        <div className="sg-staff"><Users size={14} /><span>可用人员</span><strong>{Math.max(0, state.staffTotal - state.staffBusy)} / {state.staffTotal}</strong></div>
        <div className="sg-actions">{actions.map(({ id, label, icon: Icon }) => {
          const available = actionAvailability(state, id);
          const progress = statusFor(id);
          const blocked = !available.enabled || state.status !== 'playing';
          return <div className="sg-action" key={id}><button disabled={blocked} onClick={() => props.onAction(id)} aria-describedby={`sg-reason-${id}`} title={progress || available.reason || label}><Icon size={17} /><span>{label}</span><ArrowRight size={15} /></button><small id={`sg-reason-${id}`} className={progress ? 'sg-progress' : ''}>{progress || available.reason || '可执行'}</small></div>;
        })}</div>
        <div className="sg-report" role="status" aria-live="polite"><span>现场回报 {latest && <time>{formatTime(latest.time)}</time>}</span><strong>{latest?.title || '等待现场信息'}</strong><p>{latest?.detail || '值守人员已就位。'}</p></div>
      </div>
    </aside>

    {paused && state.status === 'playing' && <button className="sg-paused" onClick={props.onPause}><Play size={16} />已暂停 · 继续推演</button>}
    {state.status !== 'playing' && modal !== 'result' && <button className="sg-paused" onClick={() => setModal('result')}><ClipboardCheck size={16} />查看本轮复盘</button>}

    {cameraMode !== 'overview' && <div className="sg-touch" aria-label="移动控制">{directions.map(({ id, label, icon: Icon }) => <button key={id} className={`sg-move sg-move-${id}`} title={label} aria-label={label} disabled={paused || state.status !== 'playing' || modal !== null}
      onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); held.current.add(id); props.onMove(id, true); }}
      onPointerUp={() => { held.current.delete(id); props.onMove(id, false); }} onPointerCancel={() => { held.current.delete(id); props.onMove(id, false); }} onLostPointerCapture={() => { held.current.delete(id); props.onMove(id, false); }}
      onKeyDown={(event) => { if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) { event.preventDefault(); held.current.add(id); props.onMove(id, true); } }}
      onKeyUp={(event) => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); held.current.delete(id); props.onMove(id, false); } }} onBlur={() => { held.current.delete(id); props.onMove(id, false); }}><Icon size={20} /></button>)}</div>}

    <footer className="sg-bottom">
      <div className="sg-navigation"><nav className="sg-zones" aria-label="场景区域">{zones.map((item) => <button key={item.id} aria-pressed={zone === item.id} onClick={() => props.onZone(item.id)}><span>{item.code}</span>{item.label}</button>)}</nav><nav className="sg-cameras" aria-label="镜头模式">{cameras.map(({ id, label, icon: Icon }) => <button key={id} className="sg-icon" aria-pressed={cameraMode === id} aria-label={label} title={label} onClick={() => props.onCamera(id)}><Icon size={18} /></button>)}</nav></div>
      <div className="sg-timeline"><button className="sg-icon" disabled={state.status !== 'playing'} title={paused ? '继续推演' : '暂停推演'} aria-label={paused ? '继续推演' : '暂停推演'} onClick={props.onPause}>{paused ? <Play size={17} /> : <Pause size={17} />}</button><time>T+ {formatTime(state.time)}</time><button className="sg-speed" title="切换推演速度" aria-label={`切换速度，当前${speed}倍`} onClick={props.onSpeed}>{speed}×</button><span className="sg-time-line" aria-hidden="true" /><span className="sg-timeline-state">{state.status === 'won' ? '通行恢复' : state.status === 'lost' ? '推演结束' : paused ? '推演暂停' : '推演进行中'}</span></div>
    </footer>

    {modal === 'restart' && <Dialog title="重新开始本轮？" onClose={() => setModal(null)}><p>本轮进度将被清除。可先导出记录，再重新推演。</p><div className="sg-dialog-actions"><button onClick={props.onExport}><Download size={16} />导出记录</button><button onClick={() => setModal(null)}>继续本轮</button><button className="sg-primary" onClick={restart}><RotateCcw size={16} />重新开始</button></div></Dialog>}
    {modal === 'sources' && <Dialog title="案例与教学设定" onClose={() => setModal(null)}><p>本关参考团队案例《从平台化到智能化：政企共创平台企业何以化解行政分割难题？》中“停车场里的博弈”和人工校验等讨论。</p><p>列车晚点、到达波次、人员配置、队列与回执延迟均为教学设定，不是真实运行数据。场景为教学示意，停车接口未绑定真实停车场编号。</p><p>机制说明见项目文档《08 · 3D 准游戏规划》《09 · 首关情景与决策设计》。模拟结果不代表官方运营标准或现实预测。</p></Dialog>}
    {modal === 'help' && <Dialog title="现场操作" onClose={() => setModal(null)}><dl className="sg-help"><div><dt>W / A / S / D</dt><dd>前后左右移动</dd></div><div><dt>方向键</dt><dd>前后左右移动</dd></div><div><dt>鼠标拖动</dt><dd>环绕观察现场</dd></div><div><dt>现场 / 跟随视角</dt><dd>手机使用方向按钮移动</dd></div><div><dt>Escape</dt><dd>关闭当前弹窗</dd></div></dl><p>行动受人员和现场核验状态限制。请求发出后，需等待模拟回执。</p></Dialog>}
    {modal === 'result' && <Dialog title={state.status === 'won' ? '通行恢复 · 本轮复盘' : '未能恢复 · 本轮复盘'} onClose={() => setModal(null)}><div className={`sg-outcome ${state.status === 'won' ? '' : 'sg-warning'}`}><Check size={20} /><span>{state.status === 'won' ? '已达到本关教学恢复条件' : '本轮未达到教学恢复条件'}</span><small>T+ {formatTime(state.time)}</small></div><dl className="sg-results">{resultMetrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><figure className="sg-graph"><figcaption>队列变化 <span>教学推演 · 车辆数</span></figcaption>{state.history.length > 0 ? <svg viewBox="0 0 460 124" role="img" aria-label={`本轮队列走势，记录最大值${Math.round(maxQueue)}辆，当前${Math.round(state.queue)}辆`}><path d="M12 14V104H448" fill="none" stroke="currentColor" opacity=".2" /><polyline points={graph} fill="none" stroke="var(--sg-jade)" strokeWidth="2.5" strokeLinejoin="round" /><text x="16" y="25">{Math.round(maxQueue)} 辆</text><text x="12" y="120">00:00</text><text x="448" y="120" textAnchor="end">{formatTime(state.time)}</text></svg> : <p>本轮暂无队列记录。</p>}</figure><h3>关键选择</h3><ol className="sg-review">{state.actions.slice(-3).map((action, index) => <li key={`${action.time}-${index}`}><time>{formatTime(action.time)}</time>{actions.find((item) => item.id === action.id)?.label}</li>)}{state.actions.length === 0 && <li>本轮未执行行动。</li>}</ol><p className="sg-unfinished">待跟进：{[state.verification === 'active' && '现场核验', state.coordination === 'active' && '道路侧回执', state.relief === 'active' && '旅客支援', state.guiding && '场内引导仍在执行'].filter(Boolean).join('、') || '无进行中的行动'}。仍有 {Math.round(state.queue)} 辆车排队、{Math.round(state.pedestrians)} 位旅客待援。</p><div className="sg-dialog-actions"><button onClick={props.onExport}><Download size={16} />导出复盘</button><button className="sg-primary" onClick={restart}><RotateCcw size={16} />再次推演</button></div></Dialog>}
  </div>;
}
