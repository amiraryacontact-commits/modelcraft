/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Render's own engine (the add-on package app/dravo/addons/render), no DOM and no three.js: the places there are, the
 * light of an hour of the day (for the studio), where a camera stands, how it travels.
 *
 *   WORLDS                              the places: { icon, ground } for the studio, { icon, photo, group, moment, weathers } for a real one
 *                                       (photo.js: a 360° photograph with its own light)
 *   WEATHERS · weathersOf(world)        the weathers there are, and those a place can be seen in
 *   facing(face, eye, target)           the turn that puts a part of a photograph behind the model
 *   placeAt(id, { moment, weather, night }, has)   the nearest place that has them
 *   siteOf(box) · siteFits(a, b)        { center: [x, y], floor, half: [x, y], clear }: the model's middle and half sizes, the height it stands at, the radius kept free round it
 *   lightAt(altitude, { cloud, power, turn, exposure }) → a light in the form Realistik takes (dravo-realistic.js SKY_PRESETS)
 *   MOMENTS · hourFor(sun, moment)      the hour at which the sun stands where that moment has it
 *   PERSON · SPOTS · spot(id, box, opts) a camera that sees the whole box: { eye, target, fov }; from a side: a person's, 50 m from the model's middle
 *   circleOf(box, aspect) · keepIn(eye, circle, ground)   the circle round the model no camera leaves, a drone neither
 *   sunBehind(dir, eye, target)         the turn of the sun that lights the side the camera sees
 *   travel(kind, box, opts) → at(t)     a camera path, t 0…1: orbit, rise, or through given cameras
 *   pictureSize(shape, long, view) · fovFor(fov, viewAspect, aspect)
 */
import { sunPosition } from '../../../sun.js';
import { corners, fitDistance, readyCamera } from '../../../render/ready-cams.js';

/** The studio is made; every other place is a photograph of one that exists (Baku: drawn from its map, devshell/places/baku). The light of a photograph is the moment it was taken. */
export const WORLDS = Object.freeze({
  blank: { icon: 'ti-photo', ground: 'studio_matte' },
  meadow: { icon: 'ti-plant-2', photo: 'meadow_2', group: 'field', moment: 'morning' },
  dawn: { icon: 'ti-sunrise', photo: 'spruit_sunrise', group: 'field', moment: 'golden' },
  garden: { icon: 'ti-home', photo: 'suburban_garden', group: 'garden', moment: 'noon' },
  forest: { icon: 'ti-trees', photo: 'lilienstein', group: 'wood', moment: 'morning' },
  park: { icon: 'ti-tree', photo: 'je_gray_02', group: 'wood', moment: 'afternoon' },
  mountain: { icon: 'ti-mountain', photo: 'alps_field', group: 'hills', moment: 'afternoon' },
  highland: { icon: 'ti-cloud', photo: 'champagne_castle_1', group: 'hills', moment: 'golden' },
  seaside: { icon: 'ti-beach', photo: 'spiaggia_di_mondello', group: 'sea', moment: 'afternoon' },
  shore: { icon: 'ti-sunset-2', photo: 'umhlanga_sunrise', group: 'sea', moment: 'golden' },
  baku: { icon: 'ti-flame', photo: 'baku_bulvar', group: 'city', moment: 'morning', town: 'baku', face: 0.974 },
  bakuold: { icon: 'ti-building-castle', photo: 'baku_icheri', group: 'city', moment: 'morning', town: 'baku', face: 0.164 },
  bakubay: { icon: 'ti-ripple', photo: 'baku_buxta', group: 'city', moment: 'afternoon', town: 'baku', face: 0.141 },
  bakunight: { icon: 'ti-flame', photo: 'baku_night', group: 'city', moment: 'night', town: 'baku', face: 0.974 },
  urban: { icon: 'ti-building-skyscraper', photo: 'docklands_02', group: 'city', moment: 'afternoon' },
  berlin: { icon: 'ti-building-monument', photo: 'reichstag_1', group: 'city', moment: 'cloudy', weathers: ['clear', 'rain'], face: 0.823 },
  rome: { icon: 'ti-building-arch', photo: 'circus_maximus_2', group: 'city', moment: 'afternoon' },
  amsterdam: { icon: 'ti-building-community', photo: 'museumplein', group: 'city', moment: 'golden' },
  capetown: { icon: 'ti-building', photo: 'green_point_park', group: 'city', moment: 'afternoon' },
  winter: { icon: 'ti-snowflake', photo: 'passendorf_snow', group: 'field', moment: 'morning', weathers: ['winter'] },
  snowhill: { icon: 'ti-mountain', photo: 'snowy_hillside', group: 'hills', moment: 'afternoon', weathers: ['winter', 'snow'] },
  snowpark: { icon: 'ti-christmas-tree', photo: 'snowy_park_01', group: 'garden', moment: 'cloudy', weathers: ['snow', 'winter'] },
  icelake: { icon: 'ti-sunset-2', photo: 'winter_lake_01', group: 'sea', moment: 'golden', weathers: ['winter'] },
  rainfield: { icon: 'ti-cloud-rain', photo: 'overcast_soil', group: 'field', moment: 'cloudy', weathers: ['rain', 'fog'] },
  mist: { icon: 'ti-mist', photo: 'misty_farm_road', group: 'garden', moment: 'cloudy', weathers: ['fog', 'rain'] },
  moon: { icon: 'ti-moon', photo: 'moonlit_golf', group: 'garden', moment: 'night', weathers: ['clear', 'winter'] },
  evening: { icon: 'ti-haze', photo: 'dikhololo_night', group: 'field', moment: 'dusk' },
  nightmist: { icon: 'ti-haze', photo: 'kloppenheim_04', group: 'field', moment: 'night', weathers: ['fog', 'rain', 'snow'] },
  nightcity: { icon: 'ti-building-skyscraper', photo: 'shanghai_bund', group: 'city', moment: 'night', weathers: ['clear', 'rain'], face: 0.6 },
});
/**
 * The weather a place is seen in: 'winter' snow lies, 'snow' it falls too, 'rain', 'fog'. A photograph's sky is what it is: it
 * carries only the weathers that go with it (weathers, 'clear' when it names none); a person's own photograph carries any.
 */
export const WEATHERS = Object.freeze(['clear', 'winter', 'snow', 'rain', 'fog']);
export const weathersOf = (world) => (!world?.photo ? ['clear'] : world.group === 'own' ? WEATHERS : world.weathers || ['clear']);
/** What a place is known by is looked at (face: where it is in the photograph, 0 … 1 round it), where the light has no side of its own: the turn for a camera. */
export const facing = (face, eye, target) => { const a = -(Math.atan2(target[1] - eye[1], target[0] - eye[0]) + (face - 0.5) * 2 * Math.PI) * (180 / Math.PI); return Math.round((((a + 180) % 360) + 360) % 360 - 180); };
/** Dark enough for the lamps to be lit. */
export const isNight = (world) => ['night', 'dusk'].includes(world?.moment);
/** The hours apart two moments are, for the nearest light a kind of place has. */
const DAY = { morning: 0, noon: 1, cloudy: 1.2, afternoon: 1.4, golden: 3, dusk: 4, night: 4.6 };
/**
 * The place nearest to `id` that has what is wanted: { moment, weather, night }. The same one when it has it, else one of its town, of its kind,
 * else any; has(id): whether a place is on this computer. The studio has every hour, but no weather and no night of its own.
 */
export function placeAt(id, { moment, weather, night } = {}, has = () => true) {
  const w = WORLDS[id], dark = night ?? (moment ? isNight({ moment }) : isNight(w)), want = weather || 'clear';
  if (!w?.photo && want === 'clear') return id;
  const fits = (k) => WORLDS[k].photo && has(k) && isNight(WORLDS[k]) === dark && weathersOf(WORLDS[k]).includes(want);
  const far = (k) => (w.town && WORLDS[k].town === w.town ? -10 : WORLDS[k].group === w.group ? 0 : 10) + (moment in DAY ? Math.abs(DAY[WORLDS[k].moment] - DAY[moment]) : k === id ? -1 : 0) + weathersOf(WORLDS[k]).indexOf(want) * 0.1;
  return Object.keys(WORLDS).filter(fits).reduce((best, k) => (best == null || far(k) < far(best) - 1e-9 ? k : best), fits(id) ? id : null) ?? id;
}

const RAD = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const blend = (a, b, t) => [0, 1, 2].map((k) => mix(a[k], b[k], t));

/** The same numbers for the same seed, everywhere. */
export function random(seed) {
  let a = seed >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The height people stand at: the ground (z 0) when the model goes down into it (a foundation, a cellar), else the model's underside. */
export const floorOf = (box) => (box.min[2] < 0 && box.max[2] > 0 ? 0 : box.min[2]);
/** The free radius a model needs round its middle: its half diagonal and room to walk. */
export function siteOf(box) {
  const w = box.max[0] - box.min[0], d = box.max[1] - box.min[1], r = Math.hypot(w, d) / 2;
  return { half: [w / 2, d / 2], center: [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2], floor: floorOf(box), clear: r + Math.max(3, r * 0.3) };
}
/** Whether a world built for one site still fits another (the model moved a little or grew within its free place). */
export const siteFits = (a, b) => !!a && !!b && Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1]) < a.clear * 0.2 && Math.abs(a.floor - b.floor) < 0.02 && b.clear < a.clear * 1.15 && b.clear > a.clear * 0.6 && a.half.every((v, i) => b.half[i] < v + 0.3);

// ---- the light of an hour ----
const L = (zenith, horizon, ground, grad, sunColor, sunIntensity, hemiSky, hemiGround, hemiIntensity, envIntensity, exposure) => ({ zenith, horizon, ground, grad, sunColor, sunIntensity, hemiSky, hemiGround, hemiIntensity, envIntensity, exposure });
/** By the sun's height over the horizon, degrees. Under it the "sun" is the moon. */
const HOURS = [
  [-12, L([0.035, 0.05, 0.10], [0.07, 0.09, 0.15], [0.03, 0.03, 0.04], ['#060a16', '#0d1526', '#182238', '#10131b'], 0x9db8ff, 0.6, 0x3a4c78, 0x14161d, 0.35, 2.6, 1.5)],
  [-4, L([0.16, 0.20, 0.34], [0.42, 0.36, 0.46], [0.08, 0.09, 0.12], ['#16213f', '#3b4a74', '#a5849a', '#2a2b35'], 0x9fb4ee, 0.5, 0x5d79b3, 0x262933, 0.45, 2.2, 1.4)],
  [3, L([0.40, 0.46, 0.62], [1.0, 0.68, 0.44], [0.24, 0.20, 0.17], ['#34507f', '#8d86a6', '#f0a878', '#84705e'], 0xffa866, 4.0, 0xf2c6a4, 0x5f5044, 0.5, 0.55, 1.35)],
  [13, L([0.52, 0.60, 0.76], [1.0, 0.86, 0.70], [0.30, 0.26, 0.22], ['#4a72ad', '#a3b3cc', '#f2d6b4', '#a89681'], 0xffd4a0, 4.8, 0xf3dfca, 0x76685a, 0.5, 0.54, 1.15)],
  [35, L([0.62, 0.74, 0.90], [0.90, 0.95, 1.0], [0.36, 0.34, 0.31], ['#5f94d3', '#b1d0ee', '#e6eef6', '#cfc9be'], 0xfff3e2, 5.0, 0xdce8f8, 0x8b8273, 0.5, 0.54, 1.0)],
  [70, L([0.60, 0.74, 0.92], [0.90, 0.95, 1.0], [0.38, 0.36, 0.33], ['#4f8ad2', '#a5caee', '#e3edf7', '#cfc9be'], 0xfffaf2, 5.2, 0xdce8f8, 0x8b8273, 0.5, 0.56, 0.96)],
];
const DULL = L([0.66, 0.69, 0.73], [0.80, 0.82, 0.84], [0.34, 0.34, 0.33], ['#9aa4af', '#b9c0c8', '#d3d7da', '#b5b2ac'], 0xf2f4f8, 0.35, 0xdfe5ec, 0x8d8a83, 1.0, 0.95, 1.06);
const hexNum = (h) => (typeof h === 'string' ? parseInt(h.slice(1), 16) : h);
const mixHex = (a, b, t) => { const x = hexNum(a), y = hexNum(b); return [16, 8, 0].reduce((s, k) => s | (Math.round(mix((x >> k) & 255, (y >> k) & 255, t)) << k), 0); };
const css = (n) => `#${n.toString(16).padStart(6, '0')}`;
function mixLight(a, b, t) {
  const o = {};
  for (const k of Object.keys(a)) o[k] = k === 'grad' ? a.grad.map((c, i) => css(mixHex(c, b.grad[i], t))) : Array.isArray(a[k]) ? blend(a[k], b[k], t) : /Color|Sky|Ground$/.test(k) ? mixHex(a[k], b[k], t) : mix(a[k], b[k], t);
  return o;
}
export function lightAt(altitude, { cloud = 0, power = 1, turn = 0, exposure = 1 } = {}) {
  let i = 0;
  while (i < HOURS.length - 2 && HOURS[i + 1][0] < altitude) i++;
  const o = mixLight(HOURS[i][1], HOURS[i + 1][1], clamp((altitude - HOURS[i][0]) / (HOURS[i + 1][0] - HOURS[i][0]), 0, 1));
  // clouds take the sun away and leave an even grey, as bright as the hour is
  const day = smooth(-8, 20, altitude), grey = mixLight(HOURS[0][1], DULL, day), l = mixLight(o, grey, clamp(cloud, 0, 1) * 0.92);
  return { ...l, sunIntensity: l.sunIntensity * power, exposure: l.exposure * exposure, turn, night: 1 - smooth(-5, 5, altitude) };
}

/** The moments of a day, by where the sun stands: [its height, before or after noon]. */
export const MOMENTS = Object.freeze({ morning: [16, 'am'], noon: [90, 'pm'], afternoon: [34, 'pm'], golden: [7, 'pm'], dusk: [-4, 'pm'], night: [-25, 'pm'] });
export function hourFor(sun, moment) {
  const [want, half] = MOMENTS[moment] || MOMENTS.afternoon, alt = (h) => sunPosition({ ...sun, hour: h }).altitude;
  let noon = 12;
  for (let h = 9; h <= 16; h += 0.1) if (alt(h) > alt(noon)) noon = h;
  let best = noon;
  for (let h = noon; half === 'am' ? h >= 0 : h < 24; h += half === 'am' ? -0.05 : 0.05) if (Math.abs(alt(h) - want) < Math.abs(alt(best) - want)) best = h;
  return Math.round(best * 20) / 20;
}

// ---- the camera ----
/** A person looking at a building: how far from its middle and how high their eyes are (m), and the lens (mm) that sees as they do. */
export const PERSON = Object.freeze({ away: 50, eye: 1.65, lens: 50, widest: 54 });   // widest: the most it opens (degrees) to see a big building from there
/** Smaller than this (m) is a thing, not a building: the camera goes as near as it takes to see it whole. */
const THING = 4;
/** Where a camera can stand: the side it is on (degrees from the front, to the right), how far up it looks from. */
export const SPOTS = Object.freeze({ corner: [38], corner2: [-38], front: [0], back: [180], left: [-90], right: [90], drone: [32, 26], top: [18, 58], inside: null });
/**
 * The circle round a model's middle that no camera leaves, nor the dome over it: from further away a place is no longer seen as a
 * person there sees it. 50 m; wider only for a building that is not seen whole from there with the lens opened. → { center, r }
 */
export function circleOf(box, aspect = 1.6) {
  const c = [0, 1].map((k) => (box.min[k] + box.max[k]) / 2), floor = floorOf(box), t = [...c, floor + Math.max(PERSON.eye, (box.max[2] - floor) * 0.36)];
  return { center: [...c, floor], r: Math.max(PERSON.away, ...Object.values(SPOTS).filter((s) => s?.length === 1).map(([side]) => fitDistance(corners(box), t, [Math.sin(side * RAD), -Math.cos(side * RAD), 0], PERSON.widest, aspect) * 1.2)) };
}
/** The nearest place to eye inside the circle's dome and over the ground (ground(x, y): m over the floor). */
export function keepIn(eye, { center: c, r }, ground = () => 0) {
  const d = [0, 1, 2].map((k) => eye[k] - c[k]), l = Math.hypot(...d), k = l > r * 1.004 ? r / l : 1, out = k === 1 ? [...eye] : d.map((v, i) => c[i] + v * k);
  const low = c[2] + ground(out[0], out[1]) + 0.5;
  if (out[2] < low) { out[2] = low; const h = Math.hypot(out[0] - c[0], out[1] - c[1]); if (h > r) { out[0] = c[0] + ((out[0] - c[0]) * r) / h; out[1] = c[1] + ((out[1] - c[1]) * r) / h; } }
  return out;
}
export function spot(id, box, { fov = 35, aspect = 1.6 } = {}) {
  if (!(id in SPOTS)) throw new Error(`position: ${Object.keys(SPOTS).join(', ')}`);
  if (id === 'inside') { const c = readyCamera('inside', box, { aspect }); return { eye: c.eye, target: c.target, fov: c.fov }; }
  const [side, up = 0] = SPOTS[id], a = side * RAD, e = up * RAD, c = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2);
  if (up) {
    const d = [Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)], { r } = circleOf(box, aspect), away = (f) => fitDistance(corners(box), c, d, f, aspect) * 1.25;
    while (fov < PERSON.widest && away(fov) > r) fov = Math.min(PERSON.widest, fov + 1);
    const k = Math.min(r, away(fov)); 
    return { eye: c.map((v, i) => v + d[i] * k), target: c, fov };
  }
  // at a person's eye height (lower for a small thing), looking level so that walls stay upright, with room above for the sky;
  // as far as a person stands to see a building; one too big for the lens there opens the lens, then moves the camera away
  const big = Math.max(...[0, 1, 2].map((i) => box.max[i] - box.min[i])) >= THING, floor = floorOf(box), eye = big ? PERSON.eye : Math.min(PERSON.eye, Math.max((box.max[2] - floor) * 0.62, 0.04));
  const t = [c[0], c[1], floor + Math.max(eye, (box.max[2] - floor) * 0.36)], d = [Math.sin(a), -Math.cos(a), 0], away = (f) => fitDistance(corners(box), t, d, f, aspect) * (big ? 1.2 : 1.32);
  if (big) while (fov < PERSON.widest && away(fov) > PERSON.away) fov = Math.min(PERSON.widest, fov + 1);
  const k = big ? Math.max(PERSON.away, away(fov)) : away(fov);
  return { eye: [t[0] + d[0] * k, t[1] + d[1] * k, floor + eye], target: t, fov };
}

/** How far to turn the sun round the model so that it lights what the camera sees: over its shoulder, from the left or the right, whichever is nearer. */
export function sunBehind(sunDir, eye, target, off = 27) {
  const sunAt = Math.atan2(sunDir[1], sunDir[0]) / RAD, camAt = Math.atan2(eye[1] - target[1], eye[0] - target[0]) / RAD, norm = (d) => ((d + 540) % 360) - 180;
  return Math.round([-off, off].map((o) => norm(sunAt - camAt - o)).sort((a, b) => Math.abs(a) - Math.abs(b))[0]);   // the light turns clockwise
}

/** A camera path: 'orbit' (round the model), 'rise' (from the ground up to a drone's height) or 'scenes' (through `cams`). */
export function travel(kind, box, { from, cams = [], turn = 360 } = {}) {
  if (kind === 'scenes') {
    if (cams.length < 2) throw new Error('scenes: at least two saved scenes');
    return (t) => {
      const u = clamp(t, 0, 1) * (cams.length - 1), i = Math.min(cams.length - 2, Math.floor(u)), f = smooth(0, 1, u - i), a = cams[i], b = cams[i + 1];
      return { eye: blend(a.eye, b.eye, f), target: blend(a.target, b.target, f), fov: mix(a.fov, b.fov, f) };
    };
  }
  const c = [0, 1].map((k) => (box.min[k] + box.max[k]) / 2), dx = from.eye[0] - c[0], dy = from.eye[1] - c[1], r = Math.max(0.01, Math.hypot(dx, dy)), a0 = Math.atan2(dy, dx);
  if (kind === 'orbit') return (t) => { const a = a0 + turn * RAD * t; return { eye: [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, from.eye[2]], target: [c[0], c[1], from.target[2]], fov: from.fov }; };
  if (kind === 'rise') {   // over a dome: up to a drone's height, never further from the model's middle than it began
    const floor = floorOf(box), h = Math.max(0, from.eye[2] - floor), R = Math.hypot(r, h), e0 = Math.asin(h / R), e1 = Math.max(e0, 33 * RAD);
    return (t) => { const f = smooth(0, 1, t), a = a0 + 50 * RAD * f, e = mix(e0, e1, f); return { eye: [c[0] + Math.cos(a) * R * Math.cos(e), c[1] + Math.sin(a) * R * Math.cos(e), floor + R * Math.sin(e)], target: [c[0], c[1], from.target[2]], fov: from.fov }; };
  }
  throw new Error('path: orbit, rise, scenes');
}

// ---- the picture ----
export const SHAPES = Object.freeze({ view: 0, '16:9': 16 / 9, '3:2': 1.5, '4:3': 4 / 3, '1:1': 1, '4:5': 0.8, '9:16': 9 / 16 });
export const QUALITY = Object.freeze({ draft: 48, good: 192, best: 768 });
/** The picture's pixels: its long side and its shape ('view': the screen's). Even numbers, for the videos. */
export function pictureSize(shape, long, viewAspect) {
  const a = SHAPES[shape] || viewAspect || 1.6, side = clamp(Math.round(long) || 1920, 64, 4096), e = (v) => Math.max(2, Math.round(v / 2) * 2);
  return a >= 1 ? { w: e(side), h: e(side / a) } : { w: e(side * a), h: e(side) };
}
/** The picture is always inside what the screen shows: one wider than the screen keeps its width, not its height. */
export const fovFor = (fov, viewAspect, aspect) => (aspect <= viewAspect ? fov : (2 * Math.atan((Math.tan((fov * RAD) / 2) * viewAspect) / aspect)) / RAD);
