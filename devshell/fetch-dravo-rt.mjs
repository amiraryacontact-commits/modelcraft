#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fetch-dravo-rt.mjs — Dravo's vendored files, each set pinned by version and sha256 in its lock file:
 *   rt  the libraries Dravo Realistic loads from /assets/dravo-rt/ (devshell/vendor/dravo-rt/), lock devshell/dravo-rt.json
 *   ui  the icon fonts and the Inter font the page uses, from /assets/dravo-ui/ (devshell/vendor/dravo-ui/), lock devshell/dravo-ui.json
 *   sculpt  Dravo Sculpt's Mesh Editor web component (served on its own origin), devshell/vendor/dravo-sculpt/, lock devshell/dravo-sculpt.json
 * (devshell/vendor/ is git-ignored; nothing comes from a CDN while the app runs.)
 *
 *   node devshell/fetch-dravo-rt.mjs            fetch what is missing or wrong (npm registry tarballs), then check all
 *   node devshell/fetch-dravo-rt.mjs --check    only check: exit 1 when a file is missing or differs
 *   node devshell/fetch-dravo-rt.mjs --lock     write the lock files from the files there now (after a deliberate upgrade)
 *
 * Every file is an unmodified copy from its package; licenses: THIRD_PARTY-DRAVO.md. Node 20.19+, no packages.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SETS = {
  rt: { lock: path.join(HERE, 'dravo-rt.json'), root: path.join(HERE, 'vendor', 'dravo-rt') },
  ui: { lock: path.join(HERE, 'dravo-ui.json'), root: path.join(HERE, 'vendor', 'dravo-ui') },
  sculpt: { lock: path.join(HERE, 'dravo-sculpt.json'), root: path.join(HERE, 'vendor', 'dravo-sculpt') },
};
const ROOT = SETS.rt.root;

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** The files of a .tgz (npm tarball) as Map<path without the leading "package/", Buffer>. */
export function untar(tgz) {
  const tar = zlib.gunzipSync(tgz);
  const out = new Map();
  let off = 0, longName = null;
  while (off + 512 <= tar.length) {
    const h = tar.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const str = (a, b) => h.subarray(a, b).toString('utf8').replace(/\0.*$/s, '');
    let name = str(0, 100);
    const prefix = str(345, 500);
    if (prefix) name = prefix + '/' + name;
    const size = parseInt(str(124, 136).trim() || '0', 8);
    const type = String.fromCharCode(h[156] || 48);
    const data = tar.subarray(off + 512, off + 512 + size);
    if (type === 'L') longName = data.toString('utf8').replace(/\0.*$/s, '');
    else {
      if (longName) { name = longName; longName = null; }
      if (type === '0' || type === '\0') out.set(name.replace(/^[^/]+\//, ''), Buffer.from(data));
    }
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

function list(dir, base = dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...list(p, base));
    else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out.sort();
}

/** Each file that is missing or differs: [{pkg, file, why}]. */
export function check(lock, root = ROOT) {
  const bad = [];
  for (const [dir, pkg] of Object.entries(lock.packages)) {
    for (const [file, size, hash] of pkg.files) {
      const p = path.join(root, dir, file);
      if (!fs.existsSync(p)) { bad.push({ dir, file, why: 'missing' }); continue; }
      const buf = fs.readFileSync(p);
      if (buf.length !== size || sha256(buf) !== hash) bad.push({ dir, file, why: 'differs' });
    }
  }
  return bad;
}

async function fetchPackage(dir, pkg, want, root = ROOT) {
  if (!pkg.npm) throw new Error(`${dir}: not on npm (${pkg.source}); copy it by hand`);
  const url = `https://registry.npmjs.org/${pkg.npm}/-/${pkg.npm.split('/').pop()}-${pkg.version}.tgz`;
  console.log(`fetch ${pkg.npm}@${pkg.version}`);
  const r = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const files = untar(Buffer.from(await r.arrayBuffer()));
  for (const [file, size, hash] of pkg.files) {
    if (!want.has(file)) continue;
    const buf = files.get((pkg.from || '') + file) || files.get(file);   // a LICENSE sits at the package root
    if (!buf) throw new Error(`${pkg.npm}@${pkg.version}: no ${(pkg.from || '') + file}`);
    if (buf.length !== size || sha256(buf) !== hash) throw new Error(`${pkg.npm}@${pkg.version}: ${file} does not match the lock`);
    const p = path.join(root, dir, file);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p + '.part', buf);
    fs.renameSync(p + '.part', p);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let failed = false;
  for (const [name, set] of Object.entries(SETS)) {
    if (!fs.existsSync(set.lock)) continue;
    const lock = JSON.parse(fs.readFileSync(set.lock, 'utf8'));
    if (args.includes('--lock')) {
      for (const [dir, pkg] of Object.entries(lock.packages)) {
        pkg.files = list(path.join(set.root, dir)).map((f) => { const b = fs.readFileSync(path.join(set.root, dir, f)); return [f, b.length, sha256(b)]; });
      }
      fs.writeFileSync(set.lock, JSON.stringify(lock, null, 1) + '\n');
      console.log(`${path.basename(set.lock)} written`);
      continue;
    }
    if (!args.includes('--check')) {
      const byDir = new Map();
      for (const b of check(lock, set.root)) { if (!byDir.has(b.dir)) byDir.set(b.dir, new Set()); byDir.get(b.dir).add(b.file); }
      for (const [dir, want] of byDir) {
        try { await fetchPackage(dir, lock.packages[dir], want, set.root); } catch (e) { console.error('  ' + e.message); }
      }
    }
    const bad = check(lock, set.root);
    const total = Object.values(lock.packages).reduce((n, p) => n + p.files.length, 0);
    if (!bad.length) { console.log(`dravo-${name}: all ${total} files match ${path.basename(set.lock)}`); continue; }
    failed = true;
    for (const b of bad.slice(0, 20)) console.error(`  ${b.why}: ${b.dir}/${b.file}`);
    console.error(`dravo-${name}: ${bad.length} of ${total} files missing or different` + (args.includes('--check') ? ' (run node devshell/fetch-dravo-rt.mjs)' : ''));
  }
  process.exit(failed ? 1 : 0);
}
