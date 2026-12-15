# 南京南站地铁空间证据与建模建议

> 2026-10-12补充：6号线已于2026-09-29开通初期运营，并与S1贯通，南京南站无需下车继续乘车。现行展示按[6号线更新记录](44-metro-line6-update-2026-10-12.md)处理；下文“状态待核”等结论保留为9月26日的历史记录。旧S1终到实拍不代表贯通后的现行站台功能，精确方位和标高仍待核。

核对日期：2026-09-26。范围仅为 1、3、S1、S3 及 6 号线运营状态，不涉及停车场、行政区划或治理主体。本报告承接 `18-hub-spatial-evidence-2026-09-26.md`，不改动旧报告及模型代码。

## 1. 本轮结论

1. **四线应拆成两个车站空间组，各有站厅与站台，通过换乘通道连接。** 这是南京地铁自编材料已经确认的关系，不应继续用一个地下大厅和两条轨道代表四线。依据继承自旧报告 S10：[南京地铁汇报材料，第 8 页](https://jtj.nanjing.gov.cn/njsjtysj/202408/P020240829611859817680.pdf)。本轮检索取得其文字索引，但未重新成功打开完整 PDF。
2. **1/3 同向同台至少取得北行岛台的直接实拍支持。** 同一岛台两侧分别有 1 号线“八卦洲大桥南”和 3 号线“林场”导向，不能将两线画成互不相通的两个独立车站。见下文 V1。
3. **S1/S3 的中央岛台不能画成任意方向共用的出发台。** V2 的照片题注为 S1 到达、S3 发车共用岛台，画面清晰显示 S3 往高家冲导向；它支持特定到发功能配对，不足以给全部侧台、股道编号和东西坐标定稿。
4. **2026 场景中的 3 号线南行方向应更新为“秣陵”。** 三期已于 2025-12-19 开通；不能照搬仍写“秣周东路”的旧站台图。见第 3 节。
5. **未取得两个车站组的独立标高、统一基准竣工剖面和现行完整站层图。** 两组可分别建立站厅、站台与连接，但不能将示意高度或楼层称呼写成实测高程。
6. **截至核对日未核到 6 号线载客开通公告。** 只能保留“载客状态待核”，不增加运营列车或宣称五线已运营。见第 7 节。

证据分级：A 为本轮看过的一手正文或摄影者原始实拍；B 为旧报告已核的一手材料、本轮继承；C 为二级资料提供的待核拓扑线索。实拍只证明拍摄时可见的局部结构，不自动证明 2026 年全部设施状态。

## 2. 可视材料：已核图与未核图分开

本轮实际查看了 V1—V5 的图像。以下提供原图文件页，便于追溯原尺寸、作者、拍摄日期及许可；没有将远程图片另存为项目资产。V1、V2、V4 附预览。截图或照片中的左右，均不得直接替代模型的东西方向。

### V1：1/3 北行同向换乘岛台，2025-05-17

[原图与许可](https://commons.wikimedia.org/wiki/File:Platform_(Northbound)_of_NJN_Sta._of_Nanjing_Metro_Line_1_and_3_20250517_02.jpg)。摄影者：4084470 0.smil；CC BY 4.0。

![1、3号线北行同岛台实拍](https://thumb.wikimedia.org/wikipedia/commons/thumb/7/79/Platform_%28Northbound%29_of_NJN_Sta._of_Nanjing_Metro_Line_1_and_3_20250517_02.jpg/960px-Platform_%28Northbound%29_of_NJN_Sta._of_Nanjing_Metro_Line_1_and_3_20250517_02.jpg)

能读到同一可步行岛台两边的绿色 3 号线“林场”、蓝色 1 号线“八卦洲大桥南”导向。可用于屏蔽门、导向吊牌、蓝色柱面、灰色地面及盲道的视觉参考；不能由照片透视反推精确台宽、柱距或镜头朝向。

### V2：S1 到达与 S3 发车中央岛台，2019-12

[原图与许可](https://commons.wikimedia.org/wiki/File:201912_S1_Terminus_and_S3_Departing_Platform_at_Nanjing_South_Station.jpg)。摄影者：MNXANL；CC BY-SA 4.0。

![S1到达与S3发车岛台实拍](https://thumb.wikimedia.org/wikipedia/commons/thumb/1/15/201912_S1_Terminus_and_S3_Departing_Platform_at_Nanjing_South_Station.jpg/960px-201912_S1_Terminus_and_S3_Departing_Platform_at_Nanjing_South_Station.jpg)

照片题注说明两侧到发功能，画面可读 S3 往高家冲、往江北方向的紫红色导向。站台中部可见竖向交通设施区域。照片中的临时封闭状态不得套用到当前；一张图也不能确定全站扶梯数量及电梯位置。

### V3：连接两组车站的通道，2017-04-04

[原图与许可](https://commons.wikimedia.org/wiki/File:201704_Transferring_channel_at_Metro_Nanjing_South_Railway_Station.jpg)。摄影者：MNXANL；CC BY-SA 4.0。

可见连续长通道、重复方柱、1/3 号线前行导向，以及侧向出口分支和闸机界面。适合恢复“主通道 + 分支出入口 + 付费区边界”的空间语言，不能从画面数柱推算通道实际全长。图中出口范围指引是历史导向，不等于当前所有出口均开放。

### V4：4 号口与铁路到达层的上下连接，2025-08-23

[原图与许可](https://commons.wikimedia.org/wiki/File:Exit_No._4_of_NJN_Sta._of_Nanjing_Metro_20250823_04.jpg)。摄影者：4084470 0.smil；CC BY 4.0。

![4号口下行进入地铁的实拍](https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/Exit_No._4_of_NJN_Sta._of_Nanjing_Metro_20250823_04.jpg/960px-Exit_No._4_of_NJN_Sta._of_Nanjing_Metro_20250823_04.jpg)

可见到达空间中的下沉开口、楼梯及扶梯、围栏和地铁导向。模型需先在上层楼板留真实贯通的洞口，再接下方平台；不能把扶梯顶端嵌入完整楼板。只能确认 4 号口这个局部节点，未由此核定其全局坐标。

### V5：S1/S3 站厅，2024-06-25

[原图及许可页](https://commons.wikimedia.org/wiki/File:The_S1%26S3_Concourse_of_Metro_Nanjing_South_Railway_Station_in_Nanjing_2024.jpg)。摄影者：Kmchang28；本轮未逐项抄录其许可条件，后续作为成品素材使用前应查文件页。

可见六边形顶棚单元、圆柱、玻璃服务亭及闸机区域。与 V1/V3 的方柱、线性顶棚不同，说明两组空间不宜共用一套完全相同的装饰模板。广告包柱属于拍摄时外观，不作为固定建筑材质。

### 后续可优先取用的图件线索

| 材料 | 本轮状态 | 用途与限制 |
| --- | --- | --- |
| [2026-08-15 的 1/3 站厅照片](https://commons.wikimedia.org/wiki/File:Concourse_of_Line_1%263,_Nanjing_South_Railway_Station,_Nanjing_Metro_20260815.jpg) | 文件信息已找到；图像未成功核读 | 比旧实拍更接近展示日期，不能在未看图前宣称最新闸机布局已确认 |
| [2025-07-12 的 S3 到达侧台照片](https://commons.wikimedia.org/wiki/File:Platform_(Terminal)_of_NJN_Sta._of_Nanjing_Metro_Line_S3_20250712.jpg) | 找到文件页线索；图像未核读 | 可补中央岛台以外的到达侧台，不据标题补精确坐标 |
| [出入口照片集合](https://commons.wikimedia.org/wiki/Category:Nanjing_South_Railway_Station_(Nanjing_Metro)_exits_and_entrances) | 查到包含 2、3、5、6、7、10、11 等口的照片索引，未逐张核图 | 适合做逐口对照表；不能将集合当完整出入口平面图 |
| [南京地铁官方线网图](https://www.njmetro.com.cn/njdtweb/dtweb/images/map_new.jpg) | 本轮请求超时，未读图 | 文件名不带日期，后续取得时仍需记录图内版本，不能据 URL 推断 6 号线运营 |
| [南京地铁线路入口](https://www.njmetro.com.cn/njdtweb/home/go-line.do) | 本轮未成功打开 | 尚未取得可核读的完整站层及出入口布局图 |

## 3. 线路颜色、方向及站台功能

| 线路 | 方向牌/功能建议 | 颜色处理 | 证据强度 |
| --- | --- | --- | --- |
| 1 | 北行“八卦洲大桥南”；南行“中国药科大学” | 蓝色；V1 实拍直接支持蓝色标识 | 北行方向 A；南行名称与全站对应关系仍应由现行运营图复核 |
| 3 | 北行“林场”；南行“秣陵” | 绿色；V1 直接支持 | 北行 A；南延开通事实 A，不能使用旧终点代替当前全线南行方向 |
| S1 | 南京南站端分到达、发车功能；远端“空港新城江宁”保留为待现行运营图核定的方向标注 | 可暂用青绿色显示；本轮未取得官方色值规范，不能标官方 RGB/HEX | 中央岛台到达功能有 V2 题注支持；终点及其当前牌面文字尚未由本轮官方图锁定 |
| S3 | 南京南站端分到达、发车功能；发车方向“高家冲” | 紫红色；V2 直接支持，不要混用 3 号线绿色 | 中央岛台发车方向 A；完整侧台和线路出口方位待平面图 |

3 号线三期于 **2025-12-19 开通**，由既有秣周东路向秣陵延伸。开通日期见[南京市政府 2026-01-08 报道](https://www.nanjing.gov.cn/zzb/ywdt/njxx/202601/t20260108_5759463.html)，建设参与方也有[北京城建 2026-01-13 报道](https://www.bucg.com/xwxx/qydt/20260113/44988-m.shtml)。终点位置可追溯至[2025-12-19《南京晨报》原版 PDF](https://doss.xhby.net/zpaper/njcb/pc/att/202512/19/782582a0-f2fc-499f-a52f-19d45ac7ceb0.pdf)的检索文字；本轮未将该版面的路线示意当作已核图使用。

颜色建议只用于辨识四线，不从曝光、白平衡不一致的照片采样后宣称标准色。方向名称也不自动等于当日每班列车的终到站，短交路需要另查时刻资料。

## 4. 平面结构：已确认关系与候选关系

### 两组相对位置

工作拓扑继续采用“1/3 组在铁路站房下，长轴南北向；S1/S3 组在北广场下，长轴东西向；组间经通道连接”。但它仍是旧报告延续的待核图布局，本轮没有取得运营方原始总平面，不能升级为已配准坐标。

```text
                         北 / -Z
          [ S1/S3 组：东西向长轴，北广场下 ]
                         |
                    组间换乘通道
                         |
                [ 1/3 组：南北向长轴 ]
                [ 铁路主站房投影范围内 ]
                         南 / +Z

       此图仅表达候选相对关系，不是比例图或实际通道中心线。
```

方位线索见[车站二级资料索引](https://zh.wikipedia.org/wiki/南京南站_(地铁))及其所引[南京地铁集团 2023-07-18 答复](https://liuyan.people.com.cn/threads/content?tid=18347587)。本轮答复原页没有返回可读正文，因此其中的方位和长度不能冒充本轮核到的运营方原文。

### 1/3 组

- V1 能确认北行共享岛台：一侧 1 号线往八卦洲大桥南，另一侧 3 号线往林场，旅客可在岛台内部横向换乘。
- “双岛四线、另一个岛台服务南行两线”是有二级资料支持的候选完整结构，可作为待核资产方案；本轮的一张北行实拍不能独立证明另一岛台、四股道排列及其东西方位。
- 暂不要给模型边缘命名为真实的“第几站台”。先以 `line + destination + arrival/departure` 标识功能，取得官方站层图再绑定站台编号和全局位置。

### S1/S3 组

旧报告所核[宁和城际一期环评简本，表 1.4-2，书内第 4 页](https://sthjt.jiangsu.gov.cn/jshbw/hpzl/201307/P020130715313479844735.pdf)明确为与机场线共建、地下两层、“一岛两侧”。这是历史设计结构证据 B，不是当前竣工平面。

结合 V2，中央岛台的两边应分别承接 S1 到达和 S3 发车功能。二级资料另列 S1 发车侧台、S3 到达侧台，形成三座物理站台、四股道的候选拓扑。**“一岛两侧”这个短语单独不能证明股道数量**；四股道和下面的横向顺序需继续用原始平面或覆盖完整站台的照片确认。

```text
候选横向功能顺序，不指定哪边是地理北侧：

S1发车侧台 | S1发车轨道 | S1到达轨道 | 中央岛台 | S3发车轨道 | S3到达轨道 | S3到达侧台
                                      S1下客 / S3上客
```

不要把此结构直接简化成“一列车两边同时开门”的两股道布局；也不要因为 V2 两个功能同岛，就让 S1 与 S3 列车运行在同一股道。线路离站后的曲线、渡线、折返线均未在本轮取得图证，暂不按真实设施复刻。

## 5. 出入口、扶梯和通道

| 连接对象 | 本轮可用依据 | 给模型的约束 |
| --- | --- | --- |
| 铁路到达层至地铁站厅 | V4；旧报告 S9 的政府答复明确地铁站厅上部是铁路到达大厅 | 留楼板洞口、上下平台、楼梯/扶梯与围护；不要让铁路到达层和地铁站厅共用一张地板 |
| 2/3/4 号口的铁路换乘关系 | [2023 年第 0405 号人大建议答复](https://www.nanjing.gov.cn/xxgkn/jytabljggk/2023njytabl/shirddbjy/202312/t20231205_4115529.html)，继承旧报告 | 可以保留三个真实出口名称作为证据对象，但“免安检”是该答复日期的组织关系，不据此承诺 2026 通行规则 |
| 两组站厅间换乘 | 南京地铁 2024 汇报材料、V3 | 保留连续连接、出入口分支和付费边界；不可让旅客穿轨道或先出地铁闸机再完成所有换乘 |
| 站厅至站台 | V2 的局部竖向设施；分站厅/站台结构 | 每组分别建竖向连接，入口落在相应可步行平台内；扶梯数量、方向、电梯井坐标仍未核定 |
| 无障碍换乘 | 旧报告核得汇报材料第 8 页的坡道长 33.57 m、宽 1.8 m | 数值只属于材料中的改造坡道，不能变成全通道的长度/宽度，也不能推导两组完整高差 |

出入口分组“2—6 在 1/3 站厅一带、1/7 在连接通道、8—11 在 S1/S3 站厅一带”目前仅来自二级布局索引，**不作为锁定坐标的证据**。V4 只核实 4 号口局部形态；尚无现行完整出口平面，不能声称所有 11 个口的位置、开放状态及无障碍条件均已确认。

## 6. 独立层序与标高

| 空间 | 能确认的关系 | 独立标高结论 |
| --- | --- | --- |
| 1/3 站厅 | 在铁路到达大厅下方 | 未取得可靠独立数值 |
| 1/3 站台 | 位于本组站厅下方；北行岛台可同台换乘 | 未取得可直接绑定模型基准的竣工标高 |
| S1/S3 站厅 | 与本组站台分层；本组历史设计为地下两层 | 未取得可靠独立数值 |
| S1/S3 站台 | 在本组站厅下方，中央岛台至少承接两种到发功能 | 未取得可靠独立数值；不能由 1/3 标高复制 |
| 组间通道 | 连接两组空间，有无障碍坡道改造证据 | 两端高程及全程坡度未取得；不能假定整条水平 |

旧报告里的 **-16.600 m** 来源是历史设计论文的公开转录，原始作用对象和基准尚需论文原页/剖面核定。本轮未增加能将其分别分配给四条线路的证据。环评中南京南站一行未给出可采用的地面标高、底板埋深，不能拿相邻车站的数据补空。

公开二级资料存在 1/3 站台称 B2 或 B3 的差异。楼层代号是空间名称，不足以证明两组平台同高或差一层；接口建议使用“1/3 站厅、1/3 站台、S1/S3 站厅、S1/S3 站台”，把 `elevation` 与 `displayY` 分开。当前展示采用的 -6.2/-13.2 只能继续作为示意参数，不应出现在“真实标高”栏。

## 7. 6 号线：截至 2026-09-26 的状态

- [2026-01-09 官方报道](https://www.nanjing.gov.cn/msxx/202601/t20260109_5761233.html)说明 6 号线进入不载客试运行。这不等于载客运营。
- [宁政办发〔2026〕52 号](https://www.nanjing.gov.cn/zdgk/202609/t20260924_5917315.html)，文件日期 2026-09-23，第 44 项仍列推动 6 号线开通运营的任务。它不能单独证明 9 月 26 日仍未开通，但不支持把预期年份直接变成运营事实。
- [南京地铁 2026-09-23 节假日运营安排](https://www.nanjing.gov.cn/zzb/hdhy/hygq_72666/202609/t20260923_5916215.html)能为 1/3/S1/S3 的近期服务状态提供依据；没有列 6 号线不构成独立的停运或未开通证明。

**本轮处理结论：尚未核到截至指定日期的载客开通公告，不认定已经载客，也不将检索未发现写成确定未开通。** 模型建议 `passengerOperationStatus: 'unverified'`、`passengerServiceEnabled: false`；后一个值是证据不足时的展示开关，并非运营事实字段。没有新的正式公告前，不画载客列车、不配时刻表、不写“五线换乘”，也不把 S1/6 贯通规划视为已实施运营组织。

## 8. 给主线程的相对位置和层序交付

下列为模型数据设计建议，不是实测坐标，也不是已执行的代码变更。

```json
{
  "asOf": "2026-09-26",
  "coordinateConvention": { "x": "east", "y": "up", "z": "south" },
  "groups": [
    {
      "id": "metro-1-3",
      "lines": ["1", "3"],
      "relativePlacement": "under-railway-building",
      "longAxisCandidate": "north-south",
      "placementEvidence": "secondary-pending-plan",
      "verticalOrder": ["rail-arrival", "metro-1-3-concourse", "metro-1-3-platforms"],
      "concourseElevation": null,
      "platformElevation": null,
      "platformTopologyCandidate": "two-islands-four-tracks",
      "visuallyVerifiedRelationship": "line-1-and-line-3-northbound-shared-island"
    },
    {
      "id": "metro-s1-s3",
      "lines": ["S1", "S3"],
      "relativePlacement": "under-north-square",
      "longAxisCandidate": "east-west",
      "placementEvidence": "secondary-pending-plan",
      "verticalOrder": ["metro-s1-s3-concourse", "metro-s1-s3-platforms"],
      "concourseElevation": null,
      "platformElevation": null,
      "historicalPlatformForm": "one-island-two-side-platforms",
      "platformTopologyCandidate": "three-platforms-four-tracks",
      "photoDocumentedRelationship": "s1-arrival-and-s3-departure-central-island"
    }
  ],
  "transfer": {
    "connects": ["metro-1-3", "metro-s1-s3"],
    "type": "pedestrian-paid-area-connection",
    "length": null,
    "width": null,
    "endpointElevations": null
  },
  "line6": {
    "passengerOperationStatus": "unverified",
    "passengerServiceEnabled": false
  }
}
```

建模顺序建议：先搭两个可辨识的站厅/站台组和连续换乘关系；再按实拍区分两组的柱形、顶棚、屏蔽门与吊牌；最后依据原始平面补出口和竖向设施位置。展开模式的人工偏移不能回写为真实标高。若候选平面暂用于展示，源数据仍保留待核状态，不将示意资产导出为真实导航。

**这轮仍缺的核心材料：** 带北箭头的现行地铁站层总图；可读的完整出入口图；两组站台、站厅的独立标高与统一基准剖面；S1/S3 全部侧台及股道功能的官方平面；截至核对日的 6 号线正式载客公告。主线程若从新 PDF 取得这些图，应优先覆盖本报告的候选关系，并记录具体页码和图名。
