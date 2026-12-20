/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/shape-read.js — what Dravo Factory and Dravo Kitchen take from the model: a selection read as a shape with
 * real sizes and a place, and the way back to that place. No DOM: the tests run it in Node.
 *
 *   readSelection(model, path, sel)  the selection (faces, edges, groups; a BIM element is a group) in world metres:
 *                                    { bbox, tops: [[x, y], …][] (its highest level faces, seen from above), names,
 *                                      source: { path, sel } }  — or null when nothing with a size is selected
 *   footprint(tops, bbox)            the plan shape: { kind: 'I' | 'L' | 'U' | 'room', theta, W, D, thick, center }
 *                                    W × D in the shape's own frame: the back (long run) along W, at the top of the plan
 *                                    once turned by −theta; theta is a multiple of 90° (shapes drawn along the axes)
 *   kitchenFromShape(fp, height)     a Dravo Kitchen project (room, layout, dims, runs, island) for that shape, and
 *                                    where the kitchen's back-left corner goes: { project, place: { theta, corner, z } }
 *   productOf(names)                 the Dravo Factory product a BIM element's names point to, or null
 *   elementTarget(bbox)              an element's size along its wall: { width, height, thick, theta, center, z }
 *   kitchenMatrix(place, W, D) /     the matrix that puts an imported kitchen (its room W × D, Dravo Z up) or a product
 *   fitMatrix(localBB, target)       (its own bbox) where the shape or element was
 */
import { mmul, apply, rotation, translation, ident } from '../vec.js';
import { edgeBetween } from '../model.js';

const HUGE = 1e9;

function newell(pts) {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

/** The selection in world metres. path: the open group's path (host.path); sel: host.sel. */
export function readSelection(model, path, sel) {
  const ctx = model.context(path || []);
  if (!ctx || !sel?.length) return null;
  let bb = null;
  const grow = (p) => {
    if (!bb) bb = { min: p.slice(), max: p.slice() };
    else for (let k = 0; k < 3; k++) { if (p[k] < bb.min[k]) bb.min[k] = p[k]; if (p[k] > bb.max[k]) bb.max[k] = p[k]; }
  };
  const flats = [];   // horizontal faces: { z, pts }
  const names = [];
  const faceIn = (def, f, m) => {
    const pts = f.loops[0].map((v) => apply(m, def.verts.get(v)));
    pts.forEach(grow);
    const n = newell(pts);
    if (Math.abs(n[2]) > 0.98) flats.push({ z: pts.reduce((s, p) => s + p[2], 0) / pts.length, pts: pts.map((p) => [p[0], p[1]]) });
  };
  const defIn = (def, m, depth = 0) => {
    if (!def || depth > 32) return;
    if (def.name) names.push(def.name);
    for (const f of def.faces?.values?.() || []) if (!f.hidden) faceIn(def, f, m);
    for (const p of def.verts?.values?.() || []) grow(apply(m, p));
    if (def.mesh) { const b = model.bbox(def, m); if (b) { grow(b.min); grow(b.max); } }
    for (const inst of def.insts?.values?.() || []) {
      if (inst.hidden) continue;
      if (inst.name) names.push(inst.name);
      defIn(model.defs.get(inst.def), mmul(m, inst.m), depth + 1);
    }
  };
  const def = ctx.def;
  for (const s of sel) {
    if (s.t === 'f') { const f = def.faces.get(s.id); if (f) faceIn(def, f, ctx.m); }
    else if (s.t === 'e') { const e = def.edges.get(s.id); if (e) { grow(apply(ctx.m, def.verts.get(e.a))); grow(apply(ctx.m, def.verts.get(e.b))); } }
    else if (s.t === 'i') {
      const inst = def.insts.get(s.id);
      if (!inst) continue;
      if (inst.name) names.push(inst.name);
      defIn(model.defs.get(inst.def), mmul(ctx.m, inst.m));
    }
  }
  if (!bb) return null;
  const top = flats.length ? Math.max(...flats.map((f) => f.z)) : null;
  const tops = flats.filter((f) => top - f.z < 0.02).map((f) => f.pts);
  // the open groups along the path name what is selected, too (a BIM element opened for editing)
  let d = model.root;
  for (const iid of path || []) { const inst = d.insts.get(iid); if (!inst) break; if (inst.name) names.push(inst.name); d = model.defs.get(inst.def); if (d?.name) names.push(d.name); }
  return { bbox: bb, tops, names: [...new Set(names)], source: { path: [...(path || [])], sel: sel.map((s) => ({ t: s.t, id: s.id })) } };
}

/** The selected faces with the edges around them, as hideSel takes them (a face hidden alone leaves its outline). */
export function withOutline(def, sel) {
  const out = sel.map((s) => ({ t: s.t, id: s.id }));
  for (const s of sel) {
    if (s.t !== 'f') continue;
    const f = def.faces.get(s.id);
    for (const l of f?.loops || []) for (let i = 0; i < l.length; i++) {
      const e = edgeBetween(def, l[i], l[(i + 1) % l.length]);
      if (e !== null) out.push({ t: 'e', id: e });
    }
  }
  return out;
}

function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// (u, v) in the shape's own frame (0…1 each, v up) → the drawn bbox's (0…1), turned by theta about the middle
const TURN = {
  0: (u, v) => [u, v],
  90: (u, v) => [1 - v, u],
  180: (u, v) => [1 - u, 1 - v],
  270: (u, v) => [v, 1 - u],
};

/** The plan shape of the highest faces (or of the bbox when there are none). */
export function footprint(tops, bbox) {
  const polys = tops?.length ? tops : [[[bbox.min[0], bbox.min[1]], [bbox.max[0], bbox.min[1]], [bbox.max[0], bbox.max[1]], [bbox.min[0], bbox.max[1]]]];
  let x0 = HUGE, y0 = HUGE, x1 = -HUGE, y1 = -HUGE;
  for (const p of polys) for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const bw = x1 - x0, bh = y1 - y0;
  if (!(bw > 0.05 && bh > 0.05)) return null;
  const occ = (a, b) => polys.some((p) => inside(p, x0 + a * bw, y0 + b * bh));
  const center = [(x0 + x1) / 2, (y0 + y1) / 2];
  const frame = (theta) => {
    const T = TURN[theta];
    const at = (u, v) => occ(...T(u, v));
    const [W, D] = theta % 180 === 0 ? [bw, bh] : [bh, bw];
    return { at, W, D };
  };
  // how far the shape runs in from a side, along a line (the arm's thickness)
  const depthFrom = (at, line) => {
    const N = 200;
    for (let i = 1; i <= N; i++) if (!at(...line(i / N))) return i / N;
    return 1;
  };
  for (const theta of [0, 90, 180, 270]) {
    const { at, W, D } = frame(theta);
    const corners = [at(0.03, 0.97), at(0.97, 0.97), at(0.03, 0.03), at(0.97, 0.03)];
    if (corners[0] && corners[1] && corners[2] && !corners[3] && at(0.5, 0.97)) {
      const tBack = depthFrom(at, (s) => [0.85, 1 - s]) * D, tLeft = depthFrom(at, (s) => [s, 0.15]) * W;
      return { kind: 'L', theta, W, D, thick: (tBack + tLeft) / 2, center };
    }
    if (corners.every(Boolean) && at(0.5, 0.97) && !at(0.5, 0.03) && !at(0.5, 0.5)) {
      const tBack = depthFrom(at, (s) => [0.5, 1 - s]) * D, tLeft = depthFrom(at, (s) => [s, 0.15]) * W;
      return { kind: 'U', theta, W, D, thick: (tBack + tLeft) / 2, center };
    }
  }
  const full = [0.03, 0.5, 0.97].every((u) => [0.03, 0.5, 0.97].every((v) => occ(u, v)));
  if (!full) return null;
  const theta = bw >= bh ? 0 : 90;
  const W = Math.max(bw, bh), D = Math.min(bw, bh);
  return D <= 1.0 ? { kind: 'I', theta, W, D, thick: D, center } : { kind: 'room', theta, W, D, thick: 0.6, center };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r3 = (v) => Math.round(v * 1000) / 1000;

/** Modules from a list, as many as fit in `len` (the kitchen closes the rest of the run with cabinets). */
function fill(len, list) {
  const out = [];
  let x = 0;
  for (const m of list) if (x + m.w <= len + 1e-6) { out.push({ type: m.type, w: m.w }); x += m.w; }
  return out;
}
const M = (type, w) => ({ type, w });

/** A Dravo Kitchen project for the plan shape, and where its back-left corner goes. height: the drawn block's height. */
export function kitchenFromShape(fp, height = 0) {
  if (!fp) return null;
  const layout = fp.kind === 'room' ? 'L' : fp.kind;
  const roomW = clamp(fp.W, 2.4, 9);
  let roomD, left = 0, right = 0;
  if (fp.kind === 'room') { roomD = clamp(fp.D, 2.4, 8); left = clamp(roomD - 1.4, 0.6, 3.2); }
  else if (fp.kind === 'I') roomD = clamp(fp.D + 1.8, 2.4, 8);
  else { roomD = clamp(fp.D + 1.0, 2.4, 8); left = right = clamp(fp.D, 0.6, roomD - 0.9); }
  const counter = fp.kind === 'room' ? 0.6 : fp.thick;
  const dims = { baseD: r3(clamp(counter - 0.039, 0.45, 0.65)) };
  if (height >= 0.75 && height <= 1.1) dims.baseH = r3(clamp(height - 0.1 - 0.02, 0.6, 0.8));
  const bd = (dims.baseD ?? 0.56) + 0.019;
  const back = layout === 'I'
    ? fill(roomW, [M('drawers3', 0.6), M('oven_base', 0.6), M('drawers2', 0.6), M('sink', 0.8), M('dishwasher', 0.6), M('tall_fridge', 0.6)])
    : fill(roomW, [M('corner', 1.0), M('sink', 0.8), M('dishwasher', 0.6), M('drawers2', 0.6), ...(layout === 'U' ? [] : [M('tall_oven', 0.6), M('tall_fridge', 0.6)])]);
  const runs = {
    back: { base: back, wall: 'auto' },
    left: { length: r3(left || 3.0), base: fill(left - bd, [M('drawers3', 0.6), M('hob', 0.9), M('drawers2', 0.6)]), wall: 'auto' },
    right: { length: r3(right || 3.0), base: fill(right - bd, [M('tall_fridge', 0.6), M('tall_oven', 0.6), M('drawers3', 0.6)]), wall: 'auto' },
  };
  const project = { room: { width: r3(roomW), depth: r3(roomD), height: 2.8 }, layout, dims, runs, island: { enabled: false } };
  // the shape's back-left corner (top-left of its own frame) in the world
  const th = (fp.theta * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th);
  const lx = -fp.W / 2, ly = fp.D / 2;
  const corner = [fp.center[0] + c * lx - s * ly, fp.center[1] + s * lx + c * ly];
  return { project, place: { theta: fp.theta, corner }, fitted: { width: roomW === fp.W || fp.kind === 'room' ? true : roomW } };
}

/**
 * The matrix for an imported Dravo Kitchen (built without its room; Dravo Z up: the room's back wall at y = +D/2, its left
 * wall at x = −W/2, the floor at z = 0) so that its back-left corner sits on place.corner at height z, turned by theta.
 */
export function kitchenMatrix(place, W, D, z = 0) {
  const th = (place.theta * Math.PI) / 180;
  return mmul(translation([place.corner[0], place.corner[1], z]), mmul(rotation([0, 0, 1], th), translation([W / 2, -D / 2, 0])));
}

const KINDS = [
  ['door', /\b(ifc)?door|qap[ıi]|дверь/i],
  ['window', /\b(ifc)?window|p[əe]nc[əe]r[əe]|окно/i],
  ['stairs', /\b(ifc)?stair|pill[əe]k[əa]n|лестниц/i],
  ['facade', /curtain|vitraj|ifccurtainwall|şüşə sistem/i],
  ['furniture', /furniture|mebel|ifcfurnishing|divan|şkaf|masa|stul/i],
];
/** The Dravo Factory product the names point to (a BIM element's own name and its type's), or null. */
export function productOf(names) {
  const text = (names || []).join(' ');
  return KINDS.find(([, re]) => re.test(text))?.[0] || null;
}

/** An element's size: along its wall (the longer plan side), up, and across (the wall's thickness). */
export function elementTarget(bbox) {
  const dx = bbox.max[0] - bbox.min[0], dy = bbox.max[1] - bbox.min[1], dz = bbox.max[2] - bbox.min[2];
  const alongX = dx >= dy;
  return {
    width: r3(alongX ? dx : dy), height: r3(dz), thick: r3(alongX ? dy : dx), theta: alongX ? 0 : 90,
    center: [(bbox.min[0] + bbox.max[0]) / 2, (bbox.min[1] + bbox.max[1]) / 2], z: bbox.min[2],
  };
}

/**
 * The matrix that puts a product (its own bbox `bb`) on the target: its plan middle on the target's middle,
 * its bottom on the target's bottom, turned along the target's wall.
 */
export function fitMatrix(bb, target) {
  const cx = (bb.min[0] + bb.max[0]) / 2, cy = (bb.min[1] + bb.max[1]) / 2;
  // the product's longer plan side goes along the target's (a door along its wall, a stair along its run)
  const alongX = bb.max[0] - bb.min[0] >= bb.max[1] - bb.min[1];
  const th = ((target.theta - (alongX ? 0 : 90)) * Math.PI) / 180;
  return mmul(translation([target.center[0], target.center[1], target.z]), mmul(rotation([0, 0, 1], th), translation([-cx, -cy, -bb.min[2]])));
}

export { ident };
