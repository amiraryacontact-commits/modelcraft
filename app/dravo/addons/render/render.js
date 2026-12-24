/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Render (the add-on package app/dravo/addons/render, addon.json): finished pictures and videos of the model, in
 * Dravo's one scene. Nothing is sent anywhere: the place (photo.js: a 360° photograph) stands round the model in the Realistik view
 * (dravo-realistic.js), which draws it live and path traces it; this add-on gives it the place, the light of an hour and the
 * camera, and asks it for pictures at any size. The place is never part of the model or its file.
 *
 *   open() · leave() · set(opts) · look(opts) · picture(opts) · film(opts) · stop() · state()        (ai.js drives these)
 */
import * as THREE from 'three';
import { dravo } from '../../kernel.js';
import { iconEl } from '../../../dravo-core.js';
import { cleanScene, worldTriangles } from '../../../model.js';
import { sunPosition } from '../../../sun.js';
import { createVideoSink, videoSupport } from '../../../render/video.js';
import * as E from './engine.js';
import { footprint } from './flora.js';
import { loadPlace, placeBook, thumbOf } from './photo.js';
import { createFall } from './fall.js';
import { OWN_TYPES, addOwn, ownId, ownPlaces, removeOwn } from './own.js';
import { words, say } from './words.js';
import { registerRenderAi } from './ai.js';

export const RENDER_NAME = 'Dravo Render';
const KEY = 'dravo-render';
/** What the person set, kept in this browser (not in the model). hour null: the place's first light, a moment of the day. */
export const DEFAULTS = Object.freeze({ place: 'meadow', weather: 'clear', night: false, fall: 0.5, hour: null, moment: 'afternoon', cloud: 0.1, turn: 0, follow: true, power: 1, exposure: 1, ground: '', shape: '16:9', long: 1920, quality: 'good', path: 'orbit', seconds: 6 });
export const LIMITS = Object.freeze({ fall: [0, 1], hour: [0, 23.95], cloud: [0, 1], turn: [-180, 180], power: [0, 2], exposure: [0.4, 2.2], long: [320, 4096], seconds: [2, 30] });
const GROUNDS = ['studio_matte', 'brushed_concrete_04', 'concrete_pavers_02', 'cobblestone_pavement', 'clean_asphalt', 'grass_ground', 'gravel_floor', 'dense_sand'];
const GROUND_NAMES = { studio_matte: 'Mat', brushed_concrete_04: 'Beton', concrete_pavers_02: 'Plitə', cobblestone_pavement: 'Daş', clean_asphalt: 'Asfalt', grass_ground: 'Ot', gravel_floor: 'Çınqıl', dense_sand: 'Qum' };
const SIZES = [1280, 1920, 3840], FPS = 24, FILM_SAMPLES = 24;
const lensOf = (fov) => 12 / Math.tan((fov * Math.PI) / 360), fovOf = (mm) => (2 * Math.atan(12 / mm) * 180) / Math.PI;   // of a 36 × 24 mm picture

/** Settings from anywhere (this browser's store, the AI), cleaned: unknown ones left out, numbers inside their limits. */
export function cleanOptions(o = {}) {
  const out = {};
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) if (o[k] != null && Number.isFinite(Number(o[k]))) out[k] = Math.min(hi, Math.max(lo, Number(o[k])));
  for (const k of ['follow', 'night']) if (typeof o[k] === 'boolean') out[k] = o[k];
  const one = (k, list) => { if (o[k] != null && list.includes(o[k])) out[k] = o[k]; };
  if (ownId(o.place)) out.place = o.place;   // the person's own photograph
  one('place', Object.keys(E.WORLDS)); one('weather', E.WEATHERS); one('moment', Object.keys(E.MOMENTS)); one('shape', Object.keys(E.SHAPES)); one('quality', Object.keys(E.QUALITY)); one('path', ['orbit', 'rise', 'scenes']); one('ground', ['', ...GROUNDS]);
  return out;
}

function activateRender(api) {
  const mc = api.mc, w = () => words(), R = () => api.use('realistic');
  const model = () => mc.model, view = mc.view;
  let S = { ...DEFAULTS };
  try { S = { ...S, ...cleanOptions(JSON.parse(localStorage.getItem(KEY) || '{}')) }; } catch { /* a fresh start */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* this page only */ } };
  let active = false, world = null, job = null;   // world: { id, site, group, lit }, job: { kind, at, from }
  const boxOf = () => { const b = model().bbox(); return b && b.max.some((v, i) => v - b.min[i] > 1e-6) ? b : null; };
  const THING = { min: [-3, -3, 0], max: [3, 3, 3] };   // an empty model: room for one

  // ---- the place ----
  /** The photographed places on this computer (photo.js placeBook): the panel shows only these and the studio. */
  let book = {}, photo = null, ask = 0;   // photo: the PhotoPlace that is loaded
  /** The person's own photographs (own.js), as places: { name, photo, moment, info }. */
  const own = new Map(), addToOwn = ({ id, name, info }) => own.set(id, { icon: 'ti-photo-up', photo: id, group: 'own', moment: info.moment, name, info });
  const worldOf = (id) => E.WORLDS[id] || own.get(id) || E.WORLDS.blank, nameOf = (id) => own.get(id)?.name || w().places[id];
  const has = (id) => own.has(id) || (!!E.WORLDS[id] && (!E.WORLDS[id].photo || !!book[E.WORLDS[id].photo]));
  const places = () => [...Object.keys(E.WORLDS).filter(has), ...own.keys()];
  const bookRead = Promise.all([placeBook(), ownPlaces()]).then(([b, mine]) => { book = b; mine.forEach(addToOwn); paintPanel(true); });
  function drop() { world = null; photo?.dispose(); photo = null; falls(); }
  /** Where the model stands on the ground (nothing grows there); null: there is no model. */
  function standsOn(floor) {
    if (!boxOf()) return { mask: null, tris: null };
    const tris = [];
    for (const { p } of worldTriangles(model())) for (const v of p) tris.push(v[0], v[1], v[2]);
    return { mask: footprint(tris, floor), tris };
  }
  // ---- what falls (fall.js): over the live view and the traced picture, and on finished pictures ----
  let sheet = null;
  const falling = () => (active && photo && ['snow', 'rain'].includes(S.weather) ? S.weather : null);
  /** Snow or rain as the settings have it now; fresh: the model or the ground is another. */
  function falls(fresh = false) {
    const kind = falling();
    if (!kind) { sheet?.set({ kind: null }); sheet?.rest(); return; }
    const first = !sheet;
    sheet ||= createFall(view.gl.parentElement, view.over);
    if (fresh || first) {
      const at = [], v = new THREE.Vector3();
      view.root.updateMatrixWorld(true);
      view.root.traverse((o) => {   // what hides it: the model, not its glass
        const m = Array.isArray(o.material) ? o.material[0] : o.material, p = o.isMesh && o.visible && o.geometry?.attributes.position;
        if (!p || !m || m.transparent || m.userData.dravoGlass) return;
        const I = o.geometry.index;
        for (let i = 0, n = I ? I.count : p.count; i < n; i++) { v.fromBufferAttribute(p, I ? I.getX(i) : i).applyMatrix4(o.matrixWorld); at.push(v.x, v.y, v.z); }
      });
      sheet.model(at);
      sheet.ground(photo.heights());
    }
    // as bright as the air over the horizon, on the screen; at night what light there is catches it
    const k = photo.info.exposure * S.exposure, colour = photo.air().map((c) => Math.min(1, Math.max(0.3, (1 - Math.exp(-1.5 * c * k)) ** (1 / 2.2) * 1.12)));
    sheet.set({ kind, amount: S.fall, colour });
    sheet.run(() => mc.cam);
  }
  async function placeWorld() {
    await bookRead;
    if (!has(S.place)) S.place = 'blank';
    const site = E.siteOf(boxOf() || THING), W = worldOf(S.place), n = ++ask, old = photo;
    if (!W.photo) {
      world = { id: S.place, site };
      photo = null;
      leash();
      falls();
      R().setWorld(new THREE.Group(), { ground: S.ground || W.ground, floor: site.floor });
      old?.dispose();
      return;
    }
    const p = old?.id === W.photo ? old : await loadPlace(W.photo);
    if (n !== ask || !active) { if (p !== old) p.dispose(); return; }   // another place was asked for meanwhile
    const { eye } = mc.cam, d = [eye[0] - site.center[0], eye[1] - site.center[1]];
    if (Math.hypot(...d) < 170 && eye[2] - site.floor < 4.5) site.eye = d;   // the field goes on as far as a camera on the ground
    if (!p.group || p.cover !== S.ground || p.weather !== S.weather || !E.siteFits(p.site, site) || !p.reaches(eye)) {
      await p.build(site, { pbr: R().pbr, cover: S.ground, weather: S.weather, amount: S.fall, ...standsOn(site.floor) });
      if (n !== ask || !active) { if (p !== old) p.dispose(); return; }
    }
    photo = p;
    world = { id: S.place, site: p.site };
    leash();
    p.look(mc.cam.eye);
    R().setWorld(p.group, { ground: null, floor: p.site.floor });
    falls(true);
    if (old && old !== p) old.dispose();
  }

  const setPlace = (what = 'ground') => { if (what === 'plants') R().moveWorld(); else if (what) R().setWorld(photo.group, { ground: null, floor: photo.site.floor }); };
  /** The place for a camera at eye (or for all of a video's): nothing in its way, the ground as far as it needs. */
  async function seeFrom(eyes) {
    if (!active || !photo?.group || !world) return;
    if (!Array.isArray(eyes[0]) && !photo.reaches(eyes)) await placeWorld();
    else setPlace(photo.look(eyes));
  }
  let rest = 0, eyeAt = '';
  /** The same once the camera stands still. */
  function seeSoon() {
    if (!active || !photo || job) return;
    const k = mc.cam.eye.map((v) => v.toFixed(2)).join();
    if (k === eyeAt) return;
    eyeAt = k;
    clearTimeout(rest);
    rest = setTimeout(() => { if (!job) run(() => seeFrom(mc.cam.eye)); }, 140);
  }

  /** In a real place the camera goes round the model in a circle and never leaves it (engine.js circleOf); inside the house it turns freely. */
  function leash() {
    if (!active || !photo) { mc.cam.bounds = null; return; }
    const p = photo, c = E.circleOf(boxOf() || THING, Math.min(aspect(), viewAspect())), ground = (x, y) => p.groundZ(x, y), inside = (e) => !!p.mask?.within?.(e[0], e[1], 0.01);
    mc.cam.bounds = { turn: (e) => (inside(e) ? null : [c.center[0], c.center[1], mc.cam.target[2]]), keep: (e) => (inside(e) ? e : E.keepIn(e, c, ground)) };
    mc.cam.eye = mc.cam._kept(mc.cam.eye);
  }

  // ---- the light ----
  const sun = () => ({ ...view.style.sun, hour: S.hour });
  function applyLight() {
    if (!active || !world) return;
    if (photo) {   // the photograph's own light; turned with everything that is in it
      const { face } = worldOf(S.place);
      if (S.follow) S.turn = face != null ? E.facing(face, mc.cam.eye, mc.cam.target) : E.sunBehind(photo.sunDir, mc.cam.eye, mc.cam.target);
      const was = photo.turn;
      R().setLight(photo.light(S));
      if (photo.look(mc.cam.eye) || photo.turn !== was) setPlace();
      return;
    }
    if (S.hour == null) S.hour = E.hourFor(view.style.sun, S.moment);
    view.style.sun.hour = S.hour;
    const at = sunPosition(sun());
    if (S.follow) S.turn = E.sunBehind(at.dir, mc.cam.eye, mc.cam.target);
    R().setLight(E.lightAt(at.altitude, S));
  }
  /** The moment of the day the hour is at (for the button that is on), or null. */
  const momentNow = () => (worldOf(S.place).photo ? worldOf(S.place).moment : null) || Object.keys(E.MOMENTS).find((m) => Math.abs(E.hourFor(view.style.sun, m) - S.hour) < 0.06) || null;

  // ---- on and off ----
  let before = null, mine = null, posed = false;   // the camera the model was drawn with; Render's own when it was left; one was chosen before Render came on
  /** Render on. person: with a person's camera, 50 m from the model (or where Render's own was left), not the one the model was drawn with. */
  let starting = null;
  const start = (o) => (starting ||= turnOn(o).finally(() => { starting = null; }));   // asked for twice at once (the panel and the AI): once
  async function turnOn({ person = true } = {}) {
    if (active) return;
    const cam = mc.cam.toJSON();
    if (!R()) throw new Error('Realistik is not here');
    if (dravo.work.get() !== 'render') dravo.work.set('render');   // Realistik is on only in this work mode (the AI may ask from another)
    if (dravo.views.current() !== 'render') await dravo.views.set('render');
    const wait = api.busy(w().building);
    try {
      await new Promise((r) => setTimeout(r, 30));   // the loader is drawn first
      active = true;
      before = cam;
      if (person && !posed) putCamera(mine || E.spot('corner', boxOf() || THING, { fov: fovOf(E.PERSON.lens), aspect: Math.min(aspect(), viewAspect()) }));
      posed = false;
      await placeWorld();
      if (!active) return;   // left meanwhile
      if (person && !mine) stand();
      applyLight();
      document.documentElement.classList.add('dv-render-on');
    } catch (e) { active = false; throw e; } finally { wait.done(); }
    paintPanel(true);
  }
  function ended() {   // the realistic view was left: what it had is gone
    if (!active) return;
    active = false;
    mc.cam.bounds = null;
    clearTimeout(rest);
    drop();
    if (before) { mine = { eye: mc.cam.eye, target: mc.cam.target, fov: mc.cam.fov }; mc.cam.set(before); view.invalidate(); before = null; }   // the model's own camera again
    document.documentElement.classList.remove('dv-render-on');
    if (!panel.hidden) show(false); else paintPanel(true);   // the panel is the realistic view's
  }
  api.onStop(api.bus.on('realistic.changed', ({ on } = {}) => { if (!on) ended(); }));
  async function leave() { show(false); if (dravo.views.current() === 'render') await dravo.views.set('model'); }

  /** Change settings: place, ground, hour or moment, cloud, turn, power, exposure; shape, long, quality; path, seconds. */
  async function set(o = {}) {
    const c = cleanOptions(o), was = S;
    await bookRead;
    S = { ...S, ...c };
    if (!has(S.place)) S.place = 'blank';
    if (c.night != null && !worldOf(S.place).photo && !c.moment) c.moment = S.moment = c.night ? 'night' : 'afternoon';
    if (c.moment) S.hour = E.hourFor(view.style.sun, c.moment);
    // a photograph has one light and one sky: another place is taken, of the same kind where there is one, for a light or a weather it has not
    if ((c.moment || c.weather || c.night != null) && !(ownId(S.place) && !c.night)) S.place = E.placeAt(ownId(S.place) ? 'meadow' : S.place, { moment: c.moment, weather: S.weather, night: c.night }, has);
    const can = E.weathersOf(worldOf(S.place));
    if (!can.includes(S.weather)) S.weather = can[0];
    if (worldOf(S.place).photo) S.night = E.isNight(worldOf(S.place));
    if (S.weather !== was.weather && c.fall == null) S.fall = DEFAULTS.fall;
    if (c.turn != null && c.follow == null) S.follow = false;
    keep();
    if (!active) return state();
    if (S.place !== was.place) {
      if (c.ground == null) S.ground = '';
      const wait = api.busy(w().building);
      try { await new Promise((r) => setTimeout(r, 30)); await placeWorld(); applyLight(); } finally { wait.done(); }
    } else {
      if (S.ground !== was.ground || S.weather !== was.weather) { const wait = api.busy(w().building); try { await new Promise((r) => setTimeout(r, 30)); await placeWorld(); applyLight(); } finally { wait.done(); } }
      else if (S.fall !== was.fall) weigh();
      if (['hour', 'cloud', 'turn', 'follow', 'power', 'exposure'].some((k) => S[k] !== was[k])) applyLight();
    }
    paintPanel();
    return state();
  }

  /** Another amount of the weather there is. */
  function weigh() {
    if (!photo) return;
    photo.amount = S.fall;
    if (photo.snow) photo.wear(photo.tris);
    applyLight();
    if (photo.snow) setPlace();
    falls();
  }

  // ---- the camera ----
  const viewAspect = () => view.w / Math.max(1, view.h);
  const aspect = () => E.SHAPES[S.shape] || viewAspect();
  function putCamera(c) {
    mc.cam.set({ ...mc.cam.toJSON(), ...c, persp: true });
    mc.cam.up = null;
    view.invalidate();
    seeSoon();
    paintPanel();
  }
  /** A person's eyes stay as high over the ground where it rolls. */
  function stand() {
    const { eye, target } = mc.cam, up = photo ? photo.groundZ(eye[0], eye[1]) : 0, h = eye[2] - (photo?.site.floor ?? 0);
    if (up > 0.005 && h > 1 && h < 2) putCamera({ eye: [eye[0], eye[1], eye[2] + up], target, fov: mc.cam.fov });
  }
  /** Where the camera stands: position (engine.js SPOTS), or eye and target; lens in mm; save: the name of a scene to keep it as. */
  function look({ position, eye, target, lens, save } = {}) {
    const fov = lens ? fovOf(Math.min(135, Math.max(12, lens))) : active ? mc.cam.fov : fovOf(E.PERSON.lens);
    if (!active) posed = true;
    if (position) { putCamera(E.spot(position, boxOf() || THING, { fov, aspect: Math.min(aspect(), viewAspect()) })); stand(); }
    else if (eye || target || lens) putCamera({ eye: eye || mc.cam.eye, target: target || mc.cam.target, fov });
    if (S.follow) applyLight();   // the sun over the camera's shoulder
    if (save) keepScene(save);
    return cameraNow();
  }
  const cameraNow = () => ({ eye: mc.cam.eye.map((v) => Math.round(v * 1000) / 1000), target: mc.cam.target.map((v) => Math.round(v * 1000) / 1000), lens: Math.round(lensOf(mc.cam.fov)) });
  function keepScene(name = w().sceneName) {
    let n = String(name).slice(0, 80), k = 1;
    while (model().scenes.some((s) => s.name === n)) n = `${name} ${++k}`;
    model().change(w().scene, (m) => { m.scenes = [...m.scenes, cleanScene({ name: n, cam: mc.cam.toJSON(), style: view.style, vis: m.captureVis() })]; }, []);
    mc.scenesChanged?.();
    api.notify(say(w().sceneSaved, { name: n }), { kind: 'ok' });
    return n;
  }

  // ---- pictures and videos ----
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  async function working(kind, fn) {
    if (job) throw new Error(w().making);
    if (!boxOf()) throw new Error(w().empty);
    await start({ person: false });
    if (!(await R().webgpu())) throw new Error(w().noGpu);
    job = { kind, at: 0, from: performance.now() };
    paintPanel(true);
    try { return await fn((at) => { job.at = at; paintJob(); }); } catch (e) { if (e?.name === 'AbortError') throw new Error(w().stopped); throw e; } finally { job = null; paintPanel(true); }
  }
  /** A finished picture of what the camera sees → { blob, w, h, ms }. */
  function picture(o = {}) {
    const c = { ...S, ...cleanOptions(o) };
    return working('picture', async (tell) => {
      const t0 = performance.now(), { w: W, h: H } = E.pictureSize(c.shape, c.long, viewAspect()), cam = mc.cam.toJSON();
      await seeFrom(cam.eye);
      const canvas = await R().shoot((take) => take({ w: W, h: H, samples: E.QUALITY[c.quality], cam: { ...cam, fov: E.fovFor(cam.fov, viewAspect(), W / H) }, onProgress: tell }));
      if (falling()) sheet?.stamp(canvas, { ...cam, fov: E.fovFor(cam.fov, viewAspect(), W / H) });
      const blob = await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png'));
      return { blob, w: W, h: H, ms: Math.round(performance.now() - t0) };
    });
  }
  /** A video along a camera path → { blob, ext, w, h, frames, ms }. mp4 where the browser can write it, else webm, else the frames in a ZIP. */
  function film(o = {}) {
    const c = { ...S, long: Math.min(S.long, 1920), ...cleanOptions(o) };
    const cams = c.path === 'scenes' ? model().scenes.filter((s) => s.cam).map((s) => ({ eye: s.cam.eye, target: s.cam.target, fov: s.cam.fov || mc.cam.fov })) : [];
    if (c.path === 'scenes' && cams.length < 2) return Promise.reject(new Error(w().few));
    return working('film', async (tell) => {
      const t0 = performance.now(), { w: W, h: H } = E.pictureSize(c.shape, c.long, viewAspect()), n = Math.max(2, Math.round(c.seconds * FPS)), sup = await videoSupport(W, H, FPS);
      const path = E.travel(c.path, boxOf(), { from: { eye: mc.cam.eye, target: mc.cam.target, fov: mc.cam.fov }, cams });
      const at = (t) => { const q = path(t), low = photo ? photo.site.floor + photo.groundZ(q.eye[0], q.eye[1]) + 1 : -Infinity; return q.eye[2] < low && c.path !== 'scenes' ? { ...q, eye: [q.eye[0], q.eye[1], low] } : q; };   // over the rolling ground
      await seeFrom(Array.from({ length: 73 }, (_, i) => at(i / 72).eye));   // nothing in the way anywhere along it
      const sink = await createVideoSink({ kind: sup.mp4 ? 'mp4' : sup.webm ? 'webm' : 'png', w: W, h: H, fps: FPS, app: 'Dravo' });
      try {
        await R().shoot(async (take) => {
          for (let i = 0; i < n; i++) {
            const q = at(c.path === 'orbit' ? i / n : i / (n - 1));   // a whole turn ends where it began: no frame twice
            const cam = { ...q, fov: E.fovFor(q.fov, viewAspect(), W / H) }, shot = await take({ w: W, h: H, samples: FILM_SAMPLES, cam, onProgress: (f) => tell((i + f) / n) });
            if (falling()) sheet?.stamp(shot, cam, 20 + i / FPS);
            await sink.add(shot, i);
            tell((i + 1) / n);
          }
        });
        return { ...(await sink.finish()), w: W, h: H, frames: n, ms: Math.round(performance.now() - t0) };
      } catch (e) { sink.abort(); throw e; }
    });
  }
  function save(r, ext) {
    const name = `dravo-render-${stamp()}.${ext}`;
    dravo.report.download(r.blob, name, r.blob.type);
    api.notify(say(w().saved, { name, w: r.w, h: r.h }), { kind: 'ok' });
    return name;
  }
  const savePicture = async (o) => { const r = await picture(o); return { file: save(r, 'png'), width: r.w, height: r.h, seconds: Math.round(r.ms / 1000) }; };
  const saveFilm = async (o) => { const r = await film(o); return { file: save(r, r.ext), width: r.w, height: r.h, frames: r.frames, seconds: Math.round(r.ms / 1000) }; };

  function state() {
    const s = sunPosition({ ...view.style.sun, hour: S.hour ?? E.hourFor(view.style.sun, S.moment) });
    return {
      on: active, place: S.place, places: places(), weather: S.weather, ...(['snow', 'rain', 'fog'].includes(S.weather) ? { fall: S.fall } : {}), night: worldOf(S.place).photo ? E.isNight(worldOf(S.place)) : S.night, ...(own.size ? { ownPhotographs: [...own].map(([id, o]) => ({ place: id, name: o.name, light: o.moment })) } : {}), ground: S.ground || 'own', light: { ...(worldOf(S.place).photo ? { own: 'the photograph\'s: moment, hour and cloud belong to the studio; moment picks a place of the same kind' } : {}), hour: S.hour, moment: worldOf(S.place).photo || S.hour != null ? momentNow() : S.moment, sunHeight: Math.round(photo ? photo.info.altitude : s.altitude), cloud: S.cloud, turn: S.turn, follow: S.follow, power: S.power, exposure: S.exposure },
      camera: cameraNow(), scenes: model().scenes.map((x) => x.name), picture: { shape: S.shape, long: S.long, quality: S.quality, ...E.pictureSize(S.shape, S.long, viewAspect()) }, video: { path: S.path, seconds: S.seconds }, busy: job ? { kind: job.kind, done: Math.round(job.at * 100) } : null, empty: !boxOf(),
    };
  }

  // ---- the panel ----
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const panel = el('section', 'dv-rn');
  panel.dataset.addon = 'render';
  panel.hidden = true;
  panel.setAttribute('aria-label', RENDER_NAME);
  document.body.appendChild(panel);
  /** The picture's frame over the view, when its shape is not the screen's. */
  const frame = el('div', 'dv-rn-frame');
  frame.hidden = true;
  frame.append(el('i'));
  view.gl.parentElement.appendChild(frame);
  api.onStop(() => { R()?.stopShoot?.(); if (active) R()?.setWorld?.(null); ended(); drop(); sheet?.dispose(); panel.remove(); pick.remove(); frame.remove(); });

  const btn = (act, { v, ico, label, title, cls = '', on } = {}) => {
    const b = el('button', cls);
    b.type = 'button';
    b.dataset.act = act;
    if (v != null) b.dataset.v = v;
    if (title || label) b.title = title || label;
    if (!label) b.setAttribute('aria-label', title || act);
    if (on != null) { b.classList.toggle('is-on', !!on); b.setAttribute('aria-pressed', String(!!on)); }
    if (ico) b.append(iconEl(ico));
    if (label) b.append(el('span', '', label));
    return b;
  };
  const row = (cls, ...kids) => { const r = el('div', cls); r.append(...kids.filter(Boolean)); return r; };
  const clock = (h) => { const m = Math.round(h * 60) % 1440; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
  const SLIDERS = {
    hour: [() => w().hour, 0, 23.9, 0.1, clock], cloud: [() => w().cloud, 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`], turn: [() => w().turn, -180, 180, 5, (v) => `${v}°`],
    power: [() => w().power, 0, 2, 0.05, (v) => `${Math.round(v * 100)}%`], exposure: [() => w().exposure, 0.4, 2.2, 0.05, (v) => `${Math.round(v * 100)}%`],
    fall: [() => w().falls[S.weather], 0.05, 1, 0.05, (v) => `${Math.round(v * 100)}%`], lens: [() => w().lens, 14, 100, 1, (v) => `${Math.round(v)} mm`], seconds: [() => w().seconds, 2, 30, 1, (v) => `${v} ${w().sec}`],
  };
  const slider = (key, v) => {
    const [label, min, max, step, shown] = SLIDERS[key], l = el('label', 'dv-rn-range'), top = el('span', 'dv-rn-rl', label()), i = el('input');
    Object.assign(i, { type: 'range', min, max, step });
    i.value = v;
    i.dataset.k = key;
    top.append(el('output', '', shown(v)));
    l.append(top, i);
    return l;
  };
  const opts = (act, cls, list, now) => row(cls, ...list.map(([v, label, ico, title]) => btn(act, { v, label, ico, title, on: v === now })));
  const part = (title, ...kids) => { const s = el('section', 'dv-rn-part'); s.append(el('h4', '', title), ...kids.filter(Boolean)); return s; };
  const fold = (id, label, ...kids) => { const d = el('details', 'dv-rn-more'); d.open = folds.has(id); d.append(el('summary', '', label), ...kids); d.addEventListener('toggle', () => (d.open ? folds.add(id) : folds.delete(id))); return d; };
  const folds = new Set();
  const W_ICON = { clear: 'ti-sun', winter: 'ti-snowflake', snow: 'ti-cloud-snow', rain: 'ti-cloud-rain', fog: 'ti-mist' };
  const M_ICON = { morning: 'ti-sunrise', noon: 'ti-sun-high', afternoon: 'ti-sun', golden: 'ti-sunset-2', dusk: 'ti-haze', night: 'ti-moon-stars' };

  let key = '', timer = 0, held = false;
  function paintPanel(now = false) { clearTimeout(timer); if (now) draw(); else timer = setTimeout(draw, 40); }
  function draw() {
    paintFrame();
    if (panel.hidden || held) return;
    const t = w(), n = model().scenes.length, k = JSON.stringify([document.documentElement.lang, S, active, own.size, !!taking, job?.kind, Math.round(lensOf(mc.cam.fov)), n, !!boxOf()]);
    if (k === key) return;
    key = k;
    const was = panel.contains(document.activeElement) ? { ...document.activeElement.dataset } : null, y = panel.querySelector('.dv-rn-body')?.scrollTop || 0;
    const head = row('dv-rn-head', row('dv-rn-title', iconEl('renderstudio'), el('b', '', RENDER_NAME)), el('span', 'dv-rn-sub', t.sub), btn('close', { title: t.close, cls: 'dv-rn-x', ico: 'close' }));
    const body = el('div', 'dv-rn-body'), foot = el('footer', 'dv-rn-foot');
    body.append(
      part(t.place, row('dv-rn-grid', ...E.WEATHERS.map((x) => btn('weather', { v: x, label: t.weathers[x], ico: W_ICON[x], title: t.weatherTip[x], on: S.weather === x })), btn('night', { v: S.night ? '0' : '1', label: t.moments.night, ico: 'ti-moon-stars', title: t.nightTip, on: S.night })), t.falls[S.weather] ? slider('fall', S.fall) : null, tiles(), worldOf(S.place).photo ? null : el('p', 'dv-rn-note', t.studioNote)),
      worldOf(S.place).photo ? part(t.light, el('p', 'dv-rn-note', lightNote()), slider('turn', S.turn), row('dv-rn-grid is-one', btn('follow', { v: S.follow ? '0' : '1', label: t.follow, title: t.followTip, on: S.follow })), slider('power', S.power), slider('exposure', S.exposure),
        row('dv-rn-line', el('span', '', t.ground), grounds()))
      : part(t.light, opts('moment', 'dv-rn-grid', Object.keys(E.MOMENTS).map((m) => [m, t.moments[m], M_ICON[m]]), S.hour == null ? S.moment : momentNow()), slider('hour', S.hour ?? E.hourFor(view.style.sun, S.moment)), slider('cloud', S.cloud),
        fold('light', t.more, slider('turn', S.turn), row('dv-rn-grid is-two', btn('follow', { v: '1', label: t.follow, title: t.followTip, on: S.follow }), btn('follow', { v: '0', label: t.real, title: t.realTip, on: !S.follow && !S.turn })), slider('power', S.power), slider('exposure', S.exposure), worldOf(S.place).ground && row('dv-rn-line', el('span', '', t.ground), grounds()))),
      part(t.camera, opts('spot', 'dv-rn-grid', Object.keys(E.SPOTS).map((s) => [s, t.spots[s]]), null), slider('lens', Math.round(lensOf(mc.cam.fov))), row('dv-rn-grid is-one', btn('scene', { ico: 'ti-camera-plus', label: t.scene }))),
      part(t.picture, opts('shape', 'dv-rn-chips', Object.keys(E.SHAPES).map((s) => [s, s === 'view' ? t.shapeView : s]), S.shape), opts('long', 'dv-rn-grid', SIZES.map((s) => [s, `${s} px`]), S.long), opts('quality', 'dv-rn-grid', Object.keys(E.QUALITY).map((q) => [q, t.qualities[q]]), S.quality)),
      fold('video', t.video, opts('path', 'dv-rn-grid', ['orbit', 'rise', 'scenes'].map((p) => [p, t.paths[p], null, t.pathTip[p]]), S.path), slider('seconds', S.seconds), row('dv-rn-grid is-one', btn('film', { ico: 'ti-video', label: t.film }))),
    );
    body.querySelectorAll('.dv-rn-more > :last-child button[data-act="film"]').forEach((b) => { b.disabled = !!job || (S.path === 'scenes' && n < 2); if (S.path === 'scenes' && n < 2) b.title = t.few; });
    if (job) foot.append(row('dv-rn-job', el('b', '', job.kind === 'film' ? t.filming : t.making), el('span', 'dv-rn-left')), el('div', 'dv-rn-bar'), btn('stop', { ico: 'ti-player-stop', label: t.stop }));
    else foot.append(row('dv-rn-acts', btn('shoot', { ico: 'ti-camera', label: t.shoot, cls: 'is-primary' }), btn('ai', { ico: 'ai', label: t.ai })));
    panel.replaceChildren(head, body, foot);
    body.scrollTop = y;
    if (job) { foot.querySelector('.dv-rn-bar').append(el('i')); paintJob(); }
    if (was) [...panel.querySelectorAll('[data-act], [data-k]')].find((x) => (was.k ? x.dataset.k === was.k : x.dataset.act === was.act && x.dataset.v === was.v))?.focus({ preventScroll: true });
  }
  /** The places as photographs of them; the studio first. */
  function tiles() {
    const t = w(), g = row('dv-rn-tiles');
    const now = (id) => own.has(id) || id === S.place || (!worldOf(id).photo ? S.weather === 'clear' : E.isNight(worldOf(id)) === S.night && E.weathersOf(worldOf(id)).includes(S.weather));   // those that have the weather and the light that are on
    for (const id of places().filter(now)) {
      const x = worldOf(id), b = btn('place', { v: id, label: nameOf(id), ico: x.photo ? null : x.icon, title: `${nameOf(id)} · ${x.photo ? t.moments[x.moment] : t.studioNote}`, on: active && id === S.place });
      if (x.photo) { const i = el('img'); Object.assign(i, { src: thumbOf(x.photo), alt: '', loading: 'lazy', decoding: 'async' }); b.prepend(i); }
      if (!own.has(id)) { g.append(b); continue; }
      g.append(row('dv-rn-own', b, btn('forget', { v: id, title: say(t.forget, { name: x.name }), cls: 'dv-rn-forget', ico: 'close' })));
    }
    const up = btn('upload', { ico: taking ? 'ti-loader-2' : 'ti-photo-up', label: taking ? t.measuring : t.upload, title: t.uploadTip, cls: `dv-rn-up${taking ? ' is-busy' : ''}` });
    up.disabled = !!taking;
    if (taking) { const bar = el('i', 'dv-rn-upbar'); bar.style.width = `${Math.round(taking.at * 100)}%`; up.append(bar); }
    g.append(up);
    return g;
  }
  /** What is said of a photograph's own light. */
  function lightNote() {
    const t = w(), o = own.get(S.place);
    if (!o) return say(t.ownLight, { moment: t.moments[worldOf(S.place).moment] }) + (worldOf(S.place).town ? ` ${t.mapBy}` : '');
    return o.info.sun ? say(t.measuredSun, { n: Math.round(o.info.altitude) }) : t.measuredCloud;
  }
  // ---- the person's own 360° photograph: measured here, kept in this browser, sent nowhere (own.js) ----
  let taking = null;   // { at: 0…1 } while one is measured
  const pick = Object.assign(el('input'), { type: 'file', accept: OWN_TYPES, hidden: true });
  panel.after(pick);
  pick.addEventListener('change', () => { const f = pick.files[0]; pick.value = ''; if (f) run(() => takeOwn(f)); });
  async function takeOwn(file) {
    if (taking) return null;
    const t = w();
    taking = { at: 0 };
    paintPanel(true);
    try {
      const p = await addOwn(file, ({ at }) => { taking.at = at; const bar = panel.querySelector('.dv-rn-upbar'); if (bar) bar.style.width = `${Math.round(at * 100)}%`; });
      addToOwn(p);
      taking = null;
      api.notify(say(t.taken, { name: p.name }) + (p.level ? ` ${say(t.levelled, { n: p.level.lean.toFixed(1) })}` : '') + (p.info.sun?.made ? ` ${t.sunMade}` : ''), { kind: 'ok' });
      await ACT.place(p.id);
      return p.id;
    } catch (e) { throw new Error(t.upErrors[e.message] || t.upErrors.file); } finally { taking = null; paintPanel(true); }
  }
  async function forget(id) {
    if (!own.has(id)) return;
    const { name } = own.get(id);
    if (S.place === id) await set({ place: 'meadow' });
    own.delete(id);
    await removeOwn(id);
    api.notify(say(w().forgotten, { name }));
    paintPanel(true);
  }
  function grounds() {
    const s = el('select');
    s.dataset.k = 'ground';
    s.setAttribute('aria-label', w().ground);
    for (const g of ['', ...GROUNDS]) { const o = el('option', '', g ? GROUND_NAMES[g] : w().groundOwn); o.value = g; s.append(o); }
    s.value = S.ground;
    return s;
  }
  function paintJob() {
    const i = panel.querySelector('.dv-rn-bar i');
    if (!i || !job) return;
    i.style.width = `${Math.round(job.at * 100)}%`;
    const spent = (performance.now() - job.from) / 1000, rest = job.at > 0.04 ? (spent / job.at) * (1 - job.at) : 0;
    panel.querySelector('.dv-rn-left').textContent = rest > 2 ? say(w().left, { n: rest > 90 ? `${Math.round(rest / 60)} ${w().min}` : `${Math.max(1, Math.round(rest))} ${w().sec}` }) : '';
  }
  function paintFrame() {
    const a = E.SHAPES[S.shape], on = active && !panel.hidden && !!a && Math.abs(a - viewAspect()) > 0.01;
    frame.hidden = !on;
    if (on) { const v = viewAspect(), i = frame.firstChild; i.style.width = a >= v ? '100%' : `${(a / v) * 100}%`; i.style.height = a >= v ? `${(v / a) * 100}%` : '100%'; }
  }
  api.listen(window, 'resize', () => setTimeout(paintFrame, 60));

  const run = async (fn) => { try { await fn(); } catch (e) { api.notify(String(e?.message || e), { kind: 'warn' }); } finally { paintPanel(); } };
  const lit = async (o) => { if (!active) await start(); return set(o); };
  const ACT = {
    close: () => show(false), place: async (v) => { if (active) return set({ place: v }); await set({ place: v }); return start(); }, upload: () => pick.click(), forget: (v) => forget(v), moment: (v) => lit({ moment: v }), weather: (v) => lit({ weather: v }), night: (v) => lit({ night: v === '1' }), spot: (v) => { look({ position: v }); return start(); },
    follow: (v) => lit(v === '1' ? { follow: true } : worldOf(S.place).photo ? { follow: false } : { follow: false, turn: 0 }), scene: () => keepScene(), shape: (v) => set({ shape: v }), long: (v) => set({ long: Number(v) }), quality: (v) => set({ quality: v }), path: (v) => set({ path: v }),
    shoot: () => savePicture(), film: () => saveFilm(), stop: () => R().stopShoot(), ai: () => api.use('ai-chat')?.open?.(),
  };
  panel.addEventListener('click', (e) => { const b = e.target.closest('button[data-act]'); if (b && !b.disabled) run(() => ACT[b.dataset.act](b.dataset.v)); });
  // a photograph dropped on the panel
  const dropped = (e) => [...(e.dataTransfer?.items || [])].some((i) => i.kind === 'file');
  panel.addEventListener('dragover', (e) => { if (!dropped(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; panel.classList.add('is-over'); });
  panel.addEventListener('dragleave', (e) => { if (!panel.contains(e.relatedTarget)) panel.classList.remove('is-over'); });
  panel.addEventListener('drop', (e) => { if (!dropped(e)) return; e.preventDefault(); e.stopPropagation(); panel.classList.remove('is-over'); const f = e.dataTransfer.files[0]; if (f) run(() => takeOwn(f)); });
  let raf = 0;
  panel.addEventListener('input', (e) => {
    const i = e.target, k = i.dataset?.k;
    if (!SLIDERS[k]) return;
    held = true;
    const v = Number(i.value);
    i.closest('.dv-rn-range').querySelector('output').textContent = SLIDERS[k][4](v);
    if (k === 'lens') { mc.cam.fov = fovOf(v); view.invalidate(); return; }
    S[k] = v;
    if (k === 'turn') S.follow = false;
    if (k === 'fall') { if (photo) photo.amount = v; falls(); }
    cancelAnimationFrame(raf);
    if (k !== 'seconds') raf = requestAnimationFrame(() => applyLight());
  });
  panel.addEventListener('change', (e) => {
    const k = e.target.dataset?.k;
    held = false;
    if (k === 'ground') run(() => lit({ ground: e.target.value }));
    else if (k === 'fall' && active) { keep(); run(weigh); }
    else { keep(); run(() => (active || k === 'lens' || k === 'seconds' ? null : start())); }
  });
  function show(on = true) {
    panel.hidden = !on;
    toggle.classList.toggle('is-on', on);
    held = false;
    key = '';
    draw();
    if (on) run(start);
  }

  // ---- in Dravo ----
  const openPanel = () => dravo.panels.open('render');
  const V = api.use('viewbar'), toggle = el('button', 'sg-bvs-btn sg-bvs-bim');
  toggle.type = 'button';
  toggle.dataset.addon = 'render';
  toggle.title = `${RENDER_NAME}: ${w().about}`;
  toggle.append(iconEl('renderstudio'), el('span', '', 'Render'));
  toggle.addEventListener('click', () => (panel.hidden ? openPanel() : show(false)));
  if (V) api.onStop(V.add(toggle, { order: 93 }));
  api.onStop(dravo.panels.register({ id: 'render', label: 'Render', icon: 'renderstudio', addon: 'render', el: panel, open: () => show(true), close: () => show(false) }));
  api.addon({
    id: 'render', title: RENDER_NAME, icon: 'renderstudio', version: '2.0.0', workModes: ['render'], description: w().about,
    commands: [
      { id: 'open', label: 'Aç', icon: 'renderstudio', title: `${RENDER_NAME}: ${w().sub}`, run: () => openPanel() },
      ...Object.entries(E.WORLDS).map(([id, x]) => ({ id: `place-${id}`, label: w().places[id], icon: x.icon, title: `${w().place}: ${w().places[id]}`, run: async () => { await set({ place: id }); await start(); await openPanel(); } })),
      ...E.WEATHERS.filter((x) => x !== 'clear').map((x) => ({ id: `weather-${x}`, label: w().weathers[x], icon: W_ICON[x], title: w().weatherTip[x], run: async () => { await set({ weather: x }); await start(); await openPanel(); } })),
      { id: 'picture', label: w().shoot, icon: 'ti-camera', title: w().shoot, run: () => savePicture() },
      { id: 'leave', label: w().leave, icon: 'ti-arrow-back-up', title: w().leave, run: () => leave() },
    ],
  });
  let refit = 0;
  api.onStop(api.bus.on('model.changed', () => {
    paintPanel();
    clearTimeout(refit);
    refit = setTimeout(() => {
      if (!active || !world || job) return;
      if (!E.siteFits(world.site, E.siteOf(boxOf() || THING))) run(async () => { await placeWorld(); applyLight(); });
      else if (photo) {
        leash();
        const { mask, tris } = standsOn(photo.site.floor), moved = mask?.hash !== photo.mask?.hash;
        if (moved) { photo.plant(mask); photo.look(mc.cam.eye); }
        photo.wear(tris);
        if (moved || photo.snow || photo.wet || E.isNight(worldOf(S.place))) setPlace();
        falls(true);
      }   // the model stands otherwise: the ground is cleared for it
    }, 700);
  }));
  api.onStop(() => { clearTimeout(refit); clearTimeout(rest); });
  api.onStop(view.addDrawHook({ before: () => {
    if (!active || !photo) return;
    if (view.scene.fog) view.scene.fog.color.setRGB(...photo.air([mc.cam.target[0] - mc.cam.eye[0], mc.cam.target[1] - mc.cam.eye[1]]));   // mist takes the colour of the sky behind it
    photo.follow({ eye: mc.cam.eye, target: mc.cam.target, fov: mc.cam.fov, aspect: viewAspect() });
  }, after: () => { seeSoon(); if (!panel.hidden) paintPanel(); } }));   // the lens and the frame follow the view

  const face = { open: openPanel, start, leave, set, look, picture, film, savePicture, saveFilm, stop: () => R()?.stopShoot?.(), state, keepScene, takeOwn, forget };
  registerRenderAi(api, face);
  return face;
}

if (typeof document !== 'undefined') dravo.feature({ id: 'render', requires: ['core', 'viewbar', 'realistic'], activate: (api) => api.provide(activateRender(api)) });
