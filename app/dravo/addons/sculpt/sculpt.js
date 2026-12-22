/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Sculpt (the add-on package app/dravo/addons/sculpt, addon.json): sculpting and painting in Dravo's one scene, on the
 * model's own objects. Nothing is sent anywhere: the selected object is cut fine enough (engine.js refine), opened in the
 * base app's sculpt workspace (ws-sculpt.js) and worked on where it stands, with the model round it; every stroke is one
 * undo step of the model. The panel is the one place for it: the start forms, the brushes, the colours.
 *
 *   state() · start(what) · base(type, opts) · finish() · brush(opts) · strokeOn · paintOn · detail        (ai.js drives these)
 */
import { dravo } from '../../kernel.js';
import { iconEl } from '../../../dravo-core.js';
import { apply, applyDir, invert, mmul, translation } from '../../../vec.js';
import { SCULPT_DEFAULTS } from '../../../mesh/sculpt-tool.js';
import { Sculptor } from '../../../mesh/sculpt.js';
import * as E from './engine.js';
import { words, say } from './words.js';
import { registerSculptAi } from './ai.js';

export const SCULPT_NAME = 'Dravo Sculpt';
/** About how many triangles an object is cut to before it is sculpted, the most it may have, and the most it may grow to. */
export const FINE = 12000, MOST = 150000, GROW = 120000;
/** The brushes in front, and the rest; each is one of the base app's, or its mask. */
export const MAIN = ['clay', 'grab', 'smooth', 'flatten', 'inflate', 'pinch'], MORE = ['draw', 'crease', 'spike', 'drag', 'bubble', 'shrink', 'mask'];
const COLOURS = ['#f4efe6', '#d8c3ae', '#e9c2a6', '#c68863', '#8a5a3b', '#3b2a22', '#e0503f', '#f2a13b', '#f4d35e', '#6bb36b', '#2f7de1', '#7b5cd6', '#e96fa6', '#7d8590', '#1f2328', '#c9a24a'];
// what each brush does, drawn: the surface before (dashed) and after (the accent)
const ART = {
  clay: '<path class="b" d="M4 30H60"/><path class="a" d="M4 30H18C22 30 22 22 27 22H37C42 22 42 30 46 30H60"/>',
  grab: '<path class="b" d="M4 32H60"/><path class="a" d="M4 32C20 32 24 10 32 10S44 32 60 32"/><path class="k" d="M32 30V14M27 19L32 13L37 19"/>',
  smooth: '<path class="b" d="M4 26L10 20L15 29L21 18L27 28L33 19L39 29L45 20L51 28L60 22"/><path class="a" d="M4 26C20 21 40 27 60 23"/>',
  flatten: '<path class="b" d="M4 32C14 32 18 12 32 12S50 32 60 32"/><path class="a" d="M4 32C10 32 14 20 20 20H44C50 20 54 32 60 32"/>',
  inflate: '<circle class="b" cx="32" cy="22" r="8"/><circle class="a" cx="32" cy="22" r="13"/><path class="k" d="M32 6V3M32 38V41M16 22H13M48 22H51"/>',
  pinch: '<path class="b" d="M4 18C20 18 26 30 32 30S44 18 60 18"/><path class="a" d="M4 18C24 18 30 34 32 34S40 18 60 18"/><path class="k" d="M18 28L25 31M46 28L39 31"/>',
};

function activateSculpt(api) {
  const mc = api.mc, w = () => words();
  const model = () => mc.model, host = mc.host;
  let tab = 'sculpt', last = null, sculptBrush = 'clay';   // last: the path of the object worked on last
  const set = () => mc.tools.meshSculpt || (mc.tools.meshSculpt = { ...SCULPT_DEFAULTS, brush: 'clay', sym: 'x' });

  // ---- which object ----
  const at = (path) => {
    const ctx = path?.length ? model().context(path) : null;
    if (!ctx) return null;
    const parent = model().context(path.slice(0, -1)), iid = path[path.length - 1], inst = parent.def.insts.get(iid);
    return inst ? { path: path.slice(), iid, inst, parent, def: ctx.def, m: ctx.m, name: inst.name || ctx.def.name || 'Obyekt' } : null;
  };
  const openPath = () => (mc.workspace === 'sculpt' && host.path.length && model().context(host.path)?.def.mesh ? host.path.slice() : null);
  const drawing = () => mc.tools.name === 'meshsculpt';
  const selected = () => { const s = host.sel; return s.length === 1 && s[0].t === 'i' ? at([...host.path, s[0].id]) : null; };
  const fits = (d) => !!d && !d.curve && !d.soft && !d.grow;
  const idOf = (path) => path.join('/');
  /** An object by its id ("5", "2/7"), its name, 'selection', or none: the one open, the selected one, the last one. */
  function find(what) {
    if (!what) return at(openPath()) || selected() || at(last);
    if (what === 'selection') return selected();
    const id = String(what);
    let named = null, byId = null;
    model().walk((d, m, path) => {
      if (byId) return false;
      if (path.length) { if (idOf(path) === id) byId = path; else if (!named && at(path)?.name === id) named = path; }
      return true;
    });
    return at(byId || named);
  }

  // ---- made ready: a mesh, fine enough, its middle on X = 0 (the symmetry's plane) ----
  /** Pictures laid by position (not by a UV layer) would slide if the mesh moved in its own space. */
  const leans = (mesh) => !mesh.hasAttr('uv') && mesh.paints.some((p) => /^img:/.test(p || ''));
  const usesOf = (d) => model().instanceCounts().get(d.id) || 1;
  /** Faces of more than three corners, or few big ones among many small (a wall with a detailed handle): still to be cut. */
  const coarse = (mesh) => {
    const b = mesh.bounds();
    if (!b) return true;
    const lim = Math.hypot(...[0, 1, 2].map((k) => b.max[k] - b.min[k])) / 6, P = mesh.P;
    for (let h = 0; h < mesh.nh; h++) {
      if (mesh.heDead(h)) continue;
      const p = mesh.hV[h] * 3, q = mesh.head(h) * 3;
      if (Math.hypot(P[p] - P[q], P[p + 1] - P[q + 1], P[p + 2] - P[q + 2]) > lim || mesh.faceSize(mesh.hF[h]) > 3) return true;
    }
    return false;
  };
  /** How far the mesh's middle is off X = 0, its symmetry plane. */
  const offset = (d) => {
    const b = d.mesh?.bounds();
    if (!b) return 0;
    const cx = (b.min[0] + b.max[0]) / 2;
    return Math.abs(cx) > (b.max[0] - b.min[0]) * 0.002 ? cx : 0;
  };
  /** It may be moved there (every copy's placement moved back, so nothing moves in the model): nothing hangs on its own space. */
  const movable = (d) => !d.mods?.length && !d.insts?.size && !leans(d.mesh);
  function ready(o) {
    const t = w();
    if (!o) throw new Error(t.many);
    if (!fits(o.def)) throw new Error(t.cannot);
    const rough = (m) => m.faceCount < FINE / 4 || coarse(m);
    if (o.def.mesh && !rough(o.def.mesh) && !(movable(o.def) && offset(o.def))) return o;
    model().change(`${SCULPT_NAME}: ${o.name}`, (m) => {
      const parent = m.context(o.path.slice(0, -1)).def, inst = parent.insts.get(o.iid);
      if (!m.def(inst.def).mesh) m.toMesh(parent, o.iid);
      const d = m.def(inst.def), mesh = d.mesh, n = mesh.triangulate().n;
      if (!mesh.bounds() || !n) throw new Error(t.empty);
      if (n > MOST) throw new Error(say(t.big, { n: n.toLocaleString() }));
      const cx = movable(d) ? offset(d) : 0;
      mesh.begin();
      try {
        if (cx) {
          for (let v = 0; v < mesh.nv; v++) if (!mesh.vertDead(v)) mesh.setPos(v, mesh.P[v * 3] - cx, mesh.P[v * 3 + 1], mesh.P[v * 3 + 2]);
          for (const p of m.defs.values()) for (const i of p.insts.values()) if (i.def === d.id) i.m = mmul(i.m, translation([cx, 0, 0]));
        }
        // the edges of a box are said to be sharp before they are cut in pieces, or their shading would be smeared
        if (rough(mesh)) { E.sharpen(mesh, 40); E.refine(mesh, E.evenLength(mesh, FINE), { max: Math.max(n, FINE * 2) }); }
      } catch (e) { mesh.cancel(); throw e; }
      mesh.end();
    });
    host.changed();
    return at(o.path);
  }

  // ---- into the sculpting and out of it ----
  const openPanel = () => dravo.panels.open('sculpt');
  function enter(o) {
    if (mc.workspace !== 'model') mc.setWorkspace('model');
    if (offset(o.def)) set().sym = '';   // its middle could not be put on the symmetry plane: a stroke would be mirrored to the wrong place
    host.path = o.path.slice(0, -1);
    host.setSel([{ t: 'i', id: o.iid }]);
    if (!mc.setWorkspace('sculpt') || !openPath()) throw new Error(w().cannot);
    last = o.path.slice();
    if (api.views.current() !== 'model') Promise.resolve(api.views.set('model')).catch(() => {});
    openPanel();
    paintPanel(true);
  }
  const drawn = () => new Promise((r) => setTimeout(r, 30));   // the loader is on the screen before the work begins
  async function start(what) {
    const o = find(what), open = openPath();
    if (o && open && idOf(o.path) === idOf(open)) { resume(); openPanel(); return at(open); }
    const wait = api.busy(w().busy);
    try {
      await drawn();
      const n = o ? usesOf(o.def) : 1, done = ready(o);
      enter(done);
      if (n > 1) api.notify(say(w().shared, { name: done.name, n }), { kind: 'info' });
      return done;
    } finally { wait.done(); }
  }
  function resume() { const p = openPath(); if (p && !drawing()) mc.tools.set('meshsculpt', { path: p }); paintPanel(); }
  function finish() { if (mc.workspace === 'sculpt') mc.setWorkspace('model'); paintPanel(true); }

  /** A form to start from, beside what is there (or `place`: [x, y, z], where it stands), open for sculpting. */
  async function base(type, { size, place, name, open = true } = {}) {
    if (!E.BASES[type]) throw new Error(`type: ${Object.keys(E.BASES).join(', ')}`);
    const wait = api.busy(w().busy);
    try {
      await drawn();
      if (mc.workspace !== 'model') mc.setWorkspace('model');
      const mesh = E.makeBase(type, { size, detail: FINE }), b = mesh.bounds(), bb = model().bbox();
      E.fill(mesh, E.CLAY);
      const wide = b.max[0] - b.min[0], p = place || [bb ? bb.max[0] + wide * 0.75 : 0, bb ? (bb.min[1] + bb.max[1]) / 2 : 0, 0];
      const label = String(name || w().base[type]).slice(0, 80);
      const iid = model().change(`${SCULPT_NAME}: ${label}`, (m) => {
        const id = m.place(m.root, m.newMeshDef(mesh, label).id, translation(p));
        m.root.insts.get(id).name = label;
        return id;
      });
      host.path = [];
      host.setSel([{ t: 'i', id: iid }]);
      host.changed();
      dravo.scene.frame();
      last = [iid];
      if (open) { set().sym = 'x'; enter(at([iid])); }
      return at([iid]);
    } finally { wait.done(); }
  }

  // ---- the brush, the colour ----
  function brush(o = {}) {
    const s = set();
    if (o.brush != null && ![...MAIN, ...MORE, 'color'].includes(o.brush)) throw new Error(`brush: ${[...MAIN, ...MORE].join(', ')}`);
    if (o.color != null && !/^#[0-9a-f]{6}$/i.test(o.color)) throw new Error('color: #rrggbb');
    if (o.color != null) { s.color = o.color.toLowerCase(); tab = 'paint'; }
    if (o.brush === 'color') tab = 'paint'; else if (o.brush != null) { sculptBrush = o.brush; tab = 'sculpt'; }
    if (o.tool === 'sculpt' || o.tool === 'paint') tab = o.tool;
    const want = tab === 'paint' ? 'color' : sculptBrush;
    if ((want === 'color') !== (s.brush === 'color')) s.invert = false;   // "take away" is not "erase colour"
    s.brush = want;
    if (Number(o.size) > 0) s.radius = Math.round(Math.max(4, Math.min(400, Number(o.size))));
    if (Number(o.strength) > 0) s.strength = Math.max(0.05, Math.min(1, Number(o.strength)));
    if (o.invert != null) s.invert = !!o.invert;
    if (o.symmetry != null) s.sym = o.symmetry ? 'x' : '';
    if (o.autoDetail != null) s.detail = o.autoDetail ? 8 : 0;
    if (tab === 'paint') plain(at(openPath()));
    if (o.draw != null && openPath()) { if (o.draw) resume(); else mc.setTool('orbit'); }
    if (drawing()) host.tip?.(mc.tools.tool.hint);   // the status bar says what the brush in hand does
    paintPanel();
    return brushState();
  }
  const symX = () => String(set().sym || '').includes('x');
  const brushState = () => { const s = set(); return { tool: tab, brush: s.brush, sizePx: s.radius, strength: s.strength, invert: !!s.invert, symmetryX: symX(), autoDetail: s.detail > 0, color: s.color, drawing: drawing() }; };
  /** Before the first colour: plain paints become painted colours, or a new colour would be mixed with them. */
  function plain(o) {
    const m = o?.def.mesh;
    if (!m || m.hasAttr('color')) return;
    const whole = usesOf(o.def) < 2 && /^#[0-9a-f]{6}$/i.test(o.inst.color || '') ? o.inst.color : null;
    if (!whole && !m.paints.some((p) => /^#[0-9a-f]{6}$/i.test(p || ''))) return;
    edit(o, w().paint, (mesh, mod) => { if (E.bakePaint(mesh, whole) && whole) delete mod.context(o.path.slice(0, -1)).def.insts.get(o.iid).color; }, true);
  }

  /** An edit of an object's mesh as one undo step (`parent`: its placement changes too). */
  function edit(o, label, fn, parent = false) {
    if (mc.tools.tool?.stroke) throw new Error('A stroke is being drawn: try again when it ends.');
    let r;
    model().change(`${SCULPT_NAME}: ${label}`, (m) => {
      const mesh = m.context(o.path).def.mesh;
      mesh.begin();
      try { r = fn(mesh, m); } catch (e) { mesh.cancel(); throw e; }
      mesh.end();
    }, parent ? null : [o.def.id]);
    host.changed();
    mc.view.invalidate();
    paintPanel();
    return r;
  }
  function detail(o = at(openPath())) {
    if (!o?.def.mesh) throw new Error(w().many);
    const n = o.def.mesh.faceCount;
    if (n * 1.6 > GROW) throw new Error(w().max);
    edit(o, w().finer, (m) => E.refine(m, E.evenLength(m, n * 1.8), { max: GROW }));
    return at(o.path).def.mesh.faceCount;
  }
  const relax = (o, n = 2) => edit(o, w().relax, (m) => { E.smoothAll(m, n); });

  // ---- what Dravo AI does with it: points in the model's own metres ----
  const localOf = (o) => { const inv = invert(o.m), k = Math.hypot(o.m[0], o.m[1], o.m[2]) || 1; return { p: (q) => apply(inv, q), d: (q) => applyDir(inv, q), k }; };
  const target = (what) => { const o = find(what); if (!o) throw new Error(what ? `No object "${what}": sculpt_state lists them.` : 'No object to work on: select one, or make a form (sculpt_base_mesh).'); return o; };
  /** The AI's points in the object's own space; one well off the surface is said, with the place it could have meant. */
  function aim(o, L, points, r) {
    const P = points.map(L.p), off = E.stray(o.def.mesh, P, r * 2);
    if (off) throw new Error(`Point ${off.i + 1} is ${r3([off.d * L.k])[0]} m from the surface of "${o.name}"; the nearest place on it is [${r3(apply(o.m, off.near)).join(', ')}].`);
    return P;
  }
  const symOf = (o, symmetry) => (symmetry === undefined ? (offset(o.def) ? '' : set().sym) : symmetry ? 'x' : '');
  function strokeOn(what, { brush: b = 'clay', points, delta, radius, strength = 0.5, invert: take = false, symmetry, passes = 1 } = {}) {
    const o = ready(target(what)), L = localOf(o), r = radius / L.k;
    const P = aim(o, L, delta || !['grab', 'drag'].includes(b) ? points : points.slice(0, 1), r);
    if (P.length < points.length) P.push(...points.slice(1).map(L.p));   // grab: where to, not on the surface
    const cuts = !['grab', 'smooth', 'shrink', 'mask'].includes(b) && o.def.mesh.faceCount < GROW;
    const out = edit(o, w().brush[b] || b, (m) => E.stroke(m, { brush: b, points: P, delta: delta ? L.d(delta) : null, radius: r, strength, invert: take, sym: symOf(o, symmetry), passes, detail: cuts ? r / 4 : 0 }));
    last = o.path;
    return { ...out, object: idOf(o.path) };
  }
  function paintOn(what, { action = 'stroke', points, radius, color, color2, opacity = 1, edge = 'soft', symmetry } = {}) {
    const o = ready(target(what)), L = localOf(o), P = points?.length && radius ? aim(o, L, points, radius / L.k) : [];
    plain(o);
    const out = edit(o, w().paint, (m) => {
      if (action === 'fill') return E.fill(m, color);
      if (action === 'gradient') { E.gradient(m, color, color2); return m.cornerCount; }
      return E.paintStroke(m, { points: P, radius: radius / L.k, color, opacity, edge, mode: { stroke: 'paint', erase: 'erase', blend: 'smooth' }[action], sym: symOf(o, symmetry) });
    });
    last = o.path;
    return { corners: out, object: idOf(o.path) };
  }
  const r3 = (p) => p.map((x) => Math.round(x * 1000) / 1000 || 0);
  /** An object's box in the model's own space. */
  function boxOf(o) {
    const bb = model().defBBox(o.def);
    if (!bb) return null;
    const P = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => apply(o.m, [i & 1 ? bb.max[0] : bb.min[0], i & 2 ? bb.max[1] : bb.min[1], i & 4 ? bb.max[2] : bb.min[2]]));
    return { min: [0, 1, 2].map((k) => Math.min(...P.map((p) => p[k]))), max: [0, 1, 2].map((k) => Math.max(...P.map((p) => p[k]))) };
  }
  function describe(o) {
    const mesh = o.def.mesh, bb = boxOf(o), out = { id: idOf(o.path), name: o.name, ready: !!mesh && !coarse(mesh), sculptable: fits(o.def) };
    if (bb) Object.assign(out, { min: r3(bb.min), max: r3(bb.max), center: r3(bb.min.map((x, k) => (x + bb.max[k]) / 2)), size: r3(bb.max.map((x, k) => x - bb.min[k])) });
    if (mesh) {
      out.triangles = mesh.faceCount;
      out.onSurface = Object.fromEntries(Object.entries(E.anchors(mesh)).map(([k, p]) => [k, r3(apply(o.m, p))]));
      out.symmetryPlane = { through: r3(apply(o.m, [0, 0, 0])), normal: r3(applyDir(o.m, [1, 0, 0])) };
    }
    return out;
  }
  function state({ object } = {}) {
    const open = openPath(), o = object ? target(object) : find(), list = [];
    let more = 0;
    model().walk((d, m, path) => { if (path.length && d.mesh && fits(d)) { if (list.length < 25) list.push({ id: idOf(path), name: at(path)?.name, triangles: d.mesh.faceCount }); else more++; } return true; });
    return { sculpting: open ? idOf(open) : null, object: o ? describe(o) : null, meshes: list, ...(more ? { moreMeshes: more } : {}), brush: brushState(), units: 'm, Z up' };
  }

  // ---- the panel ----
  const panel = document.createElement('section');
  panel.className = 'dv-sp';
  panel.dataset.addon = 'sculpt';
  panel.hidden = true;
  panel.setAttribute('aria-label', SCULPT_NAME);
  document.body.appendChild(panel);
  api.onStop(() => { finish(); panel.remove(); });
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  /** A button: its icon, its words, what it does (data-act and data-v are read by the one listener below). */
  const btn = (act, { v, ico, label, title, cls = '', on, art } = {}) => {
    const b = el('button', cls);
    b.type = 'button';
    b.dataset.act = act;
    if (v != null) b.dataset.v = v;
    if (title || label) b.title = title || label;
    if (!label) b.setAttribute('aria-label', title || act);
    if (on != null) { b.classList.toggle('is-on', !!on); b.setAttribute('aria-pressed', String(!!on)); }
    if (art) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 64 44'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = art; b.append(s); }
    if (ico) b.append(iconEl(ico));
    if (label) b.append(el('span', '', label));
    return b;
  };
  const row = (cls, ...kids) => { const r = el('div', cls); r.append(...kids.filter(Boolean)); return r; };
  const slider = (key, label, v, lo, hi, step, shown) => {
    const l = el('label', 'dv-sp-range'), top = el('span', 'dv-sp-rl', label), i = el('input');
    Object.assign(i, { type: 'range', min: lo, max: hi, step });
    i.value = v;
    i.dataset.k = key;
    top.append(el('output', '', shown));
    l.append(top, i);
    return l;
  };
  const check = (key, label, on, title = '') => { const l = el('label', 'dv-sp-chk'), i = el('input'); i.type = 'checkbox'; i.checked = !!on; i.dataset.k = key; l.title = title; l.append(i, el('span', '', label)); return l; };
  const forms = () => row('dv-sp-forms', ...Object.entries(E.BASES).map(([id, x]) => btn('base', { v: id, ico: x.icon, label: w().base[id] })));
  const fold = (label, open, note, ...kids) => { const d = el('details', 'dv-sp-more'); d.open = open; d.append(el('summary', '', label), ...kids); d.addEventListener('toggle', () => note(d.open)); return d; };

  let key = '', timer = 0, moreOpen = false, formsOpen = false, held = false;   // held: a slider is being dragged
  function paintPanel(now = false) { clearTimeout(timer); if (now) draw(); else timer = setTimeout(draw, 30); }
  function draw() {
    if (panel.hidden || held) return;
    const t = w(), open = at(openPath()), sel = open ? null : selected(), s = set(), on = drawing();
    if (open) { if (s.brush === 'color') tab = 'paint'; else { tab = 'sculpt'; sculptBrush = s.brush; } }   // a key of the workspace changed it
    const before = open ? null : at(last);
    const k = JSON.stringify([document.documentElement.lang, open && [idOf(open.path), open.name, open.def.mesh.faceCount, open.def.mesh.hasAttr('mask')], sel && [idOf(sel.path), sel.name, fits(sel.def)], tab, s, on, before?.name, host.sel.length > 1]);
    if (k === key) return;
    key = k;
    const was = panel.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
    const head = row('dv-sp-head', row('dv-sp-title', iconEl('sculpt'), el('b', '', SCULPT_NAME)), el('span', 'dv-sp-sub', t.sub), btn('close', { title: t.close, cls: 'dv-sp-x', ico: 'close' }));
    const body = el('div', 'dv-sp-body'), foot = el('footer', 'dv-sp-foot');
    if (!open) {
      const card = el('div', 'dv-sp-card');
      if (sel && fits(sel.def)) card.append(row('dv-sp-pick', el('span', '', t.pick), el('b', '', sel.name)), btn('start', { ico: 'sculpt', label: t.start, cls: 'is-primary' }));
      else if (sel) card.append(el('p', '', t.cannot));
      else if (host.sel.length > 1) card.append(el('p', '', t.many));
      else { card.append(el('p', '', t.none)); if (before?.def.mesh) card.append(btn('again', { ico: 'sculpt', label: `${t.again}: ${before.name}`, cls: 'is-primary' })); }
      body.append(card, el('h4', '', t.forms), forms());
      foot.append(btn('ai', { ico: 'ai', label: t.ai }));
    } else {
      body.append(row('dv-sp-tabs', btn('tab', { v: 'sculpt', ico: 'ti-brush', label: t.sculpt, on: tab === 'sculpt' }), btn('tab', { v: 'paint', ico: 'ti-palette', label: t.paint, on: tab === 'paint' }), btn('draw', { label: `${t.draw}: ${on ? t.on : t.off}`, title: t.drawTip, on, cls: 'dv-sp-draw' })));
      if (tab === 'sculpt') {
        const one = (b) => btn('brush', { v: b, art: ART[b], label: t.brush[b], title: t.tip[b], on: s.brush === b });
        body.append(row('dv-sp-brushes', ...MAIN.map(one)),
          fold(t.more, moreOpen || MORE.includes(s.brush), (v) => { moreOpen = v; }, row('dv-sp-chips', ...MORE.map(one))),
          row('dv-sp-seg', btn('add', { ico: 'ti-plus', label: t.add, on: !s.invert }), btn('take', { ico: 'ti-minus', label: t.take, title: `${t.take} (Ctrl)`, on: s.invert })));
      } else {
        const pick = el('label', 'dv-sp-colour is-pick'), i = el('input');
        i.type = 'color'; i.value = /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : '#e0503f'; i.dataset.k = 'color';
        i.setAttribute('aria-label', t.paint);
        pick.style.setProperty('--c', i.value); pick.append(i, iconEl('ti-color-picker'));
        body.append(row('dv-sp-colours', ...COLOURS.map((c) => { const b = btn('colour', { v: c, title: c, on: s.color === c && !s.invert, cls: 'dv-sp-colour' }); b.style.setProperty('--c', c); return b; }), pick),
          row('dv-sp-chips', btn('erase', { ico: 'erase', label: t.erase, on: s.invert }), btn('fill', { ico: 'paint', label: t.fill })));
      }
      body.append(slider('radius', t.size, Math.min(250, s.radius), 6, 250, 1, `${s.radius} px`), slider('strength', tab === 'paint' ? t.opacity : t.strength, s.strength, 0.05, 1, 0.01, `${Math.round(s.strength * 100)}%`),
        row('dv-sp-checks', check('sym', t.sym, symX()), tab === 'sculpt' && check('detail', t.live, s.detail > 0, t.liveTip)));
      if (tab === 'sculpt') body.append(row('dv-sp-chips', btn('finer', { ico: 'ti-grid-dots', label: t.finer, title: t.finerTip }), btn('relax', { ico: 'ti-ripple', label: t.relax, title: t.relaxTip }), ...(open.def.mesh.hasAttr('mask') ? [btn('mask0', { label: t.maskClear }), btn('mask1', { label: t.maskFlip })] : [])));
      body.append(fold(t.forms, formsOpen, (v) => { formsOpen = v; }, forms()), el('p', 'dv-sp-keys', t.keys));
      foot.append(row('dv-sp-info', el('b', '', open.name), el('span', '', `${open.def.mesh.faceCount.toLocaleString()} ${t.tris}`), btn('undo', { ico: 'undo', title: `${t.undo} (Ctrl+Z)`, cls: 'is-icon' }), btn('redo', { ico: 'redo', title: `${t.redo} (Ctrl+Y)`, cls: 'is-icon' }), btn('frame', { ico: 'extents', title: t.frame, cls: 'is-icon' })),
        row('dv-sp-acts', btn('done', { ico: 'check', label: t.done, cls: 'is-primary' }), btn('ai', { ico: 'ai', label: t.ai })));
    }
    const y = panel.querySelector('.dv-sp-body')?.scrollTop || 0;
    panel.replaceChildren(head, body, foot);
    body.scrollTop = y;
    if (was) [...panel.querySelectorAll('[data-act], [data-k]')].find((x) => (was.k ? x.dataset.k === was.k : x.dataset.act === was.act && x.dataset.v === was.v))?.focus({ preventScroll: true });
  }

  const run = async (fn) => { try { await fn(); } catch (e) { api.notify(String(e?.message || e), { kind: 'warn' }); } finally { paintPanel(); } };
  const mask = (label, fn) => edit(at(openPath()), label, (m) => fn(new Sculptor(m)));
  const frame = () => { const o = at(openPath()), bb = o && boxOf(o); if (!bb) return dravo.scene.fit(); mc.cam.fit(bb); mc.view.invalidate(); };
  const ACT = {
    close: () => show(false), start: () => start('selection'), again: () => start(idOf(last)), base: (v) => base(v),
    tab: (v) => brush({ tool: v, draw: true }), brush: (v) => brush({ brush: v, draw: true }), draw: () => brush({ draw: !drawing() }),
    add: () => brush({ invert: false, draw: true }), take: () => brush({ invert: true, draw: true }),
    colour: (v) => brush({ color: v, invert: false, draw: true }), erase: () => brush({ tool: 'paint', invert: !set().invert, draw: true }),
    fill: () => { plain(at(openPath())); edit(at(openPath()), w().fill, (m) => E.fill(m, set().color)); },
    finer: () => detail(), relax: () => relax(at(openPath())), mask0: () => mask(w().maskClear, (S) => S.maskAll(0)), mask1: () => mask(w().maskFlip, (S) => S.maskInvert()),
    undo: () => dravo.tools.run('undo'), redo: () => dravo.tools.run('redo'), frame, done: () => finish(), ai: () => api.use('ai-chat')?.open?.(),
  };
  panel.addEventListener('click', (e) => { const b = e.target.closest('button[data-act]'); if (b) run(() => ACT[b.dataset.act](b.dataset.v)); });
  panel.addEventListener('input', (e) => {
    const i = e.target, k = i.dataset?.k, s = set();
    if (k === 'sym') return run(() => brush({ symmetry: i.checked }));
    if (k === 'detail') return run(() => brush({ autoDetail: i.checked }));
    if (k === 'color') { held = true; s.color = i.value; i.parentElement.style.setProperty('--c', i.value); return undefined; }
    if (k !== 'radius' && k !== 'strength') return undefined;
    held = true;
    s[k] = Number(i.value);
    i.closest('.dv-sp-range').querySelector('output').textContent = k === 'radius' ? `${s.radius} px` : `${Math.round(s.strength * 100)}%`;
    return undefined;
  });
  panel.addEventListener('change', (e) => { held = false; if (e.target.dataset?.k === 'color') run(() => brush({ color: e.target.value, invert: false, draw: true })); else paintPanel(); });
  function show(on = true) {
    panel.hidden = !on;
    toggle.classList.toggle('is-on', on);
    held = false;
    if (on) { key = ''; draw(); } else if (openPath()) finish();
  }

  // ---- in Dravo ----
  const V = api.use('viewbar'), toggle = el('button', 'sg-bvs-btn sg-bvs-bim');
  toggle.type = 'button';
  toggle.dataset.addon = 'sculpt';
  toggle.title = `${SCULPT_NAME}: ${w().about}`;
  toggle.append(iconEl('sculpt'), el('span', '', 'Sculpt'));
  toggle.addEventListener('click', () => (panel.hidden ? openPanel() : show(false)));
  if (V) api.onStop(V.add(toggle, { order: 94 }));
  api.onStop(dravo.panels.register({ id: 'sculpt', label: 'Sculpt', icon: 'sculpt', addon: 'sculpt', el: panel, open: () => show(true), close: () => show(false) }));
  api.addon({
    id: 'sculpt', title: SCULPT_NAME, icon: 'sculpt', version: '2.0.0', workModes: ['sculpt'], description: w().about,
    commands: [
      { id: 'open', label: 'Aç', icon: 'sculpt', title: `${SCULPT_NAME}: ${w().sub}`, run: () => openPanel() },
      { id: 'selection', label: w().start, icon: 'ti-brush', title: w().start, run: () => start('selection') },
      ...Object.entries(E.BASES).map(([id, x]) => ({ id: `form-${id}`, label: w().base[id], icon: x.icon, title: `${w().forms}: ${w().base[id]}`, run: () => base(id) })),
      { id: 'done', label: w().done, icon: 'check', title: w().done, run: () => finish() },
    ],
  });
  api.onStop(api.menu.context(() => { const o = selected(); return o && fits(o.def) && dravo.addons.usable('sculpt') ? [{ k: 'sculpt', icon: 'bi-brush', label: `${SCULPT_NAME}: ${w().menu}`, run: () => run(() => start('selection')) }] : []; }));
  for (const ev of ['tool.changed', 'selection.changed', 'model.changed']) api.onStop(api.bus.on(ev, () => paintPanel()));
  api.onStop(api.bus.on('project.fresh', () => { last = null; paintPanel(); }));
  // another view covers the scene: the sculpting is finished first (the add-on turned off closes the panel, which does the same)
  api.onStop(api.bus.on('view.changed', () => { if (!['model', 'render'].includes(api.views.current())) finish(); }));
  api.listen(window, 'keydown', (e) => {
    if (!openPath() || panel.hidden) return;
    const i = e.target, typing = i?.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(i?.tagName || '') && !/^(range|checkbox|color)$/.test(i.type));
    if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'q') { e.preventDefault(); e.stopPropagation(); run(() => brush({ draw: !drawing() })); return; }
    paintPanel();   // [ ] X and the brushes' own keys are the workspace's
  }, true);

  const face = {
    open: (on = true) => (on ? openPanel() : show(false)), start, base, finish, brush, state, describe, strokeOn, paintOn, frame,
    detail: (what) => { const o = ready(target(what)); return { object: idOf(o.path), triangles: detail(o) }; },
    smooth: (what, n = 2) => { const o = ready(target(what)); relax(o, Math.max(1, Math.min(10, Math.round(n) || 2))); return { object: idOf(o.path) }; },
  };
  registerSculptAi(api, face);
  return face;
}

if (typeof document !== 'undefined') dravo.feature({ id: 'sculpt', requires: ['core', 'viewbar'], activate: (api) => api.provide(activateSculpt(api)) });
