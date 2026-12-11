# bm-pdf-view

[![CI](https://github.com/hunghg255/bm-pdf-view/actions/workflows/ci.yml/badge.svg)](https://github.com/hunghg255/bm-pdf-view/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/bm-pdf-view.svg)](https://www.npmjs.com/package/bm-pdf-view)
[![license](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

Docs: https://hunghg255.github.io/bm-pdf-view/

A PDF viewer for React, rendered by PDFium compiled to WebAssembly and run in a Web Worker. It is a
React-only fork of [EmbedPDF](https://github.com/embedpdf/embed-pdf-viewer), built with TypeScript 7,
tsdown, Rolldown and Vite 8.

Distribution is split like shadcn/ui:

- **The headless core is one npm package, [`bm-pdf-view`](packages/bm-pdf-view)**: the PDFium engine,
  the kernel, every plugin and the framework-free DOM layer, bundled with one subpath per module
  (`bm-pdf-view/engine`, `bm-pdf-view/plugin-render`, ...).
- **The React UI is a [shadcn registry](registry)**: `npx shadcn add` copies the components and hooks
  into your app as source you own, and installs `bm-pdf-view` for them.

```sh
# the complete viewer, into your app's components/bm-pdf-view/
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer.json
```

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

<PDFViewer src="/report.pdf" style={{ height: '100vh' }} />;
```

Or add only the pieces you want (`pdf-document`, `pdf-pages`, `pdf-zoom-controls`, `pdf-thumbnails`,
`pdf-search-bar`, ... and the headless `pdf-stage`, `pdf-render`, `pdf-search`, ...) and build your own
UI: see [registry/README.md](registry/README.md) for every item. Without React, use the core directly:

```sh
npm install bm-pdf-view
```

## Packages

Only `bm-pdf-view` is published. The `@bm-pdf-view/*` workspace packages are private modules that
it bundles (`@bm-pdf-view/<name>[/<sub>]` is `bm-pdf-view/<name>[/<sub>]` on npm).

| Workspace package                            | Path                       | What it is                                                         | Shipped as |
| :------------------------------------------- | :------------------------- | :----------------------------------------------------------------- | :--------- |
| `bm-pdf-view`                                | `packages/bm-pdf-view`     | The npm package: every core module bundled, one subpath each       | npm        |
| `@bm-pdf-view/core`, `core-*`                | `packages/core/*`          | Framework-free kernel and domain models (annotations, forms, text) | in `bm-pdf-view` |
| `@bm-pdf-view/plugin-*`                      | `packages/plugins/*`       | Plugins: stage, render, selection, search, annotation, form, ...   | in `bm-pdf-view` |
| `@bm-pdf-view/engine`                        | `packages/engine/main`     | `localEngine()`: PDFium WebAssembly in a worker                    | in `bm-pdf-view` |
| `@bm-pdf-view/engine-core`, `engine-*`       | `packages/engine/*`        | The engine contract, services and the PDFium runtime (native/pdfium) | in `bm-pdf-view` |
| `@bm-pdf-view/web`                           | `packages/web`             | Browser helpers the UI shares: gestures, clipboard, printing       | in `bm-pdf-view` |
| `@bm-pdf-view/default-*`                     | `packages/assets/*`        | Data: fallback fonts, signature fonts, stamps                      | in `bm-pdf-view` |
| `@bm-pdf-view/react`                         | `packages/react`           | Headless React components and hooks: registry items `pdf-*`       | registry   |
| `@bm-pdf-view/viewer-chrome`                 | `packages/viewer/chrome`   | The viewer's toolbar and panels: registry item `pdf-viewer-chrome` | registry   |
| `@bm-pdf-view/viewer`, `viewer-react`        | `packages/viewer/*`        | The viewer element and its React component: registry block `pdf-viewer` | registry |
| `@bm-pdf-view/tooling-build`                 | `tooling/build`            | `epdf-build`, the shared tsdown preset                             | —          |

The registry's sources stay in those packages (their tests run there); `registry/` holds the
generator, the registry's own styled components (`registry/ui`) and its README. `native/pdfium/` holds the
PDFium source the runtime is built from. Examples live in `examples/`: `viewer-react` (the drop-in
viewer with app components inside it) and `react` (a headless viewer with tabs, panes, annotations and
forms; `?demo=minimal` is the smallest one); they use the workspace packages directly.

## Development

Node 22+ and pnpm 10. See [CONTRIBUTING.md](CONTRIBUTING.md); releases: [RELEASING.md](RELEASING.md).

```sh
pnpm install
pnpm fixtures      # download the large test PDFs and fonts (checksummed)
pnpm build         # build every package and example
pnpm test          # unit and integration tests (vitest)
pnpm smoke         # build examples/viewer-react, open it in headless Chromium, check page 1 renders
pnpm --filter @bm-pdf-view/example-viewer-react dev   # http://localhost:5240
pnpm --filter @bm-pdf-view/example-react dev          # http://localhost:5199
pnpm test:registry    # the registry's own items (digital signatures)
pnpm registry:build   # the shadcn registry → registry/public/r (links to https://hunghg255.github.io/bm-pdf-view/r)
pnpm registry:serve   # serve it on http://localhost:4545/r
pnpm -r publish --dry-run --no-git-checks   # what npm would get: bm-pdf-view only
```

`pnpm smoke` needs `pnpm build` first and a preinstalled Playwright with Chromium. It fails on any
browser console error; `SMOKE_SCREENSHOT=path.png` saves where the screenshot goes.

## Tiếng Việt

bm-pdf-view là trình xem PDF cho React, dùng PDFium biên dịch sang WebAssembly chạy trong Web Worker.
Cách phân phối giống shadcn/ui:

- **Phần lõi (headless) là một gói npm duy nhất**: engine PDFium, kernel, các plugin và lớp DOM không
  phụ thuộc framework, đóng gói chung trong `npm install bm-pdf-view`, mỗi module là một subpath như
  `bm-pdf-view/engine`, `bm-pdf-view/plugin-render`.
- **Phần React là một registry của shadcn**: `npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer.json`
  chép mã nguồn component và hook vào ứng dụng (bạn sở hữu và tự sửa) và tự cài các gói lõi cần thiết.
  Có thể chỉ thêm từng phần nhỏ (`pdf-pages`, `pdf-zoom-controls`, `pdf-thumbnails`, ...); danh sách đầy
  đủ ở [registry/README.md](registry/README.md).

## License and attribution

Apache-2.0 (see [LICENSE](LICENSE) and [NOTICE](NOTICE)). Derived from EmbedPDF, Copyright CloudPDF
LTD, Apache-2.0. The engine ships a WebAssembly build of [PDFium](https://pdfium.googlesource.com/pdfium/),
Copyright The PDFium Authors, BSD-3-Clause (see `native/pdfium/LICENSE` and
`packages/engine/runtime/npm/wasm32/NOTICE.md`).
