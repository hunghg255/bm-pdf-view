#!/usr/bin/env node
/**
 * Build `bm-pdf-view`: every `@bm-pdf-view/*` workspace module bundled into one package.
 *
 *   dist/                 one ES module and one declaration file per entry (scripts/entries.mjs),
 *                         and the chunks they share: a module is emitted once, so a class, token
 *                         or registry is the same object whichever entry it is imported from
 *   workers/              the engine's prebuilt workers (packages/engine/main/workers)
 *   runtime/              PDFium as WebAssembly and its glue (packages/engine/runtime/npm/wasm32)
 *   quickjs-variant/      which QuickJS build the form scripts run on (packages/core/js-sandbox)
 *
 * The engine finds its files by `new URL('../workers/…', import.meta.url)` from a dist chunk and
 * `new URL('./lib/embedpdf.wasm', import.meta.url)` from runtime/wasm-url.js, so the layout is
 * the one the workspace packages have. What depends on where the code runs is a package.json
 * `imports` entry (`#runtime`, `#inline-transport`, ...): see IMPORTS in scripts/entries.mjs.
 *
 * Third-party packages stay imports and are the package's `dependencies`; the build fails if
 * dist imports anything else.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAst } from 'rolldown/parseAst';
import { build } from 'tsdown';
import { IMPORTS, REWRITES, entries } from './entries.mjs';

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(pkgDir, '../..');
process.chdir(pkgDir);

execFileSync(process.execPath, ['scripts/entries.mjs', '--check'], { stdio: 'inherit' });
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const dependencies = Object.keys(pkg.dependencies ?? {});

const entry = { index: './src/index.ts' };
for (const { name } of entries()) entry[name] = `./src/${name}.ts`;

/** Workspace specifiers that become `imports` keys, and the `imports` keys themselves, stay external. */
const keepAsImport = {
  name: 'bm-pdf-view:imports',
  resolveId: {
    order: 'pre',
    handler(id) {
      if (REWRITES[id]) return { id: REWRITES[id], external: true };
      if (id in IMPORTS) return { id, external: true };
      return null;
    },
  },
};

for (const dir of ['dist', 'workers', 'runtime', 'quickjs-variant']) fs.rmSync(dir, { recursive: true, force: true });

await build({
  entry,
  format: ['esm'],
  platform: 'neutral',
  target: 'es2022',
  tsconfig: 'tsconfig.build.json',
  dts: { generator: 'tsgo' },
  sourcemap: false,
  exports: false,
  deps: {
    alwaysBundle: [/^@bm-pdf-view\//],
    neverBundle: [...dependencies.map((name) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?:/|$)`)), /^#/],
    onlyBundle: false,
    dts: { alwaysBundle: [/^@bm-pdf-view\//] },
  },
  plugins: [keepAsImport],
  outputOptions: {
    // Chunks sit beside the entries, directly in dist/: the engine's `../workers/` URLs and
    // `movedWithoutFiles` both count on it.
    chunkFileNames: '[name]-[hash].js',
  },
  logLevel: 'warn',
  suppressWarnings: ['The `tsgo` generator on TypeScript 7.0 is deprecated'],
  config: false,
  name: 'bm-pdf-view',
});

// ── declaration fix-up ──────────────────────────────────────────────────────
// rolldown-plugin-dts imports zod's `infer` as `__Infer` (a type keyword can't be a local name)
// but leaves `infer as X` in the chunk's export list, which then names nothing.
for (const file of fs.readdirSync('dist').filter((f) => f.endsWith('.d.ts'))) {
  const full = path.join('dist', file);
  const text = fs.readFileSync(full, 'utf8');
  if (!/\binfer as __Infer\b/.test(text)) continue;
  const fixed = text.replace(/^export \{[^\n]*\};?$/gm, (line) => line.replace(/\binfer as (?!__Infer\b)/g, '__Infer as '));
  if (fixed !== text) fs.writeFileSync(full, fixed);
}

// ── the files shipped as they are ──────────────────────────────────────────
const engineWorkers = path.join(repo, 'packages/engine/main/workers');
const wasm32 = path.join(repo, 'packages/engine/runtime/npm/wasm32');
const jsSandbox = path.join(repo, 'packages/core/js-sandbox');

/** Copy `from` to `to`, applying [search, replace] pairs to a text file; each must match. */
function copy(from, to, replacements = []) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (replacements.length === 0) return fs.copyFileSync(from, to);
  let text = fs.readFileSync(from, 'utf8');
  for (const [search, replace] of replacements) {
    if (!text.includes(search)) throw new Error(`${path.relative(repo, from)}: "${search}" not found`);
    text = text.replaceAll(search, replace);
  }
  fs.writeFileSync(to, text);
}

for (const file of ['embedpdf-worker.js', 'embedpdf-worker.source.js', 'embedpdf-worker.source.d.ts', 'encoder-worker.js', 'dev-wasm.none.js', 'dev-wasm.d.ts']) {
  copy(path.join(engineWorkers, file), path.join('workers', file));
}
copy(path.join(engineWorkers, 'dev-wasm.js'), 'workers/dev-wasm.js', [
  ["'@bm-pdf-view/engine-runtime-wasm32/wasm-inline'", "'#wasm-inline'"],
]);
// The browser build hands over to the Node one where it runs in Node anyway.
copy(path.join(engineWorkers, 'inline-transport.js'), 'workers/inline-transport.js', [
  ["['@bm-pdf-view/engine', 'workers', 'inline-transport.node.js']", "['bm-pdf-view', 'engine', 'workers', 'inline-transport.node.js']"],
]);
// The Node build imports the engine's runtime and services: the same chunks as every entry.
copy(path.join(engineWorkers, 'inline-transport.node.js'), 'workers/inline-transport.node.js', [
  ['"@bm-pdf-view/engine-runtime"', '"../dist/engine-runtime.js"'],
  ['"@bm-pdf-view/engine-services"', '"../dist/engine-services.js"'],
]);
for (const file of ['embedpdf.d.ts', 'wasm-url.js', 'wasm-url.d.ts', 'wasm-inline.d.ts', 'NOTICE.md']) {
  copy(path.join(wasm32, file), path.join('runtime', file));
}
for (const file of fs.readdirSync(path.join(wasm32, 'lib'))) {
  copy(path.join(wasm32, 'lib', file), path.join('runtime/lib', file));
}
for (const file of fs.readdirSync(path.join(jsSandbox, 'quickjs-variant'))) {
  copy(path.join(jsSandbox, 'quickjs-variant', file), path.join('quickjs-variant', file));
}

// ── what the package imports: its dependencies, its own files and `imports` ──
/** Every module specifier in a file: imports, re-exports, `import()` and `import('x')` types. */
function specifiers(file) {
  const text = fs.readFileSync(file, 'utf8');
  const program = parseAst(text, { lang: file.endsWith('.ts') ? 'ts' : 'js', sourceType: 'module' }, file);
  const found = [];
  const literal = (node) => (node?.type === 'Literal' && typeof node.value === 'string' ? node.value : undefined);
  const visit = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (/^(?:Import|ExportNamed|ExportAll)Declaration$|^ImportExpression$/.test(node.type)) {
      const id = literal(node.source);
      if (id) found.push(id);
    } else if (node.type === 'TSImportType') {
      const id = literal(node.argument?.literal ?? node.argument ?? node.source);
      if (id) found.push(id);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach((child) => child && typeof child === 'object' && visit(child));
      else if (value && typeof value === 'object' && typeof value.type === 'string') visit(value);
    }
  };
  visit(program);
  return found;
}

const problems = [];
const shipped = (dir) =>
  fs.readdirSync(dir, { recursive: true }).filter((f) => /\.(?:js|d\.ts)$/.test(f)).map((f) => path.join(dir, f));
for (const file of ['dist', 'workers', 'quickjs-variant'].flatMap(shipped)) {
  for (const id of specifiers(file)) {
    if (id.startsWith('.') || id.startsWith('node:') || id in IMPORTS) continue;
    const name = id.startsWith('@') ? id.split('/').slice(0, 2).join('/') : id.split('/')[0];
    if (dependencies.includes(name)) continue;
    problems.push(`${file}: imports "${id}"`);
  }
}
if (problems.length) {
  throw new Error(`bm-pdf-view imports what it doesn't depend on:\n  ${[...new Set(problems)].join('\n  ')}`);
}

const size = (dir) =>
  fs.readdirSync(dir, { recursive: true }).reduce((sum, f) => {
    const stat = fs.statSync(path.join(dir, f));
    return stat.isFile() ? sum + stat.size : sum;
  }, 0);
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;
console.log(
  `bm-pdf-view: ${Object.keys(entry).length} entries; dist ${mb(size('dist'))}, workers ${mb(size('workers'))}, runtime ${mb(size('runtime'))}`,
);
