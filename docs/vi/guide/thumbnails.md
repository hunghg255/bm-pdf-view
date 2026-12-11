# Ảnh thu nhỏ

Ảnh thu nhỏ là **lăng kính Stage thứ hai** trên cùng tài liệu: một cột trang nhỏ cuộn được với camera riêng, đi theo khung xem chính. Item `pdf-thumbnails` cung cấp `<PdfThumbnails>` và `thumbnailsPlugin()`.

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

Bấm vào ảnh thu nhỏ để tới trang đó; cột tự cuộn để giữ trang hiện tại trong tầm nhìn.

## Cách hoạt động

`thumbnailsPlugin()` chỉ là một `stagePlugin()` được cấu hình với id và token riêng:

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

`<Stage token={ThumbnailsToken}>` render lăng kính đó, và `useStage(ThumbnailsToken)` điều khiển nó. Cùng ý tưởng cho bạn lưới trang (`columns: 'auto'`) hoặc dải phim (`layout: 'horizontal'`). Ảnh thu nhỏ được vẽ qua cùng render plugin, nên dùng chung bộ nhớ đệm và worker.

## Khối dựng sẵn

`pdf-thumbnails-viewer` gói tất cả: thanh ảnh thu nhỏ, tìm kiếm có đánh dấu, chọn văn bản, zoom, xoay, in, tải về và toàn màn hình.

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-thumbnails-viewer.json
```

```tsx
import { PdfThumbnailsViewer } from '@/components/bm-pdf-view/blocks/pdf-thumbnails-viewer';

export function Report() {
  return <PdfThumbnailsViewer src="/report.pdf" className="h-screen" />;
}
```
