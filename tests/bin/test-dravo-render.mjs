#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-dravo-render.mjs — what stands round a model in Dravo Render, offline: the plants and stones (addons/render/flora.js: closed
 * numbers, none on the model or in the camera's way), the place the model stands on, snow and wet on it and the lamps in its rooms
 * (cover.js), and a person's own 360° photograph measured (measure.js: the sun, the light, the ground).
 *   node bin/test-dravo-render.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m, got) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (got !== undefined ? ' -> ' + JSON.stringify(got) : '')); } };
const section = (s) => console.log('\n== ' + s);
const imp = (p) => import(pathToFileURL(path.join(REPO, 'app/dravo/addons/render', p)).href);

const E = await imp('engine.js'), F = await imp('flora.js'), C = await imp('cover.js'), S = await imp('measure.js');
/** A box as triangles, open: faces left out by their axis and side ('z1': the top). */
const boxTris = ([x0, y0, z0], [x1, y1, z1], open = []) => {
  const q = (name, a, b, c, d) => (open.includes(name) ? [] : [...a, ...b, ...c, ...a, ...c, ...d]);
  return [...q('z0', [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]), ...q('z1', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]), ...q('y0', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]),
    ...q('y1', [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]), ...q('x0', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]), ...q('x1', [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1])];
};

section('where the model stands');
// a house of walls only (no floor), a post, and a roof that reaches out over the garden
const walls = [...boxTris([10, 20, 0], [20, 26, 3], ['z0', 'z1']), ...boxTris([24, 20, 0], [24.3, 20.3, 3]), ...boxTris([8, 18, 3], [26, 28, 3.3])];
const box = { min: [8, 18, 0], max: [26, 28, 3.3] }, site = E.siteOf(box), foot = F.footprint(walls, 0);
{
  ok(foot.at(15, 23) && foot.at(10, 23) && foot.at(24.1, 20.1), 'inside the walls, on a wall and under a post: the model');
  ok(!foot.at(9, 19) && !foot.at(22, 23) && !foot.at(25, 27) && foot.within(9.5, 23, 0.6) && !foot.within(9, 23, 0.6), 'under the eaves and between: the garden goes on');
  const same = F.footprint(walls, 0), other = F.footprint([...walls, ...boxTris([30, 20, 0], [31, 21, 1])], 0);
  ok(foot.hash === same.hash && foot.hash !== other.hash && F.footprint([], 0).empty && F.footprint(boxTris([0, 0, 2], [1, 1, 3]), 0).empty, 'it is known again; a changed model is another one; nothing on the ground is none');
}

section('what grows round it');
{
  const kinds = new Set([...Object.keys(F.KINDS), 'puddle']);
  for (const id of Object.keys(F.BIOMES)) for (const winter of [false, true]) {
    const b = winter ? F.wintered(F.BIOMES[id]) : F.BIOMES[id], t0 = performance.now(), p = F.plan({ site, biome: b, mask: foot, wet: !winter }), ms = performance.now() - t0, [cx, cy] = site.center;
    const all = Object.entries(p.items).flatMap(([k, l]) => l.map((i) => [k, ...i])), on = all.filter(([, x, y]) => foot.at(x + cx, y + cy)).length + p.grass.filter(([x, y]) => foot.at(x + cx, y + cy)).length + p.cut.filter(([x, y]) => foot.at(x + cx, y + cy)).length;
    const again = F.plan({ site, biome: b, mask: foot, wet: !winter }), wild = all.every((i) => i.slice(1).every(Number.isFinite)) && Object.keys(p.items).every((k) => kinds.has(k)), solid = (p.items.bush || []).every(([x, y]) => Math.hypot(x, y) > site.clear);
    ok(!on && wild && solid && JSON.stringify(again.items) === JSON.stringify(p.items) && ms < 3000, `${id}${winter ? ' in winter' : ''}: nothing on the model, bushes away from it, the same each time`, [on, wild, solid, Math.round(ms), all.length]);
  }
  const m = F.BIOMES[Object.keys(F.BIOMES).find((k) => F.BIOMES[k].trees && !F.BIOMES[k].earth && !F.BIOMES[k].sand)], bare = F.plan({ site, biome: m, mask: null }), near = bare.grass.filter(([x, y]) => Math.hypot(x, y) < 6).length;
  ok(near > 100, 'an empty scene is grown over in its middle too: no bald ground', near);
  const eye = [90, 0], far = F.plan({ site: { ...site, eye }, biome: m, mask: foot });
  ok(far.grass.some(([x, y]) => Math.hypot(x - 90, y) < 3) && F.reachOf({ ...site, eye }) > 100 && F.reachOf(site) >= 66, 'a camera further out has a field under it');
  const h = F.relief(site, m), flat = [0, 1, 2, 3, 4, 5].every((k) => h(Math.cos(k) * site.clear * 0.9, Math.sin(k) * site.clear * 0.9) === 0);
  ok(flat && Array.from({ length: 200 }, (_, k) => h((k % 20) * 6 - 60, Math.floor(k / 20) * 12 - 60)).every((z) => z >= -0.05 && z < 3), 'the ground rolls, but is level under the model');
  const R = E.random(3);
  for (const [k, K] of Object.entries(F.KINDS)) {
    const g = K.far(R, 0, m), P = g?.P || g?.position || g?.p, I = g?.I || g?.index || g?.i;
    if (!P || !I) { ok(!!g, `${k}: made`, Object.keys(g || {})); continue; }
    ok(P.length % 3 === 0 && [...P].every(Number.isFinite) && [...I].every((i) => i < P.length / 3), `${k}: sound triangles`, [P.length / 3, I.length / 3]);
  }
}

section('what is in the way');
{
  const [cx, cy] = site.center, eyeAt = [cx + 50, cy, 1.65];
  ok(F.inTheWay(49, 0.5, 1, eyeAt, site) >= 1 && F.inTheWay(35, 0, 1, eyeAt, site) > 0.9 && F.inTheWay(-40, 0, 1, eyeAt, site) === 0 && F.inTheWay(20, 35, 1, eyeAt, site) === 0, 'a tree at the camera or before the model is, one behind it or beside is not');
  ok(F.shades(30, 0, 2, 25, [0.9, 0, 0.3], site) && !F.shades(-30, 0, 2, 25, [0.9, 0, 0.3], site) && !F.shades(60, 0, 2, 4, [0.5, 0, 0.8], site), 'a high tree on the sun\'s side shades the model');
}

section('snow, water and lamps on the model');
{
  const top = C.topOf(walls), snow = C.snowOn(top), film = C.filmOn(top);
  let lo = Infinity, hi = -Infinity, out = 0;
  for (let i = 0; i < snow.P.length; i += 3) { lo = Math.min(lo, snow.P[i + 2]); hi = Math.max(hi, snow.P[i + 2]); if (snow.P[i] < 7.8 || snow.P[i] > 26.2 || snow.P[i + 1] < 17.8 || snow.P[i + 1] > 28.2) out++; }
  ok(Math.abs(C.topAt(top, 15, 23) - 3.3) < 1e-4 && C.topAt(top, 0, 0) === -Infinity, 'the model from above');
  ok(!out && lo > 3.2 && hi < 3.3 + 0.16 && [...snow.I].every((i) => i < snow.P.length / 3), 'snow lies on the roof, a hand deep', [lo, hi, out]);
  const steep = C.snowOn(C.topOf([0, 0, 0, 4, 0, 0, 4, 1, 4, 0, 0, 0, 4, 1, 4, 0, 1, 4]));
  ok(!steep || !steep.P.length, 'it slides off a steep roof');
  ok(film && film.P.length > 0 && film.P.length < snow.P.length, 'rain leaves films of water on what is level');
  const house = [...boxTris([0, 0, 0], [5, 4, 2.8]), ...boxTris([5, 0, 0], [10, 4, 2.8])], rooms = C.roomsIn(house, 0);
  ok(rooms.length >= 2 && rooms.some((p) => p[0] < 5) && rooms.some((p) => p[0] > 5) && rooms.every((p) => p[2] > 1.8 && p[2] < 2.8) && C.roomsIn(boxTris([0, 0, 2.8], [8, 8, 3]), 0).length === 0, 'a lamp for each room, none on a porch', rooms);
}

section('a person\'s own 360° photograph');
{
  const w = 512, h = 256, sunAt = [Math.cos(0.6) * Math.cos(1), Math.sin(0.6), Math.cos(0.6) * Math.sin(1)];
  const picture = (tilt = 0, sun = 9000) => {
    const rgbe = new Uint8Array(w * h * 4), c = Math.cos(tilt), s = Math.sin(tilt);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = ((x + 0.5) / w - 0.5) * 2 * Math.PI, p = ((y + 0.5) / h) * Math.PI, d0 = [Math.sin(p) * Math.cos(t), Math.cos(p), Math.sin(p) * Math.sin(t)], d = [d0[0] * c - d0[1] * s, d0[0] * s + d0[1] * c, d0[2]];
      const a = Math.acos(Math.min(1, d[0] * sunAt[0] + d[1] * sunAt[1] + d[2] * sunAt[2])) * 180 / Math.PI, up = d[1] > 0;
      const v = !up ? [0.06, 0.12, 0.03].map((q) => q * (0.8 + 0.4 * ((x * 7 + y * 13) % 5) / 4)) : a < 0.9 ? [sun, sun * 0.95, sun * 0.85] : [0.35, 0.5, 0.9].map((q) => q * (1.2 - 0.4 * d[1]));
      S.toRgbe(...v, rgbe, (y * w + x) * 4);
    }
    return { w, h, rgbe };
  };
  const src = picture(), { info, small } = S.measure(src), off = Math.acos(info.bright[0] * sunAt[0] + info.bright[1] * sunAt[1] + info.bright[2] * sunAt[2]) * 180 / Math.PI;
  ok(off < 1 && info.sun && Math.abs(info.altitude - 34.4) < 1.2 && info.moment === 'afternoon' && info.group === 'own', 'the sun is found, its height, and the hour it makes', [off, info.altitude, info.moment]);
  ok(small.w === 512 && info.exposure > 0.02 && info.exposure < 20 && info.near === 'grass' || info.near === 'lawn', 'green ground is grass; how bright it is shown', [info.near, info.exposure]);
  const grey = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) S.toRgbe(...(i < w * h / 2 ? [0.8, 0.85, 0.9] : [0.25, 0.25, 0.25]), grey, i * 4);
  const dull = S.measure({ w, h, rgbe: grey }).info;
  ok(!dull.sun && dull.moment === 'cloudy', 'an overcast sky has no sun', dull.moment);
  let no = null;
  try { S.measure({ w: 400, h: 300, rgbe: new Uint8Array(480000) }); } catch (e) { no = e.message; }
  ok(/360/.test(no || ''), 'a picture that is no 360° one is refused');
  // a Radiance file, plain and packed, back as it was
  const head = new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`), rows = [];
  for (let y = 0; y < h; y++) { rows.push(2, 2, w >> 8, w & 255); for (let c = 0; c < 4; c++) for (let x = 0; x < w; x += 128) { rows.push(128); for (let q = 0; q < 128; q++) rows.push(src.rgbe[(y * w + x + q) * 4 + c]); } }
  const file = new Uint8Array(head.length + rows.length);
  file.set(head); file.set(rows, head.length);
  const back = S.readHdr(file.buffer), half = S.readHdr(file.buffer, { most: 256 });
  ok(back.w === w && back.h === h && Buffer.compare(Buffer.from(back.rgbe), Buffer.from(src.rgbe)) === 0 && half.w === 256, 'an .hdr file is read whole, or smaller');
  let cut = null;
  try { S.readHdr(file.buffer.slice(0, file.length - 5000)); } catch (e) { cut = e.message; }
  ok(cut && /too soon/.test(cut), 'one that ends too soon is refused');
  const thumb = S.paint(src, { info, level: null }, 'thumb');
  ok((thumb.data || thumb).length === 480 * 300 * 4 || thumb.w === 480, 'its picture for the panel', Object.keys(thumb).slice(0, 5));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
