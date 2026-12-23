// guide.html: every "Open in a calculator" example set evaluates without an error row, and every contents link has its
// section (and the reverse).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

globalThis.window = globalThis;
require('../lib/elements.js');
require('../lib/mathlib.js');
const M = globalThis.InkMath;

const html = fs.readFileSync(path.join(__dirname, '..', 'guide.html'), 'utf8');
const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const sets = [...html.matchAll(/data-calc="([^"]+)" data-rows="([^"]+)"/g)].map((m) => [m[1], unescape(m[2]).split('\n').map((s) => s.trim()).filter(Boolean)]);

test('the guide has example sets', () => assert.ok(sets.length >= 10, `found ${sets.length}`));

for (const [name, rows] of sets) {
  test(`guide examples evaluate: ${name}`, () => {
    const out = M.evaluate(rows.map((text, i) => ({ id: i + 1, text })));
    out.forEach((r, i) => assert.notEqual(r.kind, 'error', `“${rows[i]}”: ${r.message}`));
  });
}

test('every contents link has a section, and every section a link', () => {
  const links = [...html.matchAll(/<nav[\s\S]*?<\/nav>/g)][0][0].match(/href="#([^"]+)"/g).map((s) => s.slice(7, -1));
  const ids = [...html.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...links].sort(), [...ids].sort());
});
