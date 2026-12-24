/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/ai/make-tools.js: what Dravo AI can make beyond walls and faces: whole parts from a recipe (dravo/ai/shape.js), a check
 * of them as real objects (dravo/ai/check.js), materials of its own, levels of detail, a drawing laid in the scene to build
 * after, and things let fall until they rest. Their schemas and what the AI is told; dravo-make.js runs them.
 */
import { PROFILES, SHAPES } from './shape.js';
import { MATTER } from './check.js';

const lines = (o) => Object.entries(o).map(([k, v]) => `  ${k}: ${v}`).join('\n');

export const MAKE_PROMPT = `## Making parts, and proving them
build_shape makes closed solids from a recipe: use it for anything with a shape of its own (a bracket, a gear, a vase, furniture, a fitting, a machine part, a statue's base, a chair), and the BIM and factory tools for buildings and cabinets.
- A recipe is data, never code. Every number may be a sum in quotes over params ("w / 2 - 3"): name the sizes that matter, so the user can change one and the rest follows. Sums know + - * / % ^, sin cos tan (degrees), asin acos atan, sqrt abs min max floor ceil round, pi.
- A shape is an object with ONE of these keys:
${lines(SHAPES)}
  and any of: move [x, y, z], rotate [x, y, z] (degrees, x first), scale, center: true (its middle at z = 0). Shapes stand on z = 0 round the z axis, x to the right, y to the back, z up; the front is seen from -y.
- A profile is an object with ONE of these keys:
${lines(PROFILES)}
  and any of: holes [profiles], offset (grow or shrink), rotate, move [x, y].
- Give every part that would be made or bought apart its own entry in parts, with its own name and material. What must hold together must overlap or touch over an area. Cut holes with a tool that sticks out of both sides. Leave 0.2 to 0.4 mm between printed parts that move.
- Work it out before you build: write down the sizes you know, then the ones that follow from them. Real sizes for real things (a seat is 450 mm high, an M6 hole is 6.4 mm).
- To change a part you made, read its recipe with shape_recipe, change what was asked, and send it again with replace.
Then prove it, as an engineer would:
- check_model says whether it is a closed solid, its size, volume and mass, whether it stands and how far it can lean, its thinnest wall, and what a printer would trip over, with the fix for what can be mended. Run it on what you made before you call it done, and mend what it finds. Tell the user the numbers that matter, and what it does not check (strength under load, heat, wear).
- viewport_snapshot from two sides at least, one of them iso.
- Files: export_file with "stl" or "3mf" for a printer, "step" for CAD and CNC. A recipe of boxes, cylinders, tubes, spheres, tori, extrusions and turned shapes keeps true curved faces in STEP; anything else goes as flat facets, and the result says so.

## From a drawing or a photo to a model
- Read the drawing first: which views are there (plan, front, side, section), the written sizes, the scale. Written sizes win over measured ones. Say which sizes you had to guess.
- place_reference lays one view of an attached picture in the scene at its real size (crop it to the view, give the real width of the crop): the plan on the ground, the front behind the model, the side beside it. Then model over it, and compare with viewport_snapshot from the same side. Take the references away or hide their tag when done.
- Views must agree: a size seen in two views is one param.
- make_material gives a surface the kit lacks: plain numbers (colour, roughness, metalness, glass, clear coat, light of its own), or a seamless material with roughness and relief made from a piece of a picture. Look in list_materials first.
- make_lods makes lighter copies of a heavy object for a game or a web page, each hidden in its own tag.

## Long tasks
- For work of more than about five steps, call work_plan first with the steps in the user's language, and again as each is done (or when the plan changes). The user sees it. With a plan you have more room to work: go through the steps without stopping to ask, checking your own work after each; ask only when the answer changes what you would build.
- settle_objects lets things fall and rest on each other (boxes and balls): for a pile, books on a shelf, stones, or to see what would tip over (try: true changes nothing).
- Finish what you planned. If a step cannot be done, say so and go on with the rest.`;

const ids = (d) => ({ type: 'array', items: { type: 'integer' }, description: d });
const num3 = (d) => ({ type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: d });
const crop = { type: 'array', items: { type: 'number' }, minItems: 4, maxItems: 4, description: 'The part of the picture to use: [left, top, right, bottom], each 0 to 1 of its size. Default: all of it.' };
const picture = { type: 'integer', description: 'Which attached picture, counted from 1 in the order they were given in this conversation (default: the last one).' };

export const MAKE_TOOLS = [
  { name: 'build_shape', group: 'edit',
    description: 'Make a part, or an assembly of parts, as closed solids from a recipe (see the system prompt for the shapes and profiles). Returns each part\'s size, volume, whether it is closed, its through holes and loose pieces, or exactly what is wrong in the recipe and where.',
    input_schema: { type: 'object', required: ['name', 'parts'], properties: {
      name: { type: 'string', description: 'What it is, in the user\'s language.' },
      unit: { type: 'string', enum: ['mm', 'cm', 'm'], description: 'The unit of every length in the recipe. Default mm.' },
      params: { type: 'object', description: 'Named sizes: numbers, or sums over the ones before them. {"w": 80, "r": "w / 8"}', additionalProperties: true },
      defs: { type: 'object', description: 'Named shapes to use more than once with {"use": "name"}.', additionalProperties: true },
      parts: { type: 'array', minItems: 1, items: { type: 'object', required: ['shape'], properties: { name: { type: 'string' }, material: { type: 'string', description: 'A material id from list_materials or make_material, or #rrggbb.' }, shape: { type: 'object', description: 'The part\'s shape.', additionalProperties: true } } } },
      at: num3('Where its origin goes, in metres [x, y, z]. Default: the origin, or beside what is there already.'),
      turn: { type: 'number', description: 'Turned about the vertical, degrees.' },
      replace: { type: 'integer', description: 'Put it in place of this object (instance id): same place, tag and links.' },
    } } },
  { name: 'shape_recipe', group: 'read',
    description: 'The recipe an object was made with by build_shape, to change it and send it again (with replace).',
    input_schema: { type: 'object', required: ['instance_id'], properties: { instance_id: { type: 'integer' } } } },
  { name: 'check_model', group: 'edit', safety: (i) => (i?.fix?.length ? 'edit' : 'read'),
    description: 'Check objects as real things: closed solid or not, size, volume, mass, centre of mass, does it stand and how far it can lean, thinnest walls, self-intersections, overlaps, overhangs and the printer\'s bed. With fix it also mends: repair (holes, turned faces), join (overlapping parts into one solid), ground (stand it on z = 0).',
    input_schema: { type: 'object', properties: {
      instance_ids: ids('The objects to check together. Default: the selection, or everything in sight.'),
      made_of: { type: 'string', enum: Object.keys(MATTER), description: 'What it will be made of: its density, and the thinnest wall that holds. Default pla.' },
      bed: num3('The printer\'s room in mm [x, y, z]. Default 256 x 256 x 256 for printed materials.'),
      wall: { type: 'number', description: 'The thinnest wall allowed, mm (instead of the material\'s own).' },
      fix: { type: 'array', items: { type: 'string', enum: ['repair', 'join', 'ground'] } },
    } } },
  { name: 'place_reference', group: 'edit',
    description: 'Lay an attached picture (one view of a drawing, a sketch, a photo) in the scene at its real size, to build after. It goes in the tag "Reference".',
    input_schema: { type: 'object', required: ['width'], properties: {
      picture, crop, side: { type: 'string', enum: ['top', 'front', 'right', 'back', 'left'], description: 'Which view it is: top lies on the ground, front stands behind the model, and so on. Default top.' },
      width: { type: 'number', description: 'The real width of the cropped picture, metres.' }, at: num3('Where the middle of its lower edge goes (for top: its middle), metres.'), name: { type: 'string' },
    } } },
  { name: 'make_material', group: 'edit',
    description: 'Make a material of the user\'s own: from numbers, or from a piece of an attached picture (made seamless, with roughness and relief). Returns its id for paint_faces and build_shape, and paints the given objects.',
    input_schema: { type: 'object', required: ['name'], properties: {
      name: { type: 'string' }, color: { type: 'string', description: '#rrggbb' }, roughness: { type: 'number', description: '0 mirror to 1 matt. Default 0.5.' }, metalness: { type: 'number', description: '0 or 1 for real things.' },
      transparency: { type: 'number', description: '0 solid to 1 clear (glass, water).' }, ior: { type: 'number', description: 'Refraction: glass 1.5, water 1.33, diamond 2.4.' },
      coat: { type: 'number', description: 'A clear coat over it, 0 to 1 (car paint, lacquer).' }, glow: { type: 'number', description: 'Light of its own, cd/m² (a lamp 2000 to 20000, a screen 300).' }, glow_color: { type: 'string' },
      from_picture: { type: 'object', properties: { picture, crop, size: { type: 'number', description: 'How wide the cropped piece is in reality, metres. Default 1.' } } },
      paint: ids('Objects to paint with it at once.'),
    } } },
  { name: 'make_lods', group: 'edit',
    description: 'Make lighter copies of an object (levels of detail): each has a share of its triangles, stands in the same place, and is hidden in its own tag "LOD 1", "LOD 2"… Returns the triangles and the largest distance from the original.',
    input_schema: { type: 'object', required: ['instance_id'], properties: { instance_id: { type: 'integer' }, shares: { type: 'array', items: { type: 'number' }, description: 'The share of the triangles each level keeps. Default [0.5, 0.2, 0.05].' } } } },
  { name: 'settle_objects', group: 'edit', safety: (i) => (i?.try ? 'read' : 'edit'),
    description: 'Let objects fall under gravity until they rest on the ground, on other objects and on each other. Each counts as a box (or a ball). With try: true nothing changes: it only says what would move, tip or fall.',
    input_schema: { type: 'object', properties: { instance_ids: ids('The objects that move. Default: the selection.'), balls: ids('Those of them that roll as balls.'), seconds: { type: 'number', description: 'How long to let them fall. Default 4, at most 12.' }, friction: { type: 'number', description: '0 ice to 1 rubber. Default 0.5.' }, bounce: { type: 'number', description: '0 to 1. Default 0.1.' }, try: { type: 'boolean' } } } },
];

export const PLAN_TOOL = { name: 'work_plan', group: 'read',
  description: 'Show the user the steps of a longer task and how far you are. Call it before you start, and again whenever a step is finished or the plan changes; send all the steps each time.',
  input_schema: { type: 'object', required: ['steps'], properties: { steps: { type: 'array', minItems: 1, maxItems: 30, items: { type: 'object', required: ['text', 'state'], properties: { text: { type: 'string', description: 'A few words, in the user\'s language.' }, state: { type: 'string', enum: ['todo', 'doing', 'done', 'failed'] } } } } } } };
