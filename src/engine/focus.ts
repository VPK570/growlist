import { uid } from './engine';

export const PLACE_IDS = ['banyan', 'pond', 'thinnai', 'well', 'swing', 'mango'] as const;
export type PlaceId = (typeof PLACE_IDS)[number];
/** Session lengths in minutes. All of them are open from the first day. */
export const FOCUS = { min: 5, max: 120, step: 5, usual: 25 };
const MIN = 6e4, HOUR = 60 * MIN;
/** How long the end screen can keep yesterday's list open, so the task can still be ticked. */
export const GRACE = 15 * MIN;

/**
 * One focus session. It is timed by the clock (`endsAt`), not by counting
 * seconds, so it stays right when the tab sleeps or the page is loaded again.
 */
export interface FocusRun {
  id: string; place: PlaceId; label: string; taskId?: string; minutes: number;
  startedAt: number; endsAt: number;
  /** Milliseconds left, while paused. */
  left: number; paused: boolean; done?: boolean;
  /** When it was last started, paused, resumed or finished. */
  touched: number;
}

export const newRun = (o: { place: PlaceId; label: string; taskId?: string; minutes: number }, now: number): FocusRun => {
  const minutes = Math.max(1, Math.min(FOCUS.max, Math.round(o.minutes) || FOCUS.usual));
  return { ...o, id: uid(), minutes, startedAt: now, endsAt: now + minutes * MIN, left: minutes * MIN, paused: false, touched: now };
};
export const timeLeft = (r: FocusRun, now: number) => (r.done ? 0 : Math.max(0, Math.min(r.minutes * MIN, r.paused ? r.left : r.endsAt - now)));
export const pauseRun = (r: FocusRun, now: number): FocusRun => ({ ...r, paused: true, left: timeLeft(r, now), touched: now });
export const resumeRun = (r: FocusRun, now: number): FocusRun => ({ ...r, paused: false, endsAt: now + r.left, touched: now });
export const isOver = (r: FocusRun, now: number) => !r.done && !r.paused && r.endsAt <= now;
/** Finished when the time ran out, even if nobody was looking then. */
export const finishRun = (r: FocusRun): FocusRun => ({ ...r, done: true, touched: r.endsAt });
/** Whole minutes of work so far. */
export const minutesDone = (r: FocusRun, now: number) => (r.done ? r.minutes : Math.floor((r.minutes * MIN - timeLeft(r, now)) / MIN));

/**
 * Whether the open list should wait for this session before it closes. A session
 * that runs past midnight belongs to the day it began, so its task can still be
 * ticked for that day. A paused session does not hold the day.
 */
export const holdsDay = (r: FocusRun | null, now: number) => !!r && (r.done ? now - r.touched < GRACE : !r.paused && now < r.endsAt + GRACE);

/** Reads a stored session. Returns null for anything that is not one. */
export function openRun(raw: string | null): FocusRun | null {
  try {
    const r = JSON.parse(raw ?? 'null') as FocusRun | null;
    const n = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
    if (!r || typeof r.id !== 'string' || typeof r.label !== 'string' || !PLACE_IDS.includes(r.place) || ![r.minutes, r.startedAt, r.endsAt, r.left, r.touched].every(n)) return null;
    return r.minutes >= 1 && r.minutes <= FOCUS.max ? r : null;
  } catch { return null; }
}
/**
 * What to do with a stored session when the page opens. `show` goes back to it.
 * One that ended or was paused long ago is only written down: `minutes` is what it was worth.
 */
export function reopen(r: FocusRun, now: number): { show: FocusRun } | { show: null; minutes: number } {
  if (r.done) return now - r.touched < GRACE ? { show: r } : { show: null, minutes: 0 };
  if (r.paused) return now - r.touched < 12 * HOUR ? { show: r } : { show: null, minutes: minutesDone(r, now) };
  if (now < r.endsAt + HOUR) return { show: r };
  return { show: null, minutes: r.minutes };
}

export const spanText = (m: number) => {
  const h = Math.floor(m / 60), rest = m % 60;
  return [h && `${h} hour${h > 1 ? 's' : ''}`, (rest || !h) && `${rest} minute${rest === 1 ? '' : 's'}`].filter(Boolean).join(' ');
};
export const clockText = (ms: number) => {
  const t = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(t % 60)}` : `${m}:${two(t % 60)}`;
};
