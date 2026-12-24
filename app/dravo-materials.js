/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo-materials.js — the feature 'materials': the right panel's Material tab, in every screen mode.
 *   on top       the material in hand: how it looks at its size and direction, its name, and its editor (size of a piece, angle, colours, where the pattern starts)
 *   Kitabxana    the library by category (render/materials.js), searched by name in the page language or in English
 *   Modeldə      what the model wears now, most used first, and the file's own materials
 *   Rənglər      the core's palettes and "My colors" (paint-lights-ui.js keeps them; they only stand here)
 * A press on a swatch paints the selection, or takes the Paint tool with it. An edit goes to the selected faces and groups; with nothing
 * selected, to everything that wears the material or only to what is painted next (the switch under the editor says which). One undo step each.
 * A material's own angle, size and colours live in the paint itself (render/materials.js variantId), so files, undo and every renderer keep them.
 * The logic is dravo/materials.js (no DOM); pictures are drawn in a worker (render/tex-async.js), only for what is in sight.
 */
import { dravo } from './dravo/kernel.js';
import { button, el, openMenu, segmented } from './dravo/ui.js';
import { isColor, isImagePaint, isMaterialPaint, imageId, paintHex } from './model.js';
import { CATEGORIES, MATERIALS, documentMaterials, lookOf, material, onMaterialsChanged, secondKey, variantOf } from './render/materials.js';
import { textureAsync } from './render/tex-async.js';
import { formatLength, parseLength } from './units.js';
import { surfaceAt } from './ws-shading.js';
import { editPaint, editSelection, keepStart, paintSelection, paintUses, replacePaint, selectionPaints, startAt, tileOf, unitOf, wearers } from './dravo/materials.js';

const TABS = ['lib', 'used', 'colors'];

function activate(api) {
  const { mc } = api, { model, host, tools, view } = mc, L = (k, v, fb) => api.t('dravo.mat.' + k, v, fb);
  const panel = document.querySelector('aside.mc-right');
  if (!panel || !host.choosePaint || !host.paintUI) throw new Error('the core has no paint panel');
  const S = { tab: 'lib', cat: 'all', edit: true, ...(api.storage.get('panel', null) || {}), q: '', scope: 'next', replacing: null, ratio: true };
  if (!TABS.includes(S.tab)) S.tab = 'lib';
  if (S.cat !== 'all' && !CATEGORIES.includes(S.cat)) S.cat = 'all';
  const keep = () => api.storage.set('panel', { tab: S.tab, cat: S.cat, edit: S.edit });
  const nameOf = (paint) => (paint ? host.paintName(paint) : L('none'));
  const catName = (c) => api.t('render.matcat.' + c, {}, c);

  // ---- the place: one section of the right panel; the core's Colors and Materials step aside ----
  const box = el('section', 'mc-sec dvm');
  box.dataset.dravoMaterials = '';
  box.setAttribute('aria-label', L('title'));
  const core = ['mc-colors-h', 'mc-mats-h'].map((id) => document.getElementById(id)?.closest('section.mc-sec')).filter(Boolean);
  for (const s of core) s.hidden = true;
  (core[0] || panel.lastElementChild).before(box);
  box.classList.toggle('sg-sec-hidden', panel.querySelector('.sg-panel-tab.is-active')?.dataset.tab !== 'materials');
  const homes = host.paintUI.colors.map((e) => { const mark = document.createComment('dravo'); e.before(mark); return [mark, e]; });
  api.onStop(() => { for (const [mark, e] of homes) mark.replaceWith(e); for (const s of core) s.hidden = false; box.remove(); });

  // ---- pictures: a square of the material, `side` metres of it, as the paint turns and sizes it ----
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const rasters = new Map();   // the material in hand is drawn again at every change: its tile is kept
  const toCanvas = (rgba, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, w * h * 4), w, h), 0, 0); return c; };
  function raster(m, size, first) {   // the bottom row of the tile comes first
    if (m.node) { const n = 128, l = m.layers(n); return l?.base && !l.geo ? Promise.resolve(toCanvas(l.base, n, n)) : Promise.resolve(null); }
    if (!m.tex) return Promise.resolve(null);
    const own = m.base && !m.recolored ? m.base : m.id, key = own + '@' + size;
    if (rasters.has(key)) return rasters.get(key);
    const p = textureAsync(material(own).tex, size, { first }).then((t) => toCanvas(t.albedo, t.w, t.h));
    if (first) { rasters.set(key, p); if (rasters.size > 12) rasters.delete(rasters.keys().next().value); p.catch(() => rasters.delete(key)); }
    return p;
  }
  /** How much of a pattern a square shows, metres: whole tiles while they are small, a legible part of a large one. */
  const sideOf = (paint) => { const m = isMaterialPaint(paint) && material(variantOf(paint.slice(4)).id), t = m && tileOf('mat:' + m.id); return t ? Math.min(Math.min(t.w, t.h), Math.max(1.1, Math.min(t.w, t.h) / 2.4)) : 1; };
  async function draw(canvas, paint, { side = sideOf(paint), first = false } = {}) {
    const g = canvas.getContext('2d'), C = canvas.width, job = canvas.job = {};
    const flat = (hex, m) => {
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = hex; g.fillRect(0, 0, C, C);
      if (m?.glass > 0 || m?.metal > 0.5) {   // glass and bare metal are known by their shine
        const s = g.createLinearGradient(0, 0, C, C), k = m.glass > 0 ? 0.55 : 0.35;
        for (const [at, a] of [[0, 0], [0.34, k * 0.3], [0.42, k], [0.5, k * 0.2], [0.62, k * 0.6], [0.68, 0], [1, 0]]) s.addColorStop(at, `rgba(255,255,255,${a})`);
        g.fillStyle = s; g.fillRect(0, 0, C, C);
      }
    };
    if (isImagePaint(paint)) {
      const im = model.images.get(imageId(paint));
      flat(paintHex(paint));
      if (!im) return;
      const img = new Image();
      img.src = `data:${im.mime};base64,${im.data}`;
      await img.decode().catch(() => {});
      if (canvas.job === job && img.naturalWidth) { const s = Math.min(img.naturalWidth, img.naturalHeight); g.drawImage(img, 0, 0, s, s, 0, 0, C, C); }
      return;
    }
    const m = isMaterialPaint(paint) ? material(paint.slice(4)) : null, tile = tileOf(paint);
    if (!m || !tile) { flat(paint ? paintHex(paint) : '#e8e6e1', m); return; }
    if (!canvas.drawn) flat(m.color, null);
    const at = tileOf('mat:' + (m.base || m.id));   // as made: the sharpness a picture needs does not depend on this paint's size
    const pic = await raster(m, Math.min(384, Math.max(64, Math.ceil((C * at.w) / side / 32) * 32)), first).catch(() => null);
    if (canvas.job !== job) return;
    if (!pic) { flat(m.color, m); return; }
    canvas.drawn = true;
    const k = C / side, p = g.createPattern(pic, 'repeat');
    p.setTransform(new DOMMatrix([tile.w / pic.width, 0, 0, tile.h / pic.height, 0, 0]));
    g.setTransform(1, 0, 0, 1, 0, 0); g.translate(0, C); g.scale(k, -k);   // metres, up is up
    g.rotate(((m.angle || 0) * Math.PI) / 180); g.translate(m.x || 0, m.y || 0);
    g.imageSmoothingQuality = 'high'; g.fillStyle = p;
    const R = side * 3 + tile.w + tile.h;
    g.fillRect(-R, -R, 2 * R, 2 * R);
  }
  const waiting = new Map();
  const sight = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { sight.unobserve(e.target); const paint = waiting.get(e.target); waiting.delete(e.target); if (paint !== undefined) draw(e.target, paint); } }, { root: panel, rootMargin: '160px 0px' });
  api.onStop(() => sight.disconnect());
  function picture(paint, px) { const c = el('canvas', 'dvm-pic'); c.width = c.height = Math.round(px * dpr); c.setAttribute('aria-hidden', 'true'); waiting.set(c, paint); sight.observe(c); return c; }

  // ---- what is in hand, and whom an edit reaches ----
  let usesAt = -1, uses = new Map();
  const used = () => { if (usesAt !== model.version) { usesAt = model.version; uses = paintUses(model); } return uses; };
  function focus() {
    const own = selectionPaints(model, host.path, host.sel), worn = own.find((x) => x.paint)?.paint;
    if (worn) return { paint: lookOf(worn), sel: own.filter((x) => x.paint && lookOf(x.paint) === lookOf(worn)), of: own.length };
    return { paint: lookOf(tools.paintColor || null), sel: null, of: own.length };
  }
  const say = (text) => mc.print?.(text);
  const done = () => { host.changed(); view.invalidate(); };
  /** The paint in hand made anew: on the selection, everywhere, or only for what is painted next. */
  function apply(patch, label = L('undo.edit'), { start = true } = {}) {
    const f = focus(), to = f.paint && (typeof patch === 'function' ? patch(f.paint) : editPaint(f.paint, patch));
    if (!to || (to === f.paint && start)) { paintNow(); return; }
    try {
      if (f.sel) editSelection(model, label, host.path, f.sel, (p) => (start ? keepStart(to, p) : to));
      else if (S.scope === 'all') replacePaint(model, label, f.paint, to, { start });
    } catch (e) { api.notify(e.message, { kind: 'warn' }); return; }
    tools.paintColor = to;
    host.paintChanged(to);
    done();
    paintNow();
  }
  /** A swatch pressed. from: where it was, so an edit after it means what the user expects. */
  function choose(paint, from) {
    if (S.replacing) {
      const was = S.replacing;
      S.replacing = null;
      const n = paint === was ? 0 : replacePaint(model, L('undo.replace'), was, paint);
      if (n) { api.notify(L('replaced', { from: nameOf(was), to: nameOf(paint), n }), { kind: 'ok' }); done(); }
      tools.paintColor = paint; host.paintChanged(paint); S.scope = 'all'; paint_(); return;
    }
    S.scope = from === 'used' ? 'all' : 'next';
    host.choosePaint(paint, nameOf(paint));
    paintNow();
  }

  // ---- the material in hand ----
  const now = el('div', 'dvm-now'), pic = el('canvas', 'dvm-pic'), nowName = el('b', 'dvm-name'), nowSub = el('span', 'dvm-sub');
  pic.width = pic.height = Math.round(76 * dpr);
  const editBtn = button({ icon: 'ti-adjustments-horizontal', title: L('edit'), on: () => { S.edit = !S.edit; keep(); paintNow(); } });
  const pickBtn = button({ icon: 'ti-color-picker', title: L('pick'), on: () => { host.setSel([]); picking(true); } });
  const moreBtn = button({ icon: 'more', title: L('more'), on: (e, b) => menu(b, focus().paint) });
  const nowText = el('div', 'dvm-text'), nowTools = el('div', 'dvm-acts');
  nowTools.append(editBtn, pickBtn, moreBtn);
  nowText.append(nowName, nowSub, nowTools);
  now.append(pic, nowText);

  const row = (label, ...kids) => { const r = el('div', 'dvm-row'), t = el('span', 'dvm-lab', label), v = el('div', 'dvm-val'); v.append(...kids); r.append(t, v); r.lab = t; return r; };
  const field = (label, on) => {
    const i = el('input', 'mc-input'); i.type = 'text'; i.autocomplete = 'off'; i.spellcheck = false; i.setAttribute('aria-label', label); i.title = label;
    i.addEventListener('change', () => on(i));
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } e.stopPropagation(); });
    i.addEventListener('focus', () => i.select());
    return i;
  };
  const size = (key) => (i) => {
    const v = parseLength(i.value, model.units), f = focus(), u = f.paint && unitOf(f.paint);
    if (!u || !(v > 0)) { if (u) say(L('bad.size')); paintNow(); return; }
    apply(S.ratio ? { w: key === 'w' ? v : (u.w * v) / u.h, h: key === 'h' ? v : (u.h * v) / u.w } : { [key]: v });
  };
  const wIn = field(L('width'), size('w')), hIn = field(L('height'), size('h'));
  const ratio = button({ icon: 'ti-link', title: L('ratio'), on: () => { S.ratio = !S.ratio; paintNow(); } });
  const sizeRow = row(L('piece'), wIn, el('i', 'dvm-x', '×'), hIn, ratio);
  const angleIn = field(L('angle'), (i) => { const v = parseFloat(i.value.replace(',', '.')); if (Number.isFinite(v)) apply({ angle: v }); else paintNow(); });
  const turns = segmented(L('angle'), [0, 45, 90].map((a) => ({ id: String(a), label: a + '°' })), (a) => apply({ angle: Number(a) }));
  const angleRow = row(L('angle'), angleIn, turns);
  const dye = (key) => {
    const i = el('input', 'dvm-dye'); i.type = 'color';
    i.addEventListener('input', () => { const f = focus(); if (f.paint) draw(pic, editPaint(f.paint, { [key]: i.value }), { side: sideNow, first: true }); });
    i.addEventListener('change', () => apply({ [key]: i.value }));
    return i;
  };
  const colorIn = dye('color'), secondIn = dye('second'), colorLab = el('label', 'dvm-dyed'), secondLab = el('label', 'dvm-dyed');
  colorIn.setAttribute('aria-label', L('color')); colorLab.append(colorIn, el('span', '', L('color')));
  const secondName = el('span', '', ''); secondLab.append(secondIn, secondName);
  const colorRow = row(L('colors'), colorLab, secondLab);
  const start = (how) => () => {
    const f = focus();
    if (!f.sel) return;
    editSelection(model, L('undo.start'), host.path, f.sel, (p, { def, face }) => (face ? startAt(def, face, p, how) : undefined));
    done(); paintNow();
  };
  const startRow = row(L('start'), button({ label: L('start.corner'), title: L('start.corner.title'), cls: 'is-field', on: start('corner') }), button({ label: L('start.centre'), title: L('start.centre.title'), cls: 'is-field', on: start('centre') }));
  const reach = el('div', 'dvm-reach'), reachText = el('span', ''), reachSeg = segmented(L('reach'), [{ id: 'all', label: L('reach.all') }, { id: 'next', label: L('reach.next') }], (id) => { S.scope = id; paintNow(); });
  const reset = button({ label: L('reset'), title: L('reset.title'), cls: 'dvm-reset', on: () => apply((p) => 'mat:' + variantOf(p.slice(4)).id, L('undo.reset'), { start: false }) });
  reach.append(reachText, reachSeg, reset);
  const editor = el('div', 'dvm-edit');
  editor.append(sizeRow, angleRow, colorRow, startRow, reach);

  let sideNow = 1;
  const len = (m) => formatLength(m, model.units);
  const bare = (s) => s.replace(/ [a-z]+$/i, '');   // the fields are narrow: the unit stands with the size above them, and is what a plain number means
  function paintNow() {
    const f = focus(), p = f.paint, m = isMaterialPaint(p) ? material(p.slice(4)) : null, base = m && variantOf(p.slice(4)).id, u = p && unitOf(p), n = p ? used().get(p) : null;
    now.classList.toggle('is-empty', !p);
    nowName.textContent = m ? nameOf('mat:' + base) : nameOf(p);
    nowName.title = nowName.textContent;
    nowSub.textContent = m ? [m.node ? L('own') : catName(m.cat), u ? `${len(u.w)} × ${len(u.h)}` : ''].filter(Boolean).join(' · ') : p ? L('color') : L('none.hint');
    sideNow = p ? sideOf(p) : 1;
    draw(pic, p, { side: sideNow, first: true });
    const editable = !!m || isColor(p);
    editBtn.hidden = !editable;
    editBtn.classList.toggle('is-on', S.edit); editBtn.setAttribute('aria-pressed', String(S.edit));
    editor.hidden = !editable || !S.edit;
    if (!editor.hidden) {
      const put = (i, v) => { if (document.activeElement !== i) i.value = v; };
      sizeRow.hidden = angleRow.hidden = !u;
      if (u) { sizeRow.lab.textContent = L(u.piece ? 'piece' : 'repeat'); put(wIn, bare(len(u.w))); put(hIn, bare(len(u.h))); put(angleIn, (m.angle || 0) + '°'); turns.paint(String(m.angle || 0)); }
      ratio.classList.toggle('is-on', S.ratio); ratio.setAttribute('aria-pressed', String(S.ratio));
      colorRow.hidden = !!m?.node;
      if (!m?.node) {
        const k = m && secondKey(m.tex);
        put(colorIn, m ? m.tex?.color || m.color : p);
        secondLab.hidden = !(k && m.tex[k]);
        if (!secondLab.hidden) { put(secondIn, m.tex[k]); secondName.textContent = L('second.' + k); secondIn.setAttribute('aria-label', secondName.textContent); }
      }
      startRow.hidden = !u || !f.sel?.some((x) => x.t === 'f');
      const everywhere = !f.sel && n ? n.faces + n.placed : 0;
      if (!everywhere && !f.sel) S.scope = 'next';
      reachText.textContent = f.sel ? L(f.sel.length < f.of ? 'reach.some' : 'reach.sel', { n: f.sel.length, of: f.of }) : everywhere ? L('reach.used', { n: everywhere }) : L('reach.new');
      reachSeg.hidden = !everywhere; reachSeg.paint(S.scope);
      reset.hidden = !m?.base && !f.sel?.some((x) => x.paint !== f.paint);
    }
    for (const b of box.querySelectorAll('.dvm-item')) b.classList.toggle('is-on', b.dataset.paint === (p || '') || (!!base && b.dataset.paint === 'mat:' + base));
  }
  function picking(on) {
    pickBtn.classList.toggle('is-on', on);
    if (on) say(L('pick.how'));
  }
  // one press on the model takes its paint (the Paint tool's Alt+click does the same)
  api.listen(mc.ui.over, 'pointerdown', (e) => {
    if (!pickBtn.classList.contains('is-on') || e.button !== 0) return;
    e.preventDefault(); e.stopImmediatePropagation();
    picking(false);
    const r = mc.ui.over.getBoundingClientRect();
    const p = lookOf(surfaceAt(host, { x: e.clientX - r.left, y: e.clientY - r.top })?.paint || null);   // through closed groups: the face's own, else the nearest group's around it
    if (!p) { say(L('pick.none')); return; }
    S.scope = 'all';
    tools.paintColor = p; host.paintChanged(p); paint_();
  }, true);
  api.listen(window, 'keydown', (e) => { if (e.key === 'Escape' && (pickBtn.classList.contains('is-on') || S.replacing)) { picking(false); S.replacing = null; paint_(); } }, true);

  // ---- what can be done with one ----
  function menu(anchor, paint) {
    const u = paint && used().get(paint), def = model.context(host.path)?.def, here = paint && def ? wearers(def, paint) : [];
    openMenu(anchor, [
      { label: L('menu.select'), icon: 'select', disabled: !here.length, on: () => { host.setSel(here); say(L('selected', { n: here.length })); } },
      { label: L('menu.replace'), icon: 'ti-replace', disabled: !u, on: () => { S.replacing = paint; if (S.tab === 'used') S.tab = 'lib'; paint_(); } },
      { label: L('menu.clear'), icon: 'ti-eraser', disabled: !u, on: () => { const n = replacePaint(model, L('undo.clear'), paint, null); if (n) { api.notify(L('cleared', { name: nameOf(paint), n }), { kind: 'ok' }); done(); paint_(); } } },
      { sep: true },
      { label: L('menu.add'), icon: 'ti-photo-plus', on: () => host.paintUI.addMaterial() },
      { label: L('menu.sets'), icon: 'ti-cloud', on: () => host.paintUI.openSets() },
    ], { align: 'end' });
  }

  // ---- the lists ----
  const tabs = segmented(L('title'), TABS.map((t) => ({ id: t, label: L('tab.' + t) })), (t) => { S.tab = t; keep(); paint_(); });
  tabs.classList.add('dvm-tabs');
  const find = el('input', 'mc-input dvm-find'); find.type = 'search'; find.placeholder = L('find'); find.setAttribute('aria-label', L('find'));
  let typing = 0;
  find.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { S.q = find.value; paintList(); }, 120); });
  find.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' && find.value) { find.value = ''; S.q = ''; paintList(); } });
  const catBtn = button({ label: '…', title: L('category'), chev: true, cls: 'is-field dvm-cat', on: (e, b) => openMenu(b, [
    { label: L('all', { n: MATERIALS.length }), checked: S.cat === 'all', on: () => setCat('all') }, { sep: true },
    ...CATEGORIES.map((c) => ({ label: `${catName(c)} · ${MATERIALS.filter((m) => m.cat === c).length}`, checked: S.cat === c, on: () => setCat(c) })),
  ], { align: 'end' }) });
  const setCat = (c) => { S.cat = c; keep(); paintList(); };
  const bar = el('div', 'dvm-bar'), list = el('div', 'dvm-list'), colors = el('div', 'dvm-colors'), swap = el('div', 'dvm-swap');
  bar.append(find, catBtn);
  colors.append(...host.paintUI.colors, el('p', 'mc-note', L('colors.note')));
  api.listen(colors, 'click', () => setTimeout(() => { if (S.replacing && tools.paintColor !== S.replacing) choose(tools.paintColor, 'colors'); else { S.scope = 'next'; paintNow(); } }, 0));
  swap.setAttribute('role', 'status');
  box.append(now, editor, tabs, swap, bar, list, colors);

  const items = new Map();   // one element a material, kept: its picture is drawn once
  function item(paint, note = '') {
    let b = items.get(paint);
    if (!b) {
      b = el('button', 'dvm-item'); b.type = 'button'; b.dataset.paint = paint; b.draggable = true;
      b.append(picture(paint, 92), el('span', 'dvm-cap', nameOf(paint)));
      items.set(paint, b);
    }
    b.title = note ? `${nameOf(paint)} · ${note}` : nameOf(paint);
    b.setAttribute('aria-label', b.title);
    return b;
  }
  const from = (e) => e.target.closest?.('.dvm-item')?.dataset.paint;
  api.listen(list, 'click', (e) => { const p = from(e); if (p) choose(p, S.tab); });
  api.listen(list, 'contextmenu', (e) => { const p = from(e); if (!p) return; e.preventDefault(); e.stopPropagation(); menu(e.target.closest('.dvm-item'), p); });
  // dragged onto the model: paints what is under the pointer
  let dragged = null;
  api.listen(list, 'dragstart', (e) => { dragged = from(e) || null; if (!dragged) return; e.dataTransfer.setData('text/plain', nameOf(dragged)); e.dataTransfer.effectAllowed = 'copy'; const c = e.target.querySelector('canvas'); if (c) e.dataTransfer.setDragImage(c, 20, 20); });
  api.listen(list, 'dragend', () => { dragged = null; });
  api.listen(mc.ui.over, 'dragover', (e) => { if (dragged) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; } }, true);
  api.listen(mc.ui.over, 'drop', (e) => {
    if (!dragged) return;
    e.preventDefault(); e.stopPropagation();
    const p = dragged, r = mc.ui.over.getBoundingClientRect(), s = tools.pickAt({ x: e.clientX - r.left, y: e.clientY - r.top, shift: false, ctrl: false, alt: false });
    dragged = null;
    if (!s || (s.t !== 'f' && s.t !== 'i')) { say(L('drop.miss')); return; }
    paintSelection(model, L('undo.paint'), host.path, [s], p);
    tools.paintColor = p; host.paintChanged(p); done(); paintNow();
  }, true);

  const plain = (s) => String(s).toLocaleLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ə/g, 'e').replace(/ı/g, 'i');
  const words = new Map();
  const wordsOf = (m) => { let w = words.get(m.id); if (!w) words.set(m.id, w = plain([nameOf('mat:' + m.id), m.id.replace(/-/g, ' '), catName(m.cat), m.cat].join(' '))); return w; };
  const grid = (kids) => { const g = el('div', 'dvm-grid'); g.append(...kids); return g; };
  const head = (text, n) => { const h = el('div', 'dvm-head', text); h.append(el('span', '', String(n))); return h; };
  function paintList() {
    if (S.tab === 'colors') return;
    const out = [];
    if (S.tab === 'lib') {
      const q = plain(S.q).split(/\s+/).filter(Boolean), found = MATERIALS.filter((m) => (S.cat === 'all' || m.cat === S.cat) && q.every((w) => wordsOf(m).includes(w)));
      for (const c of CATEGORIES) { const of = found.filter((m) => m.cat === c); if (of.length) out.push(head(catName(c), of.length), grid(of.map((m) => item('mat:' + m.id)))); }
      if (!found.length) {
        const all = S.cat !== 'all' && q.length ? button({ label: L('find.all'), cls: 'is-field', on: () => setCat('all') }) : null;
        out.push(el('p', 'mc-note', L('find.none')), ...(all ? [all] : []));
      }
      catBtn.querySelector('.dvu-label').textContent = S.cat === 'all' ? L('all.short') : catName(S.cat);
    } else {
      const list = [...used().values()], own = documentMaterials().filter((m) => !uses.has('mat:' + m.id));
      const mats = list.filter((u) => !isColor(u.paint)), cols = list.filter((u) => isColor(u.paint));
      const count = (u) => L('worn', { n: u.faces + u.placed });
      if (mats.length) out.push(head(L('used.mats'), mats.length), grid(mats.map((u) => item(u.paint, count(u)))));
      if (own.length) out.push(head(L('used.own'), own.length), grid(own.map((m) => item('mat:' + m.id))));
      if (cols.length) out.push(head(L('used.colors'), cols.length), grid(cols.slice(0, 120).map((u) => item(u.paint, count(u)))));
      if (!out.length) out.push(el('p', 'mc-note', L('used.none')));
    }
    list.replaceChildren(...out);
    paintNow();
  }
  function paint_() {
    tabs.paint(S.tab);
    bar.hidden = S.tab !== 'lib'; list.hidden = S.tab === 'colors'; colors.hidden = S.tab !== 'colors';
    swap.hidden = !S.replacing;
    if (S.replacing) swap.replaceChildren(el('span', '', L('replacing', { name: nameOf(S.replacing) })), button({ icon: 'close', title: L('cancel'), on: () => { S.replacing = null; paint_(); } }));
    paintList();
    paintNow();
  }

  // ---- what changes it from outside ----
  const shown = () => box.getClientRects().length > 0;
  let late = 0, stale = true;
  const soon = () => { clearTimeout(late); late = setTimeout(() => { if (!shown()) { stale = true; return; } stale = false; if (S.tab === 'used') paintList(); else paintNow(); }, 80); };
  api.onStop(() => clearTimeout(late));
  api.onStop(mc.onSelection(soon));
  api.onStop(api.bus.on('model.changed', soon));
  api.onStop(api.bus.on('project.fresh', () => { S.replacing = null; S.scope = 'next'; soon(); }));
  const coreChanged = host.paintChanged;   // the Paint tool's Alt+click, a palette, the AI
  host.paintChanged = (c) => { coreChanged(c); soon(); };
  api.onStop(() => { host.paintChanged = coreChanged; });
  const offMine = onMaterialsChanged(() => { for (const [p, b] of items) if (isMaterialPaint(p) && material(p.slice(4))?.node) { b.remove(); items.delete(p); } soon(); });
  if (typeof offMine === 'function') api.onStop(offMine);
  const watch = new ResizeObserver(() => { if (stale && shown()) { stale = false; paint_(); } });
  watch.observe(box);
  api.onStop(() => watch.disconnect());
  paint_();

  api.provide({
    open: (tab) => { if (TABS.includes(tab)) S.tab = tab; globalThis.dravoRightPanel?.openTab('materials', null, true); paint_(); },
    current: () => focus().paint,
    refresh: paint_,
  });
}

if (typeof document !== 'undefined') dravo.feature({ id: 'materials', requires: ['core'], activate });
