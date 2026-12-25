import { useEffect } from 'react';
import * as E from '../engine/engine';

import { jobFor, SEASON_DAYS } from '../engine/plan';
import type { CloseReport } from '../engine/engine';
import type { GameState } from '../engine/types';
import { useStore } from '../store';

import { Dialog, Icon, KolamArt } from './bits';

export function Dialogs({ g }: { g: GameState }) {
  const s = useStore(); const close = () => s.set({ dialog: null, focusPlace: null, focusTask: null }); const d = s.dialog;
  return (
    <>
      {d === 'goaldone' && <Dialog title="Goal done" onClose={close}><p>You finished every step of “{g.goal.title}”. That’s 150 points, and a finished goal doubles what the harvest pays.</p><p>There’s still time this season. You can add stretch steps in the Goals tab, and they’ll keep counting as goal work.</p><footer className="row"><button className="btn main" onClick={close}>Keep growing</button><button className="btn" onClick={() => { close(); s.set({ tab: 'goals', open: true, view: 'home' }); }}>Add a stretch step</button></footer></Dialog>}
    </>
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
