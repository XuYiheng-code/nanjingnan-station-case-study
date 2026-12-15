import { chromium } from '@playwright/test';
import { mkdir,writeFile,readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
const out='artifacts/interior-details';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chromium'}),page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[],captures=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
try{
 await page.goto('http://127.0.0.1:5188/app.html?qa=1');await page.getByRole('button',{name:'候车大厅',exact:true}).click();
 for(const size of [{width:1440,height:900},{width:390,height:844}]){
  await page.setViewportSize(size);
  for(const detail of ['gates','connections','arrival','garage','metro']){
   await page.getByRole('combobox',{name:'内部空间'}).selectOption(detail);await page.waitForTimeout(1300);
   const name=`${size.width}-${detail}`;await page.screenshot({path:`${out}/${name}.png`});
   const png=PNG.sync.read(await page.locator('canvas').screenshot()),colors=new Set();
   for(let i=0;i<png.data.length;i+=64)colors.add(`${png.data[i]>>4},${png.data[i+1]>>4},${png.data[i+2]>>4}`);
   assert.ok(colors.size>20);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   captures.push({name,colors:colors.size,metrics:await page.evaluate(()=>window.__THREE_GAME_DIAGNOSTICS__)});
  }
 }
 const states=await page.evaluate(()=>{const root=window.__ARCHITECTURE_TEST__.model;return {zones:root.getObjectByName('waiting-facilities').children.length,study:root.getObjectByName('interior-studies').visible,main:root.getObjectByName('interior').visible};});
 assert.equal(states.zones,6);assert.equal(states.study,true);assert.equal(states.main,false);
 await page.getByRole('button',{name:'站房外观',exact:true}).click();assert.equal(await page.evaluate(()=>window.__ARCHITECTURE_TEST__.model.getObjectByName('interior-studies').visible),false);
 const dl=page.waitForEvent('download');await page.getByRole('button',{name:'导出 GLB',exact:true}).click();await(await dl).saveAs(`${out}/station-with-gates.glb`);
 const glb=await readFile(`${out}/station-with-gates.glb`);const json=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
 assert.ok(json.nodes.some(n=>n.name==='waiting-facilities'));assert.ok(json.nodes.some(n=>n.name==='circulation'));assert.ok(!json.nodes.some(n=>n.name==='interior-studies'));
 assert.deepEqual(errors,[]);await writeFile(`${out}/results.json`,JSON.stringify({captures,errors,checks:['six gate zones','eight nonblank views','study isolation','GLB includes gates and excludes unregistered studies']},null,2));console.log('Interior detail checks passed');
}finally{await browser.close();}
