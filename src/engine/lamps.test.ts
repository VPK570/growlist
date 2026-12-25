import { describe, expect, it } from 'vitest';
import { closeDay, newGame } from './engine';
import { dayRanges, lampRow } from './lamps';
import { DEFAULT_LOOK } from './look';
import type { GameState } from './types';

const game = () => newGame({ farmerName: 'T', look: DEFAULT_LOOK, goals: [{ title: 'G', steps: ['a', 'b', 'c'] }], habits: [{ title: 'Read', goal: false }], startDate: '2026-01-01' });
/** Closes `n` lists. The farm stands still on rest days, but the lists go on. */
const lists = (s: GameState, n: number, rest = false) => { for (let i = 0; i < n; i++) { if (rest) { s.season.tokens = 1; s.season.restPlanned = true; } s.season.lives = 7; s = closeDay(s, s.season.date).state; } return s; };
const states = (s: GameState) => lampRow(s.habits[0], s.season).lamps.map((l) => l.state);

describe('habit lamps', () => {
  it('has 30, with today open and the rest ahead', () => {
    const s = game();
    expect(states(s)).toEqual(['today', ...Array(29).fill('ahead')]);
    s.habits[0].done['1:1'] = true;
    const row = lampRow(s.habits[0], s.season);
    expect(row).toMatchObject({ done: 1, days: 1, missed: [] });
    expect(row.lamps[0]).toEqual({ day: 1, state: 'lit', open: true });
  });
  it('shows done and missed days apart', () => {
    const s = lists(game(), 4); s.habits[0].done = { '1:1': true, '1:3': true };
    expect(states(s).slice(0, 6)).toEqual(['lit', 'empty', 'lit', 'empty', 'today', 'ahead']);
    expect(lampRow(s.habits[0], s.season)).toMatchObject({ done: 2, days: 5, missed: [2, 4] });
  });
  it('days before the habit was added are not missed', () => {
    const s = lists(game(), 4); s.habits[0].createdKey = '1:4';
    expect(states(s).slice(0, 6)).toEqual(['before', 'before', 'before', 'empty', 'today', 'ahead']);
    expect(lampRow(s.habits[0], s.season)).toMatchObject({ days: 2, missed: [4] });
    s.season.n = 2; expect(lampRow(s.habits[0], s.season).days).toBe(5);
  });
  it('moves along when rest days take the season past 30 lists', () => {
    const s = lists(lists(game(), 5, true), 28); s.habits[0].done = { '1:1': true, '1:34': true };
    const { lamps, done, days } = lampRow(s.habits[0], s.season);
    expect(s.season.day).toBe(29);
    expect(lamps).toHaveLength(30);
    expect([lamps[0].day, lamps[29], done, days]).toEqual([5, { day: 34, state: 'lit', open: true }, 2, 34]);
  });
  it('writes days as ranges', () => expect(dayRanges([2, 4, 5, 6, 9])).toBe('2, 4 to 6, 9'));
});
