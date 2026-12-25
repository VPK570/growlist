import * as THREE from 'three';
import type { Paint, V3 } from './geo';

/** Shapes and motion for whatever wraps or hangs: saree drapes, braids, long hair, beards, towels. */

const D = Math.PI / 180;
const at = (pts: [number, number][], x: number) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = [pts[i - 1], pts[i]]; return b[1] === a[1] ? a[1] : a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]); } return pts[pts.length - 1][1]; };
export { at as along };

/** A surface from a grid of points, `nu` by `nv` cells, facing the side where u × v points. */
export function grid(nu: number, nv: number, f: (u: number, v: number) => V3, wrap = false) {
  const P: number[] = [], I: number[] = [], U = wrap ? nu : nu + 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i < U; i++) P.push(...f(i / nu, j / nv));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * U + i, b = j * U + ((i + 1) % U), c = a + U, d = b + U; I.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
/** Paints a grid cell by cell, so stripes and checks stay sharp. */
export function cells(nu: number, nv: number, f: (i: number, j: number) => THREE.Color): Paint { let k = 0; return () => { const q = Math.floor(k++ / 6) % (nu * nv); return f(q % nu, Math.floor(q / nu)); }; }

// ---------- the body, as the cloth sees it ----------
/** Radius of the chest at each height. It is an oval: 1.06 wide by 0.86 deep. */
export const TORSO: [number, number][] = [[0.56, 0.24], [0.6, 0.25], [0.72, 0.29], [0.88, 0.29], [1.04, 0.25], [1.15, 0.17], [1.2, 0.1]];
const OX = 1.06, OZ = 0.86;
/** A band of cloth lying on the chest. Each stop is [degrees round from the front, low edge, high edge]. */
export function wrap(stops: V3[], lift: number, nu: number, nv: number, pleats = 0) {
  const c = new THREE.CatmullRomCurve3(stops.map((s) => new THREE.Vector3(s[0] * 0.01, s[1], s[2]))), p = new THREE.Vector3();
  return grid(nu, nv, (u, v) => {
    c.getPoint(u, p); const y = p.y + (p.z - p.y) * v, a = p.x * 100 * D, edge = v === 0 || v === 1 || u === 0 ? -0.006 : lift + (pleats ? Math.sin(v * Math.PI * 2 * pleats) * 0.009 : 0), r = at(TORSO, y);
    return [Math.sin(a) * (r * OX + edge), y + (y > 1.05 ? edge * 0.6 : 0), Math.cos(a) * (r * OZ + edge)];
  });
}

/** Distance from the middle of the head to the skin in a direction: the larger of skull and jaw. */
const HEAD: V3 = [0.525, 0.48, 0.49], JAW: V3 = [0.4176, 0.3096, 0.378], JAW_Y = -0.17, JAW_Z = 0.08;
export function faceDepth(x: number, y: number, z: number) {
  const h = 1 / Math.hypot(x / HEAD[0], y / HEAD[1], z / HEAD[2]);
  const a = (x / JAW[0]) ** 2 + (y / JAW[1]) ** 2 + (z / JAW[2]) ** 2, b = (y * JAW_Y) / JAW[1] ** 2 + (z * JAW_Z) / JAW[2] ** 2, c = (JAW_Y / JAW[1]) ** 2 + (JAW_Z / JAW[2]) ** 2 - 1, d = b * b - a * c;
  return Math.max(h, d > 0 ? (b + Math.sqrt(d)) / a : 0);
}
/** A patch that follows the face, for beards. Edges are pitch angles for each yaw; `thick` is its depth in the middle. */
export function facePatch(width: number, low: (yaw: number) => number, high: (yaw: number) => number, thick: number, nu: number, nv: number, edge = -0.02) {
  return grid(nu, nv, (u, v) => {
    const yaw = (u * 2 - 1) * width, lo = low(Math.abs(yaw)), p = lo + (high(Math.abs(yaw)) - lo) * v, x = Math.sin(yaw) * Math.cos(p), y = Math.sin(p), z = Math.cos(yaw) * Math.cos(p);
    const k = faceDepth(x, y, z) + (u === 0 || u === 1 || v === 0 || v === 1 ? edge : thick * Math.min(1, 1.7 * Math.sqrt(Math.sin(v * Math.PI)) * Math.min(1, 0.3 + Math.min(u, 1 - u) * 8))); return [x * k, y * k, z * k];
  });
}

/** A hanging strip with rounded edges, from y = 0 down. `bend` curves its sides toward +z and `round` lifts the corners at the bottom. */
export function strip(len: number, half: (v: number) => number, depth: (v: number) => number, bend = 0, nu = 14, nv = 10, folds = 0, round = 0) {
  return grid(nu, nv, (u, v) => {
    const a = u * Math.PI * 2, end = v === 0 || v === 1 ? 0.02 : 1, k = Math.min(1, Math.max(0, (v * nv - 1) / (nv - 2))), w = half(k) * end, x = Math.cos(a) * w;
    return [x, -k * len * (1 - round * (x / Math.max(0.01, half(k))) ** 2 * k), Math.sin(a) * depth(k) * end + bend * x * x + (folds ? Math.sin((x / Math.max(0.01, half(k))) * folds) * 0.014 * end : 0)];
  }, true);
}

// ---------- motion ----------
export interface ChainSpec {
  name: string; on: 'head' | 'torso'; at: V3; n: number; seg: number;
  /** 1 hangs in front of the body, -1 behind it. */
  side: 1 | -1;
  /** Half its thickness, which is how far it stays off the body. */
  r: number;
  /** Sideways and forward lean while hanging, in lengths per length. */
  lean?: [number, number];
  /** Turn to lie flat on the side of the body. */
  turn?: number;
}
const down = new THREE.Vector3(0, -1, 0), v = new THREE.Vector3(), dir = new THREE.Vector3(), p = new THREE.Vector3(), prev = new THREE.Vector3(), mid = new THREE.Vector3(), was = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();

/** The parts of the body that hanging things rest on: where each one has moved to from where it was modelled. */
export interface Body { head: THREE.Matrix4; torso: THREE.Matrix4; skirt: THREE.Matrix4; torsoBack: THREE.Matrix4; skirtBack: THREE.Matrix4; hem: number; skirtScale: THREE.Vector3 }

/**
 * A row of bones that hangs from the head or a shoulder. Every frame it works out how it would hang,
 * keeps itself outside the chest and skirt, then eases there, so it swings and never comes loose.
 */
export class Chain {
  private dirs: THREE.Vector3[]; private fresh = true;
  constructor(readonly spec: ChainSpec, private bones: THREE.Bone[]) { this.dirs = bones.map(() => new THREE.Vector3(0, -1, 0)); }
  private clear(o: THREE.Vector3, b: Body) {
    const { side } = this.spec, r = this.spec.r + Math.max(0, b.skirtScale.z - 1) * 0.07;
    if (o.y < 0.05) { o.z += side * (0.05 - o.y); o.y = 0.05; }
    v.copy(o).applyMatrix4(b.skirtBack);
    if (v.y < 0.8) { const k = 0.325 + Math.min(1, (0.8 - v.y) / 0.3) * 0.045 + Math.min(1, (0.8 - v.y) / 0.73) * (b.hem - 0.3), x = k + r / b.skirtScale.x, z = k * 0.9 + r / b.skirtScale.z; if ((v.x / x) ** 2 + (v.z / z) ** 2 < 1) { v.z = side * z * Math.sqrt(1 - (v.x / x) ** 2); o.copy(v.applyMatrix4(b.skirt)); } }
    v.copy(o).applyMatrix4(b.torsoBack);
    if (v.y > 0.56 && v.y < 1.2) { const k = at(TORSO, v.y), x = k * OX + r, z = k * OZ + r; if ((v.x / x) ** 2 + (v.z / z) ** 2 < 1) { v.z = side * z * Math.sqrt(1 - (v.x / x) ** 2); o.copy(v.applyMatrix4(b.torso)); } }
  }
  update(dt: number, b: Body, swing: number, drag: number, yaw: number) {
    const s = this.spec; prev.set(...s.at).applyMatrix4(b[s.on]);
    for (let i = 0; i < s.n; i++) {
      const lean = s.lean ?? [0, 0]; dir.set(lean[0] + swing * (0.4 + i * 0.3), -1, lean[1] - drag).normalize();
      for (let k = 0; k < 3; k++) { p.copy(prev).addScaledVector(dir, s.seg); this.clear(p, b); mid.addVectors(prev, p).multiplyScalar(0.5); was.copy(mid); this.clear(mid, b); p.add(mid).sub(was); dir.copy(p).sub(prev); if (dir.lengthSq() < 1e-8) dir.copy(down); dir.normalize(); }
      const d = this.dirs[i]; if (this.fresh) d.copy(dir); else d.lerp(dir, 1 - Math.exp(-dt * (18 - i * 2.5))).normalize();
      const bone = this.bones[i]; bone.position.copy(prev); bone.quaternion.setFromUnitVectors(down, d).multiply(q.setFromEuler(e.set(0, (s.turn ?? 0) + yaw * (1 - (i / s.n) * 0.6), 0)));
      prev.addScaledVector(d, s.seg);
    }
    this.fresh = false;
  }
}
