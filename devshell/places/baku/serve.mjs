// SPDX-License-Identifier: Apache-2.0
// The page that draws Baku's places (bake.html) and a folder to put its pictures in; this computer only.
//   node devshell/places/baku/serve.mjs <work folder> [--port 8092]      then http://localhost:8092/?shot=baku_bulvar
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..'), OUT = path.resolve(process.argv[2]), PORT = +(process.argv[process.argv.indexOf('--port') + 1] || 8092) || 8092;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm' };
const inside = (base, rel) => { const p = path.resolve(base, '.' + path.posix.normalize('/' + rel)); return p.startsWith(base + path.sep) ? p : null; };
const MAPS = [['/assets/dravo-rt/', path.join(ROOT, 'devshell/vendor/dravo-rt')], ['/assets/apps/modelcraft/dev/', path.join(ROOT, 'app')], ['/assets/dravo-pbr/', path.join(ROOT, 'modules/materials')], ['/assets/vendor/', path.join(ROOT, 'devshell/vendor')], ['/out/', OUT], ['/', HERE]];

http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x'), p = decodeURIComponent(pathname);
  if (req.method === 'POST' && /^\/save\/[\w.-]+$/.test(p)) {
    if (req.headers.origin && req.headers.origin !== `http://localhost:${PORT}`) { res.writeHead(403).end(); return; }
    const file = path.join(OUT, path.basename(p)), to = fs.createWriteStream(file);
    req.pipe(to); to.on('finish', () => res.end('ok')); return;
  }
  if (p === '/') {
    const { imports } = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/dravo.json'), 'utf8'));
    res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' }).end(fs.readFileSync(path.join(HERE, 'bake.html'), 'utf8').replace('{}', JSON.stringify({ imports: { ...Object.fromEntries(Object.entries(imports).map(([k, v]) => [k, '/' + v])), 'three/examples/jsm/postprocessing/Pass.js': '/assets/vendor/three-gpu-pathtracer/0.0.26/three-addons/Pass.js' } })));
    return;
  }
  const [url, base] = MAPS.find(([u]) => p.startsWith(u)), file = inside(base, p.slice(url.length));
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`Baku: http://localhost:${PORT}/`));
