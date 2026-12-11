#!/usr/bin/env node
/**
 * Copies the built shadcn registry (registry/public/r, from `pnpm registry:build`) into the docs
 * output at /r/, so `npx shadcn add https://<site>/r/<item>.json` works from the same host.
 * Without a built registry it warns and leaves the site as it is.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = path.resolve(docs, '../registry/public/r');
const to = path.join(docs, '.vitepress/dist/r');

if (!fs.existsSync(path.join(from, 'registry.json')) && !fs.existsSync(from)) {
  console.warn(`[docs] no built registry at ${path.relative(process.cwd(), from)}: run \`pnpm registry:build\` first to serve /r/`);
  process.exit(0);
}
fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(from, to, { recursive: true });
const count = fs.readdirSync(to).filter((name) => name.endsWith('.json')).length;
console.log(`[docs] copied the registry (${count} files) to ${path.relative(process.cwd(), to)}`);
