#!/usr/bin/env node
// The npm package as a consumer gets it: packs packages/bm-pdf-view (after `pnpm build`), installs
// the tarball alone into a fresh temporary project with npm, then
//   - imports every subpath in plain Node,
//   - typechecks an import of every subpath (strict, skipLibCheck off, nodenext and bundler),
//   - opens a PDF and renders page 1 to PNG in Node,
//   - checks that a module is the same object whichever subpath it comes from.
// Run with `pnpm check:package`. KEEP=1 keeps the temporary project.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const work = mkdtempSync(join(tmpdir(), 'bm-pdf-view-check-'));
const run = (cmd, args, cwd = work) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
const log = (msg) => console.log(`[check-package] ${msg}`);

try {
  run('pnpm', ['pack', '--pack-destination', work], join(root, 'packages/bm-pdf-view'));
  const tarball = readdirSync(work).find((f) => f.endsWith('.tgz'));
  log(`packed ${tarball}`);
  writeFileSync(join(work, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }));
  run('npm', ['install', '--no-audit', '--no-fund', `./${tarball}`, 'typescript@^5.9', '@types/node@^22']);
  const installed = readdirSync(join(work, 'node_modules')).filter((n) => n.startsWith('@bm-pdf-view'));
  if (installed.length) throw new Error(`the install pulled in ${installed.join(', ')}`);

  const pkg = JSON.parse(readFileSync(join(work, 'node_modules/bm-pdf-view/package.json'), 'utf8'));
  const subpaths = Object.keys(pkg.exports)
    .filter((k) => k !== './package.json' && !/\.(?:js|wasm)$/.test(k))
    .map((k) => `bm-pdf-view${k.slice(1)}`);

  writeFileSync(
    join(work, 'all.ts'),
    subpaths.map((s, i) => `import * as m${i} from '${s}';`).join('\n') +
      `\nexport const all = [${subpaths.map((_, i) => `m${i}`).join(', ')}];\n`,
  );
  for (const [module, resolution] of [['nodenext', 'nodenext'], ['esnext', 'bundler']]) {
    run('npx', ['tsc', '--noEmit', '--strict', '--skipLibCheck', 'false', '--target', 'es2022', '--lib', 'es2022,dom,dom.iterable',
      '--types', 'node', '--module', module, '--moduleResolution', resolution, 'all.ts']);
  }
  log(`${subpaths.length} subpaths typecheck (nodenext, bundler)`);

  cpSync(join(root, 'packages/engine/main/test/fixtures/hello_world.pdf'), join(work, 'hello.pdf'));
  writeFileSync(
    join(work, 'run.mjs'),
    `import { readFile } from 'node:fs/promises';
const subpaths = ${JSON.stringify(subpaths)};
for (const s of subpaths) await import(s);
const same = async (a, b) => { const x = await import(a), y = await import(b);
  const shared = Object.keys(y).filter((k) => k in x);
  if (!shared.length || shared.some((k) => x[k] !== y[k])) throw new Error(a + ' and ' + b + ' hold different copies'); };
await same('bm-pdf-view', 'bm-pdf-view/core');
await same('bm-pdf-view/engine', 'bm-pdf-view/engine-core');
await same('bm-pdf-view/plugin-render', 'bm-pdf-view/plugin-render/contract');
const { localEngine } = await import('bm-pdf-view/engine');
const engine = localEngine();
const doc = await engine.open({ kind: 'bytes', id: 'check', bytes: new Uint8Array(await readFile('hello.pdf')) });
const { pages } = await doc.pages.list();
const image = await doc.page(pages[0].ref).render.image({ viewport: { kind: 'width', width: 200 } });
const bytes = image.source.bytes;
if (image.format !== 'png' || bytes[1] !== 0x50 || bytes.length < 500) throw new Error('page 1 did not render');
await engine.destroy();
console.log(subpaths.length + ' subpaths import; page 1 rendered: ' + image.width + 'x' + image.height + ' PNG, ' + bytes.length + ' bytes');
`,
  );
  log(run('node', ['run.mjs']).trim());
  log('PASS');
} finally {
  if (process.env.KEEP) log(`kept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}
