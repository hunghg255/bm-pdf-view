import { describe, expect, it, vi } from 'vitest';

import {
  bindPaintedCanvas,
  bitmapRendererOf,
  drawBitmap,
  pictureBitmap,
  presentBitmap,
} from '../src/painted-canvas';

/** A canvas whose 2d context records what it drew. */
function fakeCanvas() {
  const drawn: unknown[] = [];
  const context = {
    globalCompositeOperation: 'source-over',
    drawImage: vi.fn((bitmap: unknown) => {
      drawn.push(bitmap);
      ops.push(context.globalCompositeOperation);
    }),
  };
  const ops: string[] = [];
  const canvas = {
    width: 0,
    height: 0,
    style: { visibility: '' },
    getContext: () => context,
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, drawn, ops };
}

const bitmap = (width = 4, height = 3) =>
  ({ width, height, close: vi.fn() }) as unknown as ImageBitmap & { close: ReturnType<typeof vi.fn> };

describe('pictureBitmap', () => {
  it("takes the engine's own decoded bitmap without decoding anything", async () => {
    const own = bitmap();
    const blob = vi.fn();
    const result = await pictureBitmap(
      { source: { kind: 'bitmap', bitmap: own }, blob, objectUrl: vi.fn() } as never,
      new AbortController().signal,
    );
    expect(result).toEqual({ bitmap: own, owned: false });
    expect(blob).not.toHaveBeenCalled();
  });

  it('decodes an encoded picture with createImageBitmap, and owns the result', async () => {
    const decoded = bitmap();
    const create = vi.fn(async () => decoded);
    vi.stubGlobal('createImageBitmap', create);
    const bytes = new Blob(['png']);
    const result = await pictureBitmap(
      { blob: () => ({ abortWith: () => Promise.resolve(bytes) }), objectUrl: vi.fn() } as never,
      new AbortController().signal,
    );
    expect(create).toHaveBeenCalledWith(bytes);
    expect(result).toEqual({ bitmap: decoded, owned: true });
    vi.unstubAllGlobals();
  });

  it('closes what it decoded when aborted meanwhile', async () => {
    const decoded = bitmap();
    const controller = new AbortController();
    vi.stubGlobal('createImageBitmap', async () => {
      controller.abort();
      return decoded;
    });
    await expect(
      pictureBitmap(
        { blob: () => ({ abortWith: () => Promise.resolve(new Blob(['x'])) }), objectUrl: vi.fn() } as never,
        controller.signal,
      ),
    ).rejects.toBeDefined();
    expect(decoded.close).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('drawBitmap', () => {
  it('sizes the canvas to the bitmap and replaces its pixels in one draw', () => {
    const { canvas, drawn, ops } = fakeCanvas();
    const picture = bitmap(640, 905);
    drawBitmap(canvas, picture);
    expect([canvas.width, canvas.height]).toEqual([640, 905]);
    expect(drawn).toEqual([picture]);
    expect(ops).toEqual(['copy']);
  });
});

describe('bindPaintedCanvas', () => {
  it('stays hidden until drawn, reports painted after a frame, and unpainted when unbound', async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const { canvas, drawn } = fakeCanvas();
    const picture = bitmap();
    const onPainted = vi.fn();
    const onUnpainted = vi.fn();
    const unbind = bindPaintedCanvas(
      canvas,
      { source: { kind: 'bitmap', bitmap: picture }, objectUrl: vi.fn() } as never,
      { onPainted, onUnpainted },
    );
    expect(canvas.style.visibility).toBe('hidden');
    await Promise.resolve();
    await Promise.resolve();
    expect(drawn).toEqual([picture]);
    expect(canvas.style.visibility).toBe('visible');
    expect(onPainted).not.toHaveBeenCalled();
    frames.shift()!(0);
    frames.shift()!(0);
    expect(onPainted).toHaveBeenCalledTimes(1);
    unbind();
    expect(canvas.style.visibility).toBe('hidden');
    expect(onUnpainted).toHaveBeenCalledTimes(1);
    expect(picture.close).not.toHaveBeenCalled(); // the engine's: cached, not ours to close
    vi.unstubAllGlobals();
  });
});

/** A canvas with a bitmap renderer, which records the bitmaps it was given. */
function rendererCanvas() {
  const given: unknown[] = [];
  const asked: string[] = [];
  const renderer = { transferFromImageBitmap: vi.fn((b: unknown) => given.push(b)) };
  const canvas = {
    width: 0,
    height: 0,
    style: { visibility: '' },
    getContext: (kind: string) => {
      asked.push(kind);
      return kind === 'bitmaprenderer' ? renderer : null;
    },
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, given, asked };
}

describe('the bitmap renderer path', () => {
  it('hands an owned bitmap to the canvas, which takes it, and never asks for a 2d context', () => {
    const { canvas, given, asked } = rendererCanvas();
    expect(bitmapRendererOf(canvas)).not.toBeNull();
    const own = bitmap();
    expect(presentBitmap(canvas, { bitmap: own, owned: true })).toBe(true);
    expect(given).toEqual([own]);
    expect([canvas.width, canvas.height]).toEqual([4, 3]);
    // A shared bitmap cannot be given away.
    expect(presentBitmap(canvas, { bitmap: bitmap(), owned: false })).toBe(false);
    expect(given).toHaveLength(1);
    expect(asked).toEqual(['bitmaprenderer']);
  });

  it('draws with 2d where there is no bitmap renderer', () => {
    const { canvas, drawn } = fakeCanvas();
    // The 2d fake answers every kind with its 2d context, which has no transferFromImageBitmap.
    expect(bitmapRendererOf(canvas)).toBeNull();
    const shared = bitmap(8, 6);
    expect(presentBitmap(canvas, { bitmap: shared, owned: false })).toBe(false);
    expect(drawn).toEqual([shared]);
    expect(canvas.width).toBe(8);
  });

  it("copies the engine's shared bitmap when asked, and owns the copy", async () => {
    const own = bitmap();
    const copy = bitmap();
    const create = vi.fn(async () => copy);
    vi.stubGlobal('createImageBitmap', create);
    const result = await pictureBitmap(
      { source: { kind: 'bitmap', bitmap: own }, objectUrl: vi.fn() } as never,
      new AbortController().signal,
      { copy: true },
    );
    expect(create).toHaveBeenCalledWith(own);
    expect(result).toEqual({ bitmap: copy, owned: true });
    vi.unstubAllGlobals();
  });

  it('binds a tile canvas through the renderer: the copy is given, never closed', async () => {
    const { canvas, given } = rendererCanvas();
    const own = bitmap();
    const copy = bitmap();
    vi.stubGlobal('createImageBitmap', async () => copy);
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const unbind = bindPaintedCanvas(
      canvas,
      { source: { kind: 'bitmap', bitmap: own }, objectUrl: vi.fn() } as never,
      { onPainted: () => {}, onUnpainted: () => {} },
    );
    await vi.waitFor(() => expect(given).toEqual([copy]));
    expect(canvas.style.visibility).toBe('visible');
    expect(copy.close).not.toHaveBeenCalled();
    expect(own.close).not.toHaveBeenCalled();
    unbind();
    vi.unstubAllGlobals();
  });
});
