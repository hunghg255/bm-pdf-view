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
    rect: { x: 40, y: 20, width: 20, height: 10 },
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

describe.skipIf(!process.env['BIGO'])('annotation hit test scaling', () => {
  for (const count of [1_000, 20_000]) {
    it(`the cursor over a page, ${count} annotations`, async () => {
      const { cursorAt, DEFAULT_CHROME_GEOMETRY } = await import('@bm-pdf-view/core-annotation');
      const records = recordsOf(count, count / 2);
      const vector = {};
      const ctx = {
        state: { get: () => ({ vector, session: initialSession }) },
        doc: undefined,
        document: () => null,
      } as never;
      const mirror = { get: () => records, view: () => records } as never;
      const view = createView(ctx, mirror, { lender: () => null, records: () => null } as never);
      const model = view.model();
      const page = toPageRef(1003);
      const move = time(201, (run) => {
        cursorAt(model, page, { x: run % 600, y: 25 }, DEFAULT_CHROME_GEOMETRY, 6);
      });
      console.log(`[bigo] cursor per pointer move N=${count}: ${move.toFixed(4)} ms`);
    });
  }
});

describe.skipIf(!process.env['BIGO'])('annotation drag scaling', () => {
  for (const [count, selected] of [
    [1_000, 1],
    [20_000, 1],
    [1_000, 200],
    [20_000, 200],
  ] as const) {
    it(`dragging ${selected} of ${count} annotations`, async () => {
      const { update } = await import('@bm-pdf-view/core-annotation');
      // `selected` squares side by side on the first page, the rest two a page.
      const records = recordsOf(count, count / 2);
      const onFirst = records.order.slice(0, selected);
      for (const [at, key] of onFirst.entries()) {
        const dto = records.byKey[key]!.dto;
        (records.byKey as Record<string, unknown>)[key] = {
          dto: { ...dto, page: toPageRef(999), ref: { ...dto.ref, page: toPageRef(999) },
            rect: { x: 30 * at, y: 20 + 50 * (at % 20), width: 20, height: 40 } },
          pictureVersion: 0,
        };
      }
      const vector = {};
      let session = { ...initialSession, selected: onFirst };
      const ctx = {
        state: { get: () => ({ vector, session }) },
        doc: undefined,
        document: () => null,
      } as never;
      const mirror = { get: () => records, view: () => records } as never;
      const view = createView(ctx, mirror, { lender: () => null, records: () => null } as never);
      const page = toPageRef(999);
      const input = (x: number) => ({ page, point: { x, y: 40 }, shift: false, scale: 1 });
      const { modelAfter } = await import('../../src/services/staging');
      const step = (from: ReturnType<typeof view.model>, phase: 'down' | 'move', x: number) =>
        modelAfter(from, update(from, { type: 'editPointer', phase, in: input(x) }));
      let model = step(view.model(), 'down', 10);
      const move = time(41, (run) => {
        model = step(model, 'move', 11 + (run % 7));
      });
      expect(model.draft).not.toBeNull();
      // A marquee over the first page's annotations, from nothing selected.
      session = { ...initialSession };
      const sweep = (from: ReturnType<typeof view.model>, phase: 'down' | 'move' | 'up', x: number) =>
        modelAfter(
          from,
          update(from, {
            type: 'marqueePointer',
            phase,
            in: { page, point: { x, y: phase === 'down' ? 1 : 1100 }, shift: false, scale: 1 },
          }),
        );
      const pressed = sweep(view.model(), 'down', -5);
      let swept = pressed;
      const marquee = time(21, (run) => {
        swept = sweep(pressed, 'up', 30 * selected + (run % 3));
      });
      console.log(
        `[bigo] drag S=${selected} N=${count}: ${move.toFixed(3)} ms a pointer move; ` +
          `(marquee holds ${swept.selected.length}) ` +
          `marquee over them ${marquee.toFixed(3)} ms`,
      );
    }, 300_000);
  }
});

describe.skipIf(!process.env['BIGO'])('annotation delete-key scaling', () => {
  for (const [count, selected] of [
    [20_000, 100],
    [20_000, 1_000],
  ] as const) {
    it(`deleting a selection of ${selected} of ${count}`, async () => {
      const { update } = await import('@bm-pdf-view/core-annotation');
      const records = recordsOf(count, count / 2);
      const vector = {};
      const session = { ...initialSession, selected: records.order.slice(0, selected) };
      const ctx = {
        state: { get: () => ({ vector, session }) },
        doc: undefined,
        document: () => null,
      } as never;
      const mirror = { get: () => records, view: () => records } as never;
      const view = createView(ctx, mirror, { lender: () => null, records: () => null } as never);
      let effects = 0;
      const cost = time(5, () => {
        effects = update(view.model(), { type: 'delete' }).effects.length;
      });
      expect(effects).toBeGreaterThan(0);
      console.log(`[bigo] delete key S=${selected} N=${count}: ${cost.toFixed(2)} ms`);
    }, 300_000);
  }
});

describe.skipIf(!process.env['BIGO'])('annotation list scaling', () => {
  for (const [count, pages] of [
    [1_000, 500],
    [20_000, 10_000],
  ] as const) {
    it(`every page's list after a hover, ${count} annotations on ${pages} pages`, async () => {
      const { createAnnotationReads } = await import('../../src/read/annotations');
      const records = recordsOf(count, pages);
      const vector = {};
      let session = initialSession;
      const ctx = {
        state: { get: () => ({ vector, session }) },
        doc: undefined,
        document: () => null,
      } as never;
      const mirror = { get: () => records, view: () => records } as never;
      const lending = { lender: () => null, records: () => null, owns: () => false } as never;
      const view = createView(ctx, mirror, lending);
      const reads = createAnnotationReads(
        { getPage: (page: { objectNumber: number } | number) => ({ ref: toPageRef(typeof page === 'number' ? page : page.objectNumber) }) } as never,
        { store: { model: view.model }, records: mirror, lending } as never,
      );
      const refs = Array.from({ length: pages }, (_, i) => toPageRef(1000 + i));
      // What reading every page's list costs, as the redaction plugin's count does.
      const everyPage = () => {
        let total = 0;
        for (const page of refs) total += reads.api.list({ pages: [page] }).length;
        return total;
      };
      expect(everyPage()).toBe(count);
      const hover = time(5, (run) => {
        session = { ...session, hovered: records.order[run]! };
        everyPage();
      });
      console.log(
        `[bigo] list of every page after a hover N=${count} P=${pages}: ${hover.toFixed(2)} ms`,
      );
    }, 600_000);
  }
});
