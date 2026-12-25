import { useEffect, useRef, useState } from 'react';
import { SEASON_DAYS, jobFor } from '../engine/plan';
import { balance, closedDays, resultOf, RULES } from '../engine/engine';
import type { GameState } from '../engine/types';
import { lampsOf, useStore, type FocusRun } from '../store';
import { sound } from '../audio/audio';
import type { Spot } from '../world/World';
import { Icon, plural } from './bits';

export function Hud({ g, zoom }: { g: GameState; zoom: (d: number) => void }) {
  const s = useStore(); const se = g.season; const farm = () => s.set({ dialog: 'farm' });
  return (
    <>
      <div className="stats-bar">
        <button onClick={farm} aria-label={`${balance(g)} points. Open the farm window.`} title="Points"><Icon n="coin" />{balance(g)}</button>
        <button onClick={farm} aria-label={`${se.lives} of ${RULES.lives} lives`} title="Lives"><span className="live"><Icon n="ear" s={20} /></span>{se.lives}</button>
        <button onClick={farm} aria-label={plural(g.bags, 'fertilizer bag')} title="Fertilizer bags"><Icon n="bag" />{g.bags}</button>
        <button onClick={farm} aria-label={plural(se.tokens, 'saved rest day')} title="Saved rest days"><Icon n="moon" />{se.tokens}</button>
        <i />
        <button onClick={() => { s.setSettings({ sound: !s.settings.sound }); if (!s.settings.sound) sound.enable(true); }} aria-label="Sound" aria-pressed={s.settings.sound}><Icon n={s.settings.sound ? 'on' : 'off'} /></button>
        <button onClick={() => s.set({ dialog: 'settings' })} aria-label="Settings"><Icon n="gear" /></button>
      </div>
      <div className="rail">
        <button onClick={() => s.set({ dialog: 'focus' })}><Icon n="focus" s={24} /><span>Focus</span></button>
        <button className="shop-open" onClick={() => s.set({ dialog: 'shop' })} aria-label="Shop"><Icon n="shop" s={24} /><span>Shop</span></button>
        <button onClick={() => s.set({ view: 'walk', preview: null })}><Icon n="walk" s={24} /><span>Walk</span></button>
        <button onClick={() => s.set({ view: 'photo', preview: null })}><Icon n="camera" s={24} /><span>Photo</span></button>
        <button className="z" onClick={() => zoom(1)} aria-label="Zoom in"><Icon n="plus" /></button>
        <button className="z" onClick={() => zoom(-1)} aria-label="Zoom out"><Icon n="minus" /></button>
      </div>
      <Season g={g} />
    </>
  );
}

const WORDS = { full: 'day of work', half: 'half day', rest: 'rest day', missed: 'missed' } as const;
/** The whole season as one row of rice, and a slider to look ahead or back. */
function Season({ g }: { g: GameState }) {
  const s = useStore(); const se = g.season; const closed = closedDays(se); const at = s.preview ?? Math.min(closed, SEASON_DAYS); const r = resultOf(se, at);
  return (
    <div className={`season ${s.preview !== null ? 'looking' : ''}`}>
      <div className="stalks" aria-hidden="true">
        {Array.from({ length: SEASON_DAYS }, (_, i) => { const d = i + 1, x = resultOf(se, d); return <i key={d} className={`${x?.outcome ?? (d === se.day ? 'now' : 'todo')} ${d === s.preview ? 'at' : ''} ${jobFor(d).type}`}>{x?.outcome === 'missed' ? <Icon n="x" s={14} /> : x?.outcome === 'rest' ? <Icon n="moon" s={15} /> : x ? <Icon n="ear" s={x.outcome === 'full' ? 25 : 16} /> : <b />}</i>; })}
        <input type="range" min={0} max={SEASON_DAYS} value={at} aria-label="Look at another day of the season" aria-valuetext={at ? `Day ${at}, ${jobFor(at).job}` : 'Before day 1'} onChange={(e) => { const v = +e.target.value; s.set({ preview: v === closed ? null : v }); }} />
      </div>
      <p>{s.preview === null ? <>Day {Math.min(se.day, SEASON_DAYS)}. Drag along the season to look ahead.</> : <><span>{at === 0 ? 'Before day 1: dry ground.' : `Day ${at}: ${jobFor(at).job}.`} {r ? `It was a ${WORDS[r.outcome]}.`.replace('a missed', 'missed') : at > closed ? 'This is how it looks if every job gets done.' : ''}</span><button onClick={() => s.set({ preview: null })}>Back to today</button></>}</p>
    </div>
  );
}

export function WalkHud({ spot, lamp, use, stick }: { spot: Spot | null; lamp?: { title: string; done: boolean }; use: () => void; stick: (x: number, y: number) => void }) {
  const set = useStore((s) => s.set); const base = useRef<HTMLDivElement>(null); const [k, setK] = useState({ x: 0, y: 0 });
  const mv = (e: React.PointerEvent) => { const r = base.current!.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } setK({ x, y }); stick(x, y); };
  const end = () => { setK({ x: 0, y: 0 }); stick(0, 0); }; useEffect(() => () => stick(0, 0), []);
  return (
    <>
      <button className="btn leave" onClick={() => set({ view: 'home' })}>Back to my list</button>
      {spot && <button className="btn main prompt" onClick={use}><kbd>E</kbd>{lamp ? (lamp.done ? `Put out: ${lamp.title}` : `Light the lamp: ${lamp.title}`) : spot.label}</button>}
      <p className="keys">Arrow keys or WASD to walk, Shift to run, drag to look around</p>
      <div className="stick" ref={base} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); mv(e); }} onPointerMove={(e) => e.buttons && mv(e)} onPointerUp={end} onPointerCancel={end} aria-hidden="true"><i style={{ transform: `translate(${k.x * 38}px, ${k.y * 38}px)` }} /></div>
    </>
  );
}

export function PhotoHud({ take, zoom }: { take: () => void; zoom: (d: number) => void }) {
  const set = useStore((s) => s.set); const [flash, setFlash] = useState(0);
  return (
    <>
      {flash > 0 && <div className="flash" key={flash} />}
      <div className="dock"><button className="round" onClick={() => zoom(-1)} aria-label="Zoom out"><Icon n="minus" /></button><button className="btn main" onClick={() => { setFlash(flash + 1); sound.play('click'); take(); }}><Icon n="camera" />Save photo</button><button className="round" onClick={() => zoom(1)} aria-label="Zoom in"><Icon n="plus" /></button><button className="btn" onClick={() => set({ view: 'home' })}>Done</button></div>
    </>
  );
}

const clock = (ms: number) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
export function FocusHud({ g, run, amb, setAmb, toggle }: { g: GameState; run: FocusRun; amb: { rain: boolean; night: boolean }; setAmb: (a: { rain: boolean; night: boolean }) => void; toggle: (k: 'task' | 'habit', id: string) => void }) {
  const s = useStore(); const [, tick] = useState(0); const left = run.done ? 0 : run.paused ? run.left : Math.max(0, run.endsAt - Date.now()); const item = run.taskId ? lampsOf(g).find((l) => l.id === run.taskId) : undefined;
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(t); }, []);
  useEffect(() => { document.title = run.done ? 'Time’s up | Growlist' : `${clock(left)} ${run.label || 'Focus'} | Growlist`; }); useEffect(() => () => { document.title = 'Growlist'; }, []);
  useEffect(() => { if (left > 0 || run.done || run.paused) return; sound.play('end'); s.logFocus(run, run.minutes); s.set({ focus: { ...run, done: true } }); }, [left > 0, run.done, run.paused]);
  const leave = () => { if (!run.done) { const m = Math.floor((run.minutes * 6e4 - left) / 6e4); s.logFocus(run, m); if (m) s.toast(`${plural(m, 'minute')} of focus saved.`); } s.set({ focus: null, view: 'home' }); };
  return (
    <section className="focus-hud" aria-label="Focus session">
      {run.done ? <><h1>{plural(run.minutes, 'minute')} done</h1><p>New marigolds are growing by the path.</p>
        <div className="row">{item && !item.done && <button className="btn main" onClick={() => { toggle(item.kind, item.id); leave(); }}>Tick off “{item.title}”</button>}<button className={`btn ${item && !item.done ? '' : 'main'}`} onClick={leave}>Back to my list</button><button className="btn" onClick={() => s.set({ focus: { ...run, done: false, paused: false, endsAt: Date.now() + run.minutes * 6e4 } })}>Another {run.minutes} minutes</button></div></>
        : <><p className="what">{run.label || 'Focus'}</p><div className="time" role="timer" aria-label={`${clock(left)} left`}>{clock(left)}</div><div className="track"><i style={{ width: `${100 - (left / (run.minutes * 6e4)) * 100}%` }} /></div>
          <div className="row"><button className="btn" onClick={() => s.set({ focus: run.paused ? { ...run, paused: false, endsAt: Date.now() + run.left } : { ...run, paused: true, left } })}><Icon n={run.paused ? 'play' : 'pause'} />{run.paused ? 'Resume' : 'Pause'}</button><button className={`btn ${amb.rain ? 'on' : ''}`} aria-pressed={amb.rain} onClick={() => setAmb({ ...amb, rain: !amb.rain })}><Icon n="rain" />Rain</button><button className={`btn ${amb.night ? 'on' : ''}`} aria-pressed={amb.night} onClick={() => setAmb({ ...amb, night: !amb.night })}><Icon n="stars" />Night</button><button className="btn" onClick={leave}>End early</button></div></>}
    </section>
  );
}
