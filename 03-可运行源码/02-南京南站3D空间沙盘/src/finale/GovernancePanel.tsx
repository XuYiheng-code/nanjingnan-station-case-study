import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ExternalLink, Layers3, MapPin, Network, Search, Eye, Square, X } from 'lucide-react';
import { CATEGORY, DISTRICTS, DISTRICT_SOURCE, DISTRICT_MAP_SOURCES, GOVERNANCE_SPACES, matchingDuties, relevantActors } from './governanceData';
import { GOVERNANCE_ACTORS } from './governanceActors';
import { selectDistrict, type ActorCategory, type GovernanceDuty, type GovernanceState, type SpaceId } from './governanceTypes';
import './governance.css';
import {ObjectEvidence} from './LocationEvidencePanel';

type Props = { value: GovernanceState; onChange: (patch: Partial<GovernanceState>) => void };
const sourceGroups = [
  { id: 'case_text', name: '正文记载', note: '保留案例时点与所述条件' },
  { id: 'legacy_table', name: '附录历史职责表', note: '原称、原表职责；现行状态未核' },
] as const;
const needsCutaway = (space: string) => ['metro', 'arrival', 'metro-thresholds', 'station-exterior', 'parking', 'P2', 'P4', 'P5', 'P6', 'P7'].includes(space);

export default function GovernancePanel({ value, onChange }: Props) {
  const [expanded, setExpanded] = useState(true);
  const actor = GOVERNANCE_ACTORS.find(a => a.id === value.actorId);
  const district = DISTRICTS.find(d => d.id === value.district);
  const space = GOVERNANCE_SPACES.find(s => s.id === value.space);
  const matches = useMemo(() => relevantActors(value), [value]);
  const duties = actor ? matchingDuties(actor, value) : [];
  const otherDuties = actor?.duties.filter(d => !duties.includes(d)) || [];
  useEffect(() => { setExpanded(true); }, [value.lens]);

  function dutyRow(duty: GovernanceDuty, secondary = false) {
    return <div className="gov-duty" key={duty.id} data-duty-id={duty.id} data-secondary={secondary}>
      <strong>{duty.relation}</strong><p>{duty.label}</p>
      <div className="gov-duty-objects" aria-label="关联对象">{duty.spaces.map(id => <button key={id} type="button" aria-label={`筛选${GOVERNANCE_SPACES.find(s => s.id === id)?.name}职责`} onClick={() => onChange({ space: id, cutaway: needsCutaway(id), query: '', evidence: secondary ? duty.evidence : value.evidence })}>
        <MapPin size={12} aria-hidden="true" />{GOVERNANCE_SPACES.find(s => s.id === id)?.name}
      </button>)}</div>
      <small>{duty.boundary}</small><span className="gov-source">{duty.source}</span>
    </div>;
  }

  return <aside className="hub-governance" aria-label="行政区划与多元主体" data-expanded={expanded}>
    <header className="gov-heading"><div><small>{value.lens === 'districts' ? '区位与属地口径' : '案例名录 · 非现行机构清单'}</small><h2>{value.lens === 'districts' ? '三区交界 · 两套属地体系' : '主体与权责分工'}</h2></div>
      <button className="hub-icon gov-collapse" type="button" title={expanded ? '收起治理面板' : '展开治理面板'} aria-label={expanded ? '收起治理面板' : '展开治理面板'} aria-expanded={expanded} aria-controls="gov-body" onClick={() => setExpanded(!expanded)}><ChevronDown size={19} /></button>
    </header>
    {expanded && <div id="gov-body" className="gov-scroll">
      {value.lens === 'districts' && <>
        <div className="gov-district-mode" role="group" aria-label="区划显示方式">
          <button type="button" aria-pressed={value.districtMode === 'single'} onClick={() => onChange({ districtMode: 'single', districts: [value.districts[0] || 'yuhuatai'], district: value.districts[0] || 'yuhuatai' })}><Square size={14} />单区</button>
          <button type="button" aria-pressed={value.districtMode === 'multiple'} onClick={() => onChange({ districtMode: 'multiple' })}><Layers3 size={14} />多区对照</button>
          <button type="button" className="hub-icon" aria-label="显示全部区位色块" title="显示全部区位色块" onClick={() => onChange({ districtMode: 'multiple', districts: DISTRICTS.map(d => d.id), district: 'all' })}><Eye size={16} /></button>
        </div>
        <div className="gov-districts" role="group" aria-label="选择行政区">
          {DISTRICTS.map(d => <label key={d.id} style={{ borderBottomColor: d.color }}><input type={value.districtMode === 'single' ? 'radio' : 'checkbox'} name="gov-district" aria-label={`${d.name}色块`} checked={value.districts.includes(d.id)} onChange={() => onChange(selectDistrict(value,d.id))} /><i style={{ background: d.color }} />{d.name}</label>)}
        </div>
        <div className="gov-display gov-district-display"><label htmlFor="gov-district-opacity">色块浓度<input id="gov-district-opacity" type="range" min="0.1" max="0.6" step="0.05" value={value.opacity} onChange={e => onChange({ opacity: Number(e.target.value) })} /></label></div>
        <section className="gov-section"><h3>{district ? district.name : '三区交界，不等于三套站内管理权'}</h3>
          {district && <span className="gov-district-role">{district.role}</span>}
          <p>{district ? district.detail : '选址背景涉及雨花台、江宁、秦淮；案例中的日常属地协调矛盾，主要来自雨花台与江宁的两套体系。铁路、地铁等专业权责又与属地交叠。'}</p>
          <small className="gov-source">{district?.source || '正文 p2 脚注5、表1 p3、p26–27'}</small>
        </section>
        <h3 className="gov-subheading">案例中的两套属地体系</h3>
        <div className="gov-parallel" aria-label="案例中的两套属地体系">
          <div><i style={{ background: DISTRICTS[0].color }} /><strong>雨花台侧</strong><span>南站地区管委会<br />与雨花台区政府</span><button type="button" onClick={() => onChange({ lens: 'actors', actorId: 'coord_yuhuatai_office', space: 'all', query: '', category: 'all', evidence: 'all' })}>南站综管办<Network size={12} /></button><small>领导、协调与考核</small></div>
          <div><i style={{ background: DISTRICTS[1].color }} /><strong>江宁侧</strong><span>江宁区政府体系<br />案例中的另一套安排</span><button type="button" onClick={() => onChange({ lens: 'actors', actorId: 'coord_jiangning_office', space: 'all', query: '', category: 'all', evidence: 'all' })}>江宁综管办<Network size={12} /></button><small>任务部署与服务考核</small></div>
        </div>
        <small className="gov-source">正文 p3–4、p26–27；附录表7 p50。秦淮的区位背景不补绘为第三套站内综管体系。</small>
        <p className="gov-boundary">色块为广域区位的示意覆盖，不是描摹得到的行政界。站房核心区保留未判区状态；不能依据色块判断停车场、站台等设施属地。秦淮仅呈现外围区位。</p>
        <details className="gov-sources"><summary>区位资料与口径</summary>
          <a className="gov-link" href={DISTRICT_SOURCE} target="_blank" rel="noreferrer">市政府答复（2022）：枢纽经济区<ExternalLink size={13} /></a>
          {DISTRICT_MAP_SOURCES.map(source => <a className="gov-link" key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.name}<ExternalLink size={13} /></a>)}
          <p>经济区、规划范围与行政区界是不同口径；规划图仅用于广域方位核对。</p>
        </details>
        <button type="button" className="gov-next" onClick={() => onChange({ lens: 'actors' })}><Network size={15} />查看空间中的交叠职责</button>
      </>}
      {value.lens === 'actors' && <>
        <div className="gov-filters">
          <label>职责对象<select aria-label="职责对象" value={value.space} onChange={e => onChange({ space: e.target.value as SpaceId | 'all', actorId: null, cutaway: needsCutaway(e.target.value) })}>
            <option value="all">全部空间与事项</option>{GOVERNANCE_SPACES.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
          <label>主体分组<select aria-label="主体分组" value={value.category} onChange={e => onChange({ category: e.target.value as ActorCategory | 'all', actorId: null })}>
            <option value="all">全部分组</option>{Object.entries(CATEGORY).map(([id, c]) => <option key={id} value={id}>{c.name}</option>)}
          </select></label>
          <label className="gov-source-filter">资料来源<select aria-label="资料来源" value={value.evidence} onChange={e => onChange({ evidence: e.target.value as GovernanceState['evidence'], actorId: null })}>
            <option value="all">正文与附录（保留各自口径）</option>{sourceGroups.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
        </div>
        {space && <div className="gov-space-note"><strong>{space.name}</strong><p>{space.note}</p>{!space.volumes.length && <small>责任范围未配准，不绘制责任面。</small>}<ObjectEvidence id={space.id}/></div>}
        <label className="gov-search"><Search size={15} /><input aria-label="查找主体或职责" placeholder="主体或职责" value={value.query} onChange={e => onChange({ query: e.target.value, actorId: null })} />{value.query && <button type="button" aria-label="清空主体检索" title="清空检索" onClick={() => onChange({ query: '' })}><X size={14} /></button>}</label>
        <div className="gov-list-heading"><strong>案例主体记录</strong><span>{matches.length} / {GOVERNANCE_ACTORS.length}</span></div>
        <div className="gov-actors" role="group" aria-label="案例主体名录">
          {Object.entries(CATEGORY).map(([id, group]) => {
            const members = matches.filter(a => a.category === id);
            return members.length > 0 && <section className="gov-actor-group" key={id} aria-label={group.name}>
              <h3><i style={{ background: group.color }} />{group.name}<span>{members.length}</span></h3>
              {members.map(a => <button key={a.id} data-actor-id={a.id} type="button" aria-pressed={actor?.id === a.id} title={a.name} onClick={() => onChange({ actorId: actor?.id === a.id ? null : a.id })}>
                <span>{a.shortName}<small>{[...new Set(matchingDuties(a, value).map(d => d.relation))].join(' · ')}</small></span>
              </button>)}
            </section>;
          })}
          {!matches.length && <p className="gov-empty">{!value.query && value.category === 'all' ? '当前资料筛选下无可逐项确认的主体记录，不能推定无人负责。' : '没有符合条件的主体。'}</p>}
        </div>
        <small className="gov-catalog-note">分组按案例中的主要角色编排；含机构、企业、品牌与站点单元，不代表法定隶属层级。</small>
        {actor && <section className="gov-actor-detail" aria-live="polite"><h3>{actor.name}</h3>
          {actor.tableGroup && <p className="gov-source">原表归组：{actor.tableGroup}（不等同于现行直属关系）</p>}
          <p>{actor.note}</p>
          <div className="gov-duty-heading">{space ? `${space.name}的关联职责` : '已记录职责'}<span>{duties.length} 项</span></div>
          {sourceGroups.map(source => {
            const rows = duties.filter(d => d.evidence === source.id);
            return rows.length > 0 && <section className="gov-duty-source" key={source.id} aria-label={source.name}>
              <h4>{source.name}</h4><small className="gov-source">{source.note}</small>{rows.map(d => dutyRow(d))}
            </section>;
          })}
          {otherDuties.length > 0 && <details className="gov-other-duties" key={`${actor.id}-${value.space}-${value.evidence}`}><summary>其他对象或来源的职责（{otherDuties.length}）</summary>{otherDuties.map(d => dutyRow(d, true))}</details>}
        </section>}
        <p className="gov-boundary">色面对应模型中的职责对象，不是独占辖区。名录保留案例原称；附录含旧机构名称，不能作为2026年现行执法依据。</p>
      </>}
      {value.lens !== 'districts' && <div className="gov-display">
        <label><Layers3 size={15} />内部空间<input type="checkbox" checked={value.cutaway} onChange={e => onChange({ cutaway: e.target.checked })} /></label>
        <label htmlFor="gov-opacity">色面浓度<input id="gov-opacity" type="range" min="0.1" max="0.6" step="0.05" value={value.opacity} onChange={e => onChange({ opacity: Number(e.target.value) })} /></label>
      </div>}
    </div>}
    <footer className="gov-footnote">案例页码为印刷页 · 现行边界与权限仍待核</footer>
  </aside>;
}
