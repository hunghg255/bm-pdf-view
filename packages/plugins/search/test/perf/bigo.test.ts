/**
 * Scaling of a search's state as its hits stream in. Skipped in the normal
 * test run; `BIGO=1 pnpm vitest run test/perf --silent=false` prints the medians.
 */
import { toPageRef } from '@bm-pdf-view/core';
import { describe, expect, it } from 'vitest';

import type { SearchHit } from '../../src/contract';
import { appendHits, initialSearchModel, pagesWithHits, startSession } from '../../src/model';

const median = (samples: number[]): number => samples.sort((a, b) => a - b)[samples.length >> 1]!;

/** The hits of one engine slice: at most 256 matches, a page's matches never split. */
const slices = (hits: number, perPage: number): SearchHit[][] => {
  const out: SearchHit[][] = [];
  let slice: SearchHit[] = [];
  for (let i = 0; i < hits; i++) {
    const page = Math.floor(i / perPage);
    slice.push({
      page: toPageRef(1000 + page),
      pageIndex: page,
      start: i,
      count: 4,
      segments: [],
    } as unknown as SearchHit);
    if (slice.length >= 256 && (i + 1) % perPage === 0) {
      out.push(slice);
      slice = [];
    }
  }
  if (slice.length) out.push(slice);
  return out;
};

describe.skipIf(!process.env['BIGO'])('search scaling', () => {
  for (const [hits, perPage] of [
    [5_000, 5],
    [50_000, 5],
    [50_000, 500],
    [200_000, 20],
  ] as const) {
    it(`${hits} hits, ${perPage} a page`, () => {
      const input = slices(hits, perPage);
      const samples: number[] = [];
      let state = initialSearchModel();
      for (let run = 0; run < 5; run++) {
        const start = performance.now();
        state = startSession(state, { text: 'x' }, 'op');
        for (const slice of input) {
          state = appendHits(state, slice, { pagesSearched: 1, pageCount: 1 });
        }
        samples.push(performance.now() - start);
      }
      expect(state.hits.length).toBe(hits);
      // One read of the pages with hits, over a document of 10,000 pages: what each read cost
      // before the controller kept it per set of hits.
      const pages = Array.from({ length: 10_000 }, (_, i) => ({ ref: toPageRef(1000 + i) }));
      const reads: number[] = [];
      for (let run = 0; run < 21; run++) {
        const start = performance.now();
        pagesWithHits(state, pages);
        reads.push(performance.now() - start);
      }
      console.log(
        `[bigo] search H=${hits} (${perPage}/page, ${input.length} slices): ` +
          `whole search ${median(samples).toFixed(1)} ms; ` +
          `pages with hits (10,000 pages) ${median(reads).toFixed(3)} ms a read`,
      );
    }, 300_000);
  }
});
