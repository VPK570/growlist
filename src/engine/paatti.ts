import { longDate } from './dates';
import { carryChoices, isPaused, RULES, waitingMilestones, type CloseReport } from './engine';
import { jobFor, SEASON_DAYS } from './plan';
import { fertilizerCount, fertilizerLine, jobLine } from './reminders';
import { shopItem } from './shop';
import type { GameState, Outcome } from './types';

/** What Paatti remembers between visits. It has its own key, so saves and backups don't change. */
export interface Seen {
  /** The last date she gave the morning news on. */
  morning?: string;
  /** Where the tour is and the date it was there, or 'done' once it was finished, skipped or offered. */
  tour?: 'done' | { at: number; on: string };
  /** Days that closed and that nobody has been told about yet. */
  news?: CloseReport[];
}
const isDate = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x);
/** Reads what was stored. Anything that doesn't fit is left out. */
export function openSeen(raw: string | null): Seen {
  try {
    const x = JSON.parse(raw ?? '{}') as Seen | null, t = x?.tour, out: Seen = {};
    if (!x || typeof x !== 'object') return {};
    if (isDate(x.morning)) out.morning = x.morning;
    if (t === 'done') out.tour = t; else if (t && Number.isInteger(t.at) && t.at >= 0 && isDate(t.on)) out.tour = { at: t.at, on: t.on };
    if (Array.isArray(x.news)) out.news = x.news.filter((r) => isDate(r?.result?.date) && Array.isArray(r.jobsDone));
    return out;
  } catch { return {}; }
}
/** Adds days to the news. Two tabs can close the same day, so each date is kept once. */
export const addNews = (old: CloseReport[] = [], more: CloseReport[]) => [...old, ...more.filter((r) => !old.some((o) => o.result.date === r.result.date))];
/** Once a day, and only when the open list is today's or the farm is paused. A list from before midnight has to close first. */
export const morningDue = (g: GameState, seen: Seen, today: string) => g.season.status === 'growing' && g.season.date >= today && (seen.morning ?? '') < today;

const some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lower = (s: string) => s[0].toLowerCase() + s.slice(1);
const list = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);

/** What happened on the days that closed. */
function newsLines(g: GameState, news: CloseReport[]): string[] {
  const count = (o: Outcome) => news.filter((r) => r.result.outcome === o).length, points = news.reduce((a, r) => a + r.result.points, 0), out: string[] = [];
  const paid = points ? ` You earned ${some(points, 'point')}.` : '';
  if (news.length > 1) {
    const days = [[count('full'), 'day of work', 'days of work'], [count('half'), 'half day', 'half days'], [count('rest'), 'rest day', 'rest days'], [count('missed'), 'quiet day', 'quiet days']] as const;
    const kinds = days.filter(([n]) => n).map(([n, one, many]) => some(n, one, many));
    out.push(`${kinds.length > 1 ? `${news.length} days closed while you were away: ${list(kinds)}` : `${kinds[0]} went by while you were away`}. It’s good to see you.${paid}`);
  } else {
    const { outcome, day } = news[0].result, job = news[0].jobsDone.find((j) => j.day === jobFor(day).day), name = `“${jobFor(day).short}”`;
    out.push(outcome === 'rest' ? `Yesterday was a rest day, and the farm stood still.${paid}`
      : job ? `Yesterday closed at midnight. ${name} is ${job.credit === 1 ? 'done' : `${Math.round(job.credit * 100)}% done`}.${paid}`
        : `Yesterday was a quiet day, and that’s all right. Today is a new one.${paid}`);
  }
  const bags = news.filter((r) => r.bagEarned).length, rests = news.filter((r) => r.tokenEarned).length;
  if (bags) out.push(`Your goal work earned ${some(bags, 'free fertilizer bag')}.`);
  if (rests) out.push(`Six days of work in a row earned you ${rests === 1 ? 'a rest day' : `${rests} rest days`}.`);
  if (news.some((r) => r.lifeLost)) out.push(`You have ${g.season.lives} of ${RULES.lives} lives.`);
  if (news.some((r) => r.attack === 'pests')) out.push(`With no fertilizer, pests got into a few patches of the crop.${g.season.attacks.pests ? ' Pesticide from the shop clears them.' : ''}`);
  else if (news.some((r) => r.noBag)) out.push('The crop went without fertilizer, so a few patches will be lost once the rice is planted.');
  return out;
}

function jobLines(g: GameState): string[] {
  const se = g.season, waits = waitingMilestones(se).filter((d) => d !== se.day), { short } = jobFor(se.day);
  if (se.restPlanned && se.tokens) return [`Today is a rest day. The farm stands still, and day ${se.day} waits for tomorrow: ${lower(short)}.`];
  if (se.day > SEASON_DAYS) return [`${jobLine(g)} Finish at least half of today’s tasks and we bring it in.`];
  if (se.day === SEASON_DAYS) return [`${jobLine(g)} This is the day we worked for. Finish your tasks and the rice comes in.`];
  return [`${jobLine(g)} Your tasks will get it done.`, ...(waits.length > 1 ? [`${waits.length} earlier jobs are still waiting, starting with “${jobFor(waits[0]).short}”. A day of work takes care of them too.`] : waits.length ? [`“${jobFor(waits[0]).short}” is still waiting. A day of work takes care of that too.`] : [])];
}

function fertilizerLines(g: GameState): string[] {
  const c = fertilizerCount(g), line = fertilizerLine(g).replace(/\.?$/, '.');
  if (!c) return [line];
  if (c.bags) return [c.daysLeft ? line : `${line} It gets used by itself tonight.`];
  const any = g.goals.length > 1 ? 'any of your goals' : 'your goal';
  if (c.daysLeft < 2) return [`${line} ${c.bagTonight ? 'You’ve earned a free bag, and it comes tonight.' : c.needed - c.worked === 1 ? `Work on ${any} today and a free bag comes tonight, just in time.` : `The shop has a bag for ${shopItem('fertilizer').price} points.`}`];
  return [g.goals.length > 1 ? `${line} Work on any of your goals counts.` : line];
}

export interface Morning { title: string; lines: string[]; button: string }
/** Everything Paatti says at the start of a day. Pure: the news, the date and the hour are passed in. */
export function morning(g: GameState, news: CloseReport[], today: string, hour: number): Morning {
  const hello = hour < 4 ? 'A new day' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening', title = g.farmerName ? `${hello}, ${g.farmerName}` : hello, told = news.length ? newsLines(g, news) : [], se = g.season;
  if (isPaused(se, today)) return { title, button: 'Thank you, Paatti', lines: [...told, `The farm is paused until ${longDate(se.pausedUntil!)}. Take all the time you need.`, `Day ${Math.min(se.day, SEASON_DAYS)} will be waiting for you: ${lower(jobFor(se.day).short)}.`, `The fertilizer count waits too. ${fertilizerLine(g).replace(/\.?$/, '.')}`] };
  const left = carryChoices(g).length;
  return { title, button: 'Start the day', lines: [...told, ...jobLines(g), ...fertilizerLines(g), ...(left ? [`${some(left, 'task')} from yesterday can still join today’s list, if you want ${left === 1 ? 'it' : 'them'}.`] : [])] };
}

export type TourTab = 'today' | 'habits' | 'goals' | 'kolams';
/** One stop of the tour. `at` names the controls it points to, by their `data-tour`, and `tab` is the page to have open. */
export interface Stop { title: string; text: string; at: string[]; tab: TourTab }
/** The tour, in order. The last stop always leads to the field for adding a task. */
export function tour(g: GameState, today: string): Stop[] {
  const se = g.season, short = lower(jobFor(se.day).short);
  const last = isPaused(se, today) ? ['No hurry today', 'The farm is paused, so nothing is waiting. You can already write down tasks for when it opens again.']
    : se.day === 1 ? ['The field needs ploughing', 'Your tasks get it done. Write down a few things you want to do today, and each one you finish ploughs part of the land.']
      : se.day > SEASON_DAYS ? ['The crop is ripe', 'Your tasks bring it in. Write down what you want to do today, and finish at least half.']
        : ['Now, today’s job', `Today’s job is on the list: ${short}. Your tasks get it done, so write down what you want to do.`];
  return [
    { title: g.farmerName ? `Vanakkam, ${g.farmerName}!` : 'Vanakkam!', text: 'I’m Paatti, and I live here on the farm. Come, I’ll show you where everything is. It only takes a minute.', at: [], tab: 'today' },
    { title: 'Today', text: 'This is your list for the day. Write down what you need to do and tick it off. Each task you finish does part of the day’s farm job.', at: ['today'], tab: 'today' },
    { title: 'Habits', text: 'Small things you want to do every day go here. Each one lights a lamp on the days you do it.', at: ['habits'], tab: 'habits' },
    { title: 'Goals', text: `Your goals for the month are here, in small steps. Work on them on ${RULES.bagEvery} days and you get a free bag of fertilizer for the crop.`, at: ['goals'], tab: 'goals' },
    { title: 'Kolams', text: 'Every day has its own kolam. Finish all your tasks and habits, and I keep that day’s kolam in this book for you.', at: ['kolams'], tab: 'kolams' },
    { title: 'Farm', text: 'Look here to see how the farm is doing. The plan for all 30 days is inside.', at: ['farm'], tab: 'today' },
    { title: 'The shop', text: 'Finished tasks earn points, and you spend them here. There are seeds, clothes, animals and things for the field.', at: ['shop'], tab: 'today' },
    { title: 'Your lives', text: `You get ${RULES.lives} lives a season. A day with less than half its tasks done uses one. If you need time away, press the pause button beside them. The farm stops, and no lives are lost.`, at: ['lives', 'pause'], tab: 'today' },
    { title: 'The focus timer', text: 'When you want to work in peace, set a timer here and choose a place to sit. Your farmer works along with you.', at: ['focus'], tab: 'today' },
    { title: last[0], text: last[1], at: ['add'], tab: 'today' },
  ];
}

export interface Box { x: number; y: number; w: number; h: number }
/**
 * Where to put her panel so that the control she points at stays in view. `beside`
 * is a larger area to keep clear as well when there is room to its right. When the
 * panel fits nowhere, it goes on the side with more room and scrolls: `max` is its height there.
 */
export function placePanel(target: Box | null, panel: { w: number; h: number }, view: { w: number; h: number }, beside?: Box | null): { x: number; y: number; max?: number } {
  const edge = 10, gap = 14, clampX = (x: number) => Math.max(edge, Math.min(x, view.w - panel.w - edge)), clampY = (y: number) => Math.max(edge, Math.min(y, view.h - panel.h - edge));
  if (!target) return { x: clampX((view.w - panel.w) / 2), y: clampY((view.h - panel.h) / 2) };
  const t = target, cx = clampX(t.x + t.w / 2 - panel.w / 2), fitsY = (y: number) => y >= edge && y + panel.h <= view.h - edge, fitsX = (x: number) => x >= edge && x + panel.w <= view.w - edge;
  const above = t.y - gap - panel.h, below = t.y + t.h + gap;
  if (beside) { const x = beside.x + beside.w + gap; if (fitsX(x) && panel.h <= view.h - edge * 2) return { x, y: clampY(t.y) }; if (fitsY(above)) return { x: cx, y: above }; }
  if (fitsY(below)) return { x: cx, y: below };
  if (fitsY(above)) return { x: cx, y: above };
  if (panel.h <= view.h - edge * 2) for (const x of [t.x - gap - panel.w, t.x + t.w + gap]) if (fitsX(x)) return { x, y: clampY(t.y) };
  const up = t.y - gap - edge, down = view.h - below - edge;
  return up > down ? { x: cx, y: edge, max: up } : { x: cx, y: below, max: down };
}
