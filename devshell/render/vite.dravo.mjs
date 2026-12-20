/* SPDX-License-Identifier: Apache-2.0 */
/**
 * vite.dravo.mjs — Dravo Render: the 3DGEN Render Studio (the real-time WebGPU world and the AI render) run by its own
 * Vite, with Dravo's look and name on top. serve.mjs starts it (`vite --config devshell/render/vite.dravo.mjs`, cwd = the
 * studio's folder) with:
 *   DRAVO_RENDER_DIR    the studio's folder (read only: its own vite.config.js, sources, public files)
 *   DRAVO_APP_DIR       Dravo's app/ (the embed script and stylesheet, the Dravo mark)
 *   DRAVO_UI_DIR        Dravo's vendored icons and Inter font (devshell/vendor/dravo-ui)
 *   DRAVO_HOST_ORIGINS  the Dravo pages that may talk to the studio (postMessage)
 * Nothing is written into the studio's folder: Vite's cache goes to devshell/vendor/render-vite.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { markSvg } from '../factory/vite.dravo.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(process.env.DRAVO_RENDER_DIR || process.env.DRAVO_STUDIO_DIR || process.cwd());
const APP = path.resolve(process.env.DRAVO_APP_DIR || path.join(HERE, '..', '..', 'app'));
const UI = path.resolve(process.env.DRAVO_UI_DIR || path.join(HERE, '..', 'vendor', 'dravo-ui'));
const HOSTS = String(process.env.DRAVO_HOST_ORIGINS || 'http://localhost:8765,http://127.0.0.1:8765').split(',').map((s) => s.trim()).filter(Boolean);

const TYPES = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
const inside = (root, rel) => { const p = path.resolve(root, rel); return p === root || p.startsWith(root + path.sep) ? p : null; };
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

/** The studio's names on its own page are Dravo's. */
export function dravoNames(text) {
  return String(text)
    .replace(/3DGEN Render Studio/g, 'Dravo Render')
    .replace(/3DGEN\.studio/g, 'Dravo - 3dgen.studio')
    .replace(/3DGEN/g, 'Dravo');
}

/** The page: Dravo's title, mark, font, stylesheet and script; the studio's logo is Dravo's mark; no Google Fonts call. */
export function dravoHtml(html) {
  const tags = [
    '<link rel="stylesheet" href="/@dravo/fonts.css">',
    '<link rel="stylesheet" href="/@dravo/embed.css">',
    '<link rel="icon" href="/@dravo/mark.svg" type="image/svg+xml">',
    '<script src="/@dravo/embed.js" data-studio="render"></script>',
  ].join('\n\t');
  return dravoNames(html)
    .replace(/<title>[^<]*<\/title>/i, '<title>Dravo Render</title>')
    .replace(/<link rel="icon"[^>]*>/gi, '')
    .replace(/<link rel="preconnect" href="https:\/\/fonts\.(googleapis|gstatic)\.com"[^>]*>/gi, '')
    .replace(/<link href="https:\/\/fonts\.googleapis\.com\/[^"]*" rel="stylesheet"\s*\/?>/gi, '')
    .replace(/(<img class="loader-logo" src=")[^"]*(")/, '$1/@dravo/mark.svg$2')
    .replace(/<html([^>]*)>/i, (m, a) => `<html${a} data-dravo="render">`)
    .replace(/<\/head>/i, `\t${tags}\n</head>`);
}

/** What Dravo serves to the studio's page: its embed, its font, its mark (also for the studio's own logo files). */
export function dravoFile(url) {
  const p = decodeURIComponent(String(url).split('?')[0]);
  if (p === '/@dravo/embed.js') return { type: TYPES['.js'], body: read(path.join(APP, 'dravo-factory-embed.js')).replace('__DRAVO_HOSTS__', JSON.stringify(HOSTS)) };
  if (p === '/@dravo/embed.css') return { type: TYPES['.css'], body: read(path.join(APP, 'dravo-render-embed.css')) };
  if (p === '/@dravo/fonts.css') return { type: TYPES['.css'], body: read(path.join(APP, 'dravo', 'fonts.css')).split('/assets/dravo-ui/').join('/@dravo/ui/') };
  if (p === '/@dravo/mark.svg') return { type: TYPES['.svg'], body: markSvg() };
  if (/^\/logos\/3dgenrenderstudio(_Images\/[^/]+\.png|\.svg)$/.test(p)) return { type: TYPES['.svg'], body: markSvg() };   // the studio's logo: Dravo's mark
  const m = /^\/@dravo\/ui\/(.+)$/.exec(p);
  if (m) {
    const f = inside(UI, m[1]);
    if (!f || !fs.existsSync(f) || !fs.statSync(f).isFile()) return { status: 404 };
    return { type: TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', body: fs.readFileSync(f), immutable: true };
  }
  return null;
}

/** The studio's own orange and yellow, written straight into its stylesheets and its panel's script, as Dravo's accent
 * (the sky's and the sun's colours, which are the scene's, stay). Applied as the files are served; never written. */
const COLOURS = [
  [/#f9a431\b/gi, '#F2A07F'], [/#f69133\b/gi, '#DF7F5F'], [/#f08a24\b/gi, '#C96A4B'], [/#d07039\b/gi, '#C96A4B'],
  [/#ffe2c2\b/gi, '#FFE0CF'], [/#ffe7c8\b/gi, '#FFE6DA'],
  [/rgba\(\s*246\s*,\s*145\s*,\s*51\s*,/g, 'rgba(223, 127, 95,'], [/rgba\(\s*249\s*,\s*164\s*,\s*49\s*,/g, 'rgba(242, 160, 127,'],
  [/rgba\(\s*240\s*,\s*138\s*,\s*36\s*,/g, 'rgba(201, 106, 75,'], [/rgba\(\s*208\s*,\s*112\s*,\s*57\s*,/g, 'rgba(201, 106, 75,'],
  [/(--tw-aqua-rgb:\s*)246,\s*145,\s*51/g, '$1223, 127, 95'], [/(--tw-sun-rgb:\s*)208,\s*112,\s*57/g, '$1201, 106, 75'],
];
export function dravoColours(code) {
  let out = String(code);
  for (const [re, to] of COLOURS) out = out.replace(re, to);
  return out;
}
const recoloured = (id) => { const f = String(id).split('?')[0].replace(/\\/g, '/'); return /\.css$/.test(f) || /\/src\/ui\/UI\.js$/.test(f); };

/** Before Vite reads them: the studio's stylesheets (and its shell's) and its panel script in Dravo's colour. */
function dravoColourPlugin() {
  return { name: 'dravo-render-colours', enforce: 'pre', transform(code, id) { return recoloured(id) ? { code: dravoColours(code), map: null } : null; } };
}

function dravoPlugin() {
  return {
    name: 'dravo-render',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const hit = dravoFile(req.url || '');
        if (!hit) return next();
        if (hit.status) { res.statusCode = hit.status; return res.end(); }
        res.setHeader('Content-Type', hit.type + (/^text\//.test(hit.type) ? '; charset=utf-8' : ''));
        res.setHeader('Cache-Control', hit.immutable ? 'max-age=86400' : 'no-store');
        res.end(hit.body);
      });
    },
    transformIndexHtml: { order: 'pre', handler: (html) => dravoHtml(html) },
  };
}

export default async function config(env) {
  const own = path.join(DIR, 'vite.config.js');
  let base = {};
  if (fs.existsSync(own)) {
    const mod = await import(pathToFileURL(own).href);
    base = typeof mod.default === 'function' ? await mod.default(env) : mod.default || {};
  }
  // the studio's own allow list (its folder and the shell package it imports from beside it), as real paths
  const allow = [DIR, ...((base.server?.fs?.allow) || []).map((a) => path.resolve(DIR, a))]
    .map((a) => { try { return fs.realpathSync(a); } catch { return a; } });
  return {
    ...base,
    root: DIR,
    cacheDir: path.join(HERE, '..', 'vendor', 'render-vite'),
    clearScreen: false,
    plugins: [dravoColourPlugin(), ...(base.plugins || []), dravoPlugin()],
    server: { ...(base.server || {}), host: '127.0.0.1', strictPort: true, open: false, fs: { strict: true, allow: [...new Set(allow)] } },
  };
}
