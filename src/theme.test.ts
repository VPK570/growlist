import { describe, expect, it } from 'vitest';
import { skyAt } from './world/sky';

// Tests get style sheets as empty files, so this one is read from disk.
const { readFileSync } = (globalThis as any).process.getBuiltinModule('node:fs');
const css: string = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');

/** Reads the variables of one block, following `var()` to the colour behind it. */
const block = (selector: string) => Object.fromEntries([...css.slice(css.indexOf(`${selector} {`), css.indexOf('\n}', css.indexOf(`${selector} {`))).matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const dark = block(':root'), light = { ...dark, ...block(":root[data-theme='light']") };
const hex = (vars: Record<string, string>, name: string): string => { const v = vars[name] ?? '', to = v.match(/^var\(--([\w-]+)\)$/); return to ? hex(vars, to[1]) : v; };
const lum = (h: string) => { expect(h).toMatch(/^#[0-9a-f]{6}$/); const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** Every pair the styles put together: what is in front, then all it can lie on. */
const TEXT: [string, string[]][] = [
  ['ink', ['panel', 'panel-2', 'hover', 'hibiscus-bg', 'bar']], ['soft', ['panel', 'panel-2', 'hover']], ['accent-text', ['panel']], ['hibiscus', ['panel', 'hibiscus-bg']], ['rice', ['panel']],
  ['leaf-ink', ['leaf', 'leaf-edge', 'paper']], ['leaf-soft', ['leaf', 'leaf-edge']], ['goal-ink', ['goal']], ['main-ink', ['main', 'main-hover']], ['on-ink', ['on']], ['on-soft', ['on']], ['bad-ink', ['bad']], ['sand', ['grown', 'board', 'maroon', 'leaf-ink']],
];
const SHAPES: [string, string[]][] = [
  ['edge', ['panel', 'panel-2']], ['turmeric', ['panel', 'panel-2']], ['icon', ['panel', 'panel-2', 'hover']], ['rice', ['panel', 'panel-2']], ['kolam', ['panel']], ['half', ['panel']], ['flame', ['panel']], ['leaf-line', ['leaf']], ['maroon', ['leaf']], ['grown', ['leaf']], ['sand', ['grown']], ['on', ['panel', 'panel-2']],
];
describe.each([['dark', dark], ['light', light]])('the %s theme', (_, vars) => {
  it.each(TEXT.flatMap(([a, on]) => on.map((b) => [a, b])))('text: %s on %s', (a, b) => { expect(contrast(hex(vars, a), hex(vars, b))).toBeGreaterThanOrEqual(4.5); });
  it.each(SHAPES.flatMap(([a, on]) => on.map((b) => [a, b])))('outlines and icons: %s on %s', (a, b) => { expect(contrast(hex(vars, a), hex(vars, b))).toBeGreaterThanOrEqual(3); });
});
it('uses the agreed palette and names no colour outside the variables', () => {
  expect(['maroon', 'terracotta', 'wood', 'green', 'brass'].map((n) => dark[n])).toEqual(['#862f25', '#a55234', '#533126', '#3f5b36', '#b89564']);
  const rules = css.slice(css.indexOf('*, *::before')).replace(/mask: [^;]+;/g, ''); expect(rules.match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/gi)).toBeNull();
  const used = new Set([...css.matchAll(/var\(--([\w-]+)/g)].map((m) => m[1])); for (const n of used) if (!['cut', 'ph'].includes(n)) expect(dark).toHaveProperty(n);
});

describe('the sky', () => {
  it('follows the clock', () => {
    expect(skyAt(3)).toEqual({ day: 0, night: 1 }); expect(skyAt(6)).toEqual({ day: 0, night: 0 }); expect(skyAt(12)).toEqual({ day: 0.5, night: 0 }); expect(skyAt(18.5)).toEqual({ day: 1, night: 0 }); expect(skyAt(22)).toEqual({ day: 1, night: 1 });
  });
  it('never jumps', () => { for (let h = 0; h < 24; h += 0.05) { const a = skyAt(h), b = skyAt(h + 0.05); expect(Math.abs(a.night - b.night)).toBeLessThan(0.06); if (h > 0.05 && h < 23.9) expect(Math.abs(a.day - b.day)).toBeLessThan(0.02); } });
});
