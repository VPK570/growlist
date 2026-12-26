import { describe, expect, it } from 'vitest';
import { balance, buy, canBuy, closeDay, goalProgress, harvestPoints, kolamSeed, newGame, seasonYield, setStep, toggleTask, uid } from './engine';
import { LAST_WAIT_DAY, RICE } from './plan';
import type { GameState } from './types';

const look = { skin: 0, hair: 0, hairColour: 0, outfit: 0, outfitColour: 0, extra: 0 };
const game = () => newGame({ farmName: 'T', look, goalTitle: 'G', steps: ['a', 'b', 'c'], habits: [], startDate: '2026-01-01' });

/** Plays one day with d of n tasks done. */
function play(s: GameState, d: number, n: number, goal = false) {
  s = structuredClone(s);
  s.tasks = s.tasks.filter((t) => t.day !== s.season.day);
  for (let i = 0; i < n; i++) s.tasks.push({ id: uid(), title: `t${i}`, day: s.season.day, done: i < d, goal: goal && i === 0 });
  const r = closeDay(s, s.season.day);
  return { s: r.state, r: r.report! };
}
const full = (s: GameState, goal = false) => play(s, 2, 2, goal);
const half = (s: GameState) => play(s, 2, 3);
const miss = (s: GameState) => play(s, 0, 2);
const run = (days: number, goal = false) => { let s = game(); for (let i = 0; i < days; i++) s = full(s, goal).s; return s; };

describe('crop plan', () => {
  it('matches the design: 30 days, 8 waterings, 4 fertilizer days, 5 milestones', () => {
    expect(RICE.map((r) => r.day)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(RICE.filter((r) => r.type === 'water').map((r) => r.day)).toEqual([5, 8, 11, 14, 17, 20, 23, 26]);
    expect(RICE.filter((r) => r.type === 'fertilizer').map((r) => r.day)).toEqual([6, 10, 13, 21]);
    expect(RICE.filter((r) => r.type === 'milestone').map((r) => r.day)).toEqual([1, 2, 3, 7, 30]);
  });
});

describe('balance from the design doc', () => {
  it('perfect season with daily goal work ends on 1,000 before harvest', () => {
    const s = run(30, true);
    expect(balance(s) - s.season.harvest!.points).toBe(1000);
    expect(s.season.harvest!.yield).toBe(1);
  });
  it('perfect season with no goal work ends on 610 after buying 4 bags', () => {
    let s = game();
    for (let d = 1; d <= 30; d++) {
      if ([6, 10, 13, 21].includes(d)) s = buy(s, 'fertilizer');
      s = full(s).s;
    }
    expect(balance(s) - s.season.harvest!.points).toBe(610);
    expect(s.season.harvest!.yield).toBe(1);
  });
  it('harvest example: 90% yield and 80% goal gives 405', () => expect(harvestPoints(0.9, 0.8)).toBe(405));
});

describe('closing a day', () => {
  it('settles exactly once', () => {
    const { s } = full(game());
    const again = closeDay(s, 1);
    expect(again.report).toBeNull();
    expect(again.state).toBe(s);
  });
  it('does not change the state it was given', () => {
    const g = game(); const before = JSON.stringify(g);
    full(g); closeDay(g, 1);
    expect(JSON.stringify(g)).toBe(before);
  });
  it('an empty day is a miss, but costs no life before day 3', () => {
    let s = play(game(), 0, 0).s;
    expect(s.season.results[0].outcome).toBe('missed');
    s = miss(s).s;
    expect(s.season.lives).toBe(3);
    s = miss(s).s;
    expect(s.season.lives).toBe(2);
    expect(s.season.attacks.pests).toBe(true);
  });
  it('a half day is finished by a full day after it', () => {
    let s = half(game()).s;
    expect(s.season.jobs[1].credit).toBe(0.5);
    expect(s.tasks.filter((t) => t.day === 2 && t.carried)).toHaveLength(1);
    const r = full(s);
    expect(r.r.finished).toBe(1);
    expect(r.s.season.jobs[1].credit).toBe(1);
  });
  it('a farmhand finishes a half job for 30 points', () => {
    let s = half(game()).s;
    const before = balance(s);
    s = buy(s, 'farmhand');
    expect(balance(s)).toBe(before - 30);
    expect(s.season.jobs[1].credit).toBe(1);
    expect(canBuy(s, 'farmhand').ok).toBe(false);
  });
  it('a second half day in a row counts as missed', () => {
    let s = run(3); s = half(s).s;
    const r = half(s);
    expect(r.r.result.outcome).toBe('missed');
    expect(r.r.result.secondHalf).toBe(true);
    expect(r.s.season.lives).toBe(2);
  });
  it('late milestones are done on the next full day at half credit', () => {
    let s = miss(game()).s;
    const r = full(s);
    expect(r.r.jobsDone).toEqual([{ day: 1, credit: 0.5 }, { day: 2, credit: 1 }]);
  });
  it('fertilizer day with no bag is worth half and cannot be finished later', () => {
    let s = run(5);
    const r = full(s);
    expect(r.r.noBag).toBe(true);
    expect(r.s.season.jobs[6]).toMatchObject({ credit: 0.5, cap: 0.5 });
  });
  it('daily goal work delivers every bag before it is needed', () => {
    const s = run(30, true);
    for (const d of [6, 10, 13, 21]) expect(s.season.jobs[d].credit).toBe(1);
  });
});

describe('streaks, rest and lives', () => {
  it('six full days give 30 points and one token, stored up to 2', () => {
    expect(run(6).season.tokens).toBe(1);
    expect(run(18).season.tokens).toBe(2);
  });
  it('a token is used before a life, and the job is still done', () => {
    const r = miss(run(6));
    expect(r.r.result.outcome).toBe('rest');
    expect(r.r.result.points).toBe(0);
    expect(r.s.season).toMatchObject({ lives: 3, tokens: 0 });
    expect(r.s.season.jobs[7].credit).toBe(1);
  });
  it('a rest day pauses the streak instead of resetting it', () => {
    let s = run(8); expect(s.season.streak).toBe(2);
    s = miss(s).s; expect(s.season.streak).toBe(2);
  });
  it('a planned rest is not spent if every task gets done', () => {
    const s = run(6); s.season.restPlanned = true;
    const r = full(s);
    expect(r.r.result.outcome).toBe('full');
    expect(r.s.season.tokens).toBe(1);
  });
  it('three misses: pests, drought, flood', () => {
    let s = run(3);
    let r = miss(s); expect(r.r.attack).toBe('pests');
    r = miss(r.s); expect(r.r.attack).toBe('drought');
    r = miss(r.s); expect(r.r.attack).toBe('flood');
    expect(r.s.season.status).toBe('dead');
    expect(balance(r.s)).toBe(160);
  });
  it('jobs count half until an attack is fixed', () => {
    let s = miss(run(3)).s;
    expect(full(s).s.season.jobs[5].credit).toBe(0.5);
    s = buy(s, 'pesticide');
    expect(full(s).s.season.jobs[5].credit).toBe(1);
  });
});

describe('harvest and goal', () => {
  it('waits up to 3 extra days, then cuts the crop anyway', () => {
    let s = run(29); s.season.tokens = 0;
    s = miss(s).s;
    expect(s.season).toMatchObject({ status: 'growing', day: 31, lives: 2 });
    expect(full(s).s.season.status).toBe('harvested');
    s = miss(s).s; s = miss(s).s;
    expect(s.season.lives).toBe(2);
    s = miss(s).s;
    expect(s.season.status).toBe('harvested');
    expect(s.season.jobs[30].credit).toBe(0);
  });
  it('pays 150 once and locks progress when the goal is finished early', () => {
    let s = game();
    for (const st of s.goal.steps) s = setStep(s, st.id, true).state;
    expect(balance(s)).toBe(250);
    s.goal.steps.push({ id: 'x', title: 'more', done: false, stretch: true });
    expect(goalProgress(s.goal)).toBe(1);
    s = setStep(s, s.goal.steps[0].id, false).state;
    s = setStep(s, s.goal.steps[0].id, true).state;
    expect(balance(s)).toBe(250);
  });
  it('ticking a step in Today ticks it in Goals', () => {
    let s = game();
    s.tasks.push({ id: 't', title: 'a', day: 1, done: false, goal: true, stepId: s.goal.steps[0].id });
    s = toggleTask(s, 't').state;
    expect(s.goal.steps[0].done).toBe(true);
    expect(s.tasks[0].done).toBe(true);
  });
  it('yield counts half jobs as half', () => {
    const s = half(run(4)).s;
    expect(seasonYield(s.season)).toBeCloseTo(4.5 / 30);
  });
});

import { kolam, strandSpans } from './kolam';
import { fieldAfter } from './params';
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
