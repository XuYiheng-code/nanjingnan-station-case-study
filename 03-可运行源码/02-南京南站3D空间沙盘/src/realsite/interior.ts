import * as T from 'three';
import {Batch,tex,std,physical,worldTiled,label,rnd} from './kit';
import {BODY,WINGS,PLATFORMS,LEVEL,INTERIOR,PARKING_REGIONS,TRACK_Z,PLATFORM_X} from './survey';
import type {Tagged} from './station';

const BW=BODY.halfWidth.value, BD=BODY.halfDepth.value, WO=WINGS.outer.value;
const RAIL=LEVEL.rail.value, PTOP=LEVEL.platformTop.value, WAIT=LEVEL.waiting.value, UG=LEVEL.underground.value, MP=LEVEL.metroPlatform.value;
const [SX0,SX1]=INTERIOR.stairX.value, GATE=INTERIOR.waitingGateX.value, EXIT=INTERIOR.exitStairX.value;

// 水平楼板（带洞口）：Shape 的 y = −z
function floorWithHoles(x0:number,x1:number,z0:number,z1:number,holes:[number,number,number,number][],thick:number){
  const s=new T.Shape();s.moveTo(x0,-z0);s.lineTo(x1,-z0);s.lineTo(x1,-z1);s.lineTo(x0,-z1);s.closePath();
  for(const[a,b,c,d]of holes){const h=new T.Path();h.moveTo(a,-c);h.lineTo(a,-d);h.lineTo(b,-d);h.lineTo(b,-c);h.closePath();s.holes.push(h);}
  const g=new T.ExtrudeGeometry(s,{depth:thick,bevelEnabled:false,curveSegments:1});g.rotateX(-Math.PI/2);return g;
}
// 扶梯组：两部扶梯 + 中间楼梯。axis='x' 时沿 X 从 (a0,y0) 到 (a1,y1)，fixed 为 Z；axis='z' 反之
function escalator(b:Batch,m:{body:T.Material;step:T.Material;rail:T.Material},a0:number,y0:number,a1:number,y1:number,fixed:number,width:number,axis:'x'|'z'='x'){
  const da=a1-a0,dy=y1-y0,l=Math.hypot(da,dy),w=Math.max(width,3.6);
  const lanes=[-w/2+.7,0,w/2-.7];
  lanes.forEach((o,i)=>{
    const across=i===1?Math.max(1.2,w-3.2):1.15;
    const parts:[number,number,number][]=[[0,0,across]];
    if(i!==1)parts.push([.6,-.62,.06],[.6,.62,.06]);
    parts.forEach(([up,off,thick],k)=>{
      const mat=k>0?m.rail:i===1?m.step:m.body,h=k>0?1:.35;
      if(axis==='x')b.add(new T.BoxGeometry(l,h,thick),mat,[(a0+a1)/2,(y0+y1)/2+up,fixed+o+off],[0,0,Math.atan2(dy,da)]);
      else b.add(new T.BoxGeometry(thick,h,l),mat,[fixed+o+off,(y0+y1)/2+up,(a0+a1)/2],[Math.atan2(-dy,da),0,0]);
    });
  });
}

export function buildInterior(){
  const out:Tagged[]=[];
  const granite=worldTiled(std('HallGranite',{color:'#ffffff',roughness:.38,metalness:.05,map:tex.granite()}),1/9.6);
  const graniteWarm=worldTiled(std('ArrivalGranite',{color:'#ffffff',roughness:.45,map:tex.granite('#c7c2b8',128)}),1/9.6);
  const concrete=worldTiled(std('Concrete2',{color:'#ffffff',roughness:.9,map:tex.concrete('#a9aca8')}),1/16);
  const slabEdge=std('SlabEdge',{color:'#d8d4c8',roughness:.6});
  const glass=physical('Balustrade',{color:'#d8eaee',roughness:.04,transparent:true,opacity:.25,depthWrite:false});
  const steel=std('Steel2',{color:'#a7b0b3',roughness:.3,metalness:.85});
  const escBody=std('EscBody',{color:'#cfd3d3',roughness:.35,metalness:.6}),escStep=std('EscStep',{color:'#5d6366',roughness:.6,metalness:.4});
  const gateMat=std('Gate',{color:'#d5d9da',roughness:.3,metalness:.6}),gateTop=std('GateTop',{color:'#2b6f7a',roughness:.4});
  const shop=std('ShopFront',{color:'#f1ece0',roughness:.5}),shopGlass=std('ShopGlass',{color:'#9fb8bd',roughness:.1,metalness:.3,emissive:'#fff3d6',emissiveIntensity:.25});
  const column=std('HallColumn',{color:'#ece6d6',roughness:.35,metalness:.25});
  const pier=std('Pier',{color:'#c9c9c3',roughness:.85});
  const seatMat=std('Seat',{color:'#8d989c',roughness:.35,metalness:.7});
  const metroFloor=worldTiled(std('MetroFloor',{color:'#ffffff',roughness:.45,map:tex.granite('#d3d3cc',96)}),1/8);
  const parkFloor=worldTiled(std('ParkFloor',{color:'#ffffff',roughness:.9,map:tex.concrete('#8b938e')}),1/10);
  const wallMat=std('Wall',{color:'#e7e3d9',roughness:.7});
  const signMat=std('SignBoard',{color:'#1c4b55',roughness:.5,emissive:'#1c4b55',emissiveIntensity:.35});
  const escM={body:escBody,step:escStep,rail:glass};

  // ================= L3 高架候车层 +22.4 =================
  const l3=new Batch('L3_WaitingHall');
  const holes:[number,number,number,number][]=[];
  for(const p of PLATFORMS){const w=Math.min(6,p.w-2.5);for(const sx of[-1,1])holes.push(sx>0?[SX0,SX1,p.z-w/2,p.z+w/2]:[-SX1,-SX0,p.z-w/2,p.z+w/2]);}
  for(const x of[-40,-14,14,40])holes.push([x-2.6,x+2.6,-BD+40,-BD+58]);
  l3.add(floorWithHoles(-BW,BW,-BD,BD,holes,1.4),granite,[0,WAIT-1.4,0]);
  for(const p of PLATFORMS){const w=Math.min(6,p.w-2.5);
    for(const sx of[-1,1]){
      // 下站台扶梯：检票口在内侧，向外下行
      escalator(l3,escM,sx*(SX0+.5),WAIT,sx*(SX0+.5+15.2),PTOP,p.z,w);
      // 洞口栏板
      for(const e of[p.z-w/2,p.z+w/2])l3.slab(glass,sx*SX0,sx*SX1,e-.05,e+.05,WAIT,WAIT+1.15);
      l3.slab(glass,sx*SX1,sx*(SX1+.1),p.z-w/2,p.z+w/2,WAIT,WAIT+1.15);
      // 检票闸机
      for(let k=-4;k<=4;k++){const z=p.z+k*1.3;if(Math.abs(k)===0)continue;l3.box(gateMat,sx*GATE,WAIT+.55,z,1.8,1.1,.28);l3.box(gateTop,sx*GATE,WAIT+1.12,z,1.8,.06,.3);}
      // 检票口牌（不编号，避免冒充真实口号）
      l3.box(signMat,sx*(GATE-1),WAIT+5.2,p.z,.3,1.6,8);
    }
  }
  // 候车座椅（中央通道两侧）
  const seatRows:T.Matrix4[]=[];
  for(let z=-170;z<=175;z+=2.4){
    if(PLATFORMS.some(p=>Math.abs(z-p.z)<4.2))continue;
    for(const x0 of[-30,-22.5,-15,8,15.5,23])seatRows.push(new T.Matrix4().makeTranslation(x0+3.2,WAIT+.23,z));
  }
  // 商业界面 + 夹层
  for(const sx of[-1,1]){
    for(let z=-180;z<180;z+=15){l3.box(shop,sx*(BW-5.5),WAIT+3,z,9,6,12.5);l3.box(shopGlass,sx*(BW-10.05),WAIT+2.4,z,.12,3.6,11);}
    l3.slab(slabEdge,sx*(BW-12),sx*BW,-185,185,WAIT+6.2,WAIT+6.8);
    l3.slab(glass,sx*(BW-12.1),sx*(BW-12),-185,185,WAIT+6.8,WAIT+7.9);
  }
  // 大厅柱网：柱落在站台中线
  PLATFORMS.forEach((p,i)=>{for(const x of[-22,22,...(i%2?[]:[-66,66])])l3.add(new T.CylinderGeometry(.9,1.05,17.5,24),column,[x,WAIT+8.75,p.z]);});
  // 南北进站口区：安检与入口闸
  for(const sz of[-1,1]){for(let x=-30;x<=30;x+=10){l3.box(gateMat,x,WAIT+1,sz*(BD-12),3,2,6);l3.box(gateTop,x,WAIT+2.05,sz*(BD-12),3,.1,6);}}
  // 北侧进站厅（+12.4）至候车层扶梯
  for(const x of[-40,-14,14,40])escalator(l3,escM,-BD+40,RAIL,-BD+40+17.3,WAIT,x,5,'z');
  const l3g=l3.finish();
  const seats=new T.InstancedMesh(new T.BoxGeometry(6.2,.12,.56),seatMat,seatRows.length);seatRows.forEach((m,i)=>seats.setMatrixAt(i,m));seats.castShadow=true;seats.receiveShadow=true;l3g.add(seats);
  const backs=new T.InstancedMesh(new T.BoxGeometry(6.2,.5,.06),seatMat,seatRows.length);seatRows.forEach((m,i)=>backs.setMatrixAt(i,m.clone().multiply(new T.Matrix4().makeTranslation(0,.45,.28))));l3g.add(backs);
  out.push({group:l3g,level:'L3'});

  // ================= L2 站台层附加：北进站厅、出站扶梯 =================
  const l2=new Batch('L2_Additions');
  // 北侧进站厅：位于站场北缘与北立面之间，标高 +12.4
  l2.slab(granite,-BW,BW,-BD,TRACK_Z.value[0]-14,RAIL-1.2,RAIL);
  for(let x=-50;x<=50;x+=12.5){l2.box(gateMat,x,RAIL+1,-BD+22,3,2,6);}
  for(const p of PLATFORMS)for(const sx of[-1,1]){
    const w=Math.min(5,p.w-3);
    escalator(l2,escM,sx*EXIT,PTOP,sx*(EXIT+23.6),0,p.z,w);
    l2.slab(std('Opening',{color:'#222a2c',roughness:1}),sx*EXIT,sx*(EXIT+16),p.z-w/2,p.z+w/2,PTOP+.01,PTOP+.03);
    for(const e of[p.z-w/2,p.z+w/2])l2.slab(glass,sx*EXIT,sx*(EXIT+16),e-.05,e+.05,PTOP,PTOP+1.15);
    l2.box(signMat,sx*(EXIT-2),PTOP+3.4,p.z,.3,1.2,w+1);
  }
  out.push({group:l2.finish(),level:'L2'});

  // ================= L1 到达换乘层 ±0 =================
  const l1=new Batch('L1_Arrival');
  const [PX0,PX1]=PLATFORM_X.value, zN=TRACK_Z.value[0]-14, zS=TRACK_Z.value[27]+14;
  l1.slab(graniteWarm,-BW,BW,-BD,BD,-.5,0);
  l1.slab(concrete,-WO,-BW,zN,zS,-.5,-.02);l1.slab(concrete,BW,WO,zN,zS,-.5,-.02);
  // 桥墩：支撑站场楼板
  for(let x=PX0+10;x<PX1;x+=24)for(const p of PLATFORMS){if(Math.abs(x)<BW-4&&Math.abs(p.z)<150&&Math.abs(x)>8&&Math.abs(x)<60)continue;
    l1.add(new T.CylinderGeometry(1,1.1,RAIL-2.7,16),pier,[x,(RAIL-2.7)/2,p.z]);}
  // 出站通道：沿 Z，宽 12 m，玻璃隔断
  for(const sx of[-1,1]){
    l1.slab(graniteWarm,sx*(EXIT+8),sx*(EXIT+32),zN,zS,-.02,.02);
    for(const e of[EXIT+8,EXIT+32])l1.slab(glass,sx*e-.05,sx*e+.05,zN,zS,0,3);
    // 出站检票
    for(let k=-5;k<=5;k++)l1.box(gateMat,sx*(EXIT+20),.55,-BD+40+k*1.4,1.8,1.1,.28);
    // 东西侧出租车与社会车辆通道
    l1.slab(std('Asphalt2',{color:'#5a5e60',roughness:.85}),sx*(EXIT+40),sx*(WO-6),zN+10,zS-10,0,.03);
  }
  // 到达大厅：问询、售票、商业
  for(const sz of[-1,1]){l1.box(shop,0,2.5,sz*120,18,5,10);l1.box(signMat,0,6.2,sz*120,18,1.2,.3);}
  for(let z=-150;z<=150;z+=25)for(const sx of[-1,1])l1.box(shop,sx*(BW-6),2.4,z,10,4.8,14);
  // 下行地下一层扶梯（地铁与车库）
    for(const z of[-100,-40,40,100])for(const sx of[-1,1]){escalator(l1,escM,sx*14,0,sx*(14+13.9),UG,z,4);l1.slab(std('Void',{color:'#1d2426'}),sx*14,sx*28,z-2,z+2,.01,.03);}
  // 南北出站口
  for(const sz of[-1,1])for(let x=-60;x<=60;x+=20)l1.box(glass,x,2.5,sz*BD,16,5,.2);
  out.push({group:l1.finish(),level:'L1'});

  // ================= B1 地下一层 −8 =================
  const b1=new Batch('B1_Underground');
  const M=INTERIOR.metroMain.value, MN=INTERIOR.metroNorth.value;
  for(const r of[M,MN]){
    b1.slab(metroFloor,r.x0,r.x1,r.z0,r.z1,UG-.5,UG);
    for(const[x0,x1,z0,z1]of[[r.x0,r.x0+.4,r.z0,r.z1],[r.x1-.4,r.x1,r.z0,r.z1],[r.x0,r.x1,r.z0,r.z0+.4],[r.x0,r.x1,r.z1-.4,r.z1]] as const)b1.slab(wallMat,x0,x1,z0,z1,UG,UG+5);
    for(let x=r.x0+8;x<r.x1;x+=12)for(let z=r.z0+8;z<r.z1;z+=12)b1.add(new T.CylinderGeometry(.5,.5,5,12),column,[x,UG+2.5,z]);
    // 付费区闸机线
    const gz=(r.z0+r.z1)/2;for(let x=r.x0+6;x<r.x1-6;x+=1.4)b1.box(gateMat,x,UG+.55,gz,.28,1.1,1.8);
  }
  // 组间换乘通道
  b1.slab(metroFloor,-6,6,MN.z1,M.z0,UG-.5,UG);for(const sx of[-1,1])b1.slab(wallMat,sx*6-.2,sx*6+.2,MN.z1,M.z0,UG,UG+4);
  // 地下车库（区域示意）
  const stall=worldTiled(std('Stall',{color:'#ffffff',roughness:.9,map:(()=>{const t=tex.concrete('#7f8782');return t;})()}),1/10);
  for(const p of PARKING_REGIONS){if(p.level!=='underground')continue;
    b1.slab(parkFloor,p.x-p.w/2,p.x+p.w/2,p.z-p.d/2,p.z+p.d/2,UG-.5,UG);
    for(let x=p.x-p.w/2+8;x<p.x+p.w/2;x+=8.4)for(let z=p.z-p.d/2+6;z<p.z+p.d/2;z+=16.8){b1.box(column,x,UG+1.8,z,.6,3.6,.6);}
    for(let x=p.x-p.w/2+3;x<p.x+p.w/2-3;x+=2.6)for(const dz of[-p.d/4,p.d/4])b1.box(std('StallLine',{color:'#e6e6d8'}),x,UG+.01,p.z+dz,.12,.02,5);
  }
  void stall;
  out.push({group:b1.finish(),level:'B1'});

  // ================= B2 地铁站台 −16.6 =================
  const b2=new Batch('B2_Metro');
  const trk=std('MetroTrack',{map:tex.track(),roughness:.85});
  // 1/3 号线：两座岛式站台沿 Z（同台换乘组）
  for(const x of[-12,12]){b2.slab(metroFloor,x-6,x+6,-110,110,MP-1.1,MP);for(const e of[x-5.2,x+5.2])b2.slab(std('MetroEdge',{color:'#e2b93a'}),e-.25,e+.25,-110,110,MP,MP+.02);}
  for(const x of[-21.5,-2.5,2.5,21.5])b2.add(new T.PlaneGeometry(3.2,230).rotateX(-Math.PI/2),trk,[x,MP-1.08,0]);
  for(const x of[-12,12])for(let z=-100;z<=100;z+=20)b2.add(new T.CylinderGeometry(.45,.45,4.5,12),column,[x,MP+2.25,z]);
  for(const x of[-12,12])for(const z of[-60,40])escalator(b2,escM,z,MP,z+14.9,UG,x,4,'z');
  // 6/S1/S3：北广场下方，沿 X 方向（方位待核）
  for(const z of[-345,-305]){b2.slab(metroFloor,-85,85,z-6,z+6,MP-1.1,MP);}
  for(const z of[-354.5,-335.5,-314.5,-295.5])b2.add(new T.PlaneGeometry(190,3.2).rotateX(-Math.PI/2),trk,[0,MP-1.08,z]);
  out.push({group:b2.finish(),level:'B2'});

  // 地铁列车（示意）
  const mt=new Batch('MetroTrains');const mBody=std('MetroBody',{color:'#d9dde0',roughness:.3,metalness:.5});
  mt.box(mBody,-21.5,MP+.5,0,3,3.6,140);mt.box(std('Line1',{color:'#1688b8'}),-21.5,MP+.9,0,3.05,.4,140.1);
  mt.box(mBody,2.5,MP+.5,-10,3,3.6,120);mt.box(std('Line3',{color:'#449964'}),2.5,MP+.9,-10,3.05,.4,120.1);
  mt.box(mBody,20,MP+.5,-314.5,120,3.6,3);mt.box(std('LineS1',{color:'#159b9b'}),20,MP+.9,-314.5,120.1,.4,3.05);
  out.push({group:mt.finish(),level:'B2'});

  // 地面停车场（P1、P3、P8 区域示意）
  const sp=new Batch('SurfaceParking');
  for(const p of PARKING_REGIONS){if(p.level!=='surface')continue;
    sp.slab(std('LotAsphalt',{color:'#5d6264',roughness:.9}),p.x-p.w/2,p.x+p.w/2,p.z-p.d/2,p.z+p.d/2,0,.06);
    for(let x=p.x-p.w/2+3;x<p.x+p.w/2-3;x+=(p.id==='P1'?4.2:2.6))for(const dz of[-p.d/4,p.d/4])sp.box(std('StallLine',{color:'#e6e6d8'}),x,.07,p.z+dz,.12,.02,p.id==='P1'?12:5);
  }
  out.push({group:sp.finish(false),level:'site'});
  // 地下层底座：仅在地下一层/地铁站台视图显示，给悬空楼板一个参照面
  const ub=new Batch('UndergroundBase');
  const soilMat=worldTiled(std('Soil',{color:'#ffffff',roughness:1,map:tex.concrete('#6e675c')}),1/40);
  ub.add(new T.PlaneGeometry(1400,1400).rotateX(-Math.PI/2),soilMat,[0,MP-1.6,0]);
  const outline=std('Footprint',{color:'#a5483c',roughness:.6});
  for(const[x0,x1,z0,z1]of[[-BW,BW,-BD,-BD+.8],[-BW,BW,BD-.8,BD],[-BW,-BW+.8,-BD,BD],[BW-.8,BW,-BD,BD]] as const)ub.slab(outline,x0,x1,z0,z1,UG+.02,UG+.32);
  out.push({group:ub.finish(false),level:'B1'});
  void label;void rnd;void steel;
  return out;
}
