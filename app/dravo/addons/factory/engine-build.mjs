/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Builds the 3DGEN-Factory studio's engine (studio-entry.js) into one ES module library for Dravo's page, with the studio's
 * own Vite: node engine-build.mjs <studio folder> <output folder> <files' base URL>. Run by server.mjs as a child process.
 *
 *  - three stays outside (Dravo's one copy, the page's import map): the studio's objects are Dravo's objects; the few
 *    three/examples files it uses come along
 *  - the studio's pictures and ornaments are asked from <base> (server.mjs serves its public folder there, read only)
 *  - nothing is written to the studio's folder
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The studio's root-absolute asset paths under `base`; and what Dravo waits for before it takes a product (its ornaments). */
export function patchSource(code, id, base) {
  const file = id.replace(/\\/g, '/').split('?')[0];
  if (!/\/src\/.+\.jsx?$/.test(file)) return null;
  let out = code
    .replace(/(['"`])\/(polyhaven|textures|assets|fonts)\//g, (_, q, d) => `${q}${base}${d}/`)
    .replace(/(['"`])\.\/ornaments\//g, (_, q) => `${q}${base}ornaments/`);
  if (file.endsWith('/plugins/classic/glbAssets.js')) out += '\nexport { CACHE as ORNAMENT_CACHE };\n';
  return out === code ? null : out;
}

async function main([studio, outDir, base]) {
  const { build } = await import(pathToFileURL(path.join(studio, 'node_modules', 'vite', 'dist', 'node', 'index.js')).href);
  await build({
    configFile: false, envDir: false, root: studio, base, publicDir: false, logLevel: 'warn', cacheDir: path.join(outDir, '.vite'),
    resolve: { alias: { '@studio': path.join(studio, 'src').replace(/\\/g, '/'), '@': path.join(studio, 'src').replace(/\\/g, '/') } },
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'dravo-paths', enforce: 'pre', transform: (code, id) => { const c = patchSource(code, id, base); return c == null ? null : { code: c, map: null }; } }],
    build: {
      outDir, emptyOutDir: true, target: 'es2022', reportCompressedSize: false, copyPublicDir: false,
      lib: { entry: path.join(HERE, 'studio-entry.js'), formats: ['es'], fileName: () => 'engine.js' },
      rollupOptions: { external: ['three'], output: { chunkFileNames: 'chunk-[name]-[hash].js' } },
    },
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
