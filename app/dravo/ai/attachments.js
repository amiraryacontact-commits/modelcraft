/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/ai/attachments.js — files the user gives Dravo AI (a plan photo, a hand sketch, a brief as PDF, a text or DXF file)
 * become content blocks of the user's turn. The server checks the same limits again (devshell/ai-gateway.mjs AI_LIMITS).
 *
 *   kindOf({ name, type, size })      'image' | 'pdf' | 'text' | null, and why not (readable message key)
 *   await toBlock(file)               { block, name, kind, bytes } ready to send (an image is scaled down first)
 */
export const ATTACH_LIMITS = Object.freeze({ files: 6, imageBytes: 5 * 1024 * 1024, imageEdge: 1568, pdfBytes: 20 * 1024 * 1024, textChars: 400000 });
export const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,application/pdf,.pdf,.txt,.md,.csv,.json,.dxf,.svg,.ifc';

const IMAGE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const TEXT_EXT = /\.(txt|md|csv|json|dxf|svg|ifc)$/i;

/** What a file is to Dravo AI, or why it cannot be sent ({ kind } or { error: key, fallback }). */
export function kindOf({ name = '', type = '', size = 0 } = {}) {
  if (IMAGE.has(type)) return { kind: 'image' };   // scaled down before sending, so its size is checked after
  if (type === 'application/pdf' || /\.pdf$/i.test(name)) {
    return size > ATTACH_LIMITS.pdfBytes ? { error: 'dravo.ai.file.too_big', fallback: '{name}: PDF 20 MB-dan böyükdür' } : { kind: 'pdf' };
  }
  if (type.startsWith('text/') || TEXT_EXT.test(name)) {
    return size > ATTACH_LIMITS.textChars * 4 ? { error: 'dravo.ai.file.too_big', fallback: '{name}: fayl çox böyükdür' } : { kind: 'text' };
  }
  return { error: 'dravo.ai.file.unsupported', fallback: '{name}: bu fayl növü dəstəklənmir (şəkil, PDF və ya mətn)' };
}

const base64Of = (buf) => {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

/** An image no larger than the edge Claude reads at full detail (1568 px) and below 5 MB: fewer tokens, same answer. */
async function imageData(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, ATTACH_LIMITS.imageEdge / Math.max(bmp.width, bmp.height));
  if (k === 1 && file.size <= ATTACH_LIMITS.imageBytes) { bmp.close?.(); return { media_type: file.type, data: base64Of(await file.arrayBuffer()) }; }
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const cv = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const blob = cv.convertToBlob ? await cv.convertToBlob({ type, quality: 0.9 }) : await new Promise((r) => cv.toBlob(r, type, 0.9));
  return { media_type: type, data: base64Of(await blob.arrayBuffer()) };
}

/** A File as the block the API takes. Throws an Error with .key/.fallback when it cannot be sent. */
export async function toBlock(file) {
  const k = kindOf(file);
  const fail = (key, fallback) => Object.assign(new Error(fallback.replace('{name}', file.name)), { key, fallback, vars: { name: file.name } });
  if (k.error) throw fail(k.error, k.fallback);
  if (k.kind === 'image') {
    const img = await imageData(file);
    if (img.data.length * 0.75 > ATTACH_LIMITS.imageBytes) throw fail('dravo.ai.file.too_big', '{name}: şəkil 5 MB-dan böyükdür');
    return { kind: 'image', name: file.name, bytes: Math.round(img.data.length * 0.75), block: { type: 'image', source: { type: 'base64', ...img } } };
  }
  if (k.kind === 'pdf') {
    const data = base64Of(await file.arrayBuffer());
    return { kind: 'pdf', name: file.name, bytes: file.size, block: { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data }, title: file.name } };
  }
  const text = await file.text();
  if (text.length > ATTACH_LIMITS.textChars) throw fail('dravo.ai.file.too_big', '{name}: fayl çox böyükdür');
  return { kind: 'text', name: file.name, bytes: file.size, block: { type: 'document', source: { type: 'text', media_type: 'text/plain', data: text }, title: file.name } };
}

/** The user's turn: the files first (Claude reads them before the question), then the words. */
export function userTurn(text, files = []) {
  if (!files.length) return { role: 'user', content: text };
  return { role: 'user', content: [...files.map((f) => f.block), { type: 'text', text: text || 'Bu fayllara bax.' }] };
}

/** The same turn without the files' bytes (what the project keeps): each file named in the text. */
export function turnForSaving(text, files = []) {
  return { text, files: files.map((f) => ({ name: f.name, kind: f.kind, bytes: f.bytes })) };
}
