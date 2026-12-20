/* SketchGen — Contextual Floating Tool Parametric HUD
 * Shows compact stacked/inline fields ONLY when a supported tool icon is active:
 *   - Circle / Polygon: Radius · Segments · Extrude
 *   - Arc:              Radius · Segments · Extrude
 *   - Rectangle:        Width · Length · Height (Extrude)
 *   - Offset:           Distance · Extrude
 *   - Push/Pull:        Height (Extrude)
 */
import { addPolygon, ngonPts, pushPull, offsetFace, faceNormal, faceWithEdges } from './model.js';
import { formatLength, parseLength } from './units.js';

const TOOL_CONFIGS = {
  circle: {
    title: 'Circle',
    icon: 'ti-circle',
    action: 'Create',
    fields: [
      { id: 'radius', label: 'Radius', defM: 1.5, kind: 'len' },
      { id: 'segments', label: 'Segments', def: '24', kind: 'int', min: 3, max: 256 },
      { id: 'extrude', label: 'Extrude', defM: 0, kind: 'len' },
    ],
  },
  polygon: {
    title: 'Polygon',
    icon: 'ti-hexagon',
    action: 'Create',
    fields: [
      { id: 'radius', label: 'Radius', defM: 1.5, kind: 'len' },
      { id: 'segments', label: 'Sides', def: '6', kind: 'int', min: 3, max: 128 },
      { id: 'extrude', label: 'Extrude', defM: 0, kind: 'len' },
    ],
  },
  arc: {
    title: 'Arc',
    icon: 'ti-arc',
    action: 'Apply',
    fields: [
      { id: 'radius', label: 'Radius', defM: 1.5, kind: 'len' },
      { id: 'segments', label: 'Segments', def: '12', kind: 'int', min: 2, max: 128 },
      { id: 'extrude', label: 'Extrude', defM: 0, kind: 'len' },
    ],
  },
  arcc: {
    title: 'Arc',
    icon: 'ti-arc',
    action: 'Apply',
    fields: [
      { id: 'radius', label: 'Radius', defM: 1.5, kind: 'len' },
      { id: 'segments', label: 'Segments', def: '12', kind: 'int', min: 2, max: 128 },
      { id: 'extrude', label: 'Extrude', defM: 0, kind: 'len' },
    ],
  },
  rect: {
    title: 'Rectangle',
    icon: 'ti-square',
    action: 'Create',
    fields: [
      { id: 'width', label: 'Width', defM: 3.0, kind: 'len' },
      { id: 'length', label: 'Length', defM: 2.0, kind: 'len' },
      { id: 'extrude', label: 'Height', defM: 0, kind: 'len' },
    ],
  },
  offset: {
    title: 'Offset',
    icon: 'ti-border-inner',
    action: 'Apply',
    fields: [
      { id: 'distance', label: 'Offset', defM: 0.2, kind: 'len' },
      { id: 'extrude', label: 'Extrude', defM: 0, kind: 'len' },
    ],
  },
  push: {
    title: 'Push / Pull',
    icon: 'ti-arrow-up',
    action: 'Extrude',
    fields: [
      { id: 'extrude', label: 'Height', defM: 2.8, kind: 'len' },
    ],
  },
};

const savedValues = {};

function parseLen(raw, unit) {
  const s = String(raw || '').trim();
  if (!s || s === '0') return 0;
  const parsed = parseLength(s, unit || 'm');
  if (Number.isFinite(parsed)) return parsed;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

function initParamHud() {
  const mc = window.modelcraft;
  if (!mc || !mc.tools || !mc.model) {
    setTimeout(initParamHud, 120);
    return;
  }

  const main = document.querySelector('main.mc');
  if (!main || main.querySelector('.sg-param-hud')) return;

  const hud = document.createElement('form');
  hud.className = 'sg-param-hud';
  hud.hidden = true;
  hud.setAttribute('aria-label', 'Tool parameters');
  main.appendChild(hud);

  let currentTool = '';

  const getVal = (tool, f) => {
    const k = `${tool}:${f.id}`;
    if (savedValues[k] !== undefined) return savedValues[k];
    if (f.kind === 'len') return f.defM ? formatLength(f.defM, mc.model.units || 'mm') : '0';
    return f.def;
  };
  const setVal = (tool, id, v) => {
    savedValues[`${tool}:${id}`] = v;
  };

  function syncSegmentsToActiveTool(tool, val) {
    const n = Math.round(Number(val));
    if (!Number.isFinite(n) || n < 2) return;
    const tl = mc.tools.tool;
    if (!tl) return;
    if ('sides' in tl && n >= 3) tl.sides = n;
    if ('segs' in tl && n >= 2) tl.segs = n;
  }

  function renderHud(toolName) {
    if (toolName === currentTool) return;
    currentTool = toolName;
    const cfg = TOOL_CONFIGS[toolName];
    if (!cfg) {
      hud.hidden = true;
      return;
    }

    hud.hidden = false;
    hud.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'sg-param-title';
    head.innerHTML = `<i class="ti ${cfg.icon}" aria-hidden="true"></i><span>${cfg.title}</span>`;
    hud.appendChild(head);

    const fieldsWrap = document.createElement('div');
    fieldsWrap.className = 'sg-param-fields';

    for (const f of cfg.fields) {
      const wrap = document.createElement('label');
      wrap.className = 'sg-param-field';
      const span = document.createElement('span');
      span.textContent = f.label;
      const inp = document.createElement('input');
      inp.name = f.id;
      inp.type = f.kind === 'int' ? 'number' : 'text';
      if (f.min != null) inp.min = String(f.min);
      if (f.max != null) inp.max = String(f.max);
      inp.value = getVal(toolName, f);
      inp.autocomplete = 'off';
      inp.addEventListener('input', () => {
        setVal(toolName, f.id, inp.value);
        if (f.id === 'segments') syncSegmentsToActiveTool(toolName, inp.value);
      });
      wrap.append(span, inp);
      fieldsWrap.appendChild(wrap);
      if (f.id === 'segments') syncSegmentsToActiveTool(toolName, inp.value);
    }

    hud.appendChild(fieldsWrap);

    const btn = document.createElement('button');
    btn.type = 'submit';
    btn.className = 'sg-param-btn';
    btn.textContent = cfg.action;
    hud.appendChild(btn);
  }

  hud.addEventListener('submit', (e) => {
    e.preventDefault();
    const tool = currentTool;
    const u = mc.model.units || 'm';
    const data = Object.fromEntries(new FormData(hud).entries());
    const defId = mc.model.context(mc.host.path).def.id;

    try {
      if (tool === 'circle' || tool === 'polygon') {
        const r = Math.abs(parseLen(data.radius, u));
        const segs = Math.max(3, Math.min(256, Math.round(Number(data.segments) || (tool === 'polygon' ? 6 : 24))));
        const ext = parseLen(data.extrude, u);
        if (!(r > 1e-6)) {
          mc.print('Enter a radius greater than 0.');
          return;
        }
        const made = mc.model.change(
          `${tool === 'circle' ? 'Circle' : 'Polygon'} (r=${data.radius}, ${segs}s${ext ? ', h=' + data.extrude : ''})`,
          (m) => {
            const def = m.context(mc.host.path).def;
            const pts = ngonPts([0, 0, 0], [0, 0, 1], [1, 0, 0], r, segs);
            const beforeFaces = new Set(def.faces.keys());
            const curveId = `${tool}:${Date.now().toString(36)}`;
            const eids = addPolygon(def, pts, { curve: curveId });
            for (const eid of eids) {
              const ed = def.edges.get(eid);
              if (ed) ed.curve = curveId;
            }
            const newFaces = [...def.faces.keys()].filter((fid) => !beforeFaces.has(fid));
            if (ext !== 0 && newFaces.length > 0) {
              const fid = newFaces[0];
              const f = def.faces.get(fid);
              const nz = f ? faceNormal(def, f)[2] : 1;
              pushPull(def, fid, nz < 0 ? -ext : ext);
            }
            return eids.map((id) => ({ t: 'e', id }));
          },
          [defId]
        );
        if (made?.length) mc.host.setSel(made);
        mc.host.changed();
        mc.print(`Created ${tool} (r=${data.radius}, ${segs} segments${ext ? `, extruded ${data.extrude}` : ''}).`);
      } else if (tool === 'rect') {
        const w = Math.abs(parseLen(data.width, u));
        const l = Math.abs(parseLen(data.length, u));
        const h = parseLen(data.extrude, u);
        if (!(w > 1e-6 && l > 1e-6)) {
          mc.print('Enter width and length greater than 0.');
          return;
        }
        const made = mc.model.change(
          `Rectangle ${data.width} × ${data.length}${h ? ' × ' + data.extrude : ''}`,
          (m) => {
            const def = m.context(mc.host.path).def;
            const pts = [
              [0, 0, 0],
              [w, 0, 0],
              [w, l, 0],
              [0, l, 0],
            ];
            const beforeFaces = new Set(def.faces.keys());
            const eids = addPolygon(def, pts);
            const newFaces = [...def.faces.keys()].filter((fid) => !beforeFaces.has(fid));
            if (h !== 0 && newFaces.length > 0) {
              const fid = newFaces[0];
              const f = def.faces.get(fid);
              const nz = f ? faceNormal(def, f)[2] : 1;
              pushPull(def, fid, nz < 0 ? -h : h);
              return [{ t: 'f', id: fid }];
            }
            return newFaces.length ? faceWithEdges(def, newFaces[0]) : eids.map((id) => ({ t: 'e', id }));
          },
          [defId]
        );
        if (made?.length) mc.host.setSel(made);
        mc.host.changed();
        mc.print(`Created rectangle ${data.width} × ${data.length}${h ? ` × ${data.extrude}` : ''}.`);
      } else if (tool === 'offset') {
        const dist = parseLen(data.distance, u);
        const ext = parseLen(data.extrude, u);
        const selFace = mc.host.sel.find((s) => s.t === 'f');
        if (!selFace) {
          mc.print('Select a face first to apply parametric Offset.');
          return;
        }
        mc.model.change(
          `Offset ${data.distance}${ext ? ' + Extrude ' + data.extrude : ''}`,
          (m) => {
            const def = m.context(mc.host.path).def;
            const beforeFaces = new Set(def.faces.keys());
            // offsetFace: positive = into the face (the inner face comes back as r.face), negative = out of it
            const r = offsetFace(def, selFace.id, dist);
            const newFaces = [...def.faces.keys()].filter((fid) => !beforeFaces.has(fid));
            const fid = r?.face ?? (dist < 0 ? selFace.id : newFaces[0]);
            if (ext !== 0 && fid != null && def.faces.has(fid)) {
              const f = def.faces.get(fid);
              const nz = f ? faceNormal(def, f)[2] : 1;
              pushPull(def, fid, nz < 0 ? -ext : ext);
            }
          },
          [defId]
        );
        mc.host.changed();
        mc.print(`Applied offset ${data.distance}${ext ? ` and extruded ${data.extrude}` : ''}.`);
      } else if (tool === 'push') {
        const ext = parseLen(data.extrude, u);
        const selFace = mc.host.sel.find((s) => s.t === 'f');
        if (!selFace) {
          mc.print('Select a face first to extrude.');
          return;
        }
        mc.model.change(
          `Push/Pull ${data.extrude}`,
          (m) => {
            const def = m.context(mc.host.path).def;
            const f = def.faces.get(selFace.id);
            const nz = f ? faceNormal(def, f)[2] : 1;
            pushPull(def, selFace.id, nz < 0 ? -ext : ext);
          },
          [defId]
        );
        mc.host.changed();
        mc.print(`Extruded face by ${data.extrude}.`);
      } else if (tool === 'arc' || tool === 'arcc') {
        syncSegmentsToActiveTool(tool, data.segments);
        mc.print(`Arc segments set to ${data.segments} — click on canvas to draw.`);
      }
    } catch (err) {
      mc.print(err.message || 'Could not apply parameters.');
    }

    mc.ui?.over?.focus({ preventScroll: true });
  });

  // Watch active tool changes smoothly
  const origSet = mc.tools.set.bind(mc.tools);
  mc.tools.set = function (...args) {
    const res = origSet(...args);
    renderHud(mc.tools.name);
    return res;
  };
  window.addEventListener('sg-units-change', () => {
    for (const k of Object.keys(savedValues)) {
      if (!k.endsWith(':segments')) delete savedValues[k];
    }
    const t = currentTool;
    currentTool = '';
    renderHud(t);
  });
  renderHud(mc.tools.name);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initParamHud);
} else {
  initParamHud();
}
