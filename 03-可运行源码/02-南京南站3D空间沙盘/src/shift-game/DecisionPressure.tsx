import type {DecisionNarrative} from './decisionNarratives';

export default function DecisionPressure({narrative:n}:{narrative:DecisionNarrative}){
 return <>
  <span className="exhibit-kicker">{n.scene} · {n.category}</span>
  <h2>{n.title}</h2><p className="pressure-situation">{n.situation}</p>
  <div className="pressure-options"><h3>两种安排的代价</h3>{n.choices.map(c=><article key={c.label}><b>{c.label}</b><p>{c.cost}</p></article>)}</div>
  <section className="pressure-coordination"><b>协同难点</b><p>{n.constraint}</p><small className="pressure-subjects">涉及：{n.subjects}</small></section>
  <small className="pressure-evidence">{n.source}</small>
 </>;
}
