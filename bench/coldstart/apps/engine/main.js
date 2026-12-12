// bm-pdf-view's engine alone, as its README shows it: fetch the PDF, open it, page 1 drawn on a
// canvas. `?warmup`: the engine boots at app start (`engine.warmup()`), not at the first open.
import { localEngine } from 'bm-pdf-view/engine';

import { has, mark, onOpenAgain, pageWidth, pdfUrl, pixelsShown } from '../shared.js';

mark('start');
const engine = localEngine();
if (has('warmup')) engine.warmup();

async function show(first) {
  const bytes = new Uint8Array(await (await fetch(pdfUrl)).arrayBuffer());
  if (first) mark('fetched');
  const doc = await engine.open({ kind: 'bytes', bytes });
  if (first) mark('open');
  const { pages } = await doc.pages.list();
  const image = await doc
    .page(pages[0].ref)
    .render.image({ viewport: { kind: 'width', width: pageWidth }, format: 'bitmap' });
  if (first) mark('rendered');
  const canvas = document.getElementById('page');
  const bitmap = image.source.bitmap;
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  pixelsShown({ pages: pages.length });
}

onOpenAgain(() => show(false));
await show(true);
