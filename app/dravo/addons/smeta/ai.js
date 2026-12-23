/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Smeta's part of Dravo AI (the package app/dravo/addons/smeta): the estimate, the price list, the terms. Prices are money the
 * user is answerable for: the AI enters only what it was given, and every change to the list is shown to the user first.
 */
import { PRICE, parseNum } from './estimate.js';

export const SMETA_PROMPT = `COST ESTIMATE (Dravo Smeta, "smeta"): the quantities of the building in Dravo BIM times the user's own price list. When the user wants a whole project, or asks what it costs, make the estimate after the building stands.
- smeta_estimate works it out and opens the panel. Read "complete" and "leftOut" first: when complete is false, say plainly what is missing. When totals is null there are no prices at all: these are quantities, not an estimate. Never give a sum of your own instead.
- NEVER invent, guess or "typically" fill in a price, a rate or a tax. Enter only prices the user wrote or that stand in a file the user gave (an attached price list, a PDF, a photo); say which. If the user asks you for prices, ask for their list or their supplier's offer.
- smeta_prices reads the list (codes, units, what is still without a price). smeta_set_prices enters prices for one unit of the row: check the unit first (a price for m² is not one for m³). The user is asked before it is saved.
- smeta_link ties an element type from "notInEstimate" to a price row of the list, so that it is counted. smeta_set_terms sets currency, rate, VAT, labour contributions, overheads and profit when the user says them.`;

const t = (name, description, properties = {}, required = []) => ({ name, description, input_schema: { type: 'object', properties, required } });
export function smetaToolSchemas() {
  const price = (what) => ({ type: 'number', description: `${what} price of one unit, in the list's currency.` });
  return [
    t('smeta_estimate', 'The cost estimate (smeta) of the BIM building: chapters, lines with quantity and unit price, totals with VAT, and what it leaves out. Opens the estimate panel. Needs a building in Dravo BIM.'),
    t('smeta_prices', "The user's price list: code, name, unit and prices of each row, which rows the model uses, and the terms (currency, rate, VAT…).",
      { query: { type: 'string', description: 'Only rows whose code or name has this.' }, without_price: { type: 'boolean', description: 'Only rows that have no price yet.' } }),
    t('smeta_set_prices', "Enter prices the user gave (in words or in a file) into the price list. A row the list has takes the given prices; a new code needs name and unit. The user confirms first. Never use it for prices you were not given.",
      { source: { type: 'string', description: "Where the prices come from: the user's message, or the file's name." },
        rows: { type: 'array', description: 'The rows to price.', items: { type: 'object', properties: { code: { type: 'string', description: 'The row\'s code (smeta_prices).' }, name: { type: 'string' }, unit: { type: 'string', description: 'The unit the price is for: m3, m2, m, kq, ton, ədəd, dəst.' }, chapter: { type: 'string', enum: ['Demolition', 'Earthworks', 'Foundations', 'Structure', 'Walls', 'Roof', 'Doors and windows', 'Finishes and insulation', 'Installations', 'Site works', 'Other'] },
          material: price('Material'), labour: price('Labour'), equipment: price('Equipment'), transport: price('Transport') }, required: ['code'] } } }, ['source', 'rows']),
    t('smeta_link', 'Tie an element type the estimate leaves out (smeta_estimate, notInEstimate) to a row of the price list, so that it is counted.',
      { element: { type: 'string', description: 'The element type\'s name, as smeta_estimate gives it.' }, code: { type: 'string', description: 'The price row\'s code.' } }, ['element', 'code']),
    t('smeta_set_terms', 'The terms of the estimate, only as the user said them. The user confirms first.',
      { currency: { type: 'string', description: 'The estimate\'s currency, ISO code (AZN).' }, second_currency: { type: 'string', description: 'The second currency, ISO code (USD).' }, rate: { type: 'number', description: 'How much of the estimate\'s currency one unit of the second one is.' },
        vat: { type: 'number', description: 'VAT, percent.' }, labour_tax: { type: 'number', description: 'Contributions on labour, percent.' }, overheads: { type: 'number', description: 'Overheads, percent.' }, profit: { type: 'number', description: 'Profit, percent.' } }),
  ];
}
export const SMETA_TOOL_LABELS = { smeta_estimate: 'Smeta', smeta_prices: 'Qiymət siyahısı', smeta_set_prices: 'Qiymətlər yazılır', smeta_link: 'Qiymətə bağlanır', smeta_set_terms: 'Smeta şərtləri' };
const READ = new Set(['smeta_estimate', 'smeta_prices']);
const FIELD = { material: 'm', labour: 'l', equipment: 'e', transport: 't' };

/** The rows as the list keeps them; throws when a price is not one or a row has none. */
export function rowsOf(input) {
  const rows = Array.isArray(input?.rows) ? input.rows : [];
  if (!rows.length) throw new Error('rows is empty');
  if (!String(input.source || '').trim()) throw new Error('source is missing: say where the prices come from');
  return rows.map((r) => {
    const code = String(r?.code || '').trim(), out = { code, name: r?.name ? String(r.name).trim() : '', unit: r?.unit ? String(r.unit).trim() : '', chapter: r?.chapter || null };
    if (!code) throw new Error('a row has no code');
    for (const [k, p] of Object.entries(FIELD)) if (r[k] != null) { const v = parseNum(r[k]); if (!Number.isFinite(v)) throw new Error(`${code}: ${k} is not a price`); out[p] = v; }
    if (!PRICE.some((p) => out[p] != null)) throw new Error(`${code}: no price given`);
    return out;
  });
}
/** The terms as the library names them; throws on what is none. */
export function termsOf(input = {}) {
  const out = {};
  for (const [k, to] of [['currency', 'currency'], ['second_currency', 'other']]) if (input[k] != null) { const v = String(input[k]).trim().toUpperCase(); if (!/^[A-Z]{3}$/.test(v)) throw new Error(`${k} is not an ISO currency code`); out[to] = v; }
  for (const [k, to] of [['rate', 'rate'], ['vat', 'vat'], ['labour_tax', 'labourTax'], ['overheads', 'overheads'], ['profit', 'profit']]) {
    if (input[k] == null) continue;
    const v = parseNum(input[k]);
    if (!Number.isFinite(v) || (k === 'rate' ? v <= 0 : v > 1000)) throw new Error(`${k} is out of range`);
    out[to] = v;
  }
  if (!Object.keys(out).length) throw new Error('nothing to set');
  return out;
}
/** What the user is asked before prices are saved: each row with its prices, so a wrong one is seen. */
export function askPrices(input) {
  const rows = Array.isArray(input?.rows) ? input.rows : [], shown = rows.slice(0, 8);
  const one = (r) => `${r?.code || '?'}: ${Object.keys(FIELD).filter((k) => r?.[k] != null).map((k) => `${{ material: 'material', labour: 'əmək', equipment: 'texnika', transport: 'nəqliyyat' }[k]} ${r[k]}`).join(', ')}`;
  return `Dravo AI ${rows.length} sətrin qiymətini yazacaq (mənbə: ${input?.source || 'göstərilməyib'}). ${shown.map(one).join(' · ')}${rows.length > shown.length ? ` · … daha ${rows.length - shown.length}` : ''}`;
}

const TERM = { currency: 'valyuta', second_currency: 'ikinci valyuta', rate: 'məzənnə', vat: 'ƏDV, %', labour_tax: 'əmək haqqına ayırmalar, %', overheads: 'qaimə xərcləri, %', profit: 'mənfəət, %' };
export function askTerms(input) {
  return `Dravo AI smetanın şərtlərini dəyişəcək. ${Object.keys(TERM).filter((k) => input?.[k] != null).map((k) => `${TERM[k]}: ${/currency/.test(k) ? String(input[k]).toUpperCase() : input[k]}`).join(' · ')}`;
}

/** `M` is the panel's face (smeta.js: estimate, prices, setPrices, link, setTerms). */
export function registerSmetaAi(api, M) {
  api.ai.prompt.add(SMETA_PROMPT, 21, { addon: 'smeta' });
  const run = {
    smeta_estimate: () => M.estimate(), smeta_prices: (i) => M.prices(i), smeta_set_prices: (i) => M.setPrices(rowsOf(i)), smeta_link: (i) => M.link(i.element, i.code), smeta_set_terms: (i) => M.setTerms(termsOf(i)),
  };
  const careful = {   // the list is money and shared by all projects: the user says yes to each change
    smeta_set_prices: { safety: 'destructive', ask: askPrices },
    smeta_set_terms: { safety: 'destructive', ask: askTerms },
  };
  for (const s of smetaToolSchemas()) {
    api.ai.tools.register({
      ...s, addon: 'smeta', group: READ.has(s.name) ? 'read' : 'project', ...(careful[s.name] || {}),
      label: () => api.t(`dravo.ai.tool.${s.name}`, {}, SMETA_TOOL_LABELS[s.name]),
      async run(input) {
        try { return { ok: true, ...(await run[s.name](input || {})) }; }
        catch (err) { return { ok: false, error: String(err?.message || err) }; }
      },
    });
  }
}
