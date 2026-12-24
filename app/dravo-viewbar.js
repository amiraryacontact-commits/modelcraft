/**
 * Dravo's view switch (feature 'viewbar'): one bar over the viewport for every view of every add-on.
 *
 * The bar is the shared core's, not an add-on's: it shows the kernel's views (dravo.views) that carry an icon, in their
 * order, and only those of add-ons that are on and in the work mode. The add-ons bring their own views:
 *   Model            this feature (the base: always there)
 *   Eskiz · CAD      Dravo BIM and Dravo CAD (the package dravo/addons/bim), while there is a building
 *   Realistik        dravo-realistic.js
 *   Factory, Kitchen, Render, Sculpt   dravo-factory.js
 * A view enters and leaves itself (its enter / leave): the bar only asks the kernel to switch.
 *
 * What it offers (api.use('viewbar')):
 *   add(el, { order })   another control in the bar after the views (Dravo BIM's button, its "sketch changed" chip) → off()
 *   mark(id, on)          a dot on a view's button (Eskiz changed, CAD edits not in the model yet)
 *   place()               lay the bar out again (a bar over it came or went)
 */
import { dravo } from './dravo/kernel.js';
import { iconEl } from './dravo-core.js';

function activateViewbar(api) {
  const bar = document.createElement('div');
  bar.className = 'sg-bvs';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Görünüş');
  bar.hidden = true;
  document.body.append(bar);
  api.onStop(() => bar.remove());

  // the base view: the model itself (what the other views leave back to)
  api.views.register({ id: 'model', label: 'Model', icon: 'bim-view-model', title: 'Model: 3D modelləmə görünüşü', order: 20 });
  if (!api.views.current()) api.views.set('model', { already: true }).catch(() => {});

  const marks = new Set();
  const extras = [];   // [{ el, order }]

  function button(v) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sg-bvs-btn' + (v.owner && v.owner !== 'viewbar' && v.addon ? ' sg-bvs-ext' : '');
    b.dataset.view = v.id;
    if (v.addon) b.dataset.addon = Array.isArray(v.addon) ? v.addon.join(' ') : v.addon;
    b.title = v.title || v.label;
    b.setAttribute('aria-label', v.label);
    const span = document.createElement('span');
    span.textContent = v.label;
    const dot = document.createElement('i');
    dot.className = 'sg-bvs-dot';
    b.append(iconEl(v.icon || 'ti-app-window'), span, dot);
    return b;
  }

  /** The bar again: the views there are now (their add-ons on), then the other controls. */
  function paint() {
    const cur = api.views.current();
    const list = api.views.list().filter((v) => v.icon || v.id === cur);   // a view without an icon is off the bar, except while it is the one open
    const have = [...bar.querySelectorAll('[data-view]')].map((b) => b.dataset.view).join();
    if (have !== list.map((v) => v.id).join()) {
      bar.querySelectorAll('[data-view]').forEach((b) => b.remove());
      bar.prepend(...list.map(button));
    }
    for (const b of bar.querySelectorAll('[data-view]')) {
      const on = b.dataset.view === cur;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
      b.querySelector('.sg-bvs-dot').hidden = !marks.has(b.dataset.view);
    }
    for (const x of extras.sort((a, b) => a.order - b.order)) bar.append(x.el);
    // one view and nothing else: no switch to show
    bar.hidden = list.length < 2 && !extras.some((x) => !x.el.hidden);
    place();
  }

  /** Over the viewport's top, under a bar that sits there (the realistic view's). */
  function place() {
    const top = document.querySelector('.mc-tools')?.getBoundingClientRect().bottom || 0;
    const hb = api.use('realistic')?.hudBox?.() || null;
    bar.style.top = `${Math.round(hb && hb.height ? hb.bottom + 8 : top + 10)}px`;
    bar.style.left = '50%';
    // where the bar ends: side panels (Dravo BIM, Dravo Metal) start below it, not under it
    requestAnimationFrame(() => {
      const r = bar.hidden ? null : bar.getBoundingClientRect();
      document.documentElement.style.setProperty('--dv-bar-bottom', `${Math.round(r && r.height ? r.bottom : top)}px`);
    });
  }

  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (!b) return;
    api.views.set(b.dataset.view).catch((x) => api.notify(String(x?.message || x), { kind: 'warn' }));
  });

  for (const ev of ['views.changed', 'view.changed', 'addon.changed', 'work.changed']) api.onStop(api.bus.on(ev, () => queueMicrotask(paint)));
  // a view whose add-on went away: back to the model
  api.onStop(api.bus.on('views.changed', ({ id, on } = {}) => { if (!on && api.views.current() === id) api.views.set('model').catch(() => {}); }));
  api.onStop(api.bus.on('realistic.changed', () => requestAnimationFrame(place)));
  api.listen(window, 'resize', place);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => place());
    const tools = document.querySelector('.mc-tools');
    if (tools) ro.observe(tools);
    api.onStop(() => ro.disconnect());
  }
  paint();

  // ---- Dravo AI: one tool for every view (the add-ons' views come and go with them) ----
  api.ai.prompt.add('## Görünüşlər\nstudio_view switches the view switch over the viewport: model (modelling) and the views of the add-ons that are on (Dravo BIM: sketch and cad while there is a building; Realistik: render; the separate studios: factory, kitchen, renderstudio, sculpt, only when they are listed: Dravo Factory, Dravo Kitchen and Dravo Sculpt work in the model view, Dravo Render in the render view). The scene context says which view is on.', 8);
  api.ai.tools.register({
    name: 'studio_view',
    description: 'Switch the view: model (the modelling view), sketch (the first masses of a BIM building, to edit them; then bim_build rebuilds the building), cad (Dravo CAD: plans, facades, sections, frame, interior, sheets, drawn and edited 2D; its edits come back into the model when leaving CAD), render (realistic), or a studio (factory, kitchen, renderstudio). Only the views whose add-on is on are there; the result lists them.',
    input_schema: { type: 'object', properties: { view: { type: 'string', description: 'The view id: model, sketch, cad, render, factory, kitchen, renderstudio.' }, cad_view: { type: 'string', enum: ['plan', 'facade', 'section', 'karkas', 'interior', '3d', 'sheets'] } }, required: ['view'] },
    group: 'project',
    label: () => api.t('dravo.ai.tool.studio_view', {}, 'Görünüş'),
    async run({ view, cad_view } = {}) {
      const there = api.views.list().map((v) => v.id);
      if (!there.includes(view)) {
        return { ok: false, views: there, error: view === 'sketch' || view === 'cad' ? 'Səhnədə BIM binası yoxdur (və ya Dravo BIM söndürülüb): əvvəlcə bim_build.' : `"${view}" görünüşü yoxdur: onun addon-u söndürülüb və ya qurulmayıb.` };
      }
      try { await api.views.set(view, { sub: cad_view }); } catch (e) { return { ok: false, error: String(e?.message || e) }; }
      const S = api.use('studio') ?? null;   // Dravo BIM's, when it is there (null without its package): what CAD shows, whether the sketch changed
      const cur = api.views.current();
      return { ok: true, view: cur, views: there, cad_view: cur === 'cad' ? S?.cadView?.() ?? null : null, sketchChanged: !!(S && S.state.sketchSig && S.sketchSig() !== S.state.sketchSig) };
    },
  });

  api.provide({
    add(el, { order = 100 } = {}) {
      const x = { el, order };
      extras.push(x);
      paint();
      return () => { extras.splice(extras.indexOf(x), 1); el.remove(); paint(); };
    },
    mark(id, on) {
      if (!!on === marks.has(id)) return;
      if (on) marks.add(id); else marks.delete(id);
      paint();
    },
    place,
    paint,
    el: bar,
  });
}

if (typeof document !== 'undefined') dravo.feature({ id: 'viewbar', requires: ['core'], activate: activateViewbar });
