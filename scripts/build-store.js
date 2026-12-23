#!/usr/bin/env node
// Chrome Web Store packages for Inkwell and Timecheck (see docs/STORE.md).
//
//   node scripts/build-store.js [--timecheck-id <32 letters a–p>] [--out <folder>]
//
// Writes build/store/inkwell/, build/store/timecheck/ and a zip of each (build/store/inkwell-<version>.zip,
// build/store/timecheck-<version>.zip). The source is never changed. What differs from the source:
//
// Inkwell: only the files the extension loads (no tests, docs, scripts, timecheck/, shared/, "Test Real App").
//   With --timecheck-id, Timecheck's ID in manifest.json (externally_connectable), app.js and background.js is the
//   store ID instead of the development one (the store gives Timecheck a new ID; its "key" is not uploaded).
//
// Timecheck: the build without Onitry. lib/edition.js says { onitry: false } (lib/onitry.js answers "not here",
//   settings never turn it on, its controls and docs are hidden); manifest.json loses "key", "nativeMessaging" and the
//   http://127.0.0.1/* host permission, and its description doesn't mention Onitry. { store: true } also gives new users
//   common school subjects and general first-run tasks instead of the developer's own (lib/planner.js STORE). No tests/
//   or README.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const outAt = args.indexOf('--out'); // another output folder (the unit test builds into a temporary one)
const OUT = outAt >= 0 ? path.resolve(args[outAt + 1]) : path.join(ROOT, 'build', 'store');
const DEV_TIMECHECK_ID = 'dadagbofodnllhcohbhmjkdolklihcgn';

const idAt = args.indexOf('--timecheck-id');
const timecheckId = idAt >= 0 ? args[idAt + 1] : null;
if (idAt >= 0 && !/^[a-p]{32}$/.test(timecheckId || '')) {
  console.error('--timecheck-id needs an extension ID: 32 letters from a to p');
  process.exit(1);
}

const INKWELL_FILES = ['manifest.json', 'app.html', 'app.css', 'app.js', 'calc.js', 'background.js', 'guide.html', 'guide.js', 'LICENSE', 'content', 'icons', 'lib'];
const TIMECHECK_SKIP = new Set(['tests', 'README.md']);

function copy(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const name of fs.readdirSync(src)) if (!name.startsWith('.')) copy(path.join(src, name), path.join(dst, name));
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
function replaceOnce(file, from, to) {
  const s = fs.readFileSync(file, 'utf8');
  const n = s.split(from).length - 1;
  if (n < 1) throw new Error(`${path.relative(OUT, file)}: “${from}” not found`);
  fs.writeFileSync(file, s.split(from).join(to));
}

// Every file a page, the manifest or a script names must exist in the package (a missing one is a broken store item).
function checkRefs(dir) {
  const missing = [];
  const walk = (d) => {
    for (const name of fs.readdirSync(d)) {
      const p = path.join(d, name);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.(html|js|css)$/.test(name)) {
        const s = fs.readFileSync(p, 'utf8');
        const refs = [];
        if (name.endsWith('.html')) for (const m of s.matchAll(/(?:src|href)="([^"#?:]+\.(?:js|css|png|svg|html))[^"]*"/g)) refs.push(m[1]);
        if (name.endsWith('.js')) for (const m of s.matchAll(/importScripts\(([^)]*)\)/g)) for (const q of m[1].matchAll(/'([^']+)'/g)) refs.push(q[1]);
        for (const r of refs) if (!fs.existsSync(path.join(path.dirname(p), r)) && !fs.existsSync(path.join(dir, r))) missing.push(`${path.relative(dir, p)} → ${r}`);
      }
    }
  };
  walk(dir);
  const man = readJson(path.join(dir, 'manifest.json'));
  const named = [man.background && man.background.service_worker, man.side_panel && man.side_panel.default_path, ...Object.values(man.icons || {})];
  for (const r of named) if (r && !fs.existsSync(path.join(dir, r.split('?')[0]))) missing.push(`manifest.json → ${r}`);
  if (missing.length) throw new Error(`missing files in ${path.basename(dir)}:\n  ${missing.join('\n  ')}`);
}

function zip(dir, file) {
  fs.rmSync(file, { force: true });
  execFileSync('zip', ['-qrX', file, '.'], { cwd: dir });
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// ---------- Inkwell ----------
const ink = path.join(OUT, 'inkwell');
for (const f of INKWELL_FILES) copy(path.join(ROOT, f), path.join(ink, f));
if (timecheckId) {
  for (const f of ['app.js', 'background.js']) replaceOnce(path.join(ink, f), `'${DEV_TIMECHECK_ID}'`, `'${timecheckId}'`);
  const m = readJson(path.join(ink, 'manifest.json'));
  m.externally_connectable = { ids: [timecheckId] };
  writeJson(path.join(ink, 'manifest.json'), m);
}
if (readJson(path.join(ink, 'manifest.json')).key) throw new Error('Inkwell must not have a "key"');
checkRefs(ink);
const inkVersion = readJson(path.join(ink, 'manifest.json')).version;

// ---------- Timecheck, without Onitry ----------
const tc = path.join(OUT, 'timecheck');
fs.mkdirSync(tc, { recursive: true });
for (const name of fs.readdirSync(path.join(ROOT, 'timecheck'))) if (!TIMECHECK_SKIP.has(name) && !name.startsWith('.')) copy(path.join(ROOT, 'timecheck', name), path.join(tc, name));
fs.writeFileSync(
  path.join(tc, 'lib', 'edition.js'),
  `// The Chrome Web Store build (scripts/build-store.js): no Onitry. See the source's lib/edition.js.
(function (g) {
  'use strict';
  g.TC_EDITION = { onitry: false, store: true }; // store: common school subjects and general first-run tasks
  g.TC_ONITRY = false;
  if (g.document) g.document.documentElement.classList.add('no-onitry');
})(globalThis);
`,
);
{
  const p = path.join(tc, 'manifest.json');
  const m = readJson(p);
  delete m.key;
  m.permissions = m.permissions.filter((x) => x !== 'nativeMessaging');
  m.host_permissions = m.host_permissions.filter((x) => !/127\.0\.0\.1|localhost/.test(x));
  m.description = 'Plan your school day, run focus blocks and gate distracting sites. A/B/C/D block days, nudges and a weekly review.';
  if (m.description.length > 132) throw new Error('description is over the store’s 132 characters');
  writeJson(p, m);
}
checkRefs(tc);
const tcVersion = readJson(path.join(tc, 'manifest.json')).version;

const inkZip = path.join(OUT, `inkwell-${inkVersion}.zip`);
const tcZip = path.join(OUT, `timecheck-${tcVersion}.zip`);
zip(ink, inkZip);
zip(tc, tcZip);
const kb = (f) => `${Math.round(fs.statSync(f).size / 1024)} KB`;
console.log(`${path.relative(process.cwd(), inkZip)}  ${kb(inkZip)}${timecheckId ? `  (Timecheck ID ${timecheckId})` : `  (Timecheck ID: the development one; pass --timecheck-id once the store gives one)`}`);
console.log(`${path.relative(process.cwd(), tcZip)}  ${kb(tcZip)}  (no Onitry)`);
