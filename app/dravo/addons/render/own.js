/* SPDX-License-Identifier: Apache-2.0 */
/**
 * A person's own places: a 360° photograph from their computer (.hdr, .exr, or a 2 : 1 JPG, PNG, WebP), measured on this computer
 * (own-worker.js, measure.js) and kept in this browser (IndexedDB). It is sent nowhere. It then is a place like Dravo Render's own.
 *
 *   ownPlaces() → [{ id, name, info }]     addOwn(file, tell) → the same, new     removeOwn(id)
 *   ownParts(id) → { info, back, ground, hdr }     blobs and the light (photo.js loadPlace)     ownThumb(id) → a url
 */
const DB = 'dravo-own-places', isOwn = /^own-[a-z0-9]{6,20}$/;
/** What a file dialog offers. */
export const OWN_TYPES = '.hdr,.exr,.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';
export const MOST_BYTES = 700 * 1048576;
export const ownId = (id) => typeof id === 'string' && isOwn.test(id);

let open = null;
const db = () => (open ||= new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('about', { keyPath: 'id' }); r.result.createObjectStore('parts', { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
}).catch((e) => { open = null; throw e; }));
async function store(names, mode, fn) {
  const t = (await db()).transaction(names, mode), done = new Promise((ok, no) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error || new Error('not kept')); });
  const r = fn(...names.map((n) => t.objectStore(n)));
  await done;
  return r?.result;
}

const thumbs = new Map();
export const ownThumb = (id) => thumbs.get(id) || '';
const known = ({ id, name, info, thumb }) => { if (thumb && !thumbs.has(id)) thumbs.set(id, URL.createObjectURL(thumb)); return { id, name, info }; };
/** The places kept in this browser, the first first ([] where it keeps none). */
export async function ownPlaces() {
  try { return (await store(['about'], 'readonly', (s) => s.getAll())).sort((a, b) => a.at - b.at).map(known); } catch { return []; }
}
export async function ownParts(id) {
  const p = await store(['parts'], 'readonly', (s) => s.get(id)), a = await store(['about'], 'readonly', (s) => s.get(id));
  if (!p || !a) throw new Error(`${id} is not here`);
  return { info: a.info, back: p.back, ground: p.ground, hdr: p.light };
}

/** Measure a photograph and keep it. tell({ stage, at }): how far it is. The errors' messages: 'big', 'shape' (not 2 : 1), 'file' (cannot be read), 'room' (the browser has none left). */
export async function addOwn(file, tell = () => {}) {
  if (file.size > MOST_BYTES) throw new Error('big');
  const urls = { three: import.meta.resolve('three'), exr: import.meta.resolve('three/examples/jsm/loaders/EXRLoader.js') };
  const worker = new Worker(new URL('./own-worker.js', import.meta.url), { type: 'module' });
  let r;
  try {
    r = await new Promise((ok, no) => {
      worker.onmessage = ({ data }) => { if (data.error) no(new Error(/360/.test(data.error) ? 'shape' : 'file', { cause: data.error })); else if (data.done) ok(data.done); else tell(data); };
      worker.onerror = (e) => { e.preventDefault?.(); no(new Error('file', { cause: e.message })); };
      worker.postMessage({ file, urls });
    });
  } finally { worker.terminate(); }
  const id = `own-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`, name = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').replace(/\s+\d+k$/i, '').trim().slice(0, 60) || 'HDRI';
  const about = { id, name, at: Date.now(), info: r.info, thumb: r.thumb };
  try { await store(['about', 'parts'], 'readwrite', (a, p) => { a.put(about); p.put({ id, back: r.back, ground: r.ground, light: r.light }); }); } catch (e) { throw new Error('room', { cause: e }); }
  return { ...known(about), level: r.level, flat: r.flat };
}
export async function removeOwn(id) {
  await store(['about', 'parts'], 'readwrite', (a, p) => { a.delete(id); p.delete(id); });
  if (thumbs.has(id)) { URL.revokeObjectURL(thumbs.get(id)); thumbs.delete(id); }
}
