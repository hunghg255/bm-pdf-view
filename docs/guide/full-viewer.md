# Full viewer block

`pdf-viewer` is the complete drop-in viewer: toolbars, thumbnails, outline, search, annotations, comments, stamps, forms, signatures, redaction, document tabs, theme — one component.

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer.json
```

It draws its interface inside a shadow root from a Tailwind CSS v4 stylesheet your build compiles: add `@tailwindcss/vite` (or `@tailwindcss/postcss`) to your bundler. See [Getting started](/guide/getting-started).

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

export function App() {
  return <PDFViewer src="/report.pdf" style={{ height: '100vh' }} />;
}
```

Try every option below in the [playground](/playground).

## Options

| Prop | What it does | Follows changes |
| :-- | :-- | :-- |
| `src` | One document: a URL, a `File`/`Blob`, or bytes. `null` closes it. | yes |
| `documents` | Several documents, each in a tab: `{ src, name?, password?, active? }[]` | read once |
| `theme` | `'light'`, `'dark'`, `'system'`, or `{ preference, accent, tokens, light, dark }` | yes |
| `features` | Features on or off: `{ annotations: false, redaction: true }` | yes |
| `readOnly` | Every feature that changes the document off | yes |
| `locale`, `strings` | `'auto'` or a language code; your own words by language | `locale` yes |
| `plugins` | Each plugin's settings by name: `{ stage: { layout: 'horizontal' }, search: {...} }` | read once |
| `layout` | Where toolbars, buttons and panels go: a layout, or a function of the default one | read once |
| `engine` | The engine: omit for the built-in local engine, or pass `localEngine()` options (self-hosted wasm, CSP), an engine or a factory | read once |
| `fetch` | Your `fetch` for documents at URLs (headers, cookies) | yes |
| `onReady`, `onDocumentChange` | Called with the viewer's handle once it is live / when the active document changes | read once |

A read-once prop that changes is ignored (development warns): give the component a new `key` to start a new viewer with it.

## Features

Most features are on from the start; `measurement`, `redaction`, `snapshots` and building forms wait until you turn them on.

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

const features = { annotations: true, redaction: true, measurement: true, comments: false };

export function Review() {
  return <PDFViewer src="/contract.pdf" features={features} theme="dark" style={{ height: '100vh' }} />;
}
```

| Feature | What people can do |
| :-- | :-- |
| `annotations` | Highlight, underline, strike out, draw, notes, text boxes, callouts |
| `shapes` | Rectangles, circles, lines, arrows, polygons |
| `comments` | Comment threads on annotations |
| `stamps` | Standard stamps, your own, or images |
| `signatures` | Draw, type or upload a signature; sign fields; check signatures |
| `forms` | Fill in forms (on); build them (`'forms.building'`, off) |
| `redaction` | Mark text and areas, then remove them for good (off) |
| `measurement` | Distances, perimeters and areas at scale (off) |
| `pages` | Rotate, move, insert, duplicate and delete pages |
| `attachments` | Files inside the PDF |
| `search`, `text` | Find text; select and copy text |
| `snapshots` | Copy or save part of a page as a picture (off) |
| `thumbnails`, `outline` | Page pictures and bookmarks panels |
| `documents` | Open other files, download, print, tabs |

## Your components inside it

Children are placed by slot: `<ToolbarItem id>` (placed by the layout), `<Region name="header" | "footer" | "tabs" | "empty">` and `<Panel id>`. Inside the viewer, `usePDFViewer()` returns its handle and every headless hook works.

```tsx
import { useEffect, useState } from 'react';
import { PDFViewer, Region, ToolbarItem, usePDFViewer } from '@/components/bm-pdf-view/pdf-viewer';
import type { LayoutFunction } from '@/components/bm-pdf-view/pdf-viewer';

function PageCount() {
  const viewer = usePDFViewer();
  const [count, setCount] = useState(0);
  useEffect(() => viewer.watch(() => viewer.documents.getActive()?.pageCount ?? 0, setCount, { immediate: true }), [viewer]);
  return <span>{count} pages</span>;
}

// Put the item called "pages" at the end of the main toolbar.
const layout: LayoutFunction = (base) => base.add({ custom: 'pages' }, { to: 'main', section: 'end' });

export function App() {
  return (
    <PDFViewer src="/report.pdf" layout={layout} style={{ height: '100vh', display: 'block' }}>
      <ToolbarItem id="pages">
        <PageCount />
      </ToolbarItem>
      <Region name="footer">
        <p>Confidential</p>
      </Region>
    </PDFViewer>
  );
}
```

## In code

`onReady(viewer)` (or `usePDFViewer()` inside) gives the viewer's handle: `viewer.documents` (open, close, switch, download), `viewer.commands` (run a command, turn features on and off), `viewer.get(name)` for a plugin's capability, and `viewer.watch(read, onChange)`.

## Theming

The viewer's look is the `--epdf-*` variables (accent, surfaces, text, radius, font), set with `theme`'s tokens or in your CSS on the viewer or around it:

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

const theme = { preference: 'system' as const, accent: '#7c3aed' };

export function Branded() {
  return <PDFViewer src="/report.pdf" theme={theme} style={{ height: '100vh' }} />;
}
```

## Without React

The same viewer ships as a framework-free custom element, `<embedpdf-viewer>` (`EmbedPDF.init({ target, ...options })`), which is what the [playground](/playground) runs. In this repository it is the private workspace package `packages/viewer/main`; the registry block is its React wrapper.
