import { describe, expect, it } from 'vitest';
import { balance, buy, canBuy, closeDay, newGame, nextSeason, owns, RULES } from './engine';
import v1 from './fixtures/v1.json';
import { BOTTOMS, canWear, CLOTH, choices, EXTRAS, migrateLook, putOn, startLook, TOPS, wornBy } from './look';
import { migrate, openBackup } from './save';
import { GROUPS, PLOTS, plantsOf, SHOP, shopItem } from './shop';
import type { GameState, PlotId, ShopId } from './types';

const NEW: ShopId[] = ['silkSaree', 'silkSkirt', 'silkVeshti', 'jubba', 'templeNecklace', 'nethiChutti', 'goldChain', 'kaappu'];
const wearables = SHOP.filter((x) => x.group === 'dresses' || x.group === 'ornaments').map((x) => x.id);
function farm(points = 5000, gender: 'woman' | 'man' | 'any' = 'woman'): GameState {
  const g = newGame({ farmerName: 'T', look: startLook(gender), goals: [{ title: 'G', steps: ['a', 'b', 'c'] }], habits: [], startDate: '2026-01-01' });
  g.ledger[0].amount = points; return g;
}
const everything = (g: GameState) => [...choices(TOPS, g.look.gender, g.owned), ...choices(BOTTOMS, g.look.gender, g.owned), ...choices(EXTRAS, g.look.gender, g.owned)];

describe('the price list', () => {
  it('has one row per id, every group in use and sensible prices', () => {
    expect(new Set(SHOP.map((x) => x.id)).size).toBe(SHOP.length);
    for (const { id } of GROUPS) expect(SHOP.some((x) => x.group === id)).toBe(true);
    for (const x of SHOP) { expect(x.name.trim()).toBeTruthy(); expect(Number.isInteger(x.price) && x.price > 0).toBe(true); }
  });
  it('keeps new clothes, ornaments and plants within one steady season', () => {
    const season = RULES.start + 30 * 4 * RULES.task;
    for (const x of SHOP) if (NEW.includes(x.id) || x.plant) expect(x.price).toBeLessThan(season / 3);
  });
  it('sells everything that has to be bought to be worn, under the same name', () => {
    const list = { ...TOPS, ...BOTTOMS, ...EXTRAS } as Record<string, { name: string; sold?: true }>;
    expect(Object.keys(list).filter((k) => list[k].sold).sort()).toEqual([...wearables].sort());
    for (const id of wearables) expect(list[id].name).toBe(shopItem(id).name);
  });
});

describe('dresses and ornaments', () => {
  it('are offered only once they are bought, and only for that person', () => {
    let g = farm(); const free = everything(g);
    for (const id of wearables) expect(free).not.toContain(id);
    g = buy(g, 'silkSaree');
    expect(owns(g, 'silkSaree')).toBe(true); expect(balance(g)).toBe(5000 - shopItem('silkSaree').price);
    expect(everything(g).filter((x) => !free.includes(x))).toEqual(['silkSaree']);
    expect(choices(BOTTOMS, 'man', g.owned)).not.toContain('silkSaree'); expect(choices(BOTTOMS, 'any', g.owned)).toContain('silkSaree');
  });
  it('cannot be bought twice or without the points', () => {
    const g = buy(farm(), 'goldChain'); expect(canBuy(g, 'goldChain')).toEqual({ ok: false, why: 'Yours' }); expect(buy(g, 'goldChain')).toBe(g);
    const poor = farm(shopItem('goldChain').price - 1); expect(canBuy(poor, 'goldChain').why).toBe('1 points short'); expect(buy(poor, 'goldChain')).toBe(poor);
  });
  it('can be put on, in a colour they come in, and stay on after saving', () => {
    for (const id of wearables) for (const gender of ['woman', 'man', 'any'] as const) for (const colour of Object.keys(CLOTH) as (keyof typeof CLOTH)[]) {
      const start = startLook(gender), l = migrateLook({ ...start, clothes: { top: { ...start.clothes.top, colour }, bottom: { ...start.clothes.bottom, colour } } }), on = putOn(l, id), worn = [on.clothes.top.id, on.clothes.bottom.id, ...on.extras] as string[];
      expect(worn.includes(id)).toBe(canWear(id, gender)); if (!canWear(id, gender)) expect(on).toBe(l);
      expect(TOPS[on.clothes.top.id].colours).toContain(on.clothes.top.colour); expect(BOTTOMS[on.clothes.bottom.id].colours).toContain(on.clothes.bottom.colour);
      expect(migrateLook(JSON.parse(JSON.stringify(on)))).toEqual(on);
    }
  });
  it('lets one necklace replace the other and leaves the rest on', () => {
    const l = putOn(putOn(putOn(startLook('woman'), 'nethiChutti'), 'goldChain'), 'templeNecklace');
    expect(l.extras).toEqual([...startLook('woman').extras, 'templeNecklace', 'nethiChutti']);
  });
  it('has something for everyone', () => { for (const g of ['woman', 'man'] as const) for (const group of ['dresses', 'ornaments']) expect(SHOP.filter((x) => x.group === group && canWear(x.id, g)).length).toBeGreaterThan(1); expect(wornBy('hens')).toBeUndefined(); });
});

describe('ornamental plants', () => {
  it('go where they are planted, as many as there are places', () => {
    let g = buy(farm(), 'hibiscus', 0, 'stepsLeft'); g = buy(g, 'hibiscus', 0, 'yardEdge'); g = buy(g, 'reeds', 0, 'pondFar');
    expect(plantsOf(g)).toEqual([{ id: 'hibiscus', plot: 'stepsLeft' }, { id: 'hibiscus', plot: 'yardEdge' }, { id: 'reeds', plot: 'pondFar' }]);
    expect(balance(g)).toBe(5000 - 2 * shopItem('hibiscus').price - shopItem('reeds').price); expect(g.owned).toEqual([]);
  });
  it('replace what grew there, and are not sold twice for one place', () => {
    const g = buy(farm(), 'hibiscus', 0, 'tulasi'); expect(buy(g, 'hibiscus', 0, 'tulasi')).toBe(g);
    expect(plantsOf(buy(g, 'croton', 0, 'tulasi'))).toEqual([{ id: 'croton', plot: 'tulasi' }]);
  });
  it('need a place of the right kind', () => {
    const g = farm(); expect(buy(g, 'hibiscus')).toBe(g); expect(buy(g, 'hibiscus', 0, 'pondFar')).toBe(g); expect(buy(g, 'waterLily', 0, 'tulasi')).toBe(g); expect(buy(g, 'hens', 0, 'tulasi')).toBe(g);
  });
  it('can be bought at any time and stay for the next season', () => {
    let g = farm(); g.season.status = 'harvested'; g = buy(g, 'waterLily', 0, 'pondLeft'); expect(plantsOf(nextSeason(g, [{ title: 'x', steps: ['a', 'b', 'c'] }], '2026-02-01'))).toHaveLength(1);
    const h = buy(farm(), 'waterLily', 0, 'pondLeft'); expect(plantsOf(closeDay(h, '2026-01-01').state)).toHaveLength(1);
  });
  it('have a place for every kind', () => { for (const x of SHOP) if (x.plant) expect((Object.keys(PLOTS) as PlotId[]).filter((p) => PLOTS[p].by === x.plant).length).toBeGreaterThan(2); });
});

describe('farms from before', () => {
  it('open without plants and can buy them', () => {
    const g = migrate((v1 as any).half.game, '2026-01-20')!; expect(g).not.toBeNull(); expect(plantsOf(g)).toEqual([]);
    g.ledger[0].amount += 1000; expect(plantsOf(buy(g, 'croton', 0, 'stepsRight'))).toHaveLength(1);
  });
  it('keep what they own, and cannot buy it again', () => {
    const g = farm(); g.owned = ['flowers', 'land', 'cattle', 'hens', 'colours', 'lanterns', 'dog', 'swing', 'peacock'];
    const back = openBackup(JSON.stringify({ game: g }), '2026-01-01')!; expect(back.owned).toEqual(g.owned); for (const id of g.owned) expect(canBuy(back, id)).toEqual({ ok: false, why: 'On your farm' });
  });
  it('ignore damaged plants', () => {
    for (const plants of [null, 'x', 3, {}, [null, 1, {}, { id: 'hibiscus' }, { id: 'hibiscus', plot: 'moon' }, { id: 'toString', plot: 'tulasi' }, { id: 'reeds', plot: 'tulasi' }, { id: 'hens', plot: 'tulasi' }]]) expect(plantsOf({ plants } as any)).toEqual([]);
  });
  it('save and reopen with clothes and plants', () => {
    let g = buy(buy(farm(), 'silkSkirt'), 'reeds', 0, 'pondRight'); g = { ...g, look: putOn(g.look, 'silkSkirt') };
    expect(openBackup(JSON.stringify({ game: g }), '2026-01-01')).toEqual(g);
  });
});
