/* SPDX-License-Identifier: Apache-2.0 */
/**
 * references.js — the price lists and building norms a user gives a project (Excel, Word, PDF, CSV or text), read in
 * the browser into what Dravo AI can take: an .xlsx becomes its sheets as tab-separated rows, a .docx its paragraphs
 * and tables as text, a PDF stays a PDF (Claude reads it whole, layout and tables included). Nothing leaves the page
 * until an AI request carries them (devshell/ai-gateway.mjs cleanRefs).
 *
 *   await readReference(file, role)   { name, role: 'price' | 'norm', type: 'pdf' | 'text', bytes, data, chars? }
 *   wireRefs(items)                   what an AI request sends as body.refs
 */
export const REF_LIMITS = Object.freeze({ items: 8, pdfBytes: 10 * 1024 * 1024, totalBytes: 16 * 1024 * 1024, textChars: 400000 });
export const REF_ACCEPT = '.xlsx,.xlsm,.docx,.pdf,.csv,.tsv,.txt,.md,application/pdf,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const REF_ROLES = { price: 'Qiymət siyahısı', norm: 'Normativ' };

const fail = (msg) => Object.assign(new Error(msg), { user: true });

// ---- a ZIP (the container of .xlsx and .docx): the central directory, then each wanted entry, inflated ----
async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function unzip(buf, want = () => true) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw fail('fayl ZIP deyil (zədəli və ya köhnə formatdır)');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = new Map(), dec = new TextDecoder();
  for (let n = 0; n < count && p + 46 <= u8.length; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!want(name)) continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const raw = u8.subarray(start, start + size);
    if (method === 0) files.set(name, raw);
    else if (method === 8) files.set(name, await inflateRaw(raw));
  }
  return files;
}

const xml = (bytes) => new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
const kids = (el, local) => [...el.children].filter((c) => c.localName === local);
const all = (el, local) => [...el.getElementsByTagNameNS('*', local)];
const colOf = (ref) => { let n = 0; for (const ch of String(ref).replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return Math.max(0, n - 1); };

/** An .xlsx as text: every sheet, its rows tab-separated (empty cells kept so columns line up). */
export async function xlsxText(buf) {
  const f = await unzip(buf, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  if (!f.has('xl/workbook.xml')) throw fail('bu Excel faylı oxunmadı');
  const shared = f.has('xl/sharedStrings.xml') ? all(xml(f.get('xl/sharedStrings.xml')).documentElement, 'si').map((si) => all(si, 't').map((t) => t.textContent).join('')) : [];
  const rels = new Map(f.has('xl/_rels/workbook.xml.rels') ? all(xml(f.get('xl/_rels/workbook.xml.rels')).documentElement, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]) : []);
  const out = [];
  for (const s of all(xml(f.get('xl/workbook.xml')).documentElement, 'sheet')) {
    const rid = [...s.attributes].find((a) => a.localName === 'id')?.value;
    const target = String(rels.get(rid) || '').replace(/^\/?(xl\/)?/, '');
    const doc = f.get('xl/' + target);
    if (!doc) continue;
    const rows = [];
    for (const row of all(xml(doc).documentElement, 'row')) {
      const cells = [];
      for (const c of kids(row, 'c')) {
        const t = c.getAttribute('t'), v = kids(c, 'v')[0]?.textContent ?? '';
        const val = t === 's' ? (shared[Number(v)] ?? '') : t === 'inlineStr' ? all(c, 't').map((x) => x.textContent).join('') : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v;
        cells[c.getAttribute('r') ? colOf(c.getAttribute('r')) : cells.length] = String(val).replace(/[\t\r\n]+/g, ' ');
      }
      if (cells.some((x) => x)) rows.push(Array.from(cells, (x) => x ?? '').join('\t'));
    }
    if (rows.length) out.push(`## Vərəq: ${s.getAttribute('name') || target}\n${rows.join('\n')}`);
  }
  return out.join('\n\n');
}

/** A .docx as text: paragraphs in order, tables as rows of cells joined by " | ". */
export async function docxText(buf) {
  const f = await unzip(buf, (n) => n === 'word/document.xml');
  if (!f.has('word/document.xml')) throw fail('bu Word faylı oxunmadı');
  const body = all(xml(f.get('word/document.xml')).documentElement, 'body')[0];
  const para = (p) => {
    let s = '';
    for (const el of p.getElementsByTagNameNS('*', '*')) {
      if (el.localName === 't') s += el.textContent;
      else if (el.localName === 'tab') s += '\t';
      else if (el.localName === 'br' || el.localName === 'cr') s += '\n';
    }
    return s;
  };
  const out = [];
  const walk = (el) => {
    for (const c of el.children) {
      if (c.localName === 'p') out.push(para(c));
      else if (c.localName === 'tbl') {
        for (const tr of kids(c, 'tr')) out.push(kids(tr, 'tc').map((tc) => kids(tc, 'p').map(para).join(' ').trim()).join(' | '));
        out.push('');
      } else if (c.localName === 'sdt' || c.localName === 'sdtContent') walk(c);
    }
  };
  if (body) walk(body);
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const base64Of = (buf) => {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

/** A file as a reference the project keeps. Throws an Error with a readable message (Azerbaijani) when it cannot. */
export async function readReference(file, role = 'price') {
  const name = String(file.name || 'fayl');
  const r = REF_ROLES[role] ? role : 'price';
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  if (ext === 'xls' || ext === 'doc') throw fail(`${name}: köhnə .${ext} formatı oxunmur. Excel və ya Word-da .${ext}x və ya PDF kimi saxlayıb yenidən yükləyin.`);
  if (ext === 'pdf' || file.type === 'application/pdf') {
    if (file.size > REF_LIMITS.pdfBytes) throw fail(`${name}: PDF 10 MB-dan böyükdür`);
    return { name, role: r, type: 'pdf', bytes: file.size, data: base64Of(await file.arrayBuffer()) };
  }
  let text;
  if (ext === 'xlsx' || ext === 'xlsm') text = await xlsxText(await file.arrayBuffer());
  else if (ext === 'docx') text = await docxText(await file.arrayBuffer());
  else if (['csv', 'tsv', 'txt', 'md'].includes(ext) || String(file.type).startsWith('text/')) text = await file.text();
  else throw fail(`${name}: bu növ dəstəklənmir (Excel .xlsx, Word .docx, PDF, CSV və ya mətn)`);
  text = String(text || '').trim();
  if (!text) throw fail(`${name}: faylda oxunan mətn tapılmadı`);
  if (text.length > REF_LIMITS.textChars) throw fail(`${name}: mətn çox uzundur (${Math.round(text.length / 1000)} min simvol; ən çox 400 min)`);
  return { name, role: r, type: 'text', bytes: file.size, chars: text.length, data: text };
}

/** What an AI request carries: each reference with its role and the project's country, for the gateway to place. */
export function wireRefs(items = [], terms = null) {
  return items.map((it) => ({ name: it.name, role: it.role, type: it.type, data: it.data, country: terms?.countryName || null }));
}
