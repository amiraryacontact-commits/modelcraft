/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo-core.js — the feature 'core': the shared core every Dravo add-on uses instead of making its own
 * (docs/audit/dravo-hybrid-plan.md §2.3). It wraps what the base app already has; it does not rewrite it.
 *
 *   dravo.tools    the common tools (select, delete, orbit, pan, zoom, move, rotate, scale, undo, redo, measure…):
 *                  use(id) · run(command) · current() · register(id, Class) · common() · icon(name) · 'tool.changed' on the bus
 *   dravo.scene    the one 3D scene (and the 2D sheets): view · cam · model · selection.get/set · fit() · frame()
 *                  insertGlb(bytes, opts) · exportGlb(opts) · 'selection.changed' on the bus
 *   dravo.report   one report system: register({ id, title, addon, icon, build }) · list() · build(id) · csv(table) ·
 *                  markdown(report) · pdf(report) · sheets(pages) · zip(files) · download(data, name, type)
 *   dravo.render   one render system: picture({ scale }) · dialog() · realistic (Realistik) · studio (Dravo Render)
 *   dravo.io       one import/export registry: exporter({ id, label, ext, addon, run }) · importer(...) · exporters() ·
 *                  importers() · export(id, input) — the add-on loader's ones (api.files) are listed with them
 *   dravo.panels   the add-ons' side panels: register({ id, label, icon, addon, el, open, close }) · list() · open(id) · close()
 *   dravo.icons    one icon per meaning (dravo/icons.js): el(meaning) · name(meaning)
 *
 * Dravo AI: report_list, report_make, export_list, export_file.
 */
import { dravo } from './dravo/kernel.js';
import { iconEl, ICONS, iconName } from './dravo/icons.js';

const FONT_URL = new URL('../../../vendor/liberation-sans/2.1.5/LiberationSans-Regular.ttf', import.meta.url);

/** The common tools: the same set, the same icons, on every screen and in every add-on. kind: tool (a mode) or act (a command). */
export const COMMON_TOOLS = Object.freeze([
  { id: 'select', kind: 'tool', icon: 'select', label: 'Seç', key: 'Space' },
  { id: 'erase', kind: 'tool', icon: 'erase', label: 'Sil (alət)', key: 'E' },
  { id: 'delete', kind: 'act', icon: 'delete', label: 'Seçiləni sil', key: 'Delete' },
  { id: 'move', kind: 'tool', icon: 'move', label: 'Köçür', key: 'M' },
  { id: 'rotate', kind: 'tool', icon: 'rotate', label: 'Fırlat', key: 'Q' },
  { id: 'scale', kind: 'tool', icon: 'scale', label: 'Ölçünü dəyiş', key: 'S' },
  { id: 'orbit', kind: 'tool', icon: 'orbit', label: 'Orbit', key: 'O' },
  { id: 'pan', kind: 'tool', icon: 'pan', label: 'Pan', key: 'H' },
  { id: 'zoom', kind: 'tool', icon: 'zoom', label: 'Zoom', key: 'Z' },
  { id: 'extents', kind: 'act', icon: 'extents', label: 'Hamısını göstər', key: 'Shift+Z' },
  { id: 'tape', kind: 'tool', icon: 'tape', label: 'Ölç', key: 'T' },
  { id: 'undo', kind: 'act', icon: 'undo', label: 'Geri al', key: 'Ctrl+Z' },
  { id: 'redo', kind: 'act', icon: 'redo', label: 'İrəli al', key: 'Ctrl+Y' },
]);

const CAMERA = ['orbit', 'pan', 'zoom'];

export { iconEl };

/** A table as CSV (the separator Excel opens in this language: ';' where the decimal is ','). */
export function tableCsv({ columns = [], rows = [] } = {}, { sep = ',' } = {}) {
  const cell = (v) => { const s = v == null ? '' : String(v); return /[",;\n\r]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + [columns.map((c) => cell(c.label ?? c.id ?? c)), ...rows.map((r) => columns.map((c) => cell(Array.isArray(r) ? r[columns.indexOf(c)] : r[c.id ?? c])))].map((l) => l.join(sep)).join('\r\n') + '\r\n';
}

/** A report { title, subtitle, sections: [{ title, text, table: { columns, rows }, total }] } as Markdown (the PDF's source). */
export function reportMarkdown(rep) {
  const esc = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const out = [`# ${rep.title || 'Hesabat'}`];
  if (rep.subtitle) out.push(rep.subtitle);
  for (const s of rep.sections || []) {
    if (s.title) out.push(`## ${s.title}`);
    if (s.text) out.push(String(s.text));
    if (s.table?.columns?.length) {
      const cols = s.table.columns;
      out.push([`| ${cols.map((c) => esc(c.label ?? c.id ?? c)).join(' | ')} |`, `|${cols.map(() => ' --- ').join('|')}|`,
        ...(s.table.rows || []).map((r) => `| ${cols.map((c, i) => esc(Array.isArray(r) ? r[i] : r[c.id ?? c])).join(' | ')} |`)].join('\n'));
    }
    if (s.total != null) out.push(`**${esc(s.total)}**`);
  }
  return out.join('\n\n') + '\n';
}

function activateCore(api) {
  const K = dravo;
  const mc = () => api.mc || window.modelcraft;

  // ---- tools ----
  let current = mc()?.tools?.name || 'select';
  api.listen(window, 'cc-mc-tool', (e) => { current = e.detail; K.bus.emit('tool.changed', { tool: current }); });
  const tools = Object.freeze({
    common: () => COMMON_TOOLS.map((t) => ({ ...t })),
    current: () => current,
    /** A tool by id (the page's own switch: its workspace check, its pressed buttons). */
    use(id, arg) {
      const m = mc();
      // out of a workspace first (sculpting, a mesh open): the tool would be refused there; the camera's go on where they may
      const ws = m?.workspace;
      if (ws && ws !== 'model' && typeof m.setWorkspace === 'function' && !(ws === 'sculpt' ? CAMERA : [...CAMERA, 'select']).includes(id)) m.setWorkspace('model');
      if (typeof m?.setTool === 'function') m.setTool(id, arg); else m?.tools?.set(id, arg);
      return id;
    },
    /** A command by id (undo, redo, delete, extents, select-all, hide, isolate, group, copy, paste…). */
    async run(cmd) {
      const m = mc();
      if (typeof m?.act === 'function') return m.act(cmd);
      const b = document.querySelector(`[data-act="${CSS.escape(cmd)}"]`);
      if (!b) throw new Error(`dravo: no command "${cmd}"`);
      b.click();
    },
    /** The common tool or command by id: a mode or a command, as the list says. */
    go(id) { const t = COMMON_TOOLS.find((x) => x.id === id); return t?.kind === 'act' ? this.run(id) : this.use(id); },
    async register(id, Cls) { const { registerTool } = await import('./tools.js'); registerTool(id, Cls); },
    icon: iconEl,
  });

  // ---- the scene ----
  const offSel = mc()?.onSelection?.(() => K.bus.emit('selection.changed', { selection: [...(mc().host?.sel || [])] }));
  if (offSel) api.onStop(offSel);
  const scene = Object.freeze({
    get view() { return mc()?.view; },
    get cam() { return mc()?.cam; },
    get model() { return mc()?.model; },
    selection: Object.freeze({
      get: () => [...(mc()?.host?.sel || [])],
      set(sel) { const h = mc()?.host; if (h?.setSel) h.setSel(sel || []); else if (h) h.sel = sel || []; mc()?.view?.invalidate(); },
    }),
    /** Everything in view (the page's own Zoom extents). */
    fit() { const m = mc(); if (m?.zoomExtents) return m.zoomExtents(); const bb = m?.model?.bbox(); if (bb) m.cam.fit(bb); m?.view?.invalidate(); },
    frame() { const m = mc(); return m?.frameSelection ? m.frameSelection() : scene.fit(); },
    hook: (h) => mc()?.view?.addDrawHook?.(h) || (() => {}),
    /**
     * A GLB into the model as one undo step: one routine for every add-on (BIM, Factory, Kitchen, Sculpt, Metal…).
     * opts: name · matrix(m, made, bb) → 4×4 (default: beside what is there) · replace(inst) → true for instances to take away ·
     *       editable (true: faces you can edit, bim-editable) · tag · during(m, made, iid) · touched (more defs the step changes) ·
     *       fit (true) · select (false) · into(m) → the definition to place it in (default the model's root) ·
     *       prepare(scene) (the read glTF, before it goes in: drop its cameras…) ·
     *       over: { path, iid } (made again in that placement: its place, name, tag, folder and texts stay; matrix may move it)
     */
    async insertGlb(bytes, opts = {}) {
      const m0 = mc();
      const [{ readGltfFile, importGltfScene }, { translation }, { makeEditable }] = await Promise.all([
        import('./io/gltf.js'), import('./vec.js'), import('./dravo/bim-editable.js')]);
      const sceneIn = await readGltfFile(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
      opts.prepare?.(sceneIn);
      const name = String(opts.name || 'Dravo').slice(0, 80);
      const model = m0.model, bb = model.bbox();
      let made = null, editable = null, iid = null, at = null;
      model.change(name, (m) => {
        if (opts.replace) for (const [id, inst] of [...m.root.insts]) if (opts.replace(inst)) m.root.insts.delete(id);
        const again = opts.over && m.context(opts.over.path || [])?.def.insts.get(opts.over.iid);
        if (opts.over && !again) throw new Error('Yenilənəcək obyekt modeldə yoxdur');
        made = importGltfScene(m, sceneIn, name, { paints: opts.paints });
        if (again) {
          iid = opts.over.iid;
          again.def = made.def.id;
          const to = opts.matrix?.(m, made, bb, again);
          if (to) again.m = to;
          at = [again.m[12], again.m[13], again.m[14]];
          opts.during?.(m, made, iid, again);
          m.purge?.();
          return made;
        }
        const M = opts.matrix?.(m, made, bb) || translation([bb ? bb.max[0] + 1 : 0, 0, 0]);
        at = [M[12], M[13], M[14]];
        const host = opts.into?.(m) || m.root;
        iid = m.place(host, made.def.id, M);   // placed first: making it editable tidies away what is not placed
        const inst = host.insts.get(iid);
        inst.name = name;
        if (opts.editable !== false) editable = makeEditable(m, made.def);
        if (opts.tag) inst.tag = (m.tag(opts.tag) || { name: m.addTag(opts.tag) }).name;
        opts.during?.(m, made, iid, inst);
        m.purge?.();
        return made;
      }, [(opts.over && model.context(opts.over.path || [])?.def.id) || model.root.id, ...(opts.touched || [])]);
      if (!opts.over) m0.host.setSel?.(opts.select ? [{ t: 'i', id: iid }] : []);
      m0.host.changed();
      if (opts.fit !== false && !opts.over) { const nb = model.bbox(); if (nb) m0.cam.fit(nb); }
      m0.view.invalidate();
      return { iid, def: made.def, at, faces: editable?.faces ?? made?.report?.faces ?? 0, elements: editable?.elements ?? 0, editable };
    },
    /** The model (or some instances of it) as GLB bytes. */
    async exportGlb({ only, lights = false, cameras = false } = {}) {
      const { exportGltf } = await import('./io/gltf-write.js');
      return exportGltf(mc().model, { only, lights, cameras, patterns: true });
    },
  });

  // ---- one download, one zip ----
  async function download(data, name, type = 'application/octet-stream') {
    const m = mc();
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    if (m?.download) return m.download(blob, name, type);
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  /** Drawing sheets (io/sheet-pdf.js pages: { w, h, items } in mm) as one vector PDF, in the app's font → bytes. */
  async function sheets(pages, { title = '' } = {}) {
    const [{ sheetsPdf }, { readTtf }] = await Promise.all([import('./io/sheet-pdf.js'), import('./report/pdf-font.js')]);
    const face = readTtf(new Uint8Array(await (await fetch(FONT_URL)).arrayBuffer()));
    return (await sheetsPdf(pages, { font: face, title })).bytes;
  }
  async function zip(files) { const { zipStored } = await import('./print3d.js'); return zipStored(files); }

  // ---- reports ----
  const reports = new Map();
  let font = null;
  async function pdf(rep) {
    const [{ parseMarkdown }, { docPdf, docPdfFonts }, { readTtf }] = await Promise.all([
      import('./report/md-blocks.js'), import('./report/doc-pdf.js'), import('./report/pdf-font.js')]);
    const blocks = parseMarkdown(reportMarkdown(rep));
    if (font === null) { try { font = readTtf(new Uint8Array(await (await fetch(FONT_URL)).arrayBuffer())); } catch { font = false; } }
    const opts = { title: rep.title || 'Dravo', producer: 'Dravo', page: (n, of) => `${n} / ${of}` };
    const r = font ? await docPdfFonts(blocks, { ...opts, fonts: [font] }) : docPdf(blocks, opts);
    return r.bytes;
  }
  const report = Object.freeze({
    /** An add-on's report: build() → { title, subtitle, sections: [{ title, text, table: { columns, rows }, total }] }. */
    register(r) {
      if (!r?.id || typeof r.build !== 'function') throw new Error('dravo: a report needs an id and build()');
      const e = { id: r.id, title: String(r.title || r.id), addon: r.addon || null, icon: r.icon || 'ti-report', owner: r.owner || null, build: r.build };
      reports.set(r.id, e);
      K.bus.emit('report.changed', { id: r.id });
      return () => { if (reports.get(r.id) === e) { reports.delete(r.id); K.bus.emit('report.changed', { id: r.id }); } };
    },
    list: () => [...reports.values()].filter((r) => K.addons.usable(r.addon)).map(({ id, title, addon, icon }) => ({ id, title, addon, icon })),
    async build(id, input) { const r = reports.get(id); if (!r) throw new Error(`dravo: no report "${id}"`); return r.build(input || {}); },
    csv: tableCsv, markdown: reportMarkdown, pdf, sheets, zip, download,
    /** A report made and saved: as pdf, csv (its tables, one file each in a zip when several) or md. */
    async save(id, { as = 'pdf', input } = {}) {
      const rep = await report.build(id, input);
      const base = String(rep.title || id).replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60);
      if (as === 'md') return download(reportMarkdown(rep), base + '.md', 'text/markdown');
      if (as === 'csv') {
        const tabs = (rep.sections || []).filter((s) => s.table);
        if (tabs.length === 1) return download(tableCsv(tabs[0].table), base + '.csv', 'text/csv');
        return download(await zip(tabs.map((s, i) => ({ name: `${i + 1}-${String(s.title || 'cədvəl').replace(/[\\/:*?"<>|]+/g, '-')}.csv`, data: tableCsv(s.table) }))), base + '.zip', 'application/zip');
      }
      return download(await pdf(rep), base + '.pdf', 'application/pdf');
    },
  });

  // ---- render ----
  const render = Object.freeze({
    /** What is on screen as a picture (PNG Blob); scale 2 = twice the size. */
    picture: ({ scale = 1, type = 'image/png' } = {}) => mc().view.png(scale, type),
    /** The base app's Render dialog (still, path traced, EXR…). */
    dialog() { document.querySelector('[data-export="render"]')?.click(); },
    get realistic() { return K.use('realistic'); },
    get studio() { const F = K.use('studios'); return F ? { open: () => F.open('renderstudio'), call: (op, input) => F.call('renderstudio', op, input) } : null; },
  });

  // ---- import / export ----
  const exps = new Map(), imps = new Map();
  const loaderList = (kind) => { try { return [...(window.ccAddons?.[kind]?.() || [])]; } catch { return []; } };
  const io = Object.freeze({
    /** { id, label, ext ('ifc'), addon, icon, menu (false: not in the page's Export menu), run(input) → { data, name, type, info? } or nothing (it saved itself) } */
    exporter(e) {
      if (!e?.id || typeof e.run !== 'function') throw new Error('dravo: an exporter needs an id and run()');
      const x = { id: e.id, label: String(e.label || e.id), ext: String(e.ext || ''), addon: e.addon || null, icon: e.icon || 'ti-file-export', menu: e.menu !== false, run: e.run };
      exps.set(e.id, x);
      K.bus.emit('io.changed', { id: e.id });
      return () => { if (exps.get(e.id) === x) { exps.delete(e.id); K.bus.emit('io.changed', { id: e.id }); } };
    },
    importer(e) {
      if (!e?.id || typeof e.read !== 'function') throw new Error('dravo: an importer needs an id and read()');
      const x = { id: e.id, label: String(e.label || e.id), exts: [].concat(e.ext || e.exts || []), addon: e.addon || null, read: e.read };
      imps.set(e.id, x);
      return () => { if (imps.get(e.id) === x) imps.delete(e.id); };
    },
    exporters: () => [
      ...[...exps.values()].filter((e) => K.addons.usable(e.addon)).map(({ id, label, ext, addon, icon, menu }) => ({ id, label, ext, addon, icon, menu, from: 'dravo' })),
      ...loaderList('exporters').map((e) => ({ id: 'addon:' + e.id, label: e.label || e.id, ext: [].concat(e.extensions || e.extension || [])[0] || '', from: 'add-on' })),
    ],
    importers: () => [
      ...[...imps.values()].filter((e) => K.addons.usable(e.addon)).map(({ id, label, exts, addon }) => ({ id, label, exts, addon, from: 'dravo' })),
      ...loaderList('importers').map((e) => ({ id: 'addon:' + e.id, label: e.label || e.id, exts: [].concat(e.extensions || []), from: 'add-on' })),
    ],
    async export(id, input = {}) {
      const e = exps.get(id);
      if (!e || !K.addons.usable(e.addon)) throw new Error(`dravo: no export "${id}"${e ? ' (its add-on is off)' : ''}`);
      const r = await e.run(input);
      if (r?.data != null) await download(r.data, r.name || `dravo.${e.ext || 'bin'}`, r.type);
      return { ok: true, name: r?.name || null, ...(r?.info ? { info: r.info } : {}) };
    },
  });

  // the core's own: the model as GLB, the base app's model report
  api.onStop(io.exporter({ id: 'glb', label: 'Model (GLB)', ext: 'glb', icon: 'ti-cube', run: async ({ only } = {}) => {
    if (Array.isArray(only)) {   // instance ids of the open group: one object by itself
      const inst = only.length === 1 && mc().model.context(mc().host.path || []).def.insts.get(Number(only[0]));
      if (!inst) throw new Error('GLB writes the whole model, or one object: give one instance id.');
      const def = mc().model.defs.get(inst.def);
      only = { def, name: inst.name || def.name };
    }
    const { bytes, report: r } = await scene.exportGlb({ only });
    if (!r?.triangles) throw new Error('Modeldə ixrac ediləcək səth yoxdur.');
    return { data: bytes, name: 'dravo-model.glb', type: 'model/gltf-binary' };
  } }));
  api.onStop(report.register({ id: 'model', title: 'Model hesabatı', icon: 'ti-list-details', async build() {
    const m = mc();
    const [{ buildReport }, { formatArea, formatVolume }] = await Promise.all([import('./model-report.js'), import('./units.js')]);
    const r = buildReport(m.model, { by: 'tag' });
    const u = m.model.units, area = (v) => formatArea(v, u), vol = (v) => (v == null ? '—' : formatVolume(v, u));
    const columns = [{ id: 'name', label: 'Teq' }, { id: 'groups', label: 'Qrup' }, { id: 'components', label: 'Komponent' }, { id: 'area', label: 'Sahə' }, { id: 'volume', label: 'Həcm' }];
    const rows = r.rows.map((x) => ({ name: x.name || x.key || '(teqsiz)', groups: x.groups, components: x.components, area: area(x.area), volume: vol(x.volume) }));
    return { title: 'Model hesabatı', subtitle: new Date().toLocaleString(), sections: [{ title: 'Teqlərə görə', table: { columns, rows },
      total: `Cəmi: ${area(r.totals.area)} · ${r.totals.groups} qrup · ${r.totals.components} komponent` }] };
  } }));

  // ---- the page's Export menu: the add-ons' files and the reports, under the base app's own formats ----
  function paintExportMenu() {
    for (const list of document.querySelectorAll('[data-export-menu] .mc-menu-list')) {
      list.querySelectorAll('[data-dv-io]').forEach((x) => x.remove());
      const items = [];
      // the core's GLB is the menu's own glTF binary: not twice
      for (const e of io.exporters().filter((x) => x.from === 'dravo' && x.id !== 'glb' && x.menu)) items.push(['export', e.id, e.icon, e.label]);
      for (const r of report.list()) items.push(['report', r.id, r.icon, `${r.title} (PDF)`]);
      if (!items.length) continue;
      const hr = document.createElement('hr');
      hr.dataset.dvIo = '';
      const cap = document.createElement('div');
      cap.className = 'dv-io-cap';
      cap.dataset.dvIo = '';
      cap.textContent = 'Dravo: addon faylları və hesabatlar';
      list.append(hr, cap);
      for (const [kind, id, ico, label] of items) {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.dataset.dvIo = kind + ':' + id;
        b.append(iconEl(ico), document.createTextNode(' ' + label));
        list.append(b);
      }
    }
  }
  api.listen(document, 'click', async (e) => {
    const b = e.target.closest?.('[data-dv-io]');
    if (!b || !b.dataset.dvIo.includes(':')) return;
    b.closest('details')?.removeAttribute('open');
    const [kind, id] = [b.dataset.dvIo.slice(0, b.dataset.dvIo.indexOf(':')), b.dataset.dvIo.slice(b.dataset.dvIo.indexOf(':') + 1)];
    const wait = api.busy(kind === 'report' ? 'Hesabat hazırlanır…' : 'Fayl hazırlanır…');
    try { if (kind === 'report') await report.save(id, { as: 'pdf' }); else await io.export(id); }
    catch (x) { api.notify(String(x?.message || x), { kind: 'warn' }); }
    finally { wait?.done?.(); }
  });
  for (const ev of ['io.changed', 'report.changed', 'addon.changed', 'work.changed', 'feature.active', 'feature.off']) api.onStop(K.bus.on(ev, () => queueMicrotask(paintExportMenu)));
  paintExportMenu();
  api.onStop(() => document.querySelectorAll('[data-dv-io]').forEach((x) => x.remove()));

  // the facades on the kernel (dravo.tools, dravo.scene, …) and through api.use('core')
  // ---- the side panels of the add-ons: one place shows one of them at a time (the unified screen's right panel) ----
  const panelList = new Map();
  const panels = Object.freeze({
    /** { id, label, icon, addon, el, open(), close() }: el's hidden attribute says whether it is open. → off() */
    register(p) {
      const mo = new MutationObserver(() => K.bus.emit('panels.changed', { id: p.id, open: !p.el.hidden }));
      mo.observe(p.el, { attributes: true, attributeFilter: ['hidden'] });
      p.el.classList.add('dv-panel');
      panelList.set(p.id, p);
      K.bus.emit('panels.changed', { id: p.id, open: !p.el.hidden });
      return () => { mo.disconnect(); if (panelList.get(p.id) === p) panelList.delete(p.id); K.bus.emit('panels.changed', { id: p.id, open: false }); };
    },
    list: () => [...panelList.values()].filter((p) => !p.addon || K.addons.usable(p.addon)).map((p) => ({ id: p.id, label: p.label, icon: p.icon, addon: p.addon, open: !p.el.hidden })),
    current: () => [...panelList.values()].find((p) => !p.el.hidden)?.id || null,
    open(id) { for (const p of panelList.values()) if (p.id !== id && !p.el.hidden) p.close(); panelList.get(id)?.open(); },
    close(id) { for (const p of panelList.values()) if ((!id || p.id === id) && !p.el.hidden) p.close(); },
  });
  // an add-on turned off, or outside the work mode: its panel goes with it
  for (const ev of ['work.changed', 'addon.changed']) api.onStop(K.bus.on(ev, () => { for (const p of panelList.values()) if (p.addon && !p.el.hidden && !K.addons.usable(p.addon)) p.close(); }));
  const icons = Object.freeze({ el: iconEl, name: iconName, all: ICONS });
  const services = { tools, scene, report, render, io, panels, icons };
  Object.assign(K, services);
  api.onStop(() => { for (const k of Object.keys(services)) delete K[k]; });
  api.provide(services);

  // ---- Dravo AI ----
  api.ai.prompt.add(`The shared core: one report system (report_list, report_make: a report as PDF, CSV or Markdown, any add-on's included) and one export registry (export_list, export_file: GLB, IFC, the add-ons' formats). Use these rather than an add-on's own download when the user asks for a report, a table or a file.`, 7);
  const RUN = {
    report_list: async () => ({ ok: true, reports: report.list() }),
    report_make: async ({ id, as = 'pdf' } = {}) => {
      try { await report.save(String(id || ''), { as: ['pdf', 'csv', 'md'].includes(as) ? as : 'pdf' }); return { ok: true, saved: as }; }
      catch (e) { return { ok: false, error: String(e?.message || e) }; }
    },
    export_list: async () => ({ ok: true, exporters: io.exporters(), importers: io.importers() }),
    export_file: async ({ id, instance_ids: only } = {}) => { try { return await io.export(String(id || ''), only?.length ? { only } : {}); } catch (e) { return { ok: false, error: String(e?.message || e) }; } },
  };
  for (const t of CORE_TOOLS) api.ai.tools.register({ ...t, run: RUN[t.name] });
}

export const CORE_TOOLS = [
  { name: 'report_list', group: 'read', label: 'Hesabatlar', description: 'List the reports Dravo can make now (the model report and each add-on\'s: cost estimate, cut list, production…): id, title, add-on.', input_schema: { type: 'object', properties: {} } },
  { name: 'report_make', group: 'edit', label: 'Hesabat', description: 'Make a report by its id (report_list) and save it as a file: pdf (default), csv (its tables) or md.', input_schema: { type: 'object', properties: { id: { type: 'string', description: 'The report id.' }, as: { type: 'string', enum: ['pdf', 'csv', 'md'] } }, required: ['id'] } },
  { name: 'export_list', group: 'read', label: 'İxrac formatları', description: 'List the file formats Dravo can export and import now (the core\'s, the add-ons\' and the old add-on loader\'s): id, label, extension.', input_schema: { type: 'object', properties: {} } },
  { name: 'export_file', group: 'edit', label: 'İxrac', description: 'Export the model (or an add-on\'s result) as a file by the exporter id from export_list (for example "glb", "stl", "3mf", "step", "bim-ifc"). Says what the file holds.', input_schema: { type: 'object', properties: { id: { type: 'string', description: 'The exporter id.' }, instance_ids: { type: 'array', items: { type: 'integer' }, description: 'Only these objects (glb: one; stl, 3mf, step: any). Default: the whole model.' } }, required: ['id'] } },
];

if (typeof document !== 'undefined') dravo.feature({ id: 'core', activate: activateCore });
