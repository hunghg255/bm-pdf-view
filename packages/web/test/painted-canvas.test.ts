import { describe, expect, it, vi } from 'vitest';

import { bindPaintedCanvas, drawBitmap, pictureBitmap } from '../src/painted-canvas';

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
