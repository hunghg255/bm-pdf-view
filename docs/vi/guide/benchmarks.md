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

### Bộ nhớ {#bo-nho}

Đo ngày 2026-12-22 so với 0.5.0, trung vị của 3 lượt xen kẽ, tính bằng MB trên mọi tiến trình Chromium (trang trống là 385 RSS, 166 PSS). RSS lấy từ kịch bản ở trên; PSS (trang nhớ dùng chung chỉ tính một lần) lấy từ `bench/browser/memory.mjs` sau 20 giây không thao tác. Bảng phía trên là của vòng đo cũ và không được đo lại.

| Tài liệu | 0.5.0: RSS đỉnh / sau GC | nay: RSS đỉnh / sau GC | 0.5.0: PSS khi rảnh | nay: PSS khi rảnh |
|---|--:|--:|--:|--:|
| scans-1000.pdf | 1997 / 1686 | 1563 / 1367 | 1093 | 814 |
| report-500.pdf | 1618 / 1001 | 1273 / 947 | 562 | 508 |
| mixed.pdf | 1380 / 1038 | 1221 / 1010 | 565 | 535 |
| colour-scans-1000.pdf | 2318 / 1885 | 1717 / 1432 | 1290 | 930 |

Trang vẽ ra, văn bản, kết quả tìm kiếm và tệp lưu giống nhau từng byte. Lợi nhiều nhất ở tệp scan, nơi chính tệp đó từng nằm trong bộ nhớ nhiều lần; với `mixed.pdf` thì ít.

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
| Chỉ engine (`localEngine`) | 159 / 38 / 34 | 3629 / 1255 / 1088 |
| Trình xem tối thiểu (engine, core, render, stage) | 298 / 85 / 75 | 3759 / 1298 / 1125 |
| Trình xem có tìm kiếm, chọn chữ, chú thích và biểu mẫu | 763 / 237 / 198 | 4202 / 1443 / 1243 |
| Mọi điểm vào (`import *` tất cả) | 10050 / 4875 / 4195 | 20078 / 10423 / 9457 |

Gói hỗ trợ tree-shaking (`sideEffects: false`): ứng dụng chỉ trả cho những gì nó import. "Toàn bộ JavaScript xuất ra" gồm cả các chunk chỉ tải khi cần.

Những gì trình duyệt tải về để hiện trang 1 (ứng dụng chỉ engine, PDF 8 trang):

| Tệp tải về | Gốc / gzip / brotli (KB) |
| :-- | :-- |
| `embedpdf.wasm` | 8244 / 3352 / 2513 |
| `embedpdf-worker.js` | 870 / 238 / 195 |
| Chunk đầu vào của ứng dụng | 159 / 38 / 34 |
| Các chunk nhỏ | 11 / 4 / 4 |
| **Tổng** | **9283 / 3633 / 2745** |

Phông dự phòng Do Thái và Ả Rập (415 / 210 / 186 KB) không còn được tải trừ khi bạn bật bằng `localEngine({ defaultFallbackFonts: true })`; bản 0.3.0 trở về trước tải chúng mỗi lần khởi động. Thư mục build còn chứa thêm hai bản mã worker (`embedpdf-worker.source`, `inline-transport`), là đường dự phòng cho worker ở origin khác và cho môi trường không có `Worker`; ngoài các trường hợp đó chúng không bao giờ được tải. Phục vụ `embedpdf.wasm` có nén (brotli: 2,5 MB) và header cache dài hạn.

```sh
pnpm build
node bench/size/size.mjs     # --pkg <dir> để đo một gói npm đã giải nén
```

## So sánh với pdf.js

`bench/coldstart/coldstart.mjs` đo thời gian từ lúc điều hướng tới khi điểm ảnh của trang 1 hiện trên màn hình với bốn ứng dụng build bằng Vite (production) và phục vụ qua HTTP có nén brotli: **pdf.js** (`pdfjs-dist` 6.5, `getDocument` + một canvas, worker chuẩn của nó), **trình xem pdf.js** (component `PDFViewer`), **engine** của bm-pdf-view đứng riêng (`localEngine()`, trang 1 dạng bitmap trên canvas) và **trình xem đầy đủ** của bm-pdf-view (item `pdf-viewer` của registry). Mỗi lượt dùng một profile trình duyệt mới: **lần truy cập đầu** không có gì trong cache, rồi **lần truy cập lại** trong tab mới (HTTP cache và code cache của V8 đã có; bản thân PDF không bao giờ được cache). Các đường mạng giới hạn băng thông chia băng thông cho mọi request và thêm 2 ms thời gian khứ hồi. Trung vị của 3 lượt, các ứng dụng chạy xen kẽ. `sample.pdf` là tài liệu 8 trang, 862 KB, có biểu mẫu; `report-500.pdf` có 500 trang, 13 MB.

Số mili giây tới trang 1, lần đầu / lần truy cập lại:

| Mạng | Tài liệu | pdf.js | Trình xem pdf.js | Engine bm-pdf-view | Trình xem bm-pdf-view |
| :-- | :-- | --: | --: | --: | --: |
| localhost | sample.pdf | 223 / 168 | 259 / 227 | 319 / 233 | 565 / 477 |
| localhost | report-500.pdf | 175 / 177 | 259 / 250 | 342 / 292 | 541 / 463 |
| 100 Mbit/s | sample.pdf | 315 / 243 | 292 / 295 | 597 / 329 | 880 / 568 |
| 100 Mbit/s | report-500.pdf | 207 / 157 | 316 / 266 | 1704 / 1467 | 1866 / 1535 |
| 20 Mbit/s | sample.pdf | 711 / 529 | 777 / 562 | 1715 / 579 | 2113 / 713 |
| 20 Mbit/s | report-500.pdf | 416 / 254 | 492 / 318 | 6749 / 5633 | 7007 / 5747 |

Dung lượng lần truy cập đầu tải về ngoài PDF (brotli): pdf.js khoảng 410 KB, engine bm-pdf-view khoảng 2.740 KB, trong đó `embedpdf.wasm` là 2.513 KB.

**pdf.js khởi động nhanh hơn, và nhanh hơn nhiều với tài liệu lớn qua mạng.** Nó tải ít hơn, và tải PDF bằng HTTP range request: với `report-500.pdf` nó chỉ tải khoảng 4,6 MB trong 13 MB trước khi hiện trang 1. bm-pdf-view tải cả tệp rồi mới mở, nên tài liệu lớn qua đường chậm bị giới hạn bởi thời gian tải (13 MB ở 20 Mbit/s là hơn 5 giây). Ở lần truy cập lại, việc khởi động của bm-pdf-view chỉ còn 115-155 ms (wasm lấy từ HTTP cache và mã máy lấy từ code cache của V8); với tài liệu nhỏ, engine khi đó chậm hơn pdf.js 50-90 ms.

**Khởi động engine một lần mỗi phiên.** Tài liệu mở trên engine đã chạy sẵn không phải chờ khởi động. Tài liệu thứ hai mở trong cùng trang (ms từ lúc mở tới trang 1, localhost):

| Tài liệu | pdf.js | Trình xem pdf.js | Engine bm-pdf-view | Trình xem bm-pdf-view |
| :-- | --: | --: | --: | --: |
| sample.pdf | 141 | 155 | 54 | 178 |
| report-500.pdf | 125 | 146 | 105 | 161 |

Trình xem ở đây mount lại trên engine dùng chung của ứng dụng; xem [Khởi động engine sớm](./performance#start-early).

Lần truy cập đầu của engine tốn thời gian ở đâu (localhost, `sample.pdf`, ms sau khi điều hướng): khởi động bắt đầu ở 36, script worker và wasm tải song song (tới khoảng 145), biên dịch xong 22 ms sau khi tải, khởi tạo mất 13 ms và PDFium khởi chạy 22 ms; engine sẵn sàng ở 197, tài liệu mở xong ở 238 và trang 1 hiện ở 315. Ở 20 Mbit/s riêng việc tải wasm đã mất 1,1 giây. Trình xem đầy đủ bắt đầu khởi động muộn hơn khoảng 55 ms (script lớn hơn của nó chạy trước), và cần khoảng 250 ms từ lúc engine sẵn sàng tới trang 1, so với 120 ms của ứng dụng chỉ engine: mount trình xem và các lượt đọc theo tài liệu (biểu mẫu, font) nó làm trước ảnh trang đầu tiên.

**Nơi bm-pdf-view thắng: cuộn tài liệu lớn.** Hai pha cuộn của bài thử trình xem ở trên (`--quick`), trình xem pdf.js so với trình xem bm-pdf-view, tài liệu phục vụ từ localhost:

| Tài liệu | Trình xem | Tới trang 1 | Cuộn nhanh fps | Khung p95 | Khung trên 16,7 ms | RSS đỉnh |
| :-- | :-- | --: | --: | --: | --: | --: |
| report-500.pdf | trình xem pdf.js | 265 ms | 48,4 | 33,4 ms | 21,2% | 1436 MB |
| report-500.pdf | bm-pdf-view | 525 ms | 60,0 | 16,7 ms | 0,0% | 1520 MB |
| scans-1000.pdf | trình xem pdf.js | 1295 ms | 51,6 | 33,4 ms | 16,3% | 2127 MB |
| scans-1000.pdf | bm-pdf-view | 1621 ms | 60,0 | 16,7 ms | 0,0% | 2011 MB |

Khi cuộn nhanh, pdf.js rớt khoảng một khung trong năm; bm-pdf-view, vẽ trong worker và đưa bitmap đã xong cho trang, giữ được tốc độ màn hình. Không bên nào để trang trống trong khung nhìn ở các tốc độ này (lấy mẫu mỗi khung hình; pdf.js được tính là đã vẽ khi canvas của nó hiện, có thể là một lượt vẽ dở). Trình xem pdf.js ở đây dùng cấu hình mặc định và không có thao tác zoom riêng, nên các pha zoom không được so sánh.

```sh
pnpm build
node bench/coldstart/coldstart.mjs --runs 3 --rtt 2,2     # sample.pdf và report-500.pdf; localhost, 100 và 20 Mbit/s
node bench/coldstart/coldstart.mjs --runs 3 --query 'warmup&shared&again'   # khởi động khi ứng dụng bắt đầu; lần mở thứ hai
node bench/browser/stress.mjs --impl pdfjs,ours --pdf report-500.pdf --quick
```

## Mở rộng theo kích thước tài liệu

Một lượt rà soát mọi tầng đã tìm các việc tăng nhanh hơn kích thước tài liệu: quét toàn bộ trang, chú thích hay trường biểu mẫu ở mỗi khung hình hoặc mỗi sự kiện, vòng lặp O(n²), và các bản sao không giới hạn. Mỗi bản sửa được đo trước và sau ở quy mô lớn và chỉ được giữ khi kết quả giống hệt. Một số kết quả (bảng đầy đủ và các micro-benchmark `BIGO=1`: `bench/RESULTS.md`, mục "Algorithmic audit"):

| Trường hợp | Trước | Sau |
|---|--:|--:|
| Engine: 8.000 lệnh đọc trong hàng đợi (xếp + chạy hết) | 24 giây | 0,09 giây |
| Engine: lấy văn bản 10.000 trang cùng lúc | 44,6 giây | 15,1 giây |
| Engine: tìm lần hai trên 2.500 trang | 4,1 giây | 0,02 giây |
| Engine: danh sách trang của tài liệu 10.000 trang | 804 ms | 175 ms |
| Engine: phân tích chữ ký, 8.000 trường biểu mẫu | 7,9 giây | 0,15 giây |
| Xoá 1.000 trong 20.000 chú thích | 12,5 giây | 23 ms |
| Danh sách chú thích của mọi trang sau khi rê chuột (20.000 chú thích, 10.000 trang) | 21 giây | 2,5 ms |
| Hiện 10.000 trang có 40.000 widget biểu mẫu | 5,6 giây | 24 ms |
| Bôi chọn văn bản qua 30 trang dài, mỗi lần di chuột | 27,7 ms | 0,86 ms |
| Mở panel bình luận, 20.000 bình luận | 69 giây | 0,2 giây |
| Tìm trên 10.000 trang: thời gian luồng chính bị chặn | 22,6 giây | 0 |
| Vị trí đang đọc trong mục lục, 10.000 mục | 1,65 giây | 3 ms |

Vốn đã tuyến tính hoặc tốt hơn và không đổi: tìm trang đang hiện (tìm kiếm nhị phân trên tổng dồn), layout (có memo, không tính mỗi khung hình), chuyển ảnh trang giữa worker và trang (chuyển quyền sở hữu, không sao chép). Cuộn nhanh và zoom giữ 60 fps ở 10.000 trang.

Còn siêu tuyến tính, nằm trong chính PDFium (cần sửa mã native): `CPDF_Document::GetPageIndex` duyệt cây trang, nên xoá hoặc di chuyển một trang trong tài liệu 10.000 trang mất vài giây; và tài liệu có hàng nghìn trường biểu mẫu dựng lại mô hình biểu mẫu và chữ ký sau mỗi lần ghi.

## Tài liệu thử

`bench/fixtures/gen.py` sinh các tài liệu (vào `bench/out/fixtures`, đã bị git bỏ qua):

- `scans-<N>.pdf`: N trang ảnh JPEG kiểu scan, mỗi trang một ảnh riêng (`scans-1000.pdf`: 274 MB).
- `colour-scans-<N>.pdf`: N trang scan màu A4 ở 200 dpi, như máy scan văn phòng màu tạo ra; mỗi trang tốn PDFium khoảng 1,6 lần một trang scan xám (`colour-scans-1000.pdf`: 361 MB). `--only colour` chỉ sinh tệp này.
- `report-<N>.pdf`: N trang văn bản, bảng và biểu đồ (`report-500.pdf`: 13 MB).
- `mixed.pdf`: 120 trang trộn bản vẽ vector A0, ảnh scan màu A3 và trang văn bản Letter (9 MB).
