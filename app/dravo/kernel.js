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
 *   api.bus         on(type, fn) → off · emit(type, detail): 'feature.active', 'project.fresh', 'view.changed', 'ai.run.*', …
 *   api.project     get() / set(value) / update(fn): this feature's data in the open file (model.ext[id]), outside undo
 *   api.views       register({ id, label, order, enter, leave }) · set(id) · current() · list()
 *   api.ai.tools    register({ name, description, input_schema, label, group, confirm?, run(input, ctx) })
 *   api.ai.prompt   add(text, order?): a part of the system prompt, sent while this feature is active
 *   api.notify      (text, { kind: 'info'|'ok'|'warn'|'error', ms })
 *   api.confirm     (text, { ok, danger }) → Promise<boolean>   (the shell's own dialog)
 *   api.storage     get(key, fallback) / set(key, value): this feature's preferences (localStorage, "dravo:<id>:<key>")
 *   api.t           (key, vars, fallback): Dravo's strings in the page language (dravo/i18n.js)
 *   api.z           the layer scale: { hud, dock, panel, drawer, overlay, modal, toast } (also CSS --dv-z-*)
 *
 * Node-safe: nothing touches the DOM until the kernel is used in a page (tests build one with createKernel()).
 */
import { t as i18nT } from './i18n.js';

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
  const project = (id) => ({
    get() { const m = mc()?.model; const v = m?.ext?.[id]; return v === undefined ? undefined : structuredClone(v); },
    set(value) {
      const m = mc()?.model;
      if (!m) return false;
      if (!m.ext) m.ext = Object.create(null);
      if (value === undefined || value === null) delete m.ext[id];
      else m.ext[id] = structuredClone(value);
      m.dirty = true;
      bus.emit('project.changed', { id });
      return true;
    },
    update(fn) { return this.set(fn(this.get())); },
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
      views.set(v.id, { order: 100, ...v });
      return () => views.delete(v.id);
    },
    list() { return [...views.values()].sort((a, b) => a.order - b.order); },
    current() { return view; },
    async set(id, opts = {}) {
      const next = views.get(id);
      if (!next) throw new Error(`dravo: no view "${id}"`);
      const prev = view && views.get(view);
      if (prev && view !== id) await prev.leave?.(opts);
      await next.enter?.(opts);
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
      list: () => [...tools.values()].filter((d) => state(d.owner) === 'active'),
      /** What the API gets: name, description, input_schema, in registration order (stable, so the prompt cache holds). */
      schemas: () => ai.tools.list().map((d) => ({ name: d.name, description: String(d.description || ''), input_schema: d.input_schema })),
    },
    prompt: {
      add(owner, text, order = 100) { const key = owner + ':' + (promptSeq++); prompts.set(key, { owner, text: String(text), order, seq: promptSeq }); return () => prompts.delete(key); },
      text: () => [...prompts.values()].filter((p) => state(p.owner) === 'active').sort((a, b) => a.order - b.order || a.seq - b.seq).map((p) => p.text).join('\n\n'),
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

  // ---- features ----
  const feats = new Map();
  const state = (id) => feats.get(id)?.state || null;
  const apiFor = (id) => Object.freeze({
    id, get mc() { return mc(); }, bus, z: Z,
    project: project(id), views: viewsApi, storage: storage(id), notify, confirm,
    t: (key, vars, fallback) => i18nT(key, vars, fallback),
    ai: Object.freeze({
      tools: { register: (def) => ai.tools.register(id, def) },
      prompt: { add: (text, order) => ai.prompt.add(id, text, order) },
    }),
  });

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
          log.error(`dravo: feature "${f.id}" failed to start:`, e);
          bus.emit('feature.failed', { id: f.id, error: f.error });
        }
        moved = true;
      }
    }
  }

  const kernel = {
    Z, bus, views: viewsApi, ai, notify, confirm,
    get mc() { return mc(); },
    feature(def) {
      if (!def || !ID.test(def.id || '')) throw new Error('dravo: a feature needs an id (lower-case word)');
      if (feats.has(def.id)) throw new Error(`dravo: feature "${def.id}" is registered twice`);
      if (typeof def.activate !== 'function') throw new Error(`dravo: feature "${def.id}" needs activate(api)`);
      feats.set(def.id, { id: def.id, requires: [...(def.requires || [])], activate: def.activate, state: 'waiting', error: null, cleanup: null });
      queueMicrotask(pump);
      return def.id;
    },
    async stop(id) {
      const f = feats.get(id);
      if (!f || f.state !== 'active') return;
      for (const g of feats.values()) if (g.requires.includes(id)) await kernel.stop(g.id);   // what needs it goes first
      try { await f.cleanup?.(); } catch (e) { log.error(`dravo: feature "${id}" did not stop cleanly:`, e); }
      f.state = 'off';
      bus.emit('feature.off', { id });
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
