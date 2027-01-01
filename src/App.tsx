import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import * as E from './engine/engine';
import { EMPTY, fieldAfter, fieldText, wellDug, wellSoon, type SceneParams } from './engine/params';
import { jobLine } from './engine/reminders';
import { newSeason } from './engine/engine';
import { jobFor } from './engine/plan';
import { field, lampsOf, useStore } from './store';
import { QUIET, sound, type Mix } from './audio/audio';
import type { World, WorldState, Mode } from './world/World';
import type { Quality } from './world/post';
import { putOn, wornBy } from './engine/look';
import { plantsOf } from './engine/shop';
import type { PlotId, ShopId } from './engine/types';
import { Planner, type Hands } from './ui/Planner';
import { FocusHud, PlacePicker } from './ui/Focus';
import { Hud, PhotoHud } from './ui/Hud';
import { photoCaption, photoPlace } from './engine/caption';
import { withCaption } from './photo';
import { useReminders } from './reminders';
import { DEFAULT_LOOK, Intro, Over, Setup } from './ui/Setup';
import { Dialogs, Result } from './ui/Dialogs';
import { FarmWindow } from './ui/FarmWindow';
import { Shop } from './ui/Shop';
import { Tour } from './ui/Paatti';
import { KolamArt } from './ui/bits';
import { useListMotion } from './ui/motion';

/** The farm behind the title: one evening before harvest. */
const DEMO: SceneParams = fieldAfter(newSeason(1, '2026-01-01'), 28);
const FRESH = newSeason(1, '2026-01-01');
const LEVELS: Quality[] = ['full', 'balanced', 'light'];

/** Picks a starting level from the graphics chip. The frame timer lowers it later if needed. */
function guessQuality(): Quality {
  try {
    const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return 'light';
    const x = gl.getExtension('WEBGL_debug_renderer_info'); const n = String(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (/swiftshader|llvmpipe|software/i.test(n)) return 'light'; if (/nvidia|geforce|rtx|radeon (rx|pro)|apple m/i.test(n)) return 'full'; if (/iris|arc|apple/i.test(n)) return 'balanced';
    return 'light';
  } catch { return 'light'; }
}

const LINES: Record<string, string> = {
  horses: 'Terracotta horses for Ayyanar, the guardian who rides the village edge at night.', nursery: 'Seeds start here on day 2 and move to the field on day 7.',
  floor: 'The harvest is threshed and stacked here on day 30.', tulasi: 'A tulasi plant, watered every morning.',
};

export function App() {
  const s = useStore(); const g = s.game; const { settings, view } = s;
  const canvas = useRef<HTMLCanvasElement>(null); const world = useRef<World | null>(null);
  const [load, setLoad] = useState<'loading' | 'ready' | 'none'>('loading'); const [gen, setGen] = useState(0); const [slow, setSlow] = useState<Quality | null>(null); const guess = useMemo(guessQuality, []);
  const [hover, setHover] = useState<{ label: string; x: number; y: number } | null>(null); const [setupLook, setSetupLook] = useState(false); const [demo, setDemo] = useState<number | null>(null);
  const quality: Quality = settings.quality === 'auto' ? slow ?? guess : slow && LEVELS.indexOf(slow) > LEVELS.indexOf(settings.quality) ? slow : settings.quality;
  const [sysReduce, setSysReduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches); useEffect(() => { const m = matchMedia('(prefers-reduced-motion: reduce)'), f = () => setSysReduce(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  const reduce = settings.motion === 'reduced' || (settings.motion === 'system' && sysReduce);

  const lamps = g ? lampsOf(g) : []; const tally = g ? E.dayTally(g) : null;
  const ws: WorldState = {
    params: g ? (view === 'closing' ? field(g, Math.min(E.closedDays(g.season), 30) - 1) : field(g)) : view === 'setup' ? (demo ? fieldAfter(FRESH, 0, demo) : EMPTY) : DEMO, frac: tally ? tally.kolam.frac : view === 'intro' ? 1 : 0, seed: g ? E.kolamSeed(g.season.n, E.listDay(g.season)) : 1048, lamps: g ? lamps.map((l) => l.done) : view === 'setup' && demo !== null ? [demo > 0] : [true, true, true, true, true], look: s.draftLook ?? g?.look ?? DEFAULT_LOOK,
    owned: g?.owned ?? [], plants: g ? plantsOf(g) : [], blooms: g?.focus.length ?? 0, coloured: !!g && E.owns(g, 'colours'), reduce, quality, job: g ? jobFor(g.season.day) : demo !== null ? jobFor(1) : undefined, resting: !!s.focus && (s.focus.paused || !!s.focus.done),
  };
  const wsRef = useRef(ws); wsRef.current = ws;

  // ---------- world lifetime ----------
  useEffect(() => {
    const c = canvas.current!; let w: World | undefined, dead = false; setLoad('loading');
    const lost = (e: Event) => { e.preventDefault(); if (dead) return; console.warn('Graphics context lost at', wsRef.current.quality); const next = LEVELS[LEVELS.indexOf(wsRef.current.quality) + 1]; if (gen >= 2) { setLoad('none'); return; } setSlow(next ?? 'light'); setGen(gen + 1); };
    c.addEventListener('webglcontextlost', lost);
    void (async () => {
      try {
        const { World } = await import('./world/World'); if (dead) return; await new Promise((r) => setTimeout(r, 30)); w = new World(c, wsRef.current.look); world.current = w; if (import.meta.env.MODE === 'check') Object.assign(window, { w, store: useStore });
        w.on = {
          sfx: (n) => sound.play(n),
          hover: (h) => { if (!h) return setHover(null); const l = h.id === 'lamp' ? lampsRef.current[h.index!] : null; setHover({ label: l ? `${l.title}${l.done ? ', done' : ''}` : h.label, x: h.x, y: h.y }); }, pick: (id, i) => pickRef.current(id, i),
        };
        const v = useStore.getState().view; w.setMode(v === 'intro' ? 'intro' : 'home'); await w.warm(wsRef.current); if (dead) return; setLoad('ready');
      } catch (e) { console.error(e); if (!dead) setLoad('none'); }
    })();
    return () => { dead = true; c.removeEventListener('webglcontextlost', lost); if (world.current === w) world.current = null; w?.dispose(); };
  }, [gen]);

  // Lower the quality once if frames stay slow for a while (automatic mode only).
  useEffect(() => {
    if (load !== 'ready' || settings.quality !== 'auto' || quality === 'light') return; const w = world.current!; let sum = 0, n = 0;
    w.on.frame = (ms) => { if (ms > 1000 || document.hidden) return; sum += ms; if (++n < 90) return; if (sum / n > 42) setSlow(LEVELS[LEVELS.indexOf(quality) + 1]); sum = n = 0; }; return () => { w.on.frame = undefined; };
  }, [load, quality, settings.quality]);

  // ---------- state to world ----------
  useEffect(() => { if (load === 'ready' && view !== 'closing' && view !== 'result') world.current?.sync(ws); });
  const mode: Mode | null = view === 'intro' ? 'intro' : view === 'setup' ? (setupLook ? 'look' : demo !== null ? 'home' : 'intro') : view === 'home' ? (s.draftLook ? 'look' : 'home') : view === 'photo' ? view : view === 'focus' ? 'focus' : view === 'place' ? 'map' : view === 'over' ? 'home' : null;
  const place = s.focus?.place; useEffect(() => { if (load === 'ready' && mode) { const r = useStore.getState().focus; world.current?.setMode(mode, place, !!r && Date.now() - r.startedAt > 4000); setHover(null); } }, [mode, place, load]);
  useEffect(() => { const w = world.current; if (load !== 'ready' || !w || view !== 'home') return; w.preview(s.preview === null || !g ? null : field(g, s.preview)); }, [s.preview, load, view]);
  useEffect(() => {
    const inset = () => { const w = world.current; if (!w) return; const small = innerWidth < 760; const h = innerHeight;
      if (mode === 'look') small ? w.setInset(0, 0, 0, h * 0.62) : w.setInset(Math.min(560, innerWidth * 0.42), 0, 0, 0); else if (view === 'home' && s.open) small ? w.setInset(0, 0, 0, h * 0.5) : w.setInset(410, 0, 0, 60); else if (view === 'setup' || view === 'over') small ? w.setInset(0, 0, 0, h * 0.5) : w.setInset(Math.min(560, innerWidth * 0.42), 0, 0, 0); else if (view === 'intro' && !small) w.setInset(innerWidth * 0.3, 0, 0, 0); else if (view === 'place') w.setInset(0, 0, 64, 178); else w.setInset(0, 0, 0, view === 'focus' ? (small ? 236 : 180) : small && view === 'intro' ? h * 0.3 : 0); };
    inset(); addEventListener('resize', inset); return () => removeEventListener('resize', inset);
  }, [view, s.open, load, mode]);

  // ---------- sound ----------
  const [amb, setAmb] = useState({ rain: false, night: false });
  useEffect(() => { if (view !== 'focus') setAmb({ rain: false, night: false }); }, [view]);
  useEffect(() => { const w = world.current; if (w) { w.focusRain = amb.rain; w.focusNight = amb.night; } }, [amb, view]);
  useEffect(() => {
    const m: Mix = { ...QUIET, birds: 0.5, wind: 0.22, water: 0.08, music: settings.music * 0.55 };
    if (view === 'intro') m.birds = 0.3; if (view === 'closing' || view === 'result') { m.birds = 0.05; m.crickets = 0.35; m.music = settings.music * 0.25; }
    if (view === 'focus') { const p = s.focus?.place; m.music = settings.music * 0.4; if (p === 'pond' || p === 'well') m.water = 0.55; if (p === 'banyan' || p === 'swing' || p === 'mango') m.wind = 0.5; if (amb.rain) { m.rain = 0.6; m.birds = 0.08; } if (amb.night) { m.crickets = 0.5; m.birds = 0; } }
    sound.setMix(m);
  }, [view, s.focus?.place, amb, settings.music]);
  // Browsers only start audio after a click, so a saved "on" waits for the first one.
  useEffect(() => { if (!settings.sound) { sound.enable(false); return; } const go = () => { sound.enable(true); }; if (navigator.userActivation?.hasBeenActive) { go(); return; } addEventListener('pointerdown', go, { once: true }); addEventListener('keydown', go, { once: true }); return () => { removeEventListener('pointerdown', go); removeEventListener('keydown', go); }; }, [settings.sound]);

  // ---------- actions ----------
  const toggle = useCallback((kind: 'task' | 'habit', id: string) => {
    const st = useStore.getState(); if (!st.game || (st.view !== 'home' && st.view !== 'focus')) return; const i = lampsOf(st.game).findIndex((l) => l.id === id); const r = kind === 'task' ? st.toggle(id) : st.toggleHabit(id); if (!r) return;
    const after = useStore.getState().game!; const { total, done } = E.dayTally(after).kolam; const all = total > 0 && done === total; if (r.done) { sound.task(done - 1, all); if (all) st.say('Every loop is drawn. The kolam is complete.'); } else sound.play('undo'); if (i >= 0) world.current?.taskDone(i, r.done, all && r.done, kind === 'task' && !after.tasks.find((t) => t.id === id)?.carried ? 'task' : 'habit');
  }, []);
  const seeSeason = useCallback(() => useStore.getState().set({ view: 'over', tab: 'today' }), []);
  // The season ended at midnight: play its last night, now or as soon as the farm has loaded.
  useEffect(() => {
    if (view !== 'closing' || load === 'loading') return; let gone = false; const st = useStore.getState(); const done = () => { if (!gone) st.set({ view: 'result' }); };
    if (load === 'none' || !world.current || !st.report || !st.game) { done(); return; } st.set({ said: '' }); void world.current.playClose(st.report, field(st.game)).then(done); return () => { gone = true; };
  }, [view, load]);
  const buy = useCallback((id: ShopId, plot?: PlotId) => {
    const st = useStore.getState(); if (!st.buy(id, plot)) return false; sound.play('coin'); if (id === 'pesticide') world.current?.fixed();
    // The shop says what was bought itself. Its other goods are never sold outside it.
    if (st.dialog !== 'shop') st.toast(id === 'farmhand' ? 'The farmhand finished yesterday’s job.' : id === 'pesticide' ? 'The pests are gone.' : 'One fertilizer bag added.'); return true;
  }, []);
  const see = useCallback((id: ShopId, plot?: PlotId) => { const st = useStore.getState(); if (wornBy(id) && st.game) st.set({ draftLook: putOn(st.game.look, id), view: 'home', preview: null }); else { if (innerWidth < 760) st.set({ open: false }); setTimeout(() => world.current?.bought(id, plot), 60); } }, []);
  const hands: Hands = useMemo(() => ({ toggle, buy, see, click: () => sound.play('click') }), [toggle, buy, see]);

  const lampsRef = useRef(lamps); lampsRef.current = lamps;
  const pickRef = useRef<(id: string, i?: number) => void>(() => {});
  pickRef.current = (id, i) => {
    const st = useStore.getState(); if (!st.game) return; if (id === 'lamp') { const l = lampsRef.current[i!]; if (l) toggle(l.kind, l.id); return; }
    if (id === 'paatti') return st.set({ dialog: 'checkin' }); if (id === 'house') return st.set({ view: 'home', dialog: 'shop' });
    if (id === 'banyan' || id === 'pond') return st.set({ dialog: 'focus', focusPlace: id }); if (id === 'field' && g) return st.say(fieldText(field(g), E.closedDays(g.season))); if (id === 'sign' && g) return st.say(jobLine(g)); if (id === 'well' && g) return st.say(wellDug(field(g)) ? 'The well feeds the channel to your field.' : wellSoon(g.season.day)); if (LINES[id]) st.say(LINES[id]);
  };
  useEffect(() => { if (!s.said) return; const t = setTimeout(() => s.set({ said: '' }), 5200); return () => clearTimeout(t); }, [s.said]);

  useEffect(() => { const f = () => useStore.getState().settleAway(); f(); const t = setInterval(f, 30000); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); }; }, [view, s.dialog, s.tour]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const st = useStore.getState(); if (e.ctrlKey || e.metaKey || e.altKey || st.dialog || document.querySelector('dialog[open]')) return; const a = document.activeElement as HTMLElement | null; if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) { if (e.key === 'Escape') a.blur(); return; }
      if (st.view === 'closing' && (e.key === 'Escape' || e.key === ' ')) { world.current?.skip(); return; } if (st.view === 'photo' && e.key === 'Escape') return st.set({ view: 'home' }); if (st.view !== 'home' || !st.game) return;
      const k = e.key.toLowerCase(); if (/^[1-9]$/.test(k)) { const l = lampsOf(st.game)[+k - 1]; if (l) toggle(l.kind, l.id); return; } if (k === 'n') { e.preventDefault(); st.set({ tab: 'today', open: true, preview: null }); setTimeout(() => document.getElementById('add-task')?.focus(), 30); }
      if (k === 'f') st.set({ dialog: 'focus' }); if (world.current && k === 'p') st.set({ view: 'photo', preview: null }); if (k === 'h') st.set({ open: !st.open }); if (k === '?') st.set({ dialog: 'help' });
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [toggle]);
  useReminders();
  useEffect(() => { document.documentElement.dataset.theme = settings.theme; }, [settings.theme]);
  useEffect(() => { document.documentElement.dataset.motion = reduce ? 'reduced' : 'full'; }, [reduce]);

  const photo = async () => { await document.fonts?.load('700 40px "Baloo 2"').catch(() => {}); const now = useStore.getState().game; const b = await world.current?.capture(now ? (f) => withCaption(f, photoCaption(now), photoPlace(now)) : undefined); if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${(g?.farmerName || 'growlist').replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}-day-${g?.season.day ?? 1}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const saidBox = useRef<HTMLDivElement>(null), toastBox = useRef<HTMLDivElement>(null); useListMotion(saidBox, false); useListMotion(toastBox, false);
  const play = view === 'home' && g;
  return (
    <div className={`app view-${view} ${load === 'none' ? 'flat' : ''}`} style={{ '--ph': 0 } as CSSProperties}>
      <canvas key={gen} ref={canvas} className={`world ${load === 'ready' ? 'in' : ''}`} aria-label={g ? `Your farm. ${fieldText(field(g), E.closedDays(g.season))}` : 'A floating rice farm'} role="img" />
      {load === 'loading' && <div className="loader" role="status"><KolamArt seed={1048} size={150} /><p>Waking the farm</p></div>}
      {load === 'none' && view !== 'intro' && <p className="noworld" role="status">3D graphics aren’t available in this browser, so the farm is hidden. Your list and season still work.</p>}

      {view === 'intro' && <Intro ready={load !== 'loading'} start={(on) => { s.setSettings({ sound: on }); if (on) sound.enable(true); s.set({ view: 'setup', draftLook: { ...DEFAULT_LOOK } }); }} />}
      {view === 'setup' && <Setup onLook={setSetupLook} onPose={(p) => world.current?.setPose(p)} onDemo={(x) => { setDemo(x); if (x || demo) world.current?.taskDone(0, !!x, false, 'task'); }} />}
      {play && !s.draftLook && <><Hud g={g} zoom={(d) => world.current?.zoom(d)} /><Planner g={g} hands={hands} /></>}
      {hover && play && <div className="hover" style={{ left: hover.x, top: hover.y }}>{hover.label}</div>}
      {view === 'photo' && g && <PhotoHud g={g} take={photo} zoom={(d) => world.current?.zoom(d)} />}
      {view === 'place' && g && <PlacePicker g={g} world={world} flat={load !== 'ready'} />}
      {view === 'focus' && s.focus && g && <FocusHud g={g} run={s.focus} amb={amb} setAmb={setAmb} toggle={toggle} />}
      {view === 'closing' && load === 'ready' && <button className="btn skip" onClick={() => world.current?.skip()}>Skip</button>}
      {view === 'result' && g && s.report && <Result g={g} rep={s.report} next={seeSeason} photo={photo} />}
      {view === 'over' && g && <Over g={g} next={(goals) => { s.next(goals); setTimeout(() => void world.current?.nextMorning(wsRef.current), 0); }} photo={photo} />}
      {g && <Dialogs g={g} world={world} />}
      {g && s.dialog === 'farm' && <FarmWindow g={g} hands={hands} close={() => s.set({ dialog: null })} />}
      {g && s.dialog === 'shop' && <Shop g={g} hands={hands} close={() => s.set({ dialog: null })} />}

      {play && s.tour !== null && <Tour g={g} at={s.tour} />}

      <div className="said" aria-live="polite" ref={saidBox}>{s.said && <p key={s.said} data-id={s.said}>{s.said}</p>}</div>
      <div className="toasts" role="status" ref={toastBox}>{s.toasts.map((t) => <div key={t.id} data-id={t.id} className="toast">{t.text}{t.undo && <button onClick={() => { t.undo!(); s.set({ toasts: s.toasts.filter((x) => x.id !== t.id) }); }}>Undo</button>}</div>)}</div>
    </div>
  );
}
