import { describe, expect, it } from 'vitest';
import { addDays, isoDate, today } from './dates';
import { addGoal, balance, buy, canBuy, canPause, carryChoices, carryOver, closeDay, closedDays, dayTally, endPause, goalProgress, goalShare, goalsProgress, gradeDay, harvestPoints, isPaused, kolamSeed, linkTask, listDay, liveShare, newGame, nextPause, nextSeason, patchesLost, pause, PAUSE_MAX, pauseCost, refresh, removeGoal, removeStep, restoreGoal, resultOf, RULES, seasonYield, setStep, settle, toggleTask, uid } from './engine';
import { kolam, strandSpans } from './kolam';
import { fieldAfter } from './params';
import { FERTILIZER_DAYS, LAST_WAIT_DAY, RICE } from './plan';
import { DEFAULT_LOOK } from './look';
import type { GameState } from './types';

const look = DEFAULT_LOOK;
const game = () => newGame({ farmerName: 'T', look, goals: [{ title: 'G', steps: ['a', 'b', 'c'] }], habits: [], startDate: '2026-01-01' });

/** Puts n tasks on the open list, d of them done. */
function plan(s: GameState, d: number, n: number, goal = false) {
  s = structuredClone(s);
  for (let i = 0; i < n; i++) s.tasks.push({ id: uid(), title: `t${i}`, day: listDay(s.season), done: i < d, ...(goal && i === 0 ? { goalId: s.goals[0].id } : {}) });
  return refresh(s);
}
const close = (s: GameState) => { const r = closeDay(s, s.season.date); return { s: r.state, r: r.report! }; };
const play = (s: GameState, d: number, n: number, goal = false) => close(plan(s, d, n, goal));
const full = (s: GameState, goal = false) => play(s, 2, 2, goal);
const half = (s: GameState) => play(s, 1, 2);
const miss = (s: GameState) => play(s, 0, 2);
const run = (days: number, goal = false) => { let s = game(); for (let i = 0; i < days; i++) s = full(s, goal).s; return s; };
/** Every day at 50%, so no rest day is ever earned. */
const plain = (days: number) => { let s = game(); for (let i = 0; i < days; i++) s = half(s).s; return s; };
const tick = (s: GameState, i: number) => toggleTask(s, s.tasks.filter((t) => t.day === listDay(s.season))[i].id).state;

describe('crop plan', () => {
  it('has 30 days, 8 waterings, 4 fertilizer days and 5 milestones', () => {
    expect(RICE.map((r) => r.day)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(RICE.filter((r) => r.type === 'water').map((r) => r.day)).toEqual([5, 8, 11, 14, 17, 20, 23, 26]);
    expect(FERTILIZER_DAYS).toEqual([6, 12, 18, 24]);
    expect(RICE.filter((r) => r.type === 'milestone').map((r) => r.day)).toEqual([1, 2, 3, 7, 30]);
    expect([RICE[9].action, RICE[12].site, RICE[20].action]).toEqual(['inspect', 'bunds', 'scarecrow']);
  });
});

describe('what a day counts as', () => {
  it.each([[49, 'missed', 6, 0], [50, 'half', 7, 0], [74, 'half', 7, 0], [75, 'full', 7, 3]])('%i%% is %s', (done, outcome, lives, streak) => {
    const { s, r } = play(run(2), done, 100);
    expect(r.result.outcome).toBe(outcome);
    expect(s.season).toMatchObject({ lives, streak, day: 4 });
    expect(s.season.jobs[3].credit).toBe(done / 100);
  });
  it('works on short lists too', () => {
    expect([gradeDay(3, 4), gradeDay(2, 3), gradeDay(1, 2), gradeDay(1, 3), gradeDay(0, 0)]).toEqual(['full', 'half', 'half', 'missed', 'missed']);
  });
  it('a day with no tasks is missed and costs a life, from day 1', () => {
    const { s, r } = play(game(), 0, 0);
    expect(r.result.outcome).toBe('missed');
    expect(s.season).toMatchObject({ lives: 6, day: 2 });
  });
  it('habits draw the kolam and leave the farm alone', () => {
    let s = game(); s.habits.push({ id: 'h', title: 'Read', goal: true, done: { '1:1': true }, createdKey: '1:1' });
    expect(dayTally(s)).toMatchObject({ total: 0, frac: 0, goalWork: false, kolam: { total: 1, done: 1, frac: 1 } });
    s = close(s).s;
    expect(s.season.lives).toBe(6);
    expect(s.season.goalDays).toBe(0);
    expect(balance(s)).toBe(100);
    expect(s.kolams).toHaveLength(1);
  });
  it('shows the live share of the open day, and none while resting', () => {
    const s = plan(run(6), 1, 4);
    expect(liveShare(s)).toBe(0.25);
    s.season.restPlanned = true;
    expect(liveShare(s)).toBe(0);
  });
});

describe('closing', () => {
  it('settles a date exactly once', () => {
    const { s } = full(game());
    const again = closeDay(s, '2026-01-01');
    expect(again.report).toBeNull();
    expect(again.state).toBe(s);
  });
  it('does not change the state it was given', () => {
    const g = plan(game(), 1, 3); const before = JSON.stringify(g);
    closeDay(g, '2026-01-01'); settle(g, '2026-01-09'); pause(g, '2026-01-01', 3, 'x'); carryOver(g, true); buy(g, 'fertilizer');
    expect(JSON.stringify(g)).toBe(before);
  });
  it('closes nothing until the date changes', () => {
    const g = plan(game(), 1, 1);
    expect(settle(g, '2026-01-01')).toEqual({ state: g, reports: [] });
    const r = settle(g, '2026-01-02');
    expect(r.reports).toHaveLength(1);
    expect(r.state.season).toMatchObject({ day: 2, date: '2026-01-02', lives: 7 });
    expect(settle(r.state, '2026-01-02').reports).toHaveLength(0);
  });
  it('works out several days away at once', () => {
    const { state, reports } = settle(plan(game(), 2, 2), '2026-01-05');
    expect(reports.map((r) => r.result.outcome)).toEqual(['full', 'missed', 'missed', 'missed']);
    expect(reports.map((r) => r.result.date)).toEqual(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04']);
    expect(state.season).toMatchObject({ day: 5, date: '2026-01-05', lives: 4 });
  });
  it('closing in steps gives the same farm as closing all at once', () => {
    let a = plan(game(), 1, 1); for (const d of ['2026-01-02', '2026-01-03', '2026-01-06']) a = settle(a, d).state;
    const b = settle(plan(game(), 1, 1), '2026-01-06').state;
    expect([a.season.lives, a.season.day, balance(a)]).toEqual([b.season.lives, b.season.day, balance(b)]);
  });
  it('takes nothing when the clock moves backwards', () => {
    const s = settle(plan(game(), 1, 1), '2026-01-04').state;
    for (const d of ['2026-01-03', '2025-06-01', '2026-01-04']) expect(settle(s, d).state).toBe(s);
    expect(settle(s, '2026-01-05').reports).toHaveLength(1);
  });
  it('uses the local date, also when clocks change', () => {
    const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env, tz = env.TZ;
    try {
      for (const [zone, from] of [['America/New_York', '2026-03-05'], ['America/New_York', '2026-10-29'], ['America/Sao_Paulo', '2018-11-01'], ['Asia/Kolkata', '2026-03-05']]) {
        env.TZ = zone; let d = from;
        for (let i = 0; i < 10; i++) { const [y, m, n] = d.split('-').map(Number); const next = isoDate(new Date(y, m - 1, n + 1, 12)); expect(addDays(d, 1)).toBe(next); d = next; }
      }
      env.TZ = 'America/New_York';
      expect(today(new Date('2026-03-08T04:59:59Z'))).toBe('2026-03-07');
      expect(today(new Date('2026-03-08T05:00:00Z'))).toBe('2026-03-08');
      expect(today(new Date('2026-03-09T03:59:59Z'))).toBe('2026-03-08');
      expect(today(new Date('2026-03-09T04:00:00Z'))).toBe('2026-03-09');
    } finally { if (tz === undefined) delete env.TZ; else env.TZ = tz; }
  });
});

describe('lives', () => {
  it('ends on the 7th missed day in a row', () => {
    const { state, reports } = settle(game(), '2026-03-01');
    expect(reports).toHaveLength(7);
    expect(reports.at(-1)).toMatchObject({ attack: 'flood', seasonOver: true });
    expect(state.season).toMatchObject({ status: 'dead', lives: 0, day: 7 });
    expect(closedDays(state.season)).toBe(7);
    expect(settle(state, '2026-04-01').state).toBe(state);
  });
  it('ends on the 7th missed day when they are spread out', () => {
    let s = game();
    for (let i = 0; i < 6; i++) { s = miss(s).s; expect(s.season.status).toBe('growing'); s = half(s).s; }
    expect(s.season.lives).toBe(1);
    expect(miss(s).s.season).toMatchObject({ status: 'dead', day: 13 });
  });
  it('paused days cost nothing, and the same farm day comes back', () => {
    let s = pause(plain(4), '2026-01-05', 3, 'x');
    expect(settle(s, '2026-01-07').reports).toHaveLength(0);
    s = settle(s, '2026-01-08').state;
    expect(s.season).toMatchObject({ day: 5, date: '2026-01-08', lives: 7 });
    expect(settle(s, '2026-01-09').state.season).toMatchObject({ day: 6, lives: 6 });
  });
});

describe('pausing the farm', () => {
  const day5 = () => plain(4); // The open list is 5 January
  it('3 days are free, a 4th costs 100 points, a 5th makes it 200, and 5 is the most', () => {
    expect([1, 2, 3, 4, 5].map(pauseCost)).toEqual([0, 0, 0, 100, 200]); expect(PAUSE_MAX).toBe(5);
    const s = { ...day5() }; s.ledger = [{ id: 'x', amount: 250, reason: 'x', season: 1, day: 1, at: 0 }];
    for (const [days, left] of [[3, 250], [4, 150], [5, 50]]) { const p = pause(s, '2026-01-05', days, ' Travel '); expect(balance(p)).toBe(left); expect(p.pause).toEqual({ from: '2026-01-05', until: addDays('2026-01-05', days), days, cost: pauseCost(days), reason: 'Travel' }); }
    for (const days of [0, 6, 2.5, -1]) { expect(canPause(s, '2026-01-05', days).why).toBe('days'); expect(pause(s, '2026-01-05', days, 'x')).toBe(s); }
  });
  it('extra days need enough points, and free ones do not', () => {
    const s = day5(); s.ledger = [{ id: 'x', amount: 99, reason: 'x', season: 1, day: 1, at: 0 }];
    expect(canPause(s, '2026-01-05', 4)).toEqual({ ok: false, why: 'points' }); expect(pause(s, '2026-01-05', 4, 'x')).toBe(s); expect(canPause(s, '2026-01-05', 3).ok).toBe(true);
    s.ledger[0].amount = 100; expect(balance(pause(s, '2026-01-05', 4, 'x'))).toBe(0); expect(canPause(s, '2026-01-05', 5).why).toBe('points');
  });
  it('keeps everything on the open day as it was', () => {
    const s = plan(run(6, true), 1, 3, true), { date: _d, pausedUntil: _p, ...before } = s.season, p = pause(s, '2026-01-07', 5, 'x'), { date, pausedUntil, ...after } = p.season;
    expect(after).toEqual(before); expect(p.tasks).toEqual(s.tasks); expect(date).toBe('2026-01-12'); expect(pausedUntil).toBe(date);
    for (let i = 0; i < 5; i++) { const t = addDays('2026-01-07', i); expect(isPaused(p.season, t)).toBe(true); expect(settle(p, t).reports).toEqual([]); }
    expect(isPaused(p.season, '2026-01-12')).toBe(false); expect(settle(p, '2026-01-12').state.season).toMatchObject({ day: 7, lives: 7 });
  });
  it('works once a month, counted from the day it began, in any season', () => {
    const p = pause(day5(), '2026-01-05', 3, 'x'); expect(nextPause(p)).toBe('2026-02-05');
    const later = (s: GameState, date: string) => { const c = structuredClone(s); c.season.date = date; return c; };
    expect(canPause(p, '2026-01-06', 1).why).toBe('paused'); expect(canPause(later(p, '2026-02-04'), '2026-02-04', 1).why).toBe('used'); expect(canPause(later(p, '2026-02-05'), '2026-02-05', 1).ok).toBe(true);
    const n = nextSeason(p, [{ title: 'G', steps: ['a', 'b', 'c'] }], '2026-01-20'); expect(canPause(n, '2026-01-20', 1).why).toBe('used');
    expect(nextPause({ ...p, pause: { ...p.pause!, from: '2026-01-31' } })).toBe('2026-02-28'); expect(nextPause({ ...p, pause: { ...p.pause!, from: '2026-12-31' } })).toBe('2027-01-31');
  });
  it('can end early: the same day opens today, and points are not returned', () => {
    const s = plan(day5(), 0, 2); s.ledger.push({ id: 'x', amount: 500, reason: 'x', season: 1, day: 1, at: 0 });
    const p = pause(s, '2026-01-05', 5, 'x'), e = endPause(p, '2026-01-07');
    expect(e.season).toMatchObject({ day: 5, date: '2026-01-07', lives: 7 }); expect(isPaused(e.season, '2026-01-07')).toBe(false); expect(balance(e)).toBe(balance(p)); expect(canPause(e, '2026-01-08', 1).why).toBe('used');
    expect(settle(e, '2026-01-07').reports).toEqual([]); expect(endPause(e, '2026-01-07')).toBe(e);
    expect(endPause(p, '2026-01-03').season.date).toBe('2026-01-05');
  });
  it('older farms: a used pause still counts for its month', () => {
    const s = day5(); s.season.pauseUsed = true; s.season.pausedUntil = '2026-01-04';
    expect(nextPause(s)).toBe('2026-01-28'); expect(canPause(s, '2026-01-05', 1).why).toBe('used'); expect(canPause(s, '2026-01-28', 1).ok).toBe(true);
    delete s.season.pausedUntil; expect(canPause(s, '2026-01-05', 1).ok).toBe(true);
  });
  it('a finished season cannot be paused', () => { const s = day5(); s.season.status = 'harvested'; expect(canPause(s, '2026-01-05', 1).why).toBe('over'); });
});

describe('rest days', () => {
  it('six days of work give 30 points and a rest day, and two can be saved', () => {
    expect(run(6).season.tokens).toBe(1);
    expect(run(6).ledger.filter((e) => e.amount === RULES.streak)).toHaveLength(1);
    expect(run(18).season.tokens).toBe(2);
  });
  it('holds the farm still: farm day 7 happens on the 8th', () => {
    let s = run(6); s.season.restPlanned = true;
    const r = close(s); s = r.s;
    expect(r.r.result).toMatchObject({ outcome: 'rest', day: 7 });
    expect(s.season).toMatchObject({ day: 7, date: '2026-01-08', lives: 7, tokens: 0 });
    expect(s.season.jobs[7]).toBeUndefined();
    expect([closedDays(s.season), listDay(s.season)]).toEqual([6, 8]);
    expect(resultOf(s.season, 7)).toBeUndefined();
    expect(fieldAfter(s.season, 6).planted).toBe(0);
    s = full(s).s;
    expect(s.season.jobs[7].credit).toBe(1);
    expect(resultOf(s.season, 7)!.outcome).toBe('full');
  });
  it('moves the harvest one day later', () => {
    let s = run(6); s.season.restPlanned = true; s = close(s).s;
    while (s.season.status === 'growing') s = full(s).s;
    expect(s.season).toMatchObject({ status: 'harvested', day: 30, date: '2026-01-31' });
  });
  it('starts the next day with a clean list', () => {
    let s = plan(run(6), 1, 1, true); s.season.restPlanned = true;
    s.season.tokens = 1; s.tasks.at(-1)!.done = false; s = close(s).s;
    expect(dayTally(s)).toMatchObject({ total: 0, done: 0, goalWork: false });
    expect(carryChoices(s)).toHaveLength(1);
    s = carryOver(s, true);
    expect(dayTally(s).total).toBe(1);
    expect(canBuy(s, 'farmhand').ok).toBe(false);
  });
  it('a saved rest day is used before a life', () => {
    const { s, r } = miss(run(6));
    expect(r.result.outcome).toBe('rest');
    expect(s.season).toMatchObject({ lives: 7, tokens: 0, day: 7 });
    expect(miss(s).s.season.lives).toBe(6);
  });
  it('a planned rest is kept when the day turns into a day of work', () => {
    const s = run(6); s.season.restPlanned = true;
    const r = full(s);
    expect(r.r.result.outcome).toBe('full');
    expect(r.s.season).toMatchObject({ tokens: 1, day: 8 });
  });
  it('does not break the run of days', () => {
    let s = run(8); s = miss(s).s;
    expect(s.season.streak).toBe(2);
  });
});

describe('yesterday’s tasks', () => {
  const left = () => play(game(), 1, 4).s;
  it('are offered, and finishing them finishes yesterday’s job', () => {
    let s = left();
    expect(s.tasks.filter((t) => t.day === 2)).toHaveLength(0);
    expect(carryChoices(s)).toHaveLength(3);
    s = carryOver(s, true);
    expect(carryChoices(s)).toHaveLength(0);
    expect(carryOver(s, true)).toBe(s);
    const points = balance(s), lives = s.season.lives;
    s = tick(s, 0); expect(s.season.jobs[1].credit).toBe(0.5);
    s = tick(s, 0); expect(s.season.jobs[1].credit).toBe(0.25);
    s = tick(tick(tick(s, 0), 1), 2);
    expect(s.season.jobs[1].credit).toBe(1);
    expect([balance(s), s.season.lives, dayTally(s).total]).toEqual([points, lives, 0]);
    const r = play(s, 1, 2);
    expect(r.r.finished).toBe(1);
    expect(r.r.result).toMatchObject({ outcome: 'half', done: 1, total: 2 });
    expect(r.s.season.jobs).toMatchObject({ 1: { credit: 1 }, 2: { credit: 0.5 } });
  });
  it('can be left alone', () => {
    const s = carryOver(left(), false);
    expect(carryChoices(s)).toHaveLength(0);
    expect(s.tasks.filter((t) => t.day === 2)).toHaveLength(0);
  });
  it('last one day', () => {
    let s = carryOver(left(), true);
    s = full(s).s;
    expect(carryChoices(s)).toHaveLength(0);
    expect(s.season.jobs[1].credit).toBe(0.25);
  });
  it('can be done by the farmhand for 30 points', () => {
    let s = left(); const before = balance(s);
    s = buy(s, 'farmhand');
    expect(balance(s)).toBe(before - 30);
    expect(s.season.jobs[1].credit).toBe(1);
    expect(canBuy(s, 'farmhand').ok).toBe(false);
    expect(carryChoices(s)).toHaveLength(0);
  });
});

describe('points', () => {
  it('pay 10 for a task, 15 for a goal task, and only for the first 7', () => {
    expect(balance(plan(game(), 2, 2))).toBe(120);
    expect(balance(plan(game(), 2, 2, true))).toBe(125);
    expect(balance(plan(game(), 9, 9))).toBe(170);
  });
  it('cannot be farmed by ticking, unticking, deleting or closing', () => {
    let s = plan(game(), 0, 9);
    for (let i = 0; i < 9; i++) s = tick(s, i);
    for (let i = 0; i < 9; i++) { s = tick(s, i); s = tick(s, i); }
    expect(balance(s)).toBe(170);
    s.tasks = s.tasks.slice(0, 1);
    expect(balance(refresh(refresh(s)))).toBe(110);
    s = tick(s, 0); expect(balance(s)).toBe(100);
    s = close(tick(s, 0)).s; expect(balance(s)).toBe(110);
  });
  it('have no bonus for a full day, and the report adds up', () => {
    const { s, r } = full(game(), true);
    expect(balance(s)).toBe(125);
    expect(r.entries).toEqual([{ reason: '2 tasks', amount: 25 }]);
    expect(r.result.points).toBe(25);
  });
  it('a perfect month of 2 tasks a day with goal work', () => {
    const s = run(30, true);
    expect(s.season.harvest!.yield).toBe(1);
    expect(balance(s) - s.season.harvest!.points).toBe(100 + 30 * 25 + 5 * 30);
  });
  it('harvest example: 90% yield and 80% goal gives 405', () => expect(harvestPoints(0.9, 0.8)).toBe(405));
});

describe('fertilizer and pests', () => {
  it('three days of goal work give a bag, then the count starts again', () => {
    expect(run(2, true)).toMatchObject({ bags: 0, season: { goalDays: 2 } });
    expect(run(3, true)).toMatchObject({ bags: 1, season: { goalDays: 0 } });
    expect(run(5, true)).toMatchObject({ bags: 1, season: { goalDays: 2 } });
  });
  it('daily goal work feeds the crop all month', () => {
    const s = run(30, true);
    expect(s.season.damage).toBeUndefined();
    expect(s.season.unfed).toBeUndefined();
  });
  it('a bought bag waits and protects the crop, even on a missed day', () => {
    let s = buy(plain(5), 'fertilizer'); expect(s.bags).toBe(1);
    const r = miss(s);
    expect(r.r).toMatchObject({ bagUsed: true, noBag: false });
    expect(r.s.bags).toBe(0);
    expect(play(r.s, 1, 2).s.season.damage).toBeUndefined();
  });
  it('missing day 6 shows after the rice is planted on day 7', () => {
    let r = half(plain(5));
    expect(r.r.noBag).toBe(true);
    expect(r.s.season.damage).toBeUndefined();
    r = half(r.s);
    expect(r.r.attack).toBe('pests');
    expect(patchesLost(r.s.season)).toBe(3);
  });
  it('loses a few patches first, then 3 to 4 more, and half the crop in the end', () => {
    const lost = [7, 12, 18, 24].map((d) => patchesLost(plain(d).season));
    expect(lost).toEqual([3, 6, 10, 14]);
    const s = plain(30);
    expect(s.season.damage).toBe(0.5);
    expect(s.season.harvest!.yield).toBeCloseTo(0.25);
  });
  it('pesticide clears pests and saves part of the last patches, once', () => {
    let s = plain(12); expect(patchesLost(s.season)).toBe(6);
    s = buy(s, 'pesticide');
    expect(s.season.attacks.pests).toBe(false);
    expect(patchesLost(s.season)).toBe(5);
    expect(canBuy(s, 'pesticide').ok).toBe(false);
  });
});

describe('harvest and goal', () => {
  it('waits up to 3 extra days, then cuts the crop anyway', () => {
    let s = plain(29); s = miss(s).s;
    expect(s.season).toMatchObject({ status: 'growing', day: 31, lives: 6 });
    expect(half(s).s.season).toMatchObject({ status: 'harvested', jobs: { 30: { credit: 0.5, why: 'late' } } });
    s = miss(miss(s).s).s;
    expect(s.season.lives).toBe(6);
    s = miss(s).s;
    expect(s.season.status).toBe('harvested');
    expect(s.season.jobs[30].credit).toBe(0);
  });
  it('a milestone nobody started gets half done on the next day of work', () => {
    expect(full(miss(game()).s).r.jobsDone).toEqual([{ day: 1, credit: 0.5 }, { day: 2, credit: 1 }]);
    expect(full(play(game(), 1, 4).s).s.season.jobs[1].credit).toBe(0.25);
  });
  it('pays 150 once and locks progress when the goal is finished early', () => {
    let s = game();
    for (const st of s.goals[0].steps) s = setStep(s, st.id, true).state;
    expect(balance(s)).toBe(250);
    s.goals[0].steps.push({ id: 'x', title: 'more', done: false, stretch: true });
    expect(goalProgress(s.goals[0])).toBe(1);
    s = setStep(s, s.goals[0].steps[0].id, false).state;
    s = setStep(s, s.goals[0].steps[0].id, true).state;
    expect(balance(s)).toBe(250);
  });
  it('ticking a step in Today ticks it in Goals and pays like a goal task', () => {
    let s = game();
    s.tasks.push({ id: 't', title: 'a', day: 1, done: false, goalId: s.goals[0].id, stepId: s.goals[0].steps[0].id });
    s = toggleTask(s, 't').state;
    expect(s.goals[0].steps[0].done).toBe(true);
    expect(balance(s)).toBe(115);
    s = setStep(s, s.goals[0].steps[0].id, false).state;
    expect([s.tasks[0].done, balance(s)]).toEqual([false, 100]);
  });
  it('yield counts each job by its share', () => expect(seasonYield(play(run(4), 1, 4).s.season)).toBeCloseTo(4.25 / 30));
  it('a new season keeps points and starts with 7 lives', () => {
    const old = settle(game(), '2026-03-01').state, s = nextSeason(old, [{ title: 'H', steps: ['a', 'b', 'c'] }], '2026-03-01');
    expect(s.season).toMatchObject({ n: 2, day: 1, date: '2026-03-01', lives: 7 });
    expect(balance(s)).toBe(balance(old));
  });
});

describe('several goals', () => {
  const draft = (title: string) => ({ title, steps: ['a', 'b', 'c'] });
  const goals = (n: number) => newGame({ farmerName: 'T', look, goals: Array.from({ length: n }, (_, i) => draft(`G${i}`)), habits: [], startDate: '2026-01-01' });
  /** Finishes a goal and says what it paid. */
  const finish = (s: GameState, i: number) => { const was = balance(s); let r = { state: s, completed: null as null | { points: number } }; for (const x of s.goals[i].steps) r = setStep(r.state, x.id, true); expect(balance(r.state) - was).toBe(r.completed!.points); return r.state; };

  it.each([1, 2, 3, 4, 5, 6, 7])('%i goals share exactly 150', (n) => {
    let s = goals(n); const paid: number[] = [];
    for (let i = 0; i < n; i++) { const was = balance(s); s = finish(s, i); paid.push(balance(s) - was); }
    expect(paid.reduce((a, b) => a + b)).toBe(150);
    expect(Math.max(...paid) - Math.min(...paid)).toBeLessThanOrEqual(1);
    expect(goalsProgress(s)).toBe(1);
  });
  it('still add up when a goal is added or deleted on the way', () => {
    let s = finish(goals(2), 0); expect(balance(s)).toBe(175);
    s = addGoal(s, draft('new')); expect(goalShare(s)).toBe(38);
    s = finish(s, 2); s = finish(s, 1); expect(balance(s)).toBe(250);
    let t = finish(goals(3), 0); t = removeGoal(t, t.goals[1].id); t = finish(t, 1); expect(balance(t)).toBe(250);
  });
  it('adding, finishing and deleting goals never pays more', () => {
    let s = goals(1);
    for (let i = 0; i < 20; i++) { s = addGoal(s, draft(`x${i}`)); s = finish(s, 1); const before = s; s = removeGoal(s, s.goals[1].id); if (i % 2) { s = restoreGoal(s, before, before.goals[1].id); s = removeGoal(s, before.goals[1].id); } expect(balance(s)).toBeLessThanOrEqual(250); }
    const was = balance(s); s = removeGoal(addGoal(s, draft('y')), s.goals[0].id); expect(balance(s)).toBe(was);
  });
  it('has room for 7, and always keeps one', () => {
    let s = goals(7); expect(addGoal(s, draft('8th'))).toBe(s);
    s = goals(1); expect(removeGoal(s, s.goals[0].id)).toBe(s);
  });
  it('a task for any goal is goal work, and pays 15 once linked', () => {
    let s = plan(goals(2), 1, 1); expect([balance(s), dayTally(s).goalWork]).toEqual([110, false]);
    s = linkTask(s, s.tasks[0].id, s.goals[1].id); expect([balance(s), dayTally(s).goalWork]).toEqual([115, true]);
    expect(linkTask(s, s.tasks[0].id, 'nope')).toBe(s);
    s = linkTask(s, s.tasks[0].id, undefined); expect([balance(s), dayTally(s).goalWork]).toEqual([110, false]);
  });
  it('days of work on different goals add up to one free bag', () => {
    let s = goals(3); for (let i = 0; i < 3; i++) { s = plan(s, 1, 1); s = close(linkTask(s, s.tasks.at(-1)!.id, s.goals[i].id)).s; }
    expect(s).toMatchObject({ bags: 1, season: { goalDays: 0 } });
  });
  it('the harvest counts the progress of every goal', () => {
    let s = finish(goals(2), 0); s = setStep(s, s.goals[1].steps[0].id, true).state;
    expect(goalsProgress(s)).toBeCloseTo(2 / 3);
    while (s.season.status === 'growing') s = full(s).s;
    const { yield: y, points } = s.season.harvest!; expect(points).toBe(harvestPoints(y, 2 / 3));
  });
  it('deleting a goal keeps its tasks as ordinary ones, and undo links them again', () => {
    let s = goals(2); const [a, b] = s.goals;
    s.tasks.push({ id: 't', title: 'a', day: 1, done: false, goalId: b.id, stepId: b.steps[0].id });
    s = toggleTask(s, 't').state; expect(balance(s)).toBe(115);
    const gone = removeGoal(s, b.id);
    expect(gone.goals.map((g) => g.id)).toEqual([a.id]);
    expect([gone.tasks[0].goalId, gone.tasks[0].stepId, gone.tasks[0].done, balance(gone)]).toEqual([undefined, undefined, true, 110]);
    const back = restoreGoal(gone, s, b.id);
    expect([back.goals, back.tasks, balance(back)]).toEqual([s.goals, s.tasks, 115]);
    const off = restoreGoal(toggleTask(gone, 't').state, s, b.id);
    expect([off.tasks[0].goalId, off.tasks[0].stepId]).toEqual([b.id, undefined]);
  });
  it('a task whose step was deleted can still be ticked', () => {
    let s = addGoal(goals(1), { title: 'H', steps: ['a', 'b', 'c', 'd'] }); const x = s.goals[1].steps[3];
    s.tasks.push({ id: 't', title: 'd', day: 1, done: false, goalId: s.goals[1].id, stepId: x.id });
    s = carryOver(close(s).s, true); s = removeStep(s, x.id);
    expect(toggleTask(s, s.tasks.at(-1)!.id).done).toBe(true);
  });
});

describe('kolam', () => {
  it('is the same every time for a day, and different between days', () => {
    expect(kolam(48)).toBe(kolam(48));
    const all = new Set(Array.from({ length: 60 }, (_, d) => JSON.stringify(kolam(kolamSeed(1 + Math.floor(d / 30), (d % 30) + 1)).strands)));
    expect(all.size).toBeGreaterThanOrEqual(56);
  });
  it('never repeats a pattern within a season, including extra days', () => {
    for (let season = 1; season <= 12; season++) {
      const patterns = new Set<string>();
      for (let day = 1; day <= LAST_WAIT_DAY; day++) {
        const seed = kolamSeed(season, day);
        expect(kolamSeed(season, day)).toBe(seed);
        patterns.add(JSON.stringify(kolam(seed).strands));
      }
      expect(patterns.size, `season ${season}`).toBe(LAST_WAIT_DAY);
    }
    // Opening a season on a later day must make the same choices as playing through.
    const day17 = kolamSeed(3, 17);
    kolamSeed(1, 1);
    expect(kolamSeed(3, 17)).toBe(day17);
    expect(kolamSeed(3, 1)).toBe(3048);
  });
  it('is made of closed loops that never touch a dot', () => {
    for (let d = 1; d <= 60; d++) {
      const k = kolam(1000 + d * 37 + 11);
      const spans = strandSpans(k);
      expect(spans.at(-1)!.end).toBeCloseTo(1);
      let gap = 0, touch = 9;
      for (const s of k.strands) {
        expect(s[0]).toEqual(s.at(-1));
        for (let i = 1; i < s.length; i++) gap = Math.max(gap, Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]));
        for (const [x, y] of s) for (const [a, b] of k.dots) touch = Math.min(touch, Math.hypot(x - a, y - b));
      }
      expect(gap).toBeLessThan(0.12);
      expect(touch).toBeGreaterThan(0.03);
    }
  });
});
describe('field', () => {
  it('previews a full season on day 1', () => {
    const s = game().season;
    expect(fieldAfter(s, 0).plough).toBe(0);
    expect(fieldAfter(s, 7).planted).toBe(1);
    expect(fieldAfter(s, 28).gold).toBeGreaterThan(0.95);
    expect(fieldAfter(s, 30).cut).toBe(1);
  });
  it('a careless month grows a shorter crop', () => {
    let a = game(), b = game();
    for (let i = 0; i < 18; i++) { a = full(a).s; b = (i % 2 ? half(b) : full(b)).s; }
    expect(fieldAfter(b.season, 18).height).toBeLessThan(fieldAfter(a.season, 18).height);
  });
});
