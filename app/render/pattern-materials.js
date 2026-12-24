/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pattern-materials.js — the library's pattern materials: brick bonds, tile, parquet, paving, roofing, cladding, stone, cloth,
 * sheet metal and drawn hatches, each at its real size. materials.js lists them after its own; patterns.js paints them.
 * Names are words in the language files (`render.mat.<id>`, app/dravo/lang).
 *
 *   M(id, category, colour from afar, roughness, metalness, bump, texture)
 *     colour from afar = the mean of the texture (3D printing, exports and reports read it); tests/bin/test-dravo-materials.mjs holds it to that
 *     texture: L pieces laid ([length, width] metres with the joint) · I the same as a drawing · S one unbroken surface ([w, h] metres) ·
 *              C stones · W cloth · P a section along the surface · H a sheet with a figure · D drawn lines
 * An id is at most 24 letters: a paint adds its own angle, size, colour and start to it (materials.js variantId).
 */
import { sizeOf } from './patterns.js';

const S = (skin, size, o) => ({ kind: 'slab', skin, size, ...o });
const L = (lay, piece, o) => { const t = { kind: 'lay', lay, piece, ...o }; return { ...t, size: sizeOf(t) }; };
const I = (lay, piece, o) => L(lay, piece, { skin: 'plain', color: '#ffffff', mortar: '#2b2b2b', joint: .005, vary: 0, ...o });
const C = (size, o) => ({ kind: 'cells', size, color: o.tones[0], ...o });
const W = (weave, size, o) => ({ kind: 'weave', weave, size, ...o });
const P = (section, size, o) => ({ kind: 'profile', section, size, ...o });
const H = (figure, size, o) => ({ kind: 'sheet', figure, size, ...o });
const D = (figure, size, o) => ({ kind: 'lines', figure, size, ...o });
const seedOf = (id) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);   // each has its own, whatever its place in the list
const M = (id, cat, color, rough, metal, bump, tex) => ({ id, cat, color, rough, metal, glass: 0, tex: { seed: seedOf(id), ...tex }, bump });

export const PATTERN_MATERIALS = [
  // brick
  M('brick-flemish', 'brick', '#9a5e4c', 0.86, 0, 0.6, L('flemish', [.26, .075], { cols: 3, rows: 14, color: '#a2523b', second: '#7d3f30', mortar: '#c9c1b4' })),
  M('brick-english', 'brick', '#975e4b', 0.86, 0, 0.6, L('english', [.26, .075], { cols: 4, rows: 14, color: '#97503a', mortar: '#b8afa2', vary: .26 })),
  M('brick-mixed', 'brick', '#a16b57', 0.88, 0, 0.7, L('running', [.26, .075], { cols: 5, rows: 16, tones: ['#a65a41', '#8b4634', '#b9735a', '#74402f', '#c08a6b'], color: '#a65a41', mortar: '#cfc7ba', vary: .12 })),
  M('brick-stack-white', 'brick', '#dbd7ce', 0.7, 0, 0.4, L('running', [.26, .075], { shift: 0, cols: 4, rows: 14, color: '#e6e2d9', mortar: '#cfcac0', vary: .06 })),
  M('brick-long-grey', 'brick', '#827f7b', 0.85, 0, 0.6, L('running', [.5, .05], { shift: .333333, cols: 3, rows: 30, color: '#8d8a85', mortar: '#6e6b66', joint: .008, vary: .24 })),
  M('brick-long-sand', 'brick', '#bea480', 0.85, 0, 0.6, L('running', [.5, .05], { shift: .333333, cols: 3, rows: 30, color: '#c9ad86', mortar: '#a8957a', joint: .008, vary: .2 })),
  M('brick-black', 'brick', '#393632', 0.7, 0, 0.5, L('running', [.26, .075], { cols: 4, rows: 14, color: '#36332f', mortar: '#4b4844', vary: .3 })),
  M('brick-whitewash', 'brick', '#d1c7bb', 0.9, 0, 0.6, L('running', [.26, .075], { cols: 5, rows: 16, tones: ['#ddd7cc', '#d3cabb', '#e8e3da', '#c3a897', '#dcd5c8'], color: '#ddd7cc', mortar: '#d9d3c8', vary: .1 })),
  M('brick-herring', 'brick', '#a7654f', 0.86, 0, 0.6, L('herring', [.24, .08], { color: '#a4553d', mortar: '#c6beb1', vary: .24 })),
  M('block-aac', 'brick', '#dad8d1', 0.92, 0, 0.4, L('running', [.6, .25], { cols: 2, rows: 4, color: '#dfddd6', mortar: '#c4c1b8', joint: .006, vary: .05, skin: 'concrete' })),
  M('block-split', 'brick', '#9a9488', 0.95, 0, 1, L('running', [.4, .2], { cols: 3, rows: 6, color: '#a19a8e', mortar: '#8b857a', joint: .01, vary: .22, skin: 'stone', bevel: .012 })),
  M('block-kubik', 'brick', '#d5c39c', 0.93, 0, 0.7, L('running', [.4, .2], { cols: 3, rows: 6, tones: ['#d9c59c', '#d0b98b', '#e0cfa9'], color: '#d9c59c', mortar: '#bdb29b', joint: .014, vary: .12, skin: 'stone' })),
  M('block-glass', 'brick', '#c0d7da', 0.12, 0, 0.6, L('running', [.2, .2], { shift: 0, cols: 4, rows: 4, color: '#bfd8dc', mortar: '#e2e4e2', joint: .01, vary: .06, skin: 'glass', bevel: .012 })),

  // stone
  M('stone-aglay', 'stone', '#dfd3ba', 0.75, 0, 0.3, L('running', [.6, .3], { cols: 2, rows: 4, tones: ['#e2d6bd', '#ddcfb2', '#e7dcc6'], color: '#e2d6bd', mortar: '#cfc2a6', joint: .003, vary: .05, skin: 'stone', bevel: .002 })),
  M('stone-travertine', 'stone', '#d3c1a2', 0.5, 0, 0.3, S('travertine', [1.2, 1.2], { color: '#d9c7a8', second: '#a98d68' })),
  M('stone-travertine-tile', 'stone', '#d4c1a1', 0.45, 0, 0.4, L('modular', [.2, .2], { cols: 8, rows: 8, sizes: [[2, 2], [2, 1], [1, 1], [2, 3], [3, 2]], color: '#d6c3a2', mortar: '#c2ae8d', joint: .004, vary: .14, skin: 'stone' })),
  M('marble-carrara', 'stone', '#e8e9e7', 0.1, 0, 0.1, S('marble', [1.6, 1.6], { color: '#eeeeec', second: '#9aa0a5' })),
  M('marble-calacatta', 'stone', '#efebe3', 0.1, 0, 0.1, S('marble', [1.8, 1.8], { color: '#f3f0ea', second: '#b49a6c', strong: 1, veins: 1 })),
  M('marble-nero', 'stone', '#242325', 0.1, 0, 0.1, S('marble', [1.6, 1.6], { color: '#1e1e20', second: '#cfcdc8', strong: .7 })),
  M('marble-green', 'stone', '#274b3e', 0.1, 0, 0.1, S('marble', [1.6, 1.6], { color: '#23483b', second: '#a9c4b2', strong: .6 })),
  M('marble-emperador', 'stone', '#5f4436', 0.1, 0, 0.1, S('marble', [1.4, 1.4], { color: '#5b4032', second: '#cbb193', strong: .7 })),
  M('onyx-honey', 'stone', '#deab62', 0.06, 0, 0.05, S('marble', [1.2, 1.2], { color: '#dca75c', second: '#fbe7bd', strong: 1, veins: 3 })),
  M('granite-black', 'stone', '#38393c', 0.16, 0, 0.1, S('granite', [.8, .8], { color: '#2b2c2e', second: '#8d9095', third: '#111214', rough: .16 })),
  M('granite-white', 'stone', '#c0bdb8', 0.2, 0, 0.1, S('granite', [.8, .8], { color: '#cfccc6', second: '#5c5a58', third: '#f2f0ec' })),
  M('granite-pink', 'stone', '#ac8476', 0.2, 0, 0.1, S('granite', [.8, .8], { color: '#b98a7a', second: '#4a4242', third: '#e2c4b6' })),
  M('terrazzo-light', 'stone', '#e3ddd3', 0.18, 0, 0.1, S('terrazzo', [.9, .9], { color: '#e9e5dc' })),
  M('terrazzo-dark', 'stone', '#444546', 0.18, 0, 0.1, S('terrazzo', [.9, .9], { color: '#3a3b3d', chips: ['#d8d2c6', '#8f8a82', '#b08d6a', '#5d6568', '#efece5'] })),
  M('stone-crazy', 'stone', '#979084', 0.85, 0, 0.7, C([2, 2], { style: 'crazy', cells: 6, tones: ['#9d9688', '#8a8478', '#aea695', '#7d7a73'], mortar: '#b9b1a2', joint: .09 })),
  M('stone-ledger', 'stone', '#877f72', 0.9, 0, 1, L('random', [.32, .045], { cols: 4, rows: 28, tones: ['#8c8478', '#a39a8b', '#736d64', '#b5a994'], color: '#8c8478', mortar: '#3f3b36', joint: .004, vary: .2, skin: 'slate', bevel: .008 })),
  M('stone-ashlar', 'stone', '#aba08a', 0.85, 0, 0.8, L('modular', [.15, .1], { cols: 10, rows: 15, sizes: [[2, 1], [3, 1], [3, 2], [2, 2], [4, 2], [1, 1]], tones: ['#b3a78f', '#a39781', '#c2b7a0'], color: '#b3a78f', mortar: '#8d8472', joint: .012, vary: .16, skin: 'stone', bevel: .01 })),
  M('stone-basalt', 'stone', '#494b4d', 0.7, 0, 0.5, L('running', [.6, .3], { cols: 2, rows: 4, color: '#4a4c4e', mortar: '#393a3c', joint: .004, vary: .14, skin: 'stone' })),
  M('stone-river', 'stone', '#736e66', 0.5, 0, 1, C([.8, .8], { style: 'pebble', cells: 12, tones: ['#8c8a85', '#b1a999', '#6d6f70', '#cfc8ba', '#9a8571'], mortar: '#4e4a44', joint: .1 })),

  // tile
  M('tile-subway-white', 'tile', '#eae9e4', 0.12, 0, 0.4, L('running', [.153, .078], { cols: 6, rows: 12, color: '#efeeea', mortar: '#c9c6bf', joint: .003, vary: .04, skin: 'ceramic', bevel: .004 })),
  M('tile-subway-green', 'tile', '#3a6454', 0.1, 0, 0.4, L('running', [.153, .078], { cols: 6, rows: 12, color: '#2f5d4c', mortar: '#d7d3c9', joint: .003, vary: .2, skin: 'ceramic', bevel: .004 })),
  M('tile-subway-black', 'tile', '#2d2e30', 0.12, 0, 0.4, L('running', [.153, .078], { cols: 6, rows: 12, color: '#26272a', mortar: '#8d8b86', joint: .003, vary: .1, skin: 'ceramic', bevel: .004 })),
  M('tile-stack-blue', 'tile', '#5b7d92', 0.12, 0, 0.4, L('running', [.202, .067], { shift: 0, cols: 5, rows: 15, color: '#53788f', mortar: '#dad7cf', joint: .002, vary: .16, skin: 'ceramic', bevel: .003 })),
  M('tile-herring-white', 'tile', '#e8e6e0', 0.14, 0, 0.4, L('herring', [.225, .075], { turn45: true, rows: 6, color: '#eceae4', mortar: '#bdb9b0', joint: .003, vary: .05, skin: 'ceramic', bevel: .003 })),
  M('tile-hex-white', 'tile', '#e6e4df', 0.2, 0, 0.3, L('hex', [.152], { cols: 6, rows: 6, color: '#ebe9e4', mortar: '#aeaaa2', joint: .003, vary: .05, skin: 'ceramic' })),
  M('tile-hex-mixed', 'tile', '#a5a29e', 0.3, 0, 0.3, L('hex', [.202], { cols: 6, rows: 6, tones: ['#e4e0d8', '#b9b5ad', '#83827f', '#4c4d4f'], color: '#b9b5ad', mortar: '#d1cdc4', joint: .003, vary: .04, skin: 'ceramic' })),
  M('tile-hex-terracotta', 'tile', '#ae6a4d', 0.65, 0, 0.4, L('hex', [.2], { cols: 6, rows: 6, color: '#b3694a', mortar: '#cabba7', joint: .006, vary: .26, skin: 'brick' })),
  M('tile-octagon', 'tile', '#cccac5', 0.2, 0, 0.3, L('octagon', [.152], { cols: 5, rows: 5, dot: .28, color: '#ebe9e3', second: '#26272a', mortar: '#b6b2a9', joint: .003, vary: .04, skin: 'ceramic' })),
  M('tile-penny', 'tile', '#cac8c2', 0.15, 0, 0.5, L('penny', [.028], { cols: 18, rows: 20, color: '#e8e6e0', mortar: '#8f8c86', joint: .003, vary: .06, skin: 'ceramic', bevel: .003 })),
  M('tile-scales', 'tile', '#508a8a', 0.12, 0, 0.4, L('scales', [.13, .065], { cols: 6, rows: 12, tones: ['#4f8f8f', '#3f7c80', '#6aa5a0', '#2f6a70'], color: '#4f8f8f', mortar: '#d9d6cc', joint: .003, vary: .08, skin: 'ceramic', shadow: .002 })),
  M('tile-checker', 'tile', '#888887', 0.14, 0, 0.2, L('running', [.3, .3], { shift: 0, cols: 4, rows: 4, checker: true, color: '#ecebe7', second: '#242527', mortar: '#8b8984', joint: .003, vary: .04, skin: 'ceramic' })),
  M('tile-marble-60', 'tile', '#e7e6e4', 0.1, 0, 0.1, L('running', [.6, .6], { shift: 0, cols: 3, rows: 3, color: '#eeedea', vein: '#9b9fa3', mortar: '#cfcdc8', joint: .002, vary: .03, skin: 'marble', bevel: 0 })),
  M('tile-grey-120', 'tile', '#989691', 0.35, 0, 0.2, L('running', [1.2, .6], { shift: .5, cols: 2, rows: 4, color: '#9a9893', mortar: '#85837e', joint: .003, vary: .05, skin: 'concrete', bevel: 0 })),
  M('tile-mosaic-pool', 'tile', '#6aa6ba', 0.12, 0, 0.4, L('running', [.025, .025], { shift: 0, cols: 20, rows: 20, tones: ['#2f84a6', '#4fa3bf', '#7dc0d2', '#256d8f', '#a5d5de'], color: '#4fa3bf', mortar: '#d6dedd', joint: .002, vary: .08, skin: 'ceramic', bevel: .002 })),
  M('tile-mosaic-stone', 'tile', '#b8a88f', 0.4, 0, 0.4, L('running', [.03, .03], { shift: 0, cols: 18, rows: 18, tones: ['#c9b899', '#a8957a', '#e0d3ba', '#8a7760', '#b9a488'], color: '#c9b899', mortar: '#d8cfbd', joint: .002, vary: .08, skin: 'ceramic', bevel: .002 })),
  M('tile-zellige', 'tile', '#d0cfc2', 0.08, 0, 0.8, L('running', [.1, .1], { shift: 0, cols: 10, rows: 10, tones: ['#d9d6c9', '#cbc9ba', '#e6e3d8', '#bfc2b4'], color: '#d9d6c9', mortar: '#b8b3a4', joint: .002, vary: .12, skin: 'ceramic', uneven: .3, bevel: .003 })),
  M('tile-finger', 'tile', '#b9785d', 0.2, 0, 0.5, L('running', [.145, .022], { shift: 0, cols: 4, rows: 26, color: '#b86f52', mortar: '#d9cdbd', joint: .002, vary: .26, skin: 'ceramic', bevel: .003 })),

  // wood
  M('wood-herring-oak', 'wood', '#a27b53', 0.45, 0, 0.25, L('herring', [.6, .1], { turn45: true, rows: 6, color: '#bd9162', mortar: '#5b4029', joint: .0015, vary: .22, skin: 'wood', bevel: .002 })),
  M('wood-herring-walnut', 'wood', '#62422d', 0.42, 0, 0.25, L('herring', [.6, .1], { turn45: true, rows: 6, color: '#6f4b34', mortar: '#2c1d14', joint: .0015, vary: .26, skin: 'wood', bevel: .002 })),
  M('wood-herring-grey', 'wood', '#8d8479', 0.5, 0, 0.25, L('herring', [.6, .1], { turn45: true, rows: 6, color: '#a49b8e', mortar: '#5d564d', joint: .0015, vary: .2, skin: 'wood', bevel: .002 })),
  M('wood-chevron-oak', 'wood', '#ae885e', 0.45, 0, 0.25, L('chevron', [.6, .1], { rows: 8, color: '#c69c6c', mortar: '#5b4029', joint: .0015, vary: .18, skin: 'wood', bevel: .002 })),
  M('wood-basket', 'wood', '#9b6e43', 0.45, 0, 0.25, L('basket', [.45, .09], { color: '#b27f4e', mortar: '#4f3724', joint: .0015, vary: .24, skin: 'wood', bevel: .002 })),
  M('wood-versailles', 'wood', '#916941', 0.42, 0, 0.25, L('versailles', [.9, .1], { cols: 2, rows: 2, color: '#a97b4d', mortar: '#45301f', joint: .002, vary: .22, skin: 'wood', bevel: .002 })),
  M('wood-boards-oak', 'wood', '#ad885e', 0.5, 0, 0.3, L('random', [1.1, .14], { cols: 2, rows: 12, color: '#c0986a', mortar: '#5a4028', joint: .002, vary: .22, skin: 'wood', bevel: .002 })),
  M('wood-boards-dark', 'wood', '#442e21', 0.45, 0, 0.3, L('random', [1.1, .14], { cols: 2, rows: 12, color: '#4c3426', mortar: '#1d130d', joint: .002, vary: .26, skin: 'wood', bevel: .002 })),
  M('wood-boards-white', 'wood', '#c8beaf', 0.5, 0, 0.3, L('random', [1.1, .14], { cols: 2, rows: 12, color: '#ddd3c4', mortar: '#8f8473', joint: .002, vary: .1, skin: 'wood', bevel: .002 })),
  M('wood-barn', 'wood', '#776959', 0.85, 0, 0.8, L('random', [.9, .16], { cols: 2, rows: 10, tones: ['#8a7a68', '#6f6153', '#a08c75', '#7b7368'], color: '#8a7a68', mortar: '#241d17', joint: .006, vary: .2, skin: 'wood', figure: 1.3, bevel: .005 })),
  M('wood-veneer-oak', 'wood', '#b79266', 0.42, 0, 0.15, S('veneer', [1.2, 1.2], { color: '#c49e70', second: '#8d6840' })),
  M('wood-veneer-walnut', 'wood', '#6b4833', 0.4, 0, 0.15, S('veneer', [1.2, 1.2], { color: '#785139', second: '#3c261a', lines: 7 })),
  M('wood-veneer-ash', 'wood', '#cfbc9b', 0.42, 0, 0.15, S('veneer', [1.2, 1.2], { color: '#dcc9a8', second: '#b39a72', lines: 11 })),
  M('wood-veneer-wenge', 'wood', '#342721', 0.4, 0, 0.15, S('veneer', [1.2, 1.2], { color: '#3b2c25', second: '#17100d', lines: 14, arch: .06 })),
  M('wood-slats-oak', 'wood', '#7e6448', 0.45, 0, 1.2, P('slats', [.6, .6], { count: 15, width: .62, color: '#c0976a', second: '#1f1b18', vary: .14 })),
  M('wood-slats-walnut', 'wood', '#442f22', 0.45, 0, 1.2, P('slats', [.6, .6], { count: 15, width: .62, color: '#6d4934', second: '#120f0d', vary: .16 })),
  M('wood-deck-teak', 'wood', '#9c6f46', 0.6, 0, 0.7, P('boards', [1.2, 1.2], { count: 8, width: .05, across: true, grain: true, color: '#a5754a', vary: .2 })),
  M('wood-osb', 'wood', '#bf9b62', 0.75, 0, 0.4, S('osb', [1.2, 1.2], { color: '#d2aa6c' })),
  M('wood-cork', 'wood', '#ae8154', 0.85, 0, 0.4, S('cork', [.6, .6], { color: '#bd8c5b' })),
  M('wood-bamboo', 'wood', '#bea06d', 0.45, 0, 0.3, L('running', [.32, .02], { shift: .5, cols: 2, rows: 32, color: '#d0b079', mortar: '#a3834e', joint: .0008, vary: .16, skin: 'wood', bevel: 0 })),

  // paving
  M('paver-running', 'paving', '#958f86', 0.9, 0, 0.6, L('running', [.2, .1], { cols: 6, rows: 12, tones: ['#9b958c', '#8a857d', '#a9a298'], color: '#9b958c', mortar: '#6c675f', joint: .004, vary: .1, skin: 'concrete', bevel: .006 })),
  M('paver-herring-grey', 'paving', '#89857e', 0.9, 0, 0.6, L('herring', [.2, .1], { tones: ['#8f8b84', '#7f7b75', '#9e9991'], color: '#8f8b84', mortar: '#5f5b54', joint: .004, vary: .1, skin: 'concrete', bevel: .006 })),
  M('paver-herring-red', 'paving', '#9f5d49', 0.9, 0, 0.6, L('herring', [.2, .1], { tones: ['#a45c47', '#8f4e3c', '#b36c56'], color: '#a45c47', mortar: '#6b5a4f', joint: .004, vary: .1, skin: 'concrete', bevel: .006 })),
  M('paver-basket', 'paving', '#9f7560', 0.9, 0, 0.6, L('basket', [.2, .1], { color: '#a0755f', mortar: '#6a5c52', joint: .004, vary: .24, skin: 'concrete', bevel: .006 })),
  M('paver-slab', 'paving', '#adaaa3', 0.9, 0, 0.4, L('running', [.4, .4], { shift: 0, cols: 4, rows: 4, color: '#b1aea7', mortar: '#8a867e', joint: .005, vary: .1, skin: 'concrete', bevel: .004 })),
  M('paver-modular', 'paving', '#a19a8d', 0.9, 0, 0.5, L('modular', [.15, .15], { cols: 10, rows: 10, sizes: [[1, 1], [2, 1], [2, 2], [3, 2], [1, 2]], tones: ['#a8a294', '#968f82', '#b8b1a2'], color: '#a8a294', mortar: '#736d62', joint: .005, vary: .08, skin: 'concrete', bevel: .006 })),
  M('paver-hex', 'paving', '#9c978e', 0.9, 0, 0.5, L('hex', [.25], { cols: 5, rows: 6, tones: ['#a39e95', '#918c84', '#b3aea5'], color: '#a39e95', mortar: '#6e6a62', joint: .005, vary: .08, skin: 'concrete', bevel: .006 })),
  M('paver-setts', 'paving', '#5d5b59', 0.8, 0, 1, C([1.2, 1.2], { style: 'cobble', cells: 12, tones: ['#7e7c79', '#6b6a69', '#94908a', '#5c5c5e'], mortar: '#45423d', joint: .12 })),
  M('paver-fan', 'paving', '#75726d', 0.8, 0, 0.9, L('setts', [1.2, .1], { cols: 1, rows: 12, tones: ['#84817c', '#716f6c', '#98948d'], color: '#84817c', mortar: '#4a4741', joint: .012, vary: .14, skin: 'stone', bevel: .014 })),
  M('paver-turf', 'paving', '#8b9476', 0.9, 0, 0.8, H('turf', [1.2, 1.2], { count: 12, color: '#aaa69d', second: '#5f7d3c' })),
  M('paver-tactile-dots', 'paving', '#d0a536', 0.8, 0, 0.8, H('studs', [.6, .6], { count: 12, color: '#e0b13a' })),
  M('paver-tactile-lines', 'paving', '#d0a536', 0.8, 0, 0.8, H('ribs', [.6, .6], { count: 8, color: '#e0b13a' })),
  M('asphalt', 'paving', '#494949', 0.95, 0, 0.5, S('asphalt', [2, 2], { color: '#4a4a4b', second: '#8d8b88' })),
  M('asphalt-new', 'paving', '#2c2c2e', 0.9, 0, 0.5, S('asphalt', [2, 2], { color: '#2d2d2f', second: '#5f5e5d' })),

  // roofing
  M('roof-pantile-red', 'roofing', '#8b462e', 0.75, 0, 1, P('pantile', [1.6, 1.6], { count: 8, rows: 5, color: '#b0583a', vary: .24 })),
  M('roof-pantile-dark', 'roofing', '#3c3837', 0.7, 0, 1, P('pantile', [1.6, 1.6], { count: 8, rows: 5, color: '#4b4745', vary: .16 })),
  M('roof-plain-tile', 'roofing', '#854732', 0.8, 0, 0.8, L('scales', [.17, .1], { square: true, cols: 9, rows: 16, tones: ['#9c5138', '#86432e', '#b06448'], color: '#9c5138', mortar: '#3c241b', joint: .004, vary: .14, skin: 'brick' })),
  M('roof-beaver', 'roofing', '#944f37', 0.8, 0, 0.8, L('scales', [.18, .14], { cols: 8, rows: 10, tones: ['#a9583c', '#944b33', '#bb6b4d'], color: '#a9583c', mortar: '#3c241b', joint: .004, vary: .12, skin: 'brick' })),
  M('roof-slate', 'roofing', '#4b5258', 0.6, 0, 0.7, L('scales', [.25, .2], { square: true, cols: 7, rows: 8, tones: ['#4d545b', '#5b6269', '#424950'], color: '#4d545b', mortar: '#1f2326', joint: .003, vary: .14, skin: 'slate' })),
  M('roof-metaltile-red', 'roofing', '#7d2e23', 0.35, 0.2, 1, P('metaltile', [1.05, 1.05], { count: 6, rows: 3, color: '#8e3428' })),
  M('roof-metaltile-brown', 'roofing', '#412b21', 0.35, 0.2, 1, P('metaltile', [1.05, 1.05], { count: 6, rows: 3, color: '#4a3126' })),
  M('roof-corrugated', 'roofing', '#979b9d', 0.35, 0.7, 1, P('wave', [1.52, 1.52], { count: 20, color: '#a9adaf' })),
  M('roof-trapeze', 'roofing', '#3a5160', 0.4, 0.3, 1, P('trapeze', [1.6, 1.6], { count: 8, color: '#3f5868' })),
  M('roof-seam-red', 'roofing', '#883a2d', 0.4, 0.4, 0.5, { kind: 'seam', color: '#8a3b2e', panels: 4, size: [2, 2] }),
  M('roof-seam-graphite', 'roofing', '#393c3f', 0.4, 0.5, 0.5, { kind: 'seam', color: '#3a3d40', panels: 4, size: [2, 2] }),
  M('roof-thatch', 'roofing', '#8f7950', 0.97, 0, 1, S('thatch', [2, 2], { color: '#a48a5c' })),

  // siding
  M('siding-batten-white', 'siding', '#e6e3dc', 0.6, 0, 1, P('batten', [1.6, 1.6], { count: 5, color: '#e9e6df', vary: .03 })),
  M('siding-batten-black', 'siding', '#2a2826', 0.65, 0, 1, P('batten', [1.6, 1.6], { count: 5, grain: true, color: '#2c2a28', vary: .1 })),
  M('siding-larch', 'siding', '#aa7849', 0.65, 0, 0.8, P('boards', [1.4, 1.4], { count: 10, grain: true, color: '#b98350', vary: .24 })),
  M('siding-charred', 'siding', '#24221d', 0.85, 0, 0.9, P('boards', [1.4, 1.4], { count: 9, grain: true, color: '#26241f', vary: .3 })),
  M('siding-log', 'siding', '#8a643d', 0.7, 0, 1.4, P('log', [2, 2], { count: 9, across: true, color: '#b07f4e', vary: .2 })),
  M('siding-louver', 'siding', '#54575a', 0.5, 0.2, 1, P('louver', [1.2, 1.2], { count: 12, across: true, color: '#5a5e61' })),
  M('siding-panel-white', 'siding', '#dcdcd9', 0.4, 0.1, 0.4, P('panel', [2.4, 2.4], { count: 2, rows: 4, joint: .02, open: true, color: '#e8e8e5', vary: .03 })),
  M('siding-panel-graphite', 'siding', '#404447', 0.4, 0.2, 0.4, P('panel', [2.4, 2.4], { count: 2, rows: 4, joint: .02, open: true, color: '#45494d', second: '#141516', vary: .05 })),
  M('siding-fibre', 'siding', '#b5b0a6', 0.85, 0, 0.4, P('panel', [2.4, 2.4], { count: 4, rows: 2, joint: .008, open: true, cloud: true, color: '#b7b2a8', vary: .08 })),
  M('siding-corten', 'siding', '#934e2e', 0.85, 0.3, 0.4, P('panel', [2, 2], { count: 2, rows: 2, joint: .015, open: true, cloud: true, color: '#9a5230', second: '#20130c', vary: .16 })),

  // concrete
  M('concrete-boards', 'concrete', '#9f9b94', 0.9, 0, 0.8, P('boards', [1.6, 1.6], { count: 14, width: .02, across: true, grain: true, color: '#a9a59d', vary: .12 })),
  M('concrete-ando', 'concrete', '#b0ada7', 0.6, 0, 0.4, P('panel', [3.6, 3.6], { count: 2, rows: 4, joint: .01, ties: 2, cloud: true, color: '#b4b1ab', vary: .06 })),
  M('concrete-washed', 'concrete', '#a49d92', 0.92, 0, 0.8, S('washed', [.8, .8], { color: '#a59f94' })),
  M('concrete-rammed', 'concrete', '#a47b57', 0.95, 0, 0.6, S('rammed', [1.6, 1.6], { color: '#b98f66', second: '#8f6748' })),

  // finish
  M('plaster-bark', 'finish', '#d5cec1', 0.95, 0, 0.9, S('bark', [1, 1], { color: '#dfd8ca' })),
  M('plaster-venetian', 'finish', '#d0c5b3', 0.22, 0, 0.1, S('plaster', [2, 2], { color: '#cfc4b2' })),
  M('plaster-clay', 'finish', '#b28462', 0.95, 0, 0.5, { kind: 'stucco', color: '#b98a66', size: [1, 1] }),
  M('plaster-microcement', 'finish', '#9e9a93', 0.5, 0, 0.1, S('plaster', [2.4, 2.4], { color: '#9d9992', rough: .5 })),
  M('wallpaper-stripe', 'finish', '#cdc2ae', 0.9, 0, 0, W('stripe', [.5, .5], { threads: 160, stripes: 4, color: '#e6ddcd', second: '#cdbfa8', third: '#b3a283' })),
  M('wallpaper-geo', 'finish', '#475950', 0.9, 0, 0, D('circles', [.6, .6], { count: 4, width: .006, color: '#24434a', ink: '#c9a964' })),
  M('panel-wave', 'finish', '#d0cec8', 0.5, 0, 1.2, P('wave', [.6, .6], { count: 8, color: '#e9e6df', rough: .5 })),

  // textile
  M('carpet-grey', 'textile', '#666669', 0.98, 0, 0.6, W('carpet', [.4, .4], { threads: 64, color: '#86868a', second: '#6d6d72' })),
  M('carpet-beige', 'textile', '#9e907a', 0.98, 0, 0.6, W('carpet', [.4, .4], { threads: 64, color: '#cbb99e', second: '#b7a487' })),
  M('carpet-blue', 'textile', '#273d52', 0.98, 0, 0.6, W('carpet', [.4, .4], { threads: 64, color: '#34506b', second: '#27405a' })),
  M('carpet-kilim', 'textile', '#765553', 0.95, 0, 0.4, W('kilim', [1.2, 1.2], { threads: 192, color: '#8d2b27', second: '#1f3350', third: '#e2cfa3' })),
  M('fabric-linen', 'textile', '#cabda6', 0.95, 0, 0.5, W('plain', [.12, .12], { threads: 48, color: '#d8ccb6', second: '#cbbda3' })),
  M('fabric-canvas', 'textile', '#6f7d7a', 0.95, 0, 0.5, W('plain', [.16, .16], { threads: 40, color: '#7b8a86', second: '#6c7b78' })),
  M('fabric-denim', 'textile', '#617791', 0.95, 0, 0.4, W('twill', [.12, .12], { threads: 56, color: '#3a5475', second: '#8fa3b8' })),
  M('fabric-tweed', 'textile', '#847d72', 0.95, 0, 0.5, W('tweed', [.16, .16], { threads: 64, color: '#4a4540', second: '#c8bfae' })),
  M('fabric-plaid', 'textile', '#6d493b', 0.95, 0, 0.4, W('plaid', [.32, .32], { threads: 96, color: '#8c2f2b', second: '#23392f', third: '#d9c48f' })),
  M('leather-brown', 'textile', '#653d24', 0.45, 0, 0.5, S('leather', [.3, .3], { color: '#7a4a2c' })),
  M('leather-black', 'textile', '#201d1d', 0.4, 0, 0.5, S('leather', [.3, .3], { color: '#262322' })),

  // ground
  M('ground-soil', 'ground', '#6f523a', 0.97, 0, 0.7, S('soil', [2, 2], { color: '#6d4f37', second: '#a48a6d' })),
  M('ground-sand', 'ground', '#d0b98f', 0.95, 0, 0.5, S('sand', [2, 2], { color: '#d8c094' })),
  M('ground-mulch', 'ground', '#492c1d', 0.97, 0, 1, S('mulch', [.9, .9], { color: '#7a4a30' })),
  M('ground-pebbles', 'ground', '#a7a39a', 0.6, 0, 1, C([1, 1], { style: 'pebble', cells: 20, tones: ['#e6e2d9', '#d4cfc4', '#f0ede6', '#bfb9ad'], mortar: '#847d71', joint: .08 })),
  M('ground-moss', 'ground', '#627d35', 0.97, 0, 0.8, S('moss', [1.2, 1.2], { color: '#5d7a33', second: '#93a04c' })),
  M('ground-hedge', 'ground', '#40602b', 0.8, 0, 1, S('leaves', [.8, .8], { color: '#4d7a35', second: '#86a64f' })),
  M('ground-ivy', 'ground', '#294a29', 0.75, 0, 1, S('leaves', [1.2, 1.2], { color: '#2f5a33', second: '#5d8a4c' })),
  M('water-sea', 'ground', '#2f667a', 0.05, 0, 0.5, S('water', [4, 4], { color: '#2b6276', second: '#a6cfd6', strong: .2 })),
  M('water-pool', 'ground', '#6fc1d4', 0.05, 0, 0.5, S('water', [2.4, 2.4], { color: '#57b3c9', second: '#e6fafb', strong: .75 })),
  M('snow', 'ground', '#eceff2', 0.85, 0, 0.4, S('snow', [3, 3], { color: '#f1f4f7' })),

  // metal
  M('metal-chequer', 'metal', '#8d9093', 0.35, 0.9, 1, H('plate', [.3, .3], { count: 10, color: '#a5a9ac' })),
  M('metal-perforated', 'metal', '#848789', 0.4, 0.8, 0.8, H('holes', [.12, .12], { count: 10, hole: .23, color: '#b9bcbe' })),
  M('metal-perforated-dark', 'metal', '#292c2e', 0.5, 0.6, 0.8, H('holes', [.24, .24], { count: 10, hole: .25, color: '#3d4144', second: '#0c0d0e' })),
  M('metal-expanded', 'metal', '#3b3d3f', 0.45, 0.8, 1, H('mesh', [.4, .4], { count: 10, color: '#9ea3a6', second: '#17181a' })),
  M('metal-grating', 'metal', '#343637', 0.5, 0.8, 1, H('grating', [.36, .36], { count: 12, color: '#a4a8aa', second: '#141516' })),
  M('metal-brushed', 'metal', '#b9bcbf', 0.32, 1, 0.1, S('brushed', [.6, .6], { color: '#b9bcbf' })),
  M('metal-brass', 'metal', '#c6a15a', 0.3, 1, 0.1, S('brushed', [.6, .6], { color: '#c6a15a' })),
  M('metal-galvanised', 'metal', '#aaafb2', 0.45, 0.9, 0.1, S('spangle', [.4, .4], { color: '#aeb3b6' })),
  M('metal-rust', 'metal', '#7d4328', 0.9, 0.3, 0.4, S('rust', [1.4, 1.4], { color: '#8b4a2b', second: '#3f2519' })),
  M('metal-patina', 'metal', '#6da18f', 0.65, 0.4, 0.3, S('patina', [1.6, 1.6], { color: '#6ea392', second: '#4a6a58' })),

  // pattern
  M('pattern-rows', 'pattern', '#f7f7f7', 0.9, 0, 0, D('rows', [.8, .8], { count: 8, color: '#ffffff' })),
  M('pattern-diagonal', 'pattern', '#f1f1f1', 0.9, 0, 0, D('diagonal', [.8, .8], { count: 8, color: '#ffffff' })),
  M('pattern-double', 'pattern', '#f1f1f1', 0.9, 0, 0, D('double', [.8, .8], { count: 8, color: '#ffffff' })),
  M('pattern-ruled', 'pattern', '#f4f4f4', 0.9, 0, 0, D('ruled', [.8, .8], { count: 8, color: '#ffffff' })),
  M('pattern-grid', 'pattern', '#efefef', 0.9, 0, 0, D('grid', [.8, .8], { count: 8, color: '#ffffff' })),
  M('pattern-graph', 'pattern', '#ebf0f6', 0.9, 0, 0, D('graph', [.8, .8], { count: 16, color: '#ffffff', ink: '#3b6ea5' })),
  M('pattern-cross', 'pattern', '#e4e4e4', 0.9, 0, 0, D('cross', [.8, .8], { count: 8, color: '#ffffff' })),
  M('pattern-dashes', 'pattern', '#fafafa', 0.9, 0, 0, D('dashes', [.8, .8], { count: 8, color: '#ffffff' })),
  M('pattern-dots', 'pattern', '#f5f5f5', 0.9, 0, 0, D('dots', [.8, .8], { count: 8, dot: .12, color: '#ffffff' })),
  M('pattern-dots-big', 'pattern', '#e9cec1', 0.9, 0, 0, D('dots', [.8, .8], { count: 6, dot: .27, color: '#f3efe6', ink: '#c65f45' })),
  M('pattern-plus', 'pattern', '#f8f8f8', 0.9, 0, 0, D('plus', [.8, .8], { count: 8, color: '#ffffff' })),
  M('pattern-checker', 'pattern', '#959595', 0.9, 0, 0, D('checker', [.8, .8], { count: 8, color: '#ffffff' })),
  M('pattern-triangles', 'pattern', '#e2e2e2', 0.9, 0, 0, D('triangles', [.8, 1.3856406], { count: 8, color: '#ffffff' })),
  M('pattern-hex', 'pattern', '#eeeeee', 0.9, 0, 0, I('hex', [.12], { cols: 6, rows: 6 })),
  M('pattern-brick', 'pattern', '#ececec', 0.9, 0, 0, I('running', [.26, .075], { cols: 4, rows: 12 })),
  M('pattern-herring', 'pattern', '#eeeeee', 0.9, 0, 0, I('herring', [.24, .08], {})),
  M('pattern-basket', 'pattern', '#f1f1f1', 0.9, 0, 0, I('basket', [.3, .1], {})),
  M('pattern-scales', 'pattern', '#f4f4f4', 0.9, 0, 0, I('scales', [.16, .08], { cols: 6, rows: 12, shadow: 0 })),
  M('pattern-zigzag', 'pattern', '#ebebeb', 0.9, 0, 0, D('zigzag', [.8, .8], { count: 8, width: .006, color: '#ffffff' })),
  M('pattern-wave', 'pattern', '#f4f4f4', 0.9, 0, 0, D('wave', [.8, .8], { count: 8, color: '#ffffff' })),
  M('pattern-circles', 'pattern', '#e6e6e6', 0.9, 0, 0, D('circles', [.8, .8], { count: 4, color: '#ffffff' })),
  M('pattern-insulation', 'pattern', '#f0f0f0', 0.9, 0, 0, D('batt', [.8, .2], { count: 8, color: '#ffffff' })),
  M('pattern-earth', 'pattern', '#f4f4f4', 0.9, 0, 0, D('earth', [.8, .8], { count: 8, color: '#ffffff' })),
  M('pattern-concrete', 'pattern', '#fbfbfb', 0.9, 0, 0, D('concrete', [.8, .8], { count: 9, color: '#ffffff' })),
];
