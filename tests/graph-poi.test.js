// Points of interest (zeros, intercepts, intersections) computed by GraphView without a real canvas.
const test = require('node:test');
const assert = require('node:assert');

const noop = () => {};
globalThis.ResizeObserver = class {
  observe() {}
};
globalThis.window = globalThis;
globalThis.requestAnimationFrame = noop;
globalThis.InkContour = require('../lib/contour.js') || globalThis.InkContour;
const makeCanvas = () => ({
  style: {},
  addEventListener: noop,
  getContext: () => new Proxy({}, { get: () => noop, set: () => true }),
  getBoundingClientRect: () => ({ width: 800, height: 600 }),
  setPointerCapture: noop,
  width: 800,
  height: 600,
});
require('../lib/graph.js');
const M = require('../lib/mathlib.js');

function pois(texts) {
  const g = new globalThis.GraphView(makeCanvas());
  g.width = 800;
  g.height = 600;
  g.setView({ cx: 0, cy: 0, sx: 40, sy: 40 });
  const items = M.evaluate(texts.map((text) => ({ text }))).map((r, i) => ({ ...r, rowId: `r${i}`, color: '#000' }));
  g.setItems(items);
  g._computePOIs();
  return g.pois.map((p) => ({ x: +p.x.toFixed(4), y: +p.y.toFixed(4), kind: p.kind, kinds: p.kinds, owners: p.owners }));
}
const has = (list, x, y, kind) => list.some((p) => Math.abs(p.x - x) < 1e-3 && Math.abs(p.y - y) < 1e-3 && (!kind || p.kinds.includes(kind)));

test('a function: zeros and extremum (unchanged behaviour)', () => {
  const p = pois(['y = x^2 - 4']);
  assert.ok(has(p, 2, 0, 'zero') && has(p, -2, 0, 'zero'));
  assert.ok(has(p, 0, -4, 'min'), 'the y-intercept is the same point as the minimum, so it is listed once');
});

test('a circle crosses the axes at four points', () => {
  const p = pois(['x^2 + y^2 = 4']);
  assert.ok(has(p, 2, 0, 'zero') && has(p, -2, 0, 'zero'));
  assert.ok(has(p, 0, 2, 'y-intercept') && has(p, 0, -2, 'y-intercept'));
  assert.equal(p.length, 4);
});

test('a circle and a line cross at their intersections', () => {
  const p = pois(['x^2 + y^2 = 4', 'y = x']);
  const r = Math.SQRT2;
  assert.ok(has(p, r, r, 'intersection') && has(p, -r, -r, 'intersection'));
});

test('a curve given by t: where it crosses the axes', () => {
  const p = pois(['(2cos(t), 3sin(t))']);
  assert.ok(has(p, 2, 0, 'zero') && has(p, -2, 0, 'zero'));
  assert.ok(has(p, 0, 3, 'y-intercept') && has(p, 0, -3, 'y-intercept'));
});

test('regions (inequalities) have no points of interest', () => {
  assert.deepEqual(pois(['x^2 + y^2 < 4']), []);
});

test('two equations cross where the curves meet: circle and circle, circle and hyperbola', () => {
  const p = pois(['x^2 + y^2 = 4', '(x - 2)^2 + y^2 = 4']);
  const r = Math.sqrt(3);
  assert.ok(has(p, 1, r, 'intersection') && has(p, 1, -r, 'intersection'));
  assert.equal(p.filter((q) => q.kind === 'intersection').length, 2);
  const q = pois(['x^2 + y^2 = 4', 'x^2 - y^2 = 1']);
  const x = Math.sqrt(2.5);
  const y = Math.sqrt(1.5);
  for (const sx of [1, -1]) for (const sy of [1, -1]) assert.ok(has(q, sx * x, sy * y, 'intersection'), `(${sx * x}, ${sy * y})`);
});

test('the same equation twice has no intersections to mark', () => {
  const p = pois(['x^2 + y^2 = 4', 'x^2 + y^2 = 4']);
  assert.equal(p.filter((q) => q.kind === 'intersection').length, 0);
});

test('equations: the top and bottom of a curve are its maximum and minimum', () => {
  const c = pois(['x^2 + y^2 = 4']);
  assert.ok(has(c, 0, 2, 'max') && has(c, 0, -2, 'min'), 'top and bottom of the circle');
  assert.deepEqual(c.find((q) => q.x === 0 && q.y === 2).kinds, ['max', 'y-intercept'], 'one dot with both names');
  const cubic = pois(['y^2 = x^3 - x']);
  const x = -1 / Math.sqrt(3);
  const y = Math.sqrt(x ** 3 - x);
  assert.ok(has(cubic, x, y, 'max') && has(cubic, x, -y, 'min'));
  // the folium's corner is where two branches cross: no maximum or minimum there, but the top of its loop is one
  const folium = pois(['x^3 + y^3 = 3x y']);
  assert.ok(!folium.some((q) => q.x === 0 && q.y === 0 && (q.kinds.includes('max') || q.kinds.includes('min'))));
  assert.ok(has(folium, Math.cbrt(2), Math.cbrt(4), 'max'));
  // the same for a curve given by t
  const e = pois(['(2cos(t), 3sin(t))']);
  assert.ok(has(e, 0, 3, 'max') && has(e, 0, -3, 'min'));
});

test('curves that touch without crossing meet at a point too', () => {
  assert.ok(has(pois(['y = x^2', 'y = 2x - 1']), 1, 1, 'intersection'), 'a tangent line');
  assert.ok(has(pois(['x^2 + y^2 = 4', 'x + y = 2.8284271247461903']), Math.SQRT2, Math.SQRT2, 'intersection'), 'a circle and its tangent');
  assert.ok(has(pois(['x^2 + y^2 = 4', '(x - 3)^2 + (y - 4)^2 = 9']), 1.2, 1.6, 'intersection'), 'two circles touching');
  const v = pois(['x^2 + y^2 = 4', 'x = 2']);
  const p = v.find((q) => q.x === 2 && q.y === 0);
  assert.deepEqual([p.kinds, p.owners], [['zero', 'intersection'], ['r0', 'r1']], 'a vertical tangent, merged with the zero there');
  const w = pois(['x^2 + y^2 = 4', 'x = 1']);
  assert.ok(has(w, 1, Math.sqrt(3), 'intersection') && has(w, 1, -Math.sqrt(3), 'intersection'), 'an equation crossing x = 1');
  // close but apart: no point
  assert.ok(!pois(['y = x^2', 'y = 2x - 1.5']).some((q) => q.kinds.includes('intersection')));
});
