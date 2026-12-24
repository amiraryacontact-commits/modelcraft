// SPDX-License-Identifier: Apache-2.0
/**
 * skins.js — the pictures on Baku's far walls, drawn here: each is 8 bays by 8 floors, its light parts white (the wall's own
 * colour multiplies them), with a second picture of what shines (glass) and a third of the windows lit at night.
 */
import * as THREE from 'three';

export function random(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const S = 1024, sheet = (fill) => { const c = Object.assign(document.createElement('canvas'), { width: S, height: S }), g = c.getContext('2d'); g.fillStyle = fill; g.fillRect(0, 0, S, S); return [c, g]; };
const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };
const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;

/** Fine unevenness: spots and streaks, so no wall is one colour. */
function worn(g, R, n = 900, k = 0.05) {
  for (let i = 0; i < n; i++) { const r = 4 + R() * 46, x = R() * S, y = R() * S, v = R() < 0.5 ? 0 : 255; g.fillStyle = grey(v, k * R()); g.beginPath(); g.ellipse(x, y, r * (0.3 + R()), r * (0.5 + R()), 0, 0, 7); g.fill(); }
  for (let i = 0; i < 90; i++) { const x = R() * S, y = R() * S, h = 30 + R() * 160; g.fillStyle = grey(30, 0.03 + R() * 0.04); g.fillRect(x, y, 2 + R() * 5, h); }
}
const WARM = ['#ffcf8a', '#ffd9a0', '#ffe6c0', '#fff1dc', '#ffc070', '#e8f0ff'];

/** kind: 'stone' (the town of 1900 and 1950), 'panel' (Soviet flats), 'neo' (the new high houses), 'old' (İçərişəhər). */
export function facade(kind, seed = 5) {
  const R = random(seed), [c, g] = sheet('#f4f4f4'), [rc, r] = sheet('#e8e8e8'), [lc, l] = sheet('#000'), W = S / 8;
  worn(g, R, 1100, kind === 'panel' ? 0.09 : 0.05);
  if (kind === 'panel') for (let i = 0; i <= 8; i++) { g.fillStyle = grey(70, 0.35); g.fillRect(i * W - 1, 0, 2, S); g.fillRect(0, i * W - 1, S, 3); }
  else for (let y = 0; y < S; y += 16) { g.fillStyle = grey(60, 0.07); g.fillRect(0, y, S, 1); }
  const P = { stone: { w: 0.42, h: 0.6, top: 0.16 }, panel: { w: 0.5, h: 0.46, top: 0.2 }, neo: { w: 0.56, h: 0.62, top: 0.16 }, old: { w: 0.3, h: 0.44, top: 0.24 } }[kind];
  for (let j = 0; j < 8; j++) {
    if (kind === 'stone' || kind === 'neo') { g.fillStyle = grey(255, 0.55); g.fillRect(0, j * W, S, 5); g.fillStyle = grey(40, 0.4); g.fillRect(0, j * W + 5, S, 4); }
    for (let i = 0; i < 8; i++) {
      if (kind === 'old' && R() < 0.22) continue;
      const loggia = kind === 'panel' && i % 4 === 1, bal = (kind === 'neo' && i % 4 === 2) || (kind === 'stone' && i % 4 === 0 && j % 2 === 1), w = W * (loggia ? 0.84 : P.w), h = W * (loggia ? 0.66 : P.h), x = i * W + (W - w) / 2, y = j * W + W * P.top;
      if (kind !== 'panel') { g.fillStyle = grey(255, 0.75); g.fillRect(x - 7, y - 9, w + 14, h + 13); g.fillStyle = grey(50, 0.35); g.fillRect(x - 9, y - 1, w + 18, 2); }
      const v = 26 + R() * 26, pale = R() < 0.2 ? 60 + R() * 70 : 0, grad = g.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, `rgb(${v * 0.6 + pale},${v * 0.66 + pale},${v * 0.72 + pale * 0.95})`);
      grad.addColorStop(1, `rgb(${v * 1.35 + pale},${v * 1.45 + pale},${v * 1.5 + pale * 0.9})`);
      g.fillStyle = grad; g.fillRect(x, y, w, h);
      g.fillStyle = grey(8, 0.72); g.fillRect(x, y, w, 7); g.fillRect(x, y, 4, h);   // the shade of the reveal
      const frame = kind === 'panel' ? grey(205) : R() < 0.75 ? grey(225) : 'rgb(92,64,44)';
      g.fillStyle = frame;
      for (const q of loggia ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.5, 1]) g.fillRect(x + q * (w - 3), y + 5, 3, h - 5);
      g.fillRect(x, y + h * 0.3, w, 3); g.fillRect(x, y + h - 3, w, 3);
      g.fillStyle = grey(255, 0.8); g.fillRect(x - 6, y + h, w + 12, 4); g.fillStyle = grey(20, 0.5); g.fillRect(x - 6, y + h + 4, w + 12, 3);
      r.fillStyle = grey(26); r.fillRect(x + 3, y + 6, w - 6, h - 8);
      if (bal || (loggia && R() < 0.6)) { const by = y + h * 0.62; g.fillStyle = kind === 'neo' ? 'rgba(150,165,170,0.85)' : grey(235); g.fillRect(x - 14, by, w + 28, h * 0.42); g.fillStyle = grey(20, 0.55); g.fillRect(x - 14, by + h * 0.42, w + 28, 8); if (kind === 'stone') for (let q = 0; q < 12; q++) { g.fillStyle = grey(40, 0.45); g.fillRect(x - 12 + (q * (w + 24)) / 12, by + 5, 4, h * 0.32); } }
      if (kind === 'panel' && R() < 0.3) { g.fillStyle = grey(225); g.fillRect(x + w + 3, y + h - 16, 20, 15); g.fillStyle = grey(50, 0.6); g.fillRect(x + w + 5, y + h - 14, 11, 11); }
      if (R() < 0.36) { l.globalAlpha = 0.25 + R() * 0.75; l.fillStyle = WARM[Math.floor(R() * WARM.length)]; l.fillRect(x + 3, y + 6, w - 6, h - 9); l.globalAlpha = 1; l.fillStyle = '#000'; l.fillRect(x + w / 2 - 1.5, y, 3, h); }
    }
  }
  return { map: tex(c, true), rough: tex(rc), lit: tex(lc, true) };
}

/** A wall of glass: panes of 1.5 m, 8 to a tile, 4 floors; the pane of each leans a little its own way, so what it mirrors breaks. */
export function curtain(seed = 9, { bands = true } = {}) {
  const R = random(seed), [c, g] = sheet('#ffffff'), [rc, r] = sheet('#1a1a1a'), [nc, n] = sheet('rgb(128,128,255)'), [lc, l] = sheet('#000'), W = S / 8, H = S / 4;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) {
    const v = 200 + R() * 55;
    g.fillStyle = `rgb(${v * 0.97},${v},${v})`; g.fillRect(i * W, j * H, W, H);
    n.fillStyle = `rgb(${128 + (R() - 0.5) * 5},${128 + (R() - 0.5) * 6},255)`; n.fillRect(i * W, j * H, W, H);
    if (bands) { g.fillStyle = 'rgb(120,130,135)'; g.fillRect(i * W, j * H + H * 0.78, W, H * 0.22); }
    if (R() < 0.3) { l.fillStyle = WARM[Math.floor(R() * WARM.length)]; l.globalAlpha = 0.2 + R() * 0.6; l.fillRect(i * W + 5, j * H + 14, W - 10, H * 0.62); l.globalAlpha = 1; }
  }
  for (let i = 0; i < 8; i++) { g.fillStyle = 'rgb(70,76,80)'; g.fillRect(i * W - 3, 0, 6, S); r.fillStyle = '#909090'; r.fillRect(i * W - 3, 0, 6, S); }
  for (let j = 0; j < 4; j++) { g.fillStyle = 'rgb(60,66,70)'; g.fillRect(0, j * H - 5, S, 10); r.fillStyle = '#909090'; r.fillRect(0, j * H - 5, S, 10); }
  return { map: tex(c, true), rough: tex(rc), normal: tex(nc), lit: tex(lc, true) };
}

/** Limestone (aglay): courses 0.4 m high; a tile is 4.8 m. */
export function limestone(seed = 3) {
  const R = random(seed), [c, g] = sheet('#efefef'), H = S / 12;
  for (let j = 0; j < 12; j++) for (let x = -R() * 150; x < S;) { const w = 110 + R() * 110, v = 214 + R() * 41; g.fillStyle = `rgb(${v},${v - 2 - R() * 5},${v - 4 - R() * 12})`; g.fillRect(x, j * H, w, H); g.fillStyle = grey(90, 0.32); g.fillRect(x + w - 1.5, j * H, 1.5, H); g.fillRect(x, (j + 1) * H - 1.5, w, 1.5); x += w; }
  worn(g, R, 1500, 0.055);
  return tex(c, true);
}

/** The carpet the museum is rolled of. */
export function carpet() {
  const [c, g] = sheet('#c9a873'), R = random(12), gold = ['#e0c48f', '#8c5a34', '#b98a4e', '#5f4330', '#d8b67c', '#a4452f'];
  const row = (y, h, cell, draw) => { for (let x = 0; x < S; x += cell) draw(x, y, cell, h); };
  g.fillStyle = '#7d4f33'; g.fillRect(0, 0, S, 90); g.fillRect(0, S - 90, S, 90);
  for (const y0 of [12, S - 78]) row(y0, 66, 64, (x, y, w, h) => { g.fillStyle = gold[4]; g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w, y + h / 2); g.lineTo(x + w / 2, y + h); g.lineTo(x, y + h / 2); g.fill(); g.fillStyle = gold[5]; g.fillRect(x + w / 2 - 8, y + h / 2 - 8, 16, 16); });
  for (let j = 0; j < 3; j++) row(120 + j * 265, 250, 256, (x, y, w, h) => {
    for (let k = 0; k < 6; k++) { g.fillStyle = gold[(k + j) % 6]; const q = k * 0.082; g.beginPath(); g.moveTo(x + w / 2, y + h * q); g.lineTo(x + w * (1 - q), y + h / 2); g.lineTo(x + w / 2, y + h * (1 - q)); g.lineTo(x + w * q, y + h / 2); g.fill(); }
    g.fillStyle = gold[3]; for (const [a, b] of [[0.06, 0.08], [0.86, 0.08], [0.06, 0.84], [0.86, 0.84]]) g.fillRect(x + w * a, y + h * b, 22, 22);
  });
  worn(g, R, 500, 0.05);
  const t = tex(c, true); return t;
}

/** The flames that run up the towers at night: rows of small lamps. */
export function fire(seed = 21) {
  const R = random(seed), c = Object.assign(document.createElement('canvas'), { width: 512, height: 1024 }), g = c.getContext('2d'), I = g.createImageData(512, 1024), D = I.data;
  const a = Array.from({ length: 7 }, () => [2 + Math.floor(R() * 7), R() * 7, 0.3 + R() * 0.7]);
  for (let y = 0; y < 1024; y++) for (let x = 0; x < 512; x++) {
    const u = (x / 512) * Math.PI * 2, t = 1 - y / 1024;   // t: how high
    let w = 0; for (const [f, p, k] of a) w += k * Math.sin(u * f + p + Math.sin(t * 9 + p) * 0.8 + t * 5);
    const heat = Math.max(0, Math.min(1, 1.08 - t * 1.02 + w * 0.13 * (0.35 + t))), i = (y * 512 + x) * 4, lamp = y % 8 < 4 && x % 6 < 4 ? 1 : 0.12;
    D[i] = 255 * Math.min(1, heat * 1.9) * lamp; D[i + 1] = 255 * Math.min(1, Math.max(0, heat * 1.5 - 0.42)) * 0.75 * lamp; D[i + 2] = 255 * Math.max(0, heat * 1.2 - 0.92) * 0.6 * lamp; D[i + 3] = 255;
  }
  g.putImageData(I, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
