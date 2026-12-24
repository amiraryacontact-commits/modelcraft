/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tex-tools.js — what the texture painters share (textures.js, patterns.js): seeded randomness, noise that tiles, colours as
 * [r, g, b] 0…255, and paint(), which runs fill(u, v) over a picture. No DOM, no imports.
 */

// ---- seeded randomness and tileable noise ----
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hash2 = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const fade = (t) => t * t * (3 - 2 * t);
export const mod = (a, n) => ((a % n) + n) % n;
/** Value noise at (x, y) in cells, wrapping every `px` cells across and `py` up (so it tiles). */
function vnoise(x, y, px, seed, py = px) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = fade(x - x0), fy = fade(y - y0);
  const a = hash2(mod(x0, px), mod(y0, py), seed), b = hash2(mod(x0 + 1, px), mod(y0, py), seed);
  const c = hash2(mod(x0, px), mod(y0 + 1, py), seed), d = hash2(mod(x0 + 1, px), mod(y0 + 1, py), seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
/** Fractal noise over the unit square (u, v in 0…1), tiling; `base` cells across at the first octave. 0…1. */
export function fbm(u, v, base, octaves, seed, gain = 0.5) {
  let s = 0, amp = 1, norm = 0, f = base;
  for (let o = 0; o < octaves; o++) { s += amp * vnoise(u * f, v * f, f, seed + o * 101); norm += amp; amp *= gain; f *= 2; }
  return s / norm;
}
/** Stretched fractal noise: `bu` cells across, `bv` up at the first octave (whole numbers, so it still tiles). Wood grain. */
export function fbm2(u, v, bu, bv, octaves, seed, gain = 0.5) {
  let s = 0, amp = 1, norm = 0, fu = bu, fv = bv;
  for (let o = 0; o < octaves; o++) { s += amp * vnoise(u * fu, v * fv, fu, seed + o * 101, fv); norm += amp; amp *= gain; fu *= 2; fv *= 2; }
  return s / norm;
}

export const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/** A canvas of size × size(×aspect): fill(u, v) → [rgb (0…255), height 0…1, roughness 0…1]. */
export function paint(size, aspect, fill) {
  const w = size, h = Math.max(4, Math.round(size * aspect));
  const albedo = new Uint8ClampedArray(w * h * 4), height = new Float32Array(w * h), rough = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, i = y * w + x;
      const [c, ht, r] = fill(u, v);
      albedo[i * 4] = c[0]; albedo[i * 4 + 1] = c[1]; albedo[i * 4 + 2] = c[2]; albedo[i * 4 + 3] = 255;
      height[i] = clamp01(ht); rough[i] = clamp01(r);
    }
  }
  return { w, h, albedo, height, rough };
}
/** A texture's height and roughness as one picture: height in red (three.js reads it for bump), roughness in green. */
export function packBump(t) {
  const d = new Uint8ClampedArray(t.w * t.h * 4);
  for (let i = 0; i < t.w * t.h; i++) { d[i * 4] = t.height[i] * 255; d[i * 4 + 1] = t.rough[i] * 255; d[i * 4 + 3] = 255; }
  return d;
}
