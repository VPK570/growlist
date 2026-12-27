import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { clockText, FOCUS, minutesDone, pauseRun, resumeRun, spanText, timeLeft, type FocusRun, type PlaceId } from '../engine/focus';
import type { GameState } from '../engine/types';
import { wellDug, wellSoon } from '../engine/params';
import { field, lampsOf, useStore } from '../store';
import { sound } from '../audio/audio';
import { BANYAN, BRIDGE, FIELD, FLOOR, FLOOR_R, HOUSE, LAND, NURSERY, PATHS, POND, RX, RZ, WELL, rim } from '../world/map';
import { placeOf, PLACES, placesOn } from '../world/places';
import type { World } from '../world/World';
import { Dialog, Icon, plural } from './bits';
import { spread, type Pin } from './spread';

type Toggle = (k: 'task' | 'habit', id: string) => void;

/** Step 1: what to work on, and for how long. */
export function FocusBox({ g, close }: { g: GameState; close: () => void }) {
  const s = useStore(), d = s.focusDraft, open = lampsOf(g).filter((l) => !l.done);
  const [task, setTask] = useState(() => open.find((l) => l.id === (s.focusTask ?? d?.taskId))?.id ?? ''), [own, setOwn] = useState(d && !d.taskId && !s.focusTask ? d.label : ''), [m, setM] = useState(d?.minutes ?? FOCUS.usual);
  const next = () => { const t = open.find((l) => l.id === task); s.set({ focusDraft: { label: t?.title ?? own.trim(), taskId: t?.id, minutes: m, place: s.focusPlace ?? d?.place }, view: 'place', preview: null, dialog: null, focusPlace: null, focusTask: null }); };
  return (
    <Dialog title="Focus" onClose={close} className="wide">
      <form onSubmit={(e) => { e.preventDefault(); next(); }}>
        <label className="field">What are you working on?<input value={own} maxLength={120} placeholder="Read chapter 4" onChange={(e) => { setOwn(e.target.value); if (e.target.value) setTask(''); }} /></label>
        {open.length > 0 && <fieldset className="pick picks-today"><legend>Or pick one from today</legend><div>{open.map((l) => <label key={l.id} className={l.id === task ? 'on' : ''}><input type="radio" name="focus-task" checked={l.id === task} onChange={() => { setTask(l.id); setOwn(''); }} />{l.title}</label>)}</div></fieldset>}
        <label className="span"><span>For how long<b>{spanText(m)}</b></span><input type="range" min={FOCUS.min} max={FOCUS.max} step={FOCUS.step} value={m} aria-valuetext={spanText(m)} onChange={(e) => setM(+e.target.value)} /><small><span>{FOCUS.min} minutes</span><span>2 hours</span></small></label>
        <footer className="row"><button className="btn main big">Choose a place</button></footer>
      </form>
    </Dialog>
  );
}

/** The same turn and fit as the 3D view from above, for browsers without 3D. */
function flatView(land: boolean, W: number, H: number, box: { t: number; b: number }) {
  const w = W, h = Math.max(80, H - box.t - box.b), tall = h > w * 1.1, x0 = -RX - 1, x1 = land ? LAND.x + LAND.r + 1 : RX + 1, along = x1 - x0, across = RZ * 2 + 4, k = Math.min(w / (tall ? across : along), h / (tall ? along : across)), cx = (x0 + x1) / 2, ox = W / 2, oy = box.t + h / 2;
  return { at: ([x, z]: [number, number]): Pin => (tall ? { x: ox - z * k, y: oy + (x - cx) * k } : { x: ox + (x - cx) * k, y: oy + z * k }), transform: tall ? `translate(${ox} ${oy}) rotate(90) scale(${k}) translate(${-cx} 0)` : `translate(${ox} ${oy}) scale(${k}) translate(${-cx} 0)` };
}
const EDGE = Array.from({ length: 72 }, (_, i) => { const a = (i / 72) * Math.PI * 2, c = Math.cos(a) * RX, s = Math.sin(a) * RZ, r = rim(c, s); return `${(c / r).toFixed(2)},${(s / r).toFixed(2)}`; }).join(' ');
function FlatFarm({ land, transform }: { land: boolean; transform: string }) {
  const rect = (x: number, z: number, w: number, d: number, c: string) => <rect className={c} x={x - w / 2} y={z - d / 2} width={w} height={d} rx={0.5} />;
  return (
    <g transform={transform}>
      <polygon className="soil" points={EDGE} />{land && <><circle className="soil" cx={LAND.x} cy={LAND.z} r={LAND.r} /><line className="path" x1={BRIDGE[0][0]} y1={BRIDGE[0][1]} x2={BRIDGE[1][0]} y2={BRIDGE[1][1]} strokeWidth={1.2} /></>}
      {PATHS.map((p, i) => <polyline key={i} className="path" points={p.pts.map((q) => q.join(',')).join(' ')} strokeWidth={p.w} />)}
      {rect(FIELD.x, FIELD.z, FIELD.w, FIELD.d, 'rice')}{rect(NURSERY.x, NURSERY.z, NURSERY.w, NURSERY.d, 'rice')}{rect(HOUSE[0], HOUSE[1], 8, 6, 'roof')}
      <ellipse className="water" cx={POND.x} cy={POND.z} rx={POND.rx} ry={POND.rz} /><circle className="tree" cx={BANYAN[0]} cy={BANYAN[1]} r={3.6} /><circle className="path-dot" cx={FLOOR[0]} cy={FLOOR[1]} r={FLOOR_R} /><circle className="water" cx={WELL[0]} cy={WELL[1]} r={1.3} />
    </g>
  );
}

const DOCK = { t: 64, b: 178 };
/** Step 2: the farm from above, with a button on every place to sit. */
export function PlacePicker({ g, world, flat }: { g: GameState; world: RefObject<World | null>; flat: boolean }) {
  const s = useStore(), d = s.focusDraft, well = wellDug(field(g)), here = placesOn(g.owned, well), [at, setAt] = useState<PlaceId>(() => here.find((p) => p.id === d?.place)?.id ?? 'banyan'), p = placeOf(at), box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ W: innerWidth, H: innerHeight }), [spots, setSpots] = useState<{ id: PlaceId; x: number; y: number }[] | null>(null), land = g.owned.includes('land'), W = size.W, H = size.H, view = flatView(land, W, H, DOCK);
  useEffect(() => { const f = () => setSize({ W: innerWidth, H: innerHeight }); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  // After the app has turned the camera to look down
  useEffect(() => { if (flat) { setSpots(null); return; } const f = requestAnimationFrame(() => setSpots(world.current?.mapPlaces() ?? null)); return () => cancelAnimationFrame(f); }, [W, H, flat, here.length]);
  useLayoutEffect(() => { box.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true }); }, []);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) s.set({ view: 'home', dialog: null }); }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); }, []);
  const points = here.map((x) => { const q = spots?.find((y) => y.id === x.id); return q && !flat ? { x: q.x, y: q.y } : view.at([x.at[0], x.at[2]]); });
  const w = W < 500 ? 104 : 112, labels = useMemo(() => spread(points, w, 44, { l: 8, t: DOCK.t, r: W - 8, b: H - DOCK.b }), [W, H, spots, flat, here.length]);
  const missing = PLACES.filter((x) => x.needs && !here.includes(x)), draft = d ?? { label: '', minutes: FOCUS.usual };
  return (
    <section className="place-map" aria-label="Choose a place to sit">
      <h1>Where do you want to sit?</h1>
      <svg width={W} height={H} aria-hidden="true">{flat && <FlatFarm land={land} transform={view.transform} />}{points.map((q, i) => <g key={here[i].id} className={`mark ${here[i].id === at ? 'on' : ''}`}><line x1={q.x} y1={q.y} x2={labels[i].x} y2={labels[i].y} /><circle cx={q.x} cy={q.y} r={here[i].id === at ? 8 : 6} /></g>)}</svg>
      <div className="pins" ref={box}>{here.map((x, i) => <button key={x.id} aria-pressed={x.id === at} aria-label={`${x.name}. ${x.line}`} style={{ left: labels[i].x, top: labels[i].y, width: w }} onClick={() => { setAt(x.id); sound.play('click'); }}>{x.short}</button>)}</div>
      <div className="place-dock">
        <p aria-live="polite"><b>{p.name}</b><span>{p.line}</span></p>
        {!well && <small>{wellSoon(g.season.day)} You can sit there once it’s done.</small>}
        {missing.length > 0 && <small>{missing.map((x) => ({ swing: 'the swing', mango: 'the mango grove' } as Record<string, string>)[x.id]).join(' and ').replace(/^t/, 'T')} will be here too, once {missing.length > 1 ? 'they are' : 'it is'} on your farm.</small>}
        <div className="row"><button className="btn main" onClick={() => { s.startFocus({ ...draft, place: at }); sound.play('bell'); }}>Start {spanText(draft.minutes)}</button><button className="btn" onClick={() => s.set({ view: 'home', dialog: 'focus', focusDraft: { ...draft, place: at } })}>Back</button></div>
      </div>
    </section>
  );
}

/** Step 3: the timer, while the farmer works. */
export function FocusHud({ g, run, amb, setAmb, toggle }: { g: GameState; run: FocusRun; amb: { rain: boolean; night: boolean }; setAmb: (a: { rain: boolean; night: boolean }) => void; toggle: Toggle }) {
  const s = useStore(), [, tick] = useState(0), box = useRef<HTMLElement>(null), now = Date.now(), left = timeLeft(run, now), item = run.taskId ? lampsOf(g).find((l) => l.id === run.taskId) : undefined;
  // The clock decides, so a tab that slept catches up on its first tick.
  useEffect(() => { const f = () => { const r = useStore.getState().focus; useStore.getState().finishFocus(); if (r !== useStore.getState().focus) sound.play('end'); tick((n) => n + 1); }; f(); const t = setInterval(f, 250); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); }; }, []);
  useEffect(() => { document.title = run.done ? 'Time’s up | Growlist' : `${clockText(left)} ${run.label || 'Focus'} | Growlist`; }); useEffect(() => () => { document.title = 'Growlist'; }, []);
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, [run.done]);
  return (
    <section className="focus-hud" aria-label="Focus session" ref={box} tabIndex={-1}>
      {run.done ? <><h1>{spanText(run.minutes)} done</h1><p>{run.label ? `You worked on “${run.label}”. ` : ''}New marigolds are growing by the path.</p>
        <div className="row">{item && !item.done && <button className="btn main" onClick={() => { toggle(item.kind, item.id); s.leaveFocus(); }}>Tick off “{item.title}”</button>}<button className={`btn ${item && !item.done ? '' : 'main'}`} onClick={s.leaveFocus}>Back to my list</button><button className="btn" onClick={() => s.startFocus({ place: run.place, label: run.label, taskId: run.taskId, minutes: run.minutes })}>Another {spanText(run.minutes)}</button></div></>
        : <><p className="what">{run.label || 'Focus'}</p><div className="time" role="timer" aria-label={`${plural(Math.ceil(left / 6e4), 'minute')} left`}>{clockText(left)}</div><div className="track"><i style={{ width: `${100 - (left / (run.minutes * 6e4)) * 100}%` }} /></div>
          <div className="row"><button className="btn" onClick={() => s.setRun(run.paused ? resumeRun(run, Date.now()) : pauseRun(run, Date.now()))}><Icon n={run.paused ? 'play' : 'pause'} />{run.paused ? 'Resume' : 'Pause'}</button><button className={`btn ${amb.rain ? 'on' : ''}`} aria-pressed={amb.rain} onClick={() => setAmb({ ...amb, rain: !amb.rain })}><Icon n="rain" />Rain</button><button className={`btn ${amb.night ? 'on' : ''}`} aria-pressed={amb.night} onClick={() => setAmb({ ...amb, night: !amb.night })}><Icon n="stars" />Night</button><button className="btn" onClick={s.leaveFocus}>{minutesDone(run, now) ? 'End early' : 'Cancel'}</button></div></>}
    </section>
  );
}
