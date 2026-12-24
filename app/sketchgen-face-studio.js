/* SketchGen — Face Studio (Isolated 2D Face Editor + Command / AI Assistant)
 * Select any Face in a complex 3D model -> Click "Edit Face (2D Studio)" (or Shift+E) ->
 * Opens that exact face flat in 2D with real dimensions, interactive Rect/Circle tools,
 * and a natural Command/AI bar (windows, doors, arches, grids, frames in EN & AZ).
 * Clicking Confirm applies every cutout, recess, or extrusion directly in its exact 3D place!
 */
import { addPolygon, faceNormal, ngonPts, pushPull } from './model.js';
import { add, cross, dot, mul, norm, sub } from './vec.js';
import { formatLength, parseLength } from './units.js';

// Registered when this module first runs, before modelcraft.js and the shell add their own key listeners: while Face Studio
// or the Follow-Me designer is open, no key reaches them (they only stand aside for <dialog>s). stopPropagation, not
// stopImmediatePropagation, so the studios' own window listeners (Esc, Enter) still run.
window.addEventListener('keydown', (e) => {
  if (document.querySelector('.sg-fs-backdrop:not([hidden]), .sg-fm-backdrop:not([hidden])')) e.stopPropagation();
}, true);

function computeFaceFrame(def, fid) {
  const f = def.faces.get(fid);
  if (!f || !f.loops?.length) return null;
  const n = faceNormal(def, f);
  const pts3 = f.loops[0].map((v) => def.verts.get(v));
  if (pts3.length < 3) return null;

  // Choose clean horizontal U axis (world-horizontal if wall, else longest edge)
  let uVec;
  if (Math.abs(n[2]) < 0.85) {
    // Vertical/angled wall: keep U horizontal (parallel to ground XY) and V pointing up!
    uVec = norm(cross([0, 0, 1], n));
    if (Math.hypot(uVec[0], uVec[1], uVec[2]) < 1e-4) uVec = [1, 0, 0];
  } else {
    // Horizontal floor/roof: align U with longest edge or world X
    let best = sub(pts3[1], pts3[0]);
    let bestL = Math.hypot(best[0], best[1], best[2]);
    for (let i = 1; i < pts3.length; i++) {
      const e = sub(pts3[(i + 1) % pts3.length], pts3[i]);
      const l = Math.hypot(e[0], e[1], e[2]);
      if (l > bestL) { best = e; bestL = l; }
    }
    uVec = bestL > 1e-6 ? norm(best) : [1, 0, 0];
  }
  const vVec = norm(cross(n, uVec));

  // Project outer loop to 2D and normalize origin to bottom-left (minU, minV)
  const raw2 = pts3.map((p) => [dot(p, uVec), dot(p, vVec)]);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [u, v] of raw2) {
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }

  // Anchor 3D point corresponding to (u=0, v=0) on the face plane
  const pRef = pts3[0];
  const refU = dot(pRef, uVec);
  const refV = dot(pRef, vVec);
  const origin3 = add(add(pRef, mul(uVec, minU - refU)), mul(vVec, minV - refV));

  const poly2 = raw2.map(([u, v]) => [u - minU, v - minV]);
  return {
    fid,
    n,
    uVec,
    vVec,
    origin3,
    poly2,
    width: Math.max(1e-4, maxU - minU),
    height: Math.max(1e-4, maxV - minV),
  };
}

function parseLen(raw, unit, fallback) {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  const p = parseLength(s, unit || 'm');
  if (Number.isFinite(p)) return p;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : fallback;
}

function initFaceStudio() {
  const mc = window.modelcraft;
  if (!mc || !mc.tools || !mc.model || !mc.host) {
    setTimeout(initFaceStudio, 150);
    return;
  }

  const main = document.querySelector('main.mc');
  if (!main || main.querySelector('.sg-face-trigger')) return;

  // ---- 1. Floating "Edit Face (2D Studio)" Quick Trigger Pill (visible when 1 Face is selected) ----
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'sg-face-trigger';
  trigger.hidden = true;
  trigger.title = 'Open isolated 2D Face Studio (Shift+E)';
  trigger.innerHTML = `<i class="ti ti-sparkles" aria-hidden="true"></i><span>Edit Face (2D Studio)</span><kbd>Shift+E</kbd>`;
  main.appendChild(trigger);

  // ---- 2. Build Face Studio Modal ----
  const backdrop = document.createElement('div');
  backdrop.className = 'sg-fs-backdrop';
  backdrop.hidden = true;
  backdrop.innerHTML = `
    <div class="sg-fs-modal" role="dialog" aria-modal="true" aria-label="Face Studio — Isolated 2D Face Editor">
      <div class="sg-fs-head">
        <div class="sg-fs-head-left">
          <i class="ti ti-layout-board" aria-hidden="true"></i>
          <span>Face Studio · Isolated 2D Editor</span>
          <span class="sg-fs-badge" data-fs-dims>3.00 m × 2.50 m</span>
        </div>
        <button type="button" class="sg-fm-close" data-fs-cancel title="Close (Esc)">
          <i class="ti ti-x" aria-hidden="true"></i>
        </button>
      </div>

      <div class="sg-fs-ai-bar">
        <i class="ti ti-sparkles" aria-hidden="true"></i>
        <form data-fs-ai-form class="sg-fs-ai-form">
          <input
            type="text"
            data-fs-ai-input
            placeholder="Command / AI: e.g. '2 windows', 'door 0.9 2.1', 'grid 3x2', 'frame 0.15', 'arch 1.2 1.8', 'circle 0.5'..."
            autocomplete="off"
          />
          <button type="submit" class="sg-fm-primary">Run</button>
        </form>
      </div>

      <div class="sg-fs-toolbar">
        <div class="sg-fm-seg" role="group">
          <button type="button" class="is-active" data-fs-tool="rect"><i class="ti ti-square"></i> Rect</button>
          <button type="button" data-fs-tool="circle"><i class="ti ti-circle"></i> Circle</button>
        </div>
        <div class="sg-fs-depth">
          <span>Depth</span>
          <input type="text" data-fs-depth value="-150 mm" title="Negative = recess/cut, Positive = extrude out, 0 = flat split" />
        </div>
        <div class="sg-fm-presets">
          <button type="button" data-fs-quick="window">Window</button>
          <button type="button" data-fs-quick="2 windows">2 Windows</button>
          <button type="button" data-fs-quick="door">Door</button>
          <button type="button" data-fs-quick="arch">Arch</button>
          <button type="button" data-fs-quick="grid 3x2">3×2 Grid</button>
          <button type="button" data-fs-quick="frame 0.15">Frame</button>
        </div>
        <div class="sg-fs-util">
          <button type="button" class="sg-fm-ghost" data-fs-undo title="Undo last shape"><i class="ti ti-arrow-back-up"></i></button>
          <button type="button" class="sg-fm-ghost" data-fs-clear title="Clear all shapes"><i class="ti ti-trash"></i></button>
        </div>
      </div>

      <div class="sg-fs-body">
        <canvas class="sg-fs-canvas" width="640" height="360"></canvas>
        <div class="sg-fs-status" data-fs-status>Drag on the face to add openings/extrusions, or type a command above.</div>
      </div>

      <div class="sg-fm-foot">
        <span class="sg-fm-foot-note" data-fs-count>0 operations queued</span>
        <div class="sg-fm-foot-acts">
          <button type="button" class="sg-fm-primary" data-fs-apply>Confirm & Apply to 3D</button>
          <button type="button" class="sg-fm-ghost" data-fs-cancel>Cancel</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const canvas = backdrop.querySelector('.sg-fs-canvas');
  const ctx2d = canvas.getContext('2d');
  const dimsBadge = backdrop.querySelector('[data-fs-dims]');
  const aiForm = backdrop.querySelector('[data-fs-ai-form]');
  const aiInput = backdrop.querySelector('[data-fs-ai-input]');
  const depthInput = backdrop.querySelector('[data-fs-depth]');
  const statusEl = backdrop.querySelector('[data-fs-status]');
  const countEl = backdrop.querySelector('[data-fs-count]');

  let frame = null;
  let activeTool = 'rect';
  let ops = []; // { label, pts2: [[u,v],...], depth: number }
  let dragStart = null;
  let dragCur = null;

  const PAD = 38;
  function getTransform() {
    if (!frame) return { scale: 100, ox: PAD, oy: canvas.height - PAD };
    const availW = canvas.width - PAD * 2;
    const availH = canvas.height - PAD * 2;
    const scale = Math.min(availW / frame.width, availH / frame.height);
    const ox = (canvas.width - frame.width * scale) / 2;
    const oy = (canvas.height + frame.height * scale) / 2;
    return { scale, ox, oy };
  }

  const toScreen = (u, v) => {
    const { scale, ox, oy } = getTransform();
    return [ox + u * scale, oy - v * scale];
  };
  const toLocal = (sx, sy) => {
    const { scale, ox, oy } = getTransform();
    const u = Math.max(0, Math.min(frame.width, (sx - ox) / scale));
    const v = Math.max(0, Math.min(frame.height, (oy - sy) / scale));
    // Snap to 0.05m
    return [Math.round(u * 20) / 20, Math.round(v * 20) / 20];
  };

  function updateCount() {
    countEl.textContent = `${ops.length} operation${ops.length === 1 ? '' : 's'} queued`;
  }

  function render() {
    if (!frame) return;
    const dark = document.documentElement.getAttribute('data-space') === 'model';
    const w = canvas.width, h = canvas.height;
    ctx2d.clearRect(0, 0, w, h);
    ctx2d.fillStyle = dark ? '#161616' : '#F8F8F7';
    ctx2d.fillRect(0, 0, w, h);

    // Draw the isolated face polygon
    ctx2d.beginPath();
    frame.poly2.forEach(([u, v], i) => {
      const [sx, sy] = toScreen(u, v);
      if (i === 0) ctx2d.moveTo(sx, sy);
      else ctx2d.lineTo(sx, sy);
    });
    ctx2d.closePath();
    ctx2d.fillStyle = dark ? '#242424' : '#FFFFFF';
    ctx2d.fill();
    ctx2d.strokeStyle = dark ? 'rgba(255,255,255,0.28)' : 'rgba(15,15,15,0.28)';
    ctx2d.lineWidth = 1.75;
    ctx2d.stroke();

    // Draw queued 2D operations
    for (const op of ops) {
      if (op.pts2.length < 3) continue;
      ctx2d.beginPath();
      let cx = 0, cy = 0;
      op.pts2.forEach(([u, v], i) => {
        const [sx, sy] = toScreen(u, v);
        cx += sx; cy += sy;
        if (i === 0) ctx2d.moveTo(sx, sy);
        else ctx2d.lineTo(sx, sy);
      });
      ctx2d.closePath();
      const isRecess = op.depth < 0;
      const isBoss = op.depth > 0;
      ctx2d.fillStyle = isRecess
        ? 'rgba(59, 130, 246, 0.20)'
        : isBoss
        ? 'rgba(217, 119, 87, 0.24)'
        : 'rgba(16, 185, 129, 0.18)';
      ctx2d.strokeStyle = isRecess ? '#3B82F6' : isBoss ? '#D97757' : '#10B981';
      ctx2d.lineWidth = 1.8;
      ctx2d.fill();
      ctx2d.stroke();

      cx /= op.pts2.length;
      cy /= op.pts2.length;
      ctx2d.font = '500 10.5px Inter, system-ui, sans-serif';
      ctx2d.fillStyle = dark ? '#ECEBE9' : '#1C1B1A';
      ctx2d.textAlign = 'center';
      const tag = op.depth ? `${op.label} (${op.depth > 0 ? '+' : '-'}${formatLength(Math.abs(op.depth), mc.model.units || 'mm')})` : op.label;
      ctx2d.fillText(tag, cx, cy + 3);
      ctx2d.textAlign = 'start';
    }

    // Live drag preview
    if (dragStart && dragCur) {
      const [u0, v0] = dragStart;
      const [u1, v1] = dragCur;
      ctx2d.save();
      ctx2d.setLineDash([4, 4]);
      ctx2d.strokeStyle = '#D97757';
      ctx2d.fillStyle = 'rgba(217, 119, 87, 0.14)';
      ctx2d.lineWidth = 1.5;
      if (activeTool === 'rect') {
        const [x0, y0] = toScreen(Math.min(u0, u1), Math.max(v0, v1));
        const [x1, y1] = toScreen(Math.max(u0, u1), Math.min(v0, v1));
        ctx2d.fillRect(x0, y0, x1 - x0, y1 - y0);
        ctx2d.strokeRect(x0, y0, x1 - x0, y1 - y0);
      } else {
        const r = Math.hypot(u1 - u0, v1 - v0);
        const [cx, cy] = toScreen(u0, v0);
        const { scale } = getTransform();
        ctx2d.beginPath();
        ctx2d.arc(cx, cy, r * scale, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.stroke();
      }
      ctx2d.restore();
    }

    // Face outer dimension labels
    const [blX, blY] = toScreen(0, 0);
    const [brX] = toScreen(frame.width, 0);
    const [, tlY] = toScreen(0, frame.height);
    const u = mc.model.units || 'm';
    ctx2d.font = '400 10.5px Inter, system-ui, sans-serif';
    ctx2d.fillStyle = dark ? '#9A9893' : '#6B6966';
    ctx2d.textAlign = 'center';
    ctx2d.fillText(formatLength(frame.width, u), (blX + brX) / 2, blY + 18);
    ctx2d.save();
    ctx2d.translate(blX - 16, (blY + tlY) / 2);
    ctx2d.rotate(-Math.PI / 2);
    ctx2d.fillText(formatLength(frame.height, u), 0, 0);
    ctx2d.restore();
    ctx2d.textAlign = 'start';
  }

  function rectOp(u0, v0, w, h, depth, label = 'Rect') {
    return {
      label,
      depth,
      pts2: [
        [u0, v0],
        [u0 + w, v0],
        [u0 + w, v0 + h],
        [u0, v0 + h],
      ],
    };
  }

  function circleOp(cu, cv, r, depth, segs = 24, label = 'Circle') {
    return {
      label,
      depth,
      pts2: Array.from({ length: segs }, (_, i) => {
        const a = (i / segs) * Math.PI * 2;
        return [cu + Math.cos(a) * r, cv + Math.sin(a) * r];
      }),
    };
  }

  function archOp(u0, v0, w, h, depth, label = 'Arch') {
    const r = Math.min(w / 2, h * 0.48);
    const springY = v0 + h - r;
    const pts2 = [
      [u0, v0],
      [u0 + w, v0],
      [u0 + w, springY],
    ];
    const segs = 12;
    for (let i = 1; i < segs; i++) {
      const a = (i / segs) * Math.PI;
      pts2.push([u0 + w / 2 + Math.cos(a) * (w / 2), springY + Math.sin(a) * r]);
    }
    pts2.push([u0, springY]);
    return { label, depth, pts2 };
  }

  // ---- Natural Command / AI Parser (EN & AZ) ----
  function runAiCommand(raw) {
    if (!frame) return;
    const text = String(raw || '').trim().toLowerCase();
    if (!text) return;
    const u = mc.model.units || 'm';
    const defaultDepth = parseLen(depthInput.value, u, -0.15);
    const W = frame.width, H = frame.height;
    const nums = (text.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);

    if (text === 'clear' || text === 'təmizlə') {
      ops = [];
      statusEl.textContent = 'Cleared all queued operations.';
      updateCount(); render(); return;
    }
    if (text === 'undo' || text === 'geri') {
      ops.pop();
      statusEl.textContent = 'Removed last operation.';
      updateCount(); render(); return;
    }

    // Multiple windows: "2 windows", "3 pəncərə"
    const multiWin = text.match(/^(\d+)\s*(?:window|windows|pəncərə|pencere)/);
    if (multiWin) {
      const count = Math.max(1, Math.min(8, parseInt(multiWin[1], 10)));
      const marginX = W * 0.08;
      const gap = W * 0.06;
      const winW = Math.max(0.2, (W - marginX * 2 - gap * (count - 1)) / count);
      const winH = Math.min(H * 0.52, Math.max(0.4, H * 0.48));
      const sill = Math.min(H - winH - 0.15, Math.max(0.15, H * 0.30));
      for (let i = 0; i < count; i++) {
        ops.push(rectOp(marginX + i * (winW + gap), sill, winW, winH, defaultDepth, `Window ${i + 1}`));
      }
      statusEl.textContent = `Added ${count} evenly spaced windows (${winW.toFixed(2)}m × ${winH.toFixed(2)}m).`;
      updateCount(); render(); return;
    }

    // Single window
    if (text.includes('window') || text.includes('pəncərə') || text.includes('pencere')) {
      const ww = Math.min(W * 0.85, nums[0] || Math.min(1.4, W * 0.42));
      const wh = Math.min(H * 0.8, nums[1] || Math.min(1.3, H * 0.48));
      ops.push(rectOp((W - ww) / 2, (H - wh) / 2 + H * 0.04, ww, wh, defaultDepth, 'Window'));
      statusEl.textContent = `Added centered window ${ww.toFixed(2)}m × ${wh.toFixed(2)}m.`;
      updateCount(); render(); return;
    }

    // Door
    if (text.includes('door') || text.includes('qapı') || text.includes('qapi')) {
      const dw = Math.min(W * 0.8, nums[0] || Math.min(0.95, W * 0.3));
      const dh = Math.min(H * 0.92, nums[1] || Math.min(2.1, H * 0.78));
      ops.push(rectOp((W - dw) / 2, 0.02, dw, dh, defaultDepth, 'Door'));
      statusEl.textContent = `Added door ${dw.toFixed(2)}m × ${dh.toFixed(2)}m anchored at base.`;
      updateCount(); render(); return;
    }

    // Arch
    if (text.includes('arch') || text.includes('tağ') || text.includes('tag')) {
      const aw = Math.min(W * 0.8, nums[0] || Math.min(1.2, W * 0.38));
      const ah = Math.min(H * 0.85, nums[1] || Math.min(1.8, H * 0.65));
      ops.push(archOp((W - aw) / 2, (H - ah) / 2, aw, ah, defaultDepth, 'Arch'));
      statusEl.textContent = `Added arched opening ${aw.toFixed(2)}m × ${ah.toFixed(2)}m.`;
      updateCount(); render(); return;
    }

    // Grid / Panels: "grid 3x2", "panel 4x2"
    const gridM = text.match(/(?:grid|panel|şəbəkə|sebeke)\s*(\d+)\s*[x×,\s]\s*(\d+)/);
    if (gridM) {
      const cols = Math.max(1, Math.min(8, parseInt(gridM[1], 10)));
      const rows = Math.max(1, Math.min(6, parseInt(gridM[2], 10)));
      const pad = Math.min(W, H) * 0.05;
      const cw = (W - pad * (cols + 1)) / cols;
      const ch = (H - pad * (rows + 1)) / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          ops.push(rectOp(pad + c * (cw + pad), pad + r * (ch + pad), cw, ch, defaultDepth, `P${r + 1}.${c + 1}`));
        }
      }
      statusEl.textContent = `Generated ${cols}×${rows} panel grid.`;
      updateCount(); render(); return;
    }

    // Frame / Inset
    if (text.includes('frame') || text.includes('inset') || text.includes('çərçivə') || text.includes('cercive')) {
      const t = Math.min(Math.min(W, H) * 0.35, nums[0] || Math.min(0.18, Math.min(W, H) * 0.12));
      ops.push(rectOp(t, t, W - t * 2, H - t * 2, defaultDepth, 'Frame'));
      statusEl.textContent = `Added inset frame (${t.toFixed(2)}m border).`;
      updateCount(); render(); return;
    }

    // Circle / Oculus
    if (text.includes('circle') || text.includes('dairə') || text.includes('daire') || text.includes('oculus')) {
      const r = Math.min(Math.min(W, H) * 0.42, nums[0] || Math.min(0.5, Math.min(W, H) * 0.25));
      ops.push(circleOp(W / 2, H / 2, r, defaultDepth, 24, 'Circle'));
      statusEl.textContent = `Added centered circle (r=${r.toFixed(2)}m).`;
      updateCount(); render(); return;
    }

    statusEl.textContent = `Try: "window 1.2 1.4", "2 windows", "door 0.9 2.1", "arch", "grid 3x2", "frame 0.15", "circle 0.4"`;
  }

  // ---- Canvas Interactive Drawing ----
  canvas.addEventListener('pointerdown', (e) => {
    if (!frame) return;
    const r = canvas.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * canvas.width;
    const sy = ((e.clientY - r.top) / r.height) * canvas.height;
    dragStart = toLocal(sx, sy);
    dragCur = dragStart;
    render();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragStart || !frame) return;
    const r = canvas.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * canvas.width;
    const sy = ((e.clientY - r.top) / r.height) * canvas.height;
    dragCur = toLocal(sx, sy);
    render();
  });
  window.addEventListener('pointerup', () => {
    if (!dragStart || !dragCur || !frame) return;
    const [u0, v0] = dragStart;
    const [u1, v1] = dragCur;
    const depth = parseLen(depthInput.value, mc.model.units || 'm', -0.15);
    if (activeTool === 'rect') {
      const w = Math.abs(u1 - u0), h = Math.abs(v1 - v0);
      if (w > 0.04 && h > 0.04) {
        ops.push(rectOp(Math.min(u0, u1), Math.min(v0, v1), w, h, depth, `Rect ${w.toFixed(1)}×${h.toFixed(1)}`));
        statusEl.textContent = `Added rectangle ${w.toFixed(2)}m × ${h.toFixed(2)}m.`;
      }
    } else {
      const rad = Math.hypot(u1 - u0, v1 - v0);
      if (rad > 0.04) {
        ops.push(circleOp(u0, v0, rad, depth, 24, `Circle r=${rad.toFixed(2)}`));
        statusEl.textContent = `Added circle r=${rad.toFixed(2)}m.`;
      }
    }
    dragStart = null;
    dragCur = null;
    updateCount();
    render();
  });

  // ---- Apply 2D Operations Back to Exact 3D Face ----
  function applyTo3D() {
    if (!frame || !ops.length) {
      closeModal();
      return;
    }
    const defId = mc.model.context(mc.host.path).def.id;
    try {
      mc.model.change(
        `Face Studio (${ops.length} edit${ops.length > 1 ? 's' : ''})`,
        (m) => {
          const def = m.context(mc.host.path).def;
          for (const op of ops) {
            const pts3 = op.pts2.map(([u, v]) =>
              add(add(frame.origin3, mul(frame.uVec, u)), mul(frame.vVec, v))
            );
            const beforeFaces = new Set(def.faces.keys());
            addPolygon(def, pts3);
            const newFaces = [...def.faces.keys()].filter((fid) => !beforeFaces.has(fid));
            if (op.depth !== 0 && newFaces.length > 0) {
              const newFid = newFaces[0];
              const nf = def.faces.get(newFid);
              const align = nf && dot(faceNormal(def, nf), frame.n) < 0 ? -1 : 1;
              pushPull(def, newFid, op.depth * align);
            }
          }
        },
        [defId]
      );
      mc.host.changed();
      mc.print(`Face Studio applied ${ops.length} operation(s) in place.`);
      closeModal();
    } catch (err) {
      statusEl.textContent = err.message || 'Could not apply edits to face.';
    }
  }

  function openModal() {
    const selFace = mc.host.sel.find((s) => s.t === 'f');
    if (!selFace) {
      mc.print('Select a face first to open Face Studio.');
      return;
    }
    const def = mc.model.context(mc.host.path).def;
    frame = computeFaceFrame(def, selFace.id);
    if (!frame) return;
    ops = [];
    const u = mc.model.units || 'mm';
    dimsBadge.textContent = `${formatLength(frame.width, u)} × ${formatLength(frame.height, u)}`;
    depthInput.value = `-${formatLength(0.15, u)}`;
    statusEl.textContent = 'Drag on the face or type a command (e.g. "2 windows", "door", "grid 3x2").';
    updateCount();
    backdrop.hidden = false;
    render();
    setTimeout(() => aiInput.focus(), 30);
  }

  function closeModal() {
    backdrop.hidden = true;
    frame = null;
    ops = [];
    mc.ui?.over?.focus({ preventScroll: true });
  }

  // Controls wiring
  trigger.addEventListener('click', openModal);
  backdrop.querySelectorAll('[data-fs-cancel]').forEach((b) => b.addEventListener('click', closeModal));
  backdrop.querySelector('[data-fs-apply]').addEventListener('click', applyTo3D);
  backdrop.querySelector('[data-fs-undo]').addEventListener('click', () => { ops.pop(); updateCount(); render(); });
  backdrop.querySelector('[data-fs-clear]').addEventListener('click', () => { ops = []; updateCount(); render(); });

  backdrop.querySelectorAll('[data-fs-tool]').forEach((b) => {
    b.addEventListener('click', () => {
      activeTool = b.dataset.fsTool;
      backdrop.querySelectorAll('[data-fs-tool]').forEach((x) => x.classList.toggle('is-active', x === b));
    });
  });

  backdrop.querySelectorAll('[data-fs-quick]').forEach((b) => {
    b.addEventListener('click', () => runAiCommand(b.dataset.fsQuick));
  });

  aiForm.addEventListener('submit', (e) => {
    e.preventDefault();
    runAiCommand(aiInput.value);
    aiInput.value = '';
  });

  // window, capture: runs before every app and shell shortcut listener (they sit on document / window, bubbling)
  window.addEventListener(
    'keydown',
    (e) => {
      if (!backdrop.hidden) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeModal(); return; }
        // while the studio is open no key reaches the model (Delete, Ctrl+Z, tool letters…); typing in its fields still works
        e.stopPropagation();
        return;
      }
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'e' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        const hasFace = mc.host.sel.some((s) => s.t === 'f');
        if (hasFace) {
          e.preventDefault();
          e.stopImmediatePropagation();
          openModal();
        }
      }
    },
    true
  );

  // Sync trigger pill visibility with selection
  const syncTrigger = () => {
    const sel = mc.host.sel || [];
    const oneFace = sel.length >= 1 && sel.filter((s) => s.t === 'f').length === 1;
    trigger.hidden = !oneFace || !backdrop.hidden;
  };
  const origSetSel = mc.host.setSel.bind(mc.host);
  mc.host.setSel = function (...args) {
    const r = origSetSel(...args);
    syncTrigger();
    return r;
  };
  syncTrigger();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initFaceStudio);
} else {
  initFaceStudio();
}
