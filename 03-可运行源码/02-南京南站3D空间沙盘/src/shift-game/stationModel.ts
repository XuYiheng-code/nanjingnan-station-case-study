import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHubModel, board, type HubLayer } from '../finale/hubModel';
import { PARKING, getParking } from '../finale/transportData';
import { MeshKit, disposeModel } from '../architecture/meshKit';
import { slabWithOpenings, type SlabOpening } from '../architecture/circulation';
import {addStationDetails} from './stationDetails';

export type ShiftLayer = HubLayer | 'parkingCover' | 'surfaceParking' | 'shiftProps' | 'cutaway';

/** Explode offsets are presentation distances, never a replacement for real elevations. */
export const SHIFT_LAYER_META: Record<ShiftLayer, { title: string; explode: number; support: string }> = {
  roof: { title: '主屋盖 · 深檐柱廊', explode: 135, support: '210.65 × 451.2 m 主屋盖；照片校核构造，未测绘' },
  waiting: { title: '3F · 高架候车', explode: 91, support: '展示地坪 Y=22.4；照片驱动内部形态' },
  rail: { title: '2F · 15台28线', explode: 49, support: '展示站台 Y=12.4；轨道东西向，间距估计' },
  arrival: { title: '1F · 出站换乘', explode: 0, support: '展示地坪 Y=0；平面门位待核' },
  parking: { title: '地下停车 · P2 / P4—P7', explode: -38, support: '展示地坪 Y=-6.2；库体轮廓均为估计' },
  metro: { title: '地铁 · 五线两组', explode: -84, support: '站厅 Y=-6.2 / 站台 Y=-12.2 / 轨道 Y=-13.2，仅展示标高' },
  site: { title: '南北广场 · 高架进站 · 道路', explode: 0, support: '南侧出发22.4 / 北侧入口12.4；道路和匝道估计' },
  connections: { title: '楼层连接 · 换乘路径', explode: 0, support: '连接上下层，设备编号与洞口位置未配准' },
  access: { title: '地面停车 · P1 / P3 / P8与接入', explode: 0, support: 'P1在surfaceParking组，P3/P8在access；地面属性保留' },
  context: { title: '站区联系 · 南北广场', explode: 0, support: '空间关系标记；不构造未经核实的行政区界' },
  surfaceParking: { title: 'P1 · 地面停车', explode: 0, support: '保留原P1地表位置；与地下P2上下叠放为估计' },
  parkingCover: { title: 'P2上方地表 · P1地面场区', explode: 0, support: '局部隐藏可见原位地下P2；与P1的上下叠放仍是估计' },
  shiftProps: { title: '当班服务点 · 教学改编', explode: -38, support: '以既有P2模型支撑面布置；不表示现场真实分区' },
  cutaway: { title: '地下剖切 · 地表与库内高差', explode: 0, support: '从地表Y=0至各库原展示地坪；暖土色仅为教学剖面，不表示真实地质与施工构造' },
};

const boxOpening = (b: { x: number; z: number; width: number; depth: number }): SlabOpening => ({
  x0: b.x - b.width / 2, x1: b.x + b.width / 2,
  z0: b.z - b.depth / 2, z1: b.z + b.depth / 2,
});

/** Match hubModel's existing road apertures so cutting the cover never seals a ramp. */
function groundOpenings(): SlabOpening[] {
  const openings: SlabOpening[] = [];
  for (const p of PARKING.filter(p => p.level === 'underground')) for (const e of p.entrances) {
    const curve = new THREE.CatmullRomCurve3(e.points.map(v => new THREE.Vector3(...v)), false, 'centripetal');
    for (let i = 0; i < 8; i++) {
      const a = curve.getPoint(i / 8), b = curve.getPoint((i + 1) / 8);
      openings.push({ x0: Math.min(a.x, b.x) - 7, x1: Math.max(a.x, b.x) + 7, z0: Math.min(a.z, b.z) - 7, z1: Math.max(a.z, b.z) + 7 });
    }
  }
  return openings;
}

/** Adjacent grid boxes otherwise accumulate sub-millimetre cracks from Float32 half extents. */
function alignPavingVertices(group: THREE.Group) {
  group.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const p = o.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setXYZ(i, Math.round(p.getX(i) * 1000) / 1000, Math.round(p.getY(i) * 1000) / 1000, Math.round(p.getZ(i) * 1000) / 1000);
    p.needsUpdate = true;
    o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere();
  });
}

/** Split only the P2 cover, retaining its actual world-space position and every other area. */
function separateP2Cover(root: THREE.Group, layers: Record<ShiftLayer, THREE.Group>) {
  const p2 = getParking('P2').bounds!;
  const openings = groundOpenings();
  const surfaceFootprints = PARKING.filter(p => p.level === 'surface').map(p => boxOpening(p.bounds!));
  const roads: SlabOpening[] = [
    ...[-348, 348].map(x => ({ x0: x - 9, x1: x + 9, z0: -360, z1: 360 })),
    ...[-358, 358].map(z => ({ x0: -348, x1: 348, z0: z - 9, z1: z + 9 })),
  ];
  const original = layers.site.getObjectByName('SurfaceAndElevatedApproaches_PlazaStone') as THREE.Mesh | undefined;
  if (!original || Array.isArray(original.material)) throw new Error('P2 cover split requires retained hub plaza support');
  const surface = new MeshKit('ShiftPlazaWithP2Aperture');
  slabWithOpenings(surface, original.material, { x: 0, y: -.45, z: 0, w: 1140, h: .9, d: 840 }, [
    { x0: -85, x1: 85, z0: -210, z1: 210 }, ...openings, ...surfaceFootprints, ...roads, boxOpening(p2),
  ]);
  original.geometry.dispose();
  original.removeFromParent();
  const paving = surface.finish(); alignPavingVertices(paving); layers.site.add(paving);
  const cover = new MeshKit('P2_IllustrativeSurfaceCover');
  slabWithOpenings(cover, original.material, { x: p2.x, y: -.45, z: p2.z, w: p2.width, h: .9, d: p2.depth }, [...openings, ...surfaceFootprints, ...roads]);
  const surfaceCover = cover.finish(); alignPavingVertices(surfaceCover); layers.parkingCover.add(surfaceCover);
  const p1 = root.getObjectByName('Parking_P1');
  if (p1) layers.surfaceParking.add(p1);
  layers.parkingCover.userData = { facilityId: 'P2', opensInspectionOf: 'Parking_P2', level: 'surface', containsSurfaceFacility: 'P1', footprintVerified: false, reason: 'Presentation cutaway at original position; P1/P2 vertical overlap is estimated.' };
}

const PALETTE: Record<string, string> = {
  Concrete: '#c7c2ac', WhiteMetal: '#e0dac7', StainlessSteel: '#899d97', DarkTrim: '#345452', Champagne: '#c4a467',
  Asphalt: '#607970', GraniteTile: '#c9c6b3', PlazaStone: '#b7c1a9', GarageConcrete: '#789a89',
  SafetyYellow: '#d3ad3f', FirePipe: '#b96352', Planting: '#668c64', GroundCut: '#a89b7c', ArchitecturalGlass: '#618c8c',
  RoofMetal: '#c9a45f', RoofSeams: '#9e824f', Terracotta: '#b28a5c', Glazing: '#648e8e',
  PaleStone: '#cbc6ae', IvoryMetal: '#ddd8c4', Recess: '#335354', Steel: '#8fa49c',
  'Photo_WarmStone': '#d8b98c', 'Photo_DeepRecess': '#4e5b54', 'Photo_WarmPanel': '#cba673',
  'Photo_MutedCopperPanel': '#bd9477', 'Photo_PalePanel': '#d9c49c', 'Photo_DarkGlazing': '#567e80',
  'Photo_HallGranite': '#c7c8b6', 'Photo_HallStone': '#cecbb9', 'Photo_CeilingPanels': '#d7d4c2',
  'Photo_BrushedMetal': '#94a69e', 'Photo_CeilingRibs': '#98aaa1', 'Photo_ChampagneTrim': '#b4a276',
  'white-grey-stone': '#cbc6b6', 'service-counter': '#d0cdbc', 'silver-seats': '#90a198', 'brushed-stainless': '#a7b4ac',
};

/** Repeated platform boards are identical; batch their geometry and share one texture. */
function cleanRetainedResources(root: THREE.Group, layers: Record<ShiftLayer, THREE.Group>) {
  const redundant: THREE.Mesh[] = [], boards: THREE.Mesh[] = [];
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    if (!o.visible && o.name === 'roof_RoofSeams') redundant.push(o);
    if (!Array.isArray(o.material) && o.material.name === 'sign-站台') boards.push(o);
  });
  // The same roof seams are already represented by the retained roof's anti-aliased shader.
  for (const mesh of redundant) { mesh.geometry.dispose(); mesh.removeFromParent(); }
  const usedMaterials = new Set<THREE.Material>();
  root.traverse(o => { if (o instanceof THREE.Mesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) usedMaterials.add(m); });
  for (const mesh of redundant) for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (!usedMaterials.has(m)) m.dispose();
  if (boards.length > 1) {
    const material = boards[0].material as THREE.Material;
    const geometry = mergeGeometries(boards.map(mesh => mesh.geometry));
    if (geometry) {
      const merged = new THREE.Mesh(geometry, material);
      merged.name = 'StationDeck_IdenticalPlatformBoards';
      merged.receiveShadow = true;
      const parent = boards[0].parent!;
      const released = new Set<THREE.Material>();
      for (const mesh of boards) {
        mesh.removeFromParent(); mesh.geometry.dispose();
        const old = mesh.material as THREE.MeshBasicMaterial;
        if (old !== material && !released.has(old)) { old.map?.dispose(); old.dispose(); released.add(old); }
      }
      parent.add(merged);
    }
  }
  // The reference's faceted planting reads better than dense spherical shrubs at this scale.
  const oldPlanting = layers.site.getObjectByName('SurfaceAndElevatedApproaches_Planting') as THREE.Mesh | undefined;
  if (oldPlanting && !Array.isArray(oldPlanting.material)) {
    const k = new MeshKit('ShiftFacetedPlanting');
    for (const face of [-1, 1]) for (const side of [-1, 1]) {
      k.box(oldPlanting.material, side * 80, .08, face * 290, 115, .16, 63);
      for (let x = -3; x <= 3; x++) for (let j = 0; j < 3; j++) {
        k.add(new THREE.IcosahedronGeometry(2.8, 1), oldPlanting.material, [side * 80 + x * 15, 4.4, face * 290 + (j - 1) * 20], [0, x, 0], [1, 1.2, .9]);
      }
    }
    oldPlanting.geometry.dispose(); oldPlanting.removeFromParent(); layers.site.add(k.finish());
  }
}

/** Clear, warm miniature materials on evidence-derived geometry; no facade photo textures. */
function stylize(root: THREE.Group) {
  const materials = new Set<THREE.Material>();
  const replacedTextures = new Set<THREE.Texture>();
  const flatFloorNames = ['Asphalt', 'GraniteTile', 'PlazaStone', 'GarageConcrete', 'Photo_HallGranite'];
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
    o.receiveShadow = true;
    // Material-batched fine rails and signs do not all need another shadow draw.
    o.castShadow = o.castShadow && !(o.material instanceof THREE.MeshBasicMaterial);
    // Broad slabs receive object shadows, but their coincident grid cells must not self-shadow.
    if (!Array.isArray(o.material) && flatFloorNames.includes(o.material.name)) o.castShadow = false;
  });
  for (const m of materials) {
    if (!(m instanceof THREE.MeshStandardMaterial)) continue;
    const color = PALETTE[m.name];
    if (color) {
      m.color.set(color);
      // Keep signs untouched; remove photographic-style grain from broad paving surfaces.
      if ([...flatFloorNames, 'Photo_WarmStone'].includes(m.name)) {
        if (m.map) replacedTextures.add(m.map);
        m.map = null;
        if (flatFloorNames.includes(m.name)) {
          m.onBeforeCompile = () => {};
          m.customProgramCacheKey = () => `shift-flat-floor-${m.name}`;
        }
      }
    }
    m.metalness = Math.min(m.metalness, .18);
    m.roughness = Math.max(m.roughness, .62);
    if (m.name === 'RoofMetal') { m.roughness = .7; m.metalness = .12; }
    if (m.name.includes('Glass') || m.name.includes('Glazing')) { m.roughness = .35; m.metalness = .12; }
    if (m.emissiveIntensity > .5) m.emissiveIntensity = .35;
    m.needsUpdate = true;
  }
  for (const m of materials) for (const value of Object.values(m)) if (value instanceof THREE.Texture) replacedTextures.delete(value);
  replacedTextures.forEach(texture => texture.dispose());
}

function addShiftServicePoints(layer: THREE.Group) {
  const stone = new THREE.MeshStandardMaterial({ name: 'Shift_Curb', color: '#e8e3ca', roughness: .82 });
  const teal = new THREE.MeshStandardMaterial({ name: 'Shift_Service', color: '#2c7977', roughness: .74 });
  const white = new THREE.MeshStandardMaterial({ name: 'Shift_Waymark', color: '#fff3ce', roughness: .85 });
  const k = new MeshKit('P2_TeachingServicePoints');
  // A floor-marked waiting area, away from x480 car aisle; no new step under animated people.
  k.box(stone, 470, -6.192, 69.5, 6.2, .012, 9.5);
  k.box(teal, 470, -6.18, 69.5, 5.6, .006, 8.9);
  for (const x of [467.6, 472.4]) k.box(white, x, -6.173, 69.5, .12, .003, 8.4);
  // Benches and an information stand describe a service place without inventing real numbering.
  for (const z of [67, 72]) {
    k.box(stone, 468, -5.57, z, .75, .16, 2.7);
    k.box(teal, 467.68, -5.19, z, .1, .64, 2.7);
    for (const dz of [-.9, .9]) k.box(teal, 468, -5.9, z + dz, .48, .55, .12);
  }
  k.pole(teal, 469, -4.9, 62, .12, 2.6);
  const sign = board('接人等候', '教学情景 · 分区示意', '#2c7977');
  k.add(new THREE.PlaneGeometry(7.8, 1.95), sign, [469, -3.38, 62]);
  // Pedestrian line follows the same z66 corridor as animated personnel.
  k.box(teal, 417, -6.18, 65, 110, .018, .14);
  k.box(teal, 360, -6.18, 32, .14, .018, 64);
  layer.add(k.finish());
  layer.userData = { illustrative: true, source: 'experience/sceneGeometry.ts pedestrian strip z=66', facilityId: 'P2', geometryVerified: false, navigable: false };
}

/** Teaching cut edges only: same estimated footprint/levels, with actual model route apertures. */
function addUndergroundCutaways(layer: THREE.Group) {
  const upper = new THREE.MeshStandardMaterial({ name: 'Shift_CutTopsoil', color: '#bc9a70', roughness: .96 });
  const lower = new THREE.MeshStandardMaterial({ name: 'Shift_CutSubsoil', color: '#ad8057', roughness: .98 });
  const seam = new THREE.MeshStandardMaterial({ name: 'Shift_CutStrata', color: '#d8b78a', roughness: .94 });
  const cap = new THREE.MeshStandardMaterial({ name: 'Shift_CutSurfaceLip', color: '#d4d7c0', roughness: .84 });
  const pathNear = (x: number, z: number, points: THREE.Vector3Tuple[], padding: number) => points.slice(1).some((b, i) => {
    const a = points[i], dx = b[0] - a[0], dz = b[2] - a[2];
    const t = THREE.MathUtils.clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(x - a[0] - t * dx, z - a[2] - t * dz) < padding;
  });
  for (const p of PARKING.filter(p => p.level === 'underground')) {
    if (!p.bounds) continue;
    const { x, z, width, depth, displayY } = p.bounds;
    const routes = [...p.entrances.map(e => e.points), ...(p.walkway ? [p.walkway] : [])];
    const k = new MeshKit(`Cutaway_${p.id}`), thickness = 2.8;
    const piece = (cx: number, cz: number, w: number, d: number, full = true) => {
      if (routes.some(route => pathNear(cx, cz, route, 12))) return;
      // Estimated P2/P3 footprints approach the east road; never turn that shared edge into a wall.
      if (Math.abs(cz) < 361 && [-348, 348].some(roadX => Math.abs(cx - roadX) < 9 + w / 2 + .5)) return;
      if (Math.abs(cx) < 351 && [-358, 358].some(roadZ => Math.abs(cz - roadZ) < 9 + d / 2 + .5)) return;
      // North/west are the far sides of the default camera. Near sides stay open for inspection.
      const top = full ? 0 : -4.8, split = full ? -1.7 : -5.25;
      k.box(upper, cx, (top + split) / 2, cz, w, top - split, d);
      k.box(lower, cx, (split + displayY) / 2, cz, w, split - displayY, d);
      k.box(seam, cx, split, cz, w + .035, .09, d + .035);
      if (full) {
        k.box(seam, cx, -4.25, cz, w + .03, .07, d + .03);
        k.box(cap, cx, .015, cz, w + .5, .16, d + .5);
      }
    };
    const pitch = 6;
    for (let dx = -width / 2 + pitch / 2; dx < width / 2; dx += pitch) {
      const w = Math.min(pitch, width / 2 - dx + pitch / 2);
      piece(x + dx, z - depth / 2 - thickness / 2 - .4, w, thickness);
      if (Math.abs(dx) > width / 2 - 24) piece(x + dx, z + depth / 2 + thickness / 2 + .4, w, thickness, false);
    }
    for (let dz = -depth / 2 + pitch / 2; dz < depth / 2; dz += pitch) {
      const d = Math.min(pitch, depth / 2 - dz + pitch / 2);
      piece(x - width / 2 - thickness / 2 - .4, z + dz, thickness, d);
      if (Math.abs(dz) > depth / 2 - 24) piece(x + width / 2 + thickness / 2 + .4, z + dz, thickness, d, false);
    }
    const group = k.finish();
    group.userData = { facilityId: p.id, teachingCutaway: true, geometryVerified: false, earthMaterialIllustrative: true, displaySurfaceY: 0, displayFloorY: displayY, source: 'transportData.ts estimated bounds and original route apertures' };
    group.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = false; o.receiveShadow = true; } });
    layer.add(group);
  }
  layer.userData = { teachingCutaway: true, geometryVerified: false, notGeologicalEvidence: true, purpose: 'Reveal underground depth without moving original parking geometry; preserve vehicle/pedestrian apertures.' };
}

export function createShiftStation(): { root: THREE.Group; layers: Record<ShiftLayer, THREE.Group>; dispose: () => void } {
  const hub = createHubModel();
  const root = hub.root;
  root.name = 'NanjingSouth_ShiftMiniature';
  const layers = { ...hub.layers, parkingCover: new THREE.Group(), surfaceParking: new THREE.Group(), shiftProps: new THREE.Group(), cutaway: new THREE.Group() };
  layers.parkingCover.name = 'parkingCover'; layers.surfaceParking.name = 'surfaceParking'; layers.shiftProps.name = 'shiftProps'; layers.cutaway.name = 'cutaway';
  root.add(layers.parkingCover, layers.surfaceParking, layers.shiftProps, layers.cutaway);
  separateP2Cover(root, layers);
  cleanRetainedResources(root, layers);
  addStationDetails(layers);
  stylize(root);
  addShiftServicePoints(layers.shiftProps);
  addUndergroundCutaways(layers.cutaway);
  root.userData = { ...root.userData, shiftLayerMeta: SHIFT_LAYER_META, style: 'Warm evidence-derived miniature, retained full hub structure',
    inspectionContract: 'Hide parkingCover for pickup/exit. Also hide surfaceParking, which contains P1 surface geometry. All layers use original world coordinates. Restore all offsets to zero before gameplay.',
    modelEvidence: 'docs/10; docs/19; docs/26; docs/27; original survey IMG_8515.jpg; aerial silhouette',
    notSurveyed: true,
  };
  let disposed = false;
  return { root, layers, dispose: () => { if (!disposed) { disposed = true; disposeModel(root); } } };
}
