import * as T from 'three';
import { MeshKit } from './meshKit';

export type SlabBounds = { x: number; y: number; z: number; w: number; h: number; d: number };
export type SlabOpening = { x0: number; x1: number; z0: number; z1: number };
const centers = [4, 7, 10].map(i => -195 + i * 390 / 14);
const locations = [-1, 1].flatMap(side => centers.map(z => ({ side, z })));
function opening(side: number, z: number, a: number, b: number): SlabOpening {
  return { x0: Math.min(side * a, side * b), x1: Math.max(side * a, side * b), z0: z - 1.8, z1: z + 1.8 };
}
export const waitingOpenings: SlabOpening[] = locations.map(({ side, z }) => opening(side, z, 65, 85));
export const platformOpenings: SlabOpening[] = locations.map(({ side, z }) => opening(side, z, 45, 65));

/** Subtract the union of rectangular openings, including holes crossing slab edges. */
export function slabWithOpenings(kit: MeshKit, mat: T.Material, bounds: SlabBounds, holes: SlabOpening[]) {
  const { x, y, z, w, h, d } = bounds;
  const minX = x - w / 2, maxX = x + w / 2, minZ = z - d / 2, maxZ = z + d / 2;
  const clipped = holes.map(hole => ({ x0: Math.max(minX, hole.x0), x1: Math.min(maxX, hole.x1), z0: Math.max(minZ, hole.z0), z1: Math.min(maxZ, hole.z1) }))
    .filter(hole => hole.x1 > hole.x0 && hole.z1 > hole.z0);
  const xs = [...new Set([minX, maxX, ...clipped.flatMap(hole => [hole.x0, hole.x1])])].sort((a, b) => a - b);
  const zs = [...new Set([minZ, maxZ, ...clipped.flatMap(hole => [hole.z0, hole.z1])])].sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
    if (clipped.some(hole => cx > hole.x0 && cx < hole.x1 && cz > hole.z0 && cz < hole.z1)) continue;
    kit.box(mat, cx, y, cz, xs[i + 1] - xs[i], h, zs[j + 1] - zs[j]);
  }
}

/** World-coordinate illustrative connections, not surveyed passenger routes. */
export function createCirculation(): T.Group {
  const root = new T.Group(); root.name = 'circulation';
  const metadata = { status: 'schematic', navigable: false, label: 'Stair and slab-opening construction samples only; not current real station connections', facilityType: 'illustrative stairs, not escalators', openingStatus: 'construction sample only; not surveyed or current real connections', estimatedFields: ['all coordinates', 'dimensions', 'count', 'connections', 'materials'], levels: [20, 10, 0], intermediateLandingLevels: [15, 5], landingLength: 2, platformTransfer: '20 m longitudinal separation; pass beside the upper stair on the platform, not beneath its low end; both stair entrances remain open', clearanceStatus: 'full run footprints cut through slabs; upper stair passes below facade outside x=+/-78; not a code-compliance certification', realFacilityNumber: null };
  root.userData = { ...metadata };
  const stone = new T.MeshStandardMaterial({ color: '#bdc7c7', roughness: 0.7 }); stone.name = 'SchematicStairStone';
  const steel = new T.MeshStandardMaterial({ color: '#52716d', roughness: 0.4, metalness: 0.5 }); steel.name = 'SchematicStairRail';
  function run(kit: MeshKit, startX: number, endX: number, high: number, low: number, z: number) {
    const steps = 30, dx = (endX - startX) / steps, rise = (high - low) / steps;
    for (let i = 1; i <= steps; i++) {
      const top = high - i * rise;
      kit.box(stone, startX + (i - 0.5) * dx, top - rise / 2, z, Math.abs(dx), rise, 3.2);
    }
    for (const edge of [-1, 1]) {
      const railZ = z + edge * 1.55;
      kit.beam(steel, [startX, high - 0.25, railZ], [endX, low - 0.25, railZ], 0.14);
      kit.beam(steel, [startX, high + 1.05, railZ], [endX, low + 1.05, railZ], 0.05);
      kit.beam(steel, [startX, high + 0.5, railZ], [endX, low + 0.5, railZ], 0.035);
      for (let i = 0; i <= 10; i++) kit.pole(steel, startX + (endX - startX) * i / 10, high + (low - high) * i / 10 + 0.5, railZ, 0.035, 1.1);
    }
  }
  function flight(kit: MeshKit, startX: number, endX: number, high: number, low: number, z: number) {
    const direction = Math.sign(endX - startX), midX = (startX + endX) / 2, midY = (high + low) / 2;
    const landingStart = midX - direction, landingEnd = midX + direction;
    run(kit, startX, landingStart, high, midY, z);
    kit.box(stone, midX, midY - 0.15, z, 2, 0.3, 3.2);
    for (const edge of [-1, 1]) {
      const rz = z + edge * 1.55;
      for (const h of [0.5, 1.05]) kit.beam(steel, [landingStart, midY + h, rz], [landingEnd, midY + h, rz], h === 1.05 ? 0.05 : 0.035);
      kit.pole(steel, midX, midY + 0.5, rz, 0.035, 1.1);
    }
    run(kit, landingEnd, endX, midY, low, z);
  }
  function openingRails(kit: MeshKit, side: number, z: number, a: number, b: number, floor: number) {
    // Rails sit outside the 3.6 m cutout; no crossbar closes the stair entrance.
    for (const edge of [-1, 1]) {
      const rz = z + edge * 1.9;
      for (const h of [0.55, 1.1]) kit.beam(steel, [side * a, floor + h, rz], [side * b, floor + h, rz], 0.04);
      const count = Math.ceil(Math.abs(b - a) / 2);
      for (let i = 0; i <= count; i++) kit.pole(steel, side * (a + (b - a) * i / count), floor + 0.55, rz, 0.035, 1.1);
    }
  }
  locations.forEach(({ side, z }, index) => {
    const kit = new MeshKit(`schematic-circulation-${index}`);
    flight(kit, side * 65, side * 85, 20, 10, z);
    flight(kit, side * 65, side * 45, 10, 0, z);
    openingRails(kit, side, z, 65, 78, 20);
    openingRails(kit, side, z, 45, 65, 10);
    // Close the far edge of the platform void, above (not across) the arrival exit.
    kit.beam(steel, [side * 44.9, 11.1, z - 1.9], [side * 44.9, 11.1, z + 1.9], 0.04);
    kit.beam(steel, [side * 44.9, 10.55, z - 1.9], [side * 44.9, 10.55, z + 1.9], 0.04);
    for (const dz of [-1.9, 0, 1.9]) kit.pole(steel, side * 44.9, 10.55, z + dz, 0.035, 1.1);
    const group = kit.finish();
    group.traverse(node => { node.userData = { ...metadata, modelIndex: index, worldCenterZ: z, side }; });
    root.add(group);
  });
  return root;
}
