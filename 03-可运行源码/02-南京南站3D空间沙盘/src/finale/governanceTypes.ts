export type DistrictId = 'yuhuatai' | 'jiangning' | 'qinhuai';
export type GovernanceLens = 'districts' | 'actors';
export type ActorCategory = 'coordination' | 'operation' | 'enforcement' | 'assets' | 'platform';
export type SpaceId = 'rail-core' | 'dropoff' | 'arrival' | 'metro' | 'parking' | 'roads' | 'plazas' | 'north-plaza' | 'station-exterior' | 'metro-thresholds' | 'commerce' | 'bus' | 'coach' | 'construction' | 'district-context' | 'contract-assets' | 'P1' | 'P2' | 'P3' | 'P4' | 'P5' | 'P6' | 'P7' | 'P8';

export type GovernanceDuty = {
  id: string;
  label: string;
  relation: string;
  spaces: SpaceId[];
  source: string;
  evidence: 'legacy_table' | 'case_text';
  boundary: string;
  tableRow?: number;
  spatialMode?: 'relation-only';
};

export type GovernanceActor = {
  id: string;
  name: string;
  shortName: string;
  category: ActorCategory;
  district?: DistrictId;
  tableGroup?: string;
  note: string;
  currentStatus: 'unknown';
  duties: GovernanceDuty[];
};

export type GovernanceState = {
  lens: GovernanceLens;
  district: DistrictId | 'all';
  districts: DistrictId[];
  districtMode: 'single' | 'multiple';
  actorId: string | null;
  space: SpaceId | 'all';
  opacity: number;
  cutaway: boolean;
  category: ActorCategory | 'all';
  query: string;
  evidence: GovernanceDuty['evidence'] | 'all';
};

export const initialGovernance = (): GovernanceState => ({
  lens: 'districts', district: 'yuhuatai', districts: ['yuhuatai'], districtMode: 'single', actorId: null, space: 'all', opacity: .32, cutaway: false,
  category: 'all', query: '', evidence: 'all',
});

export function selectDistrict(state: GovernanceState, id: DistrictId): Partial<GovernanceState> {
  const districts = state.districtMode === 'single' ? [id] : state.districts.includes(id) ? state.districts.filter(d => d !== id) : [...state.districts, id];
  return { districts, district: districts.includes(id) ? id : 'all' };
}
