import { describe, expect, it } from 'vitest';
import { closeDay, newGame, pause, settle, type CloseReport } from './engine';
import v1 from './fixtures/v1.json';
import { addNews, morning, morningDue, openSeen, placePanel, tour } from './paatti';
import type { GameState, Look } from './types';

const DATE = '2026-01-05';
const farm = (day = 4, goals = 1): GameState => {
  const g = newGame({ farmerName: 'Meena', look: (v1 as any).half.game.look as Look, goals: Array.from({ length: goals }, (_, i) => ({ title: `G${i}`, steps: ['a', 'b', 'c'] })), habits: [], startDate: DATE }, 0);
  g.season.day = day; for (let d = 1; d < day; d++) g.season.jobs[d] = { credit: 1, cap: 1 }; return g;
};
const tasks = (g: GameState, done: number, total: number, goalId?: string) => { g.tasks = Array.from({ length: total }, (_, i) => ({ id: `t${i}`, title: `T${i}`, done: i < done, day: 1, ...(goalId ? { goalId } : {}) })); return g; };
const says = (g: GameState, news: CloseReport[] = [], today = DATE) => morning(g, news, today, 8).lines;

describe('the morning', () => {
  it('greets by the hour, and by name when there is one', () => {
    expect([1, 8, 14, 20].map((h) => morning(farm(), [], DATE, h).title)).toEqual(['A new day, Meena', 'Good morning, Meena', 'Good afternoon, Meena', 'Good evening, Meena']);
    expect(morning({ ...farm(), farmerName: undefined }, [], DATE, 8).title).toBe('Good morning'); expect(morning({ ...farm(), farmerName: '' }, [], DATE, 8).title).toBe('Good morning');
  });
  it('says the day’s job and the fertilizer count', () => {
    const g = farm(2); g.season.goalDays = 1; expect(says(g)).toEqual(['Day 2: Sow the nursery. Your tasks will get it done.', '4 days left for fertilizer (1/3 days worked on your goal).']);
  });
  it('counts work on any of several goals', () => { expect(says(farm(2, 3))[1]).toBe('4 days left for fertilizer (0/3 days worked on your goal). Work on any of your goals counts.'); });
  it('fertilizer today, with and without a bag', () => {
    expect(says(farm(6))[1]).toBe('Fertilizer is due today (0/3 days worked on your goal). The shop has a bag for 60 points.');
    expect(says({ ...farm(6), bags: 1 })[1]).toBe('Fertilizer is due today (1 bag in store). It gets used by itself tonight.');
    const g = farm(6); g.season.goalDays = 2; expect(says(g)[1]).toContain('Work on your goal today and a free bag comes tonight');
    // That promise has to be true: the bag comes before the crop is fed.
    tasks(g, 1, 1, g.goals[0].id); expect(says(g)[1]).toContain('You’ve earned a free bag'); expect(closeDay(g, DATE).report).toMatchObject({ bagEarned: true, bagUsed: true, noBag: false });
  });
  it('a bag in store, a day or more ahead', () => { expect(says({ ...farm(8), bags: 2 })[1]).toBe('4 days left for fertilizer (2 bags in store).'); });
  it('after day 24 there is nothing left to feed', () => { expect(says(farm(25))[1]).toBe('The crop has had all its fertilizer days for this season.'); });
  it('harvest day, and a ripe crop that waits', () => {
    expect(says(farm(30))[0]).toMatch(/^Day 30: Harvest\. This is the day/); expect(says(farm(31))[0]).toContain('at least half');
    expect(closeDay(tasks(farm(31), 1, 2), DATE).report!.harvested).toBe(true);
  });
  it('earlier jobs that still wait', () => {
    const g = farm(4); g.season.jobs[1].credit = 0; expect(says(g)[1]).toBe('“Plough the land” is still waiting. A day of work takes care of that too.');
    g.season.jobs[2].credit = 0; expect(says(g)[1]).toBe('2 earlier jobs are still waiting, starting with “Plough the land”. A day of work takes care of them too.');
  });
  it('a pause and a rest day ask for nothing', () => {
    const p = pause(farm(5), DATE, 3, 'x'); expect(says(p)).toEqual(['The farm is paused until Thursday, 8 January. Take all the time you need.', 'Day 5 will be waiting for you: flood the field.', 'The fertilizer count waits too. 1 day left for fertilizer (0/3 days worked on your goal).']);
    const r = farm(5); r.season.restPlanned = true; r.season.tokens = 1; expect(says(r)[0]).toContain('Today is a rest day');
  });
  it('one day that closed, and what is left of it', () => {
    const a = settle(tasks(farm(4), 4, 4), '2026-01-06'); expect(says(a.state, a.reports, '2026-01-06')[0]).toBe('Yesterday closed at midnight. “Build the bunds” is done. You earned 40 points.');
    const b = settle(tasks(farm(4), 1, 3), '2026-01-06'), t = says(b.state, b.reports, '2026-01-06'); expect(t[0]).toContain('33% done'); expect(t).toContain('You have 6 of 7 lives.'); expect(t.at(-1)).toBe('2 tasks from yesterday can still join today’s list, if you want them.');
  });
  it('several days away, without a word of blame', () => {
    const { state, reports } = settle(farm(4), '2026-01-09'), t = says(state, reports, '2026-01-09');
    expect(t[0]).toBe('4 quiet days went by while you were away. It’s good to see you.'); expect(t).toContain('You have 3 of 7 lives.'); expect(t.join(' ')).toContain('pests got into a few patches'); expect(t.join(' ')).not.toMatch(/miss|fail|lost a life|should have/i);
  });
  it('is due once a day, and only for the open list', () => {
    const g = farm(); expect(morningDue(g, {}, DATE)).toBe(true); expect(morningDue(g, { morning: DATE }, DATE)).toBe(false); expect(morningDue(g, {}, '2026-01-06')).toBe(false);
    g.season.status = 'harvested'; expect(morningDue(g, {}, DATE)).toBe(false);
  });
  it('every day of a season has something to say', () => { for (let d = 1; d <= 33; d++) for (const x of says(farm(d))) expect(x).toMatch(/^[^ ].*[.]$/); });
});

describe('what she remembers', () => {
  it('reads back what was stored and drops the rest', () => {
    expect(openSeen(null)).toEqual({}); expect(openSeen('{broken')).toEqual({}); expect(openSeen('null')).toEqual({}); expect(openSeen('{"morning":5,"tour":{"at":-1,"on":"x"},"news":[{}]}')).toEqual({ news: [] });
    expect(openSeen(JSON.stringify({ morning: DATE, tour: { at: 2, on: DATE } }))).toEqual({ morning: DATE, tour: { at: 2, on: DATE } });
  });
  it('keeps each closed day once', () => { const { reports } = settle(farm(), '2026-01-07'); expect(addNews(reports.slice(0, 1), reports)).toHaveLength(2); expect(addNews(undefined, reports)).toHaveLength(2); });
});

describe('the tour', () => {
  it('welcomes by name and ends at the field for tasks', () => {
    const t = tour(farm(1), DATE); expect(t[0].title).toBe('Vanakkam, Meena!'); expect(t.flatMap((x) => x.at)).toEqual(['today', 'habits', 'goals', 'kolams', 'farm', 'shop', 'lives', 'pause', 'focus', 'add']);
    expect(t.at(-1)).toMatchObject({ title: 'The field needs ploughing', tab: 'today' }); expect(tour({ ...farm(12), farmerName: undefined }, DATE)[0].title).toBe('Vanakkam!');
    expect(tour(farm(12), DATE).at(-1)!.text).toContain('feed the shoots'); expect(tour(pause(farm(5), DATE, 3, 'x'), DATE).at(-1)!.title).toBe('No hurry today');
  });
});

describe('her panel', () => {
  const hides = (t: { x: number; y: number; w: number; h: number }, p: { x: number; y: number }, w: number, h: number) => p.x < t.x + t.w && t.x < p.x + w && p.y < t.y + t.h && t.y < p.y + h;
  it('never covers what it points at', () => {
    for (const [W, H, w, h] of [[1280, 800, 400, 220], [360, 740, 340, 260], [740, 360, 640, 110], [320, 480, 300, 300], [740, 360, 640, 400]]) for (let x = 0; x < W - 60; x += 40) for (let y = 0; y < H - 44; y += 20) {
      const t = { x, y, w: 60, h: 44 }, p = placePanel(t, { w, h }, { w: W, h: H }), tall = p.max ?? h;
      expect(hides(t, p, w, tall)).toBe(false); expect(p.x).toBeGreaterThanOrEqual(0); expect(p.y).toBeGreaterThanOrEqual(0); expect(p.x + w).toBeLessThanOrEqual(W); expect(p.y + tall).toBeLessThanOrEqual(H);
    }
  });
  it('leaves the planner clear when there is room', () => { expect(placePanel({ x: 24, y: 24, w: 80, h: 42 }, { w: 400, h: 220 }, { w: 1280, h: 800 }, { x: 16, y: 16, w: 392, h: 700 })).toEqual({ x: 422, y: 24 }); });
});
