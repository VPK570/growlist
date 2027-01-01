import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * Motion for things that come and go. Nothing here holds the app back: an element that leaves
 * is gone at once, and a copy that cannot be clicked or read out plays the way out.
 */
export const still = () => document.documentElement.dataset.motion === 'reduced';
const EASE = 'cubic-bezier(.2, .8, .3, 1)';

/** A copy of an element that is about to go, without anything that could be mistaken for the real one. */
function ghostOf(e: HTMLElement): HTMLElement {
  const c = e.cloneNode(true) as HTMLElement;
  for (const x of [c, ...c.querySelectorAll('[id], [name], [data-tour], [data-id], [role], [aria-live], [autofocus]')]) for (const a of ['id', 'name', 'data-tour', 'data-id', 'role', 'aria-live', 'autofocus']) x.removeAttribute(a);
  c.setAttribute('aria-hidden', 'true'); c.inert = true; c.classList.add('ghost-copy');
  return c;
}
function play(c: HTMLElement, frames: Keyframe[], ms: number) { const a = c.animate(frames, { duration: ms, easing: 'ease-in', fill: 'forwards' }); a.onfinish = a.oncancel = () => c.remove(); }

/** Lets a dialog fade away after React has already taken it off the page. Call it while it is still there. */
export function fadeDialog(d: HTMLDialogElement) {
  if (still() || !d.isConnected || !document.body) return;
  const c = ghostOf(d), shade = document.createElement('div'); shade.className = 'ghost-shade'; shade.setAttribute('aria-hidden', 'true');
  document.body.append(shade, c); const from = d.querySelector('.dialog-in'), to = c.querySelector('.dialog-in'); if (from && to) to.scrollTop = from.scrollTop;
  play(shade, [{ opacity: 1 }, { opacity: 0 }], 170); play(c, [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '0 10px' }], 150);
}

/** What changed between two lists of ids. A list that was swapped for another one, such as the next day's, has no motion. */
export function listChanges(before: readonly string[], after: readonly string[]): { added: string[]; removed: string[] } {
  const a = new Set(after), b = new Set(before), added = after.filter((x) => !b.has(x)), removed = before.filter((x) => !a.has(x));
  return added.length + removed.length > 3 ? { added: [], removed: [] } : { added, removed };
}

type Kept = { el: HTMLElement; x: number; y: number; w: number; h: number };
/** Moves the children that have a `data-id`: new ones slide in, old ones slide out and the rest close the gap. */
export function useListMotion(list: RefObject<HTMLElement | null>, enter = true) {
  const kept = useRef<Map<string, Kept> | null>(null);
  useLayoutEffect(() => {
    const box = list.current; if (!box) { kept.current = null; return; }
    const now = new Map<string, Kept>(); for (const el of box.children as HTMLCollectionOf<HTMLElement>) if (el.dataset.id) now.set(el.dataset.id, { el, x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
    const was = kept.current; kept.current = now; if (!was || still()) return;
    const { added, removed } = listChanges([...was.keys()], [...now.keys()]); if (!added.length && !removed.length) return;
    if (enter) for (const id of added) now.get(id)!.el.animate([{ opacity: 0, translate: '-14px 0' }, { opacity: 1, translate: '0 0' }], { duration: 240, easing: EASE });
    for (const [id, k] of now) { const old = was.get(id), dy = old ? old.y - k.y : 0; if (Math.abs(dy) > 1) k.el.animate([{ translate: `0 ${dy}px` }, { translate: '0 0' }], { duration: 240, easing: EASE }); }
    for (const id of removed) { const k = was.get(id)!, c = ghostOf(k.el); Object.assign(c.style, { position: 'absolute', left: `${k.x}px`, top: `${k.y}px`, width: `${k.w}px`, height: `${k.h}px`, margin: '0', animation: 'none' }); box.append(c); play(c, [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '18px 0' }], 180); }
  });
}

/** True for as long as something that just switched on should be animated, and never when it was already on. */
export function useJust(on: boolean): boolean {
  const was = useRef(on), just = useRef(false);
  if (was.current !== on) { was.current = on; just.current = on; }
  return just.current;
}

/** Stays on for `ms` after `open` goes off, so the way out can be seen. */
export function useLeaving(open: boolean, ms: number): boolean {
  const [shown, setShown] = useState(open);
  useEffect(() => { if (open) { setShown(true); return; } if (still()) { setShown(false); return; } const t = setTimeout(() => setShown(false), ms); return () => clearTimeout(t); }, [open, ms]);
  return open || shown;
}

/** A number on its way from one value to another, always whole. */
export const between = (from: number, to: number, k: number) => (k >= 1 ? to : Math.round(from + (to - from) * (1 - Math.pow(1 - Math.max(0, k), 3))));
/** Counts to a new value over a moment. */
export function useCount(to: number, ms = 600): number {
  const [n, setN] = useState(to), at = useRef(to);
  useEffect(() => {
    const from = at.current; if (from === to) return; if (still()) { at.current = to; setN(to); return; }
    const t0 = performance.now(); let f = 0;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / ms); at.current = between(from, to, k); setN(at.current); if (k < 1) f = requestAnimationFrame(step); };
    // A hidden tab draws no frames, so the end is also set by the clock
    f = requestAnimationFrame(step); const end = setTimeout(() => { cancelAnimationFrame(f); at.current = to; setN(to); }, ms + 80);
    return () => { cancelAnimationFrame(f); clearTimeout(end); };
  }, [to, ms]);
  return n;
}
