/* SPDX-License-Identifier: Apache-2.0 */
/** tex-worker.js — draws a material's picture away from the page (tex-async.js asks): {n, tex, size} → {n, w, h, albedo, br} (br: height in red, roughness in green). */
import { makeTexture } from './textures.js';
import { packBump } from './tex-tools.js';

self.onmessage = ({ data: { n, tex, size } }) => {
  try {
    const t = makeTexture(tex, size), br = packBump(t);
    self.postMessage({ n, w: t.w, h: t.h, albedo: t.albedo, br }, [t.albedo.buffer, br.buffer]);
  } catch (e) { self.postMessage({ n, error: String(e?.message || e) }); }
};
