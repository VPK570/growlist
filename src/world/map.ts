/** Where everything stands. x is right, z is towards the camera, 1 unit is about half a metre of toy-scale farm. */
import type { PlotId } from '../engine/types';
export type P2 = [number, number];
export const RX = 22, RZ = 18;

export const FIELD = { x: 4, z: 0, w: 15, d: 10 };
export const HOUSE: P2 = [-11, -9.2];
export const KOLAM: P2 = [-10.6, -1.2];
export const KOLAM_R = 2.7;
export const BANYAN: P2 = [-14, 8.2];
export const WELL: P2 = [14.2, -9.2];
export const NURSERY = { x: 15.4, z: -1.2, w: 3.2, d: 4.6 };
export const FLOOR: P2 = [14.6, 8.2];
export const FLOOR_R = 3.1;
export const POND = { x: 1.2, z: 11.2, rx: 4.4, rz: 2.5 };
export const SHED: P2 = [1.6, -11];
export const BELL: P2 = [-6.6, 9.6];
export const HORSES: P2 = [-9.2, 13.2];
export const TULASI: P2 = [-6.3, -3.4];
/** The signboard by the path: its post, and the middle and turn of the side with the writing. */
export const SIGN: { at: P2; face: [number, number, number]; turn: [number, number, number] } = { at: [-4.4, 5.9], face: [-4.38, 1.22, 5.995], turn: [0, 0.25, 0.03] };
export const LAND = { x: 37.5, z: 1.5, r: 9.5 };
export const BRIDGE: [P2, P2] = [[20.2, 2.6], [29.4, 2.2]];
export const LANTERNS: P2[] = [[-14.2, -4.4], [-16.2, 0.4], [-16.4, 4.6]];

/** Where ornamental plants go. The ones by the house stand clear of the paths, the kolam and the lamps. */
export const PLOTS_AT: Record<PlotId, P2> = {
  stepsLeft: [-13, -4.5], stepsRight: [-8.9, -4.2], sideWall: [-6, -8.7], tulasi: [-7.1, -1.9], yardEdge: [-14.7, -1.6], yardCorner: [-13.7, 2.1],
  pondLeft: [-1.9, 11.4], pondRight: [4.4, 11.3], pondFar: [2, 9.7], pondFront: [-0.6, 12.7],
};

export const PATHS: { pts: P2[]; w: number }[] = [
  { w: 1.15, pts: [[-11, -4.6], [-10.6, 2], [-9.8, 5.2], [-6.4, 7.2], [-1.5, 7.6], [4, 7.4], [9.6, 7.2], [12.4, 7.6]] },
  { w: 0.95, pts: [[-8.6, -4.6], [-5.2, -6.6], [1.5, -7.3], [8, -7.1], [12.6, -7.8]] },
  { w: 0.85, pts: [[-5.1, -6.4], [-5, 0], [-5.4, 6.8]] },
  { w: 0.85, pts: [[13, 7.2], [13.1, 2.2], [13, -4], [13.4, -7.2]] },
  { w: 0.85, pts: [[-9.6, 5.4], [-12, 7.2]] },
  { w: 0.8, pts: [[-6.4, 7.2], [-7.6, 10.4], [-8.8, 11.9]] },
  { w: 0.85, pts: [[13.1, 2.6], [17, 3], [20.4, 2.6]] },
];

const seg = (x: number, z: number, a: P2, b: P2) => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};
export const hyp = (x: number, z: number, p: P2) => Math.hypot(x - p[0], z - p[1]);
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const pathDist = (x: number, z: number) => {
  let d = 99;
  for (const p of PATHS) for (let i = 1; i < p.pts.length; i++) d = Math.min(d, seg(x, z, p.pts[i - 1], p.pts[i]) - p.w * 0.5);
  return d;
};
/** 0 at the centre, 1 at the rim. */
export function rim(x: number, z: number) {
  const a = Math.atan2(z / RZ, x / RX);
  const wob = 1 + 0.022 * Math.sin(a * 5 + 1) + 0.016 * Math.sin(a * 9 + 2.4) + 0.01 * Math.sin(a * 17);
  return Math.pow(Math.pow(Math.abs(x) / RX, 3) + Math.pow(Math.abs(z) / RZ, 3), 1 / 3) / wob;
}
export const pondDist = (x: number, z: number) => Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz);
export const inField = (x: number, z: number, m = 0) => Math.abs(x - FIELD.x) < FIELD.w / 2 + m && Math.abs(z - FIELD.z) < FIELD.d / 2 + m;
export const inNursery = (x: number, z: number, m = 0) => Math.abs(x - NURSERY.x) < NURSERY.w / 2 + m && Math.abs(z - NURSERY.z) < NURSERY.d / 2 + m;
export const inHouse = (x: number, z: number, m = 0) => Math.abs(x - HOUSE[0]) < 4.3 + m && z > HOUSE[1] - 3 - m && z < HOUSE[1] + 4.1 + m;

export function groundY(x: number, z: number) {
  if (Math.hypot(x - LAND.x, z - LAND.z) < LAND.r) return 0.12 + 0.5 * (1 - ss(0, 6, Math.hypot(x - LAND.x - 1.5, z - LAND.z + 2)));
  if (x > 20 && x < 30 && Math.abs(z - 2.4) < 1.6 && rim(x, z) > 0.95) { const t = (x - 20.2) / 9.2; return 0.22 + Math.sin(Math.PI * Math.max(0, Math.min(1, t))) * 0.75; }
  let y = 0.75 * (1 - ss(1.5, 7, hyp(x, z, BANYAN)));
  y += 0.9 * (1 - ss(0, 6.5, Math.hypot(x + 18, z + 12.5)));
  y += 0.5 * (1 - ss(0, 5, Math.hypot(x - 18.5, z + 12)));
  y += 0.35 * (1 - ss(0, 5, Math.hypot(x - 17.5, z - 13)));
  y += 0.06 * (Math.sin(x * 0.9 + 1) * Math.cos(z * 0.8)) * ss(0, 1.6, pathDist(x, z));
  const pd = pondDist(x, z);
  y -= 0.95 * (1 - ss(0.45, 1.12, pd));
  return y;
}

/** Things the farmer cannot walk through: [x, z, radius]. */
export const BLOCKS: [number, number, number][] = [
  [HOUSE[0], HOUSE[1], 3.6], [HOUSE[0] - 2.6, HOUSE[1] + 0.6, 2.9], [HOUSE[0] + 2.6, HOUSE[1] + 0.6, 2.9],
  [BANYAN[0], BANYAN[1], 2.15], [WELL[0], WELL[1], 1.6], [SHED[0], SHED[1] - 0.4, 2.6], [TULASI[0], TULASI[1], 0.75],
  [SIGN.at[0], SIGN.at[1], 0.45], [BELL[0], BELL[1], 0.9], [HORSES[0], HORSES[1], 1.7], [POND.x - 1.8, POND.z, 2.3], [POND.x + 1.8, POND.z, 2.3], [POND.x, POND.z, 2.4],
  ...Object.values(PLOTS_AT).slice(0, 6).map(([x, z]): [number, number, number] => [x, z, 0.6]),
];
export const PALMS: [number, number, number, number][] = [
  // x, z, height, lean direction
  [-18.6, -9.6, 7.4, 2.6], [-16.8, -13.4, 8.6, 1.9], [-5.2, -13.9, 7.8, 1.4], [6.6, -14.6, 8.4, 1.8], [9.4, -13.2, 6.6, 0.9],
  [19.6, -6.2, 7.2, 0.2], [18.9, 12.2, 6.6, -0.7], [-19.6, 1.8, 6.8, 3], [-20.2, -3.2, 6.2, 2.9],
];
export function walkable(x: number, z: number, hasLand: boolean): boolean {
  if (hasLand && (Math.hypot(x - LAND.x, z - LAND.z) < LAND.r - 0.9 || (x > 19.4 && x < 30 && Math.abs(z - 2.4) < 0.75))) return true;
  if (rim(x, z) > 0.945) return false;
  for (const [a, b, r] of BLOCKS) if (Math.hypot(x - a, z - b) < r) return false;
  for (const [a, b] of PALMS) if (Math.hypot(x - a, z - b) < 0.5) return false;
  return true;
}
