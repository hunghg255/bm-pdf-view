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
| Engine only (`localEngine`) | 157 / 38 / 33 | 3625 / 1253 / 1086 |
| Minimal viewer (engine, core, render, stage) | 296 / 85 / 74 | 3755 / 1297 / 1124 |
| Viewer with search, selection, annotations and forms | 761 / 236 / 197 | 4198 / 1442 / 1242 |
| Every entry point (`import *` of all of them) | 10042 / 4870 / 4190 | 20064 / 10415 / 9449 |

The package is tree-shakeable (`sideEffects: false`): an app pays only for what it imports. "All emitted JavaScript" includes chunks that load only on demand.

What the browser downloads to show page 1 (engine-only app, an 8-page PDF; page 1 was on screen 513 ms after navigation):

| Download | Raw / gzip / brotli (KB) |
| :-- | :-- |
| `embedpdf.wasm` | 8239 / 3349 / 2511 |
| `embedpdf-worker.js` | 869 / 238 / 195 |
| Arabic and Hebrew fallback fonts (4 files) | 415 / 210 / 186 |
| App entry chunk | 157 / 38 / 33 |
| Small chunks | 12 / 5 / 4 |
| **Total** | **9691 / 3839 / 2930** |

The fallback fonts load in parallel with the WebAssembly; `localEngine({ defaultFallbackFonts: false })` leaves them out if your documents never need Hebrew or Arabic. Serve `embedpdf.wasm` compressed (brotli: 2.5 MB) with long-lived cache headers.

```sh
pnpm build
node bench/size/size.mjs     # --pkg <dir> to measure an unpacked npm tarball
```

## Fixtures

`bench/fixtures/gen.py` generates the documents (into the git-ignored `bench/out/fixtures`):

- `scans-<N>.pdf`: N pages of scanned-style JPEG images, each page with its own image (`scans-1000.pdf`: 274 MB).
- `colour-scans-<N>.pdf`: N pages of A4 colour scans at 200 dpi, the output of a colour office scanner; each page costs PDFium about 1.6 times a grey scan (`colour-scans-1000.pdf`: 361 MB). `--only colour` builds just this one.
- `report-<N>.pdf`: N pages of text, tables and charts (`report-500.pdf`: 13 MB).
- `mixed.pdf`: 120 pages mixing A0 vector drawings, A3 colour scans and Letter text pages (9 MB).
