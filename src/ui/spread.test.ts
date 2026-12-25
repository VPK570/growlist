import { expect, it } from 'vitest';
import { spread } from './spread';

const area = { l: 8, t: 64, r: 352, b: 460 };
it.each([
  ['far apart', [{ x: 60, y: 120 }, { x: 300, y: 400 }]],
  ['crowded', [{ x: 100, y: 200 }, { x: 110, y: 205 }, { x: 120, y: 210 }, { x: 130, y: 200 }, { x: 105, y: 220 }, { x: 115, y: 190 }]],
  ['all on one point', Array.from({ length: 6 }, () => ({ x: 180, y: 250 }))],
  ['off the edge', [{ x: -40, y: 10 }, { x: 500, y: 900 }, { x: 500, y: 890 }]],
])('labels never cover each other: %s', (_, points) => {
  const out = spread(points, 112, 44, area);
  for (const [i, a] of out.entries()) {
    expect(a.x - 56).toBeGreaterThanOrEqual(area.l); expect(a.x + 56).toBeLessThanOrEqual(area.r); expect(a.y - 22).toBeGreaterThanOrEqual(area.t); expect(a.y + 22).toBeLessThanOrEqual(area.b);
    for (const b of out.slice(i + 1)) expect(Math.abs(a.x - b.x) >= 112 || Math.abs(a.y - b.y) >= 44).toBe(true);
  }
});
