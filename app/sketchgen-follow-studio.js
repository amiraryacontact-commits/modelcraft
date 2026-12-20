/* SketchGen — Interactive Follow-Me Profile Designer & 1-Click Face / Shift+Path Sweep
 * Flow:
 *   1. User clicks Follow Me tool -> 2D Profile Designer modal opens
 *   2. User draws a custom 2D shape (Line / Rect / Circle / Presets) & sets exact W × H -> Confirm
 *   3. Modal closes -> Active HUD pill shows profile preview:
 *      - Click ANY Face -> immediately sweeps the profile around that face's perimeter!
 *      - Shift + Click edges -> collects path edges -> Press Enter (or Sweep button) -> sweeps along path!
 */
import { addPolygon, edgeBetween, edgeChain, faceNormal, followMe } from './model.js';
import { add, cross, mul, norm, sub } from './vec.js';
import { formatLength, parseLength } from './units.js';

// Normalized presets in [0..1] × [0..1] (anchor (0,0) = bottom-left attachment point)
const PRESETS = {
  crown: {
    label: 'Crown',
    wM: 0.16,
    hM: 0.18,
    pts: [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0.82],
      [0.78, 0.72],
      [0.62, 0.50],
      [0.45, 0.25],
      [0.24, 0.14],
      [0.24, 0],
    ],
  },
  baseboard: {
    label: 'Baseboard',
    wM: 0.03,
    hM: 0.14,
    pts: [
      [0, 0],
      [0, 1],
      [0.55, 1],
      [0.75, 0.84],
      [1, 0.74],
      [1, 0],
    ],
  },
  lbeam: {
    label: 'L-Profile',
    wM: 0.15,
    hM: 0.15,
    pts: [
      [0, 0],
      [0, 1],
      [0.28, 1],
      [0.28, 0.28],
      [1, 0.28],
      [1, 0],
    ],
  },
  cove: {
    label: 'Cove',
    wM: 0.14,
    hM: 0.14,
    pts: [
      [0, 0],
      [0, 1],
      [1, 1],
      [0.82, 0.74],
      [0.58, 0.48],
      [0.32, 0.22],
      [0.14, 0],
    ],
  },
  rect: {
    label: 'Rect',
    wM: 0.12,
    hM: 0.18,
    pts: [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ],
  },
  pipe: {
    label: 'Pipe',
    wM: 0.12,
    hM: 0.12,
    pts: Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return [0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5];
    }),
  },
};

function parseLen(raw, unit) {
  const s = String(raw || '').trim();
  const parsed = parseLength(s, unit || 'm');
  if (Number.isFinite(parsed) && parsed > 1e-5) return parsed;
  const n = parseFloat(s);
  return Number.isFinite(n) && n > 1e-5 ? n : 0.15;
}

function scalePtsToMeters(normPts, widthM, heightM) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of normPts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  return normPts.map(([x, y]) => [
    ((x - minX) / spanX) * widthM,
    ((y - minY) / spanY) * heightM,
  ]);
}

function initFollowStudio() {
  const mc = window.modelcraft;
  if (!mc || !mc.tools || !mc.model || !mc.ui?.over) {
    setTimeout(initFollowStudio, 140);
    return;
  }

  const main = document.querySelector('main.mc');
  if (!main || main.querySelector('.sg-fm-hud')) return;

  // State
  let drawMode = 'line'; // 'line' | 'rect' | 'circle'
  let normPts = PRESETS.crown.pts.map((p) => p.slice());
  let widthM = PRESETS.crown.wM;
  let heightM = PRESETS.crown.hM;
  let widthText = formatLength(widthM, mc.model.units || 'mm');
  let heightText = formatLength(heightM, mc.model.units || 'mm');
  let draftPts = [];
  let activeProfile = null; // { pts2d: [[u,v],...], wLabel, hLabel }
  let targetMode = false;
  let pickedPathEdges = [];

  // ---- 1. Build 2D Profile Designer Modal ----
  const backdrop = document.createElement('div');
  backdrop.className = 'sg-fm-backdrop';
  backdrop.hidden = true;

  backdrop.innerHTML = `
    <div class="sg-fm-modal" role="dialog" aria-modal="true" aria-label="Follow-Me Profile Designer">
      <div class="sg-fm-head">
        <div class="sg-fm-head-title">
          <i class="ti ti-vector-bezier" aria-hidden="true"></i>
          <span>Follow-Me · 2D Profile</span>
        </div>
        <button type="button" class="sg-fm-close" data-fm-cancel title="Close (Esc)">
          <i class="ti ti-x" aria-hidden="true"></i>
        </button>
      </div>

      <div class="sg-fm-toolbar">
        <div class="sg-fm-seg" role="group" aria-label="Draw tool">
          <button type="button" class="is-active" data-fm-mode="line"><i class="ti ti-pencil"></i> Draw</button>
          <button type="button" data-fm-mode="rect"><i class="ti ti-square"></i> Rect</button>
          <button type="button" data-fm-mode="circle"><i class="ti ti-circle"></i> Circle</button>
        </div>
        <div class="sg-fm-presets">
          ${Object.entries(PRESETS)
            .map(([k, p]) => `<button type="button" data-fm-preset="${k}">${p.label}</button>`)
            .join('')}
        </div>
      </div>

      <div class="sg-fm-body">
        <div class="sg-fm-canvas-wrap">
          <canvas class="sg-fm-canvas" width="420" height="280"></canvas>
          <div class="sg-fm-canvas-hint">Click points to draw custom shape · Click first point to close · Orange dot = path anchor (0,0)</div>
        </div>
        <div class="sg-fm-dims">
          <label>
            <span>Width</span>
            <input type="text" data-fm-w value="${widthText}" autocomplete="off" />
          </label>
          <label>
            <span>Height</span>
            <input type="text" data-fm-h value="${heightText}" autocomplete="off" />
          </label>
          <button type="button" class="sg-fm-ghost" data-fm-undo><i class="ti ti-arrow-back-up"></i> Undo</button>
          <button type="button" class="sg-fm-ghost" data-fm-clear><i class="ti ti-trash"></i> Clear</button>
        </div>
      </div>

      <div class="sg-fm-foot">
        <span class="sg-fm-foot-note">After Confirm: click any Face (instant) or Shift+Click edges + Enter</span>
        <div class="sg-fm-foot-acts">
          <button type="button" class="sg-fm-primary" data-fm-confirm>Confirm Profile</button>
          <button type="button" class="sg-fm-ghost" data-fm-cancel>Cancel</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const canvas = backdrop.querySelector('.sg-fm-canvas');
  const ctx2d = canvas.getContext('2d');
  const inpW = backdrop.querySelector('[data-fm-w]');
  const inpH = backdrop.querySelector('[data-fm-h]');

  // ---- 2. Build Active Target-Pick Floating HUD ----
  const hud = document.createElement('div');
  hud.className = 'sg-fm-hud';
  hud.hidden = true;
  hud.innerHTML = `
    <div class="sg-fm-hud-badge">
      <svg class="sg-fm-thumb" viewBox="0 0 24 24" aria-hidden="true"><polygon points="3,21 3,3 21,3 21,21" /></svg>
      <span data-fm-hud-size>0.16m × 0.18m</span>
    </div>
    <span class="sg-fm-hud-status" data-fm-hud-status>Click any Face (instant) · or Shift+Click path edges then Enter</span>
    <div class="sg-fm-hud-acts">
      <button type="button" class="sg-fm-primary" data-fm-apply hidden>Sweep Path (Enter)</button>
      <button type="button" class="sg-fm-ghost" data-fm-edit>Edit Shape</button>
      <button type="button" class="sg-fm-ghost" data-fm-exit title="Exit (Esc)"><i class="ti ti-x"></i></button>
    </div>
  `;
  main.appendChild(hud);

  const hudSize = hud.querySelector('[data-fm-hud-size]');
  const hudStatus = hud.querySelector('[data-fm-hud-status]');
  const hudApply = hud.querySelector('[data-fm-apply]');
  const hudThumbPoly = hud.querySelector('.sg-fm-thumb polygon');

  // ---- 2D Canvas Drawing ----
  const PAD = 34;
  const toCanvas = (nx, ny) => [
    PAD + nx * (canvas.width - PAD * 2),
    canvas.height - PAD - ny * (canvas.height - PAD * 2),
  ];
  const fromCanvas = (cx, cy) => {
    const nx = (cx - PAD) / (canvas.width - PAD * 2);
    const ny = (canvas.height - PAD - cy) / (canvas.height - PAD * 2);
    // Snap to 0.05 grid
    return [
      Math.max(0, Math.min(1, Math.round(nx * 20) / 20)),
      Math.max(0, Math.min(1, Math.round(ny * 20) / 20)),
    ];
  };

  let hoverPt = null;

  function renderCanvas() {
    const dark = document.documentElement.getAttribute('data-space') === 'model';
    const w = canvas.width, h = canvas.height;
    ctx2d.clearRect(0, 0, w, h);
    ctx2d.fillStyle = dark ? '#181818' : '#FAFAFA';
    ctx2d.fillRect(0, 0, w, h);

    // Subtle 20x20 grid
    ctx2d.strokeStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    ctx2d.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const [gx] = toCanvas(i / 10, 0);
      const [, gy] = toCanvas(0, i / 10);
      ctx2d.beginPath(); ctx2d.moveTo(gx, PAD); ctx2d.lineTo(gx, h - PAD); ctx2d.stroke();
      ctx2d.beginPath(); ctx2d.moveTo(PAD, gy); ctx2d.lineTo(w - PAD, gy); ctx2d.stroke();
    }

    // Axes
    const [ox, oy] = toCanvas(0, 0);
    ctx2d.strokeStyle = dark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)';
    ctx2d.beginPath(); ctx2d.moveTo(PAD, oy); ctx2d.lineTo(w - PAD, oy); ctx2d.stroke();
    ctx2d.beginPath(); ctx2d.moveTo(ox, PAD); ctx2d.lineTo(ox, h - PAD); ctx2d.stroke();

    // Closed profile preview
    const pts = draftPts.length ? draftPts : normPts;
    if (pts.length >= 2) {
      ctx2d.beginPath();
      const [x0, y0] = toCanvas(pts[0][0], pts[0][1]);
      ctx2d.moveTo(x0, y0);
      for (let i = 1; i < pts.length; i++) {
        const [px, py] = toCanvas(pts[i][0], pts[i][1]);
        ctx2d.lineTo(px, py);
      }
      if (!draftPts.length && pts.length >= 3) {
        ctx2d.closePath();
        ctx2d.fillStyle = 'rgba(217, 119, 87, 0.22)';
        ctx2d.fill();
      }
      ctx2d.strokeStyle = '#D97757';
      ctx2d.lineWidth = 2;
      ctx2d.stroke();

      // Vertices
      for (let i = 0; i < pts.length; i++) {
        const [px, py] = toCanvas(pts[i][0], pts[i][1]);
        ctx2d.beginPath();
        ctx2d.arc(px, py, i === 0 ? 4.5 : 3, 0, Math.PI * 2);
        ctx2d.fillStyle = i === 0 ? '#10B981' : '#D97757';
        ctx2d.fill();
      }
    }

    // Live rubber-band line when drawing
    if (draftPts.length && hoverPt) {
      const last = draftPts[draftPts.length - 1];
      const [lx, ly] = toCanvas(last[0], last[1]);
      const [hx, hy] = toCanvas(hoverPt[0], hoverPt[1]);
      ctx2d.save();
      ctx2d.setLineDash([4, 4]);
      ctx2d.strokeStyle = '#D97757';
      ctx2d.lineWidth = 1.5;
      ctx2d.beginPath(); ctx2d.moveTo(lx, ly); ctx2d.lineTo(hx, hy); ctx2d.stroke();
      ctx2d.restore();
    }

    // Hover snap dot
    if (hoverPt) {
      const [hx, hy] = toCanvas(hoverPt[0], hoverPt[1]);
      ctx2d.beginPath();
      ctx2d.arc(hx, hy, 4, 0, Math.PI * 2);
      ctx2d.strokeStyle = '#D97757';
      ctx2d.lineWidth = 1.5;
      ctx2d.stroke();
    }

    // Anchor (0,0) marker
    ctx2d.beginPath();
    ctx2d.arc(ox, oy, 5, 0, Math.PI * 2);
    ctx2d.fillStyle = '#D97757';
    ctx2d.fill();
    ctx2d.strokeStyle = '#FFFFFF';
    ctx2d.lineWidth = 1.5;
    ctx2d.stroke();
  }

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    hoverPt = fromCanvas(((e.clientX - r.left) / r.width) * canvas.width, ((e.clientY - r.top) / r.height) * canvas.height);
    renderCanvas();
  });
  canvas.addEventListener('pointerleave', () => {
    hoverPt = null;
    renderCanvas();
  });
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    const pt = fromCanvas(((e.clientX - r.left) / r.width) * canvas.width, ((e.clientY - r.top) / r.height) * canvas.height);

    if (drawMode === 'rect') {
      normPts = PRESETS.rect.pts.map((p) => p.slice());
      draftPts = [];
      renderCanvas();
      return;
    }
    if (drawMode === 'circle') {
      normPts = PRESETS.pipe.pts.map((p) => p.slice());
      draftPts = [];
      renderCanvas();
      return;
    }

    // Line mode: click start point again to close!
    if (draftPts.length >= 3) {
      const d0 = Math.hypot(pt[0] - draftPts[0][0], pt[1] - draftPts[0][1]);
      if (d0 < 0.06) {
        normPts = draftPts.slice();
        draftPts = [];
        renderCanvas();
        return;
      }
    }
    draftPts.push(pt);
    renderCanvas();
  });

  // Modal controls
  backdrop.querySelectorAll('[data-fm-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      drawMode = b.dataset.fmMode;
      backdrop.querySelectorAll('[data-fm-mode]').forEach((x) => x.classList.toggle('is-active', x === b));
      if (drawMode === 'rect') { normPts = PRESETS.rect.pts.map((p) => p.slice()); draftPts = []; }
      else if (drawMode === 'circle') { normPts = PRESETS.pipe.pts.map((p) => p.slice()); draftPts = []; }
      renderCanvas();
    });
  });

  backdrop.querySelectorAll('[data-fm-preset]').forEach((b) => {
    b.addEventListener('click', () => {
      const p = PRESETS[b.dataset.fmPreset];
      if (!p) return;
      normPts = p.pts.map((pt) => pt.slice());
      draftPts = [];
      widthM = p.wM;
      heightM = p.hM;
      inpW.value = formatLength(p.wM, mc.model.units || 'mm');
      inpH.value = formatLength(p.hM, mc.model.units || 'mm');
      renderCanvas();
    });
  });

  backdrop.querySelector('[data-fm-undo]').addEventListener('click', () => {
    if (draftPts.length) draftPts.pop();
    renderCanvas();
  });
  backdrop.querySelector('[data-fm-clear]').addEventListener('click', () => {
    draftPts = [];
    normPts = [];
    renderCanvas();
  });

  function openDesigner() {
    backdrop.hidden = false;
    hud.hidden = true;
    targetMode = false;
    pickedPathEdges = [];
    inpW.value = formatLength(widthM, mc.model.units || 'mm');
    inpH.value = formatLength(heightM, mc.model.units || 'mm');
    renderCanvas();
  }

  function exitAll() {
    backdrop.hidden = true;
    hud.hidden = true;
    targetMode = false;
    pickedPathEdges = [];
    if (mc.tools.name === 'follow') mc.tools.set('select');
    mc.ui?.over?.focus({ preventScroll: true });
  }

  backdrop.querySelectorAll('[data-fm-cancel]').forEach((b) => b.addEventListener('click', exitAll));

  function updateHud() {
    if (!activeProfile) return;
    hudSize.textContent = `${activeProfile.wLabel} × ${activeProfile.hLabel}`;
    const polyStr = normPts.map(([x, y]) => `${(3 + x * 18).toFixed(1)},${(21 - y * 18).toFixed(1)}`).join(' ');
    hudThumbPoly.setAttribute('points', polyStr);
    if (pickedPathEdges.length > 0) {
      hudStatus.textContent = `Path: ${pickedPathEdges.length} edge${pickedPathEdges.length > 1 ? 's' : ''} · Shift+Click more or press Enter`;
      hudApply.hidden = false;
    } else {
      hudStatus.textContent = 'Click any Face (instant sweep) · or Shift+Click path edges then Enter';
      hudApply.hidden = true;
    }
  }

  function confirmProfile() {
    if (draftPts.length >= 3) {
      normPts = draftPts.slice();
      draftPts = [];
    }
    if (normPts.length < 3) {
      mc.print('Draw at least 3 points or choose a preset profile.');
      return;
    }
    widthText = inpW.value.trim() || '0.15m';
    heightText = inpH.value.trim() || '0.18m';
    const u = mc.model.units || 'm';
    const wm = parseLen(widthText, u);
    const hm = parseLen(heightText, u);
    activeProfile = {
      pts2d: scalePtsToMeters(normPts, wm, hm),
      wLabel: widthText,
      hLabel: heightText,
    };
    backdrop.hidden = true;
    targetMode = true;
    pickedPathEdges = [];
    hud.hidden = false;
    updateHud();
    mc.ui?.over?.focus({ preventScroll: true });
  }

  backdrop.querySelector('[data-fm-confirm]').addEventListener('click', confirmProfile);
  hud.querySelector('[data-fm-edit]').addEventListener('click', openDesigner);
  hud.querySelector('[data-fm-exit]').addEventListener('click', exitAll);

  // ---- 3. Execute 3D Perpendicular Profile Placement + Sweep ----
  function runSweep(pathEids, faceUp = null, label = 'Follow Me') {
    if (!activeProfile || !pathEids.length) return;
    const defId = mc.model.context(mc.host.path).def.id;
    try {
      mc.model.change(
        label,
        (m) => {
          const def = m.context(mc.host.path).def;
          const { verts, closed } = edgeChain(def, pathEids);
          if (verts.length < 2) throw new Error('Path needs at least one edge.');
          const p0 = def.verts.get(verts[0]);
          const p1 = def.verts.get(verts[1]);
          const t0 = norm(sub(p1, p0));

          // For a closed loop, orient profile on the miter bisector plane at p0 for seamless corner closure
          let planeN = t0;
          if (closed && verts.length >= 3) {
            const pPrev = def.verts.get(verts[verts.length - 1]);
            const tPrev = norm(sub(p0, pPrev));
            const bis = add(t0, tPrev);
            if (Math.hypot(bis[0], bis[1], bis[2]) > 0.1) planeN = norm(bis);
          }

          let upVec = faceUp ? norm(faceUp) : (Math.abs(planeN[2]) < 0.92 ? [0, 0, 1] : [1, 0, 0]);
          let uVec = norm(cross(upVec, planeN));
          if (Math.hypot(uVec[0], uVec[1], uVec[2]) < 1e-4) {
            upVec = [1, 0, 0];
            uVec = norm(cross(upVec, planeN));
          }
          const vVec = norm(cross(planeN, uVec));

          const pts3d = activeProfile.pts2d.map(([u, v]) =>
            add(add(p0, mul(uVec, u)), mul(vVec, v))
          );

          const beforeFaces = new Set(def.faces.keys());
          addPolygon(def, pts3d);
          const newFaces = [...def.faces.keys()].filter((fid) => !beforeFaces.has(fid));
          if (!newFaces.length) throw new Error('Could not build 2D profile face.');
          followMe(def, newFaces[0], pathEids);
        },
        [defId]
      );
      pickedPathEdges = [];
      mc.host.setSel([]);
      mc.host.changed();
      updateHud();
      mc.print(`Follow-Me sweep complete (${activeProfile.wLabel} × ${activeProfile.hLabel}).`);
    } catch (err) {
      mc.print(err.message || 'Follow-Me sweep failed.');
    }
  }

  hudApply.addEventListener('click', () => {
    if (pickedPathEdges.length > 0) runSweep(pickedPathEdges, null, 'Follow Me (Path)');
  });

  // ---- 4. Intercept 3D Canvas Clicks & Enter while in Target Mode ----
  mc.ui.over.addEventListener(
    'pointerdown',
    (e) => {
      if (!targetMode || e.button !== 0) return;
      const r = mc.ui.over.getBoundingClientRect();
      const ev = { x: e.clientX - r.left, y: e.clientY - r.top };
      const picked = mc.tools.pickAt(ev);
      if (!picked) return;

      const def = mc.model.context(mc.host.path).def;

      // Mode B: Shift + Click Edge -> build path chain!
      if (e.shiftKey && picked.t === 'e' && def.edges.has(picked.id)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const idx = pickedPathEdges.indexOf(picked.id);
        if (idx >= 0) pickedPathEdges.splice(idx, 1);
        else pickedPathEdges.push(picked.id);
        mc.host.setSel(pickedPathEdges.map((id) => ({ t: 'e', id })));
        mc.host.changed();
        updateHud();
        return;
      }

      // Mode A: Click a Face (without Shift) -> instant perimeter sweep!
      if (!e.shiftKey && picked.t === 'f' && def.faces.has(picked.id)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const f = def.faces.get(picked.id);
        const loop = f.loops[0];
        const loopEids = [];
        for (let i = 0; i < loop.length; i++) {
          const eid = edgeBetween(def, loop[i], loop[(i + 1) % loop.length]);
          if (eid !== null) loopEids.push(eid);
        }
        if (loopEids.length >= 3) {
          runSweep(loopEids, faceNormal(def, f), 'Follow Me (Face Perimeter)');
        }
      }
    },
    true
  );

  // window, capture: runs before every app and shell shortcut listener (they sit on document / window, bubbling)
  window.addEventListener(
    'keydown',
    (e) => {
      if (!backdrop.hidden) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); exitAll(); }
        else if (e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') {
          e.preventDefault(); e.stopImmediatePropagation(); confirmProfile();
        } else {
          // while the designer is open no key reaches the model (Delete, Ctrl+Z, tool letters…); typing in its fields still works
          e.stopPropagation();
        }
        return;
      }
      if (!targetMode) return;
      if (e.key === 'Enter' && pickedPathEdges.length > 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
        runSweep(pickedPathEdges, null, 'Follow Me (Path)');
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        exitAll();
      }
    },
    true
  );

  // ---- 5. Hook Follow Me tool activation ----
  const origSet = mc.tools.set.bind(mc.tools);
  mc.tools.set = function (name, ...rest) {
    const res = origSet(name, ...rest);
    if (name === 'follow') {
      openDesigner();
    } else if (targetMode || !backdrop.hidden) {
      backdrop.hidden = true;
      hud.hidden = true;
      targetMode = false;
      pickedPathEdges = [];
    }
    return res;
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initFollowStudio);
} else {
  initFollowStudio();
}
