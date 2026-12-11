// The consumer test's two servers:
//   :4545  the shadcn registry (registry/public) + a stub of shadcn's base-color file
//   :4873  an npm registry: the `pnpm pack` tarballs (bm-pdf-view and @bm-pdf-view/*); every other
//          package's metadata is fetched from registry.npmjs.org (run with NODE_USE_ENV_PROXY=1)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const registryPublic = new URL('../../public', import.meta.url).pathname;
const tarballs = process.env.TARBALLS ?? process.argv[2];
const stubColor = JSON.stringify({ inlineColors: { light: {}, dark: {} }, cssVars: { light: {}, dark: {} }, inlineColorsTemplate: '', cssVarsTemplate: '' });

http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (/^\/r\/colors\/[\w-]+\.json$/.test(url)) {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(stubColor);
  }
  const file = path.join(registryPublic, path.normalize(url));
  if (!file.startsWith(registryPublic) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    return res.end('not found');
  }
  res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
  fs.createReadStream(file).pipe(res);
}).listen(4545);

const packages = new Map();
for (const name of fs.readdirSync(tarballs)) {
  if (!name.endsWith('.tgz')) continue;
  const abs = path.join(tarballs, name);
  const manifest = JSON.parse(execFileSync('tar', ['-xzOf', abs, 'package/package.json'], { encoding: 'utf8' }));
  const bytes = fs.readFileSync(abs);
  manifest.dist = {
    tarball: `http://localhost:4873/-/${name}`,
    shasum: crypto.createHash('sha1').update(bytes).digest('hex'),
    integrity: `sha512-${crypto.createHash('sha512').update(bytes).digest('base64')}`,
  };
  packages.set(manifest.name, { manifest, file: abs });
}
http.createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url.startsWith('/-/')) {
    const file = path.join(tarballs, path.basename(url));
    if (!fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    return fs.createReadStream(file).pipe(res);
  }
  const pkg = packages.get(url.slice(1));
  if (pkg) {
    const { manifest } = pkg;
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ name: manifest.name, 'dist-tags': { latest: manifest.version }, versions: { [manifest.version]: manifest } }));
  }
  try {
    const upstream = await fetch(`https://registry.npmjs.org${req.url}`, { headers: { accept: req.headers.accept ?? 'application/json' } });
    res.writeHead(upstream.status, { 'content-type': upstream.headers.get('content-type') ?? 'application/json' });
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    res.writeHead(502).end(String(error));
  }
}).listen(4873);
console.log(`serving registry on :4545, ${packages.size} npm packages on :4873`);
