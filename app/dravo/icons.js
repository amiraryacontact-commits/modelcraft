/* SPDX-License-Identifier: Apache-2.0 */
/**
 * icons.js — one icon per meaning for the whole of Dravo (dravo.icons). A module names what a button does ('undo',
 * 'orbit', 'addon'), not a picture; the picture is chosen here, once. The pictures are the two-tone Dravo pack
 * (sketchup-inspired-svg-icon-pack, served at /assets/dravo-icons in four colour variants); the small glyphs of a control
 * itself (a chevron, a tick, a cross) are Tabler's.
 * No DOM at import: the tests read the table.
 */
export const ICON_BASE = '/assets/dravo-icons';

/** meaning → the pack's picture, or a Tabler glyph (ti-…). No picture stands for two meanings. */
export const ICONS = Object.freeze({
  // the common tools
  select: 'select', erase: 'eraser', delete: 'trash', move: 'move', rotate: 'rotate', scale: 'scale', orbit: 'orbit', pan: 'pan',
  zoom: 'zoom-in', extents: 'zoom-extents', tape: 'tape-measure', undo: 'undo', redo: 'redo', copy: 'copy', paste: 'paste',
  // draw and shape
  line: 'line', rect: 'rectangle', circle: 'circle', polygon: 'polygon', arc: 'arc', arcc: 'arc-center', curve: 'curve', freehand: 'freehand',
  shapes: 'shapes', push: 'push-pull', follow: 'follow-me', offset: 'offset', divide: 'divide', loopcut: 'loop-cut', faceangle: 'face-angle',
  paint: 'paint-bucket', text3d: 'text-3d', protractor: 'protractor', dim: 'dimension', leader: 'leader-text', section: 'section-plane',
  sectionbox: 'section-box', solids: 'solid-tools', grow: 'grow',
  // organise
  group: 'group', component: 'component', explode: 'explode', furnish: 'furnish', outliner: 'outliner', layers: 'layers', tag: 'tag',
  // the camera
  'view-top': 'view-top', 'view-front': 'view-front', 'view-right': 'view-right', 'view-iso': 'view-iso', 'view-back': 'previous-view', views: 'camera',
  // the file
  new: 'new-file', open: 'open', save: 'save', saveas: 'save-as', import: 'import', export: 'export', 'import-sketch': 'sketch-photo', report: 'report',
  // the app
  home: 'home', settings: 'settings', help: 'help', search: 'search', addon: 'puzzle', screen: 'screen', fullscreen: 'fullscreen', ai: 'dravo-ai',
  light: 'sun', dark: 'moon', info: 'model-info', materials: 'material', style: 'picture-frame', pro: 'section-cut', scenes: 'list-all', 'panel-left': 'sidebar-left', 'panel-right': 'sidebar-right',
  // the views and the add-ons
  model: 'bim-view-model', sketch: 'bim-view-sketch', cad: 'bim-view-cad', realistic: 'bim-view-render', factory: 'bim-view-factory', kitchen: 'bim-view-kitchen',
  renderstudio: 'render', sculpt: 'inflate', bim: 'bim-panel', metal: 'warehouse', smeta: 'bim-cost',
  // a control's own glyphs
  more: 'ti-dots', close: 'ti-x', check: 'ti-check', down: 'ti-chevron-down', right: 'ti-chevron-right', language: 'ti-language', pin: 'ti-pin', pinned: 'ti-pinned',
  refresh: 'ti-refresh', ok: 'ti-circle-check', warn: 'ti-alert-triangle', back: 'ti-arrow-back-up',
});

/** The picture of a meaning; a name that is not one (a pack picture, ti-…, bi-…) stays itself. */
export const iconName = (name) => (Object.hasOwn(ICONS, name || '') ? ICONS[name] : name || 'select');

/** The pictures used for more than one meaning (the audit; none is right). */
export function iconClashes(map = ICONS) {
  const by = new Map();
  for (const [k, v] of Object.entries(map)) by.set(v, [...(by.get(v) || []), k]);
  return [...by].filter(([, k]) => k.length > 1).map(([v, k]) => ({ picture: v, meanings: k }));
}

/** The icon as an element: a glyph of the icon font, or a picture of the pack (its colour follows the theme). */
export function iconEl(meaning, cls = '') {
  const doc = globalThis.document;
  const name = iconName(meaning);
  if (/^(ti|bi)-/.test(name)) {
    const i = doc.createElement('i');
    i.className = `${name.startsWith('ti-') ? 'ti' : 'bi'} ${name} ${cls}`.trim();
    i.setAttribute('aria-hidden', 'true');
    return i;
  }
  const s = doc.createElement('span');
  s.className = `sg-ico ${cls}`.trim();
  s.dataset.sgIcon = name;
  s.setAttribute('aria-hidden', 'true');
  for (const [v, dir] of [['mb', 'monochrome-black'], ['mw', 'monochrome-white'], ['ob', 'orange-black'], ['ow', 'orange-white']]) {
    s.style.setProperty(`--ico-${v}`, `url("${ICON_BASE}/${dir}/${name}.svg")`);
  }
  return s;
}
