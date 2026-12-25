import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import v1 from './engine/fixtures/v1.json';
import v2 from './engine/fixtures/v2.json';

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
/** Starts a farm and leaves the tour, as most tests are about later. */
const start = (s: Awaited<ReturnType<typeof open>>) => { s.getState().begin(setup); s.getState().endTour(); };
const setup = { farmerName: 'T', look: (v1 as any).half.game.look, goals: [{ title: 'G', steps: ['a', 'b', 'c'] }], habits: [] };

describe('saves in the browser', () => {
  it('an old farm opens, is saved in the new form, and the old one is kept', async () => {
    const old = JSON.stringify(v1.half); box.set(KEY, old);
    const s = (await open()).getState();
    expect(s).toMatchObject({ view: 'home', brokenSave: false });
    expect(JSON.parse(box.get(KEY)!).game.v).toBe(3);
    expect(box.get(`${KEY}.before-v3`)).toBe(old);
  });
  it('settings from when the sky could follow the tasks still open', async () => {
    box.set(KEY, JSON.stringify({ ...v1.half, settings: { ...v1.half.settings, sky: 'tasks', theme: 'light' } }));
    const s = await open(); expect(s.getState().settings.theme).toBe('light'); expect(s.getState().settings).not.toHaveProperty('sky');
    s.getState().setSettings({ volume: 0.3 }); expect(JSON.parse(box.get(KEY)!).settings).not.toHaveProperty('sky');
  });
  it('an unreadable save is set aside, and an earlier one is not replaced', async () => {
    box.set(KEY, '{broken'); box.set(`${KEY}.unreadable`, 'earlier');
    const s = await open(); start(s);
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
    const s = await open(); start(s); s.getState().addTask('one'); s.getState().toggle(s.getState().game!.tasks[0].id);
    s.getState().settleAway(); expect(s.getState().game!.season.day).toBe(1);
    vi.setSystemTime(new Date(2026, 11, 21, 0, 0, 5));
    s.getState().settleAway(); s.getState().settleAway();
    expect(s.getState().game!.season).toMatchObject({ day: 2, date: '2026-12-21', lives: 7 });
    expect(s.getState().dialog).toBe('morning');
    expect(s.getState().game!.ledger.map((e) => e.amount)).toEqual([100, 10]);
  });
  it('waits for a focus session to end', async () => {
    const s = await open(); start(s); s.getState().startFocus({ place: 'pond', label: 'one', minutes: 25 });
    vi.setSystemTime(new Date(2026, 11, 21, 0, 10)); s.getState().settleAway();
    expect(s.getState().game!.season.day).toBe(1);
    s.getState().leaveFocus(); s.getState().settleAway();
    expect(s.getState().game!.season.day).toBe(2);
  });
  it('shows the end of a season', async () => {
    const s = await open(); start(s);
    vi.setSystemTime(new Date(2027, 0, 20)); s.getState().settleAway();
    expect(s.getState()).toMatchObject({ view: 'closing', report: { attack: 'flood' } });
  });
  it('deleting a ticked task takes its points back, and undo returns them', async () => {
    const s = await open(); start(s); s.getState().addTask('one'); const id = s.getState().game!.tasks[0].id; s.getState().toggle(id);
    s.getState().removeTask(id); expect(s.getState().game!.ledger).toHaveLength(1);
    s.getState().toasts.at(-1)!.undo!(); expect(s.getState().game!.ledger).toHaveLength(2);
  });
  it('a paused season costs nothing', async () => {
    const s = await open(); start(s); s.getState().pause(3, 'x');
    vi.setSystemTime(new Date(2026, 11, 22, 12)); s.getState().settleAway();
    expect(s.getState().game!.season).toMatchObject({ day: 1, lives: 7, date: '2026-12-23' });
  });
});

describe('focus sessions', () => {
  const RUN = `${KEY}.focus`, at = (d: number, h: number, m: number) => vi.setSystemTime(new Date(2026, 11, d, h, m));
  const begin = async (minutes = 60) => { const s = await open(); start(s); s.getState().addTask('one'); s.getState().startFocus({ place: 'pond', label: 'one', taskId: s.getState().game!.tasks[0].id, minutes }); return s; };
  const reload = async () => { vi.resetModules(); return open(); };
  it('a task can be ticked for the day the session began, and then that day closes', async () => {
    const s = await begin(); at(21, 1, 0); s.getState().finishFocus(); s.getState().settleAway();
    expect(s.getState()).toMatchObject({ view: 'focus', focus: { done: true } }); expect(s.getState().game!.season.day).toBe(1);
    s.getState().toggle(s.getState().game!.tasks[0].id); s.getState().leaveFocus(); s.getState().settleAway();
    expect(s.getState().game!.season).toMatchObject({ day: 2, lives: 7 }); expect(s.getState().dialog).toBe('morning');
  });
  it('a session left paused overnight does not hold the day, and the news waits', async () => {
    const s = await begin(); s.getState().setRun({ ...s.getState().focus!, paused: true, left: 3e6 }); at(21, 8, 0); s.getState().settleAway();
    expect(s.getState()).toMatchObject({ view: 'focus', dialog: null }); expect(s.getState().game!.season.day).toBe(2);
    s.getState().leaveFocus(); expect(s.getState()).toMatchObject({ view: 'home', dialog: 'morning' });
  });
  it('comes back after a reload, and is counted once', async () => {
    await begin(); at(21, 0, 30); const s = await reload(); expect(s.getState()).toMatchObject({ view: 'focus', focus: { label: 'one' } });
    at(21, 1, 5); s.getState().finishFocus(); s.getState().finishFocus(); expect(s.getState().game!.focus).toMatchObject([{ minutes: 60, place: 'pond' }]);
    const again = await reload(); expect(again.getState().focus).toMatchObject({ done: true }); again.getState().leaveFocus();
    expect(again.getState().game!.focus).toHaveLength(1); expect(box.has(RUN)).toBe(false);
  });
  it('one that ended long ago is saved with a note', async () => {
    await begin(); at(21, 9, 0); const s = await reload();
    expect(s.getState()).toMatchObject({ view: 'home', focus: null }); expect(s.getState().game!.focus).toMatchObject([{ minutes: 60 }]); expect(s.getState().toasts[0].text).toContain('1 hour'); expect(box.has(RUN)).toBe(false);
  });
  it('a broken session never stops the farm from opening', async () => { await begin(); box.set(RUN, '{"id":1'); expect((await reload()).getState()).toMatchObject({ view: 'home', focus: null }); });
});

describe('pause', () => {
  it('nothing can be ticked while it lasts, and coming back early opens the same day', async () => {
    const s = await open(); start(s); s.getState().addTask('one'); const id = s.getState().game!.tasks[0].id;
    expect(s.getState().pause(4, 'Travel')).toBe(true); expect(s.getState().toggle(id)).toBeNull(); expect(s.getState().game!.tasks[0].done).toBe(false);
    vi.setSystemTime(new Date(2026, 11, 22, 9)); s.getState().settleAway(); s.getState().endPause();
    expect(s.getState().game!.season).toMatchObject({ day: 1, lives: 7, date: '2026-12-22' }); expect(s.getState().toggle(id)).toEqual({ done: true });
    expect(s.getState().pause(1, 'Travel')).toBe(false);
  });
  it('closes a day that just ended before it starts', async () => {
    const s = await open(); start(s); vi.setSystemTime(new Date(2026, 11, 21, 0, 0, 10));
    expect(s.getState().pause(3, 'x')).toBe(true); expect(s.getState().game!.season).toMatchObject({ day: 2, date: '2026-12-24' });
  });
});

describe('goals and the farmer’s name', () => {
  it('a finished goal says what it paid, and a deleted one comes back with undo', async () => {
    const s = await open(); start(s); s.getState().addGoal({ title: 'H', steps: ['a', 'b', 'c'] });
    const [a, b] = s.getState().game!.goals; for (const x of b.steps) s.getState().toggleStep(x.id);
    expect(s.getState()).toMatchObject({ dialog: 'goaldone', goalDone: { goalId: b.id, points: 75 } });
    s.getState().addTask('one', { goalId: a.id }); s.getState().removeGoal(a.id);
    expect(s.getState().game!.goals).toHaveLength(1); expect(s.getState().game!.tasks[0].goalId).toBeUndefined();
    s.getState().toasts.at(-1)!.undo!();
    expect(s.getState().game!.goals.map((g) => g.id)).toEqual([a.id, b.id]); expect(s.getState().game!.tasks[0].goalId).toBe(a.id);
  });
  it('an older farm keeps its farm name aside and asks for the farmer’s name once', async () => {
    const old = JSON.stringify(v2.half); box.set(KEY, old); const s = await open();
    expect(s.getState().game).toMatchObject({ v: 3, oldFarmName: 'Neelam Farm' }); expect(s.getState().game!.farmerName).toBeUndefined();
    expect(box.get(`${KEY}.before-v3`)).toBe(old);
    s.getState().nameFarmer(''); expect(JSON.parse(box.get(KEY)!).game.farmerName).toBe('');
  });
});

describe('Paatti', () => {
  const SEEN = `${KEY}.paatti`, at = (d: number, h = 8) => vi.setSystemTime(new Date(2026, 11, d, h)), seen = () => JSON.parse(box.get(SEEN)!);
  const reload = async () => { vi.resetModules(); return open(); };
  it('the first visit starts the tour, and a reload on the same day goes back to it', async () => {
    const s = await open(); s.getState().begin(setup); expect(s.getState()).toMatchObject({ tour: 0, dialog: null }); s.getState().goTo(3); expect(s.getState().tab).toBe('goals');
    const again = await reload(); again.getState().settleAway(); expect(again.getState()).toMatchObject({ tour: 3, tab: 'goals', dialog: null });
    again.getState().endTour(); expect((await reload()).getState()).toMatchObject({ tour: null, tab: 'today' });
  });
  it('a tour left on another day is offered once, inside the morning message', async () => {
    const s = await open(); s.getState().begin(setup); s.getState().goTo(4); at(21);
    const b = await reload(); expect(b.getState().tour).toBeNull(); b.getState().settleAway(); expect(b.getState()).toMatchObject({ dialog: 'morning', offer: 4 }); expect(b.getState().news).toHaveLength(1);
    at(22); const c = await reload(); c.getState().settleAway(); expect(c.getState()).toMatchObject({ dialog: 'morning', offer: null });
  });
  it('an existing farm is only offered the tour, and the save does not change its form', async () => {
    const old = structuredClone(v2.half) as any; old.game.season.date = '2026-12-20'; delete old.game.season.pausedUntil; box.set(KEY, JSON.stringify(old)); const s = await open(); s.getState().settleAway();
    expect(s.getState()).toMatchObject({ dialog: 'morning', tour: null, offer: 0 }); expect(JSON.parse(box.get(KEY)!).game.v).toBe(3); expect(JSON.parse(box.get(KEY)!).game).not.toHaveProperty('tour');
  });
  it('speaks once a day, across tabs and reloads', async () => {
    const s = await open(); start(s); s.getState().settleAway(); expect(s.getState().dialog).toBeNull();
    at(21, 0); s.getState().settleAway(); expect(s.getState().dialog).toBe('morning'); s.getState().set({ dialog: null }); s.getState().settleAway(); expect(s.getState().dialog).toBeNull();
    const b = await reload(); b.getState().settleAway(); expect(b.getState().dialog).toBeNull(); at(22); b.getState().settleAway(); expect(b.getState()).toMatchObject({ dialog: 'morning' }); expect(b.getState().news.map((r) => r.result.date)).toEqual(['2026-12-21']);
  });
  it('waits for an open dialog and an open tour, and keeps the news', async () => {
    const s = await open(); s.getState().begin(setup); at(21); s.getState().settleAway(); expect(s.getState()).toMatchObject({ dialog: null, tour: 0 }); expect(seen().news).toHaveLength(1);
    s.getState().endTour(); s.getState().set({ dialog: 'shop' }); s.getState().settleAway(); expect(s.getState().dialog).toBe('shop');
    at(22); s.getState().settleAway(); s.getState().set({ dialog: null }); s.getState().greet(); expect(s.getState().dialog).toBe('morning'); expect(s.getState().news).toHaveLength(2); expect(seen().news).toEqual([]);
  });
  it('waits while the page is hidden', async () => {
    const s = await open(); start(s); at(21); const doc = { visibilityState: 'hidden', activeElement: null, querySelector: () => null }; vi.stubGlobal('document', doc); vi.stubGlobal('HTMLInputElement', class {});
    s.getState().settleAway(); expect(s.getState().game!.season.day).toBe(2); expect(s.getState().dialog).toBeNull();
    doc.visibilityState = 'visible'; s.getState().settleAway(); expect(s.getState().dialog).toBe('morning');
  });
  it('the end of a season tells it all itself, and the next season starts without a message', async () => {
    const s = await open(); s.getState().begin(setup); vi.setSystemTime(new Date(2027, 0, 20)); s.getState().settleAway();
    expect(s.getState()).toMatchObject({ view: 'closing', dialog: null, tour: null }); expect(seen()).toMatchObject({ news: [], tour: 'done' });
    s.getState().set({ view: 'over' }); s.getState().next(setup.goals); s.getState().settleAway(); expect(s.getState()).toMatchObject({ view: 'home', dialog: null }); expect(s.getState().said).toContain('Day 1: Plough the land.');
  });
  it('says during a pause that everything waits', async () => {
    const s = await open(); start(s); s.getState().pause(3, 'x'); at(21); s.getState().settleAway(); expect(s.getState()).toMatchObject({ dialog: 'morning', news: [] });
  });
  it('starting over forgets what was said', async () => { const s = await open(); start(s); s.getState().reset(); expect(box.has(SEEN)).toBe(false); s.getState().begin(setup); expect(s.getState().tour).toBe(0); });
  it('a goal finished from the end screen of a focus session still gets its message', async () => {
    const s = await open(); start(s); const [a, b, c] = s.getState().game!.goals[0].steps; s.getState().toggleStep(a.id); s.getState().toggleStep(b.id); s.getState().stepToday(c.id); const t = s.getState().game!.tasks[0].id;
    s.getState().startFocus({ place: 'pond', label: 'c', taskId: t, minutes: 25 }); s.getState().toggle(t); s.getState().leaveFocus(); expect(s.getState()).toMatchObject({ view: 'home', dialog: 'goaldone' });
  });
});
