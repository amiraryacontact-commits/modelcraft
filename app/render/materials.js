/* SPDX-License-Identifier: Apache-2.0 */
/**
 * materials.js — the material library (0.5 RC.11 (b) / RC.7): wood, brick, siding, roofing, stone, tile, concrete, finishes,
 * paving, cloth, ground, glass, metal and drawn patterns. No DOM. Every texture is drawn by textures.js from the numbers below and in
 * pattern-materials.js, so the library is our own work, CC0 (CadCraft). Shared by ModelCraft and BimCraft (render/ is synced, tools/render/sync.mjs).
 *
 *   MATERIALS   [{id, cat, color, rough, metal, glass, tex?: {kind, color, size: [w, h] metres, seed, …}, bump}]
 *               color = what the material looks like from afar: the 3D views, exports and files that cannot carry a texture
 *               tex.size = the real size one copy of the texture covers (a brick tile is 4 bricks × 8 courses = 0.9 × 0.6 m)
 *   CATEGORIES  the order the library lists them in
 *   material(id) → the entry | null        isMaterialId(id) → bool      (the library's, then the open file's own — below)
 *   setDocumentMaterials(entries)          0.7 MT.1: the open file's node materials (shading/doc.js makes the entries:
 *                                          {id, cat: 'mine', name, color, rough, metal, glass, tex: null, bump: 0, pbr, layers(size),
 *                                          mapping, size}); they answer material(id) like the library's, never replacing one
 *   documentMaterials() → [entry]          materialLayers(id, size) → the baked layers of § 6.6 (RENDER-SPEC) | null
 *   onMaterialsChanged(fn) → unsubscribe   called after setDocumentMaterials (the views drop their cached textures)
 *   A paint can carry its own angle, size, colours and start: 'mat:wood-herring-oak--r90s1500' (variantId, variantOf). material(id) answers for
 * such an id too, so a face, a copy, an undo, a file and every renderer keep them without knowing about them:
 *   variantId(id, {angle, scale, scaleV, color, second, x, y}) → id   angle ° (0…359) · scale of the width and scaleV of the height (1 = as made) ·
 *                                          color, second '#rrggbb' (second: the joints, a drawing's lines: secondColor) · x, y the start, metres on the pattern
 *   variantOf(id) → {id: the material's own, angle, scale, scaleV, color, second, x, y}
 *   turnUV(id, u, v) → metres on the surface in the pattern's own direction, from its own start
 *   materialUV(id, p, n, up) → [u, v]    where a point falls on the pattern as made, metres: planarUV turned, moved and sized as the paint says
 *   patternUV(id, u, v)                  the same for a mesh's own UVs (× the tile)
 *   pictureOf(paint) → paint             the paint whose picture this one shows: its angle, size and start are in those coordinates, so walls that
 *                                        differ only by them share one texture and one draw (views and renderers group faces by it)
 *   lookOf(paint) → paint                without the start: how it looks, wherever on the pattern each face begins (lists, "the same material")
 *   tileOf(paint), unitOf(paint), editPaint(paint, {angle, w, h, color, second, x, y})   its size in metres, and a paint made anew
 *   planarUV(p, n, up) → [u, v] metres    where a point of a surface falls on its texture: u runs level along the surface,
 *                                          v runs up it (up a wall, up a roof's slope); a level surface takes u along X, v along Y
 *   planarUVs(positions, normals, up, scale = [1, 1]) → Float32Array    the same for every vertex of a mesh, divided by `scale`
 * Names are words in the language files: `render.mat.<id>`, categories `render.matcat.<cat>`.
 */

import { makeTexture } from './textures.js';
import { PATTERN_MATERIALS } from './pattern-materials.js';

const M = (id, cat, color, look, tex = null, bump = 0.6) => ({ id, cat, color, rough: look[0], metal: look[1], glass: look[2] || 0, tex, bump });
/** MW.521: a gem: clear, solid, with its own index and Abbe number (diamond: n 2.417, V 55) so the path tracer splits its light into colours. */
const GEM = (id, color, ior, abbe) => ({ ...M(id, 'glass', color, [0.02, 0, 0.95]), ior, disp: abbe });

export const CATEGORIES = ['brick', 'stone', 'tile', 'wood', 'paving', 'roofing', 'siding', 'concrete', 'finish', 'textile', 'ground', 'metal', 'glass', 'plastic', 'pattern'];

export const MATERIALS = [
  M('brick-red', 'brick', '#94503c', [0.85, 0], { kind: 'brick', color: '#9c4a35', mortar: '#bdb5a8', size: [0.9, 0.6], seed: 11 }),
  M('brick-brown', 'brick', '#6f4a38', [0.85, 0], { kind: 'brick', color: '#6e4632', mortar: '#a9a095', size: [0.9, 0.6], seed: 12 }),
  M('brick-buff', 'brick', '#c1a47c', [0.85, 0], { kind: 'brick', color: '#c9a777', mortar: '#d8d0c2', size: [0.9, 0.6], seed: 13 }),
  M('brick-painted', 'brick', '#e3dfd6', [0.75, 0], { kind: 'brick', color: '#e8e4dc', mortar: '#d6d0c5', size: [0.9, 0.6], seed: 14 }, 0.4),
  M('block-gray', 'brick', '#a4a19b', [0.9, 0], { kind: 'block', color: '#a7a49e', size: [0.8, 0.8], seed: 15 }),
  M('siding-white', 'siding', '#e8e4dc', [0.55, 0], { kind: 'siding', color: '#eeeae2', boards: 8, size: [1.2, 1.2], seed: 21 }, 0.8),
  M('siding-gray', 'siding', '#949ca0', [0.55, 0], { kind: 'siding', color: '#9aa3a6', boards: 8, size: [1.2, 1.2], seed: 22 }, 0.8),
  M('siding-blue', 'siding', '#6f8597', [0.55, 0], { kind: 'siding', color: '#748b9e', boards: 8, size: [1.2, 1.2], seed: 23 }, 0.8),
  M('siding-cedar', 'siding', '#9a6542', [0.7, 0], { kind: 'siding', color: '#a0673f', boards: 8, grain: true, size: [1.2, 1.2], seed: 24 }, 0.8),
  M('shingles-gray', 'roofing', '#5c5e61', [0.92, 0], { kind: 'shingles', color: '#5f6164', rows: 8, tabs: 6, size: [2.0, 1.14], seed: 31 }),
  M('shingles-brown', 'roofing', '#584536', [0.92, 0], { kind: 'shingles', color: '#5a4535', rows: 8, tabs: 6, size: [2.0, 1.14], seed: 32 }),
  M('shingles-cedar', 'roofing', '#86593c', [0.85, 0], { kind: 'shingles', color: '#8a5a3b', rows: 8, tabs: 12, size: [1.8, 1.0], seed: 33 }),
  M('roof-metal', 'roofing', '#4b5a63', [0.4, 0.6], { kind: 'seam', color: '#4b5a63', panels: 4, size: [1.6, 1.6], seed: 34 }, 0.5),
  M('tile-roof', 'roofing', '#a3583a', [0.7, 0], { kind: 'shingles', color: '#b0603e', rows: 6, tabs: 5, size: [1.5, 1.5], seed: 35 }),
  M('wood-oak', 'wood', '#a97c4f', [0.55, 0], { kind: 'planks', color: '#b58552', boards: 6, size: [2.4, 0.84], seed: 41 }, 0.3),
  M('wood-walnut', 'wood', '#644633', [0.5, 0], { kind: 'planks', color: '#6b4a32', boards: 6, size: [2.4, 0.84], seed: 42 }, 0.3),
  M('wood-pine', 'wood', '#c9a675', [0.6, 0], { kind: 'planks', color: '#d4b07a', boards: 6, size: [2.4, 0.84], figure: 0.8, seed: 43 }, 0.3),
  M('wood-deck', 'wood', '#938776', [0.8, 0], { kind: 'planks', color: '#9b8f7f', boards: 4, size: [2.4, 0.56], rough: 0.8, seed: 44 }, 0.6),
  M('stone-field', 'stone', '#8b867c', [0.85, 0], { kind: 'stone', color: '#8f8a80', cells: 7, size: [1.2, 1.2], seed: 51 }, 0.9),
  M('stone-limestone', 'stone', '#c8bb9f', [0.8, 0], { kind: 'stone', ashlar: true, color: '#cdbfa3', rows: 5, size: [1.5, 1.5], seed: 52 }, 0.6),
  M('stone-slate', 'stone', '#53585d', [0.6, 0], { kind: 'stone', ashlar: true, color: '#555a60', mortar: '#3f4246', rows: 6, size: [1.2, 1.2], seed: 53 }, 0.5),
  M('tile-white', 'tile', '#e6e3dc', [0.2, 0], { kind: 'tile', color: '#eceae4', tiles: 4, size: [1.2, 1.2], rough: 0.2, seed: 61 }, 0.3),
  M('tile-terracotta', 'tile', '#b2633f', [0.6, 0], { kind: 'tile', color: '#b8653f', grout: '#c9bfae', tiles: 4, size: [1.2, 1.2], rough: 0.6, seed: 62 }, 0.4),
  M('tile-gray', 'tile', '#7e8185', [0.35, 0], { kind: 'tile', color: '#83868a', grout: '#a5a39e', tiles: 2, size: [1.2, 1.2], rough: 0.35, seed: 63 }, 0.3),
  M('concrete', 'concrete', '#aeaaa3', [0.85, 0], { kind: 'concrete', color: '#b3afa8', size: [2.0, 2.0], seed: 71 }, 0.4),
  M('concrete-ties', 'concrete', '#a5a29c', [0.85, 0], { kind: 'concrete', color: '#aaa7a1', ties: true, size: [1.2, 1.2], seed: 72 }, 0.5),
  M('stucco-white', 'finish', '#e3ddd1', [0.9, 0], { kind: 'stucco', color: '#e7e1d5', size: [1.0, 1.0], seed: 81 }, 0.5),
  M('stucco-sand', 'finish', '#d0bd9b', [0.9, 0], { kind: 'stucco', color: '#d6c3a0', size: [1.0, 1.0], seed: 82 }, 0.5),
  M('grass', 'ground', '#5a7a39', [0.95, 0], { kind: 'grass', color: '#5d7f3a', size: [2.0, 2.0], seed: 91 }, 0.4),
  M('gravel', 'ground', '#968f84', [0.95, 0], { kind: 'gravel', color: '#9a948a', size: [1.0, 1.0], seed: 92 }, 1.0),
  M('glass-clear', 'glass', '#c9dbe6', [0.04, 0, 0.85]),
  M('glass-tinted', 'glass', '#6f8796', [0.04, 0, 0.7]),
  GEM('gem-diamond', '#f4f8ff', 2.417, 55),
  M('metal-steel', 'metal', '#9aa0a6', [0.35, 1]),
  M('metal-dark', 'metal', '#3d4247', [0.45, 1]),

  // ---- Dravo Architectural Material Library (imported from Dravo BIM Studio) ----
  M('dravo-alu-7016', 'metal', '#383e42', [0.45, 0.1]),
  M('dravo-alu-9016', 'metal', '#f1f0ea', [0.45, 0.1]),
  M('dravo-alu-9005', 'metal', '#0e0e10', [0.45, 0.1]),
  M('dravo-alu-anod-dark', 'metal', '#4a4d50', [0.3, 1]),
  M('dravo-alu-anod-nat', 'metal', '#c8cacc', [0.3, 1]),
  M('dravo-steel-brushed', 'metal', '#b4b7ba', [0.3, 1]),
  M('dravo-steel-stainless', 'metal', '#d0d3d6', [0.12, 1]),
  M('dravo-steel-galv', 'metal', '#a9adb1', [0.55, 1]),
  M('dravo-corten', 'metal', '#8a4b2a', [0.85, 0.4]),
  M('dravo-copper', 'metal', '#b87333', [0.35, 1]),
  M('dravo-zinc-ti', 'metal', '#8c9093', [0.55, 1]),
  M('dravo-chrome', 'metal', '#e5e7e9', [0.05, 1]),

  M('dravo-glass-clear', 'glass', '#e8f1f2', [0.02, 0, 0.85]),
  M('dravo-glass-blue', 'glass', '#6f9fc8', [0.03, 0, 0.65]),
  M('dravo-glass-green', 'glass', '#8fbfa8', [0.03, 0, 0.65]),
  M('dravo-glass-grey', 'glass', '#5f6a70', [0.03, 0, 0.55]),
  M('dravo-glass-frosted', 'glass', '#e6eef0', [0.45, 0, 0.4]),
  M('dravo-glass-reflective', 'glass', '#3b5566', [0.04, 0.6, 0.35]),

  M('dravo-oak-parquet', 'wood', '#b98a5a', [0.45, 0], { kind: 'planks', color: '#b98a5a', boards: 8, size: [1.2, 1.2], seed: 141 }, 0.3),
  M('dravo-laminate-oak', 'wood', '#c9a57a', [0.4, 0], { kind: 'planks', color: '#c9a57a', boards: 8, size: [1.2, 1.2], seed: 142 }, 0.25),
  M('dravo-walnut', 'wood', '#6b4a33', [0.5, 0], { kind: 'planks', color: '#6b4a33', boards: 8, size: [1.2, 1.2], seed: 143 }, 0.3),
  M('dravo-pine-boards', 'wood', '#d8b483', [0.7, 0], { kind: 'planks', color: '#d8b483', boards: 8, size: [1.6, 1.6], seed: 144 }, 0.35),
  M('dravo-larch', 'wood', '#b07a4a', [0.75, 0], { kind: 'planks', color: '#b07a4a', boards: 8, size: [1.8, 1.8], seed: 145 }, 0.4),
  M('dravo-timber-white', 'wood', '#f3f1ea', [0.5, 0]),

  M('dravo-concrete-exp', 'concrete', '#a8a8a8', [0.9, 0], { kind: 'concrete', color: '#a8a8a8', size: [2.0, 2.0], seed: 171 }, 0.45),
  M('dravo-concrete-pol', 'concrete', '#9b9b98', [0.35, 0], { kind: 'concrete', color: '#9b9b98', size: [2.0, 2.0], seed: 172 }, 0.2),
  M('dravo-concrete-dark', 'concrete', '#6e6e6c', [0.85, 0], { kind: 'concrete', color: '#6e6e6c', size: [2.0, 2.0], seed: 173 }, 0.45),

  M('dravo-brick-red', 'brick', '#b5654a', [0.9, 0], { kind: 'brick', color: '#b5654a', mortar: '#d0c8bc', size: [0.9, 0.6], seed: 111 }),
  M('dravo-brick-yellow', 'brick', '#d6b98a', [0.9, 0], { kind: 'brick', color: '#d6b98a', mortar: '#e0d8c8', size: [0.9, 0.6], seed: 112 }),
  M('dravo-brick-clinker', 'brick', '#5a3a30', [0.75, 0], { kind: 'brick', color: '#5a3a30', mortar: '#7c746c', size: [0.9, 0.6], seed: 113 }),

  M('dravo-plaster-white', 'finish', '#f2efe8', [0.9, 0], { kind: 'stucco', color: '#f2efe8', size: [1.0, 1.0], seed: 181 }, 0.3),
  M('dravo-render-grey', 'finish', '#c9c6c0', [0.9, 0], { kind: 'stucco', color: '#c9c6c0', size: [1.0, 1.0], seed: 182 }, 0.4),
  M('dravo-paint-white-matt', 'finish', '#f4f4f1', [0.8, 0]),
  M('dravo-paint-white-satin', 'finish', '#f4f4f1', [0.45, 0]),
  M('dravo-paint-anthracite', 'finish', '#383e42', [0.6, 0]),

  M('dravo-tile-ceramic-w', 'tile', '#f0f0ee', [0.2, 0], { kind: 'tile', color: '#f0f0ee', tiles: 4, size: [0.6, 0.6], rough: 0.2, seed: 161 }, 0.25),
  M('dravo-tile-porcelain-g', 'tile', '#8e8e8c', [0.3, 0], { kind: 'tile', color: '#8e8e8c', tiles: 2, size: [1.2, 1.2], rough: 0.3, seed: 162 }, 0.25),
  M('dravo-granite-grey', 'stone', '#8a8a88', [0.35, 0], { kind: 'stone', ashlar: true, color: '#8a8a88', rows: 4, size: [1.2, 1.2], seed: 151 }, 0.3),
  M('dravo-marble-white', 'stone', '#ecebe6', [0.15, 0], { kind: 'stone', ashlar: true, color: '#ecebe6', mortar: '#dad8d0', rows: 4, size: [1.2, 1.2], seed: 152 }, 0.15),
  M('dravo-limestone', 'stone', '#d8cfbd', [0.8, 0], { kind: 'stone', ashlar: true, color: '#d8cfbd', rows: 5, size: [1.5, 1.5], seed: 153 }, 0.5),

  M('dravo-pvc-white', 'plastic', '#f2f2f2', [0.4, 0]),
  M('dravo-pvc-anthracite', 'plastic', '#3b3f42', [0.4, 0]),
  M('dravo-fabric-grey', 'plastic', '#7a7a7a', [0.97, 0]),
  M('dravo-rubber-black', 'plastic', '#1d1d1d', [0.9, 0]),

  ...PATTERN_MATERIALS,
];

const BY_ID = new Map(MATERIALS.map((m) => [m.id, m]));
const MINE = new Map();   // 0.7 MT.1: the open file's own materials (node graphs), id → entry
const LISTENERS = new Set();
export const material = (id) => (typeof id === 'string' && (BY_ID.get(id) || MINE.get(id) || (id.includes('--') ? variant(id) : null))) || null;
export const isMaterialId = (id) => !!material(id);

// ---- a paint's own angle, size, colours and start (the words after "--" in its id) ----
const VARIANT = /^([a-z0-9][a-z0-9-]*?)--(?=[a-z])(?:r(\d{1,3}))?(?:s(\d{1,5}(?:p\d{1,2})?))?(?:h(\d{1,5}(?:p\d{1,2})?))?(?:c([0-9a-f]{6}))?(?:k([0-9a-f]{6}))?(?:x(\d{1,5}))?(?:y(\d{1,5}))?$/;
const hex6 = (c) => (typeof c === 'string' && /^#?[0-9a-f]{6}$/i.test(c) ? c.replace('#', '').toLowerCase() : null);
/** A scale in thousandths, to the hundredth of one (1.33333 → 1333.33): a tile asked to be 1200 mm is 1200 mm. In the id: s1333p33. */
const permille = (v, dflt) => { const n = Math.round(Number(v) * 1e5) / 100; return Number.isFinite(n) && n > 0 ? Math.min(99999, n) : dflt; };
const scaleWord = (n) => { const [a, b] = n.toFixed(2).split('.'); return b === '00' ? a : `${a}p${b.replace(/0$/, '')}`; };
const scaleOf = (w) => { const [a, b = ''] = w.split('p'); return Math.max(0.01, Number(a) + Number('0.' + (b || '0'))) / 1000; };
/** The key of a texture that its second colour is: the joints, a drawing's lines, what shows between slats | null. */
export function secondKey(tex) {
  if (!tex) return null;
  if (tex.kind === 'lines') return 'ink';
  if (tex.kind === 'tile') return 'grout';
  if (tex.kind === 'grass') return 'dry';
  if (['lay', 'cells', 'brick', 'block', 'stone', 'gravel'].includes(tex.kind)) return 'mortar';
  return ['slab', 'weave', 'profile', 'sheet'].includes(tex.kind) && tex.second ? 'second' : null;
}
/** One piece of a laid pattern without its joint (a brick, a tile, a board) → [width, height] metres | null: the pattern has no one piece. */
export function pieceOf(tex) {
  const s = tex && (tex.drawn || tex.size), [W, H] = s || [];
  if (!s) return null;
  switch (tex.kind) {
    case 'lay': { const j = tex.joint ?? 0.01; return ['modular', 'versailles', 'setts', 'random'].includes(tex.lay) ? null : [tex.piece[0] - j, (['hex', 'penny', 'octagon'].includes(tex.lay) ? tex.piece[0] : tex.piece[1]) - j]; }
    case 'brick': { const j = tex.joint ?? 0.01; return [W / (tex.cols || 4) - j, H / (tex.rows || 8) - j]; }
    case 'block': { const j = tex.joint ?? 0.05; return [W / (tex.cols || 2) - j, H / (tex.rows || 4) - j]; }
    case 'tile': return [W / (tex.tiles || 4), H / (tex.tiles || 4)];
    case 'planks': return [W, H / (tex.boards || 6)];
    case 'siding': return [W, H / (tex.boards || 8)];
    default: return null;
  }
}
export function variantOf(id) {
  const m = typeof id === 'string' && id.includes('--') ? VARIANT.exec(id) : null;
  if (!m) return { id, angle: 0, scale: 1, scaleV: 1, color: null, second: null, x: 0, y: 0 };
  const s = m[3] ? scaleOf(m[3]) : 1;
  return { id: m[1], angle: Number(m[2] || 0) % 360, scale: s, scaleV: m[4] ? scaleOf(m[4]) : s, color: m[5] ? '#' + m[5] : null, second: m[6] ? '#' + m[6] : null, x: Number(m[7] || 0) / 1000, y: Number(m[8] || 0) / 1000 };
}
/** The id of a material as this paint shows it: what is as made is left out (a paint like the library's is the library's id). `o` is laid over what `id` already says. */
export function variantId(id, o = {}) {
  const v = { ...variantOf(id), ...o }, base = BY_ID.get(v.id) || MINE.get(v.id);
  if (!base) return id;
  const size = base.node ? base.size : base.tex?.size;
  if (!size) return v.color && hex6(v.color) && !base.node && hex6(v.color) !== hex6(base.color) ? `${v.id}--c${hex6(v.color)}` : v.id;   // no pattern: only a colour of its own
  const a = ((Math.round(Number(v.angle) || 0) % 360) + 360) % 360, s = permille(v.scale, 1000);
  const h = 'scale' in o && !('scaleV' in o) ? permille((v.scale * variantOf(id).scaleV) / variantOf(id).scale, s) : permille(v.scaleV, s);   // a new width keeps the shape
  const c = base.node ? null : hex6(v.color), k = base.node || !secondKey(base.tex) ? null : hex6(v.second);
  // a new start is kept within one repeat (o.wrap: how much larger the group draws its patterns, def.texScale)
  const at = (k, w) => { const W = Math.round(w * (o.wrap || 1)), n = Math.round((Number(v[k]) || 0) * 1000); return !(k in o) ? n : W > 0 ? Math.min(99999, ((n % W) + W) % W) : 0; };
  const x = at('x', size[0] * s), y = at('y', size[1] * h);
  const own = (c && c !== hex6(base.tex?.color) ? `c${c}` : '') + (k && k !== hex6(base.tex?.[secondKey(base.tex)]) ? `k${k}` : '');
  const w = (a ? `r${a}` : '') + (s !== 1000 ? `s${scaleWord(s)}` : '') + (h !== s ? `h${scaleWord(h)}` : '') + own + (x ? `x${x}` : '') + (y ? `y${y}` : '');
  return w ? `${v.id}--${w}` : v.id;
}
const VARIANTS = new Map();
const chan = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (a) => '#' + a.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
function variant(id) {
  const v = variantOf(id), base = v.id === id ? null : BY_ID.get(v.id) || MINE.get(v.id);
  if (!base) return null;
  const had = VARIANTS.get(id);
  if (had && had.from === base) return had.entry;
  const place = { base: base.id, angle: v.angle, scale: v.scale, scaleV: v.scaleV, x: v.x, y: v.y }, by = ([w, h]) => [w * v.scale, h * v.scaleV];
  let entry;
  if (base.node) {   // the file's own material: its pictures as they are, another size and direction
    entry = Object.create(base, Object.fromEntries(Object.entries({ id, ...place,
      layers: (n) => { const L = base.layers(n); return L && { ...L, size: by(L.size) }; }, bake: (n) => { const b = base.bake(n); return Object.create(b, { size: { value: by(b.size) } }); } }).map(([k, value]) => [k, { value, enumerable: true }])));
    Object.defineProperty(entry, 'size', { get: () => by(base.size), enumerable: true });
  } else if (!base.tex) entry = { ...base, id, ...place, color: v.color || base.color };
  else {
    const tex = { ...base.tex, size: by(base.tex.size || [1, 1]), drawn: base.tex.size || [1, 1] }, recolored = !!(v.color || v.second);
    if (v.color) {   // pieces of several tones keep their differences
      const from = chan(base.tex.color), to = chan(v.color);
      tex.color = v.color;
      if (tex.tones) tex.tones = tex.tones.map((t) => toHex(chan(t).map((x, i) => (x * to[i]) / Math.max(1, from[i]))));
    }
    if (v.second && secondKey(base.tex)) tex[secondKey(base.tex)] = v.second;
    entry = { ...base, id, ...place, tex, recolored };
    let far = recolored ? null : base.color;
    Object.defineProperty(entry, 'color', { enumerable: true, get() { return far || (far = meanColor(tex)); } });
  }
  if (VARIANTS.size > 2000) VARIANTS.clear();
  VARIANTS.set(id, { from: base, entry });
  return entry;
}
/** A texture's colour from afar: the mean of a small picture of it (at 48 the thin joints and wires fell between the points: up to 34 levels off). */
export function meanColor(tex, size = 96) {
  const t = makeTexture(tex, size), n = t.w * t.h, s = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) s[k] += t.albedo[i * 4 + k];
  return toHex(s.map((x) => x / n));
}
/** Texture coordinates in metres, turned and moved as the paint says. */
export function turnUV(id, u, v) {
  const m = material(id);
  if (!m || !m.base || !(m.angle || m.x || m.y)) return [u, v];
  const a = (m.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [u * c + v * s - m.x, v * c - u * s - m.y];
}
export function patternUV(id, u, v) {
  const m = id.includes('--') ? material(id) : null;
  if (!m || !m.base) return [u, v];
  const w = turnUV(id, u, v);
  return [w[0] / m.scale, w[1] / m.scaleV];
}
export const materialUV = (id, p, n, up) => { const w = planarUV(p, n, up); return patternUV(id, w[0], w[1]); };
const without = (paint, o) => (typeof paint === 'string' && paint.startsWith('mat:') && paint.includes('--') ? 'mat:' + variantId(paint.slice(4), o) : paint);
export const pictureOf = (paint) => without(paint, { angle: 0, scale: 1, scaleV: 1, x: 0, y: 0 });
export const lookOf = (paint) => without(paint, { x: 0, y: 0 });

/** One repeat of a paint's pattern → {w, h} metres | null: it has none. */
export function tileOf(paint) {
  const m = typeof paint === 'string' && paint.startsWith('mat:') ? material(paint.slice(4)) : null, s = m && (m.node ? m.size : m.tex?.size);
  return s ? { w: s[0], h: s[1] } : null;
}
/** What a pattern's size is told by → {w, h, piece} | null: one piece (a brick, a tile, a board: piece true), or the repeat. */
export function unitOf(paint) {
  const tile = tileOf(paint);
  if (!tile) return null;
  const m = material(paint.slice(4)), p = m.node ? null : pieceOf(m.tex);
  return p ? { w: p[0] * (m.scale || 1), h: p[1] * (m.scaleV || 1), piece: true } : { ...tile, piece: false };
}
/** A paint with changes laid over it: angle °, w and h metres of one piece or repeat (unitOf), color, second, x, y; a plain colour takes only `color`. */
export function editPaint(paint, { angle, w, h, color, second, x, y } = {}) {
  if (typeof paint !== 'string') return paint;
  if (paint.startsWith('#')) return color ? color.toLowerCase() : paint;
  if (!paint.startsWith('mat:')) return paint;
  const id = paint.slice(4), v = variantOf(id);
  if (!material(v.id)) return paint;
  const u = unitOf('mat:' + v.id), o = {};
  if (angle !== undefined) o.angle = angle;
  if (color !== undefined) o.color = color;
  if (second !== undefined) o.second = second;
  if (x !== undefined) o.x = x;
  if (y !== undefined) o.y = y;
  if (u && w > 0) o.scale = w / u.w;
  if (u && h > 0) o.scaleV = h / u.h;
  if (u && h > 0 && !(w > 0)) o.scale = v.scale;
  return 'mat:' + variantId(id, o);
}

/** The open file's node materials (MT.1). Ids the library already uses are left out. */
export function setDocumentMaterials(entries) {
  MINE.clear();
  for (const e of Array.isArray(entries) ? entries : []) if (e && typeof e.id === 'string' && !BY_ID.has(e.id)) MINE.set(e.id, e);
  for (const fn of LISTENERS) { try { fn(); } catch (err) { /* a listener's problem is its own */ } }
}
export const documentMaterials = () => [...MINE.values()];
export function onMaterialsChanged(fn) { LISTENERS.add(fn); return () => LISTENERS.delete(fn); }
/** The open file's decals (0.7 MT.6, shading/decal.js): every renderer draws each one on its placement with its own material. */
let DECALS = [];
export function setDocumentDecals(list) { DECALS = Array.isArray(list) ? list.slice() : []; for (const fn of LISTENERS) { try { fn(); } catch (err) { /* the listener's own */ } } }
export const documentDecals = () => DECALS;
/** A node material's baked layers ({base, data, emit: Uint8Array size² × 4 | null, size [w, h] metres, flags…}) | null. */
export function materialLayers(id, size = 512) {
  const m = MINE.get(id);
  return m && typeof m.layers === 'function' ? m.layers(size) : null;
}

/**
 * The texture coordinates of a vertex for a material that reads geometry (shading/geo.js): each of its one or two values as
 * a fraction of its range, not clamped (the sampler clamps, so big faces stay exact). p, n = the vertex and its normal in
 * the object's own space; m = its placement (column-major 4 × 4) | null. 'world' is the placed point; 'object' the object's own
 * axes and origin, in metres (moving or turning the object changes nothing). The GLSL twin is in three-mats.js.
 */
export function geoUV(geo, p, n, m = null) {
  const s = m ? [Math.hypot(m[0], m[1], m[2]) || 1, Math.hypot(m[4], m[5], m[6]) || 1, Math.hypot(m[8], m[9], m[10]) || 1] : [1, 1, 1];
  let wn = n;
  if (m) {
    const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C || 1;
    wn = [(A * n[0] + B * n[1] + C * n[2]) / det, (-(b * i - c * h) * n[0] + (a * i - c * g) * n[1] - (a * h - b * g) * n[2]) / det,
      ((b * f - c * e) * n[0] - (a * f - c * d) * n[1] + (a * e - b * d) * n[2]) / det];
  }
  const out = [0.5, 0.5];
  for (let k = 0; k < geo.axes.length; k++) {
    const x = geo.axes[k], world = x.space === 'world';
    let v;
    if (x.q === 'p') {
      const i = x.i;
      v = !world ? p[i] * s[i] : m ? m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i] : p[i];
    } else {
      const q = world ? wn : [n[0] / s[0], n[1] / s[1], n[2] / s[2]], l = Math.hypot(q[0], q[1], q[2]) || 1;
      v = x.q === 'slope' ? (Math.acos(Math.max(-1, Math.min(1, q[2] / l))) * 180) / Math.PI : q[x.i] / l;
    }
    out[k] = (v - x.lo) / (x.hi - x.lo);
  }
  return out;
}

/** u level along the surface, v up it (metres). n need not be unit length. */
export function planarUV(p, n, up = [0, 0, 1]) {
  const nl = Math.hypot(n[0], n[1], n[2]) || 1, nx = n[0] / nl, ny = n[1] / nl, nz = n[2] / nl;
  const ud = nx * up[0] + ny * up[1] + nz * up[2];
  let ux, uy, uz;
  if (Math.abs(ud) > 0.999) {
    // a level surface: u along the first axis square to up (X for Z up and for Y up), v along the other
    if (Math.abs(up[0]) < 0.9) { ux = 1; uy = 0; uz = 0; } else { ux = 0; uy = 1; uz = 0; }
    const vx = up[1] * uz - up[2] * uy, vy = up[2] * ux - up[0] * uz, vz = up[0] * uy - up[1] * ux;   // up × u
    return [p[0] * ux + p[1] * uy + p[2] * uz, p[0] * vx + p[1] * vy + p[2] * vz];
  }
  // u = up × n (level, along the surface), v = n × u (up the surface)
  ux = up[1] * nz - up[2] * ny; uy = up[2] * nx - up[0] * nz; uz = up[0] * ny - up[1] * nx;
  const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
  const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
  return [p[0] * ux + p[1] * uy + p[2] * uz, p[0] * vx + p[1] * vy + p[2] * vz];
}

export function planarUVs(positions, normals, up = [0, 0, 1], scale = [1, 1]) {
  const n = positions.length / 3, out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const [u, v] = planarUV([positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]], [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]], up);
    out[i * 2] = u / scale[0]; out[i * 2 + 1] = v / scale[1];
  }
  return out;
}
