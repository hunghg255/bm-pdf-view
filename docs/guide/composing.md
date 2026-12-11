# Composing registry items

Every viewer you compose has the same shape:

1. a `<PdfDocument src plugins>` (it opens the PDF and renders its children once the document is ready),
2. the **plugins** for the features you use,
3. **components** inside it — toolbars, panels — and **page layers** inside `<PdfPages layers>`.

| Feature | Plugin(s) in `plugins` | Page layer in `<PdfPages layers>` | UI items |
| :-- | :-- | :-- | :-- |
| Pages, zoom, navigation, rotation | `stagePlugin()`, `renderPlugin()` | (built in) | `pdf-zoom-controls`, `pdf-page-navigation`, `pdf-rotate` |
| Thumbnails | `thumbnailsPlugin()` | — | `pdf-thumbnails`, `pdf-sidebar` |
| Search | `searchPlugin()` | `<SearchLayer />` | `pdf-search-bar` |
| Text selection | `interactionPlugin()`, `selectionPlugin()` | `<SelectionLayer />` | — |
| Bookmarks | `outlinePlugin()` | — | `pdf-outline-panel` |
| Annotations | `interactionPlugin()`, `annotationPlugin()` (+ `selectionPlugin()` for text markup) | `<AnnotationLayer />` | `pdf-annotation-toolbar` |
| Forms | `interactionPlugin()`, `formPlugin()` | `<FormLayer />` | — |
| Links | `interactionPlugin()`, `linkPlugin()` | `<LinkLayer />` | — |
| Print, download | (built in) | — | `pdf-print`, `pdf-download` |
| Fullscreen | — | — | `pdf-fullscreen` |

Add the items you need in one command — registry dependencies come along:

```sh
npx shadcn@latest add \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-document.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-pages.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-zoom-controls.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-search-bar.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-outline-panel.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-sidebar.json
```

## Example: bookmarks, search and selection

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

## Replacing the UI, keeping the logic

The styled components are thin: the behavior lives in hooks (`use-pdf-zoom`, `use-pdf-search`, `use-pdf-page-navigation`, ...). Delete a component and write your own button against the hook — or against the headless hooks (`useStage()`, `useSearch()`) directly. See [React hooks](/guide/react-hooks).

## Styling

The styled items use the shadcn tokens (`bg-background`, `text-muted-foreground`, `border`, `bg-accent`, `ring-ring`) plus `bg-pdf-canvas` from the `pdf-theme` item, and take a `className` that wins over their own classes (`cn()` with tailwind-merge).

## Ready-made blocks

- `pdf-viewer-minimal`: pages, zoom, page navigation — see [Minimal viewer](/guide/minimal-viewer).
- `pdf-thumbnails-viewer`: plus thumbnails, search, selection, rotation, print, download, fullscreen — see [Thumbnails](/guide/thumbnails).
- `pdf-viewer`: everything — see [Full viewer block](/guide/full-viewer).
