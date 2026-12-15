import type { SpaceId } from './governanceTypes';

export type LocationEvidenceId = SpaceId | 'administrative-boundaries' | 'rail-gates' | 'vertical-connections';
export type LocationEvidenceStatus = 'located-context' | 'partial' | 'unlocated';
export type LocationEvidence = {
  id: LocationEvidenceId;
  title: string;
  status: LocationEvidenceStatus;
  confirmed: string[];
  missing: string[];
  source: string[];
  nextEvidence: string;
};

export const LOCATION_EVIDENCE_AS_OF = '2026-09-28';
export const LOCATION_EVIDENCE_STATUS_LABELS: Record<LocationEvidenceStatus, string> = {
  'located-context': '区域关系已有依据，几何未配准',
  partial: '部分空间线索已核',
  unlocated: '尚无可定位的具体对象',
};

// These are relationship collections, not missing office locations or drawable parcels.
export const NON_SPATIAL_LOCATION_IDS = ['district-context', 'contract-assets'] as const;

const sources = {
  hub: '沿用 docs/18-hub-spatial-evidence-2026-09-26.md；核查截止2026-09-26；层序、历史设计参考标高及原始来源分级',
  parking: '沿用 docs/19-parking-evidence-2026-09-26.md；核查截止2026-09-26；逐P证据、历史入口图及冲突处理',
  metro: '空间沿用docs/20-metro-evidence-2026-09-26.md；运营状态按docs/44-metro-line6-update-2026-10-12.md更新；坐标仍未配准',
  metroOpening: '南京市政府开通公告，2026-09-29，2026-10-12核读：6/S1贯通无需在南京南站下车；https://www.nanjing.gov.cn/msxx/202609/t20260929_5919052.html',
  case: '用户66页案例PDF；docs/22-case-governance-evidence.md；以下页码为印刷页，PDF物理页加9；案例记载不等于现行权限',
  districts: '沿用 docs/23-district-spatial-evidence.md；核查截止2026-09-26；官方广域图已核，站级区界未配准',
  plan: 'docs/25-下一步建构规划.md（2026-09-28）；M02/M04/M05/M06索资要求，不是已取得图纸',
  rail: '国家铁路局《南京南站》；沿用docs18 S1的层序证据：https://www.nra.gov.cn/ztzl/hy/gsgt/zgtl/gtcz/201602/t20160216_146051.shtml',
  classification: '南京市政府逐场分类答复，2021-10-26；沿用docs19 E6：https://www.nanjing.gov.cn/xxgkn/jytabljggk/2021njytabl/srddbjy/202111/t20211111_3187034.html',
  locations: '南京市政府，2024-07-15；只采用区域说明，不采用七场全地下概括；沿用docs19 E7：https://www.nanjing.gov.cn/njxx/202407/t20240715_4713734.html',
  shared: '南京市交通运输局，2026-06-23；6月10日起P1/P2共用入口试运营；沿用docs19 E8：https://jtj.nanjing.gov.cn/bmdt/202606/t20260623_5864699.html',
  pickup: '南京市政府，2025-04-30；逐一列出P2/P5/P6/P7接客改造；沿用docs19 E9：https://www.nanjing.gov.cn/msxx/202504/t20250430_5139248.html',
  guide: '江苏交通广播来源的现场停车导向牌，2024-01-25转载；沿用docs19 V2既有目视记录，非工程图：https://www.thepaper.cn/newsDetail_forward_26144389',
  oldEntrances: '历史停车指南，2023-03-02；沿用docs19 V1、V4至V9既有目视记录，照片拍摄日不明：https://www.thepaper.cn/newsDetail_forward_22157685',
  eight: '南京市委组织部，2026-06-18；P1至P8服务覆盖口径，非逐场边界；沿用docs19 E11：https://zzb.nanjing.gov.cn/njdjsjb/slhjxzqzjg_sjb/202606/t20260618_5862687.html',
  metroAccess: '雨花台区政府第0405号建议答复，2023-10-18答复、12-05上网；沿用docs18 S9：https://www.nanjing.gov.cn/xxgkn/jytabljggk/2023njytabl/shirddbjy/202312/t20231205_4115529.html',
  metroGroups: '南京地铁汇报材料，2024-08，材料第8页；沿用docs18 S10：https://jtj.nanjing.gov.cn/njsjtysj/202408/P020240829611859817680.pdf',
  photo: '用户素材 IMG_8515，2026-09-28接收、本轮目视；拍摄日期未核；可读3F铁路出发（南）及1F铁路到达导向；不公开原图或定位元数据',
  videoGates: '用户视频帧 8517-01.jpg，2026-09-28目视复核；拍摄日期未核；局部指引牌可读A18–A21，不证明逐口位置或当前全量编号；不公开原帧或定位元数据',
  busInspection: '南京市交通运输局，2025-01-16；本轮2026-09-28打开正文，确认公交场站存在，不以检查照片定位：https://jtj.nanjing.gov.cn/bmdt/202501/t20250116_5058614.html',
  busRoute: '南京市交通运输局，2025-08-06公告、08-11施行；本轮2026-09-28打开正文，216路经江南路进出南京南站：https://jtj.nanjing.gov.cn/njsjtysj/202508/t20250806_5622960.html',
  coach: '江苏南京长途汽车客运集团官网《南京汽车客运南站》，2018-11-22；本轮2026-09-28打开正文，地址玉兰路98号：https://www.jsnjck.com/m/prod_view.aspx?Fid=t3%3A66%3A3&Id=235&TypeId=66',
  northWalk: '南京市公安局《平安蓝守护回家路》，2026-02-13；本轮2026-09-28打开正文，北广场至汽车客运南站步行联系：https://gaj.nanjing.gov.cn/jwdt/202602/t20260213_5793673.html',
  p8Opening: '江苏南京长途汽车客运集团官网，2025-04-17；本轮2026-09-28打开正文；原图本轮请求超时，图像结论仅沿用docs19 V3：https://www.jsnjck.com/m/news_view.aspx?Fid=t2%3A161%3A2&Id=2313&TypeId=161',
  p8Walk: '南京市公安局，2026-04-30；本轮2026-09-28打开正文；P8地面、江南路及天桥接西通道：https://gaj.nanjing.gov.cn/jwdt/202604/t20260430_5832895.html',
  plazas: '南京市政府《南京南站城市中轴将迎品质提升》，2026-04-24；本轮2026-09-28打开正文；只采用其现状描述，不把规划当建成：https://www.nanjing.gov.cn/msxx/202604/t20260424_5829160.html',
};

// Exhaustive keys prevent silently dropping a GovernanceSpace or assigning another object's ID.
export const LOCATION_EVIDENCE_REGISTRY: { [Id in LocationEvidenceId]: LocationEvidence & { id: Id } } = {
  'rail-core': {
    id: 'rail-core', title: '铁路核心区', status: 'located-context',
    confirmed: ['高架候车在铁路站台之上，到达换乘在铁路站台之下；不能将车库替代站台下的到达空间。', '公开建设资料的主站房156米乘417米与中央屋盖尺度不是同一个外包对象；不据此锁定整个站场边界。'],
    missing: ['几何：统一轴网、柱网、南北门和东西商业街墙线与当前模型的对应点。', '几何：轨顶、站台面及各层铺装面的独立标高；现有参考值不是竣工实测。', '权限：表7核心区文字范围尚未逐墙核对，也不是铁路全部产权或排他警区。'],
    source: [sources.hub, sources.rail, sources.case, '附录2表7第3、4行，印刷p50；正文表5，p25'],
    nextEvidence: '取得同版站房总平面、各层轴网图和南北剖面，核对主入口及商业街墙角控制点；职责边界另外核表7所指墙线。',
  },
  dropoff: {
    id: 'dropoff', title: '南北落客平台与进站入口', status: 'located-context',
    confirmed: ['南北入口不是同高镜像：北侧约+12.4米、南侧约+22.4米是既有历史设计参考值，尚非竣工标高。', 'IMG_8515可读3F铁路出发（南），支持所摄片段属于南侧高架进站环境；画面有柱廊、檐下人行带和相邻车道。'],
    missing: ['几何：南北平台的实际外包、匝道纵断面、车道宽度及各门轴线。', '配准：照片尚无与站房轴网对应的控制点；手机定位精度不足以定门位。', '权限：落客平台事项与外围道路交通指挥不可由同一位置标签合并。'],
    source: [sources.hub, sources.photo, sources.case, '正文表5 p24；附录2表7第6、21行，p50–51'],
    nextEvidence: '先取得南侧3F入口正面及沿柱廊连续照片，标出门号与对应轴线；另取北侧入口到候车层的连续记录和平台剖面。',
  },
  arrival: {
    id: 'arrival', title: '铁路到达与综合换乘', status: 'located-context',
    confirmed: ['到达层在铁路站台下，地铁站厅继续位于其下方；两者不能合为同一楼板。', 'IMG_8515中可读1F铁路到达下行导向，能支持南进站环境与到达层之间存在引导关系，不证明整段路径。'],
    missing: ['几何：出站闸机、商业街墙线、东西及南北通道、楼板开口的完整平面。', '连接：逐处下接停车或地铁的起终点、标高和付费区边界。', '权限：站外局部与地铁电梯门内事项不能覆盖整个到达层。'],
    source: [sources.hub, sources.metroAccess, sources.photo, sources.case, '附录2表7第3、4、23、24行，p50–52'],
    nextEvidence: '取得1F带北向的现行到达平面及出站口编号表，选一条出站口至地铁口的连续照片先核通，再扩展其他连接。',
  },
  plazas: {
    id: 'plazas', title: '南北广场', status: 'located-context',
    confirmed: ['南北广场分别联系站房两端，现有证据不支持以广场名称直接判属地。', '2026-04-24政府报道将北广场描述为开敞广场，并指出南广场至博爱路之间有下沉广场；报道中的新增设施为规划内容。'],
    missing: ['几何：南侧下沉部分的轮廓、高差、坡道和阶梯与铁路出站口的连接。', '几何：南北铺装、绿化、地下开口的现行边界；不能用两个同高矩形代表全部广场。', '权限：综合管养或协调关系不等于广场产权及行政分界。'],
    source: [sources.plazas, sources.case, '正文表5 p24；docs/23-district-spatial-evidence.md'],
    nextEvidence: '取得现状广场平面与南北向剖面，分别标出下沉边缘、台阶及通道；新城市设计方案与已建现状分图登记。',
  },
  'north-plaza': {
    id: 'north-plaza', title: '北广场', status: 'located-context',
    confirmed: ['位于站房北侧，2026-04现状描述为开敞广场；P5位于其西北一带，P8位于附近江南路区域。', '2026-02警方现场报道确认从北广场步行联系汽车客运南站。'],
    missing: ['几何：广场边界、北进站口、地下开口及P5步行口的共同坐标。', '权限：表7站前派出所列北广场事项，不证明完整北广场独占警区，也不扩展到南广场。'],
    source: [sources.plazas, sources.northWalk, sources.locations, sources.p8Opening, sources.case, '附录2表7第23行，p51'],
    nextEvidence: '获取北广场现状导览总图和广场至客运站、P5两条连续步行记录，识别共同固定参照点；责任段另取事项文件。',
  },
  'station-exterior': {
    id: 'station-exterior', title: '主体建筑外与落客平台下走廊', status: 'partial',
    confirmed: ['案例表7列出主体建筑外、落客平台下走廊等事项对象；这不是整个到达层的别名。', '南侧实拍可确认一段檐下外部人行环境，但3F檐下照片不能直接认定为表7所指平台下走廊。'],
    missing: ['对象识别：表7所指各段走廊的起止门号、所属楼层和与主楼墙线的对应。', '权限：具体事项责任段及适用日期；即使走廊定位，也不能自动生成现行警区。'],
    source: [sources.case, '附录2表7第23行，p51', sources.photo],
    nextEvidence: '请资料方在各层图逐段圈出原表走廊并标门号；补对应公共通行段照片，不将任何檐下照片直接替代责任段图。',
  },
  'metro-thresholds': {
    id: 'metro-thresholds', title: '连接地铁的电梯处与门内', status: 'partial',
    confirmed: ['案例表7明确提到连接地铁大厅与铁路主体的电梯处及B1地铁站厅电梯门内。', '到达层下接地铁站厅有政府答复支持，但没有证明某个现有模型电梯就是原表指称对象。'],
    missing: ['对象识别：相关电梯编号、门朝向、服务楼层及原表电梯处究竟对应哪些设施。', '几何：门槛、井道与楼板开口的坐标和两端标高。', '权限：门内事项的适用范围和现行权源；不得扩大为所有电梯或全部地铁站体。'],
    source: [sources.case, '附录2表7第24行，p52', sources.metroAccess, sources.metro],
    nextEvidence: '取得电梯设备编号表及带编号的站层图，拍摄门牌、上下层落点；由责任资料另确认哪些编号对应表7历史事项。',
  },
  metro: {
    id: 'metro', title: '两组地铁站厅、站台及换乘通道', status: 'partial',
    confirmed: ['6号线2026-09-29开通，与S1贯通，南京南站无需下车。南京南站纳入1、3、6、S1、S3五条线路。', '1/3与S1/S3原有两组连接有运营方材料；主站房下1/3与北广场6/S1/S3沿用工作拓扑，标高和方位未配准。', '旧实拍的S1到达功能仅属历史记录，不自动代表6/S1贯通后的当前方向牌。'],
    missing: ['几何：两组现行站层总图、独立标高、全套股道与站台功能、组间通道两端接点。', '连接：全部出入口开放状态、付费边界、电梯扶梯编号及洞口，不能由单幅局部照片补齐。', '运营与位置分开：6/S1贯通已核；现行逐台功能、站台编号和全部方向牌仍需站层图核定。'],
    source: [sources.metro, sources.metroGroups, sources.metroAccess, sources.metroOpening],
    nextEvidence: '优先获取带北箭头的两组现行站层图及同基准剖面；用可读设备编号核接口，运营公告已补核；下一步核贯通后的逐台功能，不靠空间模型推定编号。',
  },
  parking: {
    id: 'parking', title: 'P1至P8停车场集合', status: 'partial',
    confirmed: ['八个编号均有记录；P1/P3/P8为地面，P2/P4/P5/P6/P7为地下，各自资料日期见逐P条目。', 'P1/P2有2026共用入口改造依据；P2/P5/P6/P7有逐场接客改造依据；集合不是一个相通的大车库。'],
    missing: ['几何：八场没有共同配准的完整总平面、独立地坪标高和门位表。', '连接：入口点、出口点、步行口与地下库体外包必须分别补证。', '合同/权限非定位：逐场产权、运营、养护及平台合同未核，不能由八场服务覆盖反推统一权利人。'],
    source: [sources.parking, sources.classification, sources.eight, sources.shared, sources.pickup],
    nextEvidence: '按P1至P8逐场索取现行分区图、车行门位、坡道纵断面及步行接口；优先2026改造后的P1/P2与P8，合同另建逐场清单。',
  },
  roads: {
    id: 'roads', title: '外围公共道路与接入路口', status: 'located-context',
    confirmed: ['站东六朝路、站西江南路是既有停车资料的区域参照；2026共用入口报道明确六朝路南向北通行。', '2025-08交通局公告提供公交216路经江南路进出南京南站的道路级关系。'],
    missing: ['几何：路缘、道路断面、高架与地面交叉关系、现行路口转向及各停车口中心线。', '时点：2023整圈单行指南不能无条件代替2026交通组织；公告路线不证明全部道路现状。', '权限：表7所列开放道路的责任路段起止未核，不等于所列道路全长。'],
    source: [sources.hub, sources.parking, sources.shared, sources.busRoute, sources.case, '附录2表7第25行，p52'],
    nextEvidence: '取得现行站周交通组织图和关键路口公共导向照片，分别建立道路边、入口边、步行边；责任路段以日期明确的文件另核。',
  },
  commerce: {
    id: 'commerce', title: '分散商业与公共设施', status: 'partial',
    confirmed: ['案例分别记录铁路所辖商铺、地铁商业、非地铁B1商业、北广场地下商业及配电等公共设施，不是单一商业楼。'],
    missing: ['对象识别与几何：逐铺、广告位和共享设施编号、楼层、入口、边界及墙线。', '合同/权限非定位：不同权利人、所辖或开通使用前的限定须逐项对应；一个商铺坐标不证明服务合同或产权。'],
    source: [sources.case, '附录2表7第2、5、7及10至16行，p50–51；正文表5 p25'],
    nextEvidence: '索取可公开的铺位及公共设施编号图，先将编号对齐楼层和位置；租赁、产权与维保关系用对应清单单独核验。',
  },
  bus: {
    id: 'bus', title: '南京南站公交场站与接驳', status: 'partial',
    confirmed: ['2025-01交通部门现场检查记录确认南站公交场站存在。', '2025-08公告明确216路终点南京南站经江南路接入、驶离；可保留江南路道路级联系，不由此判定场站在路东或路西。'],
    missing: ['对象识别：现用上下客区、整备场与预留场的逐项对应，不能把案例所属公交场站集合画成一个已知地块。', '几何：场站与铁路站房的准确相对位置、门位、外包、发车站位；西侧平台及西南部说法未由本轮官方平面核定。', '运营/权限非定位：公告日期后的线路调整未全量核验，线路运营不等于场站产权或养护权。'],
    source: [sources.busInspection, sources.busRoute, sources.case, '附录2表7第18行，p51；正文表5 p25'],
    nextEvidence: '取得公交运营方现行南站场站导览或站位图，优先拍江南路入口标牌与站房同框、再拍完整上下客站位；据此核道路哪侧及接口。',
  },
  coach: {
    id: 'coach', title: '南京汽车客运南站', status: 'located-context',
    confirmed: ['运营方2018-11介绍明确玉兰路98号及紧邻铁路南京南站；2026-02警方现场报道确认北广场至客运南站的步行联系。', '这是独立的长途客运设施，不是铁路候车厅，也不是南京站旁的小红山客运站。'],
    missing: ['几何：主体轮廓、具体楼层、旅客门与班车门、发车区边界及与P4/P8的相对位置。', '配准：地址与北广场联系不能作为门口坐标；北广场西侧的精确落点未由本轮官方图件锁定。', '时点：2018介绍的检票口、发车位及班次数字未经本轮现状复核，不能移作铁路检票口数据。'],
    source: [sources.coach, sources.northWalk, sources.case, '附录2表7第19行，p51'],
    nextEvidence: '取得现行客运站旅客导览及班车进出总平面，补北广场至正门连续照片；将旅客入口与车辆道闸分开定位。',
  },
  construction: {
    id: 'construction', title: '施工红线与围挡', status: 'unlocated',
    confirmed: ['案例存在所辖施工区、工程红线及围挡外2米保洁等历史条件；2米仅是适用条件下的缓冲距离。'],
    missing: ['对象识别：具体工程、施工阶段、有效时段及围挡是否仍存在。', '几何：该阶段围挡闭合线、施工红线与出入口；当前不能围全站画2米带。', '权限非定位：所辖或区属工程须有对应文件，不能把工程边界等同区界或运营期职责。'],
    source: [sources.case, '附录2表7第6、8、22、27行，p50–52'],
    nextEvidence: '先确认展示哪一项工程及哪一天，再取得该阶段批准红线和现场围挡图；工程与时点未确定前不生成实体施工范围。',
  },
  'district-context': {
    id: 'district-context', title: '属地与综合协调关系（非实体地点）', status: 'unlocated',
    confirmed: ['案例有雨花台、江宁两套协调体系，以及财政、环境、绿化等事项关系；此ID不是机关驻址。', '三区选址背景、两区日常协调与各机构专业职责须分别表达。'],
    missing: ['非定位缺口：机构现行名称、委托授权、已移交设施清单及各自责任对象。', '不适用：该关系集合不应补一个中心点或完整管理面；如需画实体，须先拆出有编号的设施对象。'],
    source: [sources.case, '正文p3–4、p24、p26–27；附录2表7第1、9、15、17、26、28行，p50–52', sources.districts],
    nextEvidence: '先取得按事项列出的现行职责及移交清单，关联已有设施ID；只有另有展示驻址需求时才另核办公地点，不用照片GPS替代。',
  },
  'contract-assets': {
    id: 'contract-assets', title: '资产与服务关联（非单一合同地块）', status: 'unlocated',
    confirmed: ['此ID同时收纳合同服务、股权合作及其他资产管理关联；不是已经承接整站的空间范围。', '案例支持平台按资产和合同逐步承接服务，股东关系与服务能力本身不等于具体对象已签约。'],
    missing: ['非定位缺口：逐合同对象、签约主体、服务事项、有效期、移交状态与排除项。', '对象识别后才可补几何：资产编号及对应范围图；当前不能映射全部P1至P8或整站。', '权限非定位：服务、运营、产权、技术支持与行政权分别核验。'],
    source: [sources.case, '正文图5 p9、p10–13、p23–25；附录3表8 p53–54'],
    nextEvidence: '获取脱敏合同台账及对象附件，先建立合同到设施ID的对应；股权条目继续作为组织关系，不请求虚构合同地块坐标。',
  },
  P1: {
    id: 'P1', title: 'P1地面大型车辆停车场', status: 'located-context',
    confirmed: ['站东六朝路接入；历史导向图把P1/P2标识置于路东，2026报道再次确认P1地面及大型车辆用途。', '原P1出口改为P1/P2共用入口，入场后大车靠左至P1；原P1入口改专用出口。'],
    missing: ['几何：共用道闸轴线、分流转角、P1边界、步行口及与地下P2的投影重叠。', '冲突：两幅旧导向图的P1/P2南北标识顺序不同，不据图标次序定场区中心。'],
    source: [sources.parking, sources.shared, sources.classification, sources.guide],
    nextEvidence: '取得2026-06改造后总平面，或从六朝路共用入口至大车分支、专用出口的连续记录；标出道路固定参照点。',
  },
  P2: {
    id: 'P2', title: 'P2地下停车场', status: 'located-context',
    confirmed: ['东侧六朝路接入区域有依据；与P1共用入口后小车靠右直行入地下，P2原出口位置不变。', '有站内专用步行连接及2025接客区改造依据。'],
    missing: ['几何：入口位于道路一侧不等于地下库体都在该侧；是否跨路回折至站体下仍未确认。', '连接：完整坡道平纵断面、独立出口门位、步行口落点及车库地坪标高。', '模型限制：现有P1/P2上下叠放只是估计，不能从模型中心反证现实库体位置。'],
    source: [sources.parking, sources.shared, sources.pickup],
    nextEvidence: '优先索取P1/P2改造竣工或确认图，必须同时含库体外包、坡道与六朝路；步行通道另核上下落点。',
  },
  P3: {
    id: 'P3', title: 'P3地面停车场', status: 'located-context',
    confirmed: ['2021逐场答复为地面；历史现场导向显示在六朝路西侧、靠站体，北行左侧接入。', '桥上有遮盖不等于地下；2026警方仍将P3作为社会车辆停车场提及。'],
    missing: ['几何：现行外包、全部进出口、地面高差及步行连接。', '用途细分：未逐项核定现行泊位类型及网约车专属接客安排，不因缺证推定禁止。'],
    source: [sources.parking, sources.classification, sources.guide, sources.oldEntrances, sources.p8Walk],
    nextEvidence: '拍摄P3当前入口牌、出口与站房同框参照，取得地面分区图；按标牌核用途，不沿用旧总图数量。',
  },
  P4: {
    id: 'P4', title: 'P4地下停车场', status: 'located-context',
    confirmed: ['地下属性有逐场答复；历史导向把接入区域放在江南路西侧，南行右侧进入。', '历史入口照片分别标P4与出租车入口，两者不能合并为同一车场。'],
    missing: ['几何：地下库体外包、出口门位、与汽车客运站和其他地下空间的分界。', '连接：西侧步行接口、坡道标高及是否与其他车库贯通。'],
    source: [sources.parking, sources.classification, sources.guide, sources.oldEntrances],
    nextEvidence: '索取P4现行入口、出租车入口和客运站的同框总平面；单独核车行出口与到达层步行接点。',
  },
  P5: {
    id: 'P5', title: 'P5北广场地下停车场', status: 'located-context',
    confirmed: ['北广场西北一带有官方区域说明；地下及网约车接客有逐项依据。', '北广场步行可达P5；历史照片存在江南路接入的下行入口。'],
    missing: ['几何：库体外包、现行入口及出口道路、与北组地铁和P8的间距。', '连接：2023答复涉及的行人出口拓宽是否完成、现行人防门及上下落点。'],
    source: [sources.parking, sources.locations, sources.classification, sources.pickup, sources.metroAccess],
    nextEvidence: '取得P5现状平面及行人出口改造确认资料，补北广场到出口的连续照片；不以玉兰路上游路口替代道闸。',
  },
  P6: {
    id: 'P6', title: 'P6南广场西侧地下停车场', status: 'located-context',
    confirmed: ['地下；历史导向牌支持南广场西部，江南路接入；官方报道确认南广场步行接驳及网约车接客。'],
    missing: ['几何：现行入口、出口、库体外包和地坪标高。', '连接：与P7之间墙体或通道关系、南广场步行口落点；不能沿用早年临时地面场标签。'],
    source: [sources.parking, sources.classification, sources.guide, sources.oldEntrances, sources.pickup],
    nextEvidence: '核江南路接入分支的现行门牌和坡道断面，取得P6/P7同基准地下平面及南广场步行连接图。',
  },
  P7: {
    id: 'P7', title: 'P7南广场东侧地下停车场', status: 'located-context',
    confirmed: ['地下；历史导向牌支持南广场东部、六朝路接入；官方报道确认网约车接客与南广场步行联系。'],
    missing: ['几何：库体边界、入口/出口中心线、坡道断面和独立标高。', '连接：与P6的分界及是否相通、步行口到上客区的路径；博爱街上游路口不能替代六朝路门位。'],
    source: [sources.parking, sources.classification, sources.guide, sources.oldEntrances, sources.pickup],
    nextEvidence: '拍六朝路分流至P7的连续公共路段和现行导向，取得库体及步行图，与P6共用控制点校核。',
  },
  P8: {
    id: 'P8', title: 'P8地面停车与西通道天桥', status: 'located-context',
    confirmed: ['运营方2025-04公告定位为北广场附近江南路一带；2026警方确认地面停车、近绕城公路、江南路离场。', '警方明确步行经天桥接西通道；docs19既有目视记录显示所摄部分有上方高架，不能把地面理解为全场露天。'],
    missing: ['几何：江南路哪侧的完整外包、入口出口是否共口、道闸朝向及与P4/P5的分界。', '连接：人行天桥轴线、桥面高程、梯道及西通道落点。', '时点/合同非定位：2025投用公告与2026今年新增措辞冲突，不能推断搬迁；平台与P8的合同关系仍未核。'],
    source: [sources.p8Opening, sources.p8Walk, sources.parking],
    nextEvidence: '取得P8总平面和天桥剖面；连续记录江南路道闸到天桥再到西通道，地址仅用于查找，不直接转换成门位。',
  },
  'administrative-boundaries': {
    id: 'administrative-boundaries', title: '行政区界与全站配准', status: 'partial',
    confirmed: ['旧报告已核官方广域规划图，支持雨花台西/北、江宁南/东、秦淮更外围北至东北的区域参照。', '这些广域关系不支持三分站房，也不支持沿模型Z=0画雨花台与江宁区界。'],
    missing: ['几何：版本及坐标参考明确、精度适合站级的正式行政界；现有广域图不足以决定设施属地。', '配准：站房地理原点、方向、控制点、独立检查点及误差报告。', '权限非定位：即使区界配准，也不是铁路、地铁、公安、产权或合同范围。'],
    source: [sources.districts, sources.case, '雨花台官方规划PDF，第101页，2025-02编制；旧报告已目视：https://ghj.nanjing.gov.cn/ghbz/ztgh/202504/P020250421308037416573.pdf#page=101', '秦淮官方规划PDF，第79页，2025-03编制；旧报告已目视：https://ghj.nanjing.gov.cn/ghbz/ztgh/202504/P020250421305566476505.pdf#page=79'],
    nextEvidence: '先取得带版本、坐标系和精度说明的站周区界成果，再与站房控制点配准并独立检查；未通过前真实区界继续为空。',
  },
  'rail-gates': {
    id: 'rail-gates', title: '铁路检票区与站台对应', status: 'partial',
    confirmed: ['高架候车检票后下到铁路站台的层间关系已有依据。', 'IMG_8515的3F铁路出发（南）是进站导向，不是铁路检票口编号，不能据它给检票区编号。', '用户视频帧8517-01.jpg的局部指引牌可读A18–A21；这只确认画面出现该范围，不等于各检票口已逐一定位，也不代表当前全量编号，不据此解释箭头的精确方向。'],
    missing: ['对象识别：全部现行检票口编号、A/B或其他编排、位置与对应站台/股道；既有示意组数不是实际总数。', '几何：排队区、闸机、楼板洞口和下行通道的完整布局。', '运营非定位：具体日期车次的检票口/站台分配，不能由建筑几何自动生成。'],
    source: [sources.hub, sources.rail, sources.photo, sources.videoGates, sources.plan],
    nextEvidence: '取得铁路现行候车层导览与检票口至站台对应表，先用一组可读门号和上下落点的连续照片核实，再扩展全厅。',
  },
  'vertical-connections': {
    id: 'vertical-connections', title: '扶梯、电梯、楼梯与楼板洞口', status: 'partial',
    confirmed: ['铁路候车至站台至到达、到达下接地铁、两组地铁各自站厅下接站台，是已有层序约束。', 'docs20已核4号地铁口的局部下沉开口与楼梯扶梯；IMG_8515显示南侧1F到达下行导向及局部竖向设施，均不证明完整路径。', '运营方材料中33.57米乘1.8米属于特定无障碍改造坡道，不是整个组间换乘通道。'],
    missing: ['对象识别：逐台设备编号、类型、服务楼层、方向与开放状态，不能混同扶梯和电梯。', '几何：每处洞口边线、井道、上下平台坐标、标高和净空；不能从可见扶手反推井道尺寸。', '连接：北入口至候车、南侧下行、车库步行及无障碍完整链路尚未逐段核通。'],
    source: [sources.hub, sources.metro, sources.metroAccess, sources.metroGroups, sources.photo, sources.plan],
    nextEvidence: '建立一设备一编号的上下层对应表，配同基准剖面与连续公共通行段照片；先核一条南侧3F至1F再接地铁的路径，洞口与构件共同验收。',
  },
};

export const LOCATION_EVIDENCE: LocationEvidence[] = Object.values(LOCATION_EVIDENCE_REGISTRY);
