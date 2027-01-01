import { shopItem } from './shop';
import type { BeardId, BottomId, ClothColour, DressId, ExtraId, Garment, Gender, HairColourId, HairId, Look, OrnamentId, ShopId, SkinId, TopId } from './types';

/** `for` says which list an item is on. */
interface Item { name: string; for: readonly Gender[]; /** Only offered once it is bought. Everything else is free. */ sold?: true }
export interface GarmentItem extends Item { colours: readonly ClothColour[] }
/** Two extras in the same slot replace each other; different slots are worn together. */
export type ExtraSlot = 'flower' | 'ears' | 'bindi' | 'glasses' | 'shoulder' | 'wrist' | 'bangles' | 'neck' | 'forehead' | 'kaappu';
export interface ExtraItem extends Item { slot: ExtraSlot; /** These people always wear it. */ always?: readonly Gender[] }

const W = ['woman'] as const, M = ['man'] as const, BOTH = ['woman', 'man'] as const;
const SAREE = ['pink', 'white', 'green', 'blue'] as const, SHIRT = ['pink', 'white', 'green', 'blue', 'gold', 'red'] as const;
/** Something from the shop. Its name comes from the price list there. */
const sold = (id: DressId | OrnamentId) => ({ name: shopItem(id).name, sold: true as const });

export const GENDERS: Record<Gender, { name: string }> = { man: { name: 'Male' }, woman: { name: 'Female' } };
export const SKINS: Record<SkinId, { name: string; hex: string }> = {
  deep: { name: 'Deep brown', hex: '#8a5535' }, brown: { name: 'Brown', hex: '#a96c43' }, warm: { name: 'Warm brown', hex: '#c48655' }, light: { name: 'Light brown', hex: '#dba271' }, fair: { name: 'Fair', hex: '#f0c39c' },
};
export const HAIR_COLOURS: Record<HairColourId, { name: string; hex: string }> = {
  black: { name: 'Black', hex: '#1d1614' }, darkBrown: { name: 'Dark brown', hex: '#3b241a' }, brown: { name: 'Reddish brown', hex: '#7a3b22' }, grey: { name: 'Grey', hex: '#8d8a88' }, plum: { name: 'Plum', hex: '#5a3a6e' },
};
export const CLOTH: Record<ClothColour, { name: string; hex: string }> = {
  pink: { name: 'Pink', hex: '#e8699f' }, white: { name: 'White', hex: '#f8f3e6' }, green: { name: 'Green', hex: '#2f8f5a' }, blue: { name: 'Blue', hex: '#2c6fae' }, gold: { name: 'Gold', hex: '#e2a526' }, red: { name: 'Red', hex: '#cc2b40' }, violet: { name: 'Violet', hex: '#7a4aa8' },
};
export const HAIRS: Record<HairId, Item> = {
  bun: { name: 'Bun', for: W }, braid: { name: 'Single braid in front', for: W }, free: { name: 'Free hair', for: W }, doubleBraid: { name: 'Double braid', for: W },
  sidePart: { name: 'Side part', for: M }, slicked: { name: 'Slicked back', for: M }, curly: { name: 'Curly', for: M }, longTied: { name: 'Long and tied', for: M },
};
export const BEARDS: Record<BeardId, Item> = { none: { name: 'Clean-shaven', for: BOTH }, moustache: { name: 'Moustache', for: M }, stubble: { name: 'Stubble', for: M }, full: { name: 'Full beard', for: M } };
export const TOPS: Record<TopId, GarmentItem> = { blouse: { name: 'Blouse', for: W, colours: ['gold', 'white', 'red'] }, shirt: { name: 'Shirt', for: M, colours: SHIRT }, tshirt: { name: 'T-shirt', for: M, colours: SHIRT }, jubba: { ...sold('jubba'), for: M, colours: SHIRT } };
export const BOTTOMS: Record<BottomId, GarmentItem> = { saree: { name: 'Saree', for: W, colours: SAREE }, halfSaree: { name: 'Half saree', for: W, colours: SAREE }, veshti: { name: 'Veshti', for: M, colours: SHIRT }, lungi: { name: 'Lungi', for: M, colours: SHIRT },
  silkSaree: { ...sold('silkSaree'), for: W, colours: ['red', 'green', 'blue', 'gold'] }, silkSkirt: { ...sold('silkSkirt'), for: W, colours: ['pink', 'green', 'blue', 'red'] }, silkVeshti: { ...sold('silkVeshti'), for: M, colours: ['white', 'gold'] } };
export const EXTRAS: Record<ExtraId, ExtraItem> = {
  rose: { name: 'Rose', for: W, slot: 'flower' }, jasmine: { name: 'Jasmine', for: W, slot: 'flower' },
  smallEarrings: { name: 'Small earrings', for: W, slot: 'ears' }, jhumka: { name: 'Jhumka', for: W, slot: 'ears' },
  roundBindi: { name: 'Round bindi', for: W, slot: 'bindi' }, halfDiamondBindi: { name: 'Half-diamond bindi', for: W, slot: 'bindi' },
  glasses: { name: 'Glasses', for: BOTH, slot: 'glasses' }, towel: { name: 'Shoulder towel', for: M, slot: 'shoulder' }, watch: { name: 'Watch', for: M, slot: 'wrist' },
  bangles: { name: 'Bangles', for: W, slot: 'bangles', always: W },
  templeNecklace: { ...sold('templeNecklace'), for: W, slot: 'neck' }, goldChain: { ...sold('goldChain'), for: BOTH, slot: 'neck' }, nethiChutti: { ...sold('nethiChutti'), for: W, slot: 'forehead' }, kaappu: { ...sold('kaappu'), for: M, slot: 'kaappu' },
};

/** What each choice starts from, and what fills in for anything missing. */
const START: Record<Gender, Look> = {
  woman: { gender: 'woman', skin: 'brown', hair: 'braid', hairColour: 'black', beard: 'none', clothes: { top: { id: 'blouse', colour: 'gold' }, bottom: { id: 'saree', colour: 'pink' } }, extras: ['jasmine', 'smallEarrings', 'roundBindi', 'bangles'] },
  man: { gender: 'man', skin: 'brown', hair: 'sidePart', hairColour: 'black', beard: 'none', clothes: { top: { id: 'shirt', colour: 'green' }, bottom: { id: 'veshti', colour: 'white' } }, extras: ['towel'] },
};
export const startLook = (g: Gender): Look => structuredClone(START[g]);
export const DEFAULT_LOOK: Look = startLook('man');

const keys = <K extends string>(o: Record<K, unknown>) => Object.keys(o) as K[];
const has = <K extends string>(o: Record<K, unknown>, k: unknown): k is K => typeof k === 'string' && Object.hasOwn(o, k);
const allowed = (i: Item, g: Gender) => i.for.includes(g);
/** The ids a person of this gender can choose, in the order to show them: everything free, and what they own from the shop. */
export const choices = <K extends string>(list: Record<K, Item>, g: Gender, owned: readonly ShopId[] = []): K[] => keys(list).filter((k) => allowed(list[k], g) && (!list[k].sold || (owned as readonly string[]).includes(k)));

/** Keeps every extra that is allowed, one per slot (the last one wins), and adds those always worn. */
function dress(ids: readonly unknown[], g: Gender): ExtraId[] {
  const slots = new Map<ExtraSlot, ExtraId>();
  for (const id of ids) if (has(EXTRAS, id) && allowed(EXTRAS[id], g)) slots.set(EXTRAS[id].slot, id);
  for (const id of keys(EXTRAS)) if (EXTRAS[id].always?.includes(g)) slots.set(EXTRAS[id].slot, id);
  return keys(EXTRAS).filter((id) => slots.get(EXTRAS[id].slot) === id);
}
/** Puts an extra on, in place of whatever was in its slot. */
export const wear = (l: Look, id: ExtraId): Look => ({ ...l, extras: dress([...l.extras, id], l.gender) });
const isTop = (id: ShopId): id is 'jubba' => has(TOPS, id), isBottom = (id: ShopId): id is Exclude<DressId, 'jubba'> => has(BOTTOMS, id), isExtra = (id: ShopId): id is OrnamentId => has(EXTRAS, id);
/** Who can wear something from the shop, or undefined when it isn't worn. */
export const wornBy = (id: ShopId) => (isTop(id) ? TOPS[id] : isBottom(id) ? BOTTOMS[id] : isExtra(id) ? EXTRAS[id] : undefined)?.for;
export const canWear = (id: ShopId, g: Gender) => !!wornBy(id)?.includes(g);
/** Dresses someone in a thing from the shop, in the colour closest to what they had on. Changes nothing if it isn't on their list. */
export function putOn(l: Look, id: ShopId): Look {
  if (!canWear(id, l.gender)) return l;
  const { top, bottom } = l.clothes;
  return isTop(id) ? change(l, { clothes: { top: { ...top, id }, bottom } }) : isBottom(id) ? change(l, { clothes: { top, bottom: { ...bottom, id } } }) : isExtra(id) ? wear(l, id) : l;
}
/** Empties a slot. Extras that are always worn stay on. */
export const takeOff = (l: Look, slot: ExtraSlot): Look => ({ ...l, extras: dress(l.extras.filter((x) => EXTRAS[x].slot !== slot), l.gender) });

/** The closest colour this garment comes in. */
const NEAR: Record<ClothColour, ClothColour[]> = { pink: ['pink', 'red'], white: ['white'], green: ['green', 'gold'], blue: ['blue', 'white'], gold: ['gold', 'white'], red: ['red', 'pink'], violet: ['blue', 'red'] };
function garment<K extends string>(list: Record<K, GarmentItem>, v: unknown, start: Garment<K>, g: Gender): Garment<K> {
  const o = obj(v), id = has(list, o.id) && allowed(list[o.id], g) ? o.id : start.id, near = has(CLOTH, o.colour) ? [o.colour, ...NEAR[o.colour]] : [];
  return { id, colour: [...near, start.colour].find((c) => list[id].colours.includes(c)) ?? list[id].colours[0] };
}
const obj = (v: unknown) => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v : {}) as Record<string, unknown>;

/** Changes one or more parts and replaces anything that no longer fits, such as after a change of gender. */
export const change = (l: Look, p: Partial<Look>): Look => repair({ ...l, ...p });
/** Farmers saved as a mix of both lists, an option that is gone, go by their clothes: first the lower part, then the top, then the hair. */
function byClothes(o: Record<string, unknown>): Gender {
  const c = obj(o.clothes), bottom = obj(c.bottom).id, top = obj(c.top).id;
  return (has(BOTTOMS, bottom) ? BOTTOMS[bottom] : has(TOPS, top) ? TOPS[top] : has(HAIRS, o.hair) ? HAIRS[o.hair] : undefined)?.for[0] ?? 'man';
}
/** Reads a look field by field, so one bad value doesn't lose the rest. */
function repair(v: unknown): Look {
  const o = obj(v), c = obj(o.clothes), gender: Gender = has(GENDERS, o.gender) ? o.gender : byClothes(o), s = START[gender];
  return {
    gender, skin: has(SKINS, o.skin) ? o.skin : s.skin,
    hair: has(HAIRS, o.hair) && allowed(HAIRS[o.hair], gender) ? o.hair : s.hair, hairColour: has(HAIR_COLOURS, o.hairColour) ? o.hairColour : s.hairColour,
    beard: has(BEARDS, o.beard) && allowed(BEARDS[o.beard], gender) ? o.beard : 'none',
    clothes: { top: garment(TOPS, c.top, s.clothes.top, gender), bottom: garment(BOTTOMS, c.bottom, s.clothes.bottom, gender) },
    extras: dress(Array.isArray(o.extras) ? o.extras : s.extras, gender),
  };
}

/** The first version kept six numbers, each a place in one of these lists. */
const OLD_COLOURS: ClothColour[] = ['green', 'red', 'blue', 'gold', 'violet', 'red', 'pink', 'white'];
const OLD_HAIRS: (HairId | null)[] = ['sidePart', 'sidePart', 'braid', 'bun', 'curly', null];
const OLD_OUTFITS: [TopId, BottomId][] = [['shirt', 'veshti'], ['blouse', 'saree'], ['blouse', 'halfSaree'], ['tshirt', 'lungi']];
function fromNumbers(o: Record<string, unknown>): Look {
  const n = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : -1), outfit = OLD_OUTFITS[n(o.outfit)] ? n(o.outfit) : 0;
  const saree = outfit === 1 || outfit === 2, [top, bottom] = OLD_OUTFITS[outfit], colour = OLD_COLOURS[n(o.outfitColour)] ?? 'green';
  const gender: Gender = saree ? 'woman' : 'man';
  let hair = OLD_HAIRS[n(o.hair)] ?? (saree ? 'bun' : 'slicked');
  // Hair from the other list becomes the closest one on this list
  if (!saree) hair = hair === 'bun' || hair === 'braid' ? 'longTied' : hair; else if (!allowed(HAIRS[hair], gender)) hair = hair === 'curly' ? 'free' : 'bun';
  const extras: ExtraId[] = saree ? ['smallEarrings', 'roundBindi', 'bangles'] : [];
  if (hair === 'braid' || (saree && n(o.hair) === 3)) extras.push('jasmine');
  if (o.extra === 1) extras.push('glasses'); if (o.extra === 2) extras.push('towel');
  return repair({
    gender, hair, extras, beard: 'none', skin: keys(SKINS)[n(o.skin)], hairColour: keys(HAIR_COLOURS)[n(o.hairColour)],
    clothes: { top: { id: top, colour: saree ? 'gold' : colour }, bottom: { id: bottom, colour: saree ? colour : outfit === 0 ? 'white' : 'blue' } },
  });
}

/** Turns whatever a save holds into a look that can be worn: an old look, a current one or a damaged one. */
export function migrateLook(old: unknown): Look {
  const o = obj(old);
  if ('gender' in o || 'clothes' in o) return repair(o);
  if (['outfit', 'hair', 'skin', 'hairColour', 'outfitColour', 'extra'].some((k) => typeof o[k] === 'number')) return fromNumbers(o);
  return startLook('man');
}
