import {
  EngineError,
  EngineErrorCode,
  type SharedDocumentBytes,
} from '@bm-pdf-view/engine-core/runtime';

/**
 * Documents smaller than this are copied into PDFium's heap, as reading one
 * in place would save less than it costs.
 */
export const IN_PLACE_MIN_BYTES = 4 * 1024 * 1024;

/** Blobs read last whose bytes stay (8 MB, of the 512 KB each that the pool makes). */
const CHUNKS_KEPT = 16;

/** Blobs read ahead of the last one, in the direction of the reads. */
const READ_AHEAD = 4;

/** Reads this many blobs apart, or fewer, are taken as paging through the document. */
const PAGING_STEP = 4;

/** How long nothing reads a document before its bytes move to the blobs. */
const QUIET_MS = 1000;

interface SyncBlobReader {
  readAsArrayBuffer(blob: Blob): ArrayBuffer;
}

/**
 * Range reads of an open document's bytes, wherever they are, for PDFium's
 * file access: the document is never copied whole into the wasm heap.
 *
 * A buffer (shared or not) is read in place. A list of `Blob`s, whose bytes
 * the browser holds outside every worker, is read with `FileReaderSync` (a
 * worker API), the last ones read kept: PDFium reads small, mostly nearby
 * ranges (an object, then its stream). A blob is always read whole, never
 * through `slice()`: Chromium copies what a slice covers, counts it against
 * its room for blobs until the slice is garbage collected, and past that room
 * fails every read. One job that reads a whole large document gets there.
 *
 * A read that fails is remembered ({@link failure}). PDFium itself treats a
 * failed read as damaged content and draws or reads on without it, and keeps
 * what it parsed: the host must refuse to answer from this document again.
 */
export class DocumentBytes {
  readonly size: number;
  /** Why a read failed, once one has. */
  failure: unknown = null;
  private view: Uint8Array | null = null;
  private blobs: readonly Blob[] = [];
  private reader: SyncBlobReader | null = null;
  private readonly chunks = new Map<number, Uint8Array>();
  private readonly ahead = new Set<number>();
  private lastUsed = -1;
  private lastRead = 0;
  private released = false;

  /** `owned`: nobody else reads the buffer, so it is freed once it is done with. */
  constructor(
    source: SharedDocumentBytes,
    private readonly owned = false,
  ) {
    const blobs = blobsOf(source);
    if (blobs) {
      this.size = totalSize(blobs);
      this.blobs = blobs;
      this.reader = blobReader();
      if (!this.reader) {
        throw new EngineError(
          EngineErrorCode.NotImplemented,
          'a shared Blob can only be opened in a worker',
        );
      }
    } else {
      this.view = new Uint8Array(source as ArrayBuffer);
      this.size = this.view.byteLength;
    }
  }

  /** The bytes `[offset, offset + length)`: valid until the next read. */
  readonly read = (offset: number, length: number): Uint8Array => {
    this.lastRead = performance.now();
    try {
      return this.view ? this.view.subarray(offset, offset + length) : this.readBlobs(offset, length);
    } catch (error) {
      this.failure ??= error;
      throw error;
    }
  };

  /**
   * Read from `blobs`, which hold the same bytes, once they are proved
   * readable and nothing has read the document for a moment, and free the
   * buffer. Until then, and for good where the browser had no room for them,
   * reads come from the buffer. True once moved.
   */
  async moveTo(blobs: readonly Blob[], quietMs = QUIET_MS): Promise<boolean> {
    const reader = blobReader();
    if (!this.view || !reader || totalSize(blobs) !== this.size) return false;
    try {
      // A blob the browser stored stays readable; one it had no room for never is.
      await Promise.all(blobs.map((blob) => blob.slice(0, 1).arrayBuffer()));
    } catch {
      return false;
    }
    for (;;) {
      if (this.released) return false;
      const wait = this.lastRead + quietMs - performance.now();
      if (wait <= 0) break;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    const { buffer } = this.view;
    this.reader = reader;
    this.blobs = blobs;
    this.view = null;
    if (this.owned) freeBuffer(buffer);
    return true;
  }

  /** The document closed: nothing reads it again. Its memory goes now, not at some later GC. */
  release(): void {
    if (this.released) return;
    this.released = true;
    for (const bytes of this.chunks.values()) freeBuffer(bytes.buffer);
    this.chunks.clear();
    this.blobs = [];
    if (this.view && this.owned) freeBuffer(this.view.buffer);
    this.view = null;
  }

  private readBlobs(offset: number, length: number): Uint8Array {
    if (length <= 0) return new Uint8Array(0);
    const size = this.blobs[0]?.size ?? 1;
    const first = Math.floor(offset / size);
    const last = Math.floor((offset + length - 1) / size);
    if (first === last) {
      const start = offset - first * size;
      return this.chunk(first).subarray(start, start + length);
    }
    const out = new Uint8Array(length);
    for (let index = first; index <= last; index++) {
      const base = index * size;
      const bytes = this.chunk(index);
      const from = Math.max(offset, base);
      const to = Math.min(offset + length, base + bytes.byteLength);
      out.set(bytes.subarray(from - base, to - base), from - offset);
    }
    return out;
  }

  private chunk(index: number): Uint8Array {
    let bytes = this.chunks.get(index);
    if (bytes) {
      this.chunks.delete(index);
      this.chunks.set(index, bytes); // most recent last
    } else {
      const blob = this.blobs[index];
      if (!blob || !this.reader) {
        throw new EngineError(EngineErrorCode.DocNotOpen, 'the document is closed');
      }
      bytes = new Uint8Array(this.reader.readAsArrayBuffer(blob));
      if (bytes.byteLength !== blob.size) {
        throw new EngineError(EngineErrorCode.Unknown, 'part of the document is missing');
      }
      this.keep(index, bytes);
    }
    if (index !== this.lastUsed) {
      const step = index - this.lastUsed;
      this.lastUsed = index;
      if (Math.abs(step) <= PAGING_STEP) this.readAhead(index, Math.sign(step));
    }
    return bytes;
  }

  private keep(index: number, bytes: Uint8Array): void {
    if (this.chunks.size >= CHUNKS_KEPT) {
      const [oldest, dropped] = this.chunks.entries().next().value as [number, Uint8Array];
      this.chunks.delete(oldest);
      freeBuffer(dropped.buffer);
    }
    this.chunks.set(index, bytes);
  }

  /**
   * Fetch the next blobs while the current job draws: a blocking read is
   * mostly a wait for the browser process, a millisecond on every scanned
   * page. A blob that isn't here in time is read as any other. At most
   * {@link READ_AHEAD} are on their way: they land between jobs, so one job
   * that reads the whole document would otherwise ask for all of it twice.
   */
  private readAhead(from: number, direction: number): void {
    for (let n = 1; n <= READ_AHEAD && this.ahead.size < READ_AHEAD; n++) {
      const index = from + n * direction;
      const blob = this.blobs[index];
      if (!blob || this.chunks.has(index) || this.ahead.has(index)) continue;
      this.ahead.add(index);
      blob.arrayBuffer().then(
        (buffer) => {
          this.ahead.delete(index);
          if (this.released || this.chunks.has(index) || buffer.byteLength !== blob.size) {
            freeBuffer(buffer);
          } else {
            this.keep(index, new Uint8Array(buffer));
          }
        },
        () => this.ahead.delete(index), // the read that needs it finds out
      );
    }
  }
}

/** The blobs of a document shared as some (all of one size, but the last), or null for a buffer. */
function blobsOf(source: SharedDocumentBytes): readonly Blob[] | null {
  if (typeof Blob === 'undefined') return null;
  if (source instanceof Blob) return [source];
  return source instanceof ArrayBuffer || !Array.isArray(source) ? null : source;
}

function totalSize(blobs: readonly Blob[]): number {
  let size = 0;
  for (const [index, blob] of blobs.entries()) {
    if (index < blobs.length - 1 && blob.size !== blobs[0]!.size) {
      throw new EngineError(EngineErrorCode.InvalidArg, 'a document shared in uneven parts');
    }
    size += blob.size;
  }
  return size;
}

function blobReader(): SyncBlobReader | null {
  const Reader = (globalThis as { FileReaderSync?: new () => SyncBlobReader }).FileReaderSync;
  return Reader ? new Reader() : null;
}

/** Free a buffer's memory now, not at some later garbage collection, where the platform can. */
function freeBuffer(buffer: ArrayBufferLike): void {
  if (!(buffer instanceof ArrayBuffer)) return; // shared: other workers read it
  try {
    (buffer as ArrayBuffer & { transfer?(length: number): ArrayBuffer }).transfer?.(0);
  } catch {
    // Already detached, or not detachable: the collector gets it.
  }
}
