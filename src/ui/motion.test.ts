import { describe, expect, it } from 'vitest';
import { between, listChanges } from './motion';

describe('lists', () => {
  it('finds what came and what went', () => { expect(listChanges(['a', 'b'], ['b', 'c'])).toEqual({ added: ['c'], removed: ['a'] }); expect(listChanges(['a', 'b'], ['b', 'a'])).toEqual({ added: [], removed: [] }); });
  it('has no motion when the whole list is another one', () => { expect(listChanges(['a', 'b', 'c'], ['d', 'e'])).toEqual({ added: [], removed: [] }); });
});
describe('counting', () => {
  it('starts and ends on the real numbers, up and down', () => { for (const [a, b] of [[100, 110], [110, 100], [0, 1500], [7, 7]]) { expect(between(a, b, 0)).toBe(a); expect(between(a, b, 1)).toBe(b); expect(between(a, b, 1.4)).toBe(b); } });
  it('only shows whole numbers and never goes past the end', () => { let last = 100; for (let k = 0; k <= 1; k += 0.05) { const n = between(100, 115, k); expect(Number.isInteger(n)).toBe(true); expect(n).toBeGreaterThanOrEqual(last); expect(n).toBeLessThanOrEqual(115); last = n; } });
});
