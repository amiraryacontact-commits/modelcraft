/* Dravo — the start screen
 * - Top: what the project is (3D model, house/BIM, interior/kitchen, furniture, steel, metal works, render, sculpt); each
 *   sets the units, the light and, on the unified screen, the work mode, and opens what that kind of work needs (the BIM panel, an add-on, Realistic). Below it a blank project in mm, cm or m.
 *   The choice is kept in the file (model.ext.welcome = {kind, country, currency, standard, measure, units}) so later
 *   features (and the AI) know what the project is and whose rules it follows.
 * - A full start page (not a popup): a nav on the left and sections — new project, recovery, recent projects, first
 *   settings (language, light or dark, country → units, currency, building standard), the country's norms and price
 *   lists — and provide.addSection({id, title, icon, order, render}) for features that bring their own.
 * - Recent projects with live 3D thumbnails (auto-saved in localStorage); replaces the old bottom-right tour toast
 * - Its look is the app's own: the theme's tokens (light or dark), plain surfaces, no picture, no glass (dravo/dravo.css)
 */
import { dravo } from './dravo/kernel.js';
import { REGIONS, regionFor, unitFor, regionTerms } from './dravo/regions.js';
import { DRAVO_MARK } from './dravo/loader.js';
import { iconEl } from './dravo/icons.js';

const RECENT_KEY = 'dravo-recent-projects-v1';
/** The Dravo mark (dravo/loader.js's), in the current colour, w pixels wide. */
const MARK_PATH = /\sd="([^"]+)"/.exec(DRAVO_MARK)?.[1] || '';
const MARK = (w) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="3350 1600 4910 3500" width="${w}" height="${Math.round(w * 0.713)}"><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="${MARK_PATH}"/></svg>`;
const MAX_RECENT = 6;

/** The kinds of project. work: the work mode it is done in (Hybrid shows that one's tools). after(api): what opens once the units and the light are set. */
const KINDS = [
  {
    id: 'sketch',
    work: 'sketch',
    unit: 'mm',
    shadows: false,
    title: '3D model',
    subtitle: 'Sərbəst modelləmə: xətt, forma, itələ/çək, bərk cisimlər, komponentlər',
    badge: '3D',
    icon: 'sketch',
  },
  {
    id: 'house',
    work: 'bim',
    unit: 'm',
    shadows: true,
    title: 'Ev / BIM',
    subtitle: 'Plan eskizini çəkin: Dravo BIM memarlığı, konstruksiyanı, IFC-ni və smetanı qursun',
    badge: 'BIM',
    icon: 'bim',
    addon: 'bim',   // Dravo BIM's card: hidden while the add-on is off (dravo-addons.js)
    after: (api) => api.use('bim')?.open?.(),
  },
  {
    id: 'kitchen',
    work: 'furniture',
    unit: 'mm',
    shadows: false,
    title: 'İnteryer / Mətbəx',
    subtitle: 'Dravo Kitchen: mətbəx layihəsi, modullar, istehsal siyahısı, çertyoj və qiymət',
    badge: 'mm',
    icon: 'kitchen',
    // Dravo Kitchen when Dravo Factory is set up on this server; else the cabinet add-on, as before
    after: async (api) => {
      const F = api.use('factory') || api.use('studios');   // in the model's scene, or the separate studio where its package is not here
      if (F && (await F.available())) return F.open('kitchen');
      window.ccAddons?.loader?.setEnabled?.('cabinetcraft', true);
    },
  },
  {
    id: 'furniture',
    work: 'furniture',
    unit: 'mm',
    shadows: false,
    title: 'Mebel',
    subtitle: 'Dravo Factory: qapı, pəncərə, fasad, pilləkən, mebel — istehsal, çertyoj, qiymət, sifariş',
    badge: 'mm',
    icon: 'furnish',
    after: async (api) => {
      const F = api.use('factory') || api.use('studios');
      if (F && (await F.available())) return F.open(api.use('factory') ? 'furniture' : 'factory');
    },
  },
  {
    id: 'metal',
    work: 'bim',
    unit: 'm',
    shadows: true,
    title: 'Metal konstruksiya',
    subtitle: 'Dravo Metal: anbar, angar, sex, barnhouse, A-frame, konteyner ev, qüllə — karkas, kəsim siyahısı, çəki',
    badge: 'm',
    icon: 'metal',
    addon: 'metal',   // Dravo Metal's card: hidden while the add-on is off or its package is not here
    after: (api) => api.use('metal')?.open?.(true),
  },
  {
    id: 'factory',
    work: 'all',
    unit: 'm',
    shadows: true,
    title: 'Metal fabrik',
    subtitle: 'Metal emalı: dəzgahlar, kəsim, qaynaq və boya xətti, material axını, sexin canlı vəziyyəti',
    badge: 'm',
    icon: 'factory',
    addons: ['flow', 'factory'],
  },
  {
    id: 'render',
    work: 'render',
    unit: 'mm',
    shadows: true,
    title: 'Render Studio',
    subtitle: 'Dravo Render: model real mühitdə (şəhər, meşə, dağ, dəniz), günün işığı, son keyfiyyətli şəkil və video',
    badge: 'AI',
    icon: 'renderstudio',
    // Dravo Render (addons/render) works in the model's own scene. Without its package: the separate Render Studio, and
    // where that is not set up on this server either, Realistik
    after: async (api) => {
      if (api.use('render')) return api.use('render').open();
      await api.use('studios')?.available?.();
      if (api.views.list().some((v) => v.id === 'renderstudio')) return api.views.set('renderstudio');
      const R = api.use('realistic');
      if (R) R.enable({ sky: 'daylight', ground: 'brushed_concrete_04', rayTracing: true });
      api.notify('Dravo Render Studio bu serverdə quraşdırılmayıb: model Realistik görünüşdə açıldı.', { kind: 'warn', ms: 7000 });
    },
  },
  {
    id: 'sculpt',
    work: 'sculpt',
    unit: 'mm',
    shadows: false,
    title: 'Heykəl və bəzək',
    subtitle: 'Dravo Sculpt: hazır formadan başlayın, fırça ilə naxış, relyef və rəng verin, modelin içində',
    badge: 'mm',
    icon: 'sculpt',
    addon: 'sculpt',
    // the package's panel over the scene; without the package, the Mesh Editor studio's view
    after: (api) => (api.use('sculpt') ? api.use('sculpt').open() : api.views.list().some((v) => v.id === 'sculpt') ? api.views.set('sculpt') : null),
  },
];

/** A blank project: only the settings above the cards. */
const BLANK = { id: 'blank', unit: 'mm', shadows: false, title: 'Boş layihə' };
/** The units the start screen offers ('auto': the kind's own, in the country's measuring system). */
const UNITS = [['auto', 'Layihəyə görə'], ['mm', 'mm'], ['cm', 'cm'], ['m', 'm'], ['ft-in', 'ft-in'], ['in', 'in']];
export const PROJECT_KINDS = KINDS.map((k) => k.id);

function loadRecents() {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveRecents(list) {
  for (let n = Math.min(MAX_RECENT, list.length); n >= 0; n--) {   // no room for all of them: the oldest go
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, n))); return; } catch {}
  }
}

function captureThumbnail(mc) {
  try {
    if (mc.view?.snapshot) {
      const full = mc.view.snapshot();
      return full;
    }
    const gl = mc.ui?.gl;
    if (gl && gl.toDataURL) return gl.toDataURL('image/jpeg', 0.68);
  } catch {}
  return '';
}

function activateWelcome(api) {
  const mc = api.mc;

  // Hide old start hint & tour toast cleanly
  if (mc.ui.hint) mc.ui.hint.hidden = true;
  document.querySelectorAll('.mc-guide.tour-toast').forEach((el) => el.remove());

  if (document.querySelector('.sg-welcome-backdrop')) return;

  // Build Welcome Modal
  const backdrop = document.createElement('div');
  backdrop.className = 'sg-welcome-backdrop';
  backdrop.innerHTML = `
    <div class="sg-welcome-modal sg-start-page dv-start" role="dialog" aria-modal="true" aria-label="DRAVO 3D Ecosystem — Başlanğıc">
      <header class="sg-welcome-head sg-start-top dv-start-bar">
        <div class="sg-welcome-brand dv-start-brand">
          <span class="sg-welcome-logo" aria-hidden="true">${MARK(20)}</span>
          <span class="dv-start-name">DRAVO <span>3D Ecosystem</span></span>
        </div>
        <nav class="sg-start-nav dv-start-tabs" data-wl-nav aria-label="Başlanğıc bölmələri"></nav>
        <div class="sg-welcome-head-acts">
          <div class="dv-start-langs" data-wl-langs role="group" aria-label="Dil"></div>
          <button type="button" class="sg-fm-ghost" data-wl-open-file><i class="ti ti-folder-open" aria-hidden="true"></i> Fayl aç…</button>
          <button type="button" class="dv-start-go" data-wl-close title="Studiyaya keç (Esc)">Studiyaya keç <i class="ti ti-arrow-right" aria-hidden="true"></i></button>
        </div>
      </header>

      <div class="sg-start-body dv-start-body">
        <div class="sg-start-main dv-start-main" data-wl-main>

          <section class="sg-welcome-section sg-start-sec dv-start-new" data-wl-sec="new" data-wl-title="Yeni layihə" data-wl-icon="ti-plus" data-order="10">
            <div class="dv-start-intro">
              <h1 class="dv-start-cap">Nə layihələndirirsiniz?</h1>
              <p>Layihənin növünü seçin: vahidlər, işıq və lazım olan alətlər ona görə qurulur.</p>
            </div>
            <div class="sg-welcome-templates dv-start-cards" role="list">
          ${KINDS.map(
            (tpl) => `
            <button type="button" class="sg-tpl-card dv-start-card" data-wl-tpl="${tpl.id}"${tpl.addon ? ` data-addon="${tpl.addon}"` : ''} role="listitem">
              <span class="dv-start-card-top"><span class="dv-start-card-ico">${iconEl(tpl.icon).outerHTML}</span><span class="sg-tpl-badge">${tpl.badge}</span></span>
              <b class="sg-tpl-name">${tpl.title}</b>
              <small class="sg-tpl-desc">${tpl.subtitle}</small>
            </button>
          `
          ).join('')}
        </div>
            <div class="sg-welcome-blank">
              <button type="button" class="sg-wl-link" data-wl-tpl="blank">+ Boş layihə</button>
              <span data-wl-summary></span>
              <button type="button" class="sg-wl-link" data-wl-goto="setup">dəyiş</button>
            </div>
          </section>

          <section class="sg-welcome-section sg-start-sec sg-welcome-recovery" data-wl-recovery data-wl-sec="recovery" data-wl-title="Bərpa" data-wl-icon="ti-history" data-order="15" hidden>
        <div class="sg-welcome-sec-head">
          <span class="sg-welcome-sec-label"><i class="ti ti-history"></i> Bərpa ediləcək işlər (Avtosaxlama)</span>
          <button type="button" class="sg-wl-link sg-wl-danger" data-wl-discard-all>Hamısını sil</button>
        </div>
        <div class="sg-recovery-slot" data-wl-recovery-slot></div>
      </section>

          <section class="sg-welcome-section sg-start-sec" data-wl-sec="recent" data-wl-title="Son layihələr" data-wl-icon="ti-clock" data-order="20">
            <div class="sg-welcome-sec-head">
              <span class="sg-welcome-sec-label">Son layihələr (3D önizləmə)</span>
              <button type="button" class="sg-wl-link" data-wl-save-now>+ Cari səhnəni bura saxla</button>
            </div>
            <div class="sg-welcome-recents" data-wl-recents></div>
          </section>

          <section class="sg-welcome-section sg-start-sec" data-wl-sec="setup" data-wl-title="Tənzimləmələr" data-wl-icon="ti-adjustments" data-order="30">
            <div class="sg-welcome-sec-label">İlkin tənzimləmələr</div>
            <div class="sg-welcome-setup" data-wl-setup>
        <label><span>Dil</span><select data-wl-lang aria-label="Dil"></select></label>
        <div class="sg-wl-seg" role="group" aria-label="Tema">
          <button type="button" data-wl-theme="paper"><i class="ti ti-sun" aria-hidden="true"></i> Açıq</button>
          <button type="button" data-wl-theme="model"><i class="ti ti-moon" aria-hidden="true"></i> Tünd</button>
        </div>
        <div class="sg-wl-seg" role="group" aria-label="İş rejimi">
          <button type="button" data-wl-mode="hybrid" title="Vahid ekran: bir başlıq, iş rejiminin alətləri, bir sağ panel"><i class="ti ti-layout-navbar" aria-hidden="true"></i> Hybrid</button>
          <button type="button" data-wl-mode="advanced" title="Bütün alətlər və panellər"><i class="ti ti-layout-dashboard" aria-hidden="true"></i> Advanced</button>
          <button type="button" data-wl-mode="minimal" title="Tam ekran səhnə və yalnız Dravo AI paneli: alətləri və panelləri AI istəyinizə görə açıb bağlayır (Alt+M)"><i class="ti ti-sparkles" aria-hidden="true"></i> Minimal</button>
        </div>
        <label><span>Ölkə</span><select data-wl-country aria-label="Ölkə">${Object.entries(REGIONS).map(([id, r]) => `<option value="${id}">${r.name}</option>`).join('')}</select></label>
        <label><span>Vahid</span><select data-wl-unit aria-label="Ölçü vahidi">${UNITS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
        <div class="sg-wl-terms" data-wl-terms></div>
            </div>
          </section>

          <section class="sg-welcome-section sg-start-sec" data-wl-sec="refs" data-wl-title="Normativlər" data-wl-icon="ti-file-certificate" data-order="40">
            <div class="sg-welcome-sec-label">Ölkə normativləri və qiymət siyahıları</div>
            <p class="sg-start-hint">Excel (.xlsx), Word (.docx), PDF və ya CSV. Fayl layihəyə bağlanır və onunla birlikdə saxlanır: smeta bu qiymətlərlə hesablanır, Dravo memarı bu normativlərə riayət edir.</p>
            <div class="sg-wl-refs" data-wl-refs>
              <button type="button" class="sg-wl-ref-btn" data-wl-ref="price" title="Excel, Word, PDF və ya CSV: smeta bu qiymətlərlə hesablanır"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Qiymət siyahısı yüklə</button>
          <button type="button" class="sg-wl-ref-btn" data-wl-ref="norm" title="Excel, Word və ya PDF: Dravo memarı bu normativlərə riayət edir"><i class="ti ti-file-certificate" aria-hidden="true"></i> Normativ yüklə</button>
            </div>
            <div class="sg-wl-ref-list" data-wl-ref-list></div>
          </section>

        </div>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);
  api.onStop(() => backdrop.remove());

  const recentsEl = backdrop.querySelector('[data-wl-recents]');
  const recoverySec = backdrop.querySelector('[data-wl-recovery]');
  const recoverySlot = backdrop.querySelector('[data-wl-recovery-slot]');
  const discardAllBtn = backdrop.querySelector('[data-wl-discard-all]');
  let activeAutosaveDlg = null;

  function absorbRecoveryDialog(dlg) {
    if (!dlg || dlg.dataset.sgAbsorbed) return;
    dlg.dataset.sgAbsorbed = '1';
    activeAutosaveDlg = dlg;
    const ul = dlg.querySelector('.shell-recover-list');
    if (!ul) return;

    // Hide the floating shell wrapper; move the live interactive list into Starter modal
    dlg.style.display = 'none';
    recoverySlot.innerHTML = '';
    recoverySlot.appendChild(ul);
    recoverySec.hidden = false;

    // Translate buttons cleanly & auto-close Welcome modal when a project is recovered
    ul.querySelectorAll('[data-autosave-recover]').forEach((btn) => {
      btn.innerHTML = `<i class="ti ti-arrow-back-up"></i> Bərpa et`;
      // the recovered project opens as a fresh model: then the welcome screen goes
      btn.addEventListener('click', () => {
        const off = api.bus.on('project.fresh', () => { off(); closeWelcome(); });
        api.onStop(off);
      });
    });
    ul.querySelectorAll('[data-autosave-discard]').forEach((btn) => {
      btn.textContent = 'Sil';
    });

    // Observe when all rows are cleared so the Recovery section hides cleanly
    const listObs = new MutationObserver(() => {
      if (!ul.querySelector('[data-autosave-row]')) {
        recoverySec.hidden = true;
        listObs.disconnect();
      }
    });
    listObs.observe(ul, { childList: true, subtree: true });
  }

  discardAllBtn?.addEventListener('click', () => {
    const origDiscard = activeAutosaveDlg?.querySelector('[data-autosave-discard-all]');
    if (origDiscard) origDiscard.click();
    recoverySec.hidden = true;
  });

  // Absorb any existing or future floating recovery dialog into the Starter modal
  const existingRecover = document.querySelector('[data-autosave-dialog]');
  if (existingRecover) absorbRecoveryDialog(existingRecover);
  const bodyObs = new MutationObserver((muts) => {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.matches?.('[data-autosave-dialog]')) absorbRecoveryDialog(n);
        else {
          const found = n.querySelector?.('[data-autosave-dialog]');
          if (found) absorbRecoveryDialog(found);
        }
      }
    }
  });
  bodyObs.observe(document.body, { childList: true, subtree: true });
  api.onStop(() => bodyObs.disconnect());

  const hasWork = () => { const def = mc.model.context([]).def; return !!(def.faces.size || def.edges.size || def.insts.size); };
  // which of the recent projects is the open one: two unnamed projects are two entries, one project is always one
  let openEntry = null;
  // a file opened while the start screen is up (dropped, double-clicked): the project is what the person sees
  api.onStop(api.bus.on('project.fresh', () => { openEntry = null; if (!backdrop.hidden && hasWork()) closeWelcome(); }));

  function saveCurrentSnapshot(customName) {
    const def = mc.model.context([]).def;
    if (!hasWork()) return false;
    const thumb = captureThumbnail(mc);
    const json = typeof mc.file === 'function' ? JSON.stringify(mc.file()) : null;
    if (!json) return false;
    const file = String(mc.fileName || '').replace(/\.(dravo|modelcraft)$/i, ''), unnamed = !customName && (!file || !!mc.untitled);
    const name = customName || file || `Layihə ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const entry = {
      id: openEntry || `proj_${Date.now().toString(36)}`,
      name,
      units: mc.model.units || 'mm',
      faces: def.faces.size,
      updatedAt: new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
      thumb,
      json,
    };
    const list = loadRecents().filter((r) => r.id !== entry.id && (unnamed || r.name !== name));
    openEntry = entry.id;
    list.unshift(entry);
    saveRecents(list);
    renderRecents();
    return true;
  }

  /** Opened as a file is (its materials, pictures and site too): asked first about unsaved work, and Save never writes it over the file open before. */
  async function openRecentProject(entry) {
    if (!(await mc.openText(String(entry.json || ''), String(entry.name || 'Layihə')))) return;
    openEntry = entry.id;
    if (dravo.scene) dravo.scene.fit(); else document.querySelector('[data-act="extents"]')?.click();
    closeWelcome();
  }

  function renderRecents() {
    const list = loadRecents();
    if (!list.length) {
      recentsEl.innerHTML = `<div class="sg-wl-empty">Hələ yadda saxlanmış son layihə yoxdur. 3D model yaratdıqca son 3D görüntüsü avtomatik burada görünəcək.</div>`;
      return;
    }
    recentsEl.innerHTML = '';
    for (const item of list) {
      const card = document.createElement('div');
      card.className = 'sg-recent-card';
      // the stored fields come from file names and localStorage: written as text, never as HTML
      card.innerHTML = `
        <button type="button" class="sg-recent-open">
          <div class="sg-recent-thumb"><span class="sg-recent-unit"></span></div>
          <div class="sg-recent-info">
            <div class="sg-recent-name"></div>
            <div class="sg-recent-meta"></div>
          </div>
        </button>
        <button type="button" class="sg-recent-del" title="Sil" aria-label="Sil"><i class="ti ti-x" aria-hidden="true"></i></button>
      `;
      const thumbEl = card.querySelector('.sg-recent-thumb');
      if (typeof item.thumb === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(item.thumb)) {
        const img = document.createElement('img');
        img.src = item.thumb;
        img.alt = String(item.name ?? '');
        thumbEl.prepend(img);
      } else {
        const ico = document.createElement('i');
        ico.className = 'ti ti-cube';
        thumbEl.prepend(ico);
      }
      card.querySelector('.sg-recent-unit').textContent = String(item.units ?? '');
      card.querySelector('.sg-recent-name').textContent = String(item.name ?? '');
      card.querySelector('.sg-recent-meta').textContent = `${item.updatedAt ?? ''} · ${Number(item.faces) || 0} üz`;
      card.querySelector('.sg-recent-open').addEventListener('click', () => openRecentProject(item));
      card.querySelector('.sg-recent-del').addEventListener('click', (e) => {
        e.stopPropagation();
        saveRecents(loadRecents().filter((r) => r.id !== item.id));
        renderRecents();
      });
      recentsEl.appendChild(card);
    }
  }

  async function applyTemplate(id) {
    const tpl = KINDS.find((t) => t.id === id) || BLANK;
    // a new project begins empty: the open one stays among the recent ones, and unsaved work is asked about
    if (hasWork()) { saveCurrentSnapshot(); if (!(await mc.newFile())) return; }
    const p = prefs();
    const units = p.unit !== 'auto' ? p.unit : unitFor(p.country, tpl.unit);
    const sel = document.querySelector('[data-units]');
    if (sel && [...sel.options].some((o) => o.value === units)) {
      sel.value = units;
      sel.dispatchEvent(new Event('change'));
    }
    if (mc.ui.shadows) {
      mc.ui.shadows.checked = !!tpl.shadows;
      mc.ui.shadows.dispatchEvent(new Event('change'));
    }
    const isKind = KINDS.includes(tpl);
    api.project.set({ kind: isKind ? tpl.id : null, ...regionTerms(p.country), units });
    closeWelcome();
    // the unified screen shows the tools of this kind of work (the other screens show every tool anyway)
    if (api.use('mode')?.get?.() === 'hybrid') await api.use('hybrid')?.setWork?.(tpl.work || 'all', { open: false });
    const R = api.use('realistic');
    if (tpl.realistic) {
      if (R) R.enable({ sky: 'daylight', ground: 'brushed_concrete_04', rayTracing: true });
      else mc.print?.('Realistik görünüş bu səhifədə yüklənmədi.');
    } else R?.disable?.();
    // the add-ons this kind of work uses (Settings › Add-ons): switched on, never off
    const off = [];
    for (const a of tpl.addons || []) {
      const loader = window.ccAddons?.loader;
      const e = loader?.list?.().find((x) => ((x.manifest && x.manifest.id) || x.id) === a);
      if (!e) { off.push(a); continue; }
      if (e.state !== 'active') { try { if (!(await loader.setEnabled(a, true))) off.push(a); } catch { off.push(a); } }
    }
    try { Promise.resolve(tpl.after?.(api)).catch((e) => console.warn('Dravo welcome:', e)); } catch (e) { console.warn('Dravo welcome:', e); }
    mc.print?.(`${tpl.title}: ${units}, ${REGIONS[p.country]?.name || ''} (${regionTerms(p.country).standard}).` + (off.length ? ` Bu əlavələr açılmadı: ${off.join(', ')} (Tənzimləmələr › Əlavələr).` : ''));
  }

  function openWelcome() {
    renderRecents();
    paintSetup();
    paintLangs();
    paintRefs();
    buildNav();
    backdrop.hidden = false;
  }

  function closeWelcome() {
    backdrop.hidden = true;
    if (mc.ui.hint) mc.ui.hint.hidden = true;
    mc.ui?.over?.focus({ preventScroll: true });
  }

  // ---- the first settings (kept in this browser; the project's copy goes into the file when a card is chosen) ----
  function prefs() {
    const lang = document.documentElement.getAttribute('lang') || 'az';
    const country = api.storage.get('country', null);
    const unit = api.storage.get('unit', 'auto');
    return { country: REGIONS[country] ? country : regionFor(lang), unit: UNITS.some(([v]) => v === unit) ? unit : 'auto' };
  }
  const setupEl = backdrop.querySelector('[data-wl-setup]');
  const langSel = setupEl.querySelector('[data-wl-lang]');
  const countrySel = setupEl.querySelector('[data-wl-country]');
  const unitSel = setupEl.querySelector('[data-wl-unit]');
  const termsEl = setupEl.querySelector('[data-wl-terms]');
  const isDark = () => document.documentElement.getAttribute('data-space') === 'model';
  function paintSetup() {
    const head = document.querySelector('.sg-lang-select');
    if (head && langSel.options.length !== head.options.length) langSel.replaceChildren(...[...head.options].map((o) => new Option(o.textContent, o.value)));
    langSel.value = head?.value || document.documentElement.getAttribute('lang') || 'az';
    langSel.disabled = !head;
    const p = prefs();
    countrySel.value = p.country;
    unitSel.value = p.unit;
    for (const b of setupEl.querySelectorAll('[data-wl-theme]')) b.classList.toggle('is-on', (b.dataset.wlTheme === 'model') === isDark());
    // the work mode (app/dravo-mode.js): Advanced, or Minimal with only the scene and Dravo AI
    const mode = api.use('mode')?.get?.() || 'hybrid';
    for (const b of setupEl.querySelectorAll('[data-wl-mode]')) { const on = b.dataset.wlMode === mode; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); b.disabled = !api.use('mode'); }
    const t = regionTerms(p.country);
    termsEl.textContent = `Standart: ${t.standard} · Valyuta: ${t.currency} · ${t.measure === 'imperial' ? 'İmperial (ft, in)' : 'Metrik'}`;
    const sum = backdrop.querySelector('[data-wl-summary]');
    if (sum) sum.textContent = `${t.countryName} · ${t.standard.split(' (')[0]} · ${t.currency} · vahid: ${p.unit === 'auto' ? 'layihəyə görə' : p.unit}`;
  }
  langSel.addEventListener('change', () => {
    // one language system: the header's switch stores the choice and loads the page again in it
    const head = document.querySelector('.sg-lang-select');
    if (!head || head.value === langSel.value) return;
    head.value = langSel.value;
    head.dispatchEvent(new Event('change'));
  });
  for (const b of setupEl.querySelectorAll('[data-wl-mode]')) {
    b.addEventListener('click', () => { api.use('mode')?.set(b.dataset.wlMode); paintSetup(); });
  }
  for (const b of setupEl.querySelectorAll('[data-wl-theme]')) {
    b.addEventListener('click', () => {
      if ((b.dataset.wlTheme === 'model') !== isDark()) document.querySelector('[data-dv-theme]')?.click();
      paintSetup();
    });
  }
  // ---- the bar's language buttons: the header's one language system (it stores the choice and loads the page in it) ----
  const langsEl = backdrop.querySelector('[data-wl-langs]');
  function paintLangs() {
    const head = document.querySelector('.sg-lang-select');
    langsEl.hidden = !head;
    if (!head) return;
    const cur = head.value || document.documentElement.getAttribute('lang') || 'az';
    langsEl.replaceChildren(...[...head.options].map((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.value.toUpperCase();
      b.title = o.textContent;
      b.setAttribute('aria-pressed', String(o.value === cur));
      b.addEventListener('click', () => {
        if (head.value === o.value) return;
        head.value = o.value;
        head.dispatchEvent(new Event('change'));
      });
      return b;
    }));
  }

  const refList = backdrop.querySelector('[data-wl-ref-list]');
  function paintRefs() {
    const R = api.use('references');
    for (const b of backdrop.querySelectorAll('[data-wl-ref]')) b.disabled = !R;
    const items = R?.list?.() || [];
    refList.replaceChildren(...items.map((it, i) => {
      const chip = document.createElement('span');
      chip.className = 'sg-wl-ref-chip';
      chip.title = `${it.role === 'norm' ? 'Normativ' : 'Qiymət siyahısı'} · ${it.type === 'pdf' ? 'PDF' : (it.chars || 0).toLocaleString() + ' simvol'}`;
      const ico = document.createElement('i');
      ico.className = 'ti ' + (it.role === 'norm' ? 'ti-file-certificate' : 'ti-file-spreadsheet');
      const name = document.createElement('span');
      name.textContent = it.name;
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'sg-wl-ref-x';
      x.title = 'Layihədən çıxar';
      x.setAttribute('aria-label', `${it.name}: layihədən çıxar`);
      x.innerHTML = '<i class="ti ti-x" aria-hidden="true"></i>';
      x.addEventListener('click', () => R.remove(i));
      chip.append(ico, name, x);
      return chip;
    }));
  }
  for (const b of backdrop.querySelectorAll('[data-wl-ref]')) b.addEventListener('click', () => api.use('references')?.pick(b.dataset.wlRef));
  api.onStop(api.bus.on('references.changed', paintRefs));
  api.onStop(api.bus.on('feature.active', (d) => { if (d?.id === 'references') paintRefs(); }));
  countrySel.addEventListener('change', () => { api.storage.set('country', countrySel.value); paintSetup(); });
  unitSel.addEventListener('change', () => { api.storage.set('unit', unitSel.value); paintSetup(); });
  api.listen(window, 'cc-space-change', paintSetup);

  // Wire buttons
  backdrop.querySelectorAll('[data-wl-tpl]').forEach((b) => {
    b.addEventListener('click', () => applyTemplate(b.dataset.wlTpl));
  });
  backdrop.querySelector('[data-wl-close]').addEventListener('click', closeWelcome);
  backdrop.querySelector('[data-wl-open-file]').addEventListener('click', () => {
    closeWelcome();
    if (dravo.tools) dravo.tools.run('open'); else document.querySelector('[data-act="open"]')?.click();
  });
  backdrop.querySelector('[data-wl-save-now]').addEventListener('click', () => {
    if (saveCurrentSnapshot()) {
      mc.print?.('Cari 3D səhnə son layihələrə saxlandı.');
    } else {
      mc.print?.('Saxlamaq üçün əvvəlcə 3D model yaradın.');
    }
  });
  // ---- the page's sections: a nav on the left, and a way for other features to add their own ----
  const mainEl = backdrop.querySelector('[data-wl-main]');
  const navEl = backdrop.querySelector('[data-wl-nav]');
  const sections = () => [...mainEl.querySelectorAll(':scope > [data-wl-sec]')];
  function buildNav() {
    navEl.replaceChildren(...sections().filter((sec) => !sec.hidden).map((sec) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sg-start-nav-btn';
      b.dataset.wlGoto = sec.dataset.wlSec;
      const ico = document.createElement('i');
      ico.className = 'ti ' + (sec.dataset.wlIcon || 'ti-point');
      ico.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.textContent = sec.dataset.wlTitle || sec.dataset.wlSec;
      b.append(ico, label);
      return b;
    }));
    markNav();
  }
  function markNav() {
    const top = mainEl.getBoundingClientRect().top + 40;
    let cur = null;
    for (const sec of sections()) if (!sec.hidden && sec.getBoundingClientRect().top <= top) cur = sec.dataset.wlSec;
    cur ??= sections().find((x) => !x.hidden)?.dataset.wlSec;
    for (const b of navEl.children) b.classList.toggle('is-on', b.dataset.wlGoto === cur);
  }
  const goto = (id) => mainEl.querySelector(`:scope > [data-wl-sec="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  backdrop.addEventListener('click', (e) => { const g = e.target.closest?.('[data-wl-goto]'); if (g) goto(g.dataset.wlGoto); });
  mainEl.addEventListener('scroll', markNav, { passive: true });
  const secWatch = new MutationObserver(buildNav);
  secWatch.observe(mainEl, { childList: true, attributes: true, subtree: false, attributeFilter: ['hidden'] });
  for (const sec of sections()) secWatch.observe(sec, { attributes: true, attributeFilter: ['hidden'] });
  api.onStop(() => secWatch.disconnect());
  /** Another feature's section on the start page: {id, title, icon, order, render(el)} → remove(). */
  function addSection({ id, title, icon = 'ti-point', order = 50, render } = {}) {
    if (!id || mainEl.querySelector(`:scope > [data-wl-sec="${CSS.escape(id)}"]`)) return () => {};
    const sec = document.createElement('section');
    sec.className = 'sg-welcome-section sg-start-sec';
    Object.assign(sec.dataset, { wlSec: id, wlTitle: title || id, wlIcon: icon, order: String(order) });
    const label = document.createElement('div');
    label.className = 'sg-welcome-sec-label';
    label.textContent = title || id;
    sec.append(label);
    const after = sections().find((x) => Number(x.dataset.order || 0) > order);
    mainEl.insertBefore(sec, after || null);
    secWatch.observe(sec, { attributes: true, attributeFilter: ['hidden'] });
    try { render?.(sec); } catch (e) { console.warn('Dravo start page section', id, e); }
    return () => sec.remove();
  }
  buildNav();

  // Add a compact Home / Welcome button in the Top Header so user can reopen Welcome anytime
  {
    const homeBtn = document.createElement('button');
    homeBtn.type = 'button';
    homeBtn.className = 'sg-chip-btn';
    homeBtn.dataset.wlHome = '';
    homeBtn.title = 'Başlanğıc ekranı (Şablonlar və Son layihələr)';
    homeBtn.innerHTML = `<i class="ti ti-home" aria-hidden="true"></i>`;
    homeBtn.addEventListener('click', () => {
      saveCurrentSnapshot();
      openWelcome();
    });
    api.onStop(api.slots.header.add(homeBtn, 10));
  }

  // Auto-capture thumbnail to Recent Projects when user saves or leaves page
  api.listen(window, 'beforeunload', () => saveCurrentSnapshot());
  api.listen(document, 'keydown', (e) => {
    if (!backdrop.hidden && e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeWelcome();
    }
  }, true);

  // Show Welcome Modal on startup (clean SketchUp experience)
  openWelcome();
  api.provide({
    open: openWelcome,
    close: closeWelcome,
    addSection,
    goto,
    kind: () => api.project.get()?.kind || null,
    /** The project's kind and terms (country, currency, standard, measure, units): the file's, else this browser's defaults. */
    project: () => api.project.get() || { kind: null, ...regionTerms(prefs().country), units: mc.model?.units || null },
  });
}

if (typeof document !== 'undefined') dravo.feature({ id: 'welcome', activate: activateWelcome });
