import type { Decision, DemoState } from './scenario';
import type {ParkingId,MetroId,TransportTab,TransportFocus} from './transportData';
import type { GovernanceState } from './governanceTypes';

export type HubView = 'overview' | 'section' | 'exploded' | 'waiting' | 'rail' | 'arrival' | 'parking' | 'metro' | 'governance';
// Transport is an internal render mode used by the parking/metro network focus, not a top-level module.
export type HubRenderView = HubView | 'transport';
export type HubInspection = 'default' | 'south-facade' | 'south-entry' | 'waiting-side';

export type HubSceneProps = {
  view: HubRenderView;
  revision: number;
  cut: number;
  running: boolean;
  state: DemoState;
  parkingId:ParkingId;
  metroId:MetroId;
  transportTab:TransportTab;
  transportFocus:TransportFocus;
  governance: GovernanceState;
  inspection?: HubInspection;
  compactPreview?: boolean;
  onGovernanceChange?: (patch: Partial<GovernanceState>) => void;
  onSelectParking?:(id:ParkingId)=>void;
  onSelectMetro?:(id:MetroId)=>void;
  onReady?: () => void;
};

export type HubTestApi = {
  getState: () => Pick<HubSceneProps, 'cut' | 'running' | 'state' | 'revision'|'parkingId'|'metroId'|'transportTab'|'transportFocus'|'governance'> & { view: HubView };
  setView: (view: HubView) => void;
  setCut: (cut: number) => void;
  setRunning: (running: boolean) => void;
  act: (action: Decision) => void;
  reset: () => void;
  selectParking:(id:ParkingId)=>void;
  selectMetro:(id:MetroId)=>void;
  setTransportFocus:(focus:TransportFocus)=>void;
  setGovernance: (patch: Partial<GovernanceState>) => void;
};

declare global {
  interface Window {
    __HUB_TEST__?: HubTestApi;
  }
}
