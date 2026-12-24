/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Metal's own engine (the package app/dravo/addons/metal): steel portal-frame buildings as members, and what the
 * workshop needs from them. DOM-free: the same code runs in the page, in the tests and, later, on a server.
 *
 *   PROFILES                 the catalogue: hot-rolled IPE / HEA / HEB (EN 10365 masses), cold-formed Z and C purlins and
 *                            rails, square hollow sections, equal angles (EN 10056 masses), round bars (masses from their dimensions, steel 7850 kg/m³)
 *   profile(name)            one profile: { name, family, shape, h, b, tw, tf, t, lip, d, kg } (mm, kg/m)
 *   PRESETS                  Anbar (warehouse), Angar (hangar: a wide door in a gable), Sex (workshop); Barnhouse, A-frame,
 *                            Konteyner ev (ISO 668 containers side by side and stacked)
 *   FIELDS                   which numbers each kind takes (the panel shows these, normalize reads these)
 *   normalize(spec)          a spec with every value in range and the profiles chosen (auto or the person's)
 *   autoProfiles(spec)       a first choice of profiles from the spans and heights. A rule of thumb (rafter depth ≈ span / 60, as
 *                            for a haunched portal),
 *                            NOT a structural design: the panel and the AI say so, an engineer checks before production
 *   buildHall(spec)          → { spec, members, plates, summary }: every member a straight piece between two points (metres,
 *                            Z up, X across the span, Y along the building), with its role, profile, the profile's depth
 *                            direction and its length
 *   cutList(hall)            the members grouped by role, profile and cut length (mm) → rows with count and mass, totals
 *                            per profile, the plates, the whole mass
 *
 * M1 to M3 of the Metal Factory plan (docs/audit/dravo-hybrid-plan.md): halls, warehouses, hangars, workshops; barnhouse,
 * A-frame, container house; lattice towers. M4 so far: cladding, windows, doors and gates (clad.js; hall.clad, apart
 * from the steel), joints (joints.js; hall.plates, hall.bolts, the members' true cuts). Shop drawings, DSTV (M4) and the workshop (M5) build on this.
 */

import { sub, len, unit, cross, r1, r3, P } from './geom.js';
import { jointer, measure } from './joints.js';
import { lattice, ladderBrackets, ladderCage, CAGE } from './tower.js';
import { CLADDINGS, PANEL_THICKNESS, surface, planHoles, planWindows, railPieces, cladHall, opener, trimOpenings, finish, DOOR } from './clad.js';

export { CLADDINGS, PANEL_THICKNESS };
const STEEL = 7850;   // kg/m³

// ---- the catalogue ----
// hot rolled: [h, b, tw, tf, kg/m]
const I_SECTIONS = {
  IPE: { 80: [80, 46, 3.8, 5.2, 6.0], 100: [100, 55, 4.1, 5.7, 8.1], 120: [120, 64, 4.4, 6.3, 10.4], 140: [140, 73, 4.7, 6.9, 12.9],
    160: [160, 82, 5.0, 7.4, 15.8], 180: [180, 91, 5.3, 8.0, 18.8], 200: [200, 100, 5.6, 8.5, 22.4], 220: [220, 110, 5.9, 9.2, 26.2],
    240: [240, 120, 6.2, 9.8, 30.7], 270: [270, 135, 6.6, 10.2, 36.1], 300: [300, 150, 7.1, 10.7, 42.2], 330: [330, 160, 7.5, 11.5, 49.1],
    360: [360, 170, 8.0, 12.7, 57.1], 400: [400, 180, 8.6, 13.5, 66.3], 450: [450, 190, 9.4, 14.6, 77.6], 500: [500, 200, 10.2, 16.0, 90.7],
    550: [550, 210, 11.1, 17.2, 106], 600: [600, 220, 12.0, 19.0, 122] },
  HEA: { 100: [96, 100, 5, 8, 16.7], 120: [114, 120, 5, 8, 19.9], 140: [133, 140, 5.5, 8.5, 24.7], 160: [152, 160, 6, 9, 30.4],
    180: [171, 180, 6, 9.5, 35.5], 200: [190, 200, 6.5, 10, 42.3], 220: [210, 220, 7, 11, 50.5], 240: [230, 240, 7.5, 12, 60.3],
    260: [250, 260, 7.5, 12.5, 68.2], 280: [270, 280, 8, 13, 76.4], 300: [290, 300, 8.5, 14, 88.3], 320: [310, 300, 9, 15.5, 97.6],
    340: [330, 300, 9.5, 16.5, 105], 360: [350, 300, 10, 17.5, 112], 400: [390, 300, 11, 19, 125] },
  HEB: { 100: [100, 100, 6, 10, 20.4], 120: [120, 120, 6.5, 11, 26.7], 140: [140, 140, 7, 12, 33.7], 160: [160, 160, 8, 13, 42.6],
    180: [180, 180, 8.5, 14, 51.2], 200: [200, 200, 9, 15, 61.3], 220: [220, 220, 9.5, 16, 71.5], 240: [240, 240, 10, 17, 83.2],
    260: [260, 260, 10, 17.5, 93.0], 280: [280, 280, 10.5, 18, 103], 300: [300, 300, 11, 19, 117] },
};
// cold formed Z and C (lipped): depth × thickness; flange and lip by depth
const CF = { 100: [50, 15], 150: [65, 18], 200: [75, 20], 250: [80, 22], 300: [90, 25] };
const CF_T = [1.5, 1.8, 2.0, 2.5, 3.0];
// square hollow: side × thickness
const SHS = [[60, 3], [60, 4], [80, 4], [100, 4], [100, 5], [120, 5], [140, 6], [150, 6], [160, 6], [200, 8]];
// equal angles: side × thickness → kg/m
const ANGLES = [[40, 4, 2.42], [50, 5, 3.77], [60, 6, 5.42], [70, 7, 7.38], [80, 8, 9.63], [90, 9, 12.2], [100, 10, 15.0], [120, 12, 21.6], [150, 15, 33.8], [200, 20, 59.9]];
const RD = [12, 16, 20, 24, 27, 30];
// flat bars: width × thickness
const FLATS = [[40, 5], [40, 6], [50, 6], [50, 8], [60, 8]];

function makeCatalogue() {
  const out = new Map();
  for (const [family, sizes] of Object.entries(I_SECTIONS)) {
    for (const [size, [h, b, tw, tf, kg]] of Object.entries(sizes)) out.set(`${family} ${size}`, { name: `${family} ${size}`, family, shape: 'I', h, b, tw, tf, kg });
  }
  for (const [d, [b, lip]] of Object.entries(CF)) {
    for (const t of CF_T) {
      // centre-line length of the folded strip × thickness (corner radii left out: within 2 %)
      const area = t * (Number(d) + 2 * b + 2 * lip - 4 * t);
      for (const family of ['Z', 'C']) out.set(`${family}${d}×${t}`, { name: `${family}${d}×${t}`, family, shape: family, h: Number(d), b, lip, t, kg: r1(area * STEEL / 1e6) });
    }
  }
  for (const [s, t] of SHS) out.set(`SHS ${s}×${t}`, { name: `SHS ${s}×${t}`, family: 'SHS', shape: 'O', h: s, b: s, t, kg: r1(2 * t * (2 * s - 2 * t) * STEEL / 1e6) });
  for (const [a, t, kg] of ANGLES) out.set(`L ${a}×${t}`, { name: `L ${a}×${t}`, family: 'L', shape: 'L', h: a, b: a, t, kg });
  for (const d of RD) out.set(`RD ${d}`, { name: `RD ${d}`, family: 'RD', shape: 'R', h: d, b: d, d, kg: Math.round(Math.PI * d * d / 4 * STEEL / 1e6 * 100) / 100 });
  for (const [w, t] of FLATS) out.set(`FL ${w}×${t}`, { name: `FL ${w}×${t}`, family: 'FL', shape: 'F', h: w, b: t, kg: Math.round(w * t * STEEL / 1e4) / 100 });
  return out;
}
export const PROFILES = makeCatalogue();
export const profile = (name) => PROFILES.get(String(name || '').trim()) || null;
/** The catalogue's names by family, for the panel's lists. */
export const profileNames = (...families) => [...PROFILES.values()].filter((p) => !families.length || families.includes(p.family)).map((p) => p.name);

// ---- what can be built ----
export const ROLES = {
  column: 'Dirək', rafter: 'Riqel', windColumn: 'Alın dirəyi', collar: 'Riqel bağı', floorBeam: 'Döşəmə tiri', purlin: 'Proqon', girt: 'Divar tiri',
  eaveStrut: 'Karniz tiri', brace: 'Bağlantı', doorHeader: 'Qapı tiri', trimmer: 'Açılış çərçivəsi', transom: 'Vitraj riqeli',
  post: 'Künc dirəyi', bottomRail: 'Alt yan tir', topRail: 'Üst yan tir', endRail: 'Uc tiri', crossMember: 'Döşəmə eninə tiri',
  leg: 'Ayaq', horizontal: 'Üfüqi bağ', diagonal: 'Diaqonal', deckBeam: 'Meydança tiri', railing: 'Məhəccər', stringer: 'Nərdivan yanı', rung: 'Nərdivan pilləsi',
  hoop: 'Qoruyucu halqa', cageStrip: 'Qoruyucu zolaq',
};
export const CODES = { column: 'C', rafter: 'R', windColumn: 'WC', collar: 'K', floorBeam: 'F', purlin: 'P', girt: 'G', eaveStrut: 'E', brace: 'B', doorHeader: 'D', trimmer: 'T', transom: 'TS',
  post: 'CP', bottomRail: 'BR', topRail: 'TR', endRail: 'ER', crossMember: 'CM',
  leg: 'L', horizontal: 'H', diagonal: 'DG', deckBeam: 'DB', railing: 'RL', stringer: 'LS', rung: 'LR', hoop: 'HP', cageStrip: 'HS' };
export const KINDS = { warehouse: 'Anbar', hangar: 'Angar', workshop: 'Sex', barnhouse: 'Barnhouse', aframe: 'A-frame', container: 'Konteyner ev', tower: 'Qüllə' };
export const PRESETS = {
  warehouse: { kind: 'warehouse', span: 24, bays: 8, bay: 6, eave: 7, pitch: 8, roof: 'duo', door: null, cladding: 'none', panelT: 100, windows: 6, winW: 3, winH: 1.2, sill: 4.5, doors: 1 },
  hangar: { kind: 'hangar', span: 36, bays: 10, bay: 6, eave: 10, pitch: 10, roof: 'duo', door: { width: 24, height: 8 }, cladding: 'none', panelT: 100, windows: 8, winW: 3, winH: 1.5, sill: 7, doors: 1 },
  workshop: { kind: 'workshop', span: 18, bays: 6, bay: 6, eave: 6, pitch: 10, roof: 'duo', door: null, cladding: 'none', panelT: 100, windows: 4, winW: 3, winH: 1.5, sill: 2, doors: 1 },
  barnhouse: { kind: 'barnhouse', span: 8, bays: 4, bay: 3.5, eave: 3.2, pitch: 40, purlinStep: 1.2, girtStep: 1.2, cladding: 'none', panelT: 100, windows: 2, winW: 1.2, winH: 1.2, sill: 0.9, doors: 1, glazed: false },
  aframe: { kind: 'aframe', span: 7, bays: 4, bay: 2.5, pitch: 60, purlinStep: 1.2, cladding: 'none', panelT: 100, doors: 1, glazed: true },
  container: { kind: 'container', size: 40, hc: true, cols: 2, levels: 1, windows: 2, winW: 1.2, winH: 1.1, sill: 0.9, doors: 1, glazed: false },
  tower: { kind: 'tower', height: 24, base: 4, top: 1.6, panels: 0, bracing: 'x', platform: true, ladder: true, cage: true },
};
const WINDOWS = ['windows', 'winW', 'winH', 'sill'], CLAD = ['cladding', 'panelT', ...WINDOWS, 'doors'];
const HALL = ['span', 'eave', 'bays', 'bay', 'pitch', 'roof', 'door', 'bracedBays', 'joints', ...CLAD];
export const FIELDS = {
  warehouse: HALL, hangar: HALL, workshop: HALL,
  barnhouse: ['span', 'eave', 'bays', 'bay', 'pitch', 'bracedBays', 'joints', ...CLAD, 'glazed'],
  aframe: ['span', 'bays', 'bay', 'pitch', 'bracedBays', 'joints', 'cladding', 'panelT', 'doors', 'glazed'],
  container: ['size', 'hc', 'cols', 'levels', ...WINDOWS, 'doors', 'glazed'],
  tower: ['height', 'base', 'top', 'panels', 'bracing', 'platform', 'ladder', 'cage', 'joints'],
};
const LIMITS = { span: [6, 60], bays: [1, 40], bay: [3, 12], eave: [3, 20], pitch: [0, 30], purlinStep: [0.8, 2.5], girtStep: [0.8, 2.5], cols: [1, 6], levels: [1, 3],
  height: [6, 60], base: [1, 12], top: [0.6, 6], panels: [0, 40], windows: [0, 40], winW: [0.4, 6], winH: [0.4, 3], sill: [0.3, 17], doors: [0, 6] };
/** Whether a field means anything as the rest is set: no windows, doors or panel thickness on a bare frame, no window size without windows. */
export const applies = (s, k) => (s.kind === 'container' || s.cladding !== 'none' || !(CLAD.includes(k) || k === 'glazed') || k === 'cladding')
  && (k !== 'cage' || s.ladder) && (k !== 'panelT' || s.cladding === 'sandwich') && (!['winW', 'winH', 'sill'].includes(k) || s.windows > 0);
export const BRACINGS = { x: 'X', k: 'K', z: 'Ziqzaq' };
const yes = (v) => v !== false && v !== 'false' && v !== 0;
const LIMITS_OF = {
  barnhouse: { span: [4, 14], bays: [1, 20], bay: [2, 6], eave: [2.4, 6], pitch: [25, 50] },
  aframe: { span: [3, 12], bays: [1, 20], bay: [1.5, 4], pitch: [45, 70] },
};
/** The range of a number for a kind: [least, most]. */
export const limits = (kind, k) => LIMITS_OF[kind]?.[k] || LIMITS[k] || null;
/** ISO 668 outside sizes, metres: 20 and 40 ft long, standard and high cube. */
export const ISO = { width: 2.438, length: { 20: 6.058, 40: 12.192 }, height: 2.591, highCube: 2.896 };
const clamp = (v, [lo, hi], d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

/** The first section of a family at least `mm` deep (the deepest when none is). */
function iAtLeast(family, mm) {
  const list = [...PROFILES.values()].filter((p) => p.family === family).sort((a, b) => a.h - b.h);
  return (list.find((p) => p.h >= mm) || list[list.length - 1]).name;
}
const angleAtLeast = (mm) => iAtLeast('L', mm);
/**
 * A tower's levels from the ground up: { z, w } (height and width). Each level narrows by the same ratio, so the braces of every
 * panel stand at the same angle; as many panels as asked, or as make them about 0.7 as tall as they are wide.
 */
export function towerLevels({ height, base, top, panels }) {
  const taper = base - top > 0.05;
  const n = panels || Math.min(40, Math.max(1, Math.round((taper ? height * Math.log(base / top) / (base - top) : height / base) / 0.7)));
  return [...Array(n + 1).keys()].map((i) => {
    const w = taper ? base * (top / base) ** (i / n) : base;
    return { w, z: taper ? height * (base - w) / (base - top) : height * i / n };
  });
}
const cfFor = (family, bay) => { const d = bay <= 5 ? 150 : bay <= 6.5 ? 200 : bay <= 8 ? 250 : 300; return `${family}${d}×${bay <= 6.5 ? 2 : 2.5}`; };

/**
 * A first choice of profiles. A rule of thumb from the spans and heights (haunched portal rafter ≈ span / 60 deep, its column one
 * size up, a gable column ≈ height / 30, purlins and rails by the bay; barnhouse ≈ span / 45, A-frame ≈ rafter length / 40; a container
 * as it is made), never a structural check.
 */
export function autoProfiles(s) {
  const clad = s.cladding && s.cladding !== 'none';
  // round the openings: a cold-formed C as deep as the rails; behind a glazed gable: square tubes between its posts
  const opened = (rail) => ({ ...(clad && (s.windows || (s.doors && !s.glazed)) ? { trimmer: rail } : {}), ...(clad && s.glazed ? { transom: 'SHS 60×4' } : {}) });
  if (s.kind === 'container') return { post: 'SHS 150×6', bottomRail: 'C150×3', topRail: 'SHS 60×3', endRail: 'SHS 60×4', crossMember: 'C100×3', ...(s.windows || s.doors || s.glazed ? { trimmer: 'SHS 60×3' } : {}) };
  if (s.kind === 'tower') {
    // by slenderness: an equal angle's least radius ≈ 0.195 × its side; a leg between two levels under 120, a diagonal (held in the
    // middle where two cross) under 180, a horizontal under 250. One size all the way up: on the heavy side
    const levels = towerLevels(s);
    const slim = (metres, ratio) => angleAtLeast(metres * 1000 / (ratio * 0.195));
    const tallest = levels[1].z, diag = Math.hypot((levels[0].w + levels[1].w) / 2, tallest), half = Math.hypot(levels[0].w / 2, tallest);
    return {
      leg: angleAtLeast(Math.max(tallest * 1000 / (120 * 0.195), s.height * 1000 / 300)), horizontal: slim(levels[1].w / (s.bracing === 'k' ? 2 : 1), 250),
      diagonal: slim(s.bracing === 'z' ? diag : s.bracing === 'k' ? half : diag / 2, 180),
      ...(s.platform ? { deckBeam: 'IPE 100', railing: 'L 50×5' } : {}), ...(s.ladder ? { stringer: 'L 50×5', rung: 'RD 20', ...(s.cage ? { hoop: 'FL 50×8', cageStrip: 'FL 40×5' } : {}) } : {}),
    };
  }
  if (s.kind === 'aframe') {
    const slope = s.span / 2 / Math.cos(s.pitch * Math.PI / 180);
    return { rafter: iAtLeast('IPE', slope * 1000 / 40), floorBeam: iAtLeast('IPE', s.span * 1000 / 30), collar: 'SHS 80×4', windColumn: 'SHS 80×4', purlin: cfFor('Z', s.bay), brace: 'RD 16', ...(clad ? { girt: 'C100×2' } : {}), ...opened('C100×2') };
  }
  if (s.kind === 'barnhouse') {
    const main = iAtLeast('IPE', s.span * 1000 / 45);
    return { column: main, rafter: main, windColumn: 'SHS 100×4', collar: 'SHS 80×4', purlin: cfFor('Z', s.bay), girt: cfFor('C', s.bay), eaveStrut: 'SHS 80×4', brace: 'RD 16', ...opened(cfFor('C', s.bay)) };
  }
  const rafter = iAtLeast('IPE', s.span * 1000 / 60);
  const list = [...PROFILES.values()].filter((p) => p.family === 'IPE').sort((a, b) => a.h - b.h);
  const column = list[Math.min(list.length - 1, list.findIndex((p) => p.name === rafter) + 1)].name;
  const top = s.eave + (s.roof === 'mono' ? s.span : s.span / 2) * Math.tan(s.pitch * Math.PI / 180);
  return {
    column, rafter,
    windColumn: iAtLeast('IPE', top * 1000 / 30),
    purlin: cfFor('Z', s.bay),
    girt: cfFor('C', s.bay),
    eaveStrut: s.bay <= 7 ? 'SHS 100×4' : 'SHS 120×5',
    brace: s.span <= 30 ? 'RD 20' : 'RD 24',
    doorHeader: s.door ? iAtLeast('HEA', s.door.width * 1000 / 20) : null,
    ...opened(cfFor('C', s.bay)),
  };
}

/** Every value in range, the profiles chosen; what was out of range or unknown is said in `notes`. */
export function normalize(input = {}) {
  // "a-frame", "Barn house": the same kinds, written as people write them
  const plain = typeof input.kind === 'string' ? input.kind.toLowerCase().replace(/[^a-z]/g, '') : null;
  if (plain && !Object.hasOwn(KINDS, input.kind) && Object.hasOwn(KINDS, plain)) input = { ...input, kind: plain };
  const base = PRESETS[input.kind] || PRESETS.warehouse;
  const s = { ...base, ...input };
  const notes = [];
  const kind = KINDS[s.kind] ? s.kind : 'warehouse';
  const has = (k) => FIELDS[kind].includes(k);
  const num = (k, d = base[k]) => clamp(s[k] ?? d, limits(kind, k), d);
  if (input.kind != null && !KINDS[input.kind]) notes.push(`"${input.kind}" hələ yoxdur (${Object.values(KINDS).join(', ')} var): ${KINDS[kind]} götürüldü`);
  let out;
  if (kind === 'container') {
    out = { kind, size: Number(s.size) === 20 ? 20 : 40, hc: yes(s.hc), cols: Math.round(num('cols')), levels: Math.round(num('levels')), windows: Math.round(num('windows')), winW: num('winW'), winH: num('winH'), sill: num('sill'), doors: Math.round(num('doors')), glazed: yes(s.glazed) };
  } else if (kind === 'tower') {
    out = { kind, height: num('height'), base: num('base'), top: num('top'), panels: Math.round(num('panels')), bracing: BRACINGS[s.bracing] ? s.bracing : 'x', platform: yes(s.platform), ladder: yes(s.ladder), cage: yes(s.ladder) && yes(s.cage ?? true) };
    if (out.top > out.base) { notes.push(`top ${out.top} → ${out.base} (yuxarı dayaqdan enli ola bilməz)`); out.top = out.base; }
  } else {
    out = {
      kind, span: num('span'), bays: Math.round(num('bays')), bay: num('bay'), eave: has('eave') ? num('eave') : 0, pitch: num('pitch'),
      roof: has('roof') && s.roof === 'mono' ? 'mono' : 'duo', purlinStep: num('purlinStep', 1.5), girtStep: num('girtStep', 1.5),
      door: null, bracedBays: s.bracedBays === 'all' ? 'all' : 'ends',
      cladding: s.cladding in CLADDINGS ? s.cladding : 'none', panelT: PANEL_THICKNESS.reduce((a, t) => (Math.abs(t - s.panelT) < Math.abs(a - s.panelT) ? t : a)),
      windows: has('windows') ? Math.round(num('windows')) : 0, winW: num('winW', 1.2), winH: num('winH', 1.2), sill: num('sill', 0.9), doors: Math.round(num('doors')), glazed: has('glazed') && yes(s.glazed),
    };
    if (input.cladding != null && !(input.cladding in CLADDINGS)) notes.push(`Örtük "${input.cladding}" yoxdur (${Object.keys(CLADDINGS).join(', ')} var)`);
    if (input.panelT != null && Number(input.panelT) !== out.panelT) notes.push(`panelT ${input.panelT} → ${out.panelT} (${PANEL_THICKNESS.join(', ')} mm var)`);
  }
  for (const k of ['span', 'bays', 'bay', 'eave', 'pitch', 'cols', 'levels', 'height', 'base', 'panels', 'windows', 'winW', 'winH', 'sill', 'doors']) if (has(k) && input[k] != null && Number(input[k]) !== out[k]) notes.push(`${k} ${input[k]} → ${out[k]} (hədd ${limits(kind, k).join('–')})`);
  if (kind === 'tower' && input.top != null && Number(input.top) !== out.top && !notes.some((n) => n.startsWith('top '))) notes.push(`top ${input.top} → ${out.top} (hədd ${limits(kind, 'top').join('–')})`);
  if (has('size') && input.size != null && Number(input.size) !== out.size) notes.push(`size ${input.size} → ${out.size} (20 və ya 40 ft)`);
  if (has('door') && s.door && Number(s.door.width) > 0) {
    const width = Math.min(Number(s.door.width), out.span - 1);
    const height = Math.min(Math.max(2, Number(s.door.height) || 4), out.eave - 0.3);
    out.door = { width: Math.round(width * 100) / 100, height: Math.round(height * 100) / 100 };
  }
  if (out.windows && applies(out, 'windows')) {
    // a window stays under the eave (a container's: under its top rail) and between two frames
    const fit = (k, most, why) => { const v = Math.floor(most * 100 + 1e-6) / 100; if (out[k] > v) { notes.push(`${k} ${out[k]} → ${v} (${why})`); out[k] = v; } };
    const high = kind === 'container' ? (out.hc ? ISO.highCube : ISO.height) - 0.35 : out.eave - 0.2;
    if (kind !== 'container') fit('winW', out.bay - 0.5, 'pəncərə iki çərçivənin arasına sığmalıdır');
    fit('winH', high - LIMITS.sill[0], 'divara sığmalıdır');
    fit('sill', high - out.winH, 'pəncərə divarın yuxarısından çıxmamalıdır');
  }
  if (has('joints')) out.joints = yes(s.joints ?? true);
  const auto = autoProfiles(out);
  const chosen = { ...auto };
  for (const [role, name] of Object.entries(s.profiles || {})) {
    if (!(role in ROLES) || name == null || name === '' || name === 'auto') continue;
    if (!(role in auto)) { notes.push(`${ROLES[role]}: ${KINDS[kind]} növündə yoxdur`); continue; }
    if (profile(name)) chosen[role] = profile(name).name; else notes.push(`${ROLES[role]}: "${name}" kataloqda yoxdur, ${auto[role]} götürüldü`);
  }
  out.profiles = chosen;
  out.auto = auto;
  return { spec: out, notes };
}

// ---- the members ----
/**
 * The hall's members. Each: { id, role, profile, a, b (metres), depth (unit vector: which way the profile's height points),
 * length (m), frame (the frame index, or null) }. a and b are where the centre lines meet; with joints (joints.js) `ends`
 * cuts them where the piece really ends, and length, net and angles are the piece's own.
 */
export function buildHall(input = {}) {
  const { spec, notes } = normalize(input);
  return spec.kind === 'container' ? buildContainers(spec, notes) : spec.kind === 'aframe' ? buildAFrame(spec, notes) : spec.kind === 'tower' ? buildTower(spec, notes) : buildPortal(spec, notes);
}

/** The members being gathered: add(role, a, b, depth, frame) numbers each one and works out its length. */
function gather(s) {
  const members = [];
  const counters = {};
  const add = (role, a, b, depth, frame = null) => {
    const n = (counters[role] = (counters[role] || 0) + 1);
    const m = { id: `${CODES[role]}${n}`, role, profile: s.profiles[role], a, b, depth: unit(depth), length: r3(len(sub(b, a))), frame };
    members.push(m);
    return m;
  };
  const size = (k) => (role) => (profile(s.profiles[role])?.[k] || 0) / 1000;
  return { members, add, ph: size('h'), pb: size('b') };
}
/** A base plate under a member: 100 mm wider than its profile each way, 20 mm thick (25 from 400 mm deep). */
function basePlate(id, name) {
  const p = profile(name);
  const w = p.b + 100, l = p.h + 100, t = p.h >= 400 ? 25 : 20;
  return { id: 'BP-' + id, w, l, t, kg: r1(w * l * t * STEEL / 1e9) };
}
const massOf = (members, plates = [], sheets = []) => members.reduce((a, m) => a + (m.net ?? m.length) * (profile(m.profile)?.kg || 0), 0)
  + plates.reduce((a, p) => a + p.kg, 0) + sheets.reduce((a, p) => a + p.kg, 0);
/** Purlins on the slopes (one length per bay), on top of the rafters; the first and the last 0.1 m in from the ends of the slope. */
function addPurlins(s, { add, ph }, slopes, roofZ) {
  const at = [];
  const up = (ph('rafter') + ph('purlin')) / 2;
  for (const [x0, x1] of slopes) {
    const run = Math.hypot(x1 - x0, roofZ(x1) - roofZ(x0));
    const n = Math.max(2, Math.ceil(run / s.purlinStep) + 1);
    const dir = unit([x1 - x0, 0, roofZ(x1) - roofZ(x0)]);
    const normal = x1 > x0 ? [-dir[2], 0, dir[0]] : [dir[2], 0, -dir[0]];
    for (let k = 0; k < n; k++) {
      const t = 0.1 + (k * (run - 0.2)) / (n - 1);
      if (x0 === slopes[0][0]) at.push(t);
      const x = x0 + dir[0] * t + normal[0] * up, z = roofZ(x0) + dir[2] * t + normal[2] * up;
      for (let i = 0; i < s.bays; i++) add('purlin', P(x, i * s.bay, z), P(x, (i + 1) * s.bay, z), normal);
    }
  }
  return at;   // along the slope from its foot, metres
}
/** How far out of a gable frame's plane its posts and its rafters and columns stand: what covers the gable goes past it. */
const gableFace = ({ ph, pb }) => Math.max(ph('windColumn') / 2, pb('rafter') / 2, pb('column') / 2);
const boltCount = (sets) => sets.reduce((a, b) => a + b.count, 0);
const coverSummary = (c) => (c ? { cladArea: c.area, cladKg: c.kg, openings: c.openings.length } : {});
/** The bays with cross bracing: the two end ones, or every second one. */
const bracedBays = (s) => (s.bracedBays === 'all' ? [...Array(s.bays).keys()].filter((i) => i % 2 === 0) : [...new Set([0, s.bays - 1])]);
/** lo, hi: how far from the foot and the head of a slope the rods meet the rafters, clear of the joints there (metres across). */
function addRoofBracing(s, { add }, slopes, roofZ, lo, hi) {
  for (const i of bracedBays(s)) {
    const y0 = i * s.bay, y1 = (i + 1) * s.bay;
    for (const [f, h] of slopes) {
      const side = Math.sign(h - f), x0 = f + side * lo, x1 = h - side * hi, up = unit([-side * (roofZ(x1) - roofZ(x0)), 0, Math.abs(x1 - x0)]);
      add('brace', P(x0, y0, roofZ(x0)), P(x1, y1, roofZ(x1)), up);
      add('brace', P(x0, y1, roofZ(x0)), P(x1, y0, roofZ(x1)), up);
    }
  }
}

/** Portal frames: Anbar, Angar, Sex, and the barnhouse (steep, with a collar tie in every frame). */
function buildPortal(s, notes) {
  const tan = Math.tan(s.pitch * Math.PI / 180);
  const L = s.bays * s.bay;
  const roofZ = (x) => (s.roof === 'mono' ? s.eave + x * tan : s.eave + Math.min(x, s.span - x) * tan);
  const ridgeX = s.roof === 'mono' ? s.span : s.span / 2;
  const G = gather(s);
  const { members, add, ph, pb } = G;
  const slopes = s.roof === 'mono' ? [[0, s.span]] : [[0, ridgeX], [s.span, ridgeX]];

  // the frames: two columns and the rafters, a rafter longer than its stock in pieces
  const frames = [], cosA = Math.cos(Math.atan(tan)), hc = ph('column'), hr = ph('rafter');
  const jointed = s.joints && [s.profiles.column, s.profiles.rafter].every((n) => profile(n).shape === 'I');
  if (s.joints && !jointed) notes.push('Birləşmələr yalnız I profilli dirək və riqellə qurulur: əsas düyünlər verilmədi');
  for (let i = 0; i <= s.bays; i++) {
    const y = i * s.bay;
    const cols = [add('column', P(0, y, 0), P(0, y, s.eave), [1, 0, 0], i), add('column', P(s.span, y, 0), P(s.span, y, roofZ(s.span)), [-1, 0, 0], i)], halves = [];
    for (const [x0, x1] of s.roof === 'mono' ? [[0, s.span]] : [[0, ridgeX], [ridgeX, s.span]]) {
      const need = Math.abs(x1 - x0) / cosA - hc / 2 / cosA * (s.roof === 'mono' ? 2 : 1) + hr * tan, n = jointed ? Math.max(1, Math.ceil(need / STOCK.rafter - 1e-6)) : 1;
      const at = (k) => { const x = x0 + (x1 - x0) * k / n; return P(x, y, roofZ(x)); };
      halves.push([...Array(n).keys()].map((k) => add('rafter', at(k), at(k + 1), cross([0, 1, 0], unit(sub(at(n), at(0)))).map((v) => -v), i)));   // the depth across the rafter, upward
    }
    frames.push({ y, cols, halves });
    if (s.profiles.collar && i > 0 && i < s.bays) {   // the barnhouse: a tie between the rafters, halfway up the roof (in the gables the posts carry them)
      const z = s.eave + (roofZ(ridgeX) - s.eave) / 2;
      frames[i].collar = add('collar', P(s.span / 4, y, z), P(s.span * 3 / 4, y, z), [0, 0, 1], i);
    }
  }

  // the gables: wind columns at most 6 m apart (3 m in a barnhouse); a hangar's door leaves its width free in the last gable, under a door beam
  const nWind = Math.max(1, Math.ceil(s.span / (s.kind === 'barnhouse' ? 3 : 6)));
  const posts = [[], []];
  for (const [gable, y, out] of [[0, 0, -1], [s.bays, L, 1]]) {
    const at = (x) => { frames[gable].posts = [...(frames[gable].posts || []), [x, add('windColumn', P(x, y, 0), P(x, y, roofZ(x) - ph('rafter') / 2), [0, out, 0], gable)]]; posts[gable ? 1 : 0].push(x); };
    const door = gable === s.bays && s.door ? { x0: (s.span - s.door.width) / 2, x1: (s.span + s.door.width) / 2 } : null;
    for (let k = 1; k < nWind; k++) {
      const x = (s.span * k) / nWind;
      if (door && x > door.x0 - 0.05 && x < door.x1 + 0.05) continue;
      at(x);
    }
    if (door) {
      at(door.x0); at(door.x1);
      add('doorHeader', P(door.x0, y, s.door.height), P(door.x1, y, s.door.height), [0, 0, 1], gable);
    }
  }

  const purlinAt = addPurlins(s, G, slopes, roofZ);
  const [front, back] = posts.map((xs) => [0, ...xs.sort((a, b) => a - b), s.span]);
  const clad = s.cladding !== 'none', braced = bracedBays(s);
  const plan = clad ? planHoles({ s, W: s.span, roofZ, posts: front, free: [...Array(s.bays).keys()].filter((i) => !braced.includes(i)) }) : null;
  if (plan) notes.push(...plan.notes);
  const railRows = [], struts = [];

  // side rails on the long walls, outside the columns and round the windows; eave struts on the column tops
  for (const [x, out] of [[0, -1], [s.span, 1]]) {
    const top = x === 0 ? s.eave : roofZ(s.span);
    const off = (ph('column') + ph('girt')) / 2 * out;
    const rows = Math.max(1, Math.floor((top - 0.6) / s.girtStep));
    for (let k = 0; k < rows; k++) {
      const z = 0.5 + k * s.girtStep;
      if (!railRows.includes(z)) railRows.push(z);
      for (let i = 0; i < s.bays; i++) for (const [a, b] of railPieces(i * s.bay, (i + 1) * s.bay, z, plan?.holes[out < 0 ? 'left' : 'right'] || [])) add('girt', P(x + off, a, z), P(x + off, b, z), [out, 0, 0]);
    }
    const zs = top - Math.max(0, ph('eaveStrut') / 2 + 0.09 - hr / 2 / cosA);   // its end plate stays under the column's cap
    struts.push([...Array(s.bays).keys()].map((i) => add('eaveStrut', P(x, i * s.bay, zs), P(x, (i + 1) * s.bay, zs), [0, 0, 1])));
  }

  // cross bracing in the end bays (or every second bay): each roof slope and each long wall
  addRoofBracing(s, G, slopes, roofZ, hc / 2 + 0.25, s.roof === 'mono' ? hc / 2 + 0.25 : 0.3);
  for (const i of braced) {
    const y0 = i * s.bay, y1 = (i + 1) * s.bay;
    for (const x of [0, s.span]) {
      const top = (x === 0 ? s.eave : roofZ(s.span)) - 0.4;   // under the eave strut
      add('brace', P(x, y0, 0.3), P(x, y1, top), [x ? 1 : -1, 0, 0]);
      add('brace', P(x, y1, 0.3), P(x, y0, top), [x ? 1 : -1, 0, 0]);
    }
  }

  const cover = clad ? cladHall({ s, add, ph, pb, W: s.span, L, eave: s.eave, tan, mono: s.roof === 'mono', columnDepth: ph('column') / 2, post: gableFace(G),
    front, back, railRows: railRows.sort((a, b) => a - b), holes: plan.holes, purlinAt }) : null;
  let J = null;
  if (s.joints) {
    J = jointer({ profile });
    const W = s.span, mono = s.roof === 'mono', full = s.kind !== 'barnhouse' && W >= 12 ? W / 10 : 0, webOf = (n) => { const p = profile(n); return (p.shape === 'I' ? p.tw : p.b) / 2000; };
    const sin = Math.sin(Math.atan(tan));
    /** The slope over x: along the rafter upward, out of its top. */
    const slopeAt = (x) => (mono || x < W / 2 ? { lie: [cosA, 0, sin], up: [-sin, 0, cosA], half: 0 } : { lie: [-cosA, 0, sin], up: [sin, 0, cosA], half: 1 });
    for (const { y, cols, halves, collar, posts: gable } of frames) {
      cols.forEach((c) => J.base(c));
      // a gable's haunch stops short of its first post, which carries the rafter there
      const first = gable ? Math.min(...gable.map(([x]) => Math.min(x, W - x))) - hc / 2 - 0.35 : Infinity, haunch = Math.min(full, first) >= 1 ? Math.min(full, first) : 0;
      let low = hr / 2 / cosA;
      if (jointed) {
        J.knee(cols[0], halves[0][0], 'a', { x: 0, y, z: s.eave, dir: 1, slope: tan, haunch });
        J.knee(cols[1], halves.at(-1).at(-1), 'b', { x: W, y, z: roofZ(W), dir: -1, slope: mono ? -tan : tan, haunch });
        for (const h of halves) for (let k = 1; k < h.length; k++) J.splice(h[k - 1], 'b', h[k], 'a', h[k].a, unit(sub(h[k].b, h[k].a)));
        if (!mono) low = J.splice(halves[0].at(-1), 'b', halves[1][0], 'a', [W / 2, y, roofZ(W / 2)], [1, 0, 0], 1 / cosA, tan);
      }
      for (const [x, post] of gable || []) {
        J.base(post);
        const S = slopeAt(x), host = halves[S.half][0], reach = hc / 2 + haunch + 0.2;
        if (!mono && Math.abs(x - W / 2) < 0.3) J.endOn(post, 'b', host, [x, y, roofZ(W / 2) - low], [0, 0, -1], [1, 0, 0], { name: 'Dirək üst lövhəsi', seat: 'Mahya oturacağı' });
        else if (x > reach && x < W - reach) J.endOn(post, 'b', host, [x, y, roofZ(x) - hr / 2 / cosA], S.up.map((v) => -v), S.lie, { name: 'Dirək üst lövhəsi' });
        else notes.push(`${post.id}: dirəyə çox yaxındır, üst birləşməsi verilmədi`);
      }
      if (collar) for (const [end, x] of [['a', W / 4], ['b', W * 3 / 4]]) {
        const S = slopeAt(x);
        J.endOn(collar, end, halves[S.half][0], [x + (end === 'a' ? 1 : -1) * hr / 2 / sin, y, collar.a[2]], S.up.map((v) => -v), S.lie, { name: 'Bağ lövhəsi' });
      }
    }
    struts.forEach((line, k) => frames.forEach((f, i) => J.strut(f.cols[k], line[i - 1], line[i], [f.cols[k].a[0], f.y, line[0].a[2]])));
    for (const m of members) if (m.role === 'brace') { const w = webOf(m.a[0] === m.b[0] ? s.profiles.column : s.profiles.rafter); J.brace(m, { a: w, b: w }); }
    onSupports(J, members, { ends: L, bay: s.bay, posts: { front, back } });
  }
  const { plates, bolts, hardware } = J ? J.done() : { plates: members.filter((m) => m.role === 'column' || m.role === 'windColumn').map((m) => basePlate(m.id, m.profile)), bolts: [], hardware: [] };
  members.forEach((m) => measure(m, profile(m.profile)));
  const mass = massOf(members, plates);
  const roofArea = s.roof === 'mono' ? L * s.span / Math.cos(Math.atan(tan)) : 2 * L * (s.span / 2) / Math.cos(Math.atan(tan));
  const gableArea = 2 * (s.span * s.eave + (s.roof === 'mono' ? s.span * s.span * tan / 2 : s.span * ridgeX * tan / 2));
  const wallArea = L * s.eave + L * roofZ(s.span) + gableArea;
  return {
    spec: s, notes, members, plates, bolts, hardware, sheets: [],
    summary: {
      kind: s.kind, title: `${KINDS[s.kind]} ${s.span}×${r3(L)} m`, span: s.span, length: r3(L), eave: s.eave, ridge: r3(roofZ(ridgeX)),
      members: members.length, plates: plates.length, mass: Math.round(mass), floorArea: r3(s.span * L),
      kgPerM2: Math.round(mass / (s.span * L) * 10) / 10, roofArea: Math.round(roofArea * 10) / 10, bolts: boltCount(bolts), wallArea: Math.round(wallArea * 10) / 10,
      profiles: s.profiles, ...coverSummary(cover),
    },
    clad: cover,
  };
}

/** The A-frame: two rafters from the ground to the ridge, a floor beam across their feet, a collar tie, studs in the gables. */
function buildAFrame(s, notes) {
  const tan = Math.tan(s.pitch * Math.PI / 180), W = s.span, L = s.bays * s.bay, H = W / 2 * tan;
  const roofZ = (x) => Math.min(x, W - x) * tan;
  const slopes = [[0, W / 2], [W, W / 2]];
  const G = gather(s);
  const { members, add, ph, pb } = G;
  const zFloor = ph('floorBeam') / 2;                       // the floor beam stands on the ground
  const zCollar = Math.min(H * 0.6, Math.max(H / 3, 2.4));  // the tie over head height, where the frame is high enough for it
  const frames = [], across = (role, z, y, i) => add(role, P(z / tan, y, z), P(W - z / tan, y, z), [0, 0, 1], i);
  for (let i = 0; i <= s.bays; i++) {
    const y = i * s.bay, f = { y, rafters: [], studs: [] };
    frames.push(f);
    for (const [x0, x1] of [[0, W / 2], [W / 2, W]]) {
      const a = P(x0, y, roofZ(x0)), b = P(x1, y, roofZ(x1));
      f.rafters.push(add('rafter', a, b, cross([0, 1, 0], unit(sub(b, a))).map((v) => -v), i));
    }
    f.floor = across('floorBeam', zFloor, y, i);
    if (i > 0 && i < s.bays) f.collar = across('collar', zCollar, y, i);   // in the gables the studs carry the rafters
  }
  // studs in the two gables, at most 2 m apart, from the floor beam up to the rafter (the middle one under the ridge)
  const n = Math.max(2, 2 * Math.ceil(W / 4)), posts = [0, ...[...Array(n - 1).keys()].map((k) => W * (k + 1) / n), W];
  for (const [gable, y, out] of [[0, 0, -1], [s.bays, L, 1]]) {
    for (let k = 1; k < n; k++) {
      const x = W * k / n, top = roofZ(x) - ph('rafter') / 2 / Math.cos(s.pitch * Math.PI / 180), foot = zFloor * 2;
      if (top - foot > 0.3) frames[gable].studs.push([x, add('windColumn', P(x, y, foot), P(x, y, top), [0, out, 0], gable)]);
    }
  }
  const purlinAt = addPurlins(s, G, slopes, roofZ);
  addRoofBracing(s, G, slopes, roofZ, 0.35, 0.3);
  let cover = null;
  if (s.cladding !== 'none') {
    const plan = planHoles({ s, W, roofZ, posts, free: [], foot: r3(zFloor * 2) });   // its doors stand on the floor beam
    notes.push(...plan.notes);
    cover = cladHall({ s, add, ph, pb, W, L, eave: 0, tan, mono: false, columnDepth: 0, post: gableFace(G), front: posts, back: posts, railRows: [], holes: plan.holes, purlinAt });
  }
  let J = null;
  if (s.joints) {
    J = jointer({ profile });
    const cos = Math.cos(s.pitch * Math.PI / 180), sin = Math.sin(s.pitch * Math.PI / 180), hr = ph('rafter'), web = profile(s.profiles.rafter).shape === 'I' ? profile(s.profiles.rafter).tw / 2000 : pb('rafter') / 2;
    if (!J.isI(frames[0].rafters[0])) notes.push('Birləşmələr yalnız I profilli riqellə qurulur: mahya düyünü verilmədi');
    const sides = [{ lie: [cos, 0, sin], down: [sin, 0, -cos] }, { lie: [-cos, 0, sin], down: [-sin, 0, -cos] }];
    for (const { y, rafters, floor, collar, studs } of frames) {
      J.base(rafters[0], 'a'); J.base(rafters[1], 'b');
      const low = J.splice(rafters[0], 'b', rafters[1], 'a', [W / 2, y, H], [1, 0, 0], 1 / cos, tan) ?? hr / 2 / cos;
      for (const [m, name, tight] of [[floor, 'Döşəmə tirinin lövhəsi', true], [collar, 'Bağ lövhəsi', false]]) if (m) sides.forEach(({ lie, down }, k) => {
        const p = m[k ? 'b' : 'a'];
        J.endOn(m, k ? 'b' : 'a', rafters[k], [p[0] + (k ? -1 : 1) * hr / 2 / sin, y, p[2]], down, lie, { name, tight });
      });
      for (const [x, stud] of studs) {
        const k = x > W / 2 + 0.01 ? 1 : 0;
        J.endOn(stud, 'a', floor, [x, y, stud.a[2]], [0, 0, 1], [1, 0, 0], { name: 'Dirək altlığı', t: 8 });
        if (Math.abs(x - W / 2) < 0.3) J.endOn(stud, 'b', rafters[0], [x, y, H - low], [0, 0, -1], [1, 0, 0], { name: 'Dirək üst lövhəsi', seat: 'Mahya oturacağı' });
        else J.endOn(stud, 'b', rafters[k], [x, y, roofZ(x) - hr / 2 / cos], sides[k].down, sides[k].lie, { name: 'Dirək üst lövhəsi' });
      }
    }
    for (const m of members) if (m.role === 'brace') J.brace(m, { a: web, b: web });
    onSupports(J, members, { ends: L, bay: s.bay, posts: { front: posts, back: posts } });
  }
  const { plates, bolts, hardware } = J ? J.done() : { plates: members.filter((m) => m.role === 'rafter').map((m) => basePlate(m.id, m.profile)), bolts: [], hardware: [] };
  members.forEach((m) => measure(m, profile(m.profile)));
  const mass = massOf(members, plates);
  const area = W * L;
  return {
    spec: s, notes, members, plates, bolts, hardware, sheets: [],
    summary: {
      kind: s.kind, title: `${KINDS.aframe} ${W}×${r3(L)} m`, span: W, length: r3(L), eave: 0, ridge: r3(H), members: members.length, plates: plates.length,
      mass: Math.round(mass), floorArea: r3(area), kgPerM2: r1(mass / area), roofArea: r1(2 * L * H / Math.sin(s.pitch * Math.PI / 180)), bolts: boltCount(bolts), wallArea: r1(W * H), profiles: s.profiles, ...coverSummary(cover),
    },
    clad: cover,
  };
}

/** Corrugated container sheet: the trapezoid's period and the run of its slopes, mm (its depth is the sheet's own). */
export const CORRUGATION = { period: 278, slope: 68 };
/** The purlins and the rails on the frames and the gables' posts; the ends at an opening are fixed to its own frame, not counted here. */
function onSupports(J, members, { ends, bay, posts }) {
  const near = (v, list) => list.some((q) => Math.abs(q - v) < 0.002);
  const room = (v, lo, hi) => ({ before: v - lo < 0.01 ? 0.03 : 0.07, after: hi - v < 0.01 ? 0.03 : 0.07 });
  J.cleats(members.filter((m) => m.role === 'purlin'), 'Proqon oturacağı', (p) => room(p[1], 0, ends));
  J.cleats(members.filter((m) => m.role === 'girt'), 'Divar tiri oturacağı', (p, m) => {
    if (m.a[0] === m.b[0]) return Math.abs(p[1] / bay - Math.round(p[1] / bay)) * bay < 0.002 ? room(p[1], 0, ends) : null;
    const list = p[1] < ends / 2 ? posts.front : posts.back;
    return near(p[0], list) ? room(p[0], list[0], list.at(-1)) : null;
  });
}

/** What to know about a kind beyond the profiles being a first choice (the panel, the report and the AI say it). */
export function advice(spec) {
  return [about(spec), spec.joints ? JOINTS[spec.kind] || JOINTS.frame : ''].filter(Boolean).join(' ');
}
const JOINTS = {
  tower: 'Qüllənin düyünləri (ayaq calaqları, bağlantı boltları, düyün lövhələri) təxmini qayda ilə ölçülür: bolt, lövhə və ankerlərin möhkəmliyi yoxlanmayıb. Meydançanın və məhəccərin bərkidilməsi siyahıda yoxdur.',
  frame: 'Birləşmələr təxmini qayda ilə ölçülür: bolt, lövhə, qaynaq və ankerlərin möhkəmliyi yoxlanmayıb. Açılış çərçivələrinin və darvaza tirinin bərkidilməsi siyahıda yoxdur.',
};
function about(spec) {
  if (spec.kind === 'tower') {
    return 'Qüllədə külək yükü, özül və ankerlər həlledicidir: bunlar hesablanmayıb.'
      + (spec.base < spec.height / 8 ? ' Dayaq eni hündürlüyün 1/8-dən azdır: belə qüllə adətən dartqı kanatları tələb edir.' : '')
      + (spec.ladder && !spec.cage ? ' Nərdivanda düşmədən qoruma yoxdur.' : '')
      + (spec.ladder && spec.height > 10 ? ' Hündür nərdivanda aralıq dincəlmə meydançaları lazım ola bilər: qurulmur, yerli təhlükəsizlik normasına baxın.' : '');
  }
  if (spec.kind !== 'container') return spec.cladding !== 'none' ? 'Örtük panelinin aşırımı və qar-külək yükü yoxlanmayıb: istehsalçının cədvəli ilə seçilir. Örtüyün çəkisi polada daxil deyil.' : '';
  return 'Taxta döşəmə, qapı furniturası və künc tökmələri çəkiyə daxil deyil: real boş konteyner daha ağırdır.'
    + (spec.cols > 1 ? ' Konteynerin yan divarı yükdaşıyandır: yan-yana konteynerlərin arasındakı divarlar çıxarılıb, açılışların gücləndirilməsi mühəndis hesabı tələb edir.' : '');
}

/** How much longer the folded sheet is than the wall it covers. */
const unfolded = (depth) => (2 * (CORRUGATION.period / 2 - CORRUGATION.slope) + 2 * Math.hypot(CORRUGATION.slope, depth)) / CORRUGATION.period;

/**
 * Containers side by side (cols) and stacked (levels), each with its own frame (posts, rails, floor cross members) and corrugated
 * sheets (clad.js's surfaces: folded along `run`, the folds going into the box, windows and doors cut out). Where two stand side by
 * side their walls are out, to make one room. Windows in the long outer walls, doors (and glass, when asked) in the front ends.
 */
function buildContainers(s, notes) {
  const W = ISO.width, L = ISO.length[s.size], H = s.hc ? ISO.highCube : ISO.height;
  const { members, add, ph, pb } = gather(s);
  const post = ph('post'), rail = ph('bottomRail'), top = ph('topRail'), end = ph('endRail');
  const sheets = [];
  const sheet = (name, o, run, rise, into, t, depth, holes = []) => {
    const width = len(run), period = width / Math.max(1, Math.round(width * 1000 / CORRUGATION.period));   // whole folds
    for (const p of surface({ name, group: 'sheet', o: P(...o), run: unit(run), rise: unit(rise), out: into, width, top: len(rise), holes, t: t / 1000, kg: unfolded(depth) * t / 1000 * STEEL,
      fold: { period, slope: period * CORRUGATION.slope / CORRUGATION.period, depth: depth / 1000 } })) sheets.push({ id: `S${sheets.length + 1}`, ...p, t, depth });
  };
  const pieces = [], openings = [], half = pb('trimmer') / 2;
  let round = 0;
  const open = opener(pieces, openings, (h, w, tall) => { round += 2 * (w + tall); });
  /** An outer wall with openings: the sheet, what stands in them, and the frame round them inside the sheet. */
  const wall = (name, o, run, rise, into, t, depth, holes) => {
    const u = unit(run), high = len(rise), off = depth / 1000 + t / 1000 + half;
    sheet(name, o, run, rise, into, t, depth, holes);
    open({ o, run: u, rise: [0, 0, 1], out: into, deep: depth / 1000 }, holes, name);
    trimOpenings(add, 'trimmer', half, holes, [], (a, z) => P(o[0] + u[0] * a + into[0] * off, o[1] + u[1] * a + into[1] * off, o[2] + z), into, () => high + 0.1);
  };
  const windows = planWindows({ n: s.windows, w: s.winW, bay: L - 2 * post, free: [0] });
  if (windows.left) notes.push(`Hər yan divarda ${windows.left} pəncərəyə yer qalmadı`);
  if (s.doors > s.cols) notes.push(`${s.doors - s.cols} qapıya yer qalmadı: hər konteynerin ön ucunda bir qapı olur`);
  const sideHoles = windows.at.map((c) => ({ type: 'window', u0: c - s.winW / 2, u1: c + s.winW / 2, v0: s.sill, v1: s.sill + s.winH }));
  for (let l = 0; l < s.levels; l++) {
    for (let c = 0; c < s.cols; c++) {
      const x0 = c * W, x1 = x0 + W, z0 = l * H, z1 = z0 + H;
      for (const x of [x0 + post / 2, x1 - post / 2]) for (const y of [post / 2, L - post / 2]) add('post', P(x, y, z0), P(x, y, z1), [0, 1, 0]);
      for (const [edge, inward] of [[x0, 1], [x1, -1]]) {
        add('bottomRail', P(edge + inward * pb('bottomRail') / 2, post, z0 + rail / 2), P(edge + inward * pb('bottomRail') / 2, L - post, z0 + rail / 2), [0, 0, 1]);
        add('topRail', P(edge + inward * top / 2, post, z1 - top / 2), P(edge + inward * top / 2, L - post, z1 - top / 2), [0, 0, 1]);
      }
      for (const y of [end / 2, L - end / 2]) for (const z of [z0 + end / 2, z1 - end / 2]) add('endRail', P(x0 + post, y, z), P(x1 - post, y, z), [0, 0, 1]);
      const n = Math.round((L - 2 * post) / 0.4), hx = pb('bottomRail');
      for (let k = 1; k < n; k++) {
        const y = post + (L - 2 * post) * k / n;
        add('crossMember', P(x0 + hx, y, z0 + rail - ph('crossMember') / 2), P(x1 - hx, y, z0 + rail - ph('crossMember') / 2), [0, 0, 1]);
      }
      const zs = z0 + rail, hs = H - rail - top, long = [0, L - 2 * post, 0];
      if (c === 0) wall('Yan divar', [x0, post, zs], long, [0, 0, hs], [1, 0, 0], 1.6, 36, sideHoles);
      if (c === s.cols - 1) wall('Yan divar', [x1, post, zs], long, [0, 0, hs], [-1, 0, 0], 1.6, 36, sideHoles);
      const across = [W - 2 * post, 0, 0], he = H - 2 * end;
      const mid = (W - 2 * post) / 2, u0 = mid - DOOR.w / 2, u1 = mid + DOOR.w / 2, foot = rail - end;
      const door = l === 0 && c < s.doors ? [{ type: 'door', glass: s.glazed, u0, u1, v0: foot, v1: foot + DOOR.h }] : [];
      if (s.glazed) {   // glass in the front end, a door or two mullions in it
        const o = P(x0 + post, 0.02, z0 + end), y = 0.044 + half;
        pieces.push(...surface({ name: 'Şüşə vitraj', group: 'glass', o, run: [1, 0, 0], rise: [0, 0, 1], out: [0, 1, 0], width: 2 * mid, top: he, seams: [u0, u1], holes: door, t: 0.024, kg: 30 }));
        open({ o, run: [1, 0, 0], rise: [0, 0, 1], out: [0, 1, 0], deep: 0.024 }, door, 'Ön divar');
        const at = (u, z) => P(x0 + post + u, y, z0 + end + z);
        if (door.length) trimOpenings(add, 'trimmer', half, door, [], at, [0, 1, 0], () => he + 0.1);
        else for (const u of [u0 - half, u1 + half]) add('trimmer', at(u, 0), at(u, he), [0, 1, 0]);
      } else wall('Ön divar', [x0 + post, 0, z0 + end], across, [0, 0, he], [0, 1, 0], 2, 45, door);
      sheet('Qapı ucu', [x0 + post, L, z0 + end], across, [0, 0, he], [0, -1, 0], 2, 45);
      sheet('Dam', [x0 + top, post, z1], long, [W - 2 * top, 0, 0], [0, 0, -1], 2, 20);
      for (const y of [end, L - post]) sheet('Dam ucu', [x0 + post, y, z1], across, [0, post - end, 0], [0, 0, -1], 2, 0);   // flat, between the corner posts
    }
  }
  const cover = pieces.length ? { ...finish(pieces, openings), flashings: round ? [{ name: 'Açılış haşiyəsi', metres: r1(round) }] : [] } : null;
  const mass = massOf(members, [], sheets), width = s.cols * W, area = width * L * s.levels;
  return {
    spec: s, notes, members, plates: [], bolts: [], hardware: [], sheets,
    summary: {
      kind: s.kind, title: `${KINDS.container} ${s.cols}×${s.size}ft${s.hc ? ' HC' : ''}${s.levels > 1 ? `, ${s.levels} mərtəbə` : ''}`, span: r3(width), length: L, eave: r3(H * s.levels), ridge: r3(H * s.levels),
      containers: s.cols * s.levels, members: members.length, plates: 0, sheets: sheets.length, mass: Math.round(mass), floorArea: r1(area), kgPerM2: r1(mass / area),
      roofArea: r1(width * L), wallArea: r1(2 * (width + L) * H * s.levels), profiles: s.profiles, ...coverSummary(cover),
    },
    clad: cover,
  };
}

/** The longest piece rafters, a tower's legs and ladder sides are cut to, metres (stock lengths). */
const STOCK = { leg: 12, stringer: 6, rafter: 12 };
/**
 * A lattice tower on four legs: { height, base, top, panels, bracing: 'x' | 'k' | 'z', platform, ladder }. Angles all through: the legs with
 * their heels out, on every face a horizontal at each level and the bracing between them; at the top a deck with a railing, up the
 * front face (y = 0) a ladder to a hatch in the deck.
 */
function buildTower(s, notes) {
  const levels = towerLevels(s), H = s.height, mid = s.base / 2;
  const { members, add, ph } = gather(s);
  const half = (z) => (s.base + (s.top - s.base) * z / H) / 2;
  // the four corners, counter-clockwise from the front left, each with the depth direction that turns its angle's legs into the faces
  const CORNERS = [[-1, -1, [0, 1, 0]], [1, -1, [-1, 0, 0]], [1, 1, [0, -1, 0]], [-1, 1, [1, 0, 0]]];
  const at = (c, z) => P(mid + CORNERS[c][0] * half(z), mid + CORNERS[c][1] * half(z), z);
  const lean = Math.hypot(H, (s.base - s.top) / 2 * Math.SQRT2) / H;   // a leg's length for a metre of height

  const slender = Math.round(levels[1].z * lean / (0.195 * ph('leg')));
  if (slender > 125) notes.push(`Ayağın incəliyi ≈ ${slender} (120-dən çox): panel sayını artırın və ya daha böyük profil seçin`);

  const J = s.joints ? jointer({ profile }) : null;
  // angles all through and joints on: as it is bolted (tower.js); a tube in the lattice, or joints off: the centre lines
  const bolted = J && ['leg', 'horizontal', 'diagonal'].every((r) => profile(s.profiles[r])?.shape === 'L');
  if (bolted) lattice({ s, levels, at, depths: CORNERS.map((c) => c[2]), add, J, profile, stock: STOCK.leg });
  // the legs, in pieces no longer than the stock, joined at the levels
  else for (let from = 0; from < levels.length - 1;) {
    let to = from + 1;
    while (to < levels.length - 1 && (levels[to + 1].z - levels[from].z) * lean <= STOCK.leg) to++;
    CORNERS.forEach(([, , depth], c) => add('leg', at(c, levels[from].z), at(c, levels[to].z), depth));
    from = to;
  }

  // each face: its two corners, and the way out of it. Of two crossing braces one goes outside the face, the other inside
  const FACES = [[0, 1, [0, -1, 0]], [1, 2, [1, 0, 0]], [2, 3, [0, 1, 0]], [3, 0, [-1, 0, 0]]];
  const shift = ph('diagonal') / 2;
  if (!bolted) for (const [a, b, out] of FACES) {
    const brace = (p, q, side) => {
      const move = (v) => P(v[0] + out[0] * side * shift, v[1] + out[1] * side * shift, v[2]);
      add('diagonal', move(p), move(q), cross(out, unit(sub(q, p))));   // one leg of the angle flat on the face
    };
    for (let i = 0; i < levels.length - 1; i++) {
      const z0 = levels[i].z, z1 = levels[i + 1].z;
      add('horizontal', at(a, z1), at(b, z1), [0, 0, -1]);
      if (s.bracing === 'k') {
        const top = at(a, z1).map((v, k) => (v + at(b, z1)[k]) / 2);
        brace(at(a, z0), top, 1); brace(at(b, z0), top, 1);
      } else if (s.bracing === 'z') {
        if (i % 2) brace(at(b, z0), at(a, z1), 1); else brace(at(a, z0), at(b, z1), 1);
      } else {
        brace(at(a, z0), at(b, z1), 1); brace(at(b, z0), at(a, z1), -1);
      }
    }
  }

  const sheets = [];
  const over = 0.8, hatch = 0.4;                                        // the deck's overhang, half the hatch's width
  const zDeck = H + ph('horizontal') / 2 + ph('deckBeam');
  if (s.platform) {
    const hb = ph('deckBeam') / 2, z = zDeck - hb, r = s.top / 2 + over, lo = mid - r, hi = mid + r;
    for (const y of [lo, hi]) add('deckBeam', P(lo, y, z), P(hi, y, z), [0, 0, 1]);
    const bf = (profile(s.profiles.deckBeam)?.b || 0) / 1000 / 2;
    // the joists: at the two sides, at the hatch, and between them at most 0.6 m apart
    const between = Math.max(1, Math.ceil((r - hatch) / 0.6));
    for (let k = 0; k <= between; k++) for (const side of [-1, 1]) {
      const x = mid + side * (hatch + (r - hatch) * k / between);
      add('deckBeam', P(x, lo + bf, z), P(x, hi - bf, z), [0, 0, 1]);
    }
    const plate = (name, x0, x1, y0, y1) => {
      for (const p of surface({ name, group: 'deck', o: P(x0, y0, zDeck), run: [1, 0, 0], rise: [0, 1, 0], out: [0, 0, 1], width: x1 - x0, top: y1 - y0, t: 0.004, kg: 0.004 * STEEL })) sheets.push({ id: `S${sheets.length + 1}`, ...p, t: 4, depth: 0 });
    };
    plate('Meydança döşəməsi', lo, mid - hatch, lo, hi);
    plate('Meydança döşəməsi', mid + hatch, hi, lo, hi);
    plate('Meydança döşəməsi', mid - hatch, mid + hatch, lo + over, hi);   // the hatch is open in front of it
    const n = Math.max(1, Math.ceil(2 * r / 1.2)), inset = ph('railing') / 2, a = lo + inset, b = hi - inset, zr = zDeck + 0.004;
    const ring = [[a, a, 1, 0], [b, a, 0, 1], [b, b, -1, 0], [a, b, 0, -1]];
    for (const [x, y, dx, dy] of ring) {
      const inward = [-dy, dx, 0], end = [x + dx * (b - a), y + dy * (b - a)];
      for (let k = 0; k < n; k++) add('railing', P(x + dx * (b - a) * k / n, y + dy * (b - a) * k / n, zr), P(x + dx * (b - a) * k / n, y + dy * (b - a) * k / n, zr + 1.1), inward);
      for (const h of [0.55, 1.1]) add('railing', P(x, y, zr + h), P(...end, zr + h), [0, 0, -1]);
    }
  }
  if (s.ladder) {
    const off = 0.2, end = s.platform ? zDeck + 1.1 : H;                // over the deck, to hold on to
    const face = (z) => mid - half(Math.min(z, H)) - off;
    for (const side of [-1, 1]) {
      const x = mid + side * 0.2;
      const run = (z0, z1) => {
        const n = Math.max(1, Math.ceil(Math.hypot(z1 - z0, face(z1) - face(z0)) / STOCK.stringer));
        for (let k = 0; k < n; k++) { const a = z0 + (z1 - z0) * k / n, b = z0 + (z1 - z0) * (k + 1) / n; add('stringer', P(x, face(a), a), P(x, face(b), b), side < 0 ? [0, 1, 0] : [-1, 0, 0]); }
      };
      run(0, H);
      if (end > H) run(H, end);
    }
    for (let z = 0.3; z <= Math.min(end, s.platform ? zDeck : H) + 1e-6; z += 0.3) add('rung', P(mid - 0.2, face(z), z), P(mid + 0.2, face(z), z), [0, 0, 1]);
    if (bolted) ladderBrackets({ s, levels, J, members, face, mid, profile });
    if (s.cage) ladderCage({ add, face, mid, from: CAGE.from, to: s.platform ? zDeck - ph('deckBeam') - 0.1 : H, profile, s });
  }

  const feet = members.filter((m) => m.role === 'leg' && m.a[2] === 0);
  if (J) feet.forEach((m) => J.base(m));
  const { plates, bolts, hardware } = J ? J.done() : { plates: feet.map((m) => basePlate(m.id, m.profile)), bolts: [], hardware: [] };
  members.forEach((m) => measure(m, profile(m.profile)));
  const mass = massOf(members, plates, sheets);
  return {
    spec: s, notes, members, plates, bolts, hardware, sheets,
    summary: {
      kind: s.kind, title: `${KINDS.tower} ${H} m`, span: s.base, length: s.base, height: H, top: s.top, panels: levels.length - 1, eave: 0, ridge: H,
      members: members.length, plates: plates.length, sheets: sheets.length, mass: Math.round(mass), floorArea: s.platform ? r1((s.top + 2 * over) ** 2) : 0,
      kgPerM: r1(mass / H), bolts: boltCount(bolts), profiles: s.profiles,
    },
  };
}

const OPENINGS = { window: 'Pəncərə', door: 'Qapı', gate: 'Darvaza' };
/** The workshop's list: one row per role, profile and cut length (mm), with the count and the mass; totals per profile. */
export function cutList(hall) {
  const rows = new Map();
  for (const m of hall.members) {
    const mm = Math.round(m.length * 1000);
    const cuts = (m.angles || [0, 0]).map((a) => (a < 0.05 ? 0 : a)).sort((a, b) => b - a), key = `${m.role}|${m.profile}|${mm}|${cuts}`;   // degrees off square
    const r = rows.get(key) || { role: m.role, roleName: ROLES[m.role], profile: m.profile, length: mm, cuts, count: 0, ids: [], kgEach: 0 };
    r.count++;
    if (r.ids.length < 6) r.ids.push(m.id);
    r.kgEach = Math.round((m.net ?? m.length) * (profile(m.profile)?.kg || 0) * 10) / 10;
    rows.set(key, r);
  }
  const list = [...rows.values()].map((r) => ({ ...r, kg: Math.round(r.kgEach * r.count * 10) / 10 }))
    .sort((a, b) => Object.keys(ROLES).indexOf(a.role) - Object.keys(ROLES).indexOf(b.role) || b.length - a.length);
  const byProfile = new Map();
  for (const r of list) {
    const p = byProfile.get(r.profile) || { profile: r.profile, pieces: 0, metres: 0, kg: 0 };
    p.pieces += r.count; p.metres += r.length * r.count / 1000; p.kg += r.kg;
    byProfile.set(r.profile, p);
  }
  const plates = new Map();
  for (const p of hall.plates) {
    const size = `${p.w}×${p.l}×${p.t}`, name = p.name || 'Baza plitəsi', holes = p.holes?.length || 0, key = `${name}|${size}|${holes}|${p.poly?.length || 4}|${p.kg}`;
    const x = plates.get(key) || { name, size, holes: holes ? `${holes}×Ø${p.holes[0].d}` : '', count: 0, kg: 0 };
    x.count++; x.kg += p.kg;
    plates.set(key, x);
  }
  const sheets = new Map();
  for (const p of hall.sheets || []) {
    const key = `${p.name}|${p.w}×${p.h}×${p.t}`;
    const x = sheets.get(key) || { name: p.name, size: `${p.w}×${p.h}×${p.t}`, count: 0, area: 0, kg: 0 };
    x.count++; x.area = r1(x.area + p.area); x.kg = r1(x.kg + p.kg);
    sheets.set(key, x);
  }
  const boltSets = new Map();
  for (const b of hall.bolts || []) {
    const key = `${b.kind}|${b.d}|${b.len}|${b.grade}`, x = boltSets.get(key) || { kind: b.kind, name: b.kind === 'anchor' ? 'Anker' : 'Bolt', size: `M${b.d}×${b.len}`, grade: b.grade, count: 0, kg: 0 };
    x.count += b.count; x.kg += b.kg;
    boltSets.set(key, x);
  }
  // the cladding, apart from the steel: panels by name and size as ordered, the openings by kind and size
  const group = (list, keyOf, make) => { const m = new Map(); for (const p of list) { const k = keyOf(p), x = m.get(k) || make(p); x.count++; if (p.area) { x.area = r1(x.area + p.area); x.kg = r1(x.kg + p.kg); } m.set(k, x); } return [...m.values()]; };
  const clad = hall.clad && {
    panels: group(hall.clad.panels, (p) => `${p.name}|${p.w}|${p.h}`, (p) => ({ name: p.name, w: p.w, h: p.h, count: 0, area: 0, kg: 0 })).sort((a, b) => a.name.localeCompare(b.name) || b.h - a.h || b.w - a.w),
    openings: group(hall.clad.openings, (o) => `${o.type}|${o.glass}|${o.w}|${o.h}`, (o) => ({ type: o.type, name: OPENINGS[o.type] + (o.type === 'door' && o.glass ? ' (şüşəli)' : ''), w: o.w, h: o.h, count: 0 })),
    flashings: hall.clad.flashings, area: hall.clad.area, kg: hall.clad.kg,
  };
  const profiles = [...byProfile.values()].map((p) => ({ ...p, metres: Math.round(p.metres * 100) / 100, kg: Math.round(p.kg) }));
  const plateList = [...plates.values()].map((p) => ({ ...p, kg: r1(p.kg) }));
  const sheetList = [...sheets.values()];
  return { rows: list, profiles, plates: plateList, sheets: sheetList, bolts: [...boltSets.values()].map((b) => ({ ...b, kg: r1(b.kg) })).sort((a, b) => a.name.localeCompare(b.name) || b.kg - a.kg), hardware: hall.hardware || [], clad: clad || null, kg: Math.round([profiles, plateList, sheetList].flat().reduce((a, p) => a + p.kg, 0)) };
}
