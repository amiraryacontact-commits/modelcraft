/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/i18n.js — Dravo's strings go through the app's one language system (app/i18n.js), not a second translator.
 * Dravo's keys are "dravo.*", kept in app/dravo/lang/<locale>.json (en.json is the reference); the server lays them into
 * the page's #cc-lang catalog with the app's own strings for the chosen language (serve.mjs localizedCatalog, render.php).
 *
 *   t('dravo.ai.stop')                 the string in the page language
 *   t('dravo.ai.tokens', { n: 3 })     with fills
 *   t('dravo.x', {}, 'Fallback {n}')   a fallback while a key is not in the catalog yet
 *   switchLang('ru')                   remember the choice (cookie cc_lang, read by the server) and reload the page
 */
import { t as coreT, has, locale, setLocale, fill, isRtl } from '../i18n.js';

/** The languages Dravo offers in its switcher (the app has more files; these are the ones Dravo's own strings cover). */
export const DRAVO_LANGS = Object.freeze([
  { code: 'az', short: 'AZ', name: 'Azərbaycan' },
  { code: 'en', short: 'EN', name: 'English' },
  { code: 'ru', short: 'RU', name: 'Русский' },
  { code: 'tr', short: 'TR', name: 'Türkçe' },
  { code: 'ar', short: 'AR', name: 'العربية' },
  { code: 'fa', short: 'FA', name: 'فارسی' },
  { code: 'uz', short: 'UZ', name: 'Oʻzbekcha' },
]);

export const lang = () => String(locale() || 'en').split('-')[0];
export { isRtl };

// A page whose catalog lacks Dravo's keys (render.php does not lay them in yet): Dravo's files are read here, once.
const own = Object.create(null);
if (typeof window !== 'undefined' && typeof fetch === 'function' && !has('dravo.lang.name')) {
  const read = (l) => fetch(new URL(`./lang/${l}.json`, import.meta.url)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const [en, mine] = await Promise.all([read('en'), lang() === 'en' ? {} : read(lang())]);
  for (const [k, v] of Object.entries({ ...en, ...mine })) if (!k.startsWith('@')) own[k] = v;
}

export function t(key, vars = {}, fallback) {
  if (has(key)) return coreT(key, vars || {});
  const v = own[key];
  return fill(typeof v === 'string' ? v : fallback !== undefined ? fallback : key, vars || {});
}

export function switchLang(code, { reload = true } = {}) {
  if (!DRAVO_LANGS.some((l) => l.code === code)) return false;
  setLocale(code);
  try { localStorage.setItem('dravo-lang', code); } catch {}
  if (reload && typeof location !== 'undefined' && code !== lang()) location.reload();
  return true;
}
