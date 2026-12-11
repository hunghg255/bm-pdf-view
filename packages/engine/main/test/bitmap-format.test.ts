/**
 * The 'bitmap' picture format: a browser engine worker turns the raster of a
 * render asked in that format into an ImageBitmap and transfers it, so the
 * main thread never copies, encodes or decodes the pixels. Where no bitmap can
 * be made (Node here) the picture is a BMP.
 */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { wirePack } from '@bm-pdf-view/engine-core/runtime';
import { createLocalEngine } from '../src/index';
import { createBitmapReplies } from '../src/worker/bootstrap';

const here = dirname(fileURLToPath(import.meta.url));

afterEach(() => vi.unstubAllGlobals());

describe("the 'bitmap' format", () => {
  test('comes back as a BMP where no bitmap can be made', async () => {
    const engine = createLocalEngine();
    const bytes = new Uint8Array(await readFile(resolve(here, 'fixtures', 'hello_world.pdf')));
    const doc = await engine.open({ kind: 'bytes', bytes });
    const ref = (await doc.pages.list()).pages[0]!.ref;
    const image = await doc.page(ref).render.image({ format: 'bitmap', viewport: { kind: 'scale', scale: 0.5 } });
    expect(image.format).toBe('bmp');
    expect(image.source.kind).toBe('bytes');
    await engine.destroy();
  });

  test('a page render made on this thread from a raster when the worker sent none', async () => {
    // Node has neither; stand them in, as a browser main thread has them.
    const made: { width: number; height: number }[] = [];
    vi.stubGlobal(
      'ImageData',
      class {
        constructor(
          readonly data: Uint8ClampedArray,
          readonly width: number,
          readonly height: number,
        ) {}
      },
    );
    vi.stubGlobal('createImageBitmap', async (image: { width: number; height: number }) => {
      const bitmap = { width: image.width, height: image.height, close: vi.fn() };
      made.push(bitmap);
      return bitmap;
    });
    const engine = createLocalEngine();
    const bytes = new Uint8Array(await readFile(resolve(here, 'fixtures', 'hello_world.pdf')));
    const doc = await engine.open({ kind: 'bytes', bytes });
    const ref = (await doc.pages.list()).pages[0]!.ref;
    const image = await doc.page(ref).render.image({ format: 'bitmap', viewport: { kind: 'scale', scale: 0.5 } });
    expect(image.format).toBe('bitmap');
    expect(image.source).toEqual({ kind: 'bitmap', bitmap: made[0] });
    expect([image.width, image.height]).toEqual([made[0]!.width, made[0]!.height]);
    await engine.destroy();
  });
});

describe('the worker side', () => {
  const raster = (width: number, height: number) => ({
    width,
    height,
    stride: width * 4,
    color: 'rgba8' as const,
    premultipliedAlpha: false as const,
    data: new ArrayBuffer(width * height * 4),
  });
  const renderReply = (jobId: number) =>
    wirePack(
      {
        kind: 'resolve',
        jobId,
        result: { tag: 'pages.render', page: { objectNumber: 1 }, area: {}, raster: raster(2, 3) },
      } as never,
      [],
    );

  test('replies to a bitmap render with a transferred bitmap and no pixels', async () => {
    vi.stubGlobal(
      'ImageData',
      class {
        constructor(
          readonly data: Uint8ClampedArray,
          readonly width: number,
          readonly height: number,
        ) {}
      },
    );
    const bitmap = { width: 2, height: 3 };
    vi.stubGlobal('createImageBitmap', async () => bitmap);
    const posted: [unknown, unknown][] = [];
    const replies = createBitmapReplies({ postMessage: (m: unknown, t: unknown) => posted.push([m, t]) } as never);
    replies.note({ kind: 'pages.render', jobId: 7, options: { format: 'bitmap' } } as never);
    replies.note({ kind: 'pages.render', jobId: 8, options: { format: 'bmp' } } as never);

    expect(replies.reply(renderReply(8))).toBe(false); // not asked as a bitmap: sent as it is
    expect(replies.reply(renderReply(7))).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(posted).toHaveLength(1);
    const [message, transfer] = posted[0]!;
    const sent = (message as { result: { raster: { bitmap: unknown; data: ArrayBuffer } } }).result.raster;
    expect(sent.bitmap).toBe(bitmap);
    expect(sent.data.byteLength).toBe(0);
    expect(transfer).toEqual([bitmap]);
    expect(replies.reply(renderReply(7))).toBe(false); // answered once
  });

  test('does nothing where the worker cannot make bitmaps', () => {
    const replies = createBitmapReplies({ postMessage: vi.fn() } as never);
    replies.note({ kind: 'pages.render', jobId: 9, options: { format: 'bitmap' } } as never);
    expect(replies.reply(renderReply(9))).toBe(false);
  });
});
