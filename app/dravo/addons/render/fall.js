/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Snow and rain that fall, over the live view and over the traced picture alike: a sheet of its own (WebGL2) above both. Each
 * flake or drop is worked out from its number and the time alone, so a video's frames follow one another at any speed.
 *
 *   createFall(host, before)  → { canvas, set({ kind, amount, colour }), model(positions), ground({ x0, y0, size, n, data }),
 *                                run(camera) · rest() · stamp(canvas, cam, t) · dispose() }
 *
 * kind: 'snow' | 'rain' | null. The model hides what falls behind it (model: its triangles, not the glass); nothing falls under a
 * roof (ground: how high the uppermost thing is over each point). Metres, Z up. camera() → { eye, target, up, fov }.
 */
import * as THREE from 'three';

/** Boxes of it round the camera: how wide each is (m), how many at most, how large. The near one is what is seen falling, the far one a veil. */
const LAYERS = {
  snow: [{ box: 7, most: 5200, size: 0.0032 }, { box: 22, most: 12000, size: 0.0045 }, { box: 64, most: 15000, size: 0.008 }],
  rain: [{ box: 6, most: 1500, size: 0.0008 }, { box: 20, most: 6500, size: 0.0011 }, { box: 60, most: 12000, size: 0.0022 }],
};
const SPLASHES = 1500, TAIL = { snow: 1 / 60, rain: 1 / 55 };

const VS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 uCam; uniform vec3 uEye, uMid; uniform vec2 uView; uniform float uT, uBox, uSize, uTail, uFocal, uFloor; uniform int uKind, uSeed;
uniform sampler2D uTop; uniform vec3 uTopAt;
out vec2 vUv; out float vA; flat out int vKind; flat out vec3 vH;
uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 rnd(int a, int b) { return vec3(pcg(uvec3(uint(a), uint(b), uint(uSeed)))) / 4294967295.0; }
float top(vec2 p) { vec2 q = (p - uTopAt.xy) / uTopAt.z; return q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ? uFloor : texture(uTop, q).r; }
void main() {
  vec2 c = vec2(gl_VertexID == 1 || gl_VertexID == 2 || gl_VertexID == 4 ? 1.0 : -1.0, gl_VertexID == 2 || gl_VertexID == 4 || gl_VertexID == 5 ? 1.0 : -1.0);
  vUv = c; vKind = uKind; vA = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec3 h = rnd(gl_InstanceID, 1), g = rnd(gl_InstanceID, 2), p, v; vH = h;
  if (uKind == 2) {   // where a drop meets the ground or a roof
    float per = 0.22 + 0.12 * h.x, at = uT / per + h.y, f = fract(at); vec3 q = rnd(gl_InstanceID, 3 + int(floor(at))); vH = vec3(q.z, f, h.z);
    p = vec3(uMid.xy + (q.xy - 0.5) * uBox, 0.0); p.z = top(p.xy) + 0.012;
    vec4 o = uCam * vec4(p, 1.0); if (o.w < 0.4) return;
    float r = (0.018 + 0.03 * f) * (0.7 + 0.6 * h.z); vec2 px = vec2(r, r * 1.1) * uFocal / o.w; if (px.x < 0.8) return;
    gl_Position = o; gl_Position.xy += vec2(c.x, c.y + 0.9) * px / uView * 2.0 * o.w; gl_Position.z -= 0.0004 * o.w; vA = (1.0 - f) * smoothstep(0.8, 2.0, px.x) * (1.0 - smoothstep(uBox * 0.35, uBox * 0.5, distance(p.xy, uMid.xy)));
    return;
  }
  if (uKind == 0) {
    float s = 0.75 + 0.75 * g.x, w = 1.1 + 1.3 * g.y; vec2 a = vec2(h.x, g.z) * 6.283;
    v = vec3(0.55 + 0.35 * sin(uT * 0.31 + h.y * 2.0), 0.22, -s);
    p = h * uBox + vec3(0.55 * uT - 1.129 * cos(uT * 0.31 + h.y * 2.0), 0.22 * uT, -s * uT) + (0.05 + 0.13 * g.z) * vec3(sin(w * uT + a.x), cos(w * 0.83 * uT + a.y), 0.35 * sin(w * 1.7 * uT + a.x));
  } else { float s = 7.2 + 2.2 * g.x; v = vec3(1.15, 0.4, -s); p = h * uBox + v * uT; }
  vec3 q = mod(p - uMid + uBox * 0.5, uBox) - uBox * 0.5; p = q + uMid;
  if (p.z < top(p.xy)) return;
  vec4 a = uCam * vec4(p, 1.0), b = uCam * vec4(p - v * uTail, 1.0);
  if (a.w < 0.3 || b.w < 0.3) return;
  float edge = 1.0 - smoothstep(0.36, 0.5, max(max(abs(q.x), abs(q.y)), abs(q.z)) / uBox), r = uSize * (0.6 + 0.9 * g.y) * uFocal / a.w, blur = uKind == 0 ? 0.0016 * uFocal * max(0.0, 1.0 / a.w - 0.28) : 0.0, wide = max(r + blur, uKind == 0 ? 0.62 : 0.75);
  vec2 A = a.xy / a.w * uView * 0.5, B = b.xy / b.w * uView * 0.5, d = B - A; float l = length(d); vec2 n = l > 0.01 ? d / l : vec2(0.0, 1.0), m = vec2(-n.y, n.x);
  vec2 s = mix(A, B, c.y * 0.5 + 0.5) + n * c.y * wide + m * c.x * wide;
  gl_Position = vec4(s / uView * 2.0 * a.w, a.z, a.w);
  float seen = min(1.0, (r * r) / (wide * wide) * (uKind == 0 ? 1.0 : wide / max(r, 0.05)));
  vA = edge * seen * smoothstep(0.3, 0.9, a.w) * (uKind == 0 ? min(1.0, 2.0 * wide / (2.0 * wide + l) + 0.25) : 1.0);
}`;
const FS = `#version 300 es
precision highp float;
uniform vec3 uColour; uniform float uStrong; in vec2 vUv; in float vA; flat in int vKind; flat in vec3 vH; out vec4 o;
void main() {
  float a;
  if (vKind == 0) a = 1.0 - smoothstep(0.25, 1.0, length(vUv));
  else if (vKind == 1) a = (1.0 - vUv.x * vUv.x) * (1.0 - vUv.y * vUv.y);
  else { a = 0.0; for (int i = 0; i < 5; i++) { float k = float(i) / 4.0 * 2.0 - 1.0 + (vH.x - 0.5) * 0.3, t = vH.y; vec2 q = vec2(k * (0.25 + 0.65 * t), -0.85 + (2.6 - 1.2 * abs(k)) * t * (1.0 - t) * 2.2); a += 1.0 - smoothstep(0.05, 0.17, length(vUv - q)); } a = min(a, 1.0); }
  a *= vA * uStrong; if (a < 0.004) discard; o = vec4(uColour * a, a);
}`;
const VD = '#version 300 es\nin vec3 p; uniform mat4 uCam; void main() { gl_Position = uCam * vec4(p, 1.0); }', FD = '#version 300 es\nprecision mediump float; out vec4 o; void main() { o = vec4(0.0); }';

export function createFall(host, before) {
  const canvas = Object.assign(document.createElement('canvas'), { className: 'dv-rn-fall' });
  canvas.hidden = true;
  host.insertBefore(canvas, before || null);
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' }), still = matchMedia('(prefers-reduced-motion: reduce)');
  const none = { canvas, set() {}, model() {}, ground() {}, run() {}, rest() {}, stamp() {}, dispose() { canvas.remove(); } };
  if (!gl) return none;
  let dead = false, P = null, D = null, top = null, mesh = null, count = 0, ground = null, floor = 0, S = { kind: null, amount: 0, colour: [1, 1, 1] }, raf = 0, last = 0, camera = null;
  const cam3 = new THREE.PerspectiveCamera(), M = new THREE.Matrix4();
  const program = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const q = gl.createShader(t); gl.shaderSource(q, s); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS) && !gl.isContextLost()) console.warn('Dravo fall:', gl.getShaderInfoLog(q)); gl.attachShader(p, q); }
    gl.bindAttribLocation(p, 0, 'p');
    gl.linkProgram(p);
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  };
  function make() {
    P = program(VS, FS); D = program(VD, FD);
    top = gl.createTexture(); mesh = { v: gl.createVertexArray(), b: gl.createBuffer(), empty: gl.createVertexArray() };
    gl.bindVertexArray(mesh.v); gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, top);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (ground) sendGround();
    if (kept) sendModel();
  }
  let kept = null;
  const sendModel = () => { gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b); gl.bufferData(gl.ARRAY_BUFFER, kept, gl.STATIC_DRAW); count = kept.length / 3; };
  const sendGround = () => { gl.bindTexture(gl.TEXTURE_2D, top); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, ground.n, ground.n, 0, gl.RED, gl.FLOAT, ground.data); };
  make();
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; });
  canvas.addEventListener('webglcontextrestored', () => { dead = false; make(); });

  function draw(w, h, c, t, tail) {
    if (dead) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const list = LAYERS[S.kind];
    if (!list || S.amount <= 0) return;
    Object.assign(cam3, { fov: c.fov || 42, aspect: w / h, near: 0.05, far: 600 });
    cam3.position.set(...c.eye); cam3.up.set(...(c.up || [0, 0, 1])); cam3.lookAt(...c.target);
    cam3.updateProjectionMatrix(); cam3.updateMatrixWorld(true);
    M.multiplyMatrices(cam3.projectionMatrix, cam3.matrixWorldInverse);
    const look = new THREE.Vector3(...c.target).sub(cam3.position).normalize(), focal = h / 2 / Math.tan((cam3.fov * Math.PI) / 360);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    if (count) { gl.colorMask(false, false, false, false); gl.useProgram(D.p); gl.uniformMatrix4fv(D.u.uCam, false, M.elements); gl.bindVertexArray(mesh.v); gl.drawArrays(gl.TRIANGLES, 0, count); gl.colorMask(true, true, true, true); }
    gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(P.p); gl.bindVertexArray(mesh.empty); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, top);
    const { u } = P, one = (box, size, kind, n, seed, strong) => {
      gl.uniform3f(u.uMid, c.eye[0] + look.x * box * 0.46, c.eye[1] + look.y * box * 0.46, c.eye[2] + look.z * box * 0.46);
      gl.uniform1f(u.uBox, box); gl.uniform1f(u.uSize, size); gl.uniform1i(u.uKind, kind); gl.uniform1i(u.uSeed, seed); gl.uniform1f(u.uStrong, strong);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.round(n));
    };
    gl.uniformMatrix4fv(u.uCam, false, M.elements); gl.uniform3f(u.uEye, ...c.eye); gl.uniform2f(u.uView, w, h); gl.uniform1f(u.uT, t); gl.uniform1f(u.uTail, tail); gl.uniform1f(u.uFocal, focal); gl.uniform1f(u.uFloor, floor);
    gl.uniform1i(u.uTop, 0); gl.uniform3f(u.uTopAt, ground?.x0 ?? 1e9, ground?.y0 ?? 1e9, ground?.size ?? 1); gl.uniform3f(u.uColour, ...S.colour);
    const rain = S.kind === 'rain', k = S.amount;
    list.forEach((l, i) => one(l.box, l.size * (rain ? 1 : 0.8 + 0.4 * k), rain ? 1 : 0, l.most * k, 11 + i, rain ? 0.5 : 0.92));
    if (rain && ground) one(18, 1, 2, SPLASHES * k, 31, 0.6);
    gl.bindVertexArray(null);
  }
  const clock = () => (still.matches ? 20 : performance.now() / 1000);
  function tick(now) {
    raf = 0;
    if (!camera || dead) return;
    raf = requestAnimationFrame(tick);
    if (now - last < 15) return;   // sixty times a second is enough, whatever the screen
    last = now;
    const b = canvas.parentElement.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 1.5), k = Math.min(dpr, Math.sqrt(2.6e6 / Math.max(1, b.width * b.height)));
    if (b.width < 2 || b.height < 2) return;
    draw(Math.round(b.width * k), Math.round(b.height * k), camera(), clock(), TAIL[S.kind] || 0);
  }
  const falls = () => !!LAYERS[S.kind] && S.amount > 0;
  const api = {
    canvas,
    set(o) { S = { ...S, ...o }; canvas.hidden = !(camera && falls()); if (camera && falls() && !raf) raf = requestAnimationFrame(tick); else if (!falls()) { cancelAnimationFrame(raf); raf = 0; } },
    /** The model's triangles, one after another: [x, y, z, …]. */
    model(positions) { kept = positions?.length ? Float32Array.from(positions) : null; if (kept && !dead) sendModel(); else count = 0; },
    ground(g) { ground = g; floor = g?.floor ?? 0; if (g && !dead) sendGround(); },
    run(from) { camera = from; api.set({}); },
    rest() { camera = null; cancelAnimationFrame(raf); raf = 0; canvas.hidden = true; },
    /** What falls at the time t (s) drawn onto a finished picture. */
    stamp(on, cam, t = 20) { if (!falls() || dead) return on; draw(on.width, on.height, cam, t, TAIL[S.kind]); on.getContext('2d').drawImage(canvas, 0, 0); return on; },
    dispose() { api.rest(); kept = ground = null; gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove(); },
  };
  return api;
}
