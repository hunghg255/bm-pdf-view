/**
 * The comments and search panels on a long document: they draw the rows in view, not one per
 * comment or hit, and still bring a far one into view when it is selected or stepped to.
 *
 * Runs against the built snippet (`pnpm build` first).
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  dist,
  frames,
  launchChromium,
  serveViewer,
  waitForDocument,
  type ViewerHost,
} from './helpers/viewer-host';

const PAGES = 150;

/** A PDF of `pages` text pages, each with a Square and a Highlight that say something. */
function longPdf(pages: number): Buffer {
  const objects: Buffer[] = [];
  const add = (body: string | Buffer): number => objects.push(Buffer.from(body as never)) && objects.length;
  const reserve = (): number => objects.push(Buffer.alloc(0));
  const catalog = reserve();
  const pagesId = reserve();
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids: number[] = [];
  for (let page = 0; page < pages; page++) {
    const lines = [`BT /F1 18 Tf 50 780 Td (Record ${page + 1}) Tj ET`];
    for (let line = 0; line < 4; line++) {
      lines.push(`BT /F1 9 Tf 50 ${750 - line * 14} Td (observation ${line + 1} on page ${page + 1}) Tj ET`);
    }
    const data = deflateSync(lines.join('\n'));
    const content = add(
      Buffer.concat([
        Buffer.from(`<< /Length ${data.length} /Filter /FlateDecode >>\nstream\n`),
        data,
        Buffer.from('\nendstream'),
      ]),
    );
    const pageId = reserve();
    const square = add(
      `<< /Type /Annot /Subtype /Square /Rect [50 600 150 620] /C [1 0 0] /Contents (note ${page + 1}) /NM (s${page}) /P ${pageId} 0 R >>`,
    );
    const highlight = add(
      `<< /Type /Annot /Subtype /Highlight /Rect [200 600 300 620] /QuadPoints [200 620 300 620 200 600 300 600] /C [1 1 0] /Contents (mark ${page + 1}) /NM (h${page}) /P ${pageId} 0 R >>`,
    );
    objects[pageId - 1] = Buffer.from(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R /Annots [${square} 0 R ${highlight} 0 R] >>`,
    );
    kids.push(pageId);
  }
  objects[pagesId - 1] = Buffer.from(
    `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((kid) => `${kid} 0 R`).join(' ')}] >>`,
  );
  objects[catalog - 1] = Buffer.from(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  const parts: Buffer[] = [Buffer.from('%PDF-1.7\n')];
  const offsets: number[] = [];
  let length = parts[0]!.length;
  objects.forEach((body, index) => {
    offsets.push(length);
    const object = Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`), body, Buffer.from('\nendobj\n')]);
    parts.push(object);
    length += object.length;
  });
  const xref = [
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`,
    ...offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${length}\n%%EOF\n`,
  ].join('');
  parts.push(Buffer.from(xref));
  return Buffer.concat(parts);
}

const html = `<!doctype html><html><head><meta charset="utf-8">
<title>long lists</title>
<style>
  body { margin: 0; }
  #viewer { position: absolute; left: 0; top: 0; width: 1100px; height: 760px; display: block; }
</style></head>
<body>
<div id="viewer"></div>
<script type="module">
  import EmbedPDF from '/embedpdf.js';
  window.element = EmbedPDF.init({ target: '#viewer', src: '/long.pdf', theme: 'light' });
</script>
</body></html>`;

declare global {
  interface Window {
    // The same shape the other viewer tests give it.
    element: HTMLElement & Record<string, unknown> & { viewer: any; config: any };
  }
}

/** The rows a panel draws, and whether the one with `text` is drawn inside its scrolling box. */
const panelRows = (tab: Page, selector: string, text: string) =>
  tab.evaluate(
    ([selector, text]) => {
      const root = window.element.shadowRoot!;
      const rows = [...root.querySelectorAll(selector)];
      const row = rows.find((each) => each.textContent!.includes(text));
      let shown = false;
      if (row) {
        let box = row.parentElement;
        while (box && getComputedStyle(box).overflowY !== 'auto') box = box.parentElement;
        const outer = box!.getBoundingClientRect();
        const inner = row.getBoundingClientRect();
        shown = inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
      }
      return { drawn: rows.length, shown };
    },
    [selector, text] as const,
  );

describe('long lists in the panels', () => {
  let host: ViewerHost;
  let browser: Browser;

  beforeAll(async () => {
    expect(existsSync(join(dist, 'embedpdf.js')), 'run `pnpm build` first').toBe(true);
    host = await serveViewer({ '/long.html': html, '/long.pdf': longPdf(PAGES) });
    browser = await launchChromium();
  });
  afterAll(async () => {
    await browser?.close();
    await host?.close();
  });

  const open = async (): Promise<Page> => {
    const tab = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    const errors: string[] = [];
    tab.on('pageerror', (error) => errors.push(error.message));
    await tab.goto(`${host.origin}/long.html`);
    await waitForDocument(tab);
    await frames(tab);
    expect(errors).toEqual([]);
    return tab;
  };

  it('the comments panel draws the cards in view, and scrolls a far selected one into view', async () => {
    const tab = await open();
    await tab.evaluate(() => window.element.viewer.get('shell').open('comments'));
    await tab.waitForFunction(() => window.element.shadowRoot!.textContent!.includes('note 1'));
    await frames(tab);
    const first = await panelRows(tab, 'li', 'note 1');
    expect(first.shown).toBe(true);
    // 300 comments; a screenful of cards and the few past its edges.
    expect(first.drawn).toBeGreaterThan(3);
    expect(first.drawn).toBeLessThan(60);

    // Selecting an annotation far down the document brings its card into view.
    await tab.evaluate(async (page) => {
      const annotation = window.element.viewer.get('annotation');
      const target = annotation
        .list()
        .find((each: { contents?: string }) => each.contents === `note ${page}`);
      annotation.selection.select([target.ref]);
    }, PAGES - 10);
    await tab.waitForFunction(
      (text) =>
        [...window.element.shadowRoot!.querySelectorAll('li')].some((li) =>
          li.textContent!.includes(text),
        ),
      `note ${PAGES - 10}`,
    );
    await tab.waitForTimeout(1200); // the smooth scroll
    const far = await panelRows(tab, 'li', `note ${PAGES - 10}`);
    expect(far.shown).toBe(true);
    expect(far.drawn).toBeLessThan(60);
    await tab.close();
  });

  it('the search panel draws the hits in view, and keeps the active hit in view', async () => {
    const tab = await open();
    await tab.evaluate(() => window.element.viewer.get('shell').open('search'));
    const field = tab.getByPlaceholder('Search document').first();
    await field.fill('observation');
    await field.press('Enter');
    await tab.waitForFunction(
      (count) => window.element.viewer.get('search').getStatus() === 'complete' &&
        window.element.viewer.get('search').getHitCount() === count,
      PAGES * 4,
    );
    await frames(tab);
    const first = await panelRows(tab, 'li button', 'observation');
    expect(first.drawn).toBeGreaterThan(3);
    expect(first.drawn).toBeLessThan(80);

    // Stepping to a hit far down the list brings its row into view.
    const index = PAGES * 4 - 7;
    await tab.evaluate((index) => window.element.viewer.get('search').goToHit(index), index);
    const text = `observation 1 on page ${PAGES - 1}`;
    await tab.waitForFunction(
      (text) =>
        [...window.element.shadowRoot!.querySelectorAll('li button')].some((button) =>
          button.textContent!.includes(text),
        ),
      text,
    );
    await tab.waitForTimeout(1200);
    expect((await panelRows(tab, 'li button', text)).shown).toBe(true);
    await tab.close();
  });
});
