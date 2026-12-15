import {chromium} from '@playwright/test';
import {PNG} from 'pngjs';
import {mkdir, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const out = 'artifacts/experience/teaching';
await mkdir(out, {recursive: true});
const browser = await chromium.launch({channel: 'chromium'});
const page = await browser.newPage({viewport: {width: 1280, height: 720}}), errors = [], views = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {if (message.type() === 'error') errors.push(message.text());});
try {
  await page.goto('http://127.0.0.1:5189/app.html?view=experience&qa=1');
  await page.locator('.experience-app[data-ready=true]').waitFor({timeout: 60000});
  await page.evaluate(() => window.__EXPERIENCE_TEST__.setPaused(true));
  const before = await page.evaluate(() => window.__EXPERIENCE_TEST__.getWorld());
  for (let pass = 0; pass < 2; pass++) {
    for (const focus of ['pickup', 'exit', 'arrival', 'entry', 'road', 'hub']) {
      await page.locator(`.experience-locations [data-focus=${focus}]`).click();
      await page.waitForTimeout(650);
      const scene = await page.evaluate(() => window.__EXPERIENCE_RENDER__);
      assert.equal(scene.layers.verticalDisplacement, 0);
      assert.equal(scene.layers.p2Floor, -6.2);
      assert.deepEqual(await page.evaluate(() => window.__EXPERIENCE_TEST__.getWorld()), before);
      const png = PNG.sync.read(await page.locator('canvas').first().screenshot()), buckets = new Set();
      for (let i = 0; i < png.data.length; i += 128) buckets.add(`${png.data[i]>>4},${png.data[i+1]>>4},${png.data[i+2]>>4}`);
      assert.ok(buckets.size > 25, `${focus}: restored source resources render nonblank`);
      views.push({pass, focus, geometries: scene.geometries, textures: scene.textures, buckets: buckets.size});
    }
  }
  await page.locator('[data-action=guide]').first().click();
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => window.__EXPERIENCE_RENDER__.focus), 'pickup');
  await page.evaluate(() => window.__EXPERIENCE_TEST__.advance(720));
  await page.locator('.experience-discussion summary').click();
  assert.equal(await page.locator('.experience-discussion li').count(), 3);
  await page.locator('.experience-discussion').screenshot({path: `${out}/discussion.png`});
  await page.getByRole('button', {name: /1 · 接人引导/}).click();
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => window.__EXPERIENCE_RENDER__.focus), 'pickup');
  assert.equal((await page.evaluate(() => window.__EXPERIENCE_TEST__.getView())).time, 0);
  assert.deepEqual(errors, []);
  await writeFile(`${out}/results.json`, JSON.stringify({checks: ['two full camera cycles retain source geometry and world state', 'open discussion and guide-first retry use actual UI'], views, errors}, null, 2));
  console.log('Teaching and source-cache checks passed (2 groups)');
} finally {await browser.close();}
