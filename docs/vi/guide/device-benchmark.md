---
title: Đo trên máy của bạn
outline: [2, 3]
---

# Đo trên máy của bạn

Máy tính này có đủ nhanh để hiển thị mượt các tệp PDF lớn không? Trang này sẽ thử. Bấm **Bắt đầu thử** và chờ 1 đến 3 phút, sau đó bấm **Chép kết quả** rồi dán vào tin nhắn gửi chúng tôi.

Trước khi bắt đầu:

- Đóng các chương trình không cần thiết, và cắm sạc nếu là máy xách tay.
- Dùng trình duyệt mà máy này vẫn thường dùng để xem tài liệu.
- Trong lúc chạy, đừng chạm chuột hay bàn phím và đừng chuyển sang cửa sổ hoặc tab khác: trình duyệt làm chậm các trang không hiện trên màn hình.

Không có gì được tải lên. Tài liệu thử do chính trang này tạo ra trong trình duyệt của bạn, và PDF của bạn chỉ được mở tại đây.

<ClientOnly>
  <DeviceBench />
</ClientOnly>

## Bài thử làm gì

1. **Tạo hai tài liệu thử ngay trong trình duyệt**, nên không phải tải tệp lớn nào:
   - một **báo cáo văn bản**: các trang A4 chữ dày đặc, bảng kẻ sọc và biểu đồ đường với hàng nghìn đoạn thẳng (500 trang, khoảng 9 MB);
   - một **hồ sơ scan**: các trang A4, mỗi trang là một ảnh scan cả trang, ảnh xám 200 dpi và cứ 8 trang có một trang màu 150 dpi (1.000 trang, khoảng 280 MB, giữ trong bộ nhớ, không lưu xuống máy).

   Hai tài liệu theo đúng bộ tạo tài liệu của bài đo trong phòng thí nghiệm ([`bench/fixtures/gen.py`](https://github.com/hunghg255/bm-pdf-view/blob/main/bench/fixtures/gen.py)). Cỡ **Nhẹ** (200 + 300 trang, khoảng 4 + 85 MB) dành cho máy có 4 GB bộ nhớ trở xuống. Bạn có thể thêm một PDF của mình; tệp chỉ được mở trong trình duyệt này, và tên tệp không có trong kết quả.
2. **Mở từng tài liệu trong trình xem**, chiếm cả cửa sổ, và khi trang 1 hiện ra thì chờ 1,5 giây, rồi:
   1. cuộn 3.000 px/s trong 6 giây, chờ 1,5 giây;
   2. cuộn 15.000 px/s trong 6 giây (**cuộn nhanh**), chờ 1,5 giây;
   3. phóng to 5 nấc Ctrl+bánh xe, chờ 1,5 giây, cuộn các trang đã phóng to ở 4.000 px/s trong 3 giây, thu nhỏ 5 nấc;
   4. cuộn ngược lên ở 15.000 px/s trong 6 giây, chờ 2 giây;
   5. vẽ lần lượt 20 trang, rộng 640 px, bắt đầu từ vị trí 60% của tài liệu.

Trang tải trình xem và engine PDF một lần (khoảng 5 MB khi nén, 13 MB khi chưa nén). Tạo các tài liệu cỡ chuẩn mất vài giây; hồ sơ scan cần khoảng 300 MB bộ nhớ cho tệp, và khoảng gấp đôi khi trình xem đang mở nó.

## Đo những gì

Các con số dùng cùng định nghĩa với bài đo trong phòng thí nghiệm ([`bench/browser/metrics.mjs`](https://github.com/hunghg255/bm-pdf-view/blob/main/bench/browser/metrics.mjs), dùng chung cho cả hai), nên so được với trang [Đo hiệu năng](./benchmarks):

| Số đo | Ý nghĩa |
| :-- | :-- |
| Khung > 16,7 ms | Tỉ lệ khung hình mất lâu hơn một khung 60 Hz (khoảng cách trên 17,5 ms mới tính, để trừ sai số của bộ đếm giờ), lấy từ mốc thời gian của `requestAnimationFrame`. |
| p95 / p99 (ms) | Phân vị 95 / 99 của thời gian giữa hai khung. 16,7 ms là 60 khung/giây; 33,3 ms là rớt một khung. |
| Trang trắng đang hiện | Ở mỗi khung, số trang đang hiện mà chưa có hình, tính trên tổng số trang đang hiện. |
| Hiện trang p95 (ms) | Thời gian từ lúc một trang lọt vào khung nhìn đến lúc hình của nó hiện ra. |
| Khung bận nhất (ms) | Mục `long-animation-frame` dài nhất (các khung mà luồng chính bận quá 50 ms; chỉ có trên Chromium). |
| Trang đầu (ms) | Từ lúc tạo trình xem đến lúc trang đầu tiên đang hiện có hình. Tài liệu đầu tiên tính cả thời gian nạp engine. |
| Vẽ (ms/trang) | Trung vị và p95 của 20 lần vẽ trang liên tiếp, rộng 640 px, qua API vẽ của trình xem. |
| JS heap cao nhất (MB) | `performance.memory` (chỉ có trên Chromium), mỗi 500 ms: bộ nhớ JavaScript của trang, không gồm các worker của engine. `performance.measureUserAgentSpecificMemory()` (gồm cả worker) chỉ dùng được khi trang được cô lập cross-origin, còn trang này thì không. |

Phần thông tin máy hiển thị những gì trình duyệt cho biết: user agent (và client hints), số luồng CPU (`hardwareConcurrency`), bộ nhớ (`deviceMemory`, được trình duyệt làm tròn và giới hạn ở 8 GB), card đồ hoạ (`WEBGL_debug_renderer_info`, nếu có), kích thước màn hình, tỉ lệ điểm ảnh, tần số quét (đo được) và việc WebAssembly có hỗ trợ SIMD hay không.

### Kết luận chung

Mỗi bước được chấm theo tỉ lệ khung > 16,7 ms: **đạt** khi từ 5% trở xuống, **tạm được** khi đến 15%, **không đạt** khi cao hơn. Các bước cuộn còn được chấm theo tỉ lệ trang trắng đang hiện: đạt khi từ 5% trở xuống, tạm được khi đến 20%. Mỗi tài liệu nhận mức của bước kém nhất, và kết luận chung là mức của tài liệu kém nhất. Trên màn hình có tần số quét dưới 60 Hz, số đo khung hình bị giới hạn bởi màn hình, và trang sẽ báo điều đó.

### Khác với bài đo trong phòng thí nghiệm

- Bài đo trong phòng thí nghiệm điều khiển Chromium bằng thao tác bánh xe thật từ bên ngoài trang. Một trang web không làm được vậy, nên trang này gửi cùng các sự kiện bánh xe đó (cùng độ dịch, cứ 16 ms một lần) đến trình xem, và trình xem xử lý chúng bằng cùng một đoạn mã.
- Trình xem chiếm cả cửa sổ trình duyệt này chứ không phải khung nhìn cố định 1280 x 900, với tỉ lệ điểm ảnh của chính màn hình: màn hình lớn hoặc độ phân giải cao thì có nhiều điểm ảnh phải vẽ hơn. Kích thước cửa sổ có trong kết quả.
- Thời gian đến trang đầu tính từ lúc tạo trình xem, không phải từ lúc tải trang.
- Các tài liệu do trang này tạo ra, không phải do `gen.py`: cùng bố cục, khổ trang, kích thước ảnh và chất lượng JPEG, nhưng không trùng từng byte. Trên máy thử của chúng tôi, tệp `scans-1000.pdf` của bài đo phòng thí nghiệm (mở ở đây như "PDF của tôi") và tệp do trang tạo ra cho kết quả như nhau (không có trang trắng khi cuộn nhanh).
- Trang web không đọc được bộ nhớ của tiến trình (RSS).

Dành cho lập trình viên: thêm `?quick` vào URL để có cỡ kiểm tra nhanh (40 + 40 trang, một phần tư thời gian) dùng để kiểm tra chính trang này; số liệu của nó không so sánh được.
