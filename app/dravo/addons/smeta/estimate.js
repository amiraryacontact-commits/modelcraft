/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Smeta's reckoning (the package app/dravo/addons/smeta), without a page: the tests read it as it is.
 *
 *   gaps(est, lib)             what the estimate leaves out: work without a price, elements without a price row, a list in a
 *                              third currency. The engine says "priced" of a row whose price is 0, so its word is not taken.
 *   parseNum, tidyTable        numbers as people and Excel write them (1 454,40 · 1.454,40 · 1,454.40)
 *   sheetsOf, mergeRows        a price file's rows into the list: by code, never over a different unit
 *   linkType, setCode          what ties the model to the list (the library's mapping)
 *   estimateReport             the estimate as the shared core's report
 */
export const PRICE = ['m', 'l', 'e', 't'];
export const CHAPTERS = ['Demolition', 'Earthworks', 'Foundations', 'Structure', 'Walls', 'Roof', 'Doors and windows', 'Finishes and insulation', 'Installations', 'Site works', 'Other'];
/** The chapter and unit a new row starts with, by the element it is for. */
const START = {
  IfcWall: ['Walls', 'm3'], IfcCurtainWall: ['Walls', 'm2'], IfcSlab: ['Structure', 'm3'], IfcColumn: ['Structure', 'm3'], IfcBeam: ['Structure', 'm3'], IfcFooting: ['Foundations', 'm3'],
  IfcRoof: ['Roof', 'm2'], IfcDoor: ['Doors and windows', 'ədəd'], IfcWindow: ['Doors and windows', 'm2'], IfcCovering: ['Finishes and insulation', 'm2'],
};
export const startOf = (cls) => { const [chapter, unit] = START[cls] || ['Other', 'ədəd']; return { chapter, unit }; };

// ---- numbers ----
/** A price as it is typed: null when nothing is there, NaN when it is no number (or is below zero). */
export function parseNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v : NaN;
  let s = String(v ?? '').replace(/[\s\u00a0\u202f'’]/g, '');
  if (!s) return null;
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');   // the later one is the decimal sign
  else if (comma >= 0) s = s.indexOf(',') === comma ? s.replace(',', '.') : s.replace(/,/g, '');
  else if (dot >= 0 && s.indexOf('.') !== dot) s = s.replace(/\./g, '');
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
}

/**
 * A price table's text with its thousands signs taken out: the reader (cost.py) knows 1454,40 and 1 454,40; "1.454,40" and
 * Excel's no-break space would leave the row without its price, and say nothing.
 */
export function tidyTable(text) {
  const src = String(text).replace(/(\d)[\u00a0\u202f](?=\d)/g, '$1');
  const plain = (s) => s
    .replace(/(?<![\d.,])\d{1,3}(?:\.\d{3})+,\d+(?![\d.,])/g, (x) => x.replace(/\./g, ''))
    .replace(/(?<![\d.,])\d{1,3}(?:,\d{3})+\.\d+(?![\d.,])/g, (x) => x.replace(/,/g, ''));
  const head = src.slice(0, 4000), n = (d) => head.split(d).length - 1;
  // in a comma-separated table a comma outside quotes is between cells, not inside a number
  return n(',') > n(';') && n(',') > n('\t') ? src.replace(/"[^"\n]*"/g, plain) : plain(src);
}

/** A read file as tables: an Excel file's sheets apart (each has its own heading), a Word table's cells by tabs. */
export function sheetsOf(text) {
  const parts = String(text).split(/^## Vərəq: .*$/m).map((s) => s.trim()).filter(Boolean);
  return parts.map((s) => (!s.includes('\t') && / \| /.test(s) ? s.replace(/ \| /g, '\t') : s));
}

// ---- units ----
const UNITS = {
  m3: 'm3 m³ mc cum cbm kubm mkub м3 м³ кубм', m2: 'm2 m² mp sqm kvm mkv м2 м² квм', m: 'm ml lm rm pm м пм погм', kg: 'kg kq кг', t: 't to ton tonne tn т тн',
  pcs: 'pcs pc ədəd eded əd ed adet buc шт', set: 'dəst dest set компл takım',
};
const UNIT_OF = new Map(Object.entries(UNITS).flatMap(([k, s]) => s.split(' ').map((x) => [x, k])));
export const unitKey = (u) => { const s = String(u || '').toLowerCase().replace(/[\s.]/g, ''); return UNIT_OF.get(s) || s; };
const SHOWN = { m3: 'm³', m2: 'm²' };
export const unitText = (u) => SHOWN[unitKey(u)] || String(u || '');

// ---- the price list ----
export const activeList = (lib) => { const L = lib?.pricelists || []; return L.find((l) => l.id === lib.settings?.priceList) || L[0] || null; };
export const unitPrice = (r) => PRICE.reduce((a, k) => a + (Number(r?.[k]) || 0), 0);
export const hasPrice = (r) => unitPrice(r) > 0;

/** The next free code of the user's own rows. */
export function nextCode(rows = []) {
  const have = new Set(rows.map((r) => r.code));
  for (let i = 1; ; i++) { const c = `DR-${String(i).padStart(3, '0')}`; if (!have.has(c)) return c; }
}

/**
 * A file's rows into the list. A row the list has takes the file's prices (what the file leaves empty stays); a new code comes in;
 * a row whose unit is another one (m² for m³) is left as it is and named, its price would be for something else.
 */
export function mergeRows(rows = [], incoming = [], { chapterKey = (c) => c } = {}) {
  const out = rows.map((r) => ({ ...r })), by = new Map(out.map((r) => [r.code, r]));
  const res = { rows: out, updated: [], added: [], conflicts: [], empty: [] };
  for (const x of incoming) {
    const code = String(x?.code || '').trim();
    if (!code) continue;
    const priced = PRICE.some((k) => x[k] != null);
    if (!priced) res.empty.push(code);
    const have = by.get(code);
    if (!have) {
      if (!priced && !x.name) continue;
      const row = { code, name: x.name || '', unit: x.unit || '', chapter: chapterKey(x.chapter) || null, ...Object.fromEntries(PRICE.map((k) => [k, x[k] ?? null])) };
      out.push(row);
      by.set(code, row);
      res.added.push(code);
      continue;
    }
    if (priced && x.unit && have.unit && unitKey(x.unit) !== unitKey(have.unit)) { res.conflicts.push(code); continue; }
    const before = JSON.stringify(have);
    for (const k of PRICE) if (x[k] != null) have[k] = x[k];
    for (const k of ['name', 'unit']) if (!have[k] && x[k]) have[k] = x[k];
    if (JSON.stringify(have) !== before) res.updated.push(code);
  }
  return res;
}

// ---- the model and the list ----
const reEsc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** An element type tied to a price row: its rule goes first (the first that fits is the one). The engine measures by the row's unit. */
export function linkType(mapping, { class: cls, name }, code) {
  const rule = { class: `${cls}Type`, name: `^${reEsc(name)}$`, articles: [{ code, basis: 'auto' }] };
  const rest = (mapping?.types || []).filter((t) => !(t.class === rule.class && t.name === rule.name));
  return { ...(mapping || {}), materials: mapping?.materials || [], types: [rule, ...rest] };
}
const isOwn = (name) => /^\^.*\$$/.test(name || '');   // a rule for one type by its whole name: made here
/**
 * The engine keeps a type's rows in the building until it is told otherwise, so a link that goes (removed, or taken back) leaves a
 * rule without rows in its place: that clears it.
 */
export function clearGone(next, was) {
  const key = (t) => `${t.class}\n${t.name || ''}`, have = new Set((next?.types || []).map(key));
  const gone = (was?.types || []).filter((t) => isOwn(t.name) && !have.has(key(t))).map((t) => ({ class: t.class, name: t.name, articles: [] }));
  return gone.length ? { ...next, types: [...gone, ...next.types] } : next;
}
/** The words a rule looks for, as text: "(?i)^(brick|kərpic)" → "brick / kərpic", "^Divar 400$" → "Divar 400". */
export const matchText = (re) => String(re || '').replace(/^\(\?i\)/, '').replace(/^\^/, '').replace(/\$$/, '').replace(/^\((.*)\)$/, '$1').replace(/\\([^a-z0-9])/gi, '$1').replace(/\|/g, ' / ');
/** Every place the model points at a price row: { at: ['materials', i] or ['types', i, j], text, cls, code, norm, own }. */
export function links(mapping) {
  const out = (mapping?.materials || []).map((m, i) => ({ at: ['materials', i], text: matchText(m.match), cls: null, code: m.code, norm: null, own: false }));
  (mapping?.types || []).forEach((t, i) => (t.articles || []).forEach((a, j) => out.push({
    at: ['types', i, j], text: a.part?.startsWith('@') ? a.part.slice(1) : isOwn(t.name) ? matchText(t.name) : '', cls: String(t.class || '').replace(/Type$/, ''), code: a.code, norm: a.norm || null, own: isOwn(t.name) })));
  return out;
}
/** Another price row for one of those places. What is measured by a norm stays measured as the norm is; the rest by the row's unit. */
export function setCode(mapping, at, code) {
  const m = structuredClone(mapping), x = at[0] === 'materials' ? m.materials[at[1]] : m.types[at[1]].articles[at[2]];
  x.code = code;
  if (!x.norm) x.basis = 'auto';
  return m;
}
export const unlink = (mapping, at) => ({ ...mapping, types: mapping.types.filter((_, i) => i !== at[1]) });
export const codesUsed = (mapping) => new Set(links(mapping).map((l) => l.code));

// ---- what the estimate leaves out ----
/**
 * level: 'empty' (no price anywhere: quantities only) · 'partial' (a total, but not of everything) · 'ok'.
 * noPrice: lines without a price; types: element types no row is for (can be linked); loose: elements without a type (cannot);
 * missing: codes the model asks for that the list has not; clash: the list's currency is neither of the estimate's two.
 */
export function gaps(est, lib = null) {
  const lines = (est?.chapters || []).flatMap((c) => c.lines || []);
  const noPrice = lines.filter((l) => !(l.unitPrice > 0)), un = est?.unpriced || [];
  const types = un.filter((u) => u.type), loose = un.filter((u) => !u.type), missing = est?.missing || [];
  const s = est?.settings || {}, cur = est?.library?.priceList?.currency || activeList(lib)?.currency || s.currency;
  const clash = cur && s.currency && cur !== s.currency && cur !== s.other ? { list: cur, estimate: s.currency } : null;
  const level = !(est?.totals?.total > 0) ? 'empty' : noPrice.length || un.length || missing.length || clash ? 'partial' : 'ok';
  return { level, noPrice, types, loose, missing, clash, lines: lines.length };
}

// ---- the report ----
/** `t` the words, `say` puts values in them, `money` and `qty` write numbers, `chapter` a chapter's name. */
export function estimateReport(est, { t, say, money, qty, chapter, date = new Date().toLocaleDateString() }) {
  const s = est.settings || {}, T = est.totals || {}, cur = s.currency || 'AZN', g = gaps(est);
  const price = (v) => (v > 0 ? money(v) : '—');
  return {
    title: t.report, subtitle: `Dravo Smeta · ${date} · ${cur}`,
    sections: [
      { title: t.total, text: [g.level === 'empty' ? t.level.empty : `${t.sums.total}: ${money(T.total)} ${cur}${s.other ? ` (${money(T.other)} ${s.other})` : ''}`, ...gapLines(g, t, say).filter((x) => x !== t.level.empty)].join('\n\n') },
      ...(est.chapters || []).map((ch) => ({
        title: chapter(ch.name),
        table: { columns: [{ id: 'code', label: t.cols.code }, { id: 'name', label: t.cols.name }, { id: 'qty', label: t.cols.qty }, { id: 'price', label: t.cols.price }, { id: 'value', label: cur }],
          rows: ch.lines.map((l) => ({ code: l.code, name: l.name, qty: `${qty(l.qty)} ${unitText(l.unit)}`, price: price(l.unitPrice), value: price(l.value) })) },
        ...(ch.direct > 0 ? { total: `${money(ch.direct)} ${cur}` } : {}),
      })),
      ...(g.level === 'empty' ? [] : [{ title: t.sums.total, table: { columns: [{ id: 'name', label: t.cols.name }, { id: 'value', label: cur }], rows: sumsOf(est, t).map(([name, v]) => ({ name, value: money(v) })) } }]),
    ],
  };
}
/** The sums under the lines; a tax or a share that is 0 % is left out. */
export function sumsOf(est, t) {
  const s = est.settings || {}, T = est.totals || {}, pct = (k) => `${t.sums[k]} ${Number(s[k]) || 0}%`;
  return [[t.sums.direct, T.direct], ...['labourTax', 'overheads', 'profit'].filter((k) => Number(s[k]) > 0).map((k) => [pct(k), T[k]]),
    ...(Number(s.vat) > 0 ? [[t.sums.net, T.net], [pct('vat'), T.vat]] : []), [t.sums.total, T.total]];
}
/** What is left out, in words. */
export function gapLines(g, t, say) {
  return [
    g.level === 'empty' ? t.level.empty : g.noPrice.length ? say(t.level.noPrice, { n: g.noPrice.length }) : '',
    g.types.length ? say(t.level.types, { n: g.types.length, list: g.types.map((u) => `${u.name} (${u.count})`).join(', ') }) : '',
    g.loose.length ? say(t.level.loose, { list: g.loose.map((u) => `${t.classes[u.class] || u.name || u.class} (${u.count})`).join(', ') }) : '',
    g.missing.length ? say(t.level.missing, { list: g.missing.join(', ') }) : '',
    g.clash ? say(t.level.clash, { a: g.clash.list, b: g.clash.estimate }) : '',
  ].filter(Boolean);
}
