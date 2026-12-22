/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Metal (the add-on package app/dravo/addons/metal, addon.json): steel portal-frame buildings in Dravo's own scene.
 * M1 of the Metal Factory plan (docs/audit/dravo-hybrid-plan.md): Anbar (warehouse), Angar (hangar, a wide door in a gable)
 * and Sex (workshop); M2: Barnhouse, A-frame and Konteyner ev (ISO containers); M3: Qüllə (lattice tower), from a few numbers; every member
 * a real profile (IPE, HEA, HEB, Z, C, SHS, L, RD), the cut list and the mass for the workshop. M4, first part: cladding (clad.js:
 * sandwich panels or trapezoidal sheet), windows, doors, a hangar's gate, a glazed gable; second part: joints (joints.js: plates,
 * bolts, the members cut where they really end); third: the bolted tower and its ladder's cage (tower.js), part marks, DSTV and SDNF files
 * (fab.js), shop drawings (drawings.js). M5: the workshop (workshop.js), and the steel sent to Dravo BIM's project.
 *
 * Its own engine (engine.js: the catalogue, the frames, the cut list) and its own mesh writer (mesh.js) run in the page: the
 * hall goes into the model through the shared core (dravo.scene.insertGlb), as one undo step, replacing the hall built before
 * where it stood. The panel's numbers are kept with the file (api.project). The cut list is one report of the shared core
 * (PDF, CSV) and an exporter in the Export menu; Dravo AI drives it through ai.js.
 *
 * The profiles are a first choice by rule of thumb, not a structural design: the panel, the report and the AI say so.
 */
import { dravo } from '../../kernel.js';
import { iconEl, tableCsv } from '../../../dravo-core.js';
import { translation } from '../../../vec.js';
import { PRESETS, KINDS, ROLES, FIELDS, BRACINGS, CLADDINGS, PANEL_THICKNESS, applies, limits, advice, normalize, buildHall, cutList, profileNames } from './engine.js';
import { hallGlb, GLASS_PAINT } from './mesh.js';
import { dstvFiles, sdnf, partsOf } from './fab.js';
import { shopDrawings } from './drawings.js';
import { workshopPlan, workshopReport } from './workshop.js';
import { registerMetalAi } from './ai.js';

export const METAL_NAME = 'Dravo Metal';
export const METAL_TAG = 'Metal';
const isMetal = (inst) => typeof inst?.name === 'string' && inst.name.startsWith(METAL_NAME);
const FAMILIES = {
  column: ['IPE', 'HEA', 'HEB', 'SHS'], rafter: ['IPE', 'HEA', 'HEB', 'SHS'], windColumn: ['IPE', 'HEA', 'HEB', 'SHS'], doorHeader: ['HEA', 'HEB', 'IPE'], trimmer: ['C', 'SHS'], transom: ['SHS'],
  purlin: ['Z', 'C'], girt: ['C', 'Z'], eaveStrut: ['SHS'], brace: ['RD'], collar: ['SHS', 'IPE'], floorBeam: ['IPE', 'HEA', 'HEB'],
  leg: ['L', 'SHS'], horizontal: ['L', 'SHS'], diagonal: ['L', 'SHS'], deckBeam: ['IPE', 'C', 'SHS'], railing: ['L', 'SHS'], stringer: ['L', 'SHS'], rung: ['RD'], hoop: ['FL'], cageStrip: ['FL'],
  post: ['SHS'], bottomRail: ['C', 'SHS'], topRail: ['SHS'], endRail: ['SHS', 'C'], crossMember: ['C', 'SHS', 'IPE'],
};
const KIND_ICON = { warehouse: 'ti-building-warehouse', hangar: 'ti-plane-inflight', workshop: 'ti-building-factory-2', barnhouse: 'ti-building-cottage', aframe: 'ti-tent', container: 'ti-container', tower: 'ti-building-broadcast-tower' };
export const CAVEAT = 'Profillər təxmini qayda ilə seçilir, konstruktiv hesab deyil: istehsaldan əvvəl mühəndis hesabı lazımdır.';
const t1 = (v) => (Math.round(v / 100) / 10).toLocaleString('az') + ' t';
const n0 = (v) => Math.round(v).toLocaleString('az');

/** The steel for what is built: a square metre of a building, a metre of a tower. */
const ratio = (s) => (s.kgPerM2 != null ? `${s.kgPerM2} kq/m²` : `${s.kgPerM} kq/m`);
const describe = (s) => (s.kind === 'tower'
  ? [`${s.title}, dayaq ${s.span}×${s.span} m, yuxarı ${s.top}×${s.top} m, ${s.panels} panel`, s.floorArea ? `Meydança ${s.floorArea} m²` : '']
  : [s.title + (s.kind === 'container' ? `, hündürlük ${s.ridge} m` : `${s.eave ? `, karniz ${s.eave} m` : ''}, mahya ${s.ridge} m`),
    `Sahə ${n0(s.floorArea)} m² · dam ${n0(s.roofArea)} m² · divar ${n0(s.wallArea)} m²`, s.cladArea ? `Örtük ${n0(s.cladArea)} m² (${t1(s.cladKg)}, polada daxil deyil)` : '']);

/** The cut list as the shared core's report: the summary, the list, the totals per profile, the base plates. */
export function cutListReport(hall) {
  const c = cutList(hall);
  const s = hall.summary;
  return {
    title: `Kəsim siyahısı · ${s.title}`,
    subtitle: `${METAL_NAME} · ${new Date().toLocaleDateString()}`,
    sections: [
      { title: 'Xülasə', text: [...describe(s),
        `${s.members} element${s.plates ? `, ${s.plates} lövhə` : ''}${s.bolts ? `, ${s.bolts} bolt və anker` : ''}${s.sheets ? `, ${s.sheets} təbəqə` : ''} · polad ${t1(c.kg)} (${ratio(s)})`, CAVEAT, advice(hall.spec)].filter(Boolean).join('\n') },
      { title: 'Kəsim siyahısı', table: { columns: [{ id: 'role', label: 'Element' }, { id: 'profile', label: 'Profil' }, { id: 'length', label: 'Uzunluq, mm' }, { id: 'cuts', label: 'Uc kəsiyi, °' },
        { id: 'count', label: 'Say' }, { id: 'kgEach', label: 'kq/ədəd' }, { id: 'kg', label: 'kq' }, { id: 'ids', label: 'Nömrələr' }],
        rows: c.rows.map((r) => ({ role: r.roleName, profile: r.profile, length: r.length, cuts: r.cuts.some(Boolean) ? r.cuts.join(' / ') : '', count: r.count, kgEach: r.kgEach, kg: r.kg, ids: r.ids.join(', ') + (r.count > r.ids.length ? ' …' : '') })) } },
      { title: 'Profillər üzrə', table: { columns: [{ id: 'profile', label: 'Profil' }, { id: 'pieces', label: 'Ədəd' }, { id: 'metres', label: 'Metr' }, { id: 'kg', label: 'kq' }],
        rows: c.profiles } },
      c.sheets.length && { title: s.kind === 'tower' ? 'Meydança döşəməsi' : 'Büzməli təbəqələr', table: { columns: [{ id: 'name', label: 'Yer' }, { id: 'size', label: 'Ölçü (uzunluq × en × qalınlıq), mm' }, { id: 'count', label: 'Say' },
        { id: 'area', label: 'm²' }, { id: 'kg', label: 'kq' }], rows: c.sheets } },
      c.clad?.panels.length && { title: 'Örtük panelləri', table: { columns: [{ id: 'name', label: 'Panel' }, { id: 'h', label: 'Uzunluq, mm' }, { id: 'w', label: 'En, mm' }, { id: 'count', label: 'Say' },
        { id: 'area', label: 'm² (açılışsız)' }, { id: 'kg', label: 'kq' }], rows: c.clad.panels }, total: `Cəmi ${n0(c.clad.area)} m², ${t1(c.clad.kg)}` },
      c.clad?.openings.length && { title: 'Qapı və pəncərələr', table: { columns: [{ id: 'name', label: 'Növ' }, { id: 'w', label: 'En, mm' }, { id: 'h', label: 'Hündürlük, mm' }, { id: 'count', label: 'Say' }], rows: c.clad.openings } },
      c.clad?.flashings.length && { title: 'Haşiyələr', table: { columns: [{ id: 'name', label: 'Yer' }, { id: 'metres', label: 'Metr' }], rows: c.clad.flashings } },
      c.plates.length && { title: 'Lövhələr', table: { columns: [{ id: 'name', label: 'Lövhə' }, { id: 'size', label: 'Ölçü (en × uzunluq × qalınlıq), mm' }, { id: 'holes', label: 'Deşik' }, { id: 'count', label: 'Say' }, { id: 'kg', label: 'kq' }], rows: c.plates } },
      c.bolts.length && { title: 'Bolt və ankerlər', table: { columns: [{ id: 'name', label: 'Növ' }, { id: 'size', label: 'Ölçü' }, { id: 'grade', label: 'Sinif' }, { id: 'count', label: 'Say' }, { id: 'kg', label: 'kq' }],
        rows: [...c.bolts, ...c.hardware.map((h) => ({ name: h.name, size: '', grade: '', count: h.count, kg: '' }))] }, total: 'Bolt, anker, qayka və bağlantı avadanlığı polad çəkisinə daxil deyil' },
    ].filter(Boolean),
  };
}

function activateMetal(api) {
  const mc = api.mc;
  const saved = api.project.get();
  let spec = null, hall = null;
  /** Work out a spec and its building; which profiles the person chose stays apart from the automatic ones (spec.custom). */
  const take = (input) => {
    const { spec: s, notes } = normalize(input);
    s.custom = Object.fromEntries(Object.entries(input.profiles || {}).filter(([r, n]) => s.profiles[r] === n && n !== s.auto[r]));
    spec = s;
    hall = buildHall({ ...s, profiles: s.custom });
    return [...notes, ...hall.notes];
  };
  take(saved?.spec || PRESETS.warehouse);
  const built = () => [...(mc.model?.root?.insts?.values() || [])].find(isMetal) || null;

  // ---- the panel ----
  const panel = document.createElement('section');
  panel.className = 'dv-mt';
  panel.dataset.addon = 'metal';
  panel.hidden = true;
  panel.setAttribute('aria-label', METAL_NAME);
  const field = (k, label, attrs, of = k) => `<label class="dv-mt-f" data-of="${of}"><span>${label}</span><input data-k="${k}" type="number" ${attrs}></label>`;
  const pick = (k, label, options, cls = '') => `<label class="dv-mt-f ${cls}" data-of="${k}"><span>${label}</span><select data-k="${k}">${options.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`;
  panel.innerHTML = `
    <header class="dv-mt-head"><span class="dv-mt-title" data-ico="ti-building-warehouse">${METAL_NAME}</span><span class="dv-mt-badge">Polad karkas</span>
      <button type="button" class="dv-mt-x" data-act="close" title="Bağla" aria-label="Bağla">×</button></header>
    <div class="dv-mt-body">
      <div class="dv-mt-kinds" role="radiogroup" aria-label="Bina növü">${Object.entries(KINDS).map(([k, l]) => `<button type="button" role="radio" data-kind="${k}" data-ico="${KIND_ICON[k]}">${l}</button>`).join('')}</div>
      <div class="dv-mt-grid">
        ${field('span', 'Aşırım, m', 'step="0.5"')}${field('eave', 'Karniz hündürlüyü, m', 'step="0.1"')}
        ${field('bays', 'Aralıq sayı', 'step="1"')}${field('bay', 'Aralıq addımı, m', 'step="0.5"')}
        ${field('pitch', 'Dam meyli, °', 'step="0.5"')}${pick('roof', 'Dam', [['duo', 'İki tərəfli'], ['mono', 'Tək tərəfli']])}
        ${field('doorWidth', 'Darvaza eni, m (0: yox)', 'min="0" max="60" step="0.5"', 'door')}${field('doorHeight', 'Darvaza hündürlüyü, m', 'min="2" max="20" step="0.1"', 'door')}
        ${pick('bracedBays', 'Bağlantılar', [['ends', 'Uc aralıqlarda'], ['all', 'Hər ikinci aralıqda']], 'dv-mt-wide')}
        ${pick('joints', 'Birləşmələr', [['true', 'Var: lövhə, bolt, dəqiq kəsim'], ['false', 'Yoxdur (yalnız mərkəz xətləri)']], 'dv-mt-wide')}
        ${pick('cladding', 'Örtük', Object.entries(CLADDINGS), 'dv-mt-wide')}${pick('panelT', 'Panel qalınlığı', PANEL_THICKNESS.map((t) => [t, `${t} mm`]), 'dv-mt-wide')}
        ${pick('size', 'Konteyner', [['20', '20 ft (6.06 m)'], ['40', '40 ft (12.19 m)']])}${pick('hc', 'Hündürlük', [['false', 'Standart (2.59 m)'], ['true', 'High Cube (2.90 m)']])}
        ${field('cols', 'Yan-yana say', 'step="1"')}${field('levels', 'Mərtəbə', 'step="1"')}
        ${field('windows', 'Pəncərə (hər yan divarda)', 'step="1"')}${field('sill', 'Pəncərə altı, m', 'step="0.1"')}
        ${field('winW', 'Pəncərə eni, m', 'step="0.1"')}${field('winH', 'Pəncərə hündürlüyü, m', 'step="0.1"')}
        ${field('doors', 'Qapı (ön alında)', 'step="1"')}${pick('glazed', 'Ön alın', [['false', 'Divar'], ['true', 'Şüşə vitraj']])}
        ${field('height', 'Hündürlük, m', 'step="0.5"')}${field('panels', 'Panel sayı (0: avto)', 'step="1"')}
        ${field('base', 'Dayaq eni, m', 'step="0.1"')}${field('top', 'Yuxarı eni, m', 'step="0.1"')}
        ${pick('bracing', 'Bağlantı növü', Object.entries(BRACINGS), 'dv-mt-wide')}
        ${pick('platform', 'Üst meydança', [['true', 'Var, məhəccərlə'], ['false', 'Yoxdur']])}${pick('ladder', 'Nərdivan', [['true', 'Var'], ['false', 'Yoxdur']])}
        ${pick('cage', 'Nərdivan qəfəsi (düşmədən qoruma)', [['true', 'Var'], ['false', 'Yoxdur']], 'dv-mt-wide')}
      </div>
      <details class="dv-mt-prof"><summary>Profillər</summary><div class="dv-mt-grid" data-profiles></div></details>
      <details class="dv-mt-prof dv-mt-shop"><summary>İstehsal (sex)</summary>
        <div class="dv-mt-grid"><label class="dv-mt-f"><span>İşçi sayı</span><input data-shop="crew" type="number" min="1" max="200" step="1"></label>
          <label class="dv-mt-f"><span>Polad qiyməti, 1 kq (0: yox)</span><input data-shop="price" type="number" min="0" step="0.05"></label></div>
        <div class="dv-mt-sum" data-shopsum></div>
        <div class="dv-mt-acts dv-mt-files">
          <button type="button" data-act="plan" data-ico="ti-clipboard-list" title="İstehsal planı: sifariş, kəsim xəritəsi, əməliyyatlar (PDF)">Plan</button>
          <button type="button" data-act="drawings" data-ico="ti-ruler-2" title="İşçi çertyojları: ümumi görünüş, anker planı, hər marka (PDF)">Çertyoj</button>
          <button type="button" data-act="dstv" data-ico="ti-cpu" title="CNC dəzgahları üçün DSTV faylları (NC1, zip)">DSTV</button>
          <button type="button" data-act="sdnf" data-ico="ti-file-export" title="Tekla, Advance Steel, SDS2 üçün SDNF 3.0">SDNF</button>
          <button type="button" data-act="bim" data-ico="ti-building-skyscraper" title="Polad karkası Dravo BIM layihəsinə göndər">BIM-ə göndər</button>
        </div></details>
      <p class="dv-mt-caveat" data-caveat></p>
    </div>
    <footer class="dv-mt-foot">
      <div class="dv-mt-sum" data-sum></div>
      <div class="dv-mt-notes" data-notes></div>
      <div class="dv-mt-acts">
        <button type="button" class="dv-mt-primary" data-act="build" data-ico="ti-hammer"><span data-build></span></button>
        <button type="button" data-act="pdf" data-ico="ti-file-type-pdf" title="Kəsim siyahısı (PDF)">PDF</button>
        <button type="button" data-act="csv" data-ico="ti-file-spreadsheet" title="Kəsim siyahısı (CSV)">CSV</button>
      </div>
    </footer>`;
  for (const el of panel.querySelectorAll('[data-ico]')) el.prepend(iconEl(el.dataset.ico));
  document.body.appendChild(panel);
  api.onStop(() => panel.remove());
  const $ = (s) => panel.querySelector(s);
  const profBox = $('[data-profiles]');
  profBox.innerHTML = Object.entries(ROLES).map(([role, label]) => `<label class="dv-mt-f"><span>${label}</span><select data-role="${role}"><option value="auto"></option>${
    profileNames(...FAMILIES[role]).map((n) => `<option>${n}</option>`).join('')}</select></label>`).join('');

  const fill = (notes = []) => {
    for (const b of panel.querySelectorAll('[data-kind]')) { const on = b.dataset.kind === spec.kind; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on)); }
    for (const f of panel.querySelectorAll('[data-of]')) f.hidden = !FIELDS[spec.kind].includes(f.dataset.of) || !applies(spec, f.dataset.of);   // each kind its own numbers, and only those in use
    for (const k of FIELDS[spec.kind]) {
      if (k === 'door') {
        $('[data-k="doorWidth"]').value = spec.door?.width || 0;
        $('[data-k="doorHeight"]').value = spec.door?.height || Math.min(8, spec.eave - 1);
        continue;
      }
      const el = $(`[data-k="${k}"]`), range = el.type === 'number' && limits(spec.kind, k);
      if (range) [el.min, el.max] = range;
      el.value = String(spec[k]);
    }
    for (const sel of profBox.querySelectorAll('select')) {
      const role = sel.dataset.role;
      sel.options[0].textContent = `Avto · ${spec.auto[role] || '—'}`;
      sel.value = spec.custom?.[role] || 'auto';
      sel.closest('label').hidden = !spec.auto[role];
    }
    $('[data-caveat]').textContent = [CAVEAT, advice(spec)].filter(Boolean).join(' ');
    paint(notes);
  };
  const shop = () => ({ crew: 6, price: 0, ...(api.project.get()?.shop || {}) });
  const paintShop = () => {
    const box = $('.dv-mt-shop');
    if (!box.open) return;
    const o = shop(), w = workshopPlan(hall, o);
    for (const el of box.querySelectorAll('[data-shop]')) if (el !== document.activeElement) el.value = o[el.dataset.shop];
    $('[data-shopsum]').innerHTML = `<b>${w.hours} adam-saat · ${w.days} iş günü</b><span>Sifariş ${t1(w.orderKg)}</span><span>${w.plan.marks} marka</span><span>${n0(w.holes)} deşik</span><span>Boya ${n0(w.plan.paint)} m²</span>${w.cost ? `<span>Material ${n0(w.cost)}</span>` : ''}`;
  };
  $('.dv-mt-shop').addEventListener('toggle', paintShop);
  $('.dv-mt-shop').addEventListener('input', (e) => {
    const k = e.target.dataset?.shop;
    if (!k) return;
    e.stopPropagation();
    const v = Number(e.target.value);
    api.project.update((p) => ({ ...(p || {}), shop: { ...shop(), [k]: k === 'crew' ? Math.max(1, Math.round(v) || 1) : Math.max(0, v || 0) } }));
    paintShop();
  });
  const paint = (notes = []) => {
    paintShop();
    const s = hall.summary;
    $('[data-sum]').innerHTML = `<b>${s.title}</b><span>${s.kind === 'tower' ? `${s.panels} panel` : `${n0(s.floorArea)} m²`}</span><span>${t1(s.mass)}</span><span>${ratio(s)}</span><span>${s.members} element</span>${s.cladArea ? `<span>Örtük ${n0(s.cladArea)} m²</span>` : ''}${s.openings ? `<span>${s.openings} açılış</span>` : ''}${s.bolts ? `<span>${n0(s.bolts)} bolt və anker</span>` : ''}`;
    $('[data-notes]').textContent = notes.join(' · ');
    $('[data-build]').textContent = built() ? 'Modeldəkini yenilə' : 'Modelə qur';
  };
  /** The panel's numbers → the spec (what the person chose themselves kept apart from the automatic choice). */
  const read = () => {
    const v = (k) => { const x = $(`[data-k="${k}"]`).value; return x === '' ? undefined : Number(x); };
    const custom = {};
    for (const sel of profBox.querySelectorAll('select')) if (sel.value !== 'auto') custom[sel.dataset.role] = sel.value;
    const out = { kind: spec.kind, profiles: custom };
    for (const k of FIELDS[spec.kind]) {
      if (k === 'door') out.door = v('doorWidth') > 0 ? { width: v('doorWidth'), height: v('doorHeight') } : null;
      else out[k] = $(`[data-k="${k}"]`).type === 'number' ? v(k) : $(`[data-k="${k}"]`).value;
    }
    return out;
  };
  /** A new spec: normalised, the hall worked out again, the panel and the file told. */
  const setSpec = (input, { refill = true } = {}) => {
    const notes = take(input);
    api.project.update((p) => ({ ...(p || {}), spec: { ...input, kind: spec.kind } }));
    if (refill) fill(notes); else paint(notes);
    return notes;
  };
  panel.addEventListener('change', (e) => { if (e.target.matches('[data-k], [data-role]')) setSpec(read(), { refill: true }); });
  panel.addEventListener('input', (e) => { if (e.target.matches('input[data-k]')) setSpec(read(), { refill: false }); });
  panel.addEventListener('click', (e) => {
    const k = e.target.closest('[data-kind]');
    if (k) { setSpec({ ...PRESETS[k.dataset.kind] }); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'close') open(false);
    else if (a === 'build') run(() => build());
    else if (a === 'pdf') run(() => dravo.report.save('metal-cutlist', { as: 'pdf' }));
    else if (a === 'csv') run(() => saveCsv());
    else if (a === 'plan') run(() => dravo.report.save('metal-workshop', { as: 'pdf' }));
    else if (FILES[a]) run(() => saveFile(a));
    else if (a === 'bim') run(() => toBim());
  });
  const run = async (fn) => { try { await fn(); } catch (err) { api.notify(String(err?.message || err), { kind: 'error' }); } };

  // ---- the hall in the model ----
  async function build() {
    const name = `${METAL_NAME} · ${hall.summary.title}`;
    const old = built();
    const wait = api.busy(`${METAL_NAME}: ${hall.summary.title} qurulur…`);
    try {
      const x = await dravo.scene.insertGlb(hallGlb(hall, name), {
        name, tag: METAL_TAG, editable: false, replace: isMetal, paints: GLASS_PAINT,
        matrix: old ? () => old.m.slice() : (m, made, bb) => translation([bb ? bb.max[0] + 2 : 0, 0, 0]),
      });
      api.project.update((p) => ({ ...(p || {}), built: { title: hall.summary.title, mass: hall.summary.mass, members: hall.summary.members } }));
      paint();
      api.notify(`${hall.summary.title}: ${hall.summary.members} element, ${t1(hall.summary.mass)} polad.`, { kind: 'ok' });
      return { ok: true, iid: x.iid, ...hall.summary, notes: hall.notes };
    } finally { wait.done(); }
  }
  const cutTable = () => cutListReport(hall).sections[1].table;
  const saveCsv = () => dravo.report.download(tableCsv(cutTable()), `Kəsim siyahısı - ${hall.summary.title}.csv`, 'text/csv');

  // ---- the workshop's files ----
  const fileName = (what, ext) => `${what} - ${hall.summary.title}.${ext}`;
  const FILES = {
    drawings: async () => ({ data: await dravo.report.sheets(shopDrawings(hall), { title: `İşçi çertyojları · ${hall.summary.title}` }), name: fileName('İşçi çertyojları', 'pdf'), type: 'application/pdf' }),
    dstv: async () => { const { files, skipped } = dstvFiles(hall); return { data: await dravo.report.zip(files), name: fileName('DSTV', 'zip'), type: 'application/zip', count: files.length, skipped }; },
    sdnf: async () => ({ data: sdnf(hall), name: fileName('SDNF', 'sdnf'), type: 'text/plain' }),
  };
  async function saveFile(kind) {
    const f = await FILES[kind]();
    await dravo.report.download(f.data, f.name, f.type);
    if (f.skipped?.length) api.notify(`${f.count} fayl. Əyilmiş hissələr DSTV-yə daxil deyil: ${f.skipped.join(', ')}`, { kind: 'info' });
    return { file: f.name, ...(f.count ? { count: f.count, skipped: f.skipped } : {}) };
  }
  /** The steel into the open Dravo BIM project as its own columns, beams, members and plates; sent again, it replaces itself there. */
  async function toBim() {
    const wait = api.busy(`${METAL_NAME}: Dravo BIM-ə göndərilir…`);
    try {
      const res = await fetch('/api/bim/dravo/steel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: METAL_NAME, sdnf: sdnf(hall, { structure: METAL_NAME }),
        members: hall.members.map((m, i) => (m.path ? 0 : i + 1)).filter(Boolean), plates: hall.plates.filter((p) => p.poly).length }) });
      const r = await res.json().catch(() => null);
      if (res.status === 404 && !r?.ok) throw new Error(r?.error === 'not found' ? 'Dravo BIM serveri köhnə versiyada işləyir: onu yenidən başladın' : 'Dravo BIM addonu yoxdur');
      if (!r?.ok) throw new Error(r?.error || `Dravo BIM cavab vermədi (${res.status})`);
      const q = r.report || {}, members = (q.made || 0) + (q.updated || 0) + (q.remade || 0), bent = hall.members.filter((m) => m.path).length;
      api.notify(`Dravo BIM: ${members} element, ${q.plates || 0} lövhə${r.removed ? `, köhnədən ${r.removed} silindi` : ''}.${bent ? ` Əyilmiş ${bent} hissə göndərilmir.` : ''}`, { kind: 'ok' });
      return { members, plates: q.plates || 0, holes: q.holes || 0, removed: r.removed || 0, bentLeftOut: bent, unknownProfiles: q.unknownProfiles || [] };
    } finally { wait.done(); }
  }

  function open(on = true) {
    panel.hidden = !on;
    btn.classList.toggle('is-on', on);
    if (on) fill();
  }

  // ---- in Dravo: the addon, the button with the views, the report, the exporter, Dravo AI ----
  const V = api.use('viewbar') ?? null;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sg-bvs-btn sg-bvs-bim';
  btn.dataset.addon = 'metal';
  btn.title = 'Dravo Metal: anbar, angar, sex, barnhouse, A-frame, konteyner ev, qüllə — polad karkas, örtük, kəsim siyahısı';
  btn.append(iconEl('metal'), Object.assign(document.createElement('span'), { textContent: 'Metal' }));
  btn.addEventListener('click', () => open(panel.hidden));
  if (V) api.onStop(V.add(btn, { order: 92 }));
  api.onStop(dravo.panels.register({ id: 'metal', label: 'Metal', icon: 'metal', addon: 'metal', el: panel, open: () => open(true), close: () => open(false) }));

  api.addon({
    id: 'metal', title: METAL_NAME, icon: 'metal', version: '1.5.0', workModes: ['bim'],
    description: 'Polad karkas: anbar, angar, sex, barnhouse, A-frame, konteyner ev, qüllə — profillər, örtük, qapı və pəncərələr, kəsim siyahısı, çəki. Öz mühərriki ilə, Dravo səhnəsində.',
    commands: [
      { id: 'open', label: 'Aç', icon: 'metal', title: 'Dravo Metal panelini aç', run: () => open(true) },
      { id: 'build', label: 'Modelə qur', icon: 'ti-hammer', title: 'Karkası modelə qur (və ya yenilə)', run: () => build() },
      { id: 'cutlist', label: 'Kəsim siyahısı', icon: 'ti-list-details', title: 'Kəsim siyahısı (PDF)', run: () => dravo.report.save('metal-cutlist', { as: 'pdf' }) },
      { id: 'workshop', label: 'İstehsal planı', icon: 'ti-clipboard-list', title: 'Sifariş, kəsim xəritəsi, əməliyyatlar (PDF)', run: () => dravo.report.save('metal-workshop', { as: 'pdf' }) },
      { id: 'drawings', label: 'İşçi çertyojları', icon: 'ti-ruler-2', title: 'Ümumi görünüş, anker planı, hər marka (PDF)', run: () => saveFile('drawings') },
    ],
  });
  api.onStop(dravo.report.register({ id: 'metal-cutlist', title: 'Kəsim siyahısı (Dravo Metal)', addon: 'metal', icon: 'ti-list-details', build: () => cutListReport(hall) }));
  api.onStop(dravo.io.exporter({ id: 'metal-cutlist-csv', label: 'Kəsim siyahısı (CSV, Dravo Metal)', ext: 'csv', addon: 'metal', icon: 'ti-file-spreadsheet', run: () => saveCsv() }));
  api.onStop(dravo.report.register({ id: 'metal-workshop', title: 'İstehsal planı (Dravo Metal)', addon: 'metal', icon: 'ti-clipboard-list', build: () => workshopReport(hall, shop()) }));
  for (const [id, label, ext, icon] of [['drawings', 'İşçi çertyojları', 'pdf', 'ti-ruler-2'], ['dstv', 'DSTV NC1 faylları', 'zip', 'ti-cpu'], ['sdnf', 'SDNF 3.0', 'sdnf', 'ti-file-export']]) {
    api.onStop(dravo.io.exporter({ id: `metal-${id}`, label: `${label} (Dravo Metal)`, ext, addon: 'metal', icon, run: () => FILES[id]() }));
  }
  api.listen(window, 'keydown', (e) => { if (e.key === 'Escape' && !panel.hidden && panel.contains(document.activeElement)) open(false); });
  api.onStop(api.bus.on('project.fresh', () => { take(api.project.get()?.spec || PRESETS.warehouse); if (!panel.hidden) fill(); }));

  const face = {
    open,
    state: () => ({ open: !panel.hidden, spec: { ...spec, auto: undefined }, summary: hall.summary, notes: hall.notes, inModel: !!built(), caveat: [CAVEAT, advice(spec)].filter(Boolean).join(' ') }),
    set: (input) => { const notes = [...foreign(input), ...setSpec(onTop(input))]; return { notes, summary: hall.summary, profiles: spec.profiles }; },
    build: async (input) => { const notes = input && Object.keys(input).length ? [...foreign(input), ...setSpec(onTop(input))] : []; const r = await build(); return { ...r, notes: [...new Set([...notes, ...(r.notes || [])])] }; },
    cutList: () => { const c = cutList(hall); return { title: hall.summary.title, kg: c.kg, rows: c.rows.map(({ ids, ...r }) => r), profiles: c.profiles, plates: c.plates, sheets: c.sheets, bolts: c.bolts, hardware: c.hardware, cladding: c.clad, caveat: [CAVEAT, advice(spec)].filter(Boolean).join(' ') }; },
    workshop: (o = {}) => {
      const given = Object.fromEntries(Object.entries(o).filter(([k, v]) => ['crew', 'price'].includes(k) && Number(v) > 0).map(([k, v]) => [k, Number(v)]));
      if (Object.keys(given).length) { api.project.update((p) => ({ ...(p || {}), shop: { ...shop(), ...given } })); paintShop(); }
      const w = workshopPlan(hall, shop());
      return { title: hall.summary.title, hours: w.hours, days: w.days, crew: w.crew, orderKg: w.orderKg, materialCost: w.cost, pricePerKg: w.price || null, operations: w.ops, paintM2: w.plan.paint, holes: w.holes,
        order: w.plan.profiles.map((p) => ({ profile: p.profile, stockMm: p.stock, bars: p.stock ? p.bars.length : p.pieces, metres: p.metres, wastePercent: p.waste, kg: p.kg })), plates: w.plan.plates, tooLong: w.plan.long,
        marks: partsOf(hall).members.map((p) => ({ mark: p.mark, element: ROLES[p.role], profile: p.profile, lengthMm: p.length, count: p.count, holes: p.holes.length })), note: 'The hours come from assumed norms of a small shop.' };
    },
    saveFile: (kind) => (kind === 'plan' ? dravo.report.save('metal-workshop', { as: 'pdf' }).then(() => ({ file: 'İstehsal planı (PDF)' })) : saveFile(kind)),
    toBim,
    saveCutList: (as = 'pdf') => (as === 'csv' ? saveCsv() : dravo.report.save('metal-cutlist', { as })),
  };
  /** The spec as the person last set it (their own profiles, not the automatic ones), for a change on top of it. */
  function readSpec() { return { kind: spec.kind, ...Object.fromEntries(FIELDS[spec.kind].map((k) => [k, spec[k]])), profiles: { ...spec.custom } }; }
  /** What was given but means nothing for the kind (a container's span): said, not dropped in silence. */
  function foreign(input = {}) {
    const kind = KINDS[input.kind] ? input.kind : spec.kind, all = new Set(Object.values(FIELDS).flat());
    const next = normalize(onTop(input)).spec;
    return Object.keys(input).filter((k) => all.has(k) && input[k] != null).flatMap((k) => (!FIELDS[kind].includes(k) ? [`${k}: ${KINDS[kind]} növündə yoxdur, nəzərə alınmadı`]
      : input[k] && !applies(next, k) ? [`${k}: ${next.cladding === 'none' ? 'örtük seçilməyib (cladding)' : k === 'panelT' ? 'yalnız sendviç paneldə' : 'pəncərə yoxdur (windows 0)'}, nəzərə alınmadı`] : []));
  }
  /** A change on top of the spec; a new kind starts from that kind's preset (a hangar's height and door, not the warehouse's). */
  function onTop(input = {}) {
    const base = PRESETS[input.kind] && input.kind !== spec.kind ? { ...PRESETS[input.kind], profiles: {} } : readSpec();
    return { ...base, ...input, profiles: { ...base.profiles, ...(input.profiles || {}) } };
  }
  registerMetalAi(api, face);
  fill();
  return face;
}

if (typeof document !== 'undefined') dravo.feature({ id: 'metal', requires: ['core', 'viewbar'], activate: (api) => api.provide(activateMetal(api)) });
