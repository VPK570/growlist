import { describe, expect, it } from 'vitest';
import { photoCaption } from './caption';
import { pause, newGame } from './engine';
import v1 from './fixtures/v1.json';
import { dueReminders, fertilizerCount, fertilizerLine } from './reminders';
import type { GameState, Look, Task } from './types';

const DATE = '2026-01-05';
const at = (h: number, m = 0, d = 5) => new Date(2026, 0, d, h, m);
const farm = (day = 4, tasks: [string, boolean, Partial<Task>?][] = []): GameState => {
  const g = newGame({ farmName: 'T', look: (v1 as any).half.game.look as Look, goalTitle: 'G', steps: ['a', 'b', 'c'], habits: [], startDate: DATE }, 0);
  g.season.day = day; g.tasks = tasks.map(([title, done, o], i) => ({ id: `t${i}`, title, done, day: 1, goal: false, ...o })); return g;
};
const kinds = (g: GameState, now: Date, shown = {}) => dueReminders(g, now, shown).map((r) => r.kind);

describe('reminders', () => {
  it('the farm job comes at 9, and a page opened later still shows it until noon', () => {
    const g = farm(); expect(kinds(g, at(8, 59))).toEqual([]); expect(kinds(g, at(9))).toEqual(['job']); expect(kinds(g, at(11, 59))).toEqual(['job']); expect(kinds(g, at(12))).toEqual([]);
    expect(dueReminders(g, at(9), {})[0].title).toBe('Day 4: Build the bunds.');
  });
  it('open tasks come at 8 in the evening, and not when none are open', () => {
    const g = farm(4, [['Read', false], ['Run', true], ['Old', false, { day: 9 }]]); expect(kinds(g, at(19, 59))).toEqual([]);
    expect(dueReminders(g, at(20), {})).toEqual([{ kind: 'open', title: '1 task still open', body: 'Read. There’s time until midnight.' }]);
    expect(kinds(farm(4, [['Read', true]]), at(21))).toEqual([]); expect(kinds(farm(), at(21))).toEqual([]);
  });
  it('each is shown once a day', () => {
    const g = farm(5, [['Read', false]]); expect(kinds(g, at(9), { job: DATE })).toEqual(['fertilizer']); expect(kinds(g, at(9), { job: DATE, fertilizer: DATE })).toEqual([]); expect(kinds(g, at(20), { open: '2026-01-04' })).toEqual(['open']);
  });
  it('fertilizer: only the farm day before, and only when a bag is missing', () => {
    for (const d of [5, 11, 17, 23]) expect(kinds(farm(d), at(15))).toEqual(['fertilizer']);
    for (const d of [4, 6, 12, 24, 30]) expect(kinds(farm(d), at(15))).toEqual([]);
    expect(kinds({ ...farm(5), bags: 1 }, at(15))).toEqual([]);
    const soon = farm(5); soon.season.goalDays = 2; expect(dueReminders(soon, at(15), {})[0].body).toContain('goal today');
    const earned = farm(5, [['Step', true, { goal: true }]]); earned.season.goalDays = 2; expect(kinds(earned, at(15))).toEqual([]);
  });
  it('a planned rest day moves everything on, so nothing is said about tomorrow', () => { const g = farm(5); g.season.restPlanned = true; expect(kinds(g, at(9))).toEqual([]); });
  it('is quiet during a pause, after the season, and while the last day is still open', () => {
    const g = farm(5, [['Read', false]]), p = pause(g, DATE, 3, 'Travel');
    for (const d of [5, 6, 7]) for (const h of [9, 20]) expect(kinds(p, at(h, 0, d))).toEqual([]);
    expect(kinds(p, at(9, 0, 8))).toEqual(['job', 'fertilizer']);
    expect(kinds(g, at(9, 0, 6))).toEqual([]);
    g.season.status = 'harvested'; expect(kinds(g, at(9))).toEqual([]);
  });
  it('counts towards the next bag', () => {
    const g = farm(2); g.season.goalDays = 1; expect(fertilizerLine(g)).toBe('4 days left for fertilizer (1/3 days worked on your goal)');
    expect(fertilizerLine({ ...g, bags: 1 })).toBe('4 days left for fertilizer (1 bag in store)'); expect(fertilizerLine(farm(6))).toMatch(/^Fertilizer is due today/); expect(fertilizerCount(farm(25))).toBeNull();
  });
});

describe('photo caption', () => {
  it('counts today’s own tasks', () => {
    expect(photoCaption(farm(4, [['a', true], ['b', true], ['c', false], ['d', false]]))).toBe('2/4 tasks completed');
    expect(photoCaption(farm(4, [['a', true]]))).toBe('1/1 task completed'); expect(photoCaption(farm(4, [['a', false], ['b', false]]))).toBe('0/2 tasks completed');
    expect(photoCaption(farm(4, [['a', true], ['yesterday', false, { carried: true }], ['old', true, { extra: true }], ['other day', true, { day: 7 }]]))).toBe('1/1 task completed');
  });
  it('has kind words when there is nothing to count', () => {
    expect(photoCaption(farm())).toBe('A quiet day on the farm'); const g = farm(30, [['a', true]]); g.season.status = 'harvested'; expect(photoCaption(g)).toBe('Season 1 is harvested');
  });
});
