import { useState } from 'react';
import { longDate, shortDate, today, addDays } from '../engine/dates';
import * as E from '../engine/engine';
import type { GameState } from '../engine/types';
import { useStore } from '../store';
import { Dialog, plural } from './bits';

const REASONS = ['I’m not well', 'Travelling', 'Family', 'Work or exams', 'I need a break', 'I’d rather not say'];
const OTHER = 'Something else';

export function PauseBox({ g, close }: { g: GameState; close: () => void }) {
  const s = useStore(), now = today(), [days, setDays] = useState(E.RULES.pauseFree), [reason, setReason] = useState(''), [own, setOwn] = useState(''), points = E.balance(g), day = g.season.day, next = E.nextPause(g);
  if (E.isPaused(g.season, now)) return (
    <Dialog title="The farm is paused" onClose={close}>
      <p>Everything stands still until {longDate(g.season.pausedUntil!)}, and then day {day} opens again.</p>
      {g.pause?.reason && <p className="hint">Your reason: {g.pause.reason}</p>}
      <p className="hint">You can come back sooner. Day {day} opens at once{g.pause?.cost ? `, and the ${g.pause.cost} points for the extra days stay spent` : ''}.</p>
      <footer className="row"><button className="btn main" onClick={close}>Stay paused</button><button className="btn" onClick={() => { s.endPause(); close(); s.toast(`Welcome back. It’s day ${day}.`); }}>Come back now</button></footer>
    </Dialog>
  );
  if (next && next > now) return (
    <Dialog title="Pause the farm" onClose={close}><p>The farm can be paused once a month. The next pause is ready from {longDate(next)}.</p><p className="hint">A saved rest day also keeps your lives safe if a day gets away from you.</p><footer className="row"><button className="btn main" onClick={close}>OK</button></footer></Dialog>
  );
  const why = reason === OTHER ? own.trim() : reason, cost = E.pauseCost(days);
  const go = () => { if (!s.pause(days, why)) return; const st = useStore.getState(); if (st.dialog === 'pause') close(); st.toast('The farm is paused. Take care of yourself.'); };
  return (
    <Dialog title="Pause the farm" onClose={close} className="wide">
      <p>The whole farm stops, and you come back to day {day}. No lives are lost. You can do this once a month.</p>
      <form onSubmit={(e) => { e.preventDefault(); if (why) go(); }}>
        <fieldset className="pick"><legend>What’s the reason?</legend><div>{[...REASONS, OTHER].map((r) => <label key={r} className={r === reason ? 'on' : ''}><input type="radio" name="pause-reason" checked={r === reason} onChange={() => setReason(r)} />{r}</label>)}</div></fieldset>
        {reason === OTHER && <label className="field">In your own words<input autoFocus value={own} maxLength={120} onChange={(e) => setOwn(e.target.value)} /></label>}
        <fieldset className="pick pause-days"><legend>For how long?</legend><div>{Array.from({ length: E.PAUSE_MAX }, (_, i) => i + 1).map((n) => { const c = E.pauseCost(n), short = c - points; return <label key={n} className={`${n === days ? 'on' : ''} ${short > 0 ? 'off' : ''}`}><input type="radio" name="pause-days" disabled={short > 0} checked={n === days} onChange={() => setDays(n)} />{plural(n, 'day')}<small>{!c ? 'Free' : short > 0 ? `${c} points, ${short} short` : `${c} points`}</small></label>; })}</div></fieldset>
        <p className="hint">Today counts as the first day. Day {day} opens again on {shortDate(addDays(now, days))}. Your reason is saved in this browser only.</p>
        <footer className="row"><button className="btn main" disabled={!why}>{why ? `Pause for ${plural(days, 'day')}${cost ? `, ${cost} points` : ''}` : 'Choose a reason first'}</button><button type="button" className="btn" onClick={close}>Not now</button></footer>
      </form>
    </Dialog>
  );
}
