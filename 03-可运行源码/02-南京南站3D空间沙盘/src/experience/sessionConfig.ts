import type {AuthorityFixture, BoundaryFixture} from './boundaryTypes';
import type {FixtureId, RunMode} from './types';

export type ScenarioId = 'parking-01' | 'boundary-02';
export type PreparationStep = 'selection' | 'briefing';
export interface SessionConfig {
  scenario: ScenarioId;
  parkingFixture: FixtureId;
  boundaryFixture: BoundaryFixture;
  authorityFixture: AuthorityFixture;
  mode: RunMode;
  speed: number;
  seed: number;
  reducedMotion: boolean;
}
export interface ExperienceSessionProps {
  config?: SessionConfig;
  onConfigChange?: (patch: Partial<SessionConfig>) => void;
  onNewRound?: () => void;
  onPrepare?: (scenario: ScenarioId) => void;
  onMenu?: () => void;
}
export interface Mission {
  id: ScenarioId; code: 'S01' | 'S02'; title: string; location: string;
  premise: string; duration: number; resources: string;
  objectives: string[]; actors: {name: string; responsibility: string; boundary: string}[];
  evidence: {id: string; title: string; location: string; text: string}[];
  limit: string;
}
export const MISSIONS: Mission[] = [
  {
    id: 'parking-01', code: 'S01', title: '车库拥堵疏导与道路协同', location: 'P2车库与出口道路 · 教学载体',
    premise: '车库接人区与出口同时排队，外部原因尚未核实。你负责安排现场核查和接人引导，联系道路协作方，并观察拥堵是否缓解或转移。',
    duration: 720, resources: '两支现场队伍 · 一个外部道路协作渠道',
    objectives: ['核实接人区与出口道路的信息。', '在有限人员下维持接人服务，观察压力是否转移。', '区分平台派单、外部执行与现场复核。'],
    actors: [
      {name: '交控万物运营协调员', responsibility: '归集报告、安排场内服务、联系道路方。', boundary: '不能凭内部派单改变外部道路容量或授权。'},
      {name: '现场队伍', responsibility: '到场核查、旅客引导、回传现场观察。', boundary: '有行程与返回时间，不能同时承担两项任务。'},
      {name: '道路协作方', responsibility: '受理材料并按自身资源判断执行安排。', boundary: '外部执行由其决定，受理不是执行承诺。'},
      {name: '旅客与接人司机', responsibility: '根据服务信息完成接人和离场。', boundary: '个体等待与不同位置的压力不能被一个总分替代。'},
    ],
    evidence: [
      {id: 'E01', title: '服务整合', location: '案例印刷p10附近 · 20260131A', text: '已承接服务可以统一编排，内部派单不新增外部审批或指挥权限。'},
      {id: 'E03', title: '信息与到场核查', location: '案例印刷p12–22', text: '平台信息归集与现场核验分别记录，不能从事后结果倒推角色当时已掌握的信息。'},
      {id: 'E04', title: '停车场里的博弈', location: '案例印刷p23–24 · 20251022C', text: '部分场内运营与外围道路指挥分属不同主体，沟通、反馈和执行不是同一件事。'},
      {id: 'E09', title: '完成与验收', location: '案例印刷p27', text: '反馈收到、现场复核和各方验收是不同状态。'},
    ],
    limit: '人数、需求、容量与时长为教学参数。P2是模型载体；真实门位、路线、合同红线及行政区界尚未实测核定。',
  },
  {
    id: 'boundary-02', code: 'S02', title: '出站通道占用核查与处置', location: '南侧出站外通道 · 教学载体',
    premise: '巡查系统报告一处疑似通道占用，出站旅客仍在等待接驳。你负责调派人员核查、组织旅客引导；确认占用后开展劝导，必要时请求有权主体处理。',
    duration: 480, resources: '一支巡查队 · 一支服务队 · 一个有权主体请求渠道',
    objectives: ['在人工核查前保留疑似与未知。', '在劝导与旅客服务之间分配人员。', '区分外部受理、现场处理反馈和独立复核。'],
    actors: [
      {name: '交控万物运营协调员', responsibility: '组织服务、编排核查、提交依据并跟进原请求。', boundary: '平台协调不新增罚款、没收或强制处置权。'},
      {name: '巡查队', responsibility: '核查、劝导、现场复核与回传。', boundary: '无效劝导不能自行转为处罚。'},
      {name: '服务队', responsibility: '维持通行、安排旅客绕行与更新等待报告。', boundary: '服务人数更新不等于事件事实得到重新核实。'},
      {name: '有权主体', responsibility: '独立判断处置，安排自身资源并提供反馈。', boundary: '具体归口与现行授权须另行核验，不由此教学位置推定。'},
      {name: '机器线索与现场当事人', responsibility: '提供待核线索或现场事实，可能配合，也可能需要进一步协作。', boundary: '机器标记不是违法结论，当事人的反应不是固定正确答案。'},
    ],
    evidence: [
      {id: 'E03', title: '机器线索与人工校验', location: '案例印刷p12–22', text: '先核实线索，再依据现场报告组织后续工作。'},
      {id: 'E05', title: '云城队长的禁区', location: '案例印刷p23', text: '平台员工可以巡查、劝导、传递信息；劝导无效后不能自行开罚单或扣押物品。'},
      {id: 'E09', title: '作业完成与验收', location: '案例印刷p27', text: '处理反馈与现场复核分别记录，不自动等同于正式验收。'},
    ],
    limit: '本关为案例机制的独立教学改编，不是某次真实事件的复刻。事件门位未知，人数、道具、对白、通行速率与响应时间均为合成参数。',
  },
];
export function getMission(id: ScenarioId): Mission {
  return MISSIONS.find(mission => mission.id === id)!;
}
export function defaultSessionConfig(scenario: ScenarioId = 'parking-01'): SessionConfig {
  return {scenario, parkingFixture: 'constrained', boundaryFixture: 'refusal', authorityFixture: 'busy',
    mode: 'play', speed: 1, seed: 20261002, reducedMotion: false};
}
export function normalizeSessionConfig(input: Partial<SessionConfig>): SessionConfig {
  const base = defaultSessionConfig(input.scenario === 'boundary-02' ? 'boundary-02' : 'parking-01');
  return {...base,
    parkingFixture: input.parkingFixture === 'cooperative' ? 'cooperative' : 'constrained',
    boundaryFixture: ['refusal', 'cooperative', 'false_alarm'].includes(input.boundaryFixture ?? '') ? input.boundaryFixture! : base.boundaryFixture,
    authorityFixture: input.authorityFixture === 'available' ? 'available' : 'busy',
    mode: base.scenario === 'parking-01' && input.mode === 'presentation' ? 'presentation' : 'play',
    speed: [1, 2, 4, 6, 12].includes(input.speed ?? 0) ? input.speed! : 1,
    seed: Number.isSafeInteger(input.seed) && input.seed! >= 1 && input.seed! <= 999999999 ? input.seed! : base.seed,
    reducedMotion: input.reducedMotion === true,
  };
}
export function initialSessionConfig(params: URLSearchParams, reducedMotionPreference = false): SessionConfig {
  return normalizeSessionConfig({
    scenario: params.get('scenario') === 'boundary-02' ? 'boundary-02' : 'parking-01',
    parkingFixture: params.get('road') as FixtureId,
    boundaryFixture: params.get('incident') as BoundaryFixture,
    authorityFixture: params.get('authority') as AuthorityFixture,
    mode: params.get('run') as RunMode,
    speed: Number(params.get('speed')), seed: Number(params.get('seed')),
    reducedMotion: params.has('motion') ? params.get('motion') === 'reduced' : reducedMotionPreference,
  });
}
export function writeSessionConfig(url: URL, config: SessionConfig) {
  url.searchParams.set('scenario', config.scenario);
  url.searchParams.set('road', config.parkingFixture);
  url.searchParams.set('incident', config.boundaryFixture);
  url.searchParams.set('authority', config.authorityFixture);
  url.searchParams.set('run', config.mode);
  url.searchParams.set('speed', String(config.speed));
  url.searchParams.set('seed', String(config.seed));
  url.searchParams.set('motion', config.reducedMotion ? 'reduced' : 'normal');
}
