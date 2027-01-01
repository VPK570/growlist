/** Something that walks on the ground, seen from above. `heading` 0 looks along +z. */
export interface Walker { x: number; z: number; heading: number }

/** The shortest way round from one heading to another, between -PI and PI. */
export const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * One frame of walking to a place and then facing `face`. It never moves further than `speed * dt`
 * and never turns faster than `turn * dt`, so nothing can jump. Something heavy sets `pivot`: it turns first and then goes.
 * Returns how far there is still to go.
 */
export function steer(w: Walker, to: Walker, dt: number, speed: number, turn: number, pivot = false): number {
  const dx = to.x - w.x, dz = to.z - w.z, d = Math.hypot(dx, dz), near = d < 0.05;
  const off = turnTo(w.heading, near ? to.heading : Math.atan2(dx, dz)), t = Math.min(Math.abs(off), turn * dt);
  w.heading += Math.sign(off) * t;
  if (near) { w.x = to.x; w.z = to.z; return 0; }
  const k = pivot ? Math.max(0, Math.cos(Math.abs(off) - t)) ** 2 : 1, step = Math.min(d, speed * k * dt);
  w.x += (dx / d) * step; w.z += (dz / d) * step;
  return d - step;
}

/** Moves a number towards another by at most `step`. */
export const toward = (from: number, to: number, step: number) => (Math.abs(to - from) <= step ? to : from + Math.sign(to - from) * step);
