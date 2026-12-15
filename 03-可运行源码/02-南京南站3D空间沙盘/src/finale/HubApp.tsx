import { Suspense, useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowDown, ArrowRight, Box, ChevronDown, ChevronUp, Eye, Info, Layers3,
  DoorOpen, LoaderCircle, MapPin, Maximize, Minimize, Network, ParkingSquare,
  Pause, Play, RotateCcw, Landmark, Scissors, Send, Timer, TrainFront, Users, Waypoints, X,
} from 'lucide-react';
import HubScene from './HubScene';
import { decide, initialDemo, summary, type Decision, type DemoState } from './scenario';
import type { HubInspection, HubTestApi, HubView } from './hubTypes';
import { LocationLedger, ObjectEvidence } from './LocationEvidencePanel';
import {
  getMetro, getParking, METRO_GROUPS, METRO_LINES, METRO_OPENING_SOURCE, METRO_STRUCTURE_SOURCE, PARKING, PARKING_LEVEL_LABEL, parkingSources,
  type MetroId, type ParkingId, type TransportFocus, type TransportTab,
} from './transportData';
import './hub.css';
import GovernancePanel from './GovernancePanel';
import { initialGovernance, type GovernanceState } from './governanceTypes';
import { presentationConfig } from '../presentation';

const views: Record<HubView, { title: string; detail: string }> = {
  overview: { title: '全站总览', detail: '高架候车、站台、到达换乘与地下接驳' },
  section: { title: '站房剖切', detail: '从候车厅向下，观察站台与换乘空间' },
  exploded: { title: '垂直空间层序', detail: '楼层展开显示，层间距离已拉开' },
  waiting: { title: '3F · 高架候车', detail: '候车厅位于站台上方，检票后下行乘车' },
  rail: { title: '2F · 铁路站台', detail: '上接候车厅，下接出站与换乘空间' },
  arrival: { title: '1F · 到达换乘', detail: '位于铁路站台下方，连接南北广场及地下接驳' },
  parking: { title: '停车接驳', detail: '八个停车场，分别连接地面道路与步行空间' },
  metro: { title: '地铁换乘', detail: '两组站体经通道连接，站厅下接各自站台' },
  governance: { title: '一座枢纽，多重管理边界', detail: '三区交界背景 · 两套属地体系 · 多条专业权责' },
};

const spaceModes = [
  { id: 'overview', label: '全站', icon: Box },
  { id: 'section', label: '剖切', icon: Scissors },
  { id: 'exploded', label: '分层', icon: Layers3 },
] as const;

const modules = [
  { id: 'space', label: '空间', icon: Box },
  { id: 'districts', label: '行政区划', icon: Landmark },
  { id: 'actors', label: '主体分工', icon: Network },
] as const;

const initialMode = new URLSearchParams(window.location.search).get('mode');

const floors = [
  { id: 'waiting', floor: '3F', label: '候车' },
  { id: 'rail', floor: '2F', label: '站台' },
  { id: 'arrival', floor: '1F', label: '到达' },
  { id: 'parking', floor: 'P', label: '停车' },
  { id: 'metro', floor: 'M', label: '地铁' },
] as const;

const transportTabs = [
  { id: 'parking', label: '停车', icon: ParkingSquare },
  { id: 'metro', label: '地铁', icon: TrainFront },
] as const;

const transportFoci = [
  { id: 'network', label: '整体', icon: Network },
  { id: 'facility', label: '设施', icon: MapPin },
  { id: 'entrance', label: '出入口', icon: DoorOpen },
] as const;

function navigateTransportTabs(event: KeyboardEvent<HTMLDivElement>) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const current = tabs.indexOf(document.activeElement as HTMLButtonElement);
  if (current < 0) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
    : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  tabs[next]?.focus();
  tabs[next]?.click();
}

const actions = [
  { id: 'inspect', label: '核验场内外', detail: '补充出口与外围道路的现场依据', icon: Eye },
  { id: 'dispatch', label: '调派场内人员', detail: '交控万物在已承接的服务范围内派单', icon: Users },
  { id: 'road', label: '请求道路协同', detail: '向道路管理方提交请求，等待对方反馈与执行', icon: Send },
  { id: 'redirect', label: '加快入口放行', detail: '入口队列可能下降，接人区可能承压', icon: Waypoints },
] as const;

const pressure = (value: number) => value < 9 ? '低' : value < 17 ? '中' : '高';
// Keep the previous teaching simulation dormant while this presentation focuses on jurisdiction and responsibilities.
const ENABLE_DECISION_PRESENTATION = false;

function experienceUrl() {
  if (window.location.protocol !== 'file:') return './app.html?view=experience';
  const url = new URL(window.location.href);
  url.searchParams.set('view', 'experience'); url.searchParams.delete('scenario'); url.searchParams.delete('screen'); url.hash = 'experience';
  return url.href;
}

export default function HubApp() {
  const [presentation] = useState(presentationConfig);
  const [view, updateView] = useState<HubView>(() => ['governance', 'districts', 'actors'].includes(initialMode || '') ? 'governance' : 'overview');
  const lastSpaceView = useRef<Exclude<HubView, 'governance'>>('overview');
  const [revision, setRevision] = useState(0);
  const [inspection, setInspection] = useState<HubInspection>('default');
  const [cut, updateCut] = useState(0);
  const [running, setRunning] = useState(true);
  const [state, setState] = useState<DemoState>(initialDemo);
  const [parkingId, setParkingId] = useState<ParkingId>('P2');
  const [metroId, setMetroId] = useState<MetroId>('1');
  const [transportTab, setTransportTab] = useState<TransportTab>('parking');
  const [transportFocus, updateTransportFocus] = useState<TransportFocus>('network');
  const [governance, updateGovernance] = useState<GovernanceState>(() => ({ ...initialGovernance(), lens: initialMode === 'actors' ? 'actors' : 'districts' }));
  const [transportOpen, setTransportOpen] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 701px)').matches);
  const [ready, setReady] = useState(false);
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [screenMessage, setScreenMessage] = useState('');
  const rootRef = useRef<HTMLElement>(null);
  const infoRef = useRef<HTMLDialogElement>(null);
  const infoButtonRef = useRef<HTMLButtonElement>(null);
  const readyCallback = useCallback(() => setReady(true), []);

  useEffect(() => { if (view !== 'governance') lastSpaceView.current = view; }, [view]);
  useEffect(() => { setInspection('default'); }, [view]);

  const setView = useCallback((next: HubView) => {
    updateView(next);
    setRevision(current => current + 1);
    if (next === 'parking' || next === 'metro') { setTransportTab(next); updateTransportFocus('facility'); }
    if (next !== 'parking') setScenarioOpen(false);
  }, []);

  const selectParking = useCallback((id: ParkingId) => {
    if (!PARKING.some(parking => parking.id === id)) return;
    setParkingId(id);
    setTransportTab('parking');
    updateView('parking');
    setRevision(current => current + 1);
    setScenarioOpen(false);
  }, []);

  const selectMetro = useCallback((id: MetroId) => {
    if (!METRO_LINES.some(line => line.id === id)) return;
    setMetroId(id);
    setTransportTab('metro');
    updateView('metro');
    setRevision(current => current + 1);
    setScenarioOpen(false);
  }, []);

  const setTransportFocus = useCallback((next: TransportFocus) => {
    if (!transportFoci.some(focus => focus.id === next)) return;
    updateTransportFocus(next);
    setRevision(current => current + 1);
  }, []);

  const setGovernance = useCallback((patch: Partial<GovernanceState>) => {
    updateGovernance(current => ({ ...current, ...patch }));
  }, []);

  function selectModule(module: typeof modules[number]['id']) {
    if (module === 'space') {
      // Returning to space preserves its facility, focus and section position.
      updateView(lastSpaceView.current);
    } else {
      updateView('governance');
      setGovernance({ lens: module });
    }
    setScenarioOpen(false);
    setRevision(current => current + 1);
  }

  const setCut = useCallback((next: number) => {
    if (Number.isFinite(next)) updateCut(Math.max(-320, Math.min(320, next)));
  }, []);

  const act = useCallback((action: Decision) => {
    setState(previous => decide(previous, action));
  }, []);

  const reset = useCallback(() => {
    setInspection('default');
    setState(initialDemo());
    updateCut(0);
    setRunning(true);
    setParkingId('P2');
    setMetroId('1');
    setTransportTab('parking');
    updateTransportFocus('network');
    updateGovernance(initialGovernance());
    setScenarioOpen(false);
    setScreenMessage('');
    setView('overview');
  }, [setView]);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('qa')) return;
    const api: HubTestApi = {
      getState: () => ({ view, cut, running, state, revision, parkingId, metroId, transportTab, transportFocus, governance }),
      setView, setCut, setRunning, act, reset, selectParking, selectMetro, setTransportFocus, setGovernance,
    };
    window.__HUB_TEST__ = api;
    return () => {
      if (window.__HUB_TEST__ === api) delete window.__HUB_TEST__;
    };
  }, [view, cut, running, state, revision, parkingId, metroId, transportTab, transportFocus, governance, setView, setCut, act, reset, selectParking, selectMetro, setTransportFocus, setGovernance]);

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  async function toggleFullscreen() {
    setScreenMessage('');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (rootRef.current?.requestFullscreen) await rootRef.current.requestFullscreen();
      else setScreenMessage('此浏览器未提供全屏模式');
    } catch {
      setScreenMessage('未能进入全屏，当前视图仍可操作');
    }
  }

  function toggleScenario() {
    if (!scenarioOpen) {
      selectParking('P2');
      updateTransportFocus('facility');
      setTransportOpen(false);
    }
    setScenarioOpen(!scenarioOpen);
  }

  const activeModule = view === 'governance' ? governance.lens : 'space';
  const active = view === 'governance' ? governance.lens === 'districts'
    ? { title: '行政区划与属地体系', detail: '三区交界背景 · 两套属地体系 · 站内区界待配准' }
    : { title: '同一枢纽，多元主体', detail: '协调、运营、监管与管养 · 按案例资料编排' }
    : view === 'overview' && inspection === 'south-facade' ? {title:'南侧站房立面',detail:'圆柱包覆、横向幕墙与深檐构造 · 实拍形态参考'}
    : view === 'overview' && inspection === 'south-entry' ? {title:'南侧 3F 进站环境',detail:'檐下柱廊与铁路出发入口 · 门位仍为估计'}
    : view === 'waiting' && inspection === 'waiting-side' ? {title:'候车厅侧廊',detail:'侧边夹层、商业界面与检票空间 · 布局未配准'}
    : views[view];
  const showTransport = view === 'parking' || view === 'metro';
  const renderView = showTransport && transportFocus === 'network' ? 'transport' : view;
  const parking = getParking(parkingId);
  const metro = getMetro(metroId);
  const isParking = transportTab === 'parking';
  const selectionName = isParking ? `${parking.id} · ${PARKING_LEVEL_LABEL[parking.level]}停车` : metro.name;
  const selectedSources = isParking ? parking.sources : [...new Map([metro.source,METRO_OPENING_SOURCE].map(s=>[s.url,s])).values()];
  const finished = state.minute >= 16;
  const lastReport = state.log.at(-1);

  return (
    <main className="hub-app" data-presentation={presentation.enabled} ref={rootRef} data-ready={ready ? 'true' : 'false'} data-view={view} data-module={activeModule} data-scenario-open={scenarioOpen}>
      <div className="hub-scene" aria-label="南京南站三维枢纽" aria-busy={!ready}>
        <Suspense fallback={null}>
          <HubScene view={renderView} inspection={inspection} revision={revision} cut={cut} running={running} state={state}
            parkingId={parkingId} metroId={metroId} transportTab={transportTab} transportFocus={transportFocus}
            governance={governance} onGovernanceChange={setGovernance}
            onSelectParking={selectParking} onSelectMetro={selectMetro} onReady={readyCallback} />
        </Suspense>
      </div>

      <header className="hub-header">
        <div className="hub-brand"><h1>南京南站</h1><span>公共交通枢纽</span></div>
        <nav className="hub-modes" aria-label="枢纽展示模块">
          {modules.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={activeModule === id} onClick={() => selectModule(id)}>
              <Icon size={17} aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="hub-tools" role="group" aria-label="查看器控制">
          {!presentation.enabled && <a className="hub-icon" href={experienceUrl()} aria-label="进入协同现场" title="进入协同现场"><Waypoints size={19} aria-hidden="true" /></a>}
          <button className="hub-icon" type="button" aria-label={running ? '暂停运行' : '继续运行'} title={running ? '暂停运行' : '继续运行'} onClick={() => setRunning(previous => !previous)}>
            {running ? <Pause size={19} aria-hidden="true" /> : <Play size={19} aria-hidden="true" />}
          </button>
          <button className="hub-icon" type="button" aria-label="复位" title="复位" onClick={reset}><RotateCcw size={19} aria-hidden="true" /></button>
          <button className="hub-icon" type="button" aria-label={fullscreen ? '退出全屏' : '全屏'} title={fullscreen ? '退出全屏' : '全屏'} onClick={toggleFullscreen}>
            {fullscreen ? <Minimize size={19} aria-hidden="true" /> : <Maximize size={19} aria-hidden="true" />}
          </button>
          <button ref={infoButtonRef} className="hub-icon" type="button" aria-label="说明与来源" title="说明与来源" onClick={() => infoRef.current?.showModal()}><Info size={19} aria-hidden="true" /></button>
        </div>
      </header>

      {activeModule === 'space' && <nav className="hub-space-modes" aria-label="空间观察模式">
        {spaceModes.map(({ id, label, icon: Icon }) => <button key={id} type="button" title={views[id].title} aria-pressed={view === id} onClick={() => setView(id)}>
          <Icon size={16} aria-hidden="true" />{label}
        </button>)}
      </nav>}

      {(view === 'overview' || view === 'waiting') && <label className="hub-inspection"><Eye size={16} aria-hidden="true" /><span>观察点</span>
        <select aria-label="建筑观察点" value={inspection} onChange={event => {setInspection(event.target.value as HubInspection);setRevision(current => current + 1);}}>
          <option value="default">{view === 'waiting' ? '候车厅中央' : '全站鸟瞰'}</option>
          {view === 'overview' ? <><option value="south-facade">南侧立面</option><option value="south-entry">南侧檐下入口</option></> : <option value="waiting-side">候车侧廊</option>}
        </select>
      </label>}

      <section className="hub-context" aria-live="polite" aria-atomic="true">
        <h2>{view === 'parking' || view === 'metro' ? selectionName : active.title}</h2><p>{active.detail}</p>
      </section>

      {view === 'governance' && <>
        <GovernancePanel value={governance} onChange={setGovernance} />
        <div className="gov-map-note">{governance.lens === 'districts' ? '区位示意覆盖 · 非真实行政界 · 设施属地不由色块判定' : '色面为职责对象示意，不是独占辖区或机构驻址'}</div>
      </>}

      {!ready && <div className="hub-loading" role="status"><LoaderCircle size={22} aria-hidden="true" /><span>正在载入枢纽模型</span></div>}
      {screenMessage && <div className="hub-screen-message" role="status">{screenMessage}</div>}

      {view === 'section' && (
        <div className="hub-cut">
          <label htmlFor="hub-cut-position"><Scissors size={16} aria-hidden="true" />剖切位置</label>
          <input id="hub-cut-position" type="range" min={-320} max={320} step={1} value={cut} onChange={event => setCut(Number(event.target.value))} />
          <output htmlFor="hub-cut-position">{cut > 0 ? '+' : ''}{cut}</output>
        </div>
      )}

      <div className="hub-bottom">
        {activeModule === 'space' && <nav className="hub-levels" aria-label="枢纽楼层">
          <span className="hub-level-caption">空间层级<ArrowDown size={13} aria-hidden="true" /></span>
          {floors.map(({ id, floor, label }) => (
            <button key={id} type="button" onClick={() => setView(id)} aria-pressed={view === id} aria-label={`${floor} ${label}`}>
              <span className="hub-floor-code">{floor}</span><span>{label}</span>
            </button>
          ))}
        </nav>}

        <div className="hub-side">
        {showTransport && (
          <details className="hub-transport" open={transportOpen} onToggle={event => {
            const open = event.currentTarget.open;
            setTransportOpen(open);
            if (open) setScenarioOpen(false);
          }}>
            <summary title="展开或收起交通空间选择">
              {isParking ? <ParkingSquare size={18} aria-hidden="true" /> : <TrainFront size={18} aria-hidden="true" />}
              <span>交通空间</span><strong>{selectionName}</strong><ChevronDown size={17} aria-hidden="true" />
            </summary>
            <div className="hub-transport-body">
              <div className="hub-transport-tabs" role="tablist" aria-label="交通类型" onKeyDown={navigateTransportTabs}>
                {transportTabs.map(({ id, label, icon: Icon }) => (
                  <button key={id} id={`hub-tab-${id}`} type="button" role="tab" aria-selected={transportTab === id}
                    aria-controls={`hub-panel-${id}`} tabIndex={transportTab === id ? 0 : -1} title={`${label}空间`}
                    onClick={() => id === 'parking' ? selectParking(parkingId) : selectMetro(metroId)}>
                    <Icon size={16} aria-hidden="true" />{label}
                  </button>
                ))}
              </div>
              <section id={`hub-panel-${transportTab}`} role="tabpanel" aria-labelledby={`hub-tab-${transportTab}`}>
                <div className={`hub-transport-options ${isParking?'':'hub-metro-lines'}`} role="group" aria-label={isParking ? '选择停车场' : '选择地铁线路'}>
                  {isParking ? PARKING.map(item => (
                    <button key={item.id} type="button" aria-pressed={parkingId === item.id}
                      aria-label={`${item.id} ${PARKING_LEVEL_LABEL[item.level]}停车`} title={`${item.id} · ${item.region} · ${PARKING_LEVEL_LABEL[item.level]}`}
                      onClick={() => selectParking(item.id)}>{item.id}<small>{PARKING_LEVEL_LABEL[item.level]}</small></button>
                  )) : METRO_LINES.map(line => (
                    <button key={line.id} type="button" aria-pressed={metroId === line.id} aria-label={line.name} title={`${line.name} · ${line.region}`}
                      onClick={() => selectMetro(line.id)}><i className="hub-line-swatch" style={{ backgroundColor: line.color }} aria-hidden="true" />{line.id}</button>
                  ))}
                </div>
                <div className="hub-transport-focus" role="group" aria-label="观察焦点">
                  {transportFoci.map(({ id, label, icon: Icon }) => {
                    const focusLabel = !isParking && id === 'entrance' ? '站厅' : label;
                    return <button key={id} type="button" aria-pressed={transportFocus === id} title={`${selectionName} · ${focusLabel}`}
                      onClick={() => setTransportFocus(id)}><Icon size={15} aria-hidden="true" />{focusLabel}</button>;
                  })}
                </div>
                <dl className="hub-transport-facts">
                  <div><dt>区域</dt><dd>{isParking ? parking.region : `${metro.region} · ${METRO_GROUPS[metro.group].name}`}</dd></div>
                  <div><dt>用途</dt><dd>{isParking ? parking.purpose : metro.directions}</dd></div>
                  <div><dt>入口</dt><dd>{isParking ? parking.access : '铁路到达层下接地铁站厅；各出入口及扶梯坐标待核。'}</dd></div>
                  <div><dt>步行</dt><dd>{isParking ? parking.pedestrian : metro.transfer}</dd></div>
                  <div><dt>依据</dt><dd>{isParking ? parking.evidence : metro.group === 'main'
                    ? '五线已开通，6/S1贯通有2026-09-29公告；1/3同岛台有实拍支持。'
                    : '6/S1贯通有开通公告；北组一岛两侧沿用历史设计，几何未实证配准。'}</dd></div>
                  <div className="hub-transport-pending"><dt>待核</dt><dd>{isParking ? parking.uncertainty : '两组独立标高、现行站层图、股道及竖向设施位置；6/S1贯通不自动确认这些坐标。'}</dd></div>
                </dl>
                <ObjectEvidence id={isParking ? parking.id : 'metro'}/>
                <footer className="hub-transport-sources" aria-label="所选空间的数据来源">
                  {selectedSources.map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer" title={`${source.title} · ${source.date}`}>
                    <span>{source.title}</span><time>{source.date}</time>
                  </a>)}
                  <p>界址与连接几何为估计，不用于现场导航。</p>
                </footer>
              </section>
              <section id={`hub-panel-${isParking ? 'metro' : 'parking'}`} role="tabpanel"
                aria-labelledby={`hub-tab-${isParking ? 'metro' : 'parking'}`} hidden />
            </div>
          </details>
        )}
        {ENABLE_DECISION_PRESENTATION && view !== 'governance' && <aside className="hub-decision" aria-label="停车决策情景">
          <button className="hub-decision-toggle" type="button" aria-expanded={scenarioOpen} aria-controls="hub-decision-body" onClick={toggleScenario}>
            <Waypoints size={18} aria-hidden="true" /><span>决策情景</span><small>停车内外的协同</small>
            {scenarioOpen ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronUp size={18} aria-hidden="true" />}
          </button>
          {scenarioOpen && (
            <div id="hub-decision-body" className="hub-decision-body">
              <div className="hub-decision-scroll">
              <div className="hub-role"><strong>现场协调者</strong><span>情景时间 {state.minute} / 16 分钟</span></div>
              <p className="hub-role-detail">交控万物协调已承接的场内服务，外围道路由道路管理方处置。</p>
              <dl className="hub-observations">
                <div><dt>接人区</dt><dd>{pressure(state.pickup)}</dd></div>
                <div><dt>车库出口</dt><dd>{pressure(state.exit)}</dd></div>
                <div><dt>下游道路</dt><dd data-known={state.inspected}>{state.inspected ? pressure(state.downstream) : '待查'}</dd></div>
              </dl>
              <div className="hub-decision-actions" role="group" aria-label="选择决策行动">
                {actions.map(({ id, label, detail, icon: Icon }) => (
                  <button key={id} type="button" title={detail} disabled={finished} onClick={() => act(id)}><Icon size={16} aria-hidden="true" /><span>{label}</span></button>
                ))}
              </div>
              <div className="hub-feedback" aria-live="polite" aria-atomic="true"><p>{finished ? summary(state) : lastReport}</p></div>
              </div>
              <div className="hub-decision-end">
                <small>案例改编 · 压力为模拟强度</small>
                {finished ? <button type="button" onClick={() => setState(initialDemo())}><RotateCcw size={15} aria-hidden="true" />重演</button> : <button type="button" onClick={() => act('wait')}><Timer size={15} aria-hidden="true" />推进两分钟<ArrowRight size={14} aria-hidden="true" /></button>}
              </div>
            </div>
          )}
        </aside>}
        </div>
      </div>

      <dialog ref={infoRef} className="hub-info" aria-labelledby="hub-info-title" onClose={() => infoButtonRef.current?.focus()} onClick={event => { if (event.target === event.currentTarget) infoRef.current?.close(); }}>
        <div className="hub-info-content">
          <header><div><small>模型依据</small><h2 id="hub-info-title">说明与来源</h2></div><button className="hub-icon" type="button" aria-label="关闭说明" title="关闭说明" onClick={() => infoRef.current?.close()}><X size={21} aria-hidden="true" /></button></header>
          <section><h3>本轮实拍校核</h3><p>依据本次提供的两张照片与两段视频，调整南侧立面、柱面包覆、檐下构件及候车厅侧廊细节。照片中的“3F 铁路出发（南）”与视频中的 A18–A21 导向信息纳入证据记录；不由局部画面推算全部检票口的位置。</p><p>形态参考与坐标确认分开记录。模型未嵌入现场人物、车牌或商业广告影像。</p></section>
          <LocationLedger />
          <section><h3>有公开依据的尺寸与层序</h3><p>主站房长 417 米、宽 156 米、建设期报道总高 57.97 米。主屋盖结构南北长 451.2 米、东西最宽 210.650 米；两组尺寸分别描述站房与屋盖，不能混用。</p><p>高架候车厅在铁路站台上方，出站换乘层在其下方，地下设地铁站厅与站台。3F、2F、1F 对应地上层序，停车和地铁分别按设施组织，不把全部停车场标为 B1。</p></section>
          <section><h3>仍需逐点核图的部分</h3><p>南北入口并非同一高程。历史报道中的北落客平台 12.4 米、南落客平台 22.4 米作为建模参考，不能视为测绘标高。地铁两组站台的各自标高仍待核实。</p><p>地下停车与地铁的详细边界、层高、楼板洞口、坡道及扶梯电梯坐标仍待核实。分层视图会拉开楼层距离。本模型是基于公开资料的空间复原，不是测绘成果，也不用于现场导航。</p></section>
          <section><h3>资料来源</h3><ul>
            <li><a href="https://civil.seu.edu.cn/cxyxszx/2011/1007/c10222a93837/page.htm" target="_blank" rel="noreferrer">东南大学土木工程学院 · 南京南站施工参观记录</a><span>2011 · 主站房建设期尺寸</span></li>
            <li><a href="https://patents.google.com/patent/CN103967285A/zh" target="_blank" rel="noreferrer">CN103967285A · 主屋盖结构工程实施例</a><span>2014 · 屋盖结构尺寸</span></li>
            <li><a href="https://www.nra.gov.cn/ztzl/hy/gsgt/zgtl/gtcz/201602/t20160216_146051.shtml" target="_blank" rel="noreferrer">国家铁路局 · 中国高速铁路·南京南站</a><span>高架候车、站台与出站换乘的垂直关系</span></li>
            {[parkingSources.classification, parkingSources.eight, parkingSources.p8, parkingSources.shared].map(source => (
              <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a><span>{source.date}</span></li>
            ))}
            <li><a href={METRO_LINES[0].source.url} target="_blank" rel="noreferrer">南京地铁 · 四线两组换乘材料</a><span>2024-08 · 两组车站及换乘通道</span></li>
            <li><a href={METRO_STRUCTURE_SOURCE.url} target="_blank" rel="noreferrer">宁和城际一期环评</a><span>2013-07 · S1/S3 共建、一岛两侧的历史设计依据</span></li>
            <li><a href={METRO_OPENING_SOURCE.url} target="_blank" rel="noreferrer">{METRO_OPENING_SOURCE.title}</a><span>2026-09-29 · 6号线开通，南京南站6/S1贯通无需下车</span></li>
          </ul></section>
          <section><h3>交通空间的覆盖与边界</h3><p>停车选择纳入 P1—P8 八个实体：P1、P3、P8 为地面停车，P2、P4、P5、P6、P7 为地下停车。区域、用途与部分接入关系有公开依据；界址、门位、坡道和步行连接几何仍为估计，不用于现场导航。</p><p>地铁纳入1、3、6、S1、S3五条运营线路。6号线于2026-09-29开通并与S1贯通，南京南站无需下车继续乘坐；换乘1/3仍须经组间通道。本图沿用1/3与北广场6/S1/S3两组工作布局，不新增未经核定的6号线独立站台。北组的一岛两侧、四股道为历史候选结构，现行站台功能、方位与标高仍待核。</p><p>周边公交、长途客运及各设施完整边界尚未实证配准。列车动画尚未绑定实际日期、车次、站台及股道分配，检票区数量与位置也不等同于现行运营布局。</p></section>
          <section><h3>行政区划与主体职责</h3><p>依据用户提供的2026年9月案例PDF（66页版）：正文表2、表5，附录表7、表8。页面页码均为印刷页，PDF物理页为印刷页加9。三区交界是选址及周边区域背景，案例中的日常属地关系主要为雨花台与江宁两套体系。</p><p>区位色块是广域方向的示意覆盖，不是从官方图件描摹得到的真实区界；不据此判定设施属地，站房核心区保留未判区状态。职责色面关联已有模型对象，不代表独占辖区、产权红线或机关办公地点；附录保留历史机构名称及职责，现行效力仍待核。</p></section>
        </div>
      </dialog>
    </main>
  );
}
