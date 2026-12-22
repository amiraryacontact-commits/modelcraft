#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-dravo-bim.mjs — Dravo's sketch as a Dravo BIM concept (dravo/addons/bim/concept.js, docs/plans/dravo-bim-plan.md):
 * storeys cut from the masses, footprints, a projection, room zones, doors, windows, columns, a flat sketch, the origin.
 *   node bin/test-dravo-bim.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m, got) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (got !== undefined ? ' -> ' + JSON.stringify(got) : '')); } };
const section = (s) => console.log('\n== ' + s);
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

const I18N = await import(path.join(APP, 'i18n.js'));
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const M = await import(path.join(APP, 'model.js'));
const C = await import(path.join(APP, 'dravo/addons/bim/concept.js'));

/** A top-level group named `name`: a polygon at height z, pulled up `h` (0: left flat). */
function block(model, name, pts, z, h) {
  return model.change(name, (m) => {
    const before = new Set(m.root.faces.keys());
    M.addPolygon(m.root, pts.map(([x, y]) => [x, y, z]));
    const f = [...m.root.faces.keys()].find((id) => !before.has(id));
    if (h) M.pushPull(m.root, f, h);
    const mine = [...m.root.faces.keys()].filter((id) => !before.has(id));
    return m.makeGroup(m.root, M.connected(m.root, [{ t: 'f', id: mine[0] }]), 'group', name);
  });
}
const rect = (x, y, w, d) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const area = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

section('roles');
ok(C.roleOf('Qonaq otağı') === 'zone' && C.roleOf('Room 2') === 'zone' && C.roleOf('Qapı 1') === 'door' && C.roleOf('Pəncərə') === 'window'
  && C.roleOf('Sütun') === 'column' && C.roleOf('BIM — Dravo') === 'bim' && C.roleOf('BIM — 3DGEN') === 'bim' && C.roleOf('Kütlə') === 'mass' && C.roleOf('') === 'mass', 'names map to roles');

section('an L-shaped house of two storeys');
{
  const model = new M.Model(); model.units = 'm';
  // an L, 12 x 9 with a 4 x 3 corner out, 6.4 m tall, standing at (100, 50)
  block(model, 'Ev', [[100, 50], [112, 50], [112, 56], [108, 56], [108, 59], [100, 59]], 0, 6.4);
  block(model, 'Eyvan', rect(112, 51, 2, 3), 0, 3.2);                     // a projection on the ground floor only
  block(model, 'Qonaq otağı', rect(100, 50, 6, 6), 0, 0);                // a zone drawn flat on the ground floor
  block(model, 'Yataq otağı', rect(100, 50, 5, 5), 3.2, 0);              // one on the upper floor
  block(model, 'Qapı', rect(102, 49.9, 1, 0.2), 0, 2.1);                 // a door in the south wall
  block(model, 'Pəncərə', rect(108, 49.9, 1.5, 0.2), 4.1, 1.4);          // a window upstairs, its sill 0.9 above the floor
  block(model, 'Sütun', rect(105.85, 55.85, 0.3, 0.3), 0, 3.2);
  const { concept, origin, report } = C.conceptFromModel(model, { floorHeight: 3.2, roof: 'gable', name: 'Test evi' });
  ok(concept && concept.storeys.length === 2, 'two storeys of 3.2 m', concept?.storeys.length);
  ok(origin.x === 100 && origin.y === 49.9 && origin.z === 0, 'the origin: the lowest corner of everything read', origin);
  const [s1, s2] = concept.storeys;
  ok(near(s1.height, 3.2) && near(s2.height, 3.2), 'each 3.2 m high');
  ok(s1.footprint.length === 6 && near(area(s1.footprint), 12 * 9 - 4 * 3, 1e-6), 'the footprint: the L, six corners, 96 m²', s1.footprint);
  ok(area(s1.footprint) > 0, 'wound anticlockwise');
  ok(s1.footprint.every(([x, y]) => x >= 0 && y >= 0), 'moved to the origin');
  ok(s1.extrusions.length === 1 && near(Math.abs(area(s1.extrusions[0].points)), 6), 'the ground floor has the 2 x 3 projection', s1.extrusions);
  ok(s2.extrusions.length === 0 && near(area(s2.footprint), 96), 'the upper floor: the L alone');
  ok(C.orthogonal(s1.footprint), 'the L is orthogonal');
  ok(s1.zones.length === 1 && s1.zones[0].name === 'Qonaq otağı' && near(area(s1.zones[0].points), 36), 'the living room zone on the ground floor', s1.zones);
  ok(s2.zones.length === 1 && s2.zones[0].name === 'Yataq otağı' && near(area(s2.zones[0].points), 25), 'the bedroom zone upstairs', s2.zones);
  ok(s1.openings.length === 1 && s1.openings[0].kind === 'door' && near(s1.openings[0].width, 1) && near(s1.openings[0].height, 2.1)
    && near(s1.openings[0].x, 2.5) && near(s1.openings[0].y, 0.1), 'the door: 1 m wide, 2.1 m high, at the middle of its box', s1.openings);
  ok(s2.openings.length === 1 && s2.openings[0].kind === 'window' && near(s2.openings[0].width, 1.5) && near(s2.openings[0].sill, 0.9, 1e-9), 'the window upstairs, its sill 0.9 m', s2.openings);
  ok(s1.columns.length === 1 && near(s1.columns[0][0], 6) && near(s1.columns[0][1], 6.1), 'the column at its middle', s1.columns);
  ok(concept.roof === 'gable' && concept.name === 'Test evi', 'the roof and the name');
  ok(report.masses === 2 && report.zones === 2 && report.openings === 2 && report.columns === 1, 'the report counts', report);
  // only the selection; a hidden placement is left out
  const ev = [...model.root.insts].find(([, i]) => (i.name || model.def(i.def).name) === 'Ev')[0];
  const only = C.conceptFromModel(model, { iids: [ev], floorHeight: 3.2 });
  ok(only.concept.storeys.length === 2 && only.concept.storeys[0].extrusions.length === 0 && only.report.zones === 0, 'only the selection is read');
  // a building Dravo BIM made earlier is not read again
  block(model, 'BIM — Dravo', rect(100, 50, 30, 30), 0, 20);
  ok(C.conceptFromModel(model, { floorHeight: 3.2 }).concept.storeys.length === 2, 'a BIM group is skipped');
}

section('a flat sketch on the ground');
{
  const model = new M.Model(); model.units = 'm';
  block(model, 'Plan', [[0, 0], [10, 0], [10, 8], [0, 8]], 0, 0);
  const { concept, report } = C.conceptFromModel(model, { floors: 2, floorHeight: 3 });
  ok(concept.storeys.length === 2 && concept.storeys.every((s) => near(area(s.footprint), 80) && near(s.height, 3)), 'two storeys of 3 m from the drawn outline', concept.storeys.map((s) => s.footprint));
  ok(report.notes.includes('flat'), 'said to be flat');
  ok(concept.roof === 'hip', 'the roof by default: hip');
}

section('nothing to build');
{
  const model = new M.Model(); model.units = 'm';
  block(model, 'Otaq', rect(0, 0, 4, 4), 0, 0);
  const r = C.conceptFromModel(model, {});
  ok(r.concept === null && r.report.notes.includes('no-mass'), 'zones alone are no building');
  ok(!C.orthogonal([[0, 0], [4, 0], [2, 3]]), 'a triangle is not orthogonal');
}

section('Dravo BIM drawings as SVG');
{
  const { drawingSvg } = await import(path.join(APP, 'dravo/addons/bim/bim.js'));
  const svg = drawingSvg({
    scale: 50, bounds: [0, 0, 10, 8],
    pens: [
      { layer: 'CUT', stroke: '#000000', width: 0.5, segments: [0, 0, 10, 0, 10, 0, 10, 8] },
      { layer: 'HIDDEN', stroke: '#666666', width: 0.18, dash: [1.5, 1], segments: [0, 4, 10, 4] },
      { layer: 'DRAFT-FILL', stroke: null, width: 0, fill: '#000000', loops: [[[0, 0], [1, 0], [1, 1]]] },
      { layer: 'TEXT', stroke: '#000000', width: 0, texts: [{ x: 5, y: 2, text: 'Qonaq <otağı> & "mətbəx"', height: 2.5, angle: 90, anchor: 'start', baseline: 'bottom' }] },
    ],
  }, { title: 'Plan' });
  ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.2 -9.2 12.4 10.4"'), 'the view box: the bounds and 1.2 m around, y turned down', svg.slice(0, 90));
  ok(svg.includes('d="M0 0L10 0M10 0L10 -8"') && svg.includes('stroke-width="0.025"'), 'segments as one path, y flipped, 0.5 mm at 1:50 = 25 mm');
  ok(svg.includes('stroke-dasharray="0.075 0.05"'), 'dashes in paper mm at the scale');
  ok(svg.includes('<path d="M0 0L1 0L1 -1Z" fill="#000000"'), 'a filled loop');
  ok(svg.includes('>Qonaq &lt;otağı&gt; &amp; &quot;mətbəx&quot;</text>') && svg.includes('font-size="0.125"') && svg.includes('rotate(-90 5 -2)')
    && svg.includes('text-anchor="start"') && svg.includes('dominant-baseline="text-after-edge"'), 'text: escaped, 2.5 mm high at 1:50, turned, anchored');
  ok(svg.includes('<title>Plan</title>') && !/<script/i.test(svg), 'titled, no script');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
