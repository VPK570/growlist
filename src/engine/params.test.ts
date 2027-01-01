import { describe, expect, it } from 'vitest';
import { closedDays, newSeason } from './engine';
import { fieldAfter, fieldText, jobParam, wellDug, wellSoon } from './params';
import { RICE } from './plan';
import type { CropDay, DayResult, JobRecord, Season } from './types';

/** A season with `credits` for its closed days. Days that are not listed were done in full. */
function season(closed: number, credits: Record<number, number | JobRecord> = {}): Season {
  const s = newSeason(1, '2026-01-01');
  for (let d = 1; d <= closed; d++) {
    const c = credits[d] ?? 1;
    s.jobs[d] = typeof c === 'number' ? { credit: c, cap: 1, ...(c && c < 1 ? { why: 'partial' as const } : {}) } : c;
    s.results.push({ day: d, outcome: 'full', done: 1, total: 1, goalWork: false, points: 0, date: '' } as DayResult);
  }
  s.day = closed + 1;
  return s;
}

/** The plan from before issue 22, with the same jobs on other days. Nothing here may depend on fixed day numbers. */
const moved: [number, number][] = [[12, 10], [18, 13], [24, 21]];
const EARLIER: CropDay[] = RICE.map((j) => {
  const from = moved.find(([, to]) => to === j.day)?.[0] ?? moved.find(([f]) => f === j.day)?.[1];
  return from ? { ...RICE[from - 1], day: j.day } : j;
});

for (const [name, plan] of [['the current plan', RICE], ['the plan before issue 22', EARLIER]] as const) {
  describe(`farm jobs in ${name}`, () => {
    it('has the fertilizer days that it should', () => {
      expect(plan.filter((j) => j.type === 'fertilizer').map((j) => j.day)).toEqual(plan === RICE ? [6, 12, 18, 24] : [6, 10, 13, 21]);
    });
    for (const job of plan) it(`day ${job.day}, ${job.job}: every share shows, and stays after the day closes`, () => {
      const k = jobParam(job, plan), s = season(job.day - 1), done = (x: number) => (k === 'birds' ? 1 - x : x);
      for (let tasks = 1; tasks <= 7; tasks++) for (let i = 0; i <= tasks; i++) {
        expect(done(fieldAfter(s, job.day - 1, i / tasks, plan)[k])).toBeCloseTo(i / tasks);
      }
      for (const x of [0, 0.25, 0.5, 0.75, 1]) {
        const after = season(job.day, { [job.day]: x });
        if (job.day === 30) { if (!x) continue; after.status = 'harvested'; }
        // A day of work leaves a whole well, and not three quarters of one
        expect(done(fieldAfter(after, job.day, 0, plan)[k])).toBeCloseTo(job.action === 'dig' && x >= 0.75 ? 1 : x);
      }
    });
    it('closing a day keeps the share that was already on the field', () => {
      for (const job of plan.slice(0, 29)) {
        const k = jobParam(job, plan);
        expect(fieldAfter(season(job.day, { [job.day]: 0.5 }), job.day, 0, plan)[k]).toBeCloseTo(fieldAfter(season(job.day - 1), job.day - 1, 0.5, plan)[k]);
      }
    });
    it('only makes numbers a shader can use', () => {
      for (let d = 0; d <= 30; d++) for (const live of [0, 0.4, 1]) for (const c of [0, 0.3, 1]) {
        const s = season(d, Object.fromEntries(plan.map((j) => [j.day, c])));
        for (const [k, v] of Object.entries(fieldAfter(s, d, live, plan))) { expect(Number.isFinite(v), `${k} on day ${d}`).toBe(true); expect(v).toBeGreaterThanOrEqual(0); if (k !== 'sacks') expect(v, k).toBeLessThanOrEqual(1); }
      }
    });
  });
}

describe('unfinished work', () => {
  it('goes back when a task is unticked', () => {
    const s = season(0);
    expect(fieldAfter(s, 0, 0.5).plough).toBe(0.5);
    expect(fieldAfter(s, 0, 0.25).plough).toBe(0.25);
  });
  it('stays unfinished, and rice is not planted on unploughed land', () => {
    const s = season(28, { 1: 0.25, 9: 0.5, 16: 0.4 });
    const p = fieldAfter(s, 28);
    expect(p.plough).toBe(0.25);
    expect(p.planted).toBe(0.25);
    expect(p.traps).toBe(0.4);
    expect(fieldAfter(season(8, { 1: 0 }), 8).planted).toBe(0);
    expect(fieldAfter(season(8, { 2: 0 }), 8).planted).toBe(0);
  });
  it('leaves the older water where the latest watering did not reach', () => {
    const p = fieldAfter(season(8, { 8: 0.25 }), 8);
    expect(p.fill).toBe(0.25);
    expect(p.fresh).toBe(1);
    expect(p.stale).toBeCloseTo(0.3);
    expect(p.water).toBeCloseTo(0.25 + 0.75 * 0.3);
  });
  it('makes part of the crop weak, in step with the yield', () => {
    const half = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [i + 8, 0.5]));
    const good = fieldAfter(season(28), 28), poor = fieldAfter(season(28, half), 28);
    expect(good.thrive).toBe(1);
    expect(poor.thrive).toBeGreaterThan(0.5); expect(poor.thrive).toBeLessThan(0.65);
    expect(poor.height).toBeLessThan(good.height);
  });
  it('fills sacks as the rice is cut', () => {
    const s = season(29);
    expect(fieldAfter(s, 29, 0).sacks).toBe(0);
    expect(fieldAfter(s, 29, 1).sacks).toBeCloseTo(14);
    expect(fieldAfter(s, 29, 0.5).sacks).toBeLessThan(7);
    expect(fieldText(fieldAfter(s, 29, 0.5), 29)).toBe('50% of the rice is cut.');
  });
  it('keeps the harvest job open while the crop waits past day 30', () => {
    const s = season(31, { 30: 0, 31: 0 });
    expect(fieldAfter(s, 31, 0.5).cut).toBe(0.5);
  });
  it('does not count today in past days or in the preview', () => {
    const s = season(10, { 8: 0.5 });
    expect(closedDays(s)).toBe(10);
    expect(fieldAfter(s, 8, 0.1).fill).toBe(0.5);
    expect(fieldAfter(s, 11, 0.1).fill).toBe(1);
  });
});

describe('saves from before', () => {
  it('shows a late job as finished, with a thin crop', () => {
    const late: JobRecord = { credit: 0.5, cap: 0.5, why: 'late' };
    const p = fieldAfter(season(9, { 1: late, 7: late }), 9);
    expect(p.plough).toBe(1); expect(p.planted).toBe(1); expect(p.density).toBeLessThan(0.7);
  });
  it('shows a half job as half', () => {
    expect(fieldAfter(season(1, { 1: 0.5 }), 1).plough).toBe(0.5);
  });
  it('reads damage only when it is there', () => {
    const s = season(12);
    expect(fieldAfter(s, 12).damage).toBe(0);
    expect(fieldAfter({ ...s, damage: 0.5 }, 12).damage).toBe(0.5);
    expect(fieldText(fieldAfter({ ...s, damage: 0.5 }, 12), 12)).toContain('50% of the crop has died');
  });
});

describe('the well', () => {
  const dug = (closed: number, credits: Record<number, number | JobRecord> = {}, live = 0) => wellDug(fieldAfter(season(closed, credits), closed, live));
  it('is there once it is dug, and not on the days before', () => {
    expect([0, 1, 2].map((d) => dug(d))).toEqual([false, false, false]); expect(dug(2, {}, 0.75)).toBe(false); expect(dug(2, {}, 1)).toBe(true); expect(dug(3)).toBe(true); expect(dug(3, { 3: 0.75 })).toBe(true);
  });
  it('waits when the day was missed, and is there when it is dug late', () => {
    expect([3, 5, 12].map((d) => dug(d, { 3: 0 }))).toEqual([false, false, false]); expect(dug(5, { 3: { credit: 0.5, cap: 0.5, why: 'late' } })).toBe(true);
  });
  it('one that was only started is finished by the first watering from it', () => { expect(dug(6, { 3: 0.3 })).toBe(false); expect(dug(7, { 3: 0.3 })).toBe(true); });
  it('says when it will be there', () => { expect(wellSoon(1)).toContain('day 3'); expect(wellSoon(3)).toContain('today'); expect(wellSoon(6)).toContain('isn’t finished'); });
});
