export type ZoneId = 'arrival' | 'parking' | 'road' | 'service';
export type CameraMode = 'overview' | 'street' | 'follow';
export type ActionId = 'verify' | 'guide' | 'coordinate' | 'relief' | 'release';
export type TaskStatus = 'idle' | 'active' | 'done';
export interface GameLog { time: number; title: string; detail: string; kind: 'info' | 'success' | 'warning'; }
export interface GameState {
  time: number; seed: number; status: 'playing' | 'won' | 'lost';
  queue: number; arrived: number; departed: number; peakQueue: number; waitTotal: number;
  pedestrians: number; pedestrianWait: number; overflowSeconds: number; stableSeconds: number;
  verified: boolean; verification: TaskStatus; verifyAt: number;
  guiding: boolean; coordination: TaskStatus; coordinateAt: number;
  relief: TaskStatus; reliefAt: number; staffBusy: number; staffTotal: number;
  capacity: number; arrivalRate: number; logs: GameLog[];
  history: {time: number; queue: number; departed: number}[];
  actions: {time: number; id: ActionId}[];
}
export interface ActionAvailability { enabled: boolean; reason: string; }
export interface HudProps {
  state: GameState; paused: boolean; speed: number; muted: boolean;
  cameraMode: CameraMode; zone: ZoneId; quality: 'high' | 'low';
  onAction: (id: ActionId) => void; onPause: () => void; onSpeed: () => void;
  onMute: () => void; onCamera: (mode: CameraMode) => void; onZone: (zone: ZoneId) => void;
  onRestart: () => void; onQuality: () => void; onExport: () => void;
  onMove: (direction: 'forward' | 'back' | 'left' | 'right', pressed: boolean) => void;
}
