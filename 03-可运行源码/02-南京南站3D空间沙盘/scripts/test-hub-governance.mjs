import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const out = 'artifacts/hub-governance';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [], captures = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
async function capture(name) {
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}/${name}.png` });
  const png = PNG.sync.read(await page.locator('canvas').screenshot()), colors = new Set();
  let min = 255, max = 0;
  for (let i = 0; i < png.data.length; i += 32) {
    const [r, g, b] = png.data.subarray(i, i + 3);
    colors.add(`${r >> 4},${g >> 4},${b >> 4}`);
    const l = (r + g + b) / 3; min = Math.min(min, l); max = Math.max(max, l);
  }
  assert.ok(colors.size > 35 && max - min > 70, `${name}: nonblank detailed canvas`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  captures.push({ name, colors: colors.size, contrast: max - min, render: await page.evaluate(() => window.__HUB_RENDER__) });
}
try {
  await page.goto(process.env.HUB_URL || 'http://127.0.0.1:5188/app.html?view=finale&mode=governance&qa=1');
  await page.locator('.hub-app[data-ready=true]').waitFor({ timeout: 60000 });
  await page.waitForTimeout(2000);
  assert.equal(await page.getByRole('navigation', { name: '枢纽展示模块' }).getByRole('button', { name: '交通', exact: true }).count(), 0);
  await page.getByRole('button', { name: '行政区划', exact: true }).click();
  const evidence = await page.evaluate(async () => {
    const { GOVERNANCE_ACTORS: actors } = await import('/src/finale/governanceActors.ts');
    const { GOVERNANCE_SPACES: spaces, visibleSpaces } = await import('/src/finale/governanceData.ts');
    const { initialGovernance } = await import('/src/finale/governanceTypes.ts');
    const iron = actors.find(a => a.duties.some(d => d.tableRow === 2));
    return { actors, spaces: spaces.map(s => s.id), ironParking: visibleSpaces({ ...initialGovernance(), lens: 'actors', actorId: iron.id, space: 'parking' }).map(s => s.id),
      partialPolice: actors.filter(a => a.duties.some(d => [23,24].includes(d.tableRow))).map(a => ({ id: a.id, fills: visibleSpaces({ ...initialGovernance(), lens: 'actors', actorId: a.id }).map(s => s.id) })) };
  });
  const duties = evidence.actors.flatMap(a => a.duties);
  assert.deepEqual(duties.filter(d => d.tableRow).map(d => d.tableRow).sort((a,b) => a-b), Array.from({ length: 28 }, (_,i) => i+1));
  assert.equal(new Set(evidence.actors.map(a => a.id)).size, evidence.actors.length);
  assert.equal(new Set(duties.map(d => d.id)).size, duties.length);
  for (const a of evidence.actors) {
    assert.equal(a.currentStatus, 'unknown');
    for (const d of a.duties) { assert.ok(d.source && d.boundary && d.spaces.every(s => evidence.spaces.includes(s))); }
  }
  assert.deepEqual(evidence.ironParking.sort(), ['P1','P2','P3','P4']);
  assert.ok(evidence.partialPolice.every(p => p.fills.length === 0), 'unlocated police responsibilities never paint whole halls or both plazas');
  await capture('desktop-districts');
  assert.equal(await page.getByRole('button', { name: '平台边界', exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: /决策情景/ }).count(), 0);
  const beforeDistrict = PNG.sync.read(await page.locator('canvas').screenshot());
  await page.getByRole('radio', { name: '秦淮区色块', exact: true }).check();
  assert.equal((await page.evaluate(() => window.__HUB_TEST__.getState())).governance.district, 'qinhuai');
  await capture('desktop-qinhuai-context');
  const afterDistrict = PNG.sync.read(await page.locator('canvas').screenshot());
  let changedPixels = 0;
  for (let i = 0; i < beforeDistrict.data.length; i += 4) if (Math.abs(beforeDistrict.data[i] - afterDistrict.data[i]) + Math.abs(beforeDistrict.data[i+1] - afterDistrict.data[i+1]) + Math.abs(beforeDistrict.data[i+2] - afterDistrict.data[i+2]) > 25) changedPixels++;
  assert.ok(changedPixels > 1000, 'district selection changes rendered color coverage');
  assert.deepEqual(await page.evaluate(() => window.__HUB_RENDER__.governance.visibleDistrictIds), ['qinhuai']);
  await page.getByRole('button', { name: '显示全部区位色块', exact: true }).click();
  await capture('desktop-all-district-overlays');
  assert.equal((await page.evaluate(() => window.__HUB_RENDER__.governance.visibleDistrictIds)).length, 3);
  for (const district of ['雨花台区','江宁区','秦淮区']) await page.getByRole('checkbox', { name: `${district}色块`, exact: true }).uncheck();
  await page.waitForTimeout(1100);
  assert.deepEqual(await page.evaluate(() => window.__HUB_RENDER__.governance.visibleDistrictIds), []);
  assert.equal(await page.evaluate(() => window.__HUB_RENDER__.governance.districtBoundaryGeometry), null);
  await page.getByRole('button', { name: '单区', exact: true }).click();
  await page.getByRole('radio', { name: '江宁区色块', exact: true }).check();
  await page.getByLabel('色块浓度', { exact: true }).fill('0.6');
  assert.equal((await page.evaluate(() => window.__HUB_TEST__.getState())).governance.opacity, .6);
  await capture('desktop-jiangning-overlay');
  await page.getByRole('button', { name: '主体分工', exact: true }).click();
  await capture('desktop-actors');
  await page.getByLabel('职责对象', { exact: true }).selectOption('dropoff');
  const railPolice = evidence.actors.find(a => a.duties.some(d => d.tableRow === 6));
  await page.locator(`[data-actor-id="${railPolice.id}"]`).click();
  await capture('desktop-dropoff-duties');
  assert.ok(await page.locator('.gov-actor-detail').innerText().then(t => t.includes('移交')));
  await page.getByLabel('职责对象', { exact: true }).selectOption('parking');
  await page.locator(`[data-actor-id="${evidence.actors.find(a => a.duties.some(d => d.tableRow === 2)).id}"]`).click();
  await capture('desktop-parking-maintenance');
  assert.deepEqual((await page.evaluate(() => window.__HUB_RENDER__.governance.visibleSpaceIds)).sort(), ['P1','P2','P3','P4']);
  await page.getByLabel('职责对象', { exact: true }).selectOption('metro');
  await capture('desktop-metro-duties');
  await page.locator('[data-actor-id="police_metro_south_legacy"]').click();
  await capture('desktop-metro-police-local');
  assert.deepEqual(await page.evaluate(() => window.__HUB_RENDER__.governance.visibleSpaceIds), []);
  assert.deepEqual(await page.evaluate(() => window.__HUB_RENDER__.governance.associationSpaceIds), ['metro-thresholds']);
  await page.getByLabel('职责对象', { exact: true }).selectOption('all');
  await page.getByLabel('查找主体或职责', { exact: true }).fill('不存在的部门');
  assert.equal(await page.locator('.gov-actors button').count(), 0);
  await page.getByRole('button', { name: '清空主体检索', exact: true }).click();
  await page.getByRole('button', { name: '主体分工', exact: true }).click();
  await page.getByRole('checkbox', { name: '内部空间' }).uncheck();
  const cameraBefore = await page.evaluate(() => window.__HUB_RENDER__.camera);
  await page.mouse.move(510, 500); await page.mouse.down(); await page.mouse.move(625, 530, { steps: 15 }); await page.mouse.up();
  await page.waitForTimeout(1200);
  assert.notDeepEqual(await page.evaluate(() => window.__HUB_RENDER__.camera), cameraBefore, '3D remains interactive');
  for (const [width, height] of [[390,844],[768,1024]]) {
    await page.setViewportSize({ width, height });
    await page.getByRole('button', { name: '行政区划', exact: true }).click();
    await capture(`${width}-districts`);
    await page.getByRole('button', { name: '主体分工', exact: true }).click();
    await page.getByLabel('职责对象', { exact: true }).selectOption('arrival');
    await capture(`${width}-arrival`);
    await page.getByLabel('职责对象', { exact: true }).selectOption('metro');
    await page.locator('[data-actor-id="police_metro_south_legacy"]').click();
    await capture(`${width}-metro-police`);
    const bounds = await page.evaluate(() => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      const p = box('.hub-governance'), h = box('.hub-header');
      return { belowHeader: p.top > h.bottom, withinScreen: p.right <= innerWidth && p.bottom <= innerHeight };
    });
    assert.ok(bounds.belowHeader && bounds.withinScreen);
    assert.equal(await page.getByRole('navigation', { name: '枢纽楼层' }).count(), 0);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '收起治理面板', exact: true }).click();
  await capture('mobile-collapsed');
  await page.getByRole('button', { name: '空间', exact: true }).click();
  await page.getByRole('button', { name: 'P 停车', exact: true }).click();
  assert.equal((await page.evaluate(() => window.__HUB_TEST__.getState())).view, 'parking');
  await page.getByRole('button', { name: '复位', exact: true }).click();
  assert.equal((await page.evaluate(() => window.__HUB_TEST__.getState())).governance.lens, 'districts');
  assert.deepEqual(errors, []);
  await writeFile(`${out}/results.json`, JSON.stringify({ scope: 'districts-and-responsibilities-only', actorCount: evidence.actors.length, tableRows: 28, districtPixelChanges: changedPixels, errors, captures }, null, 2));
  console.log(`Governance QA passed: ${evidence.actors.length} actors, 28 appendix rows, ${captures.length} captures.`);
} finally { await browser.close(); }
