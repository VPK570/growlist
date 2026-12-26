import { today } from './dates';
import { dayTally, listDay, ownTasks, RULES } from './engine';
import { FERTILIZER_DAYS, jobFor, SEASON_DAYS } from './plan';
import { shopItem } from './shop';
import type { GameState } from './types';

export type ReminderKind = 'job' | 'open' | 'fertilizer';
export interface Reminder { kind: ReminderKind; title: string; body: string }
/** The last date each reminder was shown on. */
export type Shown = Partial<Record<ReminderKind, string>>;

/**
 * Hours in which each reminder can be shown, on this device's clock. A page
 * opened later in the window shows it then. After the window it is skipped,
 * because a morning message is no use in the evening.
 */
export const HOURS: Record<ReminderKind, [number, number]> = { job: [9, 12], fertilizer: [9, 20], open: [20, 24] };

const some = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** Farm days until the next fertilizer day (0 on the day itself), and how far goal work has come towards a free bag. Null when no more is due. */
export function fertilizerCount(g: GameState) {
  const se = g.season, day = FERTILIZER_DAYS.find((d) => d >= se.day);
  if (se.status !== 'growing' || !day) return null;
  // Work done today is only added when the day closes, but people expect to see it at once.
  const worked = se.goalDays + (dayTally(g).goalWork ? 1 : 0);
  return { day, daysLeft: day - se.day, worked: Math.min(worked, RULES.bagEvery), needed: RULES.bagEvery, bags: g.bags, bagTonight: worked >= RULES.bagEvery };
}
/** "4 days left for fertilizer (1/3 days worked on your goal)" */
export function fertilizerLine(g: GameState): string {
  const c = fertilizerCount(g);
  if (!c) return 'The crop has had all its fertilizer days for this season.';
  const when = c.daysLeft ? `${some(c.daysLeft, 'day')} left for fertilizer` : 'Fertilizer is due today';
  return `${when} (${c.bags ? `${some(c.bags, 'bag')} in store` : `${c.worked}/${c.needed} days worked on your goal`})`;
}

/** The farm job that is open now, in one sentence. */
export function jobLine(g: GameState): string {
  const se = g.season;
  if (se.day > SEASON_DAYS) return 'The crop is ripe and waiting to be cut.';
  return `Day ${se.day}: ${jobFor(se.day).short}.`;
}

/** The reminders to show now. Pure: the clock, and what was already shown, are passed in. */
export function dueReminders(g: GameState, now: Date, shown: Shown): Reminder[] {
  const se = g.season, date = today(now), hour = now.getHours();
  // During a pause the open list has a later date, so this also keeps paused days quiet.
  if (se.status !== 'growing' || se.date !== date) return [];
  const can = (k: ReminderKind) => shown[k] !== date && hour >= HOURS[k][0] && hour < HOURS[k][1];
  const out: Reminder[] = [], own = ownTasks(g), { done, total } = dayTally(g);

  if (can('job') && !se.restPlanned && !(total && done === total)) {
    out.push({ kind: 'job', title: jobLine(g), body: own.length ? `Today’s ${some(own.length, 'task')} will get it done.` : 'Add a task or two, and they’ll get it done.' });
  }
  if (can('fertilizer') && !se.restPlanned) {
    const c = fertilizerCount(g);
    // With a bag in store there is nothing to prepare.
    if (c?.daysLeft === 1 && !c.bags && !c.bagTonight) {
      const more = c.needed - c.worked;
      out.push({ kind: 'fertilizer', title: 'The crop needs fertilizer tomorrow', body: more === 1 && !dayTally(g).goalWork ? 'Work on your goal today and you’ll have a free bag in time.' : `There’s no bag in store yet. The shop has them for ${shopItem('fertilizer').price} points.` });
    }
  }
  if (can('open')) {
    const list = listDay(se), open = g.tasks.filter((t) => t.day === list && !t.done && !t.extra);
    if (open.length) out.push({ kind: 'open', title: `${some(open.length, 'task')} still open`, body: `${open.slice(0, 3).map((t) => t.title).join(', ')}${open.length > 3 ? `, and ${open.length - 3} more` : ''}. There’s time until midnight.` });
  }
  return out;
}
