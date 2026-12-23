/* Dravo BIM studio: once a BIM building (Dravo BIM) is in the scene, the scene grows
   - a BIM tool dock left of the bottom dock: five main tools, the others in a box above it;
   - Dravo CAD: the Dravo BIM drawing studio (plans, facades, sections, frame, sheets) in Dravo's look, over the viewport;
   - two views in the shared view switch (dravo-viewbar.js), Eskiz and CAD, and the links between them kept current:
     an edit in Dravo CAD is brought back into the 3D model, a changed sketch offers to rebuild the building.
   A kernel feature of the Dravo BIM package (addon.json): its views are the kernel's (dravo.views), what it shows follows the
   model's own events (no polling), and Dravo CAD is driven only through its versioned postMessage bridge (cad-embed.js). */
import { dravo } from '../../kernel.js';
import { iconEl } from '../../../dravo-core.js';

/** The Dravo CAD bridge's version (cad-embed.js speaks the same). */
const CAD_PROTO = 1;
const CAD_SUBS = { plan: 'Plan', facade: 'Fasad', section: 'Kəsik', karkas: 'Karkas', interior: 'İnteryer', '3d': '3D', sheets: 'Vərəq' };

/** A Dravo two-tone icon (the same pack and CSS as the rest of the UI). */
/** The shared core's one icon (dravo-core.js). */
const icon = (name) => iconEl(name);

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
  const V = dv.use('viewbar');   // the shared view switch (dravo-viewbar.js): Eskiz and CAD are this add-on's views in it
  const st = {
    present: false, sketchIds: null, sketchSig: null, builtVersion: null, lastKind: null,
    cadDirty: false, cadVersion: null, cadHold: null, cadReady: false, busy: false, cadView: null, cadTools: [],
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
    cost: { ico: 'bim-cost', label: 'Smeta', title: 'Dravo Smeta: binanın həcmləri və qiyməti', addon: 'smeta' },
    ifc: { ico: 'bim-ifc', label: 'IFC', title: 'BIM modelini IFC4 faylı kimi yüklə' },
    package: { ico: 'bim-package', label: 'Paket', title: 'Layihə paketi (ZIP): eskiz, IFC, çertyojlar, vərəqlər, smeta, render' },
    architect: { ico: 'bim-architect', label: 'Memar AI', title: 'Dravo AI: BIM binasında dəyişikliyi sözlə istəyin (Dravo memarı icra edir)' },
    panel: { ico: 'bim-panel', label: 'BIM paneli', title: 'BIM panelini aç: qurma, çertyojlar, paket' },
  };
  const PRIMARY = ['wall', 'door', 'window', 'room', 'sync'];
  const GROUPS = [
    ['Çəkmə', ['column', 'dim', 'text', 'hatch', 'annotate']],
    ['Görünüş', ['plan', 'facade', 'section', 'karkas', 'sheets']],
    ['Təhvil', ['cost', 'ifc', 'package', 'architect', 'panel']],
  ];

  const dock = document.createElement('div');
  dock.className = 'sg-bim-dock';
  dock.dataset.addon = 'bim';
  dock.setAttribute('role', 'toolbar');
  dock.setAttribute('aria-label', 'BIM alətləri');
  dock.hidden = true;
  const tag = document.createElement('span');
  tag.className = 'sg-bim-dock-tag';
  tag.textContent = 'BIM';
  const prim = document.createElement('div');
  prim.className = 'sg-dock-primary';
  for (const id of PRIMARY) prim.appendChild(btn({ id, ...TOOLS[id] }));
  const mode = () => dv.views.current();
  const more = document.createElement('div');
  more.className = 'sg-bim-more';
  more.hidden = true;
  for (const [title, ids] of GROUPS) {
    const h = document.createElement('div');
    h.className = 'sg-bim-more-h';
    h.textContent = title;
    more.appendChild(h);
    for (const id of ids) {
      const b = more.appendChild(btn({ id, ...TOOLS[id], cls: 'sg-bim-more-btn', text: true })), of = TOOLS[id].addon;
      if (!of) continue;
      // another package's: there while that one is
      b.dataset.addon = of;
      const seen = () => { b.hidden = !dv.use(of); };
      seen();
      for (const ev of ['feature.active', 'feature.off']) dv.onStop(dv.bus.on(ev, seen));
    }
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
    press(b.dataset.bimTool);
  });
  dv.listen(document, 'pointerdown', (e) => { if (!more.hidden && !dock.contains(e.target)) setMore(false); });

  // ---------------------------------------------------------------- the views: Eskiz and CAD in the shared switch
  // the way into Dravo BIM (its panel) and the "sketch changed" chip sit with the views: the header keeps only what is app-wide
  const bimBtn = btn({ id: 'panel', ico: TOOLS.panel.ico, label: 'BIM', title: 'Dravo BIM: eskizdən bina, çertyojlar və IFC', cls: 'sg-bvs-btn sg-bvs-bim', text: true });
  bimBtn.dataset.addon = 'bim';
  const syncChip = btn({ id: 'sync', ico: 'bim-sync', label: 'Eskiz dəyişib · BIM-i yenilə', title: 'Eskiz BIM qurulandan sonra dəyişib: binanı yeni eskizdən yenidən qur', cls: 'sg-bim-sync', text: true });
  syncChip.dataset.addon = 'bim';
  syncChip.hidden = true;
  for (const b of [bimBtn, syncChip]) b.addEventListener('click', () => press(b.dataset.bimTool));
  dv.onStop(V.add(bimBtn, { order: 90 }));
  dv.onStop(V.add(syncChip, { order: 95 }));
  const subBar = document.createElement('div');
  subBar.className = 'sg-cad-subs';
  for (const [id, label] of Object.entries(CAD_SUBS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.cadSub = id;
    b.textContent = label;
    subBar.appendChild(b);
  }

  // the views are the kernel's (dravo.views): the switch, the AI and other features switch them the same way.
  // Eskiz and CAD are there while there is a building; each enters and leaves itself
  const VIEWS = {
    sketch: { label: 'Eskiz', icon: 'bim-view-sketch', title: 'İlkin eskiz: kütlələri dəyişin, sonra BIM-i yeniləyin', order: 10, addon: 'bim',
      enter: () => showLayer('sketch'),
      leave: async () => { await pullCad().catch(() => {}); showLayer('model'); } },
    cad: { label: 'CAD', icon: 'bim-view-cad', title: 'Dravo CAD: planlar, fasadlar, kəsiklər, vərəqlər', order: 30, addon: 'cad',
      enter: async (o) => { paint(); await cadOpen(o?.sub || st.cadView || 'plan'); place(); paint(); },
      leave: async () => { cadClose(); await pullCad().catch(() => {}); place(); } },
  };
  const viewOff = new Map();
  function registerViews(present) {
    for (const [id, v] of Object.entries(VIEWS)) {
      if (present && !viewOff.has(id)) viewOff.set(id, dv.views.register({ id, ...v }));
      if (!present && viewOff.has(id)) { viewOff.get(id)(); viewOff.delete(id); }
    }
  }
  dv.onStop(() => { for (const off of viewOff.values()) off(); viewOff.clear(); });
  dv.onStop(dv.bus.on('view.changed', () => { place(); paint(); }));
  const go = (id, opts = {}) => (dv.views.list().some((v) => v.id === id) ? dv.views.set(id, opts) : Promise.resolve(null));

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
    if (b) cadShow(b.dataset.cadSub).catch((x) => dv.notify(x?.message || String(x), { kind: 'warn' }));
  });

  // ---- the Dravo CAD bridge, v1 (cad-embed.js): messages only, so the studio can move to an origin of its own ----
  //   the frame's address carries the hold on this file's building (building.js); it sends it with every request of its own
  //   to the frame:   { dravoCad: 1, cmd: 'show', sub } · { cmd: 'tool', sub, act, id } · { cmd: 'theme', theme } · { cmd: 'reload', sub }
  //   from the frame: { dravoCad: 1, type: 'ready' | 'state', view, active: [tool ids] } · { type: 'changed' } · { type: 'touched' } (what the
  //                   file keeps may have changed) · { type: 'lost', hold } (the engine has another file's building) · { type: 'reply', id, ok }
  const themeOf = () => (document.documentElement.dataset.space === 'model' ? 'dark' : 'light');
  const cadUrl = (sub, hold) => `/cad/?hold=${encodeURIComponent(hold)}#${encodeURIComponent(sub || 'plan')}&theme=${themeOf()}`;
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
    if (d.type === 'changed' || d.type === 'touched') B.touched();
    if (d.type === 'lost' && d.hold === st.cadHold) {   // another tab's building is in the engine: this file's is opened again
      B.lose(d.hold);
      st.cadHold = null;
      if (!cadBox.hidden && !document.hidden) cadOpen(st.cadView || 'plan').catch(() => {});
    }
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
      const b = await B.building().catch((e) => { cadClose(); throw e; });
      if (!b) { cadClose(); throw new Error('Bu faylda binanın özü yoxdur. BIM panelində onu qurun və ya layihəyə gətirin.'); }
      const v = b.version, hold = await B.hold();
      if (st.cadHold !== hold) { st.cadReady = false; st.cadDirty = false; st.cadHold = hold; frame.src = cadUrl(sub || st.cadView, hold); }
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
    if (mode() !== 'cad') await go('cad', { sub });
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
    // the version the building in the scene came from (kept with the file); unknown → only on a CAD edit
    const imported = B.saved()?.version ?? null;
    if (!st.cadDirty && (v === null || imported === null || v === imported)) return;
    say('Dravo CAD dəyişiklikləri 3D modelə gətirilir…');
    const r = await B.reimport();
    st.cadDirty = false;
    st.cadVersion = v;
    say(r.ok ? 'Model Dravo CAD-dakı son vəziyyətə yeniləndi.' : r.error);
  }

  // saved while Dravo CAD is open: the scene in the file is the building in the file
  dv.onStop(dv.project.beforeSave(() => (st.cadDirty ? pullCad().catch((e) => say(e.message)) : null)));

  async function rebuild() {
    const changed = st.sketchSig && sketchSig() !== st.sketchSig;
    if (!changed && await B.building()) {   // a file with only the building's look: built again from its sketch
      say('Eskiz dəyişməyib: model Dravo BIM-dən yenidən gətirilir…');
      const r = await B.reimport();
      say(r.ok ? 'Model yeniləndi.' : r.error);
      return;
    }
    const cur = await B.version();
    if (st.builtVersion !== null && cur !== null && cur !== st.builtVersion
      && !(await dv.confirm('BIM binası eskizdən yenidən qurulacaq. Dravo CAD-da və ya memarla edilən dəyişikliklər itəcək. Davam edilsin?', { ok: 'Yenidən qur', danger: true }))) return;
    if (mode() === 'cad') await go('model');
    // the sketch must be visible to be read
    showLayer('sketch');
    try {
      await B.ai.build(st.lastKind === 'concept' ? { mode: 'concept' } : {});
      await go('model');
    } catch (e) {
      say(e.message || String(e));
    }
  }

  /** A tool by hand: what stops it is told (a file without its building, the engine not answering). */
  const press = (id) => runTool(id).catch((e) => dv.notify(e?.message || String(e), { kind: 'warn' }));
  async function runTool(id) {
    const t = TOOLS[id];
    if (!t) return;
    if (t.cad) { await cadTool(t.cad[0], t.cad[1]); return; }
    if (id === 'sync') { await rebuild(); return; }
    if (id === 'cost') { dv.use('smeta')?.open('estimate'); return; }
    if (id === 'panel') { B.open(); return; }
    if (id === 'ifc') { try { await B.ai.ifc(); } catch (e) { say(e.message); } return; }
    if (id === 'package') { try { await B.ai.package(); } catch (e) { say(e.message); } return; }
    if (id === 'architect') dv.use('ai-chat')?.draft('Dravo memarına de: ');
  }

  const say = (t) => { try { mc.print?.(t); } catch {} };

  // ---------------------------------------------------------------- on screen
  function paint() {
    const sketchChanged = !!(st.sketchSig && sketchSig() !== st.sketchSig);
    if (syncChip.hidden === sketchChanged) { syncChip.hidden = !sketchChanged; V.paint(); }
    V.mark('sketch', sketchChanged);
    V.mark('model', st.cadDirty);
    const sub = mode() === 'cad' ? st.cadView : null;
    for (const b of subBar.querySelectorAll('[data-cad-sub]')) b.classList.toggle('is-on', b.dataset.cadSub === sub);
    const active = mode() === 'cad' ? st.cadTools : [];
    for (const b of dock.querySelectorAll('[data-bim-tool]')) {
      const t = TOOLS[b.dataset.bimTool];
      b.classList.toggle('is-active', !!(t?.cad?.[1] && active.includes(t.cad[1]) && t.cad[0] === sub));
    }
  }

  /** Where things go: the CAD box between the tool bar and the status bar, the dock left of the bottom dock (right side in CAD). */
  function place() {
    // the canvas fills the window: the work area is between the tool bar and the status bar
    const top = document.querySelector('.mc-tools')?.getBoundingClientRect().bottom || 0;
    const foot = document.querySelector('footer.mc-status')?.getBoundingClientRect().top || innerHeight;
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
    if (mode() !== 'model') go('model');
    else paint();
  }));
  dv.onStop(dv.bus.on('bim.imported', () => { st.cadDirty = false; refresh(); }));
  dv.onStop(dv.bus.on('model.changed', () => refresh()));
  dv.onStop(dv.bus.on('project.fresh', () => {
    // another file: what the studio knew was about the last one
    Object.assign(st, { sketchIds: null, sketchSig: null, builtVersion: null, lastKind: null, cadDirty: false, cadHold: null, cadReady: false, cadVersion: null });
    st.present = !bimInst();   // so refresh() sees a change and sets up again
    refresh();
    if (bimInst() && !cadBox.hidden) cadOpen(st.cadView || 'plan').catch((e) => say(e.message));   // Dravo CAD goes on with the new file's building
  }));
  /** The building came or went, the sketch changed: the dock, the switch and the views follow. */
  function refresh() {
    const present = !!bimInst();
    if (present !== st.present) {
      st.present = present;
      dock.hidden = !present;
      if (present) {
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
        registerViews(false);   // the switch goes back to the model if it was on one of them
      }
    }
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
  refresh();

  // what the other features use: dv.use('studio') (the AI's studio_view)
  // ---- the addons: Dravo BIM and Dravo CAD (the Addon menu): their commands are the dock's tools ----
  const cmd = (id) => ({ id, label: TOOLS[id].label, icon: TOOLS[id].ico, title: TOOLS[id].title, run: async () => { await runTool(id); return { ok: true }; } });
  dv.addon({
    id: 'bim', title: 'Dravo BIM', icon: 'bim-panel', version: '1.0.0', workModes: ['bim'],
    description: 'Eskizdən bina: BIM modeli, IFC və layihə paketi; Dravo memarı (AI) dəyişiklikləri sözlə edir.',
    commands: ['panel', 'sync', 'ifc', 'package', 'architect'].map(cmd),
  });
  dv.addon({
    id: 'cad', title: 'Dravo CAD', icon: 'bim-view-cad', version: '1.0.0', workModes: ['bim'],
    description: 'Binanın çertyojları: planlar, fasadlar, kəsiklər, karkas, titleblock-lu vərəqlər; divar, qapı, pəncərə, otaq, ölçü.',
    commands: [{ id: 'open', label: 'Aç', icon: 'bim-view-cad', title: 'Dravo CAD-i aç', run: () => dv.views.set('cad') },
      ...['plan', 'facade', 'section', 'karkas', 'sheets', 'wall', 'door', 'window', 'room', 'column', 'dim', 'text', 'hatch', 'annotate'].map(cmd)],
  });
  dv.provide({ setMode: (m, sub) => go(m, { sub }), runTool, state: st, mode, cadView: () => st.cadView, sketchSig, place: () => place() });
  return () => { cadClose(); for (const done of readyWaiters.splice(0)) done(false); for (const w of viewWaiters.slice()) w.done(false); };
}

if (typeof document !== 'undefined') dravo.feature({ id: 'studio', requires: ['bim', 'viewbar'], activate: activateStudio });
