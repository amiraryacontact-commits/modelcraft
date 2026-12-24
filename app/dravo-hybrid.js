/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo-hybrid.js — the feature 'hybrid': Dravo's one screen (the mode "Hybrid" of dravo-mode.js, the app's default).
 * One place for each thing, the same for every add-on (docs/audit/dravo-hybrid-plan.md §2.1):
 *   header       Dravo · the project (its file menu) · the work mode · find a command · Addon · Screen · start page · settings · AI
 *   sub-header   floats over the scene: the view switch and the tools of the work mode
 *   left bar     the common tools: select, camera, views, organise, the outliner
 *   right bar    the panels: info, style, scenes, pro, and the add-ons' (dravo.panels); a press opens one, a second closes it
 *   left dock    the outliner or Dravo AI, one at a time
 *   right dock   the open panel
 * The screen is symmetrical: the two bars mirror each other, halfway up the scene, each beside its dock; the docks are of one
 * width; the header's search, the sub-header and the toolbar stand on the scene's middle line. One ground colour (--sheet).
 *   toolbar      the common edit tools, undo and redo, measuring, the pinned add-on commands
 *   footer       the core's status line: the measurement box, units, snapping
 * Nothing of the core is rewritten or taken away: its own bars stay on the page, unseen (dravo-hybrid.css), and what is
 * pressed here is theirs (their commands, menus, names in the user's language and states), so the command finder (Ctrl+K),
 * the shortcuts and Dravo AI work as before, and Advanced is the page it was.
 */
import { dravo } from './dravo/kernel.js';
import { iconEl } from './dravo/icons.js';
import { bar, button, closeMenu, el, group, openMenu, segmented, sep, tabs } from './dravo/ui.js';

export const WORK_NAME = { all: 'Hamısı', sketch: 'Sketch', bim: 'BIM', furniture: 'Mebel', sculpt: 'Heykəl', render: 'Render' };
export const WORK_ICON = { all: 'layers', sketch: 'sketch', bim: 'bim', furniture: 'furnish', sculpt: 'sculpt', render: 'realistic' };
/** Where a work mode starts: its view, and the add-on panel that opens with it. */
export const WORK_START = { all: { view: 'model' }, sketch: { view: 'model' }, bim: { view: 'model', panel: 'bim' }, furniture: { view: 'model', panel: 'factory', studio: 'factory' }, sculpt: { view: 'model', panel: 'sculpt' }, render: { view: 'render', panel: 'render' } };
/** The drawing tools of a work mode, in groups (the rest of them are in the "…" menu and in the command finder). */
const DRAW = [['line', 'rect', 'circle', 'polygon', 'arc', 'curve', 'freehand', 'shapes'], ['push', 'follow', 'offset'], ['section', 'text3d']];
export const WORK_DRAW = { all: DRAW, sketch: DRAW, bim: [['line', 'rect', 'push']], furniture: [], sculpt: [], render: [] };
export const SIDE = [['select'], ['orbit', 'pan', 'zoom', 'extents'], ['group', 'component', 'explode']];
export const EDIT = [['undo', 'redo'], ['move', 'rotate', 'scale', 'erase', 'paint'], ['tape', 'dim']];
const ACTS = new Set(['undo', 'redo', 'extents', 'group', 'component', 'explode', 'text3d']);
const NAMES = { section: 'Kəsik', text3d: '3D mətn', undo: 'Geri al', redo: 'İrəli al' };
const KEYS = { undo: 'Ctrl+Z', redo: 'Ctrl+Y' };
const MODEL_VIEWS = new Set(['model', 'sketch']);
const RIGHT = { info: ['Məlumat', 'info'], materials: ['Material', 'materials'], style: ['Stil', 'style'], scenes: ['Səhnə', 'scenes'], pro: ['Pro', 'pro'] };

/** A core menu (<details class="mc-menu">) as items of ours: its headings, buttons, ticks and shortcuts; what it does is its own button's. */
export function mirror(details, { icon = null } = {}) {
  if (!details) return [];
  const out = [];
  const heads = new Set();
  const walk = (n) => {
    for (const c of n.children) {
      if (c.tagName === 'SUMMARY' || c.hidden) continue;
      if (c.tagName === 'BUTTON') {
        const k = c.querySelector('kbd, .mc-key');
        const copy = c.cloneNode(true);
        copy.querySelectorAll('kbd, .mc-key, .visually-hidden, [aria-hidden="true"]').forEach((x) => x.remove());
        const label = copy.textContent.trim().replace(/\s+/g, ' ');
        if (!label) continue;
        const st = c.getAttribute('aria-pressed') ?? c.getAttribute('aria-checked');
        out.push({ src: c, label, title: c.title && c.title !== label ? c.title : '', icon, key: k?.textContent.trim() || '', disabled: c.disabled, checked: st == null ? null : st === 'true', on: () => c.click() });
      } else if (c.querySelector('button')) walk(c);
      else if (/^(P|DIV|SPAN|H\d)$/.test(c.tagName) && !c.querySelector('input, select')) {
        const t = c.textContent.trim();
        if (t && t.length < 40 && !heads.has(t)) { heads.add(t); out.push({ head: t }); }
      }
    }
  };
  walk(details);
  return out.filter((x, i) => !x.head || (out[i + 1] && !out[i + 1].head));
}

/** The core's menus, known by a command in them (their names are translated). */
const CORE_MENUS = { export: '[data-export]', model: '[data-act="model-info"]', edit: '[data-act="select-all"]', views: '[data-view]', solids: '[data-act="solid-union"]', grow: '[data-act="grow-shrub"]', arcs: '[data-arc], [data-tool="arc3p"], [data-act="arc3p"]' };

function activateHybrid(api) {
  const K = dravo;
  const root = document.documentElement;
  const $ = (s) => document.querySelector(s);
  const own = (id) => ['.sg-bottom-dock', '.sg-tool-rail', '.mc-tools'].reduce((f, w) => f || $(`${w} [data-tool="${id}"], ${w} [data-act="${id}"]`), null);
  const coreMenu = (id) => [...document.querySelectorAll('.mc-tools details.mc-menu, .sg-tool-rail details.mc-menu')].find((d) => d.querySelector(CORE_MENUS[id]));
  const items = (id, o) => mirror(coreMenu(id), o);
  const say = (e) => api.notify(String(e?.message || e), { kind: 'warn' });
  const go = async (f) => { try { await f(); } catch (e) { say(e); } };

  /** The export menu in groups: models, BIM and CAD, pictures and paper, and what the add-ons and the reports make. */
  function exportItems() {
    const of = (x) => { const d = x.src?.dataset || {}; return d.dvIo ? 3 : /^(png|png2|four-views|view-svg|pdf|print|render|live|live-window|video)$/.test(d.export || '') ? 2 : /^(glb|dae|obj|stl|ply|bdf|fbx|usd|print3d)$/.test(d.export || '') ? 0 : 1; };
    const all = items('export').filter((x) => x.src);
    return ['3D model', 'BIM və CAD', 'Şəkil və çap', 'Addon-lar və hesabatlar'].flatMap((head, i) => { const g = all.filter((x) => of(x) === i); return g.length ? [{ head }, ...g] : []; });
  }

  // ---- buttons that are a core command: its name in the user's language, its state ----
  const linked = [];   // { b, o }
  const title = (id) => (own(id)?.title || '').replace(/\s*[;:(].*$/, '').trim();
  function toolButton(id) {
    const o = own(id), key = (o?.title.match(/\(([^()]{1,12})\)\s*$/) || [])[1] || KEYS[id] || '';
    const b = button({ icon: id, title: NAMES[id] || title(id) || K.tools.common().find((t) => t.id === id)?.label || id, key, data: { dvh: id }, on: () => go(() => (ACTS.has(id) ? K.tools.run(id) : K.tools.use(id))) });
    if (o) linked.push({ b, o });
    return b;
  }
  const groups = (list) => list.flatMap((g, i) => [i ? sep() : null, group('', ...g.map(toolButton))]).filter(Boolean);
  function paintTool() {
    const cur = K.tools.current();
    for (const { b } of linked) {
      if (ACTS.has(b.dataset.dvh)) continue;
      b.classList.toggle('is-on', b.dataset.dvh === cur);
      b.setAttribute('aria-pressed', String(b.dataset.dvh === cur));
    }
  }
  const paintState = () => { for (const { b, o } of linked) b.disabled = o.disabled || o.getAttribute('aria-disabled') === 'true'; };

  // ---- the header ----
  const problems = () => Number(($('.app-bar-problems')?.textContent || '').match(/\d+/)?.[0] || 0);
  const brand = button({ cls: 'dvh-brand', label: 'Dravo', title: 'Dravo', chev: true, on: (e, b) => openMenu(b, [
    { label: 'Başlanğıc səhifəsi', icon: 'home', on: () => api.use('welcome')?.open() },
    { label: `Problemlər${problems() ? ` (${problems()})` : ''}`, icon: 'warn', key: 'Ctrl+Shift+M', on: () => $('.app-bar-problems')?.click() },
    { label: 'Kömək', icon: 'help', key: 'F1', on: () => $('.app-bar-help')?.click() },
    { label: 'Addon meneceri', icon: 'addon', on: () => api.use('addons')?.manager() },
  ]) });
  const mark = $('header.app-bar svg');   // the header's own mark
  brand.prepend(mark ? mark.cloneNode(true) : iconEl('model'));

  const fileItem = (id, label, key = '') => ({ label, icon: id, key, disabled: !!own(id)?.disabled, on: () => go(() => K.tools.run(id)) });
  const project = button({ cls: 'dvh-project', label: 'Adsız', title: 'Layihə', chev: true, on: (e, b) => openMenu(b, [
    fileItem('new', 'Yeni model'), fileItem('open', 'Aç…', 'Ctrl+O'), { sep: true },
    fileItem('save', 'Saxla', 'Ctrl+S'), fileItem('saveas', 'Fərqli saxla…', 'Ctrl+Shift+S'), { sep: true },
    fileItem('import', 'İdxal et…'), fileItem('import-sketch', 'Eskiz şəklindən…'),
    { label: 'İxrac və hesabatlar…', icon: 'export', on: () => setTimeout(() => openMenu(b, exportItems(), { filter: true }), 0) }, { sep: true },
    ...items('model'), { sep: true }, fileItem('close', 'Modeli bağla'),
  ]) });
  function paintName() {
    const t = document.title.split(' — ')[0].trim() || 'Adsız', dirty = t.startsWith('•');
    project.querySelector('.dvu-label').textContent = t.replace(/^•\s*/, '');
    project.classList.toggle('is-dirty', dirty);
    project.title = dirty ? 'Layihə: saxlanmamış dəyişiklik var' : 'Layihə: fayl əmrləri';
  }

  const work = button({ cls: 'dvh-work', icon: 'layers', label: WORK_NAME.all, title: 'İş rejimi: hansı alətlər və addon-lar ekrandadır', chev: true, on: (e, b) => openMenu(b, [
    { head: 'İş rejimi' }, ...K.work.modes().map((m) => ({ label: WORK_NAME[m], icon: WORK_ICON[m], checked: m === K.work.get(), on: () => setWork(m) }))]) });
  /** The work mode, and what it starts with (open: false: only its tools; the start page opens the rest itself). */
  async function setWork(m, { open = true } = {}) {
    K.work.set(m);
    const w = open ? WORK_START[m] : { view: 'model' }, s = w.studio && !K.panels.list().some((p) => p.id === w.panel) ? { view: w.studio } : w;   // the separate studio, where its package is not here
    await go(async () => { if (K.views.current() !== s.view && K.views.list().some((v) => v.id === s.view)) await K.views.set(s.view); });
    if (s.panel && K.panels.list().some((p) => p.id === s.panel)) tab(s.panel);
  }

  const find = button({ cls: 'is-field dvh-find', icon: 'search', label: 'Əmr axtar', title: 'İstənilən alət, menyu və parametr', key: 'Ctrl+K', on: () => {
    // the core's command finder: by its button, or by its shortcut where the page has no button for it
    const b = $('[data-palette-open]');
    if (b) b.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true, cancelable: true }));
  } });
  find.append(el('kbd', '', 'Ctrl K'));

  const addon = button({ cls: 'dvh-addon', icon: 'addon', label: 'Addon', title: 'Addon: bütün plugin-lər və onların əmrləri', chev: true, on: (e, b) => { closeMenu(); api.use('addons')?.toggle(b); } });
  const lookItems = () => {
    const look = api.use('look'), s = look?.state();
    return s ? [{ label: 'Peşəkar səhnə', checked: s.look === 'pro', on: () => look.set({ look: s.look === 'pro' ? 'classic' : 'pro' }) }, { label: 'Yer toru', checked: s.look === 'pro' && s.grid, disabled: s.look !== 'pro', on: () => look.set({ grid: !s.grid }) }, { sep: true }] : [];
  };
  const screen = button({ icon: 'screen', label: 'Ekran', title: 'Ekran: rejim, tema, dil, panellər', chev: true, on: (e, b) => {
    const mode = api.use('mode'), dark = root.dataset.space === 'model', lang = $('.sg-lang-select');
    openMenu(b, [
      { head: 'Ekran rejimi' }, ...[['hybrid', 'Hybrid'], ['advanced', 'Advanced'], ['minimal', 'Minimal']].map(([id, label]) => ({ label, checked: mode?.get() === id, on: () => mode?.set(id) })),
      { sep: true },
      { label: dark ? 'Açıq tema' : 'Tünd tema', icon: dark ? 'light' : 'dark', on: () => $('[data-dv-theme]')?.click() },
      ...lookItems(),
      { label: 'Tam ekran', icon: 'fullscreen', key: 'Ctrl+Shift+F', on: () => $('.app-bar-fs')?.click() },
      { label: 'Struktur paneli', icon: 'panel-left', checked: left === 'tree', on: () => setLeft(left === 'tree' ? '' : 'tree') },
      { label: 'Sağ panel', icon: 'panel-right', checked: rightOpen(), on: () => showRight(!rightOpen()) },
      ...(lang ? [{ sep: true }, { head: 'Dil' }, ...[...lang.options].map((o) => ({ label: o.textContent.replace(/^[^·]*·\s*/, ''), checked: o.selected, on: () => { if (o.selected) return; lang.value = o.value; lang.dispatchEvent(new Event('change', { bubbles: true })); } }))] : []),
    ], { align: 'end' });
  } });
  const home = button({ icon: 'home', title: 'Başlanğıc səhifəsi', on: () => api.use('welcome')?.open() });
  const settings = button({ icon: 'settings', title: 'Tənzimləmələr', key: 'Ctrl+,', on: () => $('.app-bar-settings')?.click() });
  const ai = button({ cls: 'is-primary', icon: 'ai', label: 'Dravo AI', title: 'Dravo AI: nə istədiyinizi yazın', data: { dravoAiToggle: '' }, on: (e) => { e.stopPropagation(); setLeft(left === 'ai' ? '' : 'ai'); } });
  const zone = (cls, ...kids) => { const z = el('div', `dvh-zone ${cls}`); z.append(...kids); return z; };
  const header = bar('dvh-head', 'Dravo', zone('is-start', brand, sep(), project, work), find, zone('is-end', addon, screen, sep(), home, settings, ai));

  // ---- the sub-header: the views and the tools of the work mode ----
  const viewBox = el('div', 'dvh-views'), drawBox = el('div', 'dvh-draw'), addonBox = el('div', 'dvh-addons');
  const sub = bar('dvh-sub', 'İş rejiminin alətləri', viewBox, drawBox, addonBox);
  const named = (id, icon) => { const o = own(id); return o && { label: o.textContent.trim() || title(id) || id, icon, on: () => o.click() }; };
  const more = () => button({ icon: 'more', title: 'Digər alətlər: qövs üsulları, bərk cisimlər, dəyişmə əmrləri', on: (e, b) => openMenu(b, [
    { head: 'Dəqiq alətlər' }, ...['arcc', 'divide', 'loopcut', 'faceangle', 'protractor', 'leader', 'sectionbox'].map((id) => named(id, id)),
    { head: 'Qövs üsulları' }, ...items('arcs', { icon: 'arc' }), { head: 'Bərk cisimlər' }, ...items('solids', { icon: 'solids' }), { head: 'Bitkilər' }, ...items('grow', { icon: 'grow' }),
    { head: 'Hazır formalar' }, ...['furnish', 'picture-solid', 'vase', 'picture-frame', 'grid-bin', 'inflate', 'scale-by', 'scale-each', 'scatter-copies', 'game-set'].map((id) => named(id, id === 'furnish' ? id : null)),
    { head: 'Dəyişmə' }, ...items('edit'),
  ], { filter: true }) });

  /** The views of this work mode (and the model, to come back to). */
  function viewsNow() {
    const w = K.work.get();
    return K.views.list().filter((v) => v.id === K.views.current() || v.icon && (v.id === 'model' || w === 'all' || !v.addon || [].concat(v.addon).some((a) => K.addons.get(a)?.workModes.includes(w))));
  }
  let segKey = '', seg = null;
  function paintViews() {
    const cur = K.views.current(), list = viewsNow(), key = list.map((v) => v.id).join();
    viewBox.hidden = list.length < 2;
    if (list.length <= 4) {
      if (segKey !== key) {
        seg = segmented('Görünüş', list.map((v) => ({ id: v.id, label: v.label, icon: v.icon, title: v.title })), (id) => go(() => K.views.set(id)));
        viewBox.replaceChildren(seg);
        segKey = key;
      }
      seg.paint(cur);
      return;
    }
    segKey = '';
    const v = list.find((x) => x.id === cur) || list[0];
    viewBox.replaceChildren(button({ icon: v.icon, label: v.label, title: 'Görünüş', chev: true, on: (e, b) => openMenu(b, [{ head: 'Görünüş' },
      ...viewsNow().map((x) => ({ label: x.label, title: x.title, icon: x.icon, checked: x.id === K.views.current(), on: () => go(() => K.views.set(x.id)) }))]) }));
  }
  let lastWork = null;
  function paintSub() {
    const w = K.work.get();
    work.querySelector('.dvu-label').textContent = WORK_NAME[w];
    work.firstChild.replaceWith(iconEl(WORK_ICON[w]));
    paintViews();
    if (lastWork !== w) {
      lastWork = w;
      for (let i = linked.length; i--;) if (drawBox.contains(linked[i].b)) linked.splice(i, 1);
      drawBox.replaceChildren(...groups(WORK_DRAW[w]), ...(WORK_DRAW[w].length > 1 ? [more()] : []));
      watchOwn();
    }
    drawBox.hidden = !MODEL_VIEWS.has(K.views.current()) || !drawBox.children.length;
    // the add-ons of the work mode, each with its commands (in "all" they are in the Addon menu)
    const mine = w === 'all' ? [] : K.addons.list().filter((a) => a.usable && a.workModes.includes(w) && a.commands.length);
    const viewOf = new Map(viewsNow().flatMap((v) => [].concat(v.addon || []).map((a) => [a, v.id])));
    // an add-on that is a view: the view switch opens it, and its commands are here while it is on screen
    const here = mine.filter((a) => viewOf.get(a.id) === K.views.current()).flatMap((a) => a.commands.filter((c) => !/^(open|close)$/.test(c.id)).map((c) => button({ icon: c.icon || a.icon, label: c.label, title: c.title, data: { addon: a.id }, on: () => go(() => K.addons.run(a.id, c.id)) })));
    addonBox.replaceChildren(...here, ...mine.filter((a) => !viewOf.has(a.id)).map((a) => button({ icon: a.icon, label: a.title.replace(/^Dravo /, ''), title: a.description || a.title, chev: true, data: { addon: a.id },
      on: (e, b) => openMenu(b, a.commands.map((c) => ({ label: c.label, title: c.title, icon: c.icon || a.icon, on: () => go(() => K.addons.run(a.id, c.id)) }))) })));
    const sync = $('.sg-bim-sync');   // Dravo BIM: the sketch changed after the building was made
    if (sync && !sync.hidden) addonBox.append(button({ icon: 'refresh', label: sync.textContent.trim() || 'Yenilə', title: sync.title, cls: 'is-on', on: () => sync.click() }));
    addonBox.hidden = !addonBox.children.length;
    sub.hidden = viewBox.hidden && drawBox.hidden && addonBox.hidden;
    paintTool();
    paintState();
  }

  // ---- the sidebar and the toolbar ----
  const views = button({ icon: 'views', title: 'Baxışlar: üstdən, öndən, izometrik, perspektiv, göstərmə', on: (e, b) => openMenu(b, items('views'), { align: 'side', filter: true }) });
  const tree = button({ icon: 'outliner', title: 'Struktur: qruplar və komponentlər', on: () => setLeft(left === 'tree' ? '' : 'tree') });
  const [pick, cam, org] = SIDE.map((g) => g.map(toolButton));
  const side = bar('dvh-side', 'Ortaq alətlər', ...pick, sep(), ...cam, views, sep(), ...org, sep(), tree);
  side.setAttribute('aria-orientation', 'vertical');
  const pins = el('div', 'dvh-pins');
  const tool = bar('dvh-tool', 'Dəyişmə alətləri', ...groups(EDIT), pins);

  // ---- the right bar: the panels ----
  const strip = tabs('Panellər', (id) => (rightOpen() && id === currentTab() ? showRight(false) : tab(id)), { tall: true });
  strip.classList.add('dvh-strip');
  /** A dock's head: its name, and what closes it (an add-on's panel has its own). */
  const dockHead = (cls, close) => { const h = el('div', `dvh-phead ${cls}`), name = el('b', '', ''); h.append(name, button({ icon: 'close', title: 'Paneli bağla', on: close })); h.name = (t) => { name.textContent = t; }; return h; };
  const rightHead = dockHead('is-right', () => showRight(false)), leftHead = dockHead('is-left', () => setLeft(''));
  leftHead.name('Layihə');
  const coreTab = (id) => $(`aside.mc-right .sg-panel-tab[data-tab="${id}"]`);
  const coreShown = (which) => !document.body.classList.contains(`sg-hide-${which}`);
  function showCore(which, open) { if (coreShown(which) !== open) $(`.sg-quick-controls [data-dv-panel="${which}"]`)?.click(); }
  const rightOpen = () => coreShown('right') || !!K.panels.current();
  const currentTab = () => K.panels.current() || $('aside.mc-right .sg-panel-tab.is-active')?.dataset.tab;
  const keep = (open) => api.storage.set('right', open);   // open or shut, as the user left it
  function showRight(open) { if (!open) K.panels.close(); showCore('right', open); keep(open); layout(); }
  let toCore = false;   // an add-on's panel closes because a core tab takes its place
  function tab(id) {
    if (RIGHT[id]) { toCore = true; setTimeout(() => { toCore = false; }, 50); K.panels.close(); coreTab(id)?.click(); } else K.panels.open(id);
    showCore('right', true);
    keep(true);
    layout();
  }
  function paintStrip() {
    strip.paint([...Object.entries(RIGHT).filter(([id]) => coreTab(id)).map(([id, [label, icon]]) => ({ id, label, icon })), ...K.panels.list().map((p) => ({ id: p.id, label: p.label, icon: p.icon }))],
      rightOpen() ? currentTab() : null);
    rightHead.name(RIGHT[currentTab()]?.[0] || '');
  }

  // ---- the left dock: the outliner or Dravo AI ----
  let left = '';
  let turning = false;
  const aiOpen = () => { const d = $('.sg-ai-drawer'); return !!d && !d.hidden; };
  function setLeft(want) {
    left = want;
    turning = true;
    showCore('left', want === 'tree');
    if (want === 'ai' && !aiOpen()) api.use('ai-chat')?.open();
    if (want !== 'ai' && aiOpen()) window.dispatchEvent(new Event('dravo-close-ai'));
    turning = false;
    layout();
  }
  /** What the page says now: the AI opened or closed from elsewhere, a panel folded by the window's size. */
  function readLeft() {
    if (turning || !on) return;
    if (aiOpen()) { left = 'ai'; showCore('left', false); } else left = coreShown('left') ? 'tree' : '';
    layout();
  }

  // ---- the room the docks leave: the sub-header and the toolbar are centred in it, the two bars stand at its sides ----
  let wait = 0;
  function layout() {
    clearTimeout(wait);
    wait = setTimeout(() => {
      if (!on) return;
      const view = K.views.current(), over = !MODEL_VIEWS.has(view) && view !== 'render', right = rightOpen(), plugin = !!K.panels.current();
      root.dataset.dvhLeft = left;
      root.dataset.dvhRight = !right ? '' : plugin ? 'plugin' : 'core';
      root.toggleAttribute('data-dvh-over', over);
      root.style.setProperty('--dvh-l', left === 'ai' || (left && !over) ? 'var(--dvh-w)' : '0px');
      root.style.setProperty('--dvh-r', right && !over ? 'var(--dvh-w)' : '0px');
      tree.classList.toggle('is-on', left === 'tree');
      tree.setAttribute('aria-pressed', String(left === 'tree'));
      ai.setAttribute('aria-pressed', String(left === 'ai'));
      paintStrip();
      sub.classList.remove('is-tight');   // little room between the docks: the views by their pictures, but the open one
      sub.classList.toggle('is-tight', sub.scrollWidth > sub.clientWidth + 1);
      // the core's own dock (unseen) stands where the toolbar is: the BIM dock and others place themselves by it
      const t = tool.getBoundingClientRect();
      if (t.width) { root.style.setProperty('--dvh-tw', `${Math.round(t.width)}px`); root.style.setProperty('--dvh-tx', `${Math.round(t.left)}px`); }
    }, 0);
  }

  // ---- on and off with the mode ----
  let on = false;
  const parts = [header, sub, side, tool, strip, leftHead, rightHead];
  const ownWatch = new MutationObserver(paintState), pageWatch = new MutationObserver(readLeft), tabWatch = new MutationObserver(paintStrip), syncWatch = new MutationObserver(paintSub), nameWatch = new MutationObserver(paintName);
  function watchOwn() { ownWatch.disconnect(); if (on) for (const { o } of linked) ownWatch.observe(o, { attributes: true, attributeFilter: ['disabled', 'aria-disabled'] }); }
  function mount() {
    if (on) return;
    on = true;
    document.body.append(...parts);
    const slot = $('.dv-slot-toolbar');   // the pinned add-on commands move here, and back
    if (slot) pins.append(slot);
    pageWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    for (const [w, s, o] of [[pageWatch, '.sg-ai-drawer', { attributes: true, attributeFilter: ['hidden'] }], [syncWatch, '.sg-bim-sync', { attributes: true, attributeFilter: ['hidden'] }],
      [tabWatch, 'aside.mc-right .sg-panel-tabs', { attributes: true, subtree: true, attributeFilter: ['class'] }], [nameWatch, 'title', { childList: true, characterData: true, subtree: true }]]) { const e = $(s); if (e) w.observe(e, o); }
    showCore('right', !!K.panels.current() || api.storage.get('right', false) === true);
    paintName(); watchOwn(); paintSub(); readLeft(); layout();
    window.dispatchEvent(new Event('resize'));   // the studios and the docks place themselves again
  }
  function unmount() {
    if (!on) return;
    on = false;
    closeMenu();
    const slot = pins.querySelector('.dv-slot-toolbar'), dock = $('.sg-bottom-dock');
    if (slot && dock) dock.insertBefore(slot, dock.querySelector(':scope > .sg-dock-sep'));
    for (const w of [ownWatch, pageWatch, tabWatch, syncWatch, nameWatch]) w.disconnect();
    for (const p of parts) p.remove();
    for (const k of ['data-dvh-left', 'data-dvh-right', 'data-dvh-over']) root.removeAttribute(k);
    for (const v of ['--dvh-l', '--dvh-r', '--dvh-tw', '--dvh-tx']) root.style.removeProperty(v);
    window.dispatchEvent(new Event('resize'));
  }
  const follow = () => (api.use('mode')?.get() === 'hybrid' ? mount() : unmount());
  api.onStop(unmount);
  api.onStop(api.bus.on('mode.changed', follow));
  api.onStop(api.bus.on('tool.changed', paintTool));
  for (const ev of ['view.changed', 'views.changed', 'work.changed', 'addon.changed']) api.onStop(api.bus.on(ev, () => queueMicrotask(() => { if (on) { paintSub(); layout(); } })));
  api.onStop(api.bus.on('panels.changed', ({ id, open } = {}) => {
    if (!on) return;
    if (open) for (const p of K.panels.list()) if (p.open && p.id !== id) K.panels.close(p.id);   // one panel at a time, however it was opened
    if (!open && !toCore && !K.panels.current()) { showCore('right', false); keep(false); }   // closed by its own ×: the dock closes, no other panel comes up
    layout();
  }));
  api.listen(window, 'resize', layout);
  follow();

  api.provide({ tab, left: setLeft, right: showRight, setWork, state: () => ({ on, left, right: rightOpen(), panel: K.panels.current(), work: K.work.get() }) });
}

if (typeof document !== 'undefined') dravo.feature({ id: 'hybrid', requires: ['core', 'viewbar', 'mode', 'addons'], activate: activateHybrid });
