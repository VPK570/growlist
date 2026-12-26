import { addDays } from './dates';
import { refresh, RULES } from './engine';
import { migrateLook } from './look';
import type { GameState, Look, Season } from './types';

type Any = Record<string, any>;
const LISTS = ['tasks', 'habits', 'ledger', 'owned', 'kolams', 'focus', 'past', 'badges', 'weekGoals'];

/** The one place where a saved farmer passes through, for every save of every version. */
const openLook = (look: unknown): Look => migrateLook(look);

const goalsOf = (x: Any): Any[] => (x.v < 3 ? [x.goal] : Array.isArray(x.goals) ? x.goals : []);
function readable(x: Any | null | undefined): x is Any {
  return !!x && typeof x === 'object' && [1, 2, 3].includes(x.v) && !!x.season && typeof x.season.day === 'number' && typeof x.season.n === 'number'
    && !!x.season.jobs && Array.isArray(x.season.results) && goalsOf(x).length > 0 && goalsOf(x).every((g) => !!g && Array.isArray(g.steps) && (x.v < 3 || typeof g.id === 'string')) && LISTS.every((k) => Array.isArray(x[k]))
    && (x.v === 1 || /^\d{4}-\d\d-\d\d$/.test(x.season.date));
}

/**
 * Turns a version 1 save into a version 2 one. Pure.
 *
 * Version 1 days closed with a button, so the open day can be older than today.
 * It becomes today's list, which means nobody loses lives for the days between.
 */
function fromV1(old: Any, today: string): Any {
  const g = structuredClone(old) as Any, se = g.season as Any;
  const growing = se.status === 'growing';
  const paused = growing && typeof se.pausedUntil === 'string' && se.pausedUntil > today;

  // In version 1 every closed day was a farm day, so list days and farm days have the same numbers so far.
  const half = se.pendingHalf as number | undefined, job = half ? se.jobs[half] : undefined;
  const carried = g.tasks.filter((t: Any) => t.day === se.day && t.carried).length;
  const season: Season = {
    n: se.n, crop: 'rice', startDate: se.startDate,
    date: !growing ? se.results.at(-1)?.date ?? addDays(se.startDate, se.day - 1) : paused ? se.pausedUntil : today,
    day: se.day,
    // Lives already lost stay lost, out of 7 now instead of 3.
    lives: se.status === 'dead' ? 0 : Math.max(1, RULES.lives - Math.max(0, 3 - se.lives)),
    streak: Math.min(se.streak ?? 0, RULES.streakDays - 1), tokens: Math.min(se.tokens ?? 0, RULES.maxTokens),
    // Version 1 counted all goal days and gave a bag for every 4.
    goalDays: Math.min((se.goalDays ?? 0) % 4, RULES.bagEvery - 1),
    // Droughts are gone, and pests now come from missed fertilizer, so old attacks end here.
    attacks: { pests: false },
    status: se.status, jobs: se.jobs, results: se.results,
    ...(growing && half && job && job.credit < job.cap ? { leftover: { day: half, base: job.credit, tasks: carried, choice: 'added' as const } } : {}),
    ...(se.restPlanned ? { restPlanned: true } : {}),
    ...(se.harvest ? { harvest: se.harvest } : {}),
    ...(se.pauseUsed ? { pauseUsed: true } : {}),
    ...(se.pausedUntil ? { pausedUntil: se.pausedUntil } : {}),
  };
  // Tasks carried from yesterday only finish yesterday's job. With no job left to finish, they are ordinary tasks for today.
  if (!season.leftover) for (const t of g.tasks) if (t.day === se.day) delete t.carried;
  for (const x of g.goal.steps) if (x.done && x.doneDay) x.doneList = x.doneDay;
  g.v = 2;
  g.season = season;
  return g;
}

/**
 * Version 3 has a list of goals, and the farmer has a name instead of the farm. Pure.
 *
 * A farm name is not a person's name, so it is put aside and the farmer's name is asked for.
 */
function fromV2(old: Any): GameState {
  const { goal, farmName, ...g } = structuredClone(old) as Any, id = `goal-${g.season.n}`;
  for (const t of g.tasks) {
    if (t.goal || t.stepId) t.goalId = id;
    delete t.goal;
  }
  return { ...g, v: 3, goals: [{ ...goal, id }], ...(farmName ? { oldFarmName: farmName } : {}) } as GameState;
}

/** Opens a farm from any version, or returns null when it is not one. Never changes what it is given. */
export function migrate(raw: unknown, today: string): GameState | null {
  try {
    if (!readable(raw as Any)) return null;
    const x = raw as Any;
    const g = x.v === 3 ? structuredClone(x) as GameState : fromV2(x.v === 1 ? fromV1(x, today) : x);
    g.look = openLook(g.look);
    // Tasks already ticked on an open version 1 list are paid under the new rules, because the old full-day points are gone.
    return x.v === 1 ? refresh(g) : g;
  } catch { return null; }
}

/** Reads what the browser stored. `broken` means there was something and it could not be opened. */
export function openStored(raw: string | null, today: string): { game: GameState | null; settings: Record<string, unknown>; broken: boolean; migrated: boolean } {
  if (!raw) return { game: null, settings: {}, broken: false, migrated: false };
  try {
    const d = JSON.parse(raw) as Any;
    // Days always close at midnight now, so these two choices are gone.
    const { auto: _auto, endsAt: _endsAt, ...settings } = (d.settings ?? {}) as Any;
    const game = d.game ? migrate(d.game, today) : null;
    return { game, settings, broken: !!d.game && !game, migrated: !!game && d.game.v !== game.v };
  } catch { return { game: null, settings: {}, broken: true, migrated: false }; }
}

/** Opens a backup file. Its open day becomes today, so the time since the backup was made costs nothing. */
export function openBackup(file: string, today: string): GameState | null {
  try {
    const d = JSON.parse(file) as Any;
    const g = migrate(d?.game ?? d, today);
    if (g && g.season.status === 'growing') g.season.date = g.season.pausedUntil && g.season.pausedUntil > today ? g.season.pausedUntil : today;
    return g;
  } catch { return null; }
}
