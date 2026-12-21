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
const { bimToolSchemas, BIM_PROMPT } = await imp('app/dravo/ai/bim-tools.js');
const G = await imp('devshell/ai-gateway.mjs');

const quiet = { error() {} };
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
  ok(all.some((t) => t.name === 'offset_face') && all.some((t) => t.name === 'bim_build') && all.some((t) => t.name === 'studio_view'), 'the main tools are there');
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
  const files = ['app/dravo-realistic.js', 'app/dravo-bim.js', 'app/dravo-bim-studio.js', 'app/dravo-welcome.js', 'app/dravo-ai.js'];
  for (const p of files) {
    const src = read(p);
    ok(/dravo\.feature\(\{\s*id: '[a-z-]+'/.test(src), `${p} is a kernel feature`);
    ok(!/window\.dravo(Bim|BimStudio|Realistic|Ai)\b/.test(src), `${p} sets and reads no window.dravo… global`);
    ok(!/setInterval\(/.test(src) && !/setTimeout\(init/.test(src), `${p} has no polling and no start-up timer`);
  }
  ok(!/view\.draw = /.test(read('app/dravo-realistic.js')), 'Realistik does not replace the view\'s draw() (it uses its draw hook)');
  const studio = read('app/dravo-bim-studio.js'), embed = read('app/dravo-cad-embed.js');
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
}

section('one name: Dravo');
{
  const { dravoName, dravoNames } = await imp('app/dravo/brand.js');
  ok(dravoName('3DGEN memarı: hazır · 3DGEN.studio') === 'Dravo BIM memarı: hazır · Dravo CAD', "the engine's own words come under Dravo's name");
  const r = dravoNames({ ok: true, reply: '3DGEN built it', list: ['3dgen'], n: 2, 'key-3DGEN': 1 });
  ok(r.reply === 'Dravo BIM built it' && r.list[0] === 'Dravo BIM' && r.n === 2 && 'key-3DGEN' in r, 'every string in a tool result, keys left alone');
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const userFacing = ['app/dravo-bim.js', 'app/dravo-bim-studio.js', 'app/dravo-ai.js', 'app/dravo/ai/bim-tools.js', 'app/dravo/ai/model-tools.js',
    ...['az', 'en', 'ru', 'tr'].map((l) => `app/dravo/lang/${l}.json`)];
  for (const p of userFacing) {
    // what may still say it: the pattern that knows an old file's building ("BIM — 3DGEN") and comments about it
    const lines = read(p).split('\n').filter((l) => /3DGEN/i.test(l) && !/isBimName|BIM — \(Dravo\|3DGEN\)|before the rename/.test(l));
    ok(!lines.length, `${p} says Dravo, not 3DGEN`, lines[0]);
  }
  const C = await imp('app/dravo-bim-concept.js');
  ok(C.roleOf('BIM — Dravo') === 'bim' && C.roleOf('BIM — 3DGEN') === 'bim', "the building's group is known by its new name and in older files by the old one");
}

section("Dravo's language files");
{
  const dir = path.join(REPO, 'app/dravo/lang');
  const read = (l) => JSON.parse(fs.readFileSync(path.join(dir, l + '.json'), 'utf8'));
  const en = read('en'), keys = Object.keys(en).filter((k) => !k.startsWith('@'));
  ok(keys.length > 50 && keys.every((k) => /^dravo\.[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(k)), 'every key is a dravo.* key the app accepts');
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
  ok(/refs: dravo\.use\('references'\)\?\.wire\?\.\(\)/.test(ai), 'the AI request carries the references');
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
  ok(!/slots\.add\('header'/.test(read('app/dravo-realistic.js')) && !/slots\.add\('header'/.test(read('app/dravo-bim.js')), 'Realistik and BIM have no header buttons (the view switch has them)');
}

section('one loader: the Dravo mark, on every wait');
{
  const L = await imp('app/dravo/loader.js');
  ok(typeof L.busy === 'function' && typeof L.ripple === 'function', 'the loader offers busy() and ripple()');
  const css = fs.readFileSync(path.join(REPO, 'app/dravo/loader.js'), 'utf8'), embed = fs.readFileSync(path.join(REPO, 'app/dravo-cad-embed.css'), 'utf8');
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
  ok(/dravo\.feature\(\{ id: 'factory', requires: \['studio'\]/.test(src), 'a kernel feature after the studio');
  ok(!/contentDocument|contentWindow\.(?!postMessage)/.test(src), 'it does not reach into the studio\'s page');
  ok(/if \(!which \|\| e\.origin !== originOf\(which\)\) return;/.test(src) && /HOSTS\.indexOf\(e\.origin\) < 0/.test(embed), "both ends check where a message comes from (each studio: its own server's origin)");
  ok(!/parent\.document/.test(embed), 'the studio\'s page does not reach into Dravo');
  for (const n of ['Dravo Factory', 'Dravo Kitchen']) ok(embed.includes(n) && src.includes(n), n + ' is its name');
  ok(/--accent: #DF7F5F/.test(css) && /--accent: #D97757/.test(css) && /\.accent-button \{ display: none/.test(css), "one accent, Dravo's, in both themes");
  ok(css.includes('polygon(22% 12%, 78% 12%, 100% 38%, 50% 88%, 0% 38%)'), "the studio's loader has the Dravo mark's shapes");
  const studio = read('app/dravo-bim-studio.js');
  ok(/function addView\(/.test(studio) && /addView,/.test(studio), 'the view switch takes other features\' views');
  const man = JSON.parse(read('app/dravo.json')).scripts.map((s) => s.src);
  ok(man.indexOf('dravo-factory.js') > man.indexOf('dravo-bim-studio.js'), 'on the page after the studio');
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
  ok(/model\.change\(name,/.test(src) && /makeEditable\(m, made\.def\)/.test(src), 'a product comes into the model as one undo step, editable like the BIM building');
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
  ok(/renderstudio \(Dravo Render/.test(read('app/dravo-shell.js')), 'dravo_view knows the view');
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
  ok(/link\.shift = \[d\[0\], -d\[2\], d\[1\]\]/.test(src) && /mmul\(old\.m, translation\(\[-s\[0\], -s\[1\], -s\[2\]\]\)\)/.test(src) && /p\.insts\.get\(link\.iid\)\.hidden = true/.test(src), 'it comes back where it was: the Mesh Editor\'s recentring undone, the old one hidden, one undo step');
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
  ok(['az', 'en', 'ru', 'fa'].every((l) => new RegExp(`\\b${l}: \\{ cm: `).test(panel)) && /'\[' \|\| k === '\]'/.test(panel) && /k === 'q' \|\| k === 'Q'/.test(panel), 'the panel: four languages, keys for size, strength, symmetry and drawing');
  ok(/sculpt \(Dravo Sculpt/.test(read('app/dravo-shell.js')) && /\{ id: 'sculpt', name: 'Sculpt'/.test(read('app/dravo-welcome.js')), 'dravo_view and the starter know it');
}

section('one starter for every studio: the Dravo Render opening screen, in Dravo');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const w = read('app/dravo-welcome.js'), css = read('app/dravo/dravo.css');
  ok(/class="sg-welcome-modal sg-start-page dv-start"/.test(w) && /data-wl-studios/.test(w) && /data-wl-langs/.test(w), 'the opening screen: cards, the studios on the right, the languages in the bar');
  for (const id of ['model', 'ai', 'bim', 'cad', 'factory', 'kitchen', 'render', 'renderstudio']) ok(new RegExp(`\\{ id: '${id}', name: '`).test(w), `the studios list has ${id}`);
  ok(/title: 'Metal fabrik'/.test(w) && !/Zavod \/ Sex/.test(w), 'the factory card is Metal fabrik');
  ok(/title: 'Render Studio'/.test(w) && /api\.views\.set\('renderstudio'\)/.test(w), 'the Render card opens Dravo Render Studio');
  ok(/data-wl-lang /.test(w) && /data-wl-theme="paper"/.test(w) && /data-wl-country/.test(w) && /data-wl-unit/.test(w) && /data-wl-ref="price"/.test(w), 'its settings are the start page\'s: language, theme, country, unit, price list');
  ok(/'\/api\/studio\/render\/art\/opening-hero\.png'/.test(w), "its picture is Dravo Render's own, read from its folder");
  ok(/\.dv-start-title \{[^}]*color: var\(--dv-st-acc\); \}/.test(css) && !/\.dv-start-title \{[^}]*gradient/.test(css), 'its title: one plain colour, no gradient');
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
  ok(/menu: Object\.freeze\(\{\s*context\(fn\)/.test(ker) && /contextItems,/.test(ker), 'features add right-click items through the kernel');
  ok(/window\.dravo\?\.contextItems\?\.\(sel/.test(menu), "the model's right-click menu shows them");
  ok(/Dravo Factory-də düzəlt/.test(src) && /Dravo Kitchen: mətbəxə çevir/.test(src) && /'Yerinə qoy'/.test(src), 'Make in Dravo Factory, Turn into a Dravo Kitchen, Put it back');
  ok(/hideSel\(d, S\.withOutline\(d, link\.source\.sel\), true\)/.test(src) && /\[model\.root\.id, \.\.\.\(src \? \[src\.def\.id\] : \[\]\)\]/.test(src), 'what it replaces is hidden in the same undo step, not deleted');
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
  ok(M.MODES.join() === 'advanced,minimal' && M.MODE_TOOL.name === 'dravo_mode' && M.UI_TOOL.name === 'dravo_ui', 'two modes, and two AI tools: dravo_mode and dravo_ui');
  const parts = Object.keys(M.PARTS);
  ok(['header', 'toolbar', 'tools', 'left', 'right', 'dock', 'measure', 'views', 'navcube'].every((p) => parts.includes(p)), 'the AI can bring out each part of the interface');
  ok(parts.every((p) => css.includes(`:not([data-dv-show~="${p}"])`)), 'every part is hidden in Minimal until it is shown');
  ok(M.UI_TOOL.input_schema.properties.hide.items.enum.includes('all') && M.UI_TOOL.input_schema.properties.tab.enum.join() === 'info,style,scenes,pro', 'it puts everything away, and picks the right panel tab');
  ok(/You are the interface/.test(M.MODE_PROMPT) && /dravo_ui hide/.test(M.MODE_PROMPT) && /keep their own panels/.test(M.MODE_PROMPT), 'the AI is told: open only what a request needs, put it away, studios keep their panels');
  ok(/if \(!offPrompt\) offPrompt = api\.ai\.prompt\.add\(MODE_PROMPT/.test(js) && /offPrompt\?\.\(\); offPrompt = null;/.test(js), 'that prompt is sent only while Minimal is on');
  ok(!/\.remove\(\)/.test(js.replace(/(chip|aiTab|fs)\.remove\(\)/g, '')), 'Minimal only hides: nothing of the page is taken away');
  ok(/html\[data-dravo-mode="minimal"\] \.sg-ai-drawer \{/.test(css) && /\.dv-ai-open \.mc-stage/.test(css) && /\.dv-ai-open \.dv-ext/.test(css), 'Dravo AI docked on the right, the scene and the studios beside it');
  ok(/e\.code !== 'KeyM'/.test(js) && /!e\.altKey/.test(js), 'Alt+M switches (Ctrl+Shift+M stays the Problems panel)');
  ok(/api\.storage\.set\('mode', mode\)/.test(js) && /data-dv-set-mode/.test(js), 'kept in this browser; Settings › Dravo has the switch');
  ok(/data-wl-mode="minimal"/.test(wl) && !/Minimal · tezliklə/.test(wl) && /api\.use\('mode'\)\?\.set\(b\.dataset\.wlMode\)/.test(wl), 'the start page switches the mode');
  ok(/const on = !\/\^\(select\|orbit\|pan\|zoom\)\$\/\.test\(name\)/.test(js), 'a drawing tool in hand shows the measurement box');
  ok(/#touchViewportControls/.test(read('app/dravo-sculpt.css')), "Dravo Sculpt: the Mesh Editor's touch bar is hidden too");
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
