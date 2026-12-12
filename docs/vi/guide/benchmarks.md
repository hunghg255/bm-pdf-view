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
| scans-1000.pdf | thời gian tới trang đầu (ms) | 1695 | 1638 |
| scans-1000.pdf | cuộn nhanh: trang đang thấy còn trống (%) | 0.0 | 71.9 |
| scans-1000.pdf | cuộn nhanh: khung hình > 16,7 ms (%) | 0.0 | 1.8 |
| scans-1000.pdf | cuộn nhanh: khung hình p99 (ms) | 16.8 | 33.4 |
| scans-1000.pdf | cuộn nhanh: khung hình làm việc lâu nhất (ms) | 0.0 | 71.9 |
| scans-1000.pdf | phóng to: khung hình > 16,7 ms (%) | 3.4 | 1.7 |
| scans-1000.pdf | phóng to: khung hình p99 (ms) | 33.4 | 33.3 |
| scans-1000.pdf | thu nhỏ: khung hình > 16,7 ms (%) | 5.2 | 2.2 |
| scans-1000.pdf | thu nhỏ: khung hình p99 (ms) | 33.4 | 50.0 |
| scans-1000.pdf | cuộn ngược: thời gian hiện ảnh trang p95 (ms) | 88.7 | 197.3 |
| scans-1000.pdf | RSS đỉnh (MB) | 2354 | 2044 |
| scans-1000.pdf | RSS sau GC (MB) | 1712 | 1837 |
| scans-1000.pdf | JS heap đỉnh (MB) | 284 | 321 |
| report-500.pdf | thời gian tới trang đầu (ms) | 692 | 715 |
| report-500.pdf | cuộn nhanh: trang đang thấy còn trống (%) | 0.0 | 52.5 |
| report-500.pdf | cuộn nhanh: khung hình > 16,7 ms (%) | 0.1 | 1.8 |
| report-500.pdf | cuộn nhanh: khung hình p99 (ms) | 16.8 | 33.3 |
| report-500.pdf | cuộn nhanh: khung hình làm việc lâu nhất (ms) | 0.0 | 67.9 |
| report-500.pdf | phóng to: khung hình > 16,7 ms (%) | 6.0 | 1.1 |
| report-500.pdf | phóng to: khung hình p99 (ms) | 33.4 | 33.3 |
| report-500.pdf | thu nhỏ: khung hình > 16,7 ms (%) | 5.2 | 1.7 |
| report-500.pdf | thu nhỏ: khung hình p99 (ms) | 33.4 | 33.4 |
| report-500.pdf | cuộn ngược: thời gian hiện ảnh trang p95 (ms) | 70.3 | 146.3 |
| report-500.pdf | RSS đỉnh (MB) | 1702 | 2148 |
| report-500.pdf | RSS sau GC (MB) | 1063 | 1930 |
| report-500.pdf | JS heap đỉnh (MB) | 207 | 705 |
| mixed.pdf | thời gian tới trang đầu (ms) | 740 | 763 |
| mixed.pdf | cuộn nhanh: trang đang thấy còn trống (%) | 1.7 | 34.4 |
| mixed.pdf | cuộn nhanh: khung hình > 16,7 ms (%) | 0.0 | 0.4 |
| mixed.pdf | cuộn nhanh: khung hình p99 (ms) | 16.8 | 16.8 |
| mixed.pdf | cuộn nhanh: khung hình làm việc lâu nhất (ms) | 0.0 | 63.0 |
| mixed.pdf | phóng to: khung hình > 16,7 ms (%) | 0.0 | 0.6 |
| mixed.pdf | phóng to: khung hình p99 (ms) | 16.8 | 16.8 |
| mixed.pdf | thu nhỏ: khung hình > 16,7 ms (%) | 0.0 | 0.0 |
| mixed.pdf | thu nhỏ: khung hình p99 (ms) | 16.8 | 16.8 |
| mixed.pdf | cuộn ngược: thời gian hiện ảnh trang p95 (ms) | 82.8 | 152.1 |
| mixed.pdf | RSS đỉnh (MB) | 1285 | 1751 |
| mixed.pdf | RSS sau GC (MB) | 1061 | 1597 |
| mixed.pdf | JS heap đỉnh (MB) | 92 | 291 |

- **Cuộn:** không có trang trống và không có khung hình dài khi cuộn nhanh, trong khi bản gốc có trang trống ở 35-72% số mẫu.
- **Bộ nhớ:** RSS sau GC ít hơn 35-45% với tài liệu văn bản và tài liệu trộn. Với tệp scan 274 MB, mức đỉnh cao hơn (thêm một worker PDFium và bản dùng chung của tệp); sau GC thì thấp hơn.
- **Zoom:** p99 bằng hoặc tốt hơn, nhưng trên máy này 3-6% khung hình khi zoom lâu hơn 16,7 ms, so với 1-2% ở bản gốc.

```sh
pnpm build
pnpm bench:fixtures
pnpm bench:browser -- --impl both --pdf scans-1000.pdf,report-500.pdf,mixed.pdf --runs 3
```

## Engine (Node)

`pnpm bench` chạy các kịch bản engine qua API công khai trên Node. Mỗi engine chạy PDFium trong luồng gọi với gói runtime của riêng nó (bản gốc: WebAssembly 3.6.0 nguyên bản; bm-pdf-view: bản tối ưu build từ `native/pdfium`), nên phép đo gồm cả lớp engine lẫn WebAssembly. Trung vị (nhỏ nhất) của 3 lượt, hai bản chạy xen kẽ.

| Kịch bản | bm-pdf-view (ms) | EmbedPDF (ms) | Nhanh hơn |
| :-- | --: | --: | --: |
| Mở + liệt kê trang (report-500, 13 MB) | 124 (106) | 111 (94) | 0,89x |
| Mở + liệt kê trang (scans-1000, 274 MB) | 769 (715) | 691 (688) | 0,90x |
| Thời gian tới trang đầu (mở + trang 1 dạng PNG) | 185 (138) | 168 (163) | 0,91x |
| Vẽ 100 trang văn bản (thô, 640 px) | 956 (902) | 1281 (1130) | 1,34x |
| Vẽ 50 trang scan (thô, 640 px) | 1017 (962) | 1419 (1418) | 1,39x |
| Vẽ 50 trang văn bản dạng PNG (640 px) | 1887 (1757) | 1720 (1710) | 0,91x |
| Vẽ lại 20 trang sau khi zoom 640 lên 1280 | 371 (359) | 557 (525) | 1,50x |
| Xem lại 20 trang scan | 141 (138) | 285 (279) | 2,02x |
| 100 ảnh thu nhỏ (văn bản) | 1846 (1834) | 1856 (1808) | 1,01x |
| Tìm trong cả 500 trang | 5856 (5752) | 5720 (5584) | 0,98x |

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
- `report-<N>.pdf`: N trang văn bản, bảng và biểu đồ (`report-500.pdf`: 13 MB).
- `mixed.pdf`: 120 trang trộn bản vẽ vector A0, ảnh scan màu A3 và trang văn bản Letter (9 MB).
