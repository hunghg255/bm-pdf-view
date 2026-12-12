// bm-pdf-view's complete viewer (the registry's `pdf-viewer` item, as `shadcn add` copies it) in a
// React app. Page 1 is shown when its picture is on the page's canvas (or <img>).
//   ?shared  the app's one engine (`sharedEngine()`, booted at app start by `preloadEngine()`)
//            instead of the viewer's own, made on mount
//   ?again   once page 1 is shown, the viewer is unmounted and mounted again on the document
import { createRoot } from 'react-dom/client';
import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';
import * as engines from '@/lib/bm-pdf-view/engine';

import { PAGE_BOX_SELECTOR, isPainted } from '../../../browser/metrics.mjs';
import { has, mark, onOpenAgain, pdfUrl, pixelsShown } from '../shared.js';

mark('start');
// Not every registry version has `preloadEngine`; the bench builds older ones too.
const shared = has('shared') ? engines.sharedEngine() : undefined;
if (shared) shared.warmup();
const root = createRoot(document.getElementById('root')!);
let mounts = 0;
const mount = () => {
  root.render(<PDFViewer key={++mounts} src={pdfUrl} engine={shared} style={{ height: '100vh' }} />);
  // The first page box with a picture, checked every frame (the stress bench's definitions).
  const watch = () => {
    const host = document.querySelector('embedpdf-viewer')?.shadowRoot;
    const box = host?.querySelector(PAGE_BOX_SELECTOR);
    if (box && isPainted(box)) {
      if (mounts === 1) mark('rendered');
      pixelsShown();
      return;
    }
    requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
};
onOpenAgain(() => {
  root.render(<></>);
  // The old viewer's DOM is gone before the new one is watched.
  requestAnimationFrame(mount);
});
mount();
