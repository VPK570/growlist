export interface Pin { x: number; y: number }
export interface Area { l: number; t: number; r: number; b: number }

/**
 * Places a label of size `w` by `h` above each point, then pushes labels apart
 * until none overlap and all are inside the area. Labels also keep off the points
 * where there is room. Returns their centres.
 */
export function spread(points: Pin[], w: number, h: number, area: Area, gap = 6): Pin[] {
  const keep = (p: Pin) => { p.x = Math.max(area.l + w / 2, Math.min(area.r - w / 2, p.x)); p.y = Math.max(area.t + h / 2, Math.min(area.b - h / 2, p.y)); };
  const out = points.map((p) => ({ x: p.x, y: p.y - h * 0.9 })); out.forEach(keep);
  for (let n = 0; n < 400; n++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j], dx = b.x - a.x, dy = b.y - a.y, ox = w + gap - Math.abs(dx), oy = h + gap - Math.abs(dy);
      if (ox <= 0.5 || oy <= 0.5) continue;
      moved = true;
      // Apart along the shorter way, or up and down when there is no room beside each other. After a while
      // only up and down, which always settles
      if (n < 150 && ox / w < oy / h && area.r - area.l > 2 * w + gap) { const s = (dx < 0 ? -1 : 1) * ox * 0.52; a.x -= s; b.x += s; } else { const s = (dy < 0 ? -1 : 1) * oy * 0.52; a.y -= s; b.y += s; }
      keep(a); keep(b);
    }
    if (n < 150) for (const a of out) for (const q of points) {
      const dx = a.x - q.x, dy = a.y - q.y, ox = w / 2 + 10 - Math.abs(dx), oy = h / 2 + 10 - Math.abs(dy);
      if (ox <= 0.5 || oy <= 0.5) continue;
      moved = true; if (ox < oy) a.x += (dx < 0 ? -1 : 1) * ox; else a.y += (dy < 0 ? -1 : 1) * oy;
      keep(a);
    }
    if (!moved) break;
  }
  return out;
}
