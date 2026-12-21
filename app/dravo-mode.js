/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo-mode.js — the feature 'mode': Dravo works in one of two modes.
 *   - Advanced: every tool and panel, as the app is laid out (the default).
 *   - Minimal: the scene fills the window and Dravo AI sits on the right; nothing else of Dravo's own is on screen. The AI
 *     brings out what a request needs (dravo_ui: the tool rail, the panels and their tabs, the bottom dock, the
 *     measurement box, the view switch, the header, settings, help) and puts it away again. The studios (Factory,
 *     Kitchen, Render, Sculpt, Dravo CAD, Realistik) keep their own panels: those are their work, not Dravo's tools.
 * Nothing is taken out of the page: Minimal only hides, by html[data-dravo-mode="minimal"] and the parts named in
 * html[data-dv-show] (dravo-mode.css), so Advanced is the same page as before.
 * The mode is kept in this browser (dravo:mode:mode) and changed from the start page, Settings › Dravo, Alt+M,
 * the corner chip, or by asking Dravo AI (dravo_mode).
 */
import { dravo } from './dravo/kernel.js';

export const MODES = ['advanced', 'minimal'];
/** What Dravo AI can bring out in Minimal (and the page parts each one is). */
export const PARTS = {
  header: 'the top bar: start page, problems, help, settings, language, theme',
  toolbar: 'the tool bar: workspace, file, export, undo, more',
  tools: 'the tool rail on the left: draw, push/pull, move, rotate, tape, paint, camera…',
  left: 'the left panel: entity info, outliner, components',
  right: 'the right panel: Məlumat (info), Stil (styles, materials), Səhnələr (scenes), Pro',
  dock: 'the bottom dock: select, orbit, pan, zoom and the AI button',
  measure: 'the status line with the measurement box (type exact lengths there) and units',
  views: 'the view switch: Model, Realistik, Factory, Kitchen, Render Studio, Sculpt, BIM; and the studio send buttons',
  navcube: 'the view cube',
};
const TABS = { info: 0, style: 1, scenes: 2, pro: 3 };
const NAME = { header: 'Başlıq', toolbar: 'Alət sətri', tools: 'Alətlər', left: 'Sol panel', right: 'Sağ panel', dock: 'Dok', measure: 'Ölçü', views: 'Görünüşlər', navcube: 'Kub' };

export const MODE_PROMPT = `## Minimal mode
Dravo is in Minimal mode: the user sees only the scene and you; none of Dravo's own tools or panels are on screen. You are the interface.
- Most requests need nothing on screen: build, edit, select, switch views (dravo_view), render, send to a studio, all by your tools.
- When the user wants to see or do something by hand, bring out only that with dravo_ui show, and put it away with dravo_ui hide once it is done or when they say so: "show the materials" → show right with tab style; "I want to draw" → show tools (and app_command switch_tool for the one tool); "let me type the size" → show measure; "show the outliner" → show left. Say in a few words what you opened.
- A tool picked by hand or by you shows the measurement box by itself while it is in use.
- The studios (Factory, Kitchen, Render Studio, Sculpt, Dravo CAD, Realistik) keep their own panels in Minimal.
- dravo_mode switches to Advanced (every tool and panel) when the user asks for it.`;

export const MODE_TOOL = {
  name: 'dravo_mode',
  description: 'Switch Dravo between Advanced (every tool and panel on screen) and Minimal (only the scene and Dravo AI; the AI brings out tools and panels on request). Returns the mode now.',
  input_schema: { type: 'object', properties: { mode: { type: 'string', enum: MODES } }, required: ['mode'] },
};
export const UI_TOOL = {
  name: 'dravo_ui',
  description: `Bring out or put away Dravo's own interface (in Minimal mode nothing of it is on screen; in Advanced only the side panels open and close). Parts: ${Object.entries(PARTS).map(([k, v]) => `${k} (${v})`).join('; ')}. tab picks the right panel's tab. open opens a window: settings, help or export (the export menu). Returns what is shown.`,
  input_schema: {
    type: 'object',
    properties: {
      show: { type: 'array', items: { type: 'string', enum: Object.keys(PARTS) } },
      hide: { type: 'array', items: { type: 'string', enum: [...Object.keys(PARTS), 'all'] } },
      tab: { type: 'string', enum: Object.keys(TABS) },
      open: { type: 'string', enum: ['settings', 'help', 'export'] },
    },
  },
};

function activateMode(api) {
  const root = document.documentElement;
  const shown = new Set();
  let mode = MODES.includes(api.storage.get('mode', 'advanced')) ? api.storage.get('mode', 'advanced') : 'advanced';
  let offPrompt = null;

  // ---- the corner chip (Minimal): Dravo, the parts brought out (each with ×), the way back to Advanced ----
  const chip = document.createElement('div');
  chip.className = 'dv-mode-chip';
  chip.setAttribute('role', 'toolbar');
  chip.setAttribute('aria-label', 'Dravo Minimal');
  document.body.appendChild(chip);
  // the AI panel folded away: a tab on the right edge brings it back
  const aiTab = document.createElement('button');
  aiTab.type = 'button';
  aiTab.className = 'dv-mode-aitab';
  aiTab.innerHTML = '<i class="ti ti-sparkles" aria-hidden="true"></i><span>Dravo AI</span>';
  aiTab.title = 'Dravo AI panelini aç';
  aiTab.addEventListener('click', () => api.use('ai-chat')?.open());
  document.body.appendChild(aiTab);
  api.onStop(() => { chip.remove(); aiTab.remove(); });

  function paintChip() {
    const parts = [...shown].map((p) => `<span class="dv-mode-part">${NAME[p] || p}<button type="button" data-dv-hide="${p}" title="${NAME[p] || p}: bağla" aria-label="${NAME[p] || p}: bağla"><i class="ti ti-x" aria-hidden="true"></i></button></span>`).join('');
    chip.innerHTML = `<span class="dv-mode-mark"></span><b>Dravo</b><span class="dv-mode-tag">Minimal</span>${parts}`
      + `<button type="button" class="dv-mode-adv" data-dv-mode="advanced" title="Bütün alət və panellər (Alt+M)"><i class="ti ti-layout-dashboard" aria-hidden="true"></i>Advanced</button>`;
    const mark = document.querySelector('header.app-bar svg');   // the header's own mark (the header is hidden in Minimal)
    if (mark) chip.querySelector('.dv-mode-mark').append(mark.cloneNode(true));
  }
  chip.addEventListener('click', (e) => {
    const h = e.target.closest('[data-dv-hide]');
    if (h) { setParts([], [h.dataset.dvHide]); return; }
    if (e.target.closest('[data-dv-mode]')) setMode('advanced');
  });

  // ---- the parts ----
  const panelBtn = (side) => document.querySelector(`.sg-quick-controls [data-dv-panel="${side}"]`);
  const panelHidden = (side) => document.body.classList.contains(`sg-hide-${side}`);
  function openPanel(side, open) {
    const b = panelBtn(side);
    if (b && panelHidden(side) === open) b.click();
  }
  function setParts(show = [], hide = []) {
    if (hide.includes('all')) hide = [...shown];
    for (const p of hide) {
      if (!shown.delete(p)) continue;
      if (p === 'left' || p === 'right') openPanel(p, false);
    }
    for (const p of show) {
      if (!PARTS[p]) continue;
      shown.add(p);
      if (p === 'left' || p === 'right') openPanel(p, true);
    }
    paint();
  }
  let toolOn = false;   // a drawing tool in hand: the measurement box shows by itself
  function paint() {
    root.dataset.dravoMode = mode;
    const list = [...shown];
    if (toolOn && !shown.has('measure')) list.push('measure');
    if (mode === 'minimal') root.dataset.dvShow = list.join(' '); else delete root.dataset.dvShow;
    chip.hidden = mode !== 'minimal';
    paintChip();
    paintAi();
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));   // the studios and the switch place themselves again
  }

  // ---- the AI panel: on the right, open (Minimal) ----
  let drawer = null;
  function paintAi() {
    drawer = drawer || document.querySelector('.sg-ai-drawer');
    const open = !!drawer && !drawer.hidden;
    root.classList.toggle('dv-ai-open', mode === 'minimal' && open);
    aiTab.hidden = mode !== 'minimal' || open;
  }
  const watchAi = new MutationObserver(paintAi);
  function hookAi() {
    drawer = document.querySelector('.sg-ai-drawer');
    if (drawer) watchAi.observe(drawer, { attributes: true, attributeFilter: ['hidden'] });
    paintAi();
  }
  api.onStop(() => watchAi.disconnect());

  // ---- the mode ----
  function setMode(want, { quiet = false } = {}) {
    if (!MODES.includes(want)) return mode;
    const was = mode;
    mode = want;
    api.storage.set('mode', mode);
    if (mode === 'minimal') {
      if (!offPrompt) offPrompt = api.ai.prompt.add(MODE_PROMPT, 5);
      // the side panels are put away with the rest (they come back with Advanced as they were)
      if (was !== 'minimal') {
        keep = { left: !panelHidden('left'), right: !panelHidden('right'), ai: !!drawer && !drawer.hidden };
        openPanel('left', false); openPanel('right', false);
      }
      api.use('ai-chat')?.open();
    } else {
      offPrompt?.(); offPrompt = null;
      for (const p of shown) if (p === 'left' || p === 'right') openPanel(p, false);
      shown.clear();
      if (was === 'minimal' && keep) {
        openPanel('left', keep.left); openPanel('right', keep.right);
        if (!keep.ai) window.dispatchEvent(new Event('dravo-close-ai'));   // the AI drawer as it was before Minimal
        keep = null;
      }
    }
    paint();
    if (!quiet && was !== mode) api.notify(mode === 'minimal' ? 'Minimal rejim: səhnə və Dravo AI. Alətləri AI-dan istəyin (Alt+M: Advanced).' : 'Advanced rejim: bütün alətlər və panellər.', { kind: 'info', ms: 4000 });
    api.bus.emit('mode.changed', { mode });
    return mode;
  }
  let keep = null;
  api.onStop(() => { offPrompt?.(); delete root.dataset.dravoMode; delete root.dataset.dvShow; root.classList.remove('dv-ai-open'); });

  // a drawing tool in hand shows the measurement box (Minimal)
  const timer = setInterval(() => {
    if (mode !== 'minimal') return;
    const name = api.mc?.tools?.name || 'select';
    const on = !/^(select|orbit|pan|zoom)$/.test(name);
    if (on !== toolOn) { toolOn = on; paint(); }
  }, 250);
  api.onStop(() => clearInterval(timer));

  api.listen(document, 'keydown', (e) => {
    // Alt+M ("mode"; Ctrl+Shift+M is the core's Problems panel)
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.code !== 'KeyM') return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) && t.type !== 'range') return;
    e.preventDefault();
    e.stopPropagation();
    setMode(mode === 'minimal' ? 'advanced' : 'minimal');
  }, true);

  // ---- Settings › Dravo: the mode ----
  const pane = document.querySelector('dialog[data-app-settings] [data-settings-pane="app"]');
  if (pane) {
    const fs = document.createElement('fieldset');
    fs.className = 'shell-set dv-set dv-mode-set';
    fs.dataset.secGroup = 'dravo';
    fs.innerHTML = '<legend>İş rejimi</legend><div class="dv-mode-seg" role="group" aria-label="İş rejimi">'
      + '<button type="button" data-dv-set-mode="advanced"><i class="ti ti-layout-dashboard" aria-hidden="true"></i> Advanced</button>'
      + '<button type="button" data-dv-set-mode="minimal"><i class="ti ti-sparkles" aria-hidden="true"></i> Minimal</button></div>'
      + '<p class="dv-mode-note">Advanced: bütün alətlər və panellər. Minimal: tam ekran səhnə və yalnız Dravo AI; alətləri və panelləri AI istəyinizə görə açıb bağlayır. Qısayol: Alt+M.</p>';
    const first = pane.querySelector('[data-sec-group-label="Dravo"]');
    if (first) { fs.dataset.secGroupLabel = 'Dravo'; delete first.dataset.secGroupLabel; first.before(fs); } else pane.prepend(fs);
    const segPaint = () => { for (const b of fs.querySelectorAll('[data-dv-set-mode]')) { const on = b.dataset.dvSetMode === mode; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); } };
    fs.addEventListener('click', (e) => { const b = e.target.closest('[data-dv-set-mode]'); if (b) { setMode(b.dataset.dvSetMode); segPaint(); } });
    api.onStop(api.bus.on('mode.changed', segPaint));
    segPaint();
    api.onStop(() => { if (first) first.dataset.secGroupLabel = 'Dravo'; fs.remove(); });
  }

  // ---- Dravo AI ----
  api.onStop(api.ai.tools.register({
    ...MODE_TOOL, group: 'read', label: () => 'İş rejimi',
    run: async ({ mode: want } = {}) => (MODES.includes(want) ? { ok: true, mode: setMode(want) } : { ok: false, error: `mode is ${MODES.join(' or ')}` }),
  }));
  api.onStop(api.ai.tools.register({
    ...UI_TOOL, group: 'read', label: () => 'İnterfeys',
    run: async ({ show = [], hide = [], tab, open } = {}) => {
      const bad = [...show, ...hide].filter((p) => p !== 'all' && !PARTS[p]);
      if (bad.length) return { ok: false, error: `No part ${bad.join(', ')}. Parts: ${Object.keys(PARTS).join(', ')}` };
      if (tab != null && TABS[tab] == null) return { ok: false, error: `tab is ${Object.keys(TABS).join(', ')}` };
      if (tab != null && !show.includes('right')) show = [...show, 'right'];
      if (mode === 'minimal') setParts(show, hide);
      else for (const side of ['left', 'right']) { if (show.includes(side)) openPanel(side, true); if (hide.includes(side) || hide.includes('all')) openPanel(side, false); }
      if (tab != null) {
        await new Promise((r) => setTimeout(r, 60));
        document.querySelectorAll('aside.mc-right .sg-panel-tab')[TABS[tab]]?.click();
      }
      if (open === 'settings') document.querySelector('.app-bar [title^="Tənzimləmələr"], .app-bar [aria-label^="Tənzimləmələr"], .app-bar .app-bar-settings')?.click();
      else if (open === 'help') document.querySelector('.app-bar [title^="Kömək"], .app-bar [aria-label^="Kömək"], .app-bar .app-bar-help')?.click();
      else if (open === 'export') {
        if (mode === 'minimal') setParts(['toolbar'], []);
        await new Promise((r) => setTimeout(r, 60));
        const ex = [...document.querySelectorAll('.mc-tools [title="Export the model"], .mc-tools [title^="Export"]')][0];
        ex?.click?.();
      }
      return { ok: true, mode, shown: mode === 'minimal' ? [...shown] : 'all (Advanced)' };
    },
  }));

  api.provide({ get: () => mode, set: (m) => setMode(m), show: (p) => setParts([].concat(p), []), hide: (p) => setParts([], [].concat(p)), shown: () => [...shown] });

  // start in the mode kept from last time (the AI panel exists once its feature is up)
  const start = () => { hookAi(); setMode(mode, { quiet: true }); };
  if (api.use('ai-chat')) start();
  else { const off = api.bus.on('feature.active', (d) => { if (d?.id === 'ai-chat') { off(); start(); } }); api.onStop(off); setTimeout(() => { if (!drawer) start(); }, 1500); }
}

if (typeof document !== 'undefined') dravo.feature({ id: 'mode', activate: activateMode });
