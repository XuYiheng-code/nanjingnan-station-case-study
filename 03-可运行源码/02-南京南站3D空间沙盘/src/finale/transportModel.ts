import * as T from 'three';
import {MeshKit} from '../architecture/meshKit';
import {slabWithOpenings,type SlabOpening} from '../architecture/circulation';
import {PARKING,METRO_GROUPS,METRO_LINES,METRO_OPENING_SOURCE,SHARED_ENTRY,parkingSpaces} from './transportData';

type Materials=Record<'concrete'|'floor'|'garageFloor'|'white'|'steel'|'dark'|'yellow'|'red'|'glass'|'lamp'|'asphalt',T.Material>;
type Helpers={
  board:(title:string,sub?:string,bg?:string)=>T.Material;
  ribbon:(k:MeshKit,m:T.Material,points:T.Vector3Tuple[],width:number,offset?:number)=>T.CatmullRomCurve3;
  escalator:(k:MeshKit,a:T.Vector3Tuple,b:T.Vector3Tuple,w?:number)=>void;
};

function distanceToRoute(x:number,z:number,points:T.Vector3Tuple[]){
  return Math.min(...points.slice(1).map((b,i)=>{
    const a=points[i],dx=b[0]-a[0],dz=b[2]-a[2];
    const t=T.MathUtils.clamp(((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz||1),0,1);
    return Math.hypot(x-a[0]-t*dx,z-a[2]-t*dz);
  }));
}

export function createTransportModel(m:Materials,h:Helpers){
  const parking=new T.Group(),access=new T.Group(),metro=new T.Group(),context=new T.Group();
  const walkSegments=PARKING.flatMap(p=>p.walkway?.slice(1).map((b,i)=>({a:p.walkway![i],b}))??[]);
  const groundOpenings:SlabOpening[]=[];
  // Apertures follow each estimated descending road, not an entire car-park rectangle.
  for(const p of PARKING.filter(p=>p.level==='underground'))for(const e of p.entrances){
    const curve=new T.CatmullRomCurve3(e.points.map(v=>new T.Vector3(...v)),false,'centripetal');
    for(let i=0;i<8;i++){
      const a=curve.getPoint(i/8),b=curve.getPoint((i+1)/8);
      groundOpenings.push({x0:Math.min(a.x,b.x)-7,x1:Math.max(a.x,b.x)+7,z0:Math.min(a.z,b.z)-7,z1:Math.max(a.z,b.z)+7});
    }
  }
  const plate=(k:MeshKit,title:string,sub:string,p:T.Vector3Tuple,w:number,ry=0,bg='#245c64')=>k.add(new T.PlaneGeometry(w,w/4),h.board(title,sub,bg),p,[0,ry,0]);
  const common=new MeshKit('P1_P2_SharedEntry');
  h.ribbon(common,m.asphalt,SHARED_ENTRY,11,.035);
  plate(common,'P1 / P2','大车靠左 · 小车靠右',[365,4,173],13,Math.PI/2);
  access.add(common.finish());

  for(const p of PARKING){
    if(!p.bounds)continue;
    const {x,z,width,depth,displayY:y}=p.bounds,below=p.level==='underground';
    const k=new MeshKit(`Parking_${p.id}`),routes=[...p.entrances.map(e=>e.points),...(p.walkway?[p.walkway]:[])];
    const near=(px:number,pz:number,pad=10)=>routes.some(r=>distanceToRoute(px,pz,r)<pad);
    if(below)k.box(m.garageFloor,x,y-.3,z,width,.6,depth);
    else slabWithOpenings(k,m.asphalt,{x,y:y-.04,z,w:width,h:.08,d:depth},groundOpenings);
    const stall= p.id==='P1'?{w:13,d:5.8}:{w:5.4,d:2.9};
    for(const s of parkingSpaces(p)){
      for(const side of [-1,1])k.box(m.white,s.x,s.y+.015,s.z+side*stall.d/2,stall.w,.025,.07);
      k.box(m.white,s.x-stall.w/2,s.y+.015,s.z,.07,.025,stall.d);
      k.box(m.yellow,s.x-stall.w/2+.6,s.y+.09,s.z,.13,.16,stall.d*.6);
    }
    if(below){
      // Short wall segments omit vehicle and pedestrian portals instead of sealing them.
      for(const side of [-1,1]){
        for(let dz=-depth/2+3;dz<depth/2;dz+=6)if(!near(x+side*width/2,z+dz,18))k.box(m.concrete,x+side*width/2,y+2.35,z+dz,.4,4.7,6);
        for(let dx=-width/2+3;dx<width/2;dx+=6)if(!near(x+dx,z+side*depth/2,18))k.box(m.concrete,x+dx,y+2.35,z+side*depth/2,6,4.7,.4);
      }
      for(let dx=-width/2+10;dx<width/2-6;dx+=24)for(let dz=-depth/2+8;dz<depth/2-5;dz+=24){
        if(near(x+dx,z+dz,9))continue;
        k.box(m.concrete,x+dx,y+2.35,z+dz,.8,4.7,.8);
        k.box(m.yellow,x+dx,y+.75,z+dz,.84,1.2,.84);
        k.box(m.dark,x+dx,y+.95,z+dz,.86,.13,.86);
      }
      for(let dz=-depth/2+12;dz<depth/2-6;dz+=24){
        k.box(m.concrete,x,y+4.8,z+dz,width,.5,.65);
        for(let dx=-width/2+12;dx<width/2-5;dx+=24)k.box(m.lamp,x+dx,y+4.5,z+dz+3,6,.06,.18);
      }
      for(const side of [-1,1])k.beam(m.red,[x+side*width*.22,y+4.05,z-depth/2+2],[x+side*width*.22,y+4.05,z+depth/2-2],.08);
    }
    for(let dz=-depth/2+8;dz<depth/2-5;dz+=12)k.box(m.yellow,x+4,y+.04,z+dz,.14,.04,4);
    plate(k,p.id,below?'地下停车 / Parking':'地面停车 / Parking',[x,y+3.6,z],14);
    if(!below)for(const side of [-1,1])k.pole(m.steel,x+side*7,y+1.8,z,.07,3.6);
    if(p.id==='P1'){
      for(const s of parkingSpaces(p).filter((_,i)=>i%7===0)){
        k.box(m.white,s.x,s.y+1.9,s.z,10.8,2.8,2.6);
        k.box(m.dark,s.x,s.y+2.3,s.z+1.31,9.7,1,.04);
        for(const dx of [-3.8,3.8])for(const dz of [-1.2,1.2])k.add(new T.CylinderGeometry(.47,.47,.24,12),m.dark,[s.x+dx,s.y+.5,s.z+dz],[Math.PI/2,0,0]);
      }
    }
    if(p.id==='P8'){
      // Partial overhead cover is visible in the operator photo; its geometry is estimated.
      const cover=new MeshKit('P8_OverheadCover');
      cover.box(m.concrete,x-23,7.2,z,55,.9,depth);
      for(const dx of [-42,-5])for(const dz of [-26,26])cover.pole(m.concrete,x+dx,3.4,z+dz,.65,6.8);
      k.group.add(cover.finish());
    }
    const group=k.finish();
    group.userData={facilityId:p.id,level:p.level,bounds:p.bounds,verifiedGeometry:false,entryIds:p.entrances.map(e=>e.id)};
    (below?parking:access).add(group);

    const entrances=new MeshKit(`Entrances_${p.id}`);
    for(const e of p.entrances){
      const path=h.ribbon(entrances,m.asphalt,e.points,8.5,.04);
      for(let i=0;i<36;i++){
        const pt=path.getPoint(i/35),d=path.getTangent(i/35),n=new T.Vector3(-d.z,0,d.x).normalize();
        if(i%3===0)entrances.box(m.yellow,pt.x,pt.y+.08,pt.z,.14,.03,2.2,Math.atan2(d.x,d.z));
        if(below&&!(p.id==='P2'&&e.role==='shared'&&pt.y>-.8))for(const side of [-1,1])entrances.box(m.concrete,pt.x+n.x*side*4.6,pt.y+.65,pt.z+n.z*side*4.6,.35,1.3,2.8,Math.atan2(d.x,d.z));
      }
      const mouth=e.points[e.role==='exit'?e.points.length-1:0];
      plate(entrances,p.id,e.role==='exit'?'驶离 / Exit':'接入 / Access',[mouth[0],mouth[1]+3.5,mouth[2]],7,Math.PI/2);
    }
    const eg=entrances.finish();eg.userData={facilityId:p.id,verifiedGeometry:false};access.add(eg);
    if(p.walkway){
      const walk=new MeshKit(`Walkway_${p.id}`);
      for(let i=1;i<p.walkway.length;i++){
        const a=p.walkway[i-1],b=p.walkway[i],ay=a[1],by=b[1];
        if(p.id==='P8'&&Math.abs(ay-by)>1)h.escalator(walk,a,b,4);
        else h.ribbon(walk,m.floor,[a,b],6,.035);
        const path=new T.LineCurve3(new T.Vector3(...a),new T.Vector3(...b)),length=path.getLength(),dir=path.getTangent(0),n=new T.Vector3(-dir.z,0,dir.x).normalize();
        for(const side of [-1,1]){
          for(let j=0;j<length;j+=2){
            const start=path.getPoint(j/length).addScaledVector(n,side*3.1),end=path.getPoint(Math.min(j+2,length)/length).addScaledVector(n,side*3.1),mid=start.clone().lerp(end,.5);
            const junction=walkSegments.some(s=>!(s.a===a&&s.b===b)&&Math.abs(mid.y-(s.a[1]+s.b[1])/2)<1&&distanceToRoute(mid.x,mid.z,[s.a,s.b])<3.5);
            if(junction)continue;
            walk.beam(m.steel,[start.x,start.y+1.08,start.z],[end.x,end.y+1.08,end.z],.05);
            if(j%4===0)walk.pole(m.steel,start.x,start.y+.54,start.z,.035,1.08);
          }
        }
      }
      const wg=walk.finish();wg.userData={facilityId:p.id,verifiedGeometry:false,pedestrian:true};(below?parking:access).add(wg);
    }
  }

  const lineMats=Object.fromEntries(METRO_LINES.map(l=>[l.id,new T.MeshStandardMaterial({name:`Line_${l.id}`,color:l.color,roughness:.5})]));
  const main=new MeshKit('Metro_Main_Platforms'),mainHall=new MeshKit('Metro_Main_Concourse');
  const {concourseDisplayY:cy,trackDisplayY:ty,platformDisplayY:py}=METRO_GROUPS.main;
  const holes:SlabOpening[]=[-130,0,130].flatMap(z=>[-1,1].map(s=>({x0:s<0?-13:9,x1:s<0?-9:13,z0:z-13,z1:z+13})));
  slabWithOpenings(mainHall,m.floor,{x:0,y:cy-.35,z:0,w:60,h:.7,d:411},holes);
  main.box(m.concrete,0,ty-.4,0,52,.8,411);
  for(const x of [-26,26])main.box(m.concrete,x,ty+3.5,0,.5,7,411);
  const screen=(k:MeshKit,x:number,z:number,length:number,ry:number,color:T.Material,platformY:number)=>{
    const g=new MeshKit('ScreenDoors');
    g.box(m.glass,0,platformY+1.15,0,.075,2.3,length);
    g.box(color,0,platformY+2.45,0,.12,.25,length);
    g.box(m.steel,0,platformY+.12,0,.16,.25,length);
    for(let s=-length/2;s<=length/2;s+=2.8){g.box(m.steel,0,platformY+1.2,s,.11,2.4,.085);g.box(m.dark,0,platformY+1.3,s+.2,.12,.18,.12);}
    const built=g.finish();built.position.set(x,0,z);built.rotation.y=ry;k.group.add(built);
  };
  for(const x of [-12.5,12.5]){
    main.box(m.floor,x,py-.5,0,8,1,405);
    for(const side of [-1,1]){
      main.box(m.yellow,x+side*3.5,py+.035,0,.3,.04,400);
      screen(main,x+side*3.95,0,400,0,lineMats[side<0?'1':'3'],py);
    }
    for(let z=-192;z<=192;z+=24){
      main.box(lineMats['1'],x,py+2.7,z,.7,5.4,.7);
      main.box(m.steel,x,py+.3,z,.72,.6,.72);
      main.box(m.lamp,x,py+4.9,z,5,.06,.16);
    }
    plate(main,'1  /  3',x<0?'北行 · 八卦洲大桥南 / 林场':'南行 · 1号线 / 秣陵',[x,py+3.2,60],7);
  }
  for(const x of [-22,-4,4,22]){
    main.box(m.dark,x,ty+.08,0,3.2,.16,408);
    for(const dx of [-.7175,.7175])main.box(m.steel,x+dx,ty+.24,0,.1,.15,408);
  }
  for(const z of [-130,0,130])for(const s of [-1,1]){
    h.escalator(main,[s*11,cy,z+12],[s*11,py,z-12],2.2);
    for(let j=0;j<6;j++)mainHall.box(m.steel,s*(3+j*1.1),cy+.55,z+26,.4,1.1,1.8);
  }
  for(const z of [-155,-55,55,155])plate(mainHall,'地铁 1 · 3','换乘 6 / S1 / S3',[0,cy+3.5,z],13);
  const mainPlatform=main.finish();mainPlatform.userData={lines:['1','3'],trackCount:4,platformCount:2,verifiedElevation:null,orientationVerified:false};
  metro.add(mainPlatform,mainHall.finish());

  const north=new MeshKit('Metro_North_Platforms'),northHall=new MeshKit('Metro_North_Concourse');
  const {concourseDisplayY:ncy,trackDisplayY:nty,platformDisplayY:npy}=METRO_GROUPS.north;
  const platformZ=[-319,-292,-265],northHoles=platformZ.flatMap(z=>[-85,85].map(x=>({x0:x-13,x1:x+13,z0:z-1.5,z1:z+1.5})));
  slabWithOpenings(northHall,m.floor,{x:0,y:ncy-.35,z:-292,w:282,h:.7,d:64},northHoles);
  north.box(m.concrete,0,nty-.4,-292,282,.8,64);
  for(const z of [-324,-260])north.box(m.concrete,0,nty+3.5,z,282,7,.4);
  for(const z of platformZ){
    const center=z===-292,w=center?9:7;
    north.box(m.floor,0,npy-.5,z,277,1,w);
    const sides=center?[-1,1]:[z<-292?1:-1];
    for(const side of sides){
      const color=z+side*w/2<-292?lineMats.S1:lineMats.S3;
      north.box(m.yellow,0,npy+.035,z+side*(w/2-.45),274,.04,.3);
      screen(north,0,z+side*w/2,274,Math.PI/2,color,npy);
    }
    for(const x of [-85,85])h.escalator(north,[x+12,ncy,z],[x-12,npy,z],2.2);
    for(let x=-124;x<=124;x+=24)if(![-85,85].some(stair=>Math.abs(x-stair)<15))north.pole(m.white,x,npy+2.6,z,.34,5.2);
    plate(north,center?'6 / S1 · S3':z<-292?'6 / S1 贯通':'S3 宁和线',center?'6/S1继续乘车 · S3换乘':'北广场站体 · 功能位置示意',[50,npy+3,z],9,Math.PI/2,center?'#46595f':z<-292?'#207d7e':'#914e82');
  }
  for(const z of [-311,-302,-282,-273]){
    north.box(m.dark,0,nty+.08,z,277,.16,3.2);
    for(const dz of [-.7175,.7175])north.box(m.steel,0,nty+.24,z+dz,277,.15,.1);
  }
  // Round columns and a hexagonal ceiling distinguish the north concourse in reference photos.
  for(let x=-126;x<=126;x+=18)for(const z of [-313,-271]){
    northHall.pole(m.white,x,ncy+2.2,z,.42,4.4);
    northHall.box(m.lamp,x,ncy+4.3,z,3,.05,.13);
  }
  for(let row=0;row<7;row++)for(let x=-132;x<135;x+=10.2){
    const z=-319+row*8.8,cx=x+(row%2?5.1:0);
    northHall.add(new T.CylinderGeometry(5.75,5.75,.12,6),m.white,[cx,ncy+4.45,z]);
    if(row%2===0)northHall.box(m.lamp,cx,ncy+4.35,z,1.8,.05,.1);
  }
  northHall.box(m.glass,0,ncy+1.3,-305,8,2.6,5);
  for(let x=-12;x<=12;x+=1.2)northHall.box(m.steel,x,ncy+.55,-282,.4,1.1,1.8);
  plate(northHall,'北广场 · 6 / S1 / S3','6/S1贯通 · 换乘1/3',[0,ncy+3.6,-270],18);
  const northPlatform=north.finish();northPlatform.userData={lines:['6','S1','S3'],throughService:['6','S1'],throughServiceSource:METRO_OPENING_SOURCE,trackCount:4,platformCount:3,status:'retained candidate cross-section; 6/S1 through service confirmed; geographic track order and current platform functions unverified',verifiedElevation:null};
  metro.add(northPlatform,northHall.finish());
  const passage=new MeshKit('Metro_PaidTransfer_Passage');
  passage.box(m.floor,0,cy-.35,-234,24,.7,58);
  for(const x of [-12,12])passage.box(m.white,x,cy+1.7,-234,.25,3.4,58);
  for(let z=-254;z<-207;z+=8)passage.box(m.lamp,0,cy+3.35,z,13,.06,.15);
  plate(passage,'6 / S1 / S3 ↔ 1 / 3','组间换乘通道',[0,cy+2.8,-232],15);
  metro.add(passage.finish());

  const base=new MeshKit('Transport_Station_Context');
  const ghost=new T.MeshBasicMaterial({color:'#597779',transparent:true,opacity:.38,depthWrite:false});
  for(const x of [-78,78])base.box(ghost,x,0,0,1.2,.4,417);
  for(const z of [-208.5,208.5])base.box(ghost,0,0,z,156,.4,1.2);
  plate(base,'铁路主站房','上方 · Station above',[0,12,-35],40);
  plate(base,'北广场','NORTH',[0,0,-355],33);
  plate(base,'南广场','SOUTH',[0,0,355],33);
  for(const x of [-348,348]){
    base.box(m.asphalt,x,-.1,0,18,.08,720);
    for(let z=-348;z<348;z+=16)base.box(m.white,x,-.045,z,.15,.025,7);
    plate(base,x>0?'六朝路':'江南路',x>0?'北行':'站西侧',[x,5,20],22,Math.PI/2);
  }
  context.add(base.finish());
  return {parking,access,metro,context,groundOpenings};
}
