import {chromium} from '@playwright/test';
import {mkdir, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const out = process.env.HUB_COMPARE_OUT || 'artifacts/experience/model-alignment';
await mkdir(out, {recursive: true});
const browser = await chromium.launch({channel: 'chromium'});
const records = {}, errors = {};
try {
  for (const [name, url] of Object.entries({online: 'https://view.hubcoord.cn/app.html?view=finale&qa=1', local: 'http://127.0.0.1:5189/app.html?view=finale&qa=1'})) {
    const context = await browser.newContext({viewport: {width: 1600, height: 1000}, deviceScaleFactor: 1});
    const page = await context.newPage(); errors[name] = []; records[name] = {};
    page.on('pageerror', error => errors[name].push(error.message));
    await page.goto(url, {waitUntil: 'networkidle', timeout: 60000});
    await page.waitForFunction(() => window.__HUB_TEST__ && window.__HUB_RENDER__, {timeout: 60000});
    await page.evaluate(() => window.__HUB_TEST__.setRunning(false));
    records[name].assets = await page.evaluate(() => [...document.querySelectorAll('script[src],link[rel=stylesheet]')].map(el => el.src || el.href));
    for (const view of ['overview', 'waiting', 'parking', 'governance']) {
      await page.evaluate(v => {window.__HUB_TEST__.setView(v); if (v === 'parking') window.__HUB_TEST__.selectParking('P2');}, view);
      await page.waitForTimeout(2200);
      records[name][view] = await page.evaluate(() => window.__HUB_RENDER__);
      await page.screenshot({path: `${out}/${name}-${view}.png`});
    }
    if (name === 'local') {
      await page.goto('http://127.0.0.1:5189/app.html?view=experience&qa=1');
      await page.waitForFunction(() => window.__EXPERIENCE_RENDER__?.layers.sourceModel);
      const game = await page.evaluate(() => window.__EXPERIENCE_RENDER__.layers.sourceModel);
      // Visibility/cut flags belong to each view, not the shared construction data.
      for (const key of ['axes','levels','source','accuracy','platforms','tracks','parking','metroLines','metroGroups','photoSurvey']) {
        assert.ok(Object.hasOwn(game, key)); assert.deepEqual(game[key], records.local.overview.model[key], `game baseline: ${key}`);
      }
      records.local.gameModel = game;
      await page.screenshot({path: `${out}/local-game-parking.png`});
      await page.goto('http://127.0.0.1:5189/app.html?view=experience&scenario=boundary-02&qa=1');
      await page.waitForFunction(() => window.__BOUNDARY_RENDER__?.sourceModel);
      const boundary = await page.evaluate(() => window.__BOUNDARY_RENDER__);
      for (const key of ['axes','levels','source','accuracy','platforms','tracks','parking','metroLines','metroGroups','photoSurvey']) {
        assert.deepEqual(boundary.sourceModel[key], records.local.overview.model[key], `S02 baseline: ${key}`);
      }
      assert.equal(boundary.sourceModel.floorDisplacement, 0);
      assert.ok(boundary.supports.every(support => support.y !== null));
      records.local.boundaryGameModel = boundary.sourceModel;
      records.local.boundarySupports = boundary.supports;
      await page.screenshot({path: `${out}/local-game-boundary.png`});
    }
    await context.close();
  }
  assert.deepEqual(records.local.overview.model, records.online.overview.model, 'the full station must share exact model metadata');
  assert.deepEqual(errors.online, []); assert.deepEqual(errors.local, []);
  await writeFile(`${out}/comparison.json`, JSON.stringify({sameModelMetadata: true, records, errors}, null, 2));
  console.log('Online/local station and both game models match; four paired views and two games captured');
} finally {await browser.close();}
