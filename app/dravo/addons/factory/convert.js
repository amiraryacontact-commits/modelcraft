/* SPDX-License-Identifier: Apache-2.0 */
/**
 * From the engine's product (a tree of three.js meshes, Y up, metres) to one compact GLB for Dravo's model.
 *
 *   productGlb(group, { ready, names }) → { bytes, paints, groups, triangles, box }
 *
 * - One group per part a person would point at: a kitchen's cabinet, a door's leaf, a stair's treads. Inside a group all
 *   meshes are one mesh with its materials, so a kitchen of 180 meshes is 38 things in the tree, and quick to draw.
 * - Materials become Dravo's paints: glass and bright metals are the library's own (paints: material name → 'mat:…'),
 *   a textured one keeps its colour picture (at most 1024 px, its tint baked in), the rest is a colour. Lights, cameras,
 *   outlines and the small relief maps stay behind.
 * - ready(): what must have arrived before the tree is read (ornaments that load after the product is built).
 */
const MAX_PICTURE = 1024;
const JPEG = 0.86;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms) => Promise.race([p, sleep(ms)]);

// ---- 4×4 matrices as three keeps them (column by column)
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
const det3 = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
/** The matrix normals turn with: the cofactors of the upper 3×3 (its scale does not matter, the normals are made unit). */
const cofactors = (m) => [
  m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8],
  m[2] * m[9] - m[1] * m[10], m[0] * m[10] - m[2] * m[8], m[1] * m[8] - m[0] * m[9],
  m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4]];

// ---- names -------------------------------------------------------------------------------------------------------
const WORDS = {
  frame: 'Çərçivə', leaf: 'Tay', leaves: 'Taylar', door: 'Tay', casing: 'Naliçnik', trim: 'Naliçnik', glass: 'Şüşə', glazing: 'Şüşə', pane: 'Şüşə', handle: 'Dəstək', hinge: 'Petlə', hinges: 'Petlələr', lock: 'Kilid', seal: 'Kipkəc',
  sash: 'Qanad', sill: 'Altlıq', board: 'Pəncərə altı taxta', transom: 'Üst şüşə', threshold: 'Astana', mullion: 'Şaquli profil', rail: 'Üfüqi profil', cap: 'Qapaq', spider: 'Spayder', panel: 'Panel', hardware: 'Furnitura',
  tread: 'Pillə', riser: 'Pillə üzü', landing: 'Meydança', railing: 'Məhəccər', post: 'Dirək', rod: 'Çubuq', cable: 'Tros', mono: 'Mərkəzi tir', monosaddle: 'Yəhər lövhə', monoplate: 'Birləşmə lövhəsi', stringer: 'Yan tir', stair: 'Pilləkən',
  column: 'Sütun', shaft: 'Gövdə', capital: 'Başlıq', base: 'Əsas', cornice: 'Karniz', wall: 'Divar', baluster: 'Balyustr', ornament: 'Ornament', arch: 'Tağ',
  seat: 'Oturacaq', cushion: 'Yastıq', back: 'Söykənək', arm: 'Qolçaq', leg: 'Ayaq', legs: 'Ayaqlar', body: 'Korpus', top: 'Üst', drawer: 'Çəkməcə', shelf: 'Rəf', mirror: 'Güzgü', plinth: 'Plintus', bolt: 'Bolt',
  bracket: 'Kronşteyn', plate: 'Lövhə', gasket: 'Kipkəc', pivot: 'Açılan qanad', spandrel: 'Dolu panel', handrail: 'Sürahi', picket: 'Barmaqlıq', deck: 'Oturacaq altı', pillow: 'Bəzək yastığı', support: 'Dayaq', part: 'Hissə',
};
const stem = (s) => String(s || '').replace(/[._-]?\d+([._-]\d+)*$/, '').replace(/[._\s-]+$/, '') || 'part';
export function partName(raw) {
  const s = stem(raw), words = s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[\s._-]+/).filter(Boolean);
  const whole = WORDS[words.join('')];
  if (whole) return whole;
  const known = [...words].reverse().find((x) => WORDS[x]);
  if (known) return WORDS[known];
  const text = words.filter((x) => x.length > 2 || words.length === 1).join(' ');
  return text ? text[0].toUpperCase() + text.slice(1) : 'Hissə';
}

// ---- pictures ----------------------------------------------------------------------------------------------------
const drawable = (im) => !!im && ((typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement && im.complete && im.naturalWidth > 0)
  || (typeof HTMLCanvasElement !== 'undefined' && im instanceof HTMLCanvasElement) || (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap)
  || (typeof OffscreenCanvas !== 'undefined' && im instanceof OffscreenCanvas));
const sizeOf = (im) => [im.naturalWidth || im.width, im.naturalHeight || im.height];
function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
/** A picture that is only numbers in memory (a DataTexture) drawn on a canvas, or null. */
function fromData({ data, width, height } = {}) {
  if (!width || !height || !(data instanceof Uint8Array || data instanceof Uint8ClampedArray)) return null;
  const ch = data.length / (width * height);
  if (![1, 3, 4].includes(ch)) return null;
  const c = canvas(width, height), im = new ImageData(width, height);
  for (let i = 0; i < width * height; i++) for (let k = 0; k < 4; k++) im.data[i * 4 + k] = k === 3 ? (ch === 4 ? data[i * 4 + 3] : 255) : data[i * ch + (ch > 1 ? k : 0)];
  c.getContext('2d').putImageData(im, 0, 0);
  return c;
}
const pictures = new Map();   // the same picture and tint is made once in a session: key → { bytes, mime, avg }
const MIRROR = 1002;   // three's MirroredRepeatWrapping
async function picture(map, tint) {
  const im = drawable(map.image) ? map.image : fromData(map.image);
  if (!im) return null;
  const mx = map.wrapS === MIRROR, my = map.wrapT === MIRROR;
  const key = im.src ? [im.src, tint, mx, my].join('|') : null;
  if (key && pictures.has(key)) return pictures.get(key);
  const [w0, h0] = sizeOf(im), nx = mx ? 2 : 1, ny = my ? 2 : 1, s = Math.min(1, MAX_PICTURE / Math.max(w0 * nx, h0 * ny));
  const w = Math.max(1, Math.round(w0 * s)), h = Math.max(1, Math.round(h0 * s)), c = canvas(w * nx, h * ny), g = c.getContext('2d');
  // the picture itself at the bottom left (texture coordinates begin there), its mirror images to the right and over it
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    g.setTransform(i ? -1 : 1, 0, 0, j ? -1 : 1, i ? 2 * w : 0, j ? h : (ny - 1) * h);
    g.drawImage(im, 0, 0, w, h);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (tint !== '#ffffff') { g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; }
  const one = canvas(1, 1), o = one.getContext('2d', { willReadFrequently: true });
  o.imageSmoothingQuality = 'high';
  const small = canvas(16, 16);
  small.getContext('2d').drawImage(c, 0, 0, 16, 16);
  o.drawImage(small, 0, 0, 1, 1);
  const avg = [...o.getImageData(0, 0, 1, 1).data].slice(0, 3);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', JPEG));
  if (!blob) return null;
  const out = { bytes: new Uint8Array(await blob.arrayBuffer()), mime: 'image/jpeg', avg, nx, ny };
  if (key) { if (pictures.size > 80) pictures.delete(pictures.keys().next().value); pictures.set(key, out); }
  return out;
}
async function picturesReady(maps) {
  const wait = [];
  for (const m of maps) {
    if (m.userData?.ready?.then) wait.push(m.userData.ready);
    const im = m.image;
    if (typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement && !im.complete) wait.push(new Promise((r) => { im.addEventListener('load', r, { once: true }); im.addEventListener('error', r, { once: true }); }));
    else if (!im) wait.push((async () => { for (let i = 0; i < 80 && !m.image; i++) await sleep(50); })());
  }
  if (wait.length) await within(Promise.allSettled(wait), 9000);
}

// ---- materials ---------------------------------------------------------------------------------------------------
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const srgb = (v) => { const x = Math.min(1, Math.max(0, v)); return x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055; };
const hexOf = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(srgb(v) * 255).toString(16).padStart(2, '0')).join('');
/** One of the library's paints for a material a plain colour does not say (glass, mirror, bright metal), or null. */
export function libraryPaint(m) {
  const c = m.color || { r: 1, g: 1, b: 1 }, lum = srgb(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b), sat = srgb(Math.max(c.r, c.g, c.b)) - srgb(Math.min(c.r, c.g, c.b));
  const rough = m.roughness ?? 1, metal = m.metalness ?? 0;
  if ((m.transmission || 0) > 0.2 || (m.transparent && (m.opacity ?? 1) < 0.75)) return rough > 0.3 ? 'mat:dravo-glass-frosted' : lum < 0.5 ? 'mat:dravo-glass-grey' : 'mat:glass-clear';
  if (metal >= 0.6 && !m.map && sat < 0.09) {
    if (lum < 0.22) return 'mat:dravo-alu-9005';
    if (rough < 0.2 && lum > 0.6) return 'mat:dravo-chrome';
    return lum < 0.42 ? 'mat:metal-dark' : 'mat:dravo-steel-brushed';
  }
  return null;
}

// ---- the tree, read ----------------------------------------------------------------------------------------------
const shown = (o, root) => { for (let q = o; q; q = q.parent) { if (!q.visible) return false; if (q === root) break; } return true; };
const alive = (m) => m && m.visible !== false && !(m.transparent && (m.opacity ?? 1) < 0.02);
/** Every part to be drawn, in groups: Map key → { name, items: [{ mesh, matrix }] }. names(group, mesh) may name a group. */
function read(root, names) {
  root.updateMatrixWorld?.(true);
  let top = root;
  for (let i = 0; i < 6; i++) { const k = top.children.filter((c) => c.isMesh || c.children.length); if (k.length !== 1 || k[0].isMesh) break; top = k[0]; }   // wrappers of one thing are not a part
  const groups = new Map();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position || !shown(o, root) || o.userData?.isOutline) return;
    let g = o;
    while (g.parent && g.parent !== top && g !== root) g = g.parent;
    const own = names?.(g, o), whole = g !== o && g !== root, name = own?.name || own || partName(g.name || o.name);
    const key = own?.key || (whole && g.name ? `g:${g.uuid}` : `m:${name}`);
    if (!groups.has(key)) groups.set(key, { name, items: [] });
    const at = o.matrixWorld.elements;
    if (o.isInstancedMesh) { for (let i = 0; i < o.count; i++) groups.get(key).items.push({ mesh: o, matrix: mul(at, Array.from(o.instanceMatrix.array.slice(i * 16, i * 16 + 16))) }); }
    else groups.get(key).items.push({ mesh: o, matrix: Array.from(at) });
  });
  // two parts of one name: numbered, so the tree tells them apart
  const seen = new Map();
  for (const g of groups.values()) seen.set(g.name, (seen.get(g.name) || 0) + 1);
  const at = new Map();
  for (const g of groups.values()) if (seen.get(g.name) > 1) { const n = (at.get(g.name) || 0) + 1; at.set(g.name, n); g.name = `${g.name} ${n}`; }
  return groups;
}
/** A mesh's triangles as [{ material, index: [] }], its geometry groups kept. */
function pieces(mesh) {
  const geo = mesh.geometry, mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const n = geo.index ? geo.index.count : geo.attributes.position.count, from = Math.max(0, geo.drawRange?.start || 0), to = Math.min(n, from + (geo.drawRange?.count ?? Infinity));
  const parts = Array.isArray(mesh.material) && geo.groups.length ? geo.groups : [{ start: 0, count: n, materialIndex: 0 }];
  return parts.map((p) => {
    const index = [];
    for (let i = Math.max(p.start, from); i < Math.min(p.start + p.count, to); i++) index.push(geo.index ? geo.index.getX(i) : i);
    return { material: mats[p.materialIndex || 0], index: index.slice(0, index.length - (index.length % 3)) };
  }).filter((p) => p.index.length && alive(p.material));
}

/** The product as GLB bytes. */
export async function productGlb(root, { ready = null, names = null, name = 'Dravo Factory' } = {}) {
  if (ready) { await within(Promise.resolve(ready()), 12000); await sleep(0); }
  const groups = read(root, names);
  const maps = new Set();
  for (const g of groups.values()) for (const { mesh } of g.items) for (const m of [].concat(mesh.material)) if (m?.map) maps.add(m.map);
  await picturesReady(maps);

  const gltf = { asset: { version: '2.0', generator: 'Dravo Factory' }, scene: 0, scenes: [{ name, nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [], textures: [], images: [], samplers: [] };
  const chunks = [], paints = {};
  let offset = 0, triangles = 0;
  const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const view = (typed, target) => {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength), pad = (4 - (bytes.length % 4)) % 4;
    chunks.push(bytes, new Uint8Array(pad));
    gltf.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
    offset += bytes.length + pad;
    return gltf.bufferViews.length - 1;
  };

  // materials, one per look (not one per object of the engine)
  const looks = new Map(), byMaterial = new Map(), images = new Map();
  const lookOf = async (m) => {
    if (byMaterial.has(m)) return byMaterial.get(m);
    const lib = libraryPaint(m), glow = m.emissive && (m.emissiveIntensity ?? 1) > 0.3 ? Math.max(m.emissive.r, m.emissive.g, m.emissive.b) : 0;
    const lamp = glow > 0.3 && !m.emissiveMap;
    const hex = lamp ? hexOf(m.emissive) : hexOf(m.color || { r: 1, g: 1, b: 1 });
    const pic = !lib && !lamp && m.map ? await picture(m.map, hex) : null;
    const key = lib || (pic ? `p:${hex}:${m.map.image?.src || m.map.uuid}:${pic.nx}${pic.ny}` : hex);
    if (!looks.has(key)) {
      const label = `f${looks.size}`, base = pic ? pic.avg.map((v) => lin(v / 255)) : [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
      const mat = { name: label, pbrMetallicRoughness: { baseColorFactor: [...base, 1], metallicFactor: Math.min(1, m.metalness ?? 0), roughnessFactor: Math.min(1, m.roughness ?? 1) } };
      if (lib) paints[label] = lib;
      if (pic) {
        if (!images.has(pic)) {
          gltf.images.push({ name: `${label}.jpg`, mimeType: pic.mime, bufferView: view(pic.bytes) });
          if (!gltf.samplers.length) gltf.samplers.push({ wrapS: 10497, wrapT: 10497 });
          images.set(pic, gltf.textures.push({ source: gltf.images.length - 1, sampler: 0 }) - 1);
        }
        mat.pbrMetallicRoughness.baseColorTexture = { index: images.get(pic) };
      }
      looks.set(key, { index: gltf.materials.push(mat) - 1, pic });
    }
    const l = { ...looks.get(key), map: pic ? m.map : null };
    byMaterial.set(m, l);
    return l;
  };

  for (const g of groups.values()) {
    const prims = new Map();   // material → its corners, all meshes of the group together
    for (const { mesh, matrix: M } of g.items) {
      const { position: P, normal: N } = mesh.geometry.attributes, C = cofactors(M), flip = det3(M) < 0;
      for (const piece of pieces(mesh)) {
        const look = await lookOf(piece.material), map = look.map;
        const uvs = map ? mesh.geometry.attributes[map.channel ? `uv${map.channel}` : 'uv'] : null;
        if (map?.matrixAutoUpdate) map.updateMatrix();
        const T = map?.matrix.elements;
        if (!prims.has(look.index)) prims.set(look.index, { pos: [], nor: [], uv: look.pic ? [] : null, idx: [] });
        const out = prims.get(look.index), num = new Map(), back = piece.material.side === 1;
        const put = (i) => {
          if (num.has(i)) return num.get(i);
          const k = out.pos.length / 3, x = P.getX(i), y = P.getY(i), z = P.getZ(i);
          const p = [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]];
          out.pos.push(...p);
          for (let a = 0; a < 3; a++) { box.min[a] = Math.min(box.min[a], p[a]); box.max[a] = Math.max(box.max[a], p[a]); }
          let n = [0, 1, 0];
          if (N) {
            const s = (flip ? -1 : 1) * (back ? -1 : 1), a = N.getX(i), b = N.getY(i), c = N.getZ(i);
            n = [C[0] * a + C[3] * b + C[6] * c, C[1] * a + C[4] * b + C[7] * c, C[2] * a + C[5] * b + C[8] * c];
            const l = (Math.hypot(...n) || 1) * s;
            n = n.map((v) => v / l);
          }
          out.nor.push(...n);
          if (out.uv) {
            const u = uvs ? uvs.getX(i) : 0, v = uvs ? uvs.getY(i) : 0;
            const uu = (T[0] * u + T[3] * v + T[6]) / look.pic.nx, vv = (T[1] * u + T[4] * v + T[7]) / look.pic.ny;
            out.uv.push(uu, map.flipY ? 1 - vv : vv);
          }
          num.set(i, k);
          return k;
        };
        for (let i = 0; i < piece.index.length; i += 3) {
          const a = put(piece.index[i]), b = put(piece.index[i + 1]), c = put(piece.index[i + 2]);
          if (flip !== back) out.idx.push(a, c, b); else out.idx.push(a, b, c);
        }
      }
    }
    const primitives = [];
    for (const [material, q] of prims) {
      if (!q.idx.length) continue;
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < q.pos.length; i++) { const f = Math.fround(q.pos[i]); min[i % 3] = Math.min(min[i % 3], f); max[i % 3] = Math.max(max[i % 3], f); }
      const acc = (typed, type, target, more = {}) => gltf.accessors.push({ bufferView: view(typed, target), componentType: typed instanceof Uint32Array ? 5125 : 5126, count: typed.length / { VEC3: 3, VEC2: 2, SCALAR: 1 }[type], type, ...more }) - 1;
      const attributes = { POSITION: acc(new Float32Array(q.pos), 'VEC3', 34962, { min, max }), NORMAL: acc(new Float32Array(q.nor), 'VEC3', 34962) };
      if (q.uv) attributes.TEXCOORD_0 = acc(new Float32Array(q.uv), 'VEC2', 34962);
      primitives.push({ attributes, indices: acc(new Uint32Array(q.idx), 'SCALAR', 34963), material });
      triangles += q.idx.length / 3;
    }
    if (!primitives.length) continue;
    const mesh = gltf.meshes.push({ name: g.name, primitives }) - 1;
    gltf.scenes[0].nodes.push(gltf.nodes.push({ name: g.name, mesh }) - 1);
  }
  if (!triangles) throw new Error('Məhsulda çəkiləcək səth yoxdur');
  for (const k of ['textures', 'images', 'samplers']) if (!gltf[k].length) delete gltf[k];
  gltf.buffers.push({ byteLength: offset });
  return { bytes: glb(gltf, chunks, offset), paints, groups: gltf.nodes.length, triangles, box };
}

function glb(gltf, chunks, length) {
  const json = new TextEncoder().encode(JSON.stringify(gltf)), pad = (4 - (json.length % 4)) % 4, total = 12 + 8 + json.length + pad + 8 + length;
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, json.length + pad, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20); out.fill(0x20, 20 + json.length, 20 + json.length + pad);
  let at = 20 + json.length + pad;
  dv.setUint32(at, length, true); dv.setUint32(at + 4, 0x004e4942, true);
  at += 8;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
