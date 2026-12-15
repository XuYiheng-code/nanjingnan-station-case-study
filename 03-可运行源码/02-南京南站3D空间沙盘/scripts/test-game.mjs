import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=process.env.GAME_URL || 'http://127.0.0.1:5188/app.html?view=game&qa=1';
const out='artifacts/game-qa'; await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,channel:'chromium'});
const context=await browser.newContext({viewport:{width:1440,height:900},recordVideo:{dir:out,size:{width:1440,height:900}}});
const page=await context.newPage();const errors=[];const checks=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const get=()=>page.evaluate(()=>window.__THREE_GAME_TEST_HOOKS__.getState());
const advance=seconds=>page.evaluate(n=>window.__THREE_GAME_TEST_HOOKS__.advance(n),seconds);
const freeze=async value=>page.evaluate(v=>window.__THREE_GAME_TEST_HOOKS__.setPausedForScreenshot(v),value);
try {
  await page.goto(url);await page.waitForFunction(()=>window.__THREE_GAME_TEST_HOOKS__&&window.__THREE_GAME_DIAGNOSTICS__);
  await freeze(true);await page.screenshot({path:`${out}/desktop-active.png`});
  await page.getByRole('button',{name:'核验现场',exact:true}).click();assert.equal((await get()).verification,'active');
  await advance(12);assert.equal((await get()).verified,true);checks.push('real input: verification and delayed completion');
  await page.getByRole('button',{name:'场内引导',exact:true}).click();await page.getByRole('button',{name:'请求道路协同',exact:true}).click();
  const pending=await get();assert.equal(pending.coordination,'active');await advance(23);assert.equal((await get()).coordination,'active');await advance(1);assert.equal((await get()).coordination,'done');checks.push('real input: delayed external coordination');
  await page.getByRole('button',{name:'旅客支援',exact:true}).click();
  for(let n=0;n<7&&(await get()).status==='playing';n++){
    await advance(30);const state=await get();if(state.status==='playing'&&state.relief!=='active')await page.getByRole('button',{name:'旅客支援',exact:true}).click();
  }
  const result=await get();assert.equal(result.status,'won');await page.getByRole('dialog').waitFor();await page.screenshot({path:`${out}/desktop-won.png`});checks.push(`win through actions at ${result.time}s`);
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出复盘',exact:true}).click();await(await download).saveAs(`${out}/replay.json`);
  await page.getByRole('button',{name:'再次推演',exact:true}).click();await freeze(true);assert.equal((await get()).time,0);checks.push('result, export, and retry');
  await advance(300);assert.equal((await get()).status,'lost');await page.getByRole('dialog').waitFor();await page.screenshot({path:`${out}/desktop-lost.png`});
  await page.getByRole('button',{name:'再次推演',exact:true}).click();checks.push('baseline failure and retry');
  await page.getByRole('button',{name:'现场行走',exact:true}).click();await page.waitForTimeout(1000);const before=await page.evaluate(()=>window.__PLAYER_POSITION__);
  await page.keyboard.down('KeyW');await page.waitForTimeout(900);await page.keyboard.up('KeyW');const after=await page.evaluate(()=>window.__PLAYER_POSITION__);
  assert.ok(Math.hypot(after[0]-before[0],after[2]-before[2])>2);checks.push('keyboard movement with Rapier controller');
  await page.screenshot({path:`${out}/desktop-street.png`});
  await page.getByRole('button',{name:'开启声音',exact:true}).click();await page.getByRole('button',{name:'暂停推演',exact:true}).click();const time=(await get()).time;await page.waitForTimeout(1100);assert.equal((await get()).time,time);checks.push('pause freezes clock');
  await page.getByRole('button',{name:'操作帮助',exact:true}).click();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});checks.push('help dialog Escape');
  await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'全站俯视',exact:true}).click();await page.waitForTimeout(1600);await page.screenshot({path:`${out}/mobile-active.png`});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.getByRole('button',{name:/接驳疏导/}).click();await page.screenshot({path:`${out}/mobile-actions.png`});await page.getByRole('button',{name:'核验现场',exact:true}).click();assert.equal((await get()).verification,'active');await page.getByRole('button',{name:/接驳疏导/}).click();
  await page.getByRole('button',{name:'现场行走',exact:true}).click();await page.getByRole('button',{name:'继续推演',exact:true}).click();await page.waitForTimeout(1000);
  const mb=await page.evaluate(()=>window.__PLAYER_POSITION__);const touch=page.getByRole('button',{name:'向前',exact:true});const box=await touch.boundingBox();assert.ok(box);
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.waitForTimeout(700);await page.mouse.up();const ma=await page.evaluate(()=>window.__PLAYER_POSITION__);assert.ok(Math.hypot(ma[0]-mb[0],ma[2]-mb[2])>1);checks.push('mobile layout, action and pointer movement');
  const stopped=await page.evaluate(()=>window.__PLAYER_POSITION__);await page.waitForTimeout(400);const still=await page.evaluate(()=>window.__PLAYER_POSITION__);assert.ok(Math.hypot(still[0]-stopped[0],still[2]-stopped[2])<0.1);checks.push('pointer release stops movement');
  await page.screenshot({path:`${out}/mobile-street.png`});
  const metrics=await page.evaluate(()=>({render:window.__THREE_GAME_DIAGNOSTICS__.renderer.render,memory:window.__THREE_GAME_DIAGNOSTICS__.renderer.memory}));
  assert.deepEqual(errors,[]);await writeFile(`${out}/results.json`,JSON.stringify({checks,errors,metrics,result:{status:result.status,time:result.time,peakQueue:result.peakQueue}},null,2));console.log(JSON.stringify({checks,errors,metrics},null,2));
} catch(error){await page.screenshot({path:`${out}/failure.png`});console.error(error);console.error(errors);process.exitCode=1;}
finally {await context.close();await page.video().saveAs(`${out}/playthrough.webm`);await browser.close();}
