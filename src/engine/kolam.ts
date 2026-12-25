/**
 * Sikku kolam generator. Dots (pulli) sit on a grid; between two neighbouring
 * dots the line either crosses or turns back around the dot. Choosing those
 * crossings with fourfold symmetry and following the strand gives a true kolam:
 * closed loops that go around every dot without touching one.
 */
export interface Kolam { dots: [number, number][]; strands: [number, number][][]; seed: number }

export function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Sides: 0 = E, 1 = N, 2 = W, 3 = S
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const opp = (s: number) => (s + 2) % 4;
interface Form { k: number; inside: (i: number, j: number) => boolean; turn?: boolean }
const A = Math.abs;
/** Dot layouts: diamond, square, octagon, cross, star and ring. */
const FORMS: Form[] = [
  { k: 3, inside: (i, j) => A(i) + A(j) <= 3 },
  { k: 2, inside: (i, j) => A(i) <= 2 && A(j) <= 2 },
  { k: 2, inside: (i, j) => A(i) <= 2 && A(j) <= 2, turn: true },
  { k: 3, inside: (i, j) => Math.max(A(i), A(j)) <= 3 && A(i) + A(j) <= 4 },
  { k: 3, inside: (i, j) => Math.min(A(i), A(j)) <= 1 && Math.max(A(i), A(j)) <= 3 },
  { k: 4, inside: (i, j) => A(i) + A(j) <= 4 && (Math.min(A(i), A(j)) > 0 || Math.max(A(i), A(j)) <= 3) },
  { k: 4, inside: (i, j) => (A(i) <= 1 && A(j) <= 1) || (i === 0 && A(j) <= 4) || (j === 0 && A(i) <= 4) || (A(i) === A(j) && A(i) <= 2) || (A(i) + A(j) === 3) },
  { k: 3, inside: (i, j) => (i !== 0 || j !== 0) && Math.max(A(i), A(j)) <= 3 && A(i) + A(j) <= 4 },
];
const cache = new Map<number, Kolam>();

export function kolam(seed: number): Kolam {
  const hit = cache.get(seed);
  if (hit) return hit;
  const rand = rng(seed);
  const form = FORMS[(seed * 3) % FORMS.length];
  const { k, inside } = form;
  // Mirror symmetry looks still, turning symmetry looks like it spins. Both are traditional.
  const mirror = rand() < 0.4;

  let best: { loops: [number, number][][]; score: number } | null = null;
  for (let tryN = 0; tryN < 60; tryN++) {
    const p = 0.4 + rand() * 0.38;
    const gates = new Map<string, boolean>();
    const open = (i: number, j: number, side: number) => {
      if (!inside(i, j) || !inside(i + DX[side], j + DY[side])) return false;
      let mx = 2 * i + DX[side], my = 2 * j + DY[side];
      if (mirror) { mx = Math.abs(mx); my = Math.abs(my); if (mx % 2 === 0) [mx, my] = [my, mx]; }
      else while (!(mx > 0 && my >= 0)) [mx, my] = [my, -mx];
      const key = `${mx},${my}`;
      if (!gates.has(key)) gates.set(key, rand() < p);
      return gates.get(key)!;
    };
    let lonely = 0;
    const seen = new Set<string>();
    const loops: [number, number][][] = [];
    for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {
      if (!inside(i, j)) continue;
      if (![0, 1, 2, 3].some((s) => open(i, j, s))) lonely++;
      for (let q = 0; q < 4; q++) {
        if (seen.has(`${i},${j},${q}`)) continue;
        const pts: [number, number][] = [];
        let ci = i, cj = j, from = q, to = (q + 1) % 4;
        for (let guard = 0; guard < 4000; guard++) {
          const quad = (from + 1) % 4 === to ? from : to;
          const id = `${ci},${cj},${quad}`;
          if (seen.has(id)) break;
          seen.add(id);
          curve(pts, ci, cj, from, to, open(ci, cj, from), open(ci, cj, to));
          const nextTo = opp(from);
          if (open(ci, cj, to)) { ci += DX[to]; cj += DY[to]; from = opp(to); } else from = to;
          to = nextTo;
        }
        pts.push(pts[0]);
        loops.push(pts);
      }
    }
    const score = Math.max(0, loops.length - 10) + lonely * 3;
    if (!best || score < best.score) best = { loops, score };
    if (score === 0) break;
  }

  let far = 0;
  for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) if (inside(i, j)) far = Math.max(far, Math.hypot(i, j));
  const ext = far + 0.5;
  const turn = form.turn ? Math.PI / 4 : 0;
  const c = Math.cos(turn) / ext;
  const s = Math.sin(turn) / ext;
  const map = ([x, y]: [number, number]): [number, number] => [x * c - y * s, x * s + y * c];
  const dots: [number, number][] = [];
  for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) if (inside(i, j)) dots.push(map([i, j]));
  const strands = best!.loops.map((l) => l.map(map)).sort((a, b) => b.length - a.length);
  const out = { dots, strands, seed };
  cache.set(seed, out);
  return out;
}

function curve(out: [number, number][], ci: number, cj: number, a: number, b: number, openA: boolean, openB: boolean) {
  const R = 0.37;
  const ra = openA ? 0.5 : R;
  const rb = openB ? 0.5 : R;
  const ax = DX[a] * ra, ay = DY[a] * ra, bx = DX[b] * rb, by = DY[b] * rb;
  const d = Math.SQRT1_2;
  // Heading on leaving a and on reaching b
  const tax = openA ? (DX[b] - DX[a]) * d : DX[b], tay = openA ? (DY[b] - DY[a]) * d : DY[b];
  const tbx = openB ? (DX[b] - DX[a]) * d : -DX[a], tby = openB ? (DY[b] - DY[a]) * d : -DY[a];
  const ha = openA && openB ? 0.2 : openA ? 0.26 : R * 0.6;
  const hb = openA && openB ? 0.2 : openB ? 0.26 : R * 0.6;
  const n = 7;
  for (let i = 0; i < n; i++) {
    const t = i / n, u = 1 - t;
    const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
    out.push([
      ci + w0 * ax + w1 * (ax + tax * ha) + w2 * (bx - tbx * hb) + w3 * bx,
      cj + w0 * ay + w1 * (ay + tay * ha) + w2 * (by - tby * hb) + w3 * by,
    ]);
  }
}

/** Strand lengths as fractions of the whole, so progress can be drawn across several loops. */
export function strandSpans(k: Kolam): { start: number; end: number }[] {
  const len = k.strands.map((s) => { let l = 0; for (let i = 1; i < s.length; i++) l += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); return l; });
  const total = len.reduce((a, b) => a + b, 0);
  let acc = 0;
  return len.map((l) => { const start = acc / total; acc += l; return { start, end: acc / total }; });
}
