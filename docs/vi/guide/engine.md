# Engine

Engine mở, vẽ, tìm kiếm, chỉnh sửa và lưu tệp PDF. Engine của bm-pdf-view là **PDFium biên dịch sang WebAssembly**, chạy trong **Web Worker** trên trình duyệt (và chạy cùng luồng trên Node). Mọi thứ phía trên — kernel, plugin, giao diện React — dùng chung một hợp đồng có kiểu (`bm-pdf-view/engine-core`), nên không phần nào cần biết PDFium chạy ở đâu.

## Tạo engine

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine();
```

`localEngine()` chạy đồng bộ và không cấp phát gì: không có worker, không có WebAssembly cho tới thao tác đầu tiên (hoặc `engine.warmup()`). Có thể tạo ở phạm vi module, kể cả trong code chạy trên máy chủ.

Các item React dùng chung một engine cho cả ứng dụng: `sharedEngine()` từ item `pdf-engine`, được `<PdfDocument>` dùng nếu bạn không truyền `engine`.

## Dùng trực tiếp

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine();
const bytes = new Uint8Array(await (await fetch('/report.pdf')).arrayBuffer());
const document = await engine.open({ kind: 'bytes', id: 'report', bytes });

const pages = await document.pages.list(); // kích thước và góc xoay của mọi trang
const metadata = await document.metadata.get(); // tiêu đề, tác giả, ...
```

Một document handle gom các dịch vụ của engine: `pages`, `render`, `search`, `metadata`, `annotations`, `forms`, `outline`, `attachments`, `signatures`, `redaction`, `security`, ... Các plugin của trình xem được xây trên chúng; trong một trình xem bạn hiếm khi gọi trực tiếp.

## Tuỳ chọn

`localEngine(options)` nhận dữ liệu thuần, nên việc tự host vẫn khai báo được:

| Tuỳ chọn | Tác dụng |
| :-- | :-- |
| `wasmUrl` / `assetsUrl` / `wasmBinary` | Lấy `embedpdf.wasm` từ đâu: URL chính xác, một thư mục, hoặc bytes đã có. Mặc định: tệp do bundler xuất ra. |
| `worker` | Worker của engine: URL cùng origin tới bản sao `embedpdf-worker.js`, hoặc `() => new Worker(...)`. |
| `encoderWorker` | Worker mã hoá ảnh (ảnh thu nhỏ, xuất ảnh): một URL, hoặc `false` để mã hoá trên luồng chính. |
| `fallbackFonts` | Font bù cho glyph còn thiếu (ví dụ font CJK). |
| `defaultFallbackFonts` | `true` tải font dự phòng tiếng Hebrew và Ả Rập đi kèm (186 KB brotli) khi khởi động. Mặc định `false`: bật nếu tài liệu có chữ Hebrew hoặc Ả Rập không nhúng font, hoặc người dùng gõ các chữ đó vào chú thích hay trường biểu mẫu. |
| `concurrency` | Số việc gửi trước cho worker (mặc định 2). |

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine({
  fallbackFonts: [{ key: 'droid-sans-fallback', familyName: 'Droid Sans Fallback', url: '/fonts/DroidSansFallbackFull.ttf' }],
});
```

Xem [Tự host wasm / CSP](/vi/guide/self-hosting) cho môi trường triển khai nghiêm ngặt.

## Vòng đời

Engine là của bạn: gọi `engine.destroy()` khi dùng xong. Engine ở phạm vi module phục vụ cả ứng dụng thường sống cùng trang. Khi bạn đưa cho `<Viewer>` (hoặc `<PdfDocument>`) một hàm tạo thay vì một instance — `engine={() => localEngine()}` — trình xem sẽ tạo nó khi mount và huỷ khi unmount.
