// A seeded fuzz of the calculator: random rows built from calculator words and punctuation must never throw out of
// InkMath.evaluate / toLatex / fromLatex (errors belong in the row's result) and must not take long.
const test = require('node:test');
const assert = require('node:assert');
const M = require('../lib/mathlib.js');

let seed = 12345;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const ATOMS = ['x', 'y', 't', 'theta', 'a', 'n', '1', '2', '0', '3.5', 'pi', 'e', 'inf', 'sin', 'cos', 'sqrt', 'abs', 'ln', 'log', 'sum', 'prod', 'int', 'diff', 'd/dx', 'f', 'g', 'mass', 'Fe', 'r', 's', 'L', 'total', 'sort', 'length', 'mean', 'join', 'for', 'log_2', 'atan2', 'sin^2', 'x_1', 'mx_1', 'k'];
const OPS = ['+', '-', '*', '/', '^', '=', '<', '>', '<=', '>=', '!=', ',', '(', ')', '{', '}', ' ', '!', "'", '|', '_', '%', 'θ', '∑', '√', '∫', '\\', '..', '[', ']', '[', ']', '...', 'L=[', '~', '~'];
const row = () => {
  let s = '';
  for (let i = 1 + Math.floor(rnd() * 14); i > 0; i--) s += rnd() < 0.55 ? pick(ATOMS) : pick(OPS);
  return s;
};

test('random rows never throw out of the calculator and never take long', () => {
  const t0 = Date.now();
  for (let round = 0; round < 1500; round++) {
    const texts = Array.from({ length: 1 + Math.floor(rnd() * 5) }, row);
    const where = JSON.stringify(texts);
    let results;
    assert.doesNotThrow(() => (results = M.evaluate(texts.map((text) => ({ text })))), where);
    for (const r of results) {
      if (typeof r.fn !== 'function') continue;
      for (const v of [-2, 0, 0.5, 3]) {
        try {
          r.fn(v, v);
        } catch (err) {
          assert.ok(err instanceof M.MathError, `${where}: ${err}`);
        }
      }
    }
    for (const text of texts) assert.doesNotThrow(() => M.fromLatex(M.toLatex(text, texts)), `${text} (in ${where})`);
  }
  assert.ok(Date.now() - t0 < 20000, `took ${Date.now() - t0} ms`);
});
