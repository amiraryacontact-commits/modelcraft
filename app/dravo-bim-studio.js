/* Dravo BIM studio: once a BIM building (Dravo BIM) is in the scene, the scene grows
   - a BIM tool dock left of the bottom dock: five main tools, the others in a box above it;
   - Dravo CAD: the Dravo BIM drawing studio (plans, facades, sections, frame, sheets) in Dravo's look, over the viewport;
   - a view switch Eskiz · Model · CAD · Realistik, and the links between them kept current:
     an edit in Dravo CAD is brought back into the 3D model, a changed sketch offers to rebuild the building.
   A kernel feature: the four views are the kernel's views (dravo.views), what it shows follows the model's and the realistic
   view's own events (no polling), and Dravo CAD is driven only through its versioned postMessage bridge (dravo-cad-embed.js). */
import { dravo } from './dravo/kernel.js';

const ICON_BASE = '/assets/dravo-icons';
/** The Dravo CAD bridge's version (dravo-cad-embed.js speaks the same). */
const CAD_PROTO = 1;
const CAD_SUBS = { plan: 'Plan', facade: 'Fasad', section: 'Kəsik', karkas: 'Karkas', interior: 'İnteryer', '3d': '3D', sheets: 'Vərəq' };

/** A Dravo two-tone icon (the same pack and CSS as the rest of the UI). */
function icon(name) {
  const s = document.createElement('span');
  s.className = 'sg-ico';
  s.dataset.sgIcon = name;
  s.setAttribute('aria-hidden', 'true');
  for (const [v, dir] of [['mb', 'monochrome-black'], ['mw', 'monochrome-white'], ['ob', 'orange-black'], ['ow', 'orange-white']]) {
    s.style.setProperty(`--ico-${v}`, `url("${ICON_BASE}/${dir}/${name}.svg")`);
  }
  return s;
}

function btn({ id, ico, label, title, cls = 'sg-dock-btn', text = false }) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.dataset.bimTool = id;
  b.title = title || label;
  b.setAttribute('aria-label', label);
  b.appendChild(icon(ico));
  const span = document.createElement('span');
  span.textContent = label;
  if (!text) span.className = 'sg-bim-lbl';
  b.appendChild(span);
  return b;
}

function activateStudio(dv) {
  const mc = dv.mc;
  const B = dv.use('bim');
  const R = () => dv.use('realistic');   // optional: the Realistik view needs it
  const st = {
    mode: 'model', present: false, sketchIds: null, sketchSig: null, builtVersion: null, lastKind: null,
    cadDirty: false, cadVersion: null, cadReady: false, busy: false, cadView: null, cadTools: [],
  };

  // ---------------------------------------------------------------- tools
  /** The CAD tool ids are the drawing studio's own (its tool dock's data-act). */
  const TOOLS = {
    wall: { ico: 'bim-wall', label: 'Divar', title: 'Divar: Dravo CAD planında iki nöqtə ilə divar çəkin', cad: ['plan', 'cad:wall'] },
    door: { ico: 'bim-door', label: 'Qapı', title: 'Qapı: Dravo CAD planında divara klikləyin', cad: ['plan', 'cad:door'] },
    window: { ico: 'bim-window', label: 'Pəncərə', title: 'Pəncərə: Dravo CAD planında divara klikləyin', cad: ['plan', 'cad:window'] },
    room: { ico: 'bim-room', label: 'Otaq', title: 'Otaq: divarlarla qapalı sahəyə klikləyin', cad: ['plan', 'cad:room'] },
    sync: { ico: 'bim-sync', label: 'Yenilə', title: 'Yenilə: eskiz dəyişibsə BIM-i eskizdən yenidən qur, yoxsa modeli Dravo BIM-dən yenidən gətir' },
    column: { ico: 'bim-column', label: 'Sütun', title: 'Sütun: Dravo CAD 3D görünüşündə döşəməyə klikləyin', cad: ['3d', 'column3d'] },
    dim: { ico: 'bim-dim', label: 'Ölçü', title: 'Ölçü xətti (plan)', cad: ['plan', 'cad:dim'] },
    text: { ico: 'bim-text', label: 'Mətn', title: 'Mətn (plan)', cad: ['plan', 'cad:text'] },
    hatch: { ico: 'bim-hatch', label: 'Ştrix', title: 'Ştrix (plan)', cad: ['plan', 'cad:hatch'] },
    annotate: { ico: 'bim-annotate', label: 'Tamamla', title: 'Planı tamamla: ölçülər, oxlar, markalar, şimal oxu', cad: ['plan', 'annotate'] },
    plan: { ico: 'bim-plan', label: 'Plan', title: 'Dravo CAD: mərtəbə planı', cad: ['plan'] },
    facade: { ico: 'bim-facade', label: 'Fasad', title: 'Dravo CAD: fasadlar', cad: ['facade'] },
    section: { ico: 'bim-section', label: 'Kəsik', title: 'Dravo CAD: kəsiklər', cad: ['section'] },
    karkas: { ico: 'bim-frame', label: 'Karkas', title: 'Dravo CAD: konstruksiya karkası', cad: ['karkas'] },
    sheets: { ico: 'bim-sheet', label: 'Vərəqlər', title: 'Dravo CAD: titleblock-lu vərəqlər', cad: ['sheets'] },
    cost: { ico: 'bim-cost', label: 'Smeta', title: 'Smeta: həcm və qiymət cədvəli (BIM paneli)' },
    ifc: { ico: 'bim-ifc', label: 'IFC', title: 'BIM modelini IFC4 faylı kimi yüklə' },
    package: { ico: 'bim-package', label: 'Paket', title: 'Layihə paketi (ZIP): eskiz, IFC, çertyojlar, vərəqlər, smeta, render' },
    architect: { ico: 'bim-architect', label: 'Memar AI', title: 'Dravo AI: BIM binasında dəyişikliyi sözlə istəyin (Dravo memarı icra edir)' },
    panel: { ico: 'bim-panel', label: 'BIM paneli', title: 'BIM panelini aç: qurma, çertyojlar, smeta, paket' },
  };
  const PRIMARY = ['wall', 'door', 'window', 'room', 'sync'];
  const GROUPS = [
    ['Çəkmə', ['column', 'dim', 'text', 'hatch', 'annotate']],
    ['Görünüş', ['plan', 'facade', 'section', 'karkas', 'sheets']],
    ['Təhvil', ['cost', 'ifc', 'package', 'architect', 'panel']],
  ];

  const dock = document.createElement('div');
  dock.className = 'sg-bim-dock';
  dock.setAttribute('role', 'toolbar');
  dock.setAttribute('aria-label', 'BIM alətləri');
  dock.hidden = true;
  const tag = document.createElement('span');
  tag.className = 'sg-bim-dock-tag';
  tag.textContent = 'BIM';
  const prim = document.createElement('div');
  prim.className = 'sg-dock-primary';
  for (const id of PRIMARY) prim.appendChild(btn({ id, ...TOOLS[id] }));
  const more = document.createElement('div');
  more.className = 'sg-bim-more';
  more.hidden = true;
  for (const [title, ids] of GROUPS) {
    const h = document.createElement('div');
    h.className = 'sg-bim-more-h';
    h.textContent = title;
    more.appendChild(h);
    for (const id of ids) more.appendChild(btn({ id, ...TOOLS[id], cls: 'sg-bim-more-btn', text: true }));
  }
  const moreBtn = btn({ id: 'more', ico: 'more-tools', label: 'Digər BIM alətləri' });
  moreBtn.classList.add('sg-dock-more');
  moreBtn.setAttribute('aria-expanded', 'false');
  const setMore = (open) => { more.hidden = !open; moreBtn.classList.toggle('is-open', open); moreBtn.setAttribute('aria-expanded', String(open)); };
  dock.append(more, tag, prim, moreBtn);
  document.body.appendChild(dock);
  dv.onStop(() => dock.remove());

  dock.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bim-tool]');
    if (!b) return;
    e.stopPropagation();
    if (b.dataset.bimTool === 'more') { setMore(more.hidden); return; }
    setMore(false);
    runTool(b.dataset.bimTool);
  });
  dv.listen(document, 'pointerdown', (e) => { if (!more.hidden && !dock.contains(e.target)) setMore(false); });

  // ---------------------------------------------------------------- view switch
  const sw = document.createElement('div');
  sw.className = 'sg-bvs';
  sw.setAttribute('role', 'group');
  sw.setAttribute('aria-label', 'Görünüş');
  sw.hidden = true;
  const VIEWS = [
    ['sketch', 'bim-view-sketch', 'Eskiz', 'İlkin eskiz: kütlələri dəyişin, sonra BIM-i yeniləyin'],
    ['model', 'bim-view-model', 'Model', '3D BIM modeli'],
    ['cad', 'bim-view-cad', 'CAD', 'Dravo CAD: planlar, fasadlar, kəsiklər, vərəqlər'],
    ['render', 'bim-view-render', 'Realistik', 'Foto-real render (WebGPU)'],
  ];
  for (const [id, ico, label, title] of VIEWS) {
    const b = btn({ id: 'view:' + id, ico, label, title, cls: 'sg-bvs-btn', text: true });
    b.dataset.view = id;
    const dot = document.createElement('i');
    dot.className = 'sg-bvs-dot';
    dot.hidden = true;
    b.appendChild(dot);
    sw.appendChild(b);
  }
  // the way into Dravo BIM (its panel) sits with the views: the header keeps only what is app-wide
  const bimBtn = btn({ id: 'panel', ico: TOOLS.panel.ico, label: 'BIM', title: 'Dravo BIM: eskizdən bina, çertyojlar, IFC və smeta', cls: 'sg-bvs-btn sg-bvs-bim', text: true });
  sw.appendChild(bimBtn);
  const syncChip = btn({ id: 'sync', ico: 'bim-sync', label: 'Eskiz dəyişib · BIM-i yenilə', title: 'Eskiz BIM qurulandan sonra dəyişib: binanı yeni eskizdən yenidən qur', cls: 'sg-bim-sync', text: true });
  syncChip.hidden = true;
  sw.appendChild(syncChip);
  const subBar = document.createElement('div');
  subBar.className = 'sg-cad-subs';
  subBar.hidden = true;
  for (const [id, label] of Object.entries(CAD_SUBS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.cadSub = id;
    b.textContent = label;
    subBar.appendChild(b);
  }
  document.body.append(sw);
  dv.onStop(() => sw.remove());
  sw.addEventListener('click', (e) => {
    const b = e.target.closest('[data-view], [data-bim-tool="sync"], [data-bim-tool="panel"]');
    if (!b) return;
    if (b.dataset.view) (viewOff.has(b.dataset.view) ? go(b.dataset.view) : dv.views.set(b.dataset.view).catch(() => {}));
    else runTool(b.dataset.bimTool);
  });

  // the views are the kernel's (dravo.views): the AI and other features switch them the same way. Model and Realistik are
  // always there; Eskiz and CAD while there is a building
  const WITH_BUILDING = new Set(['sketch', 'cad']);
  const viewOff = new Map();
  function registerViews(present) {
    VIEWS.forEach(([id, , label], i) => {
      const want = present || !WITH_BUILDING.has(id);
      if (want && !viewOff.has(id)) viewOff.set(id, dv.views.register({ id, label, order: 10 * (i + 1), enter: (o) => setMode(id, o?.sub) }));
      if (!want && viewOff.has(id)) { viewOff.get(id)(); viewOff.delete(id); }
    });
    dv.views.set(st.mode, { already: true });
  }
  dv.onStop(() => { for (const off of viewOff.values()) off(); viewOff.clear(); });
  // other features' views in the same switch (Dravo Factory, Dravo Kitchen…): their own kernel views, their own button
  const extViews = new Set();
  function addView({ id, ico, label, title }) {
    const b = btn({ id: 'view:' + id, ico, label, title, cls: 'sg-bvs-btn sg-bvs-ext', text: true });
    b.dataset.view = id;
    sw.insertBefore(b, bimBtn);
    extViews.add(id);
    paint();
    return () => { b.remove(); extViews.delete(id); };
  }
  dv.onStop(dv.bus.on('view.changed', () => paint()));
  const go = (id, opts = {}) => (viewOff.has(id) ? dv.views.set(id, opts) : Promise.resolve(null));

  // ---------------------------------------------------------------- Dravo CAD
  const cadBox = document.createElement('div');
  cadBox.className = 'sg-cad';
  cadBox.hidden = true;
  const cadHead = document.createElement('div');
  cadHead.className = 'sg-cad-head';
  const brand = document.createElement('div');
  brand.className = 'sg-cad-brand';
  brand.append(icon('bim-view-cad'));
  brand.insertAdjacentHTML('beforeend', '<b>Dravo</b><span>CAD</span>');
  cadHead.append(brand, subBar);
  subBar.hidden = false;
  const frame = document.createElement('iframe');
  frame.className = 'sg-cad-frame';
  frame.title = 'Dravo CAD';
  cadBox.append(cadHead, frame);
  document.body.appendChild(cadBox);
  dv.onStop(() => cadBox.remove());
  subBar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cad-sub]');
    if (b) cadShow(b.dataset.cadSub);
  });

  // ---- the Dravo CAD bridge, v1 (dravo-cad-embed.js): messages only, so the studio can move to an origin of its own ----
  //   to the frame:   { dravoCad: 1, cmd: 'show', sub } · { cmd: 'tool', sub, act, id } · { cmd: 'theme', theme } · { cmd: 'reload', sub }
  //   from the frame: { dravoCad: 1, type: 'ready' | 'state', view, active: [tool ids] } · { type: 'changed' } · { type: 'reply', id, ok }
  const themeOf = () => (document.documentElement.dataset.space === 'model' ? 'dark' : 'light');
  const cadUrl = (sub) => `/cad/#${encodeURIComponent(sub || 'plan')}&theme=${themeOf()}`;
  const cadPost = (msg) => { try { frame.contentWindow?.postMessage({ dravoCad: CAD_PROTO, ...msg }, location.origin); } catch {} };
  let readyWaiters = [];
  let viewWaiters = [];
  const asks = new Map();
  let askSeq = 0;
  dv.listen(window, 'message', (e) => {
    const d = e.data;
    if (e.origin !== location.origin || e.source !== frame.contentWindow || d?.dravoCad !== CAD_PROTO) return;
    if (d.type === 'ready' || d.type === 'state') {
      if (typeof d.view === 'string' || d.view === null) st.cadView = d.view;
      if (Array.isArray(d.active)) st.cadTools = d.active.filter((x) => typeof x === 'string');
    }
    if (d.type === 'ready') {
      st.cadReady = true;
      B.version().then((v) => { st.cadVersion = v; });
      for (const done of readyWaiters.splice(0)) done(true);
    }
    if (d.type === 'changed') st.cadDirty = true;
    if (d.type === 'reply') asks.get(d.id)?.(d);
    for (const w of viewWaiters.slice()) if (w.sub === st.cadView) w.done(true);
    paint();
  });
  const themeWatch = new MutationObserver(() => cadPost({ cmd: 'theme', theme: themeOf() }));
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-space'] });
  dv.onStop(() => themeWatch.disconnect());

  /** Resolves true once the frame said it is ready, false after `timeout` ms. */
  function cadReadyP(timeout = 15000) {
    if (st.cadReady) return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = (ok) => { clearTimeout(t); readyWaiters = readyWaiters.filter((f) => f !== done); resolve(ok); };
      const t = setTimeout(() => done(false), timeout);
      readyWaiters.push(done);
    });
  }
  /** Resolves true once the frame says it shows `sub`, false after `timeout` ms. */
  function cadViewP(sub, timeout = 4000) {
    if (st.cadView === sub) return Promise.resolve(true);
    return new Promise((resolve) => {
      const w = { sub, done: (ok) => { clearTimeout(t); viewWaiters = viewWaiters.filter((x) => x !== w); resolve(ok); } };
      const t = setTimeout(() => w.done(false), timeout);
      viewWaiters.push(w);
    });
  }
  /** A command the frame answers ({ ok }), or null when it did not answer in time. */
  function cadAsk(msg, timeout = 8000) {
    const id = ++askSeq;
    return new Promise((resolve) => {
      const t = setTimeout(() => { asks.delete(id); resolve(null); }, timeout);
      asks.set(id, (r) => { clearTimeout(t); asks.delete(id); resolve(r); });
      cadPost({ ...msg, id });
    });
  }
  async function cadOpen(sub) {
    cadBox.hidden = false;
    document.body.classList.add('sg-cad-on');
    place();
    // the Dravo loader over the CAD box until the studio is ready and on the view asked for
    const wait = dv.busy(st.cadReady ? 'Dravo CAD görünüşü açır…' : 'Dravo CAD yüklənir…', { scope: cadBox });
    try {
      const v = await B.version();
      if (!frame.getAttribute('src')) { st.cadReady = false; frame.src = cadUrl(sub); }
      else if (st.cadReady && v !== null && st.cadVersion !== null && v !== st.cadVersion && !st.cadDirty) {
        // the building changed outside (a rebuild, the AI): the studio reloads it
        st.cadReady = false;
        wait.label('Dravo CAD binanı yeniləyir…');
        cadPost({ cmd: 'reload', sub: sub || st.cadView || 'plan' });
      }
      const ok = await cadReadyP();
      if (ok && sub && st.cadView !== sub) { cadPost({ cmd: 'show', sub }); await cadViewP(sub); }
      return ok;
    } finally { wait.done(); }
  }
  function cadClose() {
    cadBox.hidden = true;
    document.body.classList.remove('sg-cad-on');
  }
  async function cadShow(sub) {
    await cadOpen(sub);
    paint();
  }
  /** Open CAD on a view and switch its tool on: the frame waits for its own dock and says whether the tool took. */
  async function cadTool(sub, act) {
    if (st.mode !== 'cad') await go('cad', { sub });
    if (!(await cadOpen(sub))) { say('Dravo CAD açılmadı: Dravo BIM işləmir.'); return; }
    if (!act) return;
    const r = await cadAsk({ cmd: 'tool', sub, act });
    if (!r?.ok) say('Bu alət hazırda əlçatan deyil.');
    paint();
  }

  // ---------------------------------------------------------------- sketch ↔ model ↔ CAD
  const bimInst = () => { for (const [id, i] of mc.model.root.insts) if (B.isBim(i.name)) return [id, i]; return null; };
  /** The sketch: what the building was read from (this session), else the masses the building hid. */
  function sketchIds() {
    const root = mc.model.root;
    if (st.sketchIds) return st.sketchIds.filter((id) => root.insts.has(id));
    const kept = dv.project.get()?.sketchIds;
    if (Array.isArray(kept) && kept.length) { st.sketchIds = kept; return kept.filter((id) => root.insts.has(id)); }
    const ids = [...root.insts].filter(([, i]) => !B.isBim(i.name) && i.hidden).map(([id]) => id);
    st.sketchIds = ids;
    return ids;
  }
  /** What the sketch is now: the masses (not the building) with their placement and points. */
  function sketchSig() {
    const root = mc.model.root;
    let h = 0, n = 0;
    const add = (v) => { h = (h * 31 + Math.round(v * 1000)) | 0; };
    const walk = (def, depth) => {
      for (const p of def.verts.values()) { add(p[0]); add(p[1]); add(p[2]); n++; }
      if (depth < 6) for (const i of def.insts.values()) { for (const x of i.m) add(x); const d = mc.model.defs.get(i.def); if (d) walk(d, depth + 1); }
    };
    for (const p of root.verts.values()) { add(p[0]); add(p[1]); add(p[2]); n++; }
    for (const [, i] of root.insts) {
      if (B.isBim(i.name)) continue;
      for (const x of i.m) add(x);
      const d = mc.model.defs.get(i.def);
      if (d) walk(d, 1);
    }
    return `${n}:${h}`;
  }
  /** Which of the two is on screen (an undoable change, so Ctrl+Z brings the other back too). */
  function showLayer(which) {
    const bim = bimInst();
    if (!bim) return;
    const ids = sketchIds();
    const wantBimHidden = which === 'sketch';
    const root = mc.model.root;
    const needs = bim[1].hidden !== wantBimHidden || ids.some((id) => !!root.insts.get(id)?.hidden !== !wantBimHidden);
    if (!needs) return;
    mc.model.change(which === 'sketch' ? 'Görünüş: Eskiz' : 'Görünüş: Model', (m) => {
      const b = m.root.insts.get(bim[0]);
      if (b) b.hidden = wantBimHidden;
      for (const id of ids) { const s = m.root.insts.get(id); if (s) s.hidden = !wantBimHidden; }
    }, [mc.model.root.id]);
    mc.host.changed();
    mc.view.invalidate?.();
  }
  async function pullCad() {
    const v = await B.version();
    // the version the building in the scene came from: this session's build, else what the file kept; unknown → only on a CAD edit
    const imported = B.state.built?.version ?? B.saved()?.version ?? null;
    if (!st.cadDirty && (v === null || imported === null || v === imported)) return;
    say('Dravo CAD dəyişiklikləri 3D modelə gətirilir…');
    const r = await B.reimport();
    st.cadDirty = false;
    st.cadVersion = v;
    say(r.ok ? 'Model Dravo CAD-dakı son vəziyyətə yeniləndi.' : r.error);
  }

  /** The kernel's views call this (one switch at a time: a second waits for the first). */
  let chain = Promise.resolve();
  const setMode = (mode, sub) => (chain = chain.then(() => doSetMode(mode, sub), () => doSetMode(mode, sub)));
  async function doSetMode(mode, sub) {
    st.busy = true;
    try {
      const Rz = R();
      if (mode === 'cad') {
        if (Rz?.isEnabled()) Rz.disable();
        st.mode = 'cad';
        paint();
        await cadOpen(sub || st.cadView || 'plan');
        return;
      }
      const wasCad = st.mode === 'cad';
      cadClose();
      st.mode = mode;
      paint();
      if (st.present) {
        if (wasCad || mode !== 'sketch') await pullCad().catch(() => {});
        showLayer(mode === 'sketch' ? 'sketch' : 'model');
      }
      if (mode === 'render') { if (!Rz?.isEnabled()) Rz?.enable({ sky: 'daylight', ground: 'brushed_concrete_04', rayTracing: true }); }
      else if (Rz?.isEnabled()) Rz.disable();
    } finally {
      st.busy = false;
      place();
      paint();
    }
  }

  async function rebuild() {
    const changed = st.sketchSig && sketchSig() !== st.sketchSig;
    if (!changed) {
      say('Eskiz dəyişməyib: model Dravo BIM-dən yenidən gətirilir…');
      const r = await B.reimport();
      say(r.ok ? 'Model yeniləndi.' : r.error);
      return;
    }
    const cur = await B.version();
    if (st.builtVersion !== null && cur !== null && cur !== st.builtVersion
      && !(await dv.confirm('BIM binası eskizdən yenidən qurulacaq. Dravo CAD-da və ya memarla edilən dəyişikliklər itəcək. Davam edilsin?', { ok: 'Yenidən qur', danger: true }))) return;
    if (st.mode === 'cad') await go('model');
    // the sketch must be visible to be read
    showLayer('sketch');
    try {
      await B.ai.build(st.lastKind === 'concept' ? { mode: 'concept' } : {});
      await go('model');
    } catch (e) {
      say(e.message || String(e));
    }
  }

  async function runTool(id) {
    const t = TOOLS[id];
    if (!t) return;
    if (t.cad) { await cadTool(t.cad[0], t.cad[1]); return; }
    if (id === 'sync') { await rebuild(); return; }
    if (id === 'cost') { B.open(); B.showTab('cost'); return; }
    if (id === 'panel') { B.open(); return; }
    if (id === 'ifc') { try { await B.ai.ifc(); } catch (e) { say(e.message); } return; }
    if (id === 'package') { try { await B.ai.package(); } catch (e) { say(e.message); } return; }
    if (id === 'architect') dv.use('ai-chat')?.draft('Dravo memarına de: ');
  }

  const say = (t) => { try { mc.print?.(t); } catch {} };

  // ---------------------------------------------------------------- on screen
  function paint() {
    const cur = extViews.has(dv.views.current()) ? dv.views.current() : st.mode;
    for (const b of sw.querySelectorAll('[data-view]')) {
      const on = b.dataset.view === cur;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    const sketchChanged = !!(st.sketchSig && sketchSig() !== st.sketchSig);
    syncChip.hidden = !sketchChanged;
    sw.querySelector('[data-view="sketch"] .sg-bvs-dot').hidden = !sketchChanged;
    sw.querySelector('[data-view="model"] .sg-bvs-dot').hidden = !st.cadDirty;
    const sub = st.mode === 'cad' ? st.cadView : null;
    for (const b of subBar.querySelectorAll('[data-cad-sub]')) b.classList.toggle('is-on', b.dataset.cadSub === sub);
    const active = st.mode === 'cad' ? st.cadTools : [];
    for (const b of dock.querySelectorAll('[data-bim-tool]')) {
      const t = TOOLS[b.dataset.bimTool];
      b.classList.toggle('is-active', !!(t?.cad?.[1] && active.includes(t.cad[1]) && t.cad[0] === sub));
    }
  }

  /** Where things go: the switch over the viewport's top, the dock left of the bottom dock (right side in CAD). */
  function place() {
    // the canvas fills the window: the work area is between the tool bar and the status bar
    const top = document.querySelector('.mc-tools')?.getBoundingClientRect().bottom || 0;
    const foot = document.querySelector('footer.mc-status')?.getBoundingClientRect().top || innerHeight;
    // the realistic view's bar has the same place: the switch goes under it
    const hb = R()?.hudBox?.() || null;
    sw.style.top = `${Math.round(hb && hb.height ? hb.bottom + 8 : top + 10)}px`;
    sw.style.left = '50%';
    cadBox.style.top = `${Math.round(top)}px`;
    cadBox.style.bottom = `${Math.max(0, Math.round(innerHeight - foot))}px`;
    const main = document.querySelector('.sg-bottom-dock');
    const m = main && !document.body.classList.contains('sg-cad-on') ? main.getBoundingClientRect() : null;
    if (m && m.width) {
      dock.style.left = `${Math.max(8, Math.round(m.left - 10 - dock.offsetWidth))}px`;
      dock.style.right = '';
      dock.style.bottom = `${Math.round(innerHeight - m.bottom)}px`;
    } else {
      dock.style.left = '';
      dock.style.right = '16px';
      dock.style.bottom = `${Math.round(innerHeight - foot + 14)}px`;
    }
  }

  /** What the studio keeps with the file: the sketch the building came from, to tell when it changed after a reopen. */
  const remember = () => dv.project.set({ sketchIds: st.sketchIds || [], sketchSig: st.sketchSig, builtVersion: st.builtVersion, lastKind: st.lastKind });

  dv.onStop(dv.bus.on('bim.built', (d) => {
    st.sketchIds = (d?.read || []).slice();
    st.lastKind = d?.kind ?? null;
    st.builtVersion = d?.version ?? null;
    st.cadDirty = false;
    // the sketch as it was read (the building hid it: read it as it is in the model)
    st.sketchSig = sketchSig();
    remember();
    refresh();
    if (viewOffs.length && dv.views.current() !== 'model') go('model');
    else { st.mode = 'model'; paint(); }
  }));
  dv.onStop(dv.bus.on('bim.imported', () => { st.cadDirty = false; refresh(); }));
  dv.onStop(dv.bus.on('model.changed', () => refresh()));
  dv.onStop(dv.bus.on('project.fresh', () => {
    // another file: what the studio knew was about the last one
    Object.assign(st, { sketchIds: null, sketchSig: null, builtVersion: null, lastKind: null, cadDirty: false });
    st.present = !bimInst();   // so refresh() sees a change and sets up again
    refresh();
  }));
  // the Realistik view turned on or off elsewhere (its own bar, the welcome screen, the AI): the switch follows
  dv.onStop(dv.bus.on('realistic.changed', ({ on } = {}) => {
    if (!on && st.mode === 'render') go('model');
    else if (on && st.mode !== 'render' && st.mode !== 'cad') go('render');
    else { place(); paint(); }
  }));

  /** The building came or went, the sketch changed: the dock, the switch and the views follow. */
  function refresh() {
    const present = !!bimInst();
    if (present !== st.present) {
      st.present = present;
      dock.hidden = !present;
      if (present) {
        if (R()?.isEnabled()) st.mode = 'render';
        registerViews(true);
        if (st.sketchSig === null) {
          const kept = dv.project.get();
          sketchIds();
          st.sketchSig = kept?.sketchSig ?? sketchSig();
          st.builtVersion = kept?.builtVersion ?? B.state.built?.version ?? null;
          st.lastKind = kept?.lastKind ?? st.lastKind;
        }
      } else {
        cadClose();
        st.mode = R()?.isEnabled() ? 'render' : 'model';
        registerViews(false);
      }
    }
    for (const id of WITH_BUILDING) sw.querySelector(`[data-view="${id}"]`).hidden = !present;
    place();
    paint();
  }
  // where things go follows the window and the bars it sits by (no timer)
  dv.listen(window, 'resize', place);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => place());
    for (const sel of ['.sg-bottom-dock', '.mc-tools', 'footer.mc-status']) { const el = document.querySelector(sel); if (el) ro.observe(el); }
    dv.onStop(() => ro.disconnect());
  }
  // the switch is always there (Model · Realistik · BIM; Eskiz and CAD with a building)
  sw.hidden = false;
  st.mode = R()?.isEnabled() ? 'render' : 'model';
  registerViews(false);
  refresh();

  // what the other features use: dv.use('studio') (the AI's studio_view)
  dv.provide({ setMode: (mode, sub) => go(mode, { sub }), runTool, state: st, cadView: () => st.cadView, sketchSig, addView, place: () => place() });
  return () => { cadClose(); for (const done of readyWaiters.splice(0)) done(false); for (const w of viewWaiters.slice()) w.done(false); };
}

if (typeof document !== 'undefined') dravo.feature({ id: 'studio', requires: ['bim'], activate: activateStudio });
