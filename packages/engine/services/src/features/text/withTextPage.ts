import type { PageObjectNumber } from '@bm-pdf-view/engine-core/runtime';
import { EngineError, EngineErrorCode } from '@bm-pdf-view/engine-core/runtime';
import type { PdfRuntimeModule, Ptr } from '@bm-pdf-view/engine-runtime';

import type { DocumentSession } from '../../document-session/DocumentSession';
import { throwIfAborted } from '../../shared/abort';
import type { Slices } from '../../shared/slices';

/**
 * Runs `use` on the page's PDFium text page: the page is taken from the
 * session's pool (loading in slices when it isn't parsed, so an abort stops
 * the load), its text page opened (`FPDFText_LoadPage`, the costly part of
 * every text read), and both released in reverse order when `use` settles.
 * One text page serves several reads: search reads a page's text and, when
 * it matches, its geometry from the same one.
 */
export async function withTextPage<T>(
  runtime: PdfRuntimeModule,
  session: DocumentSession,
  pageObjectNumber: PageObjectNumber,
  signal: AbortSignal,
  slices: Slices,
  use: (textPagePtr: Ptr) => T | Promise<T>,
): Promise<T> {
  throwIfAborted(signal);
  const { fn } = runtime;
  const pool = session.pagePool();
  const pagePtr = await pool.acquireInSlices(pageObjectNumber, signal, slices);
  try {
    throwIfAborted(signal);
    const textPagePtr = fn.FPDFText_LoadPage(pagePtr);
    if (!textPagePtr) {
      throw new EngineError(
        EngineErrorCode.RuntimeUnavailable,
        `FPDFText_LoadPage returned null for page object ${pageObjectNumber}`,
      );
    }
    try {
      throwIfAborted(signal);
      return await use(textPagePtr);
    } finally {
      fn.FPDFText_ClosePage(textPagePtr);
    }
  } finally {
    pool.release(pageObjectNumber);
  }
}
