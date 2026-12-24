// SPDX-License-Identifier: Apache-2.0
/**
 * city.js — Baku as geometry, seen from one place: buildCity({ data, heights, place, night, plants }) → a THREE.Group, Z up, metres,
 * the tripod's foot at the origin. What is near and faces the tripod has its windows, balconies and cornices built; what is far, or
 * looks away, is a wall with a picture on it (skins.js). The known buildings are made one by one in landmarks.js.
 */
import * as THREE from 'three';
import { carpet, curtain, facade, fire, limestone, random } from './skins.js';
import { LANDMARKS, tvTower, wheel } from './landmarks.js';

const { floor, round, min, max, hypot, PI, cos, sin } = Math;

/** Triangles of one material, growing as they come. */
export class Mass {
  constructor() { this.n = 0; this.m = 0; this.P = new Float32Array(3e5); this.N = new Float32Array(3e5); this.C = new Float32Array(3e5); this.U = new Float32Array(2e5); this.I = new Uint32Array(2e5); }
  _grow(k, i) {
    const more = (a, need) => { if (a.length >= need) return a; const b = new a.constructor(max(need, a.length * 2)); b.set(a); return b; };
    const v = (this.n + k) * 3; this.P = more(this.P, v); this.N = more(this.N, v); this.C = more(this.C, v); this.U = more(this.U, (this.n + k) * 2); this.I = more(this.I, this.m + i);
  }
  v(p, n, u, c) { const i = this.n++; this.P.set(p, i * 3); this.N.set(n, i * 3); this.C.set(c, i * 3); this.U.set(u, i * 2); return i; }
  tri(a, b, c) { this.I[this.m++] = a; this.I[this.m++] = b; this.I[this.m++] = c; }
  /** Four corners round a face, seen from outside against the clock. */
  quad(a, b, c, d, col, u0 = 0, v0 = 0, u1 = 1, v1 = 1, n = null) {
    this._grow(4, 6);
    if (!n) { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = hypot(...n) || 1; n = [n[0] / l, n[1] / l, n[2] / l]; }
    const i = this.v(a, n, [u0, v0], col); this.v(b, n, [u1, v0], col); this.v(c, n, [u1, v1], col); this.v(d, n, [u0, v1], col);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
  }
  /** A grid of points f(i, j) → { p, n?, uv, c }, nu × nv cells, its outside where u × v points. */
  sheet(nu, nv, f, smoothed = true) {
    const pts = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(f(i / nu, j / nv));
    const at = (i, j) => pts[j * (nu + 1) + i], W = nu + 1;
    if (!smoothed) { for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1); this.quad(a.p, b.p, c.p, d.p, a.c, a.uv[0], a.uv[1], c.uv[0], c.uv[1]); } return; }
    this._grow(pts.length, nu * nv * 6);
    const base = this.n, N = pts.map(() => [0, 0, 0]);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) for (const [a, b, c] of [[j * W + i, j * W + i + 1, (j + 1) * W + i + 1], [j * W + i, (j + 1) * W + i + 1, (j + 1) * W + i]]) {
      const p = pts[a].p, q = pts[b].p, r = pts[c].p, e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], g = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
      for (const k of [a, b, c]) for (let q2 = 0; q2 < 3; q2++) N[k][q2] += n[q2];
    }
    for (let j = 0; j <= nv; j++) { const a = j * W, b = a + nu; if (hypot(pts[a].p[0] - pts[b].p[0], pts[a].p[1] - pts[b].p[1], pts[a].p[2] - pts[b].p[2]) < 1e-3) { const s = N[a].map((x, k) => x + N[b][k]); N[a] = s; N[b] = s.slice(); } }   // closed round
    pts.forEach((q, k) => { const l = hypot(...N[k]) || 1; this.v(q.p, N[k].map((x) => x / l), q.uv, q.c); });
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * W + i; this.tri(a, a + 1, a + W + 1); this.tri(a, a + W + 1, a + W); }
  }
  /** A flat outline (against the clock, its holes with it) at height z, looking up. */
  cap(ring, holes, z, col, scale = 5) {
    const V = (r) => r.map((p) => new THREE.Vector2(p[0], p[1]));
    let T; try { T = THREE.ShapeUtils.triangulateShape(V(ring), holes.map(V)); } catch { return; }
    const all = ring.concat(...holes); this._grow(all.length, T.length * 3);
    const base = this.n; for (const p of all) this.v([p[0], p[1], z], [0, 0, 1], [p[0] / scale, p[1] / scale], col);
    for (const [a, b, c] of T) { const A = all[a], B = all[b], D = all[c], up = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]) > 0; this.tri(base + a, base + (up ? b : c), base + (up ? c : b)); }
  }
  /** A box on a wall's frame F (at(s, z, d)): from s0 to s1, z0 to z1, d0 to d1 out of it; its back is left out. */
  box(at, s0, s1, z0, z1, d0, d1, col, uv = 0.3) {
    const q = (a, b, c, d, w, h) => this.quad(a, b, c, d, col, 0, 0, w * uv, h * uv), w = s1 - s0, h = z1 - z0, t = d1 - d0;
    q(at(s0, z0, d1), at(s1, z0, d1), at(s1, z1, d1), at(s0, z1, d1), w, h);
    q(at(s0, z1, d1), at(s1, z1, d1), at(s1, z1, d0), at(s0, z1, d0), w, t);
    q(at(s0, z0, d0), at(s1, z0, d0), at(s1, z0, d1), at(s0, z0, d1), w, t);
    q(at(s0, z0, d0), at(s0, z0, d1), at(s0, z1, d1), at(s0, z1, d0), t, h);
    q(at(s1, z0, d1), at(s1, z0, d0), at(s1, z1, d0), at(s1, z1, d1), t, h);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), a = (d, k) => new THREE.BufferAttribute(d.slice(0, this.n * k), k);
    g.setAttribute('position', a(this.P, 3)); g.setAttribute('normal', a(this.N, 3)); g.setAttribute('color', a(this.C, 3)); g.setAttribute('uv', a(this.U, 2));
    g.setIndex(new THREE.BufferAttribute(this.I.slice(0, this.m), 1));
    return g;
  }
}

const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }, tone = (c, k) => [min(0.95, c[0] * k), min(0.95, c[1] * k), min(0.95, c[2] * k)];
const PAINT = {   // aglay, the honey-coloured limestone of Abşeron, and what is painted like it
  stone: ['#d0bc99', '#c3ab84', '#d7c7a8', '#bea883', '#cbb58f', '#ded1b8', '#b9a177'].map(lin), old: ['#b9a37f', '#a99371', '#c4af8d', '#b19a75', '#cbbb9d'].map(lin),
  panel: ['#c0b9ab', '#b1aa9e', '#cac3b4', '#baae9a', '#aea89a'].map(lin), neo: ['#d0c2a3', '#c2b191', '#dad0bb', '#baa887', '#d0c7b6'].map(lin), glass: ['#8fa7b3', '#7f99a8', '#a3b5bb', '#6f8b9b'].map(lin),
};
// how each kind of house is made (m): floors, the bays, the windows, what is on them
const MAKE = {
  stone: { floor: 4.05, ground: 5, bay: 3.3, win: [1.3, 2.35], sill: 0.85, deep: 0.34, arch: 1, cornice: 0.62, course: 1, balcony: 0.34, frame: ['#ece7dc', '#5c4030'].map(lin) },
  old: { floor: 3.3, ground: 3.3, bay: 3.4, win: [1.0, 1.6], sill: 0.95, deep: 0.3, arch: 0.35, cornice: 0.28, course: 0, balcony: 0.2, wood: 1, frame: ['#4a3020', '#6a4a30'].map(lin) },
  panel: { floor: 3.0, ground: 3.2, bay: 3.2, win: [1.6, 1.45], sill: 0.85, deep: 0.16, arch: 0, cornice: 0.12, course: 0, balcony: 0.5, frame: ['#e4e2dc'].map(lin) },
  neo: { floor: 3.35, ground: 4.6, bay: 3.6, win: [1.9, 2.0], sill: 0.6, deep: 0.24, arch: 0.6, cornice: 0.5, course: 0.5, balcony: 0.42, frame: ['#ded8cc', '#6b5a48'].map(lin) },
};
const styleOf = (b, k) => (b.old && b.h < 16 ? 'old' : b.h > 62 ? (k < 0.3 ? 'glass' : 'neo') : b.h > 34 ? (k < 0.07 ? 'glass' : 'neo') : b.h > 21 ? (k < 0.45 ? 'panel' : 'neo') : k < 0.2 && b.h > 13 ? 'panel' : 'stone');

export function buildCity({ data, heights, place, night = false, ground, near, waves, plants, rail = true }) {
  const [ex, ey, ez] = data.places[place], group = new THREE.Group(), R = random(77), M = {}, mass = (k) => (M[k] ??= new Mass());
  const HALF = data.half, N = data.n, STEP = data.step, at = (p) => [p[0] - ex, p[1] - ey];
  const FLAT = 74, SOFT = 120, smooth = (a, b, x) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const raw = (x, y) => { const u = max(0, min(N - 1.001, (x + ex + HALF) / STEP)), v = max(0, min(N - 1.001, (HALF - y - ey) / STEP)), i = floor(u), j = floor(v), a = u - i, b = v - j, H = (q, p) => heights[p * N + q]; return (H(i, j) * (1 - a) + H(i + 1, j) * a) * (1 - b) + (H(i, j + 1) * (1 - a) + H(i + 1, j + 1) * a) * b; };
  const land = (x, y) => { const h = raw(x, y); if (h < 0) return h - ez; const d = hypot(x, y); return h - ez + (0 - (h - ez)) * (1 - smooth(FLAT, SOFT, d)); };   // from the tripod's foot, which stands on level ground
  const SEA = -ez;

  // ---- the ground, twice: near finely, far coarsely
  const field = (half, step, tex, hole = 0) => {
    const n = round((2 * half) / step), cx = hole ? -ex : 0, cy = hole ? -ey : 0, P = new Float32Array((n + 1) ** 2 * 3), U = new Float32Array((n + 1) ** 2 * 2), I = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const k = j * (n + 1) + i, x = cx - half + i * step, y = cy + half - j * step, h = land(x, y); P.set([x, y, h > SEA + 0.4 ? h : SEA - 9], k * 3); U.set([i / n, 1 - j / n], k * 2); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i, x = P[k * 3], y = P[k * 3 + 1]; if (hole && x > -hole && x + step < hole && y < hole && y - step > -hole) continue; I.push(k, k + n + 1, k + n + 2, k, k + n + 2, k + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.93, side: THREE.DoubleSide })); m.name = hole ? 'land far' : 'land near'; return m;
  };
  group.add(field(data.near, 4, near), field(HALF, STEP, ground, data.near - STEP));

  // ---- the sea, and the quay along it
  waves.repeat.set(560, 560);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), new THREE.MeshStandardMaterial({ color: new THREE.Color(0.012, 0.05, 0.058), roughness: 0.07, metalness: 0, normalMap: waves, normalScale: new THREE.Vector2(0.85, 0.85) }));
  sea.position.z = SEA; sea.name = 'sea'; group.add(sea);
  const quay = mass('stone'), pale = lin('#b9ae9a'), post = lin('#cfc8ba'), coast = data.coast.map(at);
  for (let i = 0; i + 1 < coast.length; i++) {
    const a = coast[i], b = coast[i + 1], L = hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.05) continue;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], out = [u[1], -u[0]], mid = hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), inside = max(abs2(a[0] + ex), abs2(a[1] + ey)) < HALF - 30;
    const F = (s, z, d) => [a[0] + u[0] * s + out[0] * d, a[1] + u[1] * s + out[1] * d, z], top = inside ? SEA + 1.78 : SEA + 9 + 7 * R();
    quay.box(F, 0, L, SEA - 2, top, inside ? -9 : -60, 0.4, pale, 0.21);
    if (inside && mid < 900 && rail) { quay.box(F, 0, L, top + 0.86, top + 1.02, -0.5, -0.2, post, 0.2); quay.box(F, 0, L, top, top + 0.16, -0.5, -0.2, post, 0.2); if (mid < 420) for (let s = 0.2; s < L; s += 0.42) quay.box(F, s, s + 0.17, top + 0.16, top + 0.86, -0.43, -0.27, post, 0.2); for (let s = 0; s < L; s += 6) quay.box(F, s, min(L, s + 0.42), top, top + 1.2, -0.58, -0.12, post, 0.2); }
  }
  for (const [r, w, closed] of data.piers) {
    const p = r.map(at); if (closed) { const a = p.slice(0, -1); mass('stone').cap(ccw(a), [], SEA + 1.4, pale); continue; }
    for (let i = 0; i + 1 < p.length; i++) { const L = hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) || 1, u = [(p[i + 1][0] - p[i][0]) / L, (p[i + 1][1] - p[i][1]) / L]; quay.box((s, z, d) => [p[i][0] + u[0] * s + u[1] * d, p[i][1] + u[1] * s - u[0] * d, z], 0, L, SEA - 2, SEA + 1.5, -w / 2, w / 2, pale, 0.21); }
  }

  // ---- the houses
  const far = (style, a, b, z0, z1, col, k) => {   // a wall with its picture
    const L = hypot(b[0] - a[0], b[1] - a[1]), S = MAKE[style], bays = style === 'glass' ? max(1, round(L / 1.5)) : max(1, round(L / S.bay)), floors = style === 'glass' ? (z1 - z0) / 3.7 : max(1, round((z1 - z0) / S.floor)), per = style === 'glass' ? 4 : 8, o = floor(k * 8) / 8, q = floor(k * 57) % per / per;
    mass(style === 'glass' ? 'glass' : 'far ' + style).quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1], col, o, q, o + bays / 8, q + floors / per);
  };
  let built = 0;
  for (const [i, b] of data.buildings.entries()) {
    if (b.is && LANDMARKS[b.is]) continue;
    const r = b.r.map(at), c = [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length], d = hypot(...c), k = R(), k2 = R();
    if (d < 58 || (d < 135 && b.h < 13)) continue;   // kiosks round the tripod: the place is for the model
    const z0 = min(b.z - ez, land(...c)) - 1.2, z1 = (b.z + b.top) / 2 - ez + b.h, style = styleOf(b, k), col = tone(PAINT[style][floor(k2 * PAINT[style].length)], 0.9 + 0.16 * R()), detail = d < 640 && style !== 'glass' && b.a > 30;
    if (detail) built++;
    for (const [ring, solid] of [[r, true], ...(b.holes || []).map((h) => [ccw(h.map(at)).reverse(), false])]) for (let j = 0; j < ring.length; j++) {
      const p = ring[j], q = ring[(j + 1) % ring.length], L = hypot(q[0] - p[0], q[1] - p[1]), n = [(q[1] - p[1]) / L, -(q[0] - p[0]) / L], sees = -(p[0] + q[0]) / 2 * n[0] - (p[1] + q[1]) / 2 * n[1] > 0;
      if (detail && solid && sees && L > 2.4) wall(style, p, q, z0, z1, land(...c), col, d); else far(style, p, q, z0, z1, col, k2);
    }
    const lid = style === 'old' || b.h < 9 ? 0 : 0.9;
    mass('stone').cap(r, (b.holes || []).map((h) => h.map(at)), z1 - lid, tone(lin(k2 < 0.3 ? '#8a5a48' : '#8f897e'), 0.9));
    if (b.h > 14 && b.a > 160 && d > 100) for (let q = 0; q < 1 + floor(k * 3); q++) { const s = 2 + R() * 3, f = (u, v, w) => [c[0] + (q - 1) * 5 + u, c[1] + (R() * 0) + (q % 2) * 4 - v, w]; mass('stone').box((s0, z, dd) => f(s0, -dd, z), -s / 2, s / 2, z1 - 1, z1 + 1.4 + k * 2, -s / 2, s / 2, tone(col, 0.92)); }
  }

  /** A wall with everything on it: p → q with its outside to the right of the way. */
  function wall(style, p, q, base, top, foot, col, dist) {
    const S = MAKE[style], L = hypot(q[0] - p[0], q[1] - p[1]), u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [u[1], -u[0]], W = mass('stone'), F = (s, z, d = 0) => [p[0] + u[0] * s + n[0] * d, p[1] + u[1] * s + n[1] * d, z];
    const face = (s0, s1, z0, z1) => { if (s1 - s0 > 0.01 && z1 - z0 > 0.01) W.quad(F(s0, z0), F(s1, z0), F(s1, z1), F(s0, z1), col, s0 / 4.8, z0 / 4.8, s1 / 4.8, z1 / 4.8); };
    const z00 = max(base, foot - 0.3), H = top - z00, up = max(0, round((H - S.ground - 0.9) / S.floor)), g0 = up ? S.ground * (H - 0.9) / (S.ground + up * S.floor) : H - 0.5, fh = up ? (H - 0.9 - g0) / up : 0, bays = floor((L - 0.7) / S.bay), side = (L - bays * S.bay) / 2, pick = random(floor(p[0] * 7 + q[1] * 13) + 9999), frame = S.frame[floor(pick() * S.frame.length)], paleCol = tone(col, 1.1), column = floor(pick() * 3), fancy = dist < 420;
    face(0, L, base, z00);
    for (let f = 0; f <= up; f++) {
      const z0 = z00 + (f ? g0 + (f - 1) * fh : 0), z1 = f ? z0 + fh : z00 + g0, h1 = z1 - z0, arch = f === 0 && S.arch > 0 && pick() < S.arch && h1 > 3.6 && bays > 1, w = min(arch ? 2.0 : S.win[0], S.bay - 0.9), sill = arch ? 0.15 : f === 0 ? min(1.1, h1 * 0.26) : h1 * (S.sill / S.floor), hh = min(h1 - sill - 0.45, arch ? 3.2 : S.win[1] * (h1 / (f ? S.floor : S.ground)) * (f ? 1 : 1.15)), zs = z0 + sill, zt = zs + hh, deep = S.deep;
      if (!bays || hh < 0.7) { face(0, L, z0, z1); continue; }
      face(0, L, z0, zs);
      face(0, L, zt, z1);
      face(0, side + (S.bay - w) / 2, zs, zt);
      for (let i = 0; i < bays; i++) {
        const s0 = side + i * S.bay + (S.bay - w) / 2, s1 = s0 + w, next = i + 1 < bays ? s0 + S.bay : L, blank = style === 'old' && pick() < 0.25;
        face(s1, next, zs, zt);
        if (blank) { face(s0, s1, zs, zt); continue; }
        const dark = tone(col, 0.86), spring = arch ? zt - w / 2 : zt;
        W.quad(F(s0, zs, 0), F(s0, zs, -deep), F(s0, spring, -deep), F(s0, spring, 0), dark); W.quad(F(s1, zs, -deep), F(s1, zs, 0), F(s1, spring, 0), F(s1, spring, -deep), dark);
        W.quad(F(s0, zs, 0), F(s1, zs, 0), F(s1, zs, -deep), F(s0, zs, -deep), dark);
        if (!arch) W.quad(F(s0, zt, -deep), F(s1, zt, -deep), F(s1, zt, 0), F(s0, zt, 0), dark);
        else for (let k = 0, K = 8; k < K; k++) {   // a round head: the wall above it, and its underside
          const a0 = PI * (1 - k / K), a1 = PI * (1 - (k + 1) / K), m = (s0 + s1) / 2, x0 = m + cos(a0) * w / 2, x1 = m + cos(a1) * w / 2, y0 = spring + sin(a0) * w / 2, y1 = spring + sin(a1) * w / 2;
          W.quad(F(x0, y0), F(x1, y1), F(x1, zt), F(x0, zt), col, x0 / 4.8, y0 / 4.8, x1 / 4.8, zt / 4.8);
          W.quad(F(x0, y0, -deep), F(x1, y1, -deep), F(x1, y1, 0), F(x0, y0, 0), dark);
        }
        const lit = night && pick() < (f ? 0.34 : 0.6), v = 0.5 + pick() * 0.7, curtainy = pick() < 0.28, lean = (pick() - 0.5) * 0.03, nn = [n[0] + u[0] * lean, n[1] + u[1] * lean, (pick() - 0.5) * 0.03];
        mass(lit ? ['lit a', 'lit b', 'lit c'][floor(pick() * 3)] : 'pane').quad(F(s0, zs, -deep), F(s1, zs, -deep), F(s1, zt, -deep), F(s0, zt, -deep), curtainy ? [0.3 * v, 0.28 * v, 0.24 * v] : [0.075 * v, 0.09 * v, 0.1 * v], 0, 0, 1, 1, nn);
        const B = mass('paint'), t = 0.075, fr = (a, b, y, z) => B.quad(F(a, y, -deep + 0.05), F(b, y, -deep + 0.05), F(b, z, -deep + 0.05), F(a, z, -deep + 0.05), frame);
        fr(s0, s0 + t, zs, spring); fr(s1 - t, s1, zs, spring); fr((s0 + s1 - t) / 2, (s0 + s1 + t) / 2, zs, zt); fr(s0, s1, zs, zs + t); fr(s0, s1, zs + (zt - zs) * 0.68, zs + (zt - zs) * 0.68 + t);
        if (!arch) { W.box(F, s0 - 0.12, s1 + 0.12, zs - 0.13, zs, 0, 0.14, paleCol); if (style !== 'panel') { W.box(F, s0 - 0.2, s1 + 0.2, zt + 0.08, zt + 0.26, 0, style === 'old' ? 0.07 : 0.17, paleCol); if (fancy && style === 'stone') { W.box(F, s0 - 0.17, s0, zs, zt + 0.08, 0, 0.07, paleCol); W.box(F, s1, s1 + 0.17, zs, zt + 0.08, 0, 0.07, paleCol); } } }
        else if (fancy) W.box(F, (s0 + s1) / 2 - 0.17, (s0 + s1) / 2 + 0.17, zt - 0.05, zt + 0.42, 0, 0.16, paleCol);
        if (style === 'panel' && pick() < 0.25) mass('paint').box(F, s1 + 0.12, s1 + 0.92, zs + 0.1, zs + 0.72, 0, 0.32, lin('#dedcd6'));
        // balconies: in columns, as they are; in the old town of wood, closed
        if (f && (i + column) % 3 === 0 && S.balcony > 0 && random(floor(p[0] + 31 * q[1]) + 5)() < S.balcony * 1.6) {
          const b0 = s0 - 0.42, b1 = s1 + 0.42, bz = z0 + 0.04, out = S.wood ? 1.0 : 1.05;
          if (S.wood) { const Q = mass('paint'), wood = tone(lin('#6a452b'), 0.7 + pick() * 0.8); Q.box(F, b0, b1, bz, bz + 0.18, 0, out, wood); Q.box(F, b0, b1, bz + 0.18, bz + 1.0, 0, out - 0.05, wood); Q.box(F, b0 - 0.1, b1 + 0.1, z1 - 0.32, z1 - 0.18, 0, out + 0.15, wood); mass('pane').box(F, b0 + 0.04, b1 - 0.04, bz + 1.0, z1 - 0.32, 0, out - 0.12, [0.09, 0.09, 0.08]); for (let s = b0; s <= b1 + 0.01; s += (b1 - b0) / 5) Q.box(F, s - 0.04, s + 0.04, bz + 1.0, z1 - 0.32, 0, out - 0.05, wood); Q.box(F, b0, b1, bz + 1.75, bz + 1.82, 0, out - 0.05, wood); }
          else {
            W.box(F, b0, b1, bz - 0.2, bz, 0, out, paleCol); for (const s of [b0 + 0.15, b1 - 0.4]) W.box(F, s, s + 0.25, bz - 0.62, bz - 0.2, 0, out * 0.6, paleCol);
            if (style === 'neo') { mass('pane').box(F, b0 + 0.03, b1 - 0.03, bz + 0.05, bz + 1.0, out - 0.08, out - 0.05, [0.2, 0.24, 0.25]); mass('paint').box(F, b0, b1, bz + 1.0, bz + 1.06, out - 0.1, out, lin('#5a5a58')); }
            else if (style === 'panel') W.box(F, b0, b1, bz, bz + 1.0, out - 0.08, out, tone(col, 0.92 + pick() * 0.25));
            else if (fancy) { const iron = pick() < 0.5, Q = iron ? mass('paint') : W, cc = iron ? [0.03, 0.03, 0.032] : paleCol, t2 = iron ? 0.03 : 0.11, step = iron ? 0.14 : 0.26; Q.box(F, b0, b1, bz + 0.92, bz + 1.0, out - 0.14, out, cc); for (let s = b0 + 0.05; s < b1 - 0.03; s += step) Q.box(F, s, s + t2, bz, bz + 0.92, out - 0.1, out - 0.1 + t2, cc); for (let e = 0.1; e < out - 0.1; e += step) for (const s of [b0, b1 - t2]) Q.box(F, s, s + t2, bz, bz + 0.92, e, e + t2, cc); for (const s of [b0, b1 - 0.1]) Q.box(F, s, s + 0.1, bz + 0.92, bz + 1.0, 0, out, cc); }
            else W.box(F, b0, b1, bz, bz + 0.95, out - 0.12, out, tone(col, 0.8));
          }
        }
      }
      if (f && S.course && (f === 1 || style === 'stone')) W.box(F, 0, L, z0 - 0.14, z0 + 0.12, 0, f === 1 ? 0.24 : 0.12, paleCol);
      if (arch && fancy) for (let y = z0 + 0.5; y < zs + hh * 0.5; y += 0.62) W.box(F, 0, side + (S.bay - w) / 2 - 0.14, y, y + 0.5, 0, 0.06, paleCol);
    }
    face(0, L, z00 + (up ? g0 + up * fh : g0), top);
    if (S.cornice > 0.2) { const c = S.cornice, zt = top - 0.62; W.box(F, -c * 0.6, L + c * 0.6, zt, zt + 0.16, 0, c * 0.45, paleCol); W.box(F, -c, L + c, zt + 0.16, zt + 0.36, 0, c, paleCol); if (fancy && style === 'stone') for (let s = 0.2; s < L - 0.2; s += 0.55) W.box(F, s, s + 0.24, zt - 0.2, zt, 0, c * 0.4, paleCol); W.box(F, 0, L, top - 0.08, top + 0.04, -0.3, 0.1, paleCol); }
  }

  // ---- the known ones
  const kit = { mass, at, land, lin, tone, R, SEA, night, ez, origin: [ex, ey] };
  for (const b of data.buildings) if (b.is && LANDMARKS[b.is]) LANDMARKS[b.is](kit, { ...b, r: b.r.map(at), z: b.z - ez, top: b.top - ez });
  tvTower(kit, [...at(data.tv), data.tv[2] - ez]);
  wheel(kit, [297 - ex, -1035 - ey]);
  cityWall(data.wall.map(at));

  /** The fortress wall of İçərişəhər: courses of stone, merlons, a round tower at each second corner. */
  function cityWall(w) {
    const S = mass('stone'), c = lin('#aa9878'), n = w.length;
    for (let i = 0; i + 1 < n; i++) {
      const a = w[i], b = w[i + 1], L = hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.6 || a[0] + ex > 215 && a[1] + ey < 190) continue;   // toward the sea it is gone since 1884
      const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], F = (s, z, d) => [a[0] + u[0] * s + u[1] * d, a[1] + u[1] * s - u[0] * d, z], z = min(land(...a), land(...b)) - 1, T = z + 9.4;
      for (const k of [1, -1]) { const G = (s, y, d) => (k > 0 ? F(s, y, d) : F(L - s, y, -d)); S.box(G, 0, L, z, T, 0, 1.3, c, 0.21); for (let s = 0.4; s < L - 0.9; s += 1.9) S.box(G, s, s + 1.05, T, T + 1.15, 0.7, 1.3, c, 0.21); }
      if (i % 2 === 0 && L > 8) { const h = T + 1.2; S.sheet(14, 1, (p, q) => ({ p: [a[0] + cos(p * 2 * PI) * 3.4, a[1] + sin(p * 2 * PI) * 3.4, q ? h : z], uv: [p * 4.4, (q ? h : z) / 4.8], c })); S.cap(Array.from({ length: 14 }, (_, k) => [a[0] + cos(k / 7 * PI) * 3.4, a[1] + sin(k / 7 * PI) * 3.4]), [], h - 0.8, c); }
    }
  }

  // ---- lamps and cars along the streets
  const iron = [0.045, 0.05, 0.05];
  for (const [x0, y0] of data.lamps) {
    const [x, y] = at([x0, y0]), d = hypot(x, y); if (d < 82 || d > (night ? 1500 : 620) || raw(x, y) < 1) continue;
    const z = land(x, y), h = 7.2, post = (w, a, b) => mass('paint').box((s, q, e) => [x + s, y - e, q], -w, w, a, b, -w, w, iron);
    if (d < 620) { post(0.09, z, z + h); post(0.17, z, z + 0.9); post(0.24, z + h + 0.02, z + h + 0.1); }
    mass(night ? 'lamp' : 'paint').box((s, q, e) => [x + s, y - e, q], -0.2, 0.2, z + h - 0.38, z + h + 0.02, -0.2, 0.2, [0.75, 0.75, 0.72]);
  }

  const COLOURS = ['#d9d9d6', '#e8e8e6', '#1b1c1e', '#2a2d31', '#8d9196', '#b9bcbf', '#5a1a1a', '#1d2f4a', '#6a5e4a'].map(lin);
  for (const [x0, y0, a, z1] of data.cars) {
    const [x, y] = at([x0, y0]), d = hypot(x, y); if (d < 80 || d > 900) continue;
    const z = max(land(x, y), z1 - ez) + 0.02, u = [cos(a), sin(a)], F = (s, q, e) => [x + u[0] * s + u[1] * e, y + u[1] * s - u[0] * e, z + q], col = COLOURS[floor(R() * COLOURS.length)], tall = R() < 0.35 ? 0.22 : 0, B = mass('car'), G = mass('pane'), k = 0.9 + 0.1 * R();
    const low = [[-2.2, 0.32], [-2.24, 0.62], [-2.12, 0.92 + tall], [-1.5, 0.98 + tall], [0.95, 0.96 + tall], [1.9, 0.82 + tall * 0.8], [2.2, 0.66], [2.24, 0.34]], cab = [[-1.75, 0.96 + tall], [-1.25, 1.42 + tall * 1.6], [0.1, 1.46 + tall * 1.6], [1.0, 0.95 + tall]];
    const hull = (m, pts, w0, w1, c, top) => { for (const e of [-1, 1]) for (let i = 0; i + 1 < pts.length; i++) { const [s0, q0] = pts[i], [s1, q1] = pts[i + 1], b = pts[0][1], ww = (q) => (q > b + 0.3 ? w1 : w0), A = F(s0, b, e * w0), D = F(s1, b, e * w0), C = F(s1, q1, e * ww(q1)), E = F(s0, q0, e * ww(q0)); if (e > 0) m.quad(A, D, C, E, c); else m.quad(D, A, E, C, c); } for (let i = 0; i + 1 < pts.length; i++) { const [s0, q0] = pts[i], [s1, q1] = pts[i + 1], b = pts[0][1], ww = (q) => (q > b + 0.3 ? w1 : w0); m.quad(F(s0, q0, ww(q0)), F(s1, q1, ww(q1)), F(s1, q1, -ww(q1)), F(s0, q0, -ww(q0)), top && i === 1 ? top : c); } };
    hull(B, low, 0.89 * k, 0.86 * k, col); hull(G, cab, 0.84 * k, 0.66 * k, [0.05, 0.055, 0.06], col);
    for (const s of [-1.38, 1.36]) for (const e of [-1, 1]) for (let i = 0; i < 10; i++) { const w = (j) => [s + cos((j / 10) * 2 * PI) * 0.33, 0.33 + sin((j / 10) * 2 * PI) * 0.33], [a0, b0] = w(i), [a1, b1] = w(i + 1), o = e * 0.91; mass('paint').quad(...(e > 0 ? [F(s, 0.33, o), F(a0, b0, o), F(a1, b1, o), F(a1, b1, o)] : [F(s, 0.33, o), F(a1, b1, o), F(a0, b0, o), F(a0, b0, o)]), [0.018, 0.018, 0.018], 0, 0, 1, 1, [u[1] * e, -u[0] * e, 0]); }
    if (night) { for (const e of [-0.6, 0.6]) { mass('lamp white').quad(F(2.26, 0.56, e - 0.16), F(2.26, 0.56, e + 0.16), F(2.26, 0.7, e + 0.16), F(2.26, 0.7, e - 0.16), [1, 1, 1], 0, 0, 1, 1, [u[0], u[1], 0]); mass('lamp red').quad(F(-2.26, 0.66, e + 0.16), F(-2.26, 0.66, e - 0.16), F(-2.26, 0.8, e - 0.16), F(-2.26, 0.8, e + 0.16), [1, 1, 1], 0, 0, 1, 1, [-u[0], -u[1], 0]); } }
  }

  // ---- what the materials are
  const plainMat = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), lime = limestone();
  const skins = Object.fromEntries(['stone', 'old', 'panel', 'neo'].map((k, i) => [k, facade(k, 5 + i)])), pane = curtain(), glow = (hex, k) => ({ emissive: new THREE.Color(hex), emissiveIntensity: k });
  const mats = {
    stone: () => plainMat({ map: lime, roughness: 0.9 }), paint: () => plainMat({ roughness: 0.6 }), pane: () => plainMat({ roughness: 0.05, metalness: 0.42 }), metal: () => plainMat({ roughness: 0.35, metalness: 0.6 }), white: () => plainMat({ roughness: 0.4 }), car: () => plainMat({ roughness: 0.22, metalness: 0.15 }), 'lamp white': () => plainMat(glow('#fff2dc', 6)), 'lamp red': () => plainMat(glow('#ff2a18', 2.5)),
    glass: () => plainMat({ map: pane.map, roughnessMap: pane.rough, roughness: 0.7, metalness: 0.78, normalMap: pane.normal, ...(night ? { emissiveMap: pane.lit, ...glow('#ffffff', 0.05) } : {}) }),
    carpet: () => plainMat({ map: carpet(), roughness: 0.75 }), fire: () => plainMat({ roughness: 0.3, metalness: 0.4, emissiveMap: fire(), ...glow('#ffffff', 0.6) }),
    'lit a': () => plainMat(glow('#ffb765', 0.2)), 'lit b': () => plainMat(glow('#ffd49a', 0.26)), 'lit c': () => plainMat(glow('#fff0da', 0.14)), lamp: () => plainMat(glow('#ffd9a4', 4)),
  };
  for (const k in skins) mats['far ' + k] = () => plainMat({ map: skins[k].map, roughnessMap: skins[k].rough, roughness: 1, metalness: 0, ...(night ? { emissiveMap: skins[k].lit, ...glow('#ffffff', 0.17) } : {}) });
  let tris = 0;
  for (const [k, m] of Object.entries(M)) { const mesh = new THREE.Mesh(m.geometry(), mats[k]()); mesh.name = k; tris += m.m / 3; group.add(mesh); }

  // ---- trees: each kind once, set many times
  const spots = new Map(), box = new THREE.Matrix4(), to = data.places[place], face = { bulvar: [[-640, -460], [272, 239]], icheri: [[272, 239], [-640, -460]], buxta: [[-640, -460], [-480, -1360]] }[place].map((p) => Math.atan2(p[1] - to[1], p[0] - to[0]));
  const set = (key, x, y, s, high = 1) => { box.makeRotationZ(R() * 6.28).scale(new THREE.Vector3(s, s, s * high * (0.9 + 0.2 * R()))).setPosition(x, y, land(x, y) - 0.05); (spots.get(key) || spots.set(key, []).get(key)).push(box.clone()); };
  for (const [x0, y0, kind, size] of data.trees) {
    const [x, y] = at([x0, y0]), d = hypot(x, y); if (d < 78) continue;
    if (d < 330) for (let i = 0; i < 2; i++) { const a = R() * 6.28, q = 1.5 + R() * 4.5; set(`4 ${d < 170 ? 'near' : 'far'} ${floor(R() * 2)}`, x + cos(a) * q, y + sin(a) * q, 0.7 + R() * 0.8); }   // shrubs at their feet
    const a = Math.atan2(y, x), open = face.some((f) => Math.abs(((a - f + 3 * PI) % (2 * PI)) - PI) < 0.16) && d < 420, s = size * (open ? 0.42 : 1), K = plants[kind], list = d < 260 ? K.near : K.far, key = `${kind} ${d < 260 ? 'near' : 'far'} ${floor(R() * list.length)}`;
    set(key, x, y, s);
  }
  let trees = 0;
  for (const [key, list] of spots) { const [kind, near2, i] = key.split(' '), m = new THREE.InstancedMesh(plants[kind][near2][i], plants.mat, list.length); list.forEach((q, j) => m.setMatrixAt(j, q)); m.name = 'trees'; m.frustumCulled = false; trees += list.length; group.add(m); }
  group.userData = { tris, trees, built, sea: SEA };
  return group;
}
const abs2 = Math.abs;
export function ccw(r) { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a < 0 ? r.slice().reverse() : r; }
