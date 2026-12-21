/* Dravo — the start screen
 * - Top: what the project is (house/BIM, interior/kitchen, furniture, factory, render); each sets the units and the light
 *   and opens what that kind of work needs (the BIM panel, an add-on, Realistic). Below it a blank project in mm, cm or m.
 *   The choice is kept in the file (model.ext.welcome = {kind, country, currency, standard, measure, units}) so later
 *   features (and the AI) know what the project is and whose rules it follows.
 * - A full start page (not a popup): a nav on the left and sections — new project, recovery, recent projects, first
 *   settings (language, light or dark, country → units, currency, building standard), the country's norms and price
 *   lists — and provide.addSection({id, title, icon, order, render}) for features that bring their own.
 * - Recent projects with live 3D thumbnails (auto-saved in localStorage); replaces the old bottom-right tour toast
 */
import { dravo } from './dravo/kernel.js';
import { REGIONS, regionFor, unitFor, regionTerms } from './dravo/regions.js';
import { DRAVO_MARK } from './dravo/loader.js';

const RECENT_KEY = 'dravo-recent-projects-v1';
/** The Dravo mark (dravo/loader.js's), in the current colour, w pixels wide. */
const MARK_PATH = /\sd="([^"]+)"/.exec(DRAVO_MARK)?.[1] || '';
const MARK = (w) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="3350 1600 4910 3500" width="${w}" height="${Math.round(w * 0.713)}"><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="${MARK_PATH}"/></svg>`;
const MAX_RECENT = 6;

/** The kinds of project. after(api): what opens once the units and the light are set. */
const KINDS = [
  {
    id: 'house',
    unit: 'm',
    shadows: true,
    title: 'Ev / BIM',
    subtitle: 'Plan eskizini çəkin: Dravo BIM memarlığı, konstruksiyanı, IFC-ni və smetanı qursun',
    badge: 'BIM',
    icon: 'ti-home-2',
    preview: 'linear-gradient(135deg, #f7f4f0 0%, #eae2d7 100%)',
    after: (api) => api.use('bim')?.open?.(),
  },
  {
    id: 'kitchen',
    unit: 'mm',
    shadows: false,
    title: 'İnteryer / Mətbəx',
    subtitle: 'Dravo Kitchen: mətbəx layihəsi, modullar, istehsal siyahısı, çertyoj və qiymət',
    badge: 'mm',
    icon: 'ti-tools-kitchen-2',
    preview: 'linear-gradient(135deg, #f5f6f8 0%, #e5e8ee 100%)',
    // Dravo Kitchen when Dravo Factory is set up on this server; else the cabinet add-on, as before
    after: async (api) => {
      const F = api.use('factory');
      if (F && (await F.available())) return F.open('kitchen');
      window.ccAddons?.loader?.setEnabled?.('cabinetcraft', true);
    },
  },
  {
    id: 'furniture',
    unit: 'mm',
    shadows: false,
    title: 'Mebel',
    subtitle: 'Dravo Factory: qapı, pəncərə, fasad, pilləkən, mebel — istehsal, çertyoj, qiymət, sifariş',
    badge: 'mm',
    icon: 'ti-armchair',
    preview: 'linear-gradient(135deg, #f8f7f4 0%, #edeae3 100%)',
    after: async (api) => {
      const F = api.use('factory');
      if (F && (await F.available())) return F.open('factory');
    },
  },
  {
    id: 'factory',
    unit: 'm',
    shadows: true,
    title: 'Metal fabrik',
    subtitle: 'Metal emalı: dəzgahlar, kəsim, qaynaq və boya xətti, material axını, sexin canlı vəziyyəti',
    badge: 'm',
    icon: 'ti-building-factory-2',
    preview: 'linear-gradient(135deg, #f1f3f2 0%, #dfe5e2 100%)',
    addons: ['flow', 'factory'],
  },
  {
    id: 'render',
    unit: 'mm',
    shadows: true,
    title: 'Render Studio',
    subtitle: 'Dravo Render: model real dünyada (şəhər, meşə, dağ, dəniz), real-vaxt WebGPU və AI render',
    badge: 'AI',
    icon: 'ti-sparkles',
    preview: 'linear-gradient(135deg, #2b2420 0%, #4b3126 55%, #d97757 100%)',
    darkCard: true,
    // Dravo Render Studio (the model in a real world). Realistik stays the 3D model's own view (the view switch);
    // only where Dravo Render is not set up on this server does this card turn it on instead
    after: async (api) => {
      await api.use('factory')?.available?.();
      if (api.views.list().some((v) => v.id === 'renderstudio')) return api.views.set('renderstudio');
      const R = api.use('realistic');
      if (R) R.enable({ sky: 'daylight', ground: 'brushed_concrete_04', rayTracing: true });
      api.notify('Dravo Render Studio bu serverdə quraşdırılmayıb: model Realistik görünüşdə açıldı.', { kind: 'warn', ms: 7000 });
    },
  },
];
/** The cards' line drawings (the Dravo Render start page's style): one stroke colour, drawn on a dark stage. */
const ART = {
  house: '<path d="M14 84h132M40 84V52l26-20 26 20v32M34 56l32-26 32 26M58 84V66h16v18M80 56h8v8h-8zM104 84V60h24v24M104 60l12-10 12 10M112 70h8v6h-8z"/><circle cx="132" cy="28" r="6"/><path d="M22 84c0-8 4-14 8-14s8 6 8 14"/>',
  kitchen: '<path d="M14 84h132M24 84V58h70v26M94 84V58h30v26M24 58h100M30 66h26M62 66h26M100 66h18M24 30h70v16H24zM48 30v16M72 30v16M102 22h16l6 14h-28z"/><path d="M106 58v-6M118 58v-6"/><circle cx="140" cy="76" r="4"/><path d="M140 80v4M134 84h12"/>',
  furniture: '<path d="M14 84h132M30 84V60c0-4 3-6 6-6h44c3 0 6 2 6 6v24M30 70h56M36 54v-12c0-4 3-6 6-6h32c3 0 6 2 6 6v12M100 84V24h34v60M104 28h26v52h-26zM124 54h2"/>',
  factory: '<path d="M14 84h132M22 84V38h116v46M22 38l12-14h92l12 14M30 30h100M44 30v8M116 30v8M70 30v14M66 44h8M30 84V62h22v22M60 84V70l8-8h16v22M60 70h24M104 84V66h26v18M108 66V58h18v8"/><path d="M112 74h14M94 54l-4 6M98 56l-6 2M96 52l-2-5"/><circle cx="91" cy="60" r="1.5"/>',
  render: '<path d="M14 80l66-18 66 18M80 62v22M38 70l42 14 42-14M58 52l22-8 22 8-22 8zM58 52v14l22 8 22-8V52M80 60v14"/><circle cx="128" cy="24" r="7"/><path d="M128 10v4M128 34v4M114 24h4M138 24h4"/>',
};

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
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch {
    // If quota exceeded, keep fewer items
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 2)));
    } catch {}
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
    <div class="sg-welcome-modal sg-start-page dv-start" role="dialog" aria-modal="true" aria-label="Dravo — Başlanğıc">
      <div class="dv-start-art" data-wl-art aria-hidden="true"></div>
      <header class="sg-welcome-head sg-start-top dv-start-bar">
        <div class="sg-welcome-brand dv-start-brand">
          <span class="sg-welcome-logo" aria-hidden="true">${MARK(22)}</span>
          <span class="dv-start-name">Dravo<span>- 3dgen.studio</span></span>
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
            <h2 class="dv-start-cap">Nə layihələndirirsiniz?</h2>
            <div class="sg-welcome-templates dv-start-cards" role="list">
          ${KINDS.map(
            (tpl) => `
            <button type="button" class="sg-tpl-card dv-start-card" data-wl-tpl="${tpl.id}" role="listitem">
              <span class="dv-start-card-art"><svg viewBox="0 0 160 100" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ART[tpl.id] || ''}</svg><i class="dv-start-card-line"></i><span class="sg-tpl-badge">${tpl.badge}</span></span>
              <span class="dv-start-card-text"><b class="sg-tpl-name">${tpl.title}</b><small class="sg-tpl-desc">${tpl.subtitle}</small></span>
            </button>
          `
          ).join('')}
        </div>
            <div class="sg-welcome-blank">
              <button type="button" class="sg-wl-link" data-wl-tpl="blank">+ Boş layihə</button>
              <span data-wl-summary></span>
              <button type="button" class="sg-wl-link" data-wl-goto="setup">dəyiş</button>
            </div>
            <div class="dv-start-hero">
              <span class="dv-start-hero-mark" aria-hidden="true">${MARK(64)}</span>
              <h1 class="dv-start-title">Dravo <span>3D Studio</span></h1>
              <p class="dv-start-line">Eskizdən təhvilə · real-vaxt və AI</p>
              <p class="dv-start-tag">Eskiz, BIM, Dravo CAD, mebel fabriki, mətbəx və real-vaxt render: bir layihə, bir Dravo AI.</p>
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

          <section class="sg-welcome-section sg-start-sec" data-wl-sec="setup" data-wl-title="İlkin tənzimləmələr" data-wl-icon="ti-adjustments" data-order="30">
            <div class="sg-welcome-sec-label">İlkin tənzimləmələr</div>
            <div class="sg-welcome-setup" data-wl-setup>
        <label><span>Dil</span><select data-wl-lang aria-label="Dil"></select></label>
        <div class="sg-wl-seg" role="group" aria-label="Tema">
          <button type="button" data-wl-theme="paper"><i class="ti ti-sun" aria-hidden="true"></i> Açıq</button>
          <button type="button" data-wl-theme="model"><i class="ti ti-moon" aria-hidden="true"></i> Tünd</button>
        </div>
        <div class="sg-wl-seg" role="group" aria-label="İş rejimi">
          <button type="button" data-wl-mode="advanced" title="Bütün alətlər və panellər"><i class="ti ti-layout-dashboard" aria-hidden="true"></i> Advanced</button>
          <button type="button" data-wl-mode="minimal" title="Tam ekran səhnə və yalnız Dravo AI paneli: alətləri və panelləri AI istəyinizə görə açıb bağlayır (Alt+M)"><i class="ti ti-sparkles" aria-hidden="true"></i> Minimal</button>
        </div>
        <label><span>Ölkə</span><select data-wl-country aria-label="Ölkə">${Object.entries(REGIONS).map(([id, r]) => `<option value="${id}">${r.name}</option>`).join('')}</select></label>
        <label><span>Vahid</span><select data-wl-unit aria-label="Ölçü vahidi">${UNITS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
        <div class="sg-wl-terms" data-wl-terms></div>
            </div>
          </section>

          <section class="sg-welcome-section sg-start-sec" data-wl-sec="refs" data-wl-title="Normativ və qiymətlər" data-wl-icon="ti-file-certificate" data-order="40">
            <div class="sg-welcome-sec-label">Ölkə normativləri və qiymət siyahıları</div>
            <p class="sg-start-hint">Excel (.xlsx), Word (.docx), PDF və ya CSV. Fayl layihəyə bağlanır və onunla birlikdə saxlanır: smeta bu qiymətlərlə hesablanır, Dravo memarı bu normativlərə riayət edir.</p>
            <div class="sg-wl-refs" data-wl-refs>
              <button type="button" class="sg-wl-ref-btn" data-wl-ref="price" title="Excel, Word, PDF və ya CSV: smeta bu qiymətlərlə hesablanır"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Qiymət siyahısı yüklə</button>
          <button type="button" class="sg-wl-ref-btn" data-wl-ref="norm" title="Excel, Word və ya PDF: Dravo memarı bu normativlərə riayət edir"><i class="ti ti-file-certificate" aria-hidden="true"></i> Normativ yüklə</button>
            </div>
            <div class="sg-wl-ref-list" data-wl-ref-list></div>
          </section>

        </div>
        <aside class="dv-start-studios" data-wl-studios aria-label="Dravo studiyaları"></aside>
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

  function saveCurrentSnapshot(customName) {
    const def = mc.model.context([]).def;
    if (!def.faces.size && !def.edges.size && !def.insts.size) return false;
    const thumb = captureThumbnail(mc);
    const json = typeof mc.file === 'function' ? JSON.stringify(mc.file()) : null;
    if (!json) return false;
    const name = customName || mc.fileName || `Layihə ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const entry = {
      id: `proj_${Date.now().toString(36)}`,
      name,
      units: mc.model.units || 'mm',
      faces: def.faces.size,
      updatedAt: new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
      thumb,
      json,
    };
    const list = loadRecents().filter((r) => r.name !== name);
    list.unshift(entry);
    saveRecents(list);
    renderRecents();
    return true;
  }

  function openRecentProject(entry) {
    try {
      const parsed = JSON.parse(entry.json);
      if (mc.model.load) {
        mc.model.load(parsed);
        mc.host.path = [];
        mc.host.setSel([]);
        const sel = document.querySelector('[data-units]');
        if (sel && entry.units) {
          sel.value = entry.units;
          sel.dispatchEvent(new Event('change'));
        }
        mc.host.changed();
        const extBtn = document.querySelector('[data-act="extents"]');
        if (extBtn) extBtn.click();
        mc.print?.(`Açıldı: ${entry.name}`);
      }
    } catch (err) {
      mc.print?.('Layihə açıla bilmədi: ' + err.message);
    }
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
    paintStudios();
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
    const mode = api.use('mode')?.get?.() || 'advanced';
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

  // ---- the opening picture: Dravo Render's own (served from its folder when it is set up), else Dravo's dark stage ----
  {
    const art = backdrop.querySelector('[data-wl-art]');
    const img = new Image();
    img.decoding = 'async';
    img.alt = '';
    img.addEventListener('load', () => { art.appendChild(img); requestAnimationFrame(() => img.classList.add('is-in')); }, { once: true });
    img.src = '/api/studio/render/art/opening-hero.png';
  }

  // ---- the studios: every Dravo studio, in the order a project goes through them ----
  const STEPS = [
    ['Başla', [
      { id: 'model', name: '3D Studio', note: 'Eskiz və 3D model: buradan başlayır' },
      { id: 'ai', name: 'AI', note: 'Layihəni bir dəfə təsvir edin: Dravo AI bütün studiyaları idarə edir' },
      { id: 'sculpt', name: 'Sculpt', note: 'Rəqəmsal gil: fırçalarla yonun, modelə qaytarın' },
    ]],
    ['Layihələndir', [
      { id: 'bim', name: 'BIM', note: 'Bina: memarlıq, konstruksiya, IFC, smeta' },
      { id: 'cad', name: 'CAD', note: 'Planlar, fasadlar, kəsiklər, vərəqlər (bina ilə)' },
    ]],
    ['İstehsal et', [
      { id: 'factory', name: 'Factory', note: 'Qapı, pəncərə, fasad, pilləkən, mebel: istehsal və qiymət' },
      { id: 'kitchen', name: 'Kitchen', note: 'Mətbəx: modullar, istehsal siyahısı, qiymət' },
    ]],
    ['Təqdim et', [
      { id: 'render', name: 'Realistik', note: 'Günəş, səma, PBR və ray tracing: modelin özündə' },
      { id: 'renderstudio', name: 'Render Studio', note: 'Real dünya içində real-vaxt WebGPU və AI render' },
    ]],
  ];
  const studiosEl = backdrop.querySelector('[data-wl-studios]');
  function studioState(id) {
    const views = api.views.list().map((v) => v.id);
    if (id === 'model') return { on: true, here: true };
    if (id === 'ai') return { on: !!api.use('ai-chat') };
    if (id === 'bim') return { on: !!api.use('bim') };
    if (id === 'cad') return { on: views.includes('cad'), why: 'Dravo CAD bina ilə açılır: əvvəlcə Dravo BIM-də bina qurun.' };
    return { on: views.includes(id), why: 'Bu studiya bu serverdə quraşdırılmayıb (Tənzimləmələr › Dravo).' };
  }
  function goStudio(id) {
    const s = studioState(id);
    if (!s.on) { api.notify(s.why || 'Bu studiya indi açılmır.', { kind: 'warn' }); return; }
    closeWelcome();
    if (id === 'ai') return api.use('ai-chat')?.open?.();
    if (id === 'bim') return api.use('bim')?.open?.();
    api.views.set(id).catch(() => {});
  }
  function paintStudios() {
    const head = document.createElement('h2');
    head.textContent = 'Studiyalar';
    const out = [head];
    STEPS.forEach(([step, items], i) => {
      const cap = document.createElement('div');
      cap.className = 'dv-start-step-cap';
      cap.innerHTML = `<b>${i + 1}</b>`;
      cap.append(step);
      const ul = document.createElement('ul');
      for (const it of items) {
        const s = studioState(it.id);
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'dv-start-studio' + (s.here ? ' is-here' : '') + (s.on ? '' : ' is-off');
        b.dataset.wlStudio = it.id;
        b.title = s.on ? it.note : `${it.note}. ${s.why || ''}`;
        b.innerHTML = `<i class="dv-start-dot" aria-hidden="true"></i><span><span class="dv-start-studio-by">Dravo</span> ${it.name}</span>`
          + (s.here ? '<em>BURADASINIZ</em>' : '<i class="ti ti-arrow-up-right" aria-hidden="true"></i>');
        b.addEventListener('click', () => goStudio(it.id));
        li.appendChild(b);
        ul.appendChild(li);
      }
      out.push(cap, ul);
    });
    const key = document.createElement('div');
    key.className = 'dv-start-key';
    key.innerHTML = '<span><i class="dv-start-dot"></i> Hazırdır</span><span><i class="dv-start-dot is-off"></i> Hələ açılmır</span>';
    out.push(key);
    studiosEl.replaceChildren(...out);
  }
  // the studios that come later (Dravo Factory, Kitchen, Render: once the server says they are set up; CAD: with a building)
  api.onStop(api.bus.on('view.changed', () => { if (!backdrop.hidden) paintStudios(); }));
  const later = () => Promise.resolve(api.use('factory')?.available?.()).then(() => { if (!backdrop.hidden) paintStudios(); }, () => {});
  api.onStop(api.bus.on('feature.active', later));
  later();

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
    const openBtn = document.querySelector('[data-act="open"]');
    if (openBtn) openBtn.click();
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
