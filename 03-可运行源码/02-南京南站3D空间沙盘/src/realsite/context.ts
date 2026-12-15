import * as T from 'three';
import {Batch,tex,std,worldTiled,ribbon,densify,rnd,drape} from './kit';
import {DECKS,PLATFORM_X,LEVEL} from './survey';
import osm from './data/osmContext.json';
import type {Tagged} from './station';

type P=[number,number];
type Road={hw:string;lanes?:string|null;bridge:boolean;layer?:string|null;tunnel?:string|null;oneway?:string|null;name:string;p:P[]};
type Building={h:number|null;kind:string;name:string;p:P[]};
type Area={k:string;v:string;name:string;p:P[]};
const DATA=osm as unknown as {roads:Road[];rails:{service:string;p:P[]}[];buildings:Building[];areas:Area[]};
const RAIL=LEVEL.rail.value;
const LIM=1100;

// 轨道高程：站场内 +12.4，两端咽喉区按 OSM 走向延伸，|X|>800 m 后缓降（推定）
export const railY=(x:number)=>{const a=Math.abs(x);return a<800?RAIL:RAIL-(a-800)/350*6;};

const ROAD_W:Record<string,number>={motorway:24,trunk:22,primary:20,secondary:15,tertiary:11,motorway_link:8.5,trunk_link:8.5,primary_link:8,secondary_link:8,tertiary_link:7,residential:7,unclassified:7,service:5,living_street:6,pedestrian:6,footway:2.4};

// 高架道路高程：接北/南落客平台的匝道按距离放坡；其他桥梁按 7 m 处理
function bridgeY(x:number,z:number){
  const N=DECKS.north.value,S=DECKS.south.value;
  const dN=Math.hypot(Math.max(N.x0-x,0,x-N.x1),Math.max(N.z0-z,0,z-N.z1));
  const dS=Math.hypot(Math.max(S.x0-x,0,x-S.x1),Math.max(S.z0-z,0,z-S.z1));
  const yN=N.y*Math.max(0,1-dN/260),yS=S.y*Math.max(0,1-dS/420);
  return Math.max(yN,yS);
}

function pointInPoly(x:number,z:number,p:P[]){let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const[xi,zi]=p[i],[xj,zj]=p[j];if(((zi>z)!==(zj>z))&&x<(xj-xi)*(z-zi)/(zj-zi)+xi)c=!c;}return c;}
function shapeOf(p:P[]){const s=new T.Shape();p.forEach(([x,z],i)=>i?s.lineTo(x,-z):s.moveTo(x,-z));return s;}

export function buildContext(){
  const out:Tagged[]=[];
  const ground=drape(worldTiled(std('Ground',{color:'#ffffff',roughness:.95,map:tex.concrete('#9a988c')}),1/30));
  const grass=drape(worldTiled(std('Grass',{color:'#ffffff',roughness:1,map:tex.grass()}),1/14));
  const water=drape(worldTiled(std('Water',{color:'#ffffff',roughness:.15,metalness:.2,map:tex.water()}),1/40));
  const urban=drape(worldTiled(std('Urban',{color:'#ffffff',roughness:.92,map:tex.concrete('#aaa79d')}),1/24));
  const ballast=drape(worldTiled(std('Ballast',{color:'#ffffff',roughness:1,map:tex.ballast()}),1/6));
  const pave=drape(worldTiled(std('Plaza',{color:'#ffffff',roughness:.8,map:tex.granite('#c4c1b6',128)}),1/12));

  // ---------- 地面与用地 ----------
  const g=new Batch('Ground');
  g.add(new T.PlaneGeometry(4000,4000,8,8).rotateX(-Math.PI/2),ground,[0,-.6,0]);
  const areaMat=(a:Area)=>a.v==='water'||a.k==='waterway'?water:['grass','park','meadow','forest','pitch','garden','village_green','recreation_ground'].includes(a.v)?grass:a.v==='railway'?ballast:['residential','commercial','retail'].includes(a.v)?urban:null;
  const areas=[...DATA.areas].sort((a,b)=>(a.v==='railway'?0:1)-(b.v==='railway'?0:1));
  areas.forEach((a,i)=>{const m=areaMat(a);if(!m||a.p.length<4)return;
    const y=a.v==='water'?-.45:-.5+.01*(i%20)+(m===grass?.12:0);
    if(a.k==='waterway'){g.add(ribbon(a.p.map(([x,z])=>({x,y:-.4,z})),18,1/30),water);return;}
    const geo=new T.ShapeGeometry(shapeOf(a.p));geo.rotateX(-Math.PI/2);g.add(geo,m,[0,y,0]);});
  // 北广场：半圆铺装 + 中轴
  const plaza=new T.Shape();plaza.moveTo(-150,300);plaza.lineTo(150,300);plaza.lineTo(150,230);plaza.absarc(0,300-70,150,0,Math.PI,false);plaza.lineTo(-150,300);
  const pl=new T.ShapeGeometry(new T.Shape([new T.Vector2(-158,230),new T.Vector2(158,230),new T.Vector2(158,300),new T.Vector2(-158,300)]));pl.rotateX(-Math.PI/2);g.add(pl,pave,[0,-.3,0]);
  const arc=new T.Shape();arc.absarc(0,-0,1,0,Math.PI*2,false);void plaza;void arc;
  const semi=new T.CircleGeometry(132,64,0,Math.PI);semi.rotateX(-Math.PI/2);g.add(semi,grass,[0,-.32,-300]);
  g.slab(pave,-14,14,-470,-300,-.3,-.25);
  for(const r of[100,118])g.add(new T.RingGeometry(r,r+6,64,1,0,Math.PI).rotateX(-Math.PI/2),pave,[0,-.24,-300]);
  // 南广场
  g.slab(pave,-95,95,226,375,-.3,-.25);g.slab(grass,-80,-25,250,360,-.25,-.15);g.slab(grass,25,80,250,360,-.25,-.15);
  out.push({group:g.finish(false),level:'site'});

  // ---------- 道路 ----------
  const roads=new Batch('Roads');const roadTex:Record<number,T.Material>={};
  const roadMat=(lanes:number)=>roadTex[lanes]??=drape(std(`Road${lanes}`,{map:tex.road(lanes),roughness:.88}));
  const pierMat=std('BridgePier',{color:'#bdbdb6',roughness:.85}),skirt=std('BridgeSkirt',{color:'#cfcfc9',roughness:.8});
  const foot=drape(std('Footway',{color:'#b9b4a6',roughness:.9}));
  for(const r of DATA.roads){
    if(r.p.length<2)continue;const w=ROAD_W[r.hw]??6;const lanes=Math.max(1,Math.min(6,r.lanes?parseInt(r.lanes):Math.round(w/3.6)));
    let pts=densify(r.p.map(([x,z])=>({x,y:0,z})),10);
    if(r.bridge){pts=pts.map(p=>{const y=bridgeY(p.x,p.z);return{...p,y:y>0.5?y:7};});
      // 非落客匝道的普通桥梁：两端 40 m 放坡
      const lenTo=(i:number)=>pts.slice(1,i+1).reduce((s,p,k)=>s+Math.hypot(p.x-pts[k].x,p.z-pts[k].z),0);const total=lenTo(pts.length-1);
      pts=pts.map((p,i)=>{if(bridgeY(p.x,p.z)>.5)return p;const d=Math.min(lenTo(i),total-lenTo(i));return{...p,y:Math.min(7,d/40*7)};});
    }
    if(r.layer==='-1'||r.tunnel)pts=pts.map(p=>({...p,y:0}));
    const lift=r.hw==='footway'?.05:.08+(ROAD_W[r.hw]??6)/400;
    roads.add(ribbon(pts,w,1/12,lift),r.hw==='footway'||r.hw==='pedestrian'?foot:roadMat(lanes));
    if(r.bridge){
      roads.add(ribbon(pts.map(p=>({...p,y:p.y-1.4})),w,1/12),skirt);
      let acc=0;for(let i=1;i<pts.length;i++){acc+=Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z);if(acc>28&&pts[i].y>3){acc=0;roads.add(new T.CylinderGeometry(.9,.9,pts[i].y-1.4,10),pierMat,[pts[i].x,(pts[i].y-1.4)/2,pts[i].z]);}}
    }
  }
  out.push({group:roads.finish(),level:'site'});

  // ---------- 咽喉区股道（OSM）与高架桥 ----------
  const rails=new Batch('ThroatRails');
  const trackMat=drape(std('ThroatTrack',{map:tex.track(),roughness:.85}));
  const deckMat=drape(std('Viaduct',{color:'#c4c4bd',roughness:.85}));
  const [PX0,PX1]=PLATFORM_X.value;
  for(const r of DATA.rails){
    const pts=densify(r.p.map(([x,z])=>({x,y:railY(x),z})),12);
    // 站场楼板范围内已有站内股道，咽喉段只画站台端以外
    const segs:typeof pts[]=[];let cur:typeof pts=[];
    for(const p of pts){if(p.x>PX0-2&&p.x<PX1+2&&Math.abs(p.z)<175){if(cur.length>1)segs.push(cur);cur=[];}else cur.push(p);}
    if(cur.length>1)segs.push(cur);
    for(const s of segs){rails.add(ribbon(s,3.4,1/6,.06),trackMat);rails.add(ribbon(s.map(p=>({...p,y:p.y-.02})),7.2,1/12),deckMat);
      rails.add(ribbon(s.map(p=>({...p,y:p.y-1.9})),7.2,1/12),deckMat);}
  }
  // 高架桥墩：按 X 断面聚类股道
  for(const sx of[-1,1])for(let a=(sx<0?-PX0:PX1)+16;a<1100;a+=32){const x=sx*a,zs:number[]=[];
    for(const r of DATA.rails)for(let i=1;i<r.p.length;i++){const[x1,z1]=r.p[i-1],[x2,z2]=r.p[i];if((x1-x)*(x2-x)<=0&&x1!==x2)zs.push(z1+(x-x1)/(x2-x1)*(z2-z1));}
    zs.sort((p,q)=>p-q);let start=0;
    for(let i=1;i<=zs.length;i++)if(i===zs.length||zs[i]-zs[i-1]>12){const z0=zs[start]-4,z1=zs[i-1]+4,y=railY(x);
      rails.slab(deckMat,x-1,x+1,z0,z1,y-3.2,y-1.9);
      for(let z=z0+3;z<z1;z+=11)rails.add(new T.CylinderGeometry(1,1.1,y-3.2,12),deckMat,[x,(y-3.2)/2,z]);start=i;}
  }
  out.push({group:rails.finish(),level:'site'});

  // ---------- 周边建筑（OSM，有高度者按实；无高度按 24 m）----------
  const bMats=[0,1,2,3].map(i=>{const t=tex.tower(i);t.repeat.set(1/16,1/25.6);return std(`Facade${i}`,{map:t,roughness:.6,metalness:.15});});
  const roofM=std('RoofTop',{color:'#9d9f9b',roughness:.9});
  const bld=new Batch('OSMBuildings');
  const footprints:P[][]=[];
  DATA.buildings.forEach((b,i)=>{if(b.p.length<4)return;const h=b.h??24;footprints.push(b.p);
    const geo=new T.ExtrudeGeometry(shapeOf(b.p.slice(0,-1)),{depth:h,bevelEnabled:false});geo.rotateX(-Math.PI/2);
    const groups=geo.groups.slice();const mats=[roofM,bMats[i%4]];
    // 拆分材质组
    for(const gr of groups){const sub=new T.BufferGeometry();
      const pos=geo.attributes.position,uv=geo.attributes.uv,idx=geo.index;const P2:number[]=[],U2:number[]=[];
      for(let k=gr.start;k<gr.start+gr.count;k++){const v=idx?idx.getX(k):k;P2.push(pos.getX(v),pos.getY(v),pos.getZ(v));U2.push(uv.getX(v),uv.getY(v));}
      sub.setAttribute('position',new T.Float32BufferAttribute(P2,3));sub.setAttribute('uv',new T.Float32BufferAttribute(U2,2));sub.computeVertexNormals();
      bld.add(sub,mats[gr.materialIndex??0]);}
    geo.dispose();});
  out.push({group:bld.finish(),level:'site'});

  // ---------- 补充体量：住宅/商业用地内无 OSM 建筑处按影像所见高层密度填充（非实测）----------
  const fill=new Batch('FillerMassing');
  const fillMats=[0,1,2,3].map(i=>{const t=tex.tower(i+1);t.repeat.set(1/16,1/25.6);return std(`Filler${i}`,{map:t,roughness:.7,transparent:false});});
  const roadSegs=DATA.roads.filter(r=>r.hw!=='footway'&&r.hw!=='service').flatMap(r=>r.p.slice(1).map((b,i)=>[r.p[i],b,(ROAD_W[r.hw]??6)/2] as const));
  const nearRoad=(x:number,z:number,pad:number)=>roadSegs.some(([a,b,hw])=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<hw+pad;});
  for(const a of DATA.areas){if(!['residential','commercial','retail'].includes(a.v))continue;
    const xs=a.p.map(p=>p[0]),zs=a.p.map(p=>p[1]);
    for(let x=Math.min(...xs)+20;x<Math.max(...xs)-10;x+=46)for(let z=Math.min(...zs)+22;z<Math.max(...zs)-10;z+=52){
      if(Math.abs(x)<360&&Math.abs(z)<420)continue;
      if(!pointInPoly(x,z,a.p)||footprints.some(f=>pointInPoly(x,z,f))||nearRoad(x,z,14))continue;
      const h=a.v==='residential'?54+rnd()*48:30+rnd()*80,w=16+rnd()*8,d=30+rnd()*14;
      fill.box(fillMats[(x*7+z*3)&3],x,h/2,z,w,h,d,(rnd()-.5)*.08);fill.box(roofM,x,h+.4,z,w-1,.8,d-1);
    }}
  out.push({group:fill.finish(),level:'site'});
  out[out.length-1].group.userData.filler=true;

  // ---------- 树木 ----------
  const trees:T.Vector3[]=[];
  for(const a of DATA.areas){if(!['grass','park','garden','forest','meadow'].includes(a.v))continue;
    const xs=a.p.map(p=>p[0]),zs=a.p.map(p=>p[1]);
    for(let x=Math.min(...xs);x<Math.max(...xs);x+=9)for(let z=Math.min(...zs);z<Math.max(...zs);z+=9){const jx=x+rnd()*6,jz=z+rnd()*6;if(rnd()<.75&&pointInPoly(jx,jz,a.p)&&!nearRoad(jx,jz,2))trees.push(new T.Vector3(jx,0,jz));}}
  for(const r of DATA.roads){if(!['secondary','tertiary','primary','residential'].includes(r.hw)||r.bridge||r.layer==='-1')continue;
    const pts=densify(r.p.map(([x,z])=>({x,y:0,z})),11),w=(ROAD_W[r.hw]??8)/2+2.2;
    for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],l=Math.hypot(b.x-a.x,b.z-a.z)||1,nx=-(b.z-a.z)/l,nz=(b.x-a.x)/l;
      for(const s of[-1,1]){const x=b.x+nx*w*s,z=b.z+nz*w*s;if(Math.abs(x)<240&&Math.abs(z)<230)continue;if(!nearRoad(x,z,.5))trees.push(new T.Vector3(x,0,z));}}}
  // 北广场半圆绿地
  for(let i=0;i<70;i++){const a=rnd()*Math.PI,r=24+rnd()*100;const x=Math.cos(a)*r,z=-300-Math.sin(a)*r;if(Math.abs(x)>18)trees.push(new T.Vector3(x,0,z));}
  const crownG=new T.IcosahedronGeometry(1,0),trunkG=new T.CylinderGeometry(.18,.25,1,6);
  const crown=new T.InstancedMesh(crownG,std('Crown',{color:'#ffffff',roughness:.95}),trees.length),trunk=new T.InstancedMesh(trunkG,std('Trunk',{color:'#5b4a3a'}),trees.length);
  const m=new T.Matrix4(),q=new T.Quaternion(),c=new T.Color();
  trees.forEach((p,i)=>{const s=1.7+rnd()*1.5,h=2.2+s*1.1;m.compose(new T.Vector3(p.x,h+s*.4,p.z),q,new T.Vector3(s,s*1.05,s));crown.setMatrixAt(i,m);
    c.setHSL(.24+rnd()*.06,.32+rnd()*.15,.13+rnd()*.07);crown.setColorAt(i,c);m.compose(new T.Vector3(p.x,h/2+.2,p.z),q,new T.Vector3(1,h,1));trunk.setMatrixAt(i,m);});
  crown.castShadow=true;crown.receiveShadow=true;trunk.castShadow=true;
  const tg=new T.Group();tg.name='Trees';tg.add(crown,trunk);out.push({group:tg,level:'site'});
  return out;
}
