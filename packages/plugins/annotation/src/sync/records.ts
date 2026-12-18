/**
 * The records: every annotation the engine confirmed, held in a mirror. It is
 * loaded whole once, kept current by folding confirmed events from every
 * origin, and re-reads a page only when an event describes it too coarsely (a
 * redaction, an inserted page). Form fields' widgets aren't annotation
 * records: they come with the form, and so do their events.
 *
 * Two pure functions change the records, side by side here:
 *
 *   foldRecords      what the engine confirmed: `records.get()`
 *   predictRecords   what this session asked for and the engine hasn't
 *                    answered yet, op by op: `records.view()` shows it on top
 *
 * What happens when a change is confirmed (render preferences, record
 * events) is in sync/confirmed.ts.
 */
import {
  reload,
  type DocumentEvent,
  type Mirror,
  type PageRef,
  type PredictedOp,
} from '@bm-pdf-view/core';
import { annotationAfter, annotationOfNew } from '@bm-pdf-view/core-annotation';
import {
  annotationKey,
  annotationPatchBetween,
  deletedWith,
  planAnnotationCopies,
  reorderedList,
  reorderPart,
  type Annotation,
  type AnnotationDraft,
  type AnnotationPatch,
  type AnnotationRef,
  type ChangeOp,
  type ListPosition,
} from '@bm-pdf-view/engine-core/runtime';

import type { AnnotationContext } from '../services/context';
import type { AnnotationEvents } from '../services/events';

/** One confirmed annotation. */
export interface AnnotationRecord {
  readonly dto: Annotation;
  /**
   * Revision of the engine-baked appearance. It advances when the engine
   * reports new raster content (a re-bake, a reload), and
   * only then: the page's rasters are fetched again exactly when it changes.
   */
  readonly pictureVersion: number;
  /**
   * On a copy this session asked for that the engine hasn't written: the
   * annotation it copies. A copy with no live drawing (a stamp) shows that
   * one's picture until the engine has its own (read/render.ts).
   */
  readonly copyOf?: AnnotationRef;
}

/** Every confirmed annotation of the document, by annotation key. */
export interface AnnotationRecords {
  readonly byKey: Readonly<Record<string, AnnotationRecord>>;
  /** Document order: pages as loaded with each page's `/Annots` order, then records confirmed later. */
  readonly order: readonly string[];
}

export const NO_RECORDS: AnnotationRecords = { byKey: {}, order: [] };

/* ── pure updates of the records ─────────────────────────────────────────── */

/**
 * A writable copy of `byKey`. Every key is in `order`, and walking it is
 * several times faster than spreading an object of thousands of keys, whose
 * keys V8 has to enumerate first.
 */
function copyByKey(records: AnnotationRecords): Record<string, AnnotationRecord> {
  const byKey: Record<string, AnnotationRecord> = {};
  for (const key of records.order) byKey[key] = records.byKey[key]!;
  return byKey;
}

/**
 * Add or replace these records, advancing their appearance version when
 * `bump` is set. A record keeps its key for life (an annotation's ref is its
 * name for life), so a replaced record keeps its place.
 */
function put(
  records: AnnotationRecords,
  dtos: readonly Annotation[],
  bump: boolean,
): AnnotationRecords {
  if (!dtos.length) return records;
  const byKey = copyByKey(records);
  const added: string[] = [];
  for (const dto of dtos) {
    const key = annotationKey(dto.ref);
    const previous = byKey[key];
    if (!previous) added.push(key);
    byKey[key] = { dto, pictureVersion: (previous?.pictureVersion ?? 0) + (bump ? 1 : 0) };
  }
  return { byKey, order: added.length ? [...records.order, ...added] : records.order };
}

function drop(records: AnnotationRecords, keys: readonly string[]): AnnotationRecords {
  const present = keys.filter((key) => key in records.byKey);
  if (!present.length) return records;
  const gone = new Set(present);
  const byKey: Record<string, AnnotationRecord> = {};
  const order: string[] = [];
  for (const key of records.order) {
    if (gone.has(key)) continue;
    byKey[key] = records.byKey[key]!;
    order.push(key);
  }
  return { byKey, order };
}

/**
 * The records changed op by op, for a run of ops (a change that deletes or
 * moves hundreds of annotations, its undo): copied once on the first write and
 * changed in place after it, with each page's keys indexed once, so a run of
 * `D` ops over `N` records costs O(N + D·page) rather than O(D·N). `done()`
 * returns exactly what the same updates made one at a time return: the
 * records themselves when nothing changed.
 */
class RecordsDraft {
  private base: AnnotationRecords;
  private byKey: Record<string, AnnotationRecord> | null = null;
  /** Keys new since `base`, in the order they came. */
  private added: string[] = [];
  /** Keys of `base.order` that went. */
  private dropped = new Set<string>();
  /** Each page's keys in drawing order, built when first asked for. */
  private pages: Map<number, string[]> | null = null;

  constructor(base: AnnotationRecords) {
    this.base = base;
  }

  private get current(): Readonly<Record<string, AnnotationRecord>> {
    return this.byKey ?? this.base.byKey;
  }

  get(key: string): AnnotationRecord | undefined {
    return this.current[key];
  }

  has(key: string): boolean {
    return key in this.current;
  }

  /** The page's annotations, in drawing order. */
  onPage(page: number): Annotation[] {
    if (!this.pages) {
      const pages = new Map<number, string[]>();
      const index = (key: string) => {
        const at = this.current[key]!.dto.page.objectNumber;
        const list = pages.get(at);
        if (list) list.push(key);
        else pages.set(at, [key]);
      };
      for (const key of this.base.order) if (!this.dropped.has(key)) index(key);
      for (const key of this.added) index(key);
      this.pages = pages;
    }
    return (this.pages.get(page) ?? []).map((key) => this.current[key]!.dto);
  }

  put(dtos: readonly Annotation[], bump: boolean): void {
    if (!dtos.length) return;
    this.byKey ??= copyByKey(this.base);
    for (const dto of dtos) {
      const key = annotationKey(dto.ref);
      const previous = this.byKey[key];
      if (!previous) {
        this.added.push(key);
        if (this.pages) {
          const at = dto.page.objectNumber;
          const list = this.pages.get(at);
          if (list) list.push(key);
          else this.pages.set(at, [key]);
        }
      }
      this.byKey[key] = { dto, pictureVersion: (previous?.pictureVersion ?? 0) + (bump ? 1 : 0) };
    }
  }

  drop(keys: readonly string[]): void {
    const present = keys.filter((key) => this.has(key));
    if (!present.length) return;
    this.byKey ??= copyByKey(this.base);
    for (const key of new Set(present)) {
      const list = this.pages?.get(this.byKey[key]!.dto.page.objectNumber);
      if (list) list.splice(list.indexOf(key), 1);
      delete this.byKey[key];
      const at = this.added.indexOf(key);
      // One added since and dropped again leaves no trace; one of the base's leaves its place.
      if (at >= 0) this.added.splice(at, 1);
      else this.dropped.add(key);
    }
  }

  done(): AnnotationRecords {
    if (!this.byKey) return this.base;
    const kept = this.dropped.size
      ? this.base.order.filter((key) => !this.dropped.has(key))
      : this.base.order;
    const order = this.added.length ? [...kept, ...this.added] : kept;
    return { byKey: this.byKey, order };
  }

  /** Go on from `records`, made by an update the draft has no in-place form of. */
  reset(records: AnnotationRecords): void {
    this.base = records;
    this.byKey = null;
    this.added = [];
    this.dropped = new Set();
    this.pages = null;
  }
}

const keysOnPages = (records: AnnotationRecords, pages: readonly PageRef[]): string[] => {
  const wanted = new Set(pages.map((page) => page.objectNumber));
  return records.order.filter((key) => wanted.has(records.byKey[key]!.dto.page.objectNumber));
};

/**
 * The other pages whose annotations go to `pages`: a target or an action
 * that names one, or one that couldn't be read (the page it goes to wasn't
 * there). A link is read against the pages there are, so when pages go, come
 * or come back, these read differently.
 */
function pagesGoingTo(records: AnnotationRecords, pages: readonly PageRef[]): PageRef[] {
  const named = new Set(pages.map((page) => page.objectNumber));
  const found = new Map<number, PageRef>();
  for (const key of records.order) {
    const { dto } = records.byKey[key]!;
    const { target, actions } = dto as { target?: unknown; actions?: unknown };
    if (named.has(dto.page.objectNumber) || found.has(dto.page.objectNumber)) continue;
    if (goesTo(target, named) || goesTo(actions, named)) found.set(dto.page.objectNumber, dto.page);
  }
  return [...found.values()];
}

/** Whether a target or an action tree names one of `pages`, or holds what couldn't be read. */
function goesTo(value: unknown, pages: ReadonlySet<number>): boolean {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((entry) => goesTo(entry, pages));
  const node = value as Record<string, unknown>;
  if (node['kind'] === 'unsupported') return true;
  const page = (node['page'] as { objectNumber?: unknown } | undefined)?.objectNumber;
  if (typeof page === 'number' && pages.has(page)) return true;
  return Object.values(node).some((entry) => goesTo(entry, pages));
}

/**
 * A fresh read of the whole document. Every record's appearance version moves
 * past the one it had, so a reload after a desync re-fetches every raster
 * (the appearances may have changed while the event stream was not trusted).
 */
function fromSnapshot(current: AnnotationRecords, dtos: readonly Annotation[]): AnnotationRecords {
  const byKey: Record<string, AnnotationRecord> = {};
  const order: string[] = [];
  for (const dto of dtos) {
    const key = annotationKey(dto.ref);
    const previous = current.byKey[key];
    if (!(key in byKey)) order.push(key);
    byKey[key] = { dto, pictureVersion: previous ? previous.pictureVersion + 1 : 0 };
  }
  return { byKey, order };
}

/** Some pages were read again: their records are replaced, and their rasters re-fetched. */
function withPages(
  records: AnnotationRecords,
  pages: readonly PageRef[],
  dtos: readonly Annotation[],
): AnnotationRecords {
  const read = new Set(dtos.map((dto) => annotationKey(dto.ref)));
  const stale = keysOnPages(records, pages).filter((key) => !read.has(key));
  return put(drop(records, stale), dtos, true);
}

/** Apply one confirmed document event to the records. Pure, and the same for every origin. */
export function foldRecords(
  records: AnnotationRecords,
  event: DocumentEvent,
): AnnotationRecords | ReturnType<typeof reload> {
  switch (event.type) {
    // A new record comes with a freshly baked appearance; the engine says
    // whether an update changed one.
    case 'annotations.created':
      return put(records, [event.annotation], true);
    case 'annotations.updated':
      return put(records, [event.annotation], event.appearance.changed);
    case 'annotations.reordered': {
      // The page's records take the new order in their slots.
      const page = event.page.objectNumber;
      return {
        ...records,
        order: reorderPart(
          records.order,
          (key) => records.byKey[key]?.dto.page.objectNumber === page,
          event.order.map(annotationKey),
          (key) => key,
        ),
      };
    }
    case 'annotations.deleted':
      return drop(records, event.deleted.map(annotationKey));
    // An undo brought deleted annotations back, each in the place it had:
    // the event doesn't say where, so the page is read again.
    case 'annotations.restored':
      return reload({ pages: [event.page] });
    // A page's annotations go with it; links elsewhere to it read again.
    case 'pages.deleted': {
      const going = pagesGoingTo(records, event.pages);
      return going.length
        ? reload({ pages: [...event.pages, ...going] })
        : drop(records, keysOnPages(records, event.pages));
    }
    case 'pages.inserted':
      return event.insertedPages.length
        ? reload({ pages: [...event.insertedPages, ...pagesGoingTo(records, event.insertedPages)] })
        : records;
    // An undo brought deleted pages back, with their annotations, and links
    // elsewhere to them read again.
    case 'pages.restored':
      return reload({ pages: [...event.pages, ...pagesGoingTo(records, event.pages)] });
    // These paint annotations into the page content and remove them.
    case 'redaction.applied':
    case 'pages.flattened': {
      const pages = event.results
        .filter((result) => result.status === 'applied')
        .map((result) => result.page);
      return pages.length ? reload({ pages }) : records;
    }
    case 'annotations.flattened':
      return event.results.some((result) => result.status === 'applied')
        ? reload({ pages: [event.page] })
        : records;
    default:
      return records;
  }
}

/* ── what this session asked for ─────────────────────────────────────────── */

/**
 * The annotation a create writes, as the engine reads it back. The
 * annotations it links to (the one it answers, the one a popup shows) are the
 * engine's to look up as it writes: it is read without them, then they are
 * stated. Throws for a draft the engine refuses without its schemas
 * (`annotationOfDraft`); one whose values it refuses shows until it answers.
 */
export function annotationOfCreate(draft: AnnotationDraft, ref: AnnotationRef): Annotation {
  const { reply, parent, ...fields } = draft as AnnotationDraft & {
    reply?: { to: AnnotationRef; type?: 'reply' | 'group' } | null;
    parent?: AnnotationRef | null;
  };
  return {
    ...annotationOfNew(fields as AnnotationDraft, { ref }),
    ...(reply ? { reply: { to: reply.to, type: reply.type ?? 'reply' } } : {}),
    ...(parent ? { parent } : {}),
  } as Annotation;
}

type CopyOp = Extract<ChangeOp, { type: 'annotations.copy' }>;

/** One copy an `annotations.copy` op makes. */
export interface CopyOf {
  /** The ref it has: the page it goes on, and the object number the op gives it. */
  readonly ref: AnnotationRef;
  /**
   * The copy as the engine reads it back; `null` for one that can't be read
   * as a create is, which shows when the engine answers.
   */
  readonly copy: Annotation | null;
  /** The annotation it copies, and that one's place among the op's refs. */
  readonly of: AnnotationRef;
  readonly source: number;
}

/**
 * The copies a copy makes, each with the annotation it copies: the engine's
 * own rule (`planAnnotationCopies`) over the records, and each copy read as
 * a create of the same data is (`annotationOfCreate`). None for a copy the
 * engine numbers itself, which has no keys to show its copies by, and none
 * when the engine would refuse it (an annotation it names is gone).
 */
export function copiesOf(records: AnnotationRecords, op: CopyOp): CopyOf[] {
  const { objectNumbers } = op;
  if (!objectNumbers || objectNumbers.length !== op.refs.length) return [];
  const sources: Annotation[] = [];
  for (const ref of op.refs) {
    const stored = records.byKey[annotationKey(ref)];
    if (!stored) return [];
    sources.push(stored.dto);
  }
  const { copies } = planAnnotationCopies(sources, {
    ...(op.page ? { page: op.page } : {}),
    ...(op.offset ? { offset: op.offset } : {}),
  });
  const refs = copies.map(
    (copy): AnnotationRef => ({
      kind: 'objectNumber',
      page: copy.page,
      objectNumber: objectNumbers[copy.source]!,
    }),
  );
  return copies.map((copy, at): CopyOf => {
    const draft = {
      ...copy.data,
      ...(copy.replyTo ? { reply: { to: refs[copy.replyTo.copy]!, type: copy.replyTo.type } } : {}),
      ...(copy.parent !== undefined ? { parent: refs[copy.parent]! } : {}),
    } as AnnotationDraft;
    let read: Annotation | null;
    try {
      read = annotationOfCreate(draft, refs[at]!);
    } catch {
      read = null;
    }
    return { ref: refs[at]!, copy: read, of: sources[copy.source]!.ref, source: copy.source };
  });
}

/**
 * The record keys of one page in a new drawing order: `keys` moved to
 * `position` among the page's others, in the order given, as the engine
 * reorders. Other pages keep their places. Unchanged when the engine would
 * refuse it (a key or the neighbour no longer on the page).
 */
function reorderedKeys(
  records: AnnotationRecords,
  page: number,
  keys: readonly string[],
  position: ListPosition<string>,
): readonly string[] {
  const onPage = (key: string) => records.byKey[key]?.dto.page.objectNumber === page;
  try {
    const order = reorderedList(records.order.filter(onPage), keys, position, (key) => key);
    return reorderPart(records.order, onPage, order, (key) => key);
  } catch {
    return records.order;
  }
}

/**
 * One op of this session's pending changes, applied to the records as the
 * engine will apply it; `records.view()` replays them, in staging order, over
 * what the engine confirmed. Pure and absolute: an op whose answer the
 * records hold already changes nothing, and so does an op the engine would
 * refuse (its annotation gone, a patch it no longer takes). A record it
 * changes keeps its appearance version: the engine's raster is the one it
 * had until the answer brings a new one.
 */
export function predictRecords(records: AnnotationRecords, op: PredictedOp): AnnotationRecords {
  return predictAllRecords(records, [op]);
}

/** `predictRecords` over each op in turn, the records copied once for the whole run. */
export function predictAllRecords(
  records: AnnotationRecords,
  ops: readonly PredictedOp[],
): AnnotationRecords {
  const draft = new RecordsDraft(records);
  for (const op of ops) predictInto(draft, op);
  return draft.done();
}

/** One op applied to a draft of the records (`predictRecords`). */
function predictInto(draft: RecordsDraft, op: PredictedOp): void {
  switch (op.type) {
    case 'annotations.create': {
      // A create the engine names has no key to show it by until it answers.
      if (op.objectNumber === undefined) return;
      const ref: AnnotationRef = {
        kind: 'objectNumber',
        page: op.page,
        objectNumber: op.objectNumber,
      };
      if (draft.has(annotationKey(ref))) return;
      let dto: Annotation;
      try {
        dto = annotationOfCreate(op.data, ref);
      } catch {
        return;
      }
      draft.put([dto], false);
      return;
    }
    case 'annotations.update': {
      const stored = draft.get(annotationKey(op.ref));
      if (!stored) return;
      let dto: Annotation;
      try {
        dto = annotationAfter(stored.dto, op.patch);
      } catch {
        return;
      }
      draft.put([dto], false);
      return;
    }
    case 'annotations.delete': {
      // What goes with it goes too: its replies and grouped parts, their popups.
      const page = draft.onPage(op.ref.page.objectNumber);
      draft.drop(deletedWith(page, op.ref).map((annotation) => annotationKey(annotation.ref)));
      return;
    }
    default: {
      // The rest move records within the order: made on the records as they are now.
      const records = draft.done();
      const next = predictInOrder(records, op);
      if (next !== records) draft.reset(next);
    }
  }
}

/** The ops that place records in the order (`predictRecords`), on whole records. */
function predictInOrder(records: AnnotationRecords, op: PredictedOp): AnnotationRecords {
  switch (op.type) {
    case 'annotations.reorder': {
      const order = reorderedKeys(
        records,
        op.page.objectNumber,
        op.refs.map(annotationKey),
        typeof op.position === 'object'
          ? 'before' in op.position
            ? { before: annotationKey(op.position.before) }
            : { after: annotationKey(op.position.after) }
          : op.position,
      );
      return order === records.order ? records : { ...records, order };
    }
    case 'annotations.copy': {
      // Each copy shows under the object number it was given, after the
      // annotations there are.
      const made = copiesOf(records, op).flatMap(({ copy, of }) =>
        copy && !(annotationKey(copy.ref) in records.byKey) ? [{ copy, of }] : [],
      );
      if (!made.length) return records;
      const byKey = copyByKey(records);
      for (const { copy, of } of made) {
        byKey[annotationKey(copy.ref)] = { dto: copy, pictureVersion: 0, copyOf: of };
      }
      return {
        byKey,
        order: [...records.order, ...made.map(({ copy }) => annotationKey(copy.ref))],
      };
    }
    case 'annotations.restore': {
      const key = annotationKey(op.annotation.ref);
      if (key in records.byKey) return records;
      // Back in its place among the page's annotations.
      const page = op.annotation.page.objectNumber;
      const onPage = records.order.filter(
        (each) => records.byKey[each]!.dto.page.objectNumber === page,
      );
      const before = onPage[op.index];
      const at = before === undefined ? records.order.length : records.order.indexOf(before);
      const byKey = copyByKey(records);
      byKey[key] = { dto: op.annotation, pictureVersion: 0 };
      return {
        byKey,
        order: [...records.order.slice(0, at), key, ...records.order.slice(at)],
      };
    }
    default:
      return records;
  }
}

/** What undoing one op looks like, over the records it applies to. */
function undoOfOp(draft: RecordsDraft, op: ChangeOp): PredictedOp[] {
  switch (op.type) {
    case 'annotations.create':
      return op.objectNumber === undefined
        ? []
        : [
            {
              type: 'annotations.delete',
              ref: { kind: 'objectNumber', page: op.page, objectNumber: op.objectNumber },
            },
          ];
    case 'annotations.update': {
      const stored = draft.get(annotationKey(op.ref));
      if (!stored) return [];
      let after: Annotation;
      try {
        after = annotationAfter(stored.dto, op.patch);
      } catch {
        return [];
      }
      const patch = {
        ...annotationPatchBetween(after, stored.dto),
        subtype: stored.dto.subtype,
      } as AnnotationPatch;
      return [{ type: 'annotations.update', ref: op.ref, patch }];
    }
    case 'annotations.delete': {
      // Everything that went with it comes back, each in its place.
      const page = draft.onPage(op.ref.page.objectNumber);
      const gone = new Set(deletedWith(page, op.ref));
      return page.flatMap((annotation, index): PredictedOp[] =>
        gone.has(annotation) ? [{ type: 'annotations.restore', annotation, index }] : [],
      );
    }
    case 'annotations.copy':
      // The copies go: a reply or a popup among them goes with its parent.
      return copiesOf(draft.done(), op).map(({ ref }) => ({ type: 'annotations.delete', ref }));
    case 'annotations.reorder':
      // The page's whole order as it was.
      return [
        {
          type: 'annotations.reorder',
          page: op.page,
          refs: draft.onPage(op.page.objectNumber).map((annotation) => annotation.ref),
          position: 'start',
        },
      ];
    default:
      return [];
  }
}

/**
 * What undoing `ops` looks like, read off the records they apply to, each
 * over what the ones before it left: the ops that bring the records back,
 * the last op's first. It is drawing only: the engine undoes a change by
 * its own record of it.
 */
export function undoOf(records: AnnotationRecords, ops: readonly ChangeOp[]): PredictedOp[] {
  const undo: PredictedOp[][] = [];
  const draft = new RecordsDraft(records);
  for (const op of ops) {
    undo.push(undoOfOp(draft, op));
    predictInto(draft, op);
  }
  return undo.reverse().flat();
}

/* ── the mirror ──────────────────────────────────────────────────────────── */

/**
 * The records mirror. Every change it applies is published on the internal
 * `recordsChanged` event, where sync/confirmed.ts reacts to it.
 */
export function createRecordsMirror(
  ctx: Pick<AnnotationContext, 'mirror' | 'doc' | 'document'>,
  events: Pick<AnnotationEvents, 'recordsChanged'>,
): Mirror<AnnotationRecords> {
  const records: Mirror<AnnotationRecords> = ctx.mirror<AnnotationRecords>({
    name: 'records',
    initial: () => NO_RECORDS,
    // Without `doc.annotate.read` the bulk read would be refused: skip it
    // and report `forbidden`; a later refresh checks again.
    readable: () => ctx.doc?.security.allows('doc.annotate.read') ?? true,
    load: async (doc) => {
      const list = await doc.annotations.list();
      return {
        value: fromSnapshot(records.get(), list.annotations),
        cursor: list.auditHead,
      };
    },
    fold: foldRecords,
    predict: predictRecords,
    predictAll: predictAllRecords,
    loadPages: async (doc, pages) => {
      // A page a delete took has nothing to read: its records just go.
      const present = new Set(ctx.document()?.pages.map((page) => page.ref.objectNumber));
      const reading = pages.filter((page) => present.has(page.objectNumber));
      const { annotations } = reading.length
        ? await doc.annotations.list({ pages: reading })
        : { annotations: [] };
      return (current) => withPages(current, pages, annotations);
    },
    onChanged: (change) => events.recordsChanged.emit(change),
  });
  return records;
}
