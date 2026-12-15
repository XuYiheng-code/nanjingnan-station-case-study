export type BoundaryFixture = 'refusal' | 'cooperative' | 'false_alarm';
export type AuthorityFixture = 'busy' | 'available';
export type BoundaryFocus = 'hub' | 'incident' | 'approach';
export type BoundaryAction = 'confirm' | 'persuade' | 'guide' | 'request' | 'follow_up' | 'recheck' | 'recall';
export type BoundaryTask = 'confirm' | 'persuade' | 'guide' | 'recheck';
export type BoundaryTeamStatus = 'idle' | 'travelling' | 'working' | 'guiding' | 'returning';
export type BoundaryRequestStatus = 'none' | 'submitted' | 'accepted' | 'scheduled' | 'on_site' | 'receipt';
export type BoundaryKnowledge = 'suspected' | 'occupied' | 'false_alarm' | 'voluntary_clear' | 'awaiting_authority' | 'reported_clear' | 'verified_clear';
export interface BoundaryTeam {
  id: '巡查队' | '服务队'; task: BoundaryTask | null; status: BoundaryTeamStatus;
  startedAt: number; arrivesAt: number; finishesAt: number; progress: number;
}
export interface BoundaryEvent { id: number; at: number; text: string; kind: 'clue' | 'dispatch' | 'report' | 'request' | 'service'; refs: string[] }
export interface BoundaryCommand { id: BoundaryAction; at: number }
export interface BoundaryReport { at: number; receivedAt: number; text: string; waiting: number; source: string }
export interface BoundaryRequest {
  id: string | null; status: BoundaryRequestStatus; submittedAt: number | null;
  updatedAt: number | null; followUps: number; message: string;
}
export interface BoundarySample { at: number; waiting: number; roleWaiting: number; observedAt: number; blocked: boolean; guided: boolean; request: BoundaryRequestStatus }
export interface BoundaryResult {
  title: string; summary: string; reasons: string[]; pending: string[];
  completed: number; waitMinutes: number; teamMinutes: number;
  history: BoundarySample[]; events: BoundaryEvent[]; commands: BoundaryCommand[];
  questions: string[];
}
export interface BoundaryView {
  time: number; duration: number; ended: boolean; seed: number;
  fixture: BoundaryFixture; authorityFixture: AuthorityFixture;
  knowledge: BoundaryKnowledge; report: BoundaryReport; stale: boolean;
  teams: BoundaryTeam[]; request: BoundaryRequest; events: BoundaryEvent[];
  actions: { id: BoundaryAction; label: string; detail: string; enabled: boolean; reason: string }[];
  primary: BoundaryAction[]; briefing: string; authority: string; busyUntil: number;
  result: BoundaryResult | null;
}
export interface BoundaryController {
  view: BoundaryView; paused: boolean; speed: number; ready: boolean; message: string;
  checkpoints: { at: number; action: BoundaryAction }[];
  act: (id: BoundaryAction) => void; setReady: () => void; togglePause: () => void;
  setSpeed: (speed: number) => void;
  restart: (fixture?: BoundaryFixture, authority?: AuthorityFixture) => void;
  replay: () => void; retry: (index: number) => void;
}
export interface BoundarySceneProps {
  view: BoundaryView; focus: BoundaryFocus; paused: boolean; reducedMotion: boolean;
  onSelect: (focus: BoundaryFocus) => void; onReady: () => void;
}
export const BOUNDARY_REQUEST_LABELS: Record<BoundaryRequestStatus, string> = {
  none: '尚未请求', submitted: '已提交', accepted: '已受理 · 待安排', scheduled: '已安排 · 尚未到场',
  on_site: '有权主体已到场', receipt: '已收到处理反馈',
};
export const BOUNDARY_KNOWLEDGE_LABELS: Record<BoundaryKnowledge, string> = {
  suspected: '机器线索 · 待人工核查', occupied: '现场确认占用', false_alarm: '误报已纠正',
  voluntary_clear: '自愿移开 · 待复核', awaiting_authority: '劝导未奏效', reported_clear: '反馈已处理 · 待复核', verified_clear: '现场已复核',
};
