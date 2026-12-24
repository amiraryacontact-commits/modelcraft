/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Render's real places: each is one 360° HDR photograph of a place that exists (modules/places, made by
 * devshell/places/bake.py from Poly Haven photographs, CC0). Nothing of it is drawn by hand:
 *
 *   behind the model     the photograph itself (back.jpg, 8K)
 *   the light            the photograph's own sky and sun, measured (light.hdr): what the path tracer and the live view light with
 *   the ground           the photograph's ground as a reflectance (ground.jpg), laid flat under the model: it looks as it was
 *                        photographed and takes the model's shadows and the light it throws back
 *   up to the photograph the same ground in close detail, in its colours: a scanned material that rolls a little, and what grows and lies
 *                        on it (flora.js), but not where the model stands
 *
 *   placeBook() → { id: info }                 the places on this computer ({} when there are none); a person's own ones: own.js
 *   loadPlace(id) → PhotoPlace                 .build(site, { pbr, mask }) → THREE.Group · .plant(mask) · .look(eye) · .follow(camera) · .light({ turn, power, exposure }) · .dispose()
 *
 * The photographs are Y up, as three.js reads them; the model is Z up: a direction (x, y, z) of the model is (x, z, −y) there.
 */
import * as THREE from 'three';
import { isNight, random } from './engine.js';
import { readHdr } from './measure.js';
import { ownId, ownParts, ownThumb } from './own.js';
import { topAt } from './cover.js';
import { SNOW, SNOW_TILE, dress, puddle, puddleMaterial, snowMaterial, undress } from './weather.js';
import { BIOMES, CUT, KINDS, TILE, grassTile, inTheWay, plan, reachOf, relief, shades, wintered } from './flora.js';

const BASE = '/assets/dravo-places';
const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** What the ground is near the model: a scanned material (its picture's size in metres), and how high its grass is (m). */
const NEAR = {
  grass: { pbr: 'grass_ground', tile: 2.5, blades: 1500, high: [0.045, 0.15], dry: 0.18 },
  lawn: { pbr: 'grass_ground', tile: 2.5, blades: 2100, high: [0.025, 0.06], dry: 0.04 },
  sand: { pbr: 'dense_sand', tile: 1.8 },
  cobble: { pbr: 'cobblestone_pavement', tile: 2.5 },
  paving: { pbr: 'concrete_pavers_02', tile: 2 },
  slabs: { pbr: 'granite_tile_03', tile: 1.8 },
  asphalt: { pbr: 'clean_asphalt', tile: 2.4 },
  concrete: { pbr: 'brushed_concrete_04', tile: 2.6 },
  gravel: { pbr: 'gravel_floor', tile: 2 },
  soil: { pbr: 'farm_soil', tile: 2.2 },
  snow: { snow: true, tile: SNOW_TILE },
};
const ROCK = 'rock_face_04', STONE = [0.27, 0.25, 0.22];   // a field stone's own grey, whatever the scan's
/**
 * The live view draws whole what is nearer than this to the camera (m), the rest coarse (flora.js far), and only what is before it;
 * the path tracer has everything whole. A crown's own shade is not in the live view's light: LIVE_LEAF is how much darker its leaves are drawn for it.
 */
const NEAR_BY = { grass: 9, cut: 9, rest: 15 }, CELL = 4, LIVE_LEAF = { grass: 1.05, leaves: 0.72 };
/** Leaves stand in each other's shade: their own colour is this much lighter than the field, the crown they make. */
const LEAF_LIGHT = 3;
/** A low camera further than this (m) from the middle has the photograph's ground under it, not a field. */
const MOST = 170;
/**
 * How far the photograph's ground goes (m), by how high the camera is above it: beyond it the photograph itself is seen, so what
 * stands on the ground there (bushes, houses) stands, and is not laid flat. From high up it has to go on to the horizon.
 */
const GROUND_REACH = [[4.5, 0], [12, 150], [Infinity, 700]];

let book = null;
export function placeBook() {
  book ??= fetch(`${BASE}/places.json`).then((r) => (r.ok ? r.json() : null)).then((j) => j?.places || {}).catch(() => ({}));
  return book;
}
export const thumbOf = (id) => (ownId(id) ? ownThumb(id) : `${BASE}/${id}/thumb.jpg`);

// ---- the light: a Radiance .hdr file ----
function halfTexture(data, w, h) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  Object.assign(t, { mapping: THREE.EquirectangularReflectionMapping, colorSpace: THREE.LinearSRGBColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, generateMipmaps: false, needsUpdate: true });
  return t;
}
/** As a texture of half floats, its bottom row first (the way three.js counts v). */
function hdrTexture({ w, h, rgbe }) {
  const half = THREE.DataUtils.toHalfFloat, data = new Uint16Array(w * h * 4), one = half(1);
  for (let y = 0; y < h; y++) {
    for (let x = 0, s = y * w * 4, d = (h - 1 - y) * w * 4; x < w; x++, s += 4, d += 4) {
      const f = rgbe[s + 3] ? 2 ** (rgbe[s + 3] - 136) : 0;
      data[d] = half(Math.min(65000, rgbe[s] * f)); data[d + 1] = half(Math.min(65000, rgbe[s + 1] * f)); data[d + 2] = half(Math.min(65000, rgbe[s + 2] * f)); data[d + 3] = one;
    }
  }
  return halfTexture(data, w, h);
}

async function picture(url, { env = false, mips = true } = {}) {
  const t = await new THREE.TextureLoader().loadAsync(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  if (env) t.mapping = THREE.EquirectangularReflectionMapping;
  t.generateMipmaps = mips;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.anisotropy = 8;
  return t;
}
/** The stones' scan without its moss: nearly grey, a stone's own colour is laid over it. Made once. */
let grey = null;
function greyed(map) {
  if (grey) return grey;
  const { width, height } = map.image, c = Object.assign(document.createElement('canvas'), { width, height }), g = c.getContext('2d');
  g.filter = 'saturate(0.3)';
  g.drawImage(map.image, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.repeat.copy(map.repeat);
  return grey = Object.assign(t, { wrapS: map.wrapS, wrapT: map.wrapT, colorSpace: map.colorSpace, anisotropy: map.anisotropy });
}
/** A picture's mean colour, linear. */
function meanOf(img, n = 24) {
  const c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, n, n);
  const d = g.getImageData(0, 0, n, n).data, s = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += toLinear(d[i + k] / 255);
  return s.map((v) => v / (n * n));
}

export async function loadPlace(id) {
  if (ownId(id)) {   // the person's own photograph (own.js)
    const { info, back, ground, hdr } = await ownParts(id), urls = [back, ground].map((b) => URL.createObjectURL(b));
    try { const [b, g] = await Promise.all([picture(urls[0], { env: true }), picture(urls[1])]); return new PhotoPlace(id, info, { back: b, ground: g, hdr }); } finally { urls.forEach((u) => URL.revokeObjectURL(u)); }
  }
  const info = (await placeBook())[id];
  if (!info) throw new Error(`place: ${id} is not here`);
  const u = `${BASE}/${id}`;
  const [back, ground, hdr] = await Promise.all([picture(`${u}/back.jpg`, { env: true }), picture(`${u}/ground.jpg`), fetch(`${u}/light.hdr`).then((r) => { if (!r.ok) throw new Error(`${id}: light.hdr`); return r.arrayBuffer(); }).then(readHdr)]);
  return new PhotoPlace(id, info, { back, ground, hdr });
}

export class PhotoPlace {
  constructor(id, info, { back, ground, hdr }) {
    Object.assign(this, { id, info, back, ground, turn: 0, power: 1, group: null });
    this.env = hdrTexture(hdr);   // with its sun: the path tracer
    this.soft = null;             // without it: the live view has a lamp for the sun
    const d = info.bright;
    /** Where the light comes from most (Z up, before any turn): the sun, or the bright part of a covered sky. */
    this.sunDir = [d[0], -d[2], d[1]];
    this._sun();
    // the ground's colours, small, to colour what grows on it
    const c = Object.assign(document.createElement('canvas'), { width: 256, height: 64 }), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(ground.image, 0, 0, 256, 64);
    this._low = g.getImageData(0, 0, 256, 64).data;
  }

  /** The pixels the sun is in, and the sky round them. */
  _sun() {
    const { width: w, height: h, data } = this.env.image, half = THREE.DataUtils;
    const softData = new Uint16Array(data);
    this._disc = [];
    if (this.info.sun) {
      const [sx, sy, sz] = this.info.bright, ring = [[], [], []], disc = [], near = Math.cos((this.info.sun.spot + 1.5) * RAD), far = Math.cos((this.info.sun.spot + 4) * RAD);
      const el = Math.asin(clamp(sy, -1, 1)), y0 = Math.floor(((el / Math.PI + 0.5) - 0.05) * h), y1 = Math.ceil(((el / Math.PI + 0.5) + 0.05) * h);
      for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) {
        const e = ((y + 0.5) / h - 0.5) * Math.PI, ce = Math.cos(e), se = Math.sin(e);
        for (let x = 0; x < w; x++) {
          const a = ((x + 0.5) / w - 0.5) * 2 * Math.PI, k = ce * Math.cos(a) * sx + se * sy + ce * Math.sin(a) * sz, i = (y * w + x) * 4;
          if (k > near) disc.push(i); else if (k > far) for (let c = 0; c < 3; c++) ring[c].push(half.fromHalfFloat(data[i + c]));
        }
      }
      const mid = ring.map((l) => l.sort((a, b) => a - b)[l.length >> 1] || 0);
      for (const i of disc) {
        const v = [0, 1, 2].map((c) => half.fromHalfFloat(data[i + c])), s = v.map((q, c) => Math.min(q, mid[c]));
        this._disc.push([i, s, v.map((q, c) => q - s[c])]);
        for (let c = 0; c < 3; c++) softData[i + c] = half.toHalfFloat(s[c]);
      }
    }
    this.soft = halfTexture(softData, w, h);   // not a clone(): it would share the picture with env, and the sun would go from both
  }

  /** The colour of the photograph's ground (linear reflectance) at a point of it, metres from the tripod. */
  groundAt(x, y) {
    const r = Math.max(0.4, Math.hypot(x, y)), down = Math.atan(this.info.height / r) / (Math.PI / 2), u = ((-Math.atan2(y, x) / (2 * Math.PI) + 0.5) % 1 + 1) % 1;
    const i = (clamp(Math.floor(down * 64), 0, 63) * 256 + clamp(Math.floor(u * 256), 0, 255)) * 4;
    return [0, 1, 2].map((k) => toLinear(this._low[i + k] / 255));
  }

  /**
   * What stands round the model: the photograph's ground, near the model the ground in detail, and what grows and lies on it (flora.js).
   * site: engine.js siteOf(box); pbr(id, tile) → the library's material; cover: another material's id for the ground near the model;
   * mask: flora.js footprint(…), where the model stands: nothing grows there; tris: its triangles, for what lies on it (wear);
   * weather: 'winter' (snow lies), 'snow' (it falls too), 'rain' (all is wet), 'fog' or 'clear'; amount: how much of it, 0…1.
   */
  async build(site, { pbr, cover = '', mask = null, tris = null, weather = 'clear', amount = 0.5 } = {}) {
    this.drop();
    const mix0 = this.info.biome || BIOMES[this.id] || {}, snow = weather === 'winter' || weather === 'snow', wet = weather === 'rain', biome = snow ? wintered(mix0) : mix0;
    const near = cover ? { pbr: cover, tile: 2.2, own: true } : snow ? NEAR.snow : NEAR[biome.near || this.info.near] || NEAR.paving;
    Object.assign(this, { weather, amount, snow, wet, tris, white: snow && !mix0.snow });   // white: snow lies here though not in the photograph
    const g = new THREE.Group(), [cx, cy] = site.center, far = reachOf(site), hill = relief(site, biome);
    Object.assign(this, { cover, site, biome, hill, near, far, bare: cover ? site.clear + 4 : 0 });
    g.name = 'dravo-render-place';
    // ---- the photograph's ground: rings that widen outward, each point looking where the tripod's camera saw it
    const N = 256, rs = [0.02], reach = GROUND_REACH.map(([, to]) => Math.max(to, far - 1));
    for (let r = 0.25; r < reach[2]; r *= 1.05) rs.push(r);
    rs.push(reach[2]);
    const P = new Float32Array(rs.length * (N + 1) * 3), T = new Float32Array(rs.length * (N + 1) * 2), I = [];
    rs.forEach((r, j) => {
      const v = 1 - Math.atan(this.info.height / r) / (Math.PI / 2);
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * 2 * Math.PI, k = j * (N + 1) + i;
        P.set([Math.cos(a) * r, Math.sin(a) * r, 0], k * 3);
        T.set([0.5 - i / N, v], k * 2);
        if (j && i) { const c = k - N - 1; I.push(c - 1, k - 1, k, c - 1, k, c); }
      }
    });
    this._reach = { at: -1, idx: Uint32Array.from(I), ends: reach.map((to) => (rs.findIndex((r) => r >= to) || rs.length - 1) * N * 6) };
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(T, 2));
    geo.setIndex(new THREE.BufferAttribute(this._reach.idx, 1));
    geo.computeVertexNormals();
    const gain = 1 / (this.info.ground.gain || 1), under = (f) => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f * 4 });
    const land = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: this.white ? null : this.ground, color: this.white ? new THREE.Color(...SNOW) : new THREE.Color(gain, gain, gain), roughness: 1, metalness: 0, ...under(4) }));
    land.name = 'ground';
    land.position.set(cx, cy, site.floor - 0.008);
    land.receiveShadow = true;
    land.renderOrder = -60;
    g.add(land);
    this._land = land;
    this.see(1.6);

    // ---- the ground near the model, in detail, rolling a little
    const base = near.snow ? snowMaterial() : pbr(near.pbr, near.tile), rock = biome.stones ? pbr(ROCK, 1) : null;
    await Promise.all([waitImage(base.map), waitImage(rock?.map)]);
    if (rock) rock.needsUpdate = true;
    const mean = base.map?.image?.width ? meanOf(base.map.image) : [0.3, 0.3, 0.3], M = 168, qs = [0];
    for (let r = 1.2, s = 1.2; r < far; r += s, s = Math.min(2.4, s * 1.05)) qs.push(r);
    qs.push(far);
    const p = new Float32Array(qs.length * M * 3), uv = new Float32Array(qs.length * M * 2), idx = [];
    qs.forEach((r, j) => { for (let i = 0; i < M; i++) { const a = (i / M) * 2 * Math.PI, k = j * M + i, x = Math.cos(a) * r, y = Math.sin(a) * r, n = (i + 1) % M; p.set([x, y, hill(x, y)], k * 3); uv.set([x / near.tile, y / near.tile], k * 2); if (j) idx.push(k - M, k, (j * M) + n, k - M, (j * M) + n, (j - 1) * M + n); } });
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    pg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    pg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(qs.length * M * 4), 4));
    pg.setIndex(idx);
    pg.computeVertexNormals();
    const pm = base.clone();
    Object.assign(pm, { vertexColors: true, transparent: true, depthWrite: false, side: THREE.FrontSide, metalness: 0, metalnessMap: null, ...under(2) });
    pm.color.setRGB(1, 1, 1);
    if (wet) pm.roughness = near.blades ? 0.8 : 0.42;
    const patch = new THREE.Mesh(pg, pm);
    patch.name = 'ground-near';
    patch.position.set(cx, cy, site.floor - 0.004);
    patch.receiveShadow = true;
    patch.renderOrder = -50;
    g.add(patch);
    this._patch = { mesh: patch, mean };
    this.group = g;

    // ---- what grows and lies there: each kind made once (a few different ones), then put down many times
    const green = this._green(), leaf = this._leaves(green), grass = green.map((v) => clamp(v * LEAF_LIGHT, 0.015, 0.42)), R = random(7);
    const blades = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: wet ? 0.42 : 0.62, metalness: 0, side: THREE.DoubleSide }), thin = { vertexColors: true, roughness: wet ? 0.6 : 0.75, metalness: 0, side: THREE.DoubleSide };
    const leaves = new THREE.MeshPhysicalMaterial({ ...thin, transmission: 0.45, thickness: 0, ior: 1.4, specularIntensity: 0.5 });   // light goes through a leaf: the tracer's crowns glow against the sun (the live view would draw everything twice for it)
    const rocks = rock ? Object.assign(rock.clone(), { vertexColors: true, side: THREE.FrontSide }) : null;
    if (rocks?.map?.image?.width) rocks.map = greyed(rocks.map);
    if (rocks?.map?.image?.width) rocks.color.setRGB(...meanOf(rocks.map.image).map((v, k) => STONE[k] / Math.max(v, 0.01)));
    if (rocks && wet) { rocks.color.multiplyScalar(0.6); rocks.roughness = 0.45; }
    if (wet) for (const m of [blades, leaves]) m.color.multiplyScalar(0.8);
    this._kinds = new Map();
    const lively = (mat, k) => { const m = mat.clone(); m.color.multiplyScalar(k); if (wet && mat === blades) m.roughness = 0.75;   /* what blades hide of the sky from each other is not in its light */ return m; }, liveOf = new Map([[blades, lively(blades, LIVE_LEAF.grass)], [leaves, lively(new THREE.MeshStandardMaterial(thin), LIVE_LEAF.leaves)], [rocks, rocks && lively(rocks, 1)]]);
    const add = (kind, mat, geos, far, more = {}) => this._kinds.set(kind, { ...more, mat, geos, far, live: liveOf.get(mat) });
    if (near.blades) {
      const { blades: n, high, dry } = near, old = Math.min(0.75, dry * 3.2);
      add('grass', blades, [{}, { clover: high[1] < 0.1 ? 60 : 130 }, { dry: old }, { blades: Math.round(n * 0.85) }].map((o) => geometry(grassTile(R, { blades: n, high, dry, ...o }), grass)), [dry, dry, old, dry].map((d) => geometry(grassTile(R, { blades: 170, high, dry: d, wide: 4 }), grass)));
      add('cut', blades, [0, 1, 2, 3].map((k) => geometry(grassTile(R, { size: TILE / CUT, blades: Math.round(n / (CUT * CUT)), high, dry, clover: k === 1 ? 6 : 0 }), grass)), [0, 1, 2, 3].map(() => geometry(grassTile(R, { size: TILE / CUT, blades: 10, high, dry, wide: 4 }), grass)));
    }
    for (const [kind, K] of Object.entries(KINDS)) {
      const has = kind === 'stone' ? rocks : { bush: biome.bushes, tuft: biome.tall, tall: biome.tall, weed: biome.weeds, thistle: biome.thistle }[kind] ?? (K.wood ? biome.trees && biome.wood.includes(kind) : biome.which?.includes(kind));
      if (!has) continue;
      const mat = K.rock ? rocks : K.solid ? leaves : blades, made = (f) => Array.from({ length: K.n }, (_, k) => (K.rock ? rockGeometry(f(R, k, biome), snow) : geometry(f(R, k, biome), K.solid ? leaf : grass, snow && K.solid)));
      add(kind, mat, made(K.make), made(K.far), { solid: K.solid, wide: K.wide, high: K.high, rock: K.rock, most: K.live });
    }
    if (wet && !near.snow) { const water = puddleMaterial(), shapes = [0, 1, 2, 3].map(() => puddle(R)); this._kinds.set('puddle', { flat: true, mat: water, live: water, geos: shapes, far: shapes }); }
    this.plant(mask);
    this.wear(tris);
    return g;
  }

  /** What the weather and the night put on the model itself (its triangles): snow, water, lamps. */
  wear(tris) {
    this.tris = tris;
    undress(this._worn);
    const { group, top } = dress(tris, { floor: this.site.floor, snow: this.snow, deep: 0.07 + 0.09 * this.amount, wet: this.wet, lamps: isNight(this.info), exposure: this.info.exposure });
    this._worn = group;
    this._top = top;
    this.group.add(group);
  }
  /** The uppermost thing over each point near the model, for what falls (fall.js ground). */
  heights(n = 512) {
    const size = Math.min(110, Math.max(60, this.site.clear * 2 + 30)), [cx, cy] = this.site.center, x0 = cx - size / 2, y0 = cy - size / 2, data = new Float32Array(n * n), { floor } = this.site;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = x0 + ((i + 0.5) / n) * size, y = y0 + ((j + 0.5) / n) * size; data[j * n + i] = Math.max(floor + this.hill(x - cx, y - cy), topAt(this._top, x, y)); }
    return { x0, y0, size, n, data, floor };
  }
  /** How thick the air is: the part of light lost in a metre. */
  mistiness(amount = this.amount) { return ({ fog: 0.004 + 0.022 * amount, rain: 0.0006 + 0.0014 * amount, snow: 0.0008 + 0.0024 * amount }[this.weather] || 0); }
  /** The same all round, smoothly, as a texture one row high. */
  _ring() {
    if (this._row) return this._row;
    this.air();
    const N = this._air.length, d = new Float32Array(N * 4), m = 5;
    for (let i = 0; i < N; i++) { let w = 0; for (let k = -m; k <= m; k++) { const f = 1 - Math.abs(k) / (m + 1), c = this._air[(((i + k) % N) + N) % N]; w += f; for (let q = 0; q < 3; q++) d[i * 4 + q] += c[q] * f; } for (let q = 0; q < 3; q++) d[i * 4 + q] /= w; d[i * 4 + 3] = 1; }
    this._row = new THREE.DataTexture(d, N, 1, THREE.RGBAFormat, THREE.FloatType);
    return Object.assign(this._row, { wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
  }
  /** The colour of the air just over the horizon (linear, as bright as the photograph has it) looking along [x, y] (Z up); none: all round. */
  air(along) {
    const N = 72;
    if (!this._air) {
      const c = Object.assign(document.createElement('canvas'), { width: N, height: 8 }), g = c.getContext('2d', { willReadFrequently: true }), im = this.back.image;
      g.drawImage(im, 0, im.height * 0.462, im.width, im.height * 0.034, 0, 0, N, 8);
      const d = g.getImageData(0, 0, N, 8).data;
      this._air = Array.from({ length: N }, (_, x) => [0, 1, 2].map((k) => { let s = 0; for (let y = 0; y < 8; y++) s += toLinear(d[(y * N + x) * 4 + k] / 255); return (s / 8) * this.info.cap; }));
    }
    const all = (list) => [0, 1, 2].map((k) => list.reduce((s, c) => s + c[k], 0) / list.length);
    if (!along) return all(this._air);
    const co = Math.cos(-this.turn), si = Math.sin(-this.turn), x = along[0] * co - along[1] * si, y = along[0] * si + along[1] * co, at = Math.round((Math.atan2(-y, x) / (2 * Math.PI) + 0.5) * N);
    return all([-4, -3, -2, -1, 0, 1, 2, 3].map((k) => this._air[(((at + k) % N) + N) % N]));
  }

  /** Put everything down again: another footprint of the model (flora.js footprint). */
  plant(mask) {
    this.mask = mask;
    const p = plan({ site: this.site, biome: this.biome, mask, bare: this.bare, wet: this._kinds.has('puddle') }), where = (list, pick) => list.forEach((s) => pick(s));
    for (const [kind, K] of this._kinds) {
      const sets = K.geos.map(() => []), n = sets.length;
      if (kind === 'grass') where(p.grass, (s) => sets[s[5] < 0.3 ? 2 : s[2] < 0.35 ? 1 : s[2] < 0.7 ? 0 : 3].push(s));
      else if (kind === 'cut') where(p.cut, (s) => sets[Math.floor(s[2] * n) % n].push(s));
      else where(p.items[kind] || [], (s) => sets[Math.floor(s[4] * n) % n].push(s));
      K.sets = sets;
    }
    this._put();
    this._colour();
  }
  /** Every plant and stone in its place: whole for the path tracer (full), and for the live view near and far ones (follow). */
  _put() {
    const [cx, cy] = this.site.center, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), at = new THREE.Vector3(), sc = new THREE.Vector3();
    this._seen = null;
    for (const [kind, K] of this._kinds) {
      const tile = kind === 'grass' || kind === 'cut', low = (x, y, r) => Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => this.hill(x + a, y + b)));
      for (const o of K.meshes?.flat() || []) if (o) { this.group.remove(o); o.dispose(); }
      const mesh = (geo, mat, n, role) => {
        const o = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
        Object.assign(o, { name: kind, receiveShadow: true, castShadow: !!(K.solid || K.rock) && role !== 'full', frustumCulled: false, visible: role !== 'full' });
        o.userData[role === 'full' ? 'traceOnly' : 'liveOnly'] = true;
        if (K.solid) o.userData[role === 'full' ? 'whole' : 'coarse'] = true;   // mist over the traced picture is laid on what is in it (dravo-realistic.js mistOver)
        o.position.set(cx, cy, this.site.floor);
        o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3);
        this.group.add(o);
        return o;
      };
      K.meshes = K.geos.map((geo, k) => {
        const spots = K.sets[k], n = spots.length, full = mesh(geo, K.mat, n, 'full'), cells = new Map();
        spots.forEach((s, i) => {
          const [x, y] = s, z = this.hill(x, y), c = cellOf(Math.floor(x / CELL), Math.floor(y / CELL));
          if (tile) m.compose(at.set(x, y, z - 0.004), q.setFromAxisAngle(UP, (s[3] * Math.PI) / 2), sc.set(1, 1, s[4]));
          else if (K.flat) m.compose(at.set(x, y, low(x, y, s[2] * 0.4) + 0.016), q.setFromAxisAngle(UP, s[3]), sc.setScalar(s[2] * 2));   // it stands level in a hollow: the ground comes out of it at its edges
          else if (K.rock) m.compose(at.set(x, y, z - s[2] * 0.1), q.setFromEuler(e.set((s[4] - 0.5) * 0.5, (s[5] - 0.5) * 0.4, s[3])), sc.setScalar(s[2]));
          else m.compose(at.set(x, y, z - 0.006), q.setFromEuler(e.set((s[4] - 0.5) * 0.12, (s[5] - 0.5) * 0.12, s[3])), sc.set(s[2] * (0.92 + s[4] * 0.16), s[2], s[2]));
          full.setMatrixAt(i, m);
          if (cells.has(c)) cells.get(c).push(i); else cells.set(c, [i]);
        });
        full.userData.full = full.count = n;
        Object.assign(full.userData, { spots, cells, own: full.instanceMatrix.array.slice(), size: new Float32Array(n).fill(1) });   // own: as they stand; size: how much of each is there for the tracer's camera (look)
        const near = mesh(geo, K.live, n, 'near'), far = mesh(K.far[k], K.live, n, 'far');
        for (const o of [near, far]) { o.count = 0; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.instanceColor.setUsage(THREE.DynamicDrawUsage); }
        return [full, near, far];
      });
    }
  }

  /** How much of a bush or a tree is there for a camera at eye (0 … 1): less the more it is in its way, or shades the model. */
  _there(K, s, eye) {
    const { site } = this, open = !this.mask, size = s[2] * K.wide;
    if (!open && this._sun && shades(s[0], s[1], size, s[2] * K.high, this._sun, site)) return 0;
    return 1 - inTheWay(s[0], s[1], size, eye, site, open);
  }
  /** The live view for a camera ({ eye, target, fov, aspect }), every frame it moves: what is near it whole, nothing in its way, nothing it does not see. */
  follow({ eye, target, fov, aspect }) {
    if (!this.group) return;
    const [cx, cy] = this.site.center, x0 = eye[0] - cx, y0 = eye[1] - cy, h = Math.max(0, eye[2] - this.site.floor - 2), a = Math.atan2(target[1] - eye[1], target[0] - eye[0]), tip = Math.atan2(eye[2] - target[2], Math.hypot(target[0] - eye[0], target[1] - eye[1]));
    const half = Math.atan(Math.tan((fov * RAD) / 2) * aspect) / Math.max(0.3, Math.cos(tip)) + 0.16, was = this._seen;   // half of what it sees from side to side, and room to turn
    if (was && Math.hypot(was.x - x0, was.y - y0, was.h - h) < 0.6 && Math.abs(((a - was.a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) < 0.1 && Math.abs(half - was.half) < 0.06) return;
    this._seen = { x: x0, y: y0, h, a, half };
    const dx = Math.cos(a), dy = Math.sin(a), all = half > 1.3 || tip > 1, open = Math.cos(half), side = Math.sin(Math.min(1.5, half)), cells = [], n = Math.ceil(this.far / CELL);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const x = (i + 0.5) * CELL - x0, y = (j + 0.5) * CELL - y0, d = Math.hypot(x, y), on = x * dx + y * dy;
      if (all || d < CELL * 1.5 || (on > d * open - CELL * 0.72 * side - 0.5)) cells.push([cellOf(i, j), Math.hypot(d, h)]);
    }
    const put = (to, i, from, f, k = 1) => {
      const M = to.instanceMatrix.array, C = to.instanceColor.array, F = from.userData.own, D = from.instanceColor.array;
      for (let q = 0; q < 16; q++) M[i * 16 + q] = F[f * 16 + q] * (q < 12 ? k : 1);
      for (let q = 0; q < 3; q++) C[i * 3 + q] = D[f * 3 + q];
    }, sent = (o, count) => { o.count = count; o.visible = count > 0; if (!count) return; for (const [b, z] of [[o.instanceMatrix, 16], [o.instanceColor, 3]]) { b.clearUpdateRanges(); b.addUpdateRange(0, count * z); b.needsUpdate = true; } };
    for (const [kind, K] of this._kinds) for (const [full, near, far] of K.meshes) {
      const { spots, cells: at } = full.userData, R = NEAR_BY[kind] || NEAR_BY.rest;
      let i = 0, j = 0;
      if (K.solid) {   // few, and they come and go: the nearest whole
        const list = [];
        spots.forEach((s, f) => { const k = this._there(K, s, eye); if (k > 0.04) list.push([Math.hypot(s[0] - x0, s[1] - y0, h), f, k]); });
        list.sort((p, q) => p[0] - q[0]);
        const most = Math.ceil(K.most / K.meshes.length);
        list.forEach(([, f, k], o) => (o < most ? put(near, i++, full, f, k) : put(far, j++, full, f, k)));
        sent(near, i);
        sent(far, j);
      } else {
        for (const [c, d] of cells) {
          const list = at.get(c);
          if (!list) continue;
          const whole = d < R - CELL * 0.71, part = !whole && d < R + CELL * 0.71;
          for (const f of list) if (whole || (part && Math.hypot(spots[f][0] - x0, spots[f][1] - y0, h) < R)) put(near, i++, full, f); else put(far, j++, full, f);
        }
        sent(near, i);
        sent(far, j);
      }
    }
  }
  /**
   * The traced scene for a camera at eye ([x, y, z], the model's metres; or several, a video's): how far the photograph's ground
   * goes, no bush or tree in its way. 'ground' when the ground changed (the place has to be set again: setWorld), 'plants' when only
   * they came or went (moveWorld), or null.
   */
  look(eyes) {
    const list = Array.isArray(eyes[0]) ? eyes : [eyes], { site } = this, [cx, cy] = site.center, m = new THREE.Matrix4();
    let changed = this.see(Math.max(...list.map((p) => p[2])) - site.floor, Math.max(...list.map((p) => Math.hypot(p[0] - cx, p[1] - cy)))), news = false;
    const there = (K, s) => (K.solid ? Math.min(...list.map((p) => this._there(K, s, p))) : list.some((p) => p[2] - site.floor < 1.5 && Math.hypot(s[0] + cx - p[0], s[1] + cy - p[1]) < 1.5) ? 0 : 1);
    const all = [];
    for (const [kind, K] of this._kinds) if (K.solid || K.rock || kind === 'tall' || kind === 'thistle') for (const [full] of K.meshes) full.userData.spots.forEach((s, i) => { const k = there(K, s), was = full.userData.size[i]; if (k !== was) all.push([full, i, k]); if (Math.abs(k - was) > 0.25) news = true; });
    if (!news) return changed ? 'ground' : null;
    for (const [full, i, k] of all) {
      m.fromArray(full.userData.own, i * 16);
      if (k < 1) { const e = m.elements, f = Math.max(k, 0.002); for (let q = 0; q < 12; q++) e[q] *= f; if (k < 0.04) e[14] -= 3; }   // gone: a speck under the ground (a matrix of nothing has no inverse)
      full.setMatrixAt(i, m);
      full.userData.size[i] = k;
    }
    return changed ? 'ground' : 'plants';
  }
  /** Whether the field goes on under a camera at eye: one that stands low and further out needs it built again (site.eye). */
  reaches(eye) { const d = Math.hypot(eye[0] - this.site.center[0], eye[1] - this.site.center[1]); return eye[2] - this.site.floor > 4.5 || d > MOST || d < this.far - 12; }
  /** How high the ground is at a point of the model's plane (m above its floor). */
  groundZ(x, y) { return this.hill ? this.hill(x - this.site.center[0], y - this.site.center[1]) : 0; }

  /** For a camera this high above the ground (m), so far from the middle: how far the photograph's ground goes. True when that changed. */
  see(height, away = 0) {
    const R = this._reach, k = this.white ? 2 : GROUND_REACH.findIndex(([h, to], i) => height < h && (i === 2 || Math.max(to, this.far) > away + 14));
    if (!R || k === R.at) return false;
    R.at = k;
    const g = this._land.geometry, n = new THREE.BufferGeometry();
    for (const a of ['position', 'normal', 'uv']) if (g.attributes[a]) n.setAttribute(a, g.attributes[a]);
    n.setIndex(new THREE.BufferAttribute(R.idx.subarray(0, R.ends[k]), 1));
    this._land.geometry = n;
    g.dispose();
    return true;
  }

  /** The photograph's ground on the side the light falls on, as a camera with the sun behind it sees it: its mean reflectance. */
  _front() {
    const [dx, dy] = this.sunDir, away = Math.atan2(-dy, -dx), s = [0, 0, 0];
    let n = 0;
    for (let a = -1.1; a <= 1.1; a += 0.1) for (const r of [2.5, 3.5, 5, 7, 10]) { const c = this.groundAt(Math.cos(away + a) * r, Math.sin(away + a) * r); for (let k = 0; k < 3; k++) s[k] += c[k]; n++; }
    return s.map((v) => v / n);
  }
  /** The colour of the place's grass: its own, or the photograph's ground, kept to what grass can be (a photograph's light is never taken out of it whole). */
  _green() {
    if (this.biome.green) return this.biome.green;
    const c = this._front(), k = clamp(c[1], 0.07, 0.118) / c[1], g = c[1] * k, red = c[0] * k;
    return [red - 0.4 * Math.max(0, red - 0.66 * g), g, Math.max(c[2] * k, g * 0.3)];
  }
  /** The colour of the photograph's own trees and bushes, for those that stand here: its green just over the horizon, on the side the light falls on. */
  _leaves(green) {
    if (this.biome.leaf) return this.biome.leaf;
    const W = 360, H = 180, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(this.back.image, 0, 0, W, H);
    const [dx, dy] = this.sunDir, away = ((-Math.atan2(-dy, -dx) / (2 * Math.PI) + 0.5) % 1 + 1) % 1, E = this.info.ground.irradiance, d = g.getImageData(0, H * 0.43, W, H * 0.1).data, found = [];
    for (let i = 0; i < d.length; i += 4) {
      const u = ((i / 4) % W) / W, off = Math.abs(((u - away + 1.5) % 1) - 0.5);
      if (off > 0.24) continue;
      const v = [0, 1, 2].map((k) => (toLinear(d[i + k] / 255) * this.info.cap * Math.PI) / E[k]);
      if (v[1] > v[2] * 1.35 && v[1] > v[0] * 0.92 && v[1] > 0.01) found.push(v);
    }
    const pick = found.length > 60 ? found.sort((a, b) => b[1] - a[1]).slice(0, Math.ceil(found.length * 0.5)) : [green], m = [0, 1, 2].map((k) => pick.reduce((s, v) => s + v[k], 0) / pick.length);
    const c0 = m.map((v) => Math.max(v, 0.002)), up = clamp(c0[1] * LEAF_LIGHT * 0.85, 0.135, 0.3) / c0[1];   // a leaf lets as much light through as it throws back: the photograph's shaded crowns are darker than their leaves
    return c0.map((v, k) => clamp(v * up, [0.05, 0.1, 0.018][k], [0.26, 0.3, 0.13][k]));
  }

  /** The colours of the ground and of what grows on it from the photograph's, as it is turned now, and changing from place to place as a field's do. */
  _colour() {
    const co = Math.cos(-this.turn), si = Math.sin(-this.turn), mid = this._green(), far = this.far, earth = !!(this.biome.sand || this.biome.earth), own = !!this.biome.green && !earth;
    this._land.rotation.z = this.turn;
    const wetter = this.wet ? 0.72 : 1, front = earth && !this.white ? this._front() : null, lift = this.snow && front ? Math.max(1, 0.8 / Math.max(...front)) : 1, base = (this.white ? SNOW : front ? front.map((v) => v * lift) : mid).map((v) => v * wetter);
    // near the tripod as the photograph's ground is on the whole; where the detail ends, as it is right there
    const tone = (x, y, r) => { if (own || this.white) return base; const here = this.groundAt(x * co - y * si, x * si + y * co).map((v) => v * lift), t = 0.35 + 0.5 * smooth(far * 0.4, far, r); return base.map((v, k) => v + (clamp(here[k], v * 0.55, v * 1.7) - v) * t); };
    const { mesh, mean } = this._patch, pos = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color, dark = this.near.blades ? 0.8 : 1;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), r = Math.hypot(x, y), c = tone(x, y, r);
      if (this.near.own) { col.setXYZW(i, 1, 1, 1, 1 - smooth(this.bare + 6, this.bare + 14, r)); continue; }   // a floor of its own colour
      col.setXYZW(i, (c[0] / mean[0]) * dark, (c[1] / mean[1]) * dark, (c[2] / mean[2]) * dark, 1 - smooth(far - (own ? 5 : 16), far, r));
    }
    col.needsUpdate = true;
    const c3 = new THREE.Color();
    for (const [, K] of this._kinds) {
      if (K.flat) { for (const [o] of K.meshes) o.instanceColor.array.fill(1); continue; }
      const field = !K.solid && !K.rock && !earth;
      for (const [o] of K.meshes) {
        o.userData.spots.forEach(([x, y, , , w, lush], i) => {
          const t = field ? tone(x, y, Math.hypot(x, y)).map((v, k) => v / base[k]) : [1, 1, 1], f = 0.9 + 0.2 * ((w * 7.3) % 1), dry = K.rock ? 0 : 1 - lush;
          o.setColorAt(i, c3.setRGB(t[0] * f * (0.86 + dry * 0.42), t[1] * f * (0.98 + dry * 0.1), t[2] * f * (0.86 + dry * 0.12)));
        });
        o.instanceColor.needsUpdate = true;
      }
    }
    this._seen = null;
  }

  /**
   * The place's light in the form dravo-realistic.js takes. turn: degrees the photograph is turned clockwise; power: of its sun; exposure.
   */
  light({ turn = 0, power = 1, exposure = 1 } = {}) {
    const T = -turn * RAD, i = this.info, s = i.sun, white = (c) => { const m = Math.max(...c, 1e-6); return [new THREE.Color(...c.map((v) => v / m)).getHex(THREE.SRGBColorSpace), m]; };
    if (T !== this.turn) { this.turn = T; if (this.group) this._colour(); }
    if (power !== this.power) {
      this.power = power;
      const d = this.env.image.data;
      for (const [k, sky, sun] of this._disc) for (let c = 0; c < 3; c++) d[k + c] = THREE.DataUtils.toHalfFloat(Math.min(65000, sky[c] + sun[c] * power));
      this.env.needsUpdate = true;
    }
    const [color, strength] = s ? white(s.normal) : [0xffffff, 0], d = this.sunDir, co = Math.cos(T), si = Math.sin(T);
    this._sun = s ? [d[0] * co - d[1] * si, d[0] * si + d[1] * co, d[2]] : null;
    return {
      photo: { id: this.id, env: this.env, soft: this.soft, back: this.back, cap: i.cap, turn: T, sunDir: [d[0] * co - d[1] * si, d[0] * si + d[1] * co, d[2]], power },
      sunColor: color, sunIntensity: strength * power, hemiSky: 0xffffff, hemiGround: 0xffffff, hemiIntensity: 0, envIntensity: 1, fog: this.group && this.mistiness() ? { colour: this.air(), density: this.mistiness(), ring: this._ring(), sky: !!this.biome.misty } : null, exposure: i.exposure * exposure, night: i.moment === 'dusk' ? 0.8 : 0,
    };
  }

  drop() {
    undress(this._worn);
    this._worn = this._top = null;
    for (const K of this._kinds?.values() || []) { for (const g of [...K.geos, ...K.far]) g.dispose(); for (const o of K.meshes?.flat() || []) o.dispose(); for (const m of [K.mat, K.live]) m.dispose(); }
    for (const m of [this._land, this._patch?.mesh]) { m?.geometry.dispose(); m?.material.dispose(); }
    this.group = this._land = this._patch = this._kinds = this._seen = this._reach = null;
  }
  dispose() { this.drop(); this._row?.dispose(); for (const t of [this.env, this.soft, this.back, this.ground]) t.dispose(); }
}

const UP = new THREE.Vector3(0, 0, 1);
/** A square of the field (CELL m) as one number. */
const cellOf = (i, j) => (i + 512) * 1024 + j + 512;
/** A plant of flora.js for three.js: a part of the place's green as that green, a colour of its own as it is. */
function geometry({ P, N, C, I }, green, snow = false) {
  const g = new THREE.BufferGeometry(), col = new Float32Array(C.length);
  for (let i = 0; i < C.length; i++) col[i] = C[i] < 0 ? -C[i] : Math.min(0.9, C[i] * green[i % 3]);
  if (snow) for (let i = 0; i < C.length; i += 3) { const k = smooth(0.3, 0.72, N[i + 2]) * 0.92; for (let c = 0; c < 3; c++) col[i + c] += (SNOW[c] - col[i + c]) * k; }   // what looks up carries it
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((P.length / 3) * 2), 2));
  g.setIndex(I);
  return g;
}
/** A stone: its scanned rock laid on each triangle from the side it faces most. */
function rockGeometry({ P, N, C, I }, snow = false) {
  const n = I.length, p = new Float32Array(n * 3), no = new Float32Array(n * 3), c = new Float32Array(n * 3), uv = new Float32Array(n * 2), at = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
  for (let t = 0; t < n; t += 3) {
    const f = [0, 1, 2].map((k) => I[t + k]), m = f.map((i) => at(N, i)).reduce((a, b) => a.map((v, k) => v + b[k])).map(Math.abs), ax = m[0] > m[1] && m[0] > m[2] ? 0 : m[1] > m[2] ? 1 : 2, [u, v] = [[1, 2], [0, 2], [0, 1]][ax];
    f.forEach((i, k) => { const q = at(P, i); p.set(q, (t + k) * 3); no.set(at(N, i), (t + k) * 3); const up = snow ? smooth(0.15, 0.6, at(N, i)[2]) : 0; c.set(at(C, i).map((v, w) => v + (SNOW[w] / STONE[w] * 1.05 - v) * up), (t + k) * 3); uv.set([q[u] * 0.8 + ax * 0.31, q[v] * 0.8], (t + k) * 2); });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(no, 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function waitImage(t, ms = 8000) {
  return new Promise((ok) => { const end = performance.now() + ms, look = () => (!t || t.image?.width > 0 || performance.now() > end ? ok() : setTimeout(look, 40)); look(); });
}
