import {ListTree} from 'lucide-react';
import {MISSIONS, type ScenarioId} from './sessionConfig';
export function scenarioUrl(scenario: string) {
  const url = new URL(window.location.href);
  url.searchParams.set('view', 'experience'); url.searchParams.set('scenario', scenario);
  url.searchParams.delete('screen');
  if (window.location.protocol === 'file:') url.hash = 'experience';
  else url.hash = '';
  return url.href;
}
export default function ScenarioSelect({value, onSelect, onMenu}: {value: ScenarioId; onSelect?: (id: ScenarioId) => void; onMenu?: () => void}) {
  return <div className="experience-scenario-picker">{onMenu
    ? <button type="button" className="experience-menu-button" aria-label="情景菜单" title="情景菜单" onClick={onMenu}><ListTree size={17} aria-hidden="true"/></button>
    : <ListTree size={16} aria-hidden="true"/>}
    <select aria-label="选择教学情景" value={value} onChange={event => {if (onSelect) onSelect(event.target.value as ScenarioId); else window.location.href = scenarioUrl(event.target.value);}}>
      {MISSIONS.map(mission => <option key={mission.id} value={mission.id}>{mission.code} · {mission.title}</option>)}
    </select>
  </div>;
}
