import * as E from '../engine/engine';
import { fieldText } from '../engine/params';
import { FERTILIZER_DAYS, RICE } from '../engine/plan';
import type { GameState } from '../engine/types';
import { field, useStore } from '../store';
import { Dialog, Icon, plural, Switch } from './bits';
import type { Hands } from './Planner';
import { Trouble } from './Shop';

const LAMPS = Array.from({ length: E.RULES.streakDays }, (_, i) => i + 1);

/** Everything about the farm itself, in a large window of its own. */
export function FarmWindow({ g, hands, close }: { g: GameState; hands: Hands; close: () => void }) {
  const planRest = useStore((s) => s.planRest);
  const se = g.season, closed = E.closedDays(se), next = FERTILIZER_DAYS.find((d) => d >= se.day);
  return (
    <Dialog title={g.farmName} onClose={close} className="large">
      <p className="lead">{fieldText(field(g), closed)}</p>
      <dl className="stats">
        <div><dt>Points</dt><dd><Icon n="coin" />{E.balance(g)}</dd></div>
        <div><dt>Lives</dt><dd><span className="live"><Icon n="ear" s={26} /></span>{se.lives} of {E.RULES.lives}</dd></div>
        <div><dt>Fertilizer</dt><dd><Icon n="bag" />{g.bags}</dd></div>
        <div><dt>Rest days</dt><dd><Icon n="moon" />{se.tokens}</dd></div>
      </dl>
      <div className="farm-cols">
        <section className="farm-now" aria-labelledby="farm-now">
          <h3 id="farm-now">Right now</h3>
          <Trouble g={g} buy={hands.buy} />
          <div className="streak">
            <span aria-hidden="true">{LAMPS.map((i) => <i key={i} className={i <= se.streak ? 'on' : ''}><Icon n="lamp" s={24} /></i>)}</span>
            <p>{plural(se.streak, 'day')} of work in a row. Six in a row earns {E.RULES.streak} points and a rest day.</p>
          </div>
          {se.tokens > 0 && <Switch on={!!se.restPlanned} set={planRest} note="Uses one rest day, unless you finish a day of work anyway. The farm stands still and harvest comes one day later.">Rest today</Switch>}
          <button className="btn" onClick={() => useStore.getState().set({ dialog: 'shop' })}><Icon n="shop" />Open the shop</button>
          {next && <p className="note"><Icon n="bag" />{next !== se.day ? `The crop next needs fertilizer on day ${next}.` : g.bags ? 'The crop needs fertilizer today, and you have a bag. It gets used by itself.' : 'The crop needs fertilizer today. With no bag, pests get into a few patches.'}</p>}
        </section>
        <section aria-labelledby="farm-plan">
          <h3 id="farm-plan">The 30-day plan</h3>
          <ol className="plan">{RICE.map((r) => {
            const credit = se.jobs[r.day]?.credit ?? 0, over = r.day <= closed, today = r.day === se.day;
            const state = !over ? (today ? 'now' : '') : credit === 1 ? 'full' : credit ? 'half' : 'none';
            const word = !over ? (today ? 'today' : '') : credit === 1 ? 'done' : credit ? `${Math.round(credit * 100)}% done` : r.type === 'milestone' ? 'waiting' : 'missed';
            return <li key={r.day} className={state} aria-current={today && !over ? 'date' : undefined}><b>{r.day}</b><span>{r.job}</span><small>{word}</small></li>;
          })}</ol>
        </section>
      </div>
    </Dialog>
  );
}
