/**
 * Writes the digital-signature fixtures the signature registry items are tested with
 * (registry/test/fixtures/signatures/*.pdf). Skipped unless WRITE_SIGNATURE_FIXTURES=1:
 *
 *   WRITE_SIGNATURE_FIXTURES=1 node_modules/.bin/vitest run --config registry/test/vitest.config.ts generate
 *
 * Each base PDF is written here by hand (one page, Helvetica text, optional image XObject,
 * optional signature fields), then signed through the local engine with core-signature's own
 * test signer (a throwaway self-signed certificate): no network, no trust store.
 *
 *   a-visible-signed     a visible signature field, signed (with /Name, /Reason, /Location)
 *   b-invisible-signed   a signature field whose widget has no size, signed (signer name only in the certificate)
 *   c-image-only         a picture of a handwritten signature drawn on the page, no field at all
 *   d-image-and-signed   the picture above AND a separate, signed, visible signature field
 *   e-unsigned-field     an empty signature field nobody signed
 *   f-modified-after     (a) signed, then a note annotation added in an incremental update
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createLocalEngine } from 'bm-pdf-view/engine';
import { createTestSigner, sign, type TestSigner } from 'bm-pdf-view/core-signature';
import type { Engine } from 'bm-pdf-view/engine-core';

const OUT = new URL('./signatures/', import.meta.url);
const run = process.env.WRITE_SIGNATURE_FIXTURES === '1' ? describe : describe.skip;

// ── a picture of a handwritten signature: a grayscale scribble ───────────────────────────────

const IMG_W = 240;
const IMG_H = 72;

/** Ink coverage of the scribble at (x, y), 0..1: a few sine strokes with a tail. */
function scribble(): Uint8Array {
  const gray = new Uint8Array(IMG_W * IMG_H).fill(255);
  const plot = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const px = Math.round(x + dx);
        const py = Math.round(y + dy);
        if (px >= 0 && px < IMG_W && py >= 0 && py < IMG_H) gray[py * IMG_W + px] = 20;
      }
  };
  for (let t = 0; t <= 1; t += 0.0005) {
    const x = 12 + t * 210;
    const y = 36 + Math.sin(t * Math.PI * 7) * 18 * (1 - t * 0.6) + Math.cos(t * Math.PI * 3) * 6;
    plot(x, y);
  }
  for (let t = 0; t <= 1; t += 0.001) plot(30 + t * 190, 60 - t * 4); // the underline
  return gray;
}

/** The scribble as a PNG (grayscale, 8 bit): the mark a visible signature shows. */
function scribblePng(): Uint8Array {
  const gray = scribble();
  const raw = new Uint8Array((IMG_W + 1) * IMG_H);
  for (let y = 0; y < IMG_H; y++) {
    raw[y * (IMG_W + 1)] = 0; // filter: none
    raw.set(gray.subarray(y * IMG_W, (y + 1) * IMG_W), y * (IMG_W + 1) + 1);
  }
  const chunk = (type: string, data: Uint8Array) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'latin1');
    Buffer.from(data).copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)) >>> 0, 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(IMG_W, 0);
  ihdr.writeUInt32BE(IMG_H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grayscale
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', new Uint8Array()),
    ]),
  );
}

// ── a one-page PDF, by hand ──────────────────────────────────────────────────────────────────

interface SigFieldSpec {
  name: string;
  /** PDF user space, y up: [x1 y1 x2 y2]. [0 0 0 0] for an invisible signature. */
  rect: [number, number, number, number];
}

interface BaseSpec {
  title: string;
  lines: string[];
  /** Draw the signature picture at this PDF-space box [x y w h]. */
  image?: [number, number, number, number];
  fields: SigFieldSpec[];
}

const esc = (text: string) => text.replace(/[\\()]/g, (c) => `\\${c}`);

function basePdf(spec: BaseSpec): Uint8Array {
  const objects: (string | Buffer)[] = []; // index i → object i + 1
  const add = (body: string | Buffer) => objects.push(body) && objects.length;

  const catalog = add(''); // filled below
  const pages = add('');
  const page = add('');
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  let image = 0;
  if (spec.image) {
    const data = deflateSync(scribble());
    image = add(
      Buffer.concat([
        Buffer.from(
          `<< /Type /XObject /Subtype /Image /Width ${IMG_W} /Height ${IMG_H} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${data.length} >>\nstream\n`,
          'latin1',
        ),
        data,
        Buffer.from('\nendstream', 'latin1'),
      ]),
    );
  }

  const ops = ['BT', '/F1 20 Tf', `72 720 Td (${esc(spec.title)}) Tj`, '/F1 11 Tf', '0 -28 Td'];
  for (const line of spec.lines) ops.push(`(${esc(line)}) Tj`, '0 -16 Td');
  ops.push('ET');
  if (spec.image) {
    const [x, y, w, h] = spec.image;
    ops.push('q', `${w} 0 0 ${h} ${x} ${y} cm`, '/Im1 Do', 'Q');
    ops.push('BT', '/F1 8 Tf', `${x} ${y - 12} Td (signature image, not a digital signature) Tj`, 'ET');
  }
  for (const field of spec.fields) {
    const [x1, y1, x2, y2] = field.rect;
    if (x2 - x1 > 0) ops.push('BT', '/F1 8 Tf', `${x1} ${y1 - 12} Td (signature field "${esc(field.name)}") Tj`, 'ET');
  }
  const content = Buffer.from(ops.join('\n'), 'latin1');
  const contents = add(
    Buffer.concat([
      Buffer.from(`<< /Length ${content.length} >>\nstream\n`, 'latin1'),
      content,
      Buffer.from('\nendstream', 'latin1'),
    ]),
  );

  const fieldRefs = spec.fields.map((field) =>
    add(
      `<< /FT /Sig /T (${esc(field.name)}) /Type /Annot /Subtype /Widget /F 132 /P ${page} 0 R /Rect [${field.rect.join(' ')}] >>`,
    ),
  );

  const resources = `<< /Font << /F1 ${font} 0 R >>${image ? ` /XObject << /Im1 ${image} 0 R >>` : ''} >>`;
  const annots = fieldRefs.length ? ` /Annots [${fieldRefs.map((n) => `${n} 0 R`).join(' ')}]` : '';
  objects[page - 1] =
    `<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 612 792] /Resources ${resources} /Contents ${contents} 0 R${annots} >>`;
  objects[pages - 1] = `<< /Type /Pages /Kids [${page} 0 R] /Count 1 >>`;
  const acroForm = fieldRefs.length
    ? ` /AcroForm << /Fields [${fieldRefs.map((n) => `${n} 0 R`).join(' ')}] /SigFlags 1 >>`
    : '';
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pages} 0 R${acroForm} >>`;

  const parts: Buffer[] = [Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  let offset = parts[0].length;
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(offset);
    const chunk = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`, 'latin1'),
      typeof body === 'string' ? Buffer.from(body, 'latin1') : body,
      Buffer.from('\nendobj\n', 'latin1'),
    ]);
    parts.push(chunk);
    offset += chunk.length;
  });
  const xref = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (const o of offsets) xref.push(`${String(o).padStart(10, '0')} 00000 n \n`);
  xref.push(`trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${offset}\n%%EOF\n`);
  parts.push(Buffer.from(xref.join(''), 'latin1'));
  return new Uint8Array(Buffer.concat(parts));
}

// ── the fixtures ─────────────────────────────────────────────────────────────────────────────

const VISIBLE: SigFieldSpec = { name: 'ApproverSignature', rect: [330, 420, 540, 490] };
const INVISIBLE: SigFieldSpec = { name: 'InvisibleSignature', rect: [0, 0, 0, 0] };
const IMAGE_BOX: [number, number, number, number] = [72, 420, 200, 60];

run('signature fixtures', () => {
  let engine: Engine;
  let signer: TestSigner;
  let mark: Uint8Array;

  beforeAll(async () => {
    engine = createLocalEngine({ runtime: { prefer: 'wasm' } });
    signer = await createTestSigner({ commonName: 'Nguyen Van An (test signer)' });
    mark = scribblePng();
    await mkdir(OUT, { recursive: true });
  });
  afterAll(async () => {
    await engine.destroy();
  });

  /** Open `bytes`, let `edit` change the document, and return the saved bytes. */
  async function edited(id: string, bytes: Uint8Array, edit: (doc: Awaited<ReturnType<Engine['open']>>) => Promise<unknown>) {
    const doc = await engine.open({ kind: 'bytes', id, bytes }, { scope: ['*'] });
    try {
      await edit(doc);
      return await doc.download();
    } finally {
      await doc.close();
    }
  }

  const write = async (name: string, bytes: Uint8Array) => {
    await writeFile(new URL(`${name}.pdf`, OUT), bytes);
    expect(bytes.byteLength).toBeLessThan(200 * 1024);
  };

  const signVisible = (id: string, bytes: Uint8Array) =>
    edited(id, bytes, (doc) =>
      sign(doc, {
        field: { kind: 'fqn', name: VISIBLE.name },
        key: signer,
        appearance: mark,
        subFilter: 'adbe.pkcs7.detached', // carries the CMS signing-time too
        signer: {
          name: 'Nguyễn Văn An',
          reason: 'Approved / Phê duyệt',
          location: 'Hà Nội',
          signedAt: '2026-03-14T09:30:00Z',
        },
      }),
    );

  test('a: visible signed signature', async () => {
    const base = basePdf({
      title: 'Fixture (a): visible digital signature',
      lines: ['A signature field with a widget on the page, signed with a CMS signature.'],
      fields: [VISIBLE],
    });
    await write('a-visible-signed', await signVisible('a', base));
  });

  test('b: invisible signed signature', async () => {
    const base = basePdf({
      title: 'Fixture (b): invisible digital signature',
      lines: ['Signed, but the signature field has no widget area: nothing shows on the page.'],
      fields: [INVISIBLE],
    });
    const signed = await edited('b', base, (doc) =>
      sign(doc, { field: { kind: 'fqn', name: INVISIBLE.name }, key: signer }),
    );
    await write('b-invisible-signed', signed);
  });

  test('c: only a signature image', async () => {
    const base = basePdf({
      title: 'Fixture (c): signature image only',
      lines: ['The picture below looks like a signature but is only an image: no field, no CMS.'],
      image: IMAGE_BOX,
      fields: [],
    });
    await write('c-image-only', base);
  });

  test('d: image and a real signature', async () => {
    const base = basePdf({
      title: 'Fixture (d): image + digital signature',
      lines: ['Left: an image of a signature. Right: a real, signed signature field.'],
      image: IMAGE_BOX,
      fields: [VISIBLE],
    });
    await write('d-image-and-signed', await signVisible('d', base));
  });

  test('e: unsigned empty signature field', async () => {
    const base = basePdf({
      title: 'Fixture (e): empty signature field',
      lines: ['A signature field nobody signed yet.'],
      fields: [VISIBLE],
    });
    await write('e-unsigned-field', base);
  });

  test('f: signed, then modified by an incremental update', async () => {
    const base = basePdf({
      title: 'Fixture (f): modified after signing',
      lines: ['Signed like (a), then a note was added in a later incremental update.'],
      fields: [VISIBLE],
    });
    const signed = await signVisible('f-sign', base);
    const modified = await edited('f-edit', signed, async (doc) => {
      const page = (await doc.pages.list()).pages[0]!;
      await doc.page(page.ref).annotations.create({
        subtype: 'ink',
        inkList: [
          [
            { x: 80, y: 560 },
            { x: 160, y: 600 },
            { x: 240, y: 555 },
          ],
        ],
        color: '#ff0000',
        strokeWidth: 2,
      } as never);
    });
    await write('f-modified-after', modified);
  });
});
