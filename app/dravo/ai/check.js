/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/ai/check.js: would this model hold in the real world? Its volume and mass, whether it stands by itself and how far it
 * can lean before it falls, how thin its thinnest wall is, whether a printer can make it and what it would need. Plain numbers
 * on a printer mesh (print3d.js: millimetres, Z up), no DOM; the measuring tools are handed in, so a test runs it in Node.
 *
 *   MATTER                                   what it can be made of: density (kg/m³), the thinnest wall that holds (mm), printed or not
 *   massOf(mesh)                             → { volume (mm³), center [x, y, z] (mm) } of a closed mesh
 *   standing(mesh, center)                   → { stands, lean (degrees it can tip before it falls, 0 when it falls), area (mm² it stands on) }
 *   closeTs(mesh)                            → the mesh with its T-joints closed: where a corner lies on another triangle's side, that triangle is split there
 *   checkMesh({ weld, printCheck, wallThickness }, mesh, { matter, bed, wall }) → the report check_model gives (sizes in mm, mass in kg)
 */
export const MATTER = Object.freeze({
  pla: { density: 1240, wall: 0.8, printed: true }, petg: { density: 1270, wall: 0.8, printed: true }, abs: { density: 1040, wall: 0.8, printed: true }, resin: { density: 1120, wall: 0.5, printed: true }, nylon: { density: 1140, wall: 0.8, printed: true },
  steel: { density: 7850, wall: 0.5 }, aluminium: { density: 2700, wall: 0.8 }, brass: { density: 8500, wall: 0.5 }, concrete: { density: 2400, wall: 40 }, brick: { density: 1800, wall: 60 }, stone: { density: 2600, wall: 20 },
  oak: { density: 720, wall: 3 }, pine: { density: 500, wall: 3 }, plywood: { density: 680, wall: 3 }, mdf: { density: 750, wall: 3 }, glass: { density: 2500, wall: 3 },
});

export function massOf({ positions: P, indices: I }) {
  let v = 0, x = 0, y = 0, z = 0;
  const o = [P[0] || 0, P[1] || 0, P[2] || 0];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ax = P[a] - o[0], ay = P[a + 1] - o[1], az = P[a + 2] - o[2], bx = P[b] - o[0], by = P[b + 1] - o[1], bz = P[b + 2] - o[2], cx = P[c] - o[0], cy = P[c + 1] - o[1], cz = P[c + 2] - o[2];
    const w = (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    v += w; x += w * (ax + bx + cx) / 4; y += w * (ay + by + cy) / 4; z += w * (az + bz + cz) / 4;
  }
  return { volume: v, center: Math.abs(v) > 1e-9 ? [x / v + o[0], y / v + o[1], z / v + o[2]] : null };
}

export function closeTs(mesh, tol = 1.5e-3) {
  const P = mesh.positions;
  let T = [];
  for (let t = 0; t < mesh.indices.length / 3; t++) T.push([mesh.indices[t * 3], mesh.indices[t * 3 + 1], mesh.indices[t * 3 + 2], t]);
  let changed = false;
  for (let pass = 0; pass < 6; pass++) {
    const has = new Map();
    for (const [a, b, c] of T) for (const [u, v] of [[a, b], [b, c], [c, a]]) has.set(`${u}>${v}`, (has.get(`${u}>${v}`) || 0) + 1);
    const lone = (u, v) => !has.get(`${v}>${u}`), loose = new Set();
    for (const [a, b, c] of T) for (const [u, v] of [[a, b], [b, c], [c, a]]) if (lone(u, v)) { loose.add(u); loose.add(v); }
    if (!loose.size || loose.size > 20000) break;
    const pts = [...loose], next = [];
    let cut = false;
    for (const tri of T) {
      let done = false;
      for (let k = 0; k < 3 && !done; k++) {
        const u = tri[k], v = tri[(k + 1) % 3], w = tri[(k + 2) % 3];
        if (!lone(u, v)) continue;
        const o = [P[u * 3], P[u * 3 + 1], P[u * 3 + 2]], d = [P[v * 3] - o[0], P[v * 3 + 1] - o[1], P[v * 3 + 2] - o[2]], l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, on = [];
        for (const p of pts) {
          if (p === u || p === v || p === w) continue;
          const q = [P[p * 3] - o[0], P[p * 3 + 1] - o[1], P[p * 3 + 2] - o[2]], s = (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / l2;
          if (s > 1e-9 && s < 1 - 1e-9 && Math.hypot(q[0] - s * d[0], q[1] - s * d[1], q[2] - s * d[2]) <= tol) on.push([s, p]);
        }
        if (!on.length) continue;
        const line = [u, ...on.sort((x, y) => x[0] - y[0]).map((x) => x[1]), v];
        for (let i = 0; i + 1 < line.length; i++) next.push([line[i], line[i + 1], w, tri[3]]);
        done = cut = true;
      }
      if (!done) next.push(tri);
    }
    if (!cut) break;
    T = next; changed = true;
  }
  if (!changed) return mesh;
  return { ...mesh, indices: Uint32Array.from(T.flatMap((t) => [t[0], t[1], t[2]])), ...(mesh.colors ? { colors: T.map((t) => mesh.colors[t[3]]) } : {}), ...(mesh.groups ? { groups: Int32Array.from(T.map((t) => mesh.groups[t[3]])) } : {}) };
}

/** The convex outline of points [x, y], counter-clockwise. */
export function outline(pts) {
  const s = [...new Map(pts.map((p) => [`${Math.round(p[0] * 1e3)},${Math.round(p[1] * 1e3)}`, p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (s.length < 3) return s;
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const half = (list) => { const h = []; for (const p of list) { while (h.length > 1 && turn(h.at(-2), h.at(-1), p) <= 1e-12) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(s), ...half(s.slice().reverse())];
}

export function standing({ positions: P }, center) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 2; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); }
  if (!center || !Number.isFinite(lo)) return { stands: null, lean: null, area: 0 };
  const near = Math.max(0.05, (hi - lo) * 5e-4), feet = [];
  for (let i = 0; i < P.length; i += 3) if (P[i + 2] <= lo + near) feet.push([P[i], P[i + 1]]);
  const h = outline(feet), up = center[2] - lo;
  if (h.length < 3) return { stands: false, lean: 0, area: 0 };   // on a point or an edge
  let area = 0, least = Infinity;
  h.forEach((a, i) => {
    const b = h[(i + 1) % h.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    area += (a[0] * b[1] - b[0] * a[1]) / 2;
    least = Math.min(least, ((b[0] - a[0]) * (center[1] - a[1]) - (b[1] - a[1]) * (center[0] - a[0])) / l);   // inside: more than 0
  });
  const lean = least > 0 ? Math.atan2(least, Math.max(up, 1e-6)) * 180 / Math.PI : 0;
  return { stands: least > 0, lean: Math.round(lean * 10) / 10, area };
}

const r = (x, n = 2) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** n) / 10 ** n);
/** What each finding means and what mends it, for the AI to say in the user's language. */
const MEANS = {
  empty: 'nothing to check', open: 'holes in the surface: not a closed solid', nonmanifold: 'edges where three or more faces meet', flipped: 'faces turned the wrong way', inverted: 'a part is inside out', selfintersect: 'a part passes through itself',
  overlap: 'separate parts overlap or touch: right for an assembly; for one printed or cast piece, join them', touch: 'parts only touch along a face', tiny: 'smaller than 1 mm: check the unit', bed: 'larger than the printer\'s bed: scale it or split it', nobase: 'nothing flat lies on the bed', overhang: 'steep undersides need support', degenerate: 'triangles without area were left out', unchecked: 'too big to test wholly for self-intersection',
};
const MENDS = { open: 'repair', flipped: 'repair', inverted: 'repair', nonmanifold: 'repair', degenerate: 'repair', overlap: 'join', selfintersect: 'join' };

export function checkMesh({ weld, printCheck, wallThickness }, raw, { matter = 'pla', bed = null, wall = null } = {}) {
  const M = MATTER[matter] || MATTER.pla, print = bed || (M.printed ? [256, 256, 256] : null), min = wall || M.wall;
  const rep = printCheck(closeTs(weld(raw)), { bed: print, overhang: 45 }), mesh = rep.mesh || weld(raw);
  const closed = !rep.open && !rep.nonManifold && rep.triangles > 0;
  const m = closed ? massOf(mesh) : { volume: null, center: null }, st = standing(mesh, m.center);
  let thin = null;
  if (closed && rep.triangles <= 400000) {
    const w = wallThickness(mesh, { min, maxRays: 12000 }), real = w.regions.filter((q) => q.area >= 2 * min * min);   // a smaller patch is an edge or a corner, not a wall
    thin = { ...(real.length ? { thinnest: r(Math.min(...real.map((q) => q.thinnest))) } : w.regions.length ? {} : { thinnest: r(w.thinnest) }), limit: min, places: real.slice(0, 5).map((q) => ({ thickness: r(q.thinnest), at: q.at.map((x) => r(x, 1)), area: r(q.area, 1) })), count: real.length };
  }
  const findings = [];
  const add = (level, kind, n, at) => findings.push({ level, kind, means: MEANS[kind] || kind, ...(n ? { count: n } : {}), ...(at?.length ? { at: [...new Map(at.map((p) => p.map((x) => r(x, 1))).map((p) => [p.join(), p])).values()].slice(0, 3) } : {}), ...(MENDS[kind] ? { fix: MENDS[kind] } : {}) });
  for (const p of rep.problems) add('error', p.kind, p.n, p.at);
  for (const w of rep.warnings) if (M.printed || bed || !['bed', 'nobase', 'overhang'].includes(w.kind)) add('warning', w.kind, w.n, w.at);
  if (thin?.count) findings.push({ level: 'warning', kind: 'thin', means: `walls or sharp edges thinner than ${min} mm (${matter}); a screw thread's crests count too`, count: thin.count, at: thin.places.slice(0, 3).map((p) => p.at) });
  if (st.stands === false) findings.push({ level: 'warning', kind: 'falls', means: 'it does not stand by itself: its centre of mass is not over what it stands on' });
  else if (st.stands && st.lean < 8) findings.push({ level: 'warning', kind: 'unsteady', means: `it falls when tipped ${st.lean} degrees` });
  return {
    ok: !findings.some((f) => f.level === 'error'), solid: closed, made_of: matter,
    size_mm: rep.size?.map((x) => r(x)) || null, volume_cm3: m.volume == null ? null : r(m.volume / 1000, 3), area_cm2: r(rep.area / 100, 2), mass_kg: m.volume == null ? null : r(m.volume / 1e9 * M.density, 4),
    center_of_mass_mm: m.center?.map((x) => r(x, 1)) || null, stands: st.stands, lean_deg: st.lean, pieces: rep.shells, triangles: rep.triangles, walls: thin, ...(print ? { support_area_cm2: r(rep.overhangArea / 100, 2) } : {}), findings,
  };
}
