/**
 * The worker-thread bootstrap, shared by the two worker deliveries:
 *
 *   - `./worker-entry.ts` — shipped as raw TS source (`@bm-pdf-view/engine/worker-entry`),
 *     compiled by the consumer's bundler (Vite `?worker`, manual `new Worker`).
 *   - `workers/embedpdf-worker.js` — a self-contained built artifact (Emscripten
 *     glue statically bundled), used two ways: stringified into
 *     `workers/embedpdf-worker.source.js` for the default inline-blob spawn, and
 *     copied verbatim by strict-CSP users as a same-origin static worker.
 *
 * Boot is init-driven: the worker does nothing until the main thread posts
 * `{ kind: 'init', wasmUrl?, wasmBinary? }` (see resolveWasmSource — the main
 * thread decides where the wasm comes from; the worker never guesses). Then it
 * creates the WASM runtime in this thread, wires a {@link WorkerHost} to
 * `postMessage`, and answers with the `ready` / `init-error` handshake that
 * `BrowserWorkerTransport.spawn` waits on.
 *
 * Messages posted before the worker script finishes evaluating are buffered by
 * the platform (a dedicated worker's port is enabled after the initial run),
 * so the main thread may post `init` immediately after `new Worker(...)`.
 */
import type { WirePack, WorkerResponse } from '@bm-pdf-view/engine-core/runtime';
import { WorkerHost } from '@bm-pdf-view/engine-services';
import { createPdfRuntime } from '@bm-pdf-view/engine-runtime';

import type { WorkerRequest } from './protocol';

/** The first message every engine worker expects. */
export interface EngineWorkerInit {
  kind: 'init';
  /** Absolute URL of `embedpdf.wasm`. Omitted = the Emscripten glue resolves it
   *  as a sibling of the worker script (`import.meta.url`). */
  wasmUrl?: string;
  /** Pre-fetched `embedpdf.wasm` bytes (transferred) — wins over `wasmUrl`. */
  wasmBinary?: ArrayBuffer;
  /**
   * `embedpdf.wasm` already compiled by the page (from `wasmUrl`, while this
   * worker's script loaded): only instantiated here. Wins over both.
   */
  wasmModule?: WebAssembly.Module;
}

/**
 * When the worker got through its boot, in ms since the epoch
 * (`performance.timeOrigin + performance.now()`, so the page can place them
 * on its own timeline). Sent with `ready`; the page turns them into
 * `bm-pdf-view:*` performance measures.
 */
export interface WorkerBootTiming {
  /** The worker's script started running (it was fetched and parsed). */
  script: number;
  /** The init message arrived. */
  init: number;
  /** This worker started fetching `embedpdf.wasm` (absent: it did not fetch it). */
  wasmFetch?: number;
  /** The last byte of `embedpdf.wasm` arrived (Resource Timing; absent where unknown). */
  wasmLoaded?: number;
  /** Bytes of `embedpdf.wasm` that came over the network (0: from the HTTP cache). */
  wasmTransferred?: number;
  /** The wasm was compiled and instantiated. */
  wasmReady?: number;
  /** The runtime answered: Emscripten's start and the function table are done. */
  ready: number;
}

const epochNow = (): number => performance.timeOrigin + performance.now();

/** When this module (the worker's script) started running. */
const scriptStart = typeof performance === 'undefined' ? 0 : epochNow();

/**
 * Arm the engine worker in the current {@link DedicatedWorkerGlobalScope}:
 * wait for the init message, boot the runtime with the wasm source it
 * carries, then post `{ kind: 'ready', timing }` (or `{ kind: 'init-error' }`).
 */
export function startEngineWorker(scope: DedicatedWorkerGlobalScope): void {
  scope.onmessage = (event: MessageEvent) => {
    const data = event.data as EngineWorkerInit | undefined;
    if (!data || typeof data !== 'object' || data.kind !== 'init') return;
    boot(scope, data);
  };
}

function boot(scope: DedicatedWorkerGlobalScope, init: EngineWorkerInit): void {
  const timing: Partial<WorkerBootTiming> = { script: scriptStart, init: epochNow() };
  (async () => {
    const source = resolveBootSource(init);
    // The glue cannot hear of a failure in its `instantiateWasm` hook: it is raced here.
    let hookFailed!: (error: unknown) => void;
    const failure = new Promise<never>((_, reject) => (hookFailed = reject));
    const runtime = await Promise.race([
      createPdfRuntime({
        prefer: 'wasm',
        wasmUrl: source.wasmUrl,
        wasmBinary: source.wasmBinary,
        wasm: instantiateHook(source, timing, hookFailed),
      }),
      failure,
    ]);
    // The host hands us a `WirePack<WorkerResponse>` — payload plus the
    // transfer manifest the producing handler declared. We forward both
    // straight to `postMessage`'s second argument so any declared buffers
    // move zero-copy back to the main thread.
    const bitmaps = createBitmapReplies(scope);
    const host = new WorkerHost(
      runtime,
      (pack: WirePack<WorkerResponse>) => {
        if (bitmaps.reply(pack)) return;
        scope.postMessage(pack.payload, pack.transfer as Transferable[]);
      },
      { ownsRequestBytes: true },
    );

    scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
      bitmaps.note(event.data);
      host.receive(event.data);
    };

    timing.ready = epochNow();
    scope.postMessage({ kind: 'ready', timing });
  })().catch((err) => {
    scope.postMessage({ kind: 'init-error', error: describeBootError(err, init) });
  });
}

/**
 * Page renders asked in the `'bitmap'` format leave this worker decoded: the
 * raster becomes an `ImageBitmap` here (`createImageBitmap` copies the pixels
 * on this thread) and is transferred, so the page's main thread never copies,
 * encodes nor decodes them; it only draws the bitmap. Where this thread can't
 * make one, the raster goes as it is and the main thread falls back.
 */
export function createBitmapReplies(scope: Pick<DedicatedWorkerGlobalScope, 'postMessage'>): {
  /** Remember a request that wants its raster as a bitmap. */
  note(request: WorkerRequest): void;
  /** Send `pack` as a bitmap reply if it answers such a request: true when taken. */
  reply(pack: WirePack<WorkerResponse>): boolean;
} {
  const wanted = new Set<number>();
  const supported =
    typeof createImageBitmap === 'function' && typeof ImageData === 'function';
  return {
    note(request) {
      if (!supported || request?.kind !== 'pages.render') return;
      if ((request.options as { format?: string } | undefined)?.format === 'bitmap') {
        wanted.add(request.jobId);
      }
    },
    reply(pack) {
      const response = pack.payload;
      if (!response || !wanted.delete(response.jobId)) return false;
      if (response.kind !== 'resolve' || response.result.tag !== 'pages.render') return false;
      const result = response.result;
      const raster = result.raster;
      if (raster.stride !== raster.width * 4 || raster.data.byteLength === 0) return false;
      const image = new ImageData(
        new Uint8ClampedArray(raster.data),
        raster.width,
        raster.height,
      );
      const send = (bitmap: ImageBitmap) =>
        scope.postMessage(
          { ...response, result: { ...result, raster: { ...raster, data: new ArrayBuffer(0), bitmap } } },
          [bitmap],
        );
      // Synchronous where it can be: this thread starts its next render right
      // after this reply, and an async createImageBitmap would only resolve
      // once that render yields, holding the picture back a whole render.
      const sync = syncBitmap(image);
      if (sync) {
        send(sync);
        // The bitmap holds the pixels now. A page's raster is megabytes, and a
        // fast scroll makes them quicker than this thread collects garbage.
        (raster.data as ArrayBuffer & { transfer?(length: number): ArrayBuffer }).transfer?.(0);
        return true;
      }
      createImageBitmap(image).then(send, () =>
        scope.postMessage(response, pack.transfer as Transferable[]),
      );
      return true;
    },
  };
}

let bitmapCanvas: OffscreenCanvas | null = null;
let bitmapCanvasBroken = false;

/** The pixels as a bitmap, made now (an OffscreenCanvas), or null where that can't be done. */
function syncBitmap(image: ImageData): ImageBitmap | null {
  if (bitmapCanvasBroken || typeof OffscreenCanvas === 'undefined') return null;
  try {
    bitmapCanvas ??= new OffscreenCanvas(image.width, image.height);
    if (bitmapCanvas.width !== image.width) bitmapCanvas.width = image.width;
    if (bitmapCanvas.height !== image.height) bitmapCanvas.height = image.height;
    const context = bitmapCanvas.getContext('2d');
    if (!context) throw new Error('no 2d context');
    context.putImageData(image, 0, 0);
    return bitmapCanvas.transferToImageBitmap();
  } catch {
    bitmapCanvasBroken = true;
    return null;
  }
}

/**
 * What `createPdfRuntime` receives: exactly what the main thread decided —
 * a URL (the Emscripten glue fetches and compiles it streaming) or bytes.
 * The worker never fetches on its own and never retries elsewhere: a
 * missing wasm is a build or configuration problem, reported as such.
 */
function resolveBootSource(init: EngineWorkerInit): {
  wasmUrl?: string;
  wasmBinary?: ArrayBuffer;
  wasmModule?: WebAssembly.Module;
} {
  return { wasmUrl: init.wasmUrl, wasmBinary: init.wasmBinary, wasmModule: init.wasmModule };
}

/**
 * Emscripten's `instantiateWasm`, where the worker knows its wasm: a module
 * the page compiled is only instantiated; a URL is compiled streaming, as the
 * glue would, timed. Nothing (the glue's own loading) for bytes or for a
 * sibling of the worker script.
 */
function instantiateHook(
  source: ReturnType<typeof resolveBootSource>,
  timing: Partial<WorkerBootTiming>,
  fail: (error: unknown) => void,
): Record<string, unknown> | undefined {
  const { wasmModule, wasmUrl } = source;
  if (!wasmModule && (!wasmUrl || source.wasmBinary)) return undefined;
  return {
    instantiateWasm(
      imports: WebAssembly.Imports,
      receive: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void,
    ) {
      void (async () => {
        let instance: WebAssembly.Instance;
        let module: WebAssembly.Module;
        if (wasmModule) {
          module = wasmModule;
          instance = await WebAssembly.instantiate(wasmModule, imports);
        } else {
          ({ instance, module } = await instantiateFromUrl(wasmUrl!, imports, timing));
        }
        timing.wasmReady = epochNow();
        receive(instance, module);
      })().catch(fail);
      return {};
    },
  };
}

/** Fetch and compile streaming (`application/wasm`), else from the bytes; timed. */
async function instantiateFromUrl(
  url: string,
  imports: WebAssembly.Imports,
  timing: Partial<WorkerBootTiming>,
): Promise<WebAssembly.WebAssemblyInstantiatedSource> {
  timing.wasmFetch = epochNow();
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  let result: WebAssembly.WebAssemblyInstantiatedSource;
  if (typeof WebAssembly.instantiateStreaming === 'function') {
    try {
      result = await WebAssembly.instantiateStreaming(response.clone(), imports);
    } catch {
      // A server that sends another Content-Type than `application/wasm`.
      result = await WebAssembly.instantiate(await response.arrayBuffer(), imports);
    }
  } else {
    result = await WebAssembly.instantiate(await response.arrayBuffer(), imports);
  }
  noteWasmResource(url, timing);
  return result;
}

/** The wasm's last byte and transferred size, from Resource Timing, when the browser has them. */
function noteWasmResource(url: string, timing: Partial<WorkerBootTiming>): void {
  const entry = performance.getEntriesByName?.(url, 'resource').at(-1) as
    | PerformanceResourceTiming
    | undefined;
  if (!entry || entry.responseEnd <= 0) return;
  timing.wasmLoaded = performance.timeOrigin + entry.responseEnd;
  timing.wasmTransferred = entry.transferSize;
}

function describeBootError(err: unknown, init: EngineWorkerInit): string {
  const detail = String((err as Error)?.stack ?? err);
  if (init.wasmBinary) return detail;
  const source = init.wasmUrl
    ? `failed to load embedpdf.wasm from ${init.wasmUrl}`
    : 'failed to load embedpdf.wasm (resolved relative to the worker script)';
  return (
    `${source}. Your build did not ship the wasm at that location — either import ` +
    `\`localEngine\` from \`@bm-pdf-view/engine/portable\` (the wasm travels inside your build), ` +
    `or self-host the file and pass \`assetsUrl\`/\`wasmUrl\` to localEngine(), or provide ` +
    `the bytes via \`wasmBinary\`. See https://www.embedpdf.com/docs/viewer/self-hosting — ${detail}`
  );
}
