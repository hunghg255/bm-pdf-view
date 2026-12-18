import type { FoldedText, PageObjectNumber, PageTextSnapshot } from '@bm-pdf-view/engine-core/runtime';
import { foldText } from '@bm-pdf-view/engine-core/runtime';

import type { DocumentSession } from '../../../document-session/DocumentSession';

export interface PageCorpus {
  /** Default-fold (`{}`) corpus; `folded.original` is `snapshot.text`. */
  folded: FoldedText;
  /**
   * The page text snapshot the corpus was folded from — carried so match
   * ranges (text space) can be converted to character space via the
   * engine-core charmap helpers without re-reading the page.
   */
  snapshot: PageTextSnapshot;
}

interface PageCorpusEntry extends PageCorpus {
  /** The session mutation sequence the entry was built at. */
  seq: number;
  /** What it holds in memory, about (see {@link entryBytes}). */
  bytes: number;
}

/**
 * Per-session, per-page search corpus: the page's text snapshot plus its
 * default fold (the one literal queries with default options search).
 * This is the local engine's in-memory equivalent of the server's corpus
 * artifacts — same fold version, same shape, built lazily on first search
 * and reused across slices and re-queries.
 *
 * Version-keyed on `DocumentSession.cacheSeq()` per page (not per
 * session): a form fill or annotation edit bumps the sequence, and only
 * the pages actually re-read after that pay the re-extraction — untouched
 * cache entries for other pages are refreshed lazily as they're revisited.
 *
 * Capped in bytes: search touches every page of arbitrarily large
 * documents, so entries evict in insertion order past `MAX_CACHED_BYTES`
 * (bounded regardless of document size). A byte cap, not a page count:
 * 512 pages, the count it replaced, made every new query on a longer
 * document read all its text again (a page-sized cache under a front-to-back
 * scan never hits), while a scanned page's entry is a few bytes and a dense
 * table page's can be 100 KB.
 */
const MAX_CACHED_BYTES = 64 * 1024 * 1024;

interface SessionCorpus {
  readonly pages: Map<PageObjectNumber, PageCorpusEntry>;
  bytes: number;
}

const cache = new WeakMap<DocumentSession, SessionCorpus>();

/** The page's corpus when it is cached for the document as it reads now. */
export function cachedPageCorpus(
  session: DocumentSession,
  pageObjectNumber: PageObjectNumber,
): PageCorpus | null {
  const hit = cache.get(session)?.pages.get(pageObjectNumber);
  return hit && hit.seq === session.cacheSeq() ? hit : null;
}

/**
 * Folds the page's text and caches it as the page's corpus, for `seq`: the
 * session's {@link DocumentSession.cacheSeq} from before the text was read.
 */
export function storePageCorpus(
  session: DocumentSession,
  pageObjectNumber: PageObjectNumber,
  seq: number,
  snapshot: PageTextSnapshot,
): PageCorpus {
  let corpus = cache.get(session);
  if (!corpus) {
    corpus = { pages: new Map(), bytes: 0 };
    cache.set(session, corpus);
  }
  const folded = foldText(snapshot.text);
  const entry: PageCorpusEntry = {
    seq,
    folded,
    snapshot,
    bytes: entryBytes(snapshot, folded),
  };

  const { pages } = corpus;
  const previous = pages.get(pageObjectNumber);
  if (previous) {
    pages.delete(pageObjectNumber); // re-insert = most recently used
    corpus.bytes -= previous.bytes;
  }
  pages.set(pageObjectNumber, entry);
  corpus.bytes += entry.bytes;
  for (const [oldest, old] of pages) {
    if (corpus.bytes <= MAX_CACHED_BYTES || oldest === pageObjectNumber) break;
    pages.delete(oldest);
    corpus.bytes -= old.bytes;
  }
  return entry;
}

/** About what an entry holds in memory: its strings, the fold map, the anchors. */
function entryBytes(snapshot: PageTextSnapshot, folded: FoldedText): number {
  return (
    256 +
    2 * (snapshot.text.length + folded.folded.length) +
    folded.map.byteLength +
    32 * (snapshot.charMap?.length ?? 0)
  );
}
