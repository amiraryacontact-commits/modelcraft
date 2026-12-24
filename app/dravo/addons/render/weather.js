/* SPDX-License-Identifier: Apache-2.0 */
/**
 * What the weather and the night put on the ground and on the model, for three.js (their shapes: cover.js; what falls: fall.js).
 *
 *   snowMaterial()                        snow as it lies: soft dunes, grain, a little blue in its hollows
 *   puddle(R)                             the outline of a puddle → geometry (about 1 m across), and puddleMaterial() with rings of drops
 *   dress(tris, { snow, wet, lamps, … })  → THREE.Group: snow on the roofs, water on what is flat, lamps in the rooms
 */
import * as THREE from 'three';
import { filmOn, roomsIn, snowOn, topOf } from './cover.js';

/** Fresh snow (linear reflectance). */
export const SNOW = [0.76, 0.795, 0.84];
const TILE = 3.2;

/** Noise that repeats after `n` steps, 0…1. */
function tiled(n, seed) {
  const g = new Float32Array(n * n);
  let a = seed >>> 0;
  for (let i = 0; i < g.length; i++) { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; g[i] = a / 4294967296; }
  return (u, v) => { const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j, p = s * s * (3 - 2 * s), q = t * t * (3 - 2 * t), at = (k, l) => g[(((l % n) + n) % n) * n + (((k % n) + n) % n)]; return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q; };
}
function canvasTexture(n, fill, srgb) {
  const c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d'), im = g.createImageData(n, n);
  fill(im.data);
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: 8 });
  return t;
}
/** Heights (n × n, m) that repeat over `size` m, as a normal map. */
const normals = (H, n, size) => canvasTexture(n, (d) => {
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const at = (a, b) => H[((b + n) % n) * n + ((a + n) % n)], k = n / size / 2, x = (at(i - 1, j) - at(i + 1, j)) * k, y = (at(i, j + 1) - at(i, j - 1)) * k, l = Math.hypot(x, y, 1), o = (j * n + i) * 4;
    d[o] = (x / l * 0.5 + 0.5) * 255; d[o + 1] = (y / l * 0.5 + 0.5) * 255; d[o + 2] = (0.5 / l + 0.5) * 255; d[o + 3] = 255;
  }
});

let snowMaps = null;
export function snowMaterial() {
  if (!snowMaps) {
    const n = 512, H = new Float32Array(n * n), octaves = [[4, 0.05, 3], [9, 0.028, 17], [21, 0.011, 29], [60, 0.004, 41], [170, 0.0014, 53]].map(([k, a, s]) => [tiled(k, s), a]);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let h = 0; for (const [f, a] of octaves) h += a * f(i / n, j / n); H[j * n + i] = h; }
    let lo = Infinity, hi = -Infinity;
    for (const h of H) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
    snowMaps = {
      map: canvasTexture(n, (d) => { for (let i = 0; i < n * n; i++) { const t = (H[i] - lo) / (hi - lo), g = ((Math.imul(i + 7, 2654435761) >>> 24) / 255 - 0.5) * 7; d[i * 4] = 214 + 24 * t + g; d[i * 4 + 1] = 221 + 20 * t + g; d[i * 4 + 2] = 231 + 15 * t + g; d[i * 4 + 3] = 255; } }, true),
      normalMap: normals(H, n, TILE),
    };
  }
  return new THREE.MeshStandardMaterial({ name: 'snow', ...snowMaps, normalScale: new THREE.Vector2(1, 1), roughness: 0.82, metalness: 0, side: THREE.FrontSide });
}
export const SNOW_TILE = TILE;

let rings = null;
export function puddleMaterial() {
  if (!rings) {
    const n = 256, H = new Float32Array(n * n);
    let a = 77;
    const r = () => (a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let k = 0; k < 16; k++) { const x = r() * n, y = r() * n, R = 8 + r() * 34, w = 2 + R * 0.09; for (let j = -50; j <= 50; j++) for (let i = -50; i <= 50; i++) { const d = Math.hypot(i, j), q = (d - R) / w; if (Math.abs(q) < 3) H[(((Math.round(y) + j) % n + n) % n) * n + (((Math.round(x) + i) % n + n) % n)] += 0.0011 * (1 - R / 60) * Math.cos(q * 2.4) * Math.exp(-q * q); } }
    rings = normals(H, n, 0.9);
  }
  return new THREE.MeshStandardMaterial({ name: 'puddle', color: new THREE.Color(0.018, 0.0165, 0.014), roughness: 0.03, metalness: 0, normalMap: rings, normalScale: new THREE.Vector2(0.45, 0.45), side: THREE.FrontSide });
}
/** A puddle's surface, level, about a metre from side to side (one lies three times as wide: its rings are for that). */
export function puddle(R) {
  const n = 40, a = [R() * 6, R() * 6, R() * 6], P = [0, 0, 0], N = [0, 0, 1], T = [0, 0], I = [], long = 0.62 + R() * 0.3;
  for (let i = 0; i < n; i++) { const t = (i / n) * 2 * Math.PI, r = 0.5 * (0.78 + 0.2 * Math.sin(2 * t + a[0]) + 0.13 * Math.sin(3 * t + a[1]) + 0.06 * Math.sin(7 * t + a[2])), x = Math.cos(t) * r, y = Math.sin(t) * r * long; P.push(x, y, 0); N.push(0, 0, 1); T.push(x / 0.34, y / 0.34); I.push(0, i + 1, ((i + 1) % n) + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I);
  return g;
}

function skinMesh({ P, N, I }, mat, tile, name) {
  const g = new THREE.BufferGeometry(), uv = new Float32Array((P.length / 3) * 2);
  for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = P[i * 3] / tile; uv[i * 2 + 1] = P[i * 3 + 1] / tile; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(I);
  return Object.assign(new THREE.Mesh(g, mat), { name, receiveShadow: true });
}
/** A lamp's light (candela) for a picture taken at this exposure: a room's walls 2 m from it are well lit there. */
const lampAt = (exposure) => 11 / Math.max(0.05, exposure);
/** What the live view can light with at once. */
const LIVE_LAMPS = 6;

export function dress(tris, { floor = 0, snow = false, deep = 0.11, wet = false, lamps = false, exposure = 1 } = {}) {
  const g = new THREE.Group();
  g.name = 'weather';
  if (!tris?.length) return { group: g, top: null };
  const top = topOf(tris);
  if (snow) { const s = snowOn(top, { deep }); if (s?.I.length) { const m = skinMesh(s, snowMaterial(), TILE, 'snow'); m.castShadow = true; g.add(m); } }
  if (wet) {
    const f = filmOn(top);
    if (f?.I.length) {
      const front = 0.03, dim = 0.24, tint = new THREE.Color(0.03, 0.03, 0.03), m = new THREE.MeshPhysicalMaterial({ color: 0x20201f, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      m.userData.dravoGlass = { front, dim, tint };   // the tracer: a clear skin that mirrors the more the flatter it is seen
      g.add(skinMesh(f, m, 1, 'water'));
    }
  }
  if (lamps) {
    const at = roomsIn(tris, floor), I = lampAt(exposure);
    if (at.length) {
      const r = 0.17, warm = new THREE.Color(1, 0.72, 0.44), one = new THREE.CylinderGeometry(r, r, 0.045, 20).rotateX(Math.PI / 2), m = new THREE.InstancedMesh(one, new THREE.MeshStandardMaterial({ name: 'lamp', color: 0xffffff, emissive: warm, emissiveIntensity: I / (Math.PI * r * r) }), at.length), M = new THREE.Matrix4();
      at.forEach((p, i) => m.setMatrixAt(i, M.makeTranslation(p[0], p[1], p[2] + 0.28)));
      Object.assign(m, { name: 'lamps', frustumCulled: false });
      g.add(m);
      for (const p of at.slice(0, LIVE_LAMPS)) { const l = new THREE.PointLight(warm, I * 1.6, 7, 2); l.position.set(...p); g.add(l); }   // a little more than the lamp gives: the live view has no light thrown back by the walls
    }
  }
  return { group: g, top };
}
export function undress(g) { g?.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); if (o.isInstancedMesh) o.dispose(); } }); g?.removeFromParent(); }
