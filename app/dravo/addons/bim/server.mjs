/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo BIM's server part (the package app/dravo/addons/bim, addon.json "server"): the dev server (devshell/serve.mjs) loads it
 * when the package is there. Without the package there is no /api/bim/ and no /cad/: nothing else in the server names them.
 *
 *   /api/bim/<rest>   → the Dravo BIM engine's /api/<rest> (the 3dgen-ai folder, DRAVO_BIM_DIR), started on first use
 *   /api/bim/_status  whether it is up
 *   /cad/…            the engine's drawing studio page as Dravo CAD (cad-embed.{js,css} put in), and its own absolute requests
 *                     (told apart by their Referer)
 *   status()          the "bim" part of GET /api/dravo/status
 *
 * serverAddon(host) takes what it needs from the dev server (host.guardRefusal, host.childEnv, host.readJsonBody, host.readRaw):
 * one guard for every route, the same child environment (no Claude key), the same body limits.
 */
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_URL = 'http://127.0.0.1:8080';

/** The studio path a request is for, or null when it is Dravo's own. */
export function cadTarget(req, u) {
  if (u.pathname === '/cad' || u.pathname.startsWith('/cad/')) return u.pathname.slice(4) || '/';
  const ref = req.headers.referer;
  if (!ref) return null;
  try {
    const r = new URL(ref);
    // /vendor/ is the studio's only (Dravo's vendor files are under /assets/vendor/): three.js modules importing each other
    if (r.host === req.headers.host && (r.pathname.startsWith('/cad/') || r.pathname.startsWith('/vendor/'))) return u.pathname;
  } catch {}
  return null;
}

/**
 * The studio URL for a path (and query) under it, or null when it would leave the studio: a protocol-relative "//host/…"
 * or anything else that resolves to another origin is refused, so /cad/ and /api/bim/ can never proxy another site.
 */
export function studioUrl(rest, search = '', base = new URL(DEFAULT_URL)) {
  if (typeof rest !== 'string' || !rest.startsWith('/') || rest.startsWith('//') || rest.includes('\\') || rest.includes('..')) return null;
  let target;
  try { target = new URL(rest + search, base); } catch { return null; }
  return target.origin === base.origin ? target : null;
}

export function serverAddon(host, env = process.env) {
  const { guardRefusal, childEnv, readJsonBody, readRaw, log = console } = host;
  // The studio binds 127.0.0.1 and refuses requests a page of another site sends, so the browser reaches it through here.
  const BIM_URL = new URL(env.DRAVO_BIM_URL || DEFAULT_URL);
  // Dravo itself may be on the engine's port (serve.mjs --port 8080): the engine then takes the next one, or Dravo would ask itself
  if (!env.DRAVO_BIM_URL && host.port && Number(BIM_URL.port) === Number(host.port)) BIM_URL.port = String(Number(BIM_URL.port) + 1);
  const BIM_DIR = env.DRAVO_BIM_DIR ? path.resolve(env.DRAVO_BIM_DIR) : '';
  let child = null, starting = null;

  /** Whether something listens on the studio's port. */
  function up(timeout = 800) {
    return new Promise((resolve) => {
      const sock = net.connect({ host: BIM_URL.hostname, port: Number(BIM_URL.port || 80) });
      const done = (ok) => { sock.destroy(); resolve(ok); };
      sock.setTimeout(timeout, () => done(false));
      sock.once('connect', () => done(true));
      sock.once('error', () => done(false));
    });
  }

  /** Start the studio (python server/app.py in DRAVO_BIM_DIR) when it is not running, once for all who ask meanwhile; resolves when it answers.
   *  Looked at anew for every request: a studio started elsewhere (its own window) can also stop there. */
  function ensure() {
    if (starting) return starting;
    starting = (async () => {
      if (await up()) return true;
      if (!BIM_DIR || !fs.existsSync(path.join(BIM_DIR, 'server', 'app.py'))) return false;
      if (!child) {   // else it is ours and still on its way up
        const py = env.DRAVO_BIM_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
        child = spawn(py, [path.join('server', 'app.py')], {
          cwd: BIM_DIR, env: childEnv({ PORT: String(BIM_URL.port || 8080), PYTHONIOENCODING: 'utf-8' }), stdio: ['ignore', 'pipe', 'pipe'],
        });
        const out = (d) => { for (const line of String(d).split(/\r?\n/)) if (line.trim()) log.log('[bim] ' + line); };
        child.stdout.on('data', out);
        child.stderr.on('data', out);
        child.on('error', (e) => { log.log('[bim] ' + e.message); child = null; });   // no Python on this computer
        child.on('exit', (code) => { log.log('[bim] studio stopped (' + code + ')'); child = null; });
      }
      for (let i = 0; i < 120; i++) {   // a first start imports a lot: up to a minute
        if (await up()) return true;
        if (!child) return false;
        await new Promise((r) => setTimeout(r, 500));
      }
      return false;
    })();
    starting.then(() => { starting = null; }, () => { starting = null; });
    return starting;
  }

  /** The same guard as the AI proxy, for any method: this computer, this page; a POST only as JSON. */
  const bimRefusal = (req) => (req.method === 'POST' ? guardRefusal(req, { what: 'BIM', json: true }) : guardRefusal(req, { what: 'BIM', origin: 'writes', navigate: true }));
  /** Only this computer and this page, for every method (the studio's own uploads are not always JSON). */
  const cadRefusal = (req) => guardRefusal(req, { what: 'Dravo CAD', origin: 'writes', navigate: true });

  // the Dravo CAD look and name, put into the studio's page (read each time: edits show on reload)
  const cadEmbed = () => {
    const read = (n) => { try { return fs.readFileSync(path.join(HERE, n), 'utf8'); } catch { return ''; } };
    return { css: read('cad-embed.css'), js: read('cad-embed.js') };
  };

  async function proxyCad(req, res, u, rest) {
    const fail = (status, error) => { res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(error); };
    const refused = cadRefusal(req);
    if (refused) { req.resume(); return fail(403, refused); }
    if (u.pathname === '/cad') { req.resume(); res.writeHead(302, { Location: '/cad/' + u.search }); return res.end(); }
    const target = /^\/[\w./@%+-]*$/.test(rest) ? studioUrl(rest, u.search, BIM_URL) : null;
    if (!target) { req.resume(); return fail(400, 'Bad path'); }
    if (!(await ensure())) { req.resume(); return fail(503, 'Dravo CAD: Dravo BIM did not start (set DRAVO_BIM_DIR in .env)'); }
    let body;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      try { body = await readRaw(req); } catch (e) { return fail(e.status || 400, e.message); }
    } else req.resume();
    try {
      const headers = {};
      for (const k of ['content-type', 'accept', 'range', 'x-dravo-hold']) if (req.headers[k]) headers[k] = req.headers[k];
      const r = await fetch(target, { method: req.method, headers, body, signal: AbortSignal.timeout(10 * 60 * 1000) });
      const head = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
      for (const k of ['content-type', 'content-disposition', 'content-range', 'accept-ranges']) { const v = r.headers.get(k); if (v) head[k] = v; }
      let buf = Buffer.from(await r.arrayBuffer());
      if (/text\/html/i.test(head['content-type'] || '') && (rest === '/' || rest === '/index.html')) {
        const { css, js } = cadEmbed();
        const html = buf.toString('utf8')
          .replace(/<title>[^<]*<\/title>/i, '<title>Dravo CAD</title>')
          .replace(/<head>/i, `<head>\n<script>${js}</script>`)
          .replace(/<\/head>/i, `<style>${css}</style>\n</head>`);
        buf = Buffer.from(html, 'utf8');
      }
      res.writeHead(r.status, { ...head, 'Content-Length': buf.length });
      res.end(req.method === 'HEAD' ? undefined : buf);
    } catch (e) {
      if (!res.headersSent) fail(502, 'Dravo CAD: Dravo BIM did not answer: ' + (e.message || e));
    }
  }

  /** /api/bim/<rest> → <studio>/api/<rest>: the body and the answer passed through as they are (PDF, GLB, IFC, CSV, JSON). */
  async function proxyBim(req, res, u) {
    const fail = (status, error) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify({ ok: false, error, ...(status > 500 ? { down: true } : {}) })); };   // down: the studio is not there, not a no of its own
    const refused = bimRefusal(req);
    if (refused) { req.resume(); return fail(403, refused); }
    const rest = u.pathname.slice('/api/bim/'.length);
    if (rest === '_status') {
      req.resume();
      const isUp = await up();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, up: isUp, autostart: !!BIM_DIR }));
    }
    const target = /^[a-zA-Z0-9_./-]+$/.test(rest) ? studioUrl('/api/' + rest, u.search, BIM_URL) : null;
    if (!target) { req.resume(); return fail(400, 'Bad path'); }
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') { req.resume(); return fail(405, 'GET or POST only'); }
    if (!(await ensure())) {
      req.resume();
      return fail(503, BIM_DIR ? 'Dravo BIM did not start (see the server log)' : 'Dravo BIM is not running: start it, or set DRAVO_BIM_DIR in .env');
    }
    let body;
    if (req.method === 'POST') {
      try { body = JSON.stringify(await readJsonBody(req, 64 * 1024 * 1024)); } catch (e) { return fail(e.status || 400, e.message); }
    } else req.resume();
    try {
      const r = await fetch(target, {
        method: req.method === 'POST' ? 'POST' : 'GET',
        headers: { ...(body ? { 'Content-Type': 'application/json; charset=utf-8' } : {}), ...(req.headers['x-dravo-hold'] ? { 'X-Dravo-Hold': req.headers['x-dravo-hold'] } : {}) },   // whose building it is about (building.js)
        body,
        signal: AbortSignal.timeout(10 * 60 * 1000),   // a house design and build can take minutes
      });
      const head = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
      for (const k of ['content-type', 'content-disposition']) { const v = r.headers.get(k); if (v) head[k] = v; }
      const buf = Buffer.from(await r.arrayBuffer());
      res.writeHead(r.status, { ...head, 'Content-Length': buf.length });
      res.end(buf);
    } catch (e) {
      if (!res.headersSent) fail(502, 'Dravo BIM did not answer: ' + (e.message || e));
    }
  }

  return {
    id: 'bim',
    /** Handles the request when it is Dravo BIM's (true), else leaves it to the server (false). */
    async route(req, res, u) {
      if (u.pathname.startsWith('/api/bim/')) { await proxyBim(req, res, u); return true; }
      const cadRest = cadTarget(req, u);
      if (cadRest !== null) { await proxyCad(req, res, u, cadRest); return true; }
      return false;
    },
    async status() { return { bim: { set: !!BIM_DIR, url: BIM_URL.origin, up: await up(), autostart: !!BIM_DIR } }; },
    stop() { try { child?.kill(); } catch {} },
  };
}
