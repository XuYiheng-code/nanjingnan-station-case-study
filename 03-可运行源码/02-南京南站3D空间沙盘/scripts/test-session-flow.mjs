import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {PNG} from 'pngjs';

const out = process.env.SESSION_OUT ?? 'artifacts/session/flow-1';
const base = 'http://127.0.0.1:5189/app.html?view=experience';
await mkdir(out, {recursive: true});
const browser = await chromium.launch({channel: 'chromium'});
const context = await browser.newContext({viewport: {width: 1280, height: 720}});
const page = await context.newPage(), checks = [], errors = [], layouts = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {if (message.type() === 'error') errors.push(message.text());});
page.on('requestfailed', request => errors.push(`${request.url()}: ${request.failure()?.errorText}`));
const button = name => page.getByRole('button', {name, exact: true});
const previewReady = () => page.locator('.session-preview[data-preview-ready=true]').waitFor({timeout: 60000});
const ready = selector => page.locator(`${selector}[data-ready=true]`).waitFor({timeout: 60000});
const boundary = () => page.evaluate(() => window.__BOUNDARY_TEST__.getWorld());
const freezeBoundary = () => page.evaluate(() => window.__BOUNDARY_TEST__.setPaused(true));
async function startRound() {
  assert.equal(await page.evaluate(() => Boolean(window.__EXPERIENCE_TEST__ || window.__BOUNDARY_TEST__)), false);
  await page.locator('.session-lobby-launch').getByRole('button', {name:'开始模拟', exact:true}).click();
}
async function finishFalseAlarm() {
  await page.locator('[data-action=confirm]').first().click();
  await page.evaluate(() => window.__BOUNDARY_TEST__.advance(82));
  assert.equal((await boundary()).knowledge, 'false_alarm');
  await page.evaluate(() => window.__BOUNDARY_TEST__.advance(480));
  await page.getByRole('dialog', {name: '本轮复盘'}).waitFor();
  await page.locator('.experience-debrief-details summary').click();
}
async function capture(name) {
  await page.waitForTimeout(800);
  await page.screenshot({path: `${out}/${name}.png`});
  const png = PNG.sync.read(await page.locator('canvas').first().screenshot()), colors = new Set();
  for (let i = 0; i < png.data.length; i += 128) colors.add(`${png.data[i] >> 4},${png.data[i + 1] >> 4},${png.data[i + 2] >> 4}`);
  assert.ok(colors.size > 20, `${name}: nonblank source model`);
}
try {
  await page.goto(base); await previewReady();
  assert.equal(await page.locator('.session-lobby').getAttribute('data-step'), 'selection');
  assert.equal(await page.getByRole('button', {name: /^S0[12] · /}).count(), 2);
  assert.equal(await page.evaluate(() => Boolean(window.__EXPERIENCE_TEST__ || window.__BOUNDARY_TEST__ || window.__THREE_GAME_TEST_HOOKS__)), false);
  await capture('normal-selection');
  await button('S02 · 出站通道占用核查与处置').click();
  await previewReady();
  await page.locator('.session-lobby-task-steps > summary').filter({hasText:'本轮工作步骤'}).click();
  assert.match(await page.getByRole('tabpanel', {name: '任务', exact: true}).innerText(), /眼前的问题[\s\S]*本轮目标[\s\S]*工作怎么推进/);
  await page.getByRole('tab', {name: '任务', exact: true}).focus(); await page.keyboard.press('ArrowRight');
  assert.equal(await page.getByRole('tab', {name: '参与者', exact: true}).getAttribute('aria-selected'), 'true');
  assert.match(await page.getByRole('tabpanel', {name: '参与者', exact: true}).innerText(), /罚款|处罚|扣押/);
  await page.keyboard.press('End');
  assert.match(await page.getByRole('tabpanel', {name: '依据', exact: true}).innerText(), /E05[\s\S]*事件门位未知/);
  const seed = page.getByRole('textbox', {name: '随机种子', exact: true});
  await page.locator('.session-lobby-settings summary').click();
  await seed.fill('0'); assert.equal(await button('开始模拟').first().isDisabled(), true);
  assert.equal(await seed.getAttribute('aria-invalid'), 'true');
  await seed.fill('731'); assert.equal(await button('开始模拟').first().isDisabled(), false);
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => Boolean(window.__EXPERIENCE_TEST__ || window.__BOUNDARY_TEST__)), false);
  checks.push('normal entry selects two real scenarios; preparation has task, actors, evidence, keyboard tabs, validated seeds and no live clock');

  const configured = new URL(page.url()); configured.searchParams.set('qa', '1');
  await page.goto(configured.href); await previewReady();
  await page.locator('.session-lobby-settings summary').click();
  await page.getByLabel('推演速度', {exact: true}).selectOption('4');
  await page.getByLabel('减少动态效果', {exact: true}).check();
  await page.locator('.session-lobby-conditions summary').click();
  await page.getByLabel('事件条件', {exact: true}).selectOption('false_alarm');
  await page.getByLabel('有权主体响应条件', {exact: true}).selectOption('available');
  await capture('configured-briefing');
  await startRound(); await ready('.boundary-app'); await freezeBoundary();
  let current = await boundary();
  assert.equal(current.seed, 731); assert.equal(current.fixture, 'false_alarm'); assert.equal(current.authorityFixture, 'available');
  assert.equal(current.knowledge, 'suspected');
  assert.equal(await page.locator('.boundary-app').getAttribute('data-reduced-motion'), 'true');
  assert.equal(new URL(page.url()).searchParams.get('speed'), '4');
  checks.push('prepared seed, speed, motion and external conditions actually initialize S02 without revealing the machine conclusion');

  await button('继续运行').click();
  await button('情景菜单').click(); await page.getByRole('dialog', {name: '返回准备？'}).waitFor();
  const stoppedAt = (await boundary()).time; await page.waitForTimeout(700);
  assert.equal((await boundary()).time, stoppedAt);
  await button('保留本轮').click();
  assert.equal(await page.getByRole('dialog').count(), 0);
  await page.waitForTimeout(900); assert.ok((await boundary()).time > stoppedAt);
  await button('情景菜单').click(); await button('返回情景菜单').click(); await previewReady();
  assert.match(await page.locator('.session-lobby-record-count').innerText(), /0 轮/);
  assert.equal(await page.evaluate(() => Boolean(window.__BOUNDARY_TEST__)), false);
  checks.push('incomplete leave pauses, cancel resumes the same run, confirm unmounts it and never fabricates a completed archive');

  await button('S02 · 出站通道占用核查与处置').click(); await startRound(); await ready('.boundary-app');
  await button('复位本轮').click(); await freezeBoundary(); await finishFalseAlarm();
  const first = await boundary();
  await page.getByLabel('本组判断与依据', {exact: true}).fill('第一轮：机器标记必须经人工核查。');
  await button('关闭').click(); await button('查看本轮复盘').click();
  assert.equal(await page.getByLabel('本组判断与依据', {exact: true}).inputValue(), '第一轮：机器标记必须经人工核查。');
  await page.locator('.experience-debrief-details summary').click();
  await button('重放本轮').click(); await freezeBoundary();
  await page.evaluate(() => window.__BOUNDARY_TEST__.advance(480));
  await page.getByRole('dialog', {name: '本轮复盘'}).waitFor();
  assert.deepEqual(await boundary(), first);
  assert.equal(await page.getByLabel('本组判断与依据', {exact: true}).inputValue(), '第一轮：机器标记必须经人工核查。');
  await page.locator('.experience-debrief-details summary').click();
  await button('再试一次').click(); await freezeBoundary(); await finishFalseAlarm();
  assert.deepEqual(await boundary(), first, 'fresh run uses exactly identical conditions');
  assert.equal(await page.getByLabel('本组判断与依据', {exact: true}).inputValue(), '', 'fresh run cannot inherit the previous note');
  await page.getByLabel('本组判断与依据', {exact: true}).fill('第二轮：确认误报后不升级请求。');
  await page.getByRole('dialog').getByRole('button', {name: '情景菜单', exact: true}).click(); await previewReady();
  await page.locator('.session-lobby-records summary').click();
  assert.match(await page.locator('.session-lobby-record-count').innerText(), /2 轮/);
  assert.equal(await page.locator('.session-lobby-record').count(), 2);
  assert.match(await page.locator('.session-lobby-record').nth(0).innerText(), /第一轮：机器标记/);
  assert.match(await page.locator('.session-lobby-record').nth(1).innerText(), /第二轮：确认误报/);
  const downloaded = page.waitForEvent('download'); await page.locator('.session-lobby-export').first().click();
  await (await downloaded).saveAs(`${out}/archived-reflection.md`);
  const reflection = await readFile(`${out}/archived-reflection.md`, 'utf8');
  assert.match(reflection, /第一轮：机器标记/); assert.match(reflection, /不是南京南站实测事件/);
  assert.ok(!reflection.includes('第二轮：确认误报'));
  checks.push('closing and exact replay retain one note; identical fresh runs retain two separate notes and export from the menu');

  await button('S02 · 出站通道占用核查与处置').click(); await startRound(); await ready('.boundary-app');
  await button('体验设置').click();
  await page.getByLabel('现场预设', {exact: true}).selectOption('cooperative');
  await page.getByLabel('有权主体资源', {exact: true}).selectOption('busy');
  await button('应用并复位').click(); await freezeBoundary();
  await button('体验设置').click(); await page.getByLabel('现场模拟速度', {exact: true}).selectOption('2');
  await button('关闭').click();
  await button('情景菜单').click(); await button('返回情景菜单').click();
  await button('S02 · 出站通道占用核查与处置').click(); await page.locator('.session-lobby-conditions summary').click();
  await page.locator('.session-lobby-settings summary').click();
  assert.equal(await page.getByLabel('事件条件', {exact: true}).inputValue(), 'cooperative');
  assert.equal(await page.getByLabel('有权主体响应条件', {exact: true}).inputValue(), 'busy');
  assert.equal(await page.getByLabel('推演速度', {exact: true}).inputValue(), '2');
  checks.push('persistent in-game settings survive returning to preparation, separately from automatic replay speed');

  await button('返回选择情景').click(); await button('S01 · 车库拥堵疏导与道路协同').click();
  await page.locator('.session-lobby-conditions summary').click();
  await page.getByLabel('外部道路条件', {exact: true}).selectOption('cooperative');
  await page.locator('.session-lobby-settings summary').click();
  await page.getByLabel('随机种子', {exact: true}).fill('919');
  await page.getByLabel('推演速度', {exact: true}).selectOption('6');
  await startRound(); await ready('.experience-app');
  await page.evaluate(() => window.__EXPERIENCE_TEST__.setPaused(true));
  current = await page.evaluate(() => window.__EXPERIENCE_TEST__.getWorld());
  assert.equal(current.seed, 919); assert.equal(current.fixture, 'cooperative');
  await page.locator('[data-action=guide]').first().click();
  await page.evaluate(() => window.__EXPERIENCE_TEST__.advance(720));
  await page.getByRole('dialog', {name: '本轮复盘'}).waitFor();
  await page.getByLabel('本组判断与依据', {exact: true}).fill('车库内引导不能直接改变道路容量。');
  await button('准备 S02 · 出站通道占用核查与处置').click(); await previewReady();
  assert.equal(await page.locator('.session-lobby').getAttribute('data-step'), 'briefing');
  assert.match(await page.locator('.session-lobby-record-count').innerText(), /3 轮/);
  checks.push('S01 preparation reaches its real engine, completes a run, and returns directly to the next scenario briefing with records retained');

  for (const [width, height] of [[320,568],[390,844],[844,390],[1024,768],[1280,720],[1920,1080]]) {
    await page.setViewportSize({width, height});
    for (const step of ['selection', 'briefing']) {
      if (step === 'selection') await button('返回选择情景').click(); else await button('S02 · 出站通道占用核查与处置').click();
      await previewReady();
      const layout = await page.evaluate(() => {
        const controls = [...document.querySelectorAll('.session-lobby button,.session-lobby select,.session-lobby input')].filter(el => el.checkVisibility());
        return {
          overflow: document.documentElement.scrollWidth > innerWidth,
          clipped: controls.filter(el => !el.classList.contains('session-lobby-back') && el.scrollWidth > el.clientWidth + 2).map(el => el.getAttribute('aria-label') || el.textContent),
          small: controls.filter(el => el.type !== 'checkbox' && el.getBoundingClientRect().height < 44).map(el => el.textContent),
          footer: document.querySelector('.session-lobby-footer')?.getBoundingClientRect().bottom ?? 0,
          invalid: [...document.querySelectorAll('[id]')].map(el => el.id).filter((id, index, all) => all.indexOf(id) !== index),
        };
      });
      assert.equal(layout.overflow, false, `${width} ${step}: overflow`); assert.deepEqual(layout.clipped, []);
      assert.deepEqual(layout.small, []); assert.deepEqual(layout.invalid, []); assert.ok(layout.footer <= height + 1);
      await capture(`${width}x${height}-${step}`); layouts.push({width, height, step, ...layout});
    }
  }
  checks.push('menu and briefing pass six screen sizes, visible text fit, duplicate IDs, 44px actions, nonblank canvas and accessible fixed footer');

  await page.setViewportSize({width: 1280, height: 720});
  const offline = pathToFileURL(path.resolve('../finals-html/南京南站-协同现场.html'));
  offline.searchParams.set('qa', '1'); offline.searchParams.set('screen', 'selection');
  const requests = []; page.on('request', request => {if (/^https?:/.test(request.url())) requests.push(request.url());});
  await page.goto(offline.href); await previewReady();
  await button('S02 · 出站通道占用核查与处置').click();
  await startRound(); await ready('.boundary-app'); await freezeBoundary();
  await page.locator('[data-action=confirm]').first().click(); await page.evaluate(() => window.__BOUNDARY_TEST__.advance(480));
  await page.getByRole('dialog', {name: '本轮复盘'}).waitFor();
  await page.getByRole('dialog').getByRole('button', {name: '情景菜单', exact: true}).click(); await previewReady();
  assert.match(await page.locator('.session-lobby-record-count').innerText(), /1 轮/); assert.deepEqual(requests, []);
  checks.push('standalone HTML completes selection, briefing, real play, debrief and return with zero HTTP requests');
  assert.deepEqual(errors, []);
  await writeFile(`${out}/results.json`, JSON.stringify({checks, layouts, errors, requests}, null, 2));
  console.log(`Session flow passed: ${checks.length} groups`);
} finally {await context.close(); await browser.close();}
