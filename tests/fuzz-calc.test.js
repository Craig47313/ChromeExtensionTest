// A seeded fuzz of Inkwell's row language (1.71.0): random rows from a small grammar go through InkMath.evaluate, and
// through the editor's round trip, text → toLatex → fromLatex → text. Checks: evaluate never throws, no row fails with a
// JavaScript error (a TypeError's message instead of a MathError's), and the text the editor gives back has the same
// value (a number, a curve at three x, an equation's two sides at three points). The first ad hoc runs (12,000+ rows)
// found the round-trip bugs fixed in 1.71.0; the full fuzzer lives only in a session scratchpad, this keeps a sample.
const test = require('node:test');
const assert = require('node:assert');
const M = require('../lib/mathlib.js');

let seed = 2024;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const NUMS = ['0', '1', '2', '3', '0.5', '10', '1e3', '2.5', '7', '-1', '1/3', 'pi', 'e', 'tau'];
const NAMES = ['a', 'b', 'x', 'y', 'n', 'i']; // i: the imaginary unit (1.72.0)
const F1 = ['sin', 'cos', 'tan', 'sqrt', 'abs', 'ln', 'log', 'exp', 'floor', 'round', 'atan', 'sec', 'sign', 'mean', 'max', 'sort', 'det', 'norm', 'real', 'imag', 'conj', 'arg'];
const F2 = ['max', 'min', 'gcd', 'mod', 'nCr', 'log', 'round', 'dot', 'normalpdf'];
function expr(d) {
  if (d <= 0) return rnd() < 0.5 ? pick(NUMS) : pick(NAMES);
  const r = rnd();
  const e = () => expr(d - 1);
  if (r < 0.25) return `${e()} ${pick(['+', '-', '*', '/', '^'])} ${e()}`;
  if (r < 0.33) return `${pick(['2', '3', '0.5', '10'])}${pick(NAMES)}`;
  if (r < 0.47) return `${pick(F1)}(${e()})`;
  if (r < 0.53) return `${pick(F2)}(${e()}, ${e()})`;
  if (r < 0.6) return `(${e()})`;
  if (r < 0.64) return `[${e()}, ${e()}, ${e()}]`;
  if (r < 0.68) return `sum(${e()}, n, 1, ${pick(['3', 'a'])})`;
  if (r < 0.7) return `prod(${e()}, n, 1, 3)`;
  if (r < 0.74) return `d/dx ${e()}`;
  if (r < 0.77) return `int(${e()}, x, 0, ${pick(['1', 'a'])})`;
  if (r < 0.8) return `{x < ${expr(0)}: ${e()}, ${e()}}`;
  if (r < 0.83) return `|${e()}|`;
  if (r < 0.86) return `f(${e()})`;
  if (r < 0.9) return `${e()}^${pick(['2', '-1', '(1/2)', 'a', '(2x)'])}`;
  if (r < 0.93) return `e^(${pick(['2x', 'a x', '-x^2'])})`;
  if (r < 0.96) return `sin^2(${e()})`;
  return `${pick(['30', 'a'])}°`;
}
function row() {
  const r = rnd();
  const e = () => expr(1 + Math.floor(rnd() * 3));
  if (r < 0.4) return e();
  if (r < 0.55) return `y = ${e()}`;
  if (r < 0.7) return `${e()} = ${e()}`;
  if (r < 0.8) return `${e()} ${pick(['<', '>='])} ${e()}`;
  if (r < 0.9) return `${e()} {x ${pick(['<', '>'])} ${e()}}`;
  return `g(x) = ${e()}`;
}

const FIXED = ['a = 2', 'b = -1', 'f(x) = x^2 - a'];
const INTERNAL = /Cannot read|is not a function|is not iterable|is not defined|Maximum call stack|Invalid array length|undefined|\[object/;
const evalLast = (text) => M.evaluate([...FIXED, text].map((t, i) => ({ id: i, text: t }))).at(-1);
const at = (fn, ...args) => {
  try {
    const v = fn(...args);
    return typeof v === 'number' ? v : NaN;
  } catch (_) {
    return NaN;
  }
};
const same = (u, v) => (Number.isNaN(u) && Number.isNaN(v)) || u === v || Math.abs(u - v) <= 1e-9 * Math.max(1, Math.abs(u));

test('random rows: no JavaScript errors, and the editor’s LaTeX round trip keeps the value (1.71.0)', () => {
  const problems = [];
  for (let i = 0; i < 400; i++) {
    const text = row();
    let res;
    try {
      res = evalLast(text);
    } catch (err) {
      problems.push(`threw: ${text}: ${err.message}`);
      continue;
    }
    if (res.kind === 'error' && INTERNAL.test(res.message)) problems.push(`internal error: ${text}: ${res.message}`);
    const back = M.fromLatex(M.toLatex(text, [...FIXED, text]));
    const res2 = evalLast(back);
    const pts = [[0.7, -0.4], [-1.3, 2.2], [2.5, 0.3]];
    let ok = true;
    if (res.kind === 'value' && typeof res.value === 'number') ok = res2.kind === 'value' && same(res.value, res2.value);
    else if (res.kind === 'value' && res.value && 're' in res.value) ok = res2.kind === 'value' && res2.value && same(res.value.re, res2.value.re) && same(res.value.im, res2.value.im);
    else if (res.kind === 'graph') ok = res2.kind === 'graph' && pts.every(([x]) => same(at(res.fn, x), at(res2.fn, x)));
    else if (res.kind === 'implicit') ok = res2.kind === 'implicit' && pts.every(([x, y]) => same(at(res.fn, x, y), at(res2.fn, x, y)));
    if (!ok) problems.push(`round trip: ${text} → ${back}`);
  }
  assert.deepEqual(problems, []);
});
