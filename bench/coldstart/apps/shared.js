// Shared by the bench apps: the document to open, and the moment page 1's pixels are on screen.
const params = new URLSearchParams(location.search);
/** The PDF, served by the bench server under /pdf/. */
export const pdfUrl = `/pdf/${params.get('pdf') ?? 'sample.pdf'}`;
/** Page 1's width in CSS px (device pixel ratio 1 in the bench). */
export const pageWidth = Number(params.get('width') ?? 800);
/** `?again`: once page 1 is shown, open the document a second time, as a user opening the next one. */
export const again = params.has('again');
export const has = (name) => params.has(name);
export const mark = (name) => performance.mark(`app:${name}`);

/**
 * Page 1 was drawn: record the next animation frame (the one that presents it) as the
 * time to first pixels, in ms since navigation start. The second open (`?again`) records
 * `__again`: ms from its start to its page 1 on screen.
 */
export function pixelsShown(detail = {}) {
  requestAnimationFrame(() => {
    const ms = performance.now();
    if (!window.__firstPixels) {
      window.__firstPixels = { ms, ...detail };
      if (again) setTimeout(() => window.__openAgain?.(), 1000);
    } else if (window.__againStart !== undefined) {
      window.__again = { ms: ms - window.__againStart, ...detail };
    }
  });
}

/** Start the second open: `open()` must end in pixelsShown(). */
export function onOpenAgain(open) {
  window.__openAgain = () => {
    window.__againStart = performance.now();
    open();
  };
}
