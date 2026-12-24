/* SPDX-License-Identifier: Apache-2.0 */
/**
 * concept.js: a Dravo sketch as a Dravo BIM concept (docs/plans/dravo-bim-plan.md, phase A). No DOM: the tests run it in Node.
 *
 * THE MAPPING. Every top-level group or component that is not hidden (or only the selected ones) is read by its tag, else
 * by its name (Azerbaijani, English or Russian words, case ignored):
 *   Otaq / Zona / Room / Zone / Комната      → a room zone of the storey its base stands on (its outline: a partition and an IfcSpace)
 *   Qapı / Door / Дверь                       → a door at the middle of its box (width: its longer side; height: its own)
 *   Pəncərə / Window / Окно                   → a window (the sill: its base above its storey's floor)
 *   Sütun / Column / Колонна                  → a column at the middle of its box
 *   BIM                                       → left out (a building Dravo BIM made earlier, "BIM — Dravo" or, in older files, "BIM — 3DGEN")
 *   anything else                             → building mass
 * The masses are cut every `floorHeight` from the lowest base: at each storey the largest outline is its footprint, the others
 * its facade projections (`extrusions`). A flat shape drawn on the ground (no height) counts as a mass `floors` storeys high.
 * Points are rounded to millimetres, collinear ones dropped, wound anticlockwise; the whole plan is moved so its lowest corner
 * is (0, 0) and `origin` says by how much, to put the building back where it was drawn.
 *
 *   conceptFromModel(model, { iids, floorHeight, floors, roof, name }) -> { concept, origin {x, y, z}, report }
 *     concept = { name, roof, storeys [{ name, height, footprint [[x, y]], extrusions [{ points }], zones [{ name, points }],
 *                 openings [{ kind, x, y, width, height, sill? }], columns [[x, y]] }] }  (what the BIM engine's /api/concept/build reads)
 *     report  = { masses, zones, openings, columns, skipped [names], notes [codes: 'no-mass', 'flat', 'loops'] }
 *   orthogonal(points) -> true when every side runs along x or y (the BIM engine's room planner takes such an outline)
 *   roleOf(text) -> 'zone' | 'door' | 'window' | 'column' | 'bim' | 'mass'
 */
import { placementTris } from '../../../print-solid.js';
import { sectionAt } from '../../../massing/solid.js';

export const DEFAULT_STOREY_HEIGHT = 3.2;   // metres: the BIM engine's own default floor to floor
export const ROOFS = ['hip', 'gable', 'flat', 'shed', 'mansard', 'barrel'];

const ROLES = [
  ['bim', /^\s*bim\b|3dgen/i],
  ['zone', /ota[qğg]|zona|\broom|\bzone|комнат|зона|space/i],
  ['door', /qap[ıi]|\bdoor|двер/i],
  ['window', /p[əe]nc[əe]r[əe]|window|окн|окно/i],
  ['column', /s[üu]tun|column|колонн|pillar/i],
];

/** What a placement stands for, from its tag or name. */
export function roleOf(text) {
  const s = String(text || '');
  for (const [role, re] of ROLES) if (re.test(s)) return role;
  return 'mass';
}

const r3 = (v) => Math.round(v * 1000) / 1000;
const area2 = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a.x * b.y - b.x * a.y; } return s / 2; };

function boxOf(tris) {
  const b = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
  for (const t of tris) for (const p of t) {
    if (p[0] < b.x0) b.x0 = p[0]; if (p[0] > b.x1) b.x1 = p[0];
    if (p[1] < b.y0) b.y0 = p[1]; if (p[1] > b.y1) b.y1 = p[1];
    if (p[2] < b.z0) b.z0 = p[2]; if (p[2] > b.z1) b.z1 = p[2];
  }
  return b;
}

/** A loop rounded to millimetres, without repeated or collinear points, anticlockwise; [] when nothing closed is left. */
function tidyLoop(loop) {
  let P = [];
  for (const p of loop) {
    const q = { x: r3(p.x), y: r3(p.y) };
    const last = P[P.length - 1];
    if (!last || Math.abs(last.x - q.x) > 1e-9 || Math.abs(last.y - q.y) > 1e-9) P.push(q);
  }
  if (P.length > 1 && P[0].x === P[P.length - 1].x && P[0].y === P[P.length - 1].y) P.pop();
  for (let changed = true; changed && P.length >= 3;) {
    changed = false;
    for (let i = 0; i < P.length; i++) {
      const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length];
      const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      const l = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      if (Math.abs(cr) / l < 2e-3) { P.splice(i, 1); changed = true; break; }   // within 2 mm of the line through its neighbours
    }
  }
  if (P.length < 3 || Math.abs(area2(P)) < 1e-4) return [];
  if (area2(P) < 0) P.reverse();
  return P;
}

/** The outlines of a flat shape (every point at one height): its edges used by one triangle only, chained into loops. */
function flatLoops(tris) {
  const q = 1e-6, key = (p) => Math.round(p[0] / q) + ',' + Math.round(p[1] / q);
  const edges = new Map(), pts = new Map();
  for (const t of tris) for (let i = 0; i < 3; i++) {
    const a = t[i], b = t[(i + 1) % 3], ka = key(a), kb = key(b);
    if (ka === kb) continue;
    pts.set(ka, a); pts.set(kb, b);
    const k = ka < kb ? ka + '|' + kb : kb + '|' + ka;
    const e = edges.get(k);
    if (e) e.n++; else edges.set(k, { a: ka, b: kb, n: 1 });
  }
  const next = new Map();
  for (const e of edges.values()) if (e.n === 1) { (next.get(e.a) || next.set(e.a, []).get(e.a)).push(e.b); (next.get(e.b) || next.set(e.b, []).get(e.b)).push(e.a); }
  const loops = [], used = new Set();
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const loop = [];
    let prev = null, cur = start;
    while (cur && !used.has(cur)) {
      used.add(cur);
      const p = pts.get(cur);
      loop.push({ x: p[0], y: p[1] });
      const nb = (next.get(cur) || []).filter((k) => k !== prev && !used.has(k));
      prev = cur;
      cur = nb[0];
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

/** The closed outlines of a set of triangles at height z (a flat set: its own outline), tidied, largest first. */
function outlinesAt(tris, z, flat) {
  const raw = flat ? flatLoops(tris) : sectionAt(tris, z).loops.filter((l) => area2(l) > 0);
  return raw.map(tidyLoop).filter((l) => l.length >= 3).sort((a, b) => Math.abs(area2(b)) - Math.abs(area2(a)));
}

/** The outlines anywhere in a band of heights: a cut that lands where the section's points do not chain (they sit on a rounding
 * boundary) is tried again a little higher, so one unlucky height does not lose a storey. */
function outlinesIn(tris, zLo, zHi) {
  const span = zHi - zLo;
  for (const t of [0.02, 0.137, 0.31, 0.5, 0.73, 0.93]) {
    const loops = outlinesAt(tris, zLo + span * t, false);
    if (loops.length) return loops;
  }
  return [];
}

/** Whether a point is inside a loop (even-odd). */
function inside(P, x, y) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

export function orthogonal(points) {
  const P = points.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p));
  if (P.length < 4) return false;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    if (Math.abs(a.x - b.x) > 1e-3 && Math.abs(a.y - b.y) > 1e-3) return false;
  }
  return true;
}

export function conceptFromModel(model, { iids = null, floorHeight = DEFAULT_STOREY_HEIGHT, floors = 1, roof = 'hip', name = '' } = {}) {
  const root = model.root;
  const hidden = typeof model.hiddenTags === 'function' ? model.hiddenTags() : new Set();
  const want = iids && iids.length ? iids.filter((id) => root.insts.has(id)) : [...root.insts.keys()];
  const fh = Math.max(2.2, Math.min(10, Number(floorHeight) || DEFAULT_STOREY_HEIGHT));
  const report = { masses: 0, zones: 0, openings: 0, columns: 0, skipped: [], notes: [] };
  const items = [];
  for (const iid of want) {
    const inst = root.insts.get(iid), d = model.def(inst.def);
    if (!d || inst.hidden || (inst.tag && hidden.has(inst.tag))) continue;
    const label = inst.name || d.name || '';
    const role = roleOf(inst.tag) !== 'mass' ? roleOf(inst.tag) : roleOf(label);
    if (role === 'bim') { report.skipped.push(label || iid); continue; }
    const tris = placementTris(model, root, iid);
    if (!tris.length) continue;
    const box = boxOf(tris);
    items.push({ iid, role, label, tris, box, flat: box.z1 - box.z0 < 1e-3 });
  }
  const masses = items.filter((i) => i.role === 'mass');
  if (!masses.length) { report.notes.push('no-mass'); return { concept: null, origin: { x: 0, y: 0, z: 0 }, report }; }
  report.masses = masses.length;

  // The building's levels: from the lowest mass base, storeys of fh to the highest top (a flat sketch: `floors` storeys).
  const z0 = Math.min(...masses.map((m) => m.box.z0));
  const top = Math.max(...masses.map((m) => m.box.z1));
  const solidH = top - z0;
  const count = solidH > 0.5 ? Math.max(1, Math.round(solidH / fh)) : Math.max(1, Math.min(10, Math.round(Number(floors) || 1)));
  const h = solidH > 0.5 ? solidH / count : fh;
  if (masses.some((m) => m.flat)) report.notes.push('flat');
  const allX = items.flatMap((i) => [i.box.x0]), allY = items.flatMap((i) => [i.box.y0]);
  const origin = { x: r3(Math.min(...allX)), y: r3(Math.min(...allY)), z: r3(z0) };
  const pt = (p) => [r3(p.x - origin.x), r3(p.y - origin.y)];

  const storeys = [];
  for (let k = 0; k < count; k++) {
    const lo = z0 + k * h, hi = lo + h;
    const loops = [];
    for (const m of masses) {
      if (m.flat) { loops.push(...outlinesAt(m.tris, 0, true)); continue; }
      const a = Math.max(lo, m.box.z0), b = Math.min(hi, m.box.z1);
      if (b - a < Math.min(0.3, h * 0.25)) continue;   // the mass does not reach into this storey (or only grazes it)
      loops.push(...outlinesIn(m.tris, a, b));
    }
    loops.sort((a, b) => Math.abs(area2(b)) - Math.abs(area2(a)));
    if (!loops.length) break;   // nothing at this level: the storeys stop here
    const fp = loops[0];
    // Other outlines: a projection outside the footprint (an outline inside it, like a courtyard's, is left out)
    const extrusions = loops.slice(1).filter((l) => !l.every((p) => inside(fp, p.x, p.y))).map((l) => ({ points: l.map(pt) }));
    if (loops.length > 1) report.notes.push('loops');
    storeys.push({ name: `${k + 1}-ci mərtəbə`, height: r3(h), footprint: fp.map(pt), extrusions, zones: [], openings: [], columns: [], _z: z0 + k * h });
  }
  const storeyOf = (z) => Math.max(0, Math.min(storeys.length - 1, Math.floor((z - z0 + 0.05) / h)));

  for (const it of items) {
    if (it.role === 'mass' || !storeys.length) continue;
    const st = storeys[storeyOf(it.box.z0)];
    const cx = (it.box.x0 + it.box.x1) / 2, cy = (it.box.y0 + it.box.y1) / 2;
    if (it.role === 'zone') {
      const ol = (it.flat ? outlinesAt(it.tris, 0, true) : outlinesIn(it.tris, it.box.z0, Math.min(it.box.z1, it.box.z0 + h)))[0];
      if (ol) { st.zones.push({ name: it.label && roleOf(it.label) === 'zone' ? it.label : 'Otaq', points: ol.map(pt) }); report.zones++; }
    } else if (it.role === 'column') {
      st.columns.push(pt({ x: cx, y: cy })); report.columns++;
    } else {
      const w = Math.max(it.box.x1 - it.box.x0, it.box.y1 - it.box.y0);
      const ht = it.box.z1 - it.box.z0;
      const [x, y] = pt({ x: cx, y: cy });
      const op = { kind: it.role, x, y, width: r3(w > 0.3 ? w : it.role === 'door' ? 1.0 : 1.6) };
      if (it.role === 'door') op.height = r3(ht > 1.5 ? ht : 2.2);
      else { op.height = r3(ht > 0.3 ? ht : 1.5); op.sill = r3(Math.max(0, it.box.z0 - st._z) || 0.9); }
      st.openings.push(op); report.openings++;
    }
  }
  for (const st of storeys) delete st._z;
  const concept = { name: String(name || 'Dravo eskiz').slice(0, 80), roof: ROOFS.includes(roof) ? roof : 'hip', storeys };
  return { concept, origin, report };
}
