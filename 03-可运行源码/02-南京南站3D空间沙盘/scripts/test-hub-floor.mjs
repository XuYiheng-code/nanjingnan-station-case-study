import {chromium} from '@playwright/test';
import {PNG} from 'pngjs';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';

const url=process.env.HUB_URL||'http://127.0.0.1:5188/app.html?view=finale&qa=1';
const out=process.env.HUB_OUT||'artifacts/hub-floor-fix/local';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chromium'});
const page=await browser.newPage({viewport:{width:1600,height:1000}});
const errors=[],captures=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('requestfailed',r=>errors.push(`${r.method()} ${r.url()}: ${r.failure()?.errorText}`));
page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});

async function capture(name){
  await page.waitForTimeout(1500);
  const render=await page.evaluate(()=>window.__HUB_RENDER__);
  const png=PNG.sync.read(await page.locator('canvas').screenshot());
  const colors=new Set();let min=255,max=0;
  for(let i=0;i<png.data.length;i+=32){
    const [r,g,b]=png.data.subarray(i,i+3),l=(r+g+b)/3;
    colors.add(`${r>>4},${g>>4},${b>>4}`);min=Math.min(min,l);max=Math.max(max,l);
  }
  assert.ok(colors.size>35&&max-min>75,`${name}: detailed, nonblank canvas`);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${name}: no horizontal overflow`);
  for(const [level,count] of Object.entries(render.passengers.countByLayer)){
    if(count>0)assert.ok(render.model.visibleLayers.includes(level),`${name}: passengers have a visible supporting floor`);
  }
  await page.screenshot({path:`${out}/${name}.png`});
  captures.push({name,colors:colors.size,contrast:max-min,render});
  return render;
}

try{
  await page.goto(url);
  await page.locator('.hub-app[data-ready=true]').waitFor({timeout:60000});
  await page.getByRole('button',{name:'暂停运行',exact:true}).click();
  let render=await capture('desktop-overview');
  assert.ok(render.model.visibleLayers.includes('waiting'),'overview preserves the actual hall, not just passengers');
  assert.deepEqual(render.passengers.countByLayer,{waiting:80,arrival:64,metro:0});

  const closePose=[[2,27,165],[0,8,-50]];
  await page.evaluate(pose=>{window.__HUB_DEBUG__={pose};},closePose);
  await capture('desktop-overview-close');
  // Continue from the reproduced viewpoint with the real OrbitControls wheel input.
  await page.evaluate(()=>{delete window.__HUB_DEBUG__;});
  await page.mouse.move(950,600);await page.mouse.wheel(0,-240);
  render=await capture('desktop-overview-wheel');
  assert.notDeepEqual(render.camera,closePose[0],'wheel changes the real camera');
  assert.ok(render.model.visibleLayers.includes('waiting'),'wheel zoom cannot hide the hall floor');

  for(const [name,pose] of [
    ['desktop-overview-eye-level',[[20,24.1,106],[0,23.6,-60]]],
    ['desktop-overview-reverse',[[0,37,-150],[0,22.4,60]]],
  ]){
    await page.evaluate(pose=>{window.__HUB_DEBUG__={pose};},pose);
    await capture(name);
  }
  await page.evaluate(()=>{delete window.__HUB_DEBUG__;});
  for(const [view,expected] of [
    ['waiting',{waiting:80,arrival:0,metro:0}],
    ['rail',{waiting:0,arrival:0,metro:0}],
    ['arrival',{waiting:0,arrival:64,metro:0}],
    ['metro',{waiting:0,arrival:0,metro:48}],
    ['exploded',{waiting:80,arrival:64,metro:48}],
    ['section',{waiting:80,arrival:64,metro:48}],
  ]){
    await page.evaluate(view=>window.__HUB_TEST__.setView(view),view);
    if(view==='exploded')await page.waitForFunction(()=>Math.abs(window.__HUB_RENDER__.passengers.floorY.waiting-137.4)<.2);
    render=await capture(`desktop-${view}`);
    assert.deepEqual(render.passengers.countByLayer,expected,`${view}: passengers belong to the displayed level`);
    if(view==='exploded')assert.ok(Math.abs(render.passengers.floorY.waiting-137.4)<.2,'passengers follow the raised waiting slab');
  }
  await page.getByRole('button',{name:'复位',exact:true}).click();
  await page.getByRole('button',{name:'行政区划',exact:true}).click();
  render=await capture('desktop-districts');
  assert.ok(render.model.visibleLayers.includes('waiting'),'district overview retains the complete station');

  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'复位',exact:true}).click();
  await capture('mobile-overview');
  await page.evaluate(pose=>{window.__HUB_DEBUG__={pose};},closePose);
  await capture('mobile-overview-close');
  await page.evaluate(()=>{delete window.__HUB_DEBUG__;window.__HUB_TEST__.setView('waiting');});
  await capture('mobile-waiting');
  assert.deepEqual(errors,[]);
  await writeFile(`${out}/results.json`,JSON.stringify({url,errors,captures},null,2));
  console.log(`Hall floor checks passed: ${captures.length} captures, real wheel zoom, layer visibility and passenger support.`);
}finally{await browser.close();}
