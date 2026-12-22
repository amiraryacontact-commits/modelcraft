/* SPDX-License-Identifier: Apache-2.0 */
/**
 * A Dravo Factory product as data, between the engine (studio-entry.js) and the panel, the scene and Dravo AI. DOM-free.
 *
 *   record      { product, params, wall }: what a product is; it is kept on its placement in the model (writeRecord), so
 *               a copy, an undo or a reopened file has it, and the product can always be changed again
 *   catalog(E)  menus(rec) · set(rec, values) · designs(rec) · design(rec, id) · resize(rec, size) · modules… ·
 *               build(rec) · names(rec) · about(rec) · production(rec)
 *
 * Every number and choice is a control with a path (door.width, kitchen.layout). The six products bring their own menus from
 * the engine; the kitchen, which the engine gives no menu, has one here in the same form.
 */
import { mmul, rotation, translation } from '../../../vec.js';

export const PRODUCTS = Object.freeze([
  { id: 'door', label: 'Qapı', icon: 'ti-door', ifc: 'door' }, { id: 'window', label: 'Pəncərə', icon: 'ti-window', ifc: 'window' },
  { id: 'facade', label: 'Vitraj', icon: 'ti-layout-grid', ifc: 'wall' }, { id: 'classic', label: 'Fasad', icon: 'ti-building-monument', ifc: 'covering' },
  { id: 'stairs', label: 'Pilləkən', icon: 'ti-stairs', ifc: 'stair' }, { id: 'furniture', label: 'Mebel', icon: 'ti-sofa', ifc: 'furniture' },
  { id: 'kitchen', label: 'Mətbəx', icon: 'ti-tools-kitchen-2', ifc: 'furniture' },
]);
export const productOf = (id) => PRODUCTS.find((p) => p.id === id) || null;

// ---- the record on a placement -----------------------------------------------------------------------------------
export const KEY = 'dravo.factory';
const CHUNK = 3800;   // a user text value holds 4000 characters
const mine = (k) => k === KEY || k.startsWith(KEY + '.');
/** The placement's text list with the record in it. Spaces are written \u0020: a value's ends are trimmed when a file opens. */
export function writeRecord(list, rec) {
  const text = JSON.stringify({ v: 1, product: rec.product, wall: rec.wall, params: rec.params }).replace(/ /g, '\\u0020');
  const out = (list || []).filter((x) => !mine(x.key));
  for (let i = 0; i * CHUNK < text.length; i++) out.push({ key: i ? `${KEY}.${i}` : KEY, value: text.slice(i * CHUNK, (i + 1) * CHUNK) });
  return out;
}
const part = (x) => Number(x.key.slice(KEY.length + 1)) || 0;
export const recordText = (list) => (list || []).filter((x) => mine(x.key)).sort((a, b) => part(a) - part(b)).map((x) => x.value).join('');
/** The record, or null when there is none (or it is not one). */
export function readRecord(list) {
  const text = recordText(list);
  if (!text) return null;
  try {
    const r = JSON.parse(text);
    return r && productOf(r.product) && r.params && typeof r.params === 'object' ? { product: r.product, wall: Number(r.wall) || 200, params: r.params } : null;
  } catch { return null; }
}

// ---- where it stands ----------------------------------------------------------------------------------------------
/** Beside what is there (bb: the model's box or null), its front in line with the model's; pb: the product's own box. */
export const besideMatrix = (bb, pb) => (bb ? translation([bb.max[0] + 1 - pb.min[0], bb.min[1] - pb.min[1], Math.max(0, -pb.min[2])]) : translation([-(pb.min[0] + pb.max[0]) / 2, -(pb.min[1] + pb.max[1]) / 2, Math.max(0, -pb.min[2])]));
/** Its middle at a point of the plan, its bottom at that height, turned by `turn` degrees. */
export const atMatrix = (at, turn, pb) => mmul(translation(at), mmul(rotation([0, 0, 1], ((turn || 0) * Math.PI) / 180), translation([-(pb.min[0] + pb.max[0]) / 2, -(pb.min[1] + pb.max[1]) / 2, -pb.min[2]])));
/** A kitchen is built round its room's middle: when the room changes, its back-left corner stays where it stood. */
export function keptMatrix(m, was, now) {
  if (was?.product !== 'kitchen' || now.product !== 'kitchen') return m;
  const a = was.params.room, b = now.params.room;
  return mmul(m, translation([(b.width - a.width) / 2, (a.depth - b.depth) / 2, 0]));
}

// ---- the kitchen's menu ------------------------------------------------------------------------------------------
const OPTION = {
  slab: 'Hamar', shaker: 'Shaker', inset: 'Inset', classic: 'Klassik', fluted: 'Rifli', gola: 'Gola', profile: 'Profil', bar: 'Çubuq', knob: 'Düymə', cup: 'Fincan', none: 'Yox',
  cabinets: 'Şkaf', shelf: 'Rəf', paint: 'Boya', simple: 'Sadə', crown: 'Tac', gold: 'Qızılı', matte: 'Mat', satin: 'Yarımmat', gloss: 'Parlaq',
  'bar_chair.shell': 'Qabıq', 'bar_chair.stool': 'Taburet', 'bar_chair.loft': 'Loft', 'bar_chair.roma': 'Roma', 'bar_chair.classic': 'Klassik', 'decor.rug': 'Modern', 'decor.rug_classic': 'Klassik',
};
const opts = (list, names = OPTION) => list.map((v) => ({ value: v, label: names[v] || v }));
export const RUNS = Object.freeze({ back: 'Arxa', left: 'Sol', right: 'Sağ', island: 'Ada' });
export const runsOf = (p) => [...(p.layout === 'I' ? ['back'] : p.layout === 'L' ? ['back', 'left'] : ['back', 'left', 'right']), ...(p.island?.enabled ? ['island'] : [])];
const rowOf = (p, run) => (run === 'island' ? p.island.base : p.runs[run].base);
const HAS = { oven_base: ['hob', 'oven'], hob: ['hob'], tall_oven: ['oven', 'micro'], sink: ['sink', 'tap', 'tapFinish'], dishwasher: ['dishwasher'], wine: ['wine'], range: ['range'], fridge_free: ['fridge', 'fridgeFinish'] };
/** The appliances the kitchen's cabinets take, so only what is there is asked about. */
export function appliancesOf(p) {
  const out = new Set();
  for (const run of runsOf(p)) for (const m of rowOf(p, run)) {
    for (const k of HAS[m.type] || []) out.add(k);
    if (['oven_base', 'hob', 'range'].includes(m.type)) out.add(run === 'island' ? 'islandHood' : 'hood');
  }
  return out;
}
function kitchenMenu(E) {
  const K = (c) => c.kitchen, island = (c) => K(c).island.enabled;
  const m = (bind, label, min, max, step = 0.05, when = null) => ({ type: 'slider', bind: `kitchen.${bind}`, label, min, max, step, scale: 1000, unit: 'mm', ...(when ? { when } : {}) });
  const pick = (bind, label, options, columns = 3, when = null) => ({ type: 'options', bind: `kitchen.${bind}`, label, options, columns, ...(when ? { when } : {}) });
  const flag = (bind, label, when = null) => ({ type: 'toggle', bind: `kitchen.${bind}`, label, ...(when ? { when } : {}) });
  const stone = (id) => E.STONE_SETS[id.slice(3)], veneer = ['Təbii şpon', () => E.phOfKind('wood')], front = [['Lak (MDF)', () => E.LACQUERS.map((x) => x.id)], veneer];
  const natural = ['Daş', () => E.MATERIAL_CATALOG.stone.map((x) => x.id)];
  const sw = (slot, label, groups, inherit = null, when = null) => ({ type: 'swatches', bind: `kitchen.style.materials.${slot}`, label, groups, inherit, ...(when ? { when } : {}) });
  return { id: 'kitchen', submenus: [
    { id: 'style', label: 'Üslub', summary: (c) => E.pickLabel(E.KITCHEN_STYLES.find((s) => s.id === K(c).style.preset)?.name) || 'Fərdi', controls: [{ type: 'custom', section: 'designs' }] },
    { id: 'plan', label: 'Plan', summary: (c) => `${K(c).layout} · ${Math.round(K(c).room.width * 1000)} mm`, controls: [
      pick('layout', 'Forma', opts(['I', 'L', 'U'], { I: 'Düz (I)', L: 'L forma', U: 'U forma' })),
      m('room.width', 'Arxa divar', 2.4, 9), m('runs.left.length', 'Sol tərəf', 0.6, 7.1, 0.05, (c) => K(c).layout !== 'I'), m('runs.right.length', 'Sağ tərəf', 0.6, 7.1, 0.05, (c) => K(c).layout === 'U'),
      m('room.depth', 'Otaq dərinliyi', 2.4, 8), m('room.height', 'Otaq hündürlüyü', 2.4, 3.6),
      flag('island.enabled', 'Ada'), m('island.length', 'Ada uzunluğu', 1.2, 7.8, 0.05, island), m('island.aisle', 'Keçid', 0.9, 1.5, 0.05, island), m('island.seating', 'Oturacaq çıxıntısı', 0, 0.45, 0.05, island), flag('island.waterfall', 'Yanları tezgahla örtülü', island),
    ] },
    { id: 'modules', label: 'Modullar', summary: (c) => `${runsOf(K(c)).reduce((n, r) => n + rowOf(K(c), r).length, 0)} şkaf`, controls: [{ type: 'custom', section: 'modules' }] },
    { id: 'look', label: 'Fasad və detallar', summary: (c) => `${OPTION[K(c).style.front]} · ${OPTION[K(c).style.handle]}`, controls: [
      pick('style.front', 'Fasad', opts(E.STYLE_OPTIONS.front)), pick('style.handle', 'Dəstək', opts(E.STYLE_OPTIONS.handle)), pick('style.finish', 'Lak', opts(['matte', 'satin', 'gloss'])),
      pick('style.wallRow', 'Üst sıra', opts(E.STYLE_OPTIONS.wallRow)), pick('style.backsplash', 'Divar paneli', opts(['slab', 'paint', 'none'])),
      pick('style.cornice', 'Karniz', opts(E.DRESS_OPTIONS.cornice)), pick('style.ornament', 'Ornament', opts(E.DRESS_OPTIONS.ornament), 2),
      pick('style.stool', 'Bar stulları', opts(E.DRESS_OPTIONS.stool), 3, island), pick('style.rug', 'Xalça', opts(E.DRESS_OPTIONS.rug), 3, island),
    ] },
    { id: 'materials', label: 'Materiallar', summary: (c) => E.LACQUERS.find((x) => x.id === K(c).style.materials.front)?.name || '', controls: [
      sw('front', 'Fasad', front), sw('wallFront', 'Üst şkaflar', front, 'Fasadla eyni'), sw('islandFront', 'Ada', front, 'Fasadla eyni', island),
      sw('worktop', 'Tezgah', [['Mərmər plitə', () => E.stonesFor('top')], natural, veneer]),
      sw('backsplash', 'Divar paneli', [['Mərmər plitə', () => E.stonesFor('splash').filter((x) => stone(x).kind === 'slab')], ['Kafel', () => E.stonesFor('splash').filter((x) => stone(x).kind === 'tile')], natural], 'Tezgahla eyni'),
      sw('handle', 'Dəstək', [['Metal', () => E.MATERIAL_CATALOG.metal.map((x) => x.id)]]), sw('carcass', 'Korpus', front),
    ] },
    { id: 'appliances', label: 'Cihazlar', summary: (c) => `${appliancesOf(K(c)).size} seçim`, controls: Object.entries(E.APPLIANCE_KINDS).map(([k, x]) => pick(`appliances.${k}`, x.label, Object.entries(x.variants).map(([value, label]) => ({ value, label })), 3, (c) => appliancesOf(K(c)).has(k))) },
    { id: 'sizes', label: 'Standart ölçülər', summary: (c) => `${Math.round((K(c).dims.plinth + K(c).dims.baseH + K(c).dims.worktopT) * 1000)} mm`, controls: [
      m('dims.baseH', 'Alt şkaf hündürlüyü', 0.6, 0.8, 0.01), m('dims.baseD', 'Alt şkaf dərinliyi', 0.45, 0.65, 0.01), m('dims.plinth', 'Plintus', 0.06, 0.2, 0.01), m('dims.worktopT', 'Tezgah qalınlığı', 0.012, 0.06, 0.002),
      m('dims.wallBottom', 'Üst şkafın altı', 1.3, 1.7, 0.01), m('dims.wallH', 'Üst şkaf hündürlüyü', 0.36, 1.1, 0.01), m('dims.wallD', 'Üst şkaf dərinliyi', 0.25, 0.4, 0.01), m('dims.tallH', 'Hündür şkaf', 1.8, 3.4, 0.01),
    ] },
  ] };
}

// ---- the catalogue -----------------------------------------------------------------------------------------------
/** What the engine's menus have that means nothing in Dravo's scene: how it opens on the stand, the showroom's rooms. */
const LEFT_OUT = { window: ['preview'], facade: ['preview'], furniture: ['view', 'room'] };
const NOT_HERE = /\.(openAngle|openRatio|openPreview)$/;
const LEAVES = [
  ['1', 'Tək', { leafCount: 1, leafLayout: 'equal', width: 0.9 }], ['1.5', '1½', { leafCount: 2, leafLayout: 'one_and_half', width: 1.4 }], ['2', 'Cüt', { leafCount: 2, leafLayout: 'equal', width: 1.6 }],
  ['3', '3', { leafCount: 3, leafLayout: 'equal', width: 2.4 }], ['4', '4', { leafCount: 4, leafLayout: 'equal', width: 3.2 }]];
const SECTIONS = { doorStyle: 'designs', furnitureCatalog: 'designs', classicCatalog: 'designs', stairType: 'designs', designs: 'designs', modules: 'modules' };
const CATEGORY = { wood: 'Ağac və boya', metal: 'Metal', glass: 'Şüşə', stone: 'Daş', fabric: 'Parça' };
const mm = (v) => Math.round(v * 1000);
const same = (a, b) => String(a) === String(b);

export function catalog(E, { lang = () => 'az', files = '/api/factory/files/' } = {}) {
  const L = (x) => (x == null ? '' : typeof x === 'object' ? E.pickLabel(x, lang()) : String(x));
  const engine = (id) => E.getProduct(id);
  const clean = (id, params) => (engine(id).sanitize ? engine(id).sanitize(params) : params);
  const kitchen = kitchenMenu(E);
  const menu = (id) => (id === 'kitchen' ? kitchen : id === 'door' ? E.DOOR_MENU : E.MODELS_REGISTRY.find((m) => m.id === id)?.menu) || { submenus: [] };
  const context = (rec) => ({ stand: { wallThicknessMm: rec.wall, wallHeightMm: 3400 }, light: {}, door: {}, [rec.product]: rec.params });
  function start(id) {
    if (!productOf(id)) throw new Error(`No product "${id}". Products: ${PRODUCTS.map((p) => p.id).join(', ')}`);
    const rec = { product: id, wall: 200, params: clean(id, structuredClone(engine(id).defaultParams)) };
    return (id === 'door' && !rec.params.designId) || id === 'kitchen' ? design(rec, designs(rec).items[0].id) : rec;   // the engine's own first door and kitchen have no design
  }

  /** A record from the model or the AI, made whole again. */
  const read = (rec) => ({ product: rec.product, wall: rec.wall || 200, params: clean(rec.product, structuredClone(rec.params)) });

  // -- materials
  const plain = () => [E.LACQUERS, ...Object.values(E.MATERIAL_CATALOG)].flat();
  const colour = (x) => x?.baseColor || x?.color || x?.tint || '#888888';
  const setOf = (id) => (id?.startsWith?.('ph_') ? E.PH_SETS[id.slice(3)] : id?.startsWith?.('st_') ? E.STONE_SETS[id.slice(3)] : plain().find((x) => x.id === id));
  const nameOf = (id) => L(setOf(id)?.name) || String(id ?? '');
  const swatch = (x) => (typeof x === 'string' ? { id: x, name: nameOf(x), color: colour(setOf(x)), ...(x.startsWith('st_') ? { image: `${files}kitchen/stone/${x.slice(3)}.jpg` } : {}) } : { id: x.id, name: L(x.name || x.label) || x.id, color: colour(x) });
  const swatches = (c) => (c.groups ? c.groups.map(([label, ids]) => ({ label, items: ids().map(swatch) }))
    : c.presets ? [{ label: '', items: c.presets.map(swatch) }]
      : (c.categories || []).map((k) => ({ label: CATEGORY[k] || k, items: (E.MATERIAL_CATALOG[k] || []).map(swatch) }))).filter((g) => g.items.length);

  // -- controls
  const leavesOf = (p) => (p.leafCount === 2 && p.leafLayout === 'one_and_half' ? '1.5' : String(p.leafCount || 1));
  /** One control as the panel and the AI take it; null for what has no place here. */
  function control(rec, c, ctx) {
    if (!E.isVisible(c, ctx)) return null;
    if (c.type === 'custom') {
      if (c.section === 'leafCount') return { type: 'options', path: 'door.leaves', label: 'Tay sayı', value: leavesOf(rec.params), columns: 5, options: LEAVES.map(([value, label]) => ({ value, label })) };
      return SECTIONS[c.section] ? { type: SECTIONS[c.section] } : null;
    }
    if (!c.bind || c.hidden || NOT_HERE.test(c.bind) || c.bind.includes('__') || c.bind === 'furniture.category') return null;
    if (/^(window|facade)\.designId$/.test(c.bind)) return { type: 'designs' };
    const base = { type: c.type, path: c.bind, label: L(c.label), value: E.getPath(ctx, c.bind) };
    if (c.type === 'slider') return { ...base, min: c.min, max: c.max, step: c.step ?? 0.01, scale: c.scale ?? 1, unit: c.unit || '' };
    if (c.type === 'toggle') return { ...base, value: !!base.value };
    if (c.type === 'options') return { ...base, columns: c.columns, options: c.options.map((o) => ({ value: o.value, label: L(o.label), ...(o.hint ? { hint: L(o.hint) } : {}) })) };
    if (c.type === 'swatches') return { ...base, name: base.value == null ? L(c.inherit) : nameOf(base.value), inherit: c.inherit ? L(c.inherit) : null, groups: () => swatches(c) };
    return null;
  }
  const WALL = { type: 'slider', bind: 'stand.wallThicknessMm', label: 'Divar qalınlığı', min: 60, max: 600, step: 5, scale: 1, unit: 'mm', apply: (v, store) => store.set('door.frameDepth', v / 1000) };
  const raw = (rec) => menu(rec.product).submenus.filter((s) => !LEFT_OUT[rec.product]?.includes(s.id))
    .map((s) => (s.id === 'size' && (rec.product === 'door' || rec.product === 'window') ? { ...s, controls: [...s.controls, WALL] } : s));
  /** What can be set now, in parts: [{ id, label, summary, controls }]. */
  function menus(rec) {
    const ctx = context(rec);
    return raw(rec).filter((s) => E.isVisible(s, ctx)).map((s) => {
      let summary = '';
      try { summary = s.summary ? L(s.summary(ctx, lang())) : ''; } catch {}
      const controls = s.controls.map((c) => control(rec, c, ctx)).filter(Boolean), names = new Map(controls.flatMap((c) => c.options || []).map((o) => [String(o.value), o.label]));
      return { id: s.id, label: L(s.label), summary: summary.split(' · ').map((x) => names.get(x) || x).join(' · '), controls };   // some of the engine's say the bare value
    }).filter((s) => s.controls.length);
  }

  // -- changes: each gives a new record
  /** values: { path: value }. → { rec, set: [paths], errors: [text] }; a number outside its limits goes to the nearest. */
  function set(rec, values = {}) {
    let next = { ...rec }, ctx = context(rec);
    const done = [], errors = [];
    const put = (path, value) => {
      const [root, ...keys] = path.split('.');
      if (path === 'stand.wallThicknessMm') next = { ...next, wall: value };
      else if (root === rec.product) next = { ...next, params: E.setIn(next.params, keys, value) };
      ctx = context(next);
    };
    const store = { set: put, get: (path) => E.getPath(ctx, path) };
    for (const [key, given] of Object.entries(values || {})) {
      const root = key.split('.')[0], path = key.includes('.') && (root === rec.product || root === 'stand') ? key : `${rec.product}.${key}`;
      if (path === 'door.leaves') {
        const l = LEAVES.find(([v]) => same(v, given));
        if (!l) { errors.push(`${key}: one of ${LEAVES.map(([v]) => v).join(', ')}`); continue; }
        next = { ...next, params: { ...next.params, ...l[2] } };
        ctx = context(next);
        done.push(path);
        continue;
      }
      const all = raw(next).flatMap((s) => s.controls).filter((c) => c.bind === path), takes = (x) => x.type === 'options' && x.options.some((o) => same(o.value, given));
      const c = all.find((x) => takes(x) && E.isVisible(x, ctx)) || all.find(takes) || all.find((x) => E.isVisible(x, ctx)) || all[0];
      if (!c) { errors.push(`${key}: there is no such setting for ${rec.product}`); continue; }
      let value = given;
      if (c.type === 'slider') {
        value = Number(given);
        if (!Number.isFinite(value)) { errors.push(`${key}: a number from ${c.min} to ${c.max}`); continue; }
        const kept = Math.min(c.max, Math.max(c.min, value));
        if (kept !== value) errors.push(`${key}: ${value} is outside ${c.min}…${c.max}, ${kept} was used`);
        value = kept;
      } else if (c.type === 'toggle') value = given === true || given === 'true' || given === 1;
      else if (c.type === 'options') {
        const o = c.options.find((x) => same(x.value, given));
        if (!o) { errors.push(`${key}: one of ${c.options.map((x) => x.value).join(', ')}`); continue; }
        value = o.value;
      } else if (c.type === 'swatches') {
        if (given == null && !c.inherit) { errors.push(`${key}: needs a material`); continue; }
        if (given != null && !swatches(c).some((g) => g.items.some((x) => x.id === given))) { errors.push(`${key}: no material "${given}" for this (factory_materials lists them)`); continue; }
      }
      put(path, value);
      c.apply?.(value, store);
      done.push(path);
    }
    return { rec: { ...next, params: clean(rec.product, next.params) }, set: done, errors };
  }

  /** The ready designs: { groups: [{ id, label }], items: [{ id, label, hint, group }], now }. */
  function designs(rec) {
    const p = rec.params;
    switch (rec.product) {
      case 'door': return { groups: E.DESIGN_FAMILIES.filter((f) => f.id !== 'all').map((f) => ({ id: f.id, label: L(f.label) })), items: E.listDesigns().map((d) => ({ id: d.id, label: L(d.label), group: d.family })), now: p.designId };
      case 'classic': return { groups: E.CLASSIC_CATEGORIES.filter((c) => c.id !== 'all').map((c) => ({ id: c.id, label: L(c.label) })), items: E.CLASSIC_ITEMS.map((i) => ({ id: i.id, label: L(i.label), hint: L(i.sub), group: i.category })), now: p.itemId };
      case 'stairs': return { groups: [], items: E.STAIR_TYPES.map((s) => ({ id: s.id, label: String(s.label).replace(/^(\S+)-Tip\s*·\s*/, '$1 · ') })), now: p.stairType };
      case 'kitchen': return { groups: [], items: E.KITCHEN_STYLES.map((s) => ({ id: s.id, label: L(s.name), hint: L(s.note) })), now: p.style.preset };
      case 'furniture': {
        const c = menu('furniture').submenus.flatMap((s) => s.controls).find((x) => x.bind === 'furniture.category');
        return { groups: c.options.map((o) => ({ id: o.value, label: L(o.label) })), items: E.listItems().map((i) => ({ id: i.id, label: L(i.label), group: i.category })), now: p.itemId };
      }
      default: {
        const c = menu(rec.product).submenus.flatMap((s) => s.controls).find((x) => /\.designId$/.test(x.bind || ''));
        return { groups: [], items: (c?.options || []).map((o) => ({ id: o.value, label: L(o.label) })), now: p.designId };
      }
    }
  }
  /** The product as a ready design; what the design does not say stays. */
  function design(rec, id) {
    if (!designs(rec).items.some((d) => d.id === id)) throw new Error(`No design "${id}" for ${rec.product}`);
    const p = rec.params;
    let params;
    if (rec.product === 'door') { const { materials, ...rest } = E.designPatch(id); params = { ...p, ...rest, materials: { ...p.materials, ...(materials || {}) } }; }
    else if (rec.product === 'classic') params = E.selectClassicItem(p, id);
    else if (rec.product === 'stairs') params = { ...p, stairType: id };
    else if (rec.product === 'kitchen') params = E.applyKitchenStyle(p, id);
    else return set(rec, { [`${rec.product}.${rec.product === 'furniture' ? 'itemId' : 'designId'}`]: id }).rec;
    return { ...rec, params: clean(rec.product, params) };
  }
  /** A size from the model (metres) into the product's own controls, inside their limits. */
  function resize(rec, { width, height, thick } = {}) {
    const all = raw(rec).flatMap((s) => s.controls).filter((c) => c.type === 'slider').map((c) => c.bind), v = {};
    const put = (name, x) => { const p = [`${rec.product}.${name}`, `${rec.product}.item.${name}`].find((q) => all.includes(q)); if (x > 0 && p) v[p] = x; };
    put('width', width);
    put('height', height);
    if (thick > 0 && all.includes('stand.wallThicknessMm')) v['stand.wallThicknessMm'] = mm(thick);
    return set(rec, v);
  }

  // -- the kitchen's cabinets
  const modulesOf = (rec) => runsOf(rec.params).map((run) => ({ run, label: RUNS[run], items: rowOf(rec.params, run).map((m, i) => ({ id: `${run}.${i}`, type: m.type, label: L(E.MODULES[m.type].label), w: m.w, widths: E.MODULES[m.type].widths })) }));
  const moduleTypes = (run) => Object.entries(E.MODULES).filter(([, m]) => m.level === 'base' || (m.level === 'tall' && run !== 'island')).map(([type, m]) => ({ type, label: L(m.label), level: m.level, widths: m.widths }));
  /** action: add { run, type, index, width } · remove { id } · move { id, by } · set { id, width, type } */
  function module(rec, { action, run, id, type, index, by, width } = {}) {
    if (rec.product !== 'kitchen') throw new Error('Only a kitchen has cabinets');
    const p = rec.params, end = 1e3;
    let params;
    if (action === 'add') {
      if (!runsOf(p).includes(run)) throw new Error(`No row "${run}" (${runsOf(p).join(', ')})`);
      if (!moduleTypes(run).some((m) => m.type === type)) throw new Error(`No cabinet type "${type}" for this row (${moduleTypes(run).map((m) => m.type).join(', ')})`);
      params = E.insertModule(p, run, index ?? end, type);
      if (width) params = E.updateModule(params, `${run}.${Math.min(index ?? end, rowOf(params, run).length - 1)}`, { w: width });
    } else {
      if (!modulesOf(rec).some((r) => r.items.some((x) => x.id === id))) throw new Error(`No cabinet "${id}"`);
      if (action === 'remove') params = E.removeModule(p, id);
      else if (action === 'move') params = E.moveModule(p, id, by < 0 ? -1 : 1).project;
      else if (action === 'set') params = E.updateModule(p, id, { ...(type ? { type } : {}), ...(width ? { w: width } : {}) });
      else throw new Error('action: add, remove, move or set');
    }
    return { ...rec, params: clean('kitchen', params) };
  }

  // -- the thing itself
  /** The engine's three.js tree: shut, alone (no wall, no room, no lamps). */
  const build = (rec) => engine(rec.product).build({ ...rec.params, openAngle: 0, openRatio: 0, ...(rec.product === 'furniture' ? { mode: 'item' } : {}) }, { wallThickness: rec.wall / 1000, showRoom: false, lights: false });
  const PART = [[/splash/, 'Divar paneli'], [/gola/, 'Gola profil'], [/plinth/, 'Plintus'], [/waterfall/, 'Ada yan örtüyü'], [/dressing|stool|rug/, 'Stullar və bəzək'], [/hood/, 'Hud'], [/hob|burner/, 'Plitə'], [/sink|tap/, 'Lavabo və kran'], [/panel|cover|cladding/, 'Yan panel'], [/top/, 'Tezgah'], [/glass/, 'Şüşə']];
  /** What the groups of a built kitchen are called: its cabinets by their kind and width. The other products name their own. */
  function names(rec) {
    if (rec.product !== 'kitchen') return null;
    return (g) => {
      const k = g.userData?.kitchen;
      if (k?.type && E.MODULES[k.type]) return { key: `k:${k.id}`, name: `${L(E.MODULES[k.type].label)} ${mm(k.w)}` };
      const text = `${k?.type || ''} ${g.name || ''}`.toLowerCase(), hit = PART.find(([re]) => re.test(text));
      return hit ? { key: `p:${hit[1]}:${k?.run || ''}`, name: hit[1] } : null;
    };
  }
  /** Its name and size in words: { label, design, size, title }. */
  function about(rec) {
    const p = rec.params, d = designs(rec), now = d.items.find((x) => x.id === d.now), P = productOf(rec.product);
    const s = String(menus(rec).find((x) => ['size', 'dimensions', 'grid'].includes(x.id))?.summary || '');
    const size = rec.product === 'kitchen' ? `${p.layout} · ${mm(p.room.width)}${p.layout === 'I' ? '' : ` × ${mm(p.runs.left.length)}`} mm` : rec.product === 'stairs' ? `${mm(p.height)} mm · ${p.stepCount} pillə` : !s || /mm|sm|cm/.test(s) ? s : / · /.test(s) ? s.replace(' · ', ' mm · ') : `${s} mm`;
    const kind = rec.product === 'furniture' && d.groups.find((g) => g.id === now?.group)?.label;
    return { label: P.label, design: now?.label || '', size, title: [kind || P.label, now?.label].filter(Boolean).join(' · ') };
  }

  // -- the workshop
  const producible = (rec) => E.canProduce(engine(rec.product));
  const known = new Map();
  /** The workshop's list and the price of one: { spec, price, label, sub }, or null where the engine has none. */
  function production(rec) {
    if (!producible(rec)) return null;
    const key = JSON.stringify([rec, lang()]);
    if (!known.has(key)) {
      const pr = engine(rec.product).production, config = E.loadFactoryConfig(), spec = pr.specFromParams({ ...rec.params, openAngle: 0 }, { config, wallThickness: rec.wall / 1000 });
      if (known.size > 40) known.clear();
      known.set(key, { spec, price: E.priceSpec(spec, config), ...pr.describe(spec, lang()) });
    }
    return known.get(key);
  }
  /** Its parts, hardware, price and warnings as plain rows. */
  function list(rec) {
    const q = production(rec);
    if (!q) return null;
    return {
      parts: q.spec.parts.map((p) => ({ name: L(p.name) || p.kind, material: L(p.material?.name) || p.material?.id || '', length: Math.round(p.L || 0), width: Math.round(p.W || 0), thickness: p.T ?? '', count: p.qty, note: L(p.note) })),
      hardware: q.spec.hardware.map((h) => ({ name: L(h.name), spec: L(h.spec), count: h.qty })),
      price: { currency: q.price.currency, example: !!q.price.example, ...q.price.totals },
      warnings: (q.spec.warnings || []).map((w) => L(w.text || w)).filter(Boolean),
    };
  }
  return { start, read, menus, set, designs, design, resize, modulesOf, moduleTypes, module, build, names, about, production, producible, list, nameOf };
}
