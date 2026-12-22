/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Sculpt's part of Dravo AI (the package app/dravo/addons/sculpt): what the AI is told about sculpting and the tools
 * that work on the model's own objects (sculpt.js). Owned by the feature: the kernel takes them away when it stops.
 */
import { BASES, BRUSHES } from './engine.js';

/** The brushes a stroke of the AI may use ('attract' needs a target, 'color' is sculpt_paint). */
export const STROKES = BRUSHES.filter((b) => b !== 'color' && b !== 'attract');

export const SCULPT_PROMPT = `## Dravo Sculpt (sculpting and painting)
Dravo Sculpt works on the model's own objects, in the one scene: organic and decorative forms (a head, a figure, an animal, a relief, an ornament), and colour painted on the surface. Exact buildings, furniture and parts are made with the modelling tools, not here.
- Everything is in the model's metres, Z up, −Y is the front. sculpt_state first: the object's box, points on its surface (top, bottom, front, back, left, right), its symmetry plane, and the meshes by id. Aim strokes from those points; a point near the surface is put on it, one farther than two radii is refused with the nearest place.
- A new form: sculpt_base_mesh (${Object.keys(BASES).join(', ')}), then a few large strokes for the masses, then smaller ones, smooth between them. An object of the model: name it by id in "object"; it is made fine enough by itself (one undo step). Curves, soft forms and plants must be turned into a mesh first.
- sculpt_stroke: radius in metres (about 0.1–0.25 of the form's size for masses, 0.02–0.08 for details), strength 0–1, several points for one line. clay and draw add (invert: carve), inflate swells, grab moves a region by delta, crease cuts a groove (invert: a ridge), pinch sharpens, flatten planes, smooth relaxes, mask protects (invert: frees). With symmetry on, a stroke is mirrored: do not draw the other side too.
- sculpt_paint: fill, gradient (color below, color2 on top), stroke, erase, blend. Colours are #rrggbb.
- sculpt_detail makes the whole surface finer or smooths it; use it only when details do not fit.
- After every few strokes look at the result (viewport_snapshot with selection) and correct it. Each call is one undo step.
- sculpt_start opens an object for the person's own brush, sculpt_brush sets that brush (its size is in screen pixels), sculpt_finish closes the sculpting. Your own strokes do not need them.`;

const PT = { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 };
const OBJECT = { type: 'string', description: 'The object: its id from sculpt_state, its name, or "selection". Left out: the one being sculpted, else the selected one, else the last one.' };
const POINTS = { type: 'array', items: PT, minItems: 1, maxItems: 200, description: 'Points [x, y, z] in metres, in order; one point is a single touch' };
const RADIUS = { type: 'number', exclusiveMinimum: 0, description: 'Brush radius, m' };
const SYM = { type: 'boolean', description: 'Mirror across the object\'s symmetry plane (default: as set in the panel)' };
const COLOR = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$', description: '#rrggbb' };

export function sculptToolSchemas() {
  return [
    { name: 'sculpt_state', description: 'Dravo Sculpt: the object to work on (box, points on its surface, symmetry plane, triangles), the model\'s meshes by id, and the person\'s brush.', input_schema: { type: 'object', properties: { object: OBJECT } } },
    { name: 'sculpt_base_mesh', description: 'Make a form to start from, standing on the ground beside the model, and open it for sculpting. One undo step.', input_schema: { type: 'object', required: ['type'], properties: {
      type: { type: 'string', enum: Object.keys(BASES), description: Object.entries(BASES).map(([k, v]) => `${k} (${v.size} m)`).join(', ') },
      size: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: 'Height, m (default: the form\'s own)' }, name: { type: 'string' }, place: { ...PT, description: 'Where it stands: the middle of its foot, m' } } } },
    { name: 'sculpt_stroke', description: 'One sculpting stroke on an object of the model, along points. One undo step.', input_schema: { type: 'object', required: ['brush', 'points', 'radius'], properties: {
      object: OBJECT, brush: { type: 'string', enum: STROKES }, points: POINTS, radius: RADIUS, strength: { type: 'number', minimum: 0.05, maximum: 1, description: 'Default 0.5' },
      delta: { ...PT, description: 'grab: how far the region moves, m (or give two points: from, to)' }, invert: { type: 'boolean', description: 'Take away instead of adding' }, symmetry: SYM,
      passes: { type: 'integer', minimum: 1, maximum: 12, description: 'The stroke repeated (default 1)' } } } },
    { name: 'sculpt_paint', description: 'Colour on an object\'s surface: fill it, a gradient from bottom to top, a stroke, erase or blend along points. One undo step.', input_schema: { type: 'object', required: ['action'], properties: {
      object: OBJECT, action: { type: 'string', enum: ['fill', 'gradient', 'stroke', 'erase', 'blend'] }, color: COLOR, color2: { ...COLOR, description: 'gradient: the colour on top' }, points: POINTS, radius: RADIUS,
      opacity: { type: 'number', minimum: 0.05, maximum: 1, description: 'Default 1' }, edge: { type: 'string', enum: ['soft', 'even', 'hard'] }, symmetry: SYM } } },
    { name: 'sculpt_detail', description: 'The whole surface at once: finer (smaller triangles) or smooth.', input_schema: { type: 'object', required: ['action'], properties: { object: OBJECT, action: { type: 'string', enum: ['finer', 'smooth'] }, times: { type: 'integer', minimum: 1, maximum: 10, description: 'smooth: how many times (default 2)' } } } },
    { name: 'sculpt_start', description: 'Open an object for the person to sculpt with their own brush.', input_schema: { type: 'object', properties: { object: OBJECT } } },
    { name: 'sculpt_brush', description: 'Set the person\'s brush in the panel: what it does, its size in screen pixels, strength, colour, symmetry.', input_schema: { type: 'object', properties: {
      brush: { type: 'string', enum: STROKES }, tool: { type: 'string', enum: ['sculpt', 'paint'] }, size: { type: 'number', minimum: 4, maximum: 400, description: 'px' }, strength: { type: 'number', minimum: 0.05, maximum: 1 },
      color: COLOR, invert: { type: 'boolean' }, symmetry: { type: 'boolean' }, autoDetail: { type: 'boolean', description: 'The surface gets finer under the brush' } } } },
    { name: 'sculpt_finish', description: 'Close the sculpting; the object stays in the model as it is.', input_schema: { type: 'object', properties: {} } },
  ];
}
const LABELS = { sculpt_state: 'Sculpt: vəziyyət', sculpt_base_mesh: 'Sculpt: hazır forma', sculpt_stroke: 'Sculpt: yonma', sculpt_paint: 'Sculpt: boyama', sculpt_detail: 'Sculpt: detal', sculpt_start: 'Sculpt: başla', sculpt_brush: 'Sculpt: fırça', sculpt_finish: 'Sculpt: bitir' };

/** What the AI gave, checked before anything is changed: points and sizes are numbers, a stroke has what it needs. */
export function checkStroke(i, { points = true } = {}) {
  const ok3 = (p) => Array.isArray(p) && p.length === 3 && p.every((x) => Number.isFinite(x));
  if (points && !(Array.isArray(i.points) && i.points.length && i.points.length <= 200 && i.points.every(ok3))) throw new Error('points: 1 to 200 points [x, y, z], in metres');
  if (points && !(Number(i.radius) > 0)) throw new Error('radius: metres, more than 0');
  if (i.delta != null && !ok3(i.delta)) throw new Error('delta: [x, y, z], in metres');
  if (i.brush === 'grab' && !i.delta && (i.points || []).length < 2) throw new Error('grab: give delta, or two points (from, to)');
  if (i.strength != null && !(i.strength > 0 && i.strength <= 1)) throw new Error('strength: 0.05 to 1');
  return i;
}
const hex = (c, k = 'color') => { if (!/^#[0-9a-f]{6}$/i.test(c || '')) throw new Error(`${k}: #rrggbb`); return c; };

export function registerSculptAi(api, S) {
  api.ai.prompt.add(SCULPT_PROMPT, 24, { addon: 'sculpt' });
  const run = {
    sculpt_state: (i) => S.state(i),
    sculpt_base_mesh: async (i) => {
      if (i.place != null) checkStroke({ delta: i.place }, { points: false });
      return { object: S.describe(await S.base(i.type, i)) };
    },
    sculpt_stroke: ({ object, ...i }) => {
      if (!STROKES.includes(i.brush)) throw new Error(`brush: ${STROKES.join(', ')}`);
      const r = S.strokeOn(object, checkStroke(i));
      return r.moved ? r : { ...r, note: 'Nothing moved: the points are away from the surface or it is masked. sculpt_state gives points on it.' };
    },
    sculpt_paint: ({ object, ...i }) => {
      if (!['fill', 'gradient', 'stroke', 'erase', 'blend'].includes(i.action)) throw new Error('action: fill, gradient, stroke, erase, blend');
      if (['fill', 'gradient', 'stroke'].includes(i.action)) hex(i.color);
      if (i.action === 'gradient') hex(i.color2, 'color2');
      checkStroke(i, { points: !['fill', 'gradient'].includes(i.action) });
      return S.paintOn(object, i);
    },
    sculpt_detail: (i) => { if (i.action === 'finer') return S.detail(i.object); if (i.action === 'smooth') return S.smooth(i.object, i.times); throw new Error('action: finer, smooth'); },
    sculpt_start: async (i) => ({ object: S.describe(await S.start(i.object)) }),
    sculpt_brush: (i) => ({ brush: S.brush(i) }),
    sculpt_finish: () => { S.finish(); return {}; },
  };
  const group = { sculpt_state: 'read', sculpt_start: 'project', sculpt_brush: 'project', sculpt_finish: 'project' };
  for (const s of sculptToolSchemas()) {
    api.ai.tools.register({
      ...s, addon: 'sculpt', group: group[s.name] || 'edit',
      label: () => api.t(`dravo.ai.tool.${s.name}`, {}, LABELS[s.name]),
      async run(input) {
        try { return { ok: true, ...(await run[s.name](input || {})) }; } catch (err) { return { ok: false, error: String(err?.message || err) }; }
      },
    });
  }
}
