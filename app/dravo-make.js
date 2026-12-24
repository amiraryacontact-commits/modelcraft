// SPDX-License-Identifier: Apache-2.0
/**
 * dravo-make.js: the feature 'ai-make'. Dravo AI's workshop (dravo/ai/make-tools.js says what is in it): parts from a recipe,
 * their check as real things, materials, references, levels of detail, falling objects; and the files a printer or a CAD
 * program takes (STL, 3MF, STEP with true curved faces where the recipe allows).
 *
 *   api.use('ai-make')  build(input) · check(input) · recipe(iid) · step({ only }) → { text, exact, flat, notes }
 *
 * A part's recipe is kept with the project ({ shapes: { definition id: { recipe, volume } } }), so it can be changed later and
 * goes to STEP exactly. It counts only while the definition still holds the volume the recipe gave: edited by hand, it is flat faces.
 */
import { dravo } from './dravo/kernel.js';
import { exactShape, meshShape, readRecipe, ShapeError } from './dravo/ai/shape.js';
import { checkMesh, closeTs, MATTER } from './dravo/ai/check.js';
import { MAKE_PROMPT, MAKE_TOOLS } from './dravo/ai/make-tools.js';
import { namedPaint } from './dravo/materials.js';
import { defTris, manifold } from './solids.js';
import { meshFromTris, solidFromTris } from './print-solid.js';
import { imagePaint, paintHex } from './model.js';
import { apply, det3, mmul } from './vec.js';

const KEEP = 400, MM = 1000, REF_TAG = 'Reference';
const r3 = (x, n = 3) => Math.round(x * 10 ** n) / 10 ** n;
const ident = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const fail = (error, more = {}) => ({ ok: false, error, ...more });
const volumeOf = (tris) => { let v = 0; for (const [a, b, c] of tris) v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; return v; };
const boxOf = (tris) => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const t of tris) for (const p of t) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } return { min: lo, max: hi }; };
/** A rigid placement (turned and moved, not stretched or mirrored) keeps a recipe's exact faces. */
const rigid = (m) => { const l = [0, 4, 8].map((i) => Math.hypot(m[i], m[i + 1], m[i + 2])); return l.every((x) => Math.abs(x - 1) < 1e-6) && det3(m) > 0; };

function activateMake(api) {
  const { mc } = api, model = () => mc.model, path = () => mc.host.path || [], here = () => model().context(path());
  const instOf = (id) => here().def.insts.get(Number(id)) || null;
  const pictures = () => dravo.use('ai-chat')?.pictures?.() || [];
  const paintOf = async (name) => {
    if (name === undefined || name === null || name === '') return null;
    const id = String(name).replace(/^mat:/i, '');
    const { materials } = await import('./ws-shading.js');
    return materials.has(id) ? 'mat:' + id : namedPaint(name);
  };
  const paints = async (names) => { const out = new Map(); for (const n of new Set(names)) out.set(n, await paintOf(n)); return out; };
  /** The objects a call is about: those it names, else the selection, else all in sight. */
  const chosen = (given) => {
    const def = here().def, off = model().hiddenTags();
    if (given?.length) { const bad = given.filter((i) => !def.insts.has(Number(i))); if (bad.length) throw new Error(`No object ${bad.join(', ')} here. Ids come from build_shape, find_objects or the scene data.`); return given.map(Number); }
    const sel = (mc.host.sel || []).filter((s) => s.t === 'i' && def.insts.has(s.id)).map((s) => s.id);
    return sel.length ? sel : [...def.insts].filter(([, i]) => !i.hidden && !off.has(i.tag) && i.tag !== REF_TAG).map(([id]) => id);
  };
  const trisOfInst = (iid) => { const inst = instOf(iid); return defTris(model(), model().defs.get(inst.def), inst.m); };

  /** An empty scene (or one with only drawings in it): the first thing made comes into view, however small it is. */
  const nothingYet = () => { const r = model().root; return !r.faces.size && !r.edges.size && ![...r.insts.values()].some((i) => i.tag !== REF_TAG); };

  // ---- recipes kept with the project ----
  const shelf = () => { const k = api.project.get(); return k?.shapes && typeof k.shapes === 'object' ? k.shapes : {}; };
  function keep(defId, recipe, volume) {
    const all = shelf(); all[defId] = { recipe, volume, at: Date.now() };
    let ids = Object.keys(all);
    if (ids.length > KEEP) ids = ids.filter((id) => model().defs.has(id) || model().defs.has(Number(id))).sort((a, b) => all[b].at - all[a].at).slice(0, KEEP);
    const set = (list) => api.project.set({ v: 1, shapes: Object.fromEntries(list.map((id) => [id, all[id]])) });
    while (ids.length && set(ids) === false) ids = ids.sort((a, b) => all[b].at - all[a].at).slice(0, ids.length >> 1);   // no room in the file: the newest stay
  }
  function recipeOf(defId) {
    const e = shelf()[defId], d = e && model().defs.get(defId);
    if (!d) return null;
    const v = volumeOf(defTris(model(), d, ident()));
    return Math.abs(v - e.volume) <= Math.abs(e.volume) * 1e-4 ? e.recipe : null;
  }

  // ---- a part from a recipe ----
  async function build(input = {}) {
    const { at, turn, replace, ...recipe } = input;
    let made, read;
    const t0 = performance.now(), old = replace !== undefined ? instOf(replace) : null;
    if (replace !== undefined && !old) return fail(`No object ${replace} here to replace.`);
    try { read = readRecipe(recipe); made = meshShape(await manifold(), recipe); } catch (e) {
      if (e instanceof ShapeError) return fail(e.message, e.at ? { where: e.at } : {});
      return fail(`The solid kernel gave up: ${e?.message || e}`);
    }
    let paint;
    try { paint = await paints(read.parts.map((p) => p.material)); } catch (e) { return fail(e.message); }
    const M = model(), ctx = here(), all = boxOf(made.flatMap((p) => p.tris)), there = replace === undefined && !at ? M.bbox() : null;
    const place = at?.length === 3 ? at.map(Number) : there ? [there.max[0] - all.min[0] + Math.max(0.05, (all.max[0] - all.min[0]) * 0.25), 0, 0] : [0, 0, 0];
    const c = Math.cos((Number(turn) || 0) * Math.PI / 180), s = Math.sin((Number(turn) || 0) * Math.PI / 180), mat = [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, ...place, 1];
    const kinds = [];
    let iid, defId;
    const first = nothingYet();
    M.change(`Dravo AI: ${read.name}`, (m) => {
      const defs = made.map((p) => {
        const r = solidFromTris(m, p.tris, p.name, { sharpDeg: p.sharp, max: 30000, maxFaces: 6000 }), d = r.def || m.newMeshDef(meshFromTris(p.tris, { sharpDeg: p.sharp }), p.name);
        kinds.push(r.def ? 'faces' : 'mesh');
        return d;
      });
      let d = defs[0];
      if (defs.length > 1) {
        d = m.newDef('group', read.name);
        defs.forEach((q, i) => { const inst = d.insts.get(m.place(d, q.id, ident())); inst.name = made[i].name; const p = paint.get(made[i].material); if (p) inst.color = p; });
      }
      defId = d.id;
      const host = m.context(path()).def;
      if (old) {
        const inst = host.insts.get(Number(replace));
        inst.def = d.id; iid = Number(replace);
        if (at) { inst.m = inst.m.slice(); [inst.m[12], inst.m[13], inst.m[14]] = place; }
        if (turn !== undefined) { const p = [inst.m[12], inst.m[13], inst.m[14]]; inst.m = [...mat.slice(0, 12), ...p, 1]; }
        inst.name = read.name;
        if (defs.length > 1) delete inst.color; else if (paint.get(made[0].material)) inst.color = paint.get(made[0].material);
      } else {
        iid = m.place(host, d.id, mat);
        const inst = host.insts.get(iid);
        inst.name = read.name;
        if (defs.length === 1 && paint.get(made[0].material)) inst.color = paint.get(made[0].material);
      }
      m.purge?.();
    }, [ctx.def.id]);
    keep(defId, recipe, made.reduce((v, p) => v + p.volume, 0));
    mc.host.setSel?.([{ t: 'i', id: iid }]);
    mc.host.changed();
    if (first) dravo.scene.fit(); else mc.view.invalidate();
    const loose = made.filter((p) => p.pieces > 1).map((p) => p.name);
    return {
      ok: true, instance_id: iid, name: read.name, size_mm: all.max.map((x, i) => r3((x - all.min[i]) * MM, 2)), at: [mat[12], mat[13], mat[14]].map((x) => r3(x, 4)), ms: Math.round(performance.now() - t0),
      parts: made.map((p, i) => { const b = boxOf(p.tris); return { name: p.name, size_mm: b.max.map((x, j) => r3((x - b.min[j]) * MM, 2)), from_mm: b.min.map((x) => r3(x * MM, 2)), volume_cm3: r3(p.volume * 1e6, 3), triangles: p.tris.length, ...(p.genus > 0 ? { through_holes: p.genus } : {}), ...(p.pieces > 1 ? { loose_pieces: p.pieces } : {}), kept_as: kinds[i] }; }),
      ...(loose.length ? { note: `${loose.join(', ')}: made of pieces that do not touch. If it should be one body, let them overlap; if they are apart in reality, make them parts of their own.` } : {}),
    };
  }

  // ---- is it real? ----
  async function check({ instance_ids, made_of, bed, wall, fix } = {}) {
    let list;
    try { list = chosen(instance_ids); } catch (e) { return fail(e.message); }
    if (!list.length) return fail('There is nothing to check.');
    const [{ printTriangles }, P, { wallThickness }] = await Promise.all([import('./print-mc.js'), import('./print3d.js'), import('./print-walls.js')]);
    const mended = [];
    for (const f of new Set(fix || [])) mended.push(...await mend(f, list, P));
    const { tris } = printTriangles(model(), { path: path(), sel: list.map((id) => ({ t: 'i', id })) });
    if (!tris.length) return fail('These objects have no surface to check.');
    if (tris.length > 600000) return fail(`Too much at once (${tris.length} triangles): check fewer objects.`);
    const matter = MATTER[made_of] ? made_of : 'pla';
    const rep = checkMesh({ weld: P.weld, printCheck: P.printCheck, wallThickness }, P.meshFromTriangles(tris), { matter, bed: bed?.length === 3 ? bed.map(Number) : null, wall: Number(wall) || null });
    return { ...rep, ok: true, sound: rep.ok, objects: list.length, ...(mended.length ? { mended } : {}), not_checked: 'strength under load, heat, wear, joints' };
  }
  async function mend(kind, list, P) {
    const M = model(), done = [];
    if (kind === 'ground') {
      const low = Math.min(...list.map((id) => boxOf(trisOfInst(id)).min[2]));   // together, so an assembly stays together
      if (Math.abs(low) > 1e-7) { M.change('Dravo AI: Ground', (m) => { const d = m.context(path()).def; for (const id of list) { const i = d.insts.get(id); i.m = i.m.slice(); i.m[14] -= low; } }, [here().def.id]); mc.host.changed(); }
      return [{ fix: 'ground', moved_mm: r3(-low * MM, 3) }];
    }
    const { repairMesh, joinOverlaps } = await import('./print-repair.js');
    for (const id of list) {
      const inst = instOf(id), raw = trisOfInst(id);
      if (!raw.length) continue;
      const mesh = P.meshFromTriangles(raw.map((t) => ({ p: t.map((p) => p.map((x) => x * MM)) })));
      let tris, what;
      if (kind === 'repair') {
        const r = repairMesh(mesh);
        if (!r.changed) { done.push({ fix: 'repair', instance_id: id, result: 'nothing to repair', left: r.left.map((l) => l.kind) }); continue; }
        const pt = (v) => [r.positions[v * 3] / MM, r.positions[v * 3 + 1] / MM, r.positions[v * 3 + 2] / MM];
        tris = []; for (let i = 0; i < r.indices.length; i += 3) tris.push([pt(r.indices[i]), pt(r.indices[i + 1]), pt(r.indices[i + 2])]);
        what = { result: r.fixed.map((f) => `${f.kind} ${f.n}`), left: r.left.map((l) => l.kind) };
      } else {
        try { tris = joinOverlaps(await manifold(), P.weld(mesh)).map((t) => (t.p || t).map((p) => p.map((x) => x / MM))); } catch (e) { done.push({ fix: 'join', instance_id: id, result: `not joined: ${e?.message === 'open' ? 'a part is not closed (repair first)' : e?.message || e}` }); continue; }
        what = { result: 'joined into one solid' };
      }
      // back into the object's own coordinates: its place, name and tag stay
      M.change('Dravo AI: Mend', (m) => {
        const d = m.context(path()).def, i = d.insts.get(id), inv = inverse(i.m), local = tris.map((t) => t.map((p) => apply(inv, p)));
        if (det3(i.m) < 0) local.forEach((t) => t.reverse());
        const name = i.name || m.defs.get(i.def)?.name || 'Solid', nd = solidFromTris(m, local, name, { max: 30000, maxFaces: 6000 }).def || m.newMeshDef(meshFromTris(local, { sharpDeg: 30 }), name);
        const own = i.color || firstPaint(m, m.defs.get(i.def));
        i.def = nd.id; if (own) i.color = own;
        m.purge?.();
      }, [here().def.id]);
      done.push({ fix: kind, instance_id: id, ...what });
    }
    mc.host.changed();
    return done;
  }
  const inverse = (m) => {   // of a placement (its last row is 0 0 0 1)
    const d = det3(m), [a, b, c, , e, f, g, , h, i, j] = m, R = [(f * j - g * i) / d, (c * i - b * j) / d, (b * g - c * f) / d, (g * h - e * j) / d, (a * j - c * h) / d, (c * e - a * g) / d, (e * i - f * h) / d, (b * h - a * i) / d, (a * f - b * e) / d];
    const t = [m[12], m[13], m[14]], at = (k) => -(R[k] * t[0] + R[k + 3] * t[1] + R[k + 6] * t[2]);
    return [R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, at(0), at(1), at(2), 1];
  };
  const firstPaint = (m, d, deep = 0) => { if (!d || deep > 8) return null; for (const f of d.faces.values()) if (f.color) return f.color; for (const i of d.insts.values()) { const p = i.color || firstPaint(m, m.defs.get(i.def), deep + 1); if (p) return p; } return null; };

  // ---- pictures: a view of a drawing laid in the scene, a material from a piece of it ----
  async function cut({ picture, crop } = {}) {
    const list = pictures(), n = picture === undefined ? list.length : Number(picture), p = list[n - 1];
    if (!p) throw new Error(list.length ? `There is no picture ${n}: ${list.length} attached.` : 'No picture is attached in this conversation: ask the user for it.');
    const bmp = await createImageBitmap(await (await fetch(`data:${p.media_type};base64,${p.data}`)).blob());
    const [x0, y0, x1, y1] = crop?.length === 4 ? crop.map((v) => Math.min(1, Math.max(0, Number(v) || 0))) : [0, 0, 1, 1];
    if (!(x1 - x0 > 0.005 && y1 - y0 > 0.005)) { bmp.close(); throw new Error('crop: [left, top, right, bottom], 0 to 1, right of left and below top.'); }
    const w = Math.max(1, Math.round((x1 - x0) * bmp.width)), h = Math.max(1, Math.round((y1 - y0) * bmp.height)), cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.drawImage(bmp, x0 * bmp.width, y0 * bmp.height, w, h, 0, 0, w, h); bmp.close();
    return { cv, g, w, h, name: p.name };
  }
  async function reference({ picture, crop, side = 'top', width, at, name } = {}) {
    const W = Number(width);
    if (!(W > 0 && W < 1e5)) return fail('width: the real width of the cropped picture, in metres.');
    let c;
    try { c = await cut({ picture, crop }); } catch (e) { return fail(e.message); }
    const H = W * c.h / c.w, bb = model().bbox(), gap = Math.max(0.02, W * 0.02), mid = (i) => (bb ? (bb.min[i] + bb.max[i]) / 2 : 0), low = bb ? bb.min[2] : 0;
    // where the picture's right and up go, and its middle (top) or the middle of its lower edge (the others), clear of the model
    const S = { top: [[1, 0, 0], [0, 1, 0], [mid(0), mid(1), low - 0.002]], front: [[1, 0, 0], [0, 0, 1], [mid(0), (bb ? bb.max[1] : 0) + gap, low]], back: [[-1, 0, 0], [0, 0, 1], [mid(0), (bb ? bb.min[1] : 0) - gap, low]], right: [[0, 1, 0], [0, 0, 1], [(bb ? bb.min[0] : 0) - gap, mid(1), low]], left: [[0, -1, 0], [0, 0, 1], [(bb ? bb.max[0] : 0) + gap, mid(1), low]] }[side];
    if (!S) return fail('side: top, front, right, back or left.');
    const [X, Y, auto] = S, o = at?.length === 3 ? at.map(Number) : auto, y0 = side === 'top' ? -H / 2 : 0, title = String(name || c.name || 'Reference').slice(0, 80);
    const corner = (u, v) => [0, 1, 2].map((i) => X[i] * (u - 0.5) * W + Y[i] * (y0 + v * H)), pts = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
    const data = c.cv.toDataURL('image/jpeg', 0.92).split(',')[1];
    let iid;
    const first = nothingYet();
    model().change('Dravo AI: Reference', (m) => {
      const id = m.addImage({ name: title, mime: 'image/jpeg', data, avg: '#d8d8d4' }), d = m.newMeshDef(meshFromTris([[pts[0], pts[1], pts[2]], [pts[0], pts[2], pts[3]]]), title);
      iid = m.place(m.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...o, 1]);
      const inst = m.root.insts.get(iid);
      inst.name = title;
      inst.color = imagePaint(id, [...X.map((x) => x / W), 0.5], [...Y.map((y) => y / H), -y0 / H], '#d8d8d4');
      inst.tag = (m.tag(REF_TAG) || { name: m.addTag(REF_TAG) }).name;
    }, [model().root.id]);
    mc.host.changed();
    if (first) dravo.scene.fit(); else mc.view.invalidate();
    return { ok: true, instance_id: iid, side, width: W, height: r3(H, 4), at: o.map((x) => r3(x, 4)), metres_per_picture_pixel: W / c.w, tag: REF_TAG };
  }
  async function material({ name, color, roughness, metalness, transparency, ior, coat, glow, glow_color, from_picture, paint } = {}) {
    const S = await import('./ws-shading.js'), title = String(name || 'Material').slice(0, 80), hex = (k, v) => { if (v === undefined) return undefined; if (!/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`${k}: #rrggbb`); return v; };
    const part = (k, v, lo = 0, hi = 1) => { if (v === undefined) return undefined; const n = Number(v); if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${k}: ${lo} to ${hi}`); return n; };
    let id, about = {};
    try {
      const V = { base_color: hex('color', color), specular_roughness: part('roughness', roughness), base_metalness: part('metalness', metalness), transmission_weight: part('transparency', transparency), specular_ior: part('ior', ior, 1, 3), coat_weight: part('coat', coat), emission_luminance: part('glow', glow, 0, 100000), emission_color: hex('glow_color', glow_color) };
      if (from_picture) {
        const c = await cut(from_picture), px = c.g.getImageData(0, 0, c.w, c.h);
        const r = S.makeMaterialFromPhoto({ w: c.w, h: c.h, data: new Uint8Array(px.data.buffer) }, { name: title, size: Number(from_picture.size) || 1, ...(V.specular_roughness !== undefined ? { roughness: V.specular_roughness } : {}) });
        id = r.id; about = { maps: r.maps, tile_width_m: Number(from_picture.size) || 1 };
        const g = S.materials.get(id)?.graph, out = g?.nodes.find((n) => n.type === 'output');
        if (out) for (const [k, v] of Object.entries(V)) if (v !== undefined && !['base_color', 'specular_roughness'].includes(k)) out.values[k] = v;
      } else {
        const { newGraph } = await import('./shading/graph.js'), g = newGraph(title);
        for (const [k, v] of Object.entries(V)) if (v !== undefined) g.nodes[0].values[k] = v;
        id = S.materials.create(title, g);
      }
    } catch (e) { return fail(e.message); }
    model().dirty = true;
    S.materials.prepare(id).then(() => mc.view.invalidate()).catch(() => {});
    const worn = [];
    if (paint?.length) {
      let list; try { list = chosen(paint); } catch (e) { return { ok: true, material: 'mat:' + id, ...about, note: e.message }; }
      model().change(`Dravo AI: ${title}`, (m) => { const d = m.context(path()).def; for (const i of list) { d.insts.get(i).color = 'mat:' + id; worn.push(i); } }, [here().def.id]);
    }
    mc.host.changed();
    return { ok: true, material: 'mat:' + id, name: title, ...about, ...(worn.length ? { painted: worn } : {}) };
  }

  // ---- levels of detail ----
  async function lods({ instance_id, shares = [0.5, 0.2, 0.05] } = {}) {
    const inst = instOf(instance_id);
    if (!inst) return fail(`No object ${instance_id} here.`);
    const M = model(), base = [];
    const visit = (d, m, paint, deep) => {   // each triangle with the paint it shows
      if (!d || deep > 24) return;
      const flip = det3(m) < 0;
      for (const f of d.faces.values()) for (const t of defFace(M, d, f)) { const p = t.map((v) => apply(m, d.verts.get(v))); base.push({ p: flip ? p.reverse() : p, paint: f.color || paint }); }
      for (const i of d.insts.values()) if (!i.hidden) visit(M.defs.get(i.def), mmul(m, i.m), i.color || paint, deep + 1);
    };
    const { faceTris } = await import('./model.js'), defFace = (_, d, f) => faceTris(d, f), { reduce } = await import('./mesh-reduce.js'), { Mesh } = await import('./mesh.js');
    visit(M.defs.get(inst.def), ident(), null, 0);
    if (base.length < 24) return fail(`It has only ${base.length} triangles: nothing to lighten.`);
    if (base.length > 400000) return fail(`Too many triangles (${base.length}).`);
    const at = new Map(), pos = [], idx = [];
    for (const { p } of base) for (const q of p) { const k = q.map((x) => Math.round(x * 1e6)).join(); let i = at.get(k); if (i === undefined) { i = pos.length / 3; at.set(k, i); pos.push(...q); } idx.push(i); }
    const keepT = base.map((_, i) => i).filter((i) => new Set([idx[i * 3], idx[i * 3 + 1], idx[i * 3 + 2]]).size === 3);
    const input = { positions: pos, indices: keepT.flatMap((i) => [idx[i * 3], idx[i * 3 + 1], idx[i * 3 + 2]]), paints: keepT.map((i) => base[i].paint || '') };
    const levels = [], name = inst.name || M.defs.get(inst.def)?.name || 'Object';
    for (const s of shares.map(Number).filter((x) => x > 0 && x < 1).sort((a, b) => b - a).slice(0, 5)) {
      const r = reduce(input, { share: s, keepBorders: false });
      if (!r.ok) { levels.push({ share: s, error: 'It cannot be made lighter than this.' }); break; }
      levels.push({ share: s, r });
    }
    const made = [];
    M.change('Dravo AI: LOD', (m) => {
      const host = m.context(path()).def;
      levels.filter((l) => l.r).forEach((l, n) => {
        const { positions: P, indices: I, paints: C } = l.r, pt = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], byPaint = new Map(), tag = `LOD ${n + 1}`;
        for (let i = 0; i < I.length; i += 3) { const c = C?.[i / 3] || ''; if (!byPaint.has(c)) byPaint.set(c, []); byPaint.get(c).push([pt(I[i]), pt(I[i + 1]), pt(I[i + 2])]); }
        const parts = [...byPaint].map(([c, t]) => [c, m.newMeshDef(meshFromTris(t, { sharpDeg: 40 }), `${name} ${tag}`)]);
        let d = parts[0][1];
        if (parts.length > 1) { d = m.newDef('group', `${name} ${tag}`); for (const [c, q] of parts) { const i = d.insts.get(m.place(d, q.id, ident())); if (c) i.color = c; } }
        const id = m.place(host, d.id, inst.m), i = host.insts.get(id);
        i.name = `${name} ${tag}`; if (parts.length === 1 && parts[0][0]) i.color = parts[0][0]; else if (inst.color) i.color = inst.color;
        i.tag = (m.tag(tag) || { name: m.addTag(tag) }).name; m.setTagHidden(i.tag, true);
        made.push({ instance_id: id, tag, share: l.share, triangles: I.length / 3, off_by_mm: r3(l.r.stats.deviation * MM, 3) });
      });
    }, [here().def.id]);
    mc.host.changed();
    return { ok: made.length > 0, original_triangles: base.length, levels: made, ...(levels.some((l) => l.error) ? { note: levels.find((l) => l.error).error } : {}), ...(made.length ? {} : { error: 'It cannot be made lighter.' }) };
  }

  // ---- things that fall ----
  async function settle({ instance_ids, balls = [], seconds = 4, friction = 0.5, bounce = 0.1, try: dry = false } = {}) {
    const M = model(), ctx = here(), sel = (mc.host.sel || []).filter((s) => s.t === 'i').map((s) => s.id);
    let list; try { list = chosen(instance_ids?.length ? instance_ids : sel.length ? sel : (() => { throw new Error('Say which objects fall: instance_ids, or a selection.'); })()); } catch (e) { return fail(e.message); }
    if (list.length > 60) return fail('At most 60 objects at once.');
    const { bodyFromPlacement, placementAt, simulate } = await import('./anim/physics.js'), off = M.hiddenTags(), moving = new Set(list), ball = new Set(balls.map(Number)), bodies = [], hollow = [];
    const body = (id, kind) => {
      const inst = ctx.def.insts.get(id), d = M.defs.get(inst.def), t = defTris(M, d, ident());
      if (!t.length) return null;
      const b = boxOf(t), mass = Math.max(1e-3, Math.abs(volumeOf(t)) * 1000);
      return bodyFromPlacement(id, inst.m, b, { kind, shape: ball.has(id) ? 'sphere' : 'box', mass, friction: Math.min(1, Math.max(0, friction)), bounce: Math.min(1, Math.max(0, bounce)) });
    };
    for (const id of list) { const b = body(id, 'active'); if (b) bodies.push(b); }
    if (!bodies.length) return fail('These objects have no body.');
    for (const [id, i] of ctx.def.insts) {
      if (moving.has(id) || i.hidden || off.has(i.tag) || i.tag === REF_TAG) continue;
      const b = body(id, 'passive');
      if (!b) continue;
      if (bodies.some((a) => a.kind === 'active' && b.half.every((h, k) => Math.abs(a.x[k] - b.x[k]) < h * 0.98))) { hollow.push(id); continue; }   // a room round them is not a block
      bodies.push(b);
    }
    const to = Math.min(12, Math.max(0.2, Number(seconds) || 4)), sim = simulate({ bodies, to, substeps: 20, maxSteps: 4e4 }), last = sim.frames.at(-1), prev = sim.frames.at(-2) || last;
    const out = bodies.filter((b) => b.kind === 'active').map((b) => {
      const s = last.get(b.id), q = prev.get(b.id), up = (w) => [2 * (w[0] * w[2] + w[3] * w[1]), 2 * (w[1] * w[2] - w[3] * w[0]), 1 - 2 * (w[0] ** 2 + w[1] ** 2)], a = up(b.q), z = up(s.q), tip = Math.acos(Math.min(1, Math.max(-1, a[0] * z[0] + a[1] * z[1] + a[2] * z[2]))) * 180 / Math.PI;
      return { instance_id: b.id, name: ctx.def.insts.get(b.id).name || '', fell_mm: r3((b.x[2] - s.x[2]) * MM, 1), slid_mm: r3(Math.hypot(s.x[0] - b.x[0], s.x[1] - b.x[1]) * MM, 1), tipped_deg: r3(tip, 1), at_rest: Math.hypot(...s.x.map((v, k) => v - q.x[k])) < 5e-4, m: placementAt(b, s) };
    });
    if (!dry) {
      M.change('Dravo AI: Settle', (m) => { const d = m.context(path()).def; for (const o of out) d.insts.get(o.instance_id).m = o.m; }, [ctx.def.id]);
      mc.host.changed(); mc.view.invalidate();
    }
    return { ok: true, ...(dry ? { tried_only: true } : {}), objects: out.map(({ m, ...o }) => o), ...(hollow.length ? { passed_through: hollow, note: 'Objects that stand round the falling ones were taken as hollow, not as blocks.' } : {}), ...(out.some((o) => !o.at_rest) ? { still_moving: 'Some are not at rest yet: give more seconds.' } : {}) };
  }

  // ---- files ----
  const fileName = () => (document.title.replace(/^•\s*/, '').split(' — ')[0].trim() || 'dravo').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60);
  /** What a file holds: the objects asked for, else (nothing) the whole model, as the page's own exports do. */
  const sight = (only) => (only?.length ? only.map((id) => { if (!instOf(id)) throw new Error(`No object ${id} here.`); return { t: 'i', id: Number(id) }; }) : null);
  async function printed(only) {
    const [{ printTriangles }, P] = await Promise.all([import('./print-mc.js'), import('./print3d.js')]), root = model().root,
      all = [...[...root.insts].filter(([, i]) => i.tag !== REF_TAG).map(([id]) => ({ t: 'i', id })), ...[...root.faces.keys()].map((id) => ({ t: 'f', id }))], sel = sight(only);   // a drawing laid under the model is not part of it
    const t = all.length || sel ? printTriangles(model(), sel ? { path: path(), sel } : { path: [], sel: all }) : { tris: [] };
    if (!t.tris.length) throw new Error(api.t('dravo.make.nothing', {}, 'There is no surface to export.'));
    return { P, ...t, mesh: closeTs(P.weld(P.meshFromTriangles(t.tris))) };
  }
  /** STEP: true faces from the recipes, flat faces for the rest, in one file. */
  async function step({ only } = {}) {
    const M = model(), exact = [], notes = [], plain = [], sel = new Set((sight(only) || []).map((s) => s.id)), ctx = here(), root = sel.size ? ctx : M.context([]), off = M.hiddenTags(), recipes = shelf();
    let engine = null, N = null;
    const flat = (d, m, name) => {
      for (const b of bodies(d, m, name)) plain.push(b);
    };
    const { faceTris } = await import('./model.js');
    const bodies = (d0, m0, name0) => {
      const out = [], go = (d, m, name) => {
        if (d.faces.size) { const mir = det3(m) < 0, at = (p) => apply(m, p).map((v) => v * MM), loops = d.mesh ? null : [...d.faces.values()].map((f) => ({ loops: f.loops.map((l) => { const q = l.map((v) => at(d.verts.get(v))); return mir ? q.reverse() : q; }) })); out.push({ name, faces: loops || [...d.faces.values()].flatMap((f) => faceTris(d, f).map((t) => { const q = t.map((v) => at(d.verts.get(v))); return { loops: [mir ? q.reverse() : q] }; })) }); }
        for (const i of d.insts.values()) if (!i.hidden && !off.has(i.tag) && i.tag !== REF_TAG) go(M.defs.get(i.def), mmul(m, i.m), i.name || M.defs.get(i.def).name || name);
      };
      go(d0, m0, name0);
      return out;
    };
    const visit = async (d, m, name, deep) => {
      const recipe = recipes[d.id] && rigid(m) ? recipeOf(d.id) : null;
      if (recipe) {
        try {
          if (!engine) { N = await import('./nurbs/index.js'); engine = (await import('./kernel/engine-nurbs.js')).createNurbsEngine(N, {}); }
          const r = exactShape(engine, recipe), rows = [0, 1, 2].flatMap((i) => [m[i], m[i + 4], m[i + 8], m[i + 12] * MM]);
          notes.push(...r.notes.map((x) => `${name}: ${x}`));
          for (const s of r.solids) exact.push(engine.transform(s.solid, [...rows, 0, 0, 0, 1], { require: 'surface', measure: false }).solid);
          return;
        } catch (e) { notes.push(`${name}: flat faces, because ${e?.message || e}`); flat(d, m, name); return; }
      }
      if (deep < 24 && [...d.insts.values()].some((i) => recipes[i.def])) {
        if (d.faces.size) plain.push(...bodies({ ...d, faces: d.faces, verts: d.verts, mesh: d.mesh, insts: new Map() }, m, name));
        for (const i of d.insts.values()) if (!i.hidden && !off.has(i.tag) && i.tag !== REF_TAG) await visit(M.defs.get(i.def), mmul(m, i.m), i.name || M.defs.get(i.def).name || name, deep + 1);
      } else flat(d, m, name);
    };
    if (sel.size) for (const id of sel) { const i = ctx.def.insts.get(id); await visit(M.defs.get(i.def), mmul(ctx.m, i.m), i.name || M.defs.get(i.def).name || 'part', 1); }
    else await visit(root.def, root.m, 'model', 0);
    if (!exact.length && !plain.length) throw new Error(api.t('dravo.make.nothing', {}, 'There is no surface to export.'));
    const texts = [];
    if (exact.length) texts.push(engine.toStep(exact, { name: fileName() }).text);
    if (plain.length) { const { facetedStep, shellsOf } = await import('./convert/faceted.js'); texts.push(facetedStep(shellsOf(plain), { name: fileName() })); }
    const { joinStep } = await import('./dravo/ai/step-join.js');
    return { text: joinStep(texts), exact: exact.length, flat: plain.length, notes };
  }
  const say = (r) => ({ exact_solids: r.exact, flat_faced_bodies: r.flat, ...(r.notes.length ? { notes: r.notes.slice(0, 8) } : {}), megabytes: r3(r.text.length / 1e6, 2) });
  api.onStop(dravo.io.exporter({ id: 'step', label: api.t('dravo.make.step', {}, 'STEP (exact faces)'), ext: 'step', icon: 'ti-box-model', run: async ({ only } = {}) => { const r = await step({ only }); return { data: r.text, name: fileName() + '.step', type: 'model/step', info: say(r) }; } }));
  // the base app's menu has its own STL and 3MF: these two are the AI's way to them
  api.onStop(dravo.io.exporter({ id: 'stl', label: 'STL', ext: 'stl', icon: 'ti-printer', menu: false, run: async ({ only } = {}) => { const r = await printed(only); return { data: r.P.stlBinary(r.mesh), name: fileName() + '.stl', type: 'model/stl', info: { triangles: r.mesh.indices.length / 3, unit: 'mm' } }; } }));
  api.onStop(dravo.io.exporter({ id: '3mf', label: '3MF', ext: '3mf', icon: 'ti-printer', menu: false, run: async ({ only } = {}) => {
    const r = await printed(only), parts = r.groupNames.length > 1 ? r.P.splitGroups(r.mesh, r.groupNames) : null;
    return { data: r.P.threeMF(r.mesh, { name: fileName(), app: 'Dravo', ...(parts?.length > 1 ? { objects: parts } : {}) }), name: fileName() + '.3mf', type: 'model/3mf', info: { triangles: r.mesh.indices.length / 3, parts: parts?.length || 1, unit: 'mm' } };
  } }));

  const RUN = {
    build_shape: build, check_model: check, place_reference: reference, make_material: material, make_lods: lods, settle_objects: settle,
    shape_recipe: ({ instance_id } = {}) => {
      const i = instOf(instance_id), known = i && shelf()[i.def], r = known && recipeOf(i.def);
      return !i ? fail(`No object ${instance_id} here.`) : r ? { ok: true, instance_id: Number(instance_id), recipe: r } : fail(known ? 'This object was changed by hand after build_shape made it: its recipe is no longer true. Build it anew, or edit it with the modelling tools.' : 'This object was not made with build_shape.');
    },
  };
  api.onStop(api.ai.prompt.add(MAKE_PROMPT, 12));
  for (const t of MAKE_TOOLS) api.onStop(api.ai.tools.register({ ...t, label: () => api.t(`dravo.ai.tool.${t.name}`, {}, t.name.replace(/_/g, ' ')), run: (i) => RUN[t.name](i || {}) }));
  api.provide({ build, check, recipe: (iid) => RUN.shape_recipe({ instance_id: iid }), step, paintHex });
}

if (typeof document !== 'undefined') dravo.feature({ id: 'ai-make', requires: ['core', 'ai-model'], activate: activateMake });
