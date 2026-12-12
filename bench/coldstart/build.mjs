// Builds the cold-start bench apps (production Vite builds) into bench/out/coldstart/dist/<app>.
//
//   node bench/coldstart/build.mjs [--pkg <unpacked bm-pdf-view>] [--apps pdfjs,engine,...]
//
// `bm-pdf-view` is the package as npm ships it: `pnpm pack` of packages/bm-pdf-view (built first
// with `pnpm build`), unpacked, unless --pkg names an unpacked package. The full viewer is the
// registry's `pdf-viewer` item as `shadcn add` copies it (registry/build, made here by
// registry/scripts/build-registry.mjs), compiled with Tailwind v4 like a consumer app.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
export const outDir = path.join(root, 'bench/out/coldstart');
export const ALL_APPS = ['pdfjs', 'pdfjs-viewer', 'engine', 'viewer'];

/** The bm-pdf-view package of a checkout (built) as npm ships it, unpacked. */
function packedPackage(checkout = root, name = 'pkg') {
  const dest = path.join(outDir, name);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const pkgDir = path.join(checkout, 'packages/bm-pdf-view');
  const out = execFileSync('pnpm', ['pack', '--pack-destination', dest], { cwd: pkgDir, encoding: 'utf8' });
  const tarball = path.join(dest, path.basename(out.trim().split('\n').pop()));
  execFileSync('tar', ['xzf', tarball, '-C', dest]);
  const unpacked = path.join(dest, 'package');
  // Its third-party dependencies, from the workspace install (an app's npm install would add them).
  fs.symlinkSync(path.join(pkgDir, 'node_modules'), path.join(unpacked, 'node_modules'), 'dir');
  return unpacked;
}

/**
 * Build `apps`. An app named `<app>@base` is `<app>` built against the bm-pdf-view of `base`,
 * another checkout (built), for before/after comparisons.
 */
export async function buildApps({ pkg, apps = ALL_APPS, base } = {}) {
  const pkgDir = pkg ? path.resolve(pkg) : packedPackage();
  const basePkgDir = apps.some((a) => a.endsWith('@base'))
    ? packedPackage(path.resolve(base ?? path.join(root, '../wt-cold-base')), 'pkg-base')
    : null;
  if (apps.some((a) => a.startsWith('viewer'))) {
    // Only registry/build is wanted: the script's other outputs are tracked files, kept as they are.
    const tracked = ['registry/registry.json', 'registry/README.md'].map((f) => path.join(root, f));
    const kept = tracked.map((f) => fs.readFileSync(f));
    execFileSync(process.execPath, [path.join(root, 'registry/scripts/build-registry.mjs')], { stdio: 'ignore' });
    tracked.forEach((f, i) => fs.writeFileSync(f, kept[i]));
  }
  const pdfjsDir = path.dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json')));
  const versions = {
    'bm-pdf-view': JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')).version,
    ...(basePkgDir ? { base: path.resolve(base ?? path.join(root, '../wt-cold-base')) } : {}),
    'pdfjs-dist': JSON.parse(fs.readFileSync(path.join(pdfjsDir, 'package.json'), 'utf8')).version,
  };
  // `bm-pdf-view` resolves to the unpacked package through its own exports map, and React from
  // this bench's install, also for the registry files outside this folder.
  const linkRoot = (dir, name) => {
    const link = path.join(outDir, name);
    fs.rmSync(link, { recursive: true, force: true });
    fs.mkdirSync(path.join(link, 'node_modules'), { recursive: true });
    fs.symlinkSync(dir, path.join(link, 'node_modules', 'bm-pdf-view'), 'dir');
    return link;
  };
  const redirect = (link) => ({
    name: 'bench:resolve',
    enforce: 'pre',
    async resolveId(id, importer, options) {
      const from = /^bm-pdf-view(\/|$)/.test(id)
        ? path.join(link, 'index.js')
        : /^(react|react-dom)(\/|$)/.test(id)
          ? path.join(here, 'apps', 'index.js')
          : null;
      if (from === null || importer === from) return null;
      return this.resolve(id, from, { ...options, skipSelf: true });
    },
  });
  const links = { '': linkRoot(pkgDir, 'resolve'), '@base': basePkgDir && linkRoot(basePkgDir, 'resolve-base') };
  const result = {};
  for (const app of apps) {
    const dist = path.join(outDir, 'dist', app);
    const [source, variant = ''] = app.split(/(?=@)/);
    const resolver = redirect(links[variant]);
    await build({
      root: path.join(here, 'apps', source),
      base: '/',
      logLevel: 'warn',
      configFile: false,
      plugins: source === 'viewer' ? [resolver, react(), tailwind()] : [resolver],
      resolve: {
        alias: [{ find: /^@\//, replacement: path.join(root, 'registry/build') + '/' }],
      },
      // BENCH_MINIFY=0: readable names in CPU profiles.
      build: { outDir: dist, emptyOutDir: true, target: 'es2022', minify: process.env.BENCH_MINIFY !== '0' },
    });
    if (app.startsWith('pdfjs')) {
      // The data files pdf.js fetches on demand (its docs: copy them next to the app).
      for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
        fs.cpSync(path.join(pdfjsDir, dir), path.join(dist, 'pdfjs', dir), { recursive: true });
      }
    }
    result[app] = dist;
  }
  fs.writeFileSync(path.join(outDir, 'versions.json'), JSON.stringify(versions, null, 2));
  return { dists: result, versions, pkgDir };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = Object.fromEntries(
    process.argv.slice(2).reduce((acc, a, i, all) => {
      if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1]?.startsWith('--') ? 'true' : (all[i + 1] ?? 'true')]);
      return acc;
    }, []),
  );
  const { dists, versions } = await buildApps({ pkg: args.pkg, apps: args.apps?.split(','), base: args.base });
  console.log(versions);
  for (const [app, dist] of Object.entries(dists)) console.log(app, dist);
}
