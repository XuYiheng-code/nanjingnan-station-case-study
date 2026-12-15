import {chromium} from '@playwright/test';
import {PNG} from 'pngjs';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const out='artifacts/hub';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chromium'});
const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[],captures=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
async function capture(name){
 await page.waitForTimeout(1600);
 await page.screenshot({path:`${out}/${name}.png`});
 const png=PNG.sync.read(await page.locator('canvas').screenshot());const colors=new Set();let min=255,max=0;
 for(let i=0;i<png.data.length;i+=32){const [r,g,b]=png.data.subarray(i,i+3);colors.add(`${r>>4},${g>>4},${b>>4}`);const l=(r+g+b)/3;min=Math.min(min,l);max=Math.max(max,l);}
 assert.ok(colors.size>35,`${name} canvas detail`);assert.ok(max-min>75,`${name} visible contrast`);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${name} no overflow`);
 captures.push({name,colors:colors.size,contrast:max-min,render:await page.evaluate(()=>window.__HUB_RENDER__)});
}
try{
 await page.goto(process.env.HUB_URL||'http://127.0.0.1:5188/app.html?view=finale&qa=1');
 await page.locator('.hub-app[data-ready=true]').waitFor({timeout:60000});await page.waitForTimeout(2000);
 await capture('desktop-overview');
 const model=await page.evaluate(()=>window.__HUB_RENDER__.model);
 assert.ok(model.levels.parking<model.levels.arrival,'garage below arrival ground');
 assert.ok(model.levels.waiting>model.levels.rail&&model.levels.rail>model.levels.arrival,'waiting above rail above arrival');
 assert.equal(model.platforms,15);assert.equal(model.tracks,28);
 const trainBefore=await page.evaluate(()=>window.__HUB_RENDER__.trains);
 await page.waitForTimeout(1500);
 assert.notDeepEqual(await page.evaluate(()=>window.__HUB_RENDER__.trains),trainBefore,'visible train objects move');
 await page.getByRole('button',{name:'暂停运行',exact:true}).click();await page.waitForTimeout(1100);
 const paused=await page.evaluate(()=>window.__HUB_RENDER__.trains);await page.waitForTimeout(1100);
 assert.deepEqual(await page.evaluate(()=>window.__HUB_RENDER__.trains),paused,'pause stops train movement');
 await page.getByRole('button',{name:'继续运行',exact:true}).click();
 const cameraBefore=await page.evaluate(()=>window.__HUB_RENDER__.camera);
 await page.mouse.move(950,600);await page.mouse.down();await page.mouse.move(1110,650,{steps:12});await page.mouse.up();await page.waitForTimeout(1200);
 assert.notDeepEqual(await page.evaluate(()=>window.__HUB_RENDER__.camera),cameraBefore,'orbit control changes actual camera');
 await page.getByRole('button',{name:'复位',exact:true}).click();
 for(const view of ['section','exploded','waiting','rail','arrival','parking','metro']){
   await page.evaluate(v=>window.__HUB_TEST__.setView(v),view);await capture(`desktop-${view}`);
 }
 await page.evaluate(()=>window.__HUB_TEST__.setView('section'));
 await page.getByLabel('剖切位置',{exact:true}).fill('110');assert.equal((await page.evaluate(()=>window.__HUB_TEST__.getState())).cut,110);
 await page.getByRole('button',{name:'复位',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:/决策情景/}).count(),0,'decision presentation is deferred');
 await page.getByRole('button',{name:'行政区划',exact:true}).click();
 await capture('desktop-governance');
 await page.getByRole('button',{name:'说明与来源'}).click();await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'复位',exact:true}).click();
 for(const view of ['overview','section','exploded','waiting','parking']){await page.evaluate(v=>window.__HUB_TEST__.setView(v),view);await capture(`mobile-${view}`);}
 assert.deepEqual(errors,[]);
 await writeFile(`${out}/results.json`,JSON.stringify({errors,captures},null,2));console.log('Hub checks passed');
}finally{await browser.close();}
