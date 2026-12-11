---
layout: doc
aside: false
outline: false
pageClass: playground-page
title: Playground
---

# Playground

The complete viewer, running in this page: PDFium compiled to WebAssembly in a Web Worker, nothing sent to a server. Open the bundled sample, pick or drop a PDF of your own, or give a URL (its server must allow this site with CORS). The code below follows your choices.

<ClientOnly>
  <Playground />
</ClientOnly>

This page runs the framework-free viewer element of this repository (`<embedpdf-viewer>`, `packages/viewer/main`). In a React app, the [`pdf-viewer` registry block](/guide/full-viewer) is the same viewer as `<PDFViewer>`, with the same options as props — the **React (shadcn)** tab shows them.
