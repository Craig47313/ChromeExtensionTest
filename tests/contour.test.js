const test = require('node:test');
const assert = require('node:assert');
globalThis.self = globalThis;
const C = require('../lib/contour.js');

const B = { x0: -3, x1: 3, y0: -3, y1: 3 };
const lengths = (segs) => {
  const out = [];
  for (let i = 0; i < segs.length; i += 4) out.push(Math.hypot(segs[i + 2] - segs[i], segs[i + 3] - segs[i + 1]));
  return out;
};

test('a circle: every point of the contour lies on it, and it closes', () => {
  const circle = (x, y) => x * x + y * y - 1;
  const s = C.segments(circle, B, 120, 120);
  assert.ok(s.length > 4 * 150, `enough segments: ${s.length / 4}`);
  for (let i = 0; i < s.length; i += 2) {
    const r = Math.hypot(s[i], s[i + 1]);
    assert.ok(Math.abs(r - 1) < 0.01, `point ${i / 2} is at radius ${r}`);
  }
  // total length ~ 2 pi
  const total = lengths(s).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(total - 2 * Math.PI) < 0.05, `perimeter ${total}`);
});

test('a line, a hyperbola and a rotated ellipse', () => {
  const line = C.segments((x, y) => y - 2 * x, B, 60, 60);
  for (let i = 0; i < line.length; i += 2) assert.ok(Math.abs(line[i + 1] - 2 * line[i]) < 0.01);
  const hyper = C.segments((x, y) => x * y - 1, B, 120, 120);
  for (let i = 0; i < hyper.length; i += 2) assert.ok(Math.abs(hyper[i] * hyper[i + 1] - 1) < 0.02);
  const ell = C.segments((x, y) => x * x + x * y + y * y - 1, B, 120, 120);
  assert.ok(ell.length > 0);
  for (let i = 0; i < ell.length; i += 2) assert.ok(Math.abs(ell[i] ** 2 + ell[i] * ell[i + 1] + ell[i + 1] ** 2 - 1) < 0.02);
});

test('nothing where there is no solution, and nothing from a constant', () => {
  assert.equal(C.segments((x, y) => x * x + y * y + 1, B, 60, 60).length, 0);
  assert.equal(C.segments(() => 5, B, 60, 60).length, 0);
});

test('a pole is not drawn as a line: y = 1/x as 1/x - y has no vertical segment at x = 0', () => {
  const s = C.segments((x, y) => 1 / x - y, B, 120, 120);
  assert.ok(s.length > 0);
  for (let i = 0; i < s.length; i += 4) {
    // no segment lies along the y axis
    assert.ok(!(Math.abs(s[i]) < 1e-9 && Math.abs(s[i + 2]) < 1e-9), 'a segment along x = 0');
  }
  // every point is on the hyperbola
  for (let i = 0; i < s.length; i += 2) assert.ok(Math.abs(s[i] * s[i + 1] - 1) < 0.05, `(${s[i]}, ${s[i + 1]})`);
});

test('outside the domain is skipped: sqrt(x) - y has curve only for x >= 0', () => {
  const s = C.segments((x, y) => Math.sqrt(x) - y, B, 100, 100);
  assert.ok(s.length > 0);
  for (let i = 0; i < s.length; i += 2) assert.ok(s[i] >= -0.06, `x = ${s[i]}`);
});

test('functions that throw or return junk are survived', () => {
  assert.equal(C.segments(() => { throw new Error('boom'); }, B, 20, 20).length, 0);
  assert.equal(C.segments(() => 'x', B, 20, 20).length, 0);
  assert.equal(C.segments(() => NaN, B, 20, 20).length, 0);
});

test('saddle cells are resolved by the centre: x*y = 0 draws both axes', () => {
  const s = C.segments((x, y) => x * y, { x0: -1.05, x1: 1.05, y0: -1.05, y1: 1.05 }, 21, 21);
  const onAxes = [];
  for (let i = 0; i < s.length; i += 2) onAxes.push(Math.min(Math.abs(s[i]), Math.abs(s[i + 1])));
  assert.ok(onAxes.every((v) => v < 0.06), 'every point is on an axis');
  const xs = new Set();
  const ys = new Set();
  for (let i = 0; i < s.length; i += 2) (Math.abs(s[i + 1]) < 0.06 ? xs : ys).add(Math.sign(s[i]));
  assert.ok(xs.size >= 2 && ys.size >= 1);
});

test('region: the cells where y > x^2 are the ones above the parabola', () => {
  const runs = C.region((x, y) => y - x * x, (v) => v > 0, B, 60, 60);
  assert.ok(runs.length > 0);
  const dx = 0.1;
  for (const [row, i0, i1] of runs) {
    const y = -3 + (row + 0.5) * dx;
    for (const i of [i0, i1]) {
      const x = -3 + (i + 0.5) * dx;
      assert.ok(y > x * x - 1e-9, `cell (${x}, ${y}) is not above the parabola`);
    }
  }
  // runs are merged: far fewer than one per cell
  assert.ok(runs.length < 60 * 3);
  // and complete: the cell just below the parabola is not in any run
  const covered = (row, col) => runs.some(([r, a, b]) => r === row && col >= a && col <= b);
  assert.equal(covered(29, 30), false, 'the cell just below the parabola at the centre is not in any run');
  assert.equal(covered(59, 30), true, 'the top row at the centre is above');
});

test('distance to the curve, to first order', () => {
  const circle = (x, y) => x * x + y * y - 1;
  assert.ok(Math.abs(C.distance(circle, 1.2, 0) - 0.2) < 0.02);
  // first order is only accurate near the curve; far away it is just a rough finite number
  assert.ok(Number.isFinite(C.distance(circle, 0, 0.5)) && C.distance(circle, 0, 0.5) > 0);
  assert.equal(C.distance(() => NaN, 0, 0), Infinity);
  assert.equal(C.distance(() => 3, 0, 0), Infinity, 'no gradient: can not tell');
});
