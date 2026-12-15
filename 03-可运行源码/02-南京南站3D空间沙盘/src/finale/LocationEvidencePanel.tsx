import {useState} from 'react';
import {Search} from 'lucide-react';
import {LOCATION_EVIDENCE,NON_SPATIAL_LOCATION_IDS,type LocationEvidence} from './locationEvidence';

const statusLabel:Record<LocationEvidence['status'],string>={
  'located-context':'区位关系有据',partial:'部分信息有据',unlocated:'尚未定位',
};
const labelFor=(item:LocationEvidence)=>(NON_SPATIAL_LOCATION_IDS as readonly string[]).includes(item.id)?'关系对象 · 不设位置':statusLabel[item.status];
function Source({text}:{text:string}){
  const link=text.match(/https?:\/\/\S+$/)?.[0];
  if(!link)return <>{text}</>;
  return <a href={link} target="_blank" rel="noreferrer">{text.slice(0,text.length-link.length).replace(/[：:]$/,'')||`${new URL(link).hostname} · 原始资料`}</a>;
}

function EvidenceDetail({item}:{item:LocationEvidence}){
  return <dl className="hub-evidence-detail">
    <dt>已知事实</dt><dd><ul>{item.confirmed.map(text=><li key={text}>{text}</li>)}</ul></dd>
    <dt>尚缺依据</dt><dd><ul>{item.missing.map(text=><li key={text}>{text}</li>)}</ul></dd>
    <dt>核验材料</dt><dd>{item.nextEvidence}</dd>
    <dt>来源</dt><dd><ul>{item.source.map(text=><li key={text}><Source text={text}/></li>)}</ul></dd>
  </dl>;
}

export function ObjectEvidence({id}:{id:string}){
  const item=LOCATION_EVIDENCE.find(row=>row.id===id);
  if(!item)return null;
  return <details className="hub-object-evidence" key={id}><summary>空间核验 · {labelFor(item)}</summary><EvidenceDetail item={item}/></details>;
}

export function LocationLedger(){
  const [query,setQuery]=useState('');
  const items=LOCATION_EVIDENCE.filter(row=>`${row.id} ${row.title} ${row.confirmed.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="hub-location-ledger" aria-label="空间核验台账">
    <h3>逐项空间核验 <span>{LOCATION_EVIDENCE.length} 项</span></h3>
    <p>区位关系有据不等于精确坐标已配准；形态、位置与权责边界分别核验。</p>
    <label className="hub-evidence-search"><Search size={15} aria-hidden="true"/><input aria-label="查找核验对象" placeholder="对象名称或编号" value={query} onChange={event=>setQuery(event.target.value)}/></label>
    <div className="hub-evidence-list">{items.map(item=><details key={item.id} data-evidence-id={item.id}>
      <summary><strong>{item.title}</strong><span data-status={item.status}>{labelFor(item)}</span></summary>
      <EvidenceDetail item={item}/>
    </details>)}{!items.length&&<p role="status">没有匹配的核验对象。</p>}</div>
  </section>;
}
