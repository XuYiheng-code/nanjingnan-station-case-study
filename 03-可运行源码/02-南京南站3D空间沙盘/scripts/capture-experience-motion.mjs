import {chromium} from '@playwright/test';
import {mkdir, rename, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const out = process.env.EXPERIENCE_MOTION_OUT || 'artifacts/experience/release-2';
await mkdir(out, {recursive: true});
const browser = await chromium.launch({channel: 'chromium'});
const context = await browser.newContext({viewport: {width: 1600, height: 1000}, recordVideo: {dir: `${out}/motion`, size: {width: 1600, height: 1000}}});
const page = await context.newPage(), errors = [];
page.on('pageerror', error => errors.push(error.message));
let initial, final;
try {
  await page.goto('http://127.0.0.1:5189/app.html?view=experience&qa=1');
  await page.locator('.experience-app[data-ready=true]').waitFor({timeout: 60000});
  await page.evaluate(() => window.__EXPERIENCE_TEST__.setPaused(true));
  await page.locator('[data-action=guide]').first().click();
  await page.evaluate(() => window.__EXPERIENCE_TEST__.advance(32));
  await page.locator('[data-action=inspect]').first().click();
  await page.locator('.experience-locations [data-focus=pickup]').click();
  await page.getByLabel('现场模拟速度', {exact: true}).selectOption('2');
  await page.waitForTimeout(700);
  initial = await page.evaluate(() => window.__EXPERIENCE_RENDER__);
  const firstGroup = initial.passengers.approachPositions.slice(0, 3);
  for (let i = 0; i < firstGroup.length; i++) for (let j = i + 1; j < firstGroup.length; j++) {
    assert.ok(Math.hypot(...firstGroup[i].map((n, axis) => n - firstGroup[j][axis])) >= .5, 'sampled travellers do not occupy the same place');
  }
  await page.getByRole('button', {name: '继续运行', exact: true}).click();
  await page.waitForTimeout(14000);
  final = await page.evaluate(() => window.__EXPERIENCE_RENDER__);
  assert.ok(final.time > initial.time);
  assert.notDeepEqual(final.teampositions[0].position, initial.teampositions[0].position);
  assert.ok(initial.passengers.approaching > 0 && final.passengers.approaching > 0);
  assert.notDeepEqual(final.passengers.approachPositions, initial.passengers.approachPositions);
  await page.getByRole('button', {name: '暂停运行', exact: true}).click();
  await page.waitForTimeout(700);
  await page.screenshot({path: `${out}/movement-end.png`});
  assert.deepEqual(errors, []);
} finally {await context.close(); await browser.close();}
await rename(await page.video().path(), `${out}/movement.webm`);
await writeFile(`${out}/motion.json`, JSON.stringify({initialTime: initial.time, finalTime: final.time, gpu: final.gpu, fps: final.fps,
  teamsBefore: initial.teampositions, teamsAfter: final.teampositions, peopleBefore: initial.passengers, peopleAfter: final.passengers, errors}, null, 2));
console.log('Unpaused movement capture passed');
