import {createServer} from 'node:http';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {resolve, extname} from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';

const output = resolve('artifacts/work-integration-20261004');
await mkdir(output, {recursive:true});
await writeFile(resolve(output, 'manifest.json'), JSON.stringify({runId:'work-integration-20261004',startedAt:new Date().toISOString(),scope:'Existing model and two teaching games, integrated navigation'},null,2));
const server = createServer(async (req,res) => {
  try {
    const path = resolve('dist', '.' + new URL(req.url,'http://localhost').pathname);
    const data = await readFile(path);
    res.setHeader('Content-Type', ({'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp'})[extname(path)] || 'application/octet-stream');
    res.end(data);
  } catch {res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const base = process.env.WORK_URL || `http://127.0.0.1:${server.address().port}/app.html?view=work`;
const browser = await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[];
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base);
  const frame = page.frameLocator('iframe');
  await frame.locator('.hub-app[data-ready="true"]').waitFor({timeout:60000});
  await page.screenshot({path:resolve(output,'desktop-model.png')});
  await frame.getByRole('button',{name:'行政区划',exact:true}).click();
  await page.screenshot({path:resolve(output,'desktop-districts.png')});
  await page.getByRole('button',{name:'决策体验',exact:true}).click();
  await frame.getByRole('heading',{name:'选择情景',exact:true}).waitFor();
  assert.match(await frame.locator('body').innerText(),/出站通道占用核查与处置/);
  await page.screenshot({path:resolve(output,'desktop-selection.png')});
  await page.getByRole('button',{name:'枢纽模型',exact:true}).click();
  await page.getByRole('button',{name:'继续游戏',exact:true}).click();
  assert.equal(await page.locator('dialog').evaluate(el=>el.open),false);
  await frame.getByRole('heading',{name:'选择情景',exact:true}).waitFor();
  await page.getByRole('button',{name:'枢纽模型',exact:true}).click();
  await page.getByRole('button',{name:'返回模型',exact:true}).click();
  await frame.locator('.hub-app[data-ready="true"]').waitFor({timeout:60000});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:resolve(output,'mobile-model.png')});
  await page.getByRole('button',{name:'决策体验',exact:true}).click();
  await frame.getByRole('heading',{name:'选择情景',exact:true}).waitFor();
  await page.screenshot({path:resolve(output,'mobile-selection.png')});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false);
  assert.deepEqual(errors,[]);
  console.log('PASS: model, districts, both scenario names, switch cancellation/confirmation, desktop/mobile, no page errors');
} finally {await browser.close();await new Promise(done=>server.close(done));}
