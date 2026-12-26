import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rng } from '../engine/kolam';

export type V3 = [number, number, number];
export type Paint = THREE.ColorRepresentation | ((p: THREE.Vector3, n: THREE.Vector3) => THREE.Color);
export interface PartOpts {
  at?: V3; rot?: V3; s?: V3 | number; m?: THREE.Matrix4;
  flat?: boolean; sway?: number | ((p: THREE.Vector3) => number); glow?: number;
  /** Brightness at the bottom and top of the part: cheap grounding. */
  grad?: [number, number];
  /** Random brightness per face. */
  jitter?: number;
  /** The bone to follow. 3.25 means a quarter of the way from bone 3 to bone 4, for parts that bend. */
  bone?: number | ((p: THREE.Vector3) => number);
}

const tmpC = new THREE.Color();
const vp = new THREE.Vector3();
const vn = new THREE.Vector3();
const nm = new THREE.Matrix3();
const eul = new THREE.Euler();
const quat = new THREE.Quaternion();

export function mat(at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], s: V3 | number = 1) {
  const sc = typeof s === 'number' ? [s, s, s] : s;
  return new THREE.Matrix4().compose(new THREE.Vector3(...at), quat.setFromEuler(eul.set(...rot)).clone(), new THREE.Vector3(sc[0], sc[1], sc[2]));
}

/** Collects painted parts into one geometry, so a whole village costs one draw call. */
export class Batch {
  /** Interleaved: position 3, normal 3, colour 3, sway, glow, bone. */
  private d = new Float32Array(12 * 1024); private n = 0;
  get count() { return this.n; }
  private put(p: THREE.Vector3, n: THREE.Vector3, r: number, g: number, b: number, sway: number, glow: number, bone: number) {
    let i = this.n * 12;
    if (i + 12 > this.d.length) { const d = new Float32Array(this.d.length * 2); d.set(this.d); this.d = d; }
    const d = this.d; this.n++;
    d[i++] = p.x; d[i++] = p.y; d[i++] = p.z; d[i++] = n.x; d[i++] = n.y; d[i++] = n.z; d[i++] = r; d[i++] = g; d[i++] = b; d[i++] = sway; d[i++] = glow; d[i] = bone;
  }
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  rand = rng(7);
  get top() { return this.stack[this.stack.length - 1]; }
  group(at: V3, rot: V3, s: V3 | number, fn: () => void) {
    this.stack.push(this.top.clone().multiply(mat(at, rot, s)));
    fn();
    this.stack.pop();
    return this;
  }
  add(geo: THREE.BufferGeometry, paint: Paint, o: PartOpts = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (o.flat) { if (g === geo) g = geo.clone(); g.deleteAttribute('normal'); g.computeVertexNormals(); }
    const m = this.top.clone().multiply(o.m ?? mat(o.at, o.rot, o.s ?? 1));
    nm.getNormalMatrix(m);
    const P = g.attributes.position; const N = g.attributes.normal;
    let y0 = 0, y1 = 1;
    if (o.grad) { g.computeBoundingBox(); y0 = g.boundingBox!.min.y; y1 = g.boundingBox!.max.y; }
    let face = 1;
    const flip = m.determinant() < 0;
    for (let k = 0; k < P.count; k++) {
      const i = flip ? k - (k % 3) + [0, 2, 1][k % 3] : k;
      if (o.jitter && k % 3 === 0) face = 1 + (this.rand() - 0.5) * o.jitter;
      const ly = P.getY(i);
      vp.fromBufferAttribute(P, i).applyMatrix4(m);
      vn.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      const c = typeof paint === 'function' ? paint(vp, vn) : tmpC.set(paint);
      let b = face;
      if (o.grad) b *= o.grad[0] + (o.grad[1] - o.grad[0]) * ((ly - y0) / Math.max(1e-5, y1 - y0));
      this.put(vp, vn, c.r * b, c.g * b, c.b * b, typeof o.sway === 'function' ? o.sway(vp) : o.sway ?? 0, o.glow ?? 0, typeof o.bone === 'function' ? o.bone(vp) : o.bone ?? 0);
    }
    return this;
  }
  tri(a: V3, b: V3, c: V3, n: V3, ca: THREE.Color, cb = ca, cc = cb, sway: V3 = [0, 0, 0], glow = 0) {
    const m = this.top; nm.getNormalMatrix(m);
    vn.set(...n).applyMatrix3(nm).normalize();
    [a, b, c].forEach((p, i) => {
      vp.set(...p).applyMatrix4(m);
      const k = [ca, cb, cc][i];
      this.put(vp, vn, k.r, k.g, k.b, sway[i], glow, 0);
    });
  }
  /** Colours, normals and weights go to the GPU as bytes: about a third of the memory of floats. */
  build(skinned = false) {
    const g = new THREE.BufferGeometry(), N = this.n, d = this.d;
    const pos = new Float32Array(N * 3), nor = new Int8Array(N * 4), col = new Uint16Array(N * 4), sway = new Float32Array(N), glow = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const k = i * 12;
      pos[i * 3] = d[k]; pos[i * 3 + 1] = d[k + 1]; pos[i * 3 + 2] = d[k + 2];
      for (let j = 0; j < 3; j++) { nor[i * 4 + j] = Math.round(d[k + 3 + j] * 127); col[i * 4 + j] = Math.min(65535, Math.max(0, d[k + 6 + j] * 65535)); }
      sway[i] = d[k + 9]; glow[i] = d[k + 10];
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
    for (let i = 3; i < N * 4; i += 4) col[i] = 65535;
    g.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));
    g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
    if (skinned) {
      const si = new Uint8Array(N * 4), sw = new Uint8Array(N * 4);
      for (let i = 0; i < N; i++) { const b = d[i * 12 + 11], k = Math.floor(b), w = Math.round((b - k) * 255); si[i * 4] = k; sw[i * 4] = 255 - w; if (w) { si[i * 4 + 1] = k + 1; sw[i * 4 + 1] = w; } }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    }
    this.d = new Float32Array(12); this.n = 0;
    g.computeBoundingSphere();
    return g;
  }
}

export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const rbox = (w: number, h: number, d: number, r = 0.06, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, r);
export const cyl = (rt: number, rb: number, h: number, seg = 14, hs = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, hs, open);
export const sph = (r: number, w = 18, h = 12) => new THREE.SphereGeometry(r, w, h);
export const dome = (r: number, w = 18, h = 8, phi = Math.PI / 2) => new THREE.SphereGeometry(r, w, h, 0, Math.PI * 2, 0, phi);
export const torus = (r: number, t: number, arc = Math.PI * 2, rs = 8, ts = 22) => new THREE.TorusGeometry(r, t, rs, ts, arc);
export const cap = (r: number, l: number, cs = 6, rs = 12) => new THREE.CapsuleGeometry(r, l, cs, rs);
export const ico = (r: number, d = 1) => new THREE.IcosahedronGeometry(r, d);
/** Profile may be given top-down or bottom-up; the outside always faces out. */
export const lathe = (pts: [number, number][], seg = 18) => new THREE.LatheGeometry((pts[0][1] > pts[pts.length - 1][1] ? [...pts].reverse() : pts).map(([x, y]) => new THREE.Vector2(x, y)), seg);

/** Tube through points with a radius that changes along it. */
export function limb(pts: V3[], radius: (t: number) => number, seg = 12, rs = 7) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, seg, 1, rs, false);
  const P = g.attributes.position;
  const c = new THREE.Vector3(); const v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, c);
    for (let j = 0; j <= rs; j++) {
      const k = i * (rs + 1) + j;
      v.fromBufferAttribute(P, k).sub(c).multiplyScalar(radius(i / seg)).add(c);
      P.setXYZ(k, v.x, v.y, v.z);
    }
  }
  return g;
}

/** Pushes vertices along a noise field so a primitive stops looking like one. */
export function rough(g: THREE.BufferGeometry, amt: number, freq = 1, seed = 0) {
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const n = Math.sin(x * freq * 2.1 + seed) * Math.cos(z * freq * 1.7 + seed * 1.3) + Math.sin(y * freq * 2.6 + seed * 2.1 + x) * 0.6;
    const l = Math.hypot(x, y, z) || 1;
    P.setXYZ(i, x + (x / l) * n * amt, y + (y / l) * n * amt * 0.8, z + (z / l) * n * amt);
  }
  g.computeVertexNormals();
  return g;
}

const up = new THREE.Vector3(0, 1, 0);
/** Fluffy canopy: small bent leaves on a sphere, lit with the sphere's normals. */
export function foliage(b: Batch, at: V3, r: V3, count: number, leaf: number, cols: THREE.ColorRepresentation[], o: { sway?: number; flower?: THREE.ColorRepresentation; flowerRate?: number } = {}) {
  const R = b.rand;
  const pal = cols.map((c) => new THREE.Color(c));
  const fl = o.flower ? new THREE.Color(o.flower) : null;
  const d = new THREE.Vector3(), t = new THREE.Vector3(), u = new THREE.Vector3(), c = new THREE.Color(), tip = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count, a = i * 2.39996 + R() * 0.6, s = Math.sqrt(1 - y * y);
    d.set(Math.cos(a) * s, y, Math.sin(a) * s);
    const k = 0.78 + R() * 0.3;
    const px = at[0] + d.x * r[0] * k, py = at[1] + d.y * r[1] * k, pz = at[2] + d.z * r[2] * k;
    t.set(R() - 0.5, R() * 0.4 - 0.5, R() - 0.5).addScaledVector(d, 0.35).normalize();
    u.crossVectors(d, t).normalize();
    const L = leaf * (0.7 + R() * 0.7), W = L * 0.42;
    const isF = fl && R() < (o.flowerRate ?? 0.1);
    const shade = 0.5 + 0.5 * (d.y * 0.5 + 0.5) * (0.55 + 0.45 * (k - 0.78) / 0.3 + 0.3);
    c.copy(isF ? fl! : pal[Math.floor(R() * pal.length)]).multiplyScalar(isF ? 1 : shade * (0.86 + R() * 0.28));
    tip.copy(c).multiplyScalar(isF ? 1 : 1.18);
    const n: V3 = [d.x, d.y * 0.8 + 0.25, d.z];
    const p0: V3 = [px - t.x * L * 0.5, py - t.y * L * 0.5, pz - t.z * L * 0.5];
    const p1: V3 = [px + u.x * W + d.x * 0.02, py + u.y * W + d.y * 0.02, pz + u.z * W + d.z * 0.02];
    const p2: V3 = [px + t.x * L * 0.6, py + t.y * L * 0.6 - L * 0.08, pz + t.z * L * 0.6];
    const p3: V3 = [px - u.x * W, py - u.y * W, pz - u.z * W];
    const sw = o.sway ?? 0.5;
    b.tri(p0, p1, p2, n, c, tip, tip, [sw * 0.8, sw, sw * 1.2]);
    b.tri(p0, p2, p3, n, c, tip, c, [sw * 0.8, sw * 1.2, sw]);
  }
}

/** Long strip leaf (coconut frond, banana leaf) along a drooping curve. */
export function frond(b: Batch, len: number, droop: number, width: number, leaflets: number, base: THREE.ColorRepresentation, tipC: THREE.ColorRepresentation, sway = 1) {
  const c0 = new THREE.Color(base), c1 = new THREE.Color(tipC), a = new THREE.Color(), e = new THREE.Color();
  const P = (t: number): V3 => [len * (t - 0.12 * t * t), len * (0.34 * t - droop * t * t), 0];
  for (let i = 0; i < leaflets; i++) {
    const t0 = i / leaflets, t1 = (i + 0.9) / leaflets;
    const p0 = P(t0), p1 = P(t1);
    const w = width * Math.sin(Math.PI * Math.min(1, t0 * 0.86 + 0.14)) * (0.88 + b.rand() * 0.24);
    a.lerpColors(c0, c1, t0); e.lerpColors(c0, c1, Math.min(1, t0 + 0.35)).multiplyScalar(1.08);
    for (const s of [-1, 1]) {
      const q: V3 = [p1[0] + w * 0.55, p1[1] - w * 0.42, s * w];
      const sw = sway * t0 * t0;
      b.tri(p0, p1, q, [0.1, 1, s * 0.35], a, a, e, [sw, sw, sw * 1.3 + 0.1]);
    }
    // midrib
    b.tri([p0[0], p0[1] + 0.02, 0.035], [p0[0], p0[1] + 0.02, -0.035], p1, [0, 1, 0], c1, c1, c1, [sway * t0 * t0, sway * t0 * t0, sway * t1 * t1]);
  }
}
export { up };
