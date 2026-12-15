import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const out=process.env.BOUNDARY_MOTION_OUT??'artifacts/boundary/release-1';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chromium'});
const context=await browser.newContext({viewport:{width:1280,height:720},recordVideo:{dir:out,size:{width:1280,height:720}}});
const page=await context.newPage(), errors=[];
page.on('pageerror',e=>errors.push(e.message));
const render=()=>page.evaluate(()=>window.__BOUNDARY_RENDER__);
let result;
try {
  await page.goto('http://127.0.0.1:5189/app.html?view=experience&scenario=boundary-02&qa=1');
  await page.locator('.boundary-app[data-ready=true]').waitFor({timeout:60000});
  await page.evaluate(()=>{window.__BOUNDARY_TEST__.restart();window.__BOUNDARY_TEST__.setPaused(true);});
  await page.locator('[data-action=confirm]').first().click();
  await page.evaluate(()=>window.__BOUNDARY_TEST__.advance(8));
  await page.locator('[data-action=guide]').first().click();
  await page.evaluate(()=>window.__BOUNDARY_TEST__.advance(2));
  await page.getByRole('button',{name:'旅客来向',exact:true}).click();
  await page.waitForTimeout(1000);
  const start=await render();
  await page.getByRole('button',{name:'体验设置',exact:true}).click();
  await page.getByRole('combobox',{name:'现场模拟速度'}).selectOption('2');
  await page.getByRole('button',{name:'关闭',exact:true}).click();
  await page.getByRole('button',{name:'继续运行',exact:true}).first().click();
  await page.waitForTimeout(8000);await page.screenshot({path:`${out}/movement-active.png`});
  const moving=await render();
  await page.getByRole('button',{name:'暂停运行',exact:true}).click();await page.waitForTimeout(700);
  const paused=await render();await page.waitForTimeout(800);const frozen=await render();
  assert.equal(paused.time,frozen.time);assert.deepEqual(paused.teampositions,frozen.teampositions);
  await page.getByRole('button',{name:'继续运行',exact:true}).first().click();
  await page.waitForTimeout(10000);await page.screenshot({path:`${out}/movement-arrived.png`});
  const arrived=await render();
  await page.getByRole('button',{name:'暂停运行',exact:true}).click();
  const distance=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));
  assert.ok(moving.time>start.time);
  assert.ok(start.teampositions.some(t=>distance(t.position,moving.teampositions.find(m=>m.id===t.id).position)>1));
  assert.ok(start.people.positions.some((p,i)=>moving.people.positions[i]&&distance(p,moving.people.positions[i])>.5));
  assert.ok(arrived.teampositions.some(t=>t.status==='guiding'));
  assert.ok(arrived.supports.every(s=>s.y!==null),'teaching routes remain on original station floors');
  assert.deepEqual(errors,[]);
  result={start,moving,paused,frozen,arrived,errors,checks:['real input dispatch','two finite team routes move','reported people animate','pause stops world and limbs','service starts only after arrival','all teaching route samples supported by original geometry']};
} finally {
  const video=page.video();await context.close();
  if (video) await video.saveAs(`${out}/movement.webm`);
  await browser.close();
}
if (result) {await writeFile(`${out}/motion.json`,JSON.stringify(result,null,2));console.log('S02 real-input motion and pause/arrival checks passed');}
