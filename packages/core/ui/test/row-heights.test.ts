import { describe, expect, it } from 'vitest';

import { createRowHeights } from '../src/row-heights';

/** The same reads, summed the slow way. */
function naive(heights: number[]) {
  const offsetOf = (index: number) => heights.slice(0, index).reduce((sum, h) => sum + h, 0);
  const indexAt = (offset: number) => {
    let index = 0;
    while (index + 1 < heights.length && offsetOf(index + 1) <= offset) index++;
    return index;
  };
  return { offsetOf, indexAt };
}

describe('createRowHeights', () => {
  it('starts each row at its estimate', () => {
    const rows = createRowHeights(5, (index) => (index + 1) * 10);
    expect(rows.count).toBe(5);
    expect([0, 1, 2, 3, 4, 5].map(rows.offsetOf)).toEqual([0, 10, 30, 60, 100, 150]);
    expect(rows.total()).toBe(150);
    expect(rows.heightOf(2)).toBe(30);
  });

  it('finds the row at an offset: the last that starts at or before it', () => {
    const rows = createRowHeights(4, () => 20);
    expect(rows.indexAt(-5)).toBe(0);
    expect(rows.indexAt(0)).toBe(0);
    expect(rows.indexAt(19.9)).toBe(0);
    expect(rows.indexAt(20)).toBe(1);
    expect(rows.indexAt(79)).toBe(3);
    expect(rows.indexAt(1000)).toBe(3);
  });

  it('takes measured heights and reports whether one changed', () => {
    const rows = createRowHeights(3, () => 10);
    expect(rows.set(1, 10)).toBe(false);
    expect(rows.set(1, 25)).toBe(true);
    expect(rows.offsetOf(2)).toBe(35);
    expect(rows.total()).toBe(45);
    expect(rows.set(5, 1)).toBe(false);
  });

  it('agrees with summing every height, through random updates', () => {
    let seed = 7;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (const count of [1, 2, 3, 7, 8, 9, 64, 100]) {
      const heights = Array.from({ length: count }, () => Math.round(random() * 50));
      const rows = createRowHeights(count, (index) => heights[index]!);
      for (let step = 0; step < 50; step++) {
        const index = Math.floor(random() * count);
        heights[index] = Math.round(random() * 80);
        rows.set(index, heights[index]!);
        const slow = naive(heights);
        for (let at = 0; at <= count; at++) expect(rows.offsetOf(at)).toBe(slow.offsetOf(at));
        const offset = random() * (slow.offsetOf(count) + 10);
        expect(rows.indexAt(offset)).toBe(slow.indexAt(offset));
      }
    }
  });

  it('is empty without rows', () => {
    const rows = createRowHeights(0, () => 10);
    expect(rows.total()).toBe(0);
    expect(rows.indexAt(10)).toBe(0);
  });
});
