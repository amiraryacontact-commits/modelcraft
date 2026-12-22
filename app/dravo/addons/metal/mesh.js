/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Metal's members as a GLB for the shared scene (dravo.scene.insertGlb). DOM-free.
 *
 *   outline(profile)       the section's outline in its own plane (metres; u across, v along the depth), holes apart:
 *                          I, Z, C (lipped), O (hollow square: outer and inner), L (equal angle, its centre of mass on the line), R (round bar, 12 sides)
 *   memberMesh(member)     the section carried along the member: closed, the end caps cut into triangles (ear clipping)
 *   pieceMesh(piece)       a piece of a surface (clad.js): flat or folded, its top straight or sloping, its openings cut out, closed
 *   plateMesh, boltMesh    the joints' plates and bolt sets (joints.js)
 *   sheetMesh(sheet)       a container's or a deck's steel sheet (a piece whose thickness is in mm)
 *   hallGlb(hall, name)    → Uint8Array: one node per member (its id, profile and length in the name) under one node per role,
 *                          the cladding and what stands in its openings by group; one material per role; Y up as glTF wants (Dravo's importer turns it back to Z up)
 */
import { profile, ROLES } from './engine.js';
import { sub, unit, cross } from './geom.js';
import { axes } from './joints.js';

const MM = 0.001;

/** The outline (counter-clockwise) and, for a hollow section, the inner ring (clockwise). */
export function outline(p) {
  const h = p.h * MM, b = p.b * MM;
  if (p.shape === 'I') {
    const tw = p.tw * MM, tf = p.tf * MM, H = h / 2, B = b / 2, W = tw / 2;
    return { outer: [[-B, -H], [B, -H], [B, -H + tf], [W, -H + tf], [W, H - tf], [B, H - tf], [B, H], [-B, H], [-B, H - tf], [-W, H - tf], [-W, -H + tf], [-B, -H + tf]] };
  }
  if (p.shape === 'C') {
    // web at the left, flanges to the right, lips turned in; centred on the flange width
    const t = p.t * MM, l = p.lip * MM, H = h / 2, c = b / 2;
    return { outer: [[0, -H], [b, -H], [b, -H + l], [b - t, -H + l], [b - t, -H + t], [t, -H + t], [t, H - t], [b - t, H - t], [b - t, H - l], [b, H - l], [b, H], [0, H]].map(([u, v]) => [u - c, v]) };
  }
  if (p.shape === 'Z') {
    // web in the middle, the top flange to +u, the bottom one to −u, each lip turned toward the web's side
    const t = p.t * MM, l = p.lip * MM, H = h / 2, w = t / 2;
    return { outer: [[-b, -H], [w, -H], [w, H - t], [b - t, H - t], [b - t, H - l], [b, H - l], [b, H], [-w, H], [-w, -H + t], [-b + t, -H + t], [-b + t, -H + l], [-b, -H + l]] };
  }
  if (p.shape === 'L') {
    // the heel at the lower left, the legs along +u and +v
    const t = p.t * MM, e = (h * t * t / 2 + (h - t) * t * (h + t) / 2) / (h * t + (h - t) * t);
    return { outer: [[0, 0], [h, 0], [h, t], [t, t], [t, h], [0, h]].map(([u, v]) => [u - e, v - e]) };
  }
  if (p.shape === 'O') {
    const t = p.t * MM, B = b / 2, H = h / 2;
    return { outer: [[-B, -H], [B, -H], [B, H], [-B, H]], inner: [[-B + t, -H + t], [B - t, -H + t], [B - t, H - t], [-B + t, H - t]] };
  }
  if (p.shape === 'F') { const B = b / 2, H = h / 2; return { outer: [[-B, -H], [B, -H], [B, H], [-B, H]] }; }
  const r = (p.d || p.h) * MM / 2, n = 12;
  return { outer: [...Array(n).keys()].map((i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)]) };
}

const area2 = (pts) => pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
/** Triangles of a simple polygon (indices into it), by ear clipping. */
export function earcut2(pts) {
  const idx = pts.map((_, i) => i);
  if (area2(pts) < 0) idx.reverse();
  const tris = [];
  const inTri = (p, a, b, c) => {
    const s = (x, y, z) => (x[0] - z[0]) * (y[1] - z[1]) - (y[0] - z[0]) * (x[1] - z[1]);
    const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < 1000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      const a = pts[ia], b = pts[ib], c = pts[ic];
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 1e-12) continue;   // reflex or flat
      if (idx.some((j) => j !== ia && j !== ib && j !== ic && inTri(pts[j], a, b, c) && !(pts[j][0] === a[0] && pts[j][1] === a[1]) && !(pts[j][0] === c[0] && pts[j][1] === c[1]))) continue;
      tris.push([ia, ib, ic]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}


const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** A bar bent along a line of points (a cage's hoop): its section carried round, turned with the line. */
function pathMesh(m, p) {
  const { outer } = outline(p), v = unit(m.depth), n = outer.length, positions = [], indices = [], ccw = area2(outer) > 0, P = m.path;
  P.forEach((q, i) => {
    const t = unit(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)])), u = cross(v, t);
    for (const [a, b] of outer) positions.push(...[0, 1, 2].map((k) => q[k] + u[k] * a + v[k] * b));
  });
  for (let r = 0; r < P.length - 1; r++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = r * n + i, b = r * n + j;
    if (ccw) indices.push(a, b, b + n, a, b + n, a + n); else indices.push(a, b + n, b, a, a + n, b + n);
  }
  const end = (P.length - 1) * n;
  for (const [a, b, c] of earcut2(outer)) { if (ccw) indices.push(a, c, b, end + a, end + b, end + c); else indices.push(a, b, c, end + a, end + c, end + b); }
  return { positions, indices };
}
/** A member's closed mesh in Dravo's axes (Z up): { positions: [x,y,z,…], indices }. */
export function memberMesh(m) {
  const p = profile(m.profile);
  if (!p) return null;
  if (m.path) return pathMesh(m, p);
  const { axis, u, v } = axes(m);
  const { outer, inner } = outline(p);
  const positions = [], indices = [];
  const ring = (pts) => {
    const start = positions.length / 3;
    for (const e of ['a', 'b']) for (const [s, t] of pts) {
      const q = [0, 1, 2].map((i) => m[e][i] + u[i] * s + v[i] * t), cut = m.ends?.[e];
      // an end cut by a joint's plane: the point slides along the member to it
      const k = cut ? dot(sub(cut.p, q), cut.n) / dot(axis, cut.n) : 0;
      positions.push(q[0] + axis[0] * k, q[1] + axis[1] * k, q[2] + axis[2] * k);
    }
    return start;
  };
  const sides = (start, n, flip) => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a0 = start + i, a1 = start + j, b0 = start + n + i, b1 = start + n + j;
      if (flip) indices.push(a0, b1, a1, a0, b0, b1); else indices.push(a0, a1, b1, a0, b1, b0);
    }
  };
  const o = ring(outer);
  const ccw = area2(outer) > 0;
  sides(o, outer.length, !ccw);
  if (inner) {
    // both rings counter-clockwise, corner k by corner k: the inside faces turned in, the ends as four quads each
    const i0 = ring(inner);
    sides(i0, inner.length, ccw);
    for (const [base, flip] of [[0, true], [outer.length, false]]) {
      for (let k = 0; k < 4; k++) {
        const o1 = o + base + k, o2 = o + base + ((k + 1) % 4), n1 = i0 + base + k, n2 = i0 + base + ((k + 1) % 4);
        if (flip) indices.push(o1, n2, o2, o1, n1, n2); else indices.push(o1, o2, n2, o1, n2, n1);
      }
    }
  } else {
    for (const [tri, base, flip] of earcut2(outer).flatMap((t) => [[t, 0, true], [t, outer.length, false]])) {
      const [x, y, z] = tri.map((k) => o + base + k);
      if (flip === ccw) indices.push(x, z, y); else indices.push(x, y, z);
    }
  }
  return { positions, indices };
}

/**
 * A surface piece's closed mesh (Z up). The near face is cut into cells between its lines (us) and its heights (rows, the top line);
 * the cells of an opening are left out; the far face is the same moved out by the thickness; wherever a cell ends with no neighbour
 * a side closes the two.
 */
export function pieceMesh(p) {
  const positions = [], indices = [], lines = [], ids = new Map(), n = p.us.length, m = p.rows.length;
  const vertex = (k, z, side) => {
    const key = `${k}|${Math.round(z * 1e6)}|${side}`;
    if (!ids.has(key)) {
      ids.set(key, positions.length / 3);
      lines.push(side ? k : ~k);
      const w = p.offs[k] + side * p.t;
      for (let a = 0; a < 3; a++) positions.push(p.o[a] + p.run[a] * p.us[k] + p.rise[a] * z + p.out[a] * w);
    }
    return ids.get(key);
  };
  const c = cross(p.run, p.rise), flip = c[0] * p.out[0] + c[1] * p.out[1] + c[2] * p.out[2] > 0;   // the near face looks away from `out`
  const edges = new Map();
  const tri = (x, y, z) => {
    const v = [x, y, z].map(([k, h]) => vertex(k, h, 0));
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) return;
    const far = [x, y, z].map(([k, h]) => vertex(k, h, 1));
    if (flip) { indices.push(v[0], v[2], v[1], far[0], far[1], far[2]); } else { indices.push(v[0], v[1], v[2], far[0], far[2], far[1]); }
    const o = flip ? [0, 2, 1] : [0, 1, 2];
    for (let i = 0; i < 3; i++) { const from = o[i], to = o[(i + 1) % 3]; edges.set(v[from] + '>' + v[to], [v[from], v[to], far[from], far[to]]); }
  };
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) {
    if (p.gone.has(`${i},${j}`)) continue;
    const at = (k, v) => [k, Math.min(v, p.tops[k])], low = p.rows[j], up = p.rows[j + 1] ?? Infinity;
    const A = at(i, low), B = at(i + 1, low), C = at(i + 1, up), D = at(i, up);
    tri(A, B, C); tri(A, C, D);
  }
  const skin = indices.length;   // what follows are the sides
  for (const [key, [a, b, fa, fb]] of edges) {
    if (edges.has(key.split('>').reverse().join('>'))) continue;
    indices.push(b, a, fa, b, fa, fb);
  }
  return { positions, indices, skin, lines };
}
/**
 * A folded piece with normals that run smoothly over its folds and break at its sides: the model draws a line where normals break,
 * so the sheet shows its folds by light and only its own edges as lines (a hall in trapezoidal sheet would be black with them).
 */
export function softMesh(p, mesh = pieceMesh(p)) {
  if (!p.offs.some(Boolean)) return mesh;
  const seg = p.us.slice(1).map((u, i) => { const du = u - p.us[i], d = p.offs[i + 1] - p.offs[i], l = Math.hypot(du, d); return [-d / l, du / l]; });   // in (run, out)
  const at = p.us.map((_, k) => { const a = seg[k - 1] || seg[k], b = seg[k] || a, x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [0, 1, 2].map((q) => (p.run[q] * x + p.out[q] * y) / l); });
  const positions = [], normals = [], indices = [], ids = new Map(), pt = (v) => mesh.positions.slice(3 * v, 3 * v + 3);
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const t = [mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]];
    const flat = i < mesh.skin ? null : unit(cross(sub(pt(t[1]), pt(t[0])), sub(pt(t[2]), pt(t[0]))));
    for (const v of t) {
      const k = mesh.lines[v], n = flat || (k < 0 ? at[~k].map((x) => -x) : at[k]);
      const key = flat ? `${v}|${n.map((x) => Math.round(x * 1e3)).join()}` : v;
      if (!ids.has(key)) { ids.set(key, positions.length / 3); positions.push(...pt(v)); normals.push(...n); }
      indices.push(ids.get(key));
    }
  }
  return { positions, normals, indices };
}
const metres = (s) => ({ ...s, t: s.t * MM });
export const sheetMesh = (s) => pieceMesh(metres(s));

/** Closed prisms added to a mesh: an outline (points in space, counter-clockwise seen from where `up` points) carried along `up`. */
function prism(mesh, ring, up, tris) {
  const o = mesh.positions.length / 3, n = ring.length;
  for (const k of [0, 1]) for (const q of ring) mesh.positions.push(q[0] + up[0] * k, q[1] + up[1] * k, q[2] + up[2] * k);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; mesh.indices.push(o + i, o + j, o + n + j, o + i, o + n + j, o + n + i); }
  for (const [a, b, c] of tris) mesh.indices.push(o + a, o + c, o + b, o + n + a, o + n + b, o + n + c);
}
/** A joint's plate (joints.js); its holes are in the lists, under the bolts here. */
export function plateMesh(p) {
  const mesh = { positions: [], indices: [] };
  const right = dot(cross(p.x, p.y), p.n) > 0 === area2(p.poly) > 0, poly = right ? p.poly : [...p.poly].reverse();
  const ring = poly.map(([u, v]) => [0, 1, 2].map((i) => p.o[i] + p.x[i] * u + p.y[i] * v));
  prism(mesh, ring, p.n.map((q) => q * p.t * MM), earcut2(poly).map(([a, b, c]) => (right ? [a, b, c] : [a, c, b])));
  return mesh;
}
/** A bolt set as one mesh: a head and a nut on each bolt; an anchor: its rod in the ground and the nut on the plate. */
export function boltMesh(b) {
  const mesh = { positions: [], indices: [] }, D = b.d * MM, z = unit(b.axis), x = unit(Math.abs(z[2]) < 0.9 ? cross([0, 0, 1], z) : [1, 0, 0]), y = cross(z, x);
  const stub = (q, from, to, r) => {
    const ring = [...Array(6).keys()].map((k) => { const a = Math.PI * k / 3; return [0, 1, 2].map((i) => q[i] + z[i] * from + r * (Math.cos(a) * x[i] + Math.sin(a) * y[i])); });
    prism(mesh, ring, z.map((v) => v * (to - from)), [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]]);
  };
  for (const q of b.at) {
    stub(q, b.to, b.to + 0.8 * D, 0.866 * D);
    if (b.kind === 'anchor') stub(q, b.from, b.to, 0.5 * D); else stub(q, b.from - 0.65 * D, b.from, 0.866 * D);
  }
  return mesh;
}

/** Steel colours by role (linear RGB): frames dark grey, secondary steel galvanised, bracing darker. */
const COLOURS = {
  column: [0.12, 0.14, 0.17], rafter: [0.12, 0.14, 0.17], windColumn: [0.15, 0.17, 0.2], doorHeader: [0.15, 0.17, 0.2],
  purlin: [0.55, 0.57, 0.6], girt: [0.55, 0.57, 0.6], eaveStrut: [0.4, 0.42, 0.45], brace: [0.08, 0.08, 0.08],
  collar: [0.15, 0.17, 0.2], floorBeam: [0.12, 0.14, 0.17],
  post: [0.2, 0.05, 0.03], bottomRail: [0.2, 0.05, 0.03], topRail: [0.2, 0.05, 0.03], endRail: [0.2, 0.05, 0.03], crossMember: [0.1, 0.1, 0.11],
  trimmer: [0.55, 0.57, 0.6], transom: [0.15, 0.17, 0.2], roof: [0.1, 0.11, 0.13], wall: [0.72, 0.73, 0.72], glass: [0.58, 0.71, 0.79], frame: [0.05, 0.055, 0.06], leaf: [0.3, 0.33, 0.36],
  plate: [0.2, 0.22, 0.26], bolt: [0.62, 0.6, 0.52],
  sheet: [0.36, 0.1, 0.05], deck: [0.3, 0.32, 0.35],
  leg: [0.5, 0.52, 0.55], horizontal: [0.5, 0.52, 0.55], diagonal: [0.55, 0.57, 0.6], deckBeam: [0.4, 0.42, 0.45], railing: [0.75, 0.45, 0.03], stringer: [0.4, 0.42, 0.45], rung: [0.4, 0.42, 0.45], hoop: [0.75, 0.45, 0.03], cageStrip: [0.75, 0.45, 0.03],
};

/**
 * A member that carries the cladding, its flange against it (side 1: along its depth direction, −1: the other way) without lines: the
 * view draws edges a little in front of the faces, and through a thin sheet that flange's two would show as dots. Nobody sees it bare.
 */
export function quietMesh(m, side = 1) {
  const mesh = memberMesh(m), p = mesh && profile(m.profile);
  if (!p) return mesh;
  const { outer, inner } = outline(p), far = side * Math.max(...outer.map((q) => side * q[1])), deep = (p.t || p.tf || 0) * MM * 1.01;
  const positions = [], normals = [], indices = [], pt = (v) => mesh.positions.slice(3 * v, 3 * v + 3);
  const flat = (i) => unit(cross(sub(pt(mesh.indices[i + 1]), pt(mesh.indices[i])), sub(pt(mesh.indices[i + 2]), pt(mesh.indices[i]))));
  // the sides come first in the mesh, ring by ring, two triangles each: which of them lie in the flange (its outer and its inner face)
  const sides = [];
  let v0 = 0;
  for (const ring of [outer, inner].filter(Boolean)) {
    const n = ring.length, first = sides.length, on = (i) => Math.abs(ring[i % n][1] - far) <= deep;
    for (let i = 0; i < n; i++) sides.push({ v0, n, i, first, hidden: on(i) && on(i + 1) });
    v0 += 2 * n;
  }
  const facing = sides.map((_, k) => flat(6 * k));
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const s = sides[Math.floor(i / 6)], own = flat(i);
    for (let k = 0; k < 3; k++) {
      const v = mesh.indices[i + k];
      positions.push(...pt(v)); indices.push(indices.length);
      normals.push(...(s?.hidden ? facing[s.first + ((v - s.v0) % s.n === s.i ? s.i + s.n - 1 : s.i + 1) % s.n] : own));   // the hidden side takes its neighbours' normals: no break, no line
    }
  }
  return { positions, normals, indices };
}

/** What covers the building and stands in its openings, by group; the glass takes Dravo's own glass (GLASS_PAINT) in the model. */
const COVER = { roof: 'Dam örtüyü', wall: 'Divar örtüyü', glass: 'Şüşə', frame: 'Çərçivələr', leaf: 'Qapı və darvaza' };
export const GLASS_PAINT = { [COVER.glass]: 'mat:glass-clear' };

/** The hall as GLB bytes. */
export function hallGlb(hall, name = 'Dravo Metal') {
  // thin sheet is drawn at least 6 mm thick: thinner, its two faces run into each other in a view of the whole building (the lists keep the real one)
  const drawn = (p) => softMesh({ ...p, t: Math.max(p.t, 6 * MM) });
  const box = hall.spec.kind === 'container', behind = new Set(box ? ['trimmer'] : hall.clad ? ['purlin', 'girt', 'trimmer', 'transom'] : []);
  const steel = (m) => (behind.has(m.role) ? quietMesh(m, box ? -1 : 1) : memberMesh(m));
  const groups = Object.keys(ROLES).map((role) => ({ role, label: ROLES[role], items: hall.members.filter((m) => m.role === role).map((m) => ({
    id: m.id, name: `${m.id} · ${m.profile} · ${m.length.toFixed(2)} m`, mesh: steel(m), extras: { id: m.id, role, profile: m.profile, length: m.length } })) }));
  groups.push({ role: hall.spec.kind === 'tower' ? 'deck' : 'sheet', label: 'Təbəqələr', items: (hall.sheets || []).map((s) => ({
    id: s.id, name: `${s.id} · ${s.name} · ${s.w}×${s.h}×${s.t}`, mesh: drawn(metres(s)), extras: { id: s.id, role: 'sheet', size: [s.w, s.h, s.t] } })) });
  groups.push({ role: 'plate', label: 'Birləşmə lövhələri', items: hall.plates.filter((p) => p.poly).map((p) => ({ id: p.id, name: `${p.id} · ${p.name} · ${p.w}×${p.l}×${p.t}`, mesh: plateMesh(p), extras: { id: p.id, role: 'plate', size: [p.w, p.l, p.t], on: p.on } })) });
  groups.push({ role: 'bolt', label: 'Boltlar', items: (hall.bolts || []).map((b) => ({ id: b.id, name: `${b.id} · ${b.count}×M${b.d}×${b.len}`, mesh: boltMesh(b), extras: { id: b.id, role: b.kind, size: [b.d, b.len], grade: b.grade, count: b.count } })) });
  const cover = [...(hall.clad?.panels || []), ...(hall.clad?.fittings || [])];
  for (const [role, label] of Object.entries(COVER)) groups.push({ role, label, items: cover.filter((p) => p.group === role).map((p) => ({
    id: p.id, name: `${p.id} · ${p.name} · ${p.w}×${p.h}`, mesh: drawn(p), extras: { id: p.id, role, size: [p.w, p.h, Math.round(p.t * 1e4) / 10] } })) });
  const gltf = { asset: { version: '2.0', generator: 'Dravo Metal' }, scene: 0, scenes: [{ name, nodes: [] }], nodes: [],
    meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
  const chunks = [];
  let offset = 0;
  const pushView = (typed, target) => {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const pad = (4 - (bytes.length % 4)) % 4;
    chunks.push(bytes, new Uint8Array(pad));
    gltf.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    offset += bytes.length + pad;
    return gltf.bufferViews.length - 1;
  };
  for (const { role, label, items } of groups) {
    if (!items.length) continue;
    const mat = gltf.materials.push({ name: label, pbrMetallicRoughness: { baseColorFactor: [...COLOURS[role], 1], metallicFactor: 0.6, roughnessFactor: 0.5 } }) - 1;
    const group = gltf.nodes.push({ name: label, children: [] }) - 1;
    gltf.scenes[0].nodes.push(group);   // the role groups straight under the hall (insertGlb names the hall)
    for (const { id, name: itemName, mesh, extras } of items) {
      if (!mesh) continue;
      // Z up → Y up: (x, y, z) → (x, z, −y)
      const pos = new Float32Array(mesh.positions.length);
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < pos.length; i += 3) {
        const q = [mesh.positions[i], mesh.positions[i + 2], -mesh.positions[i + 1]];
        for (let k = 0; k < 3; k++) { pos[i + k] = q[k]; min[k] = Math.min(min[k], q[k]); max[k] = Math.max(max[k], q[k]); }
      }
      const pv = pushView(pos, 34962), iv = pushView(new Uint32Array(mesh.indices), 34963);
      const pa = gltf.accessors.push({ bufferView: pv, componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max }) - 1;
      const ia = gltf.accessors.push({ bufferView: iv, componentType: 5125, count: mesh.indices.length, type: 'SCALAR' }) - 1;
      const attributes = { POSITION: pa };
      if (mesh.normals) {
        const nor = new Float32Array(mesh.normals.length);
        for (let i = 0; i < nor.length; i += 3) { nor[i] = mesh.normals[i]; nor[i + 1] = mesh.normals[i + 2]; nor[i + 2] = -mesh.normals[i + 1]; }
        attributes.NORMAL = gltf.accessors.push({ bufferView: pushView(nor, 34962), componentType: 5126, count: nor.length / 3, type: 'VEC3' }) - 1;
      }
      const me = gltf.meshes.push({ name: id, primitives: [{ attributes, indices: ia, material: mat }] }) - 1;
      const node = gltf.nodes.push({ name: itemName, mesh: me, extras: { dravoMetal: extras } }) - 1;
      gltf.nodes[group].children.push(node);
    }
  }
  gltf.buffers.push({ byteLength: offset });
  const json = new TextEncoder().encode(JSON.stringify(gltf));
  const jpad = (4 - (json.length % 4)) % 4;
  const total = 12 + 8 + json.length + jpad + 8 + offset;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, json.length + jpad, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20); out.fill(0x20, 20 + json.length, 20 + json.length + jpad);
  let at = 20 + json.length + jpad;
  dv.setUint32(at, offset, true); dv.setUint32(at + 4, 0x004e4942, true);
  at += 8;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
