# Tự host wasm / CSP

Ngoài JavaScript của bạn, engine có ba tệp:

| Tệp | Kích thước | Là gì |
| :-- | :-- | :-- |
| `embedpdf.wasm` | ~8,4 MB (3,4 MB gzip) | PDFium biên dịch sang WebAssembly |
| `embedpdf-worker.js` | nhỏ | Web Worker của engine |
| `encoder-worker.js` | nhỏ | Nhóm worker mã hoá ảnh (ảnh thu nhỏ, xuất ảnh) |

## Mặc định: bundler xuất các tệp

Engine tham chiếu tệp của nó bằng `new URL('…', import.meta.url)`. Vite, Next.js, webpack 5, Rspack, Parcel và Turbopack chép chúng vào thư mục build và viết lại URL, nên chúng được phục vụ **từ chính origin của bạn**, cùng phiên bản với ứng dụng. Không tải gì từ CDN, và `worker-src 'self'` bao được các worker. Đó là cách các item registry và [playground](/vi/playground) của trang tài liệu này hoạt động — kể cả dưới đường dẫn con như `/bm-pdf-view/`, vì URL tương đối với chunk được xuất ra.

## Tự phục vụ các tệp

Chép các tệp từ gói và trỏ engine tới chúng:

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine({
  wasmUrl: '/pdf/embedpdf.wasm', // or assetsUrl: '/pdf/' (embedpdf.wasm is appended)
  worker: '/pdf/embedpdf-worker.js',
  encoderWorker: '/pdf/encoder-worker.js', // or false: encode on the main thread
});
```

Với trình xem đầy đủ, truyền cùng các tuỳ chọn đó qua prop `engine`:

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

const engine = { assetsUrl: '/pdf/', worker: '/pdf/embedpdf-worker.js' };

export function App() {
  return <PDFViewer src="/report.pdf" engine={engine} style={{ height: '100vh' }} />;
}
```

Phục vụ `embedpdf.wasm` với `Content-Type: application/wasm` (cần cho biên dịch streaming) và header cache dài; nén gzip hoặc brotli giảm kích thước đáng kể.

## Content-Security-Policy

Một chính sách nghiêm ngặt chạy được với tệp tự host:

```http
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'wasm-unsafe-eval';
  worker-src 'self';
  connect-src 'self';
  img-src 'self' blob: data:;
  style-src 'self' 'unsafe-inline'
```

- `'wasm-unsafe-eval'` cho phép trang biên dịch WebAssembly (không cần `'unsafe-eval'`).
- `worker-src 'self'` cho phép worker khi chúng đến từ origin của bạn. Nếu script được phục vụ từ origin khác (CDN), engine khởi động worker từ URL `blob:`, khi đó cần `worker-src blob:`.
- `connect-src` cũng phải cho phép nơi chứa PDF của bạn.
- `img-src blob:` cho ảnh trang; `style-src 'unsafe-inline'` cho các lớp trang được định vị.
- Với `require-trusted-types-for 'script'`, engine tạo URL worker qua một chính sách Trusted Types.

## Font

PDF không nhúng font sẽ dùng 14 font chuẩn, và engine kèm font dự phòng tiếng Hebrew và Ả Rập (`defaultFallbackFonts`, chunk lười khoảng 320 KB). Với văn bản CJK không nhúng font, đăng ký một font dự phòng do bạn host:

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine({
  fallbackFonts: [{ key: 'noto-sans-cjk', familyName: 'Noto Sans CJK', url: '/fonts/NotoSansCJK-Regular.otf' }],
});
```
