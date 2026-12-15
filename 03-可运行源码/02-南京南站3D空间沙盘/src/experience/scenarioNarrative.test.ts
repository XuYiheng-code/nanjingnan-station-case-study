// @ts-nocheck
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SCENARIO_NARRATIVES} from './scenarioNarrative.ts';
import {WORK_STEPS} from './stepGuidance.ts';

test('each opening has concise handover, two known reports and two unanswered questions', () => {
  assert.deepEqual(Object.keys(SCENARIO_NARRATIVES).sort(), ['boundary-02', 'parking-01']);
  for (const story of Object.values(SCENARIO_NARRATIVES)) {
    assert.ok(story.before.length <= 80 && story.handover.text.length <= 80);
    assert.match(story.handover.speaker, /教学/);
    assert.equal(story.known.length, 2); assert.equal(story.unknown.length, 2);
    assert.ok([...story.known, ...story.unknown].every(text => text.length <= 35));
    assert.ok(story.firstDecision && story.roleBoundary);
  }
});
test('opening fields never disclose a future branch or invent a previous verified conclusion', () => {
  for (const story of Object.values(SCENARIO_NARRATIVES)) {
    const opening = [story.before, story.handover.text, ...story.known, ...story.unknown, story.firstDecision].join('');
    assert.doesNotMatch(opening, /误报|自愿移开|劝导失败|拒不|外部资源忙碌|道路受限|已核实|已处置|已经清除/);
    assert.match(opening, /尚未|还没|尚不清楚/);
  }
});
test('debrief has five conditional work stages and separate teaching purposes', () => {
  for (const [id, story] of Object.entries(SCENARIO_NARRATIVES)) {
    assert.deepEqual(story.beats.map(beat => beat.title), WORK_STEPS[id].map(step => step.title));
    assert.ok(story.beats.every(beat => beat.development && beat.choice && beat.stake));
    assert.equal(story.design.discussion.length, 4);
  }
  assert.notEqual(SCENARIO_NARRATIVES['parking-01'].design.question, SCENARIO_NARRATIVES['boundary-02'].design.question);
  assert.match(SCENARIO_NARRATIVES['parking-01'].roleBoundary, /不能指挥公共道路/);
  assert.match(SCENARIO_NARRATIVES['boundary-02'].roleBoundary, /不能罚款、扣押/);
});
