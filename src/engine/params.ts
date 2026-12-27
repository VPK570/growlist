import { closedDays, RULES } from './engine';
import { RICE, SEASON_DAYS } from './plan';
import type { CropDay, Season } from './types';

/**
 * The numbers that drive the farm. The scene only ever moves towards these.
 * A "share" is how much of a job is done, 0 to 1. In the field it is a share of
 * the land, worked in lanes, so 0.25 is a quarter of the land and not a faded whole.
 */
export interface SceneParams {
  /** Shares of the jobs before planting. */
  plough: number; sprouted: number; well: number; bunds: number; puddle: number; level: number;
  /** How far the nursery seedlings have grown. */
  sprout: number;
  /** Bund repair: how far the old bunds have sunk, and the share that is mended. */
  wear: number; mended: number;
  /** Latest watering: the share it reached, the water level there and the older level everywhere else. */
  fill: number; fresh: number; stale: number; wet: number; damp: number;
  /** Average water level over the whole field. */
  water: number;
  /** Share drained before the harvest. */
  drain: number;
  /** The crop. `goldWet` is the ripeness where the field is not drained yet. */
  planted: number; density: number; height: number; green: number; ears: number; bend: number; gold: number; goldWet: number; dull: number;
  /** Share of the lanes that got all their care so far. The rest grows short and pale. */
  thrive: number;
  /** Share the latest fertilizer reached, and how much of it still lies on the soil. */
  fed: number; grain: number;
  /** How thirsty the rice is where the latest watering has not reached. */
  thirst: number;
  /** Weeds where nobody has weeded, share weeded, and what grew back there. */
  weeds: number; weeded: number; regrow: number;
  /** Share looked over at the latest check. */
  checked: number;
  sick: number; picked: number; bloom: number; blossom: number;
  traps: number; scarecrow: number;
  /** Share of the bird flock still on the crop. */
  birds: number;
  floor: number; cut: number; sacks: number;
  pests: number; flood: number;
  /** Share of the crop that has died, in patches. */
  damage: number;
}

export const EMPTY: SceneParams = {
  plough: 0, sprouted: 0, well: 0, bunds: 0, puddle: 0, level: 0, sprout: 0, wear: 0, mended: 0,
  fill: 0, fresh: 0, stale: 0, wet: 0, damp: 0, water: 0, drain: 0,
  planted: 0, density: 1, height: 0, green: 0, ears: 0, bend: 0, gold: 0, goldWet: 0, dull: 0, thrive: 1,
  fed: 1, grain: 0, thirst: 0, weeds: 0, weeded: 0, regrow: 0, checked: 0, sick: 0, picked: 0, bloom: 0, blossom: 0,
  traps: 0, scarecrow: 0, birds: 0, floor: 0, cut: 0, sacks: 0, pests: 0, flood: 0, damage: 0,
};

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The number that shows how much of a day's job is done. All of them are shares, except `birds`, which counts down. */
export function jobParam(job: CropDay, plan: CropDay[] = RICE): keyof SceneParams {
  switch (job.action) {
    case 'sow': return 'sprouted';
    case 'dig': return 'well';
    case 'build': return plan.find((d) => d.action === 'build')!.day === job.day ? 'bunds' : 'mended';
    case 'water': return 'fill';
    case 'transplant': return 'planted';
    case 'weed': return 'weeded';
    case 'spread': return 'fed';
    case 'inspect': return 'checked';
    case 'trap': return 'traps';
    case 'scare': return 'birds';
    case 'sweep': return 'floor';
    case 'harvest': return 'cut';
    default: return job.action;
  }
}

/**
 * The field after `day` days have closed. For the current day, `live` is the
 * share of today's job that is done so far. Days that have not happened yet are
 * shown as if every job gets done, which is what the preview slider needs.
 */
export function fieldAfter(season: Season, day: number, live = 0, plan: CropDay[] = RICE): SceneParams {
  const closed = closedDays(season), growing = season.status === 'growing';
  const now = day === closed, preview = day > closed;
  const n = Math.min(day, SEASON_DAYS);
  /** Today's job. Its tools and tasks are in the field before the day is over. */
  const open = now && growing ? Math.min(season.day, SEASON_DAYS) : 0;
  const front = Math.max(n, open);

  /** What a job added to the harvest. */
  const worth = (d: number) => (d > n ? 0 : d <= closed ? clamp(season.jobs[d]?.credit ?? 0) : growing ? 1 : 0);
  /** How much of the work was done. Older saves have jobs that were finished but only counted for half. */
  const share = (d: number | undefined) => {
    if (!d) return 0;
    const j = season.jobs[d], whole = !!j && j.credit > 0 && j.credit >= j.cap && (j.why === 'late' || j.why === 'no-bag' || j.why === 'attack');
    const was = d > n ? 0 : whole ? 1 : worth(d);
    return d === open ? Math.max(was, clamp(live)) : was;
  };
  const days = (f: (j: CropDay) => boolean) => plan.filter(f).map((j) => j.day);
  const act = (a: CropDay['action']) => days((j) => j.action === a);
  const latest = (list: number[]) => list.filter((d) => d <= front).at(-1);

  let sum = 0, care = 0, cares = 0;
  for (const j of plan) {
    if (j.day > n) continue;
    sum += worth(j.day);
    if (!['plough', 'sow', 'transplant', 'harvest'].includes(j.action)) { care += worth(j.day); cares++; }
  }
  const quality = n ? sum / n : 1;

  const p = { ...EMPTY };
  const [ploughDay] = act('plough'), [sowDay] = act('sow'), [plantDay] = act('transplant'), [buildDay, repairDay] = act('build'), [drainDay] = act('drain'), [levelDay] = act('level');
  p.plough = share(ploughDay);
  p.level = share(levelDay);
  // A well is one thing and not land. Once its day has closed, a day of work leaves it finished, and one that was only started is finished by the time water is first drawn from it
  const [digDay] = act('dig'), dug = share(digDay), drawn = plan.find((j) => j.site === 'well' && j.action === 'water')?.day;
  p.well = (n >= digDay && dug * 100 >= RULES.work) || (dug && drawn && front >= drawn) ? 1 : dug;
  p.bunds = share(buildDay);
  if (repairDay) { p.wear = smooth(repairDay - 5, repairDay - 1, n); p.mended = share(repairDay); }

  // Rice only goes where the land is ploughed, and few seedlings make a thin crop
  const sown = share(sowDay);
  p.planted = sown ? Math.min(share(plantDay), p.plough) : 0;
  p.density = mix(0.45, 1, sown) * (share(plantDay) > worth(plantDay) && plantDay <= n ? 0.68 : 1);
  p.sprout = sown ? smooth(sowDay - 0.8, plantDay, n) : 0;
  p.sprouted = sown * (1 - 0.94 * p.planted);

  // Water: full on a watering day, then falling. Where a watering did not reach, the older water is still sinking.
  const waters = days((j) => j.type === 'water').filter((d) => d <= front), last = waters.at(-1);
  const sunk = (d: number) => mix(1, 0.3, clamp((n - d) / 2.4));
  p.puddle = share(waters[0]);
  if (last) {
    // No well means carrying pots from the pond, and unfinished bunds let water out
    const holds = mix(0.45, 1, p.well) * mix(0.55, 1, p.bunds);
    let reached = share(last), old = 0;
    p.fill = reached;
    for (const d of waters.slice(0, -1).reverse()) { const more = Math.max(0, share(d) - reached); old += more * sunk(d); reached += more; }
    const rest = p.fill < 1 ? old / (1 - p.fill) : 0, soaked = p.fill < 1 ? (reached - p.fill) / (1 - p.fill) : 0;
    // The flood is let down before the mud is levelled, so the ridges stand out of it
    const shallow = last === waters[0] && !!levelDay && front >= levelDay;
    p.fresh = (shallow ? 0.3 : sunk(last)) * holds; p.stale = rest * holds;
    p.wet = clamp(p.fresh * 1.5 + 0.45); p.damp = clamp(p.stale * 1.5 + 0.45 * soaked);
    p.thirst = (1 - rest) * 0.75;
  }
  p.drain = share(drainDay);
  if (n > drainDay) { p.wet *= 0.35; p.damp *= 0.35; p.thirst = 0; }
  if (n > drainDay + 1) p.fresh = p.stale = 0;
  p.water = mix(p.stale, p.fresh, p.fill) * (1 - p.drain);

  // The crop
  const ripe = (x: number) => smooth(24, 28.4, x);
  if (p.planted) {
    const age = n - plantDay;
    p.height = mix(0.17, 1, smooth(-1, 15, age)) * mix(0.72, 1, quality);
    p.green = smooth(0, 11, age);
    p.ears = smooth(19, 22.5, n) * mix(0.6, 1, quality);
    p.bend = smooth(22, 27, n);
    p.gold = front >= drainDay ? ripe(Math.max(n, drainDay)) : ripe(n);
    p.goldWet = ripe(n < drainDay ? n : n - 1);
    p.thrive = cares ? care / cares : 1;
  }

  const fed = latest(days((j) => j.type === 'fertilizer'));
  if (fed) { p.fed = share(fed); p.grain = clamp(1 - (n - fed) / 2); }

  // Weeds come up after planting, are pulled lane by lane, and slowly come back
  const weedDays = act('weed'), weeding = latest(weedDays), nextWeeding = weedDays.find((d) => d > front);
  if (weeding) {
    const before = weedDays[weedDays.indexOf(weeding) - 1];
    p.weeded = share(weeding);
    p.weeds = mix(before ? mix(1, 0.7, share(before)) : 0.7, 1, smooth(weeding, weeding + 6, n));
    p.regrow = nextWeeding ? 0.6 * smooth(weeding + 1, nextWeeding, n + 1) : 0;
  } else if (nextWeeding) p.weeds = 0.7 * smooth(plantDay, nextWeeding, n + 1);
  if (n >= drainDay) p.weeds *= 0.6;

  // Looking after the plants
  p.checked = share(latest(act('inspect')));
  const leaf = plan.find((j) => j.action === 'inspect' && /leaves|disease/i.test(j.job))?.day, flower = plan.find((j) => j.action === 'inspect' && /flower/i.test(j.job))?.day;
  if (leaf && p.planted) { p.sick = smooth(leaf - 4, leaf - 1, n); p.picked = share(leaf); }
  if (flower && p.planted) { p.bloom = share(flower); p.blossom = front >= flower ? 1 - smooth(flower - 1, flower + 1, n) : 0; }
  p.traps = share(act('trap')[0]);
  p.scarecrow = share(act('scarecrow')[0]);
  const [scareDay] = act('scare');
  p.birds = front >= scareDay ? 1 - share(scareDay) : 0;
  p.floor = share(act('sweep')[0]);
  if (p.planted) p.damage = clamp(season.damage ?? 0);

  // Harvest. A crop that waited past day 33 is brought in without a job of its own.
  p.cut = share(SEASON_DAYS);
  if (day >= SEASON_DAYS && season.status === 'harvested') { p.cut ||= 1; p.sacks = season.harvest?.sacks ?? Math.max(1, Math.round(quality * 14)); }
  else if (preview && day >= SEASON_DAYS) p.sacks = Math.max(1, Math.round(quality * 14));
  else if (p.cut) p.sacks = ((sum - (n === SEASON_DAYS ? worth(SEASON_DAYS) : 0) + p.cut) / SEASON_DAYS) * 14 * p.cut;
  if (day >= SEASON_DAYS && !(now && growing)) p.birds = 0;

  if (now) {
    p.pests = season.attacks.pests ? 1 : 0;
    if (season.status === 'dead') { p.flood = 1; p.pests = p.birds = 0; p.dull = 0.7; }
  }
  return p;
}

/** Whether the well is finished, with water and a bucket. */
export const wellDug = (p: SceneParams) => p.well > 0.985;
/** What to say about a well that is not there yet. */
export const wellSoon = (day: number, plan: CropDay[] = RICE) => { const d = plan.find((j) => j.action === 'dig')!.day; return day > d ? 'The well isn’t finished yet.' : day === d ? 'The well gets dug today.' : `The well gets dug on day ${d}.`; };

/** One plain line about the field, for the status text and screen readers. */
export function fieldText(p: SceneParams, day: number): string {
  if (p.flood > 0.5) return 'The flood took this crop.';
  if (p.cut && day >= SEASON_DAYS) return `Harvested. ${Math.round(p.sacks)} sacks of rice are on the threshing floor.`;
  if (p.cut) return `${Math.round(p.cut * 100)}% of the rice is cut.`;
  const extra = [p.pests && 'pests are on the crop', p.damage > 0.005 && `${Math.round(p.damage * 100)}% of the crop has died`, p.weeds * (1 - p.weeded) + p.regrow * p.weeded > 0.5 && 'weeds are coming up'].filter(Boolean).join(' and ');
  const part = (x: number) => (x < 0.995 ? `, ${Math.round(x * 100)}% of the land` : ''), gold = mix(p.goldWet, p.gold, p.drain);
  const look = !p.plough ? 'Dry, unploughed ground'
    : p.planted ? `${gold > 0.7 ? 'Golden rice, ready to cut' : p.ears > 0.4 ? 'Rice in ear' : p.green > 0.6 ? 'Tall green rice' : 'Young rice in rows'}${part(p.planted)}`
    : p.wet * p.fill ? 'Muddy field, ready for seedlings' : p.sprouted ? 'Ploughed field, seeds in the nursery' : `Ploughed field${part(p.plough)}`;
  if (!day) return `${look}, ${p.plough ? 'the first job is under way' : 'waiting for the first job'}.`;
  return `${look} after ${day} ${day === 1 ? 'day' : 'days'}${extra ? `, and ${extra}` : ''}.`;
}
