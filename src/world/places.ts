import type { PlaceId } from '../engine/focus';
import type { ShopId } from '../engine/types';
import { BANYAN, HOUSE, LAND, POND, WELL, groundY } from './map';
import type { Pose } from './rigs';

export type { PlaceId } from '../engine/focus';
/** A place to focus: where the farmer sits, which way they face, and where the camera goes. */
export interface Place {
  id: PlaceId; name: string; short: string; line: string;
  at: [number, number, number]; face: number; pose: Pose; az: number; el: number; dist: number;
  /** The shop item that puts this place on the farm. Until then there is nothing there to sit on. */
  needs?: ShopId;
  /** Only once the well is dug. */
  well?: true;
}
const by = (x: number, z: number) => groundY(x, z);
export const PLACES: Place[] = [
  { id: 'banyan', name: 'Under the banyan', short: 'Banyan', line: 'Shade and rustling leaves', at: [BANYAN[0] + 1.55, by(BANYAN[0], BANYAN[1]) + 0.55, BANYAN[1] + 1.25], face: 0.75, pose: 'write', az: 0.95, el: 0.16, dist: 7 },
  { id: 'pond', name: 'By the lotus pond', short: 'Lotus pond', line: 'Slow water and the edge of the sky', at: [POND.x - 2.4, 0.12, POND.z - POND.rz - 0.15], face: 0.3, pose: 'write', az: 0.62, el: 0.15, dist: 7.6 },
  { id: 'thinnai', name: 'On the thinnai', short: 'Thinnai', line: 'The front bench, with Paatti nearby', at: [HOUSE[0] + 2.4, 1.14, HOUSE[1] + 3.0], face: 0, pose: 'write', az: 0.36, el: 0.1, dist: 6.6 },
  { id: 'well', name: 'At the well', short: 'Well', line: 'Birdsong and a creaking rope', at: [WELL[0] - 2.7, 0.16, WELL[1] + 1.5], face: -0.5, pose: 'write', az: -0.55, el: 0.17, dist: 7.2, well: true },
  { id: 'swing', name: 'On the banyan swing', short: 'Swing', line: 'Back and forth, with a board on your lap', at: [BANYAN[0] + 3.3, 1.2, BANYAN[1] + 1.2], face: 0.9, pose: 'lap', az: 1.0, el: 0.12, dist: 6.6, needs: 'swing' },
  { id: 'mango', name: 'In the mango grove', short: 'Mango grove', line: 'Your own quiet island', at: [LAND.x + 0.8, by(LAND.x + 0.8, LAND.z) + 0.05, LAND.z + 0.4], face: -0.9, pose: 'write', az: -0.8, el: 0.16, dist: 5.2, needs: 'land' },
];
/** The places that are on this farm now. */
export const placesOn = (owned: ShopId[], well: boolean) => PLACES.filter((p) => (!p.needs || owned.includes(p.needs)) && (!p.well || well));
export const placeOf = (id: PlaceId) => PLACES.find((p) => p.id === id)!;
