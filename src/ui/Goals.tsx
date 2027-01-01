import { useRef, useState } from 'react';
import * as E from '../engine/engine';
import type { GameState, Goal, GoalDraft, GoalStep } from '../engine/types';
import { useStore } from '../store';
import { Icon, plural } from './bits';
import { useJust } from './motion';
import { AddStrip, Strips } from './Strips';

const { minSteps, maxSteps, maxGoals } = E.RULES;

/** A goal while it is being typed. The id only keeps its place in the form. */
export interface Draft extends GoalDraft { id: string }
export const blankGoal = (title = '', steps: string[] = []): Draft => ({ id: E.uid(), title, steps: [...steps, ...Array(Math.max(0, minSteps - steps.length)).fill('')] });
const filled = (a: string[]) => a.map((x) => x.trim()).filter(Boolean);
export const isBlank = (d: Draft) => !d.title.trim() && !filled(d.steps).length;
const isReady = (d: Draft) => !!d.title.trim() && filled(d.steps).length >= minSteps;
/** The goals someone has typed, or null while one is unfinished. Untouched extra forms are left out. */
export function readGoals(drafts: Draft[]): GoalDraft[] | null {
  const used = drafts.filter((d) => !isBlank(d));
  return used.length && used.every(isReady) ? used.map((d) => ({ title: d.title.trim(), steps: filled(d.steps) })) : null;
}

const STEPS = ['Notes for every chapter', 'Solve five past papers', 'Redo the ones I got wrong'];
function GoalForm({ draft: d, set, n, example }: { draft: Draft; set: (d: Draft) => void; n?: number; example?: boolean }) {
  const setSteps = (steps: string[]) => set({ ...d, steps }), of = n ? ` of goal ${n}` : '';
  return (
    <>
      <label className="field">What do you want done in 30 days?<input value={d.title} onChange={(e) => set({ ...d, title: e.target.value })} placeholder={example ? 'Finish my physics revision' : 'Another goal'} maxLength={120} autoFocus /></label>
      <fieldset className="steps"><legend>Break it into {minSteps} to {maxSteps} steps</legend>
        {d.steps.map((v, i) => <div key={i}><b>{i + 1}</b><input value={v} aria-label={`Step ${i + 1}${of}`} placeholder={(example && STEPS[i]) || (i < minSteps ? `Step ${i + 1}` : 'Another step')} maxLength={120} onChange={(e) => setSteps(d.steps.map((x, j) => (j === i ? e.target.value : x)))} onKeyDown={(e) => { if (e.key === 'Enter' && i === d.steps.length - 1 && v.trim() && d.steps.length < maxSteps) { e.preventDefault(); setSteps([...d.steps, '']); } }} />{d.steps.length > minSteps && <button type="button" aria-label={`Remove step ${i + 1}${of}`} onClick={() => setSteps(d.steps.filter((_, j) => j !== i))}><Icon n="x" s={18} /></button>}</div>)}
        {d.steps.length < maxSteps && <button type="button" className="btn small" onClick={() => setSteps([...d.steps, ''])}><Icon n="plus" s={18} />Add a step</button>}
      </fieldset>
    </>
  );
}

/** One goal at first, and a plus button for more. For the setup and the next season. */
export function GoalsForm({ drafts, set }: { drafts: Draft[]; set: (d: Draft[]) => void }) {
  const many = drafts.length > 1;
  return (
    <>
      {drafts.map((d, i) => <section className="goal-form" key={d.id} aria-label={many ? `Goal ${i + 1}` : 'Goal'}>
        {many && <header><h2>Goal {i + 1}</h2><button type="button" className="round" aria-label={`Remove goal ${i + 1}`} onClick={() => set(drafts.filter((x) => x.id !== d.id))}><Icon n="x" s={18} /></button></header>}
        <GoalForm draft={d} set={(n) => set(drafts.map((x) => (x.id === d.id ? n : x)))} n={many ? i + 1 : undefined} example={!i} />
      </section>)}
      {drafts.length < maxGoals && <button type="button" className="btn" onClick={() => set([...drafts, blankGoal()])}><Icon n="plus" s={20} />Add another goal</button>}
    </>
  );
}

function Step({ g, x }: { g: GameState; x: GoalStep }) {
  const s = useStore(), just = useJust(x.done), today = g.tasks.some((t) => t.stepId === x.id && t.day === E.listDay(g.season));
  return (
    <li data-id={x.id} className={`strip ${x.done ? 'done' : ''} ${just ? 'just' : ''}`}>
      <button className="hole" role="checkbox" aria-checked={x.done} aria-label={x.title} onClick={() => s.toggleStep(x.id)}>{x.done && <Icon n="tick" s={18} />}</button>
      <button className="title" tabIndex={-1} onClick={() => s.toggleStep(x.id)}><span><span className="line">{x.title}</span></span>{(x.stretch || x.done || today) && <small>{x.done && x.doneDay ? `done on day ${x.doneDay}` : today ? 'on today’s list' : 'stretch step'}</small>}</button>
      <span className="tools">{!x.done && !today && <button className="tag" onClick={() => s.stepToday(x.id)}>Do today</button>}<button onClick={() => s.removeStep(x.id)} aria-label={`Delete ${x.title}`}><Icon n="trash" s={18} /></button></span>
    </li>
  );
}
function GoalCard({ g, goal }: { g: GameState; goal: Goal }) {
  const s = useStore(); const p = E.goalProgress(goal), pct = Math.round(p * 100); const [edit, setEdit] = useState(false);
  return (
    <article className="goal-card" aria-label={goal.title}>
      {edit ? <input className="edit big" autoFocus defaultValue={goal.title} maxLength={120} aria-label="Edit goal" onBlur={(e) => { s.editGoal(goal.id, e.target.value); setEdit(false); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        : <header><h2>{goal.title}</h2><button className="ghost" onClick={() => setEdit(true)} aria-label={`Edit goal ${goal.title}`}><Icon n="pen" s={18} /></button>{g.goals.length > 1 && <button className="ghost" onClick={() => s.removeGoal(goal.id)} aria-label={`Delete goal ${goal.title}`}><Icon n="trash" s={18} /></button>}</header>}
      <div className="bar" role="progressbar" aria-label={goal.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${p * 100}%` }} /><span>{goal.completedDay ? `Done on day ${goal.completedDay}` : `${pct}% done`}</span></div>
      <Strips>
        {goal.steps.map((x) => <Step key={x.id} g={g} x={x} />)}
        <AddStrip placeholder={goal.completedDay ? 'Add a stretch step' : 'Add a step'} onAdd={(t) => s.addStep(goal.id, t)} />
      </Strips>
    </article>
  );
}

export function Goals({ g }: { g: GameState }) {
  const s = useStore(); const w = E.weekOf(g.season.day), week = g.weekGoals.find((x) => x.week === w), toBag = E.RULES.bagEvery - g.season.goalDays; const [draft, setDraft] = useState<Draft | null>(null); const plus = useRef<HTMLButtonElement>(null);
  const close = () => { setDraft(null); setTimeout(() => plus.current?.focus(), 0); }, ready = draft && readGoals([draft]), share = E.goalShare(g), many = g.goals.length > 1;
  return (
    <>
      <h1>{many ? 'Goals this month' : 'Goal this month'}</h1>
      {share > 0 && <p className="lead">{many ? `The next goal you finish earns ${share} points. This month’s goals share ${E.RULES.goalDone} between them.` : `Finishing it earns ${share} points.`}</p>}
      {g.goals.map((x) => <GoalCard key={x.id} g={g} goal={x} />)}
      {draft ? <form className="goal-new" onSubmit={(e) => { e.preventDefault(); if (ready) { s.addGoal(ready[0]); close(); } }}>
        <GoalForm draft={draft} set={setDraft} /><p className="hint">{E.goalPointsLeft(g) ? `Your goals share ${E.RULES.goalDone} points, and the harvest counts all of them.` : 'You have all of this month’s goal points already. The harvest still counts every goal.'}</p>
        <div className="row"><button className="btn main" disabled={!ready}>Add goal</button><button type="button" className="btn" onClick={close}>Cancel</button></div>
      </form> : g.goals.length < maxGoals && <button ref={plus} className="btn" onClick={() => setDraft(blankGoal())}><Icon n="plus" s={20} />Add a goal</button>}
      <p className="note"><Icon n="bag" /> {toBag === E.RULES.bagEvery ? `Work on ${many ? 'any goal' : 'your goal'} for ${E.RULES.bagEvery} days and you get a free fertilizer bag.` : `${plural(toBag, 'more day')} of goal work until the next free fertilizer bag.`}</p>
      <h2>This week</h2>
      {week ? <button className={`week ${week.done ? 'done' : ''}`} onClick={() => s.toggleWeekGoal(w)} aria-pressed={week.done}><span className="hole">{week.done && <Icon n="tick" s={16} />}</span><span>{week.title}</span></button> : <button className="btn" onClick={() => s.set({ dialog: 'checkin' })}>Set this week’s goal</button>}
    </>
  );
}
