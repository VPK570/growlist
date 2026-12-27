import { describe, expect, it } from 'vitest';
import { placeOf, placesOn } from './places';
import { twoLines } from './sign';
import { RICE } from '../engine/plan';

describe('places to focus', () => {
  const ids = (...a: Parameters<typeof placesOn>) => placesOn(...a).map((p) => p.id);
  it('leaves out the well until it is dug', () => { expect(ids([], false)).toEqual(['banyan', 'pond', 'thinnai']); expect(ids([], true)).toContain('well'); });
  it('adds what was bought', () => { expect(ids(['swing', 'land'], false)).toEqual(['banyan', 'pond', 'thinnai', 'swing', 'mango']); });
  it('still knows the well for a session that is already running there', () => { expect(placeOf('well').name).toBe('At the well'); });
});

it('splits every job on the signboard into short lines without losing a word', () => {
  for (const j of RICE) { const l = twoLines(j.short); expect(l.join(' ')).toBe(j.short); expect(l.length).toBeLessThan(3); expect(Math.max(...l.map((x) => x.length))).toBeLessThan(15); }
});
