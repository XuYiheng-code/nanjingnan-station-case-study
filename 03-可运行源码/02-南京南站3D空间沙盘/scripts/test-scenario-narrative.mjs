import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {PNG} from 'pngjs';

const out = 'artifacts/narrative/browser-2';
const base = 'http://127.0.0.1:5189/app.html?view=experience';
await mkdir(out, {recursive: true});
const browser = await chromium.launch({channel: 'chromium'});
const context = await browser.newContext({viewport: {width: 1280, height: 720}});
const page = await context.newPage(), checks = [], captures = [], errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {if (message.type() === 'error') errors.push(message.text());});
page.on('requestfailed', request => errors.push(`${request.url()}: ${request.failure()?.errorText}`));
const button = name => page.getByRole('button', {name, exact: true});
const previewReady = () => page.locator('.session-preview[data-preview-ready=true]').waitFor({timeout: 60000});
const ready = id => page.locator(`${id === 'parking-01' ? '.experience-app' : '.boundary-app'}[data-ready=true]`).waitFor({timeout:60000});
const live = () => page.evaluate(() => Boolean(window.__EXPERIENCE_TEST__ || window.__BOUNDARY_TEST__));
const view = id => page.evaluate(id => id === 'parking-01' ? window.__EXPERIENCE_TEST__.getView() : window.__BOUNDARY_TEST__.getView(), id);
const freeze = (id, paused = true) => page.evaluate(([id, paused]) => id === 'parking-01' ? window.__EXPERIENCE_TEST__.setPaused(paused) : window.__BOUNDARY_TEST__.setPaused(paused), [id, paused]);
const advance = (id, seconds) => page.evaluate(([id, seconds]) => id === 'parking-01' ? window.__EXPERIENCE_TEST__.advance(seconds) : window.__BOUNDARY_TEST__.advance(seconds), [id, seconds]);
const act = id => page.locator(`[data-action=${id}]`).first().click();
async function prepare(id, conditions = '') {
  await page.goto(`${base}&scenario=${id}&screen=briefing&qa=1${conditions}`);
  await previewReady(); await button('开始本轮').click();
  await page.getByRole('dialog', {name: '前情提示'}).waitFor();
}
async function begin(id) {await button('开始值守').click(); await ready(id); await freeze(id);}
async function capture(name, selector) {
  await page.waitForTimeout(500);
  await page.screenshot({path: `${out}/${name}.png`});
  // The short landscape modal can cover the entire preview; inspect its pixels separately.
  const dialog = page.locator(selector);
  await dialog.evaluate(el => {el.style.visibility = 'hidden';});
  let pixels;
  try {pixels = await page.locator('canvas').first().screenshot();}
  finally {await dialog.evaluate(el => {el.style.removeProperty('visibility');});}
  const png = PNG.sync.read(pixels), colors = new Set();
  for (let i = 0; i < png.data.length; i += 128) colors.add(`${png.data[i] >> 4},${png.data[i + 1] >> 4},${png.data[i + 2] >> 4}`);
  assert.ok(colors.size > 20, `${name}: nonblank model`);
  const layout = await page.locator(selector).evaluate(el => ({
    overflow: document.documentElement.scrollWidth > innerWidth,
    outside: el.getBoundingClientRect().left < 0 || el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().bottom > innerHeight + 1,
    clipped: [...el.querySelectorAll('p,h2,h3,h4,summary,button,li')].filter(node => node.checkVisibility() && node.scrollWidth > node.clientWidth + 2).map(node => node.textContent),
    small: [...el.querySelectorAll('button')].filter(node => node.checkVisibility() && node.getBoundingClientRect().height < 44).map(node => node.textContent),
    ids: [...document.querySelectorAll('[id]')].map(node => node.id).filter((id, i, all) => all.indexOf(id) !== i),
  }));
  assert.equal(layout.overflow, false); assert.equal(layout.outside, false);
  assert.deepEqual(layout.clipped, []); assert.deepEqual(layout.small, []); assert.deepEqual(layout.ids, []);
  captures.push({name, colors: colors.size, ...layout});
}
try {
  for (const id of ['parking-01', 'boundary-02']) {
    await prepare(id);
    const opening = page.getByRole('dialog', {name: '前情提示'});
    assert.equal(await live(), false);
    assert.equal(await opening.locator('.story-information li').count(), 4);
    assert.match(await opening.innerText(), /已经知道[\s\S]*仍需核实[\s\S]*你的第一项取舍/);
    assert.match(await opening.innerText(), /教学创作[\s\S]*尚未开始值守/);
    assert.equal(await opening.locator('.story-beats').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), '前情提示');
    await page.waitForTimeout(700); assert.equal(await live(), false);
    await page.keyboard.press('Escape'); await previewReady();
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.match(await page.locator('.session-lobby-record-count').innerText(), /0 轮/);
    await button('开始本轮').click();
    await opening.waitFor(); await begin(id);
    assert.ok((await view(id)).time < 4, 'reading time cannot enter the world clock');
    checks.push(`${id}: handover precedes engine; no future beats; Escape preserves preparation without an archive; confirmation alone starts the clock`);

    await freeze(id, false); await page.waitForTimeout(300);
    await button('前情与本轮进展').click();
    const story = page.getByRole('dialog', {name: '前情与本轮进展'});
    await story.waitFor(); const stopped = (await view(id)).time;
    await page.waitForTimeout(700); assert.equal((await view(id)).time, stopped);
    await story.locator('.story-history summary').click();
    assert.match(await story.innerText(), /开场收到的信息，不替代当前报告/);
    assert.equal(await story.locator('.story-beats').count(), 0);
    await page.keyboard.press('Escape'); await page.waitForTimeout(700);
    assert.ok((await view(id)).time > stopped, 'closing restores a running round');
    await freeze(id); await button('前情与本轮进展').click();
    const paused = (await view(id)).time;
    await button('关闭').click(); await page.waitForTimeout(350);
    assert.equal((await view(id)).time, paused, 'closing keeps a previously paused round paused');
    checks.push(`${id}: runtime reading shows received messages, pauses time, restores prior running/paused state and distinguishes opening reports`);
  }

  for (const id of ['parking-01', 'boundary-02']) {
    for (const initiallyPaused of [false, true]) {
      await prepare(id); await begin(id); await freeze(id, initiallyPaused);
      await button('前情与本轮进展').click();
      const before = await view(id);
      const injected = await page.evaluate(() => {
        const extension = document.querySelector('canvas')?.getContext('webgl2')?.getExtension('WEBGL_lose_context');
        if (!extension) return false;
        extension.loseContext(); return true;
      });
      assert.equal(injected, true);
      await page.locator(`${id === 'parking-01' ? '.experience-app' : '.boundary-app'}[data-ready=false]`).waitFor();
      await button('关闭').click(); await page.waitForTimeout(700);
      assert.equal((await view(id)).time, before.time, 'closing a reading modal cannot resume an unavailable scene');
      assert.equal(await button('继续运行').isDisabled(), true);
      await button('重试加载').click(); await ready(id);
      const restored = await view(id);
      assert.equal(restored.seed, before.seed); assert.deepEqual(restored.commands, before.commands);
      await page.waitForTimeout(900);
      if (initiallyPaused) assert.equal((await view(id)).time, before.time);
      else assert.ok((await view(id)).time > before.time, 'the prior running round resumes only after scene readiness');
      await freeze(id);
    }
    checks.push(`${id}: real GPU loss during reading keeps time stopped; reload retains the round and restores its prior running/paused state`);
  }

  await prepare('boundary-02', '&incident=refusal&authority=available'); await begin('boundary-02');
  await act('confirm'); await advance('boundary-02', 65);
  await button('前情与本轮进展').click();
  let story = page.getByRole('dialog', {name: '前情与本轮进展'});
  assert.match(await story.innerText(), /报告正在回传/);
  assert.doesNotMatch(await story.locator('.story-received').innerText(), /核查报告收到|确认占用|已纠正/);
  await button('关闭').click(); await advance('boundary-02', 17); await act('persuade'); await advance('boundary-02', 48);
  await button('前情与本轮进展').click();
  assert.match(await story.innerText(), /劝导结果正在回传/);
  assert.doesNotMatch(await story.innerText(), /未奏效|自愿移开|未自愿移开/);
  await button('关闭').click(); await advance('boundary-02', 8);
  await button('前情与本轮进展').click();
  assert.match(await story.innerText(), /劝导未奏效/);
  assert.ok(await story.locator('.story-received li').count() <= 6);
  await page.setViewportSize({width:390,height:844}); await capture('boundary-received-story-mobile', '.experience-modal');
  await button('关闭').click();
  checks.push('S02 delayed inspection and persuasion only reveal facts after receipt, not when the hidden scene changes');

  for (const id of ['parking-01', 'boundary-02']) {
    await page.setViewportSize({width:1280,height:720});
    await prepare(id, id === 'boundary-02' ? '&incident=false_alarm' : ''); await begin(id);
    if (id === 'boundary-02') {await act('confirm'); await advance(id, 82);}
    else {await act('guide'); await advance(id, 32); await button('前情与本轮进展').click();
      assert.match(await page.getByRole('dialog').innerText(), /已到场/);
      await page.setViewportSize({width:390,height:844}); await capture('parking-received-story-mobile', '.experience-modal');
      await button('关闭').click(); await page.setViewportSize({width:1280,height:720});}
    await advance(id, id === 'parking-01' ? 720 : 480);
    const debrief = page.getByRole('dialog', {name:'本轮复盘'}); await debrief.waitFor();
    assert.equal(await debrief.locator('.scenario-design-notes').getAttribute('open'), null);
    await debrief.locator('.scenario-design-notes summary').click();
    assert.equal(await debrief.locator('.story-beats > li').count(), 5);
    assert.match(await debrief.locator('.scenario-design-notes').innerText(), /不是本轮必须依次发生的剧情[\s\S]*不是唯一正确答案/);
    await debrief.locator('.scenario-design-notes summary').scrollIntoViewIfNeeded();
    await capture(`${id}-design-notes`, '.experience-modal');
    await debrief.getByRole('button', {name:'情景菜单',exact:true}).click(); await previewReady();
    assert.match(await page.locator('.session-lobby-record-count').innerText(), /1 轮/);
    checks.push(`${id}: actual completion includes folded five-stage design, alternative branches and class discussion, then returns with one completed record`);
  }

  for (const id of ['parking-01', 'boundary-02']) for (const [width,height] of [[320,568],[390,844],[844,390],[1024,768],[1280,720],[1920,1080]]) {
    await page.setViewportSize({width,height}); await prepare(id);
    await capture(`${id}-${width}x${height}-prologue`, '.story-opening');
    const footer = await page.locator('.story-opening-footer').boundingBox();
    assert.ok(footer.y >= 0 && footer.y + footer.height <= height);
    await button('返回任务准备').click();
  }
  checks.push('two handovers fit six viewports, with nonblank model, fitted text, unique IDs, 44px buttons and an always-visible begin action');
  assert.deepEqual(errors, []);
  await writeFile(`${out}/results.json`, JSON.stringify({checks,captures,errors}, null, 2));
  console.log(`Scenario narrative passed: ${checks.length} groups, ${captures.length} captures`);
} finally {await context.close(); await browser.close();}
