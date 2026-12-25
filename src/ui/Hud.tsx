import { SEASON_DAYS, jobFor } from '../engine/plan';
import { balance } from '../engine/engine';
import type { GameState } from '../engine/types';
import { useStore } from '../store';
import { sound } from '../audio/audio';

import { Icon, plural } from './bits';

export function Hud({ g, zoom }: { g: GameState; zoom: (d: number) => void }) {
  const s = useStore(); const se = g.season; const farm = () => s.set({ tab: 'farm', open: true });
  return (
    <>
      <div className="stats-bar">
        <button onClick={farm} aria-label={`${balance(g)} points. Open the farm tab.`} title="Points"><Icon n="coin" />{balance(g)}</button>
        <button onClick={farm} aria-label={`${se.lives} of 3 lives`} title="Lives" className="lives">{[1, 2, 3].map((i) => <span key={i} className={i <= se.lives ? 'live' : 'lost'}><Icon n="ear" s={20} /></span>)}</button>
        <button onClick={farm} aria-label={plural(g.bags, 'fertilizer bag')} title="Fertilizer bags"><Icon n="bag" />{g.bags}</button>
        <button onClick={farm} aria-label={plural(se.tokens, 'saved rest day')} title="Saved rest days"><Icon n="moon" />{se.tokens}</button>
        <i />
        <button onClick={() => { s.setSettings({ sound: !s.settings.sound }); if (!s.settings.sound) sound.enable(true); }} aria-label="Sound" aria-pressed={s.settings.sound}><Icon n={s.settings.sound ? 'on' : 'off'} /></button>
        <button onClick={() => s.set({ dialog: 'settings' })} aria-label="Settings"><Icon n="gear" /></button>
      </div>
      <div className="rail">
        <button onClick={() => s.set({ dialog: 'focus' })}><Icon n="focus" s={24} /><span>Focus</span></button>
        <button onClick={() => s.set({ view: 'walk', preview: null })}><Icon n="walk" s={24} /><span>Walk</span></button>
        <button onClick={() => s.set({ view: 'photo', preview: null })}><Icon n="camera" s={24} /><span>Photo</span></button>
        <button className="z" onClick={() => zoom(1)} aria-label="Zoom in"><Icon n="plus" /></button>
        <button className="z" onClick={() => zoom(-1)} aria-label="Zoom out"><Icon n="minus" /></button>
      </div>
      <Season g={g} />
    </>
  );
}

const WORDS = { full: 'full day', half: 'half day', rest: 'rest day', missed: 'missed' } as const;
/** The whole season as one row of rice, and a slider to look ahead or back. */
function Season({ g }: { g: GameState }) {
  const s = useStore(); const se = g.season; const closed = se.results.length; const at = s.preview ?? Math.min(closed, SEASON_DAYS); const r = se.results[at - 1];
  return (
    <div className={`season ${s.preview !== null ? 'looking' : ''}`}>
      <div className="stalks" aria-hidden="true">
        {Array.from({ length: SEASON_DAYS }, (_, i) => { const d = i + 1, x = se.results.find((y) => y.day === d); return <i key={d} className={`${x?.outcome ?? (d === se.day ? 'now' : 'todo')} ${d === s.preview ? 'at' : ''} ${jobFor(d).type}`}>{x?.outcome === 'missed' ? <Icon n="x" s={14} /> : x?.outcome === 'rest' ? <Icon n="moon" s={15} /> : x ? <Icon n="ear" s={x.outcome === 'full' ? 25 : 16} /> : <b />}</i>; })}
        <input type="range" min={0} max={SEASON_DAYS} value={at} aria-label="Look at another day of the season" aria-valuetext={at ? `Day ${at}, ${jobFor(at).job}` : 'Before day 1'} onChange={(e) => { const v = +e.target.value; s.set({ preview: v === closed ? null : v }); }} />
      </div>
      <p>{s.preview === null ? <>Day {Math.min(se.day, SEASON_DAYS)}. Drag along the season to look ahead.</> : <><span>{at === 0 ? 'Before day 1: dry ground.' : `Day ${at}: ${jobFor(at).job}.`} {r ? `It was a ${WORDS[r.outcome]}.`.replace('a missed', 'missed') : at > closed ? 'This is how it looks if every job gets done.' : ''}</span><button onClick={() => s.set({ preview: null })}>Back to today</button></>}</p>
    </div>
  );
}
