import { useState } from 'react';
import * as E from '../engine/engine';
import { dayRanges, lampRow, type LampState } from '../engine/lamps';
import { SEASON_DAYS } from '../engine/plan';
import type { GameState, Habit, Season } from '../engine/types';
import { useStore } from '../store';
import { Icon, plural } from './bits';
import type { Hands } from './Planner';
import { AddStrip } from './Strips';

/** One clay lamp, 12 wide and 32 high. The shape alone tells the days apart: a flame, an empty bowl or a dot. */
function Lamp({ state, x = 0 }: { state: LampState; x?: number }) {
  return (
    <g className={`lamp ${state}`} transform={`translate(${x})`}>
      {state === 'ahead' || state === 'before' ? <circle cx="6" cy="22.5" r="1.4" /> : <path className="bowl" d="M1.7 20h8.6c-.2 4-1.9 6-4.3 6s-4.1-2-4.3-6Z" />}
      {state === 'lit' && <path className="flame" d="M6 18.5C2.7 15.5 3 10.5 6 4c3 6.5 3.3 11.5 0 14.5Z" />}
    </g>
  );
}

function LampsOf({ h, season }: { h: Habit; season: Season }) {
  const { lamps, done, days, missed } = lampRow(h, season), run = E.habitRun(h, season), from = lamps[0].day;
  const text = done ? `Done on ${done} of ${plural(days, 'day')}${run > 1 ? `, ${run} running` : ''}.` : 'The first lamp is waiting to be lit.';
  return (
    <>
      <div className="lamps">
        <svg viewBox={`0 0 ${SEASON_DAYS * 12} 32`} role="img" aria-label={`${h.title}: ${text}${missed.length ? ` Not done on day ${dayRanges(missed)}.` : ''}`}>
          {lamps.map((l, i) => <g key={l.day}><Lamp state={l.state} x={i * 12} />{l.open && <rect className="now" x={i * 12 + 1} y="29" width="10" height="2.5" rx="1.2" />}</g>)}
        </svg>
        <div aria-hidden="true">{[0, 9, 19, 29].map((i) => <span key={i} style={{ left: `${((i + 0.5) / SEASON_DAYS) * 100}%` }}>{lamps[i].day}</span>)}</div>
      </div>
      <p>{text}{from > 1 && ` These are the latest ${SEASON_DAYS} days.`}</p>
    </>
  );
}

const KEY: [LampState, string][] = [['lit', 'done'], ['empty', 'not done'], ['ahead', 'no lamp yet']];

export function Habits({ g, hands }: { g: GameState; hands: Hands }) {
  const s = useStore(); const se = g.season; const [edit, setEdit] = useState<string | null>(null);
  return (
    <>
      <h1>Habits</h1><p className="lead">Each habit lights a lamp on the days you do it. Habits also draw the day’s kolam, and the farm doesn’t depend on them.</p>
      {g.habits.length > 0 && <ul className="lamp-key">{KEY.map(([k, name]) => <li key={k}><svg viewBox="0 3 12 24" width="13" height="26" aria-hidden="true"><Lamp state={k} /></svg>{name}</li>)}</ul>}
      {g.habits.map((h) => { const today = E.isHabitDone(h, se); return (
        <article className="habit" key={h.id}>
          <header>
            <button className="hole" role="checkbox" aria-checked={today} aria-label={`${h.title}, today`} onClick={() => hands.toggle('habit', h.id)}>{today && <Icon n="tick" s={18} />}</button>
            {edit === h.id ? <input className="edit" autoFocus defaultValue={h.title} aria-label="Edit habit" onBlur={(e) => { s.editHabit(h.id, { title: e.target.value }); setEdit(null); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /> : <h2>{h.title}</h2>}
            <span className="tools">{E.RULES.habitGoalWork && <button onClick={() => s.editHabit(h.id, { goal: !h.goal })} aria-pressed={h.goal} className={h.goal ? 'on' : ''} aria-label="Counts towards my goal" title="Counts towards my goal"><Icon n="link" s={18} /></button>}<button onClick={() => setEdit(h.id)} aria-label={`Edit ${h.title}`}><Icon n="pen" s={18} /></button><button onClick={() => s.removeHabit(h.id)} aria-label={`Delete ${h.title}`}><Icon n="trash" s={18} /></button></span>
          </header>
          <LampsOf h={h} season={se} />
        </article>); })}
      <ul className="strips"><AddStrip placeholder="Add a daily habit" onAdd={(t) => s.addHabit(t, false)} first /></ul>
    </>
  );
}
