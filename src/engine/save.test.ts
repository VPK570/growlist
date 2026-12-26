import { describe, expect, it } from 'vitest';
import { addGoal, balance, carryChoices, closedDays, dayTally, goalShare, isHabitDone, listDay, newGame, refresh, resultOf, settle, toggleTask } from './engine';
import v1 from './fixtures/v1.json';
import v2 from './fixtures/v2.json';
import { migrateLook } from './look';
import { migrate, openBackup, openStored } from './save';

/** Written by the version 1 engine: whole contents of `growlist.v1`. */
const saves = v1 as unknown as Record<string, { game: any; settings: any }>;
/** Written by the version 2 engine. */
const saves2 = v2 as unknown as Record<string, { game: any; settings: any }>;
const NOW = '2026-12-20';
const sum = (g: any) => g.ledger.reduce((a: number, e: any) => a + e.amount, 0);

describe('saves from before the update', () => {
  it.each(Object.keys(saves))('%s: keeps points, items, habits and history', (name) => {
    const old = saves[name].game, { game: g, broken, migrated } = openStored(JSON.stringify(saves[name]), NOW);
    expect([broken, migrated]).toEqual([false, true]);
    // Points only go up: tasks already ticked today are paid under the new rules.
    expect(g!.ledger.slice(0, old.ledger.length)).toEqual(old.ledger);
    expect(balance(g!)).toBeGreaterThanOrEqual(sum(old));
    for (const k of ['owned', 'bags', 'habits', 'kolams', 'focus', 'badges', 'past', 'weekGoals'] as const) expect(g![k]).toEqual(old[k]);
    expect(g!.look).toEqual(migrateLook(old.look));
    expect(g!.season.results).toEqual(old.season.results);
    expect(g!.season.jobs).toEqual(old.season.jobs);
    expect(g!.season).toMatchObject({ day: old.season.day, status: old.season.status });
    expect(g!.tasks.map((t) => [t.id, t.done])).toEqual(old.tasks.map((t: any) => [t.id, t.done]));
    expect(g!.goals).toHaveLength(1);
    expect(g!.goals[0].title).toBe(old.goal.title);
    // A farm name is kept, but nobody is called by it.
    expect([g!.farmerName, g!.oldFarmName]).toEqual([undefined, old.farmName]);
    expect('drought' in g!.season.attacks).toBe(false);
    expect(closedDays(g!.season)).toBe(old.season.results.length);
  });
  it('opens on today, so no lives are lost for the time in between', () => {
    const { game } = openStored(JSON.stringify(saves.half), NOW);
    expect(game!.season).toMatchObject({ day: 8, date: NOW, lives: 7 });
    expect(settle(game!, NOW).reports).toHaveLength(0);
    expect(settle(game!, '2026-12-21').reports).toHaveLength(1);
  });
  it('a half-done job can still be finished with the carried tasks', () => {
    let g = migrate(saves.half.game, NOW)!;
    const own = dayTally(g).total, mine = g.tasks.filter((t) => t.day === listDay(g.season) && t.carried);
    expect([own, mine.length, g.season.jobs[7].credit]).toEqual([2, 1, 0.5]);
    expect(carryChoices(g)).toHaveLength(0);
    g = toggleTask(g, mine[0].id).state;
    expect(g.season.jobs[7].credit).toBe(1);
    expect(isHabitDone(g.habits[0], g.season, 6)).toBe(true);
  });
  it('lives already lost stay lost, out of 7, and old attacks are over', () => {
    expect(migrate(saves.pests.game, NOW)!.season).toMatchObject({ lives: 6, attacks: { pests: false } });
    expect(migrate(saves.drought.game, NOW)!.season).toMatchObject({ lives: 5, attacks: { pests: false } });
  });
  it('a pause that is running keeps running', () => {
    expect(migrate(saves.paused.game, '2026-11-26')!.season).toMatchObject({ date: '2026-11-28', pauseUsed: true });
    expect(migrate(saves.paused.game, NOW)!.season.date).toBe(NOW);
  });
  it('finished seasons stay finished', () => {
    expect(migrate(saves.dead.game, NOW)!.season).toMatchObject({ status: 'dead', lives: 0 });
    const h = migrate(saves.harvested.game, NOW)!;
    expect(h.season.harvest).toEqual(saves.harvested.game.season.harvest);
    expect(resultOf(h.season, 30)!.outcome).toBe('full');
    expect(settle(h, '2027-06-01').state).toBe(h);
  });
  it('drops the old closing choices and keeps the other settings', () => {
    const { settings } = openStored(JSON.stringify(saves.pests), NOW);
    expect(settings).toMatchObject({ sound: true, theme: 'light' });
    expect(settings).not.toHaveProperty('auto');
    expect(settings).not.toHaveProperty('endsAt');
  });
  it('does not change what it is given, and running it on a new save changes nothing', () => {
    const before = JSON.stringify(saves.half.game), g = migrate(saves.half.game, NOW)!;
    expect(JSON.stringify(saves.half.game)).toBe(before);
    expect(migrate(g, '2027-01-05')).toEqual(g);
  });
});

describe('version 2 saves', () => {
  it.each(Object.keys(saves2))('%s: only the goal, its tasks and the farm name change', (name) => {
    const old = saves2[name].game, { game, broken, migrated, settings } = openStored(JSON.stringify(saves2[name]), NOW), g = game!;
    expect([broken, migrated, settings]).toEqual([false, true, saves2[name].settings]);
    const { goals, tasks, v, oldFarmName, ...rest } = g, { goal, tasks: oldTasks, v: _, farmName, ...oldRest } = old;
    expect(rest).toEqual({ ...oldRest, look: migrateLook(old.look) });
    expect([v, oldFarmName, 'farmerName' in g]).toEqual([3, farmName, false]);
    expect(goals).toEqual([{ ...goal, id: goals[0].id }]);
    expect(tasks).toEqual(oldTasks.map(({ goal: linked, ...t }: any) => ({ ...t, ...(linked ? { goalId: goals[0].id } : {}) })));
    // The same points come out when the open list is counted again
    expect(balance(refresh(structuredClone(g)))).toBe(sum(old));
    expect(openBackup(JSON.stringify({ app: 'growlist', game: old }), NOW)!.goals).toEqual(goals);
    expect(migrate(g, NOW)).toEqual(g);
  });
  it('a goal that already paid its 150 leaves nothing for a new one', () => {
    const g = migrate(saves2.goalDone.game, NOW)!;
    expect(goalShare(addGoal(g, { title: 'H', steps: ['a', 'b', 'c'] }))).toBe(0);
  });
  it('a version 3 save without a usable goal list is refused', () => {
    const g = migrate(saves2.half.game, NOW)!;
    for (const goals of [undefined, [], [null], [{ title: 'x', steps: [] }]]) expect(migrate({ ...g, goals }, NOW)).toBeNull();
  });
});

describe('backup files', () => {
  it.each(Object.keys(saves))('an old one opens: %s', (name) => {
    const g = openBackup(JSON.stringify({ app: 'growlist', game: saves[name].game }, null, 1), NOW)!;
    expect(g.v).toBe(3);
    expect(balance(g)).toBeGreaterThanOrEqual(sum(saves[name].game));
  });
  it('a new one opens on today, however old it is', () => {
    const s = newGame({ farmerName: 'T', look: saves.half.game.look, goals: [{ title: 'G', steps: ['a', 'b', 'c'] }], habits: [], startDate: '2026-01-01' });
    const g = openBackup(JSON.stringify({ app: 'growlist', game: s }), NOW)!;
    expect(settle(g, NOW).state.season).toMatchObject({ lives: 7, day: 1, date: NOW });
  });
  it('anything else is refused', () => {
    for (const x of ['', 'x', 'null', '[]', '{}', '{"game":{"v":1}}', '{"game":{"v":9}}']) expect(openBackup(x, NOW)).toBeNull();
  });
});

it('an unreadable save is reported, not dropped', () => {
  expect(openStored(null, NOW)).toMatchObject({ game: null, broken: false });
  for (const x of ['{', '{"game":{"v":1}}', '{"game":{"v":3}}']) expect(openStored(x, NOW)).toMatchObject({ game: null, broken: true });
});
