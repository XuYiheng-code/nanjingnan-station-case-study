// @ts-nocheck
import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultSessionConfig, initialSessionConfig, MISSIONS, normalizeSessionConfig, writeSessionConfig} from './sessionConfig.ts';
import {teachingRecordKey, teachingRecordText} from './teachingRecord.ts';

test('only two implemented missions are selectable and carry task, role and evidence introductions', () => {
  assert.deepEqual(MISSIONS.map(m => m.id), ['parking-01', 'boundary-02']);
  assert.deepEqual(MISSIONS.map(m => m.title), ['车库拥堵疏导与道路协同', '出站通道占用核查与处置']);
  for (const mission of MISSIONS) {
    assert.ok(mission.objectives.length >= 3 && mission.actors.length >= 3 && mission.evidence.length >= 3);
    assert.ok(mission.actors.every(actor => actor.responsibility && actor.boundary));
    assert.match(mission.limit, /教学/);
  }
});
test('configuration rejects unknown modes, unsupported speeds and malformed seeds', () => {
  const defaults = defaultSessionConfig();
  for (const seed of [0, -1, 1.5, NaN, Infinity, 1000000000]) assert.equal(normalizeSessionConfig({seed}).seed, defaults.seed);
  assert.equal(normalizeSessionConfig({speed: 100}).speed, 1);
  assert.equal(normalizeSessionConfig({scenario: 'boundary-02', mode: 'presentation'}).mode, 'play');
  assert.equal(normalizeSessionConfig({boundaryFixture: 'missing', authorityFixture: 'invented'}).boundaryFixture, 'refusal');
  assert.equal(normalizeSessionConfig({authorityFixture: 'invented'}).authorityFixture, 'busy');
});
test('all supported preparation choices round-trip through HTTP and offline URLs', () => {
  const config = normalizeSessionConfig({scenario: 'boundary-02', boundaryFixture: 'false_alarm', authorityFixture: 'available', parkingFixture: 'cooperative', seed: 917, speed: 4, reducedMotion: true});
  for (const address of ['http://127.0.0.1:5189/app.html?view=experience', 'file:///tmp/game.html']) {
    const url = new URL(address); writeSessionConfig(url, config);
    assert.deepEqual(initialSessionConfig(url.searchParams), config);
  }
  assert.equal(initialSessionConfig(new URLSearchParams(), true).reducedMotion, true);
  assert.equal(initialSessionConfig(new URLSearchParams('motion=normal'), true).reducedMotion, false);
});
test('record content fingerprints and exports retain conditions and pending work', () => {
  const record = {scenario: 'S02', title: '未完成', seed: 1, conditions: '忙碌', reasons: ['等待'], pending: ['需复核'], events: [{at: 66, text: '核查回传'}]};
  assert.equal(teachingRecordKey(record), teachingRecordKey(structuredClone(record)));
  assert.notEqual(teachingRecordKey(record), teachingRecordKey({...record, seed: 2}));
  assert.notEqual(teachingRecordKey(record), teachingRecordKey({...record, conditions: '可以安排'}));
  const text = teachingRecordText(record, '我们保留了待办。');
  assert.match(text, /我们保留了待办/); assert.match(text, /需复核/); assert.match(text, /T\+01:06/);
  assert.match(text, /不是南京南站实测事件/);
});
