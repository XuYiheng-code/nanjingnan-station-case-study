import {ArrowRight, ListTree, Settings2} from 'lucide-react';
import {getMission, type ExperienceSessionProps, type ScenarioId} from './sessionConfig';
export default function SessionFinish({scenario, onPrepare, onMenu}: ExperienceSessionProps & {scenario: ScenarioId}) {
  if (!onPrepare && !onMenu) return null;
  const next = scenario === 'parking-01' ? 'boundary-02' : 'parking-01';
  const mission = getMission(next);
  return <nav className="experience-session-finish" aria-label="本轮之后">
    {onPrepare && <button type="button" className="experience-command" onClick={() => onPrepare(next)}><ArrowRight size={16} aria-hidden="true"/>准备 {mission.code} · {mission.title}</button>}
    {onPrepare && <button type="button" className="experience-command experience-command-secondary" onClick={() => onPrepare(scenario)}><Settings2 size={16} aria-hidden="true"/>重新配置本关</button>}
    {onMenu && <button type="button" className="experience-command experience-command-secondary" onClick={onMenu}><ListTree size={16} aria-hidden="true"/>情景菜单</button>}
  </nav>;
}
