import { useEffect, useId, useRef, useState } from 'react';
import { sound } from '../audio/audio';
import type { ExtraId, GameState, Gender, GoalDraft, Look, ShopId } from '../engine/types';
import { farmerOf, goalsProgress, RULES } from '../engine/engine';
import { BEARDS, BOTTOMS, CLOTH, DEFAULT_LOOK, EXTRAS, GENDERS, HAIRS, HAIR_COLOURS, SKINS, TOPS, change, choices, migrateLook, startLook, takeOff, wear, type ExtraSlot } from '../engine/look';
import { useStore } from '../store';
import { Icon, plural } from './bits';
import { useJust } from './motion';
import { Strips } from './Strips';
import { blankGoal, GoalsForm, isBlank, readGoals, type Draft } from './Goals';
export { DEFAULT_LOOK };

export function Intro({ start, ready }: { start: (sound: boolean) => void; ready: boolean }) {
  const load = useStore((s) => s.load), broken = useStore((s) => s.brokenSave);
  return (
    <main className="intro">
      <h1>Growlist</h1>
      <p>Finish your list for the day and your farmer does one real job in the field. Keep it up for 30 days and you bring in a rice harvest.</p>
      <div className="row"><button className="btn main big" disabled={!ready} onClick={() => start(true)}>Start with sound</button><button className="btn big" disabled={!ready} onClick={() => start(false)}>Start quietly</button></div>
      {broken && <p role="alert" className="warn">The farm saved in this browser couldn’t be read. If you have a backup file, open it below.</p>}
      <Restore load={load} />
    </main>
  );
}
export function Restore({ load, label = 'Open a saved farm' }: { load: (file: string) => boolean; label?: string }) {
  const [bad, setBad] = useState(false);
  return <label className="file">{label}<input type="file" accept="application/json,.json" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setBad(!load(await f.text())); } catch { setBad(true); } e.target.value = ''; }} />{bad && <b role="alert">That file isn’t a Growlist backup. Choose the .json file you downloaded from Settings.</b>}</label>;
}

type Option<V extends string> = { v: V; name: string; hex?: string };
/** One choice from a list. Colours show a swatch next to their name. */
function Pick<V extends string>({ label, options, value, set }: { label: string; options: Option<V>[]; value: V; set: (v: V) => void }) {
  const n = useId();
  return <fieldset className="pick"><legend>{label}</legend><div>{options.map((o) => <label key={o.v} className={o.v === value ? 'on' : ''}><input type="radio" name={n} checked={o.v === value} onChange={() => set(o.v)} />{o.hex && <i className="dot" style={{ background: o.hex }} />}{o.name}</label>)}</div></fieldset>;
}
const named = <K extends string>(list: Record<K, { name: string; hex?: string }>, ids = Object.keys(list) as K[]): Option<K>[] => ids.map((v) => ({ v, name: list[v].name, hex: list[v].hex }));
/** Slots with two or more extras, where wearing one takes off the other. */
const SLOTS: [ExtraSlot, string][] = [['flower', 'Flowers'], ['ears', 'Earrings'], ['bindi', 'Bindi'], ['neck', 'Necklace']];

export function Looks({ look: given, set, owned = [] }: { look: Look; set: (l: Look) => void; /** What was bought in the shop, which is offered along with everything free. */ owned?: readonly ShopId[] }) {
  const look = migrateLook(given), g = look.gender, { top, bottom } = look.clothes, kept = useRef<Partial<Record<Gender, Look>>>({});
  const tops = choices(TOPS, g, owned), beards = choices(BEARDS, g), extras = choices(EXTRAS, g, owned), single = extras.filter((x) => !SLOTS.some(([s]) => s === EXTRAS[x].slot) && !EXTRAS[x].always?.includes(g));
  // Going back to an earlier choice brings its clothes back
  const setGender = (gender: Gender) => { kept.current[g] = look; set(change(kept.current[gender] ?? startLook(gender), { gender, skin: look.skin, hairColour: look.hairColour })); };
  const dress = (p: Partial<Look['clothes']>) => set(change(look, { clothes: { ...look.clothes, ...p } }));
  return <>
    <Pick label="Your farmer" options={named(GENDERS)} value={g} set={setGender} />
    <Pick label="Skin tone" options={named(SKINS)} value={look.skin} set={(skin) => set({ ...look, skin })} />
    <Pick label="Hair" options={named(HAIRS, choices(HAIRS, g))} value={look.hair} set={(hair) => set({ ...look, hair })} />
    <Pick label="Hair colour" options={named(HAIR_COLOURS)} value={look.hairColour} set={(hairColour) => set({ ...look, hairColour })} />
    {beards.length > 1 && <Pick label="Beard" options={named(BEARDS, beards)} value={look.beard} set={(beard) => set({ ...look, beard })} />}
    <Pick label="Clothes" options={named(BOTTOMS, choices(BOTTOMS, g, owned))} value={bottom.id} set={(id) => dress({ bottom: { ...bottom, id } })} />
    <Pick label={`${BOTTOMS[bottom.id].name} colour`} options={named(CLOTH, [...BOTTOMS[bottom.id].colours])} value={bottom.colour} set={(colour) => dress({ bottom: { ...bottom, colour } })} />
    {tops.length > 1 && <Pick label="Top" options={named(TOPS, tops)} value={top.id} set={(id) => dress({ top: { ...top, id } })} />}
    <Pick label={`${TOPS[top.id].name} colour`} options={named(CLOTH, [...TOPS[top.id].colours])} value={top.colour} set={(colour) => dress({ top: { ...top, colour } })} />
    {SLOTS.map(([slot, label]) => { const ids = extras.filter((x) => EXTRAS[x].slot === slot); return ids.length > 0 && <Pick<ExtraId | 'none'> key={slot} label={label} options={[{ v: 'none', name: 'None' }, ...named(EXTRAS, ids)]} value={ids.find((x) => look.extras.includes(x)) ?? 'none'} set={(v) => set(v === 'none' ? takeOff(look, slot) : wear(look, v))} />; })}
    <fieldset className="pick"><legend>Also wear</legend><div>{single.map((x) => { const on = look.extras.includes(x); return <label key={x} className={on ? 'on' : ''}><input type="checkbox" checked={on} onChange={() => set(on ? takeOff(look, EXTRAS[x].slot) : wear(look, x))} />{EXTRAS[x].name}</label>; })}</div></fieldset>
  </>;
}

const IDEAS = ['Read for 20 minutes', 'Walk or stretch', 'Drink enough water', 'Sleep by 11', 'Practise a skill', 'Tidy one thing'];
const DEMO_TASK = 'Drink a glass of water';
/** The first screen: one sample task that does part of day 1. Nothing here is saved. */
function Demo({ share, onShare }: { share: number; onShare: (share: number) => void }) {
  const done = share > 0, pct = Math.round(share * 100), just = useJust(done);
  return (
    <>
      <h1>Try one task</h1>
      <p>Tick this sample task to plough part of the field. Nothing is saved yet.</p>
      <ul className="strips demo"><li className={`strip ${done ? 'done' : ''} ${just ? 'just' : ''}`}><button type="button" className="hole" role="checkbox" aria-checked={done} aria-label={DEMO_TASK} onClick={() => onShare(done ? 0 : DEMO_SHARE)}>{done && <Icon n="tick" s={18} />}</button><button type="button" className="title" tabIndex={-1} onClick={() => onShare(done ? 0 : DEMO_SHARE)}><span><span className="line">{DEMO_TASK}</span></span><small>Sample task</small></button></li></ul>
      <div className="land"><span id="land">Day 1: plough the field</span><div role="progressbar" aria-labelledby="land" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>{[1, 2, 3].map((i) => <i key={i} className={done && i === 1 ? 'on' : ''} />)}</div></div>
      <p aria-live="polite">{done ? 'A third of the land is ploughed. On a day with three tasks, each one does a third of the farm job.' : 'The land is still dry. Every task you finish does part of the day’s farm job.'}</p>
    </>
  );
}
const DEMO_SHARE = 1 / 3;

const LAST = 3;
/** `onDemo` gets the share of the land ploughed while the demo is on screen, and null after it. */
export function Setup({ onLook, onPose, onDemo }: { onLook: (on: boolean) => void; onPose: (p: 'wave' | 'cheer' | 'idle') => void; onDemo: (share: number | null) => void }) {
  const s = useStore(); const [step, setStep] = useState(-1); const [share, setShare] = useState(0); const [name, setName] = useState(''); const [goals, setGoals] = useState<Draft[]>(() => [blankGoal()]); const [habits, setHabits] = useState<string[]>([]); const [h, setH] = useState(''); const look = s.draftLook ?? DEFAULT_LOOK, demo = step < 0;
  useEffect(() => { onLook(step === 1); if (step === 1) { const a = setTimeout(() => onPose('wave'), 900), b = setTimeout(() => onPose('idle'), 3200); return () => { clearTimeout(a); clearTimeout(b); }; } }, [step]); useEffect(() => () => onLook(false), []);
  useEffect(() => { onDemo(demo ? share : null); }, [demo, share]); useEffect(() => () => onDemo(null), []);
  const addHabit = (t: string) => { t = t.trim(); if (t && !habits.includes(t)) setHabits([...habits, t]); setH(''); };
  const ready = readGoals(goals), ok = demo || [!!name.trim(), true, !!ready, true][step];
  const next = () => { if (!ok) return; if (step < LAST) return setStep(step + 1); const last = h.trim(); s.begin({ farmerName: name.trim(), look, goals: ready!, habits: (last && !habits.includes(last) ? [...habits, last] : habits).map((title) => ({ title, goal: false })) }); };
  return (
    <form className="sheet setup" onSubmit={(e) => { e.preventDefault(); next(); }}>
      {!demo && <p className="count">Step {step + 1} of {LAST + 1}</p>}
      <div className={`sheet-body ${demo ? 'demo-body' : ''}`} key={step}>
        {demo && <Demo share={share} onShare={(x) => { if (x) sound.task(0, false); else sound.play('undo'); setShare(x); }} />}
        {step === 0 && <><h1>What’s your farmer’s name?</h1><label className="field">Farmer’s name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} autoComplete="off" autoFocus /></label><p>It can be your own. Your farmer lives on one island with a house, a pond and a dry field, and does a real job there each time you finish a task.</p></>}
        {step === 1 && <><h1>Meet {name.trim()}</h1><Looks look={look} set={(l) => s.set({ draftLook: l })} /></>}
        {step === 2 && <><h1>What’s your goal this month?</h1><p>One is enough. The harvest pays more for every goal you finish.</p><GoalsForm drafts={goals} set={setGoals} />{!ready && goals.some((d) => !isBlank(d)) && <p className="hint">Each goal needs a name and at least {RULES.minSteps} steps.</p>}</>}
        {step === 3 && <><h1>Enter the habits you want to develop this month</h1><p>These show up on every day’s list. Start with one or two, or leave this empty for now.</p>
          <Strips>{habits.map((x) => <li className="strip" key={x} data-id={x}><span className="hole" /><span className="title"><span>{x}</span></span><span className="tools"><button type="button" aria-label={`Remove ${x}`} onClick={() => setHabits(habits.filter((y) => y !== x))}><Icon n="x" s={18} /></button></span></li>)}
            <li className="strip add first" data-id="add"><div className="form"><span className="hole"><Icon n="plus" s={16} /></span><input value={h} onChange={(e) => setH(e.target.value)} placeholder="Type a habit" aria-label="Type a habit" maxLength={100} onKeyDown={(e) => { if (e.key === 'Enter' && h.trim()) { e.preventDefault(); addHabit(h); } }} />{h.trim() && <button type="button" className="tag go" onClick={() => addHabit(h)}>Add</button>}</div></li></Strips>
          <div className="chips"><div>{IDEAS.filter((x) => !habits.includes(x)).map((x) => <button type="button" key={x} onClick={() => addHabit(x)}>{x}</button>)}</div></div></>}
      </div>
      <footer className="row"><button className={`btn big ${demo && !share ? '' : 'main'}`} disabled={!ok}>{demo ? (share ? 'Set up my farm' : 'Skip the demo') : step === LAST ? 'Finish' : 'Next'}</button>{step >= 0 && <button type="button" className="btn big" onClick={() => setStep(step - 1)}>Back</button>}</footer>
    </form>
  );
}

/** Harvest report or flood report, then the next season's goal. */
export function Over({ g, next, photo }: { g: GameState; next: (goals: GoalDraft[]) => void; photo: () => void }) {
  const se = g.season, hv = se.harvest, left = g.goals.flatMap((x) => x.steps.filter((y) => !y.done)); const [plan, setPlan] = useState(false); const open = g.goals.filter((x) => !x.completedDay);
  const [goals, setGoals] = useState<Draft[]>(() => [blankGoal()]), ready = readGoals(goals); const full = se.results.filter((r) => r.outcome === 'full').length;
  if (plan) return (
    <form className="sheet" onSubmit={(e) => { e.preventDefault(); if (ready) next(ready); }}>
      <div className="sheet-body"><h1>Season {se.n + 1}</h1>{open.length > 0 && goals.every(isBlank) && <button type="button" className="btn" onClick={() => setGoals(open.map((x) => blankGoal(x.title, x.steps.filter((y) => !y.done).map((y) => y.title))))}>Carry on with {open.length === 1 ? `“${open[0].title}”` : `your ${open.length} open goals`}</button>}<GoalsForm drafts={goals} set={setGoals} />{!ready && goals.some((d) => !isBlank(d)) && <p className="hint">Each goal needs a name and at least {RULES.minSteps} steps.</p>}</div>
      <footer className="row"><button className="btn main big" disabled={!ready}>Start season {se.n + 1}</button><button type="button" className="btn big" onClick={() => setPlan(false)}>Back</button></footer>
    </form>);
  return (
    <section className="sheet over">
      <div className="sheet-body">
        {hv ? <><p className="tamil" lang="ta">பொங்கலோ பொங்கல்!</p><h1>{hv.yield >= 0.9 ? 'A golden harvest' : hv.yield >= 0.6 ? 'A good harvest' : 'The harvest is in'}</h1><p>{farmerOf(g)} brought in {plural(hv.sacks, 'sack')} of rice.</p>
          <dl className="sum"><div><dt>Crop yield</dt><dd>{Math.round(hv.yield * 100)}%</dd></div><div><dt>{g.goals.length > 1 ? 'Monthly goals' : 'Monthly goal'}</dt><dd>{Math.round(hv.goal * 100)}%</dd></div><div><dt>Days of work</dt><dd>{full} of 30</dd></div><div className="tot"><dt>Harvest points</dt><dd>+{hv.points}</dd></div></dl></>
          : <><h1>The flood took the crop</h1><p>It happened on day {se.day}, after the last of your {RULES.lives} lives was used. Your points, land, animals and kolams are all safe, and the soil is ready for a new season.</p><dl className="sum"><div><dt>Days of work</dt><dd>{full}</dd></div><div><dt>{g.goals.length > 1 ? 'Monthly goals' : 'Monthly goal'}</dt><dd>{Math.round(goalsProgress(g) * 100)}%</dd></div></dl></>}
        {left.length > 0 && <p>{plural(left.length, 'goal step is', 'goal steps are')} still open. You can carry them into the next season.</p>}
      </div>
      <footer className="row"><button className="btn main big" onClick={() => setPlan(true)}>Plan season {se.n + 1}</button><button className="btn big" onClick={photo}><Icon n="camera" />Save photo</button></footer>
    </section>
  );
}
