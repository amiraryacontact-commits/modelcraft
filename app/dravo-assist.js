// SPDX-License-Identifier: Apache-2.0
/**
 * dravo-assist.js: the feature 'assist'. Dravo AI's hands and eyes in the app itself (dravo/ai/app-tools.js says what they are):
 * a picture of the scene, the Problems list, the help, the start page, snapping and collision, and the language.
 */
import { dravo } from './dravo/kernel.js';
import { APP_PROMPT, APP_TOOLS, findHelp, fitSize, SIDES } from './dravo/ai/app-tools.js';
import { Camera, VIEWS } from './camera.js';

const $ = (s) => document.querySelector(s);

function activateAssist(api) {
  const { mc } = api, view = mc.view;

  /** What the picture frames: the selection's box, or the model's. */
  const frameOf = (selection) => (selection && mc.tools?.selBox?.()) || mc.model.bbox?.() || null;

  async function snapshot({ side = 'current', selection = false } = {}) {
    if (!SIDES.includes(side)) return { ok: false, error: `side: one of ${SIDES.join(', ')}` };
    const v = api.views.current();
    if (v && v !== 'model' && v !== 'render') return { ok: false, error: `The view "${v}" is a studio with its own picture; switch to model first (dravo_view).` };
    const bb = frameOf(selection);
    if (side !== 'current' && !bb) return { ok: false, error: 'The model is empty.' };
    const out = document.createElement('canvas');
    if (side === 'current') {
      const [w, h] = fitSize(view.w, view.h), img = await createImageBitmap(await view.png(1));
      out.width = w; out.height = h;
      out.getContext('2d').drawImage(img, 0, 0, w, h); img.close();
    } else {
      const cam = new Camera();
      cam.setSize(960, 720); cam.persp = side === 'iso'; cam.up = null; cam.fit(bb, VIEWS[side]);
      view.draw();
      view.renderFloatTo(cam.toJSON(), out.getContext('2d'), { w: 960, h: 720 });
      view.draw();   // the user's own picture back on the canvas
    }
    const url = out.toDataURL('image/jpeg', 0.85), size = bb ? bb.max.map((x, i) => Math.round((x - bb.min[i]) * 1000) / 1000) : null;
    return { ok: true, side, projection: side === 'current' ? (mc.cam.persp ? 'perspective' : 'parallel') : side === 'iso' ? 'perspective' : 'parallel', modelSize: size, images: [{ media_type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1) }] };
  }

  let help = null;
  const helpData = () => (help ||= Promise.all([import('./help/help.en.js'), import('./help/help.en.search.js').catch(() => ({ default: {} }))]).then(([a, b]) => ({ topics: a.default.topics || [], texts: b.default || {} })));

  function toggle(name, on) {
    const b = $(`[data-mc-toggle="${name}"]`);
    if (!b) return null;
    if (typeof on === 'boolean' && (b.getAttribute('aria-pressed') === 'true') !== on) b.click();
    return b.getAttribute('aria-pressed') === 'true';
  }

  const RUN = {
    viewport_snapshot: snapshot,
    problems_list: (i = {}) => {
      const def = window.ccProblems?.tools?.().find((t) => t.name === 'problems_list');
      if (!def) return { ok: false, error: 'The Problems list is not ready.' };
      const r = def.run({ ...(i.severity?.length ? { severity: i.severity } : {}), ...(i.text ? { text: i.text } : {}) });
      return { ok: true, counts: r.counts, total: r.total, problems: r.problems.slice(0, 40) };
    },
    help_search: async ({ query } = {}) => { const h = await helpData(), found = findHelp(h.topics, h.texts, query); return { ok: true, topics: found, ...(found.length ? {} : { note: 'Nothing found; try other words.' }) }; },
    start_page: ({ open = true } = {}) => {
      if (open) api.use('welcome')?.open?.(); else $('[data-wl-close]')?.click();
      return { ok: true, open: !!open };
    },
    set_snap: ({ snap, collide } = {}) => ({ ok: true, snap: toggle('snap', snap), collide: toggle('collide', collide) }),
    set_language: ({ language } = {}) => {
      const s = $('.sg-lang-select');
      if (!s || ![...s.options].some((o) => o.value === language)) return { ok: false, error: `No language "${language}".` };
      if (s.value === language) return { ok: true, note: 'Already in this language.' };
      const off = api.bus.on('ai.run.done', () => { off(); setTimeout(() => { s.value = language; s.dispatchEvent(new Event('change', { bubbles: true })); }, 1200); });   // the reply is kept first
      return { ok: true, note: 'The page loads again in this language right after your reply.' };
    },
  };
  api.onStop(api.ai.prompt.add(APP_PROMPT, 14));
  for (const t of APP_TOOLS) api.onStop(api.ai.tools.register({
    ...t, label: () => api.t(`dravo.ai.tool.${t.name}`, {}, t.name.replace(/_/g, ' ')), run: (i) => RUN[t.name](i || {}),
    ...(t.name === 'set_language' ? { ask: () => api.t('dravo.ai.ask.language', {}, 'Dravo AI wants to change the language: the page loads again. Save your work first if it is not saved.') } : {}),
  }));
  api.provide({ snapshot });
}

dravo.feature({ id: 'assist', requires: ['core'], activate: activateAssist });
