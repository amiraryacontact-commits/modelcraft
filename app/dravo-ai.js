/* Dravo AI — Agentic Claude-powered 3D CAD Copilot & Live Geometry Executor.
 * Two kernel features (app/dravo/kernel.js): "ai-model" registers the modelling tools, "ai-chat" is the panel. The add-ons bring
 * their own tools and prompt parts (Dravo BIM's: app/dravo/addons/bim/ai.js; the core's: dravo-core.js, dravo-viewbar.js). One request is one undo step; the conversation is kept with the project; files can be attached. */
import { dravo } from './dravo/kernel.js';
import { ripple } from './dravo/loader.js';
import { foldSteps } from './addon-tools-mc.js';
import { MODEL_PROMPT, MODEL_TOOLS } from './dravo/ai/model-tools.js';
import { askedPaint, describePaint, editSelection, editWorn, findMaterials, paintSelection, paintUses, recast, namedPaint, startAt } from './dravo/materials.js';
import { ACCEPT, ATTACH_LIMITS, toBlock, turnForSaving, userTurn } from './dravo/ai/attachments.js';
import { sceneChange, startTurn, tellChange, withoutThinking } from './dravo/ai/history.js';
import { PLAN_TOOL } from './dravo/ai/make-tools.js';
import {
  addEdge,
  addPolygon,
  connected,
  copySel,
  divideEdges,
  eraseSel,
  faceArea,
  faceNormal,
  flipSel,
  followMe,
  hideSel,
  mergeCoplanar,
  ngonPts,
  offsetFace,
  paintFaces,
  pushPull,
  reverseFaces,
  selVerts,
  softenEdges,
  transformSel,
  unhideAll,
} from './model.js';
import {
  apply,
  bboxAdd,
  ident,
  dist,
  frame,
  mmul,
  neg,
  rotation,
  to2,
  translation,
} from './vec.js';

const r4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;
const r3v = (v) => [r4(v[0]), r4(v[1]), r4(v[2])];

/** What the model wears now, most used first. */
const usedMaterials = (mc) => [...paintUses(mc.model).values()].map((u) => ({ ...describePaint(u.paint), name: mc.host.paintName?.(u.paint) || '', faces: u.faces, groups: u.placed }));

function scaleMatrixXYZ(sx, sy, sz, about = [0, 0, 0]) {
  const S = [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1];
  return mmul(translation(about), mmul(S, translation(neg(about))));
}

function axisVector(axis) {
  if (Array.isArray(axis) && axis.length === 3) return axis.map(Number);
  if (axis === 'x') return [1, 0, 0];
  if (axis === 'y') return [0, 1, 0];
  return [0, 0, 1];
}

function describeFace(def, fid) {
  const f = def.faces.get(fid);
  if (!f) return null;
  const n = faceNormal(def, f);
  const fr = frame(n);
  const outer = f.loops[0].map((v) => def.verts.get(v)).filter(Boolean);
  if (!outer.length) return null;
  let cx = 0, cy = 0, cz = 0;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const p of outer) {
    cx += p[0]; cy += p[1]; cz += p[2];
    const [u, v] = to2(fr, p);
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const k = outer.length;
  return {
    id: fid,
    area: r4(faceArea(def, f)),
    center: r3v([cx / k, cy / k, cz / k]),
    normal: r3v(n),
    size: [r4(maxU - minU), r4(maxV - minV)],
    holes: Math.max(0, f.loops.length - 1),
    color: f.color || null,
  };
}

function selectionBounds(model, def, sel) {
  let bb = null;
  const vs = selVerts(def, sel);
  for (const vid of vs) {
    const p = def.verts.get(vid);
    if (p) bb = bboxAdd(bb, p);
  }
  for (const s of sel) {
    if (s.t !== 'i') continue;
    const inst = def.insts.get(s.id);
    if (!inst) continue;
    const subDef = model.defs.get(inst.def);
    if (subDef && subDef.verts.size) {
      for (const p of subDef.verts.values()) {
        bb = bboxAdd(bb, apply(inst.m, p));
      }
    } else {
      bb = bboxAdd(bb, apply(inst.m, [0, 0, 0]));
    }
  }
  if (!bb) return null;
  return {
    min: r3v(bb.min),
    max: r3v(bb.max),
    center: r3v([(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2, (bb.min[2] + bb.max[2]) / 2]),
    size: r3v([bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]]),
  };
}

/** Bounds of a definition's geometry under matrix m, nested groups included (an imported BIM building is a deep tree). */
function defBox(model, def, m, bb = null, depth = 0, visibleOnly = false) {
  for (const p of def.verts.values()) bb = bboxAdd(bb, m ? apply(m, p) : p);
  if (depth > 24) return bb;
  for (const inst of def.insts.values()) {
    if (visibleOnly && inst.hidden) continue;
    const sub = model.defs.get(inst.def);
    if (sub) bb = defBox(model, sub, m ? mmul(m, inst.m) : inst.m, bb, depth + 1, visibleOnly);
  }
  return bb;
}
const boxOut = (bb) => bb && ({
  min: r3v(bb.min),
  max: r3v(bb.max),
  size: r3v([bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]]),
});
/** What is seen: hidden groups (a sketch the BIM building replaced) left out. */
function sceneBounds(model, def) {
  return boxOut(defBox(model, def, null, null, 0, true));
}

function buildSceneContext(mc, { includeAllFaces = false, limit = 40 } = {}) {
  const def = mc.model.context(mc.host.path).def;
  const sel = mc.host.sel || [];
  const selFaces = sel.filter((s) => s.t === 'f').map((s) => describeFace(def, s.id)).filter(Boolean);
  const selEdges = sel.filter((s) => s.t === 'e').slice(0, 30).map((s) => {
    const e = def.edges.get(s.id);
    if (!e) return null;
    const a = def.verts.get(e.a), b = def.verts.get(e.b);
    return a && b ? { id: s.id, length: r4(dist(a, b)), start: r3v(a), end: r3v(b) } : null;
  }).filter(Boolean);
  const selInsts = sel.filter((s) => s.t === 'i').map((s) => {
    const inst = def.insts.get(s.id);
    if (!inst) return null;
    const subDef = mc.model.defs.get(inst.def);
    return { id: s.id, name: inst.name || subDef?.name || `Group ${s.id}`, defId: inst.def, ...(inst.color ? { color: inst.color } : {}) };
  }).filter(Boolean);

  const openGroup = [];
  { let d = mc.model.root; for (const iid of mc.host.path || []) { const inst = d?.insts.get(iid); d = inst && mc.model.defs.get(inst.def); openGroup.push({ id: iid, name: inst?.name || d?.name || '' }); } }
  const ctx = {
    units: mc.model.units,
    openGroup: openGroup.length ? { path: openGroup.map((g) => g.id), names: openGroup.map((g) => g.name), note: 'coordinates below are in this group\'s own space' } : null,
    activeTool: mc.tools.name,
    counts: { faces: def.faces.size, edges: def.edges.size, instances: def.insts.size },
    sceneBounds: sceneBounds(mc.model, def),
    selection: {
      total: sel.length,
      faces: selFaces,
      edges: selEdges,
      instances: selInsts,
      bounds: selectionBounds(mc.model, def, sel),
    },
  };

  if (def.insts.size > 0) {
    ctx.instances = [...def.insts.entries()].slice(0, 30).map(([id, inst]) => {
      const subDef = mc.model.defs.get(inst.def);
      const out = { id, name: inst.name || subDef?.name || `Group ${id}`, defId: inst.def, bounds: subDef ? boxOut(defBox(mc.model, subDef, inst.m)) : null };
      if (inst.hidden) out.hidden = true;
      return out;
    });
  }

  if (includeAllFaces || def.faces.size <= 12) {
    const maxF = Math.max(1, Math.min(100, Number(limit) || 40));
    ctx.faces = [...def.faces.keys()].slice(0, maxF).map((fid) => describeFace(def, fid)).filter(Boolean);
  }

  return ctx;
}

function createBoxInDef(def, x, y, z, w, d, h, matId) {
  const pts = [
    [x, y, z],
    [x + w, y, z],
    [x + w, y + d, z],
    [x, y + d, z],
  ];
  const beforeFaces = new Set(def.faces.keys());
  addPolygon(def, pts);
  const newFaces = [...def.faces.keys()].filter((fid) => !beforeFaces.has(fid));
  if (h !== 0 && newFaces.length > 0) {
    const fid = newFaces[0];
    const f = def.faces.get(fid);
    const nz = f ? faceNormal(def, f)[2] : 1;
    pushPull(def, fid, nz < 0 ? -h : h);
  }
  const createdFaces = [...def.faces.keys()].filter((fid) => !beforeFaces.has(fid));
  const paint = namedPaint(matId);
  if (paint && createdFaces.length) {
    paintFaces(def, createdFaces, paint);
  }
  return createdFaces;
}

function createCylinderInDef(def, x, y, z, r, h, segs = 32, matId) {
  const pts = ngonPts([x, y, z], [0, 0, 1], [1, 0, 0], Math.max(0.01, r), Math.max(3, Math.min(128, Math.round(segs))));
  const beforeFaces = new Set(def.faces.keys());
  const curveId = `circle:${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const eids = addPolygon(def, pts, { curve: curveId });
  for (const eid of eids) {
    const ed = def.edges.get(eid);
    if (ed) ed.curve = curveId;
  }
  const newFaces = [...def.faces.keys()].filter((fid) => !beforeFaces.has(fid));
  if (h !== 0 && newFaces.length > 0) {
    const fid = newFaces[0];
    const f = def.faces.get(fid);
    const nz = f ? faceNormal(def, f)[2] : 1;
    pushPull(def, fid, nz < 0 ? -h : h);
  }
  const createdFaces = [...def.faces.keys()].filter((fid) => !beforeFaces.has(fid));
  const paint = namedPaint(matId);
  if (paint && createdFaces.length) {
    paintFaces(def, createdFaces, paint);
  }
  return createdFaces;
}

function resolveTargetSelection(def, mc, includeConnected = false) {
  const sel = mc.host.sel || [];
  if (!sel.length) return [];
  return includeConnected ? connected(def, sel) : sel;
}

function setSelection(mc, sel) {
  if (typeof mc.host.setSel === 'function') {
    mc.host.setSel(sel);
  } else {
    mc.host.sel = sel;
  }
}

/** A tool result for the next request: long ones cut, so a whole project stays inside the request size. */
/** A tool's result as the API takes it: its text, and the pictures it brought (viewport_snapshot) as pictures. */
export function toolContent(result) {
  const { images, ...rest } = result && typeof result === 'object' ? result : { value: result };
  if (!Array.isArray(images) || !images.length) return clipJson(result);
  return [{ type: 'text', text: clipJson(rest) }, ...images.slice(0, 4).map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.media_type, data: i.data } }))];
}
const clipJson = (r, max = 14000) => { const j = JSON.stringify(r); return j.length > max ? j.slice(0, max) + '…(kəsildi)' : j; };


async function executeTool(mc, name, input = {}) {
  const ctx0 = mc.model.context(mc.host.path);
  const defId = ctx0.def.id;

  try {
    if (name === 'inspect_scene') {
      return {
        ok: true,
        scene: buildSceneContext(mc, {
          includeAllFaces: Boolean(input.include_all_faces),
          limit: input.limit || 40,
        }),
      };
    }

    if (name === 'offset_face') {
      const distance = Number(input.distance);
      if (!Number.isFinite(distance) || Math.abs(distance) < 1e-6) {
        return { ok: false, error: 'distance must be a non-zero number in meters.' };
      }
      const faceIds = Array.isArray(input.face_ids) && input.face_ids.length
        ? input.face_ids.map(Number)
        : (mc.host.sel || []).filter((s) => s.t === 'f').map((s) => s.id);
      if (!faceIds.length) {
        return { ok: false, error: 'No face selected and no face_ids provided. Select a face or call inspect_scene to find face IDs.' };
      }
      const results = [];
      const selectAfter = input.select_result !== false;
      const nextSel = [];
      mc.model.change(`Dravo AI: Offset (${r4(distance)}m)`, (m) => {
        const def = m.context(mc.host.path).def;
        for (const fid of faceIds) {
          if (!def.faces.has(fid)) {
            results.push({ sourceFaceId: fid, error: 'Face not found' });
            continue;
          }
          const before = new Set(def.faces.keys());
          const out = offsetFace(def, fid, distance);
          const newFaceIds = [...def.faces.keys()].filter((id) => !before.has(id));
          const innerFaceId = out?.face ?? (newFaceIds.length ? newFaceIds[0] : null);
          results.push({
            sourceFaceId: fid,
            innerFaceId,
            newFaceIds,
            innerFace: innerFaceId ? describeFace(def, innerFaceId) : null,
          });
          if (innerFaceId && def.faces.has(innerFaceId)) {
            nextSel.push({ t: 'f', id: innerFaceId });
          } else if (newFaceIds.length) {
            nextSel.push({ t: 'f', id: newFaceIds[0] });
          }
        }
      }, [defId]);
      if (selectAfter && nextSel.length) setSelection(mc, nextSel);
      mc.host.changed();
      return { ok: true, distance, results };
    }

    if (name === 'push_pull') {
      const distance = Number(input.distance);
      if (!Number.isFinite(distance) || Math.abs(distance) < 1e-6) {
        return { ok: false, error: 'distance must be a non-zero number in meters.' };
      }
      const faceIds = Array.isArray(input.face_ids) && input.face_ids.length
        ? input.face_ids.map(Number)
        : (mc.host.sel || []).filter((s) => s.t === 'f').map((s) => s.id);
      if (!faceIds.length) {
        return { ok: false, error: 'No face selected and no face_ids provided.' };
      }
      let createdFaceIds = [];
      const keptFaceIds = [];
      mc.model.change(`Dravo AI: Push/Pull (${r4(distance)}m)`, (m) => {
        const def = m.context(mc.host.path).def;
        const before = new Set(def.faces.keys());
        for (const fid of faceIds) {
          if (!def.faces.has(fid)) continue;
          pushPull(def, fid, distance);
          if (def.faces.has(fid)) keptFaceIds.push(fid);
        }
        createdFaceIds = [...def.faces.keys()].filter((id) => !before.has(id));
      }, [defId]);
      if (input.select_result !== false && keptFaceIds.length) {
        setSelection(mc, keptFaceIds.map((id) => ({ t: 'f', id })));
      }
      mc.host.changed();
      return { ok: true, distance, modifiedFaceIds: keptFaceIds, createdFaceIds };
    }

    if (name === 'move_selection') {
      const dx = Number(input.dx) || 0;
      const dy = Number(input.dy) || 0;
      const dz = Number(input.dz) || 0;
      const copy = Boolean(input.copy);
      const count = copy ? Math.max(1, Math.min(50, Math.round(Number(input.count) || 1))) : 1;
      const incConn = Boolean(input.include_connected);
      if (!mc.host.sel?.length) return { ok: false, error: 'Nothing selected to move.' };
      let finalSel = mc.host.sel;
      mc.model.change(copy ? `Dravo AI: Copy x${count}` : 'Dravo AI: Move', (m) => {
        const def = m.context(mc.host.path).def;
        const base = resolveTargetSelection(def, mc, incConn);
        if (!copy) {
          transformSel(def, base, translation([dx, dy, dz]));
          finalSel = base;
        } else {
          let last = base;
          for (let i = 1; i <= count; i++) {
            const cp = copySel(def, base);
            transformSel(def, cp, translation([dx * i, dy * i, dz * i]));
            last = cp;
          }
          finalSel = last;
        }
      }, [defId]);
      setSelection(mc, finalSel);
      mc.host.changed();
      return { ok: true, dx, dy, dz, copy, count };
    }

    if (name === 'rotate_selection') {
      const degrees = Number(input.degrees);
      if (!Number.isFinite(degrees)) return { ok: false, error: 'degrees is required.' };
      if (!mc.host.sel?.length) return { ok: false, error: 'Nothing selected to rotate.' };
      const axis = axisVector(input.axis || 'z');
      const copy = Boolean(input.copy);
      const count = copy ? Math.max(1, Math.min(50, Math.round(Number(input.count) || 1))) : 1;
      const incConn = Boolean(input.include_connected);
      let finalSel = mc.host.sel;
      let usedCenter = null;
      mc.model.change(copy ? `Dravo AI: Radial Array x${count}` : `Dravo AI: Rotate ${degrees}°`, (m) => {
        const def = m.context(mc.host.path).def;
        const base = resolveTargetSelection(def, mc, incConn);
        const bb = selectionBounds(m, def, base);
        usedCenter = Array.isArray(input.center) && input.center.length === 3
          ? input.center.map(Number)
          : (bb ? bb.center : [0, 0, 0]);
        const rad = (degrees * Math.PI) / 180;
        if (!copy) {
          transformSel(def, base, rotation(axis, rad, usedCenter));
          finalSel = base;
        } else {
          let last = base;
          for (let i = 1; i <= count; i++) {
            const cp = copySel(def, base);
            transformSel(def, cp, rotation(axis, rad * i, usedCenter));
            last = cp;
          }
          finalSel = last;
        }
      }, [defId]);
      setSelection(mc, finalSel);
      mc.host.changed();
      return { ok: true, degrees, axis: input.axis || 'z', center: usedCenter, copy, count };
    }

    if (name === 'scale_selection') {
      if (!mc.host.sel?.length) return { ok: false, error: 'Nothing selected to scale.' };
      const f = Number.isFinite(Number(input.factor)) ? Number(input.factor) : 1;
      const sx = Number.isFinite(Number(input.sx)) ? Number(input.sx) : f;
      const sy = Number.isFinite(Number(input.sy)) ? Number(input.sy) : f;
      const sz = Number.isFinite(Number(input.sz)) ? Number(input.sz) : f;
      if (Math.abs(sx) < 1e-4 || Math.abs(sy) < 1e-4 || Math.abs(sz) < 1e-4) {
        return { ok: false, error: 'Scale factors must be non-zero.' };
      }
      const incConn = Boolean(input.include_connected);
      let usedCenter = null;
      mc.model.change('Dravo AI: Scale', (m) => {
        const def = m.context(mc.host.path).def;
        const base = resolveTargetSelection(def, mc, incConn);
        const bb = selectionBounds(m, def, base);
        usedCenter = Array.isArray(input.center) && input.center.length === 3
          ? input.center.map(Number)
          : (bb ? bb.center : [0, 0, 0]);
        transformSel(def, base, scaleMatrixXYZ(sx, sy, sz, usedCenter));
      }, [defId]);
      mc.host.changed();
      return { ok: true, sx, sy, sz, center: usedCenter };
    }

    if (name === 'mirror_selection') {
      if (!mc.host.sel?.length) return { ok: false, error: 'Nothing selected to mirror.' };
      const axis = axisVector(input.axis || 'x');
      const copy = Boolean(input.copy);
      const incConn = Boolean(input.include_connected);
      let finalSel = mc.host.sel;
      mc.model.change(copy ? 'Dravo AI: Mirror Copy' : 'Dravo AI: Mirror', (m) => {
        const def = m.context(mc.host.path).def;
        const base = resolveTargetSelection(def, mc, incConn);
        const bb = selectionBounds(m, def, base);
        const center = Array.isArray(input.center) && input.center.length === 3
          ? input.center.map(Number)
          : (bb ? bb.center : [0, 0, 0]);
        finalSel = flipSel(def, base, center, axis, copy);
      }, [defId]);
      setSelection(mc, finalSel);
      mc.host.changed();
      return { ok: true, axis: input.axis || 'x', copy };
    }

    if (name === 'delete_selection') {
      const explicit = [];
      if (Array.isArray(input.face_ids)) for (const id of input.face_ids) explicit.push({ t: 'f', id: Number(id) });
      if (Array.isArray(input.edge_ids)) for (const id of input.edge_ids) explicit.push({ t: 'e', id: Number(id) });
      if (Array.isArray(input.instance_ids)) for (const id of input.instance_ids) explicit.push({ t: 'i', id: Number(id) });
      const target = explicit.length ? explicit : (mc.host.sel || []);
      if (!target.length) return { ok: false, error: 'Nothing selected or specified to delete.' };
      mc.model.change('Dravo AI: Delete', (m) => {
        const def = m.context(mc.host.path).def;
        eraseSel(def, target);
      }, [defId]);
      if (!explicit.length) setSelection(mc, []);
      mc.host.changed();
      return { ok: true, deletedCount: target.length };
    }

    if (name === 'paint_faces') {
      const def = mc.model.context(mc.host.path).def, ids = (a, t, of) => a.map(Number).filter((id) => of.has(id)).map((id) => ({ t, id }));
      const given = [...(Array.isArray(input.face_ids) ? ids(input.face_ids, 'f', def.faces) : []), ...(Array.isArray(input.instance_ids) ? ids(input.instance_ids, 'i', def.insts) : [])];
      const target = input.all ? ids([...def.faces.keys()], 'f', def.faces) : given.length || input.face_ids?.length || input.instance_ids?.length ? given : (mc.host.sel || []).filter((s) => s.t === 'f' || s.t === 'i');
      if (!target.length) return { ok: false, error: 'No faces or groups found to paint: select them, or give face_ids or instance_ids.' };
      const count = (t) => target.filter((s) => s.t === t).length;
      const kept = (n) => (n ? { facesKeepingTheirOwnPaint: n, note: 'Faces of nested groups or shared components inside keep their own paint: open the group and paint them, or use replace_material.' } : {});
      if (!input.material) {
        askedPaint(input, null);   // a wrong number or color is said before anything changes
        const start = ['corner', 'centre'].includes(input.start) ? input.start : null;
        const r = editWorn(mc.model, 'Dravo AI: Pattern', mc.host.path, target, (p) => askedPaint(input, p));
        let moved = 0;
        if (start) moved = editSelection(mc.model, 'Dravo AI: Pattern', mc.host.path, target, (p, { def: d, face }) => (p && face ? startAt(d, face, p, start) : undefined));
        if (!r.n && !moved) return { ok: false, error: 'Nothing changed: these faces wear no pattern (a plain color or nothing), or it is already so. Give a material, or see list_materials with used: true.', ...kept(r.kept) };
        mc.host.changed();
        return { ok: true, changed: Math.max(r.n, moved), ...kept(r.kept) };
      }
      const paint = askedPaint(input);
      const r = paintSelection(mc.model, 'Dravo AI: Paint', mc.host.path, target, paint, { start: input.start === 'corner' || input.start === 'centre' ? input.start : null });
      mc.host.changed();
      return { ok: true, ...(paint ? describePaint(paint) : { material: 'default' }), paintedCount: count('f') + count('i'), ...(r.groups ? { groups: r.groups } : {}), ...kept(r.kept) };
    }

    if (name === 'replace_material') {
      const ask = { ...input, material: input.to };
      if (!input.to && !['angle', 'width', 'height', 'color', 'second_color'].some((k) => input[k] !== undefined)) return { ok: false, error: 'Say what to put instead (to), or what to change (angle, width, height, color, second_color).' };
      const r = recast(mc.model, 'Dravo AI: Replace material', input.from, ask);
      if (!r.n) return { ok: false, error: `The model does not wear "${input.from}", or it is already so.`, used: usedMaterials(mc).slice(0, 40) };
      mc.host.changed();
      return { ok: true, changed: r.n, looks: r.looks.slice(0, 20).map(([a, b]) => ({ from: describePaint(a), to: b ? describePaint(b) : { material: 'default' } })) };
    }

    if (name === 'list_materials') {
      if (input.used) return { ok: true, used: usedMaterials(mc).slice(0, 80) };
      const all = findMaterials(input, mc.host.paintName);
      return { ok: true, total: all.length, materials: all.slice(0, 60), ...(all.length > 60 ? { note: 'Only the first 60: narrow by query or category.' } : {}) };
    }

    if (name === 'select_entities') {
      const def = mc.model.context(mc.host.path).def;
      const mode = input.mode;
      let next = [];
      if (mode === 'none') {
        next = [];
      } else if (mode === 'all') {
        for (const id of def.faces.keys()) next.push({ t: 'f', id });
        for (const id of def.edges.keys()) next.push({ t: 'e', id });
        for (const id of def.insts.keys()) next.push({ t: 'i', id });
      } else if (mode === 'face_ids') {
        next = (input.face_ids || []).map(Number).filter((id) => def.faces.has(id)).map((id) => ({ t: 'f', id }));
      } else if (mode === 'top_faces') {
        for (const [id, f] of def.faces) {
          if (faceNormal(def, f)[2] > 0.9) next.push({ t: 'f', id });
        }
      } else if (mode === 'largest_face') {
        let bestId = null, bestA = -1;
        for (const [id, f] of def.faces) {
          const a = faceArea(def, f);
          if (a > bestA) { bestA = a; bestId = id; }
        }
        if (bestId !== null) next = [{ t: 'f', id: bestId }];
      } else if (mode === 'connected') {
        next = connected(def, mc.host.sel || []);
      }
      setSelection(mc, next);
      return { ok: true, mode, selectedCount: next.length, faceIds: next.filter((s) => s.t === 'f').map((s) => s.id) };
    }

    if (name === 'create_box') {
      const x = Number(input.x) || 0;
      const y = Number(input.y) || 0;
      const z = Number(input.z) || 0;
      const w = Math.max(0.01, Number(input.w) || 1);
      const d = Math.max(0.01, Number(input.d) || 1);
      const h = Number(input.h) || 0;
      let createdFaces = [];
      let topFaceId = null;
      mc.model.change('Dravo AI: Box', (m) => {
        const def = m.context(mc.host.path).def;
        createdFaces = createBoxInDef(def, x, y, z, w, d, h, input.material);
        for (const fid of createdFaces) {
          const f = def.faces.get(fid);
          if (f && faceNormal(def, f)[2] > 0.9) topFaceId = fid;
        }
      }, [defId]);
      mc.host.changed();
      return { ok: true, createdFaceIds: createdFaces, topFaceId };
    }

    if (name === 'create_cylinder') {
      const x = Number(input.x) || 0;
      const y = Number(input.y) || 0;
      const z = Number(input.z) || 0;
      const r = Math.max(0.01, Number(input.r) || 0.4);
      const h = input.h !== undefined ? Number(input.h) : 2.8;
      const segs = Number(input.segments) || 32;
      let createdFaces = [];
      mc.model.change('Dravo AI: Cylinder', (m) => {
        const def = m.context(mc.host.path).def;
        createdFaces = createCylinderInDef(def, x, y, z, r, h, segs, input.material);
      }, [defId]);
      mc.host.changed();
      return { ok: true, createdFaceIds: createdFaces };
    }

    if (name === 'create_polygon') {
      const pts = Array.isArray(input.points) ? input.points.map((p) => p.map(Number)) : [];
      if (pts.length < 3) return { ok: false, error: 'At least 3 points are required.' };
      const extrude = Number(input.extrude) || 0;
      let createdFaces = [];
      mc.model.change('Dravo AI: Polygon', (m) => {
        const def = m.context(mc.host.path).def;
        const before = new Set(def.faces.keys());
        addPolygon(def, pts);
        const newFaces = [...def.faces.keys()].filter((fid) => !before.has(fid));
        if (extrude !== 0 && newFaces.length) {
          pushPull(def, newFaces[0], extrude);
        }
        createdFaces = [...def.faces.keys()].filter((fid) => !before.has(fid));
        const paint = namedPaint(input.material);
        if (paint && createdFaces.length) paintFaces(def, createdFaces, paint);
      }, [defId]);
      mc.host.changed();
      return { ok: true, createdFaceIds: createdFaces };
    }

    if (name === 'add_edge') {
      const a = Array.isArray(input.start) ? input.start.map(Number) : null;
      const b = Array.isArray(input.end) ? input.end.map(Number) : null;
      if (!a || !b || a.length !== 3 || b.length !== 3) return { ok: false, error: 'start and end [x,y,z] are required.' };
      let newFaces = [];
      mc.model.change('Dravo AI: Line', (m) => {
        const def = m.context(mc.host.path).def;
        const before = new Set(def.faces.keys());
        addEdge(def, a, b);
        newFaces = [...def.faces.keys()].filter((fid) => !before.has(fid));
      }, [defId]);
      mc.host.changed();
      return { ok: true, newFaceIds: newFaces };
    }

    if (name === 'create_architecture') {
      const kind = input.kind;
      const x = Number(input.x) || 0;
      const y = Number(input.y) || 0;
      const z = Number(input.z) || 0;
      mc.model.change(`Dravo AI: ${kind}`, (m) => {
        const def = m.context(mc.host.path).def;
        if (kind === 'room') {
          const w = Math.max(1, Number(input.w) || 5);
          const d = Math.max(1, Number(input.d) || 4);
          const h = Math.max(1, Number(input.h) || 2.9);
          const t = Math.max(0.08, Number(input.wallThickness) || 0.2);
          createBoxInDef(def, x, y, z, w, d, 0.15, 'dravo-oak-parquet');
          createBoxInDef(def, x, y + d - t, z + 0.15, w, t, h, 'dravo-plaster-white');
          createBoxInDef(def, x, y, z + 0.15, t, d - t, h, 'dravo-plaster-white');
          createBoxInDef(def, x + w - 0.08, y, z + 0.15, 0.08, d - t, h, 'dravo-glass-clear');
        } else if (kind === 'table') {
          const w = Math.max(0.4, Number(input.w) || 1.8);
          const d = Math.max(0.4, Number(input.d) || 0.9);
          const h = Math.max(0.3, Number(input.h) || 0.75);
          const topT = 0.05;
          const legH = Math.max(0.1, h - topT);
          const legS = 0.06;
          const pad = 0.08;
          createBoxInDef(def, x, y, z + legH, w, d, topT, 'dravo-oak-parquet');
          createBoxInDef(def, x + pad, y + pad, z, legS, legS, legH, 'dravo-alu-9005');
          createBoxInDef(def, x + w - pad - legS, y + pad, z, legS, legS, legH, 'dravo-alu-9005');
          createBoxInDef(def, x + pad, y + d - pad - legS, z, legS, legS, legH, 'dravo-alu-9005');
          createBoxInDef(def, x + w - pad - legS, y + d - pad - legS, z, legS, legS, legH, 'dravo-alu-9005');
        } else if (kind === 'stairs') {
          const steps = Math.max(2, Math.min(40, Math.round(Number(input.steps) || 10)));
          const sw = Math.max(0.4, Number(input.w) || 1.2);
          const sd = Math.max(0.15, Number(input.stepDepth) || 0.28);
          const sh = Math.max(0.1, Number(input.stepHeight) || 0.18);
          for (let i = 0; i < steps; i++) {
            createBoxInDef(def, x, y + i * sd, z, sw, sd, (i + 1) * sh, 'dravo-concrete-exp');
          }
        }
      }, [defId]);
      mc.host.changed();
      return { ok: true, kind };
    }

    if (name === 'modify_geometry') {
      const op = input.op;
      const sel = mc.host.sel || [];
      let info = { ok: true, op };
      mc.model.change(`Dravo AI: ${op}`, (m) => {
        const def = m.context(mc.host.path).def;
        if (op === 'reverse_faces') {
          const fids = sel.filter((s) => s.t === 'f').map((s) => s.id);
          if (!fids.length) throw new Error('No faces selected.');
          reverseFaces(def, fids);
          info.count = fids.length;
        } else if (op === 'divide_edges') {
          const eids = sel.filter((s) => s.t === 'e').map((s) => s.id);
          if (!eids.length) throw new Error('No edges selected.');
          const n = Math.max(2, Math.min(100, Math.round(Number(input.count) || 2)));
          divideEdges(def, eids, n);
          info.count = eids.length;
          info.segments = n;
        } else if (op === 'follow_me') {
          const fid = input.face_id !== undefined ? Number(input.face_id) : sel.find((s) => s.t === 'f')?.id;
          const pathEids = Array.isArray(input.path_edge_ids) && input.path_edge_ids.length
            ? input.path_edge_ids.map(Number)
            : sel.filter((s) => s.t === 'e').map((s) => s.id);
          if (fid === undefined || !pathEids.length) throw new Error('follow_me requires a profile face and path edges.');
          followMe(def, fid, pathEids);
        } else if (op === 'merge_coplanar') {
          const eids = sel.filter((s) => s.t === 'e').map((s) => s.id);
          mergeCoplanar(def, eids.length ? eids : [...def.edges.keys()]);
        } else if (op === 'soften_edges') {
          const eids = sel.filter((s) => s.t === 'e').map((s) => s.id);
          if (!eids.length) throw new Error('No edges selected.');
          softenEdges(def, eids, Number(input.angle_deg) || 30);
        } else if (op === 'group_selection') {
          if (!sel.length) throw new Error('Nothing selected to group.');
          const iid = m.makeGroup(def, sel, 'group', input.name || undefined);
          info.instanceId = iid;
          setSelection(mc, [{ t: 'i', id: iid }]);
        } else if (op === 'explode_selection') {
          const iids = sel.filter((s) => s.t === 'i').map((s) => s.id);
          if (!iids.length) throw new Error('No group/component selected to explode.');
          for (const iid of iids) m.explode(def, iid);
          setSelection(mc, []);
        } else if (op === 'hide_selection') {
          if (!sel.length) throw new Error('Nothing selected to hide.');
          hideSel(def, sel, true);
          setSelection(mc, []);
        } else if (op === 'unhide_all') {
          info.unhidden = unhideAll(m);
        } else {
          throw new Error(`Unknown geometry op: ${op}`);
        }
      }, [defId]);
      mc.host.changed();
      return info;
    }

    if (name === 'find_objects') {
      const m = mc.model;
      const q = String(input.name || '').trim().toLocaleLowerCase();
      const within = Array.isArray(input.within) ? input.within.map(Number) : [];
      let d = m.root, M = ident();
      for (const iid of within) {
        const inst = d.insts.get(iid);
        if (!inst) return { ok: false, error: `No instance ${iid} on that path.` };
        M = mmul(M, inst.m);
        d = m.defs.get(inst.def);
      }
      const maxDepth = Math.max(1, Math.min(32, Math.round(Number(input.depth) || 6)));
      const limit = Math.max(1, Math.min(200, Math.round(Number(input.limit) || 60)));
      const found = [];
      let total = 0;
      const walk = (def, mat, path, depth) => {
        for (const [iid, inst] of def.insts) {
          if (inst.hidden && !input.include_hidden) continue;
          const sub = m.defs.get(inst.def);
          if (!sub) continue;
          const p = [...path, iid], wm = mmul(mat, inst.m), nm = inst.name || sub.name || '';
          if (!q || nm.toLocaleLowerCase().includes(q)) {
            total++;
            if (found.length < limit) found.push({ path: p, name: nm, kind: sub.kind, parts: sub.insts.size, faces: sub.faces.size, bounds: boxOut(defBox(m, sub, wm)), ...(inst.hidden ? { hidden: true } : {}) });
          }
          if (depth < maxDepth) walk(sub, wm, p, depth + 1);
        }
      };
      walk(d, M, within, 1);
      return { ok: true, total, shown: found.length, objects: found, note: 'bounds are world coordinates (meters, Z up)' };
    }

    if (name === 'select_objects') {
      const m = mc.model;
      const paths = (Array.isArray(input.paths) ? input.paths : []).filter((p) => Array.isArray(p) && p.length).map((p) => p.map(Number));
      if (!paths.length) return { ok: false, error: 'paths is required: [[id, …], …] from find_objects.' };
      const parent = paths[0].slice(0, -1);
      if (paths.some((p) => p.slice(0, -1).join('/') !== parent.join('/'))) return { ok: false, error: 'All paths must be in the same group; select them in separate calls.' };
      const ctx = m.context(parent);
      if (!ctx) return { ok: false, error: 'That group does not exist.' };
      const missing = paths.filter((p) => !ctx.def.insts.has(p[p.length - 1]));
      if (missing.length) return { ok: false, error: `Not found: ${missing.map((p) => p.join('/')).join(', ')}` };
      const open = (path) => {
        if (!path.length) { while (mc.host.path.length) mc.host.closeContext(); return true; }
        mc.host.openContext(path);
        return mc.host.path.join('/') === path.join('/');
      };
      if (input.edit_inside && paths.length === 1) {
        if (!open(paths[0])) return { ok: false, error: 'That part cannot be opened here (locked, or a mesh, curve or stacked group).' };
        setSelection(mc, []);
        mc.host.changed();
        const inside = m.context(paths[0]).def;
        return { ok: true, editing: inside.name, path: paths[0], faces: inside.faces.size, edges: inside.edges.size, next: 'call inspect_scene (include_all_faces) for face IDs; coordinates are this group\'s own' };
      }
      if (parent.length && !open(parent)) return { ok: false, error: 'That group cannot be opened here (locked, or a mesh, curve or stacked group).' };
      if (!parent.length) open([]);
      setSelection(mc, paths.map((p) => ({ t: 'i', id: p[p.length - 1] })));
      mc.host.changed();
      return { ok: true, openGroup: parent, selected: paths.map((p) => ctx.def.insts.get(p[p.length - 1])?.name || m.defs.get(ctx.def.insts.get(p[p.length - 1])?.def)?.name || String(p[p.length - 1])) };
    }

    if (name === 'close_group') {
      if (!mc.host.path.length) return { ok: true, openGroup: [] };
      if (input.to_top) while (mc.host.path.length) mc.host.closeContext();
      else mc.host.closeContext();
      mc.host.changed();
      return { ok: true, openGroup: [...mc.host.path] };
    }

    if (name === 'app_command') {
      const cmd = input.command;
      // the shared core's tools (dravo.tools: the page's own commands), the page's buttons where it is not there
      const T = dravo.tools;
      const press = async (act) => { if (T) return T.run(act); const b = document.querySelector(`[data-act="${act}"]`); if (b && !b.disabled) b.click(); };
      if (cmd === 'undo' || cmd === 'redo') {
        if (T || document.querySelector(`[data-act="${cmd}"]:not(:disabled)`)) await press(cmd);
        else { mc.model[cmd](); setSelection(mc, []); mc.host.changed(); }
        return { ok: true, command: cmd };
      }
      if (cmd === 'zoom_extents') {
        if (dravo.scene) dravo.scene.fit(); else await press('extents');
        return { ok: true, command: 'zoom_extents' };
      }
      if (cmd === 'clear_scene') {
        await press('new');   // asks about unsaved changes itself
        const left = mc.model.root?.faces?.size || mc.model.root?.insts?.size;
        return left ? { ok: false, declined: true, error: 'The user kept the model.' } : { ok: true, command: 'clear_scene' };
      }
      if (cmd === 'set_units' && input.units) {
        const sel = document.querySelector('[data-units]');
        if (sel) { sel.value = input.units; sel.dispatchEvent(new Event('change')); }
        return { ok: true, command: 'set_units', units: input.units };
      }
      if (cmd === 'set_theme' && input.theme) {
        const space = input.theme === 'dark' ? 'model' : 'paper';
        // the header's theme switch: it stores the choice and tells the page (cc-space-change), so every panel follows
        if (document.documentElement.getAttribute('data-space') !== space) {
          const b = document.querySelector('[data-dv-theme]');
          if (b) b.click();
          else {
            document.documentElement.setAttribute('data-space', space);
            try { localStorage.setItem('cc-space', space); } catch {}
            window.dispatchEvent(new CustomEvent('cc-space-change', { detail: { space } }));
          }
        }
        return { ok: true, command: 'set_theme', theme: input.theme };
      }
      if (cmd === 'switch_tool' && input.tool) {
        if (dravo.tools) dravo.tools.use(input.tool); else mc.tools.set(input.tool);
        return { ok: true, command: 'switch_tool', tool: input.tool };
      }
      return { ok: false, error: `Unknown or incomplete app_command: ${cmd}` };
    }

    return { ok: false, error: `Unknown tool: ${name}` };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

// ---- the AI's tools, owned by the features that run them (the kernel sends the active ones; the server only checks them) ----
const READ_TOOLS = new Set(['inspect_scene', 'select_entities', 'find_objects', 'list_materials']);

dravo.feature({
  id: 'ai-model',
  activate(api) {
    const off = [api.ai.prompt.add(MODEL_PROMPT, 10)];
    for (const s of MODEL_TOOLS) {
      off.push(api.ai.tools.register({
        ...s,
        group: READ_TOOLS.has(s.name) ? 'read' : 'edit',
        ...(s.name === 'app_command' ? { safety: (i) => (i?.command === 'clear_scene' ? 'destructive' : 'edit'), asks: true } : {}),
        label: () => api.t(`dravo.ai.tool.${s.name}`, {}, s.name.replace(/_/g, ' ')),
        // what the schema requires must be there: a wrong or missing name is an error the AI can correct, not a guess (a 1 m box)
        run: (input) => {
          const miss = (s.input_schema?.required || []).filter((k) => input?.[k] === undefined || input[k] === null || input[k] === '');
          return miss.length ? { ok: false, error: `${s.name}: missing ${miss.join(', ')} (the tool takes: ${Object.keys(s.input_schema?.properties || {}).join(', ')})` } : executeTool(api.mc, s.name, input || {});
        },
      }));
    }
    return () => off.forEach((f) => f());
  },
});


/** Claude's reply with its light Markdown shown (**bold**, \`code\`, # headings): built as nodes, never as HTML. */
function richText(el, text) {
  el.replaceChildren();
  for (const line of String(text).split('\n')) {
    if (el.childNodes.length) el.append('\n');
    const h = /^#{1,4}\s+(.*)$/.exec(line);
    const parts = (h ? h[1] : line).split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/);
    const holder = h ? Object.assign(document.createElement('strong'), {}) : el;
    for (const p of parts) {
      if (!p) continue;
      if (p.startsWith('**') && p.endsWith('**') && p.length > 4) holder.append(Object.assign(document.createElement('strong'), { textContent: p.slice(2, -2) }));
      else if (p.startsWith('`') && p.endsWith('`') && p.length > 2) holder.append(Object.assign(document.createElement('code'), { textContent: p.slice(1, -1) }));
      else holder.append(p);
    }
    if (h) el.append(holder);
  }
}

// ---- the chat ----
const CHAT_KEEP = 200;       // messages kept with the project
const SEND_KEEP = 12;        // earlier messages sent with a new request
const PLAN_TURNS = 60;       // the same with a plan the user sees (work_plan)
const MAX_TURNS = 24;        // a whole project (sketch, BIM, the architect, sheets, cost, package, render) takes many steps
const fmtK = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n));
const fmtBytes = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

dravo.feature({
  id: 'ai-chat',
  activate(api) {
    const mc = api.mc;
    const main = document.querySelector('main.mc');
    const T = (k, vars, fb) => api.t(`dravo.ai.${k}`, vars, fb);

    const drawer = document.createElement('div');
    drawer.className = 'sg-ai-drawer';
    drawer.hidden = true;
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-label', 'Dravo AI');
    drawer.innerHTML = `
      <div class="sg-ai-head">
        <div class="sg-ai-head-title">
          <i class="ti ti-sparkles" aria-hidden="true"></i>
          <span>Dravo AI</span>
          <span class="sg-ai-model-tag">Claude</span>
        </div>
        <div class="sg-ai-head-actions">
          <button type="button" class="sg-fm-close" data-ai-clear><i class="ti ti-trash" aria-hidden="true"></i></button>
          <button type="button" class="sg-fm-close" data-ai-close><i class="ti ti-x" aria-hidden="true"></i></button>
        </div>
      </div>
      <div class="sg-ai-messages" data-ai-msgs aria-live="polite"></div>
      <div class="sg-ai-chips" data-ai-chips></div>
      <div class="sg-ai-files" data-ai-files hidden></div>
      <form class="sg-ai-form" data-ai-form>
        <button type="button" class="sg-ai-attach" data-ai-attach><i class="ti ti-paperclip" aria-hidden="true"></i></button>
        <input type="file" data-ai-file multiple hidden accept="${ACCEPT}" />
        <input type="text" data-ai-input autocomplete="off" />
        <button type="submit" class="sg-fm-primary" data-ai-send><i class="ti ti-send" aria-hidden="true"></i></button>
        <button type="button" class="sg-ai-stop" data-ai-stop hidden><i class="ti ti-player-stop-filled" aria-hidden="true"></i></button>
      </form>
      <div class="sg-ai-drop" data-ai-drop hidden></div>`;
    main.appendChild(drawer);

    const $ = (sel) => drawer.querySelector(sel);
    const msgsEl = $('[data-ai-msgs]'), formEl = $('[data-ai-form]'), inputEl = $('[data-ai-input]');
    const sendBtn = $('[data-ai-send]'), stopBtn = $('[data-ai-stop]'), fileEl = $('[data-ai-file]'), filesEl = $('[data-ai-files]');
    $('[data-ai-close]').title = T('close', {}, 'Close (Esc)');
    $('[data-ai-clear]').title = T('clear', {}, 'New conversation');
    $('[data-ai-attach]').title = T('attach', {}, 'Attach files: image, PDF, text');
    stopBtn.title = T('stop', {}, 'Stop');
    inputEl.placeholder = T('placeholder', {}, 'Ask, or describe what to build…');
    $('[data-ai-drop]').textContent = T('drop', {}, 'Drop files here');
    for (const [k, fb] of [['chip.offset', 'Offset the selected face 30 mm'], ['chip.room', 'Make a 5 x 4 x 2.9 m room'], ['chip.house', 'Two-storey house 12 x 10 m, 3 bedrooms, with drawings and estimate'], ['chip.plan', 'Model this plan']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = T(k + '.label', {}, fb);
      b.dataset.prompt = T(k, {}, fb);
      b.addEventListener('click', () => sendPrompt(b.dataset.prompt));
      $('[data-ai-chips]').appendChild(b);
    }

    // ---- the conversation: shown, sent, and kept with the project (model.ext["ai-chat"], outside undo) ----
    let log = [];        // [{ role, text, meta?, files?, at }]  what the project keeps
    let wire = [];       // the API's messages for the next request (files included while this page is open)
    let pending = [];    // files waiting for the next prompt
    let run = null;      // { ctrl, turn, plan } while a request runs
    const named = new WeakMap();   // a sent picture's block → its file name

    const bubble = (role, text, meta = '', files = []) => {
      const d = document.createElement('div');
      d.className = `sg-ai-msg ${role === 'user' ? 'is-user' : 'is-bot'}`;
      if (files.length) {
        const fl = document.createElement('div');
        fl.className = 'sg-ai-msg-files';
        for (const f of files) {
          const c = document.createElement('span');
          c.innerHTML = `<i class="ti ${f.kind === 'image' ? 'ti-photo' : f.kind === 'pdf' ? 'ti-file-type-pdf' : 'ti-file-text'}" aria-hidden="true"></i>`;
          c.append(' ' + f.name);
          fl.appendChild(c);
        }
        d.appendChild(fl);
      }
      const body = document.createElement('div');
      body.className = 'sg-ai-msg-text';
      if (role === 'user') body.textContent = text; else richText(body, text);
      d.appendChild(body);
      if (meta) {
        const m = document.createElement('div');
        m.className = 'sg-ai-meta';
        m.textContent = meta;
        d.appendChild(m);
      }
      msgsEl.appendChild(d);
      msgsEl.scrollTop = msgsEl.scrollHeight;
      return d;
    };
    /** The steps of a longer task, as Dravo AI keeps them (work_plan). */
    const PLAN_ICON = { todo: 'ti-circle', doing: 'ti-loader-2', done: 'ti-circle-check-filled', failed: 'ti-alert-circle-filled' };
    function planList(steps) {
      const ol = document.createElement('ol');
      ol.className = 'sg-ai-plan';
      for (const s of steps.slice(0, 30)) {
        const li = document.createElement('li'), st = PLAN_ICON[s.state] ? s.state : 'todo';
        li.className = 'is-' + st;
        li.innerHTML = `<i class="ti ${PLAN_ICON[st]}" aria-hidden="true"></i>`;
        li.append(String(s.text || '').slice(0, 200));
        li.setAttribute('aria-label', `${li.textContent}: ${T('plan.' + st, {}, st)}`);
        ol.append(li);
      }
      return ol;
    }
    api.onStop(api.ai.tools.register({ ...PLAN_TOOL, label: () => T('tool.work_plan', {}, 'Plan'), run: ({ steps } = {}) => {
      if (!run) return { ok: false, error: 'No task is running.' };
      if (!Array.isArray(steps) || !steps.length) return { ok: false, error: 'steps: [{ text, state }]' };
      run.plan = steps.slice(0, 30).map((s) => ({ text: String(s?.text || '').slice(0, 200), state: PLAN_ICON[s?.state] ? s.state : 'todo' }));
      run.showPlan?.(run.plan);
      return { ok: true, done: run.plan.filter((s) => s.state === 'done').length, of: run.plan.length };
    } }));
    /** The pictures of this conversation Claude can see now, in order (place_reference, make_material). */
    const pictures = () => (run?.turn?.() || wire).filter((m) => m.role === 'user' && Array.isArray(m.content)).flatMap((m) => m.content).filter((b) => b.type === 'image').map((b) => ({ name: named.get(b) || '', media_type: b.source.media_type, data: b.source.data }));
    const greet = () => bubble('bot', T('hello', {}, 'Hi! I am Dravo AI. I model from your words, sketches and files, and I take a project from the first sketch to BIM, drawings, estimate and render. Every request is one undo step (Ctrl+Z).'));

    const save = () => api.project.set(log.length ? { v: 1, messages: log.slice(-CHAT_KEEP) } : null);
    const load = () => {
      const kept = api.project.get();
      log = Array.isArray(kept?.messages) ? kept.messages.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string').slice(-CHAT_KEEP) : [];
      wire = log.slice(-SEND_KEEP).map((m) => ({ role: m.role, content: m.text + (m.files?.length ? `\n[${m.files.map((f) => f.name).join(', ')}]` : '') }));
      while (wire.length && wire[0].role !== 'user') wire.shift();
      msgsEl.replaceChildren();
      greet();
      for (const m of log) { const b = bubble(m.role, m.text, m.meta || '', m.files || []); if (Array.isArray(m.plan) && m.plan.length) b.append(planList(m.plan)); }
    };
    load();
    const offFresh = api.bus.on('project.fresh', () => { if (!run) load(); });

    // ---- files ----
    const showFiles = () => {
      filesEl.replaceChildren();
      filesEl.hidden = !pending.length;
      pending.forEach((f, i) => {
        const c = document.createElement('span');
        c.className = 'sg-ai-file';
        c.innerHTML = `<i class="ti ${f.kind === 'image' ? 'ti-photo' : f.kind === 'pdf' ? 'ti-file-type-pdf' : 'ti-file-text'}" aria-hidden="true"></i>`;
        c.append(` ${f.name} · ${fmtBytes(f.bytes)} `);
        const x = document.createElement('button');
        x.type = 'button';
        x.title = T('file.remove', {}, 'Remove');
        x.innerHTML = '<i class="ti ti-x" aria-hidden="true"></i>';
        x.addEventListener('click', () => { pending.splice(i, 1); showFiles(); });
        c.appendChild(x);
        filesEl.appendChild(c);
      });
    };
    const addFiles = async (list) => {
      for (const file of [...list]) {
        if (pending.length >= ATTACH_LIMITS.files) { api.notify(T('file.too_many', { n: ATTACH_LIMITS.files }, 'At most {n} files at once'), { kind: 'warn' }); break; }
        try { pending.push(await toBlock(file)); } catch (e) { api.notify(e.key ? T(e.key.replace(/^dravo\.ai\./, ''), e.vars, e.fallback) : `${file.name}: ${e.message}`, { kind: 'warn', ms: 6000 }); }
      }
      showFiles();
      inputEl.focus();
    };
    $('[data-ai-attach]').addEventListener('click', () => fileEl.click());
    fileEl.addEventListener('change', () => { addFiles(fileEl.files); fileEl.value = ''; });
    const dropEl = $('[data-ai-drop]');
    drawer.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); dropEl.hidden = false; } });
    drawer.addEventListener('dragleave', (e) => { if (!drawer.contains(e.relatedTarget)) dropEl.hidden = true; });
    drawer.addEventListener('drop', (e) => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); e.stopPropagation(); dropEl.hidden = true; addFiles(e.dataTransfer.files); });
    inputEl.addEventListener('paste', (e) => {
      const files = [...(e.clipboardData?.files || [])];
      if (files.length) { e.preventDefault(); addFiles(files); }
    });

    // ---- open / close ----
    const setOpen = (open) => {
      drawer.hidden = !open;
      document.querySelector('[data-dravo-ai-toggle]')?.classList.toggle('is-open', open);
      if (open) setTimeout(() => inputEl.focus(), 30);
      else mc.ui?.over?.focus({ preventScroll: true });
    };
    const onToggle = () => setOpen(drawer.hidden), onClose = () => setOpen(false);
    window.addEventListener('dravo-toggle-ai', onToggle);
    window.addEventListener('dravo-close-ai', onClose);
    $('[data-ai-close]').addEventListener('click', onClose);
    $('[data-ai-clear]').addEventListener('click', async () => {
      if (run || !log.length) return;
      if (!(await api.confirm(T('clear.ask', {}, 'Start a new conversation? The current one is removed from the project.'), { ok: T('clear.ok', {}, 'New conversation'), danger: true }))) return;
      log = []; wire = []; save(); load();
    });
    const onKey = (e) => {
      if (drawer.hidden || e.key !== 'Escape') return;
      e.preventDefault();
      if (run) run.ctrl.abort(); else setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    stopBtn.addEventListener('click', () => run?.ctrl.abort());

    const setBusy = (on) => {
      sendBtn.hidden = on; stopBtn.hidden = !on;
      inputEl.disabled = on; $('[data-ai-attach]').disabled = on;
      drawer.classList.toggle('is-busy', on);
    };

    // ---- one request: Claude's turns and the tools it asks for, until it is done, stopped or out of steps ----
    async function sendPrompt(promptText) {
      const prompt = String(promptText || '').trim();
      const files = pending;
      if ((!prompt && !files.length) || run) return;
      pending = []; showFiles();
      inputEl.value = '';
      const text = prompt || T('files.only', {}, 'Look at these files.');
      for (const f of files) if (f.kind === 'image') named.set(f.block, f.name);
      bubble('user', text, '', files);
      log.push({ role: 'user', ...turnForSaving(text, files), at: Date.now() });

      const ctrl = new AbortController();
      run = { ctrl };
      setBusy(true);
      const live = bubble('bot', T('thinking', {}, 'Claude is thinking…'));
      live.classList.add('is-waiting');
      live.prepend(ripple({ size: 30 }));   // the Dravo loader, small, while the reply is on its way
      const stepsEl = document.createElement('ol');
      stepsEl.className = 'sg-ai-steps';
      live.appendChild(stepsEl);
      const step = (label) => {
        const li = document.createElement('li');
        li.textContent = label;
        li.className = 'is-running';
        stepsEl.appendChild(li);
        msgsEl.scrollTop = msgsEl.scrollHeight;
        return (ok) => { li.className = ok ? 'is-ok' : 'is-error'; };
      };

      const showPlan = (steps) => {
        const old = live.querySelector('.sg-ai-plan'), el = planList(steps);
        if (old) old.replaceWith(el); else stepsEl.before(el);
        msgsEl.scrollTop = msgsEl.scrollHeight;
      };
      run.showPlan = showPlan;

      const model = mc.model, top = model.lastStep();   // everything this request changes becomes one undo step
      const sceneNow = () => ({ ...buildSceneContext(mc), project: dravo.use('welcome')?.project?.() || null, bim: dravo.use('bim')?.ai?.brief?.() || null, view: dravo.views.current() });
      const refs = dravo.use('references')?.wire?.() || [];   // the same all through the request: they open the conversation
      let scene = sceneNow(), turn = startTurn(wire.slice(-SEND_KEEP), userTurn(text, files.map((f) => ({ block: f.block }))), scene), head = '';
      run.turn = () => turn;
      const done = [];
      let reply = '', stop = '', refusal = null, unfinished = 0, error = null, plan = null;
      const tokens = { input: 0, output: 0, cached: 0 };

      try {
        for (let n = 0; n < (run.plan ? PLAN_TURNS : MAX_TURNS); n++) {
          if (ctrl.signal.aborted) break;
          const system = dravo.ai.prompt.text() ? [dravo.ai.prompt.text()] : [], tools = dravo.ai.tools.schemas(), now = JSON.stringify([system, tools]);
          if (head && now !== head) turn = withoutThinking(turn);   // an add-on was turned on or off on the way: thinking holds only under the tools it was made with
          head = now;
          const res = await fetch('/api/ai/claude', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              system, tools, messages: turn, refs,
            }),
          });
          let data;
          try { data = await res.json(); } catch { throw new Error(T('error.unreadable', { status: res.status }, 'The server reply could not be read ({status})')); }
          if (!res.ok || data.error) throw new Error(data.error || res.statusText);
          if (data.usage) { tokens.input += data.usage.input || 0; tokens.output += data.usage.output || 0; tokens.cached += data.usage.cache_read || 0; }
          if (data.text) reply = data.text;
          stop = data.stop_reason || '';
          if (stop === 'refusal') refusal = data.stop_details || {};
          const uses = Array.isArray(data.tool_uses) ? data.tool_uses : [];
          if (!uses.length || stop !== 'tool_use') break;
          if (n >= (run.plan ? PLAN_TURNS : MAX_TURNS) - 1) { unfinished = n + 1; break; }

          turn.push({ role: 'assistant', content: data.content });
          const results = [];
          for (const tu of uses) {
            const def = dravo.ai.tools.get(tu.name);
            if (ctrl.signal.aborted) { results.push({ type: 'tool_result', tool_use_id: tu.id, content: 'Stopped by the user.', is_error: true }); continue; }
            const label = def ? (typeof def.label === 'function' ? def.label() : def.label) : tu.name;
            const end = def?.group === 'read' ? null : step(label);
            const result = await dravo.ai.tools.run(tu.name, tu.input || {}, { signal: ctrl.signal });   // a destructive one asks the user first
            end?.(result?.ok !== false);
            if (def?.group !== 'read') done.push(label + (result?.ok === false ? ' ⚠' : ''));
            results.push({ type: 'tool_result', tool_use_id: tu.id, content: toolContent(result), is_error: result?.ok === false });
          }
          const after = sceneNow();
          turn.push({ role: 'user', content: tellChange(results, sceneChange(scene, after)) });
          scene = after;
        }
      } catch (e) {
        if (!ctrl.signal.aborted) error = e;
      } finally {
        foldSteps(model, top, `Dravo AI: ${text.slice(0, 60)}`);
        mc.host.changed();
        plan = run.plan || null;
        run = null;
        setBusy(false);
      }

      // say honestly how the run ended: stopped, a cut-off reply, a refusal or a spent step budget is not "done"
      const notes = [];
      if (ctrl.signal.aborted) notes.push(T('note.stopped', {}, 'Stopped.') + (done.length ? ' ' + T('note.undo', {}, 'What was done is one undo step: Ctrl+Z removes all of it.') : ''));
      else if (error) notes.push(T('note.error', { error: error.message }, 'Error: {error}') + (done.length ? '\n' + T('note.undo', {}, 'What was done is one undo step: Ctrl+Z removes all of it.') : ''));
      if (stop === 'max_tokens') notes.push(T('note.max_tokens', {}, 'The reply was cut at its length limit; the work may be unfinished. Write "continue".'));
      if (refusal) notes.push(T('note.refusal', {}, 'Claude did not carry out this request.') + (refusal.explanation ? ' ' + refusal.explanation : ''));
      if (stop === 'model_context_window_exceeded') notes.push(T('note.full', {}, 'The conversation has grown too long. Start a new one: the model and the project stay.'));
      if (stop === 'schema_enforcement_failed') notes.push(T('note.broken', {}, 'The reply came broken and was not used. Try again.'));
      if (unfinished) notes.push(T('note.steps', { n: unfinished }, 'The step limit ({n}) was reached and the work is unfinished. Write "continue" to go on.'));
      const ok = !notes.length;
      const answer = [ctrl.signal.aborted || error ? '' : reply || (done.length ? T('done', {}, 'Done.') : T('ready', {}, 'Ready.')), ...notes].filter(Boolean).join('\n\n');
      const meta = [
        done.length ? `${ok ? '✓' : '⚠'} ${T('meta.steps', { n: done.length }, '{n} steps')}` : '',
        tokens.input || tokens.output ? T('meta.tokens', { in: fmtK(tokens.input + tokens.cached), cached: fmtK(tokens.cached), out: fmtK(tokens.output) }, '{in} in ({cached} cached), {out} out tokens') : '',
      ].filter(Boolean).join(' · ');
      live.querySelector(':scope > .dv-ld')?.remove();
      live.classList.remove('is-waiting');
      richText(live.querySelector('.sg-ai-msg-text'), answer);
      if (meta) { const m = document.createElement('div'); m.className = 'sg-ai-meta'; m.textContent = meta; live.appendChild(m); }
      if (!stepsEl.children.length) stepsEl.remove();

      // what the next request remembers: the words both ways (the files' bytes stay for this page's next turns only)
      wire.push(userTurn(text, files.map((f) => ({ block: f.block }))), { role: 'assistant', content: answer || '…' });
      log.push({ role: 'assistant', text: answer, meta, ...(plan ? { plan } : {}), at: Date.now() });
      save();
      api.bus.emit('ai.run.done', { ok, stopped: ctrl.signal.aborted, steps: done.length, tokens });
      if (done.length) mc.print(`Dravo AI: ${done.join(', ')}`);
      inputEl.focus();
    }

    formEl.addEventListener('submit', (e) => { e.preventDefault(); sendPrompt(inputEl.value); });

    // what the other features use: api.use('ai-chat') (the BIM studio's "Memar AI" puts a start in the box)
    api.provide({
      send: sendPrompt, open: () => setOpen(true), stop: () => run?.ctrl.abort(), addFiles, busy: () => !!run, pictures,
      draft(text) {
        setOpen(true);
        inputEl.value = String(text || '');
        inputEl.focus();
        inputEl.setSelectionRange?.(inputEl.value.length, inputEl.value.length);
      },
    });
    return () => {
      run?.ctrl.abort();
      offFresh();
      window.removeEventListener('dravo-toggle-ai', onToggle);
      window.removeEventListener('dravo-close-ai', onClose);
      document.removeEventListener('keydown', onKey);
      drawer.remove();
    };
  },
});
