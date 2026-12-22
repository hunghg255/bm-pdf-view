# Benchmarks

Measured on 2026-12-12 with the harness in [`bench/`](https://github.com/hunghg255/bm-pdf-view/tree/main/bench), comparing bm-pdf-view with upstream EmbedPDF (built from the fork point) on the same machine. The full results, round by round and step by step, are in [`bench/RESULTS.md`](https://github.com/hunghg255/bm-pdf-view/blob/main/bench/RESULTS.md).

::: tip Measure your own computer
These numbers come from a virtual machine without a GPU. The [Device benchmark](./device-benchmark) runs the same scenario with the same metrics on any computer, in the browser, with one button, and gives back results to paste to us.
:::

## Machine and method

- A 4-core x86-64 VM (Intel Xeon, 2.1 GHz), 16 GB RAM, Linux, possibly shared with other work.
- Node 22; headless Chromium 153 (Playwright 1.63), no GPU, 1280 x 900 viewport, device pixel ratio 1.
- Every number is the median of 3 runs. Runs of the two builds alternate (upstream, bm-pdf-view, upstream, ...), so load on the machine hits both alike. Each browser run starts a fresh browser.
- Numbers from different machines are not comparable: compare the columns of one table.

## Viewer (Chromium)

`pnpm bench:browser` loads the real viewer and drives it with real wheel input. Each run waits for page 1, then:

1. scrolls at 3,000 px/s for 6 s, waits 1.5 s;
2. scrolls at 15,000 px/s for 6 s (**fast scroll**);
3. zooms in 5 Ctrl+wheel steps, scrolls the zoomed pages, zooms out 5 steps;
4. scrolls back to the top at 15,000 px/s.

It records frame times (`requestAnimationFrame`), the longest frame work (`long-animation-frame`), which visible pages are still blank (sampled every frame), how long a page takes to show its picture after it enters the view, and memory (RSS of every Chromium process every 500 ms, and the page's JS heap).

| Document | Metric | bm-pdf-view | EmbedPDF |
| :-- | :-- | --: | --: |
| scans-1000.pdf | time to first page (ms) | 1913 | 1634 |
| scans-1000.pdf | fast scroll: blank visible pages (%) | 0.0 | 73.3 |
| scans-1000.pdf | fast scroll: frames > 16.7 ms (%) | 0.1 | 1.4 |
| scans-1000.pdf | fast scroll: p99 frame (ms) | 16.8 | 33.3 |
| scans-1000.pdf | fast scroll: longest frame work (ms) | 0.0 | 72.3 |
| scans-1000.pdf | zoom in: frames > 16.7 ms (%) | 0.0 | 1.7 |
| scans-1000.pdf | zoom in: p99 frame (ms) | 16.8 | 33.3 |
| scans-1000.pdf | zoom out: frames > 16.7 ms (%) | 0.0 | 2.7 |
| scans-1000.pdf | zoom out: p99 frame (ms) | 16.8 | 33.4 |
| scans-1000.pdf | scroll back: page paint p95 (ms) | 77.5 | 205.2 |
| scans-1000.pdf | RSS peak (MB) | 2317 | 2047 |
| scans-1000.pdf | RSS after GC (MB) | 1710 | 1839 |
| scans-1000.pdf | JS heap peak (MB) | 285 | 315 |
| report-500.pdf | time to first page (ms) | 691 | 746 |
| report-500.pdf | fast scroll: blank visible pages (%) | 0.0 | 56.1 |
| report-500.pdf | fast scroll: frames > 16.7 ms (%) | 0.4 | 2.6 |
| report-500.pdf | fast scroll: p99 frame (ms) | 16.8 | 33.4 |
| report-500.pdf | fast scroll: longest frame work (ms) | 0.0 | 64.1 |
| report-500.pdf | zoom in: frames > 16.7 ms (%) | 0.0 | 1.7 |
| report-500.pdf | zoom in: p99 frame (ms) | 16.8 | 33.3 |
| report-500.pdf | zoom out: frames > 16.7 ms (%) | 1.9 | 2.7 |
| report-500.pdf | zoom out: p99 frame (ms) | 33.4 | 33.4 |
| report-500.pdf | scroll back: page paint p95 (ms) | 68.6 | 138.5 |
| report-500.pdf | RSS peak (MB) | 1847 | 2139 |
| report-500.pdf | RSS after GC (MB) | 1059 | 1931 |
| report-500.pdf | JS heap peak (MB) | 201 | 702 |
| mixed.pdf | time to first page (ms) | 726 | 709 |
| mixed.pdf | fast scroll: blank visible pages (%) | 1.3 | 34.0 |
| mixed.pdf | fast scroll: frames > 16.7 ms (%) | 0.0 | 0.4 |
| mixed.pdf | fast scroll: p99 frame (ms) | 16.8 | 16.8 |
| mixed.pdf | fast scroll: longest frame work (ms) | 0.0 | 55.5 |
| mixed.pdf | zoom in: frames > 16.7 ms (%) | 0.0 | 0.0 |
| mixed.pdf | zoom in: p99 frame (ms) | 16.8 | 16.8 |
| mixed.pdf | zoom out: frames > 16.7 ms (%) | 0.0 | 0.5 |
| mixed.pdf | zoom out: p99 frame (ms) | 16.8 | 16.8 |
| mixed.pdf | scroll back: page paint p95 (ms) | 72.3 | 106.0 |
| mixed.pdf | RSS peak (MB) | 1328 | 1719 |
| mixed.pdf | RSS after GC (MB) | 1041 | 1590 |
| mixed.pdf | JS heap peak (MB) | 95 | 284 |
| colour-scans-1000.pdf | time to first page (ms) | 2437 | 2101 |
| colour-scans-1000.pdf | fast scroll: blank visible pages (%) | 0.3 | 89.2 |
| colour-scans-1000.pdf | fast scroll: frames > 16.7 ms (%) | 0.0 | 1.3 |
| colour-scans-1000.pdf | fast scroll: p99 frame (ms) | 16.8 | 33.3 |
| colour-scans-1000.pdf | fast scroll: longest frame work (ms) | 0.0 | 71.4 |
| colour-scans-1000.pdf | zoom in: frames > 16.7 ms (%) | 0.0 | 0.6 |
| colour-scans-1000.pdf | zoom in: p99 frame (ms) | 16.8 | 16.8 |
| colour-scans-1000.pdf | zoom out: frames > 16.7 ms (%) | 0.0 | 3.3 |
| colour-scans-1000.pdf | zoom out: p99 frame (ms) | 16.8 | 33.3 |
| colour-scans-1000.pdf | scroll back: page paint p95 (ms) | 114.6 | 426.8 |
| colour-scans-1000.pdf | RSS peak (MB) | 2886 | 2084 |
| colour-scans-1000.pdf | RSS after GC (MB) | 1903 | 1963 |
| colour-scans-1000.pdf | JS heap peak (MB) | 366 | 401 |

- **Scrolling:** no blank pages and no long frames while fast-scrolling, where upstream shows blank pages in 34-89% of samples.
- **Memory:** 35-45% less RSS after GC on text and mixed documents. On the scan files (274 MB and 361 MB) the peak is higher (a second PDFium worker and the shared copy of the file); after GC it is lower.
- **Zoom:** 0-2% of zoom frames take longer than 16.7 ms, against 1-3% for upstream; p99 is 16.8 ms everywhere except zooming out of report-500. While the zoom moves, page layers keep their scale and are stretched, then redrawn once when it stops.
- **Colour scans:** a colour scan page costs PDFium about 1.6 times a grey one. On an idle machine fast scroll shows 0.3% blank pages; under other load the number climbs steeply (3-70% in runs taken while a PDFium build ran alongside).

```sh
pnpm build
pnpm bench:fixtures
pnpm bench:browser -- --impl both --pdf scans-1000.pdf,report-500.pdf,mixed.pdf,colour-scans-1000.pdf --runs 3
```

### Memory {#memory}

Measured on 2026-12-22 against 0.5.0, median of 3 interleaved runs, in MB over every Chromium process (an empty page is 385 RSS, 166 PSS). RSS is from the scenario above; PSS, which counts shared pages once, is from `bench/browser/memory.mjs` after 20 s without input. The table above is from the older round and was not measured again.

| Document | 0.5.0: RSS peak / after GC | now: RSS peak / after GC | 0.5.0: idle PSS | now: idle PSS |
|---|--:|--:|--:|--:|
| scans-1000.pdf | 1997 / 1686 | 1563 / 1367 | 1093 | 814 |
| report-500.pdf | 1618 / 1001 | 1273 / 947 | 562 | 508 |
| mixed.pdf | 1380 / 1038 | 1221 / 1010 | 565 | 535 |
| colour-scans-1000.pdf | 2318 / 1885 | 1717 / 1432 | 1290 | 930 |

The drawn pages, text, search results and saved files are byte for byte the same. The gain is largest on scans, where the file itself was in memory several times; on `mixed.pdf` it is small.

## Engine (Node)

`pnpm bench` runs engine scenarios through the public engine API in Node. Each engine runs PDFium in the calling thread with its own runtime package (upstream: the stock 3.6.0 WebAssembly; bm-pdf-view: the optimized build from `native/pdfium`), so this measures the engine layer and the WebAssembly together. Median (min) of 3 runs, implementations alternating.

| Scenario | bm-pdf-view (ms) | EmbedPDF (ms) | Speedup |
| :-- | --: | --: | --: |
| Open + list pages (report-500, 13 MB) \* | 101 (83) | 102 (86) | 1.01x |
| Open + list pages (scans-1000, 274 MB) \* | 688 (649) | 667 (636) | 0.97x |
| Time to first page (open + page 1 as PNG) \* | 149 (117) | 145 (126) | 0.97x |
| Render 100 text pages (raw, 640 px) | 956 (902) | 1281 (1130) | 1.34x |
| Render 50 scanned pages (raw, 640 px) | 1017 (962) | 1419 (1418) | 1.39x |
| Render 50 text pages as PNG (640 px) \* | 1733 (1599) | 1786 (1695) | 1.03x |
| Re-render 20 pages after zoom 640 to 1280 | 371 (359) | 557 (525) | 1.50x |
| Revisit 20 scanned pages | 141 (138) | 285 (279) | 2.02x |
| 100 thumbnails (text) | 1846 (1834) | 1856 (1808) | 1.01x |
| Search all 500 pages | 5856 (5752) | 5720 (5584) | 0.98x |

\* Measured again in round 3 with 14 runs per build (two interleaved sets of 7). Round 2 had these rows about 10% slower; that was noise in 3-run medians on a shared machine. Opening is mostly booting the WebAssembly runtime (about 45 ms for both; bm-pdf-view's wasm is 6.5% larger) and copying the file's bytes. PNG output is mostly the JavaScript PNG encoder, which is the same code in both. The remaining 0-4% on open is within the spread.

```sh
pnpm build
pnpm bench:fixtures          # python3 bench/fixtures/gen.py (Pillow, numpy, reportlab)
UPSTREAM_ROOT=/path/to/embedpdf pnpm bench -- --runs 3
```

## Bundle size

`node bench/size/size.mjs` builds four apps with Vite 8 (production, default settings) against the `bm-pdf-view` package, then loads the first one in Chromium and records what it downloads. Sizes in KB: raw / gzip / brotli.

| App | Entry chunk | All emitted JavaScript |
| :-- | :-- | :-- |
| Engine only (`localEngine`) | 159 / 38 / 34 | 3629 / 1255 / 1088 |
| Minimal viewer (engine, core, render, stage) | 298 / 85 / 75 | 3759 / 1298 / 1125 |
| Viewer with search, selection, annotations and forms | 763 / 237 / 198 | 4202 / 1443 / 1243 |
| Every entry point (`import *` of all of them) | 10050 / 4875 / 4195 | 20078 / 10423 / 9457 |

The package is tree-shakeable (`sideEffects: false`): an app pays only for what it imports. "All emitted JavaScript" includes chunks that load only on demand.

What the browser downloads to show page 1 (engine-only app, an 8-page PDF):

| Download | Raw / gzip / brotli (KB) |
| :-- | :-- |
| `embedpdf.wasm` | 8244 / 3352 / 2513 |
| `embedpdf-worker.js` | 870 / 238 / 195 |
| App entry chunk | 159 / 38 / 34 |
| Small chunks | 11 / 4 / 4 |
| **Total** | **9283 / 3633 / 2745** |

The Hebrew and Arabic fallback fonts (415 / 210 / 186 KB) are no longer downloaded unless you turn them on with `localEngine({ defaultFallbackFonts: true })`; 0.3.0 and earlier loaded them at every boot. The dist also holds two more copies of the worker code (`embedpdf-worker.source`, `inline-transport`), the fallbacks for a worker on another origin and for a browser context without `Worker`; they are never downloaded otherwise. Serve `embedpdf.wasm` compressed (brotli: 2.5 MB) with long-lived cache headers.

```sh
pnpm build
node bench/size/size.mjs     # --pkg <dir> to measure an unpacked npm tarball
```

## Compared with pdf.js

`bench/coldstart/coldstart.mjs` measures the time from navigation to page 1's pixels on screen for four apps built with Vite (production) and served over HTTP with brotli: **pdf.js** (`pdfjs-dist` 6.5, `getDocument` + one canvas, its standard worker), the **pdf.js viewer** (its `PDFViewer` component), bm-pdf-view's **engine** alone (`localEngine()`, page 1 as a bitmap on a canvas) and bm-pdf-view's **full viewer** (the registry's `pdf-viewer`). Each run uses a new browser profile: a **first visit** with nothing cached, then a **repeat visit** in a new tab (HTTP cache and V8's code cache warm; the PDF itself is never cached). The throttled links share their bandwidth among all requests and add 2 ms of round-trip time. Median of 3 runs, apps interleaved. `sample.pdf` is an 8-page, 862 KB document with a form; `report-500.pdf` is 500 pages, 13 MB.

Milliseconds to page 1, first visit / repeat visit:

| Network | Document | pdf.js | pdf.js viewer | bm-pdf-view engine | bm-pdf-view viewer |
| :-- | :-- | --: | --: | --: | --: |
| localhost | sample.pdf | 223 / 168 | 259 / 227 | 319 / 233 | 565 / 477 |
| localhost | report-500.pdf | 175 / 177 | 259 / 250 | 342 / 292 | 541 / 463 |
| 100 Mbit/s | sample.pdf | 315 / 243 | 292 / 295 | 597 / 329 | 880 / 568 |
| 100 Mbit/s | report-500.pdf | 207 / 157 | 316 / 266 | 1704 / 1467 | 1866 / 1535 |
| 20 Mbit/s | sample.pdf | 711 / 529 | 777 / 562 | 1715 / 579 | 2113 / 713 |
| 20 Mbit/s | report-500.pdf | 416 / 254 | 492 / 318 | 6749 / 5633 | 7007 / 5747 |

What a first visit downloads besides the PDF (brotli): pdf.js about 410 KB, bm-pdf-view's engine about 2,740 KB, of which `embedpdf.wasm` is 2,513 KB.

**pdf.js starts faster, and much faster on large documents over a network.** It is a smaller download, and it loads PDFs with HTTP range requests: on `report-500.pdf` it fetched about 4.6 MB of the 13 MB before showing page 1. bm-pdf-view downloads the whole file before opening it, so a large document over a slow link is bounded by the download (13 MB at 20 Mbit/s is over 5 s). On a repeat visit bm-pdf-view's boot shrinks to 115-155 ms (the wasm comes from the HTTP cache and its machine code from V8's code cache); on the small document the engine is then 50-90 ms behind pdf.js.

**Boot the engine once per session.** A document opened on an engine that is already running pays no boot. Second document opened in the same page (ms from the open to page 1, localhost):

| Document | pdf.js | pdf.js viewer | bm-pdf-view engine | bm-pdf-view viewer |
| :-- | --: | --: | --: | --: |
| sample.pdf | 141 | 155 | 54 | 178 |
| report-500.pdf | 125 | 146 | 105 | 161 |

The viewer here remounts on the app's shared engine; see [Start the engine early](./performance#start-early).

Where the engine's first visit goes (localhost, `sample.pdf`, ms after navigation): the boot starts at 36 and the worker script and the wasm download in parallel (until about 145), compile finishes 22 ms after the download, instantiation takes 13 ms and PDFium's start 22 ms; the engine is up at 197, the document is open at 238 and page 1 is on screen at 315. At 20 Mbit/s the wasm download alone is 1.1 s. The full viewer starts the boot about 55 ms later (its larger script runs first), and needs about 250 ms from the engine being up to page 1, against 120 ms for the engine app: mounting the viewer and the per-document reads (forms, fonts) it does before its first page picture.

**Where bm-pdf-view wins: scrolling large documents.** The two scroll phases of the viewer test above (`--quick`), the pdf.js viewer against bm-pdf-view's viewer, documents served from localhost:

| Document | Viewer | Time to page 1 | Fast scroll fps | Frame p95 | Frames over 16.7 ms | Peak RSS |
| :-- | :-- | --: | --: | --: | --: | --: |
| report-500.pdf | pdf.js viewer | 265 ms | 48.4 | 33.4 ms | 21.2% | 1436 MB |
| report-500.pdf | bm-pdf-view | 525 ms | 60.0 | 16.7 ms | 0.0% | 1520 MB |
| scans-1000.pdf | pdf.js viewer | 1295 ms | 51.6 | 33.4 ms | 16.3% | 2127 MB |
| scans-1000.pdf | bm-pdf-view | 1621 ms | 60.0 | 16.7 ms | 0.0% | 2011 MB |

In fast scrolling pdf.js dropped about one frame in five; bm-pdf-view, which renders in workers and hands finished bitmaps to the page, kept the display rate. Neither showed blank pages in view at these speeds (sampled every frame; pdf.js counts as painted once its canvas is shown, which can be a partial render). The pdf.js viewer here has default settings and no zoom gesture of its own, so the zoom phases are not compared.

```sh
pnpm build
node bench/coldstart/coldstart.mjs --runs 3 --rtt 2,2     # sample.pdf and report-500.pdf; localhost, 100 and 20 Mbit/s
node bench/coldstart/coldstart.mjs --runs 3 --query 'warmup&shared&again'   # boot at app start; second open
node bench/browser/stress.mjs --impl pdfjs,ours --pdf report-500.pdf --quick
```

## Scaling with document size

An audit of every layer looked for work that grows faster than the document: per-frame or per-event scans over all pages, annotations or fields, O(n²) loops, and unbounded copies. Each fix was measured before and after at scale and kept only if results were identical. Selected results (full table and the `BIGO=1` micro-benchmarks: `bench/RESULTS.md`, "Algorithmic audit"):

| Case | Before | After |
|---|--:|--:|
| Engine: 8,000 queued reads (enqueue + drain) | 24 s | 0.09 s |
| Engine: text of 10,000 pages at once | 44.6 s | 15.1 s |
| Engine: second search over 2,500 pages | 4.1 s | 0.02 s |
| Engine: page list of a 10,000-page document | 804 ms | 175 ms |
| Engine: signature analysis, 8,000 form fields | 7.9 s | 0.15 s |
| Delete 1,000 of 20,000 annotations | 12.5 s | 23 ms |
| Every page's annotation list after a hover (20,000 annotations, 10,000 pages) | 21 s | 2.5 ms |
| Mount 10,000 pages with 40,000 form widgets | 5.6 s | 24 ms |
| Text selection across 30 long pages, per pointer move | 27.7 ms | 0.86 ms |
| Open the comments panel, 20,000 comments | 69 s | 0.2 s |
| Search 10,000 pages: main-thread time blocked | 22.6 s | 0 |
| Outline reading position, 10,000 bookmarks | 1.65 s | 3 ms |

Already linear or better and unchanged: the visible-page query (binary search over prefix sums), layout (memoized, not per frame), page transfer between worker and page (transferred, not copied). Fast scroll and zoom hold 60 fps at 10,000 pages.

Still super-linear, in PDFium itself (needs a native change): `CPDF_Document::GetPageIndex` walks the page tree, so deleting or moving a page in a 10,000-page document takes seconds; and documents with thousands of form fields rebuild the form and signature models after every write.

## Fixtures

`bench/fixtures/gen.py` generates the documents (into the git-ignored `bench/out/fixtures`):

- `scans-<N>.pdf`: N pages of scanned-style JPEG images, each page with its own image (`scans-1000.pdf`: 274 MB).
- `colour-scans-<N>.pdf`: N pages of A4 colour scans at 200 dpi, the output of a colour office scanner; each page costs PDFium about 1.6 times a grey scan (`colour-scans-1000.pdf`: 361 MB). `--only colour` builds just this one.
- `report-<N>.pdf`: N pages of text, tables and charts (`report-500.pdf`: 13 MB).
- `mixed.pdf`: 120 pages mixing A0 vector drawings, A3 colour scans and Letter text pages (9 MB).
