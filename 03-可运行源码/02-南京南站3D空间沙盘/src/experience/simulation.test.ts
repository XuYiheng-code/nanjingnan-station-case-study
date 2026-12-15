// @ts-ignore Node supplies these test modules without affecting the browser tsconfig.
import {test} from 'node:test';
// @ts-ignore Node supplies this assertion module.
import assert from 'node:assert/strict';
import type {ActionIntent, FixtureId} from './types';

const {createWorld, advanceWorld, applyAction, getObservation, queueCounts, buildDebrief, replayCommands, auditWorld, SCENARIO}: typeof import('./simulation') =
  await import(new URL('./simulation.ts', import.meta.url).href);

const act = (s: ReturnType<typeof createWorld>, intent: ActionIntent) => {
  const result = applyAction(s, intent); assert.equal(result.result.ok, true, `${intent.id}: ${result.result.reason}`); return result.state;
};
function recommended(fixture: FixtureId = 'constrained', seed = 20261002) {
  let s = advanceWorld(createWorld(seed, fixture), 30);
  s = act(s, {id: 'inspect'}); s = advanceWorld(s, 135);
  s = act(s, {id: 'guide'}); s = advanceWorld(s, 120);
  s = act(s, {id: 'request'});
  return advanceWorld(s, 435);
}

test('initial vehicles and passengers are included in the conservation ledger', () => {
  const s = createWorld(); assert.deepEqual(auditWorld(s), []);
  assert.equal(s.generatedVehicles, Object.values(SCENARIO.initial).reduce((a, b) => a + b, 0));
  assert.equal(getObservation(s).queues.road.count, null);
  assert.equal(getObservation(s).vehicles.some(v => v.node === 'road'), false);
});

test('actions and time advancement preserve caller snapshots', () => {
  const s = createWorld(), original = structuredClone(s);
  const next = advanceWorld(act(s, {id: 'guide'}), 80);
  assert.deepEqual(s, original); assert.notEqual(next.vehicles, s.vehicles);
});

test('fixed-step batching and JSON command replay are deterministic', () => {
  const initial = act(createWorld(34), {id: 'inspect'});
  let seconds = initial; for (let i = 0; i < 145; i++) seconds = advanceWorld(seconds, 1);
  assert.deepEqual(advanceWorld(initial, 145), seconds);
  const end = recommended();
  assert.deepEqual(replayCommands(end.seed, end.fixture, JSON.parse(JSON.stringify(end.commands))), end);
  assert.deepEqual(end, recommended());
});

test('all ticks conserve entities and respect receiving capacity in sustained congestion', () => {
  let s = createWorld(); s = act(s, {id: 'entry_fast'});
  for (let i = 0; i < 720; i++) {s = advanceWorld(s, 1); assert.deepEqual(auditWorld(s), [], `at ${s.time}`);}
  assert.ok(s.vehicles.some(v => v.node === 'outside' && v.kind === 'background'), 'background boundary demand is retained');
  assert.equal(s.time, 720);
});

test('guidance begins only after the assigned team arrives', () => {
  const initial = act(createWorld(), {id: 'guide', teamId: 'team_2'});
  const before = advanceWorld(initial, 31);
  assert.equal(before.teams[1].status, 'travelling');
  assert.equal(advanceWorld(initial, 32).teams[1].status, 'guiding');
  assert.deepEqual(queueCounts(before), queueCounts(advanceWorld(createWorld(), 31)));
});

test('a busy team cannot be assigned twice or obtain new resources', () => {
  let s = act(createWorld(), {id: 'inspect', teamId: 'team_1'}); s = advanceWorld(s, 8);
  assert.equal(applyAction(s, {id: 'guide', teamId: 'team_1'}).result.ok, false);
  s = act(s, {id: 'guide', teamId: 'team_2'}); s = advanceWorld(s, 8);
  assert.equal(applyAction(s, {id: 'inspect'}).result.ok, false);
  assert.equal(s.teams.length, 2);
});

test('road knowledge requires travel, observation and message delivery', () => {
  const initial = act(createWorld(), {id: 'inspect'});
  assert.equal(getObservation(advanceWorld(initial, 118)).queues.road.count, null);
  assert.equal(getObservation(advanceWorld(initial, 128)).queues.road.count, null);
  const observed = getObservation(advanceWorld(initial, 129));
  assert.notEqual(observed.queues.road.count, null);
  assert.equal(observed.queues.road.observedAt, 119);
  assert.equal(observed.queues.road.receivedAt, 129);
});

test('guidance only reveals local pickup information and road snapshots become stale', () => {
  const local = getObservation(advanceWorld(act(createWorld(), {id: 'guide'}), 200));
  assert.equal(local.queues.road.count, null); assert.equal(local.queues.pickup.observedAt, 200);
  const checked = act(createWorld(), {id: 'inspect'});
  const a = getObservation(advanceWorld(checked, 150)), b = getObservation(advanceWorld(checked, 250));
  assert.equal(a.queues.road.count, b.queues.road.count);
  assert.equal(b.queues.road.stale, true);
  assert.deepEqual(a.vehicles.filter(v => v.node === 'road'), b.vehicles.filter(v => v.node === 'road'));
  const old = getObservation(advanceWorld(createWorld(), 160));
  assert.deepEqual(old.approaching, getObservation(createWorld()).approaching, 'old pickup observations cannot reveal new arrivals');
  assert.ok(local.approaching.every(p => p.startedAt <= 200 && p.arrivesAt > 200));
});

test('debrief preserves unknown and dated role information instead of replacing it with hindsight', () => {
  const inspected = act(createWorld(), {id: 'inspect'});
  const received = advanceWorld(inspected, 129);
  const saved = structuredClone(received.roleHistory);
  const end = advanceWorld(received, 591), debrief = buildDebrief(end);
  assert.deepEqual(received.roleHistory, saved);
  assert.equal(debrief.roleHistory.find(p => p.at === 120)?.queues.road.count, null);
  const report = debrief.roleHistory.find(p => p.at === 129)?.queues.road;
  assert.equal(report?.observedAt, 119); assert.equal(report?.receivedAt, 129);
  const final = debrief.roleHistory.at(-1)!;
  assert.equal(final.queues.road.count, report?.count);
  assert.equal(final.queues.road.stale, true);
  assert.equal(debrief.roleEvents[0].at, 0);
});

test('incomplete requests are allowed and remain the same request when completed', () => {
  let s = act(createWorld(), {id: 'brief_request'}); s = advanceWorld(s, 30);
  assert.equal(s.request.status, 'needs_information');
  s = act(s, {id: 'inspect'}); s = advanceWorld(s, 130);
  s = act(s, {id: 'request'});
  assert.equal(s.request.id, 'REQ-001'); assert.equal(s.request.complete, true);
  assert.equal(s.events.filter(e => e.type === 'COORDINATION_SUBMITTED').length, 1);
});

test('acceptance and follow-up do not increase downstream road capacity', () => {
  let s = act(createWorld(), {id: 'inspect'}); s = advanceWorld(s, 150);
  s = act(s, {id: 'request'}); s = advanceWorld(s, 28);
  assert.equal(s.request.status, 'accepted'); assert.equal(s.request.executionAt, null);
  s = advanceWorld(s, 98); assert.equal(s.request.status, 'deferred');
  const follow = act(s, {id: 'follow_up'});
  const unchanged = advanceWorld(s, 100), changed = advanceWorld(follow, 100);
  assert.deepEqual(queueCounts(changed), queueCounts(unchanged));
  assert.equal(changed.request.executionAt, null);
  assert.equal(applyAction(follow, {id: 'follow_up'}).result.ok, false);
});

test('cooperative fixture permits actual execution without changing platform authority', () => {
  const constrained = recommended(), cooperative = recommended('cooperative');
  assert.equal(constrained.request.executionAt, null); assert.ok(cooperative.request.executionAt !== null);
  assert.ok(cooperative.completedTrips > constrained.completedTrips);
  assert.deepEqual(auditWorld(cooperative), []);
  assert.equal(applyAction(createWorld(), {id: 'fine'} as unknown as ActionIntent).result.ok, false);
});

test('a receipt requires a new delivered verification and never represents joint acceptance', () => {
  let s = act(createWorld(20261002, 'cooperative'), {id: 'inspect'});
  s = advanceWorld(s, 165); s = act(s, {id: 'guide'}); s = advanceWorld(s, 120);
  s = act(s, {id: 'request'}); s = advanceWorld(s, 174);
  assert.equal(s.request.status, 'receipt_received'); assert.equal(s.request.verifiedAt, null);
  s = act(s, {id: 'verify'}); s = advanceWorld(s, 128);
  assert.equal(s.request.status, 'receipt_received');
  s = advanceWorld(s, 1);
  assert.equal(s.request.status, 'verified'); assert.equal(s.request.verifiedAt, 588);
  assert.ok(buildDebrief(s).pending.some(p => p.includes('没有确认各方验收')));
  assert.equal(applyAction(s, {id: 'follow_up'}).result.ok, false);
});

test('entry-first and waiting-only paths reach a debrief without forced inspection', () => {
  const entry = advanceWorld(act(createWorld(), {id: 'entry_slow'}), 720);
  const wait = advanceWorld(createWorld(), 720);
  assert.equal(getObservation(entry).ended, true); assert.equal(getObservation(wait).ended, true);
  assert.equal(entry.reports.road, undefined); assert.equal(wait.reports.road, undefined);
  assert.ok(buildDebrief(entry).pending.length > 0);
});

test('partial windows never claim final success and complete runs emit distinct outcome records', () => {
  const partial = buildDebrief(advanceWorld(createWorld(), 120));
  assert.equal(partial.outcome, 'BR4'); assert.equal(partial.completeRun, false);
  const end = recommended(); const result = buildDebrief(end);
  assert.equal(result.request.status, 'deferred');
  assert.ok(result.reasons.some(r => r.includes('需求')));
  assert.ok(result.events.some(e => e.type === 'SERVICE_STARTED'));
  assert.ok(['BR1','BR2','BR3','BR4'].includes(result.outcome));
});

test('all four outcomes are reachable from evaluated traffic processes', () => {
  assert.equal(buildDebrief(recommended()).outcome, 'BR2');
  assert.equal(buildDebrief(recommended('cooperative')).outcome, 'BR1');
  const fast = advanceWorld(act(createWorld(), {id: 'entry_fast'}), 720);
  assert.equal(buildDebrief(fast).outcome, 'BR3');
  assert.equal(buildDebrief(advanceWorld(createWorld(), 720)).outcome, 'BR4');
});
