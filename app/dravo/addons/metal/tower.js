/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Metal's lattice tower as it is really bolted (joints on, angles all through): legs in stock lengths spliced above a level, the
 * horizontals and the braces flat on the legs' faces with their bolts, crossing braces bolted together, K braces on a gusset; and the
 * ladder's brackets and safety cage. DOM-free, metres, Z up; engine.js calls it for a tower.
 *
 *   lattice({ s, levels, at, add, J, profile, stock })   the legs, horizontals, diagonals; J collects plates and bolts (joints.js)
 *   ladderCage({ add, face, mid, from, to, profile })    hoops and strips round a ladder from one height to another
 *
 * Every bar lies with one leg flat on the leg's face, outside it (the second of two crossing braces: inside); its bolt line is the middle
 * of that flat leg. Bolt sizes and numbers by rule of thumb: the joints' strength is NOT checked.
 */
import { unit, cross, along, sub, len } from './geom.js';
import { heel, hole } from './joints.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const times = (v, k) => v.map((q) => q * k);
const boltOf = (h) => (h <= 50 ? 12 : h <= 80 ? 16 : h <= 150 ? 20 : 24);

export function lattice({ s, levels, at, depths, add, J, profile, stock }) {
  const L = profile(s.profiles.leg), H = profile(s.profiles.horizontal), D = profile(s.profiles.diagonal), t = L.t / 1000, e = heel(L), g = L.h / 2000 - e, top = levels.at(-1).z + H.h / 2000;   // the legs end flush with the top horizontals
  const lean = len(sub(at(0, top), at(0, 0))) / top;
  // how far above and below a level the braces are bolted to the leg: clear of the horizontal between them
  const clear = H.h / 2000 + D.h * 0.8 / 1000 + 0.02;

  // ---- the legs: pieces no longer than the stock, joined between two bolted nodes, just above a level ----
  const d = boltOf(L.h), dm = d / 1000, rows = L.h < 90 ? 2 : 3, half = (2 + 3 * (rows - 1) + 2) * dm, joint = clear + D.h / 2000 + 2 * dm + half + 0.03;
  const cuts = [0];
  for (let i = 1; i < levels.length - 1; i++) {
    const next = i + 1 < levels.length - 1 ? levels[i + 1].z + joint : top;
    if ((next - cuts.at(-1)) * lean > stock && levels[i].z + joint > cuts.at(-1) + 0.5 && levels[i].z + joint + half < levels[i + 1].z - clear) cuts.push(levels[i].z + joint);
  }
  cuts.push(top);
  const legs = depths.map((depth, c) => cuts.slice(1).map((z, i) => ({ from: cuts[i], to: z, m: add('leg', at(c, cuts[i]), at(c, z), depth) })));
  const legAt = (c, z) => legs[c].find((p) => z <= p.to + 1e-6).m;
  for (const pieces of legs) for (let i = 1; i < pieces.length; i++) {
    const [A, B] = [pieces[i - 1].m, pieces[i].m], p = B.a, axis = unit(sub(B.b, B.a)), k = dot(axis, B.depth), v = unit(B.depth.map((q, j) => q - axis[j] * k)), u = unit(cross(v, axis));
    const T = t, wide = L.h / 1000 - t - 0.005, list = [...Array(rows).keys()].flatMap((r) => [-1, 1].map((q) => q * (2 + 3 * r) * dm));
    // a flat plate inside each leg of the angle; the second starts clear of the first
    for (const [n, w, from] of [[v, u, t - e + 0.002], [u, v, t - e + T + 0.002]]) {
      const o = along(p, n, t - e), to = from + wide - (from - (t - e)), mid = (from + to) / 2;
      J.plate('Ayaq calaq lövhəsi', A, o, axis, w, n, [[-half, from], [half, from], [half, to], [-half, to]], L.t, list.map((x) => [x, mid, hole(d)]));
      J.bolt(d, list.map((x) => along(o, axis, x, w, mid)), n, -t, T, [A, B]);
    }
  }

  // ---- the faces ----
  const lace = (P) => boltOf(P.h), pair = (P) => L.h >= 120 && P.h >= 60;
  for (let f = 0; f < 4; f++) {
    const a = f, b = (f + 1) % 4, T = unit(sub(at(b, 0), at(a, 0))), n = unit(cross(T, unit(sub(at(a, top), at(a, 0))))), up = unit(cross(n, T));
    const node = (c, z) => along(at(c, z), T, c === a ? g : -g);
    /** An angle between two bolt points of the face: side 1 on its outside, −1 inside; hold: what each end is bolted to. */
    const bar = (role, P, p, q, side, hold) => {
      const dir = unit(sub(q, p)), u = times(n, side), v = cross(dir, u), eb = heel(P), tb = P.t / 1000, bd = lace(P), two = pair(P), reach = (two ? 3.3 : 1.8) * bd / 1000;
      const plane = side > 0 ? e : e - t, off = (w) => along(along(w, n, plane + side * eb), v, eb - P.h / 2000);
      const m = add(role, along(off(p), dir, -reach), along(off(q), dir, reach), v);
      [p, q].forEach((w, i) => {
        if (!hold[i]) return;
        const at2 = (two ? [-1.5 * bd / 1000, 1.5 * bd / 1000] : [0]).map((x) => along(along(w, n, plane), dir, x));
        J.bolt(bd, at2, n, side > 0 ? -t : -tb, side > 0 ? tb : t, [hold[i], m]);
      });
      return { m, tb, bd };
    };
    for (let i = 0; i < levels.length - 1; i++) {
      const z0 = levels[i].z + clear, z1 = levels[i + 1].z, zu = z1 - clear;
      const [A0, B0, A1, B1] = [node(a, z0), node(b, z0), node(a, zu), node(b, zu)], legA = legAt(a, z0), legB = legAt(b, z0), upA = legAt(a, zu), upB = legAt(b, zu);
      const beam = bar('horizontal', H, node(a, z1), node(b, z1), 1, [legAt(a, z1), legAt(b, z1)]);
      if (s.bracing === 'z') {
        if (i % 2) bar('diagonal', D, B0, A1, 1, [legB, upA]); else bar('diagonal', D, A0, B1, 1, [legA, upB]);
      } else if (s.bracing === 'k') {
        // both braces to a gusset behind the middle of the horizontal
        const M = along(node(a, z1), sub(node(b, z1), node(a, z1)), 0.5), bd = lace(D) / 1000, dir = unit(sub(M, A0)), c = dot(dir, T), r = dot(dir, up);
        const drop = Math.max(clear, r / c * ((pair(D) ? 3.3 : 1.8) * bd * c + D.h / 2000 * r + 0.008)), x = drop * c / r;
        const [PA, PB] = [along(along(M, up, -drop), T, -x), along(along(M, up, -drop), T, x)];
        const left = bar('diagonal', D, A0, PA, 1, [legA, null]), right = bar('diagonal', D, B0, PB, 1, [legB, null]);
        const hd = lace(H), wide = Math.max(x + 0.05, 0.09), two = pair(D) ? [-1.5 * bd, 1.5 * bd] : [0];
        const ends = [-1, 1].flatMap((q) => two.map((w) => [q * (x - w * c), -drop + w * r])), mids = [-1, 1].map((q) => [q * (wide - 0.035), 0]), o = along(M, n, e);
        J.plate('Düyün lövhəsi', beam.m, o, T, up, times(n, -1), [[-wide, -drop - 0.055], [wide, -drop - 0.055], [wide, H.h / 2000], [-wide, H.h / 2000]], L.t, [...ends.map(([p, q]) => [p, q, hole(lace(D))]), ...mids.map(([p, q]) => [p, q, hole(hd)])]);
        const pts = (list) => list.map(([p, q]) => along(o, T, p, up, q)), k = ends.length / 2;
        J.bolt(lace(D), pts(ends.slice(0, k)), n, -t, left.tb, [left.m]); J.bolt(lace(D), pts(ends.slice(k)), n, -t, right.tb, [right.m]); J.bolt(hd, pts(mids), n, -t, beam.tb, [beam.m]);
      } else {
        const one = bar('diagonal', D, A0, B1, 1, [legA, upB]), two = bar('diagonal', D, B0, A1, -1, [legB, upA]);
        // where they cross: one bolt through both, a packing ring as thick as the leg between them
        const w0 = len(sub(B0, A0)), w1 = len(sub(B1, A1)), k = w0 / (w0 + w1);
        J.bolt(one.bd, [along(along(A0, sub(B1, A0), k), n, e)], n, -t - two.tb, one.tb, [one.m, two.m]);
        J.count(`Ara şaybası M${one.bd}×${L.t}`, 1);
      }
    }
  }
}

/** Ladder brackets on the front horizontals: a flat plate on the bar's outward leg, welded to the ladder's side, one bolt. */
export function ladderBrackets({ s, levels, J, members, face, mid, profile }) {
  const H = profile(s.profiles.horizontal), S = profile(s.profiles.stringer);
  for (const lv of levels.slice(1)) {
    const bar = members.find((m) => m.role === 'horizontal' && Math.abs(m.a[2] - lv.z) < 0.1 && m.a[1] < mid && Math.abs(m.a[1] - m.b[1]) < 1e-3);
    if (!bar) continue;
    const eb = heel(H), z = bar.a[2] + eb, y0 = bar.a[1] + eb - H.t / 1000 - 0.003, y1 = face(z), grip = bar.a[1] + eb - H.h / 2000;
    for (const side of [-1, 1]) {
      const o = [mid + side * (0.2 + S.h / 2000), y0, z];
      J.plate('Nərdivan bərkidicisi', bar, o, [1, 0, 0], [0, -1, 0], [0, 0, 1], [[-0.025, 0], [0.025, 0], [0.025, y0 - y1], [-0.025, y0 - y1]], 6, [[0, y0 - grip, hole(12)]]);
      J.bolt(12, [[o[0], grip, z]], [0, 0, 1], -H.t / 1000, 0.006, [bar]);
    }
  }
}

export const CAGE = { from: 2.5, r: 0.38, step: 1.2 };
/** Round a ladder: a hoop at least every 1.2 m, strips at most 0.3 m apart along them. face(z): the ladder's y at a height. */
export function ladderCage({ add, face, mid, from, to, profile, s }) {
  if (to - from < 0.5) return 0;
  const { r, step } = CAGE, side = 0.2, c = Math.sqrt(r * r - side * side), open = Math.asin(side / r), turn = 2 * Math.PI - 2 * open, n = Math.ceil((to - from) / step);
  const point = (k, z, R = r) => { const q = open + turn * k; return [mid - R * Math.sin(q), face(z) - c + R * Math.cos(q), z]; };   // k 0…1 from one side of the ladder round to the other
  const hoops = [...Array(n + 1).keys()].map((i) => from + (to - from) * i / n);
  for (const z of hoops) {
    const path = [...Array(17).keys()].map((k) => point(k / 16, z));
    const m = add('hoop', path[0], path.at(-1), [0, 0, 1]);
    m.path = path; m.length = Math.round(path.slice(1).reduce((a, p, i) => a + len(sub(p, path[i])), 0) * 1000) / 1000;
  }
  const strips = Math.ceil(turn * r / 0.3) - 1, thick = ((profile(s.profiles.hoop)?.b || 0) + (profile(s.profiles.cageStrip)?.b || 0)) / 2000, per = Math.max(1, Math.floor(6 / ((to - from) / n)));
  for (let k = 1; k <= strips; k++) for (let i = 0; i < n; i += per) {
    const [z0, z1] = [hoops[i], hoops[Math.min(n, i + per)]], q = open + turn * k / (strips + 1);
    add('cageStrip', point(k / (strips + 1), z0, r - thick), point(k / (strips + 1), z1, r - thick), [Math.cos(q), Math.sin(q), 0]);   // inside the hoops, flat against them
  }
  return hoops.length;
}
