#!/usr/bin/env node
// Cold start: from navigation to page 1's pixels on screen, pdf.js against bm-pdf-view, in
// headless Chromium, on production builds served over HTTP with compression.
//
//   pnpm build && node bench/coldstart/coldstart.mjs [options]
//
//   --apps pdfjs,pdfjs-viewer,engine,viewer   which apps (see apps/*): pdf.js alone, the pdf.js
//                         viewer component, bm-pdf-view's engine alone, bm-pdf-view's full viewer
//   --pdfs sample.pdf,report-500.pdf          documents: sample.pdf (8 pages, 862 KB) from the
//                         engine's fixtures, the rest from bench/out/fixtures (pnpm bench:fixtures)
//   --net none,100,20     network: none (localhost as is), or a link of that many Mbit/s
//   --rtt 2,20            round-trip time of each throttled network entry, in order (ms; `none`
//                         has none; a missing value takes the first)
//   --runs 5              runs per case; cases are interleaved run by run
//   --settle 5000         ms the first visit's tab stays open before the repeat visit (V8 writes
//                         the WebAssembly code cache once enough of it is optimized)
//   --query warmup        extra query string for the apps: `warmup` (engine: boot at app start),
//                         `shared` (viewer: the app's one engine, booted at start), `again` (open
//                         the document a second time once page 1 shows: "second open")
//   --pkg <dir>           an unpacked bm-pdf-view instead of `pnpm pack` of packages/bm-pdf-view
//   --base <checkout>     another checkout (built) of this repository: apps named `<app>@base`
//                         (e.g. engine@base) are built against its bm-pdf-view, for before/after
//   --no-build            reuse bench/out/coldstart/dist
//   --out <file.json>
//
// Each run of each case starts a browser with a new, empty profile:
//   first visit   the page loads with nothing cached;
//   repeat visit  after `--settle` ms the tab closes and a new tab loads the page again in the
//                 same profile (HTTP cache and V8's code cache warm; the PDF is never cached).
// The time is what the page reports: performance.now() at the animation frame after page 1 was
// drawn (apps/shared.js). bm-pdf-view adds its boot steps as `bm-pdf-view:*` performance
// measures; they are collected with the app's own marks and every resource the page loaded.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { ALL_APPS, buildApps, outDir } from './build.mjs';
import { precompress, serve } from './server.mjs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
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

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] === undefined || all[i + 1].startsWith('--') ? 'true' : all[i + 1]]);
    return acc;
  }, []),
);
const apps = (args.apps ?? ALL_APPS.join(',')).split(',');
const pdfNames = (args.pdfs ?? 'sample.pdf,report-500.pdf').split(',');
const nets = (args.net ?? 'none,100,20').split(',');
const rtts = (args.rtt ?? '2,20').split(',').map(Number);
const runs = Number(args.runs ?? 5);
const settle = Number(args.settle ?? 5000);
const query = args.query ? `&${args.query}` : '';
const outFile = path.resolve(args.out ?? path.join(outDir, `coldstart-${Date.now()}.json`));

const pdfs = Object.fromEntries(
  pdfNames.map((name) => [
    name,
    name === 'sample.pdf'
      ? path.join(root, 'packages/engine/main/test/fixtures/demo/sample.pdf')
      : path.join(root, 'bench/out/fixtures', name),
  ]),
);
for (const [name, file] of Object.entries(pdfs)) {
  if (!fs.existsSync(file)) throw new Error(`${name}: ${file} is missing (pnpm bench:fixtures)`);
}

let versions;
if (args['no-build']) {
  versions = JSON.parse(fs.readFileSync(path.join(outDir, 'versions.json'), 'utf8'));
} else {
  ({ versions } = await buildApps({ pkg: args.pkg, apps, base: args.base }));
}
for (const app of apps) precompress(path.join(outDir, 'dist', app));

const median = (xs) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return NaN;
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Everything the page knows about its start, read once page 1 is on screen. */
const COLLECT = () => {
  const round = (x) => Math.round(x * 10) / 10;
  return {
    firstPixels: window.__firstPixels,
    again: window.__again,
    marks: performance.getEntriesByType('mark').map((m) => [m.name, round(m.startTime)]),
    measures: performance
      .getEntriesByType('measure')
      .filter((m) => m.name.startsWith('bm-pdf-view:'))
      .map((m) => [m.name, round(m.startTime), round(m.duration), m.detail ?? null]),
    resources: performance.getEntriesByType('resource').map((r) => ({
      name: r.name.replace(location.origin, ''),
      start: round(r.startTime),
      end: round(r.responseEnd),
      transfer: r.transferSize,
      encoded: r.encodedBodySize,
    })),
    nav: (() => {
      const n = performance.getEntriesByType('navigation')[0];
      return { responseEnd: round(n.responseEnd), domContentLoaded: round(n.domContentLoadedEventEnd) };
    })(),
  };
};

async function visit(context, origin, pdf, stats) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  stats.reset();
  await page.goto(`${origin}/?pdf=${encodeURIComponent(pdf)}${query}`);
  await page.waitForFunction(() => window.__firstPixels, null, { timeout: 180000, polling: 50 });
  if (/\bagain\b/.test(query)) {
    await page.waitForFunction(() => window.__again, null, { timeout: 180000, polling: 50 });
  }
  const data = await page.evaluate(COLLECT);
  data.bytes = stats.bytes;
  data.requests = stats.requests;
  data.errors = errors;
  return { page, data };
}

const results = [];
const cases = [];
for (const net of nets) for (const app of apps) for (const pdf of pdfNames) cases.push({ net, app, pdf });
console.error(`${cases.length} cases x ${runs} runs; pdf.js ${versions['pdfjs-dist']}, bm-pdf-view ${versions['bm-pdf-view']}`);

for (let run = 0; run < runs; run++) {
  // Interleaved: every case once per run, in an order that rotates between runs.
  const order = cases.map((_, i) => cases[(i + run) % cases.length]);
  for (const c of order) {
    const netIndex = nets.indexOf(c.net);
    const mbps = c.net === 'none' ? 0 : Number(c.net);
    const rttMs = c.net === 'none' ? 0 : (rtts[netIndex - (nets[0] === 'none' ? 1 : 0)] ?? rtts[0]);
    const server = await serve({ dist: path.join(outDir, 'dist', c.app), pdfs, mbps, rttMs });
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-coldstart-'));
    const context = await chromium.launchPersistentContext(profile, {
      headless: true,
      channel: 'chromium',
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
    });
    try {
      const first = await visit(context, server.origin, c.pdf, server.stats);
      await first.page.waitForTimeout(settle);
      await first.page.close();
      const repeat = await visit(context, server.origin, c.pdf, server.stats);
      await repeat.page.close();
      results.push({ ...c, run, rttMs, first: first.data, repeat: repeat.data });
      console.error(
        `run ${run + 1} ${c.net.padEnd(4)} ${c.app.padEnd(12)} ${c.pdf.padEnd(16)} first ${Math.round(first.data.firstPixels.ms)} ms (${(first.data.bytes / 1024).toFixed(0)} KB), repeat ${Math.round(repeat.data.firstPixels.ms)} ms (${(repeat.data.bytes / 1024).toFixed(0)} KB)` +
          (first.data.errors.length ? `  errors: ${first.data.errors.slice(0, 2).join(' | ')}` : ''),
      );
    } finally {
      await context.close();
      await server.close();
      fs.rmSync(profile, { recursive: true, force: true });
    }
  }
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ versions, args, results }, null, 2));

// Summary: medians per case.
const NET_LABEL = (net) => (net === 'none' ? 'localhost' : `${net} Mbit/s`);
console.log(`\npdf.js ${versions['pdfjs-dist']} vs bm-pdf-view ${versions['bm-pdf-view']}; median of ${runs} runs, ms from navigation to page 1 on screen\n`);
const withAgain = results.some((r) => r.first.again);
console.log(`| network | document | app | first visit (ms) | repeat visit (ms) | first visit KB sent |${withAgain ? ' second open (ms) |' : ''}`);
console.log(`|---|---|---|--:|--:|--:|${withAgain ? '--:|' : ''}`);
for (const net of nets) {
  for (const pdf of pdfNames) {
    for (const app of apps) {
      const rows = results.filter((r) => r.net === net && r.pdf === pdf && r.app === app);
      if (!rows.length) continue;
      console.log(
        `| ${NET_LABEL(net)} | ${pdf} | ${app} | ${median(rows.map((r) => r.first.firstPixels.ms)).toFixed(0)} | ${median(rows.map((r) => r.repeat.firstPixels.ms)).toFixed(0)} | ${(median(rows.map((r) => r.first.bytes)) / 1024).toFixed(0)} |` +
          (withAgain ? ` ${median(rows.map((r) => r.first.again?.ms)).toFixed(0)} |` : ''),
      );
    }
  }
}
// bm-pdf-view's boot steps (first and repeat visit), median start/duration per measure.
const ours = results.filter((r) => /^(engine|viewer)/.test(r.app));
if (ours.length) {
  console.log('\nbm-pdf-view boot steps, median ms (start +duration), primary worker:\n');
  for (const net of nets) {
    for (const pdf of pdfNames) {
      for (const app of apps.filter((a) => /^(engine|viewer)/.test(a))) {
        const rows = ours.filter((r) => r.net === net && r.pdf === pdf && r.app === app);
        if (!rows.length) continue;
        for (const visitName of ['first', 'repeat']) {
          const names = [...new Set(rows.flatMap((r) => r[visitName].measures.filter((m) => !m[3]?.reader).map((m) => m[0])))];
          const parts = names.map((name) => {
            const ms = rows.map((r) => r[visitName].measures.find((m) => m[0] === name && !m[3]?.reader)).filter(Boolean);
            return `${name.replace('bm-pdf-view:', '')} ${median(ms.map((m) => m[1])).toFixed(0)}+${median(ms.map((m) => m[2])).toFixed(0)}`;
          });
          const appMarks = [...new Set(rows.flatMap((r) => r[visitName].marks.map((m) => m[0])))].map(
            (name) => `${name} @${median(rows.map((r) => r[visitName].marks.find((m) => m[0] === name)?.[1])).toFixed(0)}`,
          );
          console.log(`- ${NET_LABEL(net)} ${pdf} ${app} ${visitName}: ${[...parts, ...appMarks].join(', ')}`);
        }
      }
    }
  }
}
console.log(`\n${outFile}`);
