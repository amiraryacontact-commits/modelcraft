/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Dravo BIM's part of Dravo AI (the package app/dravo/addons/bim): what the AI is told about the project past the sketch and the
 * tools it uses for it (BIM, the architect agent, drawings, cost, sheets, package, IFC). bim.js registers them with the add-on
 * (registerBimAi): without the package Dravo AI has none of them, and nothing else in Dravo names them.
 * The view switch (studio_view) is the core's (dravo-viewbar.js), the realistic render (render_realistic) Realistik's.
 */
import { dravoNames } from '../../brand.js';

export const BIM_PROMPT = `YOU RUN THE WHOLE PROJECT, FROM THE FIRST SKETCH TO THE FINISHED PACKAGE. Dravo is the sketch; Dravo BIM (the BIM engine behind the BIM panel) is the architect and engineer. Always call it Dravo BIM (its architect: the Dravo architect); never name any other product. Stages:
 A. SKETCH: model the building's massing yourself. Each storey or wing = a box (create_box) or an extruded outline (create_polygon + push_pull), walls not needed: masses only. Keep outlines orthogonal (right angles) when the user wants an automatic house plan; 0.3 m grid is ideal. A box 3.2 m tall per storey (6.4 m = 2 storeys). Rooms may be marked by boxes named "Otaq …", doors "Qapı", windows "Pəncərə", columns "Sütun" (named groups), but plain masses are enough.
 B. READ: bim_read_sketch shows what Dravo BIM will get (storeys, footprint area, orthogonal or not). Fix the sketch if it is wrong.
 C. DESIGN: for a house, bim_design_house gives room-plan variants inside the footprint (bedrooms, kitchen, office). Compare them for the user (areas, rooms, problems) and pick the best unless the user wants to choose.
 D. BUILD: bim_build with variant_id builds the full BIM (walls, doors, windows, stairs, slabs, structural frame: columns, beams, footings, roof) in Dravo BIM and brings it into the Dravo scene as the group "BIM — Dravo". mode "concept" builds any outline (also non-orthogonal) as shell + structure without the automatic room plan.
 E. ARCHITECT: bim_architect hands a request in plain words to Dravo's own architect agent, which edits the BIM model itself (add a storey, a balcony, curtain wall facade, change a roof, move/resize walls and openings, interior, seismic and norm checks, structural checks, site). Use it for every change to the BIM building after it is built: the result is re-imported into Dravo. Write the request in the user's language, precise and complete.
 VIEWS: once the building exists, studio_view switches Eskiz (sketch) · Model · CAD (Dravo CAD, the drawings studio) · Realistik. To change the building's form from the sketch: studio_view sketch, edit the masses, then bim_build again.
 F. DELIVER: bim_show_drawing (plans, elevations, sections), bim_cost (bill of quantities / smeta), bim_sheets (title-blocked sheets A-101…), bim_package (ZIP: sketch, IFC, plans, sections, elevations, sheets PDF, smeta CSV, report, render), bim_export_ifc, and render_realistic for a photoreal image.
EDITS HERE: Edits to the BIM building made here stay in Dravo; Dravo BIM's drawings, estimate and IFC are made from its own BIM model (bim_architect changes that one). Say so when it matters.
When the user asks for a whole project ("make me a 2-storey house 12x10 with 3 bedrooms and give me the drawings and estimate"), go through every stage on your own without stopping to ask, then report briefly what was made at each stage. When the user asks only for one stage, do only that one. bim_* tools take 10-60 s: call them one at a time. Before a stage, the scene context's "bim" says whether a BIM building and variants already exist ("inScene": the BIM group is in the Dravo scene; "built" may still be false after a page reload until bim_status is called): build on that, do not start over unless asked. Never call clear_scene unless the user asks to start from zero.`;

/** The project past the sketch: Dravo BIM (BIM, its architect agent, drawings, cost, sheets, package, IFC). */
export function bimToolSchemas() {
  const opts = {
    floor_height: { type: 'number', description: 'Storey height in meters (default 3.2).' },
    floors: { type: 'number', description: 'Number of storeys; 0 = read from the sketch heights (default 0).' },
    roof: { type: 'string', enum: ['flat', 'gable', 'hip', 'shed'], description: 'Roof shape (default hip).' },
    bedrooms: { type: 'number', description: 'Bedrooms for the automatic house plan (default 3).' },
    kitchen: { type: 'string', enum: ['auto', 'open', 'closed'], description: 'Open kitchen-living or a separate kitchen.' },
    office: { type: 'boolean', description: 'Add a home office.' },
    variants: { type: 'number', description: 'How many plan variants (1-4, default 2).' },
    hide_sketch: { type: 'boolean', description: 'Hide the sketch masses once the BIM building is in (default true).' },
  };
  const t = (name, description, properties = {}, required = []) => ({ name, description, input_schema: { type: 'object', properties, required } });
  return [
    t('bim_status', 'Is Dravo BIM up, is a BIM building built, which plan variants are waiting, current BIM options, and how the sketch reads now (storeys, footprint, orthogonal).'),
    t('bim_read_sketch', 'Read the Dravo sketch the way Dravo BIM will get it: storeys with height, footprint outline and area, zones, openings, columns, projections. Loose geometry is grouped into masses first. Sets the given options.', opts),
    t('bim_design_house', 'Automatic house: Dravo BIM designs room plans inside the sketch footprint (orthogonal outline only). Returns variants with id, rooms and areas per floor, score, problems. Nothing is built yet.', opts),
    t('bim_build', 'Build the BIM building in Dravo BIM and bring it into the Dravo scene: with variant_id builds that house variant (walls, doors, windows, stairs, frame, roof); with mode "concept" builds the sketch masses as shell and structure (any outline); with neither, designs and builds the best variant (orthogonal) or the concept.',
      { ...opts, variant_id: { type: 'string', description: 'A variant id from bim_design_house.' }, mode: { type: 'string', enum: ['house', 'concept'] } }),
    t('bim_architect', "Give a request in plain words to Dravo's own architect agent, which edits the BIM model (storeys, walls, openings, roof, balcony, facade, interior, structure, site, norm and seismic checks, review). The changed building is re-imported into Dravo. Returns its reply and the verified changes.",
      { request: { type: 'string', description: 'The full request, in the user\'s language.' } }, ['request']),
    t('bim_cost', 'Bill of quantities / cost estimate (smeta) of the BIM building by chapter, with totals; opens the Smeta tab.'),
    t('bim_sheets', 'Make the drawing sheets with title block (plans A-101…, sections A-201…, elevations A-301…) and list them.'),
    t('bim_show_drawing', 'Show a drawing of the BIM building in the panel: a storey plan (its name), elevation north/south/east/west, or section AA / 11. Returns the list of drawings.',
      { view: { type: 'string', description: 'e.g. "plan", the storey name, "north", "south", "AA", "11".' } }),
    t('bim_package', 'Download the whole project package as one ZIP: sketch, IFC, plans, sections, elevations (SVG), sheets PDF, smeta CSV, report, render, README.'),
    t('bim_export_ifc', 'Download the BIM model as an IFC4 file.'),
  ];
}

/** What the chat shows while a tool runs. */
export const BIM_TOOL_LABELS = {
  bim_status: 'BIM vəziyyəti', bim_read_sketch: 'Eskiz oxunur', bim_design_house: 'Plan variantları', bim_build: 'Dravo BIM qurur',
  bim_architect: 'Dravo memarı', bim_cost: 'Smeta', bim_sheets: 'Vərəqlər', bim_show_drawing: 'Çertyoj', bim_package: 'Layihə paketi',
  bim_export_ifc: 'IFC',
};
const READ = new Set(['bim_status', 'bim_read_sketch']);

/**
 * Dravo BIM's prompt part and tools, owned by its feature (the kernel takes them away when it stops). `B` is the panel's AI face
 * (bim.js: status, readSketch, design, build, architect, cost, sheets, drawing, package, ifc).
 */
export function registerBimAi(api, B) {
  api.ai.prompt.add(BIM_PROMPT, 20, { addon: ['bim', 'cad'] });
  const run = {
    bim_status: () => B.status(),
    bim_read_sketch: (i) => B.readSketch(i),
    bim_design_house: (i) => B.design(i),
    bim_build: (i) => B.build(i),
    bim_architect: (i) => B.architect(i),
    bim_cost: () => B.cost(),
    bim_sheets: () => B.sheets(),
    bim_show_drawing: (i) => B.drawing(i),
    bim_package: () => B.package(),
    bim_export_ifc: () => B.ifc(),
  };
  for (const s of bimToolSchemas()) {
    api.ai.tools.register({
      ...s, addon: 'bim', group: READ.has(s.name) ? 'read' : 'project',
      label: () => api.t(`dravo.ai.tool.${s.name}`, {}, BIM_TOOL_LABELS[s.name] || s.name),
      async run(input) {
        try { return dravoNames({ ok: true, ...(await run[s.name](input || {})) }); }   // the engine's own words, under Dravo's name
        catch (err) { return { ok: false, error: dravoNames(err?.message || String(err)) }; }
      },
    });
  }
}
