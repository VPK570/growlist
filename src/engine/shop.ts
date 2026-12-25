import type { ShopId } from './types';

export interface ShopItem {
  id: ShopId; name: string; price: number;
  /** care = keeps the crop alive, farm = grows the farm, joy = company and decoration. */
  group: 'care' | 'farm' | 'joy';
  text: string;
  once: boolean;
}

export const SHOP: ShopItem[] = [
  { id: 'fertilizer', name: 'Fertilizer bag', price: 60, group: 'care', once: false, text: 'Keeps the crop fed on days 6, 12, 18 and 24. Free for every 3 days of goal work.' },
  { id: 'farmhand', name: 'Farmhand', price: 30, group: 'care', once: false, text: "Finishes yesterday's leftover job at once." },
  { id: 'pesticide', name: 'Pesticide', price: 40, group: 'care', once: false, text: 'Clears pests and saves about half of the patches they just got into.' },
  { id: 'flowers', name: 'Flower seeds', price: 150, group: 'farm', once: true, text: 'Marigold and jasmine beds along the paths.' },
  { id: 'land', name: 'Extra land', price: 500, group: 'farm', once: true, text: 'A second island with a mango grove, joined by a bridge.' },
  { id: 'cattle', name: 'Cattle', price: 800, group: 'farm', once: true, text: 'A cow and calf. They give one free fertilizer bag every season week.' },
  { id: 'hens', name: 'Hens', price: 90, group: 'joy', once: true, text: 'Three hens that peck around the yard.' },
  { id: 'colours', name: 'Kolam powders', price: 100, group: 'joy', once: true, text: 'Finished kolams fill with colour.' },
  { id: 'lanterns', name: 'Lantern string', price: 120, group: 'joy', once: true, text: 'Warm lanterns from the house to the banyan.' },
  { id: 'dog', name: 'Village dog', price: 140, group: 'joy', once: true, text: 'Follows your farmer around the farm.' },
  { id: 'swing', name: 'Banyan swing', price: 160, group: 'joy', once: true, text: 'A rope swing, and a new place to focus.' },
  { id: 'peacock', name: 'Peacock', price: 250, group: 'joy', once: true, text: 'Visits the field and opens its tail when the kolam is finished.' },
];
export const shopItem = (id: ShopId) => SHOP.find((s) => s.id === id)!;
