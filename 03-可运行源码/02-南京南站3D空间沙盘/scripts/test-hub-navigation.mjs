import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const out = 'artifacts/hub-navigation';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [], captures = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const button = name => page.getByRole('button', { name, exact: true });
const state = () => page.evaluate(() => window.__HUB_TEST__.getState());
async function capture(name) {
  await page.waitForTimeout(1100);
  await page.screenshot({ path: `${out}/${name}.png` });
  const pixels = PNG.sync.read(await page.locator('canvas').screenshot()), colors = new Set();
  for (let i = 0; i < pixels.data.length; i += 32) colors.add(`${pixels.data[i] >> 4},${pixels.data[i+1] >> 4},${pixels.data[i+2] >> 4}`);
  assert.ok(colors.size > 35, `${name}: nonblank 3D canvas`);
  const bounds = await page.evaluate(() => {
    const box = element => { const r = element.getBoundingClientRect(); return { left:r.left, top:r.top, right:r.right, bottom:r.bottom, width:r.width, height:r.height }; };
    const primary = document.querySelector('.hub-modes'), secondary = document.querySelector('.hub-space-modes');
    const labels = [...document.querySelectorAll('.gov-world-chip')].map(box);
    const panel = document.querySelector('.hub-governance');
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      buttons: [...document.querySelectorAll('.hub-modes button, .hub-space-modes button')].map(el => ({ ...box(el), fits: el.scrollWidth <= el.clientWidth })),
      secondaryBelowHeader: !secondary || box(secondary).top >= box(document.querySelector('.hub-header')).bottom,
      primaryFits: box(primary).left >= 0 && box(primary).right <= innerWidth,
      labelsClearOfPanel: innerWidth < 1100 || !panel || labels.every(label => label.right < box(panel).left),
      worldOverlaps: labels.flatMap((a,i) => labels.slice(i+1).filter(b => Math.min(a.right,b.right)-Math.max(a.left,b.left)>2 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2)),
    };
  });
  assert.equal(bounds.overflow, false, `${name}: no horizontal overflow`);
  assert.ok(bounds.primaryFits && bounds.secondaryBelowHeader, `${name}: navigation does not overlap`);
  assert.ok(bounds.labelsClearOfPanel, `${name}: 3D labels clear of the inspector`);
  assert.ok(bounds.buttons.every(b => b.height >= 44 && b.fits && b.left >= 0 && b.right <= page.viewportSize().width), `${name}: usable, fitted navigation buttons`);
  assert.equal(bounds.worldOverlaps.length, 0, `${name}: 3D labels do not overlap`);
  captures.push({ name, colors: colors.size, bounds });
}

try {
  await page.goto('http://127.0.0.1:5188/app.html?view=finale&qa=1');
  await page.locator('.hub-app[data-ready=true]').waitFor({ timeout: 60000 });
  assert.deepEqual(await page.locator('.hub-modes button').allTextContents(), ['空间','行政区划','主体分工']);
  assert.deepEqual(await page.locator('.hub-space-modes button').allTextContents(), ['全站','剖切','分层']);
  await button('剖切').click();
  await page.getByLabel('剖切位置', { exact:true }).fill('135');
  await button('行政区划').click();
  assert.equal(await page.locator('.hub-space-modes, .hub-levels').count(), 0);
  await page.getByRole('radio', { name:'秦淮区色块', exact:true }).check();
  await button('查看空间中的交叠职责').click();
  await button('行政区划').click();
  assert.equal((await state()).governance.district, 'qinhuai');
  assert.equal(await page.locator('.gov-section h3').innerText(), '秦淮区');
  await button('空间').click();
  assert.equal((await state()).view, 'section');
  assert.equal((await state()).cut, 135);
  await button('分层').click();
  await button('主体分工').click();
  await button('空间').click();
  assert.equal((await state()).view, 'exploded');
  await button('P 停车').click();
  await button('整体').click();
  await page.getByRole('group', { name:'选择停车场' }).getByRole('button', { name:'P8 地面停车', exact:true }).click();
  await button('主体分工').click();
  await button('空间').click();
  assert.equal((await state()).parkingId, 'P8');
  assert.equal((await state()).transportFocus, 'network');

  await button('主体分工').click();
  await page.getByLabel('职责对象', { exact:true }).selectOption('parking');
  await page.getByLabel('资料来源', { exact:true }).selectOption('legacy_table');
  await page.locator('[data-actor-id="company_rail_investment"]').click();
  assert.equal(await page.locator('.gov-duty-source [data-duty-id]').count(), 1);
  assert.equal(await page.locator('.gov-other-duties').count(), 1);
  await page.waitForTimeout(1100);
  assert.deepEqual((await page.evaluate(() => window.__HUB_RENDER__.governance.visibleSpaceIds)).sort(), ['P1','P2','P3','P4']);
  await capture('desktop-matched-duties');
  await page.getByRole('button', { name:'筛选P2停车场职责', exact:true }).click();
  assert.equal((await state()).governance.space, 'P2');
  assert.equal((await state()).governance.actorId, 'company_rail_investment');
  await page.waitForTimeout(1100);
  assert.deepEqual(await page.evaluate(() => window.__HUB_RENDER__.governance.visibleSpaceIds), ['P2']);
  await button('行政区划').click();
  assert.equal(await page.getByRole('radio', { name:'秦淮区色块' }).isChecked(), true);
  await button('主体分工').click();
  assert.equal((await state()).governance.evidence, 'legacy_table');
  assert.equal((await state()).governance.space, 'P2');
  await button('空间').click();
  await button('主体分工').click();
  assert.equal(await page.getByLabel('资料来源', { exact:true }).inputValue(), 'legacy_table');

  await page.getByLabel('资料来源', { exact:true }).selectOption('case_text');
  assert.equal(await page.locator('.gov-actors [data-actor-id]').count(), 0, 'no inferred case-text P2 operator');
  await page.getByLabel('职责对象', { exact:true }).selectOption('all');
  await page.getByLabel('主体分组', { exact:true }).selectOption('platform');
  await page.locator('[data-actor-id="company_jiaokong_wanwu"]').click();
  assert.equal(await page.locator('.gov-duty-source [data-duty-id]').count(), 3);
  await page.waitForTimeout(1100);
  assert.deepEqual(await page.evaluate(() => window.__HUB_RENDER__.governance.visibleSpaceIds), [], 'platform contracts never fill all parking');
  await capture('desktop-platform-record');
  await page.getByLabel('查找主体或职责', { exact:true }).fill('不存在的部门');
  assert.equal(await page.locator('.gov-actors [data-actor-id]').count(), 0);
  await page.waitForTimeout(1100);
  assert.deepEqual(await page.evaluate(() => window.__HUB_RENDER__.governance.visibleSpaceIds), [], 'empty filter leaves no responsibility fills');

  await button('复位').click();
  await button('主体分工').click();
  await page.getByLabel('职责对象', { exact:true }).selectOption('rail-core');
  await page.locator('[data-actor-id="rail_nanjing_south_station"]').click();
  await page.getByRole('checkbox', { name:'内部空间', exact:true }).check();
  await capture('desktop-rail-core-interior');
  const layers = await page.evaluate(() => window.__HUB_RENDER__.model.visibleLayers);
  for (const layer of ['waiting','rail','arrival']) assert.ok(layers.includes(layer), `${layer} remains visible for railway responsibilities`);
  assert.equal(layers.includes('roof'), false);
  await button('行政区划').click();
  await page.waitForTimeout(1100);
  assert.ok((await page.evaluate(() => window.__HUB_RENDER__.model.visibleLayers)).includes('roof'), 'district view ignores actor cutaway');
  await button('复位').click();
  for (const [width, height] of [[1440,900],[1100,800],[1024,768],[768,1024],[390,844],[375,812]]) {
    await page.setViewportSize({ width, height });
    for (const [module, label] of [['space','空间'],['districts','行政区划'],['actors','主体分工']]) {
      await button(label).click();
      assert.equal(await page.locator('.hub-app').getAttribute('data-module'), module);
      await capture(`${width}-${module}`);
    }
  }
  await button('空间').click();
  await button('剖切').click();
  await button('剖切').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), '分层');
  await page.keyboard.press('Enter');
  assert.equal((await state()).view, 'exploded');
  await button('复位').click();
  assert.equal((await state()).governance.evidence, 'all');
  assert.equal((await state()).governance.category, 'all');
  assert.equal((await state()).governance.query, '');
  assert.equal(await page.getByRole('button', { name:/决策情景|平台边界/ }).count(), 0);
  await page.setViewportSize({ width:812, height:375 });
  await capture('812-landscape-space');
  assert.ok(await page.locator('.hub-levels').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight), 'short-window floors remain reachable');

  for (const mode of ['governance','districts','actors']) {
    await page.goto(`http://127.0.0.1:5188/app.html?view=finale&mode=${mode}`);
    await page.locator('.hub-app[data-ready=true]').waitFor({ timeout: 60000 });
    assert.equal(await page.locator('.hub-app').getAttribute('data-module'), mode === 'actors' ? 'actors' : 'districts');
    assert.equal(await page.evaluate(() => typeof window.__HUB_TEST__), 'undefined');
  }
  assert.deepEqual(errors, []);
  await writeFile(`${out}/results.json`, JSON.stringify({ modules: ['space','districts','actors'], scope:'space-and-responsibilities-only', errors, captures }, null, 2));
  console.log(`Navigation QA passed: ${captures.length} captures; space memory, source/object filters, 3D mapping, keyboard and deep links.`);
} finally { await browser.close(); }
