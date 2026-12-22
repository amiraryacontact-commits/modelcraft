/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Metal's fabrication data: the building's single parts with their marks and holes, and the files made from them. DOM-free.
 *
 *   partsOf(hall)            { members: [part], plates: [part], markOf: Map(id → mark) }: pieces alike in profile, length, cuts and holes are one part
 *     a member part: { mark, role, profile, count, ids, length, net, cut: { ws, we, fs, fe }, holes: [{ face, x, y, d }], bent } (mm, degrees)
 *     a plate part:  { mark, name, count, ids, w, l, t, poly: [[x, y] mm], holes: [{ x, y, d }], kg }
 *   dstv(part, info)         one part as a DSTV NC file (Standard description for steel structure pieces, 7th edition, July 1998):
 *                            header (ST), holes (BO), a plate's outline (AK). null for a bent piece
 *   dstvFiles(hall)          { files: [{ name, data }], skipped: [mark] }
 *   sdnf(hall, info)         the whole frame as a Steel Detailing Neutral File 3.0 (members, plates and their holes)
 *   cuttingPlan(hall, opts)  { profiles: [{ profile, stock (mm, null: made to length), bars: [{ parts: [{ mark, length }], left }], metres, waste %, kg }], long, plates, paint m², holes, … }
 *
 * The piece's axes are the standard's: X along it, Y from the bottom flange to the top one, Z from the back to the front (the face v). An
 * angle and a C stand with their web at the back, so a C runs the other way and an angle on its other leg.
 */
import { sub, unit, cross } from './geom.js';
import { axes, corners, hole } from './joints.js';
import { profile, ROLES, CODES } from './engine.js';
import { outline } from './mesh.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const neg = (v) => v.map((q) => -q);
const r2 = (v) => Math.round(v * 100) / 100 || 0;
const DEG = 180 / Math.PI;
const ASCII = { ə: 'e', Ə: 'E', ı: 'i', İ: 'I', ş: 's', Ş: 'S', ç: 'c', Ç: 'C', ğ: 'g', Ğ: 'G', ö: 'o', Ö: 'O', ü: 'u', Ü: 'U', '×': 'x', '·': '-', 'Ø': 'D', '—': '-' };
export const ascii = (s) => String(s ?? '').replace(/[^\x20-\x7e]/g, (c) => ASCII[c] ?? '?');

/** The piece in the standard's axes: { X, Y, Z, from: the member's point where X starts, box: [y0, z0] the section's low corner }. */
export function frameOf(m) {
  const P = profile(m.profile), { axis, u, v } = axes(m);
  const F = P.shape === 'L' ? { X: axis, Y: u, Z: v } : P.shape === 'C' ? { X: neg(axis), Y: v, Z: u } : { X: axis, Y: v, Z: neg(u) };
  const pts = outline(P).outer.map(([a, b]) => [0, 1, 2].map((i) => u[i] * a + v[i] * b));
  const back = F.X !== axis;
  return { ...F, start: back ? 'b' : 'a', stop: back ? 'a' : 'b', y0: Math.min(...pts.map((q) => dot(q, F.Y))), z0: Math.min(...pts.map((q) => dot(q, F.Z))) };
}

/** Holes a member's bolts make in it, by face: v the web, o the top flange, u the bottom one (mm from the piece's corner). */
function holesOf(m, bolts, F, x0) {
  const P = profile(m.profile), out = [], h = P.h / 1000, b = P.b / 1000, t = (P.t || 0) / 1000;
  if (P.shape === 'R' || P.shape === 'F') return out;
  // the walls a bolt can go through: { face, n: the axis across it, lo, hi: where it lies on n }
  const walls = P.shape === 'I' ? [{ face: 'u', n: 'Y', lo: 0, hi: P.tf / 1000 }, { face: 'o', n: 'Y', lo: h - P.tf / 1000, hi: h }, { face: 'v', n: 'Z', lo: (b - P.tw / 1000) / 2, hi: (b + P.tw / 1000) / 2 }]
    : P.shape === 'L' ? [{ face: 'v', n: 'Z', lo: 0, hi: t }, { face: 'u', n: 'Y', lo: 0, hi: t }]
      : P.shape === 'C' ? [{ face: 'v', n: 'Z', lo: 0, hi: t }]
        : P.shape === 'Z' ? [{ face: 'v', n: 'Z', lo: b - t / 2, hi: b + t / 2 }]
          : [{ face: 'u', n: 'Y', lo: 0, hi: t }, { face: 'o', n: 'Y', lo: h - t, hi: h }, { face: 'v', n: 'Z', lo: b - t, hi: b }, { face: 'h', n: 'Z', lo: 0, hi: t }];
  const L = m.length;
  for (const B of bolts) {
    const A = unit(B.axis);
    for (const w of walls) {
      const along = dot(A, F[w.n]);
      if (Math.abs(along) < 0.98) continue;
      for (const p of B.at) {
        const q = sub(p, m[F.start]), x = dot(q, F.X) - x0, y = dot(q, F.Y) - F.y0, z = dot(q, F.Z) - F.z0, c = w.n === 'Y' ? y : z, s = w.n === 'Y' ? z : y;
        const [lo, hi] = [c + B.from * along, c + B.to * along].sort((a, b) => a - b);
        if (Math.min(hi, w.hi) - Math.max(lo, w.lo) < 0.0005 || x < 0 || x > L || s < 0 || s > (w.n === 'Y' ? b : h)) continue;
        out.push({ face: w.face, x: r2(x * 1000), y: r2(s * 1000), d: hole(B.d) });
      }
    }
  }
  return out;
}

const HOLE_ORDER = (a, b) => a.face.localeCompare(b.face) || a.x - b.x || a.y - b.y;
/** The cut at each end, degrees counter-clockwise off square: in the front view (web) and in the bottom one (flange). */
function cutsOf(m, F) {
  const at = (end, k) => { const n = m.ends?.[end]?.n; return n ? r2(Math.atan(dot(n, F[k]) / dot(n, F.X)) * DEG) || 0 : 0; };
  return { ws: at(F.start, 'Y'), we: at(F.stop, 'Y'), fs: at(F.start, 'Z'), fe: at(F.stop, 'Z') };
}

/** The ways to lay a section that leave it the same section: which axes turn (X end for end, Y and Z), and an angle's legs change places. */
const TURNS = { I: ['yz', 'xz', 'xy'], O: ['yz', 'xz', 'xy'], R: ['yz', 'xz', 'xy'], F: ['yz', 'xz', 'xy'], C: ['xy'], Z: ['yz'], L: ['swap'] };
function turned(q, how, P) {
  const c = q.cut, L = q.length, X = how.includes('x') || how === 'swap', legs = how === 'swap';
  const [y, z] = legs ? [1, 1] : [how.includes('y') ? -1 : 1, how.includes('z') ? -1 : 1], x = X ? -1 : 1;
  const [w0, w1, f0, f1] = legs ? [c.fs, c.fe, c.ws, c.we] : [c.ws, c.we, c.fs, c.fe];   // seen with Y and Z changed over
  const cut = { ws: (X ? w1 : w0) * x * y || 0, we: (X ? w0 : w1) * x * y || 0, fs: (X ? f1 : f0) * x * z || 0, fe: (X ? f0 : f1) * x * z || 0 };
  const face = { v: legs ? 'u' : z < 0 && P.shape === 'O' ? 'h' : 'v', h: z < 0 ? 'v' : 'h', o: y < 0 ? 'u' : 'o', u: legs ? 'v' : y < 0 ? 'o' : 'u' };
  const holes = q.holes.map((h) => ({ face: face[h.face], x: r2(X ? L - h.x : h.x), y: r2(h.face === 'v' || h.face === 'h' ? (y < 0 ? P.h - h.y : h.y) : (z < 0 ? P.b - h.y : h.y)), d: h.d }));
  return { length: L, cut, holes: holes.sort(HOLE_ORDER) };
}
export function memberPart(m, bolts) {
  const P = profile(m.profile);
  if (m.path) return { length: Math.round(m.length * 10000) / 10, cut: { ws: 0, we: 0, fs: 0, fe: 0 }, holes: [] };
  const F = frameOf(m);
  // the longest corner at the start is X = 0
  const x0 = Math.min(...corners(m, P, F.start).map((q) => dot(sub(q, m[F.start]), F.X)));
  const part = { length: Math.round(m.length * 1000 * 10) / 10, cut: cutsOf(m, F), holes: holesOf(m, bolts, F, x0).sort(HOLE_ORDER) };
  // a piece turned over is the same piece: of the ways to lay it always the same one
  return [part, ...(TURNS[P.shape] || []).map((how) => turned(part, how, P))].sort((p, q) => keyOf(q).localeCompare(keyOf(p)))[0];
}
const n1 = (v) => (Math.round(v * 2) / 2).toFixed(1);
const keyOf = (p) => [Math.round(p.length), ...['ws', 'we', 'fs', 'fe'].map((k) => p.cut[k].toFixed(1)), ...p.holes.map((h) => `${h.face}${n1(h.x)},${n1(h.y)},${h.d}`)].join('|');

export function partsOf(hall) {
  const byMember = new Map();
  for (const b of hall.bolts || []) for (const id of b.joins) (byMember.get(id) || byMember.set(id, []).get(id)).push(b);
  const markOf = new Map(), groups = new Map(), next = {};
  for (const m of hall.members) {
    const part = memberPart(m, byMember.get(m.id) || []), key = `${m.role}|${m.profile}|${m.path ? 'bent' : ''}|${keyOf(part)}`;
    let g = groups.get(key);
    if (!g) {
      const code = CODES[m.role];
      next[code] = (next[code] || 0) + 1;
      groups.set(key, g = { mark: `${code}-${next[code]}`, role: m.role, profile: m.profile, count: 0, ids: [], net: m.net ?? m.length, bent: !!m.path, ...part });
    }
    g.count++; g.ids.push(m.id); markOf.set(m.id, g.mark);
  }
  const plates = new Map();
  for (const p of (hall.plates || []).filter((q) => q.poly)) {
    const u0 = Math.min(...p.poly.map((q) => q[0])), v0 = Math.min(...p.poly.map((q) => q[1]));
    // on its long side, the outline counter-clockwise; of the ways to lay it (turned round, turned over) always the same one
    const lay = (how) => {
      let W = (Math.max(...p.poly.map((q) => q[0])) - u0) * 1000, H = (Math.max(...p.poly.map((q) => q[1])) - v0) * 1000, pts = p.poly.map(([a, b]) => [(a - u0) * 1000, (b - v0) * 1000]), hs = p.holes.map((h) => ({ ...h }));
      const map = (f) => { pts = pts.map(f); hs = hs.map((h) => { const [x, y] = f([h.x, h.y]); return { x, y, d: h.d }; }); };
      if (how & 1) map(([x, y]) => [W - x, y]);
      if (how & 2) map(([x, y]) => [x, H - y]);
      if (how & 4) { map(([x, y]) => [y, x]); [W, H] = [H, W]; }
      const area = pts.reduce((s, q, i) => { const n = pts[(i + 1) % pts.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0);
      if (area < 0) pts.reverse();
      const from = pts.reduce((k, q, i) => (q[0] + q[1] * 1.0001 < pts[k][0] + pts[k][1] * 1.0001 - 1e-6 ? i : k), 0);
      pts = [...pts.slice(from), ...pts.slice(0, from)].map((q) => q.map(r2));
      return { l: r2(W), w: r2(H), poly: pts, holes: hs.map((h) => ({ x: r2(h.x), y: r2(h.y), d: h.d })).sort((a, b) => a.x - b.x || a.y - b.y) };
    };
    const kk = (q) => [Math.round(q.l), Math.round(q.w), ...q.poly.map((a) => a.map(n1)), ...q.holes.map((h) => [n1(h.x), n1(h.y), h.d])].join('|');
    const best = [0, 1, 2, 3, 4, 5, 6, 7].map(lay).filter((q) => q.l >= q.w - 0.01).sort((a, b) => kk(a).localeCompare(kk(b)))[0];
    const key = `${p.name}|${p.t}|${kk(best)}`;
    let g = plates.get(key);
    if (!g) plates.set(key, g = { mark: `PL-${plates.size + 1}`, name: p.name, t: p.t, kg: p.kg, count: 0, ids: [], ...best });
    g.count++; g.ids.push(p.id); markOf.set(p.id, g.mark);
  }
  return { members: [...groups.values()], plates: [...plates.values()], markOf };
}

// ---- DSTV NC ----
const RADIUS = {
  IPE: { 80: 5, 100: 7, 120: 7, 140: 7, 160: 9, 180: 9, 200: 12, 220: 12, 240: 15, 270: 15, 300: 15, 330: 18, 360: 18, 400: 21, 450: 21, 500: 21, 550: 24, 600: 24 },
  HEA: { 100: 12, 120: 12, 140: 12, 160: 15, 180: 15, 200: 18, 220: 18, 240: 21, 260: 24, 280: 24, 300: 27, 320: 27, 340: 27, 360: 27, 400: 27 },
  HEB: { 100: 12, 120: 12, 140: 12, 160: 15, 180: 15, 200: 18, 220: 18, 240: 21, 260: 24, 280: 24, 300: 27 },
};
const NC_CODE = { I: 'I', L: 'L', C: 'C', Z: 'SO', O: 'M', R: 'RU', F: 'B' };
/** Paint: the outline's length, m² for each metre. */
export const paintPerMetre = (P) => outline(P).outer.reduce((s, q, i, a) => { const n = a[(i + 1) % a.length]; return s + Math.hypot(n[0] - q[0], n[1] - q[1]); }, 0);

export function dstv(part, info = {}) {
  if (part.bent) return null;
  const f = (v, w = 11, d = 2) => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d).padStart(w);
  const text = (s) => '  ' + ascii(s).slice(0, 78), out = ['ST', `** Dravo Metal - ${ascii(info.title || '')}`.trimEnd()];
  const head = (name, code, dims, texts) => {
    out.push(text(info.order || info.title || 'Dravo'), text(info.drawing || part.mark), text(info.phase || '1'), text(part.mark), text(info.grade || 'S355J2'), '  ' + part.count, text(name), '  ' + code);
    for (const [v, d] of dims) out.push(f(v, 11, d));
    for (let i = 0; i < 4; i++) out.push(text(texts[i] || ''));
  };
  if (part.profile) {
    const P = profile(part.profile), c = part.cut, flat = P.shape === 'F', wall = P.t || 0;
    const r = P.shape === 'I' ? RADIUS[P.family]?.[part.profile.split(' ')[1]] || 0 : 0;
    head(P.shape === 'L' ? `L${P.h}x${P.b}x${P.t}` : part.profile.replace(/[\s]/g, ''), NC_CODE[P.shape], [
      [part.length, 2], [P.h, 2], [flat ? 0 : P.b, 2], [flat ? 0 : P.tf || wall, 2], [flat ? P.b : P.tw || wall, 2], [r, 2],
      [flat ? P.b * 7.85 : P.kg, 3], [flat ? 2 : paintPerMetre(P), 3], [c.ws, 3], [c.we, 3], [c.fs, 3], [c.fe, 3]], [ROLES[part.role], P.lip ? `lip ${P.lip}` : '']);
  } else {
    head(`PL${part.t}`, 'B', [[part.l, 2], [part.w, 2], [0, 2], [0, 2], [part.t, 2], [0, 2], [part.t * 7.85, 3], [2, 3], [0, 3], [0, 3], [0, 3], [0, 3]], [part.name]);
  }
  if (part.holes.length) {
    out.push('BO');
    for (const h of part.holes) { const face = h.face || 'v'; out.push(`  ${face}${f(h.x)}${face === 'v' || face === 'h' ? 'u' : 's'}${f(h.y)}${f(h.d, 8)}${f(0, 8)}`); }
  }
  if (part.poly) {
    out.push('AK');
    for (const [x, y] of [...part.poly, part.poly[0]]) out.push(`  v${f(x)}u${f(y)}${f(0, 8)}`);
  }
  out.push('EN');
  return out.join('\r\n') + '\r\n';
}

export function dstvFiles(hall, info = {}) {
  const { members, plates } = partsOf(hall), files = [], skipped = [];
  for (const p of [...members, ...plates]) {
    const data = dstv(p, { title: hall.summary.title, grade: hall.spec.grade, ...info });
    if (data) files.push({ name: `${p.mark}.nc1`, data }); else skipped.push(p.mark);
  }
  return { files, skipped };
}

// ---- SDNF 3.0 ----
/** A profile's name with all its sizes, as detailing programs read it: IPE400, L70x70x7, SHS100x100x4, C200x75x2x20. */
const sdnfName = (P) => (P.shape === 'I' || P.shape === 'R' ? P.name.replace(/\s/g, '') : P.shape === 'F' ? `FL${P.h}x${P.b}` : `${P.family}${P.h}x${P.b}x${P.t}${P.lip ? `x${P.lip}` : ''}`);
/** structure: the building's name in the file; a program that reads a second file of the same name takes it for the same building. */
export function sdnf(hall, { project = 'Dravo', structure = hall.summary.title, date = new Date() } = {}) {
  const { markOf } = partsOf(hall), Q = (s, w = 24) => `"${ascii(s).replace(/"/g, "'").slice(0, w)}"`;
  const mm = (v, d = 1) => String(Math.round(v * 1000 * 10 ** d) / 10 ** d || 0), pt = (p) => p.map((v) => mm(v)).join(' '), un = (v) => v.map((q) => String(Math.round(q * 1e6) / 1e6 || 0)).join(' ');
  const day = date.toISOString().slice(0, 10), time = date.toISOString().slice(11, 19), stamp = `0 "" 0 ${Q(day)} ${Q(time)} ${Q(day)} ${Q(time)} 0 0`;
  const grade = hall.spec.grade || 'S355J2', out = ['Packet 00', Q('SDNF Version 3.0'), Q('Dravo'), Q(''), Q(structure, 80), Q(project, 80), `${Q(day)} ${Q(time)}`, `0 ${Q('Dravo Metal', 64)}`, Q('')
    , '0', '# Written by Dravo Metal. Sizes by rule of thumb, not a structural design.'];
  const list = hall.members.filter((m) => !m.path), num = new Map(hall.members.map((m, i) => [m.id, i + 1]));
  out.push('Packet 10', `${Q('millimeters')} ${list.length}`);
  for (const m of list) {
    const { axis, v } = axes(m), L = Math.hypot(...sub(m.b, m.a)), back = (end) => { const e = m.ends?.[end]; return e ? (end === 'a' ? 1 : -1) * dot(sub(e.p, m[end]), e.n) / dot(axis, e.n) : 0; };
    const [ca, cb] = [back('a'), back('b')];
    const upright = Math.abs(axis[2]) > 0.98 ? 'column' : /brace|diagonal/.test(m.role) ? 'brace' : 'beam';
    out.push(`${num.get(m.id)} 10 0 0 ${Q(upright)} ${Q(markOf.get(m.id))} 0`, `${Q(sdnfName(profile(m.profile)))} ${Q(grade)} 0 0 0`, `${un(v)} ${pt(m.a)} ${pt(m.b)} ${mm(Math.min(ca, L))} ${mm(Math.min(cb, L))}`,
      '0 0', '0 0 0 0 0 0', '0 0 0 0 0 0 0 0 0 0 0 0', stamp, '0 0 0 0 0 0 0 0 0 0 0 0', '0 0 0 0 0 0 0', '0 0 0 0 0 0');
  }
  const plates = (hall.plates || []).filter((p) => p.poly), at = (p, u, v, w) => p.o.map((q, i) => q + p.x[i] * u + p.y[i] * v + p.n[i] * w);
  const holes = [];
  out.push('Packet 20', `${Q('millimeters')} ${Q('millimeters')} ${plates.length}`);
  plates.forEach((p, k) => {
    const T = p.t / 1000, loop = [...p.poly, p.poly[0]], line = (w) => loop.map(([u, v], i) => `${pt(at(p, u, v, w))} ${i === loop.length - 1 ? 0 : 1}`);
    out.push(`${k + 1} 1 0 0 ${Q('plate')} 0`, `${Q(markOf.get(p.id))} ${Q(grade)} ${mm(T)} ${loop.length} 0 0`, ...line(T), ...line(0), stamp, '0 0 0', '0 0 0 0 0', '0 0 0 0 0 0');
    const u0 = Math.min(...p.poly.map((q) => q[0])), v0 = Math.min(...p.poly.map((q) => q[1]));
    for (const h of p.holes) holes.push([`${holes.length + 1} ${k + 1}`, `2 ${mm(T)} 1`, ...[T, 0].map((w) => `${pt(at(p, u0 + h.x / 1000, v0 + h.y / 1000, w))} ${mm(h.d / 2000)}`), '0 0 0 0', '0 0 0']);
  });
  if (holes.length) out.push('Packet 22', `${Q('millimeters')} ${Q('millimeters')} ${holes.length}`, ...holes.flat());
  return out.join('\r\n') + '\r\n';
}

// ---- the workshop ----
/** The lengths a profile is sold in, metres. Cold-formed purlins and rails come from the roller at their own length: no stock, no waste. */
const STOCK_OF = (P) => (P.shape === 'I' ? [12, 15, 18] : P.shape === 'C' || P.shape === 'Z' ? [] : [6, 12]);
/** One stock length: the longest pieces first, each into the fullest bar it still fits; kerf and a trimmed end counted (mm). */
function pack(list, stock, kerf, trim) {
  const room = stock - trim, bars = [];
  for (const x of list) {
    if (x.length > room) { bars.push({ parts: [x], left: 0, special: x.length }); continue; }
    let bar = null;
    for (const b of bars) if (!b.special && b.left >= x.length && (!bar || b.left < bar.left)) bar = b;
    if (!bar) bars.push(bar = { parts: [], left: room });
    bar.parts.push(x); bar.left = Math.max(0, bar.left - x.length - kerf);
  }
  return { stock, bars, bought: bars.reduce((s, b) => s + (b.special || stock), 0), special: bars.filter((b) => b.special).length };
}
/** How the bars are cut, for each profile from the stock length that wastes least. A bracing rod is two halves, one each side of its turnbuckle. */
export function cuttingPlan(hall, { kerf = 4, trim = 10 } = {}) {
  const { members, plates } = partsOf(hall), by = new Map(), long = [];
  for (const p of members) {
    const halves = p.role === 'brace' ? 2 : 1, list = by.get(p.profile) || by.set(p.profile, []).get(p.profile);
    for (let i = 0; i < p.count * halves; i++) list.push({ mark: p.mark, length: Math.ceil(p.length / halves) });
  }
  const profiles = [...by].map(([name, list]) => {
    const P = profile(name), sorted = list.sort((a, b) => b.length - a.length), used = list.reduce((s, x) => s + x.length, 0), stocks = STOCK_OF(P);
    const row = (o) => ({ profile: name, pieces: list.length, used: Math.round(used / 100) / 10, metres: Math.round(o.bought / 100) / 10, waste: Math.round((1 - used / o.bought) * 1000) / 10, kg: Math.round(o.bought / 1000 * P.kg), stock: o.stock, bars: o.bars });
    if (!stocks.length) return row({ stock: null, bars: [], bought: used });
    const best = stocks.map((m) => pack(sorted, m * 1000, kerf, trim)).sort((a, b) => a.special - b.special || a.bought - b.bought)[0];
    for (const b of best.bars) if (b.special) long.push({ profile: name, ...b.parts[0], stock: best.stock });
    return row(best);
  }).sort((a, b) => b.kg - a.kg);
  // plates by thickness: the rectangles they are cut from
  const th = new Map();
  for (const p of plates) { const x = th.get(p.t) || { t: p.t, count: 0, area: 0 }; x.count += p.count; x.area += p.count * p.l * p.w / 1e6; th.set(p.t, x); }
  const paint = members.reduce((s, p) => s + p.count * p.net * paintPerMetre(profile(p.profile)), 0) + plates.reduce((s, p) => s + 2 * p.count * p.l * p.w / 1e6, 0);
  const holes = members.reduce((s, p) => s + p.count * p.holes.length, 0) + plates.reduce((s, p) => s + p.count * p.holes.length, 0);
  return { profiles, long, plates: [...th.values()].sort((a, b) => a.t - b.t).map((x) => ({ ...x, area: Math.round(x.area * 100) / 100, kg: Math.round(x.area * x.t * 7.85) })), paint: Math.round(paint), holes,
    pieces: members.reduce((s, p) => s + p.count, 0) + plates.reduce((s, p) => s + p.count, 0), marks: members.length + plates.length };
}
