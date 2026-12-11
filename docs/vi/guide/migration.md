# Chuyển từ EmbedPDF

bm-pdf-view là bản fork của [EmbedPDF](https://github.com/embedpdf/embed-pdf-viewer) (Apache-2.0). Engine, kernel và plugin giữ thiết kế và phần lớn API của EmbedPDF; điều thay đổi là cách đóng gói và phạm vi.

## Tóm tắt

| | EmbedPDF | bm-pdf-view |
| :-- | :-- | :-- |
| npm | nhiều gói `@embedpdf/*` | **một** gói, `bm-pdf-view`, mỗi phần một subpath |
| Framework | React, Preact, Vue, Svelte, vanilla | **Chỉ React** (lõi không phụ thuộc framework vẫn dùng trực tiếp được) |
| Phân phối giao diện | gói npm | **registry của shadcn**: mã nguồn được chép vào ứng dụng |
| Định dạng module | ESM và CommonJS | **Chỉ ESM** |
| Engine | PDFium wasm (+ runtime khác) | PDFium WebAssembly trong Web Worker |
| Công cụ | — | TypeScript 7, tsdown, Rolldown, Vite 8 |

## 1. Import: một gói, nhiều subpath

Mỗi gói có scope trước đây là một subpath của `bm-pdf-view`:

| Trước | Sau |
| :-- | :-- |
| `@embedpdf/core` | `bm-pdf-view/core` |
| `@embedpdf/engines` / engine PDFium | `bm-pdf-view/engine` (`localEngine()`) |
| `@embedpdf/plugin-<tên>` | `bm-pdf-view/plugin-<tên>` |
| `@embedpdf/models` và các kiểu dùng chung | `bm-pdf-view/core`, `bm-pdf-view/engine-core`, `bm-pdf-view/core-<tên>` |

```sh
npm uninstall @embedpdf/core @embedpdf/engines @embedpdf/plugin-render # ...every @embedpdf package
npm install bm-pdf-view
```

Tìm và thay `@embedpdf/` bằng `bm-pdf-view/` xử lý được phần lớn import; xem [các entry point](/vi/reference/entry-points) để biết tên chính xác. API plugin theo EmbedPDF; ở chỗ bản fork tổ chức lại tính năng thì tên khác — ví dụ `stagePlugin()` bao gồm bố cục, cuộn, zoom, trang đôi và chuyển trang.

## 2. Component React: từ npm sang registry

Lớp React và giao diện trình xem không còn cài từ npm. Thêm chúng bằng CLI của shadcn, công cụ chép mã nguồn vào ứng dụng:

```sh
# the complete viewer (replaces the npm viewer package)
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer.json
# or the headless React layer, one item per feature
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-react.json
```

Rồi import từ alias của bạn:

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';
import { Stage, useStage } from '@/components/bm-pdf-view/react/stage';
```

Các item headless (`pdf-provider`, `pdf-stage`, `pdf-render`, `pdf-search`, ...) là lớp React cũ được tách theo tính năng; `pdf-react` thêm tất cả cùng lúc. Bạn cần đã cài shadcn (`components.json`) và Tailwind CSS v4 cho các item có style.

## 3. Framework khác

Bản fork không có adapter Vue, Svelte và Preact. Lõi không phụ thuộc framework (`bm-pdf-view/core` và các plugin) chạy ở mọi nơi; trình xem đầy đủ cũng có dạng custom element không phụ thuộc framework trong repo (`<embedpdf-viewer>`, được [playground](/vi/playground) dùng).

## 4. Chỉ ESM

Không có bản build CommonJS. Dùng `import`, bundler hiểu ESM, và `"type": "module"` (hoặc `.mjs`) cho script Node. Node 22+ là runtime được hỗ trợ cho công cụ.

## 5. Các tệp của engine

Tệp WebAssembly và worker được bundler xuất ra từ `new URL(…, import.meta.url)`, mặc định không dùng CDN. Nếu trước đây bạn dùng URL wasm trên CDN, có thể bỏ đi (mặc định giờ chạy offline) hoặc tự host — xem [Tự host](/vi/guide/self-hosting).
