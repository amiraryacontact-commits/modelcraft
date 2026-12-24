/* SPDX-License-Identifier: Apache-2.0 */
/**
 * patterns.js — the pattern materials' painters: how brick, tile, parquet, paving, roofing, cloth and drawn hatches are laid out.
 * No DOM. textures.js takes PATTERNS into its own GENERATORS (the same contract: (spec, size, seed) → {w, h, albedo, height, rough}),
 * so every view, renderer and swatch draws them as it draws the older ones. Everything is our own work, made from numbers.
 *
 * Two thirds of them are one painter, `lay`: a layout says which piece a point is on and where on it, a skin says what the piece is
 * made of. Both work in metres, so a 29 × 9 cm brick is that size on the wall.
 *
 *   lay     {lay, piece: [l, w] metres (the joint in it), joint, skin, color, mortar, vary, tones: ['#…'], bevel, …}
 *     layouts  running (shift: a part of the piece) · flemish · english · random (boards of odd lengths) · herring (turn45) · chevron ·
 *              basket · hex · octagon · penny · scales · modular (rectangles of several sizes) · versailles · setts (paving in arcs)
 *     skins    brick wood ceramic stone marble granite concrete slate glass plain
 *   slab    one unbroken surface: marble granite travertine terrazzo veneer osb cork asphalt sand soil snow water leaves moss
 *           mulch rust patina brushed spangle leather rammed plaster bark washed thatch
 *   cells   stones by nearest point: crazy paving, pebbles, cobbles
 *   weave   cloth: plain, twill, tweed, plaid, stripe, carpet, kilim
 *   profile a section run along the surface: batten, log, slats, corrugated, louver, panel, seam, pantile, metaltile
 *   sheet   metal sheet and boards with a figure: perforated, chequer plate, expanded, grating, tactile, turfstone
 *   lines   a drawing: lines, grids, dots and hatches in one ink on one ground
 *
 * `sizeOf(spec)` → [w, h] metres: the smallest piece of the pattern that repeats (materials.js asks it for the tile's real size).
 */
import { clamp01, fbm, fbm2, hash2, hex, mix, mod, paint, rng, shade } from './tex-tools.js';

const TAU = Math.PI * 2;
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Noise on a piece's own surface: (a, b) metres on it, `f` cells a metre along and across. It need not wrap: a piece is whole. */
function grainAt(a, b, fa, fb, seed) {
  const x = a * fa + 40, y = b * fb + 40, x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const p = hash2(x0, y0, seed), q = hash2(x0 + 1, y0, seed), r = hash2(x0, y0 + 1, seed), s = hash2(x0 + 1, y0 + 1, seed);
  return p + (q - p) * sx + (r - p) * sy + (p - q - r + s) * sx * sy;
}
const grain2 = (a, b, fa, fb, seed) => grainAt(a, b, fa, fb, seed) * 0.62 + grainAt(a, b, fa * 2.1, fb * 2.1, seed + 17) * 0.38;

// ---- layouts: (x, y) metres → { a, b: metres on the piece from its corner, l, w: its size, e: metres to its edge, id } ----
const rect = (a, b, l, w, id) => ({ a, b, l, w, e: Math.min(a, l - a, b, w - b), id });

const LAYOUTS = {
  /** Courses of one piece, each course `shift` of a piece further than the one below. */
  running(s) {
    const [l, w] = s.piece, shift = s.shift ?? 0.5, cols = s.cols, rows = s.rows;
    return (x, y) => { const r = Math.floor(y / w), xx = x + mod(r * shift, 1) * l, c = Math.floor(xx / l); return rect(xx - c * l, y - r * w, l, w, hash2(mod(c, cols), mod(r, rows), 5)); };
  },
  /** Flemish bond: a long and a short brick by turns in every course, the short one over the middle of the long one. */
  flemish(s) {
    const [l, w] = s.piece, m = l * 1.5;
    return (x, y) => {
      const r = Math.floor(y / w), xx = x + (r % 2 ? m / 2 : 0), c = Math.floor(xx / m), f = xx - c * m, short = f >= l;
      return { ...rect(short ? f - l : f, y - r * w, short ? l / 2 : l, w, hash2(mod(c, s.cols) * 2 + (short ? 1 : 0), mod(r, s.rows), 6)), short };
    };
  },
  /** English bond: a course of long bricks, a course of short ones. */
  english(s) {
    const [l, w] = s.piece;
    return (x, y) => {
      const r = Math.floor(y / w), short = mod(r, 2) === 1, q = short ? l / 2 : l, xx = x + (short ? l / 4 : 0), c = Math.floor(xx / q);
      return { ...rect(xx - c * q, y - r * w, q, w, hash2(mod(c, short ? s.cols * 2 : s.cols), mod(r, s.rows), 7)), short };
    };
  },
  /** Boards or stones in courses, their ends where they fall: `parts` to a course. */
  random(s, R) {
    const [l, w] = s.piece, W = s.cols * l, rows = s.rows;
    const cuts = Array.from({ length: rows }, () => {
      const n = s.cols, at = Array.from({ length: n }, (_, i) => (i + 0.12 + R() * 0.55) / n * W);
      return at;
    });
    return (x, y) => {
      const r = Math.floor(y / w), k = mod(r, rows), at = cuts[k], n = at.length;
      let i = 0; while (i < n && x >= at[i]) i++;
      const from = i ? at[i - 1] : at[n - 1] - W, to = i < n ? at[i] : at[0] + W;
      return rect(x - from, y - r * w, to - from, w, hash2(mod(i, n), k, 8));
    };
  },
  /** Herringbone: pieces k times as long as they are wide, each turned a quarter from the next; turn45: the points up the surface. */
  herring(s) {
    const w = s.piece[1], k = Math.round(s.piece[0] / w), q = Math.SQRT1_2, m = s.rows || k;
    return (x, y) => {
      if (s.turn45) { const u = (x + y) * q; y = (y - x) * q; x = u; }
      const cx = Math.floor(x / w), cy = Math.floor(y / w), d = mod(cx - cy, 2 * k), flat = d < k, t = flat ? d : 2 * k - 1 - d;
      const sx = flat ? cx - t : cx, sy = flat ? cy : cy - t;
      const id = s.turn45 ? hash2(mod(sx + sy, 2 * m), mod(sx - sy, 2 * k), 9) : hash2(mod(sx, 2 * k), mod(sy, 2 * k), 9);
      const fx = x - sx * w, fy = y - sy * w;
      return { ...(flat ? rect(fx, fy, k * w, w, id) : rect(fy, w - fx, k * w, w, id)), turn: !flat };
    };
  },
  /** Chevron: boards cut at an angle, meeting in a straight line. */
  chevron(s) {
    const [l, w] = s.piece, ang = ((s.angle ?? 45) * Math.PI) / 180, cw = l * Math.cos(ang), hv = w / Math.cos(ang), rows = s.rows;
    return (x, y) => {
      const c = Math.floor(x / cw), fx = x - c * cw, odd = mod(c, 2) === 1, t = odd ? y + (fx - cw) * Math.tan(ang) : y - fx * Math.tan(ang);
      const j = Math.floor(t / hv), b = (t - j * hv) * Math.cos(ang), a = (odd ? cw - fx : fx) / Math.cos(ang);
      return { a, b, l, w, e: Math.min(fx, cw - fx, b, w - b), id: hash2(mod(c, 2), mod(j, rows), 10), turn: odd };
    };
  },
  /** Basket weave: squares of `k` pieces, every second one turned. */
  basket(s) {
    const [l, w] = s.piece, k = Math.round(l / w);
    return (x, y) => {
      const i = Math.floor(x / l), j = Math.floor(y / l), fx = x - i * l, fy = y - j * l, flat = mod(i + j, 2) === 0;
      const n = Math.min(k - 1, Math.floor((flat ? fy : fx) / w));
      return { ...(flat ? rect(fx, fy - n * w, l, w, hash2(mod(i, 2) * 7 + n, mod(j, 2), 11)) : rect(fy, fx - n * w, l, w, hash2(mod(i, 2) * 7 + n, mod(j, 2) + 3, 11))), turn: !flat };
    };
  },
  /** Hexagons `piece[0]` across their flats, points up. */
  hex(s) {
    const p = s.piece[0], h = (p * Math.sqrt(3)) / 2;
    return (x, y) => {
      let best = null;
      const r0 = Math.floor(y / h);
      for (let r = r0 - 1; r <= r0 + 1; r++) {
        const cx = Math.round(x / p - mod(r, 2) / 2), dx = x - (cx + mod(r, 2) / 2) * p, dy = y - r * h, d = dx * dx + dy * dy;
        if (!best || d < best.d) best = { d, dx, dy, c: cx, r };
      }
      const { dx, dy } = best, far = Math.max(Math.abs(dx), Math.abs(dx * 0.5 + dy * 0.8660254), Math.abs(dx * 0.5 - dy * 0.8660254));
      return { a: dx + p / 2, b: dy + p / 2, l: p, w: p, e: p / 2 - far, id: hash2(mod(best.c, s.cols), mod(best.r, s.rows), 12), col: mod(best.c + (mod(best.r, 4) > 1 ? 1 : 0) - mod(best.r, 2), 3) };
    };
  },
  /** Octagons with a small square at the corners. */
  octagon(s) {
    const p = s.piece[0], q = p * (s.dot ?? 0.3);
    return (x, y) => {
      const i = Math.floor(x / p), j = Math.floor(y / p), dx = x - (i + 0.5) * p, dy = y - (j + 0.5) * p, c = p - Math.abs(dx) - Math.abs(dy);
      if (c < q) return { a: dx + p / 2, b: dy + p / 2, l: p, w: p, e: (q - c) / Math.SQRT2, id: hash2(mod(Math.round(x / p), s.cols), mod(Math.round(y / p), s.rows), 14), short: true };
      return { a: dx + p / 2, b: dy + p / 2, l: p, w: p, e: Math.min(p / 2 - Math.abs(dx), p / 2 - Math.abs(dy), (c - q) / Math.SQRT2), id: hash2(mod(i, s.cols), mod(j, s.rows), 13) };
    };
  },
  /** Round pieces, each course in the hollows of the last. */
  penny(s) {
    const p = s.piece[0], hexes = LAYOUTS.hex(s);
    return (x, y) => { const c = hexes(x, y); return { ...c, e: p / 2 - Math.hypot(c.a - p / 2, c.b - p / 2) }; };
  },
  /** Rounded tails overlapping down the surface: fish-scale tile, plain roof tiles (`square`: straight tails). */
  scales(s) {
    const [p, h] = s.piece, r = p / 2;
    return (x, y) => {
      const top = Math.floor(y / h) + Math.ceil(r / h) + 1;
      for (let j = top; ; j--) {
        const off = mod(j, 2) / 2, i = Math.round(x / p - off), dx = x - (i + off) * p, dy = y - j * h, d = Math.hypot(dx, dy);
        const inside = s.square ? dy >= -r * 0.55 : dy >= 0 || d <= r;
        if (!inside) continue;
        const low = s.square ? dy + r * 0.55 : dy >= 0 ? r : r - d;
        // how far under the tail of the course above: its shadow
        let under = 9;
        for (const k of [i - 1, i, i + 1]) { const o2 = mod(j + 1, 2) / 2, ex = x - (k + o2) * p, ey = y - (j + 1) * h; under = Math.min(under, s.square ? -ey - r * 0.55 : ey >= 0 ? 9 : Math.hypot(ex, ey) - r); }
        return { a: dx + r, b: dy + r, l: p, w: h + r, e: Math.min(low, r - Math.abs(dx)), under, id: hash2(mod(i, s.cols), mod(j, s.rows), 15) };
      }
    };
  },
  /** Rectangles of several sizes on a grid of `piece[0]`, none in line with the next: opus romanum, garden slabs, coursed rubble. */
  modular(s, R) {
    const u = s.piece[0], v = s.piece[1], N = s.cols, M = s.rows, at = new Int32Array(N * M).fill(-1), boxes = [];
    const free = (i, j, a, b) => { for (let q = 0; q < b; q++) for (let p = 0; p < a; p++) if (at[mod(j + q, M) * N + mod(i + p, N)] >= 0) return false; return true; };
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      if (at[j * N + i] >= 0) continue;
      const fits = s.sizes.filter(([a, b]) => a <= N && b <= M && free(i, j, a, b)), pick = fits.length ? fits[Math.floor(R() * fits.length)] : [1, 1];
      for (let q = 0; q < pick[1]; q++) for (let p = 0; p < pick[0]; p++) at[mod(j + q, M) * N + mod(i + p, N)] = boxes.length;
      boxes.push([i, j, pick[0], pick[1], R()]);
    }
    return (x, y) => {
      const i = Math.floor(x / u), j = Math.floor(y / v), [bi, bj, a, b, id] = boxes[at[mod(j, M) * N + mod(i, N)]];
      return rect(mod(x - bi * u, N * u), mod(y - bj * v, M * v), a * u, b * v, id);
    };
  },
  /** Versailles parquet: a frame and boards woven at 45° inside it. */
  versailles(s) {
    const P = s.piece[0], w = s.piece[1], g = ((P - 2 * w) * Math.SQRT1_2) / 3;
    return (x, y) => {
      const i = Math.floor(x / P), j = Math.floor(y / P), fx = x - i * P, fy = y - j * P, d = Math.min(fx, P - fx, fy, P - fy), k = mod(i, s.cols) * 31 + mod(j, s.rows) * 17;
      if (d < w) {   // the frame: two sides run through, two stand between them
        const side = fy < w ? 0 : fy > P - w ? 1 : fx < w ? 2 : 3, long = side < 2;
        return { ...rect(long ? fx : fy - w, long ? mod(fy, P - w) : mod(fx, P - w), long ? P : P - 2 * w, w, hash2(side, k, 16)), turn: !long };
      }
      const e0 = d - w, p = (fx + fy - P) * Math.SQRT1_2, q = (fy - fx) * Math.SQRT1_2, ci = Math.round(p / g), cj = Math.round(q / g), dp = p - ci * g, dq = q - cj * g, hw = w * 0.36;
      const inP = Math.abs(dp) < hw, inQ = Math.abs(dq) < hw;
      // the two runs pass over and under each other; between them small squares
      if (inP && (!inQ || mod(ci + cj, 2) === 0)) return { a: q + 9, b: dp + hw, l: 18, w: 2 * hw, e: Math.min(e0, hw - Math.abs(dp), inQ ? 9 : mod(ci + cj, 2) === 0 ? 9 : 9), id: hash2(ci + 20, k + 1, 17), turn: false };
      if (inQ) return { a: p + 9, b: dq + hw, l: 18, w: 2 * hw, e: Math.min(e0, hw - Math.abs(dq), Math.abs(Math.abs(dp) - hw) + (inP ? 9 : 0)), id: hash2(cj + 40, k + 2, 17), turn: true };
      const ip = Math.floor(p / g), iq = Math.floor(q / g);
      return { a: p + 9, b: q + 9, l: 18, w: 18, e: Math.min(e0, Math.abs(dp) - hw, Math.abs(dq) - hw), id: hash2(ip + 60, iq + 60 + k * 100, 18), turn: mod(ip + iq, 2) === 1 };
    };
  },
  /** Small setts laid in overlapping arcs (segmental paving). */
  setts(s) {
    const [p, w] = s.piece, r = p / Math.SQRT2, rings = Math.round(r / w);
    return (x, y) => {
      const i = Math.floor(x / p), fx = x - (i + 0.5) * p, rise = Math.sqrt(Math.max(0, r * r - fx * fx)) - r / Math.SQRT2;
      const t = y - rise, j = Math.floor(t / w), b = t - j * w, th = Math.asin(Math.max(-1, Math.min(1, fx / r))), span = Math.PI / 2, n = rings + 4;
      const q = ((th + span / 2) / span) * n + (mod(j, 2) ? 0.5 : 0), c = Math.floor(q), a = ((q - c) * span * r) / n, l = (span * r) / n;
      return { ...rect(a, b, l, w, hash2(mod(i, s.cols) * 37 + c, mod(j, s.rows), 19)) };
    };
  },
};

/** The smallest repeating piece of a pattern, metres: what tex.size has to be. */
export function sizeOf(s) {
  if (s.kind !== 'lay') return s.size;
  const [l, w] = s.piece;
  switch (s.lay) {
    case 'flemish': return [l * 1.5 * s.cols, w * s.rows];
    case 'herring': { const k = Math.round(l / w), m = s.rows || k; return s.turn45 ? [Math.SQRT2 * k * w, Math.SQRT2 * m * w] : [2 * k * w, 2 * k * w]; }
    case 'chevron': { const a = ((s.angle ?? 45) * Math.PI) / 180; return [2 * l * Math.cos(a), (w / Math.cos(a)) * s.rows]; }
    case 'basket': return [2 * l, 2 * l];
    case 'hex': case 'penny': return [l * s.cols, ((l * Math.sqrt(3)) / 2) * s.rows];
    case 'octagon': return [l * s.cols, l * s.rows];
    case 'scales': return [l * s.cols, w * s.rows];
    case 'versailles': return [l * s.cols, l * s.rows];
    default: return [l * s.cols, w * s.rows];
  }
}

// ---- skins: what a piece is made of. (piece, base colour, seed) → [rgb, height 0…1, roughness] ----
const rings = (a, b, fig, seed) => {
  const wave = grain2(a, b, 1.1, 9, seed), line = 0.5 + 0.5 * Math.sin((b * 95 + wave * 7 + grainAt(a, b, 0.35, 2.2, seed + 3) * 9) * fig);
  return [line, grainAt(a, b, 7, 420, seed + 5)];
};
const SKINS = {
  brick: (c, base, s, seed) => { const n = grain2(c.a, c.b, 55, 55, seed), sp = grainAt(c.a, c.b, 230, 230, seed + 2); return [shade(base, 0.86 + n * 0.26 - (sp > 0.82 ? 0.16 : 0)), 0.72 + n * 0.28, 0.86]; },
  wood: (c, base, s, seed) => {
    const [line, pore] = rings(c.a, c.b, s.figure ?? 1, seed), k = 0.91 + line * 0.09 - (pore > 0.72 ? (pore - 0.72) * 0.45 : 0);
    return [mix(shade(base, k), [base[0] * 0.55, base[1] * 0.45, base[2] * 0.38], (1 - line) * 0.13), 0.7 + line * 0.2, (s.rough ?? 0.5) + pore * 0.12];
  },
  ceramic: (c, base, s, seed) => { const n = grain2(c.a, c.b, 14, 14, seed); return [shade(base, 0.97 + n * 0.06), 0.85 + n * (s.uneven ?? 0.03), s.rough ?? 0.18]; },
  stone: (c, base, s, seed) => { const n = grain2(c.a, c.b, 16, 16, seed), f = grain2(c.a, c.b, 90, 90, seed + 4); return [shade(base, 0.8 + n * 0.26 + f * 0.14), 0.55 + n * 0.3 + f * 0.15, s.rough ?? 0.82]; },
  slate: (c, base, s, seed) => { const n = grain2(c.a, c.b, 7, 40, seed), f = grainAt(c.a, c.b, 14, 160, seed + 4); return [shade(base, 0.82 + n * 0.28 + f * 0.08), 0.5 + n * 0.4, s.rough ?? 0.62]; },
  marble: (c, base, s, seed) => {   // as the slab's: a vein or two that swell, thin and stop, each piece cut another way out of the block
    const n = (f, k) => grain2(c.a, c.b, f, f, seed + k), t = (seed % 997) / 997 * Math.PI, p = c.a * Math.cos(t) + c.b * Math.sin(t), q = c.b * Math.cos(t) - c.a * Math.sin(t);
    const w = n(2.4, 0) - 0.5, w2 = n(10, 2) - 0.5, on = smooth(0.4, 0.66, n(4.6, 3)), on2 = smooth(0.5, 0.7, n(7, 5)), cloud = n(5, 7);
    const a = 1 - Math.abs(Math.sin((p * 2.6 + w * 0.85 + w2 * 0.12 + t) * Math.PI)), b = 1 - Math.abs(Math.sin((q * 3.6 + p + w * 0.9 + w2 * 0.28) * Math.PI));
    const vein = Math.pow(a, 16 + (1 - on) * 60) * (0.15 + 0.85 * on) + Math.pow(a, 3) * on * 0.14 + Math.pow(b, 48) * on2 * 0.45;
    return [mix(shade(base, 0.96 + cloud * 0.07), s.vein, clamp01(vein * 0.8 + clamp01(cloud - 0.58) * 0.5)), 0.85, s.rough ?? 0.14];
  },
  granite: (c, base, s, seed) => { const f = hash2(Math.floor(c.a * 420), Math.floor(c.b * 420), seed), n = grainAt(c.a, c.b, 160, 160, seed + 1); return [mix(shade(base, 0.86 + n * 0.28), s.vein, f > 0.8 ? 0.6 : 0), 0.7 + n * 0.2, s.rough ?? 0.5]; },
  concrete: (c, base, s, seed) => { const n = grain2(c.a, c.b, 9, 9, seed), f = grainAt(c.a, c.b, 260, 260, seed + 1); return [shade(base, 0.88 + n * 0.18 + (f > 0.86 ? -0.13 : f * 0.05)), 0.6 + n * 0.2 + (f > 0.86 ? -0.2 : 0), s.rough ?? 0.88]; },
  glass: (c, base, s, seed) => {   // a glass block: a bright frame, a rippled middle
    const n = grain2(c.a, c.b, 26, 26, seed), rim = smooth(0.012, 0.03, c.e);
    return [shade(base, 0.82 + rim * 0.12 + n * 0.2), 0.6 + n * 0.4, 0.12];
  },
  plain: (c, base) => [base, 1, 0.9],
};

/** Pieces laid by a pattern, with their joints. `px` (metres a pixel) softens the edges, so thin joints do not break into dots. */
function lay(s, size, seed) {
  const R = rng(seed), [W, H] = s.size, at = LAYOUTS[s.lay](s, R), skin = SKINS[s.skin || 'brick'], px = W / size;
  const base = hex(s.color), mortar = hex(s.mortar || '#b9b2a6'), tones = s.tones ? s.tones.map(hex) : null, second = s.second ? hex(s.second) : null, vary = s.vary ?? 0.18;
  const half = (s.joint ?? 0.01) / 2, bevel = s.bevel ?? 0.004, spec = s.vein ? { ...s, vein: hex(s.vein) } : { ...s, vein: shade(base, 0.45) };
  const flatJoint = s.skin === 'plain';
  return paint(size, s.aspect ?? 1, (u, v) => {
    const c = at(u * W, v * H), id = c.id;
    let col = second && (c.short || (s.alternate === 'turn' && c.turn) || (s.alternate === 'col' && c.col === 0)) ? second : tones ? tones[Math.min(tones.length - 1, Math.floor(id * tones.length))] : base;
    if (s.checker) { const i = Math.floor((u * W) / c.l), j = Math.floor((v * H) / c.w); col = mod(i + j, 2) ? second : base; }
    const k = 1 - vary / 2 + hash2(Math.floor(id * 1e6), 3, seed) * vary, cover = half > 0 ? clamp01((c.e - half) / px + 0.5) : 1;
    let [rgb, h, r] = skin(c, shade(col, k), spec, (seed * 131 + Math.floor(id * 99991)) >>> 0);
    if (c.turn && s.skin === 'wood') rgb = shade(rgb, 0.93);   // the light lies differently on the boards that are turned
    if (bevel > 0 && !flatJoint) { const e = clamp01((c.e - half) / bevel); h *= 0.55 + 0.45 * e; if (e < 1) rgb = shade(rgb, 0.86 + 0.14 * e); }
    if (c.under !== undefined) { const sh = smooth(0, s.shadow ?? 0.03, c.under); rgb = shade(rgb, 0.45 + 0.55 * sh); h *= 0.6 + 0.4 * sh; }
    if (cover >= 1) return [rgb, h, r];
    const n = flatJoint ? 0.5 : fbm(u, v, 24, 2, seed + 9), m = flatJoint ? mortar : shade(mortar, 0.9 + n * 0.2);
    return [mix(m, rgb, cover), h * cover + 0.12 * (1 - cover), r * cover + 0.95 * (1 - cover)];
  });
}

// ---- one unbroken surface (every noise wraps) ----
const SLABS = {
  marble(s, seed, base, two) {   // a few long veins that swell, thin and stop, fine ones across them, clouds between
    const k = s.veins ?? 2;
    return (u, v) => {
      const w = fbm(u, v, 2, 6, seed) - 0.5, w2 = fbm(u, v, 5, 5, seed + 31) - 0.5, cloud = fbm(u, v, 3, 6, seed + 9), on = smooth(0.4, 0.62, fbm(u, v, 3, 3, seed + 57)), on2 = smooth(0.48, 0.66, fbm(u, v, 5, 2, seed + 83));
      const a = 1 - Math.abs(Math.sin((u * k + v * (k + 1) + w * 1.9 + w2 * 0.35) * Math.PI)), b = 1 - Math.abs(Math.sin((u * (k + 3) - v * 2 + w * 1.2 + w2 * 1.5) * Math.PI));
      const vein = Math.pow(a, 14 + (1 - on) * 60) * (0.25 + 0.75 * on) + Math.pow(a, 3) * on * 0.16 + Math.pow(b, 46) * on2 * 0.6;
      return [mix(shade(base, 0.95 + cloud * 0.09), two, clamp01(vein * (s.strong ?? 0.8) + clamp01(cloud - 0.56) * 0.7)), 0.9, s.rough ?? 0.1];
    };
  },
  granite(s, seed, base, two, size) {
    const three = hex(s.third || '#ffffff');
    return (u, v) => {
      const n = fbm(u, v, 40, 3, seed), m = fbm(u, v, 64, 2, seed + 5), f = hash2(Math.floor(u * size), Math.floor(v * size), seed);
      let c = shade(base, 0.86 + n * 0.28);
      if (m > 0.62) c = mix(c, two, clamp01((m - 0.62) * 9)); else if (n < 0.36) c = mix(c, three, clamp01((0.36 - n) * 7));
      return [shade(c, 0.95 + f * 0.1), 0.8, s.rough ?? 0.22];
    };
  },
  travertine(s, seed, base, two) {
    return (u, v) => {
      const b = fbm2(u, v, 2, 14, 4, seed), h = fbm2(u, v, 10, 60, 3, seed + 4), hole = h > 0.7 ? clamp01((h - 0.7) * 14) : 0;
      return [mix(shade(base, 0.86 + b * 0.24), two, hole * 0.75 + clamp01((b - 0.55) * 1.6) * 0.3), 0.8 - hole * 0.7, 0.5];
    };
  },
  terrazzo(s, seed, base) {
    const chips = (s.chips || ['#8a5a44', '#d9cdb8', '#5f6a6b', '#c08e5a', '#f1ede4']).map(hex), n = s.cells || 22, R = rng(seed);
    const pts = Array.from({ length: n * n }, () => [R(), R(), 0.12 + R() * R() * 0.62, Math.floor(R() * chips.length), R() * TAU, 0.55 + R() * 0.45, R()]);
    return (u, v) => {
      const x = u * n, y = v * n, ci = Math.floor(x), cj = Math.floor(y), g = fbm(u, v, 48, 2, seed + 3);
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
        const p = pts[mod(j, n) * n + mod(i, n)];
        if (p[6] < 0.18) continue;
        const dx = x - i - p[0], dy = y - j - p[1], a = dx * Math.cos(p[4]) + dy * Math.sin(p[4]), b = (dy * Math.cos(p[4]) - dx * Math.sin(p[4])) / p[5];
        const edge = p[2] * (0.82 + 0.18 * Math.cos(5 * Math.atan2(b, a) + p[4] * 3)) - Math.hypot(a, b);
        if (edge > 0) return [mix(base, shade(chips[p[3]], 0.92 + g * 0.16), clamp01(edge * 14)), 0.9, 0.14];
      }
      return [shade(base, 0.95 + g * 0.09), 0.9, 0.18];
    };
  },
  veneer(s, seed, base, two) {
    return (u, v) => {
      const w = fbm2(u, v, 2, 5, 4, seed), arch = Math.sin((v * (s.lines ?? 9) + w * 1.9 + Math.sin(u * TAU) * (s.arch ?? 0.22)) * TAU), fine = fbm2(u, v, 5, 128, 2, seed + 8);
      const l = 0.5 + 0.5 * arch;
      return [mix(shade(base, 0.9 + l * 0.12 + (fine - 0.5) * 0.18), two, (1 - l) * 0.28), 0.7 + fine * 0.2, s.rough ?? 0.42];
    };
  },
  osb(s, seed, base) {
    const n = 15, R = rng(seed), pts = Array.from({ length: n * n * 2 }, () => [R(), R(), R() * Math.PI, 0.7 + R() * 0.55, R()]);
    return (u, v) => {
      let top = -1, col = 0.6, along = 0;
      const x = u * n, y = v * n, ci = Math.floor(x), cj = Math.floor(y);
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) for (let k = 0; k < 2; k++) {
        const p = pts[(mod(j, n) * n + mod(i, n)) * 2 + k], dx = x - i - p[0], dy = y - j - p[1], a = dx * Math.cos(p[2]) + dy * Math.sin(p[2]), b = dy * Math.cos(p[2]) - dx * Math.sin(p[2]);
        if (Math.abs(a) < 0.85 && Math.abs(b) < 0.3 && p[4] > top) { top = p[4]; col = p[3]; along = Math.sin(b * 40 + p[2] * 9); }
      }
      return [shade(base, col * (0.97 + along * 0.05)), 0.4 + top * 0.5, 0.7];
    };
  },
  cork(s, seed, base) { return (u, v) => { const n = fbm(u, v, 22, 4, seed), d = fbm(u, v, 40, 2, seed + 5); return [shade(base, 0.72 + n * 0.5 - (d > 0.66 ? 0.28 : 0)), n, 0.85]; }; },
  asphalt(s, seed, base, two, size) {
    return (u, v) => { const n = fbm(u, v, 64, 2, seed), f = hash2(Math.floor(u * size), Math.floor(v * size), seed), big = fbm(u, v, 3, 4, seed + 6), stone = n > 0.64 ? (n - 0.64) * 3.4 : 0; return [mix(shade(base, 0.82 + big * 0.26 + (f - 0.5) * 0.24), two, clamp01(stone) * 0.6), 0.4 + n * 0.5, 0.95]; };
  },
  sand(s, seed, base, two, size) { return (u, v) => { const r = Math.sin((v * 7 + (fbm(u, v, 3, 3, seed) - 0.5) * 1.6) * TAU) * (s.ripple ?? 0.5), f = hash2(Math.floor(u * size), Math.floor(v * size), seed), n = fbm(u, v, 5, 4, seed + 3); return [shade(base, 0.9 + n * 0.14 + r * 0.05 + (f - 0.5) * 0.12), 0.5 + r * 0.3, 0.95]; }; },
  soil(s, seed, base, two) { return (u, v) => { const n = fbm(u, v, 16, 5, seed, 0.6), c = fbm(u, v, 40, 3, seed + 6); return [mix(shade(base, 0.6 + n * 0.75), two, c > 0.63 ? 0.45 : 0), n, 0.97]; }; },
  snow(s, seed, base) { return (u, v) => { const n = fbm(u, v, 4, 5, seed), f = fbm(u, v, 64, 1, seed + 2); return [shade(base, 0.95 + n * 0.06 + (f - 0.5) * 0.03), n, 0.8]; }; },
  water(s, seed, base, two) {
    return (u, v) => {
      const wx = fbm(u, v, 4, 3, seed) - 0.5, wy = fbm(u, v, 4, 3, seed + 40) - 0.5, uu = u + wx * 0.12, vv = v + wy * 0.12;
      const a = Math.abs(Math.sin((uu * 3 + vv * 4) * TAU) + Math.sin((uu * 5 - vv * 3 + 0.3) * TAU) + Math.sin((vv * 6 - uu * 2 + 0.7) * TAU)) / 3;
      const line = Math.pow(1 - a, 6) * (0.25 + 1.1 * smooth(0.35, 0.7, fbm(u, v, 4, 2, seed + 22)));
      return [mix(shade(base, 0.86 + fbm(u, v, 3, 3, seed + 8) * 0.28), two, line * (s.strong ?? 0.6)), 0.4 + line * 0.5, 0.05];
    };
  },
  leaves(s, seed, base, two) {
    const n = 20, R = rng(seed), pts = Array.from({ length: n * n * 2 }, () => [R(), R(), R() * Math.PI, 0.55 + R() * 0.7, R()]);
    return (u, v) => {
      let top = -1, k = 0, rib = 0, off = 0;
      const x = u * n, y = v * n, ci = Math.floor(x), cj = Math.floor(y);
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) for (let q = 0; q < 2; q++) {
        const p = pts[(mod(j, n) * n + mod(i, n)) * 2 + q], dx = x - i - p[0], dy = y - j - p[1], a = dx * Math.cos(p[2]) + dy * Math.sin(p[2]), b = dy * Math.cos(p[2]) - dx * Math.sin(p[2]);
        const half = 0.36 * (1 - (a / 0.82) * (a / 0.82));
        if (Math.abs(a) < 0.82 && Math.abs(b) < half && p[4] > top) { top = p[4]; k = p[3]; rib = Math.abs(b) < 0.03 ? 1 : 0; off = p[4]; }
      }
      if (top < 0) return [shade(base, 0.3), 0, 0.95];
      return [mix(shade(base, k * (0.55 + top * 0.55)), two, off > 0.82 ? 0.4 : rib * 0.25), 0.3 + top * 0.7, 0.75];
    };
  },
  mulch(s, seed, base) {
    const n = 18, R = rng(seed), pts = Array.from({ length: n * n * 3 }, () => [R(), R(), R() * Math.PI, 0.5 + R() * 0.8, R(), 0.35 + R() * 0.5]);
    return (u, v) => {
      let top = -1, k = 0.3;
      const x = u * n, y = v * n, ci = Math.floor(x), cj = Math.floor(y);
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) for (let q = 0; q < 3; q++) {
        const p = pts[(mod(j, n) * n + mod(i, n)) * 3 + q], dx = x - i - p[0], dy = y - j - p[1], a = dx * Math.cos(p[2]) + dy * Math.sin(p[2]), b = dy * Math.cos(p[2]) - dx * Math.sin(p[2]);
        if (Math.abs(a) < p[5] && Math.abs(b) < 0.13 && p[4] > top) { top = p[4]; k = p[3] * (1 - Math.abs(b) * 2.2); }
      }
      return [shade(base, k), Math.max(0, top), 0.95];
    };
  },
  moss(s, seed, base, two) { return (u, v) => { const n = fbm(u, v, 14, 5, seed, 0.62), p = fbm(u, v, 5, 3, seed + 9); return [mix(shade(base, 0.55 + n * 0.85), two, clamp01((p - 0.5) * 3) * 0.55), n, 0.95]; }; },
  rust(s, seed, base, two) { return (u, v) => { const n = fbm(u, v, 5, 6, seed, 0.62), d = fbm2(u, v, 24, 4, 3, seed + 7); return [mix(shade(base, 0.7 + n * 0.6), two, clamp01((n - 0.5) * 3.4) * 0.7 + (d > 0.62 ? 0.15 : 0)), 0.5 + n * 0.3, 0.85]; }; },
  patina(s, seed, base, two) { return (u, v) => { const n = fbm(u, v, 4, 6, seed, 0.6), d = fbm2(u, v, 20, 2, 4, seed + 7); return [mix(shade(base, 0.86 + n * 0.28), two, clamp01((d - 0.52) * 4 + (n - 0.62) * 4) * 0.7), 0.6, 0.6]; }; },
  brushed(s, seed, base) { return (u, v) => { const n = fbm2(u, v, 3, 128, 2, seed), b = fbm2(u, v, 2, 24, 3, seed + 3); return [shade(base, 0.88 + n * 0.16 + b * 0.09), 0.5 + n * 0.2, 0.3 + n * 0.12]; }; },
  spangle(s, seed, base) {   // galvanised sheet: flat crystals
    const n = 16, R = rng(seed), pts = Array.from({ length: n * n }, () => [R(), R(), 0.84 + R() * 0.3]);
    return (u, v) => { let d = 9, k = 1; const x = u * n, y = v * n, ci = Math.floor(x), cj = Math.floor(y); for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const p = pts[mod(j, n) * n + mod(i, n)], q = Math.hypot(x - i - p[0], y - j - p[1]); if (q < d) { d = q; k = p[2]; } } return [shade(base, k), 0.5, 0.35 + (k - 0.84) * 0.5]; };
  },
  leather(s, seed, base) {
    const n = 34, R = rng(seed), pts = Array.from({ length: n * n }, () => [R(), R(), 0.9 + R() * 0.16]);
    return (u, v) => { let d1 = 9, d2 = 9, k = 1; const x = u * n, y = v * n, ci = Math.floor(x), cj = Math.floor(y); for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const p = pts[mod(j, n) * n + mod(i, n)], q = Math.hypot(x - i - p[0], y - j - p[1]); if (q < d1) { d2 = d1; d1 = q; k = p[2]; } else if (q < d2) d2 = q; } const e = clamp01((d2 - d1) * 4), big = fbm(u, v, 3, 4, seed + 2); return [shade(base, k * (0.62 + e * 0.32) * (0.9 + big * 0.2)), 0.3 + e * 0.6, 0.45]; };
  },
  rammed(s, seed, base, two) { return (u, v) => { const y = v * 7 + (fbm(u, v, 3, 3, seed) - 0.5) * 0.7, r = Math.floor(y), f = y - r, t = hash2(mod(r, 7), 1, seed), n = fbm(u, v, 40, 3, seed + 5); return [shade(mix(base, two, t), (f < 0.07 ? 0.78 : 0.92) + n * 0.18), f < 0.07 ? 0.2 : 0.5 + n * 0.4, 0.95]; }; },
  plaster(s, seed, base) { return (u, v) => { const n = fbm(u, v, 3, 6, seed + 12), a = fbm2(u, v, 4, 11, 4, seed), t = fbm2(u, v, 9, 4, 4, seed + 5); return [shade(base, 0.84 + n * 0.16 + a * 0.09 + t * 0.07), 0.6 + n * 0.2, s.rough ?? 0.3]; }; },
  bark(s, seed, base) {   // short worm tracks, most of them down the wall
    return (u, v) => { const n = fbm2(u, v, 26, 9, 2, seed) - 0.5, on = fbm2(u, v, 20, 12, 1, seed + 4), f = fbm(u, v, 64, 1, seed + 8), cut = on > 0.42 ? clamp01(1.4 - Math.abs(n) * 26) * clamp01((on - 0.42) * 7) : 0; return [shade(base, 0.98 - cut * 0.3 + (f - 0.5) * 0.09), 0.8 - cut * 0.75, 0.95]; };
  },
  washed(s, seed, base) { const g = SLABS.terrazzo({ cells: 30, chips: s.chips || ['#b9a78f', '#8f8a82', '#d8cdbb', '#6f6660'] }, seed, base); return (u, v) => { const [c, h] = g(u, v); return [c, h * 0.8, 0.9]; }; },
  thatch(s, seed, base) { return (u, v) => { const r = v * 4, f = r - Math.floor(r), n = fbm2(u, v, 110, 6, 3, seed), t = fbm2(u, v, 40, 3, 2, seed + 5); return [shade(base, (0.5 + n * 0.6 + t * 0.2) * (f < 0.12 ? 0.55 + f * 3.5 : 1)), n * (0.5 + f * 0.5), 0.97]; }; },
};
function slab(s, size, seed) { return paint(size, s.aspect ?? 1, SLABS[s.skin](s, seed, hex(s.color), hex(s.second || '#3a3632'), size)); }

/** Stones by nearest point. style: crazy (flat slabs), pebble (round), cobble (domed). */
function cells(s, size, seed) {
  const n = s.cells || 8, R = rng(seed), jit = s.style === 'cobble' ? 0.35 : s.style === 'pebble' ? 0.5 : 0.8, tones = (s.tones || [s.color]).map(hex), mortar = hex(s.mortar || '#8f887c'), gap = s.joint ?? 0.1;
  const pts = Array.from({ length: n * n }, () => [0.5 + (R() - 0.5) * jit, 0.5 + (R() - 0.5) * jit, 0.82 + R() * 0.32, Math.floor(R() * tones.length)]);
  return paint(size, s.aspect ?? 1, (u, v) => {
    let d1 = 9, d2 = 9, p1 = null, px = 0, py = 0, qx = 0, qy = 0;
    const x = u * n, y = v * n, ci = Math.floor(x), cj = Math.floor(y);
    for (let j = cj - 2; j <= cj + 2; j++) for (let i = ci - 2; i <= ci + 2; i++) {
      const p = pts[mod(j, n) * n + mod(i, n)], ax = i + p[0] + (s.style !== 'crazy' && mod(j, 2) ? 0.5 : 0), ay = j + p[1], d = Math.hypot(x - ax, y - ay);
      if (d < d1) { d2 = d1; qx = px; qy = py; d1 = d; p1 = p; px = ax; py = ay; } else if (d < d2) { d2 = d; qx = ax; qy = ay; }
    }
    // the true distance to the edge between the two nearest points; a pebble is round besides
    let e = ((x - (px + qx) / 2) * (px - qx) + (y - (py + qy) / 2) * (py - qy)) / (Math.hypot(px - qx, py - qy) || 1) - gap / 2;
    if (s.style === 'pebble') { const r = 0.6 - d1 - gap / 2, k = 0.16, q = Math.max(0, k - Math.abs(e - r)) / k; e = Math.min(e, r) - (q * q * k) / 4; }
    const f = fbm(u, v, 12, 5, seed), g = fbm(u, v, 48, 2, seed + 3);
    const cover = clamp01((e * size) / n / 1.5 + 0.5), dome = s.style === 'crazy' ? clamp01(e * 9) : Math.sqrt(clamp01(e * (s.style === 'pebble' ? 2.6 : 3.2)));
    const c = shade(tones[p1[3]], p1[2] * (0.78 + f * 0.32 + g * 0.1) * (s.style === 'crazy' ? 0.9 + dome * 0.1 : 0.62 + dome * 0.44));
    return [mix(shade(mortar, 0.8 + g * 0.35), c, cover), cover * (0.3 + dome * 0.7), s.rough ?? (s.style === 'pebble' ? 0.55 : 0.85)];
  });
}

/** Cloth. n: threads across the tile. */
function weave(s, size, seed) {
  const n = s.threads || 48, base = hex(s.color), two = hex(s.second || s.color), three = hex(s.third || s.color), kind = s.weave || 'plain', q = s.aspect ?? 1, m = Math.max(2, Math.round((n * q) / 4) * 4);
  return paint(size, q, (u, v) => {
    const x = u * n, y = v * m, i = Math.floor(x), j = Math.floor(y), fx = x - i - 0.5, fy = y - j - 0.5, wear = fbm(u, v, 6, 4, seed), nap = fbm(u, v, 64, 1, seed + 3);
    if (kind === 'carpet') {   // loops: each its own tone
      const t = hash2(i, j, seed), r = Math.hypot(fx, fy), c = s.second && hash2(i, j, seed + 5) > 0.72 ? two : base;
      return [shade(c, (0.72 + t * 0.34) * (1.12 - r * 0.62)), clamp01(1 - r * 1.3), 0.97];
    }
    if (kind === 'kilim') {   // stepped lozenges in rows between bands, as flat-woven rugs have them
      const g = 48, a = Math.floor(u * g), b = Math.floor(v * g * q), cy = mod(b, 24), cx = mod(a, 24), dx = Math.abs(cx - 11.5), dy = Math.abs(cy - 11.5), d = Math.floor((dx + dy) / 2) * 2, band = cy < 2 || cy > 21;
      let c = d < 3 ? three : d < 6 ? base : d < 9 ? two : d < 11 ? three : base;
      if (band) c = mod(Math.floor((a + (cy > 21 ? 2 : 0)) / 2), 2) ? two : three;
      if (!band && d >= 11 && mod(Math.floor(dx) + Math.floor(dy), 6) === 0) c = two;
      const rib = Math.abs(mod(v * m, 1) - 0.5);
      return [shade(c, 0.86 + rib * 0.2 + wear * 0.12), 0.5 + rib, 0.95];
    }
    const over = kind === 'twill' ? mod(i + j, 4) < 2 : kind === 'tweed' ? mod(i + (mod(Math.floor(i / 8), 2) ? -j : j), 4) < 2 : mod(i + j, 2) === 0;
    let warp = base, weft = two;
    if (kind === 'plaid') { const p = (k, N) => { const f = mod(k, N) / N; return f < 0.38 ? base : f < 0.46 ? three : f < 0.84 ? two : f < 0.92 ? three : base; }; warp = p(i, n / 2); weft = p(j, m / Math.max(1, Math.round(2 * q))); }
    if (kind === 'stripe') { const f = mod(u * (s.stripes || 4), 1); warp = weft = f < 0.5 ? base : f < 0.56 || f > 0.94 ? three : two; }
    const c = over ? warp : weft, along = over ? fy : fx, across = over ? fx : fy, round = 1 - across * across * 1.7;
    return [shade(c, (0.8 + round * 0.18 + wear * 0.08) * (0.96 + nap * 0.08) * (1 - Math.abs(along) * 0.14)), 0.35 + round * 0.5, 0.95];
  });
}

/** Boards, sheets and roofing with a section that runs along the surface. */
function profile(s, size, seed) {
  const n = s.count || 6, base = hex(s.color), dark = hex(s.second || '#26221f'), R = rng(seed), rows = s.rows || 1, kind = s.section;
  const tone = Array.from({ length: Math.max(64, n * rows * 4) }, () => 1 - (s.vary ?? 0.12) / 2 + R() * (s.vary ?? 0.12));
  const wood = (a, b, k) => { const [line, pore] = [fbm2(b, a, 2, 24, 3, seed + k * 7), hash2(Math.floor(a * size), Math.floor(b * 9), seed + k)]; return 0.86 + line * 0.24 + (pore > 0.86 ? -0.06 : 0); };
  return paint(size, s.aspect ?? 1, (u, v) => {
    const p = s.across ? v : u, along = s.across ? u : v, x = p * n, i = Math.floor(x), f = x - i, grit = fbm(u, v, 32, 2, seed + 4);
    switch (kind) {
      case 'batten': {   // boards with a narrow batten over each joint
        const bw = s.width ?? 0.16, d = Math.min(f, 1 - f), over = d < bw / 2, edge = clamp01(Math.abs(d - bw / 2) * 26), g = s.grain ? wood(p, along, over ? i + 40 : i) : 0.96 + grit * 0.07;
        return [shade(base, tone[over ? i + n : i] * g * (over ? 1.03 : 0.72 + 0.28 * (d < bw / 2 + 0.05 ? edge : 1))), over ? 1 : 0.45, s.rough ?? 0.65];
      }
      case 'boards': {   // tongue-and-groove boards, a groove between them
        const gap = s.width ?? 0.04, d = Math.min(f, 1 - f), g = s.grain ? wood(p, along, i) : 0.96 + grit * 0.07;
        if (d < gap / 2) return [shade(base, 0.34), 0.05, 0.9];
        return [shade(base, tone[i] * g * (0.84 + 0.16 * clamp01((d - gap / 2) * 18))), 0.6 + 0.4 * clamp01((d - gap / 2) * 10), s.rough ?? 0.65];
      }
      case 'slats': {   // slats with a dark gap: acoustic wall, louvre fence
        const w = s.width ?? 0.62;
        if (f > w) return [shade(dark, 0.8 + grit * 0.3 + Math.min(f - w, 1 - f) * 0.5), 0, 0.95];
        const d = Math.min(f, w - f) / w;
        return [shade(base, tone[i] * wood(p, along, i) * (0.72 + 0.28 * clamp01(d * 9))), 0.7 + 0.3 * clamp01(d * 8), s.rough ?? 0.45];
      }
      case 'log': { const r = Math.sin(f * Math.PI), g = wood(p, along, i); return [shade(base, tone[i] * g * (0.36 + 0.7 * r)), r, 0.75]; }
      case 'wave': { const r = 0.5 + 0.5 * Math.sin(f * TAU), sl = Math.cos(f * TAU); return [shade(base, 0.76 + r * 0.22 + sl * 0.14 + grit * 0.05), r, s.rough ?? 0.4]; }
      case 'trapeze': { const r = f < 0.12 ? f / 0.12 : f < 0.42 ? 1 : f < 0.54 ? (0.54 - f) / 0.12 : 0, sl = f < 0.12 ? 0.2 : f >= 0.42 && f < 0.54 ? -0.26 : 0; return [shade(base, 0.86 + r * 0.1 + sl + grit * 0.05), r, s.rough ?? 0.4]; }
      case 'louver': { const sh = f < 0.2 ? f / 0.2 : 1; return [shade(base, 0.34 + sh * 0.56 + f * 0.14 + grit * 0.03), f, s.rough ?? 0.5]; }
      case 'panel': {   // cassettes: panels with open joints
        const y = v * rows, j = Math.floor(y), g = y - j, W = s.size[0] / n, H = s.size[1] / rows, e = Math.min(f, 1 - f) * W, e2 = Math.min(g, 1 - g) * H, d = Math.min(e, e2), w = (s.joint ?? 0.02) / 2;
        let c = shade(base, tone[(j * n + i) % tone.length] * (0.97 + grit * 0.05)), h = 0.9;
        if (s.cloud) { const q = fbm(u, v, 4, 6, seed + 6); c = shade(c, 0.86 + q * 0.27); }
        if (s.ties) { const tx = Math.abs(mod(f * 2, 1) - 0.5) * (W / 2), ty = Math.abs(mod(g * (s.ties === 3 ? 3 : 2), 1) - 0.5) * (H / (s.ties === 3 ? 3 : 2)), r = Math.hypot(tx, ty); if (r < 0.022) { c = shade(c, 0.42 + r * 9); h = 0.1; } }
        if (d < w) return [shade(s.open ? dark : base, s.open ? 0.8 : 0.52), 0, 0.9];
        return [d < w + 0.006 ? shade(c, 0.86) : c, h, s.rough ?? 0.45];
      }
      case 'pantile': {   // S tiles: a roll and a trough, course over course
        const y = v * rows, j = Math.floor(y), g = y - j, roll = f < 0.45 ? Math.sin((f / 0.45) * Math.PI) : -0.55 * Math.sin(((f - 0.45) / 0.55) * Math.PI), sl = f < 0.45 ? Math.cos((f / 0.45) * Math.PI) : -0.5 * Math.cos(((f - 0.45) / 0.55) * Math.PI);
        const lip = g < 0.1 ? 0.4 + g * 6 : 1, k = tone[(j * n + i) % tone.length];
        return [shade(base, k * (0.74 + roll * 0.2 - sl * 0.16 + grit * 0.12) * lip), (0.45 + roll * 0.4) * (g < 0.1 ? 0.6 : 1), s.rough ?? 0.75];
      }
      default: {   // metaltile: pressed steel tiles, one smooth sheet
        const y = v * rows, j = Math.floor(y), g = y - j, r = 0.5 + 0.5 * Math.sin(f * TAU), sl = Math.cos(f * TAU), step = g < 0.09 ? 0.45 + g * 6 : 1;
        return [shade(base, (0.78 + r * 0.2 + sl * 0.12 + grit * 0.04) * step), r * 0.6 + g * 0.3, s.rough ?? 0.35];
      }
    }
  });
}

/** Sheets and slabs with a figure in rows. */
function sheet(s, size, seed) {
  const n = s.count || 8, base = hex(s.color), dark = hex(s.second || '#1f2124'), q = s.aspect ?? 1, m = Math.max(1, Math.round(n * q));
  return paint(size, q, (u, v) => {
    const x = u * n, y = v * m, i = Math.floor(x), j = Math.floor(y), fx = x - i - 0.5, fy = y - j - 0.5, g = fbm(u, v, 24, 3, seed), soft = size / n;
    switch (s.figure) {
      case 'holes': { let d = 9; for (const [ox, oy] of [[0, 0], [0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) d = Math.min(d, Math.hypot(fx - ox, fy - oy)); const c = clamp01((d - (s.hole ?? 0.24)) * soft + 0.5); return [mix(dark, shade(base, 0.94 + g * 0.1), c), c, s.rough ?? 0.4]; }
      case 'slots': { const w = 0.34, d = Math.hypot(Math.max(0, Math.abs(fx) - 0.2), fy) - (w - 0.2), c = clamp01(d * soft + 0.5); return [mix(dark, shade(base, 0.94 + g * 0.1), c), c, 0.4]; }
      case 'plate': {   // chequer plate: raised lozenges, turned by turns
        const t = mod(i + j, 2) ? 1 : -1, a = (fx + t * fy) * Math.SQRT1_2, b = (fy - t * fx) * Math.SQRT1_2, d = (a * a) / 0.17 + (b * b) / 0.011, c = clamp01((1 - d) * 3), lit = 1.02 + Math.max(-1, Math.min(1, b * 9)) * 0.24;
        return [shade(base, (0.9 + g * 0.1) * (1 + (lit - 1) * c) * (0.88 + c * 0.14)), 0.3 + c * 0.7, 0.32];
      }
      case 'mesh': { const d = Math.abs(Math.abs(fx) + Math.abs(fy) - 0.5), c = clamp01((0.075 - d) * soft + 0.5); return [mix(dark, shade(base, 0.9 + g * 0.14 + (fy > 0 ? 0.08 : -0.08)), c), c, 0.4]; }
      case 'grating': { const a = Math.abs(fx) > 0.4, b = Math.abs(fy) > 0.44 && mod(j, 3) === 0; return a || b ? [shade(base, 0.9 + g * 0.14), a ? 1 : 0.8, 0.45] : [shade(dark, 0.8 + g * 0.3), 0, 0.9]; }
      case 'studs': { const d = Math.hypot(fx, fy), c = clamp01((0.3 - d) * 12), joint = Math.min(mod(u * 2, 1), mod(v * 2 * q, 1)) < 0.012; return joint ? [shade(base, 0.5), 0.1, 0.95] : [shade(base, 0.88 + g * 0.1 + c * (0.06 + (fy - fx) * 0.3)), 0.4 + c * 0.6, 0.85]; }
      case 'ribs': { const inRib = Math.abs(fx) < 0.28 && Math.abs(mod(v * 2 * q, 1) - 0.5) < 0.44, joint = Math.min(mod(u * 2, 1), mod(v * 2 * q, 1)) < 0.012; return joint ? [shade(base, 0.5), 0.1, 0.95] : [shade(base, (inRib ? 0.98 - fx * 0.3 : 0.84) + g * 0.08), inRib ? 1 : 0.4, 0.85]; }
      default: {   // turf stones: grass in a concrete grid
        const d = Math.max(Math.abs(fx), Math.abs(fy)), rnd = Math.hypot(Math.max(0, Math.abs(fx) - 0.22), Math.max(0, Math.abs(fy) - 0.22)), c = clamp01((rnd - 0.09) * soft * 0.6 + 0.5), t = fbm2(u, v, 96, 48, 2, seed + 3), jt = d > 0.488;
        return [mix(shade(dark, 0.6 + t * 0.8), shade(base, (jt ? 0.7 : 0.9) + g * 0.16), c), c * 0.8 + t * 0.2, 0.93];
      }
    }
  });
}

/** Drawn patterns. Lines are even in width at any size of the picture; angles are those a square (or 1 : √3) tile can repeat. */
function lines(s, size, seed) {
  const ground = hex(s.color), ink = hex(s.ink || '#2b2b2b'), n = s.count || 8, [W, H] = s.size, px = W / size, w = (s.width ?? 0.004) / 2, q = H / W;
  const line = (d) => clamp01((w - d) / px + 0.5);                                  // d: metres to the line's middle
  const every = (t, step) => Math.abs(mod(t + step / 2, step) - step / 2);          // metres to the nearest of lines `step` apart
  const g = W / n, d45 = g * Math.SQRT1_2;
  const R = rng(seed), dots = Array.from({ length: n * n }, () => [R(), R(), 0.3 + R() * 0.7, R() * TAU]);
  const F = {
    rows: (x, y) => line(every(y, g)), diagonal: (x, y) => line(every((y - x) * Math.SQRT1_2, d45)), grid: (x, y) => Math.max(line(every(x, g)), line(every(y, g))),
    cross: (x, y) => Math.max(line(every((y - x) * Math.SQRT1_2, d45)), line(every((x + y) * Math.SQRT1_2, d45))),
    double: (x, y) => { const t = (y - x) * Math.SQRT1_2; return Math.max(line(every(t, 2 * d45)), line(every(t - d45 * 0.5, 2 * d45))); },
    ruled: (x, y) => { const t = (y - x) * Math.SQRT1_2, dash = mod((x + y) * Math.SQRT1_2, 2 * d45) < d45 * 1.2; return Math.max(line(every(t, 2 * d45)), dash ? line(every(t - d45, 2 * d45)) : 0); },
    graph: (x, y) => Math.max(line(every(x, g)) * 0.42, line(every(y, g)) * 0.42, line(every(x, g * 4) - w * 0.6), line(every(y, g * 4) - w * 0.6)),
    dashes: (x, y) => { const r = Math.round(y / g), f = mod(x + (mod(r, 2) ? g : 0), 2 * g); return f < 1.2 * g ? line(every(y, g)) : 0; },
    dots: (x, y) => { const r = Math.round(y / g), xx = x + (mod(r, 2) ? g / 2 : 0); return clamp01((g * (s.dot ?? 0.2) - Math.hypot(every(xx, g), every(y, g))) / px + 0.5); },
    plus: (x, y) => { const dx = every(x, g), dy = every(y, g), a = g * 0.22; return Math.max(dx < a ? line(dy) : 0, dy < a ? line(dx) : 0); },
    checker: (x, y) => { const a = Math.sin((x / g) * Math.PI) * Math.sin((y / g) * Math.PI), sl = Math.min(every(x, g), every(y, g)) / px; return a > 0 ? clamp01(0.5 + sl) : clamp01(0.5 - sl); },
    triangles: (x, y) => { const h = g * Math.sqrt(3); return Math.max(line(every(y, h / 2)), line(every((x * Math.sqrt(3) - y) / 2, h / 2)), line(every((x * Math.sqrt(3) + y) / 2, h / 2))); },
    zigzag: (x, y) => line(every(y - Math.abs(mod(x, g) - g / 2), g) * Math.SQRT1_2),
    wave: (x, y) => { const a = g * 0.22, k = TAU / g, sl = a * k * Math.cos(x * k); return line(every(y - a * Math.sin(x * k), g) / Math.sqrt(1 + sl * sl * 0.6)); },
    circles: (x, y) => { let o = 0; for (const [ox, oy] of [[0, 0], [g / 2, g / 2]]) o = Math.max(o, line(Math.abs(Math.hypot(every(x + ox, g), every(y + oy, g)) - g / 2))); return o; },
    batt: (x, y) => {   // soft insulation: loops from edge to edge of a band
      const half = H / 2, t = mod(y, H) - half, r = g / 2, i = Math.floor(x / r), f = x - i * r - r / 2, up = mod(i, 2) === 0, stem = half - r, side = Math.abs(t) <= stem - r * 0.5 ? r / 2 - Math.abs(f) : 9;
      const cap = up ? t > stem - r * 0.5 : t < -(stem - r * 0.5), cy = up ? stem - r * 0.5 : -(stem - r * 0.5);
      const d = cap ? Math.abs(Math.hypot(f, t - cy) - r / 2) : side; return Math.max(line(d), line(half - Math.abs(t)));
    },
    earth: (x, y) => { const cx = Math.floor(x / (2 * g)), cy = Math.floor(y / (2 * g)), fx = x - cx * 2 * g, fy = y - cy * 2 * g, flat = mod(cx + cy, 2) === 0, a = flat ? fx : fy, b = flat ? fy : fx; return a > g * 0.12 && a < g * 1.88 ? line(every(b - g / 2, g / 2) + (b < g * 0.3 || b > g * 1.7 ? 9 : 0)) : 0; },
    concrete: (x, y) => {   // dots and small triangles, thrown
      let o = 0; const i0 = Math.floor(x / g), j0 = Math.floor(y / g);
      for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) {
        const p = dots[mod(j, n) * n + mod(i, n)], dx = x - (i + p[0]) * g, dy = y - (j + p[1]) * g, d = Math.hypot(dx, dy);
        if (p[2] < 0.72) o = Math.max(o, clamp01((g * 0.05 - d) / px + 0.5));
        else { const r = g * 0.24 * p[2]; let e = -9; for (let k = 0; k < 3; k++) e = Math.max(e, dx * Math.cos(p[3] + (k * TAU) / 3) + dy * Math.sin(p[3] + (k * TAU) / 3)); o = Math.max(o, line(Math.abs(e - r / 2))); }
      }
      return o;
    },
  }[s.figure];
  return paint(size, s.aspect ?? 1, (u, v) => { const k = F(u * W, v * W * q); return [mix(ground, ink, k), 1, s.rough ?? 0.9]; });
}

export const PATTERNS = { lay, slab, cells, weave, profile, sheet, lines };
