import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STATION_CAD } from '../stationCad';
import type { ZoneId } from './types';

export const ZONES: Record<ZoneId, {label: string; position: [number, number, number]}> = {
  arrival: { label: '到达通道', position: [80, 0, 109] },
  parking: { label: '停车接驳', position: [145, 0, 139] },
  road: { label: '道路接口', position: [184, 0, 159] },
  service: { label: '值守驿站', position: [111, 0, 169] },
};
export const OBSTACLES = [
  {x: 0, z: 0, w: 303, d: 181, h: 25},
  {x: 108, z: 173, w: 10, d: 7, h: 4},
  ...[-100, -65, -30, 5, 40].map(x => ({x, z: 148, w: 19, d: 20, h: 1})),
  ...Array.from({length:12},(_,i)=>({x:127+i*4,z:146,w:0.24,d:0.24,h:1.1})),
  {x:130,z:124,w:0.3,d:0.3,h:7.6},{x:157,z:124,w:0.3,d:0.3,h:7.6},
];

export function random(i: number) { const n = Math.sin(i * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); }

function texture(kind: 'stone' | 'road' | 'roof' | 'glass' | 'grass') {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  const colors = {stone:'#b6b8b3', road:'#575d60', roof:'#b3a574', glass:'#668086', grass:'#607953'};
  c.fillStyle = colors[kind]; c.fillRect(0,0,256,256);
  for(let i=0;i<7000;i++) {
    c.fillStyle = `rgba(${i%2 ? '255,255,255':'0,0,0'},${random(i+5)*0.10})`;
    c.fillRect(random(i)*256,random(i+1)*256,1+random(i+2)*2,1);
  }
  if(kind==='stone') { c.strokeStyle='#959d9c'; c.lineWidth=1; c.strokeRect(0,0,128,128); c.strokeRect(128,128,128,128); c.strokeRect(0,128,128,128); c.strokeRect(128,0,128,128); }
  if(kind==='roof') { for(let i=0;i<256;i+=16){c.fillStyle='#898569'; c.fillRect(i,0,2,256); c.fillStyle='#c6be98';c.fillRect(i+2,0,1,256);} }
  if(kind==='glass') { c.strokeStyle='#a6b9b9'; c.lineWidth=4; c.strokeRect(0,0,128,128); c.strokeRect(128,0,128,128); c.strokeRect(0,128,128,128);c.strokeRect(128,128,128,128); }
  const t = new T.CanvasTexture(canvas); t.wrapS=t.wrapT=T.RepeatWrapping; t.colorSpace=T.SRGBColorSpace; t.anisotropy=8;
  t.repeat.set(kind==='stone'?70:kind==='roof'?12:kind==='glass'?5:30,kind==='roof'?6:kind==='glass'?3:70);
  return t;
}

export function signTexture(text:string, sub='', bg='#174d55', fg='#f8fbf9', width=1024) {
  const canvas=document.createElement('canvas'); canvas.width=width;canvas.height=256;
  const c=canvas.getContext('2d')!;if(bg!=='transparent'){c.fillStyle=bg;c.fillRect(0,0,width,256);}
  c.textAlign='center';c.fillStyle=fg;c.font=`600 ${sub?96:140}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  c.fillText(text,width/2,sub?125:178,width-36);
  if(sub){c.font='34px sans-serif';c.fillText(sub,width/2,205,width-30);}
  const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t;
}

class Kit {
  group=new T.Group(); batches=new Map<T.Material,T.BufferGeometry[]>();
  add(g:T.BufferGeometry,m:T.Material,p:T.Vector3Tuple=[0,0,0],r:T.EulerTuple=[0,0,0],s:T.Vector3Tuple=[1,1,1]) {
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(...p),new T.Quaternion().setFromEuler(new T.Euler(...r)),new T.Vector3(...s)));
    const list=this.batches.get(m)||[];list.push(g);this.batches.set(m,list);
  }
  box(m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number, ry=0) {this.add(new T.BoxGeometry(w,h,d),m,[x,y,z],[0,ry,0]);}
  pole(m:T.Material,x:number,y:number,z:number,r:number,h:number) {this.add(new T.CylinderGeometry(r,r,h,8),m,[x,y,z]);}
  beam(m:T.Material,a:T.Vector3Tuple,b:T.Vector3Tuple,width:number) {
    const av=new T.Vector3(...a),bv=new T.Vector3(...b),d=bv.clone().sub(av);
    const g=new T.CylinderGeometry(width,width,d.length(),6);g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()));
    this.add(g,m,av.add(bv).multiplyScalar(0.5).toArray());
  }
  finish(){for(const [m,gs] of this.batches){const g=mergeGeometries(gs);gs.forEach(g=>g.dispose());if(g){const mesh=new T.Mesh(g,m);mesh.castShadow=true;mesh.receiveShadow=true;this.group.add(mesh);}}return this.group;}
}

function roofGeometry(width:number,depth:number,base:number) {
  const shape=new T.Shape();shape.moveTo(-width/2,base+2.3);shape.lineTo(-width*0.44,base+0.2);shape.lineTo(0,base+1.4);shape.lineTo(width*0.44,base+0.2);shape.lineTo(width/2,base+2.3);shape.lineTo(width/2,base+1.5);shape.lineTo(0,base+0.65);shape.lineTo(-width/2,base+1.5);shape.closePath();
  const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,steps:1});g.translate(0,0,-depth/2);return g;
}

export function createWorld() {
  const kit=new Kit();
  const mat=(color:string,roughness=0.75,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const concrete=mat('#d3d2c9'),white=mat('#e7e8df',0.55),steel=mat('#8a9291',0.34,0.6),dark=mat('#263b3c',0.5),bronze=mat('#847a56',0.5,0.45);
  const grass=new T.MeshStandardMaterial({map:texture('grass'),roughness:1});
  const pavement=new T.MeshStandardMaterial({map:texture('stone'),roughness:0.93});
  const road=new T.MeshStandardMaterial({map:texture('road'),roughness:0.95});
  const roof=new T.MeshStandardMaterial({map:texture('roof'),roughness:0.55,metalness:0.3});
  const glass=new T.MeshStandardMaterial({map:texture('glass'),color:'#8fb1b7',metalness:0.55,roughness:0.27});
  const green=mat('#215b57'),trunk=mat('#73665a'),leaf=[mat('#527352'),mat('#3d6548'),mat('#71875a')];
  const yellow=mat('#e7c255'),rubber=mat('#272c2e');
  kit.box(pavement,0,-0.28,30,850,0.5,780);
  const w=STATION_CAD.envelope.width*10,d=STATION_CAD.envelope.depth*10;
  kit.box(concrete,0,1,0,w,2,d);
  kit.box(glass,0,13,0,w-9,22,d-6);
  kit.box(dark,0,2.4,0,w-11,2,d-4);
  for(const face of [-1,1]) {
    const z=face*(d/2+0.2);
    for(let x=-145;x<=145;x+=10){kit.box(concrete,x,12,z,1.65,24,2.3);kit.box(steel,x+4.9,13,z+face*0.1,0.12,23,0.2);}
    for(let y=5;y<=23;y+=4.5)kit.box(steel,0,y,z+face*0.4,w,0.18,0.22);
    for(const x of [-70,0,70]){
      kit.box(bronze,x,18,z+face*1.4,25,17,0.6);
      for(let yy=10;yy<27;yy+=0.8)kit.box(steel,x,yy,z+face*1.8,24.5,0.12,0.15);
      kit.box(dark,x,4,z+face*1.5,19,6,0.6);
      for(let xx=-8;xx<=8;xx+=4)kit.box(steel,x+xx,4,z+face*2,0.16,6,0.15);
    }
    kit.box(concrete,0,8.4,z+face*8,w+14,1.1,15);
    kit.box(road,0,9,z+face*8,w+12,0.08,12);
    for(let x=-145;x<150;x+=14){kit.box(white,x,9.06,z+face*8,7,0.04,0.22);kit.pole(concrete,x,4,z+face*12,0.65,8);}
    for(const zz of [z+face*1.5,z+face*15]){kit.box(steel,0,10,zz,w+14,0.08,0.15);for(let x=-150;x<154;x+=4)kit.pole(steel,x,9.5,zz,0.045,1.2);}
    const sm=new T.MeshBasicMaterial({map:signTexture('南 京 南 站','','transparent','#b22a24'),transparent:true,alphaTest:0.15,side:T.DoubleSide});
    kit.add(new T.PlaneGeometry(53,9),sm,[0,30,z+face*2],[-0.15,face===1?0:Math.PI,0]);
  }
  kit.add(roofGeometry(w+28,d+18,26.5),roof);
  // Repeated skylights, standing seams and side-wing trusses establish the roof silhouette.
  for(const x of [-61,0,61]){
    kit.box(steel,x,29,0,13,0.6,142);kit.box(glass,x,29.4,0,11.8,0.35,141);
    for(let z=-68;z<=68;z+=5)kit.box(white,x,29.7,z,12,0.12,0.15);
  }
  for(let x=-150;x<=150;x+=4)kit.box(bronze,x,28.2,0,0.1,0.12,d+13);
  for(const x of [-197,197]) {
    kit.box(white,x,18,0,68,0.6,240);
    for(let z=-110;z<=110;z+=20){
      kit.pole(concrete,x,9,z,0.75,18);
      kit.beam(steel,[x-32,18,z],[x,23,z],0.2);kit.beam(steel,[x,23,z],[x+32,18,z],0.2);
      for(let xx=-30;xx<30;xx+=10)kit.beam(white,[x+xx,18,z],[x+xx+10,21,z],0.11);
    }
  }
  // The rail count and spacing are inherited from the source CAD topology.
  for(const z of STATION_CAD.tracks){
    for(const dz of [-0.75,0.75])kit.box(steel,0,11.45,z*10+dz,650,0.16,0.11);
  }
  for(const p of STATION_CAD.platforms)kit.box(concrete,0,11.0,p*10,610,0.8,3.8);
  // Forecourt bands, tactile paving, garden beds and entrances.
  for(let x=-160;x<=165;x+=12)kit.box(white,x,0.015,148,0.16,0.04,94);
  for(let z=112;z<=188;z+=12)kit.box(white,0,0.025,z,330,0.04,0.18);
  kit.box(yellow,84,0.04,139,0.55,0.055,61);kit.box(yellow,111,0.04,167,54,0.055,0.55);
  for(let i=0;i<5;i++){
    const x=-100+i*35;kit.box(concrete,x,0.45,148,20,0.9,21);kit.box(grass,x,0.94,148,19.4,0.07,20.4);
    for(const dz of [-6,6])for(const dx of [-5,5])tree(x+dx,148+dz,5.5+(i%3));
    kit.box(bronze,x,0.8,160.2,8,0.4,0.75);kit.box(steel,x,0.35,160.2,7.6,0.6,0.45);
  }
  function tree(x:number,z:number,h:number){
    kit.pole(trunk,x,h*0.34,z,0.19,h*0.68);
    for(let j=0;j<5;j++)kit.add(new T.IcosahedronGeometry(h*0.29,1),leaf[j%3],[x+Math.sin(j*2.4)*h*0.17,h*0.72+random(j+x)*h*0.15,z+Math.cos(j*2.4)*h*0.17],[0,j,0],[1,0.9,1]);
  }
  for(const x of [-172,210])for(let z=-170;z<240;z+=15)tree(x,z,6+random(z)*3);
  for(let x=-270;x<310;x+=20)tree(x,220,7+random(x)*2);
  // East and west roads follow the CAD axes; the short connecting access lane is a teaching layout.
  for(const r of STATION_CAD.roads){
    const x=r.x*10;kit.box(road,x,-0.01,70,20,0.08,680);
    kit.box(concrete,x-11,0.18,70,1,0.4,680);kit.box(concrete,x+11,0.18,70,1,0.4,680);
    for(let z=-260;z<410;z+=10){kit.box(white,x-5,0.045,z,0.16,0.03,5);kit.box(white,x+5,0.045,z,0.16,0.03,5);}
    kit.box(yellow,x,0.05,70,0.18,0.03,680);
  }
  kit.box(road,147,0,134,57,0.11,17);
  kit.box(concrete,145,0.17,124.9,65,0.35,1.1);kit.box(concrete,145,0.17,143.2,65,0.35,1.1);
  for(let x=123;x<175;x+=8)kit.box(white,x,0.08,134,4,0.03,0.17);
  for(let z=148;z<165;z+=1.4)kit.box(white,184,0.08,z,19,0.03,0.55);
  for(let x=119;x<127;x+=1.4)kit.box(white,x,0.09,134,0.55,0.03,16);
  for(let z=-170;z<210;z+=32){
    for(const x of [-169,204]){kit.pole(steel,x,4.5,z,0.12,9);kit.box(steel,x-1.5,9,z,3.1,0.1,0.16);kit.box(white,x-2.6,8.9,z,1.2,0.09,0.5);}
  }
  for(let x=-130;x<150;x+=35){kit.pole(steel,x,6.5,180,0.1,13);kit.box(steel,x,13,180,5,0.12,0.2);kit.box(white,x,12.9,180,4.5,0.1,0.4);}
  const entranceMaterial=new T.MeshBasicMaterial({map:signTexture('出站  /  接驳','ARRIVALS  ·  CONNECTIONS')});
  kit.add(new T.PlaneGeometry(26,5),entranceMaterial,[80,6.1,102]);
  kit.pole(steel,130,3.8,124,0.13,7.6);kit.pole(steel,157,3.8,124,0.13,7.6);
  kit.box(green,143.5,7.6,124,29,3.3,0.4);
  const parkSign=new T.MeshBasicMaterial({map:signTexture('P  停车接驳','PICK-UP  /  教学停车接口')});
  kit.add(new T.PlaneGeometry(28.5,3.1),parkSign,[143.5,7.6,124.25]);
  const roadSign=new T.MeshBasicMaterial({map:signTexture('六朝路  ↑','LIUCHAO ROAD')});
  kit.pole(steel,196,4.6,174,0.15,9.2);kit.add(new T.PlaneGeometry(12,3),roadSign,[191,8,174]);
  kit.box(white,108,2,173,10,4,7);kit.box(green,108,4.15,173,10.5,0.3,7.5);kit.box(glass,108,2.2,176.55,8.7,2.6,0.08);
  const serviceSign=new T.MeshBasicMaterial({map:signTexture('云城驿站','SERVICE STATION')});kit.add(new T.PlaneGeometry(8.5,1.7),serviceSign,[108,4.8,176.8]);
  for(let x=127;x<174;x+=4){kit.pole(steel,x,0.55,146,0.09,1.1);kit.box(yellow,x,0.9,146,0.2,0.15,0.2);}
  for(let x=133;x<169;x+=7){kit.box(rubber,x,0.1,122,0.7,0.18,0.7);kit.add(new T.ConeGeometry(0.24,0.9,8),mat('#d16b32'),[x,0.6,122]);kit.add(new T.CylinderGeometry(0.13,0.18,0.16,8),white,[x,0.65,122]);}
  // Distant city blocks with facade articulation and stepped roofs.
  const facade=mat('#b0bab7'),win=mat('#5e767d',0.35,0.2);
  for(let i=0;i<28;i++){
    const x=-410+(i%14)*61,z=i<14?-295:310,h=32+random(i+5)*62,bw=22+random(i)*16;
    kit.box(facade,x,h/2,z,bw,h,24);kit.box(white,x,h+1,z,bw-4,2,20);
    for(let y=5;y<h-2;y+=4){kit.box(win,x,y,z+12.02,bw-3,1.5,0.08);kit.box(white,x,y-1.2,z+12.3,bw+0.4,0.2,0.6);}
    for(let xx=-bw/2+3;xx<bw/2;xx+=5)kit.box(white,x+xx,h/2,z+12.1,0.7,h,0.2);
  }
  const group=kit.finish();group.name='NanjingSouthAuthoredWorld';
  return group;
}

export function createCarParts() {
  const parts:{geometry:T.BufferGeometry;material:T.MeshStandardMaterial;paint?:boolean}[]=[];
  const mat=(color:string,metalness=0,roughness=0.5)=>new T.MeshStandardMaterial({color,metalness,roughness});
  const body=new T.Shape();body.moveTo(-0.88,-2.15);body.quadraticCurveTo(-1,-2.05,-1,-1.7);body.lineTo(-1,1.65);body.quadraticCurveTo(-0.9,2.15,-0.65,2.18);body.lineTo(0.65,2.18);body.quadraticCurveTo(1,2.05,1,1.65);body.lineTo(1,-1.7);body.quadraticCurveTo(1,-2.15,0.88,-2.15);body.closePath();
  const g=new T.ExtrudeGeometry(body,{depth:0.48,bevelEnabled:true,bevelSize:0.12,bevelThickness:0.12,bevelSegments:2,steps:1,curveSegments:4});g.rotateX(Math.PI/2);g.translate(0,0.94,0);
  parts.push({geometry:g,material:mat('#ffffff',0.35,0.3),paint:true});
  const cabin=new T.BufferGeometry();
  cabin.setAttribute('position',new T.Float32BufferAttribute([
    -0.87,0.9,-1.5, 0.87,0.9,-1.5, 0.87,0.9,1.25, -0.87,0.9,1.25,
    -0.68,1.53,-0.93, 0.68,1.53,-0.93, 0.68,1.53,0.51, -0.68,1.53,0.51,
  ],3));
  cabin.setIndex([0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0,4,7,6,4,6,5]);cabin.computeVertexNormals();
  parts.push({geometry:cabin,material:mat('#435e69',0.5,0.15)});
  const cap=new T.BoxGeometry(1.41,0.075,1.48);cap.translate(0,1.56,-0.21);parts.push({geometry:cap,material:mat('#fafbf7',0.4,0.3),paint:true});
  const wheels:T.BufferGeometry[]=[],hubs:T.BufferGeometry[]=[],trim:T.BufferGeometry[]=[],lights:T.BufferGeometry[]=[],tail:T.BufferGeometry[]=[];
  for(const x of [-1.02,1.02])for(const z of [-1.4,1.32]){
    const w=new T.CylinderGeometry(0.36,0.36,0.2,12);w.rotateZ(Math.PI/2);w.translate(x,0.38,z);wheels.push(w);
    const h=new T.CylinderGeometry(0.22,0.22,0.215,10);h.rotateZ(Math.PI/2);h.translate(x,0.38,z);hubs.push(h);
  }
  for(const x of [-0.67,0.67]){
    const l=new T.BoxGeometry(0.54,0.13,0.1);l.translate(x,0.85,2.26);lights.push(l);
    const t=new T.BoxGeometry(0.5,0.12,0.1);t.translate(x,0.85,-2.26);tail.push(t);
    const m=new T.BoxGeometry(0.24,0.16,0.34);m.translate(x*1.65,1.13,0.65);trim.push(m);
  }
  const grille=new T.BoxGeometry(1,0.2,0.1);grille.translate(0,0.63,2.27);trim.push(grille);
  for(const side of [-1,1]){
    const pillar=new T.BoxGeometry(0.08,0.57,0.08);pillar.rotateZ(side*0.27);pillar.translate(side*0.78,1.23,-0.22);trim.push(pillar);
    for(const z of [-0.65,0.65]){const handle=new T.BoxGeometry(0.06,0.04,0.18);handle.translate(side*1.105,0.87,z);hubs.push(handle);}
    const sill=new T.BoxGeometry(0.045,0.065,3.1);sill.translate(side*1.04,0.45,0);hubs.push(sill);
  }
  const plate=new T.BoxGeometry(0.42,0.14,0.12);plate.translate(0,0.65,-2.24);parts.push({geometry:plate,material:mat('#49a594')});
  for(const [gs,m] of [[wheels,mat('#202528')],[hubs,mat('#bdc5c5',0.7,0.26)],[trim,mat('#465456',0.5)],[lights,mat('#f0f0cb')],[tail,mat('#ba352d')]] as const)parts.push({geometry:mergeGeometries([...gs])!,material:m});
  return parts;
}
