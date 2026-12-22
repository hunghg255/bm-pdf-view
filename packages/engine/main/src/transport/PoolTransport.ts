/**
 * A pool of PDFium workers behind one {@link Transport}: one primary worker
 * that owns every document (the source of truth for every read and write), and
 * reader workers that render pages of documents nobody has changed.
 *
 * PDFium renders one page at a time per instance, and a scanned page is tens
 * of milliseconds of JPEG decode, so a fast scroll through a large scan is
 * bound by one core. Every worker reads the same bytes, shared and not
 * copied: a `SharedArrayBuffer` when the page is cross-origin isolated, else
 * `Blob`s that each worker reads on demand (`FileReaderSync`). Only page
 * renders go to the readers.
 *
 * Correctness rules:
 * - Only `pages.render` of a document opened from bytes (`open.fatMem`) ever
 *   goes to a reader, and only while the document is clean: the first job
 *   with any effect other than `read` sent for it (an annotation, a form
 *   value, a page edit, a save that rewrites, an unlock) makes it dirty at
 *   send time, for good, and from then on everything goes to the primary,
 *   in the order the queue sends it. A render sent before that write ran
 *   against the state before it, as it would have on one worker.
 * - Runtime-wide writes (fonts) are replayed to every reader, in order,
 *   before anything else reaches it, so readers draw text as the primary does.
 * - A reader becomes usable for a document only once its open answered; a
 *   reader that fails to boot or to open is never used, and the primary
 *   serves the job instead.
 * - A reader that can no longer read a document's bytes says so, and never
 *   answers from what it has: the primary draws that render and the next.
 * - Aborts go to the worker that holds the job; `close` and `shutdown` reach
 *   every worker.
 *
 * Memory: wasm memory only grows, and a reader that decoded a run of large
 * scans keeps a few hundred MB. A reader with nothing to do for `idleMs` is
 * therefore retired (its worker terminated, its memory given back) and started
 * again, with the fonts replayed and the clean documents reopened, the next
 * time a render could use it. The shared bytes stay while a document is open
 * so that it can be reopened.
 */
import {
  EngineErrorCode,
  wirePack,
  type SharedDocumentBytes,
  type WirePack,
  type WorkerRequest,
  type WorkerResponse,
} from '@bm-pdf-view/engine-core/runtime';

import { nextJobId } from '../worker/jobIds';
import type { Transport } from './Transport';

export interface PoolTransportOptions {
  /** Start a reader: a transport to a fresh engine worker. Called lazily, at the first open. */
  spawnReader: () => Promise<Transport>;
  /** How many readers to start (besides the primary). */
  readers: number;
  /** Jobs kept sent ahead of each worker. */
  depth: number;
  /**
   * The bytes a reader opens: a `SharedArrayBuffer` copy where the page is
   * cross-origin isolated, else `Blob`s. Overridable for tests (an
   * `ArrayBuffer` copy in Node, where there is no `FileReaderSync`).
   */
  shareBytes?: (bytes: ArrayBuffer) => SharedDocumentBytes;
  /**
   * Documents smaller than this are not shared with the readers, and no
   * reader starts for them: a small document renders fast on one worker, and
   * a reader costs another wasm instance (download, compile, memory).
   * Default 4 MB.
   */
  minBytes?: number;
  /**
   * Retire a reader that has had no job for this long (ms), giving its wasm
   * memory back; it starts again when a render could use it. Default 15000;
   * 0 keeps readers for the pool's lifetime.
   */
  idleMs?: number;
}

const DEFAULT_IDLE_MS = 15_000;
const DEFAULT_MIN_BYTES = 4 * 1024 * 1024;
/** The size of the blobs a document is shared in: about 0.7 ms to read one. */
const SHARED_BLOB_BYTES = 512 * 1024;

/** A shared document, as the pool tracks it. */
interface PooledDoc {
  /** The open request's password, for the readers' opens. */
  readonly password: string | null;
  readonly signedDocumentPolicy: unknown;
  /** The bytes the readers open, kept while the document is open so a restarted reader can reopen it. */
  source: SharedDocumentBytes | null;
  /** The readers that have it open. */
  readonly ready: Set<Reader>;
  /** A write was sent for it: everything goes to the primary now. */
  dirty: boolean;
  /** The primary has answered its open. */
  opened: boolean;
}

interface Reader {
  readonly index: number;
  transport: Transport | null;
  /** Jobs sent and not answered, the reader's own included. */
  load: number;
  failed: boolean;
  /** Its worker is starting. */
  starting: boolean;
  /** Stops listening to its transport. */
  off: (() => void) | null;
  /** The retire timer, while it is idle. */
  idle: ReturnType<typeof setTimeout> | null;
}

type Owner = 'primary' | Reader;

export class PoolTransport implements Transport {
  private readonly listeners = new Set<(msg: WorkerResponse) => void>();
  private readonly readers: Reader[] = [];
  private readonly docs = new Map<string, PooledDoc>();
  /** Where each job sent and not answered went. */
  private readonly owners = new Map<number, Owner>();
  /** The pool's own jobs (reader opens, replays, closes): their answers go nowhere else. */
  private readonly internal = new Map<number, (msg: WorkerResponse) => void>();
  /** The renders readers are drawing, to send to the primary if one can't. */
  private readonly lent = new Map<number, { pack: WirePack<WorkerRequest>; doc: PooledDoc }>();
  /** Every runtime-wide write so far, cloned, to replay to readers in order. */
  private readonly runtimeWrites: Record<string, unknown>[] = [];
  /** Open requests seen, by job id, until the primary answers them. */
  private readonly opening = new Map<number, { docId: string; doc: PooledDoc }>();
  private primaryLoad = 0;
  private spawned = false;
  private terminated = false;
  /** For tests and diagnostics: how many reader workers were retired so far. */
  retired = 0;
  private readonly offPrimary: () => void;

  constructor(
    private readonly primary: Transport,
    private readonly options: PoolTransportOptions,
  ) {
    this.offPrimary = primary.onMessage((msg) => this.receive('primary', msg));
  }

  /** How many jobs the queue may keep sent: one pipeline per worker that can take renders. */
  capacity(): number {
    const depth = this.options.depth;
    let usable = false;
    for (const doc of this.docs.values()) {
      if (!doc.dirty && doc.ready.size > 0) {
        usable = true;
        break;
      }
    }
    if (!usable) return depth;
    const live = this.readers.filter((reader) => reader.transport && !reader.failed).length;
    return depth * (1 + live);
  }

  /** For tests and diagnostics: how many reader workers are running now. */
  liveReaders(): number {
    return this.readers.filter((reader) => reader.transport && !reader.failed).length;
  }

  /** For tests and diagnostics: the readers that can render `docId` now. */
  readersFor(docId: string): number {
    const doc = this.docs.get(docId);
    return doc && !doc.dirty ? doc.ready.size : 0;
  }

  send(pack: WirePack<WorkerRequest>): void {
    if (this.terminated) return;
    const request = pack.payload;
    switch (request.kind) {
      case 'abort': {
        const owner = this.owners.get(request.jobId);
        if (owner && owner !== 'primary') owner.transport?.send(pack);
        else this.primary.send(pack);
        return;
      }
      case 'shutdown':
        for (const reader of this.readers) this.sendInternal(reader, { kind: 'shutdown' });
        this.primary.send(pack);
        return;
      case 'pages.workingSet':
        // Ranking hints: every worker may use them; nothing answers them.
        for (const reader of this.readers) {
          reader.transport?.send(wirePack({ ...request, jobId: nextJobId() }));
        }
        this.primary.send(pack);
        return;
      default:
        break;
    }

    if (request.kind === 'close') {
      const doc = this.docs.get(request.docId);
      if (doc) {
        this.docs.delete(request.docId);
        for (const reader of doc.ready) {
          this.sendInternal(reader, { kind: 'close', effect: 'close', docId: request.docId });
        }
        doc.ready.clear();
        doc.source = null;
      }
      this.toPrimary(pack);
      return;
    }

    if (request.kind === 'open.fatMem') {
      this.toPrimary(this.noteOpen(request, pack));
      return;
    }

    if (request.effect === 'runtimeWrite') {
      // Cloned before the primary's send transfers (and empties) its buffers.
      const copy: Record<string, unknown> = structuredClone({ ...request });
      this.runtimeWrites.push(copy);
      for (const reader of this.readers) {
        if (reader.transport && !reader.failed) this.sendInternal(reader, { ...copy });
      }
      this.toPrimary(pack);
      return;
    }

    const docId = 'docId' in request ? (request.docId as string) : undefined;
    const doc = docId === undefined ? undefined : this.docs.get(docId);
    if (doc && request.effect !== 'read') doc.dirty = true;

    if (request.kind === 'pages.render' && doc && !doc.dirty && !request.layerName) {
      const reader = this.pickReader(doc);
      if (reader) {
        this.owners.set(request.jobId, reader);
        this.lent.set(request.jobId, { pack, doc });
        this.busy(reader);
        reader.transport!.send(pack);
        return;
      }
      // Readers retired while idle: start them again for the renders to come.
      this.restartRetired();
    }
    this.toPrimary(pack);
  }

  start(): Promise<void> {
    return this.primary.start?.() ?? Promise.resolve();
  }

  onMessage(handler: (msg: WorkerResponse) => void): () => void {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }

  async terminate(): Promise<void> {
    if (this.terminated) return;
    this.terminated = true;
    this.offPrimary();
    this.listeners.clear();
    this.docs.clear();
    for (const reader of this.readers) this.clearIdle(reader);
    await Promise.all([
      this.primary.terminate(),
      ...this.readers.map((reader) => reader.transport?.terminate()),
    ]);
  }

  /** The least busy reader that has the document, if one is no busier than the primary. */
  private pickReader(doc: PooledDoc): Reader | null {
    let best: Reader | null = null;
    for (const reader of doc.ready) {
      if (reader.failed || !reader.transport) continue;
      if (!best || reader.load < best.load) best = reader;
    }
    if (!best) return null;
    // The primary also serves every other job: a reader takes the render unless it
    // is a full pipeline busier than the primary.
    if (best.load >= this.options.depth && this.primaryLoad < best.load - this.options.depth + 1) {
      return null;
    }
    return best;
  }

  private toPrimary(pack: WirePack<WorkerRequest>): void {
    this.owners.set(pack.payload.jobId, 'primary');
    this.primaryLoad += 1;
    this.primary.send(pack);
  }

  /**
   * Remember an open of bytes, to share with the readers once the primary has
   * it open. Returns what the primary is sent: it reads the shared bytes too,
   * so a document is in memory once, not once per worker.
   */
  private noteOpen(
    request: Extract<WorkerRequest, { kind: 'open.fatMem' }>,
    pack: WirePack<WorkerRequest>,
  ): WirePack<WorkerRequest> {
    if (this.options.readers <= 0) return pack;
    const bytes = request.bytes;
    if (bytes.byteLength < (this.options.minBytes ?? DEFAULT_MIN_BYTES)) return pack;
    let source: SharedDocumentBytes;
    try {
      source =
        bytes instanceof ArrayBuffer ? (this.options.shareBytes ?? shareBytes)(bytes) : bytes;
    } catch {
      return pack; // out of memory for a second copy: the primary alone serves it
    }
    const doc: PooledDoc = {
      password: request.password ?? null,
      signedDocumentPolicy: request.signedDocumentPolicy,
      source,
      ready: new Set(),
      dirty: false,
      opened: false,
    };
    this.opening.set(request.jobId, { docId: request.docId, doc });
    this.spawnReaders();
    if (source === bytes || source instanceof ArrayBuffer) return pack;
    if (!(source instanceof Blob) && 'byteLength' in source) {
      return wirePack({ ...request, bytes: source });
    }
    // The browser may have no room for the blobs: the primary keeps the buffer
    // until it knows they can be read.
    const shared = source instanceof Blob ? [source] : source;
    return wirePack({ ...request, shared }, pack.transfer);
  }

  private spawnReaders(): void {
    if (this.spawned) return;
    this.spawned = true;
    for (let index = 0; index < this.options.readers; index++) {
      const reader: Reader = {
        index,
        transport: null,
        load: 0,
        failed: false,
        starting: false,
        off: null,
        idle: null,
      };
      this.readers.push(reader);
      this.startReader(reader);
    }
  }

  /** Start a reader's worker: replay the fonts, then open every clean document on it. */
  private startReader(reader: Reader): void {
    reader.starting = true;
    this.options.spawnReader().then(
      (transport) => {
        reader.starting = false;
        if (this.terminated) {
          void transport.terminate();
          return;
        }
        reader.transport = transport;
        reader.off = transport.onMessage((msg) => this.receive(reader, msg));
        for (const write of this.runtimeWrites) this.sendInternal(reader, { ...structuredClone(write) });
        for (const [docId, doc] of this.docs) {
          if (doc.opened && !doc.dirty) this.openOn(reader, docId, doc);
        }
        this.idleCheck(reader);
      },
      () => {
        reader.starting = false;
        reader.failed = true;
      },
    );
  }

  /** Start again the readers retired while idle, if a clean document could use them. */
  private restartRetired(): void {
    for (const reader of this.readers) {
      if (!reader.transport && !reader.starting && !reader.failed) this.startReader(reader);
    }
  }

  private busy(reader: Reader): void {
    reader.load += 1;
    this.clearIdle(reader);
  }

  private clearIdle(reader: Reader): void {
    if (reader.idle !== null) {
      clearTimeout(reader.idle);
      reader.idle = null;
    }
  }

  /** Arm the retire timer once a reader has nothing left to do. */
  private idleCheck(reader: Reader): void {
    const idleMs = this.options.idleMs ?? DEFAULT_IDLE_MS;
    if (idleMs <= 0 || reader.load > 0 || !reader.transport || this.terminated) return;
    this.clearIdle(reader);
    reader.idle = setTimeout(() => {
      reader.idle = null;
      if (reader.load === 0 && reader.transport && !this.terminated) this.retire(reader);
    }, idleMs);
    (reader.idle as { unref?: () => void }).unref?.();
  }

  /** Terminate an idle reader's worker; it starts again when a render could use it. */
  private retire(reader: Reader): void {
    const transport = reader.transport!;
    reader.off?.();
    reader.off = null;
    reader.transport = null;
    for (const doc of this.docs.values()) doc.ready.delete(reader);
    this.retired += 1;
    void transport.terminate();
  }

  /** Open a clean document on a reader; it renders it once that answered. */
  private openOn(reader: Reader, docId: string, doc: PooledDoc): void {
    if (!doc.source || reader.failed || !reader.transport) return;
    this.sendInternal(
      reader,
      {
        kind: 'open.sharedBase',
        effect: 'open',
        docId,
        source: doc.source,
        password: doc.password,
        signedDocumentPolicy: doc.signedDocumentPolicy,
      },
      (msg) => {
        if (msg.kind !== 'resolve' || msg.result.tag !== 'open') return;
        if (this.docs.get(docId) !== doc) {
          // Closed meanwhile: close it there too.
          this.sendInternal(reader, { kind: 'close', effect: 'close', docId });
          return;
        }
        // A locked document opens parked: it never renders on a reader.
        if (!opensUnlocked(msg.result)) return;
        doc.ready.add(reader);
      },
    );
  }

  /** Send one of the pool's own jobs to a reader; its answer goes to `then`, not to the queue. */
  private sendInternal(
    reader: Reader,
    request: Record<string, unknown>,
    then?: (msg: WorkerResponse) => void,
  ): void {
    if (!reader.transport || reader.failed) return;
    const jobId = nextJobId();
    this.internal.set(jobId, then ?? (() => {}));
    this.busy(reader);
    this.owners.set(jobId, reader);
    reader.transport.send(wirePack({ ...request, jobId } as unknown as WorkerRequest));
  }

  private receive(from: Owner, msg: WorkerResponse): void {
    if (this.terminated) return;
    const owner = this.owners.get(msg.jobId);
    if (owner === from) {
      this.owners.delete(msg.jobId);
      if (from === 'primary') this.primaryLoad -= 1;
      else {
        from.load -= 1;
        this.idleCheck(from);
      }
    }
    const lent = this.lent.get(msg.jobId);
    if (lent) {
      this.lent.delete(msg.jobId);
      if (from !== 'primary' && msg.kind === 'reject' && msg.error.code === EngineErrorCode.DocNotOpen) {
        lent.doc.ready.delete(from);
        this.toPrimary(lent.pack);
        return;
      }
    }
    const internal = this.internal.get(msg.jobId);
    if (internal) {
      this.internal.delete(msg.jobId);
      internal(msg);
      return;
    }
    if (from === 'primary') {
      const open = this.opening.get(msg.jobId);
      if (open) {
        this.opening.delete(msg.jobId);
        if (msg.kind === 'resolve' && msg.result.tag === 'open') this.adopt(open.docId, open.doc, msg);
      }
    }
    for (const listener of this.listeners) {
      try {
        listener(msg);
      } catch {
        // one listener's failure must not starve the others
      }
    }
  }

  /** The primary opened a document of bytes: share it with every reader that is up. */
  private adopt(docId: string, doc: PooledDoc, msg: WorkerResponse): void {
    if (msg.kind !== 'resolve' || msg.result.tag !== 'open') return;
    // A locked document opens parked, and its unlock is a write: it stays on the primary.
    if (!opensUnlocked(msg.result)) return;
    doc.opened = true;
    this.docs.set(docId, doc);
    for (const reader of this.readers) {
      if (reader.transport && !reader.failed) this.openOn(reader, docId, doc);
    }
  }
}

/** An open that loaded the document: a parked (locked) one answers without its object numbers. */
function opensUnlocked(result: object): boolean {
  return 'lastObjectNumber' in result;
}

/** The bytes the workers share: one copy, never one per worker. */
function shareBytes(bytes: ArrayBuffer): readonly Blob[] | SharedArrayBuffer {
  if (
    typeof SharedArrayBuffer !== 'undefined' &&
    (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated === true
  ) {
    const shared = new SharedArrayBuffer(bytes.byteLength);
    new Uint8Array(shared).set(new Uint8Array(bytes));
    return shared;
  }
  // Many small blobs, not one: a part of a blob cannot be read without the
  // browser copying it, and it refuses once those copies fill its room for blobs.
  const blobs: Blob[] = [];
  for (let start = 0; start < bytes.byteLength; start += SHARED_BLOB_BYTES) {
    const length = Math.min(SHARED_BLOB_BYTES, bytes.byteLength - start);
    blobs.push(new Blob([new Uint8Array(bytes, start, length)]));
  }
  return blobs;
}

/**
 * The default worker count (primary included): the cores left after the main
 * thread and the compositor (`cores - 2`), at most 3, and fewer where the
 * device reports little memory (`navigator.deviceMemory`). Measured on 4
 * cores: a third worker made zoom frames miss more often (the readers took
 * the main thread's core) and cost another wasm heap, for little faster paint.
 */
export function defaultWorkers(cores: number, memoryGB: number | undefined): number {
  const byCores = Math.max(1, Math.min(cores - 2, 3));
  if (memoryGB === undefined) return byCores;
  if (memoryGB <= 2) return 1;
  if (memoryGB <= 4) return Math.min(byCores, 2);
  return byCores;
}
