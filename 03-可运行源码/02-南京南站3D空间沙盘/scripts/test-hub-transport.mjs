import {chromium} from '@playwright/test';
import {PNG} from 'pngjs';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';

const out='artifacts/hub-transport';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chromium'});
const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[],captures=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
async function capture(name){
  await page.waitForTimeout(1700);
  await page.screenshot({path:`${out}/${name}.png`});
  const png=PNG.sync.read(await page.locator('canvas').screenshot()),colors=new Set();
  let min=255,max=0;
  for(let i=0;i<png.data.length;i+=32){const [r,g,b]=png.data.subarray(i,i+3);colors.add(`${r>>4},${g>>4},${b>>4}`);const l=(r+g+b)/3;min=Math.min(min,l);max=Math.max(max,l);}
  assert.ok(colors.size>30,`${name}: nonblank canvas`);
  assert.ok(max-min>70,`${name}: visible contrast`);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${name}: no horizontal overflow`);
  captures.push({name,colors:colors.size,contrast:max-min,state:await page.evaluate(()=>window.__HUB_TEST__.getState()),render:await page.evaluate(()=>window.__HUB_RENDER__)});
}
try{
  await page.goto(process.env.HUB_URL||'http://127.0.0.1:5188/app.html?view=finale&qa=1');
  await page.locator('.hub-app[data-ready=true]').waitFor({timeout:60000});
  await page.waitForTimeout(1500);
  const model=await page.evaluate(()=>window.__HUB_RENDER__.model);
  assert.equal(model.parking.length,8);
  assert.deepEqual(model.parking.filter(p=>p.level==='surface').map(p=>p.id),['P1','P3','P8']);
  assert.deepEqual(model.metroLines.map(l=>l.id),['1','3','S1','S3']);
  assert.equal(model.metroGroups.main.verifiedElevation,null);
  assert.equal(model.metroGroups.north.verifiedElevation,null);
  for(const p of model.parking){
    assert.equal(p.verifiedGeometry,false);
    const b=p.bounds;
    assert.equal(b.displayY<0,p.level==='underground');
    for(const e of p.entrances){
      const endpoint=e.points[e.role==='exit'?0:e.points.length-1];
      assert.ok(Math.abs(endpoint[0]-b.x)<=b.width/2+1,`${p.id}: road meets floor x`);
      assert.ok(Math.abs(endpoint[2]-b.z)<=b.depth/2+1,`${p.id}: road meets floor z`);
      assert.ok(Math.abs(endpoint[1]-b.displayY)<.15,`${p.id}: road meets floor elevation`);
    }
  }
  const [p1,p2]=model.parking;
  assert.deepEqual(p1.entrances[0].points[0],p2.entrances[0].points[0],'P1/P2 common fork');
  assert.ok(p1.entrances[0].points[1][2]<p2.entrances[0].points[1][2],'left/right fork relative to eastbound shared approach');
  assert.ok(model.parking[7].walkway.some(p=>p[1]>4),'P8 pedestrian bridge exists');
  await page.getByRole('button',{name:'P 停车',exact:true}).click();
  await page.getByRole('button',{name:'整体',exact:true}).click();
  await capture('desktop-parking-network');
  for(const id of model.parking.map(p=>p.id)){
    await page.getByRole('group',{name:'选择停车场'}).getByRole('button',{name:new RegExp(`^${id} `)}).click();
    assert.equal((await page.evaluate(()=>window.__HUB_TEST__.getState())).parkingId,id);
    await page.getByRole('button',{name:'设施',exact:true}).click();
    await capture(`desktop-${id}`);
  }
  await page.getByRole('button',{name:'出入口',exact:true}).click();await capture('desktop-P8-bridge-access');
  await page.getByRole('tab',{name:'地铁',exact:true}).click();
  await page.getByRole('button',{name:'整体',exact:true}).click();
  await capture('desktop-metro-network');
  for(const [id,name] of [['1','1号线'],['3','3号线'],['S1','S1机场线'],['S3','S3宁和线']]){
    await page.getByRole('group',{name:'选择地铁线路'}).getByRole('button',{name,exact:true}).click();
    assert.equal((await page.evaluate(()=>window.__HUB_TEST__.getState())).metroId,id);
    await page.evaluate(()=>window.__HUB_TEST__.setView('metro'));
    await capture(`desktop-metro-${id}`);
  }
  await page.getByRole('button',{name:'站厅',exact:true}).click();await capture('desktop-north-concourse');
  await page.evaluate(()=>{window.__HUB_TEST__.setTransportFocus('facility');window.__HUB_TEST__.selectParking('P2');});
  await capture('desktop-P2-interior');
  assert.equal(await page.getByRole('button',{name:/决策情景/}).count(),0,'decision module remains hidden for this presentation');
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>{window.__HUB_TEST__.setView('parking');window.__HUB_TEST__.setTransportFocus('network');});
  if(await page.locator('.hub-transport').getAttribute('open')!==null)await page.locator('.hub-transport > summary').click();
  await capture('mobile-parking-network');
  await page.locator('.hub-transport > summary').click();
  await capture('mobile-parking-panel');
  const overlaps=await page.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect();
    const panel=rect('.hub-transport'),floors=rect('.hub-levels'),header=rect('.hub-header');
    return {panelAboveFloors:panel.bottom<=floors.top+1,panelBelowHeader:panel.top>header.bottom,canvasAvailable:panel.top-header.bottom};
  });
  assert.ok(overlaps.panelAboveFloors&&overlaps.panelBelowHeader&&overlaps.canvasAvailable>180,'mobile leaves a usable scene between toolbar and panel');
  await page.getByRole('tab',{name:'地铁',exact:true}).click();
  await page.locator('.hub-transport > summary').click();await capture('mobile-metro-network');
  await page.evaluate(()=>window.__HUB_TEST__.reset());await capture('mobile-overview');
  assert.deepEqual(errors,[]);
  await writeFile(`${out}/results.json`,JSON.stringify({url:page.url(),errors,overlaps,captures},null,2));
  console.log(`Transport QA passed: ${captures.length} captures, eight facilities and four lines, no browser errors.`);
}finally{await browser.close();}
