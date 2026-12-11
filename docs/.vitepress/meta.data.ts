/**
 * Build-time data for the reference pages, read from the repository so the docs never drift:
 *
 * - the registry items, from `registry/registry.json` (what `pnpm registry:build` writes);
 * - the entry points of the `bm-pdf-view` npm package, from its `package.json` `exports`, each
 *   with the description of the workspace package it re-exports.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REGISTRY_JSON = path.join(ROOT, 'registry/registry.json');

export interface RegistryItemRow {
  name: string;
  type: string;
  title: string;
  description: string;
  dependencies: string[];
  registryDependencies: string[];
}

export interface EntryPointRow {
  /** `bm-pdf-view/plugin-render` */
  entry: string;
  /** The workspace package it re-exports, when it re-exports one. */
  source: string | null;
  description: string;
}

export interface Meta {
  registry: RegistryItemRow[];
  entries: EntryPointRow[];
}

interface PackageJson {
  name?: string;
  description?: string;
  exports?: Record<string, unknown>;
}

const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8')) as T;

/** Every package.json under packages/, skipping node_modules and dist. */
function workspacePackages(): Map<string, { dir: string; json: PackageJson }> {
  const found = new Map<string, { dir: string; json: PackageJson }>();
  const walk = (dir: string, depth: number) => {
    if (depth > 5) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
      const child = path.join(dir, entry.name);
      const manifest = path.join(child, 'package.json');
      if (fs.existsSync(manifest)) {
        const json = readJson<PackageJson>(manifest);
        if (json.name) found.set(json.name, { dir: child, json });
      }
      walk(child, depth + 1);
    }
  };
  walk(path.join(ROOT, 'packages'), 0);
  return found;
}

function registryRows(): RegistryItemRow[] {
  if (!fs.existsSync(REGISTRY_JSON)) return [];
  const registry = readJson<{ items: Array<Record<string, unknown>> }>(REGISTRY_JSON);
  const nameOf = (dependency: string) => dependency.replace(/^.*\//, '').replace(/\.json$/, '');
  return registry.items
    .map((item) => ({
      name: String(item.name),
      type: String(item.type ?? '').replace(/^registry:/, ''),
      title: String(item.title ?? item.name),
      description: String(item.description ?? ''),
      dependencies: ((item.dependencies as string[] | undefined) ?? []).slice().sort(),
      registryDependencies: ((item.registryDependencies as string[] | undefined) ?? []).map(nameOf).sort(),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The first file a conditional export points at. */
function targetOf(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of ['development', 'source', 'import', 'default', 'types']) {
      const found = key in record ? targetOf(record[key]) : null;
      if (found) return found;
    }
  }
  return null;
}

/** Trim descriptions written for the upstream project. */
const clean = (text: string) => text.replace(/\bEmbedPDF's\b/g, 'the').replace(/\bfor EmbedPDF\b/g, '').replace(/\bEmbedPDF\b/g, 'bm-pdf-view').replace(/\s+([:.,])/g, '$1').replace(/,:/g, ':').trim();

function entryRows(): EntryPointRow[] {
  const packages = workspacePackages();
  const umbrella = packages.get('bm-pdf-view');
  if (!umbrella?.json.exports) return [];
  const rows: EntryPointRow[] = [];
  for (const [key, value] of Object.entries(umbrella.json.exports)) {
    if (key === './package.json' || key.endsWith('.css') || key.includes('*')) continue;
    const entry = key === '.' ? 'bm-pdf-view' : `bm-pdf-view/${key.replace(/^\.\//, '')}`;
    const target = targetOf(value);
    let source: string | null = null;
    if (target) {
      const file = path.join(umbrella.dir, target);
      const candidates = [file, file.replace(/\.js$/, '.ts'), file.replace(/^(.*)\/dist\//, '$1/src/').replace(/\.m?js$/, '.ts')];
      const text = candidates.filter((candidate) => fs.existsSync(candidate)).map((candidate) => fs.readFileSync(candidate, 'utf8'))[0] ?? '';
      source = /from ['"](@bm-pdf-view\/[^'"]+)['"]/.exec(text)?.[1] ?? null;
    }
    const sourcePackage = source ? source.split('/').slice(0, 2).join('/') : null;
    const description = sourcePackage ? clean(packages.get(sourcePackage)?.json.description ?? '') : '';
    rows.push({ entry, source, description });
  }
  return rows;
}

export default {
  // No `watch`: globs that leave docs/ make VitePress crawl the whole workspace.
  load(): Meta {
    return { registry: registryRows(), entries: entryRows() };
  },
};
