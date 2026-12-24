/* SPDX-License-Identifier: Apache-2.0 */
/**
 * A person's own 360° photograph, measured as devshell/places/bake.py measures Dravo Render's: where its light comes from and how
 * strong it is, how bright it has to be shown, whether it was taken level, and what its ground is. No DOM and no three.js: own-worker.js
 * runs it beside the page, the tests in Node.
 *
 *   readHdr(buf, { most })     a Radiance .hdr file → { w, h, rgbe }, its top row first, no wider than `most`
 *   measure({ w, h, rgbe }, { flat })   → { small: { w, h, rgbe }, info, level }   flat: an ordinary picture (JPG, PNG), its sun is clipped
 *   paint(src, m, what)        → { w, h, data } (RGBA, sRGB): 'back' what is seen, 'ground' its ground as a reflectance, 'thumb' the tile
 *
 * Directions are Y up, as three.js reads an equirectangular picture: the middle of the picture is +X.
 */
const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const POW = Float64Array.from({ length: 256 }, (_, e) => (e ? 2 ** (e - 136) : 0));
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Three radiances as RGBE at o[i…]. */
export function toRgbe(r, g, b, o, i) {
  const m = Math.max(r, g, b);
  if (!(m > 1e-32)) { o[i] = o[i + 1] = o[i + 2] = o[i + 3] = 0; return; }
  const e = Math.min(127, Math.ceil(Math.log2(m) + 1e-9)), f = 256 / 2 ** e;
  o[i] = Math.min(255, r * f); o[i + 1] = Math.min(255, g * f); o[i + 2] = Math.min(255, b * f); o[i + 3] = e + 128;
}

/** The pixels of a Radiance picture (new run-length encoding, or plain): { w, h, rgbe } from its top row down; a wider one than `most` is made smaller. */
export function readHdr(buf, { most = Infinity } = {}) {
  const b = new Uint8Array(buf);
  let i = 0, line = '';
  const next = () => { line = ''; while (i < b.length && b[i] !== 10) line += String.fromCharCode(b[i++]); i++; return line; };
  if (!/^#\?/.test(next())) throw new Error('not a Radiance picture');
  while (next() !== '' && i < b.length);
  const m = next().match(/-Y (\d+) \+X (\d+)/);
  if (!m) throw new Error('a Radiance picture of another orientation');
  const h = +m[1], w = +m[2], k = Math.max(1, Math.ceil(w / most)), W = Math.floor(w / k), H = Math.floor(h / k), out = new Uint8Array(W * H * 4), row = k > 1 ? new Uint8Array(w * 4) : null, sum = k > 1 ? new Float32Array(W * 3) : null;
  for (let y = 0; y < h; y++) {
    const to = row || out, at = row ? 0 : y * w * 4;
    if (i >= b.length) throw new Error('the picture ends too soon');
    if (w < 8 || w > 32767 || b[i] !== 2 || b[i + 1] !== 2 || b[i + 2] & 0x80) { to.set(b.subarray(i, i + w * 4), at); i += w * 4; } else {
      i += 4;
      for (let c = 0; c < 4; c++) {
        for (let x = 0; x < w;) {
          const n = b[i++];
          if (n === undefined) throw new Error('the picture ends too soon');
          if (n > 128) { const v = b[i++]; for (let q = n - 128; q > 0; q--) to[at + x++ * 4 + c] = v; } else for (let q = n; q > 0; q--) to[at + x++ * 4 + c] = b[i++];
        }
      }
    }
    if (!row) continue;
    for (let x = 0; x < W * k; x++) { const f = POW[row[x * 4 + 3]], o = Math.floor(x / k) * 3; for (let c = 0; c < 3; c++) sum[o + c] += row[x * 4 + c] * f; }
    if (y % k === k - 1) {
      const Y = (y - k + 1) / k;
      if (Y < H) for (let x = 0; x < W; x++) toRgbe(sum[x * 3] / (k * k), sum[x * 3 + 1] / (k * k), sum[x * 3 + 2] / (k * k), out, (Y * W + x) * 4);
      sum.fill(0);
    }
  }
  return { w: W, h: H, rgbe: out };
}

/** By blocks, so that no energy of the sun is lost: the light, at most 2048 wide. */
function shrink({ w, h, rgbe }, most = 2048) {
  const W = Math.min(most, w), H = Math.min(most / 2, h), s = new Float32Array(W * H * 3), n = new Uint32Array(W * H), xs = Uint32Array.from({ length: w }, (_, x) => Math.min(W - 1, Math.floor((x * W) / w)));
  for (let y = 0, i = 0; y < h; y++) {
    const Y = Math.min(H - 1, Math.floor((y * H) / h)) * W;
    for (let x = 0; x < w; x++, i += 4) { const f = POW[rgbe[i + 3]], o = Y + xs[x]; s[o * 3] += rgbe[i] * f; s[o * 3 + 1] += rgbe[i + 1] * f; s[o * 3 + 2] += rgbe[i + 2] * f; n[o]++; }
  }
  for (let o = 0; o < n.length; o++) { const k = 1 / Math.max(1, n[o]); s[o * 3] *= k; s[o * 3 + 1] *= k; s[o * 3 + 2] *= k; }
  return { w: W, h: H, s };
}

/**
 * How the camera leaned: the line where the ground ends, all round. A level camera has it at one height (or in hills and houses of
 * every height); a leaning one draws it as one even wave. Only when that is plain: hills are not a leaning camera. → { lean: degrees, to: the direction it leans up to, radians } or null.
 */
export function leaning({ w, h, s }) {
  const N = 180, near = Math.max(2, Math.round((1.4 * h) / 180)), top = Math.round(h * (0.5 - 16 / 180)), end = Math.round(h * (0.5 + 16 / 180)), at = [];
  for (let a = 0; a < N; a++) {
    const x0 = Math.floor((a * w) / N), x1 = Math.floor(((a + 1) * w) / N), sum = new Float64Array(end - top + 2 * near + 2), d = new Float64Array(sum.length);
    for (let y = 0; y < sum.length - 1; y++) { let v = 0; for (let x = x0; x < x1; x++) { const o = ((y + top - near) * w + x) * 3; v += Math.log(lum(s[o], s[o + 1], s[o + 2]) + 1e-5); } sum[y + 1] = sum[y] + v / (x1 - x0); }
    for (let y = near; y < sum.length - 1 - near; y++) d[y] = Math.abs((sum[y] - sum[y - near]) - (sum[y + near] - sum[y])) / near;
    const t = ((a + 0.5) / N - 0.5) * 2 * Math.PI, found = [];   // the two strongest edges there: the ground's may not be the first
    for (let k = 0; k < 2; k++) {
      let best = 0, row = 0;
      for (let y = 0; y < d.length; y++) if (d[y] > best) { best = d[y]; row = y; }
      if (best < 0.12) break;
      found.push(90 - ((row + top - near) * 180) / h);
      d.fill(0, Math.max(0, row - 2 * near), row + 2 * near);
    }
    if (found.length) at.push([Math.cos(t), Math.sin(t), found]);
  }
  if (at.length < N * 0.8) return null;
  const fits = (c, q) => at.reduce((n, [u, v, e]) => n + (e.some((x) => Math.abs(x - c * u - q * v) < 0.5) ? 1 : 0), 0), level = fits(0, 0);
  let best = 0, c = 0, q = 0;
  const seek = (cs, qs) => { for (const a of cs) for (const b of qs) { const n = fits(a, b); if (n > best) { best = n; c = a; q = b; } } }, steps = (m, r, d) => Array.from({ length: Math.round((2 * r) / d) + 1 }, (_, i) => m - r + i * d);
  seek(steps(0, 12, 0.5), steps(0, 12, 0.5));
  seek(steps(c, 0.5, 0.125), steps(q, 0.5, 0.125));
  const lean = Math.hypot(c, q);
  return best > at.length * 0.5 && best > level * 1.7 && lean > 1.5 ? { lean, to: Math.atan2(q, c) } : null;
}
/** Which direction of the picture a true one is, for a camera that leaned: 3 × 3, or null. */
function righted(level) {
  if (!level) return null;
  // the horizon stands `lean` too high towards `to`: turn about the level axis across it
  const a = level.lean * RAD, k = [-Math.sin(level.to), 0, Math.cos(level.to)], c = Math.cos(a), s = Math.sin(a), [x, y, z] = k, t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}
const turned = (M, x, y, z) => [M[0] * x + M[1] * y + M[2] * z, M[3] * x + M[4] * y + M[5] * z, M[6] * x + M[7] * y + M[8] * z];
const uvOf = (x, y, z) => [Math.atan2(z, x) / (2 * Math.PI) + 0.5, Math.acos(clamp(y, -1, 1)) / Math.PI];

function levelled({ w, h, s }, M) {
  const o = new Float32Array(s.length);
  for (let y = 0; y < h; y++) {
    const p = ((y + 0.5) / h) * Math.PI, sp = Math.sin(p), cp = Math.cos(p);
    for (let x = 0; x < w; x++) {
      const t = ((x + 0.5) / w - 0.5) * 2 * Math.PI, [u, v] = uvOf(...turned(M, sp * Math.cos(t), cp, sp * Math.sin(t))), i = (Math.min(h - 1, Math.floor(v * h)) * w + (Math.floor(u * w) + w) % w) * 3, q = (y * w + x) * 3;
      o[q] = s[i]; o[q + 1] = s[i + 1]; o[q + 2] = s[i + 2];
    }
  }
  return { w, h, s: o };
}

/** What the ground is, from its reflectance: what lies near the model and what grows there. seen: whether the photograph has green at its horizon. */
export function groundKind(c, { green, rough, seen, low = false }) {   // low: under a low sun, whose light lies on every bump of a snowfield but hardly on the flat
  const [r, g, b] = c, m = lum(r, g, b), sat = (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b, 1e-4);
  if (m > (low ? 0.32 : 0.42) && sat < (low ? 0.34 : 0.24)) return { near: 'snow', biome: { snow: true, earth: true, tall: 0.25, dry: 1, flowers: 0, thistle: 0.15, weeds: 0, stones: 0.35, bushes: 0.5, trees: seen ? 0.6 : 0.35, wood: ['oak', 'birch', 'spruce'], roll: 0.4 } };
  if (green > 0.4) return { near: 'grass', biome: { tall: 0.5, dry: 0.35, flowers: 0.4, which: ['daisy', 'clover'], thistle: 0.2, weeds: 0.5, stones: 0.3, bushes: seen ? 0.7 : 0.3, trees: seen ? 0.65 : 0.2, wood: ['oak', 'birch'], roll: 0.4 } };
  if (m > 0.2 && r > g && g > b && sat > 0.22 && rough < 0.2) return { near: 'sand', biome: { sand: true, green: [0.07, 0.082, 0.042], tall: 0.3, dry: 0.7, flowers: 0, thistle: 0, weeds: 0, stones: 0.4, bushes: 0.1, trees: 0, roll: 0.35 } };
  if (sat > 0.42 && g > r * 0.74) return { near: 'grass', biome: { tall: 0.8, dry: 0.75, flowers: 0.2, which: ['yarrow'], thistle: 0.4, weeds: 0.3, stones: 0.6, bushes: seen ? 0.5 : 0.25, trees: seen ? 0.4 : 0.12, wood: ['oak'], roll: 0.4 } };   // a dry field
  if (sat > 0.36) return { near: m < 0.13 ? 'soil' : 'gravel', biome: { earth: true, tall: 0.35, dry: 0.8, flowers: 0.1, which: ['yarrow'], thistle: 0.3, weeds: 0.3, stones: 0.8, bushes: seen ? 0.5 : 0.2, trees: seen ? 0.4 : 0.1, wood: ['oak'], roll: 0.35, green: [0.07, 0.085, 0.036] } };
  return { near: m < 0.2 ? 'asphalt' : 'concrete', biome: { earth: true, tall: 0, dry: 0, flowers: 0, thistle: 0, weeds: 0, stones: 0, bushes: 0, trees: 0, roll: 0 } };
}

export function measure(src, { flat = false } = {}) {
  if (Math.abs(src.w / src.h - 2) > 0.06) throw new Error('not a 360° picture');
  let small = shrink(src);
  const level = leaning(small), M = righted(level);
  if (M) small = levelled(small, M);
  const { w, h, s } = small, dw = (2 * Math.PI / w) * (Math.PI / h), L = new Float32Array(w * h), half = h >> 1;
  const dir = (x, y) => { const t = ((x + 0.5) / w - 0.5) * 2 * Math.PI, p = ((y + 0.5) / h) * Math.PI; return [Math.sin(p) * Math.cos(t), Math.cos(p), Math.sin(p) * Math.sin(t)]; };
  const light = () => { for (let i = 0; i < L.length; i++) L[i] = lum(s[i * 3], s[i * 3 + 1], s[i * 3 + 2]); };
  light();
  const irradiance = () => { const e = [0, 0, 0]; for (let y = 0; y < half; y++) { const p = ((y + 0.5) / h) * Math.PI, k = dw * Math.sin(p) * Math.cos(p); for (let x = 0, i = y * w * 3; x < w; x++, i += 3) { e[0] += s[i] * k; e[1] += s[i + 1] * k; e[2] += s[i + 2] * k; } } return e; };
  /** The brightest spot of the sky, a little blurred: [x, y]. */
  const brightest = () => { let best = -1, bx = 0, by = 0; const at = (x, y) => L[clamp(y, 0, half - 1) * w + ((x + w) % w)]; for (let y = 0; y < half; y++) for (let x = 0; x < w; x++) { if (L[y * w + x] < best * 0.5) continue; const v = at(x, y) * 4 + 2 * (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) + at(x - 1, y - 1) + at(x + 1, y - 1) + at(x - 1, y + 1) + at(x + 1, y + 1); if (v > best * 16) { best = v / 16; bx = x; by = y; } } return [bx, by]; };
  /** Every pixel within `deg` of a direction: fn(index, angle, solid angle, direction). */
  const round = (d0, deg, fn) => { const e0 = Math.acos(clamp(d0[1], -1, 1)), y0 = Math.max(0, Math.floor(((e0 - deg * RAD) / Math.PI) * h)), y1 = Math.min(h - 1, Math.ceil(((e0 + deg * RAD) / Math.PI) * h)); for (let y = y0; y <= y1; y++) { const o = dw * Math.sin(((y + 0.5) / h) * Math.PI); for (let x = 0; x < w; x++) { const d = dir(x, y), a = Math.acos(clamp(d[0] * d0[0] + d[1] * d0[1] + d[2] * d0[2], -1, 1)) / RAD; if (a <= deg) fn(y * w + x, a, o, d); } } };
  // ---- a sun the picture could not hold (every ordinary picture's, some HDR ones'): a flat spot at the very top of its range
  let made = false;
  {
    const [x, y] = brightest(), d0 = dir(x, y), top = L[y * w + x], mean = L.subarray(0, half * w).reduce((a, v) => a + v, 0) / (half * w);
    if (flat || top < mean * 60) {
      let spot = 0, all = 0;
      const on = [];
      round(d0, 14, (i, a, o) => { if (L[i] > top * 0.965) { spot += o; if (a < 9) on.push(i); } });
      for (let y2 = 0; y2 < half; y2++) { const o = dw * Math.sin(((y2 + 0.5) / h) * Math.PI); for (let x2 = 0; x2 < w; x2++) if (L[y2 * w + x2] > top * 0.965) all += o; }
      const r = Math.sqrt(spot / Math.PI) / RAD;   // of a disc as large
      if (spot > all * 0.7 && r > 0.25 && r < 9 && on.length) {   // one spot, not a white sky
        const c = [0, 0, 0];
        for (const i of on) { const d = dir(i % w, Math.floor(i / w)); for (let k = 0; k < 3; k++) c[k] += d[k]; }
        const n = Math.hypot(...c), at = c.map((v) => v / n), sky = lum(...irradiance()), E = sky * (r < 4 ? 4.2 : 2.2), rad = E / (Math.PI * (1.1 * RAD) ** 2), warm = [1, clamp(0.8 + at[1] * 0.4, 0.8, 0.98), clamp(0.55 + at[1] * 0.75, 0.55, 0.94)], k0 = 1 / lum(...warm);
        round(at, 1.1, (i) => { for (let k = 0; k < 3; k++) s[i * 3 + k] += rad * warm[k] * k0; });
        light();
        made = true;
      }
    }
  }
  // ---- the light (bake.py): on flat ground everything, the sun: what stands out of the sky round it
  const irr = irradiance(), [bx, by] = brightest(), d0 = dir(bx, by), ring = [[], [], []];
  round(d0, 8, (i, a) => { if (a > 5) for (let k = 0; k < 3; k++) ring[k].push(s[i * 3 + k]); });
  const mid = ring.map((l) => l.sort((p, q) => p - q)[l.length >> 1] || 0), sun = [0, 0, 0], to = [0, 0, 0];
  round(d0, 3, (i, a, o, d) => { let e = 0; for (let k = 0; k < 3; k++) { const v = Math.max(0, s[i * 3 + k] - mid[k]) * o; sun[k] += v; e += v * [0.2126, 0.7152, 0.0722][k]; } for (let k = 0; k < 3; k++) to[k] += d[k] * e; });
  const n = Math.hypot(...to) || 1, bright = n > 1e-9 ? to.map((v) => v / n) : d0, sunE = lum(...sun), skyE = lum(...irr) - sunE * Math.max(0, bright[1]), hasSun = sunE * Math.max(0.02, bright[1]) > 0.12 * skyE || sunE > 0.5 * skyE;
  // ---- how bright: a sunlit white wall and the view's middle grey both come out right
  let ls = 0, ln = 0;
  for (let y = Math.ceil((58 / 180) * h); y < (105 / 180) * h; y++) for (let x = 0; x < w; x++) { ls += Math.log(L[y * w + x] + 1e-4); ln++; }
  const view = Math.exp(ls / ln), wall = (skyE * 0.5 + (hasSun ? sunE * 0.75 : 0)) / Math.PI, exposure = Math.exp(0.5 * Math.log(0.72 / Math.max(1e-6, wall)) + 0.5 * Math.log(0.26 / Math.max(1e-6, view)));
  // ---- the ground, as a reflectance, from the tripod
  const E = irr.map((v) => Math.max(v, 1e-6)), y0 = half + Math.round(half * 0.12), y1 = half + Math.round(half * 0.72), mean = [0, 0, 0], lums = [];
  let green = 0, count = 0, near2 = 0, pairs = 0;
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3, c = [0, 1, 2].map((k) => (s[i + k] * Math.PI) / E[k]), l = lum(...c);
    for (let k = 0; k < 3; k++) mean[k] += c[k];
    if (c[1] > c[0] * 1.02 && c[1] > c[2] * 1.25) green++;
    if (x >= 6) { const p = lums[lums.length - 6]; near2 += Math.abs(l - p) / (l + p + 1e-4); pairs++; }
    lums.push(l);
    count++;
  }
  const sorted = Float32Array.from(lums).sort(), over = sorted[Math.floor(sorted.length * 0.995)], gain = Math.min(1, 0.9 / Math.max(over, 1e-6));
  for (let k = 0; k < 3; k++) mean[k] /= count;
  let leafy = 0;
  for (let y = Math.round(h * 0.44); y < Math.round(h * 0.53); y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 3; if (s[i + 1] > s[i + 2] * 1.3 && s[i + 1] > s[i] * 0.95) leafy++; }
  const kind = groundKind(mean, { green: green / count, rough: near2 / Math.max(1, pairs), seen: leafy > w * h * 0.09 * 0.05, low: bright[1] < 0.42 });
  const r5 = (a) => a.map((v) => Number(v.toPrecision(6))), altitude = Math.asin(clamp(bright[1], -1, 1)) / RAD, rgbe = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) toRgbe(Math.min(60000, s[i * 3]), Math.min(60000, s[i * 3 + 1]), Math.min(60000, s[i * 3 + 2]), rgbe, i * 4);
  const info = {
    group: 'own', moment: !hasSun ? (altitude < 8 && mid[0] > mid[2] * 1.15 ? 'golden' : 'cloudy') : altitude < 9 ? 'golden' : altitude < 26 ? 'morning' : altitude > 52 ? 'noon' : 'afternoon', ...kind, height: 1.65, exposure: r5([exposure])[0], cap: r5([3 / exposure])[0],
    ground: { gain: r5([gain])[0], mean: r5(mean.map((v) => v * gain)), irradiance: r5(irr) }, sun: hasSun ? { normal: r5(sun), spot: 3, ...(made ? { made: true } : {}) } : null, bright: r5(bright), altitude: Math.round(altitude * 10) / 10,
  };
  return { small: { w, h, rgbe }, info, level };
}

// ---- pictures of it ----
const CODE = Uint8Array.from({ length: 4097 }, (_, i) => { const v = (i / 4096) ** 2; return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255); });
const code = (v) => CODE[v >= 1 ? 4096 : v > 0 ? (Math.sqrt(v) * 4096 + 0.5) | 0 : 0];

/** One of a place's pictures (what: back, ground, thumb), row by row; tell(0…1). Its sizes: no larger than the photograph is sharp. */
export function paint(src, { info, level }, what, { tell = () => {} } = {}) {
  const M = righted(level), { w, h, rgbe } = src, W = what === 'thumb' ? 480 : Math.min(what === 'back' ? 8192 : 4096, Math.max(2048, w - (w % 2))), H = what === 'thumb' ? 300 : W / 2, data = new Uint8ClampedArray(W * H * 4), px = [0, 0, 0];
  const at = (u, v) => {   // between four pixels
    const x = u * w - 0.5, y = clamp(v * h - 0.5, 0, h - 1), x0 = Math.floor(x), yy = Math.min(h - 2, Math.floor(y)), fx = x - x0, fy = y - yy, a = ((x0 % w) + w) % w, b = (a + 1) % w;
    const i = (yy * w + a) * 4, j = (yy * w + b) * 4, k = i + w * 4, l = j + w * 4, p = POW[rgbe[i + 3]] * (1 - fx) * (1 - fy), q = POW[rgbe[j + 3]] * fx * (1 - fy), r = POW[rgbe[k + 3]] * (1 - fx) * fy, s = POW[rgbe[l + 3]] * fx * fy;
    for (let c = 0; c < 3; c++) px[c] = rgbe[i + c] * p + rgbe[j + c] * q + rgbe[k + c] * r + rgbe[l + c] * s;
  };
  const to = (x, y, z) => { const n = M ? turned(M, x, y, z) : [x, y, z]; at(...uvOf(...n)); };
  let o = 0;
  if (what === 'thumb') {   // what lies opposite the light, as a photograph of it
    const b = info.bright, yaw = Math.atan2(-b[2], -b[0]) + 24 * RAD, f = (0.5 * W) / Math.tan((74 * RAD) / 2), c = Math.cos(yaw), s = Math.sin(yaw), S = 2;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
      const t = [0, 0, 0];
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const u = x - W / 2 + (i + 0.5) / S, v = H * 0.6 - y - (j + 0.5) / S, n = Math.hypot(f, u, v); to((c * f - s * u) / n, v / n, (s * f + c * u) / n); for (let k = 0; k < 3; k++) t[k] += Math.min(px[k], info.cap) / (S * S); }
      for (let k = 0; k < 3; k++) { const v = t[k] * info.exposure; data[o + k] = code(v / (1 + Math.max(v - 0.6, 0) * 0.9)); }
      data[o + 3] = 255;
    }
    return { w: W, h: H, data };
  }
  const ground = what === 'ground', k3 = [0, 1, 2].map((k) => (ground ? (Math.PI / Math.max(info.ground.irradiance[k], 1e-6)) * info.ground.gain : 1 / info.cap)), v0 = ground ? 0.5 : 0, dv = ground ? 0.5 : 1, same = !M && w === W && !ground && h === H;
  for (let y = 0; y < H; y++) {
    const v = v0 + ((y + 0.5) / H) * dv, sp = Math.sin(v * Math.PI), cp = Math.cos(v * Math.PI);
    for (let x = 0; x < W; x++, o += 4) {
      if (same) { const f = POW[rgbe[o + 3]]; data[o] = code(rgbe[o] * f * k3[0]); data[o + 1] = code(rgbe[o + 1] * f * k3[1]); data[o + 2] = code(rgbe[o + 2] * f * k3[2]); } else {
        if (M) { const t = ((x + 0.5) / W - 0.5) * 2 * Math.PI; to(sp * Math.cos(t), cp, sp * Math.sin(t)); } else at((x + 0.5) / W, v);
        data[o] = code(px[0] * k3[0]); data[o + 1] = code(px[1] * k3[1]); data[o + 2] = code(px[2] * k3[2]);
      }
      data[o + 3] = 255;
    }
    if (y % 256 === 0) tell(y / H);
  }
  return { w: W, h: H, data };
}
