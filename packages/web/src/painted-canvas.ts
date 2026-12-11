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
 * decoded from its bytes (off the main thread). Rejects when `signal` aborts.
 */
export async function pictureBitmap(
  image: CanvasImageSource,
  signal: AbortSignal,
): Promise<PictureBitmap> {
  const own = image.source?.kind === 'bitmap' ? image.source.bitmap : undefined;
  if (own) return { bitmap: own, owned: false };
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
  void pictureBitmap(image, controller.signal).then(
    ({ bitmap, owned }) => {
      if (controller.signal.aborted) {
        if (owned) bitmap.close();
        return;
      }
      try {
        drawBitmap(canvas, bitmap);
      } catch {
        // A bitmap closed meanwhile: stay hidden; the retained coverage stays.
        return;
      } finally {
        if (owned) bitmap.close();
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
