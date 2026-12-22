#!/usr/bin/env node
// node scripts/golden/node.mjs --engine <engine.js> --out <file.json> --list <files.txt> [--pages 4] [--jobs 3]
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { hashDocument, PIN_SOURCE } from './cases.mjs';
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const jobs = Number(arg('jobs', '1'));
if (jobs > 1) {
  // Every job hashes each jobs-th document, so the big ones spread out.
  const parts = await Promise.all([...Array(jobs).keys()].map((i) => new Promise((ok, fail) => {
    const out = `${arg('out')}.${i}`;
    const args = process.argv.slice(1).map((a, n, all) => (all[n - 1] === '--jobs' ? '1' : all[n - 1] === '--out' ? out : a));
    spawn(process.execPath, [...args, '--shard', `${i}/${jobs}`], { stdio: ['ignore', 'ignore', 'inherit'] })
      .on('exit', (code) => (code ? fail(new Error(`job ${i} exited ${code}`)) : ok(JSON.parse(readFileSync(out, 'utf8')))));
  })));
  const all = Object.assign({}, ...parts);
  writeFileSync(arg('out'), JSON.stringify(all));
  console.log(`${Object.keys(all).length} documents, ${Object.values(all).reduce((a, r) => a + Object.keys(r).length, 0)} outputs`);
  process.exit(0);
}
const [shard, shards] = arg('shard', '0/1').split('/').map(Number);
(0, eval)(PIN_SOURCE);
const { localEngine } = await import(pathToFileURL(arg('engine')).href);
const files = readFileSync(arg('list'), 'utf8').split('\n').filter(Boolean);
const result = {};
for (const [n, f] of files.entries()) {
  if (n % shards !== shard) continue;
  // A new engine each time: the random ids start over per document, and must not meet an earlier one's.
  globalThis.__goldenReseed();
  const engine = localEngine();
  try { result[f] = await hashDocument(engine, "g", new Uint8Array(readFileSync(f)), { pages: Number(arg('pages', '4')) }); }
  catch (e) { result[f] = { crash: String(e).slice(0, 200) }; }
  await engine.destroy().catch(() => {});
  if (n % 50 === 0) console.log(`${n}/${files.length} ${(process.memoryUsage().rss / 1e6) | 0} MB`);
}
writeFileSync(arg('out'), JSON.stringify(result, null, 1));
console.log(`${files.length} documents, ${Object.values(result).reduce((a, r) => a + Object.keys(r).length, 0)} outputs`);
process.exit(0);
