/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ui.js — Dravo's one set of controls (its look is dravo/ui.css): a button, an icon button, a bar, a separator, a menu, a
 * segmented switch, a tab strip. Everything new on the page is made of these, so a button is the same button everywhere:
 * one height, one radius, one font (Inter), one icon per meaning (dravo/icons.js). The design language is shadcn's (quiet
 * surfaces, one accent, thin borders, a visible focus ring); no framework: plain elements.
 */
import { iconEl } from './icons.js';

export function el(tag, cls = '', text = null) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** A button. icon (a meaning), label (shown), title (the tooltip and the name read aloud), key (its shortcut), chev (opens a menu). */
export function button({ icon = null, label = '', title = '', key = '', cls = '', chev = false, on = null, data = null } = {}) {
  const b = el('button', `dvu-btn ${label ? '' : 'is-icon'} ${cls}`.replace(/\s+/g, ' ').trim());
  b.type = 'button';
  if (icon) b.append(iconEl(icon));
  if (label) b.append(el('span', 'dvu-label', label));
  if (chev) b.append(iconEl('down', 'dvu-chev'));
  const t = title || label;
  b.title = key && !t.includes(`(${key})`) ? `${t} (${key})` : t;
  b.setAttribute('aria-label', t);
  if (data) Object.assign(b.dataset, data);
  if (on) b.addEventListener('click', (e) => on(e, b));
  return b;
}
export const sep = () => el('i', 'dvu-sep');
export function bar(cls, label, ...kids) {
  const d = el('div', `dvu-bar ${cls}`);
  d.setAttribute('role', 'toolbar');
  d.setAttribute('aria-label', label);
  d.append(...kids);
  return d;
}
/** A group of buttons in a bar; it takes no room when nothing in it is shown. */
export function group(label, ...kids) {
  const g = el('div', 'dvu-group');
  g.setAttribute('role', 'group');
  g.setAttribute('aria-label', label);
  g.append(...kids);
  return g;
}

// ---- the menu: one at a time, on the body, by its button ----
let shown = null;
export function closeMenu() {
  if (!shown) return;
  const s = shown;
  shown = null;
  s.box.remove();
  s.off();
  s.anchor?.setAttribute('aria-expanded', 'false');
  s.anchor?.classList.remove('is-open');
}
/**
 * items: { label, icon, key, on, checked, disabled } · { head: 'text' } · { sep: true } · { el } (a control of its own)
 * A press on the button of the open menu closes it. Arrow keys, Home and End move, Escape closes; a letter typed goes to the filter.
 */
export function openMenu(anchor, items, { filter = false, align = 'start', cls = '' } = {}) {
  if (shown?.anchor === anchor) { closeMenu(); return null; }
  closeMenu();
  const box = el('div', `dvu-menu ${cls}`.trim());
  box.setAttribute('role', 'menu');
  const list = el('div', 'dvu-menu-list');
  let input = null;
  if (filter) {
    input = el('input', 'dvu-input');
    input.type = 'search';
    input.placeholder = 'Axtar…';
    input.setAttribute('aria-label', 'Menyuda axtar');
    box.append(input);
  }
  box.append(list);
  const rows = [];
  let head = null;
  for (const it of items) {
    if (!it) continue;
    if (it.sep) { list.append(el('hr', 'dvu-menu-sep')); continue; }
    if (it.head) { head = el('div', 'dvu-menu-head', it.head); list.append(head); continue; }
    if (it.el) { const w = el('div', 'dvu-menu-own'); w.append(it.el); list.append(w); continue; }
    const b = el('button', 'dvu-item' + (it.checked ? ' is-on' : ''));
    b.type = 'button';
    b.setAttribute('role', it.checked == null ? 'menuitem' : 'menuitemradio');
    if (it.checked != null) b.setAttribute('aria-checked', String(!!it.checked));
    b.disabled = !!it.disabled;
    if (it.title) b.title = it.title;
    b.append(it.icon ? iconEl(it.icon) : el('i', 'dvu-noico'), el('span', 'dvu-label', it.label));
    if (it.key) b.append(el('kbd', '', it.key));
    if (it.checked) b.append(iconEl('check', 'dvu-tick'));
    b.addEventListener('click', () => { closeMenu(); it.on?.(); });
    list.append(b);
    rows.push({ b, text: String(it.label).toLowerCase(), head });
  }
  document.body.append(box);
  const r = anchor.getBoundingClientRect();
  const h = Math.min(box.offsetHeight, innerHeight - 16), w = box.offsetWidth;
  const below = r.bottom + 6 + h <= innerHeight - 8;
  // beside a tall bar at the window's edge, under or over a flat one
  if (align === 'side') { box.style.left = `${Math.round(r.right + 8)}px`; box.style.top = `${Math.round(Math.max(8, Math.min(r.top, innerHeight - h - 8)))}px`; } else {
    box.style.top = `${Math.round(below ? r.bottom + 6 : r.top > innerHeight / 2 ? Math.max(8, r.top - 6 - h) : r.bottom + 6)}px`;
    box.style.maxHeight = `${Math.round(below ? innerHeight - r.bottom - 14 : Math.max(r.top, innerHeight - r.bottom) - 14)}px`;
    box.style.left = `${Math.round(Math.max(8, Math.min(align === 'end' ? r.right - w : r.left, innerWidth - w - 8)))}px`;
  }
  const seen = () => rows.filter((x) => !x.b.hidden && !x.b.disabled).map((x) => x.b);
  input?.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    for (const x of rows) x.b.hidden = !!q && !x.text.includes(q);
    for (const hd of list.querySelectorAll('.dvu-menu-head')) hd.hidden = !rows.some((x) => x.head === hd && !x.b.hidden);
    for (const s of list.querySelectorAll('.dvu-menu-sep')) s.hidden = !!q;
  });
  const key = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); anchor.focus(); return; }
    const all = seen(), at = all.indexOf(document.activeElement);
    if (e.key === 'Enter' && document.activeElement === input) { e.preventDefault(); all[0]?.click(); return; }
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to == null || (document.activeElement === input && (e.key === 'Home' || e.key === 'End'))) { if (box.contains(e.target)) e.stopPropagation(); return; }
    e.preventDefault(); e.stopPropagation();
    all[(to + all.length) % all.length]?.focus();
  };
  const out = (e) => { if (!box.contains(e.target) && !anchor.contains(e.target)) closeMenu(); };
  const size = () => closeMenu();
  document.addEventListener('keydown', key, true);
  document.addEventListener('pointerdown', out, true);
  window.addEventListener('resize', size);
  shown = { box, anchor, off() { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', out, true); window.removeEventListener('resize', size); } };
  anchor.setAttribute('aria-haspopup', 'menu');
  anchor.setAttribute('aria-expanded', 'true');
  anchor.classList.add('is-open');
  (input || seen()[0])?.focus({ preventScroll: true });
  return box;
}

/** One of several: options [{ id, label, icon, title }]; on(id). paint(id) marks the one that is on. */
export function segmented(label, options, on) {
  const s = el('div', 'dvu-seg');
  s.setAttribute('role', 'group');
  s.setAttribute('aria-label', label);
  for (const o of options) s.append(button({ icon: o.icon, label: o.label, title: o.title || o.label, data: { opt: o.id }, on: () => on(o.id) }));
  s.paint = (id) => { for (const b of s.children) { const v = b.dataset.opt === id; b.classList.toggle('is-on', v); b.setAttribute('aria-pressed', String(v)); } };
  return s;
}

/** A tab strip: tabs [{ id, label, icon }]; only the open tab shows its name when they are many. tall: a column of icons at a panel's side. */
export function tabs(label, on, { tall = false } = {}) {
  const t = el('div', `dvu-tabs${tall ? ' is-tall' : ''}`);
  if (tall) t.setAttribute('aria-orientation', 'vertical');
  t.setAttribute('role', 'tablist');
  t.setAttribute('aria-label', label);
  t.paint = (list, cur) => {
    const have = [...t.children].map((b) => b.dataset.tab).join();
    if (have !== list.map((x) => x.id).join()) {
      t.replaceChildren(...list.map((x) => { const b = button({ icon: x.icon, label: x.label, title: x.title || x.label, data: { tab: x.id }, on: () => on(x.id) }); b.setAttribute('role', 'tab'); return b; }));
    }
    t.classList.toggle('is-tight', list.length > 4);
    for (const b of t.children) { const v = b.dataset.tab === cur; b.classList.toggle('is-on', v); b.setAttribute('aria-selected', String(v)); b.tabIndex = v || !cur ? 0 : -1; }
  };
  t.addEventListener('keydown', (e) => {
    const d = (tall ? { ArrowDown: 1, ArrowUp: -1 } : { ArrowRight: 1, ArrowLeft: -1 })[e.key];
    if (!d) return;
    e.preventDefault();
    const all = [...t.children], i = all.indexOf(document.activeElement);
    const b = all[(i + d + all.length) % all.length];
    b?.focus(); if (!tall) b?.click();   // a standing strip's button also closes its panel: Enter opens it
  });
  return t;
}
