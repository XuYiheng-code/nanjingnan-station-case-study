import * as T from 'three';
import { MeshKit } from './meshKit';
import { BUILDING_EVIDENCE, BUILDING_SPEC as S } from './buildingSpec';
import { createInterior } from './interior';
import { createCirculation, slabWithOpenings, waitingOpenings, platformOpenings } from './circulation';
export { slabWithOpenings, waitingOpenings } from './circulation';

export const BUILDING_LAYERS = [
  {id:'roof',label:'主屋盖与檐口',grade:'形态校核',explode:0},
  {id:'facade',label:'南北立面与幕墙',grade:'形态校核',explode:0},
  {id:'interior',label:'高架候车大厅',grade:'布局示意',explode:64},
  {id:'rail',label:'站台与东西雨棚',grade:'间距示意',explode:34},
  {id:'arrival',label:'地面出站换乘',grade:'边界待核',explode:0},
  {id:'underground',label:'地下功能层',grade:'关系示意',explode:-28},
  {id:'context',label:'广场与落客平台',grade:'位置示意',explode:0},
] as const;
export type BuildingLayer=typeof BUILDING_LAYERS[number]['id'];

function material(name:string,color:string,roughness=0.75,metalness=0){const m=new T.MeshStandardMaterial({color,roughness,metalness});m.name=name;return m;}
function sign(text:string){
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=192;const ctx=canvas.getContext('2d')!;
 ctx.fillStyle='#9d2422';ctx.textAlign='center';ctx.font='bold 134px "STSong", "Songti SC", serif';ctx.fillText(text,512,140,970);
 const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;const m=new T.MeshBasicMaterial({map:t,transparent:true,alphaTest:0.1,side:T.DoubleSide});m.name='StationName';return m;
}

/** Cross-section of a shallow, raised central roof with wide low eaves. */
function roofHeight(x:number,z:number){
 const a=Math.abs(x),central=T.MathUtils.clamp((190-Math.abs(z))/20,0,1);
 const side=48-Math.max(0,a-34)*0.082+Math.pow(a/105.325,12)*1.4;
 return side+(a<30?7.2:a<34?(34-a)*1.8:0)*central;
}
function roofSurface(){
 const xs=[-105.325,-95,-75,-55,-34,-30,-15,-12.4,0,12.4,15,30,34,55,75,95,105.325],positions:number[]=[],uv:number[]=[],indices:number[]=[];
 const zs=[...new Set([...Array.from({length:33},(_,j)=>-225.6+j*451.2/32),...[-112,0,112].flatMap(z=>[z-23.4,z+23.4])])].sort((a,b)=>a-b);
 for(const z of zs)for(const x of xs){positions.push(x,roofHeight(x,z),z);uv.push((x+105.325)/210.65,(z+225.6)/451.2);}
 for(let j=0;j<zs.length-1;j++)for(let i=0;i<xs.length-1;i++){
  const x=(xs[i]+xs[i+1])/2,z=(zs[j]+zs[j+1])/2;
  if(Math.abs(x)<12.4&&[-112,0,112].some(c=>Math.abs(z-c)<23.4))continue;
  const a=j*xs.length+i,b=a+xs.length;indices.push(a,b,a+1,a+1,b,b+1);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();return g;
}

export function createStationArchitecture(){
 const root=new T.Group();root.name='NanjingSouth_EvidenceReconstruction';root.userData={spec:S,sources:BUILDING_EVIDENCE,version:'2026-09-08-reconstruction-1'};
 const stone=material('PaleStone','#c9c6bc'),white=material('IvoryMetal','#dedfd8',0.45,0.3),dark=material('Recess','#283b3e'),steel=material('Steel','#808a8a',0.4,0.55),gold=material('RoofMetal','#a79965',0.55,0.45),terracotta=material('Terracotta','#7d6249'),glass=material('Glazing','#5c777f',0.2,0.5),seam=material('RoofSeams','#827b5d',0.6,0.4),paving=material('Paving','#acb0ae'),asphalt=material('Asphalt','#535c60'),grass=material('Planting','#627c60');
 gold.side=T.DoubleSide;
 const add=(kit:MeshKit,status:string)=>{const g=kit.finish();g.userData={evidence:status,estimatedFields:'Component positions, sections and spacing unless explicitly sourced in root metadata.'};root.add(g);return g;};
 const facade=new MeshKit('facade');
 // Side glazing is kept as a surface, never a solid box that fills the hall.
 for(const x of [-78,78]){
  facade.box(glass,x,32.5,0,0.3,25,405);
  for(let z=-198;z<=198;z+=9)facade.box(white,x,32.5,z,0.8,25,0.38);
  for(const y of [20,27,34,41,45])facade.box(steel,x,y,0,0.6,0.17,405);
 }
 const stationSign=sign('南 京 南 站');
 for(const face of [-1,1]){
  const z=face*208.5;
  facade.box(glass,0,32.5,z,156,25,0.25);
  for(const x of [-59,-30,30,59]){
   facade.box(terracotta,x,33,z+face*0.45,23,26,1.1);
   for(let y=22;y<46;y+=0.72)facade.box(seam,x,y,z+face*1.08,22.8,0.12,0.15);
  }
  const bracketXs=face===1?[-73,-52,-31,-10,10,31,52,73]:[-73,-44,-15,15,44,73];
  for(const x of bracketXs){
   facade.box(terracotta,x,32,z+face*1.4,1.7,24,2);
   // Layered abstract brackets follow visible eave articulation, not timber joinery claims.
   for(let level=0;level<6;level++){
    const width=3.2+level*1.55,depth=4+level*1.35,y=43+level*0.7;
    for(const offset of [-1,1]){
     facade.box(terracotta,x+offset*(width/2-0.4),y,z+face*3,width>4?0.8:0.6,0.55,depth);
     facade.box(terracotta,x,y+0.28,z+face*3+offset*(depth/2-0.4),width,0.55,0.8);
    }
   }
  }
  for(const x of [-70,-40,0,40,70]){facade.box(dark,x,23,z+face*1.15,13,5.6,0.3);for(let xx=-5;xx<=5;xx+=2.5)facade.box(steel,x+xx,23,z+face*1.35,0.1,5.6,0.12);}
  facade.add(new T.PlaneGeometry(62,9),stationSign,[0,50,z+face*14],[-face*0.5,face>0?0:Math.PI,0]);
 }
 add(facade,'SEU site record + exterior photo form; detail proportions estimated');
 const roof=new MeshKit('roof');roof.add(roofSurface(),gold);
 for(let x=-104;x<=104;x+=2){for(let z=-225.6;z<225.6;z+=14.1){
  if(Math.abs(x)<13&&[-112,0,112].some(c=>Math.abs(z+7.05-c)<31))continue;
  roof.beam(seam,[x,roofHeight(x,z)+0.06,z],[x,roofHeight(x,Math.min(z+14.1,225.6))+0.06,Math.min(z+14.1,225.6)],0.055);
 }}
 for(const face of [-1,1])for(let x=-104;x<104;x+=2)roof.beam(terracotta,[x,roofHeight(x,face*225.6)-0.3,face*225.6],[x+2,roofHeight(x+2,face*225.6)-0.3,face*225.6],0.5);
 for(const x of [-105.325,105.325])roof.box(terracotta,x,roofHeight(x,0)-0.5,0,0.8,1,451.2);
 const skylight=material('SkylightGlass','#a5c7d1',0.18,0.15);skylight.transparent=true;skylight.opacity=0.4;skylight.side=T.DoubleSide;skylight.depthWrite=false;
 for(const z of [-112,0,112]){
  for(const x of [-12.8,12.8])roof.box(steel,x,55.35,z,0.8,0.28,48);
  for(const dz of [-23.8,23.8])roof.box(steel,0,55.35,z+dz,24.8,0.28,0.8);
  roof.box(skylight,0,55.55,z,24.8,0.18,46.8);
  for(const x of [-13.6,13.6])roof.box(white,x,47.65,z,0.3,15.3,49.4);
  for(const dz of [-24.7,24.7])roof.box(white,0,47.65,z+dz,27.5,15.3,0.3);
  for(let x=-10;x<=10;x+=4)roof.box(white,x,55.7,z,0.12,0.1,46.8);
  for(let zz=-20;zz<=20;zz+=4)roof.box(white,0,55.7,z+zz,24.8,0.1,0.12);
 }
 add(roof,'Roof silhouette and longitudinal raised band reconstructed from photos; eave and skylight dimensions estimated');
 const rail=new MeshKit('rail');
 slabWithOpenings(rail,stone,{x:0,y:8.3,z:0,w:650,h:1.1,d:410},platformOpenings);
 for(const x of [-285,-125,125,285])for(let z=-182;z<=182;z+=52)rail.pole(stone,x,3.8,z,0.9,7.6);
 // 13 island platforms plus two side platforms give 15 platforms / 28 tracks.
 const platformZ=Array.from({length:15},(_,i)=>-195+i*390/14);
 platformZ.forEach((z,i)=>{
  slabWithOpenings(rail,stone,{x:0,y:9.55,z,w:640,h:0.9,d:10},platformOpenings);
  for(const edge of [-1,1])rail.box(white,0,10.02,z+edge*4.6,640,0.04,0.3);
  if(i<14)for(const dz of [9,18.857])for(const gauge of [-0.72,0.72])rail.box(steel,0,9.3,z+dz+gauge,650,0.18,0.11);
 });
 for(const side of [-1,1]){
  const x=side*176;rail.box(white,x,28,0,132,0.65,450);
  // The unsupported platform canopies use boundary supports, not a forest of platform posts.
  for(let z=-208;z<=208;z+=26){
   rail.beam(steel,[side*110,27.3,z],[side*176,31,z],0.22);rail.beam(steel,[side*176,31,z],[side*242,27.3,z],0.22);
   for(let q=0;q<8;q++)rail.beam(white,[side*(110+q*16.5),27.3,z],[side*(126.5+q*16.5),29.7,z],0.1);
   rail.pole(stone,side*245,13.5,z,0.75,27);
  }
  for(let z=-194;z<=194;z+=24)for(const xx of [-38,0,38]){rail.box(glass,x+xx,28.45,z,24,0.15,14);for(let k=-10;k<=10;k+=5)rail.box(white,x+xx+k,28.56,z,0.12,0.1,14);}
 }
 add(rail,'15 platforms / 28 tracks confirmed; equal spacing, edge platform placement and canopy members are schematic');
 const interior=createInterior();
 const waitingDeck=new MeshKit('waiting-deck');slabWithOpenings(waitingDeck,stone,{x:0,y:19.35,z:0,w:156,h:0.7,d:417},waitingOpenings);
 for(const face of [-1,1])waitingDeck.box(stone,0,19.87,face*194.25,156,0.26,28.5);
 for(const face of [-1,1])waitingDeck.box(stone,0,19.87,face*211.25,156,0.26,5.5);
 for(const side of [-1,1])slabWithOpenings(waitingDeck,stone,{x:side*74,y:19.87,z:0,w:8,h:0.26,d:360},waitingOpenings);
 const deck=waitingDeck.finish();deck.userData={evidence:'Waiting floor connects north/south entries; dimensions and slab thickness illustrative',source:'nra-levels',estimatedFields:['slab thickness','entrance transition footprint']};interior.add(deck);root.add(interior);
 const arrival=new MeshKit('arrival');arrival.box(stone,0,-0.45,0,156,0.9,417);
 // Omit two illustrative columns intersecting the central stairs; not a structural design.
 for(const x of [-62,62])for(let z=-182;z<=182;z+=26){if(z===0)continue;arrival.pole(stone,x,4.5,z,0.7,9);}
 for(const x of [-30,30])arrival.box(paving,x,0.025,0,0.35,0.05,417);
 const arrivalGroup=add(arrival,'Ground arrival / transfer level confirmed; partition plan not available, intentionally left open');
 arrivalGroup.userData.columnOmissions={status:'schematic; not a structural design',positions:[[-62,0],[62,0]],reason:'Omit illustrative columns intersecting central lower stair samples; no claim about actual columns or structural feasibility'};
 const underground=new MeshKit('underground');
 const metro=material('MetroFunctionalDiagram','#668a93');metro.transparent=true;metro.opacity=0.42;
 underground.box(metro,0,-7,0,118,0.5,220);underground.box(metro,0,-14,0,90,0.5,170);
 add(underground,'Only underground floor ordering confirmed. Both footprints and elevations are diagrammatic, not surveyed metro geometry.');
 const context=new MeshKit('context');context.box(paving,0,-1.1,0,720,0.5,740);
 for(const face of [-1,1]){
  const z=face*225;context.box(stone,0,19.3,z,275,1.2,22);context.box(asphalt,0,20.02,z,273,0.12,18);
  for(let x=-130;x<=130;x+=12){context.box(white,x,20.1,z,6,0.035,0.18);context.pole(stone,x,9.6,z+face*8,0.75,19.2);}
  for(const side of [-1,1]){
   // Approach ramps are illustrative connectivity only; no claim of true radius or lanes.
   const ramp=new T.BoxGeometry(120,0.8,16);ramp.rotateZ(-side*0.16);context.add(ramp,asphalt,[side*194,10,z]);
   context.box(grass,side*87,-0.72,face*286,108,0.15,64);
   for(let i=0;i<9;i++){const x=side*87+(i%3-1)*28,zz=face*286+(Math.floor(i/3)-1)*20;context.pole(terracotta,x,2,zz,0.24,4);context.add(new T.IcosahedronGeometry(4,2),grass,[x,6,zz],[0,i,0],[1,0.8,1]);}
  }
  for(let x=-145;x<=145;x+=14)context.box(white,x,-0.81,face*290,0.1,0.025,110);
 }
 add(context,'North/south elevated access relationship confirmed; plaza planting and road geometry schematic; unrelated fake skyline omitted');
 root.add(createCirculation());
 return root;
}
