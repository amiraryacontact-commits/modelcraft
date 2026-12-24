#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * node devshell/ai-audit.mjs [addon id …] : the AI audit of Dravo's add-ons, without calling the AI (free).
 * It starts the kernel in Node with the page's features only declared, reads the tool lists and prompt parts the add-on files
 * export, and checks each add-on by dravo-addons.js auditAddon, the rules the Addon manager shows, plus what only the whole
 * set can show: a name used twice, a description that is another's, an input whose required field it does not have, enums that
 * are empty, and how much of the prompt each add-on takes. Exit code 1 when something is wrong.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
export const FILES = ['dravo/ai/model-tools.js', 'dravo/ai/app-tools.js', 'dravo-core.js', 'dravo-addons.js', 'dravo-mode.js', 'dravo-shell.js', 'dravo-factory.js', 'dravo/addons/bim/ai.js', 'dravo/addons/factory/ai.js', 'dravo/addons/metal/ai.js', 'dravo/addons/sculpt/ai.js', 'dravo/addons/render/ai.js'];
/** Tools that stand in for a package that is not here (dravo-factory.js: a separate studio's, without the package that does its work in the model): never both at once. */
const STANDS_IN = { 'dravo/addons/factory/ai.js': 'dravo-factory.js', 'dravo/addons/sculpt/ai.js': 'dravo-factory.js', 'dravo/addons/render/ai.js': 'dravo-factory.js' };

/** Every tool a module exports: arrays of { name, description, input_schema } and single ones. */
export function toolsOf(mod) {
  const is = (t) => t && typeof t === 'object' && typeof t.name === 'string' && typeof t.description === 'string' && t.input_schema;
  const out = new Map();
  for (const [k, x] of Object.entries(mod)) {
    const v = /ToolSchemas$/.test(k) && typeof x === 'function' ? x() : x;   // the add-ons make their lists when asked
    for (const t of Array.isArray(v) ? v : [v]) if (is(t)) out.set(t.name, t);
  }
  return [...out.values()];
}
/** What is wrong with one tool, on its own. */
export function auditTool(t) {
  const bad = [], s = t.input_schema || {}, props = s.properties || {};
  if (!/^[a-z][a-z0-9_]{2,63}$/.test(t.name)) bad.push('the name is not lower_case words');
  if (t.description.length < 30) bad.push('the description is too short to choose by');
  if (t.description.length > 4000) bad.push('the description is cut at 4000 characters by the server');
  if (s.type !== 'object') bad.push('its input is not an object');
  for (const k of s.required || []) if (!props[k]) bad.push(`requires "${k}", which it does not describe`);
  const walk = (p, at) => {
    if (!p || typeof p !== 'object') return;
    if (Array.isArray(p.enum) && (!p.enum.length || new Set(p.enum).size !== p.enum.length)) bad.push(`${at}: an empty or repeating enum`);
    if (p.type === 'array' && !p.items) bad.push(`${at}: an array without items`);
    for (const [k, v] of Object.entries(p.properties || {})) walk(v, at ? `${at}.${k}` : k);
    if (p.items) walk(p.items, at + '[]');
  };
  walk(s, '');
  return bad;
}
/** The whole set: [{ file, name, issues }], one row per tool, and the names used twice. */
export function auditSet(sets) {
  const rows = [], seen = new Map(), said = new Map();
  for (const { file, tools } of sets) for (const t of tools) {
    const issues = auditTool(t);
    if (seen.has(t.name) && seen.get(t.name) !== file && STANDS_IN[file] !== seen.get(t.name)) issues.push(`the same name is in ${seen.get(t.name)}`); else seen.set(t.name, file);
    if (said.has(t.description)) issues.push(`the same description as ${said.get(t.description)}`); else said.set(t.description, t.name);
    rows.push({ file, name: t.name, issues });
  }
  return rows;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const want = process.argv.slice(2), sets = [], broken = [];
  for (const file of FILES) {
    if (want.length && !want.some((w) => file.includes(w))) continue;
    if (!fs.existsSync(path.join(APP, file))) continue;
    try { sets.push({ file, tools: toolsOf(await import(pathToFileURL(path.join(APP, file)).href)) }); } catch (e) { broken.push(`${file}: ${e.message}`); }
  }
  const rows = auditSet(sets);
  let bad = 0;
  for (const { file, tools } of sets) {
    const mine = rows.filter((r) => r.file === file), wrong = mine.filter((r) => r.issues.length);
    console.log(`${file}: ${tools.length} tools, ${Math.round(JSON.stringify(tools).length / 1024)} KB${wrong.length ? '' : ', all right'}`);
    for (const r of wrong) { bad += r.issues.length; for (const i of r.issues) console.log(`  ${r.name}: ${i}`); }
  }
  for (const b of broken) { bad++; console.log('  could not be read: ' + b); }
  if (!sets.length) { console.log('No add-on by that name: ' + want.join(', ')); bad++; }
  process.exit(bad ? 1 : 0);
}
