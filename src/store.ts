import { create } from 'zustand';
import { today } from './engine/dates';
import * as E from './engine/engine';
import { openBackup, openStored } from './engine/save';
import type { CloseReport } from './engine/engine';
import { fieldAfter } from './engine/params';
import type { GameState, GoalDraft, Look, ShopId } from './engine/types';
import type { Quality } from './world/post';
import type { PlaceId } from './world/World';
import { sound } from './audio/audio';

export interface Settings {
  sound: boolean; volume: number; music: number;
  sky: 'tasks' | 'clock'; quality: 'auto' | Quality; motion: 'system' | 'full' | 'reduced'; theme: 'dark' | 'light';
}
const DEFAULTS: Settings = { sound: false, volume: 0.8, music: 0.7, sky: 'tasks', quality: 'auto', motion: 'system', theme: 'dark' };

export type View = 'intro' | 'setup' | 'home' | 'walk' | 'focus' | 'photo' | 'closing' | 'result' | 'over';
export type Tab = 'today' | 'habits' | 'goals' | 'farm' | 'kolams';
export type Dialog = null | 'settings' | 'checkin' | 'focus' | 'help' | 'away' | 'goaldone';
export interface FocusRun { place: PlaceId; label: string; taskId?: string; minutes: number; endsAt: number; left: number; paused: boolean; done?: boolean }
export interface Toast { id: string; text: string; undo?: () => void }

interface State {
  game: GameState | null; settings: Settings; view: View; tab: Tab; dialog: Dialog; open: boolean;
  preview: number | null; report: CloseReport | null; away: CloseReport[]; focus: FocusRun | null; toasts: Toast[]; draftLook: Look | null; focusPlace: PlaceId | null; focusTask: string | null; said: string; brokenSave: boolean;
  /** The goal the "goal done" message is about. */
  goalDone: E.GoalFinished | null;
  set: (p: Partial<State>) => void; setSettings: (p: Partial<Settings>) => void;
  begin: (s: Omit<E.Setup, 'startDate'>) => void; load: (file: string) => boolean; reset: () => void;
  addTask: (title: string, o?: { goalId?: string; stepId?: string }) => void; linkTask: (id: string, goalId?: string) => void; toggle: (id: string) => { done: boolean } | null; editTask: (id: string, title: string) => void; removeTask: (id: string) => void;
  addHabit: (title: string, goal: boolean) => void; toggleHabit: (id: string) => { done: boolean } | null; editHabit: (id: string, p: { title?: string; goal?: boolean }) => void; removeHabit: (id: string) => void;
  toggleStep: (id: string) => void; addStep: (goalId: string, title: string) => void; addGoal: (d: GoalDraft) => void; editGoal: (id: string, title: string) => void; removeGoal: (id: string) => void; nameFarmer: (name: string) => void; removeStep: (id: string) => void; stepToday: (id: string) => void;
  setWeekGoal: (title: string) => void; toggleWeekGoal: (week: number) => void; planRest: (on: boolean) => void; buy: (id: ShopId) => boolean;
  settleAway: () => void; pause: (days: number) => void; carry: (yes: boolean) => void; next: (goals: GoalDraft[]) => void; logFocus: (r: FocusRun, minutes: number) => void;
  toast: (text: string, undo?: () => void) => void; say: (text: string) => void;
}

const KEY = 'growlist.v1';
/** The save as it was before it was moved to version 3, kept in case anything went wrong with it. */
const OLD = `${KEY}.before-v3`;
const raw = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
const first = openStored(raw, today()); const settings = { ...DEFAULTS, ...(first.settings as Partial<Settings>) };
/** Puts a save aside before anything can write over it, without replacing one that is already there. */
function keep(key: string) { try { if (!raw) return true; const there = localStorage.getItem(key); if (there !== raw) localStorage.setItem(there === null ? key : `${key}.${Date.now()}`, raw); return true; } catch { return false; } }
/** False when the only copy of an unreadable or old save could not be set aside. Nothing is written until the person starts or opens a farm. */
let safe = first.broken ? keep(`${KEY}.unreadable`) : first.migrated ? keep(OLD) : true;

export const useStore = create<State>()((set, get) => {
  const game = (f: (g: GameState) => GameState | void) => { const g = get().game; if (!g) return; const c = structuredClone(g); set({ game: E.refresh(f(c) ?? c) }); };
  return {
    game: first.game, settings, brokenSave: first.broken, view: first.game ? (first.game.season.status === 'growing' ? 'home' : 'over') : 'intro', tab: 'today', dialog: null, open: true, preview: null, report: null, away: [], focus: null, toasts: [], draftLook: null, focusPlace: null, focusTask: null, said: '', goalDone: null,
    set: (p) => set(p),
    setSettings: (p) => set({ settings: { ...get().settings, ...p } }),
    begin: (s) => { safe = true; set({ game: E.newGame({ ...s, startDate: today() }), view: 'home', tab: 'today', open: true, draftLook: null, dialog: null }); },
    load: (file) => { const g = openBackup(file, today()); if (!g) return false; safe = true; set({ game: g, view: g.season.status === 'growing' ? 'home' : 'over', tab: 'today', dialog: null, preview: null, report: null, away: [], focus: null, draftLook: null }); return true; },
    reset: () => { try { localStorage.removeItem(OLD); localStorage.removeItem(`${KEY}.before-v2`); } catch { /* storage is off */ } set({ game: null, view: 'intro', dialog: null, preview: null, report: null, away: [], focus: null }); },

    addTask: (title, o = {}) => game((g) => {
      g.tasks.push({ id: E.uid(), title: title.trim(), day: E.listDay(g.season), done: false, ...(o.goalId ? { goalId: o.goalId } : {}), ...(o.stepId ? { stepId: o.stepId } : {}) });
    }),
    linkTask: (id, goalId) => game((g) => E.linkTask(g, id, goalId)),
    toggle: (id) => { const g = get().game; if (!g) return null; const r = E.toggleTask(g, id); set({ game: r.state, ...(r.completed ? { dialog: 'goaldone' as Dialog, goalDone: r.completed } : {}) }); return { done: r.done }; },
    editTask: (id, title) => game((g) => { const t = g.tasks.find((x) => x.id === id); if (t && title.trim()) t.title = title.trim(); }),
    removeTask: (id) => {
      const g = get().game; const t = g?.tasks.find((x) => x.id === id); if (!g || !t) return;
      game((c) => { c.tasks = c.tasks.filter((x) => x.id !== id); });
      get().toast('Task deleted.', () => game((c) => { if (!c.tasks.some((x) => x.id === id)) c.tasks.push(t); }));
    },
    addHabit: (title, goal) => game((g) => { g.habits.push({ id: E.uid(), title: title.trim(), goal, done: {}, createdKey: E.dayKey(g.season.n, E.listDay(g.season)) }); }),
    toggleHabit: (id) => { let done = false; game((g) => { const h = g.habits.find((x) => x.id === id); if (!h) return; const k = E.dayKey(g.season.n, E.listDay(g.season)); if (h.done[k]) delete h.done[k]; else { h.done[k] = true; done = true; } }); return { done }; },
    editHabit: (id, p) => game((g) => { const h = g.habits.find((x) => x.id === id); if (h) Object.assign(h, p.title !== undefined ? { ...p, title: p.title.trim() || h.title } : p); }),
    removeHabit: (id) => { const g = get().game; const i = g?.habits.findIndex((x) => x.id === id) ?? -1; if (!g || i < 0) return; const h = g.habits[i]; game((c) => { c.habits.splice(i, 1); }); get().toast('Habit deleted.', () => game((c) => { c.habits.splice(i, 0, h); })); },
    toggleStep: (id) => { const g = get().game; const s = g && E.findStep(g, id)?.step; if (!g || !s) return; const r = E.setStep(g, id, !s.done); set({ game: r.state, ...(r.completed ? { dialog: 'goaldone' as Dialog, goalDone: r.completed } : {}) }); },
    addStep: (goalId, title) => game((g) => { const x = E.findGoal(g, goalId); if (!x) return; if (x.steps.filter((y) => !y.stretch).length >= E.RULES.maxSteps && !x.completedDay) { get().toast('A goal can have up to 10 steps.'); return; } x.steps.push({ id: E.uid(), title: title.trim(), done: false, ...(x.completedDay ? { stretch: true } : {}) }); }),
    addGoal: (d) => game((g) => E.addGoal(g, d)),
    editGoal: (id, title) => game((g) => { const x = E.findGoal(g, id); if (x && title.trim()) x.title = title.trim(); }),
    removeGoal: (id) => { const g = get().game; if (!g) return; const n = E.removeGoal(g, id); if (n === g) return; set({ game: n }); get().toast('Goal deleted. Its tasks are still on your list.', () => game((c) => E.restoreGoal(c, g, id))); },
    nameFarmer: (name) => game((g) => { g.farmerName = name.trim(); }),
    removeStep: (id) => { const g = get().game, f = g && E.findStep(g, id); if (!f) return; if (!f.step.stretch && f.goal.steps.filter((x) => !x.stretch).length <= E.RULES.minSteps) { get().toast('A goal needs at least 3 steps. Add another before deleting this one.'); return; } game((c) => E.removeStep(c, id)); },
    stepToday: (id) => { const g = get().game; const f = g && E.findStep(g, id); if (!g || !f) return; if (g.tasks.some((t) => t.stepId === id && t.day === E.listDay(g.season))) return; get().addTask(f.step.title, { goalId: f.goal.id, stepId: id }); get().toast('Added to today.'); },
    setWeekGoal: (title) => game((g) => { const w = E.weekOf(g.season.day); const x = g.weekGoals.find((y) => y.week === w); if (x) x.title = title.trim(); else g.weekGoals.push({ week: w, title: title.trim(), done: false }); }),
    toggleWeekGoal: (week) => game((g) => { const x = g.weekGoals.find((y) => y.week === week); if (x) x.done = !x.done; }),
    planRest: (on) => game((g) => { g.season.restPlanned = on; }),
    buy: (id) => { const g = get().game; if (!g) return false; const n = E.buy(g, id); if (n === g) return false; set({ game: n }); return true; },

    settleAway: () => {
      const { game: g, view } = get(); if (!g || view === 'closing' || view === 'result' || view === 'focus') return;
      const { state, reports } = E.settle(g, today()); if (!reports.length) return; const last = reports.at(-1)!;
      // The end of a season gets its scene. Other days get a short summary.
      set({ game: state, away: reports, preview: null, ...(last.seasonOver ? { report: last, view: 'closing' as View, dialog: null, draftLook: null } : { dialog: 'away' as Dialog, view: 'home' as View }) });
    },
    pause: (days) => game((g) => E.pause(g, today(), days)),
    carry: (yes) => game((g) => E.carryOver(g, yes)),
    next: (goals) => { const g = get().game; if (!g) return; set({ game: E.nextSeason(g, goals, today()), view: 'home', tab: 'today', report: null, dialog: null, preview: null }); },
    logFocus: (r, minutes) => game((g) => { if (minutes >= 1) g.focus.push({ id: E.uid(), minutes, label: r.label, place: r.place, at: Date.now() }); }),
    toast: (text, undo) => { const id = E.uid(); set({ toasts: [...get().toasts.slice(-2), { id, text, undo }] }); setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), undo ? 7000 : 4200); },
    say: (said) => set({ said }),
  };
});

let saved = ''; let warned = false;
const persist = (s: State) => {
  if (!safe) { if (s.game && !warned) { warned = true; setTimeout(() => s.toast('This browser is not saving data. Download a backup from Settings.')); } return; }
  const j = JSON.stringify({ game: s.game, settings: s.settings }); if (j === saved) return; saved = j;
  try { localStorage.setItem(KEY, j); } catch { if (!warned) { warned = true; s.toast('This browser is not saving data. Download a backup from Settings.'); } }
};
useStore.subscribe((s) => { persist(s); sound.setVolume(s.settings.volume); });
if (first.migrated) persist(useStore.getState());
// Another tab saved. Follow it, or this tab would later close the day from an old list and write over the newer one.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue || e.newValue === saved) return; const d = openStored(e.newValue, today()); if (d.broken) return; saved = e.newValue; const { view, game } = useStore.getState(); const g = d.game;
  const v: View = !g ? 'intro' : g.season.status !== 'growing' ? (view === 'closing' || view === 'result' ? view : 'over') : !game || game.season.status !== 'growing' ? 'home' : view;
  useStore.setState({ game: g, settings: { ...DEFAULTS, ...(d.settings as Partial<Settings>) }, view: v, ...(v !== view ? { dialog: null, preview: null, report: null, focus: null, draftLook: null } : {}) });
});
/** The field after `day` days, with today's job as far as it has got. */
export const field = (g: GameState, day = E.closedDays(g.season)) => fieldAfter(g.season, day, E.liveShare(g));
/** The list as one row of lamps: tasks first, then habits. */
export const lampsOf = (g: GameState) => [...g.tasks.filter((t) => t.day === E.listDay(g.season)).map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, done: t.done })), ...g.habits.map((h) => ({ kind: 'habit' as const, id: h.id, title: h.title, done: E.isHabitDone(h, g.season) }))];
