/* SPDX-License-Identifier: Apache-2.0 */
/**
 * The open file's own building (feature "building" of the Dravo BIM package; H10 of docs/audit/dravo-hybrid-plan.md).
 *
 * The BIM engine has one building open at a time, so the building lives in the Dravo file: model.ext.building =
 *   { v: 1, data (the engine's project package, base64), stamp, version, memory (what the server knows beside it) }.
 * Every request about a building goes through request(): it first makes sure the engine has this file's building open (ensure),
 * and sends the hold it got for it. When another file's building was opened meanwhile (another tab), the engine answers
 * { other: true } instead of touching the wrong building, and this file's is opened again. After what may change the building
 * the file takes a fresh copy (touched → flush), also before it is saved.
 *
 * makeBuilding() has no page and no fetch in it (tests/bin/test-dravo-building.mjs).
 */
import { dravo } from '../../kernel.js';

/** What the engine answers whichever building is open. */
const ANY = /^(project\/|dravo\/design$|cost\/(library|import)$)/;
/** May this request change the building? (The estimate only reads it: the prices are the library's.) */
export const changes = (path, body) => body !== undefined && !ANY.test(path) && !/^cost\//.test(path);

/**
 * @param {object} o
 * @param {(path, body?, hold?) => Promise} o.ask   one request to the engine; its error has .other / .down
 * @param {{ get, set }} o.project                  this feature's data in the open file (the kernel's api.project)
 * @param {(e: Error) => void} [o.failed]           the file's copy could not be taken (or does not fit)
 * @param {(hold: string|null) => void} [o.held]    the engine has this file's building under another hold (null: another file)
 * @param {number} [o.wait]                         ms of quiet after a change before the copy is taken
 */
export function makeBuilding({ ask, project, failed = () => {}, held = () => {}, wait = 400 }) {
  let epoch = 0, hold = null, opening = null, lost = null;
  let file, changed = false, timer = 0, saving = null;
  const gone = () => Object.assign(new Error('Bu vaxt başqa fayl açıldı.'), { gone: true });
  const kept = () => (file === undefined ? (file = project.get() ?? null) : file);
  const take = (h) => { if (h !== hold) { hold = h; held(h); } };
  /** The engine no longer has this file's building: opened again when it is next asked for, with what was not kept yet. */
  const lose = (h) => { if (h && h === hold) { if (changed) lost = h; take(null); } };

  /** The engine has this file's building open (an empty project for a file without one); the hold to ask with. */
  function ensure() {
    if (hold) return Promise.resolve(hold);
    if (opening) return opening;
    const e = epoch, f = kept();
    const p = (async () => {
      const r = await ask('project/open', { ...(f?.data ? { data: f.data, stamp: f.stamp, version: f.version, memory: f.memory } : {}), ...(lost ? { lost } : {}) });
      if (e !== epoch) throw gone();
      lost = null;
      take(r.hold);
      if (r.unkept) touched(); else changed = false;
      return hold;
    })();
    opening = p;
    const done = () => { if (opening === p) opening = null; };
    p.then(done, done);
    return p;
  }

  /** One request about this file's building. */
  async function request(path, body) {
    if (ANY.test(path)) return ask(path, body, hold);
    const e = epoch, edits = changes(path, body);
    for (let tries = 0; ; tries++) {
      const h = await ensure();
      if (e !== epoch) throw gone();
      try {
        const r = await ask(path, body, h);
        if (e !== epoch) throw gone();
        if (edits) touched();
        return r;
      } catch (err) {
        if (e !== epoch) throw gone();
        if (err?.other && tries < 2) { lose(h); continue; }
        if (edits && !err?.other && !err?.down) touched();   // it may have been half done
        throw err;
      }
    }
  }

  /** This file's building as the engine has it: { has_model, version, storeys }. A file without one: nothing is asked. */
  async function state() {
    for (let tries = 0; ; tries++) {
      if (!hold && !kept()?.data) return { has_model: false, version: null, storeys: [] };
      const e = epoch, h = await ensure(), s = await ask('state', undefined, h);
      if (e !== epoch) throw gone();
      if (s.hold === h || tries > 1) {
        if (s.has_model && s.version !== kept()?.version && !changed) touched();   // changed in the studio itself: the file follows
        return s;
      }
      lose(h);
    }
  }

  // ---- the file's copy ----
  /** The building may have changed: the file takes its copy when it is quiet again. */
  function touched() {
    changed = true;
    clearTimeout(timer);
    timer = setTimeout(flush, wait);
  }
  async function keep(tries = 0) {
    if (!changed) return;
    const e = epoch;
    try {
      const h = await ensure();
      if (e !== epoch || !changed) return;
      changed = false;
      let r;
      try { r = await ask('project/save', {}, h); } catch (err) { if (e === epoch) { changed = true; if (err?.other) lose(h); } throw err; }
      if (e !== epoch) return;
      const next = r.data ? { v: 1, stamp: r.stamp, version: r.version, data: r.data, memory: r.memory } : null;
      if (!next && !kept()) return;
      if (project.set(next) === false) throw new Error(`Bina layihə faylına sığmır (${Math.ceil(r.data.length / 1048576)} MB): fayl onun əvvəlki halını saxlayır.`);
      file = next;
    } catch (err) {
      if (e !== epoch || err?.gone) return;
      if (err?.other && tries < 2) return keep(tries + 1);   // another tab took the engine just now: opened again, then kept
      failed(err);
    }
  }
  /** The file has the building as it is now (at once, not after the quiet): awaited before the file is saved. */
  function flush() {
    clearTimeout(timer); timer = 0;
    if (!changed) return saving || Promise.resolve();
    const p = (saving || Promise.resolve()).then(keep);
    saving = p;
    p.then(() => { if (saving === p) saving = null; });
    return p;
  }

  // ---- a building for a file without one ----
  /** The buildings no file has: the one open in the engine (made in the studio itself) and those set aside earlier. */
  async function offers() {
    if (kept()?.data || hold) return [];
    const [s, p] = [await ask('state'), await ask('project/parked', {})];
    return [...(s.loose ? [{ open: true, storeys: s.storeys.map((x) => x.name) }] : []), ...(p.parked || []).map((x) => ({ parked: x.id, at: x.at, storeys: x.storeys, elements: x.elements }))];
  }
  /** One of them becomes this file's. */
  async function adopt(o) {
    const e = epoch, r = await ask('project/open', o.parked ? { parked: o.parked } : { adopt: true });
    if (e !== epoch) throw gone();
    take(r.hold);
    changed = true;
    await flush();
    return r;
  }

  /** Another file is open: nothing of the last one's goes on. */
  function fresh() {
    epoch++;
    clearTimeout(timer);
    opening = lost = saving = null;
    timer = 0; changed = false; file = undefined;
    take(null);
  }

  return Object.freeze({ request, state, ensure, touched, flush, offers, adopt, fresh, lose, has: () => !!(hold || kept()?.data), kept: () => !!kept()?.data, waiting: () => changed || !!saving, hold: () => hold });
}

/** One request to the BIM engine (the dev server's /api/bim/ proxy): JSON as it is, a file as the Response. */
export async function askEngine(path, body, hold = null) {
  const headers = { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(hold ? { 'X-Dravo-Hold': hold } : {}) };
  const r = await fetch('/api/bim/' + path, body === undefined ? { cache: 'no-store', headers } : { method: 'POST', headers, body: JSON.stringify(body) });
  const type = r.headers.get('content-type') || '';
  if (!type.includes('json')) {
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r;
  }
  const j = await r.json();
  if (j.down) { console.warn('Dravo BIM:', j.error); throw Object.assign(new Error('Dravo BIM serveri işləmir. Bir azdan yenidən cəhd edin.'), { down: true }); }
  if (r.status === 404 && j.error === 'not found' && (path.startsWith('project/') || path.startsWith('dravo/'))) throw new Error('Dravo BIM serveri köhnə versiyada işləyir: onu yenidən başladın.');
  if (!r.ok || j.ok === false) throw Object.assign(new Error(j.error || `${path}: ${r.status}`), j.other ? { other: true } : {});
  return j;
}

function activateBuilding(dv) {
  const b = makeBuilding({
    ask: askEngine, project: dv.project,
    failed: (e) => dv.notify(`Bina layihə faylında yenilənmədi. ${e.message || e}`, { kind: 'warn', ms: 9000 }),
    held: (hold) => dv.bus.emit('building.hold', { hold }),
  });
  dv.onStop(dv.bus.on('project.fresh', b.fresh));
  dv.onStop(dv.project.beforeSave(() => (b.waiting() ? b.flush() : null)));
  dv.provide(b);
}

if (typeof document !== 'undefined') dravo.feature({ id: 'building', requires: ['core'], activate: activateBuilding });
