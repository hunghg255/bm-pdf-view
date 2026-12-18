/**
 * Scaling of the annotation hot paths at hospital-record sizes. Skipped in
 * the normal test run; `BIGO=1 pnpm vitest run test/perf` prints the medians.
 */
import type { DocumentEvent } from '@bm-pdf-view/core';
import { initialSession } from '@bm-pdf-view/core-annotation';
import type { Annotation } from '@bm-pdf-view/engine-core/runtime';
import { annotationKey, toPageRef } from '@bm-pdf-view/engine-core/runtime';
import { describe, expect, it } from 'vitest';

import { createView } from '../../src/read/view';
import { withoutCoveredDeletes } from '../../src/services/staging';
import { foldRecords, predictAllRecords, undoOf, type AnnotationRecords } from '../../src/sync/records';

const median = (samples: number[]): number => samples.sort((a, b) => a - b)[samples.length >> 1]!;
const time = (runs: number, fn: (run: number) => void): number => {
  const samples: number[] = [];
  for (let run = 0; run < runs; run++) {
    const start = performance.now();
    fn(run);
    samples.push(performance.now() - start);
  }
  return median(samples);
};

const square = (page: number, objectNumber: number): Annotation =>
  ({
    ref: { kind: 'objectNumber', page: toPageRef(page), objectNumber },
    page: toPageRef(page),
    index: objectNumber,
    subtype: 'square',
    rect: { left: 40, top: 20, right: 60, bottom: 30 },
    color: '#000000',
    interiorColor: null,
    strokeWidth: 1,
    opacity: 1,
    flags: {},
    hasAppearance: true,
  }) as unknown as Annotation;

const recordsOf = (count: number, pages: number): AnnotationRecords => {
  const byKey: Record<string, { dto: Annotation; pictureVersion: number }> = {};
  const order: string[] = [];
  for (let i = 0; i < count; i++) {
    const dto = square(1000 + (i % pages), 100_000 + i);
    const key = annotationKey(dto.ref);
    byKey[key] = { dto, pictureVersion: 0 };
    order.push(key);
  }
  return { byKey, order };
};

const updated = (dto: Annotation): DocumentEvent =>
  ({
    type: 'annotations.updated',
    annotation: { ...dto, opacity: 0.5 },
    appearance: { changed: true },
    origin: { kind: 'remote', sessionId: 'x', subject: null, at: '', serverSequence: 1 },
    meta: { changedRefs: [], shouldRefetch: null, weakRefsInvalidated: false },
  }) as unknown as DocumentEvent;

describe.skipIf(!process.env['BIGO'])('annotation scaling', () => {
  for (const count of [1_000, 5_000, 20_000]) {
    it(`${count} annotations on ${count / 2} pages`, () => {
      const pages = count / 2;
      let records = recordsOf(count, pages);
      const keys = records.order;

      // One confirmed update folded (an edit from anyone).
      const fold = time(41, (run) => {
        const dto = records.byKey[keys[run * 7]!]!.dto;
        records = foldRecords(records, updated(dto)) as AnnotationRecords;
      });

      // The view rebuilt after that update, and a hover over 8 mounted pages.
      let session = initialSession;
      const vector = {};
      let current = records;
      const ctx = {
        state: { get: () => ({ vector, session }) },
        doc: undefined,
        document: () => null,
      } as never;
      const mirror = { get: () => current, view: () => current } as never;
      const lending = { lender: () => null, records: () => null } as never;
      const view = createView(ctx, mirror, lending);
      const mounted = Array.from({ length: 8 }, (_, i) => 1000 + i);
      for (const page of mounted) view.pageModel(page);

      const afterUpdate = time(21, (run) => {
        const dto = current.byKey[keys[run * 13]!]!.dto;
        current = foldRecords(current, updated(dto)) as AnnotationRecords;
        for (const page of mounted) view.pageModel(page);
      });

      const hover = time(41, (run) => {
        session = { ...session, hovered: keys[run % 8]! };
        for (const page of mounted) view.pageModel(page);
      });
      expect(view.model().order.length).toBe(count);
      console.log(
        `[bigo] annotations N=${count}: fold update ${fold.toFixed(3)} ms, ` +
          `view after update ${afterUpdate.toFixed(3)} ms, hover ${hover.toFixed(3)} ms`,
      );
    }, 120_000);
  }

  for (const [count, deleting] of [[20_000, 100], [20_000, 1_000], [5_000, 1_000]] as const) {
    it(`deleting ${deleting} of ${count} annotations in one change`, () => {
      const records = recordsOf(count, count / 2);
      // Two per page on the first pages: a selection of whole pages deleted.
      const ops = records.order
        .slice(0, deleting)
        .map((key) => ({ type: 'annotations.delete' as const, ref: records.byKey[key]!.dto.ref }));
      let shown = records;
      const stage = time(5, () => {
        withoutCoveredDeletes(records, ops);
        undoOf(records, ops);
      });
      const replay = time(5, () => {
        // What the mirror's view replays: every op of the pending changes.
        shown = predictAllRecords(records, ops);
      });
      expect(shown.order.length).toBe(count - deleting);
      console.log(
        `[bigo] bulk delete D=${deleting} N=${count}: stage ${stage.toFixed(1)} ms, ` +
          `view replay ${replay.toFixed(1)} ms`,
      );
    }, 300_000);
  }
});
