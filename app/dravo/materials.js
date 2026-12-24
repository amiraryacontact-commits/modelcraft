/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/materials.js — what the Material panel (dravo-materials.js) and Dravo AI do with the model's paints. No DOM.
 * A paint is what a face, a mesh face or a placement carries: '#rrggbb', 'mat:<id>' (with its own angle, size, colours and start:
 * render/materials.js variantId) or 'img:…'.
 *
 * Where each face's pattern begins (its x and y) does not make another material: everything here goes by the look (lookOf).
 *
 *   paintUses(model) → Map look → {paint: look, faces, placed, defs: Set}  everything painted in the model, most used first
 *   replacePaint(model, label, from, to, {start}) → how many               one undo step; to null = back to the default. start false: each face's own start goes too
 *   selectionPaints(model, path, sel) → [{t, id, paint}]                  the selected faces and placements and what they wear themselves
 *   editSelection(model, label, path, sel, fn(paint, {def, face, model})) → how many    their paints made anew by fn; one undo step
 *   startAt(def, face, paint, how) → paint                                the pattern begins at the face's lower left corner ('corner') or stands in its middle ('centre')
 *   wearers(def, paint) → selection                                       the faces and placements of one group that wear it
 *   paintSelection(model, label, path, sel, paint, {start}) → {faces, groups, kept}   as the Paint tool does: a whole group drops its faces' own paint; kept: faces inside that still show their own
 *   editWorn(model, label, path, sel, fn(paint)) → {n, kept}              what a selection wears made anew, inside its groups too (a component placed elsewhere keeps its faces: kept)
 *   tileOf, unitOf, editPaint                                             render/materials.js
 * For Dravo AI (it names materials in words, and says sizes in metres):
 *   namedPaint(name) → paint | null                                       a material id, '#rrggbb' or a palette colour; an unknown one throws and says what is near
 *   askedPaint({material, angle, width, height, color, second_color}, now) → paint    the same with what else was asked; without `material`: `now` made anew
 *   findMaterials({query, category}, nameOf) → [{id, name, category, color, piece | repeat}]
 *   recast(model, label, from, ask) → {n, looks: [[from, to]]}            a material (in each of its looks) replaced or changed in the whole model
 */
import { PALETTE, clearOwnColors, faceNormal, isColor, isMaterialPaint, paintFaces, paintInstance, wholeScope } from '../model.js';
import { CATEGORIES, MATERIALS, documentMaterials, editPaint, lookOf, material, planarUV, tileOf, turnUV, unitOf, variantId, variantOf } from '../render/materials.js';

export { editPaint, tileOf, unitOf };

const meshFaces = (mesh, fn) => { for (let f = 0; f < mesh.nf; f++) { if (mesh.faceDead?.(f)) continue; const p = mesh.fMat[f] >= 0 ? mesh.paints[mesh.fMat[f]] : null; if (p) fn(f, p); } };

export function paintUses(model) {
  const by = new Map(), placed = model.instanceCounts();
  const add = (own, def, k) => { const paint = lookOf(own); let u = by.get(paint); if (!u) by.set(paint, u = { paint, faces: 0, placed: 0, defs: new Set() }); u[k]++; u.defs.add(def.id); };
  for (const def of model.defs.values()) {
    if (def !== model.root && !placed.get(def.id)) continue;   // a component no longer placed anywhere
    for (const f of def.faces.values()) if (f.color) add(f.color, def, 'faces');
    if (def.mesh) meshFaces(def.mesh, (f, p) => add(p, def, 'faces'));
    for (const i of def.insts.values()) if (i.color) add(i.color, def, 'placed');
  }
  return new Map([...by].sort((a, b) => b[1].faces + b[1].placed - a[1].faces - a[1].placed));
}

/** `to`, beginning on the pattern where `from` does, when it is the same material. */
export function keepStart(to, from) {
  if (!isMaterialPaint(to) || !isMaterialPaint(from)) return to;
  const a = variantOf(from.slice(4)), b = variantOf(to.slice(4));
  if (a.id !== b.id || !(a.x || a.y)) return to;
  const w = variantId(to.slice(4), {}), at = (a.x ? `x${Math.round(a.x * 1000)}` : '') + (a.y ? `y${Math.round(a.y * 1000)}` : '');
  return 'mat:' + variantId(w, { x: 0, y: 0 }) + (w.includes('--') ? '' : '--') + at;
}
export function replacePaint(model, label, from, to, { start = true } = {}) {
  from = lookOf(from);
  if (!from || (from === to && start)) return 0;
  const use = paintUses(model).get(from);
  if (!use) return 0;
  const anew = (own) => (to && start ? keepStart(to, own) : to);
  return model.change(label, (m) => {
    let n = 0;
    for (const id of use.defs) {
      const def = m.defs.get(id);
      for (const [fid, f] of def.faces) if (f.color && lookOf(f.color) === from) { paintFaces(def, [fid], anew(f.color)); n++; }
      for (const [iid, i] of def.insts) if (i.color && lookOf(i.color) === from) { paintInstance(def, iid, anew(i.color)); n++; }
      if (def.mesh) {
        const fs = [];
        meshFaces(def.mesh, (f, p) => { if (lookOf(p) === from) fs.push(f); });
        if (!fs.length) continue;
        def.mesh.begin();
        try { const k = to ? def.mesh.paintIndex(to) : -1; for (const f of fs) def.mesh.setFaceMat(f, k); } catch (e) { def.mesh.cancel(); throw e; }
        def.mesh.end();
        n += fs.length;
      }
    }
    return n;
  }, [...use.defs]);
}

export function selectionPaints(model, path, sel) {
  const def = model.context(path)?.def;
  if (!def) return [];
  return (sel || []).filter((x) => x.t === 'f' || x.t === 'i')
    .map((x) => ({ t: x.t, id: x.id, paint: (x.t === 'f' ? def.faces.get(x.id) : def.insts.get(x.id))?.color || null }));
}

export function editSelection(model, label, path, sel, fn) {
  const def = model.context(path)?.def;
  const work = selectionPaints(model, path, sel).map((x) => ({ ...x, to: fn(x.paint, { def, face: x.t === 'f' ? def.faces.get(x.id) : null, model }) })).filter((x) => x.to !== undefined && x.to !== x.paint);
  if (!work.length) return 0;
  model.change(label, () => { for (const x of work) if (x.t === 'f') paintFaces(def, [x.id], x.to); else paintInstance(def, x.id, x.to); }, [def.id]);
  return work.length;
}

export function startAt(def, face, paint, how = 'corner') {
  const tile = tileOf(paint);
  if (!tile || !face) return paint;
  const id = variantId(paint.slice(4), { x: 0, y: 0 }), n = faceNormal(def, face), ts = def.texScale || 1;   // the group's own pattern scale divides what is drawn (view3d.js)
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (const vid of face.loops[0]) { const [u, v] = turnUV(id, ...planarUV(def.verts.get(vid), n)); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const at = how === 'centre' ? { x: (u0 + u1 - tile.w * ts) / 2, y: (v0 + v1 - tile.h * ts) / 2 } : { x: u0, y: v0 };
  return 'mat:' + variantId(id, { ...at, wrap: ts });
}

export function wearers(def, paint) {
  return [...[...def.faces].filter(([, f]) => f.color && lookOf(f.color) === lookOf(paint)).map(([id]) => ({ t: 'f', id })), ...[...def.insts].filter(([, i]) => i.color && lookOf(i.color) === lookOf(paint)).map(([id]) => ({ t: 'i', id }))];
}

/** Faces inside a placement that show a paint of their own whatever the placement wears: nested groups and meshes too. */
function ownPaints(model, def, deep = 0) {
  let n = 0;
  for (const f of def.faces.values()) if (f.color) n++;
  if (def.mesh) meshFaces(def.mesh, () => { n++; });
  if (deep < 24) for (const i of def.insts.values()) { const d = model.defs.get(i.def); if (d) n += ownPaints(model, d, deep + 1); }
  return n;
}
export function paintSelection(model, label, path, sel, paint, { start = null } = {}) {
  const def = model.context(path)?.def, faces = (sel || []).filter((x) => x.t === 'f' && def?.faces.has(x.id)).map((x) => x.id), groups = (sel || []).filter((x) => x.t === 'i' && def?.insts.has(x.id)).map((x) => x.id);
  if (!faces.length && !groups.length) return { faces: 0, groups: 0, kept: 0 };
  const own = wholeScope(model, def, groups);
  model.change(label, (m) => {
    for (const id of faces) paintFaces(def, [id], start && paint ? startAt(def, def.faces.get(id), paint, start) : paint);
    clearOwnColors(m, own);
    for (const id of groups) paintInstance(def, id, paint);
  }, [def.id, ...own]);
  return { faces: faces.length, groups: groups.length, kept: groups.reduce((n, id) => n + ownPaints(model, model.defs.get(def.insts.get(id).def)), 0) };
}

export function editWorn(model, label, path, sel, fn) {
  const def = model.context(path)?.def, groups = (sel || []).filter((x) => x.t === 'i' && def?.insts.has(x.id)).map((x) => x.id);
  if (!def) return { n: 0, kept: 0 };
  const inside = wholeScope(model, def, groups), scope = [def.id, ...inside];
  const work = [];
  const add = (d, t, id, own) => { const to = own && fn(own); if (to && to !== own) work.push({ d, t, id, to: keepStart(to, own) }); };
  for (const x of sel || []) if (x.t === 'f') add(def.id, 'f', x.id, def.faces.get(x.id)?.color);
  for (const id of groups) add(def.id, 'i', id, def.insts.get(id).color);
  for (const did of inside) for (const [fid, f] of model.defs.get(did).faces) add(did, 'f', fid, f.color);
  if (work.length) model.change(label, (m) => { for (const w of work) { const d = m.defs.get(w.d); if (w.t === 'f') paintFaces(d, [w.id], w.to); else paintInstance(d, w.id, w.to); } }, scope);
  return { n: work.length, kept: groups.reduce((n, id) => { const d = model.defs.get(def.insts.get(id).def); return n + (inside.includes(d.id) ? ownPaints(model, d) - [...d.faces.values()].filter((f) => f.color).length : ownPaints(model, d)); }, 0) };
}

const wordsIn = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && w !== 'mat' && w !== 'dravo');
function near(name) {
  const want = wordsIn(name);
  return MATERIALS.map((m) => { const has = [...wordsIn(m.id), m.cat]; return { id: m.id, k: want.filter((w) => has.some((h) => h === w || (w.length > 3 && h.length > 3 && (h.startsWith(w) || w.startsWith(h))))).length }; })
    .filter((x) => x.k).sort((a, b) => b.k - a.k).slice(0, 8).map((x) => x.id);
}
export function namedPaint(name) {
  const s = String(name ?? '').trim();
  if (!s || /^(default|none|null)$/i.test(s)) return null;
  if (isColor(s)) return s.toLowerCase();
  const pal = PALETTE.find(([n]) => n.toLowerCase() === s.toLowerCase());
  if (pal) return pal[1];
  const id = s.replace(/^mat:/i, '').toLowerCase();
  if (material(id)) return 'mat:' + variantId(id);
  const like = near(s);
  throw new Error(`There is no material "${s}".` + (like.length ? ` Near it: ${like.join(', ')}.` : ' Materials are given by id, colours as #rrggbb.'));
}
export function askedPaint({ material: name, angle, width, height, color, second_color: second } = {}, now = null) {
  const num = (k, v, least) => { if (v === undefined || v === null) return undefined; const n = Number(v); if (!Number.isFinite(n) || (least !== undefined && !(n > least))) throw new Error(`${k} must be a number${least !== undefined ? ' above ' + least + ' (metres)' : ' of degrees'}.`); return n; };
  const hex = (k, v) => { if (v === undefined || v === null) return undefined; if (!isColor(v)) throw new Error(`${k} must be #rrggbb.`); return v; };
  return editPaint(name === undefined || name === null ? now : namedPaint(name), { angle: num('angle', angle), w: num('width', width, 0), h: num('height', height, 0), color: hex('color', color), second: hex('second_color', second) });
}
const mm = (v) => Math.round(v * 1000) / 1000;
/** What the AI is told of a paint: its id and the size of one piece (or of the repeat), metres. */
export function describePaint(paint) {
  const u = unitOf(paint), v = isMaterialPaint(paint) ? variantOf(paint.slice(4)) : null;
  return { material: v ? paint.slice(4) : paint, ...(v?.angle ? { angle: v.angle } : {}), ...(u ? { [u.piece ? 'piece' : 'repeat']: [mm(u.w), mm(u.h)] } : {}) };
}
export function findMaterials({ query = '', category = null } = {}, nameOf = (p) => p.slice(4)) {
  const plain = (s) => String(s).toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ə/g, 'e').replace(/ı/g, 'i');
  const words = plain(query).split(/[\s-]+/).filter(Boolean), cat = CATEGORIES.includes(category) || category === 'mine' ? category : null;
  return [...documentMaterials(), ...MATERIALS].filter((m) => !cat || (m.node ? 'mine' : m.cat) === cat)
    .map((m) => ({ m, name: m.name || nameOf('mat:' + m.id) })).filter(({ m, name }) => { const t = plain([m.id.replace(/-/g, ' '), name, m.cat].join(' ')); return words.every((w) => t.includes(w)); })
    .map(({ m, name }) => { const { material: id, ...size } = describePaint('mat:' + m.id); return { id, name, category: m.node ? 'mine' : m.cat, color: m.color, ...size }; });
}
/** `from`: a colour, or a material: named as in the library it is every look of it (each angle, size and colour), named with its own words only that look. */
export function recast(model, label, from, ask) {
  const was = namedPaint(from);
  if (!was) throw new Error('Say which material or colour is to be replaced.');
  const plainId = isMaterialPaint(was) && !was.includes('--') ? was.slice(4) : null;
  const looks = [...paintUses(model).keys()].filter((p) => p === lookOf(was) || (plainId && isMaterialPaint(p) && variantOf(p.slice(4)).id === plainId));
  const out = { n: 0, looks: [] };
  for (const [p, to] of looks.map((p) => [p, askedPaint(ask, p)])) { const n = replacePaint(model, label, p, to); if (n) { out.n += n; out.looks.push([p, to]); } }
  return out;
}
