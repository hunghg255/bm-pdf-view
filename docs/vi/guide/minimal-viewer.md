# Trình xem tối giản

Khối `pdf-viewer-minimal` là trình xem nhỏ nhất mà vẫn hữu ích — trang, zoom và chuyển trang — ghép từ các item nhỏ. Đây là điểm khởi đầu tốt: khối là một tệp trong ứng dụng của bạn, cứ thoải mái sửa.

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer-minimal.json
```

```tsx
import { PdfViewerMinimal } from '@/components/bm-pdf-view/blocks/pdf-viewer-minimal';

export function Report() {
  return <PdfViewerMinimal src="/report.pdf" className="h-[80vh]" />;
}
```

## Gồm những gì

Đây là mã nguồn của khối (`components/bm-pdf-view/blocks/pdf-viewer-minimal.tsx`):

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

- `<PdfDocument src plugins>` mở PDF (URL, bytes hoặc `File`) bằng engine dùng chung của ứng dụng và render con của nó khi tài liệu sẵn sàng.
- `stagePlugin()` và `renderPlugin()` là hai plugin mọi trình xem đều cần.
- `<PdfPages>` là khung xem trang ảo hoá, cuộn và zoom được. Nó lấp đầy phần tử cha, nên phần tử cha cần có chiều cao.
- `<Toolbar>`, `<PdfPageNavigation>` và `<PdfZoomControls>` dùng token của shadcn và nhận `className`.

## Không dùng component có style

Cùng trình xem đó chỉ với các item headless, gần với phần lõi nhất:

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
