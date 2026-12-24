/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/kernel.js — the one contract every Dravo feature (BIM, CAD, Realistic, AI, and later AI Render, Kitchen, Factory…)
 * plugs into, so features never reach into each other's globals, DOM or CSS (docs/audit/dravo-foundation-audit.md § 5).
 *
 *   import { dravo } from './dravo/kernel.js';
 *   dravo.feature({ id: 'kitchen', requires: ['bim'], activate(api) { …; return () => cleanup } });
 *
 * A feature starts once the app is up and every feature it requires is active; one that throws is marked failed and the
 * rest go on. Its `api`:
 *   api.mc          the app (window.modelcraft: model, host, view, tools)
 *   api.busy        busy(label, { scope, delay, progress }) → { label(t), progress(p), done() }: the one Dravo loader
 *                   (dravo/loader.js) over the window or over `scope`, for every wait a feature makes the user sit through
 *   api.bus         on(type, fn) → off · emit(type, detail): 'feature.active', 'project.fresh', 'view.changed', 'ai.run.*', …
 *   api.project     get() / set(value) / update(fn): this feature's data in the open file (model.ext[id]), outside undo; set()
 *                   is false when the file has no room for it. beforeSave(fn): fn's promise (or null) is awaited before a save
 *   api.views       register({ id, label, order, enter, leave, addon?, icon?, title? }) · set(id, opts) · current() · list()   (opts.already: only say so)
 *   api.ai.tools    register({ name, description, input_schema, label, group, safety?, ask?, addon?, run(input, ctx) })
 *                   safety: 'read' | 'edit' | 'destructive', or (input) => one of them (default: by the group). A destructive
 *                   call (what cannot be undone) is asked of the user first, in ask(input)'s words; asks: true = it asks itself
 *   api.ai.prompt   add(text, order?, { addon? }): a part of the system prompt, sent while this feature (and its addon) is on
 *   api.notify      (text, { kind: 'info'|'ok'|'warn'|'error', ms })
 *   api.confirm     (text, { ok, danger }) → Promise<boolean>   (the shell's own dialog)
 *   api.storage     get(key, fallback) / set(key, value): this feature's preferences (localStorage, "dravo:<id>:<key>")
 *   api.t           (key, vars, fallback): Dravo's strings in the page language (dravo/i18n.js)
 *   api.z           the layer scale: { hud, dock, panel, drawer, overlay, modal, toast } (also CSS --dv-z-*)
 *   api.provide(x)  what this feature offers the others; api.use(id) → that feature's offer while it is active, else null
 *   api.listen(target, type, fn, opts)   an event listener taken away when the feature stops; api.onStop(fn) likewise
 *   api.slots.<name>.add(el, order) → off   a place in the page, in order, taken away when the feature stops:
 *                   header (the header's Dravo group: welcome 10, addons 12, realistic 20, bim 30…) · subheader · sidebar ·
 *                   panel · toolbar (in the bottom dock) · footer
 *   api.addon(manifest) → off            a plugin as the user sees it (SketchUp's Extensions): { id, title, icon, version,
 *                   description, workModes: ['sketch'|'bim'|'furniture'|'sculpt'|'render'], commands: [{ id, label, icon,
 *                   title, run(input) }] }. A feature may declare several. Its tools, prompt parts, views and menu items
 *                   say which addon they belong to ({ addon }); the user turns an addon off (Addon menu) or the work
 *                   mode leaves it out, and they go with it: from the AI, the view switch and the menus.
 *   api.menu.context(fn) → off           items for the model's right-click menu: fn(sel, { path }) → [{ k, icon, label, run }]
 *                                        (shown after the app's own selection items, while this feature is active)
 *
 * The bus also carries 'model.changed' (a step made, undone or redone; at most once per task), 'project.fresh',
 * 'addon.changed' { id, on }, 'addon.pins' and 'work.changed' { mode }.
 *
 * The kernel itself: dravo.addons (list · get · enabled · usable · setEnabled · run · pins · pin · restart),
 * dravo.work (get · set · modes) and dravo.start(id) (a stopped or failed feature, again).
 *
 * Node-safe: nothing touches the DOM until the kernel is used in a page (tests build one with createKernel()).
 */
import { t as i18nT } from './i18n.js';
import { busy as loaderBusy } from './loader.js';
import { extFits } from '../model.js';

export const Z = Object.freeze({ hud: 30, dock: 36, panel: 40, drawer: 45, overlay: 60, modal: 80, toast: 90 });
const ID = /^[a-z][a-z0-9-]{0,39}$/;
const TOOL = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;

export function createKernel({ win = typeof window !== 'undefined' ? window : null, appReady = null, log = console } = {}) {
  // ---- bus ----
  const subs = new Map();
  const bus = {
    on(type, fn) {
      if (!subs.has(type)) subs.set(type, new Set());
      subs.get(type).add(fn);
      return () => subs.get(type)?.delete(fn);
    },
    emit(type, detail) {
      for (const fn of [...(subs.get(type) || [])]) {
        try { fn(detail); } catch (e) { log.error(`dravo: a "${type}" listener failed:`, e); }
      }
      for (const fn of [...(subs.get('*') || [])]) { try { fn({ type, detail }); } catch {} }
    },
  };

  const mc = () => win?.modelcraft || null;

  // ---- project data (model.ext, outside undo) ----
  const savers = new Set();
  /** Before the file is written (file-save-ui.js): what a feature still has to put into it; null = nothing to wait for. */
  const beforeSave = () => {
    const waits = [...savers].map((fn) => { try { return fn(); } catch (e) { log.error('dravo: before saving:', e); return null; } }).filter(Boolean);
    return waits.length ? Promise.race([Promise.allSettled(waits), new Promise((r) => setTimeout(r, 4000))]) : null;   // a save never hangs on a feature
  };
  if (win) win.dravoBeforeSave = beforeSave;
  const project = (id) => ({
    get() { const m = mc()?.model; const v = m?.ext?.[id]; return v === undefined ? undefined : structuredClone(v); },
    set(value) {
      const m = mc()?.model;
      if (!m) return false;
      if (!m.ext) m.ext = Object.create(null);
      if (value !== undefined && value !== null && !extFits(m.ext, id, value)) { log.warn?.(`dravo: ${id}'s data does not fit in the file`); return false; }
      if (value === undefined || value === null) delete m.ext[id];
      else m.ext[id] = structuredClone(value);
      m.dirty = true;
      bus.emit('project.changed', { id });
      return true;
    },
    update(fn) { return this.set(fn(this.get())); },
    beforeSave(fn) { savers.add(fn); return () => savers.delete(fn); },
  });
  if (win?.addEventListener) win.addEventListener('cc-model-fresh', (e) => {
    if (e.detail?.model && mc()?.model && e.detail.model !== mc().model) return;   // a model made for an import or a preview
    bus.emit('project.fresh', { uid: e.detail?.uid });
  });

  // ---- views ----
  const views = new Map();
  let view = null;
  const viewsApi = {
    register(v) {
      if (!v || !ID.test(v.id)) throw new Error('dravo: a view needs an id');
      const entry = { order: 100, ...v };
      views.set(v.id, entry);
      bus.emit('views.changed', { id: v.id, on: true });   // the view switch (dravo-viewbar.js) shows what there is
      return () => { if (views.get(v.id) === entry) { views.delete(v.id); bus.emit('views.changed', { id: v.id, on: false }); } };
    },
    list() { return [...views.values()].filter((v) => usable(v.addon)).sort((a, b) => a.order - b.order); },
    current() { return view; },
    async set(id, opts = {}) {
      const next = views.get(id);
      if (!next) throw new Error(`dravo: no view "${id}"`);
      if (!usable(next.addon)) throw new Error(`dravo: view "${id}" belongs to ${addons.get(next.addon)?.title || next.addon}, which is off`);
      const prev = view && views.get(view);
      if (!opts.already) {   // { already: true }: the owner is in that view already (it says so; nothing is entered or left)
        if (prev && view !== id) await prev.leave?.(opts);
        await next.enter?.(opts);
      }
      const from = view; view = id;
      bus.emit('view.changed', { from, to: id, opts });
      return id;
    },
  };

  // ---- AI registry: tools and prompt parts, owned by the feature that registers them ----
  const tools = new Map();
  const prompts = new Map();
  let promptSeq = 0;
  const ai = {
    tools: {
      register(owner, def) {
        if (!def || !TOOL.test(def.name || '')) throw new Error('dravo: a tool needs a name');
        if (typeof def.run !== 'function') throw new Error(`dravo: tool ${def.name} needs run()`);
        if (tools.has(def.name) && tools.get(def.name).owner !== owner) throw new Error(`dravo: tool ${def.name} is ${tools.get(def.name).owner}'s`);
        tools.set(def.name, { group: 'edit', label: def.name, input_schema: { type: 'object', properties: {} }, ...def, owner });
        return () => tools.delete(def.name);
      },
      get: (name) => tools.get(name) || null,
      /** How careful a call must be: 'read', 'edit' (one undo step takes it back) or 'destructive' (the user is asked). */
      safety(name, input = {}) {
        const d = tools.get(name), s = typeof d?.safety === 'function' ? d.safety(input) : d?.safety;
        return ['read', 'edit', 'destructive'].includes(s) ? s : d?.group === 'read' ? 'read' : 'edit';
      },
      /** Run a tool as the AI does: a destructive one only after the user's yes. Never throws: { ok: false, error } says why. */
      async run(name, input = {}, ctx = {}) {
        const d = tools.get(name);
        if (!d || state(d.owner) !== 'active' || !usable(d.addon)) return { ok: false, error: `Unknown tool: ${name}` };
        try {
          if (!d.asks && ai.tools.safety(name, input) === 'destructive') {
            const text = (typeof d.ask === 'function' ? d.ask(input) : d.ask) || `Dravo AI: ${typeof d.label === 'function' ? d.label() : d.label}?`;
            if (!(await confirm(text, { danger: true }))) return { ok: false, declined: true, error: 'The user said no to this step. Do not try it again; ask what they want instead.' };
          }
          return await d.run(input, ctx);
        } catch (e) { return { ok: false, error: e?.message || String(e) }; }
      },
      list: () => [...tools.values()].filter((d) => state(d.owner) === 'active' && usable(d.addon)),
      /** Every tool of an active feature, the addons left out included (the Addon manager's audit). */
      all: () => [...tools.values()].filter((d) => state(d.owner) === 'active'),
      /** What the API gets: name, description, input_schema, in registration order (stable, so the prompt cache holds). */
      schemas: () => ai.tools.list().map((d) => ({ name: d.name, description: String(d.description || ''), input_schema: d.input_schema })),
    },
    prompt: {
      add(owner, text, order = 100, { addon = null } = {}) { const key = owner + ':' + (promptSeq++); prompts.set(key, { owner, addon, text: String(text), order, seq: promptSeq }); return () => prompts.delete(key); },
      /** addon: one id, or several (the part goes while any of them is on). */
      text: () => [...prompts.values()].filter((p) => state(p.owner) === 'active' && usable(p.addon))
        .sort((a, b) => a.order - b.order || a.seq - b.seq).map((p) => p.text).join('\n\n'),
      /** Every part of an active feature with its addon (the audit). */
      parts: () => [...prompts.values()].filter((p) => state(p.owner) === 'active').map((p) => ({ owner: p.owner, addon: p.addon, text: p.text })),
    },
  };

  // ---- feedback: one place for messages and questions ----
  const notify = (text, { kind = 'info', ms = 4000 } = {}) => {
    bus.emit('notify', { text, kind });
    const doc = win?.document;
    if (!doc?.body) return;
    let box = doc.querySelector('.dv-toasts');
    if (!box) { box = doc.createElement('div'); box.className = 'dv-toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); doc.body.appendChild(box); }
    const el = doc.createElement('div');
    el.className = 'dv-toast is-' + kind;
    el.textContent = String(text);
    box.appendChild(el);
    setTimeout(() => el.remove(), Math.max(1500, ms));
  };
  const confirm = (text, opts = {}) => (typeof win?.ccConfirm === 'function' ? win.ccConfirm(text, opts) : Promise.resolve(!!win?.confirm?.(text)));

  const storage = (id) => ({
    get(key, fallback = null) { try { const v = win?.localStorage?.getItem(`dravo:${id}:${key}`); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
    set(key, value) { try { win?.localStorage?.setItem(`dravo:${id}:${key}`, JSON.stringify(value)); } catch {} },
  });

  // ---- slots: places in the page features put things into, in a stable order ----
  // The header's is in the header; the toolbar's in the bottom dock (before Dravo AI); the others are their own boxes on
  // the page, empty (and so not shown) until something is put in, laid out by the screen mode (dravo-mode.css).
  const SLOT_PLACE = {
    header(doc, el) {
      const bar = doc.querySelector('header.app-bar');
      if (!bar) return false;
      const quick = bar.querySelector('.sg-quick-controls');
      if (quick) bar.insertBefore(el, quick); else bar.appendChild(el);
      return true;
    },
    toolbar(doc, el) {
      const dock = doc.querySelector('.sg-bottom-dock');
      const sep = dock?.querySelector(':scope > .sg-dock-sep');
      if (dock) dock.insertBefore(el, sep || null); else doc.body.appendChild(el);
      return true;
    },
  };
  const makeSlot = (name) => ({
    el: null,
    host() {
      const doc = win?.document;
      if (!doc?.body) return null;
      if (this.el?.isConnected) return this.el;
      const el = doc.createElement('div');
      el.className = 'dv-slot dv-slot-' + name;
      el.dataset.dvSlot = name;
      if (!(SLOT_PLACE[name] || ((d, e) => (d.body.appendChild(e), true)))(doc, el)) return null;
      this.el = el;
      return el;
    },
    add(el, order = 100) {
      const host = this.host();
      if (!host || !el) return () => {};
      el.dataset.dvOrder = String(order);
      const next = [...host.children].find((c) => Number(c.dataset.dvOrder) > order);
      host.insertBefore(el, next || null);
      return () => el.remove();
    },
  });
  const SLOTS = ['header', 'subheader', 'sidebar', 'panel', 'toolbar', 'footer'];
  const slots = Object.fromEntries(SLOTS.map((n) => [n, makeSlot(n)]));

  // ---- work modes and addons ----
  const ls = {
    get(k, fallback) { try { const v = win?.localStorage?.getItem(k); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
    set(k, v) { try { win?.localStorage?.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const WORK = Object.freeze(['all', 'sketch', 'bim', 'furniture', 'sculpt', 'render']);
  let workMode = WORK.includes(ls.get('dravo:work', 'all')) ? ls.get('dravo:work', 'all') : 'all';
  const addons = new Map();
  const offAddons = new Set([].concat(ls.get('dravo:addons:off', [])).filter((x) => typeof x === 'string'));
  const pins = [].concat(ls.get('dravo:addons:pins', [])).filter((x) => typeof x === 'string' && x.includes('/'));
  /** On: its feature is active and the user has not turned it off. An id no addon declares is on (a tool of the core). */
  const addonOn = (aid) => { const a = addons.get(aid); return !a || (state(a.owner) === 'active' && !offAddons.has(aid)); };
  const inWork = (aid) => { const a = addons.get(aid); return workMode === 'all' || !a || !a.workModes.length || a.workModes.includes(workMode); };
  /** What the AI, the menus and the views use: no addon (the core), or an addon that is on and in the work mode
   *  (several addons: any of them). */
  const usable = (aid) => (Array.isArray(aid) ? !aid.length || aid.some(usable) : !aid || (addonOn(aid) && inWork(aid)));
  const CMD = /^[a-z][a-z0-9_-]{0,39}$/;
  function declareAddon(owner, m) {
    if (!m || !ID.test(m.id || '')) throw new Error('dravo: an addon needs an id (lower-case word)');
    if (addons.has(m.id) && addons.get(m.id).owner !== owner) throw new Error(`dravo: addon ${m.id} is ${addons.get(m.id).owner}'s`);
    const commands = [];
    for (const c of m.commands || []) {
      if (!c || !CMD.test(c.id || '') || typeof c.run !== 'function') throw new Error(`dravo: addon ${m.id}: a command needs an id and run()`);
      if (commands.some((x) => x.id === c.id)) throw new Error(`dravo: addon ${m.id}: command ${c.id} twice`);
      commands.push({ id: c.id, label: String(c.label || c.id), icon: c.icon || null, title: String(c.title || c.label || c.id), run: c.run });
    }
    const a = {
      id: m.id, owner, title: String(m.title || m.id), icon: m.icon || null, version: String(m.version || '1.0.0'),
      description: String(m.description || ''), workModes: [].concat(m.workModes || []).filter((w) => WORK.includes(w) && w !== 'all'),
      commands, seq: addons.get(m.id)?.seq ?? addons.size,
    };
    addons.set(m.id, a);
    bus.emit('addon.changed', { id: m.id, on: addonOn(m.id) });
    return () => { if (addons.get(m.id) === a) { addons.delete(m.id); bus.emit('addon.changed', { id: m.id, on: false }); } };
  }
  const addonInfo = (a) => ({
    id: a.id, owner: a.owner, title: a.title, icon: a.icon, version: a.version, description: a.description, workModes: [...a.workModes],
    on: addonOn(a.id), inWork: inWork(a.id), usable: usable(a.id), state: state(a.owner),
    commands: a.commands.map(({ id, label, icon, title }) => ({ id, label, icon, title, pinned: pins.includes(a.id + '/' + id) })),
  });
  const addonsApi = {
    list: () => [...addons.values()].sort((x, y) => x.seq - y.seq).map(addonInfo),
    get: (id) => (addons.has(id) ? addonInfo(addons.get(id)) : null),
    enabled: addonOn,
    usable,
    async setEnabled(id, on) {
      const a = addons.get(id);
      if (!a) throw new Error(`dravo: no addon "${id}"`);
      if (on) offAddons.delete(id); else offAddons.add(id);
      ls.set('dravo:addons:off', [...offAddons]);
      const cur = view && views.get(view);
      if (!on && cur?.addon === id && views.has('model')) await viewsApi.set('model').catch(() => {});
      bus.emit('addon.changed', { id, on: !!on });
      return addonOn(id);
    },
    async run(id, cmd, input = {}) {
      const a = addons.get(id);
      if (!a) throw new Error(`dravo: no addon "${id}"`);
      if (!addonOn(id)) throw new Error(`${a.title} is turned off (Addon menu)`);
      const c = a.commands.find((x) => x.id === cmd);
      if (!c) throw new Error(`${a.title} has no command "${cmd}". Its commands: ${a.commands.map((x) => x.id).join(', ')}`);
      bus.emit('addon.run', { id, cmd });
      return c.run(input || {});
    },
    pins: () => [...pins],
    pin(id, cmd, on = true) {
      const k = id + '/' + cmd, i = pins.indexOf(k);
      if (on && i < 0) pins.push(k); else if (!on && i >= 0) pins.splice(i, 1); else return;
      ls.set('dravo:addons:pins', pins);
      bus.emit('addon.pins', { pins: [...pins] });
    },
    async restart(id) {
      const a = addons.get(id);
      if (!a) throw new Error(`dravo: no addon "${id}"`);
      const owner = a.owner;
      await kernel.stop(owner);
      kernel.start(owner);
      // it waits for what it needs, then starts: until it is active or failed (or what it needs is not there)
      for (let i = 0; i < 400 && ['waiting', 'starting'].includes(state(owner)); i++) await new Promise((r) => setTimeout(r, 25));
      return state(owner);
    },
  };
  const work = {
    get: () => workMode,
    modes: () => [...WORK],
    set(m) {
      if (!WORK.includes(m)) throw new Error(`dravo: work mode is one of ${WORK.join(', ')}`);
      if (m === workMode) return m;
      workMode = m;
      ls.set('dravo:work', m);
      const cur = view && views.get(view);
      if (cur && !usable(cur.addon) && views.has('model')) viewsApi.set('model').catch(() => {});
      bus.emit('work.changed', { mode: m });
      return m;
    },
  };

  // ---- model.changed: the model says when it changed (model.js, at most once per task however many steps); passed on as it is ----
  // (no animation frame: a page in a background tab, where frames stop, must still hear it, e.g. while the AI works)
  if (win?.addEventListener) win.addEventListener('cc-model-changed', (e) => {
    if (e.detail?.model && mc()?.model && e.detail.model !== mc().model) return;
    bus.emit('model.changed', {});
  });

  // ---- the right-click menu's Dravo items (context-menu-ui.js asks kernel.contextItems) ----
  const ctxProviders = new Map();
  let ctxSeq = 0;
  function contextItems(sel, info = {}) {
    const out = [];
    for (const { owner, fn, addon } of ctxProviders.values()) {
      if (state(owner) !== 'active' || !usable(addon)) continue;
      try {
        for (const x of fn(sel || [], info) || []) if (x && x.label && typeof x.run === 'function' && usable(x.addon || (addons.has(x.k) ? x.k : null))) out.push({ k: String(x.k || 'dravo'), icon: x.icon || 'bi-stars', label: String(x.label), run: x.run, off: !!x.off });
      } catch (e) { log.warn?.(`dravo: ${owner}'s menu items failed:`, e); }
    }
    return out;
  }

  // ---- features ----
  const feats = new Map();
  const state = (id) => feats.get(id)?.state || null;
  const use = (other) => { const g = feats.get(other); return g && g.state === 'active' ? g.offer : null; };
  const apiFor = (id) => Object.freeze({
    id, get mc() { return mc(); }, bus, z: Z,
    slots: Object.freeze(Object.fromEntries(SLOTS.map((n) => [n, Object.freeze({ host: () => slots[n].host(), add(el, order) { const off = slots[n].add(el, order); feats.get(id)?.disposers.push(off); return off; } })]))),
    addon(m) { const off = declareAddon(id, m); feats.get(id)?.disposers.push(off); return off; },
    provide(x) { const f = feats.get(id); if (f) f.offer = x; return x; },
    use,
    listen(target, type, fn, opts) {
      if (!target?.addEventListener) return () => {};
      target.addEventListener(type, fn, opts);
      const off = () => target.removeEventListener(type, fn, opts);
      feats.get(id)?.disposers.push(off);
      return off;
    },
    onStop(fn) { feats.get(id)?.disposers.push(fn); },
    project: project(id), storage: storage(id), notify, confirm, busy,
    views: Object.freeze({ ...viewsApi, register(v) { const off = viewsApi.register({ ...v, owner: id }); feats.get(id)?.disposers.push(off); return off; } }),
    menu: Object.freeze({
      context(fn, { addon = null } = {}) {
        const key = ++ctxSeq;
        ctxProviders.set(key, { owner: id, fn, addon });
        const off = () => ctxProviders.delete(key);
        feats.get(id)?.disposers.push(off);
        return off;
      },
    }),
    t: (key, vars, fallback) => i18nT(key, vars, fallback),
    ai: Object.freeze({
      tools: { register: (def) => ai.tools.register(id, def) },
      prompt: { add: (text, order, opts) => ai.prompt.add(id, text, order, opts) },
    }),
  });

  // ---- the one loader (dravo/loader.js); nothing on a page without a document (tests) ----
  const NO_WAIT = Object.freeze({ label() { return this; }, progress() { return this; }, done() {} });
  const busy = (label, opts = {}) => (win?.document?.body ? loaderBusy(label, { ...opts, doc: win.document }) : NO_WAIT);

  let up = false;
  async function pump() {
    if (!up) return;
    let moved = true;
    while (moved) {
      moved = false;
      for (const f of feats.values()) {
        if (f.state !== 'waiting') continue;
        const dead = f.requires.find((r) => ['failed', 'off'].includes(state(r)));
        if (dead) { f.state = 'failed'; f.error = `needs ${dead}`; bus.emit('feature.failed', { id: f.id, error: f.error }); moved = true; continue; }
        if (!f.requires.every((r) => state(r) === 'active')) continue;
        f.state = 'starting';
        try {
          const cleanup = await f.activate(apiFor(f.id));
          f.cleanup = typeof cleanup === 'function' ? cleanup : null;
          f.state = 'active';
          bus.emit('feature.active', { id: f.id });
        } catch (e) {
          f.state = 'failed'; f.error = e?.message || String(e);
          for (const d of f.disposers.splice(0).reverse()) { try { d(); } catch {} }
          log.error(`dravo: feature "${f.id}" failed to start:`, e);
          bus.emit('feature.failed', { id: f.id, error: f.error });
        }
        moved = true;
      }
    }
  }

  const kernel = {
    Z, bus, views: viewsApi, ai, notify, confirm, slots, use, busy, contextItems, addons: addonsApi, work,
    get mc() { return mc(); },
    feature(def) {
      if (!def || !ID.test(def.id || '')) throw new Error('dravo: a feature needs an id (lower-case word)');
      if (feats.has(def.id)) throw new Error(`dravo: feature "${def.id}" is registered twice`);
      if (typeof def.activate !== 'function') throw new Error(`dravo: feature "${def.id}" needs activate(api)`);
      feats.set(def.id, { id: def.id, requires: [...(def.requires || [])], activate: def.activate, state: 'waiting', error: null, cleanup: null, offer: null, disposers: [] });
      queueMicrotask(pump);
      return def.id;
    },
    async stop(id) {
      const f = feats.get(id);
      if (!f || f.state !== 'active') return;
      for (const g of feats.values()) if (g.requires.includes(id) && g.state === 'active') { await kernel.stop(g.id); g.offBy = id; }   // what needs it goes first
      try { await f.cleanup?.(); } catch (e) { log.error(`dravo: feature "${id}" did not stop cleanly:`, e); }
      for (const d of f.disposers.splice(0).reverse()) { try { d(); } catch (e) { log.error(`dravo: feature "${id}" did not stop cleanly:`, e); } }
      f.offer = null;
      f.state = 'off';
      bus.emit('feature.off', { id });
    },
    /** A feature that was stopped (or failed) starts again, and with it what was stopped because it stopped. */
    start(id) {
      const f = feats.get(id);
      if (!f || !['off', 'failed'].includes(f.state)) return false;
      const again = (x) => {
        x.state = 'waiting'; x.error = null; x.cleanup = null;
        for (const g of feats.values()) if (g.state === 'off' && g.offBy === x.id) again(g);
        x.offBy = null;
      };
      again(f);
      queueMicrotask(pump);
      return true;
    },
    features: () => [...feats.values()].map((f) => ({ id: f.id, state: f.state, requires: f.requires, error: f.error, waitingFor: f.state === 'waiting' ? f.requires.filter((r) => state(r) !== 'active') : [] })),
    state,
    /** Resolves once every registered feature has started or failed (tests, and the page's own checks). */
    settled: async () => { for (let i = 0; i < 200 && [...feats.values()].some((f) => f.state === 'starting'); i++) await new Promise((r) => setTimeout(r, 25)); return kernel.features(); },
    project,
  };

  // The app is up when window.modelcraft has its model and the main element is there: checked here, once, for everyone.
  const ready = appReady || (async () => {
    for (let i = 0; i < 1200; i++) {   // up to 2 minutes (a slow first load)
      if (mc()?.model && win?.document?.querySelector('main.mc')) return true;
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  })();
  // the app's own waits (a file opening or importing): the core says when ('cc-busy' {key, on, label})
  if (!appReady && win?.addEventListener) {
    const open = new Map();
    win.addEventListener('cc-busy', (e) => {
      const { key = 'app', on, label = '' } = e.detail || {};
      if (on) { open.get(key)?.done(); open.set(key, busy(label)); } else { open.get(key)?.done(); open.delete(key); }
    });
  }

  // the first load: the loader from the moment Dravo's modules run until every feature has started (or failed)
  if (!appReady && win?.document?.body) {
    const boot = busy('Dravo yüklənir…', { delay: 0 });
    (async () => {
      const doc = win.document;
      await ready;
      if (doc.readyState !== 'complete') await new Promise((r) => win.addEventListener('load', r, { once: true }));
      await new Promise((r) => setTimeout(r, 0));
      await kernel.settled();
    })().finally(() => { boot.done(); win.document.documentElement?.classList?.remove('dv-starting'); });   // the start page comes in as the loader goes (dravo.css)
  }

  Promise.resolve(ready).then((ok) => {
    if (!ok) { for (const f of feats.values()) if (f.state === 'waiting') { f.state = 'failed'; f.error = 'the app did not start'; } return; }
    up = true;
    if (win?.document?.documentElement) for (const [k, v] of Object.entries(Z)) win.document.documentElement.style.setProperty(`--dv-z-${k}`, String(v));
    pump();
  });

  return kernel;
}

/** The page's kernel (one per page; modules share it by import). */
export const dravo = typeof window !== 'undefined' ? (window.dravo ||= createKernel()) : createKernel({ win: null, appReady: Promise.resolve(true), log: { error() {} } });
