import * as THREE from 'three';
import type { CloseReport } from '../engine/engine';
import { jobFor } from '../engine/plan';
import { EMPTY, jobParam, type SceneParams } from '../engine/params';
import { rng } from '../engine/kolam';
import type { CropDay, Look, Planting, PlotId, ShopId } from '../engine/types';
import { Air, Bursts } from './effects';
import { Farm, Kolam3D, Lamps, buildLanterns, bundPos, lanePos, shadow, trapAt } from './field';
import { Batch, box, cyl, lathe, limb, rbox, sph } from './geo';
import { G, leafMaterial, solidMaterial, swayDepth } from './glsl';
import { buildFlowers, buildGrass, buildGround, buildLand, buildPlants, buildPond, buildScenery, paintGround, uFoot } from './island';
import { BANYAN, BELL, FIELD, FLOOR, HORSES, HOUSE, KOLAM, KOLAM_R, LAND, NURSERY, PLOTS_AT, POND, RX, RZ, SHED, TULASI, WELL, groundY, inField, walkable } from './map';
import { Post, type Quality } from './post';
import { DEFAULT_LOOK, Human, PAATTI, animCattle, animDog, animHen, makeCattle, makeDog, makeHen, makePeacock, makePlough, villager, type Beast, type Pose, type Tool } from './rigs';
import { KEYS, Sky, SkyState, skyAt, type KeyName } from './sky';

export type Mode = 'intro' | 'home' | 'walk' | 'focus' | 'photo' | 'look' | 'scene';
export interface WorldState {
  params: SceneParams; frac: number; seed: number; lamps: boolean[]; look: Look; owned: ShopId[]; plants: Planting[]; blooms: number;
  coloured: boolean; reduce: boolean; quality: Quality;
  /** Today's farm job, for the work that follows a ticked task. */
  job?: CropDay;
}
export type PlaceId = 'banyan' | 'pond' | 'thinnai' | 'well' | 'swing' | 'mango';
export interface Place { id: PlaceId; name: string; line: string; at: [number, number, number]; face: number; pose: Pose; az: number; el: number; dist: number; needs?: ShopId; sound: string }
const by = (x: number, z: number) => groundY(x, z);
export const PLACES: Place[] = [
  { id: 'banyan', name: 'Under the banyan', line: 'Shade, leaves, and the village bell', at: [BANYAN[0] + 1.55, by(BANYAN[0], BANYAN[1]) + 0.55, BANYAN[1] + 1.25], face: 0.75, pose: 'read', az: 0.95, el: 0.16, dist: 7, sound: 'leaves' },
  { id: 'pond', name: 'By the lotus pond', line: 'Slow water and the edge of the sky', at: [POND.x - 2.4, 0.12, POND.z - POND.rz - 0.15], face: 0.3, pose: 'read', az: 0.62, el: 0.15, dist: 7.6, sound: 'water' },
  { id: 'thinnai', name: 'On the thinnai', line: 'The front bench, with Paatti nearby', at: [HOUSE[0] + 2.4, 1.14, HOUSE[1] + 3.0], face: 0, pose: 'read', az: 0.36, el: 0.1, dist: 6.6, sound: 'yard' },
  { id: 'well', name: 'At the well', line: 'Birdsong and a creaking rope', at: [WELL[0] - 2.7, 0.16, WELL[1] + 1.5], face: -0.5, pose: 'read', az: -0.55, el: 0.17, dist: 7.2, sound: 'birds' },
  { id: 'swing', name: 'On the banyan swing', line: 'Back and forth, back and forth', at: [BANYAN[0] + 3.3, 1.2, BANYAN[1] + 1.2], face: 0.9, pose: 'swing', az: 1.0, el: 0.12, dist: 6.6, needs: 'swing', sound: 'leaves' },
  { id: 'mango', name: 'In the mango grove', line: 'Your own quiet island', at: [LAND.x + 0.8, by(LAND.x + 0.8, LAND.z) + 0.05, LAND.z + 0.4], face: -0.9, pose: 'read', az: -0.8, el: 0.16, dist: 8, needs: 'land', sound: 'birds' },
];

export interface Spot { id: string; label: string; x: number; z: number; r: number; index?: number }
type Shot = { t: THREE.Vector3 | [number, number, number]; az: number; el: number; dist: number; fov?: number; blur?: number };
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const KEYNUMS = Object.keys(EMPTY) as (keyof SceneParams)[];
const HOME: Shot = { t: [0.6, 1.6, 0], az: 0.3, el: 0.31, dist: 42, fov: 38 };

interface Actor { h: Human; path: THREE.Vector3[]; then?: () => void; speed: number }

export class World {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(36, 1, 0.3, 900);
  private post: Post; private sky: Sky; private farm: Farm; private kolam = new Kolam3D(); private lamps = new Lamps(); private burst = new Bursts(); private air = new Air();
  private cur: SceneParams = { ...EMPTY }; private goal: SceneParams = { ...EMPTY }; private hold = new Set<keyof SceneParams>(); private shown: SceneParams | null = null; private working: { job: CropDay; left: number; puff: number } | null = null; private rate = 2.4;
  private st!: WorldState; mode: Mode = 'intro'; private time = 0; private last = 0;
  me: Actor; private paatti: Human; private team = new THREE.Group(); private bulls: Beast[] = []; private teamWalk = 0; private hens: { b: Beast; to: THREE.Vector3; wait: number }[] = []; private dog: Beast; private peacock: ReturnType<typeof makePeacock>; private cow: Beast; private calf: Beast; private crowd: Actor[] = [];
  private planted = new THREE.Group(); private replant: (s: WorldState) => void = () => {};
  private fanAmt = 0; private bell = new THREE.Group(); private bellV = 0; private bellA = 0;
  private owned: Record<string, THREE.Object3D> = {}; private flowers: ReturnType<typeof buildFlowers>; private swing = new THREE.Group(); private bloomNow = 0; private landRise = 0;
  // camera
  private now = { t: new THREE.Vector3(1.2, 6, 0.6), az: 0.9, el: 0.2, dist: 88, fov: 34, blur: 0 }; private want = { t: new THREE.Vector3(...(HOME.t as [number, number, number])), az: 0.3, el: 0.42, dist: 41, fov: 36, blur: 0 };
  private camLag = 2.6; private tweenCam: { from: World['now']; to: World['now']; t: number; d: number; done: () => void } | null = null; private follow: (() => THREE.Vector3) | null = null; private shake = 0; private orbit = 0;
  private inset = { x: 0, y: 0 }; private insetTo = { x: 0, y: 0 }; zoomK = 1;
  // scripts
  private tweens: { t: number; d: number; f: (k: number) => void; r: () => void }[] = []; private fast = false; private skyOver: { key: KeyName; k: number } | null = null; private skyTmp = new SkyState(); private rain = 0; private festival = 0; private festivalTo = 0; private kolamTo = 0; private sparkle = 0;
  focusRain = false; focusNight = false; private place: Place | null = null;
  // input
  private keys = new Set<string>(); private drag: { x: number; y: number; moved: number; id: number } | null = null; private ray = new THREE.Raycaster(); private picks: THREE.Mesh[] = []; private lampPicks: THREE.Mesh[] = []; private mouse = new THREE.Vector2(9, 9); private hoverId = ''; private spotId = ''; private ring: THREE.Mesh; stick = { x: 0, y: 0 };
  on: { hover?: (s: { id: string; label: string; x: number; y: number; index?: number } | null) => void; pick?: (id: string, index?: number) => void; spot?: (s: Spot | null) => void; sfx?: (n: string, v?: number) => void; frame?: (ms: number) => void } = {};
  private ro: ResizeObserver; private lantern = new THREE.PointLight('#ffb05a', 0, 9, 1.6); private ambient = 0; private aiWait = 2; private dead = false;

  constructor(private canvas: HTMLCanvasElement, look: Look = DEFAULT_LOOK) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    const r = this.renderer; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    this.post = new Post(r); this.sky = new Sky(this.scene, 4096);
    const solid = solidMaterial(), leaf = leafMaterial(), depth = swayDepth();
    const add = (b: Batch, m: THREE.Material, parent: THREE.Object3D = this.scene) => { const x = new THREE.Mesh(b.build(), m); shadow(x); x.customDepthMaterial = depth; x.frustumCulled = false; parent.add(x); return x; };

    const { tex, canvas: paint } = paintGround(2048);
    const ground = buildGround(tex); this.scene.add(ground);
    const sb = new Batch(), lb = new Batch(); buildScenery(sb, lb); add(sb, solid); add(lb, leaf);
    this.scene.add(buildGrass(paint, 21000), buildPond());
    this.flowers = buildFlowers(); this.scene.add(this.flowers.mesh);
    this.farm = new Farm(solid); this.farm.foot = uFoot; this.scene.add(this.farm.group);
    this.scene.add(this.lantern, this.kolam.group, this.lamps.group, this.burst.mesh, this.air.group);

    // things that are bought
    const land = new THREE.Group(), l1 = new Batch(), l2 = new Batch(); buildLand(l1, l2); add(l1, solid, land); add(l2, leaf, land); land.add(buildGrass(paint, 4200, true)); land.visible = false; this.scene.add(land); this.owned.land = land;
    const lan = add(buildLanterns(), solid); lan.visible = false; this.owned.lanterns = lan;
    this.scene.add(this.planted); this.replant = (s) => { for (const x of this.planted.children) (x as THREE.Mesh).geometry.dispose(); this.planted.clear(); if (!s.plants.length) return; const b = new Batch(), l = new Batch(); buildPlants(b, l, s.plants, s.quality === 'light'); add(b, solid, this.planted); if (l.count) add(l, leaf, this.planted); };
    this.buildSwing(solid); this.owned.swing = this.swing; this.buildBell(solid);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffc21a', transparent: true, opacity: 0, depthWrite: false })); this.scene.add(this.ring);

    // people and animals
    this.me = { h: new Human(look), path: [], speed: 3.1 }; this.me.h.pos.set(KOLAM[0] + 3.4, 0, KOLAM[1] + 2.6); this.me.h.heading = 0.4; this.scene.add(this.me.h.root);
    this.paatti = new Human(PAATTI); this.paatti.pose = 'sit'; this.paatti.pos.set(HOUSE[0] - 2.5, 1.14, HOUSE[1] + 2.95); this.paatti.heading = 0.35; this.paatti.root.rotation.y = 0.35; this.scene.add(this.paatti.root);
    for (let i = 0; i < 2; i++) { const b = makeCattle('bullock', i); b.root.position.set(i ? 0.68 : -0.68, 0, 0); this.bulls.push(b); this.team.add(b.root); }
    const pm = add(makePlough(), solid, this.team); pm.visible = false; this.owned.plough = pm; this.parkTeam(); this.scene.add(this.team);
    this.cow = makeCattle('cow'); this.cow.root.position.set(5.4, 0, -10.6); this.cow.root.rotation.y = 0.6; this.calf = makeCattle('calf'); this.calf.root.position.set(6.9, 0, -9.7); this.calf.root.rotation.y = -0.7; const cattle = new THREE.Group(); cattle.add(this.cow.root, this.calf.root); this.scene.add(cattle); this.owned.cattle = cattle;
    const hens = new THREE.Group(); for (let i = 0; i < 3; i++) { const b = makeHen(i); b.root.position.set(-7.4 + i, 0, -4.6 + i * 0.6); b.root.scale.setScalar(1.25); this.hens.push({ b, to: b.root.position.clone(), wait: i }); hens.add(b.root); } this.scene.add(hens); this.owned.hens = hens;
    this.dog = makeDog(); this.dog.root.scale.setScalar(1.15); this.dog.root.position.set(-7, 0, 3); this.scene.add(this.dog.root); this.owned.dog = this.dog.root;
    this.peacock = makePeacock(); this.peacock.root.position.set(-4.2, 0.35, 5.7); this.peacock.root.rotation.y = 0.5; this.scene.add(this.peacock.root); this.owned.peacock = this.peacock.root;
    for (const k of ['cattle', 'hens', 'dog', 'peacock']) this.owned[k].visible = false;

    this.buildPicks(); this.kolam.set(48); this.bindInput();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement ?? canvas); this.resize();
    r.setAnimationLoop((t) => this.tick(t));
  }

  /** Compiles every scene shader off the main thread, then starts drawing. */
  async warm(s: WorldState) {
    this.renderer.setAnimationLoop(null); this.sync(s, true); this.sky.state.lerp(this.skyTarget(), 1); this.sky.update(this.scene, 0);
    this.renderer.setRenderTarget(this.post.scene);
    try { await this.renderer.compileAsync(this.scene, this.camera); } catch { /* it compiles on the first frame instead */ }
    this.renderer.setRenderTarget(null); if (this.dead) return; Object.assign(this.now, this.want, { t: this.want.t.clone() }); this.inset = { ...this.insetTo };
    await new Promise<void>((r) => { let n = 0; this.renderer.setAnimationLoop((t) => { this.tick(t); if (++n === 2) r(); }); });
  }
  dispose() { this.dead = true; this.renderer.setAnimationLoop(null); this.ro.disconnect(); this.unbind?.(); this.renderer.dispose(); }

  // ---------- building ----------
  private buildSwing(m: THREE.Material) {
    const b = new Batch(); for (const s of [-1, 1]) b.add(cyl(0.022, 0.022, 4.4, 5), '#d8b45e', { at: [s * 0.42, -2.2, 0] }); b.add(rbox(1.05, 0.08, 0.42, 0.03), '#a8723f', { at: [0, -4.4, 0] }); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) b.add(sph(0.05, 6, 5), i % 2 ? '#ffc21a' : '#ff8a1f', { at: [s * 0.42, -3.2 - i * 0.22, 0.03] });
    const x = new THREE.Mesh(b.build(), m); shadow(x); this.swing.add(x); this.swing.position.set(BANYAN[0] + 3.3, 5.55, BANYAN[1] + 1.2); this.swing.rotation.order = 'YXZ'; this.swing.rotation.y = 0.9; this.swing.visible = false; this.scene.add(this.swing);
  }
  private buildBell(m: THREE.Material) {
    const b = new Batch(); b.add(cyl(0.02, 0.02, 0.5, 5), '#7b5636', { at: [0, -0.2, 0] }); b.add(lathe([[0.001, 0.52], [0.1, 0.52], [0.2, 0.44], [0.24, 0.2], [0.34, 0.02], [0.36, 0], [0.3, 0.02], [0.001, 0.1]], 22), '#d9a441', { at: [0, -0.95, 0], grad: [0.8, 1.15], glow: 0.06 }); b.add(sph(0.07, 10, 8), '#8a5a2a', { at: [0, -0.98, 0] }); b.add(limb([[0, -0.98, 0], [0, -1.4, 0.02]], () => 0.016, 2, 5), '#d42a4a');
    const x = new THREE.Mesh(b.build(), m); shadow(x); this.bell.add(x); this.bell.position.set(BELL[0], by(...BELL) + 2.46, BELL[1]); this.bell.rotation.order = 'YXZ'; this.bell.rotation.y = 0.5; this.scene.add(this.bell);
  }
  private buildPicks() {
    const mk = (id: string, label: string, at: [number, number, number], s: [number, number, number]) => { const m = new THREE.Mesh(box(...s), new THREE.MeshBasicMaterial({ visible: false })); m.position.set(...at); m.userData = { id, label }; this.scene.add(m); this.picks.push(m); return m; };
    mk('house', 'Your house: shop and supplies', [HOUSE[0], 2.4, HOUSE[1]], [8, 5, 5.4]); mk('paatti', 'Paatti: this week’s goal', [HOUSE[0] - 2.5, 1.9, HOUSE[1] + 3], [1.4, 2, 1.4]);
    mk('banyan', 'Banyan: start a focus session', [BANYAN[0], 4.6, BANYAN[1]], [8, 7, 7]); mk('well', 'The well', [WELL[0], 1.4, WELL[1]], [3.4, 3, 3.4]); mk('bell', 'Ring the bell', [BELL[0], 1.5, BELL[1]], [2.2, 3, 1.4]);
    mk('bulls', 'Say hello to the bullocks', [SHED[0], 1.2, SHED[1] + 0.9], [4.6, 2.6, 2.6]); mk('pond', 'Lotus pond: a quiet place to focus', [POND.x, 0, POND.z], [8.4, 0.7, 4.6]); mk('horses', 'Ayyanar’s horses, guarding the farm', [HORSES[0], 1.4, HORSES[1]], [3.4, 3, 2]);
    mk('field', 'Your field', [FIELD.x, 0.3, FIELD.z], [FIELD.w, 0.9, FIELD.d]); mk('nursery', 'Nursery bed', [NURSERY.x, 0.2, NURSERY.z], [NURSERY.w, 0.6, NURSERY.d]); mk('floor', 'Threshing floor', [FLOOR[0], 0.3, FLOOR[1]], [5.4, 0.7, 5.4]); mk('tulasi', 'Tulasi plant', [TULASI[0], 1, TULASI[1]], [1.3, 2.2, 1.3]);
    for (let i = 0; i < this.lamps.max; i++) { const m = new THREE.Mesh(sph(0.42, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); m.userData = { id: 'lamp', index: i }; this.scene.add(m); this.lampPicks.push(m); }
  }

  // ---------- state ----------
  sync(s: WorldState, snap = false) {
    const first = !this.st; const prev = this.st; this.st = s;
    if (!prev || JSON.stringify(prev.look) !== JSON.stringify(s.look)) this.me.h.setLook(s.look);
    if (this.mode !== 'scene') { this.goal = this.shown ?? s.params; this.kolamTo = s.frac; if (!prev || prev.seed !== s.seed) this.kolam.set(s.seed); this.lamps.set(s.lamps); }
    this.lamps.pos.forEach((p, i) => this.lampPicks[i].position.copy(p).setY(0.3)); this.lampPicks.forEach((m, i) => (m.visible = i < this.lamps.n));
    for (const k of ['hens', 'dog', 'peacock', 'lanterns', 'swing', 'cattle']) this.owned[k].visible = s.owned.includes(k as ShopId);
    if (!prev || (prev.quality === 'light') !== (s.quality === 'light') || JSON.stringify(prev.plants) !== JSON.stringify(s.plants)) this.replant(s);
    if (s.owned.includes('land') && !this.owned.land.visible) { this.owned.land.visible = true; this.landRise = first || snap ? 1 : 0; if (!first && !snap) this.showLand(); }
    if (!prev || prev.quality !== s.quality) { this.post.quality = s.quality; this.sky.sun.shadow.mapSize.setScalar(s.quality === 'full' ? 4096 : s.quality === 'balanced' ? 2048 : 1024); this.sky.sun.shadow.map?.dispose(); this.sky.sun.shadow.map = null; this.resize(); }
    if (first || snap || s.reduce) { if (this.mode !== 'scene' || first || snap) this.cur = { ...(this.shown ?? s.params) }; this.farm.flow = s.params.water > 0.2 ? 1 : 0; this.kolam.progress.value = s.frac; this.bloomNow = this.bloomTarget(); }
  }
  private bloomTarget() { const n = this.flowers.spots.length; return this.st.owned.includes('flowers') ? n : Math.min(n, this.st.blooms * 3); }
  /** Shows another day of the crop without changing anything. */
  preview(p: SceneParams | null) { this.shown = p; this.goal = p ?? this.st.params; this.rate = p ? 6 : 2.4; }
  setInset(l: number, r: number, t: number, b: number) { this.insetTo = { x: (l - r) / 2, y: (t - b) / 2 }; }

  setMode(m: Mode, place?: PlaceId) {
    const from = this.mode; this.mode = m; this.follow = null; this.camLag = 2.6; this.zoomK = 1; const h = this.me.h; h.look = null; this.stopWork(); h.tool = 'none'; this.orbit = 0; this.place = null;
    if (from === 'focus') { h.pose = 'idle'; const p = this.freeNear(h.pos.x, h.pos.z); h.pos.set(p.x, by(p.x, p.z), p.z); this.focusRain = this.focusNight = false; }
    if (m === 'home' || m === 'photo') { if (m === 'home') this.setWant(HOME); this.aiWait = 1.5; }
    if (m === 'intro') { this.setWant({ t: [2, 1.4, 0], az: 0.62, el: 0.17, dist: 40, fov: 38 }); this.orbit = 0.028; }
    if (m === 'look') { h.pos.set(KOLAM[0] + 0.2, 0.05, KOLAM[1] + 4.3); h.heading = 0.35; h.pose = 'idle'; this.me.path = []; this.setWant({ t: [KOLAM[0] + 0.2, 1.35, KOLAM[1] + 4.3], az: 0.4, el: 0.1, dist: 6.4, fov: 32, blur: 0.8 }); this.camLag = 3.4; }
    if (m === 'walk') { this.me.path = []; if (h.pos.y > 0.9 || !walkable(h.pos.x, h.pos.z, true)) { const p = this.freeNear(h.pos.x, h.pos.z); h.pos.set(p.x, by(p.x, p.z), p.z); } h.pose = 'idle'; this.want.az = this.now.az; this.want.el = 0.3; this.want.dist = 9.5; this.want.fov = 46; this.want.blur = 0.35; this.camLag = 4.5; }
    if (m === 'focus' && place) {
      const p = PLACES.find((x) => x.id === place)!; this.place = p; this.me.path = []; h.pos.set(...p.at); h.heading = p.face; h.root.rotation.y = p.face; h.pose = p.pose; h.tool = p.pose === 'read' ? 'book' : 'none';
      this.setWant({ t: [p.at[0], p.at[1] + 0.95, p.at[2]], az: p.az, el: p.el, dist: p.dist, fov: 34, blur: 0.9 }); this.camLag = 1.5; this.orbit = 0;
    }
    if (m !== 'walk' && this.spotId) { this.spotId = ''; this.on.spot?.(null); }
    this.canvas.style.cursor = 'grab';
  }
  private setWant(s: Shot) { const t = Array.isArray(s.t) ? new THREE.Vector3(...s.t) : s.t; Object.assign(this.want, { az: s.az, el: s.el, dist: s.dist, fov: s.fov ?? 36, blur: s.blur ?? 0 }); this.want.t.copy(t); while (this.now.az - this.want.az > Math.PI) this.now.az -= Math.PI * 2; while (this.now.az - this.want.az < -Math.PI) this.now.az += Math.PI * 2; }
  zoom(d: number) { this.zoomK = clamp(this.zoomK * (d > 0 ? 0.82 : 1 / 0.82), this.mode === 'walk' ? 0.45 : 0.34, 1.7); }

  // ---------- scripts ----------
  skip() { this.fast = true; for (const t of this.tweens.splice(0)) { t.f(1); t.r(); } if (this.tweenCam) { const c = this.tweenCam; this.tweenCam = null; Object.assign(this.now, c.to, { t: c.to.t.clone() }); c.done(); } }
  private tween(d: number, f: (k: number) => void = () => {}) { return new Promise<void>((r) => { if (this.fast || this.st?.reduce) { f(1); r(); } else this.tweens.push({ t: 0, d, f, r }); }); }
  private wait(d: number) { return this.tween(d); }
  private shot(s: Shot, d: number) {
    this.setWant(s); this.follow = null;
    return new Promise<void>((r) => { if (this.fast || this.st?.reduce || d <= 0) { Object.assign(this.now, this.want, { t: this.want.t.clone() }); r(); return; } this.tweenCam?.done(); this.tweenCam = { from: { ...this.now, t: this.now.t.clone() }, to: { ...this.want, t: this.want.t.clone() }, t: 0, d, done: r }; });
  }
  private key(k: keyof SceneParams, to: number, d: number, f?: (v: number) => void) { const a = this.cur[k]; this.hold.add(k); return this.tween(d, (t) => { this.cur[k] = lerp(a, to, t); f?.(this.cur[k]); }).then(() => { this.cur[k] = to; this.hold.delete(k); }); }
  private villagers(n: number) {
    const R = rng(91);
    while (this.crowd.length < n) { const i = this.crowd.length; const h = new Human(villager(i, R())); h.root.visible = false; this.scene.add(h.root); this.crowd.push({ h, path: [], speed: 3 }); }
    return this.crowd.slice(0, n);
  }
  private parkTeam() { this.team.position.set(SHED[0], 0, SHED[1] + 0.7); this.team.rotation.y = 0.12; this.owned.plough && (this.owned.plough.visible = false); this.teamWalk = 0; }

  /** Runs the night's work: every job that was done, then whatever went wrong, then the harvest. */
  async playClose(rep: CloseReport, after: SceneParams) {
    this.mode = 'scene'; this.fast = false; const h = this.me.h; h.look = null; this.setInset(0, 0, 0, 0); this.zoomK = 1; this.orbit = 0; this.me.path = []; this.working = null; this.shown = null; this.goal = this.st.params; this.parkTeam();
    this.skyOver = { key: 'dusk', k: 0 }; void this.tween(1.6, (k) => { if (this.skyOver) this.skyOver.k = k * 0.8; });
    const days = [...(rep.finished ? [{ day: rep.finished, credit: 1 }] : []), ...rep.jobsDone].slice(-3);
    if (rep.result.outcome === 'full') { await this.shot({ t: [KOLAM[0] + 0.3, 0.5, KOLAM[1]], az: 0.52, el: 0.7, dist: 12, fov: 34, blur: 0.25 }, 1.3); this.kolamDone(); await this.wait(1.0); }
    for (const [i, d] of days.entries()) {
      const job = jobFor(d.day), k = jobParam(job), last = i === days.length - 1 && !rep.attack;
      // Work that was already seen when the tasks were ticked is only looked at, not done again
      if (Math.abs(this.st.params[k] - after[k]) < 0.02) { if (last) await this.admire(job); } else await this.job(job, after, last, rep);
    }
    if (!days.length && !rep.attack) { h.pose = 'sad'; await this.shot({ t: [h.pos.x, 1.3, h.pos.z], az: h.heading + 0.5, el: 0.14, dist: 8, blur: 0.8 }, 1.4); await this.wait(1.2); }
    if (rep.attack) await this.attack(rep.attack, after);
    this.goal = after; this.rate = 2.4;
    if (rep.harvested) await this.festivalScene(after);
    else if (!rep.attack) { h.tool = 'none'; h.pose = days.length ? 'cheer' : 'idle'; if (days.length) this.on.sfx?.('done'); await this.shot({ t: [2, 0.6, 0.5], az: 0.34, el: 0.36, dist: 33, fov: 36 }, 1.7); }
    this.fast = false;
  }

  kolamDone() {
    this.kolamTo = 1; if (this.st.coloured) void this.tween(1.6, (k) => (this.kolam.colour.value = k)); this.on.sfx?.('kolam');
    for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283; this.burst.emit(1, [KOLAM[0] + Math.cos(a) * KOLAM_R, 0.15, KOLAM[1] + Math.sin(a) * KOLAM_R], 3, { speed: 0.4, up: 2.2, life: 1.6, size: 0.14, cols: ['#ffd27a', '#ffb347', '#fff2c8'] }); }
    this.fanAmt = 1; this.me.h.pose = this.mode === 'scene' ? 'cheer' : this.me.h.pose;
  }

  /** Where today's job stands, for the farmer and the dust: x, z, the way to face, the pose and the tool. */
  private workSpot(job: CropDay): { x: number; y: number; z: number; face: number; pose: Pose; tool: Tool } {
    const c = this.cur, a = job.action, k = clamp(c[jobParam(job)], 0, 1), lane = lanePos(a === 'scare' ? 1 - k : k), f = (lane.dir * Math.PI) / 2, on = (pose: Pose, tool: Tool = 'none') => ({ x: lane.x, y: 0.02, z: lane.z, face: f, pose, tool });
    switch (a) {
      case 'plough': return on('plough');
      case 'level': case 'spread': return on('spread', 'bag');
      case 'transplant': return on('bend', 'seedlings');
      case 'weed': return on('bend');
      case 'inspect': return on('inspect');
      case 'harvest': return on('cut', 'sickle');
      case 'scare': return on('scare', 'stick');
      case 'sow': return { x: NURSERY.x - NURSERY.w / 2 - 0.5, y: 0.02, z: NURSERY.z + (k - 0.5) * (NURSERY.d - 0.6), face: Math.PI / 2, pose: 'sow', tool: 'basket' };
      case 'dig': return { x: WELL[0] - 1.9, y: 0.02, z: WELL[1] + 1.5, face: 2.2, pose: 'dig', tool: 'hoe' };
      case 'water': return { x: WELL[0] - 1.65, y: 0.12, z: WELL[1] + 1, face: 2.1, pose: 'water', tool: 'none' };
      case 'build': { const p = bundPos(k); return { x: p.x, y: 0.35, z: p.z, face: p.heading, pose: 'build', tool: 'none' }; }
      case 'drain': return { x: FIELD.x - FIELD.w / 2 - 0.1, y: 0.3, z: 4.2, face: 0.4, pose: 'dig', tool: 'hoe' };
      case 'trap': { const [x, z] = trapAt(k - 0.001); return { x: x - 0.9, y: 0.02, z, face: 1.57, pose: 'hammer', tool: 'hammer' }; }
      case 'scarecrow': return { x: FIELD.x + 2.5, y: 0.02, z: FIELD.z + 0.3, face: -2.2, pose: 'hammer', tool: 'hammer' };
      case 'sweep': { const t = k * Math.PI * 2; return { x: FLOOR[0] + Math.cos(t) * 1.8, y: 0.05, z: FLOOR[1] + Math.sin(t) * 1.8, face: -t, pose: 'sweep', tool: 'broom' }; }
    }
  }
  /** One frame of the farmer working behind the edge of today's job, for a short while after a tick. */
  private work(dt: number) {
    const w = this.working; if (!w) return false; w.left -= dt; w.puff -= dt; const h = this.me.h, a = w.job.action, s = this.workSpot(w.job);
    if (w.left <= 0) { this.stopWork(); this.aiWait = 1.2; return true; }
    if (a === 'plough') { const T = this.team, dir = Math.sign(Math.sin(s.face)) || 1; T.position.set(s.x + dir * 1.7, 0.05, s.z); T.rotation.y = s.face; this.owned.plough.visible = true; this.teamWalk = 1; h.pos.set(clamp(s.x - dir * 1.8, FIELD.x - FIELD.w / 2, FIELD.x + FIELD.w / 2), s.y, s.z); } else h.pos.set(s.x, s.y, s.z);
    h.heading = s.face; h.pose = s.pose; h.tool = s.tool;
    if (w.puff <= 0) {
      w.puff = this.st.quality === 'light' ? 0.24 : 0.14; const at: [number, number, number] = [s.x + Math.sin(s.face) * 0.6, s.y + 0.35, s.z + Math.cos(s.face) * 0.6];
      if (a === 'water' || a === 'drain') this.burst.emit(3, at, 5, { spread: 0.3, speed: 1, up: 1.8, life: 0.8, size: 0.12, cols: ['#c8f0f4', '#7cc9d6'], g: 7 });
      else if (a === 'weed' || a === 'harvest') this.burst.emit(2, at, 3, { spread: 0.4, speed: 1.2, up: 2.4, life: 1.1, size: 0.15, cols: a === 'weed' ? ['#8a9a3a', '#b56ad6'] : ['#edcb6a', '#dcb24a'], g: 4 });
      else if (a === 'sow' || a === 'spread' || a === 'level') this.burst.emit(3, [at[0], 1.1, at[2]], 4, { spread: 0.4, speed: 1.3, up: 0.8, life: 0.8, size: 0.08, cols: a === 'sow' ? ['#e9c86a'] : ['#f3ecdc', '#dfe6ee'], g: 5 });
      else if (a !== 'inspect' && a !== 'scare') this.burst.emit(0, at, 3, { spread: 0.5, speed: 0.9, up: 1.1, life: 1.1, size: 0.7, cols: ['#8a5a38', '#b98a58'], g: 0.7 });
    }
    return true;
  }
  private stopWork() { if (!this.working) return; this.working = null; this.parkTeam(); const h = this.me.h; h.tool = 'none'; h.pose = 'idle'; }
  /** A look at work that is already finished. */
  private async admire(job: CropDay) {
    const h = this.me.h, s = this.workSpot(job); h.pos.set(s.x, s.y, s.z); h.heading = 0.4; h.tool = 'none'; h.pose = 'cheer'; if (job.action === 'scare') this.air.scare(1);
    const wide = job.site === 'field' || job.site === 'bunds' || job.action === 'water';
    await this.shot({ t: wide ? [FIELD.x, 0.4, FIELD.z] : [s.x, 0.9, s.z], az: wide || job.site === 'well' ? 0.5 : -0.5, el: wide ? 0.42 : 0.3, dist: wide ? 24 : 10, fov: 38, blur: 0.2 }, 1.4); await this.wait(0.8);
  }

  private async job(job: CropDay, after: SceneParams, last: boolean, rep: CloseReport) {
    const { action } = job, key = jobParam(job), { h } = this.me, me = this.me, B = this.burst, sfx = (n: string) => this.on.sfx?.(n);
    const set = (pose: Pose, tool: Tool = 'none') => { h.pose = pose; h.tool = tool; };
    const land = (...k: (keyof SceneParams)[]) => { const g = { ...this.goal }; for (const x of k) (g[x] as number) = after[x]; this.goal = g; };
    const dust = (n = 8, cols = ['#b98a58', '#d2ab7a']) => B.emit(0, [h.pos.x, h.pos.y + 0.2, h.pos.z], n, { spread: 0.6, speed: 0.9, up: 1.2, life: 1.3, size: 0.8, cols, g: 0.6 });
    const inF = (u: number, v: number): [number, number] => [FIELD.x + (u - 0.5) * FIELD.w, FIELD.z + (v - 0.5) * FIELD.d];
    const every = (dt: number, d: number, f: () => void) => { let n = 0; return (k: number) => { const t = k * d; while (n * dt < t) { n++; f(); } }; };
    this.rate = 2.2;
    switch (action) {
      case 'plough': {
        const T = this.team; this.owned.plough.visible = true; this.teamWalk = 1; let p = lanePos(this.cur.plough); T.position.set(p.x, 0.05, p.z); T.rotation.y = (p.dir * Math.PI) / 2; set('plough'); sfx('plough');
        await this.shot({ t: [p.x + 2, 0.9, p.z], az: 0.75, el: 0.19, dist: 11.5, fov: 40, blur: 0.5 }, 0); this.follow = () => new THREE.Vector3(T.position.x, 0.9, T.position.z);
        const from = this.cur.plough, D = 9.5 * Math.max(0.5, after.plough - from), tick = every(0.09, D, () => { B.emit(0, [T.position.x - Math.sin(T.rotation.y) * 2, 0.15, T.position.z], 3, { spread: 0.5, speed: 1.1, up: 1.3, life: 1.3, size: 0.9, cols: ['#8a5a38', '#b98a58'], g: 0.7 }); });
        void this.wait(D * 0.4).then(() => { this.follow = null; void this.shot({ t: [FIELD.x, 0, FIELD.z], az: 0.5, el: 0.62, dist: 25, fov: 38, blur: 0.15 }, D * 0.5); });
        await this.key('plough', after.plough, D, (v) => { p = lanePos(v); T.position.set(p.x + p.dir * 1.7, 0.05, p.z); const want = (p.dir * Math.PI) / 2; T.rotation.y += (want - T.rotation.y) * 0.16; h.pos.set(T.position.x - Math.sin(T.rotation.y) * 3.5, 0.02, T.position.z - Math.cos(T.rotation.y) * 3.5); h.heading = T.rotation.y; tick(clamp((v - from) / Math.max(0.01, after.plough - from), 0, 1)); });
        this.teamWalk = 0; land('plough'); break;
      }
      case 'sow': {
        const z0 = NURSERY.z - 1.9; h.pos.set(NURSERY.x + 2.3, 0, z0); h.heading = -Math.PI / 2; set('sow', 'basket'); void this.shot({ t: [NURSERY.x, 0.8, NURSERY.z], az: -0.55, el: 0.26, dist: 9.4, fov: 38, blur: 0.7 }, 1.2); sfx('seeds');
        const tick = every(0.16, 4.4, () => B.emit(3, [h.pos.x - 0.6, 1.2, h.pos.z], 5, { spread: 0.2, speed: 1.4, up: 1, life: 0.9, size: 0.07, cols: ['#e9c86a', '#d9a441'], g: 5 }));
        void this.wait(1).then(() => land('sprouted', 'sprout')); await this.tween(4.4, (k) => { h.pos.z = z0 + k * 3.8; h.pos.y = by(h.pos.x, h.pos.z); tick(k); }); break;
      }
      case 'dig': {
        const [wx, wz] = WELL; h.pos.set(wx - 1.7, 0, wz + 1.7); h.heading = 2.4; set('dig', 'hoe'); void this.shot({ t: [wx, 1.1, wz], az: 0.62, el: 0.24, dist: 10.5, fov: 38, blur: 0.6 }, 1.2);
        const tick = every(0.42, 3.4, () => { B.emit(0, [wx, 0.2, wz], 14, { spread: 1, speed: 1.6, up: 2.6, life: 1.2, size: 0.8, cols: ['#7a5236', '#a87c52'], g: 3 }); B.emit(3, [wx, 0.2, wz], 7, { spread: 0.7, speed: 2, up: 4.5, life: 1, size: 0.17, cols: ['#6d4a30'], g: 9 }); sfx('thud'); });
        await this.tween(3.2, tick); sfx('rise'); B.emit(0, [wx, 0.2, wz], 30, { spread: 1.8, speed: 1.6, up: 1.2, life: 1.4, size: 1.1, cols: ['#c0b299', '#a87c52'] }); await this.key('well', after.well, 2, () => {}); set('cheer'); if (after.well > 0.99) B.emit(3, [wx, 1.4, wz], 40, { spread: 0.4, speed: 1.2, up: 5, life: 1.2, size: 0.15, cols: ['#a9e4ec', '#5fb3c4'], g: 9 }); await this.wait(0.9); break;
      }
      case 'build': case 'drain': {
        const drain = action === 'drain'; const x = FIELD.x - FIELD.w / 2 - 0.2; h.pos.set(x + (drain ? 0.1 : 0), 0.3, drain ? 4.4 : -3.4); h.heading = drain ? 0.4 : 0; set(drain ? 'dig' : 'build', drain ? 'hoe' : 'none');
        await this.shot({ t: [x + 1.4, 0.6, h.pos.z + 0.8], az: drain ? 0.62 : -0.45, el: drain ? 0.34 : 0.24, dist: 9, fov: 40, blur: 0.6 }, 1.1); sfx(drain ? 'water' : 'thud'); const z0 = h.pos.z; const tick = every(0.35, 3.6, () => dust(6, ['#7a5236', '#8a7a48']));
        void this.wait(0.5).then(() => land(key, 'water', 'fresh', 'stale', 'wet', 'damp', 'gold', 'goldWet')); if (!drain) void this.wait(1.6).then(() => void this.shot({ t: [FIELD.x, 0, FIELD.z], az: 0.12, el: 0.5, dist: 25, fov: 38 }, 2.2));
        await this.tween(3.7, (k) => { if (!drain) h.pos.z = z0 + k * 6; tick(k); }); break;
      }
      case 'water': {
        const [wx, wz] = WELL; h.pos.set(wx - 1.65, 0.12, wz + 1.0); h.heading = 2.1; set('water', 'none'); void this.shot({ t: [wx - 0.5, 1.4, wz + 0.2], az: 0.5, el: 0.2, dist: 8.4, fov: 40, blur: 0.65 }, 1.1); sfx('bucket');
        const b = this.farm.bucket; await this.tween(1.9, (k) => { b.position.y = 1.25 - Math.sin(k * Math.PI) * 1.4 + (k > 0.5 ? (k - 0.5) * 0.9 : 0); }); B.emit(3, [wx - 1.1, 1.0, wz + 0.7], 46, { spread: 0.25, speed: 1.4, up: 2, life: 0.9, size: 0.13, cols: ['#c8f0f4', '#7cc9d6'], g: 7 }); sfx('water');
        void this.shot({ t: [FIELD.x + 1, 0.2, FIELD.z - 0.6], az: 0.55, el: 0.3, dist: 19, fov: 40, blur: 0.35 }, 2.8); void this.tween(1.4, (k) => (this.farm.flow = Math.max(this.farm.flow, k * 1.1))); await this.wait(0.9); this.rate = 1.3; land('fill', 'fresh', 'stale', 'water', 'wet', 'damp', 'puddle', 'thirst', 'height', 'green', 'ears', 'bend', 'gold', 'goldWet', 'dull'); await this.wait(2.9); b.position.y = 1.25; break;
      }
      case 'transplant': case 'harvest': {
        const cut = action === 'harvest', team = this.villagers(3); if (cut) { this.goal = { ...this.goal, gold: 1, goldWet: 1, ears: Math.max(this.goal.ears, 0.6), bend: 1, water: 0, fresh: 0, stale: 0 }; this.skyOver = { key: 'dusk', k: 0.9 }; }
        const crew = [me, ...team]; crew.forEach((a, i) => { a.h.root.visible = true; a.h.pose = cut ? 'cut' : 'bend'; a.h.tool = cut ? 'sickle' : 'seedlings'; a.path = []; a.h.pos.y = 0.02; if (i) a.h.t = i * 1.3; });
        const from = this.cur[key], D = cut ? 8 : 7.5; void this.shot({ t: [FIELD.x - 5, 0.8, FIELD.z + 2.5], az: 0.28, el: cut ? 0.3 : 0.17, dist: 11.5, fov: 40, blur: 0.6 }, 0).then(() => this.shot({ t: [FIELD.x + 2, 0.4, FIELD.z], az: 0.62, el: 0.42, dist: 23, fov: 38, blur: 0.15 }, D * 0.85)); sfx(cut ? 'cut' : 'plant');
        const tick = every(0.14, D, () => crew.forEach((a) => (cut ? B.emit(2, [a.h.pos.x, 0.8, a.h.pos.z], 2, { spread: 0.5, speed: 1.2, up: 2, life: 1.3, size: 0.13, cols: ['#edcb6a', '#dcb24a'], g: 2.4 }) : B.emit(3, [a.h.pos.x, 0.25, a.h.pos.z], 2, { spread: 0.4, speed: 0.9, up: 1.7, life: 0.6, size: 0.1, cols: ['#9fd8dc', '#8a6a4a'], g: 7 }))));
        if (!cut) land('sprouted', 'density', 'height', 'green'); await this.key(key, after[key], D, (v) => { crew.forEach((a, i) => { const p = lanePos(Math.max(0, v - i * 0.045)); a.h.pos.set(p.x, 0.02, p.z + (i % 2 ? 0.45 : -0.2)); a.h.heading = (p.dir * Math.PI) / 2; }); tick((v - from) / Math.max(0.01, after[key] - from)); });
        if (!cut) team.forEach((a) => { a.h.pose = 'cheer'; a.h.tool = 'none'; void this.wait(1.6).then(() => { a.h.root.visible = false; }); }); break;
      }
      case 'weed': case 'inspect': case 'spread': case 'level': {
        const pose: Pose = action === 'weed' ? 'bend' : action === 'inspect' ? 'inspect' : 'spread'; const a = inF(0.18, 0.66), b = inF(0.72, 0.5); h.pos.set(a[0], 0.02, a[1]); h.heading = Math.atan2(b[0] - a[0], b[1] - a[1]); set(pose, pose === 'spread' ? 'bag' : 'none');
        void this.shot({ t: [a[0] + 1.5, 1.1, a[1]], az: 0.5, el: this.cur.height > 0.6 ? 0.42 : 0.19, dist: 9, fov: 40, blur: 0.65 }, 0.9).then(() => { this.follow = () => new THREE.Vector3(h.pos.x + 0.8, 1.0, h.pos.z); }); sfx(action === 'inspect' ? 'leaves' : 'seeds');
        const tick = every(0.2, 4.6, () => { if (action === 'weed') B.emit(2, [h.pos.x, 0.7, h.pos.z], 3, { spread: 0.4, speed: 1.4, up: 3, life: 1.2, size: 0.17, cols: ['#8a9a3a', '#a7a744', '#b56ad6'], g: 5 }); else if (pose === 'spread') B.emit(0, [h.pos.x + 0.5, 1.2, h.pos.z], 5, { spread: 0.6, speed: 1.6, up: 0.6, life: 1.4, size: 0.5, cols: ['#f3ecdc', '#dfe6ee'], g: 1.2 }); else B.emit(1, [h.pos.x + 0.5, 1.1, h.pos.z], 1, { spread: 0.8, speed: 0.3, up: 0.9, life: 1.1, size: 0.12, cols: ['#d8ff8a'] }); });
        void this.wait(1.3).then(() => { this.rate = 1.2; land(key, 'weeds', 'regrow', 'grain', 'wet', 'damp', 'height', 'green', 'dull', 'ears', 'bend', 'gold', 'goldWet', 'sick', 'bloom', 'blossom'); }); await this.tween(4.6, (k) => { h.pos.x = lerp(a[0], b[0], k); h.pos.z = lerp(a[1], b[1], k); tick(k); }); this.follow = null;
        if (rep.noBag && (action === 'spread' || action === 'level')) { set('sad'); await this.wait(0.8); } break;
      }
      case 'trap': case 'scarecrow': {
        const sc = action === 'scarecrow', p: [number, number] = sc ? [FIELD.x + 2.5, FIELD.z + 0.3] : [inF(0.3, 0.74)[0] - 0.9, inF(0.3, 0.74)[1]]; h.pos.set(p[0], 0.02, p[1]); h.heading = sc ? -2.2 : 1.57; set('hammer', 'hammer'); void this.shot({ t: [p[0], 1.4, p[1] - 0.3], az: sc ? 0.75 : 0.4, el: sc ? 0.36 : 0.2, dist: 9.6, fov: 38, blur: 0.6 }, 1);
        const tick = every(0.45, 2.4, () => sfx('knock')); void this.wait(0.7).then(() => { this.rate = 3; land(key); B.emit(0, [p[0] + (sc ? -1 : 0.9), 0.3, p[1]], 18, { spread: 0.7, speed: 1, up: 1.4, life: 1.2, size: 0.8, cols: ['#b98a58'] }); }); await this.tween(2.6, tick); set('cheer'); if (sc) void this.tween(2.4, (k) => this.air.scare(k)); await this.wait(1.5); break;
      }
      case 'scare': {
        const p = inF(0.2, 0.82); h.pos.set(p[0], 0.02, p[1]); h.heading = 2.3; this.air.scare(0); await this.shot({ t: [FIELD.x - 1, 1.4, FIELD.z + 1], az: 0.2, el: 0.3, dist: 13, fov: 42, blur: 0.4 }, 1); set('scare', 'stick'); sfx('scare'); this.rate = 1.2; land('birds', 'gold', 'goldWet', 'bend', 'ears', 'height'); await this.tween(3.6, (k) => { this.air.scare(k); h.pos.x = p[0] + k * 5; }); break;
      }
      case 'sweep': {
        const [fx, fz] = FLOOR; set('sweep', 'broom'); void this.shot({ t: [fx, 0.9, fz], az: -0.4, el: 0.26, dist: 10, fov: 38, blur: 0.6 }, 1); sfx('sweep'); const tick = every(0.22, 3.8, () => dust(4, ['#dcc08a', '#c69a66'])); land('floor'); await this.tween(3.8, (k) => { const a = k * 5; h.pos.set(fx + Math.cos(a) * 1.7, 0.02, fz + Math.sin(a) * 1.7); h.heading = -a; tick(k); }); break;
      }
    }
    if (last && !['harvest'].includes(action)) this.goal = after; h.tool = 'none';
  }

  private async attack(k: 'pests' | 'flood', after: SceneParams) {
    const h = this.me.h, [x, z] = [FIELD.x - 4, FIELD.z + FIELD.d / 2 + 1]; h.pos.set(x, 0, z); h.heading = 2.6; h.pose = 'sad'; h.tool = 'none';
    await this.shot({ t: [FIELD.x - 0.8, 0.9, FIELD.z + 1], az: 0.25, el: 0.24, dist: 17, fov: 40, blur: 0.25 }, 1.3); this.on.sfx?.(k); this.rate = 1.1;
    if (k === 'flood') { this.skyOver = { key: 'storm', k: 1 }; this.rain = 1; await this.wait(1.2); this.flash(); await this.wait(0.8); this.goal = after; this.shake = 0.25; await this.wait(1.4); this.flash(); void this.shot({ t: [0, 0, 0], az: 0.45, el: 0.36, dist: 36, fov: 38 }, 3); await this.wait(3.2); }
    else { this.goal = after; await this.wait(3); }
  }
  private flash() { this.on.sfx?.('thunder'); void this.tween(0.5, (k) => (this.post.flash = Math.max(0, (1 - k) * 0.55 * (Math.sin(k * 30) * 0.5 + 0.6)))).then(() => (this.post.flash = 0)); }

  private async festivalScene(after: SceneParams) {
    this.skyOver = { key: 'night', k: 0.86 }; this.festivalTo = 1; const crew = [this.me, ...this.villagers(6)]; const say = this.on.sfx;
    crew.forEach((a, i) => { const t = -0.5 + (i / (crew.length - 1)) * 4.1; a.h.root.visible = true; a.h.tool = 'none'; a.h.pos.set(KOLAM[0] + Math.cos(t) * 4.5, 0.02, KOLAM[1] + 0.2 + Math.sin(t) * 4.1); a.h.heading = Math.atan2(KOLAM[0] - a.h.pos.x, KOLAM[1] - a.h.pos.z); a.h.pose = 'cheer'; a.h.t = i; });
    void after; say?.('festival'); await this.shot({ t: [KOLAM[0], 1.3, KOLAM[1]], az: 0.3, el: 0.25, dist: 14.5, fov: 40, blur: 0.4 }, 0.01); this.orbit = 0.05;
    const boom = (n: number) => { const p = new THREE.Vector3(KOLAM[0] + (Math.random() - 0.5) * 26, 13 + Math.random() * 7, KOLAM[1] - 13 - Math.random() * 8), c = [['#ffc21a', '#fff0b8'], ['#ff5a7a', '#ffd0da'], ['#6cf0c0', '#d8fff0'], ['#7ab8ff', '#e0f0ff'], ['#ff8a1f', '#ffe0b0']][n % 5]; this.burst.emit(1, p, 110, { spread: 0.1, speed: 8, ring: 1, life: 2, size: 0.42, cols: c, g: 1.6 }); say?.('firework'); };
    let n = 0; await this.tween(7.5, (k) => { while (n < k * 15) { if (n % 2 === 0) boom(n); n++; } if (Math.random() < 0.7) this.burst.emit(2, [KOLAM[0] + (Math.random() - 0.5) * 9, 6, KOLAM[1] + (Math.random() - 0.5) * 8], 3, { spread: 1, speed: 0.5, up: 0.1, life: 4.5, size: 0.2, cols: ['#ffc21a', '#ff8a1f', '#ff5a7a', '#fff4e0'], g: 0.55 }); if (Math.random() < 0.6) for (const s of [-1, 0, 1]) this.burst.emit(0, [KOLAM[0] + s * 1.25, 1.1, KOLAM[1] + 0.2], 1, { spread: 0.2, speed: 0.2, up: 1.4, life: 1.8, size: 0.8, cols: ['#fff'], alpha: 0.5 }); });
  }

  /** Night passes: stars, the old kolam blows away, then dawn. */
  async nextMorning(s: WorldState) {
    this.mode = 'scene'; this.fast = false; this.rain = 0; this.follow = null; const night: KeyName = 'night'; void this.shot({ t: [KOLAM[0] + 2, 1, KOLAM[1]], az: 0.22, el: 0.3, dist: 20, fov: 38, blur: 0.2 }, 2.2);
    const from = this.skyOver?.key ?? 'dusk'; await this.tween(0.9, (k) => (this.skyOver = { key: k < 0.5 ? from : night, k: 1 })); this.skyOver = { key: night, k: 1 }; this.on.sfx?.('night'); this.festivalTo = 0; this.crowd.forEach((c) => (c.h.root.visible = false)); this.parkTeam(); await this.wait(1.6);
    await this.tween(1.3, (k) => { this.kolam.fade.value = 1 - k; if (Math.random() < 0.5) this.burst.emit(0, [KOLAM[0] + (Math.random() - 0.5) * 4, 0.1, KOLAM[1] + (Math.random() - 0.5) * 4], 2, { spread: 0.4, speed: 0.6, up: 0.8, life: 1.2, size: 0.5, cols: ['#fff8ea'], alpha: 0.6 }); });
    this.kolam.progress.value = this.kolamTo = 0; this.kolam.fade.value = 1; this.kolam.colour.value = 0; this.skyOver = null; this.on.sfx?.('morning'); this.fast = false;
    const h = this.me.h; h.pose = 'idle'; h.tool = 'none'; h.pos.set(KOLAM[0] + 3.5, 0.02, KOLAM[1] + 2.4); this.st = { ...this.st, seed: -1 }; this.setMode('home'); this.sync(s);
  }

  /** Something was ticked and its lamp catches. After a task the farmer does the next share of today's job, after a habit the next stretch of kolam. */
  taskDone(index: number, on: boolean, all: boolean, kind: 'task' | 'habit' = 'habit') {
    if (!on) { this.stopWork(); return; } const p = this.lamps.pos[index]; if (p) this.burst.emit(1, [p.x, 0.45, p.z], 16, { spread: 0.1, speed: 0.9, up: 1.8, life: 1.1, size: 0.12, cols: ['#ffd27a', '#ff9a3c'] });
    this.sparkle = 1.4; if (this.mode === 'home') { const h = this.me.h; if (this.st.reduce) return; this.me.path = []; if (kind === 'task' && this.st.job) { if (this.working?.job.day !== this.st.job.day) this.stopWork(); this.working = { job: this.st.job, left: 3, puff: 0 }; this.rate = 1.7; if (this.st.job.action === 'scare') void this.tween(2.6, (k) => this.air.scare(k)); if (all) setTimeout(() => !this.dead && this.mode !== 'scene' && this.kolamDone(), 650); return; } this.stopWork(); const t = this.kolam.tipAt(this.kolamTo); h.pos.set(t.x + 0.9, 0.04, t.z + 0.5); h.heading = Math.atan2(t.x - h.pos.x, t.z - h.pos.z); h.pose = all ? 'cheer' : 'draw'; this.aiWait = all ? 4 : 2.4; }
    if (all) setTimeout(() => !this.dead && this.mode !== 'scene' && this.kolamDone(), 650);
  }
  fixed() { this.on.sfx?.('leaves'); for (let i = 0; i < 24; i++) this.burst.emit(0, [FIELD.x + (Math.random() - 0.5) * 13, 1.6, (Math.random() - 0.5) * 8], 6, { spread: 1, speed: 0.8, up: 0.4, life: 1.6, size: 1.2, cols: ['#e8f6d8', '#fff'], g: 0.2 }); }
  /** Looks at something from the shop, then goes back. A plant is found by its plot. */
  bought(id: ShopId, plot?: PlotId) {
    const at: Partial<Record<ShopId, Shot>> = { hens: { t: [-6.6, 0.8, -4], az: 0.3, el: 0.24, dist: 10 }, dog: { t: [-7, 0.8, 3], az: 0.3, el: 0.2, dist: 9 }, peacock: { t: [-4.2, 1.2, 5.7], az: 0.45, el: 0.12, dist: 8.6 }, cattle: { t: [6, 1.2, -10], az: 0.35, el: 0.2, dist: 11 }, lanterns: { t: [-15, 2.6, 0.5], az: 0.75, el: 0.2, dist: 17 }, swing: { t: [BANYAN[0] + 3, 2.4, BANYAN[1] + 1], az: 0.8, el: 0.1, dist: 12 }, flowers: { t: [-6, 0.4, 5], az: 0.3, el: 0.36, dist: 17 }, land: { t: [LAND.x - 5, 0, LAND.z], az: 0.55, el: 0.28, dist: 42 } };
    const s: Shot | undefined = plot ? { t: [PLOTS_AT[plot][0], 0.9, PLOTS_AT[plot][1]], az: 0.35, el: 0.26, dist: 9 } : at[id]; if (!s) return; this.fanAmt = id === 'peacock' ? 1.8 : this.fanAmt; const p = s.t as [number, number, number]; this.burst.emit(2, [p[0], p[1] + 2, p[2]], 50, { spread: 1.6, speed: 1.4, up: 1.8, life: 2.4, size: 0.18, cols: ['#ffc21a', '#ff8a1f', '#ff5a7a', '#fff4e0'], g: 1.6 }); void this.shot({ ...s, fov: 38, blur: 0.6 }, 1.5).then(() => this.wait(2.6)).then(() => { if (this.mode === 'home') void this.shot(HOME, 1.8); });
  }
  private showLand() { void this.shot({ t: [LAND.x - 5, 0, LAND.z], az: 0.55, el: 0.28, dist: 42, fov: 38 }, 1.6); this.on.sfx?.('rise'); this.shake = 0.3; void this.tween(4.2, (k) => (this.landRise = k)).then(() => this.wait(1)).then(() => { this.landRise = 1; if (this.mode === 'home') void this.shot(HOME, 2); }); }
  ringBell() { this.bellV = 5; this.on.sfx?.('bell'); this.burst.emit(1, this.bell.position.clone().setY(this.bell.position.y - 0.7), 18, { speed: 1, up: 0.6, life: 1, size: 0.12, cols: ['#ffd27a'] }); }
  setLookNow(l: Look) { this.me.h.setLook(l); this.st = { ...this.st, look: l }; }
  setPose(p: Pose) { this.me.h.pose = p; }

  async capture(): Promise<Blob | null> { this.render(); return new Promise((r) => this.canvas.toBlob(r, 'image/png')); }

  // ---------- walking ----------
  private freeNear(x: number, z: number) { for (let r = 0; r < 8; r += 0.4) for (let a = 0; a < 6.28; a += 0.5) { const X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (walkable(X, Z, !!this.st?.owned.includes('land'))) return { x: X, z: Z }; } return { x: KOLAM[0] + 3.5, z: KOLAM[1] + 3 }; }
  private route(x0: number, z0: number, x1: number, z1: number): THREE.Vector3[] {
    const land = !!this.st?.owned.includes('land'), S = 0.7, ox = -RX, oz = -RZ, W = Math.ceil((land ? RX + 48 : RX * 2) / S), H = Math.ceil((RZ * 2) / S); const id = (i: number, j: number) => j * W + i, ok = (i: number, j: number) => i >= 0 && j >= 0 && i < W && j < H && walkable(ox + i * S, oz + j * S, land);
    const g = this.freeNear(x1, z1), s: [number, number] = [Math.round((x0 - ox) / S), Math.round((z0 - oz) / S)], e: [number, number] = [Math.round((g.x - ox) / S), Math.round((g.z - oz) / S)]; const cost = new Map<number, number>([[id(...s), 0]]), from = new Map<number, number>(), open: [number, number, number][] = [[0, ...s]]; const closed = new Set<number>(); let found = false;
    for (let n = 0; open.length && n < 6000; n++) { let b = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[b][0]) b = i; const [, i, j] = open.splice(b, 1)[0]; const k = id(i, j); if (closed.has(k)) continue; closed.add(k); if (i === e[0] && j === e[1]) { found = true; break; }
      for (let di = -1; di < 2; di++) for (let dj = -1; dj < 2; dj++) { if (!di && !dj) continue; const a = i + di, c = j + dj; if (!ok(a, c) || (di && dj && (!ok(i, c) || !ok(a, j)))) continue; const w = cost.get(k)! + Math.hypot(di, dj) * (inField(ox + a * S, oz + c * S, 0.3) ? 2.4 : 1); if (w < (cost.get(id(a, c)) ?? 1e9)) { cost.set(id(a, c), w); from.set(id(a, c), k); open.push([w + Math.hypot(a - e[0], c - e[1]), a, c]); } } }
    if (!found) return []; const out: THREE.Vector3[] = []; let k = id(...e); while (from.has(k)) { out.push(new THREE.Vector3(ox + (k % W) * S, 0, oz + Math.floor(k / W) * S)); k = from.get(k)!; } out.reverse(); out.push(new THREE.Vector3(g.x, 0, g.z)); return out.filter((_, i) => i % 2 === 0 || i === out.length - 1);
  }
  spots(): Spot[] {
    const o = this.st?.owned ?? []; const s: Spot[] = this.lamps.pos.map((p, i) => ({ id: 'lamp', index: i, label: '', x: p.x, z: p.z, r: 1.1 }));
    s.push({ id: 'paatti', label: 'Talk to Paatti', x: HOUSE[0] - 2.2, z: HOUSE[1] + 5.2, r: 1.7 }, { id: 'house', label: 'Open the shop', x: HOUSE[0], z: HOUSE[1] + 5, r: 1.5 }, { id: 'focus:thinnai', label: 'Sit on the thinnai and focus', x: HOUSE[0] + 2.5, z: HOUSE[1] + 5, r: 1.4 }, { id: 'focus:banyan', label: 'Sit under the banyan and focus', x: BANYAN[0] + 2, z: BANYAN[1] + 1.6, r: 2.2 }, { id: 'focus:pond', label: 'Sit by the pond and focus', x: POND.x - 2.4, z: POND.z - 3, r: 1.7 }, { id: 'focus:well', label: 'Sit by the well and focus', x: WELL[0] - 2, z: WELL[1] + 1.6, r: 1.9 }, { id: 'bell', label: 'Ring the bell', x: BELL[0], z: BELL[1], r: 1.9 }, { id: 'bulls', label: 'Pet the bullocks', x: SHED[0], z: SHED[1] + 2.9, r: 2.4 }, { id: 'horses', label: 'Look at the guardian horses', x: HORSES[0], z: HORSES[1] - 1, r: 2.4 });
    if (o.includes('peacock')) s.push({ id: 'peacock', label: 'Greet the peacock', x: this.peacock.root.position.x, z: this.peacock.root.position.z, r: 1.7 }); if (o.includes('dog')) s.push({ id: 'dog', label: 'Pet the dog', x: this.dog.root.position.x, z: this.dog.root.position.z, r: 1.1 }); if (o.includes('cattle')) s.push({ id: 'cow', label: 'Pet the cow', x: 5.8, z: -9.4, r: 2 }); if (o.includes('land')) s.push({ id: 'focus:mango', label: 'Sit in the mango grove and focus', x: LAND.x + 0.8, z: LAND.z + 0.4, r: 2.2 });
    if (o.includes('swing')) s.push({ id: 'focus:swing', label: 'Take the swing and focus', x: BANYAN[0] + 3.4, z: BANYAN[1] + 2.2, r: 1.5 }); return s;
  }
  /** Small answers from the world when the farmer touches something. */
  act(id: string) {
    const h = this.me.h; const hold = (p: Pose, s: number) => { h.pose = p; this.aiWait = s; this.actT = s; };
    if (id === 'bell') { this.ringBell(); hold('wave', 1); } if (id === 'peacock') { this.fanAmt = 2; this.on.sfx?.('peacock'); hold('cheer', 1.4); } if (id === 'dog') { this.on.sfx?.('dog'); hold('pet', 1.8); this.hearts(this.dog.root.position); } if (id === 'bulls' || id === 'cow') { this.on.sfx?.('moo'); hold('pet', 1.8); this.hearts(id === 'cow' ? this.cow.root.position : this.team.position); } if (id === 'horses') hold('wave', 1.6); if (id === 'well') { this.on.sfx?.('drop'); }
  }
  private actT = 0;
  private hearts(p: THREE.Vector3) { this.burst.emit(1, [p.x, p.y + 1.8, p.z], 12, { spread: 0.7, speed: 0.4, up: 1.3, life: 1.6, size: 0.2, cols: ['#ff7a9a', '#ffc21a'] }); }

  // ---------- input ----------
  private unbind?: () => void;
  private bindInput() {
    const c = this.canvas, wn = window; const pt = (e: PointerEvent) => { const r = c.getBoundingClientRect(); this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); };
    const typing = () => { const a = document.activeElement; return !!a && /INPUT|TEXTAREA|SELECT/.test(a.tagName); };
    const down = (e: PointerEvent) => { pt(e); this.drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId }; c.setPointerCapture(e.pointerId); c.style.cursor = 'grabbing'; };
    const move = (e: PointerEvent) => { pt(e); const d = this.drag; if (!d || d.id !== e.pointerId) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy); if (this.mode === 'scene' || this.mode === 'intro') return; this.want.az -= dx * 0.0052; const lim = this.mode === 'walk' ? [0.02, 1.2] : this.mode === 'focus' ? [0.02, 0.8] : [0.1, 1.25]; this.want.el = clamp(this.want.el + dy * 0.0042, lim[0], lim[1]); if (this.tweenCam) { this.tweenCam.done(); this.tweenCam = null; } };
    const upp = () => { const d = this.drag; this.drag = null; c.style.cursor = this.hoverId ? 'pointer' : 'grab'; if (d && d.moved < 7) this.click(); };
    const wheel = (e: WheelEvent) => { e.preventDefault(); if (this.mode !== 'scene' && this.mode !== 'intro') this.zoomK = clamp(this.zoomK * Math.exp(e.deltaY * 0.0011), this.mode === 'walk' ? 0.45 : 0.34, 1.7); };
    const kd = (e: KeyboardEvent) => { if (!typing()) this.keys.add(e.code); }, ku = (e: KeyboardEvent) => this.keys.delete(e.code), leave = () => { this.mouse.set(9, 9); }, blur = () => this.keys.clear();
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', upp); c.addEventListener('pointercancel', () => (this.drag = null)); c.addEventListener('pointerleave', leave); c.addEventListener('wheel', wheel, { passive: false }); wn.addEventListener('keydown', kd); wn.addEventListener('keyup', ku); wn.addEventListener('blur', blur);
    this.unbind = () => { wn.removeEventListener('keydown', kd); wn.removeEventListener('keyup', ku); wn.removeEventListener('blur', blur); };
  }
  private hit() { if (Math.abs(this.mouse.x) > 1 || Math.abs(this.mouse.y) > 1) return null; this.ray.setFromCamera(this.mouse, this.camera); const a = this.ray.intersectObjects(this.lampPicks.filter((m) => m.visible), false)[0]; return a ?? this.ray.intersectObjects(this.picks, false)[0] ?? null; }
  private click() {
    if (this.mode === 'walk') { this.ray.setFromCamera(this.mouse, this.camera); const p = new THREE.Vector3(); const hit = this.hit(); const pl = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05), p); const q = hit && hit.object.userData.id !== 'field' ? hit.object.position : pl; if (q) { const r = this.route(this.me.h.pos.x, this.me.h.pos.z, q.x, q.z); this.me.path = r; const e = r.at(-1); if (e) { this.ring.position.set(e.x, by(e.x, e.z) + 0.07, e.z); (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.95; } } return; }
    if (this.mode !== 'home') return; const h = this.hit(); if (h) { const { id, index } = h.object.userData; this.act(id); this.on.pick?.(id, index); }
  }
  interact() { const s = this.near(); if (!s) return; this.act(s.id); this.on.pick?.(s.id, s.index); }
  private near(): Spot | null { const p = this.me.h.pos; let b: Spot | null = null, bd = 1; for (const s of this.spots()) { const d = Math.hypot(p.x - s.x, p.z - s.z) / s.r; if (d < bd) { bd = d; b = s; } } return b; }

  // ---------- frame ----------
  private move(a: Actor, dt: number) {
    const h = a.h; if (!a.path.length) return false; const t = a.path[0], dx = t.x - h.pos.x, dz = t.z - h.pos.z, d = Math.hypot(dx, dz), step = a.speed * dt; h.heading = Math.atan2(dx, dz); h.pose = 'walk'; h.speed = 1;
    if (d <= step) { h.pos.x = t.x; h.pos.z = t.z; a.path.shift(); if (!a.path.length) { h.pose = 'idle'; h.speed = 0; const f = a.then; a.then = undefined; f?.(); } } else { h.pos.x += (dx / d) * step; h.pos.z += (dz / d) * step; } h.pos.y = lerp(h.pos.y, by(h.pos.x, h.pos.z), Math.min(1, dt * 14)); return true;
  }
  private walkInput(dt: number) {
    const h = this.me.h, k = this.keys; let x = this.stick.x + (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), z = this.stick.y + (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0); const L = Math.hypot(x, z); this.actT -= dt;
    if (L > 0.12) { this.actT = 0; this.me.path = []; x /= Math.max(1, L); z /= Math.max(1, L); const a = this.now.az, vx = x * Math.cos(a) + z * Math.sin(a), vz = -x * Math.sin(a) + z * Math.cos(a), run = k.has('ShiftLeft') || k.has('ShiftRight') ? 1.75 : 1, sp = 4.3 * run * dt, land = this.st.owned.includes('land'); const nx = h.pos.x + vx * sp, nz = h.pos.z + vz * sp; if (walkable(nx, nz, land)) { h.pos.x = nx; h.pos.z = nz; } else if (walkable(nx, h.pos.z, land)) h.pos.x = nx; else if (walkable(h.pos.x, nz, land)) h.pos.z = nz; h.heading = Math.atan2(vx, vz); h.pose = 'walk'; h.speed = run; h.pos.y = lerp(h.pos.y, by(h.pos.x, h.pos.z), Math.min(1, dt * 14)); if (!this.drag) this.want.az -= x * dt * 0.55; }
    else if (!this.move(this.me, dt)) { if (this.actT <= 0) h.pose = 'idle'; h.speed = 0; }
    this.want.t.set(h.pos.x, h.pos.y + 1.55, h.pos.z); const s = this.near(), id = s ? s.id + (s.index ?? '') : ''; if (id !== this.spotId) { this.spotId = id; this.on.spot?.(s); }
    if (h.pose === 'walk') { this.ambient += dt * h.speed; if (this.ambient > 0.34) { this.ambient = 0; this.on.sfx?.(inField(h.pos.x, h.pos.z) ? (this.cur.water > 0.1 ? 'splash' : 'rustle') : 'step'); if (inField(h.pos.x, h.pos.z) && this.cur.water > 0.1) this.burst.emit(3, [h.pos.x, 0.2, h.pos.z], 5, { spread: 0.25, speed: 0.9, up: 1.6, life: 0.5, size: 0.09, cols: ['#c8f0f4'], g: 7 }); } }
  }
  private idleLife(dt: number) {
    const a = this.me; if (this.work(dt)) return; if (this.move(a, dt)) return; this.aiWait -= dt; if (this.aiWait > 0) return; const stops: [number, number, Pose, Tool, number][] = [[KOLAM[0] + 3.4, KOLAM[1] + 2.4, 'idle', 'none', 1.2], [FIELD.x - 5, FIELD.z + 6.4, 'inspect', 'none', 3], [FLOOR[0] - 1, FLOOR[1] + 0.4, 'sweep', 'broom', 0], [SHED[0] + 0.3, SHED[1] + 3, 'pet', 'none', 3], [POND.x - 2, POND.z - 3.6, 'idle', 'none', 0], [TULASI[0] - 0.9, TULASI[1] + 0.9, 'water', 'pot', 2.2]]; const s = stops[Math.floor(Math.random() * stops.length)]; a.h.tool = 'none'; a.path = this.route(a.h.pos.x, a.h.pos.z, s[0], s[1]); a.speed = 2.4; a.then = () => { a.h.pose = s[2]; a.h.tool = s[3]; a.h.heading = s[4]; this.aiWait = 5 + Math.random() * 6; }; if (!a.path.length) this.aiWait = 3; else this.aiWait = 0.01;
  }
  private animals(dt: number) {
    this.bulls.forEach((b, i) => animCattle(b, dt, this.teamWalk, this.teamWalk ? 0 : 0.35 + 0.35 * Math.sin(this.time * 0.4 + i * 2))); if (this.owned.cattle.visible) { animCattle(this.cow, dt, 0, 0.6 + 0.4 * Math.sin(this.time * 0.35)); animCattle(this.calf, dt, 0, 0.2); }
    if (this.owned.hens.visible) for (const h of this.hens) { const p = h.b.root.position, d = Math.hypot(h.to.x - p.x, h.to.z - p.z); h.wait -= dt; let w = 0; if (d > 0.1 && h.wait < 0) { w = 1; const s = Math.min(d, dt * 1.3); p.x += ((h.to.x - p.x) / d) * s; p.z += ((h.to.z - p.z) / d) * s; h.b.root.rotation.y = Math.atan2(h.to.x - p.x, h.to.z - p.z); } else if (h.wait < -0.1) { h.wait = 1.5 + Math.random() * 4; for (let i = 0; i < 8; i++) { const x = -7.2 + Math.random() * 4.2 - 0.6, z = -5 + Math.random() * 9; if (walkable(x, z, false) && Math.hypot(x - KOLAM[0], z - KOLAM[1]) > 3.4) { h.to.set(x, 0, z); break; } } } p.y = by(p.x, p.z); animHen(h.b, dt, w); }
    if (this.owned.dog.visible) { const p = this.dog.root.position, m = this.me.h.pos; const d = Math.hypot(m.x - p.x, m.z - p.z); let w = 0; if (d > 2) { w = Math.min(1.5, d / 3); const s = Math.min(d - 1.6, dt * 3.7 * w), nx = p.x + ((m.x - p.x) / d) * s, nz = p.z + ((m.z - p.z) / d) * s; if (d > 14) { p.x = m.x - 2; p.z = m.z + 0.5; } else if (walkable(nx, nz, true)) { p.x = nx; p.z = nz; } else { const a = Math.atan2(m.x - p.x, m.z - p.z) + 1.1; const qx = p.x + Math.sin(a) * s, qz = p.z + Math.cos(a) * s; if (walkable(qx, qz, true)) { p.x = qx; p.z = qz; } } } this.dog.root.rotation.y += Math.atan2(Math.sin(Math.atan2(m.x - p.x, m.z - p.z) - this.dog.root.rotation.y), Math.cos(Math.atan2(m.x - p.x, m.z - p.z) - this.dog.root.rotation.y)) * Math.min(1, dt * 7); p.y = by(p.x, p.z); animDog(this.dog, dt, w); }
    if (this.owned.peacock.visible) { this.fanAmt = Math.max(0, this.fanAmt - dt * 0.16); const f = this.peacock.fan, k = clamp(this.fanAmt * 2.4, 0, 1); f.scale.set(Math.max(0.001, lerp(f.scale.x, k, dt * 5)), Math.max(0.001, lerp(f.scale.y, k, dt * 5)), 1); f.visible = f.scale.x > 0.03; f.rotation.z = Math.sin(this.time * 9) * 0.014 * k; this.peacock.b.train.scale.setScalar(Math.max(0.01, 1 - f.scale.x)); this.peacock.b.head.rotation.y = Math.sin(this.time * 0.8) * 0.5; this.peacock.b.head.rotation.x = Math.sin(this.time * 2.1) * 0.07; }
  }

  private skyTarget() {
    const o = this.skyTmp, d = new Date(), now = skyAt(d.getHours() + d.getMinutes() / 60); let f = now.day, night = now.night;
    // The title is always one evening. Scenes light themselves from an evening sky, and the character screen keeps enough light to tell colours apart.
    if (this.mode === 'intro' || this.mode === 'scene') { f = 0.94; night = 0; } if (this.mode === 'look') night = Math.min(night, 0.4); if (f < 0.5) o.set(KEYS.dawn, KEYS.noon, f * 2); else o.set(KEYS.noon, KEYS.dusk, Math.pow(f * 2 - 1, 1.3)); const mix = (k: KeyName, t: number) => { if (t > 0.001) o.lerp(new SkyState().set(KEYS[k], KEYS[k], 0), t); };
    mix('night', Math.max(night, this.focusNight && this.mode === 'focus' ? 1 : 0)); mix('storm', Math.max(this.cur.flood * 0.8, this.mode === 'focus' && this.focusRain ? 0.62 : 0)); if (this.skyOver) mix(this.skyOver.key, this.skyOver.k); return o;
  }

  private tick(ms: number) {
    const raw = Math.max(0, (ms - this.last) / 1000); this.last = ms; const dt = Math.min(0.05, raw); if (!this.st) return; this.on.frame?.(raw * 1000); this.time += dt; G.uTime.value = this.time; G.uWind.value = this.st.reduce ? 0 : lerp(G.uWind.value, 1 + this.air.rainAmt.value * 1.3, dt);
    const run = Math.min(0.1, raw); for (const t of [...this.tweens]) { t.t += run; const k = Math.min(1, t.t / t.d); t.f(k); if (k >= 1) { const i = this.tweens.indexOf(t); if (i >= 0) { this.tweens.splice(i, 1); t.r(); } } }
    const k = this.st.reduce ? 1 : 1 - Math.exp(-dt * this.rate); for (const n of KEYNUMS) if (!this.hold.has(n)) { this.cur[n] += (this.goal[n] - this.cur[n]) * k; if (Math.abs(this.goal[n] - this.cur[n]) < 0.0005) this.cur[n] = this.goal[n]; }
    this.farm.flow = lerp(this.farm.flow, this.cur.water > 0.12 ? 1.1 : 0, dt * 0.7); this.festival = lerp(this.festival, this.festivalTo, 1 - Math.exp(-dt * 3)); this.farm.apply(this.cur, this.time, this.festival);
    const kp = this.kolam.progress; kp.value = this.st.reduce ? this.kolamTo : kp.value + clamp(this.kolamTo - kp.value, -dt * 1.4, dt * 0.24); if (this.sparkle > 0 && kp.value < this.kolamTo - 0.004) { const p = this.kolam.tipAt(kp.value); this.burst.emit(1, [p.x, 0.12, p.z], 1, { spread: 0.05, speed: 0.4, up: 0.9, life: 0.7, size: 0.1, cols: ['#fff2c8', '#ffd27a'] }); } this.sparkle -= dt; if (this.st.frac >= 1 && this.st.coloured && this.mode !== 'scene') this.kolam.colour.value = lerp(this.kolam.colour.value, 1, dt * 1.5); else if (this.st.frac < 1 && this.mode !== 'scene') this.kolam.colour.value = 0;
    this.lamps.update(dt, this.time); if (this.owned.land.visible) this.owned.land.position.y = -26 * Math.pow(1 - this.landRise, 2.2); this.bloomNow = lerp(this.bloomNow, this.bloomTarget(), Math.min(1, dt * 1.2)); this.flowers.mesh.count = Math.round(this.bloomNow);
    // people
    const h = this.me.h; if (this.mode === 'walk') this.walkInput(dt); else if (this.mode === 'home' && !this.st.reduce) this.idleLife(dt); else if (this.mode === 'scene') this.move(this.me, dt); uFoot.value.copy(h.pos);
    const sw = Math.sin(this.time * 1.5) * (this.place?.id === 'swing' ? 0.36 : 0.05); this.swing.rotation.x = sw; if (this.place?.id === 'swing') { const L = 4.32, y = 5.55 - Math.cos(sw) * L, d = -Math.sin(sw) * L; h.pos.set(BANYAN[0] + 3.3 + Math.sin(0.9) * d, y - 0.62, BANYAN[1] + 1.2 + Math.cos(0.9) * d); h.root.rotation.x = 0; }
    this.lantern.position.set(h.pos.x + Math.sin(h.heading + 0.5) * 1.1, h.pos.y + 1.7, h.pos.z + Math.cos(h.heading + 0.5) * 1.1); this.lantern.intensity = G.uNight.value * 7; h.update(dt); this.paatti.look = this.mode === 'walk' && h.pos.distanceTo(this.paatti.pos) < 9 ? h.pos.clone().setY(h.pos.y + 1.6) : null; this.paatti.update(dt); for (const c of this.crowd) if (c.h.root.visible) c.h.update(dt); this.animals(dt);
    const acc = -Math.sin(this.bellA) * 26 - this.bellV * 0.9; this.bellV += acc * dt; this.bellA += this.bellV * dt; this.bell.rotation.x = this.bellA; const rm = this.ring.material as THREE.MeshBasicMaterial; rm.opacity = Math.max(0, rm.opacity - dt * 0.9); this.ring.scale.setScalar(1 + (1 - rm.opacity) * 0.3);
    this.air.update(dt, Math.max(this.rain, this.cur.flood * 0.55, this.mode === 'focus' && this.focusRain ? 0.55 : 0)); G.uStorm.value = Math.max(this.cur.flood * 0.8, this.air.rainAmt.value * 0.7);
    this.sky.state.lerp(this.skyTarget(), this.st.reduce ? 1 : 1 - Math.exp(-dt * (this.mode === 'scene' ? 2.4 : 1.5))); this.sky.update(this.scene, this.owned.land.visible ? 6 : 0);
    this.cameraStep(dt, run); if (!this.drag && this.mode === 'home') this.hover(); this.render();
  }
  private hoverN = 0;
  private hover() {
    if (++this.hoverN % 3) return; const h = this.hit(); const id = h ? h.object.userData.id + (h.object.userData.index ?? '') : ''; if (id !== this.hoverId) { this.hoverId = id; this.canvas.style.cursor = id ? 'pointer' : 'grab'; if (!h) this.on.hover?.(null); }
    if (h) { const p = h.object.position.clone(); p.y += h.object.userData.id === 'lamp' ? 0.7 : (h.object as THREE.Mesh<THREE.BoxGeometry>).geometry.parameters.height / 2 + 0.2; p.project(this.camera); const r = this.canvas.getBoundingClientRect(); this.on.hover?.({ id: h.object.userData.id, label: h.object.userData.label ?? '', index: h.object.userData.index, x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height }); }
  }
  private cameraStep(dt: number, run: number) {
    const n = this.now, w = this.want; if (this.orbit) w.az += this.orbit * dt;
    if (this.tweenCam) { const c = this.tweenCam; c.t += run; const k = ease(Math.min(1, c.t / c.d)); n.t.lerpVectors(c.from.t, c.to.t, k); n.az = lerp(c.from.az, c.to.az, k); n.el = lerp(c.from.el, c.to.el, k); n.dist = lerp(c.from.dist, c.to.dist, k); n.fov = lerp(c.from.fov, c.to.fov, k); n.blur = lerp(c.from.blur, c.to.blur, k); if (c.t >= c.d) { this.tweenCam = null; c.done(); } }
    else { if (this.follow) w.t.copy(this.follow()); const k = this.st.reduce ? 1 : 1 - Math.exp(-dt * this.camLag), kr = this.st.reduce ? 1 : 1 - Math.exp(-dt * (this.drag ? 16 : this.camLag * 1.3)); n.t.lerp(w.t, k); n.az += (w.az - n.az) * kr; n.el += (w.el - n.el) * kr; n.dist += (w.dist * this.zoomK - n.dist) * k; n.fov += (w.fov - n.fov) * k; n.blur += (w.blur - n.blur) * k; }
    const c = this.camera, ce = Math.cos(n.el), narrow = c.aspect < 0.9 ? lerp(1, 1.5, clamp((0.9 - c.aspect) / 0.45, 0, 1)) : 1, D = n.dist * (this.mode === 'walk' || this.mode === 'focus' ? 1 : narrow); c.position.set(n.t.x + Math.sin(n.az) * ce * D, n.t.y + Math.sin(n.el) * D, n.t.z + Math.cos(n.az) * ce * D);
    if (this.mode === 'walk') c.position.y = Math.max(c.position.y, by(c.position.x, c.position.z) + 0.5);
    if (this.shake > 0.002) { this.shake *= Math.exp(-dt * 1.8); c.position.x += (Math.random() - 0.5) * this.shake; c.position.y += (Math.random() - 0.5) * this.shake; }
    c.lookAt(n.t); c.fov = n.fov; const ik = 1 - Math.exp(-dt * 4); this.inset.x += (this.insetTo.x - this.inset.x) * ik; this.inset.y += (this.insetTo.y - this.inset.y) * ik; const { clientWidth: W, clientHeight: H } = this.canvas; c.aspect = W / Math.max(1, H); c.setViewOffset(W, H, -this.inset.x, -this.inset.y, W, H); c.updateMatrixWorld();
    const p = this.post; p.focus = D; p.blur = this.st.quality === 'light' ? 0 : n.blur; p.exposure = this.sky.state.exp; p.sat = this.sky.state.sat; const s = this.sky.dir.clone().multiplyScalar(300).add(c.position).project(c); p.sunUv.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5); const vis = s.z < 1 && Math.abs(s.x) < 1.6 && Math.abs(s.y) < 1.6; p.ray = vis ? 0.4 * (1 - G.uNight.value * 0.8) * (1 - G.uStorm.value) : 0;
  }
  private render() { this.renderer.info.reset(); this.post.render(this.scene, this.camera, this.time, this.sky.state.sun); }
  resize() { const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, q = this.st?.quality ?? 'full'; const pr = Math.min(devicePixelRatio, q === 'full' ? 2 : q === 'balanced' ? 1.25 : 0.8); this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.post.quality = q; this.post.resize(Math.round(w * pr), Math.round(h * pr)); }
}
