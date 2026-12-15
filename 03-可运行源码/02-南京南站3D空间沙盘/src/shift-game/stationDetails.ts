import * as T from 'three';
import {MeshKit} from '../architecture/meshKit';
import {PLATFORM_Z,board} from '../finale/hubModel';

/** Construction repairs follow the retained model interfaces. No surveyed facility positions. */
export function addStationDetails(layers:Record<string,T.Group>){
  const stone=new T.MeshStandardMaterial({name:'Concrete',color:'#c7c2ac',roughness:.88});
  const trim=new T.MeshStandardMaterial({name:'DarkTrim',color:'#345452',roughness:.6,metalness:.15});
  const steel=new T.MeshStandardMaterial({name:'StainlessSteel',color:'#899d97',roughness:.55,metalness:.3});
  const light=new T.MeshStandardMaterial({name:'PlatformLight',color:'#f4e6bd',emissive:'#dac99e',emissiveIntensity:.18,roughness:.7});
  const waiting=new MeshKit('Waiting_OpeningHeaders'),rail=new MeshKit('Rail_OpeningHeaders'),arrival=new MeshKit('Arrival_OpeningHeaders'),metro=new MeshKit('Metro_LandingHeaders'),posts=new MeshKit('Connection_SupportFrames'),fixtures=new MeshKit('Platform_Fixtures');
  for(const side of [-1,1])for(const z of PLATFORM_Z.slice(1,-1)){
    // Fill only the entrance strip inside each original void. The adjoining slab is retained.
    waiting.box(stone,side*64.65,22.0,z,1.3,.8,4);
    waiting.box(stone,side*63.2,21.15,z,1.6,.9,4.8);
    for(const edge of [-1,1]){
      waiting.box(stone,side*71,21.35,z+edge*2.25,14,.5,.5);
      posts.box(stone,side*63.2,16.95,z+edge*2.8,.5,9.1,.5);
    }
    rail.box(stone,side*61.35,11.8,z,1.3,1.2,4);
    rail.box(stone,side*63,10.95,z,1.6,.5,4.8);
    for(const edge of [-1,1])posts.box(stone,side*65,5.4,z+edge*3,.45,10.8,.45);
  }
  for(const x of [-9,9])waiting.box(stone,x,22.0,-182.65,4.2,.8,1.3);
  for(const z of [-140,0,140])for(const side of [-1,1]){
    arrival.box(stone,side*4,-.4,z+11.5,4.2,.8,1);
    arrival.box(stone,side*4,-.9,z+12.5,5,.6,1);
  }
  // Upper end pads meet the station-hall slab, below the visible floor; no invented level numbers.
  for(const z of [-130,0,130])for(const x of [-11,11]){
    metro.box(stone,x,-6.55,z+12.5,4,.7,1);
    metro.box(trim,x,-6.9,z+13.45,4.8,.3,.4);
  }
  for(const z of [-319,-292,-265])for(const x of [-85,85]){
    metro.box(stone,x+12.5,-6.55,z,1,.7,3);
    metro.box(trim,x+13.45,-6.9,z,.4,.3,4);
  }
  // Repeated under-canopy fittings and functional boards, without unverified platform numbers.
  const sign=board('铁路站台','候车层下行 · 到达层下行');sign.name='Platform_FunctionalSign';sign.side=T.FrontSide;
  for(const z of [PLATFORM_Z[4],PLATFORM_Z[10]])for(const side of [-1,1]){
    for(const face of [0,Math.PI])fixtures.add(new T.PlaneGeometry(8,1.6),sign,[side*105,15.3,z+2.8],[0,(side<0?-Math.PI/2:Math.PI/2)+face,0]);
    fixtures.pole(steel,side*105,13.45,z+2.8,.09,2.1);
    for(const x of [165,240]){
      fixtures.pole(steel,side*x,27.3,z,.045,1.95);
      fixtures.box(light,side*x,26.3,z,4,.14,.5);
      fixtures.box(trim,side*x,26.45,z,4.2,.12,.6);
    }
    for(const x of [182,193]){
      fixtures.box(steel,side*x,12.94,z+2.6,3.4,.12,.7);
      fixtures.box(steel,side*x,13.35,z+2.95,3.4,.7,.12);
      for(const dx of [-1.3,1.3])fixtures.box(trim,side*x+dx,12.65,z+2.6,.09,.5,.5);
    }
  }
  for(const [id,kit]of [['waiting',waiting],['rail',rail],['arrival',arrival],['metro',metro],['connections',posts],['rail',fixtures]] as const){const group=kit.finish();group.userData={teachingConstruction:true,surveyed:false,reason:'Repair retained stair/slab interfaces and add illustrative functional fixtures; coordinates remain model references.'};layers[id].add(group);}
}
