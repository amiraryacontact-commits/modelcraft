/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/ai/step-join.js: several STEP files (ISO 10303-21 text) as one: the first one's header, and every file's entities, the
 * later ones numbered on from the ones before. Each keeps its own product, as an assembly's parts do in one file.
 *
 *   joinStep([text, …]) → text
 */
const DATA = /\bDATA\s*;([\s\S]*?)\bENDSEC\s*;\s*END-ISO-10303-21\s*;/;

/** Every #n of the entities moved up by `by`; text in quotes ('' is a quote inside it) stays as it is. */
export function renumber(body, by) { return body.replace(/'(?:[^']|'')*'|#(\d+)/g, (all, n) => (n === undefined ? all : '#' + (Number(n) + by))); }

export function joinStep(texts) {
  if (texts.length < 2) return texts[0] || '';
  const parts = texts.map((t) => { const m = DATA.exec(t); if (!m) throw new Error('This is not a STEP file.'); return { head: t.slice(0, m.index), body: m[1] }; });
  let by = 0, out = '';
  for (const { body } of parts) {
    let top = 0;
    for (const m of body.matchAll(/'(?:[^']|'')*'|#(\d+)/g)) if (m[1] !== undefined) top = Math.max(top, Number(m[1]));
    out += '\n' + renumber(body, by).trim();
    by += top;
  }
  return `${parts[0].head}DATA;${out}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
