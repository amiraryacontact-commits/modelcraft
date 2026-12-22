/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Factory's server part (the package app/dravo/addons/factory, addon.json "server"), loaded by devshell/serve.mjs.
 *
 *   /api/factory/engine/engine.js   the 3DGEN-Factory studio's engine as one module (engine-build.mjs), and its chunks:
 *                                   built with the studio's own Vite into devshell/vendor/factory-engine on first use, and
 *                                   again when the studio's sources change
 *   /api/factory/files/<path>       the studio's pictures and ornaments (its public folder), read only
 *   status()                        the "factoryEngine" part of GET /api/dravo/status
 *
 * The studio is the folder DRAVO_FACTORY_DIR; nothing is written there. Without it the routes say so (503) and the panel too.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FILES_BASE = '/api/factory/files/';
const ENGINE_BASE = '/api/factory/engine/';
const FOLDERS = ['polyhaven', 'textures', 'assets', 'ornaments', 'kitchen', 'fonts'];
const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.ttf': 'font/ttf', '.hdr': 'application/octet-stream' };

/** The file under `dir` a request path names, or null: known folders and types only, never outside `dir`. */
export function publicFile(dir, rest) {
  let p;
  try { p = decodeURIComponent(rest); } catch { return null; }
  if (!p || /[\\\0:]/.test(p) || p.split('/').some((s) => !s || s.startsWith('.'))) return null;
  if (!FOLDERS.includes(p.split('/')[0]) || !TYPES[path.extname(p).toLowerCase()]) return null;
  const file = path.resolve(dir, p);
  return file.startsWith(path.resolve(dir) + path.sep) ? file : null;
}

/** What the engine is made of, as one short text: every source's size and time, the entry's and the builder's. */
function stampOf(studio) {
  const h = createHash('sha256');
  const add = (f) => { const s = fs.statSync(f); h.update(`${f}|${s.size}|${s.mtimeMs}\n`); };
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.(jsx?|json)$/.test(e.name)) add(f); } };
  walk(path.join(studio, 'src'));
  for (const f of ['package.json', 'package-lock.json']) if (fs.existsSync(path.join(studio, f))) add(path.join(studio, f));
  for (const f of ['studio-entry.js', 'engine-build.mjs']) add(path.join(HERE, f));
  return h.digest('hex').slice(0, 24);
}

export function serverAddon(host, env = process.env) {
  const { guardRefusal, childEnv, log = console } = host;
  const STUDIO = env.DRAVO_FACTORY_DIR ? path.resolve(env.DRAVO_FACTORY_DIR) : '';
  const OUT = path.join(host.vendorDir || path.resolve(HERE, '../../../../devshell/vendor'), 'factory-engine');
  const STAMP = path.join(OUT, 'stamp.txt');
  let building = null, child = null, checked = 0;

  const missing = () => (!STUDIO ? 'DRAVO_FACTORY_DIR' : !fs.existsSync(path.join(STUDIO, 'src', 'models', 'registry.js')) ? 'folder'
    : !fs.existsSync(path.join(STUDIO, 'node_modules', 'vite', 'dist', 'node', 'index.js')) ? 'npm install' : '');
  const builtStamp = () => { try { return fs.readFileSync(STAMP, 'utf8'); } catch { return ''; } };

  /** The engine built and up to date with the studio's sources (looked at again after 3 s at the earliest). */
  function ensure() {
    if (building) return building;
    if (Date.now() - checked < 3000 && builtStamp()) return Promise.resolve();
    building = (async () => {
      const want = stampOf(STUDIO);
      if (builtStamp() !== want || !fs.existsSync(path.join(OUT, 'engine.js'))) {
        const t0 = Date.now();
        let out = '';
        const code = await new Promise((resolve) => {
          child = spawn(process.execPath, [path.join(HERE, 'engine-build.mjs'), STUDIO, OUT, FILES_BASE], { cwd: STUDIO, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
          const take = (d) => { out = (out + d).slice(-4000); };
          child.stdout.on('data', take); child.stderr.on('data', take);
          child.on('error', (e) => { out += e.message; resolve(-1); });
          child.on('exit', resolve);
        });
        child = null;
        if (code !== 0) { log.warn(`[factory] engine build failed (${code}):\n${out}`); throw new Error('Factory mühərriki yığılmadı (serverin jurnalına baxın)'); }
        fs.writeFileSync(STAMP, want);
        log.log(`[factory] engine built in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      }
      checked = Date.now();
    })().finally(() => { building = null; });
    return building;
  }

  function file(req, res, f, type, cache) {
    let s;
    try { s = fs.statSync(f); } catch { s = null; }
    if (!s?.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found'); return; }
    const tag = `"${s.size.toString(36)}-${Math.round(s.mtimeMs).toString(36)}"`;
    const head = { 'Content-Type': type, 'Cache-Control': cache, ETag: tag, 'X-Content-Type-Options': 'nosniff' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head); res.end(); return; }
    res.writeHead(200, { ...head, 'Content-Length': s.size });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(f).on('error', () => res.destroy()).pipe(res);
  }

  return {
    async route(req, res, u) {
      const engine = u.pathname.startsWith(ENGINE_BASE), files = u.pathname.startsWith(FILES_BASE);
      if (!engine && !files) return false;
      const say = (status, error) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify({ ok: false, error })); return true; };
      req.resume();
      const refused = guardRefusal(req, { what: 'Dravo Factory' });
      if (refused) return say(403, refused);
      if (req.method !== 'GET' && req.method !== 'HEAD') return say(405, 'GET only');
      const lack = missing();
      if (lack) return say(503, lack);
      if (files) {
        const f = publicFile(path.join(STUDIO, 'public'), u.pathname.slice(FILES_BASE.length));
        if (!f) return say(404, 'not found');
        file(req, res, f, TYPES[path.extname(f).toLowerCase()], 'private, max-age=600');
        return true;
      }
      const name = u.pathname.slice(ENGINE_BASE.length);
      if (!/^(engine|chunk-[\w.-]+)\.js$/.test(name) || name.includes('..')) return say(404, 'not found');
      if (name === 'engine.js') try { await ensure(); } catch (e) { return say(500, e.message); }
      file(req, res, path.join(OUT, name), 'text/javascript; charset=utf-8', name === 'engine.js' ? 'no-cache' : 'private, max-age=31536000, immutable');
      return true;
    },
    async status() { return { factoryEngine: { set: !missing(), missing: missing(), built: !!builtStamp() } }; },
    stop() { try { child?.kill(); } catch {} },
  };
}
