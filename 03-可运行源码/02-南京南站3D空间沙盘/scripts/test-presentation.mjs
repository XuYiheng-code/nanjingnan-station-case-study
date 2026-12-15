import {chromium} from 'playwright';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const out=resolve('artifacts/presentation');await mkdir(out,{recursive:true});
const payload=await readFile(resolve(out,'app.html'),'utf8');
const browser=await chromium.launch({headless:true,args:['--use-angle=metal']});
const page=await browser.newPage({viewport:{width:1280,height:760}});
const errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));
await page.route(/^https?:/,route=>{network.push(route.request().url());return route.abort()});
const checks=[],measurements=[];
async function embed(view,speed){
 await page.goto('about:blank');
 const configured=payload.replace('<head>',`<head><script>window.__HUB_PRESENTATION__=${JSON.stringify({enabled:true,view,speed})};</script>`);
 await page.setContent('<style>html,body{margin:0;height:100%;overflow:hidden}iframe{display:block;width:100%;height:100%;border:0}</style><iframe title="南京南站"></iframe>');
 await page.locator('iframe').evaluate((f,html)=>f.srcdoc=html,configured);
 const frame=page.frames().find(f=>f!==page.mainFrame());
 await frame.waitForSelector(view==='shift'?'.station-exhibit':'.hub-app');
 await frame.waitForFunction(v=>v==='shift'?window.__STATION_EXHIBIT__?.getState().ready:document.querySelector('.hub-app')?.dataset.ready==='true',view,{timeout:60000});
 return frame;
}
for(const speed of [1,2]){
 console.log('Testing speed',speed);
 const frame=await embed('shift',speed);
 console.log('Scene ready',speed);
 await frame.evaluate(()=>window.__STATION_EXHIBIT__.resume());
 const first=await frame.evaluate(()=>({state:window.__STATION_EXHIBIT__.getState(),wall:performance.now()}));
 await page.waitForTimeout(3600);
 const last=await frame.evaluate(()=>({state:window.__STATION_EXHIBIT__.getState(),wall:performance.now()}));
 const wall=(last.wall-first.wall)/1000,elapsed=last.state.time-first.state.time,tourElapsed=last.state.tourTime-first.state.tourTime;
 assert.equal(last.state.speed,speed);assert.equal(last.state.presentation,true);
 assert.ok(Math.abs(elapsed/wall-speed)<.35,`speed ${speed}: expected ${speed}, got ${elapsed/wall}`);
 assert.ok(Math.abs(tourElapsed-elapsed)<.05,'tour and visual clock advance together');
 const flow=last.state.render.flow;assert.ok(Math.abs(flow.time-last.state.time)<2*speed,'passenger/train flow uses scaled clock');
 const train=last.state.render.trainSamples.highSpeed[0],t=((flow.time%72)+72)%72;
 const expectedX=t<20?-650+650*(1-Math.pow(1-t/20,2)):t<46?0:650*Math.pow((t-46)/26,2);
 assert.ok(Math.abs(train.position[0]-expectedX)<.01,'train position is driven by scaled time');
 assert.notDeepEqual(first.state.render.flow.samples.site.position,flow.samples.site.position,'passengers move with scaled time');
 if(speed===2)assert.equal(last.state.control.tour,'security','2x巡览已切换到安检');else assert.equal(last.state.control.tour,'station','1x巡览仍处于全站');
 assert.equal(await frame.locator('.exhibit-header').count(),1);assert.equal(await frame.locator('.exhibit-footer nav button').count(),7);
 assert.equal(await frame.locator('.exhibit-caption').isVisible(),false);
 assert.equal(await frame.locator('.exhibit-fullscreen').isVisible(),false);
 assert.equal(await frame.locator('.work-app').count(),0);
 console.log('Measured',speed,elapsed/wall);
 measurements.push({speed,wallSeconds:wall,simulationSeconds:elapsed,tourSeconds:tourElapsed,ratio:elapsed/wall,stop:last.state.control.tour,trainX:train.position[0],flowTime:flow.time});
 if(speed===2){
  await frame.getByRole('button',{name:'展开压力看板',exact:true}).click();
  assert.equal(await frame.locator('#exhibit-pressure').isVisible(),true);
  await page.screenshot({path:resolve(out,'shift-presentation.png')});
  await frame.getByRole('button',{name:'暂停动画',exact:true}).click();
  await page.waitForTimeout(150);const frozen=await frame.evaluate(()=>window.__STATION_EXHIBIT__.getState().time);
  await page.waitForTimeout(450);assert.equal(await frame.evaluate(()=>window.__STATION_EXHIBIT__.getState().time),frozen,'pause remains functional');
 }
}
checks.push('srcdoc global view and presentation speed accepted without query','flow and automatic tour clock run at 2x','train positions and passenger samples use scaled clock','native station controls and facts/pressure preserved');
console.log('Testing finale');const frame=await embed('finale',2);assert.equal(await frame.locator('.hub-header').count(),1);assert.equal(await frame.locator('.hub-app').getAttribute('data-presentation'),'true');assert.equal(await frame.locator('.work-app').count(),0);assert.equal(await frame.getByRole('link',{name:'进入协同现场'}).count(),0);await page.screenshot({path:resolve(out,'finale-presentation.png')});checks.push('finale embeds directly with native header and no work shell');
await page.goto(pathToFileURL(resolve(out,'app.html')).href+'?view=shift&demo=1&speed=2');await page.waitForFunction(()=>window.__STATION_EXHIBIT__?.getState().ready,{timeout:60000});assert.equal(await page.locator('.station-exhibit').getAttribute('data-presentation'),'false');assert.equal(await page.locator('.station-exhibit').getAttribute('data-speed'),'1');assert.equal(await page.locator('.exhibit-caption').isVisible(),true);checks.push('ordinary shift retains 1x and original caption even when speed query is present');
assert.equal(network.length,0);assert.deepEqual(errors,[]);await writeFile(resolve(out,'verification.json'),JSON.stringify({checks,measurements,networkRequests:network,errors},null,2));await browser.close();console.log(JSON.stringify({checks,measurements,errors},null,2));
