export type QueueId = 'outside' | 'pickup' | 'exit' | 'road';
export type FocusId = 'hub' | 'arrival' | 'entry' | 'pickup' | 'exit' | 'road';
export type TeamId = 'team_1' | 'team_2';
export type ActionId = 'inspect' | 'guide' | 'entry_slow' | 'entry_fast' | 'request' | 'brief_request' | 'follow_up' | 'verify' | 'recall';
export type RunMode = 'play' | 'presentation';
export type FixtureId = 'constrained' | 'cooperative';
export type RequestStatus = 'none' | 'submitted' | 'needs_information' | 'accepted' | 'deferred' | 'scheduled' | 'executing' | 'receipt_received' | 'verified';
export type TeamStatus = 'idle' | 'travelling' | 'observing' | 'guiding' | 'verifying' | 'returning';

export type Vehicle = {
  id: number;
  kind: 'pickup' | 'background';
  node: QueueId;
  enteredAt: number;
  passengerCount: number;
  transit: null | {from: QueueId; to: QueueId; startedAt: number; arrivesAt: number};
};
export type QueueObservation = {
  count: number | null;
  observedAt: number | null;
  receivedAt: number | null;
  source: string;
  stale: boolean;
};
export type ProjectedVehicle = Vehicle & {queueIndex: number; observedAt: number};
export type WalkingPassenger = {id: number; startedAt: number; arrivesAt: number};
export type TeamView = {
  id: TeamId;
  name: string;
  specialty: string;
  status: TeamStatus;
  task: 'inspect' | 'guide' | 'verify' | null;
  origin: FocusId;
  target: FocusId;
  startedAt: number;
  arrivesAt: number;
  progress: number;
};
export type RequestView = {
  id: string | null;
  status: RequestStatus;
  submittedAt: number | null;
  updatedAt: number | null;
  complete: boolean;
  message: string;
  followUps: number;
  verifiedAt: number | null;
};
export type ExperienceEvent = {
  id: number;
  at: number;
  type: string;
  text: string;
  focus: FocusId;
  evidenceRefs: string[];
};
export type ActionIntent = {id: ActionId; teamId?: TeamId};
export type ActionAvailability = {
  id: ActionId;
  label: string;
  detail: string;
  enabled: boolean;
  reason: string;
  kind: 'direct' | 'request';
};
export type ActionResult = {ok: boolean; reason: string};
export type HistoryPoint = {
  at: number;
  outside: number;
  pickup: number;
  exit: number;
  road: number;
  completedTrips: number;
  passengerWaiting: number;
  guidanceActive: boolean;
  requestStatus: RequestStatus;
};
export type RunCommand = ActionIntent & {at: number};
export type RoleHistoryPoint = {
  at: number;
  queues: Record<QueueId, QueueObservation>;
  passengerWaiting: number | null;
  passengerObservedAt: number | null;
  approaching: WalkingPassenger[];
  teams: TeamView[];
  request: RequestView;
};
export type Debrief = {
  outcome: 'BR1' | 'BR2' | 'BR3' | 'BR4';
  title: string;
  summary: string;
  reasons: string[];
  pending: string[];
  completedTrips: number;
  boardedPassengers: number;
  vehicleWaitMinutes: number;
  passengerWaitMinutes: number;
  teamMinutes: number;
  coordinationSeconds: number;
  history: HistoryPoint[];
  roleHistory: RoleHistoryPoint[];
  roleEvents: ExperienceEvent[];
  events: ExperienceEvent[];
  commands: RunCommand[];
  request: RequestView;
  completeRun: boolean;
  fixture: FixtureId;
  seed: number;
};
export type RoleView = {
  time: number;
  duration: number;
  ended: boolean;
  fixture: FixtureId;
  seed: number;
  queues: Record<QueueId, QueueObservation>;
  vehicles: ProjectedVehicle[];
  passengerWaiting: number | null;
  passengerObservedAt: number | null;
  approaching: WalkingPassenger[];
  teams: TeamView[];
  request: RequestView;
  events: ExperienceEvent[];
  actions: ActionAvailability[];
  entryMode: 'normal' | 'slow' | 'fast';
  coordinatorBusyUntil: number;
  stage: 0 | 1 | 2 | 3 | 4 | 5;
  debrief: Debrief | null;
};
export type ExperienceController = {
  view: RoleView;
  paused: boolean;
  speed: number;
  mode: RunMode;
  focus: FocusId;
  presentationBeat: number;
  presentationAuto: boolean;
  lastResult: ActionResult | null;
  ready: boolean;
  setReady: () => void;
  setFocus: (focus: FocusId) => void;
  act: (intent: ActionIntent) => ActionResult;
  checkAction: (intent: ActionIntent) => ActionResult;
  togglePause: () => void;
  setSpeed: (speed: number) => void;
  restart: (mode?: RunMode, fixture?: FixtureId) => void;
  nextBeat: () => void;
  setPresentationAuto: (value: boolean) => void;
  replay: () => void;
  retryDecision: (index: number) => void;
};
export type ExperienceSceneProps = {
  view: RoleView;
  focus: FocusId;
  paused: boolean;
  reducedMotion: boolean;
  onSelect: (focus: FocusId) => void;
  onReady: () => void;
};

export const QUEUE_LABELS: Record<QueueId, string> = {
  outside: '入库等待', pickup: '接人等待', exit: '离场等待', road: '下游道路',
};
export const ACTION_FOCUS: Record<ActionId, FocusId> = {
  inspect: 'exit', guide: 'pickup', entry_slow: 'entry', entry_fast: 'entry',
  request: 'road', brief_request: 'road', follow_up: 'road', verify: 'exit', recall: 'pickup',
};
export const REQUEST_LABELS: Record<RequestStatus, string> = {
  none: '尚未请求', submitted: '已提交', needs_information: '待补充', accepted: '已受理',
  deferred: '暂无法执行', scheduled: '已排期', executing: '执行中', receipt_received: '已回执 · 待复核',
  verified: '现场已复核 · 未验收',
};
export const TEAM_LABELS: Record<TeamStatus, string> = {
  idle: '可调度', travelling: '赶赴现场', observing: '现场核查', guiding: '接人引导',
  verifying: '结果复核', returning: '返回途中',
};
export const formatTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
