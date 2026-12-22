#!/usr/bin/env node
// Every PDFium function the code names must be an export of the committed runtime, and the runtime
// must export exactly native/pdfium/bm/exported-functions.txt. An export the code stopped
// naming is only reported: it costs size, not correctness.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const list = (name) =>
  readFileSync(join(root, 'native/pdfium/bm', name), 'utf8')
    .trim()
    .split(',')
    .map((entry) => entry.trim().replace(/^_/, ''));
// The names are in the glues: Emscripten minifies them in the wasm itself.
const LIB = 'packages/engine/runtime/npm/wasm32/lib';
const glues = ['embedpdf.browser.js', 'embedpdf.node.js', 'embedpdf.node.cjs'].map((file) => {
  const code = readFileSync(join(root, LIB, file), 'utf8');
  return new Set(Array.from(code.matchAll(/Module\["_(\w+)"\]\s*=/g), ([, name]) => name));
});
const exported = new Set([...glues[0]].filter((name) => glues.every((glue) => glue.has(name))));
const shipped = list('exported-functions.txt');
const known = new Set(
  list('exported-functions.upstream.txt').filter((name) => /^E?FPDF|^EPDF|^FORM_|^FSDK/.test(name)),
);

const SKIP = new Set(['node_modules', 'dist', 'workers', 'lib', 'out', 'public', '.git']);
const TABLE = 'pdf-functions.generated.ts'; // names every function there is
const named = new Map();
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP.has(entry.name)) walk(path);
    } else if (/\.(ts|tsx|mts|mjs|cjs|js)$/.test(entry.name) && entry.name !== TABLE) {
      const code = readFileSync(path, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:'"])\/\/[^\n]*/g, '$1');
      for (const [word] of code.matchAll(/\w+/g)) {
        const name = word.replace(/^_/, '');
        if (known.has(name) && !named.has(name)) named.set(name, relative(root, path));
      }
    }
  }
};
for (const dir of ['packages', 'scripts', 'bench', 'examples', 'registry']) walk(join(root, dir));

const problems = [];
for (const [name, file] of named) {
  if (!exported.has(name)) problems.push(`${name} (${file}) is not exported by the runtime`);
}
for (const name of shipped) {
  if (!exported.has(name))
    problems.push(`${name} is in exported-functions.txt, not in the runtime`);
}
const listed = new Set(shipped);
for (const name of exported) {
  if (known.has(name) && !listed.has(name)) problems.push(`${name} is exported, but not listed`);
}
if (problems.length) {
  console.error(problems.join('\n'));
  console.error(
    '\nAdd what is missing to native/pdfium/bm/exported-functions.txt and link again (native/pdfium/bm/README.md).',
  );
  process.exit(1);
}
const unused = shipped.filter((name) => known.has(name) && !named.has(name));
console.log(
  `${named.size} PDFium functions named, all in the runtime (${shipped.length} exported).`,
);
if (unused.length) console.log(`exported but no longer named: ${unused.join(', ')}`);
