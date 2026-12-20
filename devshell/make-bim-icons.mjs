// The BIM studio icons (dravo-bim-studio.js) in the Dravo two-tone pack: an accent part and an ink part, four variants.
// node devshell/make-bim-icons.mjs  → sketchup-inspired-svg-icon-pack/icons/{orange-black,orange-white,monochrome-black,monochrome-white}/bim-*.svg
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'sketchup-inspired-svg-icon-pack', 'icons');
const ACCENT = '#D97757', BLACK = '#171717', WHITE = '#FFFFFF';

/** name: [accent markup, ink markup] — 24×24, stroke 1.65, round caps, as the rest of the pack. */
const ICONS = {
  'bim-wall': ['<path d="M3 9h18v10H3z"/>', '<path d="M3 14h18M8 9v5M14 9v5M11 14v5M17 14v5"/>'],
  'bim-door': ['<path d="M7 21V4h10v17"/>', '<path d="M4 21h16M14 13h.1"/>'],
  'bim-window': ['<rect x="4" y="5" width="16" height="14" rx="1"/>', '<path d="M12 5v14M4 12h16"/>'],
  'bim-room': ['<path d="M4 4h16v16H4z"/>', '<path d="M4 12h7v8M15 4v5h5"/>'],
  'bim-column': ['<path d="M9 5h6v14H9z"/>', '<path d="M6 4h12M6 20h12"/>'],
  'bim-sync': ['<path d="M20 11a8 8 0 0 0-14.6-4.5M4 13a8 8 0 0 0 14.6 4.5"/>', '<path d="M5 3v4h4M19 21v-4h-4"/>'],
  'bim-dim': ['<path d="M4 17h16"/>', '<path d="M4 14v6M20 14v6M7 14l-3 3 3 3M17 14l3 3-3 3M9 9h6"/>'],
  'bim-text': ['<path d="M5 6h14M12 6v13"/>', '<path d="M9 19h6"/>'],
  'bim-hatch': ['<rect x="4" y="4" width="16" height="16" rx="1"/>', '<path d="M4 12l8-8M4 20L20 4M12 20l8-8"/>'],
  'bim-annotate': ['<path d="M4 20h16M4 4v16"/>', '<path d="M8 16l4-6 3 3 5-7"/>'],
  'bim-plan': ['<path d="M4 4h16v16H4z"/>', '<path d="M4 10h6v10M14 4v8h6"/>'],
  'bim-facade': ['<path d="M4 20V9l8-5 8 5v11"/>', '<path d="M2 20h20M8 13h3v3H8zM14 13h3v7"/>'],
  'bim-section': ['<path d="M4 20V9l8-5 8 5v11z"/>', '<path d="M12 2v20M9 2h6M9 22h6"/>'],
  'bim-frame': ['<path d="M5 4v16M12 4v16M19 4v16"/>', '<path d="M5 8h14M5 14h14"/>'],
  'bim-sheet': ['<path d="M4 5h16v14H4z"/>', '<path d="M13 14h7M13 14v5M15 16.5h3"/>'],
  'bim-cost': ['<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/>', '<path d="M9 8h6M9 12h6M9 16h3"/>'],
  'bim-ifc': ['<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>', '<path d="M12 12l8-4.5M12 12L4 7.5M12 12v9"/>'],
  'bim-package': ['<path d="M4 8h16v12H4z"/>', '<path d="M3 4h18v4H3zM10 12h4"/>'],
  'bim-architect': ['<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z"/>', '<path d="M4 21h16M18 14v4M16 16h4"/>'],
  'bim-panel': ['<path d="M4 20V8l8-4 8 4v12"/>', '<path d="M2 20h20M9 20v-6h6v6"/>'],
  'bim-stairs': ['<path d="M4 20h4v-4h4v-4h4V8h4"/>', '<path d="M4 20V8"/>'],
  'bim-view-sketch': ['<path d="M5 19l2-6 9-9 4 4-9 9z"/>', '<path d="M14 6l4 4M4 21h16"/>'],
  'bim-view-model': ['<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>', '<path d="M12 12l8-4.5M12 12L4 7.5M12 12v9"/>'],
  'bim-view-cad': ['<path d="M4 4h16v16H4z"/>', '<path d="M4 10h6v10M10 4v6M14 4v8h6M16 16h.1"/>'],
  'bim-view-render': ['<circle cx="12" cy="12" r="4"/>', '<path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'],
};

const svg = (a, ink, accent, base) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
  <g stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">
    <g stroke="${accent}">${a}</g><g stroke="${base}">${ink}</g>
  </g>
</svg>
`;
const VARIANTS = {
  'orange-black': [ACCENT, BLACK], 'orange-white': [ACCENT, WHITE],
  'monochrome-black': [BLACK, BLACK], 'monochrome-white': [WHITE, WHITE],
};
let n = 0;
for (const [dir, [accent, base]] of Object.entries(VARIANTS)) {
  fs.mkdirSync(path.join(OUT, dir), { recursive: true });
  for (const [name, [a, ink]] of Object.entries(ICONS)) {
    fs.writeFileSync(path.join(OUT, dir, name + '.svg'), svg(a, ink, accent, base));
    n++;
  }
}
console.log(`${n} icons written (${Object.keys(ICONS).length} × 4)`);
