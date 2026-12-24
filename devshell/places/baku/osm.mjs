// SPDX-License-Identifier: Apache-2.0
// The map of central Baku for map.py: buildings, walls, coast, parks, main roads and piers of OpenStreetMap (ODbL,
// © OpenStreetMap contributors), as Overpass gives them. node devshell/places/baku/osm.mjs <out folder>
import fs from 'node:fs';
import path from 'node:path';

const out = process.argv[2], BOX = [40.332, 49.791, 40.395, 49.877];   // south, west, north, east: what the heights (Terrarium 14/10458…10461/6179…6182) cover
const b = BOX.join(',');
const PARTS = {
  buildings: `way["building"](${b});relation["building"](${b});way["building:part"](${b});relation["building:part"](${b});`,
  land: `way["natural"~"coastline|water|beach|wood|scrub"](${b});relation["natural"="water"](${b});way["leisure"~"park|garden|pitch"](${b});relation["leisure"="park"](${b});way["landuse"~"grass|forest|cemetery"](${b});way["place"="square"](${b});way["man_made"~"pier|breakwater|groyne"](${b});way["barrier"="city_wall"](${b});way["historic"="citywalls"](${b});nwr["man_made"~"tower|mast"](${b});nwr["attraction"~"big_wheel"](${b});node["natural"="tree"](${b});`,
  roads: `way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|pedestrian|unclassified)(_link)?$"](${b});`,
};
for (const [name, q] of Object.entries(PARTS)) {
  const file = path.join(out, `${name}.json`);
  if (fs.existsSync(file)) { console.log(name, 'here already'); continue; }
  const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'osm-extract/1.0' }, body: 'data=' + encodeURIComponent(`[out:json][timeout:170];(${q});out geom;`) });
  if (!r.ok) { console.log(name, r.status, (await r.text()).replace(/<[^>]+>/g, ' ').slice(0, 200)); process.exitCode = 1; continue; }
  const text = await r.text();
  fs.writeFileSync(file, text);
  console.log(name, JSON.parse(text).elements.length, (text.length / 1e6).toFixed(1) + ' MB');
}
