import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({channel:'chromium'});
const page=await browser.newPage();
try{
  await page.goto('http://127.0.0.1:5188/app.html?view=finale');
  await page.locator('.hub-app[data-ready=true]').waitFor({timeout:60000});
  const result=await page.evaluate(async()=>{
    const {createHubModel}=await import('/src/finale/hubModel.ts');
    const {PARKING}=await import('/src/finale/transportData.ts');
    const {disposeModel}=await import('/src/architecture/meshKit.ts');
    const T=await import('/node_modules/three/build/three.module.js');
    const model=createHubModel();model.root.updateMatrixWorld(true);
    const ray=new T.Raycaster();
    function hits(name,a,b){
      const start=new T.Vector3(...a),end=new T.Vector3(...b),direction=end.clone().sub(start),length=direction.length();
      ray.set(start,direction.normalize());ray.far=length;
      return ray.intersectObject(model.root.getObjectByName(name),true).map(h=>({name:h.object.name,distance:h.distance}));
    }
    const junctionHits=['Walkway_P6','Walkway_P7'].flatMap(name=>hits(name,[0,-5.12,216],[0,-5.12,232]));
    const fork=new T.CatmullRomCurve3(PARKING[0].entrances[0].points.map(p=>new T.Vector3(...p)),false,'centripetal');
    const forkHits=[];
    for(let i=0;i<40;i++){
      const a=fork.getPoint(i/40),b=fork.getPoint((i+1)/40);a.y+=.5;b.y+=.5;
      forkHits.push(...hits('Entrances_P2',a.toArray(),b.toArray()));
    }
    const coveredRamps=[];
    for(const p of PARKING.filter(p=>p.level==='underground'))for(const e of p.entrances){
      const curve=new T.CatmullRomCurve3(e.points.map(v=>new T.Vector3(...v)),false,'centripetal');
      for(let i=1;i<12;i++){
        const v=curve.getPoint(i/12);if(v.y>-.8)continue;
        const blocked=hits('site',[v.x,.5,v.z],[v.x,v.y+.2,v.z]);
        if(blocked.length)coveredRamps.push({parking:p.id,entrance:e.id,at:v.toArray(),blocked});
      }
    }
    const groups=['Metro_Main_Platforms','Metro_North_Platforms'].map(name=>({name,...model.root.getObjectByName(name).userData}));
    const photo=model.root.getObjectByName('PhotoWaitingDetails');
    const photoEx=model.root.getObjectByName('PhotoExterior');
    const shopBlocked=[];
    for(const side of [-1,1])for(let i=1;i<14;i++){
      const z=-195+i*390/14;
      shopBlocked.push(...hits('PhotoHallCommercialFronts',[side*62,24,z],[side*78,24,z]));
    }
    // Probe the two openings beside each door's central curtain-wall mullion.
    const southDoor=[-60,-30,0,30,60].flatMap(center=>[-2,2].flatMap(dx=>hits('PhotoFacadeShell',[center+dx,24,220],[center+dx,24,200])));
    const floor=hits('WaitingSlab',[0,24,207],[0,21,207]);
    const floorCoverage=[-55,-25,0,25,55].flatMap(x=>[-170,-90,0,90,170,207].map(z=>({x,z,hits:hits('WaitingSlab',[x,24,z],[x,21,z])})));
    const photoState={exterior:!!photoEx,interior:!!photo,legacyCeiling:!!model.root.getObjectByName('interior-ceiling'),oldFacade:!!model.root.getObjectByName('facade'),stationName:!!model.root.getObjectByName('facade_StationName')};
    disposeModel(model.root);
    return {junctionHits,forkHits,coveredRamps,groups,shopBlocked,southDoor,floor,floorCoverage,photoState};
  });
  assert.deepEqual(result.junctionHits,[],'P6/P7 pedestrian T junction clear of rails');
  assert.deepEqual(result.forkHits,[],'P1 branch clear of P2 ramp barrier');
  assert.deepEqual(result.coveredRamps,[],'descending ramps have ground slab apertures');
  assert.deepEqual(result.groups.map(g=>[g.platformCount,g.trackCount]),[[2,4],[3,4]]);
  assert.deepEqual(result.shopBlocked,[],'new commercial frontage does not block schematic platform access');
  assert.deepEqual(result.southDoor,[],'south portal openings beside the mullions remain clear');
  assert.ok(result.floor.length,'south entrance has waiting floor, not exposed railway');
  assert.deepEqual(result.floorCoverage.filter(point=>!point.hits.length),[],'waiting aisles have a continuous floor across the hall');
  assert.deepEqual(result.photoState,{exterior:true,interior:true,legacyCeiling:false,oldFacade:false,stationName:true},'replacement has no duplicate facade or ceiling');
  await writeFile('artifacts/hub-transport/geometry-results.json',JSON.stringify(result,null,2));
  console.log('Focused geometry checks passed: transport junctions, photo replacements and entrance clearances.');
}finally{await browser.close();}
