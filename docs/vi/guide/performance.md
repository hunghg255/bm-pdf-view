# Tài liệu lớn & hiệu năng

bm-pdf-view được xây để mượt với tài liệu hàng nghìn trang — hồ sơ scan, báo cáo dài, bản vẽ lớn. Phần lớn là tự động; trang này giải thích điều gì xảy ra và có những tuỳ chỉnh nào.

## Trình xem tự làm gì

- **Trang ảo hoá.** Stage bố trí mọi trang chỉ từ kích thước và chỉ mount các trang trong (và quanh) khung nhìn. Tài liệu 5.000 trang tốn DOM như tài liệu 5 trang.
- **Hai lớp ảnh.** Mỗi trang có trước một ảnh toàn trang nhỏ (nền hiện ngay, mặc định rộng tối đa 640 px thiết bị), rồi các **ô (tile)** sắc nét (512 px) cho phần đang thấy khi bạn zoom. Chi phí ô trên mỗi màn hình không đổi ở mọi mức zoom.
- **Vẽ trước.** Ảnh của các trang ngay sau mép khung nhìn, theo hướng cuộn, được yêu cầu trước và huỷ khi ra khỏi cửa sổ — nên cuộn nhanh không xếp hàng việc cho những trang bạn đã bỏ qua.
- **Ngoài luồng chính.** PDFium vẽ trong worker; số việc đang chạy có giới hạn, nên tài liệu dài không làm ngập worker.
- **Bộ nhớ có giới hạn.** Bộ nhớ đệm ảnh và bố cục văn bản theo LRU, và lượt vẽ bị huỷ sẽ giải phóng điểm ảnh.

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
    format: 'bmp', // fastest local encoding: no compression, no encoder round trip
  }),
];
```

**Chỉ thêm plugin bạn dùng.** Mỗi plugin giữ trạng thái theo tài liệu và một số đọc toàn bộ tài liệu khi mở (biểu mẫu, chú thích, mục lục). Trình xem chỉ đọc cho tệp scan chỉ cần `stagePlugin()` và `renderPlugin()`.

**Tìm kiếm khi cần.** Tìm kiếm đọc văn bản mọi trang; nó chỉ chạy khi có người tìm, và truy vấn mới huỷ truy vấn cũ.

**Tự host và cache wasm.** `embedpdf.wasm` khoảng 6 MB; phục vụ nó với header cache dài hạn và nén (nén rất tốt). Xem [Tự host](/vi/guide/self-hosting).

**Khởi động sớm.** `engine.warmup()` khởi động worker và biên dịch PDFium trước khi tài liệu đầu tiên mở, ví dụ khi người dùng rê chuột lên nút "Xem".

## Đo đạc

Thư mục `bench/` của repo có benchmark engine trên Node và bài stress test trên Chromium cuộn các tài liệu lớn được sinh ra bằng thao tác bánh xe thật, ghi lại thời gian khung hình, tác vụ dài, trang trống và bộ nhớ. Xem [Đo hiệu năng](/vi/guide/benchmarks).
