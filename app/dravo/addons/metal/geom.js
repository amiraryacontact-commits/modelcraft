/* SPDX-License-Identifier: Apache-2.0 */
/** Dravo Metal's small vector and rounding helpers (engine.js, clad.js, mesh.js). Metres, Z up. */
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const len = (v) => Math.hypot(v[0], v[1], v[2]);
export const unit = (v) => { const l = len(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** a point moved: o + run·u + rise·v + out·w */
export const along = (o, run, u, rise = [0, 0, 0], v = 0, out = [0, 0, 0], w = 0) => [0, 1, 2].map((k) => o[k] + run[k] * u + rise[k] * v + out[k] * w);
export const r1 = (v) => Math.round(v * 10) / 10;
export const r3 = (v) => Math.round(v * 1000) / 1000;
export const P = (x, y, z) => [r3(x), r3(y), r3(z)];
