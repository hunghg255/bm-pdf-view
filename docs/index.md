---
layout: home

hero:
  name: bm-pdf-view
  text: A PDF viewer for React
  tagline: PDFium compiled to WebAssembly, running in a Web Worker. A headless core on npm, the React UI as a shadcn registry you own.
  image:
    src: /logo.svg
    alt: bm-pdf-view
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Try the playground
      link: /playground
    - theme: alt
      text: GitHub
      link: https://github.com/hunghg255/bm-pdf-view

features:
  - title: PDFium, in your page
    details: The same PDF engine as Chrome, compiled to WebAssembly and run off the main thread. Nothing is uploaded to a server.
  - title: Headless core on npm
    details: One package, bm-pdf-view, with a subpath per part — the kernel, the engine, and a plugin per feature. No framework inside.
  - title: React UI as a shadcn registry
    details: npx shadcn add copies the components and hooks into your app as source. Restyle them with Tailwind and your shadcn tokens.
  - title: From one block to every piece
    details: Drop in the complete viewer, start from a minimal block, or compose pages, zoom, thumbnails, search, annotations and forms yourself.
  - title: Fast on large documents
    details: A virtualized Stage renders only the pages in view, with tiles for deep zoom and bounded memory on documents with thousands of pages.
  - title: Annotations, forms, signatures
    details: Highlight, draw, comment, fill in AcroForms, sign and redact — and save the PDF with the changes.
---

## In one minute

```sh
# the complete viewer, as source in components/bm-pdf-view/
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer.json
```

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

export function Report() {
  return <PDFViewer src="/report.pdf" style={{ height: '100vh' }} />;
}
```

Without React, use the core directly: `npm install bm-pdf-view`. See [Getting started](/guide/getting-started).
