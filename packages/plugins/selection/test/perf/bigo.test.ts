/**
 * Scaling of a text selection that spans many dense pages: every pointer move
 * of a drag rebuilds the selection. Skipped in the normal test run;
 * `BIGO=1 pnpm vitest run test/perf --silent=false` prints the medians.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  createKernel,
  toPageRef,
  type DocumentHandle,
  type Engine,
  type PageLayout,
} from '@bm-pdf-view/core';
import { createTextLayout, pageGeometryOf } from '@bm-pdf-view/engine-core/runtime';
import type {
  PageGeometrySnapshot,
  PageTextSnapshot,
  PdfCoordinates,
} from '@bm-pdf-view/engine-core/runtime';
import { interactionPlugin } from '@bm-pdf-view/plugin-interaction';
import { selectionPlugin } from '../../src/selection.plugin';
import { SelectionToken, type SelectionConfig } from '../../src/host-contract';
import { pageSpaceBoxesOf } from '@bm-pdf-view/engine-core/runtime';

const crop = { left: 0, bottom: 0, right: 200, top: 100 };

const glyph = (left: number, bottom: number, space = false, width = 8, height = 10) => ({
  loose: { left, bottom, right: left + width, top: bottom + height },
  ...(space ? { space: true as const } : {}),
});

/** One upright run of `count` glyphs starting at x=10, y-up row 90..100
 *  (page space: y 0..10). A space at `spaceAt` splits words. */
const simpleGeometry = (count: number, spaceAt?: number): PageGeometrySnapshot<PdfCoordinates> => ({
  runs: [
    {
      rect: { left: 10, bottom: 90, right: 10 + count * 8, top: 100 },
      start: 0,
      glyphs: Array.from({ length: count }, (_, i) => glyph(10 + i * 8, 90, i === spaceAt)),
    },
  ],
});

interface PageFixture {
  pageObjectNumber: number;
  /** In the file's coordinates; the fake engine measures it on the page, as the engine does. */
  geometry: PageGeometrySnapshot<PdfCoordinates>;
  text: PageTextSnapshot;
}

const pageA: PageFixture = {
  pageObjectNumber: 101,
  geometry: simpleGeometry(6),
  text: { text: 'Hello!', charCount: 6 },
};
// Leading non-printing char: 3 character slots, 2 text units.
const pageB: PageFixture = {
  pageObjectNumber: 102,
  geometry: simpleGeometry(3),
  text: { text: 'AB', charCount: 3, charMap: [[1, 0]] },
};
// "Hi wo": a space at slot 2 splits two words.
const pageW: PageFixture = {
  pageObjectNumber: 103,
  geometry: simpleGeometry(5, 2),
  text: { text: 'Hi wo', charCount: 5 },
};

const ALL = new Set(['doc.text.select', 'doc.text.copy']);
const SELECT_ONLY = new Set(['doc.text.select']);
const NONE = new Set<string>();

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function boot(fixtures: PageFixture[], allow = ALL, config?: SelectionConfig) {
  const pages = [...fixtures];
  const listeners = new Set<(event: unknown) => void>();
  const failing = new Set<number>();
  const geometryReads = vi.fn((pageObjectNumber: number) => {
    if (failing.has(pageObjectNumber)) return Promise.reject(new Error('read failed'));
    const page = pages.find((fixture) => fixture.pageObjectNumber === pageObjectNumber);
    return page
      ? Promise.resolve(page.geometry)
      : Promise.reject(new Error(`no geometry for ${pageObjectNumber}`));
  });
  const textReads = vi.fn((pageObjectNumber: number) => {
    const page = pages.find((fixture) => fixture.pageObjectNumber === pageObjectNumber);
    return page
      ? Promise.resolve(page.text)
      : Promise.reject(new Error(`no text for ${pageObjectNumber}`));
  });
  const layout = (rotation = 0) =>
    pages.map(
      (fixture, index) =>
        ({
          index,
          ref: toPageRef(fixture.pageObjectNumber),
          label: null,
          size: { width: 200, height: 100 },
          rotation,
          userUnit: 1,
          boxes: pageSpaceBoxesOf({
            media: { ...crop },
            crop: { ...crop },
            bleed: { ...crop },
            trim: { ...crop },
            art: { ...crop },
          }),
          pdfCropBox: { ...crop },
        }) as PageLayout,
    );
  const handle = {
    id: 'd',
    events: {
      subscribe: (listener: (event: unknown) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      lastServerSequence: () => null,
    },
    pages: {
      list: () => Promise.resolve({ pageCount: pages.length, labels: [], pages: layout() }),
    },
    security: { allows: (scope: string) => allow.has(scope) },
    page: (ref: { objectNumber: number }) => ({
      text: {
        get: () => textReads(ref.objectNumber),
        layout: () =>
          geometryReads(ref.objectNumber).then((geometry) =>
            createTextLayout(pageGeometryOf(geometry, crop)),
          ),
      },
    }),
    close: () => Promise.resolve(),
  } as unknown as DocumentHandle;
  const engine = {
    open: () => Promise.resolve(handle),
    destroy: () => Promise.resolve(),
  } as unknown as Engine;
  const emit = (event: unknown) => listeners.forEach((listener) => listener(event));

  const kernel = createKernel({
    engine,
    plugins: [interactionPlugin(), selectionPlugin(config)],
  });
  await kernel.start();
  await kernel.documents.open({ kind: 'bytes', id: 'd', bytes: new Uint8Array() });
  return {
    kernel,
    selection: kernel.capability(SelectionToken, 'd'),
    geometryReads,
    textReads,
  };
}

const median = (samples: number[]): number => samples.sort((a, b) => a - b)[samples.length >> 1]!;

/** A dense page: `lines` lines of `perLine` glyphs, each line its own run. */
const densePage = (pageObjectNumber: number, lines: number, perLine: number): PageFixture => ({
  pageObjectNumber,
  geometry: {
    runs: Array.from({ length: lines }, (_, line) => ({
      rect: { left: 0, bottom: 99 - line, right: perLine * 0.2, top: 100 - line },
      start: line * perLine,
      glyphs: Array.from({ length: perLine }, (_, i) =>
        glyph(i * 0.2, 99 - line, i % 7 === 6, 0.2, 1),
      ),
    })),
  },
  text: { text: 'x'.repeat(lines * perLine), charCount: lines * perLine },
});

describe.skipIf(!process.env['BIGO'])('selection scaling', () => {
  for (const [pages, lines, perLine] of [
    [2, 50, 80],
    [30, 50, 80],
    [30, 100, 200],
  ] as const) {
    it(`a drag over ${pages} pages of ${lines * perLine} characters`, async () => {
      const fixtures = Array.from({ length: pages }, (_, i) => densePage(200 + i, lines, perLine));
      const { selection } = await boot(fixtures);
      const last = toPageRef(200 + pages - 1);
      const chars = lines * perLine;
      selection.select({ start: { page: toPageRef(200), index: 5 }, end: { page: last, index: 10 } });
      for (let i = 0; i < 20; i++) await settle();
      const samples: number[] = [];
      for (let run = 0; run < 41; run++) {
        const started = performance.now();
        selection.select({
          start: { page: toPageRef(200), index: 5 },
          end: { page: last, index: 10 + ((run * 97) % (chars - 20)) },
        });
        samples.push(performance.now() - started);
      }
      expect(selection.listSelectedPages().length).toBe(pages);
      console.log(
        `[bigo] selection over ${pages} pages x ${chars} chars: ${median(samples).toFixed(3)} ms a move`,
      );
    }, 300_000);
  }
});
