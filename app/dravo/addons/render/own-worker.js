/* SPDX-License-Identifier: Apache-2.0 */
/** A person's 360° photograph read and measured beside the page (own.js asks): .hdr, .exr or an ordinary picture → what a place needs. */
import { measure, paint, readHdr, toRgbe } from './measure.js';

const MOST = 8192;
const say = (stage, at) => postMessage({ stage, at });

/** three.js' EXR reader: a worker has no import map, so its imports are written out. */
async function exrReader({ three, exr }) {
  const src = (await (await fetch(exr)).text()).replace(/from\s+(['"])([^'"]+)\1/g, (m, q, id) => `from '${id === 'three' ? three : new URL(id, exr).href}'`), url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  try { return new (await import(url)).EXRLoader(); } finally { URL.revokeObjectURL(url); }
}
const HALF = (() => { const t = new Float32Array(65536); for (let i = 0; i < 65536; i++) { const e = (i >> 10) & 31, m = i & 1023; t[i] = i >> 15 ? 0 : e === 31 ? 65504 : e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024); } return t; })();

async function read(file, urls) {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (head[0] === 0x23 && head[1] === 0x3f) return { src: readHdr(await file.arrayBuffer(), { most: MOST }), flat: false };
  if (head[0] === 0x76 && head[1] === 0x2f && head[2] === 0x31 && head[3] === 0x01) {
    const { width: w, height: h, data } = (await exrReader(urls)).parse(await file.arrayBuffer()), n = data.length / (w * h), get = data instanceof Uint16Array ? (i) => HALF[data[i]] : (i) => Math.max(0, data[i] || 0);
    const k = Math.max(1, Math.ceil(w / MOST)), W = Math.floor(w / k), H = Math.floor(h / k), rgbe = new Uint8Array(W * H * 4), c = [0, 0, 0];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {   // its bottom row comes first
      c.fill(0);
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const at = ((h - 1 - (y * k + j)) * w + x * k + i) * n; for (let q = 0; q < 3; q++) c[q] += get(at + (n > 2 ? q : 0)) / (k * k); }
      toRgbe(c[0], c[1], c[2], rgbe, (y * W + x) * 4);
    }
    return { src: { w: W, h: H, rgbe }, flat: false };
  }
  const bmp = await createImageBitmap(file, { colorSpaceConversion: 'default' }).catch(() => { throw new Error('not a picture'); });
  const k = Math.min(1, MOST / bmp.width), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k), cv = new OffscreenCanvas(w, h), g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const rgbe = new Uint8Array(w * h * 4), LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  for (let y = 0; y < h; y += 256) {   // in strips: the whole of it twice would be too much
    const n = Math.min(256, h - y), d = g.getImageData(0, y, w, n).data;
    for (let i = 0; i < d.length; i += 4) toRgbe(LIN[d[i]], LIN[d[i + 1]], LIN[d[i + 2]], rgbe, y * w * 4 + i);
  }
  return { src: { w, h, rgbe }, flat: true };
}

async function jpeg({ w, h, data }, quality) {
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
  return c.convertToBlob({ type: 'image/jpeg', quality });
}

onmessage = async ({ data: { file, urls } }) => {
  try {
    say('read', 0.05);
    const { src, flat } = await read(file, urls);
    say('light', 0.35);
    const m = measure(src, { flat }), out = {};
    for (const [what, q, from, to] of [['back', 0.89, 0.45, 0.75], ['ground', 0.88, 0.75, 0.93], ['thumb', 0.86, 0.93, 1]]) {
      say(what, from);
      out[what] = await jpeg(paint(src, m, what, { tell: (t) => say(what, from + t * (to - from)) }), q);
    }
    postMessage({ done: { ...out, light: m.small, info: m.info, level: m.level, flat } }, [m.small.rgbe.buffer]);
  } catch (e) { postMessage({ error: String(e?.message || e) }); }
};
