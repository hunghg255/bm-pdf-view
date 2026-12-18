/**
 * Scaling of the kernel's page lookup, which every layer, read and search hit
 * goes through. Skipped in the normal test run; `BIGO=1 pnpm vitest run
 * test/perf --silent=false` prints the medians.
 */
import { toPageRef } from '@bm-pdf-view/engine-core/runtime';
import { describe, expect, it } from 'vitest';

import { findPage } from '../../src/page-of';
import type { PageInfo } from '../../src/types';

const median = (samples: number[]): number => samples.sort((a, b) => a - b)[samples.length >> 1]!;

describe.skipIf(!process.env['BIGO'])('page lookup scaling', () => {
  for (const pages of [100, 1_000, 10_000]) {
    it(`${pages} pages`, () => {
      const list = Array.from(
        { length: pages },
        (_, index) => ({ index, ref: toPageRef(5000 + index * 3) }) as unknown as PageInfo,
      );
      const refs = list.map((page) => toPageRef(page.ref.objectNumber));
      // A search slice's hits, or the layers of a scroll: lookups spread over the document.
      const lookups = 10_000;
      const samples: number[] = [];
      for (let run = 0; run < 7; run++) {
        const start = performance.now();
        for (let i = 0; i < lookups; i++) findPage(list, refs[(i * 7919) % pages]!);
        samples.push(performance.now() - start);
      }
      expect(findPage(list, refs[pages - 1]!)).toBe(list[pages - 1]);
      console.log(
        `[bigo] findPage over ${pages} pages: ${((median(samples) * 1000) / lookups).toFixed(3)} µs a lookup`,
      );
    });
  }
});
