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

## Cache và nén {#caching}

`embedpdf.wasm` chiếm phần lớn dung lượng tải ở lần truy cập đầu (8,4 MB thô, 3,4 MB gzip, 2,5 MB brotli), nên cách bạn phục vụ nó quyết định thời gian khởi động nguội nhiều hơn mọi thứ khác:

- **`Content-Type: application/wasm`.** Engine biên dịch wasm trong lúc tải (biên dịch streaming); với kiểu khác nó phải chờ tải xong cả tệp.
- **Nén.** Phục vụ dạng nén brotli (hoặc gzip); nén sẵn lúc build nếu máy chủ hỗ trợ.
- **Cache dài hạn trên URL có phiên bản.** Bundler đặt mã băm nội dung vào tên tệp, nên tệp không bao giờ đổi dưới URL của nó: `Cache-Control: public, max-age=31536000, immutable`. Nếu bạn tự chép tệp với tên cố định, hãy đưa phiên bản gói vào đường dẫn (`/pdf/0.3.0/embedpdf.wasm`) và cache như vậy.
- **Cùng origin, cùng URL mỗi lần.** Chromium giữ mã máy đã biên dịch của module wasm trong code cache, theo URL đã tải, sau khi module được dùng một lúc. Ở lần truy cập sau, engine bỏ qua cả việc tải (HTTP cache) lẫn phần lớn việc biên dịch (code cache). URL đổi theo mỗi lần truy cập (query string chống cache, URL `blob:` mới) hoặc phản hồi không cache được sẽ mất cả hai.

Trang tải và biên dịch wasm rồi chuyển module đã biên dịch cho worker của engine, nên việc tải bắt đầu cùng lúc với script worker thay vì sau nó. Khi trang không biên dịch được WebAssembly (CSP của trang thiếu `'wasm-unsafe-eval'`, hoặc wasm ở origin khác không có CORS), worker tự tải và biên dịch như trước.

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

- `'wasm-unsafe-eval'` cho phép trang biên dịch WebAssembly (không cần `'unsafe-eval'`). Thiếu nó, trang không biên dịch được wasm và để worker làm, khi đó chính sách của script worker cần có nó.
- `connect-src 'self'` bao gồm việc trang tải `embedpdf.wasm`; nếu wasm ở origin khác, hãy liệt kê origin đó (và phục vụ với CORS).
- `worker-src 'self'` cho phép worker khi chúng đến từ origin của bạn. Nếu script được phục vụ từ origin khác (CDN), engine khởi động worker từ URL `blob:`, khi đó cần `worker-src blob:`.
- `connect-src` cũng phải cho phép nơi chứa PDF của bạn.
- `img-src blob:` cho ảnh trang; `style-src 'unsafe-inline'` cho các lớp trang được định vị.
- Với `require-trusted-types-for 'script'`, engine tạo URL worker qua một chính sách Trusted Types.

## Font

PDF không nhúng font sẽ dùng 14 font chuẩn. Engine kèm font dự phòng tiếng Hebrew và Ả Rập, tắt theo mặc định: `localEngine({ defaultFallbackFonts: true })` tải chúng khi khởi động (chunk lười trong bản build của bạn, 415 KB thô, 186 KB brotli). Hãy bật nếu tài liệu có chữ Hebrew hoặc Ả Rập không nhúng font, hoặc người dùng gõ các chữ đó vào chú thích hay trường biểu mẫu mới; không có chúng, các glyph đó sẽ bị thiếu. Với văn bản CJK không nhúng font, đăng ký một font dự phòng do bạn host:

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine({
  fallbackFonts: [{ key: 'noto-sans-cjk', familyName: 'Noto Sans CJK', url: '/fonts/NotoSansCJK-Regular.otf' }],
});
```
