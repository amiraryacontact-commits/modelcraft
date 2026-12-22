/* SPDX-License-Identifier: Apache-2.0 */
/* Dravo Sculpt: runs first in the Sculpt page (devshell/sculpt/index.html, its own origin, devshell/sculpt/sculpt-server.mjs).
   The page holds the Mesh Editor web component (<mesh-editor>, peer2p/mesheditor, Apache-2.0, unmodified); this script
   gives it Dravo's name and look and the bridge to Dravo. The Dravo page drives it only by messages (version PROTO, the
   same protocol as Dravo Factory and Dravo Render: app/dravo-factory-embed.js):
     from Dravo:  { dravoFactory: 1, cmd: 'theme', theme } · { cmd: 'lang', lang } · { cmd: 'hello' }
                  { cmd: 'call', id, name, input }: one of COMMANDS below
     to Dravo:    { dravoFactory: 1, type: 'ready' | 'state', studio: 'sculpt', theme, lang } · { type: 'result', id, ok, result | error }
                  { type: 'ask', what: 'ai' | 'back' }: open Dravo AI · take the sculpture back into the Dravo model
   Messages are taken only from the Dravo pages named in HOSTS (filled in by the server). */
(function () {
  'use strict';
  var PROTO = 1;
  var HOSTS = __DRAVO_HOSTS__;
  var STUDIO = 'sculpt';
  var root = document.documentElement;
  // the Mesh Editor's first-visit help and its AI agent panel: Dravo has its own (Dravo AI)
  try { localStorage.setItem('mesheditor_help_assistant_seen', '1'); } catch (e) {}
  if (window.parent !== window) root.classList.add('in-dravo');
  var parentOrigin = null;
  try { parentOrigin = document.referrer ? new URL(document.referrer).origin : null; } catch (e) {}
  if (HOSTS.indexOf(parentOrigin) < 0) parentOrigin = HOSTS[0] || null;

  function send(msg) {
    msg.dravoFactory = PROTO;
    try { if (window.parent !== window && parentOrigin) window.parent.postMessage(msg, parentOrigin); return true; } catch (e) { return false; }
  }
  function ed() { return document.getElementById('dv-sculpt'); }
  function svc() { var e = ed(); return e && e.service; }
  function sculptor() { var s = svc(); return s && s.sculptController; }
  function painter() { var s = svc(); return s && s.texturePaintController; }

  // ---- theme and language ----
  // the panels' colours, and the scene's: Dravo's model view (a plain floor, a quiet grid, the accent on the selection)
  var THEMES = {
    dark: { bg: '#1b1b1d', text: '#ececec', accent: '#DF7F5F', accentText: '#ffffff', scene: '#191919', grid: '#3a3a3a' },
    light: { bg: '#f6f4f1', text: '#1f1d1b', accent: '#D97757', accentText: '#ffffff', scene: '#ecebe8', grid: '#c4c1bb' },
  };
  function setScene(t) {
    var s = svc();
    if (!s || !s.sceneParams) return;
    try {
      s.sceneParams.meshSelectionColor = t.accent;
      s.setSceneBackgroundMode('solid');
      s.setClearColor(t.scene);
      s.setGridLineColor(t.grid);
      s.setGridFillTransparent(true);
      if (s.highlightLayer) { s.highlightLayer.innerGlow = false; s.highlightLayer.blurHorizontalSize = s.highlightLayer.blurVerticalSize = 0.6; }
    } catch (e) { console.warn('Dravo Sculpt: scene look', e); }
  }
  function theme() { return root.dataset.theme === 'light' ? 'light' : 'dark'; }
  function lang() { return root.lang || 'az'; }
  function setTheme(want) {
    if (want !== 'dark' && want !== 'light') return;
    root.dataset.theme = want;
    var t = THEMES[want], e = ed();
    try { if (e && e.app) e.setTheme({ background: t.bg, text: t.text, accent: t.accent, accentText: t.accentText }); } catch (x) {}
    setScene(t);
  }
  var SAVE = { az: 'Dravo-ya göndər', en: 'Send to Dravo', ru: 'Отправить в Dravo', fa: 'ارسال به Dravo' };
  function setLang(want) {
    if (!/^(az|en|ru|fa)$/.test(want || '')) return;
    root.lang = want;
    var e = ed();
    if (e) e.setAttribute('save-button-label', SAVE[want]);
    window.dispatchEvent(new CustomEvent('dravo-sculpt-lang'));
  }

  // ---- the commands ----
  var BRUSHES = ['clay', 'grab', 'smooth', 'flatten', 'inflate', 'pinch'];
  function needEditor() { var e = ed(); if (!e || !e.app) throw new Error('Dravo Sculpt is still loading'); return e; }
  function meshes() {
    var s = svc(), list = (s && s.importedMeshes) || [], out = [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || (m.isDisposed && m.isDisposed()) || !m.getTotalVertices || !m.getTotalVertices()) continue;
      out.push({ name: m.name, vertices: m.getTotalVertices(), triangles: Math.round((m.getTotalIndices ? m.getTotalIndices() : 0) / 3) });
    }
    return out;
  }
  /** Where the meshes are now, all together (world, Y up): the Mesh Editor moves what it opens to the middle of its floor. */
  function bounds() {
    var s = svc(), list = (s && s.importedMeshes) || [], lo = null, hi = null;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || (m.isDisposed && m.isDisposed()) || !m.getTotalVertices || !m.getTotalVertices()) continue;
      m.computeWorldMatrix(true);
      var b = m.getBoundingInfo().boundingBox, a = b.minimumWorld, z = b.maximumWorld;
      lo = lo ? [Math.min(lo[0], a.x), Math.min(lo[1], a.y), Math.min(lo[2], a.z)] : [a.x, a.y, a.z];
      hi = hi ? [Math.max(hi[0], z.x), Math.max(hi[1], z.y), Math.max(hi[2], z.z)] : [z.x, z.y, z.z];
    }
    return lo ? { min: lo, max: hi } : null;
  }
  var PMODES = ['brush', 'eraser', 'smudge'];
  var tool = 'sculpt';   // which of the two is in hand: sculpt (Yon) or paint (Boya)
  function brushState() {
    var c = sculptor(), p = painter();
    if (!c) return null;
    return {
      tool: tool,
      sculpt: { active: !!c.isActive, brush: c.brushType, radius: c.radius, strength: c.strength, symmetryX: !!c.symmetryX, invert: !!c.invert },
      nav: nav,
      paint: p ? { active: !!p.isActive, mode: PMODES.indexOf(p.mode) >= 0 ? p.mode : 'brush', color: p.colorHex || '#e0503f', radius: p.brushRadius, opacity: p.brushOpacity, hardness: p.brushHardness, symmetryX: !!p.symmetryX } : null,
    };
  }
  window.__dravoSculptState = brushState;
  /** The brushes, and the meshes with their world bounds (from the Mesh Editor's own scene report). */
  function getState() {
    needEditor();
    var base = { brush: brushState(), brushes: BRUSHES, paintModes: PMODES, file: (svc().currentFilename || ''), up: 'Y', units: 'm' };
    return runTool('modeler_get_scene_info', {}).then(function (r) {
      base.selected = r.selectedMeshNames || [];
      base.triangles = r.totalSceneTriangles;
      base.meshes = (r.meshes || []).filter(function (m) { return m.vertices > 0; }).map(function (m) {
        var b = m.worldBounds || {}, r3 = function (v) { return v && { x: +(+v.x).toFixed(3), y: +(+v.y).toFixed(3), z: +(+v.z).toFixed(3) }; };
        return { name: m.name, vertices: m.vertices, triangles: m.triangles, visible: m.visible, center: r3(b.center), size: r3(b.size), min: r3(b.min), max: r3(b.max) };
      });
      return base;
    }, function () { base.meshes = meshes(); return base; });
  }
  /** The brushes: tool (sculpt | paint); sculpt: brush, radius, strength, invert; paint: color, paintMode, paintRadius,
      opacity, hardness; both: symmetryX and active (drawing on the surface, or the camera free) for the tool in hand. */
  function setBrush(o) {
    var c = sculptor(), p = painter();
    if (!c) throw new Error('Dravo Sculpt has no brushes yet');
    if (o.tool != null) {
      if (o.tool !== 'sculpt' && o.tool !== 'paint') throw new Error('tool is sculpt or paint');
      if (o.tool !== tool) { var was = tool === 'paint' ? p && p.isActive : c.isActive; tool = o.tool; if (o.active == null && was) o.active = true; }
    }
    if (o.brush != null) { if (BRUSHES.indexOf(o.brush) < 0) throw new Error('No brush "' + o.brush + '". Brushes: ' + BRUSHES.join(', ')); c.setBrushType(o.brush); }
    if (o.radius != null) c.setRadius(Math.max(0.01, Math.min(10, Number(o.radius))));
    if (o.strength != null) c.setStrength(Math.max(0.01, Math.min(1, Number(o.strength))));
    if (o.invert != null) c.setInvert(!!o.invert);
    if (p) {
      if (o.color != null) { if (!/^#[0-9a-f]{6}$/i.test(o.color)) throw new Error('color is #rrggbb'); p.colorHex = o.color.toLowerCase(); try { p.updateBrushCursorVisual && p.updateBrushCursorVisual(); } catch (x) {} }
      if (o.paintMode != null) { if (PMODES.indexOf(o.paintMode) < 0) throw new Error('paintMode is ' + PMODES.join(', ')); p.setMode(o.paintMode); }
      if (o.paintRadius != null) p.setRadius(Math.max(0.005, Math.min(5, Number(o.paintRadius))));
      if (o.opacity != null) p.setOpacity(Math.max(0.02, Math.min(1, Number(o.opacity))));
      if (o.hardness != null) p.setHardness(Math.max(0, Math.min(1, Number(o.hardness))));
    }
    if (o.symmetryX != null) { if (tool === 'paint' && p) p.setSymmetry(!!o.symmetryX); else c.setSymmetry(!!o.symmetryX); }
    if (o.active != null) setDraw(!!o.active);
    else if (o.tool != null) setDraw(false);
    window.dispatchEvent(new CustomEvent('dravo-sculpt-brush'));
    return brushState();
  }
  function setDraw(on) {
    var c = sculptor(), p = painter(), s = svc();
    var mine = tool === 'paint' ? p : c, other = tool === 'paint' ? c : p;
    if (!mine) throw new Error('Dravo Sculpt has no ' + tool + ' brush');
    if (on) {
      if (other && other.isActive) other.setActive(false);
      if (s.deactivateOtherInteractive3DTools) try { s.deactivateOtherInteractive3DTools(tool === 'paint' ? 'texture_paint' : 'sculpt'); } catch (e) {}
    }
    if (!!mine.isActive !== on) mine.setActive(on);
    if (!on && s.setGizmoMode && typeof GIZMO !== 'undefined') try { s.setGizmoMode(GIZMO[nav]); s.refreshGizmoAttachment && s.refreshGizmoAttachment(); } catch (x) {}
  }
  function frame() { var s = svc(); if (s && s.focusOnAll) s.focusOnAll(); return { ok: true }; }

  // ---- the hand, with the brushes put down: select · move · rotate (the Mesh Editor's gizmos) · orbit · pan (the camera) ----
  var NAVS = ['select', 'move', 'rotate', 'orbit', 'pan'];
  var nav = 'orbit';
  var GIZMO = { select: 'none', move: 'translate', rotate: 'rotate', orbit: 'none', pan: 'none' };
  function drawing() { var c = sculptor(), p = painter(); return !!((c && c.isActive) || (p && p.isActive)); }
  function centre() {
    var b = bounds(), s = svc(), m = s && s.selectedMesh;
    if (m && m.getBoundingInfo) { m.computeWorldMatrix(true); var c = m.getBoundingInfo().boundingBox.centerWorld; return [c.x, c.y, c.z]; }
    return b ? [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2] : null;
  }
  function setNav(o) {
    var want = String((o && o.mode) || '');
    if (NAVS.indexOf(want) < 0) throw new Error('mode is ' + NAVS.join(', '));
    var s = svc();
    if (!s) throw new Error('Dravo Sculpt is still loading');
    setDraw(false);
    nav = want;
    if (s.setGizmoMode) s.setGizmoMode(GIZMO[want]);
    if ((want === 'move' || want === 'rotate') && !(s.selectedNodes && s.selectedNodes.length)) {
      var first = (s.importedMeshes || []).filter(function (m) { return m && !(m.isDisposed && m.isDisposed()) && m.getTotalVertices && m.getTotalVertices(); })[0];
      if (first && s.selectMesh) try { s.selectMesh(first); } catch (x) {}
    }
    if (s.refreshGizmoAttachment) try { s.refreshGizmoAttachment(); } catch (x) {}
    window.dispatchEvent(new CustomEvent('dravo-sculpt-brush'));
    return brushState();
  }
  // orbit and pan take the left button's drag on the scene (the wheel still zooms, the right button still looks around)
  var drag = null;
  window.addEventListener('pointerdown', function (e) {
    var s = svc();
    if (!s || e.button !== 0 || (nav !== 'orbit' && nav !== 'pan') || drawing() || e.target !== s.canvas) return;
    if (nav === 'orbit' && s.touchOrbitTarget) { var c = centre(); if (c) s.touchOrbitTarget.set(c[0], c[1], c[2]); }
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    try { s.canvas.setPointerCapture(e.pointerId); } catch (x) {}
    s.canvas.style.cursor = 'grabbing';
    e.stopPropagation(); e.preventDefault();
  }, true);
  window.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var s = svc(), dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    if (nav === 'orbit') s.orbitTouchCamera(dx, dy); else s.zoomAndPanTouchCamera(0, dx, dy);
    e.stopPropagation();
  }, true);
  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    var s = svc(); drag = null;
    if (s && s.canvas) s.canvas.style.cursor = '';
    if (e) e.stopPropagation();
  }
  window.addEventListener('pointerup', endDrag, true);
  window.addEventListener('pointercancel', endDrag, true);
  function press(id) { var b = document.getElementById(id); if (!b || b.disabled) return { ok: false }; b.click(); return { ok: true }; }
  function agent() {
    var s = svc(), a = s && s.aiAgent;
    if (!a || !a.toolRegistry) throw new Error('Dravo Sculpt has no tools yet');
    return a;
  }
  function toolList(filter) {
    var all = agent().toolRegistry.getAll(), out = [], f = String(filter || '').toLowerCase();
    for (var i = 0; i < all.length; i++) {
      var t = all[i], name = t.name || (t.definition && t.definition.name) || '', d = t.description || (t.definition && t.definition.description) || '';
      if (ALLOW.indexOf(name) < 0 || (f && (name + ' ' + d).toLowerCase().indexOf(f) < 0)) continue;
      out.push({ name: name, description: String(d).slice(0, 220) });
    }
    return out;
  }
  function toolSchema(name) {
    if (ALLOW.indexOf(name) < 0) throw new Error('No tool "' + name + '" in Dravo Sculpt');
    var defs = agent().toolRegistry.getOpenAITools();
    for (var i = 0; i < defs.length; i++) { var fn = defs[i].function || defs[i]; if (fn.name === name) return fn; }
    throw new Error('No tool "' + name + '"');
  }
  // Dravo Sculpt is for decoration: Dravo AI runs only these of the Mesh Editor's tools here (sculpting, painting and
  // what they need). Modelling, CAD parts, booleans, text, terrain… are the Dravo model's and Dravo Factory's work, and
  // the tools that run arbitrary code or need outside keys are left out with them.
  var ALLOW = ['modeler_get_scene_info', 'modeler_spawn_base_mesh', 'modeler_sculpt_mesh', 'modeler_subdivide_mesh', 'modeler_subd_smooth',
    'modeler_retopologize_mesh', 'modeler_paint_texture', 'modeler_decal', 'modeler_create_material', 'modeler_apply_material',
    'modeler_auto_uv_mapping', 'modeler_uv_unwrap', 'modeler_delete_mesh'];
  function runTool(name, args) {
    var a = agent();
    if (ALLOW.indexOf(name) < 0) throw new Error('"' + name + '" is not in Dravo Sculpt: it is for sculpting and painting; model and build in the Dravo model or Dravo Factory');
    if (!a.toolRegistry.has(name)) throw new Error('No tool "' + name + '"');
    return Promise.resolve(a.executeToolCall(name, JSON.stringify(args || {}))).then(function (r) {
      var txt = typeof r === 'string' ? r : JSON.stringify(r);
      try { return JSON.parse(txt); } catch (e) { return { text: String(txt).slice(0, 6000) }; }
    });
  }
  function importModel(o) {
    var e = needEditor();
    if (!(o.glb instanceof ArrayBuffer)) throw new Error('import_model needs glb (an ArrayBuffer)');
    var name = (String(o.name || 'Dravo model').replace(/[^\p{L}\p{N} ._\-·]+/gu, '').trim().slice(0, 60) || 'Dravo model') + '.glb';
    var p = o.add ? e.importModel(o.glb, name) : e.openModel(o.glb, name);
    return Promise.resolve(p).then(function () {
      if (o.sculpt !== false) try { setBrush({ active: true }); } catch (x) {}
      return { ok: true, name: name, meshes: meshes(), bounds: bounds() };
    });
  }
  function getGlb() {
    var e = needEditor();
    return e.exportGLB('dravo-sculpt.glb').then(function (blob) { return blob.arrayBuffer(); }).then(function (buf) {
      var file = (svc().currentFilename || '').replace(/\.[a-z0-9]+$/i, ''), m = meshes();
      if (!file || /^(untitled|model|scene)/i.test(file)) file = m.length === 1 ? m[0].name : '';
      return { glb: buf, name: file || 'Dravo Sculpt', bytes: buf.byteLength };
    });
  }
  var COMMANDS = {
    get_state: getState,
    set_brush: setBrush,
    import_model: importModel,
    get_glb: getGlb,
    tools: function (o) { return { tools: toolList(o.filter) }; },
    tool_schema: function (o) { return toolSchema(String(o.name || '')); },
    tool: function (o) { return runTool(String(o.name || ''), o.args || {}); },
    clear: function () { needEditor().clearScene(); return { ok: true }; },
    undo: function () { return press('btnUndo'); },
    redo: function () { return press('btnRedo'); },
    frame: frame,
    nav: setNav,
  };
  window.__dravoSculpt = { call: function (name, input) { return call0(name, input); }, commands: Object.keys(COMMANDS) };
  function call0(name, input) {
    var f = COMMANDS[name];
    if (!f) return Promise.reject(new Error('Dravo Sculpt has no command "' + name + '"'));
    try { return Promise.resolve(f(input || {})); } catch (e) { return Promise.reject(e); }
  }
  function ready() { return new Promise(function (ok) { var e = ed(); if (e && e.app) return ok(); window.addEventListener('dravo-sculpt-ready', function () { ok(); }, { once: true }); }); }
  function call(id, name, input) {
    ready().then(function () { return call0(name, input); }).then(function (result) {
      if (!send({ type: 'result', id: id, ok: true, result: result })) send({ type: 'result', id: id, ok: false, error: "Dravo Sculpt's answer could not be sent" });
    }, function (e) { send({ type: 'result', id: id, ok: false, error: String((e && e.message) || e) }); });
  }

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || HOSTS.indexOf(e.origin) < 0) return;
    var d = e.data;
    if (!d || d.dravoFactory !== PROTO) return;
    parentOrigin = e.origin;
    if (d.cmd === 'theme') setTheme(d.theme);
    else if (d.cmd === 'lang') setLang(d.lang);
    else if (d.cmd === 'hello') send({ type: 'state', studio: STUDIO, theme: theme(), lang: lang() });
    else if (d.cmd === 'call') call(d.id, String(d.name || ''), d.input || {});
  });
  window.__dravoSculptAsk = function (what) { send({ type: 'ask', studio: STUDIO, what: what }); };

  // ---- its name on screen is Dravo Sculpt (the credit line in Dravo's panel keeps the Mesh Editor's name) ----
  var NAMES = [[/Mesh\s?Editor Help Assistant/g, 'Dravo Sculpt'], [/Mesh\s?Editor/g, 'Dravo Sculpt'], [/\bMeshEditor\b/g, 'Dravo Sculpt']];
  var ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];
  function named(t) { for (var i = 0; i < NAMES.length; i++) t = t.replace(NAMES[i][0], NAMES[i][1]); return t; }
  function keep(n) { var e = n.nodeType === 1 ? n : n.parentElement; return !e || (e.closest && e.closest('.dv-sc-credit, script, style')); }
  function rename(node) {
    if (!node || keep(node)) return;
    if (node.nodeType === 3) { var v = node.nodeValue, w = named(v); if (w !== v) node.nodeValue = w; return; }
    if (node.nodeType !== 1) return;
    var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT), cur = node;
    do {
      if (cur.nodeType === 3) { if (!keep(cur)) { var a = cur.nodeValue, b = named(a); if (b !== a) cur.nodeValue = b; } }
      else if (!keep(cur)) for (var i = 0; i < ATTRS.length; i++) { var x = cur.getAttribute(ATTRS[i]); if (x) { var y = named(x); if (y !== x) cur.setAttribute(ATTRS[i], y); } }
    } while ((cur = walker.nextNode()));
  }
  function watchNames() {
    rename(document.body);
    new MutationObserver(function (recs) {
      for (var i = 0; i < recs.length; i++) {
        var r = recs[i];
        if (r.type === 'characterData') rename(r.target);
        else if (r.type === 'attributes') rename(r.target);
        else for (var j = 0; j < r.addedNodes.length; j++) rename(r.addedNodes[j]);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.body) watchNames(); else document.addEventListener('DOMContentLoaded', watchNames);

  // ---- start ----
  // (the web component mounts as its script runs, before the page is parsed to the end: listen on the document now)
  var isReady = false;
  function onReady() {
    if (isReady) return;
    isReady = true;
    setTheme(theme());
    try { svc().setGizmoMode(GIZMO[nav]); } catch (x) {}   // the hand starts on orbit: a drag turns round the form
    var l = document.getElementById('dv-sc-loader');
    if (l) l.remove();
    window.dispatchEvent(new CustomEvent('dravo-sculpt-ready'));
    send({ type: 'ready', studio: STUDIO, theme: theme(), lang: lang() });
  }
  document.addEventListener('editor-ready', function () { setTimeout(onReady, 0); });
  // its Save button (labelled "send to Dravo") gives the sculpture back to Dravo
  document.addEventListener('model-saved', function () { send({ type: 'ask', studio: STUDIO, what: 'back' }); });
  function go() { var e = ed(); if (e && e.app) onReady(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
  else go();
})();
