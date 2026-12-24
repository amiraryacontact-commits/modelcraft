/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Factory and Dravo Kitchen (the add-on package app/dravo/addons/factory, addon.json): parametric doors, windows, glass
 * systems, classical facades, stairs, furniture and kitchens, made and changed in Dravo's one scene.
 *
 * A product in the model is a placement with its record on it (menus.js): select it and the panel has its settings; a change
 * builds it again in its place, one undo step each. A new one is a draft with its picture until it is put into the model,
 * beside what is there or where a selection was (a BIM door, a drawn counter; that one is hidden, in the same undo step).
 *
 *   open(product?) · pick(product) · set({ design, values, size }) · module(o) · put(o) · fromSelection(o) · take(iid) ·
 *   state() · listAll() · production() · save(what)        (ai.js drives these)
 */
import { dravo } from '../../kernel.js';
import { iconEl } from '../../../dravo-core.js';
import { hideSel } from '../../../model.js';
import * as S from '../../shape-read.js';
import { productGlb } from './convert.js';
import { PRODUCTS, atMatrix, besideMatrix, catalog, keptMatrix, productOf, readRecord, recordText, writeRecord } from './menus.js';
import { registerFactoryAi } from './ai.js';

export const FACTORY_NAME = 'Dravo Factory';
const ENGINE = '/api/factory/engine/engine.js';
const WHY = {
  'not-set': 'Dravo Factory qoşulmayıb: .env-də DRAVO_FACTORY_DIR (3DGEN-Factory qovluğu) verin və serveri yenidən başladın.',
  'not-a-studio': 'DRAVO_FACTORY_DIR-dəki qovluqda 3DGEN-Factory tapılmadı.',
  'no-node-modules': 'Dravo Factory-nin paketləri qurulmayıb: həmin qovluqda bir dəfə "npm install" işlədin.',
};
const money = (v, currency = 'AZN') => `${Math.round(v).toLocaleString('ru-RU')} ${currency}`;
const addonOf = (product) => (product === 'kitchen' ? 'kitchen' : 'factory');
const ADDONS = ['factory', 'kitchen'];

function activateFactory(api) {
  const mc = api.mc, view = mc.view, model = () => mc.model;
  const usable = (product) => dravo.addons.usable(addonOf(product));
  const shown = () => PRODUCTS.filter((p) => usable(p.id));

  // ---- the engine: loaded when it is first needed ----
  let E = null, C = null, loading = null;
  function engine() {
    loading ||= (async () => {
      const wait = api.busy('Dravo Factory yüklənir…', { delay: 250 });
      try {
        E = await import(ENGINE);
        C = catalog(E);
      } catch (e) {
        loading = null;
        const s = await fetch('/api/dravo/status', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
        throw new Error(WHY[s?.factoryEngine?.missing] || `Dravo Factory başlamadı: ${String(e?.message || e)}`);
      } finally { wait.done(); }
      return C;
    })();
    return loading;
  }
  const ornaments = () => Promise.allSettled([...(E.ORNAMENT_CACHE?.values?.() || [])]);

  // ---- what is in hand: a product of the model (target) or a draft; link: the selection a draft was started from ----
  let rec = null, target = null, link = null, writing = null, again = false, putting = false, passed = null;   // passed: the selected product left for a new draft
  /** The product a path points at or into: { path, iid, inst, rec, text }, or null. */
  function at(path) {
    for (let n = path.length; n > 0; n--) {
      const up = path.slice(0, n - 1), iid = path[n - 1], inst = model().context(up)?.def.insts.get(iid), text = inst && recordText(inst.userText);
      const r = text && readRecord(inst.userText);
      if (r && usable(r.product)) return { path: up, iid, inst, rec: r, text };
    }
    return null;
  }
  function selected() {
    const h = mc.host, one = h.sel.length === 1 && h.sel[0].t === 'i' ? [...h.path, h.sel[0].id] : h.path;
    try { return at([...one]); } catch { return null; }
  }
  const held = () => { if (!target) return null; const x = at([...target.path, target.iid]); return x && x.iid === target.iid ? x : null; };
  const hold = (x) => { target = { path: x.path, iid: x.iid, text: x.text }; rec = C ? C.read(x.rec) : x.rec; link = null; };
  /** The model or the selection changed: what the panel shows follows, unless a change of its own is on its way in. */
  function follow() {
    if (writing) return;
    const s = selected();
    if (!s) passed = null;
    if (s && s.iid !== passed) { if (!target || s.iid !== target.iid || s.text !== target.text) hold(s); } else if (target) { const h = held(); if (!h) target = null; else if (h.text !== target.text) hold(h); }
    paint();
  }

  // ---- into the model ----
  async function make(r) {
    await engine();
    const root = C.build(r), { title } = C.about(r);
    try { return { title, ...(await productGlb(root, { ready: ornaments, names: C.names(r), name: title })) }; } finally { E.disposeObjectTree(root); }
  }
  /** The product in the model made again as `rec` says; changes that come while it is made go in together after it. */
  function rewrite() {
    if (writing) { again = true; return writing; }
    writing = (async () => {
      paint();
      try {
        do {
          again = false;
          const now = rec, made = await make(now), was = held();
          if (!was) throw new Error('Məhsul artıq modeldə yoxdur');
          const old = C.about(was.rec).title, list = writeRecord(was.inst.userText, now);
          await dravo.scene.insertGlb(made.bytes, {
            name: made.title, paints: made.paints, editable: false, fit: false, over: { path: was.path, iid: was.iid }, matrix: (m, d, bb, inst) => keptMatrix(inst.m, was.rec, now),
            during: (m, d, iid, inst) => { m.setUserText(m.context(was.path).def, iid, list); if (inst.name === old) inst.name = made.title; },
          });
          target.text = recordText(list);
        } while (again);
      } catch (e) {
        const h = held();   // what the model has, not what could not be made
        if (h) hold(h);
        throw e;
      } finally { writing = null; again = false; follow(); }
    })();
    return writing;
  }
  /** Any change of the product in hand: a draft is only drawn again, one in the model is made again. */
  async function change(next) {
    rec = next;
    paint();
    if (target) await rewrite();
  }
  /** The draft into the model (or one more of what is in hand). where: 'same' (the selection it came from), 'beside', or { position, rotation }. */
  async function put(where = link ? 'same' : 'beside') {
    await engine();
    if (!rec) throw new Error('Əvvəl məhsul seçin');
    if (putting) throw new Error('Məhsul hələ modelə qoyulur');
    putting = true;
    paint();
    try {
      const now = rec, L = where === 'same' ? link : null, made = await make(now), src = L && model().context(L.source.path), list = writeRecord([], now);
      const boxOf = (m, d) => m.defBBox(d.def);
      if (mc.host.path.length) mc.host.path = [];   // it goes in at the top of the model, and is selected there
      const x = await dravo.scene.insertGlb(made.bytes, {
        name: made.title, paints: made.paints, editable: false, select: true, fit: !L, touched: src ? [src.def.id] : [],
        matrix: (m, d, bb) => (L ? (now.product === 'kitchen' && L.kitchen ? S.kitchenMatrix(L.kitchen.place, now.params.room.width, now.params.room.depth, L.z) : S.fitMatrix(boxOf(m, d), L.target))
          : where?.position ? atMatrix(where.position, where.rotation, boxOf(m, d)) : besideMatrix(bb, boxOf(m, d))),
        during: (m, d, iid, inst) => {
          m.setUserText(m.root, iid, list);
          inst.ifcClass = productOf(now.product).ifc;
          const def = src && m.context(L.source.path)?.def;
          if (def) hideSel(def, S.withOutline(def, L.source.sel), true);
        },
      });
      target = { path: [], iid: x.iid, text: recordText(list) };
      link = null;
      paint();
      return { iid: x.iid, title: made.title, triangles: made.triangles, groups: made.groups, hidden: !!src };
    } finally { putting = false; paint(); }
  }

  // ---- what to make ----
  /** A new draft; from a selection it takes that size. */
  async function pick(product) {
    await engine();
    if (!usable(product)) throw new Error(`${productOf(product)?.label || product}: addon söndürülüb`);
    let next = C.start(product);
    if (link) next = sized(next);
    target = null;
    passed = selected()?.iid ?? null;
    rec = next;
    paint();
    return rec;
  }
  function sized(r) {
    const t = link.target;
    if (r.product === 'kitchen') {
      if (!link.kitchen) return r;
      const p = r.params, k = link.kitchen.project;
      return C.read({ ...r, params: { ...p, ...k, room: { ...p.room, ...k.room }, dims: { ...p.dims, ...k.dims }, island: { ...p.island, ...k.island } } });
    }
    return r.product === 'furniture' ? r : C.resize(r, r.product === 'stairs' ? { width: t.thick, height: t.height } : { width: t.width, height: t.height, thick: r.product === 'door' || r.product === 'window' ? t.thick : 0 }).rec;
  }
  /** What is selected (a BIM element, a drawn shape, a group), read as a size and a place. */
  function readShape() {
    const h = mc.host, r = S.readSelection(model(), h.path, h.sel.filter((x) => ['f', 'e', 'i'].includes(x.t)));
    if (!r || selected()) return null;
    const fp = S.footprint(r.tops, r.bbox);
    return { source: r.source, target: S.elementTarget(r.bbox), z: r.bbox.min[2], guess: S.productOf(r.names), kitchen: fp && S.kitchenFromShape(fp, r.bbox.max[2] - r.bbox.min[2]), label: r.names[0] || 'Seçilmiş forma' };
  }
  /** A draft at the size and the place of the selection. Without a product: its name says it (a door), or the person picks a tile. */
  async function fromSelection({ product } = {}) {
    const l = readShape();
    if (!l) throw new Error('Ölçüsü olan bir şey seçin: BİM elementi, çəkilmiş forma və ya qrup.');
    const p = product || l.guess;
    if (p === 'kitchen' && !l.kitchen) throw new Error('Bu forma mətbəxə uyğun deyil: yuxarıdan baxanda I, L və ya U formalı tezgah (və ya otaq düzbucaqlısı) çəkin.');
    await engine();
    link = l;
    target = null;
    if (p) await pick(p); else { rec = null; paint(); }
    return { product: p || null, target: l.target, kitchen: !!l.kitchen };
  }
  /** A product of the model by its placement id, in hand and selected. */
  async function take(iid) {
    await engine();
    passed = null;
    if (iid != null) {
      const inst = model().root.insts.get(iid), r = inst && readRecord(inst.userText);
      if (!r) throw new Error(`"${iid}" is not a Dravo Factory product at the top of the model (factory_state lists them)`);
      hold({ path: [], iid, rec: r, text: recordText(inst.userText) });
      dravo.scene.selection.set([{ t: 'i', id: iid }]);
    } else { const s = selected(); if (s) hold(s); }
    paint();
    return rec;
  }
  async function set({ design, values, size } = {}) {
    await engine();
    if (!rec) throw new Error('Əvvəl məhsul seçin');
    let next = rec, done = [], errors = [];
    if (design) { next = C.design(next, design); done.push('design'); }
    if (values && Object.keys(values).length) { const r = C.set(next, values); next = r.rec; done.push(...r.set); errors.push(...r.errors); }
    if (size) { const r = C.resize(next, size); next = r.rec; done.push(...r.set); errors.push(...r.errors); }   // last: a number of leaves brings its own width
    if (done.length) await change(next);
    return { set: done, errors };
  }
  /** One change of a kitchen's cabinets, or several in order (one rebuild). */
  async function module(o) { await engine(); if (!rec) throw new Error('Əvvəl mətbəxi seçin'); await change([].concat(o).reduce((r, x) => C.module(r, x), rec)); return C.modulesOf(rec); }

  // ---- the lists of the workshop ----
  /** Every product standing in the model, the same ones together: [{ rec, text, count, ids }]. */
  function listAll() {
    const out = new Map();
    const walk = (def, depth) => {
      for (const [iid, inst] of def?.insts || []) {
        if (inst.hidden) continue;
        const r = readRecord(inst.userText), text = r && recordText(inst.userText);
        if (!r) { if (depth < 32) walk(model().defs.get(inst.def), depth + 1); continue; }
        if (!usable(r.product)) continue;
        if (!out.has(text)) out.set(text, { rec: r, text, count: 0, ids: [] });
        const x = out.get(text);
        x.count++;
        if (!depth) x.ids.push(iid);
      }
    };
    walk(model().root, 0);
    return [...out.values()];
  }
  const cols = (o) => Object.entries(o).map(([id, label]) => ({ id, label }));
  const PART_COLS = { name: 'Hissə', material: 'Material', length: 'L, mm', width: 'W, mm', thickness: 'T, mm', count: 'Say', note: 'Qeyd' };
  async function productionReport() {
    await engine();
    if (!rec) throw new Error('Əvvəl məhsulu seçin');
    const a = C.about(rec), q = C.list(rec);
    if (!q) throw new Error(`${a.label}: bu məhsulun istehsal siyahısı yoxdur (qapı, pəncərə, vitraj, pilləkən və mətbəxin var).`);
    const p = q.price;
    return { title: `İstehsal siyahısı: ${a.title}`, subtitle: a.size, sections: [
      { title: 'Hissələr', table: { columns: cols(PART_COLS), rows: q.parts } },
      { title: 'Furnitura', table: { columns: cols({ name: 'Ad', spec: 'Göstərici', count: 'Say' }), rows: q.hardware } },
      { title: 'Qiymət', text: [p.example ? 'Nümunə qiymətlər: real qiymət cədvəli hələ verilməyib.' : '', ...q.warnings].filter(Boolean).join(' '), table: { columns: cols({ k: 'Maddə', v: 'Məbləğ' }), rows: [
        ['Material', p.material + p.consumable + p.waste], ['Furnitura və cihazlar', p.hardware], ['İşçilik', p.labour], ['Maya dəyəri', p.cost], ['Satış qiyməti', p.price]].map(([k, v]) => ({ k, v: money(v, p.currency) })) } },
    ] };
  }
  async function listReport() {
    await engine();
    const all = listAll();
    if (!all.length) throw new Error('Modeldə Dravo Factory məhsulu yoxdur.');
    let sum = 0, currency = 'AZN', example = false;
    const rows = all.map(({ rec: r, count }) => {
      const a = C.about(r), q = C.production(r), one = q?.price.totals.price;
      if (q) { sum += one * count; currency = q.price.currency; example ||= q.price.example; }
      return { product: a.label, name: a.design || a.title, size: a.size, count, one: q ? money(one, currency) : '', all: q ? money(one * count, currency) : '' };
    });
    return { title: 'Məmulat cədvəli', subtitle: new Date().toLocaleDateString('az'), sections: [{ title: 'Modeldəki məhsullar', text: example ? 'Qiymətlər nümunədir.' : '',
      table: { columns: cols({ product: 'Məhsul', name: 'Dizayn', size: 'Ölçü', count: 'Say', one: 'Biri', all: 'Cəmi' }), rows }, total: `Cəmi: ${rows.reduce((n, r) => n + r.count, 0)} ədəd · ${money(sum, currency)}` }] };
  }
  const stamp = () => new Date().toISOString().slice(0, 10);
  /** The workshop's PDF (cut list and drawings): of the product in hand, or of every one in the model. */
  async function workshopPdf({ all = false, prices = false } = {}) {
    await engine();
    const list = (all ? listAll() : rec ? [{ rec, count: 1 }] : []).filter((x) => C.producible(x.rec));
    if (!list.length) throw new Error('İstehsal vərəqi olan məhsul yoxdur (qapı, pəncərə, vitraj, pilləkən, mətbəx).');
    const data = await E.productPdf(list.map(({ rec: r, count }) => ({ plugin: r.product, params: r.params, context: { wallThickness: r.wall / 1000 }, qty: count })), { lang: 'az', showPrices: prices });
    return { data, name: `dravo-factory-${all ? 'model' : rec.product}-${stamp()}.pdf`, type: 'application/pdf' };
  }
  async function save(what) {
    if (what === 'csv') return dravo.report.save('factory-production', { as: 'csv' });
    const f = await workshopPdf({ all: what === 'all', prices: what === 'prices' });
    await dravo.report.download(f.data, f.name, f.type);
    return f.name;
  }

  // ---- pictures of the ready designs, made one after another when they come into sight and kept while the page is open ----
  const pictures = new Map(), wanted = new Map();
  let drawing = false;
  /** Only the thing: the empty room round it cut away. */
  async function cropped(url) {
    if (!url) return null;
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    c.width = img.width; c.height = img.height;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
    for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (d[(y * c.width + x) * 4 + 3] > 12) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 <= x0 || y1 <= y0) return null;
    const cut = g.getImageData(x0, y0, x1 - x0 + 2, y1 - y0 + 2);
    c.width = cut.width; c.height = cut.height;
    g.putImageData(cut, 0, 0);
    return c.toDataURL('image/png');
  }
  async function picture(r) {
    if (r.product === 'classic') { E.disposeObjectTree(C.build(r)); await ornaments(); }   // its ornaments arrive after the first build
    const turned = { furniture: 1, kitchen: 1, stairs: 1 }[r.product];   // seen from a little above, on its corner; a door or a window nearly from the front
    return cropped(await E.productPicture(() => { const g = C.build(r); g.rotation.set(turned ? 0.32 : 0, turned ? -0.6 : -0.12, 0); return g; }, {}, {}));
  }
  async function draw() {
    if (drawing) return;
    drawing = true;
    try {
      while (wanted.size && !panel.hidden) {
        const [key, r] = wanted.entries().next().value;
        wanted.delete(key);
        if (!pictures.has(key)) pictures.set(key, await picture(r()).catch(() => null));
        for (const i of panel.querySelectorAll('[data-pic]')) if (i.dataset.pic === key) show1(i, key);
        await new Promise((f) => setTimeout(f, 30));   // the page breathes between two
      }
    } finally { drawing = false; }
  }
  const show1 = (i, key) => { const u = pictures.get(key); i.classList.toggle('is-none', u === null); if (u) i.style.backgroundImage = `url(${u})`; };
  const ask = (key, r) => { if (pictures.has(key)) return; wanted.set(key, r); draw(); };
  const sight = new IntersectionObserver((list) => { for (const x of list) if (x.isIntersecting) { sight.unobserve(x.target); x.target.ask?.(); } }, { rootMargin: '80px' });
  function thumb(key, r, cls = 'dv-fc-pic') {
    const i = el('i', cls);
    i.dataset.pic = key;
    if (pictures.has(key)) show1(i, key); else { i.ask = () => ask(key, r); sight.observe(i); }
    return i;
  }

  // ---- the panel ----
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  const row = (cls, ...kids) => { const r = el('div', cls); r.append(...kids.filter(Boolean)); return r; };
  const btn = (act, { v, ico, label, title, cls = '', on, off } = {}) => {
    const b = el('button', cls);
    b.type = 'button';
    b.dataset.act = act;
    if (v != null) b.dataset.v = v;
    b.title = title || label || '';
    if (!label) b.setAttribute('aria-label', title || act);
    if (on != null) { b.classList.toggle('is-on', !!on); b.setAttribute('aria-pressed', String(!!on)); }
    b.disabled = !!off;
    if (ico) b.append(iconEl(ico));
    if (label) b.append(el('span', '', label));
    return b;
  };
  const panel = el('section', 'dv-fc');
  panel.dataset.addon = 'factory';
  panel.hidden = true;
  panel.setAttribute('aria-label', FACTORY_NAME);
  document.body.appendChild(panel);
  api.onStop(() => { sight.disconnect(); wanted.clear(); panel.remove(); });

  const open1 = new Map(), group = new Map();   // the parts open and the family shown, per product
  let run1 = 'back', dragging = false, failed = '', timer = 0, seen = '';
  const paint = () => { clearTimeout(timer); timer = setTimeout(fill, 30); };

  const select = (k, list, now, label) => {
    const s = el('select');
    s.dataset.k = k;
    s.setAttribute('aria-label', label);
    for (const [v, t] of list) { const o = el('option', '', t); o.value = v; s.append(o); }
    s.value = now;
    return s;
  };
  function slider(c) {
    const l = el('div', 'dv-fc-range'), n = el('input'), i = el('input'), dec = Math.max(0, Math.ceil(-Math.log10(c.step * c.scale) - 1e-9)), show = (v) => String(+(v * c.scale).toFixed(Math.min(3, dec)));
    Object.assign(n, { type: 'number', min: show(c.min), max: show(c.max), step: 'any' });
    n.value = show(c.value);
    n.dataset.num = c.path;
    n.dataset.scale = c.scale;
    n.setAttribute('aria-label', c.label);
    Object.assign(i, { type: 'range', min: c.min, max: c.max, step: c.step });
    i.value = c.value;
    i.dataset.path = c.path;
    i.setAttribute('aria-label', c.label);
    i.show = (v) => { n.value = show(v); };
    l.append(row('dv-fc-rl', el('span', '', c.label), row('dv-fc-num', n, c.unit && el('em', '', c.unit))), i);
    return l;
  }
  function choice(c) {
    const now = String(c.value), n = c.options.length, longest = Math.max(...c.options.map((o) => o.label.length)), per = n <= 2 ? n : Math.min(c.columns || 3, n), long = longest > (per >= 4 ? 8 : per === 3 ? 12 : 20);
    if (n > 6 || (long && n > 4)) return row('dv-fc-line', el('span', '', c.label), select(`opt:${c.path}`, c.options.map((o) => [String(o.value), o.label]), now, c.label));
    const g = row('dv-fc-grid', ...c.options.map((o) => btn('opt', { v: `${c.path}=${o.value}`, label: o.label, title: o.hint || o.label, on: String(o.value) === now })));
    g.style.gridTemplateColumns = `repeat(${long ? 2 : per}, minmax(0, 1fr))`;
    return row('dv-fc-field', el('span', 'dv-fc-l', c.label), g);
  }
  function dots(c) {
    const d = el('details', 'dv-fc-sw'), k = `sw:${c.path}`, s = el('summary'), groups = c.groups(), now = groups.flatMap((g) => g.items).find((x) => x.id === c.value);
    d.open = open1.get(k) || false;
    s.append(el('span', '', c.label), el('b', '', c.name || ''), chip(now));
    d.append(s);
    const inside = () => {
      if (d.childElementCount > 1) return;
      if (c.inherit) d.append(row('dv-fc-grid is-one', btn('mat', { v: `${c.path}=`, label: c.inherit, on: c.value == null })));
      for (const g of groups) {
        if (g.label) d.append(el('span', 'dv-fc-l', g.label));
        d.append(row('dv-fc-dots', ...g.items.map((x) => { const b = btn('mat', { v: `${c.path}=${x.id}`, title: x.name, on: x.id === c.value }); b.append(chip(x)); return b; })));
      }
    };
    if (d.open) inside();
    d.addEventListener('toggle', () => { open1.set(k, d.open); if (d.open) inside(); });
    return d;
  }
  function chip(x) { const i = el('i', 'dv-fc-chip'); i.style.backgroundColor = x?.color || 'transparent'; if (x?.image) i.style.backgroundImage = `url(${x.image})`; if (!x) i.classList.add('is-none'); return i; }
  function gallery() {
    const d = C.designs(rec), P = rec.product, now = d.items.find((x) => x.id === d.now), all = P !== 'furniture';
    const g = d.groups.length ? group.get(P) ?? (all ? '' : now?.group ?? d.groups[0].id) : '';
    const wide = P === 'furniture' || P === 'kitchen' || P === 'stairs' || P === 'classic' || P === 'facade';
    return row('dv-fc-field', d.groups.length && select('group', [...(all ? [['', 'Hamısı']] : []), ...d.groups.map((x) => [x.id, x.label])], g, 'Kateqoriya'),
      row(`dv-fc-shelf${wide ? ' is-wide' : ''}`, ...d.items.filter((x) => !g || x.group === g).map((x) => { const b = btn('design', { v: x.id, title: x.hint ? `${x.label}: ${x.hint}` : x.label, on: x.id === d.now }); b.append(thumb(`${P}:${x.id}`, () => C.design(C.start(P), x.id)), el('span', '', x.label)); return b; })));
  }
  function cabinets() {
    const runs = C.modulesOf(rec);
    if (!runs.some((r) => r.run === run1)) run1 = 'back';
    const r = runs.find((x) => x.run === run1);
    return row('dv-fc-field', row('dv-fc-seg', ...runs.map((x) => btn('run', { v: x.run, label: x.label, on: x.run === run1 }))),
      row('dv-fc-mods', ...r.items.map((m, i) => row('dv-fc-mod', select(`type:${m.id}`, C.moduleTypes(run1).map((t) => [t.type, t.label]), m.type, 'Şkafın növü'),
        select(`width:${m.id}`, [...new Set([...(m.widths || []), m.w])].sort((a, b) => a - b).map((w) => [String(w), `${Math.round(w * 1000)}`]), String(m.w), 'Eni, mm'),
        btn('move', { v: `${m.id}:-1`, ico: 'ti-chevron-up', title: 'Əvvələ', off: !i }), btn('move', { v: `${m.id}:1`, ico: 'ti-chevron-down', title: 'Sonraya', off: i === r.items.length - 1 }), btn('remove', { v: m.id, ico: 'ti-x', title: 'Sil', off: r.items.length < 2 })))),
      select('add', [['', '+ Şkaf əlavə et'], ...C.moduleTypes(run1).map((t) => [t.type, t.label])], '', 'Şkaf əlavə et'));
  }
  const CONTROL = { slider, options: choice, swatches: dots, designs: gallery, modules: cabinets,
    toggle(c) { const l = el('label', 'dv-fc-chk'), i = el('input'); i.type = 'checkbox'; i.checked = c.value; i.dataset.path = c.path; l.append(el('span', '', c.label), i); return l; } };
  function part(s, first) {
    const d = el('details', 'dv-fc-part'), k = `${rec.product}/${s.id}`, sum = el('summary');
    sum.append(el('b', '', s.label), el('span', '', s.summary));
    d.append(sum);
    d.open = open1.get(k) ?? first;
    const inside = () => { if (d.childElementCount < 2) d.append(row('dv-fc-in', ...s.controls.map((c) => CONTROL[c.type](c)))); };
    if (d.open) inside();
    d.addEventListener('toggle', () => { open1.set(k, d.open); if (d.open) inside(); });
    return d;
  }
  const mark = (x) => { const d = x?.dataset; return d ? [d.act, d.v, d.k, d.path, d.num].join('|') : ''; };
  function fill() {
    if (panel.hidden || dragging) return;
    const shape = mc.host.sel.length && !selected() ? 1 : 0, k = JSON.stringify([rec, target?.iid, !!link, link?.target, !!C, failed, run1, [...group], shape, shown().length, !!writing, putting]);
    if (k === seen) return;
    seen = k;
    const focus = panel.contains(document.activeElement) ? mark(document.activeElement) : '', y = panel.querySelector('.dv-fc-body')?.scrollTop || 0;
    const body = el('div', 'dv-fc-body'), foot = el('footer', 'dv-fc-foot'), about = C && rec ? C.about(rec) : null;
    const tiles = row('dv-fc-tiles', ...shown().map((p) => btn('pick', { v: p.id, ico: p.icon, label: p.label, title: link ? `${p.label}: seçimin yerinə və ölçüsünə` : `Yeni: ${p.label}`, on: rec?.product === p.id })),
      btn('shape', { ico: 'ti-pointer', label: 'Seçimdən', title: 'Seçilmiş BİM elementinin, çəkilmiş formanın və ya qrupun yerinə və ölçüsünə məhsul', on: !!link, off: !shape && !link }));
    body.append(tiles);
    if (link) { const t = link.target; body.append(row('dv-fc-link', iconEl('ti-pointer'), el('span', '', `${rec ? '' : 'Məhsulu seçin. '}${link.label}: ${Math.round(t.width * 1000)} × ${Math.round(t.height * 1000)} mm`), btn('unlink', { ico: 'ti-x', title: 'Seçimi burax' }))); }
    if (failed) body.append(row('dv-fc-note', el('span', '', failed), btn('retry', { label: 'Yenidən yoxla' })));
    else if (!C) body.append(row('dv-fc-note', el('span', '', 'Yüklənir…')));
    else if (!rec) { if (!link) body.append(row('dv-fc-note', el('span', '', 'Məhsul seçin, ya da modeldə Dravo Factory məhsuluna klikləyin.'))); } else {
      if (!target) { const key = `now:${JSON.stringify(rec)}`; for (const x of pictures.keys()) if (x.startsWith('now:') && x !== key) pictures.delete(x); body.append(row('dv-fc-hero', thumb(key, () => rec, 'dv-fc-pic is-hero'))); }
      C.menus(rec).forEach((s, i) => body.append(part(s, i === 0)));
      const q = C.producible(rec) ? C.production(rec) : null;
      foot.append(row('dv-fc-sum', row('dv-fc-what', el('b', '', about.title), el('span', '', about.size)), q && row('dv-fc-price', el('b', '', money(q.price.totals.price, q.price.currency)), q.price.example && el('span', '', 'nümunə qiymət'))),
        row('dv-fc-acts', target ? btn('put', { ico: 'ti-plus', label: 'Bir ədəd də', title: 'Eyni məhsuldan birini də modelin yanına qoy' }) : btn('put', { ico: 'ti-check', label: link ? 'Yerinə qoy' : 'Modelə qoy', cls: 'is-primary', title: link ? 'Seçimin yerinə (o gizlənir; Ctrl+Z ikisini də qaytarır)' : 'Modelin yanına' }),
          q && btn('pdf', { ico: 'ti-file-type-pdf', label: 'PDF', title: 'Sex vərəqi: kəsim siyahısı və çertyojlar' }), q && btn('csv', { ico: 'ti-file-spreadsheet', label: 'CSV', title: 'Hissələr, furnitura və qiymət cədvəli' })));
    }
    panel.replaceChildren(row('dv-fc-head', row('dv-fc-title', iconEl('ti-hammer'), el('b', '', FACTORY_NAME)), el('span', 'dv-fc-sub', writing ? 'yenilənir…' : putting ? 'modelə qoyulur…' : target ? 'modeldəki məhsul' : rec ? 'yeni məhsul' : ''), btn('close', { title: 'Bağla', cls: 'dv-fc-x', ico: 'close' })), ...(writing || putting ? [el('div', 'dv-fc-bar')] : []), body, ...(foot.childElementCount ? [foot] : []));
    body.scrollTop = y;
    if (focus) [...panel.querySelectorAll('button, input, select')].find((x) => mark(x) === focus)?.focus({ preventScroll: true });
  }

  const run = async (fn) => { try { await fn(); } catch (e) { api.notify(String(e?.message || e), { kind: 'warn', ms: 7000 }); seen = ''; paint(); } };
  const cut = (v) => { const i = v.indexOf('='); return [v.slice(0, i), v.slice(i + 1)]; };
  const setOne = (path, value) => set({ values: { [path]: value } });
  const ACT = {
    close: () => show(false), pick: (v) => pick(v), shape: () => (link && !mc.host.sel.length ? null : fromSelection()), unlink: () => { link = null; paint(); }, retry: () => show(true),
    design: (v) => set({ design: v }), opt: (v) => setOne(...cut(v)), mat: (v) => { const [p, id] = cut(v); return setOne(p, id || null); }, run: (v) => { run1 = v; paint(); },
    move: (v) => { const [id, by] = v.split(':'); return module({ action: 'move', id, by: Number(by) }); }, remove: (id) => module({ action: 'remove', id }), put: () => put(), pdf: () => save('pdf'), csv: () => save('csv'),
  };
  panel.addEventListener('click', (e) => { const b = e.target.closest('button[data-act]'); if (b && !b.disabled) run(() => ACT[b.dataset.act](b.dataset.v)); });
  panel.addEventListener('input', (e) => { if (e.target.type === 'range') { dragging = true; e.target.show?.(Number(e.target.value)); } });
  panel.addEventListener('change', (e) => {
    const t = e.target, { path, num, k } = t.dataset;
    dragging = false;
    if (num) return void run(() => (t.value === '' ? (seen = '', paint()) : setOne(num, Number(t.value) / Number(t.dataset.scale))));
    if (path) return void run(() => setOne(path, t.type === 'checkbox' ? t.checked : Number(t.value)));
    if (k === 'group') { group.set(rec.product, t.value); return void paint(); }
    if (k === 'add') return void (t.value && run(() => module({ action: 'add', run: run1, type: t.value })));
    if (k?.startsWith('opt:')) return void run(() => setOne(k.slice(4), t.value));
    if (k?.startsWith('type:')) return void run(() => module({ action: 'set', id: k.slice(5), type: t.value }));
    if (k?.startsWith('width:')) run(() => module({ action: 'set', id: k.slice(6), width: Number(t.value) }));
  });
  async function show(on = true) {
    panel.hidden = !on;
    toggle.classList.toggle('is-on', on);
    seen = '';
    dragging = false;
    if (!on) return;
    failed = '';
    fill();
    try { await engine(); if (rec) rec = C.read(rec); follow(); draw(); } catch (e) { failed = String(e?.message || e); paint(); }
  }

  // ---- in Dravo ----
  async function open(product) {
    dravo.panels.open('factory');
    if (product) await pick(product);
  }
  const toggle = el('button', 'sg-bvs-btn sg-bvs-bim');
  toggle.type = 'button';
  toggle.dataset.addon = 'factory';
  toggle.title = `${FACTORY_NAME}: qapı, pəncərə, vitraj, fasad, pilləkən, mebel və mətbəx`;
  toggle.append(iconEl('factory'), el('span', '', 'Factory'));
  toggle.addEventListener('click', () => (panel.hidden ? open() : show(false)));

  const isSet = (async () => {
    const s = await fetch('/api/dravo/status', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
    if (!s?.factoryEngine?.set) return false;
    const V = api.use('viewbar');
    if (V) api.onStop(V.add(toggle, { order: 91 }));
    api.onStop(dravo.panels.register({ id: 'factory', label: 'Factory', icon: 'factory', addon: ADDONS, el: panel, open: () => show(true), close: () => show(false) }));
    const fromSel = { id: 'from-selection', icon: 'ti-pointer', run: async () => { dravo.panels.open('factory'); await fromSelection(); } };
    const openCmd = { id: 'open', label: 'Aç', icon: 'factory', title: `${FACTORY_NAME} panelini aç`, run: () => open() };
    api.addon({ id: 'factory', title: FACTORY_NAME, icon: 'factory', version: '2.0.0', workModes: ['furniture'], description: 'Qapı, pəncərə, vitraj, klassik fasad, pilləkən və mebel, modelin öz səhnəsində: istehsal siyahısı, çertyoj və qiymət ilə.', commands: [
      openCmd, ...PRODUCTS.filter((p) => p.id !== 'kitchen').map((p) => ({ id: `new-${p.id}`, label: p.label, icon: p.icon, title: `Yeni: ${p.label}`, run: () => open(p.id) })),
      { ...fromSel, label: 'Seçimdən düzəlt', title: 'Seçilmiş elementin yerinə və ölçüsünə məhsul' },
      { id: 'workshop', label: 'Sex vərəqləri', icon: 'ti-file-type-pdf', title: 'Modeldəki bütün məhsulların kəsim siyahısı və çertyojları (PDF)', run: () => save('all') }] });
    api.addon({ id: 'kitchen', title: 'Dravo Kitchen', icon: 'kitchen', version: '2.0.0', workModes: ['furniture'], description: 'Mətbəx, modelin öz səhnəsində: üslub, plan, modullar, cihazlar, istehsal siyahısı və qiymət.', commands: [
      { id: 'open', label: 'Yeni mətbəx', icon: 'kitchen', title: 'Dravo Factory panelində yeni mətbəx', run: () => open('kitchen') },
      { ...fromSel, label: 'Eskizdən mətbəx', title: 'Çəkilmiş I, L və ya U formasından mətbəx', run: async () => { dravo.panels.open('factory'); await fromSelection({ product: 'kitchen' }); } }] });
    api.onStop(dravo.report.register({ id: 'factory-production', title: 'İstehsal siyahısı (Dravo Factory)', addon: ADDONS, icon: 'ti-list-check', build: () => productionReport() }));
    api.onStop(dravo.report.register({ id: 'factory-list', title: 'Məmulat cədvəli (Dravo Factory)', addon: ADDONS, icon: 'ti-table', build: () => listReport() }));
    api.onStop(dravo.io.exporter({ id: 'factory-workshop', label: 'Sex vərəqləri (PDF, Dravo Factory)', ext: 'pdf', addon: ADDONS, icon: 'ti-file-type-pdf', run: () => workshopPdf({ all: !!listAll().length }) }));
    api.onStop(api.menu.context((sel) => {
      if (!sel.some((x) => ['f', 'e', 'i'].includes(x.t))) return [];
      const go = (fn) => () => run(async () => { dravo.panels.open('factory'); await fn(); }), mine = selected();
      if (mine) return [{ k: 'dravo-factory', icon: 'bi-sliders', label: `Dravo Factory: ${productOf(mine.rec.product).label} parametrləri`, run: go(() => take()) }];
      let l = null;
      try { l = readShape(); } catch { /* nothing with a size */ }
      if (!l) return [];
      const p = l.guess && usable(l.guess) ? l.guess : null;
      return [usable('door') && { k: 'dravo-factory', icon: 'bi-hammer', label: p ? `Dravo Factory-də düzəlt: ${productOf(p).label}` : 'Dravo Factory-də düzəlt…', run: go(() => fromSelection({ product: p })) },
        !p && l.kitchen && usable('kitchen') && { k: 'dravo-kitchen', icon: 'bi-egg-fried', label: 'Dravo Kitchen: mətbəxə çevir', run: go(() => fromSelection({ product: 'kitchen' })) }].filter(Boolean);
    }));
    registerFactoryAi(api, face);
    return true;
  })();
  for (const ev of ['selection.changed', 'model.changed', 'project.fresh', 'addon.changed']) api.onStop(api.bus.on(ev, () => { if (rec && !target && !usable(rec.product)) rec = null; if (!panel.hidden) follow(); }));

  const face = {
    open, pick, set, module, put, fromSelection, take, listAll, save, available: () => isSet, engine, catalog: () => C, productionReport, listReport, workshopPdf, usable,
    held: () => (rec ? { rec, iid: target?.iid ?? null, link } : null), sync: follow,
  };
  api.onStop(() => clearTimeout(timer));
  return face;
}

if (typeof document !== 'undefined') dravo.feature({ id: 'factory', requires: ['core', 'viewbar'], activate: (api) => api.provide(activateFactory(api)) });
