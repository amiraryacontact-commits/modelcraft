// SPDX-License-Identifier: Apache-2.0
/**
 * Dravo Look: how the 3D scene looks, in every screen mode. "Professional" adds, over the core's own view and without changing
 * the model or its materials: a soft graded background, light from an environment with a neutral tone curve, a contact shadow on
 * the ground, ambient occlusion in the corners, and an endless grid whose major and minor lines fade away. "Classic" is the
 * core's view as it was. Everything hangs on the view's draw hooks (view3d.js addDrawHook), so turning it off leaves nothing.
 *
 * The Realistic view, a matched photo and the hidden-line style have their own look: this one steps aside for them.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const LOOKS = ['pro', 'classic'];
/** More triangles than this, or a weak GPU: the light version (no ambient occlusion). */
export const AO_TRIANGLES = 2_000_000;
const SLOW_MS = 55, SLOW_FRAMES = 12;

/** A software or very old GPU, by the name WebGL gives it. */
export const isWeakGpu = (name) => /swiftshader|llvmpipe|software|basic render|softpipe|mali-4|adreno \(tm\) [1-4]\d\d\b|intel.*hd graphics (?:[2-5]\d{3}|family)\b/i.test(String(name || ''));

/** The light of the scene by style: with the sun's shadows on the sun leads, without them the environment does. */
export function lookLight({ shadows = false, dark = false, sunUp = true } = {}) {
  return shadows
    ? { hemi: 0.35, sun: sunUp ? 2.4 : 0, env: sunUp ? 0.5 : 0.35, exposure: 1 }
    : { hemi: 0.5, sun: 1.5, env: dark ? 0.5 : 0.55, exposure: 1 };
}
/** The background's stops, top to bottom, and how dark its corners get. */
export function lookSky(dark) {
  return dark
    ? { stops: [[0, '#1b1d21'], [0.52, '#2b2e34'], [1, '#17181b']], corner: 0.34 }
    : { stops: [[0, '#dfe5ec'], [0.55, '#f8f9fa'], [1, '#e8e8e6']], corner: 0.07 };
}

/** The background as a picture: a gradient, a vignette, and a little noise so the steps between its shades do not show. */
function skyTexture(dark) {
  const c = document.createElement('canvas'), W = c.width = 640, H = c.height = 640, g = c.getContext('2d');
  const s = lookSky(dark), l = g.createLinearGradient(0, 0, 0, H);
  for (const [at, col] of s.stops) l.addColorStop(at, col);
  g.fillStyle = l; g.fillRect(0, 0, W, H);
  const v = g.createRadialGradient(W / 2, H / 2, W * 0.32, W / 2, H / 2, W * 0.74);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${s.corner})`);
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  const px = g.getImageData(0, 0, W, H), d = px.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 2.4; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(px, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return t;
}

const GRID_VERT = `varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const GRID_FRAG = `varying vec3 vP; uniform vec3 uInk; uniform vec2 uAt; uniform float uReach; uniform float uAlpha; uniform float uCell;
float lines(vec2 p, float cell, vec2 dv, float w) { vec2 a = abs(fract(p / cell - 0.5) - 0.5) * cell / max(dv, vec2(1e-9)); return 1.0 - min(min(a.x, a.y) / w, 1.0); }
void main() {
  vec2 dv = fwidth(vP.xy);
  float lod = max(0.0, log(length(dv) * 9.0 / uCell) / log(10.0) + 1.0), f = fract(lod);
  float c0 = uCell * pow(10.0, floor(lod)), c1 = c0 * 10.0, c2 = c1 * 10.0;
  float minor = lines(vP.xy, c0, dv, 1.0) * (1.0 - f) * 0.45, mid = lines(vP.xy, c1, dv, 1.0) * mix(0.8, 0.45, f), major = lines(vP.xy, c2, dv, 1.2) * mix(1.0, 0.8, f);
  float d = length(vP.xy - uAt) / uReach;
  float a = max(max(minor, mid), major) * uAlpha * (1.0 - smoothstep(0.15, 1.0, d));
  if (a < 0.004) discard;
  gl_FragColor = vec4(uInk, a);
}`;

const QUAD_VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BLUR_FRAG = `varying vec2 vUv; uniform sampler2D uT; uniform vec2 uD;
void main() { float s = 0.0, w = 0.0; for (int i = -7; i <= 7; i++) { float k = exp(-float(i * i) / 22.0); s += textureLod(uT, vUv + uD * float(i), 0.0).a * k; w += k; } gl_FragColor = vec4(0.0, 0.0, 0.0, s / w); }`;
// ambient occlusion from the depth alone: the position and normal of a pixel come from its neighbours' depths
const AO_FRAG = `varying vec2 vUv; uniform sampler2D uZ; uniform mat4 uP; uniform mat4 uI; uniform vec2 uS; uniform float uR; uniform float uK;
vec3 at(vec2 uv) { vec4 p = uI * vec4(vec3(uv, textureLod(uZ, uv, 0.0).x) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  if (textureLod(uZ, vUv, 0.0).x > 0.99999) { gl_FragColor = vec4(1.0); return; }
  vec3 p = at(vUv); vec2 e = 1.0 / uS;
  vec3 r = at(vUv + vec2(e.x, 0.0)) - p, l = p - at(vUv - vec2(e.x, 0.0)), t = at(vUv + vec2(0.0, e.y)) - p, b = p - at(vUv - vec2(0.0, e.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
  float w = uP[2][3] == 0.0 ? 1.0 : -p.z;                       // an orthographic view has no depth in its scale
  vec2 rad = clamp(vec2(uP[0][0], uP[1][1]) * uR / w * 0.5, vec2(0.0), vec2(0.12));
  float o = 0.0, turn = ign(gl_FragCoord.xy) * 6.2831853;
  for (int i = 0; i < 12; i++) {
    float k = (float(i) + 0.5) / 12.0, a = turn + float(i) * 2.3999632;
    vec3 v = at(vUv + vec2(cos(a), sin(a)) * rad * sqrt(k)) - p;
    float d = length(v);
    o += max(0.0, dot(n, v / max(d, 1e-6)) - 0.08) * (1.0 - smoothstep(uR * 0.6, uR * 1.6, d));
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - o / 12.0 * uK, 0.0, 1.0)), 1.0);
}`;
const AO_OUT = `varying vec2 vUv; uniform sampler2D uT; uniform sampler2D uZ; uniform vec2 uS;
void main() {
  float z = textureLod(uZ, vUv, 0.0).x, s = 0.0, w = 0.0;
  if (z > 0.99999) discard;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 q = vUv + vec2(float(x), float(y)) / uS; float k = exp(-abs(textureLod(uZ, q, 0.0).x - z) / max(1e-6, (1.0 - z) * 0.02 + 1e-5)); s += textureLod(uT, q, 0.0).r * k; w += k; }
  gl_FragColor = vec4(vec3(w > 0.0 ? s / w : 1.0), 1.0);
}`;

/** The passes that work on whole pictures: the contact shadow's blur and the ambient occlusion. */
function createPasses(renderer) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; sc.add(quad);
  const mat = (fragmentShader, uniforms, more = {}) => new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false, toneMapped: false, ...more });
  const own = [quad.geometry];
  const keep = (o) => (own.push(o), o);
  return {
    mat: (...a) => keep(mat(...a)), keep,
    run(m, target) { quad.material = m; renderer.setRenderTarget(target); renderer.render(sc, cam); },
    dispose() { for (const o of own) o.dispose(); },
  };
}

/** The scene drawn once with one material: only the model's faces, everything else out of the way, and the renderer as it was after. */
function facesOnly(view, material, target, camera, passes, { clear = 0 } = {}) {
  const r = view.renderer, s = view.scene, off = [];
  const was = { target: r.getRenderTarget(), color: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha(), auto: r.autoClear, shadow: r.shadowMap.autoUpdate, over: s.overrideMaterial, bg: s.background };
  for (const c of s.children) if (c !== view.root && c.visible) { c.visible = false; off.push(c); }
  view.root.traverse((o) => { if (o.visible && ((o.isLine || o.isPoints || o.isSprite) || o.userData.cap)) { o.visible = false; off.push(o); } });
  try {
    r.shadowMap.autoUpdate = false; r.autoClear = true;
    s.overrideMaterial = material; s.background = null;
    r.setClearColor(0x000000, clear);
    r.setRenderTarget(target); r.render(s, camera);
  } finally {
    for (const o of off) o.visible = true;
    s.overrideMaterial = was.over; s.background = was.bg;
    r.setRenderTarget(was.target); r.setClearColor(was.color, was.alpha); r.autoClear = was.auto; r.shadowMap.autoUpdate = was.shadow;
  }
}

/** The contact shadow: the model seen from under the ground, darker where it is closer, blurred, on a plane. Redrawn only when the model changes. */
function createContact(view, passes) {
  const N = 512, rt = [0, 1].map(() => passes.keep(new THREE.WebGLRenderTarget(N, N, { generateMipmaps: false })));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const depth = passes.keep(new THREE.ShaderMaterial({ side: THREE.DoubleSide, toneMapped: false,
    vertexShader: 'varying float vZ; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vZ = gl_Position.z * 0.5 + 0.5; }',
    fragmentShader: 'varying float vZ; void main() { float k = 1.0 - clamp(vZ, 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, k * k); }' }));
  const blur = passes.mat(BLUR_FRAG, { uT: null, uD: new THREE.Vector2() });
  const plane = new THREE.Mesh(passes.keep(new THREE.PlaneGeometry(1, 1)), passes.keep(new THREE.MeshBasicMaterial({ map: rt[0].texture, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })));
  plane.renderOrder = -2; plane.visible = false; plane.userData.dravoLook = true; plane.raycast = () => {};
  let stamp = '';
  return {
    plane,
    redo() { stamp = ''; },
    update(dark) {
      const bb = view.bb, st = view.style;
      const ok = bb && !view.clip.length && st.mode !== 'wire' && bb.max[2] - bb.min[2] > 1e-4;
      plane.visible = !!ok;
      if (!ok) { stamp = ''; return; }
      const now = [view.sceneStamp?.() ?? view.model.version, bb.min.join(), bb.max.join()].join('|');
      const w = bb.max[0] - bb.min[0], d = bb.max[1] - bb.min[1], h = bb.max[2] - bb.min[2], pad = Math.max(w, d, h) * 0.18, size = Math.max(w, d) + 2 * pad;
      plane.material.opacity = (dark ? 0.75 : 0.42) * (st.shadows ? 0.7 : 1);
      if (now === stamp) return;
      stamp = now;
      const cx = (bb.min[0] + bb.max[0]) / 2, cy = (bb.min[1] + bb.max[1]) / 2;
      // a building with its anchors or footings a little under the floor stands on the floor, not on their ends
      const z = (bb.min[2] < 0 && bb.max[2] > 0 && -bb.min[2] < h * 0.2 ? 0 : bb.min[2]) - Math.max(1e-3, h * 1e-4);
      // looks straight up from the ground; its picture is mirrored left to right, so the plane is too
      Object.assign(cam, { left: -size / 2, right: size / 2, top: size / 2, bottom: -size / 2, near: 0, far: Math.min(h * 1.02, Math.max(size * 0.12, h * 0.2)) });
      cam.position.set(cx, cy, z); cam.up.set(0, 1, 0); cam.lookAt(cx, cy, z + 1); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      const r = view.renderer, was = { t: r.getRenderTarget(), c: r.getClearColor(new THREE.Color()), a: r.getClearAlpha() };
      facesOnly(view, depth, rt[0], cam, passes);
      r.setClearColor(0, 0);
      for (const [from, to, x, y] of [[0, 1, 1, 0], [1, 0, 0, 1], [0, 1, 2.4, 0], [1, 0, 0, 2.4]]) {
        blur.uniforms.uT.value = rt[from].texture; blur.uniforms.uD.value.set(x / N, y / N);
        passes.run(blur, rt[to]);
      }
      r.setRenderTarget(was.t); r.setClearColor(was.c, was.a);
      plane.position.set(cx, cy, z); plane.scale.set(-size, size, 1);
    },
  };
}

/** The endless grid on the drawing floor. */
function createGrid(view, passes) {
  const m = passes.keep(new THREE.ShaderMaterial({ vertexShader: GRID_VERT, fragmentShader: GRID_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 3,
    uniforms: { uInk: { value: new THREE.Color() }, uAt: { value: new THREE.Vector2() }, uReach: { value: 10 }, uAlpha: { value: 0.3 }, uCell: { value: 0.01 } } }));
  const mesh = new THREE.Mesh(passes.keep(new THREE.PlaneGeometry(1, 1)), m);
  mesh.renderOrder = -3; mesh.frustumCulled = false; mesh.userData.dravoLook = true; mesh.raycast = () => {};
  return {
    mesh,
    update(on, dark) {
      mesh.visible = on;
      if (!on) return;
      const c = view.cam, t = c.target || [0, 0, 0], R = view.radius || 20, reach = Math.max((c.distance || R) * 3.2, R * 0.6);
      m.uniforms.uInk.value.set(dark ? '#aab2bd' : '#5b6672'); m.uniforms.uAlpha.value = dark ? 0.2 : 0.3;
      m.uniforms.uAt.value.set(t[0], t[1]); m.uniforms.uReach.value = reach;
      mesh.position.set(t[0], t[1], -1e-4 * Math.max(1, R * 0.05)); mesh.scale.set(reach * 2, reach * 2, 1);
    },
  };
}

/** Ambient occlusion, laid over the finished picture (it keeps the canvas's own antialiasing). */
function createAo(view, passes) {
  let z = null, ao = null, size = '';
  const depth = passes.keep(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }));
  const calc = passes.mat(AO_FRAG, { uZ: null, uP: new THREE.Matrix4(), uI: new THREE.Matrix4(), uS: new THREE.Vector2(), uR: 1, uK: 1 });
  const out = passes.mat(AO_OUT, { uT: null, uZ: null, uS: new THREE.Vector2() }, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  const free = () => { z?.depthTexture?.dispose(); z?.dispose(); ao?.dispose(); z = ao = null; size = ''; };
  return {
    free,
    draw(cam, dark) {
      const r = view.renderer, target = r.getRenderTarget(), pr = r.getPixelRatio();
      const v = target ? { x: target.width, y: target.height } : r.getDrawingBufferSize(new THREE.Vector2());
      const k = target ? 1 : 1 / Math.max(1, pr), W = Math.max(2, Math.round(v.x * k)), H = Math.max(2, Math.round(v.y * k));
      if (W * H > 6e6) return;   // a very large picture: without it
      if (size !== W + 'x' + H) {
        free(); size = W + 'x' + H;
        z = new THREE.WebGLRenderTarget(W, H, { depthTexture: new THREE.DepthTexture(W, H, THREE.FloatType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
        ao = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false });
      }
      depth.clippingPlanes = view.clip;
      facesOnly(view, depth, z, cam, passes);
      const u = calc.uniforms, R = view.radius || 20;
      u.uZ.value = z.depthTexture; u.uP.value.copy(cam.projectionMatrix); u.uI.value.copy(cam.projectionMatrixInverse); u.uS.value.set(W, H);
      u.uR.value = Math.min(R * 0.06, (view.cam.distance || R) * 0.09); u.uK.value = dark ? 1.5 : 1.7;
      const auto = r.autoClear;
      try {
        r.autoClear = false;
        passes.run(calc, ao);
        out.uniforms.uT.value = ao.texture; out.uniforms.uZ.value = z.depthTexture; out.uniforms.uS.value.set(W, H);
        passes.run(out, target);
      } finally { r.setRenderTarget(target); r.autoClear = auto; }
    },
  };
}

globalThis.dravo?.feature({
  id: 'look',
  requires: ['core'],
  activate(api) {
    const { mc } = api, view = mc.view, r = view.renderer, L = (k, v, fb) => api.t('look.' + k, v, fb);
    const kept = { look: 'pro', grid: true, ...(api.storage.get('look', null) || {}) };
    if (!LOOKS.includes(kept.look)) kept.look = 'pro';
    let gpu = '';
    try { const gl = r.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch { /* the name stays unknown */ }
    let light = isWeakGpu(gpu), worn = false, sky = null, skyDark = null, env = null, broken = false;
    const passes = createPasses(r), contact = createContact(view, passes), grid = createGrid(view, passes), ao = createAo(view, passes);
    view.scene.add(contact.plane, grid.mesh);

    const dark = () => (document.documentElement.dataset.space || '') === 'model';
    const elsewhere = () => document.documentElement.classList.contains('sg-realistic-on');
    const on = () => kept.look === 'pro' && !broken && !elsewhere();

    function envMap() {
      if (!env) { const p = new THREE.PMREMGenerator(r); env = p.fromScene(new RoomEnvironment(), 0.04).texture; p.dispose(); }
      return env;
    }
    const hide = () => { contact.plane.visible = grid.mesh.visible = false; };
    /** The core's view as it was. The Realistic view's own light is left alone: it is only stepped aside for. */
    function release() {
      hide();
      if (!worn) return;
      worn = false;
      view.scene.environmentRotation.set(0, 0, 0);
      if (elsewhere()) return;
      view.scene.environment = null; view.scene.environmentIntensity = 1;
      r.toneMapping = THREE.NoToneMapping; r.toneMappingExposure = 1;
      if (view.scene.background === sky) view.applyTheme();
      view.hemi.color.setHex(0xffffff); view.hemi.groundColor.setHex(0x8a8f96); view.sunLight.color.setHex(0xffffff);
      view.updateLights();
      ao.free();
    }
    function wear() {
      const d = dark(), st = view.style, plain = st.mode === 'hidden', s = view.scene;
      if (!sky || skyDark !== d) { const old = sky; sky = skyTexture(d); skyDark = d; if (s.background === old && old) s.background = sky; old?.dispose(); }
      // a matched photo is a background of its own; hidden-line faces are drawn in the flat sheet colour
      if (plain) { if (s.background === sky) view.applyTheme(); } else if (!s.background || s.background.isColor) s.background = sky;
      const l = lookLight({ shadows: st.shadows, dark: d, sunUp: view.sunInfo?.up !== false });
      s.environment = envMap(); s.environmentIntensity = l.env; s.environmentRotation.set(Math.PI / 2, 0, 0);
      r.toneMapping = plain ? THREE.NoToneMapping : THREE.NeutralToneMapping; r.toneMappingExposure = l.exposure;   // flat faces stay the sheet's colour
      view.hemi.intensity = l.hemi; view.sunLight.intensity = l.sun;
      view.hemi.color.setHex(0xffffff); view.hemi.groundColor.setHex(0x8a8f96); view.sunLight.color.setHex(0xffffff);
      worn = true;
      const u = view.ui();
      contact.update(d);
      grid.update(kept.grid && !u.present && !u.floorGrid, d);
    }
    let last = 0, slow = 0, tris = 0;
    const aoOn = () => !light && view.style.mode === 'shaded' && !view.stereoOn() && !view.panes && !view.meshEditState && tris < AO_TRIANGLES;
    /** A failure of the look must never take the drawing away: back to the classic one, said once. */
    const guard = (f) => (...a) => { if (!on()) { if (worn || grid.mesh.visible) release(); return; } try { f(...a); } catch (e) { broken = true; release(); console.warn('Dravo Look:', e); } };
    api.onStop(view.addDrawHook({
      built: guard(wear),
      drawn: guard((cam) => { tris = r.info.render.triangles; if (aoOn() && view.bb) ao.draw(cam, skyDark); }),
      after: guard(() => {   // frames drawn one after another (a turning camera) that come too slowly: the light version for this session
        const now = performance.now(), dt = now - last; last = now;
        if (light || document.hidden || dt > 250) { slow = 0; return; }
        slow = dt > SLOW_MS ? slow + 1 : Math.max(0, slow - 1);
        if (slow > SLOW_FRAMES) { light = true; ao.free(); }
      }),
    }));
    api.onStop(api.bus.on('realistic.changed', (e) => { if (!e?.on && kept.look !== 'pro') { worn = true; release(); } view.invalidate(); }));

    function set(next = {}) {
      if (next.look !== undefined && LOOKS.includes(next.look)) { kept.look = next.look; broken = false; light = isWeakGpu(gpu); slow = 0; }
      if (next.grid !== undefined) kept.grid = !!next.grid;
      api.storage.set('look', { look: kept.look, grid: kept.grid });
      if (!on()) release();
      view.dropCache?.(); view.builtFor = null; contact.redo(); view.invalidate();
      api.bus.emit('look.changed', state());
      return state();
    }
    const state = () => ({ look: kept.look, grid: kept.grid, light, active: worn });

    // Settings › Dravo: the look, after the screen mode
    const pane = document.querySelector('dialog[data-app-settings] [data-settings-pane="app"]');
    if (pane) {
      const fs = document.createElement('fieldset');
      fs.className = 'shell-set dv-set dv-mode-set'; fs.dataset.secGroup = 'dravo';
      const legend = document.createElement('legend'); legend.textContent = L('title', {}, 'Scene');
      const seg = document.createElement('div'); seg.className = 'dv-mode-seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', legend.textContent);
      const NAMES = { pro: L('pro', {}, 'Professional'), classic: L('classic', {}, 'Classic') };
      for (const k of LOOKS) { const b = document.createElement('button'); b.type = 'button'; b.dataset.dvLook = k; b.textContent = NAMES[k]; seg.append(b); }
      const lab = document.createElement('label'), box = document.createElement('input'); lab.className = 'dv-look-grid'; box.type = 'checkbox'; lab.append(box, ' ' + L('grid', {}, 'Ground grid'));
      const note = document.createElement('p'); note.className = 'dv-mode-note'; note.textContent = L('note', {}, 'Professional: graded background, environment light, contact shadow and a fading grid. Classic: the plain view.');
      fs.append(legend, seg, lab, note);
      const after = pane.querySelector('.dv-mode-set'); if (after) after.after(fs); else pane.prepend(fs);
      const paint = () => { for (const b of seg.children) { const y = b.dataset.dvLook === kept.look; b.classList.toggle('is-on', y); b.setAttribute('aria-pressed', String(y)); } box.checked = kept.grid; box.disabled = kept.look !== 'pro'; };
      seg.addEventListener('click', (e) => { const b = e.target.closest('[data-dv-look]'); if (b) set({ look: b.dataset.dvLook }); });
      box.addEventListener('change', () => set({ grid: box.checked }));
      api.onStop(api.bus.on('look.changed', paint)); paint();
      api.onStop(() => fs.remove());
    }

    api.ai.tools.register({
      name: 'scene_look', label: L('ai', {}, 'Scene look'), group: 'view', safety: 'edit',
      description: 'How the 3D scene looks on screen: look "pro" (graded background, environment light, contact shadow, ambient occlusion) or "classic" (the plain view), and the fading ground grid on or off. Never changes the model.',
      input_schema: { type: 'object', properties: { look: { type: 'string', enum: LOOKS }, grid: { type: 'boolean' } } },
      run: (i) => ({ ok: true, ...set(i || {}) }),
    });
    api.onStop(() => { kept.look = 'classic'; release(); view.scene.remove(contact.plane, grid.mesh); sky?.dispose(); env?.dispose(); ao.free(); passes.dispose(); view.invalidate(); });
    api.provide({ set, state, LOOKS });
  },
});
