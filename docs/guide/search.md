# Search

Text search is `searchPlugin()` plus `<SearchLayer />` to highlight the hits on the pages. The `pdf-search-bar` item gives you a ready input with a match count and previous/next.

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-search-bar.json
```

```tsx
import { renderPlugin } from '@/components/bm-pdf-view/react/render';
import { SearchLayer, searchPlugin } from '@/components/bm-pdf-view/react/search';
import { stagePlugin } from '@/components/bm-pdf-view/react/stage';
import { PdfDocument } from '@/components/bm-pdf-view/ui/pdf-document';
import { PdfPages } from '@/components/bm-pdf-view/ui/pdf-pages';
import { PdfSearchBar } from '@/components/bm-pdf-view/ui/search-bar';
import { Toolbar } from '@/components/bm-pdf-view/ui/toolbar';

const plugins = [stagePlugin(), renderPlugin(), searchPlugin()];

export function SearchableViewer() {
  return (
    <PdfDocument src="/report.pdf" plugins={plugins} className="h-[80vh]">
      <Toolbar>
        <PdfSearchBar className="w-72" placeholder="Find in document" />
      </Toolbar>
      <PdfPages layers={() => <SearchLayer />} />
    </PdfDocument>
  );
}
```

Enter goes to the next match, Shift+Enter to the previous one. `PdfSearchBar` takes `matchCase` and `wholeWord`.

## Your own search UI

`usePdfSearch()` (item `use-pdf-search`) is a debounced search with everything a search box needs:

```tsx
import { usePdfSearch } from '@/hooks/bm-pdf-view/use-pdf-search';

export function FindBox() {
  const search = usePdfSearch({ debounceMs: 300 });
  return (
    <div>
      <input value={search.query} onChange={(event) => search.setQuery(event.target.value)} />
      <span>{search.hitCount ? `${search.activeHit} / ${search.hitCount}` : search.searching ? '…' : ''}</span>
      <button onClick={search.previous}>Previous</button>
      <button onClick={search.next}>Next</button>
    </div>
  );
}
```

Or drive the plugin directly with `useSearch()` and read its state with `useSearchState()`:

```tsx
import { useSearch, useSearchState } from '@/components/bm-pdf-view/react/search';

export function SearchFor({ text }: { text: string }) {
  const search = useSearch();
  const hitCount = useSearchState((state) => state.hitCount);
  return (
    <button onClick={() => void search.search({ text, wholeWord: true }).then(() => search.revealActiveHit())}>
      Find “{text}” ({hitCount})
    </button>
  );
}
```

`useSearchHits(page)` returns the hits on one page — for a results list, or your own highlight layer.

## In the full viewer

Search is on by default in `<PDFViewer>`; turn it off with <code v-pre>features={{ search: false }}</code>, and pass plugin settings with <code v-pre>plugins={{ search: { ... } }}</code>.
