/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Metal's joints (M4, second part): the plates, bolts and true cuts where the members meet. DOM-free. Metres, Z up; plate and bolt
 * sizes in mm.
 *
 *   jointer({ profile }) → J  collects them for one building:
 *     J.base(m, end)        a base plate under a member, four anchors
 *     J.knee(…)             column and rafter: end plate, bolts, cap plate, and (a hall) a haunch with the column's stiffeners
 *     J.splice(…)           two pieces end to end: the ridge, and a rafter longer than its stock
 *     J.endOn(…)            a member's end on a rafter's or a beam's flange: collar, floor beam, gable post
 *     J.strut(…)            eave struts on a column's web; J.brace(m) a rod's two gussets; J.cleats(…) purlins and rails on their supports
 *     J.done() → { plates, bolts, hardware }
 *   cutEnd(m, end, p, n)    an end cut by a plane; measure(m) the length to order, the length along the middle, the end angles
 *
 *   a plate: { id, name, w, l, t, kg, o, x, y, n, poly: [[u, v] metres], holes: [{ x, y, d }] mm, on: the member it is welded to }
 *   a bolt set: { id, kind: 'bolt' | 'anchor', d, len, grade, count, at: [points], axis, from, to (metres along the axis), joins: [ids] }
 *
 * Sizes by rule of thumb (bolts by the flange's width, plates by the bolts): the joints' strength and the welds are NOT checked.
 */
import { sub, unit, cross, along, r1, r3 } from './geom.js';

const STEEL = 7850;
const Z0 = [0, 0, 1];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const deg = (v) => Math.round(v * 1800 / Math.PI) / 10;
/** An equal angle's heel to its centroid, metres. */
export const heel = ({ h, t }) => (h * t * t / 2 + (h - t) * t * (h + t) / 2) / (h * t + (h - t) * t) / 1000;
export const hole = (d) => d + (d < 27 ? 2 : 3);
/** The bolt a flange of this width (mm) takes with its edge distances. */
export const boltFor = (b) => (b <= 100 ? 12 : b <= 135 ? 16 : b <= 170 ? 20 : b <= 200 ? 24 : 27);
const plateFor = (d) => ({ 12: 12, 16: 15, 20: 20, 24: 20, 27: 25 })[d];
const anchorFor = (h) => (h < 300 ? 20 : h < 450 ? 24 : 30);
const boltKg = (d, len) => (Math.PI / 4 * d * d * len + 2.83 * d ** 3) * STEEL / 1e9;   // shank, head and nut

/** Which way a member's section lies: along (its axis), v (its depth), u (its breadth) — as mesh.js draws it. */
export function axes(m) {
  const axis = unit(sub(m.b, m.a)), k = dot(axis, m.depth);
  let v = unit([0, 1, 2].map((i) => m.depth[i] - axis[i] * k));   // a given depth may lean along the member
  if (!(Math.hypot(...v) > 0.5)) v = unit(Math.abs(axis[2]) < 0.9 ? cross(axis, cross(Z0, axis)) : [1, 0, 0]);
  return { axis, v, u: unit(cross(v, axis)) };
}
export function cutEnd(m, end, p, n) { m.ends = { ...m.ends, [end]: { p, n: unit(n) } }; }
/** The four corners of the member's section box at one end, where its cut leaves them (metres). */
export function corners(m, P, end) {
  const { axis, u, v } = axes(m), b = P.b / 2000, h = P.h / 2000, e = m.ends?.[end];
  return [[-b, -h], [b, -h], [b, h], [-b, h]].map(([s, t]) => { const q = along(m[end], u, s, v, t); return e ? along(q, axis, dot(sub(e.p, q), e.n) / dot(axis, e.n)) : q; });
}
/** m.length: what is ordered (to the longest corner); m.net: along the middle (the mass); m.angles: degrees off square at a and b. */
export function measure(m, P) {
  if (!m.ends || m.path) return;
  const { axis, u, v } = axes(m), L = Math.hypot(...sub(m.b, m.a)), b = P.b / 2000, h = P.h / 2000;
  const at = (end, base, o) => { const e = m.ends[end]; if (!e) return base; const q = along(end === 'a' ? m.a : m.b, u, o[0], v, o[1]); return base + dot(sub(e.p, q), e.n) / dot(axis, e.n); };
  const corners = [[-b, -h], [b, -h], [b, h], [-b, h]];
  m.net = r3(at('b', L, [0, 0]) - at('a', 0, [0, 0]));
  m.length = r3(Math.max(...corners.map((o) => at('b', L, o))) - Math.min(...corners.map((o) => at('a', 0, o))));
  m.angles = ['a', 'b'].map((e) => (m.ends[e] ? deg(Math.acos(Math.min(1, Math.abs(dot(axis, m.ends[e].n))))) : 0));
}

const area = (p) => Math.abs(p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
const box = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
/** Bolt rows between two flanges: from lo to hi (metres), about six diameters apart. */
function rows(lo, hi, d) {
  const len = hi - lo, D = d / 1000;
  if (len < 3 * D) return [(lo + hi) / 2];
  const n = Math.max(2, Math.floor(len / (6 * D)) + 1);
  return [...Array(n).keys()].map((k) => lo + len * k / (n - 1));
}

export function jointer({ profile }) {
  const plates = [], bolts = [], hardware = new Map(), of = (m) => profile(m.profile);
  const isI = (m) => of(m).shape === 'I';
  const plate = (name, on, o, x, y, n, poly, t, holes = []) => {
    const us = poly.map((q) => q[0]), vs = poly.map((q) => q[1]), u0 = Math.min(...us), v0 = Math.min(...vs), A = area(poly), T = t / 1000;
    const p = { id: `PL${plates.length + 1}`, name, on: on?.id || null, w: Math.round((Math.max(...us) - u0) * 1000), l: Math.round((Math.max(...vs) - v0) * 1000), t, o, x, y, n, poly,
      holes: holes.map(([u, v, d]) => ({ x: r1((u - u0) * 1000), y: r1((v - v0) * 1000), d })) };
    p.kg = Math.round((A - holes.reduce((a, q) => a + Math.PI * (q[2] / 2000) ** 2, 0)) * T * STEEL * 100) / 100;
    plates.push(p);
    return p;
  };
  /** Bolts through the points along the axis; from, to: where the metal starts and ends (metres from each point). */
  const bolt = (d, at, axis, from, to, joins, grade = '8.8') => {
    const len = Math.ceil(((to - from) * 1000 + 1.5 * d + 5) / 5) * 5;
    bolts.push({ id: `BL${bolts.length + 1}`, kind: 'bolt', d, len, grade, count: at.length, at, axis, from, to, joins: joins.filter(Boolean).map((m) => m.id), kg: Math.round(boltKg(d, len) * at.length * 100) / 100 });
  };
  const gaugeOf = (b) => Math.round(b * 0.055) * 10 / 1000;   // between the two bolt lines on a flange b mm wide, metres
  const Y = [0, 1, 0], Z = [0, 0, 1];

  /** Under a member that stands on the ground. An inclined one leaves a longer foot. */
  function base(m, end = 'a') {
    const p = of(m), { axis, v } = axes(m), d = anchorFor(p.h), t = p.h >= 400 ? 25 : 20, gap = 1.3 * d / 1000, up5 = (v) => Math.ceil(v * 200 - 1e-6) / 200;   // an anchor's middle from the profile and from the plate's edge
    const flat = unit([v[0], v[1], 0]), side = cross(Z, flat), hx = p.h / 2000 / Math.max(0.3, Math.abs(axis[2])), hy = p.b / 2000;
    const U = up5(hx + 2 * gap), V = up5(hy + 2 * gap), e = gap, at = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [a * (U - e), b * (V - e)]);
    const foot = m[end];
    cutEnd(m, end, foot, Z);
    plate('Baza plitəsi', m, along(foot, Z, -t / 1000), flat, side, Z, box(-U, U, -V, V), t, at.map(([a, b]) => [a, b, d + 6]));
    const len = Math.round(d * 2) * 10;   // 20 d in the concrete
    bolts.push({ id: `BL${bolts.length + 1}`, kind: 'anchor', d, len: len + t + 50, grade: '8.8', count: 4, at: at.map(([a, b]) => along(foot, flat, a, side, b)), axis: Z, from: -(len + t) / 1000, to: 0, joins: [m.id],
      kg: Math.round(boltKg(d, len + t + 50) * 4 * 100) / 100 });
  }

  /**
   * Column and rafter: x the column's line, dir ±1 toward the inside, slope the rafter's rise per metre inward, z the height where the lines
   * cross, end the rafter's end here, haunch its length in metres (0: none).
   */
  function knee(col, raf, end, { x, y, z, dir, slope, haunch }) {
    if (!isI(col) || !isI(raf)) return false;
    const C = of(col), R = of(raf), hc = C.h / 2000, hr = R.h / 2000, cos = Math.cos(Math.atan(slope)), sin = Math.sin(Math.atan(slope));
    const wide = Math.min(R.b + 20, C.b), d = boltFor(wide), D = d / 1000, tp = plateFor(d), T = tp / 1000, g = gaugeOf(wide);
    const inward = [dir * cos, 0, sin], up = [-dir * sin, 0, cos], node = [x, y, z], cap = 0.01;
    // the column up to the rafter's top, closed by a plate
    cutEnd(col, 'b', along(node, up, hr - cap), up);
    plate('Dirək başlığı', col, along(node, up, hr - cap), inward, Y, up, box(-hc / cos, hc / cos, -C.b / 2000, C.b / 2000), 10);
    // the rafter from the column's face, the end plate between
    const face = x + dir * hc, line = (s) => z + slope * (hc + s), half = hr / cos, tf = R.tf / 1000 / cos;
    cutEnd(raf, end, [face + dir * T, y, z], [1, 0, 0]);
    const top = Math.min(line(0), line(T)) + half, under = line(T) - half;
    let bottom = under - 0.015, zones = [[under + tf + 2 * D, top - tf - 2 * D]];
    if (haunch) {
      const deep = 2 * hr + Math.max(0, -slope * haunch), low = under - deep, far = under + slope * haunch, run = Math.hypot(haunch, far - low), hf = R.tf / 1000 * run / haunch;
      const X = [dir, 0, 0], at = [face + dir * T, y, 0], share = 1 - hf / deep;
      plate('Vut divarı', raf, along(at, Y, -R.tw / 2000), X, Z, Y, [[0, low + hf], [haunch * share, under + slope * haunch * share], [0, under]], R.tw);
      const lie = unit([dir * haunch, 0, far - low]), off = unit([-dir * (far - low), 0, haunch]);
      plate('Vut rəfi', raf, [at[0], y, low], lie, Y, off, box(0, run, -R.b / 2000, R.b / 2000), R.tf);
      bottom = low - 0.015;
      zones = [[low + hf + 2 * D, under - 2 * D], ...zones];
      const ts = Math.max(8, Math.ceil(C.tf / 2) * 2), wx = hc - C.tf / 1000;
      for (const s of [-1, 1]) plate('Sərtlik lövhəsi', col, [x, y + s * C.tw / 2000, low + hf / 2 - ts / 2000], [1, 0, 0], [0, s, 0], Z, box(-wx, wx, 0, (C.b - C.tw) / 2000), ts);
    }
    const hs = zones.flatMap(([lo, hi]) => rows(lo, hi, d));
    plate('Riqel flanşı', raf, [face, y, 0], Y, Z, [dir, 0, 0], box(-wide / 2000, wide / 2000, bottom, top), tp, hs.flatMap((h) => [[-g / 2, h, hole(d)], [g / 2, h, hole(d)]]));
    bolt(d, hs.flatMap((h) => [-g / 2, g / 2].map((q) => [face, y + q, h])), [dir, 0, 0], -C.tf / 1000, T, [col, raf], '10.9');
    return true;
  }

  /** Two rafters end to end at p across n (from the first to the second); k: how much deeper than square the plane cuts them. → the plate's lowest point under p, metres */
  function splice(A, endA, B, endB, p, n, k = 1, drop = 0) {
    if (!isI(A) || !isI(B)) return null;
    const R = of(A), d = boltFor(R.b + 20), D = d / 1000, tp = plateFor(d), T = tp / 1000, half = R.h / 2000 * k, tf = R.tf / 1000 * k, wide = R.b + 20, g = gaugeOf(wide);
    const up = unit(cross(n, Y)).map((q) => q * (cross(n, Y)[2] < 0 ? -1 : 1));
    const top = half - T * drop, low = -half - 5 * D, hs = [-half - 2.5 * D, ...rows(-half + tf + 2 * D, top - tf - 2 * D, d)];
    const holes = hs.flatMap((h) => [[-g / 2, h, hole(d)], [g / 2, h, hole(d)]]);
    cutEnd(A, endA, along(p, n, -T), n); cutEnd(B, endB, along(p, n, T), n);
    for (const [m, s] of [[A, -1], [B, 1]]) plate(k === 1 && !drop ? 'Calaq flanşı' : 'Mahya flanşı', m, p, Y, up, n.map((q) => q * s), box(-wide / 2000, wide / 2000, low, top), tp, holes);
    bolt(d, hs.flatMap((h) => [-g / 2, g / 2].map((q) => along(p, Y, q, up, h))), n, -T, T, [A, B], '10.9');
    return -low;
  }

  /**
   * A member's end square on the flange of another: `at` a point of the flange's face under it, n out of the flange, lie the flange's length
   * (both unit), `host` that member. tight: nothing may stand past the member along the flange (its bolts go between its own flanges).
   */
  function endOn(m, end, host, at, n, lie, { name, t = 10, tight = false, seat = null }) {
    const M = of(m), H = of(host), A = axes(m), T = t / 1000, wideH = H.b, d = Math.min(16, boltFor(wideH)), g = gaugeOf(wideH), across = cross(n, lie);
    // how far the member's section reaches along the flange and across it, where the flange's plane cuts it
    const reach = (dir) => { const f = Math.max(0.3, Math.abs(dot(A.axis, n))); const w = (q) => Math.abs(dot(q, dir) - dot(A.axis, dir) * dot(q, n) / (dot(A.axis, n) || f)); return w(A.v) * M.h / 2000 + w(A.u) * M.b / 2000; };
    const a = reach(lie), b = reach(across), half = tight ? a : a + 0.06, ends = tight ? a - (M.tf || 0) / 1000 - 0.04 : a + 0.03;
    const at4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [p * ends, q * g / 2]), wide = Math.max(b, g / 2 + 0.03);
    const make = (what, on, o) => plate(what, on, o, lie, across, n, box(-half, half, -wide, wide), t, at4.map(([p, q]) => [p, q, hole(d)]));
    if (seat) make(seat, host, at);
    const o = seat ? along(at, n, T) : at;
    make(name, m, o);
    cutEnd(m, end, along(o, n, T), n);
    bolt(d, at4.map(([p, q]) => along(at, lie, p, across, q)), n, seat ? 0 : -(H.tf || H.t) / 1000, seat ? 2 * T : T, [m, host]);
  }

  /** Eave struts on a column's web at (x, y, z): the one before and the one after it share their bolts. */
  function strut(col, before, after, [x, y, z]) {
    const C = of(col), web = (C.shape === 'I' ? C.tw : C.b) / 2000, T = 0.008, d = 16, any = before || after;
    if (!any) return;
    const S = of(any), h = S.h / 2000, b = Math.min(S.b, C.h - 2 * (C.tf || 0) - 4) / 2000, hs = [-h - 0.035, h + 0.035];
    for (const [m, s, end] of [[before, -1, 'b'], [after, 1, 'a']]) if (m) {
      cutEnd(m, end, [x, y + s * (web + T), z], Y);
      plate('Karniz tirinin lövhəsi', m, [x, y + s * web, z], [1, 0, 0], Z, [0, s, 0], box(-b, b, -h - 0.07, h + 0.07), 8, hs.map((v) => [0, v, hole(d)]));
    }
    if (C.shape === 'I') bolt(d, hs.map((v) => [x, y, z + v]), Y, -web - (before ? T : 0), web + (after ? T : 0), [col, before, after]);
  }

  /** A rod between two webs (their planes across Y, half as thick as webs[a|b]): a gusset on each, the rod's fork bolted to it. */
  function brace(m, webs) {
    const { axis } = axes(m), r = of(m).h / 2000, D = of(m).h, d = D <= 16 ? 16 : D <= 20 ? 20 : 24, t = D >= 24 ? 10 : 8;
    const n = m.depth.map((q, i) => q - axis[i] * dot(axis, m.depth)), N = unit(n);
    for (const end of ['a', 'b']) {
      const e = end === 'a' ? axis : axis.map((q) => -q), w = cross(N, e), node = m[end], s = Math.sign(e[1]) || 1, half = 0.05;
      const start = (v) => (s * webs[end] - w[1] * v) / e[1], U = Math.max(start(-half), start(half)) + 0.16;
      const o = along(node, N, r);
      plate('Bağlantı lövhəsi', null, o, e, w, N, [[start(-half), -half], [U, -half], [U, half], [start(half), half]], t, [[U - 0.11, 0, hole(d)]]);
      bolt(d, [along(o, e, U - 0.11)], N, 0, t / 1000, [m]);
      cutEnd(m, end, along(node, e, U - 0.07), axis);
    }
    count(`Çəngəl M${D}`, 2); count(`Dartıcı mufta M${D}`, 1);
  }
  const count = (name, k) => hardware.set(name, (hardware.get(name) || 0) + k);

  /**
   * Purlins or rails on their supports: a standing plate against the web at every support, two M12 for each piece that ends there.
   * at(point) → { before, after }: how far the plate may reach along the member either way (metres), or null where nothing carries it.
   */
  function cleats(list, name, at) {
    const seen = new Map();
    for (const m of list) for (const end of ['a', 'b']) {
      const p = m[end], key = p.map((q) => Math.round(q * 100)).join();
      if (!seen.has(key)) seen.set(key, { p, m, ends: [] });
      seen.get(key).ends.push([m, end]);
    }
    for (const { p, m, ends } of seen.values()) {
      const room = at(p, m);
      if (!room) continue;
      const S = of(m), { axis, u, v } = axes(m), h = S.h / 1000, t = (S.t || 5) / 1000, s = S.shape === 'C' ? -1 : 1, off = S.shape === 'Z' ? t / 2 : S.b / 2000, T = 0.006;
      const face = along(p, u, s * off), hs = [-h / 4, h / 5];
      const pts = ends.flatMap(([, end]) => hs.map((q) => [end === 'a' ? 0.035 : -0.035, q]));
      plate(name, null, face, axis, v, u.map((q) => q * s), box(-room.before, room.after, -h / 2, 0.3 * h), 6, pts.map(([a, b]) => [a, b, 14]));
      bolt(12, pts.map(([a, b]) => along(face, axis, a, v, b)), u.map((q) => q * s), -t, T, ends.map((q) => q[0]));
    }
  }

  return { base, knee, splice, endOn, strut, brace, cleats, isI, plate, bolt, count,
    done: () => ({ plates, bolts, hardware: [...hardware].map(([name, k]) => ({ name, count: k })) }) };
}
