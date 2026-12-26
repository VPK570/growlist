import type { CropDay, CropDay as D } from './types';

const r = (day: number, short: string, job: string, type: D['type'], site: D['site'], action: D['action'], result: string): CropDay =>
  ({ day, short, job, type, site, action, result });

/** 30-day rice plan. The crop is fed every 6th day until day 24. */
export const RICE: CropDay[] = [
  r(1, 'Plough the land', 'Plough the land', 'milestone', 'field', 'plough', 'The dry ground is turned into long furrows.'),
  r(2, 'Sow the nursery', 'Sow seeds in the nursery bed', 'milestone', 'nursery', 'sow', 'Seeds are down in the nursery bed.'),
  r(3, 'Dig the well', 'Dig the well', 'milestone', 'well', 'dig', 'The well is dug. The field can be watered now.'),
  r(4, 'Build the bunds', 'Build bunds and the water channel', 'care', 'bunds', 'build', 'Bunds stand on all four sides, with a channel from the well.'),
  r(5, 'Flood the field', 'Flood and puddle the field', 'water', 'field', 'water', 'The field is wet and muddy.'),
  r(6, 'Level and feed the soil', 'Level the field, first fertilizer', 'fertilizer', 'field', 'level', 'The soil is smooth, dark and fed.'),
  r(7, 'Transplant the seedlings', 'Transplant the seedlings', 'milestone', 'field', 'transplant', 'The seedlings stand in rows.'),
  r(8, 'Water the field', 'Water the field', 'water', 'well', 'water', 'The seedlings have straightened up.'),
  r(9, 'Pull the weeds', 'First weeding', 'care', 'field', 'weed', 'The rows are clear of weeds.'),
  r(10, 'Check for pests', 'Pest check', 'care', 'field', 'inspect', 'Every row has been looked over.'),
  r(11, 'Water the field', 'Water the field', 'water', 'well', 'water', 'The clumps are thicker.'),
  r(12, 'Feed the shoots', 'Second fertilizer', 'fertilizer', 'field', 'spread', 'The plants are sending out side shoots.'),
  r(13, 'Repair the bunds', 'Repair the bunds', 'care', 'bunds', 'build', 'The bunds hold water again.'),
  r(14, 'Water the field', 'Water the field', 'water', 'well', 'water', 'The plants are taller.'),
  r(15, 'Weed again', 'Second weeding', 'care', 'field', 'weed', 'Clean rows, and half the season is done.'),
  r(16, 'Set pest traps', 'Set up pest traps', 'care', 'field', 'trap', 'Traps are standing in the field.'),
  r(17, 'Water the field', 'Water the field', 'water', 'well', 'water', 'The field is full and green.'),
  r(18, 'Feed the stems', 'Third fertilizer', 'fertilizer', 'field', 'spread', 'The stems are swelling.'),
  r(19, 'Remove sick leaves', 'Remove diseased leaves', 'care', 'field', 'inspect', 'Only healthy leaves are left.'),
  r(20, 'Water the field', 'Water the field', 'water', 'well', 'water', 'The first ears have appeared.'),
  r(21, 'Put up a scarecrow', 'Put up a scarecrow', 'care', 'field', 'scarecrow', 'The scarecrow is up and the birds have left.'),
  r(22, 'Protect the flowers', 'Protect the flowers', 'care', 'field', 'inspect', 'The field is in flower.'),
  r(23, 'Water the field', 'Water the field', 'water', 'well', 'water', 'The grains are starting to fill.'),
  r(24, 'Last fertilizer', 'Last fertilizer', 'fertilizer', 'field', 'spread', 'The grains are filling well.'),
  r(25, 'Check the grain', 'Pest check on the grain', 'care', 'field', 'inspect', 'The grains are getting heavy.'),
  r(26, 'Last watering', 'Last watering', 'water', 'well', 'water', 'The ears are bending down.'),
  r(27, 'Drain the field', 'Drain the field', 'care', 'bunds', 'drain', 'The water is out and the field is drying.'),
  r(28, 'Scare the birds', 'Scare the birds away', 'care', 'field', 'scare', 'The crop has turned gold.'),
  r(29, 'Ready the floor', 'Prepare the threshing floor', 'care', 'floor', 'sweep', 'The threshing floor is swept and ready.'),
  r(30, 'Harvest', 'Cut, thresh and sell', 'milestone', 'field', 'harvest', 'The rice is cut, threshed and in sacks.'),
];

export const PLANS = { rice: RICE };
export const SEASON_DAYS = 30;
export const LAST_WAIT_DAY = 33;
export const FERTILIZER_DAYS = RICE.filter((d) => d.type === 'fertilizer').map((d) => d.day);
export const PLANT_DAY = RICE.find((d) => d.action === 'transplant')!.day;
export const jobFor = (day: number): CropDay => RICE[Math.min(day, SEASON_DAYS) - 1];
