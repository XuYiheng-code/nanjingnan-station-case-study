// @ts-ignore Node test modules are excluded from the browser runtime.
import {test} from 'node:test';
// @ts-ignore Node test modules are excluded from the browser runtime.
import assert from 'node:assert/strict';
import type {ShiftAction, ShiftState} from './types';
const {createShift, tickShift, applyShiftAction, getShiftView}: typeof import('./simulation') = await import(new URL('./simulation.ts', import.meta.url).href);
const act = (s: ShiftState, action: ShiftAction) => {const result = applyShiftAction(s, action); assert.equal(result.ok, true, result.message); return result.state;};
function audit(s: ShiftState) {
  const w = s.world;
  assert.equal(w.generatedVehicles, Object.values(w.queues).reduce((a, b) => a + b, 0) + w.transit.reduce((n, t) => n + t.count, 0) + w.departedVehicles);
  assert.equal(w.generatedPassengers, w.passengers + w.boarded);
  for (const n of ['pickup', 'exit', 'road'] as const) {
    const capacity = n === 'pickup' ? 32 : n === 'exit' ? 26 : 32;
    assert.ok(w.queues[n] + w.transit.filter(t => t.to === n).reduce((v, t) => v + t.count, 0) <= capacity);
  }
}

test('no actions still reaches an automatic handover with unresolved work', () => {
  const s = tickShift(createShift(), 400);
  assert.equal(s.time, 240); assert.equal(s.ended, true); assert.ok(s.handover!.pending.length > 0);
  assert.equal(s.handover!.choices.length, 0); assert.deepEqual(tickShift(s, 20), s);
  assert.equal(applyShiftAction(s, {id: 'guide'}).ok, false);
});
test('simulation snapshots stay immutable and one-second batching is deterministic', () => {
  const s = createShift(), original = structuredClone(s);
  const sent = act(s, {id: 'guide', teamId: 'A'}); let oneByOne = sent;
  for (let i = 0; i < 180; i++) oneByOne = tickShift(oneByOne, 1);
  assert.deepEqual(s, original); assert.deepEqual(oneByOne, tickShift(sent, 180));
});
test('queues and receiving reservations conserve people and vehicles through congestion', () => {
  for (const seed of [0, 1, 14, 20261006]) {
    let s = act(createShift(seed), {id: 'guide', teamId: 'A'}); s = tickShift(s, 4); s = act(s, {id: 'guide', teamId: 'B'});
    for (let t = s.time; t < 240; t++) {s = tickShift(s, 1); audit(s);}
  }
});
test('one team has one task; travel delays effect and recall requires a real return', () => {
  let s = act(createShift(), {id: 'guide', teamId: 'A'}); s = tickShift(s, 4);
  assert.equal(applyShiftAction(s, {id: 'inspect', teamId: 'A'}).ok, false);
  assert.equal(s.world.guidedVehicles, 0); s = tickShift(s, 20);
  assert.ok(s.world.guidedVehicles > 0); s = act(s, {id: 'recall', teamId: 'A'});
  assert.equal(s.teams[0].status, 'returning'); s = tickShift(s, 4);
  assert.equal(applyShiftAction(s, {id: 'inspect', teamId: 'A'}).ok, false);
  s = tickShift(s, 8); assert.equal(s.teams[0].status, 'idle');
  s = act(s, {id: 'inspect', teamId: 'A'}); assert.equal(s.teams[0].task, 'inspect');
});
test('recalling a travelling team preserves its position and retraces only elapsed travel', () => {
  let s = act(createShift(), {id: 'guide', teamId: 'A'}); s = tickShift(s, 4);
  const fractionBefore = getShiftView(s).teams[0].progress;
  s = act(s, {id: 'recall', teamId: 'A'});
  const returned = getShiftView(s).teams[0];
  assert.equal(returned.returnFromProgress, fractionBefore); assert.equal(returned.returnFromProgress, .4);
  assert.equal(returned.progress, 0); assert.equal(returned.arrivesAt - returned.startedAt, 4);
  const pathFraction = (state: ShiftState) => {const team = getShiftView(state).teams[0]; return team.returnFromProgress * (1 - team.progress);};
  assert.equal(pathFraction(s), fractionBefore); s = tickShift(s, 2); assert.equal(pathFraction(s), .2);
  s = tickShift(s, 2); assert.equal(s.teams[0].status, 'idle'); assert.equal(s.teams[0].returnFromProgress, 0);
});
test('road truth stays hidden until report delivery, then retains timestamp and source', () => {
  let s = act(createShift(), {id: 'inspect', teamId: 'A'});
  for (let t = 0; t < 41; t++) {assert.equal(getShiftView(s).queues.road, null); assert.equal(getShiftView(s).flows.departed, null); assert.equal(getShiftView(s).roadKnown, false); s = tickShift(s, 1);}
  s = tickShift(s, 1); const v = getShiftView(s);
  assert.equal(v.roadKnown, true); assert.equal(v.reports.road!.at, 36); assert.equal(v.reports.road!.receivedAt, 42);
  assert.ok(v.reports.road!.source.includes('核查')); assert.equal('world' in v, false);
  const old = v.queues.road, departedSnapshot = v.flows.departed;
  s = tickShift(s, 50); assert.equal(getShiftView(s).queues.road, old); assert.equal(getShiftView(s).flows.departed, departedSnapshot);
});
test('early request asks for evidence and a later report supplements the same request', () => {
  let s = act(createShift(), {id: 'request'}); s = tickShift(s, 14);
  assert.equal(s.request.status, 'needs_information'); const firstAt = s.request.submittedAt;
  s = act(s, {id: 'inspect', teamId: 'A'}); s = tickShift(s, 42); s = act(s, {id: 'request'});
  assert.equal(s.request.complete, true); assert.equal(s.request.submittedAt, firstAt);
});
test('cooperative reply waits for actual execution and followup cannot create capacity', () => {
  let seed = 0; while (createShift(seed).world.collaboration !== 'cooperative') seed++;
  let s = act(createShift(seed), {id: 'inspect', teamId: 'A'}); s = tickShift(s, 42); s = act(s, {id: 'request'});
  s = tickShift(s, 14); assert.equal(s.request.status, 'accepted'); assert.equal(s.request.executedAt, null);
  const due = s.request.nextAt; s = act(s, {id: 'followup'}); assert.equal(s.request.nextAt, due);
  s = tickShift(s, 20); assert.equal(s.request.status, 'scheduled'); assert.equal(s.request.executedAt, null);
  s = tickShift(s, 24); assert.equal(s.request.status, 'executing'); assert.equal(s.request.executedAt, s.time);
  s = tickShift(s, 40); assert.equal(s.request.status, 'receipt_received');
});
test('busy branch preserves useful internal service while cross-boundary work remains', () => {
  let seed = 0; while (createShift(seed).world.collaboration !== 'busy') seed++;
  let s = act(createShift(seed), {id: 'inspect', teamId: 'A'}); s = tickShift(s, 4); s = act(s, {id: 'guide', teamId: 'B'});
  s = tickShift(s, 38); s = act(s, {id: 'request'}); s = tickShift(s, 34);
  assert.equal(s.request.status, 'deferred'); s = act(s, {id: 'followup'}); s = tickShift(s, 200);
  assert.equal(s.request.executedAt, null); assert.ok(s.handover!.improved.some(x => x.includes('接人车辆')));
  assert.ok(s.handover!.pending.some(x => x.includes('暂忙'))); audit(s);
});
test('identical seeds and actions replay identically; guide changes actual flow', () => {
  const replay = () => {let s = act(createShift(20261006), {id: 'guide', teamId: 'B'}); s = tickShift(s, 4); s = act(s, {id: 'inspect', teamId: 'A'}); s = tickShift(s, 42); s = act(s, {id: 'request'}); return tickShift(s, 300);};
  assert.deepEqual(replay(), replay());
  const guided = tickShift(act(createShift(), {id: 'guide', teamId: 'B'}), 90), none = tickShift(createShift(), 90);
  assert.ok(guided.world.flows.pickup > none.world.flows.pickup); assert.ok(guided.world.passengers < none.world.passengers);
});
