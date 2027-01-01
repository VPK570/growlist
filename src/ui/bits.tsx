import { useEffect, useId, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { kolam, strandSpans } from '../engine/kolam';
import { fadeDialog, useCount } from './motion';

const I: Record<string, ReactNode> = {
  ear: <><path d="M12 22V9" /><path d="M12 9c0-3 1.4-5 1.4-6.8C10.5 3 10.6 6 12 9ZM12 13c-3.2 0-4.7-1.7-5-4.4 2.9 0 4.6 1.5 5 4.400ZM12 13c3.2 0 4.7-1.7 5-4.4-2.9 0-4.6 1.5-5 4.400ZM12 17.500c-3.2 0-4.7-1.7-5-4.4 2.9 0 4.6 1.5 5 4.400ZM12 17.500c3.2 0 4.7-1.7 5-4.4-2.9 0-4.6 1.5-5 4.400Z" fill="currentColor" stroke="none" /></>,
  coin: <><circle cx="12" cy="12" r="8.5" fill="currentColor" stroke="none" /><path d="M12 7.500v9M9 10.200c1.8-1.3 4.2-1.3 6 0M9 13.800c1.8 1.3 4.2 1.3 6 0" stroke="var(--cut)" strokeWidth="1.5" /></>,
  moon: <path d="M19.5 14.200A8 8 0 0 1 9.8 4.500a8 8 0 1 0 9.7 9.700Z" fill="currentColor" stroke="none" />,
  bag: <><path d="M7.5 8.500h9l2 9.300c.3 1.8-1 3.2-2.7 3.200H8.200c-1.7 0-3-1.4-2.7-3.200Z" fill="currentColor" stroke="none" /><path d="M8.5 8.5 7.2 4.200c1.6.9 3 .9 4.8 0 1.8.9 3.2.9 4.8 0l-1.3 4.3" /></>,
  shop: <><path d="M4 10h16l-1.700 9.200a1.500 1.500 0 0 1-1.500 1.300H7.200a1.500 1.500 0 0 1-1.500-1.300Z" fill="currentColor" stroke="none" /><path d="M7.500 10 10.500 4M16.500 10 13.500 4" /></>,
  lamp: <><path d="M3.5 14h17c-.6 3.6-3.9 5.5-8.5 5.500S4.1 17.6 3.5 14Z" fill="currentColor" stroke="none" /><path d="M12 12c-1.9-1.5-1.7-3.7 0-6.5 1.7 2.8 1.9 5 0 6.500Z" fill="currentColor" stroke="none" /></>,
  on: <><path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500Z" fill="currentColor" stroke="none" /><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11" /></>,
  off: <><path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500Z" fill="currentColor" stroke="none" /><path d="m16 9.5 5 5M21 9.500l-5 5" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.600l2.2 2.200M16.2 16.200l2.2 2.200M18.4 5.600l-2.2 2.200M7.8 16.200l-2.2 2.2" /></>,
  camera: <><path d="M4 8h3.500L9 5.500h6L16.5 8H20v11H4Z" /><circle cx="12" cy="13" r="3.5" /></>,
  focus: <><path d="M12 21v-7M12 14c-5 .8-8-2-7.5-6C6 5 9 3.5 12 3.500S18 5 19.5 8c.5 4-2.5 6.8-7.5 6Z" /><path d="M8 21h8" /></>,
  plus: <path d="M12 5v14M5 12h14" />, minus: <path d="M5 12h14" />, x: <path d="m6 6 12 12M18 6 6 18" />, tick: <path d="m5 12.5 4.5 4.500L19 7.5" />,
  trash: <path d="M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5" />, pen: <path d="M5 19h3.500L19 8.5 15.5 5 5 15.500Z" />, link: <path d="M12 20V9M12 9c0-3.5 2-5.5 6-6 0 4-2 6-6 6ZM12 14c-3.5 0-5.5-2-6-5.5 3.5 0 6 2 6 5.500Z" />,
  play: <path d="M8 5.500v13l11-6.500Z" fill="currentColor" stroke="none" />, pause: <path d="M8 5.500v13M16 5.500v13" strokeWidth="3" />, rain: <path d="M7 14a4 4 0 0 1 .5-8A5 5 0 0 1 17 7.5 3.4 3.4 0 0 1 17 14M8 17l-1 3M12.5 17l-1 3M17 17l-1 3" />, stars: <path d="M18 14.500A7.5 7.5 0 0 1 9.5 6 7.5 7.5 0 1 0 18 14.500ZM17 3v4M15 5h4" />, down: <path d="m6 9 6 6 6-6" />, up: <path d="m6 15 6-6 6 6" />, help: <><circle cx="12" cy="12" r="8.5" /><path d="M9.7 9.500c.3-1.5 1.3-2.2 2.5-2.2 1.4 0 2.4.9 2.4 2.2 0 1.8-2.5 2-2.5 4M12 16.600v.2" /></>,
};
export const Icon = ({ n, s = 22 }: { n: string; s?: number }) => <svg className="icon" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[n]}</svg>;

/** The day's kolam as line art. `progress` draws it across all its loops. */
export function KolamArt({ seed, progress = 1, size, dots = true, className = '', width = 0.045 }: { seed: number; progress?: number; size?: number; dots?: boolean; className?: string; width?: number }) {
  const k = useMemo(() => { const a = kolam(seed), sp = strandSpans(a); return { dots: a.dots, paths: a.strands.map((s, i) => ({ d: 'M' + s.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join('L') + 'Z', ...sp[i] })) }; }, [seed]);
  return (
    <svg className={`kolam ${className}`} width={size} height={size} viewBox="-1.06 -1.06 2.12 2.12" aria-hidden="true">
      {dots && k.dots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={width * 0.95} fill="currentColor" opacity=".75" />)}
      {k.paths.map((p, i) => { const f = Math.max(0, Math.min(1, (progress - p.start) / (p.end - p.start))); return f > 0 && <path key={i} d={p.d} pathLength={1} fill="none" stroke="currentColor" strokeWidth={width} strokeLinejoin="round" strokeDasharray="1 1" strokeDashoffset={1 - f} />; })}
    </svg>
  );
}

/** `about` is the id of the text that a screen reader reads out along with the title. */
export function Dialog({ title, onClose, children, className = '', about }: { title: string; onClose: () => void; children: ReactNode; className?: string; about?: string }) {
  const ref = useRef<HTMLDialogElement>(null); const id = useId(); const opener = useRef(document.activeElement);
  // Only a layout effect is cleaned up while the dialog is still on the page.
  useLayoutEffect(() => { const d = ref.current!; return () => fadeDialog(d); }, []);
  // React takes the dialog off the page before it can close, so the browser would lose the way back to the button that opened it.
  useEffect(() => {
    const d = ref.current!, usable = (e: Element | null) => e instanceof HTMLElement && e.isConnected && e !== document.body && !d.contains(e) ? e : null;
    const back = usable(opener.current) ?? usable(document.activeElement); if (!d.open) d.showModal();
    // Opening it puts the focus on the first button, which is Close. `autoFocus` comes too early to change that.
    d.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
    return () => { d.close(); const a = document.activeElement; if (!a || a === document.body || d.contains(a)) usable(back)?.focus({ preventScroll: true }); };
  }, []);
  return (
    <dialog ref={ref} className={`dialog ${className}`} aria-labelledby={id} aria-describedby={about} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog-in">
        <header><h2 id={id}>{title}</h2><button className="round" onClick={onClose} aria-label="Close"><Icon n="x" /></button></header>
        {children}
      </div>
    </dialog>
  );
}
export const Switch = ({ on, set, children, note }: { on: boolean; set: (v: boolean) => void; children: ReactNode; note?: ReactNode }) => (
  <label className="switch"><span>{children}{note && <small>{note}</small>}</span><input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} /></label>
);
export function Pick<T extends string | number>({ label, value, set, options }: { label: string; value: T; set: (v: T) => void; options: [T, string][] }) {
  const n = useId();
  return <fieldset className="pick"><legend>{label}</legend><div>{options.map(([v, t]) => <label key={v} className={v === value ? 'on' : ''}><input type="radio" name={n} checked={v === value} onChange={() => set(v)} />{t}</label>)}</div></fieldset>;
}
/** A number that counts to its new value. What holds it says the real number to screen readers. */
export const Count = ({ n }: { n: number }) => <span className="count-up">{useCount(n)}</span>;
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
