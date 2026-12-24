// SPDX-License-Identifier: Apache-2.0
/**
 * bake.js — draws one of Baku's places all the way round, by path tracing: eight pictures of 45°, each sent to the work folder as
 * half floats (light as it is, not toned) with a second one of how much air lies in front of each point. pano.py makes a panorama of them.
 *   ?shot=baku_bulvar|baku_icheri|baku_buxta|baku_night      window.bake.look(view) a quick look, window.bake.run(samples) all of it
 */
import * as THREE from 'three';
import * as GPU from 'three/webgpu';
import { WebGPUPathTracer, OIDNDenoiser } from 'three-gpu-pathtracer/webgpu';
import { initUNetFromURL } from 'oidn-webgpu';
import { buildCity } from './city.js';
import { KINDS } from '/assets/apps/modelcraft/dev/dravo/addons/render/flora.js';
import { random } from './skins.js';

const SHOTS = { baku_bulvar: { place: 'bulvar' }, baku_icheri: { place: 'icheri' }, baku_buxta: { place: 'buxta' }, baku_night: { place: 'bulvar', night: true } };
const shot = new URLSearchParams(location.search).get('shot') || 'baku_bulvar', { place, night = false } = SHOTS[shot], say = (t) => { document.getElementById('s').textContent = t; };
const W = 1152, H = 1600, F = 1360, TOP = 0.713, AIR = 1 / 9500;   // of a view: its size, its focal length (pixels), how far up it goes (tangent); air: the light lost in a metre

const bin = (u) => fetch(u, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(u); return r.arrayBuffer(); });
const pic = async (u, srgb) => { const t = await new THREE.TextureLoader().loadAsync(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 16; return t; };
const sky = async (n, w, h) => { const t = new THREE.DataTexture(new Uint16Array(await bin(`/out/${shot}_${n}.bin`)), w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; return t; };

/** The trees of Dravo's own flora (Z up): nearer ones whole, further ones of few large leaves. */
function plants() {
  const R = random(5), kinds = [['oak', [0.085, 0.115, 0.036]], ['pine', [0.06, 0.09, 0.04]], ['poplar', [0.038, 0.062, 0.03]], ['oak', [0.13, 0.145, 0.085]], ['bush', [0.075, 0.105, 0.04]]], b = { dry: 0.15 };   // planes and limes, the pines of the shore, cypresses, olives, shrubs
  const geo = ({ P, N, C, I }, green) => { const g = new THREE.BufferGeometry(), col = new Float32Array(C.length); for (let i = 0; i < C.length; i++) col[i] = C[i] < 0 ? -C[i] : Math.min(0.9, C[i] * green[i % 3]); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((P.length / 3) * 2), 2)); g.setIndex(I); return g; };
  const out = kinds.map(([k, green]) => { const K = KINDS[k], two = [0, 1]; return { near: two.map((i) => geo(K.make(R, i, b), green)), far: two.map((i) => geo(K.far(R, i, b), green)) }; });
  out.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide });
  return out;
}

async function make() {
  say('the map…');
  const [data, h, ground, near, waves, env, back] = await Promise.all([bin('/out/city.json').then((b) => JSON.parse(new TextDecoder().decode(b))), bin('/out/height.bin'), pic('/out/ground_far.png', true), pic(`/out/ground_${place}.png`, true), pic('/out/waves.png'), sky('env', 2048, 1024), sky('back', 4096, 2048)]);
  say('the city…'); await new Promise((r) => setTimeout(r, 30));
  const t0 = performance.now(), city = buildCity({ data, heights: new Float32Array(h), place, night, ground, near, waves, plants: plants() }), scene = new THREE.Scene();
  city.rotation.x = -Math.PI / 2; scene.add(city); city.updateMatrixWorld(true);
  scene.environment = env; scene.background = back;
  const camera = new THREE.PerspectiveCamera((2 * Math.atan(TOP) * 180) / Math.PI, 1, 0.3, 45000), full = Math.round(2 * TOP * F);
  // a city is larger than what WebGPU allows unasked: as much as this card has
  const { limits } = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), requiredLimits = Object.fromEntries(['maxStorageBufferBindingSize', 'maxBufferSize', 'maxStorageBuffersPerShaderStage'].map((k) => [k, limits[k]]));
  const renderer = new GPU.WebGPURenderer({ antialias: false, powerPreference: 'high-performance', requiredLimits }); renderer.setPixelRatio(1); renderer.toneMapping = THREE.ACESFilmicToneMapping; await renderer.init();
  document.body.append(renderer.domElement);
  let fault = null; renderer.backend.device.addEventListener('uncapturederror', (e) => { fault ??= e.error.message; });
  const tracer = new WebGPUPathTracer(renderer);
  Object.assign(tracer, { maxBounces: 5, maxTransparentBounces: 4, filterGlossyFactor: 0.4, clampIndirect: night ? 3 : 12, minSamples: 1, renderDelay: 0, fadeDuration: 0, dynamicLowRes: false, adaptiveFrameBudget: true, targetFrameTime: 60 });
  tracer.setDenoiser(new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: '/assets/dravo-rt/oidn/rt_hdr_alb_nrm.tza' }));
  const { GenerateMeshBVHWorker } = await import('/assets/dravo-rt/three-mesh-bvh/src/workers/GenerateMeshBVHWorker.js');
  tracer.setBVHWorker(class extends GenerateMeshBVHWorker { getWorker() { return new Worker('/assets/dravo-rt/three-mesh-bvh/src/workers/generateMeshBVH.bundled.worker.js'); } });
  const { TSL } = GPU, haze = new GPU.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); haze.colorNode = TSL.vec3(TSL.positionView.length().mul(-AIR).exp(), 0, 0);
  const aim = (view, w = W, k = 1) => {   // view 0…7: 0 looks east, then south, as a panorama goes
    renderer.setSize(Math.round(w * k), Math.round(H * k), false);
    camera.fov = (2 * Math.atan(TOP) * 180) / Math.PI; camera.aspect = w / full; camera.setViewOffset(w, full, 0, 0, w, H);
    const a = ((view + 0.5) / 8 - 0.5) * 2 * Math.PI; camera.position.set(0, 1.65, 0); camera.lookAt(Math.cos(a), 1.65, Math.sin(a)); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  };
  const read = async (rt, w, h2) => { const d = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h2); return d instanceof Uint16Array ? d : new Uint16Array(d.buffer, d.byteOffset, d.byteLength / 2); };
  const target = (o) => new GPU.RenderTarget(W, H, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, ...o });
  const air = target({ samples: 4 }), light = target({ depthBuffer: false });
  const send = (name, d) => fetch(`/save/${name}`, { method: 'POST', body: d });
  let set = false;
  const state = { info: { ...city.userData, ms: Math.round(performance.now() - t0) }, city, scene, camera, renderer, tracer, view: -1, samples: 0, busy: false, error: null };
  /** The rasterised view: is everything where it should be? */
  state.look = (view, k = 0.5) => { aim(view, W, k); renderer.toneMappingExposure = state.exposure || 1; renderer.render(scene, camera); };
  /** A closer look at one thing: deg from north, how wide, how far up (degrees). */
  state.zoom = (deg, fov, up, samples, w = 1200, h = 900) => state.trace(() => { renderer.setSize(w, h, false); camera.clearViewOffset(); const a = ((deg - 90) * Math.PI) / 180; camera.fov = fov; camera.aspect = w / h; camera.position.set(0, 1.65, 0); camera.lookAt(Math.cos(a), 1.65 + Math.tan((up * Math.PI) / 180), Math.sin(a)); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true); }, samples);
  state.trace = async (view, samples, k = 1) => {
    if (typeof view === 'function') view(); else aim(view, W, k);
    if (!set) { say('the tracer…'); await tracer.setScene(scene, camera); set = true; } else tracer.setCamera(camera);
    tracer.maxSamples = samples; tracer.reset();
    const q = renderer.backend.device.queue;
    for (;;) { await Promise.race([q.onSubmittedWorkDone(), new Promise((r) => setTimeout(r, 3000))]); await new Promise((r) => setTimeout(r, 0)); renderer.toneMappingExposure = state.exposure || 1; tracer.renderSample(); if (tracer.complete) break; if (fault) throw new Error(fault); }
    tracer.renderSample();
  };
  state.keep = async (view) => {
    tracer.renderTo(light, { output: 'beauty' });
    await send(`${shot}_${view}_light.bin`, await read(light, light.width, light.height));
    const { background, environment } = scene, map = renderer.toneMapping; scene.background = null; scene.environment = null; scene.overrideMaterial = haze; renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor(0xffffff, 1);
    renderer.setRenderTarget(air); renderer.render(scene, camera); renderer.setRenderTarget(null);
    Object.assign(scene, { background, environment, overrideMaterial: null }); renderer.toneMapping = map;
    await send(`${shot}_${view}_air.bin`, await read(air, W, H));
  };
  state.run = async (samples = 160, views = [0, 1, 2, 3, 4, 5, 6, 7]) => {
    state.busy = true; state.error = null;
    try { for (const v of views) { const t = performance.now(); state.view = v; say(`${shot}: view ${v + 1} of 8`); await state.trace(v, samples); await state.keep(v); state.took = Math.round((performance.now() - t) / 1000); } say('done'); } catch (e) { state.error = String(e?.stack || e); say(state.error); } finally { state.busy = false; }
  };
  // ?run=128 draws all of it at once, then goes on to the next shot named in ?then=a,b
  const ask = new URLSearchParams(location.search), then = (ask.get('then') || '').split(',').filter(Boolean);
  if (ask.get('run')) state.run(+ask.get('run')).then(() => { if (!state.error && then.length) location.href = `/?shot=${then[0]}&run=${ask.get('run')}&then=${then.slice(1)}`; });
  else say('ready');
  return state;
}
make().then((s) => { window.bake = s; }, (e) => { window.bakeError = String(e?.stack || e); say(window.bakeError); });
