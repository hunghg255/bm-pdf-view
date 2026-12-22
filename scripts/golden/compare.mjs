#!/usr/bin/env node
// node scripts/golden/compare.mjs <base.json> <new.json>: exit 1 on any output that differs.
import { readFileSync } from 'node:fs';
const [a, b] = process.argv.slice(2, 4).map((f) => JSON.parse(readFileSync(f, 'utf8')));
let same = 0, errors = 0;
const diffs = [];
for (const f of new Set([...Object.keys(a), ...Object.keys(b)]))
  for (const k of new Set([...Object.keys(a[f] ?? {}), ...Object.keys(b[f] ?? {})])) {
    const [x, y] = [a[f]?.[k], b[f]?.[k]];
    if (x === y) { same++; if (/^error|undefined/.test(x)) errors++; } else diffs.push(`${f}\n    ${k}\n      base ${x}\n      new  ${y}`);
  }
console.log(`${Object.keys(a).length} documents: ${same} outputs identical (${errors} of them the same error), ${diffs.length} different`);
for (const d of diffs.slice(0, Number(process.env.SHOW ?? 15))) console.log('  ' + d);
process.exit(diffs.length || !same ? 1 : 0);
