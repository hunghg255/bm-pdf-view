# Large documents & performance

bm-pdf-view is built to stay smooth on documents with thousands of pages — scanned records, long reports, large drawings. Most of it is automatic; this page explains what happens and which knobs exist.

## What the viewer does for you

- **Virtualized pages.** The Stage lays out every page from its size alone and mounts only the pages in (and just around) the viewport. A 5,000-page document costs the same DOM as a 5-page one.
- **Two picture planes.** Each page gets a small full-page picture first (the instant backdrop, at most 640 device px wide by default), then sharp **tiles** (512 px) for the visible part when you zoom in. Per-screen tile cost is constant at any zoom.
- **Render-ahead.** Pictures for the pages just past the edge, in the scroll direction, are requested ahead and aborted when they fall out of the window — so a fast fling does not queue work for pages you skipped.
- **Off the main thread.** PDFium renders in its worker; a bounded number of jobs is in flight at once, so a long document never floods the worker. Pages arrive as `ImageBitmap`s made in the worker and drawn on a `<canvas>`: the main thread decodes nothing.
- **Several render workers.** Where there are spare cores, extra PDFium workers render the pages of a document nobody has changed, sharing its bytes (one copy, not one per worker). The first edit sends everything back to the main worker. Workers idle for 15 s are stopped to give their memory back.
- **Cheap zooms.** While a zoom moves, each page's layers (picture, tiles, links, annotations, form fields) keep the scale they last drew at and the page box stretches them; they draw again once, when the zoom has held still for 150 ms, and the sharp pictures are asked for right then. Page pictures are opaque canvases, so the compositor neither blends them nor draws what they cover, which matters most on machines without a GPU. A page that comes into view with no picture yet shows one kept at another size while its own renders.
- **Annotation pictures are capped.** Annotation and form-field appearances are whole pictures, not tiles, so past 8 device pixels per point (600% at one device pixel per CSS pixel) they are stretched rather than drawn larger: a deep zoom into a page full of annotations no longer holds gigabytes of pictures. The page under them stays sharp through its tiles.
- **Bounded memory.** Picture and text-layout caches are LRU-bounded, and cancelled renders release their pixels.

## Tips

**Create plugins and engine once.** `plugins` and `engine` are read once; keep them at module scope (or `useState`). Re-creating them remounts the viewer and starts over.

**Share one engine.** Several viewers on a page should share one engine (the registry's `sharedEngine()` does this). Each engine is a worker with its own PDFium heap.

**Give the viewer a stable height.** The Stage measures its box; a container that keeps resizing makes it re-fit and re-render.

**Pick the right zoom for the content.** `zoom: { mode: 'fit-width' }` is ideal for reading text; for big drawings, `fit-page` keeps the first pictures small.

```ts
import { stagePlugin } from 'bm-pdf-view/plugin-stage';
import { renderPlugin } from 'bm-pdf-view/plugin-render';

export const plugins = [
  stagePlugin({ zoom: { mode: 'fit-width' } }),
  renderPlugin({
    fullPage: { maxWidth: 640 }, // the backdrop picture's pixel budget
    tiles: { size: 512 }, // tile edge in device px; `tiles: false` turns tiles off
    format: 'bitmap', // the default in the full viewer: decoded in the worker, nothing to decode on the page
  }),
];
```

**Choose how many render workers.** `localEngine({ renderWorkers })` sets the number of PDFium workers (the main one included). The default is `hardwareConcurrency - 2`, from 1 to 3, and lower when `navigator.deviceMemory` reports 4 GB or less. Each worker is its own WebAssembly heap, which can reach a few hundred MB on large scans. Pass `1` on memory-tight devices.

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine({ renderWorkers: 1 }); // one worker: least memory
```

**Only add the plugins you use.** Every plugin keeps per-document state and some read the whole document when it opens (forms, annotations, outline). A read-only viewer for scans needs only `stagePlugin()` and `renderPlugin()`.

**Search on demand.** Search reads the text of every page; it runs only when someone searches, and a new query cancels the old one.

**Self-host and cache the wasm.** `embedpdf.wasm` is about 8.4 MB (3.4 MB gzipped); serve it with long-lived cache headers and compression (it compresses well). See [Self-hosting](/guide/self-hosting).

**Warm up early.** `engine.warmup()` boots the worker and compiles PDFium before the first document opens, for example when the user hovers a "View" button.

## Measuring

The repository's `bench/` folder has a Node engine benchmark and a Chromium stress test that scrolls large generated documents with real wheel input and records frame times, long tasks, blank pages and memory. See [Benchmarks](/guide/benchmarks).
