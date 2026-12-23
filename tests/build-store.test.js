// scripts/build-store.js: the Chrome Web Store packages. Builds into a temporary folder and checks what changed from the
// source: Timecheck without Onitry (no key, no native messaging, no localhost, the edition flag off, its seeds general),
// Inkwell with only the files it loads and the Timecheck ID it was given.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'store-'));
const ID = 'abcdefghijklmnopabcdefghijklmnop';
execFileSync('node', [path.join(root, 'scripts/build-store.js'), '--out', out, '--timecheck-id', ID], { stdio: 'pipe' });
const read = (...p) => fs.readFileSync(path.join(out, ...p), 'utf8');
const json = (...p) => JSON.parse(read(...p));
test.after(() => fs.rmSync(out, { recursive: true, force: true }));

test('Timecheck store build: no Onitry in the manifest, the same version', () => {
  const m = json('timecheck', 'manifest.json');
  const src = JSON.parse(fs.readFileSync(path.join(root, 'timecheck/manifest.json'), 'utf8'));
  assert.ok(src.key, 'the source keeps its key');
  assert.equal(m.key, undefined);
  assert.ok(!m.permissions.includes('nativeMessaging'));
  assert.ok(!m.host_permissions.some((h) => /127\.0\.0\.1|localhost/.test(h)));
  assert.ok(m.host_permissions.length > 0, 'the gated sites stay');
  assert.doesNotMatch(m.description, /onitry/i);
  assert.ok(m.description.length <= 132);
  assert.equal(m.version, src.version);
  assert.ok(!fs.existsSync(path.join(out, 'timecheck', 'tests')));
  assert.ok(fs.existsSync(path.join(out, `timecheck-${m.version}.zip`)));
});

test('Timecheck store build: the edition flag turns Onitry off and gives general first-run data', async () => {
  const g = globalThis;
  delete g.TC_EDITION;
  delete g.InkPlan;
  delete g.OnitryBridge;
  require(path.join(out, 'timecheck/lib/edition.js'));
  assert.equal(g.TC_ONITRY, false);
  require(path.join(out, 'timecheck/lib/planner.js'));
  require(path.join(out, 'timecheck/lib/onitry.js'));
  const P = g.InkPlan;
  const names = P.DEFAULT_COURSES.map((c) => c.name);
  assert.ok(names.includes('Math') && names.includes('History'));
  assert.ok(!names.includes('Onitry') && !names.includes('ISAK'));
  const r = await g.OnitryBridge.status({});
  assert.equal(r.ok, false);
  assert.equal(r.reachable, false);
  // seeds, and settings that say Onitry is on still read as off
  const mem = {};
  P.store.get = async (k, d) => (k in mem ? mem[k] : d);
  P.store.set = async (k, v) => { mem[k] = v; };
  P.store.update = async (k, d, fn) => { mem[k] = fn(k in mem ? mem[k] : d); return mem[k]; };
  mem[P.K.settings] = { onitry: { enabled: true } };
  assert.equal((await P.getSettings()).onitry.enabled, false);
  assert.equal(await P.ensureSeeded(), true);
  const tasks = mem[P.K.tasks];
  assert.ok(tasks.length >= 3 && tasks.every((t) => typeof t.title === 'string' && t.title && t.someday));
  assert.ok(!tasks.some((t) => /onitry|kaggle|internship/i.test(t.title)));
});

test('Inkwell store build: only runtime files, and it trusts the Timecheck ID it was given', () => {
  const m = json('inkwell', 'manifest.json');
  assert.equal(m.key, undefined);
  assert.deepEqual(m.externally_connectable.ids, [ID]);
  for (const f of ['app.js', 'background.js']) {
    assert.match(read('inkwell', f), new RegExp(`'${ID}'`));
    assert.doesNotMatch(read('inkwell', f), /dadagbofodnllhcohbhmjkdolklihcgn/);
  }
  for (const gone of ['tests', 'docs', 'timecheck', 'scripts', 'shared', 'CLAUDE.md', 'README.md']) assert.ok(!fs.existsSync(path.join(out, 'inkwell', gone)), `${gone} is left out`);
  for (const kept of ['app.html', 'calc.js', 'lib/mathlib.js', 'lib/vendor', 'content/annotate.js', 'LICENSE']) assert.ok(fs.existsSync(path.join(out, 'inkwell', kept)), `${kept} is in`);
  assert.ok(fs.existsSync(path.join(out, `inkwell-${m.version}.zip`)));
});
