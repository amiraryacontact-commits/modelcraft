/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo Metal's part of Dravo AI (the package app/dravo/addons/metal): what the AI is told about steel buildings and the
 * tools that drive the panel (metal.js). Owned by the feature: the kernel takes them away when it stops.
 */
import { KINDS, ROLES, PROFILES, CLADDINGS, PANEL_THICKNESS, limits, profileNames } from './engine.js';

const range = (kind, k) => limits(kind, k).join('–');

export const METAL_PROMPT = `## Dravo Metal (steel buildings)
Dravo Metal builds steel buildings in the model: ${Object.entries(KINDS).map(([k, v]) => `${k} (${v})`).join(', ')}. Sizes in metres; each kind takes its own numbers (metal_set and metal_build say so when one does not apply):
- warehouse, hangar, workshop: span (${range('warehouse', 'span')}), bays × bay (the length: bay count × bay spacing ${range('warehouse', 'bay')}), eave (${range('warehouse', 'eave')}), pitch in degrees (${range('warehouse', 'pitch')}), roof duo or mono, an optional gable door (a hangar's wide door), bracing.
- barnhouse (steep roof, low eave, a collar tie in each frame): span (${range('barnhouse', 'span')}), bays × bay (${range('barnhouse', 'bay')}), eave (${range('barnhouse', 'eave')}), pitch (${range('barnhouse', 'pitch')}), bracing.
- aframe (rafters from the ground to the ridge; the height comes from span and pitch): span (${range('aframe', 'span')}), bays × bay (${range('aframe', 'bay')}), pitch (${range('aframe', 'pitch')}), bracing.
- container (a house of ISO shipping containers): size 20 or 40 ft, hc (high cube), cols side by side (${range('container', 'cols')}, the walls between them are taken out), levels (${range('container', 'levels')}).
- tower (a four-legged lattice tower of angles): height (${range('tower', 'height')}), base and top width (${range('tower', 'base')}, ${range('tower', 'top')}), panels (0: chosen for you), bracing x, k or z, platform (a deck with a railing on top), ladder, cage (its safety cage).
- Cladding (every kind but container and tower; none until asked for): cladding ${Object.entries(CLADDINGS).map(([k, v]) => `${k} (${v})`).join(', ')}, panelT ${PANEL_THICKNESS.join(', ')} mm for sandwich. With it: windows (how many on each long wall, in the bays without cross bracing; not for aframe), winW, winH, sill (metres from the ground), doors (1 × 2.1 m, in the front gable), glazed (barnhouse, aframe: the front gable in glass). A hall's door is a sectional gate in the far gable. A container has its own walls: windows in the long outer ones, one door a container in the front ends, glazed front ends.
- Joints (every kind but container; on unless joints is false): base plates and anchors, end plates with bolts at the eaves and the ridge, haunches in the halls, rafters over 12 m spliced, gussets, cleats for purlins and rails. With them the cut list gives each piece's true length and the angles of its ends; without them, centre-line lengths. A tower of angles is bolted: leg splices, brace bolts, gussets (a tube in its lattice: base plates only); a container is welded.
Every member is a catalogue profile (each kind has its own roles; IPE, HEA, HEB, Z and C purlins and rails, SHS, equal angles L, round bars). Dravo Metal chooses them by rule of thumb; the person (or you, when asked) may set any role's profile: ${Object.entries(ROLES).map(([k, v]) => `${k} (${v})`).join(', ')}.
- metal_state first when the user talks about the steel building; metal_build makes or updates it in the model (one undo step, the old hall replaced where it stood); metal_cut_list gives the workshop's list and the mass; metal_profiles lists the catalogue.
- The profiles are NOT a structural design: say so when you give masses or profiles, and that an engineer checks them before production.
- Built: the steel, the cladding with its windows, doors and gate, and the steel round them. Not yet: the fixing of the opening frames and of a gate's beam, the fixing of a tower's deck and railing, stairs, gutters, insulation or lining of a container, interior. The flashings are counted in metres; only the ridge's is drawn.
- The joints are sized by rule of thumb too: the strength of bolts, plates, welds and anchors is not checked. Say so with them.
- The cladding's area and mass are given apart from the steel; the panels' own span and load are not checked (the maker's tables): say so with them. A water tank, an antenna mast on guys, a three-legged or a tubular tower is not built yet: say so rather than imitating one.
- A tower's wind, foundation and anchors are not worked out, its ladder has a safety cage but no rest platforms: say so with its numbers.
- The workshop: metal_workshop gives the material order, bar cutting with waste, operations and hours (assumed norms: say so), and the part marks; metal_export makes the files: shop drawings (PDF), DSTV NC1 for CNC machines (zip), SDNF for Tekla and Advance Steel, the production plan (PDF). The DSTV files have not been run on a real machine yet: say they are to be tried in the machine's viewer first. metal_to_bim sends the steel into the open Dravo BIM project (it replaces what it sent before); only when the person asks for it.
- Side by side containers lose load-bearing walls: say that the openings need an engineer's reinforcement.`;

const NUM = (d) => ({ type: 'number', description: d });
export function metalToolSchemas() {
  const spec = {
    kind: { type: 'string', enum: Object.keys(KINDS), description: `${Object.entries(KINDS).map(([k, v]) => `${k} (${v})`).join(', ')}. A new kind starts from its preset; the other values given change it.` },
    span: NUM('Span across the frames, m (not for a container)'), bays: { type: 'integer', description: 'Number of bays (1–40)' }, bay: NUM('Bay spacing, m'),
    eave: NUM('Eave height, m (not for aframe, container)'), pitch: NUM('Roof pitch, degrees'),
    roof: { type: 'string', enum: ['duo', 'mono'] },
    door: { type: 'object', description: 'A door in the far gable (hangar); width 0 or null for none', properties: { width: NUM('m'), height: NUM('m') } },
    size: { type: 'integer', enum: [20, 40], description: 'Container length, ft' }, hc: { type: 'boolean', description: 'High cube container (2.90 m) instead of standard (2.59 m)' },
    cols: { type: 'integer', description: 'Containers side by side' }, levels: { type: 'integer', description: 'Containers stacked' },
    height: NUM('Tower height, m'), base: NUM('Tower width at the ground, m'), top: NUM('Tower width at the top, m (not more than base)'),
    panels: { type: 'integer', description: 'Tower panels one over another; 0 chooses' }, bracing: { type: 'string', enum: ['x', 'k', 'z'], description: 'Tower bracing on each face' },
    platform: { type: 'boolean', description: 'A deck with a railing on the tower' }, ladder: { type: 'boolean', description: 'A ladder up the tower' },
    cage: { type: 'boolean', description: 'A safety cage round the tower\'s ladder (default true)' },
    joints: { type: 'boolean', description: 'Joints: plates, bolts and true cut lengths (default true)' },
    cladding: { type: 'string', enum: Object.keys(CLADDINGS), description: 'What covers the building: none, sandwich panels, or trapezoidal steel sheet' }, panelT: { type: 'integer', enum: PANEL_THICKNESS, description: 'Sandwich panel thickness, mm' },
    windows: { type: 'integer', description: 'Windows on each long wall (needs cladding, except a container)' }, winW: NUM('Window width, m'), winH: NUM('Window height, m'), sill: NUM('Height of the windows\' lower edge, m'),
    doors: { type: 'integer', description: 'Personal doors in the front gable (a container: one in each front end)' }, glazed: { type: 'boolean', description: 'The front gable in glass (barnhouse, aframe, container)' },
    bracedBays: { type: 'string', enum: ['ends', 'all'], description: 'Bracing in the end bays, or every second bay' },
    profiles: { type: 'object', description: `Profiles by role (${Object.keys(ROLES).join(', ')}), a catalogue name like "IPE 400", "HEA 300", "Z200×2", "SHS 100×4", "RD 20", or "auto"`, additionalProperties: { type: 'string' } },
  };
  return [
    { name: 'metal_state', description: 'Dravo Metal: the steel building as it is set (kind, sizes, profiles), its mass and whether it is in the model.', input_schema: { type: 'object', properties: {} } },
    { name: 'metal_set', description: 'Change the steel building\'s numbers or profiles without building it (the panel shows the new mass at once).', input_schema: { type: 'object', properties: spec } },
    { name: 'metal_build', description: 'Build the steel building into the model (or update the one there), with any changes given. One undo step.', input_schema: { type: 'object', properties: spec } },
    { name: 'metal_cut_list', description: 'The cut list: members by role, profile and cut length with end angles, count and mass; totals per profile; joint plates, bolts and anchors; the sheets of a container; the cladding panels, openings and flashings. save: pdf or csv also saves it as a file.', input_schema: { type: 'object', properties: { save: { type: 'string', enum: ['pdf', 'csv'] } } } },
    { name: 'metal_workshop', description: 'The workshop plan: bars and plates to order with waste, operations with hours, part marks. crew and price (per kg) are kept when given.', input_schema: { type: 'object', properties: { crew: { type: 'integer', description: 'Workers in the shop' }, price: NUM('Steel price for 1 kg, in the person\'s currency') } } },
    { name: 'metal_export', description: 'Save a workshop file: drawings (shop drawings, PDF), dstv (NC1 files for CNC, zip), sdnf (for Tekla, Advance Steel, SDS2), plan (production plan, PDF).', input_schema: { type: 'object', properties: { file: { type: 'string', enum: ['drawings', 'dstv', 'sdnf', 'plan'] } }, required: ['file'] } },
    { name: 'metal_to_bim', description: 'Send the steel building into the open Dravo BIM project as its columns, beams, members and plates. It replaces the steel sent before.', input_schema: { type: 'object', properties: {} } },
    { name: 'metal_profiles', description: 'The profile catalogue (names and kg/m) for some families.', input_schema: { type: 'object', properties: { families: { type: 'array', items: { type: 'string', enum: ['IPE', 'HEA', 'HEB', 'Z', 'C', 'SHS', 'L', 'RD', 'FL'] } } } } },
  ];
}
export const METAL_TOOL_LABELS = { metal_state: 'Metal karkas', metal_set: 'Metal ölçüləri', metal_build: 'Metal karkas qurulur', metal_cut_list: 'Kəsim siyahısı', metal_profiles: 'Profil kataloqu', metal_workshop: 'İstehsal planı', metal_export: 'İstehsal faylı', metal_to_bim: 'BIM-ə göndərilir' };
const READ = new Set(['metal_state', 'metal_cut_list', 'metal_profiles', 'metal_workshop', 'metal_export']);

/** `M` is the panel's face (metal.js: open, state, set, build, cutList, saveCutList). */
export function registerMetalAi(api, M) {
  api.ai.prompt.add(METAL_PROMPT, 22, { addon: 'metal' });
  const run = {
    metal_state: () => M.state(),
    metal_set: (i) => { M.open(true); return M.set(i); },
    metal_build: (i) => M.build(i),
    metal_cut_list: async (i) => { const c = M.cutList(); if (i.save) await M.saveCutList(i.save); return { ...c, saved: i.save || null }; },
    metal_workshop: (i) => M.workshop(i),
    metal_export: (i) => M.saveFile(i.file),
    metal_to_bim: () => M.toBim(),
    metal_profiles: (i) => ({ profiles: profileNames(...(i.families || [])).map((n) => ({ name: n, kg: PROFILES.get(n).kg })) }),
  };
  for (const s of metalToolSchemas()) {
    api.ai.tools.register({
      ...s, addon: 'metal', group: READ.has(s.name) ? 'read' : 'project',
      label: () => api.t(`dravo.ai.tool.${s.name}`, {}, METAL_TOOL_LABELS[s.name]),
      async run(input) {
        try { return { ok: true, ...(await run[s.name](input || {})) }; }
        catch (err) { return { ok: false, error: String(err?.message || err) }; }
      },
    });
  }
}
