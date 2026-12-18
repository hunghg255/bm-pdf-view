/**
 * The heights of a long list's rows, for drawing only the rows in view when rows are not all one
 * height: each row starts at an estimate and takes its measured height once drawn.
 *
 * A Fenwick (binary indexed) tree over the heights: where a row starts, which row is at a
 * scroll offset, and a row's new height are each O(log n), so a list of 100,000 rows measures
 * and scrolls without summing every height above the view again.
 */
export interface RowHeights {
  /** How many rows. */
  readonly count: number;
  /** The height of row `index`: its measured height, else its estimate. */
  heightOf(index: number): number;
  /** Where row `index` starts: the heights of the rows before it. `offsetOf(count)` is the total. */
  offsetOf(index: number): number;
  /** The total height. */
  total(): number;
  /** The row at `offset`: the last row that starts at or before it, clamped to the rows. */
  indexAt(offset: number): number;
  /** Set row `index`'s height; whether it changed. */
  set(index: number, height: number): boolean;
}

export function createRowHeights(count: number, estimate: (index: number) => number): RowHeights {
  const size = Math.max(0, Math.floor(count));
  const heights = new Float64Array(size);
  // tree[i] (1-based) holds the sum of heights over (i - lowbit(i), i].
  const tree = new Float64Array(size + 1);
  for (let index = 0; index < size; index++) {
    const height = Math.max(0, estimate(index));
    heights[index] = height;
    tree[index + 1] += height;
    const parent = index + 1 + ((index + 1) & -(index + 1));
    if (parent <= size) tree[parent] += tree[index + 1];
  }
  // The highest power of two not above the size: where the descent of `indexAt` starts.
  let topBit = 1;
  while (topBit * 2 <= size) topBit *= 2;

  const offsetOf = (index: number): number => {
    let sum = 0;
    for (let at = Math.min(Math.max(0, Math.floor(index)), size); at > 0; at -= at & -at) {
      sum += tree[at]!;
    }
    return sum;
  };

  return {
    count: size,
    heightOf: (index) => heights[index] ?? 0,
    offsetOf,
    total: () => offsetOf(size),
    indexAt(offset) {
      if (size === 0) return 0;
      // Descend the tree: the largest prefix whose sum is at most `offset` ends just before the row.
      let at = 0;
      let rest = offset;
      for (let bit = topBit; bit > 0; bit >>= 1) {
        const next = at + bit;
        if (next <= size && tree[next]! <= rest) {
          at = next;
          rest -= tree[next]!;
        }
      }
      return Math.min(at, size - 1);
    },
    set(index, height) {
      if (index < 0 || index >= size) return false;
      const next = Math.max(0, height);
      const delta = next - heights[index]!;
      if (delta === 0) return false;
      heights[index] = next;
      for (let at = index + 1; at <= size; at += at & -at) tree[at] += delta;
      return true;
    },
  };
}
