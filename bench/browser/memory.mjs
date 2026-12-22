// Where the viewer's memory is: the stress scenario (same speeds as stress.mjs, shorter), with a
// breakdown at fixed points instead of frame statistics.
//
//   BENCH_BUILDS=base=<dist>,new=<dist> node bench/browser/memory.mjs --impl base,new \
//     [--pdf scans-1000.pdf] [--runs 1] [--idle 20] [--detail] [--out file.json]
//
// At each point (about:blank, opened, after fast scroll, zoomed, end, idle, closed) it records per
// Chromium process RSS and PSS (/proc/<pid>/smaps_rollup: RSS counts a shared page once per process,
// PSS once in all), and with --detail a memory-infra dump (CDP Tracing.requestMemoryDump) by
// allocator: V8 heaps, array buffers, wasm memories, malloc, blobs, shared memory, bitmaps.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { startServer } from './server.mjs';
import { pct } from './metrics.mjs';

const require = createRequire(import.meta.url);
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
const here = path.dirname(fileURLToPath(import.meta.url));
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  if (!process.argv[i].startsWith('--')) continue;
  const next = process.argv[i + 1];
  args[process.argv[i].slice(2)] = next === undefined || next.startsWith('--') ? 'true' : next;
}
const impls = (args.impl ?? 'ours').split(',');
const pdfs = (args.pdf ?? 'scans-1000.pdf').split(',');
const runs = Number(args.runs ?? 1);
const idleSecs = Number(args.idle ?? 20);
const secs = Number(args.secs ?? 6);
const detail = args.detail === 'true';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function processesUnder(pid) {
  const parent = new Map();
  for (const d of fs.readdirSync('/proc').filter((name) => /^\d+$/.test(name))) {
    try {
      const stat = fs.readFileSync(`/proc/${d}/stat`, 'utf8');
      parent.set(Number(d), Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]));
    } catch {}
  }
  const out = new Set([pid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [c, p] of parent) if (out.has(p) && !out.has(c)) (out.add(c), (grew = true));
  }
  out.delete(process.pid);
  return [...out];
}

/** RSS and PSS (MB) of every Chromium process, by kind. */
function processMemory() {
  const byKind = {};
  const total = { rss: 0, pss: 0 };
  for (const pid of processesUnder(process.pid)) {
    try {
      const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8');
      const kind = /--type=([\w-]+)/.exec(cmd)?.[1] ?? 'browser';
      const sub = /--utility-sub-type=([\w.]+)/.exec(cmd)?.[1]?.split('.')[0];
      const roll = fs.readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8');
      const rss = Number(/^Rss:\s+(\d+)/m.exec(roll)[1]) / 1024;
      const pss = Number(/^Pss:\s+(\d+)/m.exec(roll)[1]) / 1024;
      const at = (byKind[sub ? `${kind}:${sub}` : kind] ??= { rss: 0, pss: 0 });
      at.rss += rss;
      at.pss += pss;
      total.rss += rss;
      total.pss += pss;
    } catch {}
  }
  return { total, byKind };
}

/**
 * The wasm memories of the renderers, from /proc/<pid>/smaps: V8 reserves over 8 GB of address
 * space per memory, so each is the writable mapping followed by a multi-GB inaccessible one.
 * `grown` is the memory's size, `touched` what of it is resident. Workers' memories, in MB.
 */
function wasmMemories() {
  const out = [];
  for (const pid of processesUnder(process.pid)) {
    try {
      if (!fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('--type=renderer')) continue;
      let previous = null;
      for (const block of fs.readFileSync(`/proc/${pid}/smaps`, 'utf8').split(/\n(?=[0-9a-f]+-[0-9a-f]+ )/)) {
        const head = /^([0-9a-f]+)-([0-9a-f]+) (\S+)/.exec(block);
        const [from, to] = [BigInt(`0x${head[1]}`), BigInt(`0x${head[2]}`)];
        const map = { to, size: Number(to - from) / 1048576, perms: head[3], rss: Number(/Rss:\s+(\d+)/.exec(block)[1]) / 1024 };
        if (previous?.perms === 'rw-p' && previous.to === from && map.perms === '---p' && map.size > 5000 && previous.size >= 16) {
          out.push({ grown: previous.size, touched: previous.rss });
        }
        previous = map;
      }
    } catch {}
  }
  return out;
}

/** One memory-infra dump, as `{ process: { allocator: MB } }` (effective or plain size). */
async function memoryInfra(cdp) {
  const events = [];
  const onData = (e) => events.push(...e.value);
  cdp.on('Tracing.dataCollected', onData);
  await cdp.send('Tracing.start', {
    transferMode: 'ReportEvents',
    traceConfig: { includedCategories: ['disabled-by-default-memory-infra'], memoryDumpConfig: { triggers: [] } },
  });
  await cdp.send('Tracing.requestMemoryDump', { levelOfDetail: 'detailed' });
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.end');
  await done;
  cdp.off('Tracing.dataCollected', onData);
  const names = new Map();
  for (const e of events) if (e.name === 'process_name') names.set(e.pid, e.args.name);
  const out = {};
  for (const e of events) {
    const allocators = e.args?.dumps?.allocators;
    if (!allocators) continue;
    const at = (out[`${names.get(e.pid) ?? '?'}:${e.pid}`] ??= {});
    for (const [name, value] of Object.entries(allocators)) {
      const size = value.attrs?.size?.value;
      if (size) at[name] = parseInt(size, 16) / 1048576;
    }
  }
  return out;
}

async function scroll(page, pxPerSec, seconds) {
  const end = Date.now() + seconds * 1000;
  let last = Date.now();
  while (Date.now() < end) {
    await sleep(16);
    const now = Date.now();
    await page.mouse.wheel(0, Math.round((pxPerSec * (now - last)) / 1000));
    last = now;
  }
}
async function zoom(page, steps, dir) {
  await page.keyboard.down('Control');
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < 6; k++) {
      await page.mouse.wheel(0, dir * 40);
      await sleep(16);
    }
    await sleep(250);
  }
  await page.keyboard.up('Control');
}

const PAINTED = () => {
  const root = document.querySelector('embedpdf-viewer')?.shadowRoot;
  for (const c of root?.querySelectorAll('div[style*="--epdf-page-background"] canvas') ?? []) {
    if (c.width > 0 && c.dataset.painted !== 'false') return true;
  }
  return false;
};

async function runOnce(server, impl, pdf) {
  const browser = await chromium.launch({
    args: ['--enable-precise-memory-info', '--js-flags=--expose-gc', '--disable-renderer-backgrounding'],
  });
  const cdp = await browser.newBrowserCDPSession();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const points = {};
  let peak = { rss: 0, pss: 0 };
  const watch = setInterval(() => {
    const { total } = processMemory();
    peak = { rss: Math.max(peak.rss, total.rss), pss: Math.max(peak.pss, total.pss) };
  }, 250);
  const at = async (name, gc = false) => {
    if (gc) {
      await page.evaluate(() => globalThis.gc?.());
      for (const worker of page.workers()) await worker.evaluate(() => globalThis.gc?.()).catch(() => {});
      await sleep(500);
    }
    points[name] = {
      ...processMemory(),
      workers: page.workers().length,
      wasm: wasmMemories(),
      heap: await page.evaluate(() => performance.memory.usedJSHeapSize / 1048576),
      ...(detail ? { infra: await memoryInfra(cdp) } : {}),
    };
  };
  try {
    await page.goto('about:blank');
    await sleep(1000);
    await at('blank');
    await page.goto(`http://127.0.0.1:${server.address().port}/?impl=${impl}&pdf=/fixtures/${pdf}`);
    await page.waitForFunction(PAINTED, null, { timeout: 120000, polling: 50 });
    await sleep(2500);
    await at('opened');
    await page.mouse.move(640, 480);
    await scroll(page, 3000, secs);
    await scroll(page, 15000, secs);
    await at('fastScroll');
    await sleep(1500);
    await zoom(page, 5, -1);
    await sleep(1500);
    await scroll(page, 4000, secs / 2);
    await at('zoomed');
    await zoom(page, 5, 1);
    await scroll(page, -15000, secs);
    await sleep(2000);
    await at('end');
    await at('endGC', true);
    if (idleSecs > 0) {
      await sleep(idleSecs * 1000);
      await at('idle');
      await at('idleGC', true);
    }
    await page.evaluate(() => document.querySelector('embedpdf-viewer')?.remove());
    await sleep(3000);
    await at('closed', true);
  } finally {
    clearInterval(watch);
    await browser.close();
  }
  return { impl, pdf, peak, points };
}

const server = await startServer();
const results = [];
try {
  for (const pdf of pdfs) {
    for (let r = 0; r < runs; r++) {
      for (const impl of impls) {
        const res = await runOnce(server, impl, pdf);
        results.push(res);
        const p = res.points;
        process.stderr.write(
          `${pdf} ${impl} run ${r + 1}: peak ${res.peak.rss.toFixed(0)} rss / ${res.peak.pss.toFixed(0)} pss; ` +
            Object.entries(p).map(([n, v]) => `${n} ${v.total.pss.toFixed(0)}`).join(', ') + ' (pss)\n',
        );
      }
    }
  }
} finally {
  server.close();
}
if (args.out) fs.writeFileSync(args.out, JSON.stringify(results, null, 1));

const list = (xs) => `${pct(xs, 50).toFixed(0)} [${xs.map((x) => x.toFixed(0)).join(' ')}]`;
for (const pdf of pdfs) {
  console.log(`\n${pdf}: MB, median [runs], RSS / PSS of every Chromium process\n`);
  console.log(`| point | ${impls.join(' | ')} |\n|${'---|'.repeat(impls.length + 1)}`);
  const of = (impl) => results.filter((r) => r.pdf === pdf && r.impl === impl);
  const cell = (pick) => impls.map((impl) => `${list(of(impl).map((r) => pick(r).rss))} / ${list(of(impl).map((r) => pick(r).pss))}`).join(' | ');
  console.log(`| peak | ${cell((r) => r.peak)} |`);
  for (const name of Object.keys(of(impls[0])[0].points)) {
    console.log(`| ${name} | ${cell((r) => r.points[name].total)} |`);
  }
}
if (detail) {
  const last = results.at(-1);
  for (const [name, point] of Object.entries(last.points)) {
    console.log(`\n== ${last.pdf} ${last.impl} ${name}: heap ${point.heap.toFixed(0)}, workers ${point.workers}, wasm grown/touched ${point.wasm.map((m) => `${m.grown.toFixed(0)}/${m.touched.toFixed(0)}`).join(' ')}`);
    for (const [kind, v] of Object.entries(point.byKind)) console.log(`  ${kind}: rss ${v.rss.toFixed(0)} pss ${v.pss.toFixed(0)}`);
    for (const [proc, allocators] of Object.entries(point.infra ?? {})) {
      const top = Object.entries(allocators).filter(([n, mb]) => mb >= 4 && n.split('/').length <= 5).sort((a, b) => b[1] - a[1]).slice(0, 40);
      if (top.length) console.log(`  [${proc}]\n` + top.map(([n, mb]) => `    ${mb.toFixed(1).padStart(8)}  ${n}`).join('\n'));
    }
  }
}
