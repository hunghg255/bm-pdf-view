# Getting started

## Requirements

- React 18 or 19 with TypeScript, and a bundler that handles ESM, Web Workers and `new URL(..., import.meta.url)` assets: Vite, Next.js, webpack 5, Rspack, ... Your bundler emits the PDFium WebAssembly and its worker as files of your build.
- For the React UI: shadcn set up in your app (`npx shadcn@latest init`, so there is a `components.json` with the `@/components`, `@/hooks` and `@/lib` aliases) and Tailwind CSS v4.

## Option 1: the complete viewer

Add the `pdf-viewer` block. The CLI copies the source into `components/bm-pdf-view/` (inside `src/` if your app has one) and installs `bm-pdf-view` from npm:

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer.json
```

The full viewer draws its toolbars inside a shadow root from a Tailwind stylesheet your build compiles, so add the Tailwind plugin to your bundler (Vite shown):

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({ plugins: [react(), tailwindcss()] });
```

Then show a PDF. The viewer fills the box you give it, so give it a height:

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

export function App() {
  return <PDFViewer src="/report.pdf" style={{ height: '100vh' }} />;
}
```

People can now scroll, zoom, search, select text, annotate, fill in forms, sign and download. See [Full viewer block](/guide/full-viewer) to configure it.

## Option 2: compose your own

Start from the minimal block (pages, zoom, page navigation) or add only the items you want:

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer-minimal.json
# or piece by piece
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-document.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-pages.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-zoom-controls.json
```

See [Minimal viewer](/guide/minimal-viewer) and [Composing registry items](/guide/composing).

## Option 3: the headless core, no React

```sh
npm install bm-pdf-view
```

```ts
import { localEngine } from 'bm-pdf-view/engine';

// Created synchronously and free until first use: PDFium boots in a Web Worker.
const engine = localEngine();
const bytes = new Uint8Array(await (await fetch('/report.pdf')).arrayBuffer());
const document = await engine.open({ kind: 'bytes', id: 'report', bytes });
const metadata = await document.metadata.get();
console.log(metadata.title);
```

Every part of the core is a subpath of the one package: `bm-pdf-view/core` (the kernel), `bm-pdf-view/engine`, `bm-pdf-view/plugin-<name>`, `bm-pdf-view/web`. See the [entry points](/reference/entry-points).
