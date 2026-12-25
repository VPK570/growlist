import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import v1 from './engine/fixtures/v1.json';

const KEY = 'growlist.v1';
let box: Map<string, string>;
let full = false;
beforeEach(() => {
  box = new Map(); full = false; vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 20, 23, 59, 30));
  vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('full'); box.set(k, v); }, removeItem: (k: string) => box.delete(k) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
// Each test loads the store again, which is slow on a busy machine.
vi.setConfig({ testTimeout: 30000 });
const open = async () => (await import('./store')).useStore;
const setup = { farmName: 'T', look: (v1 as any).half.game.look, goalTitle: 'G', steps: ['a', 'b', 'c'], habits: [] };

describe('saves in the browser', () => {
  it('an old farm opens, is saved in the new form, and the old one is kept', async () => {
    const old = JSON.stringify(v1.half); box.set(KEY, old);
    const s = (await open()).getState();
    expect(s).toMatchObject({ view: 'home', brokenSave: false });
    expect(JSON.parse(box.get(KEY)!).game.v).toBe(2);
    expect(box.get(`${KEY}.before-v2`)).toBe(old);
  });
  it('settings from when the sky could follow the tasks still open', async () => {
    box.set(KEY, JSON.stringify({ ...v1.half, settings: { ...v1.half.settings, sky: 'tasks', theme: 'light' } }));
    const s = await open(); expect(s.getState().settings.theme).toBe('light'); expect(s.getState().settings).not.toHaveProperty('sky');
    s.getState().setSettings({ volume: 0.3 }); expect(JSON.parse(box.get(KEY)!).settings).not.toHaveProperty('sky');
  });
  it('an unreadable save is set aside, and an earlier one is not replaced', async () => {
    box.set(KEY, '{broken'); box.set(`${KEY}.unreadable`, 'earlier');
    const s = await open(); s.getState().begin(setup);
    expect(s.getState().brokenSave).toBe(true);
    expect([...box.values()]).toEqual(expect.arrayContaining(['{broken', 'earlier']));
  });
  it('writes over nothing while the only copy cannot be set aside', async () => {
    box.set(KEY, '{broken'); full = true;
    const s = await open(); full = false; s.getState().setSettings({ volume: 0.1 });
    expect(box.get(KEY)).toBe('{broken');
  });
});

describe('midnight', () => {
  it('a tab left open closes the day once', async () => {
    const s = await open(); s.getState().begin(setup); s.getState().addTask('one'); s.getState().toggle(s.getState().game!.tasks[0].id);
    s.getState().settleAway(); expect(s.getState().game!.season.day).toBe(1);
    vi.setSystemTime(new Date(2026, 11, 21, 0, 0, 5));
    s.getState().settleAway(); s.getState().settleAway();
    expect(s.getState().game!.season).toMatchObject({ day: 2, date: '2026-12-21', lives: 7 });
    expect(s.getState().dialog).toBe('away');
    expect(s.getState().game!.ledger.map((e) => e.amount)).toEqual([100, 10]);
  });
  it('waits for a focus session to end', async () => {
    const s = await open(); s.getState().begin(setup); s.getState().set({ view: 'focus' });
    vi.setSystemTime(new Date(2026, 11, 21, 0, 10)); s.getState().settleAway();
    expect(s.getState().game!.season.day).toBe(1);
    s.getState().set({ view: 'home' }); s.getState().settleAway();
    expect(s.getState().game!.season.day).toBe(2);
  });
  it('shows the end of a season', async () => {
    const s = await open(); s.getState().begin(setup);
    vi.setSystemTime(new Date(2027, 0, 20)); s.getState().settleAway();
    expect(s.getState()).toMatchObject({ view: 'closing', report: { attack: 'flood' } });
  });
  it('deleting a ticked task takes its points back, and undo returns them', async () => {
    const s = await open(); s.getState().begin(setup); s.getState().addTask('one'); const id = s.getState().game!.tasks[0].id; s.getState().toggle(id);
    s.getState().removeTask(id); expect(s.getState().game!.ledger).toHaveLength(1);
    s.getState().toasts.at(-1)!.undo!(); expect(s.getState().game!.ledger).toHaveLength(2);
  });
  it('a paused season costs nothing', async () => {
    const s = await open(); s.getState().begin(setup); s.getState().pause(5);
    vi.setSystemTime(new Date(2026, 11, 24, 12)); s.getState().settleAway();
    expect(s.getState().game!.season).toMatchObject({ day: 1, lives: 7, date: '2026-12-25' });
  });
});
