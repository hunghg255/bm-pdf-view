# Benchmark results (round 3)

Measured on 2026-12-12. How to reproduce each table is under it; the docs page
[Benchmarks](../docs/guide/benchmarks.md) explains the harnesses.

## Machine and method

- 4-core x86-64 VM (Intel Xeon @ 2.10 GHz), 16 GB RAM, no swap, Linux. The
  machine may be shared, and the container moved to another host during the
  work (see "Round 1, measured again").
- Node 22. Headless Chromium 153 (Playwright 1.63), no GPU, viewport
  1280x900, device pixel ratio 1.
- Builds compared: **upstream** (EmbedPDF at the fork point, built locally),
  **round 1** (this repository before round 2) and **round 2** (`main` after
  the commits listed below: the build of commit f570972; the later
  `minBytes` default does not change these runs, as every fixture is over
  4 MB).
- Each table is the median of 3 runs per build, the builds interleaved run by
  run (upstream, round 2, upstream, ...), each run in a fresh browser.
  Round 1 comes from a run interleaved the same way with upstream an hour
  earlier on the same host; its upstream numbers agree with the later run
  within noise.

## Round 3: zoom, deep zoom, colour scans, open time

Same machine and harness as round 2 below. Builds: **upstream**, **round 2**
(`main` at b96b19b) and **round 3** (`main` after the commits in the next
table). Median of 3 runs per build, the three builds interleaved run by run,
each run in a fresh browser. The bracketed numbers are the three runs, so the
spread is visible; another job (a niced PDFium build) was running on the
machine during part of the work, which is why every comparison was
interleaved.

| document | metric | upstream | round 2 | round 3 |
|---|---|--:|--:|--:|
| scans-1000.pdf | zoom in: frames > 16.7 ms (%) | 1.7 [1.7 0.6 4.0] | 5.2 [5.2 5.3 1.7] | 0.0 [0.0 0.0 0.0] |
| scans-1000.pdf | zoom out: frames > 16.7 ms (%) | 2.7 [4.6 2.2 2.7] | 4.7 [2.3 5.2 4.7] | 0.0 [0.6 0.0 0.0] |
| scans-1000.pdf | zoom in / out: p99 frame (ms) | 33.3 / 33.4 | 33.4 / 33.4 | 16.8 / 16.8 |
| scans-1000.pdf | fast scroll: blank visible pages (%) | 73.3 | 0.0 | 0.0 |
| scans-1000.pdf | fast scroll: frames > 16.7 ms (%) | 1.4 | 0.0 | 0.1 |
| scans-1000.pdf | fast scroll: p99 frame (ms) | 33.3 | 16.8 | 16.8 |
| scans-1000.pdf | scroll back: page paint p95 (ms) | 205.2 | 84.1 | 77.5 |
| scans-1000.pdf | time to first page (ms) | 1634 | 1863 | 1913 |
| scans-1000.pdf | RSS peak / after GC (MB) | 2047 / 1839 | 2324 / 1713 | 2317 / 1710 |
| scans-1000.pdf | JS heap peak (MB) | 315 | 283 | 285 |
| report-500.pdf | zoom in: frames > 16.7 ms (%) | 1.7 [2.3 1.7 0.6] | 5.2 [7.0 4.1 5.2] | 0.0 [0.0 0.0 0.0] |
| report-500.pdf | zoom out: frames > 16.7 ms (%) | 2.7 [2.8 1.6 2.7] | 8.0 [4.6 8.0 9.4] | 1.9 [1.2 1.9 1.9] |
| report-500.pdf | zoom in / out: p99 frame (ms) | 33.3 / 33.4 | 33.4 / 33.4 | 16.8 / 33.4 |
| report-500.pdf | fast scroll: blank visible pages (%) | 56.1 | 0.0 | 0.0 |
| report-500.pdf | fast scroll: frames > 16.7 ms (%) | 2.6 | 0.4 | 0.4 |
| report-500.pdf | fast scroll: p99 frame (ms) | 33.4 | 16.8 | 16.8 |
| report-500.pdf | scroll back: page paint p95 (ms) | 138.5 | 76.3 | 68.6 |
| report-500.pdf | time to first page (ms) | 746 | 713 | 691 |
| report-500.pdf | RSS peak / after GC (MB) | 2139 / 1931 | 1650 / 1059 | 1847 / 1059 |
| report-500.pdf | JS heap peak (MB) | 702 | 199 | 201 |
| mixed.pdf | zoom in / out: frames > 16.7 ms (%) | 0.0 / 0.5 | 0.0 / 0.0 | 0.0 / 0.0 |
| mixed.pdf | fast scroll: blank visible pages (%) | 34.0 | 1.6 | 1.3 |
| mixed.pdf | fast scroll: p99 frame (ms) | 16.8 | 16.8 | 16.8 |
| mixed.pdf | RSS peak / after GC (MB) | 1719 / 1590 | 1256 / 1066 | 1328 / 1041 |
| mixed.pdf | JS heap peak (MB) | 284 | 96 | 95 |
| colour-scans-1000.pdf | zoom in / out: frames > 16.7 ms (%) | 0.6 / 3.3 | 3.5 / 2.3 | 0.0 / 0.0 |
| colour-scans-1000.pdf | fast scroll: blank visible pages (%) | 89.2 [86.5 89.2 89.2] | 0.6 [1.0 0.2 0.6] | 0.3 [0.3 0.1 1.5] |
| colour-scans-1000.pdf | fast scroll: p99 frame (ms) | 33.3 | 16.8 | 16.8 |
| colour-scans-1000.pdf | scroll back: page paint p95 (ms) | 426.8 | 118.1 | 114.6 |
| colour-scans-1000.pdf | time to first page (ms) | 2101 | 2434 | 2437 |
| colour-scans-1000.pdf | RSS peak / after GC (MB) | 2084 / 1963 | 2891 / 1911 | 2886 / 1903 |

Reproduce with `BENCH_BUILDS=r2=<round-2 build>,r3=<round-3 build> node
bench/browser/stress.mjs --impl upstream,r2,r3 --runs 3 --pdf
scans-1000.pdf,report-500.pdf,mixed.pdf,colour-scans-1000.pdf`.

Zoom frames are now at or below upstream on every document. Fast scroll did
not move. Memory: RSS after GC is equal or lower. Peak RSS is within the
run-to-run spread on scans-1000 and colour-scans, but higher on report-500
(runs 1650 / 1884 / 1464 MB for round 2, 1889 / 1847 / 1646 for round 3) and
mixed (1256 / 1311 / 1244 against 1314 / 1358 / 1328). The peaks happen during
fast scroll, not zoom. This is probably noise but could be a 5-10% rise; it
was not tracked down.

### What changed in round 3

The zoom cost was in Chromium's compositor, not in JavaScript. Traces
(`bench/browser/profile-zoom.mjs`, Chromium tracing through Playwright) of a
3 s zoom on report-500 showed the compositor thread spending 790-960 ms in
`SoftwareRenderer::DoDrawQuad` for round 2, against 80-190 ms for upstream.
Without a GPU, every canvas is a texture layer that viz scales and blends in
software each frame. Mid-zoom, a page was 2-4 generations of tiles over the
base picture, over the page box, all blended. Upstream's `<img>` elements
are rasterized into tiles once, and viz copies those 1:1.

| commit | change | measured effect |
|---|---|---|
| 255c2e9 | Picture and tile canvases are opaque (`bitmaprenderer` with `alpha: false`): no blending, and the compositor culls what they cover | DoDrawQuad in the trace 790-960 -> about 210 ms. Interleaved 2 runs against round 2: scans zoom in 6.5 -> 0.0%, zoom out 6.9 -> 1.1%; report zoom in 22.1 -> 2.9%, zoom out 18.1 -> 9.4% (on a loaded machine) |
| e69fa52 | While the zoom moves, page layers keep their last resting scale and the page box stretches them with CSS `zoom` (a `transform` forced an extra offscreen pass). Layers do not re-render, tiles are not planned, and one redraw happens 150 ms after the zoom stops. The stage exposes `isCameraResting()`; demands carry `settled` | Trace main-thread busy time 1860-1900 -> about 1050 ms, compositor 730-760 -> 470-490 ms. 5 interleaved runs on report: zoom out 2.3 -> 1.9%, zoom in 0.0 both |
| 4f18789 | Annotation and form-field pictures are capped at 8 device pixels per point (600%) | Zooming sample.pdf to 6400%: JS heap peak 2.2 GB -> 33 MB |

**Deep zoom memory.** The device benchmark saw the main-thread heap grow from
about 22 MB to 1.1-1.7 GB when sample.pdf was zoomed to 64x. The cause was the
annotation layer: each page's appearance pictures are whole rasters at the
page scale, and at 64x the engine returned 20-30 pictures of 40-64 MB each
(the engine caps one picture at 16M pixels). The page picture itself was
already tiled. With the cap, appearances beyond 600% are drawn from the
600% raster and stretched. Text in widgets gets softer past 600%, but the
page content under it stays sharp.

**Colour scans.** `python3 bench/fixtures/gen.py --only colour` writes
colour-scans-1000.pdf (361 MB, A4 RGB JPEG at quality 75). In Node a colour
page costs PDFium 32.2 ms at 640 px against 19.6 ms for a grey one (at
160 px: 14.8 against 10.1, so a low-resolution first pass would gain little).
In the viewer, fast scroll was 0.3% blank on a quiet machine (table above).
In earlier runs, while the PDFium build was using the cores, it went from 3%
to 70% blank for both round 2 and round 3. The colour case is limited by
decode throughput, and it degrades with load. Round 3 does not change it.

**Open time.** Round 2 reported open, time to first page and PNG as about 10%
slower than upstream in Node. Measured again with 7 interleaved runs, twice:

| scenario | run A ours / upstream (ms) | run B ours / upstream (ms) |
|---|--:|--:|
| open + list pages (report-500) | 94.5 / 101.8 | 106.6 / 102.1 |
| open + list pages (scans-1000) | 692.6 / 665.0 | 679.4 / 669.8 |
| time to first page | 148.6 / 148.7 | 149.1 / 140.8 |
| 50 text pages as PNG | 1760 / 1802 | 1728 / 1730 |

At the wasm level (`node scripts/pdfium/bench.mjs compare`, 5 rounds) opening
a document takes about 1 ms on both builds, and instantiating the runtime takes
45.5 ms for ours against 43.1 ms. Our wasm is 6.5% larger (8.44 MB against
7.92 MB). Open + list is mostly runtime boot and copying the bytes into the
heap. PNG output is mostly the JavaScript PNG encoder (about 25 ms a page
against about 9.5 ms of rendering), and that code is the same in both. The
10% from round 2 came from 3-run medians on a shared machine. What remains is
0-4% on open (runtime instantiation and the larger wasm), which is within
the spread. Nothing was changed.

### Not done

- The toolbar re-renders on every kernel change. That is cheap at this size
  and did not show in the zoom traces, so it was left alone.
- Colour-scan fast scroll under CPU load (above).
- The possible peak-RSS rise on report-500 and mixed (above).

## Round 2: viewer in Chromium (`bench/browser/stress.mjs`)

Each run opens the real viewer (the snippet build), waits for page 1, then:
scrolls at 3,000 px/s for 6 s, waits 1.5 s, scrolls at 15,000 px/s for 6 s
(fast scroll), zooms in 5 Ctrl+wheel steps, scrolls the zoomed pages, zooms
out 5 steps, and scrolls back up at 15,000 px/s. Frame times come from
`requestAnimationFrame`; "longest frame work" is the longest
`long-animation-frame` entry; blank pages are sampled every frame (a visible
page with no picture yet); page paint is the time from a page entering the
view to its picture; RSS is every Chromium process, sampled every 500 ms;
"after GC" is after a forced garbage collection at the end.
The metric definitions live in `bench/browser/metrics.mjs`, shared with the
docs site's [device benchmark](../docs/guide/device-benchmark.md), which runs
the same scenario in any browser on a real machine.

| document | metric | upstream | round 1 | round 2 |
|---|---|--:|--:|--:|
| scans-1000.pdf | time to first page (ms) | 1638 | 1871 | 1695 |
| scans-1000.pdf | fast scroll: blank visible pages (%) | 71.9 | 62.4 | 0.0 |
| scans-1000.pdf | fast scroll: frames > 16.7 ms (%) | 1.8 | 2.5 | 0.0 |
| scans-1000.pdf | fast scroll: p99 frame (ms) | 33.4 | 66.7 | 16.8 |
| scans-1000.pdf | fast scroll: longest frame work (ms) | 71.9 | 147.4 | 0.0 |
| scans-1000.pdf | zoom in: frames > 16.7 ms (%) | 1.7 | 1.8 | 3.4 |
| scans-1000.pdf | zoom in: p99 frame (ms) | 33.3 | 33.4 | 33.4 |
| scans-1000.pdf | zoom out: frames > 16.7 ms (%) | 2.2 | 2.2 | 5.2 |
| scans-1000.pdf | zoom out: p99 frame (ms) | 50.0 | 100.0 | 33.4 |
| scans-1000.pdf | scroll back: page paint p95 (ms) | 197.3 | 180.7 | 88.7 |
| scans-1000.pdf | RSS peak (MB) | 2044 | 2215 | 2354 |
| scans-1000.pdf | RSS after GC (MB) | 1837 | 1849 | 1712 |
| scans-1000.pdf | JS heap peak (MB) | 321 | 302 | 284 |
| report-500.pdf | time to first page (ms) | 715 | 850 | 692 |
| report-500.pdf | fast scroll: blank visible pages (%) | 52.5 | 40.9 | 0.0 |
| report-500.pdf | fast scroll: frames > 16.7 ms (%) | 1.8 | 1.8 | 0.1 |
| report-500.pdf | fast scroll: p99 frame (ms) | 33.3 | 33.4 | 16.8 |
| report-500.pdf | fast scroll: longest frame work (ms) | 67.9 | 298.1 | 0.0 |
| report-500.pdf | zoom in: frames > 16.7 ms (%) | 1.1 | 1.2 | 6.0 |
| report-500.pdf | zoom in: p99 frame (ms) | 33.3 | 33.3 | 33.4 |
| report-500.pdf | zoom out: frames > 16.7 ms (%) | 1.7 | 4.7 | 5.2 |
| report-500.pdf | zoom out: p99 frame (ms) | 33.4 | 83.3 | 33.4 |
| report-500.pdf | scroll back: page paint p95 (ms) | 146.3 | 84.9 | 70.3 |
| report-500.pdf | RSS peak (MB) | 2148 | 2216 | 1702 |
| report-500.pdf | RSS after GC (MB) | 1930 | 1706 | 1063 |
| report-500.pdf | JS heap peak (MB) | 705 | 768 | 207 |
| mixed.pdf | time to first page (ms) | 763 | 779 | 740 |
| mixed.pdf | fast scroll: blank visible pages (%) | 34.4 | 25.5 | 1.7 |
| mixed.pdf | fast scroll: frames > 16.7 ms (%) | 0.4 | 0.4 | 0.0 |
| mixed.pdf | fast scroll: p99 frame (ms) | 16.8 | 16.8 | 16.8 |
| mixed.pdf | fast scroll: longest frame work (ms) | 63.0 | 153.4 | 0.0 |
| mixed.pdf | zoom in: frames > 16.7 ms (%) | 0.6 | 0.0 | 0.0 |
| mixed.pdf | zoom in: p99 frame (ms) | 16.8 | 16.8 | 16.8 |
| mixed.pdf | zoom out: frames > 16.7 ms (%) | 0.0 | 0.0 | 0.0 |
| mixed.pdf | zoom out: p99 frame (ms) | 16.8 | 16.8 | 16.8 |
| mixed.pdf | scroll back: page paint p95 (ms) | 152.1 | 131.9 | 82.8 |
| mixed.pdf | RSS peak (MB) | 1751 | 1710 | 1285 |
| mixed.pdf | RSS after GC (MB) | 1597 | 1545 | 1061 |
| mixed.pdf | JS heap peak (MB) | 291 | 333 | 92 |

What this says:

- **Scrolling is solved.** Round 2 shows no blank pages while fast-scrolling
  a 1,000-page scan or a 500-page report (upstream: 52-72% of visible page
  samples blank), frames stay at 60 fps (p99 16.8 ms), and no frame does more
  than 50 ms of work.
- **Memory is lower** on text and mixed documents (RSS after GC -35 to -45%,
  JS heap peak -70%). On the 274 MB scan file the peak is higher than
  upstream (+15%): the second PDFium worker has its own wasm heap, and the
  shared copy of the file costs its size once more. After GC it is lower.
- **Zoom is not better than upstream on this host.** p99 is equal (33 ms) or
  better (scans zoom-out: 50 -> 33 ms), but frames over 16.7 ms are 3-6%
  where upstream has 1-2%. What is left in those frames is the viewer's own
  wheel/zoom JavaScript and layout (20-30 ms tasks), not picture work.

### Round 1, measured again

Round 1 reported, for fast scrolling at 15,000 px/s, blank visible pages of
6.0% on report-500 and 47.1% on scans-1000. On today's host the same round-1
build measures 40.9% and 62.4%. The host changed between the two (the
container was restarted on a different machine), and it moved the numbers
of every build: upstream measured 74.7% blank on report-500 in round 1 and
52.5% today. Compare columns of the same table only.

## What changed in round 2, step by step

Each step was measured against the build before it (2 runs, interleaved);
the numbers are in the commit messages.

| commit | change | measured effect |
|---|---|---|
| cea941b | Optimized PDFium runtime (`native/pdfium`, SIMD) with a WebAssembly feature check | page renders 1.3-1.5x faster in Node (table below); scans no longer go blank in the viewer |
| 4aad49c | Pages as `ImageBitmap`s made in the worker, drawn on `<canvas>`; text geometry fetched only for pages that stay on screen | report-500 fast scroll: p99 116.6 -> 33.2 ms, longest frame work 257 -> 53 ms, heap peak 773 -> 106 MB |
| b2923ae | Pool of PDFium render workers sharing the bytes (default `hardwareConcurrency - 2`, 1-3) | scroll-back paint p95 scans 100 -> 69 ms, report 67 -> 50 ms; 3 workers on 4 cores hurt zoom frames, hence the default |
| cd1df80 | Zoom: base pictures re-rendered once the zoom settles (150 ms); kept pictures as placeholders | zoom-out p95 33.3 -> 16.8 ms on both documents |
| dde9be1 | PDFium: JPX images drawn at reduced resolution keep their last column/row | worst edge asymmetry 238 -> 143 (see below) |
| f570972 | Canvases show bitmaps through the `bitmaprenderer` context | report-500 zoom-out frames over 16.7 ms 12.1% -> 5.9%; RSS peak -650 MB |
| (this commit) | Readers start only for documents of 4 MB or more | the 8-page sample downloads the wasm once, not twice |

## Round 2: engine in Node (`pnpm bench`)

`UPSTREAM_ROOT=<upstream checkout> node bench/node/bench.mjs --runs 3`.
Each engine runs PDFium in the calling thread with its own runtime package,
so this measures the engine layer and the wasm together. Median (min) of 3
runs, implementations alternating.

| scenario | round 2 ms | upstream ms | speedup |
|---|--:|--:|--:|
| open + list pages (report-500, 13 MB) | 124 (106) | 111 (94) | 0.89x |
| open + list pages (scans-1000, 274 MB) | 769 (715) | 691 (688) | 0.90x |
| time to first page (open + render page 1 as PNG) | 185 (138) | 168 (163) | 0.91x |
| render 100 text pages, raw, 640 px | 956 (902) | 1281 (1130) | 1.34x |
| render 50 scanned pages, raw, 640 px | 1017 (962) | 1419 (1418) | 1.39x |
| render 50 text pages as PNG, 640 px | 1887 (1757) | 1720 (1710) | 0.91x |
| re-render 20 pages after zoom 640 -> 1280 | 371 (359) | 557 (525) | 1.50x |
| revisit 20 scanned pages (second pass) | 141 (138) | 285 (279) | 2.02x |
| 100 thumbnails (text) | 1846 (1834) | 1856 (1808) | 1.01x |
| search "stress" in 500 pages | 5856 (5752) | 5720 (5584) | 0.98x |

Open, time to first page and PNG output are about 10% slower than upstream
here. Round 3 measured this again with more runs and found it within noise
(see "Open time" above). Renders are 1.3-2x faster.

## Bundle size (`bench/size/size.mjs`)

`node bench/size/size.mjs --pkg <bm-pdf-view package dir>`. Four apps built
with Vite 8 (production, defaults) against the package; sizes in KB as
raw / gzip -9 / brotli -11.

| app | 0.1.0 (npm) entry chunk | round 2 entry chunk | round 2, all emitted JS |
|---|---|---|---|
| engine (`localEngine` only) | 135 / 35 / 31 | 157 / 38 / 33 | 3625 / 1253 / 1086 |
| viewer core (engine + core + render + stage) | 272 / 81 / 71 | 296 / 85 / 74 | 3755 / 1297 / 1124 |
| viewer full (+ search, selection, annotation, form) | 755 / 233 / 196 | 761 / 236 / 197 | 4198 / 1442 / 1242 |
| everything (`import *` of every entry point) | 9365 / 4682 / 4153 | 10042 / 4870 / 4190 | 20064 / 10415 / 9449 |

Tree-shaking works (`sideEffects: false`): an app pays for the entry points
it imports. Round 2 adds 22 KB raw (3 KB gzip) to the engine entry chunk:
the worker pool and the bitmap painting.

What the browser downloads to show page 1 (engine app, `sample.pdf`, 8
pages; page 1 rendered 513 ms after navigation on this machine, 0.1.0: 539 ms):

| download | raw / gzip / brotli (KB) |
|---|---|
| embedpdf.wasm | 8239 / 3349 / 2511 |
| embedpdf-worker.js | 869 / 238 / 195 |
| Arabic fallback fonts (regular + bold) | 347 / 176 / 156 |
| app entry chunk | 157 / 38 / 33 |
| Hebrew fallback fonts (regular + bold) | 68 / 34 / 30 |
| small chunks (font faces, preload helper, encoder worker, wasm URL) | 12 / 5 / 4 |
| **total** | 9691 / 3839 / 2930 |

0.1.0 downloads the same files (total 9660 / 3833 / 2925 KB).

Two kinds of waste remain; neither is fixed in this round:

- **The default fallback fonts load at every boot** (415 KB raw, 210 KB gzip),
  in parallel with the wasm, so they add bytes but not time to page 1. PDFium
  uses them for new text and for page fonts that are not embedded, while
  rendering, synchronously; loading them only when a document needs Hebrew or
  Arabic needs a native hook that asks for them, which is not built.
  `localEngine({ defaultFallbackFonts: false })` leaves them out.
- **Each app's dist holds three copies of the ~870 KB worker code**
  (`embedpdf-worker`, `embedpdf-worker.source`, `inline-transport`). Only
  one is downloaded; the other two are the fallbacks for a worker on
  another origin (a blob: URL from the source) and for no `Worker` at all
  (PDFium in the page). They are dynamic imports, which bundlers always emit.
  Not removing them keeps those fallbacks zero-config; it costs disk space in
  the deploy, not downloads.

## PDFium: JPX edges (`scripts/pdfium/check-jpeg-edges.mjs`)

Framed JPEG 2000 scans (`edge-jpx.pdf`), right edge vs left and bottom vs
top inside each runtime (0-255, 0 = symmetric). Worst over 3 pages at 1x,
0.2x and 0.1x: stock 3.6.0 runtime 238, round 1 runtime 238, round 2 143.
JPEG pages render identically between round 1 and round 2. Details in
[native/pdfium/bm/README.md](../native/pdfium/bm/README.md).
