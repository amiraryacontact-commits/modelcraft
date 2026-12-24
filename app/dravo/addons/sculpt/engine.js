/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Sculpt's own engine (the package app/dravo/addons/sculpt), DOM-free: what the base app's sculptor (mesh/sculpt.js:
 * the brushes, the mask, X symmetry) and painter (mesh/paint.js) do not have.
 *
 *   BASES · makeBase(type, { size, detail }) → Mesh     forms to start from (a sphere, a head, a figure, an animal, a relief
 *                                                       panel…): smooth unions of simple solids, turned into an even mesh by
 *                                                       surface nets. Metres, Z up, facing −Y, the same on both sides of X = 0
 *   refine(mesh, len, { max }) → edges split            an existing object's big faces cut small enough to be sculpted, its
 *                                                       shape, paints and sharp edges kept
 *   evenLength(mesh, faces) → the edge length that gives about that many triangles
 *   stroke(mesh, opts) · paintStroke · gradient         one stroke along points (mesh space), as Dravo AI makes it
 *   smoothAll(mesh, times) · bakePaint(mesh, hex)       the faces' plain paints turned into painted colours, to paint over
 *   anchors(mesh) → named points on the surface         where the top, the front, the sides are: what a stroke is aimed by
 */
import { Mesh, FL_SHARP } from '../../../mesh.js';
import { Sculptor, Target, splitEdge, BRUSHES } from '../../../mesh/sculpt.js';
import { Painter, hexToColor } from '../../../mesh/paint.js';

export const CLAY = '#d8c3ae';
/** The forms to start from: id → label, icon, height in metres. */
export const BASES = Object.freeze({
  sphere: { label: 'Gil kürə', icon: 'ti-sphere', size: 1 },
  head: { label: 'Baş', icon: 'ti-user-circle', size: 0.6 },
  figure: { label: 'Fiqur', icon: 'ti-man', size: 1.75 },
  cartoon: { label: 'Cizgi fiqur', icon: 'ti-mood-smile', size: 1 },
  animal: { label: 'Heyvan', icon: 'ti-horse-toy', size: 1 },
  creature: { label: 'Məxluq', icon: 'ti-ghost-2', size: 1.4 },
  panel: { label: 'Relyef lövhəsi', icon: 'ti-frame', size: 1 },
  vase: { label: 'Vaza', icon: 'ti-bottle', size: 0.6 },
});

// ---- distance fields (negative inside) ----
const len = Math.hypot;
const ball = (c, r) => (x, y, z) => len(x - c[0], y - c[1], z - c[2]) - r;
/** An ellipsoid (the usual two-length estimate: right at the surface, close enough beside it). */
const egg = (c, r) => (x, y, z) => {
  const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = len(a, b, d), k1 = len(a / r[0], b / r[1], d / r[2]);
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
/** A limb: from a (radius ra) to b (radius rb). */
const limb = (a, b, ra, rb) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1e-9;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.max(0, Math.min(1, (px * d[0] + py * d[1] + pz * d[2]) / l2));
    return len(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - (ra + (rb - ra) * t);
  };
};
const slab = (c, h, r) => (x, y, z) => {
  const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r;
  return len(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r;
};
/** The same on both sides of X = 0. */
const both = (f) => (x, y, z) => f(Math.abs(x), y, z);
const join = (k, ...fs) => (x, y, z) => {
  let d = fs[0](x, y, z);
  for (let i = 1; i < fs.length; i++) { const e = fs[i](x, y, z), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; }
  return d;
};
const cut = (k, f, g) => (x, y, z) => { const a = f(x, y, z), b = -g(x, y, z), h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };

/** The fields, at their own height (about 1 to 1.8 units): { f, box: [min, max] }. */
const FIELDS = {
  sphere: () => ({ f: ball([0, 0, 0.5], 0.5), box: [[-0.5, -0.5, 0], [0.5, 0.5, 1]] }),
  head: () => {
    let f = join(0.12, egg([0, 0.05, 0.72], [0.235, 0.275, 0.255]), egg([0, -0.06, 0.56], [0.165, 0.19, 0.2]), egg([0, -0.13, 0.425], [0.075, 0.07, 0.055]), limb([0, 0.06, 0.5], [0, 0.09, 0.2], 0.12, 0.13));
    f = join(0.1, f, egg([0, 0.08, 0.1], [0.36, 0.17, 0.12]));
    f = cut(0.06, f, both(egg([0.092, -0.265, 0.665], [0.058, 0.05, 0.038])));   // the eyes' hollows
    f = join(0.035, f, both(ball([0.09, -0.183, 0.662], 0.04)), limb([0, -0.225, 0.7], [0, -0.275, 0.59], 0.018, 0.032), both(ball([0.028, -0.243, 0.578], 0.02)), egg([0, -0.232, 0.5], [0.06, 0.028, 0.02]), both(egg([0.24, 0.04, 0.64], [0.022, 0.05, 0.07])));
    return { f: (x, y, z) => Math.max(f(x, y, z), 0.002 - z), box: [[-0.4, -0.32, 0], [0.4, 0.36, 1]] };
  },
  figure: () => {
    const body = join(0.09, egg([0, 0.01, 1.3], [0.165, 0.105, 0.19]), egg([0, 0, 1.1], [0.125, 0.09, 0.15]), egg([0, 0.01, 0.95], [0.155, 0.11, 0.12]));
    const arm = join(0.03, limb([0.165, 0.01, 1.4], [0.33, 0.015, 1.17], 0.052, 0.04), limb([0.33, 0.015, 1.17], [0.47, -0.03, 0.95], 0.038, 0.027), egg([0.505, -0.045, 0.895], [0.028, 0.035, 0.055]));
    const leg = join(0.04, limb([0.085, 0.01, 0.92], [0.1, 0.0, 0.5], 0.085, 0.056), limb([0.1, 0.0, 0.5], [0.105, 0.02, 0.09], 0.054, 0.035), limb([0.105, 0.03, 0.045], [0.12, -0.13, 0.032], 0.042, 0.032));
    const head = join(0.03, egg([0, -0.005, 1.65], [0.078, 0.095, 0.115]), limb([0, 0.015, 1.58], [0, 0.015, 1.42], 0.05, 0.058));
    return { f: join(0.05, body, both(arm), both(leg), head), box: [[-0.56, -0.2, 0], [0.56, 0.16, 1.77]] };
  },
  cartoon: () => {
    const head = join(0.03, egg([0, 0, 0.7], [0.3, 0.27, 0.28]), both(ball([0.29, 0.02, 0.72], 0.065)), ball([0, -0.27, 0.66], 0.035));
    const body = join(0.06, egg([0, 0.01, 0.3], [0.165, 0.14, 0.19]), both(limb([0.14, 0, 0.38], [0.29, -0.02, 0.24], 0.05, 0.05)), both(limb([0.085, 0.01, 0.2], [0.1, 0, 0.07], 0.07, 0.065)), both(egg([0.105, -0.05, 0.045], [0.07, 0.11, 0.045])));
    return { f: join(0.05, head, body), box: [[-0.38, -0.34, 0], [0.38, 0.3, 1]] };
  },
  animal: () => {
    const body = join(0.12, egg([0, -0.22, 0.62], [0.16, 0.24, 0.19]), egg([0, 0.24, 0.62], [0.15, 0.25, 0.175]));
    const legs = join(0.04, limb([0.095, -0.33, 0.55], [0.1, -0.34, 0.28], 0.075, 0.045), limb([0.1, -0.34, 0.28], [0.1, -0.35, 0.05], 0.042, 0.04), egg([0.1, -0.375, 0.035], [0.05, 0.065, 0.035]),
      limb([0.095, 0.38, 0.56], [0.1, 0.4, 0.3], 0.09, 0.045), limb([0.1, 0.4, 0.3], [0.1, 0.44, 0.05], 0.042, 0.038), egg([0.1, 0.415, 0.035], [0.05, 0.065, 0.035]));
    const head = join(0.05, limb([0, -0.36, 0.72], [0, -0.52, 0.9], 0.11, 0.085), egg([0, -0.58, 0.94], [0.095, 0.13, 0.095]), limb([0, -0.64, 0.915], [0, -0.77, 0.88], 0.062, 0.045), both(limb([0.06, -0.53, 1.0], [0.085, -0.52, 1.09], 0.032, 0.014)));
    const tail = limb([0, 0.47, 0.68], [0, 0.68, 0.5], 0.035, 0.018);
    return { f: join(0.07, body, both(legs), head, tail), box: [[-0.2, -0.84, 0], [0.2, 0.72, 1.12]] };
  },
  creature: () => {
    const body = join(0.12, egg([0, 0.02, 0.82], [0.25, 0.19, 0.24]), egg([0, 0.06, 0.52], [0.2, 0.17, 0.2]));
    const arm = join(0.05, limb([0.24, -0.02, 0.92], [0.44, -0.06, 0.66], 0.085, 0.06), limb([0.44, -0.06, 0.66], [0.47, -0.24, 0.42], 0.06, 0.05), egg([0.475, -0.28, 0.365], [0.065, 0.07, 0.075]));
    const claws = join(0.015, limb([0.42, -0.31, 0.32], [0.39, -0.37, 0.24], 0.021, 0.014), limb([0.48, -0.32, 0.31], [0.485, -0.39, 0.235], 0.021, 0.014), limb([0.54, -0.3, 0.32], [0.58, -0.36, 0.25], 0.021, 0.014));
    const leg = join(0.05, limb([0.13, 0.05, 0.46], [0.22, -0.1, 0.28], 0.11, 0.07), limb([0.22, -0.1, 0.28], [0.2, 0.06, 0.08], 0.062, 0.05), limb([0.2, 0.06, 0.05], [0.23, -0.16, 0.04], 0.05, 0.045));
    let head = join(0.06, egg([0, -0.14, 1.12], [0.13, 0.15, 0.13]), egg([0, -0.25, 1.05], [0.09, 0.1, 0.07]), limb([0, 0, 1.0], [0, -0.08, 1.08], 0.13, 0.11));
    head = join(0.02, head, both(limb([0.07, -0.1, 1.22], [0.15, 0.0, 1.38], 0.034, 0.015)), both(limb([0.12, -0.1, 1.13], [0.26, -0.02, 1.2], 0.032, 0.016)));
    const tail = join(0.06, limb([0, 0.18, 0.46], [0, 0.46, 0.24], 0.075, 0.045), limb([0, 0.46, 0.24], [0, 0.74, 0.2], 0.045, 0.014));
    return { f: join(0.05, body, both(arm), both(claws), both(leg), head, tail), box: [[-0.6, -0.44, -0.01], [0.6, 0.8, 1.42]] };
  },
  panel: () => ({ f: join(0.004, slab([0, 0, 0.5], [0.5, 0.03, 0.5], 0.008), cut(0.004, slab([0, -0.02, 0.5], [0.5, 0.03, 0.5], 0.008), slab([0, -0.02, 0.5], [0.44, 0.2, 0.44], 0.008))), box: [[-0.5, -0.055, 0], [0.5, 0.035, 1]] }),
  vase: () => {
    // a profile turned round Z: radius by height; hollow, open at the top
    const P = [[0, 0.17], [0.05, 0.19], [0.25, 0.31], [0.45, 0.33], [0.65, 0.24], [0.8, 0.14], [0.9, 0.135], [1, 0.2]];
    // a smooth curve through the points: the slope at each is that of its neighbours
    const S = P.map((_, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); });
    const R = (z) => { const t = Math.max(0, Math.min(1, z)); let i = 0; while (i < P.length - 2 && P[i + 1][0] < t) i++; const u = (t - P[i][0]) / (P[i + 1][0] - P[i][0]), w = P[i + 1][0] - P[i][0]; return P[i][1] * (1 + 2 * u) * (1 - u) ** 2 + S[i] * w * u * (1 - u) ** 2 + P[i + 1][1] * u * u * (3 - 2 * u) + S[i + 1] * w * u * u * (u - 1); };
    // the wall stops a little below the top and ends in a round lip: a flat, sharp rim would come out ragged on the grid
    const T = 0.042, top = 1 - T, lip = R(top) - 0.036;
    const wall = (x, y, z) => { const r = len(x, y), w = Math.abs(r - R(z) + 0.036) - 0.036; return Math.max(Math.min(w, Math.max(r - R(z), z - 0.09)), z - top) * 0.8; };
    const pot = join(0.03, wall, (x, y, z) => len(len(x, y) - lip, z - top) - T);
    // a flat foot with a small round edge
    return { f: cut(0.05, pot, (x, y, z) => z), box: [[-0.36, -0.36, 0], [0.36, 0.36, 1]] };
  },
};

/**
 * Surface nets: one vertex in each cell the surface passes through, one quad (two triangles) round each grid edge it
 * crosses. The grid has a plane at X = 0, so a form that is the same on both sides gives a mesh that is too.
 */
export function netMesh(f, [lo, hi], cell) {
  const half = Math.ceil(Math.max(-lo[0], hi[0]) / cell) + 2;
  const min = [-half * cell, lo[1] - 2.37 * cell, lo[2] - 2.37 * cell];
  const n = [half * 2 + 1, Math.ceil((hi[1] - min[1]) / cell) + 3, Math.ceil((hi[2] - min[2]) / cell) + 3];
  const at = (i, j, k) => (k * n[1] + j) * n[0] + i;
  const D = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) D[at(i, j, k)] = f(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell) || 1e-9;
  const id = new Int32Array(D.length).fill(-1), pts = [];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const d = C.map((c) => D[at(i + c[0], j + c[1], k + c[2])]);
    let m = 0;
    for (const v of d) if (v < 0) m++;
    if (!m || m === 8) continue;
    const p = [0, 0, 0];
    let q = 0;
    for (const [a, b] of E) if (d[a] < 0 !== d[b] < 0) { const t = d[a] / (d[a] - d[b]); for (let s = 0; s < 3; s++) p[s] += C[a][s] + (C[b][s] - C[a][s]) * t; q++; }
    id[at(i, j, k)] = pts.length;
    pts.push([min[0] + (i + p[0] / q) * cell, min[1] + (j + p[1] / q) * cell, min[2] + (k + p[2] / q) * cell]);
  }
  // onto the surface itself: two short steps along the field's slope, never out of the cell's reach
  const h = cell * 0.25;
  for (const p of pts) for (let s = 0; s < 2; s++) {
    const d = f(...p), g = [f(p[0] + h, p[1], p[2]) - f(p[0] - h, p[1], p[2]), f(p[0], p[1] + h, p[2]) - f(p[0], p[1] - h, p[2]), f(p[0], p[1], p[2] + h) - f(p[0], p[1], p[2] - h)].map((x) => x / (2 * h));
    const g2 = g[0] ** 2 + g[1] ** 2 + g[2] ** 2;
    if (g2 < 0.05) break;
    const t = Math.max(-0.4 * cell, Math.min(0.4 * cell, d / g2));
    for (let q = 0; q < 3; q++) p[q] -= g[q] * t;
  }
  const faces = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const w = flip ? [a, d, c, b] : [a, b, c, d];
    // the shorter diagonal
    const l = (x, y) => len(pts[x][0] - pts[y][0], pts[x][1] - pts[y][1], pts[x][2] - pts[y][2]);
    if (l(w[0], w[2]) <= l(w[1], w[3])) faces.push([w[0], w[1], w[2]], [w[0], w[2], w[3]]); else faces.push([w[0], w[1], w[3]], [w[1], w[2], w[3]]);
  };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const a = D[at(i, j, k)] < 0;
    if (a !== D[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !a);
    if (a !== D[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !a);
    if (a !== D[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !a);
  }
  return whole(Mesh.fromLists(pts, faces));
}
/** The biggest piece only: a tip thinner than the grid can leave crumbs beside it. */
function whole(m) {
  const part = new Int32Array(m.nf).fill(-1), size = [];
  for (let s = 0; s < m.nf; s++) {
    if (part[s] >= 0 || m.faceDead(s)) continue;
    const c = size.length, todo = [s];
    part[s] = c; size.push(0);
    while (todo.length) { const f = todo.pop(); size[c]++; for (const h of m.faceCorners(f)) { const t = m.hTw[h], g = t >= 0 ? m.hF[t] : -1; if (g >= 0 && part[g] < 0) { part[g] = c; todo.push(g); } } }
  }
  if (size.length < 2) return m;
  const most = size.indexOf(Math.max(...size)), to = new Map(), P = [], F = [];
  for (let f = 0; f < m.nf; f++) if (part[f] === most) F.push([...m.faceCorners(f)].map((h) => { const v = m.hV[h]; if (!to.has(v)) { to.set(v, P.length); P.push(m.pos(v)); } return to.get(v); }));
  return Mesh.fromLists(P, F);
}

/** A form to start from, standing on the ground. size: its height in metres; detail: about how many triangles. */
export function makeBase(type, { size, detail = 12000 } = {}) {
  const spec = BASES[type];
  if (!spec) throw new Error(`dravo sculpt: no form "${type}"`);
  const { f, box } = FIELDS[type]();
  // a first, coarse mesh says how much surface there is: the cell that gives about `detail` triangles follows from it
  const span = Math.max(...[0, 1, 2].map((k) => box[1][k] - box[0][k]));
  const coarse = netMesh(f, box, span / 36);
  const cell = Math.max(span / 160, Math.min(span / 24, Math.sqrt((3 * areaOf(coarse)) / Math.max(1000, Math.min(60000, detail)))));
  const m = netMesh(f, box, cell);
  const b = m.bounds(), s = (Number(size) > 0 ? Number(size) : spec.size) / (b.max[2] - b.min[2]);
  for (let v = 0; v < m.nv; v++) { const p = m.pos(v); m.P[v * 3] = p[0] * s; m.P[v * 3 + 1] = p[1] * s; m.P[v * 3 + 2] = (p[2] - b.min[2]) * s; }
  if (type === 'panel') sharpen(m, 40);
  return m;
}
/** The edges where the surface turns by more than `deg` marked sharp (drawn crisp; refine keeps them on every piece). */
export function sharpen(m, deg) {
  const lim = Math.cos((deg * Math.PI) / 180), A = [0, 0, 0], B = [0, 0, 0];
  for (let h = 0; h < m.nh; h++) {
    const t = m.hTw[h];
    if (t < h || m.heDead(h)) continue;
    m.faceNormal(m.hF[h], A); m.faceNormal(m.hF[t], B);
    if (A[0] * B[0] + A[1] * B[1] + A[2] * B[2] < lim) m.setEdgeFlag(h, FL_SHARP, true);
  }
}

export function areaOf(m) {
  const T = m.triangulate(), P = m.P;
  let s = 0;
  for (let i = 0; i < T.n; i++) {
    const [a, b, c] = [0, 1, 2].map((q) => m.hV[T.tri[i * 3 + q]] * 3);
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    s += len(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  return s;
}
/** The longest edge to leave so that the surface has about `faces` triangles (even triangles: area = 0.433 · edge²; halving
 *  leaves them between half that long and that long). */
export const evenLength = (m, faces) => Math.sqrt(areaOf(m) / Math.max(1, faces) / 0.433) * 1.35;

/** Cut every edge longer than `length` in two until none is, or `max` triangles. The mesh is made of triangles first. */
export function refine(m, length, { max = 60000 } = {}) {
  triangulate(m);
  const L2 = length * length, P = () => m.P;
  let faces = m.faceCount, n = 0;
  for (let pass = 0; pass < 24 && faces < max; pass++) {
    const cand = [], p = P();
    for (let h = 0; h < m.nh; h++) {
      if (m.heDead(h) || m.edgeOf(h) !== h) continue;
      const a = m.hV[h] * 3, b = m.head(h) * 3, d2 = (p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2;
      if (d2 > L2) cand.push([d2, h]);
    }
    if (!cand.length) break;
    // longest first, so the pieces stay well shaped; a face is cut once a pass, by its longest edge
    cand.sort((x, y) => y[0] - x[0]);
    const used = new Set();
    for (const [, h] of cand) {
      if (faces >= max) break;
      const t = m.hTw[h];
      if (m.heDead(h) || used.has(m.hF[h]) || (t >= 0 && used.has(m.hF[t]))) continue;
      if (t >= 0) { used.add(m.hF[t]); faces++; }
      used.add(m.hF[h]); faces++;
      splitEdge(m, h);
      n++;
    }
  }
  return n;
}
function triangulate(m) {
  const T = m.triangulate({ hidden: true }), by = new Map();
  for (let i = 0; i < T.n; i++) { const f = T.face[i]; if (m.faceSize(f) === 3) continue; if (!by.has(f)) by.set(f, []); by.get(f).push([T.tri[i * 3], T.tri[i * 3 + 1], T.tri[i * 3 + 2]]); }
  if (!by.size) return;
  const add = [];
  for (const [f, tris] of by) for (const c of tris) add.push({ verts: c.map((h) => m.hV[h]), mat: m.fMat[f], from: f, corners: c });
  m.replaceFaces([...by.keys()], add);
}

/** Relax the whole surface a little (each vertex towards the middle of its neighbours), the mask kept. */
export function smoothAll(m, times = 1, k = 0.5) {
  const S = new Sculptor(m), mask = m.attrArray('mask');
  for (let i = 0; i < times; i++) {
    const to = [];
    for (let v = 0; v < m.nv; v++) {
      const nb = S.nb[v];
      if (m.vertDead(v) || !nb.length || m.isBoundaryVert(v)) continue;
      const w = k * (mask ? 1 - mask[v] : 1), q = [0, 0, 0];
      for (const u of nb) for (let s = 0; s < 3; s++) q[s] += m.P[u * 3 + s] / nb.length;
      to.push([v, ...q.map((x, s) => m.P[v * 3 + s] + (x - m.P[v * 3 + s]) * w)]);
    }
    for (const [v, x, y, z] of to) m.setPos(v, x, y, z);
  }
}

/** The surface as something to find the nearest point of. */
export function surface(m) {
  const T = m.triangulate(), tri = new Uint32Array(T.n * 3);
  for (let i = 0; i < tri.length; i++) tri[i] = m.hV[T.tri[i]];
  return T.n ? new Target(Float64Array.from(m.P.subarray(0, m.nv * 3)), tri) : null;
}
/** The first point farther than `reach` from the surface: { i, near, d }, or null when all are near it. */
export function stray(m, points, reach) {
  const on = surface(m);
  if (!on) return null;
  for (let i = 0; i < points.length; i++) {
    const near = on.nearest(points[i], reach), d = near ? len(...near.map((x, k) => x - points[i][k])) : Infinity;
    if (d > reach) return { i, near, d };
  }
  return null;
}
/** Points a quarter of the brush apart along a line, each on the surface. */
function along(points, step, on, reach) {
  const out = [];
  points.forEach((p, i) => {
    if (!i) { out.push(p); return; }
    const q = points[i - 1], d = len(p[0] - q[0], p[1] - q[1], p[2] - q[2]), n = Math.max(1, Math.min(400, Math.ceil(d / step)));
    for (let s = 1; s <= n; s++) out.push(q.map((x, k) => x + ((p[k] - x) * s) / n));
  });
  return on ? out.map((p) => on.nearest(p, reach) || p) : out;
}

/**
 * One stroke. opts: brush (one of the base app's), points [[x, y, z]…] (mesh space; put on the surface), radius, strength
 * 0…1, invert, sym ('x'), passes, detail (cut edges longer than this under the brush); grab: from the first point by `delta`
 * (or to the last point). → { moved, dabs }
 */
export function stroke(m, { brush = 'clay', points = [], radius, strength = 0.5, invert = false, sym = 'x', passes = 1, detail = 0, delta = null } = {}) {
  if (!BRUSHES.includes(brush)) throw new Error(`dravo sculpt: no brush "${brush}"`);
  if (!points.length) throw new Error('dravo sculpt: a stroke needs points');
  const S = new Sculptor(m), on = surface(m);
  if (!on) throw new Error('dravo sculpt: the mesh has no faces');
  if (brush === 'grab' || brush === 'drag') {
    const p = on.nearest(points[0], radius) || points[0], end = points[points.length - 1];
    const d = delta || end.map((x, k) => x - points[0][k]);
    S.grabStart(p, radius, sym);
    return { moved: S.dab('grab', { delta: d }), dabs: 1 };
  }
  const path = along(points, radius * 0.25, on, radius);
  let moved = 0, dabs = 0;
  for (let i = 0; i < Math.max(1, Math.min(12, passes)); i++) for (const p of path) { moved += S.dab(brush, { p, r: radius, strength, invert, sym, detail }); dabs++; }
  return { moved, dabs };
}
/** Colour along points: mode paint | erase | smooth, edge soft | even | hard, opacity 0…1. → corners changed */
export function paintStroke(m, { points = [], radius, color = '#e0503f', opacity = 1, edge = 'soft', mode = 'paint', sym = 'x' } = {}) {
  if (!points.length) throw new Error('dravo sculpt: a stroke needs points');
  const P = new Painter(m), c = hexToColor(color), on = surface(m);
  let n = 0;
  P.strokeStart();
  for (const p of along(points, radius * 0.25, on, radius)) n += P.dab({ p, r: radius, strength: opacity, mode, color: c, edge, sym });
  return n;
}
export function fill(m, color) { return Object.assign(Object.create(Painter.prototype), { m, cover: new Map() }).fill(null, hexToColor(color)); }
/** From one colour at the bottom to another at the top. */
export function gradient(m, bottom, top) {
  const a = hexToColor(bottom), b = hexToColor(top), B = m.bounds(), h = B.max[2] - B.min[2] || 1;
  fill(m, bottom);
  for (let c = 0; c < m.nh; c++) if (!m.heDead(c)) { const t = Math.max(0, Math.min(1, (m.P[m.hV[c] * 3 + 2] - B.min[2]) / h)); m.setAttr('color', c, a.map((x, k) => x + (b[k] - x) * t)); }
}
/** Plain paints (#rrggbb, on the faces or the whole object) become painted colours, so that a new colour covers them. */
export function bakePaint(m, base = null) {
  const hex = (p) => (/^#[0-9a-f]{6}$/i.test(p || '') ? p : null), P = Object.assign(Object.create(Painter.prototype), { m, cover: new Map() });
  let n = 0;
  if (m.hasAttr('color')) return 0;
  for (let f = 0; f < m.nf; f++) {
    if (m.faceDead(f)) continue;
    const own = m.facePaint(f), c = hex(own) || (own ? null : hex(base));
    if (!c) continue;
    P.layer();
    const v = hexToColor(c);
    for (const h of m.faceCorners(f)) m.setAttr('color', h, v);
    if (own) m.setFaceMat(f, -1);
    n++;
  }
  return n;
}

/** Points on the surface with a name, in mesh space: the ends of the form in each direction, and where its middle meets it. */
export function anchors(m) {
  const S = new Sculptor(m), b = m.bounds(), c = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2), out = {};
  const far = len(...[0, 1, 2].map((k) => b.max[k] - b.min[k])) + 1;
  for (const [name, d] of Object.entries({ top: [0, 0, 1], bottom: [0, 0, -1], front: [0, -1, 0], back: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0] })) {
    const h = S.hit(c.map((x, k) => x + d[k] * far), d.map((x) => -x || 0));
    if (h) out[name] = h.p;
  }
  return out;
}
export { BRUSHES };
