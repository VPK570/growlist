import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { today } from '../engine/dates';
import { morning, placePanel, tour, type Box } from '../engine/paatti';
import type { GameState } from '../engine/types';
import { useStore } from '../store';
import { Dialog } from './bits';

const Portrait = ({ size }: { size: number }) => (
  <svg className="paatti-face" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <circle className="back" cx="24" cy="24" r="24" /><circle className="hair" cx="24" cy="9" r="5.5" /><path className="saree" d="M7 41c2-8 8-11 17-11s15 3 17 11a24 24 0 0 1-34 0Z" /><path className="border" d="M27 30.500c-6 4-11 9-13 15.200l3.500 1.300c2-6 6.500-11 13.500-15.500Z" />
    <path className="skin" d="M20 27h8v5c-2 2.500-6 2.500-8 0Z" /><ellipse className="skin" cx="24" cy="21" rx="9" ry="10" /><path className="hair" d="M14.500 22C13 12 18 8.500 24 8.500S35 12 33.500 22c-1-5-4-8-9.500-9.500C18.500 14 15.500 17 14.500 22Z" />
    <circle className="bindi" cx="24" cy="16.200" r="1.300" /><path className="line" d="M18.500 21c.8-1 2.200-1 3 0M26.500 21c.8-1 2.200-1 3 0M20.500 25.500c2 2 5 2 7 0" />
  </svg>
);

/** The first thing said on a new day: what happened, the day's job and the fertilizer count, all in one message. */
export function Morning({ g, close }: { g: GameState; close: () => void }) {
  const news = useStore((s) => s.news), offer = useStore((s) => s.offer), goTo = useStore((s) => s.goTo), id = useId(), [hour] = useState(() => new Date().getHours()), m = morning(g, news, today(), hour);
  return (
    <Dialog title={m.title} onClose={close} className="morning" about={id}>
      <div className="says"><Portrait size={64} /><div id={id}>{m.lines.map((x) => <p key={x}>{x}</p>)}{offer !== null && <p>{!offer ? 'A few things are new here. I can show you around, if you like.' : 'We stopped halfway through looking around. I can show you the rest.'}</p>}</div></div>
      <footer className="row"><button className="btn main" onClick={close} data-focus>{m.button}</button>{offer !== null && <button className="btn" onClick={() => goTo(offer)}>{offer ? 'Show me the rest' : 'Show me around'}</button>}</footer>
    </Dialog>
  );
}

const boxOf = (e: Element | null): Box | null => { if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; };
const around = (a: Box, b: Box): Box => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };

/** Paatti shows one control at a time. The page behind her keeps still, so Next, Back and Skip are all there is to press. */
export function Tour({ g, at }: { g: GameState; at: number }) {
  const goTo = useStore((s) => s.goTo), endTour = useStore((s) => s.endTour), stops = tour(g, today()), n = Math.min(at, stops.length - 1), stop = stops[n], last = n === stops.length - 1;
  const box = useRef<HTMLDialogElement>(null), panel = useRef<HTMLDivElement>(null), next = useRef<HTMLButtonElement>(null), id = useId();
  const [spot, setSpot] = useState<Box | null>(null), [pos, setPos] = useState<{ x: number; y: number; max?: number } | null>(null);
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal(); next.current?.focus(); return () => d.close(); }, []);
  // Measured after the right page is open. Fonts and the size of the window can still move things.
  useLayoutEffect(() => {
    const find = (x: string) => document.querySelector(`[data-tour="${x}"]`);
    const measure = () => {
      const p = panel.current; if (!p) return; p.style.maxHeight = '';
      if (last) find(stop.at[0])?.scrollIntoView({ block: 'nearest' });
      const t = stop.at.map((x) => boxOf(find(x))).filter((x) => !!x).reduce<Box | null>((a, b) => (a ? around(a, b) : b), null), planner = document.querySelector('.planner');
      const to = placePanel(t, { w: p.offsetWidth, h: p.offsetHeight }, { w: innerWidth, h: innerHeight }, find(stop.at[0] ?? '')?.closest('.planner') ? boxOf(planner) : null); if (to.max) p.style.maxHeight = `${to.max}px`;
      setSpot(t); setPos(to);
    };
    measure(); const f = requestAnimationFrame(measure); addEventListener('resize', measure); addEventListener('animationend', measure); void document.fonts?.ready.then(measure);
    return () => { cancelAnimationFrame(f); removeEventListener('resize', measure); removeEventListener('animationend', measure); };
  }, [n, stop.title, stop.text]);
  const leave = (field: boolean) => { box.current?.close(); endTour(); setTimeout(() => { if (field) { const e = document.getElementById('add-task'); e?.scrollIntoView({ block: 'nearest' }); e?.focus(); } else document.querySelector<HTMLElement>('[data-tour="today"]')?.focus(); }, 0); };
  return (
    <dialog ref={box} className="tour" aria-labelledby={`${id}t`} aria-describedby={`${id}p`} onCancel={(e) => { e.preventDefault(); leave(false); }}>
      {spot ? <div className="spot" style={{ left: spot.x - 5, top: spot.y - 5, width: spot.w + 10, height: spot.h + 10 }} /> : <div className="spot none" />}
      <div className="tour-panel" ref={panel} style={pos ? { left: pos.x, top: pos.y } : undefined}>
        <Portrait size={52} />
        <div className="tour-text" aria-live="polite" aria-atomic="true"><p className="count">Step {n + 1} of {stops.length}</p><h2 id={`${id}t`}>{stop.title}</h2><p id={`${id}p`}>{stop.text}</p></div>
        <div className="row"><button className="btn quiet" onClick={() => leave(false)}>Skip</button><i />{n > 0 && <button className="btn" onClick={() => { goTo(n - 1); if (n === 1) next.current?.focus(); }}>Back</button>}<button className="btn main" ref={next} onClick={() => (last ? leave(true) : goTo(n + 1))}>{last ? 'Add a task' : 'Next'}</button></div>
      </div>
    </dialog>
  );
}
