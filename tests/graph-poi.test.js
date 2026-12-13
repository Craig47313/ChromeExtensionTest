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
require('../lib/poi.js'); // the search itself (1.42.0); GraphView calls InkPOI.compute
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

test('curves given by t cross functions, equations, x = c and each other', () => {
  const r3 = Math.sqrt(3) / 2;
  assert.ok(has(pois(['(cos(t), sin(t))', 'y = 0.5']), r3, 0.5, 'intersection') && has(pois(['(cos(t), sin(t))', 'y = 0.5']), -r3, 0.5, 'intersection'));
  const x = (-1 + Math.sqrt(17)) / 2;
  const e = pois(['(2cos(t), 2sin(t))', 'x = y^2']);
  assert.ok(has(e, x, Math.sqrt(x), 'intersection') && has(e, x, -Math.sqrt(x), 'intersection'), 'a circle by t and a sideways parabola');
  const v = pois(['(2cos(t), 2sin(t))', 'x = 1']);
  assert.ok(has(v, 1, Math.sqrt(3), 'intersection') && has(v, 1, -Math.sqrt(3), 'intersection'));
  const two = pois(['(cos(t), sin(t))', '(cos(t) + 1, sin(t))']);
  assert.ok(has(two, 0.5, r3, 'intersection') && has(two, 0.5, -r3, 'intersection'), 'two circles by t');
  assert.equal(two.filter((q) => q.kinds.includes('intersection')).length, 2);
});

test('a curve that crosses itself gets a dot there; one that only retraces itself does not', () => {
  const eight = pois(['(sin(2t) + 1, sin(t) + 1)']);
  assert.ok(has(eight, 1, 1, 'intersection'), 'figure eight');
  assert.equal(eight.filter((q) => q.kinds.includes('intersection')).length, 1);
  assert.ok(!pois(['(cos(t), sin(t)) {0 < t < 4π}']).some((q) => q.kinds.includes('intersection')), 'a circle drawn twice');
  // equations: crossings of their own branches, but not a cusp or an isolated point
  assert.ok(has(pois(['(x - 1)^2 = (y - 1)^2']), 1, 1, 'intersection'), 'two lines as one equation');
  assert.ok(has(pois(['x^3 + y^3 = 3x y']), 0, 0, 'intersection'), "the folium's corner");
  assert.ok(has(pois(['(x^2 + y^2)^2 = 8(x^2 - y^2)']), 0, 0, 'intersection'), "the lemniscate's centre");
  assert.ok(!pois(['y^2 = x^3']).some((q) => q.kinds.includes('intersection')), 'a cusp is not a crossing');
  assert.ok(!pois(['x^2 + y^2 = 0']).some((q) => q.kinds.includes('intersection')), 'an isolated point is not a crossing');
});

test('a curve lying along an axis has no zeros there (was one dot per sample)', () => {
  assert.deepEqual(pois(['y = 0']).filter((q) => q.kinds.includes('zero')), []);
  const xy = pois(['x y = 0']);
  assert.equal(xy.length, 1, 'only the crossing of its two lines');
  assert.ok(has(xy, 0, 0, 'intersection'));
  assert.ok(has(pois(['y = 0', 'y = x']), 0, 0, 'intersection'));
});

// InkPOI.compute is pure (1.42.0): lib/poi-worker.js runs it on the rows it evaluates itself.
test('InkPOI.compute: the same points as GraphView, from items built the way the worker builds them', () => {
  const texts = ['y = x^2 - 4', 'x^2 + y^2 = 9', '(cos(t), sin(2t))', 'y < x'];
  const rows = texts.map((text, i) => ({ id: `r${i}`, text }));
  const items = M.evaluate(rows).flatMap((r, i) => (['graph', 'implicit', 'param'].includes(r.kind) ? [{ ...r, rowId: rows[i].id }] : []));
  const direct = globalThis.InkPOI.compute(items, { cx: 0, cy: 0, sx: 40, sy: 40 }, 800, 600).map((p) => `${p.kinds.join('+')} ${p.x.toFixed(4)} ${p.y.toFixed(4)}`);
  const viaView = pois(texts).map((p) => `${p.kinds.join('+')} ${p.x.toFixed(4)} ${p.y.toFixed(4)}`);
  assert.deepEqual(direct, viaView);
  assert.ok(direct.length > 10);
});

test('InkPOI.compute: nothing for an empty canvas or no curves; only the part in view', () => {
  const items = M.evaluate([{ text: 'y = x^2 - 4' }]).map((r) => ({ ...r, rowId: 'a' }));
  assert.deepEqual(globalThis.InkPOI.compute(items, { cx: 0, cy: 0, sx: 40, sy: 40 }, 0, 0), []);
  assert.deepEqual(globalThis.InkPOI.compute([], { cx: 0, cy: 0, sx: 40, sy: 40 }, 800, 600), []);
  // view x from 1 to 21: the zero at 2 only
  const right = globalThis.InkPOI.compute(items, { cx: 11, cy: 0, sx: 40, sy: 40 }, 800, 600);
  assert.deepEqual(right.map((p) => [p.kind, +p.x.toFixed(4)]), [['zero', 2]]);
});

test('point keys are unique: mirror-image points of the same rows and kind (1.40.0)', () => {
  const p = globalThis.InkPOI.compute(
    M.evaluate([{ text: 'x^2 + y^2 = 9' }, { text: 'x^2 = y^2' }]).map((r, i) => ({ ...r, rowId: `r${i}` })),
    { cx: 0, cy: 0, sx: 40, sy: 40 },
    800,
    600
  );
  const crossings = p.filter((q) => q.kinds.includes('intersection') && q.owners.length === 2);
  assert.equal(crossings.length, 4, 'the circle meets both lines twice');
  assert.equal(new Set(crossings.map((q) => q.key)).size, 4, 'four different keys (it was two before 1.40.0: only x was in the key)');
});


test('GraphView with a worker: shows its answer, keeps a late answer until the next (not for rows gone since), falls back to the page if it fails', async () => {
  const g = new globalThis.GraphView(makeCanvas());
  g.width = 800;
  g.height = 600;
  g.setView({ cx: 0, cy: 0, sx: 40, sy: 40 });
  const itemsOf = (text) => M.evaluate([{ id: 'a', text }]).map((r) => ({ ...r, rowId: 'a', color: '#000' }));
  const asked = [];
  g.opts.searchPOIs = (view, width, height) =>
    new Promise((resolve) => asked.push({ resolve, answer: () => resolve(globalThis.InkPOI.compute(g.items, view, width, height)) }));
  const tick = () => new Promise((r) => setTimeout(r, 0));

  g.setItems(itemsOf('y = x^2 - 4'));
  assert.deepEqual(g._visiblePOIs(), [], 'nothing yet: the search is in the worker');
  assert.equal(asked.length, 1);
  g.setItems(itemsOf('y = x^2 - 9')); // the row changes while the worker is busy
  g._visiblePOIs();
  assert.equal(asked.length, 1, 'one search at a time');
  const late = { x: 2, y: 0, kind: 'zero', kinds: ['zero'], owners: ['a'], key: 'old' };
  const gone = { x: 5, y: 0, kind: 'zero', kinds: ['zero'], owners: ['b'], key: 'gone' };
  asked[0].resolve([late, gone]);
  await tick();
  // 1.45.0: a slider that plays changes the rows every frame, so a late answer is shown (better than none) until the next
  // one; dots of a row that is no longer on the graph are left out
  assert.deepEqual(g.pois, [late], 'the late answer, without the row that is gone');
  assert.equal(asked.length, 2, 'and the search is asked again');
  asked[1].answer();
  await tick();
  assert.ok(g.pois.some((p) => p.kind === 'zero' && Math.abs(p.x - 3) < 1e-6), 'zeros of x² − 9 from the worker');
  assert.ok(!g.pois.some((p) => p.key === 'old'), 'replacing the late answer');

  g.opts.searchPOIs = () => Promise.reject(new Error('worker failed'));
  g.setItems(itemsOf('y = x^2 - 1'));
  g._visiblePOIs();
  await tick();
  assert.equal(g.opts.searchPOIs, null, 'a failed worker is not asked again');
  assert.ok(g._visiblePOIs().some((p) => p.kind === 'zero' && Math.abs(p.x - 1) < 1e-6), 'the page searches instead');
});

test('audio trace: the pitch follows y over two octaves on an exponential scale (1.43.0)', () => {
  const f = globalThis.GraphView.toneFrequency;
  assert.equal(f(-10, -10, 10), 220);
  assert.equal(f(10, -10, 10), 880);
  assert.equal(f(0, -10, 10), 440, 'the middle is one octave up');
  assert.equal(f(50, -10, 10), 880, 'above the view: the top pitch');
  assert.equal(f(-50, -10, 10), 220);
  assert.equal(f(NaN, -10, 10), null);
  assert.equal(f(1, 5, 5), null, 'no range');
});

test('a jump is not a point of interest: no maximum, zero or crossing where a piecewise function jumps (1.51.0)', () => {
  const p = pois(['y = {x < 3: x^2/3, 0}', 'y = {x < 1: -1, 1}', 'y = 0.5']);
  assert.ok(!p.some((q) => q.kinds.includes('max')), `no maximum at the top of the jump: ${JSON.stringify(p)}`);
  assert.ok(!p.some((q) => Math.abs(q.x - 1) < 1e-3 && q.owners.includes('r1')), 'the step from −1 to 1 crosses 0 and 0.5, but not at a point');
  assert.ok(has(p, 0, 0, 'min'), 'the real minimum of x²/3 stays');
  assert.ok(has(p, Math.sqrt(1.5), 0.5, 'intersection'), 'and a real crossing');
  // a corner that is continuous is still an extremum
  assert.ok(has(pois(['y = {x < 1: x^3, 2 - x}']), 1, 1, 'max'));
});

test('a hole is not a point of interest either: {x != 4: x - 4, 1} has no zero at 4, {x != 0: x^2, 5} no minimum at 0 (1.54.0)', () => {
  const p = pois(['y = {x != 4: x - 4, 1}', 'y = {x != 0: x^2, 5}', 'y = 0.5']);
  assert.ok(!has(p, 4, 0, 'zero'), `no zero at the hole (4, 0): ${JSON.stringify(p)}`);
  assert.ok(!has(p, 0, 0, 'min'), 'no minimum at the hole (0, 0)');
  assert.ok(has(p, 4.5, 0.5, 'intersection'), 'a real crossing next to it stays');
  assert.ok(has(pois(['y = {x != 0: x - 4, 1}']), 4, 0, 'zero'), 'a zero away from the hole stays');
  // a grid sample lands exactly on 3 (the view is −10…10 in 400 steps): its value 1 is a spike, not a zero, maximum or minimum
  const spike = pois(['y = {x != 3: x - 5, 1}']);
  assert.ok(!spike.some((q) => Math.abs(q.x - 3) < 0.1), `nothing at the hole x = 3: ${JSON.stringify(spike)}`);
  assert.ok(has(spike, 5, 0, 'zero'));
  // a boundary the curve is continuous at keeps its zero
  assert.ok(has(pois(['y = {x < 1: x - 1, 2x - 2}']), 1, 0, 'zero'));
});

test('jump dots: filled at the value, open at the limit it misses, none where the curve is continuous (1.54.0)', () => {
  const g = new globalThis.GraphView(makeCanvas());
  g.width = 800;
  g.height = 600;
  g.setView({ cx: 0, cy: 0, sx: 40, sy: 40 });
  const dots = (...texts) => {
    const items = M.evaluate(texts.map((text) => ({ text }))).map((r, i) => ({ ...r, rowId: `r${i}`, color: '#000' }));
    const it = items[items.length - 1];
    return it.breaks ? g._breakDots(it).map((d) => [+d.x.toFixed(6), +d.y.toFixed(6), d.filled ? 'filled' : 'open']) : [];
  };
  assert.deepEqual(dots('y = {x < 1: 0, 2}'), [[1, 2, 'filled'], [1, 0, 'open']]);
  assert.deepEqual(dots('y = {0 <= x <= 1: x^2 + 3}'), [[0, 3, 'filled'], [1, 4, 'filled']]);
  assert.deepEqual(dots('y = {x < -2: -1, x > -2: x + 1}'), [[-2, -1, 'open']], 'undefined at −2, both sides meet: one open dot');
  assert.deepEqual(dots('y = {x != 4: x - 4, 1}'), [[4, 1, 'filled'], [4, 0, 'open']], 'a hole with the value elsewhere');
  assert.deepEqual(dots('y = {x < 0: -x, x^2}'), [], 'continuous: no dots');
  assert.deepEqual(dots('a = 2', 'y = {x <= a: 1, 3}'), [[2, 1, 'filled'], [2, 3, 'open']], 'a boundary from a slider');
  assert.deepEqual(dots('f(x) = {x > 1: 1, 0}', 'y = f(x) + 1'), [[1, 1, 'filled'], [1, 2, 'open']], 'through a function of the sheet');
  assert.deepEqual(dots('y = {x > 30: 1, 0}'), [], 'off screen');
  assert.equal(M.evaluate([{ text: 'y = x^2 {0 < x < 2}' }])[0].breaks, undefined, 'a restriction alone gets no dots (Desmos doesn’t either)');
});
