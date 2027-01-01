import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK } from '../engine/look';
import { EMPTY, fieldAfter } from '../engine/params';
import { jobFor } from '../engine/plan';
import { newSeason } from '../engine/engine';
import { SHED } from './map';
import type { World as WorldT, WorldState } from './World';

/** The whole farm with nothing drawn: a renderer that only keeps the frame function, so a test can step the clock by hand. */
const loop: { f: ((t: number) => void) | null } = vi.hoisted(() => ({ f: null }));
vi.mock('three', async (real) => ({
  ...(await real<object>()),
  WebGLRenderer: class { shadowMap = {}; info = { reset() {} }; capabilities = { getMaxAnisotropy: () => 1 }; setAnimationLoop(f: typeof loop.f) { loop.f = f; } setRenderTarget() {} setPixelRatio() {} setSize() {} compileAsync() { return Promise.resolve(); } dispose() {} },
}));
vi.mock('./post', () => ({ Post: class { scene = null; quality = 'light'; sunUv = { set() {} }; render() {} resize() {} } }));

/** A 2D context that accepts every call and draws nothing. */
const paper = () => {
  const known: Record<string, unknown> = {
    getImageData(_x: number, _y: number, w: number, h: number) { return { data: new Uint8ClampedArray(w * h * 4) }; },
    measureText() { return { width: 10 }; },
  };
  return new Proxy(known, { get: (o, k: string) => o[k] ?? (() => ({ addColorStop() {} })), set: (o, k: string, v) => { o[k] = v; return true; } });
};
const canvas = () => { const c = paper(); return { width: 300, height: 150, clientWidth: 800, clientHeight: 500, style: {}, parentElement: null, getContext: () => c, addEventListener() {} } as unknown as HTMLCanvasElement; };

const season = newSeason(1, '2026-01-01');
const state = (day: number, share: number, more: Partial<WorldState> = {}): WorldState => ({
  params: day > 1 || share ? fieldAfter(season, day - 1, share) : EMPTY, frac: share, seed: 48, lamps: [share > 0, false, false], look: DEFAULT_LOOK,
  owned: [], plants: [], blooms: 0, coloured: false, reduce: false, quality: 'light', job: jobFor(day), resting: false, ...more,
});

/** Building the farm takes a few seconds, so all the tests use the same one. */
let w: WorldT, now = 0;
beforeAll(async () => {
  vi.stubGlobal('document', { createElement: canvas }); vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('devicePixelRatio', 1); vi.stubGlobal('innerWidth', 800); vi.stubGlobal('innerHeight', 500); vi.stubGlobal('addEventListener', () => {});
  const { World } = await import('./World'); w = new World(canvas());
  const ready = w.warm(state(1, 0)); await new Promise((r) => setTimeout(r, 0)); loop.f!(now += 16); loop.f!(now += 16); await ready; w.setMode('home');
}, 60000);
afterAll(() => vi.unstubAllGlobals());

const team = () => (w as unknown as { team: { position: { x: number; z: number } } }).team.position;
/** Runs for some seconds and returns the fastest that the farmer and the bullocks moved, in metres a second. */
function go(seconds: number, fps: number) {
  let farmer = 0, bulls = 0; const me = w.me.h.pos, t = team();
  for (let i = 0; i < seconds * fps; i++) { const a = [me.x, me.z, t.x, t.z]; loop.f!(now += 1000 / fps); farmer = Math.max(farmer, Math.hypot(me.x - a[0], me.z - a[1]) * fps); bulls = Math.max(bulls, Math.hypot(t.x - a[2], t.z - a[3]) * fps); }
  return { farmer, bulls };
}

describe('moving around the farm', () => {
  it('stays put with reduced motion', () => {
    const reduce = { reduce: true }; w.sync(state(1, 0, reduce)); go(0.1, 20);
    w.taskDone(0, true, false, 'task'); w.sync(state(1, 1 / 3, reduce)); expect(go(5, 20)).toEqual({ farmer: 0, bulls: 0 });
    w.taskDone(0, false, false, 'task'); w.sync(state(1, 0));
  }, 30000);
  // 10 m/s is a very fast run. A jump of a single metre would be at least 20.
  for (const fps of [20, 60]) it(`nobody jumps when tasks and habits are ticked quickly, at ${fps} frames a second`, () => {
    const seen: ReturnType<typeof go>[] = [], most = (k: 'farmer' | 'bulls') => Math.max(...seen.map((x) => x[k]));
    w.taskDone(0, true, false, 'task'); w.sync(state(1, 1 / 3)); seen.push(go(3, fps));
    w.taskDone(3, true, false, 'habit'); w.sync(state(1, 1 / 3)); seen.push(go(2, fps));
    w.taskDone(1, true, false, 'task'); w.sync(state(1, 2 / 3)); seen.push(go(6, fps));
    w.taskDone(1, false, false, 'task'); w.sync(state(1, 1 / 3)); seen.push(go(20, fps));
    for (const k of ['farmer', 'bulls'] as const) { expect(most(k)).toBeLessThan(10); expect(most(k)).toBeGreaterThan(1); }
    expect(team().x).toBeCloseTo(SHED[0], 1); expect(team().z).toBeCloseTo(SHED[1] + 0.7, 1);
    w.taskDone(0, false, false, 'task'); w.sync(state(1, 0)); go(1, fps);
  }, 30000);
});
