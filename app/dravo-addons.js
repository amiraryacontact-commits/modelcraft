/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo-addons.js — the feature 'addons': the Addon menu (SketchUp's Extensions menu), in the header.
 *
 * Every plugin the features declare (api.addon: Dravo BIM, Dravo CAD, Realistik, Dravo Factory, Dravo Kitchen, Dravo
 * Render, Dravo Sculpt, …) is one row: its icon, its name, its work modes, and its commands under it. Its many buttons
 * do not sit on the screen: they are here, and a command the user uses often is pinned to the bottom toolbar (the
 * toolbar slot). At the top the work mode (all · sketch · BIM · furniture · sculpt · render): what an addon outside it has
 * leaves the screen, the menus and Dravo AI. At the bottom the Addon manager: on / off, restart, what each one is, and
 * the AI audit of its tools (each tool described, its input an object, named in the addon's prompt part).
 *
 * Dravo AI: addon_list, addon_run, addon_enable, work_mode.
 * Nothing of another feature's page is touched: what belongs to an addon carries data-addon="<id>", and one style rule
 * per addon that is off or outside the work mode takes it off the screen.
 */
import { dravo } from './dravo/kernel.js';
import { iconEl as sharedIcon } from './dravo-core.js';

export const WORK_LABEL = { all: 'Hamısı', sketch: 'Sketch', bim: 'BIM', furniture: 'Mebel', sculpt: 'Heykəl', render: 'Render' };
const WORK_ICON = { all: 'ti-layout-grid', sketch: 'ti-pencil', bim: 'ti-building', furniture: 'ti-armchair', sculpt: 'ti-brush', render: 'ti-sun-high' };

export const ADDON_PROMPT = `Dravo's plugins are addons (the Addon menu, like SketchUp's Extensions): each installed add-on package brings its own (for example Realistik, Dravo Factory; Dravo BIM and Dravo CAD when their package is here). Each has commands; addon_list shows them with what is on, and addon_run runs one by name. The work mode (work_mode: all, sketch, bim, furniture, sculpt, render) decides which addons are on the screen and which of their tools you have: when the user asks for work of another mode (a building, a kitchen, a sculpture, a render), switch the work mode first, then use that addon's tools in the next step. Turn an addon on or off (addon_enable) only when the user asks.`;

export const ADDON_TOOLS = [
  { name: 'addon_list', group: 'read', label: 'Addon-lar',
    description: "List Dravo's addons (plugins): id, title, work modes, whether each is on and in the current work mode, and its commands (id and label). Also the current work mode.",
    input_schema: { type: 'object', properties: {} } },
  { name: 'addon_run', group: 'edit', label: 'Addon əmri',
    description: 'Run one command of an addon, by the ids addon_list gives (for example addon "sculpt", command "send-selection"; addon "cad", command "plan"). The addon must be on.',
    input_schema: { type: 'object', properties: { addon: { type: 'string', description: 'The addon id.' }, command: { type: 'string', description: 'The command id.' } }, required: ['addon', 'command'] } },
  { name: 'addon_enable', group: 'edit', label: 'Addon aç/bağla',
    description: 'Turn an addon on or off (only when the user asks). An addon that is off leaves the screen, the menus and your tools.',
    input_schema: { type: 'object', properties: { addon: { type: 'string', description: 'The addon id.' }, on: { type: 'boolean', description: 'true: on, false: off.' } }, required: ['addon', 'on'] } },
  { name: 'work_mode', group: 'edit', label: 'İş rejimi',
    description: 'Set the work mode: all (everything), sketch (drawing and modelling), bim (building, CAD drawings), furniture (Dravo Factory, Dravo Kitchen), sculpt (Dravo Sculpt), render (Realistik, Dravo Render). It decides which addons and tools are on the screen and which tools you have next.',
    input_schema: { type: 'object', properties: { mode: { type: 'string', enum: ['all', 'sketch', 'bim', 'furniture', 'sculpt', 'render'] } }, required: ['mode'] } },
];

/** The AI audit of one addon, without calling the AI: its tools and its prompt part checked against each other. */
export function auditAddon(addon, tools, parts) {
  const mine = tools.filter((t) => [].concat(t.addon ?? []).includes(addon.id));
  const text = parts.filter((p) => [].concat(p.addon ?? []).includes(addon.id)).map((p) => p.text).join('\n');
  const issues = [];
  for (const t of mine) {
    if (String(t.description || '').length < 30) issues.push(`${t.name}: təsviri çox qısadır`);
    if (t.input_schema?.type !== 'object') issues.push(`${t.name}: girişi obyekt deyil`);
    if (text && !text.includes(t.name)) issues.push(`${t.name}: prompt-da adı çəkilmir`);
  }
  if (mine.length && !text) issues.push('AI üçün prompt hissəsi yoxdur');
  if (!addon.commands.length) issues.push('əmri yoxdur');
  return { tools: mine.length, commands: addon.commands.length, issues, ok: !issues.length };
}

/** The shared core's one icon (dravo-core.js): an addon with none shows the puzzle. */
const iconEl = (name, cls = '') => sharedIcon(name || 'ti-puzzle', cls);
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

function activateAddons(api) {
  const K = dravo;
  const say = (t, kind = 'info') => api.notify(t, { kind });
  const run = async (id, cmd) => {
    try { const r = await K.addons.run(id, cmd); if (r?.ok === false) say(r.error || 'Alınmadı', 'warn'); }
    catch (e) { say(String(e?.message || e), 'warn'); }
  };

  // ---- what an addon has on the page: off the screen while the addon is off or outside the work mode ----
  const style = document.createElement('style');
  style.id = 'dv-addons-style';
  document.head.appendChild(style);
  api.onStop(() => style.remove());
  const paintStyle = () => {
    const out = K.addons.list().filter((a) => !a.usable)
      // (the start page's cards choose the work mode: one of another mode stays, its add-on only has to be on)
      .map((a) => `[data-addon~="${a.id}"]${a.on ? ':not(.dv-start-card)' : ''}`);
    // a start card of an add-on whose package is not here (no feature declared it) leads nowhere: off the screen too
    out.push(`.dv-start-card[data-addon]${K.addons.list().map((a) => `:not([data-addon~="${a.id}"])`).join('')}`);
    style.textContent = `${out.join(',\n')} { display: none !important; }`;
    document.documentElement.dataset.dvWork = K.work.get();
  };

  // ---- the header button and its menu ----
  const wrap = el('div', 'dv-addons');
  const toggle = el('button', 'sg-chip-btn dv-addons-btn');
  toggle.type = 'button';
  toggle.title = 'Addon: bütün plugin-lər və onların əmrləri';
  toggle.setAttribute('aria-haspopup', 'menu');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.append(iconEl('ti-puzzle'), el('span', 'dv-addons-btn-label', 'Addon'));
  const menu = el('div', 'dv-addons-menu');
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Addon');
  menu.hidden = true;
  wrap.append(toggle);
  document.body.appendChild(menu);
  api.onStop(() => menu.remove());
  const openRows = new Set(api.storage.get('open', []));

  /** The menu's button of the same thing, after it is painted again: the keyboard stays where it was. */
  const thing = (b) => ['work', 'addonOpen', 'pin', 'run', 'manager'].map((k) => b.dataset[k] ?? '-').join('|');   // (the translator adds marks of its own)
  const sameAs = (b) => { const id = thing(b); return [...menu.querySelectorAll('button')].find((x) => thing(x) === id); };
  function paintMenu() {
    const held = menu.contains(document.activeElement) ? document.activeElement : null;
    menu.replaceChildren();
    const w = K.work.get();
    const seg = el('div', 'dv-addons-work');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'İş rejimi');
    for (const m of K.work.modes()) {
      const b = el('button', 'dv-addons-work-btn' + (m === w ? ' is-on' : ''));
      b.type = 'button';
      b.dataset.work = m;
      b.setAttribute('aria-pressed', String(m === w));
      b.title = `İş rejimi: ${WORK_LABEL[m]}`;
      b.append(iconEl(WORK_ICON[m]), el('span', '', WORK_LABEL[m]));
      seg.append(b);
    }
    menu.append(el('div', 'dv-addons-cap', 'İş rejimi'), seg, el('div', 'dv-addons-cap', 'Addon-lar'));
    const list = K.addons.list();
    if (!list.length) menu.append(el('p', 'dv-addons-empty', 'Hələ addon yoxdur.'));
    for (const a of list) {
      const row = el('div', 'dv-addons-row' + (a.usable ? '' : ' is-dim'));
      const head = el('button', 'dv-addons-head');
      head.type = 'button';
      head.dataset.addonOpen = a.id;
      const open = openRows.has(a.id) && a.on;
      head.setAttribute('aria-expanded', String(open));
      head.title = a.description || a.title;
      const tags = el('span', 'dv-addons-tags');
      if (!a.on) tags.append(el('em', 'is-off', 'bağlı'));
      else if (!a.inWork) tags.append(el('em', '', 'bu iş rejimində deyil'));
      else for (const m of a.workModes) tags.append(el('em', '', WORK_LABEL[m]));
      head.append(iconEl(a.icon, 'dv-addons-ico'), el('b', '', a.title), tags, iconEl(open ? 'ti-chevron-down' : 'ti-chevron-right', 'dv-addons-chev'));
      row.append(head);
      if (open) {
        const cmds = el('div', 'dv-addons-cmds');
        for (const c of a.commands) {
          const line = el('div', 'dv-addons-cmd');
          const go = el('button', 'dv-addons-go');
          go.type = 'button';
          go.setAttribute('role', 'menuitem');
          go.dataset.run = `${a.id}/${c.id}`;
          go.title = c.title;
          go.append(iconEl(c.icon || a.icon), el('span', '', c.label));
          const pin = el('button', 'dv-addons-pin' + (c.pinned ? ' is-on' : ''));
          pin.type = 'button';
          pin.dataset.pin = `${a.id}/${c.id}`;
          pin.title = c.pinned ? 'Toolbar-dan götür' : 'Toolbar-a bərkit';
          pin.setAttribute('aria-pressed', String(c.pinned));
          pin.append(iconEl(c.pinned ? 'ti-pinned' : 'ti-pin'));
          line.append(go, pin);
          cmds.append(line);
        }
        row.append(cmds);
      }
      menu.append(row);
    }
    const mgr = el('button', 'dv-addons-mgr');
    mgr.type = 'button';
    mgr.dataset.manager = '';
    mgr.append(iconEl('ti-settings'), el('span', '', 'Addon meneceri…'));
    menu.append(mgr);
    if (held) (sameAs(held) || menu.querySelector('button'))?.focus({ preventScroll: true });
  }
  let by = toggle;   // the button the menu hangs from (the header's, or the unified screen's)
  const setOpen = (open, anchor = toggle) => {
    if (open) { paintMenu(); by = anchor; }
    menu.hidden = !open;
    by.classList.toggle('is-on', open);
    by.setAttribute('aria-expanded', String(open));
    if (!open) return;
    const r = by.getBoundingClientRect();
    menu.style.top = `${Math.round(r.bottom + 6)}px`;
    menu.style.left = `${Math.max(8, Math.min(Math.round(r.left), innerWidth - menu.offsetWidth - 8))}px`;
    menu.querySelector('.dv-addons-head')?.focus({ preventScroll: true });
  };
  // the arrows walk the menu, Escape goes back to its button (as in every menu of Dravo, dravo/ui.js)
  const menuKey = (e) => {
    if (menu.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); by.focus(); return; }
    const all = [...menu.querySelectorAll('button')], at = all.indexOf(document.activeElement);
    if (!all.length || (at < 0 && document.activeElement !== by)) return;
    const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? all.length - 1 : at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to == null) return;
    e.preventDefault(); e.stopPropagation();
    all[(to + all.length) % all.length].focus();
  };
  api.listen(document, 'keydown', menuKey, true);
  api.listen(toggle, 'click', (e) => { e.stopPropagation(); setOpen(menu.hidden); });
  api.listen(menu, 'click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.work) { K.work.set(b.dataset.work); return; }
    if (b.dataset.addonOpen) {
      const id = b.dataset.addonOpen;
      if (openRows.has(id)) openRows.delete(id); else openRows.add(id);
      api.storage.set('open', [...openRows]);
      paintMenu();
      return;
    }
    if (b.dataset.pin) { const [id, cmd] = b.dataset.pin.split('/'); K.addons.pin(id, cmd, !b.classList.contains('is-on')); return; }
    if (b.dataset.run) { const [id, cmd] = b.dataset.run.split('/'); setOpen(false); run(id, cmd); return; }
    if (b.dataset.manager !== undefined) { setOpen(false); openManager(); }
  });
  api.listen(document, 'pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target) && !wrap.contains(e.target) && !by.contains(e.target)) setOpen(false); });
  api.listen(window, 'resize', () => setOpen(false));
  api.slots.header.add(wrap, 12);

  // ---- pinned commands: in the bottom toolbar ----
  const pinBar = el('div', 'dv-addons-pins');
  pinBar.setAttribute('role', 'group');
  pinBar.setAttribute('aria-label', 'Bərkidilmiş addon əmrləri');
  api.slots.toolbar.add(pinBar, 50);
  function paintPins() {
    pinBar.replaceChildren();
    for (const k of K.addons.pins()) {
      const [id, cmd] = k.split('/');
      const a = K.addons.get(id);
      const c = a?.commands.find((x) => x.id === cmd);
      if (!a || !c || !a.usable) continue;
      const b = el('button', 'sg-dock-btn dv-addons-pinned');
      b.type = 'button';
      b.dataset.run = k;
      b.dataset.addon = id;
      b.title = `${a.title}: ${c.title}`;
      b.append(iconEl(c.icon || a.icon), el('span', '', c.label));
      pinBar.append(b);
    }
    pinBar.hidden = !pinBar.children.length;
  }
  api.listen(pinBar, 'click', (e) => { const b = e.target.closest('[data-run]'); if (b) { const [id, cmd] = b.dataset.run.split('/'); run(id, cmd); } });

  // ---- the Addon manager ----
  let dlg = null;
  function openManager() {
    dlg?.remove();
    dlg = el('dialog', 'dv-addons-dlg');
    dlg.setAttribute('aria-label', 'Addon meneceri');
    document.body.appendChild(dlg);
    paintManager();
    dlg.addEventListener('close', () => { dlg?.remove(); dlg = null; });
    dlg.addEventListener('click', onManager);
    dlg.showModal();
  }
  api.onStop(() => dlg?.remove());
  function paintManager() {
    if (!dlg) return;
    const tools = K.ai.tools.all(), parts = K.ai.prompt.parts();
    dlg.replaceChildren();
    const head = el('div', 'dv-addons-dlg-head');
    const close = el('button', 'dv-addons-x');
    close.type = 'button';
    close.dataset.close = '';
    close.title = 'Bağla';
    close.append(iconEl('ti-x'));
    head.append(iconEl('ti-puzzle'), el('h2', '', 'Addon meneceri'), close);
    dlg.append(head, el('p', 'dv-addons-note', 'Hər plugin bir addon-dur. Bağlı addon ekrandan, menyulardan və Dravo AI-ın alətlərindən çıxır. AI auditi addon-un alətlərini və prompt hissəsini bir-biri ilə yoxlayır.'));
    const list = el('div', 'dv-addons-cards');
    for (const a of K.addons.list()) {
      const au = auditAddon(a, tools, parts);
      const card = el('div', 'dv-addons-card' + (a.on ? '' : ' is-off'));
      const top = el('div', 'dv-addons-card-top');
      const sw = el('button', 'dv-addons-switch' + (a.on ? ' is-on' : ''));
      sw.type = 'button';
      sw.dataset.enable = a.id;
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', String(a.on));
      sw.title = a.on ? 'Bağla' : 'Aç';
      top.append(iconEl(a.icon, 'dv-addons-ico'), el('b', '', a.title), el('small', '', 'v' + a.version), sw);
      const meta = el('div', 'dv-addons-meta');
      meta.append(el('span', '', a.workModes.map((m) => WORK_LABEL[m]).join(' · ') || 'Hər iş rejimi'),
        el('span', '', `${au.commands} əmr`), el('span', '', `${au.tools} AI aləti`));
      const audit = el('div', 'dv-addons-audit' + (au.ok ? ' is-ok' : ' is-warn'));
      audit.append(iconEl(au.ok ? 'ti-shield-check' : 'ti-alert-triangle'), el('span', '', au.ok ? 'AI auditi: hər şey qaydasındadır' : `AI auditi: ${au.issues.length} qeyd`));
      if (!au.ok) { const ul = el('ul'); for (const i of au.issues.slice(0, 6)) ul.append(el('li', '', i)); audit.append(ul); }
      const actions = el('div', 'dv-addons-actions');
      const re = el('button', 'dv-addons-restart');
      re.type = 'button';
      re.dataset.restart = a.id;
      re.append(iconEl('ti-refresh'), el('span', '', 'Yenidən başlat'));
      re.disabled = !a.on;
      actions.append(re);
      card.append(top, el('p', '', a.description), meta, audit, actions);
      list.append(card);
    }
    dlg.append(list);
    const failed = K.features().filter((f) => f.state === 'failed');
    if (failed.length) {
      const box = el('div', 'dv-addons-failed');
      box.append(el('b', '', 'Başlamayan hissələr'));
      for (const f of failed) box.append(el('div', '', `${f.id}: ${f.error || 'naməlum səbəb'}`));
      dlg.append(box);
    }
  }
  async function onManager(e) {
    if (e.target === dlg) { dlg.close(); return; }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.close !== undefined) { dlg.close(); return; }
    if (b.dataset.enable) { await K.addons.setEnabled(b.dataset.enable, !b.classList.contains('is-on')); return; }
    if (b.dataset.restart) {
      b.disabled = true;
      try { const s = await K.addons.restart(b.dataset.restart); say(s === 'active' ? 'Yenidən başladı' : `Başlamadı: ${s}`, s === 'active' ? 'ok' : 'warn'); }
      catch (x) { say(String(x?.message || x), 'warn'); }
      paintManager();
    }
  }

  // ---- everything follows the addons and the work mode ----
  const paintAll = () => { paintStyle(); paintPins(); if (!menu.hidden) paintMenu(); paintManager(); };
  for (const ev of ['addon.changed', 'addon.pins', 'work.changed', 'feature.active', 'feature.off', 'feature.failed']) api.onStop(K.bus.on(ev, paintAll));
  paintAll();

  // ---- Dravo AI ----
  api.ai.prompt.add(ADDON_PROMPT, 6);
  const RUN = {
    addon_list: async () => ({ ok: true, work: K.work.get(), modes: K.work.modes(), addons: K.addons.list().map((a) => ({ id: a.id, title: a.title, on: a.on, inWork: a.inWork, workModes: a.workModes, commands: a.commands.map((c) => ({ id: c.id, label: c.label })) })) }),
    addon_run: async ({ addon, command } = {}) => {
      try { const r = await K.addons.run(String(addon || ''), String(command || '')); return r && typeof r === 'object' ? { ok: true, ...r } : { ok: true, result: r ?? null }; }
      catch (e) { return { ok: false, error: String(e?.message || e) }; }
    },
    addon_enable: async ({ addon, on } = {}) => {
      try { return { ok: true, on: await K.addons.setEnabled(String(addon || ''), !!on) }; } catch (e) { return { ok: false, error: String(e?.message || e) }; }
    },
    work_mode: async ({ mode } = {}) => {
      try { return { ok: true, mode: K.work.set(String(mode || '')), note: 'The tools of this work mode come with your next step.' }; } catch (e) { return { ok: false, error: String(e?.message || e) }; }
    },
  };
  for (const t of ADDON_TOOLS) api.ai.tools.register({ ...t, run: RUN[t.name] });

  api.provide({ open: (anchor) => setOpen(true, anchor), close: () => setOpen(false), toggle: (anchor) => setOpen(menu.hidden, anchor), manager: openManager });
}

if (typeof document !== 'undefined') dravo.feature({ id: 'addons', activate: activateAddons });
