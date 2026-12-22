/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo BIM (the add-on package app/dravo/addons/bim, addon.json): the BIM panel (docs/plans/dravo-bim-plan.md). The sketch goes to the Dravo BIM engine through the dev server's
 * /api/bim/* proxy; what comes back (the building as GLB, plans, elevations, sections, sheets, the cost estimate, IFC) is shown
 * here and gathered into one project package.
 *
 *   Qur        read the sketch (concept.js), then either
 *              - Avto-ev: Dravo BIM plans the rooms inside the footprint (POST dravo/design → variants → house/build), or
 *              - Konsept: the person's own zones, doors, windows and columns (POST concept/build);
 *              the result comes into the model as the group "BIM — Dravo" (tag BIM) where the sketch stands; the sketch is hidden.
 *   Çertyojlar plans per storey, four elevations, sections A-A and 1-1 (Dravo BIM's drawings as SVG), plan PDF
 *   Smeta      the estimate by chapters (AZN, VAT), CSV
 *   Paket      sheets with title blocks for every view; a ZIP with IFC, GLB, PDFs, SVGs, the estimate, a render and a summary
 */
import { conceptFromModel, orthogonal, ROOFS, DEFAULT_STOREY_HEIGHT } from './concept.js';
import { connected } from '../../../model.js';
import { bimSignature } from '../../bim-editable.js';
import { dravo } from '../../kernel.js';
import { dravoName } from '../../brand.js';
import { registerBimAi } from './ai.js';

const BIM_NAME = 'BIM — Dravo';
/** The building's group: BIM_NAME (a file from before the rename has "BIM — 3DGEN"). */
const isBimName = (name) => /^BIM — (Dravo|3DGEN)\b/.test(String(name || ''));
const BIM_TAG = 'BIM';
const API = '/api/bim/';
const ROOF_LABEL = { hip: 'Dördyamaclı', gable: 'İkiyamaclı', flat: 'Düz', shed: 'Biryamaclı', mansard: 'Mansard', barrel: 'Tağlı' };
const ELEVATIONS = [['south', 'Cənub fasadı'], ['north', 'Şimal fasadı'], ['east', 'Şərq fasadı'], ['west', 'Qərb fasadı']];
const SECTIONS = [['AA', 'Kəsik A-A'], ['11', 'Kəsik 1-1']];
// The estimate's chapters in Azerbaijani: the BIM engine's own names (cost.py CHAPTERS_AZ, sent as library.chapters) first, these if it sends none
const CHAPTERS = {
  Demolition: 'Sökülmə işləri', Earthworks: 'Torpaq işləri', Foundations: 'Bünövrə', Structure: 'Konstruksiya (karkas)', Walls: 'Divarlar',
  Roof: 'Dam', 'Doors and windows': 'Qapı və pəncərələr', 'Finishes and insulation': 'Bəzək və izolyasiya', Installations: 'Mühəndis sistemləri',
  'Site works': 'Meydança işləri', Other: 'Digər',
};

// the BIM engine's plan previews (house_designer.preview_svg) carry classes its own page styles: the same look, inside the picture
const PREVIEW_CSS = '.pv-room{fill:#f4f2ee}.pv-living,.pv-sales,.pv-office,.pv-meeting{fill:#f6dccf}.pv-bedroom{fill:#dbe6f4}'
  + '.pv-kitchen,.pv-dining{fill:#f9e6cf}.pv-bath,.pv-wc{fill:#d6eef0}.pv-balcony{fill:#e1ecd8}.pv-circulation{fill:#ececec}'
  + '.pv-ext{stroke:#1f2328;stroke-width:3;stroke-linecap:square}.pv-int{stroke:#57606a;stroke-width:1.4}.pv-win{stroke:#4a9fdc;stroke-width:3}'
  + '.pv-door{stroke:#fff;stroke-width:3.4}.pv-col{fill:#1f2328}.pv-t{text-anchor:middle;fill:#1f2328;font-family:Inter,Arial,sans-serif;font-weight:600}'
  + '.pv-a{text-anchor:middle;fill:#57606a;font-family:Consolas,monospace}';
const previewSrc = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(String(svg).replace(/(<svg[^>]*>)/, `$1<style>${PREVIEW_CSS}</style><rect width="100%" height="100%" fill="#fff"/>`));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 2) => (Number.isFinite(+v) ? (+v).toLocaleString('az-AZ', { maximumFractionDigits: d }) : '—');

async function api(path, body) {
  const r = await fetch(API + path, body === undefined ? { cache: 'no-store' } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const type = r.headers.get('content-type') || '';
  if (!type.includes('json')) {
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r;
  }
  const j = await r.json();
  if (!r.ok || j.ok === false) throw new Error(j.error || `${path}: ${r.status}`);
  return j;
}
const bytesOf = async (path) => new Uint8Array(await (await api(path)).arrayBuffer());

/** A Dravo BIM drawing (pens of segments in metres, texts in paper mm at its scale) as an SVG document. */
export function drawingSvg(d, { title = '' } = {}) {
  const k = (Number(d.scale) || 50) / 1000;   // paper mm → metres
  const [bx0, by0, bx1, by1] = d.bounds || [0, 0, 10, 10];
  const pad = 1.2, w = bx1 - bx0 + 2 * pad, h = by1 - by0 + 2 * pad;
  const f = (v) => Math.round(v * 1000) / 1000;
  const parts = [];
  for (const p of d.pens || []) {
    if (p.loops && p.fill) {
      const dd = p.loops.map((loop) => {
        const pts = typeof loop[0] === 'number' ? loop.reduce((a, v, i) => (i % 2 ? a : [...a, [v, loop[i + 1]]]), []) : loop;
        return pts.map(([x, y], i) => (i ? 'L' : 'M') + f(x) + ' ' + f(-y)).join('') + 'Z';
      }).join('');
      if (dd) parts.push(`<path d="${dd}" fill="${esc(p.fill)}" fill-rule="evenodd" stroke="none"/>`);
    }
    const s = p.segments || [];
    if (s.length >= 4 && p.stroke) {
      let dd = '';
      for (let i = 0; i + 3 < s.length; i += 4) dd += `M${f(s[i])} ${f(-s[i + 1])}L${f(s[i + 2])} ${f(-s[i + 3])}`;
      const dash = Array.isArray(p.dash) && p.dash.length ? ` stroke-dasharray="${p.dash.map((v) => f(v * k)).join(' ')}"` : '';
      parts.push(`<path d="${dd}" fill="none" stroke="${esc(p.stroke)}" stroke-width="${f(Math.max(Number(p.width) || 0.13, 0.09) * k)}" stroke-linecap="round"${dash}/>`);
    }
    for (const t of p.texts || []) {
      const anchor = t.anchor === 'start' || t.anchor === 'end' ? t.anchor : 'middle';
      const base = t.baseline === 'bottom' ? 'text-after-edge' : t.baseline === 'top' ? 'hanging' : 'central';
      const x = f(t.x), y = f(-t.y), rot = t.angle ? ` transform="rotate(${f(-t.angle)} ${x} ${y})"` : '';
      parts.push(`<text x="${x}" y="${y}" font-size="${f((Number(t.height) || 2.5) * k)}" text-anchor="${anchor}" dominant-baseline="${base}"${t.bold ? ' font-weight="700"' : ''} fill="${esc(p.stroke || '#000')}" font-family="Inter, Arial, sans-serif"${rot}>${esc(t.text)}</text>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(bx0 - pad)} ${f(-by1 - pad)} ${f(w)} ${f(h)}" width="${f(w / k)}mm" height="${f(h / k)}mm">`
    + (title ? `<title>${esc(title)}</title>` : '') + `<rect x="${f(bx0 - pad)}" y="${f(-by1 - pad)}" width="${f(w)}" height="${f(h)}" fill="#fff"/>` + parts.join('') + '</svg>';
}

/** The shared core's download (dravo-core.js) when it is there: one way to save a file for every add-on. */
function download(data, name, type) {
  if (dravo.report?.download) return dravo.report.download(data, name, type);
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

/** The BIM feature (dv: the kernel's feature api; `api` below is the Dravo BIM engine's bridge). */
function activateBim(dv) {
  const mc = dv.mc;

  const state = {
    up: null, busy: false, mode: 'auto', last: null, variants: null, built: null, storeys: [], drawings: new Map(),
    opts: { floorHeight: DEFAULT_STOREY_HEIGHT, floors: 2, roof: 'hip', bedrooms: 3, kitchen: 'auto', office: false, variants: 2, selOnly: false, hideSketch: true },
  };

  // ---- the header button ----
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sg-rt-header-btn sg-bim-header-btn';
  btn.dataset.bimToggle = '1';
  btn.title = 'Dravo BIM: eskizdən memarlıq, konstruksiya, IFC, çertyojlar və smeta';
  btn.innerHTML = '<i class="ti ti-building"></i><span>BIM</span>';
  // the way in is the view switch's BIM button (dravo/addons/bim/studio.js); the header keeps only app-wide controls

  // ---- the panel ----
  const panel = document.createElement('aside');
  panel.className = 'sg-bim-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'BIM paneli');
  panel.innerHTML = `
    <div class="sg-bim-head">
      <div class="sg-bim-title"><i class="ti ti-building"></i> BIM <span class="sg-bim-sub">Dravo</span></div>
      <span class="sg-bim-dot" data-bim-dot title="Dravo BIM"></span>
      <button type="button" class="sg-bim-x" data-bim-close title="Bağla"><i class="ti ti-x"></i></button>
    </div>
    <nav class="sg-bim-tabs" role="tablist">
      <button type="button" data-bim-tab="build" class="is-on">Qur</button>
      <button type="button" data-bim-tab="drawings">Çertyojlar</button>
      <button type="button" data-bim-tab="cost">Smeta</button>
      <button type="button" data-bim-tab="package">Paket</button>
    </nav>
    <div class="sg-bim-status" data-bim-status></div>
    <section class="sg-bim-body" data-bim-page="build">
      <div class="sg-bim-seg" data-bim-mode>
        <button type="button" data-mode="auto" class="is-on" title="Dravo BIM otaqları, qapı-pəncərələri, pilləkəni və karkası özü yerləşdirir">Avto-ev</button>
        <button type="button" data-mode="concept" title="Sizin çəkdiyiniz otaq zonaları, qapılar, pəncərələr və sütunlar">Konsept</button>
      </div>
      <div class="sg-bim-grid">
        <label>Mərtəbə hündürlüyü, m<input type="number" step="0.05" min="2.95" max="6" data-opt="floorHeight"></label>
        <label title="Yalnız yerə çəkilmiş düz eskiz üçün; kütlənin öz hündürlüyü varsa ondan hesablanır">Mərtəbə sayı (düz eskiz)<input type="number" min="1" max="3" data-opt="floors"></label>
        <label>Dam<select data-opt="roof">${ROOFS.map((r) => `<option value="${r}">${ROOF_LABEL[r]}</option>`).join('')}</select></label>
        <label data-auto>Yataq otağı<input type="number" min="1" max="6" data-opt="bedrooms"></label>
        <label data-auto>Mətbəx<select data-opt="kitchen"><option value="auto">Hər iki variant</option><option value="open">Açıq</option><option value="closed">Ayrı</option></select></label>
        <label data-auto>Variant sayı<input type="number" min="1" max="4" data-opt="variants"></label>
      </div>
      <label class="sg-bim-check" data-auto><input type="checkbox" data-opt="office"> Kabinet</label>
      <label class="sg-bim-check"><input type="checkbox" data-opt="selOnly"> Yalnız seçilmiş obyektlər</label>
      <label class="sg-bim-check"><input type="checkbox" data-opt="hideSketch"> BIM gələndə eskizi gizlət</label>
      <p class="sg-bim-hint">Eskiz: kütlələr (qrup və ya komponent). Adı və ya tag-i <b>Otaq</b>, <b>Qapı</b>, <b>Pəncərə</b>, <b>Sütun</b> olan obyektlər Konsept rejimində uyğun BIM elementinə çevrilir.</p>
      <div class="sg-bim-row">
        <button type="button" class="sg-bim-btn" data-bim-read><i class="ti ti-scan"></i> Eskizi oxu</button>
        <button type="button" class="sg-bim-btn is-main" data-bim-go><i class="ti ti-building-skyscraper"></i> BIM qur</button>
      </div>
      <div data-bim-out></div>
    </section>
    <section class="sg-bim-body" data-bim-page="drawings" hidden>
      <div class="sg-bim-chips" data-bim-dlist></div>
      <div class="sg-bim-view" data-bim-dview><p class="sg-bim-empty">Əvvəlcə BIM qurun.</p></div>
      <div class="sg-bim-row" data-bim-dact hidden>
        <button type="button" class="sg-bim-btn" data-bim-dsvg><i class="ti ti-download"></i> SVG</button>
        <button type="button" class="sg-bim-btn" data-bim-dpdf><i class="ti ti-file-type-pdf"></i> Plan PDF</button>
      </div>
    </section>
    <section class="sg-bim-body" data-bim-page="cost" hidden><div data-bim-cost><p class="sg-bim-empty">Əvvəlcə BIM qurun.</p></div></section>
    <section class="sg-bim-body" data-bim-page="package" hidden>
      <p class="sg-bim-hint">Hər plan, kəsik və fasad üçün title block-lu vərəq (A3) yaradılır. Layihə paketi: IFC, GLB, plan və vərəq PDF-ləri, SVG çertyojlar, smeta CSV, render və xülasə.</p>
      <div class="sg-bim-grid">
        <label>Layihənin adı<input type="text" maxlength="120" data-pkg="project"></label>
        <label>Müəllif<input type="text" maxlength="120" data-pkg="author"></label>
      </div>
      <div class="sg-bim-row">
        <button type="button" class="sg-bim-btn" data-bim-sheets><i class="ti ti-layout-board"></i> Vərəqləri yarat</button>
        <button type="button" class="sg-bim-btn" data-bim-ifc><i class="ti ti-cube"></i> IFC</button>
        <button type="button" class="sg-bim-btn is-main" data-bim-zip><i class="ti ti-package"></i> Layihə paketi (ZIP)</button>
      </div>
      <div data-bim-sheetlist></div>
    </section>`;
  document.body.appendChild(panel);
  dv.onStop(() => panel.remove());
  const $ = (s) => panel.querySelector(s);
  const status = $('[data-bim-status]');
  let wait = null;   // the Dravo loader over the 3D view while the panel works (busy() below)
  const say = (text, kind = '') => {   // the engine's errors too
    status.textContent = dravoName(text);
    status.dataset.kind = kind;
    if (kind === 'busy') wait?.label(dravoName(text));
  };

  // ---- options ----
  for (const el of panel.querySelectorAll('[data-opt]')) {
    const k = el.dataset.opt;
    if (el.type === 'checkbox') el.checked = !!state.opts[k]; else el.value = state.opts[k];
    el.addEventListener('change', () => { state.opts[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value; });
  }
  const setMode = (m) => {
    state.mode = m;
    for (const b of panel.querySelectorAll('[data-mode]')) b.classList.toggle('is-on', b.dataset.mode === m);
    for (const el of panel.querySelectorAll('[data-auto]')) el.hidden = m !== 'auto';
  };
  panel.querySelector('[data-bim-mode]').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode); });
  setMode('auto');
  $('[data-pkg="project"]').value = (!mc.fileName || /^untitled/i.test(mc.fileName) ? 'Dravo layihəsi' : mc.fileName).replace(/\.[a-z0-9]+$/i, '');
  $('[data-pkg="author"]').value = 'Dravo';

  // ---- tabs ----
  const showTab = (name) => {
    for (const b of panel.querySelectorAll('[data-bim-tab]')) b.classList.toggle('is-on', b.dataset.bimTab === name);
    for (const s of panel.querySelectorAll('[data-bim-page]')) s.hidden = s.dataset.bimPage !== name;
    if (name === 'drawings') renderDrawingList();
    if (name === 'cost') renderCost();
    if (name === 'package') renderSheets();
  };
  panel.querySelector('.sg-bim-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-bim-tab]'); if (b) showTab(b.dataset.bimTab); });

  // ---- the BIM engine's status ----
  async function checkUp() {
    try {
      const s = await (await fetch(API + '_status', { cache: 'no-store' })).json();
      state.up = s.up;
      $('[data-bim-dot]').dataset.up = s.up ? '1' : '0';
      $('[data-bim-dot]').title = s.up ? 'Dravo BIM qoşulub' : s.autostart ? 'Dravo BIM ilk sorğuda başladılacaq' : 'Dravo BIM işləmir: .env-də DRAVO_BIM_DIR verin';
      if (!state.busy && !status.textContent) say(s.up ? 'Dravo BIM hazırdır.' : s.autostart ? 'Dravo BIM ilk sorğuda avtomatik başladılacaq (təxminən 10 s).' : 'Dravo BIM işləmir: .env faylında DRAVO_BIM_DIR verin.', s.up || s.autostart ? '' : 'err');
    } catch { $('[data-bim-dot]').dataset.up = '0'; }
  }
  async function refreshState() {
    try {
      const s = await api('state');
      state.storeys = s.storeys || [];
      if (s.has_model && !state.built) state.built = { kind: 'existing', version: s.version };
    } catch {}
  }

  // ---- reading the sketch ----
  /** Faces drawn straight into the model (push / pull without a group): each connected piece becomes a group "Kütlə n". */
  function groupLoose() {
    const root = mc.model.root;
    if (!root.faces.size) return 0;
    const n = mc.model.change('Eskiz kütlələri', (m) => {
      const left = new Set(m.root.faces.keys());
      let k = 0;
      while (left.size) {
        const f = left.values().next().value;
        const sel = connected(m.root, [{ t: 'f', id: f }]);
        const ids = sel.filter((x) => x.t === 'f').map((x) => x.id);
        left.delete(f);
        for (const id of ids) left.delete(id);
        if (ids.length) m.makeGroup(m.root, sel, 'group', `Kütlə ${++k}`);
      }
      return k;
    }, [root.id]);
    mc.host.changed();
    return n;
  }

  function readSketch() {
    const sel = state.opts.selOnly ? (mc.host.sel || []).filter((s) => s.t === 'i').map((s) => s.id) : null;
    if (state.opts.selOnly && !sel.length) throw new Error('Heç nə seçilməyib: kütlələri seçin və ya "Yalnız seçilmiş" işarəsini götürün.');
    const read = () => conceptFromModel(mc.model, { iids: sel, floorHeight: state.opts.floorHeight, floors: state.opts.floors, roof: state.opts.roof, name: $('[data-pkg="project"]').value });
    let r = read();
    if (!r.concept && !sel && groupLoose()) r = read();
    if (!r.concept) throw new Error('Eskizdə kütlə tapılmadı: binanın formasını qrup və ya komponent kimi çəkin (Otaq/Qapı/Pəncərə adlı obyektlər kütlə sayılmır).');
    const fp0 = JSON.stringify(r.concept.storeys[0].footprint);
    r.sameFloors = r.concept.storeys.every((s) => JSON.stringify(s.footprint) === fp0 && !s.extrusions.length);
    r.ortho = orthogonal(r.concept.storeys[0].footprint);
    r.read = sel && sel.length ? sel : [...mc.model.root.insts.keys()].filter((id) => {
      const i = mc.model.root.insts.get(id);
      return !i.hidden && !isBimName(i.name);
    });
    state.last = r;
    return r;
  }
  const polyArea = (P) => Math.abs(P.reduce((s, a, i) => { const b = P[(i + 1) % P.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);

  function sketchSummary(r) {
    const c = r.concept, rep = r.report;
    const rows = c.storeys.map((s) => `<tr><td>${esc(s.name)}</td><td>${num(s.height)} m</td><td>${num(polyArea(s.footprint), 1)} m²</td><td>${s.zones.length}</td><td>${s.openings.length}</td></tr>`).join('');
    const notes = [];
    if (rep.notes.includes('flat')) notes.push(`Düz eskiz: ${c.storeys.length} mərtəbə kimi qəbul edildi.`);
    if (state.mode === 'auto' && !r.ortho) notes.push('Kontur ortoqonal deyil: Avto-ev əvəzinə Konsept rejimi işləyəcək.');
    if (state.mode === 'auto' && r.ortho && !r.sameFloors) notes.push('Mərtəbələrin konturu fərqlidir: Avto-ev birinci mərtəbənin konturunu götürür.');
    if (rep.skipped.length) notes.push('Əvvəlki BIM modeli oxunmadı.');
    return `<table class="sg-bim-table"><thead><tr><th>Mərtəbə</th><th>H</th><th>Sahə</th><th>Otaq</th><th>Açılış</th></tr></thead><tbody>${rows}</tbody></table>`
      + `<p class="sg-bim-hint">${rep.masses} kütlə · ${rep.zones} otaq zonası · ${rep.openings} açılış · ${rep.columns} sütun</p>`
      + notes.map((n) => `<p class="sg-bim-note">${esc(n)}</p>`).join('');
  }

  const out = $('[data-bim-out]');
  $('[data-bim-read]').addEventListener('click', () => {
    try { out.innerHTML = sketchSummary(readSketch()); say('Eskiz oxundu.'); } catch (e) { say(e.message, 'err'); }
  });

  /** One job at a time; the panel shows it. `rethrow`: the caller (the AI) gets the error too. */
  async function busy(label, fn, { rethrow = false } = {}) {
    if (state.busy) { if (rethrow) throw new Error('BIM paneli başqa işlə məşğuldur, bir az sonra yenidən cəhd edin.'); return; }
    state.busy = true;
    panel.classList.add('is-busy');
    wait = dv.busy(dravoName(label), { scope: dv.mc.view?.gl?.parentElement || null });
    say(label, 'busy');
    try { return await fn(); } catch (e) { say(e.message || String(e), 'err'); if (rethrow) throw e; } finally { state.busy = false; panel.classList.remove('is-busy'); wait?.done(); wait = null; checkUp(); }
  }

  /** Auto-house: room plans inside the sketch's footprint (variants, kept by the BIM engine until one is built). */
  async function designHouse() {
    const r = readSketch();
    out.innerHTML = sketchSummary(r);
    if (!r.ortho) throw new Error('Kontur ortoqonal deyil: Avto-ev yalnız düzbucaqlı konturla işləyir, Konsept rejimindən istifadə edin.');
    say('Dravo BIM otaq planını hesablayır (10–40 s)…', 'busy');
    const kitchen = state.opts.kitchen === 'auto' ? null : state.opts.kitchen === 'open';
    const d = await api('dravo/design', {
      outline: r.concept.storeys[0].footprint, storeys: Math.min(3, r.concept.storeys.length), storey_height: r.concept.storeys[0].height,
      bedrooms: state.opts.bedrooms, office: state.opts.office, open_kitchen: kitchen, variants: state.opts.variants, name: r.concept.name, timeLimit: 5,
    });
    state.variants = d;
    out.innerHTML = sketchSummary(r) + variantCards(d);
    say(`${d.variants.length} variant hazırdır (${num(d.seconds, 1)} s). Birini seçib qurun.`, 'ok');
    return d;
  }
  async function buildConcept() {
    const r = readSketch();
    out.innerHTML = sketchSummary(r);
    say('Dravo BIM binanı qurur…', 'busy');
    const res = await api('concept/build', r.concept);
    await afterBuild({ kind: 'concept', res }, r);
    return res;
  }
  async function buildVariant(id) {
    say('Dravo BIM evi qurur: divarlar, pilləkən, karkas, dam…', 'busy');
    const res = await api('house/build', { id, roof: state.opts.roof, frame: true });
    await afterBuild({ kind: 'house', res }, state.last);
    return res;
  }
  $('[data-bim-go]').addEventListener('click', () => busy('Eskiz oxunur…', async () => {
    const r = readSketch();
    if (state.mode === 'auto' && r.ortho) await designHouse(); else await buildConcept();
  }));

  function variantCards(d) {
    const notes = (d.notes || []).map((n) => `<p class="sg-bim-note">${esc(n)}</p>`).join('');
    return notes + d.variants.map((v, i) => `
      <div class="sg-bim-card">
        <div class="sg-bim-card-head"><b>Variant ${i + 1}</b><span>${v.openKitchen ? 'açıq mətbəx' : 'ayrı mətbəx'} · ${num(v.totalArea, 1)} m² · bal ${num(v.score, 1)}</span></div>
        <div class="sg-bim-floors">${v.floors.map((f) => `<figure><img alt="${esc(f.name)}" src="${previewSrc(f.svg)}"><figcaption>${esc(f.name)}</figcaption></figure>`).join('')}</div>
        <p class="sg-bim-hint">${v.floors.map((f) => esc(f.rooms.map((x) => x.name).join(', '))).join(' · ')}</p>
        ${v.frame.issues.length ? `<p class="sg-bim-note">Karkas: ${esc(v.frame.issues[0])}</p>` : ''}
        ${(v.seismic || []).slice(0, 2).map((c) => `<p class="sg-bim-note">${esc(c.text)}</p>`).join('')}
        <button type="button" class="sg-bim-btn is-main" data-bim-pick="${esc(v.id)}"><i class="ti ti-building-skyscraper"></i> Bu variantı qur</button>
      </div>`).join('');
  }
  out.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bim-pick]');
    if (!b) return;
    busy('Dravo BIM evi qurur: divarlar, pilləkən, karkas, dam…', () => buildVariant(b.dataset.bimPick));
  });

  async function afterBuild({ kind, res }, r) {
    state.built = { kind, version: res.version, res };
    state.storeys = res.storeys || [];
    state.drawings.clear();
    say('Model Dravo-ya gətirilir…', 'busy');
    const rep = await importBim(r);
    const c = res.counts || res.frame?.counts || {};
    const lines = [];
    if (kind === 'concept') lines.push(`${c.walls || 0} divar, ${c.slabs || 0} döşəmə, ${c.rooms || 0} otaq, ${c.openings || 0} açılış, ${c.columns || 0} sütun, ${c.beams || 0} tir, ${c.footings || 0} bünövrə`);
    else lines.push(`${res.walls || 0} divar, ${res.openings || 0} açılış, ${(res.rooms || []).length} otaq, ${c.columns || 0} sütun, ${c.beams || 0} tir, ${c.footings || 0} bünövrə`);
    if (res.roof?.shape || state.opts.roof) lines.push(`Dam: ${ROOF_LABEL[res.roof?.shape || state.opts.roof] || ''}${res.roof?.pitch ? `, ${num(res.roof.pitch, 0)}°` : ''}`);
    for (const e of (res.errors || []).slice(0, 3)) lines.push('⚠ ' + e);
    for (const p of (res.problems || []).slice(0, 3)) lines.push('⚠ ' + p);
    out.closest('.sg-bim-body').scrollTop = 0;
    out.insertAdjacentHTML('afterbegin', `<div class="sg-bim-done"><b>BIM hazırdır</b>${lines.map((l) => `<div>${esc(l)}</div>`).join('')}<div class="sg-bim-hint">${rep.faces} üz Dravo-ya gəldi · Çertyojlar, Smeta və Paket bölmələrinə baxın.</div></div>`);
    say('BIM modeli quruldu və Dravo-ya gətirildi.', 'ok');
    // the studio (dravo/addons/bim/studio.js): which sketch this building came from, to tell when the sketch changed (it keeps that with the file)
    dv.bus.emit('bim.built', { kind, version: res.version, read: r?.read || [] });
  }

  /** Whether the building in the scene was changed in Dravo since it came from the BIM engine (model.ext.bim.sig, kept with the file). */
  function editedInDravo() {
    const model = mc.model;
    const old = [...model.root.insts.values()].find((i) => isBimName(i.name));
    const kept = dv.project.get()?.sig;
    return !!(old && kept && bimSignature(model, model.defs.get(old.def)) !== kept);
  }

  /**
   * The building as GLB into the model: one group "BIM — Dravo" (tag BIM) placed where the sketch's origin was; the old one
   * replaced. Its elements come in as push/pull geometry (dravo/bim-editable.js), so every sketch and modify tool works on them.
   */
  async function importBim(r) {
    if (editedInDravo() && !(await dv.confirm(
      'BIM binasında Dravo-da edilmiş dəyişikliklər var. BIM mühərrikinin yeni versiyası onları əvəz edəcək (Ctrl+Z ilə geri qaytarmaq olar). Davam edilsin?',
      { ok: 'Əvəz et', danger: true }))) {
      throw new Error('Yeni BIM versiyası gətirilmədi: binada Dravo-da edilmiş dəyişikliklər saxlanıldı.');
    }
    const bytes = await bytesOf('model.glb');
    const { translation } = await import('../../../vec.js');
    const model = mc.model;
    const old = [...model.root.insts.values()].find((i) => isBimName(i.name));
    const o = r?.origin || (old ? { x: old.m[12], y: old.m[13], z: old.m[14] } : { x: 0, y: 0, z: 0 });
    // the shared core's one routine (dravo.scene.insertGlb): the old building out, the new one in where it stood, one undo step
    const x = await dravo.scene.insertGlb(bytes, {
      name: BIM_NAME, tag: BIM_TAG, replace: (inst) => isBimName(inst.name), matrix: () => translation([o.x, o.y, o.z]),
      during: (m) => { if (state.opts.hideSketch) for (const id of r?.read || []) { const s = m.root.insts.get(id); if (s) s.hidden = true; } },
    });
    dv.project.update((b) => ({ ...(b || {}), sig: bimSignature(model, model.defs.get(x.def.id)), version: r?.version ?? b?.version ?? state.built?.version ?? null, elements: x.elements || 0 }));
    return { faces: x.faces, elements: x.elements };
  }

  // ---- drawings ----
  const dlist = $('[data-bim-dlist]'), dview = $('[data-bim-dview]');
  let current = null;
  function drawingItems() {
    const plans = state.storeys.filter((s) => (s.elevation ?? 0) >= -0.01).map((s) => ({ key: 'plan:' + s.id, label: s.name + ' planı', path: 'drawing/plan?storey=' + encodeURIComponent(s.id), storey: s.id }));
    return [...plans, ...ELEVATIONS.map(([d, l]) => ({ key: 'el:' + d, label: l, path: 'drawing/elevation?dir=' + d })),
      ...SECTIONS.map(([k, l]) => ({ key: 'sec:' + k, label: l, path: 'drawing/section?key=' + k }))];
  }
  async function renderDrawingList() {
    if (!state.built) await refreshState();
    if (!state.built) { dlist.innerHTML = ''; return; }
    dlist.innerHTML = drawingItems().map((d) => `<button type="button" data-d="${esc(d.key)}" class="${current?.key === d.key ? 'is-on' : ''}">${esc(d.label)}</button>`).join('');
    if (!current) showDrawing(drawingItems()[0]);
  }
  async function drawingOf(item) {
    if (state.drawings.has(item.key)) return state.drawings.get(item.key);
    const d = await api(item.path);
    const svg = drawingSvg(d, { title: item.label });
    state.drawings.set(item.key, svg);
    return svg;
  }
  async function showDrawing(item) {
    if (!item) return;
    current = item;
    for (const b of dlist.querySelectorAll('[data-d]')) b.classList.toggle('is-on', b.dataset.d === item.key);
    dview.innerHTML = '<p class="sg-bim-empty">Çəkilir…</p>';
    try {
      const svg = await drawingOf(item);
      dview.innerHTML = `<img alt="${esc(item.label)}" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}">`;
      $('[data-bim-dact]').hidden = false;
      $('[data-bim-dpdf]').hidden = !item.storey;
    } catch (e) { dview.innerHTML = `<p class="sg-bim-note">${esc(e.message)}</p>`; }
  }
  dlist.addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b) showDrawing(drawingItems().find((d) => d.key === b.dataset.d)); });
  dview.addEventListener('click', () => dview.classList.toggle('is-zoom'));
  $('[data-bim-dsvg]').addEventListener('click', async () => { if (current) download(await drawingOf(current), fileSafe(current.label) + '.svg', 'image/svg+xml'); });
  $('[data-bim-dpdf]').addEventListener('click', () => busy('Plan PDF hazırlanır…', async () => {
    if (!current?.storey) return;
    download(await bytesOf('plan.pdf?storey=' + encodeURIComponent(current.storey)), fileSafe(current.label) + '.pdf', 'application/pdf');
    say('Plan PDF yükləndi.', 'ok');
  }));
  const fileSafe = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '-');

  // ---- cost ----
  const costBox = $('[data-bim-cost]');
  async function renderCost() {
    if (!state.built) await refreshState();
    if (!state.built) return;
    costBox.innerHTML = '<p class="sg-bim-empty">Smeta hesablanır…</p>';
    try {
      const est = await api('cost/estimate', {});
      state.estimate = est;
      const cur = est.settings?.currency || 'AZN', T = est.totals || {};
      const chapters = (est.chapters || []).map((ch) => `
        <tr class="sg-bim-ch"><td colspan="4">${esc(est.library?.chapters?.[ch.name] || CHAPTERS[ch.name] || ch.name)}</td><td>${num(ch.direct)}</td></tr>
        ${ch.lines.map((l) => `<tr><td>${esc(l.code)}</td><td>${esc(l.name)}</td><td>${num(l.qty)} ${esc(l.unit)}</td><td>${num(l.unitPrice)}</td><td>${num(l.value)}</td></tr>`).join('')}`).join('');
      const unpriced = (est.unpriced || []).length;
      costBox.innerHTML = `
        <table class="sg-bim-table sg-bim-cost"><thead><tr><th>Kod</th><th>İş</th><th>Həcm</th><th>Qiymət</th><th>${esc(cur)}</th></tr></thead><tbody>${chapters}</tbody>
        <tfoot><tr><td colspan="4">Birbaşa xərclər</td><td>${num(T.direct)}</td></tr><tr><td colspan="4">ƏDV ${num(est.settings?.vat, 0)}%</td><td>${num(T.vat)}</td></tr><tr class="sg-bim-total"><td colspan="4">Cəmi</td><td>${num(T.total)} ${esc(cur)}</td></tr></tfoot></table>
        ${!T.total ? `<p class="sg-bim-note">Həcmlər hesablanıb, amma qiymət siyahısı boşdur (${esc(est.lists?.[0]?.name || '')}): Dravo BIM-də qiymətləri doldurun və ya CSV-ni öz qiymətlərinizlə tamamlayın.</p>` : ''}
        ${unpriced ? `<p class="sg-bim-hint">${unpriced} element növü qiymət sətrinə bağlanmayıb.</p>` : ''}
        <div class="sg-bim-row"><button type="button" class="sg-bim-btn" data-bim-csv><i class="ti ti-file-spreadsheet"></i> Smeta CSV</button></div>`;
      costBox.querySelector('[data-bim-csv]').addEventListener('click', async () => download(await bytesOf('cost/estimate.csv'), 'smeta.csv', 'text/csv'));
    } catch (e) { costBox.innerHTML = `<p class="sg-bim-note">${esc(e.message)}</p>`; }
  }

  // ---- sheets and the package ----
  const sheetBox = $('[data-bim-sheetlist]');
  async function renderSheets() {
    if (!state.built) await refreshState();
    if (!state.built) { sheetBox.innerHTML = '<p class="sg-bim-empty">Əvvəlcə BIM qurun.</p>'; return; }
    try {
      const s = await api('sheets');
      state.sheets = s.sheets || [];
      sheetBox.innerHTML = state.sheets.length
        ? `<table class="sg-bim-table"><thead><tr><th>№</th><th>Vərəq</th><th>Kağız</th><th></th></tr></thead><tbody>${state.sheets.map((x) => `<tr><td>${esc(x.number)}</td><td>${esc(x.name)}</td><td>${esc(x.paper)}</td><td><button type="button" class="sg-bim-mini" data-sheet-pdf="${esc(x.id)}" title="PDF"><i class="ti ti-file-type-pdf"></i></button></td></tr>`).join('')}</tbody></table>`
        : '<p class="sg-bim-empty">Hələ vərəq yoxdur.</p>';
    } catch (e) { sheetBox.innerHTML = `<p class="sg-bim-note">${esc(e.message)}</p>`; }
  }
  sheetBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sheet-pdf]');
    if (!b) return;
    const sh = (state.sheets || []).find((x) => x.id === b.dataset.sheetPdf);
    busy('Vərəq PDF hazırlanır…', async () => { download(await bytesOf('sheet.pdf?id=' + encodeURIComponent(b.dataset.sheetPdf)), fileSafe(`${sh?.number || ''} ${sh?.name || 'vereq'}`) + '.pdf', 'application/pdf'); say('Vərəq PDF yükləndi.', 'ok'); });
  });

  async function makeSheets() {
    const s = await api('sheets');
    const have = new Set((s.sheets || []).map((x) => x.name));
    const project = $('[data-pkg="project"]').value || 'Dravo layihəsi', author = $('[data-pkg="author"]').value || 'Dravo';
    const order = { plan: 1, section: 2, elevation: 3 };
    const seen = new Set();   // the architect can leave two views of one name: one sheet each name
    const views = (s.views || []).filter((v) => order[v.kind] && !seen.has(v.kind + v.name) && seen.add(v.kind + v.name)).sort((a, b) => order[a.kind] - order[b.kind]);
    const count = { plan: 0, section: 0, elevation: 0 };
    const numbers = new Set((s.sheets || []).map((x) => x.number));
    let made = 0;
    for (const v of views) {
      // the BIM engine may name the sheet "<view> (plan)": that one is the view's sheet too
      if (have.has(v.name) || [...have].some((n) => n.startsWith(v.name + ' ('))) { ++count[v.kind]; continue; }
      let num3;
      do num3 = `A-${100 * order[v.kind] + ++count[v.kind]}`; while (numbers.has(num3));   // A-101… plans, A-201… sections, A-301… elevations
      numbers.add(num3);
      let r;
      try { r = await api('sheet', { op: 'create', paper: 'A3', orientation: 'landscape', name: v.name, number: num3, view: v.ref }); }
      catch (e) { if (/already/i.test(e.message)) continue; throw e; }
      const id = r.id || r.result?.id;
      if (id) await api('sheet', { op: 'titleBlock', id, fields: { project, drawnBy: author, title: v.name, number: num3, date: new Date().toLocaleDateString('az-AZ'), scale: `1:${v.scale || 50}` } }).catch(() => {});
      made++;
    }
    return made;
  }
  $('[data-bim-sheets]').addEventListener('click', () => busy('Vərəqlər yaradılır…', async () => {
    if (!state.built) await refreshState();
    if (!state.built) throw new Error('Əvvəlcə BIM qurun.');
    const made = await makeSheets();
    await renderSheets();
    say(made ? `${made} vərəq yaradıldı.` : 'Bütün görünüşlərin vərəqi artıq var.', 'ok');
  }));
  $('[data-bim-ifc]').addEventListener('click', () => busy('IFC hazırlanır…', async () => { download(await bytesOf('export.ifc'), fileSafe($('[data-pkg="project"]').value || 'dravo') + '.ifc', 'application/octet-stream'); say('IFC yükləndi.', 'ok'); }));

  /** The view as a PNG (the next frame drawn), or null when the canvas cannot be read. */
  function snapshot() {
    return new Promise((resolve) => {
      const canvas = mc.view.renderer?.domElement || document.querySelector('canvas');
      if (!canvas) return resolve(null);
      mc.view.invalidate();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        try { canvas.toBlob((b) => resolve(b), 'image/png'); } catch { resolve(null); }
      }));
    });
  }

  $('[data-bim-zip]').addEventListener('click', () => busy('Layihə paketi yığılır…', () => makePackage()));
  async function makePackage() {
    if (!state.built) await refreshState();
    if (!state.built) throw new Error('Əvvəlcə BIM qurun.');
    const { zipStored } = await import('../../../print3d.js');
    const project = $('[data-pkg="project"]').value || 'Dravo layihəsi';
    const base = fileSafe(project);
    const files = [];
    const add = (name, data) => files.push({ name: `${base}/${name}`, data });
    const tryAdd = async (name, fn) => { try { add(name, await fn()); } catch (e) { skipped.push(`${name}: ${e.message}`); } };
    const skipped = [];
    say('Paket: vərəqlər…', 'busy');
    await makeSheets().catch((e) => skipped.push('vərəqlər: ' + e.message));
    say('Paket: model (IFC, GLB)…', 'busy');
    await tryAdd('01-model/model.ifc', () => bytesOf('export.ifc'));
    await tryAdd('01-model/model.glb', () => bytesOf('model.glb'));
    say('Paket: çertyojlar…', 'busy');
    for (const item of drawingItems()) {
      const dir = item.key.startsWith('plan:') ? '02-planlar' : item.key.startsWith('el:') ? '03-fasadlar' : '04-kesikler';
      await tryAdd(`${dir}/${fileSafe(item.label)}.svg`, () => drawingOf(item));
      if (item.storey) await tryAdd(`${dir}/${fileSafe(item.label)}.pdf`, () => bytesOf('plan.pdf?storey=' + encodeURIComponent(item.storey)));
    }
    say('Paket: vərəqlər PDF…', 'busy');
    const sh = await api('sheets').catch(() => ({ sheets: [] }));
    for (const x of sh.sheets || []) await tryAdd(`05-vereqler/${fileSafe(`${x.number} ${x.name}`)}.pdf`, () => bytesOf('sheet.pdf?id=' + encodeURIComponent(x.id)));
    say('Paket: smeta…', 'busy');
    await tryAdd('06-smeta/smeta.csv', () => bytesOf('cost/estimate.csv'));
    const est = await api('cost/estimate', {}).catch(() => null);
    if (est) add('06-smeta/smeta.json', JSON.stringify(est, null, 2));
    const rep = await api('report').catch(() => null);
    if (rep) add('06-smeta/hecmler.json', JSON.stringify(rep, null, 2));
    const png = await snapshot();
    if (png && png.size > 2000) add('07-render/dravo-gorunus.png', new Uint8Array(await png.arrayBuffer()));
    if (state.last?.concept) add('00-eskiz/konsept.json', JSON.stringify(state.last.concept, null, 2));
    add('README.txt', summaryText(project, est, skipped));
    download(new Blob([zipStored(files)], { type: 'application/zip' }), base + '.zip');
    renderSheets();
    say(`Layihə paketi yükləndi: ${files.length} fayl${skipped.length ? `, ${skipped.length} buraxıldı` : ''}.`, skipped.length ? '' : 'ok');
    return { file: base + '.zip', files: files.map((x) => x.name.slice(base.length + 1)), skipped };
  }

  function summaryText(project, est, skipped) {
    const L = [`${project}`, `Dravo layihə paketi · ${new Date().toLocaleString('az-AZ')}`, ''];
    L.push('Mərtəbələr:');
    for (const s of state.storeys) L.push(`  ${s.name}: səviyyə ${num(s.elevation)} m, hündürlük ${num(s.height)} m`);
    if (est?.totals) L.push('', `Smeta: cəmi ${num(est.totals.total)} ${est.settings?.currency || 'AZN'} (ƏDV ${num(est.settings?.vat, 0)}% daxil)`);
    L.push('', 'Qovluqlar: 01-model (IFC4, GLB) · 02-planlar · 03-fasadlar · 04-kesikler · 05-vereqler · 06-smeta · 07-render');
    if (skipped.length) L.push('', 'Buraxılanlar:', ...skipped.map((s) => '  ' + s));
    return L.join('\r\n');
  }

  // ---- open / close ----
  const open = (on = panel.hidden) => {
    panel.hidden = !on;
    btn.classList.toggle('is-active', on);
    if (on) { checkUp(); refreshState(); }
  };
  btn.addEventListener('click', () => open());
  $('[data-bim-close]').addEventListener('click', () => open(false));
  panel.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') open(false); });

  // ---- the same work for Dravo AI (dravo-ai.js): plain JSON in and out, the panel showing what happens ----
  const OPT_KEYS = { floor_height: 'floorHeight', floorHeight: 'floorHeight', floors: 'floors', roof: 'roof', bedrooms: 'bedrooms', kitchen: 'kitchen', office: 'office', variants: 'variants', hide_sketch: 'hideSketch' };
  function setOpts(o = {}) {
    for (const [k, v] of Object.entries(o)) {
      const key = OPT_KEYS[k];
      if (!key || v === undefined || v === null || v === '') continue;
      if (key === 'roof' && !ROOFS.includes(v)) continue;
      if (key === 'kitchen' && !['auto', 'open', 'closed'].includes(v)) continue;
      state.opts[key] = typeof state.opts[key] === 'number' ? Number(v) : typeof state.opts[key] === 'boolean' ? !!v : v;
      const el = panel.querySelector(`[data-opt="${key}"]`);
      if (el) { if (el.type === 'checkbox') el.checked = !!state.opts[key]; else el.value = state.opts[key]; }
    }
    state.opts.selOnly = false;
    const sel = panel.querySelector('[data-opt="selOnly"]');
    if (sel) sel.checked = false;
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  const sketchBrief = (r) => ({
    project: r.concept.name, masses: r.report.masses, orthogonal: r.ortho, sameFloors: r.sameFloors, notes: r.report.notes,
    storeys: r.concept.storeys.map((x) => ({ name: x.name, height: x.height, area_m2: r1(polyArea(x.footprint)), footprint: x.footprint,
      zones: x.zones.map((z) => z.name), openings: x.openings.length, columns: x.columns.length, projections: x.extrusions.length })),
  });
  const variantBrief = (v, i) => ({
    id: v.id, n: i + 1, openKitchen: v.openKitchen, totalArea_m2: v.totalArea, score: v.score,
    floors: v.floors.map((f) => ({ name: f.name, rooms: f.rooms.map((x) => `${x.name} ${x.area} m²`), problems: f.problems })),
    frameIssues: v.frame.issues, seismic: (v.seismic || []).slice(0, 3).map((c) => c.text),
  });
  const buildBrief = (res) => {
    const c = res.counts || res.frame?.counts || {};
    return {
      version: res.version, storeys: (res.storeys || []).map((x) => `${x.name} (+${x.elevation} m, h ${x.height} m)`),
      walls: res.walls ?? c.walls, openings: res.openings ?? c.openings, rooms: Array.isArray(res.rooms) ? res.rooms.length : c.rooms,
      columns: c.columns, beams: c.beams, footings: c.footings, roof: res.roof?.shape || state.opts.roof,
      errors: [...(res.errors || []), ...(res.problems || [])].slice(0, 6),
    };
  };
  const ensureBuilt = async () => {
    if (!state.built) await refreshState();
    if (!state.built) throw new Error('Hələ BIM modeli yoxdur: əvvəlcə bim_build çağırın.');
  };
  const ai = {
    /** What the AI is told with every request: is the BIM engine up, is there a building, which variants wait to be built. */
    brief: () => ({
      up: state.up, built: !!state.built, kind: state.built?.kind || null,
      inScene: [...mc.model.root.insts.values()].some((i) => isBimName(i.name)),
      storeys: state.storeys.map((x) => x.name),
      variants: (state.variants?.variants || []).map((v, i) => ({ id: v.id, n: i + 1, openKitchen: v.openKitchen, totalArea_m2: v.totalArea, score: v.score })),
      opts: { ...state.opts },
    }),
    async status() {
      await refreshState();   // starts the BIM engine when it is not up
      await checkUp();
      let sketch = null;
      try { sketch = sketchBrief(readSketch()); } catch (e) { sketch = { error: e.message }; }
      return { ...ai.brief(), sketch };
    },
    async readSketch(o) { setOpts(o); open(true); showTab('build'); const r = readSketch(); out.innerHTML = sketchSummary(r); return sketchBrief(r); },
    design(o = {}) {
      return busy('Dravo BIM otaq planını hesablayır…', async () => {
        setOpts(o); open(true); showTab('build');
        const d = await designHouse();
        return { area_m2: d.area, seconds: d.seconds, notes: d.notes, variants: d.variants.map(variantBrief) };
      }, { rethrow: true });
    },
    build(o = {}) {
      return busy('Dravo BIM binanı qurur…', async () => {
        setOpts(o); open(true); showTab('build');
        let res;
        if (o.variant_id) res = await buildVariant(String(o.variant_id));
        else if (o.mode === 'concept' || !readSketch().ortho) res = await buildConcept();
        else { const d = await designHouse(); res = await buildVariant(d.variants[0].id); }
        return { mode: state.built?.kind, ...buildBrief(res) };
      }, { rethrow: true });
    },
    architect({ request = '' } = {}) {
      return busy('Dravo memarı işləyir…', async () => {
        if (!String(request).trim()) throw new Error('request boşdur');
        open(true); showTab('build');
        const res = await api('chat', { message: String(request) });
        if (res.storeys) state.storeys = res.storeys;
        const changed = (res.verified || []).length > 0 || (state.built && res.version !== state.built.version);
        if (changed || !state.built) {
          state.built = { kind: state.built?.kind || 'architect', version: res.version };
          state.drawings.clear();
          current = null;
          if (res.version) await importBim(null);
        }
        say('Dravo memarı: ' + dravoName(String(res.reply || '')).slice(0, 160), 'ok');
        return { reply: res.reply, verified: res.verified || [], imported: changed, provider: res.provider, stopped: res.stopped,
          storeys: (res.storeys || []).map((x) => x.name), choices: res.choices };
      }, { rethrow: true });
    },
    async cost() {
      await ensureBuilt();
      open(true); showTab('cost');
      const est = await api('cost/estimate', {});
      const name = (n) => est.library?.chapters?.[n] || CHAPTERS[n] || n;
      return { currency: est.settings?.currency, vat: est.settings?.vat, totals: est.totals, priced: !!est.totals?.total, unpricedTypes: (est.unpriced || []).length,
        chapters: (est.chapters || []).map((c) => ({ name: name(c.name), direct: c.direct, lines: c.lines.map((l) => `${l.code} ${l.name}: ${l.qty} ${l.unit}`) })) };
    },
    sheets() {
      return busy('Vərəqlər yaradılır…', async () => {
        await ensureBuilt();
        const made = await makeSheets();
        open(true); showTab('package');
        await renderSheets();
        say(made ? `${made} vərəq yaradıldı.` : 'Bütün görünüşlərin vərəqi artıq var.', 'ok');
        return { made, sheets: (state.sheets || []).map((x) => `${x.number} ${x.name} (${x.paper})`) };
      }, { rethrow: true });
    },
    async drawing({ view = '' } = {}) {
      await ensureBuilt();
      if (!state.storeys.length) await refreshState();
      open(true); showTab('drawings');
      const items = drawingItems(), v = String(view).toLowerCase().trim();
      const it = items.find((i) => i.key.toLowerCase() === v || i.key.toLowerCase().endsWith(':' + v)) || items.find((i) => v && i.label.toLowerCase().includes(v)) || items[0];
      await showDrawing(it);
      return { shown: it.label, available: items.map((i) => i.label) };
    },
    package() { return busy('Layihə paketi yığılır…', async () => { await ensureBuilt(); open(true); showTab('package'); return makePackage(); }, { rethrow: true }); },
    async ifc() {
      await ensureBuilt();
      const name = fileSafe($('[data-pkg="project"]').value || 'dravo') + '.ifc';
      download(await bytesOf('export.ifc'), name, 'application/octet-stream');
      return { file: name };
    },
  };

  /** The building as the BIM engine has it now, brought in again where it was (after an edit in Dravo CAD). */
  async function reimport() {
    const s = await api('state');
    if (!s.has_model) return { ok: false, error: 'Dravo BIM-də model yoxdur' };
    state.storeys = s.storeys || state.storeys;
    state.built = { ...(state.built || { kind: 'existing' }), version: s.version };
    state.drawings.clear();
    current = null;
    const rep = await importBim(null);
    dv.bus.emit('bim.imported', { version: s.version });
    return { ok: true, version: s.version, faces: rep.faces };
  }
  const version = async () => { try { return (await api('state')).version; } catch { return null; } };

  // ---- the shared core: Dravo BIM's report (the estimate) and its files (IFC, the package) in the one report and export lists ----
  const projectName = () => fileSafe(dv.project.get()?.name || $('[data-pkg="project"]')?.value || 'dravo');
  dv.onStop(dravo.report.register({ id: 'bim-cost', title: 'Smeta (Dravo BIM)', addon: 'bim', icon: 'ti-receipt', async build() {
    if (!state.built) await refreshState();
    if (!state.built) throw new Error('Əvvəlcə Dravo BIM-də bina qurun.');
    const est = await api('cost/estimate', {});
    const cur = est.settings?.currency || 'AZN', T = est.totals || {};
    return {
      title: 'Smeta', subtitle: `Dravo BIM · ${new Date().toLocaleDateString()} · ${cur}`,
      sections: [...(est.chapters || []).map((ch) => ({
        title: est.library?.chapters?.[ch.name] || CHAPTERS[ch.name] || ch.name,
        table: { columns: [{ id: 'code', label: 'Kod' }, { id: 'name', label: 'İş' }, { id: 'qty', label: 'Həcm' }, { id: 'price', label: 'Qiymət' }, { id: 'value', label: cur }],
          rows: ch.lines.map((l) => ({ code: l.code, name: l.name, qty: `${num(l.qty)} ${l.unit}`, price: num(l.unitPrice), value: num(l.value) })) },
        total: `Birbaşa: ${num(ch.direct)} ${cur}`,
      })), { title: 'Cəmi', text: `Birbaşa xərclər ${num(T.direct)} · ƏDV ${num(est.settings?.vat, 0)}% ${num(T.vat)} · Cəmi ${num(T.total)} ${cur}` }],
    };
  } }));
  dv.onStop(dravo.io.exporter({ id: 'bim-ifc', label: 'Bina (IFC, Dravo BIM)', ext: 'ifc', addon: 'bim', icon: 'ti-building', async run() {
    if (!state.built) await refreshState();
    if (!state.built) throw new Error('Əvvəlcə Dravo BIM-də bina qurun.');
    return { data: await bytesOf('export.ifc'), name: projectName() + '.ifc', type: 'application/octet-stream' };
  } }));
  dv.onStop(dravo.io.exporter({ id: 'bim-package', label: 'Layihə paketi (ZIP, Dravo BIM)', ext: 'zip', addon: 'bim', icon: 'ti-package', async run() { await makePackage(); } }));

  // Dravo AI's BIM tools and prompt part: the package's own (ai.js), gone with it
  registerBimAi(dv, ai);

  // what the other features use: dv.use('bim') (the BIM studio)
  dv.onStop(dravo.panels.register({ id: 'bim', label: 'BIM', icon: 'bim', addon: 'bim', el: panel, open: () => open(true), close: () => open(false) }));
  dv.provide({ saved: () => dv.project.get() || null, open: () => open(true), close: () => open(false), readSketch, state, drawingSvg, ai, reimport, version, BIM_NAME, isBim: isBimName, showTab });
}

if (typeof document !== 'undefined') dravo.feature({ id: 'bim', requires: ['core'], activate: activateBim });
