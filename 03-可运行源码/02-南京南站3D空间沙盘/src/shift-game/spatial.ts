import type { Vector3Tuple } from 'three';

/** All points are illustrative hub metres: X east, Y up, Z south. */
export const SHIFT_LOCATIONS: Record<'overview'|'pickup'|'exit'|'road', {
  title: string; position: Vector3Tuple; camera: Vector3Tuple; target: Vector3Tuple;
  zoom?: number; source: string; accuracy: string;
}> = {
  overview: {
    title: '南京南站 · 当班全景', position: [0, 52, 209],
    camera: [780, 620, 950], target: [55, 5, 0], zoom: 1,
    source: 'docs/10-exterior-evidence.md；docs/26-实拍建模校核.md',
    accuracy: '站房长宽、屋盖尺度和层次有资料依据；道路、雨棚与场区几何为重建估计。',
  },
  pickup: {
    title: 'P2 · 地下接人区', position: [480, -6.12, 72.5],
    camera: [555, 72, 159], target: [467, -5.3, 74], zoom: 1,
    source: 'transportData.ts · P2；docs/19-parking-evidence-2026-09-26.md',
    accuracy: '地下、东侧与共用入口关系有依据；库体、接人点及展示标高均为示意。',
  },
  exit: {
    title: 'P2 · 出库坡道', position: [369, -6.12, -10],
    camera: [472, 74, 63], target: [376, -2.8, -30], zoom: 1,
    source: 'transportData.ts · p2-exit；docs/19-parking-evidence-2026-09-26.md',
    accuracy: 'P2独立驶离关系有依据；出口门位、坡道曲率和现行交通组织待核。',
  },
  road: {
    title: '六朝路 · 外围道路', position: [348, .12, -92],
    camera: [533, 131, 23], target: [350, 0, -69], zoom: 1,
    source: 'transportData.ts；docs/27-位置核验台账.md · roads',
    accuracy: '六朝路在站东侧；情景点位和道路接口为教学示意，不表示权限边界。',
  },
};

/** The team starts inside P2; it never teleports from a surface plaza. */
export const TEAM_BASE: Vector3Tuple = [358, -6.16, 0];
export const TEAM_PATHS: Record<'pickup'|'exit', Vector3Tuple[]> = {
  pickup: [TEAM_BASE, [360, -6.16, 0], [360, -6.16, 66], [474, -6.16, 66], [474, -6.16, 72.5]],
  exit: [TEAM_BASE, [360, -6.16, 0], [360, -6.16, -9]],
};

export const VEHICLE_PATHS: Record<'pickup'|'exit'|'road', Vector3Tuple[]> = {
  pickup: [[490, -6.14, 135], [480, -6.22, 128], [480, -6.22, 72.5]],
  exit: [[480, -6.22, 72.5], [384, -6.22, 72.5], [384, -6.22, -10], [369, -6.14, -10]],
  road: [[348, .12, -208], [348, .12, -150], [348, .12, -92], [348, .12, -20], [348, .12, 80]],
};
