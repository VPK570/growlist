import { describe, expect, it } from 'vitest';
import { steer, toward, turnTo, type Walker } from './walk';

const run = (w: Walker, to: Walker, pivot: boolean, speed = 4, turn = 2.4, dt = 1 / 30) => {
  let n = 0, far = 0, spun = 0;
  for (; n < 2000; n++) { const { x, z, heading } = w, left = steer(w, to, dt, speed, turn, pivot); far = Math.max(far, Math.hypot(w.x - x, w.z - z)); spun = Math.max(spun, Math.abs(w.heading - heading)); if (!left && Math.abs(turnTo(w.heading, to.heading)) < 1e-6) break; }
  return { seconds: n * dt, far, spun };
};
describe('walking', () => {
  for (const pivot of [false, true]) for (const a of [0, 1, 2, 3, 4, 5, 6]) it(`gets there without a jump, ${pivot ? 'turning first' : 'on foot'}, from ${a}`, () => {
    const w = { x: 0, z: 0, heading: a }, to = { x: 6, z: -8, heading: 1.5 }, r = run(w, to, pivot);
    expect(w.x).toBeCloseTo(6); expect(w.z).toBeCloseTo(-8); expect(r.seconds).toBeLessThan(6);
    expect(r.far).toBeLessThanOrEqual(4 / 30 + 0.05); expect(r.spun).toBeLessThanOrEqual(2.4 / 30 + 1e-9);
  });
  it('turns something heavy round before it goes back', () => { const w = { x: 0, z: 0, heading: 0 }; steer(w, { x: 0, z: -5, heading: 0 }, 0.05, 4, 2.4, true); expect(Math.hypot(w.x, w.z)).toBeLessThan(0.001); expect(w.heading).not.toBe(0); });
  it('takes the short way round', () => { expect(turnTo(3, -3)).toBeCloseTo(Math.PI * 2 - 6); expect(turnTo(0.2, 0.5)).toBeCloseTo(0.3); });
});
describe('work that moves at a set pace', () => {
  it('goes up and down and stops on the number', () => { expect(toward(0, 1, 0.2)).toBeCloseTo(0.2); expect(toward(1, 0, 0.2)).toBeCloseTo(0.8); expect(toward(0.95, 1, 0.2)).toBe(1); expect(toward(0.3, 0.3, 0)).toBe(0.3); });
});
