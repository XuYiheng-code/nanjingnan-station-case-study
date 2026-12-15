import {ChevronDown, ClipboardList, History, Users} from 'lucide-react';
import type {ScenarioId} from './sessionConfig';
import {WORK_STEPS, type StepGuidance} from './stepGuidance';
import './step-guide.css';

export function MissionSteps({scenario}: {scenario: ScenarioId}) {
  return <section className="mission-steps" aria-label="本轮工作步骤">
    <h3>这轮工作怎么推进</h3>
    <ol>{WORK_STEPS[scenario].map(step => <li key={step.title}><strong>{step.title}</strong><p>{step.description}</p></li>)}</ol>
    <p className="mission-steps-note">服务与核查可以并行，协作是否需要开展取决于现场反馈。</p>
  </section>;
}

export default function StepGuide({scenario, guidance, onParticipants, onStory}: {
  scenario: ScenarioId; guidance: StepGuidance; onParticipants: () => void; onStory: () => void;
}) {
  return <section className="step-guide" aria-label="当前工作说明" data-step={guidance.step}>
    <div className="step-guide-heading"><h2 aria-live="polite" aria-atomic="true">{guidance.title}</h2>
      <div className="step-guide-tools"><button type="button" onClick={onStory} aria-label="前情与本轮进展" title="前情与本轮进展"><History size={19} aria-hidden="true"/></button>
      <button type="button" onClick={onParticipants} aria-label="参与者与诉求" title="参与者与诉求"><Users size={19} aria-hidden="true"/></button></div>
    </div>
    <p className="step-guide-next">{guidance.next}</p>
    <p className="step-guide-tension" aria-live="polite"><strong>现场反馈：</strong>{guidance.situation}</p>
    <p className="step-guide-tension"><strong>各方牵制：</strong>{SHORT_TENSIONS[scenario][guidance.step]}</p>
  </section>;
}

const SHORT_TENSIONS: Record<ScenarioId, string[]> = {
  'parking-01': ['核查和接人服务争用有限队伍。', '接人变快，不一定离场快。', '场内可派单，公共道路只能请求协作。', '道路方还要兼顾其他车流与任务。', '局部改善、道路恢复与验收分别看。'],
  'boundary-02': ['旅客要通行，当事人不能被机器误判。', '要核清事实，也要维持旅客服务。', '企业能劝导，有权部门决定处置。', '企业继续服务，部门自行安排资源。', '事实、服务与处置结果分别看。'],
};

export function WorkProcess({scenario, guidance}: {scenario: ScenarioId; guidance: StepGuidance}) {
  return <details className="step-guide-process" aria-label="本轮步骤与各方牵制"><summary><ClipboardList size={15} aria-hidden="true"/>步骤说明与各方牵制<ChevronDown size={15} aria-hidden="true"/></summary>
      <p><strong>当前情况：</strong>{guidance.situation}</p>
      <p><strong>为什么需要取舍：</strong>{guidance.tension}</p>
      <ol>{WORK_STEPS[scenario].map((step, index) => <li key={step.title} aria-current={guidance.step === index ? 'step' : undefined}>
        <strong>{index + 1}. {step.title}</strong><p>{step.description}</p>
      </li>)}</ol>
    </details>;
}
