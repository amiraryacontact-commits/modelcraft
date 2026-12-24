/* SPDX-License-Identifier: Apache-2.0 */
/**
 * win-paths.mjs — lets the tests' `import(path.join(...))` work on Windows. The tests were written on POSIX, where an
 * absolute path is also a valid module specifier; on Windows `D:\x\y.js` reads as a URL whose scheme is "d:" and Node refuses
 * it (ERR_UNSUPPORTED_ESM_URL_SCHEME). This hook turns a drive-letter or UNC path into a file:// URL before Node resolves it,
 * and leaves every other specifier alone. devshell/test.mjs preloads it with --import, on Windows only.
 */
import module from 'node:module';
import { pathToFileURL } from 'node:url';

const WIN_ABS = /^(?:[A-Za-z]:[\\/]|\\\\)/;
const fix = (specifier) => (WIN_ABS.test(specifier) ? pathToFileURL(specifier).href : specifier);

if (typeof module.registerHooks === 'function') {
  // Node 22.15+ / 23.5+: in-thread, synchronous; it also sees require(), which takes a path as it is and no URL
  module.registerHooks({ resolve: (specifier, context, next) => next(context.conditions?.includes('require') ? specifier : fix(specifier), context) });
} else {
  // Node 20.19+: the off-thread hook; this same file is the hook module (data: URL keeps it self-contained)
  const src = `const W=${WIN_ABS};import{pathToFileURL as p}from'node:url';` +
    `export async function resolve(s,c,n){return n(W.test(s)?p(s).href:s,c)}`;
  module.register('data:text/javascript,' + encodeURIComponent(src));
}
