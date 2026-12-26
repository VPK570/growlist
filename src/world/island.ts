import * as THREE from 'three';
import { Batch, box, cap, cyl, dome, foliage, frond, ico, lathe, limb, rbox, rough, sph, torus, type V3 } from './geo';
import { G, NOISE, SHARED, SKY, patch } from './glsl';
import type { Planting } from '../engine/types';
import { BANYAN, BELL, FLOOR, FLOOR_R, HORSES, HOUSE, KOLAM, LAND, PALMS, PATHS, PLOTS_AT, POND, RX, RZ, SHED, TULASI, WELL, groundY, hyp, inField, inHouse, inNursery, pathDist, pondDist, rim } from './map';
import { rng } from '../engine/kolam';

/** Top-down painting of the ground: grass washes, worn paths, swept courtyard. */
export function paintGround(size: number) {
  const c = document.createElement('canvas');
  c.width = size; c.height = Math.round((size * RZ) / RX);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const k = c.width / (RX * 2);
  const X = (x: number) => (x + RX) * k, Z = (z: number) => (z + RZ) * k;
  const R = rng(3);
  g.fillStyle = '#6fa644'; g.fillRect(0, 0, c.width, c.height);
  const dab = (n: number, cols: string[], r0: number, r1: number, a: number) => {
    for (let i = 0; i < n; i++) {
      g.globalAlpha = a * (0.4 + R() * 0.6);
      g.fillStyle = cols[Math.floor(R() * cols.length)];
      g.beginPath();
      g.ellipse(R() * c.width, R() * c.height, (r0 + R() * (r1 - r0)) * k, (r0 + R() * (r1 - r0)) * k * 0.7, R() * 3, 0, 7);
      g.fill();
    }
  };
  dab(260, ['#5d9a3c', '#86b84e', '#a3c35a', '#4d8a3c', '#93bb4b'], 0.8, 3.4, 0.22);
  dab(1800, ['#558f38', '#8fbf52', '#b4cb62', '#4a8438'], 0.1, 0.5, 0.25);
  g.globalAlpha = 1; g.lineCap = 'round'; g.lineJoin = 'round';
  const stroke = (w: number, col: string, a: number, off = 0) => {
    g.strokeStyle = col; g.globalAlpha = a;
    for (const p of PATHS) {
      g.lineWidth = (p.w + w) * k; g.beginPath();
      p.pts.forEach(([x, z], i) => {
        if (!i) g.moveTo(X(x + off), Z(z)); else { const [px, pz] = p.pts[i - 1]; g.quadraticCurveTo(X(px + (x - px) * 0.5 + 0.18), Z(pz + (z - pz) * 0.5), X(x + off), Z(z)); }
      });
      g.stroke();
    }
  };
  stroke(0.9, '#8d8a4a', 0.25); stroke(0.45, '#a98a54', 0.55); stroke(0, '#c9a06a', 0.95); stroke(-0.45, '#dcb883', 0.6);
  // swept yard, floor of the threshing circle, bare ground by the shed and banyan
  const blob = (x: number, z: number, rx: number, rz: number, col: string, edge: string) => {
    for (let i = 0; i < 5; i++) { g.globalAlpha = 0.3; g.fillStyle = edge; g.beginPath(); g.ellipse(X(x), Z(z), (rx + 0.55 - i * 0.12) * k, (rz + 0.55 - i * 0.12) * k, 0, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.fillStyle = col; g.beginPath(); g.ellipse(X(x), Z(z), rx * k, rz * k, 0, 0, 7); g.fill();
  };
  blob(KOLAM[0], KOLAM[1] - 0.6, 4.1, 3.9, '#8a5f42', '#b08a56');
  blob(KOLAM[0], KOLAM[1], 3.15, 3.15, '#6d4632', '#7d543b');
  blob(HOUSE[0], HOUSE[1] + 1, 4.9, 4.4, '#a67a52', '#a98a54');
  blob(FLOOR[0], FLOOR[1], FLOOR_R, FLOOR_R, '#c69a66', '#b08a56');
  blob(SHED[0], SHED[1] + 0.6, 3.3, 2.1, '#a88257', '#a98a54');
  blob(BANYAN[0], BANYAN[1], 3, 2.8, '#8f7a48', '#8d8a4a');
  blob(POND.x, POND.z, POND.rx + 0.15, POND.rz + 0.15, '#7d8a55', '#8d8a4a');
  for (let i = 0; i < 2600; i++) {
    const x = (R() * 2 - 1) * RX, z = (R() * 2 - 1) * RZ;
    if (pathDist(x, z) > 0.1 && hyp(x, z, KOLAM) > 4 && hyp(x, z, FLOOR) > 3) continue;
    if (hyp(x, z, KOLAM) < 3.2) continue;
    g.globalAlpha = 0.5; g.fillStyle = R() < 0.5 ? '#b58b58' : '#ead0a2';
    g.beginPath(); g.ellipse(X(x), Z(z), (0.03 + R() * 0.07) * k, (0.03 + R() * 0.05) * k, 0, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { tex: t, canvas: c };
}

const edgePoint = (a: number, r: number): [number, number] => {
  const cx = Math.cos(a), cz = Math.sin(a);
  let lo = 0, hi = 40;
  for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (rim(cx * m, cz * m) < r) lo = m; else hi = m; }
  return [cx * lo, cz * lo];
};

export function buildGround(tex: THREE.Texture) {
  const SEG = 260, RINGS = 100;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const E = Array.from({ length: SEG + 1 }, (_, i) => edgePoint((i / SEG) * Math.PI * 2, 1));
  for (let r = 0; r <= RINGS; r++) for (let s = 0; s <= SEG; s++) {
    const t = Math.min(1, r / (RINGS - 2));
    const over = r > RINGS - 2 ? (r - RINGS + 2) : 0;
    const x = E[s][0] * (t + over * 0.006), z = E[s][1] * (t + over * 0.006);
    let y = groundY(x, z) - Math.pow(Math.max(0, t - 0.94) / 0.06, 2) * 0.22 - over * 0.32;
    if (inField(x, z, -0.15)) y = -0.75;
    if (inNursery(x, z, -0.12)) y = -0.4;
    pos.push(x, y, z); uv.push((x + RX) / (2 * RX), 1 - (z + RZ) / (2 * RZ));
  }
  const w = SEG + 1;
  for (let r = 0; r < RINGS; r++) for (let s = 0; s < SEG; s++) { const a = r * w + s; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = patch(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }), {
    key: 'ground', fColor: `diffuseColor.rgb*=.88+.24*fbm3(vW.xz*1.7);`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  return mesh;
}

/** The rock under a floating island. */
function underside(b: Batch, at: V3, edge: (a: number) => [number, number], depth: number, seed: number) {
  const R = rng(seed);
  const prof: [number, number][] = [[0, 1.004], [-0.5, 1.012], [-1.0, 0.985], [-2.2, 0.975], [-3.2, 0.93], [-5, 0.86], [-7, 0.72], [-9.6, 0.52], [-12, 0.31], [-14.4, 0.13], [-16, 0.02]];
  const S = 72;
  const cols = ['#5f8f3a', '#6d5a34', '#8a6242', '#9a6a43', '#7d5a46', '#8b6f63', '#6f5a5c', '#7d6a70', '#5e5062', '#544a60', '#4b4358'].map((c) => new THREE.Color(c));
  const V: THREE.Vector3[][] = prof.map(([y, r], i) => Array.from({ length: S }, (_, s) => {
    const a = (s / S) * Math.PI * 2; const [ex, ez] = edge(a);
    const n = i < 2 ? 0 : Math.sin(a * 7 + i * 1.7 + seed) * 0.05 + Math.sin(a * 13 - i * 2.3) * 0.035 + (R() - 0.5) * 0.07;
    const rr = r * (1 + n);
    return new THREE.Vector3(at[0] + ex * rr, at[1] - 0.34 + (y * depth) / 16 + (i > 2 ? (R() - 0.5) * 0.7 : 0), at[2] + ez * rr);
  }));
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < prof.length - 1; i++) for (let s = 0; s < S; s++) {
    const p = V[i][s], q = V[i][(s + 1) % S], r = V[i + 1][(s + 1) % S], t = V[i + 1][s];
    for (const [A, B, C] of [[p, q, r], [p, r, t]] as const) {
      e1.subVectors(B, A); e2.subVectors(C, A); n.crossVectors(e1, e2).normalize();
      c.copy(cols[Math.min(i, cols.length - 1)]).lerp(cols[Math.min(i + 1, cols.length - 1)], R()).multiplyScalar(0.82 + R() * 0.3);
      b.tri(A.toArray() as V3, B.toArray() as V3, C.toArray() as V3, n.toArray() as V3, c);
    }
  }
}

function palm(b: Batch, l: Batch, x: number, z: number, h: number, dir: number, y = groundY(x, z)) {
  const lx = Math.cos(dir) * h * 0.24, lz = Math.sin(dir) * h * 0.24;
  const top: V3 = [x + lx, y + h, z + lz];
  b.add(limb([[x, y - 0.3, z], [x + lx * 0.12, y + h * 0.3, z + lz * 0.12], [x + lx * 0.5, y + h * 0.7, z + lz * 0.5], top], (t) => 0.3 - t * 0.15 + (t < 0.08 ? 0.14 * (1 - t / 0.08) : 0) + ((t * 26) % 1 < 0.35 ? 0.018 : 0), 52, 8),
    (p) => new THREE.Color('#8d7355').lerp(new THREE.Color('#b49a75'), Math.min(1, (p.y - y) / h)).multiplyScalar(0.84 + 0.2 * Math.abs(Math.sin(p.y * 5.5))), { sway: (p) => Math.pow(Math.max(0, (p.y - y) / h), 2) * 0.35 });
  const n = 13;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + b.rand() * 0.4, up = i % 3 === 0 ? 0.55 : i % 3 === 1 ? 0.16 : -0.28;
    l.group(top, [0, a, up], 1, () => frond(l, 3.1 + b.rand() * 0.7, 0.46 + b.rand() * 0.2, 0.62, 18, '#3f7f2e', '#8cba48', 0.9));
  }
  for (let i = 0; i < 6; i++) { const a = i * 1.05; b.add(sph(0.2, 10, 8), i % 3 ? '#6f8f3a' : '#a8782f', { at: [top[0] + Math.cos(a) * 0.27, top[1] - 0.25, top[2] + Math.sin(a) * 0.27], grad: [0.7, 1.1], sway: 0.35 }); }
}

function banana(b: Batch, l: Batch, x: number, z: number, s = 1) {
  const y = groundY(x, z);
  b.add(cyl(0.13 * s, 0.2 * s, 1.9 * s, 9), '#9db35c', { at: [x, y + 0.9 * s, z], grad: [0.7, 1.1], sway: 0.06 });
  for (let i = 0; i < 7; i++) l.group([x, y + 1.8 * s, z], [0, i * 0.9 + x, 0.75 - (i % 3) * 0.28], s, () => frond(l, 1.9, 0.5, 0.42, 9, '#5fa03a', '#a5cf5a', 0.6));
}

function house(b: Batch, l: Batch) {
  const [hx, hz] = HOUSE;
  const W = 7.8, D = 4.6, H = 2.7;
  const wall = '#fbf4e6', red = '#b5402a', wood = '#6b4024', woodL = '#8a5a34';
  b.group([hx, 0, hz], [0, 0, 0], 1, () => {
    // plinth and raised verandah (thinnai)
    b.add(rbox(W + 0.7, 0.5, D + 3.1, 0.06), '#a8543a', { at: [0, 0.25, 1.35], grad: [0.75, 1] });
    b.add(rbox(W + 0.5, 0.06, D + 2.9, 0.03), '#c97b56', { at: [0, 0.53, 1.35] });
    b.add(rbox(2.1, 0.2, 0.5, 0.05), '#b86a4a', { at: [0, 0.32, 4.25] }); b.add(rbox(2.4, 0.2, 0.55, 0.05), '#a8583c', { at: [0, 0.12, 4.6] });
    for (const s of [-1, 1]) {
      b.add(rbox(2.35, 0.5, 1.25, 0.08), '#f1dcc0', { at: [s * 2.55, 0.8, 2.95], grad: [0.86, 1] });
      b.add(rbox(2.45, 0.09, 1.35, 0.04), '#7e3a28', { at: [s * 2.55, 1.08, 2.95] });
      for (let i = 0; i < 6; i++) b.add(box(0.2, 0.5, 0.02), i % 2 ? red : '#fff8ec', { at: [s * 2.55 + (i - 2.5) * 0.39, 0.8, 3.585] });
    }
    // walls with the red and white temple-stripe base
    b.add(rbox(W, H, D, 0.05), wall, { at: [0, 0.55 + H / 2, 0], grad: [0.9, 1.02] });
    for (let i = 0; i < 26; i++) b.add(box(W / 26, 0.42, 0.03), i % 2 ? red : '#fff8ec', { at: [-W / 2 + (i + 0.5) * (W / 26), 0.78, D / 2 + 0.02] });
    b.add(box(W + 0.02, 0.07, 0.05), '#d98a2b', { at: [0, 1.02, D / 2 + 0.02] });
    for (const s of [-1, 1]) for (let i = 0; i < 14; i++) b.add(box(0.03, 0.42, D / 14), i % 2 ? red : '#fff8ec', { at: [s * (W / 2 + 0.02), 0.78, -D / 2 + (i + 0.5) * (D / 14)] });
    // door
    b.add(rbox(1.75, 2.2, 0.16, 0.04), wood, { at: [0, 1.64, D / 2 + 0.04] });
    for (const s of [-1, 1]) {
      b.add(rbox(0.62, 1.86, 0.1, 0.03), '#a8662f', { at: [s * 0.33, 1.52, D / 2 + 0.1], grad: [0.9, 1.05] });
      for (let j = 0; j < 3; j++) b.add(rbox(0.42, 0.44, 0.06, 0.03), '#c4803d', { at: [s * 0.33, 0.95 + j * 0.57, D / 2 + 0.16] });
      b.add(torus(0.055, 0.016, 6.3, 6, 10), '#e8b53c', { at: [s * 0.1, 1.5, D / 2 + 0.18] });
    }
    b.add(rbox(2.05, 0.2, 0.26, 0.05), woodL, { at: [0, 2.82, D / 2 + 0.06] });
    b.add(sph(0.13, 10, 8), '#e8b53c', { at: [0, 2.96, D / 2 + 0.16], glow: 0.4 });
    // mango-leaf garland over the door
    for (let i = 0; i < 13; i++) {
      const t = i / 12 - 0.5, dip = 0.22 * (1 - 4 * t * t);
      b.add(cap(0.045, 0.2, 3, 5), i % 2 ? '#4f8a33' : '#6fa63c', { at: [t * 2, 2.62 - dip, D / 2 + 0.22], s: [1.3, 1, 0.3], sway: 0.12 });
      if (i % 3 === 0) b.add(sph(0.065, 8, 6), '#ffb01f', { at: [t * 2, 2.74 - dip, D / 2 + 0.24], sway: 0.08 });
    }
    // windows glow after dark
    for (const s of [-1, 1]) {
      b.add(rbox(1.3, 1.15, 0.14, 0.04), '#2f7d78', { at: [s * 2.5, 1.98, D / 2 + 0.03] });
      b.add(box(1.02, 0.88, 0.06), '#ffd27a', { at: [s * 2.5, 1.98, D / 2 + 0.09], glow: 1.1 });
      for (let i = 0; i < 5; i++) b.add(cyl(0.022, 0.022, 0.9, 6), '#4a2c1a', { at: [s * 2.5 + (i - 2) * 0.2, 1.98, D / 2 + 0.15] });
      b.add(box(1.04, 0.04, 0.04), '#4a2c1a', { at: [s * 2.5, 1.98, D / 2 + 0.16] });
      b.add(rbox(1.5, 0.09, 0.34, 0.03), red, { at: [s * 2.5, 2.62, D / 2 + 0.14] });
      b.add(box(0.05, 0.9, 1.0), '#2f7d78', { at: [s * (W / 2 + 0.03), 1.98, -0.2] });
      b.add(box(0.05, 0.72, 0.8), '#ffd27a', { at: [s * (W / 2 + 0.05), 1.98, -0.2], glow: 1 });
      // lamp niches
      b.add(cap(0.13, 0.16, 5, 10), '#6d4632', { at: [s * 1.36, 1.62, D / 2 + 0.01], s: [1, 1, 0.4] });
      b.add(sph(0.06, 8, 6), '#ffc04a', { at: [s * 1.36, 1.55, D / 2 + 0.08], s: [0.8, 1.4, 0.8], glow: 3 });
    }
    // turned pillars
    for (const x of [-3.75, -1.35, 1.35, 3.75]) {
      b.add(lathe([[0.001, 0], [0.24, 0], [0.24, 0.14], [0.14, 0.2], [0.12, 0.5], [0.16, 0.62], [0.12, 0.74], [0.11, 1.5], [0.17, 1.62], [0.12, 1.74], [0.22, 1.92], [0.22, 2.02], [0.001, 2.02]], 14), x < -2 || x > 2 ? '#7a4627' : '#84502d', { at: [x, 0.55, 3.62], grad: [0.86, 1.08] });
      b.add(rbox(0.8, 0.14, 0.24, 0.04), woodL, { at: [x, 2.6, 3.62] });
    }
    b.add(rbox(W + 0.5, 0.16, 0.2, 0.03), wood, { at: [0, 2.72, 3.62] });
    // roof: every clay tile is its own half pipe
    const tile = new THREE.CylinderGeometry(0.17, 0.2, 0.82, 6, 1, true, -Math.PI / 2, Math.PI);
    const clay = ['#c4512d', '#cf5f36', '#b84828', '#d46c40', '#bd5534', '#a94226'];
    const slope = (z0: number, y0: number, z1: number, y1: number, half: number, rows: number, dir: number) => {
      const ang = Math.atan2(y0 - y1, (z1 - z0) * dir);
      b.add(box(half * 2, 0.08, Math.hypot(z1 - z0, y1 - y0)), '#7a3420', { at: [0, (y0 + y1) / 2 - 0.05, (z0 + z1) / 2], rot: [ang * dir, 0, 0] });
      const cols = Math.round((half * 2) / 0.36);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const t = (r + 0.5) / rows;
        b.add(tile, clay[Math.floor(b.rand() * clay.length)], { at: [-half + (c + 0.5) * ((half * 2) / cols), y0 + (y1 - y0) * t + 0.03, z0 + (z1 - z0) * t], rot: [Math.PI / 2 + ang * dir * 1 - (dir < 0 ? Math.PI : 0), 0, 0], jitter: 0.12 });
      }
    };
    slope(0, 5.05, 2.75, 3.15, W / 2 + 0.55, 6, 1);
    slope(0, 5.05, -2.75, 3.15, W / 2 + 0.55, 6, -1);
    slope(2.35, 3.36, 4.45, 2.62, W / 2 + 0.6, 4, 1);
    for (let i = 0; i < 20; i++) b.add(cyl(0.17, 0.2, 0.5, 8), clay[i % 6], { at: [-W / 2 - 0.4 + i * ((W + 0.8) / 19), 5.1, 0], rot: [0, 0, Math.PI / 2] });
    for (const s of [-1, 1]) {
      const sh = new THREE.Shape([new THREE.Vector2(-2.3, 0), new THREE.Vector2(2.3, 0), new THREE.Vector2(0, 1.72)]);
      b.add(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false }), wall, { at: [s * (W / 2 - 0.05), 3.2, 0], rot: [0, Math.PI / 2, 0] });
      b.add(lathe([[0.001, 0], [0.11, 0], [0.15, 0.14], [0.05, 0.25], [0.1, 0.36], [0.02, 0.56], [0.001, 0.56]], 10), '#d98a2b', { at: [s * (W / 2 + 0.35), 5.2, 0] });
    }
    // life on the verandah: brass pots, a rolled mat, chillies drying in a tray, slippers
    const pot = lathe([[0.001, 0], [0.16, 0], [0.27, 0.16], [0.25, 0.32], [0.13, 0.42], [0.19, 0.5], [0.17, 0.52], [0.001, 0.46]], 16);
    b.add(pot, '#d9a441', { at: [3.35, 1.12, 2.8], glow: 0.05 }); b.add(pot, '#b8742f', { at: [2.85, 1.12, 2.65], s: 0.8 }); b.add(pot, '#c98a37', { at: [3.4, 0.56, 4.05], s: 1.15 });
    b.add(cyl(0.12, 0.12, 1.3, 10), '#d8b45e', { at: [-3.1, 1.24, 2.7], rot: [0, 0, Math.PI / 2] }); b.add(torus(0.125, 0.02), red, { at: [-2.8, 1.24, 2.7], rot: [0, Math.PI / 2, 0] });
    b.add(cyl(0.5, 0.42, 0.08, 18), '#c49a5a', { at: [-3.2, 0.6, 4.1] });
    for (let i = 0; i < 34; i++) b.add(cap(0.03, 0.12, 2, 4), i % 4 ? '#c92a26' : '#e04a2c', { at: [-3.2 + (b.rand() - 0.5) * 0.68, 0.66, 4.1 + (b.rand() - 0.5) * 0.66], rot: [Math.PI / 2, 0, b.rand() * 6] });
    for (const s of [-1, 1]) b.add(cap(0.06, 0.14, 3, 6), '#7b4a2b', { at: [1.35 + s * 0.09, 0.59, 4.1], rot: [Math.PI / 2, 0, 0], s: [1, 1, 0.45] });
    // hanging brass lamp
    b.add(cyl(0.012, 0.012, 0.6, 5), '#b8862f', { at: [0, 2.35, 3.3] }); b.add(lathe([[0.001, 0], [0.1, 0], [0.19, 0.09], [0.15, 0.12], [0.03, 0.12], [0.03, 0.3], [0.001, 0.3]], 14), '#e0a93a', { at: [0, 1.95, 3.3] });
    for (let i = 0; i < 5; i++) b.add(sph(0.035, 6, 5), '#ffce5c', { at: [Math.cos(i * 1.257) * 0.16, 2.1, 3.3 + Math.sin(i * 1.257) * 0.16], s: [0.8, 1.7, 0.8], glow: 3.5 });
  });
  // bougainvillea climbing the corner
  foliage(l, [hx - 4.3, 2.4, hz + 2.2], [0.75, 1.9, 0.9], 420, 0.24, ['#4c8a36', '#6aa53f'], { flower: '#e0399a', flowerRate: 0.6, sway: 0.18 });
  foliage(l, [hx - 3.9, 3.7, hz + 2.9], [1.3, 0.5, 0.7], 260, 0.22, ['#4c8a36', '#6aa53f'], { flower: '#e0399a', flowerRate: 0.72, sway: 0.18 });
}

function banyan(b: Batch, l: Batch) {
  const [x, z] = BANYAN; const y = groundY(x, z) - 0.1;
  const bark = (p: THREE.Vector3) => new THREE.Color('#7b5f47').lerp(new THREE.Color('#a68a69'), 0.5 + 0.5 * Math.sin(p.x * 9 + Math.sin(p.y * 2) * 2) * Math.cos(p.z * 8));
  // round stone seat
  b.add(cyl(2.25, 2.35, 0.5, 26), '#b9a78e', { at: [x, y + 0.3, z], grad: [0.72, 1], flat: true, jitter: 0.12 });
  b.add(cyl(2.38, 2.38, 0.1, 26), '#cbbba2', { at: [x, y + 0.58, z], flat: true, jitter: 0.1 });
  b.add(cyl(1.75, 1.75, 0.06, 22), '#6f5636', { at: [x, y + 0.63, z] });
  const T = y + 3.9;
  for (let i = 0; i < 7; i++) { const a = i * 0.9; b.add(limb([[x + Math.cos(a) * 1.25, y + 0.5, z + Math.sin(a) * 1.25], [x + Math.cos(a) * 0.62, y + 1.0, z + Math.sin(a) * 0.62], [x + Math.cos(a) * 0.3, y + 2.4, z + Math.sin(a) * 0.3], [x + Math.cos(a + 0.4) * 0.25, T, z + Math.sin(a + 0.4) * 0.25]], (t) => 0.42 - t * 0.16, 14, 7), bark); }
  const arms: V3[] = [[-3.1, 1.7, 0.8], [2.9, 1.8, 1.1], [0.3, 2.2, 2.9], [-0.8, 2.3, -2.8], [2, 2.7, -1.8], [-2.2, 2.7, -1.6], [0.4, 3.2, 0.2]];
  arms.forEach((a, i) => {
    b.add(limb([[x, T - 0.8, z], [x + a[0] * 0.45, T + a[1] * 0.3, z + a[2] * 0.45], [x + a[0], T + a[1], z + a[2]]], (t) => 0.36 - t * 0.24, 10, 6), bark);
    // aerial roots
    if (i < 6) for (let k = 0; k < 4; k++) {
      const t = 0.55 + k * 0.12, rx = x + a[0] * t + (b.rand() - 0.5) * 0.7, rz = z + a[2] * t + (b.rand() - 0.5) * 0.7, len = 1 + b.rand() * 2.5, ty = T + a[1] * t * 0.7;
      b.add(limb([[rx, ty, rz], [rx + 0.06, ty - len * 0.5, rz], [rx, ty - len, rz + 0.05]], (q) => 0.045 - q * 0.02, 5, 4), '#9a7d5c', { sway: (p) => (ty - p.y) / len * 0.4 });
    }
  });
  const G1 = ['#3d7a31', '#4f9138', '#66a63f', '#7fb84a'];
  const blobs: [V3, V3, number][] = [[[0, 5.4, 0], [3.1, 1.9, 3], 2100], [[-3.1, 4.4, 0.9], [2.2, 1.5, 2.1], 1300], [[3, 4.5, 1.1], [2.2, 1.5, 2.1], 1300], [[0.2, 4.6, 2.9], [2.2, 1.35, 1.8], 1200], [[-0.6, 4.8, -2.8], [2.4, 1.6, 2], 1100], [[2.2, 5.3, -1.7], [2, 1.5, 1.9], 900], [[-2.3, 5.4, -1.5], [2, 1.5, 1.9], 900]];
  for (const [c, r, n] of blobs) {
    b.add(rough(ico(1, 3), 0.08, 2), '#2c5a2a', { at: [x + c[0], T - 3.4 + c[1], z + c[2]], s: [r[0] * 0.78, r[1] * 0.74, r[2] * 0.78], sway: 0.25 });
    foliage(l, [x + c[0], T - 3.4 + c[1], z + c[2]], r, n, 0.42, G1, { sway: 0.34 });
  }
  // cloth ribbons tied for wishes
  ['#d42a4a', '#ffc21a', '#f3f0e2', '#d42a4a', '#ff8a1f'].forEach((c, i) => b.add(box(0.05, 0.55, 0.015), c, { at: [x - 1.8 + i * 0.9, T + 0.35 - Math.abs(i - 2) * 0.1, z + 1.9 + (i % 2) * 0.4], sway: 0.5 }));
}

function horse(b: Batch, at: V3, ry: number, s: number, hue: string) {
  // Terracotta Ayyanar horse, the village guardian's mount
  b.group(at, [0, ry, 0], s, () => {
    const c = hue, w = '#fff3dc', r = '#c22f3a', y = '#ffc21a', bl = '#2c8f9e';
    b.add(rbox(1.0, 0.18, 1.7, 0.04), '#c9b79a', { at: [0, 0.09, 0], grad: [0.7, 1] });
    for (const [x, z] of [[-0.24, -0.5], [0.24, -0.5], [-0.24, 0.5], [0.24, 0.5]]) { b.add(cyl(0.12, 0.16, 1.0, 10), c, { at: [x, 0.66, z], grad: [0.75, 1] }); b.add(torus(0.15, 0.03, 6.3, 6, 12), y, { at: [x, 0.3, z], rot: [Math.PI / 2, 0, 0] }); }
    b.add(cap(0.36, 0.95, 8, 14), c, { at: [0, 1.38, 0], rot: [Math.PI / 2, 0, 0], grad: [0.85, 1.05] });
    b.add(limb([[0, 1.45, 0.55], [0, 2.0, 0.78], [0, 2.5, 0.82]], (t) => 0.31 - t * 0.09, 8, 10), c);
    b.add(cap(0.19, 0.42, 6, 10), c, { at: [0, 2.6, 1.06], rot: [1.25, 0, 0] });
    for (const q of [-1, 1]) { b.add(cyl(0.01, 0.075, 0.24, 6), c, { at: [q * 0.12, 2.88, 0.84] }); b.add(sph(0.065, 8, 6), w, { at: [q * 0.17, 2.66, 1.05] }); b.add(sph(0.035, 6, 5), '#1c1410', { at: [q * 0.215, 2.66, 1.08] }); }
    for (let i = 0; i < 6; i++) b.add(rbox(0.1, 0.17, 0.12, 0.03), i % 2 ? w : r, { at: [0, 2.82 - i * 0.2, 0.62 - i * 0.02 - (i > 3 ? 0.04 : 0)] });
    b.add(rbox(0.78, 0.07, 0.66, 0.03), r, { at: [0, 1.74, 0] }); b.add(rbox(0.8, 0.34, 0.6, 0.03), bl, { at: [0, 1.52, 0] }); b.add(rbox(0.82, 0.05, 0.62, 0.02), y, { at: [0, 1.37, 0] });
    b.add(torus(0.36, 0.05, 6.3, 6, 18), y, { at: [0, 1.75, 0.66], rot: [0.95, 0, 0] }); b.add(torus(0.4, 0.045, 6.3, 6, 18), '#ff8a1f', { at: [0, 1.6, 0.68], rot: [0.95, 0, 0] });
    b.add(cyl(0.07, 0.03, 0.7, 8), w, { at: [0, 1.25, -0.88], rot: [0.35, 0, 0] });
  });
}

/** Gopuram: a stepped temple tower crowded with painted figures. */
function gopuram(b: Batch, at: V3, s: number) {
  const cols = ['#e8c07a', '#4fa6a0', '#d9634a', '#f0d9a8', '#5f86c4', '#e08a3a', '#c94f78'];
  b.group(at, [0, 0.3, 0], s, () => {
    b.add(box(9, 4.2, 5.4), '#c9b08a', { at: [0, 2.1, 0], grad: [0.75, 1] }); b.add(box(2.2, 3.2, 5.6), '#4a3426', { at: [0, 1.6, 0] });
    let y = 4.2;
    for (let i = 0; i < 7; i++) {
      const w = 8.4 - i * 0.92, d = 4.9 - i * 0.5, h = 1.6 - i * 0.07;
      b.add(box(w, h * 0.8, d), cols[i % 7], { at: [0, y + h * 0.4, 0], grad: [0.8, 1.05] });
      b.add(box(w + 0.4, h * 0.2, d + 0.4), '#f3dfb4', { at: [0, y + h * 0.9, 0] });
      const n = Math.round(w / 0.55);
      for (let k = 0; k < n; k++) for (const q of [-1, 1]) b.add(cap(0.16, h * 0.34, 2, 5), cols[(k * 3 + i + (q > 0 ? 1 : 4)) % 7], { at: [-w / 2 + (k + 0.5) * (w / n), y + h * 0.42, q * (d / 2 + 0.1)] });
      b.add(box(0.7, h * 0.62, d + 0.36), '#3b2a22', { at: [0, y + h * 0.38, 0] });
      y += h;
    }
    b.add(cyl(1.25, 1.25, 3.1, 14, 1, false), '#d9a441', { at: [0, y + 0.3, 0], rot: [0, 0, Math.PI / 2], s: [1, 1, 0.8] });
    for (let i = 0; i < 5; i++) b.add(lathe([[0.001, 0], [0.16, 0], [0.24, 0.2], [0.08, 0.42], [0.02, 0.9], [0.001, 0.9]], 8), '#ffd257', { at: [-1.2 + i * 0.6, y + 1.35, 0], glow: 0.6 });
  });
}

const round = (r: number) => (a: number): [number, number] => { const k = r * (1 + 0.05 * Math.sin(a * 5) + 0.03 * Math.sin(a * 11 + 1)); return [Math.cos(a) * k, Math.sin(a) * k]; };
function islet(b: Batch, l: Batch, at: V3, r: number, seed: number, palms: number, trees: number) {
  const e = round(r);
  underside(b, at, e, 6 + r * 0.9, seed);
  const S = 72, g = new THREE.Color('#79ad48'), g2 = new THREE.Color('#5f9540');
  for (let i = 0; i < S; i++) {
    const a = e((i / S) * Math.PI * 2), c = e(((i + 1) / S) * Math.PI * 2);
    b.tri([at[0], at[1] + r * 0.05, at[2]], [at[0] + c[0] * 1.006, at[1] - 0.34, at[2] + c[1] * 1.006], [at[0] + a[0] * 1.006, at[1] - 0.34, at[2] + a[1] * 1.006], [0, 1, 0], g, g2, g2);
  }
  const R = rng(seed + 9);
  for (let i = 0; i < palms; i++) { const a = R() * 6.28, q = r * (0.4 + R() * 0.35); palm(b, l, at[0] + Math.cos(a) * q, at[2] + Math.sin(a) * q, 5 + R() * 3, a, at[1]); }
  for (let i = 0; i < trees; i++) { const a = R() * 6.28, q = r * R() * 0.7, s = 1.2 + R(); b.add(cyl(0.16, 0.24, s * 1.6, 6), '#7b5f47', { at: [at[0] + Math.cos(a) * q, at[1] + s * 0.7, at[2] + Math.sin(a) * q] }); foliage(l, [at[0] + Math.cos(a) * q, at[1] + s * 2.1, at[2] + Math.sin(a) * q], [s * 1.2, s, s * 1.2], 320, 0.55, ['#3d7a31', '#5c9b3c', '#7fb84a'], { sway: 0.25 }); }
}

export function buildScenery(b: Batch, l: Batch) {
  underside(b, [0, 0, 0], (a) => edgePoint(a, 1), 17, 4);
  house(b, l); banyan(b, l);
  for (const [x, z, h, d] of PALMS) palm(b, l, x, z, h, d);
  banana(b, l, -17.4, -5.4, 1.15); banana(b, l, -18.3, -4.0, 0.9); banana(b, l, -16.9, -3.4, 0.75); banana(b, l, 17.6, -9.5, 1.1); banana(b, l, 18.4, -8.2, 0.85);

  // Tulasi pedestal
  b.group([TULASI[0], 0, TULASI[1]], [0, 0, 0], 1, () => {
    b.add(rbox(1.15, 0.24, 1.15, 0.04), '#b5402a', { at: [0, 0.12, 0] }); b.add(rbox(0.86, 0.22, 0.86, 0.04), '#fff4e0', { at: [0, 0.34, 0] });
    b.add(rbox(0.62, 0.72, 0.62, 0.05), '#e8893a', { at: [0, 0.78, 0], grad: [0.85, 1.05] }); b.add(rbox(0.82, 0.16, 0.82, 0.04), '#fff4e0', { at: [0, 1.2, 0] });
    for (const r of [0, 1, 2, 3]) b.group([0, 0.78, 0], [0, (r * Math.PI) / 2, 0], 1, () => { b.add(cap(0.13, 0.12, 4, 8), '#7a2c1c', { at: [0, 0, 0.31], s: [1, 1, 0.3] }); });
    b.add(sph(0.05, 6, 5), '#ffce5c', { at: [0, 0.74, 0.35], s: [0.8, 1.6, 0.8], glow: 3 });
    foliage(l, [0 + TULASI[0], 1.72, TULASI[1]], [0.42, 0.52, 0.42], 190, 0.17, ['#4c7a3a', '#6b9a4a', '#7a5a7a'], { sway: 0.12 });
  });

  // Cow shed: palm thatch on poles
  b.group([SHED[0], 0, SHED[1]], [0, 0, 0], 1, () => {
    for (const [x, z] of [[-2.2, -1.2], [2.2, -1.2], [-2.2, 1.2], [2.2, 1.2]]) b.add(cyl(0.09, 0.11, 2.1, 8), '#7b5636', { at: [x, 1.05, z] });
    for (const s of [-1, 1]) for (let r = 0; r < 6; r++) for (let i = 0; i < 30; i++) {
      const t = r / 6; b.add(box(0.2, 0.05, 0.56), ['#c9a55c', '#b8934c', '#d6b56c', '#a98544'][Math.floor(b.rand() * 4)], { at: [-2.6 + i * 0.18, 3.05 - t * 1.2 + (b.rand() - 0.5) * 0.05, s * (0.15 + t * 1.7)], rot: [s * 0.62, (b.rand() - 0.5) * 0.15, 0], jitter: 0.1 });
    }
    b.add(cyl(0.12, 0.12, 5.4, 8), '#a98544', { at: [0, 3.14, 0], rot: [0, 0, Math.PI / 2] });
    b.add(rbox(2.6, 0.42, 0.62, 0.05), '#8a5a34', { at: [0, 0.4, -0.85], grad: [0.75, 1] });
    for (let i = 0; i < 40; i++) b.add(box(0.03, 0.03, 0.5), '#c8b45a', { at: [(b.rand() - 0.5) * 2.3, 0.62, -0.85 + (b.rand() - 0.5) * 0.4], rot: [b.rand(), b.rand() * 6, 0] });
  });

  // Temple bell on a stone frame
  b.group([BELL[0], groundY(...BELL), BELL[1]], [0, 0.5, 0], 1, () => {
    for (const s of [-1, 1]) { b.add(rbox(0.3, 2.5, 0.3, 0.04), '#a99a86', { at: [s * 0.78, 1.25, 0], grad: [0.72, 1.02] }); b.add(rbox(0.5, 0.26, 0.5, 0.05), '#968875', { at: [s * 0.78, 0.13, 0] }); }
    b.add(rbox(2.3, 0.3, 0.42, 0.05), '#b3a58f', { at: [0, 2.6, 0] }); b.add(rbox(1.5, 0.2, 0.36, 0.05), '#a99a86', { at: [0, 2.84, 0] });
  });

  horse(b, [HORSES[0] - 0.95, groundY(...HORSES), HORSES[1]], 0.35, 0.82, '#d07a48'); horse(b, [HORSES[0] + 0.95, groundY(...HORSES), HORSES[1] + 0.1], 0.1, 0.92, '#f2ead8');

  // Pond steps, stones and reeds
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2; if (a > 1.2 && a < 1.95) continue;
    const x = POND.x + Math.cos(a) * (POND.rx + 0.05), z = POND.z + Math.sin(a) * (POND.rz + 0.05);
    b.add(rough(ico(0.3 + b.rand() * 0.16, 1), 0.06, 4, i), ['#b3a58f', '#9c8f7e', '#c4b69c', '#8f8576'][i % 4], { at: [x, groundY(x, z) + 0.12, z], s: [1.2, 0.7, 1], flat: true, jitter: 0.1 });
  }
  for (let i = 0; i < 3; i++) b.add(rbox(2.2 - i * 0.2, 0.16, 0.5, 0.03), '#c9b99c', { at: [POND.x - 2.4, -0.02 - i * 0.18, POND.z - POND.rz + 0.1 + i * 0.36] });
  // rocks and shrubs around the rim
  for (let i = 0; i < 90; i++) {
    const a = b.rand() * 6.283, [ex, ez] = edgePoint(a, 0.9 + b.rand() * 0.07);
    if (inHouse(ex, ez, 1) || pathDist(ex, ez) < 0.5 || pondDist(ex, ez) < 1.4) continue;
    if (i % 3 === 0) b.add(rough(ico(0.3 + b.rand() * 0.45, 1), 0.08, 3, i), i % 2 ? '#a39684' : '#8c8272', { at: [ex, groundY(ex, ez) + 0.1, ez], s: [1.2, 0.8, 1], flat: true, jitter: 0.12 });
    else foliage(l, [ex, groundY(ex, ez) + 0.35, ez], [0.6 + b.rand() * 0.4, 0.5 + b.rand() * 0.25, 0.6 + b.rand() * 0.3], 120, 0.3, ['#3f7f33', '#5c9b3c', '#7fb84a'], { sway: 0.14, flower: ['#e63b5a', '#ffb01f', '#fff4e0', '#e0399a'][i % 4], flowerRate: i % 2 ? 0.16 : 0 });
  }
  // Signboard by the field, clay pots by the path
  b.add(cyl(0.05, 0.06, 1.1, 7), '#7b5636', { at: [-4.4, 0.55, 5.9] }); b.add(rbox(1.0, 0.5, 0.08, 0.04), '#a8723f', { at: [-4.4, 1.05, 5.94], rot: [0, 0.25, 0.03] }); b.add(rbox(0.86, 0.36, 0.03, 0.02), '#f1dcb0', { at: [-4.385, 1.05, 5.99], rot: [0, 0.25, 0.03] });

  // Far islands and hills, softened by the fog
  islet(b, l, [-40, -4, -96], 17, 21, 6, 6); gopuram(b, [-40, -3.4, -98], 1.35);
  islet(b, l, [46, -5, -104], 12, 33, 6, 4); islet(b, l, [88, -7, -62], 9, 45, 4, 3); islet(b, l, [-96, -6, -52], 9, 57, 4, 2); islet(b, l, [8, 2, -165], 13, 61, 5, 6);
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + (i - 4) * 0.24 + Math.sin(i * 7) * 0.05, d = 230 + (i % 3) * 26, h = 46 + ((i * 29) % 34);
    b.add(rough(new THREE.ConeGeometry(38 + (i % 4) * 9, h, 22, 9), 3.4, 0.09, i), '#4f8f8c', { at: [Math.cos(a) * d, h / 2 - 28, Math.sin(a) * d], flat: true, jitter: 0.14, grad: [1.1, 0.8] });
  }
}

/** Second island with a mango grove, shown once it is bought. */
export function buildLand(b: Batch, l: Batch) {
  islet(b, l, [LAND.x, 0.12, LAND.z], LAND.r, 77, 2, 0);
  const R = rng(5);
  for (const [x, z, s] of [[-3.4, -3.6, 1.25], [3.2, -3.2, 1.45], [4.6, 2.6, 1.15], [-1, -6, 1.05], [0.6, 4.8, 1.1]] as const) {
    const X = LAND.x + x, Z = LAND.z + z, y = groundY(X, Z);
    b.add(limb([[X, y - 0.2, Z], [X + 0.1, y + s, Z], [X - 0.05, y + 2 * s, Z + 0.1]], (t) => 0.3 * s - t * 0.12, 8, 7), '#7b5f47');
    foliage(l, [X, y + 2.9 * s, Z], [1.75 * s, 1.35 * s, 1.7 * s], 900, 0.42, ['#2f6f36', '#438a38', '#5fa042'], { sway: 0.25 });
    b.add(rough(ico(1, 2), 0.08, 2), '#2c5a2a', { at: [X, y + 2.9 * s, Z], s: [1.35 * s, s, 1.3 * s], sway: 0.2 });
    for (let i = 0; i < 12; i++) { const a = R() * 6.28; b.add(sph(0.13, 8, 7), i % 3 ? '#ffb52e' : '#d9632e', { at: [X + Math.cos(a) * 1.5 * s, y + (2.1 + R() * 0.9) * s, Z + Math.sin(a) * 1.5 * s], s: [0.9, 1.25, 0.9], sway: 0.25 }); }
  }
  // rope bridge
  const n = 26;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = 20.2 + t * 9.2, y = groundY(x, 2.4) - 0.05, z = 2.4;
    b.add(rbox(0.32, 0.08, 1.7, 0.02), i % 2 ? '#a8723f' : '#96643a', { at: [x, y, z], rot: [0, (R() - 0.5) * 0.08, 0] });
    if (i % 3 === 0) for (const s of [-1, 1]) { b.add(cyl(0.05, 0.06, 0.95, 6), '#6b4024', { at: [x, y + 0.42, z + s * 0.84] }); }
    if (i) for (const s of [-1, 1]) for (const h of [0.85, 0.45]) { const x0 = 20.2 + ((i - 1) / n) * 9.2; b.add(limb([[x0, groundY(x0, 2.4) - 0.05 + h, z + s * 0.84], [x, y + h, z + s * 0.84]], () => 0.025, 1, 4), '#d8b45e'); }
  }
  for (let i = 0; i < 24; i++) { const a = R() * 6.28, q = 3 + R() * 5.4, X = LAND.x + Math.cos(a) * q, Z = LAND.z + Math.sin(a) * q; foliage(l, [X, groundY(X, Z) + 0.18, Z], [0.4, 0.3, 0.4], 46, 0.22, ['#5c9b3c', '#7fb84a'], { sway: 0.1, flower: ['#ffb01f', '#fff4e0', '#e0399a'][i % 3], flowerRate: 0.35 }); }
}

/** Dense grass. Each tuft is five bent blades; colour comes from the painted ground so it blends. */
export function buildGrass(canvas: HTMLCanvasElement, count: number, land = false) {
  const px = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  const g = new THREE.BufferGeometry();
  const pos: number[] = [], t: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.33 + 0.3, r = 0.05 + (i % 3) * 0.035, cx = Math.cos(a) * r, cz = Math.sin(a) * r, h = 0.62 + ((i * 7) % 5) * 0.1, lx = Math.cos(a) * 0.2, lz = Math.sin(a) * 0.2, w = 0.032, nx = -Math.sin(a) * w, nz = Math.cos(a) * w;
    const A = [cx - nx, 0, cz - nz], B = [cx + nx, 0, cz + nz], C = [cx - nx * 0.7 + lx * 0.35, h * 0.55, cz - nz * 0.7 + lz * 0.35], D = [cx + nx * 0.7 + lx * 0.35, h * 0.55, cz + nz * 0.7 + lz * 0.35], E = [cx + lx, h, cz + lz];
    for (const p of [A, B, D, A, D, C, C, D, E]) { pos.push(...p); t.push(p[1] / 0.9); }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
  const mesh = new THREE.InstancedMesh(g, patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85 }), {
    key: 'grass',
    vHead: 'attribute float aT; varying float vT; uniform vec3 uFoot;\n',
    vMain: `vT=aT; { vec3 o=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz; vec3 w=inst(instanceMatrix,windAt(o)*.6); float b=aT*aT;
      vec3 push=o-uFoot; float d=length(push.xz); push/=max(d,.01); float pr=smoothstep(.9,.1,d)*b; push=inst(instanceMatrix,push)*.6;
      transformed.xz+=w.xz*b*1.5+push.xz*pr*.5; transformed.y-=pr*.25; }`,
    fHead: 'varying float vT;\n', fNormal: 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;\n',
    fColor: 'diffuseColor.rgb*=mix(.62,1.42,vT);',
    fOut: 'outgoingLight+=diffuseColor.rgb*uSunCol*pow(max(dot(-normalize(cameraPosition-vW),uSun),0.),3.)*.8*vT;',
    uniforms: { uFoot },
  }), count);
  const R = rng(land ? 12 : 11), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  let n = 0;
  for (let i = 0; i < count * 4 && n < count; i++) {
    let x: number, z: number;
    if (land) { const a = R() * 6.283, r = Math.sqrt(R()) * (LAND.r - 0.4); x = LAND.x + Math.cos(a) * r; z = LAND.z + Math.sin(a) * r; c.set('#79ad48').multiplyScalar(0.85 + R() * 0.3); }
    else {
      x = (R() * 2 - 1) * RX; z = (R() * 2 - 1) * RZ;
      if (rim(x, z) > 0.985 || inField(x, z, 0.75) || inNursery(x, z, 0.3) || inHouse(x, z, 0.4) || pondDist(x, z) < 1.03 || hyp(x, z, WELL) < 1.3) continue;
      if (pathDist(x, z) < 0.08 + R() * 0.25 || hyp(x, z, KOLAM) < 3.9 || hyp(x, z, FLOOR) < 3.4 || hyp(x, z, BANYAN) < 2.6 || (Math.abs(x - SHED[0]) < 3 && Math.abs(z - SHED[1] - 0.5) < 2)) continue;
      const k = (Math.floor(((z + RZ) / (2 * RZ)) * px.height) * px.width + Math.floor(((x + RX) / (2 * RX)) * px.width)) * 4;
      c.setRGB(px.data[k] / 255, px.data[k + 1] / 255, px.data[k + 2] / 255, THREE.SRGBColorSpace);
    }
    const s = 0.3 + R() * 0.32 + (land ? 0 : 0.34 * Math.min(1, Math.max(0, pathDist(x, z) - 0.3) / 2.5) * (rim(x, z) > 0.8 ? 1.2 : 0.7));
    m.compose(new THREE.Vector3(x, groundY(x, z) - 0.03, z), q.setFromEuler(e.set(0, R() * 6.28, 0)), new THREE.Vector3(s, s * (0.75 + R() * 0.5), s));
    mesh.setMatrixAt(n, m); mesh.setColorAt(n, c); n++;
  }
  mesh.count = n; mesh.receiveShadow = true; mesh.frustumCulled = false;
  return mesh;
}
export const uFoot = { value: new THREE.Vector3(99, 0, 99) };

/** Flower beds along the paths: bought once, or planted by focus sessions one at a time. */
export function buildFlowers() {
  const spots: [number, number][] = [];
  const R = rng(8);
  for (const p of PATHS) for (let i = 1; i < p.pts.length; i++) {
    const [ax, az] = p.pts[i - 1], [bx, bz] = p.pts[i], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
    for (let d = 0.3; d < L; d += 0.42) for (const s of [-1, 1]) {
      const o = p.w * 0.5 + 0.3 + R() * 0.3, x = ax + ((bx - ax) * d) / L + nx * o * s, z = az + ((bz - az) * d) / L + nz * o * s;
      if (rim(x, z) < 0.93 && pathDist(x, z) > 0.12 && !inField(x, z, 0.7) && !inNursery(x, z, 0.4) && hyp(x, z, KOLAM) > 4.1 && !inHouse(x, z, 0.2) && pondDist(x, z) > 1.15 && hyp(x, z, FLOOR) > 3.4) spots.push([x, z]);
    }
  }
  spots.sort((a, b) => hyp(...a, KOLAM) - hyp(...b, KOLAM));
  const b = new Batch();
  const pet = new THREE.Color('#ffffff'), pet2 = new THREE.Color('#ffd9a0');
  b.add(cyl(0.012, 0.016, 0.42, 4), '#4c8a36', { at: [0, 0.21, 0], sway: (p) => p.y * 0.6 });
  b.add(sph(0.08, 7, 5), '#4c8a36', { at: [0.05, 0.14, 0], s: [1.6, 0.4, 0.7] }); b.add(sph(0.08, 7, 5), '#5c9b3c', { at: [-0.05, 0.22, 0.02], s: [1.6, 0.4, 0.7] });
  for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) b.add(sph(0.05, 5, 4), r === 2 ? pet2 : pet, { at: [Math.cos(i * 0.7 + r) * (0.1 - r * 0.036), 0.42 + r * 0.035, Math.sin(i * 0.7 + r) * (0.1 - r * 0.036)], s: [1, 0.7, 1], sway: 0.25 });
  const mesh = new THREE.InstancedMesh(b.build(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), {
    key: 'flower', vHead: 'attribute float aSway;\n', vMain: `{ vec3 o=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz; transformed+=inst(instanceMatrix,windAt(o))*aSway; }`,
  }), spots.length);
  const m = new THREE.Matrix4(), cols = ['#ff9d0a', '#ffc21a', '#ff7a1a', '#fff6e6', '#ffb01f'];
  spots.forEach(([x, z], i) => {
    const s = 0.85 + R() * 0.6;
    m.compose(new THREE.Vector3(x, groundY(x, z) - 0.02, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, R() * 6, 0)), new THREE.Vector3(s, s, s));
    mesh.setMatrixAt(i, m); mesh.setColorAt(i, new THREE.Color(cols[Math.floor(R() * cols.length)]));
  });
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.count = 0; mesh.frustumCulled = false;
  return { mesh, spots };
}

/** Ornamental plants from the shop, all in the same two draw calls. `light` uses fewer leaves. */
export function buildPlants(b: Batch, l: Batch, plants: readonly Planting[], light: boolean) {
  const some = (n: number) => (light ? Math.round(n * 0.45) : n), leaf = light ? 1.4 : 1;
  for (const { id, plot } of plants) {
    const [x, z] = PLOTS_AT[plot], wet = id === 'waterLily' || id === 'reeds', y = wet ? -0.1 : groundY(x, z), turn = x * 3 + z;
    if (id === 'croton') {
      b.add(lathe([[0.001, 0], [0.24, 0], [0.36, 0.36], [0.4, 0.38], [0.4, 0.47], [0.34, 0.47], [0.001, 0.42]], 16), '#b5532f', { at: [x, y - 0.02, z], grad: [0.75, 1.1] }); b.add(torus(0.33, 0.02, 6.3, 5, 18), '#fff0d8', { at: [x, y + 0.28, z], rot: [Math.PI / 2, 0, 0] });
      for (let i = 0; i < 4; i++) b.add(cyl(0.02, 0.03, 0.6, 5), '#6b4a2c', { at: [x + Math.cos(i * 1.6) * 0.09, y + 0.65, z + Math.sin(i * 1.6) * 0.09], rot: [Math.sin(i * 1.6) * 0.2, 0, -Math.cos(i * 1.6) * 0.2] });
      const cols = ['#c5402c', '#e6a52e', '#4f8a33', '#8f2b3c', '#d9762b']; for (let i = 0; i < some(26); i++) l.group([x, y + 0.55 + (i % 5) * 0.12, z], [0, i * 2.4 + turn, 1.0 - (i % 5) * 0.08], 1, () => frond(l, 0.62, 0.35, 0.13 * leaf, 4, cols[i % 5], cols[(i * 2 + 1) % 5], 0.25));
    } else if (id === 'hibiscus') {
      for (let i = 0; i < 4; i++) b.add(limb([[x, y - 0.05, z], [x + Math.cos(i * 1.6) * 0.2, y + 0.4, z + Math.sin(i * 1.6) * 0.2], [x + Math.cos(i * 1.6) * 0.32, y + 0.8, z + Math.sin(i * 1.6) * 0.32]], (t) => 0.045 - t * 0.02, 4, 5), '#6b4a2c');
      foliage(l, [x, y + 0.82, z], [0.68, 0.62, 0.68], some(340), 0.24 * leaf, ['#2f6f33', '#3f8a38', '#5a9e40'], { sway: 0.1 });
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4 + turn, up = 0.15 + (i % 4) * 0.27, q = Math.cos(up);
        b.group([x + Math.sin(a) * q * 0.72, y + 0.82 + Math.sin(up) * 0.68, z + Math.cos(a) * q * 0.72], [0, a, 0], 1, () => b.group([0, 0, 0], [-up, 0, 0], 1.15, () => {
          for (let k = 0; k < 5; k++) b.add(sph(0.085, light ? 6 : 8, 5), k % 2 ? '#d9203c' : '#e8364a', { at: [Math.cos(k * 1.257) * 0.075, Math.sin(k * 1.257) * 0.075, 0], rot: [0, 0, k * 1.257], s: [1.15, 0.85, 0.28], sway: 0.1 });
          b.add(cyl(0.01, 0.012, 0.15, 5), '#ffd257', { at: [0, 0, 0.08], rot: [Math.PI / 2, 0, 0], sway: 0.1 }); b.add(sph(0.022, 6, 5), '#ffc21a', { at: [0, 0, 0.15], sway: 0.1 });
        }));
      }
    } else if (id === 'oleander') {
      for (let i = 0; i < 6; i++) { const a = i * 1.05 + turn, X = x + Math.cos(a) * 0.34, Z = z + Math.sin(a) * 0.34, h = 1.5 + (i % 3) * 0.28; b.add(limb([[x + Math.cos(a) * 0.08, y - 0.05, z + Math.sin(a) * 0.08], [x + Math.cos(a) * 0.2, y + h * 0.5, z + Math.sin(a) * 0.2], [X, y + h, Z]], (t) => 0.035 - t * 0.015, 5, 5), '#7a6a4a', { sway: (p) => Math.max(0, p.y - y) * 0.06 }); foliage(l, [x + (X - x) * 0.85, y + h * 0.72, z + (Z - z) * 0.85], [0.26, h * 0.42, 0.26], some(110), 0.26 * leaf, ['#4a7f45', '#5f9650', '#3d6f3c'], { sway: 0.14 }); for (let k = 0; k < 7; k++) b.add(sph(0.068, 7, 5), k % 3 ? '#f07aa6' : '#ffc0d6', { at: [X + Math.cos(k * 0.9) * 0.12 * (k ? 1 : 0), y + h + 0.05 + (k % 2) * 0.06, Z + Math.sin(k * 0.9) * 0.12 * (k ? 1 : 0)], s: [1.2, 0.75, 1.2], sway: 0.14 }); }
    } else if (id === 'waterLily') {
      for (let i = 0; i < 6; i++) { const a = i * 1.05 + turn, q = i ? 0.52 : 0, r = 0.27 + (i % 3) * 0.05; b.add(new THREE.CircleGeometry(r, 14, 0.25, 5.8).rotateX(-Math.PI / 2), i % 2 ? '#3f7f45' : '#5c9b4c', { at: [x + Math.cos(a) * q, y + 0.055 + i * 0.002, z + Math.sin(a) * q * 0.75], rot: [0, a * 2, 0] }); }
      for (let i = 0; i < 4; i++) { const a = i * 2.1 + turn, q = 0.14 + i * 0.1, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q * 0.75, h = 0.34 + (i % 2) * 0.12; b.add(cyl(0.014, 0.016, h, 5), '#4c7a3a', { at: [X, y + h / 2, Z] }); b.group([X, y + h, Z], [0, a, 0], 1.15, () => { for (let w = 0; w < 2; w++) for (let k = 0; k < 7; k++) { const t = k * 0.9 + w * 0.45; b.add(sph(0.1, 6, 5), w ? '#8fb2f5' : '#5a7fe0', { at: [Math.cos(t) * (0.1 - w * 0.035), 0.03 + w * 0.03, Math.sin(t) * (0.1 - w * 0.035)], rot: [0, -t, 0.6 + w * 0.4], s: [1.35, 0.26, 0.5] }); } b.add(sph(0.04, 7, 5), '#ffd257', { at: [0, 0.07, 0] }); }); }
    } else {
      for (let i = 0; i < some(34); i++) { const a = i * 2.4 + turn, q = 0.09 * Math.sqrt(i), X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q * 0.7, h = 1.05 + ((i * 7) % 5) * 0.14, sway = (p: THREE.Vector3) => Math.max(0, p.y - y) * 0.16; b.add(limb([[X, y - 0.2, Z], [X + Math.cos(a) * 0.05, y + h * 0.6, Z + Math.sin(a) * 0.05], [X + Math.cos(a) * 0.17, y + h, Z + Math.sin(a) * 0.17]], (t) => 0.02 * leaf * (1 - t * 0.6), 4, 4), i % 3 ? '#5f9a3e' : '#86b34e', { sway }); if (i % 4 === 0) b.add(cap(0.045, 0.17, 4, 8), '#7a4a28', { at: [X + Math.cos(a) * 0.17, y + h + 0.06, Z + Math.sin(a) * 0.17], sway: h * 0.16 }); }
    }
  }
}

/** Lotus pond and the waterfall that spills from it over the edge of the island. */
export function buildPond() {
  const grp = new THREE.Group();
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 56).rotateX(-Math.PI / 2).scale(POND.rx * 1.02, 1, POND.rz * 1.02), waterMaterial({ deep: '#1f6b78', shallow: '#66b8b4', alpha: 0.9 }));
  water.position.set(POND.x, -0.1, POND.z);
  grp.add(water);
  const b = new Batch(), R = rng(17);
  for (let i = 0; i < 26; i++) {
    const a = R() * 6.28, r = Math.sqrt(R()) * 0.86, x = POND.x + Math.cos(a) * r * POND.rx, z = POND.z + Math.sin(a) * r * POND.rz, s = 0.24 + R() * 0.24;
    if (x > POND.x - 0.8 && x < POND.x + 0.9 && z > POND.z + 0.8) continue;
    b.add(new THREE.CircleGeometry(s, 16, 0.25, 5.8).rotateX(-Math.PI / 2), i % 3 ? '#4f9a4a' : '#6fb553', { at: [x, -0.07 + i * 0.0007, z], rot: [0, R() * 6, 0] });
    if (i % 3 === 0) b.group([x, 0.04, z], [0, R() * 6, 0], 0.9 + R() * 0.4, () => {
      for (let q = 0; q < 3; q++) for (let k = 0; k < 7; k++) b.add(sph(0.1, 6, 5), ['#f7a8c8', '#f27fb0', '#ffd2e2'][q], { at: [Math.cos(k * 0.9 + q * 0.4) * (0.15 - q * 0.045), 0.03 + q * 0.05, Math.sin(k * 0.9 + q * 0.4) * (0.15 - q * 0.045)], rot: [0, -(k * 0.9 + q * 0.4), 0.6 + q * 0.35], s: [1.5, 0.32, 0.72] });
      b.add(sph(0.05, 6, 5), '#ffd257', { at: [0, 0.12, 0] });
    });
  }
  const pads = new THREE.Mesh(b.build(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), { key: 'pads' }));
  pads.receiveShadow = true;
  grp.add(pads);
  // waterfall: runs from the pond's front to the rim, then drops
  const pts: number[] = [], uv: number[] = [], idx: number[] = [];
  const path: V3[] = [];
  const z0 = POND.z + POND.rz * 0.86;
  let ze = z0; while (rim(POND.x, ze) < 1.0) ze += 0.05;
  for (let i = 0; i <= 8; i++) path.push([POND.x, -0.08 - i * 0.018, z0 + ((ze - z0) * i) / 8]);
  for (let i = 1; i <= 22; i++) { const t = i / 22; path.push([POND.x, -0.22 - t * t * 21, ze + 0.15 + Math.sqrt(t) * 1.9]); }
  let len = 0;
  path.forEach((p, i) => { if (i) len += Math.hypot(p[1] - path[i - 1][1], p[2] - path[i - 1][2]); const w = 0.62 + Math.max(0, i - 8) * 0.03; for (const s of [-1, 1]) { pts.push(p[0] + s * w, p[1], p[2]); uv.push(s * 0.5 + 0.5, len); } if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fg.setIndex(idx); fg.computeVertexNormals();
  const fall = new THREE.Mesh(fg, new THREE.ShaderMaterial({
    uniforms: { ...G, uLen: { value: len } }, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: SHARED + NOISE + `varying vec2 vU; uniform float uLen; void main(){
      float sp=vU.y*(vU.y<4.?1.:.6)-uTime*3.2; float n=vn(vec2(vU.x*9.,sp*1.6))*.6+vn(vec2(vU.x*22.,sp*3.1))*.4;
      vec3 c=mix(vec3(.36,.7,.77),vec3(1.),smoothstep(.45,.8,n))*mix(vec3(1.),uCloudLit,.5); c*=mix(1.,.45,uNight);
      float e=smoothstep(0.,.14,vU.x)*smoothstep(1.,.86,vU.x); float a=e*(.62+.38*n)*(1.-smoothstep(uLen*.45,uLen,vU.y+n*4.));
      gl_FragColor=vec4(c,a); }`,
  }));
  fall.renderOrder = 4;
  grp.add(fall);
  return grp;
}

export function waterMaterial(o: { deep: string; shallow: string; alpha: number }, extra: { uniforms?: Record<string, { value: unknown }>; frag?: string; head?: string; vHead?: string; vert?: string } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...G, uDeep: { value: new THREE.Color(o.deep) }, uShallow: { value: new THREE.Color(o.shallow) }, uA: { value: o.alpha }, uRipple: { value: 1 }, ...extra.uniforms },
    vertexShader: `varying vec3 vP; varying vec2 vU; ${extra.vHead ?? ''} ${extra.head ?? ''} void main(){ vU=uv; vec3 q=position; ${extra.vert ?? ''} vec4 w=modelMatrix*vec4(q,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,    fragmentShader: SHARED + NOISE + SKY + /* glsl */ `
      varying vec3 vP; varying vec2 vU; uniform vec3 uDeep,uShallow; uniform float uA,uRipple;
      ${extra.head ?? ''}
      ${extra.uniforms ? 'uniform float uMud;' : 'const float uMud=0.;'}
      float hh(vec2 p){ return vn(p*1.7+uTime*vec2(.35,.22))+.5*vn(p*3.9-uTime*vec2(.5,-.32)); }
      void main(){
        vec2 p=vP.xz; float e=.06;
        float h=hh(p); vec3 n=normalize(vec3((h-hh(p+vec2(e,0.)))*uRipple*1.1,1.,(h-hh(p+vec2(0.,e)))*uRipple*1.1));
        vec3 v=normalize(cameraPosition-vP); vec3 r=reflect(-v,n); r.y=abs(r.y);
        float f=.06+.94*pow(1.-max(dot(n,v),0.),4.);
        vec3 body=mix(uDeep,uShallow,smoothstep(.3,1.1,h)); body=mix(body,vec3(.36,.22,.12),uMud);
        body*=mix(vec3(1.),uSkyMid*1.3,.45)*mix(1.,.42,uNight);
        vec3 c=mix(body,skyCol(r),clamp(f*1.25+.12,0.,.92));
        float g=pow(max(dot(r,uSun),0.),220.); c+=uSunCol*g*5.;
        float sp=smoothstep(.985,1.,vn(p*7.+uTime*.6))*.0; c+=sp;
        float a=clamp(uA+f*.5,0.,1.);
        ${extra.frag ?? ''}
        gl_FragColor=vec4(c,a);
      }`,
  });
}
export { box, cap, cyl, dome, ico, rbox, sph };
