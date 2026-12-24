/* SPDX-License-Identifier: Apache-2.0 */
/**
 * What grows and lies between the model and the photograph (photo.js): grass, tall grass, flowers, thistles, weeds, stones,
 * bushes and trees, each made here blade by blade and leaf by leaf, where they stand, and the ground's gentle relief.
 * Plain numbers, no DOM and no three.js. Metres, Z up; every plant stands at the origin.
 *
 *   BIOMES[place]                    how much of what a place has, and how its ground rolls
 *   KINDS[kind].make(random, which, biome) → { P, N, C, I }   one plant or stone: positions, normals, colours, triangles; a colour
 *                                    is a part of the place's green (1 = that green), or below 0 a colour of its own (−its reflectance)
 *   relief(site, biome) → (x, y) → height above the floor (never below it, 0 at the model and at the field's edge)
 *   footprint(triangles, floor) → a mask of where the model stands on the ground: at(x, y), hash; rooms inside count as model
 *   plan({ site, biome, mask, seed }) → { grass: [...], items: { kind: [...] } }   where everything stands
 */
import { random } from './engine.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise 0…1 on the plane. */
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return mix(mix(hash(i, j), hash(i + 1, j), a), mix(hash(i, j + 1), hash(i + 1, j + 1), a), b);
}
const layers = (x, y, n = 3) => { let s = 0, a = 0.5, f = 1; for (let k = 0; k < n; k++) { s += noise(x * f + k * 17.3, y * f - k * 9.1) * a; a /= 2; f *= 2.03; } return s / (1 - 0.5 ** n); };

/**
 * A place's own mix (0 none … 1 much): tall grass, its dry part; flowers and which; thistles; weeds; stones and what rock;
 * bushes; trees and which (wood); roll: how high the ground rolls (m). green: its leaves' colour (reflectance) where the photograph's ground is not green; near: another ground than the photograph's; earth: its ground is bare (its colour the photograph's, not a green); snow: under snow; leaf: the colour of its trees' leaves (autumn), when it is not the photograph's green; misty: the photograph was taken in mist.
 */
/** Under snow: dry stalks that stand out of it, bare trees and bushes, stones with a cap. */
export const WINTER = Object.freeze({ snow: true, earth: true, tall: 0.24, dry: 1, flowers: 0, which: [], thistle: 0, weeds: 0, stones: 0.4, bushes: 0.55, trees: 0.5, wood: ['oak', 'birch', 'spruce'], roll: 0.45 });
/** A place's own mix when snow lies on it though its photograph has none. */
export const wintered = (b) => (b.snow ? b : { ...WINTER, trees: b.trees ?? 0.4, bushes: Math.min(0.6, b.bushes ?? 0.4), stones: b.stones ?? 0.3, wood: b.wood?.length ? b.wood : WINTER.wood, roll: b.roll ?? 0.4, tall: b.tall ? 0.3 : 0 });
export const BIOMES = Object.freeze({
  meadow_2: { tall: 1, dry: 0.4, flowers: 1, which: ['daisy', 'dandelion', 'cornflower', 'clover'], thistle: 0.7, weeds: 0.8, stones: 0.45, bushes: 0.9, trees: 0.75, wood: ['poplar', 'birch', 'oak'], roll: 0.5 },
  spruit_sunrise: { tall: 1, dry: 0.8, flowers: 0.25, which: ['yarrow'], thistle: 0.5, weeds: 0.3, stones: 0.7, bushes: 0.6, trees: 0.4, wood: ['oak', 'birch'], roll: 0.5 },
  suburban_garden: { tall: 0, dry: 0, flowers: 0.4, which: ['daisy', 'clover'], thistle: 0, weeds: 0.15, stones: 0.1, bushes: 0.8, trees: 0.7, wood: ['birch', 'oak'], roll: 0.12 },
  lilienstein: { tall: 0.8, dry: 0.35, flowers: 0.8, which: ['daisy', 'dandelion', 'clover'], thistle: 0.6, weeds: 0.8, stones: 0.5, bushes: 1, trees: 0.9, wood: ['spruce', 'birch', 'pine'], roll: 0.45 },
  je_gray_02: { tall: 0.25, dry: 0.3, flowers: 0.4, which: ['daisy', 'dandelion'], thistle: 0.15, weeds: 0.4, stones: 0.3, bushes: 0.5, trees: 0.8, wood: ['oak', 'birch', 'pine'], roll: 0.4 },
  alps_field: { tall: 0.8, dry: 0.45, flowers: 0.9, which: ['daisy', 'cornflower', 'dandelion'], thistle: 0.6, weeds: 0.5, stones: 1, bushes: 0.6, trees: 0.55, wood: ['spruce', 'pine', 'birch'], roll: 0.6 },
  champagne_castle_1: { tall: 1, dry: 0.6, flowers: 0.4, which: ['yarrow', 'daisy'], thistle: 0.5, weeds: 0.4, stones: 1, bushes: 0.6, trees: 0.18, wood: ['oak'], roll: 0.6 },
  spiaggia_di_mondello: { sand: true, green: [0.07, 0.082, 0.042], tall: 0.35, dry: 0.7, flowers: 0, thistle: 0.1, weeds: 0, stones: 0.5, bushes: 0.12, trees: 0, roll: 0.35 },
  umhlanga_sunrise: { sand: true, green: [0.062, 0.078, 0.036], tall: 0.3, dry: 0.5, flowers: 0, thistle: 0, weeds: 0, stones: 0.4, bushes: 0.12, trees: 0, roll: 0.35 },
  green_point_park: { tall: 0.25, dry: 0.15, flowers: 0.5, which: ['daisy', 'clover'], thistle: 0.1, weeds: 0.4, stones: 0.15, bushes: 0.6, trees: 0.45, wood: ['pine', 'oak'], roll: 0.3 },
  circus_maximus_2: { near: 'gravel', earth: true, green: [0.066, 0.082, 0.035], tall: 0.35, dry: 0.7, flowers: 0.1, which: ['yarrow'], thistle: 0.3, weeds: 0.3, stones: 0.6, bushes: 0.35, trees: 0.35, wood: ['pine'], roll: 0.3 },
  baku_bulvar: { tall: 0.25, dry: 0.3, flowers: 0.35, which: ['daisy', 'clover'], thistle: 0.1, weeds: 0.3, stones: 0.2, bushes: 0.55, trees: 0.45, wood: ['pine', 'oak', 'poplar'], roll: 0.25 },
  baku_icheri: { tall: 0.3, dry: 0.4, flowers: 0.3, which: ['daisy', 'yarrow'], thistle: 0.15, weeds: 0.3, stones: 0.35, bushes: 0.5, trees: 0.4, wood: ['pine', 'poplar', 'oak'], roll: 0.25 },
  baku_buxta: { tall: 0.25, dry: 0.3, flowers: 0.35, which: ['daisy', 'clover'], thistle: 0.1, weeds: 0.3, stones: 0.2, bushes: 0.5, trees: 0.4, wood: ['pine', 'oak'], roll: 0.25 },
  baku_night: { tall: 0.25, dry: 0.3, flowers: 0.2, which: ['daisy', 'clover'], thistle: 0.1, weeds: 0.3, stones: 0.2, bushes: 0.5, trees: 0.4, wood: ['pine', 'oak', 'poplar'], roll: 0.25 },
  reichstag_1: { tall: 0.3, dry: 0.25, flowers: 0.3, which: ['daisy', 'clover'], thistle: 0.1, weeds: 0.4, stones: 0.15, bushes: 0.4, trees: 0.4, wood: ['oak', 'birch'], roll: 0.25 },
  museumplein: { tall: 0.3, dry: 0.2, flowers: 0.4, which: ['daisy', 'dandelion', 'clover'], thistle: 0.1, weeds: 0.4, stones: 0.1, bushes: 0.4, trees: 0.4, wood: ['oak', 'birch'], roll: 0.25 },
  passendorf_snow: { ...WINTER, trees: 0.4, wood: ['spruce', 'birch'] },
  snowy_hillside: { ...WINTER, trees: 0.6, wood: ['pine', 'spruce', 'birch'] },
  snowy_park_01: { ...WINTER, trees: 0.6, wood: ['oak', 'birch'] },
  winter_lake_01: { ...WINTER, bushes: 0.3, trees: 0.25, wood: ['birch', 'spruce'], roll: 0.25 },
  overcast_soil: { green: [0.07, 0.092, 0.032], leaf: [0.2, 0.145, 0.04], tall: 0.9, dry: 0.45, flowers: 0.2, which: ['yarrow', 'clover'], thistle: 0.6, weeds: 0.7, stones: 0.5, bushes: 0.8, trees: 0.6, wood: ['poplar', 'birch', 'oak'], roll: 0.45 },
  misty_farm_road: { misty: true, green: [0.075, 0.095, 0.034], tall: 0.9, dry: 0.4, flowers: 0.4, which: ['yarrow', 'daisy'], thistle: 0.6, weeds: 0.6, stones: 0.4, bushes: 0.7, trees: 0.7, wood: ['birch', 'oak', 'poplar'], roll: 0.45 },
  moonlit_golf: { green: [0.026, 0.038, 0.016], tall: 0.35, dry: 0.2, flowers: 0.3, which: ['daisy', 'clover'], thistle: 0.1, weeds: 0.4, stones: 0.2, bushes: 0.7, trees: 0.6, wood: ['oak', 'birch'], roll: 0.4 },
  dikhololo_night: { green: [0.05, 0.052, 0.027], tall: 0.9, dry: 0.7, flowers: 0.1, which: ['yarrow'], thistle: 0.5, weeds: 0.3, stones: 0.8, bushes: 0.7, trees: 0.4, wood: ['oak'], roll: 0.45 },
  kloppenheim_04: { misty: true, green: [0.07, 0.085, 0.036], tall: 1, dry: 0.6, flowers: 0.1, which: ['yarrow'], thistle: 0.5, weeds: 0.4, stones: 0.5, bushes: 0.5, trees: 0.4, wood: ['poplar', 'birch'], roll: 0.4 },
  shanghai_bund: { near: 'grass', green: [0.032, 0.047, 0.018], tall: 0.3, dry: 0.2, flowers: 0.4, which: ['daisy', 'clover'], thistle: 0.1, weeds: 0.3, stones: 0.2, bushes: 0.6, trees: 0.5, wood: ['birch', 'oak'], roll: 0.3 },
  docklands_02: { near: 'grass', green: [0.062, 0.088, 0.03], tall: 0.6, dry: 0.3, flowers: 0.7, which: ['daisy', 'clover', 'cornflower'], thistle: 0.3, weeds: 0.5, stones: 0.35, bushes: 0.6, trees: 0.6, wood: ['oak', 'birch', 'poplar'], roll: 0.4 },
});

// ---- a drawing of triangles ----
class Shape {
  constructor() { this.P = []; this.N = []; this.C = []; this.I = []; }
  get n() { return this.P.length / 3; }
  v(p, n, c) { this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.C.push(c[0], c[1], c[2]); return this.n - 1; }
  tri(a, b, c) { this.I.push(a, b, c); }
}
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** A direction across d, turned by a round it. */
function across(d, a) { const u = unit(Math.abs(d[2]) < 0.9 ? cross(d, [0, 0, 1]) : cross(d, [1, 0, 0])), w = cross(d, u); return add(mul(u, Math.cos(a)), w, Math.sin(a)); }
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/** A blade from `at`, leaning toward angle a: L steps, narrowing to its tip; lit half as a surface (n up). */
function blade(s, at, a, h, lean, half, c0, c1, L = 3) {
  const dx = Math.cos(a), dy = Math.sin(a), first = s.n;
  for (let i = 0; i <= L; i++) {
    const t = i / L, o = lean * t * t, z = h * (t - 0.18 * t * t * (lean / Math.max(h, 1e-6))), x = at[0] + dx * o, y = at[1] + dy * o, e = half * (1 - t * t * 0.92), c = [0, 1, 2].map((k) => mix(c0[k], c1[k], t)), n = unit([-dx * 0.45, -dy * 0.45, 0.9]);
    for (const q of i === L ? [0] : [-1, 1]) s.v([x - dy * e * q, y + dx * e * q, at[2] + z], n, c);
    if (i) { const v = first + (i - 1) * 2; if (i === L) s.tri(v, v + 1, v + 2); else { s.tri(v, v + 1, v + 3); s.tri(v, v + 3, v + 2); } }
  }
  return [at[0] + dx * lean, at[1] + dy * lean, at[2] + h * (1 - 0.18 * (lean / Math.max(h, 1e-6)))];
}
/** A leaf from p along d (unit), l long and w wide, folded a little along its middle; out: the way its lit side leans (a crown's outside). */
function leaf(s, p, d, l, w, roll, c, out = null, fold = 0.25) {
  const side = across(d, roll), up = cross(side, d), n0 = unit(add(up, out || up, out ? 0.9 : 0)), m = add(p, d, l * 0.42), tip = add(add(p, d, l), up, -l * 0.12);
  const a = s.v(p, n0, shade(c, 0.8)), b = s.v(add(add(m, side, w / 2), up, w * fold), n0, c), e = s.v(add(add(m, side, -w / 2), up, w * fold), n0, shade(c, 0.92)), f = s.v(tip, n0, shade(c, 1.12));
  s.tri(a, b, f); s.tri(a, f, e);
}
/** A round stem through points, r0 thick at its foot, r1 at its end. */
function stem(s, pts, r0, r1, c, sides = 5) {
  if (s.lean) { sides = 3; if (pts.length > 3) pts = [pts[0], pts[pts.length >> 1], pts[pts.length - 1]]; }   // seen from a distance
  const first = s.n;
  for (let i = 0; i < pts.length; i++) {
    const d = unit(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])), t = i / (pts.length - 1), r = mix(r0, r1, t);
    for (let k = 0; k < sides; k++) { const u = across(d, (k / sides) * TAU), q = 0.85 + 0.3 * hash(i * 7 + k, k * 13 + pts.length); s.v(add(pts[i], u, r), u, shade(typeof c === 'function' ? c(i, k) : c, q)); }
    if (i) for (let k = 0; k < sides; k++) { const a = first + (i - 1) * sides + k, b = first + (i - 1) * sides + ((k + 1) % sides); s.tri(a, b, b + sides); s.tri(a, b + sides, a + sides); }
  }
}

// ---- the plants ----
const GREEN = [1, 1.06, 0.85], STRAW = [-0.36, -0.28, -0.15], tint = (R, base, d = 0.18) => { const k = 1 + (R() - 0.5) * 2 * d, h = (R() - 0.5) * d; return [base[0] * (k + h), base[1] * k, base[2] * (k - h)]; };
export const TILE = 0.8;
/** A square of short grass (size m): blades in tufts that bend, darker at the foot; dry: the part that is straw; clover: low round leaves between. */
export function grassTile(R, { size = TILE, blades = 1500, high: [lo, hi] = [0.045, 0.15], dry = 0.2, clover = 0, wide = 1 } = {}) {
  const s = new Shape(), tufts = Array.from({ length: Math.max(3, Math.round(blades / 9)) }, () => [(R() - 0.5) * size, (R() - 0.5) * size, 0.7 + R() * 0.6]);
  for (let b = 0; b < blades; b++) {
    const t = tufts[Math.floor(R() * tufts.length)], h = (lo + (hi - lo) * R() ** 1.7) * t[2], c = R() < dry ? tint(R, STRAW, 0.2) : tint(R, GREEN);
    blade(s, [t[0] + (R() - 0.5) * 0.07, t[1] + (R() - 0.5) * 0.07, 0], R() * TAU, h, h * (0.15 + R() * 0.85), (0.0011 + R() * 0.0016) * wide, shade(c, 0.35), shade(c, 1.1), wide > 1 ? 1 : 3);
  }
  for (let k = 0; k < clover; k++) {
    const x = (R() - 0.5) * size, y = (R() - 0.5) * size, h = 0.03 + R() * 0.045, c = tint(R, [0.62, 0.95, 0.6], 0.14), a = R() * TAU, l = 0.009 + R() * 0.008;
    for (let i = 0; i < 3; i++) leaf(s, [x, y, h], unit([Math.cos(a + (i * TAU) / 3), Math.sin(a + (i * TAU) / 3), 0.12]), l * 1.5, l * 1.5, 0, c, [0, 0, 1], 0.06);
  }
  return s;
}
/** A clump of tall grass, h high; seed: the part of its blades that carry a head of seeds. */
function tallGrass(R, { h = 0.6, blades = 70, spread = 0.1, dry = 0.4, seed = 0.35, wide = 0 } = {}) {
  const s = new Shape();
  for (let b = 0; b < blades; b++) {
    const a = R() * TAU, r = spread * Math.sqrt(R()), at = [Math.cos(a) * r, Math.sin(a) * r, 0], old = R() < (wide ? dry + 0.25 : dry), head = !wide && R() < seed, c = tint(R, old || head ? STRAW : GREEN, 0.18), g = h * (head ? 0.8 + R() * 0.35 : 0.4 + R() * 0.55), w = (head ? 0.0011 : 0.0017 + R() * 0.0022) * (wide || 1);
    const dir = a + (R() - 0.5) * 1.6, lean = g * (head ? 0.1 + R() * 0.3 : 0.25 + R() * 0.75), end = blade(s, at, dir, g, lean, w, shade(c, 0.4), c, wide ? 2 : 4);
    if (!head) continue;
    const l = 0.05 + R() * 0.07, d = unit([Math.cos(dir) * 0.6, Math.sin(dir) * 0.6, 0.9]), k = tint(R, [-0.4, -0.31, -0.18], 0.15);
    for (let i = 0; i < 11; i++) { const t = i / 11; leaf(s, add(end, d, (t - 0.35) * l), unit(add(d, across(d, i * 2.4), 0.55)), 0.016 * (1.15 - t * 0.6), 0.004, i, k, [0, 0, 1], 0.1); }
  }
  return s;
}
const PETALS = {
  daisy: { h: [0.12, 0.26], stems: [2, 5], n: 17, l: 0.011, w: 0.0038, col: [-0.78, -0.78, -0.74], mid: [-0.76, -0.46, -0.03], r: 0.005, up: 0.12, leaves: 7 },
  dandelion: { h: [0.08, 0.22], stems: [1, 4], n: 46, l: 0.014, w: 0.003, col: [-0.8, -0.52, -0.02], mid: [-0.7, -0.38, -0.02], r: 0.004, up: 0.55, leaves: 10 },
  cornflower: { h: [0.28, 0.5], stems: [2, 5], n: 15, l: 0.013, w: 0.007, col: [-0.2, -0.28, -0.82], mid: [-0.3, -0.12, -0.55], r: 0.005, up: 0.7, leaves: 4 },
  clover: { h: [0.08, 0.18], stems: [2, 5], n: 44, l: 0.007, w: 0.0026, col: [-0.56, -0.26, -0.48], mid: [-0.36, -0.16, -0.26], r: 0.006, up: 1.6, leaves: 9 },
  yarrow: { h: [0.3, 0.55], stems: [2, 4], n: 0, flat: true, col: [-0.7, -0.68, -0.6], leaves: 6 },
};
/** A flowering plant: a rosette, thin stems, heads. */
function flower(R, kind, far = false) {
  const F = PETALS[kind], s = new Shape(), g = () => tint(R, [0.75, 0.95, 0.7], 0.15);
  for (let i = 0; i < (far ? 0 : F.leaves); i++) { const a = R() * TAU, l = 0.04 + R() * 0.05; leaf(s, [Math.cos(a) * 0.006, Math.sin(a) * 0.006, 0.004], unit([Math.cos(a), Math.sin(a), 0.45]), l, l * 0.24, 0, g(), [0, 0, 1]); }
  for (let k = F.stems[0] + Math.floor(R() * (F.stems[1] - F.stems[0] + 1)); k > 0; k--) {
    const a = R() * TAU, h = mix(...F.h, R()), lean = h * (0.1 + R() * 0.35), pts = Array.from({ length: 5 }, (_, i) => { const t = i / 4; return [Math.cos(a) * (0.008 + lean * t * t), Math.sin(a) * (0.008 + lean * t * t), h * t]; }), d = unit(sub(pts[4], pts[3])), top = pts[4];
    if (far) {   // from a distance: a stalk and a spot of its colour
      const c = F.col, w = (F.flat ? 0.034 : F.r + F.l) * 0.9, m = s.v(add(top, d, 0.004), d, shade(c, 0.95)), ring = [0, 1, 2, 3, 4].map((i) => s.v(add(top, across(d, (i / 5) * TAU), w), d, shade(c, 0.85)));
      blade(s, pts[0], a, h, lean, 0.002, g(), g(), 1);
      ring.forEach((v, i) => s.tri(m, v, ring[(i + 1) % 5]));
      continue;
    }
    stem(s, pts, 0.0016, 0.001, shade(g(), 0.85), 3);
    if (F.h[1] > 0.25) for (let i = 0; i < 5; i++) leaf(s, pts[1 + (i % 3)], unit([Math.cos(i * 2.4), Math.sin(i * 2.4), 0.9]), 0.03 + R() * 0.03, 0.006, i, g(), [0, 0, 1]);
    if (F.flat) { for (let i = 0; i < 40; i++) { const q = i * 2.4, r = 0.032 * Math.sqrt(i / 40); leaf(s, add(top, [Math.cos(q) * r, Math.sin(q) * r, 0.006 - r * 0.12]), unit([Math.cos(q), Math.sin(q), 0.25]), 0.006, 0.005, 0, shade(F.col, 0.8 + R() * 0.3), [0, 0, 1], 0.1); } continue; }
    const size = 0.85 + R() * 0.35;
    for (let i = 0; i < F.n; i++) { const q = F.n > 30 ? i * 2.4 : (i / F.n) * TAU, in_ = F.n > 30 ? 1 - (i / F.n) * 0.75 : 1, out = across(d, q); leaf(s, add(top, out, F.r * 0.7 * in_), unit(add(out, d, F.up / in_)), F.l * size * (F.n > 30 ? 0.6 + 0.4 * in_ : 1), F.w * size, 0, shade(F.col, 0.82 + R() * 0.3), d, 0.05); }
    const c0 = s.v(add(top, d, F.r * 0.7), d, F.mid), ring = [];
    for (let i = 0; i < 8; i++) ring.push(s.v(add(top, across(d, (i / 8) * TAU), F.r * size), unit(add(d, across(d, (i / 8) * TAU), 0.6)), shade(F.mid, 0.8)));
    ring.forEach((v, i) => s.tri(c0, v, ring[(i + 1) % 8]));
  }
  return s;
}
/** A thistle: a ribbed stem, long leaves with spines all along their edges, purple brushes on spiny cups. */
function thistle(R, { h = 0.75, few = 1 } = {}) {
  const s = new Shape(), g = () => tint(R, [0.85, 0.98, 1.05], 0.14), spiny = (p, a, l, up) => {
    const c = g(), n = 7, d = [Math.cos(a), Math.sin(a), 0], q = [-Math.sin(a), Math.cos(a), 0];
    for (let i = 0; i < n; i++) {   // a rib with teeth on both sides, each tooth ending in a pale spine
      const t = i / n, base = add(add(p, d, l * t), [0, 0, 1], up * l * Math.sin(t * 2.4) - l * 0.25 * t * t), next = add(add(p, d, l * (t + 1 / n)), [0, 0, 1], up * l * Math.sin((t + 1 / n) * 2.4) - l * 0.25 * (t + 1 / n) ** 2), w = l * 0.2 * Math.sin((t * 0.9 + 0.12) * Math.PI);
      for (const e of [-1, 1]) {
        const tip = add(add(add(base, d, l * 0.16), q, e * w), [0, 0, 1], w * 0.3), nn = unit([d[0] * -0.2 + q[0] * e * 0.25, d[1] * -0.2 + q[1] * e * 0.25, 1]), a0 = s.v(base, nn, shade(c, 0.75)), a1 = s.v(next, nn, c), a2 = s.v(tip, nn, shade(c, 1.1));
        s.tri(a0, a1, a2);
        if (few < 2) leaf(s, tip, unit(add(mul(q, e), add(d, [0, 0, 0.5]), 0.7)), 0.012 + l * 0.03, 0.0018, 0, [-0.42, -0.4, -0.28], [0, 0, 1], 0);
      }
    }
  };
  for (let i = 0; i < 9; i++) spiny([0, 0, 0.01], i * 2.4 + R(), 0.14 + R() * 0.14, 0.18);
  const heads = [], main = Array.from({ length: 7 }, (_, i) => { const t = i / 6; return [Math.sin(t * 2 + R()) * 0.02 * t, Math.cos(t * 3) * 0.02 * t, h * t]; });
  stem(s, main, 0.0065, 0.0035, shade(g(), 0.8), 6);
  heads.push([main[6], unit(sub(main[6], main[5]))]);
  for (let i = 1; i < 6; i++) { spiny(main[i], i * 2.4, 0.16 * (1.15 - i / 7) + R() * 0.03, 0.35); if (i > 2) { const a = i * 2.4 + 1.2, l = h * (0.16 + R() * 0.14), e = add(main[i], [Math.cos(a) * l * 0.5, Math.sin(a) * l * 0.5, l]); stem(s, [main[i], add(main[i], [Math.cos(a) * l * 0.4, Math.sin(a) * l * 0.4, l * 0.45]), e], 0.0032, 0.0022, shade(g(), 0.8), 4); heads.push([e, unit([Math.cos(a) * 0.25, Math.sin(a) * 0.25, 1])]); } }
  for (const [p, d] of heads) {
    const r = 0.012 + R() * 0.006;
    for (let i = 0; i < 60; i += few) { const t = i / 60, z = t * 1.7 - 0.7, w = Math.sqrt(Math.max(0.06, 1 - (z * 0.85) ** 2)), o = across(d, i * 2.4), at = add(add(p, d, r * (z + 0.8)), o, r * w); leaf(s, at, unit(add(o, d, 0.9)), r * 0.75, r * 0.3, 0, tint(R, [0.9, 1, 0.8], 0.2), o, 0.1); }
    for (let i = 0; i < 90; i += few) { const q = i * 2.4, k = Math.sqrt(i / 90); leaf(s, add(add(p, d, r * 1.5), across(d, q), r * 0.55 * k), unit(add(d, across(d, q), k * 0.75)), r * (1.5 + R() * 0.5), r * 0.09 * few, q, shade([-0.4, -0.1, -0.52], 0.75 + R() * 0.5), d, 0); }
  }
  return s;
}
/** A weed with broad leaves (dock, plantain). */
function weed(R, { l = 0.16, rows = 6 } = {}) {
  const s = new Shape();
  for (let i = 0, n = 8 + Math.floor(R() * 7); i < n; i++) {
    const a = i * 2.4 + R() * 0.5, L = l * (0.55 + R() * 0.6), c = tint(R, R() < 0.12 ? [2.2, 1.2, 0.8] : [0.72, 0.95, 0.6], 0.16), up = 0.35 + R() * 0.75, d = [Math.cos(a), Math.sin(a), 0], q = [-d[1], d[0], 0], first = s.n;
    for (let j = 0; j <= rows; j++) {   // a blade of three rows, arched, its edges waved
      const t = j / rows, w = L * 0.19 * Math.sin(Math.min(1, t * 1.02 + 0.06) * Math.PI) ** 0.7 + 0.002, z = L * (up * t - up * 1.05 * t * t) + 0.006, m = add([d[0] * L * t, d[1] * L * t, z], [0, 0, 0]), wave = Math.sin(j * 2.1 + i) * w * 0.2;
      for (const e of [-1, 0, 1]) s.v(add(add(m, q, e * w), [0, 0, 1], e ? w * 0.35 + wave * e : 0), unit([-d[0] * (up - 2 * up * t) - q[0] * e * 0.35, -d[1] * (up - 2 * up * t) - q[1] * e * 0.35, 1]), shade(c, e ? 1 : 1.35));
      if (j) for (const e of [0, 1]) { const v = first + (j - 1) * 3 + e; s.tri(v, v + 1, v + 4); s.tri(v, v + 4, v + 3); }
    }
  }
  if (R() < 0.5) { const h = l * (1.6 + R()), pts = [[0, 0, 0], [0.01, 0.004, h * 0.5], [0.016, 0.01, h]]; stem(s, pts, 0.0022, 0.0014, [-0.17, -0.12, -0.05], 4); for (let i = 0; i < 50; i++) leaf(s, add(pts[1], sub(pts[2], pts[1]), i / 50), unit([Math.cos(i * 2.4), Math.sin(i * 2.4), 0.5]), 0.008, 0.005, i, tint(R, [-0.25, -0.12, -0.05], 0.25), null, 0.1); }
  return s;
}
/** A stone about 1 across (flat: how low): a ball cut by planes, then worn and pitted; its colours are shades for a scanned rock. */
function stone(R, { flat = 0.62, cuts = 13, detail = 4 } = {}) {
  const s = new Shape(), planes = Array.from({ length: cuts }, () => { const z = R() * 2 - 1, a = R() * TAU, r = Math.sqrt(1 - z * z); return [[r * Math.cos(a), r * Math.sin(a), z], 0.36 + R() * 0.16]; }), sx = 0.85 + R() * 0.5, sy = 0.7 + R() * 0.4, o = R() * 90;
  const t = (1 + Math.sqrt(5)) / 2, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit);
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let k = 0; k < detail; k++) { const mids = new Map(), mid = (a, b) => { const q = a < b ? `${a},${b}` : `${b},${a}`; if (!mids.has(q)) { V.push(unit(add(V[a], V[b]))); mids.set(q, V.length - 1); } return mids.get(q); }; F = F.flatMap(([a, b, c]) => { const x = mid(a, b), y = mid(b, c), z = mid(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }); }
  const at = V.map((d) => {
    let r = 0.62;
    for (const [n, k] of planes) { const c = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; if (c > 0.05) { const q = k / c, m = 0.035; r = r - q > m ? q : q - r > m ? r : Math.min(r, q) - ((m - Math.abs(r - q)) ** 2) / (4 * m); } }
    const w = layers(d[0] * 5 + o, d[1] * 5 + d[2] * 7, 4) - 0.5, p = layers(d[0] * 19 - o, d[2] * 19 + d[1] * 23, 2) - 0.5;
    r *= 1 + w * 0.12 + p * 0.03;
    return [d[0] * r * sx, d[1] * r * sy, d[2] * r * flat];
  });
  const N = V.map(() => [0, 0, 0]);
  for (const f of F) { const n = cross(sub(at[f[1]], at[f[0]]), sub(at[f[2]], at[f[0]])); for (const i of f) N[i] = add(N[i], n); }
  at.forEach((p, i) => { const n = unit(N[i]), up = smooth(0.35, 0.95, n[2]), moss = smooth(0.5, 0.72, layers(p[0] * 3 + o, p[1] * 3 - o, 3)) * up, k = 0.72 + 0.4 * layers(p[0] * 6 + o, p[1] * 6 + p[2] * 9, 3) + up * 0.12; s.v([p[0], p[1], p[2] + 0.12 * flat], n, [mix(k, 0.62, moss * 0.55), mix(k, 0.72, moss * 0.55), mix(k, 0.38, moss * 0.55)]); });
  for (const f of F) s.tri(...f);
  return s;
}
/** Branches from a point: each forks, thinner and shorter; their ends carry the twigs the leaves sit on. */
function branches(s, R, { at, dir, l, r, depth, bark, spread = 0.7, up = 0.25, sides = 5, twigs, bend = 0.16 }) {
  const n = depth > 1 ? 5 : 4, pts = [at];
  let d = dir;
  for (let i = 1; i < n; i++) { d = unit([d[0] + (R() - 0.5) * bend * 2, d[1] + (R() - 0.5) * bend * 2, d[2] + (R() - 0.5) * bend + up * 0.12]); pts.push(add(pts[i - 1], d, l / (n - 1))); }
  stem(s, pts, r, r * 0.55, bark, Math.max(3, sides));
  if (depth <= 0) { twigs.push([pts, d]); return; }
  const kids = 2 + Math.floor(R() * 2.4);
  for (let k = 0; k < kids; k++) {
    const last = k === 0, from = last ? pts[n - 1] : pts[1 + Math.floor(R() * (n - 1))], a = (k / kids) * TAU + R() * 1.6, out = across(d, a), nd = last ? unit(add(d, out, spread * 0.35)) : unit(add(add(d, out, spread * (0.7 + R() * 0.6)), [0, 0, up]));
    branches(s, R, { at: from, dir: nd, l: l * (last ? 0.82 : 0.62 + R() * 0.24), r: r * (last ? 0.58 : 0.45), depth: depth - 1, bark, spread, up, sides: sides - 1, twigs, bend });
  }
}
/** Leaves on the twigs and on the shoots round them (puff: how far those go, m; the shoots themselves are too thin to be seen); those outside the crown lighter, those within in its shade. */
function foliage(s, R, twigs, { per, l, w, col, dry = 0.03, mid: m, size, droop = 0.2, puff = 0 }) {
  const from = typeof m === 'function' ? m : () => m;
  for (const [pts, d] of twigs) for (let i = 0; i < per; i++) {
    const t = 0.15 + 0.95 * R(), k = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1))), on = add(pts[k], sub(pts[k + 1], pts[k]), t * (pts.length - 1) - k), p = puff ? add(on, unit(add(across(d, R() * TAU), d, R() * 0.9)), puff * Math.sqrt(R())) : on, dd = unit(add(add(across(d, i * 2.4 + R()), d, 0.35 + R() * 0.7), [0, 0, 1], (R() - 0.5) * 0.7 - droop)), mid = from(p), out = unit(sub(p, mid)), deep = smooth(0.25, 1, len(sub(p, mid)) / size), c = R() < dry ? tint(R, [1.9, 1.35, 0.7], 0.2) : tint(R, [col[0] * mix(0.75, 1.12, deep), col[1] * mix(0.78, 1.08, deep), col[2] * mix(0.8, 0.95, deep)], 0.16);
    leaf(s, p, dd, l * (0.65 + R() * 0.6), w * (0.7 + R() * 0.5), R() * TAU, c, out);
  }
}
const BARK = [-0.105, -0.085, -0.068];
/** A bush h high: many stems from one foot, leaves to the ground. */
function bush(R, { h = 1.5, leaves = 5200, l = 0.045, w = 0.024, col = [0.95, 1, 0.72], lean = false } = {}) {
  const s = Object.assign(new Shape(), { lean }), twigs = [], n = 7 + Math.floor(R() * 4);
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU + R(), o = 0.35 + R() * 0.75; branches(s, R, { at: [Math.cos(a) * 0.06 * h, Math.sin(a) * 0.06 * h, -0.03], dir: unit([Math.cos(a) * o, Math.sin(a) * o, 1]), l: h * (0.36 + R() * 0.14), r: 0.011 * h, depth: 2, bark: BARK, spread: 0.75, up: 0.3, sides: 4, twigs }); }
  foliage(s, R, twigs, { per: Math.max(s.lean ? 1 : 3, Math.round(leaves / twigs.length)), l, w, col, mid: [0, 0, h * 0.42], size: h * 0.62, dry: 0.05, puff: h * 0.075 });
  return s;
}
/** A spreading tree h high (an oak, a lime): a short trunk, limbs, a round crown of single leaves; open: how wide its limbs go. */
function tree(R, { h = 9, leaves = 30000, l = 0.1, w = 0.066, col = [0.95, 1, 0.7], open = 1, foot: f = 0.2, lean: few = false } = {}) {
  const s = Object.assign(new Shape(), { lean: few }), twigs = [], foot = h * (f + R() * 0.06), lean = [(R() - 0.5) * 0.14, (R() - 0.5) * 0.14, 1], r = h * 0.019;
  const trunk = Array.from({ length: 6 }, (_, i) => { const t = i / 5; return [lean[0] * foot * t + Math.sin(t * 3 + 1) * 0.03 * h * t * 0.3, lean[1] * foot * t, foot * t - 0.08]; });
  stem(s, [add(trunk[0], [0, 0, -0.12]), ...trunk], r * 1.45, r * 0.95, BARK, 9);
  const limbs = 6 + Math.floor(R() * 3);
  for (let i = 0; i < limbs; i++) { const a = (i / limbs) * TAU + R() * 0.7, o = i ? (0.55 + R() * (i % 2 ? 1.5 : 0.7)) * open : 0.08; branches(s, R, { at: trunk[i ? 4 + (i % 2) : 5], dir: unit([Math.cos(a) * o, Math.sin(a) * o, 1]), l: h * (0.26 + R() * 0.07), r: r * (i ? 0.6 : 0.8), depth: 3, bark: BARK, spread: 0.74, up: 0.18, sides: 7, twigs }); }
  foliage(s, R, twigs, { per: Math.max(s.lean ? 1 : 3, Math.round(leaves / twigs.length)), l, w, col, mid: [lean[0] * h * 0.5, lean[1] * h * 0.5, h * 0.55], size: h * 0.45, dry: 0.02, droop: 0.35, puff: h * 0.052 });
  return s;
}
/** A tree with one stem to its top, h high: arms of them, from first (part of its height) up; reach(t): how long an arm is (part of h), rise(t): how steep. */
function spire(R, { h, r, first, arms, reach, rise, trunk, bark = BARK, depth = 1, spread = 0.55, up = 0, bend = 0.1, leaves, l, w, col, dry = 0.02, droop = 0.2, puff = 0, lean = false }) {
  const s = Object.assign(new Shape(), { lean }), twigs = [], n = trunk ? 60 : 16, a0 = R() * TAU, k = h * r, at = (t) => [Math.sin(t * 5 + a0) * h * 0.008 * t * 2, Math.cos(t * 4 + a0) * h * 0.008 * t * 2, h * t - 0.15 * (1 - t)];
  stem(s, Array.from({ length: n }, (_, i) => at((i / (n - 1)) ** 1.15)), k, k * 0.1, trunk || bark, 8);
  for (let i = 0; i < arms; i++) {
    const t = mix(first, 0.985, (i + R() * 0.6) / arms), a = i * 2.4 + R() * 0.6, L = reach((t - first) / (1 - first)) * h * (0.78 + R() * 0.44);
    branches(s, R, { at: at(t), dir: unit([Math.cos(a), Math.sin(a), rise(t) + (R() - 0.5) * 0.25]), l: L * (depth > 1 ? 0.42 : 0.56), r: Math.max(0.006, k * (1 - t) * 0.42), depth, bark, spread, up, sides: 4, twigs, bend });
  }
  foliage(s, R, twigs, { per: Math.max(s.lean ? 1 : 3, Math.round(leaves / twigs.length)), l, w, col, mid: (p) => [0, 0, p[2] - 0.35], size: h * 0.16, dry, droop, puff });
  return s;
}
/** A birch's bark: white, with dark bands across it, darker at its foot. */
const WHITE = (i, k) => (hash(i * 3, k >> 1) < 0.16 + 0.5 * smooth(9, 0, i) ? [-0.09, -0.08, -0.07] : [-0.62, -0.6, -0.55]);
const bell = (t) => Math.sin(Math.min(1, t * 1.05 + 0.12) * Math.PI) ** 0.8;
/** The trees there are; each a shape of its own, two or three of each. */
const WOODS = {
  oak: { make: tree, of: [{ h: 8.5 }, { h: 10.5, leaves: 36000, col: [0.82, 0.95, 0.7], open: 1.15 }, { h: 6, leaves: 22000, l: 0.075, w: 0.04, col: [1.1, 1.04, 0.66], open: 0.85 }] },
  birch: { make: spire, of: [{ h: 9.5 }, { h: 7.5, leaves: 19000 }].map((o) => ({ r: 0.0088, first: 0.2, arms: 46, reach: (t) => 0.23 * bell(t * 0.9) + 0.02, rise: (t) => 0.75 + t * 0.6, trunk: WHITE, bark: [-0.1, -0.08, -0.07], spread: 0.6, up: -0.45, bend: 0.16, leaves: 25000, l: 0.055, w: 0.038, col: [1.12, 1.1, 0.72], dry: 0.05, droop: 0.75, puff: 0.24, ...o })) },
  poplar: { make: spire, of: [{ h: 12.5 }, { h: 10, leaves: 24000 }].map((o) => ({ r: 0.0125, first: 0.09, arms: 90, reach: (t) => 0.135 * bell(t * 0.88) + 0.012, rise: () => 2.3, spread: 0.32, up: 0.5, leaves: 32000, l: 0.07, w: 0.056, col: [0.9, 1.02, 0.7], puff: 0.22, ...o })) },
  spruce: { make: spire, of: [{ h: 11 }, { h: 7.5, leaves: 26000 }].map((o) => ({ r: 0.0125, first: 0.05, arms: 150, reach: (t) => 0.21 * (1 - t) ** 0.85 + 0.008, rise: (t) => mix(-0.22, 0.5, t), spread: 0.42, up: -0.05, bend: 0.05, leaves: 38000, l: 0.13, w: 0.02, col: [0.5, 0.68, 0.72], dry: 0.01, droop: 0.12, puff: 0.07, ...o })) },
  pine: { make: spire, of: [{ h: 11.5 }, { h: 9, leaves: 26000 }].map((o) => ({ r: 0.0125, first: 0.48, arms: 34, reach: (t) => 0.25 * bell(t * 0.8 + 0.1), rise: (t) => 0.25 + t * 0.7, bark: [-0.27, -0.15, -0.09], depth: 2, spread: 0.7, up: 0.25, leaves: 36000, l: 0.12, w: 0.011, col: [0.62, 0.8, 0.85], dry: 0.02, droop: -0.25, puff: 0.16, ...o })) },
};

const BUSHES = [{ h: 1.1, leaves: 4200, l: 0.04, w: 0.022 }, { h: 1.6, leaves: 5600 }, { h: 2.1, leaves: 7200, l: 0.055, w: 0.026, col: [0.85, 0.98, 0.8] }, { h: 1.3, leaves: 5200, l: 0.03, w: 0.012, col: [1.15, 1.05, 0.75] }];
/** Without its leaves: the twigs that carried them, thin and many (each a long narrow leaf of bark). */
const TWIGS = { l: 0.4, w: 0.007, col: BARK, dry: 0, droop: -0.22, puff: 0.14 }, BARE = { oak: { ...TWIGS, leaves: 15000 }, birch: { ...TWIGS, leaves: 11000, l: 0.34, w: 0.005, droop: 0.35 }, poplar: { ...TWIGS, leaves: 12000, l: 0.42, droop: -0.5 }, bush: { ...TWIGS, leaves: 1500, l: 0.24, w: 0.005, puff: 0.05 } };
const bared = (id, o, b) => (b?.snow && BARE[id] ? { ...o, ...BARE[id] } : o), thinned = (id, o, b, usual) => (b?.snow && BARE[id] ? { ...o, ...BARE[id], leaves: Math.round(BARE[id].leaves / 5), l: BARE[id].l * 1.5, w: BARE[id].w * 2.6, lean: true } : coarse(o, usual));
/** The same crown with an eighteenth of the leaves, each so much larger, and bare sticks for branches. */
const coarse = (o, usual) => ({ ...o, leaves: Math.round((o.leaves || usual.leaves) / 18), l: (o.l || usual.l) * 3.7, w: (o.w || usual.w) * 4.1, lean: true });
/**
 * Each kind: how many different ones are made (n), how one is made (make) and one of few triangles for the live view's distance (far);
 * solid: it hides what is behind it: its half width and height at size 1 (wide, high), how many of the nearest the live view draws whole (live).
 */
export const KINDS = Object.freeze({
  tuft: { n: 3, make: (R, k, b) => tallGrass(R, { h: 0.24 + k * 0.05, blades: 46, spread: 0.055, dry: b.dry * 0.7, seed: 0.22 }), far: (R, k, b) => tallGrass(R, { h: 0.24 + k * 0.05, blades: 9, spread: 0.055, dry: b.dry * 0.7, wide: 2.6 }) },
  tall: { n: 4, make: (R, k, b) => tallGrass(R, { h: 0.5 + k * 0.1, blades: 74, spread: 0.13, dry: b.dry, seed: 0.42 }), far: (R, k, b) => tallGrass(R, { h: 0.5 + k * 0.1, blades: 16, spread: 0.13, dry: b.dry, wide: 2.8 }) },
  daisy: { n: 2, make: (R) => flower(R, 'daisy'), far: (R) => flower(R, 'daisy', true) },
  dandelion: { n: 2, make: (R) => flower(R, 'dandelion'), far: (R) => flower(R, 'dandelion', true) },
  cornflower: { n: 2, make: (R) => flower(R, 'cornflower'), far: (R) => flower(R, 'cornflower', true) },
  clover: { n: 2, make: (R) => flower(R, 'clover'), far: (R) => flower(R, 'clover', true) },
  yarrow: { n: 2, make: (R) => flower(R, 'yarrow'), far: (R) => flower(R, 'yarrow', true) },
  thistle: { n: 3, make: (R, k) => thistle(R, { h: 0.55 + k * 0.2 }), far: (R, k) => thistle(R, { h: 0.55 + k * 0.2, few: 6 }) },
  weed: { n: 3, make: (R, k) => weed(R, { l: 0.12 + k * 0.05 }), far: (R, k) => weed(R, { l: 0.12 + k * 0.05, rows: 2 }) },
  stone: { n: 5, rock: true, make: (R, k) => stone(R, { flat: 0.5 + k * 0.09, cuts: 9 + k * 2, detail: k > 2 ? 4 : 3 }), far: (R, k) => stone(R, { flat: 0.5 + k * 0.09, cuts: 9 + k * 2, detail: 2 }) },
  bush: { n: 4, live: 26, solid: true, wide: 0.9, high: 1.6, make: (R, k, b) => bush(R, bared('bush', BUSHES[k], b)), far: (R, k, b) => bush(R, thinned('bush', BUSHES[k], b, { leaves: 5200, l: 0.045, w: 0.024 })) },
  ...Object.fromEntries(Object.entries(WOODS).map(([id, { make, of }]) => [id, { n: of.length, live: 3, solid: true, wood: true, wide: { oak: 4.6, birch: 2.4, poplar: 1.6, spruce: 2.4, pine: 2.6 }[id], high: of[0].h, make: (R, k, b) => make(R, bared(id, of[k], b)), far: (R, k, b) => make(R, thinned(id, of[k], b, { leaves: 30000, l: 0.09, w: 0.055 })) }])),
});

// ---- the ground ----
/** How far what grows goes (m from the model's middle): past the camera's usual place (engine.js DISTANCE), and to where the photograph takes over. */
const field = (site) => Math.max(66, site.clear + 40);
/** site.eye: where a camera stands that is further away than that ([x, y] from the middle): the field goes on under it. */
export const reachOf = (site) => Math.max(field(site), site.eye ? Math.hypot(...site.eye) + 18 : 0);
export function relief(site, biome) {
  const A = biome?.roll || 0, far = reachOf(site), from = site.clear + 1, [cx, cy] = site.center;
  return (x, y) => {   // from the model's middle
    const r = Math.hypot(x, y), k = smooth(from, from + 16, r) * (1 - smooth(far - 14, far, r));
    if (!A || k <= 0) return 0;
    return A * k * clamp((layers((x + cx) / 17 + 40, (y + cy) / 17 - 12, 2) - 0.25) * 1.7, 0, 1) + (biome.sand ? 0.02 * k * noise(x / 0.9, y / 0.9) : 0.035 * k * noise(x / 2.3, y / 2.3));
  };
}

/** Where a model stands: its triangles [ax, ay, az, bx, …] that come down to the floor, from above, in cells of `cell` m; what they shut in (rooms) belongs to it. */
export function footprint(tris, floor, { cell = 0.1, low = 0.3, margin = 0.06 } = {}) {
  const near = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 8 < tris.length; i += 9) {
    if (Math.min(tris[i + 2], tris[i + 5], tris[i + 8]) > floor + low || Math.max(tris[i + 2], tris[i + 5], tris[i + 8]) < floor - 0.02) continue;
    near.push(i);
    for (let k = 0; k < 9; k += 3) { x0 = Math.min(x0, tris[i + k]); x1 = Math.max(x1, tris[i + k]); y0 = Math.min(y0, tris[i + k + 1]); y1 = Math.max(y1, tris[i + k + 1]); }
  }
  if (!near.length) return { empty: true, hash: 0, at: () => false, within: () => false, box: null };
  while (Math.max(x1 - x0, y1 - y0) / cell > 1500) cell *= 2;
  x0 -= cell * 3; y0 -= cell * 3;
  const w = Math.ceil((x1 - x0) / cell) + 4, h = Math.ceil((y1 - y0) / cell) + 4, grid = new Uint8Array(w * h);
  const put = (x, y) => { const i = Math.floor((x - x0) / cell), j = Math.floor((y - y0) / cell); if (i >= 0 && j >= 0 && i < w && j < h) grid[j * w + i] = 1; };
  for (const i of near) {
    const ax = tris[i], ay = tris[i + 1], bx = tris[i + 3], by = tris[i + 4], cx = tris[i + 6], cy = tris[i + 7];
    // its edges (a wall seen from above is a line), then what they shut in
    for (const [px, py, qx, qy] of [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]]) { const n = Math.ceil(Math.hypot(qx - px, qy - py) / (cell * 0.5)) || 1; for (let k = 0; k <= n; k++) put(px + ((qx - px) * k) / n, py + ((qy - py) * k) / n); }
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < cell * cell * 0.5) continue;
    const j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - y0) / cell)), j1 = Math.min(h - 1, Math.floor((Math.max(ay, by, cy) - y0) / cell)), i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / cell)), i1 = Math.min(w - 1, Math.floor((Math.max(ax, bx, cx) - x0) / cell));
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
      const x = x0 + (k + 0.5) * cell, y = y0 + (j + 0.5) * cell, u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) grid[j * w + k] = 1;
    }
  }
  // what cannot be reached from outside is inside
  const seen = new Uint8Array(w * h), stack = [0];
  seen[0] = 1;
  while (stack.length) { const q = stack.pop(), i = q % w, j = (q - i) / w; for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (a >= 0 && b >= 0 && a < w && b < h && !seen[b * w + a] && !grid[b * w + a]) { seen[b * w + a] = 1; stack.push(b * w + a); } }
  let sum = 2166136261;
  for (let k = 0; k < grid.length; k++) { if (!seen[k]) grid[k] = 1; if (grid[k]) sum = Math.imul(sum ^ k, 16777619); }
  const cellAt = (x, y) => { const i = Math.floor((x - x0) / cell), j = Math.floor((y - y0) / cell); return i >= 0 && j >= 0 && i < w && j < h && grid[j * w + i] === 1; };
  const within = (x, y, r) => {   // whether anything of the model is nearer than r
    const n = Math.max(1, Math.ceil(r / cell));
    if (x + r < x0 || y + r < y0 || x - r > x0 + w * cell || y - r > y0 + h * cell) return false;
    const step = Math.max(1, Math.floor(n / 6));
    for (let j = -n; j <= n; j += step) for (let i = -n; i <= n; i += step) if (Math.hypot(i, j) <= n && cellAt(x + i * cell, y + j * cell)) return true;
    return cellAt(x, y);
  };
  return { empty: false, hash: (sum ^ Math.imul(w, 31) ^ Math.round(x0 * 100) ^ Math.imul(Math.round(y0 * 100), 131)) >>> 0, at: (x, y) => within(x, y, margin), within, box: [x0, y0, x0 + w * cell, y0 + h * cell] };
}

// ---- where everything stands ----
/** Four little squares a side: how a square of grass is cut where the model's edge runs through it. */
export const CUT = 4;
/**
 * grass: whole squares [x, y, kind, turn, high, lush] and little ones the same way (their kind: 'cut'); lush 0 (dry) … 1.
 * items[kind]: [x, y, size, turn, which, lush]; wet: puddles too ('puddle'). x and y from the site's middle; mask: footprint(…) in the model's own metres, null when there is no model yet: then the place is grown over whole; bare: nothing nearer than this (a floor of another material).
 */
export function plan({ site, biome: b, mask, seed = 11, bare = 0, wet = false }) {
  const R = random(seed), [cx, cy] = site.center, far = field(site), max = reachOf(site), eye = max > far ? site.eye : null;
  /** How far out a point is: 1 the field's edge; round a camera that stands further out there is a field too, and up to it. */
  const out_ = (x, y, r) => { const f = r / far; if (!eye || f < 0.8) return f; const D = Math.hypot(...eye), along = clamp((x * eye[0] + y * eye[1]) / (D * D), 0, 1); return Math.min(f, Math.hypot(x - eye[0] * along, y - eye[1] * along) / mix(far, 34, along)); };
  const free = (x, y, r) => (!bare || Math.hypot(x, y) > bare + r) && (!mask || mask.empty || !mask.within(x + cx, y + cy, r));
  const out = { grass: [], cut: [], items: {} }, lushAt = (x, y) => clamp(layers((x + cx) / 7 + 9, (y + cy) / 7 + 31, 3) * 1.7 - 0.35, 0, 1);
  const pools = [];
  if (wet) {   // where rain stands: nothing grows in it
    const r2 = random(seed + 5), n = Math.ceil((far * 0.9) / 3.6), list = (out.items.puddle = []);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const x = (i + (r2() - 0.5) * 0.9) * 3.6, y = (j + (r2() - 0.5) * 0.9) * 3.6, q = r2(), z = 0.5 + r2() ** 2 * 1.5, turn = r2() * TAU, which = r2();
      if (Math.hypot(x, y) > far * 0.9 || q > 0.07 + 0.6 * smooth(0.46, 0.62, layers((x + cx) / 11 + 23, (y + cy) / 11 - 23, 2)) || !free(x, y, z + 0.25)) continue;
      list.push([x, y, z, turn, which, 0.5]);
      pools.push([x, y, z]);
    }
  }
  const dryAt = (x, y, r) => pools.every((p) => Math.abs(p[0] - x) > p[2] + r || Math.abs(p[1] - y) > p[2] + r || Math.hypot(p[0] - x, p[1] - y) > p[2] * 0.9 + r);
  if (!b.sand && !b.earth) {
    const n = Math.ceil(max / TILE), half = TILE / 2, little = TILE / CUT;
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const x = i * TILE, y = j * TILE, r = Math.hypot(x, y), q = R(), turn = Math.floor(R() * 4), which = R(), up = R();
      const o = out_(x, y, r);
      if (o > 1 || q < smooth(0.86, 1, o)) continue;
      const lush = lushAt(x, y), high = 0.62 + lush * 0.5 + up * 0.35;
      if (free(x, y, half * 1.5) && dryAt(x, y, half * 1.3)) { out.grass.push([x, y, which, turn, high, lush]); continue; }
      for (let v = 0; v < CUT; v++) for (let u = 0; u < CUT; u++) { const a = x - half + (u + 0.5) * little, d = y - half + (v + 0.5) * little; if (free(a, d, little * 0.72) && dryAt(a, d, little * 0.4)) out.cut.push([a, d, R(), Math.floor(R() * 4), high * (0.75 + R() * 0.5), lush]); }
    }
  }
  /** One try a cell of `step` m between r0 and r1: chance(x, y, r) of a plant, then clear of the model by gap. */
  const sow = (kind, step, r0, r1, chance, size, gap = 0.25) => {
    const list = (out.items[kind] ||= []), n = Math.ceil((max * r1) / far / step);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const x = (i + (R() - 0.5) * 0.95) * step, y = (j + (R() - 0.5) * 0.95) * step, r = Math.hypot(x, y), q = R(), z = size(R), turn = R() * TAU, which = R();
      if (r < r0 || q >= chance(x, y, Math.min(r, far)) || (r > r1 && out_(x, y, r) * far > r1) || !free(x, y, gap) || !dryAt(x, y, 0.05)) continue;
      list.push([x, y, z, turn, which, lushAt(x, y)]);
    }
  };
  const near = mask ? site.clear : 0, patch = (x, y, s, o, lo = 0.52, hi = 0.68) => smooth(lo, hi, layers((x + cx) / s + o, (y + cy) / s - o, 2)), mid = (r) => smooth(near + 6, near + 26, r);
  // tall grass: a few clumps near the model, a field of it further out, closing round the edge where the photograph begins
  if (b.tall) {
    sow('tuft', 0.8, 0, far * 0.97, (x, y, r) => b.tall * (0.05 + 0.4 * patch(x, y, 5, 3)) * (1 - 0.6 * mid(r)), (q) => 0.75 + q() * 0.6, 0.15);
    sow('tall', 0.72, b.sand ? near + 14 : near + 3, far, (x, y, r) => b.tall * (0.015 + mid(r) * (0.1 + 0.75 * patch(x, y, 9, 7, 0.42, 0.62)) + 0.8 * smooth(far - 16, far - 3, r)), (q) => 0.7 + q() * 0.65, 0.3);
  }
  for (const [i, f] of (b.which || []).entries()) sow(f, 0.5, 0, far * 0.97, (x, y) => b.flowers * (0.012 + 0.34 * patch(x, y, 4.5, 11 + i * 7, 0.56, 0.74)), (q) => 0.8 + q() * 0.5, 0.12);
  if (b.thistle) sow('thistle', 1.9, near * 0.6, far * 0.95, (x, y) => b.thistle * (0.02 + 0.5 * patch(x, y, 8, 29, 0.55, 0.72)), (q) => 0.75 + q() * 0.5, 0.45);
  if (b.weeds) sow('weed', 1.1, 0, far * 0.97, (x, y) => b.weeds * (0.05 + 0.3 * patch(x, y, 5, 41)), (q) => 0.75 + q() * 0.7, 0.2);
  if (b.stones) {
    sow('stone', 1.4, 0, far, (x, y) => b.stones * (0.05 + 0.32 * patch(x, y, 7, 53, 0.55, 0.72)), (q) => 0.05 + q() ** 3 * 0.24, 0.25);
    sow('stone', 6, near + 5, far, (x, y) => b.stones * (0.07 + 0.5 * patch(x, y, 13, 53, 0.5, 0.68)), (q) => 0.35 + q() ** 2 * 0.95, 1.4);
  }
  if (b.bushes) sow('bush', 2.8, near + 9, far + 2, (x, y, r) => b.bushes * smooth(near + 9, near + 24, r) * (0.035 + 0.72 * patch(x, y, 12, 67, 0.52, 0.66)), (q) => 0.65 + q() * 0.75, 2.5);
  if (b.trees) {   // two rows: a few, lower, where the middle ground begins; groups of tall ones before the photograph; a group is mostly of one kind
    const row = (step, r0, r1, chance, size) => {
      sow('wood', step, r0, r1, chance, size, 4.5);
      for (const t of out.items.wood) { const g = Math.floor(noise((t[0] + cx) / 13 + 5, (t[1] + cy) / 13 - 3) * 2.99 * b.wood.length), other = R() < 0.3 ? Math.floor(R() * b.wood.length) : 0; (out.items[b.wood[(g + other) % b.wood.length]] ||= []).push(t); }
      delete out.items.wood;
    };
    row(6.5, near + 14, near + 30, (x, y) => b.trees * (0.07 + 0.5 * patch(x, y, 15, 83, 0.5, 0.66)), (q) => 0.45 + q() * 0.35);
    row(6.5, near + 30, far + 5, (x, y) => b.trees * (0.16 + 0.8 * patch(x, y, 19, 91, 0.42, 0.6)), (q) => 0.78 + q() * 0.5);
  }
  return out;
}
/** How much a solid plant (size: its half width) is in the way of a camera at eye, 0 … 1: close to it, or between it and the model (open: there is no model). */
export function inTheWay(x, y, size, eye, site, open = false) {
  const [cx, cy] = site.center, ex = eye[0] - cx, ey = eye[1] - cy, D = Math.hypot(ex, ey), soft = 2.5, by = (gap) => 1 - smooth(0, soft, gap);   // gap: how far it is from being in the way, m
  const near = by(Math.hypot(x - ex, y - ey) - (3 + size * 2.2));
  if (near >= 1 || D < 1 || open) return near;
  const along = (x * ex + y * ey) / D, off = Math.abs(x * ey - y * ex) / D;   // from the model's middle toward the camera
  return Math.max(near, Math.min(by(-along), by(along - D), by(off - mix(site.clear * 0.8 + 1.5, 1.6, clamp(along / D, 0, 1)) - size)));
}
/** Whether a plant high m high would put the model in its shade: sun is its direction [x, y, z]. */
export function shades(x, y, wide, high, sun, site) {
  const h = Math.hypot(sun[0], sun[1]), along = (x * sun[0] + y * sun[1]) / (h || 1), off = Math.abs(x * sun[1] - y * sun[0]) / (h || 1);
  return h > 0 && along > 0 && off < site.clear * 0.8 + wide && high > (along - site.clear) * (Math.max(0.02, sun[2]) / h);
}
