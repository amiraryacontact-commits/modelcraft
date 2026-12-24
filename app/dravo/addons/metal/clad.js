/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Metal's cladding (M4, first part): what covers the steel and what opens in it. DOM-free.
 *
 *   surface(spec) → pieces   a flat or folded surface cut into real panels: strips of the cover width along `run`, cut to length along
 *                            `rise` at the joints, its top a straight or a sloping line, the openings cut out. Each piece keeps what
 *                            mesh.js draws (sheetMesh) and what is ordered: width × length (as bought, before cutting), the net
 *                            area and the mass
 *   openingParts(…)          what stands in an opening: a window (frame, mullions, glass), a door leaf, a gate in sections
 *   opener, trimOpenings     the openings numbered and filled; the steel round them
 *   planHoles                a building's openings as holes in its walls: planWindows, planDoors say where the windows go (in the bays without bracing), and the doors
 *                            (between the gable's posts)
 *   cladHall(ctx)            a hall's, a barnhouse's or an A-frame's roof, walls, gables, their rails and trimmers, the flashings
 *
 * Cladding never counts as steel: its area and mass are given apart. The panels' own strength is not checked.
 */
import { along, r1, r3, P } from './geom.js';

export const CLADDINGS = { none: 'Yoxdur (yalnız karkas)', sandwich: 'Sendviç panel (PIR)', sheet: 'Profnastil T35 (0.5 mm)' };
export const PANEL_THICKNESS = [60, 80, 100, 120, 150];
/** Trapezoidal sheet T35: metres. */
const T35 = { period: 0.2, slope: 0.035, depth: 0.035 };
const COVER = 1;            // a panel's cover width, m
const LONGEST = 13.5;       // the longest panel a lorry takes, m
const GLASS = { t: 0.024, kg: 30 };
const EPS = 1e-6;
const developed = (f) => (f.period - 2 * f.slope + 2 * Math.hypot(f.slope, f.depth)) / f.period;
/** A cladding as built: { t: metres of the piece itself, fold, deep: the whole depth it takes, seat: the separating strip it lies on, kg: per m² }. */
export function claddingOf(s) {
  if (s.cladding === 'sandwich') return { t: s.panelT / 1000, seat: 0, fold: null, deep: s.panelT / 1000, kg: 8 + s.panelT * 0.04, name: `Sendviç ${s.panelT}` };   // two 0.5 mm steel faces, PIR at 40 kg/m³
  if (s.cladding === 'sheet') return { t: 0.0005, seat: 0.01, fold: T35, deep: T35.depth + 0.0005, kg: 0.0005 * 7850 * developed(T35), name: 'T35' };
  return null;
}

const uniq = (list) => [...list].sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 1e-5);
/** Where a folded sheet stands at u: 0 on its near flat, `depth` on the far one. */
function foldAt(f, u) {
  const flat = f.period / 2 - f.slope, x = ((u % f.period) + f.period) % f.period;
  if (x <= flat) return 0;
  if (x < flat + f.slope) return f.depth * (x - flat) / f.slope;
  if (x <= 2 * flat + f.slope) return f.depth;
  return f.depth * (f.period - x) / f.slope;
}

/**
 * s: { name, group, o, run, rise, out (unit vectors; out: away from the face o lies on), width, top: number | (u) → number, kinks: [u],
 *      seams: [u] | cover: metres, joints: [v] (over: only in a strip longer than this), holes: [{ u0, u1, v0, v1 }], fold, t, kg (per m²) }
 */
export function surface(s) {
  const topAt = typeof s.top === 'function' ? s.top : () => s.top;
  const holes = s.holes || [], pieces = [];
  const seams = uniq([0, s.width, ...(s.seams || []).filter((u) => u > EPS && u < s.width - EPS)]);
  if (s.cover) for (let u = s.cover; u < s.width - 0.02; u += s.cover) seams.push(u);   // a last strip under 20 mm goes under the corner flashing
  const us0 = uniq(seams), all = uniq([0, ...(s.joints || [])]);
  const longest = (ua, ub) => Math.max(...[ua, ub, ...(s.kinks || []).filter((u) => u > ua && u < ub)].map(topAt));
  for (let a = 0; a < us0.length - 1; a++) for (let l = 0, levels = s.over && longest(us0[a], us0[a + 1]) <= s.over ? [0] : all; l < levels.length; l++) {
    const ua = us0[a], ub = us0[a + 1], va = levels[l], vb = levels[l + 1] ?? Infinity;
    let us = [ua, ub, ...(s.kinks || []), ...holes.flatMap((h) => [h.u0, h.u1])];
    if (s.fold) {
      const { period, slope } = s.fold, flat = period / 2 - slope;
      for (let k = Math.floor(ua / period); k * period < ub; k++) us.push(...[0, flat, flat + slope, 2 * flat + slope].map((x) => k * period + x));
    }
    us = uniq(us.filter((u) => u >= ua - EPS && u <= ub + EPS));
    // the top line where it goes through this piece's own bottom or upper end
    for (const c of [va, vb]) if (Number.isFinite(c)) {
      const more = [];
      for (let i = 0; i < us.length - 1; i++) { const p = topAt(us[i]) - c, q = topAt(us[i + 1]) - c; if (p * q < 0) more.push(us[i] + (us[i + 1] - us[i]) * p / (p - q)); }
      us = uniq([...us, ...more]);
    }
    const tops = us.map((u) => Math.max(va, Math.min(topAt(u), vb))), high = Math.max(...tops);
    if (high - va < 0.005) continue;
    const rows = uniq([va, ...holes.filter((h) => h.u1 > ua + EPS && h.u0 < ub - EPS).flatMap((h) => [h.v0, h.v1]).filter((v) => v > va + EPS && v < high - EPS)]);
    const gone = new Set();
    let area = 0;
    for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < rows.length; j++) {
      const um = (us[i] + us[i + 1]) / 2, low = rows[j], up = rows[j + 1] ?? high;
      if (holes.some((h) => um > h.u0 && um < h.u1 && low >= h.v0 - EPS && up <= h.v1 + EPS)) { gone.add(`${i},${j}`); continue; }
      const at = (k, v) => Math.min(v, tops[k]);
      area += (us[i + 1] - us[i]) * ((at(i, up) - at(i, low)) + (at(i + 1, up) - at(i + 1, low))) / 2;
    }
    if (area < 0.001) continue;
    pieces.push({ name: s.name, group: s.group, o: s.o, run: s.run, rise: s.rise, out: s.out, t: s.t, us, offs: us.map((u) => (s.fold ? foldAt(s.fold, u) : 0)), rows, tops, gone,
      w: Math.round(Math.min(ub - ua, s.cover || Infinity) * 1000), h: Math.round((high - va) * 1000), area: r3(area), kg: r1(area * s.kg) });
  }
  return pieces;
}

/** Joints no further apart than a panel is long, at the supports given (each a height along the surface). */
function jointsAt(length, supports) {
  const out = [];
  for (let from = 0; length - from > LONGEST;) {
    const next = supports.filter((v) => v > from + 1 && v <= from + LONGEST).pop() ?? from + LONGEST;
    out.push(next);
    from = next;
  }
  return out;
}

/** What stands in an opening of a wall: `wall` is { o, run, rise, out, deep }; h the opening { type, u0, u1, v0, v1 }. */
export function openingParts(wall, h, id) {
  const w = h.u1 - h.u0, tall = h.v1 - h.v0;
  const part = (group, name, t, more = {}, mid = wall.deep / 2) => surface({ group, name, o: along(wall.o, wall.run, h.u0, wall.rise, h.v0, wall.out, Math.max(0, mid - t / 2)), run: wall.run, rise: wall.rise, out: wall.out, width: w, top: tall, t, kg: 0, ...more })
    .map((p) => ({ ...p, opening: id }));
  if (h.type === 'gate') return part('leaf', 'Darvaza seksiyası', 0.04, { joints: [...Array(Math.max(1, Math.round(tall / 0.6))).keys()].slice(1).map((k) => k * tall / Math.max(1, Math.round(tall / 0.6))) });
  if (h.type === 'door' && !h.glass) return part('leaf', 'Qapı', 0.05);
  // a frame with as many lights as keep each under 1.5 m, and the glass in them
  const f = 0.06, n = Math.max(1, Math.ceil(w / 1.5)), light = (w - f * (n + 1)) / n;
  const lights = [...Array(n).keys()].map((k) => ({ u0: f + k * (light + f), u1: f + k * (light + f) + light, v0: f, v1: tall - f }));
  const glass = lights.flatMap((g) => surface({ group: 'glass', name: 'Şüşə', o: along(wall.o, wall.run, h.u0 + g.u0, wall.rise, h.v0 + f, wall.out, Math.max(0.023, wall.deep / 2 - GLASS.t / 2)), run: wall.run, rise: wall.rise, out: wall.out,
    width: light, top: tall - 2 * f, t: GLASS.t, kg: 0 })).map((p) => ({ ...p, opening: id }));
  return [...part('frame', h.type === 'door' ? 'Qapı çərçivəsi' : 'Pəncərə çərçivəsi', 0.07, { holes: lights }), ...glass];
}

/** Windows along a wall of `bays` × `bay`: spread over the bays given, side by side where one is not enough. → { at: [centre], left: how many found no place } */
export function planWindows({ n, w, bay, free }) {
  const fit = Math.max(0, Math.floor((bay - 0.4) / (w + 0.4))), can = Math.min(n, fit * free.length);
  const count = free.map(() => 0);
  for (let done = 0; done < can;) {
    const round = Math.min(free.length, can - done);
    for (let k = 0; k < round; k++) count[Math.floor((k + 0.5) * free.length / round)]++;
    done += round;
  }
  return { at: free.flatMap((b, i) => [...Array(count[i]).keys()].map((k) => (b + (k + 0.5) / count[i]) * bay)), left: n - can };
}
export const DOOR = { w: 1, h: 2.1 };
/** Doors between a gable's posts, nearest its middle first, where the roof leaves the height. → [centre] */
export function planDoors({ n, posts, roofZ, width, foot = 0 }) {
  return posts.slice(1).map((x, i) => ({ c: (x + posts[i]) / 2, gap: x - posts[i] }))
    .filter(({ c, gap }) => gap >= DOOR.w + 0.25 && Math.min(roofZ(c - DOOR.w / 2), roofZ(c + DOOR.w / 2)) >= foot + DOOR.h + 0.25)
    .sort((a, b) => Math.abs(a.c - width / 2) - Math.abs(b.c - width / 2) || a.c - b.c).slice(0, n).map((d) => d.c);
}
/** The openings of a building as holes in its walls (u along the wall in the building's own x or y, v from the ground), and what found no place. */
export function planHoles({ s, W, roofZ, posts, free, foot = 0 }) {
  const notes = [], holes = { left: [], right: [], front: [], back: [] };
  if (s.windows) {
    const { at, left } = planWindows({ n: s.windows, w: s.winW, bay: s.bay, free });
    for (const side of ['left', 'right']) holes[side] = at.map((c) => ({ type: 'window', u0: c - s.winW / 2, u1: c + s.winW / 2, v0: s.sill, v1: s.sill + s.winH }));
    if (left) notes.push(`Hər yan divarda ${left} pəncərəyə yer qalmadı: çarpaz bağlantılı aralıqlara pəncərə qoyulmur`);
  }
  if (s.doors) {
    const at = planDoors({ n: s.doors, posts, roofZ, width: W, foot });
    holes.front = at.map((c) => ({ type: 'door', glass: !!s.glazed, u0: c - DOOR.w / 2, u1: c + DOOR.w / 2, v0: foot, v1: foot + DOOR.h }));
    if (at.length < s.doors) notes.push(`${s.doors - at.length} qapıya ön alında yer qalmadı`);
  }
  if (s.door) holes.back = [{ type: 'gate', u0: (W - s.door.width) / 2, u1: (W + s.door.width) / 2, v0: 0, v1: s.door.height }];
  return { holes, notes };
}
/** open(wall, holes, wall name): the openings numbered, what stands in them added to the pieces; `each` hears of every one (for the flashings). */
export function opener(pieces, openings, each) {
  return (wall, list, wallName) => list.forEach((h) => {
    const id = `N${openings.length + 1}`, w = h.u1 - h.u0, tall = h.v1 - h.v0;
    openings.push({ id, type: h.type, glass: h.type === 'window' || !!h.glass, wall: wallName, w: Math.round(w * 1000), h: Math.round(tall * 1000) });
    pieces.push(...openingParts(wall, h, id));
    each?.(h, w, tall);
  });
}
/** The frame round the openings: posts from the rail below to the rail above, a head and a sill. at(u, v) → a point; b: half the frame's width. */
export function trimOpenings(add, role, b, list, rows, at, out, topAt) {
  for (const h of list) {
    const low = h.v0 < 0.01 ? 0 : rows.filter((z) => z <= h.v0 - b).pop() ?? 0;
    for (const u of [h.u0 - b, h.u1 + b]) add(role, at(u, low), at(u, rows.find((z) => z >= h.v1 + b) ?? Math.max(h.v1 + 2 * b, topAt(u) - 0.1)), out);
    add(role, at(h.u0, h.v1 + b), at(h.u1, h.v1 + b), out);
    if (h.v0 > 0.01) add(role, at(h.u0, h.v0 - b), at(h.u1, h.v0 - b), out);
  }
}

/** A rail from a to b at height z, without what the openings take. */
export function railPieces(a, b, z, openings) {
  let list = [[a, b]];
  for (const h of openings) if (z > h.v0 - 0.02 && z < h.v1 + 0.02) list = list.flatMap(([p, q]) => (h.u1 <= p || h.u0 >= q ? [[p, q]] : [[p, h.u0], [h.u1, q]])).filter(([p, q]) => q - p > 0.1);
  return list;
}

/**
 * ctx: { s, add, ph, pb, W, L, eave, tan, mono, roofZ, columnDepth (0 for an A-frame: no long walls), post: half a gable post's depth,
 *        front, back: the gables' posts [x], railRows: [z] of the long walls, holes: { left, right, front, back }, purlinAt: [v] along the slope }
 */
export function cladHall(ctx) {
  const { s, add, ph, pb, W, L, eave, tan, mono, holes } = ctx;
  const C = claddingOf(s), cos = Math.cos(Math.atan(tan)), sin = Math.sin(Math.atan(tan));
  const lift = (ph('rafter') / 2 + ph('purlin') + C.seat) / cos;
  const under = (x) => eave + (mono ? x : Math.min(x, W - x)) * tan + lift;   // the purlins' top, carried on past the walls
  const pieces = [], openings = [], rail = ph('girt'), long = ctx.columnDepth > 0;
  const xin = long ? ctx.columnDepth + rail + C.seat : -(-lift / tan);                 // the long walls' inner face, out from the column line
  const gable = { front: ctx.post + (s.glazed ? 0 : rail + C.seat), back: ctx.post + rail + C.seat };
  const deep = { front: s.glazed ? GLASS.t : C.deep, back: C.deep };
  const y0 = -(gable.front + deep.front), y1 = L + gable.back + deep.back;
  const put = (spec) => pieces.push(...surface({ t: C.t, fold: C.fold, kg: C.kg, cover: COVER, over: LONGEST, ...spec }));
  const flash = { ridge: mono ? 0 : y1 - y0 + 0.2, eaves: 2 * (y1 - y0 + 0.2), corners: 0, verge: 0, openings: 0, base: 0 };
  const open = opener(pieces, openings, (h, w, tall) => {
    flash.openings += 2 * tall + (h.v0 > 0.01 ? 2 : 1) * w;
    if (h.v0 < 0.01) flash.base -= w;
  });
  const trim = (role, list, rows, at, out, topAt) => trimOpenings(add, role, pb(role) / 2, list, rows, at, out, topAt);

  // the roof: from past the wall (an A-frame: from the ground) up to the ridge, a little over the gables
  const reach = long ? xin + C.deep + 0.15 : xin;
  for (const side of mono ? [1] : [1, -1]) {
    const x0 = side > 0 ? -reach : W + reach, x1 = mono ? W + reach : W / 2, size = Math.abs(x1 - x0) / cos;
    const from = (sin * (ph('rafter') / 2 + ph('purlin')) - reach) / cos;   // where the panel starts, on the purlins' own measure along the slope
    put({ name: 'Dam paneli', group: 'roof', o: P(x0, y0 - 0.1, under(x0)), run: [0, 1, 0], rise: [side * cos, 0, sin], out: [-side * sin, 0, cos], width: y1 - y0 + 0.2, top: size, joints: jointsAt(size, ctx.purlinAt.map((v) => v - from)) });
    if (!mono) {   // the ridge flashing: over the open joint of the two slopes, up to where their outer faces meet
      const lap = 0.15, up = [side * cos, 0, sin], away = [-side * sin, 0, cos];
      pieces.push(...surface({ name: 'Mahya haşiyəsi', group: 'roof', o: along(P(x0, y0 - 0.1, under(x0)), up, size - lap, away, C.deep), run: [0, 1, 0], rise: up, out: away, width: y1 - y0 + 0.2, top: lap + C.deep * tan, t: 0.0008, kg: 0 })
        .map((p) => ({ ...p, opening: 'MH' })));
    }
    flash.verge += 2 * size;
  }

  // the long walls, out to the gables' outer faces
  if (long) for (const [side, name] of [[-1, 'left'], [1, 'right']]) {
    const face = side < 0 ? -xin : W + xin, top = Math.min(under(face), under(face + side * C.deep)), out = [side, 0, 0];
    const list = holes[name].map((h) => ({ ...h, u0: h.u0 - y0, u1: h.u1 - y0 }));
    const wall = { o: P(face, y0, 0), run: [0, 1, 0], rise: [0, 0, 1], out, deep: C.deep };
    put({ ...wall, name: 'Divar paneli', group: 'wall', width: y1 - y0, top, holes: list, joints: jointsAt(top, ctx.railRows) });
    open(wall, list, name);
    const x = face - side * (C.seat + rail / 2);
    trim('trimmer', holes[name], ctx.railRows, (u, z) => P(x, u, z), out, () => top);
    flash.corners += 2 * top; flash.base += y1 - y0;
  }

  // the gables between them, under the roof
  for (const [name, y, side] of [['front', 0, -1], ['back', L, 1]]) {
    const glazed = name === 'front' && s.glazed, out = [0, side, 0], posts = ctx[name];
    const xa = -xin, xb = W + xin, face = y + side * gable[name], topAt = (u) => under(xa + u), highest = under(mono ? W : W / 2);
    const list = holes[name].map((h) => ({ ...h, u0: h.u0 - xa, u1: h.u1 - xa }));
    const wall = { o: P(xa, face, 0), run: [1, 0, 0], rise: [0, 0, 1], out, deep: deep[name] };
    const rows = [];
    const step = glazed ? 3 : s.girtStep;
    for (let z = glazed ? step : 0.5; z < highest - 0.4; z += step) rows.push(r3(z));
    // the rails (behind glass: transoms), from post to post, up to where the roof cuts them off
    const role = glazed ? 'transom' : 'girt', yr = glazed ? y : face - side * (C.seat + rail / 2);
    for (const z of rows) {
      const cut = Math.max(0, (z + 0.15 - eave) / tan || 0), a = mono ? Math.min(W, cut) : cut, b = mono ? W : W - cut;
      if (b - a < 0.3) continue;
      const ends = [a, ...posts.filter((x) => x > a + 0.05 && x < b - 0.05), b];
      for (let i = 0; i < ends.length - 1; i++) for (const [p, q] of railPieces(ends[i], ends[i + 1], z, holes[name])) add(role, P(p, yr, z), P(q, yr, z), out);
    }
    if (glazed) put({ ...wall, name: 'Şüşə vitraj', group: 'glass', width: xb - xa, top: topAt, kinks: [W / 2 - xa], cover: 0, over: 0, seams: posts.slice(1, -1).map((x) => x - xa), joints: rows, holes: list, fold: null, t: GLASS.t, kg: GLASS.kg });
    else put({ ...wall, name: 'Alın paneli', group: 'wall', width: xb - xa, top: topAt, kinks: mono ? [] : [W / 2 - xa], holes: list, joints: jointsAt(highest, rows) });
    open(wall, list, name);
    trim(glazed ? 'transom' : 'trimmer', holes[name].filter((h) => h.type !== 'gate'), rows, (u, z) => P(u, yr, z), out, (u) => under(u));
    flash.base += xb - xa;
  }
  return { ...finish(pieces, openings), flashings: [['Mahya', flash.ridge], ['Karniz', long ? flash.eaves : 0], ['Dam yan kənarı', flash.verge], ['Künc', flash.corners], ['Açılış haşiyəsi', flash.openings], ['Sokol', flash.base]]
    .filter(([, m]) => m > 0.05).map(([name, m]) => ({ name, metres: r1(m) })) };
}

/** The pieces numbered and told apart: what covers (panels) and what stands in the openings (fittings). */
export function finish(pieces, openings) {
  const panels = pieces.filter((p) => !p.opening).map((p, i) => ({ id: `PN${i + 1}`, ...p })), fittings = pieces.filter((p) => p.opening).map((p, i) => ({ id: `${p.opening}.${i + 1}`, ...p }));
  return { panels, fittings, openings, area: r1(panels.reduce((a, p) => a + p.area, 0)), kg: Math.round(panels.reduce((a, p) => a + p.kg, 0)), flashings: [] };
}
