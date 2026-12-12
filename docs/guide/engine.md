# Engine

The engine opens, renders, searches, edits and saves PDF files. bm-pdf-view's engine is **PDFium compiled to WebAssembly**, run in a **Web Worker** in the browser (and in the calling thread on Node). Everything above it — the kernel, the plugins, the React UI — speaks one typed contract (`bm-pdf-view/engine-core`), so nothing else knows where PDFium runs.

## Creating one

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine();
```

`localEngine()` is synchronous and allocates nothing: no worker and no WebAssembly until the first operation (or `engine.warmup()`). It is safe to create at module scope, even in code that also runs on a server.

The React items share one engine for the whole app: `sharedEngine()` from the `pdf-engine` item, which `<PdfDocument>` uses unless you pass `engine`.

## Using it directly

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine();
const bytes = new Uint8Array(await (await fetch('/report.pdf')).arrayBuffer());
const document = await engine.open({ kind: 'bytes', id: 'report', bytes });

const pages = await document.pages.list(); // sizes and rotation of every page
const metadata = await document.metadata.get(); // title, author, ...
```

A document handle groups the engine's services: `pages`, `render`, `search`, `metadata`, `annotations`, `forms`, `outline`, `attachments`, `signatures`, `redaction`, `security`, ... The viewer's plugins are built on them; you rarely call them yourself in a viewer.

## Options

`localEngine(options)` takes plain data, so self-hosting stays declarative:

| Option | What it does |
| :-- | :-- |
| `wasmUrl` / `assetsUrl` / `wasmBinary` | Where `embedpdf.wasm` comes from: an exact URL, a folder, or bytes you already have. Default: the file your bundler emitted. |
| `worker` | The engine worker: a same-origin URL to a copied `embedpdf-worker.js`, or `() => new Worker(...)`. |
| `encoderWorker` | The image-encoder worker (thumbnails, image export): a URL, or `false` to encode on the main thread. |
| `fallbackFonts` | Fonts that fill in missing glyphs (a CJK font, for example). |
| `defaultFallbackFonts` | `true` loads the bundled Hebrew and Arabic fallback fonts (186 KB brotli) at boot. Default `false`: turn it on if your documents have Hebrew or Arabic text without embedded fonts, or users type it into annotations or form fields. |
| `concurrency` | Jobs kept sent ahead of the worker (default 2). |

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine({
  fallbackFonts: [{ key: 'droid-sans-fallback', familyName: 'Droid Sans Fallback', url: '/fonts/DroidSansFallbackFull.ttf' }],
});
```

See [Self-hosting the wasm / CSP](/guide/self-hosting) for strict deployments.

## Lifetime

The engine is yours: call `engine.destroy()` when you are done with it. A module-scope engine that backs the whole app usually lives as long as the page. When you hand `<Viewer>` (or `<PdfDocument>`) a factory instead of an instance — `engine={() => localEngine()}` — the viewer creates it on mount and destroys it on unmount.
