/* Dravo BIM studio: once a BIM building (3DGEN) is in the scene, the scene grows
   - a BIM tool dock left of the bottom dock: five main tools, the others in a box above it;
   - Dravo CAD: the 3DGEN drawing studio (plans, facades, sections, frame, sheets) in Dravo's look, over the viewport;
   - a view switch Eskiz · Model · CAD · Realistik, and the links between them kept current:
     an edit in Dravo CAD is brought back into the 3D model, a changed sketch offers to rebuild the building. */

const ICON_BASE = '/assets/dravo-icons';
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

function initStudio() {
  const mc = window.modelcraft;
  const B = window.dravoBim;
  if (!mc || !B) { setTimeout(initStudio, 300); return; }
  const BIM_NAME = B.BIM_NAME;
  const st = {
    mode: 'model', present: false, sketchIds: null, sketchSig: null, builtVersion: null, lastKind: null,
    cadDirty: false, cadVersion: null, cadReady: false, busy: false,
  };

  // ---------------------------------------------------------------- tools
  /** The CAD tool ids are the 3DGEN studio's own (its tool dock's data-act). */
  const TOOLS = {
    wall: { ico: 'bim-wall', label: 'Divar', title: 'Divar: Dravo CAD planında iki nöqtə ilə divar çəkin', cad: ['plan', 'cad:wall'] },
    door: { ico: 'bim-door', label: 'Qapı', title: 'Qapı: Dravo CAD planında divara klikləyin', cad: ['plan', 'cad:door'] },
    window: { ico: 'bim-window', label: 'Pəncərə', title: 'Pəncərə: Dravo CAD planında divara klikləyin', cad: ['plan', 'cad:window'] },
    room: { ico: 'bim-room', label: 'Otaq', title: 'Otaq: divarlarla qapalı sahəyə klikləyin', cad: ['plan', 'cad:room'] },
    sync: { ico: 'bim-sync', label: 'Yenilə', title: 'Yenilə: eskiz dəyişibsə BIM-i eskizdən yenidən qur, yoxsa modeli 3DGEN-dən yenidən gətir' },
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
    architect: { ico: 'bim-architect', label: 'Memar AI', title: 'Dravo AI: BIM binasında dəyişikliyi sözlə istəyin (3DGEN memarı icra edir)' },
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

  dock.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bim-tool]');
    if (!b) return;
    e.stopPropagation();
    if (b.dataset.bimTool === 'more') { setMore(more.hidden); return; }
    setMore(false);
    runTool(b.dataset.bimTool);
  });
  document.addEventListener('pointerdown', (e) => { if (!more.hidden && !dock.contains(e.target)) setMore(false); });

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
  sw.addEventListener('click', (e) => {
    const b = e.target.closest('[data-view], [data-bim-tool="sync"]');
    if (!b) return;
    if (b.dataset.view) setMode(b.dataset.view);
    else runTool('sync');
  });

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
  subBar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cad-sub]');
    if (b) cadShow(b.dataset.cadSub);
  });

  const cadWin = () => { try { return frame.contentWindow?.dravoCad ? frame.contentWindow : null; } catch { return null; } };
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== frame.contentWindow || !e.data?.dravoCad) return;
    if (e.data.dravoCad === 'ready') { st.cadReady = true; B.version().then((v) => { st.cadVersion = v; }); }
    if (e.data.dravoCad === 'changed') { st.cadDirty = true; paint(); }
  });
  function cadReadyP(timeout = 15000) {
    return new Promise((resolve) => {
      const t0 = performance.now();
      const tick = () => {
        const w = cadWin();
        if (w && w.dravoCad.isReady()) resolve(w);
        else if (performance.now() - t0 > timeout) resolve(null);
        else setTimeout(tick, 120);
      };
      tick();
    });
  }
  async function cadOpen(sub) {
    cadBox.hidden = false;
    document.body.classList.add('sg-cad-on');
    place();
    const v = await B.version();
    if (!frame.src) { st.cadReady = false; frame.src = '/cad/#' + (sub || 'plan'); }
    else if (st.cadReady && v !== null && st.cadVersion !== null && v !== st.cadVersion && !st.cadDirty) {
      // the building changed outside (a rebuild, the AI): the studio reloads it
      st.cadReady = false;
      frame.contentWindow.location.hash = sub || cadWin()?.dravoCad.view() || 'plan';
      frame.contentWindow.location.reload();
    }
    const w = await cadReadyP();
    if (w && sub) w.dravoCad.show(sub);
    return w;
  }
  function cadClose() {
    cadBox.hidden = true;
    document.body.classList.remove('sg-cad-on');
  }
  async function cadShow(sub) {
    const w = await cadOpen(sub);
    if (w) w.dravoCad.show(sub);
    paint();
  }
  /** Open CAD on a view and switch its tool on (its dock is drawn after the view: tried for a moment). */
  async function cadTool(sub, act) {
    if (st.mode !== 'cad') await setMode('cad', sub);
    const w = await cadOpen(sub);
    if (!w) { say('Dravo CAD açılmadı: 3DGEN işləmir.'); return; }
    if (w.dravoCad.view() !== sub) w.dravoCad.show(sub);
    if (!act) return;
    // the studio draws the view, then its dock, then sets its own tool: click once it is settled, and check it took
    const isOn = () => { try { return !!w.document.querySelector(`#toolbar [data-act="${act}"].is-on`); } catch { return false; } };
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 200));
      if (w.dravoCad.view() !== sub) continue;
      if (isOn()) { paint(); return; }
      if (i >= 2) w.dravoCad.tool(act);
    }
    if (!isOn()) say('Bu alət hazırda əlçatan deyil.');
  }

  // ---------------------------------------------------------------- sketch ↔ model ↔ CAD
  const bimInst = () => { for (const [id, i] of mc.model.root.insts) if (String(i.name || '').startsWith(BIM_NAME)) return [id, i]; return null; };
  /** The sketch: what the building was read from (this session), else the masses the building hid. */
  function sketchIds() {
    const root = mc.model.root;
    if (st.sketchIds) return st.sketchIds.filter((id) => root.insts.has(id));
    const ids = [...root.insts].filter(([, i]) => !String(i.name || '').startsWith(BIM_NAME) && i.hidden).map(([id]) => id);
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
      if (String(i.name || '').startsWith(BIM_NAME)) continue;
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
    const imported = B.state.built?.version ?? null;
    if (!st.cadDirty && (v === null || v === imported)) return;
    say('Dravo CAD dəyişiklikləri 3D modelə gətirilir…');
    const r = await B.reimport();
    st.cadDirty = false;
    st.cadVersion = v;
    say(r.ok ? 'Model Dravo CAD-dakı son vəziyyətə yeniləndi.' : r.error);
  }

  async function setMode(mode, sub) {
    if (st.busy) return;
    st.busy = true;
    try {
      const R = window.dravoRealistic;
      if (mode === 'cad') {
        if (R?.isEnabled()) R.disable();
        st.mode = 'cad';
        paint();
        await cadOpen(sub || cadWin()?.dravoCad.view() || 'plan');
        return;
      }
      const wasCad = st.mode === 'cad';
      cadClose();
      st.mode = mode;
      paint();
      if (wasCad || mode !== 'sketch') await pullCad().catch(() => {});
      showLayer(mode === 'sketch' ? 'sketch' : 'model');
      if (mode === 'render') { if (!R?.isEnabled()) R?.enable({ sky: 'daylight', ground: 'brushed_concrete_04', rayTracing: true }); }
      else if (R?.isEnabled()) R.disable();
    } finally {
      st.busy = false;
      paint();
    }
  }

  async function rebuild() {
    const changed = st.sketchSig && sketchSig() !== st.sketchSig;
    if (!changed) {
      say('Eskiz dəyişməyib: model 3DGEN-dən yenidən gətirilir…');
      const r = await B.reimport();
      say(r.ok ? 'Model yeniləndi.' : r.error);
      return;
    }
    const cur = await B.version();
    if (st.builtVersion !== null && cur !== null && cur !== st.builtVersion
      && !confirm('BIM binası eskizdən yenidən qurulacaq. Dravo CAD-da və ya memarla edilən dəyişikliklər itəcək. Davam edilsin?')) return;
    if (st.mode === 'cad') await setMode('model');
    // the sketch must be visible to be read
    showLayer('sketch');
    try {
      await B.ai.build(st.lastKind === 'concept' ? { mode: 'concept' } : {});
      await setMode('model');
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
    if (id === 'architect') {
      window.dispatchEvent(new CustomEvent('dravo-toggle-ai'));
      setTimeout(() => {
        const inp = document.querySelector('[data-ai-input]');
        if (inp) { inp.value = '3DGEN memarına de: '; inp.focus(); }
      }, 80);
    }
  }

  const say = (t) => { try { mc.print?.(t); } catch {} };

  // ---------------------------------------------------------------- on screen
  function paint() {
    for (const b of sw.querySelectorAll('[data-view]')) {
      const on = b.dataset.view === st.mode;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    const sketchChanged = !!(st.sketchSig && sketchSig() !== st.sketchSig);
    syncChip.hidden = !sketchChanged;
    sw.querySelector('[data-view="sketch"] .sg-bvs-dot').hidden = !sketchChanged;
    sw.querySelector('[data-view="model"] .sg-bvs-dot').hidden = !st.cadDirty;
    const w = st.mode === 'cad' ? cadWin() : null;
    const sub = w?.dravoCad.view();
    for (const b of subBar.querySelectorAll('[data-cad-sub]')) b.classList.toggle('is-on', b.dataset.cadSub === sub);
    let active = [];
    try { active = w ? [...w.document.querySelectorAll('#toolbar [data-act].is-on')].map((x) => x.dataset.act) : []; } catch {}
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
    const hud = document.querySelector('.sg-rt-hud');
    const hb = hud && hud.offsetParent ? hud.getBoundingClientRect() : null;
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

  window.addEventListener('dravo-bim-built', (e) => {
    st.sketchIds = (e.detail.read || []).slice();
    st.lastKind = e.detail.kind;
    st.builtVersion = e.detail.version ?? null;
    st.cadDirty = false;
    st.mode = 'model';
    // the sketch as it was read (the building hid it: read it as it is in the model)
    st.sketchSig = sketchSig();
    paint();
  });
  window.addEventListener('dravo-bim-imported', () => { st.cadDirty = false; paint(); });

  function tick() {
    const present = !!bimInst();
    if (present !== st.present) {
      st.present = present;
      dock.hidden = !present;
      sw.hidden = !present;
      if (present && st.sketchSig === null) { sketchIds(); st.sketchSig = sketchSig(); st.builtVersion = B.state.built?.version ?? null; }
      if (!present) { cadClose(); st.mode = 'model'; }
    }
    if (!present) return;
    const R = window.dravoRealistic;
    if (st.mode === 'render' && R && !R.isEnabled()) st.mode = 'model';
    if (st.mode !== 'render' && st.mode !== 'cad' && R?.isEnabled()) st.mode = 'render';
    place();
    paint();
  }
  setInterval(tick, 700);
  addEventListener('resize', place);
  tick();

  window.dravoBimStudio = { setMode, runTool, state: st, cadWindow: cadWin, sketchSig };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(initStudio, 400));
else setTimeout(initStudio, 400);
