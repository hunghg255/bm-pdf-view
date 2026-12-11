#!/usr/bin/env node
/**
 * The entry points of `bm-pdf-view`, the one package published to npm, derived from the
 * workspace's `@bm-pdf-view/*` packages (all private): every subpath one of them exports becomes
 * `bm-pdf-view/<package>[/<subpath>]`, so `@bm-pdf-view/plugin-render/contract` is
 * `bm-pdf-view/plugin-render/contract`.
 *
 * Writes `src/<entry>.ts` (a re-export of the workspace module) and package.json `exports`
 * (source, for the workspace), `publishConfig.exports` (dist, for npm) and `dependencies` (the
 * third-party packages the bundled code imports). `--check` fails instead of writing when
 * anything is out of date (CI runs it through the build).
 *
 *   node scripts/entries.mjs           regenerate
 *   node scripts/entries.mjs --check   verify
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(pkgDir, '../..');
const SCOPE = '@bm-pdf-view/';
const check = process.argv.includes('--check');

/**
 * Specifiers the bundle leaves to package.json `imports` instead of inlining: the engine's
 * runtime files (WebAssembly, its glue, the prebuilt workers) ship verbatim beside dist/, and the
 * modules whose target depends on where the code runs.
 */
export const IMPORTS = {
  // The engine with no worker: a self-contained module for a browser, the module as it is for Node.
  '#inline-transport': {
    node: './workers/inline-transport.node.js',
    browser: './workers/inline-transport.js',
    default: './workers/inline-transport.node.js',
  },
  // The inline wasm for a dev server that prebundled the package without its files.
  '#dev-wasm': {
    types: './workers/dev-wasm.d.ts',
    development: './workers/dev-wasm.js',
    default: './workers/dev-wasm.none.js',
  },
  // workers/embedpdf-worker.js as a string, for the blob: worker delivery.
  '#worker-source': {
    types: './workers/embedpdf-worker.source.d.ts',
    default: './workers/embedpdf-worker.source.js',
  },
  // PDFium's Emscripten glue, for browsers and Node.
  '#runtime': {
    types: './runtime/embedpdf.d.ts',
    node: './runtime/lib/embedpdf.node.js',
    default: './runtime/lib/embedpdf.browser.js',
  },
  // `new URL('./lib/embedpdf.wasm', import.meta.url)`: the app's bundler emits the wasm.
  '#wasm-url': { types: './runtime/wasm-url.d.ts', default: './runtime/wasm-url.js' },
  // embedpdf.wasm gzipped and base64-encoded, for `bm-pdf-view/engine/portable`.
  '#wasm-inline': { types: './runtime/wasm-inline.d.ts', default: './runtime/lib/wasm-inline.js' },
  // QuickJS for the form scripts: wasm inlined in a browser, read from a file elsewhere.
  '#quickjs-variant': {
    types: './quickjs-variant/index.d.ts',
    browser: './quickjs-variant/browser.js',
    default: './quickjs-variant/wasmfile.js',
  },
};

/** Workspace specifiers rewritten to an `IMPORTS` key (and kept external) by the build. */
export const REWRITES = {
  '@bm-pdf-view/engine-runtime-wasm32': '#runtime',
  '@bm-pdf-view/engine-runtime-wasm32/wasm-url': '#wasm-url',
  '@bm-pdf-view/engine-runtime-wasm32/wasm-inline': '#wasm-inline',
  '@bm-pdf-view/engine/dev-wasm': '#dev-wasm',
  '@bm-pdf-view/engine/worker-source': '#worker-source',
};

/** Files the package ships beside dist/, exported as they are. */
const RAW_EXPORTS = {
  './engine/worker-source': {
    types: './workers/embedpdf-worker.source.d.ts',
    default: './workers/embedpdf-worker.source.js',
  },
  './engine/workers/embedpdf-worker.js': './workers/embedpdf-worker.js',
  './engine/workers/encoder-worker.js': './workers/encoder-worker.js',
  './engine/workers/inline-transport.node.js': './workers/inline-transport.node.js',
  './engine-runtime-wasm32': {
    types: './runtime/embedpdf.d.ts',
    node: './runtime/lib/embedpdf.node.js',
    default: './runtime/lib/embedpdf.browser.js',
  },
  './engine-runtime-wasm32/embedpdf.wasm': './runtime/lib/embedpdf.wasm',
  './engine-runtime-wasm32/wasm-url': {
    types: './runtime/wasm-url.d.ts',
    default: './runtime/wasm-url.js',
  },
  './engine-runtime-wasm32/wasm-inline': {
    types: './runtime/wasm-inline.d.ts',
    default: './runtime/lib/wasm-inline.js',
  },
};

/** Subpaths not turned into entries: raw files (above), TS source, data files. */
const SKIP = new Set([
  '@bm-pdf-view/engine/worker-entry', // TypeScript source for custom worker builds
  '@bm-pdf-view/engine/worker-source',
  '@bm-pdf-view/engine/dev-wasm',
  '@bm-pdf-view/engine/workers/embedpdf-worker.js',
  '@bm-pdf-view/engine/workers/encoder-worker.js',
  '@bm-pdf-view/engine/workers/inline-transport.node.js',
]);
const DATA_FILE = /\.(?:ttf|otf|pdf|wasm|json)$/;

/** Extra export conditions per entry, written before `types`/`default`. */
const CONDITIONS = {
  // Toolchains that can't take es2022 (Angular's own condition) land on the portable engine.
  engine: { es2020: './dist/engine.portable.js' },
};

function workspacePackages() {
  const files = execSync('git ls-files "packages/**/package.json"', { cwd: repo, encoding: 'utf8' })
    .trim()
    .split('\n');
  return files
    .map((file) => ({ dir: path.join(repo, path.dirname(file)), pkg: readJson(path.join(repo, file)) }))
    .filter(({ pkg }) => pkg.name?.startsWith(SCOPE));
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** The workspace packages `bm-pdf-view` bundles: every one but the React UI and the build tooling. */
export function bundledPackages() {
  return workspacePackages().filter(
    ({ dir }) => !/[/\\]packages[/\\](?:react|viewer)(?:[/\\]|$)/.test(dir),
  );
}

/** The source file a subpath of a workspace package names, for spotting a default export. */
function sourceOf(dir, pkg, subpath) {
  const value = pkg.exports?.[subpath];
  const target =
    typeof value === 'string'
      ? value
      : (value?.development ?? value?.import ?? value?.default ?? value?.types);
  return target ? path.join(dir, target) : undefined;
}

const hasDefaultExport = (file) =>
  !!file && fs.existsSync(file) && /export\s+default\b|as\s+default\b/.test(fs.readFileSync(file, 'utf8'));

export function entries() {
  const out = [];
  for (const { dir, pkg } of bundledPackages()) {
    if (pkg.name === '@bm-pdf-view/engine-runtime-wasm32') continue; // shipped as files
    const short = pkg.name.slice(SCOPE.length);
    const map = pkg.publishConfig?.exports ?? pkg.exports ?? {};
    for (const subpath of Object.keys(map)) {
      if (subpath === './package.json' || DATA_FILE.test(subpath)) continue;
      const specifier = subpath === '.' ? pkg.name : `${pkg.name}/${subpath.slice(2)}`;
      if (SKIP.has(specifier)) continue;
      const name = subpath === '.' ? short : `${short}.${subpath.slice(2).replaceAll('/', '.')}`;
      const exported = subpath === '.' ? `./${short}` : `./${short}/${subpath.slice(2)}`;
      out.push({ name, specifier, exported, hasDefault: hasDefaultExport(sourceOf(dir, pkg, subpath)) });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** The third-party dependencies of the bundled packages, with their ranges. */
export function thirdPartyDependencies() {
  const deps = {};
  for (const { pkg } of bundledPackages()) {
    for (const [name, range] of Object.entries(pkg.dependencies ?? {})) {
      if (name.startsWith(SCOPE)) continue;
      if (deps[name] && deps[name] !== range) {
        throw new Error(`${name}: two ranges in the workspace (${deps[name]}, ${range})`);
      }
      deps[name] = range;
    }
  }
  return Object.fromEntries(Object.entries(deps).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * tsconfig `paths` naming each workspace module's source, so the declaration build compiles them
 * as part of this program: tsgo writes no declarations for a file it reached through
 * node_modules, which is where the workspace links them.
 */
export function tsconfigPaths() {
  const paths = {};
  for (const { dir, pkg } of bundledPackages()) {
    for (const subpath of Object.keys(pkg.exports ?? {})) {
      if (subpath === './package.json' || DATA_FILE.test(subpath)) continue;
      const specifier = subpath === '.' ? pkg.name : `${pkg.name}/${subpath.slice(2)}`;
      if (SKIP.has(specifier) || REWRITES[specifier]) continue;
      const file = sourceOf(dir, pkg, subpath);
      if (!file || !/\.(?:ts|tsx|js)$/.test(file)) continue;
      paths[specifier] = [path.relative(pkgDir, file).split(path.sep).join('/')];
    }
  }
  return Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b)));
}

function entrySource({ specifier, hasDefault }) {
  return (
    `// GENERATED by scripts/entries.mjs: ${specifier} as a bm-pdf-view subpath.\n` +
    `export * from '${specifier}';\n` +
    (hasDefault ? `export { default } from '${specifier}';\n` : '')
  );
}

function generate() {
  const list = entries();
  const files = new Map(list.map((entry) => [`${entry.name}.ts`, entrySource(entry)]));

  const pkgFile = path.join(pkgDir, 'package.json');
  const pkg = readJson(pkgFile);
  const devExports = { '.': './src/index.ts' };
  const distExports = { '.': { types: './dist/index.d.ts', default: './dist/index.js' } };
  for (const { name, exported } of list) {
    devExports[exported] = `./src/${name}.ts`;
    distExports[exported] = {
      ...(CONDITIONS[name] ?? {}),
      types: `./dist/${name}.d.ts`,
      default: `./dist/${name}.js`,
    };
  }
  Object.assign(devExports, RAW_EXPORTS, { './package.json': './package.json' });
  Object.assign(distExports, RAW_EXPORTS, { './package.json': './package.json' });
  const devDependencies = {
    ...Object.fromEntries(bundledPackages().map(({ pkg: p }) => [p.name, 'workspace:*']).sort()),
    ...Object.fromEntries(
      Object.entries(pkg.devDependencies ?? {}).filter(([name]) => !name.startsWith(SCOPE) || name === '@bm-pdf-view/tooling-build'),
    ),
  };
  const next = {
    ...pkg,
    exports: devExports,
    imports: IMPORTS,
    dependencies: thirdPartyDependencies(),
    devDependencies: Object.fromEntries(Object.entries(devDependencies).sort(([a], [b]) => a.localeCompare(b))),
    publishConfig: { ...pkg.publishConfig, exports: distExports },
  };
  const tsconfigBuild = {
    $comment: 'GENERATED by scripts/entries.mjs: the declaration build (scripts/build.mjs).',
    extends: './tsconfig.json',
    compilerOptions: { paths: tsconfigPaths() },
    include: ['src'],
  };
  files.set('../tsconfig.build.json', JSON.stringify(tsconfigBuild, null, 2) + '\n');
  return { files, pkgFile, pkgText: JSON.stringify(next, null, 2) + '\n' };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { files, pkgFile, pkgText } = generate();
  const srcDir = path.join(pkgDir, 'src');
  const stale = [];
  const existing = fs.readdirSync(srcDir).filter((f) => f.endsWith('.ts') && f !== 'index.ts');
  for (const file of existing) if (!files.has(file)) stale.push(`src/${file} (remove)`);
  // files holds src/<entry>.ts and ../tsconfig.build.json (relative to src/).
  for (const [file, text] of files) {
    const target = path.join(srcDir, file);
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== text) stale.push(`src/${file}`);
  }
  if (fs.readFileSync(pkgFile, 'utf8') !== pkgText) stale.push('package.json');
  if (check) {
    if (stale.length) {
      console.error(`bm-pdf-view entries are out of date (run node scripts/entries.mjs):\n  ${stale.join('\n  ')}`);
      process.exit(1);
    }
    console.log(`bm-pdf-view entries: ${files.size + 1} up to date`);
  } else {
    for (const file of existing) if (!files.has(file)) fs.rmSync(path.join(srcDir, file));
    for (const [file, text] of files) fs.writeFileSync(path.join(srcDir, file), text);
    fs.writeFileSync(pkgFile, pkgText);
    console.log(`bm-pdf-view entries: ${files.size + 1} written (${stale.length} changed)`);
  }
}
