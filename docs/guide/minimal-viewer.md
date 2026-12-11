# Minimal viewer

The `pdf-viewer-minimal` block is the smallest useful viewer — pages, zoom and page navigation — composed from the granular items. It is a good starting point: the block is a file in your app, so edit it freely.

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer-minimal.json
```

```tsx
import { PdfViewerMinimal } from '@/components/bm-pdf-view/blocks/pdf-viewer-minimal';

export function Report() {
  return <PdfViewerMinimal src="/report.pdf" className="h-[80vh]" />;
}
```

## What it is made of

This is the block's source (`components/bm-pdf-view/blocks/pdf-viewer-minimal.tsx`):

```tsx
import { renderPlugin } from '@/components/bm-pdf-view/react/render';
import { stagePlugin } from '@/components/bm-pdf-view/react/stage';
import { PdfDocument } from '@/components/bm-pdf-view/ui/pdf-document';
import { PdfPages } from '@/components/bm-pdf-view/ui/pdf-pages';
import { PdfPageNavigation } from '@/components/bm-pdf-view/ui/page-navigation';
import { Toolbar, ToolbarSpacer } from '@/components/bm-pdf-view/ui/toolbar';
import { PdfZoomControls } from '@/components/bm-pdf-view/ui/zoom-controls';
import type { PdfSource } from '@/lib/bm-pdf-view/source';
import { cn } from '@/lib/bm-pdf-view/utils';

// Read once by the viewer: made at module scope.
const plugins = [stagePlugin({ layout: 'vertical' }), renderPlugin()];

export interface PdfViewerMinimalProps {
  src: PdfSource;
  className?: string;
}

export function PdfViewerMinimal({ src, className }: PdfViewerMinimalProps) {
  return (
    <PdfDocument src={src} plugins={plugins} className={cn('bg-background h-full rounded-lg border', className)}>
      <Toolbar>
        <PdfPageNavigation />
        <ToolbarSpacer />
        <PdfZoomControls />
      </Toolbar>
      <PdfPages />
    </PdfDocument>
  );
}
```

- `<PdfDocument src plugins>` opens the PDF (a URL, bytes or a `File`) with the app's shared engine and renders its children once the document is ready.
- `stagePlugin()` and `renderPlugin()` are the two plugins every viewer needs.
- `<PdfPages>` is the virtualized, scrolling, zoomable page view. It fills its parent, so the parent needs a height.
- `<Toolbar>`, `<PdfPageNavigation>` and `<PdfZoomControls>` are styled with the shadcn tokens and take a `className`.

## Without the styled components

The same viewer with only the headless items, closest to the core:

```tsx
import { DocumentGate, Viewer } from '@/components/bm-pdf-view/react/runtime';
import { RenderLayer, renderPlugin } from '@/components/bm-pdf-view/react/render';
import { Stage, stagePlugin, useStage, useStageState } from '@/components/bm-pdf-view/react/stage';
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine();
const plugins = [stagePlugin(), renderPlugin()];
const documents = [{ source: { kind: 'url' as const, url: '/report.pdf' } }];

function Zoom() {
  const stage = useStage();
  const { zoomLevel } = useStageState();
  return (
    <div>
      <button onClick={() => stage.zoomOut()}>−</button>
      <span>{Math.round(zoomLevel * 100)}%</span>
      <button onClick={() => stage.zoomIn()}>+</button>
    </div>
  );
}

export function Minimal() {
  return (
    <Viewer engine={engine} plugins={plugins} initialDocuments={documents}>
      <DocumentGate fallback={<p>Loading…</p>}>
        <Zoom />
        <Stage style={{ height: 'calc(100vh - 40px)' }}>{() => <RenderLayer />}</Stage>
      </DocumentGate>
    </Viewer>
  );
}
```
