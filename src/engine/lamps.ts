import { isHabitDone, listDay } from './engine';
import { SEASON_DAYS } from './plan';
import type { Habit, Season } from './types';

/** `before` is a day from before the habit was added, and `today` is the open day while it is not done yet. */
export type LampState = 'lit' | 'empty' | 'today' | 'ahead' | 'before';
export interface LampRow {
  /** Always 30 of them. `day` is the list day. */
  lamps: { day: number; state: LampState; open: boolean }[];
  /** Days it was done this season, out of the days it has been on the list. */
  done: number; days: number;
  /** Closed days without it, over the whole season. */
  missed: number[];
}

/**
 * A habit's season as 30 lamps, one for each daily list.
 * Rest days and a late harvest can make a season longer than 30 lists. The row then moves along and shows the latest 30.
 */
export function lampRow(h: Habit, season: Season): LampRow {
  const list = listDay(season), growing = season.status === 'growing';
  const [n, day] = h.createdKey.split(':').map(Number);
  const since = n === season.n && day ? Math.min(day, list) : 1;
  const state = (d: number): LampState => isHabitDone(h, season, d) ? 'lit' : d > list ? 'ahead' : d < since ? 'before' : d === list && growing ? 'today' : 'empty';
  const from = Math.max(1, list - SEASON_DAYS + 1);
  const past = Array.from({ length: list }, (_, i) => ({ day: i + 1, state: state(i + 1) }));
  return {
    lamps: Array.from({ length: SEASON_DAYS }, (_, i) => ({ day: from + i, state: state(from + i), open: growing && from + i === list })),
    done: past.filter((x) => x.state === 'lit').length, days: past.filter((x) => x.state !== 'before').length,
    missed: past.filter((x) => x.state === 'empty').map((x) => x.day),
  };
}

/** Days as short text: 2, 4 to 6, 9. */
export function dayRanges(days: number[]): string {
  const out: [number, number][] = [];
  for (const d of days) { const last = out.at(-1); if (last && last[1] === d - 1) last[1] = d; else out.push([d, d]); }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`)).join(', ');
}
