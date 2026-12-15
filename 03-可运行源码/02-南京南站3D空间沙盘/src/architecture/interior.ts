import * as THREE from 'three';
import { MeshKit } from './meshKit';
import { createWaitingFacilities } from './waitingFacilities';
import { slabWithOpenings, waitingOpenings } from './circulation';

const PHOTO = 'https://commons.wikimedia.org/wiki/File:南京南站候车大厅20200911_01.jpg';
const LEVELS = 'https://www.nra.gov.cn/ztzl/hy/gsgt/zgtl/gtcz/201602/t20160216_146051.shtml';
const STRUCTURE = 'https://www.engineering.org.cn/sscae/CN/1160085925508211145';
const DIMENSIONS = 'https://civil.seu.edu.cn/cxyxszx/2011/1007/c10222a93837/page.htm';
const PLAN = 'https://fs.duifene.com/res/r2/u6620344/%E5%BB%BA%E7%AD%91%E8%AE%BE%E8%AE%A1%E8%B5%84%E6%96%99%E9%9B%86%E7%AC%AC7%E5%88%86%E5%86%8C%E4%BA%A4%E9%80%9A%C2%B7%E7%89%A9%E6%B5%81%C2%B7%E5%B7%A5%E4%B8%9A%C2%B7%E5%B8%82%E6%94%BF%EF%BC%88%E7%AC%AC%E4%B8%89%E7%89%88%EF%BC%89_912cdb88fffff6c70ed4.pdf';

function material(name: string, color: string, roughness: number, metalness = 0) {
  const result = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  result.name = name;
  return result;
}

function finishLayer(kit: MeshKit, evidence: string, estimatedFields: string[], sourceUrl = PHOTO, sourceDate = '2020-09-11') {
  const layer = kit.finish();
  const metadata = {
    sourceUrl,
    sourceDate,
    sourceUrls: [sourceUrl, PLAN],
    evidence,
    estimatedFields,
    status: 'photo-informed schematic; not surveyed',
    navigable: false,
    level: 'elevated waiting hall',
    modelFloorY: 20,
    elevationDatum: 'illustrative model datum, not real elevation',
  };
  layer.traverse(node => { node.userData = { ...metadata }; });
  return layer;
}

/** Photo-informed appearance only. No passenger routing or real facility coordinates. */
export function createInterior(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'interior';
  group.userData = {
    sourceUrl: PHOTO,
    sourceUrls: [PHOTO, LEVELS, STRUCTURE, DIMENSIONS, PLAN],
    evidence: 'Photograph: long hall, straight column rows, raised rectangular ceiling coffers. NRA: waiting above rail platforms above arrivals.',
    estimatedFields: ['all modeled coordinates', 'floor y=20', 'ceiling y=34..40', 'column count and spacing', 'seating layout', 'materials'],
    status: 'evidence-informed schematic, not as-built or navigation data',
    navigable: false,
    modelBounds: { x: [-70, 70], z: [-180, 180] },
    modelFloorY: 20,
    elevationDatum: 'illustrative, not surveyed',
    mainBuildingDimensions: { eastWest: 156, northSouth: 417, interpretation: 'main station building, not clear hall dimensions' },
    camera: { position: [0, 24, 150], target: [0, 30, -85] },
    unknownFacilities: ['ticket gate coordinates and numbers', 'escalator and lift coordinates', 'current shops and services'],
  };

  const stone = material('white-grey-stone', '#d7dad7', 0.57);
  const floorStone = material('grey-floor-stone', '#b9bdbb', 0.43);
  const floorJoint = material('floor-joints', '#929b9b', 0.72);
  const ceiling = material('silver-ceiling', '#d5d9d9', 0.62, 0.18);
  // Approximate indoor bounced light without adding hundreds of point lights.
  ceiling.emissive.set('#d5d9d9');
  ceiling.emissiveIntensity = 0.22;
  floorJoint.polygonOffset = true;
  floorJoint.polygonOffsetFactor = -1;
  floorJoint.polygonOffsetUnits = -1;
  const ribs = material('ceiling-ribs', '#abb4b5', 0.65, 0.22);
  const trim = material('muted-champagne-trim', '#a69c80', 0.42, 0.42);
  const recess = material('coffer-diffusing-glass', '#c8d7d8', 0.35);
  recess.transparent = true;
  recess.opacity = 0.3;
  recess.depthWrite = false;
  recess.side = THREE.DoubleSide;
  const seat = material('silver-seats', '#919e9f', 0.46, 0.52);
  const frame = material('seat-frames', '#505c5e', 0.5, 0.58);
  const lamp = material('ceiling-diffusers', '#f2f0de', 0.65);
  lamp.emissive.set('#fff1ce');
  lamp.emissiveIntensity = 0.35;

  const floor = new MeshKit('interior-floor');
  slabWithOpenings(floor, floorStone, {x:0,y:19.87,z:0,w:140,h:0.26,d:360}, waitingOpenings);
  for (let x = -66; x <= 66; x += 6) slabWithOpenings(floor, floorJoint, {x,y:20.003,z:0,w:0.018,h:0.006,d:360}, waitingOpenings);
  for (let z = -174; z <= 174; z += 6) slabWithOpenings(floor, floorJoint, {x:0,y:20.003,z,w:140,h:0.006,d:0.018}, waitingOpenings);
  group.add(finishLayer(floor, 'Photo shows a broad light-grey tiled floor; central longitudinal space remains open.', ['floor outline', 'floor elevation', 'tile module', 'surface finish']));

  const columns = new MeshKit('interior-columns');
  for (const x of [-38, 38]) {
    for (let z = -165; z <= 165; z += 30) {
      columns.pole(stone, x, 26.95, z, 1.05, 13.9);
      columns.pole(ribs, x, 20.18, z, 1.1, 0.36);
      columns.box(stone, x, 33.7, z, 2.5, 0.6, 2.5);
    }
  }
  group.add(finishLayer(columns, 'Photo shows repeated straight pale columns along both sides of the central hall. No tree-shaped branching is modeled.', ['two simplified column rows', '24 modeled columns', 'column radius', 'column spacing', 'column tops and cladding']));

  const roof = new MeshKit('interior-ceiling');
  for (const side of [-1, 1]) {
    roof.box(ceiling, side * 54, 34.1, 0, 32, 0.3, 360);
    roof.box(ceiling, side * 35, 34.5, 0, 6, 1.1, 360);
    for (let z = -178; z <= 178; z += 4) {
      roof.box(ribs, side * 54, 33.91, z, 32, 0.08, 0.07);
    }
    roof.box(trim, side * 32.05, 34.5, 0, 0.12, 0.9, 360);
  }

  // Build around three openings so raised coffers remain visible from below.
  const cofferCenters = [-112, 0, 112];
  roof.box(ceiling, -27, 35, 0, 10, 0.25, 360);
  roof.box(ceiling, 27, 35, 0, 10, 0.25, 360);
  let previousEnd = -180;
  for (const z of cofferCenters) {
    const start = z - 36;
    roof.box(ceiling, 0, 35, (previousEnd + start) / 2, 44, 0.25, start - previousEnd);
    previousEnd = z + 36;
    for (let step = 0; step < 5; step++) {
      const width = 44 - step * 4;
      const depth = 72 - step * 5;
      const y = 35 + step;
      roof.box(ceiling, -(width / 2 - 1), y, z, 2, 0.22, depth);
      roof.box(ceiling, width / 2 - 1, y, z, 2, 0.22, depth);
      roof.box(ceiling, 0, y, z - depth / 2 + 1.25, width - 4, 0.22, 2.5);
      roof.box(ceiling, 0, y, z + depth / 2 - 1.25, width - 4, 0.22, 2.5);
      roof.box(trim, -width / 2 + 0.05, y + 0.45, z, 0.1, 0.9, depth);
      roof.box(trim, width / 2 - 0.05, y + 0.45, z, 0.1, 0.9, depth);
      roof.box(trim, 0, y + 0.45, z - depth / 2 + 0.05, width, 0.9, 0.1);
      roof.box(trim, 0, y + 0.45, z + depth / 2 - 0.05, width, 0.9, 0.1);
    }
    roof.box(recess, 0, 40, z, 28, 0.2, 52);
    for (let x = -12; x <= 12; x += 2) roof.box(trim, x, 39.78, z, 0.18, 0.25, 48);
    for (let dz = -22; dz <= 22; dz += 4) roof.box(ribs, 0, 39.75, z + dz, 24, 0.3, 0.12);
  }
  roof.box(ceiling, 0, 35, (previousEnd + 180) / 2, 44, 0.25, 180 - previousEnd);
  for (let z = -174; z <= 174; z += 6) {
    for (const x of [-28, 28]) {
      roof.box(ribs, x, 34.82, z, 8, 0.06, 0.06);
      if (z % 18 === 0) roof.box(lamp, x, 34.78, z, 0.75, 0.08, 0.3);
    }
  }
  group.add(finishLayer(roof, 'Photo shows an opaque ribbed ceiling and raised rectangular central coffers; published historical design describes three coffer groups. Steel roof structure is above the visible lining.', ['all ceiling heights (approximately y=34..40)', 'coffer sizes and positions', 'step count', 'lighting and rib spacing', 'surface colors']));

  const seating = new MeshKit('interior-seating');
  for (const side of [-1, 1]) {
    for (const lane of [28, 46]) {
      for (let z = -150; z <= 150; z += 7.5) {
        if ([-195 + 4 * 390 / 14, 0, -195 + 10 * 390 / 14].some(center => Math.abs(z-center)<10)) continue;
        for (let n = 0; n < 6; n++) {
          const x = side * lane + (n - 2.5) * 0.68;
          seating.box(seat, x, 20.47, z, 0.59, 0.09, 0.57);
          seating.box(seat, x, 20.85, z + 0.25, 0.59, 0.68, 0.065);
        }
        seating.box(frame, side * lane, 20.32, z, 4.1, 0.1, 0.12);
        for (const offset of [-1.5, 1.5]) seating.box(frame, side * lane + offset, 20.19, z, 0.1, 0.38, 0.42);
      }
    }
  }
  group.add(finishLayer(seating, 'Historical waiting-layer plan places seating in repeated blocks on either side of the central circulation zone. These are illustrative furnishings.', ['seat count and design', 'all seating coordinates', 'aisle widths', 'orientation'], PLAN, '2017-10 (publication); 2006 (listed design year)'));
  group.add(createWaitingFacilities());
  return group;
}
