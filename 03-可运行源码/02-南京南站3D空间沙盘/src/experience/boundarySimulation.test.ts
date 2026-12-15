// @ts-ignore Node supplies these test modules outside the browser runtime.
import {test} from 'node:test';
// @ts-ignore Node supplies this assertion module.
import assert from 'node:assert/strict';
import type {BoundaryAction, BoundaryFixture, AuthorityFixture} from './boundaryTypes';
const {createBoundaryWorld, advanceBoundary, applyBoundaryAction, getBoundaryView, replayBoundary}: typeof import('./boundarySimulation') = await import(new URL('./boundarySimulation.ts', import.meta.url).href);
const act = (s: ReturnType<typeof createBoundaryWorld>, id: BoundaryAction) => {
  const next = applyBoundaryAction(s, id); assert.equal(next.result.ok, true, `${id}: ${next.result.reason}`); return next.state;
};
function verified(fixture: BoundaryFixture = 'refusal', authority: AuthorityFixture = 'busy') {
  return advanceBoundary(act(createBoundaryWorld(20261002, fixture, authority), 'confirm'), 82);
}
function refusal(authority: AuthorityFixture = 'busy') {
  let s = act(verified('refusal', authority), 'persuade'); s = advanceBoundary(s, 8);
  s = act(s, 'guide'); s = advanceBoundary(s, 60); return act(s, 'request');
}
test('suspected object is not a verified event and cannot trigger authority action', () => {
  const s = createBoundaryWorld();
  assert.equal(getBoundaryView(s).knowledge, 'suspected');
  for (const id of ['persuade', 'request', 'fine', 'confiscate', 'force_clear']) assert.equal(applyBoundaryAction(s, id as BoundaryAction).result.ok, false);
  const hidden = getBoundaryView(advanceBoundary(s, 120));
  assert.equal(hidden.report.waiting, 26); assert.equal(hidden.stale, true);
  assert.notEqual(advanceBoundary(s, 120).waiting, hidden.report.waiting);
});
test('human conclusion is delivered only after travel, inspection, and reporting', () => {
  const s = act(createBoundaryWorld(), 'confirm');
  assert.equal(getBoundaryView(advanceBoundary(s, 57)).knowledge, 'suspected');
  assert.equal(getBoundaryView(advanceBoundary(s, 65)).knowledge, 'suspected');
  const delivered = getBoundaryView(advanceBoundary(s, 66));
  assert.equal(delivered.knowledge, 'occupied'); assert.equal(delivered.report.at, 58); assert.equal(delivered.report.receivedAt, 66);
  assert.equal(advanceBoundary(s, 81).teams[0].status, 'returning');
  assert.equal(advanceBoundary(s, 82).teams[0].status, 'idle');
});
test('false alarm is corrected without persuasion or escalation', () => {
  const s = verified('false_alarm');
  assert.equal(s.knowledge, 'false_alarm'); assert.equal(s.blocked, false);
  assert.equal(applyBoundaryAction(s, 'request').result.ok, false);
  assert.equal(applyBoundaryAction(s, 'persuade').result.ok, false);
  assert.match(getBoundaryView(advanceBoundary(s, 480)).result!.title, /误报/);
});
test('service-only messages never confirm an unverified clue or invent receipt of improvement', () => {
  let s = advanceBoundary(act(createBoundaryWorld(20261002, 'false_alarm'), 'guide'), 36);
  s = act(s, 'recall'); assert.equal(s.knowledge, 'suspected');
  assert.doesNotMatch(s.events.at(-1)!.text, /占用并不因此消失/);
  const blind = getBoundaryView(advanceBoundary(createBoundaryWorld(20261002, 'false_alarm'), 480));
  assert.equal(blind.knowledge, 'suspected'); assert.match(blind.result!.title, /事后记录/);
  assert.doesNotMatch(blind.result!.title, /收到改善/); assert.ok(blind.result!.pending.some(item => item.includes('尚未人工核查')));
});
test('guidance begins on arrival, uses a finite team, and does not remove the object', () => {
  const s = act(createBoundaryWorld(), 'guide');
  assert.equal(advanceBoundary(s, 29).completed, advanceBoundary(createBoundaryWorld(), 29).completed);
  assert.equal(advanceBoundary(s, 30).teams[1].status, 'guiding');
  const end = advanceBoundary(s, 200); assert.equal(end.blocked, true);
  assert.ok(end.completed > advanceBoundary(createBoundaryWorld(), 200).completed);
  assert.equal(applyBoundaryAction(end, 'guide').result.ok, false); assert.equal(end.teams.length, 2);
});
test('voluntary cooperation is not platform enforcement, and requires a separate recheck', () => {
  let s = advanceBoundary(act(verified('cooperative'), 'persuade'), 72);
  assert.equal(s.blocked, false); assert.equal(s.knowledge, 'voluntary_clear'); assert.equal(s.verifiedClear, false);
  s = advanceBoundary(act(s, 'recheck'), 54);
  assert.equal(s.knowledge, 'verified_clear'); assert.equal(s.verifiedClear, true); assert.equal(s.authorityActed, false);
});
test('accepted and followed-up requests do not create enforcement capacity or closure', () => {
  const submitted = refusal(), accepted = advanceBoundary(submitted, 84);
  assert.equal(accepted.request.status, 'accepted'); assert.equal(accepted.blocked, true);
  const followed = advanceBoundary(act(accepted, 'follow_up'), 90);
  const waited = advanceBoundary(accepted, 90);
  assert.equal(followed.waiting, waited.waiting); assert.equal(followed.completed, waited.completed);
  assert.equal(followed.request.id, submitted.request.id); assert.equal(followed.authorityActed, false);
  assert.equal(applyBoundaryAction(followed, 'request').result.ok, false);
});
test('authority arrival, actual handling, receipt, and verification are distinct', () => {
  const initial = refusal('available');
  assert.equal(advanceBoundary(initial, 104).authorityArrived, false);
  assert.equal(advanceBoundary(initial, 105).authorityArrived, true);
  assert.equal(advanceBoundary(initial, 144).blocked, true);
  assert.equal(advanceBoundary(initial, 145).blocked, false);
  assert.equal(advanceBoundary(initial, 145).knowledge, 'awaiting_authority');
  let s = advanceBoundary(initial, 158);
  assert.equal(s.knowledge, 'reported_clear'); assert.equal(s.request.status, 'receipt'); assert.equal(s.verifiedClear, false);
  s = advanceBoundary(act(s, 'recheck'), 54);
  assert.equal(s.knowledge, 'verified_clear'); assert.equal(s.verifiedClear, true);
});
test('stale incident evidence must be refreshed even when service counts arrive', () => {
  let s = advanceBoundary(act(verified(), 'persuade'), 72);
  s = advanceBoundary(act(s, 'guide'), 210);
  assert.equal(s.knowledge, 'awaiting_authority'); assert.equal(getBoundaryView(s).stale, false);
  assert.equal(applyBoundaryAction(s, 'request').result.ok, false);
  s = advanceBoundary(act(s, 'recheck'), 70);
  assert.equal(applyBoundaryAction(s, 'request').result.ok, true);
});
test('withdrawing guidance immediately ends service and retains return time', () => {
  let s = advanceBoundary(act(createBoundaryWorld(), 'guide'), 40);
  s = act(s, 'recall'); assert.equal(s.teams[1].status, 'returning');
  assert.equal(applyBoundaryAction(advanceBoundary(s, 8), 'guide').result.ok, false);
  assert.equal(advanceBoundary(s, 24).teams[1].status, 'idle'); assert.equal(s.blocked, true);
});
test('conservation, immutable snapshots, batching and original-log replay hold', () => {
  const s = refusal('available'), snapshot = structuredClone(s);
  let ticks = s; for (let i = 0; i < 330; i++) {ticks = advanceBoundary(ticks, 1); assert.equal(ticks.generated, ticks.waiting + ticks.completed); assert.ok(ticks.waiting >= 0);}
  assert.deepEqual(s, snapshot); assert.deepEqual(ticks, advanceBoundary(s, 330));
  assert.deepEqual(replayBoundary(ticks.seed, ticks.fixture, ticks.authorityFixture, JSON.parse(JSON.stringify(ticks.commands))), ticks);
  assert.equal(ticks.time, 480); assert.equal(applyBoundaryAction(ticks, 'recheck').result.ok, false);
  assert.equal(getBoundaryView(ticks).result!.history.at(-1)!.at, 480);
});
