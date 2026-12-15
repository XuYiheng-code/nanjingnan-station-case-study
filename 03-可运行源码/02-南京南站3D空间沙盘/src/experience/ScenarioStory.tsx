import {useEffect, useId, useRef} from 'react';
import {ArrowRight, BookOpen, ChevronDown, History, Radio, X} from 'lucide-react';
import {getMission, type ScenarioId} from './sessionConfig';
import {SCENARIO_NARRATIVES} from './scenarioNarrative';
import type {StepGuidance} from './stepGuidance';
import './scenario-story.css';

export function ScenarioPrologue({scenario}: {scenario: ScenarioId}) {
  const story = SCENARIO_NARRATIVES[scenario];
  return <section className="scenario-prologue" aria-label="开场前情">
    <p className="story-before">{story.before}</p>
    <section className="story-handover"><h3><Radio size={16} aria-hidden="true"/>{story.handover.speaker} · 交班消息</h3><p>{story.handover.text}</p></section>
    <div className="story-information">
      <section><h3>已经知道</h3><ul>{story.known.map(text => <li key={text}>{text}</li>)}</ul></section>
      <section><h3>仍需核实</h3><ul>{story.unknown.map(text => <li key={text}>{text}</li>)}</ul></section>
    </div>
    <section className="story-first-decision"><h3>你的第一项取舍</h3><p>{story.firstDecision}</p><p className="story-boundary">{story.roleBoundary}</p></section>
    <p className="story-source-note">前情与交班对白为教学创作，依据案例机制改编，不是某次真实事件记录。</p>
  </section>;
}

export function ScenarioOpening({scenario, onBegin, onBack}: {scenario: ScenarioId; onBegin: () => void; onBack: () => void}) {
  const ref = useRef<HTMLDialogElement>(null), titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const mission = getMission(scenario);
  useEffect(() => {
    const dialog = ref.current, previous = document.activeElement as HTMLElement | null;
    dialog?.showModal(); heading.current?.focus({preventScroll: true});
    return () => {dialog?.close(); if (previous?.isConnected) previous.focus({preventScroll: true});};
  }, []);
  return <dialog ref={ref} className="story-opening" aria-labelledby={titleId} onCancel={event => {event.preventDefault(); onBack();}}>
    <header className="story-opening-header"><div><p>{mission.code} · {mission.title}</p><h2 id={titleId} ref={heading} tabIndex={-1}>前情提示</h2></div>
      <button type="button" className="story-icon" title="返回任务准备" aria-label="返回任务准备" onClick={onBack}><X size={20} aria-hidden="true"/></button></header>
    <div className="story-opening-body"><ScenarioPrologue scenario={scenario}/></div>
    <footer className="story-opening-footer"><span>交班前情 · 尚未开始值守</span><button type="button" className="story-begin" onClick={onBegin}>开始值守<ArrowRight size={18} aria-hidden="true"/></button></footer>
  </dialog>;
}

export function ScenarioProgress({scenario, guidance, events}: {scenario: ScenarioId; guidance: StepGuidance; events: readonly {id: number; at: number; text: string}[]}) {
  return <div className="scenario-progress">
    <section aria-label="本轮情节进展"><h3>{guidance.title}</h3><p>{guidance.situation}</p><p className="story-boundary">{guidance.next}</p></section>
    <section className="story-received"><h3><History size={17} aria-hidden="true"/>最近已收到的消息</h3>
      <ol>{events.slice(-6).map(event => <li key={event.id}><time>T+{Math.floor(event.at / 60).toString().padStart(2, '0')}:{Math.floor(event.at % 60).toString().padStart(2, '0')}</time><p>{event.text}</p></li>)}</ol>
      {!events.length && <p>本轮尚无已收到的消息。</p>}
    </section>
    <details className="story-history"><summary><BookOpen size={17} aria-hidden="true"/>回看开场前情<ChevronDown size={17} aria-hidden="true"/></summary>
      <p className="story-source-note">以下是开场收到的信息，不替代当前报告。</p><ScenarioPrologue scenario={scenario}/></details>
  </div>;
}

export function ScenarioDesignNotes({scenario}: {scenario: ScenarioId}) {
  const story = SCENARIO_NARRATIVES[scenario];
  return <details className="scenario-design-notes"><summary><BookOpen size={17} aria-hidden="true"/>本情景的设计说明<ChevronDown size={17} aria-hidden="true"/></summary>
    <h3>{story.design.question}</h3><p>{story.design.purpose}</p><p>{story.design.mechanism}</p>
    <ol className="story-beats">{story.beats.map(beat => <li key={beat.title}><h4>{beat.title}</h4><p>{beat.development}</p><p><strong>取舍：</strong>{beat.choice}</p><p className="story-boundary">{beat.stake}</p></li>)}</ol>
    <h3>结合本轮记录讨论</h3><ul>{story.design.discussion.map(text => <li key={text}>{text}</li>)}</ul>
    <p className="story-source-note">这是教学设计说明，不是本轮必须依次发生的剧情，也不是唯一正确答案。</p>
  </details>;
}
