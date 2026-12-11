# Ghép các item registry

Mọi trình xem bạn tự ghép đều có cùng hình dạng:

1. một `<PdfDocument src plugins>` (mở PDF và render con khi tài liệu sẵn sàng),
2. các **plugin** cho tính năng bạn dùng,
3. các **component** bên trong — thanh công cụ, panel — và các **lớp trang** trong `<PdfPages layers>`.

| Tính năng | Plugin trong `plugins` | Lớp trang trong `<PdfPages layers>` | Item giao diện |
| :-- | :-- | :-- | :-- |
| Trang, zoom, chuyển trang, xoay | `stagePlugin()`, `renderPlugin()` | (có sẵn) | `pdf-zoom-controls`, `pdf-page-navigation`, `pdf-rotate` |
| Ảnh thu nhỏ | `thumbnailsPlugin()` | — | `pdf-thumbnails`, `pdf-sidebar` |
| Tìm kiếm | `searchPlugin()` | `<SearchLayer />` | `pdf-search-bar` |
| Chọn văn bản | `interactionPlugin()`, `selectionPlugin()` | `<SelectionLayer />` | — |
| Bookmark | `outlinePlugin()` | — | `pdf-outline-panel` |
| Chú thích | `interactionPlugin()`, `annotationPlugin()` (+ `selectionPlugin()` cho đánh dấu văn bản) | `<AnnotationLayer />` | `pdf-annotation-toolbar` |
| Biểu mẫu | `interactionPlugin()`, `formPlugin()` | `<FormLayer />` | — |
| Liên kết | `interactionPlugin()`, `linkPlugin()` | `<LinkLayer />` | — |
| In, tải về | (có sẵn) | — | `pdf-print`, `pdf-download` |
| Toàn màn hình | — | — | `pdf-fullscreen` |

Thêm các item cần dùng trong một lệnh — các phụ thuộc registry đi kèm:

```sh
npx shadcn@latest add \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-document.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-pages.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-zoom-controls.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-search-bar.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-outline-panel.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-sidebar.json
```

## Ví dụ: bookmark, tìm kiếm và chọn văn bản

```tsx
import { interactionPlugin } from '@/components/bm-pdf-view/react/interaction';
import { outlinePlugin } from '@/components/bm-pdf-view/react/outline';
import { renderPlugin } from '@/components/bm-pdf-view/react/render';
import { SearchLayer, searchPlugin } from '@/components/bm-pdf-view/react/search';
import { SelectionLayer, selectionPlugin } from '@/components/bm-pdf-view/react/selection';
import { stagePlugin } from '@/components/bm-pdf-view/react/stage';
import { PdfOutlinePanel } from '@/components/bm-pdf-view/ui/outline-panel';
import { PdfDocument } from '@/components/bm-pdf-view/ui/pdf-document';
import { PdfPages } from '@/components/bm-pdf-view/ui/pdf-pages';
import { PdfSearchBar } from '@/components/bm-pdf-view/ui/search-bar';
import { PdfSidebar } from '@/components/bm-pdf-view/ui/sidebar';
import { Toolbar, ToolbarSpacer } from '@/components/bm-pdf-view/ui/toolbar';
import { PdfZoomControls } from '@/components/bm-pdf-view/ui/zoom-controls';

const plugins = [
  stagePlugin(),
  renderPlugin(),
  interactionPlugin(),
  selectionPlugin(),
  searchPlugin(),
  outlinePlugin(),
];

export function Handbook() {
  return (
    <PdfDocument src="/handbook.pdf" plugins={plugins} className="h-screen">
      <Toolbar>
        <PdfZoomControls />
        <ToolbarSpacer />
        <PdfSearchBar className="w-64" />
      </Toolbar>
      <div className="flex min-h-0 flex-1">
        <PdfSidebar header="Bookmarks" className="w-64">
          <PdfOutlinePanel />
        </PdfSidebar>
        <PdfPages
          layers={() => (
            <>
              <SearchLayer />
              <SelectionLayer />
            </>
          )}
        />
      </div>
    </PdfDocument>
  );
}
```

## Thay giao diện, giữ logic

Các component có style rất mỏng: hành vi nằm trong hook (`use-pdf-zoom`, `use-pdf-search`, `use-pdf-page-navigation`, ...). Xoá một component và tự viết nút dựa trên hook — hoặc dựa thẳng trên các hook headless (`useStage()`, `useSearch()`). Xem [React hook](/vi/guide/react-hooks).

## Style

Các item có style dùng token của shadcn (`bg-background`, `text-muted-foreground`, `border`, `bg-accent`, `ring-ring`) cùng `bg-pdf-canvas` từ item `pdf-theme`, và nhận `className` được ưu tiên hơn class của chính nó (`cn()` với tailwind-merge).

## Khối dựng sẵn

- `pdf-viewer-minimal`: trang, zoom, chuyển trang — xem [Trình xem tối giản](/vi/guide/minimal-viewer).
- `pdf-thumbnails-viewer`: thêm ảnh thu nhỏ, tìm kiếm, chọn văn bản, xoay, in, tải về, toàn màn hình — xem [Ảnh thu nhỏ](/vi/guide/thumbnails).
- `pdf-viewer`: mọi thứ — xem [Khối trình xem đầy đủ](/vi/guide/full-viewer).
