// JPEG 2000 edges: page pictures get the exact edge, thumbnails the fast
// reduced decode (EPDF_RENDER_FAST_IMAGE_EDGES), and a thumbnail's decode is
// never reused by a page picture.
//
// fixtures/jpx-edge.pdf: page 1 is a 1242x1756 grey JPX scan (lossless 5/3,
// 6 resolution levels) with a 3 px black frame on its outermost pixels; page 2
// is its twin, the same pixels as a Flate image, which PDFium never decodes
// at reduced resolution: the full decode scaled down.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { createLocalEngine } from '../src/index';

const bytes = readFileSync(new URL('./fixtures/jpx-edge.pdf', import.meta.url));

interface Raster {
  width: number;
  height: number;
  data: ArrayBuffer;
}

/**
 * The ink along each side: the mean darkness (255 - grey) of a row/column,
 * summed over the 4 outermost rows/columns. Any box resampling keeps it; a
 * frame drawn too light or too dark changes it.
 */
function edges({ width: w, height: h, data }: Raster) {
  const px = new Uint8Array(data);
  const ink = (x: number, y: number) => 255 - px[(y * w + x) * 4]!;
  const sides = [0, 0, 0, 0];
  for (let k = 0; k < 4; k++) {
    for (let y = 0; y < h; y++) {
      sides[2]! += ink(k, y) / h;
      sides[3]! += ink(w - 1 - k, y) / h;
    }
    for (let x = 0; x < w; x++) {
      sides[0]! += ink(x, k) / w;
      sides[1]! += ink(x, h - 1 - k) / w;
    }
  }
  return sides;
}

const worst = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));

type Engine = Awaited<ReturnType<typeof createLocalEngine>>;
type Doc = Awaited<ReturnType<Engine['open']>>;
type PageList = Awaited<ReturnType<Doc['pages']['list']>>['pages'];

async function withDoc<T>(id: string, run: (doc: Doc, pages: PageList) => Promise<T>): Promise<T> {
  const engine = await createLocalEngine({ runtime: { prefer: 'wasm' } });
  try {
    const doc = await engine.open({ kind: 'bytes', id, bytes: bytes.slice() });
    const { pages } = await doc.pages.list();
    const result = await run(doc, pages);
    await doc.close();
    return result;
  } finally {
    await engine.destroy();
  }
}

describe('JPEG 2000 edges at reduced resolution (local)', () => {
  test('a page picture matches the full decode; a thumbnail is fast; the thumbnail decode is not reused', async () => {
    await withDoc('jpx-edge', async (doc, pages) => {
      const jpx = doc.page(pages[0]!.ref);
      const twin = doc.page(pages[1]!.ref);
      const thumb: Raster = await jpx.render.raw({ viewport: { kind: 'thumbnail' } });
      // The page picture at the thumbnail's size, after the thumbnail: the
      // same resolution level, so a reused decode would show.
      const viewport = { kind: 'width', width: thumb.width } as const;
      const after: Raster = await jpx.render.raw({ viewport });
      const full: Raster = await twin.render.raw({ viewport });
      expect([after.width, after.height]).toEqual([full.width, full.height]);
      // Exact: the same ink on every side as the full decode.
      expect(worst(edges(after), edges(full))).toBeLessThan(3);
      // The thumbnail took the fast decode: its edge is visibly off.
      expect(worst(edges(thumb), edges(full))).toBeGreaterThan(20);
      return after;
    }).then(async (after) => {
      // And the same pixels as a page picture with no thumbnail before it.
      const alone = await withDoc('jpx-edge-alone', async (doc, pages) =>
        doc.page(pages[0]!.ref).render.raw({ viewport: { kind: 'width', width: after.width } }),
      );
      expect(new Uint8Array(alone.data)).toEqual(new Uint8Array(after.data));
    });
  });
});
