/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Metal's shop drawings: the general sheet (frame, long side, anchor plan, each piece with its mark), then every part mark by itself:
 * a member in front and flange views with its holes, cuts and running dimensions, the plates six to a sheet. DOM-free.
 *
 *   shopDrawings(hall) → pages for dravo.report.sheets (io/sheet-pdf.js): [{ w, h, items, name }], mm on paper, y down
 *
 * Lengths on a member's sheet are shortened between its holes (a break line shows where): read the numbers, don't measure.
 */
import { axes } from './joints.js';
import { outline } from './mesh.js';
import { partsOf, frameOf } from './fab.js';
import { profile, ROLES } from './engine.js';

const INK = '#1f2328', DIM = '#3d6a8a', SOFT = '#8b949e', HOLE = '#b4432b', FILL = '#eef1f4';
const n0 = (v) => String(Math.round(v)), n1 = (v) => String(Math.round(v * 10) / 10);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** One sheet: a frame, a title block, and what draws on it. */
function sheet(w, h, info) {
  const items = [];
  const path = (cmds, o = {}) => items.push({ kind: 'path', cmds, stroke: INK, width: 0.25, ...o });
  const poly = (pts, o) => path([...pts.map(([x, y], i) => [i ? 'L' : 'M', x, y]), ['Z']], o);
  const line = (x0, y0, x1, y1, o) => path([['M', x0, y0], ['L', x1, y1]], o);
  const text = (s, x, y, size = 2.5, o = {}) => items.push({ kind: 'text', text: String(s), x, y, size, angle: 0, anchor: 'start', fill: INK, ...o });
  const circle = (x, y, r, o) => { const k = 0.5523 * r; path([['M', x + r, y], ['C', x + r, y + k, x + k, y + r, x, y + r], ['C', x - k, y + r, x - r, y + k, x - r, y], ['C', x - r, y - k, x - k, y - r, x, y - r], ['C', x + k, y - r, x + r, y - k, x + r, y], ['Z']], o); };
  /** A dimension along a line at y (or x): ticks at both ends, the number over it. */
  const dimH = (x0, x1, y, s) => {
    line(x0, y, x1, y, { stroke: DIM, width: 0.13 });
    for (const x of [x0, x1]) line(x - 0.8, y + 0.8, x + 0.8, y - 0.8, { stroke: DIM, width: 0.25 });
    text(s, (x0 + x1) / 2, y - 0.8, 2.3, { anchor: 'middle', fill: DIM });
  };
  const dimV = (x, y0, y1, s) => {
    line(x, y0, x, y1, { stroke: DIM, width: 0.13 });
    for (const y of [y0, y1]) line(x - 0.8, y + 0.8, x + 0.8, y - 0.8, { stroke: DIM, width: 0.25 });
    text(s, x - 0.8, (y0 + y1) / 2, 2.3, { anchor: 'middle', angle: -90, fill: DIM });
  };
  poly([[8, 8], [w - 8, 8], [w - 8, h - 8], [8, h - 8]], { width: 0.5 });
  const y = h - 22;
  line(8, y, w - 8, y, { width: 0.35 });
  text(info.title, 11, y + 5.5, 3.6); text(info.sub, 11, y + 10.5, 2.5, { fill: SOFT });
  text('Dravo Metal', w - 11, y + 5.5, 3, { anchor: 'end' }); text(info.project, w - 11, y + 10.5, 2.5, { anchor: 'end', fill: SOFT });
  return { w, h, items, name: info.title, path, poly, line, text, circle, dimH, dimV, bottom: y };
}

/** Lengths to paper: true to scale between close points, a long empty stretch cut short. → { X, breaks, scale } */
function shorten(points, scale, room) {
  const xs = [...new Set(points.map((p) => Math.round(p * 10) / 10))].sort((a, b) => a - b);
  const gaps = xs.slice(1).map((x, i) => (x - xs[i]) * scale), sum = (cap) => gaps.reduce((s, g) => s + Math.min(g, cap), 0);
  let lo = 0, hi = Math.max(...gaps, 1);
  if (sum(hi) > room) for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (sum(mid) > room) hi = mid; else lo = mid; } else lo = hi;
  const at = [0], breaks = [];
  gaps.forEach((g, i) => { const d = Math.min(g, lo); at.push(at[i] + d); if (g > lo + 0.5) breaks.push(at[i] + d / 2); });
  const X = (v) => {
    if (v <= xs[0]) return (v - xs[0]) * scale;
    for (let i = 1; i < xs.length; i++) if (v <= xs[i] + 1e-6) return at[i - 1] + (at[i] - at[i - 1]) * (v - xs[i - 1]) / (xs[i] - xs[i - 1]);
    return at.at(-1) + (v - xs.at(-1)) * scale;
  };
  return { X, breaks, wide: at.at(-1) };
}
const SCALES = [1, 2, 2.5, 5, 10, 15, 20, 25, 50, 100, 200, 500];
const scaleFor = (size, room) => 1 / (SCALES.find((s) => size / s <= room) || 1000);

function memberSheet(p, project) {
  const P = profile(p.profile), kg = p.net * P.kg, L = p.length;
  const S = sheet(297, 210, { title: `${p.mark} · ${ROLES[p.role]} · ${p.profile}`, sub: `${p.count} ədəd · uzunluq ${n1(L)} mm · ${n1(kg)} kq/ədəd · cəmi ${n0(kg * p.count)} kq`, project });
  const tan = (d) => Math.tan(d * Math.PI / 180), c = p.cut, k = Math.min(scaleFor(P.h, 36), scaleFor(P.b, 28));
  // where each edge of a view starts and ends: the corner lines of the box, the longest at 0 and L
  const start = (y, z) => { const e = (a, b) => -a * tan(c.ws) - b * tan(c.fs), low = Math.min(e(0, 0), e(P.h, 0), e(0, P.b), e(P.h, P.b)); return e(y, z) - low; };
  const stop = (y, z) => { const e = (a, b) => -a * tan(c.we) - b * tan(c.fe), top = Math.max(e(0, 0), e(P.h, 0), e(0, P.b), e(P.h, P.b)); return L + e(y, z) - top; };
  const corners = [0, P.h].flatMap((y) => [0, P.b].flatMap((z) => [start(y, z), stop(y, z)]));
  const { X, breaks, wide } = shorten([0, L, ...corners, ...p.holes.map((h) => h.x)], k, 205);
  const x0 = 26, ox = (v) => x0 + X(v);
  /** A view: across its height is the section's y (web) or z (flange). */
  const view = (label, faces, high, top, at, walls) => {
    const Y = (v) => top + (high - v) * k, holes = p.holes.filter((h) => faces.includes(h.face));
    const edge = (v) => [ox(start(...at(v))), ox(stop(...at(v)))];
    const [a0, a1] = edge(0), [b0, b1] = edge(high);
    S.poly([[a0, Y(0)], [a1, Y(0)], [b1, Y(high)], [b0, Y(high)]], { width: 0.4, fill: FILL });
    for (const w of walls) { const [q0, q1] = edge(w); S.line(q0, Y(w), q1, Y(w), { width: 0.18, stroke: SOFT }); }
    for (const b of breaks) {
      const x = x0 + b, t = Y(high) - 2, u = Y(0) + 2, m = (t + u) / 2;
      S.poly([[x - 1, t], [x + 1, t], [x + 1, u], [x - 1, u]], { stroke: null, fill: '#ffffff' });
      for (const s of [-1, 1]) S.path([['M', x + s, t], ['L', x + s, m - 1.5], ['L', x + s + 1.2, m - 0.5], ['L', x + s - 1.2, m + 0.5], ['L', x + s, m + 1.5], ['L', x + s, u]], { width: 0.18, stroke: SOFT });
    }
    for (const h of holes) {
      const x = ox(h.x), y = Y(h.y), r = Math.max(0.5, h.d * k / 2);
      S.circle(x, y, r, { stroke: HOLE, width: 0.25, fill: '#ffffff' });
      S.line(x - r - 0.8, y, x + r + 0.8, y, { stroke: HOLE, width: 0.1 }); S.line(x, y - r - 0.8, x, y + r + 0.8, { stroke: HOLE, width: 0.1 });
    }
    S.text(label, 11, top - 3, 2.5, { fill: SOFT });
    S.dimV(x0 - 5, Y(0), Y(high), n0(high));
    if (!holes.length) return Y(0);
    // the holes' places: running from the start, a row under the view; how high they sit, by the first column of each pattern
    const cols = [...new Set(holes.map((h) => h.x))].sort((a, b) => a - b), y = Y(0) + 5;
    S.line(x0, y, ox(cols.at(-1)), y, { stroke: DIM, width: 0.13 });
    S.circle(x0, y, 0.6, { stroke: DIM, width: 0.25 });
    let last = -9, low = 0;
    for (const v of cols) {
      const x = ox(v);
      low = x - last < 9 ? (low + 1) % 3 : 0;
      S.line(x, Y(0) + 1, x, y + 0.8, { stroke: DIM, width: 0.1 });
      S.text(n1(v), x, y + 3.4 + low * 2.8, 2.2, { anchor: 'middle', fill: DIM });
      last = x;
    }
    const up = [...new Set(holes.map((h) => h.y))].sort((a, b) => a - b), dia = [...new Set(holes.map((h) => h.d))];
    S.text(`${holes.length} deşik ${dia.map((d) => `Ø${d}`).join(', ')} · alt kənardan ${up.map(n1).join(', ')} mm`, x0 + 12, top - 3, 2.4, { fill: HOLE });
    return y + 11;
  };
  const web = P.shape === 'I' ? [P.tf, P.h - P.tf] : P.t ? (P.shape === 'L' ? [P.t] : [P.t, P.h - P.t]) : [], flat = P.shape === 'I' ? [(P.b - P.tw) / 2, (P.b + P.tw) / 2] : P.t && P.shape === 'L' ? [P.t] : [];
  let y = 28;
  S.dimH(ox(0), ox(L), y - 8, n1(L));
  const cuts = [['ws', 'divar', 'başlanğıc'], ['we', 'divar', 'son'], ['fs', 'rəf', 'başlanğıc'], ['fe', 'rəf', 'son']].filter(([q]) => Math.abs(c[q]) > 0.05).map(([q, face, end]) => `${end}, ${face} üzrə ${n1(c[q])}°`);
  y = view('Ön görünüş (divar)', ['v'], P.h, y, (v) => [v, P.b / 2], web) + 9;
  const flange = Math.abs(c.fs) > 0.05 || Math.abs(c.fe) > 0.05 || p.holes.some((h) => h.face === 'u');
  if (flange && P.shape !== 'R') y = view(P.shape === 'L' ? 'İkinci rəf' : 'Alt rəf', ['u'], P.b, y, (v) => [0, v], flat) + 9;
  if (p.holes.some((h) => h.face === 'o')) y = view('Üst rəf', ['o'], P.b, y, (v) => [P.h, v], flat) + 9;
  if (p.holes.some((h) => h.face === 'h')) y = view('Arxa divar', ['h'], P.h, y, (v) => [v, 0], web) + 9;
  // the section, as the machine sees it
  const cx = 262, cy = 52, { outer, inner } = outline(P), m = { a: [0, 0, 0], b: [1, 0, 0], depth: [0, 1, 0], profile: p.profile }, F = frameOf({ ...m, length: 1 }), A = axes(m);
  const q = ([a, b]) => { const w = [0, 1, 2].map((i) => A.u[i] * a + A.v[i] * b); return [cx - (dot(w, F.Z) - F.z0 - P.b / 2000) * 1000 * k, cy - (dot(w, F.Y) - F.y0 - P.h / 2000) * 1000 * k]; };
  S.poly(outer.map(q), { width: 0.35, fill: '#c9d1d9' });
  if (inner) S.poly(inner.map(q), { width: 0.35, fill: '#ffffff' });
  S.text('Kəsik', cx, cy - P.h * k / 2 - 4, 2.5, { anchor: 'middle', fill: SOFT });
  let ty = Math.max(cy + P.h * k / 2 + 9, 84);
  for (const s of [P.shape === 'I' ? `h ${P.h}, b ${P.b}, divar ${P.tw}, rəf ${P.tf} mm` : P.shape === 'R' ? `Ø${P.d} mm` : `${P.h}×${P.b}×${P.t || ''} mm${P.lip ? `, dodaq ${P.lip}` : ''}`, `${P.kg} kq/m`, ...cuts.map((s) => `Kəsik: ${s}`),
    p.bent ? 'Əyilmiş hissə: uzunluq açılmış halda' : '', p.role === 'brace' ? 'İki yarıya kəsilir (ortada dartıcı mufta)' : '']) if (s) { S.text(s, cx, ty, 2.3, { anchor: 'middle' }); ty += 4; }
  S.text(`Miqyas 1:${n1(1 / k)}${breaks.length ? ' · uzunluq qısaldılıb, ölçülər rəqəmlə oxunur' : ''}`, 11, S.bottom - 2.5, 2.2, { fill: SOFT });
  S.text(`Yer: ${p.ids.slice(0, 14).join(', ')}${p.ids.length > 14 ? ` … (+${p.ids.length - 14})` : ''}`, 297 - 11, S.bottom - 2.5, 2.2, { anchor: 'end', fill: SOFT });
  return S;
}

function plateSheets(plates, project) {
  const pages = [];
  for (let i = 0; i < plates.length; i += 6) {
    const S = sheet(297, 210, { title: `Lövhələr ${plates[i].mark} – ${plates[Math.min(i + 5, plates.length - 1)].mark}`, sub: 'Deşiklər sol alt küncdən; ölçülər mm', project });
    plates.slice(i, i + 6).forEach((p, j) => {
      const cw = 281 / 3, ch = 90, x = 8 + (j % 3) * cw, y = 8 + Math.floor(j / 3) * ch;
      S.poly([[x, y], [x + cw, y], [x + cw, y + ch], [x, y + ch]], { width: 0.18, stroke: SOFT });
      S.text(`${p.mark} · ${p.name}`, x + 3, y + 5.5, 2.9);
      S.text(`${p.count} ədəd · t = ${p.t} mm · ${p.kg} kq${p.holes.length ? ` · ${p.holes.length}×Ø${[...new Set(p.holes.map((h) => h.d))].join('/')}` : ''}`, x + 3, y + 9.5, 2.3, { fill: SOFT });
      const k = Math.min(scaleFor(p.l, 66), scaleFor(p.w, 46)), ox = x + 14 + (72 - p.l * k) / 2, oy = y + 17 + (50 + p.w * k) / 2;
      const q = ([a, b]) => [ox + a * k, oy - b * k];
      S.poly(p.poly.map(q), { width: 0.4, fill: FILL });
      for (const h of p.holes) S.circle(...q([h.x, h.y]), Math.max(0.5, h.d * k / 2), { stroke: HOLE, width: 0.25, fill: '#ffffff' });
      S.dimH(ox, ox + p.l * k, oy - p.w * k - 3, n1(p.l)); S.dimV(ox - 4, oy, oy - p.w * k, n1(p.w));
      const xs = [...new Set(p.holes.map((h) => h.x))].sort((a, b) => a - b), ys = [...new Set(p.holes.map((h) => h.y))].sort((a, b) => a - b);
      if (xs.length) { S.text(`→ ${xs.map(n1).join(', ')}`, x + 3, y + ch - 6.5, 2.1, { fill: DIM }); S.text(`↑ ${ys.map(n1).join(', ')}`, x + 3, y + ch - 3, 2.1, { fill: DIM }); }
    });
    pages.push(S);
  }
  return pages;
}

/** The whole building on one A3 sheet: a frame, the long side, the anchors in plan, with the marks. */
function generalSheet(hall, parts, project) {
  const s = hall.summary, S = sheet(420, 297, { title: `Ümumi görünüş · ${s.title}`, sub: `${s.members} element, ${s.plates} lövhə, ${Math.round(s.mass / 100) / 10} t polad`, project });
  const kind = hall.spec.kind, W = s.span, L = s.length, H = s.ridge, bay = hall.spec.bay, tower = kind === 'tower', box = kind === 'container';
  const real = hall.members, quad = (m, a, b) => {   // a member's side seen along the third axis
    const P = profile(m.profile), { axis, u, v } = axes(m), t = [axis[a], axis[b]], n = Math.hypot(...t);
    if (n < 0.02) return null;
    const side = [-t[1] / n, t[0] / n], r = Math.max(0.01, (Math.abs(u[a] * side[0] + u[b] * side[1]) * P.b + Math.abs(v[a] * side[0] + v[b] * side[1]) * P.h) / 2000);
    const e = (p, g) => [p[a] + side[0] * r * g, p[b] + side[1] * r * g];
    return [e(m.a, 1), e(m.b, 1), e(m.b, -1), e(m.a, -1)];
  };
  const drawing = (title, list, a, b, [x, y, w, h], size, plates = []) => {
    const k = Math.min(w / size[0], h / size[1]), X = (v) => x + (w - size[0] * k) / 2 + v * k, Y = (v) => y + h - v * k;
    S.text(title, x + w / 2, y - 10, 3, { anchor: 'middle' });
    for (const p of plates) S.poly(p.poly.map(([u, v]) => { const q = p.o.map((c, i) => c + p.x[i] * u + p.y[i] * v); return [X(q[a]), Y(q[b])]; }), { width: 0.12, fill: '#dfe5ea' });
    const seen = new Set(), placed = [];
    for (const m of list) { const q = quad(m, a, b); if (q) S.poly(q.map((p) => [X(p[0]), Y(p[1])]), { width: 0.15, fill: FILL }); }
    for (const m of list) {
      const mark = parts.markOf.get(m.id), at = [X((m.a[a] + m.b[a]) / 2), Y((m.a[b] + m.b[b]) / 2)], key = `${mark}`;
      if (seen.has(key) || placed.some((p) => Math.hypot(p[0] - at[0], (p[1] - at[1]) * 2.5) < 8)) continue;
      seen.add(key); placed.push(at);
      S.text(mark, at[0], at[1] - 1, 2.3, { anchor: 'middle', fill: HOLE });
    }
    return { X, Y, k };
  };
  const mid = (m, i) => (m.a[i] + m.b[i]) / 2, both = (m, i, f) => f(m.a[i]) && f(m.b[i]);
  const frame = tower ? real.filter((m) => both(m, 1, (v) => v < W / 2 - 0.05) || (m.role === 'leg' && mid(m, 1) < W / 2)) : box ? real.filter((m) => both(m, 1, (v) => v < 0.3)) : real.filter((m) => both(m, 1, (v) => Math.abs(v - bay) < 0.2) && m.role !== 'girt');
  const side = tower ? real.filter((m) => both(m, 0, (v) => v < W / 2 - 0.05)) : box ? real.filter((m) => both(m, 0, (v) => v < 0.3)) : real.filter((m) => both(m, 0, (v) => v < (kind === 'aframe' ? W / 2 : 0.6)));
  const top = Math.max(...real.flatMap((m) => [m.a[2], m.b[2]])), wide = tower ? W + 1 : W;
  const f = drawing(tower ? 'Ön üz' : box ? 'Ön uc' : 'Tipik çərçivə', frame, 0, 2, [30, 30, 165, 105], [wide, top], tower || box ? [] : (hall.plates || []).filter((p) => p.poly && Math.abs(p.o[1] - bay) < 0.2 && !/oturacağı|Karniz|Bağlantı/.test(p.name)));
  S.dimH(f.X(0), f.X(W), f.Y(0) + 8, n0(W * 1000)); S.dimV(f.X(0) - 9, f.Y(0), f.Y(H), n0(H * 1000));
  if (s.eave && s.eave !== H) S.dimV(f.X(W) + 9, f.Y(0), f.Y(s.eave), n0(s.eave * 1000));
  const g = drawing(tower ? 'Yan üz' : 'Uzun tərəf', side, 1, 2, [225, 30, 180, 105], [tower ? wide : L, top]);
  S.dimH(g.X(0), g.X(L), g.Y(0) + 8, n0(L * 1000));
  if (!tower && !box && hall.spec.bays > 1) S.dimH(g.X(0), g.X(bay), g.Y(0) + 4, n0(bay * 1000));
  const bases = (hall.plates || []).filter((p) => p.name === 'Baza plitəsi' && p.poly), room = [30, 170, 250, 88];
  if (bases.length) {
    // the plan turned: the building's length across the sheet
    const k = Math.min(room[2] / (L + 1), room[3] / (W + 1)), X = (v) => room[0] + v * k + 5, Y = (v) => room[1] + room[3] - v * k;
    S.text('Anker planı', room[0] + room[2] / 2, room[1] - 6, 3, { anchor: 'middle' });
    const at = (p, u, v) => { const q = [0, 1].map((i) => p.o[i] + p.x[i] * u + p.y[i] * v); return [X(q[1]), Y(q[0])]; };
    for (const p of bases) {
      const u0 = Math.min(...p.poly.map((q) => q[0])), v0 = Math.min(...p.poly.map((q) => q[1]));
      S.poly(p.poly.map(([u, v]) => at(p, u, v)), { width: 0.25, fill: FILL });
      for (const h of p.holes) S.circle(...at(p, u0 + h.x / 1000, v0 + h.y / 1000), 0.35, { stroke: HOLE, width: 0.15 });
    }
    const xs = [...new Set(bases.map((p) => Math.round(p.o[1] * 1000)))].sort((a, b) => a - b), ys = [...new Set(bases.map((p) => Math.round(p.o[0] * 1000)))].sort((a, b) => a - b);
    for (const x of xs) S.line(X(x / 1000), Y(ys[0] / 1000) + 3, X(x / 1000), Y(ys.at(-1) / 1000) - 3, { width: 0.1, stroke: SOFT, dash: [3, 1, 0.6, 1] });
    if (xs.length > 1) { S.dimH(X(xs[0] / 1000), X(xs[1] / 1000), Y(0) + 7, n0(xs[1] - xs[0])); S.dimH(X(xs[0] / 1000), X(xs.at(-1) / 1000), Y(0) + 12, n0(xs.at(-1) - xs[0])); }
    let prev = null;
    ys.forEach((y) => { if (prev != null && y - prev > 200) S.dimV(X(xs[0] / 1000) - 6, Y(prev / 1000), Y(y / 1000), n0(y - prev)); if (prev == null || y - prev > 200) prev = y; });
    const a = hall.bolts.find((b) => b.kind === 'anchor'), sizes = [...new Set(hall.bolts.filter((b) => b.kind === 'anchor').map((b) => `M${b.d}×${b.len}`))];
    if (a) S.text(`${bases.length} baza plitəsi · ankerlər ${sizes.join(', ')}, sinif ${a.grade}`, room[0] + room[2] / 2, S.bottom - 3, 2.4, { anchor: 'middle', fill: SOFT });
  }
  // the marks
  let x = 300, y = 162;
  S.text('Markalar', x, y - 4, 3);
  for (const p of [...parts.members, ...parts.plates]) {
    if (y > S.bottom - 6) { x += 58; y = 162; }
    if (x > 380) break;
    S.text(`${p.mark}`, x, y, 2.1, { fill: HOLE }); S.text(`${p.count}×  ${p.profile ? `${p.profile}, L ${n0(p.length)}` : `${n0(p.l)}×${n0(p.w)}×${p.t}`}`, x + 11, y, 2.1);
    y += 3.1;
  }
  return S;
}

export function shopDrawings(hall) {
  const parts = partsOf(hall), project = `${hall.summary.title} · ${hall.spec.grade || 'S355J2'}`;
  const pages = [generalSheet(hall, parts, project), ...parts.members.map((p) => memberSheet(p, project)), ...plateSheets(parts.plates, project)];
  const note = 'Profillər və birləşmələr təxmini qayda ilə seçilib, konstruktiv hesab deyil: istehsaldan əvvəl mühəndis yoxlaması lazımdır.';
  pages.forEach((p, i) => { p.text(note, p.w / 2, p.h - 10.5, 2.2, { anchor: 'middle', fill: '#b4432b' }); p.text(`${i + 1} / ${pages.length}`, p.w / 2, p.bottom + 5.5, 2.6, { anchor: 'middle' }); });
  return pages.map(({ w, h, items, name }) => ({ w, h, items, name }));
}
