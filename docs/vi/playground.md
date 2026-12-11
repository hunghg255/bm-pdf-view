---
layout: doc
aside: false
outline: false
pageClass: playground-page
title: Playground
---

# Playground

Trình xem đầy đủ chạy ngay trong trang này: PDFium biên dịch sang WebAssembly chạy trong Web Worker, không gửi gì lên máy chủ. Mở tệp mẫu, chọn hoặc kéo thả PDF của bạn, hoặc nhập URL (máy chủ của URL phải cho phép trang này qua CORS). Đoạn mã bên dưới cập nhật theo lựa chọn của bạn.

<ClientOnly>
  <Playground />
</ClientOnly>

Trang này chạy phần tử viewer không phụ thuộc framework của repo (`<embedpdf-viewer>`, `packages/viewer/main`). Trong ứng dụng React, [khối registry `pdf-viewer`](/vi/guide/full-viewer) là cùng trình xem đó dưới dạng `<PDFViewer>`, với các tuỳ chọn tương tự làm props — xem tab **React (shadcn)**.
