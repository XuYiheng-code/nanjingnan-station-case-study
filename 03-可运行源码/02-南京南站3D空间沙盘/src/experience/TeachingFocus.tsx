import {useId} from 'react';
import type {ScenarioId} from './sessionConfig';
import './teaching-focus.css';

export interface TeachingFocusProps {
  scenario: ScenarioId;
}

const CONTENT: Record<ScenarioId, {question: string; tension: string; judgment: string; reflection: string}> = {
  'parking-01': {
    question: '有限队伍与外部道路分属不同安排时，怎样改善接人服务而不把等待转移到别处？',
    tension: '旅客与司机盼少等；平台分配核查和引导人手；道路方兼顾外围车流，独立决定执行。',
    judgment: '用当时报告说明先做什么，再以各处排队与协作记录判断改善、代价和未决事项。',
    reflection: '选一项你对本轮服务成效的判断，标出支持它的记录时刻与位置，再找一条可能限制该判断的记录（如另一处排队或协作状态）。你的结论适用于哪些人、哪些位置？证据不足处保留待核。',
  },
  'boundary-02': {
    question: '通道疑似占用尚待核实时，怎样兼顾旅客通行、当事人情况与平台处置边界？',
    tension: '旅客盼通行；当事人情况需核清；平台可核查、劝导和服务，必要处置仍依赖有权主体判断。',
    judgment: '用当时收到的报告说明是否继续服务、劝导或请求协作；分别举证通行变化与事件状态，缺证处保留未知。',
    reflection: '选一项你对本轮处置的判断，引用带时间的核查、沟通或请求记录，并对照旅客等待记录。若两类记录不足以支持同一结论，你会怎样缩小结论范围、列出待核事项？没有收到的报告不作依据。',
  },
};

export function TeachingFocus({scenario}: TeachingFocusProps) {
  const headingId = useId();
  const content = CONTENT[scenario];
  return <section className="teaching-focus" aria-labelledby={headingId}>
    <h3 id={headingId}>本轮要判断什么</h3>
    <p className="teaching-focus-question">{content.question}</p>
    <ul>
      <li><strong>取舍：</strong>{content.tension}</li>
      <li><strong>判断依据：</strong>{content.judgment}</li>
    </ul>
  </section>;
}

// Prompts refer to the displayed round records; they neither read nor infer outcomes.
export function TeachingReflection({scenario}: TeachingFocusProps) {
  const headingId = useId();
  return <section className="teaching-reflection" aria-labelledby={headingId}>
    <h3 id={headingId}>给结论划定范围</h3>
    <p>{CONTENT[scenario].reflection}</p>
  </section>;
}
