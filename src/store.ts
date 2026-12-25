import { create } from 'zustand';
import { today } from './engine/dates';
import * as E from './engine/engine';
import type { CloseReport } from './engine/engine';
import { closedDays, fieldAfter } from './engine/params';
import type { GameState, Look, ShopId, Task } from './engine/types';
import type { Quality } from './world/post';
import type { PlaceId } from './world/World';
import { sound } from './audio/audio';

export interface Settings {
  sound: boolean; volume: number; music: number;
  /** Close days at midnight instead of with the button. */
  auto: boolean; endsAt: number;
  sky: 'tasks' | 'clock'; quality: 'auto' | Quality; motion: 'system' | 'full' | 'reduced'; theme: 'dark' | 'light';
}
const DEFAULTS: Settings = { sound: false, volume: 0.8, music: 0.7, auto: false, endsAt: 0, sky: 'tasks', quality: 'auto', motion: 'system', theme: 'dark' };

export type View = 'intro' | 'setup' | 'home' | 'walk' | 'focus' | 'photo' | 'closing' | 'result' | 'over';
export type Tab = 'today' | 'habits' | 'goals' | 'farm' | 'kolams';
export type Dialog = null | 'settings' | 'checkin' | 'focus' | 'help' | 'away' | 'goaldone';
export interface FocusRun { place: PlaceId; label: string; taskId?: string; minutes: number; endsAt: number; left: number; paused: boolean; done?: boolean }
export interface Toast { id: string; text: string; undo?: () => void }

interface State {
  game: GameState | null; settings: Settings; view: View; tab: Tab; dialog: Dialog; open: boolean;
  preview: number | null; report: CloseReport | null; away: CloseReport[]; focus: FocusRun | null; toasts: Toast[]; draftLook: Look | null; focusPlace: PlaceId | null; focusTask: string | null; said: string; brokenSave: boolean;
  set: (p: Partial<State>) => void; setSettings: (p: Partial<Settings>) => void;
  begin: (s: Omit<E.Setup, 'startDate'>) => void; load: (g: GameState) => void; reset: () => void;
  addTask: (title: string, o?: { goal?: boolean; stepId?: string }) => void; toggle: (id: string) => { done: boolean } | null; editTask: (id: string, title: string) => void; removeTask: (id: string) => void;
  addHabit: (title: string, goal: boolean) => void; toggleHabit: (id: string) => { done: boolean } | null; editHabit: (id: string, p: { title?: string; goal?: boolean }) => void; removeHabit: (id: string) => void;
  toggleStep: (id: string) => void; addStep: (title: string) => void; editGoal: (title: string) => void; removeStep: (id: string) => void; stepToday: (id: string) => void;
  setWeekGoal: (title: string) => void; toggleWeekGoal: (week: number) => void; planRest: (on: boolean) => void; buy: (id: ShopId) => boolean;
  close: () => CloseReport | null; settleAway: () => void; pause: (days: number) => void; next: (goal: string, steps: string[]) => void; logFocus: (r: FocusRun, minutes: number) => void;
  toast: (text: string, undo?: () => void) => void; say: (text: string) => void;
}

const KEY = 'growlist.v1';
function read(): { game: GameState | null; settings: Settings; broken: boolean } {
  try {
    const raw = localStorage.getItem(KEY); if (!raw) return { game: null, settings: DEFAULTS, broken: false };
    const d = JSON.parse(raw) as { game?: GameState; settings?: Partial<Settings> };
    return { game: isGame(d.game) ? d.game : null, settings: { ...DEFAULTS, ...d.settings }, broken: !!d.game && !isGame(d.game) };
  } catch { return { game: null, settings: DEFAULTS, broken: true }; }
}
/** An unreadable save is set aside before anything can write over it. */
function keepBroken() { try { const raw = localStorage.getItem(KEY); if (raw) localStorage.setItem(`${KEY}.unreadable`, raw); } catch { /* storage is off */ } }
export function isGame(g: unknown): g is GameState {
  const x = g as GameState | undefined;
  return !!x && x.v === 1 && !!x.season && typeof x.season.day === 'number' && Array.isArray(x.season.results) && Array.isArray(x.tasks) && Array.isArray(x.habits) && Array.isArray(x.ledger) && !!x.goal && Array.isArray(x.goal.steps) && Array.isArray(x.owned) && Array.isArray(x.kolams) && Array.isArray(x.focus) && Array.isArray(x.past) && Array.isArray(x.badges) && Array.isArray(x.weekGoals);
}
const first = read(); if (first.broken) keepBroken();
/** In midnight mode the list locks at noon: later tasks are extras, and unfinished ones cannot be deleted. */
export const locked = (s: { settings: Settings; game: GameState | null }) => !!s.game && s.settings.auto && E.dateOfDay(s.game.season) === today(s.settings.endsAt) && new Date(Date.now() - s.settings.endsAt * 36e5).getHours() >= 12;
const isPaused = (g: GameState, endsAt: number) => !!g.season.pausedUntil && g.season.pausedUntil > today(endsAt);

export const useStore = create<State>()((set, get) => {
  const game = (f: (g: GameState) => GameState | void) => { const g = get().game; if (!g) return; const c = structuredClone(g); set({ game: f(c) ?? c }); };
  return {
    game: first.game, settings: first.settings, brokenSave: first.broken, view: first.game ? (first.game.season.status === 'growing' ? 'home' : 'over') : 'intro', tab: 'today', dialog: null, open: true, preview: null, report: null, away: [], focus: null, toasts: [], draftLook: null, focusPlace: null, focusTask: null, said: '',
    set: (p) => set(p),
    setSettings: (p) => {
      const g = get().game; set({ settings: { ...get().settings, ...p } });
      // Turning midnight mode on lines the season up with the calendar, so no days are lost.
      if (p.auto && g) game((c) => { c.season.startDate = shift(today(get().settings.endsAt), 1 - c.season.day); });
    },
    begin: (s) => { set({ game: E.newGame({ ...s, startDate: today(get().settings.endsAt) }), view: 'home', tab: 'today', open: true, draftLook: null, dialog: null }); },
    load: (g) => set({ game: g, view: g.season.status === 'growing' ? 'home' : 'over', tab: 'today', dialog: null, preview: null }),
    reset: () => set({ game: null, view: 'intro', dialog: null, preview: null, report: null, focus: null }),

    addTask: (title, o = {}) => game((g) => {
      const day = g.season.day; const extra = locked(get()) || g.tasks.filter((t) => t.day === day && !t.extra).length >= E.RULES.maxTasks;
      g.tasks.push({ id: E.uid(), title: title.trim(), day, done: false, goal: !!o.goal || !!o.stepId, stepId: o.stepId, ...(extra ? { extra } : {}) });
      if (extra) get().toast(locked(get()) ? 'Added as an extra. The list locked at noon, so it won’t count against today.' : 'Added as an extra. Up to 7 tasks count each day.');
    }),
    toggle: (id) => { const g = get().game; if (!g) return null; const r = E.toggleTask(g, id); set({ game: r.state, ...(r.completed ? { dialog: 'goaldone' as Dialog } : {}) }); return { done: r.done }; },
    editTask: (id, title) => game((g) => { const t = g.tasks.find((x) => x.id === id); if (t && title.trim()) t.title = title.trim(); }),
    removeTask: (id) => {
      const g = get().game; const t = g?.tasks.find((x) => x.id === id); if (!g || !t) return;
      if (locked(get()) && !t.done && !t.extra) { get().toast('The list locked at noon, so this still counts today.'); return; }
      game((c) => { c.tasks = c.tasks.filter((x) => x.id !== id); });
      get().toast('Task deleted.', () => game((c) => { if (!c.tasks.some((x) => x.id === id)) c.tasks.push(t as Task); }));
    },
    addHabit: (title, goal) => game((g) => { g.habits.push({ id: E.uid(), title: title.trim(), goal, done: {}, createdKey: E.dayKey(g.season.n, g.season.day) }); }),
    toggleHabit: (id) => { let done = false; game((g) => { const h = g.habits.find((x) => x.id === id); if (!h) return; const k = E.dayKey(g.season.n, g.season.day); if (h.done[k]) delete h.done[k]; else { h.done[k] = true; done = true; } }); return { done }; },
    editHabit: (id, p) => game((g) => { const h = g.habits.find((x) => x.id === id); if (h) Object.assign(h, p.title !== undefined ? { ...p, title: p.title.trim() || h.title } : p); }),
    removeHabit: (id) => { const g = get().game; const i = g?.habits.findIndex((x) => x.id === id) ?? -1; if (!g || i < 0) return; const h = g.habits[i]; if (locked(get()) && !E.isHabitDone(h, g.season)) { get().toast('The list locked at noon. You can delete this habit tomorrow.'); return; } game((c) => { c.habits.splice(i, 1); }); get().toast('Habit deleted.', () => game((c) => { c.habits.splice(i, 0, h); })); },
    toggleStep: (id) => { const g = get().game; const s = g?.goal.steps.find((x) => x.id === id); if (!g || !s) return; const r = E.setStep(g, id, !s.done); set({ game: r.state, ...(r.completed ? { dialog: 'goaldone' as Dialog } : {}) }); },
    addStep: (title) => game((g) => { if (g.goal.steps.filter((x) => !x.stretch).length >= E.RULES.maxSteps && !g.goal.completedDay) { get().toast('A goal can have up to 10 steps.'); return; } g.goal.steps.push({ id: E.uid(), title: title.trim(), done: false, ...(g.goal.completedDay ? { stretch: true } : {}) }); }),
    editGoal: (title) => game((g) => { if (title.trim()) g.goal.title = title.trim(); }),
    removeStep: (id) => { const g = get().game; if (!g) return; const s = g.goal.steps.find((x) => x.id === id); if (!s) return; if (!s.stretch && g.goal.steps.filter((x) => !x.stretch).length <= E.RULES.minSteps) { get().toast('A goal needs at least 3 steps. Add another before deleting this one.'); return; } game((c) => { c.goal.steps = c.goal.steps.filter((x) => x.id !== id); c.tasks = c.tasks.filter((t) => t.stepId !== id || t.day !== c.season.day); }); },
    stepToday: (id) => { const g = get().game; const s = g?.goal.steps.find((x) => x.id === id); if (!g || !s) return; if (g.tasks.some((t) => t.stepId === id && t.day === g.season.day)) return; get().addTask(s.title, { stepId: id }); get().toast('Added to today.'); },
    setWeekGoal: (title) => game((g) => { const w = E.weekOf(g.season.day); const x = g.weekGoals.find((y) => y.week === w); if (x) x.title = title.trim(); else g.weekGoals.push({ week: w, title: title.trim(), done: false }); }),
    toggleWeekGoal: (week) => game((g) => { const x = g.weekGoals.find((y) => y.week === week); if (x) x.done = !x.done; }),
    planRest: (on) => game((g) => { g.season.restPlanned = on; }),
    buy: (id) => { const g = get().game; if (!g) return false; const n = E.buy(g, id); if (n === g) return false; set({ game: n }); return true; },

    close: () => { const g = get().game; if (!g) return null; const { state, report } = E.closeDay(g, g.season.day); if (report) set({ game: state, report, view: 'closing', dialog: null, preview: null, focus: null }); return report; },
    settleAway: () => {
      const { settings, view } = get(); let g = get().game; if (!g || !settings.auto || view === 'closing' || view === 'result' || view === 'focus') return; const now = today(settings.endsAt); if (isPaused(g, settings.endsAt)) return;
      const out: CloseReport[] = []; while (g.season.status === 'growing' && E.dateOfDay(g.season) < now) { const r = E.closeDay(g, g.season.day); if (!r.report) break; g = r.state; out.push(r.report); }
      if (out.length) set({ game: g, away: out, dialog: 'away', view: g.season.status === 'growing' ? 'home' : view, preview: null });
    },
    pause: (days) => game((g) => { g.season.startDate = shift(g.season.startDate, days); g.season.pauseUsed = true; g.season.pausedUntil = shift(today(get().settings.endsAt), days); }),
    next: (goal, steps) => { const g = get().game; if (!g) return; set({ game: E.nextSeason(g, goal, steps, today(get().settings.endsAt)), view: 'home', tab: 'today', report: null, dialog: null, preview: null }); },
    logFocus: (r, minutes) => game((g) => { if (minutes >= 1) g.focus.push({ id: E.uid(), minutes, label: r.label, place: r.place, at: Date.now() }); }),
    toast: (text, undo) => { const id = E.uid(); set({ toasts: [...get().toasts.slice(-2), { id, text, undo }] }); setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), undo ? 7000 : 4200); },
    say: (said) => set({ said }),
  };
});
function shift(d: string, n: number) { const [y, m, day] = d.split('-').map(Number); const x = new Date(y, m - 1, day + n); return today(0, x); }

let saved = ''; let warned = false;
useStore.subscribe((s) => {
  const j = JSON.stringify({ game: s.game, settings: s.settings }); if (j === saved) return; saved = j;
  try { localStorage.setItem(KEY, j); } catch { if (!warned) { warned = true; s.toast('This browser is not saving data. Download a backup from Settings.'); } }
  sound.setVolume(s.settings.volume);
});
/** The field after `day` days, with today's job as far as it has got. */
export const field = (g: GameState, day = closedDays(g.season)) => fieldAfter(g.season, day, E.dayTally(g).frac);
/** The list as one row of lamps: tasks first, then habits. */
export const lampsOf = (g: GameState) => [...g.tasks.filter((t) => t.day === g.season.day).map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, done: t.done })), ...g.habits.map((h) => ({ kind: 'habit' as const, id: h.id, title: h.title, done: E.isHabitDone(h, g.season) }))];
