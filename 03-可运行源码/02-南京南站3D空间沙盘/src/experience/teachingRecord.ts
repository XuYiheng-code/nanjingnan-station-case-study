export interface TeachingRecord {
  scenario: 'S01' | 'S02'; title: string; seed: number; conditions: string;
  reasons: string[]; pending: string[]; events: {at: number; text: string}[];
}
export function teachingRecordKey(record: TeachingRecord) {
  return JSON.stringify([record.scenario, record.title, record.seed, record.conditions, record.reasons, record.pending, record.events]);
}
export function teachingRecordText(record: TeachingRecord, note: string) {
  return [
    `# 南京南站课堂复盘 · ${record.scenario}`, '', `## ${record.title}`, '',
    `教学条件：${record.conditions}`, `种子：${record.seed}`, '',
    '此记录为教学合成仿真，不是南京南站实测事件、现行授权或实际验收证明。', '',
    '## 本组判断与依据', '', note.trim() || '尚未填写。', '',
    '## 结果记录', '', ...record.reasons.map(line => `- ${line}`), '',
    '## 未完成事项', '', ...record.pending.map(line => `- ${line}`), '',
    '## 事件时间线', '', ...record.events.map(event => {
      const at = Math.max(0, Math.floor(event.at));
      return `- T+${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')} ${event.text}`;
    }), '',
  ].join('\n');
}
export function downloadTeachingRecord(record: TeachingRecord, note: string) {
  const url = URL.createObjectURL(new Blob([teachingRecordText(record, note)], {type: 'text/markdown;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url; link.download = `南京南站-${record.scenario}-课堂复盘.md`; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
