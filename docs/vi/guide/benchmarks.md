# Đo hiệu năng

::: warning Chưa có số liệu
Các con số dưới đây chưa được điền. Chúng sẽ được tạo bằng bộ công cụ trong [`bench/`](https://github.com/hunghg255/bm-pdf-view/tree/main/bench), so sánh bản fork này với EmbedPDF gốc trên cùng một máy.
:::

## Engine (Node)

`pnpm bench` chạy các kịch bản engine qua API công khai trên Node. Cả hai bản cùng chạy một PDFium WebAssembly trong luồng gọi, nên phép so sánh tách riêng lớp engine JavaScript. Các lượt chạy xen kẽ giữa hai bản; bảng ghi trung vị.

| Kịch bản | Tài liệu | bm-pdf-view | EmbedPDF | Thay đổi |
| :-- | :-- | --: | --: | --: |
| Mở | report-500.pdf | — | — | — |
| Vẽ mọi trang | report-500.pdf | — | — | — |
| Vẽ mọi trang | scans-1000.pdf | — | — | — |
| Tìm kiếm | report-500.pdf | — | — | — |
| Văn bản mọi trang | report-500.pdf | — | — | — |

```sh
pnpm build
pnpm bench:fixtures          # python3 bench/fixtures/gen.py (Pillow, numpy, reportlab)
pnpm bench -- --runs 9       # UPSTREAM_ROOT=/path/to/embedpdf to compare with upstream
```

## Trình xem (Chromium)

`pnpm bench:browser` tải trình xem thật trong Chromium headless và cuộn bằng thao tác bánh xe thật, ghi lại thời gian khung hình, tác vụ dài, tần suất trang đang thấy vẫn trống, và bộ nhớ (RSS của mọi tiến trình Chromium và JS heap của trang).

| Chỉ số | Tài liệu | bm-pdf-view | EmbedPDF |
| :-- | :-- | --: | --: |
| Thời gian khung hình p95 (ms) | scans-1000.pdf | — | — |
| Tác vụ dài (số lượng / tổng ms) | scans-1000.pdf | — | — |
| Trang đang thấy còn trống (% mẫu) | scans-1000.pdf | — | — |
| Bộ nhớ đỉnh (MB) | scans-1000.pdf | — | — |
| Thời gian khung hình p95 (ms) | report-500.pdf | — | — |
| Bộ nhớ đỉnh (MB) | mixed.pdf | — | — |

```sh
pnpm bench:browser -- --impl both --pdf scans-1000.pdf,report-500.pdf,mixed.pdf
```

## Tài liệu thử

`bench/fixtures/gen.py` sinh các tài liệu (vào `bench/out/fixtures`, đã bị git bỏ qua):

- `scans-<N>.pdf` — N trang ảnh JPEG kiểu scan, mỗi trang một ảnh riêng.
- `report-<N>.pdf` — N trang văn bản, bảng và biểu đồ.
- `mixed.pdf` — 120 trang trộn bản vẽ vector A0, ảnh scan màu A3 và trang văn bản Letter.
