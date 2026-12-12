// The cold-start bench's static server: one built app per port, served as a production host
// would: brotli or gzip (precompressed once, kept next to the files as .br/.gz), hashed assets
// cached for a year (`immutable`), index.html revalidated, PDFs uncompressed with byte ranges and
// never cached (a new document each visit).
//
// Optional network shaping, applied to everything the server sends: `mbps` shares one link of
// that bandwidth between all responses (16 KB slices, first come first served), and `rttMs` holds
// each response that long before its first byte (request and response propagation).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
  '.ttf': 'font/ttf',
  '.icc': 'application/octet-stream',
  '.svg': 'image/svg+xml',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.wasm', '.svg', '.pfb', '.ttf', '.icc']);

/** Writes `<file>.br` and `<file>.gz` beside every compressible file under `dir` that lacks them. */
export function precompress(dir) {
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const file = path.join(d, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (COMPRESSIBLE.has(path.extname(file))) {
        const bytes = fs.readFileSync(file);
        if (bytes.length < 1024) continue;
        if (!fs.existsSync(file + '.br')) {
          fs.writeFileSync(
            file + '.br',
            zlib.brotliCompressSync(bytes, {
              params: {
                [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
                [zlib.constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
              },
            }),
          );
        }
        if (!fs.existsSync(file + '.gz')) fs.writeFileSync(file + '.gz', zlib.gzipSync(bytes, { level: 9 }));
      }
    }
  };
  walk(dir);
}

/** A shared link: `send(res, buffer)` writes the buffer at the link's pace. */
function createLink(mbps) {
  const bytesPerMs = mbps ? (mbps * 1e6) / 8 / 1000 : Infinity;
  let free = 0; // when the link is next free (performance.now() ms)
  return async function send(res, buffer) {
    if (bytesPerMs === Infinity) {
      res.end(buffer);
      return;
    }
    for (let at = 0; at < buffer.length; at += 16384) {
      if (res.destroyed) return;
      const slice = buffer.subarray(at, at + 16384);
      const now = performance.now();
      const start = Math.max(now, free);
      free = start + slice.length / bytesPerMs;
      const wait = free - now;
      if (wait > 1) await new Promise((r) => setTimeout(r, wait));
      res.write(slice);
    }
    res.end();
  };
}

/**
 * Serve `dist` (and `pdfs`, a name -> file map, under /pdf/) on a free port.
 * Returns { origin, stats, close } where stats counts the bytes sent since the last reset.
 */
export async function serve({ dist, pdfs, mbps = 0, rttMs = 0 }) {
  const send = createLink(mbps);
  const stats = { bytes: 0, requests: 0, reset() { this.bytes = 0; this.requests = 0; } };
  const cache = new Map();
  const read = (file) => {
    let entry = cache.get(file);
    if (!entry) {
      entry = { raw: fs.readFileSync(file), mtime: fs.statSync(file).mtimeMs };
      for (const [enc, ext] of [['br', '.br'], ['gzip', '.gz']]) {
        if (fs.existsSync(file + ext)) entry[enc] = fs.readFileSync(file + ext);
      }
      cache.set(file, entry);
    }
    return entry;
  };
  const server = http.createServer(async (req, res) => {
    stats.requests += 1;
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file;
    let pdf = false;
    if (url.startsWith('/pdf/')) {
      file = pdfs[url.slice(5)];
      pdf = true;
    } else {
      file = path.join(dist, url === '/' ? 'index.html' : url);
      if (!file.startsWith(dist)) file = null;
    }
    if (rttMs) await new Promise((r) => setTimeout(r, rttMs));
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    const ext = path.extname(file);
    const headers = { 'content-type': TYPES[ext] ?? 'application/octet-stream' };
    if (pdf) {
      // A document is new each time: never cached, never compressed, byte ranges allowed.
      const size = fs.statSync(file).size;
      headers['cache-control'] = 'no-store';
      headers['accept-ranges'] = 'bytes';
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
      let start = 0;
      let end = size - 1;
      if (range) {
        start = range[1] === '' ? size - Number(range[2]) : Number(range[1]);
        end = range[1] !== '' && range[2] !== '' ? Math.min(Number(range[2]), size - 1) : size - 1;
        headers['content-range'] = `bytes ${start}-${end}/${size}`;
      }
      headers['content-length'] = end - start + 1;
      res.writeHead(range ? 206 : 200, headers);
      const fd = fs.openSync(file, 'r');
      try {
        // Large files go in 4 MB pieces, so a cancelled request stops reading.
        for (let at = start; at <= end && !res.destroyed; at += 4 << 20) {
          const len = Math.min(4 << 20, end - at + 1);
          const buf = Buffer.allocUnsafe(len);
          fs.readSync(fd, buf, 0, len, at);
          stats.bytes += len;
          if (mbps) await sendPart(res, buf, send);
          else if (!res.write(buf)) await new Promise((r) => res.once('drain', r));
        }
      } finally {
        fs.closeSync(fd);
      }
      res.end();
      return;
    }
    const entry = read(file);
    const etag = `"${entry.raw.length.toString(16)}-${Math.round(entry.mtime).toString(16)}"`;
    headers.etag = etag;
    headers['cache-control'] = url.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : url.startsWith('/pdfjs/')
        ? 'public, max-age=86400'
        : 'no-cache';
    headers.vary = 'accept-encoding';
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers).end();
      return;
    }
    const accept = req.headers['accept-encoding'] ?? '';
    let body = entry.raw;
    if (entry.br && /\bbr\b/.test(accept)) {
      body = entry.br;
      headers['content-encoding'] = 'br';
    } else if (entry.gzip && /\bgzip\b/.test(accept)) {
      body = entry.gzip;
      headers['content-encoding'] = 'gzip';
    }
    headers['content-length'] = body.length;
    stats.bytes += body.length;
    res.writeHead(200, headers);
    await send(res, body);
  });
  server.keepAliveTimeout = 60000;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    stats,
    close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }),
  };
}

/** One piece of a streamed response through the shaped link, without ending the response. */
async function sendPart(res, buffer, send) {
  // `send` ends the response it is given: hand it a stand-in that forwards writes only.
  const part = { destroyed: false, write: (b) => res.write(b), end() {} };
  Object.defineProperty(part, 'destroyed', { get: () => res.destroyed });
  await send(part, buffer);
}
