# Benchmarks

::: warning Placeholder
The numbers below are not filled in yet. They will be produced with the harness in [`bench/`](https://github.com/hunghg255/bm-pdf-view/tree/main/bench), comparing this fork with upstream EmbedPDF on the same machine.
:::

## Engine (Node)

`pnpm bench` runs engine scenarios through the public engine API in Node. Both implementations run the same PDFium WebAssembly in the calling thread, so the comparison isolates the JavaScript engine layer. Runs alternate between implementations; the table reports the median of the runs.

| Scenario | Document | bm-pdf-view | EmbedPDF | Change |
| :-- | :-- | --: | --: | --: |
| Open | report-500.pdf | — | — | — |
| Render every page | report-500.pdf | — | — | — |
| Render every page | scans-1000.pdf | — | — | — |
| Search | report-500.pdf | — | — | — |
| Text of every page | report-500.pdf | — | — | — |

```sh
pnpm build
pnpm bench:fixtures          # python3 bench/fixtures/gen.py (Pillow, numpy, reportlab)
pnpm bench -- --runs 9       # UPSTREAM_ROOT=/path/to/embedpdf to compare with upstream
```

## Viewer (Chromium)

`pnpm bench:browser` loads the real viewer in headless Chromium and scrolls with real wheel input, recording frame times, long tasks, how often visible pages are still blank, and memory (every Chromium process's RSS and the page's JS heap).

| Metric | Document | bm-pdf-view | EmbedPDF |
| :-- | :-- | --: | --: |
| Frame time p95 (ms) | scans-1000.pdf | — | — |
| Long tasks (count / total ms) | scans-1000.pdf | — | — |
| Blank visible pages (% of samples) | scans-1000.pdf | — | — |
| Peak memory (MB) | scans-1000.pdf | — | — |
| Frame time p95 (ms) | report-500.pdf | — | — |
| Peak memory (MB) | mixed.pdf | — | — |

```sh
pnpm bench:browser -- --impl both --pdf scans-1000.pdf,report-500.pdf,mixed.pdf
```

## Fixtures

`bench/fixtures/gen.py` generates the documents (into the git-ignored `bench/out/fixtures`):

- `scans-<N>.pdf` — N pages of scanned-style JPEG images, each page with its own image.
- `report-<N>.pdf` — N pages of text, tables and charts.
- `mixed.pdf` — 120 pages mixing A0 vector drawings, A3 colour scans and Letter text pages.
