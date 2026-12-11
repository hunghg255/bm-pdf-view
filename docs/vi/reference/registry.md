# Các item registry

Giao diện React là một [registry của shadcn](https://ui.shadcn.com/docs/registry) được host cùng trang tài liệu tại `https://hunghg255.github.io/bm-pdf-view/r/`. Thêm item bất kỳ bằng:

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/<item>.json
```

CLI chép tệp vào `components/bm-pdf-view/`, `hooks/bm-pdf-view/` và `lib/bm-pdf-view/`, thêm các phụ thuộc registry và cài các phụ thuộc npm. Ứng dụng cần đã cài shadcn (`components.json`) và Tailwind CSS v4.

- **Khối (block)** — `pdf-viewer` (đầy đủ), `pdf-thumbnails-viewer`, `pdf-viewer-minimal`.
- **Component có style** — thanh công cụ, zoom, chuyển trang, ô tìm kiếm, ảnh thu nhỏ, thanh bên, mục lục, thanh công cụ chú thích, in, tải về, toàn màn hình.
- **Component headless** — lớp React phía trên kernel, mỗi tính năng một item (`pdf-stage`, `pdf-render`, `pdf-search`, ...): plugin, lớp trang và hook.
- **Hook** — các hook nhỏ mà component có style được xây trên đó.

Danh sách này được sinh từ `registry.json` của registry khi build trang.

<RegistryTable />
