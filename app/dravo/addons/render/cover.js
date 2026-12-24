/* SPDX-License-Identifier: Apache-2.0 */
/**
 * What the weather and the night do to the model itself, for the picture only (never in its file). No DOM and no three.js.
 *
 *   topOf(tris, { cell })            the model seen from above: { x0, y0, cell, w, h, z, up }: the highest surface of each cell
 *                                    (−Infinity: none) and how level it is (1: flat)
 *   snowOn(top, { deep })            the snow that lies on it: { P, N, I }: thicker inside, thin at an edge, none on a steep roof
 *   filmOn(top)                      the water that stands on what is flat: { P, N, I }
 *   roomsIn(tris, floor, { most })   lamps for the rooms: [[x, y, z], …], under the ceilings
 *
 * tris: [ax, ay, az, bx, …] in the model's metres, Z up.
 */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function topOf(tris, { cell = 0.08, most = 70000 } = {}) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < tris.length; i += 3) { x0 = Math.min(x0, tris[i]); x1 = Math.max(x1, tris[i]); y0 = Math.min(y0, tris[i + 1]); y1 = Math.max(y1, tris[i + 1]); }
  if (!(x1 > x0) || !(y1 > y0)) return null;
  cell = Math.max(cell, Math.sqrt(((x1 - x0) * (y1 - y0)) / most));
  x0 -= cell * 2; y0 -= cell * 2;
  const w = Math.ceil((x1 - x0) / cell) + 3, h = Math.ceil((y1 - y0) / cell) + 3, z = new Float32Array(w * h).fill(-Infinity), up = new Float32Array(w * h);
  for (let i = 0; i + 8 < tris.length; i += 9) {
    const ax = tris[i], ay = tris[i + 1], az = tris[i + 2], bx = tris[i + 3], by = tris[i + 4], bz = tris[i + 5], cx = tris[i + 6], cy = tris[i + 7], cz = tris[i + 8], area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), level = Math.abs(area) / (Math.hypot(nx, ny, area) || 1);
    const j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - y0) / cell - 0.5)), j1 = Math.min(h - 1, Math.ceil((Math.max(ay, by, cy) - y0) / cell)), i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / cell - 0.5)), i1 = Math.min(w - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / cell));
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
      const x = x0 + (k + 0.5) * cell, y = y0 + (j + 0.5) * cell, u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const q = u * az + v * bz + (1 - u - v) * cz, o = j * w + k;
      if (q > z[o]) { z[o] = q; up[o] = level; }
    }
  }
  return { x0, y0, cell, w, h, z, up };
}

/** A skin over the cells that pass `on`: each cell's corners at the mean height of the cells round it that it goes on into; thick(t): from how much of its surroundings is covered (0…1). */
function skin({ x0, y0, cell, w, h, z }, on, thick, sides) {
  const P = [], N = [], I = [], step = cell * 1.7, near = (o, q) => on[q] && Math.abs(z[q] - z[o]) < step;
  // how deep inside its patch a cell is: 0 at the edge … 1, a few cells in
  const deep = new Float32Array(w * h), R = Math.max(1, Math.round(0.16 / cell));
  for (let o = 0; o < on.length; o++) if (on[o]) deep[o] = R + 1;
  for (let k = 0; k <= R; k++) { const was = deep.slice(); for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const o = j * w + i; if (on[o]) deep[o] = Math.min(was[o], 1 + Math.min(...[o - 1, o + 1, o - w, o + w].map((q) => (near(o, q) ? was[q] : 0)))); } }
  const corner = new Map();
  const at = (o, i, j) => {   // the corner (i, j) of the grid for the patch the cell o belongs to
    const round = [(j - 1) * w + i - 1, (j - 1) * w + i, j * w + i - 1, j * w + i].filter((q) => near(o, q)), key = `${i},${j},${Math.min(...round)}`;
    if (corner.has(key)) return corner.get(key);
    let s = 0, d = 0;
    for (const q of round) { s += z[q]; d += deep[q]; }
    const t = round.length === 4 ? d / 4 / (R + 1) : 0;
    P.push(x0 + i * cell, y0 + j * cell, s / round.length + thick(clamp(t, 0, 1), x0 + i * cell, y0 + j * cell));
    N.push(0, 0, 0);
    corner.set(key, P.length / 3 - 1);
    return P.length / 3 - 1;
  };
  const face = (a, b, c) => {
    I.push(a, b, c);
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2], n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) N[q * 3 + k] += n[k];
  };
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const o = j * w + i;
    if (!on[o]) continue;
    const a = at(o, i, j), b = at(o, i + 1, j), c = at(o, i + 1, j + 1), d = at(o, i, j + 1);
    face(a, b, c); face(a, c, d);
    if (!sides) continue;
    for (const [q, p0, p1] of [[o - w, a, b], [o + 1, b, c], [o + w, c, d], [o - 1, d, a]]) if (!near(o, q)) {   // its side, down to what it lies on
      const e = P.length / 3;
      for (const p of [p0, p1]) { P.push(P[p * 3], P[p * 3 + 1], z[o] - 0.004); N.push(0, 0, 0); }
      face(p1, p0, e); face(p1, e, e + 1);
    }
  }
  for (let k = 0; k < N.length; k += 3) { const l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1; N[k] /= l; N[k + 1] /= l; N[k + 2] /= l; }
  return { P, N, I };
}
const wave = (x, y) => Math.sin(x * 1.3 + Math.sin(y * 0.9) * 1.7) * Math.sin(y * 1.1 - Math.sin(x * 0.7) * 1.4);

export function snowOn(top, { deep = 0.11 } = {}) {
  if (!top) return null;
  const on = new Uint8Array(top.z.length);
  for (let o = 0; o < on.length; o++) on[o] = top.z[o] > -1e30 && top.up[o] > 0.6 ? 1 : 0;   // it slides off anything steeper than 53°
  // lone cells (a rail, a gutter) carry none
  for (let j = 1; j < top.h - 1; j++) for (let i = 1; i < top.w - 1; i++) { const o = j * top.w + i; if (on[o] && ![o - 1, o + 1, o - top.w, o + top.w].some((q) => on[q])) on[o] = 0; }
  return skin(top, on, (t, x, y) => 0.012 + deep * Math.sqrt(t * (2 - t)) * (0.86 + 0.14 * wave(x, y)), true);
}
export function filmOn(top) {
  if (!top) return null;
  const on = new Uint8Array(top.z.length);
  for (let o = 0; o < on.length; o++) on[o] = top.z[o] > -1e30 && top.up[o] > 0.996 && wave(top.x0 + (o % top.w) * top.cell * 1.9, top.y0 + Math.floor(o / top.w) * top.cell * 1.9) > -0.25 ? 1 : 0;
  return skin(top, on, () => 0.004, false);
}

/** Where a ray from p along d first meets the model (m), or Infinity. */
function meets(tris, boxes, p, d, most) {
  let best = most;
  for (let b = 0; b < boxes.length; b++) {
    const B = boxes[b];
    let t0 = 0, t1 = best;
    for (let k = 0; k < 3 && t0 <= t1; k++) { if (Math.abs(d[k]) < 1e-12) { if (p[k] < B.lo[k] || p[k] > B.hi[k]) t0 = Infinity; } else { const a = (B.lo[k] - p[k]) / d[k], c = (B.hi[k] - p[k]) / d[k]; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); } }
    if (t0 > t1) continue;
    for (let i = B.from; i < B.to; i += 9) {
      const e1x = tris[i + 3] - tris[i], e1y = tris[i + 4] - tris[i + 1], e1z = tris[i + 5] - tris[i + 2], e2x = tris[i + 6] - tris[i], e2y = tris[i + 7] - tris[i + 1], e2z = tris[i + 8] - tris[i + 2];
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-12) continue;
      const sx = p[0] - tris[i], sy = p[1] - tris[i + 1], sz = p[2] - tris[i + 2], u = (sx * px + sy * py + sz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
      if (v < 0 || u + v > 1) continue;
      const t = (e2x * qx + e2y * qy + e2z * qz) / det;
      if (t > 1e-4 && t < best) best = t;
    }
  }
  return best < most ? best : Infinity;
}
export function roomsIn(tris, floor, { most = 14, gap = 3, storey = 3 } = {}) {
  const n = tris.length - (tris.length % 9), boxes = [], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], each = 9 * 64;
  for (let from = 0; from < n; from += each) {
    const b = { from, to: Math.min(n, from + each), lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
    for (let i = b.from; i < b.to; i++) { const k = i % 3; b.lo[k] = Math.min(b.lo[k], tris[i]); b.hi[k] = Math.max(b.hi[k], tris[i]); }
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b.lo[k]); hi[k] = Math.max(hi[k], b.hi[k]); }
    boxes.push(b);
  }
  if (!boxes.length) return [];
  const step = Math.max(1.1, Math.sqrt(((hi[0] - lo[0]) * (hi[1] - lo[1])) / 160)), found = [], levels = Math.min(8, Math.max(1, Math.ceil((hi[2] - floor - 1) / storey)));
  for (let l = 0; l < levels; l++) for (let y = lo[1] + step / 2; y < hi[1]; y += step) for (let x = lo[0] + step / 2; x < hi[0]; x += step) {
    const p = [x, y, floor + 1.35 + l * storey], over = meets(tris, boxes, p, [0, 0, 1], 5), under = over < 5 ? meets(tris, boxes, p, [0, 0, -1], 2.6) : Infinity;
    if (!(over > 0.45 && over < 5) || !(under < 2.6)) continue;
    let walls = 0, tight = Infinity;
    for (let k = 0; k < 12; k++) { const a = (k / 12) * 2 * Math.PI + 0.13, t = meets(tris, boxes, p, [Math.cos(a), Math.sin(a), 0], 30); if (t < 30) walls++; tight = Math.min(tight, t); }
    if (walls >= 10 && tight > 0.55) found.push({ at: [x, y, p[2] + over - 0.32], tight });   // shut in on all sides: a room, not a porch
  }
  // the middles of rooms first, then what is left far enough from those
  found.sort((a, b) => b.tight - a.tight);
  const out = [];
  for (const f of found) if (out.length < most && out.every((q) => Math.hypot(q[0] - f.at[0], q[1] - f.at[1]) > gap || Math.abs(q[2] - f.at[2]) > 1.5)) out.push(f.at);
  return out;
}
/** The height of the model at a point seen from above (−Infinity: nothing there). */
export const topAt = (top, x, y) => { if (!top) return -Infinity; const i = Math.floor((x - top.x0) / top.cell), j = Math.floor((y - top.y0) / top.cell); return i >= 0 && j >= 0 && i < top.w && j < top.h ? top.z[j * top.w + i] : -Infinity; };
