# Đo hiệu năng

Đo ngày 12/12/2026 bằng bộ công cụ trong [`bench/`](https://github.com/hunghg255/bm-pdf-view/tree/main/bench), so sánh bm-pdf-view với EmbedPDF gốc (build từ điểm fork) trên cùng một máy. Kết quả đầy đủ, theo từng vòng và từng bước, nằm trong [`bench/RESULTS.md`](https://github.com/hunghg255/bm-pdf-view/blob/main/bench/RESULTS.md).

::: tip Đo trên máy của bạn
Các con số này lấy từ một máy ảo không có GPU. Trang [Đo trên máy của bạn](./device-benchmark) chạy cùng kịch bản với cùng cách đo trên bất kỳ máy tính nào, ngay trong trình duyệt, chỉ bằng một nút bấm, và trả về kết quả để bạn dán gửi chúng tôi.
:::

## Máy và phương pháp

- Máy ảo x86-64 4 nhân (Intel Xeon, 2,1 GHz), RAM 16 GB, Linux, có thể dùng chung với việc khác.
- Node 22; Chromium 153 headless (Playwright 1.63), không GPU, khung nhìn 1280 x 900, tỉ lệ điểm ảnh 1.
- Mỗi con số là trung vị của 3 lượt chạy. Các lượt của hai bản xen kẽ nhau (bản gốc, bm-pdf-view, bản gốc, ...) để tải trên máy ảnh hưởng đều cả hai. Mỗi lượt trên trình duyệt mở một trình duyệt mới.
- Số đo trên các máy khác nhau không so được với nhau: chỉ so các cột trong cùng một bảng.

## Trình xem (Chromium)

`pnpm bench:browser` tải trình xem thật và điều khiển bằng thao tác bánh xe thật. Mỗi lượt chờ trang 1, rồi:

1. cuộn 3.000 px/s trong 6 giây, chờ 1,5 giây;
2. cuộn 15.000 px/s trong 6 giây (**cuộn nhanh**);
3. phóng to 5 nấc Ctrl+bánh xe, cuộn các trang đã phóng to, thu nhỏ 5 nấc;
4. cuộn ngược lên đầu ở 15.000 px/s.

Bộ đo ghi thời gian khung hình (`requestAnimationFrame`), khung hình làm việc lâu nhất (`long-animation-frame`), trang đang thấy nào còn trống (lấy mẫu mỗi khung hình), thời gian từ lúc trang vào khung nhìn tới lúc hiện ảnh, và bộ nhớ (RSS của mọi tiến trình Chromium mỗi 500 ms, và JS heap của trang).

| Tài liệu | Chỉ số | bm-pdf-view | EmbedPDF |
| :-- | :-- | --: | --: |
| scans-1000.pdf | thời gian tới trang đầu (ms) | 1913 | 1634 |
| scans-1000.pdf | cuộn nhanh: trang đang thấy còn trống (%) | 0.0 | 73.3 |
| scans-1000.pdf | cuộn nhanh: khung hình > 16,7 ms (%) | 0.1 | 1.4 |
| scans-1000.pdf | cuộn nhanh: khung hình p99 (ms) | 16.8 | 33.3 |
| scans-1000.pdf | cuộn nhanh: khung hình làm việc lâu nhất (ms) | 0.0 | 72.3 |
| scans-1000.pdf | phóng to: khung hình > 16,7 ms (%) | 0.0 | 1.7 |
| scans-1000.pdf | phóng to: khung hình p99 (ms) | 16.8 | 33.3 |
| scans-1000.pdf | thu nhỏ: khung hình > 16,7 ms (%) | 0.0 | 2.7 |
| scans-1000.pdf | thu nhỏ: khung hình p99 (ms) | 16.8 | 33.4 |
| scans-1000.pdf | cuộn ngược: thời gian hiện ảnh trang p95 (ms) | 77.5 | 205.2 |
| scans-1000.pdf | RSS đỉnh (MB) | 2317 | 2047 |
| scans-1000.pdf | RSS sau GC (MB) | 1710 | 1839 |
| scans-1000.pdf | JS heap đỉnh (MB) | 285 | 315 |
| report-500.pdf | thời gian tới trang đầu (ms) | 691 | 746 |
| report-500.pdf | cuộn nhanh: trang đang thấy còn trống (%) | 0.0 | 56.1 |
| report-500.pdf | cuộn nhanh: khung hình > 16,7 ms (%) | 0.4 | 2.6 |
| report-500.pdf | cuộn nhanh: khung hình p99 (ms) | 16.8 | 33.4 |
| report-500.pdf | cuộn nhanh: khung hình làm việc lâu nhất (ms) | 0.0 | 64.1 |
| report-500.pdf | phóng to: khung hình > 16,7 ms (%) | 0.0 | 1.7 |
| report-500.pdf | phóng to: khung hình p99 (ms) | 16.8 | 33.3 |
| report-500.pdf | thu nhỏ: khung hình > 16,7 ms (%) | 1.9 | 2.7 |
| report-500.pdf | thu nhỏ: khung hình p99 (ms) | 33.4 | 33.4 |
| report-500.pdf | cuộn ngược: thời gian hiện ảnh trang p95 (ms) | 68.6 | 138.5 |
| report-500.pdf | RSS đỉnh (MB) | 1847 | 2139 |
| report-500.pdf | RSS sau GC (MB) | 1059 | 1931 |
| report-500.pdf | JS heap đỉnh (MB) | 201 | 702 |
| mixed.pdf | thời gian tới trang đầu (ms) | 726 | 709 |
| mixed.pdf | cuộn nhanh: trang đang thấy còn trống (%) | 1.3 | 34.0 |
| mixed.pdf | cuộn nhanh: khung hình > 16,7 ms (%) | 0.0 | 0.4 |
| mixed.pdf | cuộn nhanh: khung hình p99 (ms) | 16.8 | 16.8 |
| mixed.pdf | cuộn nhanh: khung hình làm việc lâu nhất (ms) | 0.0 | 55.5 |
| mixed.pdf | phóng to: khung hình > 16,7 ms (%) | 0.0 | 0.0 |
| mixed.pdf | phóng to: khung hình p99 (ms) | 16.8 | 16.8 |
| mixed.pdf | thu nhỏ: khung hình > 16,7 ms (%) | 0.0 | 0.5 |
| mixed.pdf | thu nhỏ: khung hình p99 (ms) | 16.8 | 16.8 |
| mixed.pdf | cuộn ngược: thời gian hiện ảnh trang p95 (ms) | 72.3 | 106.0 |
| mixed.pdf | RSS đỉnh (MB) | 1328 | 1719 |
| mixed.pdf | RSS sau GC (MB) | 1041 | 1590 |
| mixed.pdf | JS heap đỉnh (MB) | 95 | 284 |
| colour-scans-1000.pdf | thời gian tới trang đầu (ms) | 2437 | 2101 |
| colour-scans-1000.pdf | cuộn nhanh: trang đang thấy còn trống (%) | 0.3 | 89.2 |
| colour-scans-1000.pdf | cuộn nhanh: khung hình > 16,7 ms (%) | 0.0 | 1.3 |
| colour-scans-1000.pdf | cuộn nhanh: khung hình p99 (ms) | 16.8 | 33.3 |
| colour-scans-1000.pdf | cuộn nhanh: khung hình làm việc lâu nhất (ms) | 0.0 | 71.4 |
| colour-scans-1000.pdf | phóng to: khung hình > 16,7 ms (%) | 0.0 | 0.6 |
| colour-scans-1000.pdf | phóng to: khung hình p99 (ms) | 16.8 | 16.8 |
| colour-scans-1000.pdf | thu nhỏ: khung hình > 16,7 ms (%) | 0.0 | 3.3 |
| colour-scans-1000.pdf | thu nhỏ: khung hình p99 (ms) | 16.8 | 33.3 |
| colour-scans-1000.pdf | cuộn ngược: thời gian hiện ảnh trang p95 (ms) | 114.6 | 426.8 |
| colour-scans-1000.pdf | RSS đỉnh (MB) | 2886 | 2084 |
| colour-scans-1000.pdf | RSS sau GC (MB) | 1903 | 1963 |
| colour-scans-1000.pdf | JS heap đỉnh (MB) | 366 | 401 |

- **Cuộn:** không có trang trống và không có khung hình dài khi cuộn nhanh, trong khi bản gốc có trang trống ở 34-89% số mẫu.
- **Bộ nhớ:** RSS sau GC ít hơn 35-45% với tài liệu văn bản và tài liệu trộn. Với các tệp scan (274 MB và 361 MB), mức đỉnh cao hơn (thêm một worker PDFium và bản dùng chung của tệp); sau GC thì thấp hơn.
- **Zoom:** 0-2% khung hình khi zoom lâu hơn 16,7 ms, so với 1-3% ở bản gốc; p99 là 16,8 ms ở mọi chỗ trừ lúc thu nhỏ report-500. Trong lúc zoom, các lớp của trang giữ nguyên tỉ lệ và được kéo giãn, rồi vẽ lại một lần khi zoom dừng.
- **Scan màu:** mỗi trang scan màu tốn PDFium khoảng 1,6 lần một trang scan xám. Trên máy rảnh, cuộn nhanh còn 0,3% trang trống; khi máy đang bận việc khác, con số này tăng mạnh (3-70% trong các lượt đo lúc có một bản build PDFium chạy song song).

```sh
pnpm build
pnpm bench:fixtures
pnpm bench:browser -- --impl both --pdf scans-1000.pdf,report-500.pdf,mixed.pdf,colour-scans-1000.pdf --runs 3
```

## Engine (Node)

`pnpm bench` chạy các kịch bản engine qua API công khai trên Node. Mỗi engine chạy PDFium trong luồng gọi với gói runtime của riêng nó (bản gốc: WebAssembly 3.6.0 nguyên bản; bm-pdf-view: bản tối ưu build từ `native/pdfium`), nên phép đo gồm cả lớp engine lẫn WebAssembly. Trung vị (nhỏ nhất) của 3 lượt, hai bản chạy xen kẽ.

| Kịch bản | bm-pdf-view (ms) | EmbedPDF (ms) | Nhanh hơn |
| :-- | --: | --: | --: |
| Mở + liệt kê trang (report-500, 13 MB) \* | 101 (83) | 102 (86) | 1,01x |
| Mở + liệt kê trang (scans-1000, 274 MB) \* | 688 (649) | 667 (636) | 0,97x |
| Thời gian tới trang đầu (mở + trang 1 dạng PNG) \* | 149 (117) | 145 (126) | 0,97x |
| Vẽ 100 trang văn bản (thô, 640 px) | 956 (902) | 1281 (1130) | 1,34x |
| Vẽ 50 trang scan (thô, 640 px) | 1017 (962) | 1419 (1418) | 1,39x |
| Vẽ 50 trang văn bản dạng PNG (640 px) \* | 1733 (1599) | 1786 (1695) | 1,03x |
| Vẽ lại 20 trang sau khi zoom 640 lên 1280 | 371 (359) | 557 (525) | 1,50x |
| Xem lại 20 trang scan | 141 (138) | 285 (279) | 2,02x |
| 100 ảnh thu nhỏ (văn bản) | 1846 (1834) | 1856 (1808) | 1,01x |
| Tìm trong cả 500 trang | 5856 (5752) | 5720 (5584) | 0,98x |

\* Đo lại ở vòng 3 với 14 lượt mỗi bản (hai đợt 7 lượt xen kẽ). Vòng 2 báo các dòng này chậm hơn khoảng 10%, nhưng đó là nhiễu của trung vị 3 lượt trên máy dùng chung. Thời gian mở chủ yếu là khởi động runtime WebAssembly (khoảng 45 ms ở cả hai bản; tệp wasm của bm-pdf-view lớn hơn 6,5%) và chép dữ liệu tệp; PNG chủ yếu là bộ mã hoá PNG bằng JavaScript, giống hệt nhau ở hai bản. Chênh lệch còn lại (0-4% khi mở) nằm trong biên dao động.

```sh
pnpm build
pnpm bench:fixtures          # python3 bench/fixtures/gen.py (Pillow, numpy, reportlab)
UPSTREAM_ROOT=/path/to/embedpdf pnpm bench -- --runs 3
```

## Kích thước bundle

`node bench/size/size.mjs` build bốn ứng dụng bằng Vite 8 (production, cấu hình mặc định) với gói `bm-pdf-view`, rồi tải ứng dụng đầu tiên trong Chromium và ghi lại những gì nó tải về. Kích thước theo KB: gốc / gzip / brotli.

| Ứng dụng | Chunk đầu vào | Toàn bộ JavaScript xuất ra |
| :-- | :-- | :-- |
| Chỉ engine (`localEngine`) | 157 / 38 / 33 | 3625 / 1253 / 1086 |
| Trình xem tối thiểu (engine, core, render, stage) | 296 / 85 / 74 | 3755 / 1297 / 1124 |
| Trình xem có tìm kiếm, chọn chữ, chú thích và biểu mẫu | 761 / 236 / 197 | 4198 / 1442 / 1242 |
| Mọi điểm vào (`import *` tất cả) | 10042 / 4870 / 4190 | 20064 / 10415 / 9449 |

Gói hỗ trợ tree-shaking (`sideEffects: false`): ứng dụng chỉ trả cho những gì nó import. "Toàn bộ JavaScript xuất ra" gồm cả các chunk chỉ tải khi cần.

Những gì trình duyệt tải về để hiện trang 1 (ứng dụng chỉ engine, PDF 8 trang; trang 1 hiện sau 513 ms kể từ lúc điều hướng):

| Tệp tải về | Gốc / gzip / brotli (KB) |
| :-- | :-- |
| `embedpdf.wasm` | 8239 / 3349 / 2511 |
| `embedpdf-worker.js` | 869 / 238 / 195 |
| Phông dự phòng Ả Rập và Do Thái (4 tệp) | 415 / 210 / 186 |
| Chunk đầu vào của ứng dụng | 157 / 38 / 33 |
| Các chunk nhỏ | 12 / 5 / 4 |
| **Tổng** | **9691 / 3839 / 2930** |

Phông dự phòng được tải song song với WebAssembly; `localEngine({ defaultFallbackFonts: false })` bỏ chúng nếu tài liệu của bạn không bao giờ cần chữ Do Thái hay Ả Rập. Phục vụ `embedpdf.wasm` có nén (brotli: 2,5 MB) và header cache dài hạn.

```sh
pnpm build
node bench/size/size.mjs     # --pkg <dir> để đo một gói npm đã giải nén
```

## Tài liệu thử

`bench/fixtures/gen.py` sinh các tài liệu (vào `bench/out/fixtures`, đã bị git bỏ qua):

- `scans-<N>.pdf`: N trang ảnh JPEG kiểu scan, mỗi trang một ảnh riêng (`scans-1000.pdf`: 274 MB).
- `colour-scans-<N>.pdf`: N trang scan màu A4 ở 200 dpi, như máy scan văn phòng màu tạo ra; mỗi trang tốn PDFium khoảng 1,6 lần một trang scan xám (`colour-scans-1000.pdf`: 361 MB). `--only colour` chỉ sinh tệp này.
- `report-<N>.pdf`: N trang văn bản, bảng và biểu đồ (`report-500.pdf`: 13 MB).
- `mixed.pdf`: 120 trang trộn bản vẽ vector A0, ảnh scan màu A3 và trang văn bản Letter (9 MB).
