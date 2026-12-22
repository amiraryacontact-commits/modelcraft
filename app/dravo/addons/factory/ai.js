/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Factory's part of Dravo AI (the package app/dravo/addons/factory): what the AI is told about the parametric products
 * and the tools that make, change and list them in the model (factory.js). The kernel takes them away when the feature stops.
 */
import { PRODUCTS } from './menus.js';

export const FACTORY_AI_PROMPT = `## Dravo Factory and Dravo Kitchen (parametric joinery, furniture and kitchens)
Real products made to size in the model's own scene: door, window, facade (glass systems), classic (columns, cornices, facade ornaments), stairs, furniture, kitchen. Use them instead of drawing such a thing from boxes. Each stays parametric: it can be changed later, and doors, windows, facades, stairs and kitchens have a cut list, drawings and a price.
- factory_make puts a new one in: product, a ready design (factory_designs lists them), size in metres, values, and where: beside the model, at a position (the middle of its bottom, m, Z up; rotation in degrees seen from above, 0 = its front toward −Y), or selection: in the place and size of what is selected (a BIM door or window, a drawn counter for a kitchen), which is hidden.
- factory_state gives the product in hand (the selected one) with every setting it has: path, what it means, value, limits or choices. Change only by those paths with factory_change. Several changes go in one call: each call is one rebuild and one undo step. Lengths in values are metres unless the setting's unit says otherwise.
- A material setting takes an id from factory_materials for that path.
- A kitchen: choose a style (design) and the layout and lengths first, then the cabinets with factory_cabinets (rows back, left, right, island; ids like back.2, counted from 0), then materials and appliances. "Draw an L counter and make it a kitchen": draw it, select it, factory_make product kitchen, place selection.
- factory_production gives parts, hardware, price and warnings of one product, or the list of all in the model. While price.example is true say that the prices are examples, not a quotation. Tell the user the warnings.
- factory_save writes a file to the user's computer (workshop PDF, cut list): only when asked.`;

const ID = { type: 'integer', description: 'The placement id from factory_state products; left out: the product in hand' };
const VALUES = { type: 'object', additionalProperties: true, description: 'Path → value, the paths as factory_state gives them, e.g. {"door.handleType": "lever"}' };
const SIZE = { width: { type: 'number', minimum: 0.1, maximum: 20, description: 'm' }, height: { type: 'number', minimum: 0.1, maximum: 20, description: 'm' }, wall: { type: 'number', minimum: 0.06, maximum: 0.6, description: 'Thickness of the wall a door or window stands in, m' } };
const IDS = PRODUCTS.map((p) => p.id);
export function factoryToolSchemas() {
  return [
    { name: 'factory_state', description: 'The Dravo Factory product in hand (or the one with the id, or the start of a kind that is not made yet) with all its settings, and the products standing in the model.', input_schema: { type: 'object', properties: { id: ID, product: { type: 'string', enum: IDS, description: 'Read what this kind of product can be set to, without making one' } } } },
    { name: 'factory_designs', description: 'The ready designs of a product: door models, window and facade types, columns and cornices, stair types, furniture pieces by category, kitchen styles. Ids for factory_make and factory_change.', input_schema: { type: 'object', properties: { product: { type: 'string', enum: IDS }, group: { type: 'string', description: 'Only this category id (furniture: sofa, chair, bed_double…; the answer lists them)' } }, required: ['product'] } },
    { name: 'factory_materials', description: 'The material ids one material setting takes, with their names, in groups.', input_schema: { type: 'object', properties: { product: { type: 'string', enum: IDS }, path: { type: 'string', description: 'The setting, e.g. door.materials.door or kitchen.style.materials.worktop' } }, required: ['product', 'path'] } },
    { name: 'factory_make', description: 'Make a parametric product and put it into the model as one group. It becomes the product in hand and is selected.', input_schema: { type: 'object', properties: {
      product: { type: 'string', enum: IDS }, design: { type: 'string', description: 'A ready design id from factory_designs' }, ...SIZE, values: VALUES,
      place: { type: 'string', enum: ['beside', 'selection', 'position'], description: 'beside (usual): next to the model; selection: where the selected element or shape is, at its size; position: at the point given' },
      position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'The middle of its bottom, m' }, rotation: { type: 'number', minimum: -360, maximum: 360, description: 'Degrees, counterclockwise from above' } }, required: ['product'] } },
    { name: 'factory_change', description: 'Change a Dravo Factory product that stands in the model: another design, size, any of its settings. It is built again in its place, as one undo step.', input_schema: { type: 'object', properties: { id: ID, design: { type: 'string', description: 'A ready design id of the same product' }, ...SIZE, values: VALUES } } },
    { name: 'factory_cabinets', description: 'The cabinets of a Dravo Kitchen: list them, or add, remove, move or set one. Several steps go in one call, in order; ids are counted again after each step.', input_schema: { type: 'object', properties: { id: ID, steps: { type: 'array', maxItems: 24, items: { type: 'object', properties: {
      action: { type: 'string', enum: ['add', 'remove', 'move', 'set'] }, cabinet: { type: 'string', description: 'Which one, e.g. back.2 (remove, move, set)' }, run: { type: 'string', enum: ['back', 'left', 'right', 'island'], description: 'The row (add)' },
      type: { type: 'string', description: 'The kind of cabinet (add, set); the list gives the kinds' }, index: { type: 'integer', minimum: 0, description: 'Where in the row (add); left out: at the end' }, by: { type: 'integer', enum: [-1, 1], description: 'One place back or on (move)' }, width: { type: 'number', minimum: 0.15, maximum: 1.4, description: 'm' } }, required: ['action'] } } } } },
    { name: 'factory_production', description: 'The workshop\'s list: parts with sizes in mm, hardware, price and warnings of one product; or with all, every product in the model with its count and price.', input_schema: { type: 'object', properties: { id: ID, all: { type: 'boolean' } } } },
    { name: 'factory_save', description: 'Save a workshop file of the product in hand to the user\'s computer: pdf (cut list and drawings), prices (the same with prices), csv (the lists); all is one PDF of every product in the model.', input_schema: { type: 'object', properties: { file: { type: 'string', enum: ['pdf', 'prices', 'csv', 'all'] } }, required: ['file'] } },
  ];
}
const LABELS = { factory_state: 'Factory: vəziyyət', factory_designs: 'Factory: hazır dizaynlar', factory_materials: 'Factory: materiallar', factory_make: 'Factory: məhsul düzəlt', factory_change: 'Factory: məhsulu dəyiş', factory_cabinets: 'Factory: mətbəx şkafları', factory_production: 'Factory: istehsal və qiymət', factory_save: 'Factory: faylı saxla' };
const GROUP = { factory_state: 'read', factory_designs: 'read', factory_materials: 'read', factory_production: 'read', factory_make: 'edit', factory_change: 'edit', factory_cabinets: 'edit', factory_save: 'project' };

/** A product's settings as the AI reads them: { path, label, now, … }, without the pictures and the lists it asks for on their own. */
export function settingsOf(C, rec) {
  const out = [];
  for (const part of C.menus(rec)) for (const c of part.controls) {
    if (!c.path) continue;
    const s = { path: c.path, label: `${part.label}: ${c.label}`, now: c.value ?? null };
    if (c.type === 'slider') Object.assign(s, { min: c.min, max: c.max, ...(c.unit ? { unit: c.scale === 1000 && c.unit === 'mm' ? 'm' : c.unit } : {}) });
    else if (c.type === 'options') s.options = c.options.map((o) => (String(o.value) === o.label ? o.value : `${o.value} (${o.label})`));
    else if (c.type === 'swatches') Object.assign(s, { material: c.name, ...(c.inherit ? { or: `null (${c.inherit})` } : {}) });
    else s.options = [true, false];
    out.push(s);
  }
  return out;
}

export function registerFactoryAi(api, F) {
  api.ai.prompt.add(FACTORY_AI_PROMPT, 40, { addon: ['factory', 'kitchen'] });
  const sizeOf = (i) => (i.width || i.height || i.wall ? { width: i.width, height: i.height, thick: i.wall } : null);
  const inHand = async (id) => { await F.take(id); const h = F.held(); if (!h) throw new Error('No Dravo Factory product is selected: give its id from factory_state, or make one with factory_make'); return h; };
  const about = (C, rec) => { const a = C.about(rec), q = C.producible(rec) ? C.production(rec) : null; return { product: rec.product, title: a.title, size: a.size, ...(q ? { price: { total: Math.round(q.price.totals.price), currency: q.price.currency, example: !!q.price.example } } : {}) }; };
  const cabinets = (C, rec) => C.modulesOf(rec).map((r) => ({ run: r.run, cabinets: r.items.map((m) => ({ id: m.id, type: m.type, label: m.label, width: m.w })) }));
  const warnings = (C, rec) => { const w = C.list(rec)?.warnings || []; return w.length ? { warnings: w } : {}; };
  const need = (product) => { if (!F.usable(product)) throw new Error(`The add-on for ${product} is off or outside the work mode`); };
  const run = {
    async factory_state({ id, product }) {
      const C = await F.engine();
      const products = F.listAll().flatMap((x) => x.ids.map((iid) => ({ id: iid, ...about(C, x.rec) })));
      if (product) { need(product); const rec = C.start(product); return { kind: about(C, rec), settings: settingsOf(C, rec), note: 'Not in the model: factory_make makes one', products }; }
      if (id != null || !F.held()) await F.take(id);
      const h = F.held();
      return { inHand: h ? { id: h.iid, inModel: h.iid != null, ...about(C, h.rec), design: C.designs(h.rec).now, settings: settingsOf(C, h.rec), ...(h.rec.product === 'kitchen' ? { rows: cabinets(C, h.rec) } : {}) } : null, products };
    },
    async factory_designs({ product, group }) {
      need(product);
      const C = await F.engine(), d = C.designs(C.start(product)), list = group ? d.items.filter((x) => x.group === group) : d.items;
      if (group && !list.length) throw new Error(`No group "${group}": ${d.groups.map((g) => g.id).join(', ')}`);
      return { groups: d.groups, designs: list.map((x) => ({ id: x.id, name: x.label, ...(x.hint ? { about: x.hint } : {}), ...(x.group ? { group: x.group } : {}) })) };
    },
    async factory_materials({ product, path }) {
      const C = await F.engine(), h = F.held(), rec = h?.rec.product === product ? h.rec : C.start(product), all = C.menus(rec).flatMap((s) => s.controls).filter((c) => c.type === 'swatches');
      const c = all.find((x) => x.path === path || x.path === `${product}.${path}`);
      if (!c) throw new Error(`No material setting "${path}". There are: ${all.map((x) => x.path).join(', ')}`);
      return { path: c.path, now: c.value ?? null, groups: c.groups().map((g) => ({ group: g.label, materials: g.items.map((x) => ({ id: x.id, name: x.name, color: x.color })) })) };
    },
    async factory_make(i) {
      need(i.product);
      const C = await F.engine();
      if (i.place === 'position' && !i.position) throw new Error('place position needs position [x, y, z]');
      if (i.place === 'selection') await F.fromSelection({ product: i.product }); else await F.pick(i.product);
      const r = await F.set({ design: i.design, size: sizeOf(i), values: i.values });
      const x = await F.put(i.place === 'selection' ? 'same' : i.position ? { position: i.position, rotation: i.rotation || 0 } : 'beside');
      const rec = F.held().rec;
      return { id: x.iid, ...about(C, rec), ...warnings(C, rec), ...(r.errors.length ? { notes: r.errors } : {}), ...(x.hidden ? { hidden: 'what was selected is hidden; one undo brings it back' } : {}) };
    },
    async factory_change(i) {
      const C = await F.engine();
      await inHand(i.id);
      const r = await F.set({ design: i.design, size: sizeOf(i), values: i.values }), h = F.held();
      if (!r.set.length) throw new Error(r.errors.join('; ') || 'Nothing to change: give design, a size or values');
      return { id: h.iid, changed: r.set, ...about(C, h.rec), ...warnings(C, h.rec), ...(r.errors.length ? { notes: r.errors } : {}) };
    },
    async factory_cabinets({ id, steps = [] }) {
      const C = await F.engine();
      await inHand(id);
      if (F.held().rec.product !== 'kitchen') throw new Error('The product in hand is not a kitchen');
      if (steps.length) await F.module(steps.map(({ cabinet, ...s }) => ({ ...s, id: cabinet })));
      const h = F.held();
      return { id: h.iid, rows: cabinets(C, h.rec), ...warnings(C, h.rec), kinds: Object.fromEntries(C.moduleTypes('back').map((t) => [t.type, `${t.label} (${(t.widths || []).join(', ')} m)${t.level === 'tall' ? ', not on the island' : ''}`])) };
    },
    async factory_production({ id, all }) {
      const C = await F.engine();
      if (all) { const list = F.listAll(); return { products: list.map((x) => ({ count: x.count, ids: x.ids, ...about(C, x.rec) })), total: Math.round(list.reduce((n, x) => n + x.count * (C.production(x.rec)?.price.totals.price || 0), 0)) }; }
      const h = await inHand(id), q = C.list(h.rec);
      if (!q) throw new Error('This product has no cut list (doors, windows, facades, stairs and kitchens have one)');
      return { ...about(C, h.rec), ...q, parts: q.parts.slice(0, 120), ...(q.parts.length > 120 ? { more: `${q.parts.length - 120} more parts` } : {}) };
    },
    async factory_save({ file }) { if (file !== 'all') await inHand(); const name = await F.save(file); return { saved: name || file }; },
  };
  for (const s of factoryToolSchemas()) {
    api.ai.tools.register({
      ...s, addon: s.name === 'factory_cabinets' ? 'kitchen' : ['factory', 'kitchen'], group: GROUP[s.name],
      label: () => api.t(`dravo.ai.tool.${s.name}`, {}, LABELS[s.name]),
      async run(input) { try { return { ok: true, ...(await run[s.name](input || {})) }; } catch (err) { return { ok: false, error: String(err?.message || err) }; } },
    });
  }
}
