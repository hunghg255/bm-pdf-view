// End-to-end check of the digital-signature registry items: see run.sh.
import { createRequire } from 'node:module';
const require = createRequire(process.env.PLAYWRIGHT_FROM ?? '/opt/node-tools/node_modules/');
const { chromium } = require('playwright');

const BASE = process.argv[2] ?? 'http://localhost:4610';
const SHOTS = process.env.SHOTS ?? '.';
const EXPECT = {
  'a-visible-signed': { count: 1, badges: 1, rows: 1 },
  'b-invisible-signed': { count: 1, badges: 0, rows: 1 },
  'c-image-only': { count: 0, badges: 0, rows: 0 },
  'd-image-and-signed': { count: 1, badges: 1, rows: 1 },
  'e-unsigned-field': { count: 0, badges: 0, rows: 1 },
  'f-modified-after': { count: 1, badges: 1, rows: 1 },
};
const WIDGET = { x: 330 / 612, y: 302 / 792, w: 210 / 612, h: 70 / 792 };

const browser = await chromium.launch();
let failures = 0;
const fail = (msg) => { failures++; console.log(`  FAIL ${msg}`); };

async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(`${BASE}/${query}`);
  await page.waitForSelector('[data-pdf-signature-banner][data-count]', { timeout: 30000 });
  // The page picture is painted.
  await page.waitForFunction(() => [...document.querySelectorAll('img,canvas')].some((el) => el.getBoundingClientRect().width > 300 && (el.tagName === 'CANVAS' || el.naturalWidth > 0)), null, { timeout: 30000 });
  await page.waitForTimeout(800);
  return { page, errors };
}

/** The frame's box as a fraction of the page picture's box. */
async function frameOnPage(page) {
  return page.evaluate(() => {
    const frame = document.querySelector('[data-pdf-signature-overlay] [data-signature-id]');
    const pic = [...document.querySelectorAll('img,canvas')].filter((el) => el.getBoundingClientRect().width > 300).sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
    if (!frame || !pic) return null;
    // The page box: the layer's container (inset 0 on the page).
    const pageBox = frame.closest('[data-pdf-signature-overlay]').getBoundingClientRect();
    const f = frame.getBoundingClientRect();
    return { x: (f.left - pageBox.left) / pageBox.width, y: (f.top - pageBox.top) / pageBox.height, w: f.width / pageBox.width, h: f.height / pageBox.height, pageW: pageBox.width };
  });
}
const near = (a, b) => Math.abs(a - b) < 0.01;

for (const [file, want] of Object.entries(EXPECT)) {
  for (const lang of ['en', 'vi']) {
    if (lang === 'vi' && !['a-visible-signed', 'c-image-only'].includes(file)) continue;
    const { page, errors } = await open(`?f=${file}${lang === 'vi' ? '&lang=vi' : ''}`);
    const got = await page.evaluate(() => ({
      count: Number(document.querySelector('[data-pdf-signature-banner]').dataset.count),
      text: document.querySelector('[data-pdf-signature-banner]').innerText.replace(/\s+/g, ' '),
      badges: document.querySelectorAll('[data-pdf-signature-badge]').length,
      badgeText: [...document.querySelectorAll('[data-pdf-signature-badge]')].map((b) => b.innerText),
      rows: document.querySelectorAll('[data-pdf-signature-list] [data-signature-id]').length,
      rowText: [...document.querySelectorAll('[data-pdf-signature-list] [data-signature-id]')].map((b) => b.innerText.replace(/\s+/g, ' ')),
    }));
    console.log(`${file} [${lang}] banner="${got.text}" badges=${got.badges} ${JSON.stringify(got.badgeText)} rows=${JSON.stringify(got.rowText)}`);
    if (got.count !== want.count) fail(`${file}: banner count ${got.count} != ${want.count}`);
    if (got.badges !== want.badges) fail(`${file}: ${got.badges} badges != ${want.badges}`);
    if (got.rows !== want.rows) fail(`${file}: ${got.rows} list rows != ${want.rows}`);
    if (want.badges) {
      const box = await frameOnPage(page);
      if (!box || !near(box.x, WIDGET.x) || !near(box.y, WIDGET.y) || !near(box.w, WIDGET.w) || !near(box.h, WIDGET.h))
        fail(`${file}: frame not on the widget: ${JSON.stringify(box)}`);
    }
    if (lang === 'vi' && want.badges && got.badgeText[0] !== '✓Chữ ký số' && !got.badgeText[0]?.includes('Chữ ký số')) fail('vi badge label');
    await page.screenshot({ path: `${SHOTS}/sig-${file}${lang === 'vi' ? '-vi' : ''}.png` });
    if (errors.length) fail(`${file}: console errors ${JSON.stringify(errors)}`);
    await page.close();
  }
}

// Click → popover; zoom in → the frame still sits on the widget.
{
  const { page, errors } = await open('?f=d-image-and-signed');
  await page.click('[data-pdf-signature-overlay] [data-signature-id] button');
  const dialog = await page.waitForSelector('[data-pdf-signature-overlay] [role=dialog]', { timeout: 5000 }).catch(() => null);
  const text = dialog ? (await dialog.innerText()).replace(/\s+/g, ' ') : '';
  console.log(`popover: "${text}"`);
  if (!/Nguyễn Văn An/.test(text) || !/Approved/.test(text) || !/Hà Nội/.test(text)) fail('popover content');
  await page.screenshot({ path: `${SHOTS}/sig-popover.png` });
  await page.keyboard.press('Escape');
  const before = await frameOnPage(page);
  await page.getByRole('button', { name: /zoom in/i }).click();
  await page.getByRole('button', { name: /zoom in/i }).click();
  await page.waitForTimeout(1200);
  const after = await frameOnPage(page);
  console.log(`zoom: page width ${before?.pageW.toFixed(0)} → ${after?.pageW.toFixed(0)}, frame ${JSON.stringify(after)}`);
  if (!after || !(after.pageW > before.pageW * 1.1) || !near(after.x, WIDGET.x) || !near(after.y, WIDGET.y) || !near(after.w, WIDGET.w)) fail('frame after zoom');
  await page.screenshot({ path: `${SHOTS}/sig-zoomed.png` });
  if (errors.length) fail(`console errors ${JSON.stringify(errors)}`);
  await page.close();
}

// checkIntegrity: (f) is flagged as changed after signing, (a) is not.
for (const [file, flagged] of [['f-modified-after', true], ['a-visible-signed', false]]) {
  const { page, errors } = await open(`?f=${file}&integrity=1`);
  await page.waitForTimeout(500);
  const text = await page.evaluate(() => document.querySelector('[data-pdf-signature-banner]').innerText.replace(/\s+/g, ' '));
  const amber = await page.evaluate(() => document.querySelector('[data-pdf-signature-badge]')?.className.includes('amber') ?? null);
  console.log(`integrity ${file}: banner="${text}" amberBadge=${amber}`);
  if (/changed after signing/.test(text) !== flagged || amber !== flagged) fail(`integrity ${file}`);
  await page.screenshot({ path: `${SHOTS}/sig-${file}-integrity.png` });
  if (errors.length) fail(`console errors ${JSON.stringify(errors)}`);
  await page.close();
}

// Jump to signature from the list (the page scrolls; nothing breaks).
{
  const { page, errors } = await open('?f=a-visible-signed');
  await page.click('[data-pdf-signature-list] [data-signature-id]');
  await page.waitForTimeout(800);
  const visible = await page.evaluate(() => {
    const r = document.querySelector('[data-pdf-signature-overlay] [data-signature-id]').getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight;
  });
  console.log(`list click: signature in view = ${visible}`);
  if (!visible) fail('list click reveal');
  if (errors.length) fail(`console errors ${JSON.stringify(errors)}`);
  await page.close();
}

// A quarter turn: the frame follows the rotated widget, the badge stays upright.
{
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`${BASE}/?f=d-image-and-signed&rotate=90`);
await page.waitForSelector('[data-pdf-signature-badge]', { timeout: 30000 });
await page.waitForTimeout(1500);
const r = await page.evaluate(() => {
  const pic = [...document.querySelectorAll('img,canvas')].filter((el) => el.getBoundingClientRect().width > 300)[0].getBoundingClientRect();
  const f = document.querySelector('[data-pdf-signature-overlay] [data-signature-id]').getBoundingClientRect();
  const b = document.querySelector('[data-pdf-signature-badge]').getBoundingClientRect();
  return { pic: [pic.width, pic.height], x: (f.left - pic.left) / pic.width, y: (f.top - pic.top) / pic.height, w: f.width / pic.width, h: f.height / pic.height, badgeWiderThanTall: b.width > b.height };
});
const want = { x: 420 / 792, y: 330 / 612, w: 70 / 792, h: 210 / 612 };
const ok = r.pic[0] > r.pic[1] && ['x', 'y', 'w', 'h'].every((k) => Math.abs(r[k] - want[k]) < 0.01) && r.badgeWiderThanTall;
console.log(`rotate 90: ${JSON.stringify(r)}`);
if (!ok) fail('frame under a 90 degree rotation');
if (errors.length) fail(`console errors ${JSON.stringify(errors)}`);
await page.screenshot({ path: `${SHOTS}/sig-rotated-90.png` });
  await page.close();
}

await browser.close();
console.log(failures ? `FAILED (${failures})` : 'ALL OK');
process.exit(failures ? 1 : 0);
