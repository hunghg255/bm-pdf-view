import type {
  CharMapAnchor,
  PageObjectNumber,
  PageTextSnapshot,
} from '@bm-pdf-view/engine-core/runtime';
import {
  charMapViolation,
  EngineError,
  EngineErrorCode,
  toPageText,
} from '@bm-pdf-view/engine-core/runtime';
import { NULL_PTR, type PdfRuntimeModule, type Ptr } from '@bm-pdf-view/engine-runtime';

import type { DocumentSession } from '../../document-session/DocumentSession';
import { withScratch } from '../../runtime/memory/scratch';
import type { Slices } from '../../shared/slices';
import { withTextPage } from './withTextPage';

/**
 * Per-page slow-path text reader. Acquires a `pagePtr` from the
 * `PagePtrPool` (a page not parsed yet loads in slices, so an abort stops the
 * load), opens a PDFium text page (`FPDFText_LoadPage`), extracts the page
 * text, and releases everything in reverse order.
 *
 * Index spaces (see engine-core `text/charmap.ts`): `charCount` is the
 * character space (`FPDFText_CountChars` — the space geometry runs tile);
 * `text` is the text projection. The two diverge when a character
 * contributes zero text units (non-printing) or two (supplementary plane);
 * `charMap` anchors encode exactly those deviations.
 *
 * Both come from the fork's batched extension calls, which share one
 * encoding authority (`FX_UTF16Encode`) so text and map can never
 * disagree:
 *
 *   - `EPDFText_GetTextFull` — true UTF-16LE extraction; supplementary
 *     characters arrive as surrogate pairs instead of being silently
 *     dropped by `FPDFText_GetText`'s UCS-2 encoder. Called once with an
 *     upper-bound buffer (2 units per character + NUL), so no measure
 *     round-trip.
 *   - `EPDFText_GetCharToTextMap` — the anchors, measure-then-fill. Zero
 *     anchors is the common (identity) page and skips the fill call.
 */
export class PageTextReader {
  constructor(
    private readonly runtime: PdfRuntimeModule,
    private readonly session: DocumentSession,
  ) {}

  read(
    pageObjectNumber: PageObjectNumber,
    signal: AbortSignal,
    slices: Slices,
  ): Promise<PageTextSnapshot> {
    return withTextPage(
      this.runtime,
      this.session,
      pageObjectNumber,
      signal,
      slices,
      (textPagePtr) => readPageText(this.runtime, textPagePtr, pageObjectNumber),
    );
  }
}

/** The text of an open text page (see {@link PageTextReader}). */
export function readPageText(
  runtime: PdfRuntimeModule,
  textPagePtr: Ptr,
  pageObjectNumber: PageObjectNumber,
): PageTextSnapshot {
  const { fn } = runtime;
  const charCount = Math.max(fn.FPDFText_CountChars(textPagePtr), 0);
  const text = readTextFull(runtime, textPagePtr, charCount);
  const charMap = readCharMap(runtime, textPagePtr, pageObjectNumber);
  // Cross-check the two calls against the shared invariants — a
  // disagreement is an engine bug and must fail loudly, never ship a
  // snapshot that slices wrong.
  const violation = charMapViolation(charCount, text.length, charMap);
  if (violation !== null) {
    throw new EngineError(
      EngineErrorCode.RuntimeUnavailable,
      `char map invariant violated for page object ${pageObjectNumber}: ${violation}`,
    );
  }
  // The fork returns the text as PDFium extracted it; what counts as
  // text is decided here, once, for search, `doc.text` and copy alike.
  return toPageText(charMap.length > 0 ? { text, charCount, charMap } : { text, charCount });
}

/**
 * Full-fidelity page text in one call: the buffer is sized at the maximum
 * possible expansion (every character a surrogate pair, plus the NUL), so
 * the returned requirement always fits and the measure round-trip is
 * skipped. The return value counts UTF-16 units including the terminator.
 */
function readTextFull(runtime: PdfRuntimeModule, textPagePtr: Ptr, charCount: number): string {
  if (charCount <= 0) return '';
  const { fn, mem } = runtime;
  const bufUnits = charCount * 2 + 1;
  return withScratch(mem, bufUnits * 2, (buf) => {
    const written = fn.EPDFText_GetTextFull(textPagePtr, buf, bufUnits);
    if (written <= 1) return '';
    return decodeUtf16Le(mem.readBytes(buf, (written - 1) * 2));
  });
}

/**
 * Well-formed UTF-16 decodes natively, about 25 times faster than building
 * the string from code units. The decoder is strict (a lone surrogate
 * throws) and keeps a leading U+FEFF, so it returns exactly what the
 * code-unit path does; text with a lone surrogate takes that path.
 */
const utf16Decoder =
  typeof TextDecoder === 'function'
    ? new TextDecoder('utf-16le', { fatal: true, ignoreBOM: true })
    : null;

function decodeUtf16Le(bytes: Uint8Array): string {
  if (utf16Decoder) {
    try {
      return utf16Decoder.decode(bytes);
    } catch {
      // A lone surrogate: kept as it is, below.
    }
  }
  return decodeUtf16Units(bytes);
}

function decodeUtf16Units(bytes: Uint8Array): string {
  const units = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
  let out = '';
  const CHUNK = 0x2000;
  for (let i = 0; i < units.length; i += CHUNK) {
    out += String.fromCharCode(...units.subarray(i, Math.min(i + CHUNK, units.length)));
  }
  return out;
}

/** Anchor struct layout: two little-endian i32s (see EPDF_CHAR_MAP_ANCHOR). */
const ANCHOR_BYTES = 8;

function readCharMap(
  runtime: PdfRuntimeModule,
  textPagePtr: Ptr,
  pageObjectNumber: PageObjectNumber,
): CharMapAnchor[] {
  const { fn, mem } = runtime;
  const count = fn.EPDFText_GetCharToTextMap(textPagePtr, NULL_PTR, 0);
  if (count < 0) {
    throw new EngineError(
      EngineErrorCode.RuntimeUnavailable,
      `EPDFText_GetCharToTextMap failed for page object ${pageObjectNumber}`,
    );
  }
  if (count === 0) return [];
  return withScratch(mem, count * ANCHOR_BYTES, (buf) => {
    fn.EPDFText_GetCharToTextMap(textPagePtr, buf, count);
    const bytes = mem.readBytes(buf, count * ANCHOR_BYTES);
    const words = new Int32Array(bytes.buffer, bytes.byteOffset, count * 2);
    const anchors: CharMapAnchor[] = new Array(count);
    for (let i = 0; i < count; i++) {
      anchors[i] = [words[i * 2], words[i * 2 + 1]];
    }
    return anchors;
  });
}
