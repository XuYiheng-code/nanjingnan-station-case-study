import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MeshKit, disposeModel } from '../architecture/meshKit';
import { createStationArchitecture } from '../architecture/stationModel';
import { slabWithOpenings, type SlabOpening } from '../architecture/circulation';
import {createTransportModel} from './transportModel';
import {PARKING,METRO_LINES,METRO_GROUPS} from './transportData';
import {createPhotoDetails,applyPhotoFloorDetail} from './photoDetailModel';

export const LEVEL = { waiting:22.4, rail:12.4, arrival:0, parking:-6.2, metro:-13.2 } as const;
export const PLATFORM_Z = Array.from({length:15},(_,i)=>-195+i*390/14);
export const TRACK_Z = PLATFORM_Z.slice(0,14).flatMap(z=>[z+9,z+18.857]);
export type HubLayer = 'roof'|'waiting'|'rail'|'arrival'|'parking'|'metro'|'site'|'connections'|'access'|'context';
export type HubModel = {root:T.Group;layers:Record<HubLayer,T.Group>;materials:T.Material[]};

const mat=(name:string,color:string,roughness=.7,metalness=0)=>{
  const m=new T.MeshStandardMaterial({color,roughness,metalness});m.name=name;return m;
};

function groundMaterial(name:string,color:string,tiled:boolean) {
  const c=document.createElement('canvas');c.width=c.height=256;
  const ctx=c.getContext('2d')!;ctx.fillStyle=color;ctx.fillRect(0,0,256,256);
  let seed=783;
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<12500;i++){
    const alpha=random()*(tiled?.08:.16);
    ctx.fillStyle=`rgba(${i%2?'255,255,255':'15,20,20'},${alpha})`;
    ctx.fillRect(random()*256,random()*256,random()*1.7+.3,random()*1.7+.3);
  }
  if(tiled){ctx.strokeStyle='rgba(60,65,62,.25)';ctx.lineWidth=.9;ctx.strokeRect(.5,.5,255,255);}
  const texture=new T.CanvasTexture(c);texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;
  const m=mat(name,'#ffffff',tiled?.5:.94);m.map=texture;
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vHubPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvHubPosition=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 vHubPosition;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP\nvec4 sampledDiffuseColor=texture2D(map,vHubPosition.xz*${tiled?'.5':'.22'});diffuseColor*=sampledDiffuseColor;\n#endif`);
  };
  m.customProgramCacheKey=()=>`hub-surface-${tiled}`;
  return m;
}

export function board(title:string,sub='',bg='#183940') {
  const c=document.createElement('canvas');c.width=1024;c.height=256;const ctx=c.getContext('2d')!;
  ctx.fillStyle=bg;ctx.fillRect(0,0,1024,256);ctx.textAlign='center';ctx.fillStyle='#f5f5ed';
  ctx.font='600 94px "PingFang SC",sans-serif';ctx.fillText(title,512,120,980);
  ctx.font='39px "PingFang SC",sans-serif';ctx.fillText(sub,512,205,970);
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
  const m=new T.MeshBasicMaterial({map:t,side:T.DoubleSide});m.name=`sign-${title}`;return m;
}
function sign(k:MeshKit,m:T.Material,p:T.Vector3Tuple,w:number,ry=0) {k.add(new T.PlaneGeometry(w,w/4),m,p,[0,ry,0]);}

export function roadRibbon(k:MeshKit,m:T.Material,points:T.Vector3Tuple[],width:number,offset=0) {
  const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),false,'centripetal');
  const positions:number[]=[],uv:number[]=[],index:number[]=[];
  for(let i=0;i<=72;i++){
    const p=path.getPoint(i/72),d=path.getTangent(i/72),n=new T.Vector3(-d.z,0,d.x).normalize();
    for(const edge of [-1,1]){const v=p.clone().addScaledVector(n,edge*width/2);positions.push(v.x,v.y+offset,v.z);uv.push((edge+1)/2,i/6);}
    if(i<72){const a=i*2;index.push(a,a+1,a+2,a+1,a+3,a+2);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();k.add(g,m);
  return path;
}

export function createHubModel():HubModel {
  const root=new T.Group();root.name='NanjingSouth_IntegratedHub';
  const layers=Object.fromEntries(['roof','waiting','rail','arrival','parking','metro','site','connections','access','context'].map(id=>{const g=new T.Group();g.name=id;root.add(g);return[id,g];})) as Record<HubLayer,T.Group>;
  root.userData={axes:'X east, Y up, Z south; metres',levels:LEVEL,source:'docs/18-hub-spatial-evidence-2026-09-26.md; docs/19-parking-evidence-2026-09-26.md; docs/20-metro-evidence-2026-09-26.md',accuracy:'Public-source architectural reconstruction. Below-grade elevations, boundaries and facility coordinates are estimates, not surveyed.',platforms:15,tracks:28,parking:PARKING.map(p=>({id:p.id,level:p.level,bounds:p.bounds,entrances:p.entrances,walkway:p.walkway,verifiedGeometry:false})),metroLines:METRO_LINES.map(l=>({id:l.id,group:l.group})),metroGroups:METRO_GROUPS};
  const concrete=mat('Concrete','#c2c7c5'),white=mat('WhiteMetal','#e0e3df',.45,.2),steel=mat('StainlessSteel','#9aa9ad',.29,.75),dark=mat('DarkTrim','#253438',.5,.15),gold=mat('Champagne','#c4b283',.42,.65);
  const asphalt=groundMaterial('Asphalt','#444e50',false),floor=groundMaterial('GraniteTile','#bac3c3',true),plaza=groundMaterial('PlazaStone','#bfc3ba',true),garageFloor=groundMaterial('GarageConcrete','#85918b',false);
  const yellow=mat('SafetyYellow','#dcc363',.65),red=mat('FirePipe','#a94d46',.5,.2),green=mat('Planting','#668466'),soil=mat('GroundCut','#6b7471',.97);
  const glass=mat('ArchitecturalGlass','#91b4bb',.16,.45);glass.transparent=true;glass.opacity=.4;glass.depthWrite=false;
  const lamp=mat('LightDiffuser','#f6f6e8',.3);lamp.emissive.set('#fff6d7');lamp.emissiveIntensity=.85;
  const finish=(id:HubLayer,k:MeshKit)=>{const g=k.finish();layers[id].add(g);return g;};

  // Retain the photo-checked roof and hall, replacing the disconnected site geometry.
  const old=createStationArchitecture();
  const photo=createPhotoDetails();
  const stationName=old.getObjectByName('facade_StationName');
  if(stationName){stationName.removeFromParent();const nameGroup=new T.Group();nameGroup.name='RetainedStationName';nameGroup.position.y=2.4;nameGroup.add(stationName);layers.roof.add(nameGroup);}
  layers.roof.add(photo.exterior);layers.waiting.add(photo.interior);
  root.userData.photoSurvey={date:'2026-09-28',exterior:photo.exterior.userData,interior:photo.interior.userData,measuredCoordinates:false};
  for(const name of ['roof','interior']){
    const g=old.getObjectByName(name)!;old.remove(g);g.position.y=2.4;
    if(name==='interior'){
      for(const child of [...g.children])if(['interior-floor','waiting-deck','interior-ceiling'].includes(child.name)){g.remove(child);disposeModel(child);}
      layers.waiting.add(g);
    }else layers.roof.add(g);
    g.traverse(o=>{if(o instanceof T.Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material]){
      if(m instanceof T.MeshStandardMaterial){
        if(name==='roof'&&m.name==='RoofSeams')o.visible=false;
        if(m.name==='RoofMetal'){
          m.color.set('#c5b18a');m.roughness=.48;m.metalness=.48;
          m.onBeforeCompile=shader=>{
            shader.vertexShader='varying vec3 vRoofWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRoofWorld=(modelMatrix*vec4(position,1.)).xyz;');
            shader.fragmentShader='varying vec3 vRoofWorld;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat roofLine=abs(fract(vRoofWorld.x*.7)-.5);float aa=fwidth(vRoofWorld.x*.7);float roofSeam=1.-smoothstep(.018,.018+aa,roofLine);diffuseColor.rgb*=1.-roofSeam*.13;');
          };m.customProgramCacheKey=()=> 'hub-roof-seams';
        }
        if(m.name==='RoofSeams'){m.color.set('#a89979');m.roughness=.6;m.metalness=.3;}
        if(m.name==='Terracotta')m.color.set('#a88d65');
        if(m.name==='Glazing'){m.color.set('#759ba5');m.roughness=.2;m.metalness=.45;}
      }
    }});
  }
  disposeModel(old);

  const centers=PLATFORM_Z.slice(1,-1);
  const waitHoles:SlabOpening[]=[],railHoles:SlabOpening[]=[];
  for(const side of [-1,1])for(const z of centers){
    waitHoles.push({x0:side<0?-86:64,x1:side<0?-64:86,z0:z-2,z1:z+2});
    railHoles.push({x0:side<0?-62:36,x1:side<0?-36:62,z0:z-2,z1:z+2});
  }
  for(const x of [-9,9])waitHoles.push({x0:x-2,x1:x+2,z0:-204,z1:-182});
  const hall=new MeshKit('WaitingSlab');
  slabWithOpenings(hall,floor,{x:0,y:LEVEL.waiting-.4,z:0,w:156,h:.8,d:417},waitHoles);
  applyPhotoFloorDetail(finish('waiting',hall));

  const railway=new MeshKit('StationDeck_15Platforms_28Tracks');
  slabWithOpenings(railway,concrete,{x:0,y:10.15,z:0,w:650,h:1.5,d:412},railHoles);
  for(const x of [-290,-210,-125,125,210,290])for(let z=-182;z<=182;z+=52){
    railway.box(concrete,x,4.8,z,1.6,9.6,2.1);railway.box(concrete,x,9.1,z,8.5,1,3);
  }
  PLATFORM_Z.forEach((z,i)=>{
    slabWithOpenings(railway,floor,{x:0,y:11.8,z,w:640,h:1.2,d:i===0||i===14?9:10},railHoles);
    for(const side of [-1,1])railway.box(yellow,0,12.42,z+side*4.35,640,.035,.34);
    for(const x of [-218,218]){
      const plate=board('站台','Platform');sign(railway,plate,[x,15.5,z],5,Math.PI/2);
      railway.box(dark,x,14.3,z,3.2,.65,1.5);
      for(const dx of [-1.2,1.2])railway.pole(steel,x+dx,13.1,z,.035,1.4);
    }
  });
  for(const z of TRACK_Z){
    railway.box(dark,0,10.99,z,650,.1,3.6);
    for(let x=-320;x<=320;x+=2.6)railway.box(concrete,x,11.12,z,.3,.14,2.8);
    for(const dz of [-.7175,.7175])railway.box(steel,0,11.29,z+dz,650,.16,.09);
    railway.box(steel,0,17.4,z,650,.026,.026);
    for(const x of [-310,-245,245,310])railway.beam(steel,[x,19.8,z],[x,17.4,z],.018);
  }
  for(const x of [-310,310]){
    railway.beam(steel,[x,20,-204],[x,20,204],.13);
    for(const z of PLATFORM_Z.filter((_,i)=>i%3===0))railway.pole(steel,x,15.8,z,.11,9);
  }
  for(const side of [-1,1]){
    const x=side*198;
    railway.box(white,x,28.6,0,178,.65,428);
    for(let z=-195;z<=195;z+=26){
      railway.beam(steel,[side*110,28.1,z],[side*197,32,z],.22);
      railway.beam(steel,[side*197,32,z],[side*287,28.1,z],.22);
      for(let j=0;j<11;j++)railway.beam(white,[side*(110+j*16),28.05,z],[side*(126+j*16),30.2,z],.12);
    }
    for(const z of PLATFORM_Z)railway.pole(concrete,side*289,14,z,.72,28);
    for(let z=-182;z<=182;z+=26)for(const xx of [137,190,243]){
      railway.box(glass,side*xx,29,z,34,.18,9);
      for(let j=-15;j<=15;j+=5)railway.box(white,side*xx+j,29.1,z,.14,.1,9);
    }
    for(let z=-200;z<205;z+=5)railway.box(gold,side*288,28.6,z,.9,.85,.16);
  }
  const railGroup=finish('rail',railway);
  railGroup.userData={status:'platform and track count confirmed; spacing and canopy details estimated'};

  const arrival=new MeshKit('ArrivalConcourse');
  const lowerHoles:SlabOpening[]=[-140,0,140].map(z=>({x0:-12,x1:12,z0:z-12,z1:z+12}));
  for(const z of [-140,0,140])for(const x of [-15,15])lowerHoles.push({x0:x-1.7,x1:x+1.7,z0:z-1.7,z1:z+1.7});
  slabWithOpenings(arrival,floor,{x:0,y:-.4,z:0,w:170,h:.8,d:420},lowerHoles);
  for(const x of [-68,-35,35,68])for(let z=-182;z<=182;z+=26){
    if(Math.abs(x)===35&&centers.some(q=>Math.abs(z-q)<4))continue;
    arrival.box(concrete,x,4.8,z,1.4,9.6,1.4);arrival.box(steel,x,.3,z,1.45,.6,1.45);
  }
  for(const x of [-68,68]){
    arrival.box(white,x,4.4,0,8,.25,400);
    for(let z=-187;z<=187;z+=8)arrival.box(lamp,x,4.23,z,5.8,.045,.13);
    for(let z=-169;z<=169;z+=52){
      arrival.box(dark,x,1.65,z,8,3.3,14);arrival.box(glass,x-(Math.sign(x)*4.02),1.8,z,.06,2.8,12);
    }
  }
  const exitSign=board('出站  →  地铁 · 停车场','Exit / Metro / Parking');
  for(const z of [-150,-50,50,150]){
    sign(arrival,exitSign,[0,4.3,z],16);
    for(const x of [-10,10])arrival.pole(steel,x,3,z,.045,6);
    for(const side of [-1,1])for(let i=0;i<8;i++){
      arrival.box(steel,side*(39+i*1.2),.55,z,.4,1.1,1.65);
      arrival.box(dark,side*(39+i*1.2),1.12,z-.4,.27,.05,.35);
    }
  }
  for(const x of [-18,18])arrival.box(yellow,x,.025,0,.35,.045,400);
  finish('arrival',arrival);

  function escalator(k:MeshKit,start:T.Vector3Tuple,end:T.Vector3Tuple,width=2.8){
    const a=new T.Vector3(...start),b=new T.Vector3(...end),delta=b.clone().sub(a),n=new T.Vector3(-delta.z,0,delta.x).normalize();
    for(const p of [a,b])k.box(steel,p.x,p.y-.13,p.z,width,.22,2.6,Math.atan2(delta.x,delta.z));
    const steps=Math.ceil(Math.abs(delta.y)/.2);
    for(let i=0;i<steps;i++){
      const p=a.clone().lerp(b,(i+.5)/steps);
      const length=Math.hypot(delta.x,delta.z)/steps;
      k.box(steel,p.x,p.y-.09,p.z,width,.18,length+.02,Math.atan2(delta.x,delta.z));
    }
    for(const edge of [-1,1]){
      const p=a.clone().addScaledVector(n,edge*(width/2+.12)),q=b.clone().addScaledVector(n,edge*(width/2+.12));
      k.beam(white,[p.x,p.y-.25,p.z],[q.x,q.y-.25,q.z],.18);
      k.beam(dark,[p.x,p.y+1.1,p.z],[q.x,q.y+1.1,q.z],.07);
      for(let j=0;j<=10;j++){const v=p.clone().lerp(q,j/10);k.pole(steel,v.x,v.y+.45,v.z,.028,1.05);}
    }
  }
  const connectors=new MeshKit('VerticalConnections');
  for(const side of [-1,1])for(const z of centers){
    escalator(connectors,[side*64,LEVEL.waiting,z],[side*85,LEVEL.rail,z]);
    escalator(connectors,[side*62,LEVEL.rail,z],[side*36,0,z]);
    for(const edge of [-1,1]){
      connectors.beam(steel,[side*65,LEVEL.waiting+1.1,z+edge*2.15],[side*78,LEVEL.waiting+1.1,z+edge*2.15],.05);
      for(let j=0;j<5;j++)connectors.pole(steel,side*(65+j*3),LEVEL.waiting+.55,z+edge*2.15,.04,1.1);
    }
  }
  for(const z of [-140,0,140]){
    for(const x of [-12.1,12.1]){
      connectors.beam(steel,[x,1.05,z-12],[x,1.05,z+12],.045);
      for(let dz=-12;dz<=12;dz+=3)connectors.pole(steel,x,.52,z+dz,.04,1.04);
    }
    for(const side of [-1,1])escalator(connectors,[side*4,0,z+11],[side*4,LEVEL.parking,z-11]);
    for(const x of [-15,15]){
      connectors.box(glass,x,-2.8,z,3.3,6.8,3.3);
      for(const dx of [-1.65,1.65])for(const dz of [-1.65,1.65])connectors.pole(steel,x+dx,-2.8,z+dz,.05,6.8);
    }
  }
  for(const x of [-9,9])escalator(connectors,[x,12.4,-204],[x,22.4,-182]);
  finish('connections',connectors);

  const transport=createTransportModel({concrete,floor,garageFloor,white,steel,dark,yellow,red,glass,lamp,asphalt},{board,ribbon:roadRibbon,escalator});
  for(const id of ['parking','metro','access','context'] as const)layers[id].add(transport[id]);

  const site=new MeshKit('SurfaceAndElevatedApproaches');
  // Paving ends at road/parking footprints instead of continuing centimetres under
  // another almost-coplanar surface. This also protects low, long-distance views.
  const surfaceFootprints:SlabOpening[]=PARKING.filter(p=>p.level==='surface').map(p=>{
    const b=p.bounds!;return{x0:b.x-b.width/2,x1:b.x+b.width/2,z0:b.z-b.depth/2,z1:b.z+b.depth/2};
  });
  const roadFootprints:SlabOpening[]=[
    ...[-348,348].map(x=>({x0:x-9,x1:x+9,z0:-360,z1:360})),
    ...[-358,358].map(z=>({x0:-348,x1:348,z0:z-9,z1:z+9})),
  ];
  const groundHoles:SlabOpening[]=[{x0:-85,x1:85,z0:-210,z1:210},...transport.groundOpenings,...surfaceFootprints,...roadFootprints];
  slabWithOpenings(site,plaza,{x:0,y:-.45,z:0,w:1140,h:.9,d:840},groundHoles);
  site.box(soil,0,-21.7,0,1140,1.1,840);
  for(const x of [-570,570])site.box(soil,x,-11,0,1.5,21.2,840);
  for(const z of [-420,420])site.box(soil,0,-11,z,1140,21.2,1.5);
  for(const face of [-1,1]){
    const z=face*232;
    const deckY=face>0?22.4:12.4;
    site.box(concrete,0,deckY-.7,z,274,1.35,24);
    site.box(asphalt,0,deckY+.03,z,274,.11,22);
    site.box(floor,0,deckY-.35,face*215,156,.7,15);
    for(const dz of [-10.9,10.9]){
      site.box(white,0,deckY+.6,z+dz,274,.17,.15);
      for(let x=-135;x<=135;x+=5)site.pole(steel,x,deckY+.35,z+dz,.05,1.2);
    }
    for(let x=-129;x<=129;x+=12)for(const dz of [-7,-3.5,0,3.5,7])site.box(white,x,deckY+.1,z+dz,5,.04,.14);
    for(let x=-120;x<=120;x+=24)site.box(concrete,x,(deckY-1)/2,z,1.7,deckY-1,2.4);
    for(const side of [-1,1]){
      const rampPoints:T.Vector3Tuple[]=[[side*137,deckY,z],[side*207,deckY*.96,z+face*8],[side*273,deckY*.625,z+face*43],[side*297,deckY*.245,z+face*100],[side*260,.06,z+face*130]];
      const path=roadRibbon(site,asphalt,rampPoints,13);
      for(let i=0;i<=60;i++){
        const p=path.getPoint(i/60),d=path.getTangent(i/60),n=new T.Vector3(-d.z,0,d.x).normalize();
        for(const edge of [-1,1])site.box(white,p.x+n.x*edge*6.6,p.y+.6,p.z+n.z*edge*6.6,.28,1.2,3.5,Math.atan2(d.x,d.z));
        if(i%8===0&&p.y>1.5)site.pole(concrete,p.x,p.y/2,p.z,.75,p.y);
        if(i%3===0)site.box(white,p.x,p.y+.025,p.z,.14,.05,3,Math.atan2(d.x,d.z));
      }
    }
    for(const side of [-1,1]){
      site.box(green,side*80,.08,face*290,115,.16,63);
      for(let x=-3;x<=3;x++)for(let j=0;j<3;j++){
        const tx=side*80+x*15,tz=face*290+(j-1)*20;
        site.pole(dark,tx,1.7,tz,.18,3.4);
        site.add(new T.IcosahedronGeometry(2.8,2),green,[tx,4.4,tz],[0,x,0],[1,1.2,.9]);
      }
    }
    const drop=board(face>0?'3F 铁路出发（南）':'北进站口',face>0?'Railway Departures (South)':'Departures');
    sign(site,drop,[0,deckY+3.5,face>0?219:z-10],face>0?9.5:24,face<0?Math.PI:0);
    if(face>0)for(const x of [-5,5])site.pole(steel,x,deckY+2.15,219,.065,4.3);
    for(const x of [-12,-4,4,12])for(let dz=0;dz<10;dz++)site.box(white,x,.06,face*335+dz*.75,1.8,.035,.35);
  }
  const northHall=new MeshKit('LowerNorthEntrance');
  northHall.box(floor,0,12.05,-213,156,.7,18);
  for(const x of [-60,-40,40,60]){
    northHall.box(glass,x,17.2,-210.2,18,9.6,.15);
    for(let dx=-8;dx<=8;dx+=4)northHall.box(steel,x+dx,17.2,-210.35,.12,9.6,.16);
  }
  layers.rail.add(northHall.finish());
  for(const x of [-348,348]){
    site.box(asphalt,x,.035,0,18,.07,720);
    for(let z=-350;z<350;z+=12)site.box(white,x,.085,z,.16,.035,5);
    for(let z=-325;z<330;z+=35){site.pole(steel,x+Math.sign(x)*7,4,z,.1,8);site.box(lamp,x+Math.sign(x)*5,8,z,3,.12,.55);}
  }
  for(const z of [-358,358])site.box(asphalt,0,.035,z,696,.07,18);
  sign(site,board('六朝路','EAST / 东侧道路'),[346,4,135],12,Math.PI/2);
  sign(site,board('江南路','WEST / 西侧道路'),[-346,4,135],12,Math.PI/2);
  // Low ancillary station volumes follow the four corner relationship, not city-building proxies.
  for(const x of [-186,186])for(const z of [-190,190]){
    site.box(concrete,x,5.4,z,76,10.8,34);site.box(white,x,11,z,79,.5,37);
    for(let dx=-32;dx<=32;dx+=4)site.box(glass,x+dx,6,z+Math.sign(z)*17.1,3,7,.12);
  }
  finish('site',site);
  const materials=new Set<T.Material>();root.traverse(o=>{if(o instanceof T.Mesh){for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);if(o.material instanceof T.MeshBasicMaterial)o.castShadow=false;}});
  return {root,layers,materials:[...materials]};
}

/** Eight-car EMU silhouette for spatial animation; no real timetable assignment. */
export function createHubTrain() {
  const k=new MeshKit('IllustrativeHighSpeedEMU');
  const body=mat('EMU_White','#e9efef',.3,.25),window=mat('EMU_Windows','#163341',.19,.55),red=mat('EMU_RedStripe','#9d323c',.5),gear=mat('EMU_Bogie','#263032',.85);
  for(let i=0;i<8;i++){
    const x=(i-3.5)*25;
    k.add(new RoundedBoxGeometry(24,3.3,3.35,2,.48),body,[x,2.05,0]);
    k.box(gear,x,.55,0,22,.6,2.8);
    for(const side of [-1,1]){
      k.box(red,x,1.35,side*1.681,23,.22,.025);
      for(let j=-8.4;j<=8.4;j+=2.8)k.box(window,x+j,2.62,side*1.657,2.0,.69,.04);
      for(const dx of [-10.2,10.2])k.box(gear,x+dx,2.06,side*1.68,.04,2.2,.018);
    }
    for(const dx of [-8,8])for(const side of [-1,1])k.add(new T.CylinderGeometry(.42,.42,.3,12),gear,[x+dx,.42,side*1.23],[Math.PI/2,0,0]);
    if(i<7)k.box(gear,x+12.5,1.8,0,.9,2.2,2.9);
  }
  for(const dir of [-1,1]){
    const pos:number[]=[],uv:number[]=[],ind:number[]=[];
    const rings=[[0,1.55,1.63],[2.7,1.42,1.45],[5.2,.75,.85],[7.2,.12,.16]];
    rings.forEach(([dx,h,w],j)=>{for(let n=0;n<=24;n++){const a=n/24*Math.PI*2;pos.push(dir*(99.5+dx),1.45+Math.sin(a)*h,Math.cos(a)*w);uv.push(n/24,j/3);if(j<3&&n<24){const p=j*25+n;ind.push(p,p+25,p+1,p+1,p+25,p+26);}}});
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ind);g.computeVertexNormals();k.add(g,body);
    k.add(new T.SphereGeometry(1,16,8),window,[dir*102,2.6,0],[0,0,0],[2,.38,1.15]);
  }
  const result=k.finish();result.userData={illustrative:true};return result;
}
