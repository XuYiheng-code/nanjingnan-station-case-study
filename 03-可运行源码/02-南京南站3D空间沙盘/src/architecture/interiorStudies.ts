import * as T from 'three';
import { MeshKit } from './meshKit';

export type InteriorDetail='overview'|'gates'|'connections'|'arrival'|'garage'|'metro';
export const DETAIL_LABELS:Record<InteriorDetail,string>={overview:'候车全景',gates:'检票口近景',connections:'层间连接剖面',arrival:'到达换乘样段',garage:'车库入口样段',metro:'地铁站厅样段'};
const mat=(name:string,color:string,metalness=0)=>{const m=new T.MeshStandardMaterial({color,roughness:.55,metalness});m.name=name;return m;};
function placard(kit:MeshKit,text:string,sub:string,x:number,y:number,z:number,w=7){
 const c=document.createElement('canvas');c.width=1024;c.height=256;const ctx=c.getContext('2d')!;
 ctx.fillStyle='#143b42';ctx.fillRect(0,0,1024,256);ctx.fillStyle='#f1f6f4';ctx.textAlign='center';ctx.font='600 76px "PingFang SC",sans-serif';ctx.fillText(text,512,108,970);ctx.font='38px "PingFang SC",sans-serif';ctx.fillStyle='#d4dfd9';ctx.fillText(sub,512,194,970);
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
 const m=new T.MeshBasicMaterial({map:tex});m.name=`StudySign_${text}`;kit.add(new T.PlaneGeometry(w,w/4),m,[x,y,z]);
}
export function createInteriorStudies(){
 const root=new T.Group();root.name='interior-studies';root.visible=false;
 const concrete=mat('Study_Concrete','#b3b9b8'),stone=mat('Study_Tile','#c7ccca'),steel=mat('Study_Steel','#8e9da1',.6),dark=mat('Study_Dark','#273739'),white=mat('Study_White','#e4e8e3'),yellow=mat('Study_Safety','#d7b53b'),red=mat('Study_Pipe','#9f3d3b'),jade=mat('Study_Trim','#26786f');
 const lamp=mat('Study_Light','#fff9e6');lamp.emissive.set('#fff9e6');lamp.emissiveIntensity=.6;
 const glass=mat('Study_Glass','#83bac0',.2);glass.transparent=true;glass.opacity=.5;glass.depthWrite=false;
 function stairs(kit:MeshKit,x:number,z:number){
  // Standalone component: low landing z+6 to high landing z-6. No inferred station connection.
  for(let i=0;i<24;i++)kit.box(steel,x,(i+.5)*.175,z+6-(i+.5)*.5,2.8,.175,.5);
  for(const side of [-1,1]){
   kit.beam(dark,[x+side*1.55,1,z+6],[x+side*1.55,5.2,z-6],.08);
   kit.beam(steel,[x+side*1.5,.5,z+6],[x+side*1.5,4.7,z-6],.2);
   for(let i=0;i<=6;i++)kit.pole(steel,x+side*1.5,.5+i*.7,z+6-i*2,.045,1);
  }
  kit.box(steel,x,.025,z+7,3.2,.05,2);kit.box(concrete,x,4.05,z-7,3.4,.3,2);
 }
 for(const kind of ['arrival','garage','metro'] as const){
  const k=new MeshKit(`study-${kind}`);
  k.box(kind==='garage'?concrete:stone,0,-.2,0,36,.4,48);
  for(const x of [-18,18])k.box(white,x,2,0,.3,4,48);
  k.box(white,0,2,-24,36,4,.3);
  for(const x of [-12,12])for(const z of [-16,0,16]){
   k.box(concrete,x,2,z,.8,4,.8);k.box(kind==='garage'?yellow:jade,x,1,z,.83,.7,.83);
  }
  for(let z=-20;z<=20;z+=8){
   if(kind!=='garage'&&z<=-12)continue;
   k.box(white,0,4.2,z,36,.4,.5);for(const x of [-8,8])k.box(lamp,x,3.96,z,5,.06,.2);
  }
  if(kind==='garage'){
   for(const x of [-8,8])k.beam(red,[x,3.8,-24],[x,3.8,24],.07);
   for(const side of [-1,1])for(let z=-20;z<20;z+=5){
    k.box(white,side*12,.015,z,9,.025,.1);k.box(yellow,side*15.8,.08,z+2.5,.16,.16,2);
   }
   for(let z=-20;z<=20;z+=5)k.box(yellow,0,.015,z,.12,.025,2.5);
   k.box(jade,6,.6,20,1,1.2,1);k.box(white,3,1.2,20,6,.12,.12);
   k.pole(dark,-4,1.2,19,.09,2.4);k.box(dark,-4,2.3,19,.5,.3,.35);
   k.box(white,8,1.35,20,3,2.7,3);k.box(glass,8,1.7,21.52,2.5,1.2,.03);
   for(const x of [-5,5])k.pole(steel,x,2.4,23,.1,4.8);
   placard(k,'停车库入口','构件样段 / Layout study',0,4.3,23,9);
   const ramp=new T.BoxGeometry(7,.25,25);ramp.rotateX(-Math.atan2(3,25));k.add(ramp,concrete,[0,1.4,36.4]);
   for(const side of [-1,1])k.beam(yellow,[side*3.6,.5,24],[side*3.6,3.5,49],.1);
  }else{
   for(let x=-6;x<=6;x+=1.5){
    k.box(steel,x,.55,-5,.45,1.1,2);k.box(dark,x,.99,-4.5,.32,.1,.4);k.box(glass,x+.7,.65,-5,.8,.85,.07);
   }
   for(let x=-7.5;x<=7.5;x+=3){k.pole(steel,x,2.1,-5,.06,4.2);}
   placard(k,kind==='arrival'?'出站 / Exit':'地铁 / Metro','位置与编号待核 · Layout study',0,3.4,-4.7,10);
   stairs(k,-7,-16);stairs(k,7,-16);
   for(const side of [-1,1]){
    for(let z=2;z<=14;z+=6){
     k.box(steel,side*13,.45,z,5,.12,.6);k.box(steel,side*13,.82,z-.25,5,.65,.08);
     for(const dx of [-1.8,1.8])k.box(dark,side*13+dx,.2,z,.1,.4,.4);
    }
   }
   if(kind==='metro'){
    for(let z=2;z<=10;z+=2){k.box(white,-16.8,1,z,1.2,2,1.4);k.box(dark,-16.15,1.4,z,.03,.7,.8);}
    k.box(yellow,0,.015,10,.45,.03,20);
   }else{
    k.box(jade,8,.55,18,5,1.1,1.2);placard(k,'问询 / Information','服务设施样段',8,2.4,18,5);
    k.box(white,-15,1.5,20,2.5,3,.4);placard(k,'换乘','地铁 · 停车 / 示意',-15,1.8,20.25,2.3);
   }
  }
  const group=k.finish();group.userData={status:'component study only, not station layout',estimatedFields:'all coordinates, materials, counts, directions, dimensions',navigable:false,source:'docs/11-interior-evidence.md establishes functions only; generic component geometry',level:kind};root.add(group);
 }
 return root;
}
