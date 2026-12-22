# Self-hosting the wasm / CSP

The engine has three files besides your JavaScript:

| File | Size | What it is |
| :-- | :-- | :-- |
| `embedpdf.wasm` | ~7.9 MB (3.2 MB gzip) | PDFium compiled to WebAssembly |
| `embedpdf-worker.js` | small | The engine's Web Worker |
| `encoder-worker.js` | small | The image-encoder worker pool (thumbnails, image export) |

## Default: your bundler emits them

The engine references its files with `new URL('…', import.meta.url)`. Vite, Next.js, webpack 5, Rspack, Parcel and Turbopack copy them into your build output and rewrite the URLs, so they are served **from your own origin**, versioned with your app. Nothing loads from a CDN, and `worker-src 'self'` covers the workers. This is what the registry items and this documentation site's [playground](/playground) do — even under a sub-path such as `/bm-pdf-view/`, because the URLs are relative to the emitted chunk.

## Serving the files yourself

Copy the files from the package and point the engine at them:

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine({
  wasmUrl: '/pdf/embedpdf.wasm', // or assetsUrl: '/pdf/' (embedpdf.wasm is appended)
  worker: '/pdf/embedpdf-worker.js',
  encoderWorker: '/pdf/encoder-worker.js', // or false: encode on the main thread
});
```

With the full viewer, pass the same options as its `engine` prop:

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';

const engine = { assetsUrl: '/pdf/', worker: '/pdf/embedpdf-worker.js' };

export function App() {
  return <PDFViewer src="/report.pdf" engine={engine} style={{ height: '100vh' }} />;
}
```

## Caching and compression {#caching}

`embedpdf.wasm` is most of what a first visit downloads (7.9 MB raw, 3.2 MB gzip, 2.5 MB brotli), so how you serve it decides the cold start more than anything else:

- **`Content-Type: application/wasm`.** The engine compiles the wasm while it downloads (streaming compilation); with another type it waits for the whole file.
- **Compression.** Serve it brotli (or gzip) compressed; precompress at build time if your server supports it.
- **Long-lived caching on a versioned URL.** Bundlers put a content hash in the file name, so the file never changes under its URL: `Cache-Control: public, max-age=31536000, immutable`. If you copy the files yourself under a fixed name, put the package version in the path (`/pdf/0.5.0/embedpdf.wasm`) and cache it the same way.
- **Same origin, same URL every time.** Chromium keeps the compiled machine code of a wasm module in its code cache, keyed by the URL it was fetched from, once the module has been used for a while. On the next visit the engine skips both the download (HTTP cache) and most of the compilation (code cache). A URL that changes per visit (a cache-busting query string, a fresh `blob:` URL) or a response that is not cacheable loses both.

The page fetches and compiles the wasm and hands the compiled module to the engine's worker, so the download starts with the worker script instead of after it. Where the page cannot compile WebAssembly (a CSP without `'wasm-unsafe-eval'` for the page, or the wasm on another origin without CORS), the worker fetches and compiles it itself, as before.

## Content-Security-Policy

A strict policy that works with self-hosted files:

```http
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'wasm-unsafe-eval';
  worker-src 'self';
  connect-src 'self';
  img-src 'self' blob: data:;
  style-src 'self' 'unsafe-inline'
```

- `'wasm-unsafe-eval'` lets the page compile WebAssembly (no `'unsafe-eval'` needed). Without it the page cannot compile the wasm and leaves it to the worker, which needs it in the worker script's own policy.
- `connect-src 'self'` covers the page's fetch of `embedpdf.wasm`; if the wasm is on another origin, list it (and serve it with CORS).
- `worker-src 'self'` allows the workers when they come from your origin. If the scripts are served from another origin (a CDN), the engine starts the workers from `blob:` URLs instead, which then needs `worker-src blob:`.
- `connect-src` must also allow wherever your PDFs come from.
- `img-src blob:` is for the page pictures; `style-src 'unsafe-inline'` for the positioned page layers.
- Under `require-trusted-types-for 'script'`, the engine creates its worker URLs through a Trusted Types policy.

## Fonts

PDFs that don't embed their fonts fall back to the 14 standard fonts. The engine bundles Hebrew and Arabic fallbacks, off by default: `localEngine({ defaultFallbackFonts: true })` loads them at boot (lazy chunks of your build, 415 KB raw, 186 KB brotli). Turn them on if your documents have Hebrew or Arabic text without embedded fonts, or your users type it into new annotations or form fields; without them those glyphs are missing. For CJK text without embedded fonts, register a fallback font you host:

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine({
  fallbackFonts: [{ key: 'noto-sans-cjk', familyName: 'Noto Sans CJK', url: '/fonts/NotoSansCJK-Regular.otf' }],
});
```
