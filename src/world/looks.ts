import { startLook } from '../engine/look';
import type { BottomId, ClothColour, HairId, Look, SkinId, TopId } from '../engine/types';

export { DEFAULT_LOOK } from '../engine/look';

/** The grandmother on the thinnai. Violet is hers: the character screen doesn't offer it. */
export const PAATTI: Look = {
  gender: 'woman', skin: 'brown', hair: 'bun', hairColour: 'grey', beard: 'none',
  clothes: { top: { id: 'blouse', colour: 'gold' }, bottom: { id: 'saree', colour: 'violet' } },
  extras: ['jasmine', 'smallEarrings', 'roundBindi', 'glasses', 'bangles'],
};

type Villager = [TopId, ClothColour, BottomId, ClothColour, HairId, Partial<Look>];
const VILLAGERS: Villager[] = [
  ['blouse', 'gold', 'saree', 'pink', 'braid', { extras: ['jasmine', 'jhumka', 'roundBindi', 'bangles'] }],
  ['tshirt', 'red', 'lungi', 'blue', 'sidePart', { beard: 'moustache', extras: ['towel'] }],
  ['shirt', 'blue', 'veshti', 'white', 'slicked', { beard: 'full', extras: ['watch'] }],
  ['blouse', 'red', 'halfSaree', 'green', 'doubleBraid', { hairColour: 'darkBrown', extras: ['rose', 'smallEarrings', 'halfDiamondBindi', 'bangles'] }],
  ['shirt', 'white', 'veshti', 'gold', 'curly', { beard: 'stubble', extras: [] }],
  ['blouse', 'white', 'saree', 'blue', 'bun', { hairColour: 'grey', extras: ['jasmine', 'smallEarrings', 'roundBindi', 'glasses', 'bangles'] }],
];
const SKIN: SkinId[] = ['deep', 'brown', 'warm', 'light'];
/** One of the neighbours who come to help. `r` is a random number from 0 to 1. */
export function villager(i: number, r: number): Look {
  const [top, tc, bottom, bc, hair, more] = VILLAGERS[i % VILLAGERS.length];
  return { ...startLook(top === 'blouse' ? 'woman' : 'man'), skin: SKIN[Math.floor(r * SKIN.length)], hair, clothes: { top: { id: top, colour: tc }, bottom: { id: bottom, colour: bc } }, ...more };
}
