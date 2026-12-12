// Trace the main thread during the stress bench's zoom gestures (5 Ctrl+wheel steps in, then out).
// `stress-out` zooms in and scrolls first, untraced, and traces only the zoom-out, as the stress bench runs it.
//   node bench/browser/profile-zoom.mjs [impl] [pdf] [in|out|both|stress-out]
// Writes a Chromium trace and a CPU profile to bench/out/, then prints, for every frame over
// 17.5 ms during the gestures, what the main thread did in it (top events by self time).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.mjs';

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
const [impl = 'ours', pdf = 'report-500.pdf', which = 'both'] = process.argv.slice(2);
const out = path.join(here, '../out');
fs.mkdirSync(out, { recursive: true });

const server = await startServer();
const browser = await chromium.launch({ args: ['--disable-renderer-backgrounding'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.addInitScript(() => {
  const F = (window.__frames = []);
  const tick = (t) => (F.push(t), requestAnimationFrame(tick));
  requestAnimationFrame(tick);
});
await page.goto(`http://127.0.0.1:${server.address().port}/?impl=${impl}&pdf=/fixtures/${pdf}`);
await page.waitForTimeout(4000);
await page.mouse.move(640, 480);
// Same position as the stress bench: some scrolling first.
for (let i = 0; i < 60; i++) {
  await page.mouse.wheel(0, 250);
  await new Promise((r) => setTimeout(r, 16));
}
await page.waitForTimeout(1500);

async function zoomSteps(steps, dir) {
  await page.keyboard.down('Control');
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < 6; k++) {
      await page.mouse.wheel(0, dir * 40);
      await new Promise((r) => setTimeout(r, 16));
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  await page.keyboard.up('Control');
}

if (which === 'stress-out') {
  // The stress bench's state before its zoom-out: zoomed in, then the zoomed pages scrolled.
  await zoomSteps(5, -1);
  await page.waitForTimeout(1500);
  const end = Date.now() + 6000;
  let last = Date.now();
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, 16));
    const now = Date.now();
    await page.mouse.wheel(0, Math.round((4000 * (now - last)) / 1000));
    last = now;
  }
}
const tag = `${impl}-${pdf.replace('.pdf', '')}-${which}`;
const tracePath = path.join(out, `zoom-trace-${tag}.json`);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
await browser.startTracing(page, {
  path: tracePath,
  categories: [
    'devtools.timeline',
    'disabled-by-default-devtools.timeline',
    'disabled-by-default-devtools.timeline.frame',
    'v8',
    'v8.execute',
    'blink',
    'blink.user_timing',
    'cc',
    'gpu',
    'viz',
    'skia',
    'disabled-by-default-skia',
    ...(process.env.QUADS ? ['disabled-by-default-viz.quads', 'disabled-by-default-cc.debug.quads'] : []),
  ],
});
if (!process.env.NOPROF) await cdp.send('Profiler.start');
const t0 = await page.evaluate(() => performance.now());
if (which !== 'out' && which !== 'stress-out') await zoomSteps(5, -1);
if (which === 'both') await page.waitForTimeout(1500);
if (which !== 'in') await zoomSteps(5, 1);
const t1 = await page.evaluate(() => performance.now());
const { profile } = process.env.NOPROF ? { profile: { nodes: [], samples: [], timeDeltas: [] } } : await cdp.send('Profiler.stop');
await browser.stopTracing();
const frames = (await page.evaluate(() => window.__frames)).filter((t) => t >= t0 && t <= t1);
fs.writeFileSync(path.join(out, `zoom-${tag}.cpuprofile`), JSON.stringify(profile));
await browser.close();
server.close();

// ---- frames
const d = [];
for (let i = 1; i < frames.length; i++) d.push([frames[i - 1], frames[i] - frames[i - 1]]);
const long = d.filter(([, x]) => x > 17.5);
console.log(`frames ${d.length}, over 17.5 ms: ${long.length} (${((100 * long.length) / d.length).toFixed(1)}%)`);

// ---- CPU profile self time by function
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const counts = new Map();
profile.samples.forEach((id, i) => counts.set(id, (counts.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)));
const self = new Map();
for (const [id, us] of counts) {
  const f = byId.get(id).callFrame;
  const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}`;
  self.set(k, (self.get(k) ?? 0) + us);
}
console.log('\nCPU profile, self ms:');
for (const [k, us] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log((us / 1000).toFixed(1).padStart(8), k);

// ---- trace: main-thread events by self time, overall and in long frames
const trace = JSON.parse(fs.readFileSync(tracePath, 'utf8'));
const ev = trace.traceEvents ?? trace;
const names = new Map();
for (const e of ev) if (e.ph === 'M' && e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, e.args.name);
const mainKey = [...names].find(([, n]) => n === 'CrRendererMain')?.[0];
const list = ev.filter((e) => e.ph === 'X' && e.dur && `${e.pid}:${e.tid}` === mainKey).sort((a, b) => a.ts - b.ts || b.dur - a.dur);
// Map performance.now() to trace ts: use the first rAF FireAnimationFrame vs frames? Use TimeStamp-free
// approach: navigationStart offset is unknown, so align on the ratio of the window instead.
const stack = [];
const selfT = new Map();
for (const e of list) {
  while (stack.length && stack.at(-1).ts + stack.at(-1).dur <= e.ts) stack.pop();
  if (stack.length) selfT.set(stack.at(-1), (selfT.get(stack.at(-1)) ?? stack.at(-1).dur) - e.dur);
  selfT.set(e, selfT.get(e) ?? e.dur);
  stack.push(e);
}
const agg = (pred) => {
  const m = new Map();
  for (const [e, s] of selfT) if (pred(e)) m.set(e.name, (m.get(e.name) ?? 0) + s);
  return [...m].sort((a, b) => b[1] - a[1]);
};
const tops = [];
{
  let end = -1;
  for (const e of list) {
    if (e.ts >= end) {
      tops.push(e);
      end = e.ts + e.dur;
    }
  }
}
console.log(`\nmain thread busy ${(tops.reduce((a, e) => a + e.dur, 0) / 1000).toFixed(0)} ms over ${((t1 - t0)).toFixed(0)} ms; self ms:`);
for (const [n, us] of agg(() => true).slice(0, 20)) console.log((us / 1000).toFixed(1).padStart(8), n);

const heavy = tops.filter((e) => e.dur > 12000);
console.log(`\ntop-level main-thread tasks over 12 ms: ${heavy.length}`);
for (const t of heavy.slice(0, 40)) {
  const inside = agg((e) => e.ts >= t.ts && e.ts < t.ts + t.dur).slice(0, 6);
  console.log(
    `${(t.dur / 1000).toFixed(1).padStart(6)} ms ${t.name}: ` + inside.map(([n, us]) => `${n} ${(us / 1000).toFixed(1)}`).join(', '),
  );
}
console.log(`\n${tracePath}`);
