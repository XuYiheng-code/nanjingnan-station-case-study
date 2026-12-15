import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir, writeFile, readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {PNG} from 'pngjs';

const out = process.env.BOUNDARY_OUT ?? 'artifacts/boundary/browser';
const url = process.env.BOUNDARY_URL ?? 'http://127.0.0.1:5189/app.html?view=experience&scenario=boundary-02&qa=1';
await mkdir(out, {recursive: true});
const browser = await chromium.launch({channel: 'chromium'}), checks = [], errors = [];
const context = await browser.newContext({viewport: {width: 1280, height: 720}}), page = await context.newPage();
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => {if (m.type() === 'error') errors.push(m.text());});
page.on('requestfailed', r => errors.push(`${r.url()}: ${r.failure()?.errorText}`));
const view = () => page.evaluate(() => window.__BOUNDARY_TEST__.getView());
const advance = async seconds => {
  await page.evaluate(n => window.__BOUNDARY_TEST__.advance(n), seconds); await page.waitForTimeout(80);
  if ((await view()).ended) await page.locator('.experience-debrief-details').evaluate(el => {el.open = true;});
};
const click = async id => page.locator(`[data-action=${id}]`).first().click();
const restart = async (fixture = 'refusal', authority = 'busy') => {
  await page.evaluate(([f, a]) => {window.__BOUNDARY_TEST__.restart(f,a); window.__BOUNDARY_TEST__.setPaused(true);}, [fixture,authority]);
  await page.waitForTimeout(100);
};
async function sequence(authority = 'busy') {
  await restart('refusal', authority); await click('confirm'); await advance(82);
  await click('persuade'); await advance(8); await click('guide'); await advance(60); await click('request');
}
try {
  await page.goto(url); await page.locator('.boundary-app[data-ready=true]').waitFor({timeout: 60000});
  await restart();
  const initial = await view(); assert.equal(initial.knowledge, 'suspected');
  assert.equal(await page.locator('[data-action=request]').first().isDisabled(), true);
  await click('confirm'); await advance(65); assert.equal((await view()).knowledge, 'suspected');
  await advance(17); assert.equal((await view()).knowledge, 'occupied');
  await page.screenshot({path: `${out}/confirmed.png`});
  checks.push('real UI inspection respects travel, observation and delivery; suspected clues cannot trigger authority');

  await click('persuade'); await advance(8); await click('guide'); await advance(60);
  assert.equal((await view()).knowledge, 'awaiting_authority');
  await click('request'); await advance(84);
  assert.equal((await view()).request.status, 'accepted'); await click('follow_up');
  assert.equal((await view()).request.id, 'S02-REQ-001'); await advance(246);
  const end = await view(); assert.equal(end.ended, true); assert.equal(end.request.status, 'accepted');
  await page.getByRole('dialog').waitFor(); await page.screenshot({path: `${out}/debrief.png`});
  assert.ok(end.result.pending.length > 0);
  assert.equal(end.result.questions.length, 3);
  checks.push('real UI persuasion, service, request and same-request follow-up reach a debrief with unresolved authority constraint');

  await page.getByLabel('本组判断与依据', {exact:true}).fill('我们先核查，再维持服务；受理不等于执行。');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button',{name:'导出课堂复盘',exact:true}).click();
  const download = await downloadPromise;
  await download.saveAs(`${out}/课堂复盘.md`);
  const record = await readFile(`${out}/课堂复盘.md`,'utf8');
  assert.match(record,/我们先核查/); assert.match(record,/不是南京南站实测事件/); assert.match(record,/未完成事项/);
  checks.push('class reflection exports locally with synthetic-condition disclosure and retained pending items');

  const original = await page.evaluate(()=>window.__BOUNDARY_TEST__.getWorld());
  await page.getByRole('button',{name:'重放本轮',exact:true}).click();
  await page.evaluate(()=>window.__BOUNDARY_TEST__.setPaused(true)); await advance(480);
  assert.deepEqual(await page.evaluate(()=>window.__BOUNDARY_TEST__.getWorld()),original);
  checks.push('real replay control reproduces the complete original world and command log');
  await page.locator('[data-checkpoint="1"]').click();
  await page.evaluate(() => window.__BOUNDARY_TEST__.setPaused(true));
  assert.equal((await view()).time, 82); assert.equal((await view()).knowledge, 'occupied'); assert.equal((await view()).request.status, 'none');
  assert.equal((await view()).teams[1].status, 'idle');
  checks.push('retry restores incident knowledge, team resources and request before persuasion');

  await restart('false_alarm'); await click('confirm'); await advance(82);
  assert.equal((await view()).knowledge, 'false_alarm'); assert.equal((await view()).actions.find(a=>a.id==='request').enabled, false);
  await page.screenshot({path: `${out}/false-alarm.png`});
  checks.push('false alarm corrects machine judgment without forced treatment');

  await restart('cooperative'); await click('confirm'); await advance(82); await click('persuade'); await advance(72);
  assert.equal((await view()).knowledge, 'voluntary_clear'); await click('recheck'); await advance(54);
  assert.equal((await view()).knowledge, 'verified_clear'); assert.equal((await view()).request.status, 'none');
  checks.push('voluntary cooperation and separate recheck do not imply enforcement');

  await sequence('available'); await advance(158);
  assert.equal((await view()).knowledge, 'reported_clear');
  await click('recheck'); await advance(54); assert.equal((await view()).knowledge, 'verified_clear');
  await page.screenshot({path: `${out}/verified.png`});
  checks.push('external actor acceptance, scheduling, arrival, receipt and local recheck are distinct in the UI');

  await page.getByRole('combobox', {name: '选择教学情景'}).selectOption('parking-01');
  await page.getByRole('button', {name: '返回任务准备', exact: true}).click();
  await page.getByRole('button', {name: '开始本轮', exact: true}).click();
  await page.locator('.experience-app[data-ready=true]').waitFor({timeout: 60000});
  assert.equal(await page.evaluate(() => Boolean(window.__BOUNDARY_TEST__)), false);
  await page.getByRole('combobox', {name: '选择教学情景'}).selectOption('boundary-02');
  await page.getByRole('button', {name: '返回任务准备', exact: true}).click();
  await page.getByRole('button', {name: '开始本轮', exact: true}).click();
  await page.locator('.boundary-app[data-ready=true]').waitFor({timeout: 60000});
  checks.push('scenario selection navigates both completed games, with no placeholder routes');

  for (const [width,height] of [[320,568],[390,844],[844,390],[1024,768],[1280,720],[1920,1080]]) {
    await page.setViewportSize({width,height}); await page.waitForTimeout(250);
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      clipped: [...document.querySelectorAll('.boundary-header button,.experience-action,.boundary-locations button,.boundary-brand,.boundary-scenario,.experience-scenario-picker')]
        .filter(el=>el.getBoundingClientRect().width && getComputedStyle(el).visibility !== 'hidden')
        .filter(el=>el.scrollWidth > el.clientWidth + 2).map(el=>el.textContent),
      duplicateIds: [...document.querySelectorAll('[id]')].map(e=>e.id).filter((v,i,all)=>all.indexOf(v)!==i),
      touch: [...document.querySelectorAll('.experience-action,.experience-icon,.experience-scenario-picker select')].filter(el=>el.getBoundingClientRect().width).map(el=>el.getBoundingClientRect().height),
    }));
    assert.equal(layout.overflow,false,`${width} overflow`); assert.deepEqual(layout.clipped,[],`${width} clipped`); assert.deepEqual(layout.duplicateIds,[]);
    assert.ok(layout.touch.every(h=>h>=44),`${width} touch sizes: ${layout.touch}`);
    await page.screenshot({path:`${out}/${width}x${height}.png`});
  }
  checks.push('six viewport sizes have no horizontal overflow, clipped main controls, duplicate IDs or undersized actions');

  await page.setViewportSize({width:1280,height:720}); await restart();
  await page.getByRole('button',{name:'继续运行',exact:true}).first().click();
  await page.getByRole('button',{name:'案例依据',exact:true}).click();
  const dialogTime=(await view()).time; await page.waitForTimeout(800); assert.equal((await view()).time,dialogTime);
  await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(await page.getByRole('button',{name:'案例依据',exact:true}).evaluate(el=>document.activeElement===el),true);
  await page.getByRole('button',{name:'体验设置',exact:true}).click();
  await page.getByRole('combobox',{name:'现场预设'}).selectOption('false_alarm');
  await page.getByRole('combobox',{name:'有权主体资源'}).selectOption('available');
  await page.getByRole('button',{name:'应用并复位',exact:true}).click();
  assert.equal((await view()).fixture,'false_alarm'); assert.equal((await view()).authorityFixture,'available');
  checks.push('sources pause time, Escape restores focus, and real settings apply declared external conditions');

  const injected=await page.evaluate(()=>{
    const extension=document.querySelector('canvas')?.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    if (!extension) return false; extension.loseContext(); return true;
  });
  assert.equal(injected,true,'GPU context-loss extension available for recovery test');
  await page.locator('.boundary-app[data-ready=false]').waitFor();
  const lostTime=(await view()).time; await page.waitForTimeout(700); assert.equal((await view()).time,lostTime);
  await page.getByRole('button',{name:'重试加载',exact:true}).click();
  await page.locator('.boundary-app[data-ready=true]').waitFor({timeout:60000});
  await page.waitForTimeout(900);
  assert.ok((await view()).time>=lostTime);
  checks.push('real GPU context loss pauses the world and remounts the scene without resetting the incident');

  await restart();
  const beforeNavigation=await page.evaluate(()=>window.__BOUNDARY_TEST__.getWorld());
  const cycles=[];
  for (let cycle=0;cycle<2;cycle++) for (const focus of ['hub','incident','approach']) {
    await page.locator(`nav [data-focus=${focus}]`).click();await page.waitForTimeout(900);
    const r=await page.evaluate(()=>window.__BOUNDARY_RENDER__);
    if(focus==='approach') {
      assert.equal(await page.getByRole('button',{name:/教学事件点/}).count(),0);
      assert.equal(await page.getByRole('button',{name:/出站接驳等待报告/}).count(),1);
    }
    assert.ok(r.supports.every(s=>s.y!==null)); assert.equal(r.layers.verticalDisplacement,0);
    const png=PNG.sync.read(await page.locator('canvas').screenshot());
    const colors=new Set();for(let i=0;i<png.data.length;i+=Math.max(4,Math.floor(png.data.length/4096/4)*4)) colors.add(`${png.data[i]>>4},${png.data[i+1]>>4},${png.data[i+2]>>4}`);
    assert.ok(colors.size>10,`${focus} canvas not blank after restoration`);
    const sample={cycle,focus,geometries:r.geometries,textures:r.textures,colors:colors.size};
    if(cycle===1) {const prior=cycles.find(s=>s.focus===focus);assert.ok(sample.geometries<=prior.geometries+2);assert.ok(sample.textures<=prior.textures+2);}
    cycles.push(sample);
  }
  assert.deepEqual(await page.evaluate(()=>window.__BOUNDARY_TEST__.getWorld()),beforeNavigation);
  checks.push('two whole/local/approach cycles restore nonblank original geometry without changing world knowledge or growing GPU caches');

  const normal = new URL(url); normal.searchParams.delete('qa'); await page.goto(normal.href);
  await page.getByRole('button', {name: '开始本轮', exact: true}).click();
  await page.locator('.boundary-app[data-ready=true]').waitFor({timeout:60000});
  assert.equal(await page.evaluate(()=>Boolean(window.__BOUNDARY_TEST__||window.__BOUNDARY_RENDER__||window.__THREE_GAME_TEST_HOOKS__)),false);
  checks.push('normal production route hides all test and diagnostic hooks');

  const offline = pathToFileURL(path.resolve('../finals-html/南京南站-协同现场.html'));
  offline.searchParams.set('qa','1'); offline.searchParams.set('scenario','boundary-02');
  const requested=[]; page.on('request',r=>{if (/^https?:/.test(r.url())) requested.push(r.url());});
  await page.goto(offline.href); await page.locator('.boundary-app[data-ready=true]').waitFor({timeout:60000});
  await page.evaluate(()=>{window.__BOUNDARY_TEST__.setPaused(true);window.__BOUNDARY_TEST__.act('confirm');window.__BOUNDARY_TEST__.advance(480);});
  assert.equal((await view()).ended,true); assert.deepEqual(requested,[]);
  checks.push('offline HTML loads S02 assets and completes a run without HTTP requests');
  assert.deepEqual(errors,[]);
  await writeFile(`${out}/results.json`,JSON.stringify({url,checks,cycles,errors},null,2));
  console.log(`S02 browser playtest passed: ${checks.length} groups`);
} finally {await context.close();await browser.close();}
