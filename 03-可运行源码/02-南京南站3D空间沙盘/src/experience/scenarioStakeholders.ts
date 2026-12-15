import type {ScenarioId} from './sessionConfig';

export type {ScenarioId} from './sessionConfig';
export type StakeholderFocus = 'hub' | 'pickup' | 'exit' | 'road' | 'incident' | 'approach';
export type StakeholderId = 'platform' | 'teams' | 'passengers' | 'drivers' | 'authority' | 'party'
  | 'yuhuatai' | 'jiangning' | 'assets' | 'commissioners';

export interface StakeholderSource {
  kind: 'case_fact' | 'teaching_analysis';
  label: string;
  location: string;
}

export interface ScenarioStakeholder {
  id: StakeholderId;
  label: string;
  name: string;
  concern: string;
  duty: string;
  cooperation: string;
  boundary: string;
  tension: string;
  sources: readonly StakeholderSource[];
  background?: boolean;
  focus?: StakeholderFocus;
  focusLabel?: string;
}

export interface StakeholderScenario {
  code: 'S01' | 'S02';
  relationship: string;
  limit: string;
  stakeholders: readonly ScenarioStakeholder[];
}

export const STAKEHOLDER_ANALYSIS_NOTE = '关注与取舍为教学分析，非访谈原话或真实心理陈述。';
export const STAKEHOLDER_ROLE_NOTE = '玩家是交控万物运营协调员；万物云提供专业服务与技术能力，二者不能作为同一法人。';
export const STAKEHOLDER_LOCATION_NOTE = '定位仅指教学任务位置，不是现实机关办公点，也不表示已向该机关派单。';

const IDENTITY: StakeholderSource = {
  kind: 'case_fact', label: '平台企业与能力来源',
  location: '案例印刷p8–13、图5；docs/22 §4.1。',
};
const SERVICE: StakeholderSource = {
  kind: 'case_fact', label: 'E01 · 服务整合',
  location: '案例“服务整合”，印刷p10附近，20260131A；docs/15 §1、docs/29 §3.1。',
};
const FIELD: StakeholderSource = {
  kind: 'case_fact', label: 'E03 · 运营集成与现场校验',
  location: '案例印刷p12–22；docs/22 §4.1、§6，docs/29 §3.1。',
};
const ROAD: StakeholderSource = {
  kind: 'case_fact', label: 'E04 · 停车场里的博弈',
  location: '案例印刷p23–24，20251022C；docs/15 §1–3、docs/22 §7。',
};
const BOUNDARY: StakeholderSource = {
  kind: 'case_fact', label: 'E05 · 云城队长的禁区',
  location: '案例印刷p23；docs/22 §7、docs/34“真实性与教学使用”。',
};
const ASSETS: StakeholderSource = {
  kind: 'case_fact', label: 'E06 · 资产与服务范围',
  location: '案例“物业服务的壁垒”，印刷p24–25、附录表7/8；docs/22 §6、§8 C07–C08。',
};
const COMMISSIONING: StakeholderSource = {
  kind: 'case_fact', label: 'E08/E09/E10 · 两区运营与历史背景',
  location: '案例印刷p2–4、p26–27；docs/22 §3、§8 C01，docs/29 §3.1。',
};
const YUHUATAI_CHAIN: StakeholderSource = {
  kind: 'case_fact', label: '雨花台侧综管协调与考核',
  location: '案例印刷p3–6、p10、附录表7 p50；docs/22 §4.1、§4.2 T7-01。',
};
const JIANGNING_CHAIN: StakeholderSource = {
  kind: 'case_fact', label: '江宁侧综管协调与考核',
  location: '案例印刷p4、p11、p26–27；docs/22 §4.1，docs/29 E08/E09。',
};
const BACKGROUND_LESSON: StakeholderSource = {
  kind: 'teaching_analysis', label: '背景主体关注、协作与限制',
  location: 'docs/29 §4；docs/36 §4；不作为部门或权利人访谈引述。',
};
const PARKING_LESSON: StakeholderSource = {
  kind: 'teaching_analysis', label: 'S01 · 主体关注、取舍与教学分工',
  location: 'docs/29 §4、§6、§8；docs/35 §3；docs/36 §2、§4。',
};
const BOUNDARY_LESSON: StakeholderSource = {
  kind: 'teaching_analysis', label: 'S02 · 主体关注、取舍与教学分工',
  location: 'docs/34“场景编排”；docs/35 §4；docs/36 §3–4。',
};

const BACKGROUND_STAKEHOLDERS: readonly ScenarioStakeholder[] = [
  {
    id: 'yuhuatai', label: '雨花台侧综管协调链', name: '雨花台侧综管协调链（背景）',
    concern: '服务按雨花台侧要求完成，属地事项有反馈。',
    duty: '依案例开展综管协调、服务发包与考核；本轮不模拟。',
    cooperation: '对接交控万物；跨区事项需与江宁侧协调。',
    boundary: '案例记南站综管办受管委会与雨花台区政府领导，依法委托或授权是条件；不据此核定现行权限，也不当然指挥江宁、铁路或地铁全部事项。',
    tension: '雨花台侧要求与江宁侧分别保留；交控万物统一作业不等于统一两区部署和验收。',
    sources: [YUHUATAI_CHAIN, COMMISSIONING, BACKGROUND_LESSON], background: true,
  },
  {
    id: 'jiangning', label: '江宁侧综管协调链', name: '江宁侧综管协调链（背景）',
    concern: '江宁侧保障安排和服务标准得到落实。',
    duty: '依案例独立部署属地保障、对接服务并考核；本轮不模拟。',
    cooperation: '对接交控万物；跨区事项与雨花台侧协调，各自标准保留。',
    boundary: '案例中的江宁侧与雨花台侧并行，不当然接受雨花台侧指挥；完整现行机构名称、法定清单与责任面未核。秦淮仅有历史选址背景，不新增当前第三条管理链。',
    tension: '两区任务可能争用同一企业资源，需要分别沟通和反馈；本轮不模拟跨区任务争用或自动验收。',
    sources: [JIANGNING_CHAIN, COMMISSIONING, BACKGROUND_LESSON], background: true,
  },
  {
    id: 'assets', label: '资产权利人', name: '资产权利人（未逐场核定，背景）',
    concern: '资产使用有依据，原有服务和权利得到尊重。',
    duty: '使用条件须与相应权利人核对；产权、运营、管养分开。',
    cooperation: '与交控万物及相应发包管理方核对对象、合同与使用条件。',
    boundary: '这是未逐场核定的权利人类别，不是一个统一法人或机关；不从管养记录推定产权，不指定P2实际权利人，也不新增P2合同。',
    tension: '相邻空位或设施不能直接纳入平台资源池，临时使用依赖权利与条件核对；本轮不模拟合同谈判或授权变更。',
    sources: [ASSETS, BACKGROUND_LESSON], background: true,
  },
];

export const SCENARIO_STAKEHOLDERS: Record<ScenarioId, StakeholderScenario> = {
  'parking-01': {
    code: 'S01',
    relationship: '场内服务依靠队伍、旅客与司机配合；外围交通由道路协作方独立安排。',
    limit: 'P2仅作模型载体，不据此确认真实合同、产权、事故门位或行政归口。',
    stakeholders: [
      {
        id: 'platform', label: '交控万物', name: '交控万物运营协调员（玩家）',
        concern: '接人和离场都能改善，保留未完成事项。',
        duty: '组织本轮场内服务、请求道路协作；不指挥公共道路。',
        cooperation: '接收队伍报告，联络道路方，回应旅客与司机。',
        boundary: '本轮可调服务是教学资源；案例只支持部分场内管控，不证明交控万物已承接P2全部业务。万物云是能力来源，不替代本地服务法人。',
        tension: '核查与引导争用有限队伍；场内改善可能仍受外围道路制约。',
        sources: [IDENTITY, SERVICE, ROAD, PARKING_LESSON], focus: 'hub', focusLabel: '场内任务全局',
      },
      {
        id: 'teams', label: '执行队伍', name: '现场执行队伍',
        concern: '任务明确、能够到场，原有服务有人接续。',
        duty: '到场核查、引导、回传；不替道路方执行交通指挥。',
        cooperation: '接受协调员安排，与旅客、司机沟通并提供协同依据。',
        boundary: '两支队伍是教学配置，不是企业真实编制；同一队不能同时核查与引导，到场和报告回传分别计时。',
        tension: '抽人去核查可更新依据，也可能让接人服务暂缺人手。',
        sources: [FIELD, ROAD, PARKING_LESSON], focus: 'exit', focusLabel: '出口核查任务点',
      },
      {
        id: 'passengers', label: '旅客', name: '到站接驳旅客',
        concern: '找到接人车辆，少绕行、少等待，安全接驳。',
        duty: '表达接驳需求、提供现场反馈；不是管理或派单方。',
        cooperation: '与司机确认接人位置，向服务队求助。',
        boundary: '旅客是服务对象；这里的关注是教学分析，未模拟个体心理、议价或自主决策。',
        tension: '尽快接到人依赖司机与引导配合；局部等待减少不代表离场顺畅。',
        sources: [PARKING_LESSON], focus: 'pickup', focusLabel: '接人服务任务点',
      },
      {
        id: 'drivers', label: '接人司机', name: '接人司机',
        concern: '接到人并顺利离场，减少寻人和排队。',
        duty: '按现场引导完成接人和离场；无道路指挥权。',
        cooperation: '与旅客确认位置，配合现场队伍和道路交通安排。',
        boundary: '车辆、需求和等待为教学过程；不把司机设为违章者，也不模拟真实个人偏好。',
        tension: '接人停留影响后车；加快入库可能增加库内等待，出库又受道路约束。',
        sources: [ROAD, PARKING_LESSON], focus: 'pickup', focusLabel: '接人车辆任务点',
      },
      {
        id: 'authority', label: '道路协作方', name: '外围道路交管协作方',
        concern: '兼顾出口汇入和外围道路其他车流。',
        duty: '独立评估协同请求、安排外围交通；不受平台派单指挥。',
        cooperation: '接收平台与队伍依据，反馈补充要求或执行安排。',
        boundary: '案例支持交管与场内运营的分工；本关未核具体责任路段、现行队伍和授权，不指定某支真实交警队。',
        tension: '车库希望尽快出车，道路方还需兼顾其他交通任务；受理不等于执行或道路恢复。',
        sources: [ROAD, PARKING_LESSON], focus: 'road', focusLabel: '外围道路协同任务点',
      },
      ...BACKGROUND_STAKEHOLDERS,
    ],
  },
  'boundary-02': {
    code: 'S02',
    relationship: '队伍核查并组织旅客服务，当事人可自愿配合；需要有权处置时由有权部门判断。',
    limit: 'AI是待核线索工具；现场性质、行政归口和现行授权不由模型位置判定。',
    stakeholders: [
      {
        id: 'platform', label: '交控万物', name: '交控万物运营协调员（玩家）',
        concern: '核清事实、维持通行，及时记录和跟进。',
        duty: '安排核查与服务，提交依据；不能罚款、扣押或强制移物。',
        cooperation: '协调巡查与服务队，回应旅客，向有权部门请求协助。',
        boundary: '平台组织服务不产生行政处罚权；AI提示不构成违法认定。万物云提供能力，不与交控万物合并为一个法人。',
        tension: '事实核查、劝导与持续旅客服务都需人员；劝导无效后还依赖外部判断与资源。',
        sources: [IDENTITY, SERVICE, BOUNDARY, BOUNDARY_LESSON], focus: 'hub', focusLabel: '通道服务任务全局',
      },
      {
        id: 'teams', label: '巡查服务队', name: '巡查队与服务队（两类教学执行资源）',
        concern: '事实核查准确，通行服务持续，任务不冲突。',
        duty: '巡查队核查、劝导、复核；服务队引导，均不强制处置。',
        cooperation: '向协调员回传，与当事人沟通、为旅客提供服务。',
        boundary: '两类队伍合并为一个选择项，不合并其可用资源；服务队更新等待人数不能替代巡查队更新事件事实。',
        tension: '巡查队核查与劝导共用人员；服务改善可能发生在占用问题仍未解决时。',
        sources: [FIELD, BOUNDARY, BOUNDARY_LESSON], focus: 'incident', focusLabel: '通道核查任务点',
      },
      {
        id: 'passengers', label: '旅客', name: '出站接驳旅客',
        concern: '安全通过通道，接驳信息清楚，少等待。',
        duty: '表达通行需求、反馈现场情况；不承担违法认定。',
        cooperation: '向服务队求助、配合引导，由协调员安排服务。',
        boundary: '旅客需求与等待为教学设定，关注不是访谈引述；不能因等待减少就认定占用已被清除。',
        tension: '尽快通行与核清事件同时重要；绕行服务可缓解等待，但不替代事件处理。',
        sources: [BOUNDARY_LESSON], focus: 'approach', focusLabel: '旅客接驳服务任务点',
      },
      {
        id: 'party', label: '现场当事人', name: '现场当事人',
        concern: '希望自身物品与活动少受影响，情况被准确理解。',
        duty: '说明情况，可自愿配合劝导；疑似线索不等于违法。',
        cooperation: '与巡查队沟通；需要有权判断时接受相应主体处理。',
        boundary: '不预设其身份为摊贩或违法者，不假定收入损失，也不推定真实动机；本轮不模拟收益或真实偏好，不提前透露误报、配合或不配合分支。',
        tension: '若涉及经营，占用便利、可能的经营利益与旅客通行之间存在取舍；平台不能以劝导失败代替违法认定。',
        sources: [BOUNDARY, BOUNDARY_LESSON], focus: 'incident', focusLabel: '现场沟通任务点',
      },
      {
        id: 'authority', label: '有权部门', name: '有权部门（具体归口待核）',
        concern: '依据足够、职责相符，安排有限处置资源。',
        duty: '按核定职责独立判断处理；平台请求不等于处罚指令。',
        cooperation: '接收平台核查与劝导记录，反馈安排，由队伍另行复核。',
        boundary: '不指定城管、公安或交警等具体机关；案例执法边界不代替现行法定权限、具体程序与空间归口核验。',
        tension: '现场希望尽快处理，但部门需自行评估依据与资源；受理、到场、反馈和复核不是同一状态。',
        sources: [BOUNDARY, BOUNDARY_LESSON], focus: 'incident', focusLabel: '请求涉及的现场任务点',
      },
      ...BACKGROUND_STAKEHOLDERS,
    ],
  },
};
