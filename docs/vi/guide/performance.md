# Tài liệu lớn & hiệu năng

bm-pdf-view được xây để mượt với tài liệu hàng nghìn trang — hồ sơ scan, báo cáo dài, bản vẽ lớn. Phần lớn là tự động; trang này giải thích điều gì xảy ra và có những tuỳ chỉnh nào.

## Khởi động engine sớm {#start-early}

Tài liệu đầu tiên của một lần tải trang phải chờ engine khởi động: tải script worker và `embedpdf.wasm` (2,5 MB brotli), biên dịch và khởi chạy PDFium. Với bộ nhớ đệm trống, việc này mất 150-350 ms trên mạng nhanh và hơn một giây qua đường 20 Mbit/s, chủ yếu là thời gian tải. Tài liệu mở trên engine đã chạy sẵn chỉ tốn thời gian mở và vẽ (khoảng 50 ms tới trang 1 với tài liệu nhỏ, đo với engine đứng riêng). Vì vậy hãy khởi động engine **một lần mỗi phiên, khi ứng dụng khởi động**, chứ không phải khi người dùng mở PDF đầu tiên, và dùng chung engine đó cho mọi tài liệu.

Với các item React, gọi `preloadEngine()` của item `pdf-engine` cạnh `createRoot` (hoặc khi người dùng vừa đăng nhập). `<PdfDocument>` mặc định dùng engine chung đó:

```ts
import { preloadEngine } from '@/lib/bm-pdf-view/engine';

void preloadEngine(); // boots the shared engine; resolves when it is up, never rejects
```

Với trình xem đầy đủ hoặc chỉ dùng engine, tạo engine ở phạm vi module, gọi `warmup()` và truyền **instance** (khi đó trình xem dùng nó thay vì tự tạo engine mới mỗi lần mount):

```tsx
import { localEngine } from 'bm-pdf-view/engine';
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

export const engine = localEngine();
void engine.warmup(); // at app start

export function Record({ url }: { url: string }) {
  return <PDFViewer src={url} engine={engine} style={{ height: '100%' }} />;
}
```

Mở trình xem về sau trong phiên sẽ không tốn thời gian khởi động, và đóng rồi mở tài liệu dùng lại cùng worker và heap PDFium. Nếu bạn tự tải PDF, hãy bắt đầu khởi động trước khi tải, không phải sau: gọi `warmup()` trước, rồi `fetch`, để hai việc chạy song song.

Ở lần truy cập thứ hai, trình duyệt lấy `embedpdf.wasm` từ HTTP cache và V8 dùng lại mã máy đã biên dịch trong code cache của nó, nên việc khởi động chủ yếu chỉ còn chạy script. Điều này cần wasm được phục vụ từ một URL cố định với header cache dài hạn và `Content-Type: application/wasm`; xem [Tự host](/vi/guide/self-hosting#caching).

Các bước khởi động hiện trong bảng Performance của DevTools (dải Timings) và trong `performance.getEntriesByType('measure')` với tên `bm-pdf-view:boot`, `bm-pdf-view:worker-script`, `bm-pdf-view:wasm-download` (`detail.cached` cho biết HTTP cache có phục vụ hay không), `bm-pdf-view:wasm-compile`, `bm-pdf-view:wasm-instantiate` và `bm-pdf-view:runtime-init`; `detail.worker` là `primary` với worker chính của engine và `reader` với các worker vẽ phụ.

## Trình xem tự làm gì

- **Trang ảo hoá.** Stage bố trí mọi trang chỉ từ kích thước và chỉ mount các trang trong (và quanh) khung nhìn. Tài liệu 5.000 trang tốn DOM như tài liệu 5 trang.
- **Hai lớp ảnh.** Mỗi trang có trước một ảnh toàn trang nhỏ (nền hiện ngay, mặc định rộng tối đa 640 px thiết bị), rồi các **ô (tile)** sắc nét (512 px) cho phần đang thấy khi bạn zoom. Chi phí ô trên mỗi màn hình không đổi ở mọi mức zoom.
- **Vẽ trước.** Ảnh của các trang ngay sau mép khung nhìn, theo hướng cuộn, được yêu cầu trước và huỷ khi ra khỏi cửa sổ — nên cuộn nhanh không xếp hàng việc cho những trang bạn đã bỏ qua.
- **Ngoài luồng chính.** PDFium vẽ trong worker; số việc đang chạy có giới hạn, nên tài liệu dài không làm ngập worker. Ảnh trang đến dưới dạng `ImageBitmap` tạo trong worker và được vẽ lên `<canvas>`: luồng chính không phải giải mã gì.
- **Nhiều worker vẽ.** Khi còn lõi CPU rảnh, các worker PDFium phụ vẽ trang của tài liệu chưa bị sửa, dùng chung dữ liệu tệp. Lần sửa đầu tiên đưa mọi việc về worker chính. Worker rảnh 15 giây sẽ dừng để trả lại bộ nhớ.
- **Zoom nhẹ.** Trong lúc zoom, các lớp của mỗi trang (ảnh, ô, liên kết, chú thích, trường biểu mẫu) giữ nguyên tỉ lệ đã vẽ lần cuối và khung trang kéo giãn chúng; chúng chỉ vẽ lại một lần khi mức zoom đứng yên 150 ms, và ảnh sắc nét được xin ngay lúc đó. Ảnh trang là canvas mờ đục (opaque), nên trình tổng hợp hình (compositor) không phải trộn màu và không vẽ phần bị chúng che, điều này quan trọng nhất trên máy không có GPU. Trang mới hiện ra mà chưa có ảnh sẽ tạm hiện một ảnh đã giữ ở kích thước khác trong lúc chờ ảnh của nó.
- **Ảnh chú thích có giới hạn.** Hình hiển thị của chú thích và trường biểu mẫu là ảnh nguyên khối, không chia ô, nên quá 8 điểm ảnh thiết bị mỗi point (600% ở tỉ lệ một điểm ảnh thiết bị trên một điểm ảnh CSS) chúng được kéo giãn thay vì vẽ lớn hơn: zoom sâu vào một trang nhiều chú thích không còn giữ hàng GB ảnh. Trang bên dưới vẫn sắc nét nhờ các ô.
- **Danh sách dài vẫn nhẹ.** Panel bình luận và panel tìm kiếm chỉ vẽ các dòng đang hiện (cây Fenwick giữ chiều cao từng dòng, nên nhảy tới một thẻ hay kết quả ở xa chỉ tốn O(log n)); danh sách thumbnail và mục lục cũng ảo hoá. 20.000 bình luận mở trong khoảng 0,2 giây, và tìm kiếm ra hàng chục nghìn kết quả không còn làm đơ trang.
- **Tra cứu không quét.** Tra trang, chú thích, trường biểu mẫu và widget đi qua chỉ mục dựng một lần mỗi khi có thay đổi (trang theo tham chiếu, chú thích và widget theo trang), nên rê chuột, kéo, chọn và cuộn tốn như nhau dù có 20.000 chú thích hay 40.000 trường. Hàng đợi việc của engine là heap, trang nạp trong bộ nhớ quản lý theo LRU, và tìm kiếm giữ lại văn bản trang giữa các lần tìm (tìm lần hai trên 2.500 trang: 4 giây → 0,02 giây).
- **Bộ nhớ có giới hạn.** Bộ nhớ đệm ảnh và bố cục văn bản theo LRU, và lượt vẽ bị huỷ sẽ giải phóng điểm ảnh. Tệp từ 4 MB trở lên chỉ được giữ một bản, dù có bao nhiêu worker: mọi worker đọc tệp tại chỗ, không worker nào chép tệp vào heap PDFium của mình (trừ khi trình duyệt không còn chỗ để giữ tệp, lúc đó worker chính giữ bản riêng). Xem [Bộ nhớ](/vi/guide/benchmarks#bo-nho).

## Mẹo

**Tạo plugin và engine một lần.** `plugins` và `engine` chỉ được đọc một lần; đặt chúng ở phạm vi module (hoặc `useState`). Tạo lại sẽ mount lại trình xem từ đầu.

**Dùng chung một engine.** Nhiều trình xem trên một trang nên dùng chung engine (`sharedEngine()` của registry làm điều này). Mỗi engine là một worker với heap PDFium riêng.

**Cho trình xem chiều cao ổn định.** Stage đo khung của nó; khung liên tục đổi kích thước sẽ khiến nó canh lại và vẽ lại.

**Chọn mức zoom hợp nội dung.** `zoom: { mode: 'fit-width' }` lý tưởng để đọc văn bản; với bản vẽ lớn, `fit-page` giữ các ảnh đầu tiên nhỏ.

```ts
import { stagePlugin } from 'bm-pdf-view/plugin-stage';
import { renderPlugin } from 'bm-pdf-view/plugin-render';

export const plugins = [
  stagePlugin({ zoom: { mode: 'fit-width' } }),
  renderPlugin({
    fullPage: { maxWidth: 640 }, // the backdrop picture's pixel budget
    tiles: { size: 512 }, // tile edge in device px; `tiles: false` turns tiles off
    format: 'bitmap', // the default in the full viewer: decoded in the worker, nothing to decode on the page
  }),
];
```

**Chọn số worker vẽ.** `localEngine({ renderWorkers })` đặt số worker PDFium (tính cả worker chính). Mặc định là `hardwareConcurrency - 2`, từ 1 đến 3, và thấp hơn khi `navigator.deviceMemory` báo 4 GB trở xuống. Mỗi worker có heap WebAssembly riêng, có thể lên vài trăm MB với tệp scan lớn. Truyền `1` cho thiết bị ít bộ nhớ.

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine({ renderWorkers: 1 }); // one worker: least memory
```

**Chỉ thêm plugin bạn dùng.** Mỗi plugin giữ trạng thái theo tài liệu và một số đọc toàn bộ tài liệu khi mở (biểu mẫu, chú thích, mục lục). Trình xem chỉ đọc cho tệp scan chỉ cần `stagePlugin()` và `renderPlugin()`.

**Tìm kiếm khi cần.** Tìm kiếm đọc văn bản mọi trang; nó chỉ chạy khi có người tìm, và truy vấn mới huỷ truy vấn cũ.

**Tự host và cache wasm.** `embedpdf.wasm` khoảng 7,9 MB (3,2 MB khi nén gzip); phục vụ nó với header cache dài hạn và nén (nén rất tốt). Xem [Tự host](/vi/guide/self-hosting#caching).

## Đo đạc

Thư mục `bench/` của repo có benchmark engine trên Node và bài stress test trên Chromium cuộn các tài liệu lớn được sinh ra bằng thao tác bánh xe thật, ghi lại thời gian khung hình, tác vụ dài, trang trống và bộ nhớ. Xem [Đo hiệu năng](/vi/guide/benchmarks).
