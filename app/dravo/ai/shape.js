/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/ai/shape.js: solid shapes from a recipe. Dravo AI writes a part as plain data (a tree of shapes with sizes, named
 * sizes and sums of them), never as code; this file makes closed solids of it. No DOM, no imports: the two geometry kernels
 * are handed in, so a test runs it in Node.
 *
 *   readRecipe(recipe)            → { name, unit, params, parts: [{ name, material, node }] }, checked; ShapeError says what is wrong and where
 *   meshShape(M, recipe)          → [{ name, material, tris: [[p, p, p]] in metres, volume (m³), area (m²), genus, pieces }]   M: manifold-3d
 *   exactShape(engine, recipe)    → { solids, exact: true, notes } or throws ShapeError with code 'not-exact' and why   engine: kernel/engine-nurbs.js
 *   evaluate('w / 2 - 3', params) → number: + − * / % ^, brackets, sin cos tan (degrees) asin acos atan sqrt abs min max floor ceil round, pi
 *
 * A recipe: { name, unit: 'mm' | 'cm' | 'm', params: { w: 80, r: 'w / 8' }, defs: { bolt: node }, parts: [{ name, material, shape: node }] }
 *   (or shape: node for a single part). Every number may be a sum in quotes over the params.
 * A node is an object with ONE of the keys of SHAPES, and any of move [x, y, z], rotate [x, y, z] (degrees, x first), scale n | [x, y, z].
 * Shapes stand on z = 0 round the z axis (box, cylinder, tube, extrude, loft, thread); center: true puts their middle at z = 0.
 */

export class ShapeError extends Error { constructor(message, at = '', code = 'bad') { super(at ? `${at}: ${message}` : message); this.name = 'ShapeError'; this.at = at; this.code = code; } }
const bad = (at, message) => { throw new ShapeError(message, at); };
const inexact = (why) => { throw new ShapeError(why, '', 'not-exact'); };

export const SHAPE_LIMITS = Object.freeze({ nodes: 3000, depth: 40, repeat: 600, points: 4000, triangles: 400000, size: 1e7, exactSteps: 90, exactMs: 25000 });
const UNIT = { mm: 1, cm: 10, m: 1000 };   // the kernels work in millimetres
const TAU = Math.PI * 2, RAD = Math.PI / 180;

// ---- sums ----
const FN = { sin: (a) => Math.sin(a * RAD), cos: (a) => Math.cos(a * RAD), tan: (a) => Math.tan(a * RAD), asin: (a) => Math.asin(a) / RAD, acos: (a) => Math.acos(a) / RAD, atan: (a) => Math.atan(a) / RAD, sqrt: Math.sqrt, abs: Math.abs, min: Math.min, max: Math.max, floor: Math.floor, ceil: Math.ceil, round: Math.round };
/** A sum, read once → f(params): a surface asks it for thousands of points. */
export function compile(text) {
  const s = String(text), toks = s.match(/\s*(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-zA-Z_]\w*|\*\*|[-+*/%^(),])/gi) || [];
  if (s.length > 400 || toks.join('').length !== s.replace(/\s+$/, '').length) throw new Error(`"${s.slice(0, 80)}" is not a sum`);
  const T = toks.map((t) => t.trim());
  let i = 0, deep = 0;
  const take = (t) => (T[i] === t ? (i++, true) : false);
  const need = (t) => { if (!take(t)) throw new Error(`"${s}": ${t} is missing`); };
  const two = (a, b, f) => (p) => f(a(p), b(p));
  const sum = () => { let v = term(); for (;;) { if (take('+')) v = two(v, term(), (a, b) => a + b); else if (take('-')) v = two(v, term(), (a, b) => a - b); else return v; } };
  const term = () => { let v = sign(); for (;;) { if (take('*')) v = two(v, sign(), (a, b) => a * b); else if (take('/')) v = two(v, sign(), (a, b) => a / b); else if (take('%')) v = two(v, sign(), (a, b) => a % b); else return v; } };
  const sign = () => { if (++deep > 200) throw new Error('the sum is too deep'); if (take('-')) { const v = sign(); return (p) => -v(p); } return take('+') ? sign() : power(); };
  const power = () => { const v = atom(); return take('^') || take('**') ? two(v, sign(), (a, b) => a ** b) : v; };
  const atom = () => {
    const t = T[i++];
    if (t === '(') { const v = sum(); need(')'); return v; }
    if (t === undefined) throw new Error(`"${s}" ends too early`);
    if (/^[\d.]/.test(t)) { const n = Number(t); return () => n; }
    if (T[i] === '(') {
      if (!Object.hasOwn(FN, t)) throw new Error(`no function "${t}"`);
      i++;
      const a = [sum()], f = FN[t];
      while (take(',')) a.push(sum());
      need(')');
      return a.length === 1 ? (p) => f(a[0](p)) : (p) => f(...a.map((x) => x(p)));
    }
    return (p) => {
      if (Object.hasOwn(p, t)) return p[t];
      if (t === 'pi') return Math.PI;
      throw new Error(`"${t}" is not one of the params (${Object.keys(p).join(', ') || 'none given'})`);
    };
  };
  const v = sum();
  if (i !== T.length) throw new Error(`"${s}": "${T[i]}" is not expected`);
  return v;
}
export const evaluate = (text, params = {}) => compile(text)(params);

// ---- reading a recipe: everything checked and turned into numbers (mm) before a kernel sees it ----
/** What a node can be → what it takes. */
export const SHAPES = Object.freeze({
  box: '[width x, depth y, height z]; round: radius of the upright edges; soft: radius of all edges; corner: true = its low corner at the origin',
  cylinder: '{ r or d, h, r2 or d2 (top; 0 = a cone), sides (a prism) }',
  tube: '{ r or d (outside), wall, h }',
  sphere: 'radius, or { r or d }',
  torus: '{ R (ring), r (tube) }',
  extrude: '{ profile, h, twist (degrees), top (size of the top end, 1 = the same), taper (degrees the sides lean in) }',
  revolve: '{ profile (x = distance from the z axis, y = height), angle (360) }',
  loft: '{ sections: [{ profile, z }, …] } a skin through profiles at heights',
  sweep: '{ profile, path: [[x, y, z], …], closed }',
  thread: '{ d (outside), pitch, h, depth }: a screw thread with its core',
  surface: '{ size: [w, d], z: "a sum over x and y" (from the middle, in the unit), steps (40), thick (a sheet this thick; without it the solid goes down to z = 0) }: waves, shells, terrain',
  mesh: '{ points: [[x, y, z], …], faces: [[i, j, k, …], …] } a closed solid of flat faces',
  hull: '[nodes]: the tight skin round them',
  union: '[nodes]', subtract: '[base, taken away, …]', intersect: '[nodes]',
  repeat: '{ of: node, count, step: [x, y, z] } or { of, count, around: "z", angle: 360, radius }, or { of, grid: [nx, ny, nz], step: [x, y, z] } (middle at the origin)',
  mirror: '{ of: node, across: "x" | "y" | "z", keep: true }',
  use: '"name" of one of the recipe\'s defs',
});
export const PROFILES = Object.freeze({
  rect: '[w, h], round', circle: 'radius, or { r or d }', ngon: '{ sides, r } or { sides, across (flat to flat) }', slot: '[length, width]',
  polygon: '[[x, y], …], round', path: 'SVG path text (M L H V A Q C Z)', gear: '{ teeth, module, pressure (20) }', star: '{ points, r, inner }',
});
const MODS = new Set(['move', 'rotate', 'scale', 'center', 'name', 'round', 'soft', 'corner']);
const PMODS = new Set(['move', 'rotate', 'holes', 'offset', 'round']);

export function readRecipe(input) {
  if (!input || typeof input !== 'object') bad('', 'a recipe is an object');
  const unit = input.unit || input.units || 'mm';
  if (!UNIT[unit]) bad('unit', 'mm, cm or m');
  const k = UNIT[unit], params = {}, L = SHAPE_LIMITS;
  for (const [n, v] of Object.entries(input.params || {})) {
    if (!/^[a-zA-Z_]\w{0,40}$/.test(n) || Object.hasOwn(FN, n)) bad('params', `"${n}" cannot be a name`);
    try { params[n] = typeof v === 'number' ? v : evaluate(v, params); } catch (e) { bad(`params.${n}`, e.message); }
    if (!Number.isFinite(params[n])) bad(`params.${n}`, 'not a number');
  }
  let count = 0;
  const raw = (v, at) => {
    let n = v;
    if (typeof v === 'string') { try { n = evaluate(v, params); } catch (e) { bad(at, e.message); } }
    if (typeof n !== 'number' || !Number.isFinite(n)) bad(at, `a number is needed, not ${JSON.stringify(v)?.slice(0, 60)}`);
    return n;
  };
  const len = (v, at) => { const n = raw(v, at) * k; if (Math.abs(n) > L.size) bad(at, 'too large'); return n; };
  const pos = (v, at) => { const n = len(v, at); if (!(n > 0)) bad(at, `must be more than 0 (it is ${n / k})`); return n; };
  const list = (v, at, n, f) => { if (!Array.isArray(v) || v.length !== n) bad(at, `[${n} numbers]`); return v.map((x, i) => f(x, `${at}[${i}]`)); };
  const whole = (v, at, lo, hi) => { const n = Math.round(raw(v, at)); if (n < lo || n > hi) bad(at, `${lo} to ${hi}`); return n; };
  const radius = (o, at, r = 'r', d = 'd') => (o[r] !== undefined ? pos(o[r], `${at}.${r}`) : o[d] !== undefined ? pos(o[d], `${at}.${d}`) / 2 : bad(at, `${r} or ${d} is needed`));
  const only = (o, keys, at) => { for (const x of Object.keys(o)) if (!keys.includes(x)) bad(at, `"${x}" is not known here (it takes: ${keys.join(', ')})`); };

  function profile(p, at) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) bad(at, `a profile is an object with one of: ${Object.keys(PROFILES).join(', ')}`);
    if (++count > L.nodes) bad(at, 'too many shapes');
    const kinds = Object.keys(p).filter((x) => Object.hasOwn(PROFILES, x));
    if (kinds.length !== 1) bad(at, `one of ${Object.keys(PROFILES).join(', ')} is needed${kinds.length ? `, not ${kinds.join(' and ')}` : ` (it has ${Object.keys(p).join(', ') || 'nothing'})`}`);
    const kind = kinds[0], v = p[kind], a = `${at}.${kind}`;
    only(p, [kind, ...PMODS], at);
    const round = p.round !== undefined ? Math.max(0, len(p.round, `${at}.round`)) : 0;
    let loop;
    if (kind === 'rect') { const [w, h] = list(v, a, 2, pos); loop = rounded([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], Math.min(round, Math.min(w, h) / 2 * 0.999999)); }
    else if (kind === 'circle') loop = [{ circle: v !== null && typeof v === 'object' ? radius(v, a) : pos(v, a), c: [0, 0] }];
    else if (kind === 'ngon') {
      const n = whole(v?.sides, `${a}.sides`, 3, 200), r = v.across !== undefined ? pos(v.across, `${a}.across`) / 2 / Math.cos(Math.PI / n) : radius(v, a);
      loop = rounded(Array.from({ length: n }, (_, i) => [r * Math.cos((i + 0.5) / n * TAU), r * Math.sin((i + 0.5) / n * TAU)]), round);
    } else if (kind === 'slot') {
      const [l, w] = list(v, a, 2, pos);
      if (!(l > w)) bad(a, 'the length must be more than the width');
      const x = (l - w) / 2, r = w / 2;
      loop = [{ a: [-x, -r], b: [x, -r] }, { a: [x, -r], b: [x, r], c: [x, 0], r, mid: [x + r, 0], ccw: true }, { a: [x, r], b: [-x, r] }, { a: [-x, r], b: [-x, -r], c: [-x, 0], r, mid: [-x - r, 0], ccw: true }];
    } else if (kind === 'star') {
      const n = whole(v?.points, `${a}.points`, 2, 200), r = pos(v.r, `${a}.r`), q = pos(v.inner, `${a}.inner`);
      loop = rounded(Array.from({ length: n * 2 }, (_, i) => { const s = i % 2 ? q : r, t = i / n * Math.PI; return [s * Math.cos(t), s * Math.sin(t)]; }), round);
    } else if (kind === 'polygon') {
      if (!Array.isArray(v) || v.length < 3 || v.length > L.points) bad(a, `3 to ${L.points} points [x, y]`);
      loop = rounded(v.map((q, i) => list(q, `${a}[${i}]`, 2, len)), round);
    } else if (kind === 'gear') loop = polyline(gearPoints(whole(v?.teeth, `${a}.teeth`, 6, 400), pos(v.module, `${a}.module`), v.pressure !== undefined ? raw(v.pressure, `${a}.pressure`) : 20));
    else { try { loop = pathLoop(String(v), k); } catch (e) { bad(a, e.message); } }
    if (areaOf(loop) < 0) loop = reversed(loop);
    const holes = p.holes === undefined ? [] : Array.isArray(p.holes) ? p.holes.flatMap((h, i) => { const q = profile(h, `${at}.holes[${i}]`); return [q.loop, ...q.holes]; }) : bad(`${at}.holes`, 'a list of profiles');
    const turn = p.rotate !== undefined ? raw(p.rotate, `${at}.rotate`) * RAD : 0, move = p.move !== undefined ? list(p.move, `${at}.move`, 2, len) : [0, 0];
    const put = (l) => (turn || move[0] || move[1] ? moved(l, turn, move) : l);
    return { loop: put(loop), holes: holes.map(put), offset: p.offset !== undefined ? len(p.offset, `${at}.offset`) : 0 };
  }

  const defs = input.defs && typeof input.defs === 'object' ? input.defs : {};
  function node(n, at, depth, using) {
    if (depth > L.depth) bad(at, 'too deep');
    if (++count > L.nodes) bad(at, `more than ${L.nodes} shapes`);
    if (!n || typeof n !== 'object' || Array.isArray(n)) bad(at, `a shape is an object with one of: ${Object.keys(SHAPES).join(', ')}`);
    const kinds = Object.keys(n).filter((x) => Object.hasOwn(SHAPES, x));
    if (kinds.length !== 1) bad(at, `one of ${Object.keys(SHAPES).join(', ')} is needed${kinds.length ? `, not ${kinds.join(' and ')} together` : ` (it has ${Object.keys(n).join(', ') || 'nothing'})`}`);
    const kind = kinds[0], v = n[kind], a = `${at}.${kind}`;
    only(n, [kind, ...MODS], at);
    const obj = () => (v && typeof v === 'object' && !Array.isArray(v) ? v : bad(a, SHAPES[kind]));
    const kids = (x, p) => (Array.isArray(x) && x.length ? x.map((c, i) => node(c, `${p}[${i}]`, depth + 1, using)) : bad(p, 'a list of shapes'));
    const out = { kind, at };
    if (kind === 'box') {
      out.size = list(v, a, 3, pos); out.corner = n.corner === true;
      const least = Math.min(...out.size) / 2;
      if (n.round !== undefined) out.round = Math.min(Math.max(0, len(n.round, `${at}.round`)), Math.min(out.size[0], out.size[1]) / 2 * 0.999999);
      if (n.soft !== undefined) out.soft = Math.min(Math.max(0, len(n.soft, `${at}.soft`)), least * 0.999999);
    } else if (kind === 'cylinder') {
      const o = obj(); only(o, ['r', 'd', 'h', 'r2', 'd2', 'sides'], a);
      out.r = radius(o, a); out.h = pos(o.h, `${a}.h`);
      const top = o.r2 !== undefined ? len(o.r2, `${a}.r2`) : o.d2 !== undefined ? len(o.d2, `${a}.d2`) / 2 : out.r;
      if (top < 0) bad(a, 'r2 is below 0');
      out.r2 = top;
      if (o.sides !== undefined) out.sides = whole(o.sides, `${a}.sides`, 3, 400);
    } else if (kind === 'tube') {
      const o = obj(); only(o, ['r', 'd', 'wall', 'h'], a);
      out.r = radius(o, a); out.h = pos(o.h, `${a}.h`); out.wall = pos(o.wall, `${a}.wall`);
      if (out.wall >= out.r) bad(`${a}.wall`, 'thicker than the radius');
    } else if (kind === 'sphere') out.r = v !== null && typeof v === 'object' ? radius(v, a) : pos(v, a);
    else if (kind === 'torus') { const o = obj(); out.R = pos(o.R, `${a}.R`); out.r = pos(o.r, `${a}.r`); if (out.r >= out.R) bad(a, 'r must be less than R'); }
    else if (kind === 'extrude') {
      const o = obj(); only(o, ['profile', 'h', 'twist', 'top', 'taper'], a);
      out.profile = profile(o.profile, `${a}.profile`); out.h = pos(o.h, `${a}.h`);
      out.twist = o.twist !== undefined ? raw(o.twist, `${a}.twist`) : 0; out.top = o.top !== undefined ? Math.max(0, raw(o.top, `${a}.top`)) : 1; out.taper = o.taper !== undefined ? raw(o.taper, `${a}.taper`) : 0;
      if (Math.abs(out.taper) >= 80) bad(`${a}.taper`, 'less than 80 degrees');
    } else if (kind === 'revolve') {
      const o = obj(); only(o, ['profile', 'angle'], a);
      out.profile = profile(o.profile, `${a}.profile`); out.angle = o.angle !== undefined ? raw(o.angle, `${a}.angle`) : 360;
      if (!(out.angle > 0 && out.angle <= 360)) bad(`${a}.angle`, '0 to 360');
      if (flatten(out.profile.loop, 1).some((q) => q[0] < -1e-6)) bad(a, 'the profile must lie on x ≥ 0 (x is the distance from the axis)');
    } else if (kind === 'loft') {
      const o = obj(); only(o, ['sections'], a);
      if (!Array.isArray(o.sections) || o.sections.length < 2 || o.sections.length > 400) bad(`${a}.sections`, '2 to 400 of { profile, z }');
      out.sections = o.sections.map((s, i) => ({ profile: profile(s?.profile, `${a}.sections[${i}].profile`), z: len(s.z, `${a}.sections[${i}].z`) })).sort((p, q) => p.z - q.z);
      if (out.sections.some((s, i) => i && s.z - out.sections[i - 1].z < 1e-6)) bad(`${a}.sections`, 'two sections at one height');
    } else if (kind === 'sweep') {
      const o = obj(); only(o, ['profile', 'path', 'closed'], a);
      if (!Array.isArray(o.path) || o.path.length < 2 || o.path.length > L.points) bad(`${a}.path`, '2 points or more [x, y, z]');
      out.profile = profile(o.profile, `${a}.profile`); out.path = o.path.map((q, i) => list(q, `${a}.path[${i}]`, 3, len)); out.closed = o.closed === true;
    } else if (kind === 'thread') {
      const o = obj(); only(o, ['d', 'r', 'pitch', 'h', 'depth'], a);
      out.r = radius(o, a); out.pitch = pos(o.pitch, `${a}.pitch`); out.h = pos(o.h, `${a}.h`); out.depth = o.depth !== undefined ? pos(o.depth, `${a}.depth`) : out.pitch * 0.6134;
      if (out.depth >= out.r) bad(a, 'the thread is deeper than the radius'); if (out.h / out.pitch > 400) bad(a, 'more than 400 turns');
    } else if (kind === 'surface') {
      const o = obj(); only(o, ['size', 'z', 'steps', 'thick'], a);
      const [w, d] = list(o.size, `${a}.size`, 2, pos), n = o.steps !== undefined ? (Array.isArray(o.steps) ? list(o.steps, `${a}.steps`, 2, (x, p) => whole(x, p, 1, 200)) : Array(2).fill(whole(o.steps, `${a}.steps`, 1, 200))) : [40, 40];
      let f; try { f = compile(o.z); } catch (e) { bad(`${a}.z`, e.message); }
      const at2 = { ...params, x: 0, y: 0 };
      out.n = n; out.thick = o.thick !== undefined ? pos(o.thick, `${a}.thick`) : 0; out.points = [];
      for (let j = 0; j <= n[1]; j++) for (let i = 0; i <= n[0]; i++) {
        const x = w * (i / n[0] - 0.5), y = d * (j / n[1] - 0.5); at2.x = x / k; at2.y = y / k;
        let z; try { z = f(at2) * k; } catch (e) { bad(`${a}.z`, e.message); }
        if (!Number.isFinite(z) || Math.abs(z) > L.size) bad(`${a}.z`, `no height at x = ${at2.x}, y = ${at2.y}`);
        if (!out.thick && z <= 1e-6) bad(`${a}.z`, `the height must stay above 0 (at x = ${at2.x}, y = ${at2.y} it is ${z / k}): add to it, or give thick`);
        out.points.push([x, y, z]);
      }
    } else if (kind === 'mesh') {
      const o = obj(); only(o, ['points', 'faces'], a);
      if (!Array.isArray(o.points) || o.points.length < 4 || o.points.length > 20000) bad(`${a}.points`, '4 to 20000 of [x, y, z]');
      if (!Array.isArray(o.faces) || o.faces.length < 4 || o.faces.length > 40000) bad(`${a}.faces`, '4 to 40000 lists of point numbers');
      out.points = o.points.map((q, i) => list(q, `${a}.points[${i}]`, 3, len));
      out.faces = o.faces.map((q, i) => (Array.isArray(q) && q.length >= 3 && q.length < 400 ? q.map((x) => whole(x, `${a}.faces[${i}]`, 0, out.points.length - 1)) : bad(`${a}.faces[${i}]`, '3 point numbers or more')));
    } else if (kind === 'hull' || kind === 'union' || kind === 'intersect' || kind === 'subtract') { out.kids = kids(v, a); if (kind === 'subtract' && out.kids.length < 2) bad(a, 'the base and what is taken away'); }
    else if (kind === 'repeat') {
      const o = obj(); only(o, ['of', 'count', 'step', 'around', 'angle', 'radius', 'grid'], a);
      out.of = node(o.of, `${a}.of`, depth + 1, using); out.places = [];
      if (o.grid !== undefined) {
        const g = list(o.grid.length === 2 ? [...o.grid, 1] : o.grid, `${a}.grid`, 3, (x, p) => whole(x, p, 1, L.repeat)), st = list(o.step?.length === 2 ? [...o.step, 0] : o.step, `${a}.step`, 3, len);
        if (g[0] * g[1] * g[2] > L.repeat) bad(a, `at most ${L.repeat}`);
        for (let z = 0; z < g[2]; z++) for (let y = 0; y < g[1]; y++) for (let x = 0; x < g[0]; x++) out.places.push({ move: [(x - (g[0] - 1) / 2) * st[0], (y - (g[1] - 1) / 2) * st[1], z * st[2]] });
      } else {
        const c = whole(o.count, `${a}.count`, 1, L.repeat);
        if (o.around !== undefined) {
          const ax = 'xyz'.indexOf(o.around), full = o.angle !== undefined ? raw(o.angle, `${a}.angle`) : 360, r = o.radius !== undefined ? len(o.radius, `${a}.radius`) : 0;
          if (ax < 0 || o.around.length !== 1) bad(`${a}.around`, 'x, y or z');
          const by = Math.abs(Math.abs(full) - 360) < 1e-9 ? full / c : c > 1 ? full / (c - 1) : 0;
          for (let i = 0; i < c; i++) out.places.push({ first: r ? [[0, r, 0], [r, 0, 0], [r, 0, 0]][ax] : null, turn: [0, 1, 2].map((j) => (j === ax ? by * i : 0)) });
        } else { const st = list(o.step, `${a}.step`, 3, len); for (let i = 0; i < c; i++) out.places.push({ move: st.map((x) => x * i) }); }
      }
      count += out.places.length;
      if (count > L.nodes) bad(at, `more than ${L.nodes} shapes`);
    } else if (kind === 'mirror') {
      const o = obj(); only(o, ['of', 'across', 'keep'], a);
      out.of = node(o.of, `${a}.of`, depth + 1, using); out.across = 'xyz'.indexOf(o.across || 'x'); out.keep = o.keep !== false;
      if (out.across < 0) bad(`${a}.across`, 'x, y or z');
    } else if (kind === 'use') {
      if (!Object.hasOwn(defs, v)) bad(a, `no def "${v}" (there are: ${Object.keys(defs).join(', ') || 'none'})`);
      if (using.includes(v)) bad(a, `"${v}" uses itself`);
      out.kind = 'union'; out.kids = [node(defs[v], `defs.${v}`, depth + 1, [...using, v])];
    }
    if (n.center === true && !['sphere', 'torus'].includes(kind)) out.center = true;
    if (n.scale !== undefined) { out.scale = Array.isArray(n.scale) ? list(n.scale, `${at}.scale`, 3, raw) : Array(3).fill(raw(n.scale, `${at}.scale`)); if (out.scale.some((x) => !(x > 0))) bad(`${at}.scale`, 'more than 0 (mirror turns a shape over)'); }
    if (n.rotate !== undefined) out.rotate = list(typeof n.rotate === 'number' ? [0, 0, n.rotate] : n.rotate, `${at}.rotate`, 3, raw);
    if (n.move !== undefined) out.move = list(n.move, `${at}.move`, 3, len);
    return out;
  }

  const given = Array.isArray(input.parts) ? input.parts : input.shape ? [{ name: input.name, material: input.material, shape: input.shape }] : null;
  if (!given?.length) bad('', 'parts: [{ name, material, shape }] is needed');
  if (given.length > 200) bad('parts', 'at most 200');
  const parts = given.map((p, i) => ({ name: String(p?.name || input.name || `Part ${i + 1}`).slice(0, 80), material: p?.material ?? p?.color ?? input.material ?? null, node: node(p?.shape, `parts[${i}].shape`, 0, []) }));
  return { name: String(input.name || parts[0].name).slice(0, 80), unit, params, parts };
}

// ---- loops: [{ a, b }] lines, { a, b, c, r, mid, ccw } arcs, or one { circle, c } ----
const polyline = (pts) => pts.map((p, i) => ({ a: p, b: pts[(i + 1) % pts.length] })).filter((s) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) > 1e-7);
/** A polygon with its corners rounded by true arcs (as far as its sides allow). */
function rounded(pts, r) {
  if (!(r > 1e-7)) return polyline(pts);
  const n = pts.length, out = [], cuts = pts.map((p, i) => {
    const q = pts[(i + n - 1) % n], s = pts[(i + 1) % n], u = [q[0] - p[0], q[1] - p[1]], v = [s[0] - p[0], s[1] - p[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
    const c = (u[0] * v[0] + u[1] * v[1]) / (lu * lv), half = Math.acos(Math.min(1, Math.max(-1, c))) / 2;
    if (!(lu > 1e-7 && lv > 1e-7) || half > Math.PI / 2 - 1e-4 || half < 1e-3) return { a: p, b: p };
    const cut = Math.min(r / Math.tan(half), lu / 2 * 0.999999, lv / 2 * 0.999999), R = cut * Math.tan(half), a = [p[0] + u[0] / lu * cut, p[1] + u[1] / lu * cut], b = [p[0] + v[0] / lv * cut, p[1] + v[1] / lv * cut];
    const m = [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv], lm = Math.hypot(...m), far = R / Math.sin(half), ctr = [p[0] + m[0] / lm * far, p[1] + m[1] / lm * far];
    return { a, b, c: ctr, r: R, mid: [ctr[0] - m[0] / lm * R, ctr[1] - m[1] / lm * R], ccw: u[0] * v[1] - u[1] * v[0] < 0 };
  });
  cuts.forEach((k, i) => { const nx = cuts[(i + 1) % n]; if (k.r) out.push(k); if (Math.hypot(nx.a[0] - k.b[0], nx.a[1] - k.b[1]) > 1e-7) out.push({ a: k.b, b: nx.a }); });
  return out;
}
const reversed = (loop) => (loop[0].circle ? loop : loop.slice().reverse().map((s) => ({ ...s, a: s.b, b: s.a, ...(s.r ? { ccw: !s.ccw } : {}) })));
function moved(loop, t, m) {
  const c = Math.cos(t), s = Math.sin(t), f = (p) => [p[0] * c - p[1] * s + m[0], p[0] * s + p[1] * c + m[1]];
  return loop.map((x) => (x.circle ? { circle: x.circle, c: f(x.c) } : { ...x, a: f(x.a), b: f(x.b), ...(x.r ? { c: f(x.c), mid: f(x.mid) } : {}) }));
}
/** Straight pieces of a whole circle that stay within a tenth of a millimetre of it (finer for small ones). */
const around = (r) => Math.min(256, Math.max(24, Math.ceil(TAU / Math.acos(1 - Math.min(0.4, Math.min(0.1, r * 0.004) / Math.max(r, 1e-6))) / 4) * 4));
export function flatten(loop, fine = 1) {
  if (loop[0].circle) { const { circle: r, c } = loop[0], n = around(r) * fine; return Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos(i / n * TAU), c[1] + r * Math.sin(i / n * TAU)]); }
  const out = [];
  for (const s of loop) {
    out.push(s.a);
    if (!s.r) continue;
    const t0 = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]); let d = Math.atan2(s.b[1] - s.c[1], s.b[0] - s.c[0]) - t0;
    if (s.ccw) while (d <= 1e-9) d += TAU; else while (d >= -1e-9) d -= TAU;
    const n = Math.max(1, Math.ceil(Math.abs(d) / TAU * around(s.r) * fine));
    for (let i = 1; i < n; i++) out.push([s.c[0] + s.r * Math.cos(t0 + d * i / n), s.c[1] + s.r * Math.sin(t0 + d * i / n)]);
  }
  return out;
}
const areaOf = (loop) => { const p = flatten(loop); let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };

/** An involute spur gear's outline, its teeth trimmed of what a rack would undercut. */
export function gearPoints(z, m, pressure = 20) {
  const a = pressure * RAD, r = (z * m) / 2, base = r * Math.cos(a), top = r + m, foot = Math.max(r - 1.25 * m, m * 0.5), inv = (x) => Math.tan(x) - x;
  const half = Math.PI / (2 * z) + inv(a), from = Math.max(base, foot), flank = [];   // half: a tooth's half angle at the base circle
  for (let i = 0; i <= 8; i++) { const q = from + (top - from) * (i / 8), t = half - inv(Math.acos(Math.min(1, base / q))); if (t > 0) flank.push([q, t]); }
  const out = [];
  for (let k = 0; k < z; k++) {
    const mid = (k / z) * TAU, at = (q, t) => out.push([q * Math.cos(mid + t), q * Math.sin(mid + t)]);
    if (foot < from) at(foot, -half);
    for (const [q, t] of flank) at(q, -t);
    for (const [q, t] of flank.slice().reverse()) at(q, t);
    if (foot < from) at(foot, half);
  }
  return out;
}

/** One closed outline of an SVG path. y goes up, as in the profile's plane. */
export function pathLoop(d, k = 1) {
  const T = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
  if (T.length > 20000) throw new Error('the path is too long');
  let i = 0, cmd = '', p = [0, 0], start = null, ctl = null;
  const segs = [], num = () => { const n = Number(T[i++]); if (!Number.isFinite(n)) throw new Error('a number is missing in the path'); return n * k; }, rel = () => cmd === cmd.toLowerCase();
  const pt = () => { const x = num(), y = num(); return rel() ? [p[0] + x, p[1] + y] : [x, y]; };
  const line = (q) => { if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-7) segs.push({ a: p, b: q }); p = q; };
  const curve = (f, n = 24) => { for (let j = 1; j <= n; j++) line(f(j / n)); };
  while (i < T.length) {
    if (/[a-zA-Z]/.test(T[i])) cmd = T[i++]; else if (!cmd) throw new Error('a path starts with M');
    const c = cmd.toUpperCase();
    if (c === 'M') { if (start && segs.length) throw new Error('one closed outline only (give holes as holes)'); p = pt(); start = p; cmd = rel() ? 'l' : 'L'; }
    else if (c === 'L') line(pt());
    else if (c === 'H') { const x = num(); line([rel() ? p[0] + x : x, p[1]]); }
    else if (c === 'V') { const y = num(); line([p[0], rel() ? p[1] + y : y]); }
    else if (c === 'Q') { const a = p, b = pt(), e = pt(); curve((t) => [0, 1].map((j) => (1 - t) ** 2 * a[j] + 2 * t * (1 - t) * b[j] + t * t * e[j])); ctl = b; }
    else if (c === 'C') { const a = p, b = pt(), g = pt(), e = pt(); curve((t) => [0, 1].map((j) => (1 - t) ** 3 * a[j] + 3 * t * (1 - t) ** 2 * b[j] + 3 * t * t * (1 - t) * g[j] + t ** 3 * e[j])); ctl = g; }
    else if (c === 'A') {
      let rx = Math.abs(num()), ry = Math.abs(num()); const turn = num() / k * RAD, big = Math.round(num() / k), ccw = Math.round(num() / k), e = pt(), a = p;
      if (rx < 1e-9 || ry < 1e-9) { line(e); continue; }
      const co = Math.cos(turn), si = Math.sin(turn), dx = (a[0] - e[0]) / 2, dy = (a[1] - e[1]) / 2, x1 = co * dx + si * dy, y1 = -si * dx + co * dy;
      const over = (x1 / rx) ** 2 + (y1 / ry) ** 2; if (over > 1) { rx *= Math.sqrt(over); ry *= Math.sqrt(over); }
      const q = Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1) / (rx * rx * y1 * y1 + ry * ry * x1 * x1))) * (big === ccw ? -1 : 1);
      const cx = q * rx * y1 / ry, cy = -q * ry * x1 / rx, o = [co * cx - si * cy + (a[0] + e[0]) / 2, si * cx + co * cy + (a[1] + e[1]) / 2];
      const t0 = Math.atan2((y1 - cy) / ry, (x1 - cx) / rx); let dt = Math.atan2((-y1 - cy) / ry, (-x1 - cx) / rx) - t0;
      if (ccw) while (dt <= 1e-9) dt += TAU; else while (dt >= -1e-9) dt -= TAU;
      const at = (t) => [o[0] + rx * Math.cos(t) * co - ry * Math.sin(t) * si, o[1] + rx * Math.cos(t) * si + ry * Math.sin(t) * co];
      if (Math.abs(rx - ry) < 1e-9 * rx) { segs.push({ a, b: e, c: o, r: rx, mid: at(t0 + dt / 2), ccw: dt > 0 }); p = e; } else { curve((t) => at(t0 + dt * t), 48); p = e; }
    } else if (c === 'Z') { if (start) line(start); cmd = ''; }
    else throw new Error(`"${cmd}" is not known (M L H V A Q C Z)`);
  }
  if (start) line(start);
  if (segs.length < 2) throw new Error('the path encloses nothing');
  return segs;
}

// ---- the mesh kernel ----
const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };

export function meshShape(M, input) {
  const recipe = readRecipe(input), born = [], own = (x) => { born.push(x); return x; };
  const solid = (positions, tri, at, turned = false) => {
    const mesh = new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(positions), triVerts: Uint32Array.from(tri) });
    mesh.merge();
    let m; try { m = own(new M.Manifold(mesh)); } catch (e) { bad(at, `this shape does not close (${e?.message || 'it crosses itself'})`); }
    if (m.status() !== 'NoError' || m.isEmpty()) bad(at, 'this shape does not close: it crosses itself');
    if (m.volume() < 0) { if (turned) bad(at, 'this shape is inside out'); const T = Array.from(tri); for (let i = 0; i < T.length; i += 3) [T[i + 1], T[i + 2]] = [T[i + 2], T[i + 1]]; return solid(positions, T, at, true); }
    return m;
  };
  const cross = (p, fine = 1) => {
    let c = own(new M.CrossSection([flatten(p.loop, fine)], 'Positive'));
    if (p.holes.length) c = own(c.subtract(own(new M.CrossSection(p.holes.map((h) => flatten(h, fine)), 'NonZero'))));
    if (p.offset) c = own(c.offset(p.offset, 'Round', 2, 64));
    return c;
  };
  const rings = (p, n) => {   // the outline as n points at equal steps, from where it meets +x
    const c = p.offset || p.holes.length ? cross({ ...p, holes: [] }).toPolygons()[0] : flatten(p.loop, 2), pts = c.map((q) => [q[0], q[1]]), L = [0];
    for (let i = 0; i < pts.length; i++) { const q = pts[(i + 1) % pts.length]; L.push(L[i] + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1])); }
    const at = (s) => { s = ((s % L.at(-1)) + L.at(-1)) % L.at(-1); let i = 0; while (i + 1 < pts.length && L[i + 1] < s) i++; const q = pts[(i + 1) % pts.length], t = (s - L[i]) / Math.max(1e-12, L[i + 1] - L[i]); return [pts[i][0] + (q[0] - pts[i][0]) * t, pts[i][1] + (q[1] - pts[i][1]) * t]; };
    let mx = 0, my = 0; for (const q of pts) { mx += q[0] / pts.length; my += q[1] / pts.length; }
    let s0 = 0, best = Infinity; for (let i = 0; i < 720; i++) { const s = i / 720 * L.at(-1), q = at(s), d = Math.abs(Math.atan2(q[1] - my, q[0] - mx)); if (d < best) { best = d; s0 = s; } }
    return Array.from({ length: n }, (_, i) => at(s0 + i / n * L.at(-1)));
  };
  /** Rings of the same number of points, joined; its ends closed flat, or joined to each other. */
  const skin = (loops, at, closed = false) => {
    const n = loops[0].length, P = [], T = [];
    for (const l of loops) for (const p of l) P.push(...p);
    const k = loops.length, id = (r, i) => (r % k) * n + (i % n);
    for (let r = 0; r < (closed ? k : k - 1); r++) for (let i = 0; i < n; i++) T.push(id(r, i), id(r, i + 1), id(r + 1, i + 1), id(r, i), id(r + 1, i + 1), id(r + 1, i));
    if (!closed) for (const [r, up] of [[0, false], [k - 1, true]]) {
      for (const [a, b, c] of flatTris(loops[r])) T.push(...(up ? [id(r, a), id(r, b), id(r, c)] : [id(r, a), id(r, c), id(r, b)]));
    }
    const m = solid(P, T, at);
    return m.simplify ? own(m.simplify(1e-3)) : m;   // the points along a straight side go: no slivers in the flat ends
  };
  /** A flat outline's triangles, turning the way it does. */
  const flatTris = (l) => {
    const o = l[0], nrm = V.unit(l.reduce((s, p, i) => { const c = V.cross(V.sub(p, o), V.sub(l[(i + 1) % l.length], o)); return [s[0] + c[0], s[1] + c[1], s[2] + c[2]]; }, [0, 0, 0]));
    const x = V.unit(V.sub(l.find((p) => Math.hypot(...V.sub(p, o)) > 1e-6) || l[1], o)), y = V.cross(nrm, x);
    return M.triangulate([l.map((p) => [V.dot(V.sub(p, o), x), V.dot(V.sub(p, o), y)])]);
  };
  const lift = (n, m, h) => (n.center ? own(m.translate([0, 0, -h / 2])) : m);

  function make(n) {
    let m;
    const at = n.at;
    switch (n.kind) {
      case 'box': {
        const [w, d, h] = n.size;
        if (n.soft > 1e-6) {
          const s = n.soft, ball = own(M.Manifold.sphere(s, Math.max(16, around(s)))), pts = [];
          for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [0, 1]) pts.push(own(ball.translate([x * (w / 2 - s), y * (d / 2 - s), z ? h - s : s])));
          m = own(M.Manifold.hull(pts));
        } else if (n.round > 1e-6) m = own(cross({ loop: rounded([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], n.round), holes: [], offset: 0 }).extrude(h));
        else m = own(own(M.Manifold.cube([w, d, h])).translate([-w / 2, -d / 2, 0]));
        if (n.corner) m = own(m.translate([w / 2, d / 2, 0]));
        m = lift(n, m, h);
        break;
      }
      case 'cylinder': m = lift(n, own(M.Manifold.cylinder(n.h, n.r, n.r2, n.sides || around(Math.max(n.r, n.r2)))), n.h); break;
      case 'tube': { const s = around(n.r); m = lift(n, own(own(M.Manifold.cylinder(n.h, n.r, n.r, s)).subtract(own(own(M.Manifold.cylinder(n.h + 2, n.r - n.wall, n.r - n.wall, s)).translate([0, 0, -1])))), n.h); break; }
      case 'sphere': m = own(M.Manifold.sphere(n.r, around(n.r))); break;
      case 'torus': m = own(cross({ loop: [{ circle: n.r, c: [n.R, 0] }], holes: [], offset: 0 }).revolve(around(n.R + n.r))); break;
      case 'extrude': {
        const c = cross(n.profile);
        if (c.isEmpty()) bad(at, 'the profile is empty');
        if (n.taper) {
          const o = own(c.offset(-n.h * Math.tan(n.taper * RAD), 'Miter', 4, 64));
          if (o.isEmpty() || c.toPolygons().length !== 1) bad(at, 'the taper closes the shape before its top, or it has holes');
          const N = 256; m = skin([[c, 0], [o, n.h]].map(([q, z]) => rings({ loop: polyline(q.toPolygons()[0]), holes: [], offset: 0 }, N).map((p) => [...p, z])), at);
        } else m = own(c.extrude(n.h, n.twist ? Math.min(800, Math.ceil(Math.abs(n.twist) / 6)) : n.top !== 1 ? 1 : 0, n.twist, [n.top, n.top]));
        m = lift(n, m, n.h);
        break;
      }
      case 'revolve': { const c = cross(n.profile), b = c.bounds(); m = own(c.revolve(around(Math.max(1e-3, b.max[0])), n.angle)); if (n.center) m = own(m.translate([0, 0, -(b.min[1] + b.max[1]) / 2])); break; }
      case 'loft': {
        const N = Math.min(400, Math.max(240, ...n.sections.map((s) => flatten(s.profile.loop).length)));   // fine enough for the rounds of a corner
        m = skin(n.sections.map((s) => rings(s.profile, N).map((p) => [...p, s.z])), at);
        break;
      }
      case 'sweep': m = sweep(n); break;
      case 'thread': {   // one tooth round the core, turned as it rises: a real helix with 60° flanks
        const N = 48, core = n.r - n.depth, pts = Array.from({ length: N }, (_, i) => { const t = i / N, u = Math.abs(t * 2 - 1), q = core + n.depth * Math.min(1, Math.max(0, (u - 0.125) / 0.75)); return [q * Math.cos(t * TAU), q * Math.sin(t * TAU)]; });
        m = lift(n, own(own(new M.CrossSection([pts], 'Positive')).extrude(n.h, Math.ceil(n.h / n.pitch * 24), 360 * n.h / n.pitch)), n.h);
        break;
      }
      case 'surface': {   // its top, its underside and the four sides
        const [nx, ny] = n.n, R = nx + 1, top = n.points, P = [], T = [], N = top.length, id = (i, j) => j * R + i;
        for (const p of top) P.push(...p); for (const p of top) P.push(p[0], p[1], n.thick ? p[2] - n.thick : 0);
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1); T.push(a, b, c, a, c, d, N + a, N + c, N + b, N + a, N + d, N + c); }
        const side = (a, b) => T.push(a, N + a, N + b, a, N + b, b);
        for (let i = 0; i < nx; i++) { side(id(i, 0), id(i + 1, 0)); side(id(i + 1, ny), id(i, ny)); }
        for (let j = 0; j < ny; j++) { side(id(nx, j), id(nx, j + 1)); side(id(0, j + 1), id(0, j)); }
        m = solid(P, T, at);
        break;
      }
      case 'mesh': {
        const T = []; for (const f of n.faces) for (const [a, b, c] of f.length === 3 ? [[0, 1, 2]] : flatTris(f.map((i) => n.points[i]))) T.push(f[a], f[b], f[c]);
        m = solid(n.points.flat(), T, at);
        break;
      }
      case 'hull': m = own(M.Manifold.hull(n.kids.map(make))); break;
      case 'union': m = n.kids.length > 1 ? own(M.Manifold.union(n.kids.map(make))) : make(n.kids[0]); break;
      case 'intersect': m = own(M.Manifold.intersection(n.kids.map(make))); break;
      case 'subtract': m = own(M.Manifold.difference(n.kids.map(make))); break;
      case 'repeat': { const one = make(n.of); m = own(M.Manifold.union(n.places.map((p) => { let q = one; if (p.first) q = own(q.translate(p.first)); if (p.turn) q = own(q.rotate(p.turn)); return p.move ? own(q.translate(p.move)) : q; }))); break; }
      case 'mirror': { const one = make(n.of), other = own(one.mirror([0, 1, 2].map((i) => (i === n.across ? 1 : 0)))); m = n.keep ? own(M.Manifold.union([one, other])) : other; break; }
      default: bad(at, `"${n.kind}"`);
    }
    if (n.center && ['loft', 'hull', 'union', 'subtract', 'intersect', 'repeat', 'mirror', 'sweep', 'surface', 'mesh'].includes(n.kind)) { const b = m.boundingBox(); m = own(m.translate([0, 0, -(b.min[2] + b.max[2]) / 2])); }
    if (m.isEmpty()) bad(at, `nothing is left of this ${n.kind}`);
    if (m.numTri() > SHAPE_LIMITS.triangles) bad(at, 'too fine: more triangles than Dravo keeps');
    if (n.scale) m = own(m.scale(n.scale));
    if (n.rotate) m = own(m.rotate(n.rotate));
    if (n.move) m = own(m.translate(n.move));
    return m;
  }
  function sweep(n) {
    const P = n.path, k = P.length, N = Math.min(200, Math.max(24, flatten(n.profile.loop).length)), ring = rings(n.profile, N), dir = (a, b) => V.unit(V.sub(b, a));
    const tan = P.map((p, i) => { const a = n.closed ? P[(i + k - 1) % k] : P[Math.max(0, i - 1)], b = n.closed ? P[(i + 1) % k] : P[Math.min(k - 1, i + 1)]; const u = i || n.closed ? dir(a, p) : dir(p, b), v = i < k - 1 || n.closed ? dir(p, b) : u; return V.unit([u[0] + v[0], u[1] + v[1], u[2] + v[2]]); });
    let x = V.unit(V.cross(Math.abs(tan[0][2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], tan[0]));
    const loops = P.map((p, i) => {
      const t = tan[i]; const d = V.dot(x, t); x = V.unit([x[0] - t[0] * d, x[1] - t[1] * d, x[2] - t[2] * d]);   // carried along without turning
      const y = V.cross(t, x), prev = n.closed || i ? dir(P[(i + k - 1) % k], p) : t, wide = 1 / Math.max(0.35, Math.abs(V.dot(prev, t)));   // a bend is mitred
      const bend = V.sub(prev, [t[0] * V.dot(prev, t), t[1] * V.dot(prev, t), t[2] * V.dot(prev, t)]), lb = Math.hypot(...bend), e = lb > 1e-6 ? [bend[0] / lb, bend[1] / lb, bend[2] / lb] : null;
      return ring.map(([a, b]) => { const o = [a * x[0] + b * y[0], a * x[1] + b * y[1], a * x[2] + b * y[2]], s = e ? V.dot(o, e) * (wide - 1) : 0; return [p[0] + o[0] + (e ? e[0] * s : 0), p[1] + o[1] + (e ? e[1] * s : 0), p[2] + o[2] + (e ? e[2] * s : 0)]; });
    });
    return skin(loops, n.at, n.closed);
  }

  const threaded = (n) => n.kind === 'thread' || !!(n.of && threaded(n.of)) || !!n.kids?.some(threaded);
  try {
    return recipe.parts.map((p) => {
      const m = make(p.node), mesh = m.getMesh(), T = mesh.triVerts, P = mesh.vertProperties, np = mesh.numProp, at = (i) => [P[i * np] / 1000, P[i * np + 1] / 1000, P[i * np + 2] / 1000], tris = [];
      for (let i = 0; i < T.length; i += 3) tris.push([at(T[i]), at(T[i + 1]), at(T[i + 2])]);
      const pieces = m.decompose(); pieces.forEach((x) => x.delete());
      return { name: p.name, material: p.material, tris, volume: m.volume() / 1e9, area: m.surfaceArea() / 1e6, genus: m.genus(), pieces: pieces.length, sharp: threaded(p.node) ? 59.5 : 30 };   // sharp: from how many degrees an edge is drawn (a thread's flanks are not edges, a hexagon's sides are)
    });
  } finally { for (const x of new Set(born)) { try { x.delete(); } catch { /* gone already */ } } }
}

// ---- the topology of a box with every edge round: 6 planes, 12 quarter cylinders, 8 eighths of a sphere (krn.topo, millimetres, on z = 0) ----
export function roundBoxTopo([w, d, h], r) {
  const half = [w / 2 - r, d / 2 - r, h / 2 - r], S = [-1, 1], vertices = [], edges = [], faces = [], vid = new Map(), eid = new Map();
  const centre = (s) => s.map((x, i) => x * half[i] + (i === 2 ? h / 2 : 0)), key = (s, a) => s.join() + '/' + a, axis = (a, x) => [0, 1, 2].map((i) => (i === a ? x : 0));
  for (const x of S) for (const y of S) for (const z of S) for (let a = 0; a < 3; a++) { const s = [x, y, z], c = centre(s); c[a] += s[a] * r; vid.set(key(s, a), vertices.push(c) - 1); }
  const edge = (a, b, c, t) => { eid.set(a + '>' + b, edges.length + 1); eid.set(b + '>' + a, -(edges.length + 1)); edges.push({ c, t, v: [a, b] }); };
  const loop = (ids, out) => {   // counter-clockwise about the outward normal
    const o = vertices[ids[0]], n = ids.reduce((q, v, i) => { const c = V.cross(V.sub(vertices[v], o), V.sub(vertices[ids[(i + 1) % ids.length]], o)); return [q[0] + c[0], q[1] + c[1], q[2] + c[2]]; }, [0, 0, 0]), l = V.dot(n, out) > 0 ? ids : ids.slice().reverse();
    return l.map((v, i) => eid.get(v + '>' + l[(i + 1) % l.length]));
  };
  // straight edges along each axis, and the quarter circles round each corner
  for (let a = 0; a < 3; a++) for (const p of S) for (const q of S) for (const f of [(a + 1) % 3, (a + 2) % 3]) {
    const s = (x) => { const t = [0, 0, 0]; t[a] = x; t[(a + 1) % 3] = p; t[(a + 2) % 3] = q; return t; }, A = vid.get(key(s(-1), f)), B = vid.get(key(s(1), f));
    edge(A, B, { kind: 'line', p: vertices[A], d: axis(a, 1) }, [0, 2 * half[a]]);
  }
  for (const x of S) for (const y of S) for (const z of S) for (let a = 0; a < 3; a++) {
    const s = [x, y, z], b = (a + 1) % 3;
    edge(vid.get(key(s, a)), vid.get(key(s, b)), { kind: 'circle', c: centre(s), x: axis(a, s[a]), y: axis(b, s[b]), a: r, b: r }, [0, Math.PI / 2]);
  }
  for (let a = 0; a < 3; a++) for (const x of S) {
    const b = (a + 1) % 3, c = (a + 2) % 3, at = (p, q) => { const t = [0, 0, 0]; t[a] = x; t[b] = p; t[c] = q; return vid.get(key(t, a)); }, ids = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
    faces.push({ s: { kind: 'plane', o: vertices[ids[0]], x: axis(b, 1), y: axis(c, 1), n: axis(a, 1) }, out: x, loops: [loop(ids, axis(a, x))] });
  }
  for (let a = 0; a < 3; a++) for (const p of S) for (const q of S) {   // its seam lies on the side that is not there
    const b = (a + 1) % 3, c = (a + 2) % 3, at = (x) => { const t = [0, 0, 0]; t[a] = x; t[b] = p; t[c] = q; return t; }, lo = at(-1), hi = at(1), out = V.unit([0, 1, 2].map((i) => (i === b ? p : i === c ? q : 0))), X = out.map((v) => -v), Z = axis(a, 1);
    faces.push({ s: { kind: 'cylinder', o: centre(lo), x: X, y: V.cross(Z, X), z: Z, r }, out: 1, loops: [loop([vid.get(key(lo, b)), vid.get(key(hi, b)), vid.get(key(hi, c)), vid.get(key(lo, c))], out)] });
  }
  for (const x of S) for (const y of S) for (const z of S) {
    const s = [x, y, z], out = V.unit(s), X = out.map((v) => -v), Z = V.unit([s[0], -s[1], 0]);
    faces.push({ s: { kind: 'sphere', o: centre(s), x: X, y: V.cross(Z, X), z: Z, r }, out: 1, loops: [loop([0, 1, 2].map((a) => vid.get(key(s, a))), out)] });
  }
  return { v: 1, vertices, edges, faces };
}

// ---- the exact kernel: true planes, cylinders, cones, spheres and tori for a STEP file ----
export function exactShape(engine, input, { now = () => Date.now() } = {}) {
  const recipe = readRecipe(input), L = SHAPE_LIMITS, t0 = now(), opts = { require: 'surface', measure: false };
  let steps = 0, serial = 0;
  const notes = [];
  const step = () => { if (++steps > L.exactSteps) inexact('too many steps for the exact kernel'); if (now() - t0 > L.exactMs) inexact('the exact kernel took too long'); };
  const run = (f) => { step(); try { return f().solid; } catch (e) { if (e instanceof ShapeError) throw e; inexact(`the exact kernel cannot make this (${e?.vars?.cause || e?.vars?.why || e?.message || e})`); } };
  const segs = (loop, hole) => (loop[0].circle ? [{ type: 'circle', c: loop[0].c, r: loop[0].circle }] : (hole ? reversed(loop) : loop).map((s) => (s.r ? { type: 'arc', a: s.a, b: s.b, c: s.c, r: s.r, mid: s.mid } : { type: 'line', a: s.a, b: s.b })));
  const many = (loop) => loop.length > 120 && inexact('a free outline has no exact form');
  const prism = (p, h, taper = 0) => {
    if (p.offset) inexact('an offset profile has no exact form'); many(p.loop);
    return run(() => engine.feature('extrude', null, { frame: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0] }, loops: [segs(p.loop), ...p.holes.map((q) => segs(q, true))], distance: h, taper: taper * RAD, name: `e${++serial}` }, opts));
  };
  const matrix = (rows) => rows.flat();
  const go = (s, m) => run(() => engine.transform(s, m, { ...opts, suffix: `~${++serial}` }));
  const slide = (s, v) => (v.some((x) => x) ? go(s, matrix([[1, 0, 0, v[0]], [0, 1, 0, v[1]], [0, 0, 1, v[2]], [0, 0, 0, 1]])) : s);
  const turn = (s, r) => {
    const [a, b, c] = r.map((x) => x * RAD), cs = Math.cos, sn = Math.sin, clean = (x) => (Math.abs(x - Math.round(x)) < 1e-15 ? Math.round(x) : x);
    const X = [[1, 0, 0], [0, cs(a), -sn(a)], [0, sn(a), cs(a)]], Y = [[cs(b), 0, sn(b)], [0, 1, 0], [-sn(b), 0, cs(b)]], Z = [[cs(c), -sn(c), 0], [sn(c), cs(c), 0], [0, 0, 1]];
    const mul = (p, q) => p.map((row) => [0, 1, 2].map((j) => clean(row[0] * q[0][j] + row[1] * q[1][j] + row[2] * q[2][j]))), R = mul(Z, mul(Y, X));
    return r.some((x) => x) ? go(s, matrix([...R.map((row) => [...row, 0]), [0, 0, 0, 1]])) : s;
  };
  const join = (list, op) => list.reduce((a, b) => run(() => engine.boolean(a, b, op, { require: 'surface', display: false })));

  let away = false;   // inside what is taken away
  function make(n) {
    let s, h = 0;
    if (n.scale && !(n.scale[0] === 1 && n.scale[1] === 1 && n.scale[2] === 1)) inexact('a scaled shape has no exact form');
    switch (n.kind) {
      case 'box': {
        const [w, d] = n.size; h = n.size[2];
        s = n.soft > 1e-6 ? run(() => engine.importSolid({ format: 'krn-solid', v: 1, name: `b${++serial}`, 'krn.topo': roundBoxTopo(n.size, Math.min(n.soft, Math.min(...n.size) / 2 * 0.999)) }, opts)) : n.round > 1e-6 ? prism({ loop: rounded([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], n.round), holes: [], offset: 0 }, h) : run(() => engine.primitive('box', { corner: [-w / 2, -d / 2, 0], size: n.size, name: `b${++serial}` }, opts));
        if (n.corner) s = slide(s, [w / 2, d / 2, 0]);
        break;
      }
      case 'cylinder': h = n.h;
        if (n.sides) s = n.r === n.r2 ? prism({ loop: polyline(Array.from({ length: n.sides }, (_, i) => [n.r * Math.cos(i / n.sides * TAU), n.r * Math.sin(i / n.sides * TAU)])), holes: [], offset: 0 }, h) : inexact('a pyramid from a cylinder');
        else s = run(() => (n.r === n.r2 ? engine.primitive('cylinder', { radius: n.r, height: h, name: `c${++serial}` }, opts) : engine.primitive('cone', { radius: n.r, radius2: n.r2, height: h, name: `k${++serial}` }, opts)));
        break;
      case 'tube': h = n.h; s = prism({ loop: [{ circle: n.r, c: [0, 0] }], holes: [[{ circle: n.r - n.wall, c: [0, 0] }]], offset: 0 }, h); break;
      case 'sphere': s = run(() => engine.primitive('sphere', { radius: n.r, name: `s${++serial}` }, opts)); break;
      case 'torus': s = run(() => engine.primitive('torus', { major: n.R, minor: n.r, name: `t${++serial}` }, opts)); break;
      case 'extrude': if (n.twist || n.top !== 1) inexact('a twisted or narrowing extrusion'); h = n.h; s = prism(n.profile, h, n.taper); break;
      case 'revolve': {
        if (n.profile.offset || n.profile.loop[0].circle || n.profile.holes.length) inexact('this turned profile'); many(n.profile.loop);
        const line = (q) => [q[0], 0, q[1]];
        s = run(() => engine.feature('revolve', null, { base: [0, 0, 0], axis: [0, 0, 1], angle: n.angle * RAD, profile: n.profile.loop.map((g) => (g.r ? arc3(g) : { kind: 'line', a: line(g.a), b: line(g.b) })), name: `r${++serial}` }, opts));
        break;
      }
      case 'thread': {   // as CAD drawings keep it: the plain bolt at its outer size, the plain hole at the size it is drilled
        h = n.h;
        const r = away ? n.r - n.depth : n.r;
        s = run(() => engine.primitive('cylinder', { radius: r, height: h, name: `c${++serial}` }, opts));
        notes.push(`the thread ${2 * n.r} x ${n.pitch} mm is a plain ${away ? 'hole' : 'cylinder'} of ${Math.round(2 * r * 1000) / 1000} mm: cut it as a thread`);
        break;
      }
      case 'union': s = join(n.kids.map(make), 'union'); break;
      case 'intersect': s = join(n.kids.map(make), 'intersect'); break;
      case 'subtract': { const first = make(n.kids[0]); away = !away; try { s = join([first, ...n.kids.slice(1).map(make)], 'subtract'); } finally { away = !away; } break; }
      case 'repeat': { if (n.places.length > 40) inexact('too many repeats'); s = join(n.places.map((p) => { let q = make(n.of); if (p.first) q = slide(q, p.first); if (p.turn) q = turn(q, p.turn); return p.move ? slide(q, p.move) : q; }), 'union'); break; }
      case 'mirror': { const other = go(make(n.of), matrix([0, 1, 2].map((i) => [0, 1, 2, 3].map((j) => (i === j ? (i === n.across ? -1 : 1) : 0))).concat([[0, 0, 0, 1]]))); s = n.keep ? join([make(n.of), other], 'union') : other; break; }
      default: inexact(`a ${n.kind} has no exact form`);
    }
    if (n.center) { if (!h) inexact('a centred group'); s = slide(s, [0, 0, -h / 2]); }
    if (n.rotate) s = turn(s, n.rotate);
    if (n.move) s = slide(s, n.move);
    return s;
  }
  // an arc of a turned profile, in the plane y = 0 (x out, z up)
  const arc3 = (g) => {
    let t0 = Math.atan2(g.a[1] - g.c[1], g.a[0] - g.c[0]), t1 = Math.atan2(g.b[1] - g.c[1], g.b[0] - g.c[0]);
    if (g.ccw) { while (t1 <= t0 + 1e-12) t1 += TAU; return { kind: 'arc', c: [g.c[0], 0, g.c[1]], x: [1, 0, 0], y: [0, 0, 1], r: g.r, t0, t1 }; }
    t0 = -t0; t1 = -t1; while (t1 <= t0 + 1e-12) t1 += TAU;
    return { kind: 'arc', c: [g.c[0], 0, g.c[1]], x: [1, 0, 0], y: [0, 0, -1], r: g.r, t0, t1 };
  };
  const solids = recipe.parts.map((p) => ({ name: p.name, solid: make(p.node) }));
  return { exact: true, name: recipe.name, solids, steps, notes: [...new Set(notes)] };
}
