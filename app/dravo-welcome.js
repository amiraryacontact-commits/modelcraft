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

const RECENT_KEY = 'dravo-recent-projects-v1';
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
    subtitle: 'Otaq və mətbəx: divarlar boyu şkaflar, kəsim siyahısı, çertyoj və qiymət',
    badge: 'mm',
    icon: 'ti-tools-kitchen-2',
    preview: 'linear-gradient(135deg, #f5f6f8 0%, #e5e8ee 100%)',
    addons: ['cabinetcraft'],
  },
  {
    id: 'furniture',
    unit: 'mm',
    shadows: false,
    title: 'Mebel',
    subtitle: 'Dəqiq hissələr, birləşmələr və ölçülü çertyojlar',
    badge: 'mm',
    icon: 'ti-armchair',
    preview: 'linear-gradient(135deg, #f8f7f4 0%, #edeae3 100%)',
  },
  {
    id: 'factory',
    unit: 'm',
    shadows: true,
    title: 'Zavod / Sex',
    subtitle: 'Dəzgahların yerləşməsi, material axını və sexin canlı vəziyyəti',
    badge: 'm',
    icon: 'ti-building-factory-2',
    preview: 'linear-gradient(135deg, #f1f3f2 0%, #dfe5e2 100%)',
    addons: ['flow', 'factory'],
  },
  {
    id: 'render',
    unit: 'mm',
    shadows: true,
    realistic: true,
    title: 'Render',
    subtitle: 'Günəş, səma, PBR materiallar və ray tracing ilə təqdimat',
    badge: 'PBR',
    icon: 'ti-sparkles',
    preview: 'linear-gradient(135deg, #2b2420 0%, #4b3126 55%, #d97757 100%)',
    darkCard: true,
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
    <div class="sg-welcome-modal sg-start-page" role="dialog" aria-modal="true" aria-label="Dravo — Başlanğıc">
      <header class="sg-welcome-head sg-start-top">
        <div class="sg-welcome-brand">
          <span class="sg-welcome-logo" aria-hidden="true">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="3350 1600 4910 3500" width="24" height="17"><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M3453.94 2744.83l2035.73 2055.08c49.29,179.89 1343.61,541.49 1369.56,-595.4l0.04 -154.65 0.37 -1175.28 810.71 1.04c-31.23,68.49 -433.23,450.67 -538.03,556.56 -173.16,174.97 -150.33,132.39 -144.02,481.35 64.48,-35.91 1135.5,-1107.18 1170.17,-1168.71 -158.35,-178.55 -354.72,-354.96 -527.34,-529.28 -579.56,-585.35 -419.67,-520.02 -839.48,-520.04l-2262.53 -0.28c-54.31,-0.02 -469.28,442.99 -538.59,510.92 -179.78,176.2 -368.02,355.89 -536.59,538.68zm1788 -114.69c376.17,-27.11 426.83,114.69 564.41,206.28 74.07,-48.94 107.58,-110.85 222.23,-161.35 118.23,-52.09 201.58,-55.56 341.66,-44.56 -32.41,-63.85 -497.34,-527.45 -563.89,-565.94 -64.09,36.38 -532.51,503.85 -564.41,565.57zm2426.46 -10.71c-48.38,-78.49 -455.08,-467.84 -577.7,-593.33 -106.14,-108.57 -119.45,-76.61 -317.31,-76.46l-701.32 0.52 550.66 562.19c150.92,150.62 111.57,108.83 460.86,108.81 194.06,0 391.23,3.88 584.81,-1.72zm-3726.34 -0.3l696.53 2.18c184.39,-0.22 215.83,32.37 315.11,-72.47 155.55,-164.3 482.97,-462.74 586.93,-596.63l-830.26 -3.28c-139.26,-1.27 -127.09,12.78 -196.91,86.65 -105.56,111.7 -524.22,503.33 -571.41,583.54zm1991.59 1994.91c157.88,164.07 511.45,92.31 650.92,-171.78 14.4,-27.26 14.82,-64.38 20.11,-102.72 22.98,-166.48 20.07,-402.67 0.44,-609.41 0.47,-348.84 75.08,-756.06 -248.61,-841.74 -149.48,-39.59 -297.4,29.35 -364.01,133.89 -80.56,126.42 -58.96,320.31 -58.92,488.9l0.06 1102.87zm-255.24 -0.58l-2.05 -1429.88c-36.94,-374.87 -669.47,-506.83 -668.93,145.12l-2.41 431.09c-355.13,-322.63 -235.18,-215.59 -251.52,-814.26l-3.84 -69.59 -807.24 -0.71c32.76,69.2 1253.76,1277.3 1504.63,1524.44 40.34,39.74 68.64,54.96 112.6,106.14 44.18,51.42 57.15,76.4 118.74,107.65z"/></svg>
          </span>
          <div>
            <div class="sg-welcome-title">Dravo 3D Studio</div>
            <div class="sg-welcome-sub">Yeni layihəyə başlayın və ya son işinizdən davam edin</div>
          </div>
        </div>
        <div class="sg-welcome-head-acts">
          <button type="button" class="sg-fm-ghost" data-wl-open-file><i class="ti ti-folder-open" aria-hidden="true"></i> Fayl aç…</button>
          <button type="button" class="sg-fm-ghost sg-start-go" data-wl-close title="Studiyaya keç (Esc)"><i class="ti ti-arrow-right" aria-hidden="true"></i> Studiyaya keç</button>
        </div>
      </header>

      <div class="sg-start-body">
        <nav class="sg-start-nav" data-wl-nav aria-label="Başlanğıc bölmələri"></nav>
        <div class="sg-start-main" data-wl-main>

          <section class="sg-welcome-section sg-start-sec" data-wl-sec="new" data-wl-title="Yeni layihə" data-wl-icon="ti-plus" data-order="10">
            <div class="sg-welcome-sec-label">Nə layihələndirirsiniz?</div>
            <div class="sg-welcome-templates">
          ${KINDS.map(
            (tpl) => `
            <button type="button" class="sg-tpl-card ${tpl.darkCard ? 'is-dark-card' : ''}" data-wl-tpl="${tpl.id}">
              <div class="sg-tpl-preview" style="background: ${tpl.preview}">
                <span class="sg-tpl-badge">${tpl.badge}</span>
                <i class="ti ${tpl.icon}" aria-hidden="true"></i>
              </div>
              <div class="sg-tpl-meta">
                <div class="sg-tpl-name">${tpl.title}</div>
                <div class="sg-tpl-desc">${tpl.subtitle}</div>
              </div>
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

          <section class="sg-welcome-section sg-start-sec" data-wl-sec="setup" data-wl-title="İlkin tənzimləmələr" data-wl-icon="ti-adjustments" data-order="30">
            <div class="sg-welcome-sec-label">İlkin tənzimləmələr</div>
            <div class="sg-welcome-setup" data-wl-setup>
        <label><span>Dil</span><select data-wl-lang aria-label="Dil"></select></label>
        <div class="sg-wl-seg" role="group" aria-label="Tema">
          <button type="button" data-wl-theme="paper"><i class="ti ti-sun" aria-hidden="true"></i> Açıq</button>
          <button type="button" data-wl-theme="model"><i class="ti ti-moon" aria-hidden="true"></i> Tünd</button>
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
    try { tpl.after?.(api); } catch (e) { console.warn('Dravo welcome:', e); }
    mc.print?.(`${tpl.title}: ${units}, ${REGIONS[p.country]?.name || ''} (${regionTerms(p.country).standard}).` + (off.length ? ` Bu əlavələr açılmadı: ${off.join(', ')} (Tənzimləmələr › Əlavələr).` : ''));
  }

  function openWelcome() {
    renderRecents();
    paintSetup();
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
  for (const b of setupEl.querySelectorAll('[data-wl-theme]')) {
    b.addEventListener('click', () => {
      if ((b.dataset.wlTheme === 'model') !== isDark()) document.querySelector('[data-dv-theme]')?.click();
      paintSetup();
    });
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
