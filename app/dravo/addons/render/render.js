/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Render (the add-on package app/dravo/addons/render, addon.json): finished pictures and videos of the model, in
 * Dravo's one scene. Nothing is sent anywhere: the place (engine.js buildWorld) stands round the model in the Realistik view
 * (dravo-realistic.js), which draws it live and path traces it; this add-on gives it the place, the light of an hour and the
 * camera, and asks it for pictures at any size. The place is never part of the model or its file.
 *
 *   open() · leave() · set(opts) · look(opts) · picture(opts) · film(opts) · stop() · state()        (ai.js drives these)
 */
import * as THREE from 'three';
import { dravo } from '../../kernel.js';
import { iconEl } from '../../../dravo-core.js';
import { cleanScene } from '../../../model.js';
import { sunPosition } from '../../../sun.js';
import { createVideoSink, videoSupport } from '../../../render/video.js';
import * as E from './engine.js';
import { words, say } from './words.js';
import { registerRenderAi } from './ai.js';

export const RENDER_NAME = 'Dravo Render';
const KEY = 'dravo-render';
/** What the person set, kept in this browser (not in the model). hour null: the place's first light, a moment of the day. */
export const DEFAULTS = Object.freeze({ place: 'mountain', hour: null, moment: 'afternoon', cloud: 0.1, turn: 0, follow: true, power: 1, exposure: 1, ground: '', shape: '16:9', long: 1920, quality: 'good', path: 'orbit', seconds: 6 });
export const LIMITS = Object.freeze({ hour: [0, 23.95], cloud: [0, 1], turn: [-180, 180], power: [0, 2], exposure: [0.4, 2.2], long: [320, 4096], seconds: [2, 30] });
const GROUNDS = ['studio_matte', 'brushed_concrete_04', 'concrete_pavers_02', 'cobblestone_pavement', 'clean_asphalt', 'grass_ground', 'gravel_floor', 'dense_sand'];
const GROUND_NAMES = { studio_matte: 'Mat', brushed_concrete_04: 'Beton', concrete_pavers_02: 'Plitə', cobblestone_pavement: 'Daş', clean_asphalt: 'Asfalt', grass_ground: 'Ot', gravel_floor: 'Çınqıl', dense_sand: 'Qum' };
const SIZES = [1280, 1920, 3840], FPS = 24, FILM_SAMPLES = 24;
const lensOf = (fov) => 12 / Math.tan((fov * Math.PI) / 360), fovOf = (mm) => (2 * Math.atan(12 / mm) * 180) / Math.PI;   // of a 36 × 24 mm picture

/** Settings from anywhere (this browser's store, the AI), cleaned: unknown ones left out, numbers inside their limits. */
export function cleanOptions(o = {}) {
  const out = {};
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) if (o[k] != null && Number.isFinite(Number(o[k]))) out[k] = Math.min(hi, Math.max(lo, Number(o[k])));
  if (typeof o.follow === 'boolean') out.follow = o.follow;
  const one = (k, list) => { if (o[k] != null && list.includes(o[k])) out[k] = o[k]; };
  one('place', Object.keys(E.WORLDS)); one('moment', Object.keys(E.MOMENTS)); one('shape', Object.keys(E.SHAPES)); one('quality', Object.keys(E.QUALITY)); one('path', ['orbit', 'rise', 'scenes']); one('ground', ['', ...GROUNDS]);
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
  function groupOf(built) {
    const g = new THREE.Group(), lit = [];
    g.name = 'dravo-render-place';
    for (const p of built.parts) {
      const geo = new THREE.BufferGeometry(), k = p.look;
      geo.setAttribute('position', new THREE.BufferAttribute(p.position, 3));
      if (p.color) geo.setAttribute('color', new THREE.BufferAttribute(p.color, 3));
      geo.setIndex(new THREE.BufferAttribute(p.index, 1));
      geo.computeVertexNormals();
      let mat;
      if (k.pbr) {
        const n = p.position.length / 3, uv = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) { uv[i * 2] = p.position[i * 3] / k.tile; uv[i * 2 + 1] = p.position[i * 3 + 1] / k.tile; }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        mat = R().pbr(k.pbr, k.tile);
        if (p.color) { mat = mat.clone(); mat.vertexColors = true; }   // the library's own material is the model's too
      } else mat = new THREE.MeshStandardMaterial({ color: k.color || 0xffffff, vertexColors: !!p.color, roughness: k.rough, metalness: k.metal, side: THREE.DoubleSide });
      if (k.lit) lit.push([mat, new THREE.Color(k.lit)]);
      const m = new THREE.Mesh(geo, mat);
      m.name = p.name; m.castShadow = p.name !== 'grass' && !k.pbr; m.receiveShadow = true;
      m.userData.own = !k.pbr || !!p.color;
      g.add(m);
    }
    return { group: g, lit };
  }
  function drop() {
    const old = world;
    world = null;
    old?.group.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); if (m.userData.own) m.material.dispose(); } });
  }
  function placeWorld() {
    const site = E.siteOf(boxOf() || THING);
    if (world?.id !== S.place || !E.siteFits(world.site, site)) {
      const built = E.buildWorld(S.place, site), old = world;
      world = { id: S.place, site: built.site, ground: built.ground, ...groupOf(built) };
      R().setWorld(world.group, { ground: world.ground && (S.ground || world.ground), floor: site.floor });
      old?.group.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); if (m.userData.own) m.material.dispose(); } });
    } else R().setWorld(world.group, { ground: world.ground && (S.ground || world.ground), floor: world.site.floor });
  }

  // ---- the light ----
  const sun = () => ({ ...view.style.sun, hour: S.hour });
  function applyLight() {
    if (!active) return;
    if (S.hour == null) S.hour = E.hourFor(view.style.sun, S.moment);
    view.style.sun.hour = S.hour;
    const at = sunPosition(sun());
    if (S.follow) S.turn = E.sunBehind(at.dir, mc.cam.eye, mc.cam.target);
    const l = E.lightAt(at.altitude, S);
    for (const [mat, col] of world?.lit || []) { mat.emissive.copy(col); mat.emissiveIntensity = l.night * 1.6; }
    R().setLight(l);
  }
  /** The moment of the day the hour is at (for the button that is on), or null. */
  const momentNow = () => Object.keys(E.MOMENTS).find((m) => Math.abs(E.hourFor(view.style.sun, m) - S.hour) < 0.06) || null;

  // ---- on and off ----
  async function start() {
    if (active) return;
    if (!R()) throw new Error('Realistik is not here');
    if (dravo.views.current() !== 'render') await dravo.views.set('render');
    const wait = api.busy(w().building);
    try {
      await new Promise((r) => setTimeout(r, 30));   // the loader is drawn first
      active = true;
      placeWorld();
      applyLight();
      document.documentElement.classList.add('dv-render-on');
    } catch (e) { active = false; throw e; } finally { wait.done(); }
    paintPanel(true);
  }
  function ended() {   // the realistic view was left: what it had is gone
    if (!active) return;
    active = false;
    drop();
    document.documentElement.classList.remove('dv-render-on');
    if (!panel.hidden) show(false); else paintPanel(true);   // the panel is the realistic view's
  }
  api.onStop(api.bus.on('realistic.changed', ({ on } = {}) => { if (!on) ended(); }));
  async function leave() { show(false); if (dravo.views.current() === 'render') await dravo.views.set('model'); }

  /** Change settings: place, ground, hour or moment, cloud, turn, power, exposure; shape, long, quality; path, seconds. */
  async function set(o = {}) {
    const c = cleanOptions(o), was = S;
    S = { ...S, ...c };
    if (c.moment) S.hour = E.hourFor(view.style.sun, c.moment);
    if (c.turn != null && c.follow == null) S.follow = false;
    keep();
    if (!active) return state();
    if (S.place !== was.place) {
      if (c.ground == null) S.ground = '';
      const wait = api.busy(w().building);
      try { await new Promise((r) => setTimeout(r, 30)); placeWorld(); applyLight(); } finally { wait.done(); }
    } else {
      if (S.ground !== was.ground) placeWorld();
      if (['hour', 'cloud', 'turn', 'follow', 'power', 'exposure'].some((k) => S[k] !== was[k])) applyLight();
    }
    paintPanel();
    return state();
  }

  // ---- the camera ----
  const viewAspect = () => view.w / Math.max(1, view.h);
  const aspect = () => E.SHAPES[S.shape] || viewAspect();
  function putCamera(c) {
    mc.cam.set({ ...mc.cam.toJSON(), ...c, persp: true });
    mc.cam.up = null;
    view.invalidate();
    paintPanel();
  }
  /** Where the camera stands: position (engine.js SPOTS), or eye and target; lens in mm; save: the name of a scene to keep it as. */
  function look({ position, eye, target, lens, save } = {}) {
    const fov = lens ? fovOf(Math.min(135, Math.max(12, lens))) : mc.cam.fov;
    if (position) putCamera(E.spot(position, boxOf() || THING, { fov, aspect: Math.min(aspect(), viewAspect()) }));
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
    await start();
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
      const canvas = await R().shoot((take) => take({ w: W, h: H, samples: E.QUALITY[c.quality], cam: { ...cam, fov: E.fovFor(cam.fov, viewAspect(), W / H) }, onProgress: tell }));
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
      const at = E.travel(c.path, boxOf(), { from: { eye: mc.cam.eye, target: mc.cam.target, fov: mc.cam.fov }, cams });
      const sink = await createVideoSink({ kind: sup.mp4 ? 'mp4' : sup.webm ? 'webm' : 'png', w: W, h: H, fps: FPS, app: 'Dravo' });
      try {
        await R().shoot(async (take) => {
          for (let i = 0; i < n; i++) {
            const q = at(c.path === 'orbit' ? i / n : i / (n - 1));   // a whole turn ends where it began: no frame twice
            await sink.add(await take({ w: W, h: H, samples: FILM_SAMPLES, cam: { ...q, fov: E.fovFor(q.fov, viewAspect(), W / H) }, onProgress: (f) => tell((i + f) / n) }), i);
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
      on: active, place: S.place, places: Object.keys(E.WORLDS), ground: S.ground || 'own', light: { hour: S.hour, moment: S.hour == null ? S.moment : momentNow(), sunHeight: Math.round(s.altitude), cloud: S.cloud, turn: S.turn, follow: S.follow, power: S.power, exposure: S.exposure },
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
  api.onStop(() => { R()?.stopShoot?.(); if (active) R()?.setWorld?.(null); ended(); panel.remove(); frame.remove(); });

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
    lens: [() => w().lens, 14, 100, 1, (v) => `${Math.round(v)} mm`], seconds: [() => w().seconds, 2, 30, 1, (v) => `${v} ${w().sec}`],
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
  const M_ICON = { morning: 'ti-sunrise', noon: 'ti-sun-high', afternoon: 'ti-sun', golden: 'ti-sunset-2', dusk: 'ti-haze', night: 'ti-moon-stars' };

  let key = '', timer = 0, held = false;
  function paintPanel(now = false) { clearTimeout(timer); if (now) draw(); else timer = setTimeout(draw, 40); }
  function draw() {
    paintFrame();
    if (panel.hidden || held) return;
    const t = w(), n = model().scenes.length, k = JSON.stringify([document.documentElement.lang, S, active, job?.kind, Math.round(lensOf(mc.cam.fov)), n, !!boxOf()]);
    if (k === key) return;
    key = k;
    const was = panel.contains(document.activeElement) ? { ...document.activeElement.dataset } : null, y = panel.querySelector('.dv-rn-body')?.scrollTop || 0;
    const head = row('dv-rn-head', row('dv-rn-title', iconEl('renderstudio'), el('b', '', RENDER_NAME)), el('span', 'dv-rn-sub', t.sub), btn('close', { title: t.close, cls: 'dv-rn-x', ico: 'close' }));
    const body = el('div', 'dv-rn-body'), foot = el('footer', 'dv-rn-foot');
    body.append(
      part(t.place, opts('place', 'dv-rn-tiles', Object.entries(E.WORLDS).map(([id, x]) => [id, t.places[id], x.icon]), active ? S.place : null)),
      part(t.light, opts('moment', 'dv-rn-grid', Object.keys(E.MOMENTS).map((m) => [m, t.moments[m], M_ICON[m]]), S.hour == null ? S.moment : momentNow()), slider('hour', S.hour ?? E.hourFor(view.style.sun, S.moment)), slider('cloud', S.cloud),
        fold('light', t.more, slider('turn', S.turn), row('dv-rn-grid is-two', btn('follow', { v: '1', label: t.follow, title: t.followTip, on: S.follow }), btn('follow', { v: '0', label: t.real, title: t.realTip, on: !S.follow && !S.turn })), slider('power', S.power), slider('exposure', S.exposure), E.WORLDS[S.place].ground && row('dv-rn-line', el('span', '', t.ground), grounds()))),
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
    close: () => show(false), place: async (v) => { if (active) return set({ place: v }); await set({ place: v }); return start(); }, moment: (v) => lit({ moment: v }), spot: (v) => { look({ position: v }); return start(); },
    follow: (v) => lit(v === '1' ? { follow: true } : { follow: false, turn: 0 }), scene: () => keepScene(), shape: (v) => set({ shape: v }), long: (v) => set({ long: Number(v) }), quality: (v) => set({ quality: v }), path: (v) => set({ path: v }),
    shoot: () => savePicture(), film: () => saveFilm(), stop: () => R().stopShoot(), ai: () => api.use('ai-chat')?.open?.(),
  };
  panel.addEventListener('click', (e) => { const b = e.target.closest('button[data-act]'); if (b && !b.disabled) run(() => ACT[b.dataset.act](b.dataset.v)); });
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
    cancelAnimationFrame(raf);
    if (k !== 'seconds') raf = requestAnimationFrame(() => applyLight());
  });
  panel.addEventListener('change', (e) => {
    const k = e.target.dataset?.k;
    held = false;
    if (k === 'ground') run(() => lit({ ground: e.target.value }));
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
      { id: 'picture', label: w().shoot, icon: 'ti-camera', title: w().shoot, run: () => savePicture() },
      { id: 'leave', label: w().leave, icon: 'ti-arrow-back-up', title: w().leave, run: () => leave() },
    ],
  });
  let refit = 0;
  api.onStop(api.bus.on('model.changed', () => {
    paintPanel();
    clearTimeout(refit);
    refit = setTimeout(() => { if (active && !job && !E.siteFits(world?.site, E.siteOf(boxOf() || THING))) { placeWorld(); applyLight(); } }, 700);
  }));
  api.onStop(() => clearTimeout(refit));
  api.onStop(view.addDrawHook({ after: () => { if (!panel.hidden) paintPanel(); } }));   // the lens and the frame follow the view

  const face = { open: openPanel, start, leave, set, look, picture, film, savePicture, saveFilm, stop: () => R()?.stopShoot?.(), state, keepScene };
  registerRenderAi(api, face);
  return face;
}

if (typeof document !== 'undefined') dravo.feature({ id: 'render', requires: ['core', 'viewbar', 'realistic'], activate: (api) => api.provide(activateRender(api)) });
