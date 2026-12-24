/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/ai/app-tools.js: what Dravo AI can do with the app itself, beside the model: see its own work (a picture of the scene
 * from any side), read the Problems list, open the start page, look a thing up in the help, change the language, and turn
 * snapping and collision on or off. Registered by the feature 'assist' (dravo-assist.js).
 */
export const SIDES = ['current', 'iso', 'top', 'front', 'right', 'back', 'left', 'bottom'];
export const LANGS = ['az', 'en', 'ru', 'tr', 'ar', 'fa', 'uz'];

export const APP_PROMPT = `## Seeing your work, and the app
- viewport_snapshot gives you a picture of the scene as the user sees it, or from a side (iso, top, front, right, back, left, bottom) with the whole model in frame. Use it after building or changing something with several parts, before you say it is right: look for parts that float, overlap, face the wrong way or are out of proportion, and correct them. Not after every small step.
- problems_list reads what Dravo's checks found wrong. help_search looks up how something in the app works: use it when the user asks how to do a thing by hand, and answer in their language.
- set_snap turns snapping and collision on or off. start_page opens the start page. set_language loads the page again in another language (the user is asked first).`;

export const APP_TOOLS = [
  { name: 'viewport_snapshot', group: 'read',
    description: 'Look at the 3D scene: returns a picture. side "current" is what the user sees; the others show the whole model (or only the selection, with selection: true) from that side, without moving the user\'s camera.',
    input_schema: { type: 'object', properties: { side: { type: 'string', enum: SIDES }, selection: { type: 'boolean', description: 'Frame the selected objects instead of the whole model.' } } } },
  { name: 'problems_list', group: 'read',
    description: 'Read the Problems list: what Dravo\'s checks and the add-ons found wrong in the open model, how serious each is, and what it is about.',
    input_schema: { type: 'object', properties: { severity: { type: 'array', items: { type: 'string', enum: ['error', 'warning', 'note'] } }, text: { type: 'string', description: 'Only problems whose message has these words.' } } } },
  { name: 'help_search', group: 'read',
    description: 'Search the app\'s help (in English) for how a tool, a file format or a command works. Returns the best topics with their text.',
    input_schema: { type: 'object', properties: { query: { type: 'string', description: 'A few English words, for example "section box" or "import dwg".' } }, required: ['query'] } },
  { name: 'start_page', group: 'read',
    description: 'Open or close Dravo\'s start page: new project by kind of work, recent projects, recovery, examples.',
    input_schema: { type: 'object', properties: { open: { type: 'boolean', description: 'false closes it. Default true.' } } } },
  { name: 'set_snap', group: 'read',
    description: 'Turn snapping (to points, edges and axes) or collision (solids stop where they touch) on or off. Leave out what should stay.',
    input_schema: { type: 'object', properties: { snap: { type: 'boolean' }, collide: { type: 'boolean' } } } },
  { name: 'set_language', group: 'read', safety: 'destructive',
    description: 'Change the interface language. The page loads again after this reply, so it is asked of the user first.',
    input_schema: { type: 'object', properties: { language: { type: 'string', enum: LANGS } }, required: ['language'] } },
];

const words = (s) => String(s || '').toLowerCase().match(/[a-z0-9]+/g) || [];
/** The help topics that answer a question best: the title and the keywords weigh more than the summary and the text. */
export function findHelp(topics, texts, query, n = 3) {
  const q = [...new Set(words(query))].filter((w) => w.length > 1);
  if (!q.length) return [];
  const score = (t) => {
    const title = words(t.title), keys = words((t.keywords || []).join(' ')), rest = words(t.summary), body = String(texts[`${t.scope}/${t.slug}`] || '').toLowerCase();
    let s = 0;
    for (const w of q) s += (title.includes(w) ? 6 : 0) + (keys.includes(w) ? 4 : 0) + (rest.includes(w) ? 2 : 0) + (body.includes(w) ? 1 : 0);
    return /^whats-new/.test(t.slug) ? s * 0.4 : s;
  };
  return topics.map((t) => ({ t, s: score(t) })).filter((x) => x.s >= 2).sort((a, b) => b.s - a.s).slice(0, n)
    .map(({ t }) => {
      const body = String(texts[`${t.scope}/${t.slug}`] || ''), at = Math.max(0, Math.min(...q.map((w) => body.toLowerCase().indexOf(w)).filter((i) => i >= 0), body.length) - 300);
      return { title: t.title, summary: t.summary, text: (at > 0 ? '…' : '') + body.slice(at, at + 1800) };
    });
}

/** A picture's size within `edge`, never larger than it is. */
export function fitSize(w, h, edge = 1200) { const k = Math.min(1, edge / Math.max(w, h, 1)); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]; }
