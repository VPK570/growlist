import { describe, expect, it } from 'vitest';
import { BEARDS, BOTTOMS, CLOTH, DEFAULT_LOOK, EXTRAS, GENDERS, HAIRS, HAIR_COLOURS, SKINS, TOPS, change, choices, migrateLook, startLook, takeOff, wear } from './look';
import { SHOP } from './shop';
import type { Gender, Look } from './types';

const old = (p: object = {}) => ({ skin: 1, hair: 1, hairColour: 0, outfit: 0, outfitColour: 0, extra: 0, ...p });
/** A look is valid when every part exists, suits the gender and comes in that colour. */
function valid(l: Look) {
  const g = l.gender, { top, bottom } = l.clothes, slots = l.extras.map((x) => EXTRAS[x].slot);
  expect(Object.keys(l).sort()).toEqual(['beard', 'clothes', 'extras', 'gender', 'hair', 'hairColour', 'skin']);
  expect(GENDERS).toHaveProperty(g); expect(SKINS).toHaveProperty(l.skin); expect(HAIR_COLOURS).toHaveProperty(l.hairColour);
  expect(choices(HAIRS, g)).toContain(l.hair); expect(choices(BEARDS, g)).toContain(l.beard);
  expect(choices(TOPS, g)).toContain(top.id); expect(TOPS[top.id].colours).toContain(top.colour);
  expect(choices(BOTTOMS, g)).toContain(bottom.id); expect(BOTTOMS[bottom.id].colours).toContain(bottom.colour);
  for (const x of l.extras) expect(choices(EXTRAS, g)).toContain(x);
  expect(new Set(slots).size).toBe(slots.length);
  if (g === 'woman') expect(l.extras).toContain('bangles');
}

describe('what can be chosen', () => {
  it('gives each gender its own list, and everything is on one of them', () => {
    expect(choices(HAIRS, 'woman')).toEqual(['bun', 'braid', 'free', 'doubleBraid']);
    expect(choices(HAIRS, 'man')).toEqual(['sidePart', 'slicked', 'curly', 'longTied']);
    expect(choices(BOTTOMS, 'woman')).toEqual(['saree', 'halfSaree']); expect(choices(TOPS, 'man')).toEqual(['shirt', 'tshirt']); expect(choices(BEARDS, 'woman')).toEqual(['none']);
    for (const list of [HAIRS, BEARDS, TOPS, BOTTOMS, EXTRAS]) expect(new Set((['man', 'woman'] as const).flatMap((g) => choices(list as typeof HAIRS, g, SHOP.map((x) => x.id))))).toEqual(new Set(Object.keys(list)));
    expect(Object.values(GENDERS).map((g) => g.name)).toEqual(['Male', 'Female']);
  });
  it('offers the agreed colours', () => {
    for (const id of ['saree', 'halfSaree'] as const) expect(BOTTOMS[id].colours).toEqual(['pink', 'white', 'green', 'blue']);
    expect([...TOPS.blouse.colours].sort()).toEqual(['gold', 'red', 'white']);
    for (const g of [TOPS.shirt, TOPS.tshirt, BOTTOMS.veshti, BOTTOMS.lungi]) expect([...g.colours].sort()).toEqual(['blue', 'gold', 'green', 'pink', 'red', 'white']);
  });
  it('starts everyone in something valid', () => { for (const g of Object.keys(GENDERS) as Gender[]) { valid(startLook(g)); expect(migrateLook(startLook(g))).toEqual(startLook(g)); } });
});

describe('extras', () => {
  it('wears several together and swaps within a slot', () => {
    let l = startLook('woman'); for (const x of ['jasmine', 'glasses', 'jhumka'] as const) l = wear(l, x);
    expect(l.extras).toEqual(['jasmine', 'jhumka', 'roundBindi', 'glasses', 'bangles']);
    l = wear(l, 'rose'); expect(l.extras).toContain('rose'); expect(l.extras).not.toContain('jasmine'); valid(l);
    expect(takeOff(l, 'flower').extras).toEqual(['jhumka', 'roundBindi', 'glasses', 'bangles']);
    let m = startLook('man'); for (const x of ['glasses', 'watch', 'jasmine'] as const) m = wear(m, x); expect(m.extras).toEqual(['glasses', 'towel', 'watch']);
  });
  it('keeps bangles on women', () => { expect(takeOff(startLook('woman'), 'bangles').extras).toContain('bangles'); expect(migrateLook({ ...startLook('woman'), extras: [] }).extras).toEqual(['bangles']); });
});

describe('changing gender', () => {
  it('keeps what fits and replaces the rest', () => {
    const w = change({ ...startLook('man'), skin: 'deep', beard: 'full', extras: ['glasses', 'towel'] }, { gender: 'woman' });
    valid(w); expect(w).toMatchObject({ skin: 'deep', beard: 'none', extras: ['glasses', 'bangles'], clothes: { top: { id: 'blouse' }, bottom: { id: 'saree' } } });
  });
});

describe('looks from older saves', () => {
  // One test for each skin tone, so that none of them gets near the time limit on a busy computer.
  it.each([0, 1, 2, 3, 4])('turns every old look with skin %i into a valid one', (skin) => {
    for (let hair = 0; hair < 6; hair++) for (let outfit = 0; outfit < 4; outfit++) for (let outfitColour = 0; outfitColour < 8; outfitColour++) for (let extra = 0; extra < 5; extra++) {
      const l = migrateLook(old({ skin, hair, hairColour: skin, outfit, outfitColour, extra })); valid(l);
      expect(l.skin).toBe(Object.keys(SKINS)[skin]); expect(l.hairColour).toBe(Object.keys(HAIR_COLOURS)[skin]); expect(l.clothes.bottom.id).toBe(['veshti', 'saree', 'halfSaree', 'lungi'][outfit]);
      if (extra === 1) expect(l.extras).toContain('glasses');
      if (extra === 2) expect(l.extras.includes('towel')).toBe(l.gender !== 'woman');
      if (extra > 2) expect(l.extras).toEqual(migrateLook(old({ skin, hair, outfit, outfitColour })).extras);
    }
  });
  it('keeps the farmer people started with', () => {
    expect(migrateLook({ skin: 1, hair: 1, hairColour: 0, outfit: 0, outfitColour: 0, extra: 2 })).toEqual(DEFAULT_LOOK);
  });
  it('keeps a saree, its colour and the jasmine', () => {
    expect(migrateLook(old({ outfit: 1, outfitColour: 2, hair: 3 }))).toEqual({ gender: 'woman', skin: 'brown', hair: 'bun', hairColour: 'black', beard: 'none', clothes: { top: { id: 'blouse', colour: 'gold' }, bottom: { id: 'saree', colour: 'blue' } }, extras: ['jasmine', 'smallEarrings', 'roundBindi', 'bangles'] });
  });
  it('goes by the clothes when the hair is from the other list', () => {
    expect(migrateLook(old({ outfit: 1, hair: 4 }))).toMatchObject({ gender: 'woman', hair: 'free', clothes: { bottom: { id: 'saree' } } });
    expect(migrateLook(old({ outfit: 3, hair: 2 }))).toMatchObject({ gender: 'man', hair: 'longTied', clothes: { bottom: { id: 'lungi' } } });
  });
  it('gives a farmer saved as a mix of both a full outfit from the list their clothes are on', () => {
    const mix = (bottom: string, top: string, p: object = {}) => migrateLook({ ...startLook('man'), gender: 'any', clothes: { top: { id: top, colour: 'red' }, bottom: { id: bottom, colour: 'green' } }, ...p });
    for (const b of Object.keys(BOTTOMS) as (keyof typeof BOTTOMS)[]) for (const t of Object.keys(TOPS)) for (const hair of Object.keys(HAIRS)) {
      const l = mix(b, t, { hair, skin: 'deep', beard: 'full', extras: ['jasmine', 'towel', 'glasses', 'goldChain'] });
      expect(l.gender).toBe(BOTTOMS[b].for[0]); expect(l.clothes.bottom.id).toBe(b); expect(l.skin).toBe('deep'); expect(l.extras).toEqual(expect.arrayContaining(['glasses', 'goldChain'])); expect(migrateLook(l)).toEqual(l);
    }
    valid(mix('saree', 'shirt')); valid(mix('lungi', 'blouse', { hair: 'bun' }));
    expect(migrateLook({ gender: 'any', clothes: { top: { id: 'blouse' } } }).gender).toBe('woman'); expect(migrateLook({ gender: 'any', clothes: {}, hair: 'bun' }).gender).toBe('woman'); expect(migrateLook({ gender: 'any', clothes: {} }).gender).toBe('man');
  });
  it('drops the straw hat, headphones and turban', () => {
    expect(migrateLook(old({ extra: 3 })).extras).toEqual([]); expect(migrateLook(old({ extra: 4 })).extras).toEqual([]);
    expect(migrateLook(old({ hair: 5 })).hair).toBe('slicked'); expect(migrateLook(old({ hair: 5, outfit: 1 }))).toMatchObject({ gender: 'woman', hair: 'bun' });
  });
});

describe('damaged looks', () => {
  it('always gives something to wear', () => {
    for (const x of [undefined, null, 0, 3, '', 'hat', true, [], [1, 2], {}, { a: 1 }, old({ skin: 99, hair: -1, outfit: 1.5, outfitColour: NaN, extra: '3' }), { skin: 2 }, { gender: 'toString', clothes: null }, { gender: 'man', clothes: { top: 'shirt', bottom: { id: 'constructor', colour: 7 } }, extras: 'watch' }, { clothes: { top: { id: 'shirt' } }, extras: [null, 'hat', 4, 'watch', 'watch'] }]) valid(migrateLook(x));
  });
  it('mends only the broken part', () => {
    const l: Look = { ...startLook('man'), hair: 'curly', beard: 'full', extras: ['glasses', 'watch'] };
    expect(migrateLook({ ...l, hair: 'mohawk' })).toEqual({ ...l, hair: 'sidePart' });
    expect(migrateLook({ ...l, extras: ['glasses', 'crown', 'watch'] })).toEqual(l);
    expect(migrateLook({ ...l, clothes: { ...l.clothes, top: { id: 'shirt', colour: 'violet' } } }).clothes.top).toEqual({ id: 'shirt', colour: 'blue' });
  });
  it('returns a new look and leaves the old one alone', () => {
    const l = Object.freeze({ ...startLook('woman') }), n = migrateLook(l); n.clothes.top.colour = 'red'; n.extras.push('glasses'); expect(l).toEqual(startLook('woman')); expect(Object.keys(CLOTH)).toContain('violet');
  });
});
