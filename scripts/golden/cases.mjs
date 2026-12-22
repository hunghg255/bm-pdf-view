// Everything the engine can say about one document, as `name -> sha256`.
// Runs unchanged in Node and in a page, so both transports are covered.

/** Time and randomness end up in saved files (/ID, /M, /NM): pin them, in each realm that runs the engine. */
export const PIN_SOURCE = `(() => {
  const T = 1700000000000, RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...a) { a.length ? super(...a) : super(T); }
    static now() { return T; }
  };
  let s = 1;
  const next = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 8) & 0xffffff;
  Math.random = () => next() / 0x1000000;
  const c = globalThis.crypto;
  const fill = (v) => { const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); for (let i = 0; i < b.length; i++) b[i] = next() & 255; return v; };
  const uuid = () => { const h = Array.from(fill(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join(''); return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20); };
  Object.defineProperty(c, 'getRandomValues', { value: fill, configurable: true });
  Object.defineProperty(c, 'randomUUID', { value: uuid, configurable: true });
  globalThis.__goldenReseed = () => { s = 1; };
})();`;

const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
async function sha(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return `${u8.byteLength}:${hex(await crypto.subtle.digest('SHA-256', u8.slice()))}`;
}
/** Stable text for a DTO: every key in order, bytes and typed arrays in full. */
function canonical(v) {
  return JSON.stringify(v, (_k, x) => {
    if (typeof x === 'bigint') return `${x}n`;
    if (typeof x === 'number' && !Number.isFinite(x)) return String(x);
    if (x instanceof ArrayBuffer) x = new Uint8Array(x);
    if (ArrayBuffer.isView(x)) return { $bytes: Array.from(new Uint8Array(x.buffer, x.byteOffset, x.byteLength)).join() };
    if (x instanceof Map) return { $map: [...x] };
    if (x instanceof Set) return { $set: [...x] };
    if (x && typeof x === 'object' && !Array.isArray(x)) return Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]]));
    return x;
  });
}
const text = (v) => sha(new TextEncoder().encode(canonical(v) ?? 'undefined'));

const raster = async (r) => `${r.width}x${r.height}/${r.stride} ${await sha(r.data)}`;
async function picture(i) {
  if (i.source.kind !== 'bitmap') return `${i.width}x${i.height} ${await sha(i.source.bytes)}`;
  const c = new OffscreenCanvas(i.width, i.height).getContext('2d');
  c.drawImage(i.source.bitmap, 0, 0);
  i.source.bitmap.close();
  return `${i.width}x${i.height} ${await sha(c.getImageData(0, 0, i.width, i.height).data)}`;
}

const pick = (n, max) => (n <= max ? [...Array(n).keys()] : [...new Set(Array.from({ length: max }, (_, i) => Math.round((i * (n - 1)) / (max - 1))))]);

export async function hashDocument(engine, id, bytes, { pages: maxPages = 4, password, writes = true, bitmaps = false } = {}) {
  const out = {};
  const put = async (name, run) => {
    // An error is an output too: it has to stay the same error.
    try { out[name] = await run(); } catch (e) { out[name] = `error ${e?.code ?? e?.name}: ${String(e?.message).slice(0, 160)}`; }
  };
  const open = (suffix) => engine.open({ kind: 'bytes', id: id + suffix, bytes: bytes.slice() }, password ? { password } : undefined);
  let doc;
  try { doc = await open('#r'); } catch (e) { return { open: `error ${e?.code ?? e?.name}: ${String(e?.message).slice(0, 160)}` }; }
  let list;
  await put('pages', async () => text((list = await doc.pages.list())));
  if (!list?.pages.length) { await doc.close().catch(() => {}); return out; }
  const chosen = pick(list.pages.length, maxPages).map((i) => [i, list.pages[i]]);

  await put('metadata', async () => text(await doc.metadata.get()));
  await put('outline', async () => text(await doc.outline.get()));
  await put('annotations', async () => text(await doc.annotations.list()));
  await put('forms', async () => text(await doc.forms.list()));
  await put('signatures', async () => text(await doc.signatures.list()));
  await put('attachments', async () => text(await doc.attachments.list()));
  for (const q of [{ text: 'e' }, { text: 'the', wholeWord: true, snippets: true }, { text: '[0-9]{2,}', regex: true }])
    await put(`search ${q.text}`, async () => {
      const all = [];
      let cursor;
      do {
        const s = await doc.search.query({ ...q, ...(cursor ? { cursor } : {}) });
        all.push(s.matches);
        cursor = s.nextCursor;
      } while (cursor && all.length < 40);
      return text(all.flat());
    });

  // All at once, as a scroll asks for them: this is what sends work to the reader pool.
  await Promise.all(chosen.map(async ([i, p]) => {
    const page = doc.page(p.ref);
    const raw = (name, o) => put(`p${i} raw ${name}`, async () => raster(await page.render.raw(o)));
    await Promise.all([
      raw('1x', { viewport: { kind: 'scale', scale: 1 } }),
      raw('2x', { viewport: { kind: 'scale', scale: 2 }, maxOutputPixels: 16e6 }),
      raw('0.3x', { viewport: { kind: 'scale', scale: 0.3 } }),
      raw('w640', { viewport: { kind: 'width', width: 640 } }),
      raw('r90 bare', { viewport: { kind: 'width', width: 400 }, rotation: 90, includeAnnotations: false, includeFormFields: false }),
      raw('transparent', { viewport: { kind: 'width', width: 300 }, background: 'transparent' }),
      raw('thumb', { viewport: { kind: 'thumbnail' } }),
      put(`p${i} png`, async () => picture(await page.render.image({ viewport: { kind: 'width', width: 500 }, format: 'png' }))),
      put(`p${i} print150`, async () => picture(await page.render.image({ usage: 'print', viewport: { kind: 'dpi', dpi: 150 }, format: 'png' }))),
      ...(bitmaps ? [put(`p${i} bitmap`, async () => picture(await page.render.image({ viewport: { kind: 'width', width: 640 }, format: 'bitmap' })))] : []),
      put(`p${i} text`, async () => text(await page.text.get())),
      put(`p${i} layout`, async () => text(await page.text.layout())),
      put(`p${i} appearances`, async () => text(await page.annotations.renderAppearancesRaw({ viewport: { kind: 'scale', scale: 1 } }))),
    ]);
  }));
  // The same picture again, after everything above went through the caches.
  await put('again', async () => raster(await doc.page(chosen[0][1].ref).render.raw({ viewport: { kind: 'scale', scale: 1 } })));
  await put('save clean incremental', async () => sha(await doc.download({ mode: 'incremental' })));
  await put('save clean rewrite', async () => sha(await doc.download({ mode: 'rewrite' })));
  await put('extract', async () => sha(await doc.pages.extract([chosen[0][1].ref])));
  await put('close', async () => (await doc.close(), 'ok'));
  if (!writes) return out;

  // Writes, one after another, in a second copy of the document.
  await put('w open', async () => ((doc = await open('#w')), 'ok'));
  const ref = chosen[0][1].ref;
  const shot = async (name) => put(name, async () => raster(await doc.page(ref).render.raw({ viewport: { kind: 'width', width: 640 } })));
  await shot('w before');
  await put('w square', async () => text(await doc.page(ref).annotations.create({ subtype: 'square', box: { x: 20, y: 20, width: 100, height: 70 } })));
  await shot('w after square');
  await put('w form', async () => {
    const f = (await doc.forms.list()).fields?.find((x) => x.type === 'text' || x.kind === 'text');
    return f ? text(await doc.forms.setValue(f.ref, { value: 'Bệnh nhân 01' })) : 'no text field';
  });
  await shot('w after form');
  await put('w rotate', async () => text(await doc.pages.rotate([ref], 90)));
  await shot('w after rotate');
  await put('w save incremental', async () => sha(await doc.download({ mode: 'incremental' })));
  await put('w save rewrite', async () => sha(await doc.download({ mode: 'rewrite' })));
  await put('w close', async () => (await doc.close(), 'ok'));
  return out;
}
