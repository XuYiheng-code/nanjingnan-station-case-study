import * as T from 'three';
import { MeshKit } from '../architecture/meshKit';

const FLOOR_Y = 22.4;
const SURVEY = 'artifacts/site-survey-2026-09-28/';
const SOURCES = ['IMG_8514.jpg', 'IMG_8515.jpg', '8516-02.jpg', '8516-03.jpg', '8517-01.jpg', '8517-04.jpg', '8517-06.jpg'];
const PLATFORM_CENTERS = Array.from({ length: 13 }, (_, i) => -195 + (i + 1) * 390 / 14);
const CHECK_ZONE_CENTERS = [-195 + 4 * 390 / 14, 0, -195 + 10 * 390 / 14];

function metadata(sources: string[], evidence: string) {
  return {
    sourceFiles: sources.map(source => SURVEY + source),
    evidence,
    status: 'photo-informed form; dimensions and placement estimated, not surveyed',
    coordinateSpace: 'hub metres: X east, Y up, Z south; no additional +2.4 offset',
    estimatedFields: ['dimensions', 'spacing', 'counts', 'coordinates', 'material values', 'unseen surfaces'],
    modelFloorY: FLOOR_Y,
    navigable: false,
    realGateNumber: null,
    realGateMapping: null,
  };
}

function surface(name: string, color: string, roughness = 0.65, metalness = 0) {
  const material = new T.MeshStandardMaterial({ color, roughness, metalness });
  material.name = `Photo_${name}`;
  return material;
}

/** Generated mineral grain only; the supplied photographs are never runtime textures. */
function mineralTexture(base: [number, number, number], contrast: number, joints = false) {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  let seed = 72831;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grain = (random() - 0.5) * contrast;
      const fleck = random() > 0.965 ? -contrast * 0.85 : 0;
      const grout = joints && (x === 0 || y === 0) ? -32 : 0;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) pixels[i + c] = T.MathUtils.clamp(base[c] + grain + fleck + grout, 0, 255);
      pixels[i + 3] = 255;
    }
  }
  const texture = new T.DataTexture(pixels, size, size, T.RGBAFormat);
  texture.name = joints ? 'Photo_ProceduralGraniteTile' : 'Photo_ProceduralWarmStone';
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** Apply to WaitingSlab before the hub's material collection. Adds no geometry. */
export function applyPhotoFloorDetail(waitingSlab: T.Object3D): number {
  const targets: T.Mesh[] = [];
  waitingSlab.traverse(node => {
    if (node instanceof T.Mesh && !Array.isArray(node.material) && node.material.name === 'GraniteTile') targets.push(node);
  });
  if (!targets.length) return 0;
  const material = surface('HallGranite', '#ffffff', 0.36, 0.04);
  material.map = mineralTexture([184, 187, 183], 24, true);
  // Local coordinates retain tile scale when the entire waiting layer is exploded.
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 vPhotoFloor;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvPhotoFloor = position.xz / 1.2;',
    );
    shader.fragmentShader = 'varying vec2 vPhotoFloor;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      '#ifdef USE_MAP\nvec4 sampledDiffuseColor = texture2D(map, vPhotoFloor);\ndiffuseColor *= sampledDiffuseColor;\n#endif',
    );
  };
  material.customProgramCacheKey = () => 'photo-hall-granite-local-xz-v1';
  material.userData = metadata(['8516-03.jpg', '8517-01.jpg', '8517-06.jpg'], 'Light-grey mineral grain, fine joints and restrained polished finish; 1.2 m tile module is an estimate.');
  for (const mesh of targets) mesh.material = material;
  // The original GraniteTile is shared with other hub layers and must not be disposed here.
  return targets.length;
}

function finish(parent: T.Group, kit: MeshKit, sources: string[], evidence: string, castShadow = true) {
  const group = kit.finish();
  group.userData = metadata(sources, evidence);
  group.traverse(node => {
    if (node instanceof T.Mesh) {
      node.castShadow = castShadow;
      node.receiveShadow = true;
    }
  });
  parent.add(group);
  return group;
}

type Placement = { position: T.Vector3Tuple; rotation?: T.EulerTuple; scale?: T.Vector3Tuple };

function instances(parent: T.Group, name: string, geometry: T.BufferGeometry, material: T.Material, placements: Placement[]) {
  const mesh = new T.InstancedMesh(geometry, material, placements.length);
  mesh.name = name;
  const transform = new T.Object3D();
  placements.forEach((placement, index) => {
    transform.position.fromArray(placement.position);
    transform.rotation.set(...(placement.rotation ?? [0, 0, 0]));
    transform.scale.fromArray(placement.scale ?? [1, 1, 1]);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function roofAtEave(x: number) {
  return 2.4 + 48 - Math.max(0, Math.abs(x) - 34) * 0.082 + Math.pow(Math.abs(x) / 105.325, 12) * 1.4;
}

function storefrontIntervals(): [number, number][] {
  const ranges: [number, number][] = [];
  let start = -178;
  for (const z of PLATFORM_CENTERS) {
    const clearance = CHECK_ZONE_CENTERS.some(center => Math.abs(center - z) < 0.01) ? 10.5 : 6.5;
    if (z - clearance > start) ranges.push([start, z - clearance]);
    start = z + clearance;
  }
  if (start < 178) ranges.push([start, 178]);
  return ranges;
}

/** Absolute hub coordinates. Retain the old station-name mesh separately; see docs/26. */
export function createPhotoDetails(): { exterior: T.Group; interior: T.Group } {
  const exterior = new T.Group();
  exterior.name = 'PhotoExterior';
  const interior = new T.Group();
  interior.name = 'PhotoWaitingDetails';
  exterior.userData = metadata(SOURCES.slice(0, 2), 'South-entry column cladding, layered brackets, horizontal facade panels and deep coffered soffit.');
  exterior.userData.replaces = ['facade (retain facade_StationName first)'];
  interior.userData = metadata(SOURCES.slice(2), 'Side galleries, commercial frontage, circular ventilation outlets, ribbed ceiling and small grouped luminaires.');
  interior.userData.replaces = ['interior-ceiling'];

  const stone = surface('WarmStone', '#ffffff', 0.72);
  stone.map = mineralTexture([201, 178, 145], 11);
  const warmPanel = surface('WarmPanel', '#b49a72', 0.62, 0.12);
  const copperPanel = surface('MutedCopperPanel', '#ab8268', 0.67, 0.1);
  const palePanel = surface('PalePanel', '#c5b498', 0.68, 0.08);
  const dark = surface('DeepRecess', '#293234', 0.78, 0.08);
  const glass = surface('DarkGlazing', '#364a50', 0.22, 0.42);
  const metal = surface('BrushedMetal', '#919a99', 0.42, 0.58);
  const white = surface('HallStone', '#d8d9d3', 0.6, 0.06);
  const ceiling = surface('CeilingPanels', '#d8dcd8', 0.46, 0.23);
  ceiling.emissive.set('#b7bdb9');
  ceiling.emissiveIntensity = 0.12;
  // MeshKit bakes local metre coordinates. Filter before fract, and fade subpixel seams.
  ceiling.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 vPhotoCeilingLocal;\nvarying float vPhotoCeilingUnderside;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvPhotoCeilingLocal = position;\nvPhotoCeilingUnderside = step(0.5, -normal.y);',
    );
    shader.fragmentShader = 'varying vec3 vPhotoCeilingLocal;\nvarying float vPhotoCeilingUnderside;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float photoAbsX = abs(vPhotoCeilingLocal.x);
      float photoSideBand = step(35.0, photoAbsX);
      float photoInnerBand = step(22.01, photoAbsX) * (1.0 - step(31.95, photoAbsX))
        * (1.0 - step(37.6, vPhotoCeilingLocal.y));
      float photoPeriod = mix(3.0, 1.5, photoSideBand);
      float photoSeamWidth = mix(0.05, 0.055, photoSideBand);
      float photoFootprint = max(fwidth(vPhotoCeilingLocal.z), 0.0001);
      float photoSeamDistance = abs(fract(vPhotoCeilingLocal.z / photoPeriod + 0.5) - 0.5) * photoPeriod;
      float photoCoverage = clamp((0.5 * photoSeamWidth + 0.5 * photoFootprint - photoSeamDistance) / photoFootprint, 0.0, 1.0);
      float photoResolved = smoothstep(0.5, 1.5, photoSeamWidth / photoFootprint);
      float photoSeam = photoCoverage * photoResolved * max(photoSideBand, photoInnerBand) * vPhotoCeilingUnderside;
      diffuseColor.rgb *= 1.0 - 0.28 * photoSeam;`,
    );
  };
  ceiling.customProgramCacheKey = () => 'photo-ceiling-filtered-local-seams-v1';
  ceiling.userData.surfaceDetail = 'Local-coordinate 1.5 m side / 3 m inner seams; fwidth coverage, subpixel fade; no overlay geometry.';
  const rib = surface('CeilingRibs', '#a7b1af', 0.55, 0.3);
  const trim = surface('ChampagneTrim', '#b9b096', 0.43, 0.4);
  const lamp = surface('LampDiffuser', '#f5f3e8', 0.38);
  lamp.emissive.set('#fff4dc');
  lamp.emissiveIntensity = 0.65;
  const skylight = surface('CofferDiffuser', '#dce6e3', 0.42, 0.08);
  skylight.emissive.set('#cddfdb');
  skylight.emissiveIntensity = 0.24;
  const railGlass = surface('BalustradeGlass', '#b6cacc', 0.22, 0.12);
  railGlass.transparent = true;
  railGlass.opacity = 0.26;
  railGlass.depthWrite = false;

  const facade = new MeshKit('PhotoFacadeShell');
  // Separate wall courses, not a panel overlay on the previous facade.
  for (let row = 0; row < 14; row++) {
    const y = FLOOR_Y + row * 1.7;
    for (let bay = 0; bay < 26; bay++) {
      const x = -75 + bay * 6;
      const isDoor = row < 4 && [-60, -30, 0, 30, 60].some(center => Math.abs(center - x) < 6.1);
      if (isDoor) continue;
      const panel = row % 3 === 1 ? copperPanel : row % 3 === 2 ? palePanel : warmPanel;
      facade.box(panel, x, y + 0.52, 208.62, 5.94, 1.0, 0.28);
      facade.box(glass, x, y + 1.37, 208.42, 5.94, 0.62, 0.16);
    }
  }
  for (let x = -78; x <= 78; x += 6) facade.box(metal, x, 34.35, 208.87, 0.1, 23.9, 0.22);
  for (const x of [-60, -30, 0, 30, 60]) {
    facade.box(dark, x, 29.1, 208.58, 12, 0.28, 0.48);
    for (const dx of [-5.9, 5.9]) facade.box(metal, x + dx, 25.65, 208.65, 0.16, 6.5, 0.25);
    // Portals stay physically open; there is no inferred real entrance numbering.
    facade.box(glass, x, 28.2, 208.42, 11.7, 1.25, 0.16);
  }
  for (const x of [-78, 78]) {
    const top = roofAtEave(x) - 0.25;
    facade.box(glass, x, (FLOOR_Y + top) / 2, 0, 0.24, top - FLOOR_Y, 416.7);
    for (let z = -202.5; z <= 202.5; z += 9) facade.box(metal, x, (FLOOR_Y + top) / 2, z, 0.46, top - FLOOR_Y, 0.16);
    for (const y of [22.5, 29.4, 36.4, 43.4, top - 0.1]) facade.box(metal, x, y, 0, 0.44, 0.14, 416.7);
  }
  finish(exterior, facade, ['IMG_8515.jpg'], 'South face alternating horizontal warm panels and recessed dark glazing; side walls retain the previous main-building envelope. Portal positions remain schematic.');

  const north = new MeshKit('PhotoNorthFacadeContext');
  for (let x = -75; x <= 75; x += 6) {
    const top = Math.min(47.4, roofAtEave(Math.abs(x) + 3) - 0.25);
    north.box(glass, x, (FLOOR_Y + top) / 2, -208.5, 6, top - FLOOR_Y, 0.24);
  }
  for (const x of [-59, -30, 30, 59]) {
    const top = Math.min(48.4, roofAtEave(Math.abs(x) + 11.5) - 0.25);
    north.box(warmPanel, x, (FLOOR_Y + top) / 2, -209.05, 23, top - FLOOR_Y, 0.8);
    for (let y = 24; y < top - 0.1; y += 1.7) north.box(dark, x, y, -209.48, 22.9, 0.035, 0.04);
  }
  for (const x of [-73, -44, -15, 15, 44, 73]) north.box(warmPanel, x, 34.4, -209.9, 1.7, 24, 2);
  finish(exterior, north, [], 'Legacy north facade envelope retained as an estimate, not newly validated by south-entry photographs. LowerNorthEntrance remains separate.');

  const northBrackets = new MeshKit('PhotoNorthEaveBrackets');
  for (const x of [-73, -44, -15, 15, 44, 73]) {
    const top = roofAtEave(Math.abs(x) + 5.7) - 0.42;
    for (let level = 0; level < 6; level++) {
      const width = 3.2 + level * 1.55;
      const depth = 4 + level * 1.35;
      const y = top - (5 - level) * 0.7 - 0.56;
      for (const edge of [-1, 1]) {
        northBrackets.box(warmPanel, x + edge * (width / 2 - 0.4), y, -211.5, width > 4 ? 0.8 : 0.6, 0.55, depth);
        northBrackets.box(warmPanel, x, y + 0.28, -211.5 + edge * (depth / 2 - 0.4), width, 0.55, 0.8);
      }
    }
  }
  const northBracketGroup = finish(exterior, northBrackets, [], 'Six north-side layered bracket groups retained from architecture/stationModel.ts; heights fitted beneath the unchanged roof. Not validated by this south-side survey.');
  northBracketGroup.userData.sourceFiles = ['src/architecture/stationModel.ts', 'docs/10-exterior-evidence.md'];
  northBracketGroup.userData.sourceType = 'legacy-model-reference';

  const columns = new MeshKit('PhotoSouthColumnCladding');
  const brackets = new MeshKit('PhotoSouthEaveBrackets');
  const columnXs = [-73, -52, -31, -10, 10, 31, 52, 73];
  for (const x of columnXs) {
    const top = roofAtEave(x) - 3.45;
    const claddingTop = top - 0.8;
    const height = claddingTop - FLOOR_Y;
    const radius = 1.72;
    // A recessed core must stay well inside the faceted cladding even at distant depth precision.
    columns.add(new T.CylinderGeometry(radius - 0.2, radius - 0.2, top - FLOOR_Y, 48), dark, [x, (FLOOR_Y + top) / 2, 213.7]);
    // Genuine open seams expose the darker core instead of z-fighting decals.
    for (let course = 0; course < 6; course++) {
      for (let segment = 0; segment < 4; segment++) {
        const thetaStart = segment * Math.PI / 2 + 0.034;
        const cylinder = new T.CylinderGeometry(radius, radius, height / 6 - 0.035, 12, 1, true, thetaStart, Math.PI / 2 - 0.068);
        columns.add(cylinder, stone, [x, FLOOR_Y + (course + 0.5) * height / 6, 213.7]);
      }
    }
    columns.add(new T.CylinderGeometry(1.75, 1.78, 0.28, 40), metal, [x, FLOOR_Y + 0.14, 213.7]);
    for (let step = 0; step < 4; step++) {
      const width = 4.1 + step * 1.45;
      const depth = 4.6 + step * 1.7;
      const y = top + 0.2 + step * 0.75;
      brackets.box(warmPanel, x, y, 213.7, width, 0.52, depth);
      if (step < 3) {
        for (const dx of [-1, 1]) brackets.box(copperPanel, x + dx * (width / 2 - 0.42), y + 0.57, 213.7, 0.65, 0.62, depth - 0.8);
      }
    }
  }
  const columnGroup = finish(exterior, columns, ['IMG_8515.jpg'], 'Large warm cylindrical cladding with dark vertical reveals, horizontal course joints and a recessed upper neck. Eight locations inherit the prior south-column convention, not photo measurement.');
  columnGroup.userData.claddingRadius = 1.72;
  columnGroup.userData.coreRadius = 1.52;
  columnGroup.userData.minimumRadialClearance = 1.72 * Math.cos((Math.PI / 2 - 0.068) / 24) - 1.52;
  finish(exterior, brackets, ['IMG_8515.jpg', 'IMG_8514.jpg'], 'Stacked projecting eave members abstract the visible construction; no claim about timber joinery or structural sizing.');

  const soffit = new MeshKit('PhotoSouthSoffit');
  const eaveLights: Placement[] = [];
  for (let x = -102; x < 103; x += 3) {
    const y = roofAtEave(x) - 0.42;
    const tilt = Math.atan2(roofAtEave(x + 1.5) - roofAtEave(x - 1.5), 3);
    for (let z = 210; z < 225; z += 2.5) {
      if (z < 219 && columnXs.some(cx => Math.abs(x - cx) < 5.7)) continue;
      soffit.add(new T.BoxGeometry(2.96, 0.16, 2.46), palePanel, [x, y, z], [0, 0, tilt]);
      if (z > 222 && x % 9 === 0) eaveLights.push({ position: [x, y - 0.11, z], scale: [0.22, 0.055, 0.22] });
    }
  }
  for (let x = -76; x <= 76; x += 0.9) {
    soffit.box(warmPanel, x, roofAtEave(x) - 0.7, 209.2, 0.11, 0.22, 1.15);
  }
  const soffitGroup = finish(exterior, soffit, ['IMG_8515.jpg'], 'Deep soffit panel modules and open bracket pockets; lining sits below the retained roof rather than duplicating its surface.', false);
  instances(soffitGroup, 'PhotoEaveDownlights', new T.BoxGeometry(1, 1, 1), lamp, eaveLights);

  const gallery = new MeshKit('PhotoHallSideGalleries');
  const storefronts = new MeshKit('PhotoHallCommercialFronts');
  const rails = new MeshKit('PhotoHallGalleryBalustrades');
  for (const side of [-1, 1]) {
    gallery.box(white, side * 72.2, 29.55, 0, 10.8, 0.44, 356);
    gallery.box(white, side * 67.0, 28.96, 0, 0.65, 1.35, 356);
    gallery.box(metal, side * 66.62, 28.28, 0, 0.12, 0.12, 356);
    gallery.box(trim, side * 66.62, 29.67, 0, 0.12, 0.12, 356);
    rails.box(railGlass, side * 66.95, 30.38, 0, 0.07, 1.18, 356);
    rails.box(metal, side * 66.95, 31.01, 0, 0.1, 0.08, 356);
    for (let z = -177; z <= 177; z += 6) rails.box(metal, side * 66.95, 30.35, z, 0.12, 1.31, 0.09);
    for (const [start, end] of storefrontIntervals()) {
      const span = end - start;
      if (span < 2) continue;
      const z = (start + end) / 2;
      storefronts.box(white, side * 72.25, 22.67, z, 10.3, 0.54, span);
      storefronts.box(dark, side * 67.18, 25.55, z, 0.24, 4.95, span);
      storefronts.box(glass, side * 67.0, 25.18, z, 0.1, 3.72, span - 0.42);
      storefronts.box(palePanel, side * 66.84, 27.55, z, 0.32, 0.75, span);
      storefronts.box(lamp, side * 66.64, 27.12, z, 0.06, 0.065, span - 0.5);
      for (let zz = start + 0.12; zz < end; zz += 3.2) storefronts.box(metal, side * 66.82, 25.22, zz, 0.18, 3.9, 0.075);
      for (const dz of [-span / 2 + 0.18, span / 2 - 0.18]) storefronts.box(white, side * 67.0, 25.05, z + dz, 0.6, 5.3, 0.36);
    }
  }
  const galleryGroup = finish(interior, gallery, ['8517-01.jpg', '8517-04.jpg'], 'Continuous side mezzanine fascia over commercial frontage; its exact footprint, floor height and accessibility are unknown.');
  galleryGroup.userData.publiclyAccessibleMezzanine = null;
  const shopGroup = finish(interior, storefronts, ['8517-01.jpg', '8517-06.jpg'], 'Generic shopfront modules with no copied brands, advertisements or gate assignments. Gaps protect existing schematic stair and check-in corridors.');
  shopGroup.userData.clearanceIntervals = PLATFORM_CENTERS.map(z => ({ z, halfWidth: CHECK_ZONE_CENTERS.some(c => Math.abs(c - z) < 0.01) ? 10.5 : 6.5 }));
  finish(interior, rails, ['8517-01.jpg'], 'Light transparent balustrade above the side frontage; spacing is estimated.', false);

  const clerestory = new MeshKit('PhotoHallClerestory');
  const highWindow = surface('ClerestoryDaylight', '#c4d1d0', 0.4, 0.08);
  highWindow.emissive.set('#b5c8c8');
  highWindow.emissiveIntensity = 0.22;
  for (const side of [-1, 1]) {
    for (let z = -195; z <= 195; z += 6) {
      clerestory.box(highWindow, side * 77.45, 34.68, z, 0.08, 2.92, 5.88);
      clerestory.box(metal, side * 77.37, 34.68, z - 2.96, 0.1, 2.98, 0.1);
    }
    for (const y of [33.2, 36.16]) clerestory.box(metal, side * 77.37, y, 0, 0.1, 0.08, 396);
  }
  finish(interior, clerestory, ['8517-01.jpg', '8517-04.jpg'], 'Light upper side windows seen above the frontage. Interior reveals are separated from the dark exterior curtain wall; brightness is a material approximation, not a lighting simulation.', false);

  const vents = new T.Group();
  vents.name = 'PhotoHallCircularVents';
  vents.userData = metadata(['8517-01.jpg', '8517-04.jpg'], 'Repeated circular air outlets in the side fascia, without assigning an HVAC engineering specification.');
  const rims: Placement[] = [], throats: Placement[] = [], bars: Placement[] = [];
  for (const side of [-1, 1]) {
    for (let z = -175.5; z <= 175.5; z += 2.7) {
      rims.push({ position: [side * 66.61, 28.99, z], rotation: [0, -side * Math.PI / 2, 0] });
      throats.push({ position: [side * 66.64, 28.99, z], rotation: [0, -side * Math.PI / 2, 0] });
      for (const dy of [-0.1, 0, 0.1]) bars.push({ position: [side * 66.575, 28.99 + dy, z], scale: [0.025, 0.018, dy === 0 ? 0.36 : 0.31] });
    }
  }
  instances(vents, 'PhotoVentRims', new T.RingGeometry(0.205, 0.3, 24), metal, rims);
  instances(vents, 'PhotoVentThroats', new T.CircleGeometry(0.205, 24), dark, throats);
  instances(vents, 'PhotoVentLouvres', new T.BoxGeometry(1, 1, 1), metal, bars);
  interior.add(vents);

  const lining = new MeshKit('PhotoHallCeiling');
  const detail = new MeshKit('PhotoHallCeilingRibs');
  const lights: Placement[] = [];
  for (const side of [-1, 1]) {
    lining.box(ceiling, side * 55, 36.45, 0, 46, 0.3, 396);
    lining.box(ceiling, side * 33.5, 36.9, 0, 3, 1.1, 396);
    detail.box(trim, side * 31.94, 36.9, 0, 0.1, 1.08, 396);
    for (const x of [41, 52, 63, 74]) detail.box(rib, side * x, 36.25, 0, 0.06, 0.065, 396);
    for (let z = -189; z <= 189; z += 9) {
      for (const x of [43, 59, 72]) {
        for (const dx of [-0.28, 0, 0.28]) lights.push({ position: [side * x + dx, 36.21, z], scale: [0.13, 0.035, 0.3] });
      }
    }
  }
  for (const x of [-27, 27]) lining.box(ceiling, x, 37.4, 0, 10, 0.24, 396);
  let previousEnd = -198;
  for (const z of [-112, 0, 112]) {
    const start = z - 36;
    lining.box(ceiling, 0, 37.4, (previousEnd + start) / 2, 44, 0.24, start - previousEnd);
    previousEnd = z + 36;
    for (let step = 0; step < 5; step++) {
      const width = 44 - step * 4;
      const depth = 72 - step * 5;
      const y = 37.4 + step;
      for (const edge of [-1, 1]) {
        lining.box(ceiling, edge * (width / 2 - 1), y, z, 2, 0.22, depth);
        lining.box(ceiling, 0, y, z + edge * (depth / 2 - 1.25), width - 4, 0.22, 2.5);
        detail.box(trim, edge * (width / 2 - 0.07), y + 0.43, z, 0.1, 0.84, depth);
        detail.box(trim, 0, y + 0.43, z + edge * (depth / 2 - 0.07), width - 0.2, 0.84, 0.1);
      }
    }
    lining.box(skylight, 0, 42.38, z, 24, 0.12, 47);
    for (let x = -11.5; x <= 11.5; x += 1) detail.box(trim, x, 42.13, z, 0.08, 0.36, 47);
    for (let dz = -22; dz <= 22; dz += 2) detail.box(rib, 0, 42.08, z + dz, 24, 0.3, 0.07);
  }
  lining.box(ceiling, 0, 37.4, (previousEnd + 198) / 2, 44, 0.24, 198 - previousEnd);
  for (let z = -189; z <= 189; z += 9) {
    for (const x of [-27, 27]) {
      for (const dx of [-0.28, 0, 0.28]) lights.push({ position: [x + dx, 37.19, z], scale: [0.13, 0.035, 0.3] });
    }
  }
  finish(interior, lining, ['8516-03.jpg', '8517-04.jpg'], 'Silver-grey stepped coffers and side lining with derivative-filtered panel seams; three centers inherit the previous design-reference scheme, not full counts measured from this clip.');
  finish(interior, detail, ['8517-04.jpg'], 'Longitudinal framework and gridded coffer daylight diffusers; dense lining seams are shaded rather than overlaid as thin geometry. Dimensions remain estimates.', false);
  const lightGroup = new T.Group();
  lightGroup.name = 'PhotoHallLuminaires';
  lightGroup.userData = metadata(['8516-02.jpg', '8517-04.jpg'], 'Small clustered ceiling luminaires; emissive surfaces only, no added real-time lights.');
  instances(lightGroup, 'PhotoHallLampClusters', new T.BoxGeometry(1, 1, 1), lamp, lights);
  interior.add(lightGroup);

  for (const group of [exterior, interior]) {
    group.updateMatrixWorld(true);
    let draws = 0, triangles = 0;
    group.traverse(node => {
      if (!(node instanceof T.Mesh)) return;
      draws++;
      const multiplicity = node instanceof T.InstancedMesh ? node.count : 1;
      triangles += ((node.geometry.index?.count ?? node.geometry.getAttribute('position').count) / 3) * multiplicity;
    });
    group.userData.geometryBudget = { meshes: draws, submittedTriangles: triangles, measuredInBrowser: false };
  }
  return { exterior, interior };
}
