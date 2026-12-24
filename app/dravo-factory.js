/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo-factory.js — the feature 'studios': Dravo's separate studios in Dravo: Dravo Factory, Dravo Kitchen and Dravo Render.
 * Where an add-on package does a studio's work in the model's own scene (app/dravo/addons: factory, render, sculpt), the
 * studio is only a command of the Addon menu.
 * The 3DGEN-Factory studio (doors, windows, facades, stairs, furniture, kitchens, with production lists, drawings,
 * prices, orders) runs on its own origin (devshell/serve.mjs starts it from DRAVO_FACTORY_DIR; its look and name are
 * Dravo's: devshell/factory/vite.dravo.mjs + app/dravo-factory-embed.{js,css}). Here it is two views in the view switch,
 * Factory and Kitchen, each a frame over the work area, with Dravo's loader while it starts. Dravo Render (the 3DGEN Render
 * Studio: the real-time WebGPU world and the AI render; DRAVO_RENDER_DIR, devshell/render/vite.dravo.mjs) is a third view,
 * on its own server and origin, the same way. Dravo Sculpt (the Mesh Editor web component, vendored; devshell/sculpt/,
 * app/dravo-sculpt-*.js) is a fourth: digital clay, the model's objects sent to it and the sculpture back. Dravo's theme and language
 * go to it by message (bridge version PROTO); nothing here reaches into its page.
 *   api (provide): open(which) · close() · status() · post(which, msg)
 */
import { dravo } from './dravo/kernel.js';
import * as S from './dravo/shape-read.js';
import { exportGltf } from './io/gltf-write.js';

const PROTO = 1;
const STUDIOS = {
  factory: { server: 'factory', path: '', label: 'Factory', name: 'Dravo Factory', ico: 'bim-view-factory', title: 'Dravo Factory: qapı, pəncərə, fasad, pilləkən, mebel — istehsal siyahısı, çertyoj, qiymət, sifariş' },
  kitchen: { server: 'factory', path: 'kitchen.html', label: 'Kitchen', name: 'Dravo Kitchen', ico: 'bim-view-kitchen', title: 'Dravo Kitchen: mətbəx layihəsi, modullar, istehsal və qiymət' },
  renderstudio: { server: 'render', path: '', label: 'Render Studio', name: 'Dravo Render', ico: 'render', title: 'Dravo Render: modeli real dünya içində (şəhər, meşə, dağ, dəniz) real-vaxt WebGPU və AI ilə render edin' },
  sculpt: { server: 'sculpt', path: '', label: 'Sculpt', name: 'Dravo Sculpt', ico: 'inflate', title: 'Dravo Sculpt: rəqəmsal gil — fırçalarla yonun, sonra Dravo modelinə qaytarın' },
};
/** The studios' servers (devshell/serve.mjs: /api/studio/<server>/start, /api/dravo/status). */
const SERVERS = { factory: 'Dravo Factory', render: 'Dravo Render', sculpt: 'Dravo Sculpt' };
const WHY_SCULPT = {
  'not-fetched': 'Dravo Sculpt faylları yüklənməyib: bir dəfə "node devshell/fetch-dravo-rt.mjs" işlədin.',
};
const WHY_RENDER = {
  'not-set': 'Dravo Render qoşulmayıb: .env-də DRAVO_RENDER_DIR (3DGEN Render Studio qovluğu) verin və serveri yenidən başladın.',
  'not-a-studio': 'DRAVO_RENDER_DIR-dəki qovluqda 3DGEN Render Studio tapılmadı (index.html, vite.config.js, src/main.js).',
  'no-node-modules': 'Dravo Render-in paketləri qurulmayıb: həmin qovluqda bir dəfə "npm install" işlədin.',
};
const WHY = {
  'not-set': 'Dravo Factory qoşulmayıb: .env-də DRAVO_FACTORY_DIR (3DGEN-Factory qovluğu) verin və serveri yenidən başladın.',
  'not-a-studio': 'DRAVO_FACTORY_DIR-dəki qovluqda 3DGEN-Factory tapılmadı (index.html, vite.config.js).',
  'no-node-modules': 'Dravo Factory-nin paketləri qurulmayıb: həmin qovluqda bir dəfə "npm install" işlədin.',
};

/** What the one Dravo AI is told about Dravo Factory and Dravo Kitchen (sent while they are set up). */
export const FACTORY_PROMPT = `## Dravo Factory and Dravo Kitchen
Dravo Factory is Dravo's joinery and furniture studio: doors, windows, curtain walls (facade), classical facades (classic), stairs and furniture, each a parametric product with its production list (parts, hardware, operations), workshop drawings, price and orders. Dravo Kitchen is its kitchen studio: room, layout I/L/U, island, module runs (back/left/right), appliances, style and materials, production list and price.
You drive both with the factory_* and kitchen_* tools; they open the studio on screen as they work, so the user sees each change.
- Start with factory_state / kitchen_state: they give the products, the controls the user sees now (path, type, range or options, current value) and the parameters. Set values only through the paths they list (factory_set values {"door.width": 1.0}; kitchen_set values {"layout": "L", "room.width": 4.2} in metres, or a whole style); set a slider's value in its own terms (value, min, max): the menu shows value × scale in shownUnit (door.width 0.9 with scale 1000 shows as 900 mm). Controls depend on each other: read the state again after big changes.
- A swatches control takes material ids: factory_materials lists them by category (wood, metal, glass…).
- For what the menus do not reach (a door's catalogue design, a furniture set, "make it look classic"), factory_command / kitchen_command give the studio's own assistant a short sentence in the user's language; check the state it returns.
- factory_production / kitchen_production give the parts, hardware, operations and the price. Prices are the factory's own price table (AZN); when it is still the example table (price.example true), say the price is an example.
- The model and the studios work both ways. factory_from_selection takes the selected BIM element (door, window, stairs…), sketch shape or group into Dravo Factory at its size; kitchen_from_selection turns a drawn shape (an I, L or U counter or a room rectangle, exact sizes; a rough block's height is the counter height) into a Dravo Kitchen. Then studio_to_model puts the result back where the selection was (same size and direction; the selection is hidden), or beside the model.
- So "draw an L counter 3 × 2.4 m and make it a kitchen": draw it with the model tools, select it, kitchen_from_selection, adjust with kitchen_set, then studio_to_model.
- dravo_view switches back to the model ("model") or to another view.`;

const VALUES = { type: 'object', description: 'Path → value, paths exactly as the state lists them.', additionalProperties: true };
/** Dravo AI's tools for Dravo Factory and Dravo Kitchen (registered while Dravo Factory is set up). */
export const FACTORY_TOOLS = [
  { name: 'factory_state', group: 'read', label: 'Dravo Factory: vəziyyət',
    description: "Open Dravo Factory and read it: the products (door, window, facade, classic, stairs, furniture), the active one, the controls its menus show now (path, type, min/max/unit or options, current value) and its parameters.",
    input_schema: { type: 'object', properties: {} } },
  { name: 'factory_materials', group: 'read', label: 'Dravo Factory: materiallar',
    description: 'The material ids a swatches control takes, by category (wood, metal, glass, …).',
    input_schema: { type: 'object', properties: { category: { type: 'string' } } } },
  { name: 'factory_set', group: 'edit', label: 'Dravo Factory: dəyiş',
    description: 'Switch the Dravo Factory product and/or set control values (paths from factory_state, e.g. {"door.width": 1.0, "stand.wallHeightMm": 3000}). Returns the new state.',
    input_schema: { type: 'object', properties: { product: { type: 'string', enum: ['door', 'window', 'facade', 'classic', 'stairs', 'furniture'] }, values: VALUES } } },
  { name: 'factory_command', group: 'edit', label: 'Dravo Factory: əmr',
    description: "Give Dravo Factory's own assistant one short sentence (a catalogue design, a furniture set, a style, 'open the drawing'), for what the controls do not reach. Returns the new state.",
    input_schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
  { name: 'factory_production', group: 'read', label: 'Dravo Factory: istehsal və qiymət',
    description: "The active Dravo Factory product's production list (parts with sizes in mm, hardware, operations) and its price (totals and lines, currency). open: also open that tab of the production workspace on screen.",
    input_schema: { type: 'object', properties: { open: { type: 'string', enum: ['parts', 'hardware', 'drawing', 'orders'] } } } },
  { name: 'kitchen_state', group: 'read', label: 'Dravo Kitchen: vəziyyət',
    description: 'Open Dravo Kitchen and read its project (room, layout, dims, runs with modules, island, style, appliances, lighting) and what it takes (layouts, style options, whole styles, module types with widths).',
    input_schema: { type: 'object', properties: {} } },
  { name: 'kitchen_set', group: 'edit', label: 'Dravo Kitchen: dəyiş',
    description: 'Change the Dravo Kitchen project: style (a whole style id), values (path → value, e.g. {"layout": "L", "room.width": 4.2, "island.enabled": true}, sizes in metres) or project (the whole project). Returns the new state.',
    input_schema: { type: 'object', properties: { style: { type: 'string' }, values: VALUES, project: { type: 'object' } } } },
  { name: 'kitchen_command', group: 'edit', label: 'Dravo Kitchen: əmr',
    description: "Give Dravo Kitchen's own assistant one short sentence (in the user's language). Returns what it changed and the new state.",
    input_schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
  { name: 'kitchen_production', group: 'read', label: 'Dravo Kitchen: istehsal və qiymət',
    description: "Dravo Kitchen's production list (parts, hardware, operations) and price.",
    input_schema: { type: 'object', properties: {} } },
  { name: 'factory_from_selection', group: 'edit', label: 'Seçimdən Dravo Factory-yə',
    description: "Take what is selected in the Dravo model (a BIM element such as a door or window, a sketch shape, a group) into Dravo Factory: the product (from the element's name, or `product`), at the element's width and height (and wall thickness for doors and windows). Its place is kept: studio_to_model then puts the product there.",
    input_schema: { type: 'object', properties: { product: { type: 'string', enum: ['door', 'window', 'facade', 'classic', 'stairs', 'furniture'] } } } },
  { name: 'kitchen_from_selection', group: 'edit', label: 'Eskizdən Dravo Kitchen-ə',
    description: "Turn the selected drawn shape (seen from above: an I, L or U counter, or a room rectangle; flat or a rough block whose height sets the counter height) into a Dravo Kitchen project with those sizes. Its place is kept: studio_to_model then puts the kitchen there.",
    input_schema: { type: 'object', properties: {} } },
  { name: 'studio_to_model', group: 'edit', label: 'Dravo modelinə gətir',
    description: "Bring the product of Dravo Factory (studio 'factory') or the kitchen of Dravo Kitchen ('kitchen') into the Dravo model as an editable group, and switch to the model. place 'same' (default): where the selection it came from was (factory_from_selection / kitchen_from_selection), same size and direction, and that selection is hidden; with no such selection, or place 'beside': next to the model.",
    input_schema: { type: 'object', properties: { studio: { type: 'string', enum: ['factory', 'kitchen'] }, place: { type: 'string', enum: ['same', 'beside'] } }, required: ['studio'] } },
];

/** What the one Dravo AI is told about Dravo Render (sent while it is set up). */
export const RENDER_PROMPT = `## Dravo Render
Dravo Render is Dravo's presentation studio: the Dravo model in a real world (environments blank, park (a real city park), urban, village (a beach with its pier and fishing village), seaside, forest, mountain), lit in real time with WebGPU (sun, sky, time of day, weather, lenses), with previews, final renders, camera paths and videos. Its view in the switch is "renderstudio"; the render_* tools open it on screen as they work.
- render_send_model first: it puts the current Dravo model (in metres) into the scene, at the chosen environment's render stand (the model sent before goes). Send it again after the model changes.
- render_state gives the settings as the studio's panel has them ("Tab / Folder / Label | kind | now"), the camera, the time of day, the environment and the models. Change settings only through those paths (render_set: [{path, value}], several at once; a time of day is hours 0..24; render_press: a button or a preset).
- render_camera: go to front, back, right, left, drone1, drone2; keyframes; preview the paths; orbit the stand; stop. render_environment flies to an environment.
- render_picture makes a still (preview 1280 px, or final 3840 px) and saves it to the user's computer. The studio's own Render window (render_open) also has videos and the AI render (an image service set up for the studio itself; if it is not set up, it says so).
- The first opening builds the world (a minute or more on a slow GPU): the tools wait for it.`;

export const RENDER_TOOLS = [
  { name: 'render_state', group: 'read', label: 'Dravo Render: vəziyyət',
    description: "Dravo Render's settings (path | kind | current value), camera, time of day, environment, and the models in its scene.",
    input_schema: { type: 'object', properties: {} } },
  { name: 'render_send_model', group: 'edit', label: 'Dravo Render: modeli göndər',
    description: 'Put the current Dravo model into Dravo Render (replacing the one sent before), at the render stand of an environment.',
    input_schema: { type: 'object', properties: { environment: { type: 'string', enum: ['blank', 'park', 'urban', 'village', 'seaside', 'forest', 'mountain'] } } } },
  { name: 'render_set', group: 'edit', label: 'Dravo Render: parametrlər',
    description: 'Change Dravo Render settings by their paths from render_state. Values: a number for a slider or the time of day, true/false for a toggle, the option label for a select.',
    input_schema: { type: 'object', properties: { changes: { type: 'array', items: { type: 'object', properties: { path: { type: 'string' }, value: {} }, required: ['path', 'value'] } } }, required: ['changes'] } },
  { name: 'render_press', group: 'edit', label: 'Dravo Render: düymə / preset',
    description: 'Press a Dravo Render button, or choose a preset (option: its label), by its path from render_state.',
    input_schema: { type: 'object', properties: { path: { type: 'string' }, option: { type: 'string' } }, required: ['path'] } },
  { name: 'render_camera', group: 'edit', label: 'Dravo Render: kamera',
    description: 'The camera: go (position front, back, right, left, drone1, drone2), add_keyframe, remove_last_keyframe, clear_keyframes, preview_auto_path, preview_keyframe_path, orbit_stand, stop.',
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['go', 'add_keyframe', 'remove_last_keyframe', 'clear_keyframes', 'preview_auto_path', 'preview_keyframe_path', 'orbit_stand', 'stop'] }, position: { type: 'string', enum: ['front', 'back', 'right', 'left', 'drone1', 'drone2'] } }, required: ['action'] } },
  { name: 'render_environment', group: 'edit', label: 'Dravo Render: mühit',
    description: 'Fly to an environment of the world.',
    input_schema: { type: 'object', properties: { id: { type: 'string', enum: ['blank', 'park', 'urban', 'village', 'seaside', 'forest', 'mountain'] } }, required: ['id'] } },
  { name: 'render_picture', group: 'edit', label: 'Dravo Render: şəkil',
    description: "Render a still of the current view (preview 1280 px JPEG, or final 3840 px PNG) and save it to the user's computer.",
    input_schema: { type: 'object', properties: { kind: { type: 'string', enum: ['preview', 'final'] } } } },
  { name: 'render_open', group: 'edit', label: 'Dravo Render: Render pəncərəsi',
    description: "Open Dravo Render's own Render window (preview, final, videos, AI render) for the user.",
    input_schema: { type: 'object', properties: {} } },
];

/** What the one Dravo AI is told about Dravo Sculpt (sent while it is there). */
export const SCULPT_PROMPT = `## Dravo Sculpt
Dravo Sculpt is Dravo's studio for decoration only: sculpting a form and painting it (view "sculpt"; inside it Y is up and sizes are metres). Modelling, CAD parts and building things are the Dravo model's and Dravo Factory's work, not this studio's. The sculpt_* tools open it on screen as they work, so the user sees each stroke.
- It works both ways with the model. sculpt_send takes the selected object (one group, component or mesh; or the whole model) into it; sculpt_to_model brings the sculpture back: place "same" puts it where the object it came from was, with the same placement (that one is hidden; Ctrl+Z undoes both), "beside" adds it next to the model. It comes back as a mesh that Dravo's Mesh and Sculpt workspaces edit further, and it can be sent again.
- Start from a base: sculpt_base_mesh (sculpt_sphere for free clay; head_bust, humanoid, chibi, quadruped, creature) or a sent object. sculpt_state lists the meshes with their world bounds (center, size, min, max): aim every stroke from those numbers, never guess.
- sculpt_stroke sculpts one mesh: brush clay (lay clay; invert carves), grab (pull a region from → to, or by delta: silhouettes, nose, jaw, horns, limbs), inflate (swell; invert shrinks), pinch (sharpen creases, lips, eyelids), flatten (plane it off), smooth (relax). Points are in metres on or just over the surface; radius in metres (about a quarter of the form for big masses, a twentieth for detail); strength 0.05..1. Put several strokes in one call; from → to with steps for a line of clay.
- Work like a sculptor: big masses first (grab, inflate, a big radius), then secondary forms (clay, flatten), then detail (pinch, small clay), smoothing between stages; read sculpt_state after big changes. Faces and bodies keep symmetry (mirrored across X = 0) unless asked otherwise.
- sculpt_paint paints the form's colour: fill (all of it, or as a base), stroke (points over the surface, brush / eraser / smudge), stamp (circle, oval, ring, star, stripe, eye, heart, dot_pattern at a point or a face), gradient, stylized_base (a hand-painted look: a bottom and top colour, soft shadow, edge light). Paint big areas first, then details; mirrorX for eyes, cheeks and bands.
- sculpt_brush sets the brush the user draws with: tool sculpt or paint; for sculpt brush, radius, strength, add or take away (invert); for paint color, paintMode, paintRadius, opacity, hardness; symmetryX; active (drawing on or off). "give me a bigger clay brush" or "paint red" is sculpt_brush, not a stroke.
- Its few other decoration tools (more detail by subdividing, smoothing, retopology, decals, materials, UVs) are in sculpt_tools; sculpt_tool_schema gives one's parameters, sculpt_tool runs it.`;

const POINT = { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } } };
export const SCULPT_BRUSHES = ['clay', 'grab', 'smooth', 'flatten', 'inflate', 'pinch'];
export const SCULPT_TOOLS = [
  { name: 'sculpt_state', group: 'read', label: 'Dravo Sculpt: vəziyyət',
    description: "Open Dravo Sculpt and read it: the brushes (tool in hand: sculpt or paint; sculpt: brush, radius m, strength, symmetryX, invert, active = drawing on; paint: color, mode, radius, opacity, hardness), and the meshes with vertices, triangles and world bounds (center, size, min, max; Y up, metres).",
    input_schema: { type: 'object', properties: {} } },
  { name: 'sculpt_send', group: 'edit', label: 'Dravo Sculpt-a göndər',
    description: "Send the selected object of the Dravo model (one group, component or mesh) — or what: 'model', the whole model — into Dravo Sculpt to be sculpted (it replaces what is there unless add is true). sculpt_to_model with place 'same' brings it back where it was.",
    input_schema: { type: 'object', properties: { what: { type: 'string', enum: ['selection', 'model'] }, add: { type: 'boolean' } } } },
  { name: 'sculpt_to_model', group: 'edit', label: 'Dravo Sculpt-dan modelə',
    description: "Bring the sculpture from Dravo Sculpt into the Dravo model as a mesh and switch to the model. place 'same' (default when an object was sent): where that object was, same placement, the old one hidden (Ctrl+Z undoes both); 'beside': next to the model.",
    input_schema: { type: 'object', properties: { place: { type: 'string', enum: ['same', 'beside'] } } } },
  { name: 'sculpt_base_mesh', group: 'edit', label: 'Dravo Sculpt: başlanğıc forma',
    description: 'Make a base to sculpt in Dravo Sculpt: sculpt_sphere (free clay), head_bust, humanoid, chibi, quadruped, creature. Clay material by default.',
    input_schema: { type: 'object', properties: { type: { type: 'string', enum: ['sculpt_sphere', 'head_bust', 'humanoid', 'chibi', 'quadruped', 'creature'] }, name: { type: 'string' }, scale: { type: 'number' }, pose: { type: 'string', enum: ['t_pose', 'a_pose'] }, materialStyle: { type: 'string', enum: ['clay', 'colored'] }, position: POINT }, required: ['type'] } },
  { name: 'sculpt_stroke', group: 'edit', label: 'Dravo Sculpt: fırça vuruşu',
    description: 'Sculpt one mesh with brush strokes. Each stroke: a point x,y,z, or from → to (steps 1..32), or a point plus delta (grab); its own radius (m), strength (0.05..1), invert. symmetryX mirrors across X = 0 (default true).',
    input_schema: { type: 'object', properties: {
      mesh: { type: 'string', description: 'The mesh name from sculpt_state.' },
      brush: { type: 'string', enum: SCULPT_BRUSHES },
      strokes: { type: 'array', items: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' }, from: POINT, to: POINT, delta: POINT, steps: { type: 'integer' }, radius: { type: 'number' }, strength: { type: 'number' }, invert: { type: 'boolean' } } } },
      symmetryX: { type: 'boolean' },
    }, required: ['mesh', 'brush', 'strokes'] } },
  { name: 'sculpt_paint', group: 'edit', label: 'Dravo Sculpt: boya',
    description: "Paint a mesh's colour in Dravo Sculpt. action fill (color; the whole form), stroke (points [[x,y,z]…] on the surface; radius m, mode brush|eraser|smudge, brushAlpha round|soft|chalk|watercolor|noise), stamp (shape at position [x,y,z] or face front|back|top|bottom|left|right; radius, secondaryColor for an eye), gradient (bottomColor → topColor, gradientType vertical|radial|normal_top|normal_front), stylized_base (bottomColor, topColor, aoStrength, edgeHighlightStrength). Colours are #rrggbb; opacity 0.02..1, hardness 0..1; mirrorX mirrors across the form's middle.",
    input_schema: { type: 'object', properties: {
      mesh: { type: 'string', description: 'The mesh name from sculpt_state.' },
      action: { type: 'string', enum: ['fill', 'stroke', 'stamp', 'gradient', 'stylized_base'] },
      color: { type: 'string' }, secondaryColor: { type: 'string' }, bottomColor: { type: 'string' }, topColor: { type: 'string' },
      points: { type: 'array', items: { type: 'array', items: { type: 'number' } } },
      position: { type: 'array', items: { type: 'number' } },
      face: { type: 'string', enum: ['front', 'back', 'top', 'bottom', 'left', 'right', 'camera'] },
      shape: { type: 'string', enum: ['circle', 'oval', 'ring', 'star', 'stripe', 'eye', 'heart', 'dot_pattern'] },
      gradientType: { type: 'string', enum: ['vertical', 'radial', 'normal_top', 'normal_front'] },
      radius: { type: 'number' }, opacity: { type: 'number' }, hardness: { type: 'number' },
      mode: { type: 'string', enum: ['brush', 'eraser', 'smudge'] },
      brushAlpha: { type: 'string', enum: ['round', 'soft', 'chalk', 'watercolor', 'noise', 'square'] },
      mirrorX: { type: 'boolean' }, aoStrength: { type: 'number' }, edgeHighlightStrength: { type: 'number' },
    }, required: ['mesh', 'action'] } },
  { name: 'sculpt_brush', group: 'edit', label: 'Dravo Sculpt: fırça',
    description: "Set the brush the user draws with in Dravo Sculpt. tool sculpt | paint (which one is in hand). Sculpt: brush, radius (m), strength (0.05..1), invert (true = take away). Paint: color (#rrggbb), paintMode brush|eraser|smudge, paintRadius (m), opacity, hardness. Both: symmetryX, active (drawing on/off).",
    input_schema: { type: 'object', properties: { tool: { type: 'string', enum: ['sculpt', 'paint'] }, brush: { type: 'string', enum: SCULPT_BRUSHES }, radius: { type: 'number' }, strength: { type: 'number' }, invert: { type: 'boolean' }, color: { type: 'string' }, paintMode: { type: 'string', enum: ['brush', 'eraser', 'smudge'] }, paintRadius: { type: 'number' }, opacity: { type: 'number' }, hardness: { type: 'number' }, symmetryX: { type: 'boolean' }, active: { type: 'boolean' } } } },
  { name: 'sculpt_tools', group: 'read', label: 'Dravo Sculpt: alətlər',
    description: "Dravo Sculpt's few other decoration tools (more detail by subdividing, smoothing, retopology, decals, materials, UVs): name and what it does. filter: a word to narrow the list.",
    input_schema: { type: 'object', properties: { filter: { type: 'string' } } } },
  { name: 'sculpt_tool_schema', group: 'read', label: 'Dravo Sculpt: alətin parametrləri',
    description: 'The parameters of one Dravo Sculpt tool (from sculpt_tools).',
    input_schema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
  { name: 'sculpt_tool', group: 'edit', label: 'Dravo Sculpt: alət',
    description: 'Run one Dravo Sculpt tool (from sculpt_tools) with its arguments (as sculpt_tool_schema gives them).',
    input_schema: { type: 'object', properties: { name: { type: 'string' }, args: { type: 'object', additionalProperties: true } }, required: ['name'] } },
];

/** The Dravo page's theme and language, as the studio takes them. */
export const themeOf = (space) => (space === 'model' ? 'dark' : 'light');
export const langOf = (lang) => (/^(az|en|ru|fa)$/.test(lang) ? lang : String(lang || '').startsWith('tr') ? 'az' : 'en');

function activateFactory(api) {
  const st = { urls: {}, missing: {}, set: {}, open: null, ready: {}, frames: {} };
  const urlOf = (which) => st.urls[STUDIOS[which]?.server] || null;
  const originOf = (which) => { const u = urlOf(which); return u ? new URL(u).origin : null; };

  // ---- the frame over the work area (as Dravo CAD's), one per studio, kept once loaded ----
  const box = document.createElement('div');
  box.className = 'dv-ext';
  box.hidden = true;
  const head = document.createElement('div');   // the band the view switch sits in, over the studio's own header
  head.className = 'dv-ext-head';
  box.appendChild(head);
  document.body.appendChild(box);
  api.onStop(() => box.remove());

  function place() {
    const top = document.querySelector('.mc-tools')?.getBoundingClientRect().bottom || 0;
    const foot = document.querySelector('footer.mc-status')?.getBoundingClientRect().top || innerHeight;
    box.style.top = `${Math.round(top)}px`;
    box.style.bottom = `${Math.max(0, Math.round(innerHeight - foot))}px`;
  }
  api.listen(window, 'resize', place);

  const theme = () => themeOf(document.documentElement.dataset.space);
  const lang = () => langOf(document.documentElement.lang || 'az');
  function post(which, msg) {
    const f = st.frames[which];
    const origin = originOf(which);
    if (!f?.contentWindow || !origin) return;
    f.contentWindow.postMessage({ ...msg, dravoFactory: PROTO }, origin);
  }
  const sync = (which) => { post(which, { cmd: 'theme', theme: theme() }); post(which, { cmd: 'lang', lang: lang() }); };

  // ---- the studio's own commands (its src/host/dravoBridge.js), one answer per call ----
  const calls = new Map();
  let callSeq = 0;
  async function call(which, name, input = {}, { ms = { render: 240000, sculpt: 90000 }[STUDIOS[which]?.server] || 30000 } = {}) {
    if (!STUDIOS[which]) throw new Error(`no studio "${which}"`);
    if (api.views.current() !== which) await api.views.set(which);   // the user sees what the AI does
    if (!st.ready[which]) throw new Error(`${STUDIOS[which].name} did not open`);
    const id = ++callSeq;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { calls.delete(id); reject(new Error(`${STUDIOS[which].name} did not answer (${name})`)); }, ms);
      calls.set(id, { which, done: (d) => { clearTimeout(t); calls.delete(id); d.ok ? resolve(d.result) : reject(new Error(d.error || 'failed')); } });
      post(which, { cmd: 'call', id, name, input });
    });
  }

  const waiters = {};
  api.listen(window, 'message', (e) => {
    const d = e.data;
    if (!d || d.dravoFactory !== PROTO) return;
    const which = Object.keys(st.frames).find((k) => st.frames[k]?.contentWindow === e.source);
    if (!which || e.origin !== originOf(which)) return;
    if (d.type === 'result') { const c = calls.get(d.id); if (c && c.which === which) c.done(d); return; }
    if (d.type === 'ask') {
      if (d.what === 'ai') api.use('ai-chat')?.open?.();
      else if (d.what === 'back' && which === 'sculpt') run(() => sculptToModel({}))();
      return;
    }
    if (d.type === 'ready') { st.ready[which] = true; sync(which); waiters[which]?.(true); }
    api.bus.emit('factory.state', { studio: which, ...d });
  });

  async function start(server) {
    if (st.urls[server]) return true;
    const name = SERVERS[server];
    try {
      const r = await fetch(`/api/studio/${server}/start`, { cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (j.ok && j.url) { st.urls[server] = j.url; return true; }
      st.missing[server] = j.missing || null;
      api.notify(({ render: WHY_RENDER, sculpt: WHY_SCULPT }[server] || WHY)[j.missing] || j.error || `${name} başlamadı.`, { kind: 'warn', ms: 9000 });
    } catch { api.notify(`${name} başlamadı: server cavab vermədi.`, { kind: 'warn' }); }
    return false;
  }

  async function open(which) {
    const s = STUDIOS[which];
    if (!s) return false;
    box.hidden = false;
    document.body.classList.add('dv-ext-on');
    place();
    for (const [k, f] of Object.entries(st.frames)) f.hidden = k !== which;
    st.open = which;
    const wait = api.busy(st.ready[which] ? `${s.name} açılır…` : `${s.name} yüklənir…`, { scope: box });
    try {
      if (!(await start(s.server))) { close(); return false; }
      if (!st.frames[which]) {
        const f = document.createElement('iframe');
        f.className = 'dv-ext-frame';
        f.title = s.name;
        f.allow = 'fullscreen; clipboard-write';
        f.src = new URL(s.path, urlOf(which)).href;
        st.frames[which] = f;
        box.appendChild(f);
      }
      if (!st.ready[which]) {
        await new Promise((resolve) => {
          const t = setTimeout(() => { delete waiters[which]; resolve(false); }, 90000);
          waiters[which] = (v) => { clearTimeout(t); delete waiters[which]; resolve(v); };
        });
      } else sync(which);
      return true;
    } finally { wait.done(); }
  }
  function close() {
    box.hidden = true;
    st.open = null;
    document.body.classList.remove('dv-ext-on');
  }

  // Dravo's theme and language follow into the open studio
  new MutationObserver(() => { for (const k of Object.keys(st.frames)) if (st.ready[k]) sync(k); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-space', 'lang'] });

  // ---- the addons: each studio is one (the Addon menu, SketchUp's Extensions): its view, its commands, its AI tools ----
  const ADDON = {
    factory: { workModes: ['furniture'], version: '1.0.0', description: 'Qapı, pəncərə, fasad, pilləkən və mebel: istehsal siyahısı, çertyoj, qiymət, sifariş.' },
    kitchen: { workModes: ['furniture'], version: '1.0.0', description: 'Mətbəx layihəsi: modullar, istehsal və qiymət.' },
    renderstudio: { workModes: ['render'], version: '1.0.0', description: 'Modeli real dünya içində (şəhər, meşə, dağ, dəniz) real-vaxt WebGPU və AI ilə render.' },
    sculpt: { workModes: ['sculpt'], version: '1.0.0', description: 'Rəqəmsal gil: fırçalarla yonun və boyayın, sonra Dravo modelinə qaytarın.' },
  };
  /** Which addon a studio tool belongs to (studio_to_model: either of the factory's two). */
  const toolAddon = (name) => (/^kitchen_/.test(name) ? 'kitchen' : /^factory_/.test(name) ? 'factory' : /^render_/.test(name) ? 'renderstudio'
    : /^sculpt_/.test(name) ? 'sculpt' : name === 'studio_to_model' ? ['factory', 'kitchen'] : null);
  /** A studio beside its own package: what the Addon menu and the open view call it. */
  const SEPARATE = { factory: { title: 'Factory Studio (ayrı ekran)', label: 'Factory Studio' }, kitchen: { title: 'Kitchen Studio (ayrı ekran)', label: 'Kitchen Studio' }, sculpt: { title: 'Sculpt Studio (Mesh Editor)', label: 'Mesh Editor' }, renderstudio: { title: 'Render Studio (ayrı dünya)', label: 'Render Studio' } };
  const guard = async (fn) => { const r = await fn(); if (r?.ok === false) throw new Error(r.error || 'alınmadı'); return r ?? { ok: true }; };
  const addonCommands = (id) => {
    const openCmd = { id: 'open', label: 'Aç', icon: STUDIOS[id].ico, title: `${STUDIOS[id].name}-i aç`, run: () => api.views.set(id) };
    if (id === 'factory') return [openCmd,
      { id: 'from-selection', label: 'Seçimdən düzəlt', icon: 'ti-hammer', title: 'Seçilmiş obyektdən Dravo Factory-də məhsul düzəlt', run: () => guard(() => factoryFromSelection({})) },
      { id: 'to-model', label: 'Modelə gətir', icon: 'ti-arrow-back-up', title: 'Dravo Factory-dəki məhsulu modelə gətir', run: () => guard(() => toModel('factory')) }];
    if (id === 'kitchen') return [openCmd,
      { id: 'from-selection', label: 'Eskizdən mətbəx', icon: 'ti-tools-kitchen-2', title: 'Seçilmiş eskizi Dravo Kitchen-də mətbəxə çevir', run: () => guard(kitchenFromSelection) },
      { id: 'to-model', label: 'Modelə gətir', icon: 'ti-arrow-back-up', title: 'Mətbəxi modelə gətir', run: () => guard(() => toModel('kitchen')) }];
    if (id === 'renderstudio') return [openCmd,
      { id: 'send-model', label: 'Modeli göndər', icon: 'ti-send', title: 'Modeli Dravo Render-ə göndər', run: () => guard(() => runTool('render_send_model', {})) },
      { id: 'picture', label: 'Şəkil çək', icon: 'ti-camera', title: 'Dravo Render-də şəkil çək', run: () => guard(() => runTool('render_picture', {})) }];
    return [openCmd,
      { id: 'send-selection', label: 'Seçimi yon', icon: 'ti-brush', title: 'Seçilmiş obyekti Dravo Sculpt-a göndər', run: async () => { await api.views.set('sculpt'); return guard(() => sendToSculpt({ what: 'selection' })); } },
      { id: 'to-model', label: 'Modelə qaytar', icon: 'ti-arrow-back-up', title: 'Heykəli Dravo modelinə qaytar', run: () => guard(() => runTool('sculpt_to_model', {})) }];
  };

  // ---- the views: Factory and Kitchen in the switch (when the studio is set up on this server) ----
  /** Which studios have a package of their own here (features 'sculpt', 'render' and 'factory', app/dravo/addons)? Known once the page's scripts have run. */
  async function ownPackages() {
    if (document.readyState !== 'complete') await new Promise((r) => window.addEventListener('load', r, { once: true }));
    const here = new Set((await dravo.settled()).filter((f) => f.state !== 'failed').map((f) => f.id));
    return { sculpt: here.has('sculpt'), renderstudio: here.has('render'), factory: here.has('factory'), kitchen: here.has('factory') };
  }
  const offs = [];
  api.onStop(() => offs.splice(0).forEach((f) => f()));
  const available = (async () => {
    let s = null;
    try { s = await (await fetch('/api/dravo/status', { cache: 'no-store' })).json(); } catch {}
    for (const server of Object.keys(SERVERS)) st.set[server] = !!s?.[server]?.set;
    const own = await ownPackages();
    for (const [id, v] of Object.entries(STUDIOS)) {
      if (!st.set[v.server]) continue;
      // with a package of its own (addons/sculpt, addons/render, addons/factory) that work is in the model's own scene: the
      // separate studio stays a command of the Addon menu, off the view switch (no icon), without tools or a menu item of its own
      const extra = own[id] ? SEPARATE[id] : null, addon = extra && id !== 'renderstudio' ? `${id}studio` : id;
      offs.push(api.addon({ id: addon, title: extra?.title || v.name, icon: v.ico, ...ADDON[id], ...(extra ? { workModes: [] } : {}), commands: addonCommands(id).filter((c) => !extra || !(st.set.factory && own.factory && c.id === 'from-selection')) }));
      if (!extra && (id === 'factory' || id === 'kitchen')) offs.push(dravo.report.register({ id: id + '-production', title: `İstehsal siyahısı (${v.name})`, addon: id, icon: 'ti-list-check',
        build: async () => productionReport(v.name, await call(id, 'get_production', {}, { ms: 60000 })) }));
      // its view in the shared switch (dravo-viewbar.js)
      offs.push(api.views.register({ id, label: v.label, icon: v.ico, title: v.title, order: 60 + Object.keys(STUDIOS).indexOf(id), enter: () => open(id), leave: () => close(), addon, ...(extra ? { icon: null, label: extra.label } : {}) }));
    }
    st.sculptTools = st.set.sculpt && !own.sculpt;
    if (st.sculptTools) {
      offs.push(api.ai.prompt.add(SCULPT_PROMPT, 42, { addon: 'sculpt' }));
      for (const def of SCULPT_TOOLS) offs.push(api.ai.tools.register({ ...def, addon: toolAddon(def.name), run: async (input = {}) => { try { return await runTool(def.name, input || {}); } catch (e) { return { ok: false, error: String(e?.message || e) }; } } }));
    }
    if (st.set.render && !own.renderstudio) {
      offs.push(api.ai.prompt.add(RENDER_PROMPT, 41, { addon: 'renderstudio' }));
      for (const def of RENDER_TOOLS) offs.push(api.ai.tools.register({ ...def, addon: toolAddon(def.name), run: async (input = {}) => { try { return await runTool(def.name, input || {}); } catch (e) { return { ok: false, error: String(e?.message || e) }; } } }));
    }
    if (!st.set.factory) return false;
    st.available = true;
    if (own.factory) return true;   // its package has the tools
    st.factoryTools = true;
    offs.push(api.ai.prompt.add(FACTORY_PROMPT, 40, { addon: ['factory', 'kitchen'] }));
    for (const def of FACTORY_TOOLS) {
      offs.push(api.ai.tools.register({
        ...def,
        addon: toolAddon(def.name),
        run: async (input = {}) => {
          try { return await runTool(def.name, input || {}); }
          catch (e) { return { ok: false, error: String(e?.message || e) }; }
        },
      }));
    }
    return true;
  })();

  // ---- the tools ----
  /** A studio's production (parts, hardware, operations, price) as one report of the shared core: a table per list. */
  const productionReport = (name, r) => {
    if (!r || r.ok === false) throw new Error(r?.error || `${name} istehsal siyahısı vermədi`);
    const cell = (v) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v);
    const table = (rows) => {
      const keys = [...new Set(rows.flatMap((x) => (x && typeof x === 'object' ? Object.keys(x) : [])))].slice(0, 9);
      return { columns: keys.map((k) => ({ id: k, label: k })), rows: rows.map((x) => Object.fromEntries(keys.map((k) => [k, cell(x?.[k])]))) };
    };
    const sections = [];
    for (const [k, title] of [['parts', 'Hissələr'], ['hardware', 'Furnitura'], ['operations', 'Əməliyyatlar']]) if (Array.isArray(r[k]) && r[k].length) sections.push({ title, table: table(r[k]) });
    const price = r.price ?? r.total ?? r.cost;
    if (price != null) sections.push({ title: 'Qiymət', text: typeof price === 'object' ? Object.entries(price).map(([k, v]) => `${k}: ${cell(v)}`).join(' · ') : String(price) });
    if (!sections.length) sections.push({ text: 'İstehsal siyahısı boşdur.' });
    return { title: `İstehsal siyahısı · ${name}`, subtitle: new Date().toLocaleDateString(), sections };
  };
  const compactProduction = (r) => (r && r.parts ? { ...r, parts: r.parts.slice(0, 60), partsShown: Math.min(60, r.parts.length), partsTotal: r.parts.length } : r);
  async function runTool(name, input) {
    switch (name) {
      case 'factory_state': return call('factory', 'get_state');
      case 'factory_materials': return call('factory', 'list_materials', { category: input.category });
      case 'factory_set': {
        let out = null;
        if (input.product) { out = await call('factory', 'set_product', { product: input.product }); if (out.ok === false) return out; }
        if (input.values && Object.keys(input.values).length) out = await call('factory', 'set', { values: input.values });
        return out || call('factory', 'get_state');
      }
      case 'factory_command': return call('factory', 'command', { text: input.text });
      case 'factory_production': {
        const r = compactProduction(await call('factory', 'get_production'));
        if (input.open) await call('factory', 'open_production', { tab: input.open });
        return r;
      }
      case 'kitchen_state': return call('kitchen', 'get_state');
      case 'kitchen_set': {
        let out = null;
        if (input.style) { out = await call('kitchen', 'set_style', { style: input.style }); if (out.ok === false) return out; }
        if (input.project) out = await call('kitchen', 'set_project', { project: input.project });
        if (input.values && Object.keys(input.values).length) out = await call('kitchen', 'set', { values: input.values });
        return out || call('kitchen', 'get_state');
      }
      case 'kitchen_command': return call('kitchen', 'command', { text: input.text });
      case 'kitchen_production': return compactProduction(await call('kitchen', 'get_production'));
      case 'studio_to_model': return toModel(input.studio === 'kitchen' ? 'kitchen' : 'factory', { place: input.place === 'beside' ? 'beside' : 'same' });
      case 'factory_from_selection': return factoryFromSelection({ product: input.product });
      case 'kitchen_from_selection': return kitchenFromSelection();
      case 'render_state': {
        const r = await call('renderstudio', 'get_state');
        return { ...r, settings: String(r.settings || '').slice(0, 14000) };
      }
      case 'render_send_model': return sendModel({ env: input.environment });
      case 'render_set': return call('renderstudio', 'set_settings', { changes: input.changes || [] });
      case 'render_press': return call('renderstudio', 'press', { path: input.path, option: input.option });
      case 'render_camera': return call('renderstudio', 'camera', { action: input.action, position: input.position });
      case 'render_environment': return call('renderstudio', 'environment', { id: input.id });
      case 'render_picture': return renderPicture({ kind: input.kind });
      case 'render_open': return call('renderstudio', 'open_render');
      case 'sculpt_state': return call('sculpt', 'get_state');
      case 'sculpt_send': return sendToSculpt({ what: input.what === 'model' ? 'model' : 'selection', add: !!input.add });
      case 'sculpt_to_model': return sculptToModel({ place: input.place });
      case 'sculpt_base_mesh': {
        const r = await call('sculpt', 'tool', { name: 'modeler_spawn_base_mesh', args: { materialStyle: 'clay', style: 'organic', ...input } });
        await call('sculpt', 'set_brush', { active: true });
        return r;
      }
      case 'sculpt_stroke': {
        const { mesh, ...rest } = input;
        return call('sculpt', 'tool', { name: 'modeler_sculpt_mesh', args: { meshName: mesh, ...rest } });
      }
      case 'sculpt_paint': {
        const { mesh, ...rest } = input;
        return call('sculpt', 'tool', { name: 'modeler_paint_texture', args: { targetMesh: mesh, ...rest } });
      }
      case 'sculpt_brush': return call('sculpt', 'set_brush', input);
      case 'sculpt_tools': return call('sculpt', 'tools', { filter: input.filter });
      case 'sculpt_tool_schema': return call('sculpt', 'tool_schema', { name: input.name });
      case 'sculpt_tool': return call('sculpt', 'tool', { name: input.name, args: input.args || {} });
      default: return { ok: false, error: `no tool ${name}` };
    }
  }

  // ---- from the model into a studio: a selection's size and place, kept as the link back ----
  const PRODUCTS = { door: 'Qapı', window: 'Pəncərə', facade: 'Şüşə sistem', classic: 'Fasad', stairs: 'Pilləkən', furniture: 'Mebel' };
  st.link = {};   // studio → { target | place, source, label }

  function selection() {
    const mc = api.mc;
    return S.readSelection(mc.model, mc.host.path, mc.host.sel.filter((x) => ['f', 'e', 'i'].includes(x.t)));
  }

  /** Which product, when the names do not say: a short list over the model. */
  function pickProduct(guess) {
    return new Promise((resolve) => {
      const box = document.createElement('div');
      box.className = 'dv-pick';
      box.setAttribute('role', 'dialog');
      box.innerHTML = `<p>Dravo Factory-də nə düzəldilsin?</p><div>${Object.entries(PRODUCTS).map(([id, l]) =>
        `<button type="button" data-p="${id}"${id === guess ? ' class="is-on"' : ''}>${l}</button>`).join('')}</div><button type="button" data-p="" class="dv-pick-x">Ləğv et</button>`;
      const done = (v) => { box.remove(); off(); resolve(v || null); };
      box.addEventListener('click', (e) => { const b = e.target.closest('button[data-p]'); if (b) done(b.dataset.p); });
      const key = (e) => { if (e.key === 'Escape') done(null); };
      document.addEventListener('keydown', key, true);
      const off = () => document.removeEventListener('keydown', key, true);
      document.body.appendChild(box);
      box.querySelector('button')?.focus();
    });
  }

  /** The selection (a BIM element, a sketch shape or group) into Dravo Factory: the product, at the element's size. */
  async function factoryFromSelection({ product } = {}) {
    const r = selection();
    if (!r) return { ok: false, error: 'Nothing with a size is selected: select a BIM element, a shape or a group.' };
    const guess = S.productOf(r.names);
    const p = product || guess || (await pickProduct(guess));
    if (!p) return { ok: false, error: 'No product was chosen.' };
    if (!PRODUCTS[p]) return { ok: false, error: `No product "${p}". Products: ${Object.keys(PRODUCTS).join(', ')}` };
    const target = S.elementTarget(r.bbox);
    const set = await call('factory', 'set_product', { product: p });
    if (set?.ok === false) return set;
    const size = p === 'stairs' ? { width: target.thick, height: target.height }
      : p === 'furniture' ? {}
      : { width: target.width, height: target.height, ...(p === 'door' || p === 'window' ? { wallThick: target.thick } : {}) };
    const sized = await call('factory', 'set_size', size);
    st.link.factory = { target, source: r.source, label: r.names[0] || PRODUCTS[p] };
    paintHead();
    api.notify(`${PRODUCTS[p]}: ${Math.round(target.width * 1000)} × ${Math.round(target.height * 1000)} mm. Hazır olanda "Yerinə qoy".`, { kind: 'ok', ms: 6000 });
    return { ok: true, product: p, guessed: !!guess && !product, target, set: sized?.set || {}, state: sized?.state };
  }

  /** A drawn shape (I, L, U counter or a room outline, flat or rough 3D) into Dravo Kitchen. */
  async function kitchenFromSelection() {
    const r = selection();
    if (!r) return { ok: false, error: 'Nothing with a size is selected: select the drawn kitchen shape.' };
    const fp = S.footprint(r.tops, r.bbox);
    const k = S.kitchenFromShape(fp, r.bbox.max[2] - r.bbox.min[2]);
    if (!k) return { ok: false, error: 'The shape is not a kitchen shape: draw an I, L or U counter (or a room rectangle) along the axes, seen from above.' };
    const now = (await call('kitchen', 'get_state'))?.project || {};
    const project = { ...now, ...k.project, dims: { ...(now.dims || {}), ...k.project.dims } };
    const out = await call('kitchen', 'set_project', { project });
    st.link.kitchen = { place: k.place, z: r.bbox.min[2], source: r.source, label: 'Mətbəx' };
    paintHead();
    const t = { I: 'düz (I)', L: 'L formalı', U: 'U formalı', room: 'otaq' }[fp.kind];
    api.notify(`Mətbəx: ${t}, ${Math.round(fp.W * 100) / 100} × ${Math.round(fp.D * 100) / 100} m. Hazır olanda "Yerinə qoy".`, { kind: 'ok', ms: 6000 });
    return { ok: true, shape: fp, project: out?.state?.project };
  }

  /** The studio's product into the Dravo model: where its selection was (hidden then), or beside what is there. */
  async function toModel(which, { place = 'same' } = {}) {
    const link = place === 'same' ? st.link[which] : null;
    const r = await call(which, 'get_glb', which === 'kitchen' && link ? { room: false } : {}, { ms: 90000 });
    if (!r?.glb) return { ok: false, error: `${STUDIOS[which].name} gave no model` };
    const mc = api.mc;
    const { hideSel } = await import('./model.js');
    const name = (!r.name || r.name === STUDIOS[which].name ? STUDIOS[which].name : `${STUDIOS[which].name} · ${r.name}`).slice(0, 80);
    const model = mc.model;
    const src = link?.source && model.context(link.source.path);
    // the shared core's one routine (dravo.scene.insertGlb): where the selection was (that hidden, same undo step), or beside
    const x = await dravo.scene.insertGlb(new Uint8Array(r.glb), {
      name, fit: false, touched: src ? [src.def.id] : [],
      matrix: link ? (m, made) => (which === 'kitchen' ? S.kitchenMatrix(link.place, r.room?.width || 0, r.room?.depth || 0, link.z || 0) : S.fitMatrix(m.defBBox(made.def), link.target)) : null,
      during: (m) => { if (src) { const d = m.context(link.source.path)?.def; if (d) hideSel(d, S.withOutline(d, link.source.sel), true); } },
    });
    if (link) { delete st.link[which]; paintHead(); }
    await api.views.set('model');
    const nb = model.bbox();
    if (nb) mc.cam.fit(nb);
    mc.view.invalidate();
    return { ok: true, name, instance: x.iid, placed: link ? 'where the selection was (it is hidden now; Ctrl+Z undoes both)' : 'beside the model', at: x.at, bytes: r.bytes, faces: x.faces };
  }

  // ---- the band over the studio: what goes back to the model ----
  const send = document.createElement('div');
  send.className = 'dv-ext-send';
  head.appendChild(send);
  // ---- Dravo Render: the Dravo model into its world, its pictures to this computer ----
  async function sendModel({ env } = {}) {
    const mc = api.mc;
    const { bytes, report } = exportGltf(mc.model, { lights: false, cameras: false });
    if (!report.triangles) return { ok: false, error: 'Dravo modelində göndəriləcək səth yoxdur.' };
    const glb = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const name = (document.title.split(' — ')[0] || '').replace(/^[•*\s]+/, '').trim() || 'Dravo model';   // (• : not saved yet)
    const r = await call('renderstudio', 'import_model', { glb, name, env, unit: 'm' });
    return { ok: true, name: r.name, megabytes: Math.round(bytes.byteLength / 1e5) / 10, triangles: report.triangles, environment: env || 'the current one', models: r.models };
  }
  async function renderPicture({ kind } = {}) {
    const r = await call('renderstudio', 'render', { kind: kind === 'final' ? 'final' : 'preview' });
    const ext = /png/.test(r.mime) ? 'png' : 'jpg';
    const file = `dravo-render-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`;
    const url = URL.createObjectURL(new Blob([r.bytes], { type: r.mime }));
    const a = Object.assign(document.createElement('a'), { href: url, download: file });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    api.notify(`Dravo Render: ${file} (${r.width} × ${r.height}) saxlanıldı.`, { kind: 'ok' });
    return { ok: true, kind: r.kind, width: r.width, height: r.height, file };
  }

  // ---- Dravo Sculpt: an object (or the model) out to be sculpted, the sculpture back as a mesh ----
  /** The one selected object: its definition and where it is placed (the open group's path, its instance). */
  function selectedObject() {
    const mc = api.mc, sel = mc.host.sel.filter((x) => x.t === 'i');
    if (sel.length !== 1 || mc.host.sel.length !== 1) return null;
    const ctx = mc.model.context(mc.host.path), inst = ctx?.def.insts.get(sel[0].id);
    const def = inst && mc.model.def(inst.def);
    return def ? { def, inst, iid: sel[0].id, path: [...mc.host.path], name: inst.name || def.name || 'Obyekt' } : null;
  }
  async function sendToSculpt({ what = 'selection', add = false } = {}) {
    const mc = api.mc;
    let only = null, name, link = null;
    if (what !== 'model') {
      const o = selectedObject();
      if (!o) return { ok: false, error: 'Bir obyekt seçin (qrup, komponent və ya meş), ya da bütün modeli göndərin.' };
      only = { def: o.def, name: o.name };
      name = o.name;
      link = { path: o.path, iid: o.iid, label: o.name };
    } else name = (document.title.split(' — ')[0] || '').replace(/^[•*\s]+/, '').trim() || 'Dravo model';
    const { bytes, report } = exportGltf(mc.model, { lights: false, cameras: false, only });
    if (!report.triangles) return { ok: false, error: 'Göndəriləcək səth yoxdur.' };
    const glb = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const r = await call('sculpt', 'import_model', { glb, name, add });
    // the Mesh Editor puts what it opens in the middle of its floor: how far it moved it (glTF Y up → Dravo Z up)
    if (link && r.bounds) {
      const b = mc.model.defBBox(only.def);
      if (b) { const d = [r.bounds.min[0] - b.min[0], r.bounds.min[1] - b.min[2], r.bounds.min[2] + b.max[1]]; link.shift = [d[0], -d[2], d[1]]; }
    }
    st.link.sculpt = link;
    paintHead();
    api.notify(link ? `${name} Dravo Sculpt-da. Bitəndə "Yerinə qoy".` : `Model Dravo Sculpt-da.`, { kind: 'ok', ms: 5000 });
    return { ok: true, name, triangles: report.triangles, meshes: r.meshes, link: !!link };
  }
  /** The sculpture into the model: where the sent object was (its own placement; that one hidden), or beside. */
  async function sculptToModel({ place } = {}) {
    const link = place === 'beside' ? null : st.link.sculpt || null;
    const r = await call('sculpt', 'get_glb', {}, { ms: 90000 });
    if (!r?.glb) return { ok: false, error: 'Dravo Sculpt model vermədi' };
    const mc = api.mc, model = mc.model;
    const { translation, mmul } = await import('./vec.js');
    const name = `Dravo Sculpt · ${String(link?.label || r.name || 'heykəl').replace(/^(Dravo Sculpt · )+/, '')}`.slice(0, 80);
    const parent = link && model.context(link.path);
    const old = parent?.def.insts.get(link.iid);
    const s = link?.shift || [0, 0, 0];
    // the shared core's one routine: in the sent object's group, where it was (that one hidden), or beside; a sculpture stays a mesh
    const x = await dravo.scene.insertGlb(new Uint8Array(r.glb), {
      name, fit: false, editable: false, touched: parent ? [parent.def.id] : [],
      prepare: (sc) => { for (const n of sc.nodes || []) n.camera = null; },   // the Mesh Editor's own camera is not part of the sculpture
      into: old ? (m) => m.context(link.path).def : null,
      matrix: old ? () => mmul(old.m, translation([-s[0], -s[1], -s[2]])) : null,
      during: (m) => { if (old) m.context(link.path).def.insts.get(link.iid).hidden = true; },
    });
    if (old) { st.link.sculpt = null; paintHead(); }
    await api.views.set('model');
    const nb = model.bbox();
    if (nb) mc.cam.fit(nb);
    mc.view.invalidate();
    return { ok: true, name, instance: x.iid, placed: old ? 'where the sent object was (it is hidden now; Ctrl+Z undoes both)' : 'beside the model', bytes: r.bytes, triangles: x.faces };
  }

  function paintHead() {
    const which = st.open;
    if (!which) { send.replaceChildren(); return; }
    const link = st.link[which];
    const b = (label, title, fn, primary, busy = 'Dravo modelinə gətirilir…') => {
      const x = document.createElement('button');
      x.type = 'button';
      x.className = primary ? 'is-primary' : '';
      x.textContent = label;
      x.title = title;
      x.addEventListener('click', async () => {
        x.disabled = true;
        const w = api.busy(busy);
        try { const res = await fn(); if (res?.ok === false) api.notify(res.error, { kind: 'warn' }); }
        catch (e) { api.notify(String(e?.message || e), { kind: 'error' }); }
        finally { w.done(); x.disabled = false; }
      });
      return x;
    };
    if (which === 'sculpt') {
      const link = st.link.sculpt;
      // two at a time, as the other studios: back where it came from (or in), and beside the model
      send.replaceChildren(...[
        link ? b('Yerinə qoy', `${link.label}: göndərildiyi yerə, eyni yerləşmə ilə (köhnəsi gizlənir)`, () => sculptToModel({ place: 'same' }), true)
          : b('Seçiləni göndər', 'Dravo modelində seçilmiş obyekti Dravo Sculpt-a göndər (yonmaq üçün); sağ klik › Dravo Sculpt-da yon da edir', () => sendToSculpt({ what: 'selection' }), false, 'Obyekt Dravo Sculpt-a göndərilir…'),
        b('Modelə əlavə et', 'Heykəli Dravo modelinə, mövcud modelin yanına əlavə et', () => sculptToModel({ place: 'beside' }), !link),
      ]);
      return;
    }
    if (STUDIOS[which].server === 'render') {
      send.replaceChildren(
        b('Modeli göndər', 'Dravo modelini Dravo Render-in səhnəsinə göndər (əvvəl göndərilən çıxır)', () => sendModel(), true, 'Model Dravo Render-ə göndərilir…'),
        b('Şəkil', 'Bu görünüşün önizləmə şəklini (1280 px) kompüterə saxla', () => renderPicture({ kind: 'preview' }), false, 'Dravo Render şəkil çəkir…'),
      );
      return;
    }
    send.replaceChildren(...[
      link && b('Yerinə qoy', `${link.label}: modeldə seçilmiş yerə, eyni ölçü və istiqamətlə (seçilmiş olan gizlənir)`, () => toModel(which, { place: 'same' }), true),
      b('Modelə əlavə et', 'Dravo modelinə, mövcud modelin yanına', () => toModel(which, { place: 'beside' }), !link),
    ].filter(Boolean));
  }
  api.bus.on('view.changed', () => paintHead());

  // ---- the right-click menu: Make in Dravo Factory, Turn into a Dravo Kitchen ----
  const run = (fn) => async () => {
    try { const res = await fn(); if (res?.ok === false) api.notify(res.error, { kind: 'warn', ms: 7000 }); }
    catch (e) { api.notify(String(e?.message || e), { kind: 'error' }); }
  };
  offs.push(api.menu.context((sel) => {
    if (!sel.some((x) => ['f', 'e', 'i'].includes(x.t))) return [];
    const items = [];
    if (st.sculptTools && selectedObject()) items.push({ k: 'sculpt', icon: 'bi-brush', label: 'Dravo Sculpt-da yon', run: run(async () => { await api.views.set('sculpt'); return sendToSculpt({ what: 'selection' }); }) });
    if (!st.factoryTools) return items;
    let r = null;
    try { r = selection(); } catch {}
    if (!r) return items;
    const p = S.productOf(r.names);
    items.push({ k: 'factory', icon: 'bi-hammer', label: p ? `Dravo Factory-də düzəlt: ${PRODUCTS[p]}` : 'Dravo Factory-də düzəlt…', run: run(() => factoryFromSelection({ product: p })) });
    if (!p && S.footprint(r.tops, r.bbox) && S.kitchenFromShape(S.footprint(r.tops, r.bbox))) items.push({ k: 'kitchen', icon: 'bi-egg-fried', label: 'Dravo Kitchen: mətbəxə çevir', run: run(kitchenFromSelection) });
    return items;
  }));

  api.provide({ available: () => available, call, toModel, factoryFromSelection, kitchenFromSelection, open: (which = 'factory') => api.views.set(which), close: () => api.views.set('model'), status: () => ({ ...st, frames: Object.keys(st.frames) }), post });
}

if (typeof document !== 'undefined') dravo.feature({ id: 'studios', requires: ['viewbar', 'core'], activate: activateFactory });
