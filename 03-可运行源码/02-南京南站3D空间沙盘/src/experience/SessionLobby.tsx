import {useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode} from 'react';
import {
  Archive, ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown,
  ClipboardList, Clock3, Download, MapPin, Play, SlidersHorizontal, TriangleAlert, Users,
} from 'lucide-react';
import {MISSIONS, type Mission, type PreparationStep, type ScenarioId, type SessionConfig} from './sessionConfig';
import StakeholderPanel from './StakeholderPanel';
import {MissionSteps} from './StepGuide';
import {ScenarioPrologue} from './ScenarioStory';
import {TeachingFocus} from './TeachingFocus';
import './session-lobby.css';

export interface SessionLobbyProps {
  step: PreparationStep;
  config: SessionConfig;
  onConfig: (next: SessionConfig) => void;
  onSelect: (id: ScenarioId) => void;
  onStep: (step: PreparationStep) => void;
  onStart: () => void;
  preview: ReactNode;
  records: {
    id: string;
    scenario: 'S01' | 'S02';
    title: string;
    conditions: string;
    note: string;
    pending: string[];
    onExport: () => void;
  }[];
}

const TABS = [
  {id: 'task', label: '任务', icon: ClipboardList},
  {id: 'actors', label: '参与者', icon: Users},
  {id: 'source', label: '依据', icon: BookOpen},
] as const;
type BriefingTab = typeof TABS[number]['id'];

const MISSION_BRIEFS: Record<ScenarioId, {problem: string; work: string; goal: string}> = {
  'parking-01': {
    problem: '接人区与车库出口同时排队，外部原因尚未核实。',
    work: '核查拥堵、安排接人引导，联系道路方，跟进并复核。',
    goal: '核实堵点并维持接人服务，跟进道路执行，再复核改善或压力转移。',
  },
  'boundary-02': {
    problem: '系统标记疑似通道占用，出站旅客仍在等待接驳。',
    work: '核实线索、引导旅客；确认占用后劝导，必要时请求有权主体并复核。',
    goal: '核清线索、维持旅客服务，必要时请求有权主体处理并独立复核。',
  },
};

function readSeed(value: string): number | null {
  if (!/^[0-9]+$/.test(value)) return null;
  const seed = Number(value);
  return Number.isSafeInteger(seed) && seed >= 1 && seed <= 999999999 ? seed : null;
}

function MissionFacts({mission}: {mission: Mission}) {
  return <dl className="session-lobby-facts">
    <div><dt><Users size={18} aria-hidden="true"/>可调度资源</dt><dd>{mission.resources}</dd></div>
    <div><dt><Clock3 size={18} aria-hidden="true"/>本轮时长</dt><dd>{mission.duration / 60} 分钟<span>（模拟时间）</span></dd></div>
  </dl>;
}

export default function SessionLobby({step, config, onConfig, onSelect, onStep, onStart, preview, records}: SessionLobbyProps) {
  const mission = MISSIONS.find(item => item.id === config.scenario) ?? MISSIONS[0];
  const brief = MISSION_BRIEFS[mission.id];
  const prefix = useId();
  const [tab, setTab] = useState<BriefingTab>('task');
  const [seedDraft, setSeedDraft] = useState(() => String(config.seed));
  const previousSeed = useRef(config.seed);
  const previousStep = useRef(step);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const parsedSeed = readSeed(seedDraft);
  const seedValid = parsedSeed !== null && parsedSeed === config.seed;

  useEffect(() => {
    if (Object.is(previousSeed.current, config.seed)) return;
    // External configuration changes must not erase an invalid input.
    const oldSeed = previousSeed.current;
    setSeedDraft(current => readSeed(current) === oldSeed ? String(config.seed) : current);
    previousSeed.current = config.seed;
  }, [config.seed]);

  useEffect(() => {setTab('task');}, [config.scenario, step]);

  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    if (contentRef.current) contentRef.current.scrollTop = 0;
    headingRef.current?.focus({preventScroll: true});
  }, [step]);

  function changeSeed(value: string) {
    setSeedDraft(value);
    const seed = readSeed(value);
    if (seed !== null) {
      previousSeed.current = seed;
      onConfig({...config, seed});
    }
  }

  function navigateTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index + TABS.length - 1) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    else return;
    event.preventDefault();
    setTab(TABS[next].id);
    tabRefs.current[next]?.focus();
  }

  const scenePreview = <section className="session-lobby-preview session-world" aria-label={step === 'selection' ? '南京南站全站空间' : `${mission.code} · ${mission.title}场景预览`}>
    {preview}
    <div className="session-lobby-scene-label"><span>{step === 'selection' ? '南京南站' : mission.code}</span>
      <strong>{step === 'selection' ? '公共交通枢纽' : mission.location}</strong>
    </div>
  </section>;

  return <div className="session-lobby" data-step={step} data-reduced-motion={config.reducedMotion}>
    <header className="session-lobby-header" data-scene-occluder="header">
      <h1>南京南站：协同现场</h1>
      <nav aria-label="本轮流程">
        <ol className="session-lobby-stages">
          {['选择情景', '任务准备', '现场', '复盘'].map((label, index) => {
            const current = index === (step === 'selection' ? 0 : 1);
            const complete = index === 0 && step === 'briefing';
            return <li key={label} aria-current={current ? 'step' : undefined} data-complete={complete}>
              <span className="session-lobby-stage-number" aria-hidden="true">{complete ? <Check size={16}/> : index + 1}</span>
              <span>{label}</span>
            </li>;
          })}
        </ol>
      </nav>
    </header>

    <div className="session-lobby-scroll" ref={scrollRef}>
      {scenePreview}

      <main className="session-lobby-content" ref={contentRef}>
        <div className="session-lobby-intro">
          <div>
            <p className="session-lobby-kicker">{step === 'selection' ? '公共管理案例教学' : `${mission.code} · 本轮任务`}</p>
            <h2 ref={headingRef} tabIndex={-1}>{step === 'selection' ? '选择情景' : mission.title}</h2>
          </div>
          <p>{step === 'selection' ? '你担任交控万物运营协调员，面对两项现场任务。' : '你担任交控万物运营协调员。'}</p>
        </div>

        {step === 'briefing' && <div className="session-lobby-launch">
          <button className="session-lobby-primary" type="button" disabled={!seedValid} onClick={onStart}>
            <Play size={19} aria-hidden="true"/>开始模拟
          </button>
          <p>单人值守 · 其他主体按情景规则回应</p>
          {!seedValid && <p role="alert">教师设置中的随机种子无效，请修改后开始。</p>}
        </div>}

        {step === 'selection' ? <section className="session-lobby-missions" aria-label="可选教学情景">
          {MISSIONS.map(item => <button key={item.id} type="button"
            className="session-lobby-mission"
            onClick={() => onSelect(item.id)} aria-label={`${item.code} · ${item.title}`}>
            <span className="session-lobby-mission-heading">
              <span className="session-lobby-code">{item.code}</span>
              <strong>{item.title}</strong>
              <ArrowRight size={18} className="session-lobby-card-arrow" aria-hidden="true"/>
            </span>
            <span className="session-lobby-location"><MapPin size={16} aria-hidden="true"/>{item.location}</span>
            <span className="session-lobby-premise">{MISSION_BRIEFS[item.id].problem}</span>
            <span className="session-lobby-card-footer"><span><Clock3 size={14} aria-hidden="true"/>{item.duration / 60} 分钟 · 模拟时间</span><strong>进入任务<ArrowRight size={15} aria-hidden="true"/></strong></span>
          </button>)}
        </section> : <>
          <div className="session-lobby-tabs" role="tablist" aria-label="任务准备内容">
            {TABS.map(({id, label, icon: Icon}, index) => <button type="button" key={id}
              id={`${prefix}-tab-${id}`} role="tab" aria-selected={tab === id}
              aria-controls={`${prefix}-panel-${id}`} tabIndex={tab === id ? 0 : -1}
              ref={element => {tabRefs.current[index] = element;}}
              onClick={() => setTab(id)} onKeyDown={event => navigateTab(event, index)}>
              <Icon size={19} aria-hidden="true"/>{label}
            </button>)}
          </div>

          <section id={`${prefix}-panel-task`} className="session-lobby-tabpanel session-lobby-task-panel" role="tabpanel"
            aria-labelledby={`${prefix}-tab-task`} tabIndex={0} hidden={tab !== 'task'}>
            <details className="story-history"><summary><BookOpen size={17} aria-hidden="true"/>前情提示<ChevronDown size={17} aria-hidden="true"/></summary><ScenarioPrologue scenario={config.scenario}/></details>
            <div className="session-lobby-task">
              <div className="session-lobby-task-brief">
                <section><h3>眼前的问题</h3><p>{brief.problem}</p></section>
                <section><h3>本轮目标</h3><p>{brief.goal}</p></section>
              </div>
            </div>
            <section className="session-lobby-run-contract" aria-label="单人任务与结束条件">
              <h3>谁与你协作</h3>
              <p>{config.scenario === 'parking-01'
                ? '你安排两支现场队伍核查、引导；队伍到场后回报。道路方独立回应协作请求，不受你直接调度。'
                : '你安排巡查队核查、服务队引导；当事人可能配合，也可能拒绝。有权部门独立回应处置请求。'}</p>
              <h3>怎样完成一轮</h3>
              <p>值守 {mission.duration / 60} 分钟（模拟时间）后进入复盘，检查行动、反馈和待办。问题尚未解决也会如实记录，不以全部清零作为结束条件。</p>
            </section>
            <details className="session-lobby-task-steps"><summary><BookOpen size={17} aria-hidden="true"/>课堂讨论问题<ChevronDown size={17} aria-hidden="true"/></summary><TeachingFocus scenario={config.scenario}/></details>
            <details className="session-lobby-task-steps"><summary><ClipboardList size={17} aria-hidden="true"/>本轮工作步骤<ChevronDown size={17} aria-hidden="true"/></summary><MissionSteps scenario={config.scenario}/></details>
            <aside className="session-lobby-task-resources" aria-label="本轮有限资源与时长"><h3>资源与时长</h3><MissionFacts mission={mission}/></aside>
          </section>

          <section id={`${prefix}-panel-actors`} className="session-lobby-tabpanel" role="tabpanel"
            aria-labelledby={`${prefix}-tab-actors`} tabIndex={0} hidden={tab !== 'actors'}>
            <StakeholderPanel scenario={config.scenario}/>
          </section>

          <section id={`${prefix}-panel-source`} className="session-lobby-tabpanel" role="tabpanel"
            aria-labelledby={`${prefix}-tab-source`} tabIndex={0} hidden={tab !== 'source'}>
            <p className="session-lobby-source-intro">以下为案例机制的教学摘述。</p>
            <ul className="session-lobby-sources">
              {mission.evidence.map(evidence => <li key={evidence.id}>
                <span className="session-lobby-code">{evidence.id}</span>
                <div><h3>{evidence.title}</h3><p>{evidence.text}</p><p className="session-lobby-source-location">{evidence.location}</p></div>
              </li>)}
            </ul>
            <p className="session-lobby-warning"><TriangleAlert size={19} aria-hidden="true"/><span>{mission.limit}</span></p>
          </section>

          <details className="session-lobby-settings" aria-labelledby={`${prefix}-settings`}>
            <summary><SlidersHorizontal size={19} aria-hidden="true"/><h3 id={`${prefix}-settings`}>教师设置（可跳过）</h3>
              <span className="session-lobby-settings-status session-lobby-seed-error" aria-live="polite">{parsedSeed === null ? '随机种子无效，请展开修改。' : ''}</span>
              <ChevronDown size={19} aria-hidden="true"/>
            </summary>
            <div className="session-lobby-settings-body">
              <div className="session-lobby-settings-grid">
                <label className="session-lobby-field" htmlFor={`${prefix}-seed`}>
                  <span>随机种子</span>
                  <input id={`${prefix}-seed`} type="text" inputMode="numeric" pattern="[0-9]+" autoComplete="off"
                    aria-label="随机种子"
                    spellCheck={false} required value={seedDraft} onChange={event => changeSeed(event.target.value)}
                    aria-invalid={parsedSeed === null} aria-describedby={`${prefix}-seed-help`}/>
                  <span id={`${prefix}-seed-help`} className={parsedSeed === null ? 'session-lobby-seed-error' : 'session-lobby-field-help'}
                    aria-live="polite">{parsedSeed === null ? '请输入 1 至 999999999 的整数。' : '已自动配置，无需填写。用于在相同条件下比较不同决策。'}</span>
                </label>
                <label className="session-lobby-field" htmlFor={`${prefix}-speed`}>
                  <span>推演速度</span>
                  <select id={`${prefix}-speed`} aria-label="推演速度" value={config.speed} onChange={event => onConfig({...config, speed: Number(event.target.value)})}>
                    {[1, 2, 4, 6, 12].map(speed => <option key={speed} value={speed}>{speed} 倍速</option>)}
                  </select>
                </label>
                <label className="session-lobby-motion" htmlFor={`${prefix}-motion`}>
                  <input id={`${prefix}-motion`} type="checkbox" checked={config.reducedMotion}
                    onChange={event => onConfig({...config, reducedMotion: event.target.checked})}/>
                  <span>减少动态效果</span>
                </label>
              </div>

              {config.scenario === 'parking-01' && <div className="session-lobby-mode-row">
                <span id={`${prefix}-mode-label`}>本轮方式</span>
                <div className="session-lobby-segmented" role="group" aria-labelledby={`${prefix}-mode-label`}>
                  <button type="button" aria-pressed={config.mode === 'play'} onClick={() => onConfig({...config, mode: 'play'})}>自由决策</button>
                  <button type="button" aria-pressed={config.mode === 'presentation'} onClick={() => onConfig({...config, mode: 'presentation'})}>课堂演示</button>
                </div>
              </div>}
            </div>
          </details>

          <details className="session-lobby-conditions" key={config.scenario}>
            <summary><SlidersHorizontal size={19} aria-hidden="true"/><span>教学条件</span><ChevronDown size={19} aria-hidden="true"/></summary>
            <div className="session-lobby-conditions-body">
              <p className="session-lobby-warning"><TriangleAlert size={19} aria-hidden="true"/><span>以下为合成教学参数，不代表真实事件、道路条件或法定处置要求。展开后会看到预设条件，适用于教师备课或本轮对照。</span></p>
              <div className="session-lobby-condition-fields">
                {config.scenario === 'parking-01' ? <label className="session-lobby-field" htmlFor={`${prefix}-road`}>
                  <span>外部道路条件</span>
                  <select id={`${prefix}-road`} aria-label="外部道路条件" value={config.parkingFixture}
                    onChange={event => onConfig({...config, parkingFixture: event.target.value as SessionConfig['parkingFixture']})}>
                    <option value="constrained">道路资源受限</option><option value="cooperative">本轮可安排协助</option>
                  </select>
                </label> : <>
                  <label className="session-lobby-field" htmlFor={`${prefix}-incident`}>
                    <span>事件条件</span>
                    <select id={`${prefix}-incident`} aria-label="事件条件" value={config.boundaryFixture}
                      onChange={event => onConfig({...config, boundaryFixture: event.target.value as SessionConfig['boundaryFixture']})}>
                      <option value="refusal">占用 · 劝导未奏效</option><option value="cooperative">占用 · 配合劝导</option><option value="false_alarm">机器线索误报</option>
                    </select>
                  </label>
                  <label className="session-lobby-field" htmlFor={`${prefix}-authority`}>
                    <span>有权主体响应条件</span>
                    <select id={`${prefix}-authority`} aria-label="有权主体响应条件" value={config.authorityFixture}
                      onChange={event => onConfig({...config, authorityFixture: event.target.value as SessionConfig['authorityFixture']})}>
                      <option value="busy">资源繁忙</option><option value="available">资源可安排</option>
                    </select>
                  </label>
                </>}
              </div>
            </div>
          </details>
        </>}

        <details className="session-lobby-records">
          <summary><Archive size={19} aria-hidden="true"/><span>已完成记录</span><span className="session-lobby-record-count">{records.length} 轮</span><ChevronDown size={19} aria-hidden="true"/></summary>
          <div className="session-lobby-records-body">
            <p className="session-lobby-archive-note">记录仅保留在当前页面，刷新或关闭后清空。</p>
            {records.length === 0 ? <p className="session-lobby-empty">尚无已完成的轮次。</p> : <ul>
              {records.map(record => <li key={record.id}>
                <article className="session-lobby-record">
                  <div className="session-lobby-record-heading"><span className="session-lobby-code">{record.scenario}</span><h3>{record.title}</h3></div>
                  <p className="session-lobby-record-condition">{record.conditions}</p>
                  <dl><div><dt>复盘笔记</dt><dd>{record.note || '本轮未填写复盘笔记。'}</dd></div>
                    <div><dt>待跟进</dt><dd>{record.pending.length > 0 ? <ul>{record.pending.map((item, index) => <li key={`${record.id}-${index}`}>{item}</li>)}</ul> : '未记录待跟进事项。'}</dd></div>
                  </dl>
                  <button className="session-lobby-export" type="button" onClick={record.onExport} title={`导出 ${record.scenario} 本轮记录`}>
                    <Download size={18} aria-hidden="true"/>导出本轮
                  </button>
                </article>
              </li>)}
            </ul>}
          </div>
        </details>
        {step === 'selection' && <p className="session-lobby-teaching-note">依据案例机制改编；任务、参数与对白用于课堂推演。</p>}
      </main>
    </div>

    {step === 'briefing' && <footer className="session-lobby-footer" data-scene-occluder="footer">
      <div className="session-lobby-footer-inner">
        <button className="session-lobby-back" type="button" onClick={() => onStep('selection')}
          aria-label="返回选择情景" title="返回选择情景"><ArrowLeft size={21} aria-hidden="true"/>
          <span className="session-lobby-tooltip" aria-hidden="true">返回选择情景</span>
        </button>
        <p className="session-lobby-current"><span className="session-lobby-code">{mission.code}</span><span>{mission.title}</span></p>
        <button className="session-lobby-primary" type="button" disabled={!seedValid}
          aria-describedby={parsedSeed === null ? `${prefix}-seed-help` : undefined}
          onClick={() => {if (seedValid) onStart();}}>
          <Play size={19} aria-hidden="true"/>开始模拟
        </button>
      </div>
    </footer>}
  </div>;
}
