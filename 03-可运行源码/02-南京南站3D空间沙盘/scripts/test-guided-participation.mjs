import {chromium} from '@playwright/test';
import {PNG} from 'pngjs';
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';

const out = process.env.PARTICIPATION_OUT ?? 'artifacts/participation/browser';
const base = 'http://127.0.0.1:5189/app.html?view=experience';
await mkdir(out, {recursive: true});
const browser = await chromium.launch({channel: 'chromium'});
const context = await browser.newContext({viewport: {width: 1280, height: 720}});
const page = await context.newPage(), errors = [], checks = [], captures = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {if (message.type() === 'error') errors.push(message.text());});
page.on('requestfailed', request => errors.push(`${request.url()}: ${request.failure()?.errorText}`));
const button = name => page.getByRole('button', {name, exact: true});
const guide = () => page.getByRole('region', {name: '当前工作说明'});
const click = id => page.locator(`[data-action="${id}"]`).first().click();
const view = scenario => page.evaluate(s => s === 'S01' ? window.__EXPERIENCE_TEST__.getView() : window.__BOUNDARY_TEST__.getView(), scenario);
const advance = async (scenario, seconds) => {
  await page.evaluate(([s, n]) => s === 'S01' ? window.__EXPERIENCE_TEST__.advance(n) : window.__BOUNDARY_TEST__.advance(n), [scenario, seconds]);
  await page.waitForTimeout(80);
};
async function freeze(scenario) {await page.evaluate(s => s === 'S01' ? window.__EXPERIENCE_TEST__.setPaused(true) : window.__BOUNDARY_TEST__.setPaused(true), scenario);}
async function capture(name) {
  await page.waitForTimeout(650);
  await page.screenshot({path: `${out}/${name}.png`});
  const png = PNG.sync.read(await page.locator('canvas').first().screenshot()), colors = new Set();
  for (let i = 0; i < png.data.length; i += 128) colors.add(`${png.data[i] >> 4},${png.data[i + 1] >> 4},${png.data[i + 2] >> 4}`);
  assert.ok(colors.size > 20, `${name}: nonblank model`);
  const layout = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > innerWidth,
    clipped: [...document.querySelectorAll('.step-guide,.step-guide h2,.stakeholder-panel button,.experience-action,.boundary-action')]
      .filter(el => el.checkVisibility()).filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.textContent),
    ids: [...document.querySelectorAll('[id]')].map(el => el.id).filter((id, i, all) => all.indexOf(id) !== i),
    gpu: window.__THREE_GAME_DIAGNOSTICS__?.renderer,
  }));
  assert.equal(layout.overflow, false); assert.deepEqual(layout.clipped, []); assert.deepEqual(layout.ids, []);
  captures.push({name, colors: colors.size, ...layout});
}
async function actors(scenario) {
  const before = await view(scenario);
  await button('参与者与诉求').click();
  const dialog = page.getByRole('dialog', {name: '参与者与诉求'});
  await dialog.waitFor();
  assert.equal(await dialog.locator('.stakeholder-panel-choices > button').count(), 5);
  for (const id of ['platform', 'teams', 'passengers', scenario === 'S01' ? 'drivers' : 'party', 'authority']) {
    await dialog.locator(`[data-stakeholder-id=${id}]`).click();
    assert.match(await dialog.locator('.stakeholder-panel-facts').innerText(), /关注[\s\S]*分工[\s\S]*协作/);
    assert.ok((await dialog.locator('.stakeholder-panel-facts dd').allTextContents()).every(text => text.length > 5));
  }
  await dialog.locator('.stakeholder-panel-background summary').click();
  assert.equal(await dialog.locator('.stakeholder-panel-background-choices button').count(), 3);
  await dialog.locator('[data-stakeholder-id=jiangning]').click();
  await dialog.locator('.stakeholder-panel-evidence summary').click();
  assert.match(await dialog.locator('.stakeholder-panel-evidence').innerText(), /秦淮.*历史/);
  await dialog.locator('[data-stakeholder-id=assets]').click();
  await dialog.locator('.stakeholder-panel-evidence summary').click();
  assert.match(await dialog.locator('.stakeholder-panel-evidence').innerText(), /不新增P2合同/);
  await page.waitForTimeout(700); assert.equal((await view(scenario)).time, before.time);
  await capture(`${scenario}-participants`);
  await button('关闭').click();
  assert.deepEqual(await view(scenario), before, 'reading participant interests never dispatches or changes the world');
}
try {
  await page.goto(base); await page.locator('.session-preview[data-preview-ready=true]').waitFor({timeout: 60000});
  await button('S01 · 车库拥堵疏导与道路协同').click();
  const task = page.getByRole('tabpanel', {name: '任务', exact: true});
  assert.equal(await task.locator('.mission-steps li').count(), 5);
  assert.equal(await page.locator('.session-lobby-settings').getAttribute('open'), null);
  assert.equal(await page.evaluate(() => Boolean(window.__EXPERIENCE_TEST__ || window.__BOUNDARY_TEST__)), false);
  await page.getByRole('tab', {name: '参与者', exact: true}).click();
  assert.equal(await page.getByRole('tabpanel', {name: '参与者'}).locator('.stakeholder-panel-choices > button').count(), 5);
  checks.push('normal preparation introduces actual work steps and five participants, settings folded and game clock not started');

  await page.goto(`${base}&scenario=parking-01&qa=1&road=cooperative`);
  await page.locator('.experience-app[data-ready=true]').waitFor({timeout: 60000}); await freeze('S01');
  await page.locator('.experience-team-roster button').filter({hasText: '接人引导队'}).click();
  await click('guide'); await advance('S01', 8);
  assert.equal(await page.locator('.experience-current-actions [data-action=inspect]').first().isDisabled(), true);
  assert.match(await page.locator('.experience-current-actions').first().innerText(), /该队不空闲/);
  await page.getByRole('combobox', {name: '当前执行队伍', exact: true}).selectOption('auto');
  assert.equal(await page.locator('.experience-current-actions [data-action=inspect]').first().isEnabled(), true);
  await click('inspect'); await advance('S01', 135);
  assert.ok((await view('S01')).teams.find(t => t.id === 'team_2').status === 'guiding');
  await click('request'); await advance('S01', 174);
  assert.equal((await view('S01')).request.status, 'receipt_received');
  await button('对象详情与其他行动').click();
  const followUp = page.locator('[data-action=follow_up]');
  assert.equal(await followUp.count(), 1); assert.equal(await followUp.isDisabled(), true);
  await advance('S01', 60); assert.equal(await followUp.isEnabled(), true);
  await followUp.click(); assert.equal((await view('S01')).request.followUps, 1);
  await advance('S01', 10); await click('verify'); await advance('S01', 135);
  await advance('S01', 720); await page.getByRole('dialog', {name: '本轮复盘'}).waitFor();
  await button('关闭').click();
  assert.match(await page.locator('.experience-participant-section [data-stakeholder-id=authority]').innerText(), /已回传现场复核/);
  checks.push('manual team availability matches dispatch, visible auto reset restores parallel work, receipt follow-up stays reachable, ended actor state is retained');

  await page.goto(`${base}&scenario=parking-01&qa=1`);
  await page.locator('.experience-app[data-ready=true]').waitFor({timeout: 60000}); await freeze('S01');
  assert.match(await guide().innerText(), /先核实堵在哪里[\s\S]*各方牵制/);
  await capture('S01-opening'); await actors('S01');
  await click('inspect');
  assert.match(await guide().innerText(), /核查队正在执行/);
  await advance('S01', 135); assert.match(await guide().innerText(), /有了现场报告/);
  await click('guide'); await advance('S01', 32);
  await click('request'); await advance('S01', 66);
  assert.equal((await view('S01')).request.status, 'deferred');
  assert.match(await guide().innerText(), /道路方.*其他车流/);
  assert.match(await page.locator('.experience-participant-section [data-stakeholder-id=authority]').innerText(), /暂不能执行/);
  await capture('S01-external-wait');
  await advance('S01', 720); await page.getByRole('dialog', {name: '本轮复盘'}).waitFor();
  assert.match(await page.locator('.stakeholder-results').innerText(), /旅客[\s\S]*接人司机[\s\S]*交控万物[\s\S]*道路协作方/);
  assert.equal(await page.locator('.stakeholder-results dl > div').count(), 5);
  assert.match(await page.locator('.stakeholder-results').innerText(), /全场车辆.*外围背景车流/);
  assert.equal(await page.locator('.experience-debrief-details').getAttribute('open'), null);
  await capture('S01-concise-debrief');
  checks.push('S01 real actions explain travel, delivered evidence and external resource constraint; result separates travelers, drivers, platform and road actor');

  await page.goto(`${base}&scenario=boundary-02&qa=1&authority=available`);
  await page.locator('.boundary-app[data-ready=true]').waitFor({timeout: 60000}); await freeze('S02');
  await capture('S02-opening'); await actors('S02');
  await click('confirm'); await advance('S02', 65);
  assert.equal((await view('S02')).knowledge, 'suspected'); assert.match(await guide().innerText(), /核查报告正在回传/);
  await advance('S02', 17); await click('persuade'); await advance('S02', 8); await click('guide'); await advance('S02', 60);
  assert.match(await guide().innerText(), /劝导未奏效[\s\S]*有权部门决定处置/);
  await click('request'); await advance('S02', 24);
  assert.match(await page.locator('.experience-participant-section [data-stakeholder-id=authority]').innerText(), /已受理，待安排/);
  await capture('S02-accepted');
  await advance('S02', 134);
  assert.equal((await view('S02')).knowledge, 'reported_clear'); assert.match(await guide().innerText(), /还要现场复核/);
  assert.equal(await page.locator('.boundary-primary [data-action=recheck]').count(), 1);
  await click('recheck'); await advance('S02', 54); assert.equal((await view('S02')).knowledge, 'verified_clear');
  assert.match(await page.locator('.experience-participant-section [data-stakeholder-id=authority]').innerText(), /已收到处理反馈/);
  assert.match(await page.locator('.experience-participant-section [data-stakeholder-id=party]').innerText(), /现场复核已回传/);
  assert.doesNotMatch(await page.locator('.boundary-request').innerText(), /待复核/);
  await capture('S02-rechecked');
  await advance('S02', 480); await page.getByRole('dialog', {name: '本轮复盘'}).waitFor();
  assert.match(await page.locator('.stakeholder-results').innerText(), /旅客[\s\S]*当事人[\s\S]*交控万物[\s\S]*有权主体/);
  assert.equal(await page.locator('.stakeholder-results dl > div').count(), 5);
  assert.doesNotMatch(await page.locator('.stakeholder-results').innerText(), /待复核/);
  assert.equal(await page.locator('.experience-debrief-details').getAttribute('open'), null);
  await button('关闭').click();
  assert.match(await page.locator('.experience-participant-section [data-stakeholder-id=party]').innerText(), /现场复核已回传/);
  assert.match(await page.locator('.experience-participant-section [data-stakeholder-id=authority]').innerText(), /已收到处理反馈/);
  await button('查看本轮复盘').click();
  await page.locator('.experience-debrief-details summary').click();
  await button('重放本轮').click(); await freeze('S02');
  assert.match(await guide().innerText(), /先查清通道线索/);
  checks.push('S02 real inputs preserve verification, persuasion, separate authority acceptance and recheck; replay restores initial explanation');

  for (const scenario of ['S01', 'S02']) for (const [width, height] of [[320,568],[390,844],[844,390],[1024,768],[1280,720],[1920,1080]]) {
    await page.setViewportSize({width,height});
    if (scenario === 'S01') {
      await page.goto(`${base}&scenario=parking-01&qa=1`); await page.locator('.experience-app[data-ready=true]').waitFor({timeout:60000}); await freeze('S01');
    } else {
      await page.goto(`${base}&scenario=boundary-02&qa=1`); await page.locator('.boundary-app[data-ready=true]').waitFor({timeout:60000}); await freeze('S02');
    }
    await capture(`${scenario}-${width}x${height}`);
    await button('参与者与诉求').click();
    const dialog = page.getByRole('dialog', {name:'参与者与诉求'});
    await dialog.locator('[data-stakeholder-id=passengers]').click();
    await capture(`${scenario}-${width}x${height}-participants`);
    await dialog.locator('.stakeholder-panel-locate').click();
    assert.equal(await page.getByRole('dialog').count(), 0);
  }
  checks.push('both scenes and participant reading/location controls work at six viewport sizes with fitted text, unique IDs and nonblank canvas');
  assert.deepEqual(errors, []);
  await writeFile(`${out}/results.json`, JSON.stringify({checks,captures,errors}, null, 2));
  console.log(`Guided participation passed: ${checks.length} groups, ${captures.length} captures`);
} finally {await context.close(); await browser.close();}
