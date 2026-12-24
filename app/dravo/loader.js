/* SPDX-License-Identifier: Apache-2.0 */
/**
 * loader.js — the one Dravo loader: the Dravo mark inside five gem outlines (the mark's own shape) that pulse outwards
 * (the ripple pulse of the 3DGEN preloader, now in Dravo's colour, shape and mark), shown wherever the app makes the user wait — the first
 * load, Dravo BIM building, Dravo CAD opening, an AI reply, Realistic starting. Self-contained: it brings its own styles.
 *
 *   ripple({ size })                         the animated mark alone (an element), for inline use
 *   busy(label, { scope, delay, progress })  a loader over the window (or over the element `scope`) → { label(t), progress(p), done() }
 *       waits that end within `delay` ms (default 180) never flash; two waits on the same place share one loader and the
 *       newest label shows; the loader goes once every wait on it is done.
 *   FIRST                                    the loader as the page's first words (devshell/serve.mjs puts it right after <body>): it
 *       covers the page before any of the app has run; busy() takes it over, and <html> has dv-starting until the first load is done.
 */
export const DRAVO_MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="3350 1600 4910 3500" class="dv-ld-mark" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M3453.94 2744.83l2035.73 2055.08c49.29,179.89 1343.61,541.49 1369.56,-595.4l0.04 -154.65 0.37 -1175.28 810.71 1.04c-31.23,68.49 -433.23,450.67 -538.03,556.56 -173.16,174.97 -150.33,132.39 -144.02,481.35 64.48,-35.91 1135.5,-1107.18 1170.17,-1168.71 -158.35,-178.55 -354.72,-354.96 -527.34,-529.28 -579.56,-585.35 -419.67,-520.02 -839.48,-520.04l-2262.53 -0.28c-54.31,-0.02 -469.28,442.99 -538.59,510.92 -179.78,176.2 -368.02,355.89 -536.59,538.68zm1788 -114.69c376.17,-27.11 426.83,114.69 564.41,206.28 74.07,-48.94 107.58,-110.85 222.23,-161.35 118.23,-52.09 201.58,-55.56 341.66,-44.56 -32.41,-63.85 -497.34,-527.45 -563.89,-565.94 -64.09,36.38 -532.51,503.85 -564.41,565.57zm2426.46 -10.71c-48.38,-78.49 -455.08,-467.84 -577.7,-593.33 -106.14,-108.57 -119.45,-76.61 -317.31,-76.46l-701.32 0.52 550.66 562.19c150.92,150.62 111.57,108.83 460.86,108.81 194.06,0 391.23,3.88 584.81,-1.72zm-3726.34 -0.3l696.53 2.18c184.39,-0.22 215.83,32.37 315.11,-72.47 155.55,-164.3 482.97,-462.74 586.93,-596.63l-830.26 -3.28c-139.26,-1.27 -127.09,12.78 -196.91,86.65 -105.56,111.7 -524.22,503.33 -571.41,583.54zm1991.59 1994.91c157.88,164.07 511.45,92.31 650.92,-171.78 14.4,-27.26 14.82,-64.38 20.11,-102.72 22.98,-166.48 20.07,-402.67 0.44,-609.41 0.47,-348.84 75.08,-756.06 -248.61,-841.74 -149.48,-39.59 -297.4,29.35 -364.01,133.89 -80.56,126.42 -58.96,320.31 -58.92,488.9l0.06 1102.87zm-255.24 -0.58l-2.05 -1429.88c-36.94,-374.87 -669.47,-506.83 -668.93,145.12l-2.41 431.09c-355.13,-322.63 -235.18,-215.59 -251.52,-814.26l-3.84 -69.59 -807.24 -0.71c32.76,69.2 1253.76,1277.3 1504.63,1524.44 40.34,39.74 68.64,54.96 112.6,106.14 44.18,51.42 57.15,76.4 118.74,107.65z"/></svg>';

const STYLE_ID = 'dv-loader-styles';
const CSS = `
@keyframes dv-ld-ripple { 0%, 100% { transform: scale(0.96) translateZ(0); opacity: 0.68; } 50% { transform: scale(1.32) translateZ(0); opacity: 1; } }
@keyframes dv-ld-mark { 0%, 100% { fill: var(--dv-ld-accent); transform: scale(0.94) translateZ(0); opacity: 0.86; } 50% { fill: #ffffff; transform: scale(1.12) translateZ(0); opacity: 1; } }
.dv-ld {
  --size: 120px; --duration: 1.7s; --dv-ld-accent: var(--sg-accent, #d97757);
  --dv-ld-shape: polygon(22% 12%, 78% 12%, 100% 38%, 50% 88%, 0% 38%);   /* the outline of the Dravo mark: a gem, not a hexagon */
  --dv-ld-bg: linear-gradient(0deg, rgba(50, 50, 50, 0.26) 0%, rgba(110, 110, 110, 0.28) 100%);
  --dv-ld-shadow: drop-shadow(0 10px 12px rgba(0, 0, 0, 0.44));
  position: relative; width: var(--size); height: var(--size); flex-shrink: 0; box-sizing: border-box;
}
:root:not([data-space='model']) .dv-ld { --dv-ld-bg: linear-gradient(0deg, rgba(15, 23, 42, 0.05) 0%, rgba(255, 255, 255, 0.72) 100%); --dv-ld-shadow: drop-shadow(0 8px 12px rgba(15, 23, 42, 0.16)); }
.dv-ld .dv-ld-box { position: absolute; filter: var(--dv-ld-shadow); will-change: transform, opacity; animation: dv-ld-ripple var(--duration) infinite ease-in-out; }
.dv-ld .dv-ld-box::before { content: ''; position: absolute; inset: 0; clip-path: var(--dv-ld-shape); background: var(--dv-ld-bg); backdrop-filter: blur(5px); -webkit-backdrop-filter: blur(5px); }
.dv-ld .dv-ld-box:nth-child(1) { inset: 24%; z-index: 5; animation-delay: -0.72s; }
.dv-ld .dv-ld-box:nth-child(2) { inset: 18%; z-index: 4; animation-delay: -0.54s; }
.dv-ld .dv-ld-box:nth-child(3) { inset: 12%; z-index: 3; animation-delay: -0.36s; }
.dv-ld .dv-ld-box:nth-child(4) { inset: 6%; z-index: 2; animation-delay: -0.18s; }
.dv-ld .dv-ld-box:nth-child(5) { inset: 0; z-index: 1; animation-delay: 0s; }
.dv-ld .dv-ld-box:nth-child(5)::before { opacity: 0.45; }
.dv-ld .dv-ld-logo { position: absolute; inset: 31%; z-index: 6; display: flex; align-items: center; justify-content: center; }
.dv-ld .dv-ld-mark { width: 100%; height: 100%; overflow: visible; fill: var(--dv-ld-accent); will-change: transform, opacity; animation: dv-ld-mark var(--duration) infinite ease-in-out; animation-delay: -0.72s; }
.dv-ld-overlay {
  position: fixed; inset: 0; z-index: 10000; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px;
  font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: rgba(11, 12, 15, 0.86); color: #f1f2f5;
  backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); opacity: 0; transition: opacity 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
:root:not([data-space='model']) .dv-ld-overlay { background: rgba(243, 244, 246, 0.9); color: #111827; }
.dv-ld-overlay.is-on { opacity: 1; }
.dv-ld-overlay.is-scoped { position: absolute; z-index: 60; gap: 12px; }
html .dv-ld-overlay.is-first.is-first { z-index: 2147483000; background: var(--sheet, #F6F6F5); backdrop-filter: none; -webkit-backdrop-filter: none; transition-duration: 420ms; }   /* nothing of the studio is seen through it */
html[data-space='model'] .dv-ld-overlay.is-first.is-first { background: var(--sheet, #191919); }
.dv-ld-meta { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; pointer-events: none; max-width: min(420px, 90%); }
.dv-ld-brand { font-size: 20px; font-weight: 300; letter-spacing: 0.04em; opacity: 0.85; }
.dv-ld-brand b { font-weight: 700; }
.dv-ld-label { font-size: 12px; font-weight: 500; opacity: 0.66; letter-spacing: 0.02em; min-height: 16px; }
.dv-ld-track { width: 148px; height: 2px; border-radius: 999px; background: rgba(128, 128, 128, 0.22); overflow: hidden; }
.dv-ld-track[hidden] { display: none; }
.dv-ld-bar { height: 100%; width: 0%; border-radius: 999px; background: var(--sg-accent, #d97757); transition: width 180ms ease; }
@media (prefers-reduced-motion: reduce) { .dv-ld .dv-ld-box, .dv-ld .dv-ld-mark { animation-duration: 4s; } }
`;

const BRAND = '<div class="dv-ld-brand"><b>Dravo</b> - 3dgen.studio</div>', META = '<div class="dv-ld-label"></div><div class="dv-ld-track" hidden><div class="dv-ld-bar"></div></div>';
const inner = '<div class="dv-ld-box"></div>'.repeat(5) + `<div class="dv-ld-logo">${DRAVO_MARK}</div>`;

function styles(doc = document) {
  if (!doc?.head || doc.getElementById(STYLE_ID)) return;
  const st = doc.createElement('style');
  st.id = STYLE_ID;
  st.textContent = CSS;
  doc.head.appendChild(st);
}

/** The animated mark alone. */
export function ripple({ size = 120, doc = document } = {}) {
  styles(doc);
  const el = doc.createElement('div');
  el.className = 'dv-ld';
  el.style.setProperty('--size', size + 'px');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = inner;
  return el;
}

// one loader per place (the window, or a scope element); each wait on it is a ticket
const places = new Map();
/** If the app never starts, the page is shown all the same after 25 s. */
export const FIRST = `<style id="${STYLE_ID}">${CSS}</style><div class="dv-ld-overlay is-on is-first" data-dv-first role="status" aria-live="polite"><div class="dv-ld" style="--size:132px" aria-hidden="true">${inner}</div><div class="dv-ld-meta">${BRAND}${META}</div></div><script>(function(h){h.classList.add('dv-starting');setTimeout(function(){h.classList.remove('dv-starting');var e=document.querySelector('[data-dv-first]');if(e)e.remove();},25000);})(document.documentElement)</script>`;

function mount(scope, doc) {
  styles(doc);
  const first = !scope && doc.querySelector?.('[data-dv-first]');
  if (first) { first.removeAttribute('data-dv-first'); return first; }
  const el = doc.createElement('div');
  el.className = 'dv-ld-overlay' + (scope ? ' is-scoped' : '');
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  const size = scope ? Math.max(56, Math.min(120, Math.round(Math.min(scope.clientWidth, scope.clientHeight) / 4))) : 132;
  el.appendChild(ripple({ size, doc }));
  const meta = doc.createElement('div');
  meta.className = 'dv-ld-meta';
  meta.innerHTML = (scope ? '' : BRAND) + META;
  el.appendChild(meta);
  if (scope) {
    if (getComputedStyle(scope).position === 'static') { scope.dataset.dvLdPos = '1'; scope.style.position = 'relative'; }
    scope.appendChild(el);
  } else doc.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-on'));
  return el;
}

/** A wait: the loader shows after `delay` ms unless it is done by then. */
export function busy(label = '', { scope = null, delay = 180, progress = null, doc = document } = {}) {
  const key = scope || doc;
  let place = places.get(key);
  if (!place) { place = { tickets: [], el: null, timer: 0 }; places.set(key, place); }
  const t = { label: String(label || ''), progress, done: false };
  place.tickets.push(t);
  const paint = () => {
    if (!place.el) return;
    const top = [...place.tickets].reverse().find((x) => !x.done) || t;
    place.el.querySelector('.dv-ld-label').textContent = top.label;
    const track = place.el.querySelector('.dv-ld-track');
    track.hidden = !(typeof top.progress === 'number');
    if (!track.hidden) track.firstChild.style.width = Math.max(0, Math.min(100, top.progress)) + '%';
  };
  const show = () => { if (!place.el && place.tickets.some((x) => !x.done) && (scope ? scope.isConnected : doc.body)) place.el = mount(scope, doc); paint(); };
  if (place.el) paint();
  else if (delay <= 0) show();
  else if (!place.timer) place.timer = setTimeout(() => { place.timer = 0; show(); }, delay);
  return {
    label(text) { t.label = String(text || ''); paint(); return this; },
    progress(p) { t.progress = typeof p === 'number' ? p : null; paint(); return this; },
    done() {
      if (t.done) return;
      t.done = true;
      place.tickets = place.tickets.filter((x) => !x.done);
      if (place.tickets.length) return paint();
      clearTimeout(place.timer);
      place.timer = 0;
      places.delete(key);
      const el = place.el;
      place.el = null;
      if (!el) return;
      el.classList.remove('is-on');
      setTimeout(() => {
        el.remove();
        if (scope?.dataset.dvLdPos) { scope.style.position = ''; delete scope.dataset.dvLdPos; }
      }, el.classList.contains('is-first') ? 440 : 260);
    },
  };
}

/** busy() around a promise. */
export async function during(promise, label, opts) {
  const b = busy(label, opts);
  try { return await promise; } finally { b.done(); }
}
