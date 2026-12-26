import { addDays, addMonth } from './dates';
import { kolam } from './kolam';
import { jobFor, LAST_WAIT_DAY, PLANT_DAY, SEASON_DAYS } from './plan';
import { PLOTS, plantsOf, shopItem } from './shop';
import type { DayResult, GameState, Goal, GoalDraft, GoalStep, Habit, Look, Outcome, Season, ShopId, Task, PlantId, PlotId } from './types';

/** Numbers marked "suggested" are not settled yet and are meant to be easy to change. */
export const RULES = {
  start: 100, task: 10, goalTask: 15, streak: 30, streakDays: 6, harvest: 500,
  /** Shared between all of a season's goals, however many there are. */
  goalDone: 150,
  /** Suggested: the most goals in one month. */
  maxGoals: 7,
  /** Suggested: only the first tasks finished each day are paid. */
  paidTasks: 7,
  /** Percent of the day's own tasks for a day of work, and to keep a life. */
  work: 75, half: 50,
  lives: 7,
  /** Suggested: how many rest days can be saved, and whether one is used by itself to save a life. */
  maxTokens: 2, autoRest: true,
  /** Days of goal work for a free fertilizer bag. Habits do not affect the farm, so they are not goal work. */
  bagEvery: 3, habitGoalWork: false,
  /** The field in patches, and how many are lost each time the crop goes without fertilizer. All four times is half. */
  patches: 28, patchLoss: [3, 3, 4, 4],
  /** Suggested: share of the latest patches that pesticide saves. */
  pesticideSaves: 0.5,
  /** Share of a missed milestone that gets done on the next day of work, and the most a waiting harvest can reach. */
  late: 0.5,
  minSteps: 3, maxSteps: 10,
  /** Days of a pause that are free, and the price of a pause with 1 or 2 days more. */
  pauseFree: 3, pauseExtra: [100, 200],
};

let seq = 0;
export const uid = () => Date.now().toString(36) + (seq++).toString(36) + Math.floor(Math.random() * 1296).toString(36);

export const balance = (s: GameState) => s.ledger.reduce((a, e) => a + e.amount, 0);
export const dayKey = (season: number, day: number) => `${season}:${day}`;
/**
 * Three ways to count, and they differ as soon as someone rests or pauses:
 * - `season.day` is the farm day that is open. `closedDays` is how many farm days are over.
 * - `listDay` is the daily list that is open. It counts rest days too. Tasks, habits and kolams use it.
 * - `season.date` is the calendar date of the open list. Paused dates have no list.
 */
export const closedDays = (season: Season) => (season.status === 'growing' ? season.day - 1 : season.day);
export const listDay = (season: Season) => Math.max(1, season.results.length + (season.status === 'growing' ? 1 : 0));
/** How a farm day ended. A farm day can have rest days before it, so the last result is the one that closed it. */
export const resultOf = (season: Season, day: number) => (day <= closedDays(season) ? season.results.findLast((r) => r.day === day) : undefined);
export const isHabitDone = (h: Habit, s: Season, day = listDay(s)) => !!h.done[dayKey(s.n, day)];
export const weekOf = (day: number) => Math.min(4, Math.floor((day - 1) / 7) + 1);
/** What to call the farmer in a sentence. */
export const farmerOf = (s: GameState) => s.farmerName || 'Your farmer';
export const owns = (s: GameState, id: ShopId) => s.owned.includes(id);

export function goalProgress(g: Goal): number {
  if (g.completedDay) return 1;
  const base = g.steps.filter((x) => !x.stretch);
  return base.length ? base.filter((x) => x.done).length / base.length : 0;
}
/** Progress over all of the month's goals. Each goal counts the same, whatever its number of steps. */
export const goalsProgress = (s: GameState) => (s.goals.length ? s.goals.reduce((a, g) => a + goalProgress(g), 0) / s.goals.length : 0);
export const findGoal = (s: GameState, id: string | undefined) => (id ? s.goals.find((g) => g.id === id) : undefined);
export function findStep(s: GameState, stepId: string | undefined): { goal: Goal; step: GoalStep } | undefined {
  if (stepId) for (const goal of s.goals) { const step = goal.steps.find((x) => x.id === stepId); if (step) return { goal, step }; }
  return undefined;
}

const GOAL_DONE = 'Monthly goal done';
/** What is left of this season's shared goal points. Read from the ledger, so no order of adding, finishing and deleting goals can pay more. */
export const goalPointsLeft = (s: GameState) => Math.max(0, RULES.goalDone - s.ledger.reduce((a, e) => a + (e.season === s.season.n && e.reason === GOAL_DONE ? e.amount : 0), 0));
/** What finishing one more goal pays now: an equal part of what is left. The last open goal gets all of it, so the parts always add up. */
export const goalShare = (s: GameState) => { const open = s.goals.filter((g) => !g.completedDay).length; return open ? Math.round(goalPointsLeft(s) / open) : 0; };

/** Today's own tasks: the only thing that decides the day and its farm job. */
export const ownTasks = (s: GameState) => { const l = listDay(s.season); return s.tasks.filter((t) => t.day === l && !t.carried && !t.extra); };

/** Everything that decides today's result, in one place. */
export function dayTally(s: GameState) {
  const list = listDay(s.season);
  const own = ownTasks(s);
  const total = own.length;
  const done = own.filter((t) => t.done).length;
  const habits = s.habits.filter((h) => isHabitDone(h, s.season));
  const goalWork = s.tasks.some((t) => t.day === list && t.done && t.goalId)
    || s.goals.some((g) => g.steps.some((x) => x.done && x.doneList === list))
    || (RULES.habitGoalWork && habits.some((h) => h.goal));
  // The kolam is drawn by habits as well as tasks. It never touches the farm.
  const kTotal = total + s.habits.length, kDone = done + habits.length;
  return { total, done, goalWork, frac: total ? done / total : 0, kolam: { total: kTotal, done: kDone, frac: kTotal ? kDone / kTotal : 0 } };
}

/** What a day counts as. Whole numbers, so 75% is exactly 75%. */
export const gradeDay = (done: number, total: number): 'full' | 'half' | 'missed' =>
  !total || done * 100 < total * RULES.half ? 'missed' : done * 100 < total * RULES.work ? 'half' : 'full';

const waiting = (season: Season) => season.day > SEASON_DAYS;
const willRest = (s: GameState, grade: Outcome) => {
  const { season } = s;
  return season.tokens > 0 && grade !== 'full' && (!!season.restPlanned || (RULES.autoRest && grade === 'missed' && !waiting(season)));
};

/** Share of the open farm day's job done so far. Zero while a rest day holds the farm still. */
export function liveShare(s: GameState): number {
  const { season } = s;
  if (season.status !== 'growing') return 0;
  const { done, total, frac } = dayTally(s);
  if (season.restPlanned && willRest(s, gradeDay(done, total))) return 0;
  return waiting(season) ? Math.min(frac, RULES.late) : frac;
}

export const seasonYield = (season: Season) => {
  let sum = 0;
  for (let d = 1; d <= SEASON_DAYS; d++) sum += season.jobs[d]?.credit ?? 0;
  return (sum / SEASON_DAYS) * (1 - (season.damage ?? 0));
};
/** Damage as whole patches of the field. */
export const patchesLost = (season: Season) => Math.round((season.damage ?? 0) * RULES.patches);
export const harvestPoints = (yieldFrac: number, goalFrac: number) => Math.round(RULES.harvest * yieldFrac * (0.5 + 0.5 * goalFrac));

export const waitingMilestones = (season: Season) => {
  const out: number[] = [];
  for (let d = 1; d < Math.min(season.day, SEASON_DAYS + 1); d++) {
    if (jobFor(d).type === 'milestone' && !(season.jobs[d]?.credit > 0)) out.push(d);
  }
  return out;
};

function earn(s: GameState, amount: number, reason: string, at: number, extra: { taskId?: string; list?: number } = {}) {
  s.ledger.push({ id: uid(), amount, reason, season: s.season.n, day: s.season.day, at, ...extra });
}
function badge(s: GameState, id: string) { if (!s.badges.includes(id)) s.badges.push(id); }

/**
 * Brings points and yesterday's job in line with what is ticked on the open list.
 * Works on the state it is given, and running it again changes nothing, so
 * ticking, unticking or deleting a task can never pay twice.
 */
export function refresh(s: GameState, at = Date.now()): GameState {
  const se = s.season;
  if (se.status !== 'growing') return s;
  const list = listDay(se);
  const paid = new Map(ownTasks(s).filter((t) => t.done).sort((a, b) => (a.doneAt ?? 0) - (b.doneAt ?? 0)).slice(0, RULES.paidTasks)
    .map((t) => [t.id, t.goalId ? { amount: RULES.goalTask, reason: 'Goal task' } : { amount: RULES.task, reason: 'Task' }]));
  s.ledger = s.ledger.filter((e) => {
    if (!e.taskId || e.season !== se.n || e.list !== list) return true;
    const p = paid.get(e.taskId);
    if (p?.amount !== e.amount) return false;
    paid.delete(e.taskId);
    return true;
  });
  for (const [taskId, p] of paid) earn(s, p.amount, p.reason, at, { taskId, list });

  const left = se.leftover, job = left && se.jobs[left.day];
  if (left && job && !left.held && left.tasks) {
    const done = s.tasks.filter((t) => t.day === list && t.carried && t.done).length;
    job.credit = done >= left.tasks ? job.cap : left.base + ((job.cap - left.base) * done) / left.tasks;
  }
  return s;
}

/** Yesterday's unfinished tasks, while they can still be added to today. */
export function carryChoices(s: GameState): Task[] {
  const { season } = s, left = season.leftover;
  if (season.status !== 'growing' || !left || left.choice) return [];
  const last = listDay(season) - 1;
  return s.tasks.filter((t) => t.day === last && !t.done && !t.carried && !t.extra);
}
/** Adds them to today, or leaves them. They finish yesterday's job and count for nothing else. */
export function carryOver(prev: GameState, yes: boolean, at = Date.now()): GameState {
  const tasks = carryChoices(prev);
  if (!tasks.length) return prev;
  const s = structuredClone(prev), left = s.season.leftover!;
  left.choice = yes ? 'added' : 'no';
  if (yes) for (const t of tasks) {
    const done = !!findStep(s, t.stepId)?.step.done;
    s.tasks.push({ ...t, id: uid(), day: listDay(s.season), done, ...(left.held ? {} : { carried: true }) });
  }
  return refresh(s, at);
}

export function newSeason(n: number, startDate: string): Season {
  return {
    n, crop: 'rice', startDate, date: startDate, day: 1, lives: RULES.lives, streak: 0, tokens: 0, goalDays: 0,
    attacks: { pests: false }, status: 'growing', jobs: {}, results: [],
  };
}

export interface Setup { farmerName: string; look: Look; goals: GoalDraft[]; habits: { title: string; goal: boolean }[]; startDate: string }

const newGoal = (d: GoalDraft): Goal => ({ id: uid(), title: d.title, steps: d.steps.map((title) => ({ id: uid(), title, done: false })) });

export function newGame(setup: Setup, at = Date.now()): GameState {
  const s: GameState = {
    v: 3, farmerName: setup.farmerName, look: setup.look, season: newSeason(1, setup.startDate),
    goals: setup.goals.map(newGoal),
    weekGoals: [], tasks: [], ledger: [], bags: 0, owned: [], kolams: [], focus: [], badges: [], past: [],
    habits: setup.habits.map((h) => ({ id: uid(), title: h.title, goal: h.goal, done: {}, createdKey: dayKey(1, 1) })),
  };
  earn(s, RULES.start, 'First season', at);
  return s;
}

/** Next season: points, land, bags, habits and kolams stay. Season counters restart. */
export function nextSeason(prev: GameState, goals: GoalDraft[], startDate: string): GameState {
  const s = structuredClone(prev);
  s.past.push({
    n: prev.season.n, status: prev.season.status, goal: prev.goals.map((g) => g.title).join(', '),
    yield: prev.season.harvest?.yield ?? 0, points: prev.season.harvest?.points ?? 0, endDate: prev.season.date,
  });
  s.season = newSeason(prev.season.n + 1, startDate);
  s.goals = goals.map(newGoal);
  s.weekGoals = [];
  s.tasks = [];
  if (owns(s, 'cattle')) s.bags += 1;
  return s;
}

export interface CloseReport {
  result: DayResult;
  /** Jobs that happened on this day, oldest first. */
  jobsDone: { day: number; credit: number }[];
  /** Yesterday's job, when carried tasks finished it on this day. */
  finished?: number;
  bagEarned: boolean; bagUsed: boolean; noBag: boolean;
  tokenEarned: boolean; streakHit: boolean; lifeLost: boolean;
  attack?: 'pests' | 'flood';
  harvested: boolean; seasonOver: boolean;
  badges: string[];
  entries: { reason: string; amount: number }[];
}

/**
 * Settles one day. Pure: returns the next state and a report for the scene.
 * Passing the date that is being closed makes a repeated run a no-op, so no
 * life is taken twice and no points are paid twice.
 */
export function closeDay(prev: GameState, date: string, at = Date.now()): { state: GameState; report: CloseReport | null } {
  if (prev.season.status !== 'growing' || prev.season.date !== date) return { state: prev, report: null };
  const s = refresh(structuredClone(prev), at);
  const se = s.season;
  const { day } = se;
  const list = listDay(se);
  const ledgerFrom = s.ledger.length;
  const badgesFrom = s.badges.length;
  const { total, done, goalWork, frac, kolam } = dayTally(s);
  const plan = jobFor(day);
  const jobDay = plan.day;
  const late = waiting(se);

  const grade = gradeDay(done, total);
  const outcome: Outcome = willRest(s, grade) ? 'rest' : grade;

  const rep: CloseReport = {
    result: null as unknown as DayResult, jobsDone: [], bagEarned: false, bagUsed: false, noBag: false,
    tokenEarned: false, streakHit: false, lifeLost: false, harvested: false, seasonOver: false, badges: [], entries: [],
  };
  const before = se.leftover;
  if (before?.tasks && !before.held && se.jobs[before.day] && before.base < se.jobs[before.day].cap && se.jobs[before.day].credit === se.jobs[before.day].cap) rep.finished = before.day;
  se.leftover = undefined;

  if (goalWork && ++se.goalDays >= RULES.bagEvery) { se.goalDays = 0; s.bags++; rep.bagEarned = true; }

  const unfinished = total - done;
  if (outcome === 'rest') {
    // The farm stands still: same farm day tomorrow, no life lost, and the run of days waits too
    se.tokens--;
    if (unfinished) se.leftover = { day, base: 0, tasks: unfinished, held: true };
  } else {
    if (outcome === 'full') {
      se.streak++;
      if (se.streak >= RULES.streakDays) {
        se.streak = 0;
        rep.streakHit = true;
        earn(s, RULES.streak, '6 days of work in a row', at);
        if (se.tokens < RULES.maxTokens) { se.tokens++; rep.tokenEarned = true; }
        badge(s, 'streak');
      }
    } else se.streak = 0;

    // Farm jobs: today's own tasks do exactly their share
    const setJob = (d: number, credit: number, cap: number, why?: Season['jobs'][number]['why']) => {
      se.jobs[d] = { credit, cap, why };
      if (credit > 0) rep.jobsDone.push({ day: d, credit });
    };
    if (outcome === 'full') for (const d of waitingMilestones(se)) if (d !== jobDay) setJob(d, RULES.late, RULES.late, 'late');
    if (!late) setJob(jobDay, frac, 1, frac > 0 && frac < 1 ? 'partial' : undefined);
    else if (Math.min(frac, RULES.late) > (se.jobs[jobDay]?.credit ?? 0)) setJob(jobDay, Math.min(frac, RULES.late), RULES.late, 'late');
    rep.jobsDone.sort((a, b) => a.day - b.day);
    if (!late && frac < 1) se.leftover = { day: jobDay, base: frac, tasks: unfinished };

    // Fertilizer: a bag is used by itself. Without one, pests get in once there is rice to eat
    if (plan.type === 'fertilizer') {
      if (s.bags > 0) { s.bags--; rep.bagUsed = true; }
      else {
        rep.noBag = true;
        se.patchesDue = (se.patchesDue ?? 0) + RULES.patchLoss[Math.min(se.unfed ?? 0, RULES.patchLoss.length - 1)];
        se.unfed = (se.unfed ?? 0) + 1;
      }
    }
    if (se.patchesDue && day >= PLANT_DAY) {
      se.lastPatches = se.patchesDue;
      se.patchesDue = undefined;
      se.damage = Math.min(1, (patchesLost(se) + se.lastPatches) / RULES.patches);
      se.attacks.pests = true;
      rep.attack = 'pests';
    }

    // Lives. None are lost while a ripe crop waits to be cut
    if (outcome === 'missed' && !late) {
      se.lives--;
      rep.lifeLost = true;
      if (se.lives <= 0) { se.status = 'dead'; rep.attack = 'flood'; rep.seasonOver = true; }
    }

    if (se.status === 'growing' && day >= SEASON_DAYS && (outcome !== 'missed' || (se.jobs[SEASON_DAYS]?.credit ?? 0) * 100 >= RULES.half || day >= LAST_WAIT_DAY)) {
      const y = seasonYield(se);
      const g = goalsProgress(s);
      const points = harvestPoints(y, g);
      earn(s, points, 'Harvest', at);
      se.harvest = { yield: y, goal: g, points, sacks: Math.max(1, Math.round(y * 14)) };
      se.status = 'harvested';
      rep.harvested = rep.seasonOver = true;
      badge(s, 'harvest');
      if (y >= 0.9) badge(s, 'golden');
    }
    if (day === 15 && outcome !== 'missed') badge(s, 'halfway');
  }

  // Records
  if (kolam.total && kolam.done === kolam.total) {
    s.kolams.push({ season: se.n, day: list, seed: kolamSeed(se.n, list), date, coloured: owns(s, 'colours') });
    badge(s, 'first');
  }
  const fromTasks = s.ledger.filter((e) => e.taskId && e.season === se.n && e.list === list);
  const fromDay = s.ledger.slice(ledgerFrom).map(({ reason, amount }) => ({ reason, amount }));
  if (fromTasks.length) rep.entries.push({ reason: fromTasks.length === 1 ? '1 task' : `${fromTasks.length} tasks`, amount: fromTasks.reduce((a, e) => a + e.amount, 0) });
  rep.entries.push(...fromDay);
  const result: DayResult = { day, outcome, done, total, goalWork, date, points: rep.entries.reduce((a, e) => a + e.amount, 0) };
  se.results.push(result);
  se.restPlanned = false;

  // Step into the next day
  if (se.status === 'growing') {
    se.date = addDays(date, 1);
    if (outcome !== 'rest') {
      se.day = day + 1;
      if (owns(s, 'cattle') && [8, 15, 22, 29].includes(se.day)) s.bags++;
    }
  }
  rep.result = result;
  rep.badges = s.badges.slice(badgesFrom);
  return { state: s, report: rep };
}

/**
 * Closes every day that is over, oldest first. `today` is the local date. A day
 * closes only when a later date has begun, so running it again does nothing. If
 * the clock moves backwards, the open list stays open until the date catches up.
 */
export function settle(prev: GameState, today: string, at = Date.now()): { state: GameState; reports: CloseReport[] } {
  let state = prev;
  const reports: CloseReport[] = [];
  while (state.season.status === 'growing' && state.season.date < today) {
    const r = closeDay(state, state.season.date, at);
    if (!r.report) break;
    state = r.state;
    reports.push(r.report);
  }
  return { state, reports };
}

export const isPaused = (season: Season, today: string) => !!season.pausedUntil && season.pausedUntil > today;
export const PAUSE_MAX = RULES.pauseFree + RULES.pauseExtra.length;
export const pauseCost = (days: number) => (days > RULES.pauseFree ? RULES.pauseExtra[days - RULES.pauseFree - 1] : 0);
/**
 * The date from which the farm can be paused again: a month after the last pause
 * began, in any season. Counting from the pause, not by calendar month, means two
 * pauses can't be joined across the end of a month.
 */
export function nextPause(s: GameState): string | null {
  if (s.pause) return addMonth(s.pause.from);
  // Older farms only stored the end of a pause, which was 7 days long at most.
  const { pauseUsed, pausedUntil } = s.season;
  return pauseUsed && pausedUntil ? addMonth(addDays(pausedUntil, -7)) : null;
}
export function canPause(s: GameState, today: string, days: number): { ok: boolean; why?: 'over' | 'paused' | 'used' | 'days' | 'points' } {
  if (s.season.status !== 'growing') return { ok: false, why: 'over' };
  if (isPaused(s.season, today)) return { ok: false, why: 'paused' };
  if ((nextPause(s) ?? '') > today) return { ok: false, why: 'used' };
  if (!Number.isInteger(days) || days < 1 || days > PAUSE_MAX) return { ok: false, why: 'days' };
  if (balance(s) < pauseCost(days)) return { ok: false, why: 'points' };
  return { ok: true };
}
/**
 * Holds everything still for a number of days, today included. The open list
 * takes the date the pause ends, so nothing in between can close, and the same
 * list and farm day are open when it does. Close finished days with `settle` first.
 */
export function pause(prev: GameState, today: string, days: number, reason: string, at = Date.now()): GameState {
  if (!canPause(prev, today, days).ok) return prev;
  const s = structuredClone(prev), se = s.season, cost = pauseCost(days);
  const from = se.date > today ? se.date : today;
  if (cost) earn(s, -cost, days - RULES.pauseFree === 1 ? 'Pause, 1 extra day' : `Pause, ${days - RULES.pauseFree} extra days`, at);
  se.date = se.pausedUntil = addDays(from, days);
  s.pause = { from: today, until: se.date, days, cost, reason: reason.trim().slice(0, 120) };
  return s;
}
/** Coming back early. The open list becomes today's. Points spent on extra days are not returned. */
export function endPause(prev: GameState, today: string): GameState {
  if (prev.season.status !== 'growing' || !isPaused(prev.season, today)) return prev;
  const s = structuredClone(prev), se = s.season, last = se.results.at(-1)?.date;
  // Never earlier than the day after the last closed one, in case the clock moved back.
  se.date = se.pausedUntil = last && last >= today ? addDays(last, 1) : today;
  if (s.pause) s.pause.until = se.date;
  return s;
}

// Build in day order even after a reload. Only the current season needs a cache.
let kolamSeason = 0;
const seeds: number[] = [];
const patterns = new Set<string>();

export function kolamSeed(season: number, day: number): number {
  if (season !== kolamSeason) {
    kolamSeason = season;
    seeds.length = 0;
    patterns.clear();
  }
  while (seeds.length < day) {
    // Keep the original seed unless its drawing repeats. Saved seeds still render as before.
    let seed = season * 1000 + (seeds.length + 1) * 37 + 11;
    let pattern = JSON.stringify(kolam(seed).strands);
    while (patterns.has(pattern)) pattern = JSON.stringify(kolam(++seed).strands);
    patterns.add(pattern);
    seeds.push(seed);
  }
  return seeds[day - 1];
}

/** The farmhand can finish yesterday's job, unless yesterday was a rest day or it is already done. */
const canHire = ({ leftover: l, jobs }: Season) => !!l && !l.held && !!jobs[l.day] && jobs[l.day].credit < jobs[l.day].cap;

/** `plot` is where an ornamental plant goes. Leave it out to ask only whether there are enough points. */
export function canBuy(s: GameState, id: ShopId, plot?: PlotId): { ok: boolean; why?: string } {
  const item = shopItem(id);
  if (item.once && owns(s, id)) return { ok: false, why: item.group === 'dresses' || item.group === 'ornaments' ? 'Yours' : 'On your farm' };
  if (plot && PLOTS[plot].by !== item.plant) return { ok: false, why: 'Doesn’t grow there' };
  if (plot && plantsOf(s).some((p) => p.plot === plot && p.id === id)) return { ok: false, why: 'Already there' };
  if (id === 'pesticide' && !s.season.attacks.pests) return { ok: false, why: 'No pests now' };
  if (id === 'farmhand' && !canHire(s.season)) return { ok: false, why: 'No leftover job' };
  if (balance(s) < item.price) return { ok: false, why: `${item.price - balance(s)} points short` };
  return { ok: true };
}

/** A plant needs a plot, and takes the place of whatever grew there. */
export function buy(prev: GameState, id: ShopId, at = Date.now(), plot?: PlotId): GameState {
  if (!canBuy(prev, id, plot).ok || (shopItem(id).plant && !plot)) return prev;
  const s = structuredClone(prev);
  const item = shopItem(id);
  earn(s, -item.price, item.name, at);
  if (id === 'fertilizer') s.bags++;
  else if (id === 'pesticide') {
    const se = s.season, saved = Math.floor((se.lastPatches ?? 0) * RULES.pesticideSaves);
    se.attacks.pests = false;
    se.lastPatches = undefined;
    se.damage = Math.max(0, (patchesLost(se) - saved) / RULES.patches);
  }
  else if (id === 'farmhand') {
    const j = s.season.jobs[s.season.leftover!.day];
    j.credit = j.cap;
    s.season.leftover = undefined;
  }
  else if (item.plant) s.plants = [...plantsOf(s).filter((p) => p.plot !== plot), { id: id as PlantId, plot: plot! }];
  else {
    s.owned.push(id);
    if (id === 'cattle') s.bags++;
  }
  return s;
}

/** A goal that was just finished, and its part of the shared goal points. */
export interface GoalFinished { goalId: string; points: number }

/** Ticks a goal step and pays the goal's share the moment its last planned step is done. */
export function setStep(prev: GameState, stepId: string, done: boolean, at = Date.now()): { state: GameState; completed: GoalFinished | null } {
  const s = structuredClone(prev);
  const found = findStep(s, stepId);
  if (!found) return { state: prev, completed: null };
  const { goal, step } = found;
  step.done = done;
  const list = listDay(s.season);
  step.doneDay = done ? s.season.day : undefined;
  step.doneList = done ? list : undefined;
  for (const t of s.tasks) if (t.stepId === stepId && t.day === list) { t.done = done; t.doneAt = done ? at : undefined; }
  const base = goal.steps.filter((x) => !x.stretch);
  let completed: GoalFinished | null = null;
  if (!goal.completedDay && base.length > 0 && base.every((x) => x.done)) {
    const points = goalShare(s);
    goal.completedDay = s.season.day;
    if (points) earn(s, points, GOAL_DONE, at);
    badge(s, 'goal');
    completed = { goalId: goal.id, points };
  }
  return { state: refresh(s, at), completed };
}

export function toggleTask(prev: GameState, id: string, at = Date.now()): { state: GameState; done: boolean; completed: GoalFinished | null } {
  const t = prev.tasks.find((x) => x.id === id);
  if (!t) return { state: prev, done: false, completed: null };
  if (findStep(prev, t.stepId)) { const r = setStep(prev, t.stepId!, !t.done, at); return { state: r.state, done: !t.done, completed: r.completed }; }
  const s = structuredClone(prev);
  const x = s.tasks.find((y) => y.id === id)! as Task;
  x.done = !x.done;
  x.doneAt = x.done ? at : undefined;
  return { state: refresh(s, at), done: x.done, completed: null };
}

export function addGoal(prev: GameState, draft: GoalDraft): GameState {
  if (prev.goals.length >= RULES.maxGoals) return prev;
  const s = structuredClone(prev);
  s.goals.push(newGoal(draft));
  return s;
}

/** Deletes a goal, but never the last one. Its tasks stay on the list as ordinary tasks. */
export function removeGoal(prev: GameState, id: string, at = Date.now()): GameState {
  if (prev.goals.length < 2 || !findGoal(prev, id)) return prev;
  const s = structuredClone(prev);
  s.goals = s.goals.filter((g) => g.id !== id);
  for (const t of s.tasks) if (t.goalId === id) { delete t.goalId; delete t.stepId; }
  return refresh(s, at);
}

/** Undoes `removeGoal`. `before` is the state from just before it. Points that were paid since then stay paid. */
export function restoreGoal(now: GameState, before: GameState, id: string, at = Date.now()): GameState {
  const goal = findGoal(before, id);
  if (!goal || findGoal(now, id) || now.season.n !== before.season.n) return now;
  const s = structuredClone(now);
  s.goals.splice(before.goals.indexOf(goal), 0, structuredClone(goal));
  for (const t of s.tasks) {
    const old = before.tasks.find((x) => x.id === t.id);
    if (old?.goalId !== id || t.goalId) continue;
    t.goalId = id;
    // A task ticked in the meantime no longer matches its step, so it stays a plain goal task.
    if (old.stepId && findStep(s, old.stepId)?.step.done === t.done) t.stepId = old.stepId;
  }
  return refresh(s, at);
}

/** Links a task to a goal, or to none. A task that is a goal step always belongs to that step's goal. */
export function linkTask(prev: GameState, taskId: string, goalId: string | undefined, at = Date.now()): GameState {
  const s = structuredClone(prev), t = s.tasks.find((x) => x.id === taskId);
  if (!t || t.stepId || (goalId && !findGoal(s, goalId))) return prev;
  if (goalId) t.goalId = goalId; else delete t.goalId;
  return refresh(s, at);
}

/** Deletes a step and its task for today. Older copies of the task stay, no longer tied to a step. */
export function removeStep(prev: GameState, stepId: string, at = Date.now()): GameState {
  const s = structuredClone(prev), found = findStep(s, stepId);
  if (!found) return prev;
  found.goal.steps = found.goal.steps.filter((x) => x.id !== stepId);
  s.tasks = s.tasks.filter((t) => t.stepId !== stepId || t.day !== listDay(s.season) || t.carried);
  for (const t of s.tasks) if (t.stepId === stepId) delete t.stepId;
  return refresh(s, at);
}

export function habitRun(h: Habit, season: Season): number {
  const now = listDay(season);
  let d = isHabitDone(h, season) ? now : now - 1;
  let n = 0;
  while (d >= 1 && isHabitDone(h, season, d)) { n++; d--; }
  return n;
}
