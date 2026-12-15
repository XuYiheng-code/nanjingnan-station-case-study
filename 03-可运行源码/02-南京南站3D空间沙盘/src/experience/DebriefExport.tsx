import {useContext, useEffect, useId, useState} from 'react';
import {Download} from 'lucide-react';
import {SessionRecordsContext} from './SessionRecords';
import {downloadTeachingRecord, teachingRecordKey, type TeachingRecord} from './teachingRecord';
export type {TeachingRecord} from './teachingRecord';
export default function DebriefExport({record}: {record: TeachingRecord}) {
  const session = useContext(SessionRecordsContext), fingerprint = teachingRecordKey(record);
  const key = session?.roundId ?? fingerprint;
  const [localNote, setLocalNote] = useState(''), field = useId();
  const note = session?.notes[key] ?? localNote;
  const register = session?.record;
  useEffect(() => {register?.(key, record);}, [key, fingerprint, register]);
  return <section className="experience-export">
    <label htmlFor={field}>本组判断与依据</label>
    <textarea id={field} value={note} onChange={event => session ? session.setNote(key, event.target.value) : setLocalNote(event.target.value)} rows={3} maxLength={8000}/>
    <button type="button" className="experience-command experience-command-secondary" onClick={() => downloadTeachingRecord(record, note)}><Download size={16} aria-hidden="true"/>导出课堂复盘</button>
  </section>;
}
