/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo-shell.js — the feature 'shell': how the page around the features is laid out.
 *   - The header keeps what is app-wide (start page, problems, help, settings, full screen, language, theme, panels);
 *     the app's other tool buttons (calculation sheets, design reasons, lessons, assistant activity, field packs,
 *     engines, drawing properties) move into one "Daha çox" menu in the header. They are the same buttons, moved: the
 *     core still finds, hides and badges them.
 *   - Settings › Dravo: the AI (key there or not, model, limits), Dravo BIM (engine up, starts by itself), Realistik
 *     (material and sky folders, WebGPU), the project's country and references, what works offline. Read from
 *     GET /api/dravo/status each time the dialog opens; never a key.
 *   - Below 1280 px the side panels fold by themselves (and open again when the window is wide again, unless the user
 *     changed them meanwhile).
 *   - A size check: when the model suddenly spans kilometres (a rectangle typed 60004000 instead of 6000;4000), a warning.
 */
import { dravo } from './dravo/kernel.js';

/** The header buttons that go into the menu (the core's own classes). */
const MORE = ['app-bar-calc', 'app-bar-reasons', 'app-bar-lessons', 'app-bar-suggest', 'app-bar-activity', 'app-bar-ask', 'app-bar-fields', 'app-bar-engines', 'app-bar-docinfo'];

/** The one AI moves between Dravo's views itself (the same views the switch shows). */
export const VIEW_TOOL = {
  name: 'dravo_view',
  description: "Switch Dravo's view. Ids: model (the 3D model), render (Realistik, photo-real), sketch and cad (Dravo CAD: plans, facades, sections, sheets) while there is a BIM building, factory and kitchen (the separate Factory and Kitchen studios with their orders, when they are listed); Dravo Factory and Dravo Kitchen themselves work in the model view. renderstudio (Dravo Render's separate studio, when it is listed); Dravo Render itself works in the render view. sculpt (the Mesh Editor studio, when it is listed); Dravo Sculpt itself works in the model view. Returns the view now on screen and the views there are.",
  input_schema: { type: 'object', properties: { view: { type: 'string', description: 'The view id.' }, sub: { type: 'string', description: 'For cad: plan, facade, section, karkas, interior, 3d or sheets.' } }, required: ['view'] },
};

function activateShell(api) {
  api.onStop(api.ai.tools.register({
    ...VIEW_TOOL,
    group: 'read',
    label: () => 'Görünüş',
    run: async ({ view, sub } = {}) => {
      const ids = api.views.list().map((v) => v.id);
      if (!ids.includes(view)) return { ok: false, error: `No view "${view}" now. Views: ${ids.join(', ')}`, views: ids };
      await api.views.set(view, sub ? { sub } : {});
      return { ok: true, view: api.views.current(), views: ids };
    },
  }));
  const header = document.querySelector('header.app-bar');
  if (header) headerMenu(api, header);
  const dlg = document.querySelector('dialog[data-app-settings]');
  const pane = dlg?.querySelector('[data-settings-pane="app"]');
  if (dlg && pane) dravoSettings(api, dlg, pane);
  foldPanels(api);
  sizeCheck(api);
}

// ---- small screens: the side panels fold by themselves ----
export const NARROW = '(max-width: 1279.98px)';
function foldPanels(api) {
  if (typeof matchMedia !== 'function') return;
  const mq = matchMedia(NARROW);
  const folded = new Set();   // what this folded (so only that opens again)
  const btnOf = (side) => document.querySelector(`.sg-quick-controls [data-dv-panel="${side}"]`);
  const hidden = (side) => document.body.classList.contains(`sg-hide-${side}`);
  function apply() {
    for (const side of ['left', 'right']) {
      const b = btnOf(side);
      if (!b) continue;
      if (mq.matches && !hidden(side)) { b.click(); folded.add(side); }
      else if (!mq.matches && folded.has(side)) { if (hidden(side)) b.click(); folded.delete(side); }
    }
  }
  // a panel the user opens or closes by hand while narrow is theirs from then on
  api.listen(document, 'click', (e) => { const b = e.target.closest?.('[data-dv-panel]'); if (b && e.isTrusted) folded.delete(b.dataset.dvPanel); }, true);
  api.listen(mq, 'change', apply);
  apply();
}

// ---- a model that suddenly spans kilometres: most likely a size typed without its separator ----
export const SIZE_LIMIT_M = 5000;
export function extentOf(bb) {
  if (!bb?.min || !bb?.max) return 0;
  return Math.max(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]);
}
export const fmtLength = (m) => (m >= 1000 ? `${(m / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} km` : `${Math.round(m).toLocaleString()} m`);
function sizeCheck(api) {
  const extent = () => { try { return extentOf(api.mc.model.bbox()); } catch { return 0; } };
  let before = extent(), timer = 0;
  const check = () => {
    timer = 0;
    const now = extent();
    if (now > SIZE_LIMIT_M && before <= SIZE_LIMIT_M) {
      api.notify(`Model birdən ${fmtLength(now)} ölçüsünə çatdı. Ölçünü yazarkən ayırıcı unudulubmu (məsələn 6000;4000 əvəzinə 60004000)? Geri qaytarmaq: Ctrl+Z.`, { kind: 'warn', ms: 12000 });
    }
    before = now;
  };
  api.onStop(api.bus.on('model.changed', () => { clearTimeout(timer); timer = setTimeout(check, 250); }));
  api.onStop(api.bus.on('project.fresh', () => { clearTimeout(timer); before = extent(); }));   // a big file opened is not a mistake
  api.onStop(() => clearTimeout(timer));
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const row = (ok, text, hint = '') => `<li class="dv-set-row ${ok === true ? 'is-ok' : ok === false ? 'is-bad' : ''}"><i class="ti ${ok === true ? 'ti-circle-check' : ok === false ? 'ti-alert-triangle' : 'ti-info-circle'}" aria-hidden="true"></i><span>${text}${hint ? `<small>${hint}</small>` : ''}</span></li>`;

function dravoSettings(api, dlg, pane) {
  const SECS = [
    ['ai', 'Dravo AI'],
    ['bim', 'Dravo BIM'],
    ['factory', 'Dravo Factory və Kitchen'],
    ['realistic', 'Realistik'],
    ['project', 'Layihə: ölkə və normativlər'],
    ['offline', 'Oflayn iş'],
  ];
  const sets = SECS.map(([id, title], i) => {
    const fs = document.createElement('fieldset');
    fs.className = 'shell-set dv-set';
    fs.dataset.secGroup = 'dravo';
    if (i === 0) fs.dataset.secGroupLabel = 'Dravo';
    fs.dataset.dvSet = id;
    fs.innerHTML = `<legend>${title}</legend><ul class="dv-set-list" data-dv-list><li class="dv-set-row"><span>Yoxlanılır…</span></li></ul>`;
    return fs;
  });
  pane.prepend(...sets);
  api.onStop(() => sets.forEach((s) => s.remove()));
  const list = (id) => sets.find((s) => s.dataset.dvSet === id).querySelector('[data-dv-list]');
  const actions = (id, html) => {
    const fs = sets.find((s) => s.dataset.dvSet === id);
    let bar = fs.querySelector('.dv-set-acts');
    if (!bar) { bar = document.createElement('div'); bar.className = 'dv-set-acts'; fs.append(bar); }
    bar.innerHTML = html;
  };

  async function paint() {
    const own = !!api.use('factory');   // Dravo Factory's package: in the model's own scene
    let st = null;
    try { const r = await fetch('/api/dravo/status', { cache: 'no-store' }); st = r.ok ? await r.json() : null; } catch {}
    if (!st) { for (const [id] of SECS) list(id).innerHTML = row(false, 'Server vəziyyəti oxunmadı', 'Dravo serveri işləyirmi? (node devshell/serve.mjs)'); return; }
    const a = st.ai;
    list('ai').innerHTML = [
      row(a.key, a.key ? `Claude API açarı var (${a.keyFrom === 'env' ? 'ANTHROPIC_API_KEY' : 'açar faylı'})` : 'Claude API açarı yoxdur',
        a.key ? 'Açar yalnız serverdədir: səhifəyə və fayllara heç vaxt düşmür.' : a.keyFrom === 'file-missing' ? '.env-dəki DRAVO_API_KEY_FILE yolunda fayl yoxdur: yolu düzəldib serveri yenidən başladın.' : '.env-də ANTHROPIC_API_KEY və ya DRAVO_API_KEY_FILE verin və serveri yenidən başladın.'),
      row(null, `Model: <b>${esc(a.model)}</b> · cavab limiti ${Number(a.maxTokens).toLocaleString()} token · ${Math.round(a.timeoutMs / 1000)} s gözləmə, ${a.retries} təkrar`, 'Dəyişmək üçün .env: DRAVO_AI_MODEL, DRAVO_AI_MAX_TOKENS, DRAVO_AI_TIMEOUT_MS.'),
      row(a.fallbacks, a.fallbacks ? 'İmtina olanda ehtiyat model işə düşür (server tərəfi)' : 'Ehtiyat model söndürülüb (DRAVO_AI_FALLBACKS=0)'),
      row(!a.lan, a.lan ? 'AI şəbəkədəki başqa kompüterlərə də açıqdır (DRAVO_AI_ALLOW_LAN=1)' : 'AI yalnız bu kompüterdən istifadə olunur'),
    ].join('');
    const b = st.bim;
    list('bim').innerHTML = [
      row(b.up ? true : b.autostart ? null : false, b.up ? 'Dravo BIM mühərriki işləyir' : b.autostart ? 'Dravo BIM dayanıb: ilk sorğuda özü başlayacaq (≈10 s)' : 'Dravo BIM qovluğu təyin edilməyib',
        b.autostart ? '' : '.env-də DRAVO_BIM_DIR verin və serveri yenidən başladın.'),
      row(null, `Ünvan: ${esc(b.url)} · çertyojlar Dravo CAD-da, model 3D səhnədə`),
    ].join('');
    const f = st.factory || {}, e = st.factoryEngine;
    const FWHY = { 'not-set': '.env-də DRAVO_FACTORY_DIR (3DGEN-Factory qovluğu) verin və serveri yenidən başladın.', 'not-a-studio': 'Həmin qovluqda 3DGEN-Factory tapılmadı.', 'no-node-modules': 'Həmin qovluqda bir dəfə "npm install" işlədin.' };
    list('factory').innerHTML = [
      row(!f.set || f.missing ? false : own || f.up ? true : null,
        !f.set ? 'Dravo Factory qoşulmayıb' : f.missing ? 'Dravo Factory başlaya bilmir' : own ? (e?.built ? 'Dravo Factory hazırdır: modelin öz səhnəsində işləyir' : 'Dravo Factory hazırdır: panel ilk dəfə açılanda mühərriki yığılacaq (bir neçə saniyə)') : f.up ? 'Dravo Factory işləyir' : 'Dravo Factory dayanıb: Factory və ya Kitchen açılanda özü başlayacaq',
        FWHY[f.missing] || ''),
      row(null, `Qapı, pəncərə, fasad, pilləkən, mebel və mətbəx: istehsal siyahısı, çertyoj və qiymət. ${own ? 'Sağdakı Factory panelində; sifariş kitabı ayrı studiyadadır (Addon menyusu).' : 'Görünüş açarında Factory və Kitchen.'}`),
    ].join('');
    const r = st.realistic;
    const gpu = typeof navigator !== 'undefined' && !!navigator.gpu;
    list('realistic').innerHTML = [
      row(r.pbrSet && r.pbr ? true : false, r.pbrSet ? `PBR materiallar: ${r.pbr ?? 0}` : 'PBR material qovluğu təyin edilməyib', r.pbrSet ? '' : '.env: DRAVO_PBR_DIR'),
      row(r.hdriSet && r.hdri ? true : false, r.hdriSet ? `HDRI səmalar: ${r.hdri ?? 0}` : 'HDRI səma qovluğu təyin edilməyib', r.hdriSet ? '' : '.env: DRAVO_HDRI_DIR'),
      row(gpu, gpu ? 'Bu brauzerdə WebGPU var: ray tracing işləyir' : 'Bu brauzerdə WebGPU yoxdur: Realistik WebGL PBR ilə işləyir'),
    ].join('');
    const W = api.use('welcome'), P = W?.project?.() || {}, refs = api.use('references')?.list?.() || [];
    list('project').innerHTML = [
      row(null, `Ölkə: <b>${esc(P.countryName || '—')}</b> · standart: ${esc(P.standard || '—')} · valyuta: ${esc(P.currency || '—')} · ${P.measure === 'imperial' ? 'imperial' : 'metrik'}`),
      row(refs.length ? true : null, refs.length ? `Layihəyə bağlı ${refs.length} fayl: ${refs.map((x) => esc(x.name)).join(', ')}` : 'Qiymət siyahısı və ya normativ yüklənməyib', 'Smeta və Dravo memarı bu fayllara əsaslanır.'),
    ].join('');
    actions('project', '<button type="button" class="btn btn-sm btn-outline-secondary" data-dv-go="setup">Ölkə və vahidi dəyiş</button> <button type="button" class="btn btn-sm btn-outline-secondary" data-dv-go="refs">Fayl yüklə</button>');
    const o = st.offline;
    list('offline').innerHTML = [
      row(o.ui, o.ui ? 'İkonlar və şrift tətbiqin özündən gəlir (CDN yoxdur)' : 'İkon/şrift faylları yoxdur', o.ui ? '' : 'node devshell/fetch-dravo-rt.mjs'),
      row(o.rt, o.rt ? 'Realistik kitabxanaları yerlidir' : 'Realistik kitabxanaları yoxdur', o.rt ? '' : 'node devshell/fetch-dravo-rt.mjs'),
      row(null, 'İnternet yalnız Claude AI üçün lazımdır'),
    ].join('');
  }
  api.listen(dlg, 'click', (e) => {
    const g = e.target.closest?.('[data-dv-go]');
    if (!g) return;
    dlg.close();
    const W = api.use('welcome');
    W?.open();
    setTimeout(() => W?.goto?.(g.dataset.dvGo), 50);
  });
  const mo = new MutationObserver(() => { if (dlg.open) paint(); });
  mo.observe(dlg, { attributes: true, attributeFilter: ['open'] });
  api.onStop(() => mo.disconnect());
  if (dlg.open) paint();
}

function headerMenu(api, header) {
  const wrap = document.createElement('div');
  wrap.className = 'dv-more';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'sg-chip-btn dv-more-btn';
  toggle.title = 'Daha çox: hesablama vərəqləri, dizayn səbəbləri, dərslər, mühərriklər, sahə paketləri…';
  toggle.setAttribute('aria-label', 'Daha çox alət');
  toggle.setAttribute('aria-haspopup', 'menu');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.innerHTML = '<i class="ti ti-dots" aria-hidden="true"></i>';
  const menu = document.createElement('div');
  menu.className = 'dv-more-menu';
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  wrap.append(toggle, menu);

  // each button moves in with a label from its own title (the part before the colon); its place is kept to put it back
  const moved = [];
  for (const cls of MORE) {
    const b = header.querySelector(`:scope > .${cls}`);
    if (!b) continue;
    const mark = document.createComment(`dravo: ${cls}`);
    b.before(mark);
    const label = document.createElement('span');
    label.className = 'dv-more-label';
    const name = () => { label.textContent = String(b.title || b.getAttribute('aria-label') || cls).split(/[:(]/)[0].trim(); };
    name();
    const mo = new MutationObserver(name);
    mo.observe(b, { attributes: true, attributeFilter: ['title', 'aria-label'] });
    b.append(label);
    b.setAttribute('role', 'menuitem');
    menu.append(b);
    moved.push({ b, mark, label, mo });
  }
  if (!moved.length) return;
  const empty = () => moved.every(({ b }) => b.hidden || getComputedStyle(b).display === 'none');

  const setOpen = (open) => {
    menu.hidden = !open;
    toggle.classList.toggle('is-on', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (!open) return;
    const r = toggle.getBoundingClientRect();
    menu.style.top = `${Math.round(r.bottom + 6)}px`;
    menu.style.right = `${Math.max(8, Math.round(innerWidth - r.right))}px`;
  };
  toggle.addEventListener('click', (e) => { e.stopPropagation(); setOpen(menu.hidden); });
  menu.addEventListener('click', () => setTimeout(() => setOpen(false), 0));   // the item does its own thing first
  api.listen(document, 'pointerdown', (e) => { if (!menu.hidden && !wrap.contains(e.target)) setOpen(false); });
  api.listen(document, 'keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { setOpen(false); toggle.focus(); } });
  api.listen(window, 'resize', () => setOpen(false));
  const paint = () => { toggle.hidden = empty(); };
  const watch = new MutationObserver(paint);
  for (const { b } of moved) watch.observe(b, { attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
  paint();

  api.onStop(api.slots.header.add(wrap, 15));
  api.onStop(() => {
    watch.disconnect();
    for (const { b, mark, label, mo } of moved) { mo.disconnect(); label.remove(); b.removeAttribute('role'); mark.replaceWith(b); }
  });
}

if (typeof document !== 'undefined') dravo.feature({ id: 'shell', activate: activateShell });
