import {chromium} from '@playwright/test';
import {PNG} from 'pngjs';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const out='artifacts/hub-survey/final';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chromium'});
const page=await browser.newPage({viewport:{width:1600,height:1000},deviceScaleFactor:1.5});
const errors=[],captures=[];page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
async function capture(name){
 await page.waitForTimeout(1600);await page.screenshot({path:`${out}/${name}.png`});
 const png=PNG.sync.read(await page.locator('canvas').screenshot()),counts=new Map();
 let min=255,max=0,edges=0,n=0;
 for(let y=0;y<png.height;y+=4)for(let x=0;x<png.width;x+=4){
  const i=(y*png.width+x)*4,[r,g,b]=png.data.subarray(i,i+3),l=(r+g+b)/3;
  min=Math.min(min,l);max=Math.max(max,l);const key=`${r>>4},${g>>4},${b>>4}`;counts.set(key,(counts.get(key)||0)+1);n++;
  if(x+4<png.width&&Math.abs(l-(png.data[i+16]+png.data[i+17]+png.data[i+18])/3)>15)edges++;
 }
 const probabilities=[...counts.values()].map(c=>c/n);
 const metrics={colors:counts.size,contrast:max-min,entropy:-probabilities.reduce((s,p)=>s+p*Math.log2(p),0),edgeDensity:edges/n,dominantColorShare:Math.max(...probabilities)};
 assert.ok(metrics.colors>35&&metrics.contrast>75,`${name}: detailed, nonblank canvas`);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${name}: no horizontal overflow`);
 captures.push({name,metrics,render:await page.evaluate(()=>{const r=window.__HUB_RENDER__;return {view:r.view,fps:r.fps,calls:r.calls,triangles:r.triangles,geometries:r.geometries,textures:r.textures,depth:r.depth,camera:r.camera};})});
}
try{
 await page.goto('http://127.0.0.1:5188/app.html?view=finale&qa=1');
 await page.locator('.hub-app[data-ready=true]').waitFor({timeout:60000});await page.waitForTimeout(2000);
 await page.getByRole('button',{name:'暂停运行',exact:true}).click();
 await capture('desktop-overview');
 // Reproduce the user's distant inspection after starting with the hall's close near plane.
 await page.evaluate(()=>{window.__HUB_TEST__.setView('waiting');});await page.waitForTimeout(1000);
 await page.evaluate(()=>{window.__HUB_DEBUG__={pose:[[360,700,800],[310,0,80]]};});
 await capture('desktop-hall-orbit-out');
 assert.ok((await page.evaluate(()=>window.__HUB_RENDER__.depth.near))>10,'near plane adapts outside the hall');
 await page.evaluate(()=>{window.__HUB_TEST__.setView('overview');window.__HUB_DEBUG__={pose:[[500,2800,2600],[300,0,80]]};});
 await capture('desktop-far-surface');
 assert.ok((await page.evaluate(()=>window.__HUB_RENDER__.depth.near))>40,'distant surface precision retained');
 await page.evaluate(()=>{delete window.__HUB_DEBUG__;});
 for(const point of ['south-facade','south-entry']){await page.getByLabel('建筑观察点').selectOption(point);await capture(`desktop-${point}`);}
 await page.evaluate(()=>window.__HUB_TEST__.setView('waiting'));await capture('desktop-waiting');
 await page.getByLabel('建筑观察点').selectOption('waiting-side');await capture('desktop-waiting-side');
 await page.getByRole('button',{name:'主体分工',exact:true}).click();
 await page.getByLabel('职责对象',{exact:true}).selectOption('coach');
 await page.locator('.hub-object-evidence summary').click();await capture('desktop-object-evidence');
 await page.getByRole('button',{name:'说明与来源',exact:true}).click();
 await page.getByLabel('查找核验对象').fill('P8');
 await page.locator('[data-evidence-id=P8] summary').click();
 assert.ok((await page.locator('[data-evidence-id=P8]').innerText()).includes('核验材料'));
 await capture('desktop-location-ledger');await page.keyboard.press('Escape');
 const coverage=await page.evaluate(async()=>{
  const {LOCATION_EVIDENCE}=await import('/src/finale/locationEvidence.ts');
  const {GOVERNANCE_SPACES}=await import('/src/finale/governanceData.ts');
  return {ids:LOCATION_EVIDENCE.map(x=>x.id),spaces:GOVERNANCE_SPACES.map(x=>x.id),incomplete:LOCATION_EVIDENCE.filter(x=>!x.source.length||!x.missing.length||!x.nextEvidence).map(x=>x.id)};
 });
 assert.equal(coverage.ids.length,new Set(coverage.ids).size,'unique evidence entries');
 assert.deepEqual(coverage.spaces.filter(id=>!coverage.ids.includes(id)),[],'every governance object covered');
 for(const id of ['administrative-boundaries','rail-gates','vertical-connections'])assert.ok(coverage.ids.includes(id));
 assert.deepEqual(coverage.incomplete,[],'no unsubstantiated completion statuses');
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'复位',exact:true}).click();await capture('mobile-overview');
 await page.getByLabel('建筑观察点').selectOption('south-facade');await capture('mobile-facade');
 await page.evaluate(()=>window.__HUB_TEST__.setView('waiting'));await capture('mobile-waiting');
 await page.getByRole('button',{name:'说明与来源',exact:true}).click();
 await page.getByLabel('查找核验对象').fill('检票');await page.locator('[data-evidence-id=rail-gates] summary').click();
 await page.locator('[data-evidence-id=rail-gates]').scrollIntoViewIfNeeded();await capture('mobile-ledger');
 await page.keyboard.press('Escape');
 assert.deepEqual(errors,[]);
 await writeFile(`${out}/results.json`,JSON.stringify({errors,coverage,captures},null,2));
 console.log(`Survey checks passed: ${captures.length} captures, ${coverage.ids.length} evidence records.`);
}finally{await browser.close();}
