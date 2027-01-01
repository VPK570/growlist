import { useRef, useState } from 'react';
import { longDate, shortDate, today } from '../engine/dates';
import * as E from '../engine/engine';
import { jobFor, SEASON_DAYS } from '../engine/plan';
import type { GameState, PlotId, ShopId } from '../engine/types';
import { lampsOf, useStore, type Tab } from '../store';
import { Icon, KolamArt, plural } from './bits';
import { Goals } from './Goals';
import { Habits } from './Lamps';
import { AddStrip, Strip, Strips } from './Strips';
import { useLeaving } from './motion';
import { BuyButton, Trouble } from './Shop';

export interface Hands { toggle: (kind: 'task' | 'habit', id: string) => void; /** False when it could not be bought. */ buy: (id: ShopId, plot?: PlotId) => boolean; /** Shows something from the shop: on the farmer or on the farm. */ see: (id: ShopId, plot?: PlotId) => void; click: () => void }
const TABS: [Tab, string][] = [['today', 'Today'], ['habits', 'Habits'], ['goals', 'Goals'], ['kolams', 'Kolams']];

export function Planner({ g, hands }: { g: GameState; hands: Hands }) {
  const tab = useStore((s) => s.tab), set = useStore((s) => s.set), open = useStore((s) => s.open), shown = useLeaving(open, 200), first = useRef(open), moved = useRef(false); if (first.current !== open) moved.current = true;
  return (
    <section className={`planner ${open ? (moved.current ? 'unfold' : '') : shown ? 'folding' : 'shut'}`} aria-label="Planner">
      <nav className="tabs" aria-label="Planner sections">
        {TABS.map(([id, name]) => <button key={id} data-tour={id} aria-current={tab === id && open ? 'page' : undefined} onClick={() => { hands.click(); set({ tab: id, open: true }); }}>{name}</button>)}
        <button data-tour="farm" aria-haspopup="dialog" onClick={() => { hands.click(); set({ dialog: 'farm' }); }}>Farm</button>
        <button className="fold" aria-expanded={open} aria-label={open ? 'Hide planner' : 'Show planner'} onClick={() => set({ open: !open })}><Icon n={open ? 'down' : 'up'} /></button>
      </nav>
      {shown && <div className="leaf" inert={!open} key={tab}>{tab === 'today' ? <Today g={g} hands={hands} /> : <div className="page">{tab === 'habits' ? <Habits g={g} hands={hands} /> : tab === 'goals' ? <Goals g={g} /> : <Kolams g={g} />}</div>}</div>}
    </section>
  );
}

/** What the day counts as so far, in plain words. The day closes by itself at midnight. */
export function outcomeLine(g: GameState): string {
  const { total, done } = E.dayTally(g), se = g.season, grade = E.gradeDay(done, total), so = `${done} of ${total} done`;
  if (E.isPaused(se, today())) return `The season is paused until ${longDate(se.pausedUntil!)}.`;
  if (se.restPlanned && se.tokens && grade !== 'full') return 'Today is a rest day. The farm stands still, and no life is lost.';
  if (grade === 'full') return total === done ? 'Everything is done. That’s a day of work.' : `${so}. That’s enough for a day of work.`;
  const need = (percent: number) => Math.ceil((total * percent) / 100) - done;
  if (grade === 'half') return `${so}. Your lives are safe, and ${plural(need(E.RULES.work), 'more task')} would make it a day of work.`;
  if (!total) return 'Add a task to start today’s farm job. The day closes at midnight.';
  return `${so}. ${plural(need(E.RULES.half), 'more task')} ${se.day > SEASON_DAYS ? 'to bring in the harvest' : se.tokens && E.RULES.autoRest ? 'to keep your saved rest day' : 'to keep all your lives'}. The day closes at midnight.`;
}

/** Yesterday's unfinished tasks, and the farmhand who can do the same job. */
function Leftover({ g, buy }: { g: GameState; buy: (id: ShopId) => void }) {
  const s = useStore(); const tasks = E.carryChoices(g), left = g.season.leftover; if (!left || !tasks.length) return null;
  return <div className="trouble calm" role="group" aria-label="Yesterday’s tasks"><p><b>{plural(tasks.length, 'task')} from yesterday</b> {left.held ? 'can move to today’s list.' : `can finish “${jobFor(left.day).short}”. Tasks from yesterday earn no points and don’t change today’s count.`}</p><ul>{tasks.map((t) => <li key={t.id}>{t.title}</li>)}</ul><div className="row"><button className="btn small" onClick={() => s.carry(true)}>Add to today</button><button className="btn small" onClick={() => s.carry(false)}>Leave them</button>{E.canBuy(g, 'farmhand').ok && <BuyButton g={g} id="farmhand" buy={buy} label="Send the farmhand" />}</div></div>;
}

function Today({ g, hands }: { g: GameState; hands: Hands }) {
  const s = useStore(); const se = g.season; const { total, done, frac, kolam } = E.dayTally(g); const items = lampsOf(g), tasks = items.filter((x) => x.kind === 'task'), habits = items.filter((x) => x.kind === 'habit'); const job = jobFor(se.day); const all = kolam.total > 0 && kolam.done === kolam.total;
  const wait = E.waitingMilestones(se); const week = g.weekGoals.find((w) => w.week === E.weekOf(se.day));
  return (
    <>
      <header className="day">
        <div className={`day-kolam ${all ? 'full' : ''}`}><KolamArt seed={E.kolamSeed(se.n, E.listDay(se))} progress={kolam.frac} size={92} /></div>
        <div>
          <h1>{longDate(se.date)}</h1>
          <p>Day {Math.min(se.day, SEASON_DAYS)} of {SEASON_DAYS}{se.day > SEASON_DAYS ? `, waiting ${plural(se.day - SEASON_DAYS, 'day')} to harvest` : ''}</p>
          <p className="job">{wait.length && wait[0] !== se.day ? `Finish today to ${lower(jobFor(wait[0]).short)}, then ${lower(job.short)}` : `Finish today to ${lower(job.short)}`}</p>
        </div>
      </header>
      <div className="page">
        <div className="bar" role="progressbar" aria-label="Today" aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={done}><i style={{ width: `${frac * 100}%` }} /><span>{total ? `${done} of ${total} done` : 'Nothing planned yet'}</span></div>
        <section className="list" aria-labelledby="tasks-h"><h2 id="tasks-h">Tasks</h2>
          <Strips>
            {tasks.map((t) => <Strip key={t.id} item={t} g={g} hands={hands} />)}
            <AddStrip placeholder={tasks.length ? 'Add a task' : 'What needs doing today?'} onAdd={(title, goalId) => s.addTask(title, { goalId })} goals={g.goals} first={!tasks.length} id="add-task" />
          </Strips>
        </section>
        <Leftover g={g} buy={hands.buy} />
        <Trouble g={g} buy={hands.buy} />
        {job.type === 'fertilizer' && se.day <= SEASON_DAYS && g.bags === 0 && <div className="need"><p>The crop needs fertilizer today. With no bag, pests get into a few patches.</p><BuyButton g={g} id="fertilizer" buy={hands.buy} label="Buy a bag" /></div>}
        {habits.length > 0 && <section className="list" aria-labelledby="habits-h"><h2 id="habits-h">Habits</h2><Strips>{habits.map((t) => <Strip key={t.id} item={t} g={g} hands={hands} />)}</Strips></section>}
        {[1, 8, 15, 22].includes(se.day) && !week && <button className="week" onClick={() => s.set({ dialog: 'checkin' })}><span className="hole" /><span><small>Paatti asks</small>What should be done this week?</span></button>}
        {week && <button className={`week ${week.done ? 'done' : ''}`} onClick={() => s.toggleWeekGoal(week.week)} aria-pressed={week.done}><span className="hole">{week.done && <Icon n="tick" s={16} />}</span><span><small>This week</small>{week.title}</span></button>}
        {g.farmerName === undefined && <AskName />}
      </div>
      <footer className="close">
        <p aria-live="polite">{outcomeLine(g)}</p>
      </footer>
    </>
  );
}
/** Once, for people whose farm had a name but whose farmer had none. */
function AskName() {
  const s = useStore(); const [v, setV] = useState('');
  return <form className="ask-name" onSubmit={(e) => { e.preventDefault(); if (v.trim()) s.nameFarmer(v); }}><label className="field">What’s your farmer’s name?<input value={v} onChange={(e) => setV(e.target.value)} maxLength={32} autoComplete="off" /></label><div className="row"><button className="btn small" disabled={!v.trim()}>Save</button><button type="button" className="btn small" onClick={() => s.nameFarmer('')}>Skip</button></div></form>;
}
const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

const BADGES: [string, string, string][] = [['first', 'First kolam', 'Finish everything on one day'], ['streak', 'Six in a row', 'Six days of work running'], ['halfway', 'Halfway', 'Reach day 15 with a job done'], ['goal', 'Goal done', 'Finish every step of a monthly goal'], ['harvest', 'First harvest', 'Bring in a crop'], ['golden', 'Golden field', 'Harvest with a yield of 90% or more']];
function Kolams({ g }: { g: GameState }) {
  const mins = g.focus.reduce((a, f) => a + f.minutes, 0);
  return (
    <>
      <h1>Kolam book</h1><p className="lead">{g.kolams.length ? `Every day has its own kolam, and finished ones are kept here. You have ${plural(g.kolams.length, 'kolam')}.` : 'Finish every task and habit on a day and its kolam is saved here. No two days draw the same one.'}</p>
      <div className="book">{[...g.kolams].reverse().map((k) => <figure key={`${k.season}-${k.day}`} className={k.coloured ? 'col' : ''}><KolamArt seed={k.seed} width={0.05} /><figcaption>{shortDate(k.date)}</figcaption></figure>)}{!g.kolams.length && [0, 1, 2].map((i) => <figure key={i} className="empty"><KolamArt seed={E.kolamSeed(g.season.n, E.listDay(g.season) + i)} progress={0} width={0.05} /></figure>)}</div>
      <h2>Marks earned</h2>
      <ul className="badges">{BADGES.map(([id, n, t]) => <li key={id} className={g.badges.includes(id) ? 'on' : ''}><Icon n={{ first: 'lamp', streak: 'lamp', halfway: 'ear', goal: 'link', harvest: 'bag', golden: 'ear' }[id]!} s={26} /><div><h3>{n}</h3><p>{t}</p></div></li>)}</ul>
      {mins > 0 && <><h2>Focus</h2><p>{plural(mins, 'minute')} across {plural(g.focus.length, 'session')}. Each session plants marigolds by the path.</p></>}
      {g.past.length > 0 && <><h2>Past seasons</h2><ul className="ledger">{g.past.map((p) => <li key={p.n}><span>{p.goal}<small>Season {p.n}, {p.status === 'harvested' ? `${Math.round(p.yield * 100)}% yield` : 'lost to the flood'}</small></span><b>+{p.points}</b></li>)}</ul></>}
    </>
  );
}
