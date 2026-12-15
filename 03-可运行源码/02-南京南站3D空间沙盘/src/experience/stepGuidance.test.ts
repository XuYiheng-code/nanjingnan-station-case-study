// @ts-nocheck
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parkingGuidance, boundaryGuidance, WORK_STEPS} from './stepGuidance.ts';
const {createWorld, advanceWorld, applyAction, getObservation} = await import(new URL('./simulation.ts', import.meta.url).href);
const {createBoundaryWorld, advanceBoundary, applyBoundaryAction, getBoundaryView} = await import(new URL('./boundarySimulation.ts', import.meta.url).href);
const parkingAct = (s, id) => {const r = applyAction(s, {id}); assert.equal(r.result.ok, true, r.result.reason); return r.state;};
const boundaryAct = (s, id) => {const r = applyBoundaryAction(s, id); assert.equal(r.result.ok, true, r.result.reason); return r.state;};

test('both missions explain five work steps without requiring a unique sequence', () => {
  assert.equal(WORK_STEPS['parking-01'].length, 5);
  assert.equal(WORK_STEPS['boundary-02'].length, 5);
  assert.ok(Object.values(WORK_STEPS).flat().every(step => step.title && step.description));
  assert.match(parkingGuidance(getObservation(createWorld())).next, /同时/);
  assert.match(boundaryGuidance(getBoundaryView(createBoundaryWorld())).next, /同时/);
});
test('guidance cannot reveal unseen event or external resource conditions', () => {
  assert.deepEqual(parkingGuidance(getObservation(createWorld(1, 'constrained'))), parkingGuidance(getObservation(createWorld(1, 'cooperative'))));
  const initial = boundaryGuidance(getBoundaryView(createBoundaryWorld(1, 'refusal', 'busy')));
  for (const fixture of ['refusal', 'cooperative', 'false_alarm']) for (const authority of ['busy', 'available']) {
    assert.deepEqual(boundaryGuidance(getBoundaryView(createBoundaryWorld(1, fixture, authority))), initial);
  }
  let s = boundaryAct(createBoundaryWorld(1, 'false_alarm'), 'confirm');
  s = advanceBoundary(s, 65);
  assert.equal(boundaryGuidance(getBoundaryView(s)).step, 0);
  assert.doesNotMatch(boundaryGuidance(getBoundaryView(s)).situation, /未发现|已纠正|确认占用/);
  assert.match(boundaryGuidance(getBoundaryView(s)).title, /回传/);
});
test('S01 shows travel, report, external waiting, receipt and recheck separately', () => {
  let s = parkingAct(createWorld(20261002, 'cooperative'), 'inspect');
  assert.match(parkingGuidance(getObservation(s)).next, /等待报告/);
  s = advanceWorld(s, 135);
  assert.match(parkingGuidance(getObservation(s)).situation, /收到/);
  s = parkingAct(s, 'request');
  s = advanceWorld(s, 28);
  const accepted = parkingGuidance(getObservation(s));
  assert.equal(accepted.step, 3); assert.equal(accepted.statuses.authority, '受理，待安排');
  assert.match(accepted.tension, /受理不等于/);
  s = advanceWorld(s, 146);
  assert.equal(s.request.status, 'receipt_received');
  const receipt = parkingGuidance(getObservation(s));
  assert.equal(receipt.step, 4); assert.equal(receipt.primary[0], 'verify');
  assert.match(receipt.next, /复核/);
  s = parkingAct(s, 'verify');
  assert.match(parkingGuidance(getObservation(s)).next, /正在执行/);
  s = advanceWorld(s, 135);
  assert.equal(s.request.status, 'verified');
  assert.match(parkingGuidance(getObservation(s)).next, /不代表.*验收/);
});
test('S01 guide-first story distinguishes accepting a task from arriving and recall', () => {
  let s = parkingAct(createWorld(), 'guide');
  assert.match(parkingGuidance(getObservation(s)).title, /接单.*尚未到场/);
  assert.match(parkingGuidance(getObservation(s)).situation, /尚未增加/);
  s = advanceWorld(s, 32);
  assert.match(parkingGuidance(getObservation(s)).situation, /已到场/);
  s = parkingAct(s, 'recall');
  assert.match(parkingGuidance(getObservation(s)).title, /引导已中止/);
});
test('S02 persuasion story never claims a response before the report arrives', () => {
  for (const fixture of ['refusal', 'cooperative']) {
    let s = advanceBoundary(boundaryAct(createBoundaryWorld(1, fixture), 'confirm'), 82);
    s = boundaryAct(s, 'persuade');
    assert.match(boundaryGuidance(getBoundaryView(s)).title, /接单.*前往劝导/);
    s = advanceBoundary(s, 48);
    assert.equal(s.knowledge, 'occupied');
    assert.match(boundaryGuidance(getBoundaryView(s)).title, /结果正在回传/);
    assert.doesNotMatch(boundaryGuidance(getBoundaryView(s)).situation, /未奏效|自愿移开|已配合/);
    s = advanceBoundary(s, 8);
    assert.match(boundaryGuidance(getBoundaryView(s)).title, fixture === 'refusal' ? /劝导未奏效/ : /改善反馈/);
  }
});
test('S02 service-first story preserves the unverified clue', () => {
  let s = boundaryAct(createBoundaryWorld(1, 'false_alarm'), 'guide');
  assert.match(boundaryGuidance(getBoundaryView(s)).title, /已出发.*仍待核/);
  s = advanceBoundary(s, 30);
  assert.match(boundaryGuidance(getBoundaryView(s)).title, /已到场.*仍待核/);
  assert.equal(s.knowledge, 'suspected');
  assert.equal(boundaryGuidance(getBoundaryView(s)).step, 0);
});
test('S01 constrained response preserves service and road interests rather than a failure verdict', () => {
  let s = advanceWorld(parkingAct(createWorld(), 'inspect'), 135);
  s = advanceWorld(parkingAct(s, 'request'), 66);
  const guide = parkingGuidance(getObservation(s));
  assert.equal(guide.statuses.authority, '暂不能执行');
  assert.match(guide.next, /继续场内服务/);
  assert.ok(guide.activeIds.includes('passengers') && guide.activeIds.includes('authority'));
  assert.doesNotMatch(guide.title, /失败|成功/);
});
test('S02 branches explain false alarm, voluntary cooperation and independent recheck', () => {
  const falseAlarm = advanceBoundary(boundaryAct(createBoundaryWorld(1, 'false_alarm'), 'confirm'), 82);
  assert.match(boundaryGuidance(getBoundaryView(falseAlarm)).title, /误报/);
  assert.match(boundaryGuidance(getBoundaryView(falseAlarm)).next, /不再.*请求/);
  let voluntary = advanceBoundary(boundaryAct(createBoundaryWorld(1, 'cooperative'), 'confirm'), 82);
  voluntary = advanceBoundary(boundaryAct(voluntary, 'persuade'), 72);
  assert.equal(boundaryGuidance(getBoundaryView(voluntary)).primary[0], 'recheck');
  assert.match(boundaryGuidance(getBoundaryView(voluntary)).situation, /没有.*强制/);
  voluntary = advanceBoundary(boundaryAct(voluntary, 'recheck'), 54);
  assert.match(boundaryGuidance(getBoundaryView(voluntary)).situation, /不等于.*验收/);
});
test('S02 stale refusal evidence points to recheck and does not invent an authority command', () => {
  let s = advanceBoundary(boundaryAct(createBoundaryWorld(), 'confirm'), 82);
  s = advanceBoundary(boundaryAct(s, 'persuade'), 300);
  const guide = boundaryGuidance(getBoundaryView(s));
  assert.equal(guide.primary[0], 'recheck');
  assert.match(guide.next, /先复核再提交/);
  assert.match(guide.tension, /不能替.*决定/);
});
test('S02 accepted request, arrival and receipt retain distinct participant statuses', () => {
  let s = advanceBoundary(boundaryAct(createBoundaryWorld(1, 'refusal', 'available'), 'confirm'), 82);
  s = advanceBoundary(boundaryAct(s, 'persuade'), 72);
  s = boundaryAct(s, 'request');
  const submittedAt = s.time;
  s = advanceBoundary(s, 24);
  assert.equal(boundaryGuidance(getBoundaryView(s)).statuses.authority, '已受理，待安排');
  s = advanceBoundary(s, 81);
  assert.equal(boundaryGuidance(getBoundaryView(s)).statuses.authority, '到场独立处理');
  assert.match(boundaryGuidance(getBoundaryView(s)).title, /独立处理/);
  s = advanceBoundary(s, 53);
  assert.equal(s.time, submittedAt + 158);
  assert.equal(boundaryGuidance(getBoundaryView(s)).primary[0], 'recheck');
  assert.match(boundaryGuidance(getBoundaryView(s)).situation, /独立核对/);
  s = advanceBoundary(boundaryAct(s, 'recheck'), 54);
  assert.equal(boundaryGuidance(getBoundaryView(s)).statuses.authority, '已收到处理反馈');
  assert.equal(boundaryGuidance(getBoundaryView(s)).statuses.party, '现场复核已回传');
});
test('ended rounds and fresh rounds never share completed guidance', () => {
  assert.equal(parkingGuidance(getObservation(advanceWorld(createWorld(), 720))).step, 4);
  assert.deepEqual(parkingGuidance(getObservation(advanceWorld(createWorld(), 720))).primary, []);
  assert.equal(boundaryGuidance(getBoundaryView(advanceBoundary(createBoundaryWorld(), 480))).step, 4);
  assert.equal(parkingGuidance(getObservation(createWorld())).step, 0);
  assert.equal(boundaryGuidance(getBoundaryView(createBoundaryWorld())).step, 0);
});
test('ended S01 preserves completed and still pending external states', () => {
  for (const fixture of ['cooperative', 'constrained']) {
    let s = advanceWorld(parkingAct(createWorld(1, fixture), 'inspect'), 135);
    s = advanceWorld(parkingAct(s, 'request'), 174);
    if (fixture === 'cooperative') s = advanceWorld(parkingAct(s, 'verify'), 135);
    const before = parkingGuidance(getObservation(s)).statuses.authority;
    const ended = parkingGuidance(getObservation(advanceWorld(s, 720)));
    assert.equal(ended.statuses.authority, before);
    assert.notEqual(ended.statuses.authority, '尚未联系');
    assert.deepEqual(ended.primary, []);
  }
});
test('ended S02 preserves delivered facts, feedback and independent recheck', () => {
  let s = advanceBoundary(boundaryAct(createBoundaryWorld(1, 'refusal', 'available'), 'confirm'), 82);
  s = advanceBoundary(boundaryAct(s, 'persuade'), 72);
  s = advanceBoundary(boundaryAct(s, 'request'), 158);
  s = advanceBoundary(boundaryAct(s, 'recheck'), 54);
  const before = boundaryGuidance(getBoundaryView(s)).statuses;
  const ended = boundaryGuidance(getBoundaryView(advanceBoundary(s, 480)));
  assert.equal(ended.statuses.party, before.party);
  assert.equal(ended.statuses.authority, before.authority);
  assert.deepEqual(ended.primary, []);
  const falseAlarm = advanceBoundary(boundaryAct(createBoundaryWorld(1, 'false_alarm'), 'confirm'), 480);
  assert.equal(boundaryGuidance(getBoundaryView(falseAlarm)).statuses.party, '机器误报已纠正');
  assert.equal(boundaryGuidance(getBoundaryView(falseAlarm)).statuses.authority, '无需按占用请求');
});
