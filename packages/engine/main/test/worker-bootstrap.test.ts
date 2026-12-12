/**
 * The worker boot takes exactly what the main thread decided — a URL for the
 * runtime to stream, or bytes — and never fetches or retries on its own: a
 * missing wasm is a build or configuration problem, reported with the fix.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { startEngineWorker, type EngineWorkerInit, type WorkerBootTiming } from '../src/worker/bootstrap';

vi.mock('@bm-pdf-view/engine-runtime', () => ({ createPdfRuntime: vi.fn() }));
vi.mock('@bm-pdf-view/engine-services', () => ({
  WorkerHost: class {
    receive(): void {}
  },
}));

import { createPdfRuntime } from '@bm-pdf-view/engine-runtime';

const createRuntimeMock = vi.mocked(createPdfRuntime);

/** Minimal DedicatedWorkerGlobalScope double: init in, handshake out. */
function makeScope() {
  const posted: Array<Record<string, unknown>> = [];
  const scope = {
    onmessage: null as ((e: { data: unknown }) => void) | null,
    postMessage: (msg: unknown) => {
      posted.push(msg as Record<string, unknown>);
    },
  };
  startEngineWorker(scope as unknown as DedicatedWorkerGlobalScope);
  const init = (msg: EngineWorkerInit) => scope.onmessage!({ data: msg });
  const settled = () =>
    vi.waitFor(() => {
      if (posted.length === 0) throw new Error('no handshake yet');
    });
  return { posted, init, settled };
}

const okResponse = (bytes = 8) =>
  ({ ok: true, arrayBuffer: async () => new ArrayBuffer(bytes) }) as unknown as Response;
const notFound = () => ({ ok: false, status: 404 }) as unknown as Response;

let fetchMock: ReturnType<typeof vi.fn>;
let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  createRuntimeMock.mockReset();
  createRuntimeMock.mockResolvedValue({} as never);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('engine worker boot — wasm source handling', () => {
  test('explicit source (no fallback): the URL goes straight to the runtime, nothing is fetched here', async () => {
    const { posted, init, settled } = makeScope();
    init({ kind: 'init', wasmUrl: 'https://self.host/embedpdf.wasm' });
    await settled();

    expect(posted[0]).toMatchObject({ kind: 'ready' });
    // When it got through its boot, for the page's performance timeline.
    const timing = posted[0].timing as WorkerBootTiming;
    expect(timing.script).toBeLessThanOrEqual(timing.init);
    expect(timing.init).toBeLessThanOrEqual(timing.ready);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createRuntimeMock).toHaveBeenCalledWith({
      prefer: 'wasm',
      wasmUrl: 'https://self.host/embedpdf.wasm',
      wasmBinary: undefined,
      // The worker compiles the URL itself (streaming, timed) through Emscripten's hook.
      wasm: { instantiateWasm: expect.any(Function) },
    });
  });

  test('a module the page compiled is only instantiated', async () => {
    const { posted, init, settled } = makeScope();
    const module = { compiled: true } as unknown as WebAssembly.Module;
    const instance = { exports: {} } as WebAssembly.Instance;
    const instantiate = vi.spyOn(WebAssembly, 'instantiate').mockResolvedValue(instance as never);
    createRuntimeMock.mockImplementationOnce(async (options) => {
      const hook = (options as { wasm: { instantiateWasm: Function } }).wasm.instantiateWasm;
      await new Promise<void>((resolve) =>
        hook({ env: {} }, (got: unknown, from: unknown) => {
          expect(got).toBe(instance);
          expect(from).toBe(module);
          resolve();
        }),
      );
      return {} as never;
    });
    init({ kind: 'init', wasmUrl: 'https://app.example/assets/embedpdf.wasm', wasmModule: module });
    await settled();

    expect(posted[0]).toMatchObject({ kind: 'ready' });
    expect(instantiate).toHaveBeenCalledWith(module, { env: {} });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('a load failure reports the URL and names the portable entry and assetsUrl', async () => {
    createRuntimeMock.mockRejectedValueOnce(new Error('failed to fetch: HTTP 404'));
    const { posted, init, settled } = makeScope();
    init({ kind: 'init', wasmUrl: 'https://app.example/lib/embedpdf.wasm' });
    await settled();

    expect(posted[0].kind).toBe('init-error');
    const error = String(posted[0].error);
    expect(error).toContain('https://app.example/lib/embedpdf.wasm');
    expect(error).toContain('@bm-pdf-view/engine/portable');
    expect(error).toContain('assetsUrl');
    expect(error).toContain('HTTP 404');
    // The worker itself never fetched anything, and never warned about a CDN.
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  test('caller-supplied wasmBinary reaches the runtime as-is', async () => {
    const { posted, init, settled } = makeScope();
    const bytes = new ArrayBuffer(4);
    init({
      kind: 'init',
      wasmUrl: 'https://app.example/assets/embedpdf.wasm',
      wasmBinary: bytes,
    });
    await settled();

    expect(posted[0]).toMatchObject({ kind: 'ready' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createRuntimeMock.mock.calls[0][0]!.wasmBinary).toBe(bytes);
    // Bytes in hand: the glue instantiates them, no hook.
    expect(createRuntimeMock.mock.calls[0][0]!.wasm).toBeUndefined();
  });
});
