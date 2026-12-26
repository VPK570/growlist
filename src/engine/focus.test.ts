import { describe, expect, it } from 'vitest';
import { clockText, finishRun, FOCUS, GRACE, holdsDay, isOver, minutesDone, newRun, openRun, pauseRun, reopen, resumeRun, spanText, timeLeft } from './focus';

const T = Date.UTC(2026, 11, 20, 12), MIN = 6e4, HOUR = 60 * MIN;
const run = (minutes = 25) => newRun({ place: 'pond', label: 'Read', minutes }, T);

describe('focus timer', () => {
  it('goes by the clock, so sleep does not stop it', () => {
    const r = run(); expect(timeLeft(r, T + 10 * MIN)).toBe(15 * MIN); expect(isOver(r, T + 24 * MIN)).toBe(false);
    expect(isOver(r, T + 3 * HOUR)).toBe(true); expect(timeLeft(r, T + 3 * HOUR)).toBe(0); expect(minutesDone(r, T + 3 * HOUR)).toBe(25);
  });
  it('a pause keeps the time that was left', () => {
    const p = pauseRun(run(), T + 10 * MIN); expect(timeLeft(p, T + 5 * HOUR)).toBe(15 * MIN); expect(isOver(p, T + 5 * HOUR)).toBe(false); expect(minutesDone(p, T + 5 * HOUR)).toBe(10);
    expect(resumeRun(p, T + 5 * HOUR).endsAt).toBe(T + 5 * HOUR + 15 * MIN);
  });
  it('lasts up to 2 hours, and never longer', () => { expect(FOCUS.max).toBe(120); expect(run(500).minutes).toBe(120); });
  it('a clock set back never shows more than the whole session', () => { expect(timeLeft(run(), T - HOUR)).toBe(25 * MIN); expect(minutesDone(run(), T - HOUR)).toBe(0); });
  it('holds the day while it runs and for a short while after', () => {
    const r = run(); expect(holdsDay(null, T)).toBe(false); expect(holdsDay(r, T + 20 * MIN)).toBe(true); expect(holdsDay(finishRun(r), r.endsAt + GRACE - 1)).toBe(true);
    expect(holdsDay(finishRun(r), r.endsAt + GRACE)).toBe(false); expect(holdsDay(r, r.endsAt + GRACE)).toBe(false); expect(holdsDay(pauseRun(r, T), T + 1)).toBe(false);
  });
  it('reads only real sessions', () => {
    const r = run(); expect(openRun(JSON.stringify(r))).toEqual(r);
    for (const x of [null, '', '{', '{}', '[]', '3', JSON.stringify({ ...r, place: 'moon' }), JSON.stringify({ ...r, endsAt: null }), JSON.stringify({ ...r, minutes: 1e9 })]) expect(openRun(x)).toBeNull();
  });
  it('comes back after a reload, or is written down', () => {
    const r = run(); expect(reopen(r, T + 5 * MIN)).toEqual({ show: r }); expect(reopen(r, T + 60 * MIN)).toEqual({ show: r });
    expect(reopen(r, T + 5 * HOUR)).toEqual({ show: null, minutes: 25 });
    const p = pauseRun(r, T + 10 * MIN); expect(reopen(p, T + 2 * HOUR)).toEqual({ show: p }); expect(reopen(p, T + 30 * HOUR)).toEqual({ show: null, minutes: 10 });
    expect(reopen(finishRun(r), T + 5 * HOUR)).toEqual({ show: null, minutes: 0 });
  });
  it('words', () => {
    expect([5, 60, 61, 90, 120].map(spanText)).toEqual(['5 minutes', '1 hour', '1 hour 1 minute', '1 hour 30 minutes', '2 hours']);
    expect([0, 61e3, 25 * MIN, 2 * HOUR].map(clockText)).toEqual(['0:00', '1:01', '25:00', '2:00:00']);
  });
});
