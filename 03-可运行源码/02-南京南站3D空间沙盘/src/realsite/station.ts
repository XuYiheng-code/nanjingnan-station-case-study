import * as T from 'three';
import {Batch,tex,std,physical,worldTiled,label,ribbon,densify,drape} from './kit';
import {ROOF,BODY,WINGS,PLATFORMS,PLATFORM_X,LEVEL,DECKS,TRACK_Z} from './survey';

export type LevelId='roof'|'L3'|'L2'|'L1'|'B1'|'B2'|'site';
export type Tagged={group:T.Group;level:LevelId};

const RD=ROOF.depth.value/2;                // 225.6
const BAND=ROOF.band.halfWidth.value, BANDZ=ROOF.band.halfDepth.value;
const EAVE=ROOF.eaveY.value, RIDGE=ROOF.ridgeY.value, TOP=ROOF.bandTopY.value;
const RAIL=LEVEL.rail.value, PTOP=LEVEL.platformTop.value, WAIT=LEVEL.waiting.value;
const BW=BODY.halfWidth.value, BD=BODY.halfDepth.value;
const WI=WINGS.inner.value, WO=WINGS.outer.value, WEAVE=WINGS.eaveY.value;

// 屋盖平面：两侧边内凹，两端宽 214 m、中部 198 m
export const roofHalfW=(z:number)=>99+8*Math.pow(Math.min(1,Math.abs(z)/RD),2);
// 庑殿式坡面：取侧坡与端坡的较低值
export function roofH(x:number,z:number){
  const hw=roofHalfW(z),ax=Math.abs(x),az=Math.abs(z);
  const side=EAVE+(RIDGE-EAVE)*Math.max(0,Math.min(1,(hw-ax)/(hw-BAND)));
  const end=EAVE+(RIDGE-EAVE)*Math.max(0,Math.min(1,(RD-az)/(RD-BANDZ)));
  return Math.min(side,end);
}

function gridSurface(nx:number,nz:number,f:(u:number,v:number)=>[number,number,number],flip=false,uvScale=1/16){
  const pos:number[]=[],uv:number[]=[],idx:number[]=[];
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const[x,y,z]=f(i/nx,j/nz);pos.push(x,y,z);uv.push(x*uvScale,z*uvScale);}
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+1,c=a+nx+1,d=c+1;flip?idx.push(a,b,c,b,d,c):idx.push(a,c,b,b,c,d);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}

export function buildStation(){
  const out:Tagged[]=[];
  // ---------- 材质 ----------
  const roofMat=drape(worldTiled(std('RoofChampagne',{color:'#eadfc4',roughness:.42,metalness:.55,map:tex.roofPanel()}),1/40));
  const ceilMat=worldTiled(std('RoofSoffit',{color:'#f3efe4',roughness:.8,map:tex.ceiling(),side:T.DoubleSide}),1/24);
  const gold=std('GoldTrim',{color:'#c8a868',roughness:.35,metalness:.8});
  const bronze=std('Bronze',{color:'#8a6a3c',roughness:.45,metalness:.7});
  const sky=drape(physical('Skylight',{color:'#a9c7d2',roughness:.08,metalness:.1,transmission:0,transparent:true,opacity:.72,emissive:'#cfe4ea',emissiveIntensity:.15}));
  const curtain=std('Curtain',{map:tex.curtain(),roughness:.15,metalness:.4,transparent:true,opacity:.86});
  curtain.map!.repeat.set(1/8,1/16);
  const glassRail=physical('GlassRail',{color:'#cfe2e6',roughness:.05,transparent:true,opacity:.28,depthWrite:false});
  const wingMat=drape(std('WingRoof',{color:'#c3c8ca',roughness:.5,metalness:.5}));
  const bandMat=drape(worldTiled(std('WingBand',{color:'#d6dadb',roughness:.55,metalness:.4,map:tex.solarRoof()}),1/26));
  const concrete=worldTiled(std('Concrete',{color:'#ffffff',roughness:.88,map:tex.concrete()}),1/16);
  const deckUnder=worldTiled(std('DeckSoffit',{color:'#d6d6d0',roughness:.9,map:tex.concrete('#c9cac5')}),1/12);
  const platformMat=worldTiled(std('PlatformStone',{color:'#ffffff',roughness:.75,map:tex.platform()}),1/8);
  const yellow=std('Tactile',{color:'#e2b93a',roughness:.6});
  const white=std('EdgeWhite',{color:'#efefea',roughness:.6});
  const canopyMat=drape(std('Canopy',{color:'#d9dcdc',roughness:.45,metalness:.5}));
  const steel=std('Steel',{color:'#9aa4a8',roughness:.35,metalness:.85});
  const trackMat=std('Track',{map:tex.track(),roughness:.85});trackMat.map!.repeat.set(1,1);
  const columnMat=std('Column',{color:'#e4e0d4',roughness:.5,metalness:.2});

  // ---------- 主屋盖 ----------
  const roof=new Batch('MainRoof');
  const side=(sgn:number)=>gridSurface(20,160,(u,v)=>{const z=-RD+v*2*RD,hw=roofHalfW(z),x=sgn*(BAND+u*(hw-BAND));return[x,roofH(x,z)+.0,z];},sgn<0);
  roof.add(side(1),roofMat).add(side(-1),roofMat);
  // 中部条带（端坡区域与抬高带之下）
  roof.add(gridSurface(8,160,(u,v)=>{const z=-RD+v*2*RD,x=-BAND+u*2*BAND;return[x,Math.abs(z)<BANDZ?RIDGE:roofH(x,z),z];}),roofMat);
  // 中央抬高带：顶面、侧面与端头竖向玻璃
  roof.add(gridSurface(8,40,(u,v)=>{const x=-BAND+u*2*BAND,z=-BANDZ+v*2*BANDZ;return[x,TOP+.6*(1-Math.pow(x/BAND,2)),z];}),roofMat);
  for(const sx of[-1,1])roof.box(gold,sx*BAND,(RIDGE+TOP)/2,0,1.2,TOP-RIDGE,BANDZ*2);
  for(const sz of[-1,1]){roof.box(curtain,0,(RIDGE+TOP)/2,sz*BANDZ,BAND*2-2,TOP-RIDGE-.4,.6);roof.box(gold,0,TOP+.3,sz*BANDZ,BAND*2+1,.8,1.4);}
  // 外檐封边
  const fascia=(z0:number,z1:number,sx:number)=>{for(let k=0;k<32;k++){const za=z0+(z1-z0)*k/32,zb=z0+(z1-z0)*(k+1)/32,xa=sx*roofHalfW(za),xb=sx*roofHalfW(zb);
    const l=Math.hypot(xb-xa,zb-za);roof.add(new T.BoxGeometry(1.2,3.2,l+.2),gold,[(xa+xb)/2,EAVE-1.3,(za+zb)/2],[0,Math.atan2(xb-xa,zb-za),0]);}};
  fascia(-RD,RD,1);fascia(-RD,RD,-1);
  for(const sz of[-1,1])roof.box(gold,0,EAVE-1.3,sz*RD,roofHalfW(RD)*2,3.2,1.2);
  out.push({group:roof.finish(),level:'roof'});

  // 屋面天窗（贴合坡面）
  const skyB=new Batch('Skylights');
  const patch=(x0:number,x1:number,z0:number,z1:number,dy=.18,top=false)=>skyB.add(gridSurface(4,4,(u,v)=>{const x=x0+(x1-x0)*u,z=z0+(z1-z0)*v;return[x,(top?TOP+.6*(1-Math.pow(x/BAND,2)):roofH(x,z))+dy,z];}),sky);
  for(const x of ROOF.endSkylights.value)for(const sz of[-1,1])patch(x-5,x+5,sz*200-5,sz*200+5);
  for(const z of ROOF.slopeStripsZ.value)for(const sx of[-1,1]){if(Math.abs(z)>BANDZ)continue;patch(sx>0?37:-76,sx>0?76:-37,z-1.8,z+1.8);}
  for(const z of ROOF.bandSkylightsZ.value)patch(-16.5,16.5,z-16.5,z+16.5,.25,true);
  for(const z of[-122,-110,-98,-46,-34,-22,22,34,46,98,110,122])patch(-18,18,z-1.6,z+1.6,.25,true);
  out.push({group:skyB.finish(false),level:'roof'});

  // 屋盖底面（室内吊顶）
  const ceil=new Batch('RoofCeiling');
  ceil.add(gridSurface(40,160,(u,v)=>{const z=-RD+4+v*(2*RD-8),hw=roofHalfW(z)-4,x=-hw+u*2*hw;const h=Math.abs(x)<BAND&&Math.abs(z)<BANDZ?TOP-3:roofH(x,z)-2.6;return[x,h,z];},true),ceilMat);
  out.push({group:ceil.finish(false),level:'roof'});

  // 站名牌（南北檐口）
  const nameN=label('南京南站','','rgba(0,0,0,0)','#b3261e');nameN.transparent=true;
  const nameGroup=new T.Group();nameGroup.name='StationName';
  for(const sz of[-1,1]){const m=new T.Mesh(new T.PlaneGeometry(64,16),nameN);m.position.set(0,EAVE+7,sz*(RD-3));m.rotation.y=sz<0?Math.PI:0;nameGroup.add(m);}
  out.push({group:nameGroup,level:'roof'});

  // ---------- 立面：南 8 柱、北 6 柱（设计手记），金色圆柱 + 斗拱 ----------
  const fac=new Batch('Facades');
  for(const sz of[-1,1]){
    const z=sz*BD,n=sz>0?8:6,base=sz>0?WAIT:RAIL;
    fac.box(curtain,0,(base+EAVE-3)/2,z,BW*2,EAVE-3-base,.5);
    fac.box(curtain,0,base/2,z+sz*-.2,BW*2,base,.5);
    for(let i=0;i<n;i++){const x=-BW+10+i*(2*BW-20)/(n-1);
      fac.add(new T.CylinderGeometry(2.4,2.8,EAVE-4-base,24),gold,[x,base+(EAVE-4-base)/2,z+sz*9]);
      for(let k=0;k<4;k++)fac.box(bronze,x,EAVE-4+k*.8,z+sz*9,6+k*2.6,.8,6+k*2.6);
      if(base>0)fac.add(new T.CylinderGeometry(2.6,2.8,base,24),concrete,[x,base/2,z+sz*9]);
    }
    // 檐下吊顶
    fac.box(ceilMat,0,EAVE-3.2,z+sz*(RD-BD)/2,roofHalfW(RD)*2-2,.4,RD-BD);
  }
  // 东西侧高侧窗（两翼屋面以上）
  for(const sx of[-1,1]){fac.box(curtain,sx*BW,(WEAVE+EAVE-3)/2,0,.5,EAVE-3-WEAVE,BD*2);fac.box(curtain,sx*BW,(WAIT+WEAVE)/2,-185,.5,WEAVE-WAIT,46);fac.box(curtain,sx*BW,(WAIT+WEAVE)/2,185,.5,WEAVE-WAIT,46);}
  out.push({group:fac.finish(),level:'roof'});

  // ---------- 两翼屋面（6 跨，沿 Z 的浅拱）----------
  const wing=new Batch('Wings');
  const [rz0,rz1]=WINGS.roofZ.value,span=WINGS.ridgeSpacing.value;
  for(const sx of[-1,1]){
    for(let i=0;i<6;i++){const xa=WI+i*span,xb=Math.min(WO,xa+span);
      wing.add(gridSurface(6,1,(u,v)=>{const x=sx*(xa+(xb-xa)*u);return[x,WEAVE+2.6*Math.sin(Math.PI*u),rz0+v*(rz1-rz0)];},sx<0,1/26),wingMat);
      // 屋脊采光带
      wing.box(sky,sx*(xa+xb)/2,WEAVE+2.75,(rz0+rz1)/2,3,.12,rz1-rz0-6);
    }
    for(let z=rz0;z<=rz1;z+=WINGS.bayZ.value)wing.box(steel,sx*(WI+WO)/2,WEAVE+.4,z,WO-WI,.8,.6);
    for(const[z0,z1]of[WINGS.northBandZ.value,WINGS.southBandZ.value]){
      wing.slab(bandMat,sx*WI,sx*WINGS.bandOuter.value,z0,z1,WEAVE-1,WEAVE+.6);
      wing.slab(gold,sx*WI,sx*WINGS.bandOuter.value,z0,z0+.8,WEAVE-3,WEAVE+.9);wing.slab(gold,sx*WI,sx*WINGS.bandOuter.value,z1-.8,z1,WEAVE-3,WEAVE+.9);
      wing.slab(gold,sx*(WINGS.bandOuter.value-.8),sx*WINGS.bandOuter.value,z0,z1,WEAVE-3,WEAVE+.9);
    }
    wing.slab(gold,sx*(WO-.8),sx*WO,rz0,rz1,WEAVE-2.5,WEAVE+.4);
    // 屋盖支撑：落在站台中线
    for(const p of PLATFORMS)for(let x=WI+20;x<WO;x+=41)wing.add(new T.CylinderGeometry(.9,1.1,WEAVE-PTOP,16),columnMat,[sx*x,(WEAVE+PTOP)/2,p.z]);
  }
  out.push({group:wing.finish(),level:'roof'});

  // ---------- 轨道层：站场楼板、站台、雨棚 ----------
  const rail=new Batch('RailLevel');
  const [px0,px1]=PLATFORM_X.value, dz0=TRACK_Z.value[0]-14, dz1=TRACK_Z.value[27]+14;
  rail.slab(concrete,px0,px1,dz0,dz1,RAIL-2.6,RAIL-.05);
  rail.slab(deckUnder,px0,px1,dz0,dz1,RAIL-2.7,RAIL-2.6);
  for(const p of PLATFORMS){
    const z0=p.z-p.w/2,z1=p.z+p.w/2;
    rail.slab(platformMat,px0+4,px1-4,z0,z1,RAIL,PTOP);
    for(const e of[z0+1.2,z1-1.2])rail.slab(yellow,px0+6,px1-6,e-.3,e+.3,PTOP,PTOP+.02);
    for(const e of[z0+.15,z1-.15])rail.slab(white,px0+4,px1-4,e-.15,e+.15,PTOP,PTOP+.015);
    // 雨棚：翼外延至站台端
    for(const[a,b]of[[px0+4,-WO],[WO,px1-4]]){
      rail.slab(canopyMat,a,b,z0-.8,z1+.8,PTOP+6.6,PTOP+7.1);
      rail.slab(sky,a,b,p.z-1.2,p.z+1.2,PTOP+7.12,PTOP+7.16);
      for(let x=a+6;x<b;x+=12)rail.add(new T.CylinderGeometry(.22,.26,6.6,10),steel,[x,PTOP+3.3,p.z]);
    }
    // 站台设施：坐椅、立柱灯
    for(let x=px0+20;x<px1-20;x+=30){if(Math.abs(x)<WO&&Math.abs(Math.abs(x)-48)<16)continue;rail.box(steel,x,PTOP+.45,p.z,4,.08,.6);rail.box(steel,x,PTOP+.22,p.z,3.8,.44,.08);}
  }
  // 股道
  for(const z of TRACK_Z.value)rail.add(ribbon(densify([{x:px0,y:RAIL+.02,z},{x:px1,y:RAIL+.02,z}],20),3.4,1/6),trackMat);
  out.push({group:rail.finish(),level:'L2'});

  // ---------- 高架落客平台 ----------
  const deck=new Batch('DropOffDecks');
  const N=DECKS.north.value,S=DECKS.south.value;
  for(const d of[N,S]){
    deck.slab(concrete,d.x0,d.x1,d.z0,d.z1,d.y-1.6,d.y);
    deck.slab(drape(std('DeckPave',{color:'#9a9c98',roughness:.85})),d.x0,d.x1,d.z0,d.z1,d.y,d.y+.05);
    for(let x=d.x0+8;x<d.x1;x+=24)deck.add(new T.CylinderGeometry(1.1,1.1,d.y-1.6,14),concrete,[x,(d.y-1.6)/2,(d.z0+d.z1)/2]);
    const outer=d===N?d.z0:d.z1;deck.slab(glassRail,d.x0,d.x1,outer-.1,outer+.1,d.y,d.y+1.2);
  }
  out.push({group:deck.finish(),level:'L2'});
  // ---------- 动车组（示意，非真实车次）----------
  const tr=new Batch('Trains');
  const body=physical('TrainBody',{color:'#f2f3f1',roughness:.25,metalness:.15,clearcoat:.6,clearcoatRoughness:.2});
  const win=std('TrainWindow',{color:'#1d2a30',roughness:.15,metalness:.6});
  const stripe=std('TrainStripe',{color:'#b3261e',roughness:.4});
  const bogie=std('Bogie',{color:'#2b2f31',roughness:.7,metalness:.4});
  const prof=new T.Shape();const W=1.68,H=3.7,B=RAIL+1.0;
  prof.moveTo(-W,0);prof.lineTo(W,0);prof.lineTo(W,H*.62);prof.quadraticCurveTo(W,H,0,H);prof.quadraticCurveTo(-W,H,-W,H*.62);prof.closePath();
  const placeTrain=(z:number,x0:number,cars:number,dir:1|-1)=>{
    const len=cars*25.5-12;
    const g=new T.ExtrudeGeometry(prof,{depth:len,bevelEnabled:false,curveSegments:8});g.rotateY(Math.PI/2);
    tr.add(g,body,[x0,B,z]);
    tr.box(win,x0+len/2,B+2.35,z,len-2,.75,W*2+.04);
    tr.box(stripe,x0+len/2,B+1.35,z,len-1,.28,W*2+.05);
    for(let c=0;c<cars;c++)for(const o of[3,22.5])tr.box(bogie,x0+c*25.5+o,B-.45,z,3,.8,2.6);
    // 车头：半椭球
    const nose=new T.SphereGeometry(1,20,12,0,Math.PI*2,0,Math.PI/2);nose.rotateZ(-Math.PI/2);void dir;
    for(const end of[0,1]){const n=nose.clone();if(end===0)n.rotateZ(Math.PI);tr.add(n,body,[end?x0+len:x0,B+1.55,z],undefined,[end?12:12,1.75,W]);}
  };
  const tz=TRACK_Z.value;
  placeTrain(tz[3],-150,16,1);placeTrain(tz[8],-120,8,1);placeTrain(tz[13],-40,16,-1);placeTrain(tz[18],-205,8,1);placeTrain(tz[22],-90,16,-1);placeTrain(tz[25],60,8,1);
  out.push({group:tr.finish(),level:'L2'});
  return out;
}
