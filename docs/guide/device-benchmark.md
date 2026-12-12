---
title: Device benchmark
outline: [2, 3]
---

# Device benchmark

Is this computer fast enough to show large PDFs smoothly? This page tests it. Press **Start the test** and wait 1 to 3 minutes, then press **Copy results** and paste them into your message to us.

Before you start:

- Close other programs you don't need, and plug a laptop into power.
- Use the browser the computer normally uses to view documents.
- While it runs, don't touch the mouse or keyboard and don't switch to another window or tab: browsers slow down pages that are not on screen.

Nothing is uploaded. The test documents are written by this page, in your browser, and a PDF of your own is only opened here.

<ClientOnly>
  <DeviceBench />
</ClientOnly>

## What the test does

1. **Writes two test documents in the browser**, so nothing large is downloaded:
   - a **text report**: A4 pages of dense text, striped tables and line charts with thousands of segments (500 pages, about 9 MB);
   - a **scanned record**: A4 pages that are each a full-page scan, grey at 200 dpi with every 8th page in colour at 150 dpi (1,000 pages, about 280 MB, held in memory, not saved).

   They follow the generator of our lab tests ([`bench/fixtures/gen.py`](https://github.com/hunghg255/bm-pdf-view/blob/main/bench/fixtures/gen.py)). The **Light** size (200 + 300 pages, about 4 + 85 MB) is for computers with 4 GB of memory or less. You can add a PDF of your own; it is opened in this browser only, and its name is not in the results.
2. **Opens each document in the viewer**, filling the window, and once page 1 shows waits 1.5 s, then:
   1. scrolls at 3,000 px/s for 6 s, waits 1.5 s;
   2. scrolls at 15,000 px/s for 6 s (**fast scroll**), waits 1.5 s;
   3. zooms in 5 Ctrl+wheel steps, waits 1.5 s, scrolls the zoomed pages at 4,000 px/s for 3 s, zooms out 5 steps;
   4. scrolls back up at 15,000 px/s for 6 s, waits 2 s;
   5. renders 20 pages one after another at 640 px wide, from 60% into the document.

The page downloads the viewer and its PDF engine once (about 5 MB compressed, 13 MB uncompressed). Writing the standard documents takes a few seconds; the scanned record then needs about 300 MB of memory for the file and roughly twice that while the viewer has it open.

## What is measured

The numbers use the same definitions as our lab benchmark ([`bench/browser/metrics.mjs`](https://github.com/hunghg255/bm-pdf-view/blob/main/bench/browser/metrics.mjs), shared by both), so they can be compared with [Benchmarks](./benchmarks):

| Number | Meaning |
| :-- | :-- |
| Frames > 16.7 ms | The share of frames that took longer than one 60 Hz frame (an interval over 17.5 ms counts, to allow for timer jitter), from `requestAnimationFrame` timestamps. |
| p95 / p99 (ms) | 95th / 99th percentile of the time between frames. 16.7 ms is 60 fps; 33.3 ms is one frame dropped. |
| Blank visible pages | Every frame, the visible pages that don't show their picture yet, as a share of all visible pages. |
| Page paint p95 (ms) | How long a page takes to show its picture after it enters the view. |
| Longest frame work (ms) | The longest `long-animation-frame` entry (frames whose main-thread work took over 50 ms; Chromium only). |
| First page (ms) | From creating the viewer to the first visible page with its picture. The first document includes loading the engine. |
| Render (ms/page) | Median and p95 of 20 sequential page renders at 640 px wide through the viewer's render API. |
| JS heap peak (MB) | `performance.memory` (Chromium only), every 500 ms: the page's JavaScript heap, not the engine's workers. `performance.measureUserAgentSpecificMemory()` (workers included) is used only where the page is cross-origin isolated, which this site is not. |

The device section shows what the browser reports: user agent (and client hints), CPU threads (`hardwareConcurrency`), memory (`deviceMemory`, rounded and capped at 8 GB by the browser), the graphics card (`WEBGL_debug_renderer_info`, where available), screen size, pixel ratio, refresh rate (measured), and WebAssembly SIMD support.

### The summary

Each step is graded on its frames over 16.7 ms: **pass** at 5% or less, **borderline** up to 15%, **fail** above. The scrolling steps are also graded on blank visible pages: pass at 5% or less, borderline up to 20%. A document gets the grade of its worst step, and the summary the grade of its worst document. On a screen slower than 60 Hz the frame numbers are limited by the screen, and the page says so.

### Differences from the lab benchmark

- The lab benchmark drives Chromium with real wheel input from outside the page. A page can't, so this one sends the same wheel events (same deltas, every 16 ms) to the viewer, which handles them in the same code.
- The viewer fills this browser window, not a fixed 1280 x 900 viewport, at the screen's own pixel ratio: more pixels to draw on a large or high-DPI screen. The window size is in the results.
- Times to first page are from creating the viewer, not from loading the page.
- The documents are written by this page, not by `gen.py`: same layout, page sizes, image sizes and JPEG quality, but not the same bytes. On our test machine the harness's own `scans-1000.pdf`, opened here as "my own PDF", and the generated one give the same picture (no blank pages while fast-scrolling).
- Process memory (RSS) can't be read from a page.

For developers: `?quick` in the URL adds a quick size (40 + 40 pages, a quarter of the time) to check the page itself; its numbers are not comparable.
