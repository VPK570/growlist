import { Batch, cyl, rbox, sph } from './geo';

/** The low sloping desk people sit on the floor to write at. The farmer sits at 0, 0 and faces +z. `lap` leaves out the legs, for the swing. */
export function buildDesk(lap = false) {
  const b = new Batch(), y = lap ? 0.3 : 0.42, z = lap ? 0.56 : 0.72, slope = lap ? 0.12 : 0.2, w = lap ? 0.78 : 1.06, d = lap ? 0.44 : 0.54;
  const top = (x: number, up: number, k: number): [number, number, number] => [x, y + up + Math.sin(slope) * k, z + Math.cos(slope) * k];
  b.add(rbox(w, 0.05, d, 0.02), '#a8683a', { at: [0, y, z], rot: [-slope, 0, 0] });
  b.add(rbox(w, 0.05, 0.03, 0.01), '#7b4a28', { at: top(0, 0.03, -d / 2 + 0.015), rot: [-slope, 0, 0] });
  if (!lap) {
    for (const s of [-1, 1]) { b.add(rbox(0.05, 0.4, 0.42, 0.015), '#8a5530', { at: [s * (w / 2 - 0.08), 0.2, z] }); }
    b.add(rbox(w - 0.14, 0.06, 0.04, 0.01), '#7b4a28', { at: [0, 0.16, z + 0.16] });
    b.add(cyl(0.05, 0.06, 0.09, 12), '#2d4a6b', { at: top(0.4, 0.07, 0.14) }); b.add(sph(0.035, 8, 6), '#d9a441', { at: top(0.4, 0.12, 0.14) });
  }
  // An open notebook with a few lines already written
  for (const s of [-1, 1]) b.add(rbox(0.23, 0.022, 0.3, 0.008), '#fff6df', { at: top(s * 0.117, 0.036, -0.05), rot: [-slope, 0, s * 0.04] });
  b.add(rbox(0.012, 0.024, 0.3, 0.004), '#b3193a', { at: top(0, 0.036, -0.05), rot: [-slope, 0, 0] });
  for (const s of [-1, 1]) for (let i = 0; i < (s < 0 ? 5 : 3); i++) b.add(rbox(0.16 - (i % 3) * 0.02, 0.004, 0.008, 0.001), '#48604d', { at: top(s * 0.12, 0.052, 0.05 - i * 0.045), rot: [-slope, 0, 0] });
  return b;
}
