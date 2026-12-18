/**
 * Scaling of the form's index and per-page widget reads at hospital-record
 * sizes. Skipped in the normal test run; `BIGO=1 pnpm vitest run test/perf
 * --silent=false` prints the medians.
 */
import type { DocumentEvent } from '@bm-pdf-view/core';
import {
  tabOrderOf,
  formWidget,
  toPageRef,
  type FormField,
  type FormSnapshot,
  type WidgetAnnotation,
} from '@bm-pdf-view/engine-core/runtime';
import { describe, expect, it } from 'vitest';

import { fillItems } from '../../src/read/fill-items';
import {
  foldFormEvent,
  indexFields,
  pageWidgetsOf,
  shownWidgetsOf,
  type FieldIndex,
} from '../../src/model';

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

const box = { x: 10, y: 20, width: 100, height: 20 };
const row = (page: number, objectNumber: number): WidgetAnnotation =>
  ({
    subtype: 'widget',
    ref: { kind: 'objectNumber', page: toPageRef(page), objectNumber },
    page: toPageRef(page),
    rect: box,
    box,
    rotation: 0,
    flags: {},
    hidden: false,
    invisible: false,
    noView: false,
    appearanceState: null,
    hasMark: false,
  }) as unknown as WidgetAnnotation;

const field = (objectNumber: number, page: number, value: string): FormField =>
  ({
    ref: { kind: 'objectNumber', objectNumber },
    name: `field.${objectNumber}`,
    kind: 'text',
    readOnly: false,
    required: false,
    assignment: { kind: 'unassigned' },
    purpose: null,
    placeholder: null,
    maxLength: null,
    multiline: false,
    password: false,
    comb: false,
    format: null,
    valueEntry: { kind: 'scalar', value },
    widgets: [formWidget(objectNumber + 1, toPageRef(page)), formWidget(objectNumber + 2, toPageRef(page))],
    value,
  }) as unknown as FormField;

/** `count` fields of two widgets each, over `pages` pages. */
const form = (count: number, pages: number): FormSnapshot => {
  const fields: FormField[] = [];
  const widgets: WidgetAnnotation[] = [];
  for (let i = 0; i < count; i++) {
    const page = 1000 + (i % pages);
    const number = 10_000 + i * 3;
    fields.push(field(number, page, ''));
    widgets.push(row(page, number + 1), row(page, number + 2));
  }
  return { formKind: 'acroform', needsAppearances: false, fields, widgets, calculationOrder: [] } as unknown as FormSnapshot;
};

const valueSet = (snapshot: FormSnapshot, at: number, value: string): DocumentEvent => {
  const before = snapshot.fields[at]!;
  const number = (before.ref as { objectNumber: number }).objectNumber;
  const page = 1000 + 0;
  return {
    type: 'forms.valueSet',
    field: { ...before, valueEntry: { kind: 'scalar', value }, value },
    widgets: [row(page, number + 1), row(page, number + 2)].map((widget, i) => snapshot.widgets[at * 2 + i] ?? widget),
    meta: { changedWidgets: [], redrawnWidgets: [] },
    origin: { kind: 'remote', sessionId: 'x', subject: null, at: '', serverSequence: null },
  } as unknown as DocumentEvent;
};

describe.skipIf(!process.env['BIGO'])('form scaling', () => {
  for (const [count, pages] of [
    [1_000, 500],
    [5_000, 2_500],
    [20_000, 10_000],
  ] as const) {
    it(`${count} fields (${count * 2} widgets) on ${pages} pages`, () => {
      const snapshot = form(count, pages);
      let index: FieldIndex = indexFields(snapshot);
      const fold = time(41, (run) => {
        index = foldFormEvent(index, valueSet(snapshot, (run * 37) % count, `v${run}`)) as FieldIndex;
      });
      // The 8 pages on screen read again after a change.
      const mounted = time(21, (run) => {
        index = foldFormEvent(index, valueSet(snapshot, (run * 11) % count, `w${run}`)) as FieldIndex;
        for (let page = 1000; page < 1008; page++) {
          pageWidgetsOf(index, page);
          shownWidgetsOf(index, page);
        }
      });
      // A scroll through the whole document: each page read once.
      const scroll = time(3, () => {
        for (let page = 1000; page < 1000 + pages; page++) pageWidgetsOf(index, page);
      });
      expect(Object.keys(pageWidgetsOf(index, 1000)).length).toBe(2 * Math.ceil(count / pages));
      // A value set, and the fill items of the 8 pages on screen, as each reads them after it.
      const yes = () => true;
      const items = time(11, (run) => {
        index = foldFormEvent(index, valueSet(snapshot, (run * 13) % count, `x${run}`)) as FieldIndex;
        for (let page = 1000; page < 1008; page++) {
          fillItems(index, page, pageWidgetsOf(index, page), yes, yes);
        }
      });
      // A scroll through the whole document, each page's fill items read once.
      const scrollItems = time(3, () => {
        for (let page = 1000; page < 1000 + Math.min(pages, 2_000); page++) {
          fillItems(index, page, pageWidgetsOf(index, page), yes, yes);
        }
      });
      // The tab order, read again after a change.
      const layouts = Array.from({ length: pages }, (_, i) => ({ index: i, ref: toPageRef(1000 + i) }));
      const tab = time(5, () => {
        tabOrderOf(index.snapshot!.widgets, layouts as never);
      });
      console.log(
        `[bigo] form F=${count}: value set + fill items of 8 pages ${items.toFixed(3)} ms, ` +
          `fill items of ${Math.min(pages, 2_000)} pages scrolled ${scrollItems.toFixed(1)} ms, tab order ${tab.toFixed(2)} ms`,
      );
      console.log(
        `[bigo] form F=${count} W=${count * 2} P=${pages}: value set ${fold.toFixed(3)} ms, ` +
          `value set + 8 pages ${mounted.toFixed(3)} ms, scroll all pages ${scroll.toFixed(1)} ms`,
      );
    }, 600_000);
  }
});
