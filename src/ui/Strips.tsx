import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import * as E from '../engine/engine';
import type { GameState, Goal } from '../engine/types';
import { lampsOf, useStore } from '../store';
import { Icon } from './bits';
import { useJust, useListMotion } from './motion';
import type { Hands } from './Planner';

/** A list of strips where new ones slide in and old ones slide out. */
export function Strips({ children }: { children: ReactNode }) { const ref = useRef<HTMLUListElement>(null); useListMotion(ref); return <ul className="strips" ref={ref}>{children}</ul>; }

/** Asks which goal a task is for. An empty id means it is not for a goal. */
function GoalChoice({ goals, value, set }: { goals: Goal[]; value: string; set: (id: string) => void }) {
  const n = useId(), ref = useRef<HTMLFieldSetElement>(null);
  // It opens under the text being typed, which can be the last line in view
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest' }); }, []);
  return <fieldset ref={ref} className="pick for-goal"><legend>Which goal is this for?</legend><div>{[{ id: '', title: 'No goal' }, ...goals].map((x) => <label key={x.id} className={x.id === value ? 'on' : ''}><input type="radio" name={n} checked={x.id === value} onChange={() => set(x.id)} /><span>{x.title}</span></label>)}</div></fieldset>;
}

export function Strip({ item, g, hands }: { item: ReturnType<typeof lampsOf>[number]; g: GameState; hands: Hands }) {
  const s = useStore(); const [edit, setEdit] = useState(false), just = useJust(item.done);
  const t = item.kind === 'task' ? g.tasks.find((x) => x.id === item.id) : undefined, h = item.kind === 'habit' ? g.habits.find((x) => x.id === item.id) : undefined;
  const goal = E.findGoal(g, t?.goalId), run = h ? E.habitRun(h, g.season) : 0;
  if (edit) return <EditStrip id={item.id} title={item.title} goals={t && !t.stepId ? g.goals : undefined} goalId={t?.goalId} close={() => setEdit(false)} save={(title, goalId) => { if (t) { s.editTask(t.id, title); if (!t.stepId) s.linkTask(t.id, goalId); } else if (h) s.editHabit(h.id, { title }); }} />;
  const notes = [h && run > 1 && `${run} days running`, t?.carried && 'From yesterday', t?.extra && 'Extra', goal && `Goal: ${goal.title}`].filter(Boolean);
  return (
    <li data-id={item.id} className={`strip ${goal ? 'goal' : ''} ${item.done ? 'done' : ''} ${just ? 'just' : ''}`}>
      <button className="hole" role="checkbox" aria-checked={item.done} aria-label={goal ? `${item.title}, for the goal ${goal.title}` : item.title} onClick={() => hands.toggle(item.kind, item.id)}>{item.done && <Icon n="tick" s={18} />}</button>
      <button className="title" tabIndex={-1} onClick={() => hands.toggle(item.kind, item.id)}><span><span className="line">{item.title}</span></span>{notes.map((x) => <small key={String(x)}>{x}</small>)}</button>
      <span className="tools"><button onClick={() => setEdit(true)} aria-label={`Edit ${item.title}`}><Icon n="pen" s={18} /></button>{t && <button onClick={() => s.removeTask(t.id)} aria-label={`Delete ${item.title}`}><Icon n="trash" s={18} /></button>}{!item.done && <button onClick={() => s.set({ dialog: 'focus', focusTask: item.id })} aria-label={`Focus on ${item.title}`}><Icon n="focus" s={18} /></button>}</span>
    </li>
  );
}

function EditStrip({ id, title, goals, goalId, save, close }: { id: string; title: string; goals?: Goal[]; goalId?: string; save: (title: string, goalId?: string) => void; close: () => void }) {
  const [v, setV] = useState(title), [goal, setGoal] = useState(goalId ?? '');
  return (
    <li data-id={id} className="strip add editing">
      <form onSubmit={(e) => { e.preventDefault(); save(v, goal || undefined); close(); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} maxLength={140} aria-label="Edit title" autoComplete="off" enterKeyHint="done" />
        <button className="tag go">Save</button><button type="button" className="tag" onClick={close}>Cancel</button>
        {goals && <GoalChoice goals={goals} value={goal} set={setGoal} />}
      </form>
    </li>
  );
}

/** A line to type a new task, habit or step into. With `goals`, it also asks which goal the task is for. */
export function AddStrip({ placeholder, onAdd, goals, first, id }: { placeholder: string; onAdd: (t: string, goalId?: string) => void; goals?: Goal[]; first?: boolean; id?: string }) {
  const [v, setV] = useState(''); const [goal, setGoal] = useState(''); const ref = useRef<HTMLInputElement>(null);
  const add = (e: FormEvent) => { e.preventDefault(); if (!v.trim()) return; onAdd(v, goal || undefined); setV(''); setGoal(''); ref.current?.focus(); };
  return (
    <li data-id="add" className={`strip add ${first ? 'first' : ''}`} data-tour={id === 'add-task' ? 'add' : undefined}>
      <form onSubmit={add}>
        <span className="hole"><Icon n="plus" s={16} /></span>
        <input ref={ref} id={id} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label={placeholder} maxLength={140} autoComplete="off" enterKeyHint="done" />
        {v && <button className="tag go">Add</button>}
        {v && goals && <GoalChoice goals={goals} value={goal} set={setGoal} />}
      </form>
    </li>
  );
}
