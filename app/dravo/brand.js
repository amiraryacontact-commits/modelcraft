/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/brand.js — one name. The BIM engine (its code is the 3dgen-ai folder) is Dravo BIM, its drawing studio Dravo CAD and its
 * architect agent the Dravo architect: what it says (replies, errors, tool results for the AI) is shown under those names.
 */
const NAMES = [[/3DGEN\.studio/gi, 'Dravo CAD'], [/\b3DGEN\b/gi, 'Dravo BIM']];

/** A text with the engine's old name replaced. */
export function dravoName(text) {
  let s = String(text ?? '');
  for (const [re, to] of NAMES) s = s.replace(re, to);
  return s;
}

/** The same for every string inside a value (a tool result: objects and arrays copied, keys left alone). */
export function dravoNames(value, depth = 0) {
  if (typeof value === 'string') return dravoName(value);
  if (!value || typeof value !== 'object' || depth > 12) return value;
  if (Array.isArray(value)) return value.map((v) => dravoNames(v, depth + 1));
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = dravoNames(v, depth + 1);
  return out;
}
