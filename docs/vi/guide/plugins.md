# Plugin

Kernel (`bm-pdf-view/core`) không biết gì về trang, zoom hay tìm kiếm. Mỗi tính năng là một **plugin**: nó giữ trạng thái, làm việc với engine và cung cấp một **capability** — một đối tượng chứa các phương thức của tính năng — dưới một **capability token**.

```ts
import { createKernel } from 'bm-pdf-view/core';
import { localEngine } from 'bm-pdf-view/engine';
import { StageToken, stagePlugin } from 'bm-pdf-view/plugin-stage';
import { renderPlugin } from 'bm-pdf-view/plugin-render';
import { SearchToken, searchPlugin } from 'bm-pdf-view/plugin-search';

const kernel = createKernel({
  engine: localEngine(),
  plugins: [stagePlugin(), renderPlugin(), searchPlugin()],
});
await kernel.start();

const { document } = await kernel.documents.open({ kind: 'url', url: '/report.pdf' });
const stage = kernel.capability(StageToken, document.id);
const search = kernel.capability(SearchToken, document.id);
await search.search({ text: 'invoice' });
stage.zoomIn();
```

Đó là việc lớp React làm giúp bạn: `<Viewer plugins>` tạo kernel, và các hook như `useStage()`, `useSearch()` trả về capability của tài liệu trong phạm vi.

## Các plugin

| Plugin | Entry point | Thêm |
| :-- | :-- | :-- |
| `stagePlugin()` | `bm-pdf-view/plugin-stage` | Bố cục, cuộn, zoom, kéo, trang đôi, xoay và chuyển trang — bắt buộc |
| `renderPlugin()` | `bm-pdf-view/plugin-render` | Ảnh trang ở mọi mức zoom, chia ô khi zoom sâu — bắt buộc |
| `interactionPlugin()` | `bm-pdf-view/plugin-interaction` | Công cụ đang dùng, con trỏ và cảm ứng |
| `selectionPlugin()` | `bm-pdf-view/plugin-selection` | Chọn và sao chép văn bản |
| `searchPlugin()` | `bm-pdf-view/plugin-search` | Tìm kiếm văn bản và đánh dấu kết quả |
| `annotationPlugin()` | `bm-pdf-view/plugin-annotation` | Chú thích, công cụ vẽ, bình luận |
| `formPlugin()` | `bm-pdf-view/plugin-form` | Điền và tạo AcroForm |
| `outlinePlugin()` | `bm-pdf-view/plugin-outline` | Bookmark |
| `linkPlugin()` | `bm-pdf-view/plugin-link` | Liên kết bấm được |
| `historyPlugin()` | `bm-pdf-view/plugin-history` | Hoàn tác và làm lại |
| `pageEditPlugin()` | `bm-pdf-view/plugin-page-edit` | Xoay, di chuyển, chèn và xoá trang |
| `signaturePlugin()`, `stampPlugin()` | `bm-pdf-view/plugin-signature`, `-stamp` | Chữ ký số, con dấu |
| `redactionPlugin()`, `measurementPlugin()` | `bm-pdf-view/plugin-redaction`, `-measurement` | Che thông tin, đo đạc |
| ... | | `attachment`, `metadata`, `fonts`, `i18n`, `commands`, `shell`, `view-manager`, `actions` |

Danh sách đầy đủ trong [tham khảo entry point](/vi/reference/entry-points).

## Thiết lập

Plugin nhận thiết lập khi tạo, và nhiều thiết lập có thể đổi sau qua capability:

```ts
import { stagePlugin } from 'bm-pdf-view/plugin-stage';

const stage = stagePlugin({ layout: 'horizontal', flow: 'paged', zoom: { mode: 'fit-page' } });
```

## Nhiều lăng kính (lens)

Stage là một lăng kính, không phải singleton: đăng ký thêm `stagePlugin({ id, token, ... })` để xem cùng một tài liệu hai lần với hai camera riêng. Thanh ảnh thu nhỏ chính là như vậy — xem [Ảnh thu nhỏ](/vi/guide/thumbnails).

::: tip Chỉ đọc một lần
Mảng `plugins` được đọc khi trình xem mount. Hãy tạo nó ở phạm vi module (hoặc trong `useState`), không tạo trực tiếp trong render.
:::
