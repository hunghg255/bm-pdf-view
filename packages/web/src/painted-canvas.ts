/**
 * Pictures drawn on a `<canvas>` instead of shown by an `<img>`.
 *
 * An engine picture in the `'bitmap'` format is already decoded: an
 * `ImageBitmap` the engine's worker made and transferred. Drawing it is the
 * only work left on the main thread — no blob, no object URL, no image decode,
 * and nothing on the JS heap for the collector. Any other picture (a PNG, a
 * BMP, a cloud picture) is decoded with `createImageBitmap(blob)`, which the
 * browser runs off the main thread, then drawn the same way.
 */
import { afterPresented, type ObjectUrlImageSource, type PaintedImageCallbacks } from './painted-image';

/** A picture as the engine hands it out: its decoded bitmap when it has one, its bytes otherwise. */
export interface CanvasImageSource extends ObjectUrlImageSource {
  readonly source?: { readonly kind: string; readonly bitmap?: ImageBitmap };
  blob?(): { abortWith(signal: AbortSignal): PromiseLike<Blob> };
}

/** A decoded picture; `owned` when it was decoded for this call, and the caller closes it. */
export interface PictureBitmap {
  readonly bitmap: ImageBitmap;
  readonly owned: boolean;
}

/**
 * The picture as an `ImageBitmap`: its own when the engine decoded it, else
 * decoded from its bytes (off the main thread). With `copy`, the engine's own
 * bitmap (shared: the raster store keeps it) is copied, so the caller owns
 * the result and can hand it to a canvas's bitmap renderer. Rejects when
 * `signal` aborts.
 */
export async function pictureBitmap(
  image: CanvasImageSource,
  signal: AbortSignal,
  options: { copy?: boolean } = {},
): Promise<PictureBitmap> {
  const own = image.source?.kind === 'bitmap' ? image.source.bitmap : undefined;
  if (own) {
    if (!options.copy) return { bitmap: own, owned: false };
    const copy = await createImageBitmap(own);
    if (signal.aborted) {
      copy.close();
      throw signal.reason;
    }
    return { bitmap: copy, owned: true };
  }
  let blob: Blob;
  if (image.blob) {
    blob = await image.blob().abortWith(signal);
  } else {
    const url = await image.objectUrl().abortWith(signal);
    try {
      blob = await (await fetch(url.url, { signal })).blob();
    } finally {
      url.revoke();
    }
  }
  if (signal.aborted) throw signal.reason;
  const bitmap = await createImageBitmap(blob);
  if (signal.aborted) {
    bitmap.close();
    throw signal.reason;
  }
  return { bitmap, owned: true };
}

/**
 * Draw `bitmap` over the whole canvas, sizing the canvas to it. The size and
 * the pixels change in the same task, so the canvas never shows cleared.
 */
export function drawBitmap(canvas: HTMLCanvasElement, bitmap: ImageBitmap): void {
  if (canvas.width !== bitmap.width) canvas.width = bitmap.width;
  if (canvas.height !== bitmap.height) canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  if (!context) return;
  // 'copy' replaces what was there, transparent pixels included: no clear first.
  context.globalCompositeOperation = 'copy';
  context.drawImage(bitmap, 0, 0);
  context.globalCompositeOperation = 'source-over';
}

const renderers = new WeakMap<HTMLCanvasElement, ImageBitmapRenderingContext | null>();

/**
 * The canvas's `bitmaprenderer` context, where the browser has one; null
 * where it has none, or the canvas already drew with another context.
 *
 * A canvas drawn with a 2D context copies its pixels into a new compositor
 * resource at every commit after a draw: measured at 20-27 ms per frame while
 * a zoom resized freshly drawn pages and tiles. `transferFromImageBitmap`
 * hands the bitmap itself to the compositor instead. Asked before any other
 * context, once per canvas.
 *
 * The context is opaque (`alpha: false`): page pictures and tiles are drawn on
 * the page's white, so they have no transparent pixels. An opaque canvas is
 * composited without blending, and whatever it fully covers (the page box
 * under it, a coarser tile generation under a finer one) is left out of the
 * frame. Without a GPU the compositor draws every canvas in software, scaled
 * while a zoom moves: with transparent canvases, a zoom frame drew the page
 * box, the backdrop and every tile generation on top of each other.
 */
export function bitmapRendererOf(canvas: HTMLCanvasElement): ImageBitmapRenderingContext | null {
  let renderer = renderers.get(canvas);
  if (renderer === undefined) {
    renderer = null;
    try {
      const context = canvas.getContext('bitmaprenderer', { alpha: false }) as ImageBitmapRenderingContext | null;
      if (context && typeof context.transferFromImageBitmap === 'function') renderer = context;
    } catch {
      // No bitmap renderer: draw with 2D.
    }
    renderers.set(canvas, renderer);
  }
  return renderer;
}

/**
 * Show `picture` on the whole canvas, sizing it to the picture. An owned
 * bitmap goes to the canvas's bitmap renderer when it has one, which takes
 * it (no copy, at the draw or at the commit); any other is drawn with 2D.
 * Returns whether the canvas took the bitmap: the caller then must not use
 * or close it.
 */
export function presentBitmap(canvas: HTMLCanvasElement, picture: PictureBitmap): boolean {
  const renderer = bitmapRendererOf(canvas);
  if (renderer) {
    // A shared bitmap cannot be given away; callers copy first (`pictureBitmap({ copy })`).
    if (!picture.owned) return false;
    // The renderer shows the bitmap at its own size but leaves the canvas's
    // width and height as they were: size them first, as the 2D path does,
    // so code that reads them (and a resize, which may clear) sees the picture.
    if (canvas.width !== picture.bitmap.width) canvas.width = picture.bitmap.width;
    if (canvas.height !== picture.bitmap.height) canvas.height = picture.bitmap.height;
    renderer.transferFromImageBitmap(picture.bitmap);
    return true;
  }
  drawBitmap(canvas, picture.bitmap);
  return false;
}

/**
 * {@link bindPaintedImage} for a canvas: hidden until the picture is drawn,
 * `onPainted` after a frame presented it, and `onUnpainted` when unbound after
 * that. Returns the unbind.
 */
export function bindPaintedCanvas(
  canvas: HTMLCanvasElement,
  image: CanvasImageSource,
  callbacks: PaintedImageCallbacks,
): () => void {
  const controller = new AbortController();
  let cancelFrames: (() => void) | undefined;
  let painted = false;
  canvas.style.visibility = 'hidden';
  const copy = bitmapRendererOf(canvas) !== null;
  void pictureBitmap(image, controller.signal, { copy }).then(
    (picture) => {
      if (controller.signal.aborted) {
        if (picture.owned) picture.bitmap.close();
        return;
      }
      let taken = false;
      try {
        taken = presentBitmap(canvas, picture);
      } catch {
        // A bitmap closed meanwhile: stay hidden; the retained coverage stays.
        return;
      } finally {
        if (picture.owned && !taken) picture.bitmap.close();
      }
      canvas.style.visibility = 'visible';
      cancelFrames = afterPresented(() => {
        painted = true;
        callbacks.onPainted();
      });
    },
    () => {
      // Aborted or unavailable: remain hidden and retain fallback coverage.
    },
  );
  return () => {
    controller.abort();
    cancelFrames?.();
    canvas.style.visibility = 'hidden';
    if (painted) callbacks.onUnpainted();
  };
}
