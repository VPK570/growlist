import { addDays } from './dates';
import { kolam } from './kolam';
import { jobFor, LAST_WAIT_DAY, SEASON_DAYS } from './plan';
import { shopItem } from './shop';
import type { DayResult, GameState, Goal, Habit, Look, Outcome, Season, ShopId, Task } from './types';

export const RULES = {
  start: 100, full: 20, half: 10, goalWork: 5, streak: 30, streakDays: 6,
  goalDone: 150, harvest: 500, maxTokens: 2, lives: 3, livesFrom: 3, bagEvery: 4,
  maxTasks: 7, minSteps: 3, maxSteps: 10, pauseDays: 7,
};

let seq = 0;
export const uid = () => Date.now().toString(36) + (seq++).toString(36) + Math.floor(Math.random() * 1296).toString(36);

export const balance = (s: GameState) => s.ledger.reduce((a, e) => a + e.amount, 0);
export const dayKey = (season: number, day: number) => `${season}:${day}`;
export const dateOfDay = (season: Season, day = season.day) => addDays(season.startDate, day - 1);
export const isHabitDone = (h: Habit, s: Season, day = s.day) => !!h.done[dayKey(s.n, day)];
export const weekOf = (day: number) => Math.min(4, Math.floor((day - 1) / 7) + 1);
export const owns = (s: GameState, id: ShopId) => s.owned.includes(id);

export function goalProgress(g: Goal): number {
  if (g.completedDay) return 1;
  const base = g.steps.filter((x) => !x.stretch);
  return base.length ? base.filter((x) => x.done).length / base.length : 0;
}

/** Everything that decides today's result, in one place. */
export function dayTally(s: GameState) {
  const { season } = s;
  const tasks = s.tasks.filter((t) => t.day === season.day);
  const counted = tasks.filter((t) => !t.extra);
  const habitsDone = s.habits.filter((h) => isHabitDone(h, season));
  const total = counted.length + s.habits.length;
  const done = counted.filter((t) => t.done).length + habitsDone.length;
  const goalWork = tasks.some((t) => t.done && (t.goal || t.stepId))
    || habitsDone.some((h) => h.goal)
    || s.goal.steps.some((x) => x.done && x.doneDay === season.day);
  return { total, done, goalWork, frac: total ? done / total : 0 };
}

export const seasonYield = (season: Season) => {
  let sum = 0;
  for (let d = 1; d <= SEASON_DAYS; d++) sum += season.jobs[d]?.credit ?? 0;
  return sum / SEASON_DAYS;
};
export const harvestPoints = (yieldFrac: number, goalFrac: number) => Math.round(RULES.harvest * yieldFrac * (0.5 + 0.5 * goalFrac));

export const waitingMilestones = (season: Season) => {
  const out: number[] = [];
  for (let d = 1; d < Math.min(season.day, SEASON_DAYS + 1); d++) {
    if (jobFor(d).type === 'milestone' && !(season.jobs[d]?.credit > 0)) out.push(d);
  }
  return out;
};

function earn(s: GameState, amount: number, reason: string, at: number) {
  s.ledger.push({ id: uid(), amount, reason, season: s.season.n, day: s.season.day, at });
}
function badge(s: GameState, id: string) { if (!s.badges.includes(id)) s.badges.push(id); }

export function newSeason(n: number, startDate: string): Season {
  return {
    n, crop: 'rice', startDate, day: 1, lives: RULES.lives, streak: 0, tokens: 0, goalDays: 0,
    attacks: { pests: false, drought: false }, status: 'growing', jobs: {}, results: [],
  };
}

export interface Setup { farmName: string; look: Look; goalTitle: string; steps: string[]; habits: { title: string; goal: boolean }[]; startDate: string }

export function newGame(setup: Setup, at = Date.now()): GameState {
  const s: GameState = {
    v: 1, farmName: setup.farmName, look: setup.look, season: newSeason(1, setup.startDate),
    goal: { title: setup.goalTitle, steps: setup.steps.map((title) => ({ id: uid(), title, done: false })) },
    weekGoals: [], tasks: [], ledger: [], bags: 0, owned: [], kolams: [], focus: [], badges: [], past: [],
    habits: setup.habits.map((h) => ({ id: uid(), title: h.title, goal: h.goal, done: {}, createdKey: dayKey(1, 1) })),
  };
  earn(s, RULES.start, 'First season', at);
  return s;
}

/** Next season: points, land, bags, habits and kolams stay. Season counters restart. */
export function nextSeason(prev: GameState, goalTitle: string, steps: string[], startDate: string): GameState {
  const s = structuredClone(prev);
  s.past.push({
    n: prev.season.n, status: prev.season.status, goal: prev.goal.title,
    yield: prev.season.harvest?.yield ?? 0, points: prev.season.harvest?.points ?? 0, endDate: dateOfDay(prev.season),
  });
  s.season = newSeason(prev.season.n + 1, startDate);
  s.goal = { title: goalTitle, steps: steps.map((title) => ({ id: uid(), title, done: false })) };
  s.weekGoals = [];
  s.tasks = [];
  if (owns(s, 'cattle')) s.bags += 1;
  return s;
}

export interface CloseReport {
  result: DayResult;
  /** Jobs that happened tonight, oldest first. */
  jobsDone: { day: number; credit: number }[];
  /** Yesterday's half job that a full day just finished. */
  finished?: number;
  bagEarned: boolean; bagUsed: boolean; noBag: boolean;
  tokenEarned: boolean; streakHit: boolean; lifeLost: boolean;
  attack?: 'pests' | 'drought' | 'flood';
  attackHalved: boolean;
  harvested: boolean; seasonOver: boolean;
  badges: string[];
  entries: { reason: string; amount: number }[];
}

/**
 * Settles one day. Pure: returns the next state and a report for the scene.
 * Passing the day that is being closed makes a repeated run a no-op, so no
 * life is taken twice and no points are paid twice.
 */
export function closeDay(prev: GameState, day: number, at = Date.now()): { state: GameState; report: CloseReport | null } {
  if (prev.season.status !== 'growing' || prev.season.day !== day || prev.season.results.some((r) => r.day === day)) {
    return { state: prev, report: null };
  }
  const s = structuredClone(prev);
  const se = s.season;
  const ledgerFrom = s.ledger.length;
  const badgesFrom = s.badges.length;
  const { total, done, goalWork, frac } = dayTally(s);
  const plan = jobFor(day);
  const jobDay = Math.min(day, SEASON_DAYS);
  const waitingForHarvest = day > SEASON_DAYS;
  const yesterday = se.results.find((r) => r.day === day - 1);

  let outcome: Outcome = total > 0 && done === total ? 'full' : frac >= 0.5 ? 'half' : 'missed';
  const secondHalf = outcome === 'half' && yesterday?.outcome === 'half';
  if (secondHalf) outcome = 'missed';
  if (outcome !== 'full' && se.tokens > 0 && (se.restPlanned || outcome === 'missed')) {
    se.tokens--;
    outcome = 'rest';
  }

  const rep: CloseReport = {
    result: null as unknown as DayResult, jobsDone: [], bagEarned: false, bagUsed: false, noBag: false,
    tokenEarned: false, streakHit: false, lifeLost: false, attackHalved: false, harvested: false, seasonOver: false, badges: [], entries: [],
  };

  // Points and streak
  if (outcome === 'full') earn(s, RULES.full, 'Full day', at);
  if (outcome === 'half') earn(s, RULES.half, 'Half day', at);
  if (goalWork && outcome !== 'rest') earn(s, RULES.goalWork, 'Goal work', at);
  if (goalWork) {
    se.goalDays++;
    if (se.goalDays % RULES.bagEvery === 0) { s.bags++; rep.bagEarned = true; }
  }
  if (outcome === 'full') {
    se.streak++;
    if (se.streak >= RULES.streakDays) {
      se.streak = 0;
      rep.streakHit = true;
      earn(s, RULES.streak, '6 full days in a row', at);
      if (se.tokens < RULES.maxTokens) { se.tokens++; rep.tokenEarned = true; }
      badge(s, 'streak');
    }
  } else if (outcome === 'missed') se.streak = 0;

  // Farm jobs
  const attacked = se.attacks.pests || se.attacks.drought;
  const setJob = (d: number, credit: number, cap: number, why?: Season['jobs'][number]['why']) => {
    se.jobs[d] = { credit, cap, why };
    if (credit > 0) rep.jobsDone.push({ day: d, credit });
  };
  if (outcome === 'full') {
    if (se.pendingHalf && se.jobs[se.pendingHalf]) {
      const j = se.jobs[se.pendingHalf];
      if (j.credit < j.cap) { j.credit = j.cap; rep.finished = se.pendingHalf; }
    }
    for (const d of waitingMilestones(se)) if (d !== jobDay) setJob(d, 0.5, 0.5, 'late');
  }
  if (outcome === 'missed') setJob(jobDay, 0, 0);
  else if (outcome === 'rest') setJob(jobDay, waitingForHarvest ? 0.5 : 1, 1);
  else {
    let cap = 1;
    let why: Season['jobs'][number]['why'];
    if (plan.type === 'fertilizer') {
      if (s.bags > 0) { s.bags--; rep.bagUsed = true; } else { cap = 0.5; why = 'no-bag'; rep.noBag = true; }
    }
    if (attacked) { cap = 0.5; why = 'attack'; rep.attackHalved = true; }
    if (waitingForHarvest) { cap = 0.5; why = 'late'; }
    setJob(jobDay, outcome === 'half' ? 0.5 : cap, cap, why ?? (outcome === 'half' ? 'partial' : undefined));
  }
  rep.jobsDone.sort((a, b) => a.day - b.day);
  se.pendingHalf = outcome === 'half' && se.jobs[jobDay].cap === 1 ? jobDay : undefined;

  // Lives: only once there are seeds in the ground, and never while the harvest is waiting
  if (outcome === 'missed' && day >= RULES.livesFrom && !waitingForHarvest) {
    se.lives--;
    rep.lifeLost = true;
    if (se.lives === 2) { se.attacks.pests = true; rep.attack = 'pests'; }
    else if (se.lives === 1) { se.attacks.drought = true; rep.attack = 'drought'; }
    else { se.status = 'dead'; rep.attack = 'flood'; rep.seasonOver = true; }
  }

  // Harvest
  if (se.status === 'growing' && ((day >= SEASON_DAYS && outcome !== 'missed') || day >= LAST_WAIT_DAY)) {
    const y = seasonYield(se);
    const g = goalProgress(s.goal);
    const points = harvestPoints(y, g);
    earn(s, points, 'Harvest', at);
    se.harvest = { yield: y, goal: g, points, sacks: Math.max(1, Math.round(y * 14)) };
    se.status = 'harvested';
    rep.harvested = rep.seasonOver = true;
    badge(s, 'harvest');
    if (y >= 0.9) badge(s, 'golden');
  }

  // Records
  const result: DayResult = {
    day, outcome, done, total, goalWork, date: dateOfDay(se, day),
    points: s.ledger.slice(ledgerFrom).reduce((a, e) => a + e.amount, 0),
    ...(secondHalf ? { secondHalf } : {}),
  };
  se.results.push(result);
  if (outcome === 'full') {
    s.kolams.push({ season: se.n, day, seed: kolamSeed(se.n, day), date: result.date, coloured: owns(s, 'colours') });
    badge(s, 'first');
  }
  if (day === 15 && outcome !== 'missed') badge(s, 'halfway');
  se.restPlanned = false;

  // Step into the next day
  if (se.status === 'growing') {
    se.day = day + 1;
    if (outcome === 'half') {
      for (const t of s.tasks.filter((x) => x.day === day && !x.done && !x.extra)) {
        s.tasks.push({ ...t, id: uid(), day: day + 1, carried: true });
      }
    }
    if (owns(s, 'cattle') && [8, 15, 22, 29].includes(se.day)) s.bags++;
  }
  rep.result = result;
  rep.entries = s.ledger.slice(ledgerFrom).map(({ reason, amount }) => ({ reason, amount }));
  rep.badges = s.badges.slice(badgesFrom);
  return { state: s, report: rep };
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

export function canBuy(s: GameState, id: ShopId): { ok: boolean; why?: string } {
  const item = shopItem(id);
  if (item.once && owns(s, id)) return { ok: false, why: 'On your farm' };
  if (id === 'pesticide' && !s.season.attacks.pests) return { ok: false, why: 'No pests now' };
  if (id === 'water' && !s.season.attacks.drought) return { ok: false, why: 'No drought now' };
  if (id === 'farmhand' && !s.season.pendingHalf) return { ok: false, why: 'No half-done job' };
  if (balance(s) < item.price) return { ok: false, why: `${item.price - balance(s)} points short` };
  return { ok: true };
}

export function buy(prev: GameState, id: ShopId, at = Date.now()): GameState {
  if (!canBuy(prev, id).ok) return prev;
  const s = structuredClone(prev);
  const item = shopItem(id);
  earn(s, -item.price, item.name, at);
  if (id === 'fertilizer') s.bags++;
  else if (id === 'pesticide') s.season.attacks.pests = false;
  else if (id === 'water') s.season.attacks.drought = false;
  else if (id === 'farmhand') {
    const j = s.season.jobs[s.season.pendingHalf!];
    j.credit = j.cap;
    s.season.pendingHalf = undefined;
  } else {
    s.owned.push(id);
    if (id === 'cattle') s.bags++;
  }
  return s;
}

/** Ticks a goal step and pays the goal bonus the moment the last planned step is done. */
export function setStep(prev: GameState, stepId: string, done: boolean, at = Date.now()): { state: GameState; completed: boolean } {
  const s = structuredClone(prev);
  const step = s.goal.steps.find((x) => x.id === stepId);
  if (!step) return { state: prev, completed: false };
  step.done = done;
  step.doneDay = done ? s.season.day : undefined;
  for (const t of s.tasks) if (t.stepId === stepId && t.day === s.season.day) { t.done = done; t.doneAt = done ? at : undefined; }
  const base = s.goal.steps.filter((x) => !x.stretch);
  let completed = false;
  if (!s.goal.completedDay && base.length > 0 && base.every((x) => x.done)) {
    s.goal.completedDay = s.season.day;
    earn(s, RULES.goalDone, 'Monthly goal done', at);
    badge(s, 'goal');
    completed = true;
  }
  return { state: s, completed };
}

export function toggleTask(prev: GameState, id: string, at = Date.now()): { state: GameState; done: boolean; completed: boolean } {
  const t = prev.tasks.find((x) => x.id === id);
  if (!t) return { state: prev, done: false, completed: false };
  if (t.stepId) { const r = setStep(prev, t.stepId, !t.done, at); return { state: r.state, done: !t.done, completed: r.completed }; }
  const s = structuredClone(prev);
  const x = s.tasks.find((y) => y.id === id)! as Task;
  x.done = !x.done;
  x.doneAt = x.done ? at : undefined;
  return { state: s, done: x.done, completed: false };
}

export function habitRun(h: Habit, season: Season): number {
  let d = isHabitDone(h, season) ? season.day : season.day - 1;
  let n = 0;
  while (d >= 1 && isHabitDone(h, season, d)) { n++; d--; }
  return n;
}
