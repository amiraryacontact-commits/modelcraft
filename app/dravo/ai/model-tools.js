/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dravo/ai/model-tools.js — what the AI is told about Dravo's modelling tools: their schemas and the rules for using them.
 * The page registers them with the kernel (dravo-ai.js, feature "ai-model"); the server only passes them on (serve.mjs).
 */
import { CATEGORIES, MATERIALS } from '../../render/materials.js';

/** The library as the AI reads it: the ids of each category on a line. */
const LIBRARY = CATEGORIES.map((c) => `${c}: ${MATERIALS.filter((m) => m.cat === c).map((m) => m.id).join(', ')}`).join('\n');

export const MODEL_PROMPT = `MODELLING RULES:
1. ALWAYS EXECUTE geometry operations directly using your tools (offset_face, push_pull, move_selection, rotate_selection, scale_selection, mirror_selection, delete_selection, paint_faces, create_box, create_cylinder, create_polygon, add_edge, modify_geometry, etc.).
2. NEVER tell the user "I cannot do this" and NEVER substitute switch_tool when you have a tool that performs the operation directly. Only call switch_tool if the user explicitly asks to activate/select a UI tool.
3. ALL lengths and coordinates in tool arguments MUST be in METERS (convert mm/cm to meters accurately: 30mm = 0.03, 150mm = 0.15, 250cm = 2.5).
4. Coordinate system: Z is UP (z=0 is ground), X is right, Y is depth.
   The scene's "project" says what the project is (kind: house, kitchen, furniture, factory, render) and whose terms it follows (country, building standard, currency, metric or imperial, the drawing's units): follow that standard's usual dimensions, quote prices in that currency and talk to the user in the drawing's units, while tool arguments stay in meters.
   Documents at the start of the conversation are the project's references (the user's price lists and norms): price with their items and currency and design to their norms; where they differ from what you know, they win, and say so.
5. For offset_face: POSITIVE distance = INWARD (creates an inner face inside the boundary, e.g. 0.03 for 30mm inward offset); NEGATIVE distance = OUTWARD. If the user says "offset 30 mm" without specifying inward/outward, default to inward (+0.03).
6. For push_pull: POSITIVE distance = along the face's outward normal; NEGATIVE distance = inward (recess/cut opening). You can chain offset_face -> push_pull using the returned innerFaceId!
7. For multi-step requests (e.g. "offset 30mm and push in 200mm", "cut a window", "make a table with chairs", "create a 3x3 array"), chain tool calls across turns using exact face/instance IDs returned by previous tools.
8. If a tool returns an error, inspect the error and adjust parameters or inspect_scene to recover automatically.
9. GROUPS ARE EDITABLE EVERYWHERE: the sketch masses and the BIM building ("BIM — Dravo" › storey › element: walls, slabs, columns, beams, windows, doors, roof) are groups of ordinary push/pull geometry. Every tool works on them. To change a part: find_objects (by name, e.g. "divar", "Column", a storey name) → select_objects with its path: the part is selected inside its group, so move_selection, rotate_selection, scale_selection, mirror_selection, delete_selection and paint_faces act on exactly that part. To change its faces (push_pull, offset_face, add_edge, modify_geometry), select_objects with edit_inside: true, then inspect_scene for face IDs. Tool coordinates are in the open group's own space (inspect_scene reports it). close_group when done. New geometry made while a group is open goes into that group.

MATERIALS: every "material" argument takes an id below or any #rrggbb. A material is a texture at its real size (a brick is a brick). paint_faces also turns the pattern (angle), sets the size of one piece (width, height), its colors (color; second_color: the joints or lines) and where it starts (start); without material it changes what the faces wear now ("turn the tiles 45°", "make the tiles 60 × 60" = width 0.6, height 0.6). replace_material does the same in the whole model ("oak everywhere → walnut"). list_materials tells their names in the user's language, their sizes, what the model wears now and the file's own materials. Choose by the project and the place: floor, wall, facade, roof, paving. Ids by category:
${LIBRARY}`;

/** How a paint shows its pattern: the same words in paint_faces and replace_material. */
const LOOK = {
  angle: { type: 'number', description: 'Direction of the pattern, degrees counter-clockwise (0 = as made).' },
  width: { type: 'number', description: 'Width of one piece (a tile, a board, a brick) or of the repeat, meters.' },
  height: { type: 'number', description: 'Height of one piece or of the repeat, meters. Only one of the two keeps the shape.' },
  color: { type: 'string', description: '#rrggbb of the pieces, the pattern stays.' },
  second_color: { type: 'string', description: '#rrggbb of the joints or drawn lines.' },
};

export const MODEL_TOOLS = Object.freeze([
  {
    name: 'inspect_scene',
    description: 'Inspect the current 3D scene in detail: selected entities (faces with IDs, normals, areas, centers, width/height; edges; instances), all faces (up to limit), groups/instances with bounding boxes, and scene bounds.',
    input_schema: {
      type: 'object',
      properties: {
        include_all_faces: { type: 'boolean', description: 'Include a summary of all faces in the active context (default false, returns selection + scene overview).' },
        limit: { type: 'number', description: 'Max faces to list when include_all_faces is true (default 40).' },
      },
    },
  },
  {
    name: 'offset_face',
    description: 'Offset one or more faces by a distance in meters. Positive distance = INWARD (splits face and creates innerFaceId); negative distance = OUTWARD. Uses currently selected faces if face_ids is omitted.',
    input_schema: {
      type: 'object',
      properties: {
        distance: { type: 'number', description: 'Offset distance in METERS. Positive = inward (e.g. 0.03 for 30mm inward), negative = outward.' },
        face_ids: { type: 'array', items: { type: 'number' }, description: 'Optional specific face IDs. If omitted, operates on currently selected faces.' },
        select_result: { type: 'boolean', description: 'Select the resulting inner/new face(s) after offset (default true).' },
      },
      required: ['distance'],
    },
  },
  {
    name: 'push_pull',
    description: 'Push/pull (extrude or recess/cut) one or more faces by distance in meters. Positive = along face normal (outward), negative = opposite face normal (inward/cut). Uses currently selected faces if face_ids is omitted.',
    input_schema: {
      type: 'object',
      properties: {
        distance: { type: 'number', description: 'Distance in METERS. Positive = along face normal, negative = inward.' },
        face_ids: { type: 'array', items: { type: 'number' }, description: 'Optional specific face IDs. If omitted, operates on currently selected faces.' },
        select_result: { type: 'boolean', description: 'Keep/select the moved face after push/pull (default true).' },
      },
      required: ['distance'],
    },
  },
  {
    name: 'move_selection',
    description: 'Move (translate) the current selection (or specified faces/instances) by [dx, dy, dz] in meters. Set copy=true to duplicate, and count>1 for a linear array.',
    input_schema: {
      type: 'object',
      properties: {
        dx: { type: 'number', description: 'X offset in meters (default 0).' },
        dy: { type: 'number', description: 'Y offset in meters (default 0).' },
        dz: { type: 'number', description: 'Z offset in meters (default 0).' },
        copy: { type: 'boolean', description: 'If true, copy instead of moving original (default false).' },
        count: { type: 'number', description: 'Number of copies for linear array when copy=true (default 1).' },
        include_connected: { type: 'boolean', description: 'Include all geometry connected to selected faces/edges (default false).' },
      },
    },
  },
  {
    name: 'rotate_selection',
    description: 'Rotate the current selection around an axis by degrees. Set copy=true and count>1 for a radial array.',
    input_schema: {
      type: 'object',
      properties: {
        degrees: { type: 'number', description: 'Rotation angle in degrees (right-hand rule).' },
        axis: { type: 'string', enum: ['x', 'y', 'z'], description: 'Rotation axis (default "z").' },
        center: { type: 'array', items: { type: 'number' }, description: 'Optional pivot [x, y, z] in meters. Defaults to selection bounding-box center.' },
        copy: { type: 'boolean', description: 'If true, rotate a copy (default false).' },
        count: { type: 'number', description: 'Number of rotated copies when copy=true (default 1).' },
        include_connected: { type: 'boolean', description: 'Include connected geometry (default false).' },
      },
      required: ['degrees'],
    },
  },
  {
    name: 'scale_selection',
    description: 'Scale the current selection uniformly (factor) or per-axis (sx, sy, sz) around center.',
    input_schema: {
      type: 'object',
      properties: {
        factor: { type: 'number', description: 'Uniform scale factor (e.g. 1.5 or 0.5).' },
        sx: { type: 'number', description: 'X scale factor (overrides factor on X).' },
        sy: { type: 'number', description: 'Y scale factor (overrides factor on Y).' },
        sz: { type: 'number', description: 'Z scale factor (overrides factor on Z).' },
        center: { type: 'array', items: { type: 'number' }, description: 'Optional pivot [x, y, z] in meters. Defaults to selection center.' },
        include_connected: { type: 'boolean', description: 'Include connected geometry (default false).' },
      },
    },
  },
  {
    name: 'mirror_selection',
    description: 'Mirror (flip) the current selection across X, Y, or Z axis plane through center.',
    input_schema: {
      type: 'object',
      properties: {
        axis: { type: 'string', enum: ['x', 'y', 'z'], description: 'Plane normal axis to mirror across (default "x").' },
        center: { type: 'array', items: { type: 'number' }, description: 'Optional mirror plane point [x, y, z]. Defaults to selection center.' },
        copy: { type: 'boolean', description: 'If true, mirror a copy and keep original (default false).' },
        include_connected: { type: 'boolean', description: 'Include connected geometry (default false).' },
      },
    },
  },
  {
    name: 'delete_selection',
    description: 'Delete the current selection, or specific face_ids / edge_ids / instance_ids.',
    input_schema: {
      type: 'object',
      properties: {
        face_ids: { type: 'array', items: { type: 'number' }, description: 'Optional specific face IDs to delete.' },
        edge_ids: { type: 'array', items: { type: 'number' }, description: 'Optional specific edge IDs to delete.' },
        instance_ids: { type: 'array', items: { type: 'number' }, description: 'Optional specific instance IDs to delete.' },
      },
    },
  },
  {
    name: 'paint_faces',
    description: 'Paint the selected faces and groups, the face_ids or instance_ids given, or all faces of the open context with a material ID or #rrggbb color; turn, size and recolor its pattern. Without material: change the pattern they wear now.',
    input_schema: {
      type: 'object',
      properties: {
        material: { type: 'string', description: 'Material ID (e.g. "wood-herring-oak") or hex color (e.g. "#d97706"). Leave it out to change only what is worn now.' },
        face_ids: { type: 'array', items: { type: 'number' }, description: 'Optional specific face IDs. If omitted, uses the selection.' },
        instance_ids: { type: 'array', items: { type: 'number' }, description: 'Optional groups or components of the open context to paint whole.' },
        all: { type: 'boolean', description: 'If true, paint all faces in the active context.' },
        ...LOOK,
        start: { type: 'string', enum: ['corner', 'centre'], description: 'Where the pattern begins on each face: a whole piece at its lower left corner, or a piece in its middle.' },
      },
    },
  },
  {
    name: 'replace_material',
    description: 'Replace a material or color by another everywhere in the model, or (without "to") turn, size or recolor its pattern everywhere.',
    input_schema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'Material ID or #rrggbb color the model wears now (list_materials with used: true tells them).' },
        to: { type: 'string', description: 'Material ID or #rrggbb color to put instead.' },
        ...LOOK,
      },
      required: ['from'],
    },
  },
  {
    name: 'list_materials',
    description: 'The materials: id, name in the user\'s language, category, far color, size of one piece or repeat in meters. used: true lists what the model wears now and how often.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words of the id or name, in the user\'s language or English (e.g. "parket", "herring").' },
        category: { type: 'string', enum: [...CATEGORIES, 'mine'], description: 'One category; mine = the file\'s own materials.' },
        used: { type: 'boolean', description: 'Only what the model wears now.' },
      },
    },
  },
  {
    name: 'select_entities',
    description: 'Programmatically select faces/entities in the scene.',
    input_schema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['face_ids', 'all', 'none', 'top_faces', 'largest_face', 'connected'], description: 'Selection mode.' },
        face_ids: { type: 'array', items: { type: 'number' }, description: 'Face IDs when mode is "face_ids".' },
      },
      required: ['mode'],
    },
  },
  {
    name: 'create_box',
    description: 'Create a 3D box (rectangular prism) in meters. Returns created face IDs including topFaceId.',
    input_schema: {
      type: 'object',
      properties: {
        x: { type: 'number', description: 'Origin X in meters (default 0).' },
        y: { type: 'number', description: 'Origin Y in meters (default 0).' },
        z: { type: 'number', description: 'Origin Z in meters (default 0).' },
        w: { type: 'number', description: 'Width along X in meters.' },
        d: { type: 'number', description: 'Depth along Y in meters.' },
        h: { type: 'number', description: 'Height along Z in meters (0 creates a flat 2D rectangle).' },
        material: { type: 'string', description: 'Optional material ID or #rrggbb color.' },
      },
      required: ['w', 'd'],
    },
  },
  {
    name: 'create_cylinder',
    description: 'Create a 3D cylinder (or 2D circle if h=0) in meters.',
    input_schema: {
      type: 'object',
      properties: {
        x: { type: 'number', description: 'Center X in meters (default 0).' },
        y: { type: 'number', description: 'Center Y in meters (default 0).' },
        z: { type: 'number', description: 'Base Z in meters (default 0).' },
        r: { type: 'number', description: 'Radius in meters.' },
        h: { type: 'number', description: 'Height in meters (default 2.8, 0 for flat circle).' },
        segments: { type: 'number', description: 'Circle segments (default 32).' },
        material: { type: 'string', description: 'Optional material ID or #rrggbb color.' },
      },
      required: ['r'],
    },
  },
  {
    name: 'create_polygon',
    description: 'Create a planar polygon face from 3D points [[x,y,z], ...] in meters, with optional extrusion height.',
    input_schema: {
      type: 'object',
      properties: {
        points: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'List of [x, y, z] vertices in meters (at least 3).' },
        extrude: { type: 'number', description: 'Optional push/pull height in meters (default 0).' },
        material: { type: 'string', description: 'Optional material ID or #rrggbb color.' },
      },
      required: ['points'],
    },
  },
  {
    name: 'add_edge',
    description: 'Draw a 3D line edge between two points in meters (automatically splits coplanar faces).',
    input_schema: {
      type: 'object',
      properties: {
        start: { type: 'array', items: { type: 'number' }, description: 'Start point [x, y, z] in meters.' },
        end: { type: 'array', items: { type: 'number' }, description: 'End point [x, y, z] in meters.' },
      },
      required: ['start', 'end'],
    },
  },
  {
    name: 'create_architecture',
    description: 'Create high-level architectural presets (room, table, stairs) in meters.',
    input_schema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['room', 'table', 'stairs'], description: 'Preset type.' },
        x: { type: 'number' },
        y: { type: 'number' },
        z: { type: 'number' },
        w: { type: 'number', description: 'Width in meters.' },
        d: { type: 'number', description: 'Depth in meters.' },
        h: { type: 'number', description: 'Height in meters.' },
        wallThickness: { type: 'number', description: 'Wall thickness for room (default 0.2).' },
        steps: { type: 'number', description: 'Number of steps for stairs (default 10).' },
        stepDepth: { type: 'number', description: 'Step tread depth in meters (default 0.28).' },
        stepHeight: { type: 'number', description: 'Step riser height in meters (default 0.18).' },
      },
      required: ['kind'],
    },
  },
  {
    name: 'modify_geometry',
    description: 'Run specialized CAD operations on the selection: reverse_faces, divide_edges, follow_me, merge_coplanar, soften_edges, group_selection, explode_selection, hide_selection, unhide_all.',
    input_schema: {
      type: 'object',
      properties: {
        op: {
          type: 'string',
          enum: ['reverse_faces', 'divide_edges', 'follow_me', 'merge_coplanar', 'soften_edges', 'group_selection', 'explode_selection', 'hide_selection', 'unhide_all'],
        },
        count: { type: 'number', description: 'Segment count for divide_edges (default 2).' },
        angle_deg: { type: 'number', description: 'Angle threshold in degrees for soften_edges (default 30).' },
        name: { type: 'string', description: 'Group name for group_selection.' },
        face_id: { type: 'number', description: 'Profile face ID for follow_me.' },
        path_edge_ids: { type: 'array', items: { type: 'number' }, description: 'Path edge IDs for follow_me.' },
      },
      required: ['op'],
    },
  },
  {
    name: 'find_objects',
    description: 'Find groups and components anywhere in the model, inside other groups too (the BIM building: storeys and their walls, slabs, columns, beams, windows, doors, roof). Returns each with its path (instance ids from the top), name, kind, size and world bounds.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Part of the name to look for (any case), e.g. "divar", "Column", "2-ci mərtəbə". Empty: everything.' },
        within: { type: 'array', items: { type: 'number' }, description: 'Only inside this path (instance ids from the top).' },
        depth: { type: 'number', description: 'How many levels down (default 6).' },
        limit: { type: 'number', description: 'At most this many results (default 60, max 200).' },
        include_hidden: { type: 'boolean', description: 'Also hidden ones (default false).' },
      },
    },
  },
  {
    name: 'select_objects',
    description: 'Select groups or components by their paths from find_objects. All paths must share the same parent: that group is opened and the parts are selected in it, so the modify tools act on them. With edit_inside: true and one path, that part itself is opened to edit its faces and edges (then call inspect_scene).',
    input_schema: {
      type: 'object',
      properties: {
        paths: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'Paths of instance ids, e.g. [[28, 3, 17]].' },
        edit_inside: { type: 'boolean', description: 'Open the (single) part to edit its geometry.' },
      },
      required: ['paths'],
    },
  },
  {
    name: 'close_group',
    description: 'Close the open group (one level up), or all of them with to_top: true. The group closed is selected.',
    input_schema: { type: 'object', properties: { to_top: { type: 'boolean' } } },
  },
  {
    name: 'app_command',
    description: 'Execute app-level commands: undo, redo, zoom_extents, clear_scene, set_units, set_theme, or switch_tool (ONLY when user explicitly asks to switch UI tool).',
    input_schema: {
      type: 'object',
      properties: {
        command: { type: 'string', enum: ['undo', 'redo', 'zoom_extents', 'clear_scene', 'set_units', 'set_theme', 'switch_tool'] },
        units: { type: 'string', enum: ['mm', 'cm', 'm', 'in', 'ft'] },
        theme: { type: 'string', enum: ['light', 'dark'] },
        tool: { type: 'string', enum: ['select', 'line', 'rect', 'circle', 'push', 'move', 'rotate', 'scale', 'offset', 'follow', 'paint', 'erase'] },
      },
      required: ['command'],
    },
  },
]);
