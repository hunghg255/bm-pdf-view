import type {
  NamedPageEntry,
  PageBoxes,
  PageLayout,
  PageListSnapshot,
  PageTabOrder,
  PdfCoordinates,
  PdfDestination,
  PdfPageActions,
  PdfRect,
  PdfRotation,
  VisibleBoxOf,
} from "@bm-pdf-view/engine-core/runtime";
import {
  EngineError,
  EngineErrorCode,
  labelAt,
  normalizePdfRect,
  pageBoxesOf,
  pageRotationOf,
  pdfRectSize,
  toPageRef,
} from "@bm-pdf-view/engine-core/runtime";
import type {
  PdfFunctions,
  PdfRuntimeMemory,
  PdfRuntimeModule,
  Ptr,
} from "@bm-pdf-view/engine-runtime";

import type { DocumentSession } from "../../document-session/DocumentSession";
import { withScratch, withScratchN } from "../../runtime/memory/scratch";
import { readUtf16String, readUtf8String } from "../../runtime/memory/strings";
import {
  F32_BYTES,
  I32_BYTES,
  RECTF_BYTES,
  readF32,
  readI32,
  readRectF,
} from "../../runtime/memory/structs";
import { U64_BYTES, pokeU64 } from "../../runtime/memory/u64";
import { throwIfAborted } from "../../shared/abort";
import {
  ActionReadBudgetTracker,
  readActionModel,
} from "../actions/ActionModelReader";
import { readViewports } from "../measure/internal/readViewports";
import { readLabelSections } from "./internal/pageLabels";

// EPDF_PAGE_BOX_TYPE (public/fpdfview.h).
const BOX_MEDIA = 0;
const BOX_CROP = 1;
const BOX_BLEED = 2;
const BOX_TRIM = 3;
const BOX_ART = 4;

/**
 * Runtime-agnostic page geometry reader. Produces the `pages.list()`
 * snapshot from the lightweight `...ByIndex` PDFium bindings and the raw
 * viewport ones, none of which load or parse a page (no `pagePtr`), so
 * listing stays cheap. Shared
 * verbatim by the local WASM worker and the server native worker, so a
 * given PDF yields an identical `PageListSnapshot` on both engines.
 */
export class PagesReader {
  constructor(
    private readonly runtime: PdfRuntimeModule,
    private readonly session: DocumentSession,
  ) {}

  read(signal: AbortSignal): PageListSnapshot<PdfCoordinates> {
    throwIfAborted(signal);
    const { fn, mem } = this.runtime;
    const docPtr = this.session.requireDocPtr();
    const records = this.session.allRecords();
    const actionBudget = new ActionReadBudgetTracker();
    const labels = readLabelSections(this.runtime, docPtr);

    // One scratch buffer per struct kind, reused across every page.
    return withScratchN(
      mem,
      [RECTF_BYTES, F32_BYTES, I32_BYTES],
      ([rectPtr, userUnitPtr, intPtr]) => {
        const pages: PageLayout<PdfCoordinates>[] = records.map((record) => {
          throwIfAborted(signal);
          const index = record.pageIndex;
          const actions = readPageActions(
            fn,
            mem,
            docPtr,
            record.pageObjectNumber,
            actionBudget,
          );
          const viewports = readViewports(fn, mem, docPtr, index);
          const boxes = readBoxes(fn, mem, docPtr, index, rectPtr);
          return {
            index,
            ref: toPageRef(record.pageObjectNumber),
            label: labelAt(labels, index),
            size: pdfRectSize(boxes.crop),
            rotation: readRotation(fn, mem, docPtr, index, intPtr),
            userUnit: readUserUnit(fn, mem, docPtr, index, userUnitPtr),
            tabOrder: readTabOrder(fn, mem, docPtr, index),
            boxes,
            pdfCropBox: boxes.crop,
            ...(actions ? { actions } : {}),
            ...(viewports.length ? { viewports } : {}),
          };
        });
        return {
          pageCount: pages.length,
          pages,
          labels,
          namedPages: readNamedPages(fn, mem, docPtr),
        };
      },
    );
  }
}

function readPageActions(
  fn: PdfFunctions,
  mem: PdfRuntimeMemory,
  docPtr: Ptr,
  pageObjectNumber: number,
  budget: ActionReadBudgetTracker,
): PdfPageActions<PdfDestination> | undefined {
  if (!mayHaveAdditionalActions(fn, mem, docPtr, pageObjectNumber))
    return undefined;
  const actions: PdfPageActions<PdfDestination> = {};
  const open = readActionModel(
    fn,
    mem,
    docPtr,
    fn.EPDFDoc_GetPageActionModel(docPtr, pageObjectNumber, 0),
    budget,
  );
  const close = readActionModel(
    fn,
    mem,
    docPtr,
    fn.EPDFDoc_GetPageActionModel(docPtr, pageObjectNumber, 1),
    budget,
  );
  if (open) actions.open = open;
  if (close) actions.close = close;
  return open || close ? actions : undefined;
}

// `/AA` written as a key, in the bytes of a page dictionary.
const AA_KEY = new TextEncoder().encode("/AA");
// What the page dictionary needn't carry to tell whether it has `/AA`.
const NOT_AA = "Resources Contents Annots Parent Thumb B PieceInfo Metadata";

/**
 * Whether the page's own dictionary may have `/AA` (ISO 32000 makes it
 * not inheritable). `EPDFDoc_GetPageActionModel` finds the page by walking
 * the page list for its object number, O(pages) per call, so asking it of
 * every page made `pages.list` O(pages²): 0.8 s at 10,000 pages. Reading the
 * dictionary by its object number costs no walk; only a page that may have
 * `/AA` goes on to the model. A false positive (a nested `/AA`, a name that
 * starts with it) only costs that call; when the dictionary can't be read
 * this way the answer is yes.
 */
function mayHaveAdditionalActions(
  fn: PdfFunctions,
  mem: PdfRuntimeMemory,
  docPtr: Ptr,
  pageObjectNumber: number,
): boolean {
  return withScratch(mem, U64_BYTES, (sizePtr) => {
    // `unsigned long*`: 8 bytes on native, 4 on wasm32. Zero the whole slot.
    pokeU64(mem, sizePtr, 0);
    const bufferPtr = fn.EPDFDoc_ExportDictCanonicalToOwnedBuffer(
      docPtr,
      pageObjectNumber,
      "",
      NOT_AA,
      sizePtr,
    );
    if (!bufferPtr) return true;
    try {
      return includesBytes(
        mem.readBytes(bufferPtr, Number(mem.peek(sizePtr, "i32"))),
        AA_KEY,
      );
    } finally {
      fn.EPDF_FreeBuffer(bufferPtr);
    }
  });
}

function includesBytes(haystack: Uint8Array, needle: Uint8Array): boolean {
  const first = needle[0];
  const last = haystack.length - needle.length;
  outer: for (
    let i = haystack.indexOf(first);
    i !== -1 && i <= last;
    i = haystack.indexOf(first, i + 1)
  ) {
    for (let j = 1; j < needle.length; j++)
      if (haystack[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

/** One box as the page writes it, or `undefined` when it is absent, empty or not four numbers. */
function readWrittenBox(
  fn: PdfFunctions,
  mem: PdfRuntimeMemory,
  docPtr: Ptr,
  index: number,
  boxType: number,
  rectPtr: Ptr,
): PdfRect | undefined {
  if (!fn.EPDF_GetPageBoxByIndex(docPtr, index, boxType, rectPtr))
    return undefined;
  return normalizePdfRect(readRectF(mem, rectPtr));
}

/**
 * Each page's visible box, read the first time it is asked for: what a
 * result's destinations are measured on. A page that isn't in the document
 * has none.
 */
export function visibleBoxReader(
  runtime: PdfRuntimeModule,
  session: DocumentSession,
): VisibleBoxOf {
  const boxes = new Map<number, PdfRect>();
  return (page) => {
    const known = boxes.get(page.objectNumber);
    if (known) return known;
    // The session's registry answers in O(1); it throws NotFound for a page
    // that isn't in the document. (A reader is made per job: indexing every
    // page here cost each page-space result O(pages).)
    const index = session.recordByObjectNumber(page.objectNumber).pageIndex;
    const { fn, mem } = runtime;
    const docPtr = session.requireDocPtr();
    const box = withScratch(
      mem,
      RECTF_BYTES,
      (rectPtr) => readBoxes(fn, mem, docPtr, index, rectPtr).crop,
    );
    boxes.set(page.objectNumber, box);
    return box;
  };
}

/** The page's five boxes as ISO 32000 defines them; `crop` is the visible page. */
export function readBoxes(
  fn: PdfFunctions,
  mem: PdfRuntimeMemory,
  docPtr: Ptr,
  index: number,
  rectPtr: Ptr,
): PageBoxes<PdfCoordinates> {
  const read = (boxType: number) =>
    readWrittenBox(fn, mem, docPtr, index, boxType, rectPtr);
  return pageBoxesOf({
    media: read(BOX_MEDIA),
    crop: read(BOX_CROP),
    bleed: read(BOX_BLEED),
    trim: read(BOX_TRIM),
    art: read(BOX_ART),
  });
}

/** The turn of the page at `index` as it reads: its own `/Rotate`, or the one it inherits. */
export function rotationAt(
  runtime: PdfRuntimeModule,
  docPtr: Ptr,
  index: number,
): PdfRotation {
  return withScratch(runtime.mem, 4, (intPtr) =>
    readRotation(runtime.fn, runtime.mem, docPtr, index, intPtr),
  );
}

/** The page's turn: its `/Rotate` as written, read by the rules of `pageRotationOf`. */
function readRotation(
  fn: PdfFunctions,
  mem: PdfRuntimeMemory,
  docPtr: Ptr,
  index: number,
  intPtr: Ptr,
): PdfRotation {
  if (!fn.EPDF_GetPageRotateByIndex(docPtr, index, intPtr)) return 0;
  return pageRotationOf(readI32(mem, intPtr));
}

function readUserUnit(
  fn: PdfFunctions,
  mem: PdfRuntimeMemory,
  docPtr: Ptr,
  index: number,
  userUnitPtr: Ptr,
): number {
  if (!fn.EPDF_GetPageUserUnitByIndex(docPtr, index, userUnitPtr)) return 1;
  const value = readF32(mem, userUnitPtr, 0);
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/** `/Tabs` names, as the file writes them. */
const TAB_ORDER: Readonly<Record<string, PageTabOrder>> = {
  R: "rows",
  C: "columns",
  S: "structure",
  A: "annotations",
  W: "widgets",
};

/** The page's `/Tabs`; `null` when it sets none, or one PDF doesn't define. */
function readTabOrder(
  fn: PdfFunctions,
  mem: PdfRuntimeMemory,
  docPtr: Ptr,
  index: number,
): PageTabOrder | null {
  const name = readUtf8String(mem, (buf, capacity) =>
    fn.EPDF_GetPageTabOrderByIndex(docPtr, index, buf, capacity),
  );
  return name ? (TAB_ORDER[name] ?? null) : null;
}

// `EPDF_NAMED_PAGE_TREE_*` / `EPDF_NAMED_PAGE_KIND_*` from public/epdf_named_pages.h.
const NAMED_PAGE_TREES = [0, 1] as const; // Pages, Templates
const NAMED_PAGE_KIND_PAGE = 0;
const NAMED_PAGE_KIND_TEMPLATE = 1;

/**
 * The catalog's `/Names /Pages` and `/Names /Templates` registrations, in
 * tree order, each value classified by the fork (page / template /
 * dangling). Page-identity data like `label`, so it ships inside the same
 * snapshot — a registration is only meaningful against the page set that
 * contains its target.
 */
function readNamedPages(
  fn: PdfFunctions,
  mem: PdfRuntimeMemory,
  docPtr: Ptr,
): NamedPageEntry[] {
  const entries: NamedPageEntry[] = [];
  withScratchN(mem, [4, 4], ([objNumPtr, kindPtr]) => {
    for (const tree of NAMED_PAGE_TREES) {
      const count = fn.EPDFDoc_GetNamedPageCount(docPtr, tree);
      for (let index = 0; index < count; index++) {
        const name = readUtf16String(
          mem,
          (buf, capacity) =>
            fn.EPDFDoc_GetNamedPageAt(
              docPtr,
              tree,
              index,
              buf,
              capacity,
              objNumPtr,
              kindPtr,
            ),
          "",
        );
        if (name === null) continue;
        const objectNumber = Number(mem.peek(objNumPtr, "i32")) >>> 0;
        const kind = Number(mem.peek(kindPtr, "i32"));
        entries.push({
          name,
          target:
            kind === NAMED_PAGE_KIND_PAGE
              ? { kind: "page", page: toPageRef(objectNumber) }
              : kind === NAMED_PAGE_KIND_TEMPLATE
                ? { kind: "template", objectNumber }
                : { kind: "dangling" },
        });
      }
    }
  });
  return entries;
}
