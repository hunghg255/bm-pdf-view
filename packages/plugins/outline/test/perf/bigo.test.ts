/**
 * The outline at the size of a long record (a bookmark per page): what finding the reading
 * position costs must not grow with pages × items. Timed at two sizes, ten times apart; a cost
 * linear in the size grows about 10×, a quadratic one about 100×. Timings, so skipped in the
 * normal test run; `BIGO=1 pnpm vitest run test/perf --silent=false` runs them and prints them.
 */
import type { DocumentHandle, PageDestination } from '@bm-pdf-view/core';
import { createTestContext } from '@bm-pdf-view/core/testing';
import { toOutlineItemRef, toPageRef, type OutlineItem } from '@bm-pdf-view/engine-core/runtime';
import { StageToken } from '@bm-pdf-view/plugin-stage/contract';
import { describe, expect, it } from 'vitest';

import { createOutlineController } from '../../src/controller';
import { initialOutlineModel } from '../../src/model';

async function outlineOf(count: number) {
  // Pages are objects 10.., bookmarks 1,000,000..; one bookmark per page.
  const pages = Array.from({ length: count }, (_, index) => ({
    ref: toPageRef(10 + index),
    size: { width: 600, height: 800 },
  }));
  const items: OutlineItem[] = pages.map((page, index) => ({
    ref: toOutlineItemRef(1_000_000 + index),
    parent: null,
    title: `Record ${index + 1}`,
    target: {
      kind: 'goto',
      destination: { kind: 'xyz', page: page.ref, x: 0, y: 800, zoom: null },
    },
    action: null,
    open: false,
    color: null,
    bold: false,
    italic: false,
  }));
  const current: { destination: PageDestination | null } = { destination: null };
  const ctx = createTestContext({
    id: 'outline',
    state: initialOutlineModel(),
    pages,
    capabilities: [[StageToken, { getCurrentDestination: () => current.destination }]] as never,
    doc: {
      outline: { get: async () => ({ items, incomplete: false }) },
      apply: () => new Promise(() => {}),
      objectNumbers: { take: () => 50, reserve: async () => {}, onLost: () => () => {} },
    } as unknown as Partial<DocumentHandle>,
  });
  const outline = ctx.connect(createOutlineController(ctx));
  await outline.ensureLoaded();
  return { outline, pages, current };
}

/** The median of `runs` timings of `work`, in ms. */
function median(runs: number, work: () => void): number {
  const times: number[] = [];
  for (let run = 0; run < runs; run++) {
    const start = performance.now();
    work();
    times.push(performance.now() - start);
  }
  return times.sort((left, right) => left - right)[Math.floor(runs / 2)]!;
}

describe.skipIf(!process.env['BIGO'])('the outline at scale', () => {
  it('finds the first reading position in time linear in the bookmarks', async () => {
    const times: Record<number, number> = {};
    for (const count of [1_000, 10_000]) {
      const samples: number[] = [];
      for (let run = 0; run < 3; run++) {
        const { outline, pages, current } = await outlineOf(count);
        current.destination = {
          kind: 'xyz',
          page: pages[count >> 1]!.ref,
          x: 0,
          y: 900,
          zoom: null,
        };
        const start = performance.now();
        const item = outline.getCurrentItem();
        samples.push(performance.now() - start);
        expect(item).toEqual(toOutlineItemRef(1_000_000 + (count >> 1)));
      }
      times[count] = samples.sort((left, right) => left - right)[1]!;
    }
    console.log(`outline: first reading position ${JSON.stringify(times)} ms`);
    expect(times[10_000]! / Math.max(times[1_000]!, 0.05)).toBeLessThan(40);
  });

  it('follows the reading position in time independent of the page count', async () => {
    const times: Record<number, number> = {};
    for (const count of [1_000, 10_000]) {
      const { outline, pages, current } = await outlineOf(count);
      outline.getCurrentItem();
      let at = 0;
      times[count] = median(5, () => {
        for (let step = 0; step < 1000; step++) {
          at = (at + 7) % count;
          current.destination = { kind: 'xyz', page: pages[at]!.ref, x: 0, y: 900, zoom: null };
          outline.getCurrentItem();
        }
      });
    }
    console.log(`outline: 1000 reading-position reads ${JSON.stringify(times)} ms`);
    expect(times[10_000]! / Math.max(times[1_000]!, 0.05)).toBeLessThan(4);
  });
});
