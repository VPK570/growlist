import type { Look } from '../engine/types';

export const SKINS = ['#8a5535', '#a96c43', '#c48655', '#dba271', '#f0c39c'];
export const HAIR_COLOURS = ['#1d1614', '#3b241a', '#7a3b22', '#8d8a88', '#5a3a6e'];
export const CLOTH = ['#2f8f6a', '#d42a4a', '#2c6fae', '#ffb01f', '#7a4aa8', '#e0673a', '#e889b0', '#f3ecdc'];
export const HAIRS = ['Short', 'Side swept', 'Plait with jasmine', 'Bun', 'Curls', 'Turban'];
export const OUTFITS = ['Veshti and shirt', 'Saree', 'Pavadai', 'Lungi and tee'];
export const EXTRAS = ['Nothing', 'Glasses', 'Shoulder towel', 'Straw hat', 'Headphones'];
export const DEFAULT_LOOK: Look = { skin: 1, hair: 1, hairColour: 0, outfit: 0, outfitColour: 0, extra: 2 };
export const PAATTI: Look = { skin: 1, hair: 3, hairColour: 3, outfit: 1, outfitColour: 4, extra: 1 };
