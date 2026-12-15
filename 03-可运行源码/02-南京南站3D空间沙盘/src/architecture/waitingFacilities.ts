import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MeshKit } from './meshKit';

const SOURCE = 'https://www.nra.gov.cn/ztzl/hy/gsgt/zgtl/gtcz/201602/t20160216_146051.shtml';
const PHOTO = 'https://commons.wikimedia.org/wiki/File:南京南站候车大厅20200911_01.jpg';

function surface(name: string, color: string, roughness: number, metalness = 0) {
  const material = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  material.name = name;
  return material;
}

function signMaterial(title: string, subtitle: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Waiting facility signs require a 2D canvas context');
  ctx.fillStyle = '#142c34';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 86px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(title, 768, 114, 1400);
  ctx.font = '48px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(subtitle, 768, 216, 1400);
  ctx.fillStyle = '#e4cd8f';
  ctx.font = '500 48px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('布局示意', 768, 310);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map: texture });
  material.name = `sign-${subtitle.toLowerCase().replaceAll(' ', '-')}`;
  return material;
}

/** Coordinates and equipment designs are schematic, not current station assignments. */
export function createWaitingFacilities(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'waiting-facilities';
  const metadata = {
    sourceUrl: SOURCE,
    sourceUrls: [SOURCE, PHOTO],
    evidence: 'docs/11 S1/S2/S5 support ticket checking and lateral check-in areas only; equipment designs and positions are illustrative.',
    sourceDate: '2014-04-21 (NRA); 2020-09-11 (photo)',
    status: 'schematic facilities; not surveyed or a navigation model',
    estimatedFields: ['all coordinates', 'floor y=20', 'equipment dimensions and count', 'queue arrangement', 'sign locations and design', 'materials', 'gate operating state'],
    modelFloorY: 20,
    elevationDatum: 'integration convention, not real elevation',
    navigable: false,
    realGateNumber: null,
    realTrainAssignment: null,
    label: '布局示意',
  };
  root.userData = { ...metadata, clearCentralCorridorX: [-12, 12] };
  const steel = surface('brushed-stainless', '#b8c3c5', 0.38, 0.76);
  const dark = surface('reader-and-screen-housing', '#243339', 0.52, 0.2);
  const stone = surface('service-counter', '#d9dcda', 0.65);
  const belt = surface('queue-belt', '#355565', 0.9);
  const glass = new THREE.MeshPhysicalMaterial({ color: '#bbdde0', roughness: 0.13, metalness: 0, transparent: true, opacity: 0.42, depthWrite: false });
  glass.name = 'glass-wings';
  const ticketSign = signMaterial('检票', 'Ticket check');
  const assistedSign = signMaterial('人工服务', 'Assisted');
  const guideSign = signMaterial('检票 / Ticket check', '人工服务 / Assisted');

  for (const side of [-1, 1]) {
    for (const z of [-195 + 4 * 390 / 14, 0, -195 + 10 * 390 / 14]) {
      const kit = new MeshKit(`waiting-check-zone-${side < 0 ? 'west' : 'east'}-${z < 0 ? 'north' : z > 0 ? 'south' : 'middle'}-schematic`);
      const box = (m: THREE.Material, x: number, y: number, dz: number, w: number, h: number, d: number) => kit.box(m, x, y, dz, w, h, d);
      // Local -Z is the queue approach; the group rotates it toward the central aisle.
      for (let i = 0; i < 6; i++) {
        const x = -4.5 + i * 1.5;
        kit.add(new RoundedBoxGeometry(0.38, 1.02, 1.8, 2, 0.07), steel, [x, 0.56, 0]);
        box(dark, x, 0.06, 0, 0.34, 0.12, 1.68);
        box(dark, x, 1.086, -0.48, 0.29, 0.035, 0.42);
        box(steel, x, 1.11, -0.46, 0.22, 0.018, 0.29);
        box(dark, x, 1.124, -0.46, 0.15, 0.012, 0.2);
        // Nested outlines indicate a generic document reader without invented data.
        box(steel, x, 1.132, -0.46, 0.11, 0.008, 0.15);
        box(dark, x, 1.138, -0.46, 0.085, 0.006, 0.12);
        kit.pole(steel, x, 1.22, 0.35, 0.045, 0.28);
        box(dark, x, 1.44, 0.35, 0.42, 0.28, 0.07);
        kit.add(new THREE.PlaneGeometry(0.39, 0.098), ticketSign, [x, 1.44, 0.309], [0, Math.PI, 0]);
        if (i < 5) {
          box(glass, x + 0.45, 0.69, 0.05, 0.52, 0.85, 0.028);
          box(glass, x + 1.05, 0.69, 0.05, 0.52, 0.85, 0.028);
          kit.pole(steel, x + 0.22, 0.7, 0.05, 0.035, 0.9);
          kit.pole(steel, x + 1.28, 0.7, 0.05, 0.035, 0.9);
        }
      }

      for (const x of [-4.5, -1.5, 1.5, 4.5]) {
        for (const dz of [-6, -3.7, -1.4]) {
          kit.pole(steel, x, 0.055, dz, 0.19, 0.11);
          kit.pole(steel, x, 0.53, dz, 0.045, 1);
          kit.pole(dark, x, 1.02, dz, 0.073, 0.13);
        }
        box(belt, x, 1.015, -3.7, 0.028, 0.1, 4.6);
      }
      // Two-sided signs use separate front faces so the lettering is never mirrored.
      function panel(m: THREE.Material, x: number, y: number, dz: number, width: number) {
        const height = width / 6;
        box(dark, x, y, dz, width + 0.12, height + 0.12, 0.16);
        kit.add(new THREE.PlaneGeometry(width, height), m, [x, y, dz - 0.086], [0, Math.PI, 0]);
        kit.add(new THREE.PlaneGeometry(width, height), m, [x, y, dz + 0.086]);
      }
      for (const x of [-5.1, 5.1]) kit.pole(steel, x, 1.7, 0.6, 0.07, 3.4);
      panel(ticketSign, 0, 3.6, 0.6, 10.5);

      kit.add(new RoundedBoxGeometry(2, 0.92, 1.05, 2, 0.06), stone, [6.7, 0.46, 0]);
      box(dark, 6.7, 0.95, 0, 2.12, 0.09, 1.15);
      box(steel, 6.7, 0.08, 0, 1.85, 0.16, 0.88);
      box(dark, 6.9, 1.2, 0.1, 0.5, 0.38, 0.07);
      kit.pole(steel, 7.9, 1.65, 0.5, 0.06, 3.3);
      panel(assistedSign, 6.7, 2.85, 0.5, 2.5);
      kit.pole(steel, 5.35, 0.55, 0, 0.055, 1.1);
      box(glass, 5.55, 0.7, 0.2, 0.04, 0.8, 0.8);
      kit.pole(steel, -6.2, 1.75, -4.8, 0.07, 3.5);
      panel(guideSign, -6.2, 3.5, -4.8, 2.7);

      const zone = kit.finish();
      zone.position.set(side * 62, 20, z);
      zone.rotation.y = side * Math.PI / 2;
      zone.traverse(node => {
        node.userData = { ...metadata, zoneId: zone.name, zoneCenter: [side * 62, 20, z], coordinateSpace: 'geometry local to named zone; world floor y=20' };
        if (node instanceof THREE.Mesh && (node.material === glass || node.material instanceof THREE.MeshBasicMaterial)) node.castShadow = false;
      });
      root.add(zone);
    }
  }
  return root;
}
