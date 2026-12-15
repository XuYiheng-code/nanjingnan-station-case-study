import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- 程序纹理 ----------
let seed=20261127;
const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
function canvas(w:number,h:number,draw:(c:CanvasRenderingContext2D,w:number,h:number)=>void,repeat=true){
  const el=document.createElement('canvas');el.width=w;el.height=h;const c=el.getContext('2d')!;draw(c,w,h);
  const t=new T.CanvasTexture(el);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;
  if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping;return t;
}
function speckle(c:CanvasRenderingContext2D,w:number,h:number,n:number,a:number,size=1.6){
  for(let i=0;i<n;i++){const v=rnd()<.5?255:0;c.fillStyle=`rgba(${v},${v},${v},${rnd()*a})`;c.fillRect(rnd()*w,rnd()*h,rnd()*size+.4,rnd()*size+.4);}
}
export const tex = {
  asphalt:()=>canvas(512,512,(c,w,h)=>{c.fillStyle='#5a5f61';c.fillRect(0,0,w,h);speckle(c,w,h,26000,.18);
    for(let i=0;i<14;i++){c.fillStyle=`rgba(30,32,34,${.05+rnd()*.08})`;c.beginPath();c.ellipse(rnd()*w,rnd()*h,20+rnd()*80,8+rnd()*30,rnd()*3,0,7);c.fill();}}),
  // 道路：U 横跨路宽，V 沿路长（每 1 个单位 = 12 m）
  road:(lanes:number)=>canvas(256,512,(c,w,h)=>{c.fillStyle='#55595b';c.fillRect(0,0,w,h);speckle(c,w,h,9000,.16);
    c.fillStyle='rgba(235,235,225,.85)';c.fillRect(5,0,4,h);c.fillRect(w-9,0,4,h);
    for(let l=1;l<lanes;l++){const x=l*w/lanes-1.5;for(let y=0;y<h;y+=128)c.fillRect(x,y,3,64);} }),
  concrete:(base='#b9bcb8')=>canvas(512,512,(c,w,h)=>{c.fillStyle=base;c.fillRect(0,0,w,h);speckle(c,w,h,20000,.1);
    c.strokeStyle='rgba(40,40,40,.18)';c.lineWidth=1.5;for(let i=0;i<=w;i+=128){c.beginPath();c.moveTo(i,0);c.lineTo(i,h);c.stroke();c.beginPath();c.moveTo(0,i);c.lineTo(w,i);c.stroke();}}),
  granite:(base='#c9ccca',tile=64)=>canvas(512,512,(c,w,h)=>{c.fillStyle=base;c.fillRect(0,0,w,h);speckle(c,w,h,40000,.14,1.2);
    c.strokeStyle='rgba(90,95,95,.35)';c.lineWidth=1;for(let i=0;i<=w;i+=tile){c.beginPath();c.moveTo(i+.5,0);c.lineTo(i+.5,h);c.stroke();c.beginPath();c.moveTo(0,i+.5);c.lineTo(w,i+.5);c.stroke();}}),
  ballast:()=>canvas(256,256,(c,w,h)=>{c.fillStyle='#6d665d';c.fillRect(0,0,w,h);speckle(c,w,h,16000,.35,2.4);}),
  // 轨道：U 横跨 4 m，V 沿轨每单位 = 6 m（10 根轨枕）
  track:()=>canvas(128,512,(c,w,h)=>{c.fillStyle='#6a6358';c.fillRect(0,0,w,h);speckle(c,w,h,7000,.3,2);
    for(let y=0;y<h;y+=h/10){c.fillStyle='#9a958c';c.fillRect(w*.12,y+6,w*.76,h/10*.42);}
    c.fillStyle='#3d3a36';c.fillRect(w*.3,0,w*.05,h);c.fillRect(w*.65,0,w*.05,h);
    c.fillStyle='#c9ccd0';c.fillRect(w*.31,0,w*.025,h);c.fillRect(w*.66,0,w*.025,h);}),
  platform:()=>canvas(256,256,(c,w,h)=>{c.fillStyle='#b8b6ae';c.fillRect(0,0,w,h);speckle(c,w,h,9000,.12);
    c.strokeStyle='rgba(80,80,80,.25)';for(let i=0;i<=w;i+=32){c.beginPath();c.moveTo(i,0);c.lineTo(i,h);c.stroke();c.beginPath();c.moveTo(0,i);c.lineTo(w,i);c.stroke();}}),
  grass:()=>canvas(256,256,(c,w,h)=>{c.fillStyle='#5f7a4a';c.fillRect(0,0,w,h);for(let i=0;i<9000;i++){const g=90+rnd()*60|0;c.fillStyle=`rgba(${g-40},${g},${g-60},.35)`;c.fillRect(rnd()*w,rnd()*h,1.5,1.5);}}),
  roofPanel:()=>canvas(512,512,(c,w,h)=>{c.fillStyle='#d9cfb4';c.fillRect(0,0,w,h);speckle(c,w,h,9000,.06);
    c.strokeStyle='rgba(120,105,75,.45)';c.lineWidth=2;for(let i=0;i<=w;i+=32){c.beginPath();c.moveTo(i,0);c.lineTo(i,h);c.stroke();}
    c.strokeStyle='rgba(120,105,75,.22)';c.lineWidth=1;for(let i=0;i<=h;i+=128){c.beginPath();c.moveTo(0,i);c.lineTo(w,i);c.stroke();}}),
  solarRoof:()=>canvas(512,512,(c,w,h)=>{c.fillStyle='#8f969a';c.fillRect(0,0,w,h);
    for(let y=8;y<h;y+=64)for(let x=8;x<w;x+=64){c.fillStyle='#4f5b66';c.fillRect(x,y,52,52);c.strokeStyle='rgba(200,210,220,.35)';c.strokeRect(x+.5,y+.5,51,51);}
    speckle(c,w,h,4000,.08);}),
  ceiling:()=>canvas(512,512,(c,w,h)=>{c.fillStyle='#e6e2d6';c.fillRect(0,0,w,h);c.strokeStyle='rgba(150,140,115,.55)';c.lineWidth=3;
    for(let i=0;i<=w;i+=64){c.beginPath();c.moveTo(i,0);c.lineTo(i,h);c.stroke();}c.lineWidth=1;for(let i=0;i<=h;i+=32){c.beginPath();c.moveTo(0,i);c.lineTo(w,i);c.stroke();}
    for(let y=16;y<h;y+=128)for(let x=32;x<w;x+=128){c.fillStyle='rgba(255,252,235,.95)';c.beginPath();c.arc(x,y,5,0,7);c.fill();}}),
  curtain:(dark=false)=>canvas(256,256,(c,w,h)=>{const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,dark?'#41525a':'#8fb0bd');g.addColorStop(1,dark?'#2b373d':'#5f7d89');c.fillStyle=g;c.fillRect(0,0,w,h);
    c.fillStyle=dark?'#1d2428':'#3f4a4f';for(let x=0;x<w;x+=32)c.fillRect(x,0,3,h);for(let y=0;y<h;y+=64)c.fillRect(0,y,w,3);}),
  // 周边高层立面：每单位 = 3.2 m 一层，横向 4 开间
  tower:(tone:number)=>canvas(256,256,(c,w,h)=>{const base=[[210,206,196],[188,192,194],[200,190,176],[170,178,184]][tone%4];
    c.fillStyle=`rgb(${base})`;c.fillRect(0,0,w,h);
    for(let y=0;y<h;y+=32)for(let x=0;x<w;x+=64){const lit=rnd();c.fillStyle=lit<.12?'rgba(250,236,190,.9)':`rgba(${50+lit*40|0},${66+lit*40|0},${80+lit*40|0},.92)`;c.fillRect(x+8,y+7,48,18);}
    speckle(c,w,h,3000,.06);}),
  water:()=>canvas(256,256,(c,w,h)=>{c.fillStyle='#4f7472';c.fillRect(0,0,w,h);for(let i=0;i<500;i++){c.strokeStyle=`rgba(200,225,225,${rnd()*.15})`;c.beginPath();const x=rnd()*w,y=rnd()*h;c.moveTo(x,y);c.lineTo(x+10+rnd()*20,y);c.stroke();}}),
};

// ---------- 材质 ----------
export function std(name:string,o:T.MeshStandardMaterialParameters){const m=new T.MeshStandardMaterial(o);m.name=name;return m;}
export function physical(name:string,o:T.MeshPhysicalMaterialParameters){const m=new T.MeshPhysicalMaterial(o);m.name=name;return m;}
// 世界坐标平铺：适合地面与楼板，免去逐块计算 UV
export function worldTiled(m:T.MeshStandardMaterial,scale:number,axis:'xz'|'xy'|'zy'='xz'){
  m.onBeforeCompile=sh=>{
    sh.vertexShader='varying vec3 vWP;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader='varying vec3 vWP;\n'+sh.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP\n vec4 sampledDiffuseColor=texture2D(map,vWP.${axis}*${scale.toFixed(5)});\n diffuseColor*=sampledDiffuseColor;\n#endif`);
  };
  m.customProgramCacheKey=()=>`wt-${axis}-${scale}`;return m;
}

// ---------- 合批 ----------
export class Batch {
  private parts=new Map<T.Material,T.BufferGeometry[]>();
  constructor(public name:string){}
  add(g:T.BufferGeometry,m:T.Material,pos?:T.Vector3Tuple,rot?:T.Vector3Tuple,scale?:T.Vector3Tuple){
    if(pos||rot||scale){const o=new T.Object3D();if(pos)o.position.set(...pos);if(rot)o.rotation.set(...rot);if(scale)o.scale.set(...scale);o.updateMatrix();g.applyMatrix4(o.matrix);}
    const ng=g.index?g.toNonIndexed():g; // 统一非索引，避免合并冲突
    for(const k of Object.keys(ng.attributes))if(!['position','normal','uv'].includes(k))ng.deleteAttribute(k);
    if(!ng.attributes.uv){ng.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(ng.attributes.position.count*2),2));}
    if(!ng.attributes.normal)ng.computeVertexNormals();
    (this.parts.get(m)??this.parts.set(m,[]).get(m)!).push(ng);return this;
  }
  box(m:T.Material,cx:number,cy:number,cz:number,w:number,h:number,d:number,ry=0){return this.add(new T.BoxGeometry(w,h,d),m,[cx,cy,cz],ry?[0,ry,0]:undefined);}
  // 以底面为基准的盒子
  slab(m:T.Material,x0:number,x1:number,z0:number,z1:number,y0:number,y1:number){return this.box(m,(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,Math.abs(x1-x0),Math.abs(y1-y0),Math.abs(z1-z0));}
  finish(shadow=true){
    const g=new T.Group();g.name=this.name;
    for(const[m,list]of this.parts){const merged=mergeGeometries(list,false);if(!merged)continue;const mesh=new T.Mesh(merged,m);mesh.castShadow=shadow;mesh.receiveShadow=true;mesh.name=`${this.name}:${m.name}`;g.add(mesh);list.forEach(x=>x.dispose());}
    this.parts.clear();return g;
  }
}

// 沿折线的带状几何（道路、轨道），V 按长度累计
export function ribbon(points:{x:number;y:number;z:number}[],width:number,vPerMeter:number,lift=0){
  const pos:number[]=[],uv:number[]=[],idx:number[]=[];let len=0;
  for(let i=0;i<points.length;i++){
    const p=points[i],a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
    let dx=b.x-a.x,dz=b.z-a.z;const l=Math.hypot(dx,dz)||1;dx/=l;dz/=l;
    if(i>0)len+=Math.hypot(p.x-points[i-1].x,p.z-points[i-1].z);
    const nx=-dz,nz=dx;
    pos.push(p.x+nx*width/2,p.y+lift,p.z+nz*width/2,p.x-nx*width/2,p.y+lift,p.z-nz*width/2);
    uv.push(0,len*vPerMeter,1,len*vPerMeter);
    if(i<points.length-1){const k=i*2;idx.push(k,k+2,k+1,k+1,k+2,k+3);}
  }
  // 顶点顺序 (k,k+2,k+1) 使法线朝 +Y
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
  return g;
}

// 按距离加密折线
export function densify(p:{x:number;y:number;z:number}[],step:number){
  const out=[p[0]];
  for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i],l=Math.hypot(b.x-a.x,b.z-a.z),n=Math.max(1,Math.ceil(l/step));
    for(let k=1;k<=n;k++){const t=k/n;out.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});}}
  return out;
}

// 文字牌
export function label(text:string,sub='',bg='#173a3f',fg='#f4f1e8'){
  const el=document.createElement('canvas');el.width=1024;el.height=256;const c=el.getContext('2d')!;
  c.fillStyle=bg;c.fillRect(0,0,1024,256);c.fillStyle=fg;c.textAlign='center';
  c.font='600 96px "PingFang SC","Songti SC",sans-serif';c.fillText(text,512,sub?128:160,980);
  if(sub){c.font='44px "PingFang SC",sans-serif';c.globalAlpha=.8;c.fillText(sub,512,210,980);}
  const t=new T.CanvasTexture(el);t.colorSpace=T.SRGBColorSpace;return new T.MeshBasicMaterial({map:t,side:T.DoubleSide,toneMapped:false});
}
export {rnd};

// ---------- 实景贴图：把正射影像按世界 XZ 投到朝上的面 ----------
// 仅本地：影像文件在 realsite-ref/，不进入构建产物；未加载时 orthoOn=0，模型照常显示自绘材质。
export const DRAPE={
  orthoOn:{value:0},
  orthoA:{value:null as T.Texture|null},orthoAHalf:{value:843.0},
  orthoB:{value:null as T.Texture|null},orthoBHalf:{value:2000.0},
};
export function drape<M extends T.MeshStandardMaterial>(m:M):M{
  const prev=m.onBeforeCompile.bind(m),prevKey=m.customProgramCacheKey.bind(m);
  m.onBeforeCompile=(sh,r)=>{
    prev(sh,r);
    Object.assign(sh.uniforms,DRAPE);
    sh.vertexShader='varying vec3 vDrP;varying vec3 vDrN;\n'+sh.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvDrP=(modelMatrix*vec4(transformed,1.)).xyz;')
      .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nvDrN=normalize(mat3(modelMatrix)*objectNormal);');
    sh.fragmentShader='varying vec3 vDrP;varying vec3 vDrN;uniform float orthoOn;uniform sampler2D orthoA;uniform sampler2D orthoB;uniform float orthoAHalf;uniform float orthoBHalf;\n'+sh.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
 if(orthoOn>.5){
   float up=smoothstep(.5,.8,normalize(vDrN).y);
   vec2 a=vec2(vDrP.x/(2.*orthoAHalf)+.5,.5-vDrP.z/(2.*orthoAHalf));
   vec2 b=vec2(vDrP.x/(2.*orthoBHalf)+.5,.5-vDrP.z/(2.*orthoBHalf));
   float inA=step(abs(vDrP.x),orthoAHalf-2.)*step(abs(vDrP.z),orthoAHalf-2.);
   float inB=step(abs(vDrP.x),orthoBHalf-2.)*step(abs(vDrP.z),orthoBHalf-2.);
   vec3 c=mix(texture2D(orthoB,b).rgb,texture2D(orthoA,a).rgb,inA);
   diffuseColor.rgb=mix(diffuseColor.rgb,pow(c,vec3(.92))*1.22,up*inB);
 }`);
  };
  m.customProgramCacheKey=()=>prevKey()+'|drape';
  return m;
}
