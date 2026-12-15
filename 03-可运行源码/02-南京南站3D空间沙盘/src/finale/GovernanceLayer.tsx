import { Html, Line } from '@react-three/drei';
import { useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { DoubleSide, Shape } from 'three';
import type { Vector3Tuple } from 'three';
import { CATEGORY, DISTRICTS, visibleSpaces, associationSpaces } from './governanceData';
import { GOVERNANCE_ACTORS } from './governanceActors';
import type { HubSceneProps } from './hubTypes';
import { selectDistrict, type DistrictId, type SpaceId } from './governanceTypes';

const anchors: Partial<Record<SpaceId, Vector3Tuple>> = {
  'rail-core': [0, 85, -20], dropoff: [0, 45, 246], arrival: [-130, 25, 90],
  plazas: [0, 18, 330], metro: [-220, 35, -310], parking: [490, 28, 80], roads: [-365, 35, 80],
  P1: [490, 48, 0], P2: [490, 22, 175],
  'north-plaza': [0, 30, -294], 'station-exterior': [-160, 40, 220], 'metro-thresholds': [-230, 45, 100],
};
const actorAnchor: Vector3Tuple = [0, 220, 0];
// Broad directions read from official district plans; these markers have no cadastral boundary or distance meaning.
const districtMarkers = {
  yuhuatai: { band: [-540, 1.3, -90] as Vector3Tuple, size: [36, 1, 230] as Vector3Tuple, label: [-550, 30, -110] as Vector3Tuple, direction: '西北侧关系' },
  jiangning: { band: [150, 1.3, 427] as Vector3Tuple, size: [260, 1, 36] as Vector3Tuple, label: [180, 20, 440] as Vector3Tuple, direction: '南东侧关系' },
  qinhuai: { band: [280, 1.3, -440] as Vector3Tuple, size: [200, 1, 36] as Vector3Tuple, label: [300, 40, -450] as Vector3Tuple, direction: '外围东北方向' },
};
// Deliberately coarse diagram patches, NOT traced administrative polygons. The station core stays unassigned.
const districtCoverage: Record<DistrictId, [number, number][]> = {
  yuhuatai: [[-570,-410],[100,-410],[100,-270],[-100,-270],[-100,220],[-570,220]],
  jiangning: [[100,-160],[570,-160],[570,430],[-100,430],[-100,240],[100,240]],
  qinhuai: [[120,-560],[570,-560],[570,-430],[120,-430]],
};

export default function GovernanceLayer({ view, governance: value, onGovernanceChange }: HubSceneProps) {
  const { size } = useThree();
  const compact = size.width < 1100;
  const districtShapes = useMemo(() => Object.fromEntries(DISTRICTS.map(d => {
    const shape = new Shape();
    districtCoverage[d.id].forEach(([x,z], i) => i ? shape.lineTo(x,-z) : shape.moveTo(x,-z));
    shape.closePath();
    return [d.id, shape];
  })) as Record<DistrictId, Shape>, []);
  if (view !== 'governance') return null;
  const actor = GOVERNANCE_ACTORS.find(a => a.id === value.actorId);
  const spaces = visibleSpaces(value);
  const associations = associationSpaces(value).filter(s => anchors[s.id]);
  return <group name="Governance_Overlay" userData={{ districtGeometryVerified: false, districtRepresentation: 'schematic-location-overlay', districtBoundaryGeometry: null, visibleDistrictIds: value.lens === 'districts' ? value.districts : [], officeLocationsVerified: false, state: value, visibleSpaceIds: value.lens === 'actors' ? spaces.map(s => s.id) : [], associationSpaceIds: associations.map(s => s.id) }}>
    {value.lens === 'districts' && <group name="District_Location_Overlays">
      {DISTRICTS.map(d => {
        const marker = districtMarkers[d.id];
        const selected = value.districts.includes(d.id);
        return <group key={d.id}>
          {selected && <>
            <mesh name={`District_Coverage_${d.id}`} position={[0,1.4,0]} rotation={[-Math.PI/2,0,0]} renderOrder={12}>
              <shapeGeometry args={[districtShapes[d.id]]} /><meshBasicMaterial color={d.color} transparent opacity={value.opacity} depthWrite={false} depthTest={false} side={DoubleSide} />
            </mesh>
            <Line points={[...districtCoverage[d.id], districtCoverage[d.id][0]].map(([x,z]) => [x,1.6,z] as Vector3Tuple)} color={d.color} lineWidth={1.2} dashed dashSize={10} gapSize={6} depthTest={false} />
          </>}
          <Html position={marker.label} center zIndexRange={[2, 0]}><button type="button" className="gov-world-chip" style={{ borderLeftColor: d.color, opacity: selected ? 1 : .65 }} aria-label={`显示${d.name}色块`} title={`${marker.direction}，区位示意而非行政界址`} aria-pressed={selected} onClick={() => onGovernanceChange?.(selectDistrict(value,d.id))}>{d.name}<small>区位示意</small></button></Html>
        </group>;
      })}
      <Html position={[0, 84, 0]} center zIndexRange={[2, 0]}><div className="gov-world-chip" style={{ borderLeftColor: '#61756b' }}>站房区界待配准<small>不按色块判定设施属地</small></div></Html>
    </group>}
    {value.lens === 'actors' && spaces.map(space => {
      const color = actor ? CATEGORY[actor.category].color : space.color;
      const first = space.volumes[0];
      const anchor = anchors[space.id] || [first.center[0], 30, first.center[2]] as Vector3Tuple;
      const labelled = !(actor && (compact || spaces.length === 1)) && !(compact && value.space === 'all' && space.id === 'roads')
        && (value.space !== 'all' || actor || !['arrival', 'plazas'].includes(space.id));
      return <group key={space.id} name={`Governance_Object_${space.id}`}>
        {space.volumes.map((volume, index) => {
          const [x, y, z] = volume.center, [w, h, d] = volume.size;
          return <group key={index}>
            <mesh position={volume.center} renderOrder={15} onClick={e => { e.stopPropagation(); onGovernanceChange?.({ space: space.id, actorId: null, cutaway: ['metro', 'arrival', 'parking'].includes(space.id) || /^P[24567]$/.test(space.id) }); }}>
              <boxGeometry args={volume.size} /><meshBasicMaterial color={color} transparent opacity={value.opacity * (actor || value.space !== 'all' ? 1 : .55)} depthWrite={false} depthTest={false} />
            </mesh>
            <Line points={[[x-w/2,y+h/2,z-d/2],[x+w/2,y+h/2,z-d/2],[x+w/2,y+h/2,z+d/2],[x-w/2,y+h/2,z+d/2],[x-w/2,y+h/2,z-d/2]]} color={color} lineWidth={1.5} depthTest={false} transparent opacity={.85} />
          </group>;
        })}
        {labelled && <Html position={anchor} center zIndexRange={[2, 0]}><button className="gov-world-chip" type="button" aria-label={`查看${space.name}职责`} style={{ borderLeftColor: color }} onClick={() => onGovernanceChange?.({ space: space.id, actorId: null, cutaway: ['metro', 'arrival', 'parking'].includes(space.id) || /^P[24567]$/.test(space.id) })}>{space.name}</button></Html>}
      </group>;
    })}
    {value.lens === 'actors' && actor && <group name="Selected_Actor_Relationships">
      {spaces.map(space => <Line key={space.id} points={[actorAnchor, anchors[space.id] || [space.volumes[0].center[0], 20, space.volumes[0].center[2]]]} color={CATEGORY[actor.category].color} lineWidth={1.5} dashed dashSize={8} gapSize={5} depthTest={false} />)}
      {associations.map(space => <group key={space.id}>
        <Line points={[actorAnchor, anchors[space.id]!]} color={CATEGORY[actor.category].color} lineWidth={1.5} dashed dashSize={5} gapSize={8} depthTest={false} />
        {!compact && <Html position={anchors[space.id]} center zIndexRange={[2, 0]}><div className="gov-world-chip gov-platform-chip" style={{ borderLeftColor: CATEGORY[actor.category].color }}>{space.name}<small>局部职责未定位 · 不填责任面</small></div></Html>}
      </group>)}
      <Html position={actorAnchor} center zIndexRange={[2, 0]}><div className="gov-world-chip gov-actor-chip" style={{ borderLeftColor: CATEGORY[actor.category].color }}><b>{actor.shortName}</b><small>{compact && associations.length ? `${associations.map(s => s.name).join('、')} · 局部范围未定位` : spaces.length === 1 ? `${spaces[0].name} · 职责对象关联` : spaces.length ? '职责对象关联' : '局部范围 / 位置待核'}</small></div></Html>
    </group>}
  </group>;
}
