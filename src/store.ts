import { create } from 'zustand';
import { longDate, today } from './engine/dates';
import * as E from './engine/engine';
import { addNews, morningDue, openSeen, tour as tourOf, type Seen } from './engine/paatti';
import { fertilizerLine, jobLine } from './engine/reminders';
import { openBackup, openStored } from './engine/save';
import type { CloseReport } from './engine/engine';
import { fieldAfter } from './engine/params';
import type { GameState, GoalDraft, Look, ShopId, PlotId } from './engine/types';
import type { Quality } from './world/post';
import { finishRun, holdsDay, isOver, minutesDone, newRun, openRun, reopen, spanText, type FocusRun, type PlaceId } from './engine/focus';
import { sound } from './audio/audio';

export interface Settings {
  sound: boolean; volume: number; music: number;
  quality: 'auto' | Quality; motion: 'system' | 'full' | 'reduced'; theme: 'dark' | 'light';
  /** Notifications while the site is open. Off until the person turns them on. */
  reminders?: boolean;
}
const DEFAULTS: Settings = { sound: false, volume: 0.8, music: 0.7, quality: 'auto', motion: 'system', theme: 'dark' };

export type View = 'intro' | 'setup' | 'home' | 'place' | 'focus' | 'photo' | 'closing' | 'result' | 'over';
export type Tab = 'today' | 'habits' | 'goals' | 'kolams';
export type Dialog = null | 'settings' | 'checkin' | 'focus' | 'help' | 'morning' | 'goaldone' | 'pause' | 'farm' | 'shop';
/** What the person has chosen so far, on the way to a focus session. */
export interface FocusDraft { label: string; taskId?: string; minutes: number; place?: PlaceId }
export interface Toast { id: string; text: string; undo?: () => void }

interface State {
  game: GameState | null; settings: Settings; view: View; tab: Tab; dialog: Dialog; open: boolean;
  preview: number | null; report: CloseReport | null; /** The closed days Paatti is telling about. */ news: CloseReport[]; /** The stop from which she offers to show someone around, in the morning message. */ offer: number | null; /** The open stop of the tour, or null. */ tour: number | null; focus: FocusRun | null; toasts: Toast[]; draftLook: Look | null; focusPlace: PlaceId | null; focusTask: string | null; focusDraft: FocusDraft | null; closedInFocus: boolean; said: string; brokenSave: boolean;
  /** The goal the "goal done" message is about. */
  goalDone: E.GoalFinished | null;
  set: (p: Partial<State>) => void; setSettings: (p: Partial<Settings>) => void;
  begin: (s: Omit<E.Setup, 'startDate'>) => void; load: (file: string) => boolean; reset: () => void;
  addTask: (title: string, o?: { goalId?: string; stepId?: string }) => void; linkTask: (id: string, goalId?: string) => void; toggle: (id: string) => { done: boolean } | null; editTask: (id: string, title: string) => void; removeTask: (id: string) => void;
  addHabit: (title: string, goal: boolean) => void; toggleHabit: (id: string) => { done: boolean } | null; editHabit: (id: string, p: { title?: string; goal?: boolean }) => void; removeHabit: (id: string) => void;
  toggleStep: (id: string) => void; addStep: (goalId: string, title: string) => void; addGoal: (d: GoalDraft) => void; editGoal: (id: string, title: string) => void; removeGoal: (id: string) => void; nameFarmer: (name: string) => void; removeStep: (id: string) => void; stepToday: (id: string) => void;
  setWeekGoal: (title: string) => void; toggleWeekGoal: (week: number) => void; planRest: (on: boolean) => void; buy: (id: ShopId, plot?: PlotId) => boolean;
  settleAway: () => void; /** Paatti's morning news, if it is time for it and nothing else is going on. */ greet: () => void; /** Opens one stop of the tour, which also starts it. */ goTo: (stop: number) => void; endTour: () => void; pause: (days: number, reason: string) => boolean; endPause: () => void; carry: (yes: boolean) => void; next: (goals: GoalDraft[]) => void; startFocus: (d: FocusDraft & { place: PlaceId }) => void; setRun: (r: FocusRun) => void; finishFocus: () => void; leaveFocus: () => void;
  toast: (text: string, undo?: () => void) => void; say: (text: string) => void;
}

const KEY = 'growlist.v1';
/** The save as it was before it was moved to version 3, kept in case anything went wrong with it. */
const OLD = `${KEY}.before-v3`;
const raw = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
const first = openStored(raw, today());
/** The sky always follows the clock now, so the old choice is dropped from saved settings. */
const openSettings = ({ sky: _sky, ...saved }: Record<string, unknown>): Settings => ({ ...DEFAULTS, ...(saved as Partial<Settings>) });
const settings = openSettings(first.settings);
/** The running focus session has its own key, so a reload or another tab can find it and backups leave it out. */
const RUN = `${KEY}.focus`;
/** What Paatti already said. All tabs share it. Without storage it is remembered until the page closes. */
const SEEN = `${KEY}.paatti`;
let seenHere: Seen = {};
const readSeen = (): Seen => { try { const raw = localStorage.getItem(SEEN); return raw === null ? seenHere : openSeen(raw); } catch { return seenHere; } };
const writeSeen = (p: Partial<Seen>) => { seenHere = { ...readSeen(), ...p }; try { localStorage.setItem(SEEN, JSON.stringify(seenHere)); } catch { /* only this tab knows */ } };
/** She waits while the page is hidden, or while someone is in the middle of typing. */
const busy = () => { if (typeof document === 'undefined') return false; const a = document.activeElement; return document.visibilityState === 'hidden' || !!document.querySelector('dialog[open]:not(.morning)') || (a instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'file'].includes(a.type) && !!a.value); };
const storedRun = (): FocusRun | null => { try { return openRun(localStorage.getItem(RUN)); } catch { return null; } };
/** Puts a save aside before anything can write over it, without replacing one that is already there. */
function keep(key: string) { try { if (!raw) return true; const there = localStorage.getItem(key); if (there !== raw) localStorage.setItem(there === null ? key : `${key}.${Date.now()}`, raw); return true; } catch { return false; } }
/** False when the only copy of an unreadable or old save could not be set aside. Nothing is written until the person starts or opens a farm. */
let safe = first.broken ? keep(`${KEY}.unreadable`) : first.migrated ? keep(OLD) : true;

export const useStore = create<State>()((set, get) => {
  const game = (f: (g: GameState) => GameState | void) => { const g = get().game; if (!g) return; const c = structuredClone(g); set({ game: E.refresh(f(c) ?? c) }); };
  /** True while the farm is paused. Nothing can be ticked then, or the farm would not really be standing still. */
  const still = () => { const g = get().game; if (!g || !E.isPaused(g.season, today())) return false; get().toast(`The farm is paused until ${longDate(g.season.pausedUntil!)}. End the pause to tick things off.`); return true; };
  /** Writes down a session once, however many tabs are showing it. */
  const log = (r: FocusRun, minutes: number) => { if (minutes >= 1 && !get().game?.focus.some((x) => x.id === r.id)) game((g) => { g.focus.push({ id: r.id, minutes, label: r.label, place: r.place, at: Math.min(Date.now(), r.done ? r.endsAt : Date.now()) }); }); };
  return {
    game: first.game, settings, brokenSave: first.broken, view: first.game ? (first.game.season.status === 'growing' ? 'home' : 'over') : 'intro', tab: 'today', dialog: null, open: true, preview: null, report: null, news: [], offer: null, tour: null, focus: null, toasts: [], draftLook: null, focusPlace: null, focusTask: null, focusDraft: null, closedInFocus: false, said: '', goalDone: null,
    set: (p) => set(p),
    setSettings: (p) => set({ settings: { ...get().settings, ...p } }),
    begin: (s) => { safe = true; set({ game: E.newGame({ ...s, startDate: today() }), view: 'home', tab: 'today', open: true, draftLook: null, dialog: null }); writeSeen({ morning: today(), news: [] }); get().goTo(0); },
    load: (file) => { const g = openBackup(file, today()); if (!g) return false; safe = true; writeSeen({ news: [] }); set({ game: g, view: g.season.status === 'growing' ? 'home' : 'over', tab: 'today', dialog: null, preview: null, report: null, news: [], tour: null, focus: null, draftLook: null }); return true; },
    reset: () => { try { localStorage.removeItem(OLD); localStorage.removeItem(RUN); localStorage.removeItem(SEEN); localStorage.removeItem(`${KEY}.before-v2`); } catch { /* storage is off */ } seenHere = {}; set({ game: null, view: 'intro', dialog: null, preview: null, report: null, news: [], tour: null, focus: null }); },

    addTask: (title, o = {}) => game((g) => {
      g.tasks.push({ id: E.uid(), title: title.trim(), day: E.listDay(g.season), done: false, ...(o.goalId ? { goalId: o.goalId } : {}), ...(o.stepId ? { stepId: o.stepId } : {}) });
    }),
    linkTask: (id, goalId) => game((g) => E.linkTask(g, id, goalId)),
    toggle: (id) => { const g = get().game; if (!g || still()) return null; const r = E.toggleTask(g, id); set({ game: r.state, ...(r.completed ? { dialog: 'goaldone' as Dialog, goalDone: r.completed } : {}) }); return { done: r.done }; },
    editTask: (id, title) => game((g) => { const t = g.tasks.find((x) => x.id === id); if (t && title.trim()) t.title = title.trim(); }),
    removeTask: (id) => {
      const g = get().game; const t = g?.tasks.find((x) => x.id === id); if (!g || !t) return;
      game((c) => { c.tasks = c.tasks.filter((x) => x.id !== id); });
      get().toast('Task deleted.', () => game((c) => { if (!c.tasks.some((x) => x.id === id)) c.tasks.push(t); }));
    },
    addHabit: (title, goal) => game((g) => { g.habits.push({ id: E.uid(), title: title.trim(), goal, done: {}, createdKey: E.dayKey(g.season.n, E.listDay(g.season)) }); }),
    toggleHabit: (id) => { if (still()) return null; let done = false; game((g) => { const h = g.habits.find((x) => x.id === id); if (!h) return; const k = E.dayKey(g.season.n, E.listDay(g.season)); if (h.done[k]) delete h.done[k]; else { h.done[k] = true; done = true; } }); return { done }; },
    editHabit: (id, p) => game((g) => { const h = g.habits.find((x) => x.id === id); if (h) Object.assign(h, p.title !== undefined ? { ...p, title: p.title.trim() || h.title } : p); }),
    removeHabit: (id) => { const g = get().game; const i = g?.habits.findIndex((x) => x.id === id) ?? -1; if (!g || i < 0) return; const h = g.habits[i]; game((c) => { c.habits.splice(i, 1); }); get().toast('Habit deleted.', () => game((c) => { c.habits.splice(i, 0, h); })); },
    toggleStep: (id) => { if (still()) return; const g = get().game; const s = g && E.findStep(g, id)?.step; if (!g || !s) return; const r = E.setStep(g, id, !s.done); set({ game: r.state, ...(r.completed ? { dialog: 'goaldone' as Dialog, goalDone: r.completed } : {}) }); },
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
    buy: (id, plot) => { const g = get().game; if (!g) return false; const n = E.buy(g, id, Date.now(), plot); if (n === g) return false; set({ game: n }); return true; },

    settleAway: () => {
      const { game: g, view } = get(); if (!g || view === 'closing' || view === 'result') return;
      const run = view === 'focus' ? get().focus : storedRun(); if (g.season.date < today() && holdsDay(run, Date.now())) return;
      const { state, reports } = E.settle(g, today()); if (!reports.length) return get().greet(); const last = reports.at(-1)!;
      // The news is kept until Paatti has told it. The end of a season has its own scene, which tells all of it.
      if (last.seasonOver) writeSeen({ news: [], ...(get().tour === null ? {} : { tour: 'done' }) }); else writeSeen({ news: addNews(readSeen().news, reports) });
      // A focus session is not interrupted. The news waits until it is over.
      if (view === 'focus') { set({ game: state, ...(last.seasonOver ? { report: last, closedInFocus: true } : {}) }); return; }
      set({ game: state, preview: null, ...(last.seasonOver ? { report: last, view: 'closing' as View, dialog: null, draftLook: null, tour: null } : {}) }); get().greet();
    },
    greet: () => {
      const { game: g, view, dialog, draftLook, tour } = get(), seen = readSeen(); if (!g || view !== 'home' || draftLook || tour !== null || (dialog && dialog !== 'morning') || busy() || !morningDue(g, seen, today())) return;
      // Written down first, so that another tab or a reload doesn't say it again. The offer to look around is made once.
      writeSeen({ morning: today(), news: [], tour: 'done' });
      set({ dialog: 'morning', news: seen.news ?? [], offer: seen.tour === undefined ? 0 : seen.tour === 'done' ? null : seen.tour.at });
    },
    goTo: (at) => {
      const g = get().game, stops = g && tourOf(g, today()); if (!stops) return; const n = Math.max(0, Math.min(at, stops.length - 1));
      writeSeen({ tour: { at: n, on: today() } }); set({ tour: n, tab: stops[n].tab, view: 'home', open: true, dialog: null, preview: null, draftLook: null, said: '' });
    },
    endTour: () => { writeSeen({ tour: 'done' }); set({ tour: null, tab: 'today', open: true }); },
    pause: (days, reason) => {
      const now = today(); if (get().game!.season.date < now) get().settleAway();
      const g = get().game; if (!g) return false; const n = E.pause(E.settle(g, now).state, now, days, reason); if (!E.isPaused(n.season, now)) return false; set({ game: n }); return true;
    },
    endPause: () => { const g = get().game; if (g) set({ game: E.endPause(g, today()) }); },
    carry: (yes) => game((g) => E.carryOver(g, yes)),
    next: (goals) => { const g = get().game; if (!g) return; set({ game: E.nextSeason(g, goals, today()), view: 'home', tab: 'today', report: null, dialog: null, preview: null });
      // The screens before this were news enough for one day, so she only says the job in passing.
      const n = get().game!; writeSeen({ morning: today(), news: [] }); get().say(`${jobLine(n)} ${fertilizerLine(n)}.`);
    },
    startFocus: (d) => {
      // Another tab may still be running one. It is written down before the new one takes over.
      const old = storedRun(); if (old && !old.done) log(old, minutesDone(old, Date.now()));
      set({ focus: newRun(d, Date.now()), view: 'focus', dialog: null, preview: null, focusDraft: null, focusPlace: null, focusTask: null, closedInFocus: false });
    },
    setRun: (focus) => set({ focus }),
    finishFocus: () => { const r = get().focus; if (!r || !isOver(r, Date.now())) return; const f = finishRun(r); log(f, f.minutes); set({ focus: f }); },
    leaveFocus: () => {
      const { focus: r, closedInFocus, report, dialog } = get();
      if (r && !r.done) { const m = isOver(r, Date.now()) ? r.minutes : minutesDone(r, Date.now()); log(r, m); if (m) get().toast(`${spanText(m)} of focus saved.`); }
      const ended = closedInFocus && report?.seasonOver;
      set({ focus: null, closedInFocus: false, view: ended ? 'closing' : 'home', dialog: dialog === 'goaldone' && !ended ? dialog : null });
      if (!ended) get().greet();
    },
    toast: (text, undo) => { const id = E.uid(); set({ toasts: [...get().toasts.slice(-2), { id, text, undo }] }); setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), undo ? 7000 : 4200); },
    say: (said) => set({ said }),
  };
});

let saved = ''; let warned = false; let run: FocusRun | null = null;
const persist = (s: State) => {
  if (!safe) { if (s.game && !warned) { warned = true; setTimeout(() => s.toast('This browser is not saving data. Download a backup from Settings.')); } return; }
  const j = JSON.stringify({ game: s.game, settings: s.settings }); if (j === saved) return; saved = j;
  try { localStorage.setItem(KEY, j); } catch { if (!warned) { warned = true; s.toast('This browser is not saving data. Download a backup from Settings.'); } }
};
const persistRun = (s: State) => { if (s.focus === run) return; run = s.focus; try { if (run) localStorage.setItem(RUN, JSON.stringify(run)); else localStorage.removeItem(RUN); } catch { /* the session still runs in this tab */ } };
useStore.subscribe((s) => { persist(s); persistRun(s); sound.setVolume(s.settings.volume); });
if (first.migrated) persist(useStore.getState());
// Go back to a focus session that was running when the page was closed or loaded again.
{
  const r = storedRun(), s = useStore.getState();
  if (r && s.view === 'home') {
    const o = reopen(r, Date.now()); run = r;
    if (o.show) s.set({ focus: o.show, view: 'focus' });
    else { const g = s.game!; if (o.minutes) s.toast(`Your last focus session was saved: ${spanText(o.minutes)}.`); s.set({ game: o.minutes && !g.focus.some((f) => f.id === r.id) ? { ...g, focus: [...g.focus, { id: r.id, minutes: o.minutes, label: r.label, place: r.place, at: r.touched }] } : g }); }
  }
}
// Go back to the tour after a reload on the same day. Later than that, the morning message offers the rest of it.
{ const s = useStore.getState(), t = readSeen().tour; if (s.view === 'home' && typeof t === 'object' && t.on === today()) s.goTo(t.at); }
// Another tab saved. Follow it, or this tab would later close the day from an old list and write over the newer one.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => {
  // The same focus session in two tabs: pausing, ending or finishing it in one does the same in the other.
  if (e.key === RUN) { const s = useStore.getState(); if (s.view !== 'focus') return; const r = openRun(e.newValue); run = r; if (r) s.setRun(r); else { s.set({ focus: null }); s.leaveFocus(); } return; }
  if (e.key === SEEN) { if (useStore.getState().tour !== null && openSeen(e.newValue).tour === 'done') useStore.setState({ tour: null }); return; }
  if (e.key !== KEY || !e.newValue || e.newValue === saved) return; const d = openStored(e.newValue, today()); if (d.broken) return; saved = e.newValue; const { view, game } = useStore.getState(); const g = d.game;
  const v: View = !g ? 'intro' : g.season.status !== 'growing' ? (view === 'closing' || view === 'result' ? view : 'over') : !game || game.season.status !== 'growing' ? 'home' : view;
  useStore.setState({ game: g, settings: openSettings(d.settings), view: v, ...(v !== view ? { dialog: null, preview: null, report: null, focus: null, draftLook: null, tour: null } : {}) });
});
export type { FocusRun, PlaceId };
/** The field after `day` days, with today's job as far as it has got. */
export const field = (g: GameState, day = E.closedDays(g.season)) => fieldAfter(g.season, day, E.liveShare(g));
/** The list as one row of lamps: tasks first, then habits. */
export const lampsOf = (g: GameState) => [...g.tasks.filter((t) => t.day === E.listDay(g.season)).map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, done: t.done })), ...g.habits.map((h) => ({ kind: 'habit' as const, id: h.id, title: h.title, done: E.isHabitDone(h, g.season) }))];
