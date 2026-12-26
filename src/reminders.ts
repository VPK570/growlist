import { useEffect } from 'react';
import { today } from './engine/dates';
import { dueReminders, type Shown } from './engine/reminders';
import { useStore } from './store';

const KEY = 'growlist.v1.reminded';
export type Permission = 'granted' | 'denied' | 'default' | 'unsupported';
export const permission = (): Permission => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

/** Returns false when the browser has notifications but won't show them from a page, as on Android. */
function show(title: string, body: string, tag: string): boolean {
  try { const n = new Notification(title, { body, tag }); n.onclick = () => { window.focus(); n.close(); }; return true; } catch { return false; }
}

/** Asks the browser, only after the person has asked for reminders. Shows one at once, so they know what to expect. */
export async function turnOn(): Promise<Permission> {
  if (permission() === 'unsupported') return 'unsupported';
  let p: Permission; try { p = await Notification.requestPermission(); } catch { return 'unsupported'; }
  if (p === 'granted' && !show('Reminders are on', 'You’ll see them while Growlist is open.', 'growlist-on')) return 'unsupported';
  return p;
}

const readShown = (): Shown => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
/** Shows what is due. What was shown is written down first, so another tab or a reload does not show it again. */
function check() {
  const { game, settings } = useStore.getState(); if (!game || !settings.reminders || permission() !== 'granted') return;
  const now = new Date(), shown = readShown(), due = dueReminders(game, now, shown); if (!due.length) return;
  try { localStorage.setItem(KEY, JSON.stringify({ ...shown, ...Object.fromEntries(due.map((r) => [r.kind, today(now)])) })); } catch { return; }
  for (const r of due) show(r.title, r.body, `growlist-${r.kind}-${today(now)}`);
}
/** One tab at a time, where the browser can arrange that. The same tag also makes a double show up as one. */
const turn = () => { if (navigator.locks) void navigator.locks.request(KEY, check); else check(); };

export function useReminders() {
  const on = useStore((s) => !!s.settings.reminders);
  useEffect(() => { if (!on) return; turn(); const t = setInterval(turn, 20000); document.addEventListener('visibilitychange', turn); return () => { clearInterval(t); document.removeEventListener('visibilitychange', turn); }; }, [on]);
}
