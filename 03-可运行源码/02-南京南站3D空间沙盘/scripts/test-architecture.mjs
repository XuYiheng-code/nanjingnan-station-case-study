import { chromium } from '@playwright/test';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';

const out='artifacts/architecture';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chromium'});
const context=await browser.newContext({viewport:{width:1440,height:900},recordVideo:{dir:out,size:{width:1440,height:900}}});
const page=await context.newPage();const errors=[],checks=[],captures=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
async function capture(name){
 await page.waitForTimeout(1100);await page.screenshot({path:`${out}/${name}.png`});
 const pixels=PNG.sync.read(await page.locator('canvas').screenshot());const colors=new Set();
 for(let i=0;i<pixels.data.length;i+=64)colors.add(`${pixels.data[i]>>4},${pixels.data[i+1]>>4},${pixels.data[i+2]>>4}`);
 assert.ok(colors.size>20,`nonblank ${name}`);
 captures.push({name,colors:colors.size,diagnostics:await page.evaluate(()=>window.__THREE_GAME_DIAGNOSTICS__)});
}
try {
 await page.goto(process.env.ARCH_URL||'http://127.0.0.1:5188/app.html?qa=1');
 await page.waitForFunction(()=>window.__ARCHITECTURE_TEST__&&window.__THREE_GAME_DIAGNOSTICS__);
 await capture('desktop-exterior');
 const before=await page.locator('canvas').screenshot();await page.mouse.move(780,440);await page.mouse.down();await page.mouse.move(950,460,{steps:20});await page.mouse.up();await page.waitForTimeout(500);assert.notDeepEqual(before,await page.locator('canvas').screenshot());checks.push('orbit changes rendered scene');
 await page.getByRole('button',{name:'重置视角',exact:true}).click();
 await page.getByRole('button',{name:'候车大厅',exact:true}).click();await capture('desktop-hall');
 await page.getByRole('button',{name:'分层剖视',exact:true}).click();await capture('desktop-section');
 const state=await page.evaluate(()=>{const m=window.__ARCHITECTURE_TEST__.model;return{roof:m.getObjectByName('roof').visible,waiting:m.getObjectByName('interior').position.y,rail:m.getObjectByName('rail').position.y};});
 assert.equal(state.roof,false);assert.ok(state.waiting>state.rail);checks.push('section separates floors and removes roof');
 await page.getByRole('checkbox',{name:/高架候车大厅/}).uncheck();assert.equal(await page.evaluate(()=>window.__ARCHITECTURE_TEST__.model.getObjectByName('interior').visible),false);await page.getByRole('checkbox',{name:/高架候车大厅/}).check();checks.push('layer visibility toggles');
 await page.getByRole('button',{name:'资料与精度',exact:true}).click();await page.getByRole('dialog').waitFor();assert.ok(await page.getByRole('dialog').getByRole('link').count()>=6);await page.keyboard.press('Escape');checks.push('evidence dialog and keyboard dismissal');
 const dl=page.waitForEvent('download');await page.getByRole('button',{name:'导出 GLB',exact:true}).click();await(await dl).saveAs(`${out}/nanjing-south-evidence-model.glb`);
 const glb=await readFile(`${out}/nanjing-south-evidence-model.glb`);assert.equal(glb.toString('ascii',0,4),'glTF');assert.equal(glb.readUInt32LE(4),2);
 const json=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));const nodes=json.nodes||[];
 for(const name of ['roof','facade','interior','rail','arrival','underground','context']){const n=nodes.find(n=>n.name===name);assert.ok(n,`GLB layer ${name}`);assert.ok(!n.translation||n.translation[1]===0,'export is not exploded');}
 assert.ok(nodes.find(n=>n.name==='NanjingSouth_EvidenceReconstruction')?.extras?.sources);checks.push('GLB export contains assembled layers and source metadata');
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'站房外观',exact:true}).click();await capture('mobile-exterior');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.getByRole('button',{name:'候车大厅',exact:true}).click();await capture('mobile-hall');checks.push('mobile exterior and hall layouts');
 await page.goto(pathToFileURL(`${process.cwd()}/index.html`).href+'?qa=1');await page.waitForFunction(()=>window.__ARCHITECTURE_TEST__&&window.__THREE_GAME_DIAGNOSTICS__);checks.push('standalone architecture loads');
 assert.deepEqual(errors,[]);await writeFile(`${out}/results.json`,JSON.stringify({checks,errors,captures,glbBytes:glb.length},null,2));console.log(JSON.stringify({checks,errors,glbBytes:glb.length},null,2));
}catch(e){await page.screenshot({path:`${out}/failure.png`});throw e;}finally{await context.close();await page.video().saveAs(`${out}/inspection.webm`);await browser.close();}
