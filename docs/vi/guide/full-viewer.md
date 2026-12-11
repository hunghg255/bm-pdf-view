# Khối trình xem đầy đủ

`pdf-viewer` là trình xem hoàn chỉnh, dùng ngay: thanh công cụ, ảnh thu nhỏ, mục lục, tìm kiếm, chú thích, bình luận, con dấu, biểu mẫu, chữ ký, che thông tin, tab tài liệu, theme — trong một component.

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer.json
```

Nó vẽ giao diện trong shadow root từ một stylesheet Tailwind CSS v4 do bản build của bạn biên dịch: thêm `@tailwindcss/vite` (hoặc `@tailwindcss/postcss`) vào bundler. Xem [Bắt đầu](/vi/guide/getting-started).

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

export function App() {
  return <PDFViewer src="/report.pdf" style={{ height: '100vh' }} />;
}
```

Thử mọi tuỳ chọn bên dưới trong [playground](/vi/playground).

## Tuỳ chọn

| Prop | Tác dụng | Theo dõi thay đổi |
| :-- | :-- | :-- |
| `src` | Một tài liệu: URL, `File`/`Blob` hoặc bytes. `null` để đóng. | có |
| `documents` | Nhiều tài liệu, mỗi cái một tab: `{ src, name?, password?, active? }[]` | đọc một lần |
| `theme` | `'light'`, `'dark'`, `'system'`, hoặc `{ preference, accent, tokens, light, dark }` | có |
| `features` | Bật/tắt tính năng: <code v-pre>{ annotations: false, redaction: true }</code> | có |
| `readOnly` | Tắt mọi tính năng làm thay đổi tài liệu | có |
| `locale`, `strings` | `'auto'` hoặc mã ngôn ngữ; từ ngữ riêng theo ngôn ngữ | `locale` có |
| `plugins` | Thiết lập của từng plugin theo tên: `{ stage: { layout: 'horizontal' }, search: {...} }` | đọc một lần |
| `layout` | Vị trí thanh công cụ, nút và panel: một layout, hoặc hàm nhận layout mặc định | đọc một lần |
| `engine` | Engine: bỏ trống để dùng engine cục bộ có sẵn, hoặc truyền tuỳ chọn của `localEngine()` (tự host wasm, CSP), một engine hay hàm tạo | đọc một lần |
| `fetch` | `fetch` riêng cho tài liệu ở URL (header, cookie) | có |
| `onReady`, `onDocumentChange` | Gọi với handle của trình xem khi nó sẵn sàng / khi tài liệu đang hoạt động thay đổi | đọc một lần |

Prop đọc một lần nếu thay đổi sẽ bị bỏ qua (môi trường dev có cảnh báo): đổi `key` của component để tạo trình xem mới với giá trị đó.

## Tính năng

Hầu hết tính năng bật sẵn; `measurement`, `redaction`, `snapshots` và tạo biểu mẫu chờ bạn bật.

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

const features = { annotations: true, redaction: true, measurement: true, comments: false };

export function Review() {
  return <PDFViewer src="/contract.pdf" features={features} theme="dark" style={{ height: '100vh' }} />;
}
```

| Tính năng | Người dùng có thể |
| :-- | :-- |
| `annotations` | Tô sáng, gạch chân, gạch ngang, vẽ, ghi chú, hộp văn bản, callout |
| `shapes` | Hình chữ nhật, tròn, đường, mũi tên, đa giác |
| `comments` | Luồng bình luận trên chú thích |
| `stamps` | Con dấu chuẩn, của riêng bạn, hoặc ảnh |
| `signatures` | Vẽ, gõ hoặc tải chữ ký lên; ký vào trường; kiểm tra chữ ký |
| `forms` | Điền biểu mẫu (bật); tạo biểu mẫu (`'forms.building'`, tắt) |
| `redaction` | Đánh dấu văn bản và vùng rồi xoá vĩnh viễn (tắt) |
| `measurement` | Đo khoảng cách, chu vi và diện tích theo tỉ lệ (tắt) |
| `pages` | Xoay, di chuyển, chèn, nhân bản và xoá trang |
| `attachments` | Tệp đính kèm trong PDF |
| `search`, `text` | Tìm văn bản; chọn và sao chép văn bản |
| `snapshots` | Chép hoặc lưu một phần trang thành ảnh (tắt) |
| `thumbnails`, `outline` | Panel ảnh trang và bookmark |
| `documents` | Mở tệp khác, tải về, in, nhiều tab |

## Đặt component của bạn vào trong

Con được đặt theo slot: `<ToolbarItem id>` (vị trí do layout quyết định), `<Region name="header" | "footer" | "tabs" | "empty">` và `<Panel id>`. Bên trong trình xem, `usePDFViewer()` trả về handle của nó và mọi hook headless đều dùng được.

```tsx
import { useEffect, useState } from 'react';
import { PDFViewer, Region, ToolbarItem, usePDFViewer } from '@/components/bm-pdf-view/pdf-viewer';
import type { LayoutFunction } from '@/components/bm-pdf-view/pdf-viewer';

function PageCount() {
  const viewer = usePDFViewer();
  const [count, setCount] = useState(0);
  useEffect(() => viewer.watch(() => viewer.documents.getActive()?.pageCount ?? 0, setCount, { immediate: true }), [viewer]);
  return <span>{count} pages</span>;
}

// Put the item called "pages" at the end of the main toolbar.
const layout: LayoutFunction = (base) => base.add({ custom: 'pages' }, { to: 'main', section: 'end' });

export function App() {
  return (
    <PDFViewer src="/report.pdf" layout={layout} style={{ height: '100vh', display: 'block' }}>
      <ToolbarItem id="pages">
        <PageCount />
      </ToolbarItem>
      <Region name="footer">
        <p>Confidential</p>
      </Region>
    </PDFViewer>
  );
}
```

## Bằng code

`onReady(viewer)` (hoặc `usePDFViewer()` bên trong) cho bạn handle của trình xem: `viewer.documents` (mở, đóng, chuyển, tải về), `viewer.commands` (chạy lệnh, bật tắt tính năng), `viewer.get(name)` để lấy capability của một plugin, và `viewer.watch(read, onChange)`.

## Theme

Giao diện của trình xem là các biến `--epdf-*` (màu nhấn, bề mặt, chữ, bo góc, font), đặt bằng token của `theme` hoặc trong CSS của bạn trên trình xem hay phần tử bao quanh:

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

const theme = { preference: 'system' as const, accent: '#7c3aed' };

export function Branded() {
  return <PDFViewer src="/report.pdf" theme={theme} style={{ height: '100vh' }} />;
}
```

## Không dùng React

Cùng trình xem đó còn có dạng custom element không phụ thuộc framework, `<embedpdf-viewer>` (`EmbedPDF.init({ target, ...options })`), chính là thứ [playground](/vi/playground) đang chạy. Trong repo này nó là gói workspace riêng tư `packages/viewer/main`; khối registry là lớp bọc React của nó.
