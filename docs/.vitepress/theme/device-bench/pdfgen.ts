/**
 * Test documents for the device benchmark, written in the browser: nothing large is downloaded.
 * They follow bench/fixtures/gen.py (the harness's fixtures) as closely as a browser allows:
 *
 * - report: A4 pages of dense text, striped tables and vector line charts (4 charts of 3 series of
 *   400 segments and 150 translucent dots), cycling text, table, text, charts, in the standard
 *   Helvetica font, content streams deflated like reportlab's.
 * - scans: A4 pages that are each one full-page JPEG, 1654 x 2339 px (200 dpi) grey scans with
 *   every 8th page a 1240 x 1754 px (150 dpi) colour scan. Every page has its own image object, so
 *   nothing is shared between pages when drawing; the JPEG bytes repeat from a pool of distinct
 *   scans. Grey scans are single-channel JPEGs, as gen.py writes them (./jpeg-gray.ts: the
 *   browser's own encoder writes colour JPEGs only, which cost more to decode); colour scans come
 *   from the browser's encoder.
 */

import { encodeGrayJpeg } from './jpeg-gray';

export interface GeneratedPdf {
  file: File;
  pages: number;
  /** Time to write the document, ms. */
  ms: number;
}

type Progress = (done: number, total: number) => void;

const enc = new TextEncoder();
const A4: [number, number] = [595.28, 841.89];

/** A small PDF writer: objects appended as produced, the xref written at the end. */
class PdfWriter {
  private parts: BlobPart[] = [];
  private offset = 0;
  private offsets: number[] = [];
  private nextId = 3; // 1 = catalog, 2 = pages

  constructor() {
    this.push(enc.encode('%PDF-1.7\n'));
    this.push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  }

  private push(bytes: Uint8Array) {
    this.parts.push(bytes as Uint8Array<ArrayBuffer>);
    this.offset += bytes.byteLength;
  }

  alloc(): number {
    return this.nextId++;
  }

  obj(num: number, dict: string, stream?: Uint8Array) {
    this.offsets[num] = this.offset;
    if (stream) {
      this.push(enc.encode(`${num} 0 obj\n${dict}/Length ${stream.byteLength}>>\nstream\n`));
      this.push(stream);
      this.push(enc.encode('\nendstream\nendobj\n'));
    } else {
      this.push(enc.encode(`${num} 0 obj\n${dict}\nendobj\n`));
    }
  }

  finish(pageIds: number[], name: string): File {
    this.obj(2, `<</Type/Pages/Count ${pageIds.length}/Kids[${pageIds.map((p) => `${p} 0 R`).join(' ')}]>>`);
    this.obj(1, '<</Type/Catalog/Pages 2 0 R>>');
    const xref = this.offset;
    const size = this.nextId;
    let table = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let i = 1; i < size; i++) table += `${String(this.offsets[i] ?? 0).padStart(10, '0')} 00000 n \n`;
    table += `trailer\n<</Size ${size}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
    this.push(enc.encode(table));
    return new File(this.parts, name, { type: 'application/pdf' });
  }
}

/** zlib (FlateDecode) through the browser's CompressionStream; null where there is none. */
async function deflate(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function contentStream(w: PdfWriter, text: string): Promise<number> {
  const id = w.alloc();
  const raw = enc.encode(text);
  const packed = await deflate(raw);
  if (packed) w.obj(id, '<</Filter/FlateDecode', packed);
  else w.obj(id, '<<', raw);
  return id;
}

/** A seeded generator (mulberry32), so every machine gets the same document. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    random: next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    uniform: (lo: number, hi: number) => lo + next() * (hi - lo),
  };
}

const n = (x: number) => (Math.round(x * 100) / 100).toString();
const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
const yieldToPage = () => new Promise((resolve) => setTimeout(resolve, 0));

// ------------------------------------------------------------------------------------- report
const LOREM = (
  'Patient presented with intermittent chest pain radiating to the left arm. ECG showed sinus rhythm ' +
  'with occasional premature ventricular contractions. Troponin levels were within normal limits on ' +
  'serial measurement. Echocardiography demonstrated preserved ejection fraction with mild left ' +
  'ventricular hypertrophy. Recommend continued beta blocker therapy, lipid panel follow-up and ' +
  'outpatient stress testing. Blood pressure was elevated at admission and responded to treatment.'
).split(' ');

function reportPage(r: ReturnType<typeof rng>, p: number): string {
  const [W, H] = A4;
  const out: string[] = [];
  const text = (font: 'F1' | 'F2', size: number, x: number, y: number, s: string) =>
    out.push(`BT /${font} ${size} Tf ${n(x)} ${n(y)} Td (${esc(s)}) Tj ET`);
  out.push('0 g');
  text('F2', 14, 50, H - 50, `Clinical laboratory report - section ${Math.floor(p / 10) + 1}, page ${p + 1}`);
  const kind = p % 4;
  if (kind === 0 || kind === 2) {
    for (let y = H - 75; y > 60; y -= 10.5) {
      const words = Array.from({ length: r.int(14, 19) }, () => LOREM[r.int(0, LOREM.length - 1)]);
      text('F1', 8.5, 50, y, words.join(' '));
    }
  } else if (kind === 1) {
    out.push('0.25 w');
    for (let row = 0; row < 70; row++) {
      const yy = H - 80 - row * 10.5;
      if (row % 2 === 0) out.push(`0.93 0.95 1 rg 48 ${n(yy - 2.5)} ${n(W - 96)} 10.5 re f 0 g`);
      for (let col = 0; col < 7; col++) {
        text('F1', 7.5, 52 + col * 70, yy, col ? `${(r.random() * 200).toFixed(2).padStart(7)} mg/dL` : `Analyte ${row + 1}`);
      }
      out.push(`48 ${n(yy - 2.5)} m ${n(W - 48)} ${n(yy - 2.5)} l S`);
    }
  } else {
    const colors = ['1 0 0 RG', '0 0 1 RG', '0 0.5 0 RG'];
    for (let k = 0; k < 4; k++) {
      const ox = 60 + (k % 2) * 250;
      const oy = H - 120 - Math.floor(k / 2) * 330 - 260;
      const cw = 220;
      const ch = 250;
      out.push('0.4 w 0.5 G');
      for (let g = 0; g <= 10; g++) {
        out.push(`${n(ox + (g * cw) / 10)} ${n(oy)} m ${n(ox + (g * cw) / 10)} ${n(oy + ch)} l S`);
        out.push(`${n(ox)} ${n(oy + (g * ch) / 10)} m ${n(ox + cw)} ${n(oy + (g * ch) / 10)} l S`);
      }
      for (const color of colors) {
        let v = ch / 2;
        const path = [`${color} 0.8 w ${n(ox)} ${n(oy + v)} m`];
        for (let i = 1; i < 400; i++) {
          v = Math.min(ch, Math.max(0, v + r.uniform(-6, 6)));
          path.push(`${n(ox + (i * cw) / 400)} ${n(oy + v)} l`);
        }
        path.push('S');
        out.push(path.join(' '));
      }
      // Translucent dots: circles of four Bezier curves.
      out.push('q /GS1 gs 0.2 0.2 0.6 rg');
      const c = 1.5 * 0.5523;
      for (let i = 0; i < 150; i++) {
        const x = ox + r.random() * cw;
        const y = oy + r.random() * ch;
        out.push(
          `${n(x + 1.5)} ${n(y)} m ${n(x + 1.5)} ${n(y + c)} ${n(x + c)} ${n(y + 1.5)} ${n(x)} ${n(y + 1.5)} c ` +
            `${n(x - c)} ${n(y + 1.5)} ${n(x - 1.5)} ${n(y + c)} ${n(x - 1.5)} ${n(y)} c ` +
            `${n(x - 1.5)} ${n(y - c)} ${n(x - c)} ${n(y - 1.5)} ${n(x)} ${n(y - 1.5)} c ` +
            `${n(x + c)} ${n(y - 1.5)} ${n(x + 1.5)} ${n(y - c)} ${n(x + 1.5)} ${n(y)} c f`,
        );
      }
      out.push('Q 0 G 0 g');
    }
  }
  text('F1', 7, W / 2 - 20, 25, `- ${p + 1} -`);
  return out.join('\n');
}

export async function generateReport(pages: number, onProgress?: Progress): Promise<GeneratedPdf> {
  const t0 = performance.now();
  const w = new PdfWriter();
  const r = rng(7);
  const f1 = w.alloc();
  const f2 = w.alloc();
  const gs = w.alloc();
  w.obj(f1, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
  w.obj(f2, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
  w.obj(gs, '<</Type/ExtGState/ca 0.5>>');
  const resources = `<</Font<</F1 ${f1} 0 R/F2 ${f2} 0 R>>/ExtGState<</GS1 ${gs} 0 R>>>>`;
  const ids: number[] = [];
  for (let p = 0; p < pages; p++) {
    const content = await contentStream(w, reportPage(r, p));
    const page = w.alloc();
    w.obj(page, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${A4[0]} ${A4[1]}]/Resources ${resources}/Contents ${content} 0 R>>`);
    ids.push(page);
    if (p % 25 === 24) {
      onProgress?.(p + 1, pages);
      await yieldToPage();
    }
  }
  const file = w.finish(ids, `report-${pages}.pdf`);
  return { file, pages, ms: performance.now() - t0 };
}

// -------------------------------------------------------------------------------------- scans
interface Scan {
  jpeg: Uint8Array;
  width: number;
  height: number;
  colorSpace: 'DeviceGray' | 'DeviceRGB';
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject) : reject(new Error('JPEG encoding failed'))),
      'image/jpeg',
      quality,
    ),
  );
}

/** A page that looks scanned: lines of "words", tables, a scribble, a slight tilt, blur and noise. */
async function fakeScan(width: number, height: number, color: boolean, seed: number, quality: number): Promise<Scan> {
  const r = rng(seed);
  const draw = document.createElement('canvas');
  draw.width = width;
  draw.height = height;
  const d = draw.getContext('2d')!;
  const bg = 238 + r.int(0, 10);
  const grey = (v: number) => `rgb(${v},${v},${v})`;
  d.fillStyle = grey(bg);
  d.fillRect(0, 0, width, height);
  const margin = Math.floor(width / 12);
  const lineH = Math.max(10, Math.floor(height / 110));
  let y = margin;
  d.fillStyle = grey(40);
  d.fillRect(margin, y, width / 3, lineH * 3); // letterhead
  y += lineH * 6;
  d.strokeStyle = grey(60);
  d.lineWidth = 2;
  while (y < height - margin) {
    if (r.random() < 0.08) {
      if (r.random() < 0.4) {
        const rows = r.int(3, 8);
        d.beginPath();
        for (let row = 0; row <= rows; row++) {
          d.moveTo(margin, y + row * lineH * 2);
          d.lineTo(width - margin, y + row * lineH * 2);
        }
        for (let c = 0; c < 5; c++) {
          const x = margin + (c * (width - 2 * margin)) / 4;
          d.moveTo(x, y);
          d.lineTo(x, y + rows * lineH * 2);
        }
        d.stroke();
        y += rows * lineH * 2 + lineH * 2;
      } else y += lineH * 2;
      continue;
    }
    let x = margin + (r.random() < 0.1 ? r.int(0, 3) * lineH : 0);
    const end = width - margin - (r.random() < 0.15 ? r.int(0, Math.floor(width / 3)) : 0);
    while (x < end) {
      const w = r.int(lineH, lineH * 6);
      d.fillStyle = grey(r.int(20, 80));
      d.fillRect(x, y + lineH / 5, Math.min(x + w, end) - x, lineH - lineH / 5);
      x += w + lineH / 2;
    }
    y += Math.floor(lineH * 1.7);
  }
  d.strokeStyle = grey(30);
  d.lineWidth = 3;
  for (let s = r.int(1, 3); s > 0; s--) {
    const cx = r.int(margin, width - margin);
    const cy = r.int(margin, height - margin);
    d.beginPath();
    for (let i = r.int(20, 60); i >= 0; i--) d.lineTo(cx + i * 6, cy + 20 * Math.sin(i / 3 + seed));
    d.stroke();
  }
  if (color) {
    // A colour photo or form header region: blurred random colour blocks.
    const pw = Math.floor(width / 3);
    const ph = Math.floor(height / 5);
    for (let i = 0; i < 60; i++) {
      d.fillStyle = `rgb(${r.int(0, 255)},${r.int(0, 255)},${r.int(0, 255)})`;
      d.fillRect(width - margin - pw + r.random() * pw * 0.8, margin + r.random() * ph * 0.8, pw / 5, ph / 5);
    }
  }

  // Tilt and blur onto the page, then sensor noise.
  const page = document.createElement('canvas');
  page.width = width;
  page.height = height;
  const g = page.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = grey(bg);
  g.fillRect(0, 0, width, height);
  g.translate(width / 2, height / 2);
  g.rotate((r.uniform(-0.8, 0.8) * Math.PI) / 180);
  g.translate(-width / 2, -height / 2);
  g.filter = 'blur(0.6px)';
  g.drawImage(draw, 0, 0);
  g.filter = 'none';
  g.setTransform(1, 0, 0, 1, 0, 0);
  const image = g.getImageData(0, 0, width, height);
  const px = image.data;
  let s = (seed * 2654435761) >>> 0 || 1;
  for (let i = 0; i < px.length; i += 4) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const noise = ((s >>> 0) % 9) - 4; // uniform -4..4: sigma 2.6, about gen.py's 2.5
    px[i] += noise;
    px[i + 1] += noise;
    px[i + 2] += noise;
    if (color) {
      px[i] += 6;
      px[i + 2] -= 10;
    }
  }
  let jpeg: Uint8Array;
  if (color) {
    g.putImageData(image, 0, 0);
    jpeg = await toJpeg(page, quality);
  } else {
    const grey = new Uint8Array(width * height);
    for (let i = 0, j = 0; j < grey.length; i += 4, j++) grey[j] = px[i];
    jpeg = encodeGrayJpeg(grey, width, height, Math.round(quality * 100));
  }
  draw.width = draw.height = page.width = page.height = 0; // release the pixels now
  return { jpeg, width, height, colorSpace: color ? 'DeviceRGB' : 'DeviceGray' };
}

export async function generateScans(pages: number, onProgress?: Progress): Promise<GeneratedPdf> {
  const t0 = performance.now();
  const greyPool = 12;
  const colourPool = 3;
  const total = greyPool + colourPool;
  const grey: Scan[] = [];
  const colour: Scan[] = [];
  for (let i = 0; i < greyPool; i++) {
    grey.push(await fakeScan(1654, 2339, false, 1000 + i, 0.6));
    onProgress?.(i + 1, total + 1);
    await yieldToPage();
  }
  for (let i = 0; i < colourPool; i++) {
    colour.push(await fakeScan(1240, 1754, true, 2000 + i, 0.75));
    onProgress?.(greyPool + i + 1, total + 1);
    await yieldToPage();
  }
  const w = new PdfWriter();
  const font = w.alloc();
  w.obj(font, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>');
  const [W, H] = A4;
  const ids: number[] = [];
  for (let i = 0; i < pages; i++) {
    const scan = i % 8 === 7 ? colour[Math.floor(i / 8) % colour.length] : grey[i % grey.length];
    const img = w.alloc();
    const content = w.alloc();
    const page = w.alloc();
    w.obj(img, `<</Type/XObject/Subtype/Image/Width ${scan.width}/Height ${scan.height}/ColorSpace/${scan.colorSpace}/BitsPerComponent 8/Filter/DCTDecode`, scan.jpeg);
    // A small text label, so search and text selection have something on every page.
    const label = `Scanned record page ${i + 1} MRN-${100000 + i}`;
    w.obj(content, '<<', enc.encode(`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q BT /F1 7 Tf 20 12 Td (${label}) Tj ET`));
    w.obj(page, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</Im0 ${img} 0 R>>/Font<</F1 ${font} 0 R>>>>/Contents ${content} 0 R>>`);
    ids.push(page);
  }
  const file = w.finish(ids, `scans-${pages}.pdf`);
  onProgress?.(total + 1, total + 1);
  return { file, pages, ms: performance.now() - t0 };
}
