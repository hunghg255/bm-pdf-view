# bm-pdf-view là gì?

bm-pdf-view là trình xem PDF cho React. Các trang được vẽ bởi [PDFium](https://pdfium.googlesource.com/pdfium/) — engine PDF trong Chrome — biên dịch sang WebAssembly và chạy trong Web Worker, nên việc vẽ trang, trích xuất văn bản và tìm kiếm không bao giờ chặn giao diện, và tài liệu không rời khỏi trình duyệt.

Đây là bản fork tập trung vào React của [EmbedPDF](https://github.com/embedpdf/embed-pdf-viewer) (Apache-2.0), xây dựng bằng TypeScript 7, tsdown, Rolldown và Vite 8.

## Hai phần, phân phối theo kiểu shadcn/ui

| Phần | Lấy từ đâu | Bạn nhận được |
| :-- | :-- | :-- |
| **Lõi headless** | npm: [`bm-pdf-view`](/vi/reference/entry-points) | Engine PDFium, kernel, mỗi tính năng một plugin (stage, render, search, selection, annotation, form, ...) và các tiện ích DOM không phụ thuộc framework. Một gói, mỗi phần một subpath. |
| **Giao diện React** | một [registry của shadcn](/vi/reference/registry) | Component và hook được `npx shadcn add` chép vào ứng dụng. Mã nguồn là của bạn: đổi giao diện, xoá phần không dùng, giữ hook và thay nút bấm. |

Các item của registry phụ thuộc vào gói npm, và CLI của shadcn tự cài nó.

## Vì sao

- **Một engine cho mọi nơi.** PDFium hiển thị đúng như Acrobat và Chrome: biểu mẫu, chú thích, font, độ trong suốt, chữ ký. Một API có kiểu dùng chung cho trình duyệt và Node.
- **Ngoài luồng chính.** Engine nằm trong worker; luồng chính chỉ bố trí trang và vẽ những ảnh nhận về.
- **Sinh ra cho tệp lớn.** Stage ảo hoá danh sách trang, chỉ vẽ phần đang hiển thị, chia ô (tile) khi zoom sâu và giới hạn bộ nhớ. Xem [Tài liệu lớn & hiệu năng](/vi/guide/performance).
- **Bạn sở hữu giao diện.** Không phải thư viện component hộp đen: lớp React là mã nguồn trong repo của bạn, viết bằng Tailwind CSS v4 và các token của shadcn.
- **Headless khi cần.** Mỗi tính năng là một plugin với capability điều khiển được bằng code: zoom, chuyển trang, tìm kiếm, chú thích, điền biểu mẫu, lưu.

## Tiếp theo

- [Bắt đầu](/vi/guide/getting-started): cài đặt và hiển thị PDF.
- [Playground](/vi/playground): thử trình xem đầy đủ ngay trong trang.
- [Khái niệm](/vi/guide/engine): engine, plugin, tài liệu và React hook.
