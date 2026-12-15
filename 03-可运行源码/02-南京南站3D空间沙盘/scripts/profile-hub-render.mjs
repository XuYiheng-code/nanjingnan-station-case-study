import {chromium} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({channel:'chromium'});
const page=await browser.newPage({viewport:{width:1600,height:1000},deviceScaleFactor:1.5});
const rows=[];
try{
 await page.goto('http://127.0.0.1:5188/app.html?view=finale&qa=1');
 await page.locator('.hub-app[data-ready=true]').waitFor({timeout:60000});
 await page.evaluate(()=>window.__HUB_TEST__.setView('waiting'));
 for(const [name,flags] of Object.entries({full:{},noAO:{noAO:true},noShadows:{noShadows:true},raw:{raw:true},rawNoShadows:{raw:true,noShadows:true}})){
  await page.evaluate(flags=>{window.__HUB_DEBUG__=flags;},flags);await page.waitForTimeout(3500);
  rows.push({name,...await page.evaluate(()=>{const r=window.__HUB_RENDER__;return{fps:r.fps,calls:r.calls,triangles:r.triangles};})});
 }
 const geometries=await page.evaluate(async()=>{
  const {createHubModel}=await import('/src/finale/hubModel.ts');
  const {disposeModel}=await import('/src/architecture/meshKit.ts');
  const model=createHubModel(),rows=[];model.root.traverse(o=>{if(o.isMesh)rows.push({name:o.name,triangles:(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.count??1)});});
  disposeModel(model.root);return rows.sort((a,b)=>b.triangles-a.triangles).slice(0,12);
 });
 await writeFile('artifacts/hub-survey/render-profile.json',JSON.stringify({rows,geometries},null,2));console.log({rows,geometries});
}finally{await browser.close();}
