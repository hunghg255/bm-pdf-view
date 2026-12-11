# What is bm-pdf-view?

bm-pdf-view is a PDF viewer for React. Pages are drawn by [PDFium](https://pdfium.googlesource.com/pdfium/) — the PDF engine in Chrome — compiled to WebAssembly and run in a Web Worker, so rendering, text extraction and search never block your UI and no document leaves the browser.

It is a React-focused fork of [EmbedPDF](https://github.com/embedpdf/embed-pdf-viewer) (Apache-2.0), built with TypeScript 7, tsdown, Rolldown and Vite 8.

## Two halves, distributed like shadcn/ui

| Half | Where it comes from | What you get |
| :-- | :-- | :-- |
| **Headless core** | npm: [`bm-pdf-view`](/reference/entry-points) | The PDFium engine, the kernel, a plugin per feature (stage, render, search, selection, annotation, form, ...) and the framework-free DOM helpers. One package, one subpath per part. |
| **React UI** | a [shadcn registry](/reference/registry) | Components and hooks copied into your app by `npx shadcn add`. The source is yours: restyle it, delete what you don't use, keep the hooks and replace the buttons. |

The registry items depend on the npm package, and the shadcn CLI installs it for you.

## Why

- **One engine, everywhere.** PDFium renders what Acrobat and Chrome render: forms, annotations, fonts, transparency, signatures. One typed API in the browser and in Node.
- **Off the main thread.** The engine lives in a worker; the main thread only lays out pages and paints the pictures it gets back.
- **Built for big files.** The Stage virtualizes the page list, renders only what is on screen, tiles pages at deep zoom and keeps memory bounded. See [Large documents & performance](/guide/performance).
- **You own the UI.** No black-box component library: the React layer is source in your repository, written with Tailwind CSS v4 and the shadcn tokens.
- **Headless when you need it.** Every feature is a plugin with a capability you can drive from code: zoom, navigate, search, annotate, fill forms, save.

## Where to go next

- [Getting started](/guide/getting-started): install and show a PDF.
- [Playground](/playground): try the complete viewer in this page.
- [Concepts](/guide/engine): the engine, plugins, documents and the React hooks.
