/**
 * Where a large document's bytes are read from (`DocumentBytes`): a buffer in
 * place, or small blobs read whole, with the same bytes either way; and a file
 * that can no longer be read is an error, never a page drawn without it.
 */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { WirePack, WorkerRequest, WorkerResponse } from '@bm-pdf-view/engine-core/runtime';
import { createPdfRuntime } from '@bm-pdf-view/engine-runtime';
import { DocumentBytes } from '../../services/src/worker-host/documentBytes';
import { LocalEngine } from '../src/LocalEngine';
import { InlineTransport } from '../src/transport/InlineTransport';
import { PoolTransport } from '../src/transport/PoolTransport';
import type { Transport } from '../src/transport/Transport';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = async (name: string) =>
  new Uint8Array(await readFile(resolve(here, 'fixtures', name)));

/** A blob a fake `FileReaderSync` can read, as Node has none; `lost` once the browser can't. */
class FakeBlob extends Blob {
  lost = false;
  constructor(readonly data: Uint8Array<ArrayBuffer>) {
    super([data]);
  }
  override slice(from?: number, to?: number): Blob {
    const part = super.slice(from, to);
    if (this.lost) part.arrayBuffer = () => Promise.reject(new Error('NotReadableError'));
    return part;
  }
}
let reads = 0;
class FakeFileReaderSync {
  readAsArrayBuffer(blob: FakeBlob): ArrayBuffer {
    reads++;
    if (blob.lost) throw new Error('NotReadableError');
    return blob.data.slice().buffer;
  }
}
const inBlobs = (bytes: Uint8Array, size: number): FakeBlob[] => {
  const blobs: FakeBlob[] = [];
  for (let at = 0; at < bytes.length; at += size) blobs.push(new FakeBlob(bytes.slice(at, at + size)));
  return blobs;
};

const scope = globalThis as { FileReaderSync?: unknown };
beforeEach(() => {
  reads = 0;
  scope.FileReaderSync = FakeFileReaderSync;
});
afterEach(() => {
  delete scope.FileReaderSync;
});

const sample = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) & 255);

describe('DocumentBytes', () => {
  test('blobs give the bytes a buffer does, at and across every boundary', () => {
    const buffer = new DocumentBytes(sample.slice().buffer);
    const blobs = new DocumentBytes(inBlobs(sample, 64));
    expect(blobs.size).toBe(1000);
    for (const offset of [0, 1, 63, 64, 65, 500, 960, 999]) {
      for (const length of [0, 1, 2, 63, 64, 65, 200, 1000]) {
        if (offset + length > 1000) continue;
        expect([...blobs.read(offset, length)]).toEqual([...buffer.read(offset, length)]);
      }
    }
  });

  test('more blobs than are kept are read again, with the same bytes', () => {
    const blobs = new DocumentBytes(inBlobs(sample, 10));
    for (let pass = 0; pass < 2; pass++) {
      for (let at = 0; at < 1000; at += 10) {
        expect([...blobs.read(at, 10)]).toEqual([...sample.slice(at, at + 10)]);
      }
    }
    expect(reads).toBe(200);
  });

  test('it moves to the blobs once nothing reads it, and frees the buffer', async () => {
    const buffer = sample.slice().buffer;
    const bytes = new DocumentBytes(buffer, true);
    bytes.read(0, 1);
    let moved = false;
    const moving = bytes.moveTo(inBlobs(sample, 64), 60).then((done) => (moved = done));
    await new Promise((r) => setTimeout(r, 20));
    expect(moved).toBe(false);
    expect([...bytes.read(5, 100)]).toEqual([...sample.slice(5, 105)]);
    expect(reads).toBe(0);
    expect(await moving).toBe(true);
    expect(buffer.byteLength).toBe(0);
    expect([...bytes.read(5, 100)]).toEqual([...sample.slice(5, 105)]);
    expect(reads).toBeGreaterThan(0);
  });

  test('a blob the browser could not store leaves it on its buffer', async () => {
    const blobs = inBlobs(sample, 64);
    blobs[7]!.lost = true;
    const buffer = sample.slice().buffer;
    const bytes = new DocumentBytes(buffer, true);
    expect(await bytes.moveTo(blobs, 0)).toBe(false);
    expect(buffer.byteLength).toBe(1000);
    expect([...bytes.read(0, 1000)]).toEqual([...sample]);
    expect(bytes.failure).toBeNull();
  });

  test('a read that fails is remembered', () => {
    const blobs = inBlobs(sample, 64);
    const bytes = new DocumentBytes(blobs);
    bytes.read(0, 10);
    expect(bytes.failure).toBeNull();
    blobs[3]!.lost = true;
    expect(() => bytes.read(200, 10)).toThrow();
    expect(bytes.failure).toBeInstanceOf(Error);
  });
});

describe('a reader that loses the document', () => {
  test('answers nothing from it: the primary draws the render, with the right pixels', async () => {
    const file = await fixture('jpx_resolution_levels.pdf');
    const viewport = { kind: 'scale', scale: 0.5 } as const;
    const alone = LocalEngine.fromTransport({
      transport: new InlineTransport(await createPdfRuntime({ prefer: 'wasm' })),
    });
    const reference = await alone.open({ kind: 'bytes', id: 'ref', bytes: file.slice() });
    const expected = await reference
      .page((await reference.pages.list()).pages.at(-1)!.ref)
      .render.raw({ viewport });

    const drawn: string[] = [];
    const watched = (name: string, inner: Transport): Transport => ({
      send(pack: WirePack<WorkerRequest>) {
        if (pack.payload.kind === 'pages.render') drawn.push(name);
        inner.send(pack);
      },
      onMessage: (handler: (msg: WorkerResponse) => void) => inner.onMessage(handler),
      terminate: () => inner.terminate(),
    });
    let blobs: FakeBlob[] = [];
    const inline = async () => new InlineTransport(await createPdfRuntime({ prefer: 'wasm' }));
    const pool = new PoolTransport(watched('primary', await inline()), {
      readers: 1,
      depth: 2,
      minBytes: 0,
      // Blobs so small that what the reader kept is never enough.
      shareBytes: (bytes) => (blobs = inBlobs(new Uint8Array(bytes.slice(0)), 16)),
      spawnReader: async () => watched('reader', await inline()),
    });
    const engine = LocalEngine.fromTransport({ transport: pool, concurrency: 2 });
    const doc = await engine.open({ kind: 'bytes', id: 'lost', bytes: file.slice() });
    while (pool.readersFor('lost') === 0) await new Promise((r) => setTimeout(r, 5));
    const page = (await doc.pages.list()).pages.at(-1)!.ref;
    for (const blob of blobs) blob.lost = true;
    const raster = await doc.page(page).render.raw({ viewport });
    expect(new Uint8Array(raster.data)).toEqual(new Uint8Array(expected.data));
    expect(drawn).toEqual(['reader', 'primary']);
    expect(pool.readersFor('lost')).toBe(0);
    await engine.destroy();
    await alone.destroy();
  });
});
