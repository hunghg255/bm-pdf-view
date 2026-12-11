# Migration from EmbedPDF

bm-pdf-view is a fork of [EmbedPDF](https://github.com/embedpdf/embed-pdf-viewer) (Apache-2.0). The engine, the kernel and the plugins keep EmbedPDF's design and most of its API; what changes is the packaging and the scope.

## At a glance

| | EmbedPDF | bm-pdf-view |
| :-- | :-- | :-- |
| npm | many `@embedpdf/*` packages | **one** package, `bm-pdf-view`, with a subpath per part |
| Frameworks | React, Preact, Vue, Svelte, vanilla | **React only** (the framework-free core stays usable directly) |
| UI distribution | npm packages | a **shadcn registry**: the source is copied into your app |
| Module format | ESM and CommonJS | **ESM only** |
| Engine | PDFium wasm (+ other runtimes) | PDFium WebAssembly in a Web Worker |
| Toolchain | — | TypeScript 7, tsdown, Rolldown, Vite 8 |

## 1. Imports: one package, subpaths

Every former scoped package is a subpath of `bm-pdf-view`:

| Before | After |
| :-- | :-- |
| `@embedpdf/core` | `bm-pdf-view/core` |
| `@embedpdf/engines` / the PDFium engine | `bm-pdf-view/engine` (`localEngine()`) |
| `@embedpdf/plugin-<name>` | `bm-pdf-view/plugin-<name>` |
| `@embedpdf/models` and other shared types | `bm-pdf-view/core`, `bm-pdf-view/engine-core`, `bm-pdf-view/core-<name>` |

```sh
npm uninstall @embedpdf/core @embedpdf/engines @embedpdf/plugin-render # ...every @embedpdf package
npm install bm-pdf-view
```

A search-and-replace from `@embedpdf/` to `bm-pdf-view/` covers most imports; check the [entry points](/reference/entry-points) for the exact names. The plugin API follows EmbedPDF's; where the fork reorganized features the names differ — for example `stagePlugin()` covers layout, scrolling, zoom, spreads and page navigation.

## 2. React components: from npm to the registry

The React adapter and the viewer UI are no longer installed from npm. Add them with the shadcn CLI, which copies the source into your app:

```sh
# the complete viewer (replaces the npm viewer package)
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer.json
# or the headless React layer, one item per feature
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-react.json
```

Then import from your own aliases:

```tsx
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';
import { Stage, useStage } from '@/components/bm-pdf-view/react/stage';
```

The headless items (`pdf-provider`, `pdf-stage`, `pdf-render`, `pdf-search`, ...) are the former React adapter split by feature; `pdf-react` adds all of them at once. You need shadcn set up (`components.json`) and Tailwind CSS v4 for the styled items.

## 3. Other frameworks

Vue, Svelte and Preact adapters are not part of this fork. The framework-free core (`bm-pdf-view/core` and the plugins) works anywhere; the full viewer also exists as a framework-free custom element in the repository (`<embedpdf-viewer>`, used by the [playground](/playground)).

## 4. ESM only

There is no CommonJS build. Use `import`, a bundler that understands ESM, and `"type": "module"` (or `.mjs`) in Node scripts. Node 22+ is the supported runtime for tooling.

## 5. The engine's files

The WebAssembly and worker files are emitted by your bundler from `new URL(…, import.meta.url)`, with no CDN by default. If you used a CDN wasm URL before, either drop it (the default now works offline) or self-host — see [Self-hosting](/guide/self-hosting).
