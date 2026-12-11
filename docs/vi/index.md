---
layout: home

hero:
  name: bm-pdf-view
  text: Trình xem PDF cho React
  tagline: PDFium biên dịch sang WebAssembly, chạy trong Web Worker. Lõi headless trên npm, giao diện React là một registry của shadcn mà bạn sở hữu mã nguồn.
  image:
    src: /logo.svg
    alt: bm-pdf-view
  actions:
    - theme: brand
      text: Bắt đầu
      link: /vi/guide/getting-started
    - theme: alt
      text: Thử playground
      link: /vi/playground
    - theme: alt
      text: GitHub
      link: https://github.com/hunghg255/bm-pdf-view

features:
  - title: PDFium ngay trong trang
    details: Cùng engine PDF với Chrome, biên dịch sang WebAssembly và chạy ngoài luồng chính. Không tải gì lên máy chủ.
  - title: Lõi headless trên npm
    details: Một gói duy nhất, bm-pdf-view, mỗi phần là một subpath — kernel, engine và mỗi tính năng một plugin. Không phụ thuộc framework.
  - title: Giao diện React là registry shadcn
    details: npx shadcn add chép component và hook vào ứng dụng dưới dạng mã nguồn. Đổi giao diện bằng Tailwind và các token của shadcn.
  - title: Từ một khối đến từng phần nhỏ
    details: Dùng ngay trình xem đầy đủ, bắt đầu từ khối tối giản, hoặc tự ghép trang, zoom, ảnh thu nhỏ, tìm kiếm, chú thích và biểu mẫu.
  - title: Nhanh với tài liệu lớn
    details: Stage ảo hoá chỉ vẽ các trang đang hiển thị, chia ô khi zoom sâu và giới hạn bộ nhớ với tài liệu hàng nghìn trang.
  - title: Chú thích, biểu mẫu, chữ ký
    details: Tô sáng, vẽ, bình luận, điền AcroForm, ký và che thông tin — rồi lưu PDF cùng các thay đổi.
---

## Trong một phút

```sh
# trình xem đầy đủ, chép mã nguồn vào components/bm-pdf-view/
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer.json
```

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

export function Report() {
  return <PDFViewer src="/report.pdf" style={{ height: '100vh' }} />;
}
```

Không dùng React? Dùng trực tiếp phần lõi: `npm install bm-pdf-view`. Xem [Bắt đầu](/vi/guide/getting-started).
