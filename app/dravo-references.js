/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo-references.js — the feature 'references': the price lists and building norms of the open project
 * (model.ext.references = {items}), kept in the file so the estimate and Dravo memarı follow them wherever it opens.
 * The start screen (and the settings) show them; Dravo AI sends them with every request (dravo-ai.js → body.refs).
 *
 *   provide: list() · pick(role) (opens the file dialog) · add(files, role) · remove(index) · wire() · limits
 *   bus:     'references.changed' {count}
 */
import { dravo } from './dravo/kernel.js';
import { REF_ACCEPT, REF_LIMITS, REF_ROLES, readReference, wireRefs } from './dravo/references.js';

function activateReferences(api) {
  const list = () => api.project.get()?.items || [];
  const changed = () => api.bus.emit('references.changed', { count: list().length });

  async function add(files, role = 'price') {
    const items = list(), added = [], errors = [];
    for (const file of [...(files || [])]) {
      if (items.length >= REF_LIMITS.items) { errors.push(`ən çox ${REF_LIMITS.items} fayl`); break; }
      try {
        const ref = await readReference(file, role);
        const total = items.reduce((n, it) => n + (it.bytes || 0), 0) + ref.bytes;
        if (total > REF_LIMITS.totalBytes) { errors.push(`${ref.name}: bütün fayllar birlikdə 16 MB-dan çox olur`); continue; }
        const same = items.findIndex((it) => it.name === ref.name && it.role === ref.role);
        if (same >= 0) items.splice(same, 1);
        items.push({ ...ref, addedAt: new Date().toISOString() });
        added.push(ref.name);
      } catch (e) {
        errors.push(e?.user ? e.message : `${file?.name}: oxunmadı (${e?.message || e})`);
      }
    }
    if (added.length) { api.project.set(items.length ? { items } : null); changed(); }
    if (added.length) api.notify?.(`${REF_ROLES[role]}: ${added.join(', ')} layihəyə əlavə olundu.`);
    for (const m of errors) api.notify?.(m, { kind: 'warn', ms: 7000 });
    return { added, errors };
  }

  function remove(index) {
    const items = list();
    if (index < 0 || index >= items.length) return false;
    items.splice(index, 1);
    api.project.set(items.length ? { items } : null);
    changed();
    return true;
  }

  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.accept = REF_ACCEPT;
  input.hidden = true;
  document.body.appendChild(input);
  api.onStop(() => input.remove());
  let pickRole = 'price';
  api.listen(input, 'change', async () => { const files = [...input.files]; input.value = ''; if (files.length) await add(files, pickRole); });

  // a file opened, or a new one: its own references
  api.onStop(api.bus.on('project.fresh', changed));

  api.provide({
    list: () => list().map(({ data, ...meta }) => meta),
    pick(role = 'price') { pickRole = REF_ROLES[role] ? role : 'price'; input.click(); },
    add,
    remove,
    /** body.refs of an AI request: the documents and the country they are for. */
    wire: () => wireRefs(list(), api.use('welcome')?.project?.() || null),
    limits: REF_LIMITS,
  });
}

if (typeof document !== 'undefined') dravo.feature({ id: 'references', activate: activateReferences });
