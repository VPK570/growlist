import { useEffect, useRef, useState } from 'react';
import * as E from '../engine/engine';
import { canWear, GENDERS, wornBy } from '../engine/look';
import { GROUPS, plantsOf, PLOTS, SHOP, shopItem, type ShopGroup, type ShopItem } from '../engine/shop';
import { fertilizerLine } from '../engine/reminders';
import type { GameState, PlotId, ShopId } from '../engine/types';
import { Count, Dialog, Icon } from './bits';
import type { Hands } from './Planner';
import { Picture } from './pictures';

type Buy = (id: ShopId, plot?: PlotId) => void;

/** `label` is only needed when the button stands on its own, away from the name of the thing. */
export function BuyButton({ g, id, buy, label, plot }: { g: GameState; id: ShopId; buy: Buy; label?: string; plot?: PlotId }) {
  const c = E.canBuy(g, id, plot), it = shopItem(id);
  return <button className="btn small" disabled={!c.ok} onClick={() => buy(id, plot)} aria-label={c.ok ? `${label ?? `Buy ${it.name}`}, ${it.price} points` : `${label ?? it.name}: ${c.why}`}>{c.ok ? <>{label && `${label} `}<Icon n="coin" s={17} />{it.price}</> : c.why}</button>;
}

/** Pests on the crop, and the way to clear them. */
export function Trouble({ g, buy }: { g: GameState; buy: Buy }) {
  if (!g.season.attacks.pests) return null;
  return <div className="trouble" role="status"><p><b>Pests are on the crop.</b> Pesticide from the shop clears them and saves some of the patches they got into.</p><BuyButton g={g} id="pesticide" buy={buy} label="Buy pesticide" /></div>;
}

const plots = Object.keys(PLOTS) as PlotId[];

/** A plant for the house or pond. The first empty place is chosen, and the player can pick another. */
function PlantBuy({ g, item, buy }: { g: GameState; item: ShopItem; buy: Buy }) {
  const [chosen, setChosen] = useState<PlotId | ''>('');
  const planted = plantsOf(g), at = (p: PlotId) => planted.find((x) => x.plot === p)?.id, mine = plots.filter((p) => PLOTS[p].by === item.plant);
  const plot = (chosen && at(chosen) !== item.id ? chosen : undefined) ?? mine.find((p) => !at(p)), here = mine.filter((p) => at(p) === item.id).length;
  return (
    <>
      {here > 0 && <p className="have">{here} planted</p>}
      <label className="where"><span>Where to plant it</span>
        <select value={plot ?? ''} onChange={(e) => setChosen(e.target.value as PlotId)}>
          {!plot && <option value="">Choose a place</option>}
          {mine.map((p) => { const now = at(p); return <option key={p} value={p} disabled={now === item.id}>{PLOTS[p].name}{now === item.id ? ' (already here)' : now ? ` (replaces ${shopItem(now).name.toLowerCase()})` : ''}</option>; })}
        </select>
      </label>
      {plot ? <BuyButton g={g} id={item.id} buy={(id, p) => { setChosen(''); buy(id, p); }} plot={plot} /> : <button className="btn small" disabled>Choose a place first</button>}
    </>
  );
}

function Card({ g, item, buy }: { g: GameState; item: ShopItem; buy: Buy }) {
  const have = item.once && E.owns(g, item.id), who = wornBy(item.id), fits = canWear(item.id, g.look.gender);
  return (
    <li className={`card ${have ? 'owned' : ''}`}>
      <Picture id={item.id} />
      <div>
        <h4>{item.name}</h4><p>{item.text}</p>
        {who && !fits && <p className="fine">Only for a {GENDERS[who[0]].name.toLowerCase()} farmer. Yours is {GENDERS[g.look.gender].name.toLowerCase()} now, which you can change in the character screen.</p>}
        <div className="pay">{item.plant ? <PlantBuy g={g} item={item} buy={buy} /> : have ? <p className="have"><Icon n="tick" s={18} />{who ? 'Yours' : 'On your farm'}</p> : <BuyButton g={g} id={item.id} buy={buy} />}</div>
      </div>
    </li>
  );
}
const Cards = ({ g, items, buy }: { g: GameState; items: ShopItem[]; buy: Buy }) => <ul className={`cards ${items.length < 5 ? 'few' : ''}`}>{items.map((x) => <Card key={x.id} g={g} item={x} buy={buy} />)}</ul>;

/** What to say after buying something, and what the button next to it does. */
function thanks(id: ShopId, plot?: PlotId): { text: string; look?: string } {
  const { name } = shopItem(id);
  if (plot) return { text: `${name} planted: ${PLOTS[plot].name.toLowerCase()}.`, look: 'See it on the farm' };
  if (wornBy(id)) return { text: `${name} is in the character screen now.`, look: 'Try it on' };
  if (id === 'fertilizer') return { text: 'One fertilizer bag added.' };
  if (id === 'pesticide') return { text: 'The pests are gone.' };
  if (id === 'farmhand') return { text: 'The farmhand finished yesterday’s job.' };
  if (id === 'colours') return { text: 'Your next finished kolam fills with colour.' };
  return { text: `${name}: now on your farm.`, look: 'See it on the farm' };
}

export function Shop({ g, hands, close }: { g: GameState; hands: Hands; close: () => void }) {
  const [group, setGroup] = useState<ShopGroup>('supplies'), [got, setGot] = useState<{ id: ShopId; plot?: PlotId; n: number } | null>(null), next = useRef<HTMLDivElement>(null);
  const items = SHOP.filter((x) => x.group === group), points = E.balance(g), said = got && thanks(got.id, got.plot);
  const buy: Buy = (id, plot) => { if (hands.buy(id, plot)) setGot((x) => ({ id, plot, n: (x?.n ?? 0) + 1 })); };
  // The button that was pressed is gone or switched off once something is owned, so the focus moves on to what comes next.
  useEffect(() => { const a = document.activeElement; if (got && (!a || a === document.body || a instanceof HTMLDialogElement || a.matches(':disabled'))) (next.current?.querySelector('button') ?? next.current)?.focus(); }, [got]);
  return (
    <Dialog title="Shop" onClose={close} className="large shop">
      <div className="shop-top">
        <p className="purse"><Icon n="coin" /><b><Count n={points} /></b> points to spend</p>
        <nav aria-label="Shop sections">{GROUPS.map((x) => <button key={x.id} aria-current={x.id === group ? 'true' : undefined} onClick={() => { hands.click(); setGroup(x.id); }}>{x.name}</button>)}</nav>
      </div>
      <section key={group} aria-label={GROUPS.find((x) => x.id === group)!.name}>
        {group === 'seeds' ? <>
          <h3>For the house and pond</h3><p className="hint">Plant these at any time. They don’t need care, and they stay when a season ends.</p><Cards g={g} items={items} buy={buy} />
          <h3>For the farm land</h3><p className="hint">Plantation seeds are coming here once the land can grow them. Until then the field grows rice.</p>
        </> : <>
          <h3>{GROUPS.find((x) => x.id === group)!.name}</h3>
          {(group === 'dresses' || group === 'ornaments') && <p className="hint">What you buy is added to the character screen. Everything already there stays free.</p>}
          {group === 'supplies' && <p className="hint">{fertilizerLine(g)}.</p>}
          <Cards g={g} items={items} buy={buy} />
        </>}
      </section>
      <div className={`bought ${said ? '' : 'none'}`} ref={next} tabIndex={-1}><p role="status">{said?.text}</p>{said?.look && <button className="btn main" onClick={() => { close(); hands.see(got!.id, got!.plot); }}>{said.look}</button>}</div>
    </Dialog>
  );
}
