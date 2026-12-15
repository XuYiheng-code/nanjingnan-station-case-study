/** Engineering fixtures are deliberately not real train numbers or platform assignments. */
export interface RailCall {
  id: string;
  arrival: number;
  departure: number;
  trackZ: number;
  direction: 1 | -1;
}
export const SAMPLE_DAY = '2026-09-08';
export const ENGINEERING_CALLS: readonly RailCall[] = [
  {id:'TEST-A',arrival:8*3600,departure:8*3600+90,trackZ:-186,direction:1},
  {id:'TEST-B',arrival:8*3600+60,departure:8*3600+150,trackZ:-195+390/14+18.857,direction:-1},
];
export const MOVEMENT_SECONDS=45;
export function railPose(call:RailCall,seconds:number) {
  const start=call.arrival-MOVEMENT_SECONDS,end=call.departure+MOVEMENT_SECONDS;
  if(seconds<start||seconds>end)return {phase:'区段外',visible:false,x:0};
  if(seconds<call.arrival){
    const t=(seconds-start)/MOVEMENT_SECONDS;
    return {phase:'进站',visible:true,x:-call.direction*450*(1-t)**2};
  }
  if(seconds<call.departure)return {phase:'停站',visible:true,x:0};
  const t=(seconds-call.departure)/MOVEMENT_SECONDS;
  return {phase:'出站',visible:true,x:call.direction*450*t*t};
}
export function clockLabel(seconds:number){
  const s=Math.max(0,Math.min(86400,Math.floor(seconds)));
  return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,'0')).join(':');
}

export interface TimetableRow {
  train: string;
  serviceDate: string;
  arrival: number | null;
  departure: number | null;
  platform: string | null;
  track: string | null;
  route: string | null;
  timetableSource: string;
  assignmentSource: string | null;
}
// Data readiness is separate from geometry readiness. Never allocate missing tracks randomly.
export function timetableProblems(rows:readonly TimetableRow[]) {
  const issues:string[]=[],seen=new Set<string>();
  for(const r of rows){
    const key=`${r.serviceDate}/${r.train}`;
    if(seen.has(key))issues.push(`${key}: duplicate call`);
    seen.add(key);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(r.serviceDate)||!r.train.trim())issues.push(`${key}: invalid identity`);
    if(!r.timetableSource.trim())issues.push(`${key}: missing timetable source`);
    if(r.arrival===null&&r.departure===null)issues.push(`${key}: missing times`);
    for(const t of [r.arrival,r.departure])if(t!==null&&(!Number.isFinite(t)||t<0||t>172800))issues.push(`${key}: invalid time`);
    if(r.arrival!==null&&r.departure!==null&&r.departure<r.arrival)issues.push(`${key}: departure before arrival; use explicit day offset`);
    if(!r.platform||!r.track||!r.route||!r.assignmentSource)issues.push(`${key}: unverified platform/track/route`);
  }
  return issues;
}
