import type { StationTour } from './StationFlow';
import { LEVEL, PLATFORM_Z, TRACK_Z } from '../finale/hubModel';
import { METRO_GROUPS } from '../finale/transportData';

export type ExhibitSpace = {label:string;level:string;location:string;contents:string[];connects:string;anchor:[number,number,number]};
/** Retained local model coordinates: X east, Y up, Z south. Not surveyed navigation coordinates. */
export const EXHIBIT_SPACES:Record<StationTour,ExhibitSpace>={
 station:{label:'南京南站全站',level:'多层枢纽',location:'主站房及南北广场；本地模型坐标',contents:['铁路15台28线','高架候车','地面到达','五线两组地铁','停车接驳'],connects:'上候车、中站台、下到达；地下联系地铁与停车',anchor:[0,LEVEL.waiting,0]},
 security:{label:'南侧进站安检',level:'候车层 · 展示Y=22.4',location:'主站房南端候车层，安检设备落位为示意',contents:['安检门','行李检查带','候检队列'],connects:'南侧进站平台 → 安检门 → 候车通道',anchor:[0,LEVEL.waiting,184]},
 waiting:{label:'候车与检票',level:'候车层 · 展示Y=22.4',location:'主站房中央大厅，座位对应保留模型',contents:['候车座椅','中央通道','侧向检票设施'],connects:'候车通道 → 检票区 → 原位扶梯 → 铁路站台',anchor:[28,LEVEL.waiting,75]},
 rail:{label:'高铁站台',level:'铁路层 · 展示Y=12.4',location:'主站房下、候车层与到达层之间',contents:['站台安全线','28条股道','站台雨棚','示意高铁'],connects:'候车检票下行至站台；到达旅客继续下行至出站层',anchor:[100,LEVEL.rail,PLATFORM_Z[10]]},
 metro:{label:'地铁五线两组',level:'站厅/站台 · 展示Y=-6.2/-12.2',location:'1/3在主站房下；6/S1/S3在北广场下（工作布局，未配准）',contents:['1/3同台换乘组','6/S1贯通运营','S3宁和线','两组换乘通道'],connects:'6/S1可继续乘车；换乘1/3经组间通道；S3在北组接续',anchor:[-12.5,METRO_GROUPS.main.platformDisplayY,44]},
 arrival:{label:'铁路到达与换乘',level:'到达层 · 展示Y=0',location:'铁路站台下、地铁站厅上',contents:['出站闸机','到达通道','下沉连接洞口'],connects:'站台下行 → 出站闸机 → 地铁或停车换乘',anchor:[18,LEVEL.arrival,140]},
 parking:{label:'P2停车接驳',level:'地下停车 · 展示Y=-6.2',location:'保留P2库内坐标，库体边界及坡道位置为估计',contents:['接人步行带','车位','入口坡道','独立出库连接'],connects:'站内步行联系 → 接人带；车辆进库后由独立出口离开',anchor:[470,LEVEL.parking,72.5]},
};
export const METRO_FLOW_SPACES={
 main:{anchor:[-12.5,METRO_GROUPS.main.platformDisplayY,44] as [number,number,number],label:'主站房下 · 1/3号线组',platformX:[-12.5,12.5],trackX:[-22,-4,4,22],bounds:{x:[-30,30],z:[-205.5,205.5]}},
 north:{anchor:[35,METRO_GROUPS.north.platformDisplayY,-292] as [number,number,number],label:'北广场下 · 6/S1/S3组',platformZ:[-319,-292,-265],trackZ:[-311,-302,-282,-273],bounds:{x:[-138.5,138.5],z:[-324,-260]}},
};
export const FLOW_FLOORS={waiting:LEVEL.waiting,rail:LEVEL.rail,arrival:LEVEL.arrival,parking:LEVEL.parking,metro:METRO_GROUPS.main.platformDisplayY,metroHall:METRO_GROUPS.main.concourseDisplayY};
/** All three check-in centers match architecture/interior and waitingFacilities. */
export const CHECKIN_Z=[PLATFORM_Z[4],0,PLATFORM_Z[10]];
export const RAIL_FLOW_LINKS=[{platformIndex:10,trackIndex:20,side:1,phase:0},{platformIndex:4,trackIndex:7,side:-1,phase:36}].map(v=>({...v,platformZ:PLATFORM_Z[v.platformIndex],trackZ:TRACK_Z[v.trackIndex],stairs:[[v.side*64,LEVEL.waiting,PLATFORM_Z[v.platformIndex]],[v.side*85,LEVEL.rail,PLATFORM_Z[v.platformIndex]]] as [number,number,number][]}));

export type FlowLayer='site'|'waiting'|'rail'|'arrival'|'parking'|'metro';
export type FlowJourney={id:string;activity:string;support:string;points:[number,number,number][];duration:number;offset:number;color:number;hold?:number;seat?:boolean;seatYaw?:number;security?:boolean;queueRank?:number;vertical?:boolean;metroGroup?:'main'|'north'|'transfer';holdEnd?:number};
export const WAITING_SEAT_ROWS=Array.from({length:41},(_,i)=>-150+i*7.5).filter(z=>!CHECKIN_Z.some(g=>Math.abs(z-g)<10));
export const WAITING_SEAT_HEIGHT=.515;
export const SECURITY_LANES=[-24,-12,0,12,24];
/** Side passage after checking avoids the retained static/closed gate wings. Gate assignments remain unknown. */
export const VERTICAL_FLOW_PATHS={
 waitingRail:RAIL_FLOW_LINKS.map(v=>({id:`waiting-rail-${v.platformIndex}`,points:[[v.side*64,LEVEL.waiting,v.platformZ+8],...v.stairs,[v.side*100,LEVEL.rail,v.platformZ],[v.side*115,LEVEL.rail,v.platformZ+Math.sign(v.trackZ-v.platformZ)*2.4]] as [number,number,number][],support:'WaitingSlab + upper landing + VerticalConnections + retained platform'})),
 railArrival:RAIL_FLOW_LINKS.map(v=>({id:`rail-arrival-${v.platformIndex}`,points:[[v.side*104,LEVEL.rail,v.platformZ-2.4],[v.side*85,LEVEL.rail,v.platformZ-2.4],[v.side*64,LEVEL.rail,v.platformZ],[v.side*62,LEVEL.rail,v.platformZ],[v.side*36,LEVEL.arrival,v.platformZ],[v.side*26,LEVEL.arrival,v.platformZ]] as [number,number,number][],support:'Rail platform + lower landing + VerticalConnections + ArrivalConcourse'})),
 arrivalMetro:{id:'arrival-metro',points:[[18,0,154],[4,0,154],[4,0,151],[4,-6.2,129],[4,-6.2,125]] as [number,number,number][],support:'ArrivalConcourse + 140-node landing/stairs + Metro_Main_Concourse'},
 metroMain:{id:'metro-main-stairs',points:[[11,-6.2,145],[11,-6.2,142],[11,-12.2,118],[11,-12.2,114],[10.5,-12.2,108]] as [number,number,number][],support:'Metro_Main_Concourse + main escalator + Metro_Main_Platforms'},
 metroNorth:{id:'metro-north-stairs',points:[[100,-6.2,-292],[97,-6.2,-292],[73,-12.2,-292],[71,-12.2,-292],[66,-12.2,-293.8]] as [number,number,number][],support:'Metro_North_Concourse + north escalator + central platform'},
};
function journeys():Record<FlowLayer,FlowJourney[]>{
 const rows:Record<FlowLayer,FlowJourney[]>={site:[],waiting:[],rail:[],arrival:[],parking:[],metro:[]};
 const add=(layer:FlowLayer,activity:string,points:[number,number,number][],duration:number,offset:number,opts:Partial<FlowJourney>={})=>rows[layer].push({id:`${layer}-${rows[layer].length}`,activity,support:layer,points,duration,offset,color:rows[layer].length%6,...opts});
 // South pedestrian landing is outside the carriageway; ground walk follows the clear central plaza.
 for(let i=0;i<10;i++){const x=-18+(i%4)*12;add('site','south-entry',[[x,22.4,217],[x,22.4,208.5]],22,i*2.1,{support:'South elevated pedestrian landing'});}
 for(let i=0;i<10;i++){const x=i%2?8:-8;add('site','south-plaza',[[x,0,216],[x,0,260],[x,0,340]],68,i*6.8,{support:'Central clear plaza, outside planting and road'});}
 for(const x of SECURITY_LANES)for(let i=0;i<3;i++)add('waiting','screening',[[x,22.4,198+i*2.1],[x,22.4,184],[x,22.4,166+i*2.1]],24,0,{security:true,queueRank:i,support:'WaitingSlab + open security portal'});
 for(let i=0;i<8;i++){const side=i%2?1:-1;add('waiting','central-aisle',[[side*14,22.4,-165],[side*14,22.4,150]],130,i*16,{support:'WaitingSlab central aisle, inside seat/column rows'});}
 for(const side of [-1,1])for(const lane of [28,46])for(const z of [-135,-105,-60,-30,30,60,105,135])for(const n of [1,4]){
   const x=side*lane+(n-2.5)*.68;add('waiting','seated',[[x,22.4,z],[x,22.4,z]],60,0,{seat:true,seatYaw:Math.PI,hold:1,support:'interior-seating: retained exact row/seat, seat top floor+0.515'});
 }
 for(const side of [-1,1])for(const z of CHECKIN_Z)for(let i=0;i<2;i++)add('waiting','check-in-approach',[[side*14,22.4,z+3.75],[side*55,22.4,z+3.75]],42,i*21,{hold:.15,holdEnd:.18,support:'Clear check-in corridor; stops before queue belts and closed static gates'});
 for(const v of VERTICAL_FLOW_PATHS.waitingRail)for(let i=0;i<3;i++)add('waiting','checked-passenger-downstairs',v.points,48,i*16,{vertical:true,hold:.12,holdEnd:.12,support:v.support});
 for(const v of RAIL_FLOW_LINKS){
  for(let i=0;i<6;i++)add('rail','platform-safe-walk',[[v.side*98,12.4,v.platformZ+2.4],[v.side*185,12.4,v.platformZ+2.4]],62,i*10.3,{support:'Retained platform, all centers within safety line; no crossing into train'});
 }
 for(const v of VERTICAL_FLOW_PATHS.railArrival)for(let i=0;i<3;i++)add('rail','arriving-passenger-downstairs',v.points,58,i*19.3,{vertical:true,hold:.12,holdEnd:.12,support:v.support});
 for(let i=0;i<16;i++){const side=i%2?1:-1,z=[-150,-50,50,150][i%4];add('arrival','exit-gate',[[side*40.8,0,z-5],[side*40.8,0,z+5],[side*18,0,z+5],[side*18,0,z>0?195:-195]],64,i*4,{support:'ArrivalConcourse; between gate bodies, outside central holes and elevators'});}
 for(let i=0;i<3;i++)add('arrival','metro-connection',VERTICAL_FLOW_PATHS.arrivalMetro.points,42,i*14,{vertical:true,hold:.12,holdEnd:.12,support:VERTICAL_FLOW_PATHS.arrivalMetro.support});
 for(const x of [-14,11])for(let i=0;i<8;i++)add('metro','main-platform',[[x,-12.2,-175],[x,-12.2,175]],145,i*18.1,{metroGroup:'main',support:'1/3 island platform; bypass center columns and stay inside screen doors'});
 for(const z of [-320.5,-293.8,-263.5])for(let i=0;i<4;i++)add('metro','north-platform',[[-110,-12.2,z],[110,-12.2,z]],106,i*26.5,{metroGroup:'north',support:'6/S1 through service and S3 platform; offset from columns and stair footprints'});
 for(let i=0;i<3;i++)add('metro','main-hall-to-platform',VERTICAL_FLOW_PATHS.metroMain.points,43,i*14.3,{metroGroup:'main',vertical:true,hold:.1,holdEnd:.12,support:VERTICAL_FLOW_PATHS.metroMain.support});
 for(let i=0;i<3;i++)add('metro','north-hall-to-platform',VERTICAL_FLOW_PATHS.metroNorth.points,43,i*14.3,{metroGroup:'north',vertical:true,hold:.1,holdEnd:.12,support:VERTICAL_FLOW_PATHS.metroNorth.support});
 for(let i=0;i<5;i++)add('metro','paid-transfer',[[4,-6.2,-204],[4,-6.2,-258]],52,i*10.4,{metroGroup:'transfer',support:'Metro_PaidTransfer_Passage with overlap at both concourses'});
 for(let i=0;i<8;i++)add('parking','pickup-footway',[[358,-6.2,0],[360,-6.2,0],[360,-6.2,66],[470,-6.2,66],[474,-6.2,72.5]],85,i*10.6,{hold:.08,holdEnd:.15,support:'P2 retained walkway; separate from car route x480/z72.5'});
 return rows;
}
export const FLOW_JOURNEYS=journeys();

/** Reproducible local-model assertions; these validate consistency, not surveyed positions. */
export function flowPlacementAssertions(){
 const problems:string[]=[];
 const check=(ok:boolean,message:string)=>{if(!ok)problems.push(message);};
 for(const j of FLOW_JOURNEYS.waiting.filter(p=>p.seat)){
  const [x,y,z]=j.points[0];check(WAITING_SEAT_ROWS.includes(z),`${j.id}: no retained chair row`);
  check([-1,1].some(side=>[28,46].some(lane=>[0,1,2,3,4,5].some(n=>Math.abs(x-(side*lane+(n-2.5)*.68))<1e-6))),`${j.id}: no retained chair x`);
  check(Math.abs(y+WAITING_SEAT_HEIGHT-22.915)<1e-6,`${j.id}: seat surface y mismatch`);
 }
 for(const v of RAIL_FLOW_LINKS)check(Math.abs(Math.abs(v.trackZ-v.platformZ)-9)<.02,`platform ${v.platformIndex}: train is not on the adjacent track`);
 for(const layer of Object.keys(FLOW_JOURNEYS) as FlowLayer[])for(const j of FLOW_JOURNEYS[layer])for(const [x,y,z] of j.points){
  check([x,y,z].every(Number.isFinite),`${j.id}: nonfinite position`);
  if(Math.abs(y-LEVEL.rail)<.01)check(Math.min(...PLATFORM_Z.map(p=>Math.abs(z-p)))<=3.35,`${j.id}: outside rail safe walking band`);
  if(Math.abs(y-METRO_GROUPS.main.platformDisplayY)<.01&&j.metroGroup==='main')check(METRO_FLOW_SPACES.main.platformX.some(px=>Math.abs(x-px)<=3),`${j.id}: main metro platform edge`);
  if(Math.abs(y-METRO_GROUPS.north.platformDisplayY)<.01&&j.metroGroup==='north')check(METRO_FLOW_SPACES.north.platformZ.some(pz=>Math.abs(z-pz)<=3),`${j.id}: north metro platform edge`);
 }
 return {ok:problems.length===0,problems,counts:Object.fromEntries(Object.entries(FLOW_JOURNEYS).map(([k,v])=>[k,v.length])),seated:FLOW_JOURNEYS.waiting.filter(v=>v.seat).length,seatSurfaceY:22.915,footY:22.4,railLinks:RAIL_FLOW_LINKS.map(v=>({platform:v.platformIndex,z:v.platformZ,track:v.trackIndex,trackZ:v.trackZ,adjacency:Math.abs(v.trackZ-v.platformZ)})),northboundRoad:{from:[348,.05,310],to:[348,.05,-320]},notice:'Model consistency only; all flow/coordinate timing and geometry estimates remain unverified.'};
}
