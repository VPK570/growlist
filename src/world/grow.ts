import * as THREE from 'three';
import { shadow } from './field';
import type { Batch } from './geo';

/**
 * A model that can stand half built. Every triangle has a key from 0 to 1, the
 * triangles are sorted by it, and showing a share of the model only moves the
 * end of the draw range. So a half-dug well costs less to draw than a whole one.
 */
export class Grow {
  mesh: THREE.Mesh; private keys: Float32Array;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, key: (tri: number, x: number, y: number, z: number) => number) {
    const P = geo.attributes.position, N = P.count / 3, raw = new Float32Array(N);
    for (let t = 0; t < N; t++) { const i = t * 3; raw[t] = key(t, (P.getX(i) + P.getX(i + 1) + P.getX(i + 2)) / 3, (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3, (P.getZ(i) + P.getZ(i + 1) + P.getZ(i + 2)) / 3); }
    const order = Array.from({ length: N }, (_, i) => i).sort((a, b) => raw[a] - raw[b] || a - b);
    for (const a of Object.values(geo.attributes) as THREE.BufferAttribute[]) {
      const from = a.array.slice(), w = a.itemSize * 3;
      order.forEach((t, i) => a.array.set(from.subarray(t * w, (t + 1) * w), i * w));
    }
    this.keys = Float32Array.from(order, (t) => raw[t]);
    this.mesh = new THREE.Mesh(geo, mat); shadow(this.mesh); this.range(0, 1);
  }
  /** Shows the parts between two shares. */
  range(from: number, to: number) {
    const a = from <= 0 ? 0 : this.at(from), b = to <= 0 ? 0 : this.at(to);
    this.mesh.geometry.setDrawRange(a * 3, Math.max(0, b - a) * 3); this.mesh.visible = b > a;
  }
  private at(v: number) { let lo = 0, hi = this.keys.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.keys[m] <= v + 1e-4) lo = m + 1; else hi = m; } return lo; }
  /** The same model again, sharing its memory, so another part of it can be shown another way. */
  twin(): Grow { const g = new THREE.BufferGeometry(), t = Object.create(Grow.prototype) as Grow; for (const [k, a] of Object.entries(this.mesh.geometry.attributes)) g.setAttribute(k, a); g.boundingSphere = this.mesh.geometry.boundingSphere; t.keys = this.keys; t.mesh = new THREE.Mesh(g, this.mesh.material); shadow(t.mesh); return t; }
}

/** Notes when each part of a batch appears: call `at` before adding the part. */
export class Steps {
  private m: [number, number][] = [];
  constructor(private b: Batch) {}
  at(key: number) { this.m.push([this.b.count / 3, key]); return this.b; }
  build(mat: THREE.Material) { let i = 0; const m = this.m; return new Grow(this.b.build(), mat, (t) => { while (i + 1 < m.length && t >= m[i + 1][0]) i++; return m[i][1]; }); }
}
