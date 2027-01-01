import { useState } from 'react';
import { SEASON_DAYS, jobFor } from '../engine/plan';
import { photoCaption, photoPlace } from '../engine/caption';
import { today } from '../engine/dates';
import { balance, closedDays, isPaused, resultOf, RULES } from '../engine/engine';
import type { GameState } from '../engine/types';
import { useStore } from '../store';
import { sound } from '../audio/audio';
import { Count, Icon, plural } from './bits';

export function Hud({ g, zoom }: { g: GameState; zoom: (d: number) => void }) {
  const s = useStore(); const se = g.season; const farm = () => s.set({ dialog: 'farm' }), paused = isPaused(se, today());
  return (
    <>
      <div className="stats-bar">
        <button onClick={farm} aria-label={`${balance(g)} points. Open the farm window.`} title="Points"><Icon n="coin" /><Count n={balance(g)} /></button>
        <button data-tour="lives" onClick={farm} aria-label={`${se.lives} of ${RULES.lives} lives`} title="Lives"><span className="live"><Icon n="ear" s={20} /></span>{se.lives}</button>
        <button data-tour="pause" className={`pause-btn ${paused ? 'on' : ''}`} onClick={() => s.set({ dialog: 'pause' })} aria-label={paused ? 'The farm is paused. See more, or come back.' : 'Pause the farm'} title={paused ? 'Paused' : 'Pause the farm'}><Icon n={paused ? 'play' : 'pause'} s={20} />{paused && <span>Paused</span>}</button>
        <button onClick={farm} aria-label={plural(g.bags, 'fertilizer bag')} title="Fertilizer bags"><Icon n="bag" />{g.bags}</button>
        <button onClick={farm} aria-label={plural(se.tokens, 'saved rest day')} title="Saved rest days"><Icon n="moon" />{se.tokens}</button>
        <i />
        <button onClick={() => { s.setSettings({ sound: !s.settings.sound }); if (!s.settings.sound) sound.enable(true); }} aria-label="Sound" aria-pressed={s.settings.sound}><Icon n={s.settings.sound ? 'on' : 'off'} /></button>
        <button onClick={() => s.set({ dialog: 'settings' })} aria-label="Settings"><Icon n="gear" /></button>
      </div>
      <div className="rail">
        <button data-tour="focus" onClick={() => s.set({ dialog: 'focus' })} aria-label="Focus"><Icon n="focus" s={24} /><span>Focus</span></button>
        <button data-tour="shop" className="shop-open" onClick={() => s.set({ dialog: 'shop' })} aria-label="Shop"><Icon n="shop" s={24} /><span>Shop</span></button>
        <button className="needs-world" onClick={() => s.set({ view: 'photo', preview: null })} aria-label="Photo"><Icon n="camera" s={24} /><span>Photo</span></button>
        <button className="z needs-world" onClick={() => zoom(1)} aria-label="Zoom in"><Icon n="plus" /></button>
        <button className="z needs-world" onClick={() => zoom(-1)} aria-label="Zoom out"><Icon n="minus" /></button>
      </div>
      <Season g={g} />
    </>
  );
}

const WORDS = { full: 'day of work', half: 'half day', rest: 'rest day', missed: 'missed' } as const;
/** The whole season as one row of rice, and a slider to look ahead or back. */
function Season({ g }: { g: GameState }) {
  const s = useStore(); const se = g.season; const closed = closedDays(se); const at = s.preview ?? Math.min(closed, SEASON_DAYS); const r = resultOf(se, at);
  return (
    <div className={`season ${s.preview !== null ? 'looking' : ''}`}>
      <div className="stalks" aria-hidden="true">
        {Array.from({ length: SEASON_DAYS }, (_, i) => { const d = i + 1, x = resultOf(se, d); return <i key={d} className={`${x?.outcome ?? (d === se.day ? 'now' : 'todo')} ${d === s.preview ? 'at' : ''} ${jobFor(d).type}`}>{x?.outcome === 'missed' ? <Icon n="x" s={14} /> : x?.outcome === 'rest' ? <Icon n="moon" s={15} /> : x ? <Icon n="ear" s={x.outcome === 'full' ? 25 : 16} /> : <b />}</i>; })}
        <input type="range" min={0} max={SEASON_DAYS} value={at} aria-label="Look at another day of the season" aria-valuetext={at ? `Day ${at}, ${jobFor(at).job}` : 'Before day 1'} onChange={(e) => { const v = +e.target.value; s.set({ preview: v === closed ? null : v }); }} />
      </div>
      <p>{s.preview === null ? <>Day {Math.min(se.day, SEASON_DAYS)}. Drag along the season to look ahead.</> : <><span>{at === 0 ? 'Before day 1: dry ground.' : `Day ${at}: ${jobFor(at).job}.`} {r ? `It was a ${WORDS[r.outcome]}.`.replace('a missed', 'missed') : at > closed ? 'This is how it looks if every job gets done.' : ''}</span><button onClick={() => s.set({ preview: null })}>Back to today</button></>}</p>
    </div>
  );
}

export function PhotoHud({ g, take, zoom }: { g: GameState; take: () => void; zoom: (d: number) => void }) {
  const set = useStore((s) => s.set); const [flash, setFlash] = useState(0);
  return (
    <>
      {flash > 0 && <div className="flash" key={flash} />}
      <p className="photo-caption"><b>{photoCaption(g)}</b><span>{photoPlace(g)}</span></p>
      <div className="dock"><button className="round" onClick={() => zoom(-1)} aria-label="Zoom out"><Icon n="minus" /></button><button className="btn main" onClick={() => { setFlash(flash + 1); sound.play('click'); take(); }}><Icon n="camera" />Save photo</button><button className="round" onClick={() => zoom(1)} aria-label="Zoom in"><Icon n="plus" /></button><button className="btn" onClick={() => set({ view: 'home' })}>Done</button></div>
    </>
  );
}
