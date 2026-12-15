import {useId, useState} from 'react';
import {LocateFixed, X} from 'lucide-react';
import type {ScenarioId} from './sessionConfig';
import {
  SCENARIO_STAKEHOLDERS, STAKEHOLDER_ANALYSIS_NOTE, STAKEHOLDER_LOCATION_NOTE, STAKEHOLDER_ROLE_NOTE,
  type ScenarioStakeholder, type StakeholderFocus, type StakeholderId,
} from './scenarioStakeholders';
import './stakeholder-panel.css';

export interface StakeholderPanelProps {
  scenario: ScenarioId;
  activeIds?: string[];
  statuses?: Record<string, string>;
  compact?: boolean;
  onLocate?: (focus: StakeholderFocus) => void;
}

function StakeholderSelection({scenario, activeIds, statuses, compact = false, onLocate}: StakeholderPanelProps) {
  const definition = SCENARIO_STAKEHOLDERS[scenario];
  const prefix = useId();
  const [selectedId, setSelectedId] = useState<StakeholderId | null>(compact ? null : 'platform');
  const selected = definition.stakeholders.find(actor => actor.id === selectedId);
  const mainActors = definition.stakeholders.filter(actor => !actor.background);
  const backgroundActors = definition.stakeholders.filter(actor => actor.background);

  function statusOf(actor: ScenarioStakeholder) {
    if (actor.background) return '背景 · 未进入模拟';
    return statuses?.[actor.id] || (compact ? '状态未提供' : undefined);
  }

  function actorButton(actor: ScenarioStakeholder) {
    const expanded = actor.id === selectedId;
    const active = !actor.background && activeIds?.includes(actor.id) === true;
    const status = statusOf(actor);
    return <button key={actor.id} type="button" className="stakeholder-panel-choice"
      data-stakeholder-id={actor.id} data-active={active}
      aria-pressed={expanded} aria-expanded={expanded} aria-controls={`${prefix}-detail`}
      onClick={() => setSelectedId(current => compact && current === actor.id ? null : actor.id)}>
      <span className="stakeholder-panel-choice-name">{actor.label}</span>
      {(status || active) && <span className="stakeholder-panel-choice-status">
        {active && <span className="stakeholder-panel-active-label">当前{status ? ' · ' : ''}</span>}{status}
      </span>}
    </button>;
  }

  return <section className="stakeholder-panel" data-compact={compact} data-scenario={scenario}
    aria-labelledby={`${prefix}-heading`}>
    <div className="stakeholder-panel-heading">
      <h3 id={`${prefix}-heading`}>参与主体</h3>
      <span>关注为教学分析</span>
    </div>
    {!compact && <p className="stakeholder-panel-role">{STAKEHOLDER_ROLE_NOTE}</p>}
    <div className="stakeholder-panel-choices" role="group" aria-label={`${definition.code}主体选择`}>
      {mainActors.map(actorButton)}
    </div>
    <p className="stakeholder-panel-relationship">{definition.relationship}</p>
    <details className="stakeholder-panel-background">
      <summary>发包与产权背景</summary>
      <div className="stakeholder-panel-background-choices" role="group" aria-label="未进入模拟的背景主体">
        {backgroundActors.map(actorButton)}
      </div>
    </details>

    <div id={`${prefix}-detail`} className="stakeholder-panel-detail" hidden={!selected}>
      {selected && <>
        <div className="stakeholder-panel-detail-heading">
          <h4>{selected.name}</h4>
          {compact && <button type="button" className="stakeholder-panel-icon" aria-label="关闭主体详情"
            onClick={() => setSelectedId(null)}>
            <X size={18} aria-hidden="true"/><span className="stakeholder-panel-tooltip">关闭主体详情</span>
          </button>}
        </div>
        <dl className="stakeholder-panel-facts">
          <div><dt>关注</dt><dd>{selected.concern}</dd></div>
          <div><dt>分工</dt><dd>{selected.duty}</dd></div>
          <div><dt>协作</dt><dd>{selected.cooperation}</dd></div>
        </dl>
        <details key={selected.id} className="stakeholder-panel-evidence">
          <summary>边界、牵制与来源</summary>
          <p>{selected.boundary}</p>
          <p><strong>相互牵制：</strong>{selected.tension}</p>
          <p className="stakeholder-panel-source-note">{STAKEHOLDER_ANALYSIS_NOTE}</p>
          {compact && <p className="stakeholder-panel-source-note">{STAKEHOLDER_ROLE_NOTE}</p>}
          <ul className="stakeholder-panel-sources">
            {selected.sources.map(source => <li key={`${source.kind}-${source.label}`}>
              <span>{source.kind === 'case_fact' ? '案例依据' : '教学分析'} · {source.label}</span>
              <span>{source.location}</span>
            </li>)}
          </ul>
          <p className="stakeholder-panel-source-note">{definition.limit}</p>
        </details>
        {onLocate && selected.focus && <div className="stakeholder-panel-location">
          <button type="button" className="stakeholder-panel-locate"
            onClick={() => {if (selected.focus) onLocate(selected.focus);}}>
            <LocateFixed size={17} aria-hidden="true"/><span>{selected.focusLabel}</span>
          </button>
          <p>{STAKEHOLDER_LOCATION_NOTE}</p>
        </div>}
      </>}
    </div>
  </section>;
}

export default function StakeholderPanel(props: StakeholderPanelProps) {
  return <StakeholderSelection key={`${props.scenario}-${props.compact === true}`} {...props}/>;
}
