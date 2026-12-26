import type { GameState, PlantId, Planting, PlotId, ShopId } from './types';

export type ShopGroup = 'supplies' | 'seeds' | 'dresses' | 'ornaments' | 'animals' | 'decorations';
export interface ShopItem {
  id: ShopId; name: string; price: number; group: ShopGroup; text: string;
  /** Bought one time only and kept for good. */
  once: boolean;
  /** An ornamental plant, and where it grows. The buyer picks the plot. */
  plant?: 'house' | 'pond';
}

export const GROUPS: { id: ShopGroup; name: string }[] = [
  { id: 'supplies', name: 'Supplies' }, { id: 'seeds', name: 'Seeds' }, { id: 'dresses', name: 'Dresses' },
  { id: 'ornaments', name: 'Ornaments' }, { id: 'animals', name: 'Animals' }, { id: 'decorations', name: 'Decorations' },
];

/**
 * Every name and price in the shop. Change them here and nowhere else: an id is saved in people's farms, so ids have to stay.
 *
 * For scale: four or five tasks a day earn about 1,300 points in a season, and with the harvest,
 * the goal and full weeks a steady season brings in about 2,000.
 */
export const SHOP: ShopItem[] = [
  { id: 'fertilizer', name: 'Fertilizer bag', price: 60, group: 'supplies', once: false, text: 'Keeps the crop fed on days 6, 12, 18 and 24. Free for every 3 days of goal work.' },
  { id: 'farmhand', name: 'Farmhand', price: 30, group: 'supplies', once: false, text: "Finishes yesterday's leftover job at once." },
  { id: 'pesticide', name: 'Pesticide', price: 40, group: 'supplies', once: false, text: 'Clears pests and saves about half of the patches they just got into.' },

  { id: 'flowers', name: 'Flower seeds', price: 150, group: 'seeds', once: true, text: 'Marigold and jasmine beds along the paths.' },
  // Placeholder names and prices from here to `reeds`.
  { id: 'croton', name: 'Potted croton', price: 45, group: 'seeds', once: false, plant: 'house', text: 'Red, yellow and green leaves in a clay pot.' },
  { id: 'hibiscus', name: 'Hibiscus bush', price: 60, group: 'seeds', once: false, plant: 'house', text: 'A round bush with big red flowers.' },
  { id: 'oleander', name: 'Pink oleander', price: 75, group: 'seeds', once: false, plant: 'house', text: 'Tall and leafy, with bunches of pink flowers.' },
  { id: 'reeds', name: 'Pond reeds', price: 40, group: 'seeds', once: false, plant: 'pond', text: 'Tall green stems that sway in the wind.' },
  { id: 'waterLily', name: 'Blue water lily', price: 55, group: 'seeds', once: false, plant: 'pond', text: 'Blue flowers standing above their round leaves.' },

  // Placeholder names and prices.
  { id: 'jubba', name: 'Jubba', price: 180, group: 'dresses', once: true, text: 'A long festival shirt that reaches the knees.' },
  { id: 'silkSkirt', name: 'Silk skirt', price: 220, group: 'dresses', once: true, text: 'A pleated pattu pavadai with a broad gold border, worn with a blouse.' },
  { id: 'silkVeshti', name: 'Silk veshti', price: 240, group: 'dresses', once: true, text: 'A pattu veshti with a wide gold border.' },
  { id: 'silkSaree', name: 'Silk saree', price: 320, group: 'dresses', once: true, text: 'A pattu saree with gold motifs and a heavy gold end.' },

  // Placeholder names and prices.
  { id: 'kaappu', name: 'Silver kaappu', price: 70, group: 'ornaments', once: true, text: 'A thick silver bangle for the right wrist.' },
  { id: 'nethiChutti', name: 'Nethi chutti', price: 90, group: 'ornaments', once: true, text: 'A gold chain along the parting, with a drop on the forehead.' },
  { id: 'goldChain', name: 'Gold chain', price: 120, group: 'ornaments', once: true, text: 'A long, thin chain with a small round pendant.' },
  { id: 'templeNecklace', name: 'Temple necklace', price: 160, group: 'ornaments', once: true, text: 'Gold beads and red stones around a large pendant.' },

  { id: 'hens', name: 'Hens', price: 90, group: 'animals', once: true, text: 'Three hens that peck around the yard.' },
  { id: 'dog', name: 'Village dog', price: 140, group: 'animals', once: true, text: 'Follows your farmer around the farm.' },
  { id: 'peacock', name: 'Peacock', price: 250, group: 'animals', once: true, text: 'Visits the field and opens its tail when the kolam is finished.' },
  { id: 'cattle', name: 'Cattle', price: 800, group: 'animals', once: true, text: 'A cow and calf. They give one free fertilizer bag every season week.' },

  { id: 'colours', name: 'Kolam powders', price: 100, group: 'decorations', once: true, text: 'Finished kolams fill with colour.' },
  { id: 'lanterns', name: 'Lantern string', price: 120, group: 'decorations', once: true, text: 'Warm lanterns from the house to the banyan.' },
  { id: 'swing', name: 'Banyan swing', price: 160, group: 'decorations', once: true, text: 'A rope swing, and a new place to focus.' },
  { id: 'land', name: 'Extra land', price: 500, group: 'decorations', once: true, text: 'A second island with a mango grove, joined by a bridge.' },
];
export const shopItem = (id: ShopId) => SHOP.find((s) => s.id === id)!;

/** The places where an ornamental plant can go, one plant in each. */
export const PLOTS: Record<PlotId, { name: string; by: 'house' | 'pond' }> = {
  stepsLeft: { name: 'Left of the front steps', by: 'house' }, stepsRight: { name: 'Right of the front steps', by: 'house' }, sideWall: { name: 'Beside the house', by: 'house' },
  tulasi: { name: 'Near the tulasi', by: 'house' }, yardEdge: { name: 'Edge of the yard', by: 'house' }, yardCorner: { name: 'Below the yard', by: 'house' },
  pondLeft: { name: 'Left side of the pond', by: 'pond' }, pondRight: { name: 'Right side of the pond', by: 'pond' }, pondFar: { name: 'Far side of the pond', by: 'pond' }, pondFront: { name: 'Front of the pond', by: 'pond' },
};
/** What is planted, leaving out anything this version doesn't know. */
export const plantsOf = (g: Pick<GameState, 'plants'>): Planting[] =>
  (Array.isArray(g.plants) ? g.plants : []).filter((p) => !!p && Object.hasOwn(PLOTS, p.plot) && shopItem(p.id as PlantId)?.plant === PLOTS[p.plot].by);
