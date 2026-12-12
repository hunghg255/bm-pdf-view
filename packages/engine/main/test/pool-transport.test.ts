/**
 * The PDFium worker pool (`PoolTransport`): render-only readers share a
 * document's bytes and render its pages while nobody changed it; the first
 * write sends everything back to the primary, where the writes are.
 *
 * Here every worker is an inline transport (PDFium in this thread), and the
 * readers open a plain copy of the bytes (`shareBytes`), as Node has no
 * `FileReaderSync` for a Blob.
 */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import type { WirePack, WorkerRequest, WorkerResponse } from '@bm-pdf-view/engine-core/runtime';
import { createPdfRuntime } from '@bm-pdf-view/engine-runtime';
import { LocalEngine } from '../src/LocalEngine';
import { InlineTransport } from '../src/transport/InlineTransport';
import { defaultWorkers, PoolTransport } from '../src/transport/PoolTransport';
import type { Transport } from '../src/transport/Transport';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => readFile(resolve(here, 'fixtures', name));

/** A transport that records the kinds of the requests it is sent. */
class Recording implements Transport {
  readonly kinds: string[] = [];
  constructor(private readonly inner: Transport) {}
  send(pack: WirePack<WorkerRequest>): void {
    this.kinds.push(pack.payload.kind);
    this.inner.send(pack);
  }
  onMessage(handler: (msg: WorkerResponse) => void): () => void {
    return this.inner.onMessage(handler);
  }
  terminate(): Promise<void> {
    return this.inner.terminate();
  }
  renders(): number {
    return this.kinds.filter((kind) => kind === 'pages.render').length;
  }
}

/**
 * A Blob whose bytes a fake `FileReaderSync` can read: Node has no
 * synchronous Blob read, so this stands in for what a browser worker does.
 */
class ReadableBlob extends Blob {
  constructor(
    readonly data: Uint8Array,
    readonly start = 0,
    readonly end = data.byteLength,
  ) {
    super([]);
  }
  override get size(): number {
    return this.end - this.start;
  }
  override slice(from = 0, to = this.size): Blob {
    return new ReadableBlob(this.data, this.start + from, this.start + Math.min(to, this.size));
  }
}
class FakeFileReaderSync {
  static reads = 0;
  readAsArrayBuffer(blob: ReadableBlob): ArrayBuffer {
    FakeFileReaderSync.reads++;
    return blob.data.slice(blob.start, blob.end).buffer;
  }
}

async function pooled(
  readers = 2,
  options: {
    failReader?: boolean;
    share?: (bytes: ArrayBuffer) => Blob | ArrayBuffer;
    idleMs?: number;
    minBytes?: number;
  } = {},
) {
  const primary = new Recording(new InlineTransport(await createPdfRuntime({ prefer: 'wasm' })));
  const spawned: Recording[] = [];
  const pool = new PoolTransport(primary, {
    readers,
    depth: 2,
    shareBytes: options.share ?? ((bytes) => bytes.slice(0)),
    minBytes: options.minBytes ?? 0,
    ...(options.idleMs !== undefined ? { idleMs: options.idleMs } : {}),
    spawnReader: async () => {
      if (options.failReader) throw new Error('no worker');
      const reader = new Recording(new InlineTransport(await createPdfRuntime({ prefer: 'wasm' })));
      spawned.push(reader);
      return reader;
    },
  });
  const engine = LocalEngine.fromTransport({ transport: pool, concurrency: 2 });
  return { engine, pool, primary, spawned };
}

async function until(check: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 5));
  }
}

const viewport = { kind: 'scale', scale: 0.5 } as const;

describe('the PDFium worker pool', () => {
  test('readers render a clean document, with the same pixels as the primary', async () => {
    const bytes = new Uint8Array(await fixture('two_page_sigfield.pdf'));
    const single = LocalEngine.fromTransport({
      transport: new InlineTransport(await createPdfRuntime({ prefer: 'wasm' })),
    });
    const reference = await single.open({ kind: 'bytes', id: 'ref', bytes: bytes.slice() });
    const refPages = (await reference.pages.list()).pages;

    const { engine, pool, primary, spawned } = await pooled(2);
    const doc = await engine.open({ kind: 'bytes', id: 'pooled', bytes: bytes.slice() });
    await until(() => pool.readersFor('pooled') === 2);
    expect(pool.capacity()).toBe(6);
    const pages = (await doc.pages.list()).pages;

    const rasters = await Promise.all(
      [0, 1, 0, 1, 0, 1].map((i) => doc.page(pages[i]!.ref).render.raw({ viewport })),
    );
    expect(spawned.reduce((n, reader) => n + reader.renders(), 0)).toBeGreaterThan(0);
    for (const [k, raster] of rasters.entries()) {
      const expected = await reference.page(refPages[k % 2]!.ref).render.raw({ viewport });
      expect(raster.width).toBe(expected.width);
      expect(new Uint8Array(raster.data)).toEqual(new Uint8Array(expected.data));
    }
    // Everything but the renders stays on the primary.
    for (const reader of spawned) {
      expect(new Set(reader.kinds)).toEqual(new Set(['open.sharedBase', 'pages.render']));
    }
    expect(primary.kinds).toContain('pages.list');
    await engine.destroy();
    await single.destroy();
  });

  test('a reader range-reads a shared Blob, in chunks, and draws the same pixels', async () => {
    const bytes = new Uint8Array(await fixture('two_page_sigfield.pdf'));
    (globalThis as { FileReaderSync?: unknown }).FileReaderSync = FakeFileReaderSync;
    try {
      const plain = await pooled(1);
      const a = await plain.engine.open({ kind: 'bytes', id: 'a', bytes: bytes.slice() });
      await until(() => plain.pool.readersFor('a') === 1);
      const { engine, pool, spawned } = await pooled(1, {
        share: (buffer) => new ReadableBlob(new Uint8Array(buffer.slice(0))),
      });
      const b = await engine.open({ kind: 'bytes', id: 'b', bytes: bytes.slice() });
      await until(() => pool.readersFor('b') === 1);
      const pagesA = (await a.pages.list()).pages;
      const pagesB = (await b.pages.list()).pages;
      for (const i of [0, 1]) {
        const expected = await a.page(pagesA[i]!.ref).render.raw({ viewport });
        const actual = await b.page(pagesB[i]!.ref).render.raw({ viewport });
        expect(new Uint8Array(actual.data)).toEqual(new Uint8Array(expected.data));
      }
      expect(spawned[0]!.renders()).toBe(2);
      expect(FakeFileReaderSync.reads).toBeGreaterThan(0);
      await engine.destroy();
      await plain.engine.destroy();
    } finally {
      delete (globalThis as { FileReaderSync?: unknown }).FileReaderSync;
    }
  });

  test('a write sends every later render to the primary, which shows the change', async () => {
    const bytes = new Uint8Array(await fixture('hello_world.pdf'));
    const { engine, pool, primary, spawned } = await pooled(1);
    const doc = await engine.open(
      { kind: 'bytes', id: 'written', bytes: bytes.slice() },
      { scope: ['*'] },
    );
    await until(() => pool.readersFor('written') === 1);
    const ref = (await doc.pages.list()).pages[0]!.ref;
    const before = await doc.page(ref).render.raw({ viewport, includeAnnotations: true });
    expect(spawned[0]!.renders()).toBe(1);

    await doc.page(ref).annotations.create({
      subtype: 'square',
      box: { x: 10, y: 10, width: 200, height: 200 },
      color: '#FF0000',
      interiorColor: '#FF0000',
    } as never);
    expect(pool.readersFor('written')).toBe(0);
    expect(pool.capacity()).toBe(2);

    const primaryRenders = primary.renders();
    const after = await doc.page(ref).render.raw({ viewport, includeAnnotations: true });
    expect(spawned[0]!.renders()).toBe(1); // never again on the reader
    expect(primary.renders()).toBe(primaryRenders + 1);
    expect(new Uint8Array(after.data)).not.toEqual(new Uint8Array(before.data));
    await engine.destroy();
  });

  test('an idle reader is retired, and started again with the document reopened', async () => {
    const bytes = new Uint8Array(await fixture('two_page_sigfield.pdf'));
    const { engine, pool, primary, spawned } = await pooled(1, { idleMs: 50 });
    const doc = await engine.open({ kind: 'bytes', id: 'idle', bytes: bytes.slice() });
    await until(() => pool.readersFor('idle') === 1);
    const ref = (await doc.pages.list()).pages[1]!.ref;
    const first = await doc.page(ref).render.raw({ viewport });
    expect(spawned[0]!.renders()).toBe(1);

    await until(() => pool.retired === 1);
    expect(pool.liveReaders()).toBe(0);
    expect(pool.readersFor('idle')).toBe(0);
    expect(pool.capacity()).toBe(2);

    // The primary serves the render that finds no reader, and the reader starts again.
    const primaryRenders = primary.renders();
    const meanwhile = await doc.page(ref).render.raw({ viewport });
    expect(primary.renders()).toBe(primaryRenders + 1);
    await until(() => pool.readersFor('idle') === 1);
    expect(spawned).toHaveLength(2);
    const again = await doc.page(ref).render.raw({ viewport });
    expect(spawned[1]!.renders()).toBe(1);
    expect(new Uint8Array(meanwhile.data)).toEqual(new Uint8Array(first.data));
    expect(new Uint8Array(again.data)).toEqual(new Uint8Array(first.data));
    await engine.destroy();
  });

  test('a small document starts no reader: it renders on the primary alone', async () => {
    const bytes = new Uint8Array(await fixture('two_page_sigfield.pdf'));
    const { engine, pool, primary, spawned } = await pooled(2, { minBytes: bytes.byteLength + 1 });
    const doc = await engine.open({ kind: 'bytes', id: 'small', bytes: bytes.slice() });
    const pages = (await doc.pages.list()).pages;
    await doc.page(pages[0]!.ref).render.raw({ viewport });
    expect(spawned).toHaveLength(0);
    expect(pool.liveReaders()).toBe(0);
    expect(pool.capacity()).toBe(2);
    expect(primary.renders()).toBe(1);
    await engine.destroy();
  });

  test('the default worker count follows the cores, and the device memory', () => {
    expect(defaultWorkers(1, undefined)).toBe(1);
    expect(defaultWorkers(2, undefined)).toBe(1);
    expect(defaultWorkers(3, undefined)).toBe(1);
    expect(defaultWorkers(4, undefined)).toBe(2);
    expect(defaultWorkers(5, undefined)).toBe(3);
    expect(defaultWorkers(16, undefined)).toBe(3);
    expect(defaultWorkers(16, 8)).toBe(3);
    expect(defaultWorkers(16, 4)).toBe(2);
    expect(defaultWorkers(16, 2)).toBe(1);
    expect(defaultWorkers(2, 4)).toBe(1);
  });

  test('closing a document closes it on the readers too', async () => {
    const bytes = new Uint8Array(await fixture('hello_world.pdf'));
    const { engine, pool, spawned } = await pooled(1);
    const doc = await engine.open({ kind: 'bytes', id: 'closed', bytes: bytes.slice() });
    await until(() => pool.readersFor('closed') === 1);
    await doc.close();
    await until(() => spawned[0]!.kinds.includes('close'));
    expect(pool.readersFor('closed')).toBe(0);
    await engine.destroy();
  });

  test('fonts registered before a reader starts reach it before its first open', async () => {
    const font = new Uint8Array(await fixture('Roboto-Regular.ttf'));
    const bytes = new Uint8Array(await fixture('hello_world.pdf'));
    const { engine, pool, spawned } = await pooled(1);
    await engine.fonts.register({ key: 'roboto', data: font });
    await engine.open({ kind: 'bytes', id: 'fonts', bytes: bytes.slice() });
    await until(() => pool.readersFor('fonts') === 1);
    const kinds = spawned[0]!.kinds;
    expect(kinds.indexOf('fonts.register')).toBeGreaterThanOrEqual(0);
    expect(kinds.indexOf('fonts.register')).toBeLessThan(kinds.indexOf('open.sharedBase'));
    await engine.destroy();
  });

  test('a reader that cannot start leaves the primary to render', async () => {
    const bytes = new Uint8Array(await fixture('hello_world.pdf'));
    const { engine, pool, primary } = await pooled(2, { failReader: true });
    const doc = await engine.open({ kind: 'bytes', id: 'alone', bytes: bytes.slice() });
    const ref = (await doc.pages.list()).pages[0]!.ref;
    await doc.page(ref).render.raw({ viewport });
    expect(pool.readersFor('alone')).toBe(0);
    expect(primary.renders()).toBe(1);
    await engine.destroy();
  });

  test('a locked document is never shared', async () => {
    const bytes = new Uint8Array(await fixture('encrypted.pdf'));
    const { engine, pool } = await pooled(1);
    await engine.open({ kind: 'bytes', id: 'locked', bytes: bytes.slice() });
    await new Promise((r) => setTimeout(r, 50));
    expect(pool.readersFor('locked')).toBe(0);
    await engine.destroy();
  });
});
