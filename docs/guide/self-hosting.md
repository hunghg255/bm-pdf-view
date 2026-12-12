# Self-hosting the wasm / CSP

The engine has three files besides your JavaScript:

| File | Size | What it is |
| :-- | :-- | :-- |
| `embedpdf.wasm` | ~8.4 MB (3.4 MB gzip) | PDFium compiled to WebAssembly |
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

Serve `embedpdf.wasm` with `Content-Type: application/wasm` (needed for streaming compilation) and long cache headers; it compresses to a fraction of its size with gzip or brotli.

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

- `'wasm-unsafe-eval'` lets the page compile WebAssembly (no `'unsafe-eval'` needed).
- `worker-src 'self'` allows the workers when they come from your origin. If the scripts are served from another origin (a CDN), the engine starts the workers from `blob:` URLs instead, which then needs `worker-src blob:`.
- `connect-src` must also allow wherever your PDFs come from.
- `img-src blob:` is for the page pictures; `style-src 'unsafe-inline'` for the positioned page layers.
- Under `require-trusted-types-for 'script'`, the engine creates its worker URLs through a Trusted Types policy.

## Fonts

PDFs that don't embed their fonts fall back to the 14 standard fonts, and the engine bundles Hebrew and Arabic fallbacks (`defaultFallbackFonts`, lazy chunks of about 320 KB). For CJK text without embedded fonts, register a fallback font you host:

```ts
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine({
  fallbackFonts: [{ key: 'noto-sans-cjk', familyName: 'Noto Sans CJK', url: '/fonts/NotoSansCJK-Regular.otf' }],
});
```
