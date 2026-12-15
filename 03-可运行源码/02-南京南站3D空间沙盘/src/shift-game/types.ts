export type ShiftFocus = 'pickup' | 'exit' | 'road';
export type ShiftTeamId = 'A' | 'B';
export type ShiftAction = {
  id: 'guide' | 'inspect' | 'request' | 'followup' | 'recall';
  teamId?: ShiftTeamId;
  target?: 'pickup' | 'exit';
};
export type ShiftMessage = {id: number; at: number; text: string; source: string; focus: ShiftFocus};
export type ShiftReport = {count: number; at: number; receivedAt: number; source: string; departed?: number};
export type ShiftTeam = {
  id: ShiftTeamId; task: null | 'guide' | 'inspect';
  status: 'idle' | 'travelling' | 'working' | 'returning';
  progress: number; target: 'pickup' | 'exit' | null;
  origin: 'base' | 'pickup' | 'exit'; startedAt: number; arrivesAt: number;
  /** Path fraction at recall; returning animation moves from here to base. */
  returnFromProgress: number;
};
export type ShiftRequestStatus = 'none' | 'submitted' | 'needs_information' | 'accepted' | 'deferred' | 'scheduled' | 'executing' | 'receipt_received';
export type ShiftRequest = {status: ShiftRequestStatus; message: string; submittedAt: number | null; updatedAt: number | null; followUps: number};
export type ShiftHandover = {summary: string; improved: string[]; pending: string[]; choices: string[]};
export type ShiftView = {
  time: number; duration: number; ended: boolean; seed: number;
  teams: ShiftTeam[];
  queues: {pickup: number | null; exit: number | null; road: number | null};
  roadKnown: boolean; request: ShiftRequest; messages: ShiftMessage[];
  handover: ShiftHandover | null;
  passengers: number; boarded: number;
  flows: {entry: number; pickup: number; exit: number; departed: number | null};
  reports: Partial<Record<ShiftFocus, ShiftReport>>;
  coordinatorBusyUntil: number;
};

// The renderer uses ShiftView. This world state contains hidden teaching conditions.
export type ShiftState = {
  time: number; duration: number; seed: number; ended: boolean; rng: number;
  teams: (Omit<ShiftTeam, 'progress'> & {finishAt: number})[];
  request: ShiftRequest & {nextAt: number; complete: boolean; executedAt: number | null; lastFollowupAt: number | null};
  reports: Partial<Record<ShiftFocus, ShiftReport>>;
  pendingReports: {focus: ShiftFocus; report: ShiftReport}[];
  messages: ShiftMessage[]; choices: string[]; handover: ShiftHandover | null;
  coordinatorBusyUntil: number;
  world: {
    queues: {entry: number; pickup: number; exit: number; road: number};
    transit: {from: 'entry' | 'pickup' | 'exit'; to: 'pickup' | 'exit' | 'road'; count: number; arrivesAt: number}[];
    passengers: number; boarded: number; generatedPassengers: number;
    generatedVehicles: number; departedVehicles: number;
    flows: {entry: number; pickup: number; exit: number; departed: number};
    meters: {arrival: number; background: number; entry: number; pickup: number; exit: number; road: number; passenger: number};
    collaboration: 'cooperative' | 'busy';
    wave: number; guidedVehicles: number; exitGuidedVehicles: number; inspected: number;
  };
};
