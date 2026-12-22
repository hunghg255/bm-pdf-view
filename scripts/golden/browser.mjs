#!/usr/bin/env node
// The same outputs from Chromium: real workers, the render-reader pool, shared document bytes.
//   node scripts/golden/browser.mjs --package <installed bm-pdf-view dir> --out <file.json> --list <files.txt> [--isolated]
import { createServer } from 'node:http';
import { createReadStream, mkdtempSync, readFileSync, statSync, symlinkSync, mkdirSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PIN_SOURCE } from './cases.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const isolated = process.argv.includes('--isolated');
const files = readFileSync(arg('list'), 'utf8').split('\n').filter(Boolean);
const require = createRequire(import.meta.url);
const load = (name, from) => import(pathToFileURL(createRequire(join(from, 'x.js')).resolve(name)).href);
const { build } = await load('vite', resolve(arg('vite', here)));
const { chromium } = require('playwright');

const app = mkdtempSync(join(resolve(arg('tmp', '/tmp')), 'golden-'));
mkdirSync(join(app, 'node_modules'));
symlinkSync(resolve(arg('package')), join(app, 'node_modules/bm-pdf-view'));
copyFileSync(join(here, 'cases.mjs'), join(app, 'cases.mjs'));
writeFileSync(join(app, 'index.html'), '<script type="module" src="./main.js"></script>');
writeFileSync(join(app, 'main.js'), `import { localEngine } from 'bm-pdf-view/engine';
import { hashDocument } from './cases.mjs';
window.run = async (n, o) => {
  const bytes = new Uint8Array(await (await fetch('/pdf/' + n)).arrayBuffer());
  __goldenReseed();
  const engine = localEngine();
  try { return await hashDocument(engine, 'g', bytes, o); } finally { await engine.destroy(); }
};`);
await build({ root: app, logLevel: 'error', build: { target: 'es2022' } });

const types = { '.js': 'text/javascript', '.html': 'text/html', '.wasm': 'application/wasm' };
let workers = 0;
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.startsWith('/pdf/') ? files[Number(path.slice(5))] : join(app, 'dist', path === '/' ? 'index.html' : path);
  if (isolated) { res.setHeader('Cross-Origin-Opener-Policy', 'same-origin'); res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp'); }
  try { statSync(file); } catch { res.statusCode = 404; return res.end(); }
  res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
  // Workers are realms of their own: pin time and randomness in them too.
  if (extname(file) === '.js' && req.headers['sec-fetch-dest'] === 'worker') { workers++; return res.end(PIN_SOURCE + '\n' + readFileSync(file, 'utf8')); }
  createReadStream(file).pipe(res);
}).listen(0);
await new Promise((ok) => server.once('listening', ok));
const browser = await chromium.launch();
const result = {};
let maxWorkers = 0;
for (const [n, f] of files.entries()) {
  const page = await browser.newPage();
  page.on('worker', () => (maxWorkers = Math.max(maxWorkers, page.workers().length)));
  await page.addInitScript(PIN_SOURCE);
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => typeof window.run === 'function');
  result[f] = await page.evaluate(([i, o]) => window.run(i, o), [n, { pages: 8, bitmaps: true }]).catch((e) => ({ crash: String(e).slice(0, 300) }));
  await page.close();
}
await browser.close();
server.close();
rmSync(app, { recursive: true, force: true });
writeFileSync(arg('out'), JSON.stringify(result));
console.log(`${files.length} documents, ${Object.values(result).reduce((a, r) => a + Object.keys(r).length, 0)} outputs; at most ${maxWorkers} workers at once, ${workers} worker loads pinned${isolated ? ', cross-origin isolated' : ''}`);
process.exit(0);
