# Các entry point

Lõi headless là **một gói npm**, `bm-pdf-view`, mỗi phần một subpath. Cài một lần:

```sh
npm install bm-pdf-view
```

```ts
import { createKernel } from 'bm-pdf-view/core';
import { localEngine } from 'bm-pdf-view/engine';
import { renderPlugin } from 'bm-pdf-view/plugin-render';
```

Gói không chứa React và giao diện; lớp React đến từ [registry](/vi/reference/registry), các item của nó phụ thuộc vào gói này. Chỉ ESM.

Bảng này được sinh từ `exports` của gói khi build trang.

<EntryPointsTable />
