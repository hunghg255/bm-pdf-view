#!/usr/bin/env node
// Bundle size: what an app that installs bm-pdf-view ships, and what the browser downloads to
// show page 1.
//
//   node bench/size/size.mjs [--pkg packages/bm-pdf-view] [--out bench/out/size.json]
//
// --pkg is the bm-pdf-view package directory: the built workspace package (`pnpm build` first)
// or an unpacked npm tarball (`npm pack bm-pdf-view && tar xf ...`, then --pkg package).
//
// Four apps, each built with the repository's Vite (production build, default settings):
//   engine      localEngine() only: open a PDF and render page 1 to an image.
//   viewer-core the engine + core + plugin-render + plugin-stage (a minimal viewer).
//   viewer-full viewer-core + search, selection, annotation and form plugins.
//   everything  `import *` of every entry point the package exports.
// For each: the entry chunk (what the page loads first) and every emitted JS file, raw, gzip
// (level 9) and brotli (quality 11), plus the large emitted assets.
//
// Then the `engine` app runs in headless Chromium against a static server, opens sample.pdf and
// renders page 1; every response is recorded with its size raw, gzip and brotli (the server
// sends files uncompressed, so the compressed sizes are what a compressing server would send).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1]?.startsWith('--') ? 'true' : (all[i + 1] ?? 'true')]);
    return acc;
  }, []),
);
const pkg = path.resolve(args.pkg ?? path.join(root, 'packages/bm-pdf-view'));
const outFile = path.resolve(args.out ?? path.join(root, 'bench/out/size.json'));
const sample = path.join(root, 'packages/engine/main/test/fixtures/demo/sample.pdf');
const { build } = await import(require.resolve('vite', { paths: [root] }));

const sizes = (buf) => ({
  raw: buf.length,
  gzip: zlib.gzipSync(buf, { level: 9 }).length,
  brotli: zlib.brotliCompressSync(buf, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length },
  }).length,
});
const add = (a, b) => ({ raw: a.raw + b.raw, gzip: a.gzip + b.gzip, brotli: a.brotli + b.brotli });
const ZERO = { raw: 0, gzip: 0, brotli: 0 };
const kb = (n) => (n / 1024).toFixed(0);
const fmt = (s) => `${kb(s.raw)} / ${kb(s.gzip)} / ${kb(s.brotli)}`;

const manifest = JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'), 'utf8'));
const entryPoints = Object.keys(manifest.exports ?? {}).filter(
  (k) => k !== './package.json' && !k.includes('*') && !/\.(d\.ts|css|json|wasm)$/.test(k),
);

const apps = {
  engine: `import { localEngine } from 'bm-pdf-view/engine';
const engine = localEngine();
const bytes = new Uint8Array(await (await fetch('./sample.pdf')).arrayBuffer());
const doc = await engine.open({ kind: 'bytes', id: 's', bytes });
const { pages } = await doc.pages.list();
const img = await doc.page(pages[0].ref).render.image({ viewport: { kind: 'width', width: 800 } });
window.__ms = Math.round(performance.now());
window.__done = pages.length + ' pages, page 1 ' + img.width + 'x' + img.height;
`,
  'viewer-core': `import { localEngine } from 'bm-pdf-view/engine';
import { createKernel } from 'bm-pdf-view/core';
import { renderPlugin } from 'bm-pdf-view/plugin-render';
import { stagePlugin } from 'bm-pdf-view/plugin-stage';
window.__x = [localEngine, createKernel, renderPlugin, stagePlugin];
`,
  'viewer-full': `import { localEngine } from 'bm-pdf-view/engine';
import { createKernel } from 'bm-pdf-view/core';
import { renderPlugin } from 'bm-pdf-view/plugin-render';
import { stagePlugin } from 'bm-pdf-view/plugin-stage';
import { searchPlugin } from 'bm-pdf-view/plugin-search';
import { selectionPlugin } from 'bm-pdf-view/plugin-selection';
import { annotationPlugin } from 'bm-pdf-view/plugin-annotation';
import { formPlugin } from 'bm-pdf-view/plugin-form';
window.__x = [localEngine, createKernel, renderPlugin, stagePlugin, searchPlugin, selectionPlugin, annotationPlugin, formPlugin];
`,
  everything:
    entryPoints
      .map((k, i) => `import * as m${i} from '${k === '.' ? 'bm-pdf-view' : `bm-pdf-view/${k.slice(2)}`}';`)
      .join('\n') + `\nwindow.__x = [${entryPoints.map((_, i) => `m${i}`).join(', ')}];\n`,
};

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-size-'));
fs.mkdirSync(path.join(work, 'node_modules'));
fs.symlinkSync(pkg, path.join(work, 'node_modules', 'bm-pdf-view'), 'dir');

const report = { pkg, version: manifest.version, apps: {}, firstLoad: null };
for (const [name, code] of Object.entries(apps)) {
  const dir = path.join(work, name);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'main.js'), code);
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><script type="module" src="./main.js"></script>\n');
  await build({ root: dir, logLevel: 'error', configFile: false, build: { outDir: 'dist', emptyOutDir: true } });
  const dist = path.join(dir, 'dist');
  const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
  const entry = /src="\.?\/?([^"]+\.js)"/.exec(html)[1];
  const files = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else files.push(p);
    }
  };
  walk(dist);
  let js = ZERO;
  const large = [];
  for (const f of files) {
    const rel = path.relative(dist, f);
    const s = sizes(fs.readFileSync(f));
    if (rel.endsWith('.js')) js = add(js, s);
    if (s.raw >= 100 * 1024) large.push({ file: rel, ...s });
  }
  report.apps[name] = {
    entry: sizes(fs.readFileSync(path.join(dist, entry))),
    allJs: js,
    jsFiles: files.filter((f) => f.endsWith('.js')).length,
    large: large.sort((a, b) => b.raw - a.raw),
  };
}

// First load of the engine app: what the browser downloads to show page 1.
{
  const dist = path.join(work, 'engine', 'dist');
  fs.copyFileSync(sample, path.join(dist, 'sample.pdf'));
  const types = { '.js': 'text/javascript', '.wasm': 'application/wasm', '.html': 'text/html', '.pdf': 'application/pdf' };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(dist, url === '/' ? 'index.html' : url);
    if (!file.startsWith(dist) || !fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, {
      'content-type': types[path.extname(file)] ?? 'application/octet-stream',
      // As static hosting serves hashed assets: a second fetch of a file is a cache hit.
      'cache-control': 'public, max-age=31536000, immutable',
    });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = require(
    process.env.PW ??
      (() => {
        try {
          return require.resolve('playwright');
        } catch {
          return '/opt/node-tools/node_modules/playwright/index.js';
        }
      })(),
  );
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const got = [];
  page.on('response', async (res) => {
    try {
      // Compressed later: brotli on the wasm takes seconds and would stall this process's server.
      got.push({ url: res.url().replace(origin + '/', ''), body: await res.body() });
    } catch {}
  });
  const t0 = Date.now();
  await page.goto(origin + '/');
  await page.waitForFunction(() => window.__done, null, { timeout: 120000 });
  const result = await page.evaluate(() => window.__done);
  // Navigation start to page 1 rendered, as the page measured it.
  const ms = await page.evaluate(() => window.__ms);
  const wall = Date.now() - t0;
  await page.waitForTimeout(500);
  await browser.close();
  server.close();
  // One row per file (a file fetched again, e.g. by a second worker, is counted once).
  const byUrl = new Map();
  for (const g of got) {
    if (g.url.endsWith('sample.pdf') || g.url === '') continue;
    const seen = byUrl.get(g.url);
    if (seen) seen.fetches += 1;
    else byUrl.set(g.url, { url: g.url, ...sizes(g.body), fetches: 1 });
  }
  const downloads = [...byUrl.values()];
  report.firstLoad = {
    result,
    ms,
    wall,
    downloads: downloads.sort((a, b) => b.raw - a.raw),
    total: downloads.reduce(add, ZERO),
  };
}
if (process.env.KEEP) console.error(`kept ${work}`);
else fs.rmSync(work, { recursive: true, force: true });

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
console.log(`bm-pdf-view ${report.version} (${pkg}); sizes in KB: raw / gzip / brotli\n`);
console.log('| app | entry chunk | all emitted JS (files) |');
console.log('|---|---|---|');
for (const [name, a] of Object.entries(report.apps)) {
  console.log(`| ${name} | ${fmt(a.entry)} | ${fmt(a.allJs)} (${a.jsFiles}) |`);
}
console.log('\nLarge emitted files (>= 100 KB), engine app:');
for (const f of report.apps.engine.large) console.log(`  ${fmt(f)}  ${f.file}`);
console.log(`\nFirst load (engine app, sample.pdf: ${report.firstLoad.result}, ${report.firstLoad.ms} ms):\n`);
console.log('| download | raw / gzip / brotli (KB) |');
console.log('|---|---|');
for (const d of report.firstLoad.downloads) {
  console.log(`| ${d.url}${d.fetches > 1 ? ` (fetched ${d.fetches}x)` : ''} | ${fmt(d)} |`);
}
console.log(`| **total** | ${fmt(report.firstLoad.total)} |`);
console.log(`\n${outFile}`);
