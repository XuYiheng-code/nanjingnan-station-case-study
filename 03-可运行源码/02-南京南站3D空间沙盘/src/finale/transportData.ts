import type {Vector3Tuple} from 'three';

export type ParkingId = 'P1'|'P2'|'P3'|'P4'|'P5'|'P6'|'P7'|'P8';
export type MetroId = '1'|'3'|'6'|'S1'|'S3';
export type TransportTab = 'parking'|'metro';
export type TransportFocus = 'network'|'facility'|'entrance';
export type Source = {title:string;url:string;date:string};
export type ParkingBounds = {x:number;z:number;width:number;depth:number;displayY:number};
export type ParkingEntrance = {
  id:string;label:string;road:string;role:'entry'|'exit'|'shared';
  points:Vector3Tuple[];verifiedGeometry:false;
};
export type ParkingFacility = {
  id:ParkingId;level:'surface'|'underground'|'unknown';
  region:string;purpose:string;access:string;pedestrian:string;
  bounds:ParkingBounds|null;entrances:ParkingEntrance[];
  walkway?:Vector3Tuple[];
  evidence:string;uncertainty:string;sources:Source[];
};

export const parkingSources = {
  classification:{title:'南京市政府 · 停车场分类答复',url:'https://www.nanjing.gov.cn/xxgkn/jytabljggk/2021njytabl/srddbjy/202111/t20211111_3187034.html',date:'2021-10-26'},
  locations:{title:'南京市政府 · 停车场位置与数据',url:'https://www.nanjing.gov.cn/njxx/202407/t20240715_4713734.html',date:'2024-07-15'},
  pickup:{title:'南京市政府 · 网约车停车场改造',url:'https://www.nanjing.gov.cn/msxx/202504/t20250430_5139248.html',date:'2025-04-30'},
  shared:{title:'市交通运输局 · P1/P2共用入口',url:'https://jtj.nanjing.gov.cn/bmdt/202606/t20260623_5864699.html',date:'2026-06-23'},
  eight:{title:'南京市委组织部 · P1至P8服务覆盖',url:'https://zzb.nanjing.gov.cn/njdjsjb/slhjxzqzjg_sjb/202606/t20260618_5862687.html',date:'2026-06-18'},
  p8:{title:'南京市公安局 · P8地面停车及天桥接驳',url:'https://gaj.nanjing.gov.cn/jwdt/202604/t20260430_5832895.html',date:'2026-04-30'},
  p8Address:{title:'南京发布 · P8地址与地面属性（新华报业转载）',url:'https://www.xhby.net/content/s69f1cc45e4b0e66f7a0bc6bd.html',date:'2026-04-29'},
  guide:{title:'现场停车导向牌 · 江苏交通广播',url:'https://www.thepaper.cn/newsDetail_forward_26144389',date:'2024-01-25'},
} satisfies Record<string,Source>;

// All x/z, footprints and below-grade display elevations are reconstruction estimates.
// Null means unlocated; no mesh, entrance or navigation point may be inferred from it.
const PARKING_EVIDENCE:ParkingFacility[] = [
  {id:'P1',level:'surface',region:'站东侧 · 六朝路一带',purpose:'大型车辆地面停车',access:'与P2共用进场口；大车靠左进入P1，P1另设出口。',pedestrian:'步行出入口尚待核图',bounds:null,entrances:[],evidence:'地面属性及2026共用入口有官方报道。',uncertainty:'库区轮廓、入口轴线和步行口坐标未核。',sources:[parkingSources.shared,parkingSources.classification]},
  {id:'P2',level:'underground',region:'站东侧 · 六朝路一带',purpose:'小型车辆停车与接客',access:'共用入口分流后，小车靠右直行下行至P2；出口保持不变。',pedestrian:'站内专用通道连接P2',bounds:null,entrances:[],evidence:'地下属性、东侧位置与共用入口关系可核。',uncertainty:'入口接驳点不等于地下库体中心，坡道曲线仍待核。',sources:[parkingSources.shared,parkingSources.pickup]},
  {id:'P3',level:'surface',region:'六朝路西侧 · 靠站房',purpose:'地面停车',access:'历史导向为六朝路北行左侧接入；现行门位待核。',pedestrian:'步行接口待核',bounds:null,entrances:[],evidence:'官方历史分类为地面停车场；现场导向牌明确道路西侧。',uncertainty:'现行边界、车辆用途及入口坐标待核。',sources:[parkingSources.classification,parkingSources.guide]},
  {id:'P4',level:'underground',region:'江南路西侧',purpose:'地下停车',access:'历史导向为江南路南行右侧接入，与出租车入口区分。',pedestrian:'到达换乘层西侧步行联系待配准',bounds:null,entrances:[],evidence:'地下属性及江南路西侧关系有依据。',uncertainty:'库内贯通关系、现行门位和边界待核。',sources:[parkingSources.classification,parkingSources.guide]},
  {id:'P5',level:'underground',region:'北广场西北侧',purpose:'地下停车与网约车接客',access:'北广场西北侧；车行入口几何待核。',pedestrian:'北广场出站后可达P5',bounds:null,entrances:[],evidence:'北广场西北位置与接客用途有官方依据。',uncertainty:'库体边界、行人出口与地铁的精确邻接未核。',sources:[parkingSources.locations,parkingSources.pickup]},
  {id:'P6',level:'underground',region:'南广场西侧',purpose:'地下停车与网约车接客',access:'历史导向为江南路左侧接入；车行接口待核。',pedestrian:'南广场出站后可达P6',bounds:null,entrances:[],evidence:'现场导向牌明确南广场西侧；接客用途有官方依据。',uncertainty:'库体边界、现行门位与标高未核。',sources:[parkingSources.guide,parkingSources.pickup]},
  {id:'P7',level:'underground',region:'南广场东侧',purpose:'地下停车与网约车接客',access:'历史导向为六朝路左侧接入；车行接口待核。',pedestrian:'南广场出站后可达P7',bounds:null,entrances:[],evidence:'现场导向牌明确南广场东侧；接客用途有官方依据。',uncertainty:'库体边界、现行门位与标高未核。',sources:[parkingSources.guide,parkingSources.pickup]},
  {id:'P8',level:'surface',region:'北广场附近 · 江南路一带',purpose:'地面社会停车 · 部分位于高架下',access:'江南路接入、驶离；具体门位待核。',pedestrian:'经人行天桥接车站西通道',bounds:null,entrances:[],evidence:'警方确认地面属性、江南路及天桥步行连接；南京发布材料记载地址江南路8号。',uncertainty:'相对P4/P5的精确边界、门位及天桥尺寸未核；本图为区域估计。',sources:[parkingSources.p8,parkingSources.p8Address]},
];

const entry=(id:string,label:string,road:string,role:ParkingEntrance['role'],points:Vector3Tuple[]):ParkingEntrance=>({id,label,road,role,points,verifiedGeometry:false});
export const SHARED_ENTRY:Vector3Tuple[]=[[348,.08,170],[369,.08,179],[395,.08,180]];
const PARKING_LAYOUT:Record<ParkingId,{bounds:ParkingBounds;entrances:ParkingEntrance[];walkway?:Vector3Tuple[]}>= {
  P1:{bounds:{x:442,z:72,width:142,depth:130,displayY:.08},entrances:[entry('shared-p1','P1/P2共用入口 · P1分支','六朝路','shared',[[395,.08,180],[406,.08,155],[424,.08,124]]),entry('p1-exit','P1专用出口 · 示意门位','六朝路','exit',[[390,.08,25],[365,.08,15],[348,.08,-5]])]},
  P2:{bounds:{x:442,z:70,width:174,depth:210,displayY:-6.2},entrances:[entry('shared-p2','P1/P2共用入口 · P2下行','六朝路','shared',[[395,.08,180],[416,-.4,195],[447,-1.5,198],[472,-3.6,170],[490,-6.16,135]]),entry('p2-exit','P2独立出口 · 示意门位','六朝路','exit',[[369,-6.16,-10],[380,-3.5,-30],[385,.08,-62],[348,.08,-92]])],walkway:[[29,-6.2,0],[180,-6.2,0],[358,-6.2,0]]},
  P3:{bounds:{x:220,z:0,width:140,depth:308,displayY:.08},entrances:[entry('p3-entry','P3进场 · 历史接入侧','六朝路','entry',[[348,.08,120],[320,.08,105],[286,.08,94]])],walkway:[[84,.08,13],[154,.08,13]]},
  P4:{bounds:{x:-452,z:15,width:156,depth:210,displayY:-6.2},entrances:[entry('p4-entry','P4进场 · 历史接入侧','江南路','entry',[[-348,.08,135],[-361,-.2,112],[-365,-3.2,77],[-378,-6.16,45]])],walkway:[[-29,-6.2,0],[-190,-6.2,0],[-377,-6.2,0]]},
  P5:{bounds:{x:-220,z:-292,width:120,depth:100,displayY:-6.2},entrances:[entry('p5-entry','P5进场 · 历史接入侧','江南路','entry',[[-348,.08,-280],[-330,-.2,-280],[-303,-3.2,-280],[-277,-6.16,-280]])],walkway:[[-160,-6.2,-292],[-138,-6.2,-292]]},
  P6:{bounds:{x:-138,z:294,width:178,depth:108,displayY:-6.2},entrances:[entry('p6-entry','P6进场 · 历史接入侧','江南路','entry',[[-348,.08,276],[-282,-.2,276],[-254,-3.2,276],[-224,-6.16,276]])],walkway:[[0,-6.2,202],[0,-6.2,224],[-138,-6.2,224],[-138,-6.2,243]]},
  P7:{bounds:{x:138,z:294,width:178,depth:108,displayY:-6.2},entrances:[entry('p7-entry','P7进场 · 历史接入侧','六朝路','entry',[[348,.08,276],[282,-.2,276],[254,-3.2,276],[224,-6.16,276]])],walkway:[[0,-6.2,224],[138,-6.2,224],[138,-6.2,243]]},
  P8:{bounds:{x:-447,z:-238,width:130,depth:76,displayY:.08},entrances:[entry('p8-road','P8江南路接口 · 门位待核','江南路','shared',[[-348,.08,-256],[-370,.08,-256],[-386,.08,-256]])],walkway:[[-397,.08,-217],[-370,5.2,-198],[-326,5.2,-198],[-301,.08,-150],[-84,.08,-150]]},
};
export const PARKING:ParkingFacility[]=PARKING_EVIDENCE.map(p=>({...p,...PARKING_LAYOUT[p.id]}));
export const PARKING_LEVEL_LABEL={surface:'地面',underground:'地下',unknown:'待核'};

export function parkingSpaces(p:ParkingFacility):{x:number;y:number;z:number;yaw:number}[]{
  if(!p.bounds)return [];
  const {x,z,width,depth,displayY}=p.bounds,spaces=[];
  const large=p.id==='P1',pitch=large?6.2:3.1,unit=large?34:24;
  for(let dx=-width/2+17;dx<width/2-12;dx+=unit)for(let dz=-depth/2+12;dz<depth/2-9;dz+=pitch){
    const sx=x+dx,sz=z+dz;
    const routes=[...p.entrances.map(e=>e.points),...(p.walkway?[p.walkway]:[]),...(p.id==='P1'?PARKING_LAYOUT.P2.entrances.map(e=>e.points):[])];
    if(routes.some(points=>points.slice(1).some((b,i)=>{
      const a=points[i],dx=b[0]-a[0],dz=b[2]-a[2],t=Math.max(0,Math.min(1,((sx-a[0])*dx+(sz-a[2])*dz)/(dx*dx+dz*dz||1)));
      return Math.hypot(sx-a[0]-t*dx,sz-a[2]-t*dz)<14;
    })))continue;
    // P1 shares its ground footprint with the P2 ramp openings below.
    if(p.id==='P1'&&sx<409)continue;
    if(Math.abs(dz)<5)continue;
    spaces.push({x:sx,y:displayY+.07,z:sz,yaw:Math.PI/2});
  }
  return spaces;
}

export type MetroLine = {id:MetroId;name:string;color:string;group:'main'|'north';region:string;directions:string;transfer:string;source:Source};
export const METRO_AS_OF='2026-10-12';
export const METRO_OPENING_SOURCE:Source={title:'南京市政府 · 6号线开通及6/S1贯通公告',url:'https://www.nanjing.gov.cn/msxx/202609/t20260929_5919052.html',date:'2026-09-29'};
export const METRO_STRUCTURE_SOURCE:Source={title:'江苏省生态环境部门 · 宁和城际环评',url:'https://sthjt.jiangsu.gov.cn/jshbw/hpzl/201307/P020130715313479844735.pdf',date:'2013-07'};
export const METRO_LINES:MetroLine[] = [
  {id:'1',name:'1号线',color:'#1688b8',group:'main',region:'铁路主站房下方',directions:'市区南北向线路',transfer:'与3号线构成同站台换乘组；经通道联系6/S1/S3北组。',source:{title:'南京地铁 · 2024年两组换乘说明',url:'https://jtj.nanjing.gov.cn/njsjtysj/202408/P020240829611859817680.pdf',date:'2024-08'}},
  {id:'3',name:'3号线',color:'#449964',group:'main',region:'铁路主站房下方',directions:'林场方向 / 秣陵方向',transfer:'与1号线构成同站台换乘组；经通道联系6/S1/S3，南向终点为秣陵。',source:{title:'南京市政府 · 3号线三期通车',url:'https://www.nanjing.gov.cn/zzb/ywdt/njxx/202601/t20260108_5759463.html',date:'2026-01-08'}},
  {id:'6',name:'6号线',color:'#159b9b',group:'north',region:'北广场下方 · 沿既有S1站体展示',directions:'栖霞山方向；贯通接续S1机场方向',transfer:'2026-09-29开通，与S1贯通，南京南站无需下车；换乘1/3需经组间通道。五条线路不等于五座独立站台。',source:METRO_OPENING_SOURCE},
  {id:'S1',name:'S1机场线',color:'#159b9b',group:'north',region:'北广场下方',directions:'禄口机场 / 空港新城江宁方向；与6贯通',transfer:'与6贯通运营，跨6/S1区段可继续乘车；换乘1/3经组间通道，S3位于同一北组站体。',source:METRO_OPENING_SOURCE},
  {id:'S3',name:'S3宁和线',color:'#be72a1',group:'north',region:'北广场下方',directions:'高家冲方向 / 终到南京南站',transfer:'与6/S1同属北组，跨组换乘1/3需经通道；一岛两侧及四股道按历史候选剖面复原，当前方位与站台功能待核。',source:METRO_STRUCTURE_SOURCE},
];

export const METRO_GROUPS = {
  main:{name:'1/3号线站体',concourseDisplayY:-6.2,trackDisplayY:-13.2,platformDisplayY:-12.2,verifiedElevation:null},
  north:{name:'6/S1/S3站体',concourseDisplayY:-6.2,trackDisplayY:-13.2,platformDisplayY:-12.2,verifiedElevation:null},
};
export const getParking=(id:ParkingId)=>PARKING.find(p=>p.id===id)!;
export const getMetro=(id:MetroId)=>METRO_LINES.find(p=>p.id===id)!;
