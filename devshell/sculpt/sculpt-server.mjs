/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sculpt-server.mjs — Dravo Sculpt: the Mesh Editor web component (peer2p/mesheditor, Apache-2.0; an unmodified copy in
 * devshell/vendor/dravo-sculpt/, devshell/dravo-sculpt.json) on its own origin, with Dravo's name, look and bridge around
 * it. serve.mjs starts it on first use (like Dravo Factory and Dravo Render, but in its own process: nothing to build).
 *   /                        the page (devshell/sculpt/index.html)
 *   /mesheditor/*            the web component's files
 *   /@dravo/sculpt.js        the bridge (app/dravo-sculpt-host.js, the Dravo pages that may talk to it filled in)
 *   /@dravo/sculpt-panel.js  Dravo's brush panel (app/dravo-sculpt-panel.js)
 *   /@dravo/sculpt.css       Dravo's look over it (app/dravo-sculpt.css)
 *   /@dravo/fonts.css, /@dravo/ui/*, /@dravo/mark.svg   Dravo's font, icons and mark
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SCULPT_DIR = path.join(HERE, '..', 'vendor', 'dravo-sculpt', 'mesheditor');
export const SCULPT_BUNDLE = path.join(SCULPT_DIR, 'standalone', 'mesheditor-element.bundle.js');
const APP = path.join(HERE, '..', '..', 'app');
const UI = path.join(HERE, '..', 'vendor', 'dravo-ui');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.png': 'image/png', '.map': 'application/json', '.json': 'application/json' };
const inside = (root, rel) => { const r = path.resolve(root), p = path.resolve(r, rel); return p === r || p.startsWith(r + path.sep) ? p : null; };
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

/** The Dravo mark (the loader's path), in one colour. */
export function markSvg(fill = '#D97757') {
  const d = /<path[^>]*\sd="([^"]+)"/.exec(read(path.join(APP, 'dravo', 'loader.js')))?.[1] || '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="3350 1600 4910 3500"><path fill="${fill}" fill-rule="evenodd" clip-rule="evenodd" d="${d}"/></svg>`;
}

/** What the Sculpt origin serves for a path: { type, body | file, cache } or { status } or null (404). */
export function sculptFile(url, { hosts = [] } = {}) {
  let p;
  try { p = decodeURIComponent(String(url).split('?')[0]); } catch { return { status: 400 }; }
  if (p === '/' || p === '/index.html') return { type: TYPES['.html'], body: read(path.join(HERE, 'index.html')) };
  if (p === '/@dravo/sculpt.js') return { type: TYPES['.js'], body: read(path.join(APP, 'dravo-sculpt-host.js')).replace('__DRAVO_HOSTS__', JSON.stringify(hosts)) };
  if (p === '/@dravo/sculpt-panel.js') return { type: TYPES['.js'], body: read(path.join(APP, 'dravo-sculpt-panel.js')) };
  // the Mesh Editor asks for its MCP relay and skills (its own server, not here): "none", quietly
  if (p === '/api/mcp/status') return { type: TYPES['.json'], body: '{"ok":false,"connected":false}' };
  if (p === '/api/skills') return { type: TYPES['.json'], body: '[]' };
  if (p === '/@dravo/sculpt.css') return { type: TYPES['.css'], body: read(path.join(APP, 'dravo-sculpt.css')) };
  if (p === '/@dravo/fonts.css') return { type: TYPES['.css'], body: read(path.join(APP, 'dravo', 'fonts.css')).split('/assets/dravo-ui/').join('/@dravo/ui/') };
  if (p === '/@dravo/mark.svg' || p === '/favicon.ico') return { type: TYPES['.svg'], body: markSvg() };
  let m = /^\/@dravo\/ui\/(.+)$/.exec(p);
  if (m) return fileIn(UI, m[1], true);
  m = /^\/mesheditor\/(.+)$/.exec(p);
  if (m) return fileIn(SCULPT_DIR, m[1], false);
  return null;
}
function fileIn(root, rel, immutable) {
  const f = inside(root, rel);
  if (!f || !fs.existsSync(f) || !fs.statSync(f).isFile()) return { status: 404 };
  return { type: TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', file: f, cache: immutable ? 'max-age=86400' : 'no-cache' };
}

/** The Sculpt server on 127.0.0.1:port; resolves with it once it listens. */
export function startSculptServer(port, { hosts = [] } = {}) {
  const server = http.createServer((req, res) => {
    req.resume();
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    const hit = sculptFile(req.url || '/', { hosts });
    const head = {
      'X-Content-Type-Options': 'nosniff',
      // only the Dravo pages may frame it
      'Content-Security-Policy': `frame-ancestors 'self' ${hosts.join(' ')}`,
    };
    if (!hit) { res.writeHead(404, head); return res.end('Not found'); }
    if (hit.status) { res.writeHead(hit.status, head); return res.end(); }
    const type = hit.type + (/^text\//.test(hit.type) ? '; charset=utf-8' : '');
    if (hit.file) {
      res.writeHead(200, { ...head, 'Content-Type': type, 'Content-Length': fs.statSync(hit.file).size, 'Cache-Control': hit.cache });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(hit.file).on('error', () => res.destroy()).pipe(res);
    }
    res.writeHead(200, { ...head, 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : hit.body);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => { server.off('error', reject); resolve(server); });
  });
}
