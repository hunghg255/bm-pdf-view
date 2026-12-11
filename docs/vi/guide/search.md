# Tìm kiếm

Tìm kiếm văn bản gồm `searchPlugin()` và `<SearchLayer />` để đánh dấu kết quả trên trang. Item `pdf-search-bar` cho bạn ô tìm kiếm có sẵn số kết quả và nút trước/sau.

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

Enter để tới kết quả tiếp theo, Shift+Enter để về kết quả trước. `PdfSearchBar` nhận `matchCase` và `wholeWord`.

## Giao diện tìm kiếm của riêng bạn

`usePdfSearch()` (item `use-pdf-search`) là tìm kiếm có debounce với mọi thứ một ô tìm kiếm cần:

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

Hoặc điều khiển plugin trực tiếp bằng `useSearch()` và đọc trạng thái bằng `useSearchState()`:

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

`useSearchHits(page)` trả về các kết quả trên một trang — cho danh sách kết quả, hoặc lớp đánh dấu của riêng bạn.

## Trong trình xem đầy đủ

Tìm kiếm bật sẵn trong `<PDFViewer>`; tắt bằng <code v-pre>features={{ search: false }}</code>, và truyền thiết lập plugin bằng <code v-pre>plugins={{ search: { ... } }}</code>.
