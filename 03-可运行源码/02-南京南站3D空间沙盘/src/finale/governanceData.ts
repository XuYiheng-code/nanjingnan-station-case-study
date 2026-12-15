import { PARKING } from './transportData';
import { GOVERNANCE_ACTORS } from './governanceActors';
import type { ActorCategory, DistrictId, GovernanceActor, GovernanceState, SpaceId } from './governanceTypes';

export const CATEGORY: Record<ActorCategory, { name: string; color: string }> = {
  coordination: { name: '属地协调', color: '#b45c43' },
  operation: { name: '专业运营', color: '#277d9c' },
  enforcement: { name: '执法监管', color: '#8d5584' },
  assets: { name: '资产管养', color: '#99751a' },
  platform: { name: '平台服务', color: '#258069' },
};

export const DISTRICTS: { id: DistrictId; name: string; color: string; role: string; detail: string; source: string }[] = [
  { id: 'yuhuatai', name: '雨花台区', color: '#21919a', role: '案例中的属地体系之一', detail: '案例记载，管委会与雨花台区政府共同领导南站综管办；与江宁一侧存在不同的协调、发包与考核安排。', source: '正文 p3–4、p26–27；附录表7 p50' },
  { id: 'jiangning', name: '江宁区', color: '#c77734', role: '案例中的另一套属地体系', detail: '江宁另设综管办，分别安排任务与考核。东山街道关联江宁片区交通标志、标线及路名牌的管理。', source: '正文表1 p3、表5 p24；p26–27' },
  { id: 'qinhuai', name: '秦淮区', color: '#9c638e', role: '选址交界与周边经济区背景', detail: '案例将秦淮列入选址时的三区交界；2022年市政府答复涉及三区的经济区事务。两者均不足以证明秦淮在站内拥有第三套综管体系。', source: '正文 p2 脚注5；市政府提案答复（2022-07-27）' },
];
export const DISTRICT_SOURCE = 'https://www.nanjing.gov.cn/xxgkn/jytabljggk/2022njytabl/shizxta/202212/t20221202_3774600.html';
export const DISTRICT_MAP_SOURCES = [
  { name: '雨花台区官方规划图 · 第101页', url: 'https://ghj.nanjing.gov.cn/ghbz/ztgh/202504/P020250421308037416573.pdf#page=101' },
  { name: '秦淮区官方规划图 · 第79页', url: 'https://ghj.nanjing.gov.cn/ghbz/ztgh/202504/P020250421305566476505.pdf#page=79' },
];

export type SpaceVolume = { center: [number, number, number]; size: [number, number, number] };
export type GovernanceSpace = { id: SpaceId; name: string; level: string; color: string; volumes: SpaceVolume[]; note: string };
const v = (x: number, y: number, z: number, w: number, h: number, d: number): SpaceVolume => ({ center: [x, y, z], size: [w, h, d] });

// These volumes identify existing model objects, not legal jurisdictions or measured responsibility boundaries.
export const GOVERNANCE_SPACES: GovernanceSpace[] = [
  { id: 'rail-core', name: '铁路核心区', level: '候车 / 站台 / 到达', color: '#277d9c', volumes: [v(0, 26, 0, 156, 16, 417), v(0, 13.5, 0, 650, 3, 412)], note: '关联站方运营、设施维护与华铁保洁。核心区文字界限尚未逐墙配准。' },
  { id: 'dropoff', name: '南北落客平台', level: '高架接入', color: '#975b85', volumes: [v(0, 23, 233, 280, 2, 24), v(0, 13, -233, 280, 2, 24)], note: '铁路派出所表列平台秩序；出租车相关线索存在移交运输管理部门的环节。' },
  { id: 'arrival', name: '到达与连接处', level: '1F / 站厅衔接', color: '#329384', volumes: [v(0, 2, 0, 150, 4, 405)], note: '核心区、站外与地铁电梯门内分别涉及不同职责；门位与责任线未配准。' },
  { id: 'plazas', name: '南北广场', level: '地面公共空间', color: '#bd7934', volumes: [v(0, .9, 294, 276, 1.2, 88), v(0, .9, -294, 276, 1.2, 88)], note: '管理维护、保洁、治安与秩序巡查可以在同一空间交叠。' },
  { id: 'north-plaza', name: '北广场', level: '地面公共空间', color: '#bd7934', volumes: [v(0, .9, -294, 276, 1.2, 88)], note: '站前派出所的原表职责列北广场，不向南广场扩展。局部事项仍需核定。' },
  { id: 'station-exterior', name: '站外与平台下走廊', level: '局部位置待核', color: '#975b85', volumes: [], note: '不是整个到达层。站外及平台下走廊的具体责任段未定位，只显示事项关联。' },
  { id: 'metro-thresholds', name: '地铁连接电梯与门内', level: '局部门位待核', color: '#975b85', volumes: [], note: '表7所列地铁公安事项涉及连接电梯处及B1站厅电梯门内，不能扩大成全部到达层或两组地铁站体。' },
  { id: 'metro', name: '地铁站厅与站台', level: '地下 / 两组站体', color: '#94764b', volumes: [v(0, -8, 0, 50, 10, 405), v(0, -8, -292, 308, 10, 45)], note: '地铁纳入1/3与6/S1/S3五线两组；6/S1贯通。运营、设施维护与地铁公安职责分别呈现，体块不是精确警区。' },
  { id: 'parking', name: '八个停车场', level: '地面与地下', color: '#b26943', volumes: PARKING.map(p => v(p.bounds!.x, p.bounds!.displayY + 1, p.bounds!.z, p.bounds!.width, 2, p.bounds!.depth)), note: '表7明确P1–P4的设施养护；不能由正文笼统表述推定八场权属或合同相同。' },
  { id: 'roads', name: '外围公共道路', level: '地面路网', color: '#735d8e', volumes: [v(-348, .6, 0, 20, .6, 700), v(348, .6, 0, 20, .6, 700), v(0, .6, 358, 715, .6, 18), v(0, .6, -358, 715, .6, 18)], note: '开放道路与落客平台不混为同一职责对象。所绘路网不是交警责任路段的完整界线。' },
  { id: 'commerce', name: '商业与公共设施', level: '分散配置', color: '#857527', volumes: [], note: '商铺、广告位、配电及共享设施的权利人和责任条件不同，尚无逐铺坐标。' },
  { id: 'bus', name: '公交场站', level: '江南路接入线索', color: '#658451', volumes: [], note: '2025年交通部门公告确认216路南京南站端经江南路进出。道路级关系不等于场站边界；场站管养与线路运营分别核对。' },
  { id: 'coach', name: '汽车客运南站', level: '玉兰路98号 · 北广场步行关联', color: '#648080', volumes: [], note: '运营方公布玉兰路98号，2026年警方报道确认北广场步行联系。地址不作为门位坐标，场站外包与车辆出入口仍缺图。' },
  { id: 'construction', name: '施工红线与围挡', level: '时段与边界待核', color: '#887663', volumes: [], note: '工程施工红线不等于行政区界。地铁围挡外2米的责任须有实际围挡依据。' },
  { id: 'district-context', name: '属地与综合协调', level: '事项关系', color: '#647b7c', volumes: [], note: '不将政府或综管办节点当作真实办公位置，也不由组织关系推定整站辖区。' },
  { id: 'contract-assets', name: '资产与服务关联', level: '范围与合同待核', color: '#258069', volumes: [], note: '此类还含股东合作及资产管理关联，不证明已经承接。服务类别有案例依据；具体对象、合同期限与红线逐项待核，不覆盖全部停车场或全站。' },
  ...PARKING.map(p => ({ id: p.id, name: `${p.id}停车场`, level: p.level === 'surface' ? '地面' : '地下', color: '#b26943', volumes: [v(p.bounds!.x, p.bounds!.displayY + 1, p.bounds!.z, p.bounds!.width, 2, p.bounds!.depth)], note: '几何为既有估计模型；设施养护、经营权与产权分别核对。' })),
];

export const spaceMatches = (dutySpaces: SpaceId[], selected: SpaceId | 'all') => selected === 'all' || dutySpaces.includes(selected)
  || (selected === 'parking' && dutySpaces.some(s => /^P[1-8]$/.test(s)))
  || (selected === 'plazas' && dutySpaces.includes('north-plaza'))
  || (selected === 'metro' && dutySpaces.includes('metro-thresholds'))
  || (selected === 'arrival' && dutySpaces.some(s => s === 'station-exterior' || s === 'metro-thresholds'));
export function matchingDuties(actor: GovernanceActor, state: GovernanceState) {
  return actor.duties.filter(d => (state.evidence === 'all' || d.evidence === state.evidence)
    && (spaceMatches(d.spaces, state.space) || (state.space === 'north-plaza' && d.spaces.includes('plazas'))));
}
export function relevantActors(state: GovernanceState) {
  const query = state.query.trim().toLocaleLowerCase();
  return GOVERNANCE_ACTORS.filter(actor => {
    if (state.category !== 'all' && actor.category !== state.category) return false;
    const duties = matchingDuties(actor, state);
    return duties.length > 0 && `${actor.name} ${actor.shortName} ${actor.tableGroup || ''} ${duties.map(d => `${d.label} ${d.relation}`).join(' ')}`.toLocaleLowerCase().includes(query);
  });
}
export function visibleSpaces(state: GovernanceState) {
  const actor = GOVERNANCE_ACTORS.find(a => a.id === state.actorId);
  const filtered = state.category !== 'all' || state.evidence !== 'all' || !!state.query.trim();
  const actors = actor ? [actor] : filtered ? relevantActors(state) : null;
  const ids = actors ? new Set(actors.flatMap(a => matchingDuties(a, state).filter(d => d.spatialMode !== 'relation-only').flatMap(d => d.spaces))) : null;
  return GOVERNANCE_SPACES.filter(space => {
    if (!space.volumes.length) return false;
    const individualParking = /^P[1-8]$/.test(space.id);
    if (!spaceMatches([space.id], state.space)) return false;
    if (!ids) return !(individualParking || space.id === 'north-plaza') || state.space === space.id;
    if (ids.has('parking') && individualParking && state.space !== space.id) return false;
    return ids.has(space.id) || (individualParking && ids.has('parking')) || (space.id === 'north-plaza' && state.space === 'north-plaza' && ids.has('plazas'));
  });
}
export function associationSpaces(state: GovernanceState) {
  const actor = GOVERNANCE_ACTORS.find(a => a.id === state.actorId);
  const ids = new Set(actor ? matchingDuties(actor, state).filter(d => d.spatialMode === 'relation-only').flatMap(d => d.spaces) : []);
  return GOVERNANCE_SPACES.filter(s => ids.has(s.id) && spaceMatches([s.id], state.space));
}
