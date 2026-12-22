/* Dravo — Realtime Realistic Visualization & WebGPU Path-Tracing Studio
 * Ported & adapted from sketch-render-ai (path-tracer.ts, SceneStudio.tsx, materials.ts):
 * - Real atmospheric Sky Dome + Procedural HDR Equirect Sky Environment + RoomEnvironment PMREM
 * - Realistic 1K PBR Ground Plane (diffuse + normal + ARM) with soft 4096x4096 PCF shadows
 * - Natural Sunlight & Hemisphere Lighting synced with Dravo Sun controls + Sky Presets
 * - Automatic PBR Material Upgrade (Lambert -> MeshStandardMaterial) + 180 CC0 Polyhaven PBR Library
 * - Realtime Progressive WebGPU Path Tracing (three-gpu-pathtracer/webgpu + Intel OIDN AI Denoiser)
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { dravo } from './dravo/kernel.js';
import { sunPosition } from './sun.js';
import { material as libMaterial } from './render/materials.js';

const PBR_BASE = '/assets/dravo-pbr';
const OIDN_WEIGHTS_URL = '/assets/dravo-rt/oidn/rt_hdr_alb_nrm.tza';

// zenith, horizon, ground: the sky that lights the traced picture (sRGB). Paler than the sky that is seen (grad): its light is on
// every shadow, and a deep blue zenith paints white walls blue.
const SKY_PRESETS = {
  daylight: {
    label: 'Gündüz',
    zenith: [0.62, 0.74, 0.90],
    horizon: [0.90, 0.95, 1.0],
    ground: [0.36, 0.34, 0.31],
    grad: ['#6b9bd4', '#b9d4ee', '#e9eff5', '#cfc9be'],
    sunColor: 0xfff5e6,
    sunIntensity: 2.7,
    hemiSky: 0xdce8f8,
    hemiGround: 0x8b8273,
    hemiIntensity: 0.72,
    envIntensity: 0.85,
    exposure: 1.02,
    sunHour: 14.5,
  },
  golden: {
    label: 'Qızıl saat',
    zenith: [0.52, 0.56, 0.68],
    horizon: [1.0, 0.76, 0.52],
    ground: [0.28, 0.23, 0.19],
    grad: ['#3e5c8e', '#9e8ba2', '#f3b986', '#9e8068'],
    sunColor: 0xffc888,
    sunIntensity: 3.1,
    hemiSky: 0xffdfc2,
    hemiGround: 0x6e5b4c,
    hemiIntensity: 0.62,
    envIntensity: 0.75,
    exposure: 1.05,
    sunHour: 17.75,
  },
  studio: {
    label: 'Studiyo',
    zenith: [0.85, 0.87, 0.90],
    horizon: [0.96, 0.96, 0.97],
    ground: [0.76, 0.75, 0.73],
    grad: ['#dfe3e8', '#eef0f3', '#f7f7f8', '#dfddd8'],
    sunColor: 0xffffff,
    sunIntensity: 2.1,
    hemiSky: 0xf4f6fa,
    hemiGround: 0xb5b2ab,
    hemiIntensity: 0.95,
    envIntensity: 0.95,
    exposure: 1.0,
    sunHour: 13.0,
  },
  dusk: {
    label: 'Axşam',
    zenith: [0.16, 0.20, 0.32],
    horizon: [0.26, 0.31, 0.48],
    ground: [0.08, 0.09, 0.12],
    grad: ['#141e38', '#2c3d63', '#616d8a', '#262933'],
    sunColor: 0x9fc2ff,
    sunIntensity: 1.35,
    hemiSky: 0x5d79b3,
    hemiGround: 0x262933,
    hemiIntensity: 0.55,
    envIntensity: 0.55,
    exposure: 1.08,
    sunHour: 19.5,
  },
};

const GROUND_PRESETS = [
  { id: 'brushed_concrete_04', label: 'Beton', size: 3.2, color: 0xd4d0c8, roughness: 0.88 },
  { id: 'cobblestone_pavement', label: 'Daş döşəmə', size: 2.4, color: 0xc8c3ba, roughness: 0.90 },
  { id: 'clean_asphalt', label: 'Asfalt', size: 2.8, color: 0x8e9196, roughness: 0.92 },
  { id: 'brick_pavement_03', label: 'Kərpic', size: 2.2, color: 0xc9b4a2, roughness: 0.88 },
  { id: 'studio_matte', label: 'Studiyo Mat', size: 4.0, color: 0xdedcd7, roughness: 0.94 },
];

const GROUP_LABELS = {
  all: 'Hamısı',
  wood: 'Ağac',
  concrete: 'Beton',
  stone: 'Daş',
  brick: 'Kərpic',
  tiles: 'Kafel',
  plaster: 'Suvaq',
  metal: 'Metal',
  fabric: 'Parça',
  asphalt: 'Asfalt',
  cobblestone: 'Döşəmə daşı',
  roofing: 'Dam',
  ground: 'Torpaq',
};

/** How far the sky dome is from the view's middle, and so how far the realistic view sees. */
const SKY_R = 750;

/** Procedural sky equirect texture compatible with both WebGL & WebGPU (UnsignedByteType needs no float32-filterable). */
function makeSkyEnvironment(preset) {
  const w = 256;
  const h = 128;
  const data = new Uint8Array(w * h * 4);
  const { zenith, horizon, ground } = preset;
  for (let y = 0; y < h; y++) {
    const v = 1 - y / (h - 1);   // 0: the zenith. A data texture's first row is its bottom one: written the other way the sky lit the scene from below
    let c;
    if (v < 0.5) {
      const t = Math.pow(v / 0.5, 2.2);
      c = zenith.map((z, i) => z + (horizon[i] - z) * t);
    } else {
      const t = Math.min(1, (v - 0.5) / 0.08);
      c = horizon.map((hz, i) => hz + (ground[i] - hz) * t);
    }
    const r = Math.min(255, Math.max(0, Math.round(c[0] * 255)));
    const g = Math.min(255, Math.max(0, Math.round(c[1] * 255)));
    const b = Math.min(255, Math.max(0, Math.round(c[2] * 255)));
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Atmospheric sky dome texture (Z-up: zenith = +Z, horizon = Z=0). */
function makeSkyDomeTexture(preset) {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, preset.grad[0]);
  grad.addColorStop(0.36, preset.grad[1]);
  grad.addColorStop(0.50, preset.grad[2]);
  grad.addColorStop(0.54, preset.grad[3]);
  grad.addColorStop(1.0, preset.grad[3]);
  g.fillStyle = grad;
  g.fillRect(0, 0, 8, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Box-projected meter UVs for meshes that lack UVs (ported from sketch-render-ai/src/lib/materials.ts). */
function ensureUVs(mesh, tileMeters = 2.0) {
  const geo = mesh.geometry;
  if (!geo) return;
  const pos = geo.getAttribute('position');
  if (!pos) return;
  // once per geometry and tile size: a draw must not allocate and upload a new uv buffer for every mesh
  if (geo.userData.dravoUvTile === tileMeters && geo.userData.dravoUvCount === pos.count) return;
  // the geometry's own uvs (textured faces) are kept so they can be put back
  if (geo.userData.dravoUvTile === undefined && geo.getAttribute('uv')) geo.userData.dravoOrigUv = geo.getAttribute('uv');
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const nor = geo.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  const inv = 1 / Math.max(0.1, tileMeters);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    let u, v;
    if (az >= ax && az >= ay) {
      u = x; v = y;
    } else if (ax >= ay) {
      u = y; v = z;
    } else {
      u = x; v = z;
    }
    uv[i * 2] = u * inv;
    uv[i * 2 + 1] = v * inv;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.userData.dravoUvTile = tileMeters;
  geo.userData.dravoUvCount = pos.count;
}

/** Undo ensureUVs: the geometry's own uvs back (or none), so View3D's cached geometry is as it built it. */
function restoreUVs(mesh) {
  const geo = mesh.geometry;
  if (!geo || geo.userData.dravoUvTile === undefined) return;
  if (geo.userData.dravoOrigUv) geo.setAttribute('uv', geo.userData.dravoOrigUv);
  else geo.deleteAttribute('uv');
  delete geo.userData.dravoUvTile;
  delete geo.userData.dravoUvCount;
  delete geo.userData.dravoOrigUv;
}

const texLoader = new THREE.TextureLoader();
const TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'displacementMap', 'lightMap'];
/** Whether a texture has a picture to draw (still loading or failed: no). */
const texReady = (t) => !t || (t.image != null && t.image.complete !== false && (t.image.width > 0 || t.image.data != null || t.isDataTexture || t.isCompressedTexture));

/** The material as the path tracer can take it: when one of its maps has no picture yet, a copy without those maps. */
function tracerSafe(mat) {
  if (!mat || TEX_KEYS.every((k) => texReady(mat[k]))) return mat;
  const m = mat.clone();
  for (const k of TEX_KEYS) if (!texReady(m[k])) m[k] = null;
  if (!mat.map || !texReady(mat.map)) m.color.copy(mat.color);
  return m;
}
const pbrMatCache = new Map();
/** Pictures still on their way, and who wants to know when one has come (the traced scene was built without it). */
const texWaiting = new Set(), texArrived = new Set();

function loadTex(url, srgb, repeat = 1, onFail = null) {
  const done = () => { texWaiting.delete(url); for (const f of texArrived) f(); };
  texWaiting.add(url);
  const t = texLoader.load(url, done, undefined, () => { console.warn('Dravo PBR: not found', url); onFail?.(t); done(); });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

function getPbrMaterial(id, tileMeters = 2.0, repeatOverride = null) {
  const key = `${id}@${repeatOverride || tileMeters}`;
  if (pbrMatCache.has(key)) return pbrMatCache.get(key);
  const rep = repeatOverride || 1;
  // A map that does not load (the PBR folder moved, a file missing) leaves the material: a plain one rather than a black one,
  // and nothing the path tracer cannot read (a texture without its image stops it).
  let mat = null;
  const drop = (t) => {
    if (!mat) return;
    for (const k of TEX_KEYS) if (mat[k] === t) mat[k] = null;
    if (t === map) mat.color.setHex(GROUND_PRESETS.find((g) => g.id === id)?.color ?? 0xd8d4cc);
    if (t === arm) { mat.roughness = 0.85; mat.metalness = 0; }
    mat.needsUpdate = true;
  };
  const map = loadTex(`${PBR_BASE}/${id}/diff.jpg`, true, rep, drop);
  const normalMap = loadTex(`${PBR_BASE}/${id}/nor.jpg`, false, rep, drop);
  const arm = loadTex(`${PBR_BASE}/${id}/arm.jpg`, false, rep, drop);
  mat = new THREE.MeshStandardMaterial({
    name: `dravo-pbr:${id}`,
    color: 0xffffff,
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    aoMap: arm,
    aoMapIntensity: 0.65,
    roughnessMap: arm,
    roughness: 1.0,
    metalnessMap: arm,
    metalness: 1.0,
    side: THREE.DoubleSide,
  });
  mat.userData.dravoPbrId = id;
  mat.userData.tileMeters = tileMeters;
  pbrMatCache.set(key, mat);
  return mat;
}

/** Check WebGPU availability once. */
let webgpuPromise = null;
function hasWebGPU() {
  webgpuPromise ??= (async () => {
    try {
      return Boolean(navigator.gpu && (await navigator.gpu.requestAdapter()));
    } catch {
      return false;
    }
  })();
  return webgpuPromise;
}

/**
 * Realtime WebGPU Path-Tracing Overlay (ported from sketch-render-ai/src/lib/path-tracer.ts).
 * Mirrors Dravo's Z-up scene into a Y-up Three.js scene for WebGPUPathTracer + Intel OIDN Denoiser.
 */
class DravoPathTracer {
  constructor(renderer, WebGPUPathTracer, OIDNDenoiser, initUNetFromURL) {
    this.renderer = renderer;
    this.canvas = renderer.domElement;
    this.canvas.className = 'sg-pt-canvas';
    this.scene = new THREE.Scene();
    this.pivot = new THREE.Group();
    this.pivot.rotation.x = -Math.PI / 2; // Convert Dravo Z-up -> Three.js Y-up
    this.scene.add(this.pivot);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 5000);
    this.sun = new THREE.DirectionalLight(0xfff5e6, 2.7);
    this.scene.add(this.sun, this.sun.target);

    this.targetSamples = 64;
    this.firstCheckpoint = 16;
    this.active = false;
    this.presenting = false;
    this.sceneReady = false;
    this.disposed = false;
    this.resetAt = performance.now();
    this.rafId = 0;
    this.onStatus = null;
    this.status = { stage: 'starting', samples: 0, target: this.targetSamples, denoised: false, sps: 0 };

    const tracer = new WebGPUPathTracer(renderer);
    tracer.maxBounces = 6;
    tracer.maxTransparentBounces = 10;
    tracer.filterGlossyFactor = 0.5;
    tracer.clampIndirect = 8;
    tracer.minSamples = 1;
    tracer.renderDelay = 40;
    tracer.fadeDuration = 180;
    tracer.dynamicLowRes = true;
    tracer.adaptiveFrameBudget = true;
    tracer.targetFrameTime = 16;
    tracer.stableNoise = true;
    tracer.maxSamples = this.firstCheckpoint;
    this.tracer = tracer;

    this.denoiser = null;
    if (OIDNDenoiser && initUNetFromURL) {
      try {
        const denoiser = new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: OIDN_WEIGHTS_URL });
        denoiser.addEventListener('error', (e) => {
          console.warn('Dravo OIDN:', e?.error || e);
          tracer.setDenoiser(null);
          this.denoiser = null;
        });
        tracer.setDenoiser(denoiser);
        this.denoiser = denoiser;
      } catch (err) {
        console.warn('Dravo OIDN unavailable:', err);
      }
    }

    tracer.addEventListener('progress', (e) => {
      if (e.stage === 'rendering' && e.samples) {
        const busyDenoise = tracer.maxSamples > 0 && e.samples.min >= tracer.maxSamples && !tracer.complete;
        this.emit({
          stage: busyDenoise && this.denoiser ? 'denoising' : 'rendering',
          samples: Math.min(this.targetSamples, Math.round(e.samples.avg)),
          sps: Math.round(e.samples.samplesPerSecond || 0),
        });
      } else if (e.stage !== 'rendering') {
        this.emit({ stage: e.stage, denoised: false });
      }
    });
    tracer.addEventListener('complete', () => {
      if (tracer.maxSamples < this.targetSamples) {
        this.emit({ stage: 'rendering', samples: tracer.maxSamples, denoised: Boolean(this.denoiser) });
        tracer.maxSamples = this.targetSamples;
        return;
      }
      this.emit({ stage: 'complete', samples: this.targetSamples, denoised: Boolean(this.denoiser) });
    });
  }

  static async create() {
    const [{ WebGPURenderer }, { WebGPUPathTracer, OIDNDenoiser }, oidnMod] = await Promise.all([
      import('three/webgpu'),
      import('three-gpu-pathtracer/webgpu'),
      import('oidn-webgpu').catch(() => ({})),
    ]);
    const renderer = new WebGPURenderer({ antialias: false, alpha: false });
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(1);
    await renderer.init();
    return new DravoPathTracer(renderer, WebGPUPathTracer, OIDNDenoiser, oidnMod.initUNetFromURL);
  }

  emit(patch) {
    this.status = { ...this.status, target: this.targetSamples, ...patch };
    this.onStatus?.(this.status);
  }

  setSize(w, h) {
    const rw = Math.max(1, Math.round(w * 0.75));
    const rh = Math.max(1, Math.round(h * 0.75));
    this.renderer.setSize(rw, rh, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    if (this.sceneReady) this.reset();
  }

  /**
   * One finished picture of the scene, off the screen's own size: { w, h, samples, cam (the app's camera or { eye, target, fov }) }
   * → a 2D canvas. The live picture has to be stopped first and started again after it (picture() below).
   */
  async shoot({ w, h, samples = 192, cam, signal, onProgress }) {
    const t = this.tracer, keep = { target: this.targetSamples, low: t.dynamicLowRes, delay: t.renderDelay };
    // as fast as the graphics card takes them, not one a frame: a page in the background has few or no frames
    const queue = this.renderer.backend?.device?.queue, pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const next = async () => { await Promise.race([queue ? queue.onSubmittedWorkDone() : pause(16), pause(2000)]); await pause(0); };
    try {
      this.renderer.setSize(w, h, false);
      this.targetSamples = samples;
      t.dynamicLowRes = false;
      t.renderDelay = 0;
      this.sceneReady = false;   // syncCamera: no reset of the live kind
      this.syncCamera(cam, w, h);
      this.sceneReady = true;
      t.updateCamera();
      t.maxSamples = samples;
      t.reset();
      for (;;) {
        await next();
        if (signal?.aborted) throw new DOMException('stopped', 'AbortError');
        t.renderSample();
        if (t.complete) break;
        onProgress?.(Math.min(0.99, (this.status.stage === 'rendering' ? this.status.samples : this.status.stage === 'denoising' ? samples : 0) / samples));
      }
      t.renderSample();   // the denoised picture is drawn by the frame after the last sample; read in the same turn, while it is there
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
      c.getContext('2d').drawImage(this.canvas, 0, 0, w, h);
      return c;
    } finally {
      this.sceneReady = true;
      this.targetSamples = keep.target;
      t.dynamicLowRes = keep.low;
      t.renderDelay = keep.delay;
    }
  }

  syncCamera(mcCam, w, h) {
    const eye = mcCam.eye || [10, -10, 8];
    const tgt = mcCam.target || [0, 0, 0];
    // Transform Z-up (x, y, z) -> Y-up (x, z, -y)
    this.camera.position.set(eye[0], eye[2], -eye[1]);
    this.camera.up.set(0, 1, 0);
    this.camera.fov = mcCam.fov || 42;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.near = 0.05;
    this.camera.far = 4000;
    this.camera.lookAt(tgt[0], tgt[2], -tgt[1]);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    if (this.sceneReady) {
      this.tracer.updateCamera();
      this.reset();
    }
  }

  syncSunAndSky(preset, sunLight) {
    if (this.skyEnv) this.skyEnv.dispose();
    this.skyEnv = makeSkyEnvironment(preset);
    this.scene.environment = this.skyEnv;
    this.scene.background = this.skyEnv;
    this.scene.environmentIntensity = preset.envIntensity * 1.6;   // the live picture has the hemisphere light too; here the sky is all of it
    this.renderer.toneMappingExposure = preset.exposure;
    if (sunLight) {
      const p = sunLight.position.clone().sub(sunLight.target.position);   // its direction: a model away from the origin is lit as in the live view
      this.sun.position.set(p.x, p.z, -p.y);
      this.sun.color.setHex(preset.sunColor);
      this.sun.intensity = preset.sunIntensity;
    }
    if (this.sceneReady) {
      this.tracer.updateEnvironment();
      this.tracer.updateLights();
      this.reset();
    }
  }

  async rebuildFromView(view, groundMesh, preset, world = null) {
    if (this.disposed) return;
    // Clear old mirrored meshes
    while (this.pivot.children.length) {
      const ch = this.pivot.children.pop();
      this.pivot.remove(ch);
    }
    view.root.updateMatrixWorld(true);
    const cloneRoot = new THREE.Group();
    const mirror = (obj) => {
      if (!obj.isMesh || !obj.visible || !obj.geometry) return;
      const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!srcMat) return;
      let mat;
      if (srcMat.isMeshStandardMaterial || srcMat.isMeshPhysicalMaterial) {
        mat = tracerSafe(srcMat);
      } else {
        mat = new THREE.MeshStandardMaterial({
          color: srcMat.color ? srcMat.color.clone() : new THREE.Color(0xedeae3),
          map: texReady(srcMat.map) ? srcMat.map || null : null,
          roughness: 0.72,
          metalness: 0.04,
          transparent: srcMat.transparent,
          opacity: srcMat.opacity,
          side: THREE.DoubleSide,
          vertexColors: !!srcMat.vertexColors,
        });
      }
      const m = new THREE.Mesh(obj.geometry, mat);
      m.applyMatrix4(obj.matrixWorld);
      cloneRoot.add(m);
    };
    view.root.traverse(mirror);
    world?.traverse(mirror);   // what stands round the model (setWorld)

    // Add realistic ground plane (real diffuse/PBR floor for contact shadows + GI bounce)
    if (groundMesh?.geometry && groundMesh.visible) {
      const gMat = groundMesh.material;
      const gm = new THREE.Mesh(
        groundMesh.geometry.clone(),
        gMat && gMat.isMeshStandardMaterial
          ? tracerSafe(gMat)
          : new THREE.MeshStandardMaterial({ color: 0xd4d0c8, roughness: 0.9, metalness: 0 })
      );
      gm.position.copy(groundMesh.position);
      gm.scale.copy(groundMesh.scale);
      cloneRoot.add(gm);
    }

    // Ensure every mesh has normals & UVs for WebGPUPathTracer BVH
    cloneRoot.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      if (!o.geometry.getAttribute('normal')) o.geometry.computeVertexNormals();
      if (!o.geometry.getAttribute('uv')) ensureUVs(o, 2.0);
    });

    this.pivot.add(cloneRoot);
    this.pivot.updateMatrixWorld(true);
    this.syncSunAndSky(preset, view.sunLight);

    this.sceneReady = false;
    this.presenting = false;
    this.emit({ stage: 'building', samples: 0, denoised: false });
    if (typeof this.tracer.setSceneAsync === 'function') {
      await this.tracer.setSceneAsync(this.scene, this.camera);
    } else {
      await this.tracer.setScene(this.scene, this.camera);
    }
    if (this.disposed) return;
    this.sceneReady = true;
    this.presenting = true;
    this.reset();
    this.startLoop();
  }

  reset() {
    this.shown = false;
    this.resetAt = performance.now();
    this.tracer.maxSamples = Math.min(this.firstCheckpoint, this.targetSamples);
    this.tracer.reset();
  }

  startLoop() {
    if (this.rafId || this.disposed) return;
    const tick = () => {
      if (this.disposed || !this.active) {
        this.rafId = 0;
        return;
      }
      // The denoiser finishes between frames: the tracer is then complete, but only its next renderSample draws the
      // denoised picture and fires "complete" (which moves the render on to the full sample count). One more frame, then rest.
      if (this.sceneReady && (!this.tracer.complete || !this.shown)) {
        try {
          this.tracer.renderSample();
          this.shown = this.tracer.complete;
        } catch (err) {
          console.warn('Dravo PT renderSample:', err);
        }
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    this.active = false;
    this.canvas.style.opacity = '0';
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  dispose() {
    this.stop();
    this.disposed = true;
    try { this.tracer.dispose(); } catch {}
    try { this.skyEnv?.dispose(); } catch {}
    try { this.renderer.dispose(); } catch {}
    this.canvas.remove();
  }
}

/* ============================================================================
 * Main Dravo Realistic Studio Controller
 * ============================================================================ */
function activateRealistic(api) {
  const mc = api.mc;

  const view = mc.view;
  const state = {
    enabled: false,
    skyKey: 'daylight',
    groundId: 'brushed_concrete_04',
    rayTracing: false,
    webgpuSupported: null,
    manifest: null,
    activeGroup: 'all',
    search: '',
    applyTarget: 'selection', // 'selection' | 'model' | 'ground'
    customMeshMats: new Map(), // defId -> THREE.Material
    pt: null,
    ptBusy: false,
    light: null,      // a light of its own in place of the sky preset (setLight)
    world: null,      // a THREE.Group round the model (setWorld)
    noGround: false,  // that world has its own ground
    shooting: false,  // a picture is being made: the live one waits
    ptTimer: null,
  };

  // 1. Create Sky Dome (Z-up: rotated so polar axis is +Z) & Realistic Ground Plane
  const light = () => state.light || SKY_PRESETS[state.skyKey] || SKY_PRESETS.daylight;
  const skyGeo = new THREE.SphereGeometry(SKY_R, 48, 28);
  const skyMat = new THREE.MeshBasicMaterial({
    map: makeSkyDomeTexture(SKY_PRESETS.daylight),
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.rotation.x = Math.PI / 2; // +Y pole -> +Z zenith
  skyDome.renderOrder = -100;
  skyDome.visible = false;
  skyDome.frustumCulled = false;
  view.scene.add(skyDome);

  const groundGeo = new THREE.CircleGeometry(320, 64);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0xd4d0c8,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.FrontSide,
  });
  const realGround = new THREE.Mesh(groundGeo, groundMat);
  realGround.position.set(0, 0, -0.002);
  realGround.receiveShadow = true;
  realGround.visible = false;
  view.scene.add(realGround);

  // PMREM RoomEnvironment for crisp reflections
  let pmremEnv = null;
  let savedBg = null;
  let savedToneMapping = view.renderer.toneMapping;
  let savedExposure = view.renderer.toneMappingExposure;
  let savedSun = null;

  function ensureEnv() {
    if (pmremEnv) return pmremEnv;
    try {
      const pmrem = new THREE.PMREMGenerator(view.renderer);
      pmremEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {
      pmremEnv = makeSkyEnvironment(SKY_PRESETS[state.skyKey]);
    }
    return pmremEnv;
  }

  function applyGroundPreset(id) {
    state.groundId = id;
    state.noGround = false;
    const preset = GROUND_PRESETS.find((g) => g.id === id) || GROUND_PRESETS[0];
    if (id === 'studio_matte') {
      realGround.material = new THREE.MeshStandardMaterial({
        color: preset.color,
        roughness: preset.roughness,
        metalness: 0.0,
        side: THREE.FrontSide,
      });
    } else {
      const repeat = Math.round(640 / (preset.size || 2.8));
      const mat = getPbrMaterial(id, preset.size, repeat);
      mat.side = THREE.FrontSide;
      realGround.material = mat;
    }
    realGround.receiveShadow = true;
    view.invalidate();
    if (state.rayTracing) schedulePtRebuild();
    updateHudState();
  }

  function applySkyPreset(key) {
    state.skyKey = key;
    state.light = null;
    applyLight();
  }
  /** The light now (the preset's or the one given) on the sky, the sun and the traced scene. */
  function applyLight() {
    const p = light();
    if (skyMat.map) skyMat.map.dispose();
    skyMat.map = makeSkyDomeTexture(p);
    skyMat.needsUpdate = true;

    if (state.enabled) {
      view.scene.environment = ensureEnv();
      view.scene.environmentIntensity = p.envIntensity;
      view.renderer.toneMapping = THREE.NeutralToneMapping;
      view.renderer.toneMappingExposure = p.exposure;
      view.renderer.outputColorSpace = THREE.SRGBColorSpace;
      view.sunLight.color.setHex(p.sunColor);
      view.sunLight.intensity = p.sunIntensity;
      view.hemi.color.setHex(p.hemiSky);
      view.hemi.groundColor.setHex(p.hemiGround);
      view.hemi.intensity = p.hemiIntensity;

      // Sync Dravo's sun hour so shadows match the sky preset
      if (view.style && view.style.sun) {
        if (p.sunHour != null) view.style.sun.hour = p.sunHour;
        view.style.shadows = true;
      }
      if (mc.ui?.shadows && !mc.ui.shadows.checked) {
        mc.ui.shadows.checked = true;
        mc.ui.shadows.dispatchEvent(new Event('change'));
      }
      if (view.sunLight.shadow.mapSize.x < 4096) {
        view.sunLight.shadow.mapSize.set(4096, 4096);
        view.sunLight.shadow.map?.dispose();
        view.sunLight.shadow.map = null;
      }
      view.updateLights?.();
      turnSun(p);
      view.invalidate();
      if (state.pt && state.rayTracing && !state.shooting) {
        state.pt.syncSunAndSky(p, view.sunLight);
      }
    }
    updateHudState();
  }

  /** The sun turned round the model by the light's own angle (the hour gives its height; updateLights puts it back each build). */
  function turnSun(p) {
    if (!p.turn && !p.night) return;
    const s = view.sunLight, c = s.target.position, d = s.position.clone().sub(c), R = d.length(), sp = sunPosition(view.style.sun);
    // under the horizon there is a moon, high on the other side
    const dir = new THREE.Vector3(...(sp.up ? sp.dir : [-0.45, -0.55, 0.7])).normalize().applyAxisAngle(new THREE.Vector3(0, 0, 1), -((p.turn || 0) * Math.PI) / 180);
    s.position.copy(c).addScaledVector(dir, R);
  }

  /** A library glass as glass: see-through with the sky on it, in the live picture and in the path tracer (light passes in its shadows too). */
  function glassMaterial(m, lib) {
    const g = new THREE.MeshPhysicalMaterial({
      color: m.color.clone(), roughness: lib.rough, metalness: lib.metal, transparent: true, opacity: Math.max(0.08, 1 - lib.glass), depthWrite: false, ior: 1.5,
      side: m.side, clippingPlanes: m.clippingPlanes || [], polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits,
    });
    g.userData.dravoUpgraded = g.userData.dravoGlass = true;
    return g;
  }

  /** Upgrade Dravo's MeshLambertMaterial meshes to MeshStandardMaterial in Realistic Mode. */
  function upgradeSceneMaterials() {
    if (!state.enabled) return;
    const p = light();
    let pane = null;   // the glass just seen: the view draws its opaque back side right after it, on the same geometry
    view.root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      if (pane && obj.geometry === pane && !obj.material.userData.ccMat && !obj.material.userData.dravoGlass) { obj.visible = false; return; }   // another copy of the same pane is glass too
      const custom = state.customMeshMats.get('__all__');
      if (custom && !obj.userData.dravoCustomMat) {
        ensureUVs(obj, custom.userData.tileMeters || 2.0);
        obj.material = custom;
        obj.userData.dravoCustomMat = custom.name || true;   // done: later draws skip this mesh
        obj.castShadow = true;
        obj.receiveShadow = true;
        return;
      }
      const m = obj.material;
      const lib = m.isMeshLambertMaterial && m.userData.ccMat ? libMaterial(m.userData.ccMat) : null;
      if (lib?.glass > 0) obj.material = glassMaterial(m, lib);
      else if (m.isMeshLambertMaterial && !m.userData.dravoUpgraded) {
        const std = new THREE.MeshStandardMaterial({
          color: m.color ? m.color.clone() : new THREE.Color(0xf0ede6),
          map: m.map || null,
          roughness: 0.72,
          metalness: 0.04,
          side: m.side,
          transparent: m.transparent,
          opacity: m.opacity,
          vertexColors: !!m.vertexColors,
          clippingPlanes: m.clippingPlanes || [],
          polygonOffset: m.polygonOffset,
          polygonOffsetFactor: m.polygonOffsetFactor,
          polygonOffsetUnits: m.polygonOffsetUnits,
        });
        std.userData.dravoUpgraded = true;
        obj.material = std;
      }
      const glass = !!obj.material.userData.dravoGlass;
      if (glass) pane = obj.geometry;
      obj.castShadow = !glass;
      obj.receiveShadow = true;
    });
    // Keep sky dome centered on camera & natural lighting intact after View3D.updateLights()
    if (mc.cam?.eye) {
      skyDome.position.set(mc.cam.eye[0], mc.cam.eye[1], 0);
    }
    view.sunLight.color.setHex(p.sunColor);
    view.sunLight.intensity = p.sunIntensity;
    view.hemi.color.setHex(p.hemiSky);
    view.hemi.groundColor.setHex(p.hemiGround);
    view.hemi.intensity = p.hemiIntensity;
    turnSun(p);
  }

  // Every frame keeps the realistic sky, ground, light and PBR materials on (the view's own draw hook, not a replaced draw())
  let lastCamSig = '';
  let lastModelVer = -1;
  api.onStop(view.addDrawHook({ before: beforeFrame, built: upgradeSceneMaterials, after: afterFrame }));
  function beforeFrame() {
    if (state.enabled) {
      skyDome.visible = true;
      realGround.visible = !state.noGround;
      if (view.ground) view.ground.visible = false;   // the materials: once the scene is built (upgradeSceneMaterials), or its first frame and the path tracer get the plain ones
    } else {
      skyDome.visible = false;
      realGround.visible = false;
    }
  }
  function afterFrame() {
    // Sync camera & edits to WebGPU Path Tracer if active
    if (state.enabled && state.rayTracing && state.pt && !state.shooting) {
      const camSig = JSON.stringify(mc.cam.toJSON());
      const ver = mc.model.version;
      if (ver !== lastModelVer) {
        lastModelVer = ver;
        lastCamSig = camSig;
        pausePtAndRebuild();
      } else if (camSig !== lastCamSig) {
        lastCamSig = camSig;
        // Hide PT canvas immediately while orbiting for 60 FPS smoothness, then resume
        state.pt.canvas.style.opacity = '0';
        clearTimeout(state.ptTimer);
        state.ptTimer = setTimeout(() => {
          if (!state.enabled || !state.rayTracing || !state.pt || state.shooting) return;
          state.pt.syncCamera(mc.cam, view.w, view.h);
          state.pt.active = true;
          state.pt.startLoop();
          if (state.pt.presenting) state.pt.canvas.style.opacity = '1';
        }, 160);
      }
    }
  }

  function pausePtAndRebuild() {
    if (!state.pt) return;
    state.pt.canvas.style.opacity = '0';
    schedulePtRebuild();
  }

  function schedulePtRebuild() {
    clearTimeout(state.ptTimer);
    state.ptTimer = setTimeout(async () => {
      if (!state.enabled || !state.rayTracing || state.shooting) return;
      await startOrRebuildPT();
    }, 220);
  }

  async function startOrRebuildPT() {
    if (state.ptBusy) { state.ptAgain = true; return; }   // the model changed while the last scene was being built: once more after it
    const ok = await hasWebGPU();
    if (state.ptBusy) { state.ptAgain = true; return; }
    state.webgpuSupported = ok;
    if (!ok) {
      state.rayTracing = false;
      setPtStatusText('WebGPU dəstəklənmir — WebGL PBR aktivdir');
      updateHudState();
      return;
    }
    state.ptBusy = true;
    state.ptAgain = false;
    // the first start (libraries, BVH, shaders) is a real wait: the Dravo loader over the view until the first frame
    let wait = state.pt ? null : api.busy('Realistik render hazırlanır…', { scope: view.gl.parentElement });
    try {
      if (!state.pt) {
        setPtStatusText('WebGPU Ray Tracing işə salınır…');
        const pt = await DravoPathTracer.create();
        const host = view.gl.parentElement;
        host.insertBefore(pt.canvas, view.over);
        pt.setSize(view.w, view.h);
        pt.onStatus = (st) => {
          if (!state.rayTracing) return;
          if (st.stage === 'building') { setPtStatusText('BVH qurulur…'); wait?.label('Səhnə ray tracing üçün qurulur (BVH)…'); }
          else if (st.stage === 'compiling') { setPtStatusText('WebGPU shaderlər…'); wait?.label('WebGPU shaderləri hazırlanır…'); }
          else if (st.stage === 'denoising') setPtStatusText('OIDN AI təmizləmə…');
          else if (st.stage === 'complete') {
            setPtStatusText(`WebGPU Hazır · ${st.target} spp${st.denoised ? ' · OIDN' : ''}`);
          } else if (st.stage === 'rendering') {
            setPtStatusText(`WebGPU Tracing · ${st.samples}/${st.target}${st.denoised ? ' · OIDN' : ''}`);
          }
          if (state.enabled && state.rayTracing && pt.presenting) {
            pt.canvas.style.opacity = '1';
          }
        };
        state.pt = pt;
      }
      state.pt.setSize(view.w, view.h);
      state.pt.syncCamera(mc.cam, view.w, view.h);
      state.pt.active = true;
      view.draw();   // the meshes of the model as it is now: they are what is traced
      clearTimeout(state.ptTimer);
      lastModelVer = mc.model.version;
      lastCamSig = JSON.stringify(mc.cam.toJSON());
      await state.pt.rebuildFromView(view, realGround, light(), state.world);
      if (state.enabled && state.rayTracing && state.pt.presenting) {
        state.pt.canvas.style.opacity = '1';
      }
    } catch (err) {
      console.warn('Dravo WebGPU PT error:', err);
      state.rayTracing = false;
      setPtStatusText('WebGL PBR Realistik (WebGPU xətası)');
      state.pt?.stop();
    } finally {
      wait?.done();
      wait = null;
      state.ptBusy = false;
      updateHudState();
      if (state.ptAgain) { state.ptAgain = false; pausePtAndRebuild(); }
    }
  }

  function enableRealistic({ sky = 'daylight', ground = 'brushed_concrete_04', rayTracing = true } = {}) {
    if (!state.enabled) {
      savedBg = view.scene.background;
      savedToneMapping = view.renderer.toneMapping;
      savedExposure = view.renderer.toneMappingExposure;
      savedSun = { hour: view.style?.sun?.hour, shadows: !!mc.ui?.shadows?.checked };
    }
    view.reach = SKY_R + 150;   // the sky and the ground to the horizon, however small the model is
    const was = state.enabled;
    state.enabled = true;
    view.noFade = true;   // a group (or a sculpture) open for editing: what is round it is drawn as it is
    if (!was && mc.host?.path?.length) view.builtFor = null;
    document.documentElement.classList.add('sg-realistic-on');
    applyGroundPreset(ground);
    applySkyPreset(sky);
    hud.hidden = false;
    view.invalidate();
    if (!was) api.bus.emit('realistic.changed', { on: true });   // after the bar is shown: what sits under it moves
    if (rayTracing) {
      hasWebGPU().then((ok) => {
        state.webgpuSupported = ok;
        if (ok) {
          state.rayTracing = true;
          schedulePtRebuild();
        } else {
          state.rayTracing = false;
          setPtStatusText('WebGL PBR Realistik');
        }
        updateHudState();
      });
    } else {
      state.rayTracing = false;
      state.pt?.stop();
      setPtStatusText('WebGL PBR Realistik');
      updateHudState();
    }
  }

  // ---- for the add-ons (Dravo Render): a light of its own, a world round the model, a finished picture ----
  /** A light in the presets' form (SKY_PRESETS; turn: degrees round the model, night 0…1), or null: the sky preset's again. */
  function setLight(p) { state.light = p || null; applyLight(); }
  /** What stands round the model: a THREE.Group in world metres (its materials kept as they are); ground: a PBR id, or null when it has its own. */
  function setWorld(group, { ground, floor = 0 } = {}) {
    if (state.world) view.scene.remove(state.world);
    state.world = group || null;
    realGround.position.z = floor - 0.002;
    if (group) {
      view.scene.add(group);
      if (ground) applyGroundPreset(ground);
      state.noGround = !ground;
    } else state.noGround = false;
    view.invalidate();
    if (state.rayTracing) schedulePtRebuild();
  }
  /** A PBR material of the library for a world's own meshes (its picture in metres: uvs are laid when they are missing). */
  const pbr = (id, tile) => getPbrMaterial(id, tile);
  let shootAbort = null;
  /**
   * Finished pictures of the realistic scene, path traced at any size: shoot(async (take) => …), where
   * take({ w, h, samples, cam, onProgress }) → a canvas. The live picture stops for them and goes on after.
   */
  async function shoot(fn) {
    if (state.shooting) throw new Error('Bir şəkil artıq hazırlanır.');
    if (!state.enabled) throw new Error('Realistik görünüş açıq deyil.');
    if (!(await hasWebGPU())) throw new Error('Bu brauzerdə WebGPU yoxdur: yüksək keyfiyyətli şəkil çəkilə bilmir.');
    state.shooting = true;
    const abort = (shootAbort = new AbortController());
    const until = async (ok, ms) => { for (const end = performance.now() + ms; !ok() && performance.now() < end && !abort.signal.aborted;) await new Promise((r) => setTimeout(r, 50)); };
    try {
      clearTimeout(state.ptTimer);
      await until(() => !texWaiting.size, 15000);   // the materials' pictures first: a traced scene without them is another scene
      await until(() => !state.ptBusy, 60000);
      state.ptAgain = false;
      state.rayTracing = true;
      await startOrRebuildPT();   // the model and the world as they are now
      if (!state.pt?.sceneReady || !state.rayTracing) throw new Error('Səhnə render üçün qurula bilmədi.');
      state.pt.stop();
      return await fn((o) => { if (abort.signal.aborted) throw new DOMException('stopped', 'AbortError'); return state.pt.shoot({ ...o, signal: abort.signal }); });
    } finally {
      state.shooting = false;
      shootAbort = null;
      if (state.enabled && state.rayTracing && state.pt) {
        state.pt.setSize(view.w, view.h);
        state.pt.syncCamera(mc.cam, view.w, view.h);
        state.pt.active = true;
        state.pt.startLoop();
        state.pt.canvas.style.opacity = '1';
        lastCamSig = JSON.stringify(mc.cam.toJSON());
        view.invalidate();
      }
      updateHudState();
    }
  }
  const arrived = () => { if (state.enabled) { view.invalidate(); if (state.rayTracing && !state.shooting && !texWaiting.size) schedulePtRebuild(); } };
  texArrived.add(arrived);
  api.onStop(() => texArrived.delete(arrived));

  function disableRealistic() {
    shootAbort?.abort();
    const was = state.enabled;
    state.enabled = false;
    view.noFade = false;
    state.rayTracing = false;
    state.light = null;
    setWorld(null);
    view.reach = 0;
    state.pt?.stop();
    state.customMeshMats.clear();   // a PBR material applied to the model is not put back the next time the mode turns on
    view.root.traverse((obj) => {
      if (!obj.isMesh) return;
      restoreUVs(obj);
      delete obj.userData.dravoCustomMat;
    });
    document.documentElement.classList.remove('sg-realistic-on');
    skyDome.visible = false;
    realGround.visible = false;
    if (view.ground) view.ground.visible = !!view.style?.shadows;
    view.scene.environment = null;
    // the model's own sun and shadows as they were: the hour of a sky is not the model's
    if (was && savedSun && !savedSun.shadows && mc.ui?.shadows?.checked) { mc.ui.shadows.checked = false; mc.ui.shadows.dispatchEvent(new Event('change')); }
    if (was && savedSun && view.style?.sun && savedSun.hour != null) view.style.sun.hour = savedSun.hour;
    savedSun = null;
    view.renderer.toneMapping = savedToneMapping;
    view.renderer.toneMappingExposure = savedExposure;
    view.applyTheme?.();
    view.dropCache?.();
    view.builtFor = null;
    view.invalidate();
    hud.hidden = true;
    updateHudState();
    if (was) api.bus.emit('realistic.changed', { on: false });
  }

  // Apply a Polyhaven 1K PBR material from sketch-render-ai library
  function applyPbrToTarget(item) {
    if (!state.enabled) enableRealistic({ rayTracing: false });
    if (state.applyTarget === 'ground') {
      const repeat = Math.round(640 / (item.size || 2.5));
      const mat = getPbrMaterial(item.id, item.size || 2.5, repeat);
      mat.side = THREE.FrontSide;
      realGround.material = mat;
      view.invalidate();
      if (state.rayTracing) schedulePtRebuild();
      mc.print?.(`Yer materialı: ${item.name}`);
      return;
    }
    const mat = getPbrMaterial(item.id, item.size || 2.0, 1);
    state.customMeshMats.set('__all__', mat);
    view.root.traverse((obj) => {
      if (!obj.isMesh) return;
      ensureUVs(obj, item.size || 2.0);
      obj.material = mat;
      obj.userData.dravoCustomMat = item.id;
    });
    view.invalidate();
    if (state.rayTracing) schedulePtRebuild();
    mc.print?.(`PBR Material tətbiq edildi: ${item.name}`);
  }

  // ============================================================================
  // UI: Top Header Toggle Button + Floating Realistic Studio HUD
  // ============================================================================
  const header = document.querySelector('header.app-bar');
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'sg-rt-header-btn';
  toggleBtn.dataset.rtToggle = '1';
  toggleBtn.title = 'Realistik Vizuallaşdırma (WebGPU PBR & Ray Tracing)';
  toggleBtn.innerHTML = `<i class="ti ti-sparkles"></i><span>Realistik</span>`;
  // the view switch (dravo-viewbar.js: Model · Realistik) is the way in now; the header keeps only app-wide controls.
  // The button stays for the start page's and the HUD's own use.
  toggleBtn.addEventListener('click', () => {
    if (state.enabled) disableRealistic();
    else enableRealistic({ sky: state.skyKey, ground: state.groundId, rayTracing: true });
  });

  // Floating Realistic Studio HUD (top-center-right, sleek & collapsible)
  const hud = document.createElement('div');
  hud.className = 'sg-rt-hud';
  hud.hidden = true;
  hud.innerHTML = `
    <div class="sg-rt-bar">
      <div class="sg-rt-pill-status">
        <span class="sg-rt-dot"></span>
        <span data-rt-status>WebGL PBR Realistik</span>
      </div>
      <div class="sg-rt-seg" data-rt-skies>
        ${Object.entries(SKY_PRESETS)
          .map(([k, v]) => `<button type="button" data-rt-sky="${k}" class="${k === 'daylight' ? 'is-on' : ''}">${v.label}</button>`)
          .join('')}
      </div>
      <select class="sg-rt-select" data-rt-ground title="Realistik yer səthi">
        ${GROUND_PRESETS.map((g) => `<option value="${g.id}">Yer: ${g.label}</option>`).join('')}
      </select>
      <button type="button" class="sg-rt-btn" data-rt-pt-btn title="Realtime WebGPU Path Tracing (OIDN)">
        <i class="ti ti-ray"></i><span>WebGPU Tracing</span>
      </button>
      <button type="button" class="sg-rt-btn" data-rt-pbr-btn title="180+ Realistik PBR Material (Polyhaven)">
        <i class="ti ti-palette"></i><span>PBR Materiallar</span>
      </button>
      <button type="button" class="sg-rt-close" data-rt-exit title="Realistik rejimdən çıx"><i class="ti ti-x"></i></button>
    </div>
    <div class="sg-rt-drawer" data-rt-drawer hidden>
      <div class="sg-rt-drawer-head">
        <input type="search" class="sg-rt-search" data-rt-search placeholder="PBR material axtar (wood, marble, concrete…)" />
        <select class="sg-rt-select" data-rt-target>
          <option value="model">Tətbiq: Bütün model</option>
          <option value="ground">Tətbiq: Yer səthi</option>
        </select>
      </div>
      <div class="sg-rt-groups" data-rt-groups></div>
      <div class="sg-rt-grid" data-rt-grid><div class="sg-rt-loading">PBR kitabxanası yüklənir…</div></div>
    </div>
  `;
  document.body.appendChild(hud);
  api.onStop(() => hud.remove());

  const statusEl = hud.querySelector('[data-rt-status]');
  const ptBtn = hud.querySelector('[data-rt-pt-btn]');
  const pbrBtn = hud.querySelector('[data-rt-pbr-btn]');
  const drawer = hud.querySelector('[data-rt-drawer]');
  const gridEl = hud.querySelector('[data-rt-grid]');
  const groupsEl = hud.querySelector('[data-rt-groups]');
  const searchInput = hud.querySelector('[data-rt-search]');
  const targetSelect = hud.querySelector('[data-rt-target]');
  const groundSelect = hud.querySelector('[data-rt-ground]');

  function setPtStatusText(txt) {
    if (statusEl) statusEl.textContent = txt;
  }

  function updateHudState() {
    toggleBtn.classList.toggle('is-active', state.enabled);
    ptBtn.classList.toggle('is-on', state.rayTracing);
    hud.querySelectorAll('[data-rt-sky]').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.rtSky === state.skyKey);
    });
    if (groundSelect && GROUND_PRESETS.some((g) => g.id === state.groundId)) {
      groundSelect.value = state.groundId;
    }
    const dot = hud.querySelector('.sg-rt-dot');
    if (dot) dot.classList.toggle('is-tracing', state.rayTracing);
  }

  hud.querySelectorAll('[data-rt-sky]').forEach((btn) => {
    btn.addEventListener('click', () => applySkyPreset(btn.dataset.rtSky));
  });

  groundSelect.addEventListener('change', () => applyGroundPreset(groundSelect.value));

  ptBtn.addEventListener('click', () => {
    if (state.rayTracing) {
      state.rayTracing = false;
      state.pt?.stop();
      setPtStatusText('WebGL PBR Realistik');
      updateHudState();
    } else {
      state.rayTracing = true;
      updateHudState();
      startOrRebuildPT();
    }
  });

  hud.querySelector('[data-rt-exit]').addEventListener('click', disableRealistic);

  targetSelect.addEventListener('change', () => {
    state.applyTarget = targetSelect.value;
  });

  async function ensureManifest() {
    if (state.manifest) return state.manifest;
    try {
      const r = await fetch(`${PBR_BASE}/manifest.json`);
      const data = await r.json();
      state.manifest = data.items || [];
    } catch {
      state.manifest = [];
    }
    renderPbrGroups();
    renderPbrGrid();
    return state.manifest;
  }

  function renderPbrGroups() {
    const counts = new Map([['all', state.manifest.length]]);
    for (const it of state.manifest) {
      counts.set(it.group, (counts.get(it.group) || 0) + 1);
    }
    const keys = ['all', ...Object.keys(GROUP_LABELS).filter((k) => k !== 'all' && counts.has(k))];
    groupsEl.innerHTML = keys
      .map((k) => `<button type="button" data-grp="${k}" class="${state.activeGroup === k ? 'is-on' : ''}">${GROUP_LABELS[k] || k} (${counts.get(k)})</button>`)
      .join('');
    groupsEl.querySelectorAll('[data-grp]').forEach((b) => {
      b.addEventListener('click', () => {
        state.activeGroup = b.dataset.grp;
        renderPbrGroups();
        renderPbrGrid();
      });
    });
  }

  function renderPbrGrid() {
    if (!state.manifest) return;
    const q = state.search.trim().toLowerCase();
    const list = state.manifest.filter((it) => {
      if (state.activeGroup !== 'all' && it.group !== state.activeGroup) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.group.toLowerCase().includes(q) ||
        (it.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
    const shown = list.slice(0, 48);
    if (!shown.length) {
      gridEl.innerHTML = `<div class="sg-rt-loading">Uyğun PBR material tapılmadı.</div>`;
      return;
    }
    gridEl.innerHTML = '';
    for (const item of shown) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'sg-rt-mat-card';
      card.title = `${item.name} (${item.size || 2}m)`;
      card.innerHTML = `
        <img src="${PBR_BASE}/${item.id}/thumb.jpg" alt="${item.name}" loading="lazy" />
        <span>${item.name}</span>
      `;
      card.addEventListener('click', () => applyPbrToTarget(item));
      gridEl.appendChild(card);
    }
  }

  pbrBtn.addEventListener('click', () => {
    drawer.hidden = !drawer.hidden;
    pbrBtn.classList.toggle('is-on', !drawer.hidden);
    if (!drawer.hidden) ensureManifest();
  });

  searchInput.addEventListener('input', () => {
    state.search = searchInput.value;
    renderPbrGrid();
  });

  // Check WebGPU support asynchronously now that HUD controls exist
  hasWebGPU().then((ok) => {
    state.webgpuSupported = ok;
    updateHudState();
  });

  // ---- the Realistik view in the view switch (dravo-viewbar.js): entering turns the mode on, leaving turns it off ----
  let byView = false;   // the switch is turning it on or off: the mode does not ask for the view again
  const asView = (fn) => { byView = true; try { fn(); } finally { byView = false; } };
  api.views.register({
    id: 'render', label: 'Realistik', icon: 'bim-view-render', title: 'Realistik: foto-real render (WebGPU)', order: 40, addon: 'realistic',
    enter: () => { if (!state.enabled) asView(() => enableRealistic({ sky: 'daylight', ground: 'brushed_concrete_04', rayTracing: true })); },
    leave: () => { if (state.enabled) asView(disableRealistic); },
  });
  // turned on or off elsewhere (its own bar, the start page, the AI): the switch follows
  api.onStop(api.bus.on('realistic.changed', ({ on } = {}) => {
    if (byView) return;
    const cur = api.views.current();
    if (on && cur !== 'render') api.views.set('render').catch(() => {});
    else if (!on && cur === 'render') api.views.set('model').catch(() => {});
  }));

  // the addon (the Addon menu): the Realistik view and its two switches
  api.addon({
    id: 'realistic', title: 'Realistik', icon: 'bim-view-render', version: '1.0.0', workModes: ['render'],
    description: 'Modelin canlı foto-real görünüşü (WebGPU path tracing): səma, yer, PBR materiallar.',
    commands: [
      { id: 'open', label: 'Aç', icon: 'bim-view-render', title: 'Realistik görünüşü aç', run: () => api.views.set('render') },
      { id: 'close', label: 'Modelə qayıt', icon: 'ti-arrow-back-up', title: 'Realistik görünüşü bağla', run: () => api.views.set('model') },
    ],
  });
  toggleBtn.dataset.addon = 'realistic';
  api.ai.tools.register({
    name: 'render_realistic', addon: 'realistic', group: 'project',
    description: 'Photoreal render of the scene: WebGPU path tracing with OIDN denoise (on), or back to the modelling view (on: false).',
    input_schema: { type: 'object', properties: { on: { type: 'boolean' }, sky: { type: 'string', enum: ['daylight', 'golden', 'studio', 'dusk'] }, ground: { type: 'string', enum: ['brushed_concrete_04', 'cobblestone_pavement', 'clean_asphalt', 'brick_pavement_03', 'studio_matte'] } } },
    label: () => api.t('dravo.ai.tool.render_realistic', {}, 'Realistik render'),
    run(input = {}) {
      if (input.on === false) { disableRealistic(); return { ok: true, on: false }; }
      // off and on again with the new sky (the view switch does not hear it: no trip to the model view between), then the view
      asView(() => {
        if (state.enabled) disableRealistic();
        enableRealistic({ sky: input.sky || 'daylight', ground: input.ground || 'brushed_concrete_04', rayTracing: input.ray_tracing !== false });
      });
      if (api.views.current() !== 'render') api.views.set('render').catch(() => {});
      return { ok: true, on: true, sky: input.sky || 'daylight', note: 'Render started: WebGPU path tracing to 64 samples with the OIDN denoiser (about 10-20 s).' };
    },
  });
  api.ai.prompt.add(`## Realistik
Realistik is the live photoreal view of the model (WebGPU path tracing, sky, ground, PBR materials). render_realistic turns it on (sky, ground) or back to the modelling view (on: false); the user's "show it real", "render it here" means this. For a scene in a real world (city, forest, sea), pictures and video, Dravo Render is the studio.`, 21, { addon: 'realistic' });

  // what the other features use: api.use('realistic') (the welcome screen, the BIM studio, the AI)
  api.provide({
    enable: enableRealistic,
    disable: disableRealistic,
    setSky: applySkyPreset,
    setGround: applyGroundPreset,
    setLight, setWorld, pbr, shoot,
    /** Stops the picture being made (shoot rejects with an AbortError). */
    stopShoot: () => shootAbort?.abort(),
    isShooting: () => state.shooting,
    webgpu: hasWebGPU,
    isEnabled: () => state.enabled,
    isTracing: () => state.rayTracing,
    /** Where the realistic bar is on screen (null while it is hidden): what sits under it moves down. */
    hudBox: () => (hud.hidden || !hud.getClientRects().length ? null : hud.getBoundingClientRect()),   // fixed: no offsetParent
    state,
  });
  return () => {
    if (state.enabled) disableRealistic();
    clearTimeout(state.ptTimer);
    try { state.pt?.dispose?.(); } catch {}
    view.scene.remove(skyDome, realGround);
    view.invalidate();
  };
}

dravo.feature({ id: 'realistic', activate: activateRealistic });
