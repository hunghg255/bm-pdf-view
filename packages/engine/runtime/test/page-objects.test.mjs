// Apps that print call PDFium directly: they read every character with its font, hide the text to
// draw it themselves, and take the images (barcodes) out of the page and its forms. Nothing else
// in this repository calls these functions; this test keeps them exported
// (native/pdfium/bm/exported-functions.txt).
import assert from 'node:assert/strict';
import { test } from 'node:test';

const TEXT = 1; // FPDF_PAGEOBJ_TEXT
const IMAGE = 3; // FPDF_PAGEOBJ_IMAGE
const FORM = 5; // FPDF_PAGEOBJ_FORM
const INVISIBLE = 3; // FPDF_TEXTRENDERMODE_INVISIBLE
const BGRA = 4; // FPDFBitmap_BGRA
const SIZE = 200;

/** A 200x200 pt page: bold and regular text, a black image, and a form with one more. */
function samplePdf() {
  const stream = (dict, data) => `<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream`;
  const image = stream(
    '/Type /XObject /Subtype /Image /Width 4 /Height 2 /BitsPerComponent 8 /ColorSpace /DeviceGray /Filter /ASCIIHexDecode',
    `${'00'.repeat(8)}>`,
  );
  const content = [
    'BT /B 20 Tf 10 170 Td (Ab) Tj ET',
    'BT /R 12 Tf 10 140 Td (c d) Tj ET',
    'q 40 0 0 20 10 80 cm /Im Do Q',
    'q 1 0 0 1 100 20 cm /Fm Do Q',
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${SIZE} ${SIZE}] /Contents 4 0 R /Resources << /Font << /B 5 0 R /R 6 0 R >> /XObject << /Im 7 0 R /Fm 8 0 R >> >> >>`,
    stream('', content),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /FontDescriptor 9 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    image,
    stream(
      '/Type /XObject /Subtype /Form /BBox [0 0 50 50] /Resources << /XObject << /Im 7 0 R >> >>',
      'q 30 0 0 30 0 0 cm /Im Do Q',
    ),
    '<< /Type /FontDescriptor /FontName /Helvetica-Bold /Flags 32 /FontBBox [-170 -228 1003 962] /ItalicAngle 0 /Ascent 962 /Descent -228 /CapHeight 718 /StemV 140 >>',
  ];
  let pdf = '%PDF-1.7\n';
  const offsets = objects.map((body, i) => {
    const at = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

test('page objects and characters can be read, hidden and removed', async (t) => {
  const module = await import('../dist/index.js').catch(() => null);
  if (!module) {
    t.skip('the runtime dist is not built');
    return;
  }
  const runtime = await module.createPdfRuntime({ prefer: 'wasm' });
  const { fn, mem } = runtime;
  fn.FPDF_InitLibrary();
  const bytes = samplePdf();
  const file = mem.alloc(bytes.length);
  mem.writeBytes(file, bytes);
  const out = mem.alloc(256);
  const password = mem.writeU8String('');
  const doc = fn.FPDF_LoadMemDocument(file, bytes.length, password);
  assert.notEqual(doc, module.NULL_PTR);
  const page = fn.FPDF_LoadPage(doc, 0);

  /** How many pixels of a box (page points, y up) are not white. */
  const ink = (left, bottom, right, top) => {
    const bitmap = fn.FPDFBitmap_Create(SIZE, SIZE, 1);
    assert.equal(fn.FPDFBitmap_GetWidth(bitmap), SIZE);
    assert.equal(fn.FPDFBitmap_GetHeight(bitmap), SIZE);
    assert.equal(fn.FPDFBitmap_GetFormat(bitmap), BGRA);
    fn.FPDFBitmap_FillRect(bitmap, 0, 0, SIZE, SIZE, 0xffffffff);
    fn.FPDF_RenderPageBitmap(bitmap, page, 0, 0, SIZE, SIZE, 0, 0);
    const stride = fn.FPDFBitmap_GetStride(bitmap);
    const pixels = mem.readBytes(fn.FPDFBitmap_GetBuffer(bitmap), stride * SIZE);
    fn.FPDFBitmap_Destroy(bitmap);
    let count = 0;
    for (let y = SIZE - top; y < SIZE - bottom; y++) {
      for (let x = left; x < right; x++) if (pixels[y * stride + x * 4] < 250) count++;
    }
    return count;
  };

  // Characters: what each is, where its baseline starts, its font, and how heavy it is.
  const text = fn.FPDFText_LoadPage(page);
  const chars = Array.from({ length: fn.FPDFText_CountChars(text) }, (_, index) => {
    assert.ok(fn.FPDFText_GetCharOrigin(text, index, out, out + 8n));
    const origin = [mem.peek(out, 'f64'), mem.peek(out, 'f64', 8)];
    const length = fn.FPDFText_GetFontInfo(text, index, out, 128, out + 128n);
    return {
      char: String.fromCodePoint(fn.FPDFText_GetUnicode(text, index)),
      generated: fn.FPDFText_IsGenerated(text, index),
      origin,
      font: length ? mem.readU8String(out) : '',
      size: fn.FPDFText_GetFontSize(text, index),
      weight: fn.FPDFText_GetFontWeight(text, index),
      object: fn.FPDFText_GetTextObject(text, index),
    };
  });
  const [A] = chars;
  const c = chars.find(({ char }) => char === 'c');
  assert.equal(chars.map(({ char }) => char).join(''), 'Ab\r\nc d');
  assert.deepEqual(
    chars.map(({ generated }) => generated),
    [0, 0, 1, 1, 0, 0, 0],
  );
  assert.deepEqual(A.origin, [10, 170]);
  assert.deepEqual(c.origin, [10, 140]);
  assert.deepEqual([A.font, A.size], ['Helvetica-Bold', 20]);
  assert.deepEqual([c.font, c.size], ['Helvetica', 12]);
  // PDFium takes the weight from the font descriptor's /StemV: 0 for a font without one.
  assert.deepEqual([A.weight, c.weight], [700, 0]);

  // Hide the bold text: the page draws without it, and with the rest.
  assert.ok(ink(8, 165, 60, 190) > 0);
  assert.ok(fn.FPDFTextObj_SetTextRenderMode(A.object, INVISIBLE));
  assert.equal(ink(8, 165, 60, 190), 0);
  assert.ok(ink(8, 135, 60, 155) > 0);
  fn.FPDFText_ClosePage(text);

  // Take the images out: the one on the page, and the one in the form.
  const objects = Array.from({ length: fn.FPDFPage_CountObjects(page) }, (_, index) =>
    fn.FPDFPage_GetObject(page, index),
  );
  assert.deepEqual(objects.map(fn.FPDFPageObj_GetType), [TEXT, TEXT, IMAGE, FORM]);
  const [, , image, form] = objects;
  assert.ok(fn.FPDFPageObj_GetBounds(image, out, out + 4n, out + 8n, out + 12n));
  assert.deepEqual(
    [0, 4, 8, 12].map((offset) => mem.peek(out, 'f32', offset)),
    [10, 80, 50, 100],
  );
  const samples = fn.FPDFImageObj_GetBitmap(image);
  assert.deepEqual([fn.FPDFBitmap_GetWidth(samples), fn.FPDFBitmap_GetHeight(samples)], [4, 2]);
  fn.FPDFBitmap_Destroy(samples);
  assert.equal(ink(12, 82, 48, 98), 36 * 16);
  assert.ok(fn.FPDFPage_RemoveObject(page, image));
  fn.FPDFPageObj_Destroy(image);
  assert.equal(ink(8, 78, 52, 102), 0);

  assert.equal(fn.FPDFFormObj_CountObjects(form), 1);
  const inner = fn.FPDFFormObj_GetObject(form, 0);
  assert.equal(fn.FPDFPageObj_GetType(inner), IMAGE);
  assert.equal(ink(102, 22, 128, 48), 26 * 26);
  assert.ok(fn.FPDFFormObj_RemoveObject(form, inner));
  fn.FPDFPageObj_Destroy(inner);
  assert.equal(ink(98, 18, 152, 72), 0);

  fn.FPDF_ClosePage(page);
  fn.FPDF_CloseDocument(doc);
  for (const ptr of [file, out, password]) mem.free(ptr);
  await runtime.destroy();
});
