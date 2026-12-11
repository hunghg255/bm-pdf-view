# Thumbnails

Thumbnails are a **second Stage lens** over the same document: a scrolling column of small pages with its own camera, which follows the main view. The `pdf-thumbnails` item gives you `<PdfThumbnails>` and `thumbnailsPlugin()`.

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-thumbnails.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-sidebar.json
```

```tsx
import { renderPlugin } from '@/components/bm-pdf-view/react/render';
import { stagePlugin } from '@/components/bm-pdf-view/react/stage';
import { PdfDocument } from '@/components/bm-pdf-view/ui/pdf-document';
import { PdfPages } from '@/components/bm-pdf-view/ui/pdf-pages';
import { PdfSidebar } from '@/components/bm-pdf-view/ui/sidebar';
import { PdfThumbnails } from '@/components/bm-pdf-view/ui/thumbnails';
import { thumbnailsPlugin } from '@/lib/bm-pdf-view/thumbnails';

const plugins = [stagePlugin(), thumbnailsPlugin({ width: 140 }), renderPlugin()];

export function WithThumbnails() {
  return (
    <PdfDocument src="/report.pdf" plugins={plugins} className="h-[85vh]">
      <div className="flex min-h-0 flex-1">
        <PdfSidebar header="Pages" className="w-44">
          <PdfThumbnails />
        </PdfSidebar>
        <PdfPages />
      </div>
    </PdfDocument>
  );
}
```

A click on a thumbnail goes to the page; the column scrolls to keep the current page in view.

## How it works

`thumbnailsPlugin()` is just a configured `stagePlugin()` with its own id and token:

```ts
import { createCapabilityToken } from 'bm-pdf-view/core';
import { stagePlugin, type StageCapability } from 'bm-pdf-view/plugin-stage';

export const ThumbnailsToken = createCapabilityToken<StageCapability>('stage-thumbnails');

export const thumbnails = stagePlugin({
  id: 'stage-thumbnails',
  token: ThumbnailsToken,
  layout: 'grid',
  columns: 1,
  sizing: 'uniform',
  zoom: { pageWidth: 120 },
  gap: { px: 12 },
  pageFrame: { top: 0, right: 0, bottom: 18, left: 0 },
  fitAlign: { x: 'center', y: 'start' },
  interaction: false,
  zoomGestures: false,
});
```

`<Stage token={ThumbnailsToken}>` renders that lens, and `useStage(ThumbnailsToken)` controls it. The same idea gives you a page grid (`columns: 'auto'`) or a filmstrip (`layout: 'horizontal'`). Thumbnails render small pictures through the same render plugin, so they share its cache and its workers.

## The block

`pdf-thumbnails-viewer` puts it all together: thumbnail sidebar, search with highlights, text selection, zoom, rotation, print, download and fullscreen.

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-thumbnails-viewer.json
```

```tsx
import { PdfThumbnailsViewer } from '@/components/bm-pdf-view/blocks/pdf-thumbnails-viewer';

export function Report() {
  return <PdfThumbnailsViewer src="/report.pdf" className="h-screen" />;
}
```
