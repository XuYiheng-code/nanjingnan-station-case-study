export const BUILDING_EVIDENCE = [
  {id:'roof-patent',label:'主屋盖结构与斗拱',source:'中建安装 · CN103967285A · 2014-08-06',url:'https://patents.google.com/patent/CN103967285A/zh',finding:'工程实施例明确主屋盖南北 451.2 米、东西最宽 210.650 米，网架标高 41.200 至 58.164 米。与主站房外墙尺度分别管理。',status:'屋盖结构口径已记载；不是装修完成面，曲面控制点仍待核。'},
  {id:'bracket-patent',label:'南北立面不对称',source:'CN203867050U · 2014-10-08',url:'https://patents.google.com/patent/CN203867050U/zh',finding:'南京南站工程实施例记录南立面 8 套、北立面 6 套斗拱；层叠箱形钢构件。',status:'数量和构造类型有依据；柱距与节点外包为视觉估计。'},
  {id:'aerial-photo',label:'屋盖与雨棚形态',source:'长安街上的灯 · 航拍实景 · 2021-12-22',url:'https://commons.wikimedia.org/wiki/File:20211222_南京南站站房_航拍.jpg',finding:'中央主屋盖南北向延伸，中间抬高带与三组采光区、两侧坡面及低位雨棚相互区分，轨道沿东西方向穿出。',status:'有日期实拍；不能证明 2026 年全部设施状态。'},
  {id:'seu-site',label:'主站房尺度与立面',source:'东南大学土木工程学院 · 2011-10-07',url:'https://civil.seu.edu.cn/cxyxszx/2011/1007/c10222a93837/page.htm',finding:'施工现场参观记录给出主站房长 417 米、宽 156 米、建筑总高 57.97 米；南北陶板立面、两侧玻璃幕墙，主体两侧伸出无站台柱雨棚。',status:'建设期记录；不是竣工图。长宽轴向结合外部照片校核。'},
  {id:'nra-levels',label:'高架候车与垂直层次',source:'国家铁路局 · 正文日期 2014-04-21',url:'https://www.nra.gov.cn/ztzl/hy/gsgt/zgtl/gtcz/201602/t20160216_146051.shtml',finding:'15 台 28 线；高架候车层、站台层、出站换乘层、地铁站厅及地铁站台。南北高架桥连接候车大厅，检票后向下到站台。',status:'楼层关系已确认；层高、楼板边界和设施坐标待核。'},
  {id:'hall-photo',label:'候车厅形态',source:'西安兵马俑 · 候车大厅实拍 · 2020-09-11',url:'https://commons.wikimedia.org/wiki/File:南京南站候车大厅20200911_01.jpg',finding:'长向大厅、中央抬高的矩形藻井顶棚、两侧重复柱列，座椅与检票界面位于两侧。',status:'照片形态参考；柱距、座椅数量、闸机位置不作为实测。'},
] as const;

export const BUILDING_SPEC = {
  units:'meters', axes:{x:'east',y:'up',z:'south'},
  main:{width:156,length:417,reportedHistoricalHeight:57.97,source:'seu-site'},
  structuralRoof:{width:210.650,length:451.2,minElevation:41.2,maxElevation:58.164,source:'roof-patent'},
  // Visual reconstruction values stay separate from the sourced building envelope.
  estimated:{arrival:0,platform:10,waiting:20,metroHall:-7,metroPlatform:-14,canopyWidth:132,canopyHeight:28,canopyLength:450,railLength:650},
  warning:'Public-source reconstruction. Estimated level elevations and detail positions are not surveyed or suitable for navigation.',
} as const;
