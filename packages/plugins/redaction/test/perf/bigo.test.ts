/**
 * Scaling of the pending-redaction count, which the redaction state reads on
 * every store change. Skipped in the normal test run; `BIGO=1 pnpm vitest run
 * test/perf --silent=false` prints the medians.
 */
import { toPageRef } from '@bm-pdf-view/core';
import type { Annotation } from '@bm-pdf-view/engine-core';
import { describe, expect, it } from 'vitest';

import { createPendingReads } from '../../src/read/pending';

const median = (samples: number[]): number => samples.sort((a, b) => a - b)[samples.length >> 1]!;

describe.skipIf(!process.env['BIGO'])('redaction scaling', () => {
  for (const [pages, marked] of [
    [500, 10],
    [10_000, 10],
    [10_000, 2_000],
  ] as const) {
    it(`the pending count of ${pages} pages, ${marked} of them marked`, () => {
      const layouts = Array.from({ length: pages }, (_, index) => ({
        index,
        ref: toPageRef(1000 + index),
      }));
      const records = layouts.slice(0, marked).map(
        ({ ref }) =>
          ({
            ref: { kind: 'objectNumber', objectNumber: 50_000 + ref.objectNumber, page: ref },
            page: ref,
            subtype: 'redact',
            rect: { x: 0, y: 0, width: 1, height: 1 },
            quadPoints: [],
          }) as unknown as Annotation,
      );
      // The annotation plane's lists, the same arrays while nothing changes.
      const byPage = new Map(layouts.map(({ ref }) => [ref.objectNumber, [] as Annotation[]]));
      for (const record of records) byPage.get(record.page.objectNumber)!.push(record);
      const annotation = {
        list: (filter?: { pages: [{ objectNumber: number }] }) =>
          filter ? byPage.get(filter.pages[0].objectNumber)! : records,
      };
      const document = { pages: layouts };
      const indexByPage = new Map(layouts.map(({ ref, index }) => [ref.objectNumber, index]));
      const reads = createPendingReads(
        {
          getPage: (page: { objectNumber: number }) => layouts[indexByPage.get(page.objectNumber)!],
          document: () => document,
        } as never,
        {
          store: {
            pages: () => document.pages.map(({ ref }) => ref),
            pageIndexOf: (page: { objectNumber: number }) => indexByPage.get(page.objectNumber) ?? -1,
          },
          siblings: { annotation },
        } as never,
      );
      expect(reads.api.getPendingCount()).toBe(marked);
      const samples: number[] = [];
      for (let run = 0; run < 41; run++) {
        const started = performance.now();
        reads.api.getPendingCount();
        samples.push(performance.now() - started);
      }
      console.log(
        `[bigo] redaction count P=${pages} marked=${marked}: ${median(samples).toFixed(4)} ms a store change`,
      );
    });
  }
});
