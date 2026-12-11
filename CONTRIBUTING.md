# Contributing

Thanks for helping. bm-pdf-view is a pnpm workspace; Node 22 (`.nvmrc`) and pnpm 10.

```sh
pnpm install
pnpm fixtures          # the large test PDFs and fonts, downloaded and checksummed
pnpm build             # every package and example (needed before tests and the smoke test)
pnpm typecheck
pnpm test:libs         # core, plugins, web, React, viewer (the viewer tests drive Chromium)
pnpm test:engine       # the PDFium engine
pnpm check:plugin-boundaries
pnpm check:package     # bm-pdf-view packed and installed alone in a fresh project
pnpm smoke             # examples/viewer-react in headless Chromium
```

The browser tests and `pnpm smoke` use a preinstalled Chromium for Playwright
(`pnpm --filter @bm-pdf-view/viewer exec playwright-core install chromium` if you have none).

## Layout

- `packages/core/*`, `packages/plugins/*`, `packages/engine/*`, `packages/web`, `packages/assets/*`:
  the headless core, private `@bm-pdf-view/*` modules.
- `packages/bm-pdf-view`: the one npm package; it bundles the core, one subpath per module. Its
  entries are generated: after adding or removing a subpath in a core package's `exports`, run
  `node packages/bm-pdf-view/scripts/entries.mjs` (CI fails when they are out of date).
- `packages/react`, `packages/viewer/*`, `registry/`: the React UI, shipped as a shadcn registry
  (`pnpm registry:build`, `pnpm test:registry`).
- `native/pdfium`: the vendored PDFium source the WebAssembly runtime is built from.
- `docs/`: the VitePress site (`pnpm docs:dev`). `examples/`, `bench/`: demos and benchmarks.

## Pull requests

- Branch from `main`; CI (build, typecheck, boundaries, package check, smoke, tests) must pass.
- Keep a change to one concern, with tests for behavior changes.
- Don't bump versions: releases are cut by a maintainer with `pnpm release` (see
  [RELEASING.md](RELEASING.md)).

By contributing you agree that your contributions are licensed under Apache-2.0 (see
[LICENSE](LICENSE)).
