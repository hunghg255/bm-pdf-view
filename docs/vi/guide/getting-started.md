# Bắt đầu

## Yêu cầu

- React 18 hoặc 19 với TypeScript, và một bundler hỗ trợ ESM, Web Worker và asset dạng `new URL(..., import.meta.url)`: Vite, Next.js, webpack 5, Rspack, ... Bundler của bạn sẽ xuất tệp WebAssembly của PDFium và worker của nó như các tệp trong bản build.
- Với giao diện React: ứng dụng đã cài shadcn (`npx shadcn@latest init`, có `components.json` với các alias `@/components`, `@/hooks`, `@/lib`) và Tailwind CSS v4.

## Cách 1: trình xem đầy đủ

Thêm khối `pdf-viewer`. CLI chép mã nguồn vào `components/bm-pdf-view/` (trong `src/` nếu ứng dụng có thư mục này) và cài `bm-pdf-view` từ npm:

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer.json
```

Trình xem đầy đủ vẽ thanh công cụ trong shadow root từ một stylesheet Tailwind do bản build của bạn biên dịch, nên hãy thêm plugin Tailwind vào bundler (ví dụ với Vite):

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({ plugins: [react(), tailwindcss()] });
```

Rồi hiển thị PDF. Trình xem lấp đầy khung bạn đưa, nên cần cho nó chiều cao:

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

export function App() {
  return <PDFViewer src="/report.pdf" style={{ height: '100vh' }} />;
}
```

Người dùng có thể cuộn, zoom, tìm kiếm, chọn văn bản, chú thích, điền biểu mẫu, ký và tải về. Xem [Khối trình xem đầy đủ](/vi/guide/full-viewer) để cấu hình.

## Cách 2: tự ghép

Bắt đầu từ khối tối giản (trang, zoom, chuyển trang) hoặc chỉ thêm các item bạn cần:

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer-minimal.json
# hoặc từng phần
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-document.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-pages.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-zoom-controls.json
```

Xem [Trình xem tối giản](/vi/guide/minimal-viewer) và [Ghép các item registry](/vi/guide/composing).

## Cách 3: lõi headless, không React

```sh
npm install bm-pdf-view
```

```ts
import { localEngine } from 'bm-pdf-view/engine';

// Tạo đồng bộ và không tốn gì cho tới lần dùng đầu: PDFium khởi động trong Web Worker.
const engine = localEngine();
const bytes = new Uint8Array(await (await fetch('/report.pdf')).arrayBuffer());
const document = await engine.open({ kind: 'bytes', id: 'report', bytes });
const metadata = await document.metadata.get();
console.log(metadata.title);
```

Mọi phần của lõi là subpath của một gói duy nhất: `bm-pdf-view/core` (kernel), `bm-pdf-view/engine`, `bm-pdf-view/plugin-<tên>`, `bm-pdf-view/web`. Xem [các entry point](/vi/reference/entry-points).
