// The smallest pdf.js viewer: pdfjs-dist's PDFViewer component (virtualized pages, text layer,
// links) in a scrolling container, as its "simpleviewer" example sets it up. Page 1 is shown when
// the viewer reports it rendered.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { EventBus, PDFLinkService, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs';
import 'pdfjs-dist/web/pdf_viewer.css';

import { mark, onOpenAgain, pdfUrl, pixelsShown } from '../shared.js';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
mark('start');
const container = document.getElementById('viewerContainer');
const eventBus = new EventBus();
const linkService = new PDFLinkService({ eventBus });
const viewer = new PDFViewer({ container, eventBus, linkService });
linkService.setViewer(viewer);
window.__viewer = viewer;

eventBus.on('pagesinit', () => {
  viewer.currentScaleValue = 'page-width';
});
let shown = false;
eventBus.on('pagerendered', (event) => {
  if (shown || event.pageNumber !== 1) return;
  shown = true;
  mark('rendered');
  pixelsShown({ pages: viewer.pagesCount });
});

async function show() {
  shown = false;
  const doc = await pdfjs.getDocument({
    url: pdfUrl,
    cMapUrl: '/pdfjs/cmaps/',
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
    iccUrl: '/pdfjs/iccs/',
  }).promise;
  mark('open');
  viewer.setDocument(doc);
  linkService.setDocument(doc, null);
}

onOpenAgain(show);
await show();
