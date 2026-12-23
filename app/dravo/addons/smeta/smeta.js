/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Smeta (the add-on package app/dravo/addons/smeta, addon.json): the cost estimate of the building in Dravo BIM.
 * The quantities are the BIM engine's; the prices are the user's own list. One panel, three tabs:
 *
 *   Smeta      the total and what it leaves out, element types no price is for (tied to a price row here), the chapters, the sums
 *   Qiymətlər  the price list: material, labour, equipment, transport of a unit; from an Excel, Word or CSV file, and back to Excel
 *   Ayarlar    currency, rate, VAT and the other shares; the consumption norms; what of the model goes with which price row
 *
 * The library is kept by the BIM server (cost.py), one for all projects of this computer: every change is saved at once and can be
 * taken back (the header's undo, S.undo). No price is ever made up: a row without one says so, and an estimate with such rows says it is not whole.
 *
 *   provide: open(tab) · close() · estimate() · prices(o) · setPrices(rows) · setTerms(o) · link(name, code) · state()
 */
import { dravo } from '../../kernel.js';
import { iconEl } from '../../../dravo-core.js';
import { dravoName } from '../../brand.js';
import { REF_ACCEPT, readReference } from '../../references.js';
import { chapterKey, numbers, say, words } from './words.js';
import * as E from './estimate.js';
import { registerSmetaAi } from './ai.js';

export const SMETA_NAME = 'Dravo Smeta';
const TABS = { estimate: 'ti-receipt', prices: 'ti-tags', settings: 'ti-adjustments' };
const TERMS = ['vat', 'labourTax', 'overheads', 'profit'];
const ROWS_SHOWN = 150;
/** The heading of the list as a file: names its own reader (cost.py HEADINGS) knows. */
const FILE_HEAD = {
  az: ['Kod', 'Ad', 'Vahid', 'Bölmə', 'Material', 'Əmək', 'Texnika', 'Nəqliyyat'], ru: ['Код', 'Наименование', 'Единица', 'Раздел', 'Материал', 'Труд', 'Машины', 'Транспорт'],
  en: ['Code', 'Name', 'Unit', 'Chapter', 'Material', 'Labour', 'Equipment', 'Transport'],
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function activateSmeta(api) {
  const w = () => words(), bim = () => api.use('bim') ?? null;
  const ask = (path, body) => bim().request(path, body);
  const why = (e) => (e?.down ? w().down : e?.message || String(e));
  /** tab · lib: the library · est: the last estimate, of the building's `version` · stale: a price changed since · none: no building · failed: why there is nothing to show · note: the line under the tabs */
  const S = { tab: 'estimate', lib: null, est: null, stale: true, none: false, failed: '', busy: '', note: null, q: '', show: 'all', edit: null, undo: [], shut: new Set(), open: new Set() };
  const list = () => E.activeList(S.lib);
  const chapterName = (k) => w().chapters[k] || k || w().chapters.Other;

  // ---- the panel ----
  const panel = document.createElement('section');
  panel.className = 'dv-sm';
  panel.dataset.addon = 'smeta';
  panel.hidden = true;
  panel.setAttribute('aria-label', SMETA_NAME);
  panel.innerHTML = `<header class="dv-sm-head"><span class="dv-sm-title"></span><span class="dv-sm-sub"></span><button type="button" class="dv-sm-ico" data-act="undo" hidden><i class="ti ti-arrow-back-up"></i></button><button type="button" class="dv-sm-x" data-act="close">×</button></header>
    <div class="dv-sm-tabs" role="tablist"></div><div class="dv-sm-say" role="status" hidden></div><div class="dv-sm-body"></div><footer class="dv-sm-foot" hidden></footer>`;
  const $ = (s) => panel.querySelector(s), body = $('.dv-sm-body');
  $('.dv-sm-title').append(iconEl('smeta'), SMETA_NAME);
  document.body.appendChild(panel);
  api.onStop(() => panel.remove());

  let quiet = 0;
  /** What just happened. */
  function tell(text, { kind = 'ok' } = {}) {
    clearTimeout(quiet);
    S.note = text ? { text: dravoName(text), kind } : null;
    if (text && kind === 'ok') quiet = setTimeout(() => { S.note = null; paintNote(); }, 9000);
    paintNote();
  }
  api.onStop(() => clearTimeout(quiet));
  function paintNote() {
    const el = $('.dv-sm-say'), n = S.busy ? { text: S.busy, kind: 'busy' } : S.note;
    el.hidden = !n;
    el.dataset.kind = n?.kind || '';
    el.textContent = n?.text || '';
    $('[data-act="undo"]').hidden = !S.undo.length;
  }
  /** Something that takes a while: said on the line until it is done. */
  async function busy(text, fn) { S.busy = text; paintNote(); try { return await fn(); } finally { S.busy = ''; paintNote(); } }

  // ---- the library: read, changed, taken back ----
  let line = Promise.resolve();   // one save after another, in the order they were made
  const save = (kind, data) => { line = line.catch(() => {}).then(() => ask('cost/library', { kind, data })); return line; };
  const parts = ({ settings, norms, mapping, pricelists } = S.lib) => ({ settings, norms, mapping, pricelists });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  async function load() { S.lib = await ask('cost/library'); return S.lib; }
  /** The library's files as S.lib has it now, where it is not as it was. */
  async function push(was) {
    const now = structuredClone(parts()), jobs = [];
    for (const k of ['settings', 'norms', 'mapping']) if (!same(now[k], was[k])) jobs.push([k, now[k]]);
    for (const l of now.pricelists) if (!same(l, was.pricelists.find((x) => x.id === l.id))) jobs.push(['pricelist', l]);
    for (const l of was.pricelists) if (!now.pricelists.some((x) => x.id === l.id)) jobs.push(['deletePricelist', { id: l.id }]);
    try { await Promise.all(jobs.map(([k, d]) => save(k, d))); } catch (e) { S.undo = []; await line.catch(() => {}); await load().catch(() => {}); paint(); throw e; }   // not saved: the panel shows what the server has
  }
  async function change(fn, note) {
    if (!S.lib) await load();
    const was = structuredClone(parts());
    fn(S.lib);
    S.lib.mapping = E.clearGone(S.lib.mapping, was.mapping);
    if (same(was, parts())) return false;
    S.undo.push(was);
    if (S.undo.length > 30) S.undo.shift();
    S.stale = true;
    await push(was);
    tell(note || w().saved);
    return true;
  }
  async function undo() {
    const to = S.undo.pop();
    if (!to) return;
    const was = structuredClone(parts());
    Object.assign(S.lib, to, { mapping: E.clearGone(to.mapping, was.mapping) });
    S.stale = true;
    await push(was);
    tell(w().undone);
    if (S.tab === 'estimate') await count(); else paint();
  }

  // ---- the estimate ----
  /** The estimate of the building as it stands, with the prices as they are now; worked out again only when one of them changed. */
  async function fresh() {
    const b = await bim().building();
    if (!b) { S.est = null; S.none = true; throw new Error(w().noBuilding); }
    S.none = false;
    await line.catch(() => {});
    if (!S.lib) await load();
    if (!S.est || S.stale || S.version !== b.version) {
      S.stale = false;
      try { S.est = await ask('cost/estimate', {}); } catch (e) { S.stale = true; throw e; }
      S.version = b.version;
    }
    return S.est;
  }
  let turn = 0;
  async function count() {
    const me = ++turn;
    S.busy = S.lib ? w().counting : w().starting;
    S.failed = '';
    paintNote();
    try { await fresh(); if (S.note?.kind === 'warn') S.note = null; } catch (e) { if (!S.none && me === turn) { if (S.est) tell(why(e), { kind: 'warn' }); else S.failed = why(e); } }
    if (me !== turn) return;
    S.busy = '';
    paint();
  }
  const usedCodes = () => (S.est ? new Set(S.est.chapters.flatMap((c) => c.lines.map((l) => l.code))) : E.codesUsed(S.lib?.mapping));

  // ---- the pages ----
  const options = (rows, sel) => {
    const by = Map.groupBy(rows, (r) => (E.CHAPTERS.includes(r.chapter) ? r.chapter : 'Other'));
    return E.CHAPTERS.filter((c) => by.has(c)).map((c) => `<optgroup label="${esc(chapterName(c))}">${by.get(c).map((r) => `<option value="${esc(r.code)}"${r.code === sel ? ' selected' : ''}>${esc(r.name || r.code)}, ${esc(E.unitText(r.unit))}</option>`).join('')}</optgroup>`).join('');
  };
  const more = (id, title, inner, count = '') => `<details class="dv-sm-more" data-more="${id}"${S.open.has(id) ? ' open' : ''}><summary>${esc(title)}${count ? ` <i>${count}</i>` : ''}</summary>${inner}</details>`;

  /** In place of a page: why it is empty, and the button that helps. */
  const blank = (icon, text, act, label) => `<div class="dv-sm-empty"><i class="ti ${icon}" aria-hidden="true"></i><p>${esc(text)}</p><button type="button" class="is-primary" data-act="${act}">${esc(label)}</button></div>`;
  const unread = () => (S.failed ? blank('ti-plug-connected-x', S.failed, 'retry', w().retry) : '');

  function pageEstimate() {
    const t = w(), n = numbers(), est = S.est;
    if (!est) return S.none ? blank('ti-building-community', t.noBuilding, 'bim', t.openBim) : unread();
    const cur = est.settings.currency, other = est.settings.other, T = est.totals, g = E.gaps(est, S.lib);
    const lines = E.gapLines({ ...g, types: [] }, t, say);
    const card = `<section class="dv-sm-total" data-level="${g.level}"><span>${esc(Number(est.settings.vat) > 0 ? t.totalVat : t.total)}</span>
      ${g.level === 'empty' ? `<b>${esc(t.noPriceYet)}</b>` : `<b>${n.money(T.total)} <small>${esc(cur)}</small></b>${other ? `<em>${n.money(T.other)} ${esc(other)}</em>` : ''}`}
      ${(lines.length ? lines : g.types.length ? [] : [t.level.ok]).map((x) => `<p>${esc(x)}</p>`).join('')}
      ${g.level === 'empty' || g.noPrice.length ? `<button type="button" class="is-primary" data-act="fill">${esc(t.fill)}</button>` : ''}</section>`;
    const rows = list()?.rows || [];
    const left = !g.types.length ? '' : `<section class="dv-sm-part"><h4>${esc(t.left)}</h4><p class="dv-sm-hint">${esc(t.leftHint)}</p>${g.types.map((u, i) => `<label class="dv-sm-link"><span>${esc(u.name)} <i>${u.count}</i></span>
      <select data-link="${i}"><option value="">${esc(t.choose)}</option><option value="+">+ ${esc(t.newRow)}</option>${options(rows)}</select></label>`).join('')}</section>`;
    const chapters = est.chapters.map((ch) => `<details class="dv-sm-ch" data-ch="${esc(ch.name)}"${S.shut.has(ch.name) ? '' : ' open'}><summary><span>${esc(chapterName(ch.name))}</span><b>${ch.direct > 0 ? n.money(ch.direct) : ''}</b></summary>
      ${ch.lines.map((l) => `<div class="dv-sm-line"><span>${esc(l.name || l.code)}</span>${l.unitPrice > 0 ? `<b>${n.money(l.value)}</b>` : `<button type="button" class="dv-sm-fix" data-act="price" data-v="${esc(l.code)}">${esc(t.write)}</button>`}
        <small>${esc(l.code)} · ${n.qty(l.qty)} ${esc(E.unitText(l.unit))}${l.unitPrice > 0 ? ` × ${n.money(l.unitPrice)}` : ''}</small></div>`).join('')}</details>`).join('');
    const sums = g.level === 'empty' ? '' : `<dl class="dv-sm-sums">${E.sumsOf(est, t).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${n.money(v)}</dd></div>`).join('')}</dl>`;
    return card + left + chapters + sums;
  }

  /** The rows the page shows: by the word looked for and the choice, a chapter after another. */
  function rowsNow() {
    const rows = list()?.rows || [], q = S.q.trim().toLowerCase(), used = usedCodes();
    const fits = { all: () => true, used: (r) => used.has(r.code), empty: (r) => !E.hasPrice(r) };
    const counts = Object.fromEntries(Object.entries(fits).map(([k, f]) => [k, rows.filter(f).length]));
    const ch = (r) => { const i = E.CHAPTERS.indexOf(r.chapter); return i < 0 ? E.CHAPTERS.length - 1 : i; };
    const out = rows.filter((r) => r.code === S.edit || (fits[S.show](r) && (!q || `${r.code} ${r.name}`.toLowerCase().includes(q)))).sort((a, b) => ch(a) - ch(b));
    return { rows: out, counts };
  }
  function rowHtml(r) {
    const t = w(), n = numbers(), sum = E.unitPrice(r), linked = E.codesUsed(S.lib.mapping).has(r.code), on = S.edit === r.code;
    return `<div class="dv-sm-row${sum > 0 ? '' : ' is-empty'}" data-code="${esc(r.code)}"><div class="dv-sm-rh"><span>${esc(r.name || r.code)} <small>${esc(E.unitText(r.unit))}</small></span><output>${sum > 0 ? n.money(sum) : ''}</output>
      <button type="button" data-act="edit" data-v="${esc(r.code)}" class="dv-sm-ico${on ? ' is-on' : ''}" aria-expanded="${on}" title="${esc(t.edit)}" aria-label="${esc(t.edit)}"><i class="ti ti-dots"></i></button></div>
      <div class="dv-sm-four">${E.PRICE.map((k) => `<input type="text" inputmode="decimal" autocomplete="off" data-p="${k}" value="${n.field(r[k])}" aria-label="${esc(`${r.name || r.code}: ${t.four[k]}`)}">`).join('')}</div>
      ${on ? `<div class="dv-sm-grid"><label class="is-wide"><span>${esc(t.name)}</span><input type="text" data-r="name" maxlength="200" value="${esc(r.name)}"></label>
        <label><span>${esc(t.code)}</span><input type="text" data-r="code" maxlength="40" value="${esc(r.code)}"${linked ? ` disabled title="${esc(t.codeUsed)}"` : ''}></label><label><span>${esc(t.unit)}</span><input type="text" data-r="unit" maxlength="20" value="${esc(r.unit)}"></label>
        <label class="is-wide"><span>${esc(t.chapter)}</span><select data-r="chapter">${E.CHAPTERS.map((c) => `<option value="${esc(c)}"${c === (r.chapter || 'Other') ? ' selected' : ''}>${esc(chapterName(c))}</option>`).join('')}</select></label>
        <button type="button" class="is-wide" data-act="drop" data-v="${esc(r.code)}"><i class="ti ti-trash"></i> ${esc(t.remove)}</button></div>` : ''}</div>`;
  }
  function rowsHtml() {
    const t = w(), { rows } = rowsNow(), shown = rows.slice(0, ROWS_SHOWN);
    let ch = null;
    return `${shown.map((r) => { const c = E.CHAPTERS.includes(r.chapter) ? r.chapter : 'Other', head = c === ch ? '' : `<h5>${esc(chapterName(c))}</h5>`; ch = c; return head + rowHtml(r); }).join('')}
      ${rows.length ? '' : `<p class="dv-sm-hint">${esc(t.nothing)}</p>`}${rows.length > shown.length ? `<p class="dv-sm-hint">${esc(say(t.more, { n: rows.length - shown.length }))}</p>` : ''}`;
  }
  function pagePrices() {
    const t = w(), l = list();
    if (!l) return unread();
    const { counts } = rowsNow(), attached = (api.use('references')?.wire?.() || []).filter((r) => r.role === 'price');
    return `<label class="dv-sm-f"><span>${esc(t.list)}</span><select data-k="priceList">${S.lib.pricelists.map((x) => `<option value="${esc(x.id)}"${x === l ? ' selected' : ''}>${esc(dravoName(x.name))}, ${esc(x.currency)}</option>`).join('')}</select></label>
      ${attached.map((r, i) => `<button type="button" class="dv-sm-wide" data-act="attached" data-v="${i}"><i class="ti ti-paperclip"></i> <span>${esc(say(t.attached, { name: r.name }))}</span></button>`).join('')}
      <div class="dv-sm-find"><input type="text" data-q placeholder="${esc(t.search)}" aria-label="${esc(t.search)}" value="${esc(S.q)}"><button type="button" data-act="add"><i class="ti ti-plus"></i> ${esc(t.add)}</button></div>
      <div class="dv-sm-seg" role="group">${Object.entries(t.show).map(([k, x]) => `<button type="button" data-act="show" data-v="${k}" class="${S.show === k ? 'is-on' : ''}" aria-pressed="${S.show === k}">${esc(x)}${k === 'used' && !S.est ? '' : ` <i>${counts[k]}</i>`}</button>`).join('')}</div>
      <div class="dv-sm-rows"><div class="dv-sm-four dv-sm-heads" aria-hidden="true">${E.PRICE.map((k) => `<span>${esc(t.four[k])}</span>`).join('')}</div><div data-rows>${rowsHtml()}</div></div>
      ${more('list', t.aboutList, `<div class="dv-sm-grid"><label class="is-wide"><span>${esc(t.listName)}</span><input type="text" data-l="name" maxlength="120" value="${esc(dravoName(l.name))}"></label>
        <label><span>${esc(t.currency)}</span><input type="text" data-l="currency" maxlength="3" value="${esc(l.currency)}"></label><label><span>${esc(t.year)}</span><input type="text" inputmode="numeric" data-l="year" maxlength="4" value="${esc(l.year ?? '')}"></label>
        <label class="is-wide"><span>${esc(t.source)}</span><input type="text" data-l="source" maxlength="300" value="${esc(l.source)}"></label>
        <button type="button" data-act="newlist"><i class="ti ti-copy-plus"></i> ${esc(t.newList)}</button><button type="button" data-act="dellist"${S.lib.pricelists.length > 1 ? '' : ' disabled'}><i class="ti ti-trash"></i> ${esc(t.delList)}</button></div>`)}
      <p class="dv-sm-hint">${esc(t.shared)}</p>`;
  }

  function pageSettings() {
    const t = w(), n = numbers(), s = S.lib?.settings;
    if (!s) return unread();
    const f = (k, label, v, mode = 'decimal') => `<label><span>${esc(label)}</span><input type="text" inputmode="${mode}" autocomplete="off" data-k="${k}" value="${esc(v)}"></label>`;
    const norms = S.lib.norms?.norms || [], links = E.links(S.lib.mapping), rows = list()?.rows || [];
    const linkText = (l) => [t.classes[l.cls] || l.cls, l.text].filter(Boolean).join(': ') + (l.norm ? ` (${norms.find((x) => x.code === l.norm)?.name || l.norm})` : '');
    return `<section class="dv-sm-part"><h4>${esc(t.terms)}</h4><div class="dv-sm-grid">${f('currency', t.currency, s.currency, 'text')}${f('other', t.other, s.other || '', 'text')}
        ${s.other ? f('rate', say(t.rate, { o: s.other, c: s.currency }), n.field(s.rate)) : ''}${TERMS.map((k) => f(k, say(t.pct, { x: t.sums[k] }), n.field(s[k] ?? 0))).join('')}</div></section>
      ${more('norms', t.norms, `<p class="dv-sm-hint">${esc(t.normsHint)}</p>${norms.map((x, i) => `<label class="dv-sm-norm"><span>${esc(x.name || x.code)}${x.indicative ? ` <i>${esc(t.sample)}</i>` : ''}</span><input type="text" inputmode="decimal" autocomplete="off" data-n="${i}" value="${n.field(x.value)}"><small>${esc(x.unit)}</small></label>`).join('')}`, norms.length)}
      ${more('links', t.links, `<p class="dv-sm-hint">${esc(t.linksHint)}</p>${links.map((l, i) => `<div class="dv-sm-link"><span>${esc(linkText(l))}</span><select data-at="${i}" aria-label="${esc(linkText(l))}">${rows.some((r) => r.code === l.code) ? '' : `<option value="" selected>${esc(l.code)} ?</option>`}${options(rows, l.code)}</select>
        ${l.own ? `<button type="button" class="dv-sm-ico" data-act="unlink" data-v="${i}" title="${esc(t.unlink)}" aria-label="${esc(t.unlink)}"><i class="ti ti-link-off"></i></button>` : ''}</div>`).join('')}`, links.length)}
      <p class="dv-sm-hint">${esc(t.shared)}</p>`;
  }

  const PAGE = { estimate: pageEstimate, prices: pagePrices, settings: pageSettings };
  let painted = null;
  function paint() {
    if (panel.hidden) return;
    const t = w(), top = painted === S.tab ? body.scrollTop : 0;
    $('.dv-sm-sub').textContent = t.sub;
    for (const k of ['title', 'aria-label']) { $('.dv-sm-x').setAttribute(k, t.close); $('.dv-sm-head [data-act="undo"]').setAttribute(k, t.undo); }
    $('.dv-sm-tabs').innerHTML = Object.entries(TABS).map(([k]) => `<button type="button" role="tab" data-act="tab" data-v="${k}" class="${S.tab === k ? 'is-on' : ''}" aria-selected="${S.tab === k}">${esc(t.tabs[k])}</button>`).join('');
    body.innerHTML = PAGE[S.tab]();
    body.scrollTop = top;
    painted = S.tab;
    const act = (id, icon, label, tip = label, cls = '') => `<button type="button" data-act="${id}" class="${cls}" title="${esc(tip)}"><i class="ti ${icon}"></i>${label ? ` ${esc(label)}` : ''}</button>`;
    const foot = { estimate: S.est ? act('pdf', 'ti-file-type-pdf', 'PDF', `${t.report} (PDF)`) + act('csv', 'ti-file-spreadsheet', t.csv) + act('count', 'ti-refresh', '', t.recount, 'is-ico') : '',
      prices: S.lib ? act('file', 'ti-file-import', t.fromFile, t.fromFileTip) + act('template', 'ti-file-spreadsheet', t.template, t.templateTip) : '', settings: '' }[S.tab];
    $('.dv-sm-foot').innerHTML = foot;
    $('.dv-sm-foot').hidden = !foot;
    paintNote();
  }
  function paintRows() { const el = panel.querySelector('[data-rows]'); if (el) el.innerHTML = rowsHtml(); }

  // ---- a price file ----
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = REF_ACCEPT;
  input.hidden = true;
  document.body.appendChild(input);
  api.onStop(() => input.remove());
  api.listen(input, 'change', () => { const file = input.files[0]; input.value = ''; if (file) go(async () => { const r = await readReference(file, 'price'); await takeFile(r); }); });
  async function takeFile({ type, data }) {
    const t = w();
    if (type === 'pdf') throw new Error(t.pdf);
    const rows = [];
    let bad = null;
    for (const sheet of E.sheetsOf(data)) { try { rows.push(...(await ask('cost/import', { text: E.tidyTable(sheet) })).rows); } catch (e) { bad = e; } }   // a workbook's other sheets need not be prices
    if (!rows.length) throw bad || new Error(t.importNone);
    return takeRows(rows);
  }
  /** Rows into the list; what came in, what did not and why, in one line. */
  async function takeRows(rows) {
    const t = w(), plan = E.mergeRows(list().rows, rows, { chapterKey });
    const left = plan.conflicts.length ? say(t.conflicts, { list: plan.conflicts.join(', ') }) : '', any = plan.updated.length || plan.added.length;
    if (any) await change((lib) => { E.activeList(lib).rows = plan.rows; }, [say(t.imported, { u: plan.updated.length, a: plan.added.length }), plan.added.length ? t.importNew : '', left].filter(Boolean).join(' '));
    else tell([t.importNone, left].filter(Boolean).join(' '), { kind: 'warn' });
    paint();
    return plan;
  }
  function template() {
    const lang = document.documentElement.lang.slice(0, 2), heads = FILE_HEAD[lang] || FILE_HEAD.en, n = (v) => (v == null ? '' : String(v).replace('.', ','));
    const ids = ['code', 'name', 'unit', 'chapter', ...E.PRICE], l = list();
    const rows = l.rows.map((r) => ({ ...r, chapter: chapterName(r.chapter), ...Object.fromEntries(E.PRICE.map((k) => [k, n(r[k])])) }));
    return dravo.report.download(dravo.report.csv({ columns: ids.map((id, i) => ({ id, label: heads[i] })), rows }, { sep: ';' }), `${dravoName(l.name).replace(/[\\/:*?"<>|]+/g, '-')}.csv`, 'text/csv');
  }

  // ---- what the buttons do ----
  const go = async (fn) => { try { await fn(); } catch (e) { tell(why(e), { kind: 'warn' }); } };
  function focusPrice(code) {
    const row = [...panel.querySelectorAll('.dv-sm-row')].find((r) => r.dataset.code === code), i = row?.querySelector('[data-p]');
    row?.scrollIntoView({ block: 'center' });
    i?.focus({ preventScroll: true });
  }
  function toPrice(code) { Object.assign(S, { tab: 'prices', q: '', show: 'all' }); paint(); focusPrice(code); }
  const csv = () => busy(w().counting, async () => {   // the server works the estimate out for its file itself
    if (!(await bim().building())) throw new Error(w().noBuilding);
    await line.catch(() => {});
    return { data: await (await ask('cost/estimate.csv')).arrayBuffer(), name: `${fileName()}.csv`, type: 'text/csv' };
  });
  const fileName = () => `${String(api.mc?.fileName || 'dravo').replace(/\.[a-z0-9]+$/i, '').replace(/[\\/:*?"<>|]+/g, '-')}-smeta`;
  const ACT = {
    close: () => show(false), tab: (v) => toTab(v), retry: () => toTab(S.tab), bim: () => dravo.panels.open('bim'), count: () => { S.stale = true; return count(); }, undo: () => undo(),
    fill: () => { Object.assign(S, { tab: 'prices', q: '', show: 'used' }); paint(); const first = list()?.rows.find((r) => usedCodes().has(r.code) && !E.hasPrice(r)); if (first) focusPrice(first.code); },
    price: (v) => toPrice(v),
    // what this building uses is known once its estimate is worked out; until then, what the model may be linked to
    show: async (v) => { S.show = v; paint(); if (v === 'used' && !S.est) { await busy(w().counting, fresh); if (S.tab === 'prices') paint(); } },
    pdf: () => busy(w().counting, () => dravo.report.save('smeta', { as: 'pdf' })), csv: () => dravo.io.export('smeta-csv'),
    file: () => input.click(), template: () => template(), attached: (v) => takeFile((api.use('references')?.wire?.() || []).filter((r) => r.role === 'price')[Number(v)]),
    edit: (v) => { S.edit = S.edit === v ? null : v; paintRows(); },
    add: async () => { const code = E.nextCode(list().rows); await change((lib) => { E.activeList(lib).rows.push({ code, name: '', unit: '', chapter: 'Other', m: null, l: null, e: null, t: null }); }); S.edit = code; Object.assign(S, { q: '', show: 'all' }); paint(); const i = panel.querySelector(`[data-code="${code}"] [data-r="name"]`); i?.scrollIntoView({ block: 'center' }); i?.focus({ preventScroll: true }); },
    drop: async (v) => { await change((lib) => { const l = E.activeList(lib); l.rows = l.rows.filter((r) => r.code !== v); }); S.edit = null; paint(); },
    // a new list has the codes, names and units of this one, without its prices: what the model is linked to stays
    newlist: async () => { const l = list(), id = `siyahi-${Date.now().toString(36)}`; await change((lib) => { lib.pricelists.push({ ...structuredClone(l), id, name: say(w().copyOf, { name: dravoName(l.name) }), year: new Date().getFullYear(), source: '', note: '', rows: l.rows.map((r) => ({ ...r, m: null, l: null, e: null, t: null })) }); lib.settings.priceList = id; }); S.open.add('list'); paint(); },
    dellist: async () => { const l = list(), t = w(); if (!(await api.confirm(say(t.delAsk, { name: dravoName(l.name), n: l.rows.length }), { ok: t.del, danger: true }))) return; await change((lib) => { lib.pricelists = lib.pricelists.filter((x) => x.id !== l.id); lib.settings.priceList = lib.pricelists[0].id; }); paint(); },
    unlink: async (v) => { const l = E.links(S.lib.mapping)[Number(v)]; await change((lib) => { lib.mapping = E.unlink(lib.mapping, l.at); }); paint(); },
  };
  panel.addEventListener('click', (e) => { const b = e.target.closest('button[data-act]'); if (b && !b.disabled) go(() => ACT[b.dataset.act](b.dataset.v)); });
  panel.addEventListener('toggle', (e) => {
    const d = e.target;
    if (d.dataset?.more) S.open[d.open ? 'add' : 'delete'](d.dataset.more);
    if (d.dataset?.ch) S.shut[d.open ? 'delete' : 'add'](d.dataset.ch);
  }, true);
  panel.addEventListener('input', (e) => { if (e.target.dataset.q != null) { S.q = e.target.value; paintRows(); } });
  // Enter goes down the column, as in a table
  panel.addEventListener('keydown', (e) => {
    const k = e.target.dataset?.p;
    if (e.key !== 'Enter' || !k) return;
    e.preventDefault();
    const all = [...panel.querySelectorAll(`[data-p="${k}"]`)], next = all[all.indexOf(e.target) + (e.shiftKey ? -1 : 1)];
    if (next) { next.focus(); next.select(); } else e.target.blur();
  });

  const wrong = (el) => { el.setAttribute('aria-invalid', 'true'); throw new Error(say(w().badNumber, { v: el.value })); };
  const number = (el, { empty = true, above = -1, upTo = Infinity } = {}) => { const v = E.parseNum(el.value); if (Number.isNaN(v) || (v === null && !empty) || (v !== null && (v <= above || v > upTo))) wrong(el); el.removeAttribute('aria-invalid'); return v; };
  panel.addEventListener('change', (e) => {
    const el = e.target, d = el.dataset, n = numbers();
    go(async () => {
      if (d.p) {   // a price
        const row = el.closest('.dv-sm-row'), code = row.dataset.code, v = number(el);
        el.value = n.field(v);
        const saved = change((lib) => { E.activeList(lib).rows.find((r) => r.code === code)[d.p] = v; });
        const r = list().rows.find((x) => x.code === code), sum = E.unitPrice(r);
        row.querySelector('output').textContent = sum > 0 ? n.money(sum) : '';
        row.classList.toggle('is-empty', !(sum > 0));
        await saved;
      } else if (d.r) {   // the row itself
        const code = el.closest('.dv-sm-row').dataset.code, v = el.value.trim();
        if (d.r === 'code' && (!v || (v !== code && list().rows.some((r) => r.code === v)))) { el.value = code; throw new Error(say(w().codeTaken, { code: v || code })); }
        if (d.r === 'code') S.edit = v;
        const saved = change((lib) => { E.activeList(lib).rows.find((r) => r.code === code)[d.r] = v; });
        paintRows();
        await saved;
      } else if (d.l) {   // the list
        const v = el.value.trim();
        if (d.l === 'currency' && !/^[a-z]{3}$/i.test(v)) { el.value = list().currency; return; }
        await change((lib) => { E.activeList(lib)[d.l] = d.l === 'year' ? Number(v) || null : d.l === 'currency' ? v.toUpperCase() : v; });
        paint();
      } else if (d.k) {   // the terms, and which list is in use
        let v = el.value.trim();
        if (['currency', 'other'].includes(d.k)) { if (v || d.k === 'currency') { if (!/^[a-z]{3}$/i.test(v)) { el.value = S.lib.settings[d.k] || ''; return; } } v = v.toUpperCase(); }
        else if (d.k !== 'priceList') v = number(el, { empty: false, above: d.k === 'rate' ? 0 : -1, upTo: 1000 });   // the range the server keeps
        await change((lib) => { lib.settings[d.k] = v; });
        paint();
      } else if (d.n) {   // a norm: a value the user gave is no longer a sample; without one the engine would leave its work out unsaid
        const v = number(el, { empty: false });
        await change((lib) => { Object.assign(lib.norms.norms[Number(d.n)], { value: v, indicative: false, source: '' }); });
        paint();
      } else if (d.at) {
        if (!el.value) return;
        const l = E.links(S.lib.mapping)[Number(d.at)];
        await change((lib) => { lib.mapping = E.setCode(lib.mapping, l.at, el.value); });
        paint();
      } else if (d.link) await linkGap(E.gaps(S.est, S.lib).types[Number(d.link)], el.value);
    });
  });
  /** An element type the estimate leaves out: with a row of the list, or with a new one the user then prices. */
  async function linkGap(u, choice) {
    if (!u || !choice) return;
    const fresh = choice === '+', code = fresh ? E.nextCode(list().rows) : choice;
    await change((lib) => {
      if (fresh) E.activeList(lib).rows.push({ code, name: u.name, ...E.startOf(u.class), m: null, l: null, e: null, t: null });
      lib.mapping = E.linkType(lib.mapping, u, code);
    }, say(w().linked, { name: u.name, code }));
    if (fresh) toPrice(code); else await count();
  }

  // ---- open, close, the tabs ----
  async function toTab(tab) {
    S.tab = TABS[tab] ? tab : 'estimate';
    S.edit = null;
    if (S.note?.kind === 'ok') S.note = null;
    paint();
    if (S.tab === 'estimate') await count(); else if (!S.lib) await readLib();
  }
  async function readLib() {
    S.busy = w().starting;
    S.failed = '';
    paintNote();
    try { await load(); } catch (e) { S.failed = why(e); } finally { S.busy = ''; paint(); }
  }
  let opening = Promise.resolve();
  /** Opened: the library is read again (the prices are shared by all projects), and the building may have changed. */
  function show(on = true, tab = null) {
    const was = !panel.hidden;
    panel.hidden = !on;
    toggle.classList.toggle('is-on', on);
    if (!on) return Promise.resolve();
    if (!was) { S.lib = null; S.stale = true; S.undo = []; }
    return (opening = go(() => toTab(tab || S.tab)));
  }
  const openPanel = (tab = null) => { if (tab) S.tab = tab; const was = !panel.hidden; dravo.panels.open('smeta'); return was && tab ? go(() => toTab(tab)) : opening; };
  /** The panel open on a tab with the library read: what Dravo AI changes is changed there, seen and taken back as the user's own. */
  const ready = async (tab) => { await openPanel(tab); if (!S.lib) await load(); };

  const V = api.use('viewbar'), toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'sg-bvs-btn sg-bvs-bim';
  toggle.dataset.addon = 'smeta';
  toggle.title = `${SMETA_NAME}: ${w().about}`;
  toggle.append(iconEl('smeta'), Object.assign(document.createElement('span'), { textContent: 'Smeta' }));
  toggle.addEventListener('click', () => (panel.hidden ? openPanel() : show(false)));
  if (V) api.onStop(V.add(toggle, { order: 91 }));
  api.onStop(dravo.panels.register({ id: 'smeta', label: 'Smeta', icon: 'smeta', addon: 'smeta', el: panel, open: () => show(true), close: () => show(false) }));
  api.addon({
    id: 'smeta', title: SMETA_NAME, icon: 'smeta', version: '1.0.0', workModes: ['bim'], description: w().about,
    commands: [
      { id: 'open', label: w().open, icon: 'smeta', title: `${SMETA_NAME}: ${w().sub}`, run: () => openPanel('estimate') },
      { id: 'prices', label: w().tabs.prices, icon: TABS.prices, title: w().list, run: () => openPanel('prices') },
      { id: 'pdf', label: 'PDF', icon: 'ti-file-type-pdf', title: `${w().report} (PDF)`, run: () => dravo.report.save('smeta', { as: 'pdf' }) },
      { id: 'csv', label: w().csv, icon: 'ti-file-spreadsheet', title: `${w().report} (CSV)`, run: () => dravo.io.export('smeta-csv') },
    ],
  });
  api.onStop(dravo.report.register({ id: 'smeta', title: w().report, addon: 'smeta', icon: TABS.estimate, async build() {
    const n = numbers(), est = await fresh();
    paint();
    return E.estimateReport(est, { t: w(), say, money: n.money, qty: n.qty, chapter: chapterName });
  } }));
  api.onStop(dravo.io.exporter({ id: 'smeta-csv', label: `Smeta (CSV, ${SMETA_NAME})`, ext: 'csv', addon: 'smeta', icon: 'ti-file-spreadsheet', run: csv }));

  api.listen(window, 'keydown', (e) => { if (e.key === 'Escape' && !panel.hidden && panel.contains(document.activeElement)) show(false); });
  // the building was built or changed: the estimate on the screen follows it
  for (const ev of ['bim.built', 'bim.imported', 'project.fresh']) {
    api.onStop(api.bus.on(ev, () => { S.stale = true; if (ev === 'project.fresh') S.est = null; if (!panel.hidden && S.tab === 'estimate') count(); }));
  }
  api.onStop(api.bus.on('references.changed', () => { if (S.tab === 'prices') paint(); }));
  const mo = new MutationObserver(() => paint());
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  api.onStop(() => mo.disconnect());

  // ---- what Dravo AI and the other features use ----
  const caveat = (est) => E.gapLines(E.gaps(est, S.lib), w(), say);
  const face = {
    open: openPanel, close: () => show(false),
    state: () => ({ open: !panel.hidden, tab: S.tab, level: S.est ? E.gaps(S.est, S.lib).level : null }),
    async estimate() {
      if (await bim().building()) await openPanel('estimate');
      const est = await fresh(), g = E.gaps(est, S.lib);
      return {
        complete: g.level === 'ok', leftOut: caveat(est), currency: est.settings.currency, secondCurrency: est.settings.other || null, vatPercent: est.settings.vat,
        totals: g.level === 'empty' ? null : est.totals, priceList: dravoName(est.library?.priceList?.name), notInEstimate: g.types.map((u) => ({ element: u.name, class: u.class, count: u.count })),
        chapters: est.chapters.map((c) => ({ name: chapterName(c.name), direct: c.direct || null, lines: c.lines.map((l) => ({ code: l.code, name: l.name, quantity: l.qty, unit: l.unit, unitPrice: l.unitPrice > 0 ? l.unitPrice : null, value: l.unitPrice > 0 ? l.value : null })) })),
      };
    },
    async prices({ query = '', without_price: empty = false } = {}) {
      await load();
      const q = String(query).trim().toLowerCase(), l = list(), used = E.codesUsed(S.lib.mapping), rows = l.rows.filter((r) => (!q || `${r.code} ${r.name}`.toLowerCase().includes(q)) && (!empty || !E.hasPrice(r)));
      return { list: dravoName(l.name), currency: l.currency, terms: S.lib.settings, total: l.rows.length, withoutPrice: l.rows.filter((r) => !E.hasPrice(r)).length, shown: Math.min(rows.length, 200),
        rows: rows.slice(0, 200).map((r) => ({ code: r.code, name: r.name, unit: r.unit, chapter: r.chapter, material: r.m, labour: r.l, equipment: r.e, transport: r.t, inModel: used.has(r.code) })) };
    },
    async setPrices(rows) {
      await ready('prices');
      const plan = await takeRows(rows);
      return { updated: plan.updated, added: plan.added, unitConflicts: plan.conflicts };
    },
    async setTerms(o) {
      await ready('settings');
      await change((lib) => Object.assign(lib.settings, o));
      paint();
      return { terms: S.lib.settings };
    },
    async link(name, code) {
      if (await bim().building()) await ready('estimate');
      const g = E.gaps(await fresh(), S.lib), u = g.types.find((x) => x.name.toLowerCase() === String(name).trim().toLowerCase());
      if (!u) throw new Error(`"${name}" is not an element type left out of the estimate. Left out: ${g.types.map((x) => x.name).join(', ') || 'none'}`);
      if (!list().rows.some((r) => r.code === code)) throw new Error(`the price list has no code "${code}"`);
      await linkGap(u, code);
      return { element: u.name, code };
    },
  };
  registerSmetaAi(api, face);
  return face;
}

if (typeof document !== 'undefined') dravo.feature({ id: 'smeta', requires: ['core', 'viewbar', 'bim'], activate: (api) => api.provide(activateSmeta(api)) });
