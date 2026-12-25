import { useEffect, useState } from 'react';
import type { GameState, Look } from '../engine/types';
import { RULES } from '../engine/engine';
import { DEFAULT_LOOK, EXTRAS, HAIRS, HAIR_COLOURS, CLOTH, OUTFITS, SKINS } from '../world/looks';
import { isGame, useStore } from '../store';
import { Icon, plural } from './bits';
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
export function Restore({ load, label = 'Open a saved farm' }: { load: (g: GameState) => void; label?: string }) {
  const [bad, setBad] = useState(false);
  return <label className="file">{label}<input type="file" accept="application/json,.json" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { const d = JSON.parse(await f.text()); const g = d?.game ?? d; if (!isGame(g)) throw 0; setBad(false); load(g); } catch { setBad(true); } e.target.value = ''; }} />{bad && <b role="alert">That file isn’t a Growlist backup. Choose the .json file you downloaded from Settings.</b>}</label>;
}

export function Looks({ look, set }: { look: Look; set: (l: Look) => void }) {
  const Sw = ({ k, label, cols }: { k: keyof Look; label: string; cols: string[] }) => <fieldset className="swatches"><legend>{label}</legend><div>{cols.map((c, i) => <button type="button" key={c} style={{ background: c }} aria-pressed={look[k] === i} aria-label={`${label} ${i + 1} of ${cols.length}`} onClick={() => set({ ...look, [k]: i })} />)}</div></fieldset>;
  const Op = ({ k, label, names }: { k: keyof Look; label: string; names: string[] }) => <fieldset className="chips"><legend>{label}</legend><div>{names.map((n, i) => <button type="button" key={n} aria-pressed={look[k] === i} onClick={() => set({ ...look, [k]: i })}>{n}</button>)}</div></fieldset>;
  return <><Sw k="skin" label="Skin" cols={SKINS} /><Op k="hair" label="Hair" names={HAIRS} /><Sw k="hairColour" label="Hair colour" cols={HAIR_COLOURS} /><Op k="outfit" label="Clothes" names={OUTFITS} /><Sw k="outfitColour" label="Clothes colour" cols={CLOTH} /><Op k="extra" label="Extra" names={EXTRAS} /></>;
}

export function GoalForm({ title, setTitle, steps, setSteps }: { title: string; setTitle: (s: string) => void; steps: string[]; setSteps: (s: string[]) => void }) {
  return (
    <>
      <label className="field">What do you want done in 30 days?<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Finish my physics revision" maxLength={120} autoFocus /></label>
      <fieldset className="steps"><legend>Break it into {RULES.minSteps} to {RULES.maxSteps} steps</legend>
        {steps.map((v, i) => <div key={i}><b>{i + 1}</b><input value={v} aria-label={`Step ${i + 1}`} placeholder={['Notes for every chapter', 'Solve five past papers', 'Redo the ones I got wrong'][i] ?? 'Another step'} maxLength={120} onChange={(e) => setSteps(steps.map((x, j) => (j === i ? e.target.value : x)))} onKeyDown={(e) => { if (e.key === 'Enter' && i === steps.length - 1 && v.trim() && steps.length < RULES.maxSteps) { e.preventDefault(); setSteps([...steps, '']); } }} />{steps.length > RULES.minSteps && <button type="button" aria-label={`Remove step ${i + 1}`} onClick={() => setSteps(steps.filter((_, j) => j !== i))}><Icon n="x" s={18} /></button>}</div>)}
        {steps.length < RULES.maxSteps && <button type="button" className="btn small" onClick={() => setSteps([...steps, ''])}><Icon n="plus" s={18} />Add a step</button>}
      </fieldset>
    </>
  );
}
const filled = (a: string[]) => a.map((x) => x.trim()).filter(Boolean);
export const goalReady = (t: string, steps: string[]) => !!t.trim() && filled(steps).length >= RULES.minSteps;

const IDEAS = ['Read for 20 minutes', 'Walk or stretch', 'Drink enough water', 'Sleep by 11', 'Practise a skill', 'Tidy one thing'];
export function Setup({ onLook, onPose }: { onLook: (on: boolean) => void; onPose: (p: 'wave' | 'cheer' | 'idle') => void }) {
  const s = useStore(); const [step, setStep] = useState(0); const [name, setName] = useState(''); const [title, setTitle] = useState(''); const [steps, setSteps] = useState(['', '', '']); const [habits, setHabits] = useState<{ title: string; goal: boolean }[]>([]); const [h, setH] = useState(''); const look = s.draftLook ?? DEFAULT_LOOK;
  useEffect(() => { onLook(step === 1); if (step === 1) { const a = setTimeout(() => onPose('wave'), 900), b = setTimeout(() => onPose('idle'), 3200); return () => { clearTimeout(a); clearTimeout(b); }; } }, [step]); useEffect(() => () => onLook(false), []);
  const addHabit = (t: string) => { t = t.trim(); if (t && !habits.some((x) => x.title === t)) setHabits([...habits, { title: t, goal: false }]); setH(''); };
  const ok = [!!name.trim(), true, goalReady(title, steps), true][step];
  const next = () => { if (!ok) return; if (step < 3) setStep(step + 1); else s.begin({ farmName: name.trim(), look, goalTitle: title.trim(), steps: filled(steps), habits: h.trim() ? [...habits, { title: h.trim(), goal: false }] : habits }); };
  return (
    <form className="sheet setup" onSubmit={(e) => { e.preventDefault(); next(); }}>
      <p className="count">Step {step + 1} of 4</p>
      <div className="sheet-body">
        {step === 0 && <><h1>Name your farm</h1><label className="field">Farm name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Neelam Farm" maxLength={32} autoFocus /></label><p>It’s one island with a house, a pond and a dry field. You’ll have it green in about ten days.</p></>}
        {step === 1 && <><h1>Meet your farmer</h1><Looks look={look} set={(l) => s.set({ draftLook: l })} /></>}
        {step === 2 && <><h1>Pick one goal for the month</h1><GoalForm {...{ title, setTitle, steps, setSteps }} /><p>The harvest pays the most when this goal is finished too.</p></>}
        {step === 3 && <><h1>Add your daily habits</h1><p>These show up on every day’s list. Start with one or two, or skip this for now.</p>
          <ul className="strips">{habits.map((x, i) => <li className="strip" key={x.title}><span className="hole" /><span className="title"><span>{x.title}</span></span><span className="tools"><button type="button" className={`tag ${x.goal ? 'on' : ''}`} aria-pressed={x.goal} onClick={() => setHabits(habits.map((y, j) => (j === i ? { ...y, goal: !y.goal } : y)))}>For my goal</button><button type="button" aria-label={`Remove ${x.title}`} onClick={() => setHabits(habits.filter((_, j) => j !== i))}><Icon n="x" s={18} /></button></span></li>)}
            <li className="strip add first"><div className="form"><span className="hole"><Icon n="plus" s={16} /></span><input value={h} onChange={(e) => setH(e.target.value)} placeholder="Type a habit" aria-label="Type a habit" maxLength={100} onKeyDown={(e) => { if (e.key === 'Enter' && h.trim()) { e.preventDefault(); addHabit(h); } }} />{h.trim() && <button type="button" className="tag go" onClick={() => addHabit(h)}>Add</button>}</div></li></ul>
          <div className="chips"><div>{IDEAS.filter((x) => !habits.some((y) => y.title === x)).map((x) => <button type="button" key={x} onClick={() => addHabit(x)}>{x}</button>)}</div></div></>}
      </div>
      <footer className="row"><button className="btn main big" disabled={!ok}>{step === 3 ? 'Start day 1' : 'Next'}</button>{step > 0 && <button type="button" className="btn big" onClick={() => setStep(step - 1)}>Back</button>}</footer>
    </form>
  );
}

/** Harvest report or flood report, then the next season's goal. */
export function Over({ g, next, photo }: { g: GameState; next: (goal: string, steps: string[]) => void; photo: () => void }) {
  const se = g.season, hv = se.harvest, left = g.goal.steps.filter((x) => !x.done).map((x) => x.title); const [plan, setPlan] = useState(false); const same = !g.goal.completedDay;
  const [title, setTitle] = useState(''); const [steps, setSteps] = useState(['', '', '']); const full = se.results.filter((r) => r.outcome === 'full').length;
  if (plan) return (
    <form className="sheet" onSubmit={(e) => { e.preventDefault(); if (goalReady(title, steps)) next(title.trim(), filled(steps)); }}>
      <div className="sheet-body"><h1>Season {se.n + 1}</h1>{same && !title && <button type="button" className="btn" onClick={() => { setTitle(g.goal.title); const a = [...left]; while (a.length < RULES.minSteps) a.push(''); setSteps(a); }}>Carry on with “{g.goal.title}”</button>}<GoalForm {...{ title, setTitle, steps, setSteps }} /></div>
      <footer className="row"><button className="btn main big" disabled={!goalReady(title, steps)}>Start day 1</button><button type="button" className="btn big" onClick={() => setPlan(false)}>Back</button></footer>
    </form>);
  return (
    <section className="sheet over">
      <div className="sheet-body">
        {hv ? <><p className="tamil" lang="ta">பொங்கலோ பொங்கல்!</p><h1>{hv.yield >= 0.9 ? 'A golden harvest' : hv.yield >= 0.6 ? 'A good harvest' : 'The harvest is in'}</h1><p>{g.farmName} brought in {plural(hv.sacks, 'sack')} of rice.</p>
          <dl className="sum"><div><dt>Crop yield</dt><dd>{Math.round(hv.yield * 100)}%</dd></div><div><dt>Monthly goal</dt><dd>{Math.round(hv.goal * 100)}%</dd></div><div><dt>Full days</dt><dd>{full} of 30</dd></div><div className="tot"><dt>Harvest points</dt><dd>+{hv.points}</dd></div></dl></>
          : <><h1>The flood took the crop</h1><p>It happened on day {se.results.length}, after three missed days. Your points, land, animals and kolams are all safe, and the soil is ready for a new season.</p><dl className="sum"><div><dt>Full days</dt><dd>{full}</dd></div><div><dt>Monthly goal</dt><dd>{Math.round((g.goal.steps.filter((x) => x.done).length / g.goal.steps.length) * 100)}%</dd></div></dl></>}
        {left.length > 0 && <p>{plural(left.length, 'goal step is', 'goal steps are')} still open. You can carry them into the next season.</p>}
      </div>
      <footer className="row"><button className="btn main big" onClick={() => setPlan(true)}>Plan season {se.n + 1}</button><button className="btn big" onClick={photo}><Icon n="camera" />Save photo</button></footer>
    </section>
  );
}
