import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const browser=await chromium.launch({channel:'chromium'});
try {
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 await page.goto('http://127.0.0.1:5188/app.html?qa=1');
 await page.waitForFunction(()=>window.__ARCHITECTURE_TEST__);
 const result=await page.evaluate(async()=>{
  const T=await import('/node_modules/three/build/three.module.js');
  const root=window.__ARCHITECTURE_TEST__.model;
  root.updateMatrixWorld(true);
  const floors=['interior-floor','waiting-deck','rail'].map(n=>root.getObjectByName(n));
  const ray=new T.Raycaster();
  const hits=(x,y,z,dy,distance)=>{
   ray.set(new T.Vector3(x,y,z),new T.Vector3(0,dy,0));ray.near=0;ray.far=distance;
   return ray.intersectObjects(floors,true).length;
  };
  const checks=[];
  for(const side of [-1,1])for(const z of [4,7,10].map(i=>-195+i*390/14)){
   checks.push({side,z,waitingHole:hits(side*68,20.1,z,-1,1.5),platformHole:hits(side*55,10.1,z,-1,3),waitingEdge:hits(side*68,20.1,z+3,-1,1.5),platformEdge:hits(side*55,10.1,z+3,-1,3),landing:hits(side*86,10.1,z,-1,.3)});
  }
  const obstacles=[...floors,root.getObjectByName('arrival'),root.getObjectByName('facade')];
  const sides=new Map();obstacles.forEach(n=>n.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material]){if(!sides.has(m))sides.set(m,m.side);m.side=T.DoubleSide;}}));
  const blocked=[];
  for(const side of [-1,1])for(const z of [4,7,10].map(i=>-195+i*390/14))for(const upper of [true,false])for(let d=.3;d<20;d+=.3){
   const drop=d<9?5*d/9:d<=11?5:5+5*(d-11)/9;
   const x=side*(65+(upper?d:-d)),y=(upper?20:10)-drop;
   ray.set(new T.Vector3(x,y+.1,z),new T.Vector3(0,1,0));ray.near=0;ray.far=1.9;
   if(ray.intersectObjects(obstacles,true).length)blocked.push({side,z,upper,d});
  }
  sides.forEach((side,m)=>{m.side=side;});
  return {checks,blocked,count:root.getObjectByName('circulation').children.length,metadata:root.getObjectByName('circulation').userData};
 });
 assert.equal(result.count,6);assert.equal(result.metadata.navigable,false);
 assert.deepEqual(result.blocked,[],'stair centerline headroom must not intersect floors or columns');
 for(const check of result.checks){assert.equal(check.waitingHole,0);assert.equal(check.platformHole,0);assert.ok(check.waitingEdge>0);assert.ok(check.platformEdge>0);assert.ok(check.landing>0);}
 await page.getByRole('button',{name:'候车大厅',exact:true}).click();
 await page.getByRole('combobox',{name:'内部空间'}).selectOption('connections');
 await page.waitForTimeout(900);
 const before=await page.locator('canvas').screenshot();
 await page.mouse.move(800,480);await page.mouse.down();await page.mouse.move(875,500,{steps:12});await page.mouse.up();await page.waitForTimeout(500);
 assert.notDeepEqual(before,await page.locator('canvas').screenshot());
 await page.getByRole('button',{name:'分层剖视',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.__ARCHITECTURE_TEST__.model.getObjectByName('circulation').visible),false);
 await mkdir('artifacts/circulation',{recursive:true});
 await writeFile('artifacts/circulation/results.json',JSON.stringify(result,null,2));
 console.log('Six connected assemblies: slab openings, surrounding floors, landing support, provenance and orbit verified.');
} finally {await browser.close();}
