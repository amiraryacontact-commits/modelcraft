/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/bim-editable.js — the BIM building as the same kind of geometry as the sketch, so every tool works on it.
 *
 * The Dravo BIM engine sends the building as glTF: every element (wall, slab, column, window…) a triangle mesh, under Project › Building ›
 * storey. Meshes are not push/pull geometry: Line, Push/Pull, Offset, Follow Me and the face tools do not work inside them.
 *
 *   makeEditable(model, def)   inside model.change(): the wrapper groups with one child (Project, Building) are lifted
 *                              away, every mesh becomes push/pull geometry (Model.fromMesh), and triangles that lie in
 *                              one plane with the same paint are joined back into one face (a wall side is one face again,
 *                              its window a hole). → { elements, triangles, faces }
 *   bimSignature(model, def)   a short text that changes when anything inside the building changes (its geometry, paint,
 *                              placements, names), to tell whether the person edited the building in Dravo.
 */
import { mergeCoplanar } from '../model.js';
import { mmul } from '../vec.js';

const pairKey = (a, b) => (a < b ? a + ':' + b : b + ':' + a);

/** Join faces across edges that lie between two coplanar faces of the same paint (mergeCoplanar itself does not look at paint). */
export function mergeSamePaint(def) {
  const byEdge = new Map();
  for (const [fid, f] of def.faces) {
    for (const loop of f.loops) {
      for (let i = 0; i < loop.length; i++) {
        const k = pairKey(loop[i], loop[(i + 1) % loop.length]);
        let list = byEdge.get(k);
        if (!list) byEdge.set(k, (list = []));
        list.push(fid);
      }
    }
  }
  const eids = [];
  for (const [eid, e] of def.edges) {
    const fs = byEdge.get(pairKey(e.a, e.b));
    if (!fs || fs.length !== 2) continue;
    const f1 = def.faces.get(fs[0]), f2 = def.faces.get(fs[1]);
    if ((f1.color || null) === (f2.color || null)) eids.push(eid);
  }
  if (eids.length) mergeCoplanar(def, eids);
  return eids.length;
}

/** Lift the children of a group that holds only one other group (no geometry of its own) into it, up to `depth` levels. */
export function liftWrappers(model, def, depth = 4) {
  let lifted = 0;
  for (let k = 0; k < depth; k++) {
    if (def.insts.size !== 1 || def.faces.size || def.edges.size) break;
    const [iid, inst] = [...def.insts][0];
    const child = model.defs.get(inst.def);
    if (!child || child.mesh || !child.insts.size) break;
    // only a wrapper of containers (Project › Building › storeys) goes; a storey, whose children are the elements, stays
    const container = (d) => d && !d.mesh && !d.faces.size && !d.edges.size && d.insts.size > 0;
    if (![...child.insts.values()].every((ci) => container(model.defs.get(ci.def)))) break;
    def.insts.delete(iid);
    for (const ci of child.insts.values()) {
      const nid = model.place(def, ci.def, mmul(inst.m, ci.m));
      const placed = def.insts.get(nid);
      for (const key of ['name', 'tag', 'color', 'hidden']) if (ci[key] !== undefined) placed[key] = ci[key];
    }
    lifted++;
  }
  return lifted;
}

/** Every mesh definition placed under def (each once). */
function meshesUnder(model, def, out = new Set(), depth = 0) {
  if (depth > 32) return out;
  for (const inst of def.insts.values()) {
    const d = model.defs.get(inst.def);
    if (!d || out.has(d.id)) continue;
    if (d.mesh) out.add(d.id);
    else meshesUnder(model, d, out, depth + 1);
  }
  return out;
}

export function makeEditable(model, def) {
  // Model.fromMesh tidies away every definition that is not placed: an unplaced building would vanish with the first element
  const placed = [...model.defs.values()].some((d) => [...d.insts.values()].some((i) => i.def === def.id));
  if (!placed) throw new Error('makeEditable: place the group in the model first');
  liftWrappers(model, def);
  let triangles = 0, faces = 0, elements = 0;
  for (const id of meshesUnder(model, def)) {
    const md = model.defs.get(id);
    if (!md?.mesh) continue;
    triangles += md.mesh.faceCount;
    const nd = model.defs.get(model.fromMesh(id));
    if (!nd) continue;
    mergeSamePaint(nd);
    faces += nd.faces.size;
    elements++;
  }
  return { elements, triangles, faces };
}

/**
 * FNV-1a over the building's definitions and placements, in a stable order. Not over a definition's id counter (`next`): a
 * file that is opened gets new ones for this session (ids-mc.js takeIdBlock), and an opened building was not edited by that.
 */
export function bimSignature(model, def) {
  let h = 0x811c9dc5, n = 0;
  const eat = (s) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } };
  const seen = new Set();
  const walk = (d, depth) => {
    if (!d || seen.has(d.id) || depth > 32) return;
    seen.add(d.id); n++;
    eat(d.id + '|' + (typeof model.defString === 'function' ? model.defString(d) : JSON.stringify([d.faces.size, d.edges.size])).replace(/"next":\d+,/, ''));
    for (const [iid, inst] of d.insts) {
      eat(`${iid}>${inst.def}@${inst.m.map((x) => Math.round(x * 1e6)).join(',')}#${inst.name || ''}${inst.hidden ? 'h' : ''}${inst.color || ''}`);
      walk(model.defs.get(inst.def), depth + 1);
    }
  };
  walk(def, 0);
  return `2:${n}:${h.toString(16)}`;
}
