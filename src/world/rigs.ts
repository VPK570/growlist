import * as THREE from 'three';
import { CLOTH, HAIR_COLOURS, SKINS, migrateLook } from '../engine/look';
import type { ExtraId, Look } from '../engine/types';
import { Chain, TORSO, along, cells, faceDepth, facePatch, grid, strip, wrap, type Body, type ChainSpec } from './cloth';
import { Batch, box, cap, cyl, dome, lathe, limb, rbox, sph, torus, type Paint, type PartOpts, type V3 } from './geo';
import { patch, solidMaterial } from './glsl';
import { DEFAULT_LOOK, PAATTI, villager } from './looks';
export { DEFAULT_LOOK, PAATTI, villager };

const skinMat = () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68 }), { key: 'skinned', vHead: 'attribute float aGlow; varying float vGlow;\n', vMain: 'vGlow=aGlow;', fHead: 'varying float vGlow;\n', fOut: 'outgoingLight+=diffuseColor.rgb*(vGlow+.16*mix(1.,.45,uNight));' });
let shared: THREE.Material | null = null;
let toolMat: THREE.Material | null = null;

/** Rigid skinning: each part follows one bone, so a whole character is a single draw call. */
class RigBuilder extends Batch {
  names: string[] = []; at: V3[] = []; parent: number[] = [];
  bone_(name: string, at: V3, parent?: string) { this.names.push(name); this.at.push(at); this.parent.push(parent ? this.names.indexOf(parent) : -1); return this.names.length - 1; }
  p(bone: string, geo: THREE.BufferGeometry, paint: Paint, o: PartOpts = {}) { return this.add(geo, paint, { ...o, bone: this.names.indexOf(bone) }); }
  /** A chain's bones start in a straight line down from where it is tied on. */
  chain(c: ChainSpec) { for (let i = 0; i < c.n; i++) this.bone_(c.name + i, [c.at[0], c.at[1] - i * c.seg, c.at[2]], 'root'); return c; }
  /** Adds a part that bends along a chain. */
  hang(c: ChainSpec, geo: THREE.BufferGeometry, paint: Paint, o: PartOpts = {}) { const first = this.names.indexOf(c.name + 0); return this.add(geo, paint, { ...o, bone: (p) => first + THREE.MathUtils.clamp((c.at[1] - p.y) / c.seg - 0.5, 0, c.n - 1) }); }
  rig() {
    const bones = this.names.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
    this.at.forEach((a, i) => {
      const q = this.parent[i];
      if (q >= 0) { bones[q].add(bones[i]); bones[i].position.set(a[0] - this.at[q][0], a[1] - this.at[q][1], a[2] - this.at[q][2]); } else bones[i].position.set(...a);
    });
    const mesh = new THREE.SkinnedMesh(this.build(true), (shared ??= skinMat()));
    mesh.add(bones[0]); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones));
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    return { mesh, b: Object.fromEntries(this.names.map((n, i) => [n, bones[i]])) as Record<string, THREE.Bone> };
  }
}

export type Pose = 'idle' | 'walk' | 'plough' | 'sow' | 'dig' | 'water' | 'bend' | 'spread' | 'inspect' | 'build' | 'hammer' | 'scare' | 'sweep' | 'cut' | 'cheer' | 'wave' | 'sit' | 'read' | 'sad' | 'draw' | 'pet' | 'swing' | 'sleep' | 'write' | 'study' | 'lap';
export type Tool = 'none' | 'hoe' | 'basket' | 'pot' | 'sickle' | 'broom' | 'book' | 'hammer' | 'seedlings' | 'bag' | 'stick' | 'pen';

const WHITE = new THREE.Color('#ffffff'), GOLD = new THREE.Color('#e8b53c'), RED = new THREE.Color('#d42a4a'), GREEN = new THREE.Color('#2f8f3a'), back = new THREE.Matrix4();
const flipped = (g: THREE.BufferGeometry) => { const i = g.index!; for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); } g.computeVertexNormals(); return g; };
const damp = THREE.MathUtils.damp;
const angDamp = (a: number, b: number, l: number, dt: number) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * (1 - Math.exp(-l * dt)); };

export class Human {
  root = new THREE.Group();
  private mesh!: THREE.SkinnedMesh; private b!: Record<string, THREE.Bone>; private tools: Partial<Record<Tool, THREE.Object3D>> = {}; private hand = new THREE.Group();
  pose: Pose = 'idle'; tool: Tool = 'none'; heading = 0; speed = 0; t = Math.random() * 10; private phase = 0; private blink = 2; private hips0 = 0;
  /** How far a leg can swing inside the clothes, and whether they reach the ankles. */
  private stride = 1; private wrapped = false; private chains: Chain[] = []; private body: Body = { head: new THREE.Matrix4(), torso: new THREE.Matrix4(), skirt: new THREE.Matrix4(), torsoBack: new THREE.Matrix4(), skirtBack: new THREE.Matrix4(), hem: 0.32, skirtScale: new THREE.Vector3(1, 1, 1) };
  /** Look target for the head, or null to look ahead. */
  look: THREE.Vector3 | null = null;
  constructor(look: Look) { this.setLook(look); }

  setLook(look: Look) {
    if (this.mesh) { this.root.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.skeleton.dispose(); }
    const l = look?.clothes ? look : migrateLook(look);
    const r = new RigBuilder(); r.rand = () => 0.5; const chains: ChainSpec[] = [], hang = (c: ChainSpec) => { chains.push(c); return r.chain(c); };
    r.bone_('root', [0, 0, 0]); r.bone_('hips', [0, 0.62, 0], 'root'); r.bone_('skirt', [0, 0.72, 0], 'hips');
    r.bone_('torso', [0, 0.66, 0], 'hips'); r.bone_('head', [0, 1.14, 0], 'torso'); r.bone_('eyes', [0, 1.6, 0.4], 'head');
    for (const [s, k] of [[1, 'L'], [-1, 'R']] as const) { r.bone_('arm' + k, [s * 0.3, 1.06, 0], 'torso'); r.bone_('fore' + k, [s * 0.42, 0.84, 0], 'arm' + k); r.bone_('leg' + k, [s * 0.15, 0.6, 0], 'hips'); }
    const skin = SKINS[l.skin].hex; const hem = this.clothes(r, l, skin, hang); this.head(r, l, skin, hang);
    const { mesh, b } = r.rig();
    this.mesh = mesh; this.b = b; this.hips0 = b.hips.position.y; this.body.hem = hem; const b0 = l.clothes.bottom.id; this.wrapped = b0 === 'saree' || b0 === 'halfSaree' || b0 === 'silkSaree' || b0 === 'silkSkirt'; this.stride = b0 === 'halfSaree' || b0 === 'silkSkirt' ? 0.65 : 0.5; this.root.add(mesh);
    this.chains = chains.map((c) => new Chain(c, Array.from({ length: c.n }, (_, i) => b[c.name + i])));
    b.foreR.add(this.hand); this.hand.position.set(-0.055, -0.26, 0.02);
    if (!Object.keys(this.tools).length) this.makeTools();
    this.drape(0, 0, 0);
  }

  /** Moves braids, long hair, the end of the saree and the towel to where they would hang now. */
  private drape(dt: number, swing: number, drag: number) {
    if (!this.chains.length) return;
    const b = this.b, o = this.body; for (const k of ['hips', 'torso', 'head', 'skirt'] as const) b[k].updateMatrix();
    o.torso.multiplyMatrices(b.hips.matrix, b.torso.matrix); o.head.multiplyMatrices(o.torso, b.head.matrix); o.skirt.multiplyMatrices(b.hips.matrix, b.skirt.matrix);
    // From where each part was modelled to where it is now.
    o.torso.multiply(back.makeTranslation(0, -0.66, 0)); o.head.multiply(back.makeTranslation(0, -1.14, 0)); o.skirt.multiply(back.makeTranslation(0, -0.72, 0));
    o.torsoBack.copy(o.torso).invert(); o.skirtBack.copy(o.skirt).invert(); o.skirtScale.copy(b.skirt.scale);
    for (const c of this.chains) c.update(dt, o, swing, drag, b.torso.rotation.y + (c.spec.on === 'head' ? b.head.rotation.y : 0));
  }

  /** Body, top and lower garment. Returns the skirt's radius at the hem. */
  private clothes(r: RigBuilder, l: Look, skin: string, hang: (c: ChainSpec) => ChainSpec) {
    const { top, bottom } = l.clothes, on = (x: ExtraId) => l.extras.includes(x);
    const dye = (hex: string) => { const c = new THREE.Color(hex); return { c, deep: c.clone().multiplyScalar(0.66), pale: c.clone().lerp(WHITE, 0.5) }; };
    const T = dye(CLOTH[top.colour].hex), B = dye(CLOTH[bottom.colour].hex), goldTrim = bottom.colour === 'gold' ? new THREE.Color('#b3263a') : GOLD, blouse = top.id === 'blouse', jubba = top.id === 'jubba', silk = bottom.id === 'silkSaree', draped = silk || bottom.id === 'saree' || bottom.id === 'halfSaree';
    // legs and feet
    for (const [s, k] of [[1, 'L'], [-1, 'R']] as const) {
      r.p('leg' + k, cap(0.1, 0.36, 5, 12), skin, { at: [s * 0.15, 0.32, 0] });
      r.p('leg' + k, cap(0.105, 0.13, 5, 12), skin, { at: [s * 0.15, 0.08, 0.07], rot: [Math.PI / 2, 0, 0], s: [1, 1, 0.75] });
      r.p('leg' + k, cap(0.115, 0.15, 4, 12), '#6b3c22', { at: [s * 0.15, 0.025, 0.07], rot: [Math.PI / 2, 0, 0], s: [1, 1, 0.28] });
    }
    // chest: a blouse stops at the collarbones, a shirt hangs over the waist
    const oval: V3 = [1.06, 1, 0.86];
    r.p('torso', lathe([[0.001, 0.58], [0.25, 0.6], [0.29, 0.72], [0.29, 0.88], [0.25, 1.04], ...(blouse ? [[0.222, 1.08]] as [number, number][] : [[0.17, 1.15], [0.12, 1.185]] as [number, number][])], 22), T.c, { grad: [0.86, 1.06], s: oval });
    if (blouse) { r.p('torso', lathe([[0.215, 1.07], [0.17, 1.15], [0.1, 1.2], [0.001, 1.2]], 22), skin, { s: oval }); r.p('torso', torus(0.224, 0.013, 6.3, 6, 26), top.colour === 'gold' ? '#b3263a' : GOLD, { at: [0, 1.08, 0], rot: [Math.PI / 2, 0, 0], s: [1.06, 0.86, 1] }); }
    r.p('torso', cyl(0.095, 0.11, 0.14, 12), skin, { at: [0, 1.2, 0] });
    if (!blouse && bottom.id !== 'silkSkirt') r.p('torso', lathe([[0.3, 0.9], [0.312, 0.78], [0.338, 0.66], [0.325, 0.655], [0.29, 0.74]], 24), T.c, { grad: [0.82, 1], s: [1.06, 1, 0.92] });
    if (top.id === 'shirt') {
      for (let i = 0; i < 4; i++) r.p('torso', sph(0.016, 6, 5), top.colour === 'white' ? '#b9a98a' : '#fff8ea', { at: [0, 0.76 + i * 0.09, along(TORSO, 0.76 + i * 0.09) * 0.86 + 0.018] });
      r.p('torso', rbox(0.05, 0.4, 0.02, 0.008), T.c, { at: [0, 0.9, 0.243], rot: [-0.04, 0, 0] }); r.p('torso', rbox(0.12, 0.11, 0.02, 0.008), T.deep, { at: [-0.13, 0.95, 0.217], rot: [-0.1, -0.42, 0] });
      for (const s of [-1, 1]) r.p('torso', rbox(0.14, 0.055, 0.05, 0.018), T.pale, { at: [s * 0.075, 1.155, 0.115], rot: [0.5, s * 0.5, s * -0.5] });
    }
    if (jubba) {
      r.p('torso', torus(0.122, 0.026, 6.3, 7, 22), T.deep, { at: [0, 1.175, 0.005], rot: [Math.PI / 2, 0, 0], s: [1.06, 0.95, 1.5] });
      r.p('torso', rbox(0.062, 0.3, 0.02, 0.008), T.deep, { at: [0, 0.99, 0.235], rot: [-0.13, 0, 0] });
      for (let i = 0; i < 4; i++) r.p('torso', sph(0.015, 7, 5), top.colour === 'gold' ? '#fff8ea' : GOLD, { at: [0, 0.88 + i * 0.075, along(TORSO, 0.88 + i * 0.075) * 0.86 + 0.026] });
    }
    if (top.id === 'tshirt') { r.p('torso', torus(0.125, 0.022, 6.3, 6, 22), T.deep, { at: [0, 1.17, 0.005], rot: [Math.PI / 2, 0, 0], s: [1.06, 0.95, 1] }); r.p('torso', wrap([[-180, 0.9, 0.97], [-60, 0.9, 0.97], [60, 0.9, 0.97], [180, 0.9, 0.97]], 0.01, 28, 4), T.pale); }
    // arms, with everything worn on the wrist
    for (const [s, k] of [[1, 'L'], [-1, 'R']] as const) {
      const long = top.id === 'shirt' || jubba, len = long ? 0.21 : blouse ? 0.13 : 0.16, mid = 0.985 - len * 0.12, sl = (d: number): V3 => [s * (0.345 + Math.sin(0.5) * d), mid - Math.cos(0.5) * d, 0];
      r.p('arm' + k, cap(0.108, len, 5, 12), T.c, { at: sl(0), rot: [0, 0, s * 0.5] });
      r.group(sl(len / 2 + 0.02), [0, 0, s * 0.5], 1, () => r.p('arm' + k, torus(blouse ? 0.103 : 0.106, long ? 0.02 : 0.014, 6.3, 6, 16), blouse ? (top.colour === 'gold' ? '#b3263a' : GOLD) : T.deep, { rot: [Math.PI / 2, 0, 0] }));
      r.p('arm' + k, cap(0.08, 0.15, 5, 10), skin, { at: [s * 0.395, 0.88, 0], rot: [0, 0, s * 0.45] });
      r.p('fore' + k, cap(0.078, 0.2, 5, 10), skin, { at: [s * 0.45, 0.74, 0], rot: [0, 0, s * 0.18] });
      r.p('fore' + k, sph(0.108, 14, 10), skin, { at: [s * 0.475, 0.6, 0], s: [0.9, 1.05, 1] }); r.p('fore' + k, sph(0.045, 8, 6), skin, { at: [s * 0.42, 0.63, 0.085] });
      if (jubba) { r.p('fore' + k, cyl(0.096, 0.098, 0.14, 14), T.c, { at: [s * 0.433, 0.815, 0], rot: [0, 0, s * 0.18] }); r.p('fore' + k, torus(0.095, 0.012, 6.3, 6, 16), T.deep, { at: [s * 0.446, 0.748, 0], rot: [Math.PI / 2, s * 0.18, 0] }); }
      if (on('kaappu') && s === -1) { r.p('foreR', torus(0.1, 0.021, 6.3, 9, 28), '#b4bec9', { at: [-0.456, 0.712, 0], rot: [Math.PI / 2, -0.18, 0] }); for (const q of [-1, 1]) r.p('foreR', sph(0.028, 10, 8), '#d3dae2', { at: [-0.457 + q * 0.03, 0.712, 0.1] }); }
      const strap = on('watch') && s === 1;
      if (on('bangles') && !strap) for (let i = 0; i < 3; i++) r.p('fore' + k, torus(0.083, 0.014, 6.3, 6, 14), i % 2 ? '#d42a4a' : GOLD, { at: [s * (0.462 - i * 0.004), 0.685 + i * 0.03, 0], rot: [Math.PI / 2, 0, 0] });
      if (strap) { r.p('foreL', cyl(0.088, 0.09, 0.05, 16), '#3a2a22', { at: [0.459, 0.7, 0], rot: [0, 0, 0.18] }); r.p('foreL', cyl(0.056, 0.056, 0.03, 16), GOLD, { at: [0.548, 0.684, 0.012], rot: [0, 0, Math.PI / 2 + 0.18] }); r.p('foreL', cyl(0.043, 0.043, 0.036, 14), '#fdfaf0', { at: [0.549, 0.684, 0.012], rot: [0, 0, Math.PI / 2 + 0.18] }); r.p('foreL', box(0.004, 0.03, 0.008), '#2a1c18', { at: [0.568, 0.69, 0.012], rot: [0, 0, 0.18] }); }
    }
    // lower garment: a cloth tube with folds that deepen toward the hem
    const reach = (waist: number, hem: number, t: number) => THREE.MathUtils.smoothstep(t, 0, 0.45) * 0.04 + (hem - waist) * t + waist;
    const tube = (waist: number, hem: number, y0: number, folds: number, rows: [number, number][], paint: (row: number, seg: number) => THREE.Color) => {
      const n = 40, k = rows.length - 1, f = (u: number, v: number): V3 => { const [y, t] = rows[Math.round(v * k)], a = u * Math.PI * 2, full = reach(waist, hem, t), q = (1 + Math.sin(a * folds) * 0.05 * t) * full; return [Math.sin(a) * q, y, Math.cos(a) * q * 0.9]; };
      r.p('skirt', grid(n, k, f, true), cells(n, k, (i, j) => paint(j, i)));
      r.p('skirt', grid(n, 1, (u, v) => { const o = f(u, 1), q = 1 - v * 0.6; return [o[0] * q, 0.8 + v * 0.04, o[2] * q]; }, true), B.c); const inner = grid(n, 1, (u, v) => { const o = f(u, 0); return [o[0] * (1 - 0.3 * v), y0 + 0.012 * v, o[2] * (1 - 0.3 * v)]; }, true); r.p('skirt', flipped(inner), B.deep);
    };
    const rows = (y0: number, edges: number[], body: number): [number, number][] => { const y = [y0, ...edges.map((e) => y0 + e)], last = y[y.length - 1]; for (let i = 1; i <= body; i++) y.push(last + ((0.8 - last) * i) / body); return y.map((q) => [q, (0.8 - q) / (0.8 - y0)]); };
    const cloth = B.c;
    let hem = 0.32;
    if (bottom.id === 'silkVeshti') {
      const band = (j: number) => (j === 1 || j === 3 ? goldTrim : j === 2 ? B.c.clone().lerp(goldTrim, 0.45) : cloth);
      tube(0.27, 0.32, 0.12, 5, rows(0.12, [0.015, 0.075, 0.095, 0.115], 6), band);
      // the loose end, with its own gold edges
      r.p('skirt', grid(8, 9, (u, v) => { const t = [1, 0.98, 0.89, 0.86, 0.83, 0.65, 0.45, 0.28, 0.13, 0][Math.round(v * 9)], a = Math.min(u, 1 - u) < 0.01 ? -0.01 : 0.03; return [0.05 + (u - 0.5) * (0.15 + t * 0.03), 0.79 - 0.67 * t, reach(0.27, 0.32, t) * 0.9 * (1 + 0.05 * t * Math.sin(0.8)) + a + Math.sin(u * 19) * 0.006]; }), cells(8, 9, (i, j) => (i === 0 || i === 7 ? goldTrim : band(j))), { grad: [0.94, 1.03] });
    }
    if (bottom.id === 'silkSkirt') {
      // a long pleated skirt: no drape, a deep gold border and a gold waistband
      hem = 0.46; const dark = B.c.clone().multiplyScalar(0.78);
      tube(0.315, hem, 0.08, 14, rows(0.08, [0.02, 0.12, 0.14, 0.16], 6), (j, i) => (j === 1 || j === 3 ? goldTrim : j === 0 || j === 2 ? B.deep : i % 3 === 0 ? dark : cloth));
      r.p('torso', torus(0.3, 0.034, 6.3, 8, 30), goldTrim, { at: [0, 0.79, 0], rot: [Math.PI / 2, 0, 0], s: [1.09, 0.95, 1] }); r.p('torso', sph(0.036, 10, 8), RED, { at: [0, 0.79, 0.318], s: [1.1, 1, 0.6] });
    }
    if (bottom.id === 'veshti') {
      tube(0.27, 0.315, 0.12, 5, rows(0.12, [0.02, 0.06, 0.075], 6), (j) => (j === 1 ? goldTrim : j === 2 ? B.deep : cloth));
      // the loose end, folded down the front
r.p('skirt', grid(8, 8, (u, v) => { const t = [1, 0.97, 0.91, 0.89, 0.7, 0.5, 0.3, 0.15, 0][Math.round(v * 8)], a = Math.min(u, 1 - u) < 0.01 ? -0.01 : 0.03; return [0.05 + (u - 0.5) * (0.12 + t * 0.03), 0.79 - 0.67 * t, reach(0.27, 0.315, t) * 0.9 * (1 + 0.05 * t * Math.sin(0.8)) + a + Math.sin(u * 19) * 0.006]; }), cells(8, 8, (_, j) => (j === 1 ? goldTrim : j === 2 ? B.deep : cloth)), { grad: [0.94, 1.03] });
    }
    if (bottom.id === 'lungi') {
      const line = B.c.clone().lerp(WHITE, 0.72), dark = B.c.clone().multiplyScalar(bottom.colour === 'white' ? 0.72 : 0.5);
      tube(0.275, 0.325, 0.17, 4, rows(0.17, [], 9), (j, i) => (i % 5 === 0 || j % 3 === 1 ? (i % 5 === 0 && j % 3 === 1 ? line : dark) : i % 5 === 3 ? line : cloth));
    }
    if (draped) {
      const half = bottom.id === 'halfSaree', over = half ? B.c.clone().lerp(WHITE, bottom.colour === 'white' ? 0 : 0.42) : cloth, foldTo = half ? over.clone().multiplyScalar(0.92) : bottom.colour === 'white' ? B.c.clone().multiplyScalar(0.86) : B.c.clone().lerp(WHITE, 0.32);
      hem = half ? 0.43 : 0.35;
      if (half) tube(0.315, hem, 0.1, 10, rows(0.1, [0.02, 0.1, 0.115, 0.135], 6), (j, i) => (j === 1 || j === 3 ? goldTrim : j === 0 || j === 2 ? B.deep : i % 4 === 0 ? B.c.clone().multiplyScalar(0.88) : cloth));
      else {
        if (silk) tube(0.315, hem, 0.07, 8, rows(0.07, [0.02, 0.1, 0.12, 0.15], 11), (j, i) => (j === 1 || j === 3 ? goldTrim : j === 2 ? B.deep : j > 4 && j % 3 === 0 && (i + (j % 2) * 2) % 4 === 0 ? goldTrim : cloth));
        else tube(0.315, hem, 0.07, 8, rows(0.07, [0.02, 0.09, 0.105], 6), (j) => (j === 1 ? goldTrim : j === 2 ? B.deep : cloth));
        // the pleats, tucked in at the waist and opening like a fan
        r.p('skirt', grid(14, 7, (u, v) => { const t = v < 0.02 ? 0 : v, x = (u - 0.5) * (0.17 + 0.15 * (1 - t)), y = 0.075 + 0.7 * t, a = Math.min(1, Math.min(u, 1 - u) * 14); return [x - 0.03, y, reach(0.315, hem, 1 - t) * 0.9 + a * 0.024 + (Math.round(u * 14) % 2) * 0.02 * a]; }), cells(14, 7, (i, j) => (j === 0 ? goldTrim : i % 2 ? foldTo : cloth)));
      }
      r.p('skirt', torus(0.314, 0.018, 6.3, 6, 28), half ? goldTrim : B.deep, { at: [0, 0.78, 0], rot: [Math.PI / 2, 0, 0], s: [1, 0.9, 1] });
      // across the chest and over the left shoulder
      r.p('torso', wrap([[-128, 0.68, 0.74], [-85, 0.68, 0.83], [-45, 0.69, 0.95], [-5, 0.73, 1.05], [30, 0.84, 1.12], [62, 0.98, 1.165], [95, 1.045, 1.18], [128, 1.0, 1.165], [150, 0.95, 1.13], [172, 0.92, 1.1]], 0.026, 30, 10, half ? 3 : 4), cells(30, 10, (i, j) => (j === 8 || j === 1 || (silk && (j === 7 || (j === 4 && i % 4 === 1))) ? goldTrim : j % 3 === 2 && !silk ? foldTo : over)));
      const n = half ? 3 : 4, seg = half ? 0.2 : 0.18, c = hang({ name: 'pallu', on: 'torso', at: [0.12, 1.09, -0.2], n, seg, side: -1, r: 0.04, turn: -0.38 }), len = n * seg, k = 14;
      r.hang(c, strip(len, (v) => 0.135 + v * 0.05, () => 0.016, 0.7, 16, k, 5), cells(16, k, (i, j) => (silk && j >= k - 6 && j < k - 1 ? (j === k - 3 || (j === k - 5 && i % 2) ? B.deep : goldTrim) : j >= k - 3 && j < k - 1 ? (j === k - 3 ? B.deep : goldTrim) : i === 0 || i === 7 || i === 8 || i === 15 ? goldTrim : over)), { at: c.at });
    }
    if (jubba && !draped) {
      // the long tail, hanging outside the lower garment and split at the sides
      const out = (t: number) => 0.352 + t * 0.055, tail = (a: number, v: number): V3 => { const q = out(1 - v) + Math.sin(a * 6) * 0.006 * (1 - v); return [Math.sin(a) * q, 0.41 + v * 0.42, Math.cos(a) * q * 0.92]; };
      for (const f of [0, Math.PI]) for (const inside of [false, true]) { const g = grid(20, 6, (u, v) => { const p = tail(f + (u - 0.5) * (Math.PI - 0.1 * (1 - v)), v); return inside ? [p[0] * 0.965, p[1], p[2] * 0.965] : p; }); r.p('skirt', inside ? flipped(g) : g, cells(20, 6, (_, j) => (inside || j === 0 ? T.deep : T.c))); }
      // closes the gap to the waist when sitting spreads the tail
      r.p('skirt', lathe([[0.2, 0.875], [0.3, 0.858], [0.352, 0.83]].reverse() as [number, number][], 26), T.c, { s: [1, 1, 0.92] });
      r.p('torso', lathe([[0.3, 0.9], [0.318, 0.8], [0.352, 0.74], [0.34, 0.735], [0.29, 0.8]], 26), T.c, { s: [1.02, 1, 0.94] });
    }
    // on a chest covered by a saree the chain lies over the cloth
    const lie = (a: number, y: number, lift: number): V3 => { const q = along(TORSO, y) + lift + (draped ? 0.03 : jubba || top.id === 'shirt' ? 0.012 : 0); return [Math.sin(a) * q * 1.06, y, Math.cos(a) * q * 0.86]; };
    if (on('goldChain')) {
      const line = Array.from({ length: 17 }, (_, i) => { const u = i / 8 - 1, y = 1.155 - 0.245 * (1 - Math.abs(u) ** 2.4), q = along(TORSO, y) * 1.06; return lie(Math.asin(Math.min(1, (0.185 * Math.abs(u) ** 0.8) / q)) * Math.sign(u), y, 0.024); });
      r.p('torso', limb(line, () => 0.0125, 48, 6), GOLD); const [x, y, z] = line[8]; r.p('torso', cyl(0.042, 0.042, 0.02, 16), GOLD, { at: [x, y - 0.045, z + 0.006], rot: [Math.PI / 2, 0, 0] }); r.p('torso', sph(0.018, 8, 6), RED, { at: [x, y - 0.045, z + 0.018], s: [1, 1, 0.6] });
    }
    if (on('templeNecklace')) {
      for (let i = 0; i < 25; i++) { const u = i / 12 - 1, p = lie(u * 1.7, 1.12 - 0.13 * Math.sqrt(1 - u * u), 0.03); r.p('torso', sph(i % 2 ? 0.026 : 0.02, 8, 6), i % 2 ? GOLD : RED, { at: p }); }
      for (let i = 0; i < 9; i++) { const u = (i - 4) / 5.2, p = lie(u * 1.25, 0.95 - 0.02 * (1 - u * u) + u * u * 0.09, 0.034); r.p('torso', sph(0.029, 9, 7), GOLD, { at: p, s: [0.8, 1.25, 0.7] }); }
      const [, , z] = lie(0, 0.88, 0.04); r.p('torso', cyl(0.066, 0.066, 0.022, 20), GOLD, { at: [0, 0.885, z], rot: [Math.PI / 2 - 0.05, 0, 0] }); r.p('torso', sph(0.034, 12, 9), RED, { at: [0, 0.885, z + 0.012], s: [1, 1, 0.5] }); for (let i = -1; i < 2; i++) r.p('torso', sph(0.014, 7, 6), '#fffdf2', { at: [i * 0.036, 0.812 + Math.abs(i) * 0.012, z + 0.004] });
    }
    if (on('towel')) {
      // On the right shoulder when a saree already covers the left.
      const s = draped ? -1 : 1, w = new THREE.Color('#fdf9ee'), x = s * 0.185;
      for (const lift of [0.014, -0.012]) { const g = grid(6, 10, (u, v) => { const a = v * Math.PI, q = Math.min(u, 1 - u) < 0.01 ? 0 : lift; return [x + (u - 0.5) * 0.17, 1.02 + Math.sin(a) * (0.15 + q), Math.cos(a) * (0.262 + q)]; }); r.p('torso', lift > 0 ? g : flipped(g), w); }
      for (const side of [1, -1] as const) { const c = hang({ name: side > 0 ? 'towelF' : 'towelB', on: 'torso', at: [x, 1.03, side * 0.262], n: 3, seg: 0.13, side, r: 0.03, turn: side * 0.4 }); r.hang(c, strip(0.39, () => 0.085, () => 0.014, 0, 12, 12), cells(12, 12, (_, j) => (j === 9 ? RED : j === 7 ? GREEN : w)), { at: c.at }); }
    }
    return hem;
  }

  private head(r: RigBuilder, l: Look, skin: string, hang: (c: ChainSpec) => ChainSpec) {
    const hy = 1.62, R = 0.5, hair = HAIR_COLOURS[l.hairColour].hex, on = (x: ExtraId) => l.extras.includes(x), tint = new THREE.Color(skin);
    r.p('head', sph(R, 34, 26), skin, { at: [0, hy, 0], s: [1.05, 0.96, 0.98] });
    r.p('head', sph(0.36, 24, 16), skin, { at: [0, hy - 0.17, 0.08], s: [1.16, 0.86, 1.05] });
    const face = (yaw: number, pitch: number, fn: () => void) => r.group([0, hy, 0], [0, yaw, 0], 1, () => r.group([0, 0, 0], [-pitch, 0, 0], 1, fn));
    for (const s of [-1, 1]) {
      r.p('head', sph(0.095, 14, 10), skin, { at: [s * 0.515, hy - 0.05, 0], s: [0.55, 1.05, 0.9] });
      face(s * 0.4, -0.09, () => {
        const z = R * 0.985;
        r.p('eyes', sph(0.118, 20, 14), '#fffdf8', { at: [0, 0, z], s: [1.02, 1.2, 0.36], glow: 0.35 });
        r.p('eyes', sph(0.106, 18, 12), '#3a1e10', { at: [-s * 0.008, -0.004, z + 0.017], s: [0.9, 1.22, 0.36] });
        r.p('eyes', sph(0.08, 16, 10), '#a5642f', { at: [-s * 0.008, -0.045, z + 0.0315], s: [0.92, 0.9, 0.28] });
        r.p('eyes', sph(0.056, 14, 10), '#140c08', { at: [-s * 0.008, 0.006, z + 0.043], s: [0.95, 1.22, 0.3] });
        r.p('eyes', sph(0.034, 10, 8), '#ffffff', { at: [0.03, 0.056, z + 0.053], s: [1, 1.15, 0.35], glow: 0.7 }); r.p('eyes', sph(0.014, 8, 6), '#ffffff', { at: [-0.03, -0.048, z + 0.052], s: [1, 1, 0.4], glow: 0.5 });
        r.p('eyes', torus(0.122, 0.019, 2.5, 6, 18), '#1b1210', { at: [0, 0.012, z + 0.012], rot: [0, 0, 0.32], s: [0.98, 1.2, 1] });
        r.p('eyes', cap(0.012, 0.05, 3, 5), '#1b1210', { at: [s * 0.125, 0.075, z - 0.004], rot: [0, 0, -s * 0.95] });
      });
      face(s * 0.38, 0.3, () => r.p('head', cap(0.021, 0.13, 4, 8), l.hairColour === 'grey' ? '#9a9794' : '#251813', { at: [0, 0, R * 0.985], rot: [0, 0, Math.PI / 2 - s * 0.16] }));
      face(s * 0.62, -0.36, () => r.p('head', sph(0.085, 14, 10), tint.clone().lerp(new THREE.Color('#ff5a5a'), 0.36), { at: [0, 0, R * 0.985], s: [1.15, 0.72, 0.16] }));
    }
    face(0, -0.18, () => r.p('head', sph(0.036, 10, 8), tint.clone().multiplyScalar(0.92), { at: [0, 0, R * 1.0], s: [1.1, 0.85, 0.8] }));
    const furry = l.beard === 'moustache' || l.beard === 'full'; face(0, furry ? -0.45 : -0.36, () => { r.p('head', torus(0.088, 0.016, Math.PI * 0.86, 6, 16), '#5a1f1a', { at: [0, 0.075, furry ? faceDepth(0, -Math.sin(0.45), Math.cos(0.45)) + 0.004 : R * 0.985], rot: [furry ? 0 : 0.12, 0, Math.PI + 0.22] }); });

    // beard and moustache, which leave the smile showing
    const jaw: [number, number][] = [[0, -0.56], [0.2, -0.54], [0.34, -0.44], [0.62, -0.56], [0.9, -0.4], [1.12, -0.05], [1.3, 0.12]], chin: [number, number][] = [[0, -1.3], [0.5, -1.2], [0.9, -0.95], [1.12, -0.6], [1.3, -0.3]];
    const lip: [number, number][] = [[0, -0.33], [0.1, -0.325], [0.24, -0.36], [0.34, -0.42]], nose: [number, number][] = [[0, -0.255], [0.08, -0.235], [0.2, -0.27], [0.34, -0.4]];
    const beard = (thick: number, paint: Paint) => r.p('head', facePatch(1.3, (a) => along(chin, a), (a) => along(jaw, a), thick, 34, 8), paint, { at: [0, hy, 0], grad: [0.8, 1.15] });
    const tache = (thick: number, paint: Paint) => r.p('head', facePatch(0.34, (a) => along(lip, a), (a) => along(nose, a), thick, 18, 5), paint, { at: [0, hy, 0], grad: [0.85, 1.2] });
    if (l.beard === 'stubble') {
      // Fades into the skin at its edges.
      const dark = tint.clone().lerp(new THREE.Color(hair), 0.42), c = new THREE.Color(), fade = (low: [number, number][], high: [number, number][], end: number): Paint => (p) => { const y = p.y - hy, a = Math.atan2(Math.abs(p.x), p.z), t = Math.asin(y / Math.hypot(p.x, y, p.z)), lo = along(low, a), hi = along(high, a); return c.copy(tint).lerp(dark, THREE.MathUtils.clamp(Math.min(t - lo, hi - t) * 9, 0, 1) * THREE.MathUtils.clamp((end - a) * 6, 0, 1)); };
      r.p('head', facePatch(1.25, (a) => along(chin, a), (a) => along(jaw, a) + 0.05, 0.005, 40, 12, 0.003), fade(chin, jaw, 1.2), { at: [0, hy, 0] }); r.p('head', facePatch(0.34, (a) => along(lip, a), (a) => along(nose, a), 0.005, 16, 6, 0.003), fade(lip, nose, 0.34), { at: [0, hy, 0] });
    }
    if (furry) tache(0.036, hair);
    if (l.beard === 'full') beard(0.055, hair);

    // bindi and earrings
    if (on('roundBindi')) face(0, 0.15, () => r.p('head', sph(0.034, 12, 8), '#c8102e', { at: [0, 0, R * 0.985], s: [1, 1, 0.4] }));
    if (on('halfDiamondBindi')) face(0, 0.14, () => { const g = new THREE.CylinderGeometry(0.012, 0.012, 0.012, 3); r.p('head', g, '#c8102e', { at: [0, -0.006, R * 0.985], rot: [Math.PI / 2, Math.PI, 0], s: [3, 1, 5.4] }); r.p('head', sph(0.008, 6, 5), GOLD, { at: [0, -0.012, R * 0.985 + 0.008] }); });
    for (const s of [-1, 1]) {
      const x = s * 0.56, y = hy - 0.15;
      if (on('smallEarrings')) { r.p('head', sph(0.03, 10, 8), GOLD, { at: [x, y, 0.02] }); r.p('head', sph(0.014, 7, 6), RED, { at: [x + s * 0.024, y, 0.026] }); }
      if (on('jhumka')) { r.p('head', sph(0.032, 10, 8), GOLD, { at: [x, y, 0.02] }); r.p('head', sph(0.015, 7, 6), RED, { at: [x + s * 0.026, y, 0.026] }); r.p('head', lathe([[0.001, 0.075], [0.03, 0.068], [0.05, 0.04], [0.058, 0.006], [0.05, 0], [0.001, 0.012]], 14), GOLD, { at: [x + s * 0.012, y - 0.115, 0.02] }); for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; r.p('head', sph(0.0125, 6, 5), i % 2 ? '#fffdf2' : RED, { at: [x + s * 0.012 + Math.cos(a) * 0.047, y - 0.126, 0.02 + Math.sin(a) * 0.047] }); } }
    }

    if (on('nethiChutti')) {
      // over the parting, so it follows the shape of the hair
      const lift = l.hair === 'curly' ? 0.71 : l.hair === 'sidePart' ? 0.63 : l.hair === 'slicked' || l.hair === 'longTied' ? 0.6 : 0.565, line = [0.5, 0.66, 0.84, 1.04, 1.26, 1.5].map((a) => { const q = a < 0.6 && l.hair !== 'curly' ? Math.min(lift, 0.57) : lift; return [0, hy + 0.015 + Math.sin(a) * q * 0.99, Math.cos(a) * q - 0.004] as V3; });
      for (let i = 0; i < 20; i++) { const u = (i / 19) * 5, k = Math.min(4, Math.floor(u)), f = u - k; r.p('head', sph(0.0165, 7, 6), GOLD, { at: [0, line[k][1] + (line[k + 1][1] - line[k][1]) * f, line[k][2] + (line[k + 1][2] - line[k][2]) * f] }); }
      face(0, 0.4, () => { const z = R * 1.035 + (l.hair === 'curly' ? 0.1 : 0); r.p('head', sph(0.052, 16, 12), GOLD, { at: [0, 0.01, z], s: [1, 1.05, 0.34] }); r.p('head', sph(0.027, 12, 8), RED, { at: [0, 0.012, z + 0.014], s: [1, 1, 0.45] }); r.p('head', sph(0.018, 9, 7), '#fffdf2', { at: [0, -0.056, z - 0.002] }); });
    }

    this.hair(r, l, hair, face, hang);

    if (on('glasses')) { for (const s of [-1, 1]) { face(s * 0.4, -0.09, () => r.p('head', torus(0.165, 0.017, 6.3, 8, 26), '#2a1c18', { at: [0, 0, R * 1.09] })); r.p('head', cap(0.012, 0.42, 3, 6), '#2a1c18', { at: [s * 0.47, hy - 0.02, 0.21], rot: [Math.PI / 2, 0, s * 0.16] }); } r.p('head', cap(0.014, 0.05, 3, 6), '#2a1c18', { at: [0, hy - 0.02, 0.575], rot: [0, 0, Math.PI / 2] }); }
  }

  private hair(r: RigBuilder, l: Look, hair: string, face: (yaw: number, pitch: number, fn: () => void) => void, hang: (c: ChainSpec) => ChainSpec) {
    const hy = 1.62, R = 0.5, rose = l.extras.includes('rose'), jasmine = l.extras.includes('jasmine');
    const capHair = (k = 1.07, tilt = -0.5, phi = 1.86) => r.p('head', dome(R * k, 34, 18, phi), hair, { at: [0, hy + 0.015, -0.01], rot: [tilt, 0, 0], s: [1.055, 0.99, 1], grad: [0.78, 1.18] });
    const lock = (yaw: number, pitch: number, len: number, w: number, tilt: number) => face(yaw, pitch, () => r.p('head', sph(w, 12, 10), hair, { at: [0, 0, R * 1.02], rot: [0, 0, tilt], s: [0.8, len / w, 0.42], grad: [0.8, 1.15] }));
    const parted = () => { for (const s of [-1, 1]) { lock(s * 0.34, 0.6, 0.27, 0.13, s * 0.85); lock(s * 0.72, 0.4, 0.23, 0.12, s * 0.5); lock(s * 1.16, 0.12, 0.2, 0.09, s * 0.1); } r.p('head', limb([0.75, 1.05, 1.35, 1.65].map((a) => [0, hy + 0.015 + Math.sin(a) * 0.53, Math.cos(a) * 0.536 - 0.01] as V3), () => 0.009, 8, 5), '#7a4a35'); };
    /** Combed back from the forehead: one cap with ridges running front to back, higher at the front. */
    const swept = () => {
      const g = dome(R * 1.06, 64, 18, 1.86), P = g.attributes.position;
      for (let i = 0; i < P.count; i++) { const x = P.getX(i) / R, y = P.getY(i) / R, z = P.getZ(i) / R, in_ = THREE.MathUtils.smoothstep(y, -0.3, 0.15), k = 1 + in_ * (0.02 + 0.035 * Math.abs(Math.sin(x * 9.5)) + 0.07 * Math.exp(-((z - 0.72) ** 2) * 7 - x * x * 2.2)); P.setXYZ(i, P.getX(i) * k, P.getY(i) * k, P.getZ(i) * k); }
      g.computeVertexNormals(); const base = new THREE.Color(hair), c = new THREE.Color(); r.p('head', g, (p) => c.copy(base).multiplyScalar(0.65 + 1.1 * Math.abs(Math.sin((p.x / R / 1.1) * 9.5))), { at: [0, hy + 0.015, -0.01], rot: [-0.7, 0, 0], s: [1.055, 0.99, 1], grad: [0.78, 1.2] }); for (const s of [-1, 1]) lock(s * 1.2, 0.06, 0.16, 0.075, 0);
    };
    const bead = (at: V3) => r.p('head', sph(0.036, 7, 6), '#fffdf2', { at });
    const blossom = (at: V3, rot: V3) => r.group(at, rot, 1, () => { for (let i = 0; i < 6; i++) { const a = i * 1.047; r.p('head', sph(0.055, 8, 6), '#e0244e', { at: [Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0], s: [1, 1, 0.6] }); } for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; r.p('head', sph(0.04, 8, 6), '#f04a6c', { at: [Math.cos(a) * 0.02, Math.sin(a) * 0.02, 0.03], s: [1, 1, 0.7] }); } r.p('head', sph(0.02, 7, 5), '#b3143a', { at: [0, 0, 0.06] }); for (const s of [-1, 1]) r.p('head', sph(0.05, 7, 5), '#3f8f3a', { at: [s * 0.085, -0.06, -0.015], rot: [0, 0, s * 0.9], s: [0.5, 1.2, 0.3] }); });
    const plait = (s: 1 | -1) => {
      const c = hang({ name: s > 0 ? 'braidL' : 'braidR', on: 'head', at: [s * 0.4, 1.36, 0.1], n: 5, seg: 0.13, side: 1, r: 0.085, lean: [-s * 0.3, 0.12] });
      // from behind the ear round to the shoulder
      r.p('head', limb([[s * 0.2, 1.44, -0.35], [s * 0.41, 1.41, -0.19], [s * 0.46, 1.39, -0.03], [s * 0.4, 1.35, 0.1]], (t) => 0.115 - t * 0.02, 9, 9), hair, { grad: [0.75, 1.1] });
      for (let i = 0; i < 9; i++) r.hang(c, sph(0.1 - i * 0.0045, 11, 8), hair, { at: [c.at[0] + (i % 2 ? 0.022 : -0.022), 1.355 - i * 0.071, c.at[2]], s: [1.05, 0.68, 0.88], rot: [0, 0, i % 2 ? 0.35 : -0.35], grad: [0.68, 1.25] });
      r.hang(c, torus(0.045, 0.02, 6.3, 6, 12), RED, { at: [c.at[0], 0.735, c.at[2]], rot: [Math.PI / 2, 0, 0] }); r.hang(c, sph(0.055, 9, 7), hair, { at: [c.at[0], 0.69, c.at[2]], s: [0.85, 1.1, 0.8] });
      if (jasmine) for (let i = 0; i < 9; i++) r.hang(c, sph(0.031, 7, 6), '#fffdf2', { at: [c.at[0] + s * (0.082 - i * 0.002), 1.35 - i * 0.045, c.at[2] + 0.055] });
    };
    let flower: [V3, V3] = [[0.43, hy + 0.3, 0.2], [-0.3, 1.0, 0]];
    /** A string of jasmine across the back of the head, ending where it can be seen from the front. */
    let garland = () => { for (let i = 0; i < 23; i++) { const a = (i / 22 - 0.5) * 3.1, y = 0.1 + Math.cos(a) * 0.16, q = 0.01 + 0.535 * Math.sqrt(1 - (y / 0.53) ** 2); bead([-Math.sin(a) * q * 1.055, hy + 0.015 + y, -0.01 - Math.cos(a) * q]); } };
    switch (l.hair) {
      case 'bun': capHair(); parted(); r.p('head', sph(0.235, 18, 14), hair, { at: [0, hy + 0.16, -0.58], s: [1.08, 1, 0.86], grad: [0.72, 1.2] });
        garland = () => { for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283; bead([Math.cos(a) * 0.25, hy + 0.16 + Math.sin(a) * 0.235, -0.54]); } }; flower = [[0.25, hy + 0.36, -0.5], [-0.25, 0.75, 0]]; break;
      case 'braid': capHair(); parted(); plait(-1); break;
      case 'doubleBraid': capHair(); parted(); plait(1); plait(-1); break;
      case 'free': {
        capHair(); parted(); const c = hang({ name: 'hair', on: 'head', at: [0, 1.46, -0.36], n: 4, seg: 0.17, side: -1, r: 0.1, lean: [0, 0.1] });
        r.p('head', sph(0.4, 22, 14), hair, { at: [0, hy - 0.08, -0.2], s: [1.26, 0.95, 0.9], grad: [0.8, 1] });
        r.hang(c, strip(0.8, (v) => 0.46 - v * v * 0.17, (v) => 0.12 - v * 0.06, 0.75, 30, 12, 11, 0.2), hair, { at: [0, 1.52, -0.36], grad: [0.8, 1.15] });
        for (const s of [-1, 1]) r.p('head', limb([[s * 0.5, hy + 0.08, 0.08], [s * 0.54, hy - 0.16, 0.02], [s * 0.47, hy - 0.44, 0.0]], (t) => 0.09 * Math.sqrt(1 - t) + 0.002, 8, 8), hair, { grad: [0.85, 1.1] }); break;
      }
      case 'sidePart': capHair(); for (let i = 0; i < 7; i++) lock(-0.66 + i * 0.22, 0.6 + Math.sin(i * 0.52) * 0.1, 0.25 - i * 0.012, 0.13, 1.0 - i * 0.17); for (let i = 0; i < 5; i++) r.p('head', sph(0.19, 14, 10), hair, { at: [-0.2 + i * 0.12, hy + 0.4 - Math.abs(i - 1.6) * 0.035, 0.14 - i * 0.02], s: [0.95, 0.72, 1.35], rot: [-0.35, 0, -0.5 + i * 0.12], grad: [0.78, 1.25] }); for (const s of [-1, 1]) lock(s * 1.18, 0.02, 0.15, 0.075, 0); break;
      case 'slicked': swept(); break;
      case 'curly': capHair(); for (let i = 0; i < 9; i++) face((i - 4) * 0.27, 0.5 - Math.abs(i - 4) * 0.045 + (i % 2) * 0.05, () => r.p('head', sph(0.11, 9, 7), hair, { at: [0, 0, R * 1.05], grad: [0.72, 1.25] })); for (let i = 0; i < 74; i++) { const y = 1 - (i / 73) * 1.18, a = i * 2.39996, q = Math.sqrt(Math.max(0, 1 - y * y)), x = Math.cos(a) * q, z = Math.sin(a) * q; if (z > 0.3 && y < 0.5) continue; r.p('head', sph(0.115, 9, 7), hair, { at: [x * 0.56, hy + 0.05 + y * 0.53, z * 0.53 - 0.02], grad: [0.72, 1.25] }); } flower = [[0.5, hy + 0.32, 0.22], [-0.3, 1.0, 0]]; garland = () => { for (let i = 0; i < 25; i++) { const a = (i / 24 - 0.5) * 3.3, q = 0.67; bead([-Math.sin(a) * q, hy + 0.12 + Math.cos(a) * 0.16, -Math.cos(a) * q * 0.97]); } }; break;
      case 'longTied': {
        swept(); const c = hang({ name: 'tail', on: 'head', at: [0, hy - 0.12, -0.56], n: 3, seg: 0.15, side: -1, r: 0.09 });
        r.p('head', sph(0.12, 12, 9), hair, { at: [0, hy - 0.05, -0.51] }); r.p('head', torus(0.075, 0.026, 6.3, 7, 16), RED, { at: [0, hy - 0.1, -0.555], rot: [1.25, 0, 0] });
        r.hang(c, strip(0.46, (v) => 0.075 + Math.sin(v * 2.6) * 0.05 - v * 0.05, (v) => 0.07 + Math.sin(v * 2.6) * 0.03 - v * 0.04, 0, 12, 10), hair, { at: c.at, grad: [0.8, 1.15] }); break;
      }
    }
    if (jasmine) garland(); if (rose) blossom(...flower);
  }

  private makeTools() {
    toolMat ??= solidMaterial();
    const mk = (id: Tool, f: (b: Batch) => void) => { const b = new Batch(); f(b); const m = new THREE.Mesh(b.build(), toolMat!); m.castShadow = true; m.visible = false; this.tools[id] = m; this.hand.add(m); };
    mk('hoe', (b) => { b.add(cyl(0.028, 0.034, 1.35, 8), '#8a5a34', { at: [0, 0.15, 0.05] }); b.add(rbox(0.3, 0.05, 0.3, 0.02), '#6d7278', { at: [0, 0.8, 0.2], rot: [0.5, 0, 0] }); });
    mk('stick', (b) => b.add(cyl(0.02, 0.028, 1.2, 7), '#a8763f', { at: [0, 0.3, 0.12], rot: [0.4, 0, 0] }));
    mk('sickle', (b) => { b.add(cyl(0.03, 0.03, 0.24, 8), '#8a5a34', { at: [0, 0, 0.04] }); b.add(torus(0.2, 0.022, 3.6, 5, 18), '#c3c9ce', { at: [0, 0.18, 0.2], rot: [0, Math.PI / 2, 0.7] }); });
    mk('broom', (b) => { b.add(cyl(0.022, 0.022, 0.8, 7), '#a8763f', { at: [0, 0.2, 0.1], rot: [0.3, 0, 0] }); for (let i = 0; i < 22; i++) b.add(cyl(0.006, 0.004, 0.62, 3), '#d8b45e', { at: [(b.rand() - 0.5) * 0.14, -0.42, (b.rand() - 0.5) * 0.1 - 0.05], rot: [(b.rand() - 0.5) * 0.4, 0, (b.rand() - 0.5) * 0.5] }); });
    mk('hammer', (b) => { b.add(cyl(0.025, 0.028, 0.5, 7), '#8a5a34', { at: [0, 0.2, 0.05] }); b.add(rbox(0.13, 0.13, 0.28, 0.03), '#6d7278', { at: [0, 0.46, 0.05] }); });
    mk('pot', (b) => b.add(lathe([[0.001, 0], [0.13, 0.01], [0.24, 0.14], [0.2, 0.3], [0.11, 0.37], [0.15, 0.42], [0.001, 0.38]], 16), '#d9a441', { at: [0.2, -0.2, 0.18] }));
    mk('basket', (b) => { b.add(lathe([[0.001, 0], [0.18, 0], [0.27, 0.2], [0.25, 0.2], [0.001, 0.12]], 18), '#c49a5a', { at: [0.22, -0.12, 0.22], jitter: 0.2 }); b.add(sph(0.22, 14, 8), '#e9d08a', { at: [0.22, 0.03, 0.22], s: [1, 0.35, 1] }); });
    mk('bag', (b) => { b.add(rbox(0.36, 0.42, 0.24, 0.08), '#e8dfc8', { at: [0.2, -0.08, 0.22] }); b.add(rbox(0.24, 0.16, 0.02, 0.01), '#2f8f3a', { at: [0.2, -0.05, 0.345] }); });
    mk('seedlings', (b) => { for (let i = 0; i < 26; i++) b.add(new THREE.ConeGeometry(0.018, 0.5, 3), i % 2 ? '#6cc04a' : '#8fd65c', { at: [(b.rand() - 0.5) * 0.14, 0.12, 0.1 + (b.rand() - 0.5) * 0.12], rot: [(b.rand() - 0.5) * 0.5, 0, (b.rand() - 0.5) * 0.6] }); });
    mk('pen', (b) => { b.add(cyl(0.012, 0.012, 0.24, 6), '#7b2d1e', { at: [0.02, 0.02, 0.05], rot: [0.5, 0, -0.35] }); b.add(cyl(0.012, 0.002, 0.05, 6), '#d9a441', { at: [-0.03, -0.1, -0.015], rot: [0.5, 0, -0.35] }); });
    mk('book', (b) => { for (let i = 0; i < 6; i++) b.add(rbox(0.52, 0.018, 0.13, 0.006), i % 2 ? '#ead9a0' : '#dcc582', { at: [0.27, 0.06 + i * 0.012, 0.18 - i * 0.012], rot: [0.5, 0, 0] }); b.add(cyl(0.008, 0.008, 0.16, 5), '#d42a4a', { at: [0.27, 0.1, 0.18] }); });
  }

  update(dt: number) {
    this.t += dt; const t = this.t, b = this.b;
    this.phase += dt * (this.pose === 'plough' ? 5.4 : 3.2 + this.speed * 2.5);
    const w = Math.sin(this.phase * 1.7), w2 = Math.sin(t * 2);
    // targets: arm x/z, forearm x, torso x/y/z, head x/y, leg x, hips y, skirt squash
    let aL = [0, 0.12], aR = [0, -0.12], fL = -0.15, fR = -0.15, tx = 0, ty = 0, tz = 0, hx = 0, hyaw = 0, hz = 0, lL = 0, lR = 0, y = 0, sq = 0, lx = 0, jump = 0;
    const s2 = (sp: number) => Math.sin(t * sp);
    switch (this.pose) {
      case 'idle': y = w2 * 0.008; aL = [w2 * 0.04, 0.12]; aR = [-w2 * 0.04, -0.12]; hz = Math.sin(t * 0.7) * 0.05; hyaw = Math.sin(t * 0.43) * 0.25; break;
      case 'walk': lL = w * 0.75; lR = -w * 0.75; aL = [-w * 0.7, 0.1]; aR = [w * 0.7, -0.1]; fL = fR = -0.5; y = Math.abs(w) * 0.055; tx = 0.07; tz = w * 0.05; hz = -w * 0.04; lx = w * 0.14; break;
      case 'plough': lL = w * 0.6; lR = -w * 0.6; aL = [-1.15, 0]; aR = [-1.15, 0]; fL = fR = -0.35; tx = 0.32; y = Math.abs(w) * 0.04; hx = -0.2; lx = w * 0.1; break;
      case 'sow': { const k = s2(3.4); aR = [-1.1 - k * 0.5, -0.3 - Math.max(0, k) * 0.9]; fR = -0.7 + k * 0.4; aL = [-0.7, 0.05]; fL = -1.3; tx = 0.2; ty = k * 0.3; hx = 0.15; lL = w * 0.35; lR = -w * 0.35; break; }
      case 'spread': { const k = s2(3); aR = [-1.2 - k * 0.3, -0.4 - Math.max(0, k)]; fR = -0.4; aL = [-0.7, 0.05]; fL = -1.4; tx = 0.12; ty = k * 0.4; lL = w * 0.4; lR = -w * 0.4; break; }
      case 'dig': { const k = Math.sin(t * 5), d = k > 0 ? k : k * 0.4; aL = [-2.1 + d * 1.2, 0.1]; aR = [-2.1 + d * 1.2, -0.1]; fL = fR = -0.5; tx = 0.1 + d * 0.42; y = -d * 0.05; break; }
      case 'hammer': { const k = Math.sin(t * 7); aR = [-1.6 + k * 0.7, -0.1]; fR = -0.8; aL = [-1.1, 0.1]; fL = -0.5; tx = 0.18; break; }
      case 'water': { const k = s2(2.6); aL = [-1.3 + k * 0.6, 0.0]; aR = [-1.3 - k * 0.6, 0.0]; fL = fR = -0.8; tx = 0.24 + k * 0.06; hx = 0.2; break; }
      case 'bend': { const k = s2(4.6); tx = 1.08; aR = [-0.75 + k * 0.35, 0]; aL = [-0.7 - k * 0.2, 0]; fR = -0.3 + k * 0.3; fL = -0.5; hx = -0.35; lL = w * 0.2; lR = -w * 0.2; break; }
      case 'cut': { const k = s2(5); tx = 1.0; ty = k * 0.35; aR = [-0.9, -0.5 + k * 0.7]; aL = [-0.9, 0.15]; fR = -0.3; fL = -0.5; hx = -0.35; lL = w * 0.25; lR = -w * 0.25; break; }
      case 'build': { const k = s2(5.5); tx = 0.95; aR = [-1.0 + k * 0.35, 0]; aL = [-1.0 - k * 0.35, 0]; hx = -0.2; y = -0.08; break; }
      case 'inspect': tx = 0.5; aR = [-1.2, 0.1]; fR = -1.3; aL = [-0.4, 0.2]; hyaw = Math.sin(t * 1.3) * 0.55; hx = 0.1; lL = w * 0.3; lR = -w * 0.3; break;
      case 'sweep': { const k = s2(4); tx = 0.4; ty = k * 0.35; aL = [-0.9, -0.2]; aR = [-0.9, 0.2]; fL = fR = -0.5; hx = 0.1; lL = w * 0.2; lR = -w * 0.2; break; }
      case 'scare': { const k = Math.sin(t * 9); aL = [-2.7, 0.6 + k * 0.45]; aR = [-2.7, -0.6 + k * 0.45]; jump = Math.abs(Math.sin(t * 5)) * 0.22; hx = -0.25; break; }
      case 'cheer': { const k = Math.sin(t * 8); aL = [-2.85, 0.35 + k * 0.2]; aR = [-2.85, -0.35 + k * 0.2]; fL = fR = -0.2; jump = Math.abs(Math.sin(t * 4.6)) * 0.34; hx = -0.18; hz = k * 0.07; break; }
      case 'wave': aR = [-2.7, -0.35 + Math.sin(t * 7) * 0.3]; fR = -0.35; hz = -0.1; y = w2 * 0.01; break;
      case 'sit': case 'read': case 'swing': sq = 1; y = -0.4; aL = [-0.75, 0.05]; aR = [-0.75, -0.05]; fL = fR = -0.95; hx = this.pose === 'read' ? 0.27 : 0.02; hz = Math.sin(t * 0.5) * 0.05; tx = 0.06 + w2 * 0.012; lL = lR = -1.35; if (this.pose === 'swing') { aL = [-2.2, 0.25]; aR = [-2.2, -0.25]; fL = fR = -0.6; y = 0; sq = 0.4; } break;
      // At the low desk: writing along the lines, or both hands on the desk and reading. 'lap' is the same on the swing
      case 'write': case 'lap': { const k = s2(5.5) * 0.05, line = (t * 0.22) % 1, lift = Math.max(0, line - 0.92) * 2; sq = 1; y = -0.4; lL = lR = -1.35; tx = 0.2; aL = [-0.9, -0.3]; fL = -0.75; aR = [-0.98 + k - lift, 0.55 - line * 0.22]; fR = -0.72 + k; hx = 0.42; hyaw = -0.08 + line * 0.16; if (this.pose === 'lap') { sq = 0.4; y = 0; tx = 0.12; } break; }
      case 'study': sq = 1; y = -0.4; lL = lR = -1.35; tx = 0.16 + w2 * 0.012; aL = [-0.88, -0.25]; aR = [-0.88, 0.25]; fL = fR = -0.75; hx = 0.4; hyaw = Math.sin(t * 0.55) * 0.12; break;
      case 'sleep': sq = 1; y = -0.4; hx = 0.42 + w2 * 0.03; hz = 0.2; tx = 0.16 + w2 * 0.02; aL = [-0.4, 0.05]; aR = [-0.4, -0.05]; fL = fR = -1.2; lL = lR = -1.35; break;
      case 'sad': hx = 0.42; tx = 0.16; aL = [0.05, 0.03]; aR = [0.05, -0.03]; y = -0.02; break;
      case 'draw': { const k = s2(3.2); tx = 1.0; aR = [-0.95 + k * 0.2, k * 0.25]; aL = [0.1, 0.2]; hx = -0.15; y = -0.05; break; }
      case 'pet': aR = [-1.35 + s2(5) * 0.16, 0.05]; fR = -0.25; tx = 0.1; hz = 0.08; break;
    }
    const L = 11, d = (o: THREE.Object3D, x: number, yy: number, z: number, l = L) => { o.rotation.x = damp(o.rotation.x, x, l, dt); o.rotation.y = damp(o.rotation.y, yy, l, dt); o.rotation.z = damp(o.rotation.z, z, l, dt); };
    d(b.armL, aL[0], 0, aL[1], 14); d(b.armR, aR[0], 0, aR[1], 14); d(b.foreL, fL, 0, 0, 14); d(b.foreR, fR, 0, 0, 14);
    d(b.torso, tx, ty, tz); const st = sq ? 1 : this.stride; d(b.legL, lL * st, 0, 0, 18); d(b.legR, lR * st, 0, 0, 18); b.legL.position.z = b.legR.position.z = damp(b.legL.position.z, sq === 1 ? (this.wrapped ? 0.24 : 0.08) : 0, 12, dt); d(b.skirt, lx - tx * 0.15, 0, 0);
    b.hips.position.y = damp(b.hips.position.y, this.hips0 + y, 12, dt);
    this.mesh.position.y = damp(this.mesh.position.y, jump, 22, dt);
    b.skirt.scale.set(damp(b.skirt.scale.x, 1 + sq * 0.42, 9, dt), damp(b.skirt.scale.y, 1 - sq * 0.55, 9, dt), damp(b.skirt.scale.z, 1 + sq * 0.62, 9, dt));
    if (this.look) { const v = this.root.worldToLocal(this.look.clone()); hyaw = THREE.MathUtils.clamp(Math.atan2(v.x, v.z), -0.95, 0.95); hx += THREE.MathUtils.clamp(-Math.atan2(v.y - 1.7, Math.hypot(v.x, v.z)), -0.5, 0.6) * 0.7; }
    d(b.head, hx - tx * 0.35, hyaw - ty * 0.6, hz, 6);
    this.drape(dt, this.pose === 'walk' ? w * 0.1 : 0, this.pose === 'walk' ? 0.05 + Math.min(this.speed, 6) * 0.02 : 0);
    this.blink -= dt; const shut = this.pose === 'sleep' ? 1 : this.blink < 0.11 && this.blink > 0 ? 1 : 0; if (this.blink < 0) this.blink = 1.6 + Math.random() * 3.6;
    b.eyes.scale.y = damp(b.eyes.scale.y, shut ? 0.08 : this.pose === 'cheer' ? 0.62 : 1, 34, dt);
    this.root.rotation.y = angDamp(this.root.rotation.y, this.heading, 9, dt);
    for (const k in this.tools) this.tools[k as Tool]!.visible = k === this.tool;
  }
  get pos() { return this.root.position; }
}

export interface Beast { root: THREE.Group; b: Record<string, THREE.Bone>; t: number; phase: number }
const beast = (r: RigBuilder): Beast => { const { mesh, b } = r.rig(); const root = new THREE.Group(); root.add(mesh); return { root, b, t: Math.random() * 9, phase: 0 }; };

/** Kangayam cattle: grey-white, tall hump, lyre horns painted for the season. */
export function makeCattle(kind: 'bullock' | 'cow' | 'calf', tint = 0): Beast {
  const r = new RigBuilder();
  const body = kind === 'bullock' ? ['#ece6da', '#ded6c8'][tint] : kind === 'cow' ? '#b9713f' : '#c98a55', dark = kind === 'bullock' ? '#9c948a' : '#8a4f2a', hoof = '#3a2c26';
  r.bone_('body', [0, 1.1, 0]); r.bone_('head', [0, 1.55, 0.85], 'body'); r.bone_('tail', [0, 1.45, -0.98], 'body');
  const legs: [string, number, number][] = [['fl', 0.28, 0.62], ['fr', -0.28, 0.62], ['bl', 0.28, -0.66], ['br', -0.28, -0.66]];
  for (const [n, x, z] of legs) r.bone_(n, [x, 0.95, z], 'body');
  const shade = (p: THREE.Vector3) => new THREE.Color(dark).lerp(new THREE.Color(body), THREE.MathUtils.smoothstep(p.y, 0.65, 1.15));
  r.p('body', cap(0.47, 1.02, 12, 24), shade, { at: [0, 1.12, -0.02], rot: [Math.PI / 2, 0, 0], s: [0.94, 1, 1.06] }); r.p('body', sph(0.44, 20, 16), shade, { at: [0, 1.16, -0.62], s: [1.02, 1.02, 0.92] }); r.p('body', sph(0.47, 20, 16), shade, { at: [0, 1.16, 0.52], s: [0.98, 1.08, 0.86] });
  if (kind !== 'calf') r.p('body', sph(kind === 'bullock' ? 0.27 : 0.17, 16, 12), kind === 'bullock' ? dark : body, { at: [0, 1.7, 0.44], s: [0.82, 1.05, 1.1] });
  if (kind === 'cow') { r.p('body', sph(0.3, 14, 10), '#fff4e6', { at: [0.3, 1.2, -0.3], s: [0.75, 1, 1.4] }); r.p('body', sph(0.22, 12, 9), '#fff4e6', { at: [-0.36, 1.24, 0.3], s: [0.6, 1, 1.2] }); r.p('body', sph(0.2, 12, 9), '#f0b9a8', { at: [0, 0.68, -0.5] }); }
  r.p('body', limb([[0, 1.32, 0.72], [0, 1.52, 1.0], [0, 1.72, 1.16]], (t) => 0.31 - t * 0.08, 8, 14), body); r.p('body', limb([[0, 1.1, 0.96], [0, 1.2, 1.12], [0, 1.44, 1.24]], () => 0.085, 6, 7), dark, { s: [0.5, 1, 1] });
  r.p('head', sph(0.29, 20, 16), body, { at: [0, 1.84, 1.24], s: [0.96, 1.02, 1.05] }); r.p('head', cap(0.185, 0.2, 8, 16), body, { at: [0, 1.67, 1.5], rot: [1.12, 0, 0] }); r.p('head', sph(0.195, 16, 12), kind === 'bullock' ? '#7b706a' : '#e9bfae', { at: [0, 1.58, 1.64], s: [1.05, 0.82, 0.78] });
  for (const s of [-1, 1]) {
    r.p('head', sph(0.024, 6, 5), '#2a1f1c', { at: [s * 0.085, 1.62, 1.785] }); r.p('head', sph(0.084, 14, 10), '#1c1310', { at: [s * 0.225, 1.86, 1.42], s: [0.62, 1.12, 0.9] }); r.p('head', sph(0.026, 8, 6), '#fff', { at: [s * 0.27, 1.9, 1.46], glow: 0.7 });
    r.p('head', sph(0.15, 12, 8), dark, { at: [s * 0.38, 1.88, 1.14], s: [1.25, 0.42, 0.62], rot: [0, 0, -s * 0.28] });
    if (kind !== 'calf') { const h = kind === 'bullock' ? 1 : 0.55; const paint = (p: THREE.Vector3) => new THREE.Color(p.y > 2.08 + 0.56 * h ? '#d42a4a' : p.y > 2.08 + 0.34 * h ? '#ffc21a' : p.y > 2.08 + 0.2 * h ? '#2c8f9e' : '#5a4a40'); r.p('head', limb([[s * 0.13, 2.05, 1.18], [s * 0.36 * (0.6 + 0.4 * h), 2.1 + 0.22 * h, 1.14], [s * 0.4 * (0.6 + 0.4 * h), 2.1 + 0.52 * h, 1.04], [s * 0.26, 2.12 + 0.76 * h, 0.98]], (t) => 0.072 * (1 - t * 0.82), 14, 8), paint); }
  }
  r.p('body', torus(0.31, 0.035, 6.3, 8, 24), '#d42a4a', { at: [0, 1.42, 0.92], rot: [0.62, 0, 0] }); r.p('body', cyl(0.05, 0.08, 0.12, 10), '#e8b53c', { at: [0, 1.1, 1.14] }); for (let i = 0; i < 7; i++) r.p('body', sph(0.045, 7, 6), i % 2 ? '#ffc21a' : '#ff8a1f', { at: [Math.cos(i * 0.52) * 0.33, 1.42 - Math.sin(i * 0.52) * 0.24, 0.94 + Math.sin(i * 0.52) * 0.2] });
  for (const [n, x, z] of legs) { r.p(n, cap(0.115, 0.36, 6, 12), shade, { at: [x, 0.76, z] }); r.p(n, cyl(0.075, 0.07, 0.5, 10), body, { at: [x, 0.33, z] }); r.p(n, cyl(0.085, 0.105, 0.14, 10), hoof, { at: [x, 0.07, z] }); }
  r.p('tail', limb([[0, 1.45, -1.0], [0, 1.2, -1.15], [0, 0.72, -1.12]], () => 0.032, 8, 6), body); r.p('tail', sph(0.09, 8, 7), hoof, { at: [0, 0.64, -1.12], s: [0.8, 1.7, 0.8] });
  const o = beast(r); if (kind === 'calf') o.root.scale.setScalar(0.56); return o;
}
export function animCattle(c: Beast, dt: number, walking: number, graze = 0) {
  c.t += dt; c.phase += dt * 6.2 * walking; const w = Math.sin(c.phase) * 0.42 * walking;
  c.b.fl.rotation.x = w; c.b.br.rotation.x = w; c.b.fr.rotation.x = -w; c.b.bl.rotation.x = -w;
  c.b.body.position.y = 1.1 + Math.abs(Math.sin(c.phase)) * 0.03 * walking + Math.sin(c.t * 1.6) * 0.008;
  c.b.head.rotation.x = Math.sin(c.t * 0.9) * 0.06 + graze * 0.5 + w * 0.12; c.b.head.rotation.y = Math.sin(c.t * 0.47) * 0.24 * (1 - walking); c.b.tail.rotation.z = Math.sin(c.t * 2.1) * 0.42 * Math.max(0.25, Math.sin(c.t * 0.6)); c.b.tail.rotation.x = -0.1;
}
/** Yoke and wooden plough drawn behind the pair. */
export function makePlough() {
  const b = new Batch();
  b.add(cyl(0.065, 0.065, 2.5, 8), '#8a5a34', { at: [0, 1.72, 0.55], rot: [0, 0, Math.PI / 2] }); b.add(limb([[0, 1.68, 0.5], [0, 1.0, -1.1], [0, 0.32, -2.3]], () => 0.055, 10, 7), '#7b4d2c');
  b.add(limb([[0, 0.05, -1.9], [0, 0.22, -2.35], [0, 0.85, -2.72], [0, 1.22, -2.95]], () => 0.07, 10, 7), '#8a5a34'); b.add(cyl(0.035, 0.035, 0.5, 7), '#8a5a34', { at: [0, 1.2, -2.94], rot: [0, 0, Math.PI / 2] }); b.add(new THREE.ConeGeometry(0.13, 0.52, 6), '#6d7278', { at: [0, 0.02, -1.72], rot: [1.9, 0, 0] });
  return b;
}

export function makeHen(tint = 0): Beast {
  const r = new RigBuilder(); r.bone_('body', [0, 0.28, 0]); r.bone_('head', [0, 0.42, 0.16], 'body'); r.bone_('l', [0.07, 0.2, 0], 'body'); r.bone_('r', [-0.07, 0.2, 0], 'body');
  const c = ['#b9552a', '#f3ead8', '#5a3626'][tint];
  r.p('body', sph(0.21, 18, 13), c, { at: [0, 0.34, -0.02], s: [0.88, 0.9, 1.22], grad: [0.75, 1.1] }); for (let i = 0; i < 5; i++) r.p('body', sph(0.09, 9, 7), i % 2 ? '#2c4a3a' : c, { at: [(i - 2) * 0.045, 0.52 + (2 - Math.abs(i - 2)) * 0.03, -0.26], s: [0.4, 1.4, 0.8], rot: [-0.5, 0, 0] }); for (const s of [-1, 1]) r.p('body', sph(0.13, 12, 9), new THREE.Color(c).multiplyScalar(0.82).getStyle(), { at: [s * 0.17, 0.36, -0.05], s: [0.35, 0.8, 1.2] });
  r.p('head', cap(0.085, 0.12, 6, 12), c, { at: [0, 0.52, 0.18], rot: [0.25, 0, 0] }); r.p('head', sph(0.1, 14, 10), c, { at: [0, 0.63, 0.2] }); r.p('head', new THREE.ConeGeometry(0.035, 0.09, 6), '#ffb01f', { at: [0, 0.62, 0.32], rot: [Math.PI / 2, 0, 0] }); for (let i = 0; i < 3; i++) r.p('head', sph(0.034, 7, 6), '#e02a35', { at: [0, 0.73 - Math.abs(i - 1) * 0.012, 0.16 + i * 0.045] }); r.p('head', sph(0.032, 7, 6), '#e02a35', { at: [0, 0.555, 0.28], s: [0.7, 1.3, 0.7] }); for (const s of [-1, 1]) r.p('head', sph(0.019, 7, 6), '#140c08', { at: [s * 0.082, 0.65, 0.25] });
  for (const [n, s] of [['l', 1], ['r', -1]] as const) { r.p(n, cyl(0.014, 0.014, 0.2, 5), '#ffb01f', { at: [s * 0.07, 0.1, 0] }); for (let i = -1; i < 2; i++) r.p(n, cap(0.011, 0.07, 2, 5), '#ffb01f', { at: [s * 0.07 + i * 0.026, 0.012, 0.03], rot: [Math.PI / 2, 0, -i * 0.5] }); }
  return beast(r);
}
export function animHen(c: Beast, dt: number, walking: number) { c.t += dt; c.phase += dt * 14 * walking; const w = Math.sin(c.phase) * 0.7 * walking; c.b.l.rotation.x = w; c.b.r.rotation.x = -w; const pk = walking < 0.1 && Math.sin(c.t * 0.9) > 0.1 ? Math.max(0, Math.sin(c.t * 7)) : 0; c.b.body.rotation.x = pk * 0.55; c.b.head.rotation.x = pk * 1.0; c.b.head.position.z = 0.16 + Math.sin(c.phase * 2) * 0.025 * walking; }

export function makeDog(): Beast {
  const r = new RigBuilder(); const c = '#d39a58', w = '#fff1dc';
  r.bone_('body', [0, 0.45, 0]); r.bone_('head', [0, 0.66, 0.3], 'body'); r.bone_('tail', [0, 0.58, -0.34], 'body'); for (const [n, x, z] of [['fl', 0.11, 0.22], ['fr', -0.11, 0.22], ['bl', 0.11, -0.24], ['br', -0.11, -0.24]] as const) { r.bone_(n, [x, 0.4, z], 'body'); r.p(n, cap(0.052, 0.22, 5, 10), c, { at: [x, 0.24, z] }); r.p(n, sph(0.062, 9, 7), w, { at: [x, 0.05, z + 0.02], s: [1, 0.75, 1.25] }); }
  r.p('body', cap(0.165, 0.38, 8, 16), c, { at: [0, 0.48, -0.02], rot: [Math.PI / 2, 0, 0] }); r.p('body', sph(0.15, 14, 10), w, { at: [0, 0.44, 0.22], s: [0.9, 1, 0.8] }); r.p('body', torus(0.145, 0.026, 6.3, 7, 20), '#d42a4a', { at: [0, 0.62, 0.28], rot: [0.9, 0, 0] }); r.p('body', sph(0.03, 7, 6), '#e8b53c', { at: [0, 0.52, 0.4] });
  r.p('head', sph(0.215, 20, 15), c, { at: [0, 0.8, 0.36], s: [1.02, 0.95, 0.95] }); r.p('head', cap(0.095, 0.1, 6, 12), w, { at: [0, 0.735, 0.54], rot: [Math.PI / 2, 0, 0] }); r.p('head', sph(0.038, 9, 7), '#1c1310', { at: [0, 0.775, 0.67] }); r.p('head', sph(0.04, 8, 6), '#e86a7a', { at: [0, 0.665, 0.61], s: [0.8, 0.5, 1.2] });
  for (const s of [-1, 1]) { r.p('head', sph(0.046, 11, 8), '#1c1310', { at: [s * 0.095, 0.845, 0.535], s: [0.9, 1.15, 0.6] }); r.p('head', sph(0.015, 6, 5), '#fff', { at: [s * 0.09 + 0.012, 0.865, 0.565], glow: 0.7 }); r.p('head', new THREE.ConeGeometry(0.085, 0.2, 8), '#b87c3e', { at: [s * 0.145, 1.0, 0.31], rot: [0.2, 0, -s * 0.38], s: [1, 1, 0.5] }); }
  r.p('tail', limb([[0, 0.56, -0.34], [0, 0.72, -0.48], [0, 0.86, -0.4], [0, 0.83, -0.28]], (t) => 0.055 - t * 0.016, 10, 8), c); return beast(r);
}
export function animDog(c: Beast, dt: number, walking: number) { c.t += dt; c.phase += dt * 13 * walking; const w = Math.sin(c.phase) * 0.6 * walking; c.b.fl.rotation.x = w; c.b.br.rotation.x = w; c.b.fr.rotation.x = -w; c.b.bl.rotation.x = -w; c.b.tail.rotation.z = Math.sin(c.t * 12) * 0.45; c.b.head.rotation.z = Math.sin(c.t * 0.7) * 0.12; c.b.body.position.y = 0.45 + Math.abs(Math.sin(c.phase)) * 0.045 * walking; }

export function makePeacock(): Beast & { fan: THREE.Group } {
  const r = new RigBuilder(); r.bone_('body', [0, 0.5, 0]); r.bone_('head', [0, 0.72, 0.2], 'body'); r.bone_('train', [0, 0.55, -0.25], 'body'); r.bone_('l', [0.09, 0.4, 0], 'body'); r.bone_('r', [-0.09, 0.4, 0], 'body');
  const bl = '#1660c4', gr = '#168a6a';
  r.p('body', sph(0.25, 20, 14), bl, { at: [0, 0.56, 0], s: [0.86, 0.92, 1.3], grad: [0.7, 1.15] }); for (const s of [-1, 1]) r.p('body', sph(0.17, 12, 9), '#8a7a5a', { at: [s * 0.18, 0.58, -0.08], s: [0.35, 0.8, 1.4] });
  r.p('head', limb([[0, 0.68, 0.2], [0, 0.95, 0.33], [0, 1.2, 0.3]], (t) => 0.115 - t * 0.055, 9, 10), bl); r.p('head', sph(0.09, 14, 10), bl, { at: [0, 1.24, 0.32] }); r.p('head', new THREE.ConeGeometry(0.028, 0.11, 6), '#d8cdb4', { at: [0, 1.22, 0.44], rot: [Math.PI / 2, 0, 0] }); for (const s of [-1, 1]) { r.p('head', sph(0.03, 8, 6), '#fff', { at: [s * 0.066, 1.245, 0.365], s: [0.5, 0.8, 1.3] }); r.p('head', sph(0.017, 7, 6), '#0c0806', { at: [s * 0.078, 1.25, 0.37] }); }
  for (let i = -2; i < 3; i++) { r.p('head', cyl(0.004, 0.004, 0.14, 4), gr, { at: [i * 0.022, 1.38, 0.29], rot: [0, 0, -i * 0.22] }); r.p('head', sph(0.019, 6, 5), '#2fb0c8', { at: [i * 0.036, 1.455, 0.29] }); }
  for (let i = 0; i < 26; i++) { const x = (i % 5 - 2) * 0.05, z = -0.4 - Math.floor(i / 5) * 0.24; r.p('train', sph(0.1, 9, 7), i % 2 ? gr : '#1f9a78', { at: [x, 0.5 + z * 0.17, z], s: [0.7, 0.22, 1.9] }); if (i % 2) { r.p('train', sph(0.035, 7, 6), '#d9a441', { at: [x, 0.525 + z * 0.17, z - 0.05], s: [1, 0.4, 1.2] }); r.p('train', sph(0.02, 7, 6), '#16408f', { at: [x, 0.537 + z * 0.17, z - 0.05], s: [1, 0.5, 1.2] }); } }
  for (const [n, s] of [['l', 1], ['r', -1]] as const) { r.p(n, cyl(0.016, 0.016, 0.36, 5), '#8d8074', { at: [s * 0.09, 0.2, 0] }); r.p(n, cap(0.014, 0.12, 2, 5), '#8d8074', { at: [s * 0.09, 0.02, 0.05], rot: [Math.PI / 2, 0, 0] }); }
  const o = beast(r); const fb = new Batch(); toolMat ??= solidMaterial();
  for (let row = 0; row < 3; row++) for (let i = 0; i < 17 - row * 2; i++) { const n = 17 - row * 2, a = (i / (n - 1) - 0.5) * 3.0, L = 1.62 - row * 0.4; fb.group([0, 0.5, -0.3 + row * 0.03], [-0.16, 0, -a], 1, () => { fb.add(cyl(0.007, 0.012, L, 4), '#7fae48', { at: [0, L / 2, 0] }); for (let k = 0; k < 4; k++) fb.add(sph(0.1, 8, 6), k % 2 ? '#1f9a78' : '#28b088', { at: [0, L * (0.4 + k * 0.15), 0], s: [0.72, 1.4, 0.1] }); fb.add(sph(0.125, 14, 10), '#c9a22f', { at: [0, L, 0.012], s: [0.85, 1.15, 0.12] }); fb.add(sph(0.085, 12, 9), '#1fa0a8', { at: [0, L + 0.004, 0.022], s: [0.9, 1.1, 0.14] }); fb.add(sph(0.05, 10, 8), '#122f86', { at: [0, L + 0.015, 0.03], s: [0.95, 1.1, 0.2] }); }); }
  const fan = new THREE.Group(), fm = new THREE.Mesh(fb.build(), toolMat); fm.castShadow = true; fan.add(fm); o.root.add(fan); return Object.assign(o, { fan });
}
export { box };
