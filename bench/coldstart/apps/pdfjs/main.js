// pdf.js as its docs show it: pdfjs-dist with its standard worker, page 1 drawn on a canvas.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

import { mark, onOpenAgain, pageWidth, pdfUrl, pixelsShown } from '../shared.js';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
mark('start');

async function show(first) {
  const doc = await pdfjs.getDocument({
    url: pdfUrl,
    // The data files pdf.js loads on demand, served next to the app (the bench copies them).
    cMapUrl: '/pdfjs/cmaps/',
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
    iccUrl: '/pdfjs/iccs/',
  }).promise;
  if (first) mark('open');
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: pageWidth / page.getViewport({ scale: 1 }).width });
  const canvas = document.getElementById('page');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  if (first) mark('rendered');
  pixelsShown({ pages: doc.numPages });
}

onOpenAgain(() => show(false));
await show(true);
