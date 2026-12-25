import { useEffect, useState, type RefObject } from 'react';
import * as E from '../engine/engine';
import { longDate, today } from '../engine/dates';
import { jobFor, SEASON_DAYS } from '../engine/plan';
import type { CloseReport } from '../engine/engine';
import type { GameState } from '../engine/types';
import { lampsOf, useStore } from '../store';
import type { PlaceId, World } from '../world/World';
import { Dialog, Icon, KolamArt, Pick, plural, Switch } from './bits';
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
      {d === 'goaldone' && <Dialog title="Goal done" onClose={close}><p>You finished every step of “{g.goal.title}”. That’s 150 points, and a finished goal doubles what the harvest pays.</p><p>There’s still time this season. You can add stretch steps in the Goals tab, and they’ll keep counting as goal work.</p><footer className="row"><button className="btn main" onClick={close}>Keep growing</button><button className="btn" onClick={() => { close(); s.set({ tab: 'goals', open: true, view: 'home' }); }}>Add a stretch step</button></footer></Dialog>}
      {s.draftLook && s.view === 'home' && <section className="sheet"><div className="sheet-body"><h1>Your farmer</h1><Looks look={s.draftLook} set={(l) => { s.set({ draftLook: l }); world.current?.setLookNow(l); }} /></div><footer className="row"><button className="btn main big" onClick={() => s.set({ game: { ...g, look: s.draftLook! }, draftLook: null })}>Save</button><button className="btn big" onClick={() => s.set({ draftLook: null })}>Cancel</button></footer></section>}
    </>
  );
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
      {w > 1 && <p>{full >= 5 ? `${full} full days last week. The field shows it.` : full ? `${plural(full, 'full day')} last week. That fed the field.` : 'Last week was a hard one. This one starts clean.'}</p>}
      {prev && <Switch on={prev.done} set={() => s.toggleWeekGoal(prev.week)}>Did you finish “{prev.title}”?</Switch>}
      <form onSubmit={(e) => { e.preventDefault(); if (!v.trim()) return; s.setWeekGoal(v); close(); s.toast('This week’s goal is set.'); }}><label className="field">What should be done by the end of this week?<input autoFocus value={v} onChange={(e) => setV(e.target.value)} maxLength={120} placeholder="Finish chapters 1 to 3" /></label><footer className="row"><button className="btn main" disabled={!v.trim()}>Set goal</button></footer></form>
    </Dialog>
  );
}

function Help({ close }: { close: () => void }) {
  return (
    <Dialog title="How it works" onClose={close}>
      <ul className="help"><li><b>Finish everything</b> and the day’s farm job gets done. That’s 20 points.</li><li><b>Finish half or more</b> and the job is half done. Finish the next day fully to complete it. Two half days in a row count as one missed day.</li><li><b>Finish less than half</b> and the job is missed. From day 3 that costs a life. The first brings pests, the second a drought, the third a flood.</li><li><b>Six full days in a row</b> earn 30 points and a rest day. You can save two.</li><li><b>Work on your goal for four days</b> and you get a free fertilizer bag.</li><li><b>On day 30</b> the harvest pays up to 500 points, depending on the crop and your goal.</li></ul>
      <h3>Keys</h3><dl className="keylist">{[['N', 'New task'], ['1 to 9', 'Tick a task or habit'], ['F', 'Focus'], ['W', 'Walk around'], ['P', 'Photo'], ['H', 'Hide or show the planner'], ['Esc', 'Go back, or skip a scene']].map(([k, t]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{t}</dd></div>)}</dl>
    </Dialog>
  );
}

function SettingsBox({ g, close }: { g: GameState; close: () => void }) {
  const s = useStore(), x = s.settings, set = s.setSettings; const [sure, setSure] = useState(false); const paused = !!g.season.pausedUntil && g.season.pausedUntil > today(x.endsAt); const [days, setDays] = useState(3);
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'growlist', game: g }, null, 1)], { type: 'application/json' })); a.download = `growlist-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  return (
    <Dialog title="Settings" onClose={close} className="wide">
      <h3>Sound</h3>
      <Switch on={x.sound} set={(v) => set({ sound: v })}>Sound</Switch>
      <label className="range">Volume<input type="range" min={0} max={1} step={0.05} value={x.volume} onChange={(e) => set({ volume: +e.target.value })} /></label>
      <label className="range">Veena music<input type="range" min={0} max={1} step={0.05} value={x.music} onChange={(e) => set({ music: +e.target.value })} /></label>
      <h3>Your day</h3>
      <Pick label="The day closes" value={x.auto ? 'auto' : 'button'} set={(v) => set({ auto: v === 'auto' })} options={[['button', 'When I press the button'], ['auto', 'By itself at midnight']]} />
      {x.auto && <><Pick label="My day really ends at" value={x.endsAt} set={(v) => set({ endsAt: v })} options={[[0, 'Midnight'], [1, '1 am'], [2, '2 am'], [3, '3 am']]} /><p className="hint">The list locks at noon. Tasks you add later are extras and never count against the day.</p>
        {paused ? <p className="hint">The season is paused until {longDate(g.season.pausedUntil!)}.</p> : g.season.pauseUsed ? <p className="hint">You’ve used this season’s pause.</p> : <div className="row"><label className="range">Pause the season for<select value={days} onChange={(e) => setDays(+e.target.value)}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{plural(n, 'day')}</option>)}</select></label><button className="btn small" onClick={() => s.pause(days)}>Pause</button><small>Once a season, for illness or travel.</small></div>}</>}
      <h3>The world</h3>
      <Pick label="The sky follows" value={x.sky} set={(v) => set({ sky: v })} options={[['tasks', 'My progress today'], ['clock', 'The real time']]} />
      <Pick label="Graphics" value={x.quality} set={(v) => set({ quality: v })} options={[['auto', 'Automatic'], ['full', 'Full'], ['balanced', 'Balanced'], ['light', 'Light']]} />
      <Pick label="Motion" value={x.motion} set={(v) => set({ motion: v })} options={[['system', 'Same as my device'], ['full', 'Full'], ['reduced', 'Reduced']]} />
      <Pick label="Planner colour" value={x.theme} set={(v) => set({ theme: v })} options={[['dark', 'Dark'], ['light', 'Light']]} />
      <div className="row"><button className="btn" onClick={() => { close(); s.set({ draftLook: { ...g.look }, view: 'home', preview: null }); }}>Change my farmer</button><button className="btn" onClick={() => s.set({ dialog: 'help' })}>How it works</button></div>
      <h3>Your data</h3><p className="hint">Everything is saved in this browser only. Download a backup to move it or keep it safe.</p>
      <div className="row"><button className="btn" onClick={save}>Download backup</button><Restore label="Open a backup" load={(n) => { s.load(n); s.toast('Backup opened.'); }} /></div>
      {sure ? <div className="trouble"><p><b>Delete {g.farmName} and start over?</b> This removes your farm, list, points and kolams from this browser. It can’t be undone.</p><div className="row"><button className="btn bad" onClick={s.reset}>Delete my farm</button><button className="btn" onClick={() => setSure(false)}>Keep it</button></div></div> : <button className="btn quiet" onClick={() => setSure(true)}>Start over</button>}
    </Dialog>
  );
}

const ATTACK = { pests: 'Pests got into the crop. Until you treat it, farm jobs count half. Pesticide costs 40 points in the Farm tab.', drought: 'The field dried out. Until it gets water, farm jobs count half. Emergency water costs 40 points in the Farm tab.', flood: 'That was the third missed day, and a flood took the crop.' };
export function verdict(rep: CloseReport) {
  const r = rep.result; return r.outcome === 'full' ? 'A full day' : r.outcome === 'half' ? 'Half a day’s work' : r.outcome === 'rest' ? 'A rest day' : 'This day was missed';
}
export function Result({ g, rep, next, photo }: { g: GameState; rep: CloseReport; next: () => void; photo: () => void }) {
  const r = rep.result; const own = rep.jobsDone.filter((j) => j.day === Math.min(r.day, SEASON_DAYS)); const late = rep.jobsDone.filter((j) => j.day !== Math.min(r.day, SEASON_DAYS)); const job = jobFor(r.day);
  useEffect(() => { document.getElementById('next-day')?.focus(); }, []);
  return (
    <section className="result" aria-label={`Day ${r.day} result`}>
      {r.outcome === 'full' && <div className="medal"><KolamArt seed={E.kolamSeed(g.season.n, r.day)} size={104} /></div>}
      <h1>{verdict(rep)}</h1>
      <p>{rep.harvested ? 'The crop is cut, threshed and stacked.' : own.length ? (own[0].credit === 1 ? job.result : rep.noBag ? `${job.short} went ahead without fertilizer, so it counts half.` : rep.attackHalved ? `${job.short} counts half, because the field is still in trouble.` : `“${job.short}” is half done. A full day tomorrow finishes it.`) : r.secondHalf ? 'Two half days in a row count as one missed day.' : `“${job.short}” didn’t get done.${r.day < E.RULES.livesFrom ? ' No life is lost before day 3.' : ''}`}</p>
      {rep.finished && <p>Yesterday’s job, “{jobFor(rep.finished).short}”, is finished too.</p>}{late.map((j) => <p key={j.day}>A late job got done: {jobFor(j.day).short.toLowerCase()}.</p>)}
      {rep.attack && <p className="bad">{ATTACK[rep.attack]}</p>}
      {(rep.bagEarned || rep.tokenEarned) && <p>{[rep.bagEarned && 'Four days of goal work earned a fertilizer bag', rep.tokenEarned && `${rep.bagEarned ? 'six' : 'Six'} full days in a row earned a rest day`].filter(Boolean).join(', and ')}.</p>}
      {rep.entries.length > 0 && <ul>{rep.entries.map((e, i) => <li key={i}><span>{e.reason}</span><b>+{e.amount}</b></li>)}</ul>}
      <div className="row"><button id="next-day" className="btn main big" onClick={next}>{rep.seasonOver ? 'See the season' : `Start day ${r.day + 1}`}</button><button className="round" onClick={photo} aria-label="Save photo"><Icon n="camera" /></button></div>
    </section>
  );
}

function Away({ g, close }: { g: GameState; close: () => void }) {
  const a = useStore((s) => s.away); const c = (o: string) => a.filter((r) => r.result.outcome === o).length; const pts = a.reduce((n, r) => n + r.result.points, 0); const at = a.find((r) => r.attack);
  return <Dialog title={a.length === 1 ? `Day ${a[0].result.day} closed at midnight` : `${a.length} days closed while you were away`} onClose={close}><p>{[c('full') && plural(c('full'), 'full day'), c('half') && plural(c('half'), 'half day'), c('rest') && plural(c('rest'), 'rest day'), c('missed') && plural(c('missed'), 'missed day')].filter(Boolean).join(', ')}. {pts > 0 && `You earned ${pts} points.`}</p>{at && <p>{ATTACK[a.filter((r) => r.attack).at(-1)!.attack!]}</p>}<footer className="row"><button className="btn main" onClick={close}>{g.season.status === 'growing' ? `Go to day ${g.season.day}` : 'See the season'}</button></footer></Dialog>;
}
