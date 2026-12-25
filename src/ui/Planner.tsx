import { useEffect, useRef, useState } from 'react';
import { longDate, shortDate } from '../engine/dates';
import * as E from '../engine/engine';
import { jobFor, RICE, SEASON_DAYS } from '../engine/plan';
import { SHOP } from '../engine/shop';
import type { GameState, ShopId } from '../engine/types';
import { field, lampsOf, locked, useStore, type Tab } from '../store';
import { fieldText } from '../engine/params';
import { Icon, KolamArt, plural } from './bits';

export interface Hands { toggle: (kind: 'task' | 'habit', id: string) => void; close: () => void; buy: (id: ShopId) => void; click: () => void }
const TABS: [Tab, string][] = [['today', 'Today'], ['habits', 'Habits'], ['goals', 'Goals'], ['farm', 'Farm'], ['kolams', 'Kolams']];

export function Planner({ g, hands }: { g: GameState; hands: Hands }) {
  const tab = useStore((s) => s.tab), set = useStore((s) => s.set), open = useStore((s) => s.open);
  return (
    <section className={`planner ${open ? '' : 'shut'}`} aria-label="Planner">
      <nav className="tabs" aria-label="Planner sections">
        {TABS.map(([id, name]) => <button key={id} aria-current={tab === id && open ? 'page' : undefined} onClick={() => { hands.click(); set({ tab: id, open: true }); }}>{name}</button>)}
        <button className="fold" aria-expanded={open} aria-label={open ? 'Hide planner' : 'Show planner'} onClick={() => set({ open: !open })}><Icon n={open ? 'down' : 'up'} /></button>
      </nav>
      {open && (tab === 'today' ? <Today g={g} hands={hands} /> : <div className="page" key={tab}>{tab === 'habits' ? <Habits g={g} hands={hands} /> : tab === 'goals' ? <Goals g={g} /> : tab === 'farm' ? <Farm g={g} hands={hands} /> : <Kolams g={g} />}</div>)}
    </section>
  );
}

/** What will happen if the day closes right now, in plain words. */
export function outcomeLine(g: GameState): string {
  const { total, done, frac } = E.dayTally(g), se = g.season, prevHalf = se.results.at(-1)?.outcome === 'half';
  if (total && done === total) return `Everything is done. Close the day to see it on the farm.`;
  if (se.restPlanned && se.tokens) return 'Today is a rest day. The farm job gets done for you.';
  if (frac >= 0.5 && !prevHalf) return `${done} of ${total} done. The farm job will be half done.`;
  const why = !total ? 'Nothing is planned yet, so this day would count as missed' : frac >= 0.5 ? 'A second half day in a row counts as missed' : `${done} of ${total} done, so this day would count as missed`;
  return se.tokens ? `${why}. A saved rest day would cover it.` : `${why}.`;
}

function Today({ g, hands }: { g: GameState; hands: Hands }) {
  const s = useStore(); const se = g.season; const { total, done, frac } = E.dayTally(g); const items = lampsOf(g); const job = jobFor(se.day); const all = total > 0 && done === total; const [sure, setSure] = useState(false);
  useEffect(() => setSure(false), [done, total, se.day]);
  const wait = E.waitingMilestones(se); const week = g.weekGoals.find((w) => w.week === E.weekOf(se.day));
  return (
    <>
      <header className="day">
        <div className={`day-kolam ${all ? 'full' : ''}`}><KolamArt seed={E.kolamSeed(se.n, se.day)} progress={frac} size={92} /></div>
        <div>
          <h1>{longDate(E.dateOfDay(se))}</h1>
          <p>Day {Math.min(se.day, SEASON_DAYS)} of {SEASON_DAYS}{se.day > SEASON_DAYS ? `, waiting ${plural(se.day - SEASON_DAYS, 'day')} to harvest` : ''}</p>
          <p className="job">{wait.length && wait[0] !== se.day ? `Finish today to ${lower(jobFor(wait[0]).short)}, then ${lower(job.short)}` : `Finish today to ${lower(job.short)}`}</p>
        </div>
      </header>
      <div className="page">
        <div className="bar" role="progressbar" aria-label="Today" aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={done}><i style={{ width: `${frac * 100}%` }} /><span>{total ? `${done} of ${total} done` : 'Nothing planned yet'}</span></div>
        {(se.attacks.pests || se.attacks.drought) && <Trouble g={g} buy={hands.buy} />}
        {job.type === 'fertilizer' && se.day <= SEASON_DAYS && g.bags === 0 && <div className="need"><p>Today’s job needs a fertilizer bag. Without one it counts half.</p><BuyButton g={g} id="fertilizer" buy={hands.buy} label="Buy a bag" /></div>}
        {[1, 8, 15, 22].includes(se.day) && !week && <button className="week" onClick={() => s.set({ dialog: 'checkin' })}><span className="hole" /><span><small>Paatti asks</small>What should be done this week?</span></button>}
        <ul className="strips">
          {items.map((t) => <Strip key={t.id} item={t} g={g} hands={hands} />)}
          <AddStrip placeholder={items.length ? 'Add a task' : 'What needs doing today?'} onAdd={(title, goal) => s.addTask(title, { goal })} goalToggle first={!items.length} id="add-task" />
        </ul>
        {week && <button className={`week ${week.done ? 'done' : ''}`} onClick={() => s.toggleWeekGoal(week.week)} aria-pressed={week.done}><span className="hole">{week.done && <Icon n="tick" s={16} />}</span><span><small>This week</small>{week.title}</span></button>}
      </div>
      <footer className="close">
        {sure ? <div className="row"><button className="btn main" onClick={hands.close}>Close it anyway</button><button className="btn" onClick={() => setSure(false)}>Keep going</button></div> : <button className={`btn wide ${all ? 'main' : ''}`} onClick={() => (all || (se.restPlanned && se.tokens) ? hands.close() : setSure(true))}>Close the day</button>}
        <p aria-live="polite">{outcomeLine(g)}</p>
      </footer>
    </>
  );
}
const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

function Strip({ item, g, hands }: { item: ReturnType<typeof lampsOf>[number]; g: GameState; hands: Hands }) {
  const s = useStore(); const [edit, setEdit] = useState(false); const t = item.kind === 'task' ? g.tasks.find((x) => x.id === item.id) : undefined; const h = item.kind === 'habit' ? g.habits.find((x) => x.id === item.id) : undefined; const goal = t ? t.goal || t.stepId : h?.goal; const run = h ? E.habitRun(h, g.season) : 0;
  const save = (v: string) => { setEdit(false); if (t) s.editTask(t.id, v); else if (h) s.editHabit(h.id, { title: v }); };
  return (
    <li className={`strip ${item.done ? 'done' : ''}`}>
      <button className="hole" role="checkbox" aria-checked={item.done} aria-label={item.title} onClick={() => hands.toggle(item.kind, item.id)}>{item.done && <Icon n="tick" s={18} />}</button>
      {edit ? <input className="edit" autoFocus defaultValue={item.title} maxLength={140} aria-label="Edit title" onBlur={(e) => save(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEdit(false); }} />
        : <button className="title" tabIndex={-1} onClick={() => hands.toggle(item.kind, item.id)}><span>{item.title}</span>{(goal || h || t?.carried || t?.extra) && <small>{[h && (run > 1 ? `habit, ${run} days running` : 'habit'), goal && 'for my goal', t?.carried && 'from yesterday', t?.extra && 'extra'].filter(Boolean).join(', ')}</small>}</button>}
      {!edit && <span className="tools"><button onClick={() => setEdit(true)} aria-label={`Edit ${item.title}`}><Icon n="pen" s={18} /></button>{t && <button onClick={() => s.removeTask(t.id)} aria-label={`Delete ${item.title}`}><Icon n="trash" s={18} /></button>}{!item.done && <button onClick={() => s.set({ dialog: 'focus', focusTask: item.id })} aria-label={`Focus on ${item.title}`}><Icon n="focus" s={18} /></button>}</span>}
    </li>
  );
}

function AddStrip({ placeholder, onAdd, goalToggle, first, id }: { placeholder: string; onAdd: (t: string, goal: boolean) => void; goalToggle?: boolean; first?: boolean; id?: string }) {
  const [v, setV] = useState(''); const [goal, setGoal] = useState(false); const ref = useRef<HTMLInputElement>(null);
  return (
    <li className={`strip add ${first ? 'first' : ''}`}>
      <form onSubmit={(e) => { e.preventDefault(); if (!v.trim()) return; onAdd(v, goal); setV(''); ref.current?.focus(); }}>
        <span className="hole"><Icon n="plus" s={16} /></span>
        <input ref={ref} id={id} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label={placeholder} maxLength={140} autoComplete="off" enterKeyHint="done" />
        {goalToggle && v && <button type="button" className={`tag ${goal ? 'on' : ''}`} aria-pressed={goal} onClick={() => setGoal(!goal)}>For my goal</button>}
        {v && <button className="tag go">Add</button>}
      </form>
    </li>
  );
}

function Trouble({ g, buy }: { g: GameState; buy: (id: ShopId) => void }) {
  return <>{([['pests', 'pesticide', 'Pests are on the crop.'], ['drought', 'water', 'The field has dried out.']] as const).map(([k, id, text]) => g.season.attacks[k] && <div className="trouble" key={k} role="status"><p><b>{text}</b> Farm jobs count half until it’s fixed.</p><BuyButton g={g} id={id} buy={buy} label={id === 'water' ? 'Bring water' : 'Buy pesticide'} /></div>)}</>;
}
function BuyButton({ g, id, buy, label = 'Buy' }: { g: GameState; id: ShopId; buy: (id: ShopId) => void; label?: string }) {
  const c = E.canBuy(g, id), it = SHOP.find((x) => x.id === id)!; return <button className="btn small" disabled={!c.ok} onClick={() => buy(id)} aria-label={`${label === 'Buy' ? `Buy ${it.name}` : label}, ${it.price} points`}>{c.ok ? <>{label === 'Buy' ? '' : `${label} `}<Icon n="coin" s={17} />{it.price}</> : c.why}</button>;
}

function Habits({ g, hands }: { g: GameState; hands: Hands }) {
  const s = useStore(); const se = g.season; const [edit, setEdit] = useState<string | null>(null);
  return (
    <>
      <h1>Habits</h1><p className="lead">Habits load into every day by themselves.</p>
      {g.habits.map((h) => { const n = Object.keys(h.done).filter((k) => k.startsWith(`${se.n}:`)).length, run = E.habitRun(h, se), today = E.isHabitDone(h, se); return (
        <article className="habit" key={h.id}>
          <header>
            <button className="hole" role="checkbox" aria-checked={today} aria-label={`${h.title}, today`} onClick={() => hands.toggle('habit', h.id)}>{today && <Icon n="tick" s={18} />}</button>
            {edit === h.id ? <input className="edit" autoFocus defaultValue={h.title} aria-label="Edit habit" onBlur={(e) => { s.editHabit(h.id, { title: e.target.value }); setEdit(null); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /> : <h2>{h.title}</h2>}
            <span className="tools"><button onClick={() => s.editHabit(h.id, { goal: !h.goal })} aria-pressed={h.goal} className={h.goal ? 'on' : ''} aria-label="Counts towards my goal" title="Counts towards my goal"><Icon n="link" s={18} /></button><button onClick={() => setEdit(h.id)} aria-label={`Edit ${h.title}`}><Icon n="pen" s={18} /></button><button onClick={() => s.removeHabit(h.id)} aria-label={`Delete ${h.title}`}><Icon n="trash" s={18} /></button></span>
          </header>
          <div className="grid30" role="img" aria-label={`${h.title}: done on ${plural(n, 'day')} this season`}>{Array.from({ length: SEASON_DAYS }, (_, i) => { const d = i + 1, on = E.isHabitDone(h, se, d); return <i key={d} className={on ? 'on' : d < se.day ? 'miss' : d === se.day ? 'now' : ''} />; })}</div>
          <p>{n ? `Done on ${n} of ${plural(se.day, 'day')}${run > 1 ? `, ${run} running` : ''}.` : 'Not done yet this season.'}{h.goal ? ' Counts as goal work.' : ''}</p>
        </article>); })}
      <ul className="strips"><AddStrip placeholder="Add a daily habit" onAdd={(t) => s.addHabit(t, false)} first /></ul>
    </>
  );
}

function Goals({ g }: { g: GameState }) {
  const s = useStore(); const se = g.season, p = E.goalProgress(g.goal), w = E.weekOf(se.day), week = g.weekGoals.find((x) => x.week === w); const [edit, setEdit] = useState(false); const toBag = RULEBAG(se.goalDays);
  return (
    <>
      <p className="lead">This month</p>
      {edit ? <input className="edit big" autoFocus defaultValue={g.goal.title} aria-label="Edit monthly goal" onBlur={(e) => { s.editGoal(e.target.value); setEdit(false); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /> : <h1 className="goal-title">{g.goal.title}<button className="ghost" onClick={() => setEdit(true)} aria-label="Edit monthly goal"><Icon n="pen" s={18} /></button></h1>}
      <div className="bar" role="progressbar" aria-label="Monthly goal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}><i style={{ width: `${p * 100}%` }} /><span>{g.goal.completedDay ? `Done on day ${g.goal.completedDay}` : `${Math.round(p * 100)}% done`}</span></div>
      <ul className="strips">
        {g.goal.steps.map((x) => { const today = g.tasks.some((t) => t.stepId === x.id && t.day === se.day); return (
          <li key={x.id} className={`strip ${x.done ? 'done' : ''}`}>
            <button className="hole" role="checkbox" aria-checked={x.done} aria-label={x.title} onClick={() => s.toggleStep(x.id)}>{x.done && <Icon n="tick" s={18} />}</button>
            <button className="title" tabIndex={-1} onClick={() => s.toggleStep(x.id)}><span>{x.title}</span>{(x.stretch || x.done || today) && <small>{x.done && x.doneDay ? `done on day ${x.doneDay}` : today ? 'on today’s list' : 'stretch step'}</small>}</button>
            <span className="tools">{!x.done && !today && <button className="tag" onClick={() => s.stepToday(x.id)}>Do today</button>}<button onClick={() => s.removeStep(x.id)} aria-label={`Delete ${x.title}`}><Icon n="trash" s={18} /></button></span>
          </li>); })}
        <AddStrip placeholder={g.goal.completedDay ? 'Add a stretch step' : 'Add a step'} onAdd={(t) => s.addStep(t)} />
      </ul>
      <p className="note"><Icon n="bag" /> {toBag === 4 ? 'Work on your goal for 4 days and you get a free fertilizer bag.' : `${plural(toBag, 'more day')} of goal work until the next free fertilizer bag.`}</p>
      <h2>This week</h2>
      {week ? <button className={`week ${week.done ? 'done' : ''}`} onClick={() => s.toggleWeekGoal(w)} aria-pressed={week.done}><span className="hole">{week.done && <Icon n="tick" s={16} />}</span><span>{week.title}</span></button> : <button className="btn" onClick={() => s.set({ dialog: 'checkin' })}>Set this week’s goal</button>}
    </>
  );
}
const RULEBAG = (d: number) => E.RULES.bagEvery - (d % E.RULES.bagEvery);

function Farm({ g, hands }: { g: GameState; hands: Hands }) {
  const s = useStore(); const se = g.season; const next = [6, 10, 13, 21].find((d) => d >= se.day); const pts = E.balance(g);
  return (
    <>
      <h1>{g.farmName}</h1><p className="lead">{fieldText(field(g), se.results.length)}</p>
      <dl className="stats">
        <div><dt>Points</dt><dd><Icon n="coin" />{pts}</dd></div>
        <div><dt>Lives</dt><dd aria-label={`${se.lives} of 3`}>{[1, 2, 3].map((i) => <span key={i} className={i <= se.lives ? 'live' : 'lost'}><Icon n="ear" s={26} /></span>)}</dd></div>
        <div><dt>Fertilizer</dt><dd><Icon n="bag" />{g.bags}</dd></div>
        <div><dt>Rest days</dt><dd><Icon n="moon" />{se.tokens}</dd></div>
      </dl>
      <div className="streak"><span>{[1, 2, 3, 4, 5, 6].map((i) => <i key={i} className={i <= se.streak ? 'on' : ''}><Icon n="lamp" s={24} /></i>)}</span><p>{plural(se.streak, 'full day')} in a row. Six in a row earns 30 points and a rest day.</p></div>
      {se.tokens > 0 && <label className="switch"><span>Rest today<small>Uses one rest day. The farm job still gets done.</small></span><input type="checkbox" role="switch" checked={!!se.restPlanned} onChange={(e) => s.planRest(e.target.checked)} /></label>}
      {next && <p className="note"><Icon n="bag" />{next === se.day ? (g.bags ? 'The crop needs fertilizer today, and you have a bag.' : 'The crop needs fertilizer today. Without a bag, the job counts half.') : `The crop next needs fertilizer on day ${next}.`}</p>}
      <Trouble g={g} buy={hands.buy} />
      {(['care', 'farm', 'joy'] as const).map((k) => <section key={k} className="shop"><h2>{{ care: 'Supplies', farm: 'Grow the farm', joy: 'Company and colour' }[k]}</h2>{SHOP.filter((x) => x.group === k).map((x) => <div key={x.id} className={`item ${E.owns(g, x.id) ? 'owned' : ''}`}><div><h3>{x.name}</h3><p>{x.text}</p></div><BuyButton g={g} id={x.id} buy={hands.buy} /></div>)}</section>)}
      <h2>The 30-day plan</h2>
      <ol className="plan">{RICE.map((r) => { const j = se.jobs[r.day], closed = r.day <= se.results.length; return <li key={r.day} className={closed ? (j?.credit === 1 ? 'full' : j?.credit ? 'half' : 'none') : r.day === se.day ? 'now' : ''}><b>{r.day}</b><span>{r.job}</span><small>{closed ? (j?.credit === 1 ? 'done' : j?.credit ? 'half done' : r.type === 'milestone' ? 'waiting' : 'missed') : r.day === se.day ? 'today' : ''}</small></li>; })}</ol>
      <details><summary>Where the points came from</summary><ul className="ledger">{[...g.ledger].reverse().slice(0, 60).map((e) => <li key={e.id}><span>{e.reason}<small>Season {e.season}, day {e.day}</small></span><b>{e.amount > 0 ? '+' : ''}{e.amount}</b></li>)}</ul></details>
    </>
  );
}

const BADGES: [string, string, string][] = [['first', 'First full day', 'Finish everything on one day'], ['streak', 'Six in a row', 'Six full days running'], ['halfway', 'Halfway', 'Reach day 15 with a job done'], ['goal', 'Goal done', 'Finish every step of a monthly goal'], ['harvest', 'First harvest', 'Bring in a crop'], ['golden', 'Golden field', 'Harvest with a yield of 90% or more']];
function Kolams({ g }: { g: GameState }) {
  const mins = g.focus.reduce((a, f) => a + f.minutes, 0);
  return (
    <>
      <h1>Kolam book</h1><p className="lead">{g.kolams.length ? `Every full day draws its own kolam. You have ${plural(g.kolams.length, 'kolam')}.` : 'Finish a whole day and its kolam is saved here. No two days draw the same one.'}</p>
      <div className="book">{[...g.kolams].reverse().map((k) => <figure key={`${k.season}-${k.day}`} className={k.coloured ? 'col' : ''}><KolamArt seed={k.seed} width={0.05} /><figcaption>{shortDate(k.date)}</figcaption></figure>)}{!g.kolams.length && [0, 1, 2].map((i) => <figure key={i} className="empty"><KolamArt seed={E.kolamSeed(g.season.n, g.season.day + i)} progress={0} width={0.05} /></figure>)}</div>
      <h2>Marks earned</h2>
      <ul className="badges">{BADGES.map(([id, n, t]) => <li key={id} className={g.badges.includes(id) ? 'on' : ''}><Icon n={{ first: 'lamp', streak: 'lamp', halfway: 'ear', goal: 'link', harvest: 'bag', golden: 'ear' }[id]!} s={26} /><div><h3>{n}</h3><p>{t}</p></div></li>)}</ul>
      {mins > 0 && <><h2>Focus</h2><p>{plural(mins, 'minute')} across {plural(g.focus.length, 'session')}. Each session plants marigolds by the path.</p></>}
      {g.past.length > 0 && <><h2>Past seasons</h2><ul className="ledger">{g.past.map((p) => <li key={p.n}><span>{p.goal}<small>Season {p.n}, {p.status === 'harvested' ? `${Math.round(p.yield * 100)}% yield` : 'lost to the flood'}</small></span><b>+{p.points}</b></li>)}</ul></>}
    </>
  );
}
export { locked };
