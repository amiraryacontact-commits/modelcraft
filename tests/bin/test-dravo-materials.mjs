#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-dravo-materials.mjs — the pattern materials, offline: the library (ids, names in every language, sizes, the colour from afar), its
 * textures (they repeat without a seam, the worker draws the same), a paint's own angle, size, colours and start (render/materials.js
 * variantId), what the Material panel and Dravo AI do with them (app/dravo/materials.js), the AI's tools, the hatch of a cut.
 *   node bin/test-dravo-materials.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m, got) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (got !== undefined ? ' -> ' + JSON.stringify(got) : '')); } };
const section = (s) => console.log('\n== ' + s);
const imp = (p) => import(pathToFileURL(path.join(REPO, p)).href);
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
const throws = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

const R = await imp('app/render/materials.js');
const { PATTERN_MATERIALS } = await imp('app/render/pattern-materials.js');
const { makeTexture } = await imp('app/render/textures.js');
const { packBump } = await imp('app/render/tex-tools.js');
const M = await imp('app/model.js');
const D = await imp('app/dravo/materials.js');
const H = await imp('app/section-hatch.js');
const { MODEL_TOOLS, MODEL_PROMPT } = await imp('app/dravo/ai/model-tools.js');
const A = await imp('app/agents.js');
const { MATERIALS, CATEGORIES, material, variantId, variantOf, pictureOf, lookOf } = R;

section('the library');
{
  const ids = MATERIALS.map((m) => m.id);
  ok(new Set(ids).size === ids.length, 'no id twice');
  ok(PATTERN_MATERIALS.length >= 170, 'the pattern materials are there', PATTERN_MATERIALS.length);
  const bad = PATTERN_MATERIALS.filter((m) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.id) || m.id.length > 24).map((m) => m.id);
  ok(!bad.length, 'an id is lower-case words, at most 24 letters', bad);
  ok(MATERIALS.every((m) => CATEGORIES.includes(m.cat)) && CATEGORIES.every((c) => MATERIALS.some((m) => m.cat === c)), 'every category is listed, and has materials');
  ok(PATTERN_MATERIALS.every((m) => m.tex.size.length === 2 && m.tex.size.every((s) => s > 0.05 && s <= 6)), 'a repeat is of a real size, metres', PATTERN_MATERIALS.filter((m) => !m.tex.size.every((s) => s > 0.05 && s <= 6)).map((m) => [m.id, m.tex.size]));
  ok(new Set(PATTERN_MATERIALS.map((m) => m.tex.seed)).size === PATTERN_MATERIALS.length, 'each has its own seed');
  ok(near(R.unitOf('mat:tile-subway-white').w, 0.15, 1e-9) && near(R.unitOf('mat:brick-flemish').h, 0.065, 1e-9) && R.unitOf('mat:marble-carrara').piece === false, 'a piece is told without its joint: a 150 mm tile, a 65 mm brick; marble by its repeat', [R.unitOf('mat:tile-subway-white'), R.unitOf('mat:brick-flemish')]);
  for (const l of ['az', 'en', 'ru', 'tr']) {
    const own = JSON.parse(read(`app/dravo/lang/${l}.json`)), core = JSON.parse(read(`app/lang/${l}.json`)), has = (k) => typeof (own[k] ?? core[k]) === 'string' && (own[k] ?? core[k]).length > 0;
    const miss = [...ids.filter((id) => !has('render.mat.' + id)), ...CATEGORIES.filter((c) => !has('render.matcat.' + c))];
    ok(!miss.length, `${l}: every material and category has its name`, miss.slice(0, 8));
    const names = MATERIALS.map((m) => m.cat + ' ' + (own['render.mat.' + m.id] ?? core['render.mat.' + m.id])), twice = names.filter((n, i) => names.indexOf(n) !== i);
    ok(!twice.length, `${l}: no two of a category are called the same`, twice);
  }
}

section('the textures');
{
  const chan = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const far = [], seams = [], broken = [], again = [];
  for (const m of PATTERN_MATERIALS) {
    const t = makeTexture(m.tex, 96), n = t.w * t.h;
    if (t.albedo.length !== n * 4 || t.height.length !== n || t.rough.length !== n || [...t.height].some((x) => !(x >= 0 && x <= 1)) || [...t.rough].some((x) => !(x >= 0 && x <= 1))) broken.push(m.id);
    const mean = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) mean[k] += t.albedo[i * 4 + k] / n;
    const off = Math.max(...chan(m.color).map((x, k) => Math.abs(x - mean[k])));
    if (off > 9) far.push([m.id, Math.round(off)]);
    // the step across the edge of the picture is no larger than the steps inside it: it repeats without a seam
    const d = (a, b) => Math.abs(t.albedo[a * 4] - t.albedo[b * 4]) + Math.abs(t.albedo[a * 4 + 1] - t.albedo[b * 4 + 1]) + Math.abs(t.albedo[a * 4 + 2] - t.albedo[b * 4 + 2]);
    const col = (x) => { let s = 0; for (let y = 0; y < t.h; y++) s += d(y * t.w + x, y * t.w + ((x + 1) % t.w)); return s / t.h; };
    const row = (y) => { let s = 0; for (let x = 0; x < t.w; x++) s += d(y * t.w + x, ((y + 1) % t.h) * t.w + x); return s / t.w; };
    const cols = Array.from({ length: t.w - 1 }, (_, x) => col(x)), rows = Array.from({ length: t.h - 1 }, (_, y) => row(y));
    if (col(t.w - 1) > Math.max(...cols) * 1.25 + 6 || row(t.h - 1) > Math.max(...rows) * 1.25 + 6) seams.push([m.id, Math.round(col(t.w - 1)), Math.round(Math.max(...cols)), Math.round(row(t.h - 1)), Math.round(Math.max(...rows))]);
    if (PATTERN_MATERIALS.indexOf(m) % 12 === 0 && Buffer.compare(Buffer.from(makeTexture(m.tex, 96).albedo.buffer), Buffer.from(t.albedo.buffer))) again.push(m.id);
  }
  ok(!broken.length, 'colour, height and roughness for every point, 0 to 1', broken);
  ok(!far.length, 'the colour from afar is the mean of the picture', far);
  ok(!seams.length, 'a picture repeats without a seam', seams);
  ok(!again.length, 'the same numbers draw the same picture', again);
  const t = makeTexture(material('brick-flemish').tex, 64), br = packBump(t);
  ok(br.length === t.w * t.h * 4 && br[0] === Math.round(t.height[0] * 255) && br[1] === Math.round(t.rough[0] * 255) && br[3] === 255, 'relief in red, roughness in green', [br[0], t.height[0] * 255]);
  const w = read('app/render/tex-worker.js'), as = read('app/render/tex-async.js');
  ok(/makeTexture\(/.test(w) && /packBump\(/.test(w) && /makeTexture\(/.test(as), 'the worker draws with the same code, and the page does when there is no worker');
}

section("a paint's own angle, size, colours and start");
{
  ok(variantId('wood-herring-oak', { angle: 0, scale: 1 }) === 'wood-herring-oak', 'as made is the library\'s own id');
  const id = variantId('tile-hex-white', { angle: 450, scale: 1.5, color: '#AA3311', second: '#112233', x: 0.02, y: 0.03 });
  const v = variantOf(id);
  ok(v.id === 'tile-hex-white' && v.angle === 90 && v.scale === 1.5 && v.scaleV === 1.5 && v.color === '#aa3311' && v.second === '#112233' && v.x === 0.02 && v.y === 0.03, 'said and read back', [id, v]);
  ok(variantId(id) === id && M.isMaterialPaint('mat:' + id) && M.isPaint('mat:' + id), 'the same paint has one id, and the model takes it');
  const longest = MATERIALS.map((m) => variantId(m.id, { angle: 359, scale: 98.76543, scaleV: 97.65432, color: '#123456', second: '#654321', x: 98.765, y: 98.765 })).sort((a, b) => b.length - a.length)[0];
  ok(longest.length <= 80 && M.isMaterialPaint('mat:' + longest), 'the longest still fits a paint', [longest, longest.length]);
  ok(variantId('no-such-thing', { angle: 3 }) === 'no-such-thing' && material('wood-oak--zzz') === null && material('nope--r90') === null, 'an unknown material, or words that say nothing, make none');
  ok(variantOf('siding-batten-white').id === 'siding-batten-white' && variantId('metal-steel', { angle: 40, scale: 2 }) === 'metal-steel', 'a material with no pattern has nothing to turn or size');
  const fine = R.editPaint('mat:terrazzo-light', { w: 1.2 });
  ok(near(R.unitOf(fine).w, 1.2, 1e-5) && variantId(fine.slice(4)) === fine.slice(4) && variantOf('tile-white--s1500h501').scale === 1.5 && variantOf('tile-white--s1500h501').scaleV === 0.501, 'a repeat of 1200 mm is 1200 mm, and whole thousandths are read as before', fine);
  const wide = variantId('tile-white', { scale: 2 }), tall = variantId(variantId('tile-white', { scale: 1, scaleV: 2 }), { scale: 2 });
  ok(variantOf(wide).scaleV === 2 && variantOf(tall).scale === 2 && variantOf(tall).scaleV === 4, 'a new width keeps the shape', [wide, tall]);
  const e = material('brick-red--r90s2000');
  ok(e.base === 'brick-red' && near(e.tex.size[0], 1.8) && e.color === material('brick-red').color && !e.recolored, 'the material as the paint shows it: twice the size, the same picture');
  const red = material('tile-white--ccc0000'), c = [1, 3, 5].map((i) => parseInt(red.color.slice(i, i + 2), 16));
  ok(red.recolored && c[0] > 150 && c[1] < 60, 'another colour is another picture, and another colour from afar', red.color);
  ok(material('brick-mixed--c2244aa').tex.tones.length === 5 && new Set(material('brick-mixed--c2244aa').tex.tones).size === 5, 'pieces of several tones keep their differences');
  const p = 'mat:' + id;
  ok(pictureOf(p) === 'mat:tile-hex-white--caa3311k112233' && lookOf(p) === 'mat:' + variantId(id, { x: 0, y: 0 }) && pictureOf('#aabbcc') === '#aabbcc' && lookOf(null) === null, 'faces that differ only by angle, size and start share one picture', [pictureOf(p), lookOf(p)]);
  // where a point falls: turned by 90°, what ran along the wall runs up it
  const n = [0, -1, 0], a = R.materialUV('brick-red', [1, 0, 0.25], n), b = R.materialUV('brick-red--r90', [1, 0, 0.25], n), s = R.materialUV('brick-red--s2000', [1, 0, 0.25], n), o = R.materialUV('brick-red--x500y100', [1, 0, 0.25], n);
  ok(near(a[0], 1) && near(a[1], 0.25) && near(b[0], 0.25) && near(b[1], -1), 'a quarter turn', [a, b]);
  ok(near(s[0], 0.5) && near(s[1], 0.125) && near(o[0], 0.5) && near(o[1], 0.15), 'twice the size, and its own start', [s, o]);
  const w = R.editPaint('mat:tile-grey-120', { w: 0.6, h: 0.6 }), u = R.unitOf(w);
  ok(near(u.w, 0.6, 2e-3) && near(u.h, 0.6, 2e-3), 'a tile of 60 × 60 is one', [w, u]);
  ok(R.editPaint('#ff0000', { angle: 4, color: '#00FF00' }) === '#00ff00' && R.editPaint(null, { angle: 4 }) === null && R.editPaint('img:x|1', { angle: 4 }) === 'img:x|1', 'a plain colour takes only a colour; a picture and nothing stay');
}

/** A wall group (own paints inside), a second one placed twice, and loose faces. */
function scene() {
  const m = new M.Model(), quad = (def, x, z = 1) => { M.addPolygon(def, [[x, 0, 0], [x + 2, 0, 0], [x + 2, 0, z], [x, 0, z]]); return [...def.faces.keys()].at(-1); };
  let ids;
  m.change('make', () => {
    const a = quad(m.root, 0), b = quad(m.root, 5), c = quad(m.root, 10);
    M.paintFaces(m.root, [a], 'mat:brick-red'); M.paintFaces(m.root, [b], 'mat:brick-red--r90x100');
    const g = m.makeGroup(m.root, [{ t: 'f', id: c }], 'group', 'Divar'), gd = m.defs.get(m.root.insts.get(g).def), inner = [...gd.faces.keys()][0];
    M.paintFaces(gd, [inner], 'mat:tile-white');
    ids = { a, b, g, gd: gd.id, inner };
  });
  return { m, ...ids, face: (id) => m.root.faces.get(id).color, in: () => m.defs.get(ids.gd).faces.get(ids.inner).color };
}

section('the model\'s paints');
{
  let s = scene();
  ok([...D.paintUses(s.m).keys()].sort().join() === 'mat:brick-red,mat:brick-red--r90,mat:tile-white', 'what the model wears, by the look: a face\'s own start does not make another', [...D.paintUses(s.m).keys()]);
  const steps = s.m.undoStack.length, n = D.replacePaint(s.m, 'x', 'mat:tile-white', 'mat:wood-oak');
  ok(n === 1 && s.in() === 'mat:wood-oak' && s.m.undoStack.length === steps + 1, 'replaced inside groups too, one undo step');
  s.m.undo(); ok(s.in() === 'mat:tile-white', 'undone');
  D.replacePaint(s.m, 'x', 'mat:brick-red--r90', 'mat:brick-red--r45');
  ok(s.face(s.b) === 'mat:brick-red--r45x100' && s.face(s.a) === 'mat:brick-red', 'an edit keeps where each face begins', s.face(s.b));
  ok(D.replacePaint(s.m, 'x', 'mat:gravel', 'mat:grass') === 0, 'what is not worn changes nothing');

  s = scene();
  let r = D.paintSelection(s.m, 'x', [], [{ t: 'f', id: s.a }, { t: 'i', id: s.g }], 'mat:wood-herring-oak--r45');
  ok(r.faces === 1 && r.groups === 1 && r.kept === 0 && s.m.root.insts.get(s.g).color === 'mat:wood-herring-oak--r45' && s.in() === undefined, 'a whole group takes the paint though its faces had their own', [r, s.in()]);
  s.m.undo(); ok(s.in() === 'mat:tile-white' && s.face(s.a) === 'mat:brick-red', 'one undo step gives both back');
  s.m.change('copy', () => M.copySel(s.m.root, [{ t: 'i', id: s.g }]));
  r = D.paintSelection(s.m, 'x', [], [{ t: 'i', id: s.g }], 'mat:wood-oak');
  ok(r.kept === 1 && s.in() === 'mat:tile-white', 'a component placed twice keeps its faces, and that is told', r);

  s = scene();
  r = D.editWorn(s.m, 'x', [], [{ t: 'f', id: s.b }, { t: 'i', id: s.g }], (p) => R.editPaint(p, { angle: 30 }));
  ok(r.n === 2 && s.face(s.b) === 'mat:brick-red--r30x100' && s.in() === 'mat:tile-white--r30', 'what a selection wears is turned, inside its group too', [r, s.face(s.b), s.in()]);
  s = scene();
  const corner = D.startAt(s.m.root, s.m.root.faces.get(s.b), 'mat:brick-red', 'corner'), fc = s.m.root.faces.get(s.b), n1 = M.faceNormal(s.m.root, fc), whole = (x) => near(x - Math.round(x), 0, 2e-3);
  const uv = fc.loops[0].map((v) => R.materialUV(corner.slice(4), s.m.root.verts.get(v), n1)), at = [Math.min(...uv.map((x) => x[0])), Math.min(...uv.map((x) => x[1]))], tile = R.tileOf(corner);
  ok(whole(at[0] / tile.w) && whole(at[1] / tile.h) && corner.includes('--x'), 'from the corner: a whole piece at the lower left', [corner, at]);
  const file = JSON.parse(JSON.stringify(s.m.toJSON())), back = new M.Model();
  back.load(file);
  ok([...D.paintUses(back).keys()].sort().join() === [...D.paintUses(s.m).keys()].sort().join(), 'the file keeps every paint', [...D.paintUses(back).keys()]);
}

section('Dravo AI: names, sizes, the tools');
{
  ok(D.namedPaint('dravo-oak-parquet') === 'mat:dravo-oak-parquet' && D.namedPaint('MAT:Wood-Oak') === 'mat:wood-oak' && D.namedPaint('#AABBCC') === '#aabbcc' && D.namedPaint('') === null && D.namedPaint('default') === null, 'an id, a colour, nothing');
  const why = throws(() => D.namedPaint('oak herringbone parquet'));
  ok(/There is no material/.test(why) && /wood-herring-oak/.test(why), 'an unknown name is refused, with what is near', why);
  const p = D.askedPaint({ material: 'tile-grey-120', width: 0.6, height: 0.6, angle: 45, color: '#223344' }), u = R.unitOf(p);
  ok(near(u.w, 0.6, 2e-3) && near(u.h, 0.6, 2e-3) && variantOf(p.slice(4)).angle === 45 && variantOf(p.slice(4)).color === '#223344', 'turned, sized and coloured in one request', p);
  ok(/width/.test(throws(() => D.askedPaint({ material: 'tile-white', width: -1 }))) && /angle/.test(throws(() => D.askedPaint({ material: 'tile-white', angle: 'çox' }))) && /#rrggbb/.test(throws(() => D.askedPaint({ material: 'tile-white', color: 'red' }))), 'a wrong number or colour is said');
  const s = scene(), r = D.recast(s.m, 'x', 'brick-red', { material: 'brick-flemish' });
  ok(r.n === 2 && r.looks.length === 2 && s.face(s.a) === 'mat:brick-flemish', 'a material is replaced in each of its looks', r);
  s.m.undo(); s.m.undo();
  const t = D.recast(s.m, 'x', 'brick-red', { width: 0.5 });
  ok(t.n === 2 && variantOf(s.face(s.b).slice(4)).angle === 90 && near(R.unitOf(s.face(s.a)).w, 0.5, 2e-3), 'or sized everywhere, each keeping its direction', [t, s.face(s.b)]);
  const az = JSON.parse(read('app/dravo/lang/az.json')), core = JSON.parse(read('app/lang/az.json')), nameOf = (x) => az['render.mat.' + x.slice(4)] ?? core['render.mat.' + x.slice(4)];
  ok(D.findMaterials({ query: 'herring' }).length >= 5 && D.findMaterials({ category: 'paving' }).every((m) => m.category === 'paving') && D.findMaterials({ query: nameOf('mat:marble-nero') }, nameOf).some((m) => m.id === 'marble-nero'), "found by its id, its category or its name in the user's language");
  ok(D.findMaterials({ query: 'tile-grey-120' }, () => 'x').length === 1 && D.findMaterials({ query: 'grey 120' })[0].piece.join() === '1.197,0.597', 'found by its id as it stands, told with the size of one piece', D.findMaterials({ query: 'grey 120' }));

  const tool = (n) => MODEL_TOOLS.find((x) => x.name === n), ids = MATERIALS.map((m) => m.id);
  ok(ids.every((id) => new RegExp('[ ,]' + id + '(,|\\n|$)').test(MODEL_PROMPT)), 'the AI is told every material of the library', ids.filter((id) => !new RegExp('[ ,]' + id + '(,|\\n|$)').test(MODEL_PROMPT)).slice(0, 5));
  ok(['angle', 'width', 'height', 'color', 'second_color'].every((k) => tool('paint_faces').input_schema.properties[k] && tool('replace_material').input_schema.properties[k]) && !tool('paint_faces').input_schema.required, 'paint_faces turns, sizes and colours, with a new material or the one worn');
  const ai = read('app/dravo-ai.js');
  ok(MODEL_TOOLS.every((x) => ai.includes(`name === '${x.name}'`)), 'every tool has its hand', MODEL_TOOLS.filter((x) => !ai.includes(`name === '${x.name}'`)).map((x) => x.name));
  for (const l of ['az', 'en', 'ru', 'tr']) { const j = JSON.parse(read(`app/dravo/lang/${l}.json`)); ok(['paint_faces', 'replace_material', 'list_materials'].every((n) => j['dravo.ai.tool.' + n]), `${l}: the tools have their names`); }

  ok(A.paintOf('wood-oak') === 'mat:wood-oak' && A.patternOf('mat:wood-oak', {}) === 'mat:wood-oak' && variantOf(A.patternOf('mat:wood-oak', { angle: 90, color: '#101010' }).slice(4)).angle === 90, "the core's assistants turn and colour a pattern too");
  ok(/more than 0/.test(throws(() => A.patternOf('mat:wood-oak', { width: 0 }))) && /Name the paint/.test(throws(() => A.patternOf(null, { angle: 3 }))), 'and are told what is wrong');
}

section('the hatch of a cut');
{
  const kind = (id) => H.defaultKind(material(id));
  const want = { 'brick-flemish': 'brick', 'wood-herring-oak': 'wood', 'siding-cedar': 'wood', 'siding-larch': 'wood', 'siding-batten-white': null, 'siding-batten-black': 'wood', 'paver-herring-red': 'concrete', asphalt: 'concrete', 'concrete-rammed': 'earth', 'ground-soil': 'earth', 'water-sea': null, snow: null, 'plaster-bark': 'concrete',
    'marble-carrara': 'crossed', 'metal-chequer': 'diagonal', 'carpet-grey': null, 'tile-hex-white': null, 'pattern-insulation': 'insulation', 'pattern-earth': 'earth', 'pattern-cross': 'crossed', 'pattern-diagonal': 'diagonal', 'pattern-dots': null };
  const wrong = Object.entries(want).filter(([id, k]) => !material(id) || kind(id) !== k).map(([id, k]) => [id, k, kind(id)]);
  ok(!wrong.length, 'each new material is cut as what it is', wrong);
  const sh = H.newSectionHatch();
  ok(H.hatchFor(sh, 'mat:wood-oak--r90s1500', material)?.kind === 'wood' && H.dominantMaterial([{ id: 'mat:concrete--r90', area: 2 }, { id: 'mat:concrete', area: 2 }, { id: 'mat:wood-oak', area: 3 }]) === 'mat:concrete', 'a paint\'s own angle and size do not make another material');
}

section('a GLB carries them');
{
  const { exportGltf } = await imp('app/io/gltf-write.js'), { readPng } = await imp('app/raster/png.js');
  const read3 = (bytes) => {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), n = dv.getUint32(12, true), g = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + n)));
    const bin = bytes.slice(28 + n), view = (i) => bin.slice(g.bufferViews[i].byteOffset || 0, (g.bufferViews[i].byteOffset || 0) + g.bufferViews[i].byteLength);
    const floats = (i, k) => { const a = g.accessors[i], f = new Float32Array(view(a.bufferView).buffer); return Array.from({ length: a.count }, (_, q) => [...f.subarray(q * k, q * k + k)]); };
    return { g, view, floats };
  };
  const m = new M.Model(), d = m.root;
  const paints = ['mat:wood-herring-oak', 'mat:wood-herring-oak--r90', 'mat:brick-red', '#336699'];
  paints.forEach((p, i) => { M.addPolygon(d, [[0, 0, i * 3], [2, 0, i * 3], [2, 1, i * 3], [0, 1, i * 3]]); [...d.faces.values()].at(-1).color = p; });
  const { g, view, floats } = read3(exportGltf(m).bytes), mat = (n) => g.materials.find((x) => x.name === 'Material ' + n), prim = (n) => g.meshes[0].primitives.find((x) => x.material === g.materials.indexOf(mat(n)));
  ok(g.images.length === 2 && mat('wood-herring-oak').pbrMetallicRoughness.baseColorTexture.index === mat('wood-herring-oak--r90').pbrMetallicRoughness.baseColorTexture.index, 'one picture for every size and direction of a pattern', g.images.map((x) => x.name));
  ok(!mat('brick-red').pbrMetallicRoughness.baseColorFactor && near(mat('brick-red').pbrMetallicRoughness.roughnessFactor, material('brick-red').rough) && g.materials.find((x) => x.name === 'Colour #336699').pbrMetallicRoughness.baseColorFactor, 'a pattern brings its picture and roughness, a colour stays a colour');
  const uvOk = (n) => { const p = prim(n).attributes, P = floats(p.POSITION, 3), U = floats(p.TEXCOORD_0, 2), N = floats(p.NORMAL, 3), base = material(pictureOf('mat:' + n).slice(4)).tex.size;
    return P.length >= 4 && P.every((q, i) => { const w = R.materialUV(n, q, N[i]); return near(U[i][0], w[0] / base[0], 1e-4) && near(1 - U[i][1], w[1] / base[1], 1e-4); }); };
  ok(uvOk('wood-herring-oak') && uvOk('wood-herring-oak--r90') && uvOk('brick-red'), 'laid on the face as in the view: its size, its direction, its start');
  const im = g.images.find((x) => x.name === 'brick-red'), png = await readPng(view(im.bufferView)), t = makeTexture(material('brick-red').tex, 512), ch = png.channels, last = (t.h - 1) * t.w * 4;
  ok(png.w === t.w && png.h === t.h && Array.from({ length: 200 }, (_, x) => x).every((x) => [0, 1, 2].every((k) => png.data[x * ch + k] === t.albedo[last + x * 4 + k])), 'the picture stands upright: its top row is the top of the pattern', [png.w, png.h, ch]);
  {   // out and in again: the pictures lie where the patterns lay, on every side of a box
    const { readGltf } = await imp('app/io/gltf-read.js'), { importGltfScene } = await imp('app/io/gltf-import.js'), { makeEditable } = await imp('app/dravo/bim-editable.js');
    const a = new M.Model(), b = new M.Model(), B = [[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0]], top = B.map(([x, y]) => [x, y, 1.5]);
    M.addPolygon(a.root, B.slice().reverse()); M.addPolygon(a.root, top);
    for (let i = 0; i < 4; i++) M.addPolygon(a.root, [B[i], B[(i + 1) % 4], top[(i + 1) % 4], top[i]]);
    for (const f of a.root.faces.values()) f.color = 'mat:wood-herring-oak--r30';
    const sceneIn = await readGltf(exportGltf(a).bytes, { baseUrl: '' });
    let made; b.change('in', (x) => { made = importGltfScene(x, sceneIn, 'GLB'); x.place(x.root, made.def.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); makeEditable(x, made.def); });
    const got = []; b.walk((def, w) => { for (const f of def.faces.values()) got.push({ def, w, f }); });
    const tile = material('wood-herring-oak').tex.size, off = got.map(({ def, w, f }) => {
      const at = (v) => { const p = def.verts.get(v); return [0, 1, 2].map((r) => w[r] * p[0] + w[4 + r] * p[1] + w[8 + r] * p[2] + w[12 + r]); };
      const q = f.loops[0].map(at), cr = (s, t) => [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]], d3 = (s, t) => s.map((x, r) => x - t[r]), nn = cr(d3(q[1], q[0]), d3(q[2], q[0])), l = Math.hypot(...nn);
      return Math.max(...f.loops[0].map((v, i) => { const want = R.materialUV('wood-herring-oak--r30', q[i], nn.map((x) => x / l)), is = M.imageUV(f.color, def.verts.get(v)); return Math.max(Math.abs(is[0] - want[0] / tile[0]), Math.abs(is[1] - want[1] / tile[1])); }));
    });
    ok(got.length === 6 && off.every((x) => x < 2e-3), 'a GLB opened to be edited keeps how its pictures lie, a side of two triangles one face again', [got.length, off]);
  }
  const only = { def: d, name: 'x' };
  ok(!read3(exportGltf(m, { only }).bytes).g.images && read3(exportGltf(m, { only, patterns: true }).bytes).g.images.length === 2 && !read3(exportGltf(m, { patterns: false }).bytes).g.images, 'one object for Dravo Sculpt goes in its colours, an export with its pictures');
  ok(/exportGltf\(mc\(\)\.model, \{ only, lights, cameras, patterns: true \}\)/.test(read('app/dravo-core.js')), "Dravo's own GLB export asks for them");
}

section('who draws them');
{
  const v = read('app/view3d.js'), mc = read('app/render-mc.js'), rz = read('app/dravo-realistic.js'), panel = read('app/dravo-materials.js');
  ok(/pictureOf/.test(mc) && /materialUV/.test(mc) && /patternUV/.test(mc), 'the renderer turns and sizes as the view does, on faces and on meshes');
  ok((v.match(/tex\?\.key\?\.\(paint\)/g) || []).length === 2 && /key: pictureOf/.test(read('app/paint-lights-ui.js')), 'the view groups faces by the picture, on faces and on meshes');
  ok(/liveTextures\(lib\.id\)/.test(rz) && /bumpMap: tx\.bump/.test(rz), 'Realistik shows the joints and the relief');
  ok((rz.match(/realGround\.material = asGround\(/g) || []).length === 3 && !/realGround\.material = (?!asGround)/.test(rz) && /polygonOffsetFactor: 2/.test(rz), 'its ground never covers a floor that lies on it');
  ok(/paintSelection\(model, L\('undo\.paint'\)/.test(panel), 'a swatch dropped on a group paints it whole, as a press does');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
