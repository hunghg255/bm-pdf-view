/**
 * A page argument as plugins take it, a `PageRef` or a zero-based index into
 * the document's page list (display order), looked up two ways. A read asks
 * {@link findPage} and gets null for a page that isn't there: reads run while
 * rendering, and a page deleted mid-render must not break a layer. A verb asks
 * {@link pageOf}, which refuses with `not-found`.
 */
import { pageRefsEqual, type PageRef } from '@bm-pdf-view/engine-core/runtime';

import { PluginError } from './errors';
import type { PageInfo } from './types';

/** What `ctx.getPage` reads: the page `page` names in `pages`, or null. */
export function findPage(pages: readonly PageInfo[], page: PageRef | number): PageInfo | null {
  if (typeof page === 'number') return pages[page] ?? null;
  const found = byObjectNumber(pages).get(page.objectNumber);
  return found && pageRefsEqual(found.ref, page) ? found : null;
}

/**
 * Each page list's pages by object number, built once per list: every layer,
 * read and search hit looks its page up, and a walk of 10,000 pages for each
 * is what made those reads slow. The first page with a number wins, as a walk
 * finds it. A list is replaced, not changed, when pages change; one that grew
 * or shrank in place is indexed again.
 */
const indexes = new WeakMap<readonly PageInfo[], { length: number; pages: Map<number, PageInfo> }>();

function byObjectNumber(pages: readonly PageInfo[]): ReadonlyMap<number, PageInfo> {
  let index = indexes.get(pages);
  if (!index || index.length !== pages.length) {
    const byNumber = new Map<number, PageInfo>();
    for (const page of pages) {
      if (!byNumber.has(page.ref.objectNumber)) byNumber.set(page.ref.objectNumber, page);
    }
    index = { length: pages.length, pages: byNumber };
    indexes.set(pages, index);
  }
  return index.pages;
}

/** What `ctx.pageOf` resolves: the page `page` names in `pages`. Throws `not-found` when there is none. */
export function pageOf(
  pages: readonly PageInfo[],
  page: PageRef | number,
  capability: string,
): PageInfo {
  const found = findPage(pages, page);
  if (found) return found;
  throw new PluginError(
    'not-found',
    capability,
    typeof page === 'number'
      ? `there is no page ${page} in this document`
      : `page ${page.objectNumber} is not in this document`,
  );
}
