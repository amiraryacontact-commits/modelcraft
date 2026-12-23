#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-dravo-building.mjs — each Dravo file its own BIM building (dravo/addons/bim/building.js) against an engine that, like the
 * real one (3dgen-ai/server/dgen_parts/holding.py), has one building open at a time: two files, two tabs, a file closed without
 * saving, a page that reloads, work not kept yet, a file opened while a request runs; what the file has room for, and its
 * autosave copy.
 *   node bin/test-dravo-building.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const VERBOSE = process.argv.includes('--verbose');
const imp = (p) => import(pathToFileURL(path.join(APP, p)).href);
const read = (p) => fs.readFileSync(path.join(APP, p), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, got) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (got !== undefined ? ' -> ' + JSON.stringify(got) : '')); } };
const section = (s) => console.log('\n== ' + s);
const err = (p) => p.then(() => null, (e) => e);

const { makeBuilding, changes } = await imp('dravo/addons/bim/building.js');
const { Model, EXT_MAX, extFits } = await imp('model.js');
const { createKernel } = await imp('dravo/kernel.js');

/** The engine: one building, whose it is, what was set aside. `log` has every request it answered. */
function engine() {
  const E = { now: null, hold: null, stamp: null, unkept: false, parked: [], log: [], n: 0, gate: null, down: false };
  const id = (p) => `${p}${++E.n}`;
  E.ask = async (p, body, hold) => {
    if (E.down) throw Object.assign(new Error('down'), { down: true });
    if (E.gate) await E.gate(p);
    E.log.push(p);
    const own = () => { if (hold !== E.hold) throw Object.assign(new Error('other'), { other: true }); };
    const state = () => ({ has_model: !!E.now, version: E.now?.version ?? 0, storeys: E.now ? [{ name: E.now.name }] : [], hold: E.hold, loose: !!E.now && !E.hold });
    const park = () => { if (E.now && (!E.hold || E.unkept)) E.parked.unshift({ id: id('p'), hold: E.hold, at: '2026-12-23T10:00:00', storeys: [E.now.name], elements: 1, building: E.now }); };
    switch (p) {
      case 'state': return state();
      case 'project/open': {
        if (body.adopt) { E.hold = id('h'); return { opened: false, ...state() }; }
        if (body.stamp && body.stamp === E.stamp) { E.hold = id('h'); return { opened: false, unkept: E.unkept, ...state() }; }
        const back = body.lost && E.parked.find((x) => x.hold === body.lost);
        if (back) E.parked.splice(E.parked.indexOf(back), 1);
        const from = back || (body.parked && E.parked.find((x) => x.id === body.parked));
        park();
        E.now = from ? from.building : body.data ? JSON.parse(body.data) : null;
        E.hold = id('h'); E.stamp = body.data && !from ? body.stamp : null; E.unkept = false;
        return { opened: true, unkept: !!back, ...state() };
      }
      case 'project/save': own(); E.stamp = id('s'); E.unkept = false; return { stamp: E.stamp, version: E.now?.version ?? 0, data: E.now && JSON.stringify(E.now), memory: { m: 1 } };
      case 'project/parked': return { parked: E.parked.map(({ building, hold: h, ...x }) => x) };
      case 'concept/build': own(); E.unkept = true; E.now = { name: body.name, version: (E.now?.version ?? 0) + 1 }; return { version: E.now.version };
      case 'element/update': own(); E.unkept = true; if (body.bad) { E.now = { ...E.now, half: true }; throw new Error('bad'); } E.now = { ...E.now, ...body, version: E.now.version + 1 }; return {};
      case 'cost/estimate': own(); return { of: E.now?.name };
      case 'report': own(); return { of: E.now?.name };
      default: return { any: p };
    }
  };
  return E;
}
/** One open Dravo page: its file (what model.ext.building is) and its building. */
function page(E, file = undefined, room = Infinity) {
  const P = { file, failed: [], holds: [], sets: 0 };
  const project = { get: () => (P.file === undefined ? undefined : structuredClone(P.file)), set: (v) => { if (v && v.data.length > room) return false; P.sets++; P.file = v ?? undefined; return true; } };
  P.b = makeBuilding({ ask: E.ask, project, failed: (e) => P.failed.push(e.message), held: (h) => P.holds.push(h), wait: 5 });
  /** The page opens another file. */
  P.open = (f) => { P.file = f; P.b.fresh(); };
  return P;
}
const built = async (P, name) => { await P.b.request('concept/build', { name }); await P.b.flush(); return structuredClone(P.file); };

section('which requests may change the building');
ok(changes('concept/build', {}) && changes('sheet', {}) && changes('chat', {}) && changes('dravo/steel', {}), 'builds, sheets, the architect, the steel');
ok(!changes('state') && !changes('report') && !changes('cost/estimate', {}) && !changes('cost/library', {}) && !changes('dravo/design', {}) && !changes('project/save', {}), 'not what only reads, the prices, or variants not built yet');

section('a file without a building');
{
  const E = engine(), P = page(E);
  E.now = { name: 'Studiyadakı', version: 7 };   // the building the engine had before H10: anyone's
  ok((await P.b.state()).has_model === false && !E.log.length && !P.b.has(), 'the building in the engine is not its own, and the engine is not even asked');
  const f = await built(P, 'Mənim');
  ok(E.parked.length === 1 && E.parked[0].storeys[0] === 'Studiyadakı', "what was open and in no file is set aside when this file's is built", E.parked);
  ok(f.v === 1 && JSON.parse(f.data).name === 'Mənim' && f.stamp === E.stamp && f.version === 1 && f.memory.m === 1, 'the file has its building after the build', f);
  ok((await P.b.request('cost/estimate', {})).of === 'Mənim' && P.sets === 1, 'the estimate is of it, and reading does not write the file again');
}

section('two files opened in turn, each with its own building');
{
  const E = engine(), P = page(E);
  const a = await built(P, 'A');
  P.open(undefined);
  ok((await P.b.state()).has_model === false, 'a new file has none');
  const b = await built(P, 'B');
  P.open(a);
  ok((await P.b.state()).storeys[0].name === 'A' && (await P.b.request('report')).of === 'A', "A opened: A's building");
  P.open(b);
  ok((await P.b.request('report')).of === 'B' && E.parked.length === 0, "B opened: B's, and nothing set aside (both files have theirs)");
  const E2 = engine(), other = page(E2, structuredClone(a));
  ok((await other.b.request('report')).of === 'A', 'the file on another computer brings its building along');
}

section('the page is loaded again; a file closed without saving');
{
  const E = engine(), P = page(E);
  const f = await built(P, 'A');
  const again = page(E, structuredClone(f)), n = E.log.length;
  await again.b.state();
  ok(E.log[n] === 'project/open' && E.stamp === f.stamp && E.now.name === 'A', 'the building still open is not opened anew');
  await again.b.request('element/update', { name: 'A dəyişmiş' }); await again.b.flush();
  ok(JSON.parse(again.file.data).name === 'A dəyişmiş', 'an edit is kept in the file');
  again.open(structuredClone(f));   // the file as it was saved before the edit
  ok((await again.b.request('report')).of === 'A', 'closed without saving and opened again: as it was saved');
}

section('the building edited in the studio itself meanwhile');
{
  const E = engine(), P = page(E);
  await built(P, 'A');
  E.now = { name: 'A studiyada', version: 2 };
  ok((await P.b.state()).version === 2, 'Dravo sees the new version');
  await P.b.flush();
  ok(JSON.parse(P.file.data).name === 'A studiyada' && P.file.version === 2, 'and the file follows it');
}

section('two tabs');
{
  const E = engine(), P = page(E), Q = page(E);
  await built(P, 'P'); await built(Q, 'Q');
  ok((await P.b.request('report')).of === 'P', "each asks of its own: the first tab's is opened again");
  ok((await Q.b.request('report')).of === 'Q' && (await Q.b.state()).storeys[0].name === 'Q', "and the second's");
  // work the first tab did just before the second took the engine
  await P.b.request('element/update', { name: 'P yeni' });
  ok(P.b.waiting(), 'not in the file yet');
  await Q.b.request('report');
  await P.b.flush();
  ok(JSON.parse(P.file.data).name === 'P yeni' && !E.parked.length && !P.failed.length, 'it is not lost: it comes back from where it was set aside and into the file', [P.file, P.failed]);
  ok((await Q.b.request('report')).of === 'Q', 'and the other tab still has its own');
  const h = P.holds.filter(Boolean);
  ok(new Set(h).size === h.length && h.length >= 3, 'Dravo CAD is told of each new hold', h);
}

section('another file opened while a request runs');
{
  const E = engine(), P = page(E);
  const a = await built(P, 'A');
  let go; E.gate = (p) => (p === 'element/update' ? new Promise((r) => { go = r; }) : null);
  const late = err(P.b.request('element/update', { name: 'gec' }));
  await new Promise((r) => setTimeout(r, 5));
  P.open(undefined); E.gate = null; go();
  ok((await late)?.gone, 'its answer is not taken for the new file');
  await new Promise((r) => setTimeout(r, 20));
  ok(P.file === undefined && (await P.b.state()).has_model === false, "the new file does not get the last one's building");
  P.open(a);
  ok((await P.b.request('report')).of === 'gec', 'the last file opened again: its own building, with the edit that was under way');
  await P.b.flush();
  ok(JSON.parse(P.file.data).name === 'gec', 'and the file takes it');
}

section('what goes wrong');
{
  const E = engine(), P = page(E);
  await built(P, 'A');
  ok((await err(P.b.request('element/update', { bad: true })))?.message === 'bad', 'an edit that failed tells why');
  await P.b.flush();
  ok(JSON.parse(P.file.data).half === true, 'what it did before failing is kept too: the file is as the engine is');
  E.down = true;
  ok((await err(P.b.state()))?.down === true, 'the engine does not answer: told so, not "no building"');
  P.b.touched(); await P.b.flush();
  ok(P.failed.length === 1 && P.b.waiting(), 'the copy could not be taken: told, and still to do', P.failed);
  E.down = false; await P.b.flush();
  ok(!P.b.waiting() && P.failed.length === 1, 'taken at the next chance');
  const small = page(engine(), undefined, 10);
  await small.b.request('concept/build', { name: 'Böyük' }); await small.b.flush();
  ok(/sığmır/.test(small.failed[0]) && small.file === undefined, 'a building the file has no room for is told of', small.failed);
}

section("a building that is no file's");
{
  const E = engine(), P = page(E);
  E.now = { name: 'Studiyada', version: 3 };
  let list = await P.b.offers();
  ok(list.length === 1 && list[0].open, 'the one open in the studio is offered', list);
  await P.b.adopt(list[0]);
  ok(JSON.parse(P.file.data).name === 'Studiyada' && P.b.has() && !(await P.b.offers()).length, "taken: this file's, and nothing more offered");
  E.hold = E.stamp = null; E.now = { name: 'Başqa', version: 1 };
  P.open(undefined); await built(P, 'Yeni');
  P.open(undefined);
  list = await P.b.offers();
  ok(list.length === 1 && list[0].parked && list[0].storeys[0] === 'Başqa' && list[0].elements === 1, 'one set aside is offered later', list);
  await P.b.adopt(list[0]);
  ok(JSON.parse(P.file.data).name === 'Başqa', 'and brought back');
}

section('the file: room for it, saved with it, in the autosave copy');
{
  ok(EXT_MAX >= 16 * 1024 * 1024 && extFits({}, 'building', { data: 'x'.repeat(6e6) }) && !extFits({}, 'building', { data: 'x'.repeat(EXT_MAX) }), 'a big building fits; one past the limit does not');
  ok(!extFits({ a: 'x'.repeat(EXT_MAX - 100) }, 'b', 'y'.repeat(200)) && extFits({ b: 'x'.repeat(EXT_MAX - 100) }, 'b', 'y'.repeat(200)), 'the others count, the value it replaces does not');
  const m = new Model(), win = { modelcraft: { model: m }, addEventListener() {} };
  const k = createKernel({ win, appReady: Promise.resolve(true), log: { warn() {}, error() {}, log() {} } });
  let api = null;
  k.feature({ id: 'building', activate: (a) => { api = a; } });
  await k.settled(); await new Promise((r) => setTimeout(r, 5));
  ok(api.project.set({ data: 'x'.repeat(EXT_MAX) }) === false && !m.ext?.building, 'what the file would drop when it is opened is refused when it is put in');
  ok(api.project.set({ v: 1, data: 'AAAA' }) === true && JSON.parse(m.snapshot()).ext.building.data === 'AAAA', 'a building goes into the file');
  ok(win.dravoBeforeSave() === null, 'nothing to wait for: a save goes on at once');
  let taken = false;
  const off = api.project.beforeSave(() => new Promise((r) => setTimeout(() => { taken = true; r(); }, 10)));
  await win.dravoBeforeSave();
  ok(taken, "a save waits for the building's last copy");
  off();
  ok(win.dravoBeforeSave() === null, 'and no longer when the feature is off');
  ok((read('file-save-ui.js').match(/dravoBeforeSave\?\.\(\); if \(late\) await late;/g) || []).length === 2, 'both ways of saving wait');

  const { modelJournal, recoverModelText } = await imp('autosave-journal.js');
  const j = modelJournal({ model: m, baseText: async () => m.snapshot(), head: () => m.toJSON(false) });
  const base = await j.base(); base.commit();
  ok((await j.delta()) === null, 'nothing changed: nothing written');
  api.project.set({ v: 1, data: 'BBBB' });
  const d = await j.delta(); d.commit();
  ok(d.data.ext?.building.data === 'BBBB' && d.data.rest === undefined, 'a changed building is written by itself');
  ok(JSON.parse(recoverModelText({ data: base.data, segments: [d.data] })).ext.building.data === 'BBBB', 'the recovered file has it');
  api.project.set(null);
  const gone = await j.delta();
  ok(!('ext' in JSON.parse(recoverModelText({ data: base.data, segments: [d.data, gone.data] }))), 'one taken out is out');
  ok(JSON.parse(recoverModelText({ data: base.data, segments: [{ kind: 'm3d-delta', v: 1, order: [], defs: [], del: [], rest: { ext: { building: { data: 'old copy' } } } }] })).ext.building.data === 'old copy', 'a copy written before this still opens');
}

section('a saved project opens again');
{
  const open = read('file-open-ui.js'), app = read('modelcraft.js'), start = read('dravo-welcome.js'), save = read('file-save-ui.js');
  const ext = /const name = base\(\) \+ '(\.[a-z]+)'/.exec(save)?.[1];
  const model = new RegExp(/isModelFile = \(f\) => \/(.+?)\/i\.test/.exec(open)[1], 'i'), strip = new RegExp(/ST\.fileName\.replace\(\/(.+?)\/i, ''\)/.exec(app)[1], 'i');
  ok(ext === '.dravo' && model.test('Ev' + ext) && model.test('Ev.modelcraft') && !model.test('Ev.ifc'), 'what Save writes is opened as a model, not imported', ext);
  ok('Ev.dravo'.replace(strip, '') === 'Ev', 'saved again it is not Ev.dravo.dravo');
  ok(/openText = async \(text, name\) => \(await confirmDiscard\(\)\) && openFile\(/.test(app) && !/model\.load\(/.test(start), "a recent project opens as a file does: unsaved work asked about, never saved over the file open before");
  ok(/if \(hasWork\(\)\) \{ saveCurrentSnapshot\(\); if \(!\(await mc\.newFile\(\)\)\) return; \}/.test(start), 'a new project from the start screen begins empty');
  ok(/r\.id !== entry\.id && \(unnamed \|\| r\.name !== name\)/.test(start), 'two unnamed projects are two recent ones');
}

section('the scene and the building are the same version');
{
  const bim = read('dravo/addons/bim/bim.js'), studio = read('dravo/addons/bim/studio.js'), embed = read('dravo/addons/bim/cad-embed.js');
  ok(/version: state\.built\?\.version \?\? null, elements/.test(bim), "the building brought in writes its own version, not the last one's");
  ok(/const imported = B\.saved\(\)\?\.version \?\? null;/.test(studio), 'what the scene has is what the file says, not what the engine is at');
  ok(/beforeSave\(\(\) => \(st\.cadDirty \? pullCad\(\)/.test(studio), 'a save in Dravo CAD brings the edits into the scene first');
  ok(/j\.ok === false/.test(embed) && /p\.then\(done\)\.then\(function \(yes\) \{ if \(yes && /.test(embed), 'a drawing edit the engine refused is not a change');
  ok(/if \(!backdrop\.hidden && hasWork\(\)\) closeWelcome\(\)/.test(read('dravo-welcome.js')), 'a file opened under the start screen is seen');
}

section('when a kept project was saved');
{
  const { whenText } = await import(pathToFileURL(path.join(APP, 'when-text.js')).href);
  const now = new Date(2026, 11, 23, 20, 17).getTime(), min = 60000, day = 86400000;
  ok(whenText(now - 6 * min, now, 'az') === '6 dəqiqə əvvəl' && whenText(now - 5000, now, 'az') === 'indi' && whenText(now - 3 * 60 * min, now, 'az-AZ') === '3 saat əvvəl', 'in Azerbaijani words, whatever the browser knows');
  ok(whenText(now - 2 * day, now, 'az') === '21 dek 2026, 20:17' && whenText(now - day, now, 'az', { days: true, time: false }) === 'dünən' && whenText(now - 9 * day, now, 'az', { days: true, time: false }) === '14 dek 2026', 'older ones by their date');
  ok(whenText(now - 6 * min, now, 'en') === '6 minutes ago', 'the other languages as the browser says them');
}

section('everyone asks through it');
{
  const files = ['dravo/addons/bim/bim.js', 'dravo/addons/bim/studio.js', 'dravo/addons/bim/ai.js', 'dravo/addons/smeta/smeta.js', 'dravo/addons/metal/metal.js'];
  ok(files.every((f) => !/fetch\((API \+ (?!'_status')|['"`]\/api\/bim)/.test(read(f))), 'no other file asks the engine by itself');
  const embed = read('dravo/addons/bim/cad-embed.js'), proxy = read('dravo/addons/bim/server.mjs');
  ok(/headers\.set\('X-Dravo-Hold', HOLD\)/.test(embed) && /type: 'lost', hold: HOLD/.test(embed), 'Dravo CAD sends the hold with its requests and says when it is lost');
  ok((proxy.match(/x-dravo-hold/g) || []).length >= 2, 'the server passes it on, for the panel and for Dravo CAD');
  ok(JSON.parse(read('dravo/addons/bim/addon.json')).scripts[0].src === 'building.js', 'it is a part of the Dravo BIM package');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
