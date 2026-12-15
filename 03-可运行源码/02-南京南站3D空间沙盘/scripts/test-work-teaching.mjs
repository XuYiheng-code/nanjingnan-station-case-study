import {createServer} from 'node:http';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {resolve, extname} from 'node:path';
import assert from 'node:assert/strict';
import {chromium, expect} from '@playwright/test';
import {PNG} from 'pngjs';

const runId = process.env.WORK_RUN || 'work-teaching-local-20261004';
const out = resolve('artifacts/work-usability-20261004', runId);
await mkdir(out, {recursive: true});
const expected = ['desktop-selection', 'S01-briefing', 'S01-active', 'S01-debrief', 'S02-briefing', 'S02-active', 'S02-debrief', 'mobile-selection', 'mobile-briefing', 'mobile-active'];
await writeFile(resolve(out, 'manifest.json'), JSON.stringify({runId, startedAt:new Date().toISOString(), expected}, null, 2));
const server = createServer(async (req, res) => {
  try {
    const file = resolve('dist', '.' + new URL(req.url, 'http://localhost').pathname);
    if (!file.startsWith(resolve('dist') + '/')) throw Error('invalid path');
    res.setHeader('Content-Type', ({'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp'})[extname(file)] || 'application/octet-stream');
    res.end(await readFile(file));
  } catch {res.writeHead(404).end();}
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = process.env.WORK_URL || `http://127.0.0.1:${server.address().port}/app.html?view=work&module=game`;
const browser = await chromium.launch({channel:'chromium'});
const context = await browser.newContext({viewport:{width:1440,height:900}});
const page = await context.newPage();
page.setDefaultTimeout(20000);
const errors=[], checks=[], captures=[];
page.on('pageerror', e=>errors.push(e.message));
page.on('console', m=>{if(m.type()==='error') errors.push(m.text());});
page.on('response', r=>{if(r.status()>=400) errors.push(`${r.status()} ${r.url()}`);});
const frame = page.frameLocator('iframe');
const button = name=>frame.getByRole('button', {name,exact:true});
const titles = {S01:'车库拥堵疏导与道路协同',S02:'出站通道占用核查与处置'};
const previewReady = ()=>frame.locator('.session-preview[data-preview-ready=true]').waitFor({timeout:60000});
async function capture(name) {
  await page.screenshot({path:resolve(out, `${name}.png`)});
  const png=PNG.sync.read(await frame.locator('canvas').first().screenshot());
  const colors=new Set();let low=255,high=0;
  for(let i=0;i<png.data.length;i+=128){const [r,g,b]=png.data.subarray(i,i+3);colors.add(`${r>>4},${g>>4},${b>>4}`);low=Math.min(low,(r+g+b)/3);high=Math.max(high,(r+g+b)/3);}
  assert.ok(colors.size>20 && high-low>50, `${name}: blank canvas`);
  captures.push({name,colors:colors.size,contrast:high-low});
}
async function prepare(code) {
  await button(`${code} · ${titles[code]}`).click();
  await frame.locator('.session-lobby[data-step=briefing]').waitFor();
  assert.equal(await frame.locator('.session-lobby-content').evaluate(el=>el.scrollTop),0,'briefing must start at its heading');
  await previewReady();
  await expect(frame.locator('.teaching-focus')).toContainText('本轮要判断什么');
  const rect=await frame.locator('.session-lobby-launch .session-lobby-primary').evaluate(el=>({bottom:el.getBoundingClientRect().bottom,height:innerHeight}));
  assert.ok(rect.bottom<=rect.height, 'start button must be inside the iframe viewport');
  await frame.getByRole('tab',{name:'参与者',exact:true}).click();
  await frame.locator('[data-stakeholder-id=authority]').click();
  assert.match(await frame.locator('.stakeholder-panel-facts').innerText(),/关注[\s\S]*分工[\s\S]*协作/);
  await frame.getByRole('tab',{name:'任务',exact:true}).click();
}
async function begin(speed='12') {
  await frame.locator('.session-lobby-settings > summary').click();
  await frame.getByLabel('推演速度',{exact:true}).selectOption(speed);
  await frame.locator('.session-lobby-launch').getByRole('button',{name:'开始模拟',exact:true}).click();
  await frame.locator('.experience-app[data-ready=true]').waitFor({timeout:60000});
}
async function action(id) {
  const target=frame.locator(`[data-action=${id}]`).first();
  await expect(target).toBeEnabled({timeout:35000});
  await target.click();
}
async function finish(code) {
  await frame.getByRole('dialog',{name:'本轮复盘'}).waitFor({timeout:120000});
  await expect(frame.locator('.teaching-reflection')).toContainText('给结论划定范围');
  await frame.getByLabel('本组判断与依据',{exact:true}).fill(`${code}：根据本轮报告判断服务改善；未收到的外部执行不能认定已经完成。`);
  await capture(`${code}-debrief`);
  const download=page.waitForEvent('download');
  await button('导出课堂复盘').click();
  const file=resolve(out,`${code}-reflection.md`);await (await download).saveAs(file);
  const text=await readFile(file,'utf8');assert.match(text,/根据本轮报告/);assert.match(text,/未完成事项/);
  await frame.getByRole('dialog').getByRole('button',{name:'情景菜单',exact:true}).click();
  await frame.locator('.session-lobby[data-step=selection]').waitFor();
  checks.push(`${code}: direct selection, participants, handover, real timed actions, debrief and export`);
}
try {
  if(process.env.WORK_HOME) {
    await page.goto(process.env.WORK_HOME);
    await page.getByRole('link',{name:/决策游戏/}).filter({has:page.locator('strong')}).click();
    await expect(page).toHaveURL(/view=work.*module=game/);
    checks.push('entered the integrated game through the public homepage link');
  } else await page.goto(base);
  await previewReady();
  await capture('desktop-selection');
  for(const code of ['S01','S02']) {
    await prepare(code);await capture(`${code}-briefing`);await begin();
    if(code==='S01') {
      await action('inspect');await action('guide');
      await action('request');
    } else {
      await action('confirm');await action('persuade');await action('guide');await action('request');
    }
    await capture(`${code}-active`);
    await button('参与者与诉求').click();
    const clock=frame.locator(code==='S01'?'.experience-clock':'.boundary-clock');
    const before=await clock.innerText();
    await page.waitForTimeout(700);
    assert.equal(await clock.innerText(),before,'reading the participant dialog pauses the simulated clock');
    await button('关闭').click();
    await finish(code);
  }
  assert.match(await frame.locator('.session-lobby-record-count').innerText(),/2 轮/);
  checks.push('both finished rounds retained in the scenario menu');
  for(const [width,height] of [[1920,1080],[1024,768],[844,390],[390,844],[320,568]]) {
    await page.setViewportSize({width,height});await previewReady();
    const layout=await frame.locator('.session-lobby').evaluate(el=>{
      const preview=el.querySelector('.session-lobby-preview').getBoundingClientRect();
      const controls=[...el.querySelectorAll('button')].filter(x=>x.checkVisibility());
      return {overflow:document.documentElement.scrollWidth>innerWidth,clipped:controls.filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>x.textContent),preview:{width:preview.width,height:preview.height},width:innerWidth};
    });
    assert.equal(layout.overflow,false);assert.deepEqual(layout.clipped,[]);
    if(width>=1024) assert.ok(layout.preview.width/layout.width>.59 && layout.preview.height>400);
    if(width<=760) assert.ok(layout.preview.height>=220);
    checks.push({width,height,...layout});
  }
  await page.setViewportSize({width:390,height:844});
  await frame.locator('.session-lobby-scroll').evaluate(el=>el.scrollTop=0);
  await capture('mobile-selection');
  await prepare('S02');await capture('mobile-briefing');await begin('1');
  await action('confirm');await capture('mobile-active');
  await button('情景菜单').click();
  await button('返回情景菜单').click();
  await frame.locator('.session-lobby[data-step=selection]').waitFor();
  assert.match(await frame.locator('.session-lobby-record-count').innerText(),/2 轮/);
  checks.push('mobile can enter S02, dispatch verification, and exit without adding a false completed record');
  assert.deepEqual(errors,[]);
  assert.deepEqual(captures.map(x=>x.name).sort(),expected.sort());
  await writeFile(resolve(out,'results.json'),JSON.stringify({runId,base,checks,captures,errors},null,2));
  console.log(`PASS ${checks.length} checks, ${captures.length} captures, both real timed rounds and exports`);
} catch(e) {await page.screenshot({path:resolve(out,'failure.png')});console.error(errors);throw e;}
finally {await context.close();await browser.close();await new Promise(done=>server.close(done));}
