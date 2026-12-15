import type {StationTour} from './StationFlow';
import type {ParkingFacility} from '../finale/transportData';

export type DecisionNarrative={
 id:string;scene:string;category:string;title:string;situation:string;
 choices:readonly [{label:string;cost:string},{label:string;cost:string}];
 subjects:string;constraint:string;source:string;
};
const teaching='教学情境 · 不表示现场正在发生的事件';
const story=(id:string,scene:string,category:string,title:string,situation:string,a:string,ac:string,b:string,bc:string,subjects:string,constraint:string,source=teaching):DecisionNarrative=>({id,scene,category,title,situation,choices:[{label:a,cost:ac},{label:b,cost:bc}],subjects,constraint,source});

/** Cases support governance mechanisms. Queue conditions and choices are teaching inferences. */
export const TOUR_PRESSURES:Record<StationTour,DecisionNarrative>={
 station:story('station','全站','信息与联动','旅客连续流动，信息分段掌握',
  '旅客从铁路转向地铁和接驳。一个环节顺畅，不代表下一环节也能接住。',
  '先处理眼前队列','局部等待可能减少，但下游约束仍可能被遗漏。','先核对上下游','可减少误判；核对期间仍需维持现场服务。',
  '铁路 · 地铁 · 场站服务 · 属地协调','案例记载企业平台无法直接接入铁路实时客流与延误信息；整合作业不等于获得全站信息。','案例 p25–26 · 取舍为教学推演'),
 security:story('security','进站安检','时间与程序','赶车需求与检查程序',
  '旅客集中进入，部分人临近检票；队列推进和个别求助同时需要照顾。',
  '先加强队列分流','整体排队更清楚，但个别求助仍可能等待。','先提供个别协助','回应具体急需，但会分出整体引导资源。',
  '进站旅客 · 安检岗位 · 车站服务','检查和旅客协助需要衔接；临近发车不等于可以跳过检查。'),
 waiting:story('waiting','候车检票','放行与空间','口前少等，下行是否接得住',
  '检票开始后，旅客从座椅和通道汇到检票口，再沿扶梯下行站台。',
  '集中放行','口前等待可能减少，却把需求集中到扶梯入口。','分批放行','下行需求更分散，但候车端等待会延长。',
  '候车旅客 · 检票岗位 · 站台服务','检票口、扶梯和站台要相互衔接；口前队列变短，不能单独证明下游顺畅。'),
 rail:story('rail','高铁到发','到发与信息','接驳准备缺少实时信息',
  '案例记载：列车实时客流与延误信息未接入企业平台。接驳准备需要这些信息，却不能直接取得。',
  '先按已有信息准备','服务可提前到位，但到发变化可能使安排失准。','先核实更新再安排','依据更充分，核对期间仍要保留基本接驳服务。',
  '铁路 · 平台服务 · 到达旅客','接驳服务依赖铁路信息，却不决定列车开行；动画中的到发不是实时运营数据。','案例 p25–26 · 取舍为教学推演'),
 metro:story('metro-main','地铁换乘 · 主站房组','汇入与接纳','到达端快走，站台端多等',
  '铁路到达旅客下行进入1/3号线组，同时还有原有地铁客流。',
  '尽快引导下行','减少到达端等待，但集中需求可能移到地下。','上游分批引导','可缓和站台需求，上游却也要组织等待。',
  '换乘旅客 · 铁路到达服务 · 地铁运营','铁路出站与地铁接纳需要衔接；不能只看一个出口的通行速度。','五线含6号线 · 两组空间沿既有布局；取舍为教学推演'),
 arrival:story('arrival','到达出站','分流与接续','出了站，接驳还没完成',
  '下客旅客继续找地铁、停车或地面接驳；出口后的等待会分散到不同位置。',
  '先加快出口分流','出站口等待减少，下游仍可能继续排队。','先核对接驳去向','可减少无效寻找；核对时出口仍需保持通行。',
  '出站旅客 · 铁路服务 · 地铁与接驳服务','出站完成不等于接驳完成，导向与服务信息需要跨环节延续。'),
 parking:story('parking','停车接驳','场内与场外','库内能放行，道路未必接得住',
  '车辆准备出库，外围道路仍可能排队；库内秩序改善不等于出口畅通。',
  '先加快场内出库','可能减轻库内等待，却把压力推向出口。','先协调道路接续','可识别下游约束；等待反馈时场内服务不能停。',
  '停车运营 · 接人旅客 · 道路交通管理','案例区分部分停车场内部管理和外围道路交通指挥，协调请求不等于已经执行。','案例 p23、p25–27 · 情境为教学推演'),
};
export const NORTH_METRO_PRESSURE=story('metro-north','地铁换乘 · 北广场组','贯通与换乘','继续乘车，还是下车换乘',
 '6/S1贯通旅客可留在车内；去1/3需下车经组间通道，去S3也需辨认北组接续方向。不同需求不能用同一句换乘指引。',
 '先分清是否需要下车','可减少误下车和绕行，但个别求助仍需回应。','先加强步行换乘引导','便于跨组旅客找路，却不能把贯通乘客一律引向通道。',
 '6/S1贯通乘客 · S3及1/3换乘乘客 · 地铁服务','五线汇聚不等于人人要换车；指引要衔接车内目的地信息、站台方向和跨组路线。','2026-09-29开通公告 · 6/S1贯通已核；服务取舍为教学推演');

const district=story('district','属地与综合协调','部署与考核','同一服务，要衔接两套要求',
 '案例中雨花台与江宁分别部署、发包和考核；企业可能面对不同标准和反馈要求。',
 '先分别满足各自要求','便于对应验收，但重复协调会占用服务资源。','先整合共同作业','可减少重复交接，但各自标准仍需分别对照。',
 '雨花台侧 · 江宁侧 · 承接服务主体','统一作业不等于统一发包或验收，也不产生对铁路、地铁的整体指挥权。','案例 p3–4、p26–27 · 区界未配准');
const contracts=story('contracts','资产与服务关联','资源与范围','资源在旁边，也要核对能否调用',
 '相邻的车位、通道或设施可能属于不同资产与服务安排。',
 '先使用范围内资源','能直接组织服务，但可用范围可能有限。','请求相邻资源协作','可能扩大服务空间，却需核对使用条件和原有任务。',
 '服务承接方 · 资产权利人 · 发包管理方','产权、经营和养护不能合并；平台不因统一派单而获得全部资产调用权。','案例 p24–25、附录表7 · 情境为教学推演');
const publicSpace=story('public-space','公共空间','通行与停留','通行和停留，共用一片空间',
 '旅客行走、等候和问路同时出现；维护、保洁和秩序服务也在同处发生。',
 '先保持通行路径','有利于连续通过，但等候和求助需要另有安排。','先组织停留服务','方便回应旅客，却要避免占用接续通道。',
 '旅客 · 场地维护 · 现场服务','同一空间可以叠加多种职责，不能把服务、维护和执法当成一件事。','附录表7 p50–52 · 情境为教学推演');
const handoff=story('handoff','连接与交接','连续服务与责任交接','旅客继续走，事项需要交接',
 '旅客跨过连接处仍需要帮助，具体事项却可能由下一环节承接。',
 '先维持连续服务','可减少旅客反复寻找，但处置责任仍需确认。','先核对接收主体','事项归属更清楚，核对期间也要保留必要帮助。',
 '旅客 · 前后环节服务方 · 相关处置主体','案例职责表按具体事项和局部连接处区分关系，不能按整层空间推定独占权限。','附录表7 p50–52 · 门位未配准；情境为教学推演');
const road=story('roads','外围公共道路','站区与路网','站区想快出，路网也有其他车',
 '出库车辆要汇入公共道路，道路还承载不进入车站的交通。',
 '先改善站区出口组织','能缓和出口局部秩序，但道路约束仍可能持续。','提出内外联合方案','可考虑接续影响，却需要对方评估和执行。',
 '道路交通管理 · 停车运营 · 过境与接驳车辆','场内服务改善不能替代公共道路交通安排，回执也不能直接当作通行已恢复。','案例 p23、p25–26 · 情境为教学推演');
const dropoff=story('dropoff','南北落客平台','停留与接入','多停一会儿，后车就多等一会儿',
 '车辆停靠方便旅客卸行李；后续车辆同时需要进入落客区。',
 '优先组织短时落客','可保持接入，但需要帮助的旅客仍需照顾。','先处理行李与求助','回应个别需要，却可能延长停靠并影响后车。',
 '落客车辆 · 进站旅客 · 平台秩序与服务','落客服务、平台秩序和外围道路不是同一职责对象，衔接事项分别核对。','附录表7、正文表5 · 情境为教学推演');
const connection=story('transport-connection','接驳场站','班次与接续','接驳班次与旅客到达不同步',
 '铁路出站旅客还需找到接驳场站；行走和问路时间影响后续接续。',
 '先按既有班次组织','有利于原有乘客安排，但后到旅客可能继续等待。','先协调集中接续需求','可回应一批到达旅客，却需核对接驳方的实际能力。',
 '接驳运营 · 出站旅客 · 场站服务','线路运营、场站管养和出入口服务要分别识别，不能把场站附近资源视为随时可调。','案例主体关系与既有交通资料 · 具体安排为教学推演');

export function parkingPressure(p:ParkingFacility):DecisionNarrative{
 const specifics:Record<string,[string,string,string,string,string,string]>={
  P1:['共用入口，大车小车都要分清','大型车辆与下行P2的小车在共用入口处分流。','先保持入口连续接入','队列可能减轻，但车辆若未及时辨路会影响分流。','先加强分类指引','分流更清楚，入口处仍需组织等待。'],
  P2:['接人停留与出库接续','接人车辆停留、库内离场和出口接续相互影响。','先疏导库内离场','可能减轻内部等待，出口下游仍可能受阻。','先核对出口接续','可避免只把队列移向出口；内部仍需服务。'],
  P3:['停车进出与步行接续','旅客停车后还需步行接站，车行和行人服务同时需要安排。','先保持车行进出','车辆等待可能减少，步行指引仍需跟上。','先明确步行接续','旅客更易找到方向，车行组织也不能忽略。'],
  P4:['地下离场与道路接续','地下车辆离场后要接入江南路一侧道路，库内外状态可能不同。','先组织库内出库','能改善内部秩序，但道路约束可能继续。','先核对道路接续','可减少压力外移；库内仍需保持服务。'],
  P5:['北广场接客与旅客寻找','北广场出站旅客寻找西北侧接客位置，车辆也在等人。','先集中接客指引','去向更清楚，接客点的停留可能增加。','先组织等候分散','局部需求更分散，但旅客需要持续一致的导向。'],
  P6:['南广场西侧接客与导向','南广场旅客寻找西侧接客区；方向辨认会影响车辆等候。','先加强西侧接客指引','能减少寻找，但接客点可能集中到人。','先组织接客等候','有利于局部秩序，跨通道指引仍需跟上。'],
  P7:['南广场东侧接客与导向','南广场旅客寻找东侧接客区；另一侧的指引不能直接替代这里的服务。','先加强东侧接客指引','能减少绕行，但接客点仍需接纳旅客。','先组织接客等候','可缓和停留，旅客寻找时间仍需关注。'],
  P8:['车位选择与步行接站','地面停车后，旅客还需经天桥步行接续，行李和求助不能被车位信息替代。','先引导停车选择','车辆目的地更明确，步行接站服务仍需安排。','先照顾步行接续','方便旅客携行李接站，但车辆引导仍需同步。'],
 };
 const [title,situation,a,ac,b,bc]=specifics[p.id];
 return story('parking-'+p.id,p.id+' · '+p.purpose,['P2','P5','P6','P7'].includes(p.id)?'接客与接续':'通行与接续',title,situation,a,ac,b,bc,
  '停车运营 · 停车与接客旅客 · 接续服务',p.id==='P1'||p.id==='P2'?'P1/P2共用进场后分流；内部运营与外围道路安排仍需衔接。':'设施养护、经营和产权分别核对，不能假定P1–P8全部归同一主体调度。',
  p.id+'用途与连接见既有逐场证据 · 压力为教学推演');
}

const layerPressures:Record<string,DecisionNarrative>={
 all:{...TOUR_PRESSURES.station,id:'layers-all',scene:'全部层级',category:'跨层压力',title:'一层放得快，下一层可能更挤'},
 roof:story('roof','站房屋盖','结构与运行','看见连接，不等于知道容量','建筑展示说明覆盖和上下连接，不能直接给出每个通道的运营容量。','先按结构比较路径','可辨认连接关系，仍不能据图认定可调容量。','结合运行材料判断','判断依据更完整，但需要获取相应资料。','设施维护 · 各环节运营','本图为重建模型；屋盖不是实时调度对象，空间连通也不自动说明责任和使用条件。','结构示意 · 非运行容量评估'),
 waiting:TOUR_PRESSURES.waiting,rail:TOUR_PRESSURES.rail,arrival:TOUR_PRESSURES.arrival,metro:TOUR_PRESSURES.metro,
 parking:{...contracts,id:'parking-network',scene:'停车分区',category:'分区与服务',title:'八个停车场，用途与条件不同',situation:'接客、普通停车和大型车辆使用不同分区，不能只用一个总队列判断。'},
};
const spacePressures:Record<string,DecisionNarrative>={
 'rail-core':{...TOUR_PRESSURES.rail,id:'rail-core',scene:'铁路核心区',title:'候车、站台、到达要连续衔接'},
 dropoff,arrival:TOUR_PRESSURES.arrival,plazas:publicSpace,'north-plaza':publicSpace,'station-exterior':handoff,'metro-thresholds':handoff,
 metro:TOUR_PRESSURES.metro,parking:layerPressures.parking,roads:road,commerce:contracts,bus:connection,coach:connection,
 construction:story('construction','施工红线与围挡','绕行与保障','通道绕行，服务仍需连续','若保障区域存在施工，旅客绕行和施工安排需要衔接；本图不表示现场正在施工。','先明确绕行服务','有利于旅客接续，施工安排仍需与相应主体核对。','先核实施工接口','责任与使用条件更清楚，核对期间旅客仍需指引。','施工组织 · 设施保障 · 旅客服务','施工红线不同于行政区界；没有具体围挡和时段资料，不能推定现场封闭范围。','既有施工事项资料 · 条件化教学情境'),
 'district-context':district,'contract-assets':contracts,
};
export function decisionPressure(context:{tour?:StationTour;mode:string;layer:string;region:string;metroView:'main'|'north'},parking?:ParkingFacility,regionName?:string):DecisionNarrative{
 if(context.tour)return context.tour==='metro'&&context.metroView==='north'?NORTH_METRO_PRESSURE:TOUR_PRESSURES[context.tour];
 if(parking)return parkingPressure(parking);
 if(context.mode==='layers')return layerPressures[context.layer];
 if(['yuhuatai','jiangning','district-context'].includes(context.region))return {...district,id:context.region,scene:regionName||district.scene};
 if(context.region==='qinhuai')return story('qinhuai','秦淮区 · 选址背景','历史与现状','选址交界，不等于当前责任范围','案例把秦淮列入历史选址背景，没有提供第三套站内综管链。','保留历史背景','能解释枢纽形成，不能据此确定当下站内责任。','补核当前事项','可完善现状依据，但不能在材料缺失时先行指定职责。','历史选址资料 · 现状核对','历史三区与运营两区分别说明，不从示意位置推定秦淮的站内管理事项。','案例 p2脚注5、p3 · 当前事项未核');
 if(context.region==='all')return TOUR_PRESSURES.station;
 const match=spacePressures[context.region];
 if(match)return {...match,id:context.region,scene:regionName||match.scene};
 return story('unlocated','待核空间','证据与判断','先明确对象，再讨论具体取舍','当前空间尚未对应到已核定事项。','保留已知信息','可以说明现有关系，不能替未知事项指定责任。','补核具体范围','可形成判断依据，但现场需求仍需记录。','相关服务与管理主体','对象、职责或位置未核时，不用全站通用压力代替具体分析。','事项与位置待核');
}
