/* SPDX-License-Identifier: Apache-2.0 */
/**
 * vite.dravo.mjs — Dravo Factory: the 3DGEN-Factory studio run by its own Vite, with Dravo's look and name on top.
 * serve.mjs starts it (`vite --config devshell/factory/vite.dravo.mjs`, cwd = the studio's folder) with:
 *   DRAVO_FACTORY_DIR   the studio's folder (read only: its own vite.config.js, sources, public files)
 *   DRAVO_APP_DIR       Dravo's app/ (the embed script and stylesheet, the Dravo mark)
 *   DRAVO_UI_DIR        Dravo's vendored icons and Inter font (devshell/vendor/dravo-ui)
 *   DRAVO_HOST_ORIGINS  the Dravo pages that may talk to the studio (postMessage)
 * Nothing is written into the studio's folder: Vite's cache goes to devshell/vendor/factory-vite.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(process.env.DRAVO_FACTORY_DIR || process.cwd());
const APP = path.resolve(process.env.DRAVO_APP_DIR || path.join(HERE, '..', '..', 'app'));
const UI = path.resolve(process.env.DRAVO_UI_DIR || path.join(HERE, '..', 'vendor', 'dravo-ui'));
const HOSTS = String(process.env.DRAVO_HOST_ORIGINS || 'http://localhost:8765,http://127.0.0.1:8765').split(',').map((s) => s.trim()).filter(Boolean);

const TYPES = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
const inside = (root, rel) => { const p = path.resolve(root, rel); return p === root || p.startsWith(root + path.sep) ? p : null; };
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

/** The Dravo mark (the same path as the loader's), in one colour. */
export function markSvg(fill = '#D97757') {
  const d = /<path[^>]*\sd="([^"]+)"/.exec(read(path.join(APP, 'dravo', 'loader.js')))?.[1] || '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="3350 1600 4910 3500"><path fill="${fill}" fill-rule="evenodd" clip-rule="evenodd" d="${d}"/></svg>`;
}

/** The page's title and the tags Dravo adds to it (the stylesheet first, so the studio's own CSS loads over the base). */
export function dravoHtml(html, kitchen) {
  const title = kitchen ? 'Dravo Kitchen' : 'Dravo Factory';
  const tags = [
    '<link rel="stylesheet" href="/@dravo/fonts.css">',
    '<link rel="stylesheet" href="/@dravo/embed.css">',
    '<link rel="icon" href="/@dravo/mark.svg" type="image/svg+xml">',
    `<script src="/@dravo/embed.js" data-studio="${kitchen ? 'kitchen' : 'factory'}"></script>`,
  ].join('\n    ');
  return html
    .replace(/<title>[^<]*<\/title>/i, `<title>${title}</title>`)
    .replace(/<html([^>]*)>/i, (m, a) => `<html${a.replace(/\sdata-accent="[^"]*"/, '')} data-accent="dravo" data-dravo="${kitchen ? 'kitchen' : 'factory'}">`)
    .replace(/<\/head>/i, `    ${tags}\n  </head>`);
}

/** What Dravo serves to the studio's page: its embed, its font, its mark (also for the studio's own logo files). */
export function dravoFile(url) {
  const p = decodeURIComponent(String(url).split('?')[0]);
  if (p === '/@dravo/embed.js') return { type: TYPES['.js'], body: read(path.join(APP, 'dravo-factory-embed.js')).replace('__DRAVO_HOSTS__', JSON.stringify(HOSTS)) };
  if (p === '/@dravo/embed.css') return { type: TYPES['.css'], body: read(path.join(APP, 'dravo-factory-embed.css')) };
  if (p === '/@dravo/fonts.css') return { type: TYPES['.css'], body: read(path.join(APP, 'dravo', 'fonts.css')).split('/assets/dravo-ui/').join('/@dravo/ui/') };
  if (p === '/@dravo/mark.svg') return { type: TYPES['.svg'], body: markSvg() };
  // the studio's logo (./logos/logo-<accent>-<theme>.png) is Dravo's mark
  if (/^\/logos\/logo-[a-z]+-(dark|light)\.png$/.test(p)) return { type: TYPES['.svg'], body: markSvg() };
  const m = /^\/@dravo\/ui\/(.+)$/.exec(p);
  if (m) {
    const f = inside(UI, m[1]);
    if (!f || !fs.existsSync(f) || !fs.statSync(f).isFile()) return { status: 404 };
    return { type: TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', body: fs.readFileSync(f), immutable: true };
  }
  return null;
}

function dravoPlugin() {
  return {
    name: 'dravo-factory',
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
    transformIndexHtml: {
      order: 'pre',
      handler: (html, ctx) => dravoHtml(html, /kitchen\.html$/i.test(ctx.filename || ctx.path || '')),
    },
  };
}

export default async (env) => {
  const own = (await import(pathToFileURL(path.join(DIR, 'vite.config.js')).href)).default;
  const base = (typeof own === 'function' ? await own(env) : own) || {};
  return {
    ...base,
    root: DIR,
    cacheDir: path.join(HERE, '..', 'vendor', 'factory-vite'),
    clearScreen: false,
    plugins: [...(base.plugins || []), dravoPlugin()],
    server: {
      ...(base.server || {}),
      host: '127.0.0.1',
      strictPort: true,
      open: false,
      fs: { strict: true, allow: [DIR] },
    },
  };
};
