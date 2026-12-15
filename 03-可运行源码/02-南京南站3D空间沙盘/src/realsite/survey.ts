// 南京南站实景重建 · 测量规格
// 坐标：米制；X 沿轨道指向东北偏东（方位角 61.71°），Z 沿主屋盖长轴指向东南偏南（方位角 151.71°），Y 向上。
// 原点 = 主屋盖平面中心（Google 卫星 z18 正射影像量得，WGS84 31.970691N, 118.792865E；与 OSM 站房外包中心相差约 10 m）。
// 置信等级：
//   measured  = 卫星正射影像直接量取（0.51 m/像素，屋面有高差位移，误差约 ±2 m）
//   osm       = OpenStreetMap 矢量（ODbL），已与影像叠合目视对齐
//   document  = 项目既有文献口径（docs/10、docs/18）
//   estimate  = 建模推定，等待图纸或现场核对

export type Confidence = 'measured'|'osm'|'document'|'estimate';
export type Spec<T> = {value:T;confidence:Confidence;note:string};
const s=<T,>(value:T,confidence:Confidence,note:string):Spec<T>=>({value,confidence,note});

export const GEO = {
  centerLat:31.970691,centerLon:118.792865,
  // 站房坐标系相对正北逆时针旋转 28.29°：轨道方位 61.71°，长轴方位 151.71°
  rotationDeg:s(28.29,'measured','以中央抬高带、两翼屋脊线的方向方差最大化求得；四角点法得 27.7°，取结构线结果'),
};
// 正北在站房坐标系中的方向
export const NORTH = {x:Math.sin(28.29*Math.PI/180),z:-Math.cos(28.29*Math.PI/180)};

export const LEVEL = {
  metroPlatform:s(-16.6,'document','设计论文转录的地铁站台层标高，未区分线路组'),
  underground:s(-8.0,'estimate','地下站厅、换乘通道与地下车库展示标高，真实值未取得'),
  arrival:s(0,'document','到达层 ±0.000，项目相对基准'),
  rail:s(12.4,'document','轨道层 +12.4 m（建设方采访口径）'),
  platformTop:s(13.65,'estimate','站台面 = 轨面 + 1.25 m（高站台常规值）'),
  waiting:s(22.4,'document','高架候车层 +22.400 m（设计文献）'),
};

export const ROOF = {
  depth:s(451.2,'measured','影像量得 453.5 m；专利 CN103967285A 记 451.2 m，取专利值'),
  widthEnd:s(214,'measured','南北两端外檐宽 ≈214 m（含挑檐）；专利记东西最宽 210.65 m'),
  widthMid:s(198,'measured','屋面两侧边内凹，中部最窄 ≈198 m'),
  eaveY:s(41.2,'document','专利网架最低 41.200 m'),
  ridgeY:s(50.5,'estimate','两侧坡面上缘'),
  bandTopY:s(58.2,'document','专利网架最高 58.164 m，取作中央抬高带顶'),
  band:{halfWidth:s(36,'measured','中央抬高带 X ≈ −38…+33 m'),halfDepth:s(163,'measured','Z ≈ ±163 m')},
  hipDepth:s(62,'measured','南北端坡面三角区：角点至 (±40, ∓163)'),
  endSkylights:s([-77,-50,-24,24,50,77],'measured','南北端坡面各 6 个约 10×10 m 方形天窗，Z ≈ ±200 m'),
  bandSkylightsZ:s([-71,0,71],'measured','中央带三组约 33×33 m 大采光区'),
  slopeStripsZ:s([-160,-128,-96,-64,-32,0,32,64,96,128,160],'measured','两侧坡面横向条形采光带，间距约 32 m，X ≈ 37…76 m'),
};

export const BODY = {
  // 主站房主体（东南大学 2010 记录：长 417 m、宽 156 m）
  halfWidth:s(78,'document','主体宽 156 m'),
  halfDepth:s(208.5,'document','主体长 417 m'),
};

export const WINGS = {
  // 东西两翼无站台柱雨棚（影像量取）
  inner:s(105,'measured','两翼内缘贴主屋盖'),
  outer:s(228,'measured','西翼外缘 −226…−227 m，东翼 +227…+231 m'),
  roofZ:s([-122,160],'measured','锯齿屋面段 Z 范围'),
  northBandZ:s([-157,-122],'measured','北侧平屋面配楼带，外缘延至 ±238 m'),
  southBandZ:s([160,199],'measured','南侧平屋面配楼带'),
  bandOuter:s(238,'measured','配楼带外缘'),
  ridgeSpacing:s(20.5,'measured','屋脊沿 X 方向约 20.5 m 一跨，共 6 跨'),
  bayZ:s(22,'measured','沿 Z 每格约 22 m'),
  eaveY:s(30,'estimate','两翼屋面高度，按实拍比例推定'),
};

// OSM 在 X=0 处 28 股道中心线（14 对）
export const TRACK_Z = s([
  -130.9,-125.4,-112.4,-105.0,-89.9,-83.3,-68.8,-61.4,-49.0,-41.5,-27.2,-19.7,-5.1,1.8,
  17.5,24.5,37.8,44.6,60.0,66.7,82.1,89.2,103.4,110.3,127.5,134.2,147.4,154.1,
],'osm','28 股道与影像叠合核对；X=−300…+300 m 间偏差 <4 m');

// 由股道间隙反推：13 座岛式站台 + 南北两侧各 1 座基本站台 = 15 座
export const PLATFORMS = (()=>{
  const t=TRACK_Z.value,out:{z:number;w:number;side:boolean}[]=[];
  out.push({z:t[0]-1.75-5,w:10,side:true});
  for(let i=1;i<t.length-1;i+=2){const a=t[i],b=t[i+1];out.push({z:(a+b)/2,w:b-a-3.5,side:false});}
  out.push({z:t[t.length-1]+1.75+5,w:10,side:true});
  return out;
})();
export const PLATFORM_X = s([-330,340],'measured','雨棚阴影西止 −325 m、东止 +340 m');
export const YARDS = [
  {name:'京沪场',z:-90,note:'OSM landuse=railway「南京南京沪场」'},
  {name:'宁杭场',z:15,note:'OSM「南京南宁杭场」'},
  {name:'宁安场',z:100,note:'OSM「南京南宁安场」'},
];

export const DECKS = {
  north:s({y:12.4,z0:-252,z1:-230,x0:-160,x1:175},'measured','北侧高架落客平台：OSM 桥梁 secondary_link，Z ≈ −245 m'),
  south:s({y:22.4,z0:199,z1:226,x0:-240,x1:195},'measured','南侧高架落客平台：OSM 桥梁 secondary，Z ≈ 202…223 m'),
};

export const PLAZA = {
  north:s({z0:-300,z1:-230,halfWidth:155,arcRadius:190,arcCenterZ:-300},'measured','北广场铺装区与半圆形环路'),
  south:s({z0:226,z1:375,halfWidth:90},'measured','南广场：Z 226…375 m 铺装与绿化'),
};

// 站内各层平面（多为推定，作为后续核图的占位骨架）
export const INTERIOR = {
  waitingGateX:s(34,'estimate','检票闸机线位于下站台扶梯口内端'),
  stairX:s([35,61],'estimate','每座站台在候车厅东西两侧各一组上下扶梯口'),
  exitStairX:s(140,'estimate','出站扶梯在两翼下方，通往到达层出站通道'),
  exitCorridorX:s(140,'estimate','到达层出站通道沿 Z 方向'),
  metroMain:s({x0:-38,x1:38,z0:-120,z1:120},'estimate','1/3 号线站厅位于主站房下方（docs/20 区域关系）'),
  metroNorth:s({x0:-90,x1:90,z0:-370,z1:-275},'estimate','6/S1/S3 站厅位于北广场下方（docs/20 区域关系）'),
};

export const PARKING_REGIONS = [
  {id:'P1',level:'surface',x:395,z:40,w:90,d:140,note:'站东侧六朝路一带，大型车辆地面停车'},
  {id:'P2',level:'underground',x:390,z:70,w:120,d:180,note:'站东侧六朝路一带，地下'},
  {id:'P3',level:'surface',x:300,z:-200,w:70,d:60,note:'六朝路西侧靠站房，地面'},
  {id:'P4',level:'underground',x:-330,z:-40,w:110,d:150,note:'江南路西侧，地下'},
  {id:'P5',level:'underground',x:-200,z:-330,w:90,d:80,note:'北广场西北侧，地下'},
  {id:'P6',level:'underground',x:-150,z:300,w:120,d:90,note:'南广场西侧，地下'},
  {id:'P7',level:'underground',x:150,z:300,w:120,d:90,note:'南广场东侧，地下'},
  {id:'P8',level:'surface',x:-330,z:-215,w:90,d:50,note:'北广场附近江南路一带，部分在高架下'},
] as const;

export const SOURCES = [
  'Google 卫星影像 z18（Google Earth 同源，2025 年前后成像），仅作描图核对，不随发布',
  'OpenStreetMap 贡献者（ODbL）：股道、道路、周边建筑与用地',
  '专利 CN103967285A（2014）：屋盖网架尺寸与高度',
  '东南大学 2010 现场记录：主站房 417×156 m',
  '项目既有核查：docs/10、docs/18、docs/19、docs/20',
];
