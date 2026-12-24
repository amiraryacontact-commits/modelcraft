/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tex-async.js — a material's picture drawn in a worker, so a big sharp one never holds the page up.
 *
 *   textureAsync(tex, size, {first}) → Promise<{w, h, albedo, br}>   tex: a material's `tex` (materials.js); br: height in red, roughness in green
 *                                    (three-mats.js bump). first: before what already waits. Without workers it is drawn here, one a task.
 */
import { makeTexture } from './textures.js';
import { packBump } from './tex-tools.js';

let worker = null, dead = typeof Worker !== 'function', at = null, n = 0;
const waiting = [];
const here = ({ tex, size }) => { const t = makeTexture(tex, size); return { w: t.w, h: t.h, albedo: t.albedo, br: packBump(t) }; };
function done(job, out, err) { at = null; if (err) job.no(err); else job.ok(out); next(); }
function lost() { dead = true; worker = null; const j = at; at = null; if (j) waiting.unshift(j); next(); }   // no workers here after all: go on in the page
function next() {
  if (at || !waiting.length) return;
  const job = at = waiting.shift();
  if (!dead && !worker) {
    try {
      worker = new Worker(new URL('./tex-worker.js', import.meta.url), { type: 'module', name: 'textures' });
      worker.onmessage = ({ data }) => { if (at?.n === data.n) done(at, data, data.error ? new Error(data.error) : null); };
      worker.onerror = lost;
    } catch { dead = true; worker = null; }
  }
  if (worker) worker.postMessage({ n: job.n, tex: job.tex, size: job.size });
  else setTimeout(() => { try { done(job, here(job)); } catch (e) { done(job, null, e); } }, 0);
}
export function textureAsync(tex, size, { first = false } = {}) {
  return new Promise((ok, no) => { const job = { n: ++n, tex: JSON.parse(JSON.stringify(tex)), size, ok, no }; if (first) waiting.unshift(job); else waiting.push(job); next(); });
}
