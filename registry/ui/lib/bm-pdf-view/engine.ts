import { localEngine, type LocalEngine } from '@bm-pdf-view/engine';

let shared: LocalEngine | null = null;

/**
 * The app's one local engine (PDFium WebAssembly in a Web Worker), made on first use and shared
 * by every viewer. Creating it is free: PDFium boots when the first document opens, or at
 * {@link preloadEngine}.
 */
export function sharedEngine(): LocalEngine {
  shared ??= localEngine();
  return shared;
}

/**
 * Boot the shared engine now: start its worker and download and compile the WebAssembly, so
 * the first document opens on a running engine. Call it once when the app starts (next to
 * `createRoot`, or once the user has signed in), before anyone opens a PDF; every viewer on
 * {@link sharedEngine} then opens its document without waiting for the boot. Resolves once the
 * engine is up (it never rejects: a failed boot fails the documents opened on it, with the
 * reason).
 */
export function preloadEngine(): Promise<void> {
  return sharedEngine().warmup();
}
