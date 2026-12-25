import { SEASON_DAYS } from './plan';
import type { Season } from './types';

/** The numbers that drive the farm. The scene only ever moves towards these. */
export interface SceneParams {
  plough: number; furrow: number; sprout: number; sprouted: number; well: number; bunds: number;
  wet: number; water: number; planted: number; density: number; height: number; green: number;
  ears: number; bend: number; gold: number; weeds: number; dull: number;
  traps: number; scarecrow: number; floor: number; cut: number; sacks: number;
  pests: number; drought: number; flood: number;
}

export const EMPTY: SceneParams = {
  plough: 0, furrow: 1, sprout: 0, sprouted: 0, well: 0, bunds: 0, wet: 0, water: 0, planted: 0, density: 1,
  height: 0, green: 0, ears: 0, bend: 0, gold: 0, weeds: 0, dull: 0, traps: 0, scarecrow: 0, floor: 0,
  cut: 0, sacks: 0, pests: 0, drought: 0, flood: 0,
};

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The field after `day` days have closed. Days that have not happened yet are
 * shown as if every job gets done, which is what the preview slider needs.
 */
export function fieldAfter(season: Season, day: number): SceneParams {
  const closed = season.results.length;
  const preview = day > closed;
  const c = (d: number) => (d > day ? 0 : d <= closed ? season.jobs[d]?.credit ?? 0 : season.status === 'growing' ? 1 : season.jobs[d]?.credit ?? 0);
  const part = (d: number) => c(d) === 0.5 && season.jobs[d]?.why === 'partial';
  const cover = (d: number) => (c(d) === 0 ? 0 : part(d) ? 0.5 : 1);
  const n = Math.min(day, SEASON_DAYS);

  let sum = 0;
  for (let d = 1; d <= n; d++) sum += c(d);
  const quality = n ? sum / n : 1;

  const p = { ...EMPTY };
  p.plough = cover(1);
  p.well = c(3) > 0 ? 1 : 0;
  p.sprout = c(2) > 0 ? smooth(1.2, 7, n) * mix(0.7, 1, c(2)) : 0;
  p.sprouted = c(2) > 0 ? cover(2) : 0;
  p.planted = cover(7);
  if (p.planted) p.sprouted *= p.planted < 1 ? 0.5 : 0.06;
  p.density = c(7) === 0.5 && !part(7) ? 0.68 : 1;
  p.bunds = c(4) ? mix(0.55, 1, c(4)) : 0;
  if (n >= 15 && p.bunds) p.bunds = c(18) ? mix(0.8, 1, c(18)) : p.bunds * mix(1, 0.66, smooth(14, 19, n));
  p.furrow = 1 - Math.max(c(5) * 0.55, c(6));

  // Water: full on a watering day, falling over the next two, gone when the field is drained
  const waters = [5, 8, 11, 14, 17, 20, 23, 26].filter((d) => d <= n);
  const last = waters.at(-1);
  let missedWater = 0;
  for (const d of waters) if (d <= closed && !c(d)) missedWater++;
  if (last && p.well) p.water = c(last) * mix(1, 0.3, clamp((n - last) / 2.4)) * (p.bunds ? 1 : 0.55);
  if (n >= 27) p.water *= c(27) ? 0 : 0.5;
  if (n >= 29) p.water = 0;
  p.wet = last ? clamp(p.water * 1.5 + (c(last) ? 0.45 : 0)) * (n >= 28 ? 0.35 : 1) : 0;

  if (p.planted) {
    const age = n - 7;
    p.height = mix(0.17, 1, smooth(-1, 15, age)) * mix(0.55, 1, quality);
    p.green = smooth(0, 11, age);
    p.ears = smooth(19, 22.5, n) * mix(0.45, 1, quality);
    p.bend = smooth(22, 27, n);
    p.gold = smooth(24, 28.4, n);
    const early = smooth(7.6, 11, n) * (1 - c(9)) * (n < 9 ? 0.4 : 1);
    const late = smooth(11, 15, n) * (1 - c(15)) * (n < 15 ? 0.45 : 1);
    p.weeds = clamp(n < 15 ? Math.max(early, c(9) ? late : early) : Math.max(late, 0)) * (n >= 27 ? 0.5 : 1);
  }
  p.traps = c(16) ? 1 : 0;
  p.scarecrow = c(24) ? 1 : 0;
  p.floor = c(29) ? 1 : 0;
  p.dull = clamp(missedWater * 0.16);
  if (day >= SEASON_DAYS && (preview || season.status === 'harvested')) {
    p.cut = 1; p.floor = 1; p.sacks = season.harvest?.sacks ?? Math.max(1, Math.round(quality * 14));
  }

  if (!preview && day === closed) {
    p.pests = season.attacks.pests ? 1 : 0;
    if (season.attacks.drought) { p.drought = 1; p.water = 0; p.wet = 0; p.dull = 1; }
    if (season.status === 'dead') { p.flood = 1; p.pests = 0; p.drought = 0; p.dull = 0.7; }
  }
  return p;
}

/** One plain line about the field, for the status text and screen readers. */
export function fieldText(p: SceneParams, day: number): string {
  if (p.flood > 0.5) return 'The flood took this crop.';
  if (p.cut > 0.5) return `Harvested. ${p.sacks} sacks of rice are on the threshing floor.`;
  const extra = [p.pests && 'pests are on the crop', p.drought && 'the soil has dried out', p.weeds > 0.5 && 'weeds are coming up'].filter(Boolean).join(' and ');
  const look = !p.plough ? 'Dry, unploughed ground'
    : p.gold > 0.7 ? 'Golden rice, ready to cut' : p.ears > 0.4 ? 'Rice in ear' : p.green > 0.6 ? 'Tall green rice'
    : p.planted ? 'Young rice in rows' : p.wet ? 'Muddy field, ready for seedlings' : p.sprouted ? 'Ploughed field, seeds in the nursery' : 'Ploughed field';
  if (!day) return `${look}, waiting for the first job.`;
  return `${look} after ${day} ${day === 1 ? 'day' : 'days'}${extra ? `, and ${extra}` : ''}.`;
}
