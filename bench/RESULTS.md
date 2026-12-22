# Benchmark results (round 3)

Measured on 2026-12-12. How to reproduce each table is under it; the docs page
[Benchmarks](../docs/guide/benchmarks.md) explains the harnesses.

## Memory (measured 2026-12-22 against 0.5.0)

Median of 3 runs [the runs], builds interleaved, a fresh browser each. Same kind of machine
as below. RSS and PSS add every Chromium process; an empty page is 385 RSS / 166 PSS.
RSS peak and after GC: `stress.mjs --runs 3`. PSS: `memory.mjs --runs 3`.

| document | metric (MB) | 0.5.0 | now |
|---|---|--:|--:|
| scans-1000.pdf | RSS peak | 1997 [2014 1996 1997] | 1563 [1563 1590 1563] |
| scans-1000.pdf | RSS after GC | 1686 [1686 1679 1757] | 1367 [1369 1367 1359] |
| scans-1000.pdf | PSS idle 20 s | 1093 [1093 1088 1110] | 814 [811 826 814] |
| report-500.pdf | RSS peak | 1618 [1595 1618 1670] | 1273 [1273 1346 1189] |
| report-500.pdf | RSS after GC | 1001 [1001 889 1035] | 947 [947 945 947] |
| report-500.pdf | PSS idle 20 s | 562 [564 562 562] | 508 [508 508 509] |
| mixed.pdf | RSS peak | 1380 | 1221 |
| mixed.pdf | RSS after GC | 1038 | 1010 |
| mixed.pdf | PSS idle 20 s | 565 [569 554 565] | 535 [533 535 535] |
| colour-scans-1000.pdf | RSS peak | 2318 | 1717 |
| colour-scans-1000.pdf | RSS after GC | 1885 | 1432 |
| colour-scans-1000.pdf | PSS idle 20 s | 1290 [1290 1290 1288] | 930 [933 930 930] |

After GC, report-500 is within the spread of the 0.5.0 runs, and mixed gains little. After the
viewer is removed, memory is the same as before (scans) or up to 43 MB lower (report-500).

These runs came before the workers read ahead (up to 2 MB per worker). The RSS runs were repeated
on the final build (`stress.mjs --runs 3`, medians, the numbers on the docs page):

| document | RSS peak: 0.5.0 | now | RSS after GC: 0.5.0 | now |
|---|--:|--:|--:|--:|
| scans-1000.pdf | 2019 | 1571 | 1693 | 1361 |
| report-500.pdf | 1441 | 1211 | 1032 | 947 |
| mixed.pdf | 1352 | 1211 | 1028 | 1005 |
| colour-scans-1000.pdf | 2356 | 1664 | 1884 | 1441 |

In them, blank pages in the fast scroll of colour-scans-1000 were 2.6, 8.1 and 1.4% for 0.5.0 and
0.6, 25.2 and 2.2% now: this file is at the limit of the machine, and single runs vary widely.

Speed: frame times and blank pages in the scroll and zoom phases are within noise. Rendering
through the workers (400 pages at 640 px, 4 in flight, then the same pages backwards; median ms
per page, 14 runs per build for colour, 8 for scans, with read-ahead):

| document | step | 0.5.0 | now |
|---|---|--:|--:|
| colour-scans-1000.pdf | open and first page (ms) | 939 | 641 |
| colour-scans-1000.pdf | first renders | 17.5 | 17.5 |
| colour-scans-1000.pdf | renders again | 15.7 | 16.6 |
| scans-1000.pdf | open and first page (ms) | 784 | 575 |
| scans-1000.pdf | first renders | 11.9 | 11.5 |
| scans-1000.pdf | renders again | 10.6 | 10.3 |

Drawing a colour scan again may cost 3-5% more: its stream is read from the file each time, where
0.5.0 kept a copy of every stream it had read. The runs overlap (14.7-16.9 and 13.9-17.6).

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

## Algorithmic audit — engine

Hot paths in `packages/engine/{core,services,main}` checked for work that grows
faster than the job needs. Each fix was measured against the previous main in
an interleaved run on generated documents (2,500 and 10,000 text pages; 1,000
pages with 10 annotations and 8 form fields each), and every scenario produced
the same result hash before and after. Medians where a scenario ran 2–3 times; the
machine was shared, so treat small differences as noise.

| Where | Before → after | Measured |
| --- | --- | --- |
| `WorkerQueue` picking the next job (`main/src/worker/WorkerQueue.ts`) | O(Q) scan per send, ranks recomputed each time → heap, ranks only when working sets change: O(log Q) | 8,000 queued reads: enqueue + drain 8.8 s + 15.0 s → 0.06 s + 0.03 s; mixed reads, writes, aborts 14.0 s + 18.1 s → 6.9 s + 2.5 s; text of 10,000 pages via `Promise.all` 44.6 s → 15.1 s |
| `PageResidency` choosing a page to close (`services/.../PageResidency.ts`) | O(R) scan on every acquire/release → LRU order kept in a set, O(1) typical | 8,000 resident pages: 21.9 s → 0.11 s (micro); 500: 120 → 20 ms |
| `DocumentSession.allRecords()` sorted per call; `visibleBoxReader` built a map of all pages per job | O(N log N) per job → cached once per registry, O(1) lookup | 200 geometry reads on a 10,000-page document 1.38 s → 0.86 s (no longer depends on page count) |
| Search corpus cache (`services/.../pageCorpusCache.ts`, `SearchReader.ts`) | 512-page cap: a second search over 2,500 pages re-read every page; matched pages opened their text twice | 64 MiB byte budget, geometry read from the same text page: first search 13.8 s → 10.2 s (2 runs), second search 4.1 s → 0.02 s |
| `foldText` (`core/src/search/fold.ts`) | general path for every character | ASCII fast path, same output: 3.5× faster |
| UTF‑16 text decode (`PageTextReader.ts`) | `String.fromCharCode` chunks | `TextDecoder` (falls back on lone surrogates): ~25× faster decode; text of 10,000 pages 16.2 s → 14.5 s |
| Form-fill signature rule (`core/src/signature/analysis/evaluate.ts`) | O(fields × changes) | index of appearance edges: 8,000 fields 7.9 s → 0.15 s, 2,000 fields 0.58 s → 0.06 s |
| `forms.setValue` read-back (`FormMutator.ts`) | rebuilt signature locks after every write | keeps the locks computed for the write: 8,000 fields 4.7 s → 3.2 s per write |
| `pages.list` page actions (`services/.../PagesReader.ts`) | `EPDFDoc_GetPageActionModel` on every page walks the page list in PDFium: O(N²) | asks only pages whose own dictionary (read by object number) has `/AA`: O(N) | 10,000 pages 0.80 s → 0.18 s, 3,000 pages 97 → 68 ms; same snapshot on 57 fixtures |
| Page-change and outline checks (`pageChanges.ts`, `outlineChanges.ts`) | `allRecords().find` per item, O(N) | `hasPage` / map lookup, O(1) |

Looked at and left alone (linear, and small next to the native call they wrap):
`PoolTransport`, the worker wire (buffers are transferred), annotation and form
listing in JS, page move/delete bookkeeping, `ruleAnnotation`, the object
number pool.

What is left is native, in PDFium, and needs a wasm rebuild:

- `CPDF_Document::GetPageIndex` is a linear walk. `pages.list` now avoids it
  for pages without `/AA` (above), but a document where every page has `/AA`
  is still O(N²), and the same walk slows page delete and move (5 s and 10 s
  at 10,000 pages). An object-number→index map in PDFium fixes all three.
- Form and signature models are rebuilt from scratch at open and after every
  write (~1.2–1.5 s at 8,000 fields), and `SetFieldValue` plus widget redraw
  costs ~1 s each at that size, so a batch of K form writes is still O(K × F).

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
  `localEngine({ defaultFallbackFonts: false })` leaves them out. (Since
  then they are off by default; see "Cold start against pdf.js" below.)
- **Each app's dist holds three copies of the ~870 KB worker code**
  (`embedpdf-worker`, `embedpdf-worker.source`, `inline-transport`). Only
  one is downloaded; the other two are the fallbacks for a worker on
  another origin (a blob: URL from the source) and for no `Worker` at all
  (PDFium in the page). They are dynamic imports, which bundlers always emit.
  Not removing them keeps those fallbacks zero-config; it costs disk space in
  the deploy, not downloads.

## Cold start against pdf.js (`bench/coldstart/coldstart.mjs`)

Measured on 2026-12-12, same machine. Page start to page 1's pixels on
screen, production Vite builds served over HTTP with brotli (precompressed,
q11) by `bench/coldstart/server.mjs`: hashed assets `immutable`, the PDF
`no-store` with range support. Throttled networks are one shared link of that
bandwidth for every request, plus 2 ms round trip. Each run of each case
starts Chromium with a new profile: first visit (empty cache), then after 5 s
a repeat visit in a new tab (HTTP cache and V8's wasm code cache warm).
Median of 3 runs; the 36 cases are interleaved run by run.

Apps (`bench/coldstart/apps/`): `pdfjs` = pdfjs-dist 6.5.438, `getDocument`
and one canvas, its standard worker; `pdfjs-viewer` = its `PDFViewer`
component (page-width); `engine` = `localEngine()`, the README pattern (fetch
the PDF, open, render page 1 as a bitmap); `viewer` = the registry's
`pdf-viewer`. `@base` = the same app against `main` at a588832, before
this work; the others are a588832 plus this work. Both were measured before
0.3.0's rendering commits (681c827..0d2a9ed: opaque picture canvases, layers
held during zoom, capped annotation pictures) were on `main`; those change
how pictures are painted and zoomed, not the boot.

`node bench/coldstart/coldstart.mjs --runs 3 --rtt 2,2 --base ../wt-cold-base`
(with `--apps pdfjs,pdfjs-viewer,engine,engine@base,viewer,viewer@base`).
ms, first visit / repeat visit, and KB on the wire for the first visit:

| network | document | pdfjs | pdfjs-viewer | engine | engine@base | viewer | viewer@base |
|---|---|--:|--:|--:|--:|--:|--:|
| localhost | sample.pdf | 223 / 168 | 259 / 227 | 319 / 233 | 353 / 284 | 565 / 477 | 657 / 554 |
| localhost | report-500.pdf | 175 / 177 | 259 / 250 | 342 / 292 | 397 / 358 | 541 / 463 | 610 / 525 |
| 100 Mbit/s | sample.pdf | 315 / 243 | 292 / 295 | 597 / 329 | 719 / 389 | 880 / 568 | 908 / 574 |
| 100 Mbit/s | report-500.pdf | 207 / 157 | 316 / 266 | 1704 / 1467 | 1809 / 1535 | 1866 / 1535 | 1808 / 1543 |
| 20 Mbit/s | sample.pdf | 711 / 529 | 777 / 562 | 1715 / 579 | 1862 / 642 | 2113 / 713 | 2181 / 739 |
| 20 Mbit/s | report-500.pdf | 416 / 254 | 492 / 318 | 6749 / 5633 | 6932 / 5668 | 7007 / 5747 | 7102 / 5735 |
| KB, localhost | sample.pdf (862 KB) | 1273 | 1344 | 3604 | 3791 | 4011 | 4201 |
| KB, 20 Mbit/s | report-500.pdf (13 MB) | 4679 | 4750 | 15715 | 15902 | 16092 | 16281 |

Boot steps of `engine`, first visit, localhost, `sample.pdf` (the
`bm-pdf-view:*` measures, ms after navigation, start + duration): PDF
fetched @34; boot 36+161; worker script 43+105 and wasm download 43+101 in
parallel; compile tail 141+22 (streaming: most of it overlaps the download);
instantiate 163+13; runtime init 176+22; document open @238 (open ~40 ms);
page 1 on screen @315 (render + transfer + paint ~77 ms). Repeat visit: boot
29+136 (wasm download 65 ms from the HTTP cache, compile 34 ms with the code
cache), page 1 @230. At 20 Mbit/s the first visit's wasm download is
1130 ms of a 1189 ms boot. `viewer`: boot starts @92 (its script and React
first), engine up @295, page 1 @549.

What changed, and what it bought (engine app, localhost, `sample.pdf`):

1. **Fallback fonts off by default** (`defaultFallbackFonts`): 187 KB less
   on the wire (3791 -> 3604 KB). No time on localhost (they loaded in
   parallel), some on slow links (they shared the bandwidth with the wasm).
2. **The page compiles the wasm** (`WebAssembly.compileStreaming` on a
   same-origin fetch, started with the worker) and posts the
   `WebAssembly.Module` to the worker, so the download no longer waits for
   the worker script to load and run. Falls back to the worker's own fetch
   when the page cannot compile (CSP, CORS, no `compileStreaming`) or the
   module cannot be posted.
3. **No signature model for documents without a form**: opening a document
   read its signatures (`EPDFSig_LoadModel`, every page's widgets and every
   revision) before the first render, 30-47 ms on these documents. A
   document with no AcroForm has no signature fields, so it is skipped.
4. **Boot measures** (`bm-pdf-view:boot`, `worker-script`, `wasm-download`,
   `wasm-compile`, `wasm-instantiate`, `runtime-init`) and
   `LocalEngine.warmup()` / the registry's `preloadEngine()`, documented as
   "boot once per session".

Together: first visit 353 -> 319 ms, repeat 284 -> 233 ms (engine);
viewer 657 -> 565 / 554 -> 477 ms on localhost. On throttled links the gain is
the font bytes and the earlier wasm download (100 Mbit/s: 719 -> 597 ms).
Large documents over a network are dominated by downloading the whole PDF;
nothing here changes that.

Booted engine, second document (`--query 'warmup&shared&again'`: the engine
app boots at app start, the viewer uses the app's shared engine, then the
document is opened again once page 1 shows; ms from that open to page 1,
localhost; the PDF is fetched again, uncached):

| document | pdfjs | pdfjs-viewer | engine | viewer |
|---|--:|--:|--:|--:|
| sample.pdf | 141 | 155 | 54 | 178 |
| report-500.pdf | 125 | 146 | 105 | 161 |

Warm-up at app start barely moves the first visit of these apps (engine
319 -> 307 ms on localhost, 20 Mbit/s 1715 -> 1693 ms: the boot then shares the
link with the PDF), because the boot already starts within ~40 ms of
navigation there. It matters when the app does other work first, and for
every document after the first.

What did not help, or was not done:

- **Rendering page 1 small first**: rendering it at 200 px instead of 800 px
  saved about 10 ms (297 -> 285 ms); not worth a second render.
- **wasm-opt**: `-Os` and `-Oz` on the shipped wasm save 0.2% and 0.8% of its
  size (8441744 -> 8425358 / 8375815 bytes); not pursued.
- **Range loading**: pdf.js shows page 1 of the 13 MB report after about
  4.6 MB; bm-pdf-view downloads it all first. PDFium reads its file
  synchronously, so range loading needs a blocking reader in the worker
  (synchronous XHR or Atomics.wait on a fetch); that is the largest
  remaining gap for large documents on slow links, and is not built.
- **One worker copy in the dist**: the `embedpdf-worker.source` and
  `inline-transport` copies are the fallbacks for a cross-origin worker and for
  no `Worker` at all; they are never downloaded otherwise. Moving the inline
  fallback to an opt-in subpath would break zero-config use where `Worker` is
  missing, for disk space only; left as is.
- **The viewer's own engine per mount**: the full viewer still makes its own
  engine when given none; sharing by default would change who owns (and
  destroys) it. The docs show passing one booted engine instead.

### Scrolling against pdf.js (`bench/browser/stress.mjs --impl pdfjs`)

The minimal pdf.js viewer (`apps/pdfjs-viewer`, default settings, page-width)
against bm-pdf-view's viewer on the stress test's two scroll phases
(`--quick`; pdf.js's viewer has no Ctrl+wheel zoom of its own). Median of 3
runs, interleaved. `node bench/browser/stress.mjs --impl pdfjs,ours --pdf report-500.pdf,scans-1000.pdf --runs 3 --quick`

| pdf | viewer | TTFP | fast fps | fast p95 | fast >16.7 ms | medium fps | longest frame work | RSS peak / after GC |
|---|---|--:|--:|--:|--:|--:|--:|--:|
| report-500.pdf | pdf.js | 265 | 48.4 | 33.4 | 21.2% | 57.8 | 135 | 1436 / 1333 MB |
| report-500.pdf | bm-pdf-view | 525 | 60.0 | 16.7 | 0.0% | 60.0 | 84 | 1520 / 1131 MB |
| scans-1000.pdf | pdf.js | 1295 | 51.6 | 33.4 | 16.3% | 58.3 | 0 | 2127 / 2095 MB |
| scans-1000.pdf | bm-pdf-view | 1621 | 60.0 | 16.7 | 0.0% | 60.0 | 0 | 2011 / 1811 MB |

Blank visible pages: 0% for both (a pdf.js page counts as painted once its
canvas is in the page, which can be a progressive partial render). The time
to first page here is the stress server's, the documents read from local
disk.

## PDFium: JPX edges (`scripts/pdfium/check-jpeg-edges.mjs`)

Framed JPEG 2000 scans (`edge-jpx.pdf`), right edge vs left and bottom vs
top inside each runtime (0-255, 0 = symmetric). Worst over 3 pages at 1x,
0.2x and 0.1x: stock 3.6.0 runtime 238, round 1 runtime 238, round 2 143.
JPEG pages render identically between round 1 and round 2. Details in
[native/pdfium/bm/README.md](../native/pdfium/bm/README.md).

## Algorithmic audit — core and features

An audit of how the kernel and the feature plugins (annotations, forms,
search, selection, redaction) scale with the document: 10,000 pages,
20,000 annotations, 40,000 form widgets, 50,000 search hits, 20,000
characters a page. Each suspect was measured at scale before it was changed;
only the fixes below, which measured faster and change no result, were kept.
Measured 2026-12-18 on the same 4-core VM, shared with other jobs; each
number is the median of 5 to 41 runs, before and after on the same machine.

| where | what grew | before | after | 20,000-scale numbers |
|---|---|---|---|---|
| `core/main` `page-of.ts` `findPage` (every `ctx.getPage(ref)`) | lookup by ref | O(P) | O(1) | 179.5 µs to 0.22 µs a lookup at 10,000 pages |
| `plugins/annotation` `sync/records.ts` predict, `undoOf`; `services/staging.ts` covered deletes | a change of D ops over N records | O(D·N) | O(N + D·page) | deleting 1,000 of 20,000: staging 12.5 s to 23 ms, view replay 9.9 s to 13 ms |
| `plugins/annotation` `sync/records.ts` `put`/`drop` | one confirmed edit | O(N), object spread | O(N), copy through `order` | 9.4 ms to 2.3 ms |
| `plugins/annotation` `read/view.ts` page grouping | a hover or selection | O(N) | O(records on screen) | 2.5 ms to 0.012 ms; after an edit 20.8 to 7.0 ms |
| `plugins/annotation` `read/annotations.ts` lists; `plugins/redaction` `read/pending.ts` count | every page's list after a hover; the count each store change | O(P·N); O(P) | O(P); O(1) | 21.1 s to 2.5 ms; 2.8 ms to 0.001 ms |
| `core/annotation` `hit.ts` `paintOrder`, `snap.ts` | each pointer move | O(N) | O(page) | cursor 0.90 to 0.007 ms; drag 1.01 to 0.014 ms |
| `core/annotation` `group.ts`, `update/marquee.ts` | a marquee or a group read of S records | O(S·N) | O(N + S) once per records | marquee taking 200: 236 ms to 0.2 ms |
| `core/annotation` `links.ts` `linkChildrenOf` | deleting S selected | O(S·N) | O(N + S) | 1,000 selected: 872 ms to 14 ms |
| `plugins/form` `model.ts` value set | one value set over F fields, W widgets | O(F + W) re-index | O(F + W) copy, no re-index | 37.3 ms to 1.6 ms |
| `plugins/form` `model.ts` `pageWidgetsOf`, `shownWidgetsOf` | mounting P pages | O(P·W) | O(P + W) | 10,000 pages: 5,654 ms to 24 ms |
| `plugins/form` `read/fill-items.ts` | the fill items of P pages | O(P·F) | O(P + F) | 2,000 pages: 1,449 ms to 8 ms; value set + 8 pages 11.1 to 4.2 ms |
| `plugins/selection` `controller.ts` | a drag over S pages of C characters | O(S·C) a move | O(C) a move | 30 pages of 20,000: 27.7 ms to 0.86 ms a move |
| `plugins/search` `model.ts` `appendHits` | k hits a page in one slice | O(k²) | O(k) | 50,000 hits, 500 a page: 56 ms to 12-15 ms the whole search |
| `plugins/search` `model.ts` `appendHits` | a search of H hits in S slices | O(S·H), spreads | O(S·H), `concat` | 50,000 hits: 60 ms to 28-35 ms; 200,000: 803 to 317-420 ms |
| `plugins/search` `listPagesWithHits` | each read | O(P) | O(1) while hits hold | 0.24 ms to ~0 at 10,000 pages |

How the gains are had, in short: indexes built once per immutable value and
kept in a `WeakMap` keyed by it (page lists by object number, records and
widgets by page, groups and links by parent), a mirror option
(`predictAll`) that replays a run of pending ops on one copy of the records,
and lists that keep their array while their contents are the same objects,
so the memos behind them hold.

Reproduce with `BIGO=1 pnpm vitest run test/perf --silent=false` in
`packages/core/main`, `packages/plugins/annotation`, `packages/plugins/form`,
`packages/plugins/search`, `packages/plugins/selection` and
`packages/plugins/redaction` (skipped in the normal test run). "Before" is
the same test run on `main` before these commits.

Examined and fine: the store's change stream (each change runs every
subscriber once, and each compares its selection), the memo helpers, event
fan-out, the page mirrors (bounded by their LRU), the mirror's view memo,
search cancellation (a new search supersedes the old one), the per-line
hit test of text selection, `getField` in the script world (a `Map`), link
and measurement reads (per page, memoized).

Left as they are:

- A form value set re-runs every calculation in `/CO` order, and each run
  hands every field to the script sandbox: O(calculations × fields) per
  commit, dominated by that hand-over. It needs the sandbox to keep the
  fields between runs.
- The search state copies its hit list for each slice it appends (O(S·H)
  over a search). Readers compare the list by reference, so it cannot grow
  in place without another list type.
- The annotation view rebuilds its record map on each change of the records
  (O(N), about 5 ms at 20,000), and the form keeps a full copy of its field
  and widget lists on each event. Both are copies, not searches.
- The form's tab order is read again on each value set (O(W), 4-7 ms at
  40,000 widgets; it lives in the engine core).

## Algorithmic audit: stage, render, chrome and React layers

Measured on 2026-12-18 on the same 4-core VM, shared with two other jobs
(load average between 7 and 300 during the work), so every browser comparison
is interleaved build by build and the bracketed numbers are the single runs.
Fixtures: `python3 bench/fixtures/gen_big.py --pages N --annots 2` writes
`long-N-a2.pdf` (light text pages, every 7th landscape, two markup
annotations with `/Contents` per page: 2,000 comments at 1,000 pages, 20,000 at
10,000); `--annots 0 --outline` adds a bookmark per page (10,100 items at
10,000 pages).

**Found fine.** The hot paths of the view already scale with what is on
screen: the visible-page query is a binary search over prefix-summed rows
(`core-stage`), the scene is rebuilt only when its settings key or the page
list changes (not per frame, not per zoom step with the default world-unit
gap), the store notifies React once per task, and the thumbnail and outline
lists draw only their rows in view. Profiles of fast scroll and of Ctrl+wheel
zoom on 1,000 against 10,000 pages show no function whose time grows with the
page count, and the stress bench on long-10000-a2 holds 60 fps either way
(below). The picture and appearance caches are bounded (128 MB LRU; a few
sets per page).

**Fixed.**

| where | before | after | measured |
|---|---|---|---|
| comments panel (`viewer/chrome/src/ui/comments-panel.tsx`) drew one card per thread, and a selection re-rendered every card | O(threads) DOM and render per open and per selection | O(cards in view); cards memoized | 2,000 comments: open 1.40 s [1.42 1.40 1.39] -> 95 ms [74 95 168], 62,316 -> 706 DOM nodes, select a card 0.66-0.79 s -> 0-0.18 s (the camera flying to the page). 20,000 comments: open 69 s (one 64 s frame), 620,316 DOM nodes, 790 MB heap -> 199 ms [236 156 199], 706 nodes, 64 MB; a click on a card did not get through in 30 s -> 50-113 ms |
| search panel (`search-panel.tsx`) drew one row per hit and re-rendered them all on every progress update and every next/previous | O(hits) per update, so O(hits²) over a search | O(rows in view) per update | 12,000 hits on 1,000 pages: long-frame time during the search 5.5 s [5.5 5.9 5.0] -> 0 ms [0 56 0], search done 5.8 -> 2.1 s, next hit 143-288 ms -> 0. 10,000 hits on 10,000 pages: 22.6 s -> 0 [0 0 55 ms], done 25.8 -> 13.1 s [13.1 11.7 18.3], next hit 189-456 ms -> 0 |
| `VirtualGroups` (`virtual-groups.tsx`) + `createRowHeights` (`core/ui/src/row-heights.ts`) | - | rows of measured, varying height in a Fenwick tree: offset, row at offset and height change O(log n) | the list both panels now use; sticky page headings kept |
| outline reading position (`plugins/outline/src/controller.ts`) looked each bookmark's page up with `ctx.getPage(ref)` | was O(bookmarks × pages) per outline change and O(pages) per read, while `getPage` scanned the page list; with the kernel's page index (above) O(bookmarks) lookups through `getPage` | one `Map` by object number per page list | `test/perf/bigo.test.ts`, first reading position at 1,000 / 10,000 bookmarks and pages: 27 / 1,652 ms with the old `getPage`; 1.3-2.1 / 12.7-14.5 ms with the kernel's index; 0.9-1.0 / 3.1-3.5 ms with this change. 1,000 reads during a scroll: 17 / 153 ms with the old `getPage`, about 1 ms at both sizes now either way |

The stress bench with the panels closed (the path these changes do not touch),
`stress.mjs --impl base,new --runs 3`, builds interleaved, median [runs]:

| document | metric | before | after |
|---|---|--:|--:|
| long-10000-a2.pdf | fast scroll: frames > 16.7 ms (%) | 0.0 [12.8 0.0 0.0] | 0.1 [19.0 0.0 0.1] |
| long-10000-a2.pdf | fast scroll: blank visible pages (%) | 0.0 [2.4 0.0 0.0] | 0.0 [4.1 0.0 0.0] |
| long-10000-a2.pdf | zoom out: frames > 16.7 ms (%) | 0.0 [13.2 0.0 0.0] | 0.6 [9.2 0.0 0.6] |
| long-10000-a2.pdf | time to first page (ms) | 2489 [2489 3392 1567] | 1700 [4109 1700 1652] |
| report-500.pdf | fast scroll: frames > 16.7 ms (%) | 1.8 [0.0 2.0 1.8] | 0.1 [0.0 1.1 0.1] |
| report-500.pdf | zoom out: frames > 16.7 ms (%) | 1.2 [1.2 0.0 1.9] | 1.2 [1.2 1.2 0.6] |
| report-500.pdf | scroll back: page paint p95 (ms) | 77 [52 77 79] | 53 [51 65 53] |

The same within the spread, as expected: the first pair of runs on
long-10000 ran while another job loaded the machine, and moved both builds
alike. An earlier set of runs under heavier load (load average above 10)
spread wider still, in both directions.

Reproduce: the panel and search timings come from small Playwright drivers that
open the panel (or search), wait until no long animation frame has been seen
for 1 s, and sum the `long-animation-frame` entries; the outline numbers from
`BIGO=1 pnpm vitest run test/perf --silent=false` in `packages/plugins/outline`.
`packages/viewer/main/test/long-lists.test.ts` checks that both panels draw a
screenful of rows on a 150-page document with 300 comments and 600 hits, and
still bring a far selected card or active hit into view.

**Left, outside this area.** After the panel stops drawing every card, the
50-110 ms left in a selection on 20,000 comments is the annotation plugin:
`blockersOf` (`plugins/annotation/src/services/authority.ts`) scans every
annotation of the document for each card's delete check, and `groupOf`
(`core/annotation/src/record/identity.ts`) and the thread index's layout
signature run per change (profiled on the build before the core audit above,
which changed some of these paths). `ctx.getPage(ref)`
(`core/main/src/page-of.ts`) is O(1) since that audit; it did not show in any
profile of this area's paths before it either (the stage and render plugins
call it a few times per interaction, not per frame). Opening the 10,000-page
fixture takes 2-5 s to the first page against about 1.2 s at 1,000 pages; a
main-thread profile of the open shows about 1.5 s of JavaScript in all, little
of it in this area's code (the layout of 10,000 pages is 19 ms), so the rest
is the engine worker's, not looked into here.
