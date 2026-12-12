/**
 * The engine's boot on the page's performance timeline: each worker's start becomes a few
 * `bm-pdf-view:*` performance measures (DevTools' Performance panel shows them under Timings;
 * `performance.getEntriesByType('measure')` reads them):
 *
 *   bm-pdf-view:boot           from the boot's start to the worker's `ready`
 *   bm-pdf-view:worker-script  from `new Worker()` to its script running (fetch + parse)
 *   bm-pdf-view:wasm-download  `embedpdf.wasm` from request to last byte (`detail.cached`)
 *   bm-pdf-view:wasm-compile   from the last byte to the compiled module (compiling streams with
 *                              the download, so this is what was left after it)
 *   bm-pdf-view:wasm-instantiate  instantiating a module compiled by the page
 *   bm-pdf-view:runtime-init   Emscripten's start and PDFium's function table
 *
 * Each has `detail.worker`: `'primary'` for the first worker of an engine, `'reader'` for the
 * render-only ones. Nothing here runs per page or per render: one measure per boot step.
 */
import type { WorkerBootTiming } from './worker/bootstrap';

/** The page's own wasm download and compile (see `compileOnPage` in index.ts), page-relative ms. */
export interface PageCompileTiming {
  fetch: number;
  loaded?: number;
  transferred?: number;
  compiled: number;
}

export interface BootTimeline {
  /** The boot started (page ms). */
  start: number;
  /** `new Worker()` returned (page ms). */
  workerCreated: number;
  /** The worker said `ready` (page ms). */
  ready: number;
  worker?: WorkerBootTiming;
  page?: PageCompileTiming;
  role: 'primary' | 'reader';
}

const canMeasure = (): boolean =>
  typeof performance !== 'undefined' &&
  typeof performance.measure === 'function' &&
  typeof performance.timeOrigin === 'number';

/** Page-relative ms of an epoch time from a worker. */
const fromEpoch = (epoch: number): number => epoch - performance.timeOrigin;

function measure(name: string, start: number, end: number | undefined, detail: object): void {
  if (end === undefined || !(end >= start)) return;
  try {
    performance.measure(`bm-pdf-view:${name}`, { start, end, detail });
  } catch {
    // An old browser without the options form: no timeline, nothing else lost.
  }
}

export function recordBoot(timeline: BootTimeline): void {
  if (!canMeasure()) return;
  const { worker, page, role } = timeline;
  const detail = { worker: role };
  measure('boot', timeline.start, timeline.ready, detail);
  if (!worker) return;
  const script = fromEpoch(worker.script);
  measure('worker-script', timeline.workerCreated, script, detail);
  let wasmDone: number | undefined;
  if (page) {
    measure('wasm-download', page.fetch, page.loaded, { ...detail, cached: page.transferred === 0 });
    measure('wasm-compile', page.loaded ?? page.fetch, page.compiled, detail);
    if (worker.wasmReady !== undefined) {
      wasmDone = fromEpoch(worker.wasmReady);
      measure('wasm-instantiate', Math.max(page.compiled, fromEpoch(worker.init)), wasmDone, detail);
    }
  } else if (worker.wasmFetch !== undefined && worker.wasmReady !== undefined) {
    const fetched = fromEpoch(worker.wasmFetch);
    const loaded = worker.wasmLoaded === undefined ? undefined : fromEpoch(worker.wasmLoaded);
    wasmDone = fromEpoch(worker.wasmReady);
    measure('wasm-download', fetched, loaded, { ...detail, cached: worker.wasmTransferred === 0 });
    measure('wasm-compile', loaded ?? fetched, wasmDone, detail);
  }
  measure('runtime-init', wasmDone ?? fromEpoch(worker.init), fromEpoch(worker.ready), detail);
}
