/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Render's own engine (the add-on package app/dravo/addons/render), no DOM and no three.js: what stands round the model
 * (a studio, a city, a forest, mountains, a shore), the light of an hour of the day, where a camera stands, how it travels.
 *
 *   WORLDS                              the places: { icon, ground, hour }
 *   buildWorld(id, site) → { parts, ground, reach }
 *       site   { center: [x, y], floor, half: [x, y], clear, seed }: the model's middle and half sizes, the height it stands at, the radius kept free round it
 *       part   { name, position, index, color? (linear RGB per vertex), look: { color?, rough, metal, pbr?, tile?, lit? } } (with pbr the colours tint its picture), world metres, Z up
 *       ground a PBR material's id for the flat ground, or null (the parts have their own)
 *   lightAt(altitude, { cloud, power, turn, exposure }) → a light in the form Realistik takes (dravo-realistic.js SKY_PRESETS)
 *   MOMENTS · hourFor(sun, moment)      the hour at which the sun stands where that moment has it
 *   SPOTS · spot(id, box, opts)         a camera that sees the whole box: { eye, target, fov }
 *   sunBehind(dir, eye, target)         the turn of the sun that lights the side the camera sees
 *   travel(kind, box, opts) → at(t)     a camera path, t 0…1: orbit, rise, or through given cameras
 *   pictureSize(shape, long, view) · fovFor(fov, viewAspect, aspect)
 */
import { sunPosition } from '../../../sun.js';
import { corners, fitDistance, readyCamera } from '../../../render/ready-cams.js';
import { growPlant, newPlant } from '../../../grow/branching.js';

export const WORLDS = Object.freeze({
  blank: { icon: 'ti-photo', ground: 'studio_matte' },
  urban: { icon: 'ti-building-skyscraper', ground: 'concrete_pavers_02' },
  forest: { icon: 'ti-trees', ground: null },
  mountain: { icon: 'ti-mountain', ground: null },
  seaside: { icon: 'ti-beach', ground: null },
});
/** How far the ground and the world go from the model (m), at least. */
export const REACH = 320;

const RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** '#rrggbb' → linear RGB, what vertex colours are in. */
export const rgb = (hex) => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
const blend = (a, b, t) => [0, 1, 2].map((k) => mix(a[k], b[k], t));

/** The same numbers for the same seed, everywhere. */
export function random(seed) {
  let a = seed >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (x, y) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Value noise, 0…1. */
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
const layers = (x, y, n) => { let s = 0, a = 0.5, f = 1; for (let k = 0; k < n; k++) { s += noise(x * f + k * 17, y * f - k * 9) * a; a /= 2; f *= 2.03; } return s / (1 - 0.5 ** n); };
/** The same with sharp crests, 0…1. */
const ridges = (x, y, n) => { let s = 0, a = 0.5, f = 1; for (let k = 0; k < n; k++) { const r = 1 - Math.abs(noise(x * f + k * 31, y * f + k * 13) * 2 - 1); s += r * r * a; a /= 2; f *= 2.1; } return s / (1 - 0.5 ** n); };

/** Far things pale toward the air. */
const AIR = rgb('#b4c3d2');
const aired = (c, d) => blend(c, AIR, 0.55 * smooth(90, REACH, d));

/** Triangles being gathered: points with a colour each. */
class Soup {
  constructor(colour = true) { this.p = []; this.c = colour ? [] : null; this.i = []; }
  get n() { return this.p.length / 3; }
  point(x, y, z, c) { this.p.push(x, y, z); if (this.c) this.c.push(c[0], c[1], c[2]); return this.n - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  /** Four corners in order, seen from the side they turn left round: points of its own, so its edges stay sharp. */
  quad(a, b, c, d, col) { const k = this.n; for (const q of [a, b, c, d]) this.point(q[0], q[1], q[2], col); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  box(x0, y0, z0, x1, y1, z1, col, bottom = false) {
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col);
    this.quad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], col);
    this.quad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], col);
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], col);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col);
    if (bottom) this.quad([x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], col);
  }
  part(name, look) { return { name, position: Float32Array.from(this.p), index: Uint32Array.from(this.i), ...(this.c ? { color: Float32Array.from(this.c) } : {}), look: { rough: 0.9, metal: 0, ...look } }; }
}

// ---- trees ----
/** A grown tree (the base app's own plant grower): its triangles once, put down many times. */
const grown = new Map();
function grownTree(preset, seed) {
  const key = `${preset}|${seed}`;
  if (!grown.has(key)) {
    const base = newPlant(preset, seed);
    if (preset === 'broadleaf') Object.assign(base, { leaves: 120, leafSize: 0.21 });
    const g = growPlant(base), idx = [];
    let c = 0;
    for (let f = 0; f < g.nf; f++) { for (let k = 2; k < g.fc[f]; k++) idx.push([g.fi[c], g.fi[c + k - 1], g.fi[c + k], g.fm[f]]); c += g.fc[f]; }
    let top = 0;
    for (let v = 0; v < g.nv; v++) top = Math.max(top, g.p[v * 3 + 2]);
    grown.set(key, { p: g.p, idx, top, bark: rgb(base.bark), leaf: rgb(base.leaf) });
  }
  return grown.get(key);
}
function plantGrown(S, preset, x, y, z, h, R) {
  const g = grownTree(preset, 1 + Math.floor(R() * 3)), s = h / g.top, a = R() * 6.283, co = Math.cos(a) * s, si = Math.sin(a) * s, tone = 0.8 + R() * 0.4, at = [new Map(), new Map()];
  for (const [i, j, k, m] of g.idx) {
    const col = m ? g.leaf.map((v) => v * tone) : g.bark, seen = at[m ? 1 : 0];
    const put = (v) => { if (!seen.has(v)) seen.set(v, S.point(x + g.p[v * 3] * co - g.p[v * 3 + 1] * si, y + g.p[v * 3] * si + g.p[v * 3 + 1] * co, z + g.p[v * 3 + 2] * s, col)); return seen.get(v); };
    S.tri(put(i), put(j), put(k));
  }
}
const BALL = (() => {   // a ball of 42 points and 80 triangles
  const t = (1 + Math.sqrt(5)) / 2, un = (p) => { const l = Math.hypot(...p); return p.map((v) => v / l); };
  const P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(un);
  const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const mid = new Map(), half = (a, b) => { const k = a < b ? `${a},${b}` : `${b},${a}`; if (!mid.has(k)) { mid.set(k, P.length); P.push(un(P[a].map((v, i) => v + P[b][i]))); } return mid.get(k); };
  return { P, F: F.flatMap(([a, b, c]) => { const x = half(a, b), y = half(b, c), z = half(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }) };
})();
/** A tree seen from far: a trunk and a few clumps, or the tiers of a conifer. */
function plantFar(S, kind, x, y, z, h, R, d) {
  const bark = aired(rgb('#5d4937'), d), tone = 0.75 + R() * 0.5;
  const w = h * 0.022, trunk = (top) => { const k = S.n; for (let i = 0; i < 5; i++) { const a = i * 1.2566; S.point(x + Math.cos(a) * w, y + Math.sin(a) * w, z, bark); S.point(x + Math.cos(a) * w * 0.6, y + Math.sin(a) * w * 0.6, z + top, bark); } for (let i = 0; i < 5; i++) { const a = k + i * 2, b = k + ((i + 1) % 5) * 2; S.tri(a, b, b + 1); S.tri(a, b + 1, a + 1); } };
  if (kind === 'conifer') {
    trunk(h * 0.3);
    const dark = aired(rgb('#1f3d29').map((v) => v * tone), d), lit = aired(rgb('#3d6b45').map((v) => v * tone), d), T = 7;
    for (let t = 0; t < T; t++) {
      const f = t / T, lo = z + h * (0.13 + f * 0.76), r = h * 0.2 * (1 - f) ** 0.85 + h * 0.018, tip = S.point(x, y, Math.min(z + h, lo + h * 0.26), lit), k = S.n, N = 14, turn = R() * 6;
      for (let i = 0; i < N; i++) { const a = turn + (i / N) * 6.283, q = r * (i % 2 ? 0.62 : 0.9 + R() * 0.25); S.point(x + Math.cos(a) * q, y + Math.sin(a) * q, lo - (i % 2 ? 0 : h * 0.03), i % 2 ? dark : lit); }
      const under = S.point(x, y, lo + h * 0.05, dark);
      for (let i = 0; i < N; i++) { const a = k + i, b = k + ((i + 1) % N); S.tri(a, b, tip); S.tri(b, a, under); }
    }
    return;
  }
  trunk(h * 0.55);
  const leaf = rgb(R() < 0.5 ? '#4b7a37' : '#5b8840').map((v) => v * tone), n = d > 70 ? 3 : 5, clumps = [];
  for (let c = 0; c < n; c++) {
    const a = R() * 6.283, o = c ? h * (0.1 + R() * 0.13) : 0, cx = x + Math.cos(a) * o, cy = y + Math.sin(a) * o, cz = z + h * (c ? 0.5 + R() * 0.32 : 0.7), r = h * (c ? 0.13 + R() * 0.07 : 0.22), k = S.n;
    clumps.push([cx, cy, cz, r]);
    for (const q of BALL.P) { const s = r * (0.6 + R() * 0.34); S.point(cx + q[0] * s, cy + q[1] * s, cz + q[2] * s * 0.85, aired(leaf.map((v) => v * (0.42 + 0.3 * (q[2] + 1) / 2)), d)); }
    for (const f of BALL.F) S.tri(k + f[0], k + f[1], k + f[2]);
  }
  // sprays of leaves out of the clumps: a crown with a broken edge, not a ball
  const spray = d > 70 ? 110 : 300;
  for (let i = 0; i < spray; i++) {
    const [cx, cy, cz, r] = clumps[i % clumps.length], a = R() * 6.283, u = R() * 2 - 1, q = Math.sqrt(1 - u * u), o = r * (0.72 + R() * 0.42), x0 = cx + Math.cos(a) * q * o, y0 = cy + Math.sin(a) * q * o, z0 = cz + u * o * 0.85;
    const s = h * (0.026 + R() * 0.03) * (d > 70 ? 1.5 : 1), b = R() * 6.283, t = (R() - 0.5) * 2, ux = Math.cos(b) * s, uy = Math.sin(b) * s, uz = t * s * 0.6, vx = -Math.sin(b) * s * 0.7, vy = Math.cos(b) * s * 0.7, vz = (R() - 0.5) * s, col = aired(leaf.map((v) => v * (0.7 + R() * 0.6)), d);
    S.quad([x0 - ux, y0 - uy, z0 - uz], [x0 + vx, y0 + vy, z0 + vz], [x0 + ux, y0 + uy, z0 + uz], [x0 - vx, y0 - vy, z0 - vz], col);
  }
}
/** Trees at given places: the nearest grown leaf by leaf, the rest as far trees. */
function plant(list, { near = 9, from, R }) {
  const S = new Soup();
  // the conifers' own drawing is the better one near by too: a grown one is mostly bare branches
  list.map((t) => ({ ...t, d: Math.hypot(t.x - from[0], t.y - from[1]) })).sort((a, b) => a.d - b.d)
    .forEach((t, i) => (t.kind !== 'conifer' && t.d < 90 && i < near ? plantGrown(S, t.kind, t.x, t.y, t.z, t.h, R) : plantFar(S, t.kind, t.x, t.y, t.z, t.h, R, t.d)));
  return S.part('trees', { rough: 0.88 });
}
/** Blades of grass round the free place: thick near it, thinner farther out. */
function grass(site, R, n, col, z = 0) {
  const S = new Soup(), [cx, cy] = site.center;
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283, r = Math.min(...site.half) + (site.clear + 30) * R() ** 1.5, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (Math.abs(x - cx) < site.half[0] + 0.3 && Math.abs(y - cy) < site.half[1] + 0.3) continue;   // not through the floor
    for (let b = 0; b < 6; b++) {
      const t = R() * 6.283, h = 0.04 + R() * 0.12, w = 0.007 + R() * 0.008, bx = x + (R() - 0.5) * 0.4, by = y + (R() - 0.5) * 0.4, lean = (R() - 0.5) * h, c = col.map((v) => v * (0.6 + R() * 0.7));
      const k = S.point(bx - Math.cos(t) * w, by - Math.sin(t) * w, z, c.map((v) => v * 0.6)); S.point(bx + Math.cos(t) * w, by + Math.sin(t) * w, z, c.map((v) => v * 0.6)); S.point(bx + lean, by + lean * 0.5, z + h, c);
      S.tri(k, k + 1, k + 2);
    }
  }
  return S.part('grass', { rough: 0.85 });
}

/** Land round the middle as rings that widen outward: height(x, y, r) and colour(x, y, z, r, slope). */
function land(center, r0, r1, height, colour, { sectors = 128, first = 1.6, grow = 1.07, fill = false } = {}) {
  const rs = [];
  for (let r = r0, s = first; r < r1; r += s, s *= grow) rs.push(r);
  rs.push(r1);
  const S = new Soup(!!colour), at = (r, a) => { const x = center[0] + Math.cos(a) * r, y = center[1] + Math.sin(a) * r; return [x, y, height(x, y, r)]; };
  const pts = rs.map((r) => Array.from({ length: sectors }, (_, i) => at(r, (i / sectors) * 2 * Math.PI)));
  pts.forEach((ring, j) => ring.forEach((p, i) => {
    let c = null;
    if (colour) {
      const q = pts[Math.min(j + 1, rs.length - 1)][i], o = pts[Math.max(0, j - 1)][i], u = ring[(i + 1) % sectors];
      const sl = Math.max(Math.abs(q[2] - o[2]) / Math.max(0.01, Math.hypot(q[0] - o[0], q[1] - o[1])), Math.abs(u[2] - p[2]) / Math.max(0.01, Math.hypot(u[0] - p[0], u[1] - p[1])));
      c = colour(p[0], p[1], p[2], rs[j], sl);
    }
    S.point(p[0], p[1], p[2], c);
  }));
  for (let j = 0; j < rs.length - 1; j++) for (let i = 0; i < sectors; i++) { const n = (i + 1) % sectors, a = j * sectors + i, b = j * sectors + n, c = a + sectors, d = b + sectors; S.tri(a, c, d); S.tri(a, d, b); }
  if (fill) { const p = at(0, 0), m = S.point(p[0], p[1], p[2], colour ? colour(p[0], p[1], p[2], 0, 0) : null); for (let i = 0; i < sectors; i++) S.tri(m, i, (i + 1) % sectors); }
  return S;
}

/** The flat ground near the model: a photographed material tinted in soft patches from `a` to `b` (multipliers), so it is not one tone. */
const turf = (site, r1, pbr, tile, a, b) => land(site.center, 1.5, r1, () => site.floor - 0.003, (x, y) => blend(a, b, smooth(0.3, 0.7, layers(x / 6, y / 6, 3))), { sectors: 96, first: 1, fill: true }).part('turf', { pbr, tile, rough: 1 });

/** Places for things between two radii, at least `gap` apart, none in front of the model where the camera stands. */
function scatter(site, R, { n, r0, r1, gap, power = 1.3, open = 62, keep = () => true }) {
  const out = [], [cx, cy] = site.center, front = site.clear * 4 + 14;
  for (let tries = 0; out.length < n && tries < n * 14; tries++) {
    const a = R() * 2 * Math.PI, r = r0 + (r1 - r0) * R() ** power, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (r < front && Math.abs(Math.atan2(x - cx, -(y - cy))) < open * RAD) continue;
    if (!keep(x, y, r) || out.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < gap * gap)) continue;
    out.push({ x, y, r });
  }
  return out;
}

// ---- the places ----
const PLACES = {
  blank: () => [],
  forest(site, R) {
    const [cx, cy] = site.center, hill = (x, y, r) => site.floor - 0.05 + smooth(90, REACH, r) * (12 + 30 * layers(x / 90, y / 90, 3)), g = rgb('#46603a');
    const spots = scatter(site, R, { n: 620, r0: site.clear + 5, r1: 220, gap: 3.2, power: 1.05 });
    return [
      land([cx, cy], 80, REACH, hill, (x, y, z, r) => aired(g.map((v) => v * (0.75 + 0.5 * noise(x / 7, y / 7))), r)).part('hills', { rough: 1 }),
      plant(spots.map((p) => ({ ...p, z: Math.max(site.floor, hill(p.x, p.y, p.r)), h: 8 + R() * 8, kind: R() < (p.r > 80 ? 0.8 : 0.55) ? 'conifer' : 'broadleaf' })), { from: [cx, cy], R }),
      turf(site, 90, 'forest_ground_05', 2, [0.95, 0.95, 0.85], [0.62, 0.95, 0.5]),
      grass(site, R, 6000, rgb('#5f8a45'), site.floor),
    ];
  },
  mountain(site, R) {
    const [cx, cy] = site.center, r0 = Math.max(60, site.clear + 24);
    // low in front, high behind: the crest stands over the model
    const height = (x, y, r) => { const back = 0.55 + 0.45 * smooth(-0.6, 0.6, (y - cy) / Math.max(1, r)); return site.floor - 0.05 + smooth(r0, REACH * 0.8, r) ** 1.35 * back * (28 + 120 * ridges(x / 130 + 3, y / 130 + 7, 6)) + smooth(r0 + 20, r0 + 90, r) * 9 * (ridges(x / 24, y / 24, 3) - 0.4) + smooth(r0, r0 + 30, r) * 1.6 * layers(x / 11, y / 11, 2); };
    const meadow = rgb('#55713c'), rock = rgb('#7b776f'), dark = rgb('#55524d'), snow = rgb('#eef2f6');
    const colour = (x, y, z, r, sl) => {
      const h = z - site.floor, n = noise((x + z * 0.6) / 9, (y - z * 0.6) / 9);
      let c = blend(meadow.map((v) => v * (0.8 + 0.4 * n)), blend(rock, dark, noise((x + z) / 6 + 40, (y - z * 0.8) / 6)), clamp(smooth(0.45, 0.95, sl) + smooth(24, 56, h + n * 14), 0, 1));
      c = blend(c, snow, smooth(64, 84, h + n * 16) * (1 - smooth(1.5, 2.4, sl)));
      return aired(c, r * 0.8);
    };
    const spots = scatter(site, R, { n: 170, r0: site.clear + 9, r1: 170, gap: 4, power: 0.9, keep: (x, y, r) => r < r0 || height(x, y, r) - site.floor < 26 });
    return [
      land([cx, cy], r0 - 4, REACH, height, colour, { sectors: 340, first: 2, grow: 1.018 }).part('mountains', { rough: 0.96 }),
      plant(spots.map((p) => ({ ...p, z: p.r > r0 - 4 ? height(p.x, p.y, p.r) - 0.1 : site.floor, h: 6 + R() * 9, kind: R() < 0.85 ? 'conifer' : 'broadleaf' })), { near: 7, from: [cx, cy], R }),
      turf(site, r0 + 6, 'grass_ground', 2.51, [0.62, 1.2, 0.5], [0.95, 1.25, 0.7]),
      grass(site, R, 11000, rgb('#6f9a48'), site.floor),
    ];
  },
  seaside(site, R) {
    const [cx, cy] = site.center, shore = site.clear + 5;
    // the sea is behind the model (+Y): the sand goes down to it and on under the water
    const down = (x, y) => { const v = y - cy - shore + 5 * (noise(x / 26, 4) - 0.5); return v <= 0 ? 0 : -Math.min(9, v * 0.1 + 0.0012 * v * v); };
    const height = (x, y, r) => site.floor - 0.004 + down(x, y) + (down(x, y) < 0 ? 0 : smooth(site.clear, site.clear + 14, r) * 0.9 * layers(x / 13, y / 13, 3) + smooth(110, REACH, r) * 9 * layers(x / 70, y / 70, 2) * smooth(4, 60, cy + shore - y));
    const level = site.floor - 0.6, sea = land([cx, cy], shore * 0.6, REACH, (x, y, r) => level + (0.05 + 0.12 * smooth(8, 70, r - shore)) * (Math.sin(x * 0.21 + y * 0.9 + 3 * noise(x / 9, y / 9)) + 0.6 * Math.sin(x * -0.5 + y * 1.4) + 0.9 * (layers(x / 2.6, y / 1.8, 2) - 0.5)), null, { sectors: 260, first: 0.7 });
    // only the seaward side of the water's rings is kept
    const keep = []; for (let t = 0; t < sea.i.length; t += 3) if ([0, 1, 2].some((k) => sea.p[sea.i[t + k] * 3 + 1] > cy + shore - 2)) keep.push(sea.i[t], sea.i[t + 1], sea.i[t + 2]);
    sea.i = keep;
    const spots = scatter(site, R, { n: 26, r0: site.clear + 5, r1: 85, gap: 6, keep: (x, y) => y < cy + shore - 3 });
    const S = new Soup();
    for (const p of scatter(site, R, { n: 34, r0: site.clear + 4, r1: 80, gap: 2.5, keep: (x, y) => y > cy + shore - 4 && y < cy + shore + 22 })) {
      const s = 0.25 + R() ** 3 * 1.5, z = height(p.x, p.y, p.r), k = S.n, c = rgb('#6f6a62').map((v) => v * (0.7 + R() * 0.5));
      for (const q of BALL.P) { const f = s * (0.7 + R() * 0.5); S.point(p.x + q[0] * f * 1.3, p.y + q[1] * f, z + q[2] * f * 0.6, c); }
      for (const f of BALL.F) S.tri(k + f[0], k + f[1], k + f[2]);
    }
    return [
      land([cx, cy], Math.max(1, site.clear * 0.5), REACH, height, (x, y, z) => blend([1.75, 1.7, 1.6], [0.95, 0.9, 0.85], smooth(0.25, 0.6, site.floor - z)), { sectors: 160, fill: true }).part('sand', { pbr: 'dense_sand', tile: 1.8, rough: 1 }),
      sea.part('water', { color: '#17586b', rough: 0.07, metal: 0.05 }),
      plant(spots.map((p) => ({ ...p, z: height(p.x, p.y, p.r) - 0.05, h: 5 + R() * 4, kind: 'palm' })), { near: 26, from: [cx, cy], R }),
      S.part('rocks', { rough: 0.95 }),
    ];
  },
  urban(site, R) {
    const [cx, cy] = site.center, z = site.floor, lot = site.clear + 5, road = 11, front = site.clear * 4 + 26;
    const cuts = (c, sizes) => {   // blocks outward from the model's own: [from, to]
      const out = [[c - lot, c + lot]];
      for (const s of [-1, 1]) { let e = c + s * lot; for (const w of sizes()) { const a = e + s * road, b = a + s * w; out.push(s > 0 ? [a, b] : [b, a]); e = b; } }
      return out.sort((a, b) => a[0] - b[0]);
    };
    const xs = cuts(cx, () => [30, 38, 34, 44].map((w) => w + R() * 8)), ys = cuts(cy, () => [28, 34, 40, 36].map((w) => w + R() * 8));
    const W = new Soup(), G = new Soup(false), L = new Soup(false), A = new Soup(), trees = [];
    const tar = rgb('#3a3b3d'), line = rgb('#d9d7cf'), ends = (v) => [v[0][0] - road, v[v.length - 1][1] + road], [x0, x1] = ends(xs), [y0, y1] = ends(ys);
    const strip = (a, b, c, d, h, col) => A.quad([a, b, z + h], [c, b, z + h], [c, d, z + h], [a, d, z + h], col);
    const gaps = (v) => v.slice(1).map((b, i) => [v[i][1] + 1.8, b[0] - 1.8]);
    for (const [a, b] of gaps(ys)) { strip(x0, a, x1, b, 0.03, tar); for (let x = x0; x < x1; x += 7) strip(x, (a + b) / 2 - 0.07, x + 3, (a + b) / 2 + 0.07, 0.07, line); }
    for (const [a, b] of gaps(xs)) { strip(a, y0, b, y1, 0.045, tar); for (let y = y0; y < y1; y += 7) strip((a + b) / 2 - 0.07, y, (a + b) / 2 + 0.07, y + 3, 0.085, line); }
    const walls = ['#c9bfae', '#b7a28a', '#d8d3c8', '#a7a39c', '#c4b29b', '#9a8f86', '#e0dacd', '#b08d74'].map(rgb);
    const house = (ax, ay, bx, by, far) => {
      const floors = Math.round(clamp(3 + R() * 5 + (far / 200) * 12 * R(), 3, 18)), fh = 3.3, H = 4.4 + (floors - 1) * fh, d = Math.hypot((ax + bx) / 2 - cx, (ay + by) / 2 - cy), wall = aired(walls[Math.floor(R() * walls.length)].map((v) => v * (0.85 + R() * 0.25)), d), trim = wall.map((v) => v * 0.72);
      W.box(ax, ay, z, bx, by, z + H, wall);
      W.box(ax - 0.25, ay - 0.25, z + 4, bx + 0.25, by + 0.25, z + 4.25, trim, true);
      W.box(ax - 0.3, ay - 0.3, z + H, bx + 0.3, by + 0.3, z + H + 0.7, trim, true);
      if (R() < 0.6) { const mx = mix(ax, bx, 0.3 + R() * 0.3), my = mix(ay, by, 0.3 + R() * 0.3); W.box(mx, my, z + H + 0.7, mx + 3.5, my + 3, z + H + 3, trim); }
      const bay = 2.6 + R() * 1.2, ww = bay * (0.45 + R() * 0.25);
      for (const [px, py, ux, uy, len] of [[ax, ay, 1, 0, bx - ax], [bx, ay, 0, 1, by - ay], [bx, by, -1, 0, bx - ax], [ax, by, 0, -1, by - ay]]) {
        const n = Math.max(1, Math.floor((len - 1) / bay)), pad = (len - n * bay) / 2, ox = uy * 0.04, oy = -ux * 0.04;
        for (let f = 0; f < floors; f++) for (let k = 0; k < n; k++) {
          const u0 = pad + k * bay + (bay - (f ? ww : bay * 0.84)) / 2, u1 = u0 + (f ? ww : bay * 0.84), lo = z + (f ? 4.4 + (f - 1) * fh + 0.9 : 0.35), hi = z + (f ? 4.4 + (f - 1) * fh + 2.65 : 3.6);
          (R() < 0.3 ? L : G).quad([px + ux * u0 + ox, py + uy * u0 + oy, lo], [px + ux * u1 + ox, py + uy * u1 + oy, lo], [px + ux * u1 + ox, py + uy * u1 + oy, hi], [px + ux * u0 + ox, py + uy * u0 + oy, hi]);
        }
      }
    };
    for (const [ax, bx] of xs) for (const [ay, by] of ys) {
      const mx = (ax + bx) / 2, my = (ay + by) / 2, own = Math.abs(mx - cx) < 1 && Math.abs(my - cy) < 1, far = Math.hypot(mx - cx, my - cy);
      if (own) { for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -0.2], [1, -0.2]]) trees.push({ x: cx + sx * (lot - 1.2), y: cy + sy * (lot - 1.5) }); continue; }
      // the blocks in front of the model are a square with a few trees: the camera looks in from there
      if (my < cy && Math.abs(mx - cx) < lot + 30 && cy - by < front) { for (let k = 0; k < 5; k++) { const x = mix(ax, bx, 0.08 + R() * 0.84), y = mix(ay, by, 0.1 + R() * 0.8); if (Math.abs(x - cx) > lot * 0.9 + (cy - y) * 0.45) trees.push({ x, y }); } continue; }
      const cols = Math.max(1, Math.round((bx - ax - 6) / 17)), w = (bx - ax - 6) / cols, deep = Math.min(15, (by - ay - 6) / 2 - 1);
      for (let c = 0; c < cols; c++) { const u = ax + 3 + c * w, gap = R() < 0.25 ? 1.6 : 0; house(u, ay + 3, u + w - gap, ay + 3 + deep, far); house(u, by - 3 - deep, u + w - gap, by - 3, far); }
      for (let x = ax + 4; x < bx - 3; x += 9 + R() * 3) { trees.push({ x, y: ay + 1.1 }); if (R() < 0.6) trees.push({ x, y: by - 1.1 }); }
    }
    return [
      A.part('streets', { rough: 0.92 }), W.part('houses', { rough: 0.85 }),
      G.part('windows', { color: '#2a3944', rough: 0.08, metal: 0.35 }), L.part('windows-lit', { color: '#33424c', rough: 0.1, metal: 0.3, lit: '#ffcf8a' }),
      plant(trees.map((t) => ({ ...t, z, h: 5.5 + R() * 3.5, kind: 'broadleaf' })), { near: 8, from: [cx, cy], R }),
    ];
  },
};

/** The height people stand at: the ground (z 0) when the model goes down into it (a foundation, a cellar), else the model's underside. */
export const floorOf = (box) => (box.min[2] < 0 && box.max[2] > 0 ? 0 : box.min[2]);
/** The free radius a model needs round its middle: its half diagonal and room to walk. */
export function siteOf(box) {
  const w = box.max[0] - box.min[0], d = box.max[1] - box.min[1], r = Math.hypot(w, d) / 2;
  return { half: [w / 2, d / 2], center: [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2], floor: floorOf(box), clear: r + Math.max(3, r * 0.3) };
}
/** Whether a world built for one site still fits another (the model moved a little or grew within its free place). */
export const siteFits = (a, b) => !!a && !!b && Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1]) < a.clear * 0.2 && Math.abs(a.floor - b.floor) < 0.02 && b.clear < a.clear * 1.15 && b.clear > a.clear * 0.6 && a.half.every((v, i) => b.half[i] < v + 0.3);

export function buildWorld(id, site) {
  if (!WORLDS[id]) throw new Error(`place: ${Object.keys(WORLDS).join(', ')}`);
  const s = { center: [0, 0], floor: 0, clear: 8, half: [3, 3], seed: 7, ...site };
  return { id, site: s, parts: PLACES[id](s, random(s.seed)).filter((p) => p.index.length), ground: WORLDS[id].ground, reach: REACH + s.clear };
}

// ---- the light of an hour ----
const L = (zenith, horizon, ground, grad, sunColor, sunIntensity, hemiSky, hemiGround, hemiIntensity, envIntensity, exposure) => ({ zenith, horizon, ground, grad, sunColor, sunIntensity, hemiSky, hemiGround, hemiIntensity, envIntensity, exposure });
/** By the sun's height over the horizon, degrees. Under it the "sun" is the moon. */
const HOURS = [
  [-12, L([0.035, 0.05, 0.10], [0.07, 0.09, 0.15], [0.03, 0.03, 0.04], ['#060a16', '#0d1526', '#182238', '#10131b'], 0x9db8ff, 0.6, 0x3a4c78, 0x14161d, 0.35, 2.6, 1.5)],
  [-4, L([0.16, 0.20, 0.34], [0.42, 0.36, 0.46], [0.08, 0.09, 0.12], ['#16213f', '#3b4a74', '#a5849a', '#2a2b35'], 0x9fb4ee, 0.5, 0x5d79b3, 0x262933, 0.45, 2.2, 1.4)],
  [3, L([0.40, 0.46, 0.62], [1.0, 0.68, 0.44], [0.24, 0.20, 0.17], ['#34507f', '#8d86a6', '#f0a878', '#84705e'], 0xffa866, 4.0, 0xf2c6a4, 0x5f5044, 0.5, 0.55, 1.35)],
  [13, L([0.52, 0.60, 0.76], [1.0, 0.86, 0.70], [0.30, 0.26, 0.22], ['#4a72ad', '#a3b3cc', '#f2d6b4', '#a89681'], 0xffd4a0, 4.8, 0xf3dfca, 0x76685a, 0.5, 0.54, 1.15)],
  [35, L([0.62, 0.74, 0.90], [0.90, 0.95, 1.0], [0.36, 0.34, 0.31], ['#5f94d3', '#b1d0ee', '#e6eef6', '#cfc9be'], 0xfff3e2, 5.0, 0xdce8f8, 0x8b8273, 0.5, 0.54, 1.0)],
  [70, L([0.60, 0.74, 0.92], [0.90, 0.95, 1.0], [0.38, 0.36, 0.33], ['#4f8ad2', '#a5caee', '#e3edf7', '#cfc9be'], 0xfffaf2, 5.2, 0xdce8f8, 0x8b8273, 0.5, 0.56, 0.96)],
];
const DULL = L([0.66, 0.69, 0.73], [0.80, 0.82, 0.84], [0.34, 0.34, 0.33], ['#9aa4af', '#b9c0c8', '#d3d7da', '#b5b2ac'], 0xf2f4f8, 0.35, 0xdfe5ec, 0x8d8a83, 1.0, 0.95, 1.06);
const hexNum = (h) => (typeof h === 'string' ? parseInt(h.slice(1), 16) : h);
const mixHex = (a, b, t) => { const x = hexNum(a), y = hexNum(b); return [16, 8, 0].reduce((s, k) => s | (Math.round(mix((x >> k) & 255, (y >> k) & 255, t)) << k), 0); };
const css = (n) => `#${n.toString(16).padStart(6, '0')}`;
function mixLight(a, b, t) {
  const o = {};
  for (const k of Object.keys(a)) o[k] = k === 'grad' ? a.grad.map((c, i) => css(mixHex(c, b.grad[i], t))) : Array.isArray(a[k]) ? blend(a[k], b[k], t) : /Color|Sky|Ground$/.test(k) ? mixHex(a[k], b[k], t) : mix(a[k], b[k], t);
  return o;
}
export function lightAt(altitude, { cloud = 0, power = 1, turn = 0, exposure = 1 } = {}) {
  let i = 0;
  while (i < HOURS.length - 2 && HOURS[i + 1][0] < altitude) i++;
  const o = mixLight(HOURS[i][1], HOURS[i + 1][1], clamp((altitude - HOURS[i][0]) / (HOURS[i + 1][0] - HOURS[i][0]), 0, 1));
  // clouds take the sun away and leave an even grey, as bright as the hour is
  const day = smooth(-8, 20, altitude), grey = mixLight(HOURS[0][1], DULL, day), l = mixLight(o, grey, clamp(cloud, 0, 1) * 0.92);
  return { ...l, sunIntensity: l.sunIntensity * power, exposure: l.exposure * exposure, turn, night: 1 - smooth(-5, 5, altitude) };
}

/** The moments of a day, by where the sun stands: [its height, before or after noon]. */
export const MOMENTS = Object.freeze({ morning: [16, 'am'], noon: [90, 'pm'], afternoon: [34, 'pm'], golden: [7, 'pm'], dusk: [-4, 'pm'], night: [-25, 'pm'] });
export function hourFor(sun, moment) {
  const [want, half] = MOMENTS[moment] || MOMENTS.afternoon, alt = (h) => sunPosition({ ...sun, hour: h }).altitude;
  let noon = 12;
  for (let h = 9; h <= 16; h += 0.1) if (alt(h) > alt(noon)) noon = h;
  let best = noon;
  for (let h = noon; half === 'am' ? h >= 0 : h < 24; h += half === 'am' ? -0.05 : 0.05) if (Math.abs(alt(h) - want) < Math.abs(alt(best) - want)) best = h;
  return Math.round(best * 20) / 20;
}

// ---- the camera ----
/** Where a camera can stand: the side it is on (degrees from the front, to the right), how far up it looks from. */
export const SPOTS = Object.freeze({ corner: [38], corner2: [-38], front: [0], back: [180], left: [-90], right: [90], drone: [32, 26], top: [18, 58], inside: null });
export function spot(id, box, { fov = 35, aspect = 1.6 } = {}) {
  if (!(id in SPOTS)) throw new Error(`position: ${Object.keys(SPOTS).join(', ')}`);
  if (id === 'inside') { const c = readyCamera('inside', box, { aspect }); return { eye: c.eye, target: c.target, fov: c.fov }; }
  const [side, up = 0] = SPOTS[id], a = side * RAD, e = up * RAD, c = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2);
  if (up) { const d = [Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)], k = fitDistance(corners(box), c, d, fov, aspect) * 1.25; return { eye: c.map((v, i) => v + d[i] * k), target: c, fov }; }
  // at a person's eye height (lower for a small thing), looking level so that walls stay upright, with room above for the sky
  const floor = floorOf(box), eye = Math.min(1.6, Math.max((box.max[2] - floor) * 0.62, 0.04)), t = [c[0], c[1], floor + Math.max(eye, (box.max[2] - floor) * 0.36)], d = [Math.sin(a), -Math.cos(a), 0], k = fitDistance(corners(box), t, d, fov, aspect) * 1.32;
  return { eye: [t[0] + d[0] * k, t[1] + d[1] * k, floor + eye], target: t, fov };
}

/** How far to turn the sun round the model so that it lights what the camera sees: over its shoulder, from the left or the right, whichever is nearer. */
export function sunBehind(sunDir, eye, target, off = 27) {
  const sunAt = Math.atan2(sunDir[1], sunDir[0]) / RAD, camAt = Math.atan2(eye[1] - target[1], eye[0] - target[0]) / RAD, norm = (d) => ((d + 540) % 360) - 180;
  return Math.round([-off, off].map((o) => norm(sunAt - camAt - o)).sort((a, b) => Math.abs(a) - Math.abs(b))[0]);   // the light turns clockwise
}

/** A camera path: 'orbit' (round the model), 'rise' (from the ground up to a drone's height) or 'scenes' (through `cams`). */
export function travel(kind, box, { from, cams = [], turn = 360 } = {}) {
  if (kind === 'scenes') {
    if (cams.length < 2) throw new Error('scenes: at least two saved scenes');
    return (t) => {
      const u = clamp(t, 0, 1) * (cams.length - 1), i = Math.min(cams.length - 2, Math.floor(u)), f = smooth(0, 1, u - i), a = cams[i], b = cams[i + 1];
      return { eye: blend(a.eye, b.eye, f), target: blend(a.target, b.target, f), fov: mix(a.fov, b.fov, f) };
    };
  }
  const c = [0, 1].map((k) => (box.min[k] + box.max[k]) / 2), dx = from.eye[0] - c[0], dy = from.eye[1] - c[1], r = Math.max(0.01, Math.hypot(dx, dy)), a0 = Math.atan2(dy, dx);
  if (kind === 'orbit') return (t) => { const a = a0 + turn * RAD * t; return { eye: [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, from.eye[2]], target: [c[0], c[1], from.target[2]], fov: from.fov }; };
  if (kind === 'rise') { const top = Math.max(box.max[2] - box.min[2], r * 0.55); return (t) => { const f = smooth(0, 1, t), a = a0 + 50 * RAD * f; return { eye: [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, from.eye[2] + top * f], target: [c[0], c[1], from.target[2]], fov: from.fov }; }; }
  throw new Error('path: orbit, rise, scenes');
}

// ---- the picture ----
export const SHAPES = Object.freeze({ view: 0, '16:9': 16 / 9, '3:2': 1.5, '4:3': 4 / 3, '1:1': 1, '4:5': 0.8, '9:16': 9 / 16 });
export const QUALITY = Object.freeze({ draft: 48, good: 192, best: 768 });
/** The picture's pixels: its long side and its shape ('view': the screen's). Even numbers, for the videos. */
export function pictureSize(shape, long, viewAspect) {
  const a = SHAPES[shape] || viewAspect || 1.6, side = clamp(Math.round(long) || 1920, 64, 4096), e = (v) => Math.max(2, Math.round(v / 2) * 2);
  return a >= 1 ? { w: e(side), h: e(side / a) } : { w: e(side * a), h: e(side) };
}
/** The picture is always inside what the screen shows: one wider than the screen keeps its width, not its height. */
export const fovFor = (fov, viewAspect, aspect) => (aspect <= viewAspect ? fov : (2 * Math.atan((Math.tan((fov * RAD) / 2) * viewAspect) / aspect)) / RAD);
