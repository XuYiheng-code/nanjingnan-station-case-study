import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
const out='artifacts/hub-survey';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chromium'});
const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1.5});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 await page.goto('http://127.0.0.1:5188/app.html?view=finale&qa=1');
 await page.locator('.hub-app[data-ready=true]').waitFor({timeout:60000});
 await page.waitForTimeout(2500);
 for(const [name,flags] of Object.entries({default:{},raw:{raw:true},noAO:{noAO:true},noShadow:{noShadows:true}})){
  await page.evaluate(({flags,near})=>{window.__HUB_DEBUG__={pose:[[360,700,800],[310,0,80]],near,...flags};},{flags,near:Number(process.env.NEAR)||undefined});
  await page.waitForTimeout(1000);await page.screenshot({path:`${out}/${process.env.PREFIX||'before'}-${name}.png`});
 }
 await writeFile(`${out}/${process.env.PREFIX||'before'}-probe.json`,JSON.stringify({errors,render:await page.evaluate(()=>window.__HUB_RENDER__)},null,2));
 console.log({errors});
}finally{await browser.close();}
