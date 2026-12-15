// Node runs these tests with --experimental-strip-types. The browser project
// intentionally does not require @types/node or a tsconfig/package change.
// @ts-ignore Node's runtime supplies this module.
import { test } from 'node:test';
// @ts-ignore Node's runtime supplies this module.
import assert from 'node:assert/strict';
import type { ActionId, GameState } from './types';

// A URL runtime import works with Node's TS stripping while the extensionless
// type query also works with the existing browser TypeScript configuration.
const { createGame, stepGame, act, actionAvailability, formatTime }: typeof import('./simulation') =
  await import(new URL('./simulation.ts', import.meta.url).href);

function check(s: GameState): void {
  assert.ok(Math.abs(s.arrived - s.departed - s.queue) < 1e-7, 'car conservation');
  assert.ok(s.queue >= 0 && s.pedestrians >= 0 && s.departed >= 0);
  assert.equal(s.staffTotal, 3);
  assert.equal(s.staffBusy, Number(s.guiding) + Number(s.verification === 'active')
    + Number(s.coordination === 'active') + Number(s.relief === 'active'));
  assert.ok(s.staffBusy >= 0 && s.staffBusy <= 3);
}

function strategy(s: GameState, relief = true, releaseAt = -1): GameState {
  if (s.time === 0) s = act(act(s, 'guide'), 'verify');
  if (s.time === 12) s = act(s, 'coordinate');
  if (relief && s.time >= 45 && s.pedestrians >= 6) s = act(s, 'relief');
  if (s.time === releaseAt) s = act(s, 'release');
  return s;
}

function run(policy: (s: GameState) => GameState, seed = 41): GameState {
  let s = createGame(seed);
  check(s);
  while (s.status === 'playing') {
    s = policy(s);
    check(s);
    const before = s;
    s = stepGame(s, 1);
    check(s);
    assert.ok(s.departed - before.departed <= before.capacity + 1e-7, 'capacity-limited discharge');
    assert.ok(s.time <= 300);
  }
  return s;
}

test('initial queue is included in arrivals and games have independent arrays', () => {
  const a = createGame();
  const b = createGame();
  assert.equal(a.seed, 41);
  assert.equal(a.queue, 18);
  assert.equal(a.arrived, a.queue);
  assert.equal(a.departed, 0);
  assert.notEqual(a.logs, b.logs);
  assert.notEqual(a.actions, b.actions);
  assert.notEqual(a.history, b.history);
  assert.deepEqual(a, b);
  check(a);
});

test('act and step never mutate the input or nested records', () => {
  const original = createGame();
  const snapshot = structuredClone(original);
  Object.freeze(original.logs[0]);
  Object.freeze(original.history[0]);
  Object.freeze(original.logs);
  Object.freeze(original.history);
  Object.freeze(original.actions);
  Object.freeze(original);
  const next = stepGame(act(original, 'verify'), 20);
  assert.deepEqual(original, snapshot);
  assert.equal(next.verified, true);
  assert.notEqual(next.logs, original.logs);
});

test('fixed ticks give identical results for batched and fractional dt', () => {
  const initial = act(act(createGame(87), 'guide'), 'verify');
  const whole = stepGame(initial, 40);
  let seconds = initial;
  let fractions = initial;
  for (let i = 0; i < 40; i++) seconds = stepGame(seconds, 1);
  for (let i = 0; i < 160; i++) fractions = stepGame(fractions, 0.25);
  assert.deepEqual(whole, seconds);
  assert.deepEqual(whole, fractions);
  assert.deepEqual(stepGame(stepGame(initial, 0.3), 0.7), stepGame(initial, 1));
  assert.equal(stepGame(initial, 0.75).queue, initial.queue);
});

test('recorded actions replay exactly after JSON serialization', () => {
  const end = run(s => strategy(s));
  let replay: GameState = JSON.parse(JSON.stringify(createGame(end.seed)));
  for (const action of end.actions) {
    replay = stepGame(replay, action.time - replay.time);
    replay = act(replay, action.id);
  }
  replay = stepGame(replay, end.time - replay.time);
  assert.deepEqual(replay, end);
  assert.deepEqual(run(s => strategy(s)), end);
  assert.notEqual(stepGame(createGame(1), 20).arrived, stepGame(createGame(2), 20).arrived);
});

test('verification occupies one worker for 12 seconds and cannot be skipped', () => {
  const initial = createGame();
  assert.equal(actionAvailability(initial, 'coordinate').enabled, false);
  assert.match(actionAvailability(initial, 'coordinate').reason, /核验/);
  assert.equal(act(initial, 'coordinate'), initial);
  const waiting = stepGame(act(initial, 'verify'), 11.75);
  assert.equal(waiting.staffBusy, 1);
  assert.equal(waiting.verified, false);
  const done = stepGame(waiting, 0.25);
  assert.equal(done.time, 12);
  assert.equal(done.verified, true);
  assert.equal(done.verification, 'done');
  assert.equal(done.staffBusy, 0);
  assert.equal(actionAvailability(done, 'coordinate').enabled, true);
});

test('fractional dispatch never completes before its full delay', () => {
  const start = act(stepGame(createGame(), 0.5), 'verify');
  assert.equal(stepGame(start, 11.5).verified, false);
  assert.equal(stepGame(start, 12).verified, false);
  assert.equal(stepGame(start, 12.5).verified, true);
});

test('coordination takes 24 seconds, then ramps downstream capacity for 12 seconds', () => {
  const ready = stepGame(act(act(createGame(), 'guide'), 'verify'), 12);
  const pending = act(ready, 'coordinate');
  assert.equal(pending.capacity, ready.capacity);
  assert.equal(pending.queue, ready.queue);
  assert.equal(pending.departed, ready.departed);
  assert.equal(pending.staffBusy, 2);
  assert.equal(stepGame(pending, 23).coordination, 'active');
  const confirmed = stepGame(pending, 24);
  assert.equal(confirmed.coordination, 'done');
  assert.equal(confirmed.staffBusy, 1);
  assert.equal(confirmed.capacity, 0.9);
  assert.ok(stepGame(confirmed, 6).capacity > confirmed.capacity);
  assert.equal(stepGame(confirmed, 12).capacity, 1.35);
});

test('relief travels for 6 seconds, serves pedestrians, releases staff and can repeat', () => {
  const initial = createGame();
  const active = act(initial, 'relief');
  assert.equal(active.staffBusy, 1);
  assert.equal(active.pedestrians, initial.pedestrians);
  const arrived = stepGame(active, 6);
  assert.equal(arrived.pedestrians, stepGame(initial, 6).pedestrians);
  assert.ok(stepGame(arrived, 1).pedestrians < stepGame(initial, 7).pedestrians);
  assert.equal(stepGame(active, 41).staffBusy, 1);
  const done = stepGame(active, 42);
  assert.equal(done.relief, 'done');
  assert.equal(done.staffBusy, 0);
  assert.equal(actionAvailability(done, 'relief').enabled, true);
  assert.equal(act(done, 'relief').staffBusy, 1);
});

test('all three workers can be occupied and return individually as tasks finish', () => {
  let s = act(act(act(createGame(), 'guide'), 'verify'), 'relief');
  check(s);
  assert.equal(s.staffBusy, 3);
  s = stepGame(s, 12);
  assert.equal(s.staffBusy, 2);
  s = act(s, 'coordinate');
  check(s);
  assert.equal(s.staffBusy, 3);
  s = stepGame(s, 24);
  check(s);
  assert.equal(s.staffBusy, 2);
  s = stepGame(s, 6);
  check(s);
  assert.equal(s.staffBusy, 1);
  s = act(s, 'release');
  check(s);
  assert.equal(s.staffBusy, 0);
});

test('external coordination cannot bypass the unstaffed local gate', () => {
  const verified = stepGame(act(createGame(), 'verify'), 12);
  const coordinated = stepGame(act(verified, 'coordinate'), 36);
  const local = stepGame(verified, 36);
  assert.equal(coordinated.coordination, 'done');
  assert.equal(coordinated.capacity, local.capacity);
  assert.equal(coordinated.departed, local.departed);
  assert.equal(coordinated.queue, local.queue);
});

test('guidance persists until release; releasing trades car capacity for pedestrian service', () => {
  const active = act(createGame(), 'guide');
  assert.equal(active.staffBusy, 1);
  assert.equal(stepGame(active, 20).guiding, true);
  const released = act(active, 'release');
  assert.equal(released.staffBusy, 0);
  assert.equal(released.guiding, false);
  assert.ok(released.capacity < active.capacity);
  assert.ok(stepGame(released, 10).pedestrians < stepGame(active, 10).pedestrians);
  assert.equal(released.queue, active.queue);
});

test('duplicates, invalid actions and unavailable releases are exact no-ops with Chinese reasons', () => {
  for (const id of ['verify', 'guide', 'relief'] as ActionId[]) {
    const state = act(createGame(), id);
    assert.equal(act(state, id), state);
    assert.match(actionAvailability(state, id).reason, /[\u4e00-\u9fff]/);
    assert.equal(state.actions.length, 1);
  }
  const pending = act(stepGame(act(createGame(), 'verify'), 12), 'coordinate');
  assert.equal(act(pending, 'coordinate'), pending);
  const fresh = createGame();
  assert.equal(act(fresh, 'release'), fresh);
  assert.equal(act(fresh, 'bogus' as ActionId), fresh);
  assert.equal(act({ ...fresh, staffBusy: 3 }, 'guide').guiding, false);
});

test('conservation, staff bounds and capacity limits hold across winning seeds', () => {
  for (const seed of [0, 1, 2, 7, 41, 87, 999, 0xffffffff]) {
    const won = run(s => strategy(s), seed);
    assert.equal(won.status, 'won', `seed ${seed}`);
    assert.ok(won.time >= 180 && won.time <= 240);
    assert.ok(won.queue <= 8 && won.pedestrians <= 8 && won.pedestrianWait <= 12);
    assert.equal(won.stableSeconds, 12);
    assert.ok(won.peakQueue < 42, 'skillful play can entirely avoid overflow');
  }
});

test('choices have real outcomes: baseline and neglected pedestrians lose; late release wins slower', () => {
  const baseline = run(s => s);
  const vehicleOnly = run(s => strategy(s, false));
  const earlyRelease = run(s => strategy(s, true, 50));
  const lateRelease = run(s => strategy(s, true, 160));
  const balanced = run(s => strategy(s));
  assert.equal(baseline.status, 'lost');
  assert.equal(vehicleOnly.status, 'lost');
  assert.ok(vehicleOnly.pedestrians > balanced.pedestrians);
  assert.equal(earlyRelease.status, 'lost');
  assert.equal(lateRelease.status, 'won');
  assert.ok(lateRelease.time > balanced.time);
  assert.ok(lateRelease.waitTotal > balanced.waitTotal);
});

test('overflow reduces real discharge and only prolonged overflow loses', () => {
  const normal = createGame();
  const full = { ...normal, queue: 50, arrived: 50, peakQueue: 50 };
  const ticked = stepGame(full, 1);
  assert.ok(ticked.departed < stepGame(normal, 1).departed);
  assert.equal(ticked.overflowSeconds, 1);
  assert.equal(ticked.status, 'playing');
  const lost = stepGame(full, 40);
  assert.equal(lost.status, 'lost');
  assert.equal(lost.overflowSeconds, 40);
  const recovered = stepGame({ ...normal, overflowSeconds: 39 }, 1);
  assert.equal(recovered.overflowSeconds, 0);
  assert.equal(recovered.status, 'playing');
});

test('wave ending, verification and pedestrian safety gate the entire 12-second recovery', () => {
  const safe: GameState = { ...createGame(), time: 159, queue: 0, arrived: 0,
    pedestrians: 0, verified: true, verification: 'done' };
  const waveEnd = stepGame(safe, 1);
  assert.equal(waveEnd.arrivalRate, 0);
  assert.equal(waveEnd.stableSeconds, 0);
  assert.equal(stepGame(waveEnd, 11).status, 'playing');
  assert.equal(stepGame(waveEnd, 12).status, 'won');
  const unverified = stepGame({ ...waveEnd, verified: false }, 12);
  assert.equal(unverified.stableSeconds, 0);
  const unsafe = stepGame({ ...waveEnd, pedestrians: 20, stableSeconds: 11 }, 1);
  assert.equal(unsafe.stableSeconds, 0);
  assert.equal(unsafe.status, 'playing');
  const after = stepGame({ ...waveEnd, verified: false }, 30);
  assert.equal(after.arrived, waveEnd.arrived);
});

test('deadline loss and all terminal states are frozen even for huge dt', () => {
  const nearDeadline = { ...createGame(), time: 299, queue: 0, arrived: 0, pedestrians: 0 };
  const lost = stepGame(nearDeadline, 10000);
  assert.equal(lost.time, 300);
  assert.equal(lost.status, 'lost');
  assert.match(lost.logs.at(-1)?.title, /期限/);
  for (const end of [lost, run(s => strategy(s))]) {
    assert.equal(stepGame(end, 500), end);
    for (const id of ['guide', 'verify', 'coordinate', 'relief', 'release'] as ActionId[]) {
      assert.equal(actionAvailability(end, id).enabled, false);
      assert.equal(act(end, id), end);
    }
  }
});

test('invalid dt is a no-op and formatTime is stable', () => {
  const initial = createGame();
  for (const dt of [0, -1, NaN, Infinity, -Infinity]) assert.equal(stepGame(initial, dt), initial);
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(185.9), '03:05');
  assert.equal(formatTime(300), '05:00');
  assert.equal(formatTime(-1), '00:00');
  assert.equal(formatTime(NaN), '00:00');
});
