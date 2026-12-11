#!/usr/bin/env node
// Downloads the large test fixtures (PDFs, fonts) that are not committed to
// git, from the upstream EmbedPDF repository at the pinned commit, and checks
// each file's SHA-256. Run with `pnpm fixtures`.
//
// FIXTURES_CACHE=<dir> keeps a copy of each file there, named by its SHA-256, and fills the
// fixtures from it before downloading (CI caches that directory).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(root, 'scripts/fixtures.json'), 'utf8'));
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

const cache = process.env.FIXTURES_CACHE;
if (cache) mkdirSync(cache, { recursive: true });

let fetched = 0;
let cached = 0;
await Promise.all(
  manifest.files.map(async (file) => {
    const target = join(root, file.path);
    if (existsSync(target) && sha(readFileSync(target)) === file.sha256) return;
    const copy = cache && join(cache, file.sha256);
    if (copy && existsSync(copy) && sha(readFileSync(copy)) === file.sha256) {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, readFileSync(copy));
      cached++;
      return;
    }
    const url = `https://raw.githubusercontent.com/${manifest.upstreamRepo}/${manifest.commit}/${file.upstream}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    let buf = Buffer.from(await res.arrayBuffer());
    // A text fixture can be adapted to the fork: `rewrite` is a list of [from, to] replacements.
    for (const [from, to] of file.rewrite ?? []) buf = Buffer.from(buf.toString('utf8').replaceAll(from, to));
    if (sha(buf) !== file.sha256) throw new Error(`${file.path}: checksum mismatch`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, buf);
    if (copy) writeFileSync(copy, buf);
    fetched++;
  }),
);
console.log(
  `fixtures: ${fetched} downloaded, ${cached} from the cache, ${manifest.files.length - fetched - cached} already present`,
);
