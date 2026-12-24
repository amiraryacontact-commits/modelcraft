#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-dravo-kernel.mjs — the Dravo kernel (app/dravo/kernel.js) and what is built on it, offline: features and their order,
 * the bus, views, the AI registry (tools and prompt parts by owner), project data kept in the file outside undo
 * (model.ext), one AI request = one undo step, attachments, and Dravo's language files.
 *   node bin/test-dravo-kernel.mjs [--verbose]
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
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

const { createKernel, Z } = await imp('app/dravo/kernel.js');
const { Model, cleanExt, EXT_MAX, meshDef } = await imp('app/model.js');
const BE = await imp('app/dravo/bim-editable.js');
const { translation } = await imp('app/vec.js');
const { foldSteps } = await imp('app/addon-tools-mc.js');
const A = await imp('app/dravo/ai/attachments.js');
const { MODEL_TOOLS, MODEL_PROMPT } = await imp('app/dravo/ai/model-tools.js');
const { bimToolSchemas, BIM_PROMPT } = await imp('app/dravo/addons/bim/ai.js');
const G = await imp('devshell/ai-gateway.mjs');

const quiet = { error() {} };
/** Where the icon pack's pictures are (devshell/serve.mjs). */
const ICON_DIR = path.join(REPO, 'sketchup-inspired-svg-icon-pack', 'icons');
const schema = { type: 'object', properties: {} };

section('features: order, needs, failures');
{
  const k = createKernel({ win: null, appReady: Promise.resolve(true), log: quiet });
  const order = [];
  k.feature({ id: 'kitchen', requires: ['bim'], activate() { order.push('kitchen'); } });
  k.feature({ id: 'bim', activate() { order.push('bim'); } });
  k.feature({ id: 'broken', activate() { throw new Error('boom'); } });
  k.feature({ id: 'needs-broken', requires: ['broken'], activate() { order.push('x'); } });
  k.feature({ id: 'orphan', requires: ['nobody'], activate() {} });
  await tick();
  const st = Object.fromEntries(k.features().map((f) => [f.id, f]));
  ok(order.join() === 'bim,kitchen', 'a feature starts after what it needs', order);
  ok(st.broken.state === 'failed' && st.broken.error === 'boom', 'a feature that throws is marked failed');
  ok(st['needs-broken'].state === 'failed' && /broken/.test(st['needs-broken'].error), 'what needs a failed feature fails, and says why');
  ok(st.orphan.state === 'waiting' && st.orphan.waitingFor.join() === 'nobody', 'a missing need is shown as waiting');
  ok(st.bim.state === 'active' && st.kitchen.state === 'active', 'the rest start anyway');
  let threw = false; try { k.feature({ id: 'bim', activate() {} }); } catch { threw = true; }
  ok(threw, 'an id is registered once');
  threw = false; try { k.feature({ id: 'Bad Id', activate() {} }); } catch { threw = true; }
  ok(threw, 'ids are lower-case words');
}

section('features: stop, cleanup, the bus');
{
  const k = createKernel({ win: null, appReady: Promise.resolve(true), log: quiet });
  const seen = [], cleaned = [];
  k.bus.on('*', (e) => seen.push(e.type + ':' + (e.detail?.id || '')));
  k.feature({ id: 'a', activate() { return () => cleaned.push('a'); } });
  k.feature({ id: 'b', requires: ['a'], activate() { return () => cleaned.push('b'); } });
  await tick();
  await k.stop('a');
  ok(cleaned.join() === 'b,a', 'stopping a feature stops what needs it first', cleaned);
  ok(k.state('a') === 'off' && k.state('b') === 'off', 'both are off');
  ok(seen.includes('feature.active:a') && seen.includes('feature.off:b'), 'the bus tells', seen);
  let got = 0;
  const off = k.bus.on('x', () => got++);
  k.bus.on('x', () => { throw new Error('a bad listener'); });
  k.bus.emit('x'); off(); k.bus.emit('x');
  ok(got === 1, 'on() returns its own off; one listener failing does not stop the others');
}

section('AI registry: tools and prompt parts belong to their feature');
{
  const k = createKernel({ win: null, appReady: Promise.resolve(true), log: quiet });
  k.feature({ id: 'one', activate(api) { api.ai.prompt.add('second', 20); api.ai.tools.register({ name: 't1', description: 'd', input_schema: schema, run: () => 1 }); } });
  k.feature({ id: 'two', activate(api) { api.ai.prompt.add('first', 10); api.ai.tools.register({ name: 't2', run: () => 2, group: 'read' }); } });
  await tick();
  ok(k.ai.tools.schemas().map((t) => t.name).join() === 't1,t2', 'tools in registration order (a stable prompt cache)');
  ok(Object.keys(k.ai.tools.schemas()[0]).join() === 'name,description,input_schema', 'what is sent: name, description, schema only');
  ok(k.ai.tools.get('t2').group === 'read' && k.ai.tools.get('t1').group === 'edit', 'a tool says whether it reads or edits (edit by default)');
  ok(k.ai.prompt.text() === 'first\n\nsecond', 'prompt parts by their order', k.ai.prompt.text());
  let threw = false;
  k.feature({ id: 'thief', activate(api) { try { api.ai.tools.register({ name: 't1', run() {} }); } catch { threw = true; } } });
  await tick();
  ok(threw, "a feature cannot take another feature's tool name");
  await k.stop('two');
  ok(k.ai.tools.schemas().map((t) => t.name).join() === 't1' && k.ai.prompt.text() === 'second', "a stopped feature's tools and prompt are not sent");
}

section('AI tools of the app: valid for the API');
{
  const all = [...MODEL_TOOLS, ...bimToolSchemas()];
  let clean = null;
  try { clean = G.cleanTools(all); } catch (e) { clean = e.message; }
  ok(Array.isArray(clean) && clean.length === all.length, 'every modelling and BIM tool passes the server check', clean);
  ok(new Set(all.map((t) => t.name)).size === all.length, 'no name twice');
  ok(all.some((t) => t.name === 'offset_face') && all.some((t) => t.name === 'bim_build') && !all.some((t) => t.name === 'studio_view' || t.name === 'render_realistic'), 'the main tools are there; the views and the render are not Dravo BIM\'s');
  { const vb = fs.readFileSync(path.join(REPO, 'app/dravo-viewbar.js'), 'utf8'), rz = fs.readFileSync(path.join(REPO, 'app/dravo-realistic.js'), 'utf8');
    ok(/name: 'studio_view',[\s\S]{0,1200}input_schema: \{ type: 'object'[\s\S]{0,400}required: \['view'\]/.test(vb) && /api\.views\.list\(\)\.map\(\(v\) => v\.id\)/.test(vb), 'studio_view is the core\'s: every view that is there');
    ok(/name: 'render_realistic', addon: 'realistic'/.test(rz) && /asView\(\(\) => \{\s*if \(state\.enabled\) disableRealistic\(\);/.test(rz), 'render_realistic is Realistik\'s: a new sky does not drop the view'); }
  ok(/MODELLING RULES/.test(MODEL_PROMPT) && /METERS/.test(MODEL_PROMPT) && /dravo-oak-parquet/.test(MODEL_PROMPT), 'the modelling part: rules, units, materials');
  ok(/bim_architect/.test(BIM_PROMPT) && /SKETCH/.test(BIM_PROMPT), 'the BIM part: the stages');
  const json = JSON.stringify({ tools: G.cleanTools(all), system: [MODEL_PROMPT, BIM_PROMPT] }).length;
  ok(json < 64 * 1024, 'the whole registry is small enough to send each time', json);
}

section('views');
{
  const k = createKernel({ win: null, appReady: Promise.resolve(true), log: quiet });
  const log = [];
  k.views.register({ id: 'model', order: 20, enter: () => log.push('in:model'), leave: () => log.push('out:model') });
  k.views.register({ id: 'sketch', order: 10, enter: () => log.push('in:sketch') });
  const changes = []; k.bus.on('view.changed', (d) => changes.push(`${d.from}>${d.to}`));
  await k.views.set('model'); await k.views.set('sketch');
  ok(log.join() === 'in:model,out:model,in:sketch', 'leave the old view, then enter the new one', log);
  ok(changes.join() === 'null>model,model>sketch' && k.views.current() === 'sketch', 'view.changed and current()');
  ok(k.views.list().map((v) => v.id).join() === 'sketch,model', 'views by their order');
  let threw = false; try { await k.views.set('nope'); } catch { threw = true; }
  ok(threw, 'an unknown view is an error');
}

section('features offer each other an api, and clean up after themselves');
{
  const k = createKernel({ win: null, appReady: Promise.resolve(true), log: quiet });
  const target = new EventTarget();
  let heard = 0, stopped = 0;
  k.feature({ id: 'realistic', activate(a) {
    a.provide({ isOn: () => true });
    a.listen(target, 'ping', () => heard++);
    a.onStop(() => stopped++);
  } });
  let seen = null;
  k.feature({ id: 'studio', requires: ['realistic'], activate(a) { seen = a.use('realistic'); a.onStop(() => stopped++); } });
  await tick();
  ok(seen?.isOn?.() === true && k.use('realistic') === seen, 'use(id) gives what that feature provided');
  ok(k.use('nobody') === null, 'a feature that is not there is null');
  target.dispatchEvent(new Event('ping'));
  ok(heard === 1, 'listen() hears while the feature is on');
  await k.stop('realistic');
  target.dispatchEvent(new Event('ping'));
  ok(heard === 1 && stopped === 2, 'stopping takes its listeners away and runs onStop, the dependent one first', { heard, stopped });
  ok(k.use('realistic') === null && k.state('studio') === 'off', 'a stopped feature offers nothing');
  let undone = 0;
  k.feature({ id: 'broken', activate(a) { a.onStop(() => undone++); throw new Error('boom'); } });
  await tick();
  ok(k.state('broken') === 'failed' && undone === 1, 'a feature that fails to start undoes what it set up');
}

section('views: an owner says where it is');
{
  const k = createKernel({ win: null, appReady: Promise.resolve(true), log: quiet });
  let entered = 0;
  k.views.register({ id: 'model', enter: () => entered++ });
  await k.views.set('model', { already: true });
  ok(k.views.current() === 'model' && entered === 0, '{ already: true } sets current() without entering');
}

section('model.changed: from the model, through the kernel');
{
  const m = new Model();
  const win = new EventTarget();
  win.modelcraft = { model: m };
  const k = createKernel({ win, appReady: Promise.resolve(true), log: quiet });
  let n = 0;
  k.bus.on('model.changed', () => n++);
  const hadDispatch = globalThis.dispatchEvent;
  globalThis.dispatchEvent = (e) => win.dispatchEvent(e);   // the page's window, here
  try {
    m.change('a', (mm) => { mm.root.verts.set(1, [0, 0, 0]); });
    m.change('b', (mm) => { mm.root.verts.set(2, [1, 0, 0]); });
    await tick();
    ok(n === 1, 'two steps in one task are one event', n);
    m.change('nothing', () => {}); await tick();
    ok(n === 1, 'a change that makes no undo step is not heard', n);
    m.undo(); await tick();
    m.redo(); await tick();
    ok(n === 3, 'undo and redo are heard too', n);
    const other = new Model();
    other.change('elsewhere', (mm) => { mm.root.verts.set(1, [0, 0, 0]); }); await tick();
    ok(n === 3, "another model's change (a scratch model) is not the app's", n);
  } finally {
    if (hadDispatch) globalThis.dispatchEvent = hadDispatch; else delete globalThis.dispatchEvent;
  }
}

section('the Dravo features: no globals, no start-up timers, no polling, no reaching into Dravo CAD');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const files = ['app/dravo-realistic.js', 'app/dravo/addons/bim/bim.js', 'app/dravo/addons/bim/studio.js', 'app/dravo-welcome.js', 'app/dravo-ai.js'];
  for (const p of files) {
    const src = read(p);
    ok(/dravo\.feature\(\{\s*id: '[a-z-]+'/.test(src), `${p} is a kernel feature`);
    ok(!/window\.dravo(Bim|BimStudio|Realistic|Ai)\b/.test(src), `${p} sets and reads no window.dravo… global`);
    ok(!/setInterval\(/.test(src) && !/setTimeout\(init/.test(src), `${p} has no polling and no start-up timer`);
  }
  ok(!/view\.draw = /.test(read('app/dravo-realistic.js')), 'Realistik does not replace the view\'s draw() (it uses its draw hook)');
  const studio = read('app/dravo/addons/bim/studio.js'), embed = read('app/dravo/addons/bim/cad-embed.js');
  ok(!/contentDocument|contentWindow\.(dravoCad|document|location)/.test(studio), 'the studio does not reach into the Dravo CAD page');
  ok(!/parent\.document|parent\.MutationObserver/.test(embed), 'the Dravo CAD page does not reach into the Dravo page');
  const proto = (src) => Number(/(?:CAD_PROTO|PROTO) = (\d+)/.exec(src)?.[1]);
  ok(proto(studio) === 1 && proto(embed) === 1, 'both ends of the Dravo CAD bridge speak version 1');
  for (const cmd of ['show', 'tool', 'theme', 'reload']) ok(embed.includes(`d.cmd === '${cmd}'`) && studio.includes(`cmd: '${cmd}'`), `the bridge's "${cmd}" is sent and handled`);
  for (const type of ['ready', 'state', 'changed', 'reply']) ok(embed.includes(`type: '${type}'`) && studio.includes(`d.type === '${type}'`), `the bridge's "${type}" is sent and handled`);
}

section('project data: in the file, outside undo');
{
  ok(Object.keys(cleanExt({ 'ai-chat': { a: 1 }, Bad: 1, ['x'.repeat(41)]: 1, fn: () => 1, ...JSON.parse('{"__proto__": {"x": 1}}') })).join() === 'ai-chat', 'only lower-case ids and JSON values', cleanExt({ 'ai-chat': { a: 1 }, Bad: 1, fn: () => 1 }));
  ok(Object.keys(cleanExt({ a: 'x'.repeat(EXT_MAX), b: 1 })).join() === 'b', 'a value over the size limit is left out');
  ok(Object.keys(cleanExt([1, 2])).length === 0 && Object.keys(cleanExt(null)).length === 0, 'junk is nothing');

  const m = new Model();
  const win = { modelcraft: { model: m } };
  const k = createKernel({ win, appReady: Promise.resolve(true), log: quiet });
  let api = null;
  k.feature({ id: 'ai-chat', activate(a) { api = a; } });
  await tick();
  api.project.set({ messages: [{ role: 'user', text: 'salam' }] });
  ok(m.ext['ai-chat'].messages[0].text === 'salam' && m.dirty, 'set() keeps it in model.ext and marks the file changed');
  const got = api.project.get(); got.messages.push('x');
  ok(m.ext['ai-chat'].messages.length === 1, 'get() is a copy');
  m.change('a line', (mm) => { mm.root.verts.set(1, [0, 0, 0]); });
  m.undo();
  ok(m.ext['ai-chat']?.messages?.length === 1, 'undo leaves project data alone');
  const text = m.snapshot();
  ok(JSON.parse(text).ext['ai-chat'].messages[0].text === 'salam', 'it is in the saved file');
  ok(!('ext' in m.toJSON(true)), 'undo copies do not carry it');
  const m2 = new Model(); m2.load(JSON.parse(text));
  ok(m2.ext['ai-chat'].messages[0].text === 'salam', 'opening the file brings it back');
  const m3 = new Model(); m3.load({ ...JSON.parse(text), ext: { 'ai-chat': 1, BAD: 2 } });
  ok(Object.keys(m3.ext).join() === 'ai-chat', "a file's data is checked when opened");
  api.project.set(null);
  ok(!('ai-chat' in m.ext) && !('ext' in JSON.parse(m.snapshot())), 'set(null) removes it, and an empty ext is not written');
}

section('one AI request = one undo step');
{
  const m = new Model();
  m.change('before', (mm) => { mm.root.verts.set(1, [0, 0, 0]); });
  const top = m.lastStep();
  for (let i = 2; i < 6; i++) m.change('ai ' + i, (mm) => { mm.root.verts.set(i, [i, 0, 0]); });
  foldSteps(m, top, 'Dravo AI: four points');
  ok(m.undoStack.length === 2 && m.lastStep().label === 'Dravo AI: four points', 'the steps of a request fold into one', m.undoStack.map((s) => s.label));
  m.undo();
  ok(m.root.verts.size === 1 && m.root.verts.has(1), 'one Ctrl+Z takes the whole request back, and nothing before it');
  const m2 = new Model(); const t2 = m2.lastStep();
  foldSteps(m2, t2, 'nothing'); ok(m2.undoStack.length === 0, 'a request that changed nothing makes no step');
}

section('attachments');
{
  ok(A.kindOf({ name: 'plan.png', type: 'image/png', size: 9e6 }).kind === 'image', 'an image (scaled down before sending)');
  ok(A.kindOf({ name: 'brief.pdf', type: 'application/pdf', size: 1e6 }).kind === 'pdf', 'a PDF');
  ok(A.kindOf({ name: 'big.pdf', type: 'application/pdf', size: 21 * 1024 * 1024 }).error === 'dravo.ai.file.too_big', 'a PDF over 20 MB is refused');
  ok(A.kindOf({ name: 'site.dxf', type: '', size: 1e5 }).kind === 'text', 'a DXF is read as text');
  ok(A.kindOf({ name: 'notes.md', type: 'text/markdown', size: 100 }).kind === 'text', 'a text file');
  ok(A.kindOf({ name: 'model.skp', type: 'application/octet-stream', size: 100 }).error === 'dravo.ai.file.unsupported', 'other files are refused, with a reason');
  const files = [{ kind: 'image', name: 'a.png', bytes: 10, block: { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AA==' } } }];
  const turn = A.userTurn('model it', files);
  ok(turn.content[0].type === 'image' && turn.content.at(-1).text === 'model it', 'files first, then the words');
  ok(typeof A.userTurn('hi').content === 'string', 'no files: plain text');
  const kept = A.turnForSaving('model it', files);
  ok(kept.files[0].name === 'a.png' && !JSON.stringify(kept).includes('AA=='), "the project keeps the file's name, not its bytes");
  ok(A.ATTACH_LIMITS.imageBytes <= G.AI_LIMITS.imageBytes && A.ATTACH_LIMITS.pdfBytes <= G.AI_LIMITS.pdfBytes && A.ATTACH_LIMITS.files <= G.AI_LIMITS.files, 'the page asks no more than the server allows');
}

section('the BIM building as editable geometry');
{
  // a box of triangles (two per side); the front side (y = 0) red, the rest grey, its front split in two colours on one plane
  const box = (w, d, h, front = '#c0392b', rest = '#cccccc') => {
    const P = (x, y, z) => [x * w, y * d, z * h];
    const quads = [
      [[P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)], front], [[P(1, 1, 0), P(0, 1, 0), P(0, 1, 1), P(1, 1, 1)], rest],
      [[P(0, 1, 0), P(0, 0, 0), P(0, 0, 1), P(0, 1, 1)], rest], [[P(1, 0, 0), P(1, 1, 0), P(1, 1, 1), P(1, 0, 1)], rest],
      [[P(0, 1, 0), P(1, 1, 0), P(1, 0, 0), P(0, 0, 0)], rest], [[P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], rest],
    ];
    return quads.flatMap(([q, color]) => [{ loops: [[q[0], q[1], q[2]]], color }, { loops: [[q[0], q[2], q[3]]], color }]);
  };
  const m = new Model();
  let top, storey, wallIid, built;
  m.change('import', (mm) => {
    top = mm.newDef('group', 'BIM — Dravo');
    const proj = mm.newDef('group', 'Project'), bld = mm.newDef('group', 'Building');
    storey = mm.newDef('group', '1-ci mərtəbə');
    const wall = meshDef(mm, box(4, 0.3, 3), 'Divar');
    const tiles = meshDef(mm, [{ loops: [[[0, 0, 0], [1, 0, 0], [1, 1, 0]]], color: '#ff0000' }, { loops: [[[0, 0, 0], [1, 1, 0], [0, 1, 0]]], color: '#0000ff' }], 'Döşəmə');
    mm.place(mm.root, top.id, translation([10, 0, 0]));
    mm.place(top, proj.id, translation([1, 0, 0]));
    mm.place(proj, bld.id, translation([0, 2, 0]));
    const si = mm.place(bld, storey.id, translation([0, 0, 3]));
    mm.defs.get(bld.id).insts.get(si).name = '1-ci mərtəbə';
    wallIid = mm.place(storey, wall.id, translation([0, 0, 0]));
    const ti = mm.place(storey, tiles.id, translation([5, 0, 0]));
    mm.toMesh(storey, wallIid); mm.toMesh(storey, ti);
    let threw = false;
    try { BE.makeEditable(mm, mm.newDef('group', 'loose')); } catch { threw = true; }
    ok(threw, 'an unplaced group is refused (fromMesh would tidy it away)');
    built = BE.makeEditable(mm, top);
  });
  const lvl1 = [...top.insts.values()];
  ok(lvl1.length === 1 && m.defs.get(lvl1[0].def).name === '1-ci mərtəbə' && lvl1[0].name === '1-ci mərtəbə', 'Project and Building are lifted away: the storey sits right under the building', lvl1.map((i) => m.defs.get(i.def).name));
  ok(lvl1[0].m[12] === 1 && lvl1[0].m[13] === 2 && lvl1[0].m[14] === 3, 'the storey keeps its place (the lifted placements are composed)', lvl1[0].m.slice(12, 15));
  const parts = [...m.defs.get(lvl1[0].def).insts.values()].map((i) => m.defs.get(i.def));
  ok(parts.every((d) => d && !d.mesh), 'no element is a mesh any more');
  const wall = parts.find((d) => d.name === 'Divar'), tiles = parts.find((d) => d.name === 'Döşəmə');
  ok(wall.faces.size === 6, 'a wall of 12 triangles is 6 faces again', wall.faces.size);
  ok([...wall.faces.values()].filter((f) => f.color === '#c0392b').length === 1, 'its red side is one red face');
  ok(tiles.faces.size === 2, 'two coplanar triangles of different paint stay two faces', tiles.faces.size);
  ok(built.elements === 2 && built.triangles >= 14, 'the report counts elements and triangles', built);
  const sig = BE.bimSignature(m, top);
  ok(sig === BE.bimSignature(m, top), 'the signature is stable');
  m.change('move', () => { [...m.defs.get(lvl1[0].def).insts.values()][0].m[12] += 0.5; });
  ok(BE.bimSignature(m, top) !== sig, 'moving a part inside changes it');
  m.undo();
  ok(BE.bimSignature(m, m.defs.get(top.id)) === sig, 'undo brings it back');
  {
    const { takeIdBlock } = await imp('app/ids-mc.js'), again = new Model();
    again.load(JSON.parse(JSON.stringify(m.toJSON())));
    takeIdBlock(again);
    ok(BE.bimSignature(again, again.defs.get(top.id)) === sig, "a file saved and opened again was not edited (its id counters are this session's)");
  }
}

section('one name: Dravo');
{
  const { dravoName, dravoNames } = await imp('app/dravo/brand.js');
  ok(dravoName('3DGEN memarı: hazır · 3DGEN.studio') === 'Dravo BIM memarı: hazır · Dravo CAD', "the engine's own words come under Dravo's name");
  const r = dravoNames({ ok: true, reply: '3DGEN built it', list: ['3dgen'], n: 2, 'key-3DGEN': 1 });
  ok(r.reply === 'Dravo BIM built it' && r.list[0] === 'Dravo BIM' && r.n === 2 && 'key-3DGEN' in r, 'every string in a tool result, keys left alone');
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const userFacing = ['app/dravo/addons/bim/bim.js', 'app/dravo/addons/bim/studio.js', 'app/dravo-ai.js', 'app/dravo/addons/bim/ai.js', 'app/dravo/ai/model-tools.js',
    'app/dravo/addons/smeta/smeta.js', 'app/dravo/addons/smeta/ai.js', 'app/dravo/addons/smeta/words.js',
    ...['az', 'en', 'ru', 'tr'].map((l) => `app/dravo/lang/${l}.json`)];
  for (const p of userFacing) {
    // what may still say it: the pattern that knows an old file's building ("BIM — 3DGEN") and comments about it
    const lines = read(p).split('\n').filter((l) => /3DGEN/i.test(l) && !/isBimName|BIM — \(Dravo\|3DGEN\)|before the rename/.test(l));
    ok(!lines.length, `${p} says Dravo, not 3DGEN`, lines[0]);
  }
  const C = await imp('app/dravo/addons/bim/concept.js');
  ok(C.roleOf('BIM — Dravo') === 'bim' && C.roleOf('BIM — 3DGEN') === 'bim', "the building's group is known by its new name and in older files by the old one");
}

section("Dravo's language files");
{
  const dir = path.join(REPO, 'app/dravo/lang');
  const read = (l) => JSON.parse(fs.readFileSync(path.join(dir, l + '.json'), 'utf8'));
  const en = read('en'), keys = Object.keys(en).filter((k) => !k.startsWith('@'));
  ok(keys.length > 50 && keys.every((k) => /^(dravo|input\.cmd|render\.mat(?:cat)?)\.[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(k)), 'every key is a dravo.* key, names a core command the core has no text for, or a material');
  const fills = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const l of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5))) {
    const j = read(l);
    const missing = keys.filter((k) => typeof j[k] !== 'string' || !j[k].trim());
    ok(!missing.length, `${l}: every key`, missing.slice(0, 5));
    const wrong = keys.filter((k) => j[k] && fills(j[k]) !== fills(en[k]));
    ok(!wrong.length, `${l}: the same fills as English`, wrong.slice(0, 5));
  }
  const used = new Set();
  for (const f of ['app/dravo-ai.js', 'app/dravo/ai/attachments.js']) for (const m of fs.readFileSync(path.join(REPO, f), 'utf8').matchAll(/(?:T\(\s*'|dravo\.ai\.)([a-z0-9_.]+)/g)) used.add(m[1].replace(/^dravo\.ai\./, ''));
  const absent = [...used].filter((k) => !/\.$/.test(k) && !(('dravo.ai.' + k) in en) && !/^(tool|prompt)/.test(k));
  ok(!absent.length, 'every key the AI panel uses is in en.json', absent);
}

section('the page');
{
  const d = JSON.parse(fs.readFileSync(path.join(REPO, 'app/dravo.json'), 'utf8'));
  ok(d.css.includes('dravo/dravo.css'), "the kernel's stylesheet is in the Dravo manifest");
  ok(Object.values(Z).every((v, i, a) => !i || v > a[i - 1]), 'the layer scale goes up: hud < dock < panel < drawer < overlay < modal < toast');
  const css = fs.readFileSync(path.join(REPO, 'app/dravo/dravo.css'), 'utf8');
  ok(Object.entries(Z).every(([k, v]) => css.includes(`--dv-z-${k}: ${v};`)), 'the stylesheet has the same scale');
}

section('countries: units, currency, standards');
{
  const R = await imp('app/dravo/regions.js');
  ok(R.regionFor('az') === 'az' && R.regionFor('en-US') !== undefined && R.regionFor('xx') === 'other', 'a language gives a default country');
  ok(R.unitFor('us', 'm') === 'ft-in' && R.unitFor('us', 'mm') === 'in' && R.unitFor('az', 'mm') === 'mm', 'imperial countries draw in feet and inches');
  const az = R.regionTerms('az');
  ok(az.currency === 'AZN' && /AzDTN/.test(az.standard) && az.measure === 'metric' && az.country === 'az', 'Azerbaijan: AZN, AzDTN, metric', az);
  ok(R.regionTerms('nowhere').country === 'other', 'an unknown country is "other"');
  ok(Object.values(R.REGIONS).every((r) => r.name && r.currency && r.standard && r.locale), 'every country has a name, currency, standard and locale');
}

section('references: files the project keeps for the AI');
{
  const F = await imp('app/dravo/references.js');
  const zlib = await import('node:zlib');
  const file = (name, body, type = '') => new File([body], name, { type });
  const err = async (p) => { try { await p; return null; } catch (e) { return e.user ? e.message : 'not-user:' + e.message; } };
  const csv = await F.readReference(file('qiymet.csv', 'Ad;Qiymət\nBeton;145\n'), 'price');
  ok(csv.type === 'text' && csv.role === 'price' && csv.data === 'Ad;Qiymət\nBeton;145', 'a CSV is kept as its text');
  const pdf = await F.readReference(file('norm.pdf', '%PDF-1.4 x', 'application/pdf'), 'norm');
  ok(pdf.type === 'pdf' && pdf.role === 'norm' && Buffer.from(pdf.data, 'base64').toString() === '%PDF-1.4 x', 'a PDF is kept as base64');
  ok(/köhnə \.xls/.test(await err(F.readReference(file('a.xls', 'x')))), 'an old .xls is refused, with what to do');
  ok(/köhnə \.doc/.test(await err(F.readReference(file('a.doc', 'x')))), 'an old .doc is refused');
  ok(/dəstəklənmir/.test(await err(F.readReference(file('a.exe', 'x')))), 'another kind is refused');
  ok(/mətn tapılmadı/.test(await err(F.readReference(file('a.txt', '   ')))), 'an empty file is refused');
  ok((await F.readReference(file('a.txt', 'x'), 'bogus')).role === 'price', 'an unknown role is a price list');
  // a ZIP, one entry stored and one deflated, read from its central directory
  const entry = (name, data, deflate) => ({ name: Buffer.from(name), raw: Buffer.from(data), body: deflate ? zlib.deflateRawSync(Buffer.from(data)) : Buffer.from(data), method: deflate ? 8 : 0 });
  const es = [entry('word/document.xml', '<w:document/>', true), entry('docProps/app.xml', '<x/>', false)];
  const locals = [], central = [];
  let off = 0;
  for (const e of es) {
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(e.method, 8); h.writeUInt32LE(e.body.length, 18); h.writeUInt32LE(e.raw.length, 22); h.writeUInt16LE(e.name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(e.method, 10); c.writeUInt32LE(e.body.length, 20); c.writeUInt32LE(e.raw.length, 24); c.writeUInt16LE(e.name.length, 28); c.writeUInt32LE(off, 42);
    locals.push(h, e.name, e.body); central.push(c, e.name); off += 30 + e.name.length + e.body.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(es.length, 8); end.writeUInt16LE(es.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  const zip = Buffer.concat([...locals, cd, end]);
  const files = await F.unzip(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.length));
  const dec = (b) => new TextDecoder().decode(b);
  ok(dec(files.get('word/document.xml')) === '<w:document/>' && dec(files.get('docProps/app.xml')) === '<x/>', 'a ZIP: stored and deflated entries both read');
  ok((await F.unzip(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.length), (n) => n.startsWith('word/'))).size === 1, 'only the wanted entries are read');
  ok(/ZIP deyil/.test(await err(F.unzip(new ArrayBuffer(40)))), 'not a ZIP: said so');
  const wired = F.wireRefs([{ ...csv, bytes: 9, chars: 3 }], { countryName: 'Azərbaycan' });
  ok(wired.length === 1 && wired[0].country === 'Azərbaycan' && !('bytes' in wired[0]) && wired[0].data === csv.data, 'a request carries name, role, type, data and the country');
  const ui = fs.readFileSync(path.join(REPO, 'app/dravo-references.js'), 'utf8');
  ok(/project\.update|project\.set/.test(ui) && ui.includes("emit('references.changed'"), 'the references are project data and say when they change');
  const ai = fs.readFileSync(path.join(REPO, 'app/dravo-ai.js'), 'utf8');
  ok(/const refs = dravo\.use\('references'\)\?\.wire\?\.\(\) \|\| \[\]/.test(ai) && /messages: turn, refs,/.test(ai), 'the AI request carries the references, the same ones all through it');
}

section('the shell: header, settings, small screens, a size typed wrong');
{
  const Sh = await imp('app/dravo-shell.js');
  ok(Sh.extentOf({ min: [0, 0, 0], max: [60004, 4, 0] }) === 60004 && Sh.extentOf(null) === 0, 'the extent is the longest side');
  ok(Sh.fmtLength(60004) === '60 km' && Sh.fmtLength(250) === '250 m', 'lengths read as m or km');
  ok(Sh.SIZE_LIMIT_M === 5000 && Sh.NARROW.includes('1279.98px'), 'warns past 5 km; folds below 1280 px');
  const src = fs.readFileSync(path.join(REPO, 'app/dravo-shell.js'), 'utf8');
  ok(/'project\.fresh'/.test(src), 'a big file opened is not taken for a typing mistake');
  ok(!/ANTHROPIC_API_KEY\b[^']*\$\{/.test(src) && src.includes("fetch('/api/dravo/status'"), 'settings read the status route, not a key');
  ok(/api\.onStop\(/.test(src) && /mark\.replaceWith\(b\)/.test(src), 'stopping the shell puts the header buttons back');
  const man = JSON.parse(fs.readFileSync(path.join(REPO, 'app/dravo.json'), 'utf8'));
  const order = man.scripts.map((s) => s.src);
  ok(order.includes('dravo-shell.js') && order.includes('dravo-references.js'), 'the shell and the references are on the page');
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  ok(!/slots\.add\('header'/.test(read('app/dravo-realistic.js')) && !/slots\.add\('header'/.test(read('app/dravo/addons/bim/bim.js')), 'Realistik and BIM have no header buttons (the view switch has them)');
}

section('one loader: the Dravo mark, on every wait');
{
  const L = await imp('app/dravo/loader.js');
  ok(typeof L.busy === 'function' && typeof L.ripple === 'function', 'the loader offers busy() and ripple()');
  const css = fs.readFileSync(path.join(REPO, 'app/dravo/loader.js'), 'utf8'), embed = fs.readFileSync(path.join(REPO, 'app/dravo/addons/bim/cad-embed.css'), 'utf8');
  const gem = 'polygon(22% 12%, 78% 12%, 100% 38%, 50% 88%, 0% 38%)';
  ok(css.includes(gem) && embed.includes(gem), 'the shapes behind the mark have its outline, in the app and in Dravo CAD');
  ok(!/3DGEN-logo|tdg-logo\.svg/.test(css), 'no 3DGEN logo in it');
  const k = read('app/dravo/kernel.js');
  ok(/'cc-busy'/.test(k) && /busy/.test(k), 'the core says when it waits (cc-busy), the kernel shows the loader');
  for (const p of ['app/file-open-ui.js', 'app/import-ui.js']) ok(read(p).includes("'cc-busy'"), p + ' says when it waits');
  function read(p) { return fs.readFileSync(path.join(REPO, p), 'utf8'); }
}

section('Dravo Factory and Dravo Kitchen: two views, by message only, in Dravo\'s look');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const F = await imp('app/dravo-factory.js');
  ok(F.themeOf('model') === 'dark' && F.themeOf('paper') === 'light', "Dravo's space is the studio's theme");
  ok(F.langOf('az') === 'az' && F.langOf('ru') === 'ru' && F.langOf('tr') === 'az' && F.langOf('ar') === 'en', 'languages the studio has go as they are, others to the nearest');
  const src = read('app/dravo-factory.js'), embed = read('app/dravo-factory-embed.js'), css = read('app/dravo-factory-embed.css');
  ok(/dravo\.feature\(\{ id: 'studios', requires: \['viewbar', 'core'\]/.test(src) && !/use\('studio'\)/.test(src), 'a kernel feature on the shared core and view switch, not on Dravo BIM');
  ok(!/contentDocument|contentWindow\.(?!postMessage)/.test(src), 'it does not reach into the studio\'s page');
  ok(/if \(!which \|\| e\.origin !== originOf\(which\)\) return;/.test(src) && /HOSTS\.indexOf\(e\.origin\) < 0/.test(embed), "both ends check where a message comes from (each studio: its own server's origin)");
  ok(!/parent\.document/.test(embed), 'the studio\'s page does not reach into Dravo');
  for (const n of ['Dravo Factory', 'Dravo Kitchen']) ok(embed.includes(n) && src.includes(n), n + ' is its name');
  ok(/--accent: #DF7F5F/.test(css) && /--accent: #D97757/.test(css) && /\.accent-button \{ display: none/.test(css), "one accent, Dravo's, in both themes");
  ok(css.includes('polygon(22% 12%, 78% 12%, 100% 38%, 50% 88%, 0% 38%)'), "the studio's loader has the Dravo mark's shapes");
  const studio = read('app/dravo/addons/bim/studio.js');
  { const vb = fs.readFileSync(path.join(REPO, 'app/dravo-viewbar.js'), 'utf8');
    ok(/api\.views\.list\(\)\.filter\(\(v\) => v\.icon \|\| v\.id === cur\)/.test(vb) && /views\.changed/.test(vb) && !/addView/.test(studio) && /requires: \['bim', 'viewbar'\]/.test(studio), "the view switch is the core's: every add-on's views, Dravo BIM's among them"); }
  const man = JSON.parse(read('app/dravo.json')).scripts.map((s) => s.src);
  ok(man.indexOf('dravo-factory.js') > man.indexOf('dravo-viewbar.js'), 'on the page after the view switch');
  for (const set of ['orange-black', 'orange-white', 'monochrome-black', 'monochrome-white'])
    for (const ico of ['bim-view-factory', 'bim-view-kitchen']) ok(fs.existsSync(path.join(REPO, 'sketchup-inspired-svg-icon-pack/icons', set, ico + '.svg')), `its icon ${set}/${ico}`);
}

section('Dravo AI drives Dravo Factory and Dravo Kitchen: tools, prompt, one answer per call');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const F = await imp('app/dravo-factory.js');
  const names = F.FACTORY_TOOLS.map((t) => t.name);
  for (const n of ['factory_state', 'factory_set', 'factory_command', 'factory_production', 'factory_materials', 'kitchen_state', 'kitchen_set', 'kitchen_command', 'kitchen_production', 'studio_to_model'])
    ok(names.includes(n), `the AI has ${n}`);
  ok(F.FACTORY_TOOLS.every((t) => /^[a-z][a-z0-9_]{0,63}$/.test(t.name) && t.input_schema?.type === 'object' && t.description.length > 30 && ['read', 'edit'].includes(t.group)),
    'every tool: a name the API takes, an object schema, a description, read or edit');
  ok(names.every((n) => F.FACTORY_PROMPT.includes(n) || /^factory_(materials)$/.test(n)) && F.FACTORY_PROMPT.includes('dravo_view'), 'the prompt tells the AI how to use them');
  ok(new Set(names).size === names.length, 'no tool twice');
  const src = read('app/dravo-factory.js'), embed = read('app/dravo-factory-embed.js');
  ok(/if \(d\.type === 'result'\) \{ const c = calls\.get\(d\.id\); if \(c && c\.which === which\)/.test(src), 'an answer counts only from the studio it was asked of');
  ok(/setTimeout\(\(\) => \{ calls\.delete\(id\); reject/.test(src), 'a call the studio never answers ends');
  ok(/api\.views\.current\(\) !== which\) await api\.views\.set\(which\)/.test(src), 'the studio comes on screen while the AI works in it');
  ok(/d\.cmd === 'call'\) call\(/.test(embed) && /window\.__dravoStudio/.test(embed), "the studio's page passes calls to the studio's own commands");
  ok(/dravo\.scene\.insertGlb\(new Uint8Array\(r\.glb\)/.test(src) && /model\.change\(name,/.test(read('app/dravo-core.js')) && /editable = makeEditable\(m, made\.def\)/.test(read('app/dravo-core.js')), "a product comes into the model as one undo step (the shared core's insertGlb), editable like the BIM building");
  ok(/try \{ return await runTool\(def\.name, input \|\| \{\}\); \}\s*catch \(e\) \{ return \{ ok: false, error:/.test(src), 'a failing tool answers the AI with the error');
}

section('Dravo Render: a third studio view on its own server; Dravo AI drives it');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const F = await imp('app/dravo-factory.js');
  const src = read('app/dravo-factory.js'), embed = read('app/dravo-factory-embed.js'), css = read('app/dravo-render-embed.css');
  ok(/renderstudio: \{ server: 'render', path: '', label: 'Render Studio', name: 'Dravo Render'/.test(src), "its view is 'renderstudio' (Realistik stays the model's own 'render' view)");
  ok(/fetch\(`\/api\/studio\/\$\{server\}\/start`/.test(src) && /if \(!st\.set\[v\.server\]\) continue;/.test(src), 'each studio starts on its own server, and is offered only when that server is set up');
  const names = F.RENDER_TOOLS.map((t) => t.name);
  for (const n of ['render_state', 'render_send_model', 'render_set', 'render_press', 'render_camera', 'render_environment', 'render_picture', 'render_open']) ok(names.includes(n), `the AI has ${n}`);
  ok(F.RENDER_TOOLS.every((t) => /^[a-z][a-z0-9_]{0,63}$/.test(t.name) && t.input_schema?.type === 'object' && t.description.length > 20 && ['read', 'edit'].includes(t.group)), 'every tool: a name the API takes, an object schema, a description');
  ok(names.every((n) => F.RENDER_PROMPT.includes(n)) && F.RENDER_PROMPT.includes('renderstudio'), 'the prompt tells the AI how to use them');
  ok(!names.some((n) => F.FACTORY_TOOLS.some((t) => t.name === n)), 'no name shared with the Factory tools');
  ok(/exportGltf\(mc\.model, \{ lights: false, cameras: false \}\)/.test(src) && /unit: 'm'/.test(src), 'the Dravo model goes as a GLB, in metres');
  ok(/if \(d\.type === 'ask'\) \{\s+if \(d\.what === 'ai'\) api\.use\('ai-chat'\)/.test(src) && /'dravo-ask'/.test(embed), "the studio's AI button opens Dravo AI: one assistant");
  ok(/STUDIO === 'render' \? 180000 : 15000/.test(embed) && /STUDIO === 'render' \? null : document\.getElementById\('root'\)/.test(embed), 'it waits for the world to be built');
  ok(/\.in-dravo \.eco-header, html\[data-dravo="render"\]\.in-dravo #eco-panel \{ display: none/.test(css) && /color: #DF7F5F !important/.test(css), "inside Dravo: Dravo's header and studios list, Dravo's colour, a plain title");
  ok(/renderstudio \(Dravo Render's separate studio/.test(read('app/dravo-shell.js')), 'dravo_view knows the view');
}

section('Dravo Sculpt: a studio view on its own origin, the model sent both ways, Dravo AI drives every tool');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const F = await imp('app/dravo-factory.js');
  const src = read('app/dravo-factory.js'), host = read('app/dravo-sculpt-host.js'), panel = read('app/dravo-sculpt-panel.js'), css = read('app/dravo-sculpt.css');
  ok(/sculpt: \{ server: 'sculpt', path: '', label: 'Sculpt', name: 'Dravo Sculpt'/.test(src) && /sculpt: 'Dravo Sculpt' \}/.test(src), "its view is 'sculpt', on its own server");
  const names = F.SCULPT_TOOLS.map((t) => t.name);
  for (const n of ['sculpt_state', 'sculpt_send', 'sculpt_to_model', 'sculpt_base_mesh', 'sculpt_stroke', 'sculpt_brush', 'sculpt_tools', 'sculpt_tool_schema', 'sculpt_tool']) ok(names.includes(n), `the AI has ${n}`);
  ok(F.SCULPT_TOOLS.every((t) => /^[a-z][a-z0-9_]{0,63}$/.test(t.name) && t.input_schema?.type === 'object' && t.description.length > 20 && ['read', 'edit'].includes(t.group)), 'every tool: a name the API takes, a schema, a description, a group');
  ok(names.every((n) => F.SCULPT_PROMPT.includes(n)) && /big masses first/.test(F.SCULPT_PROMPT) && /world bounds/.test(F.SCULPT_PROMPT), 'the prompt teaches the tools and how a sculptor works (masses, then forms, then detail; aim from the bounds)');
  ok(!names.some((n) => [...F.FACTORY_TOOLS, ...F.RENDER_TOOLS].some((t) => t.name === n)), 'no name shared with the other studios');
  ok(F.SCULPT_BRUSHES.join() === 'clay,grab,smooth,flatten,inflate,pinch' && /var BRUSHES = \['clay', 'grab', 'smooth', 'flatten', 'inflate', 'pinch'\]/.test(panel), 'the brushes are the same on both sides');
  ok(/exportGltf\(mc\.model, \{ lights: false, cameras: false, only \}\)/.test(src) && /only\?\.def\) gltf\.nodes\[0\]\.children\.push\(nodeFor\(only\.def/.test(read('app/io/gltf-write.js')), 'one selected object goes on its own, in its own coordinates');
  ok(/link\.shift = \[d\[0\], -d\[2\], d\[1\]\]/.test(src) && /mmul\(old\.m, translation\(\[-s\[0\], -s\[1\], -s\[2\]\]\)\)/.test(src) && /insts\.get\(link\.iid\)\.hidden = true/.test(src) && /editable: false/.test(src), 'it comes back where it was: the Mesh Editor\'s recentring undone, the old one hidden, one undo step');
  ok(/d\.what === 'back' && which === 'sculpt'/.test(src) && /addEventListener\('model-saved'/.test(host), "the studio's own Save button (Send to Dravo) brings it back");
  ok(/label: 'Dravo Sculpt-da yon'/.test(src), 'right-click: sculpt the selected object');
  {
    // decoration only: Dravo AI runs only the sculpting and painting tools; modelling, CAD and arbitrary code stay out
    const allow = (host.match(/var ALLOW = \[([^\]]*)\]/) || [])[1] || '';
    ok(/'modeler_sculpt_mesh'/.test(allow) && /'modeler_paint_texture'/.test(allow) && /'modeler_spawn_base_mesh'/.test(allow), 'its AI tools: sculpt, paint and the start shapes');
    ok(!/execute_babylon_code|babylon_mcp|cad_|create_wall|boolean_operation|generate_neural_mesh|generate_texture/.test(allow), 'no modelling, CAD parts or arbitrary code in Dravo Sculpt');
    ok(/if \(ALLOW\.indexOf\(name\) < 0\) throw/.test(host) && /if \(ALLOW\.indexOf\(name\) < 0 \|\| \(f &&/.test(host), 'the allow-list holds for running and for the list Dravo AI reads');
    ok(/name: 'sculpt_paint'/.test(src) && /name: 'modeler_paint_texture', args: \{ targetMesh: mesh/.test(src) && /decoration only/.test(src), 'Dravo AI paints too (sculpt_paint), and is told the studio is for decoration');
    ok(/#top-toolbar, #bottom-bar, #dockToolBarSlot/.test(css) && /\.floating-dialog/.test(css), "the Mesh Editor's own menus, dock and windows are hidden: Dravo's panel is all there is");
    ok(/tool: 'paint'/.test(panel) && /data-colour/.test(panel) && /PMODES = \['brush', 'eraser', 'smudge'\]/.test(panel) && /function setScene\(t\)/.test(host), 'the panel: Yon and Boya; the scene in Dravo\'s colours');
  }
  ok(/HOSTS\.indexOf\(e\.origin\) < 0\) return;/.test(host) && /e\.source !== window\.parent/.test(host), 'the bridge takes messages only from its Dravo parent');
  ok(/#dialog-ai-agent, #help-assistant/.test(css) && /case 'ai': return window\.__dravoSculptAsk/.test(panel), "its own AI agent is hidden; the panel's button opens Dravo AI: one assistant");
  ok(['az', 'en', 'ru', 'fa'].every((l) => new RegExp(`\\b${l}: \\{ nav: \\{ select: `).test(panel)) && /'\[' \|\| k === '\]'/.test(panel) && /k === 'q' \|\| k === 'Q'/.test(panel), 'the panel: four languages, keys for size, strength, symmetry and drawing');
  ok(/sculpt \(the Mesh Editor studio/.test(read('app/dravo-shell.js')), 'dravo_view knows it');
}

section('Dravo Sculpt in Dravo\'s own scene: its package, its forms, its strokes (H8)');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8'), PKG = 'app/dravo/addons/sculpt';
  const man = JSON.parse(read(PKG + '/addon.json'));
  ok(man.id === 'sculpt' && man.scripts.map((s) => s.src).join() === 'sculpt.js' && man.css.join() === 'sculpt.css' && JSON.parse(read('app/dravo.json')).addons.includes('dravo/addons/sculpt'), 'its manifest, and its folder in Dravo\'s list');
  const E = await imp(PKG + '/engine.js'), AI = await imp(PKG + '/ai.js'), W = await imp(PKG + '/words.js');
  const { makePrimitive } = await imp('app/mesh/primitives.js');
  // the forms: closed, the same on both sides, on the ground, as tall as asked
  for (const id of Object.keys(E.BASES)) {
    const m = E.makeBase(id, { size: 2 }), i = m.info(), b = m.bounds(), k = (x, y, z) => [x, y, z].map((v) => Math.round(v * 1e4) || 0).join(), set = new Set();
    for (let v = 0; v < m.nv; v++) set.add(k(...m.pos(v)));
    let odd = 0;
    for (let v = 0; v < m.nv; v++) { const p = m.pos(v); if (!set.has(k(-p[0], p[1], p[2]))) odd++; }
    ok(i.closed && i.volume > 0 && i.verts - i.edges + i.faces === 2 && !odd && Math.abs(b.min[2]) < 1e-9 && Math.abs(b.max[2] - 2) < 1e-6 && m.faceCount > 6000 && m.faceCount < 16000, `the form ${id}: one closed piece, symmetric, on the ground, 2 m tall`, [i.closed, i.volume, odd, b, m.faceCount]);
  }
  ok(Math.abs(E.makeBase('sphere').info().volume - Math.PI / 6) < 0.002, 'the clay sphere is a sphere');
  // an object of the model made fine: the same body, its edges still sharp
  const box = makePrimitive('cube', { size: 2 });
  E.refine(box, E.evenLength(box, 6000));
  let sharp = 0;
  for (let h = 0; h < box.nh; h++) if (!box.heDead(h) && box.edgeOf(h) === h && (box.hFl[h] & 8)) sharp++;
  ok(box.info().closed && Math.abs(box.info().volume - 8) < 1e-9 && box.faceCount > 3000 && box.faceCount <= 24000 && sharp >= 48, 'refine: a box in small triangles is the same box, its edges sharp', [box.faceCount, sharp]);
  // strokes
  const head = E.makeBase('head', { detail: 5000 }), a = E.anchors(head), vol = (m) => m.info().volume;
  ok(['top', 'bottom', 'front', 'back', 'left', 'right'].every((k) => a[k]) && Math.abs(a.left[0] + a.right[0]) < 1e-6, 'named points on the surface to aim by', a);
  const on = [a.back, [0, a.back[1], a.back[2] + 0.1]], add = head.clone(), take = head.clone();
  E.stroke(add, { brush: 'draw', points: on, radius: 0.06 }); E.stroke(take, { brush: 'draw', points: on, radius: 0.06, invert: true });
  ok(vol(add) > vol(head) && vol(take) < vol(head) && add.info().closed, 'a stroke adds clay, turned over it takes clay away', [vol(take), vol(head), vol(add)]);
  const g = head.clone(), r = E.stroke(g, { brush: 'grab', points: [a.top], delta: [0, 0, 0.1], radius: 0.1 });
  ok(r.moved > 0 && Math.abs(g.bounds().max[2] - 0.7) < 0.01, 'grab pulls the top up by what was asked', g.bounds().max[2]);
  const side = head.clone();
  E.stroke(side, { brush: 'inflate', points: [a.right], radius: 0.05, sym: 'x' });
  ok(Math.abs(side.bounds().min[0] + side.bounds().max[0]) < 1e-6, 'with symmetry on, both sides change alike');
  let threw = 0;
  for (const bad of [{ brush: 'saw', points: [a.top], radius: 1 }, { brush: 'clay', points: [], radius: 1 }]) try { E.stroke(head, bad); } catch { threw++; }
  ok(E.stray(head, [a.top, [9, 9, 9]], 0.05)?.i === 1 && E.stray(head, [a.top, a.front], 0.05) === null, 'a point far off the surface is found out');
  ok(threw === 2, 'an unknown brush and a stroke without points are refused');
  // colour: a plain paint becomes painted colour, so that a new colour covers it
  const red = makePrimitive('cube', {});
  for (let f = 0; f < 6; f++) red.setFaceMat(f, red.paintIndex('#ff0000'));
  ok(E.bakePaint(red) === 6 && !red.facePaint(0) && [...red.attrArray('color').slice(0, 3)].join() === '1,0,0' && E.bakePaint(red) === 0, 'plain paints are baked once');
  ok(E.fill(red, '#0000ff') > 0 && [...red.attrArray('color').slice(0, 3)].join() === '0,0,1', 'fill covers them');
  // Dravo AI
  const S = AI.sculptToolSchemas(), names = S.map((t) => t.name);
  ok(names.join() === 'sculpt_state,sculpt_base_mesh,sculpt_stroke,sculpt_paint,sculpt_detail,sculpt_start,sculpt_brush,sculpt_finish' && names.every((n) => AI.SCULPT_PROMPT.includes(n)), 'the AI\'s tools, each taught in the prompt', names);
  const refused = [{ brush: 'clay', points: [[0, 0]], radius: 1 }, { brush: 'clay', points: [[0, 0, 'x']], radius: 1 }, { brush: 'clay', points: [[0, 0, 0]] }, { brush: 'grab', points: [[0, 0, 0]], radius: 1 }, { brush: 'clay', points: [[0, 0, 0]], radius: 1, strength: 4 }].filter((x) => { try { AI.checkStroke(x); return false; } catch { return true; } });
  ok(refused.length === 5 && AI.checkStroke({ brush: 'grab', points: [[0, 0, 0]], radius: 1, delta: [0, 0, 1] }), 'what the AI gives is checked before the model is touched');
  // the words: every language has every one
  const keys = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, at + k + '.') : [at + k])).sort().join();
  ok(Object.entries(W.WORDS).every(([, o]) => keys(o) === keys(W.WORDS.az)) && Object.keys(E.BASES).every((k) => W.WORDS.az.base[k]), 'its words: the same in every language');
  // one sculptor on the screen: the Mesh Editor steps back when the package is here
  const fac = read('app/dravo-factory.js'), core = read('app/dravo-core.js'), ws = read('app/ws-sculpt.js');
  ok(/st\.sculptTools = st\.set\.sculpt && !own\.sculpt;/.test(fac) && /addon = extra && id !== 'renderstudio' \? `\$\{id\}studio` : id;/.test(fac) && /extra \? \{ icon: null, label: extra\.label \}/.test(fac) && /label: 'Mesh Editor'/.test(fac), 'the Mesh Editor studio: only a command of the Addon menu then, without AI tools');
  ok(/u\.present \|\| this\.noFade/.test(read('app/view3d.js')) && /view\.noFade = true/.test(read('app/dravo-realistic.js')) && /view\.noFade = false/.test(read('app/dravo-realistic.js')), 'in the realistic view nothing fades round the object being sculpted');
  ok(/a\.on \? ':not\(\.dv-start-card\)' : ''/.test(read('app/dravo-addons.js')), 'the start page keeps every card, whatever work mode was on last');
  const H = await imp('app/dravo-hybrid.js');
  ok(H.WORK_START.sculpt.view === 'model' && H.WORK_START.sculpt.panel === 'sculpt', 'the work mode "sculpture" starts in the scene with the panel');
  ok(/camera: true/.test(ws) && /ws !== 'model' && typeof m\.setWorkspace/.test(core) && /getWorkspace\(ST\.wsId\)\.camera/.test(read('app/modelcraft.js')), 'orbit, pan and zoom work while sculpting; another tool closes it first');
}

section('Dravo Render in Dravo\'s own scene: its places, its light, its cameras (H8)');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8'), PKG = 'app/dravo/addons/render';
  const man = JSON.parse(read(PKG + '/addon.json'));
  ok(man.id === 'render' && man.scripts.map((s) => s.src).join() === 'render.js' && man.css.join() === 'render.css' && JSON.parse(read('app/dravo.json')).addons.includes('dravo/addons/render'), 'its manifest, and its folder in Dravo\'s list');
  const E = await imp(PKG + '/engine.js'), AI = await imp(PKG + '/ai.js'), W = await imp(PKG + '/words.js');
  const box = { min: [1, 2, -0.4], max: [11, 10, 6] }, site = E.siteOf(box);
  ok(site.floor === 0 && site.center.join() === '6,6' && site.clear > Math.hypot(10, 8) / 2, 'the place stands on the ground, round the model', site);
  // the places: photographs of real ones, each with its light; the studio is the only one without
  const all = Object.keys(E.WORLDS), bake = read('devshell/places/bake.py'), photos = all.filter((k) => k !== 'blank').map((k) => E.WORLDS[k].photo);
  ok(!E.WORLDS.blank.photo && photos.length >= 25 && photos.every(Boolean) && new Set(photos).size === photos.length && photos.every((p) => bake.includes(`'${p}'`)), 'every place but the studio is a photograph of its own, made by devshell/places/bake.py', photos.length);
  ok(all.slice(1).every((k) => E.WORLDS[k].group && (E.WORLDS[k].weathers || []).every((w) => E.WEATHERS.includes(w)) && E.weathersOf(E.WORLDS[k]).length) && E.weathersOf(E.WORLDS.blank).join() === 'clear', 'each says of what kind it is and in which weather it is seen');
  ok(['winter', 'snow', 'rain', 'fog', 'clear'].every((w) => [false, true].every((night) => { const k = E.placeAt('meadow', { weather: w, night }), p = E.WORLDS[k]; return E.weathersOf(p).includes(w) && E.isNight(p) === night; })), 'every weather has its place, by day and by night');
  ok(E.placeAt('baku') === 'baku' && E.placeAt('baku', { night: true }) === 'bakunight' && E.WORLDS[E.placeAt('bakunight', { night: false })].town === 'baku' && E.placeAt('meadow', { moment: 'golden' }) === 'dawn' && E.placeAt('blank') === 'blank', 'a place asked for at another hour: one of its town, then of its kind');
  ok(E.placeAt('meadow', { weather: 'winter' }, (k) => k === 'snowhill') === 'snowhill' && E.placeAt('meadow', { weather: 'winter' }, () => false) === 'meadow', 'only the places on this computer; none of them: it stays');
  ok(Math.abs(E.facing(0.5, [0, -50, 0], [0, 0, 0]) + 90) < 1 && all.filter((k) => E.WORLDS[k].face != null).every((k) => Math.abs(E.facing(E.WORLDS[k].face, [30, -40, 2], [0, 0, 2])) <= 180), 'what a place is known by can be turned into the view');
  ok(E.siteFits(site, site) && !E.siteFits(site, E.siteOf({ min: [1, 2, 0], max: [31, 40, 6] })) && E.siteOf({ min: [0, 0, 3], max: [1, 1, 4] }).floor === 3, 'a model that outgrew its place gets a new one');
  // the light
  const sun = { month: 6, day: 21, lat: 40.4, lon: 49.9, tz: 4 }, { sunPosition } = await imp('app/sun.js'), alt = (h) => sunPosition({ ...sun, hour: h }).altitude;
  ok(Math.abs(alt(E.hourFor(sun, 'golden')) - 7) < 1 && Math.abs(alt(E.hourFor(sun, 'morning')) - 16) < 1 && E.hourFor(sun, 'morning') < 12 && E.hourFor(sun, 'golden') > 12 && alt(E.hourFor(sun, 'dusk')) < 0, 'the moments of a day are where the sun stands so');
  const day = E.lightAt(60), night = E.lightAt(-20), grey = E.lightAt(60, { cloud: 1 });
  ok(day.sunIntensity > grey.sunIntensity * 3 && night.night === 1 && day.night === 0 && [day, night, grey].every((l) => l.grad.length === 4 && l.grad.every((c) => /^#[0-9a-f]{6}$/.test(c)) && Number.isInteger(l.sunColor)), 'clouds take the sun away, the night lights the windows');
  const turned = (dir, deg) => { const a = -deg * Math.PI / 180; return [dir[0] * Math.cos(a) - dir[1] * Math.sin(a), dir[0] * Math.sin(a) + dir[1] * Math.cos(a)]; };
  ok([[20, -15], [-20, -3], [2, 30]].every((eye) => { const s = turned([0, 1], E.sunBehind([0, 1, 0.5], eye, [0, 0])), l = Math.hypot(...eye); return (s[0] * eye[0] + s[1] * eye[1]) / l > 0.85; }), 'the sun can be turned behind the camera');
  // the cameras
  for (const id of Object.keys(E.SPOTS).filter((s) => s !== 'inside')) {
    const c = E.spot(id, box, { fov: 35, aspect: 1.5 }), f = [0, 1, 2].map((k) => c.target[k] - c.eye[k]), L = Math.hypot(...f), z = f.map((v) => v / L), x = [z[1], -z[0], 0].map((v) => v / Math.hypot(z[0], z[1])), y = [x[1] * z[2], -x[0] * z[2], x[0] * z[1] - x[1] * z[0]], t = Math.tan((c.fov * Math.PI) / 360);
    let out = 0;
    for (const p of [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [box[i & 1 ? 'max' : 'min'][0], box[i & 2 ? 'max' : 'min'][1], box[i & 4 ? 'max' : 'min'][2]])) { const q = p.map((v, k) => v - c.eye[k]), dot = (a) => a[0] * q[0] + a[1] * q[1] + a[2] * q[2], d = dot(z); if (d <= 0 || Math.abs(dot(x)) > d * t * 1.5 || Math.abs(dot(y)) > d * t) out++; }
    ok(!out && c.eye[2] > 0, `the position ${id} sees the whole model`, [out, c]);
  }
  // a person's look, and the circle no camera leaves
  const c0 = E.spot('corner', box, { fov: 35, aspect: 1.5 }), away = Math.hypot(c0.eye[0] - 6, c0.eye[1] - 6), ring = E.circleOf(box, 1.5);
  ok(Math.abs(away - 50) < 0.5 && Math.abs(c0.eye[2] - 1.65) < 0.01 && ring.r >= 50 && E.circleOf({ min: [0, 0, 0], max: [140, 40, 60] }, 1.5).r > 60, 'a building is seen from 50 m off at eye height; a very big one from further', [away, c0.eye[2], ring.r]);
  ok([[400, 0, 3], [0, -90, 200], [6, 6, 500], [40, 40, -8], [20, 8, 2]].every((p) => { const q = E.keepIn(p, ring); return Math.hypot(q[0] - ring.center[0], q[1] - ring.center[1], q[2] - ring.center[2]) <= ring.r * 1.01 && q[2] >= ring.center[2] + 0.49; }) && E.keepIn([20, 8, 2], ring).join() === '20,8,2', 'no camera leaves the circle, a drone\'s neither, nor goes into the ground');
  const small = E.spot('corner', { min: [0, 0, 0], max: [0.2, 0.2, 0.3] }, { fov: 35, aspect: 1.5 });
  ok(Math.hypot(small.eye[0] - 0.1, small.eye[1] - 0.1) < 2 && small.eye[2] < 0.4, 'a small thing is seen from near', small);
  const from = E.spot('corner', box), orbit = E.travel('orbit', box, { from }), rise = E.travel('rise', box, { from }), near = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])) < 1e-6;
  ok(near(orbit(0).eye, from.eye) && near(orbit(1).eye, from.eye) && rise(1).eye[2] > rise(0).eye[2] + 3 && near(E.travel('scenes', box, { cams: [from, E.spot('front', box)] })(1).eye, E.spot('front', box).eye), 'the camera paths start and end where they should');
  ok(E.pictureSize('9:16', 1920, 1.6).w === 1080 && E.pictureSize('view', 1001, 1.6).h % 2 === 0 && E.fovFor(35, 1.6, 1) === 35 && E.fovFor(35, 1.4, 16 / 9) < 35, 'the picture\'s size and shape');
  // Dravo AI
  const S = AI.renderToolSchemas(), names = S.map((t) => t.name);
  ok(names.join() === 'render_state,render_set,render_camera,render_picture,render_video' && names.every((n) => AI.RENDER_AI_PROMPT.includes(n)), 'the AI\'s tools, each taught in the prompt', names);
  const refused = [{ place: 'mars' }, { weather: 'hail' }, { night: 'yes' }, { moment: 'noon', hour: 3 }, { eye: [0, 0] }, { eye: [1, 1, 1], target: [1, 1, 1] }, { lens: 'wide' }, { path: 'loop' }].filter((i) => { try { AI.checkRender(i); return false; } catch { return true; } });
  ok(refused.length === 8 && AI.checkRender({ place: 'urban', moment: 'dusk' }) && AI.checkRender({ place: 'moon', weather: 'winter', night: true }), 'what the AI gives is checked first');
  const keys = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, at + k + '.') : [at + k])).sort().join();
  ok(Object.values(W.WORDS).every((o) => keys(o) === keys(W.WORDS.az)) && Object.keys(E.WORLDS).every((k) => W.WORDS.az.places[k]) && Object.keys(E.SPOTS).every((k) => W.WORDS.az.spots[k]) && Object.keys(E.MOMENTS).every((k) => W.WORDS.az.moments[k]) && E.WEATHERS.every((k) => W.WORDS.az.weathers[k]), 'its words: the same in every language');
  // one Render: the separate studio steps back, the scene is given back as it was
  const fac = read('app/dravo-factory.js'), rl = read('app/dravo-realistic.js'), H = await imp('app/dravo-hybrid.js');
  ok(/if \(st\.set\.render && !own\.renderstudio\)/.test(fac) && /renderstudio: here\.has\('render'\)/.test(fac), 'the separate Render Studio: only a command of the Addon menu then, without AI tools');
  ok(/savedSun = \{ hour:/.test(rl) && /setWorld\(null\);/.test(rl) && /setLight, setWorld, moveWorld, pbr, shoot,/.test(rl), 'leaving the realistic view gives the model its own sun back, and the place goes');
  ok(H.WORK_START.render.view === 'render' && H.WORK_START.render.panel === 'render', 'the work mode "render" starts in the realistic view with the panel');
}

section('Dravo Factory and Dravo Kitchen in Dravo\'s own scene: one package, parametric products (H8)');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8'), PKG = 'app/dravo/addons/factory';
  const man = JSON.parse(read(`${PKG}/addon.json`)), M = await imp(`${PKG}/menus.js`), SV = await imp(`${PKG}/server.mjs`), B = await imp(`${PKG}/engine-build.mjs`), CV = await imp(`${PKG}/convert.js`), AI = await imp(`${PKG}/ai.js`);
  ok(man.id === 'factory' && man.scripts.map((x) => x.src).join() === 'factory.js' && man.server === 'server.mjs' && JSON.parse(read('app/dravo.json')).addons.includes('dravo/addons/factory'), 'its manifest, and its folder in Dravo\'s');
  // the studio's files: only its pictures, never out of the folder
  const root = path.join(REPO, 'tests');
  ok([ '../.env', 'src/App.jsx', 'polyhaven/../../.env', 'textures/%2e%2e/%2e%2e/.env', 'textures/x.js', '' ].every((f) => !SV.publicFile(root, f)) && !!SV.publicFile(root, 'textures/wood/a.jpg'), 'its server gives pictures, ornaments and fonts of the studio, nothing else');
  ok(B.patchSource("load('/textures/a.jpg'); f('/fonts/N.ttf')", 'C:\\s\\src\\x.js', '/f/') === "load('/f/textures/a.jpg'); f('/f/fonts/N.ttf')" && B.patchSource("'/textures/a.jpg'", '/s/node_modules/x.js', '/f/') === null, "the studio's own asset paths are asked from Dravo's server");
  // the record on a placement: kept through a file, spaces and all, in pieces a text value holds
  const long = { product: 'kitchen', wall: 200, params: { a: ' x '.repeat(3000), b: [1, { c: 'ə — "q" \\ ' }] } }, list = M.writeRecord([{ key: 'Kod', value: 'K1' }], long);
  ok(list.length > 3 && list[0].key === 'Kod' && list.every((x) => x.value.length <= 4000 && x.value === x.value.trim()), 'a product is written on its placement in pieces, beside the texts that are there');
  ok(JSON.stringify(M.readRecord([...list].reverse())) === JSON.stringify(long) && M.writeRecord(list, { ...long, params: { a: 1 } }).length === 2, 'read back the same; written again it leaves no old piece');
  ok([[], [{ key: 'dravo.factory', value: '{' }], [{ key: 'dravo.factory', value: '{"product":"moon","params":{}}' }]].every((l) => M.readRecord(l) === null), 'what is not a product is not read as one');
  { const m = new Model(), d = m.newDef('group', 'D'), iid = m.place(m.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    m.setUserText(m.root, iid, list);
    const again = new Model(); again.load(JSON.parse(m.snapshot()));
    ok(JSON.stringify(M.readRecord([...again.root.insts.values()][0].userText)) === JSON.stringify(long), 'and it is in the saved file'); }
  // where it stands
  const { apply } = await imp('app/vec.js'), near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  const room = (w, d) => ({ product: 'kitchen', params: { room: { width: w, depth: d } } }), at = M.atMatrix([5, 6, 0], 90, { min: [-1, -1, 0], max: [1, 1, 2] });
  ok(near(apply(M.keptMatrix(at, room(3, 4), room(5, 3)), [-2.5, 1.5, 0]), apply(at, [-1.5, 2, 0])), "a kitchen's back-left corner stays when its room changes, turned too");
  ok(near(apply(M.besideMatrix({ min: [0, 0, 0], max: [4, 3, 3] }, { min: [-2, -1, 0], max: [2, 1, 2] }), [-2, -1, 0]), [5, 0, 0]) && near(at.slice(12, 15), [5, 6, 0]), 'a new one stands beside the model, clear of it');
  // the catalogue over the engine (a small one here): settings, limits, what they answer
  const deep = (o, k) => k.reduce((x, y) => x?.[y], o), put = (o, [k, ...rest], v) => ({ ...o, [k]: rest.length ? put(o[k] || {}, rest, v) : v });
  const door = { sanitize: (p) => ({ ...p }), defaultParams: { designId: null, width: 0.9, height: 2.1, leafCount: 1, leafLayout: 'equal', openAngle: 40, materials: { door: 'oak' } }, build: (p, c) => ({ p, c }) };
  const E = {
    getProduct: () => door, canProduce: () => false, pickLabel: (x, l) => (typeof x === 'string' ? x : x?.[l] || x?.az || ''), getPath: (o, p) => deep(o, p.split('.')), setIn: put, isVisible: (c, ctx) => !c.when || c.when(ctx),
    MATERIAL_CATALOG: { wood: [{ id: 'oak', name: 'Palıd', baseColor: '#a07040' }, { id: 'white', name: 'Ağ', baseColor: '#ffffff' }], metal: [], stone: [] }, LACQUERS: [], PH_SETS: {}, STONE_SETS: {}, KITCHEN_STYLES: [], STYLE_OPTIONS: { front: [], handle: [], wallRow: [] }, DRESS_OPTIONS: { cornice: [], ornament: [], stool: [], rug: [] }, APPLIANCE_KINDS: {}, MODULES: {}, MODELS_REGISTRY: [],
    DESIGN_FAMILIES: [{ id: 'all', label: 'Hamısı' }, { id: 'glazed', label: 'Şüşəli' }], listDesigns: () => [{ id: 'd1', label: 'Bir', family: 'glazed' }, { id: 'd2', label: 'İki', family: 'glazed' }], designPatch: (id) => ({ designId: id, materials: { door: 'white' } }),
    DOOR_MENU: { submenus: [{ id: 'style', label: { az: 'Stil' }, controls: [{ type: 'custom', section: 'doorStyle' }, { type: 'custom', section: 'cadImport' }] },
      { id: 'size', label: 'Ölçü', summary: (c) => `${c.door.width}`, controls: [{ type: 'custom', section: 'leafCount' }, { type: 'slider', bind: 'door.width', label: 'En', min: 0.6, max: 3, step: 0.01, scale: 1000, unit: 'mm' }, { type: 'slider', bind: 'door.height', label: 'Hündürlük', min: 1.8, max: 3, step: 0.01 }, { type: 'slider', bind: 'door.openAngle', label: 'Açılma', min: 0, max: 90, step: 1 }] },
      { id: 'mat', label: 'Material', controls: [{ type: 'swatches', bind: 'door.materials.door', label: 'Qapı', categories: ['wood'] }] }] },
  };
  const C = M.catalog(E), d0 = C.start('door');
  ok(d0.params.designId === 'd1' && C.menus(d0).map((x) => x.controls.map((c) => c.path || c.type).join('+')).join() === 'designs,door.leaves+door.width+door.height+stand.wallThicknessMm,door.materials.door', "the engine's menu as the panel takes it: the wall comes to it, the stand's own (how far it is open) goes", C.menus(d0));
  const s1 = C.set(d0, { width: 9, 'stand.wallThicknessMm': 300, 'materials.door': 'gold', nope: 1, leaves: '1.5' });
  ok(s1.rec.wall === 300 && s1.rec.params.frameDepth === 0.3 && s1.rec.params.leafCount === 2 && s1.errors.length === 3 && s1.set.join() === 'door.width,stand.wallThicknessMm,door.leaves' && d0.wall === 200, 'a value goes to its limits and what is not possible is said, not done', s1);
  ok(C.resize(d0, { width: 1.2, height: 2.4, thick: 0.25 }).rec.params.height === 2.4 && C.design(d0, 'd2').params.materials.door === 'white' && C.design(d0, 'd2').params.width === 0.9, 'a size from the model; a design keeps the size');
  ok(C.build(d0).p.openAngle === 0 && C.build(d0).c.wallThickness === 0.2, 'it goes into the model shut');
  ok(CV.partName('left_handle_2') === CV.partName('handle') && CV.libraryPaint({ transmission: 0.9, roughness: 0, color: { r: 1, g: 1, b: 1 } }) === 'mat:glass-clear', 'its parts and glass have Dravo\'s names');
  // Dravo AI and the page
  const names = AI.factoryToolSchemas().map((t) => t.name);
  ok(names.length === 8 && names.filter((n) => n !== 'factory_designs').every((n) => AI.FACTORY_AI_PROMPT.includes(n)) && AI.settingsOf(C, d0).some((x) => x.path === 'door.width' && x.unit === 'm' && x.max === 3), "the AI's tools, each taught in the prompt; the settings as it reads them", names);
  const src = read(`${PKG}/factory.js`), fac = read('app/dravo-factory.js'), H = await imp('app/dravo-hybrid.js'), core = read('app/dravo-core.js');
  ok(/over: \{ path: was\.path, iid: was\.iid \}/.test(src) && /again\.def = made\.def\.id;/.test(core), 'a change is made in the same placement');
  ok(!/iframe|postMessage/.test(src) && /if \(own\.factory\) return true;/.test(fac) && /factory: here\.has\('factory'\), kitchen: here\.has\('factory'\)/.test(fac), 'no second screen: the separate studios are only commands of the Addon menu then, without AI tools');
  ok(H.WORK_START.furniture.view === 'model' && H.WORK_START.furniture.panel === 'factory' && H.WORK_START.furniture.studio === 'factory' && /use\('factory'\) \|\| api\.use\('studios'\)/.test(read('app/dravo-welcome.js')), 'the work mode and the start page open it in the model; without its package, the studio');
  ok(/x\.key\.startsWith\('dravo\.'\)/.test(read('app/info-sections-ui.js')), "its record is not among the user's own texts");
}

section('one starter for every studio: the Dravo Render opening screen, in Dravo');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const w = read('app/dravo-welcome.js'), css = read('app/dravo/dravo.css');
  ok(/class="sg-welcome-modal sg-start-page dv-start"/.test(w) && /data-wl-langs/.test(w), 'the opening screen: cards, the languages in the bar');
  ok(!/data-wl-studios|paintStudios|dv-start-studio/.test(w + css), 'no studios panel: the studios are on the screen already (the view switch, the Addon menu)');
  ok(/title: 'Metal fabrik'/.test(w) && !/Zavod \/ Sex/.test(w), 'the factory card is Metal fabrik');
  ok(/title: 'Render Studio'/.test(w) && /if \(api\.use\('render'\)\) return api\.use\('render'\)\.open\(\)/.test(w) && /api\.views\.set\('renderstudio'\)/.test(w), 'the Render card opens Dravo Render, and without its package the separate studio');
  ok(/data-wl-lang /.test(w) && /data-wl-theme="paper"/.test(w) && /data-wl-country/.test(w) && /data-wl-unit/.test(w) && /data-wl-ref="price"/.test(w), 'its settings are the start page\'s: language, theme, country, unit, price list');
  ok(!/opening-hero/.test(w) && !/dv-start-art/.test(w) && !/dv-start-art|backdrop-filter: blur/.test(css.slice(css.indexOf('The Dravo starter'), css.indexOf("the kernel's other slots"))), 'minimal: no background picture, no glass');
  ok(/--dv-st-ink: var\(--ink\)/.test(css) && /--dv-st-card: var\(--sheet-2\)/.test(css) && /background: var\(--sheet\)/.test(css), "its colours are the theme's tokens: light or dark with the app");
  ok(/<span class="dv-start-name">DRAVO <span>3D Ecosystem<\/span><\/span>/.test(w), 'its header: DRAVO 3D Ecosystem');
  ok(/class="dv-start-card-ico">\$\{iconEl\(tpl\.icon\)\.outerHTML\}/.test(w) && !/dv-start-hero/.test(w), 'the cards: an icon, a name, a line; no hero');
  ok(/MARK_PATH = .*DRAVO_MARK/.test(w), "the Dravo mark is the loader's");
}

section('Sketch → Dravo Kitchen, model ↔ Dravo Factory: the shape read, the place kept');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const S = await imp('app/dravo/shape-read.js');
  const { apply } = await imp('app/vec.js');
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const bbOf = (polys, h = 0) => { const xs = polys.flat().map((p) => p[0]), ys = polys.flat().map((p) => p[1]); return { min: [Math.min(...xs), Math.min(...ys), 0], max: [Math.max(...xs), Math.max(...ys), h] }; };
  const fp = (p) => S.footprint(p, bbOf(p));
  const I = fp([rect(0, 0, 3.6, 0.62)]);
  ok(I.kind === 'I' && I.theta === 0 && Math.abs(I.W - 3.6) < 1e-9 && Math.abs(I.D - 0.62) < 1e-9, 'a 3.6 × 0.62 m strip is a straight (I) kitchen');
  ok(fp([rect(0, 0, 0.62, 3.6)]).theta === 90, 'drawn the other way, it is turned');
  const Lp = [[[0, 0], [3, 0], [3, 2.4], [2.4, 2.4], [2.4, 0.6], [0, 0.6]]];
  const L = fp(Lp);
  ok(L.kind === 'L' && L.theta === 180 && Math.abs(L.thick - 0.6) < 0.02, 'an L with any corner open is an L kitchen, turned to it, 60 cm deep');
  const U = fp([[[0, 0], [0.6, 0], [0.6, 2.4], [2.4, 2.4], [2.4, 0], [3, 0], [3, 3], [0, 3]]]);
  ok(U.kind === 'U' && U.theta === 0, 'a U is a U kitchen');
  ok(fp([rect(0, 0, 4, 3.5)]).kind === 'room', 'a large rectangle is the room');
  ok(S.footprint([[[0, 0], [1, 0], [0.5, 1]]], { min: [0, 0, 0], max: [1, 1, 0] }) === null, 'a triangle is no kitchen');
  const k = S.kitchenFromShape(L, 0.9);
  ok(k.project.layout === 'L' && k.project.room.width === 3 && k.project.runs.left.length === 2.4 && k.project.island.enabled === false, 'the L kitchen: the sizes drawn, no island');
  ok(k.project.dims.baseH === 0.78, 'a 90 cm block: the counter is 90 cm high');
  const sum = (l) => l.reduce((s, m) => s + m.w, 0);
  ok(sum(k.project.runs.back.base) <= 3 + 1e-9 && sum(k.project.runs.left.base) <= 2.4 + 1e-9, 'the modules fit the runs drawn');
  // the kitchen (Dravo Z up: back wall y = +D/2, left wall x = −W/2) lands on the drawn shape
  const M = S.kitchenMatrix(k.place, k.project.room.width, k.project.room.depth, 0);
  const W = k.project.room.width, D = k.project.room.depth;
  const c1 = apply(M, [-W / 2, D / 2, 0]), c2 = apply(M, [W / 2, D / 2, 0]), c3 = apply(M, [-W / 2, D / 2 - 2.4, 0]);
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
  ok(near(c1, [3, 0]) && near(c2, [0, 0]) && near(c3, [3, 2.4]), "the kitchen's back run and left run lie on the drawn L's arms");
  ok(S.productOf(['IfcDoor', 'Qapı-1']) === 'door' && S.productOf(['Pəncərə 3']) === 'window' && S.productOf(['IfcStair']) === 'stairs' && S.productOf(['Box']) === null, "a BIM element's name says the product");
  const t = S.elementTarget({ min: [5, 1, 0], max: [5.2, 1.9, 2.1] });
  ok(t.width === 0.9 && t.height === 2.1 && t.thick === 0.2 && t.theta === 90, 'an element: its width along the wall, height, wall thickness, direction');
  const F = S.fitMatrix({ min: [-0.54, -0.13, 0], max: [0.54, 0.13, 2.18] }, t);
  const p0 = apply(F, [0, 0, 0]), pe = apply(F, [0.54, 0, 0]);
  ok(near(p0, t.center) && Math.abs(pe[0] - 5.1) < 1e-6 && Math.abs(pe[1] - 1.99) < 1e-6, 'the product sits on the element: same middle, along its wall');
  const ker = read('app/dravo/kernel.js'), menu = read('app/context-menu-ui.js'), src = read('app/dravo-factory.js');
  ok(/menu: Object\.freeze\(\{\s*context\(fn(, \{ addon = null \} = \{\})?\)/.test(ker) && /contextItems,/.test(ker), 'features add right-click items through the kernel');
  ok(/window\.dravo\?\.contextItems\?\.\(sel/.test(menu), "the model's right-click menu shows them");
  ok(/Dravo Factory-də düzəlt/.test(src) && /Dravo Kitchen: mətbəxə çevir/.test(src) && /'Yerinə qoy'/.test(src), 'Make in Dravo Factory, Turn into a Dravo Kitchen, Put it back');
  ok(/hideSel\(d, S\.withOutline\(d, link\.source\.sel\), true\)/.test(src) && /touched: src \? \[src\.def\.id\] : \[\]/.test(src) && /model\.root\.id, \.\.\.\(opts\.touched \|\| \[\]\)\]/.test(read('app/dravo-core.js')), 'what it replaces is hidden in the same undo step, not deleted');
}
{
  const kn = (await imp('app/dravo/kernel.js')).createKernel({ win: null, appReady: Promise.resolve(true), log: { error() {}, warn() {} } });
  let offMenu = null;
  kn.feature({ id: 'menu-test', activate(api) { offMenu = api.menu.context((sel) => (sel.length ? [{ k: 'x', label: 'X', run() {} }, { label: '' }] : [])); } });
  await kn.settled();
  await new Promise((r) => setTimeout(r, 10));
  await kn.settled();
  ok(kn.contextItems([{ t: 'f', id: 1 }]).map((x) => x.label).join() === 'X' && kn.contextItems([]).length === 0, 'a feature’s items, only when they apply, never empty ones');
  offMenu();
  ok(kn.contextItems([{ t: 'f', id: 1 }]).length === 0, 'and gone when it takes them back');
}

section('Advanced and Minimal: the scene and Dravo AI only, the AI brings out the rest');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const js = read('app/dravo-mode.js'), css = read('app/dravo-mode.css'), man = JSON.parse(read('app/dravo.json')), wl = read('app/dravo-welcome.js');
  const M = await imp('app/dravo-mode.js');
  ok(man.css.includes('dravo-mode.css') && man.scripts.some((x) => x.src === 'dravo-mode.js'), 'the mode feature and its styles are in the Dravo layer');
  ok(M.MODES.join() === 'hybrid,advanced,minimal' && M.MODE_TOOL.name === 'dravo_mode' && M.UI_TOOL.name === 'dravo_ui', 'three modes, and two AI tools: dravo_mode and dravo_ui');
  const parts = Object.keys(M.PARTS);
  ok(['header', 'toolbar', 'tools', 'left', 'right', 'dock', 'measure', 'views', 'navcube'].every((p) => parts.includes(p)), 'the AI can bring out each part of the interface');
  ok(parts.every((p) => css.includes(`:not([data-dv-show~="${p}"])`)), 'every part is hidden in Minimal until it is shown');
  ok(M.UI_TOOL.input_schema.properties.hide.items.enum.includes('all') && M.UI_TOOL.input_schema.properties.tab.enum.join() === 'info,materials,style,scenes,pro', 'it puts everything away, and picks the right panel tab');
  ok(/You are the interface/.test(M.MODE_PROMPT) && /dravo_ui hide/.test(M.MODE_PROMPT) && /keep their own panels/.test(M.MODE_PROMPT), 'the AI is told: open only what a request needs, put it away, studios keep their panels');
  ok(/if \(mode === 'minimal'\) \{ offPrompt = api\.ai\.prompt\.add\(MODE_PROMPT/.test(js) && /offPrompt\?\.\(\); offPrompt = null;/.test(js), 'that prompt is sent only while Minimal is on');
  ok(!/\.remove\(\)/.test(js.replace(/(chip|aiTab|fs|sel)\.remove\(\)/g, '')), 'Minimal only hides: nothing of the page is taken away');
  ok(/\.sg-ai-drawer \{\s*top: 12px; left: 12px; bottom: 12px; right: auto;/.test(css) && /\.dv-ai-open \.sg-cad \{ left: calc\(var\(--dv-ai-w\) \+ 24px\) !important; \}/.test(css) && /\.dv-ai-open \.dv-ext/.test(css), 'Dravo AI docked on the left, the scene and the studios to its right');
  ok(/\.dv-mode-aitab \{\s*position: fixed; left: 0;/.test(css) && /\.dv-ai-open \.dv-mode-chip \{ left: calc/.test(css), 'the way back to the AI on the left edge, the chip on the scene');
  ok(/const keys = document\.getElementById\('mc-keys'\)/.test(js) && /keys\.hidden = true;/.test(js) && /Screen: Advanced/.test(js) && /'Screen: Minimal': \['Ekran: Minimal'/.test(read('app/dravo-i18n.js')), "the status bar's keyboard menu gives its place to the screen menu: Advanced / Minimal");
  const shell = read('devshell/site/assets/js/app-shell.js');
  ok(/var ORDER = canFull \? \['normal', 'full'\] : \['normal', 'autohide'\];/.test(shell) && JSON.parse(read('devshell/site/assets/lang/shell/az.json'))['shell.screen.now.normal'] === 'Standart', 'the header button: full screen and standard, two states');
  ok(/e\.code !== 'KeyM'/.test(js) && /!e\.altKey/.test(js), 'Alt+M switches (Ctrl+Shift+M stays the Problems panel)');
  ok(/api\.storage\.set\('mode', mode\)/.test(js) && /data-dv-set-mode/.test(js), 'kept in this browser; Settings › Dravo has the switch');
  ok(/data-wl-mode="minimal"/.test(wl) && !/Minimal · tezliklə/.test(wl) && /api\.use\('mode'\)\?\.set\(b\.dataset\.wlMode\)/.test(wl), 'the start page switches the mode');
  ok(/const on = !\/\^\(select\|orbit\|pan\|zoom\)\$\/\.test\(name\)/.test(js), 'a drawing tool in hand shows the measurement box');
  ok(/#touchViewportControls/.test(read('app/dravo-sculpt.css')), "Dravo Sculpt: the Mesh Editor's touch bar is hidden too");
  const scp = read('app/dravo-sculpt-panel.js'), sch = read('app/dravo-sculpt-host.js');
  ok(/var NAVS = \['select', 'rotate', 'move', 'orbit', 'pan'\];/.test(scp) && /data-act="redo"[\s\S]*data-nav=[\s\S]*dv-sc-send" data-act="back"/.test(scp) && /send3: '3DGEN-ə göndər'/.test(scp), 'Dravo Sculpt bar: after undo and redo, select · rotate · move · orbit · pan, and send to 3DGEN');
  ok(/nav: setNav,/.test(sch) && /GIZMO = \{ select: 'none', move: 'translate', rotate: 'rotate', orbit: 'none', pan: 'none' \}/.test(sch) && /s\.orbitTouchCamera\(dx, dy\)/.test(sch) && /s\.zoomAndPanTouchCamera\(0, dx, dy\)/.test(sch), "the hand: the Mesh Editor's gizmos for move and rotate, a left drag for orbit and pan");
}

section('H0: addons, the work mode, the slots, a feature started again');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const k = createKernel({ win: null, appReady: Promise.resolve(true), log: quiet });
  const runs = [];
  let starts = 0;
  k.feature({ id: 'host', activate() {} });
  k.feature({ id: 'studio', requires: ['host'], activate(api) {
    starts++;
    api.addon({ id: 'carve', title: 'Carve', workModes: ['sculpt'], commands: [{ id: 'go', label: 'Go', run: (i) => (runs.push(i), { ok: true }) }] });
    api.addon({ id: 'cook', title: 'Cook', workModes: ['furniture'], commands: [{ id: 'open', run: () => api.views.set('cook') }] });
    api.views.register({ id: 'model', label: 'Model', enter() {} });
    api.views.register({ id: 'cook', label: 'Cook', enter() {}, addon: 'cook' });
    api.ai.tools.register({ name: 'carve_cut', description: 'Cut the clay where the user points at it.', input_schema: { type: 'object' }, addon: 'carve', run: () => 1 });
    api.ai.tools.register({ name: 'cook_set', description: 'Set the kitchen.', input_schema: { type: 'object' }, addon: 'cook', run: () => 1 });
    api.ai.tools.register({ name: 'core_look', description: 'Look at the model as it is now.', input_schema: { type: 'object' }, run: () => 1 });
    api.ai.prompt.add('CARVE carve_cut', 10, { addon: 'carve' });
    api.ai.prompt.add('BOTH', 11, { addon: ['carve', 'cook'] });
    api.ai.prompt.add('CORE', 1);
    api.menu.context(() => [{ k: 'cook', label: 'To the kitchen', run() {} }, { label: 'Plain', run() {} }]);
  } });
  await tick();
  const names = () => k.ai.tools.list().map((t) => t.name).sort().join();
  ok(k.addons.list().map((a) => a.id).join() === 'carve,cook' && k.addons.get('carve').commands[0].id === 'go', 'a feature declares its addons and their commands', k.addons.list());
  ok(names() === 'carve_cut,cook_set,core_look' && k.work.get() === 'all', 'work mode "all": every addon is there');
  await k.addons.run('carve', 'go', { n: 1 });
  ok(runs.length === 1 && runs[0].n === 1, 'an addon command runs by its ids');
  k.work.set('sculpt');
  ok(names() === 'carve_cut,core_look', 'work mode sculpt: the furniture addon leaves the AI, the core stays', names());
  ok(/CARVE/.test(k.ai.prompt.text()) && /BOTH/.test(k.ai.prompt.text()) && /CORE/.test(k.ai.prompt.text()), 'its prompt parts go with it; a part of two addons stays while one is there');
  ok(k.views.list().map((v) => v.id).join() === 'model', 'the view of an addon outside the work mode is not listed');
  ok(await k.views.set('cook').then(() => false, () => true), 'and cannot be opened');
  ok(k.contextItems([1], {}).map((x) => x.label).join() === 'Plain', "the right-click item of an addon outside the work mode is left out");
  k.work.set('all');
  await k.views.set('cook');
  await k.addons.setEnabled('cook', false);
  ok(k.views.current() === 'model', 'turning off the addon whose view is open goes back to the model', k.views.current());
  ok(!k.addons.enabled('cook') && names() === 'carve_cut,core_look', 'an addon turned off leaves the AI');
  ok(await k.addons.run('cook', 'open').then(() => false, (e) => /turned off/.test(e.message)), 'its commands say it is off');
  ok(!/BOTH/.test(k.ai.prompt.text()) === false, 'the shared prompt part stays while the other addon is on');
  await k.addons.setEnabled('cook', true);
  k.addons.pin('carve', 'go');
  ok(k.addons.pins().join() === 'carve/go' && k.addons.get('carve').commands[0].pinned, 'a command is pinned (the toolbar)');
  k.addons.pin('carve', 'go', false);
  ok(!k.addons.pins().length, 'and unpinned');
  ok(k.ai.tools.all().length === 3, 'the audit sees every tool of an active feature');
  ok(k.work.modes().join() === 'all,sketch,bim,furniture,sculpt,render' && (() => { try { k.work.set('cooking'); return false; } catch { return true; } })(), 'the work modes, and only those');
  // a feature stopped, then started again: with what was stopped because of it
  await k.stop('host');
  ok(k.state('studio') === 'off' && !k.addons.list().length && !k.ai.tools.list().length, 'stopping takes its addons, views and tools away');
  ok(k.start('host') === true, 'start() takes a stopped feature');
  await tick();
  ok(k.state('host') === 'active' && k.state('studio') === 'active' && starts === 2, 'and what it stopped comes back too', [k.state('host'), k.state('studio'), starts]);
  ok(k.addons.list().length === 2, 'its addons are declared again');
  ok(await k.addons.restart('carve') === 'active' && starts === 3, "an addon's restart is its feature's stop and start");
  ok(k.start('host') === false, 'start() of an active feature does nothing');
  // ownership
  k.feature({ id: 'thief', activate(api) { api.addon({ id: 'carve', title: 'Mine' }); } });
  await tick();
  ok(k.state('thief') === 'failed', "an addon id is its feature's own");
  const ker = read('app/dravo/kernel.js');
  ok(/const SLOTS = \['header', 'subheader', 'sidebar', 'panel', 'toolbar', 'footer'\]/.test(ker), 'the slots: header, subheader, sidebar, panel, toolbar, footer');
  ok(/'dravo:addons:off'/.test(ker) && /'dravo:addons:pins'/.test(ker) && /'dravo:work'/.test(ker), 'what is off, the pins and the work mode are kept');
}
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const ad = await imp('app/dravo-addons.js');
  const names = ad.ADDON_TOOLS.map((t) => t.name).join();
  ok(names === 'addon_list,addon_run,addon_enable,work_mode', 'Dravo AI has the Addon tools', names);
  ok(ad.ADDON_TOOLS.every((t) => ad.ADDON_PROMPT.includes(t.name)), 'its prompt names each of them');
  const a = { id: 'x', commands: [{ id: 'go' }] };
  const good = ad.auditAddon(a, [{ name: 'x_do', addon: 'x', description: 'Do the thing the user asked, carefully.', input_schema: { type: 'object' } }], [{ addon: 'x', text: 'use x_do' }]);
  const bad = ad.auditAddon(a, [{ name: 'x_do', addon: 'x', description: 'Do it', input_schema: { type: 'string' } }], []);
  ok(good.ok && !bad.ok && bad.issues.length === 3, 'the AI audit: short description, input not an object, no prompt part', bad.issues);
  const src = read('app/dravo-addons.js'), json = read('app/dravo.json');
  ok(/api\.slots\.header\.add\(wrap, 12\)/.test(src) && /api\.slots\.toolbar\.add\(pinBar, 50\)/.test(src), 'the Addon menu in the header, the pinned commands in the toolbar');
  ok(/\[data-addon~="\$\{a\.id\}"\]/.test(src), 'what an addon has on the page leaves the screen by data-addon');
  ok(/"dravo-addons\.js"/.test(json), 'loaded by Dravo');
  const fac = read('app/dravo-factory.js'), bs = read('app/dravo/addons/bim/studio.js'), rl = read('app/dravo-realistic.js'), ai = read('app/dravo-ai.js');
  ok(/api\.addon\(\{ id: addon, title: extra\?\.title \|\| v\.name/.test(fac) && /addon: toolAddon\(def\.name\)/.test(fac), 'the four studios are addons, their tools tagged');
  ok(/id: 'bim', title: 'Dravo BIM'/.test(bs) && /id: 'cad', title: 'Dravo CAD'/.test(bs) && /id: 'realistic', title: 'Realistik'/.test(rl), 'Dravo BIM, Dravo CAD and Realistik are addons');
  { const bai = read('app/dravo/addons/bim/ai.js'), bimJs = read('app/dravo/addons/bim/bim.js');
    ok(/addon: 'bim', group:/.test(bai) && /registerBimAi\(dv, ai\)/.test(bimJs) && !/bim_|BIM_PROMPT|ai-bim/.test(ai), "Dravo AI's BIM tools are the package's: Dravo AI names none of them"); }
}

section('the view switch: the core\'s, every add-on brings its own views');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const vb = read('app/dravo-viewbar.js'), studio = read('app/dravo/addons/bim/studio.js'), rz = read('app/dravo-realistic.js'), json = read('app/dravo.json');
  const kern = read('app/dravo/kernel.js'), css = read('app/dravo/dravo.css'), bimCss = read('app/dravo/addons/bim/bim.css');
  ok(/bus\.emit\('views\.changed', \{ id: v\.id, on: true \}\)/.test(kern) && /bus\.emit\('views\.changed', \{ id: v\.id, on: false \}\)/.test(kern), 'the kernel says when a view comes or goes');
  ok(/id: 'model', label: 'Model'/.test(vb) && /dravo\.feature\(\{ id: 'viewbar', requires: \['core'\]/.test(vb), 'the Model view is the base, the switch is the core\'s');
  ok(/add\(el, \{ order = 100 \} = \{\}\)/.test(vb) && /mark\(id, on\)/.test(vb), 'add-ons add controls to it and mark their views');
  ok(/id: 'render', label: 'Realistik'[\s\S]{0,300}enter:[\s\S]{0,200}leave:/.test(rz) && /if \(byView\) return;/.test(rz), 'Realistik is its own view: it enters and leaves itself, no loop with its own switch');
  ok(/sketch: \{ label: 'Eskiz'[\s\S]{0,400}leave:/.test(studio) && /cad: \{ label: 'CAD'[\s\S]{0,400}leave: async \(\) => \{ cadClose\(\)/.test(studio), 'Eskiz and CAD: Dravo BIM\'s views, each leaves itself');
  ok(!/st\.mode/.test(studio) && !/sw\.style/.test(studio) && !/use\('realistic'\)/.test(studio), 'Dravo BIM keeps no view state and knows nothing of Realistik');
  ok(/\.sg-bvs \{/.test(css) && !/\.sg-bvs \{/.test(bimCss), "the switch's look is the core's");
  ok(json.indexOf('"dravo-viewbar.js"') > json.indexOf('"dravo-core.js"') && json.indexOf('"dravo-viewbar.js"') < json.indexOf('"dravo-realistic.js"'), 'loaded after the core, before the add-ons');
  // the kernel: a view that goes while it is on screen
  const k = createKernel({ win: null, appReady: Promise.resolve(true), log: quiet });
  const seen = [];
  k.bus.on('views.changed', (e) => seen.push(`${e.id}:${e.on}`));
  k.feature({ id: 'vb', activate(a) { a.views.register({ id: 'model', label: 'Model', icon: 'x' }); const off = a.views.register({ id: 'cad', label: 'CAD', icon: 'y' }); a.provide({ off }); } });
  await tick();
  k.use('vb').off();
  ok(seen.join() === 'model:true,cad:true,cad:false', 'views.changed for each', seen);
}

section('Dravo BIM is one package: Dravo starts without it');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const PKG = 'app/dravo/addons/bim';
  const man = JSON.parse(read(PKG + '/addon.json'));
  ok(man.id === 'bim' && man.server === 'server.mjs' && man.scripts.map((s) => s.src).join() === 'building.js,bim.js,studio.js' && man.css.join() === 'bim.css', 'its manifest: page scripts, stylesheet, server part', man);
  ok(JSON.parse(read('app/dravo.json')).addons.includes('dravo/addons/bim') && !JSON.stringify(JSON.parse(read('app/dravo.json')).scripts).includes('bim'), "Dravo's own list names only the folder");
  // nothing outside the package imports from it: without the folder every other module still loads
  const outside = [];
  const walk = (dir) => { for (const n of fs.readdirSync(path.join(REPO, dir))) { const p = dir + '/' + n; if (p === PKG || n === 'node_modules') continue; const st = fs.statSync(path.join(REPO, p)); if (st.isDirectory()) { if (/^app(\/dravo(\/[\w-]+)*)?$/.test(p)) walk(p); } else if (/^(dravo|sketchgen)[\w-]*\.js$|^[\w-]+\.js$/.test(n) && (p.startsWith('app/dravo') || /^app\/dravo[\w-]*\.js$/.test(p))) outside.push(p); } };
  walk('app');
  const reach = outside.filter((p) => /(from\s+|import\()\s*['"][^'"]*addons\/bim\//.test(read(p)));
  ok(outside.length > 15 && !reach.length, "no Dravo module outside the package imports from it", reach);
  const loose = outside.filter((p) => /use\('(bim|studio)'\)(?!\s*\?)/.test(read(p)));
  ok(!loose.length, 'what other features ask of it is optional (?.)', loose);
  ok(!/BIM_DIR|\/api\/bim\/|proxyCad/.test(read('devshell/serve.mjs')), 'the dev server names none of its routes');
  ok(/const miss = \(s\.input_schema\?\.required \|\| \[\]\)\.filter/.test(read('app/dravo-ai.js')), 'a modelling call without what its schema requires is an error, not a guess');
  ok(!/bim_[a-z]/.test(read('app/dravo-ai.js')) && !/Edits to the BIM building/.test(read('app/dravo/ai/model-tools.js')) && /Edits to the BIM building/.test(read(PKG + '/ai.js')), "Dravo AI's own prompt promises no BIM: the package's prompt part does");
  ok(/data-addon="\$\{tpl\.addon\}"/.test(read('app/dravo-welcome.js')) && /addon: 'bim'/.test(read('app/dravo-welcome.js')), "the start page's house card goes with the add-on");
}

section('Dravo Metal: steel halls in its own package, with its own engine');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const PKG = 'app/dravo/addons/metal';
  const man = JSON.parse(read(PKG + '/addon.json'));
  ok(man.id === 'metal' && man.scripts.map((s) => s.src).join() === 'metal.js' && man.css.join() === 'metal.css' && man.requires.includes('core'), 'its manifest', man);
  ok(JSON.parse(read('app/dravo.json')).addons.includes('dravo/addons/metal'), "Dravo's list names the folder");
  const E = await imp(PKG + '/engine.js');
  // the catalogue: EN 10365 masses as given; cold-formed and hollow sections from their dimensions
  ok(E.profile('IPE 300').kg === 42.2 && E.profile('HEA 200').kg === 42.3 && E.profile('HEB 300').kg === 117, 'hot-rolled masses from the standard');
  ok(Math.abs(E.profile('SHS 100×4').kg - 11.9) < 0.3 && Math.abs(E.profile('RD 20').kg - 2.47) < 0.01 && E.profile('Z200×2').kg > 5 && E.profile('Z200×2').kg < 7, 'SHS, round bar and Z purlin masses from their sizes', [E.profile('SHS 100×4').kg, E.profile('Z200×2').kg]);
  ok(E.profile('XYZ') === null && E.profileNames('RD').every((n) => n.startsWith('RD ')), 'unknown names are null; the lists go by family');
  const w = E.buildHall({ kind: 'warehouse' });
  const count = (role) => w.members.filter((m) => m.role === role).length;
  ok(count('column') === 18 && count('rafter') === 18 && count('eaveStrut') === 16, 'a 24 × 48 m warehouse: nine frames of two columns and two rafters; eave struts per bay', [count('column'), count('rafter')]);
  ok(w.summary.ridge > 8.6 && w.summary.ridge < 8.8 && w.summary.floorArea === 1152, 'the ridge from the pitch (7 m + 12 m × tan 8°)', w.summary);
  ok(w.summary.kgPerM2 > 20 && w.summary.kgPerM2 < 45, 'a plausible steel weight for a portal-frame warehouse (kg/m²)', w.summary.kgPerM2);
  ok(w.members.every((m) => m.length > 0.3 && Math.abs(Math.hypot(...m.depth) - 1) < 1e-9), 'every member has a length and a unit depth direction');
  const c = E.cutList(w);
  ok(Math.abs(c.kg - w.summary.mass) <= 2 && c.rows.reduce((a, r) => a + r.count, 0) === w.members.length, 'the cut list holds every member and the same mass', [c.kg, w.summary.mass]);
  ok(c.plates.filter((p) => p.name === 'Baza plitəsi').reduce((a, p) => a + p.count, 0) === count('column') + count('windColumn'), 'a base plate under every column');
  const h = E.buildHall({ kind: 'hangar' });
  const door = h.members.find((m) => m.role === 'doorHeader');
  ok(door && Math.abs(door.length - 24) < 1e-6 && door.a[2] === 8, "a hangar's door: a 24 m door beam at 8 m in the far gable", door);
  ok(!h.members.some((m) => m.role === 'windColumn' && m.a[1] > 0 && m.a[0] > 6.05 && m.a[0] < 29.95), 'no gable column stands in the door');
  const n = E.normalize({ span: 100, kind: 'silo', profiles: { column: 'XYZ 1', rafter: 'HEA 400' } });
  ok(n.spec.span === 60 && n.spec.kind === 'warehouse' && n.spec.profiles.rafter === 'HEA 400' && n.notes.length === 3, 'out of range, unknown kind, unknown profile: each said, the person\'s own profile kept', n.notes);
  ok(E.buildHall({ roof: 'mono', span: 12, bays: 2 }).members.filter((m) => m.role === 'rafter').length === 3, 'a mono-pitch roof: one rafter a frame');
  const M = await imp(PKG + '/mesh.js');
  for (const name of ['IPE 300', 'Z200×2', 'C200×2', 'SHS 100×4', 'RD 20']) {
    const mesh = M.memberMesh({ profile: name, a: [0, 0, 0], b: [0, 0, 3], depth: [1, 0, 0] });
    const half = new Map(); let vol = 0;
    const P = mesh.positions, I = mesh.indices;
    for (let i = 0; i < I.length; i += 3) {
      for (let k = 0; k < 3; k++) { const key = I[i + k] + '>' + I[i + (k + 1) % 3]; half.set(key, (half.get(key) || 0) + 1); }
      const [a, b, d] = [0, 1, 2].map((k) => [P[3 * I[i + k]], P[3 * I[i + k] + 1], P[3 * I[i + k] + 2]]);
      vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    }
    const closed = [...half].every(([k, v]) => v === 1 && half.has(k.split('>').reverse().join('>')));
    const want = E.profile(name).kg / 7850 * 3;
    ok(closed && vol > 0 && Math.abs(vol - want) / want < 0.06, `${name}: a closed solid, faces outward, its volume the profile's mass (±6 %)`, [closed, vol, want]);
  }
  const glb = M.hallGlb(w, 'Test');
  const dvw = new DataView(glb.buffer, glb.byteOffset);
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + dvw.getUint32(12, true))));
  ok(dvw.getUint32(0, true) === 0x46546c67 && dvw.getUint32(8, true) === glb.length && json.meshes.length === w.members.length + w.plates.length + w.bolts.length && json.scenes[0].nodes.length === 9, 'the GLB: one mesh a member, a plate and a bolt set; one group a role', [json.meshes.length, json.scenes[0].nodes.length]);
  const src = read(PKG + '/metal.js'), ai = read(PKG + '/ai.js');
  ok(/dravo\.scene\.insertGlb\(hallGlb\(/.test(src) && /replace: isMetal/.test(src), 'into the model through the shared core, replacing the hall built before');
  ok(/id: 'metal-cutlist'/.test(src) && /id: 'metal-cutlist-csv'/.test(src), 'the cut list in the one report and export lists');
  ok(/NOT a structural design/.test(ai) && /CAVEAT/.test(src), 'the AI and the panel say the profiles are a first choice, not a design');
  ok(/addon: 'metal'/.test(read('app/dravo-welcome.js')) && /\.dv-start-card\[data-addon\]/.test(read('app/dravo-addons.js')), "the start card goes with the add-on, and is gone when the package is");
  const outside = ['app/dravo-welcome.js', 'app/dravo-ai.js', 'app/dravo-addons.js', 'app/dravo-core.js', 'app/dravo-viewbar.js', 'app/dravo-factory.js'];
  ok(!outside.some((p) => /addons\/metal\//.test(read(p)) || /use\('metal'\)(?!\s*\?)/.test(read(p))), 'nothing outside the package needs it');
}

section('Dravo Smeta: the estimate in its own package, on Dravo BIM\'s quantities and the user\'s prices');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8'), PKG = 'app/dravo/addons/smeta';
  const man = JSON.parse(read(PKG + '/addon.json')), E = await imp(PKG + '/estimate.js'), W = await imp(PKG + '/words.js'), AI = await imp(PKG + '/ai.js');
  ok(man.id === 'smeta' && man.scripts.map((x) => x.src).join() === 'smeta.js' && man.requires.includes('bim') && !man.server && JSON.parse(read('app/dravo.json')).addons.includes('dravo/addons/smeta'), 'its manifest: it needs Dravo BIM, whose routes it uses', man);
  // numbers as people and Excel write them
  const nums = { '1 454,40': 1454.4, '1.454,40': 1454.4, '1,454.40': 1454.4, '1\u00a0454,40': 1454.4, '12.5': 12.5, '12,5': 12.5, '1.200.000': 1200000, 0: 0 };
  ok(Object.entries(nums).every(([s, v]) => E.parseNum(s) === v) && E.parseNum(' ') === null && ['12a', '-5', '1,2,x', '.'].every((s) => Number.isNaN(E.parseNum(s))), 'a price as typed; nothing is null; what is no number is refused, not read as 0', Object.keys(nums).map(E.parseNum));
  ok(E.tidyTable('A1;Qazma;m3;1.454,40;12,5\nA2;Beton;m3;1\u00a0454,40;3') === 'A1;Qazma;m3;1454,40;12,5\nA2;Beton;m3;1454,40;3', 'the thousands signs the table reader would lose a price over are taken out');
  ok(E.tidyTable('Code,Name,Unit,Material\nA1,Dig,m3,100\nA2,"Slab, B25",m3,"1,454.40"\nA3,X,m3,5,120.30') === 'Code,Name,Unit,Material\nA1,Dig,m3,100\nA2,"Slab, B25",m3,"1454.40"\nA3,X,m3,5,120.30', 'in a comma-separated table only inside quotes: a comma outside them is between cells');
  ok(E.sheetsOf('## Vərəq: Bir\nKod\tQiymət\nA\t1\n\n## Vərəq: İki\nKod\tQiymət\nB\t2').length === 2 && E.sheetsOf('Kod | Qiymət\nA | 1')[0] === 'Kod\tQiymət\nA\t1', "an Excel file's sheets apart; a Word table's cells by tabs");
  // a file's rows into the list
  const list = [{ code: 'A', name: 'Beton', unit: 'm3', chapter: 'Structure', m: 100, l: 20, e: null, t: null }, { code: 'B', name: 'Suvaq', unit: 'kv.m', chapter: null, m: null, l: null, e: null, t: null }];
  const mg = E.mergeRows(list, [{ code: 'A', unit: 'м³', m: 110, l: null }, { code: 'B', unit: 'm3', m: 9 }, { code: 'C', name: 'Kərpic', unit: 'm3', chapter: 'Divarlar', m: 50 }, { code: 'A2' }], { chapterKey: W.chapterKey });
  ok(mg.updated.join() === 'A' && mg.rows[0].m === 110 && mg.rows[0].l === 20, 'the file\'s price goes in, what it leaves empty stays', mg.rows[0]);
  ok(mg.conflicts.join() === 'B' && mg.rows[1].m === null, 'a price for m³ is not put on a row in m²: the row is named instead');
  ok(mg.added.join() === 'C' && mg.rows[2].chapter === 'Walls' && mg.rows.length === 3 && list[0].m === 100, 'a new code comes in, its chapter known by its Azerbaijani name; the list given is not touched', mg);
  ok(E.unitKey('кв.м') === 'm2' && E.unitKey('kub.m') === 'm3' && E.unitKey('ədəd') === 'pcs' && E.unitKey('ton') !== E.unitKey('kq') && E.nextCode([{ code: 'DR-001' }]) === 'DR-002', 'units by any of their names; the next free code');
  // what the estimate leaves out: the engine says "priced" of a row whose price is 0
  const line = (o) => ({ code: 'A', name: 'x', unit: 'm3', qty: 2, unitPrice: 0, value: 0, priced: true, ...o });
  const est = (o = {}) => ({ settings: { currency: 'AZN', other: 'USD', vat: 18, overheads: 5, profit: 0, labourTax: 0 }, totals: { direct: 200, overheads: 10, net: 210, vat: 37.8, total: 247.8, other: 145.76 }, unpriced: [], missing: [],
    chapters: [{ name: 'Structure', direct: 200, lines: [line({ unitPrice: 100, value: 200 })] }], library: { priceList: { name: 'L', currency: 'AZN' } }, ...o });
  ok(E.gaps(est()).level === 'ok', 'every line priced, nothing left out: whole');
  const empty = E.gaps(est({ totals: { total: 0 }, chapters: [{ name: 'Structure', direct: 0, lines: [line()] }] }));
  ok(empty.level === 'empty' && empty.noPrice.length === 1, 'no prices at all: quantities, not an estimate', empty);
  const wall = { type: 'id', class: 'IfcWall', name: 'Mişar daşı divar 400', count: 25 };
  const part = E.gaps(est({ unpriced: [wall, { type: null, class: 'IfcStair', name: 'IfcStair', count: 1 }] }));
  ok(part.level === 'partial' && part.types[0] === wall && part.loose.length === 1, 'walls no price row is for: the total is not whole, and says so', part);
  const eur = E.gaps(est({ library: { priceList: { currency: 'EUR' } } }));
  ok(eur.level === 'partial' && eur.clash.list === 'EUR' && !E.gaps(est({ library: { priceList: { currency: 'USD' } } })).clash, 'a list in a third currency is not converted by the engine: said; one in the second currency is converted');
  // the model tied to the list
  const map = { materials: [{ match: '(?i)^(brick|kərpic)', code: 'A', basis: 'area' }], types: [{ class: 'IfcSlabType', articles: [{ code: 'B', basis: 'volume', norm: 'N-1' }] }] };
  const tied = E.linkType(E.linkType(map, wall, 'A'), wall, 'C');
  ok(tied.types.length === 2 && tied.types[0].class === 'IfcWallType' && tied.types[0].name === '^Mişar daşı divar 400$' && tied.types[0].articles[0].code === 'C' && map.types.length === 1, 'an element type goes with a price row: its rule first, one rule a type', tied.types[0]);
  ok(E.linkType(map, { class: 'IfcWall', name: 'Divar (200) +' }, 'A').types[0].name === '^Divar \\(200\\) \\+$' && E.matchText('^Divar \\(200\\) \\+$') === 'Divar (200) +' && E.links(map)[0].text === 'brick / kərpic', 'signs in a name are not a pattern; a rule reads as words');
  const re = E.setCode(E.setCode(map, ['materials', 0], 'C'), ['types', 0, 0], 'C');
  ok(re.materials[0].basis === 'auto' && re.types[0].articles[0].basis === 'volume' && re.types[0].articles[0].code === 'C' && E.unlink(tied, ['types', 0, 0]).types.length === 1, 'another row is measured by its own unit; what goes by a norm stays as the norm is');
  const gone = E.clearGone(E.unlink(tied, ['types', 0, 0]), tied);
  ok(gone.types.length === 2 && gone.types[0].name === tied.types[0].name && !gone.types[0].articles.length && E.links(gone).length === 2 && E.linkType(gone, wall, 'A').types.length === 2 && E.clearGone(tied, tied) === tied, 'a link that goes leaves an empty rule: the engine keeps the old row in the building otherwise', gone.types);
  // the report
  const N = W.numbers('az'), rep = (e) => E.estimateReport(e, { t: W.WORDS.az, say: W.say, money: N.money, qty: N.qty, chapter: (k) => W.WORDS.az.chapters[k], date: 'd' });
  const r1 = rep(est()), r0 = rep(est({ totals: { total: 0 }, chapters: [{ name: 'Structure', direct: 0, lines: [line()] }] }));
  ok(/247,80 AZN \(145,76 USD\)/.test(r1.sections[0].text) && r1.sections.at(-1).table.rows.map((x) => x.name).join() === 'Birbaşa xərclər,Qaimə xərcləri 5%,ƏDV-siz cəm,ƏDV 18%,Ümumi cəm', 'the report: the total in both currencies, the sums without the shares that are 0 %', r1.sections.at(-1));
  ok(/hələ smeta deyil/.test(r0.sections[0].text) && r0.sections[1].table.rows[0].price === '—' && !r0.sections.some((x) => x.title === W.WORDS.az.sums.total), 'without prices it says it is no estimate and gives no sums', r0);
  // the words
  const keys = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, at + k + '.') : [at + k])).sort().join();
  const vars = (o) => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? vars(v) : [k + ':' + [...v.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join()])).join('|');
  ok(Object.values(W.WORDS).every((o) => keys(o) === keys(W.WORDS.az) && vars(o) === vars(W.WORDS.az)) && E.CHAPTERS.every((c) => W.WORDS.az.chapters[c]), 'its words: the same in every language, with the same values in them');
  ok(N.money(1454.4).replace(/\s/g, ' ') === '1 454,40' && N.field(null) === '' && E.parseNum(N.field(1454.4)) === 1454.4 && W.chapterKey('Стены') === 'Walls' && W.chapterKey('nə isə') === null, 'money as it is written in Azerbaijani; what a field shows reads back the same');
  // Dravo AI
  const names = AI.smetaToolSchemas().map((x) => x.name);
  ok(names.join() === 'smeta_estimate,smeta_prices,smeta_set_prices,smeta_link,smeta_set_terms' && names.every((x) => AI.SMETA_PROMPT.includes(x)) && /NEVER invent/.test(AI.SMETA_PROMPT), "the AI's tools, each taught in the prompt; it never makes a price up", names);
  const bad = [{ rows: [{ code: 'A', material: 5 }] }, { source: 's', rows: [] }, { source: 's', rows: [{ code: 'A' }] }, { source: 's', rows: [{ code: 'A', material: 'çox' }] }, { source: 's', rows: [{ material: 5 }] }].filter((i) => { try { AI.rowsOf(i); return false; } catch { return true; } });
  ok(bad.length === 5 && AI.rowsOf({ source: 's', rows: [{ code: 'A', material: '1 200,5', labour: 3 }] })[0].m === 1200.5, 'a price without its source, its code or a number is refused', bad.length);
  ok(AI.termsOf({ vat: 18, second_currency: 'usd' }).other === 'USD' && [{}, { rate: 0 }, { currency: 'manat' }].every((i) => { try { AI.termsOf(i); return false; } catch { return true; } }), 'the terms are checked before they are saved');
  const reg = {}, api = { t: (k, v, f) => f, ai: { prompt: { add() {} }, tools: { register: (d) => { reg[d.name] = d; } } } };
  AI.registerSmetaAi(api, {});
  ok(reg.smeta_set_prices.safety === 'destructive' && /AZ-01: material 5, əmək 2/.test(reg.smeta_set_prices.ask({ source: 'təklif.pdf', rows: [{ code: 'AZ-01', material: 5, labour: 2 }] })) && reg.smeta_set_terms.safety === 'destructive', 'the user sees the prices and says yes before the AI saves them');
  ok(reg.smeta_set_terms.ask({ vat: 20, second_currency: 'eur', rate: 1.95 }) === 'Dravo AI smetanın şərtlərini dəyişəcək. ikinci valyuta: EUR · məzənnə: 1.95 · ƏDV, %: 20' && Object.keys(AI.smetaToolSchemas().at(-1).input_schema.properties).every((k) => reg.smeta_set_terms.ask({ [k]: 1 }).length > 45), 'each term it changes is named in the question', reg.smeta_set_terms.ask({ vat: 20 }));
  const face = read(PKG + '/smeta.js').split('const face = {')[1];
  ok(/async setPrices\(rows\) \{\s*await ready\('prices'\);/.test(face) && /async setTerms\(o\) \{\s*await ready\('settings'\);/.test(face), 'the AI changes the list on the open panel: opening it reads the list again and starts undo anew, so it comes first');
  // one home: Dravo BIM has no estimate tab, tool or report of its own, and starts without this package
  const bim = ['bim.js', 'studio.js', 'ai.js', 'bim.css'].map((f) => read('app/dravo/addons/bim/' + f)).join('\n'), src = read(PKG + '/smeta.js');
  ok(!/bim_cost|data-bim-cost|data-bim-tab="cost"|renderCost|id: 'bim-cost'|sg-bim-cost/.test(bim) && /dv\.use\('smeta'\)\?\.open/.test(bim) && !/addons\/smeta\/|use\('smeta'\)(?!\s*\?)/.test(bim.replace("addons/smeta)", '')), 'the estimate has one home; Dravo BIM opens it when it is there');
  ok(/06-smeta\/smeta\.csv/.test(bim) && /request: api/.test(bim) && /building,/.test(bim), "the project package keeps its estimate; the server is asked through Dravo BIM's one client");
  ok(!/fetch\(/.test(src) && /dravo\.report\.register\(\{ id: 'smeta'/.test(src) && /dravo\.io\.exporter\(\{ id: 'smeta-csv'/.test(src) && /dravo\.panels\.register\(\{ id: 'smeta'/.test(src), 'its report, file and panel are in the shared lists');
  ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(read(PKG + '/smeta.css')), 'no colour of its own: the tokens only');
}

section('Dravo Metal M2: barnhouse, A-frame, container house');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const E = await imp('app/dravo/addons/metal/engine.js'), M = await imp('app/dravo/addons/metal/mesh.js');
  const of = (h, role) => h.members.filter((m) => m.role === role);
  /** Closed (each half-edge once, its opposite there) and its volume (positive: faces outward). */
  const solid = ({ positions: P, indices: I }) => {
    const half = new Set(); let twice = false, vol = 0;
    for (let i = 0; i < I.length; i += 3) {
      for (let k = 0; k < 3; k++) { const key = I[i + k] + '>' + I[i + (k + 1) % 3]; if (half.has(key)) twice = true; half.add(key); }
      const [a, b, d] = [0, 1, 2].map((k) => P.slice(3 * I[i + k], 3 * I[i + k] + 3));
      vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    }
    return { closed: !twice && [...half].every((k) => half.has(k.split('>').reverse().join('>'))), vol };
  };
  const bounds = (h) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const { positions: P } of [...h.members.map(M.memberMesh), ...h.sheets.map(M.sheetMesh)]) for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
    return { lo, hi };
  };
  for (const kind of Object.keys(E.KINDS)) {
    const h = E.buildHall({ kind }), c = E.cutList(h);
    const bad = [...h.members.map(M.memberMesh), ...h.sheets.map(M.sheetMesh)].map(solid).filter((x) => !x.closed || !(x.vol > 0)).length;
    ok(!bad && !h.notes.length && Math.abs(c.kg - h.summary.mass) <= 3 && h.members.every((m) => E.profile(m.profile)), `${kind}: its preset is in range, every piece a closed solid of a real profile, the cut list's mass the building's`, [bad, h.notes, c.kg, h.summary.mass]);
  }
  const b = E.buildHall({ kind: 'barnhouse' });
  ok(of(b, 'collar').length === 3 && Math.abs(b.summary.ridge - (3.2 + 4 * Math.tan(40 * Math.PI / 180))) < 0.002, 'the barnhouse: a collar tie in each frame but the gables, whose posts carry the rafters; the ridge from the pitch', b.summary.ridge);
  const a = E.buildHall({ kind: 'aframe', span: 8, pitch: 60 });
  ok(Math.abs(a.summary.ridge - 4 * Math.sqrt(3)) < 0.002 && !of(a, 'column').length && of(a, 'rafter').every((m) => Math.abs(Math.hypot(...m.a.map((v, i) => v - m.b[i])) - 8) < 0.002 && m.net < 8 && m.length < 8.3), 'the A-frame: at 60° an equal-sided triangle on the ground, no columns', a.summary);
  ok(of(a, 'collar').length === 3 && of(a, 'floorBeam').length === 5 && ['collar', 'floorBeam'].every((r) => of(a, r).every((m) => Math.abs(m.a[0] + m.b[0] - 8) < 0.003 && m.a[0] > 0)), 'its ties and floor beams end on the rafters, both sides alike');
  const c1 = E.buildHall({ kind: 'container', size: 40, hc: true, cols: 1 }), box = bounds(c1);
  ok(box.lo.every((v) => Math.abs(v) < 0.003) && [2.438, 12.192, 2.896].every((v, i) => Math.abs(box.hi[i] - v) < 0.003), 'a 40 ft high cube fills its ISO 668 outside size, nothing sticks out', box);
  const c4 = E.buildHall({ kind: 'container', size: 20, hc: false, cols: 3, levels: 2 });
  ok(of(c4, 'post').length === 24 && c4.sheets.filter((x) => x.name === 'Yan divar').length === 4 && c4.sheets.filter((x) => x.name === 'Dam').length === 6 && Math.abs(c4.summary.ridge - 5.182) < 0.001,
    'three by two containers: each with its posts and roof, side walls only outside', c4.summary);
  ok(c1.summary.mass > 2000 && c1.summary.mass < 3900 && /ağırdır/.test(E.advice(c1.spec)) && !/yükdaşıyan/.test(E.advice(c1.spec)) && /yükdaşıyan/.test(E.advice(c4.spec)), "below a real container's empty mass (no floor, door gear, castings: said); walls taken out are said to be load-bearing", c1.summary.mass);
  const n = E.normalize({ kind: 'aframe', pitch: 20, profiles: { column: 'IPE 300', rafter: 'IPE 270' } });
  ok(n.spec.pitch === 45 && n.spec.profiles.rafter === 'IPE 270' && !('column' in n.spec.profiles) && n.notes.length === 2, "each kind has its own ranges and roles: what does not fit is said", n.notes);
  ok(E.normalize({ kind: 'container', size: 30, cols: 9 }).notes.length === 2 && E.normalize({ kind: 'container', hc: 'false' }).spec.hc === false, "a container's size and count in range");
  const glb = M.hallGlb(c4, 'K'), json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true))));
  ok(json.meshes.length === c4.members.length + c4.sheets.length + c4.clad.fittings.length && json.scenes[0].nodes.some((n) => json.nodes[n].name === 'Təbəqələr' && json.nodes[n].children.length === c4.sheets.length), 'the sheets in the GLB as a group of their own');
  const A = await imp('app/dravo/addons/metal/ai.js');
  const props = A.metalToolSchemas().find((t) => t.name === 'metal_build').input_schema.properties;
  ok(props.kind.enum.length === 7 && Object.values(E.FIELDS).flat().every((k) => k in props) && /tubular tower is not built yet/.test(A.METAL_PROMPT), 'Dravo AI can set every number of every kind, and does not promise what is not built');
  ok(/function foreign\(/.test(read('app/dravo/addons/metal/metal.js')), "a number the kind does not take is said, not dropped in silence");
}

section('Dravo Metal M3: lattice towers');
{
  const E = await imp('app/dravo/addons/metal/engine.js'), M = await imp('app/dravo/addons/metal/mesh.js');
  const of = (h, role) => h.members.filter((m) => m.role === role);
  const lv = E.towerLevels({ height: 24, base: 4, top: 1.6, panels: 0 });
  const ratios = lv.slice(1).map((l, i) => (l.z - lv[i].z) / lv[i].w);
  ok(lv[0].z === 0 && lv[0].w === 4 && Math.abs(lv.at(-1).z - 24) < 1e-9 && Math.abs(lv.at(-1).w - 1.6) < 1e-9 && Math.max(...ratios) - Math.min(...ratios) < 1e-9, 'its levels reach the top width at the top, every panel of the same proportion', ratios.slice(0, 3));
  ok(E.towerLevels({ height: 12, base: 2, top: 2, panels: 5 }).every((l, i) => l.w === 2 && Math.abs(l.z - 2.4 * i) < 1e-9), 'a straight tower: equal panels, as many as asked');
  const t = E.buildHall({ kind: 'tower' }), n = t.summary.panels;
  ok(of(t, 'horizontal').length === 4 * n && of(t, 'diagonal').length === 8 * n && t.plates.filter((p) => p.name === 'Baza plitəsi').length === 4, 'on four faces: a horizontal and two crossing braces a panel; a plate under each leg', [n, of(t, 'diagonal').length]);
  ok(of(t, 'leg').every((m) => m.length <= 12.001) && of(t, 'stringer').every((m) => m.length <= 6.001) && Math.abs(of(t, 'leg').reduce((a, m) => a + m.length, 0) - 4 * Math.hypot(24.04, 1.2, 1.2)) < 0.05, 'legs and ladder sides cut to stock lengths, nothing missing');
  // the angles' heels point out: a leg's section lies inside the square its corner makes (its outline measured from the line)
  const top = E.buildHall({ kind: 'tower', height: 12, base: 2, top: 2, platform: false, ladder: false });
  const heels = of(top, 'leg').map((m) => { const P = M.memberMesh(m).positions; const xs = P.filter((_, i) => i % 3 === 0), ys = P.filter((_, i) => i % 3 === 1); const cx = m.a[0], cy = m.a[1];
    const outX = Math.max(...xs.map((x) => (x - cx) * Math.sign(cx - 1))), inX = Math.max(...xs.map((x) => (cx - x) * Math.sign(cx - 1))), outY = Math.max(...ys.map((y) => (y - cy) * Math.sign(cy - 1))), inY = Math.max(...ys.map((y) => (cy - y) * Math.sign(cy - 1))); return inX > outX * 2 && inY > outY * 2; });
  ok(heels.length >= 4 && heels.every(Boolean), "each leg's angle turns its heel out, its two sides along the faces", heels);
  const deckZ = t.sheets[0].o[2], hatch = t.sheets.reduce((a, x) => a + x.area, 0);
  ok(t.sheets.length === 3 && deckZ > 24 && Math.abs(3.2 * 3.2 - 0.8 * 0.8 - hatch) < 0.01 && Math.max(...of(t, 'stringer').map((m) => m.b[2])) > deckZ + 1, 'the deck lies on the top with a hatch, the ladder comes up through it', [deckZ, hatch]);
  const inHatch = of(t, 'deckBeam').filter((m) => m.a[0] === m.b[0] && Math.abs(m.a[0] - 2) < 0.3).length;
  ok(!inHatch, 'no joist crosses the hatch');
  const bare = E.buildHall({ kind: 'tower', platform: false, ladder: 'false', bracing: 'k' });
  ok(!['deckBeam', 'railing', 'stringer', 'rung'].some((r) => of(bare, r).length || r in bare.spec.profiles) && !bare.sheets.length && of(bare, 'diagonal').every((m) => m.b[2] > m.a[2]), 'a bare K-braced mast: no deck, no ladder');
  ok(/1\/8/.test(E.advice(E.normalize({ kind: 'tower', height: 40, base: 2 }).spec)) && !/1\/8/.test(E.advice(t.spec)) && /külək/.test(E.advice(t.spec)), 'said: wind and foundation are not worked out; a tower too narrow for its height');
  ok(!t.notes.length && E.buildHall({ kind: 'tower', panels: 2 }).notes.some((x) => /incəliyi/.test(x)) && E.normalize({ kind: 'tower', base: 2, top: 5 }).spec.top === 2, 'legs too slender for their panels are said; the top is never wider than the base');
}

section('Dravo Metal M4: cladding, windows, doors');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const E = await imp('app/dravo/addons/metal/engine.js'), M = await imp('app/dravo/addons/metal/mesh.js'), K = await imp('app/dravo/addons/metal/clad.js');
  const of = (h, role) => h.members.filter((m) => m.role === role);
  const solid = ({ positions: P, indices: I }) => {
    const half = new Set(); let twice = false, vol = 0;
    for (let i = 0; i < I.length; i += 3) {
      for (let k = 0; k < 3; k++) { const key = I[i + k] + '>' + I[i + (k + 1) % 3]; if (half.has(key)) twice = true; half.add(key); }
      const [a, b, d] = [0, 1, 2].map((k) => P.slice(3 * I[i + k], 3 * I[i + k] + 3));
      vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    }
    return { closed: !twice && [...half].every((k) => half.has(k.split('>').reverse().join('>'))), vol };
  };
  // one wall by hand: 4 × 3 m under a gable of 1 m, a 1 × 1 m window in it
  const wall = K.surface({ name: 'w', group: 'wall', o: [0, 0, 0], run: [1, 0, 0], rise: [0, 0, 1], out: [0, -1, 0], width: 4, top: (u) => 3 + Math.min(u, 4 - u) / 2, kinks: [2], holes: [{ u0: 1.5, u1: 2.5, v0: 1, v1: 2 }], cover: 1, t: 0.1, kg: 12 });
  const area = wall.reduce((a, p) => a + p.area, 0), vol = wall.reduce((a, p) => a + solid(M.pieceMesh(p)).vol, 0);
  ok(wall.length === 4 && Math.abs(area - 13) < 1e-6 && Math.abs(vol - 1.3) < 1e-6 && Math.max(...wall.map((p) => p.h)) === 4000, 'a gable wall in metre-wide panels, cut to the slope, the window taken out: its area and volume exact', [wall.length, area, vol]);
  const rows = [];
  for (const spec of [{ kind: 'warehouse' }, { kind: 'warehouse', roof: 'mono', span: 12 }, { kind: 'hangar' }, { kind: 'workshop' }, { kind: 'barnhouse' }, { kind: 'barnhouse', glazed: true }, { kind: 'aframe' }, { kind: 'aframe', glazed: false }]) for (const cladding of ['sandwich', 'sheet']) {
    const h = E.buildHall({ ...spec, cladding }), all = [...h.clad.panels, ...h.clad.fittings];
    const bad = [...h.members.map(M.memberMesh), ...all.map(M.pieceMesh)].map(solid).filter((x) => !x.closed || !(x.vol > 0)).length;
    if (bad || h.notes.length || h.clad.panels.some((p) => p.group !== 'glass' && (p.w > 1000 || p.h > 13500))) rows.push([spec, cladding, bad, h.notes]);
  }
  const peak = E.buildHall({ kind: 'hangar', cladding: 'sheet' }).clad.panels.filter((p) => p.group === 'wall' && p.h < 300 && p.w === 1000);
  ok(!peak.length, 'no slivers at the ridge: a joint only where a panel would be too long', peak.length);
  ok(!rows.length, 'every kind, both claddings: closed solids, nothing left out, no panel longer than a lorry takes', rows);
  const bare = E.buildHall({ kind: 'warehouse' }), w = E.buildHall({ kind: 'warehouse', cladding: 'sandwich' }), c = E.cutList(w);
  ok(!bare.clad && !of(bare, 'trimmer').length && Math.abs(w.summary.mass - c.kg) <= 3 && w.summary.mass > bare.summary.mass && w.summary.mass < bare.summary.mass * 1.1 && c.clad.kg > 20000, 'a bare frame unless asked; the cladding brings its rails and trimmers, its own mass stays apart from the steel', [bare.summary.mass, w.summary.mass, c.clad.kg]);
  const roof = w.clad.panels.filter((p) => p.group === 'roof').reduce((a, p) => a + p.area, 0);
  ok(roof > w.summary.roofArea && roof < w.summary.roofArea * 1.12 && c.clad.panels.reduce((a, p) => a + p.count, 0) === w.clad.panels.length, 'the roof covers the slopes and a little over the walls; the panel list holds every panel', [roof, w.summary.roofArea]);
  // the windows: in the bays without cross bracing, clear of the frames; no rail runs through one
  const win = w.clad.openings.filter((o) => o.type === 'window'), glass = w.clad.fittings.filter((p) => p.group === 'glass' && p.o[0] < 0);
  const ys = glass.flatMap((p) => p.us.map((u) => p.o[1] + p.run[1] * u));
  ok(win.length === 12 && Math.min(...ys) > 6 && Math.max(...ys) < 42 && of(w, 'girt').filter((m) => m.a[0] < -0.1 && m.a[2] > 4.5 && m.a[2] < 5.7 && m.a[0] === m.b[0]).every((m) => !ys.some((y) => y > m.a[1] + 0.05 && y < m.b[1] - 0.05)), 'six windows a side, none in a braced bay, the rails stop at them', [win.length, Math.min(...ys), Math.max(...ys)]);
  const h = E.buildHall({ kind: 'hangar', cladding: 'sheet' }), gate = h.clad.openings.find((o) => o.type === 'gate');
  ok(gate && gate.w === 24000 && gate.h === 8000 && !of(h, 'girt').some((m) => m.a[1] > 60 && m.a[1] === m.b[1] && m.a[2] < 8 && Math.min(m.a[0], m.b[0]) < 29.9 && Math.max(m.a[0], m.b[0]) > 6.1), "the hangar's gate in the far gable, no rail across it", gate);
  const a = E.buildHall({ kind: 'aframe', cladding: 'sandwich' });
  ok(of(a, 'transom').length && a.clad.panels.some((p) => p.name === 'Şüşə vitraj') && a.clad.openings.length === 1 && a.clad.openings[0].glass && !a.clad.panels.some((p) => p.group === 'wall' && p.o[1] < 0), 'the A-frame: glass in the front with a glass door, panels behind and on the slopes');
  const low = E.buildHall({ kind: 'warehouse', cladding: 'sandwich', eave: 3, bays: 2, doors: 6 });
  ok(low.spec.sill + low.spec.winH <= 2.81 && low.notes.some((x) => /sill/.test(x)) && low.notes.some((x) => /pəncərəyə yer qalmadı/.test(x)) && low.notes.some((x) => /qapıya/.test(x)), 'what does not fit is moved or said', low.notes);
  const k = E.buildHall({ kind: 'container', cols: 1 }), k0 = E.buildHall({ kind: 'container', cols: 1, windows: 0, doors: 0 });
  const side = (x) => x.sheets.find((p) => p.name === 'Yan divar').area;
  ok(k.clad.openings.length === 5 && Math.abs(side(k0) - side(k) - 2 * 1.2 * 1.1) < 0.002 && !k0.clad && of(k, 'trimmer').length === 5 * 4 && k.sheets.length === 7, 'a container: windows cut out of its side sheets, a door in the front, a frame round each', [k.clad.openings.length, side(k0) - side(k), of(k, 'trimmer').length]);
  ok(!E.applies(bare.spec, 'windows') && E.applies(w.spec, 'windows') && !E.applies({ ...w.spec, windows: 0 }, 'sill') && !E.applies(h.spec, 'panelT') && E.applies(k.spec, 'windows'), 'the panel shows only the numbers in use');
  ok(E.normalize({ kind: 'warehouse', cladding: 'gold', panelT: 90 }).notes.length === 2 && E.normalize({ cladding: 'sandwich', panelT: '120' }).spec.panelT === 120, 'an unknown cladding or thickness is said');
  const glb = M.hallGlb(w, 'K'), json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true))));
  ok(json.meshes.length === w.members.length + w.plates.length + w.bolts.length + w.clad.panels.length + w.clad.fittings.length && json.materials.some((m) => m.name in M.GLASS_PAINT) && /paints: GLASS_PAINT/.test(read('app/dravo/addons/metal/metal.js')) && /paints: opts\.paints/.test(read('app/dravo-core.js')), "the cladding in the GLB; its glass takes Dravo's own glass through the shared core");
  ok(/mat:glass-clear/.test(Object.values(M.GLASS_PAINT)[0]) && /M\('glass-clear', 'glass'/.test(read('app/render/materials.js')), 'a glass the material library has');
  const sheet = h.clad.panels.find((p) => p.group === 'wall'), soft = M.softMesh(sheet);
  ok(soft.normals.length === soft.positions.length && !M.softMesh(w.clad.panels[0]).normals && soft.normals.every((_, i) => i % 3 || Math.abs(Math.hypot(...soft.normals.slice(i, i + 3)) - 1) < 1e-6), 'a folded sheet has normals running over its folds (no line on each fold); a flat panel needs none');
  const g = of(h, 'girt')[0], quiet = M.quietMesh(g), plain = M.memberMesh(g);
  ok(quiet.indices.length === plain.indices.length && quiet.normals.every((x) => Number.isFinite(x)) && quiet.indices.every((v, i) => [0, 1, 2].every((q) => quiet.positions[3 * v + q] === plain.positions[3 * plain.indices[i] + q])), 'a rail behind the cladding: the same solid, its hidden flange without lines');
  ok(/polada daxil deyil/.test(E.advice(w.spec)) && !/Örtük/.test(E.advice(bare.spec)) && /not checked/.test(read('app/dravo/addons/metal/ai.js')), "said: the panels' own span and load are not checked");
}

section('Dravo Metal M4: joints, bolts, true cuts');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const E = await imp('app/dravo/addons/metal/engine.js'), M = await imp('app/dravo/addons/metal/mesh.js');
  const of = (h, role) => h.members.filter((m) => m.role === role), named = (h, n) => h.plates.filter((p) => p.name === n);
  const solid = ({ positions: P, indices: I }) => {
    const half = new Set(); let twice = false, vol = 0;
    for (let i = 0; i < I.length; i += 3) {
      for (let k = 0; k < 3; k++) { const key = I[i + k] + '>' + I[i + (k + 1) % 3]; if (half.has(key)) twice = true; half.add(key); }
      const [a, b, d] = [0, 1, 2].map((k) => P.slice(3 * I[i + k], 3 * I[i + k] + 3));
      vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    }
    return { closed: !twice && [...half].every((k) => half.has(k.split('>').reverse().join('>'))), vol };
  };
  const xs = (m) => { const P = M.memberMesh(m).positions; return P.filter((_, i) => i % 3 === 0); };
  const specs = [{ kind: 'warehouse' }, { kind: 'warehouse', roof: 'mono', span: 24, pitch: 12 }, { kind: 'warehouse', span: 60 }, { kind: 'hangar' }, { kind: 'workshop' }, { kind: 'barnhouse' }, { kind: 'aframe' }, { kind: 'tower' }];
  const wrong = [], F = await imp('app/dravo/addons/metal/fab.js');
  for (const spec of specs) {
    const h = E.buildHall(spec), c = E.cutList(h);
    const open = [...h.members.map(M.memberMesh), ...h.plates.map(M.plateMesh), ...h.bolts.map(M.boltMesh)].map(solid).filter((x) => !x.closed || !(x.vol > 0)).length;
    const heavy = h.plates.filter((p) => Math.abs((solid(M.plateMesh(p)).vol - p.holes.reduce((a, q) => a + Math.PI * (q.d / 2000) ** 2 * p.t / 1000, 0)) * 7850 - p.kg) > 0.011).length;
    // every bolt goes through a hole of a plate, and the hole is the bolt's
    const holes = h.plates.flatMap((p) => { const u0 = Math.min(...p.poly.map((q) => q[0])), v0 = Math.min(...p.poly.map((q) => q[1])); return p.holes.map((q) => ({ n: p.n, d: q.d, at: [0, 1, 2].map((i) => p.o[i] + p.x[i] * (u0 + q.x / 1000) + p.y[i] * (v0 + q.y / 1000)) })); });
    const loose = h.bolts.flatMap((b) => b.at.map((q) => holes.some((o) => { const d = o.at.map((v, i) => v - q[i]), k = d[0] * b.axis[0] + d[1] * b.axis[1] + d[2] * b.axis[2]; return Math.abs(k) < 0.05 && o.d > b.d && o.d <= b.d + 6 && Math.hypot(...d.map((v, i) => v - k * b.axis[i])) < 0.001; }))).filter((x) => !x).length;
    const bars = new Set(h.members.map((m) => m.id)), bolted = spec.kind !== 'tower' ? loose : F.partsOf(h).members.reduce((s, p) => s + p.count * p.holes.length, 0) - h.bolts.filter((b) => b.kind === 'bolt').reduce((s, b) => s + b.count * (b.joins.length === 2 && b.joins.every((j) => /^L\d/.test(j) && bars.has(j)) ? 1 : b.joins.length), 0);   // a tower's bars are bolted to each other: a hole in each
    const tight = h.plates.filter((p) => p.poly.length === 4 && p.holes.some((q) => Math.min(q.x, q.y, p.w - q.x, p.l - q.y) < 0.5 * q.d + 4)).length;
    if (open || heavy || bolted || tight || Math.abs(c.kg - h.summary.mass) > 3) wrong.push([spec, { open, heavy, loose, bolted, tight, kg: [c.kg, h.summary.mass] }]);
  }
  ok(!wrong.length, 'every kind: members, plates and bolts are closed solids, a plate weighs what is drawn less its holes, every bolt goes through a hole of its size', wrong);
  const w = E.buildHall({ kind: 'warehouse' }), f = w.members.filter((m) => m.frame === 1), col = f.find((m) => m.role === 'column'), raf = f.find((m) => m.role === 'rafter'), hc = E.profile(col.profile).h / 2000;
  ok(Math.abs(Math.min(...xs(raf)) - hc - 0.02) < 1e-6 && Math.abs(Math.max(...xs(raf)) - 11.98) < 1e-6 && Math.max(...xs(col)) < hc + 1e-9, 'the rafter starts at the end plate on the column and ends at the one on the ridge: nothing runs into another', [Math.min(...xs(raf)), Math.max(...xs(raf))]);
  ok(raf.length > raf.net && raf.length <= 12 && Math.abs(raf.angles[0] - 8) < 0.11 && Math.abs(col.angles[1] - 8) < 0.11 && col.angles[0] === 0, 'the length to order reaches the longest corner; the ends are cut at the pitch', [raf.length, raf.net, raf.angles, col.angles]);
  const row = E.cutList(w).rows.find((r) => r.role === 'rafter');
  ok(row.count === 18 && row.cuts.join() === '8,8' && Math.abs(row.kgEach - raf.net * E.profile(raf.profile).kg) < 0.1, 'in the cut list: true length, both angles, the mass by the middle line', row);
  ok(named(w, 'Riqel flanşı').length === 18 && named(w, 'Mahya flanşı').length === 18 && named(w, 'Vut divarı').length === 18 && named(w, 'Sərtlik lövhəsi').length === 36 && !named(E.buildHall({ kind: 'barnhouse' }), 'Vut divarı').length, 'each of nine frames: two end plates and haunches with their stiffeners, two plates at the ridge; no haunch in a barnhouse');
  const big = E.buildHall({ kind: 'warehouse', span: 60 });
  ok(of(big, 'rafter').every((m) => m.length <= 12) && of(big, 'rafter').length === 9 * 6 && named(big, 'Calaq flanşı').length === 9 * 4 * 2 && !big.notes.length, 'a 30 m rafter in three pieces, spliced with plates and bolts', [of(big, 'rafter').length, named(big, 'Calaq flanşı').length, big.notes]);
  ok(w.bolts.filter((b) => b.kind === 'anchor').length === of(w, 'column').length + of(w, 'windColumn').length && E.cutList(w).hardware.length === 2, 'four anchors under every column; forks and turnbuckles for the rods');
  const off = E.buildHall({ kind: 'warehouse', joints: false });
  ok(!off.bolts.length && off.plates.every((p) => !p.poly) && of(off, 'rafter')[0].length > raf.length && of(off, 'rafter')[0].ends === undefined && E.normalize({ kind: 'warehouse' }).spec.joints === true, 'joints can be off: the bare lines, as before');
  const soft = E.buildHall({ kind: 'warehouse', profiles: { column: 'SHS 200×8' } });
  ok(soft.notes.length === 1 && /I profilli/.test(soft.notes[0]) && !named(soft, 'Riqel flanşı').length, 'a hollow column: said that its main joints are not made', soft.notes);
  ok(/möhkəmliyi yoxlanmayıb/.test(E.advice(w.spec)) && !/möhkəmliyi/.test(E.advice(off.spec)) && /Qüllənin düyünləri/.test(E.advice(E.normalize({ kind: 'tower' }).spec)) && /strength of bolts, plates, welds and anchors is not checked/.test(read('app/dravo/addons/metal/ai.js')), 'said: the joints are sized by rule of thumb; what is not in them');
}

section('Dravo Metal M4: bolted towers, part marks, DSTV, SDNF, drawings; M5: the workshop');
{
  const E = await imp('app/dravo/addons/metal/engine.js'), F = await imp('app/dravo/addons/metal/fab.js'), D = await imp('app/dravo/addons/metal/drawings.js'), W = await imp('app/dravo/addons/metal/workshop.js');
  const of = (h, role) => h.members.filter((m) => m.role === role);
  const w = E.buildHall({ kind: 'warehouse' }), parts = F.partsOf(w), mark = (r) => parts.members.filter((p) => p.role === r);
  ok(parts.members.reduce((s, p) => s + p.count, 0) === w.members.length && parts.plates.reduce((s, p) => s + p.count, 0) === w.plates.length && w.members.every((m) => parts.markOf.has(m.id)), 'every member and plate has a mark');
  ok(mark('column').length === 1 && mark('column')[0].count === 18 && mark('girt').length === 1, 'pieces alike when turned round are one mark: left and right columns, both walls', mark('column').length);
  const col = mark('column')[0], face = (f) => col.holes.filter((h) => h.face === f);
  ok(face('o').length + face('u').length === 10 && face('v').length === 2 && !(face('o').length && face('u').length) && col.holes.every((h) => h.x > 0 && h.x < col.length), "a column's flange holes for the rafter, on one flange, two in the web for the eave struts", col.holes.length);
  const nc = F.dstv(col, { title: 'Anbar 24×48 m' }).split('\r\n'), head = nc.slice(2, 26);
  ok(nc[0] === 'ST' && nc.at(-2) === 'EN' && /^\*\*/.test(nc[1]) && head[7].trim() === 'I' && head[5].trim() === '18' && Math.abs(Number(head[8]) - col.length) < 0.01 && Number(head[9]) === 450 && Number(head[16]) + Number(head[17]) === (col.cut.ws + col.cut.we) && nc[26] === 'BO', 'its NC file: header in the standard\'s order, cuts, holes', nc.slice(0, 28));
  ok(nc.every((l) => /^[\x20-\x7e]*$/.test(l) && l.length <= 80) && nc.filter((l) => /^  [ovuh] +[\d.]+[osu] +[\d.]+ +[\d.]+ +0\.00$/.test(l)).length === col.holes.length, 'plain ASCII, a line a hole');
  const pl = F.dstv(parts.plates.find((p) => p.name === 'Vut divarı')).split('\r\n'), ak = pl.slice(pl.indexOf('AK') + 1, -2);
  ok(ak.length === 4 && ak[0] === ak.at(-1) && pl[9].trim() === 'B', 'a plate by its closed outline');
  // a C lies with its web at the back and an angle on its leg: X, Y, Z right-handed for every section
  const dot3 = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const tw = E.buildHall({ kind: 'tower' });
  ok([...w.members, ...tw.members.filter((m) => !m.path)].every((m) => { const f = F.frameOf(m); return Math.abs(dot3(crs(f.X, f.Y), f.Z) - 1) < 1e-9; }), "the piece's axes are right-handed");
  const sd = F.sdnf(w, { date: new Date(0) }).split('\r\n'), at = (p) => sd.indexOf('Packet ' + p);
  ok(sd[1] === '"SDNF Version 3.0"' && sd[at(10) + 1] === `"millimeters" ${w.members.length}` && at(20) - at(10) - 2 === w.members.length * 10 && sd[at(20) + 1].endsWith(' ' + w.plates.length) && sd.every((l) => l.length <= 132 && /^[\x20-\x7e]*$/.test(l)), 'SDNF: ten records a member, the plates, the holes');
  // the tower: spliced legs, crossing braces bolted once, a cage that ends under the deck
  const cross = tw.bolts.filter((b) => b.count === 1 && b.joins.length === 2 && b.joins.every((j) => /^DG/.test(j)));
  ok(cross.length === 4 * tw.summary.panels && tw.plates.filter((p) => p.name === 'Ayaq calaq lövhəsi').length === 8 * (of(tw, 'leg').length / 4 - 1), 'crossing braces bolted where they cross, two plates at each leg splice');
  const hoops = of(tw, 'hoop');
  ok(hoops.length > 10 && hoops[0].a[2] === 2.5 && Math.max(...hoops.map((m) => m.a[2])) < tw.sheets[0].o[2] - 0.1 && of(tw, 'cageStrip').length && !of(E.buildHall({ kind: 'tower', cage: false }), 'hoop').length && /qoruma yoxdur/.test(E.advice(E.normalize({ kind: 'tower', cage: false }).spec)), "the ladder's cage from 2.5 m to under the deck; without it, said");
  ok(E.buildHall({ kind: 'tower', bracing: 'k' }).plates.filter((p) => p.name === 'Düyün lövhəsi').length === 4 * tw.summary.panels, 'K braces meet on a gusset');
  ok(F.dstvFiles(tw).skipped.join() === F.partsOf(tw).members.filter((p) => p.bent).map((p) => p.mark).join() && F.dstvFiles(w).files.length === parts.members.length + parts.plates.length, 'one file a mark; a bent hoop has none, and is said');
  const pages = D.shopDrawings(w), txt = pages.flatMap((p) => p.items.filter((i) => i.kind === 'text').map((i) => i.text));
  ok(pages.length === 1 + parts.members.length + Math.ceil(parts.plates.length / 6) && parts.members.every((p) => txt.some((t) => t.startsWith(p.mark))) && txt.includes('Anker planı') && pages.every((p) => p.items.every((i) => i.kind === 'text' ? Number.isFinite(i.x + i.y) : i.cmds.flat().every((v) => typeof v === 'string' || Number.isFinite(v)))), 'the drawings: a general sheet, a sheet a member mark, six plates a sheet');
  ok(Object.keys(E.KINDS).every((kind) => D.shopDrawings(E.buildHall({ kind })).length > 1 && W.workshopReport(E.buildHall({ kind })).sections.length >= 4), 'drawings and a production plan for every kind');
  const plan = F.cuttingPlan(w);
  ok(plan.profiles.filter((p) => p.stock).every((p) => p.bars.every((b) => b.special || b.parts.reduce((s, x) => s + x.length + 4, 0) - 4 + b.left <= p.stock) && p.bars.reduce((s, b) => s + b.parts.length, 0) >= parts.members.filter((q) => q.profile === p.profile).reduce((s, q) => s + q.count, 0)) && !plan.long.length, 'every piece in a bar, no bar over its stock length');
  const a = W.workshopPlan(w, { crew: 4 }), b = W.workshopPlan(w, { crew: 8, price: 2 });
  ok(a.hours > 0 && a.days > b.days && b.cost === Math.round(b.orderKg * 2) && a.cost === null && a.orderKg >= w.summary.mass, 'hours, days by the crew, material by a price given', [a.hours, a.days, b.days]);
}

section('Realistic: library glass is glass');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const v = read('app/view3d.js'), r = read('app/dravo-realistic.js');
  const draw = v.slice(v.indexOf('  draw() {'), v.indexOf('  draw() {') + 6000), at = (q) => draw.indexOf(q);
  ok(at('h.before?.()') > 0 && at('this.build(); this.builtFor') > at('h.before?.()') && at('h.built?.()') > at('this.build(); this.builtFor') && at('this.drawScene(tc)') > at('h.built?.()'), 'the draw hook: before, then built (the scene is up to date), then the picture');
  ok(/built: upgradeSceneMaterials/.test(r) && !/realGround\.visible = true;[^}]*upgradeSceneMaterials\(\)/.test(r), 'the realistic materials go on after a rebuild, so its first frame and the path tracer have them');
  ok(/userData\.ccMat = id/.test(read('app/render/three-mats.js')) && /lib\?\.glass > 0/.test(r) && /obj\.castShadow = !glass/.test(r) && /!obj\.material\.userData\.dravoGlass\) \{ obj\.visible = false/.test(r), 'a library glass: see-through, no solid shadow, its opaque back side away; a second copy of a pane stays');
}

section('the shared core: one set of tools, one scene, one report, one render, one import/export');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const C = await imp('app/dravo-core.js');
  const ids = C.COMMON_TOOLS.map((t) => t.id);
  ok(['select', 'delete', 'move', 'rotate', 'orbit', 'pan', 'zoom', 'extents', 'undo', 'redo', 'tape'].every((x) => ids.includes(x)) && new Set(ids).size === ids.length, 'the common tools: select, delete, move, rotate, orbit, pan, zoom, measure, undo, redo; each once', ids);
  const csv = C.tableCsv({ columns: [{ id: 'a', label: 'Ad' }, { id: 'b', label: 'Say' }], rows: [{ a: 'Tir, IPE 200', b: 3 }, { a: 'Dirək "HEA"', b: 2 }] });
  ok(csv.startsWith('\ufeffAd,Say\r\n') && csv.includes('"Tir, IPE 200",3') && csv.includes('"Dirək ""HEA""",2'), 'a table as CSV: quoted where it must be, for Excel', csv);
  const md = C.reportMarkdown({ title: 'Kəsim siyahısı', sections: [{ title: 'Profillər', table: { columns: [{ id: 'p', label: 'Profil' }], rows: [{ p: 'IPE|200' }] }, total: 'Cəmi 1' }] });
  ok(/^# Kəsim siyahısı/.test(md) && /\| Profil \|/.test(md) && /IPE\\\|200/.test(md) && /\*\*Cəmi 1\*\*/.test(md), "a report as Markdown: the PDF's source", md);
  ok(C.CORE_TOOLS.map((t) => t.name).join() === 'report_list,report_make,export_list,export_file', 'Dravo AI: reports and exports through the core');
  const core = read('app/dravo-core.js'), mcSrc = read('app/modelcraft.js'), json = read('app/dravo.json');
  ok(/Object\.assign\(window\.modelcraft, \{ act, setTool, zoomExtents, download, frameSelection, onSelection/.test(mcSrc), "the page's own tool and command switches are open to the core");
  ok(/Object\.assign\(K, services\)/.test(core) && /api\.provide\(services\)/.test(core), 'dravo.tools, dravo.scene, dravo.report, dravo.render, dravo.io');
  ok(json.indexOf('"dravo-core.js"') > 0 && json.indexOf('"dravo-core.js"') < json.indexOf('"dravo-ai.js"'), 'loaded first of Dravo');
  const bim = read('app/dravo/addons/bim/bim.js'), fac = read('app/dravo-factory.js'), ai = read('app/dravo-ai.js'), adds = read('app/dravo-addons.js'), bs = read('app/dravo/addons/bim/studio.js');
  ok(/dravo\.scene\.insertGlb\(bytes, \{/.test(bim) && !/importGltfScene/.test(bim) && !/importGltfScene/.test(fac), 'BIM, Factory, Kitchen and Sculpt bring their models in through one routine');
  ok(/id: 'bim-ifc'/.test(bim) && /id: 'bim-package'/.test(bim) && /id \+ '-production'/.test(fac), 'their reports and files are in the one report and export lists');
  ok(/dravo\.report\?\.download/.test(bim), 'one download');
  ok(/import\('\.\/io\/gltf-write\.js'\)/.test(core) && /import\('\.\/io\/gltf\.js'\)/.test(core) && fs.existsSync(path.join(REPO, 'app/io/gltf-write.js')), 'GLB out from the writer, in from the reader');
  ok(/from '\.\/dravo-core\.js'/.test(adds) && /from '(\.\.\/)*\.?\/?dravo-core\.js'/.test(bs) && !/ICON_BASE/.test(adds) && !/ICON_BASE/.test(bs), 'one icon builder: no copies');
  ok(/dravo\.tools\.use\(input\.tool\)/.test(ai) && /T\.run\(act\)/.test(ai) && !/querySelector\('\[data-act="undo"\]'\)/.test(ai), "Dravo AI's commands go through the core, not the page's buttons");
  ok(/b\.click\(\);[\s\S]{0,400}cc-space-change/.test(ai), "the AI's theme change tells the page (cc-space-change)");
}

section('the unified screen (Hybrid): one icon per meaning, the work modes, the start page');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const M = await imp('app/dravo-mode.js'), I = await imp('app/dravo/icons.js'), H = await imp('app/dravo-hybrid.js');
  ok(M.firstMode('advanced', false) === 'hybrid' && M.firstMode('advanced', true) === 'advanced' && M.firstMode('minimal', true) === 'minimal' && M.firstMode('gone', true) === 'hybrid', 'Hybrid is the first screen, once for everyone; what is chosen after that is kept');
  ok(I.iconClashes().length === 0, 'no picture stands for two meanings', I.iconClashes());
  const missing = Object.values(I.ICONS).filter((n) => !/^(ti|bi)-/.test(n)).flatMap((n) => ['monochrome-black', 'monochrome-white', 'orange-black', 'orange-white'].map((d) => `${d}/${n}.svg`)).filter((f) => !fs.existsSync(path.join(ICON_DIR, f)));
  ok(!missing.length, 'every picture is in the pack, in its four colours', missing.slice(0, 6));
  const k = createKernel({ win: null, appReady: Promise.resolve(true), log: quiet }), modes = k.work.modes();
  ok(modes.every((m) => H.WORK_START[m] && H.WORK_DRAW[m]), 'every work mode has its start and its drawing tools', modes);
  const known = new Set(Object.keys(I.ICONS)), used = [...H.SIDE, ...H.EDIT, ...Object.values(H.WORK_DRAW).flat()].flat();
  ok(used.every((t) => known.has(t)), 'every tool on its bars has a picture', used.filter((t) => !known.has(t)));
  const w = read('app/dravo-welcome.js'), works = [...w.matchAll(/^    work: '(\w+)'/gm)].map((m) => m[1]), icons = [...w.matchAll(/^    icon: '([\w-]+)'/gm)].map((m) => m[1]);
  ok(works.length === 8 && works.every((x) => modes.includes(x)) && ['sketch', 'bim', 'furniture', 'render', 'sculpt'].every((x) => works.includes(x)), 'the start page: every card is a work mode, and every work mode has a card', works);
  ok(icons.length === 8 && icons.every((x) => known.has(x)), "its cards have the app's own pictures", icons);
  const hy = read('app/dravo-hybrid.js'), css = read('app/dravo-hybrid.css');
  ok(!/\.innerHTML = .*mc-menu/.test(hy) && /mc-menu/.test(hy) && css.split('\n').filter((l) => /^[^@}/\s].*\{/.test(l) && !/^(:root|html)|^\.dvh|^\.dvu/.test(l)).length === 0, 'its styles touch only itself and the page while it is on');
}

section('the scene look, and Dravo AI: sees its work, asks before it destroys');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const src = read('app/dravo-look.js'), pure = src.slice(src.indexOf('export const LOOKS'), src.indexOf('// ---- the pictures and passes'));
  const L = await import('data:text/javascript,' + encodeURIComponent(pure));   // the part that needs no three.js
  ok(L.isWeakGpu('ANGLE (Google, Vulkan (SwiftShader Device))') && L.isWeakGpu('Intel(R) HD Graphics 4000') && !L.isWeakGpu('NVIDIA GeForce RTX 3060') && !L.isWeakGpu(''), 'a weak GPU gets the light version');
  ok(L.lookLight({ shadows: true }).sun > L.lookLight().sun && L.lookLight({ shadows: true, sunUp: false }).sun === 0, 'with shadows the sun leads; no sun at night');
  ok([true, false].every((d) => { const g = L.lookGround(d); return g.back < g.axis && g.axis < 0.8 && g.grid < 0.2; }) && !/CanvasTexture|createLinearGradient/.test(src), "the ground: a quiet grid and axes, and the theme's own background");
  const th = read('app/sketchgen-theme.css');
  ok((th.match(/--(sheet-2|sg-surface|sg-surface-solid): var\(--sheet\)/g) || []).length === 6, 'one ground: the bars, the panels and the scene are the same colour in both themes');
  const A2 = await imp('app/dravo/ai/app-tools.js');
  ok(A2.APP_TOOLS.every((t) => A2.APP_PROMPT.includes(t.name)), "the prompt names every one of the app's tools");
  const topics = [{ slug: 'section', scope: 'mc', title: 'Section planes', keywords: ['cut'], summary: 'Cut the model' }, { slug: 'door', scope: 'mc', title: 'Doors', keywords: [], summary: 'Put a door' }];
  const found = A2.findHelp(topics, { 'mc/section': 'x'.repeat(900) + ' section box', 'mc/door': 'a door' }, 'section box');
  ok(found.length === 1 && found[0].title === 'Section planes' && found[0].text.includes('section box') && !A2.findHelp(topics, {}, '').length, 'the help: the topic that answers, its text from where it answers', found.map((f) => f.title));
  ok(A2.fitSize(2400, 1200).join() === '1200,600' && A2.fitSize(300, 200).join() === '300,200', 'the picture for the AI: small enough, never enlarged');

  const asked = [];
  let yes = false;
  const win = { ccConfirm: async (t) => { asked.push(t); return yes; } };
  const k = createKernel({ win, appReady: Promise.resolve(true), log: quiet });
  let ran = 0;
  k.feature({ id: 'tools', activate(api) {
    const t = (name, more) => api.ai.tools.register({ name, description: 'A tool of the test.', input_schema: { type: 'object' }, run: () => { ran++; return { ok: true }; }, ...more });
    t('look_at', { group: 'read' }); t('make_it', {}); t('wipe_it', { safety: 'destructive', ask: 'Wipe it?' });
    t('maybe_it', { safety: (i) => (i.all ? 'destructive' : 'edit') }); t('own_ask', { safety: 'destructive', asks: true }); t('breaks', { run() { throw new Error('boom'); } });
  } });
  await tick();
  const T = k.ai.tools;
  ok(T.safety('look_at') === 'read' && T.safety('make_it') === 'edit' && T.safety('wipe_it') === 'destructive' && T.safety('maybe_it') === 'edit' && T.safety('maybe_it', { all: true }) === 'destructive', 'how careful a call must be: by its group, by what it says, by its input');
  const no = await T.run('wipe_it');
  ok(no.ok === false && no.declined === true && ran === 0 && asked.join() === 'Wipe it?', "a destructive tool asks first; the user's no stops it", no);
  yes = true;
  ok((await T.run('wipe_it')).ok && ran === 1 && (await T.run('make_it')).ok && (await T.run('own_ask')).ok && asked.length === 2, 'yes runs it; an edit does not ask; a tool that asks by itself is not asked twice', asked);
  ok((await T.run('breaks')).error === 'boom' && (await T.run('gone_away')).ok === false, 'a tool that throws, or is not there, answers with the reason');

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64').toString('base64');
  const talk = (content) => [{ role: 'user', content: 'look' }, { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'viewport_snapshot', input: {} }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content }] }];
  const tryIt = (c) => { try { return G.cleanConversation(talk(c)); } catch (e) { return e; } };
  const good = tryIt([{ type: 'text', text: '{"ok":true}' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: png } }]);
  ok(!(good instanceof Error) && JSON.stringify(good).includes(png), 'the server passes the picture of a tool result on', good?.message);
  ok(tryIt([{ type: 'document', source: { type: 'url', url: 'http://x' } }]) instanceof Error && !(tryIt('{"ok":true}') instanceof Error), 'and nothing but text and pictures');
  ok(/dravo\.ai\.tools\.run\(/.test(read('app/dravo-ai.js')) && /toolContent\(result\)/.test(read('app/dravo-ai.js')), "Dravo AI's loop runs tools through the kernel, pictures included");

  const AU = await imp('devshell/ai-audit.mjs');
  const sets = [];
  for (const file of AU.FILES) sets.push({ file, tools: AU.toolsOf(await imp('app/' + file)) });
  const wrong = AU.auditSet(sets).filter((r) => r.issues.length);
  ok(sets.every((s) => s.tools.length) && !wrong.length, 'the free audit of every tool of the AI: node devshell/ai-audit.mjs', wrong.length ? wrong : sets.filter((s) => !s.tools.length).map((s) => s.file));
  ok(AU.auditTool({ name: 'Bad', description: 'short', input_schema: { type: 'object', properties: { a: { enum: [] } }, required: ['b'] } }).length === 4, 'and it finds what is wrong');
}

section('found while checking: small things that were wrong');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const E = await imp('app/dravo/addons/metal/engine.js');
  ok(E.normalize({ kind: 'A-frame' }).spec.kind === 'aframe' && E.normalize({ kind: 'barn house' }).spec.kind === 'barnhouse' && E.normalize({ kind: 'castle' }).spec.kind === 'warehouse', 'Dravo Metal: a kind written another way is still that kind');
  const re = read('app/dravo-realistic.js');
  ok(/if \(state\.ptBusy\) \{ state\.ptAgain = true; return; \}/.test(re) && /if \(state\.ptAgain\) \{ state\.ptAgain = false; pausePtAndRebuild\(\); \}/.test(re), 'Realistic: a model changed while the tracer was being prepared is traced after it');
  const sky = re.slice(re.indexOf('function makeSkyEnvironment'), re.indexOf('/** Atmospheric sky dome texture'));
  const tex = new Function('THREE', sky + '; return makeSkyEnvironment({ zenith: [0, 0, 1], horizon: [1, 1, 1], ground: [0, 1, 0] });')({ DataTexture: class { constructor(data, w, h) { Object.assign(this, { data, w, h }); } } });
  const px = (y) => [...tex.data.slice(y * tex.w * 4, y * tex.w * 4 + 3)].join();
  ok(px(tex.h - 1) === '0,0,255' && px(0) === '0,255,0', "the traced picture's sky is the right way up: its last row is the zenith", [px(0), px(tex.h - 1)]);
  const ad = read('app/dravo-addons.js');
  ok(/ArrowDown: at \+ 1/.test(ad) && /if \(held\)/.test(ad), 'the Addon menu: the arrows walk it, and a row opened keeps the keyboard');
}

section('the page in the language of the visitor: the texts of its markup');
{
  const S = await imp('devshell/serve.mjs');
  const html = '<html><body><button title="Undo">Undo</button><p>zzz not a text</p><script>"Undo"</script></body></html>';
  const az = S.pageTexts(html, 'az'), en = S.pageTexts(html, 'en');
  ok(Object.keys(en).length === 0 && Object.keys(az).join() === 'Undo' && az.Undo !== 'Undo', 'what the app has a translation for, and nothing else', az);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
