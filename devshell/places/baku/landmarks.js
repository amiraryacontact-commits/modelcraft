// SPDX-License-Identifier: Apache-2.0
/**
 * landmarks.js — the buildings everyone knows Baku by, each made on its own outline from the map: (kit, b) where b.r is the outline
 * (metres from the tripod, against the clock), b.z / b.top the ground's lowest and highest under it, b.h its height.
 */
const { PI, cos, sin, hypot, min, max, floor, abs, round, sqrt } = Math, mix = (a, b, t) => a + (b - a) * t;
const middle = (r) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];

/** An outline as n points at even steps, round its corners. */
function even(r, n, soft = 2) {
  const L = [0]; for (let i = 0; i < r.length; i++) L.push(L[i] + hypot(r[(i + 1) % r.length][0] - r[i][0], r[(i + 1) % r.length][1] - r[i][1]));
  const T = L[r.length]; let q = Array.from({ length: n }, (_, k) => { const s = (k / n) * T; let i = 0; while (L[i + 1] < s) i++; const t = (s - L[i]) / (L[i + 1] - L[i]), a = r[i], b = r[(i + 1) % r.length]; return [mix(a[0], b[0], t), mix(a[1], b[1], t)]; });
  for (let k = 0; k < soft; k++) q = q.map((p, i) => { const a = q[(i + n - 1) % n], b = q[(i + 1) % n]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
  return Object.assign(q, { long: T });
}

export const LANDMARKS = {
  /** Alov Qüllələri: a lens of glass with a flatter side toward the middle of the three, full to a third of its height, then drawn in to a point over that side. */
  flame({ mass, tone, lin, night, origin }, { r, z, top, h }) {
    const n = 72, q = even(r, n, 3), c = middle(q), hub = [-642 - origin[0], -452 - origin[1]], to = [hub[0] - c[0], hub[1] - c[1]], l = hypot(...to), dir = [to[0] / l, to[1] / l], half = max(...q.map((p) => (p[0] - c[0]) * dir[0] + (p[1] - c[1]) * dir[1])), tip = [c[0] + dir[0] * half * 0.62, c[1] + dir[1] * half * 0.62];
    const z0 = z - 2, H = top - z0 + h, V = 72, blue = tone(lin('#93a9b6'), 0.95);
    const at = (t) => { const k = max(0, (t - 0.22) / 0.78), s = t < 0.22 ? 1 + 0.06 * sin((t / 0.22) * PI / 2) : 1.06 * (1 - k ** 2.5) ** 0.86, m = k ** 2.1; return { s: max(0.004, s), m }; };
    const point = (u, t) => { const { s, m } = at(t), p = q[round(u * n) % n], thin = 1 - 0.32 * m; let x = (p[0] - c[0]) * s, y = (p[1] - c[1]) * s; const along = -x * dir[1] + y * dir[0], out = x * dir[0] + y * dir[1]; x = dir[0] * out * thin - dir[1] * along; y = dir[1] * out * thin + dir[0] * along; return [c[0] + x + (tip[0] - c[0]) * m, c[1] + y + (tip[1] - c[1]) * m, z0 + H * t]; };
    const put = (k) => mass(k).sheet(n, V, (u, v) => { const t = 1 - (1 - v) ** 1.18; return { p: point(u, t), uv: night && k === 'fire' ? [u, t] : [(u * q.long) / 12, (H * t) / 14.8], c: blue }; });
    put(night ? 'fire' : 'glass');
    // the dark bands of its floors and the pale edge its glass ends in
    if (!night) for (let i = 1; i < 34; i += 1) { const t = i / 35, w = 0.22; mass('metal').sheet(n, 1, (u, v) => { const p = point(u, t), a = point(u, t + 0.0016), o = [p[0] - c[0], p[1] - c[1]], e = hypot(...o) || 1; return { p: [p[0] + (o[0] / e) * w, p[1] + (o[1] / e) * w, v ? a[2] + 0.28 : p[2]], uv: [u, v], c: [0.2, 0.235, 0.26] }; }); }
  },

  /** Qız Qalası: a round tower of grey-gold stone, 16.5 m across, plain below, ribbed above, with a long solid spur toward the sea. */
  maiden({ mass, lin, tone, R }, { r, z, top, h }) {
    const S = mass('stone'), n = 96, q = even(r, n, 0), c = middle(r.filter((p) => p[0] < min(...r.map((k) => k[0])) + 17)), z0 = z - 1, z1 = max(top, z) + h, base = lin('#a89a80'), step = 0.36, rows = round((z1 - z0) / step);
    for (let j = 0; j < rows; j++) {   // course by course, every second one of the upper part standing out
      const a = z0 + j * step, up = a - z0 > 14.5, out = up ? (j % 2 ? 0.13 : 0) : 0.03 * (j % 2), col = tone(base, (up ? (j % 2 ? 1.06 : 0.9) : 0.97) * (0.93 + 0.14 * R())), p = (i, e) => { const o = q[i % n], d = [o[0] - c[0], o[1] - c[1]], l = hypot(...d) || 1; return [o[0] + (d[0] / l) * e, o[1] + (d[1] / l) * e]; };
      for (let i = 0; i < n; i++) { const A = p(i, out), B = p(i + 1, out), t = 0.94 + 0.12 * R(), u = (i / n) * 14; S.quad([...A, a], [...B, a], [...B, a + step], [...A, a + step], tone(col, t), u, a / 4.8, u + 0.146, (a + step) / 4.8); if (out > 0.1) { const A0 = p(i, 0), B0 = p(i + 1, 0); S.quad([...A, a + step], [...B, a + step], [...B0, a + step], [...A0, a + step], col); S.quad([...A0, a], [...B0, a], [...B, a], [...A, a], tone(col, 0.8)); } }
    }
    S.cap(q, [], z1 - 0.9, tone(base, 0.95));
    for (const [a, y] of [[-0.9, 7], [-0.9, 12], [-1.25, 17], [-0.75, 21.5], [2.4, 9], [-2.1, 15], [3.6, 19]]) { const d = [cos(a), sin(a)], e = 8.55, F = (s, w, o) => [c[0] + d[0] * (e + o) - d[1] * s, c[1] + d[1] * (e + o) + d[0] * s, w]; mass('paint').quad(F(-0.32, z0 + y, 0), F(0.32, z0 + y, 0), F(0.32, z0 + y + 1.5, 0), F(-0.32, z0 + y + 1.5, 0), [0.012, 0.01, 0.008]); }
  },

  /** Crescent Hotel: a half moon standing on its horns in the sea. */
  crescent({ mass, lin, tone, SEA }, { r, h }) {
    const [a, b, , d] = r, L = (p, q) => hypot(q[0] - p[0], q[1] - p[1]), long = L(a, b) > L(a, d) ? [a, b, L(a, b), L(a, d)] : [a, d, L(a, d), L(a, b)], c = middle(r), u = [(long[1][0] - long[0][0]) / long[2], (long[1][1] - long[0][1]) / long[2]], w = [-u[1], u[0]], half = long[2] / 2, deep = long[3] / 2, n = 60, z0 = SEA + 3;
    const outer = (t) => [cos(PI * (1 - t)) * half, sin(PI * t) ** 0.86 * h], inner = (t) => [cos(PI * (1 - t)) * (half - 25), sin(PI * t) ** 0.95 * (h - 62)], P = ([s, z], e) => [c[0] + u[0] * s + w[0] * e, c[1] + u[1] * s + w[1] * e, z0 + z], col = tone(lin('#a0b0b6'), 0.95), G = mass('glass');
    for (const e of [1, -1]) G.sheet(n, 8, (t, v) => { const o = outer(t), i = inner(t), p = [mix(i[0], o[0], v), mix(i[1], o[1], v)]; return { p: P(p, e * deep * -1 * (0.72 + 0.28 * sin(PI * v))), uv: [p[0] / 12, p[1] / 14.8], c: col }; });
    mass('white').sheet(n, 1, (t, v) => ({ p: P(outer(t), v ? deep * 0.72 : -deep * 0.72), uv: [t, v], c: [0.62, 0.65, 0.66] })); mass('white').sheet(n, 1, (t, v) => ({ p: P(inner(1 - t), v ? deep * 0.72 : -deep * 0.72), uv: [t, v], c: [0.5, 0.53, 0.54] }));
    mass('stone').box((s, z, e) => P([s, z - z0], -e), -half - 8, half + 8, SEA - 2, SEA + 5, -deep - 8, deep + 8, lin('#b9b2a4'), 0.2);
  },

  /** Hökumət Evi: three wings round a court open to the sea, of limestone, with arcades and high square towers in tiers. */
  house({ mass, lin, tone }, { r, z, h }) {
    const S = mass('far stone'), M = mass('stone'), col = lin('#c9b48f'), z0 = z - 1, z1 = z0 + 33;
    for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], L = hypot(b[0] - a[0], b[1] - a[1]), bays = max(1, round(L / 4)); S.quad([...a, z0], [...b, z0], [...b, z1], [...a, z1], col, 0, 0, bays / 8, 1); const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; M.box((s, y, e) => [a[0] + u[0] * s + u[1] * e, a[1] + u[1] * s - u[0] * e, y], -1, L + 1, z1 - 1.2, z1, 0, 1.1, tone(col, 1.1), 0.2); }
    M.cap(r, [], z1 - 0.2, tone(col, 0.7));
    const xs = r.map((p) => p), ends = [[1643, 1080], [1623, 1071], [1549, 1040], [1567, 1048], [1599, 1131], [1541, 1106], [1571, 1118]], o = middle(r), m = [1583, 1092];
    void xs;
    for (const [i, [x, y]] of ends.entries()) { const p = [o[0] + (x - m[0]) * 0.94, o[1] + (y - m[1]) * 0.94]; for (const [w, a, b] of [[7.5, z0, z1 + 7], [6, z1 + 7, z1 + 13], [4, z1 + 13, z1 + (i === 6 ? 24 : 18)]]) { const k = 0.41; const F = (s, q, e) => [p[0] + cos(k) * s + sin(k) * e, p[1] + sin(k) * s - cos(k) * e, q]; M.box(F, -w, w, a, b, -w, w, col, 0.21); for (const g of [F, (s, q, e) => F(e, q, -s), (s, q, e) => F(-e, q, s), (s, q, e) => F(-s, q, -e)]) for (let s = -w + 1.4; s < w - 1.3; s += 2.6) mass('pane').quad(g(s, max(a, z1) + 1.2, w + 0.05), g(s + 1.2, max(a, z1) + 1.2, w + 0.05), g(s + 1.2, b - 1.2, w + 0.05), g(s, b - 1.2, w + 0.05), [0.06, 0.07, 0.07]); } }
  },

  /** Azərbaycan Xalçası Muzeyi: a carpet half unrolled: a long roll over a base of glass, its loose end lying to the side. */
  carpet({ mass, lin, tone }, { r, z }) {
    // the long axis of the roll, west to east along the northern side
    const a = r.reduce((q, p) => (p[0] < q[0] ? p : q)), b = r.reduce((q, p) => (p[0] > q[0] ? p : q)), c = middle(r), l = hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], v = [-u[1], u[0]], half = 55, P = (s, e, y) => [c[0] + u[0] * s + v[0] * e, c[1] + u[1] * s + v[1] * e, y], z0 = z - 0.5, rad = 11.5, mid = z0 + 13.2, C = mass('carpet'), gold = [1.25, 1.18, 1.05];
    const spiral = (t) => { const w = -PI * 0.62 + t * PI * 2.25, q = rad - 1.3 * t; return [cos(w) * q * 1.12, mid + sin(w) * q]; };
    C.sheet(1, 60, (s, t) => { const [e, y] = spiral(1 - t); return { p: P(mix(-half, half, s), e, y), uv: [s * 4.2, t * 2.2], c: gold }; });
    C.sheet(1, 60, (s, t) => { const [e, y] = spiral(t), k = (rad - 0.7) / rad; return { p: P(mix(-half, half, s), e * k, mid + (y - mid) * k), uv: [s * 4.2, t * 2.2], c: tone(gold, 0.55) }; });
    C.quad(P(-half - 6, 27, z0 + 5.2), P(-half - 6, 4, z0 + 4.4), P(half + 4, 4, z0 + 4.4), P(half + 4, 27, z0 + 5.2), gold, 0, 0, 4, 0.8);   // the end that lies
    for (const s of [-1, 1]) { const n = 40, at = P(s * (half - 0.6), 0, mid), S = mass('glass'); for (let i = 0; i < n; i++) { const q = (k) => { const w = (k / n) * 2 * PI; return P(s * (half - 0.6), cos(w) * rad * 1.08, mid + sin(w) * rad * 0.97); }, x = s > 0 ? [at, q(i), q(i + 1), q(i + 1)] : [at, q(i + 1), q(i), q(i)]; S.quad(...x, [0.32, 0.38, 0.4], 0, 0, 0.3, 0.3); } }
    mass('glass').box((s, y, e) => P(s, -e, y), -half + 3, half - 3, z0, z0 + 5, -9, 9, [0.3, 0.36, 0.38], 0.09);
    mass('stone').box((s, y, e) => P(s, -e, y), -half - 6, half + 6, z0 - 1, z0 + 0.7, -28, 16, lin('#c5bba6'), 0.2);
  },

  /** Dəniz Mall: a star of eight white shells on the water, each open to the light toward the middle. */
  star({ mass, SEA }, { r }) {
    const c = middle(r), z0 = SEA + 2, w = [0.78, 0.78, 0.76], R0 = 84;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 2 * PI + 0.3, d = [cos(a), sin(a)], e = [-d[1], d[0]], point = (s, t) => { const q = 1 - t, wide = 25 * sqrt(max(0, 1 - (2 * abs(q - 0.42)) ** 2.2 * 0.72)) * (1 - 0.86 * t ** 6), y = sin(min(1, t * 1.06) * PI * 0.5) ** 0.85 * (k % 2 ? 34 : 41), x = (s * 2 - 1); return [c[0] + d[0] * (R0 * q + 5) + e[0] * x * wide, c[1] + d[1] * (R0 * q + 5) + e[1] * x * wide, z0 + y * (1 - 0.7 * abs(x) ** 1.45) + 1]; };
      mass('white').sheet(16, 22, (s, t) => ({ p: point(s, t), uv: [s, t], c: w })); mass('white').sheet(16, 22, (s, t) => { const p = point(1 - s, t); return { p: [p[0], p[1], p[2] - 0.7], uv: [s, t], c: [0.55, 0.56, 0.56] }; });
    }
    mass('glass').sheet(48, 1, (u, v) => { const a = u * 2 * PI, q = v ? 34 : 60; return { p: [c[0] + cos(a) * q, c[1] + sin(a) * q, z0 + (v ? 20 : 0)], uv: [u * 20, v], c: [0.35, 0.42, 0.45] }; });
    mass('stone').box((s, y, e) => [c[0] + s, c[1] - e, y], -92, 92, SEA - 2, SEA + 2.2, -92, 92, [0.42, 0.4, 0.36], 0.2);
  },

  /** Crescent City: a high slender tower of glass, its edges rounded, narrower to the top. */
  city({ mass, lin }, { r, z, h }) { const q = even(r, 40, 3), c = middle(q); mass('glass').sheet(40, 30, (u, t) => { const p = q[round(u * 40) % 40], s = 1 - 0.24 * t ** 2.4, w = 0.16 * t, x = (p[0] - c[0]) * s, y = (p[1] - c[1]) * s; return { p: [c[0] + x * cos(w) - y * sin(w), c[1] + x * sin(w) + y * cos(w), z - 1 + h * t], uv: [(u * q.long) / 12, (h * t) / 14.8], c: lin('#a6b4ba') }; }); mass('glass').cap(q.map((p) => { const s = 0.76, x = (p[0] - c[0]) * s, y = (p[1] - c[1]) * s; return [c[0] + x * cos(0.16) - y * sin(0.16), c[1] + x * sin(0.16) + y * cos(0.16)]; }), [], z - 1 + h, [0.3, 0.33, 0.35]); },

  /** Hilton: a slab of glass and stone with a round room turning on its roof. */
  hilton({ mass, lin }, { r, z, h }) { const c = middle(r), G = mass('glass'); for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], L = hypot(b[0] - a[0], b[1] - a[1]); G.quad([...a, z - 1], [...b, z - 1], [...b, z + h], [...a, z + h], lin('#a8b9bf'), 0, 0, L / 12, h / 14.8); } mass('stone').cap(r, [], z + h, [0.4, 0.4, 0.38]); for (const [w, y0, y1, k] of [[13, h, h + 4, 'white'], [15.5, h + 4, h + 9, 'glass'], [15, h + 9, h + 10.4, 'white']]) { mass(k).sheet(32, 1, (u, v) => ({ p: [c[0] + cos(u * 2 * PI) * w, c[1] + sin(u * 2 * PI) * w, z + (v ? y1 : y0)], uv: [u * 8, v], c: k === 'white' ? [0.6, 0.6, 0.58] : lin('#a8b9bf') })); mass('white').cap(Array.from({ length: 32 }, (_, i) => [c[0] + cos((i / 16) * PI) * w, c[1] + sin((i / 16) * PI) * w]), [], z + y1, [0.55, 0.55, 0.53]); } },
};

/** The television tower on its hill: 310 m of concrete, a round house high on it, a red and white mast. */
export function tvTower({ mass, lin, night }, [x, y, z]) {
  const pipe = (k, n, rows, c) => { for (let i = 0; i + 1 < rows.length; i++) { const [a, r0] = rows[i], [b, r1] = rows[i + 1]; mass(k).sheet(n, 1, (u, v) => ({ p: [x + cos(u * 2 * PI) * (v ? r1 : r0), y + sin(u * 2 * PI) * (v ? r1 : r0), z + (v ? b : a)], uv: [u * 6, (v ? b : a) / 9], c: typeof c === 'function' ? c(i) : c })); } };
  pipe('white', 24, [[-3, 13], [8, 11.5], [22, 8.6], [60, 6.6], [141, 4.9], [171, 4.4], [200, 3.7]], [0.5, 0.49, 0.46]);
  pipe('white', 36, [[141, 5], [146, 14], [149, 19]], [0.58, 0.58, 0.56]); pipe('glass', 36, [[149, 19], [154, 19.3], [159, 18]], [0.5, 0.58, 0.62]); pipe('white', 36, [[159, 18], [162, 16], [166, 9], [171, 8.6], [178, 8.6], [186, 6], [192, 4]], [0.6, 0.6, 0.58]);
  pipe('white', 12, [[200, 1.9], [220, 1.9], [220.1, 1.4], [243, 1.3], [243.1, 0.9], [268, 0.8], [268.1, 0.55], [310, 0.35]], (i) => (floor(i / 2) % 2 ? lin('#c23a2a') : [0.75, 0.75, 0.73]));
  if (night) { pipe('lit b', 36, [[149.5, 19.2], [153.5, 19.4]], [0.2, 0.2, 0.2]); }
}

/** Bakı Gözü: the wheel on the boulevard, 60 m high. */
export function wheel({ mass, land }, [x, y]) {
  const z = max(land(x, y), 0) + 33, r = 28, W = mass('white'), c = [0.72, 0.74, 0.75], u = [cos(1.2), sin(1.2)], n = [-u[1], u[0]], P = (a, q, e) => [x + u[0] * cos(a) * q + n[0] * e, y + u[1] * cos(a) * q + n[1] * e, z + sin(a) * q];
  const bar = (a, b, w) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...d), k = d.map((q) => q / l), s = abs(k[2]) < 0.9 ? [-k[1], k[0], 0] : [1, 0, 0], m = hypot(...s), e = s.map((q) => (q / m) * w), f = [k[1] * e[2] - k[2] * e[1], k[2] * e[0] - k[0] * e[2], k[0] * e[1] - k[1] * e[0]], c4 = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [0, 1, 2].map((q) => e[q] * i + f[q] * j)); for (let i = 0; i < 4; i++) { const A = c4[i], B = c4[(i + 1) % 4], add = (p, q) => [p[0] + q[0], p[1] + q[1], p[2] + q[2]]; W.quad(add(a, A), add(a, B), add(b, B), add(b, A), c); } };
  for (const e of [-1.3, 1.3]) for (let i = 0; i < 48; i++) { const a = (i / 48) * 2 * PI, b = ((i + 1) / 48) * 2 * PI; bar(P(a, r, e), P(b, r, e), 0.22); bar(P(a, r - 2, e), P(b, r - 2, e), 0.12); if (i % 2 === 0) { bar(P(a, 1, e * 0.8), P(a, r, e), 0.07); bar(P(a, r, -1.3), P(a, r, 1.3), 0.1); } }
  for (let i = 0; i < 24; i++) { const a = (i / 24) * 2 * PI, p = P(a, r + 1.6, 0); mass('pane').box((s, q, e) => [p[0] + u[0] * s + u[1] * e, p[1] + u[1] * s - u[0] * e, q], -1.1, 1.1, p[2] - 1.3, p[2] + 1, -1.1, 1.1, [0.2, 0.25, 0.28]); }
  for (const e of [-1, 1]) for (const s of [-1, 1]) bar([x + n[0] * e * 2, y + n[1] * e * 2, z], [x + u[0] * s * 13 + n[0] * e * 7, y + u[1] * s * 13 + n[1] * e * 7, z - 33], 0.55);
}
