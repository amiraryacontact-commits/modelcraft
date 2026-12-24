/* SPDX-License-Identifier: Apache-2.0 */
/**
 * regions.js — what the country of a project sets up front: its measuring system, its currency, the building standard
 * the design follows and how numbers are written. Chosen on the start screen (dravo-welcome.js), kept in the file
 * (model.ext.welcome) and handed to the AI with the scene, so the architect and the estimate speak the project's terms.
 * A user can still pick any unit by hand; this only sets the defaults.
 */

/** id → {name, currency, standard, imperial, locale} */
export const REGIONS = {
  az: { name: 'Azərbaycan', currency: 'AZN', standard: 'AzDTN (Azərbaycan tikinti normaları)', imperial: false, locale: 'az-AZ' },
  tr: { name: 'Türkiyə', currency: 'TRY', standard: 'TBDY 2018, TS EN (Avrokodlar)', imperial: false, locale: 'tr-TR' },
  ru: { name: 'Rusiya', currency: 'RUB', standard: 'SP / GOST', imperial: false, locale: 'ru-RU' },
  ge: { name: 'Gürcüstan', currency: 'GEL', standard: 'Avrokodlar (EN)', imperial: false, locale: 'ka-GE' },
  kz: { name: 'Qazaxıstan', currency: 'KZT', standard: 'SN RK / SP RK', imperial: false, locale: 'kk-KZ' },
  uz: { name: 'Özbəkistan', currency: 'UZS', standard: 'ShNQ / QMQ', imperial: false, locale: 'uz-UZ' },
  ir: { name: 'İran', currency: 'IRR', standard: 'İranın milli tikinti qaydaları', imperial: false, locale: 'fa-IR' },
  ae: { name: 'BƏƏ', currency: 'AED', standard: 'Dubai Building Code / IBC', imperial: false, locale: 'ar-AE' },
  eu: { name: 'Avropa İttifaqı', currency: 'EUR', standard: 'Avrokodlar (EN 1990–1999)', imperial: false, locale: 'de-DE' },
  gb: { name: 'Böyük Britaniya', currency: 'GBP', standard: 'Building Regulations, BS EN (Avrokodlar)', imperial: false, locale: 'en-GB' },
  us: { name: 'ABŞ', currency: 'USD', standard: 'IBC / IRC', imperial: true, locale: 'en-US' },
  other: { name: 'Digər', currency: 'USD', standard: 'Beynəlxalq (IBC / Avrokodlar)', imperial: false, locale: 'en-GB' },
};

/** The country a language most likely means, for a first visit. */
const BY_LANG = { az: 'az', tr: 'tr', ru: 'ru', uz: 'uz', fa: 'ir', ar: 'ae', en: 'other' };
export const regionFor = (lang) => BY_LANG[String(lang || '').slice(0, 2)] || 'other';

/** The units a project of this kind gets in this country: a metric unit as given, else its imperial counterpart. */
export function unitFor(region, metric) {
  if (!REGIONS[region]?.imperial) return metric;
  return metric === 'm' || metric === 'km' ? 'ft-in' : 'in';
}

/** The project's terms, as the file keeps them and the AI reads them. */
export function regionTerms(region) {
  const r = REGIONS[region] || REGIONS.other;
  return { country: REGIONS[region] ? region : 'other', countryName: r.name, currency: r.currency, standard: r.standard, measure: r.imperial ? 'imperial' : 'metric', locale: r.locale };
}
