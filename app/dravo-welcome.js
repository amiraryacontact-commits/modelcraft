/* Dravo — SketchUp-style Welcome / Starter Modal
 * - Top: 4 Workspace Templates (Millimeters mm, Centimeters cm, Meters m, Realistic Visualization)
 * - Bottom: Recent Projects grid with live 3D WebGL thumbnail previews (auto-saved in localStorage)
 * - Replaces the old bottom-right tour toast
 */
const RECENT_KEY = 'dravo-recent-projects-v1';
const MAX_RECENT = 6;

const TEMPLATES = [
  {
    id: 'mm',
    unit: 'mm',
    mode: 'shaded',
    shadows: false,
    title: 'Millimetr (mm)',
    subtitle: 'Dəqiq memarlıq və mebel modelləməsi',
    badge: 'mm',
    icon: 'ti-ruler-2',
    preview: 'linear-gradient(135deg, #f8f7f4 0%, #edeae3 100%)',
  },
  {
    id: 'cm',
    unit: 'cm',
    mode: 'shaded',
    shadows: false,
    title: 'Santimetr (cm)',
    subtitle: 'İnteryer və otaq dizaynı üçün sürətli ölçü',
    badge: 'cm',
    icon: 'ti-layout-dashboard',
    preview: 'linear-gradient(135deg, #f5f6f8 0%, #e5e8ee 100%)',
  },
  {
    id: 'm',
    unit: 'm',
    mode: 'shaded',
    shadows: true,
    title: 'Metr (m)',
    subtitle: 'Bina kütləsi, fasad və ərazi planı',
    badge: 'm',
    icon: 'ti-building',
    preview: 'linear-gradient(135deg, #f7f4f0 0%, #eae2d7 100%)',
  },
  {
    id: 'realistic',
    unit: 'mm',
    mode: 'shaded',
    shadows: true,
    realistic: true,
    title: 'Realistik Vizuallaşdırma',
    subtitle: 'Günəş kölgələri, yumşaq işıq və PBR təqdimat səhnəsi',
    badge: 'PBR',
    icon: 'ti-sparkles',
    preview: 'linear-gradient(135deg, #2b2420 0%, #4b3126 55%, #d97757 100%)',
    darkCard: true,
  },
];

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

function initDravoWelcome() {
  const mc = window.modelcraft;
  if (!mc || !mc.model || !mc.ui) {
    setTimeout(initDravoWelcome, 150);
    return;
  }

  // Hide old start hint & tour toast cleanly
  if (mc.ui.hint) mc.ui.hint.hidden = true;
  document.querySelectorAll('.mc-guide.tour-toast').forEach((el) => el.remove());

  if (document.querySelector('.sg-welcome-backdrop')) return;

  // Build Welcome Modal
  const backdrop = document.createElement('div');
  backdrop.className = 'sg-welcome-backdrop';
  backdrop.innerHTML = `
    <div class="sg-welcome-modal" role="dialog" aria-modal="true" aria-label="Dravo — Yeni layihə">
      <div class="sg-welcome-head">
        <div class="sg-welcome-brand">
          <span class="sg-welcome-logo" aria-hidden="true">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="3350 1600 4910 3500" width="24" height="17"><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M3453.94 2744.83l2035.73 2055.08c49.29,179.89 1343.61,541.49 1369.56,-595.4l0.04 -154.65 0.37 -1175.28 810.71 1.04c-31.23,68.49 -433.23,450.67 -538.03,556.56 -173.16,174.97 -150.33,132.39 -144.02,481.35 64.48,-35.91 1135.5,-1107.18 1170.17,-1168.71 -158.35,-178.55 -354.72,-354.96 -527.34,-529.28 -579.56,-585.35 -419.67,-520.02 -839.48,-520.04l-2262.53 -0.28c-54.31,-0.02 -469.28,442.99 -538.59,510.92 -179.78,176.2 -368.02,355.89 -536.59,538.68zm1788 -114.69c376.17,-27.11 426.83,114.69 564.41,206.28 74.07,-48.94 107.58,-110.85 222.23,-161.35 118.23,-52.09 201.58,-55.56 341.66,-44.56 -32.41,-63.85 -497.34,-527.45 -563.89,-565.94 -64.09,36.38 -532.51,503.85 -564.41,565.57zm2426.46 -10.71c-48.38,-78.49 -455.08,-467.84 -577.7,-593.33 -106.14,-108.57 -119.45,-76.61 -317.31,-76.46l-701.32 0.52 550.66 562.19c150.92,150.62 111.57,108.83 460.86,108.81 194.06,0 391.23,3.88 584.81,-1.72zm-3726.34 -0.3l696.53 2.18c184.39,-0.22 215.83,32.37 315.11,-72.47 155.55,-164.3 482.97,-462.74 586.93,-596.63l-830.26 -3.28c-139.26,-1.27 -127.09,12.78 -196.91,86.65 -105.56,111.7 -524.22,503.33 -571.41,583.54zm1991.59 1994.91c157.88,164.07 511.45,92.31 650.92,-171.78 14.4,-27.26 14.82,-64.38 20.11,-102.72 22.98,-166.48 20.07,-402.67 0.44,-609.41 0.47,-348.84 75.08,-756.06 -248.61,-841.74 -149.48,-39.59 -297.4,29.35 -364.01,133.89 -80.56,126.42 -58.96,320.31 -58.92,488.9l0.06 1102.87zm-255.24 -0.58l-2.05 -1429.88c-36.94,-374.87 -669.47,-506.83 -668.93,145.12l-2.41 431.09c-355.13,-322.63 -235.18,-215.59 -251.52,-814.26l-3.84 -69.59 -807.24 -0.71c32.76,69.2 1253.76,1277.3 1504.63,1524.44 40.34,39.74 68.64,54.96 112.6,106.14 44.18,51.42 57.15,76.4 118.74,107.65z"/></svg>
          </span>
          <div>
            <div class="sg-welcome-title">Dravo 3D Studio</div>
            <div class="sg-welcome-sub">Yeni iş sahəsi seçin və ya son 3D layihənizdən davam edin</div>
          </div>
        </div>
        <div class="sg-welcome-head-acts">
          <button type="button" class="sg-fm-ghost" data-wl-open-file><i class="ti ti-folder-open"></i> Fayl aç…</button>
          <button type="button" class="sg-fm-close" data-wl-close title="Bağla (Esc)"><i class="ti ti-x"></i></button>
        </div>
      </div>

      <div class="sg-welcome-section">
        <div class="sg-welcome-sec-label">Yeni şablon (Workspace)</div>
        <div class="sg-welcome-templates">
          ${TEMPLATES.map(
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
      </div>

      <div class="sg-welcome-section sg-welcome-recovery" data-wl-recovery hidden>
        <div class="sg-welcome-sec-head">
          <span class="sg-welcome-sec-label"><i class="ti ti-history"></i> Bərpa ediləcək işlər (Avtosaxlama)</span>
          <button type="button" class="sg-wl-link sg-wl-danger" data-wl-discard-all>Hamısını sil</button>
        </div>
        <div class="sg-recovery-slot" data-wl-recovery-slot></div>
      </div>

      <div class="sg-welcome-section">
        <div class="sg-welcome-sec-head">
          <span class="sg-welcome-sec-label">Son layihələr (3D önizləmə)</span>
          <button type="button" class="sg-wl-link" data-wl-save-now>+ Cari səhnəni bura saxla</button>
        </div>
        <div class="sg-welcome-recents" data-wl-recents></div>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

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
      btn.addEventListener('click', () => {
        setTimeout(() => {
          if (mc.model?.root?.faces?.size || mc.model?.root?.edges?.size || mc.model?.root?.insts?.size) {
            closeWelcome();
          }
        }, 450);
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

  function applyTemplate(id) {
    const tpl = TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
    const sel = document.querySelector('[data-units]');
    if (sel) {
      sel.value = tpl.unit;
      sel.dispatchEvent(new Event('change'));
    }
    // Configure shadows & realistic presentation mode
    if (mc.ui.shadows) {
      mc.ui.shadows.checked = !!tpl.shadows;
      mc.ui.shadows.dispatchEvent(new Event('change'));
    }
    if (tpl.realistic) {
      // Enable full Realistic WebGPU Visualization (Real Sky, PBR Ground, Natural Lighting, Soft Shadows, WebGPU Path Tracing)
      const activateRealistic = () => {
        if (window.dravoRealistic) {
          window.dravoRealistic.enable({ sky: 'daylight', ground: 'brushed_concrete_04', rayTracing: true });
        } else {
          setTimeout(activateRealistic, 120);
        }
      };
      activateRealistic();
      mc.print?.('Realistik Vizuallaşdırma (WebGPU PBR, Real Səma və Təbii Kölgələr) aktivləşdirildi.');
    } else {
      window.dravoRealistic?.disable?.();
      mc.print?.(`${tpl.title} iş sahəsi açıldı.`);
    }
    closeWelcome();
  }

  function openWelcome() {
    renderRecents();
    backdrop.hidden = false;
  }

  function closeWelcome() {
    backdrop.hidden = true;
    if (mc.ui.hint) mc.ui.hint.hidden = true;
    mc.ui?.over?.focus({ preventScroll: true });
  }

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
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeWelcome();
  });

  // Add a compact Home / Welcome button in the Top Header so user can reopen Welcome anytime
  const controls = document.querySelector('.sg-quick-controls');
  if (controls && !controls.querySelector('[data-wl-home]')) {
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
    controls.prepend(homeBtn);
  }

  // Auto-capture thumbnail to Recent Projects when user saves or leaves page
  window.addEventListener('beforeunload', () => saveCurrentSnapshot());
  document.addEventListener('keydown', (e) => {
    if (!backdrop.hidden && e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeWelcome();
    }
  }, true);

  // Show Welcome Modal on startup (clean SketchUp experience)
  openWelcome();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(initDravoWelcome, 250));
} else {
  setTimeout(initDravoWelcome, 250);
}
