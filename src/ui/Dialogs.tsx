import { useEffect, useState, type RefObject } from 'react';
import * as E from '../engine/engine';
import { longDate, today } from '../engine/dates';
import { jobFor } from '../engine/plan';
import type { CloseReport } from '../engine/engine';
import type { GameState, Look } from '../engine/types';
import { lampsOf, useStore } from '../store';
import type { PlaceId, World } from '../world/World';
import { Dialog, Icon, Pick, plural, Switch } from './bits';
import { Looks, Restore } from './Setup';

const PLACES: { id: PlaceId; name: string; line: string; needs?: 'swing' | 'land' }[] = [
  { id: 'banyan', name: 'Under the banyan', line: 'Shade and rustling leaves' }, { id: 'pond', name: 'By the lotus pond', line: 'Slow water' }, { id: 'thinnai', name: 'On the thinnai', line: 'The front bench, next to Paatti' },
  { id: 'well', name: 'At the well', line: 'Birds and water' }, { id: 'swing', name: 'On the banyan swing', line: 'Buy the swing in the Farm tab', needs: 'swing' }, { id: 'mango', name: 'In the mango grove', line: 'Buy extra land in the Farm tab', needs: 'land' },
];

export function Dialogs({ g, startFocus, world }: { g: GameState; startFocus: (p: PlaceId, m: number, label: string, id?: string) => void; world: RefObject<World | null> }) {
  const s = useStore(); const close = () => s.set({ dialog: null, focusPlace: null, focusTask: null }); const d = s.dialog;
  return (
    <>
      {d === 'settings' && <SettingsBox g={g} close={close} />}
      {d === 'checkin' && <Checkin g={g} close={close} />}
      {d === 'focus' && <FocusBox g={g} close={close} start={startFocus} />}
      {d === 'help' && <Help close={close} />}
      {d === 'away' && <Away g={g} close={close} />}
      {d === 'goaldone' && <GoalDone g={g} close={close} />}
      {s.draftLook && s.view === 'home' && <Farmer g={g} look={s.draftLook} world={world} />}
    </>
  );
}

function Farmer({ g, look, world }: { g: GameState; look: Look; world: RefObject<World | null> }) {
  const s = useStore(); const [name, setName] = useState(g.farmerName ?? '');
  return <form className="sheet" onSubmit={(e) => { e.preventDefault(); s.set({ game: { ...g, look, ...(name.trim() || g.farmerName !== undefined ? { farmerName: name.trim() } : {}) }, draftLook: null }); }}><div className="sheet-body"><h1>Your farmer</h1><label className="field">Name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} autoComplete="off" /></label><Looks look={look} set={(l) => { s.set({ draftLook: l }); world.current?.setLookNow(l); }} /></div><footer className="row"><button className="btn main big">Save</button><button type="button" className="btn big" onClick={() => s.set({ draftLook: null })}>Cancel</button></footer></form>;
}

function GoalDone({ g, close }: { g: GameState; close: () => void }) {
  const s = useStore(), won = s.goalDone, goal = E.findGoal(g, won?.goalId), all = g.goals.every((x) => x.completedDay);
  return <Dialog title="Goal done" onClose={close}><p>You finished every step{goal ? ` of “${goal.title}”` : ''}. {won?.points ? `That’s ${won.points} points.` : 'You already have all of this month’s goal points.'} {all ? 'With every goal done, the harvest pays in full for your goals.' : 'The harvest pays more for each goal you finish.'}</p><p>There’s still time this season. You can add stretch steps in the Goals tab, and they’ll keep counting as goal work.</p><footer className="row"><button className="btn main" onClick={close}>Keep growing</button><button className="btn" onClick={() => { close(); s.set({ tab: 'goals', open: true, view: 'home' }); }}>Add a stretch step</button></footer></Dialog>;
}

function FocusBox({ g, close, start }: { g: GameState; close: () => void; start: (p: PlaceId, m: number, label: string, id?: string) => void }) {
  const s = useStore(); const open = lampsOf(g).filter((l) => !l.done); const [task, setTask] = useState(s.focusTask ?? open[0]?.id ?? ''); const [m, setM] = useState(25); const [p, setP] = useState<PlaceId>(s.focusPlace ?? 'banyan');
  return (
    <Dialog title="Focus" onClose={close} className="wide">
      <Pick label="Work on" value={task} set={setTask} options={[...open.map((l) => [l.id, l.title] as [string, string]), ['', 'Something else']]} />
      <fieldset className="places"><legend>Where to sit</legend><div>{PLACES.map((x) => { const no = !!x.needs && !E.owns(g, x.needs); return <label key={x.id} className={p === x.id ? 'on' : ''}><input type="radio" name="place" disabled={no} checked={p === x.id} onChange={() => setP(x.id)} /><b>{x.name}</b><span>{no || !x.needs ? x.line : x.id === 'swing' ? 'Back and forth' : 'Your own quiet island'}</span></label>; })}</div></fieldset>
      <Pick label="For how long" value={m} set={setM} options={[[15, '15 minutes'], [25, '25 minutes'], [50, '50 minutes']]} />
      <footer className="row"><button className="btn main big" onClick={() => start(p, m, open.find((l) => l.id === task)?.title ?? '', task || undefined)}>Start {m} minutes</button></footer>
    </Dialog>
  );
}

function Checkin({ g, close }: { g: GameState; close: () => void }) {
  const s = useStore(); const w = E.weekOf(g.season.day), prev = g.weekGoals.find((x) => x.week === w - 1), now = g.weekGoals.find((x) => x.week === w); const [v, setV] = useState(now?.title ?? ''); const last = g.season.results.filter((r) => E.weekOf(r.day) === w - 1); const full = last.filter((r) => r.outcome === 'full').length;
  return (
    <Dialog title={`Paatti asks about week ${w}`} onClose={close}>
      {w > 1 && <p>{full >= 5 ? `${full} days of work last week. The field shows it.` : full ? `${plural(full, 'day')} of work last week. That fed the field.` : 'Last week was a hard one. This one starts clean.'}</p>}
      {prev && <Switch on={prev.done} set={() => s.toggleWeekGoal(prev.week)}>Did you finish “{prev.title}”?</Switch>}
      <form onSubmit={(e) => { e.preventDefault(); if (!v.trim()) return; s.setWeekGoal(v); close(); s.toast('This week’s goal is set.'); }}><label className="field">What should be done by the end of this week?<input autoFocus value={v} onChange={(e) => setV(e.target.value)} maxLength={120} placeholder="Finish chapters 1 to 3" /></label><footer className="row"><button className="btn main" disabled={!v.trim()}>Set goal</button></footer></form>
    </Dialog>
  );
}

function Help({ close }: { close: () => void }) {
  return (
    <Dialog title="How it works" onClose={close}>
      <ul className="help"><li><b>Each task</b> does its share of the day’s farm job and earns 10 points, or 15 if it’s for one of your monthly goals. The first 7 tasks a day earn points.</li><li><b>The day closes by itself at midnight.</b> Finish 75% of your tasks for a day of work. From 50% no life is lost, but the count of days in a row starts again.</li><li><b>Under 50%</b> uses one of your 7 lives. When all 7 are gone, a flood takes the crop.</li><li><b>Six days of work in a row</b> earn 30 points and a rest day. You can save two. On a rest day the farm stands still, and a saved one is used before a life is.</li><li><b>Yesterday’s unfinished tasks</b> can be added to today to finish yesterday’s farm job.</li><li><b>The crop needs fertilizer</b> on days 6, 12, 18 and 24. Three days of work on any goal earn a free bag. Without a bag, pests get into a few patches.</li><li><b>Habits</b> draw the day’s kolam. The farm doesn’t depend on them.</li><li><b>On day 30</b> the harvest pays up to 500 points, depending on the crop and your goals. A month’s goals share 150 more points between them.</li></ul>
      <h3>Keys</h3><dl className="keylist">{[['N', 'New task'], ['1 to 9', 'Tick a task or habit'], ['F', 'Focus'], ['W', 'Walk around'], ['P', 'Photo'], ['H', 'Hide or show the planner'], ['Esc', 'Go back, or skip a scene']].map(([k, t]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{t}</dd></div>)}</dl>
    </Dialog>
  );
}

function SettingsBox({ g, close }: { g: GameState; close: () => void }) {
  const s = useStore(), x = s.settings, set = s.setSettings; const [sure, setSure] = useState(false); const paused = E.isPaused(g.season, today()); const [days, setDays] = useState(3);
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'growlist', game: g }, null, 1)], { type: 'application/json' })); a.download = `growlist-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  return (
    <Dialog title="Settings" onClose={close} className="wide">
      <h3>Sound</h3>
      <Switch on={x.sound} set={(v) => set({ sound: v })}>Sound</Switch>
      <label className="range">Volume<input type="range" min={0} max={1} step={0.05} value={x.volume} onChange={(e) => set({ volume: +e.target.value })} /></label>
      <label className="range">Veena music<input type="range" min={0} max={1} step={0.05} value={x.music} onChange={(e) => set({ music: +e.target.value })} /></label>
      <h3>Your day</h3>
      <p className="hint">Each day closes by itself at midnight.</p>
      {paused ? <p className="hint">The season is paused until {longDate(g.season.pausedUntil!)}.</p> : g.season.pauseUsed ? <p className="hint">You’ve used this season’s pause.</p> : <div className="row"><label className="range">Pause the season for<select value={days} onChange={(e) => setDays(+e.target.value)}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{plural(n, 'day')}</option>)}</select></label><button className="btn small" onClick={() => s.pause(days)}>Pause</button><small>Once a season, for illness or travel.</small></div>}
      <h3>The world</h3>
      <Pick label="The sky follows" value={x.sky} set={(v) => set({ sky: v })} options={[['tasks', 'My progress today'], ['clock', 'The real time']]} />
      <Pick label="Graphics" value={x.quality} set={(v) => set({ quality: v })} options={[['auto', 'Automatic'], ['full', 'Full'], ['balanced', 'Balanced'], ['light', 'Light']]} />
      <Pick label="Motion" value={x.motion} set={(v) => set({ motion: v })} options={[['system', 'Same as my device'], ['full', 'Full'], ['reduced', 'Reduced']]} />
      <Pick label="Planner colour" value={x.theme} set={(v) => set({ theme: v })} options={[['dark', 'Dark'], ['light', 'Light']]} />
      <div className="row"><button className="btn" onClick={() => { close(); s.set({ draftLook: { ...g.look }, view: 'home', preview: null }); }}>Change my farmer</button><button className="btn" onClick={() => s.set({ dialog: 'help' })}>How it works</button></div>
      <h3>Your data</h3><p className="hint">Everything is saved in this browser only. Download a backup to move it or keep it safe.</p>
      <div className="row"><button className="btn" onClick={save}>Download backup</button><Restore label="Open a backup" load={(f) => { const ok = s.load(f); if (ok) s.toast('Backup opened.'); return ok; }} /></div>
      {sure ? <div className="trouble"><p><b>Delete your farm and start over?</b> This removes your farmer, field, list, points and kolams from this browser. It can’t be undone.</p><div className="row"><button className="btn bad" onClick={s.reset}>Delete my farm</button><button className="btn" onClick={() => setSure(false)}>Keep it</button></div></div> : <button className="btn quiet" onClick={() => setSure(true)}>Start over</button>}
    </Dialog>
  );
}

const ATTACK = { pests: 'With no fertilizer, pests got into a few patches of the crop. Pesticide in the Farm tab clears them.', flood: 'All 7 lives are used, and a flood took the crop.' };
/** Shown when a season ends. */
export function Result({ g, rep, next, photo }: { g: GameState; rep: CloseReport; next: () => void; photo: () => void }) {
  useEffect(() => { document.getElementById('next-day')?.focus(); }, []);
  return (
    <section className="result" aria-label={`Day ${g.season.day} result`}>
      <h1>{rep.harvested ? 'Harvest day' : 'The end of this season'}</h1>
      <p>{rep.harvested ? 'The crop is cut, threshed and stacked.' : `${ATTACK.flood} Your points, animals and kolams are safe.`}</p>
      {rep.entries.length > 0 && <ul>{rep.entries.map((e, i) => <li key={i}><span>{e.reason}</span><b>+{e.amount}</b></li>)}</ul>}
      <div className="row"><button id="next-day" className="btn main big" onClick={next}>See the season</button><button className="round" onClick={photo} aria-label="Save photo"><Icon n="camera" /></button></div>
    </section>
  );
}

function Away({ g, close }: { g: GameState; close: () => void }) {
  const a = useStore((s) => s.away); if (!a.length) return null; const c = (o: string) => a.filter((r) => r.result.outcome === o).length; const pts = a.reduce((n, r) => n + r.result.points, 0), bags = a.filter((r) => r.bagEarned).length, rests = a.filter((r) => r.tokenEarned).length;
  const days = [c('full') && `${plural(c('full'), 'day')} of work`, c('half') && plural(c('half'), 'half day'), c('rest') && plural(c('rest'), 'rest day'), c('missed') && plural(c('missed'), 'missed day')].filter(Boolean).join(', '); const one = a[0].result, job = a[0].jobsDone.find((j) => j.day === one.day), name = `“${jobFor(one.day).short}”`;
  return (
    <Dialog title={a.length === 1 ? 'Yesterday closed at midnight' : `${a.length} days closed while you were away`} onClose={close}>
      <p>{a.length > 1 ? `${days}.` : one.outcome === 'rest' ? 'It was a rest day, and the farm stood still.' : job ? `${name} is ${job.credit === 1 ? 'done' : `${Math.round(job.credit * 100)}% done`}.` : `${name} didn’t get started. Today is a new day.`} {pts > 0 && `You earned ${pts} points.`}</p>
      {(bags > 0 || rests > 0) && <p>{[bags && `Goal work earned ${plural(bags, 'fertilizer bag')}`, rests && `${bags ? 'six' : 'Six'} days of work in a row earned a rest day`].filter(Boolean).join(', and ')}.</p>}
      {c('missed') > 0 && <p>You have {g.season.lives} of {E.RULES.lives} lives.</p>}
      {a.some((r) => r.attack === 'pests') ? <p>{ATTACK.pests}</p> : a.some((r) => r.noBag) && <p>The crop went without fertilizer. A few patches will be lost once the rice is planted.</p>}
      <footer className="row"><button className="btn main" onClick={close}>Go to day {g.season.day}</button></footer>
    </Dialog>
  );
}
