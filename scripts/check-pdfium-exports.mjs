#!/usr/bin/env node
// The committed runtime must export every PDFium function its types offer
// (`PdfFunctions`, which apps reach through bm-pdf-view/engine-runtime), and exactly
// native/pdfium/bm/exported-functions.txt. 0.6.0 left out what this repository does not
// call, and broke an app that did.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

const listed = new Set(
  read('native/pdfium/bm/exported-functions.txt')
    .trim()
    .split(',')
    .map((entry) => entry.trim().replace(/^_/, '')),
);
const typed = Array.from(
  read('packages/engine/runtime/src/core/pdf-functions.generated.ts').matchAll(
    /^ {2}((?:EPDF|FPDF|FORM_|FSDK)\w*): \(/gm,
  ),
  ([, name]) => name,
);
const problems = typed.length ? [] : ['no functions found in pdf-functions.generated.ts'];
for (const name of typed) {
  if (!listed.has(name)) problems.push(`${name} has a type, but is not in exported-functions.txt`);
}
for (const file of ['embedpdf.browser.js', 'embedpdf.node.js', 'embedpdf.node.cjs']) {
  // The names are in the glues: Emscripten minifies them in the wasm itself.
  const glue = read(`packages/engine/runtime/npm/wasm32/lib/${file}`);
  const exported = new Set(
    Array.from(glue.matchAll(/Module\["_(\w+)"\]\s*=/g), ([, name]) => name),
  );
  for (const name of listed) {
    if (!exported.has(name)) problems.push(`${name} is not exported by ${file}`);
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  console.error('\nLink the runtime again with the whole list (native/pdfium/bm/README.md).');
  process.exit(1);
}
console.log(`${typed.length} PDFium functions typed, all exported by the runtime.`);
