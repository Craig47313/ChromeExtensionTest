// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const M = require('../lib/mathlib.js');

const one = (text, opts) => M.evaluate([{ text }], opts)[0];
const value = (text, opts) => {
  const r = one(text, opts);
  assert.equal(r.kind, 'value', `${text} → ${r.kind} ${r.message || ''}`);
  return r.value;
};
const at = (text, x, opts) => {
  const r = one(text, opts);
  assert.equal(r.kind, 'graph', `${text} → ${r.kind} ${r.message || ''}`);
  return r.fn(x);
};
const near = (a, b, tol = 1e-7) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≈ ${b}`);

test('the old language still works', () => {
  near(value('2+3*4'), 14);
  near(value('2pi'), 2 * Math.PI);
  near(at('x^2 - 4', 3), 5);
  assert.equal(M.evaluate([{ text: 'a = 3' }, { text: 'a x' }])[1].kind, 'graph');
});

test('derivatives: d/dx, diff() and f′(x)', () => {
  near(at('d/dx x^2', 3), 6);
  near(at('d/dx sin(2x)', 0.7), 2 * Math.cos(1.4));
  near(at('d/dx 5x', 2), 5);
  near(at('d/dx x^2 sin(x)', 1), 2 * Math.sin(1) + Math.cos(1));
  near(at('d/dx x^x', 1.5), Math.pow(1.5, 1.5) * (Math.log(1.5) + 1));
  near(at('d/dx ln(x)', 4), 0.25);
  near(at('d/dx sqrt(x)', 4), 0.25);
  near(at('d/dx (1/x)', 2), -0.25); // d/dx takes the product or quotient that follows (a quotient since 1.68.0)
  near(at('d/dx atan(x)', 1), 0.5);
  near(at('d/dx tanh(x)', 0), 1);
  near(at('d/dx e^(3x)', 0), 3);
  near(at('diff(x^3, x)', 2), 12);
  near(at('derivative(x^3)', 2), 12);
  near(at('d/dx d/dx x^4', 2), 48);
  near(at('d/dx abs(x)', -3), -1);
  const f = M.evaluate([{ text: 'f(x) = x^3 + 2x' }, { text: "f'(x)" }, { text: "f''(2)" }, { text: "sin'(0)" }]);
  near(f[1].fn(2), 14);
  near(f[2].value, 12);
  near(f[3].value, 1);
  // The chain rule through a function you defined.
  const g = M.evaluate([{ text: 'g(x) = x^2' }, { text: 'd/dx g(3x)' }]);
  near(g[1].fn(1), 18);
});

test('degrees mode scales trig derivatives', () => {
  near(at('d/dx sin(x)', 0, { angle: 'deg' }), Math.PI / 180);
  near(at('d/dx asin(x)', 0, { angle: 'deg' }), 180 / Math.PI);
});

test('a derivative shows its exact form', () => {
  const r = one('d/dx x^3');
  assert.ok(r.symbolic);
  const html = M.toMathML(r.symbolic);
  assert.ok(html.includes('<msup>') && html.includes('3'), html);
  assert.equal(one('2 + 2').symbolic, undefined);
});

test('derivatives come out tidy', () => {
  const text = (src, rows = []) => {
    const res = M.evaluate([...rows, { text: src }]).pop();
    return M.toMathML(res.symbolic).replace(/<\/?m(row|n|i|ath)[^>]*>/g, '');
  };
  assert.equal(text('d/dx x^3/3'), '<msup>x2</msup>');
  assert.equal(text('d/dx (x^3/3 - 2x)'), '<msup>x2</msup><mo>−</mo>2');
  assert.equal(text('d/dx 5x'), '5');
  assert.equal(text('d/dx 7'), '0');
});

test('what can’t be differentiated says so', () => {
  assert.match(one('d/dx max(x, 1)').message, /derivative/);
  assert.match(one('d/dx x!').message, /factorial/);
});

test('definite integrals, in both spellings', () => {
  near(value('int(x^2, x, 0, 1)'), 1 / 3, 1e-9);
  near(value('int_0^1 x^2 dx'), 1 / 3, 1e-9);
  near(value('∫_0^pi sin(x) dx'), 2, 1e-9);
  near(value('integral(cos(t), t, 0, pi/2)'), 1, 1e-9);
  near(value('int(1/x, x, 1, e)'), 1, 1e-9);
  near(value('int_(-1)^1 x^3 dx'), 0, 1e-9);
  near(value('int(sqrt(x), x, 0, 4)'), 16 / 3, 1e-8); // an endpoint where the slope blows up
  near(value('int(x, x, 3, 0)'), -4.5, 1e-9);
  near(value('int(x, x, 2, 2)'), 0);
});

test('integrals with infinite limits', () => {
  near(value('int(e^(-x^2), x, -inf, inf)'), Math.sqrt(Math.PI), 1e-8);
  near(value('int(e^(-x), x, 0, ∞)'), 1, 1e-8);
  near(value('int(1/(1+x^2), x, -inf, 0)'), Math.PI / 2, 1e-8);
});

test('an integral can have x as a limit, and its variable isn’t "x"', () => {
  const r = M.evaluate([{ text: 'F(x) = int(sin(t), t, 0, x)' }])[0];
  assert.equal(r.kind, 'graph');
  near(r.fn(Math.PI), 2, 1e-9);
  const dummy = one('int(x^2, x, 0, 3)'); // x inside is the integration variable, so this is a number
  assert.equal(dummy.kind, 'value');
  near(dummy.value, 9, 1e-9);
  const two = M.evaluate([{ text: 'a = 2' }, { text: 'int(a t, t, 0, 3)' }])[1];
  near(two.value, 9, 1e-9);
});

test('the integrator is exact on polynomials', () => {
  near(M.integrate((x) => x ** 8, -1, 1), 2 / 9, 1e-12);
  near(M.integrate((x) => Math.exp(x), 0, 1), Math.E - 1, 1e-12);
});

test('typeset: fractions, powers, roots, calculus', () => {
  assert.equal(M.typeset(''), null);
  assert.equal(M.typeset('x^'), null); // still being typed
  assert.match(M.typeset('y = x^2 / 3'), /<mfrac><msup>.*<\/msup>.*<\/mfrac>/);
  assert.match(M.typeset('sqrt(x+1)'), /<msqrt>/);
  assert.match(M.typeset('2pi r'), /π/);
  assert.match(M.typeset('f(x) = sin(2x)'), /<mi>f<\/mi>/);
  assert.match(M.typeset('d/dx x^2'), /<mfrac><mi>d<\/mi>/);
  assert.match(M.typeset('int_0^1 x^2 dx'), /<msubsup><mo>∫<\/mo>/);
  assert.match(M.typeset("f'(x)", [`f(x) = x`]), /′/);
  assert.match(M.typeset('(1, 2)'), /<mo>,<\/mo>/);
  // Names defined elsewhere stay whole: "speed" isn't s·p·e·e·d.
  assert.ok(!M.typeset('speed*2', ['speed = 3']).includes('<mi>s</mi><mi>p</mi>'));
});

// ---------- element and isotope data ----------
globalThis.self = globalThis;
require('../lib/elements.js');

test('elements: mass, number, electronegativity and friends take a symbol or a name', () => {
  near(value('mass(Fe)'), 55.845);
  near(value('mass(iron)'), 55.845);
  near(value('mass(26)'), 55.845);
  assert.equal(value('protons(Au)'), 79);
  near(value('EN(O)'), 3.44);
  near(value('EN(fluorine)'), 3.98);
  near(value('IE(Na)'), 5.139, 1e-3);
  near(value('mp(Fe)'), 1811.2, 1e-4);
  near(value('bp(water)'.replace('water', 'O')), 90.2, 0.05);
  assert.ok(value('density(Au)') > 19);
  near(value('radius(Cs)'), 260);
  near(value('mass(aluminium)'), 26.98, 1e-3);
});

test('isotopes: mass, abundance, half-life, neutrons — by number or as Fe-56', () => {
  near(value('mass(Fe, 56)'), 55.934936, 1e-6);
  near(value('mass(Fe-56)'), 55.934936, 1e-6);
  near(value('abundance(Fe, 56)'), 91.754, 1e-4);
  assert.equal(value('abundance(Fe-55)'.replace('Fe-55', 'Fe, 55')), 0);
  assert.equal(value('neutrons(Fe, 56)'), 30);
  assert.equal(value('neutrons(C-14)'), 8);
  assert.equal(value('neutrons(C)'), 6, 'the most abundant isotope when none is given');
  near(value('halflife(C, 14)') / (365.25 * 86400), 5700, 0.02);
  assert.equal(value('halflife(Fe, 56)'), Infinity, 'stable');
});

test('elements and isotopes work inside bigger expressions and definitions', () => {
  near(value('2*mass(O) + mass(H)*2'), 2 * 15.999 + 2 * 1.008, 1e-3);
  const r = M.evaluate([{ text: 'm = mass(C, 12)' }, { text: 'm / 12' }]);
  near(r[1].value, 1, 1e-6);
  near(M.evaluate([{ text: 'f(x) = x * EN(O)' }, { text: 'f(2)' }])[1].value, 6.88);
});

test('molar mass of a formula', () => {
  near(value('molar(H2O)'), 18.015, 1e-3);
  near(value('molar(CO2)'), 44.009, 1e-3);
  near(value('molar(Ca(OH)2)'), 74.093, 1e-3);
  near(value('molar(Al2(SO4)3)'), 342.15, 1e-3);
  near(value('molar(CuSO4.5H2O)'), 249.68, 1e-3);
  near(value('molar(NaCl) * 2'), 116.88, 1e-3);
  near(value('molar(C6H12O6)'), 180.156, 1e-3);
});

test('element errors say what is wrong, and ordinary names keep working', () => {
  assert.match(one('mass(Fe, 999)').message, /Fe-999 isn’t in the isotope data/);
  assert.match(one('EN(He)').message, /Helium has no electronegativity/);
  assert.match(one('mass(200)').message, /no element with atomic number 200/);
  assert.equal(one('molar(Xx2)').kind, 'error');
  // a variable called mass or radius is still just a variable
  const r = M.evaluate([{ text: 'mass = 5' }, { text: 'radius = 2' }, { text: 'mass * radius' }]);
  assert.equal(r[2].value, 10);
});

test('element rows are typeset with upright symbols and subscripted formulas', () => {
  const t = M.typeset('mass(Fe, 56)');
  assert.match(t, /<mi[^>]*>mass<\/mi>/);
  assert.match(t, /<mi mathvariant="normal">Fe<\/mi>/);
  const f = M.typeset('molar(Ca(OH)2)');
  assert.match(f, /<msub>.*OH.*<\/msub>|<msub><mrow><mo>\(<\/mo>/);
  assert.match(f, /<mi mathvariant="normal">Ca<\/mi>/);
});

// ---------- LaTeX <-> row text (the typeset editor) ----------

test('fromLatex: what the editor holds becomes the row text', () => {
  const f = (l) => M.fromLatex(l);
  assert.equal(f('\\frac{t}{2+x}'), 't/(2+x)');
  assert.equal(f('\\frac{1}{2}x'), '(1/2)x', 'a fraction next to a factor keeps its brackets');
  assert.equal(f('x+\\frac{1}{2}'), 'x+1/2');
  assert.equal(f('\\frac{1}{2}'), '1/2');
  assert.equal(f('\\frac{a+b}{c}'), '(a+b)/c');
  assert.equal(f('x^{2}+y^{12}'), 'x^2+y^12');
  assert.equal(f('x^{-1}'), 'x^(-1)');
  assert.equal(f('x_{1}+x_{12}'), 'x_1+x_12', 'subscripts are the variable names x_1, x_12');
  assert.equal(f('\\sqrt{x+1}'), 'sqrt(x+1)');
  assert.equal(f('\\sqrt[3]{x}'), 'cbrt(x)');
  assert.equal(f('2\\cdot3'), '2*3');
  assert.equal(f('\\left(1+2\\right)x'), '(1+2)x');
  assert.equal(f('\\left|x-1\\right|'), '|x-1|');
  assert.equal(f('\\sin\\left(2x\\right)'), 'sin(2x)');
  assert.equal(f('\\pi r^{2}'), 'pi r^2');
  assert.equal(f('\\operatorname{mass}\\left(Fe\\right)'), 'mass(Fe)');
  assert.equal(f("f'\\left(x\\right)"), "f'(x)");
  assert.equal(f('\\frac{d}{dx}\\sin\\left(2x\\right)'), 'd/dx sin(2x)');
  assert.equal(f('\\int_{0}^{1}x^{2}dx'), 'int(x^2, x, 0, 1)');
  assert.equal(f('\\int_{-\\infty}^{\\infty}e^{-x^{2}}dx'), 'int(e^(-x^2), x, -inf, inf)');
  assert.equal(f('y=\\frac{x^{2}}{4}'), 'y=x^2/4');
  // a letter before \sin stays apart: "asin" would be arcsin
  assert.equal(f('a\\sin\\left(bx+c\\right)+d'), 'a sin(bx+c)+d');
  assert.equal(f('x_{1}\\cos x'), 'x_1 cos x');
  assert.equal(f('\\arcsin\\left(x\\right)'), 'arcsin(x)');
  assert.equal(M.evaluate([{ text: 'a = 2' }, { text: f('a\\sin\\left(0\\right)+a') }])[1].value, 2);
});

test('fromLatex text evaluates like the plain text it came from', () => {
  const same = (latex, text) => {
    const a = M.evaluate([{ text: M.fromLatex(latex) }])[0];
    const b = M.evaluate([{ text }])[0];
    assert.equal(a.kind, b.kind, `${latex}: ${a.message || ''}`);
    if (a.kind === 'value') near(a.value, b.value);
  };
  same('\\frac{1}{2}\\cdot4', '(1/2)*4');
  same('\\frac{1}{2+2}', '1/(2+2)');
  same('\\frac{1}{2}\\left(3+1\\right)', '0.5*4');
  same('\\int_{0}^{1}x^{2}dx', 'int_0^1 x^2 dx');
  same('\\sqrt{16}+\\sqrt[3]{27}', '4+3');
  same('2^{3^{2}}', '2^9');
  same('\\operatorname{molar}\\left(H_{2}O\\right)', 'molar(H2O)');
  same('\\operatorname{mass}\\left(Fe\\textrm{-}56\\right)'.replace('\\textrm{-}', '-'), 'mass(Fe, 56)');
});

test('toLatex: row text goes into the editor as LaTeX and comes back the same', () => {
  const rows = ['2+3*4', 'y = x^2/4', 'f(x) = sqrt(x+1)/(x-1)', 'a = 3', 'a x + 1', "f'(x)", 'd/dx sin(2x)', 'int_0^1 x^2 dx', 'x_1 + x_2', 'mass(Fe-56)', 'molar(Ca(OH)2)', 'abs(x-2)', 'sin(x)^2', 'pi r^2', '(1, 2)', '2^(3+1)', 'e^(-x^2)', 'x/2 + 1/3', '1/(2x)', '(1/2)x', '-x^2', 'cbrt(8)'];
  for (const text of rows) {
    const back = M.fromLatex(M.toLatex(text, rows));
    const a = M.evaluate(rows.map((t) => ({ text: t })));
    const b = M.evaluate(rows.map((t) => ({ text: t === text ? back : t })));
    const i = rows.indexOf(text);
    assert.equal(b[i].kind, a[i].kind, `${text} → ${M.toLatex(text, rows)} → ${back}: ${b[i].message || ''}`);
    if (a[i].kind === 'value') near(b[i].value, a[i].value);
    if (a[i].kind === 'graph') near(b[i].fn(1.7), a[i].fn(1.7));
  }
  assert.equal(M.toLatex('y = x^2/4'), 'y=\\frac{x^{2}}{4}');
  assert.equal(M.toLatex('x_1 + 2'), 'x_{1}+2');
  assert.equal(M.toLatex('1/(2x)'), '\\frac{1}{2x}');
  assert.equal(M.toLatex('sqrt(x)'), '\\sqrt{x}');
  assert.equal(M.toLatex('half typed ((('), 'half typed (((', 'unreadable text goes in as it is');
});

// ---------- implicit equations and inequalities ----------

const rowOf = (text, extra = []) => M.evaluate([...extra, { text }].map((r) => (typeof r === 'string' ? { text: r } : r))).slice(-1)[0];

test('an equation in x and y is an implicit curve F(x, y) = lhs - rhs', () => {
  const r = rowOf('x^2+y^2=1');
  assert.equal(r.kind, 'implicit');
  assert.equal(r.rel, '=');
  near(r.fn(1, 0), 0);
  near(r.fn(0, 0), -1);
  near(r.fn(2, 0), 3);
  near(rowOf('2y = x').fn(4, 1), -2);
  near(rowOf('1 = x').fn(3, 0), -2);
  near(rowOf('sin(x) = cos(y)').fn(0, 0), -1);
});

test('x = y^2 is a curve, but x = 3 is still a vertical line and y = x^2 a graph', () => {
  const r = rowOf('x = y^2');
  assert.equal(r.kind, 'implicit');
  near(r.fn(4, 2), 0);
  assert.equal(rowOf('x = 3').kind, 'vline');
  assert.equal(rowOf('y = x^2').kind, 'graph');
});

test('inequalities keep their direction', () => {
  for (const op of ['<', '<=', '>', '>=']) {
    const r = rowOf(`y ${op} x^2`);
    assert.equal(r.kind, 'implicit');
    assert.equal(r.rel, op);
    near(r.fn(2, 5), 1); // y - x^2
  }
  assert.equal(rowOf('x ≥ 3').rel, '>=');
  assert.equal(rowOf('x ≤ 3').rel, '<=');
  near(rowOf('x > 3').fn(5, 0), 2);
});

test('sliders and defined names work inside them', () => {
  const r = rowOf('x^2+y^2=a^2', ['a = 3']);
  assert.equal(r.kind, 'implicit');
  near(r.fn(3, 0), 0);
  const f = rowOf('y < f(x)', ['f(x) = x^2']);
  near(f.fn(2, 1), -3);
  const missing = rowOf('x^2+y^2=r^2');
  assert.equal(missing.kind, 'error');
  assert.deepEqual(missing.missing, ['r'], 'offers a slider for r');
});

test('a relation needs both sides, x or y, and only one operator', () => {
  assert.match(rowOf('y <').message, /Nothing after “<”/);
  assert.match(rowOf('> x').message, /Nothing before “>”/);
  assert.match(rowOf('2 = 3').message, /Use x or y/);
  assert.match(rowOf('x < y < 3').message, /Only one of/);
  assert.match(rowOf('x = y = 2').message, /Only one of/);
});

test('relations inside brackets are left alone (they are not row operators)', () => {
  // a function-call argument can't contain one, so this is an ordinary parse error, not a relation
  assert.equal(rowOf('f(x<1)').kind, 'error');
});

test('equations and inequalities go to the editor as LaTeX and come back as the same text', () => {
  const rows = ['x^2+y^2=1', 'y<=x^2', 'y>=x/2', 'x>3', 'x^2/4+y^2/9=1', 'x=y^2', 'y<x'];
  for (const text of rows) {
    const latex = M.toLatex(text);
    const back = M.fromLatex(latex);
    const a = rowOf(text);
    const b = rowOf(back);
    assert.equal(b.kind, a.kind, `${text} → ${latex} → ${back}`);
    assert.equal(b.rel, a.rel);
    for (const [x, y] of [[0.3, 0.7], [-1.2, 2.5], [2, -1]]) near(b.fn(x, y), a.fn(x, y));
  }
  assert.equal(M.toLatex('y<=x^2'), 'y\\le x^{2}');
  assert.equal(M.toLatex('x>3'), 'x>3');
  assert.equal(M.fromLatex('y\\ge\\frac{1}{2}x').replace(/\s/g, ''), 'y>=(1/2)x');
});

test('a { } restriction limits where a graph, function or equation exists', () => {
  const g = rowOf('y = x^2 {0 < x < 2}');
  assert.equal(g.kind, 'graph');
  near(g.fn(1), 1);
  assert.ok(Number.isNaN(g.fn(2.5)) && Number.isNaN(g.fn(-1)), 'outside the domain there is no value');
  // y in a condition is the value of the row itself
  const s = rowOf('y = sin(x) {y > 0.5}');
  assert.ok(Number.isNaN(s.fn(0)));
  near(s.fn(Math.PI / 2), 1);
  // a comma means "and"; != works; the restriction also applies when another row calls the function
  const rows = M.evaluate([{ text: 'f(x) = 1/x {x > 0, x != 3}' }, { text: 'f(2)' }, { text: 'f(-2)' }, { text: 'f(3)' }]);
  near(rows[1].value, 0.5);
  assert.ok(Number.isNaN(rows[2].value) && Number.isNaN(rows[3].value));
  // equations and inequalities: no value (so no curve, no shading) outside
  const c = rowOf('x^2 + y^2 = 4 {y >= 0}');
  assert.equal(c.kind, 'implicit');
  near(c.fn(0, 1), -3);
  assert.ok(Number.isNaN(c.fn(0, -1)));
  // ≤ ≥ as typed characters, and an expression in x on its own
  assert.ok(Number.isNaN(rowOf('x^2 {x ≥ 1}').fn(0)));
  near(rowOf('x^2 {x ≥ 1}').fn(2), 4);
});

test('a restriction can use a slider, and a missing one is offered as a slider', () => {
  const rows = M.evaluate([{ text: 'a = 2' }, { text: 'y = x {x < a}' }]);
  near(rows[1].fn(1), 1);
  assert.ok(Number.isNaN(rows[1].fn(3)));
  const missing = rowOf('y = x {x < k}');
  assert.equal(missing.kind, 'error');
  assert.deepEqual(missing.missing, ['k']);
});

test('restriction mistakes say what is wrong', () => {
  assert.match(rowOf('y = x {x > 0').message, /closing }/);
  assert.match(rowOf('y = x {}').message, /Nothing inside/);
  assert.match(rowOf('y = x {x}').message, /needs <, >/);
  assert.match(rowOf('y = x {0 < x < 2 < 3}').message, /at most two/);
  assert.match(rowOf('y = x {x >}').message, /missing/);
  assert.match(rowOf('{x > 0}').message, /Nothing before/);
  assert.match(rowOf('a = 3 {a > 1}').message, /only works on a graph/);
  assert.match(rowOf('(1, 2) {x > 0}').message, /only works on a graph/);
});

test('a restricted row goes to the editor as LaTeX braces and comes back as the same text', () => {
  for (const text of ['y=x^2{0<x<2}', 'f(x)=1/x{x>0,x!=3}', 'x^2+y^2=4{y>=0}', 'y=sin(x){y>0.5}']) {
    const latex = M.toLatex(text);
    assert.match(latex, /\\left\\\{.*\\right\\\}$/, text);
    const back = M.fromLatex(latex);
    const a = rowOf(text);
    const b = rowOf(back);
    assert.equal(b.kind, a.kind, `${text} → ${latex} → ${back}`);
    for (const [x, y] of [[0.3, 0.7], [1.5, 1.2], [-1, 2], [2.5, -1]]) {
      const u = a.kind === 'implicit' ? a.fn(x, y) : a.fn(x);
      const v = b.kind === 'implicit' ? b.fn(x, y) : b.fn(x);
      if (Number.isNaN(u)) assert.ok(Number.isNaN(v), `${text} at ${x}`);
      else near(v, u);
    }
  }
  assert.equal(M.toLatex('y=x^2{0<x<=2}'), 'y=x^{2}\\left\\{0<x\\le 2\\right\\}');
});

test('polar rows r = f(theta) and parametric rows (x(t), y(t)) are curves with a parameter range', () => {
  const p = rowOf('r = 1 + cos(theta)');
  assert.equal(p.kind, 'param');
  assert.deepEqual([p.lo, p.hi], [0, 2 * Math.PI], 'theta runs 0 to 2pi unless told otherwise');
  const [x0, y0] = p.fn(0);
  near(x0, 2);
  near(y0, 0);
  const [x1] = p.fn(Math.PI);
  near(x1, 0);
  // θ typed as the character is the same name; a restriction sets the range
  const spiral = rowOf('r = 2θ {0 <= θ <= 6pi}');
  assert.deepEqual([spiral.lo, spiral.hi], [0, 6 * Math.PI]);
  const [sx, sy] = spiral.fn(Math.PI / 2);
  near(sx, 0);
  near(sy, Math.PI);
  const c = rowOf('(cos(t), sin(t))');
  assert.equal(c.kind, 'param');
  near(c.fn(Math.PI / 2)[1], 1);
  const half = rowOf('(t, t^2) {-1 <= t <= 1}');
  assert.deepEqual([half.lo, half.hi], [-1, 1]);
  assert.ok(Number.isNaN(half.fn(2)[0]), 'outside the range there is no point');
  // only a lower bound keeps a sensible length; an empty range is an error
  const open = rowOf('r = theta {theta >= 1}');
  near(open.lo, 1);
  near(open.hi, 1 + 2 * Math.PI);
  assert.match(rowOf('(t, t) {t > 3, t < 1}').message, /empty/);
});

test('t is only the parameter when you have not defined your own t, and theta stays a built-in', () => {
  assert.equal(M.evaluate([{ text: 't = 2' }, { text: '(cos(t), sin(t))' }])[1].kind, 'point');
  assert.match(rowOf('theta = 2').message, /built-in/);
  assert.match(rowOf('y = theta').message, /Undefined variable “theta”/);
  assert.equal(rowOf('(cos(s), 1)').kind, 'error', 's is not a parameter');
  assert.deepEqual(rowOf('(cos(s), 1)').missing, ['s']);
  assert.match(rowOf('(t, t, t)').message, /two coordinates/);
});

test('polar and parametric rows round-trip through the editor LaTeX', () => {
  for (const text of ['r=1+cos(theta)', 'r=2theta{0<=theta<=6pi}', '(cos(t),sin(t))', '(t,t^2){-1<=t<=1}']) {
    const latex = M.toLatex(text);
    const back = M.fromLatex(latex);
    const a = rowOf(text);
    const b = rowOf(back);
    assert.equal(b.kind, 'param', `${text} → ${latex} → ${back}`);
    assert.deepEqual([b.lo, b.hi], [a.lo, a.hi]);
    for (const t of [0.3, 1.7, 3]) assert.deepEqual(b.fn(t).map((v) => +v.toFixed(9)), a.fn(t).map((v) => +v.toFixed(9)));
  }
  assert.match(M.toLatex('r=1+cos(theta)'), /\\theta/);
});

test('sum and prod add or multiply the terms of an expression', () => {
  near(one('sum(n^2, n, 1, 10)').value, 385);
  near(one('prod(k, k, 1, 5)').value, 120);
  near(one('sum(1/2^n, n, 0, 40)').value, 2, 1e-9);
  near(one('sum(n, n, 5, 1)').value, 0, 1e-12); // nothing to add
  near(one('prod(n, n, 5, 1)').value, 1); // an empty product is 1
  near(one('sum(n, n, 0.5, 4.5)').value, 10, 1e-12); // whole numbers from 1 to 4
  near(one('sum(sum(i*j, j, 1, 3), i, 1, 3)').value, 36); // nests
  // limits and the body can use other rows
  const rows = M.evaluate([{ text: 'a = 3' }, { text: 'sum(a n, n, 1, a)' }, { text: 'f(x) = sum(x^n/n!, n, 0, 12)' }]);
  near(rows[1].value, 18);
  near(rows[2].fn(1), Math.E, 1e-8);
  // the index variable is local: it doesn't need a slider and doesn't clash with a row called n
  const local = M.evaluate([{ text: 'n = 10' }, { text: 'sum(n, n, 1, 3) + n' }]);
  near(local[1].value, 16);
});

test('sum and prod limits and mistakes', () => {
  // to ∞ is worked out since 1.79.0 (Σ n is ∞); from ∞ still isn't a sum
  assert.equal(one('sum(n, n, 1, inf)').value, Infinity);
  assert.match(one('sum(n, n, inf, 1)').message, /finite/);
  assert.match(one('sum(n, n, 1, 1e6)').message, /too many terms/);
  near(one('sum(sum(sum(1, k, 1, 100), j, 1, 100), i, 1, 100)').value, 1e6);
  assert.match(one('sum(sum(1, j, 1, 5e4), i, 1, 5e4)').message, /too many steps/, 'nested sums share one budget');
  assert.match(one('sum(5)').message, /needs a list/); // sum(L) with one argument adds up a list
  assert.equal(one('sum([1, 2, 3])').value, 6);
  assert.match(one('sum(n, 2, 1, 3)').message, /needs \(expression, variable, from, to\)/);
  assert.match(one('sum').message, /needs \(expression, variable, from, to\)/);
  assert.match(one('d/dx prod(x, k, 1, 3)').message, /product/);
});

test('d/dx of a sum is the sum of the derivatives', () => {
  const f = M.evaluate([{ text: 'f(x) = sum(n x^2, n, 1, 3)' }, { text: "f'(2)" }, { text: 'd/dx sum(x^n, n, 1, 4)' }]);
  near(f[1].value, 24); // f = 6x^2, f' = 12x
  assert.ok(f[2].symbolic, 'the derivative is shown');
  assert.match(one('d/dx sum(x, n, 1, x)').message, /limits use x/);
});

test('sums and products round-trip through the editor LaTeX', () => {
  for (const text of ['sum(n^2, n, 1, 10)', 'prod(k, k, 1, 5)', 'sum(1/n^2, n, 1, 100)', 'f(x)=sum(x^n/n!, n, 0, 10)']) {
    const latex = M.toLatex(text);
    assert.match(latex, /\\(sum|prod)_\{[a-z]=-?\d+\}\^\{\d+\}/, text);
    const back = M.fromLatex(latex);
    const a = one(text);
    const b = one(back);
    assert.equal(b.kind, a.kind, `${text} → ${latex} → ${back}`);
    if (a.kind === 'value') near(b.value, a.value, 1e-12);
    else near(b.fn(1.5), a.fn(1.5), 1e-12);
  }
  // typed in the editor: the summand stops at + or -, like in a textbook
  assert.equal(one(M.fromLatex('\\sum_{n=1}^{10}n^2+3')).value, 388);
  near(one(M.fromLatex('\\sum_{n=0}^{40}\\frac{1}{2^{n}}')).value, 2, 1e-9);
  assert.equal(M.toLatex('sum(n^2, n, 1, 10)'), '\\sum_{n=1}^{10}n^{2}');
});

test('statistics of the numbers given', () => {
  assert.equal(one('mean(2, 4, 9)').value, 5);
  assert.equal(one('median(5, 1, 3)').value, 3);
  assert.equal(one('median(4, 1, 3, 2)').value, 2.5);
  near(one('stdev(2, 4, 4, 4, 5, 5, 7, 9)').value, 2.138089935299395, 1e-12); // sample (n-1)
  assert.equal(one('stdevp(2, 4, 4, 4, 5, 5, 7, 9)').value, 2); // population (n)
  near(one('variance(1, 2, 3, 4)').value, 5 / 3, 1e-12);
  assert.match(one('stdev(3)').message, /at least 2/); // one number has no sample spread
  // inside a graph: the mean of x and 2 is a line
  near(one('mean(x, 2)').fn(4), 3);
  for (const text of ['mean(1,2,3)', 'stdev(1,2,3)+1']) assert.equal(M.fromLatex(M.toLatex(text)), text);
});

test('lists: literals, ranges, indexing, elementwise maths', () => {
  const v = (text, rows = []) => {
    const r = M.evaluate([...rows, text].map((t) => ({ text: t })));
    return r[r.length - 1];
  };
  assert.deepEqual(v('f(L)', ['L = [1, 2, 3]', 'f(x) = x^2 + 1']).value, [2, 5, 10], 'a user function works on a whole list');
  assert.deepEqual(v('[1, 2, 3]').value, [1, 2, 3]);
  assert.deepEqual(v('[1...5]').value, [1, 2, 3, 4, 5]);
  assert.deepEqual(v('[2, 4...12]').value, [2, 4, 6, 8, 10, 12], 'the step is the gap between the first two');
  assert.deepEqual(v('[5...1]').value, [5, 4, 3, 2, 1]);
  assert.deepEqual(v('[0, 0.25...1]').value, [0, 0.25, 0.5, 0.75, 1]);
  assert.deepEqual(v('[]').value, []);
  const L = ['L = [3, 1, 2]'];
  assert.equal(v('L', L).kind, 'value');
  assert.equal(M.evaluate([{ text: 'L = [3, 1, 2]' }])[0].kind, 'def');
  assert.deepEqual(v('L * 2 + 1', L).value, [7, 3, 5]);
  assert.deepEqual(v('L + [10, 20, 30]', L).value, [13, 21, 32]);
  assert.deepEqual(v('L^2', L).value, [9, 1, 4]);
  assert.deepEqual(v('-L', L).value, [-3, -1, -2]);
  assert.deepEqual(v('sqrt([1, 4, 9])').value, [1, 2, 3]);
  assert.deepEqual(v('2[1, 2]').value, [2, 4], 'a number before a bracket is a product');
  assert.equal(v('L[2]', L).value, 1, 'items are numbered from 1');
  assert.deepEqual(v('L[1...2]', L).value, [3, 1]);
  assert.deepEqual(v('L[[3, 1]]', L).value, [2, 3]);
  assert.ok(Number.isNaN(v('L[9]', L).value));
  assert.match(v('[1, 2] + [1, 2, 3]').message, /same length/);
  assert.match(v('[1, [2]]').message, /can’t hold a list/);
  assert.match(v('[1...1e9]').message, /too long/);
});

test('list statistics and helpers', () => {
  const L = ['L = [3, 1, 2, 10]'];
  const val = (t) => M.evaluate([...L, t].map((text) => ({ text })))[1].value;
  assert.equal(val('total(L)'), 16);
  assert.equal(val('sum(L)'), 16);
  assert.equal(val('product(L)'), 60);
  assert.equal(val('length(L)'), 4);
  assert.equal(val('mean(L)'), 4);
  assert.equal(val('median(L)'), 2.5);
  assert.equal(val('max(L)'), 10);
  assert.equal(val('min(L, 0)'), 0);
  assert.deepEqual(val('sort(L)'), [1, 2, 3, 10]);
  assert.deepEqual(val('reverse(L)'), [10, 2, 1, 3]);
  assert.deepEqual(val('join(L, [7], 8)'), [3, 1, 2, 10, 7, 8]);
  near(val('stdev(L)'), Math.sqrt(50 / 3), 1e-12);
  assert.match(M.evaluate([{ text: 'length(5)' }])[0].message, /needs a list/);
});

test('lists as points, and lists are not curves', () => {
  const r = M.evaluate(['L = [1, 2, 3]', '(L, L^2)', '(0, L)', 'y = L x', '(L, [1, 2])'].map((text) => ({ text })));
  assert.equal(r[1].kind, 'points');
  assert.deepEqual(r[1].points, [[1, 1], [2, 4], [3, 9]]);
  assert.deepEqual(r[2].points, [[0, 1], [0, 2], [0, 3]], 'a single number goes with every item');
  assert.match(r[3].message, /can’t be drawn as a curve/);
  assert.match(r[4].message, /same length/);
});

test('lists round-trip through the editor LaTeX', () => {
  for (const text of ['[1, 2, 3]', '[1...5]', '[2, 4...20]', 'L[2]', 'L[1...3]', 'total([1, 2]) + 1']) {
    const latex = M.toLatex(text);
    const back = M.fromLatex(latex);
    const rows = [{ text: 'L = [5, 6, 7, 8]' }];
    const a = M.evaluate([...rows, { text }])[1];
    const b = M.evaluate([...rows, { text: back }])[1];
    assert.equal(b.kind, a.kind, `${text} → ${latex} → ${back}`);
    assert.deepEqual(b.value, a.value, `${text} → ${latex} → ${back}`);
  }
  assert.equal(M.toLatex('[1, 2, 3]'), '\\left[1,2,3\\right]');
  assert.equal(M.toLatex('[1...5]'), '\\left[1...5\\right]');
  assert.equal(M.format([1, 2.5, -3]), '[1, 2.5, −3]');
  assert.match(M.format(Array.from({ length: 20 }, (_, k) => k)), /… \(20 items\)\]$/);
});

test('lists: L[L > 2] keeps the items where the test holds', () => {
  const rows = ['L = [5, 1, 8, 3, 9]', 'M = [1, 2, 3, 4, 5]'];
  const v = (t) => M.evaluate([...rows, t].map((text) => ({ text })))[2];
  assert.deepEqual(v('L[L > 3]').value, [5, 8, 9]);
  assert.deepEqual(v('L[L <= 3]').value, [1, 3]);
  assert.deepEqual(v('L[L != 8]').value, [5, 1, 3, 9]);
  assert.deepEqual(v('L[L ≥ 8]').value, [8, 9], 'the ≥ sign works too');
  assert.deepEqual(v('L[M > 3]').value, [3, 9], 'the test can be about another list as long as L');
  assert.equal(v('total(L[L > 3])').value, 22);
  assert.deepEqual(v('L[L > L[1]]').value, [8, 9]);
  assert.deepEqual(v('L[M > 9]').value, []);
  assert.match(v('L[2 > 1]').message, /about the list itself/);
  for (const text of ['L[L > 3]', 'L[L <= 3]', 'L[M != 2]']) {
    const back = M.fromLatex(M.toLatex(text));
    assert.deepEqual(v(back).value, v(text).value, `${text} → ${back}`);
  }
});

test('lists: [body for n = list] makes one item per item', () => {
  const rows = ['L = [1, 2, 3]'];
  const v = (t, more = []) => M.evaluate([...rows, ...more, t].map((text) => ({ text })))[rows.length + more.length];
  assert.deepEqual(v('[n^2 for n = [1...5]]').value, [1, 4, 9, 16, 25]);
  assert.deepEqual(v('[2k + 1 for k = L]').value, [3, 5, 7]);
  assert.deepEqual(v('[n^2 for n = L[L > 1]]').value, [4, 9]);
  assert.equal(v('total([n^2 for n = [1...10]])').value, 385);
  assert.deepEqual(v('M = [n/2 for n = [2, 4]]').value, [1, 2], 'a definition may contain the = of a comprehension');
  assert.deepEqual(v('(L, [k^2 for k = L])').points, [[1, 1], [2, 4], [3, 9]]);
  assert.equal(v('[x for x = [1, 2]]').kind, 'value', 'the loop variable is bound: x here is not a graph');
  assert.match(v('[n for n = 5]').message, /put a list/);
  assert.deepEqual(v('[[1] for n = [1, 2]]').value.rows, [[1], [1]], 'rows from a comprehension make a matrix (1.57.0; was an error)');
  assert.match(v('[n for 3 = [1]]').message, /put a variable/);
  assert.match(v('[m for m = [1, 2]] + n').message, /Undefined variable “n”/, 'the variable is local to the brackets');
  for (const text of ['[n^2 for n = [1...5]]', '[2k + 1 for k = L]']) {
    const back = M.fromLatex(M.toLatex(text));
    assert.equal(back.includes(' for '), true, back);
    assert.deepEqual(v(back).value, v(text).value, `${text} → ${back}`);
  }
  assert.ok(M.typeset('[n^2 for n = [1...5]]'), 'it typesets');
});

test('least-squares line: slope, intercept and corr of two lists', () => {
  const rows = ['X = [1, 2, 3, 4, 5]', 'Y = [2.1, 3.9, 6.2, 7.8, 10.1]'];
  const v = (t) => M.evaluate([...rows, t].map((text) => ({ text })))[2];
  near(v('slope(X, Y)').value, 1.99, 1e-12);
  near(v('intercept(X, Y)').value, 0.05, 1e-12);
  near(v('corr(X, Y)').value, 19.9 / Math.sqrt(10 * 39.708), 1e-12);
  assert.equal(v('y = slope(X, Y) x + intercept(X, Y)').kind, 'graph', 'the fitted line can be drawn');
  near(v('corr(X, 2X + 1)').value, 1, 1e-12);
  near(v('corr(X, -X)').value, -1, 1e-12);
  assert.match(v('slope([1], [2])').message, /at least 2/);
  assert.match(v('slope([1, 1], [2, 3])').message, /x values are the same/);
  assert.match(v('slope(X, [1, 2])').message, /same length/);
  assert.match(v('slope(1, 2)').message, /two lists/);
});

test('gamma is accurate: whole numbers exact, others to about 1e-14, poles undefined', () => {
  for (const [z, want] of [[1, 1], [2, 1], [5, 24], [6, 120], [10, 362880]]) assert.equal(one(`gamma(${z})`).value, want, `gamma(${z})`);
  const rel = (z, want) => assert.ok(Math.abs(one(`gamma(${z})`).value / want - 1) < 1e-13, `gamma(${z})`);
  rel(0.5, Math.sqrt(Math.PI));
  rel(1.5, Math.sqrt(Math.PI) / 2);
  rel(5.5, 52.34277778455352);
  rel(0.1, 9.513507698668732);
  rel(-0.5, -2 * Math.sqrt(Math.PI));
  rel(-2.5, -0.9453087204829419);
  assert.ok(Number.isNaN(one('gamma(0)').value) && Number.isNaN(one('gamma(-3)').value));
  assert.equal(one('gamma(172)').value, Infinity);
  near(one('0.5!').value, Math.sqrt(Math.PI) / 2, 1e-14); // x! for a fraction is gamma(x + 1)
});

test('powers on function names and logarithm bases, the way a textbook writes them', () => {
  near(one('sin^2(0.5)').value, Math.sin(0.5) ** 2);
  near(one('sin^2 0.5').value, Math.sin(0.5) ** 2, 1e-15);
  near(one('2sin^2(1)').value, 2 * Math.sin(1) ** 2);
  near(one('sinh^3(2)').value, Math.sinh(2) ** 3);
  near(one('ln^2(e)').value, 1);
  near(one('sin^2(x) + cos^2(x)').fn(1.234), 1, 1e-12, 'a graph');
  near(one('cos^-1(0.5)').value, Math.PI / 3, 1e-12); // an exponent of -1 on sin, cos, tan is the inverse function
  near(one('tan^(-1)(1)').value, Math.PI / 4, 1e-12);
  assert.match(one('sec^-1(2)').message, /1\/sec/);
  assert.match(one('sin^2').message, /needs something to work on/);
  near(one('log_2(8)').value, 3, 1e-12);
  near(one('log_10(1000)').value, 3, 1e-12);
  near(one('log_2 8').value, 3, 1e-12);
  near(M.evaluate([{ text: 'b = 3' }, { text: 'log_b(81)' }])[1].value, 4, 1e-12);
  assert.match(one('log_ab(2)').message, /can’t be a logarithm base/);
  near(one('atan2(1, -1)').value, (3 * Math.PI) / 4, 1e-12);
  near(one('d/dx sin^2(x)').fn(0.7), Math.sin(1.4), 1e-9, 'the derivative of sin² is sin 2x');
});

test('powers of functions and log bases round-trip through the editor LaTeX', () => {
  assert.equal(M.toLatex('sin^2(x)'), '\\sin^{2}\\left(x\\right)');
  assert.equal(M.toLatex('sin(x)^2'), '\\sin^{2}\\left(x\\right)');
  assert.equal(M.toLatex('log_2(8)'), '\\log_{2}\\left(8\\right)');
  assert.equal(M.toLatex('sin(x)^(-1)'), '\\sin\\left(x\\right)^{-1}', 'the reciprocal is not written sin^-1 (that means arcsin)');
  for (const text of ['sin^2(x)', 'ln^2(x)', 'sin(x)^(x+1)', 'sin(x)^cos(x)', 'log_2(8)', 'log(8, x+1)', 'sin(x)^(-1)', '2sin^2(x)cos(x)']) {
    const back = M.fromLatex(M.toLatex(text));
    near(one(back).fn ? one(back).fn(0.7) : one(back).value, one(text).fn ? one(text).fn(0.7) : one(text).value, 1e-12, `${text} → ${back}`);
  }
  assert.ok(M.typeset('sin^2(x)').includes('<msup>'), 'typeset as sin²(x)');
});

test('a log base that is an expression or a decimal: log_(x+1)(8), log_{a+1}16, log_2.5(8), and back through the editor', () => {
  near(M.evaluate([{ text: 'a = 3' }, { text: 'log_{a+1}(16)' }])[1].value, 2, 1e-12, 'braces, as the editor writes it');
  near(M.evaluate([{ text: 'a = 3' }, { text: 'log_(a+1)16' }])[1].value, 2, 1e-12, 'a bare argument');
  near(one('log_(x+1)(8)').fn(1), 3, 1e-12, 'a graph');
  near(one('log_2.5(8)').value, Math.log(8) / Math.log(2.5), 1e-12, 'base 2.5, not log₂(.5)·8');
  near(one('log_.5(8)').value, -3, 1e-12);
  near(one('log_(2)(log_(2)(16))').value, 2, 1e-12, 'nested');
  near(one('y = log_(x)(8) {x > 1}').fn(2), 3, 1e-12, 'with a restriction after it');
  assert.equal(M.fromLatex('\\log_{x+1}\\left(8\\right)'), 'log(8, x+1)');
  assert.equal(M.toLatex('log(8, x+1)'), '\\log_{x+1}\\left(8\\right)', 'any base is a subscript in the editor now');
  for (const text of ['log(8, 2.5)', 'log(8, x+1)', 'log(8, 1/2)', 'log(8, sqrt(2))', 'log(log(8, 2), 3)']) {
    const back = M.fromLatex(M.toLatex(text));
    near(one(back).fn ? one(back).fn(1.5) : one(back).value, one(text).fn ? one(text).fn(1.5) : one(text).value, 1e-12, `${text} → ${back}`);
  }
  assert.ok(M.typeset('log_(x+1)(8)').includes('<msub>'), 'typeset with the base as a subscript');
});

test('the degree sign: sin(30°) is 0.5 in radian and in degree mode', () => {
  near(one('30°').value, Math.PI / 6);
  near(one('sin(30°)').value, 0.5);
  near(one('cos(60 deg)').value, 0.5);
  near(one('180°/pi').value, 1);
  near(one('sin(x°)').fn(30), 0.5);
  near(M.evaluate([{ text: 'sin(30°)' }], { angle: 'deg' })[0].value, 0.5, 1e-12, 'degree mode: ° is 1, so 30° is 30 degrees');
  near(M.evaluate([{ text: '30°' }], { angle: 'deg' })[0].value, 30);
  assert.equal(M.toLatex('sin(30°)'), '\\sin\\left(30°\\right)');
  assert.equal(M.fromLatex('\\sin\\left(30°\\right)'), 'sin(30°)');
  assert.ok(M.typeset('30°').includes('°'));
});

test('editor LaTeX for binomials and floor / ceiling brackets', () => {
  const val = (latex) => M.evaluate([{ text: M.fromLatex(latex) }])[0].value;
  assert.equal(val('\\binom{5}{2}'), 10);
  assert.equal(val('\\dbinom{6}{3}'), 20);
  assert.equal(val('\\left\\lfloor 2.5\\right\\rfloor'), 2);
  assert.equal(val('\\lfloor -1.5\\rfloor'), -2);
  assert.equal(val('\\left\\lceil 2.1\\right\\rceil+1'), 4);
});

test('log2 / log10 glued bases, nthroot, and the words mod and choose between two numbers', () => {
  assert.equal(value('log10(1000)'), 3);
  assert.equal(value('log2(8)'), 3);
  assert.equal(value('log2 8'), 3);
  assert.equal(value('log 100'), 2);
  assert.equal(value('nthroot(3, 27)'), 3);
  assert.equal(value('nthroot(3, -8)'), -2);
  assert.ok(Number.isNaN(value('nthroot(2, -4)')) || value('nthroot(2, -4)') === null);
  assert.equal(M.evaluate([{ text: M.fromLatex('\\sqrt[5]{-32}') }])[0].value, -2);
  assert.equal(M.toLatex('nthroot(4, x+1)'), '\\sqrt[4]{x+1}');
  assert.ok(M.typeset('log2(8)').includes('<msub><mi mathvariant="normal">log</mi><mn>2</mn></msub>'), 'the base is a subscript in the typeset row');
  assert.equal(value('7 mod 3'), 1);
  assert.equal(value('-7 mod 3'), 2, 'the minus belongs to the 7');
  assert.equal(value('2-7 mod 3'), 1);
  assert.equal(value('(2+5) mod 4'), 3);
  assert.equal(value('7 mod 3 mod 2'), 1);
  assert.equal(value('mod(7, 3)'), 1);
  assert.equal(value('5 choose 2'), 10);
  assert.equal(value('10 choose 3 + 1'), 121);
  assert.equal(one('2 mod').kind, 'error');
});

test('every example in the calculator help evaluates without an error', () => {
  assert.ok(M.EXAMPLES.length >= 4);
  for (const [section, items] of M.EXAMPLES) {
    for (const [text] of items) {
      // the fitting examples come with a table of x_1, y_1 (the help panel adds sample data)
      const r = /_1\b/.test(text) ? M.evaluate([{ table: { cols: [{ name: 'x_1', cells: ['1', '2', '3', '4'] }, { name: 'y_1', cells: ['2', '3', '5', '9'] }] } }, { text }])[1] : one(text);
      assert.notEqual(r.kind, 'error', `${section}: ${text} → ${r.message}`);
    }
  }
});

test('two numbers in a row is a mistake, except an exponent then the argument; p% of x', () => {
  assert.match(one('1 000').message, /Two numbers in a row: write 1000/);
  assert.match(one('1.5.5').message, /Two decimal points/);
  near(one('sin^2 0.5').value, Math.sin(0.5) ** 2);
  assert.equal(one('2 x').kind, 'graph', 'a number and a name still multiply');
  assert.equal(value('50% of 80'), 40);
  assert.equal(value('12.5% of 200'), 25);
  assert.equal(one('5 of 3').kind, 'error', '"of" only follows a percent');
});

test('tables: a column formula works the column out; it may be unnamed; errors point at its header', () => {
  const T = (cols, more = []) => M.evaluate([{ table: { cols } }, ...more.map((text) => ({ text }))]);
  const [t] = T([{ name: 'x_1', cells: ['1', '2', '', '4'] }, { name: 'y_1', cells: ['99'], formula: 'a x_1^2' }], ['a = 2']);
  assert.equal(t.kind, 'points');
  assert.deepEqual(t.columns[1].values.map((v) => (Number.isNaN(v) ? 'gap' : v)), [2, 8, 'gap', 32], 'its own cells are ignored; a blank x is a gap');
  assert.equal(t.columns[1].formula, 'a x_1^2');
  const [, total] = T([{ name: 'x_1', cells: ['1', '2', '4'] }, { name: 'y_1', formula: 'a x_1^2' }], ['total(y_1)', 'a = 2']);
  assert.equal(total.value, 42, 'other rows use it');
  const unnamed = T([{ name: 'x_1', cells: ['1', '2'] }, { name: '', formula: '2x_1+1' }])[0];
  assert.deepEqual(unnamed.points, [[1, 3], [2, 5]]);
  const generated = T([{ name: 'n', formula: '[1...4]' }, { name: 'y_1', formula: 'n^2' }])[0];
  assert.deepEqual(generated.points.map((p) => p[1]), [1, 4, 9, 16], 'every column a formula: a table made from a range');
  const self = T([{ name: 'x_1', cells: ['1'] }, { name: 'y_1', formula: 'y_1 + 1' }])[0];
  assert.equal(self.kind, 'error');
  assert.equal(self.column, 1);
  assert.match(self.message, /^y_1: .*depends on itself/);
  const one = T([{ name: 'x_1', cells: ['1'] }, { name: 'y_1', formula: '5' }])[0];
  assert.match(one.message, /one value per line/);
  assert.equal(M.tableText({ cols: [{ name: 'x_1', cells: [] }, { name: '', formula: 'x_1^2' }] }), 'table x_1, x_1^2');
  assert.deepEqual(M.readTableHeader('y_2 = x_1^2'), { name: 'y_2', formula: 'x_1^2' });
  assert.deepEqual(M.readTableHeader('x_1^2'), { name: '', formula: 'x_1^2' });
  assert.deepEqual(M.readTableHeader('y_2'), { name: 'y_2', formula: '' });
  assert.deepEqual(M.readTableHeader('x_1 <= 3'), { name: '', formula: 'x_1 <= 3' }, 'not an =');
});

test('tables: columns are lists, the first column is plotted against the others, errors name the cell', () => {
  const T = (cols) => ({ text: 'table', table: { cols } });
  const [t, m, s] = M.evaluate([T([{ name: 'x_1', cells: ['1', '2', '3'] }, { name: 'y_1', cells: ['2', '4', '7'] }, { name: 'y_2', cells: ['1'] }]), { text: 'mean(y_1)' }, { text: 'slope(x_1, y_1)' }]);
  assert.equal(t.kind, 'points');
  assert.deepEqual(t.points.slice(0, 3), [[1, 2], [2, 4], [3, 7]]);
  assert.equal(t.points.length, 6, 'y_2 is plotted against x_1 as well (blank cells are gaps)');
  assert.ok(Number.isNaN(t.columns[2].values[1]), 'a blank cell is an undefined value');
  near(m.value, 13 / 3);
  near(s.value, 2.5);
  assert.equal(M.evaluate([T([{ name: 'a_1', cells: ['5', '', '', ''] }])])[0].kind, 'table', 'one column: a list, nothing to plot');
  assert.deepEqual(M.evaluate([T([{ name: 'a_1', cells: ['5', '', ''] }])])[0].columns[0].values, [5], 'blank lines at the end are ignored');
  const bad = M.evaluate([T([{ name: 'x_1', cells: ['1', '2+'] }])])[0];
  assert.equal(bad.kind, 'error');
  assert.equal(bad.cell, 1);
  assert.match(bad.message, /x_1, line 2/);
  assert.match(M.evaluate([T([{ name: 'x', cells: ['1'] }])])[0].message, /graph variable/);
  assert.match(M.evaluate([T([{ name: 'sin', cells: ['1'] }])])[0].message, /built-in/);
  assert.match(M.evaluate([T([{ name: 'x_1', cells: [] }, { name: 'x_1', cells: [] }])])[0].message, /Two columns/);
  const undef = M.evaluate([T([{ name: 'x_1', cells: ['k'] }])])[0];
  assert.deepEqual(undef.missing, ['k'], 'a name used in a cell offers a slider');
  assert.equal(M.tableText({ cols: [{ name: 'x_1' }, { name: 'y_1' }] }), 'table x_1, y_1');
});

const fitTable = (xs, ys, more = []) => M.evaluate([{ table: { cols: [{ name: 'x_1', cells: xs.map(String) }, { name: 'y_1', cells: ys.map(String) }] } }, ...more.map((text) => ({ text })) ]);
const fitParams = (r) => Object.fromEntries(r.regression.params.map((p) => [p.name, p.value]));

test('regression: a line fits exactly by least squares, draws, and its values are usable in other rows', () => {
  const [, fit, twice] = fitTable([1, 2, 3, 4, 5], [2.1, 3.9, 6.2, 7.8, 10.1], ['y_1 ~ m x_1 + b', '2m']);
  assert.equal(fit.kind, 'graph');
  const { m, b } = fitParams(fit);
  near(m, 1.99, 1e-12);
  near(b, 0.05, 1e-12);
  near(fit.regression.r2, 1 - 0.107 / 39.708, 1e-9); // residual and total sums of squares worked by hand
  // standard errors by hand: s² = 0.107 / 3, Sxx = 10, x̄ = 3 → se(m) = √(s²/Sxx), se(b) = √(s² (1/5 + x̄²/Sxx))
  near(fit.regression.params[0].se, Math.sqrt(0.107 / 3 / 10), 1e-6);
  near(fit.regression.params[1].se, Math.sqrt((0.107 / 3) * (0.2 + 0.9)), 1e-6);
  assert.equal(fit.regression.linear, true);
  assert.equal(fit.regression.points, 5);
  near(fit.fn(10), 19.95, 1e-12);
  near(twice.value, 3.98, 1e-12);
});

test('regression: models linear in their unknowns are exact; others use Levenberg–Marquardt', () => {
  const xs = [-2, -1, 0, 1, 2, 3];
  const quad = fitParams(fitTable(xs, xs.map((x) => 2 * x * x - 3 * x + 1), ['y_1 ~ a x_1^2 + b x_1 + c'])[1]);
  near(quad.a, 2, 1e-12);
  near(quad.b, -3, 1e-12);
  near(quad.c, 1, 1e-12);
  const ex = [0, 1, 2, 3, 4, 5];
  const exp = fitTable(ex, ex.map((x) => 3 * Math.exp(0.5 * x)), ['y_1 ~ a e^(k x_1)'])[1];
  near(fitParams(exp).a, 3, 1e-6);
  near(fitParams(exp).k, 0.5, 1e-6);
  assert.equal(exp.regression.linear, false);
  near(exp.regression.r2, 1, 1e-9);
  const pw = fitParams(fitTable([1, 2, 3, 4], [1, 4, 9, 16], ['y_1 ~ a x_1^k'])[1]);
  near(pw.a, 1, 1e-6);
  near(pw.k, 2, 1e-6);
  // vertex form: tiny round-off in an exact fit shows as 0
  const vf = fitParams(fitTable([1, 2, 3, 4], [1, 4, 9, 16], ['y_1 ~ a(x_1 - h)^2 + k'])[1]);
  near(vf.a, 1, 1e-6);
  assert.ok(Math.abs(vf.h) < 1e-6 && Math.abs(vf.k) < 1e-6);
});

test('regression: blank cells are skipped, a transformed left side fits without a curve, the editor’s mx_1 is m·x_1', () => {
  const gap = fitParams(fitTable([1, 2, 3, 4, 5], [2.1, 3.9, '', 7.8, 10.1], ['y_1 ~ m x_1 + b'])[1]);
  near(gap.m, 1.99, 1e-12);
  near(gap.b, 0.005, 1e-9);
  const log = fitTable([1, 2, 3], [Math.E, Math.E ** 2, Math.E ** 3], ['ln(y_1) ~ k x_1 + c'])[1];
  assert.equal(log.kind, 'regression', 'ln(y) on the left: the fitted values, nothing to draw');
  near(fitParams(log).k, 1, 1e-12);
  const glued = fitParams(fitTable([1, 2, 3], [3, 5, 7], ['y_1~ mx_1+b'])[1]); // what fromLatex gives for y_{1}\sim mx_{1}+b
  near(glued.m, 2, 1e-12);
  near(glued.b, 1, 1e-12);
  assert.equal(M.fromLatex('y_{1}\\sim mx_{1}+b'), 'y_1~ mx_1+b');
  assert.equal(M.toLatex('y_1 ~ m x_1 + b'), 'y_{1}\\sim mx_{1}+b');
  assert.match(M.typeset('y_1 ~ m x_1 + b'), /<mo>∼<\/mo>/);
});

test('regression: periodic models get their frequency from the data and come out in plain form', () => {
  const r = (n, step) => Array.from({ length: n }, (_, i) => i * step);
  const check = (xs, f, model, want, opts) => {
    const ys = xs.map((x) => +f(x).toFixed(6));
    const res = M.evaluate([{ table: { cols: [{ name: 'x_1', cells: xs.map(String) }, { name: 'y_1', cells: ys.map(String) }] } }, { text: model }], opts)[1];
    assert.notEqual(res.kind, 'error', `${model}: ${res.message}`);
    const got = fitParams(res);
    for (const [k, v] of Object.entries(want)) near(got[k], v, 1e-4, `${model}: ${k} = ${got[k]}`);
    assert.ok(res.regression.r2 > 0.99999, `${model}: R² ${res.regression.r2}`);
  };
  // these failed before the periodogram start (R² 0.05 and 0.01): b = 4 and b = 0.02 are far from the plain starts
  check(r(40, 0.25), (x) => 3 * Math.sin(4 * x + 0.5) + 1, 'y_1 ~ a sin(b x_1 + c) + d', { a: 3, b: 4, c: 0.5, d: 1 });
  check(r(30, 10), (x) => 10 * Math.cos(0.02 * x) + 50, 'y_1 ~ a cos(b x_1) + d', { a: 10, b: 0.02, d: 50 });
  // fitted fine before but as a = −2.5, b = −0.5, c = 49.27: the same curve, tidied to plain values
  check(r(24, 1), (x) => 2.5 * Math.sin(0.5 * x + 1) + 4, 'y_1 ~ a sin(b x_1 + c) + d', { a: 2.5, b: 0.5, c: 1, d: 4 });
  check(r(12, 1).map((x) => x + 1), (x) => 15 + 10 * Math.sin((Math.PI / 6) * (x - 4)), 'y_1 ~ a sin(b (x_1 - c)) + d', { a: 10, b: Math.PI / 6, c: 4, d: 15 });
  // a period instead of a frequency, degrees, two frequencies, a squared cosine (turns twice as fast as b)
  check(r(30, 0.5), (x) => 2 * Math.cos((2 * Math.PI * (x - 1.1)) / 3.7) + 0.5, 'y_1 ~ a cos(2 pi (x_1 - c) / p) + d', { a: 2, c: 1.1, p: 3.7, d: 0.5 });
  check(r(36, 10), (x) => 4 * Math.sin(((3 * x + 20) * Math.PI) / 180) + 1, 'y_1 ~ a sin(b x_1 + c) + d', { a: 4, b: 3, c: 20, d: 1 }, { angle: 'deg' });
  check(r(80, 0.1), (x) => 2 * Math.sin(3 * x) + 0.5 * Math.sin(11 * x), 'y_1 ~ a sin(b x_1) + c sin(d x_1)', { a: 2, b: 3, c: 0.5, d: 11 });
  check(r(25, 1), (x) => 3 * Math.cos(0.8 * x) ** 2, 'y_1 ~ a cos(b x_1)^2', { a: 3, b: 0.8 });
});

test('statistics: quartile, quantile, histogram and box plot rows', () => {
  const one = (t, more = []) => M.evaluate([{ text: t }, ...more.map((text) => ({ text }))])[0];
  // quartiles by the median of each half (TI method), worked by hand
  assert.deepEqual([0, 1, 2, 3, 4].map((k) => one(`quartile([3, 1, 4, 1, 5, 9, 2, 6], ${k})`).value), [1, 1.5, 3.5, 5.5, 9]);
  assert.deepEqual([1, 3].map((k) => one(`quartile([1, 2, 3, 4, 5, 6, 7], ${k})`).value), [2, 6], 'odd count: the median is left out of both halves');
  assert.equal(one('quantile([10, 20, 30], 0.9)').value, 28);
  assert.equal(one('quantile([4, 1, 3, 2], 0.5)').value, 2.5);
  assert.match(one('quartile([1, 2], 5)').message, /k is 0/);
  assert.match(one('quantile([1, 2], 2)').message, /between 0 and 1/);

  const h = one('histogram([62, 71, 74, 78, 81, 83, 85, 88, 90, 94], 10)');
  assert.equal(h.kind, 'histogram');
  assert.deepEqual(h.bins, [[60, 1], [70, 3], [80, 4], [90, 2]]);
  assert.deepEqual(one('histogram([0.1, 0.2, 0.3, 0.3, 0.4], 0.1)').bins, [[0.1, 1], [0.2, 1], [0.3, 2], [0.4, 1]], '0.3 / 0.1 lands in its own bar, edges are round');
  assert.equal(one('histogram([1...25])').width, 5, 'a round width for about √n bars');
  assert.deepEqual(one('histogram(L, 1)', ['L = [1, 0/0, 3]']).bins.map((b) => b[1]), [1, 0, 1], 'blank (NaN) values are left out');
  assert.match(one('histogram([1, 1000000], 0.001)').message, /wider bar/);
  assert.match(one('2 histogram([1, 2])').message, /row of its own/);

  const b = one('boxplot([62, 71, 74, 78, 81, 83, 85, 88, 90, 120])');
  assert.equal(b.kind, 'boxplot');
  assert.deepEqual(b.stats, { min: 62, q1: 74, median: 82, q3: 88, max: 120 });
  assert.deepEqual(b.whiskers, [62, 90], 'whiskers stop at the last value within 1.5 IQR (88 + 21 = 109)');
  assert.deepEqual(b.outliers, [120]);
  assert.deepEqual([b.y, b.h], [1, 1]);
  const placed = one('boxplot([1, 2, 3], 3, 0.5)');
  assert.deepEqual([placed.y, placed.h], [3, 0.5]);
  assert.match(one('boxplot([1, 2], 1, 0)').message, /height is positive/);
});

test('regression: residualText turns a fit row into data − model', () => {
  assert.equal(M.residualText('y_1 ~ m x_1 + b'), 'y_1 - (m x_1 + b)');
  assert.equal(M.residualText('y_1~ mx_1+b'), 'y_1 - (mx_1+b)', 'as the editor writes it');
  assert.equal(M.residualText('ln(y_1) ~ k x_1 + c'), '(ln(y_1)) - (k x_1 + c)');
  assert.equal(M.residualText('y_1 ∼ a'), 'y_1 - a');
  assert.equal(M.residualText('y_1 = 2'), null);
  assert.equal(M.residualText('y_1 ~ ~ x'), null);
  const [, , e] = fitTable([1, 2, 3, 4, 5], [2.1, 3.9, 6.2, 7.8, 10.1], ['y_1 ~ m x_1 + b', `e_1 = ${M.residualText('y_1 ~ m x_1 + b')}`]);
  [0.06, -0.13, 0.18, -0.21, 0.1].forEach((v, k) => near(e.value[k], v, 1e-12));
});

test('regression: clear messages for what can’t be fitted', () => {
  assert.match(one('y_1 ~ m x_1 + b').message, /“y_1” isn’t defined: make a table/);
  assert.match(fitTable([1, 2], [1, 2], ['y_1 ~ x_1'])[1].message, /Nothing to fit/);
  assert.match(fitTable([1], [1], ['y_1 ~ m x_1 + b'])[1].message, /needs at least 2 data points/);
  const two = fitTable([1, 2, 3], [1, 2, 3], ['y_1 ~ m x_1', 'y_1 ~ m x_1 + b']);
  assert.match(two[1].message, /“m” is fitted or defined in more than one row/);
  assert.match(fitTable([1, 2, 3], [1, 2, 3], ['y_1 ~ m x_1 {x > 0}'])[1].message, /put a list in it/, 'a { } on a fit picks data points (1.37.0); x alone picks nothing');
  assert.match(one('~ m').message, /Nothing before “~”/);
  assert.match(one('a ~ b ~ c').message, /Only one “~”/);
  const fixed = fitTable([1, 2, 3], [3, 5, 7], ['m = 2', 'y_1 ~ m x_1 + b']);
  assert.deepEqual(fixed[2].regression.params.map((p) => p.name), ['b'], 'a defined name is a constant, not an unknown');
  near(fitParams(fixed[2]).b, 1, 1e-12);
});

test('random() and randint(): numbers that stay put until the row is given a new seed', () => {
  const ev = (rows) => M.evaluate(rows).map((r) => (r.kind === 'error' ? `error: ${r.message}` : r.value));
  const [a, b, c] = ev([{ id: 'r1', text: 'random()' }, { id: 'r2', text: 'random()' }, { id: 'r3', text: 'random() + random()' }]);
  assert.ok(a >= 0 && a < 1 && b >= 0 && b < 1);
  assert.notEqual(a, b, 'two rows, two numbers');
  assert.deepEqual(ev([{ id: 'r1', text: 'random()' }]), [a], 'the same row (id) gives the same number on every evaluation');
  const [x, y] = ev([{ id: 'r3', text: 'random()' }, { id: 'r3', text: 'random()', seed: 7 }]);
  assert.notEqual(x, y, 'a seed on the row gives other numbers');
  assert.deepEqual(ev([{ id: 'r3', text: 'random()', seed: 7 }]), [y], 'and the same ones again');
  assert.ok(c > 0 && c < 2 && c !== 2 * ev([{ id: 'r3', text: 'random()' }])[0], 'two calls in one row are two numbers');
  const [d1, dice] = ev([{ text: 'randint(1, 6)' }, { text: 'randint(1, 6, 600)' }]);
  assert.ok(Number.isInteger(d1) && d1 >= 1 && d1 <= 6);
  assert.equal(dice.length, 600);
  assert.ok(dice.every((v) => Number.isInteger(v) && v >= 1 && v <= 6));
  for (let k = 1; k <= 6; k++) assert.ok(dice.filter((v) => v === k).length > 60, `each face turns up (${k})`);
  const [, m, sd] = ev([{ text: 'L = random(5000)' }, { text: 'mean(L)' }, { text: 'stdev(L)' }]);
  near(m, 0.5, 0.02, 'uniform: mean ½');
  near(sd, Math.sqrt(1 / 12), 0.01, 'and stdev √(1/12)');
  assert.deepEqual(ev([{ text: 'd = randint(1, 6) + randint(1, 6)' }, { text: 'd - d' }]).slice(1), [0], 'a defined variable keeps its value');
  assert.equal(M.evaluate([{ text: 'y = x + random()' }])[0].kind, 'graph');
  assert.match(ev([{ text: 'random(0)' }])[0], /isn’t a count/);
  assert.match(ev([{ text: 'random(1, 2)' }])[0], /random\(n\) is a list/);
  assert.match(ev([{ text: 'randint(1.5, 1.7)' }])[0], /whole number between/);
  assert.match(ev([{ text: 'random(20000)' }])[0], /too long/);
  assert.equal(M.fromLatex(M.toLatex('randint(1, 6)')), 'randint(1,6)');
});

test('a fit over part of the data: { } after a regression picks the data points', () => {
  const T = { text: 'table', table: { cols: [{ name: 'x_1', cells: ['1', '2', '3', '4', '5', '6'] }, { name: 'y_1', cells: ['2', '4', '6', '8', '20', '30'] }] } };
  const fit = (t) => M.evaluate([T, { text: t }])[1];
  const all = fit('y_1 ~ m x_1 + b');
  assert.equal(all.regression.points, 6);
  assert.equal(all.regression.of, null, 'no { }: nothing to say');
  const part = fit('y_1 ~ m x_1 + b {x_1 < 5}');
  near(part.regression.params[0].value, 2, 1e-12);
  near(part.regression.params[1].value, 0, 1e-12);
  assert.deepEqual([part.regression.points, part.regression.of], [4, 6]);
  near(part.regression.r2, 1, 1e-12, 'r² over the points used');
  assert.equal(fit('y_1 ~ m x_1 + b {2 <= x_1 <= 4}').regression.points, 3, 'a chain');
  assert.equal(fit('y_1 ~ m x_1 + b {y_1 < 10}').regression.points, 4, 'any list of the data');
  const curved = fit('y_1 ~ a e^(k x_1) {x_1 > 2}');
  assert.equal(curved.regression.points, 4, 'non-linear models too');
  assert.notEqual(curved.regression.params[1].value, fit('y_1 ~ a e^(k x_1)').regression.params[1].value);
  assert.match(fit('y_1 ~ m x_1 + b {m < 3}').message, /can’t use what is being fitted/);
  assert.match(fit('y_1 ~ m x_1 + b {x < 3}').message, /put a list in it/);
  assert.match(fit('y_1 ~ m x_1 + b {x_1 < 2}').message, /the \{ \} leaves 1/);
  // the restriction is part of the cache key: changing it refits
  assert.notEqual(fit('y_1 ~ m x_1 + b {x_1 < 6}').regression.params[0].value, part.regression.params[0].value);
});


test('textbook readings: sin 2x is sin(2x), cos 60° is cos(60°), sin x cos x is a product (1.38.0)', () => {
  const at = (t, x) => {
    const r = one(t);
    return r.fn ? r.fn(x) : r.value;
  };
  const x = 0.3;
  near(at('sin 2x', x), Math.sin(2 * x), 1e-12, 'was sin(2)·x');
  near(at('sin 2pi x', x), Math.sin(2 * Math.PI * x), 1e-12);
  near(at('ln 3x', x), Math.log(3 * x), 1e-12);
  near(at('2 sin 3x + 1', x), 2 * Math.sin(3 * x) + 1, 1e-12);
  near(at('sin^2 2x', x), Math.sin(2 * x) ** 2, 1e-12);
  near(at('log_2 8x', 1), 3, 1e-12);
  near(at('sin x cos x', x), Math.sin(x) * Math.cos(x), 1e-12, 'stops at another function');
  near(at('cos 2x sin x', x), Math.cos(2 * x) * Math.sin(x), 1e-12);
  near(at('sin x/2', x), Math.sin(x) / 2, 1e-12, 'stops at an operator');
  near(at('sin(2)x', x), Math.sin(2) * x, 1e-12, 'brackets say where it ends');
  near(at('sqrt 2 x', x), Math.SQRT2 * x, 1e-12, 'not for √: √2 x is √2·x');
  near(M.evaluate([{ text: 'f(x) = x^2' }, { text: 'sin 2 f(x)' }])[1].fn(x), Math.sin(2) * x * x, 1e-12, 'stops before a call');
  near(at('cos 60°', 0), 0.5, 1e-12, 'was cos(60)·°');
  near(at('sin 30° cos 60°', 0), 0.25, 1e-12);
  near(at('cos 60 deg', 0), 0.5, 1e-12);
  near(M.fromLatex('\\sin2x') === 'sin2x' ? at('sin2x', x) : NaN, Math.sin(2 * x), 1e-12, 'what the editor gives for \\sin 2x');
});

test('numbers as people type them: 2E3, 10⁻², x², ½, 1¾; round halves away from zero (1.38.0)', () => {
  near(one('2E3').value, 2000);
  near(one('1.5E-3').value, 0.0015);
  near(one('10⁻²').value, 0.01);
  near(one('2¹⁰').value, 1024);
  near(one('x²+1').fn(3), 10);
  near(one('½').value, 0.5);
  near(one('1¾').value, 1.75, 1e-12, 'a mixed number, not 1·¾');
  near(one('¾x').fn(4), 3);
  assert.equal(one('round(-2.5)').value, -3);
  assert.equal(one('round(2.5)').value, 3);
  assert.equal(one('round(-2.4)').value, -2);
  near(one('round(-1.235, 2)').value, -1.24, 1e-12);
});

test('the editor gets \\pi x, not \\pix: rows with π before a letter open with their content (1.38.0)', () => {
  assert.equal(M.toLatex('2 pi r', ['2 pi r', 'r = 1']), '2\\pi r');
  assert.equal(M.toLatex('sin(2 pi x)'), '\\sin\\left(2\\pi x\\right)');
  assert.equal(M.toLatex('theta x'), '\\theta x');
  assert.equal(M.toLatex('2 pi theta'), '2\\pi\\theta');
  for (const t of ['2 pi r', 'sin(2 pi x)', 'pi r^2', '2 tau x']) {
    const back = M.fromLatex(M.toLatex(t, [t, 'r = 2']));
    const a = M.evaluate([{ text: 'r = 2' }, { text: t }])[1];
    const b = M.evaluate([{ text: 'r = 2' }, { text: back }])[1];
    near(a.fn ? a.fn(0.3) : a.value, b.fn ? b.fn(0.3) : b.value, 1e-12, `${t} → ${back}`);
  }
});

test('piecewise: {x < 0: -x, x} takes the first part whose condition holds, else the last (1.51.0)', () => {
  const abs = rowOf('y = {x < 0: -x, x}');
  assert.equal(abs.kind, 'graph');
  assert.deepEqual([-2, 0, 3].map(abs.fn), [2, 0, 3]);
  // two conditions, no default: undefined elsewhere
  const two = rowOf('y = {x < 0: -x, 0 <= x <= 1: x^2}');
  assert.deepEqual([-1, 0.5, 1].map(two.fn), [1, 0.25, 1]);
  assert.ok(Number.isNaN(two.fn(2)));
  // = and != allow for rounding, like a restriction
  const pick = rowOf('y = {x = 0.3: 5, x != 1: 2, 7}');
  assert.deepEqual([0.1 + 0.2, 0, 1].map(pick.fn), [5, 2, 7]);
  // a condition with no ": value" is 1 where it holds; after an operator a trailing { } is a value, not a restriction
  assert.deepEqual([-1, 1].map(rowOf('y = {x > 0}').fn).map(String), ['NaN', '1']);
  assert.deepEqual([-1, 1].map(rowOf('y = 2 + {x > 0: 1, 0}').fn), [2, 3]);
  assert.deepEqual([-1, 1].map(rowOf('y = 3{x > 0: 1, -1}').fn), [-3, 3]);
  // a value with sliders, functions and other rows
  near(rowOf('y = f(x)', ['a = 2', 'f(x) = {x < a: x^2, a x}']).fn(3), 6);
  assert.equal(rowOf('b = {a > 1: 10, 20}', ['a = 2']).value, 10);
  // still a restriction after a value, and both together
  assert.ok(Number.isNaN(rowOf('y = x {x > 0}').fn(-1)));
  const both = rowOf('y = {x < 0: -x, x} {x > -2}');
  assert.deepEqual([-1, 1].map(both.fn), [1, 1]);
  assert.ok(Number.isNaN(both.fn(-3)));
  // in an equation, and its derivative piece by piece
  const ring = rowOf('x^2 + y^2 = {x > 0: 1, 4}');
  assert.equal(ring.kind, 'implicit');
  near(rowOf("y = d/dx {x < 0: -x^2, x^2}").fn(-1), 2);
  near(rowOf("y = g'(x)", ['g(x) = {x < 1: x^3, 2x}']).fn(3), 2);
});

test('piecewise mistakes say what is wrong, and the editor round trip keeps it', () => {
  assert.match(rowOf('y = {x: 1}').message, /Before “:” put a condition/);
  assert.match(rowOf('y = {x < 0: 1, 2, 3}').message, /Only the last part/);
  assert.match(rowOf('y = {0 < x < 1 < 2: 1}').message, /at most two/);
  assert.match(rowOf('y = {x < 0: 1').message, /closing }/);
  const text = 'y = {x < 0: -x, 0 <= x <= 1: x^2, 1}';
  const latex = M.toLatex(text);
  assert.equal(latex, 'y=\\left\\{x<0:-x,0\\le x\\le 1:x^{2},1\\right\\}');
  const back = M.fromLatex(latex);
  const a = rowOf(text);
  const b = rowOf(back);
  for (const x of [-2, 0.5, 3]) near(a.fn(x), b.fn(x));
  assert.match(M.typeset(text), /<mo>\{<\/mo>.*<mo>:<\/mo>.*<mo>≤<\/mo>.*<mo>\}<\/mo>/);
});

test('probability distributions with the TI-84 names: normal, binomial, Poisson, geometric, t (1.52.0)', () => {
  // reference values from R (pnorm, qnorm, dbinom, pbinom, ppois, pt, qt) or exact sums; 1e-10 relative
  const close = (text, want) => {
    const got = value(text);
    assert.ok(Math.abs(got - want) <= 1e-10 * Math.abs(want), `${text} = ${got}, want ${want}`); // relative, also for tiny tails
  };
  close('erf(1)', 0.8427007929497149);
  close('erf(-0.5)', -0.5204998778130465);
  close('normalpdf(0)', 0.3989422804014327);
  close('normalpdf(1, 0, 2)', 0.17603266338214976);
  close('normalcdf(-1.96, 1.96)', 0.9500042097035591);
  close('normalcdf(60, 80, 70, 10)', 0.6826894921370859);
  assert.equal(value('normalcdf(-inf, 0)'), 0.5);
  assert.equal(value('normalcdf(-inf, inf)'), 1);
  close('normalcdf(5, inf)', 2.866515718791939e-7); // the right tail from the left one, not 1 − 0.9999997
  close('normalcdf(-inf, -8)', 6.22096057427178e-16);
  close('invNorm(0.975)', 1.959963984540054);
  close('invNorm(1e-10)', -6.361340902404056);
  close('invNorm(0.9, 100, 15)', 119.22327348316901);
  close('invnorm(0.975)', 1.959963984540054);
  close('binompdf(10, 0.5, 5)', 0.24609375);
  close('binomcdf(10, 0.5, 5)', 0.623046875);
  close('binompdf(20, 0.3, 0)', 0.0007979226629761189);
  close('binomcdf(100, 0.1, 10)', 0.5831555122719784);
  assert.equal(value('binompdf(10, 0.5, 2.5)'), 0);
  assert.equal(value('binomcdf(10, 0.5, -1)'), 0);
  assert.equal(value('binomcdf(10, 0.5, 10)'), 1);
  close('poissonpdf(3, 2)', 0.22404180765538775);
  close('poissoncdf(3, 2)', 0.42319008112684353);
  close('poissoncdf(10, 25)', 0.9999823197275836);
  close('geometpdf(0.2, 3)', 0.128);
  close('geometcdf(0.2, 3)', 0.488);
  close('tpdf(0, 1)', 0.3183098861837907);
  close('tcdf(-2, 2, 10)', 0.9266119652292509);
  close('tcdf(-inf, 1.812461123, 10)', 0.95);
  close('invT(0.975, 10)', 2.2281388519649385);
  close('invT(0.05, 3)', -2.3533634348018264);
  close('invT(0.999, 1)', 318.3088389855);
  // a list in any argument gives a list; a graph row uses x
  assert.equal(value('binompdf(4, 0.5, [0...4])').length, 5);
  near(value('total(binompdf(4, 0.5, [0...4]))'), 1, 1e-12);
  const bell = rowOf('y = normalpdf(x, 1, 2)');
  assert.equal(bell.kind, 'graph');
  near(bell.fn(1), 0.19947114020071635, 1e-12);
});

test('distributions stay accurate for big n, μ and degrees of freedom, and say which argument is wrong', () => {
  // the central binomial probability: √(2/(πn))·(1 − 1/(4n)); P(X ≤ n/2) = ½ + ½ P(X = n/2)
  const central = value('binompdf(10000000, 0.5, 5000000)');
  near(central, Math.sqrt(2 / (Math.PI * 1e7)) * (1 - 1 / 4e7), 1e-9);
  near(value('binomcdf(10000000, 0.5, 5000000)'), 0.5 + central / 2, 1e-11);
  // Poisson by the incomplete gamma: no sum over k terms, so a huge k is fine
  near(value('poissoncdf(1000, 1000)'), 0.5084093671647247, 1e-10);
  assert.equal(value('poissoncdf(5, 1e100)'), 1);
  // t with very many degrees of freedom tends to the normal
  near(value('tcdf(-1.96, 1.96, 1e15)'), value('normalcdf(-1.96, 1.96)'), 1e-12);
  near(value('invT(0.975, 1e9)'), 1.959963984540054, 1e-8);
  near(value('tpdf(1, 1e20)'), value('normalpdf(1)'), 1e-12);
  // continuous across the switch to the large-v formula at v = 2e5
  near(value('tcdf(-inf, 1.96, 199999)'), value('tcdf(-inf, 1.96, 200001)'), 1e-11);
  const err = (text) => rowOf(text).message;
  assert.match(err('normalpdf(0, 0, 0)'), /normalpdf: σ .* more than 0/);
  assert.match(err('binompdf(10, 1.5, 2)'), /binompdf: p must be from 0 to 1/);
  assert.match(err('binompdf(2.5, 0.5, 1)'), /n must be a whole number/);
  assert.match(err('invNorm(1)'), /between 0 and 1/);
  assert.match(err('tcdf(0, 1, 0)'), /degrees of freedom/);
  assert.match(err('tpdf(0, inf)'), /degrees of freedom/);
  assert.match(err('poissonpdf(0, 1)'), /μ \(the mean\)/);
  assert.match(err('binompdf(10, 0.5)'), /takes 3 arguments/);
  // the editor round trip keeps the names
  assert.equal(M.fromLatex(M.toLatex('invNorm(0.975, 100, 15)')), 'invNorm(0.975,100,15)');
});

test('χ² and F distributions (chisqpdf, chisqcdf, Fpdf, Fcdf) and far right tails of t (1.53.0)', () => {
  const close = (text, want, tol = 1e-10) => {
    const got = value(text);
    assert.ok(Math.abs(got - want) <= tol * Math.abs(want), `${text} = ${got}, want ${want}`);
  };
  // the 95% points from R (qchisq, qf) come back as 0.95
  close('chisqcdf(0, 3.841458820694124, 1)', 0.95, 1e-12);
  close('chisqcdf(0, 11.070497693516351, 5)', 0.95, 1e-12);
  close('chisqcdf(0, 18.307038053275146, 10)', 0.95, 1e-12);
  close('Fcdf(0, 4.102821015130399, 2, 10)', 0.95, 1e-12);
  close('Fcdf(0, 2.7108898372096917, 5, 20)', 0.95, 1e-12);
  close('fcdf(0, 1, 4, 4)', 0.5, 1e-12); // F(d, d) has median 1
  close('chisqpdf(2, 3)', 0.2075537487102974); // √2 e^−1 / (2^1.5 Γ(1.5))
  assert.equal(value('chisqpdf(0, 2)'), 0.5);
  assert.equal(value('chisqpdf(-1, 3)'), 0);
  assert.equal(value('Fpdf(0, 2, 7)'), 1);
  assert.equal(value('chisqcdf(-inf, inf, 4)'), 1);
  // the far right tails keep their digits (subtracted as upper tails): χ²₄ beyond 50 is e^−25 (1 + 25)
  close('chisqcdf(50, inf, 4)', Math.exp(-25) * 26, 1e-12);
  // t beyond 50 with 10 df, from the right side by symmetry (it used to be 1 − 0.99999999999988)
  close('tcdf(50, inf, 10)', 1.2371551646513337e-13, 1e-9);
  close('tcdf(-inf, -50, 10)', 1.2371551646513337e-13, 1e-9);
  // the density integrates to the CDF (Simpson, 20000 steps)
  const simpson = (f, a, b, n = 20000) => {
    const h = (b - a) / n;
    let s = f(a) + f(b);
    for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
    return (s * h) / 3;
  };
  near(simpson((x) => value(`chisqpdf(${x}, 6)`), 0, 7), value('chisqcdf(0, 7, 6)'), 1e-12);
  near(simpson((x) => value(`Fpdf(${x}, 3, 12)`), 30, 200, 200000), value('Fcdf(30, 200, 3, 12)'), 1e-9);
  assert.match(rowOf('chisqpdf(1, -1)').message, /chisqpdf: the degrees of freedom/);
  assert.match(rowOf('Fcdf(0, 1, 2, 0)').message, /Fcdf: the degrees of freedom/);
  // the shaded area under a bell curve is an inequality row with a restriction
  assert.equal(rowOf('y <= normalpdf(x) {y >= 0, -1 <= x <= 1}').kind, 'implicit');
});

test('inverse distributions: invChisq, invF, invBinom, invPoisson (1.55.0)', () => {
  const close = (text, want, tol = 1e-12) => {
    const got = value(text);
    assert.ok(Math.abs(got - want) <= tol * Math.abs(want), `${text} = ${got}, want ${want}`);
  };
  // R's qchisq and qf
  close('invChisq(0.95, 1)', 3.841458820694124);
  close('invChisq(0.95, 10)', 18.307038053275146);
  close('invChisq(0.05, 10)', 3.940299136119064);
  close('invF(0.95, 2, 10)', 4.102821015130399);
  close('invF(0.95, 5, 20)', 2.7108898372096917);
  close('invf(0.5, 4, 4)', 1); // F(d, d) has median 1
  // closed forms: χ²₂ has P = 1 − e^(−x/2); F(1, 1) has P = (2/π) atan √x; χ²₁ near 0 has P ≈ √(2x/π)
  close('invChisq(0.99, 2)', -2 * Math.log(0.01));
  close('invChisq(1 - 1e-12, 2)', -2 * Math.log(1e-12), 1e-4); // the area is typed as 0.999999999999, so only a few digits are given
  close('invF(0.999, 1, 1)', Math.tan(0.999 * Math.PI / 2) ** 2, 1e-9);
  close('invchisq(1e-10, 1)', (Math.PI / 2) * 1e-20, 1e-9);
  // round trips through the area, for small and huge degrees of freedom and both far tails
  for (const k of [0.1, 1, 3, 30, 1e4, 1e6]) {
    for (const p of [1e-9, 0.01, 0.5, 0.9, 0.999999]) {
      const x = value(`invChisq(${p}, ${k})`);
      const back = p > 0.5 ? value(`chisqcdf(${x}, inf, ${k})`) : value(`chisqcdf(0, ${x}, ${k})`);
      near(back, p > 0.5 ? 1 - p : p, 1e-11);
      assert.ok(Math.abs(back - (p > 0.5 ? 1 - p : p)) <= 1e-10 * (p > 0.5 ? 1 - p : p), `χ² ${k} ${p}: ${back}`);
    }
  }
  for (const [d1, d2] of [[0.5, 3], [1, 1], [3, 30], [100, 4], [1e4, 1e5]]) {
    for (const p of [1e-9, 0.05, 0.5, 0.95, 1 - 1e-6]) {
      const x = value(`invF(${p}, ${d1}, ${d2})`);
      const back = p > 0.5 ? value(`Fcdf(${x}, inf, ${d1}, ${d2})`) : value(`Fcdf(0, ${x}, ${d1}, ${d2})`);
      assert.ok(Math.abs(back - (p > 0.5 ? 1 - p : p)) <= 1e-10 * (p > 0.5 ? 1 - p : p), `F ${d1} ${d2} ${p}: ${back}`);
    }
  }
  // discrete: the smallest k whose cdf reaches the area (TI-Nspire's invBinom); a cdf value typed back gives its own k
  assert.equal(value('invBinom(0.171875, 10, 0.5)'), 3); // binomcdf(10, 0.5, 3) = 176/1024
  assert.equal(value('invBinom(0.172, 10, 0.5)'), 4);
  assert.equal(value('invBinom(0.5, 10, 0.5)'), 5);
  assert.equal(value('invBinom(0, 10, 0.5)'), 0);
  assert.equal(value('invBinom(1, 10, 0.5)'), 10);
  assert.equal(value('invBinom(0.3, 20, 0)'), 0);
  assert.equal(value('invBinom(0.3, 20, 1)'), 20);
  assert.equal(value('invbinom(0.95, 10000000, 0.5)'), 5002601);
  for (const [n, p] of [[7, 0.3], [40, 0.05], [1000, 0.5]]) {
    for (let k = 0; k <= Math.min(n, 60); k += 3) {
      const area = value(`binomcdf(${n}, ${p}, ${k})`);
      if (area < 1 && area > value(`binomcdf(${n}, ${p}, ${k - 1})`)) assert.equal(value(`invBinom(${area}, ${n}, ${p})`), k, `n ${n} p ${p} k ${k}`);
    }
  }
  assert.equal(value('invPoisson(0.5, 4)'), 4);
  assert.equal(value('invPoisson(0.95, 1000)'), 1052);
  assert.equal(value('invpoisson(0, 3)'), 0);
  const k = value('invPoisson(0.9, 1e9)');
  assert.ok(value(`poissoncdf(1e9, ${k})`) >= 0.9 && value(`poissoncdf(1e9, ${k - 1})`) < 0.9);
  // mistakes name the function and the argument
  assert.match(rowOf('invChisq(1, 3)').message, /invChisq: the area must be between 0 and 1/);
  assert.match(rowOf('invF(0.5, 0, 2)').message, /invF: the degrees of freedom/);
  assert.match(rowOf('invBinom(0.5, 10.5, 0.5)').message, /invBinom: n must be a whole number/);
  assert.match(rowOf('invBinom(1.5, 10, 0.5)').message, /invBinom: the area must be from 0 to 1/);
  assert.match(rowOf('invPoisson(1, 3)').message, /invPoisson: the area must be from 0 to less than 1/);
  assert.match(rowOf('invPoisson(0.5, 0)').message, /invPoisson: μ/);
});

test('tests and intervals: ttest, ztest, proptest, chisqgof, tinterval, zinterval, propinterval (1.56.0)', () => {
  const close = (got, want, tol = 1e-10) => assert.ok(Math.abs(got - want) <= tol * Math.abs(want), `${got}, want ${want}`);
  const item = (r, name, k = 0) => r.report.filter((i) => i.name === name)[k];
  const L = '[5.1, 4.9, 5.6, 5.8, 6.0, 5.4, 5.9, 6.1, 5.2, 5.7]';
  // one-sample t: t and df from the formulas, p from the t distribution's tails
  let r = rowOf(`ttest(${L}, 5)`);
  const s = Math.sqrt(1.481 / 9);
  const t = 0.57 / (s / Math.sqrt(10));
  close(item(r, 't').value, t);
  assert.equal(item(r, 'df').value, 9);
  close(r.value, 2 * value(`tcdf(${t}, inf, 9)`));
  assert.deepEqual(r.report.filter((i) => i.name === 'p').map((i) => i.note), ['μ ≠ 5', 'μ < 5', 'μ > 5'], 'the asked-for alternative first');
  close(item(r, 'p', 2).value, value(`tcdf(${t}, inf, 9)`));
  close(item(r, 's').value, s);
  // the last argument picks the alternative; from summary numbers too
  r = rowOf('ttest(5.6, 0.8, 10, 5, 1)');
  close(r.value, value(`tcdf(${0.6 / (0.8 / Math.sqrt(10))}, inf, 9)`));
  assert.equal(item(r, 'p').note, 'μ > 5');
  assert.equal(item(r, 'p').minor, false);
  assert.equal(item(r, 'p', 1).minor, true);
  // Welch two-sample: R's t.test(c(1, 2, 3, 4), c(2, 4, 6, 8, 10)) gives t = −2.2514, df = 5.5211, p = 0.06913
  r = rowOf('ttest([1, 2, 3, 4], [2, 4, 6, 8, 10])');
  close(item(r, 't').value, -3.5 / Math.sqrt(5 / 12 + 2), 1e-12);
  close(item(r, 'df').value, (5 / 12 + 2) ** 2 / ((5 / 12) ** 2 / 3 + 4 / 4), 1e-12);
  close(r.value, 0.06913, 1e-4);
  close(value('ttest(2.5, sqrt(5/3), 4, 6, sqrt(10), 5)'), r.value, 1e-12); // the same from x̄, s, n
  // z for a mean, one and two proportions: exact z values, p from Φ
  close(value('ztest(10.4, 2, 30, 10)'), 2 * value(`normalcdf(${0.4 / (2 / Math.sqrt(30))}, inf)`));
  close(value('ztest([10, 11, 10.2], 2, 10, 1)'), value(`normalcdf(${0.4 / (2 / Math.sqrt(3))}, inf)`));
  close(value('proptest(60, 100, 0.5, 1)'), 0.022750131948179195, 1e-12); // z = 2 exactly
  r = rowOf('proptest(45, 100, 30, 100)'); // a whole third argument: two proportions, pooled p̂ = 0.375
  close(item(r, 'z').value, 0.15 / Math.sqrt(0.375 * 0.625 * 0.02), 1e-12);
  assert.equal(item(r, 'p̂').value, 0.375);
  // χ² goodness of fit: with 2 df the p-value is e^(−χ²/2); expected proportions adding up to 1 are scaled to counts
  close(value('chisqgof([18, 22, 20], [20, 20, 20])'), Math.exp(-0.2), 1e-12);
  close(value('chisqgof([18, 22, 20], [1/3, 1/3, 1/3])'), Math.exp(-0.2), 1e-12);
  r = rowOf('chisqgof([30, 14, 34, 45, 57, 20], [20, 20, 30, 40, 60, 30])');
  close(item(r, 'χ²').value, 5 + 1.8 + 16 / 30 + 0.625 + 0.15 + 10 / 3, 1e-12);
  assert.equal(item(r, 'df').value, 5);
  close(r.value, value(`chisqcdf(${item(r, 'χ²').value}, inf, 5)`), 1e-12);
  // intervals: [lo, hi] = centre ± critical value × standard error; the level as 0.95 or 95
  const tstar = value('invT(0.995, 9)');
  let iv = value('tinterval(5.6, 0.8, 10, 99)');
  close(iv[0], 5.6 - (tstar * 0.8) / Math.sqrt(10), 1e-12);
  close(iv[1], 5.6 + (tstar * 0.8) / Math.sqrt(10), 1e-12);
  assert.deepEqual(value('tinterval(5.6, 0.8, 10, 0.99)'), iv);
  close(value(`tinterval(${L})`)[1], 5.57 + (value('invT(0.975, 9)') * s) / Math.sqrt(10), 1e-12);
  iv = value('zinterval(10.4, 2, 30)');
  close(iv[1] - 10.4, (1.959963984540054 * 2) / Math.sqrt(30), 1e-12);
  iv = value('propinterval(42, 100)');
  close(iv[0], 0.42 - 1.959963984540054 * Math.sqrt((0.42 * 0.58) / 100), 1e-12);
  iv = value('propinterval(45, 100, 30, 100, 90)');
  close(iv[1], 0.15 + value('invNorm(0.95)') * Math.sqrt(0.2475 / 100 + 0.21 / 100), 1e-12);
  r = rowOf('a = tinterval([1, 2, 3, 4], [2, 4, 6, 8, 10])'); // a name = … row shows the numbers too
  close(item(r, 'df').value, (5 / 12 + 2) ** 2 / ((5 / 12) ** 2 / 3 + 1), 1e-12);
  assert.equal(item(r, 'level').value, '95%');
  // inside an expression: the value only; with x: a curve (the p-value as μ₀ moves)
  assert.equal(rowOf(`2 ttest(${L}, 5)`).report, undefined);
  assert.equal(rowOf(`y = ttest(${L}, x)`).kind, 'graph');
  // mistakes say what is expected
  assert.match(rowOf(`ttest(${L})`).message, /ttest takes 2/);
  assert.match(rowOf(`ttest(${L}, 5, 2)`).message, /−1 for <, 0 for ≠, 1 for >/);
  assert.match(rowOf('ttest([5, 5, 5], 4)').message, /spread is 0/);
  assert.match(rowOf('ttest([5], 4)').message, /at least 2 numbers/);
  assert.match(rowOf('proptest(120, 100, 0.5)').message, /0 ≤ x ≤ n/);
  assert.match(rowOf('tinterval(5, 1, 10, 150)').message, /confidence level/);
  assert.match(rowOf('chisqgof([1, 2], [1, 2, 3])').message, /same length/);
  assert.match(rowOf('ztest(1, 0, 10, 1)').message, /ztest: σ/);
});

test('matrices: [[1, 2], [3, 4]], products, det, inverse, rref, powers, χ² test of independence (1.57.0)', () => {
  const rows = (text) => {
    const r = rowOf(text);
    assert.ok(r.value && r.value.rows, `${text} is a matrix: ${r.kind} ${r.message || ''}`);
    return r.value.rows;
  };
  const near2 = (got, want, tol = 1e-12) => {
    assert.equal(got.length, want.length);
    got.forEach((r, i) => r.forEach((v, j) => assert.ok(Math.abs(v - want[i][j]) <= tol * Math.max(1, Math.abs(want[i][j])), `[${i}][${j}] ${v} ≠ ${want[i][j]}`)));
  };
  assert.deepEqual(rows('[[1, 2], [3, 4]]'), [[1, 2], [3, 4]]);
  assert.deepEqual(rows('[[n, n^2] for n = [1...3]]'), [[1, 1], [2, 4], [3, 9]]); // a comprehension of rows
  assert.deepEqual(rows('[[1...3], [4...6]]'), [[1, 2, 3], [4, 5, 6]]);
  assert.match(rowOf('[[1, 2], [3]]').message, /same number of entries \(2, 1\)/);
  assert.match(rowOf('[[1, 2], 3]').message, /every row/);
  // arithmetic: + − need the same shape; × is the matrix product; a number scales
  assert.deepEqual(rows('[[1, 2], [3, 4]] + [[10, 20], [30, 40]]'), [[11, 22], [33, 44]]);
  assert.deepEqual(rows('[[1, 2], [3, 4]] * [[5, 6], [7, 8]]'), [[19, 22], [43, 50]]);
  assert.match(rowOf('[[1, 2], [3, 4]] [[5, 6], [7, 8]]').message, /inside L\[ \]/, 'a bracket right after a value is an index, as for lists: multiply with *');
  assert.deepEqual(rows('2 [[1, 2], [3, 4]] - [[1, 0], [0, 1]]'), [[1, 4], [6, 7]]);
  assert.deepEqual(rows('-[[1, 2], [3, 4]] / 2'), [[-0.5, -1], [-1.5, -2]]);
  assert.deepEqual(rows('[[1, 2, 3], [4, 5, 6]] * [[1], [0], [-1]]'), [[-2], [-2]]);
  assert.deepEqual(value('[[1, 2], [3, 4]] * [5, 6]'), [17, 39]); // a list is a column
  assert.deepEqual(value('[5, 6] * [[1, 2], [3, 4]]'), [23, 34]); // or a row on the left
  assert.match(rowOf('[[1, 2], [3, 4]] * [[1, 2, 3]]').message, /2×2 matrix by a 1×3/);
  assert.match(rowOf('[[1, 2], [3, 4]] + 1').message, /both sides need to be matrices/);
  assert.match(rowOf('[[1, 2]] + [[1], [2]]').message, /same shape/);
  // det, inverse, powers
  assert.equal(value('det([[1, 2], [3, 4]])'), -2);
  assert.ok(Math.abs(value('det([[2, -3, 1], [2, 0, -1], [1, 4, 5]])') - 49) < 1e-12);
  assert.equal(value('det([[1, 2], [2, 4]])'), 0);
  assert.equal(value('det([[0.1, 0.2], [0.3, 0.6]])'), 0, 'singular from decimals');
  near2(rows('inv([[4, 7], [2, 6]])'), [[0.6, -0.7], [-0.2, 0.4]]);
  near2(rows('[[4, 7], [2, 6]]^(-1)'), [[0.6, -0.7], [-0.2, 0.4]]);
  near2(rows('[[2, 1, 1], [1, 3, 2], [1, 0, 0]] inv([[2, 1, 1], [1, 3, 2], [1, 0, 0]])'), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  assert.match(rowOf('inv([[1, 2], [2, 4]])').message, /no inverse/);
  assert.match(rowOf('det([[1, 2, 3], [4, 5, 6]])').message, /square matrix \(this one is 2×3\)/);
  assert.deepEqual(rows('[[1, 1], [1, 0]]^10'), [[89, 55], [55, 34]]); // Fibonacci
  assert.deepEqual(rows('[[1, 2], [3, 4]]^0'), [[1, 0], [0, 1]]);
  // rref solves a system: 2x + y = 5, x − y = 1 → x = 2, y = 1
  near2(rows('rref([[2, 1, 5], [1, -1, 1]])'), [[1, 0, 2], [0, 1, 1]]);
  near2(rows('rref([[1, 2, 3], [2, 4, 6], [1, 1, 1]])'), [[1, 0, -1], [0, 1, 2], [0, 0, 0]]);
  near2([value('inv([[2, 1], [1, -1]]) * [5, 1]')], [[2, 1]]); // x = A⁻¹ b
  // the rest: transpose, identity, dim, trace, indexing
  assert.deepEqual(rows('transpose([[1, 2, 3], [4, 5, 6]])'), [[1, 4], [2, 5], [3, 6]]);
  assert.deepEqual(rows('identity(3)'), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  assert.deepEqual(value('dim([[1, 2, 3], [4, 5, 6]])'), [2, 3]);
  assert.equal(value('trace([[1, 2], [3, 4]])'), 5);
  assert.deepEqual(value('[[1, 2], [3, 4]][2]'), [3, 4]);
  assert.equal(value('[[1, 2], [3, 4]][2][1]'), 3);
  assert.match(rowOf('sin([[1, 2], [3, 4]])').message, /sin.*matrix/);
  // through rows: A = …, then use A
  const r = M.evaluate(['A = [[2, 0], [0, 3]]', 'B = A^2 + A', 'det(B)'].map((text) => ({ text })));
  assert.deepEqual(r[1].value.rows, [[6, 0], [0, 12]]);
  assert.equal(r[2].value, 72);
  assert.equal(M.format(r[0].value), '[[2, 0], [0, 3]]');
  // χ² test of independence: expected = row total × column total / grand total; with 1 df, p = 2 − 2Φ(√χ²)
  const t = rowOf('chisqtest([[20, 30], [30, 20]])');
  assert.ok(Math.abs(t.report[0].value - 4) < 1e-12, 'χ² = 4 · (5²/25)');
  assert.equal(t.report[1].value, 1);
  assert.ok(Math.abs(t.value - 2 * value('normalcdf(2, inf)')) < 1e-12);
  assert.equal(t.report[3].value, '[[25, 25], [25, 25]]');
  assert.match(rowOf('chisqtest([1, 2])').message, /matrix of counts/);
});

test('exact values: fractions, multiples of π, square roots (1.58.0)', () => {
  const ex = (text, opts) => M.exactForm(value(text, opts));
  assert.equal(ex('1/3'), '1/3');
  assert.equal(ex('2/7 + 1/3'), '13/21');
  assert.equal(ex('-5/6'), '-5/6');
  assert.equal(ex('100/3'), '100/3');
  assert.equal(ex('22/7'), '22/7');
  assert.equal(ex('atan(1)'), 'pi/4');
  assert.equal(ex('acos(-1/2)'), '2pi/3');
  assert.equal(ex('-pi/6'), '-pi/6');
  assert.equal(ex('2pi'), '2pi');
  assert.equal(ex('sin(60°)'), 'sqrt(3)/2');
  assert.equal(ex('cos(150°)'), '-sqrt(3)/2');
  assert.equal(ex('sin(pi/4)'), 'sqrt(2)/2');
  assert.equal(ex('sqrt(12)'), '2sqrt(3)');
  assert.equal(ex('sqrt(8)/3'), '2sqrt(2)/3');
  assert.equal(ex('sqrt(2/3)'), 'sqrt(6)/3');
  assert.equal(ex('tan(30°)'), 'sqrt(3)/3');
  // nothing when the decimal already shows the value, or no small exact form is within 1e-11
  // (ln(2) and pi^2 were here until 1.79.0, which added multiples of π² and ln 2 for sums to ∞; calc.js doesn't repeat a
  // form the row already says)
  for (const t of ['0.5', '1.25', '0.1 + 0.2', '7', '0.3333333333', '10^-7', '123456.5/3', 'ln(3)', 'pi^3']) assert.equal(ex(t), null, t);
  assert.equal(ex('e'), 'e', 'since 1.68.0 multiples of e have a form');
  for (const v of [NaN, Infinity, [1, 2], '1/3']) assert.equal(M.exactForm(v), null);
  // each form typed back gives the same number
  for (const t of ['13/21', '2pi/3', '-sqrt(3)/2', '2sqrt(2)/3', 'sqrt(6)/3']) {
    const v = value(t);
    assert.ok(Math.abs(value(M.exactForm(v)) - v) <= 1e-15 * Math.abs(v), t);
  }
});

test('whole numbers and vectors: isprime, factor, divisors, primes, dot, cross, norm, unit, angle (1.59.0)', () => {
  // isprime: Miller–Rabin, exact up to 2⁵³; Carmichael numbers are not prime
  assert.deepEqual(value('isprime([1...12])'), [0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0]);
  assert.equal(value('total(isprime([1...10000]))'), 1229, 'π(10⁴)');
  for (const c of [561, 1105, 1729, 2465, 3215031751]) assert.equal(value(`isprime(${c})`), 0, `${c}`);
  assert.equal(value('isprime(2^53 - 111)'), 1, 'the largest prime below 2⁵³');
  assert.equal(value('isprime(2^31 - 1)'), 1);
  assert.equal(value('isprime(2.5)'), 0);
  assert.equal(value('isPrime(7)'), 1, 'the TI-Nspire spelling');
  // factor: the prime factors as a list, and the product form under the row
  const f = one('factor(360)');
  assert.deepEqual(f.value, [2, 2, 2, 3, 3, 5]);
  assert.deepEqual(f.report, [{ name: '360', value: '2³ · 3² · 5' }]);
  assert.equal(one('factor(-12)').report[0].value, '−1 · 2² · 3');
  assert.deepEqual(value('factor(1)'), []);
  assert.deepEqual(value('factor(94906247 * 94906249)'), [94906247, 94906249], 'two primes near √2⁵³');
  assert.equal(one('factor(94906247 * 94906249)').report[0].name, '9007195909437503', 'written out, not 9.007 × 10¹⁵');
  assert.equal(value('product(factor(2^52 - 1))'), 2 ** 52 - 1);
  assert.match(one('factor(0)').message, /0 has no prime factorization/);
  assert.match(one('factor(2.5)').message, /whole number/);
  assert.match(one('factor(2^60)').message, /too big to be exact/);
  assert.equal(value('factor(360)[3]'), 2, 'usable as a list');
  // divisors, primes
  assert.deepEqual(value('divisors(36)'), [1, 2, 3, 4, 6, 9, 12, 18, 36]);
  assert.deepEqual(value('divisors(-12)'), [1, 2, 3, 4, 6, 12]);
  assert.equal(value('length(divisors(720720))'), 240);
  assert.deepEqual(value('primes(1, 30)'), [2, 3, 5, 7, 11, 13, 17, 19, 23, 29]);
  assert.deepEqual(value('primes(30, 20)'), [23, 29]);
  assert.match(one('primes(0, 10^7)').message, /at most 1,000,000/);
  // vectors are lists
  assert.equal(value('dot([1, 2, 3], [4, 5, 6])'), 32);
  assert.deepEqual(value('cross([1, 0, 0], [0, 1, 0])'), [0, 0, 1]);
  assert.deepEqual(value('cross([1, 2], [3, 4])'), [0, 0, -2], 'xy-plane vectors');
  assert.deepEqual(value('cross([1, 2, 3], [4, 5, 6])'), [-3, 6, -3]);
  assert.equal(value('norm([3, 4])'), 5);
  assert.deepEqual(value('unit([3, 4])'), [0.6, 0.8]);
  assert.ok(Math.abs(value('angle([1, 0], [1, 1])') - Math.PI / 4) < 1e-15);
  assert.ok(Math.abs(value('angle([1, 0], [1, 1])', { angle: 'deg' }) - 45) < 1e-12);
  assert.ok(Math.abs(value('angle([1, 2, 3], [-1, -2, -3])', { angle: 'deg' }) - 180) < 1e-12, 'opposite: acos is clamped');
  assert.match(one('dot([1], [1, 2])').message, /1 and 2 items/);
  assert.match(one('cross([1, 2, 3, 4], [1, 2, 3])').message, /vectors as lists/);
  assert.match(one('unit([0, 0])').message, /length 0/);
  assert.match(one('dot(3, 4)').message, /vectors as lists/);
});

test('solutions under an equation in one variable (1.60.0)', () => {
  const sol = (text, rows = []) => M.evaluate([{ text }, ...rows.map((t) => ({ text: t }))])[0].solutions;
  const near = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 1e-12 * Math.max(1, Math.abs(b[i])));
  const vals = (text, rows) => sol(text, rows).values;
  assert.ok(near(vals('x^2 = 2'), [-Math.SQRT2, Math.SQRT2]));
  assert.deepEqual(vals('2x + 3 = 7'), [2], 'snapped to the whole number');
  assert.deepEqual(vals('x^3 = x'), [-1, 0, 1]);
  assert.deepEqual(vals('(x - 3)^2 (x + 1) = 0'), [-1, 3], 'a double root that only touches 0');
  assert.deepEqual(vals('x^4 = 16'), [-2, 2]);
  assert.ok(near(vals('e^x = 1000'), [Math.log(1000)]));
  assert.deepEqual(vals('x^2 = 10^10'), [-100000, 100000], 'far out, on the logarithmic grid');
  assert.deepEqual(vals('0.001x = 0.00002'), [0.02], 'close to 0');
  assert.deepEqual(vals('sqrt(x) = 3'), [9]);
  assert.deepEqual(vals('1/x = 0'), [], 'a sign change across a pole is not a solution');
  assert.deepEqual(vals('x^2 = -1'), []);
  assert.deepEqual(vals('tan(x) = 0').filter((v) => Math.abs(v) < 4).map((v) => Math.round(v * 1e6) / 1e6), [-3.141593, 0, 3.141593], 'no poles at ±π/2');
  // y alone, a slider, a restriction in the same variable
  assert.equal(sol('y^2 + y = 6').v, 'y');
  assert.deepEqual(vals('y^2 + y = 6'), [-3, 2]);
  assert.deepEqual(vals('a x^2 = 8', ['a = 2']), [-2, 2]);
  assert.ok(near(vals('x^2 = 2 {x > 0}'), [Math.SQRT2]));
  assert.equal(sol('x^2 = 2 {y > 0}'), undefined, 'a restriction in the other variable: none listed rather than wrong ones');
  // many: the 6 nearest 0 and a flag; a stretch; an identity
  const s = sol('sin(x) = 0.5');
  assert.equal(s.values.length, 6);
  assert.ok(s.more);
  assert.ok(near(s.values, [-11, -7, 1, 5, 13, 17].map((k) => (k * Math.PI) / 6)));
  assert.equal(M.exactForm(s.values[2]), 'pi/6');
  assert.deepEqual(sol('floor(x) = 2').stretches, [[2, 3]]);
  assert.ok(sol('2x = x + x').all);
  // not for curves or x = number (inequalities get pieces since 1.61.0)
  for (const t of ['x^2 + y^2 = 1', 'x + y < 1', 'x = 3', 'y = x^2']) assert.equal(sol(t), undefined, t);
  // the solver on its own: 3,400 samples, fast
  const t0 = Date.now();
  M.solveOne((x) => Math.sin(x) - 0.5);
  assert.ok(Date.now() - t0 < 200);
});

test('where an inequality in one variable holds (1.61.0)', () => {
  const set = (text, rows = []) => {
    const s = M.evaluate([{ text }, ...rows.map((t) => ({ text: t }))])[0].solutions;
    return s.pieces.map(({ lo, hi, loIn, hiIn }) => `${loIn ? '[' : '('}${lo},${hi}${hiIn ? ']' : ')'}`).join(' ') + (s.more ? ' …' : '');
  };
  assert.equal(set('x^2 < 4'), '(-2,2)');
  assert.equal(set('x^2 <= 4'), '[-2,2]');
  assert.equal(set('x^2 >= 4'), '(-Infinity,-2] [2,Infinity)');
  assert.equal(set('2x + 3 > 7'), '(2,Infinity)');
  assert.equal(set('x^3 - x >= 0'), '[-1,0] [1,Infinity)');
  assert.equal(set('1/x > 0'), '(0,Infinity)', 'a pole is an edge, never included');
  assert.equal(set('1/(x - 2) < 1'), '(-Infinity,2) (3,Infinity)');
  assert.equal(set('sqrt(x) < 2'), '[0,4)', 'the edge of the domain is included when it holds there');
  assert.equal(set('x^2 + 1 > 0'), '(-Infinity,Infinity)');
  assert.equal(set('x^2 < -1'), '');
  assert.equal(set('(x - 1.234)^2 <= 0'), '[1.234,1.234]', 'a point where it only touches, not on the grid');
  assert.equal(set('(x - 1)^2 < 0'), '');
  assert.equal(set('y^2 <= 9'), '[-3,3]');
  assert.equal(set('x^2 < 4 {x > 0}'), '(0,2)');
  assert.equal(set('a x < 6', ['a = 2']), '(-Infinity,3)');
  // ends to full precision, so the exact form is found
  const ends = M.evaluate([{ text: 'x^2 < 2' }])[0].solutions.pieces[0];
  assert.equal(M.exactForm(ends.lo), '-sqrt(2)');
  assert.equal(M.exactForm(ends.hi), 'sqrt(2)');
  // periodic: the 4 pieces nearest 0, flagged
  const s = M.evaluate([{ text: 'sin(x) > 0.5' }])[0].solutions;
  assert.ok(s.more);
  assert.equal(s.pieces.length, 4);
  assert.equal(M.exactForm(s.pieces[2].lo), 'pi/6');
  assert.equal(M.exactForm(s.pieces[2].hi), '5pi/6');
});

test('limits: lim(f, x, a[, side]) numerically, with why there is none (1.62.0)', () => {
  const one = (text, rows = []) => M.evaluate([{ text }, ...rows.map((t) => ({ text: t }))])[0];
  const val = (text, rows) => one(text, rows).value;
  const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≈ ${b}`);
  assert.equal(val('lim(sin(x)/x, x, 0)'), 1);
  assert.equal(val('lim(sin(x)/x, 0)'), 1, 'two arguments: in x');
  assert.equal(val('lim((1 - cos(x))/x^2, x, 0)'), 0.5);
  assert.equal(val('lim((x^2 - 4)/(x - 2), x, 2)'), 4, 'a hole');
  assert.equal(val('lim((x^3 - 1)/(x - 1), x, 1)'), 3);
  near(val('lim((1 + 1/n)^n, n, inf)'), Math.E);
  near(val('lim((1 + x)^(1/x), x, 0)'), Math.E);
  near(val('lim((2^x - 1)/x, x, 0)'), Math.LN2);
  assert.equal(val('lim(sqrt(x^2 + x) - x, x, inf)'), 0.5);
  assert.equal(val('lim(3x^2/(x^2 + 1), x, inf)'), 3);
  assert.equal(val('lim(e^x, x, -inf)'), 0);
  assert.equal(val('lim(ln(x)/x, x, inf)'), 0);
  assert.equal(val('lim(x sin(1/x), x, 0)'), 0, 'squeezed');
  assert.equal(val('lim(sin(x)/x, x, inf)'), 0, 'squeezed at ∞');
  assert.equal(val('lim(x^x, x, 0, 1)'), 1);
  assert.equal(val('lim(x ln(x), x, 0, 1)'), 0);
  // infinite
  assert.equal(val('lim(1/x^2, x, 0)'), Infinity);
  assert.equal(val('lim(ln(x), x, 0, 1)'), -Infinity);
  assert.equal(val('lim(sqrt(x), x, inf)'), Infinity);
  assert.equal(val('lim(x^0.1, x, inf)'), Infinity, 'slow growth is not mistaken for 0');
  assert.equal(val('lim(1/x, x, 0, -1)'), -Infinity);
  // one side
  assert.equal(val('lim(floor(x), x, 2, -1)'), 1);
  assert.equal(val('lim(floor(x), x, 2, 1)'), 2);
  assert.equal(val('lim(abs(x)/x, x, 0, 1)'), 1);
  // none, and why
  const names = (r) => r.report.map((i) => (i.value === undefined ? i.name : `${i.name} = ${i.value}`));
  let r = one('lim(abs(x)/x, x, 0)');
  assert.ok(Number.isNaN(r.value));
  assert.deepEqual(names(r), ['from the left = -1', 'from the right = 1', 'the two sides differ, so there is no limit']);
  assert.deepEqual(names(one('lim(1/x, x, 0)')), ['from the left = -Infinity', 'from the right = Infinity', 'the two sides differ, so there is no limit']);
  r = one('lim(sqrt(x), x, 0)');
  assert.equal(r.value, 0, 'only one side is defined: its value');
  assert.deepEqual(names(r), ['only from the right: it isn’t defined to the left of x = 0']);
  assert.deepEqual(names(one('lim(sin(1/x), x, 0)')), ['no limit: it keeps changing as x → 0']);
  assert.deepEqual(names(one('lim(sin(x), x, inf)')), ['no limit: it keeps changing as x → ∞']);
  assert.deepEqual(names(one('lim(sqrt(x), x, -1)')), ['it isn’t defined near x = −1']);
  assert.deepEqual(names(one('lim(sin(1/x), x, 0, 1)')), ['no limit: it keeps changing as x → 0⁺']);
  assert.equal(one('lim(sin(x)/x, x, 0)').report, undefined, 'a plain limit has no chips, so its exact form shows');
  // with sliders, in a definition, as a function (the derivative from its definition), and bound like int's variable
  assert.equal(val('lim((x^a - 1)/(x - 1), x, 1)', ['a = 3']), 3);
  const rows = M.evaluate(['f(x) = lim((sin(x + h) - sin(x))/h, h, 0)', 'f(1)', 'x = 5', 'lim(x^2, x, 2)', 'L = lim(x/sin(3x), x, 0)'].map((text) => ({ text })));
  assert.equal(rows[0].kind, 'graph');
  near(rows[1].value, Math.cos(1));
  assert.equal(rows[3].value, 4, 'the limit’s own x, not the row x = 5');
  near(rows[4].value, 1 / 3);
  assert.equal(M.exactForm(rows[4].value), '1/3');
  // errors, typesetting, LaTeX both ways
  assert.equal(one('lim(sin(x)/x)').kind, 'error');
  assert.equal(one('lim(x, 1, 2, 3, 4)').kind, 'error');
  assert.equal(one('lim([1, 2] x, x, 0)').kind, 'error');
  assert.match(M.typeset('lim(sin(x)/x, x, 0, 1)'), /<munder><mi mathvariant="normal">lim<\/mi><mrow><mi>x<\/mi><mo>→<\/mo><msup><mn>0<\/mn><mo>\+<\/mo><\/msup>/);
  assert.equal(M.toLatex('lim(sin(x)/x, x, 0)'), '\\lim\\left(\\frac{\\sin\\left(x\\right)}{x},x,0\\right)');
  assert.equal(M.fromLatex('\\lim\\left(\\frac{\\sin\\left(x\\right)}{x},x,0\\right)'), 'lim(sin(x)/x,x,0)');
  assert.equal(M.fromLatex('\\lim_{x\\to0}\\frac{\\sin x}{x}'), 'lim((sin x)/x, x, 0)');
  assert.equal(M.fromLatex('\\lim_{x\\to 0^+}\\ln x'), 'lim(ln x, x, 0, +1)');
  assert.equal(M.fromLatex('\\lim_{n\\to\\infty}\\left(1+\\frac{1}{n}\\right)^n + 1'), 'lim((1+1/n)^n , n, inf)+ 1');
  // MathQuill writes det, dim and lim as \det, \dim, \lim: a typed det(A) used to arrive as "\det(A)" and not parse
  assert.equal(M.fromLatex('\\det\\left(A\\right)'), 'det(A)');
  assert.equal(M.fromLatex('\\dim\\left(A\\right)'), 'dim(A)');
  assert.equal(M.evaluate([{ text: M.fromLatex('\\det\\left(\\left[\\left[1,2\\right],\\left[3,4\\right]\\right]\\right)') }])[0].value, -2);
});

test('exact values of lists and matrices, item by item (1.63.0)', () => {
  const ex = (text) => M.exactItems(M.evaluate([{ text }])[0].value);
  assert.deepEqual(ex('[1...5]/3'), ['1/3', '2/3', '1', '4/3', '5/3']);
  assert.deepEqual(ex('sqrt([1, 2, 3, 4])'), ['1', 'sqrt(2)', 'sqrt(3)', '2']);
  assert.deepEqual(ex('[sin(60°), cos(60°)]'), ['sqrt(3)/2', '1/2'], 'a terminating item is written as a fraction too');
  assert.deepEqual(ex('[pi/4, -pi/2]'), ['pi/4', '-pi/2']);
  assert.deepEqual(ex('inv([[1, 2], [3, 3]])'), { rows: [['-1', '2/3'], ['1', '-1/3']] }, 'round-off near integers is the integer');
  assert.deepEqual(ex('rref([[1, 2, 1], [3, 3, 1]])'), { rows: [['1', '0', '-1/3'], ['0', '1', '2/3']] });
  // nothing to add: integers, decimals that end, an item with no exact form, not a list
  assert.equal(ex('[1, 2, 3]'), null);
  assert.equal(ex('[0.5, 0.25]'), null);
  assert.equal(ex('inv([[1, 2], [3, 4]])'), null, '−2, 1, 1.5, −0.5: the decimals already say it');
  assert.equal(ex('[1/3, 0.1234567]'), null);
  assert.equal(ex('7/3'), null);
  assert.equal(M.exactItems([1 / 3, NaN]), null);
  assert.equal(M.exactItems(new Array(145).fill(1 / 3)), null, 'at most 144 items');
});

test('Taylor polynomials: taylor(f, x, a, n) by Taylor-mode arithmetic, drawn and written out (1.64.0)', () => {
  const rows = (texts, opts) => M.evaluate(texts.map((text) => ({ text })), opts);
  const near = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≈ ${b}`);
  const ml = (r) => M.toMathML(r.symbolic);
  const [sin, cos, sqrt, tan] = rows(['taylor(sin(x), x, 0, 5)', 'taylor(cos(x), 6)', 'taylor(sqrt(x), 4, 2)', 'taylor(tan(x), x, 0, 12)']);
  assert.equal(sin.kind, 'graph');
  near(sin.fn(0.5), 0.5 - 0.5 ** 3 / 6 + 0.5 ** 5 / 120);
  assert.match(ml(sin), /<mfrac><msup><mi>x<\/mi><mn>3<\/mn><\/msup><mn>6<\/mn><\/mfrac>/, 'x³/6 written as a fraction');
  near(cos.fn(1), 1 - 1 / 2 + 1 / 24 - 1 / 720, 1e-12); // two arguments: degree 6 in x at 0
  near(sqrt.fn(5), 2 + 1 / 4 - 1 / 64); // three arguments: in x at 4, degree 2
  assert.match(ml(tan), /<mn>1382<\/mn>.*<mn>155925<\/mn>/, 'tan’s x¹¹ coefficient 1382/155925, exact');
  near(tan.fn(0.3), Math.tan(0.3), 1e-9);
  // functions, sliders, parameters, other rows
  const r = rows(['T(x) = taylor(e^x, x, 0, 4)', 'T(1)', 'a = 2', 'taylor(e^(a x), x, 0, 3)', 'f(x) = x^2 + 1', 'taylor(sqrt(f(x)), x, 0, 4)', 'P(x, c) = taylor(e^x, x, c, 2)', 'P(1, 0)', 'taylor(e^(sin(x)), x, 0, 6)', 'taylor(atan(x), x, 0, 7)', 'taylor(asin(x), x, 0, 5)', 'taylor(ln(x), x, 1, 4)', 'taylor(sin(x), x, pi/4, 2)']);
  near(r[1].value, 1 + 1 + 1 / 2 + 1 / 6 + 1 / 24);
  near(r[3].fn(1), 1 + 2 + 2 + 4 / 3);
  near(r[5].fn(0.5), 1 + 0.125 - 0.0078125);
  near(r[7].value, 2.5);
  near(r[8].fn(0.1), 1 + 0.1 + 0.01 / 2 - 0.0001 / 8 - 0.00001 / 15 - 0.000001 / 240);
  near(r[9].fn(0.2), 0.2 - 0.008 / 3 + 0.00032 / 5 - 0.0000128 / 7);
  near(r[10].fn(0.2), 0.2 + 0.008 / 6 + (3 * 0.00032) / 40);
  assert.match(ml(r[11]), /^<math>(<mrow>)+<mo>\(<\/mo><mrow><mi>x<\/mi><mo>−<\/mo><mn>1<\/mn><\/mrow><mo>\)<\/mo>/, '(x − 1) keeps its brackets');
  assert.match(ml(r[12]), /<msqrt><mn>2<\/mn><\/msqrt>/, '√2/2 at π/4');
  // degrees: sin of x degrees
  const [deg] = rows(['taylor(sin(x), x, 0, 3)'], { angle: 'deg' });
  const k = Math.PI / 180;
  near(deg.fn(30), 30 * k - (30 * k) ** 3 / 6);
  // errors are the row's
  const err = (t) => rows([t])[0].message;
  assert.match(err('taylor(ln(x), x, 0, 3)'), /ln isn’t defined/);
  assert.match(err('taylor(sin(x), x, 0, 21)'), /from 0 to 20/);
  assert.match(err('taylor(sin(x), x, 0, 2.5)'), /whole number/);
  assert.match(err('taylor(floor(x), x, 0, 2)'), /can’t expand floor/);
  assert.match(err('taylor(sin(x))'), /taylor needs/);
  // since 1.68.0 d/dx taylor(…) works when the polynomial needs no parameter; one that does still can’t
  assert.match(err('g(x, c) = d/dx taylor(e^x, x, c, 2)'), /derivative of a Taylor polynomial/);
  // LaTeX both ways
  assert.equal(M.toLatex('taylor(sin(x), x, 0, 5)'), '\\operatorname{taylor}\\left(\\sin\\left(x\\right),x,0,5\\right)');
  assert.equal(M.fromLatex('\\operatorname{taylor}\\left(\\sin\\left(x\\right),x,0,5\\right)'), 'taylor(sin(x),x,0,5)');
});

test('complex solutions of polynomial equations, as conjugate pairs (1.65.0)', () => {
  const sol = (t, rows = []) => M.evaluate([...rows, t].map((text) => ({ text }))).at(-1).solutions;
  const near = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≈ ${b}`);
  assert.deepEqual(sol('x^2 + 2x + 5 = 0').complex, [{ re: -1, im: 2, m: 1 }]);
  assert.deepEqual(sol('x^2 + 2x + 5 = 0').values, []);
  assert.deepEqual(sol('x^2 + 1 = 0').complex, [{ re: 0, im: 1, m: 1 }]);
  assert.deepEqual(sol('y^2 + 4 = 0').complex, [{ re: 0, im: 2, m: 1 }], 'in y alone too');
  const cube = sol('x^3 = 1');
  assert.deepEqual(cube.values, [1]);
  assert.equal(cube.complex.length, 1);
  near(cube.complex[0].re, -0.5);
  near(cube.complex[0].im, Math.sqrt(3) / 2);
  // real and complex together; each pair once, sorted by real part
  const four = sol('x^4 = 16');
  assert.deepEqual([four.values, four.complex], [[-2, 2], [{ re: 0, im: 2, m: 1 }]]);
  const twenty = sol('x^20 = 1');
  assert.equal(twenty.complex.length, 9);
  for (const z of twenty.complex) near(Math.hypot(z.re, z.im), 1);
  assert.ok(twenty.complex.every((z, i, a) => i === 0 || a[i - 1].re <= z.re));
  // a multiple root is merged and polished to the last digit: (x² + 1)³ → ±i three times; (x − 1)³ has no complex part
  assert.deepEqual(sol('(x^2 + 1)^3 = 0').complex, [{ re: 0, im: 1, m: 3 }]);
  assert.deepEqual(sol('(x^2 + 2x + 5)^2 = 0').complex, [{ re: -1, im: 2, m: 2 }]);
  assert.equal(sol('(x - 1)^3 = 0').complex, undefined);
  assert.equal(sol('(x - 1)^4 (x^2 + 1) = 0').complex.length, 1);
  assert.equal(sol('(x-1)(x-2)(x-3)(x-4)(x-5)(x-6)(x-7)(x-8)(x-9)(x-10) = 0').complex, undefined, 'all real, even past the 6 listed');
  // sliders, user functions and Taylor polynomials are polynomials too
  const s = sol('a x^2 + 1 = 0', ['a = 2']).complex[0];
  near(s.im, Math.SQRT1_2);
  assert.deepEqual(sol('0 = f(x)', ['f(t) = t^2 + 1']).complex, [{ re: 0, im: 1, m: 1 }]);
  assert.deepEqual(sol('g(x) + 4 = 0', ['g(x) = x^2']).complex, [{ re: 0, im: 2, m: 1 }], 'a parameter named x');
  near(sol('taylor(cos(x), x, 0, 2) = 2').complex[0].im, Math.SQRT2);
  near(sol('x^n + 1 = 0', ['n = 2']).complex[0].im, 1);
  // not polynomials, or nothing complex to add
  for (const t of ['abs(x^2 + 1) = 0', 'sqrt(x^4) = 1', 'sin(x) = 2', '2^x = -1', '1/x^2 = -1', 'x^21 = 1', '2x + 1 = 0', 'x^2 = 2', 'x^(1/2) = -1'])
    assert.equal(sol(t).complex, undefined, t);
  assert.equal(sol('x^2 + 1 = 0 {x > 0}').complex, undefined, 'a restriction says nothing about complex x');
  assert.equal(sol('x^2 + y = 0'), undefined, 'a curve in x and y lists nothing');
  // polyRoots directly: ascending coefficients, roots with multiplicities
  const r = M.polyRoots([1, 0, 1]).sort((a, b) => a.im - b.im);
  assert.equal(r.length, 2);
  near(r[0].im, -1);
  near(r[1].im, 1);
  assert.deepEqual(M.polyRoots([0, 0, 1]), [{ re: 0, im: 0, m: 2 }]);
  assert.deepEqual(M.polyRoots([5]), []);
});

test('exact forms of quadratic surds (p + r√s)/q: (3 − √5)/2, 1 + √2, √2 − 1 (1.66.0)', () => {
  const ex = M.exactForm;
  assert.equal(ex((3 + Math.sqrt(5)) / 2), '(3 + sqrt(5))/2');
  assert.equal(ex((3 - Math.sqrt(5)) / 2), '(3 - sqrt(5))/2');
  assert.equal(ex(1 + Math.SQRT2), '1 + sqrt(2)');
  assert.equal(ex(Math.SQRT2 - 1), 'sqrt(2) - 1');
  assert.equal(ex(-1 - Math.SQRT2), '-1 - sqrt(2)');
  assert.equal(ex(-(1 + Math.sqrt(5)) / 2), '(-1 - sqrt(5))/2');
  assert.equal(ex(Math.cos(Math.PI / 5)), '(1 + sqrt(5))/4');
  assert.equal(ex(Math.tan(Math.PI / 8)), 'sqrt(2) - 1');
  assert.equal(ex((7 + 3 * Math.sqrt(11)) / 12), '(7 + 3sqrt(11))/12');
  // the simpler forms still come first
  assert.equal(ex(Math.SQRT2 / 2), 'sqrt(2)/2');
  assert.equal(ex(1 / 3), '1/3');
  assert.equal(ex(0.5), null);
  // not: random decimals, too big, e + 1, π + 1, off in the 9th place (e alone has a form since 1.68.0; two surds,
  // √2 + √3, since 1.70.0)
  for (const v of [0.1234567, Math.E + 1, Math.PI + 1, 2000 + Math.SQRT2, (3 + Math.sqrt(5)) / 2 + 1e-9]) assert.equal(ex(v), null, String(v));
  // no false surds among 20,000 random decimals in ±1, ±10, ±100
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 20000; i++) {
    const v = (rnd() * 2 - 1) * 10 ** Math.floor(rnd() * 3);
    const e = ex(v);
    assert.ok(!(e && /[+-] /.test(e)), `${v} → ${e}`);
  }
  // each text is typed-in maths that gives the same number back
  for (const v of [(3 - Math.sqrt(5)) / 2, Math.SQRT2 - 1, -(1 + Math.sqrt(5)) / 2, -1 - Math.SQRT2, (7 + 3 * Math.sqrt(11)) / 12]) {
    const [r] = M.evaluate([{ text: ex(v) }]);
    assert.ok(Math.abs(r.value - v) <= 1e-15 * Math.abs(v), `${ex(v)} = ${r.value}`);
  }
  // where they show up: solutions, the ends of an inequality, list items
  assert.deepEqual(M.evaluate([{ text: 'x^2 - 3x + 1 = 0' }])[0].solutions.values.map(ex), ['(3 - sqrt(5))/2', '(3 + sqrt(5))/2']);
  const pieces = M.evaluate([{ text: 'x^2 - x - 1 >= 0' }])[0].solutions.pieces;
  assert.deepEqual([pieces[0].hi, pieces[1].lo].map(ex), ['(1 - sqrt(5))/2', '(1 + sqrt(5))/2']);
  assert.deepEqual(M.exactItems(M.evaluate([{ text: '[1, 2] + sqrt(2)' }])[0].value), ['1 + sqrt(2)', '2 + sqrt(2)']);
  assert.equal(M.exactItems([Math.SQRT2 - 1, 0.1234567, 1 / 3]), null, 'stops at an item with none');
});

test('a polynomial’s real solutions and inequality pieces come from its roots, at any size (1.67.0)', () => {
  const sol = (t, rows = []) => M.evaluate([...rows, t].map((text) => ({ text }))).at(-1).solutions;
  const near = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≈ ${b}`);
  // beyond the grid's ±10⁶ and inside its 10⁻⁶ (before: "no real solution" for the first)
  assert.deepEqual(sol('x^2 = 1e14').values, [-1e7, 1e7]);
  assert.equal(sol('x^2 = 1e14').poly, true);
  assert.deepEqual(sol('2x = 1e7').values, [5e6], 'degree 1 too');
  assert.deepEqual(sol('x^2 = 1e-14').values, [-1e-7, 1e-7]);
  assert.deepEqual(sol('1e-20 x^2 + x = 1').values, [-1e20, 1]);
  const cube = sol('x^3 = 1e18');
  assert.deepEqual(cube.values, [1e6]);
  near(cube.complex[0].re, -5e5);
  near(cube.complex[0].im, 5e5 * Math.sqrt(3));
  // inequalities: x^2 < 1e14 (before: "true for every x", the grid never left the interval)
  assert.deepEqual(sol('x^2 < 1e14').pieces, [{ lo: -1e7, hi: 1e7, loIn: false, hiIn: false }]);
  assert.deepEqual(sol('x^2 > 1e14').pieces, [{ lo: -Infinity, hi: -1e7, loIn: false, hiIn: false }, { lo: 1e7, hi: Infinity, loIn: false, hiIn: false }]);
  assert.equal(sol('x^2 < 1e14').poly, true);
  // the roots themselves: in for ≤ and ≥, out for < and >; a double root splits or joins
  assert.deepEqual(sol('(x - 1)^2 > 0').pieces, [{ lo: -Infinity, hi: 1, loIn: false, hiIn: false }, { lo: 1, hi: Infinity, loIn: false, hiIn: false }]);
  assert.deepEqual(sol('(x - 1)^2 >= 0').pieces, [{ lo: -Infinity, hi: Infinity, loIn: false, hiIn: false }]);
  assert.deepEqual(sol('x^2 <= 0').pieces, [{ lo: 0, hi: 0, loIn: true, hiIn: true }]);
  assert.deepEqual(sol('(x - 1)^2 (x - 3) <= 0').pieces, [{ lo: -Infinity, hi: 3, loIn: false, hiIn: true }]);
  assert.deepEqual(sol('x^3 - x > 0').pieces, [{ lo: -1, hi: 0, loIn: false, hiIn: false }, { lo: 1, hi: Infinity, loIn: false, hiIn: false }]);
  assert.deepEqual(sol('x^2 + 1 < 0').pieces, []);
  const sq = sol('x^2 - 2 >= 0').pieces;
  near(sq[0].hi, -Math.SQRT2);
  near(sq[1].lo, Math.SQRT2);
  assert.equal(M.exactForm(sq[1].lo), 'sqrt(2)');
  // round-off from cancellation is not a coefficient: (x/3)·3 − x has none
  assert.deepEqual(sol('(x/3)*3 - x + x^2 = 1').values, [-1, 1]);
  // a user function's parameters are inlined apart: f(2, x) = 4 + x
  const swapped = sol('0 = f(2, x) + x^2', ['f(a, b) = a^2 + b']).complex[0];
  near(swapped.re, -0.5);
  near(swapped.im, Math.sqrt(15) / 2);
  // not polynomials, or restricted: the grid as before
  assert.equal(sol('sqrt(x) < 2').poly, undefined);
  assert.equal(sol('x^2 < 4 {x > 0}').poly, undefined);
  assert.equal(sol('sin(x) = 0.5').poly, undefined);
  assert.equal(sol('x - x = 0').all, true, 'an identity is still "true for every x"');
});

test('derivatives of Taylor polynomials, products with one number in front, d/dx of a quotient, multiples of e (1.68.0)', () => {
  const rows = (ts) => M.evaluate(ts.map((text) => ({ text })));
  const near = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≈ ${b}`);
  // the written-out form, brackets around every operation: · an implicit product
  const str = (n) => {
    switch (n.t) {
      case 'num': return String(n.v);
      case 'var': return n.n;
      case 'neg': return `-(${str(n.a)})`;
      case 'bin': return `(${str(n.a)}${n.op === '*' ? '·' : n.op}${str(n.b)})`;
      case 'call': return `${n.n}(${n.args.map(str).join(',')})`;
      default: return n.t;
    }
  };
  const sym = (t) => str(rows([t])[0].symbolic);
  // derivatives through taylor: the polynomial is written out first (before: "Can’t take the derivative of a Taylor polynomial yet")
  const [ds] = rows(['d/dx taylor(sin(x), x, 0, 5)']);
  assert.equal(str(ds.symbolic), '((1-((x^2)/2))+((x^4)/24))');
  near(ds.fn(0.5), 1 - 0.125 + 0.0625 / 24);
  const r = rows(['T(x) = taylor(e^x, x, 0, 4)', "T'(x)", "T''(x)", "T'(1)"]);
  assert.equal(str(r[1].symbolic), '(((1+x)+((x^2)/2))+((x^3)/6))');
  assert.equal(str(r[2].symbolic), '((1+x)+((x^2)/2))');
  near(r[3].value, 8 / 3);
  assert.equal(sym('d/dx taylor(e^x, x, 1, 3)'), '((e+(e·(x-1)))+((e·((x-1)^2))/2))', 'e·2(x − 1)/2 cancels to e(x − 1)');
  // one number in front, letters, then functions, then brackets
  assert.equal(sym('d/dx (x^2 + 1)^3'), '((6·x)·(((x^2)+1)^2))');
  assert.equal(sym('d/dx x sin(2x)'), '(sin((2·x))+((2·x)·cos((2·x))))');
  assert.equal(sym('d/dx sin(x)^2'), '((2·sin(x))·cos(x))');
  assert.equal(sym('d/dx 2^x'), '((2^x)·ln(2))');
  // ln(e) is 1
  assert.equal(sym('d/dx e^(sin(x))'), '((e^sin(x))·cos(x))');
  assert.equal(sym('d/dx 3x e^(2x)'), '((3·(e^(2·x)))+((6·x)·(e^(2·x))))');
  // a whole number cancels: 3x²/6 = x²/2, 6x²/9 = 2x²/3
  assert.equal(sym('d/dx x^3/6'), '((x^2)/2)');
  assert.equal(sym('d/dx 2x^3/9'), '((2·(x^2))/3)');
  // d/dx takes a quotient: d/dx 1/x is −1/x² (before: (d/dx 1)/x = 0)
  const q = rows(['d/dx 1/x', 'd/dx sin(x)/x', 'd/dx 1/x + 1']);
  assert.equal(str(q[0].symbolic), '(-1/(x^2))');
  near(q[0].fn(2), -0.25);
  near(q[1].fn(1), Math.cos(1) - Math.sin(1));
  near(q[2].fn(2), 0.75, 1e-12);
  // exact multiples of e, after π; not e + 1, e², 1/e, 101e
  const ex = (t) => M.exactForm(rows([t])[0].value);
  assert.equal(ex('e'), 'e');
  assert.equal(ex('e/2'), 'e/2');
  assert.equal(ex('-3e/4'), '-3e/4');
  assert.equal(ex('2e'), '2e');
  assert.equal(ex('pi'), 'pi');
  for (const t of ['e + 1', 'e^2', '1/e', '101e']) assert.equal(ex(t), null, t);
});

test('systems of equations: solve(eq, eq, …), linear ones by elimination, others by Newton from many starts (1.69.0)', () => {
  const sys = (t, rows = []) => {
    const r = M.evaluate([...rows, t].map((text) => ({ text }))).at(-1);
    return r.kind === 'error' ? r.message : r.system;
  };
  const near = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≈ ${b}`);
  // linear: one solution, none, infinitely many
  assert.deepEqual(sys('solve(2x + y = 5, x - y = 1)'), { vars: ['x', 'y'], points: [[2, 1]], linear: true });
  assert.deepEqual(sys('solve(x + y + z = 6, 2x - y + z = 3, x + 2y - z = 2)').points, [[1, 2, 3]]);
  assert.deepEqual(sys('solve(0.1x + 0.2y = 0.3, x - y = 0)').points, [[1, 1]], 'round-off snapped: 1, not 0.9999999999999998');
  assert.equal(M.exactForm(sys('solve(x + 2y = 1, x - y = 0)').points[0][0]), '1/3');
  assert.deepEqual(sys('solve(x + y = 1, 2x + 2y = 3)'), { vars: ['x', 'y'], points: [], linear: true, none: true });
  assert.deepEqual(sys('solve(x + y = 1, 2x + 2y = 2)'), { vars: ['x', 'y'], points: [], linear: true, infinite: true });
  assert.equal(sys('solve(2x + y = 5)').infinite, true, 'fewer equations than unknowns');
  assert.equal(sys('solve(x - x = 3)').none, true);
  assert.deepEqual(sys('solve(x + y = 1e14, x - y = 0)').points, [[5e13, 5e13]]);
  // sliders and other rows are numbers; the other names are the unknowns, x, y, z first
  assert.deepEqual(sys('solve(a x + y = 5, x - y = 1)', ['a = 3']).points, [[1.5, 0.5]]);
  assert.deepEqual(sys('solve(p + q = 10, p - q = 4)'), { vars: ['p', 'q'], points: [[7, 3]], linear: true });
  assert.deepEqual(sys('solve(x_1 + x_2 = 3, x_1 - x_2 = 1)').vars, ['x_1', 'x_2']);
  assert.deepEqual(sys('solve(z + x = 2, x - z = 0, y = 4)').vars, ['x', 'y', 'z']);
  // a big constant doesn't make x² + y² look linear: the probes far out catch it
  const big = sys('solve(x^2 + y^2 = 1e14, y = x)');
  assert.equal(big.linear, undefined);
  near(big.points[1][0], Math.sqrt(5e13));
  // curves
  assert.deepEqual(sys('solve(x^2 + y^2 = 25, y = x + 1)'), { vars: ['x', 'y'], points: [[-4, -3], [3, 4]] });
  assert.equal(M.exactForm(sys('solve(x y = 1, x + y = 3)').points[0][0]), '(3 - sqrt(5))/2', 'not rounded, so the exact form survives');
  assert.deepEqual(sys('solve(y = x^2, y = 0)').points, [[0, 0]], 'a tangent meeting, snapped to 0');
  assert.deepEqual(sys('solve(x^2 + y^2 + z^2 = 3, x + y + z = 3, x - y = 0)').points, [[1, 1, 1]], 'a sphere touching a plane');
  assert.deepEqual(sys('solve(x^3 = y, y = x)').points, [[-1, -1], [0, 0], [1, 1]]);
  near(sys('solve(x = cos(y), y = x)').points[0][0], 0.7390851332151607);
  assert.deepEqual(sys('solve(x^2 = 2)').points.map((p) => M.exactForm(p[0])), ['-sqrt(2)', 'sqrt(2)']);
  assert.deepEqual(sys('solve(x^2 + y^2 = 1, x^2 + y^2 = 4)'), { vars: ['x', 'y'], points: [], none: true });
  assert.deepEqual(sys('solve(x^2 + y^2 = 1, 2x^2 + 2y^2 = 2)'), { vars: ['x', 'y'], points: [], infinite: true });
  // infinitely many, periodic: the ones the dense starts cover (|x| ≤ 12), and "more"
  const periodic = sys('solve(y = sin(x), y = 0.5)');
  assert.equal(periodic.more, true);
  assert.ok(periodic.points.every((p) => Math.abs(p[0]) <= 12 && p[1] === 0.5));
  near(periodic.points.find((p) => p[0] > 0)[0], Math.PI / 6);
  // errors are the row's
  assert.match(sys('solve(x^2 + y = 1)'), /as many equations as unknowns/);
  assert.match(sys('solve(x + y < 1)'), /solve takes equations/);
  assert.match(sys('2 + solve(x = 1)'), /a row of its own/);
  assert.match(sys('solve(x = 1) + 2'), /Nothing can come after/);
  assert.match(sys('solve(3 = 3)'), /Nothing to solve for/);
  assert.match(sys('solve(L x = 1)', ['L = [1, 2]']), /numbers, not lists/);
  assert.match(sys('solve = 3'), /built-in name/);
  // the editor: LaTeX both ways; and an equation like sqrt(x) = y is not a definition of sqrt (it showed s·q·r·t(x) = y)
  assert.equal(M.toLatex('solve(2x + y = 5, x - y = 1)'), '\\operatorname{solve}\\left(2x+y=5,x-y=1\\right)');
  assert.equal(M.fromLatex('\\operatorname{solve}\\left(2x+y=5,x-y=1\\right)'), 'solve(2x+y=5,x-y=1)');
  assert.equal(M.toLatex('sqrt(x) = y'), '\\sqrt{x}=y');
  assert.equal(M.toLatex('sin(x) = cos(y)'), '\\sin\\left(x\\right)=\\cos\\left(y\\right)');
  // a curve system stays quick (the search stops starting points after 150 ms)
  const t0 = Date.now();
  sys('solve(x^2 + y^2 + z^2 = 3, x + y + z = 3, x - y = 0)');
  assert.ok(Date.now() - t0 < 1000);
});

test('exact forms with two square roots, (a√s + b√t)/q; a system in x and y gives dots for the graph (1.70.0)', () => {
  const E = M.exactForm;
  const r = Math.sqrt;
  assert.equal(E(Math.cos(Math.PI / 12)), '(sqrt(2) + sqrt(6))/4', 'cos 15°');
  assert.equal(E(Math.sin(Math.PI / 12)), '(sqrt(6) - sqrt(2))/4', 'sin 15°: the positive term first');
  assert.equal(E(Math.sin((5 * Math.PI) / 12)), '(sqrt(2) + sqrt(6))/4');
  assert.equal(E(Math.cos((7 * Math.PI) / 12)), '(sqrt(2) - sqrt(6))/4');
  assert.equal(E(1 / (r(3) + r(2))), 'sqrt(3) - sqrt(2)');
  assert.equal(E(-r(2) - r(3)), '-sqrt(2) - sqrt(3)', 'both negative: the smaller root first');
  assert.equal(E(2 * r(3) - r(2)), '2sqrt(3) - sqrt(2)');
  assert.equal(E((3 * r(5) - 2 * r(7)) / 11), '(3sqrt(5) - 2sqrt(7))/11');
  assert.equal(E(r(6) / 2 + r(2) / 2), '(sqrt(2) + sqrt(6))/2');
  // a simpler form wins: one root, or a whole number and a root
  assert.equal(E(Math.tan(Math.PI / 12)), '2 - sqrt(3)');
  assert.equal(E(r(2) + r(8)), '3sqrt(2)');
  // none: a root over 30, three terms, a coefficient over 6, a near miss
  for (const v of [r(2) + r(31), r(2) + r(3) + r(5), 1 + r(2) + r(3), 7 * r(2) + r(3), Math.cos(Math.PI / 12) + 1e-9, 1234.5 * r(2)]) assert.equal(E(v), null, String(v));
  // random decimals don't pass for one (a fixed seed)
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let found = 0;
  for (let i = 0; i < 300; i++) if (E((rand() - 0.5) * 40)) found++;
  assert.equal(found, 0);
  // the answer is remembered: the same number again costs next to nothing
  const t0 = performance.now();
  for (let i = 0; i < 1000; i++) E(0.123456789123);
  assert.ok(performance.now() - t0 < 50);
  assert.equal(E('1/3'), null);

  // solve(…) in x and y with solutions is a 'points' row (dots on the graph), keeping its system for the chips
  const last = (t) => M.evaluate([{ text: t }])[0];
  const xy = last('solve(x^2 + y^2 = 25, y = x + 1)');
  assert.equal(xy.kind, 'points');
  assert.deepEqual(xy.points, [[-4, -3], [3, 4]]);
  assert.deepEqual(xy.system, { vars: ['x', 'y'], points: [[-4, -3], [3, 4]] });
  assert.equal(last('solve(2x + y = 5, x - y = 1)').kind, 'points');
  // no dots: other names, three unknowns, no solution, infinitely many
  for (const t of ['solve(p + q = 1, p - q = 0)', 'solve(x + y + z = 6, 2x - y + z = 3, x + 2y - z = 2)', 'solve(x + y = 1, 2x + 2y = 3)', 'solve(x + y = 1, 2x + 2y = 2)', 'solve(y = 2, z = 3)']) {
    assert.equal(last(t).kind, 'system', t);
  }
});

test('solutions are remembered by what the row reads: worked out again only when that changes (1.71.0)', () => {
  const ev = (rows, opts) => M.evaluate(rows.map((text, i) => ({ id: i, text })), opts);
  const sols = (rows, opts) => ev(rows, opts).map((r) => r.solutions || r.system || null);
  const sheet = ['a = 2', 'x^5 - 3x + a = 1', 'sin(x) = 0.3', 'solve(x^2 + y^2 = 25, y = x + 1)', 'x^2 < a', 'solve(p + q = a, p - q = 1)'];
  let t0 = performance.now();
  const first = sols(sheet);
  const cold = performance.now() - t0;
  t0 = performance.now();
  const again = sols(sheet);
  const warm = performance.now() - t0;
  assert.deepEqual(again, first);
  assert.ok(warm < cold / 3, `again ${warm.toFixed(2)} ms, first ${cold.toFixed(2)} ms`);
  // what a row gets is its own copy: changing it changes nothing next time
  again[2].values.push(99);
  again[3].points.length = 0;
  assert.deepEqual(sols(sheet), first);
  // a slider the row reads: new solutions; rows that don't read it keep theirs
  const moved = sols(['a = 3', ...sheet.slice(1)]);
  assert.deepEqual(moved[4].pieces.map((p) => [p.lo, p.hi].map((v) => Math.abs(v).toFixed(12))), [['1.732050807569', '1.732050807569']]);
  assert.deepEqual(moved[5].points, [[2, 1]]);
  assert.deepEqual(moved[2], first[2]);
  assert.notDeepEqual(moved[1].values, first[1].values);
  // through a function, its restriction, a fit, the angle unit and a random seed
  assert.deepEqual(sols(['f(x) = x^2 - 4', '0 = f(x)'])[1].values, [-2, 2]);
  assert.deepEqual(sols(['f(x) = x^2 - 9', '0 = f(x)'])[1].values, [-3, 3]);
  assert.deepEqual(sols(['f(x) = x {x > 0}', 'f(x) = x^2 - 4', '0 = f(x)'])[2], null, 'a name defined twice: an error, not a remembered answer');
  assert.deepEqual(sols(['g(x) = x - 1 {x > 0}', '0.5 = g(x)'])[1].values, [1.5]);
  assert.deepEqual(sols(['g(x) = x - 1 {x > 2}', '0.5 = g(x)'])[1].values, []);
  const fit = (ys) => sols(['x_1 = [1, 2, 3]', `y_1 = [${ys}]`, 'y_1 ~ m x_1', 'm x = 1'])[3].values[0];
  assert.ok(Math.abs(fit('2, 4, 6') - 0.5) < 1e-9 && Math.abs(fit('3, 6, 9') - 1 / 3) < 1e-9, 'a fitted m read by the row');
  const deg = (angle) => sols(['sin(x) = 0.5'], { angle })[0].values.filter((v) => v > 0)[0];
  assert.ok(Math.abs(deg('rad') - Math.PI / 6) < 1e-9 && Math.abs(deg('deg') - 30) < 1e-9);
  const rnd = (seed) => M.evaluate([{ id: 2, text: 'x^2 = 1 + random()', seed }])[0].solutions.values[1];
  assert.notEqual(rnd(1), rnd(2));
  // a name that can't be read (it depends on itself): no memo, the row solves as it always did
  assert.doesNotThrow(() => ev(['b = b + 1', 'x^2 = b']));
  // (found while testing) a function with a restriction isn't taken for its polynomial: before, 3 = g(x) listed −2 and
  // g(x) < 3 found nothing
  assert.deepEqual(sols(['g(x) = x^2 - 1 {x > 0}', '3 = g(x)'])[1].values, [2]);
  assert.deepEqual(sols(['g(x) = x^2 - 1 {x > 0}', 'h(x) = 2g(x)', '6 = h(x)'])[2].values, [2], 'through another function');
  assert.deepEqual(sols(['g(x) = x^2 - 1 {x > 0}', 'g(x) < 3'])[1].pieces, [{ lo: 0, hi: 2, loIn: false, hiIn: false }]);
  assert.equal(sols(['g(x) = x^2 + 1 {x > 0}', '0 = g(x)'])[1].complex, undefined, 'no complex pairs either');
  assert.deepEqual(sols(['g(x) = x^2 - 1', '3 = g(x)'])[1].values, [-2, 2], 'without a restriction it still is a polynomial');
});

test('the editor round trip, text → LaTeX → text, keeps the value: fixes found by fuzzing the row language (1.71.0)', () => {
  const back = (t) => M.fromLatex(M.toLatex(t));
  const value = (t, x = 2) => {
    const r = M.evaluate([{ id: 0, text: 'k = 0.5' }, { id: 1, text: 'b = 2' }, { id: 2, text: t }])[2];
    return r.kind === 'value' ? r.value : r.fn ? r.fn(x) : `${r.kind}: ${r.message}`;
  };
  // an exponent in braces is bracketed unless it is one number or one letter: the editor's e^{kx} was e^kx = e^k·x
  assert.equal(M.fromLatex('y=e^{kx}'), 'y=e^(kx)');
  assert.equal(M.fromLatex('y=2^{3x}'), 'y=2^(3x)');
  assert.equal(value(M.fromLatex('y=e^{kx}')), Math.E);
  assert.equal(value(M.fromLatex('y=2^{3x}')), 64);
  for (const [l, t] of [['x^{2}', 'x^2'], ['x^{n}', 'x^n'], ['2^{0.5}', '2^0.5'], ['x_{12}', 'x_12'], ['x^{-1}', 'x^(-1)'], ['x^{ab}', 'x^(ab)']]) assert.equal(M.fromLatex(l), t);
  // a sum or product inside brackets or bars ends at the closing one; a restriction or a piecewise part after it isn't in it
  assert.equal(M.fromLatex('\\sin\\left(\\sum_{n=1}^{3}n\\right)'), 'sin(sum(n, n, 1, 3))');
  assert.equal(M.fromLatex('\\left(\\sum_{n=1}^{3}n\\right)^{2}'), '(sum(n, n, 1, 3))^2');
  assert.equal(M.fromLatex('\\left|\\sum_{n=1}^{3}\\left|n-2\\right|\\right|'), '|sum(|n-2|, n, 1, 3)|');
  assert.equal(M.fromLatex('\\sum_{n=1}^{10}x\\left\\{x<2\\right\\}'), 'sum(x, n, 1, 10){x<2}');
  assert.equal(M.fromLatex('\\left\\{x<2:1,\\sum_{n=1}^{10}2\\right\\}'), '{x<2:1,sum(2, n, 1, 10)}');
  assert.equal(M.fromLatex('\\sin\\left(\\lim_{x\\to 0}x\\right)'), 'sin(lim(x, x, 0))');
  // integrals: d/dx inside, ∫∫ … dxdx, a Σ as the integrand, a command before dx
  assert.equal(M.fromLatex('\\int_{0}^{1}\\frac{d}{dx}x^{2}dx'), 'int(d/dx x^2, x, 0, 1)');
  assert.equal(M.fromLatex('\\int_{0}^{1}\\int_{0}^{1}xydxdy'), 'int(int(xy, x, 0, 1), y, 0, 1)');
  assert.equal(M.fromLatex('\\int_{0}^{1}\\sum_{n=1}^{3}ndx'), 'int(sum(n, n, 1, 3), x, 0, 1)');
  assert.equal(M.toLatex('int(pi, x, 0, 1)'), '\\int_{0}^{1}\\pi dx');
  // text the editor gets back gives the same value
  for (const t of ['int(pi, x, 0, 1)', 'round(sum(n, n, 1, 3))', 'abs(sum(n - 3, n, 1, 3))', 'sum(n, n, 1, 3) b', 'prod(2, k, 1, 3) * (b)',
    'int(sum(n, n, 1, 3), x, 0, 1)', 'int(int(b, x, 0, b), x, 0, b)', 'int(d/dx x^2, x, 0, 1)', '(d/dx x^2) * x', 'sin(1)^b', 'log(100)^b', 'cos(1)^-2',
    'e^(k x)', 'sin(x)^2', 'exp(100 x)']) {
    const [u, v] = [value(back(t)), value(t)];
    assert.ok(typeof v === 'number' && Math.abs(u - v) <= 1e-12 * Math.abs(v), `${t} → ${M.toLatex(t)} → ${back(t)}: ${u} vs ${v}`);
  }
  // sin²(x) style only for a plain whole power
  assert.equal(M.toLatex('sin(x)^2'), '\\sin^{2}\\left(x\\right)');
  assert.equal(M.toLatex('sin(x)^b'), '\\sin\\left(x\\right)^{b}');
});

test('complex numbers: i is the imaginary unit where the sheet does not define it (1.72.0)', () => {
  const rows = (texts, opts) => M.evaluate(texts.map((text, id) => ({ id, text })), opts);
  const cplx = (text, re, im, opts) => {
    const v = value(text, opts);
    assert.ok(v && typeof v === 'object', `${text} → ${M.format(v)}, not complex`);
    near(v.re, re);
    near(v.im, im);
  };
  // arithmetic, powers, Euler; a real result is a plain number (round-off in the other part is dropped)
  cplx('(1 + 2i)(3 - i)', 5, 5);
  cplx('(1 + 2i)/(3 - i)', 0.1, 0.7);
  assert.equal(value('i^2'), -1);
  assert.equal(value('e^(i pi)'), -1);
  assert.equal(value('(1 + i)^8'), 16, 'whole powers multiply exactly');
  assert.equal(M.format(value('e^(i pi/2)')), 'i');
  near(value('i^i'), Math.exp(-Math.PI / 2));
  cplx('sqrt(-4) + i', 0, 3);
  cplx('sqrt(i)', Math.SQRT1_2, Math.SQRT1_2);
  cplx('ln(-1 + 0i)', 0, Math.PI);
  cplx('(-8)^(1/3) + 0i', 1, Math.sqrt(3)); // the principal root in a complex row…
  assert.equal(value('(-8)^(1/3)'), -2); // …the real one in a real row
  assert.ok(Number.isNaN(value('sqrt(-4)')), 'a row without i stays real');
  cplx('sin(i)', 0, Math.sinh(1));
  cplx('asin(2 + 0i)', Math.PI / 2, -Math.log(2 + Math.sqrt(3)));
  assert.equal(value('sum(i^n, n, 0, 3)'), 0);
  // parts: |z|, arg, real, imag, conj (also of real numbers)
  near(value('|3 + 4i|'), 5);
  near(value('arg(1 + i)'), Math.PI / 4);
  near(value('arg(1 + i)', { angle: 'deg' }), 45);
  assert.deepEqual([value('arg(-2)'), value('real(5)'), value('imag(5)'), value('conj(5)')], [Math.PI, 5, 0, 5]);
  // complex definitions, functions with complex arguments, real-valued functions of them
  const r = rows(['z = 3 + 4i', 'z^2', '|z|', 'f(x) = x^2 + 1', 'f(1 + i)', 'g(w) = w + i', 'g(2)', 'real(z) + imag(z)', 'round(z)', '[z]']);
  assert.equal(r[0].kind, 'def');
  assert.equal(String(r[0].value), '3 + 4i', 'copied as row text');
  assert.equal(M.format(r[1].value), '−7 + 24i');
  assert.equal(r[2].value, 5);
  assert.equal(String(r[4].value), '1 + 2i');
  assert.equal(r[5].kind, 'def', 'a function with i in it is a definition, not an error');
  assert.equal(String(r[6].value), '2 + i');
  assert.equal(r[7].value, 7);
  assert.match(r[8].message, /round takes real numbers, not 3 \+ 4i/);
  assert.equal(String(r[9].value), '3 + 4i', 'a list of complex numbers works from 1.73.0 (an error in 1.72.0)');
  // i defined by the sheet, a parameter or a bound variable is a plain name; an undefined name next to i is still offered as a slider
  assert.equal(rows(['i = 3', '2i'])[1].value, 6);
  assert.equal(rows(['f(i) = 2i', 'f(3)'])[1].value, 6);
  assert.deepEqual(value('[i^2 for i = [1...3]]'), [1, 4, 9]);
  assert.equal(value('sum(i, i, 1, 3)'), 6);
  assert.deepEqual(one('q + i').missing, ['q']);
  // curves and equations draw where the value is real
  near(at('y = real(e^(i x))', 1), Math.cos(1));
  const c = one('|x + i y| = 2');
  assert.equal(c.kind, 'implicit');
  near(c.fn(2, 0), 0);
  assert.deepEqual(one('|x + i| = 2').solutions.values.map((v) => Math.round(v * 1e9) / 1e9), [-1.732050808, 1.732050808]);
  assert.match(one('y = x + i').message, /isn’t a real number \(at x = 0\.5 it is 0\.5 \+ i\)/);
  assert.equal(rows(['h(x) = |x + i|', 'y'])[0].kind, 'graph');
  assert.equal(rows(['z = 1 + i', 'x = real(z)'])[1].kind, 'vline');
  assert.match(rows(['z = 1 + i', '(z, 1)'])[1].message, /write \(real\(z\), imag\(z\)\)/);
  // exact forms, as row text that gives the same number back
  for (const [t, e] of [['cos(pi/3) + i sin(pi/3)', '1/2 + sqrt(3)/2i'], ['sqrt(i)', 'sqrt(2)/2 + sqrt(2)/2i'], ['(1 + i)/3', '1/3 + 1/3i'], ['-sqrt(3)/2 i', '-sqrt(3)/2i'], ['sqrt(2) - 1 + (sqrt(2) - 1)i', 'sqrt(2) - 1 + (sqrt(2) - 1)i']]) {
    const v = value(t);
    assert.equal(M.exactItems(v), e, t);
    const w = value(e);
    near(w.re, v.re);
    near(w.im, v.im);
  }
  assert.equal(M.exactItems(value('(1 + 2i)(3 - i)')), null, 'whole parts: the decimal says it all');
  // the editor: the new names and i survive LaTeX and back
  for (const t of ['arg(1+i)', 'real(z)', 'imag(z)', 'conj(z)', '(1+2i)(3-i)', '|x+iy|=2']) assert.equal(M.fromLatex(M.toLatex(t)), t);
  assert.equal(M.fromLatex('\\arg\\left(z\\right)'), 'arg(z)');
  assert.equal(value(M.fromLatex(M.toLatex('e^(i pi)'))), -1);
});

test('complex lists: comprehensions, list functions and settling round-off (1.73.0)', () => {
  const rows = (texts, opts) => M.evaluate(texts.map((text, id) => ({ id, text })), opts);
  const parts = (v) => v.map((z) => (typeof z === 'number' ? [z, 0] : [z.re, z.im]).map((n) => Math.round(n * 1e9) / 1e9 + 0));
  // a list literal, and a list of the fifth roots of unity from a comprehension
  assert.deepEqual(parts(value('[1, i, -1, -i]')), [[1, 0], [0, 1], [-1, 0], [0, -1]]);
  const r = rows(['R = [e^(2 pi i k/5) for k = [1...5]]', '|R|', 'real(R)', 'R^5', 'product(R)', 'length(R)', 'R[2]', 'R + 1', 'total([1, i, 2i])', 'mean([2, 2i])', 'f(x) = x^2', 'f([1, i])', 'reverse([1, i])', 'join([1], [i])']);
  assert.equal(r[0].kind, 'def');
  assert.equal(r[0].value.length, 5);
  assert.deepEqual(r[1].value.map((v) => Math.round(v * 1e9) / 1e9), [1, 1, 1, 1, 1]);
  near(r[2].value[0], Math.cos((2 * Math.PI) / 5));
  assert.ok(r[3].value.every((v) => typeof v === 'number'), 'an imaginary part of round-off below 1e-14 is settled away: z^5 is a plain number');
  assert.equal(M.format(r[3].value), M.format([1, 1, 1, 1, 1]));
  near(r[4].value, 1);
  assert.equal(r[5].value, 5);
  near(r[6].value.re, Math.cos((4 * Math.PI) / 5));
  near(r[7].value[4], 2);
  assert.equal(String(r[8].value), '1 + 3i');
  assert.equal(String(r[9].value), '1 + i');
  assert.deepEqual(r[11].value, [1, -1]);
  assert.deepEqual(parts(r[12].value), [[0, 1], [1, 0]]);
  assert.deepEqual(parts(r[13].value), [[1, 0], [0, 1]]);
  // what isn't supported yet says so
  assert.match(one('sort([1, i])').message, /sort/);
  assert.match(one('[[1, i], [2, 3]]').message, /Lists of lists of complex numbers aren’t supported yet/);
  // a single complex number still settles: e^(2 pi i) is 1
  assert.equal(value('e^(2 pi i)'), 1);
});

test('eig(A): eigenvalues of a real matrix, complex ones too, with exact forms (1.74.0)', () => {
  const rows = (texts) => M.evaluate(texts.map((text, id) => ({ id, text })));
  const parts = (v) => v.map((z) => (typeof z === 'number' ? [z, 0] : [z.re, z.im]).map((n) => Math.round(n * 1e9) / 1e9 + 0));
  assert.deepEqual(value('eig([[2, 1], [1, 2]])'), [1, 3]);
  assert.deepEqual(parts(value('eig([[1, 2], [3, 4]])')), [[(5 - Math.sqrt(33)) / 2, 0], [(5 + Math.sqrt(33)) / 2, 0]].map((p) => p.map((n) => Math.round(n * 1e9) / 1e9)));
  assert.deepEqual(M.exactItems(value('eig([[1, 2], [3, 4]])')), ['(5 - sqrt(33))/2', '(5 + sqrt(33))/2']);
  // complex eigenvalues come in conjugate pairs, lower first; a list with complex items has exact forms too
  assert.deepEqual(parts(value('eig([[0, -1], [1, 0]])')), [[0, -1], [0, 1]]);
  const roots = value('eig([[0, 1, 0], [0, 0, 1], [1, 0, 0]])');
  assert.deepEqual(M.exactItems(roots), ['-1/2 - sqrt(3)/2i', '-1/2 + sqrt(3)/2i', '1']);
  // repeated, defective, zero, a companion matrix, and a row reading another
  assert.deepEqual(value('eig(identity(3))'), [1, 1, 1]);
  assert.deepEqual(value('eig([[2, 1], [0, 2]])'), [2, 2]);
  assert.deepEqual(parts(value('eig([[0, 0, 0, -24], [1, 0, 0, 50], [0, 1, 0, -35], [0, 0, 1, 10]])')), [[1, 0], [2, 0], [3, 0], [4, 0]]);
  const r = rows(['A = [[4, 1], [2, 3]]', 'E = eig(A)', 'total(E)', 'product(E)', 'eig(A) + 1', 'y = eig(A)[2] x']);
  assert.deepEqual(r[1].value, [2, 5]);
  assert.deepEqual([r[2].value, r[3].value], [7, 10]);
  assert.deepEqual(r[4].value, [3, 6]);
  near(at('y = eig([[4, 1], [2, 3]])[2] x', 2), 10);
  // what it takes
  assert.match(one('eig([[1, 2], [3, 4], [5, 6]])').message, /square matrix, not 3×2/);
  assert.match(one('eig(3)').message, /eig takes a matrix/);
  assert.match(one('eig([[1, i], [0, 1]])').message, /eig takes a matrix of real numbers/);
  // checked against trace, det and trace(A²) on random matrices up to 9×9 in development; one here
  const A = [[3, -1, 4, 1], [5, 9, -2, 6], [5, 3, 5, -8], [9, 7, 9, 3]];
  const ev = value(`eig(${JSON.stringify(A)})`).map((z) => (typeof z === 'number' ? [z, 0] : [z.re, z.im]));
  near(ev.reduce((s, [a]) => s + a, 0), 3 + 9 + 5 + 3);
  near(ev.reduce((s, [, b]) => s + b, 0), 0);
  const prod = ev.reduce(([pr, pi], [a, b]) => [pr * a - pi * b, pr * b + pi * a], [1, 0]);
  near(prod[0], value(`det(${JSON.stringify(A)})`));
  // eig is a function name in the editor
  assert.equal(M.fromLatex(M.toLatex('eig(A)')), 'eig(A)');
});

test('the editor round trip: a piecewise after a term inside a sum stays in the sum (1.73.0)', () => {
  const back = (t) => M.fromLatex(M.toLatex(t));
  assert.equal(back('sum(2 {x < 1: 2, k}, k, 1, 3)'), 'sum(2{x<1:2,k}, k, 1, 3)');
  assert.equal(back('sum(d/dx {x < 1: 2, k x}, k, 1, 3)'), 'sum(d/dx {x<1:2,kx}, k, 1, 3)');
  // a restriction (no ":") after the summand still ends it
  assert.equal(back('sum(k x, k, 1, 3) {x > 0}'), 'sum(kx, k, 1, 3){x>0}');
  assert.equal(back('sum(2 {x < 1: 2, k}, k, 1, 3) {x > 0}'), 'sum(2{x<1:2,k}, k, 1, 3){x>0}');
});

test('the editor round trip: more fixes found by fuzzing (1.72.0)', () => {
  const back = (t) => M.fromLatex(M.toLatex(t));
  // exp(10)^e is (e^10)^e, not e^(10^e); a left side in brackets keeps them, so (y) = 3x stays an equation, (a) = x isn't a definition
  assert.equal(back('exp(10)^e'), '(e^10)^e');
  assert.equal(back('(y) = 3x'), '(y)=3x');
  assert.deepEqual(M.evaluate([{ text: back('(a) = x') }])[0].missing, ['a'], 'an equation that reads a (a slider is offered), not a definition of a');
  // the d of normalpdf isn't an integral's d
  assert.equal(back('int(normalpdf(2, -1), x, 0, 2)'), 'int(normalpdf(2,-1), x, 0, 2)');
  near(value(back('int(normalpdf(2, -1), x, 0, 2)')), value('int(normalpdf(2, -1), x, 0, 2)'));
});

test('what students type: ∛, [1..5], asinh/acosh/atanh, trunc, mode, iqr, seq, limit (1.75.0)', () => {
  const rows = (texts) => M.evaluate(texts.map((text, id) => ({ id, text })));
  // ∛ is cbrt; it types as a cube root
  near(value('∛27'), 3);
  near(value('2∛8'), 4);
  assert.equal(M.fromLatex(M.toLatex('∛27')), 'cbrt(27)');
  // two dots are a range, as three are
  assert.deepEqual(value('[1..5]'), [1, 2, 3, 4, 5]);
  assert.deepEqual(value('[1, 3..9]'), [1, 3, 5, 7, 9]);
  assert.deepEqual(value('[5..1]'), [5, 4, 3, 2, 1]);
  // the inverse hyperbolic functions, under all three names
  near(value('asinh(1)'), Math.asinh(1));
  near(value('arcsinh(1)'), Math.asinh(1));
  near(value('arsinh(1)'), Math.asinh(1));
  near(value('arccosh(2)'), Math.acosh(2));
  near(value('artanh(0.5)'), Math.atanh(0.5));
  near(value('sinh(asinh(3))'), 3);
  near(at('y = arctanh(x)', 0.5), Math.atanh(0.5));
  // a real row stays real (acosh(0.5) has no real value); with i they are complex, checked against Python's cmath off the cuts
  assert.ok(Number.isNaN(value('acosh(0.5)')));
  const c = (t) => { const z = value(t); return typeof z === 'number' ? [z, 0] : [z.re, z.im]; };
  const close = ([a, b], [x, y]) => { near(a, x); near(b, y); };
  close(c('asinh(i)'), [0, Math.PI / 2]);
  close(c('acosh(0.5 + 0i)'), [0, Math.PI / 3]);
  close(c('asinh(1 + i)'), [1.0612750619050357, 0.6662394324925153]);
  close(c('acosh(3 - 2i)'), [1.9686379257930964, -0.6061378223872937]);
  close(c('atanh(-1 - i)'), [-0.40235947810852507, -1.0172219678978514]);
  // on a cut, the limit from below on (1, ∞), as asin and acos do (Python's cmath gives the other side for +0i)
  close(c('atanh(2 + 0i)'), [0.5 * Math.log(3), -Math.PI / 2]);
  // trunc goes toward 0
  assert.equal(value('trunc(-2.7)'), -2);
  assert.equal(value('trunc(2.7)'), 2);
  // mode: the most frequent value; a tie lists them all, smallest first
  assert.equal(value('mode(4, 4, 5)'), 4);
  assert.deepEqual(value('mode([1, 1, 2, 2, 3])'), [1, 2]);
  const r = rows(['L = [3, 3, 1, 7, 7, 7]', 'mode(L)', 'iqr(L)', 'quartile(L, 3) - quartile(L, 1)', 'y = mode(L) x']);
  assert.equal(r[1].value, 7);
  assert.equal(r[2].value, r[3].value);
  near(r[4].fn(2), 14);
  assert.equal(value('iqr([1, 2, 3, 4, 5, 6, 7, 8])'), 4);
  assert.equal(value('mode(real([1, i, 1]))'), 1);
  // seq(expression, variable, from, to[, step]) is a list comprehension
  assert.deepEqual(value('seq(n^2, n, 1, 4)'), [1, 4, 9, 16]);
  assert.deepEqual(value('seq(n, n, 1, 10, 3)'), [1, 4, 7, 10]);
  assert.deepEqual(value('seq(x^2, x, 0, 1, 0.5)'), [0, 0.25, 1]);
  near(at('y = total(seq(k x, k, 1, 3))', 2), 12);
  assert.equal(M.fromLatex(M.toLatex('seq(n^2, n, 1, 4)')), '[n^2 for n=[1...4]]');
  assert.match(one('seq(n, n, 1)').message, /seq needs \(expression, variable, from, to\)/);
  assert.match(one('seq(n, 2, 1, 3)').message, /seq needs/);
  // limit is lim
  near(value('limit(sin(x)/x, x, 0)'), 1);
});

test('eigvec(A): eigenvectors as columns in eig(A)’s order; diag; a real eig mixes with matrices (1.76.0)', () => {
  const rows = (texts) => M.evaluate(texts.map((text, id) => ({ id, text })));
  const mat = (t) => value(t).rows;
  // whole numbers where a small multiple makes them whole, first nonzero entry positive
  assert.deepEqual(mat('eigvec([[2, 1], [1, 2]])'), [[1, 1], [-1, 1]]);
  assert.deepEqual(mat('eigvec([[4, 1], [2, 3]])'), [[1, 1], [-2, 1]]);
  assert.deepEqual(mat('eigvec([[2, 0, 0], [0, 3, 4], [0, 4, 9]])'), [[0, 1, 0], [2, 0, 1], [-1, 0, 2]]);
  // otherwise the largest entry is 1
  const P = mat('eigvec([[1, 2], [3, 4]])');
  near(P[0][0], 1);
  near(P[1][0], ((5 - Math.sqrt(33)) / 2 - 1) / 2); // (λ₁ − 1)/2
  near(P[0][1], 2 / ((5 + Math.sqrt(33)) / 2 - 1));
  near(P[1][1], 1);
  // a repeated eigenvalue with enough vectors: a basis of them
  assert.deepEqual(mat('eigvec(identity(3))'), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  assert.deepEqual(mat('eigvec([[3, 0], [0, 3]])'), [[1, 0], [0, 1]]);
  // A P = P diag(eig(A)), and P diag(eig(A)) inv(P) = A: eig of a matrix that doesn't change along a curve stays real now
  const r = rows(['A = [[4, 1], [2, 3]]', 'P = eigvec(A)', 'P * diag(eig(A)) * inv(P)', 'A * P - P * diag(eig(A))', 'E = eig(A)', 'E[2]']);
  r[2].value.rows.flat().forEach((v, k) => near(v, [4, 1, 2, 3][k], 1e-12));
  assert.deepEqual(r[3].value.rows.flat().map((v) => Math.abs(v) < 1e-12), [true, true, true, true]);
  assert.deepEqual(r[4].value, [2, 5]);
  assert.equal(r[5].value, 5);
  // diag both ways
  assert.deepEqual(mat('diag([1, 2, 3])'), [[1, 0, 0], [0, 2, 0], [0, 0, 3]]);
  assert.deepEqual(value('diag([[1, 2], [3, 4]])'), [1, 4]);
  assert.match(one('diag([[1, 2, 3], [4, 5, 6]])').message, /diag needs a square matrix/);
  // other names
  assert.deepEqual(mat('eigenvectors([[5, 4], [1, 2]])'), [[1, 4], [-1, 1]]);
  assert.deepEqual(mat('eigVc([[5, 4], [1, 2]])'), [[1, 4], [-1, 1]]);
  assert.deepEqual(value('eigenvalues([[5, 4], [1, 2]])'), [1, 6]);
  assert.deepEqual(value('eigVl([[5, 4], [1, 2]])'), [1, 6]);
  // what it can't do
  assert.match(one('eigvec([[2, 1], [0, 2]])').message, /eigenvalue 2 is repeated 2 times but has only 1 independent eigenvector/);
  assert.match(one('eigvec([[1, 1, 0], [0, 1, 0], [0, 0, 2]])').message, /can’t be diagonalized/);
  assert.match(one('eigvec([[0, -1], [1, 0]])').message, /complex eigenvalues/);
  assert.match(one('eigvec([[1, 2, 3], [4, 5, 6]])').message, /square matrix, not 2×3/);
  assert.match(one('eigvec([1, 2])').message, /eigvec takes a matrix/);
  // complex eigenvalues still work in eig, and in a curve whose matrix changes with x
  assert.deepEqual(value('eig([[0, -1], [1, 0]])').map((z) => [z.re, z.im]), [[0, -1], [0, 1]]);
  near(at('y = eig([[x, 1], [1, x]])[2]', 2), 3);
  assert.equal(M.fromLatex(M.toLatex('eigvec(A)')), 'eigvec(A)');
});

test('solve(…) of one polynomial equation lists every solution, complex ones in pairs (1.76.0)', () => {
  const sys = (t) => {
    const r = one(t);
    assert.ok(r.kind === 'system' || r.kind === 'points', `${t} → ${r.kind} ${r.message || ''}`);
    return r.system;
  };
  let s = sys('solve(z^3 = 1)');
  assert.deepEqual(s.points, [[1]]);
  assert.equal(s.poly, true);
  assert.equal(s.complex.length, 1);
  near(s.complex[0].re, -0.5);
  near(s.complex[0].im, Math.sqrt(3) / 2);
  s = sys('solve(x^2 = -4)');
  assert.deepEqual(s.points, []);
  assert.ok(!s.none, 'not "no solution": there are two complex ones');
  near(s.complex[0].im, 2);
  s = sys('solve(x^4 = 16)');
  assert.deepEqual(s.points, [[-2], [2]]);
  near(s.complex[0].im, 2);
  s = sys('solve(t^2 + 2t + 5 = 0)');
  assert.deepEqual([s.complex[0].re, s.complex[0].im], [-1, 2]);
  // at any size, as under a row in x (1.67.0)
  s = sys('solve(x^3 = 10^18)');
  assert.deepEqual(s.points, [[1e6]]);
  near(s.complex[0].re, -5e5);
  // a double root once; a linear equation stays the exact elimination; not a polynomial: the search as before
  assert.deepEqual(sys('solve((x - 1)^2 = 0)').points, [[1]]);
  assert.equal(sys('solve(2x = 4)').linear, true);
  assert.equal(sys('solve(e^x = -1)').none, true);
  assert.equal(sys('solve(sin(x) = 0.5)').poly, undefined);
  // sliders are numbers
  const r = M.evaluate([{ id: 0, text: 'a = 4' }, { id: 1, text: 'solve(x^2 + a = 0)' }]);
  near(r[1].system.complex[0].im, 2);
});

test('solve(…) of a polynomial with complex coefficients: z^2 = i, z^3 = −8i (1.77.0)', () => {
  const sys = (t) => {
    const r = one(t);
    assert.equal(r.kind, 'system', `${t} → ${r.kind} ${r.message || ''}`);
    return r.system;
  };
  const parts = (s) => s.roots.map((z) => [z.re, z.im]);
  const close = (got, want) => {
    assert.equal(got.length, want.length);
    got.forEach(([a, b], k) => { near(a, want[k][0], 1e-12); near(b, want[k][1], 1e-12); });
  };
  const h = Math.SQRT1_2;
  // the square roots of i, the cube roots of −8i (De Moivre), sorted by real part
  let s = sys('solve(z^2 = i)');
  assert.deepEqual(s.points, []);
  close(parts(s), [[-h, -h], [h, h]]);
  s = sys('solve(z^3 = -8i)');
  close(parts(s), [[-Math.sqrt(3), -1], [0, 2], [Math.sqrt(3), -1]]);
  assert.equal(s.roots[1].re, 0, 'a real part that is round-off is 0');
  // real roots are listed as usual: z^2 − (1 + i)z + i = (z − 1)(z − i)
  s = sys('solve(z^2 - (1 + i) z + i = 0)');
  assert.deepEqual(s.points, [[1]]);
  close(parts(s), [[0, 1]]);
  close(parts(sys('solve((1 + i) z = 2)')), [[1, -1]]);
  close(parts(sys('solve(z^2 + i z + 2 = 0)')), [[0, -2], [0, 1]]);
  // with a named complex number
  const r = M.evaluate([{ id: 0, text: 'w = 3 + 4i' }, { id: 1, text: 'solve(z^2 = w)' }]);
  close(r[1].system.roots.map((z) => [z.re, z.im]), [[-2, -1], [2, 1]]);
  // real coefficients still give conjugate pairs
  assert.ok(sys('solve(z^4 = -16)').complex);
  assert.equal(sys('solve(z^4 = -16)').roots, undefined);
  // the root finder takes [re, im] pairs: (z − i)² has i twice
  const [z] = M.polyRoots([[-1, 0], [0, -2], [1, 0]]);
  assert.equal(z.m, 2);
  near(z.re, 0, 1e-12);
  near(z.im, 1, 1e-12);
});

test('linregttest, linregtint, anova, ftest: the TI-84’s slope test and interval, one-way ANOVA, two variances (1.77.0)', () => {
  const report = (t) => {
    const r = one(t);
    assert.equal(r.kind, 'value', `${t} → ${r.kind} ${r.message || ''}`);
    return Object.fromEntries(r.report.map((i) => [`${i.name}${i.note ? ` (${i.note})` : ''}`, i.value]));
  };
  // checked against scipy (linregress, f_oneway, f.cdf) on 600 random cases in development, worst relative error 8e-13
  const X = '[1, 2, 3, 4, 5]';
  const Y = '[2, 4.1, 5.9, 8.2, 9.9]';
  let r = report(`linregttest(${X}, ${Y})`);
  near(r.t, 42.10913);
  assert.equal(r.df, 3);
  near(r['p (β ≠ 0)'], 2.9475475e-5);
  near(r['b (slope)'], 1.99);
  near(r['a (intercept)'], 0.05);
  near(r['r²'], 0.99831098114);
  near(value(`linregttest(${X}, ${Y}, 1)`), 1.47377376e-5);
  const [lo, hi] = value(`linregtint(${X}, ${Y}, 95)`);
  near(lo, 1.8396034552);
  near(hi, 2.1403965448);
  r = report('anova([1, 2, 3], [2, 3, 4], [5, 6, 7])');
  assert.equal(r.F, 13);
  near(r['p (all means equal)'], 0.006591796875);
  assert.equal(r['SS (between)'], 26);
  assert.equal(r['MS (within)'], 1);
  r = report('ftest(2.1, 12, 1.4, 15)');
  near(r.F, 2.25);
  near(r['p (σ₁ ≠ σ₂)'], 0.1550953545);
  near(value('ftest([1, 2, 3, 4, 9], [2, 3, 4, 5, 6], 1)'), 0.10876461);
  // the TI-84's names
  near(value(`LinRegTTest(${X}, ${Y})`), 2.9475475e-5);
  near(value('ANOVA([1, 2, 3], [2, 3, 4], [5, 6, 7])'), 0.006591796875);
  // what they need
  assert.match(one('linregttest([1, 1, 1], [1, 2, 3])').message, /every x is the same/);
  assert.match(one('linregttest([1, 2], [1, 2])').message, /at least 3 points/);
  assert.match(one('linregttest([1, 2, 3], [1, 2])').message, /same length/);
  assert.match(one('anova([1, 2, 3])').message, /2–20 arguments/);
  assert.match(one('anova([1], [2])').message, /more numbers than groups/);
  assert.match(one('ftest([1, 2], [3, 3])').message, /no spread/);
  assert.match(one('ftest(1, 2, 3)').message, /ftest takes two lists/);
});

test('an exponent of several bracketed groups keeps its brackets from the editor: e^{(x+1)(x-1)} (1.77.0)', () => {
  // the exponent was written bare when it began with ( and ended with ), as if one group: e^(x+1)(x-1), that is e^(x+1)·(x−1)
  assert.equal(M.fromLatex('e^{\\left(x+1\\right)\\left(x-1\\right)}'), 'e^((x+1)(x-1))');
  assert.equal(M.fromLatex('2^{\\left(1+1\\right)\\left(1+2\\right)}'), '2^((1+1)(1+2))');
  near(value(M.fromLatex('2^{\\left(1+1\\right)\\left(1+2\\right)}')), 64);
  near(value(M.fromLatex(M.toLatex('exp((1 + 1) * 3)'))), Math.exp(6));
  assert.equal(M.fromLatex('e^{\\left(x+1\\right)}'), 'e^(x+1)', 'one group stays as it was');
  assert.equal(M.fromLatex('x^{\\left(2\\right)}'), 'x^2');
});

test('names students try: stats, unique, var, varp, cov, spearman, mad, count, rank, nullspace, proj, TI spellings (1.78.0)', () => {
  const run = (...rows) => M.evaluate(rows.map((text, id) => ({ id, text })));
  // checked against numpy and scipy (np.cov, np.var, spearmanr, matrix_rank) on 700 random cases in development
  const L = '[5, 1, 4, 1, 3]';
  const N = '[2, 0, 9, 1, 3]';
  assert.deepEqual(value(`unique(${L})`), [5, 1, 4, 3]);
  near(value(`var(${L})`), 3.2);
  near(value(`varp(${L})`), 2.56);
  near(value('varp(2, 4, 4, 4, 5, 5, 7, 9)'), 4);
  near(value(`mad(${L})`), 1.44);
  near(value(`cov(${L}, ${N})`), 3.5);
  near(value(`covp(${L}, ${N})`), 2.8);
  near(value(`spearman(${L}, ${N})`), 0.6668859288553503); // scipy.stats.spearmanr, ties averaged
  near(value('spearman([1, 2, 3, 4], [1, 3, 2, 4])'), 0.8);
  assert.equal(value(`count(${L})`), 5);
  // stats: the five-number summary, and n, x̄, s, σ, Σx, Σx² under it
  const [st] = run(`stats(${L})`);
  assert.deepEqual(st.value, [1, 1, 3, 4.5, 5]);
  const items = Object.fromEntries(st.report.map((i) => [i.name, i.value]));
  assert.equal(items.n, 5);
  near(items['x̄'], 2.8);
  near(items.s, Math.sqrt(3.2));
  near(items['σ'], 1.6);
  assert.equal(items['Σx'], 14);
  assert.equal(items['Σx²'], 52);
  // linear algebra
  assert.equal(value('rank([[1, 2, 3], [4, 5, 6], [7, 8, 9]])'), 2);
  assert.equal(value('rank([[1, 2], [2, 4]])'), 1);
  assert.deepEqual(value('nullspace([[1, 2], [2, 4]])').rows, [[2], [-1]]);
  assert.deepEqual(value('kernel([[1, 2, 3], [4, 5, 6], [7, 8, 9]])').rows, [[1], [-2], [1]]);
  assert.match(one('nullspace(identity(3))').message, /only the zero vector.*rank 3/);
  assert.deepEqual(value('proj([1, 2, 3], [1, 1, 1])'), [2, 2, 2]);
  assert.match(one('proj([1, 2], [0, 0])').message, /zero vector/);
  // TI spellings
  assert.equal(value('sgn(-2)'), -1);
  near(value('fPart(-2.7)'), -0.7);
  assert.equal(value('iPart(-2.7)'), -2);
  near(value('fnInt(x^2, x, 0, 1)'), 1 / 3);
  // a word that is no function says so instead of "Undefined variable “r”", with the nearest name
  assert.equal(one('rnak([[1, 2], [2, 4]])').message, '“rnak” isn’t a function Inkwell knows — did you mean rank(…)?');
  assert.equal(one('fact(5)').message, '“fact” isn’t a function Inkwell knows — did you mean factorial(…)?');
  assert.equal(one('arcsec(2)').message, '“arcsec” isn’t a function Inkwell knows — write acos(1/x) instead');
  assert.equal(one('shuffle([1, 2])').message, '“shuffle” isn’t a function Inkwell knows');
  const [, sh] = run('L = [1, 2]', 'shuffle(L)');
  assert.deepEqual(sh.missing, [], 'no slider buttons for s, h, u, f, l, e');
  // products of letters are still products: two letters, or three with x in them, or a known name inside
  assert.equal(one('y = kx(x - 2)').message, 'Undefined variable “k”');
  assert.equal(run('y = sinx(2)')[0].kind, 'graph');
});

test('a Σ, Π or lim whose expression has |…| after a number or letter keeps it from the editor: Σ k|k − 2| (1.78.0)', () => {
  // the bar after k was taken for a closing one, so the editor's Σ k|k − 2| became sum(k, k, 1, 3)·|k − 2|
  assert.equal(M.fromLatex('\\sum_{k=1}^{3}k\\left|k-2\\right|'), 'sum(k|k-2|, k, 1, 3)');
  near(value(M.fromLatex('\\sum_{k=1}^{3}k\\left|k-2\\right|')), 4);
  assert.equal(M.fromLatex('\\sum_{k=1}^{3}2\\left|k-2\\right|+1'), 'sum(2|k-2|, k, 1, 3)+1');
  assert.equal(M.fromLatex('\\prod_{k=1}^{3}\\frac{d}{dx}\\left|x\\right|'), 'prod(d/dx |x|, k, 1, 3)');
  // a bar that closes one the Σ is inside still ends it
  assert.equal(M.fromLatex('\\left|\\sum_{k=1}^{3}k\\right|+1'), '|sum(k, k, 1, 3)|+1');
  assert.equal(M.fromLatex('|\\sum_{k=1}^{3}k|+|x|'), '|sum(k, k, 1, 3)|+|x|');
});

test('d^2/dx^2 is the second derivative (d^3/dx^3 … up to 9); it comes back from the editor as typed (1.79.0)', () => {
  near(at('d^2/dx^2 x^3', 2), 12);
  near(at('d^3/dx^3 (x^4)', 1), 24);
  near(at('y = d^2/dx^2 e^(2x)', 0), 4);
  const rows = M.evaluate([{ text: 'f(x) = sin x' }, { text: 'y = d^2/dx^2 f(x)' }]);
  near(rows[1].fn(1), -Math.sin(1));
  assert.equal(M.fromLatex('\\frac{d^{2}}{dx^{2}}x^{3}'), 'd^2/dx^2 x^3');
  assert.equal(M.fromLatex('\\frac{d^2}{dt^2}\\sin t'), 'd^2/dt^2 sin t');
  assert.equal(M.fromLatex(M.toLatex('d^2/dx^2 (x+1)^3')), 'd^2/dx^2 (x+1)^3');
  // two d/dx typed one after the other stay two
  assert.equal(M.fromLatex(M.toLatex('d/dx d/dx x^3')), 'd/dx (d/dx x^3)');
  assert.match(M.typeset('d^2/dx^2 x^3'), /<mfrac><msup><mi>d<\/mi><mn>2<\/mn><\/msup><mrow><mi>d<\/mi><msup><mi>x<\/mi><mn>2<\/mn><\/msup><\/mrow><\/mfrac>/);
  assert.equal(one('d^2/dx^3 x^3').message, 'Write the same power on d and dx: d^2/dx^2');
  // a slider called d is still d
  assert.equal(M.evaluate([{ text: 'd = 3' }, { text: 'd^2/2' }])[1].value, 4.5);
});

test('a limit that reads none of the row’s names is worked out once: y − 1 = lim(lim(7, x, 1), x, 0) is quick (1.79.0)', () => {
  const t0 = Date.now();
  const [r] = M.evaluate([{ text: 'y - 1 = lim(lim(7, x, 1), x, 0)' }]);
  assert.ok(Date.now() - t0 < 500, `took ${Date.now() - t0} ms`);
  assert.deepEqual(r.solutions.values, [8]);
  // a limit that does read x is still worked out at each x
  near(at('lim((x + h)^2 - x^2, h, 0) + x', 2), 2);
  near(at('lim(((x + h)^2 - x^2)/h, h, 0)', 3), 6);
});

test('sums to ∞: Σ 1/n² = π²/6, alternating, two-sided, products; ∞ when it grows, and why when it can’t settle (1.79.0)', () => {
  const v = (t) => one(t).value;
  near(v('sum(1/n^2, n, 1, inf)'), Math.PI ** 2 / 6, 1e-14);
  assert.equal(M.exactForm(v('sum(1/n^2, n, 1, inf)')), 'pi^2/6');
  assert.equal(M.exactForm(v('sum(1/(2n - 1)^2, n, 1, inf)')), 'pi^2/8');
  assert.equal(M.exactForm(v('sum((-1)^(n+1)/n, n, 1, inf)')), 'ln(2)');
  assert.equal(M.exactForm(v('sum((-1)^n/(2n + 1), n, 0, inf)')), 'pi/4');
  near(v('sum(1/n!, n, 0, inf)'), Math.E, 1e-15);
  near(v('sum(ln(n)/n^2, n, 1, inf)'), 0.9375482543158437, 1e-13); // −ζ′(2): mpmath's nsum gets this one wrong (0.93697)
  near(v('sum(1/n^1.01, n, 1, inf)'), 100.57794333849678, 1e-11);
  near(v('sum((-1)^n/ln(n), n, 2, inf)'), 0.9242998972229388, 1e-13);
  near(v('sum(0.9999^n, n, 0, inf)'), 10000, 1e-12);
  near(v('sum(e^(-n^2), n, -inf, inf)'), 1.772637204826652, 1e-14);
  near(v('sum(1/n^2, n, -inf, -1)'), Math.PI ** 2 / 6, 1e-14);
  near(v('prod(1 - 1/n^2, n, 2, inf)'), 0.5, 1e-13);
  assert.equal(M.exactForm(v('prod(4n^2/(4n^2 - 1), n, 1, inf)')), 'pi/2'); // Wallis
  // a slider in the term; a function of its own variable, called with a number
  near(M.evaluate([{ text: 'a = 0.5' }, { text: 'sum(a^n, n, 0, inf)' }])[1].value, 2);
  near(M.evaluate([{ text: 'z(s) = sum(1/n^s, n, 1, inf)' }, { text: 'z(4)' }])[1].value, Math.PI ** 4 / 90, 1e-14);
  // growing without end is ∞; what can't settle says why
  assert.equal(v('sum(1/n, n, 1, inf)'), Infinity);
  assert.equal(v('sum(-sqrt(n), n, 1, inf)'), -Infinity);
  assert.equal(v('prod(1 + 1/n, n, 1, inf)'), Infinity);
  assert.equal(one('sum((-1)^n, n, 0, inf)').message, 'This sum doesn’t settle: its terms don’t go to 0');
  assert.equal(one('sum((1 + 1/n)(-1)^n, n, 1, inf)').message, 'This sum doesn’t settle: its terms don’t go to 0');
  assert.match(one('sum(1/(n ln(n)), n, 2, inf)').message, /too slowly/);
  assert.equal(one('sum(1/n, n, 0, inf)').message, 'The term at n = 0 is infinite');
  assert.equal(one('sum(sqrt(n - 5), n, 1, inf)').message, 'The term at n = 1 isn’t defined');
  assert.match(one('prod(n - 3, n, 1, inf)').message, /factors above 0/);
  assert.match(one('sum([1, 2]/n^2, n, 1, inf)').message, /numbers/);
  assert.match(one('sum(i^n/2^n, n, 0, inf)').message, /real numbers only/);
  // on a curve: each point is a sum (2^11 terms at most); outside where it settles, nothing is drawn
  const ex = M.evaluate([{ text: 'y = sum(x^n/n!, n, 0, inf)' }])[0];
  near(ex.fn(1.5), Math.exp(1.5), 1e-14);
  const geo = M.evaluate([{ text: 'y = sum(x^n, n, 0, inf)' }])[0];
  near(geo.fn(0.99), 100, 1e-10);
  assert.ok(Number.isNaN(geo.fn(-1.5)), 'Σ (−1.5)ⁿ has no value');
  assert.equal(geo.fn(1.5), Infinity);
  const zeta = M.evaluate([{ text: 'y = sum(1/n^x, n, 1, inf)' }])[0];
  near(zeta.fn(2), Math.PI ** 2 / 6, 1e-12);
  // the editor's Σ with ∞
  assert.equal(M.fromLatex('\\sum_{n=1}^{\\infty}\\frac{1}{n^2}'), 'sum(1/n^2, n, 1, inf)');
  assert.equal(M.toLatex('sum(1/n^2, n, 1, inf)'), '\\sum_{n=1}^{\\infty}\\frac{1}{n^{2}}');
});

test('found by fuzzing: ||Σ π|| and log(x, 7b) come back from the editor as they were (1.79.0)', () => {
  // \left| and \right| say which way they face, so the Σ's summand stops at the first closing one
  assert.equal(M.fromLatex(M.toLatex('y = ||sum(pi, n, 1, 3)||')), 'y=||sum(pi, n, 1, 3)||');
  assert.equal(M.fromLatex('\\left|\\left|\\sum_{n=1}^{3}\\pi\\right|\\right|'), '||sum(pi, n, 1, 3)||');
  assert.equal(M.fromLatex('\\sum_{k=1}^{3}k\\left|k-2\\right|'), 'sum(k|k-2|, k, 1, 3)');
  assert.equal(M.fromLatex('\\left|\\sum_{k=1}^{3}k\\right|+\\left|x\\right|'), '|sum(k, k, 1, 3)|+|x|');
  // a subscript base whatever the brackets inside: log_{7b}(round(x, inv(e))) stayed log_7b(…) (one level of brackets only)
  assert.equal(M.fromLatex('\\log_{2b}\\left(\\operatorname{round}\\left(x,\\operatorname{inv}\\left(e\\right)\\right)\\right)'), 'log(round(x,inv(e)), 2b)');
  assert.equal(M.fromLatex(M.toLatex('log(round(x, inv(e)), 7b)')), 'log(round(x,inv(e)), 7b)');
  // a decimal in the base: log_{0.5x}(2.5) came back as log(x, 0.5)(2.5) (1.82.0, fuzz seed 94)
  assert.equal(M.fromLatex(M.toLatex('log(|2.5|, 0.5x)')), 'log(|2.5|, 0.5x)');
  assert.equal(M.fromLatex(M.toLatex('log(3, 2.5)')), 'log(3, 2.5)');
  assert.equal(M.fromLatex('\\log_{2}\\left(\\log_{3}\\left(\\left(x\\right)\\right)\\right)'), 'log(log((x), 3), 2)');
});

test('found by fuzzing: exp(a)! and a Σ inside [… for k = L] come back from the editor as they were (1.83.0)', () => {
  // exp(a) is written e^{a}; e^{a}! reads as e^(a!), so the factorial's operand gets brackets (seed 102)
  assert.equal(M.toLatex('exp(a)!'), '\\left(e^{a}\\right)!');
  assert.equal(M.fromLatex(M.toLatex('exp(2)!')), '(e^2)!');
  near(value(M.fromLatex(M.toLatex('exp(2)!'))), value('exp(2)!'), 1e-12);
  assert.equal(M.fromLatex(M.toLatex('e^2!')), 'e^(2!)'); // a factorial in the exponent stays there
  // the `for` of a comprehension ends a Σ's summand: it was [sum(i for k, n, 1, 3)=[0...-1]] (seed 102)
  assert.equal(M.fromLatex(M.toLatex('seq(sum(n, n, 1, k), k, 1, 3)')), '[sum(n, n, 1, k) for k=[1...3]]');
  assert.deepEqual(one('[sum(n, n, 1, k) for k=[1...3]]').value, [1, 3, 6]);
  assert.equal(M.fromLatex(M.toLatex('[prod(n, n, 1, k) + 1 for k = [1...4]]')), '[prod(n, n, 1, k)+1 for k=[1...4]]');
});

test('slope fields: dy/dx = f(x, y), y′ = …; y(a) = b under one is the solution through (a, b) (1.80.0)', () => {
  const ev = (...texts) => M.evaluate(texts.map((text, id) => ({ id, text })));
  for (const t of ['dy/dx = x - y', "y' = x - y", 'y′ = x - y', '(dy)/(dx) = x - y', 'dy / dx = x - y']) {
    const r = one(t);
    assert.equal(r.kind, 'field', `${t} → ${r.kind} ${r.message || ''}`);
    near(r.fn(1, 3), -2);
  }
  near(one('dy/dx = 2').fn(5, -7), 2); // a constant slope is a field too
  // solutions, against the exact ones
  let [, s] = ev("y' = y", 'y(0) = 1');
  assert.equal(s.kind, 'graph');
  assert.deepEqual(s.ivp, [0, 1]);
  near(s.fn(1), Math.E, 1e-8);
  near(s.fn(-1), 1 / Math.E, 1e-8);
  near(s.fn(0.5), Math.exp(0.5), 1e-8); // between steps: the method's interpolant, not a cubic
  near(s.fn(0), 1, 0);
  [, s] = ev('dy/dx = x - y', 'y(0) = 1');
  for (const x of [-3, -0.4, 0.7, 2.5, 9]) near(s.fn(x), x - 1 + 2 * Math.exp(-x), 1e-8);
  [, s] = ev('dy/dx = -x/y', 'y(0) = 2'); // the top half of a circle, ending where the slope goes vertical
  near(s.fn(1.2), Math.sqrt(4 - 1.44), 1e-7);
  assert.ok(Number.isNaN(s.fn(2.5)) && Number.isNaN(s.fn(-2.5)));
  [, s] = ev('dy/dx = y^2', 'y(0) = 1'); // 1/(1 − x) blows up at x = 1
  near(s.fn(0.999), 1000, 1e-6);
  assert.ok(Number.isNaN(s.fn(1.5)));
  near(s.fn(-3), 0.25, 1e-8);
  // the nearest field above; sliders in the field and in the starting point
  const rs = ev('k = 2', 'dy/dx = k y', 'y(0) = 1', 'a = 1', 'dy/dx = 3', 'y(a) = 1', 'y(pi) = 0');
  near(rs[2].fn(1), Math.exp(2), 1e-8);
  near(rs[5].fn(3), 7, 1e-12);
  assert.deepEqual(rs[5].ivp, [1, 1]);
  near(rs[6].fn(0), -3 * Math.PI, 1e-12);
  // y(2) under a solution is its value there; lists too; to the 10 digits shown
  const vs = ev('dy/dx = y', 'y(0) = 1', 'y(1)', 'y([0, -5])', 'k = y(0.5)', 'y = y(x) + 1', 'y(x + 1) = 3');
  near(vs[2].value, Math.E, 1e-11);
  near(vs[3].value[1], Math.exp(-5), 1e-9);
  near(vs[4].value, Math.exp(0.5), 1e-11);
  near(vs[5].fn(1), Math.E + 1, 1e-11);
  assert.equal(vs[6].kind, 'implicit'); // y is a variable here: y·(x + 1) = 3
  assert.equal(vs[6].solutions, undefined);
  assert.match(one('y(2)').message, /value of a solution/);
  // found on the way (1.80.0): x(y + 1) = 3 is a curve in x and y, not an equation in y alone
  assert.equal(one('x(y + 1) = 3').solutions, undefined);
  assert.deepEqual(one('x(2) = 4').solutions.values, [2]);
  // what isn't one
  assert.match(one('y(0) = 1').message, /slope field/);
  assert.match(ev('dy/dx = 1/x', 'y(0) = 1')[1].message, /isn’t defined at \(0, 1\)/);
  assert.match(ev('dy/dx = q +', 'y(0) = 1')[1].message, /slope field above has an error/);
  assert.match(ev('dy/dx = x {x > 0}', 'y(0) = 1')[1].message, /slope field above has an error/);
  assert.match(ev('dy/dx = [1, 2] y', 'y(0) = 1')[1].message, /slope field above has an error|list/);
  assert.deepEqual(one('dy/dx = k y').missing, ['k']);
  assert.match(one('dy/dx =').message, /Nothing after/);
  assert.equal(ev('y(t) = t^2')[0].kind, 'def'); // still a function y of t: t is defined nowhere
  assert.equal(one('y(x) = x^2').kind, 'graph');
  assert.equal(one('y = x^2').kind, 'graph');
  assert.notEqual(one('y(2x) = 3').kind, 'graph');
  // fast: a whole screen of a solution, both ways from its start
  [, s] = ev('dy/dx = sin(x y) + cos(x)', 'y(0) = 1');
  const t0 = performance.now();
  for (let x = -20; x <= 20; x += 0.02) s.fn(x);
  assert.ok(performance.now() - t0 < 400, `took ${performance.now() - t0} ms`);
  // typeset and round trips through the editor's LaTeX
  assert.equal(M.toLatex('dy/dx = x - y'), '\\frac{dy}{dx}=x-y');
  assert.equal(M.toLatex("y' = y"), "y'=y");
  assert.equal(one(M.fromLatex('\\frac{dy}{dx}=x-y')).kind, 'field');
  assert.equal(M.fromLatex(M.toLatex('y(0) = 1')).replace(/\s/g, ''), 'y(0)=1');
  assert.match(M.typeset('dy/dx = x - y'), /<mfrac><mrow><mi>d<\/mi><mi>y<\/mi><\/mrow>/);
  assert.match(M.typeset("y' = y"), /′/);
  assert.ok(M.typeset('y(0) = 1'));
});

test('Euler’s method: euler(X, n) under a solution’s start, with its steps and the solution to compare (1.81.0)', () => {
  const ev = (...texts) => M.evaluate(texts.map((text, id) => ({ id, text })));
  // dy/dx = x + y, y(0) = 1: two steps of 0.5 give 1.5 then 2.5; the solution 2eˣ − x − 1 is 2e − 2 at 1
  const r = ev('dy/dx = x + y', 'y(0) = 1', 'euler(1, 2)', 'euler(1, 100000)', 'euler(-1, 4)', 'euler(1, 3) + 1', 'k = euler(1, 2)');
  near(r[2].value, 2.5, 1e-15);
  assert.deepEqual(r[2].report.map((i) => [i.name, i.value]), [['h', '0.5'], ['y(0.5)', '1.5'], ['y(1)', '2.5'], ['the solution’s y(1)', '3.4365637']]);
  near(r[3].value, 2 * Math.E - 2, 1e-4); // Euler's error shrinks like h
  assert.ok(Math.abs(r[3].value - (2 * Math.E - 2)) > 1e-6);
  let y = 1;
  for (let k = 0; k < 4; k++) y += -0.25 * (-0.25 * k + y); // to the left, h = −0.25
  near(r[4].value, y, 1e-14);
  assert.equal(r[3].report.filter((i) => i.name === '…').length, 1, 'a long run lists its first steps and last two');
  assert.equal(r[3].report.length, 1 + 8 + 1 + 2 + 1);
  near(r[5].value, 74 / 27 + 1, 1e-14); // used in an expression: 4/3, 17/9, 74/27
  near(r[6].value, 2.5, 1e-15);
  // errors
  assert.match(one('euler(2, 2)').message, /start/);
  assert.match(ev('dy/dx = y', 'y(0) = 1', 'euler(1, 0.5)')[2].message, /whole number/);
  assert.match(ev('dy/dx = y', 'y(0) = 1', 'euler(1)')[2].message, /2 arguments|how many steps/);
  assert.equal(M.fromLatex(M.toLatex('euler(2, 4)')).replace(/\s/g, ''), 'euler(2,4)');
});

test('Riemann sums: leftsum, rightsum, midsum, trapsum (and GeoGebra’s names), with Δx, the integral and the parts to draw (1.82.0)', () => {
  const ev = (...texts) => M.evaluate(texts.map((text, id) => ({ id, text })));
  // x² on [0, 2] in 4 parts: heights 0, ¼, 1, 9/4 (left), ¼, 1, 9/4, 4 (right); Δx = ½
  assert.equal(value('leftsum(x^2, 0, 2, 4)'), 1.75);
  assert.equal(value('rightsum(x^2, 0, 2, 4)'), 3.75);
  assert.equal(value('midsum(x^2, 0, 2, 4)'), 2.625);
  assert.equal(value('trapsum(x^2, 0, 2, 4)'), 2.75);
  assert.equal(value('LeftSum(x^2, 0, 2, 4)'), 1.75);
  assert.equal(value('TrapezoidalSum(x^2, 0, 2, 4)'), 2.75);
  assert.equal(value('MidpointSum(x^2, 0, 2, 4)'), 2.625);
  near(value('leftsum(t^3, t, 0, 1, 10)'), 0.2025, 1e-14); // a named variable
  near(value('midsum(x^2, 0, 1, 100000)'), 1 / 3, 1e-10);
  assert.equal(value('leftsum(x^2, 2, 0, 4)'), -3.75); // backwards: Δx < 0, like an integral
  near(value('trapsum(sin(x), 0, pi, 100)'), 2 - 0.000164496, 1e-6);
  const r = ev('leftsum(x^2, 0, 2, 4)', 'trapsum(x^2, 0, 2, 4)', 'L = rightsum(x, 0, 1, 2)', 'n = 3', 'midsum(x^2, 0, 3, n)', 'leftsum(x^2, 0, 1, 5000)', 'leftsum(x^2, 0, 2, 4) + 1');
  assert.deepEqual(r[0].report.map((i) => [i.name, i.value, !!i.minor]), [['Δx', '0.5', false], ['the integral', '2.6666667', true]]);
  assert.deepEqual(r[0].bars, { kind: 'left', parts: [[0, 0.5, 0, 0], [0.5, 1, 0.25, 0.25], [1, 1.5, 1, 1], [1.5, 2, 2.25, 2.25]] });
  assert.deepEqual(r[1].bars.parts[3], [1.5, 2, 2.25, 4]);
  assert.equal(r[2].kind, 'def');
  assert.equal(r[2].value, 0.75);
  assert.deepEqual(r[2].bars.parts, [[0, 0.5, 0.5, 0.5], [0.5, 1, 1, 1]]);
  assert.equal(r[4].value, 8.75); // midpoints ½, 3⁄2, 5⁄2 with Δx = 1: ¼ + 9⁄4 + 25⁄4
  assert.equal(r[5].bars, undefined, 'more than 2,000 parts: worked out, not drawn');
  assert.equal(r[6].value, 2.75);
  assert.equal(r[6].bars, undefined, 'inside an expression it is just a number');
  // where a bound is x, a curve; d/dx of one says it can't
  assert.equal(at('leftsum(t, t, 0, x, 4)', 2), 1.5);
  assert.match(one('d/dx leftsum(x^2, 0, x, 4)').message, /Riemann/);
  // errors
  assert.match(one('leftsum(x^2, 0, 2, 0)').message, /whole number from 1 to 100,000 \(not 0\)/);
  assert.match(one('leftsum(x^2, 0, 2, 2.5)').message, /whole number/);
  assert.match(one('leftsum(x^2, 0, 2)').message, /leftsum needs \(expression, from, to, how many parts\)/);
  assert.match(one('leftsum(1/x, 0, 1, 4)').message, /isn’t defined at x = 0/);
  assert.match(one('leftsum([1, 2] x, 0, 1, 2)').message, /must be a number/);
  const rs = ev('rightsum(1/x, 0, 1, 4)')[0];
  near(rs.value, 25 / 12, 1e-15);
  assert.deepEqual(rs.report.map((i) => i.name), ['Δx'], 'no integral to compare when it doesn’t settle');
  // the editor shows it as typed
  assert.equal(M.fromLatex(M.toLatex('leftsum(x^2, 0, 2, 4)')).replace(/\s/g, ''), 'leftsum(x^2,0,2,4)');
  assert.equal(M.fromLatex(M.toLatex('trapsum(t^2, t, 0, 2, n)')).replace(/\s/g, ''), 'trapsum(t^2,t,0,2,n)');
});

test('an integral that doesn’t settle says so instead of showing a number (1.82.0)', () => {
  // these used to show 285.68, 7.2 × 10¹²³, 7.67 and 1.26 × 10¹⁷
  for (const text of ['int(1/x, 0, 1)', 'int(1/x^2, 0, 1)', 'int(tan(x), 0, 2)', 'int(sec(x)^2, 0, 2)']) assert.match(one(text).message, /doesn’t settle/, text);
  // hard ones that do settle are unchanged
  near(value('int(1/sqrt(x), 0, 1)'), 2, 1e-9);
  near(value('int(ln(x), 0, 1)'), -1, 1e-9);
  near(value('int(x^(-0.9), 0, 1)'), 10, 1e-8);
  near(value('int(sin(x)^2, 0, 1000)'), 500 - Math.sin(2000) / 4, 1e-8);
  near(value('int(sin(1/x), 0, 1)'), 0.504067, 1e-4);
  near(value('int(e^(-x^2), -inf, inf)'), Math.sqrt(Math.PI), 1e-9);
  // on a curve the point throws, and the graph's safe() makes it a gap
  assert.throws(() => at('int(1/t, t, 0, x)', 1), /doesn’t settle/);
  near(at('int(1/t, t, 1, x)', Math.E), 1, 1e-9);
});

test('polar form: a complex value lists r and θ (exact where it can), and cis(θ) is cos θ + i sin θ (1.83.0)', () => {
  const rep = (text, opts) => one(text, opts).report.map((i) => `${i.name} = ${i.value}`);
  assert.deepEqual(rep('1 + i'), ['r = √2 ≈ 1.4142136', 'θ = π/4 ≈ 0.78539816']);
  assert.deepEqual(rep('3 + 4i'), ['r = 5', 'θ = 0.92729522']);
  assert.deepEqual(rep('-1 - i'), ['r = √2 ≈ 1.4142136', 'θ = −3π/4 ≈ −2.3561945']);
  assert.deepEqual(rep('1/(1 + i)'), ['r = √2/2 ≈ 0.70710678', 'θ = −π/4 ≈ −0.78539816']);
  assert.deepEqual(rep('-2i'), ['r = 2', 'θ = −π/2 ≈ −1.5707963']);
  assert.deepEqual(rep('3 + 4i', { angle: 'deg' }), ['r = 5', 'θ = 53.130102°']);
  assert.deepEqual(rep('1 + i', { angle: 'deg' }), ['r = √2 ≈ 1.4142136', 'θ = 45°']);
  const z = M.evaluate([{ text: 'z = -1 + sqrt(3) i' }])[0];
  assert.equal(z.kind, 'def');
  assert.deepEqual(z.report.map((i) => i.value), ['2', '2π/3 ≈ 2.0943951']);
  // a real result, a list or a matrix gets none
  assert.equal(one('e^(i pi)').report, undefined);
  assert.equal(one('[1, i]').report, undefined);
  // cis
  const c = one('2 cis(pi/3)').value;
  near(c.re, 1, 1e-15);
  near(c.im, Math.sqrt(3), 1e-15);
  const d = one('cis(90)', { angle: 'deg' }).value;
  near(d.im, 1, 1e-15);
  assert.ok(Math.abs(d.re) < 1e-15);
  near(at('y = real(cis(x))', 1), Math.cos(1), 1e-15);
  assert.match(one('cis(x)').message, /isn’t a real number/);
  near(value('abs(3 cis(2))'), 3, 1e-15);
  assert.equal(M.fromLatex(M.toLatex('2 cis(pi/3)')).replace(/\s/g, ''), '2cis((pi)/3)'); // the editor brackets a fraction's top
  near(one(M.fromLatex(M.toLatex('2 cis(pi/3)'))).value.im, Math.sqrt(3), 1e-15);
});

test('second-order equations: y″ = f(x, y, y′) with y(a) = b and y′(a) = c draws the solution (1.85.0)', () => {
  const ev = (...texts) => M.evaluate(texts.map((text, id) => ({ id, text })));
  // y″ = −y through (0, 1) with slope 0 is cos x, to about 12 digits, both ways from the start
  let [eq, s, v] = ev("y'' = -y", 'y(0) = 1', "y'(0) = 0");
  assert.equal(eq.kind, 'ode2');
  assert.equal(s.kind, 'graph');
  assert.deepEqual(s.ivp, [0, 1]);
  assert.equal(v.kind, 'ivp1');
  for (const x of [0.5, 1, Math.PI, -2, 10]) {
    near(s.fn(x), Math.cos(x), 1e-10);
    near(s.fn.slope(x), -Math.sin(x), 1e-10);
  }
  // a damped spring, y′ in the right side: y = e^(−x/4)(cos ωx + sin(ωx)/(4ω)), ω = √(4 − 1/16)
  const w = Math.sqrt(4 - 1 / 16);
  const exact = (x) => Math.exp(-x / 4) * (Math.cos(w * x) + Math.sin(w * x) / (4 * w));
  const rows = ev("y'' = -0.5y' - 4y", 'y(0) = 1', "y'(0) = 0", 'y(2)');
  near(rows[3].value, exact(2), 1e-10);
  // the other ways to write it: y″, d²y/dx² (as the editor writes it), y′ as dy/dx, the start rows in either order
  for (const r of [['y″ = -y', 'y(0) = 0', 'y′(0) = 1'], ['d^2y/(dx^2) = -y', "y'(0) = 1", 'y(0) = 0'], ["y'' = -y + 0 dy/dx", 'y(0) = 0', "y'(0) = 1"]]) {
    const got = ev(...r, 'y(1)');
    near(got[3].value, Math.sin(1), 1e-10, r[0]);
  }
  near(ev("y'' = xy'", 'y(0) = 0', "y'(0) = 1", 'y(1)')[3].value, 1.1949576619, 1e-9); // ∫₀¹ e^(t²/2) dt
  // a slider start
  near(ev('a = 2', "y'' = 0", 'y(0) = 1', "y'(0) = a", 'y(3)')[4].value, 7, 1e-12);
  // what's missing or wrong says so
  const msg = (...r) => ev(...r).map((q) => q.message).filter(Boolean)[0];
  assert.match(msg("y'' = -y", 'y(0) = 1'), /needs a starting slope too/);
  assert.match(msg("y'(0) = 2"), /write y″ = … in a row above it/);
  assert.match(msg('dy/dx = y', 'y(0) = 1', "y'(0) = 2"), /dy\/dx = … needs only y\(a\) = b/);
  assert.match(msg("y'' = -y", 'y(0) = 1', "y'(1) = 0"), /starts at x = 0 and y′\(a\) = c at x = 1/);
  assert.match(msg("y'' = y'' + 1"), /not y″/);
  assert.match(msg("y'' = -y", 'y(0) = 1', "y'(0) = 0", 'euler(1, 4)'), /first-order equation/);
  assert.match(msg("y'' = 1/y", 'y(0) = 0', "y'(0) = 1"), /isn’t defined at x = 0, y = 0, y′ = 1/);
  // a first-order field below starts again: its y(a) = b needs no slope
  const mixed = ev("y'' = -y", 'y(0) = 1', "y'(0) = 0", 'dy/dx = y', 'y(0) = 1', 'y(1)');
  near(mixed[5].value, Math.E, 1e-9);
  // the editor round trip and typesetting
  for (const t of ["y'' = -0.5y' - 4y", "y'(0) = 0", 'd^2y/(dx^2) = -y', "y'' = sin(y')"]) {
    assert.equal(M.fromLatex(M.toLatex(t)).replace(/\s/g, ''), t.replace(/\s/g, ''), t);
  }
  assert.equal(M.toLatex("y'' = -0.5y' - 4y"), "y''=-0.5y'-4y");
  assert.match(M.typeset("y'' = -y"), /<msup><mi>y<\/mi><mo>″<\/mo><\/msup>/);
  assert.match(M.typeset("y'(0) = 1"), /<msup><mi>y<\/mi><mo>′<\/mo><\/msup><mrow><mo>\(<\/mo><mn>0<\/mn>/);
});

test('a + b i written out is flagged `rect`, so its dot stays when b is 0 (1.84.0)', () => {
  const ev = (...texts) => M.evaluate(texts.map((text, id) => ({ id, text })));
  const last = (...texts) => ev(...texts).at(-1);
  // real values of a + b i rows: rect
  for (const t of ['z = a + b i', 'z = a - b i', 'z = a + i b', 'z = (a + b i)', 'z = b i + a', 'a + b i', 'a - b*i']) {
    const r = last('a = 3', 'b = 0', t);
    assert.equal(r.value, 3, t);
    assert.equal(r.rect, true, t);
  }
  assert.equal(one('3 + 0i').rect, true);
  // not written as a + b i: none
  for (const t of ['e^(i pi)', 'abs(3 + 4i)', '(a + b i)^2', 'i^2', 'real(a + b i)', 'a + b']) assert.equal(last('a = 3', 'b = 0', t).rect, undefined, t);
  // a sheet where i is a variable: none
  assert.equal(last('i = 2', 'a = 3', 'b = 0', 'z = a + b i').rect, undefined);
  // a complex value doesn't need it (it is drawn anyway)
  assert.equal(last('a = 3', 'b = 1', 'z = a + b i').rect, undefined);
});

test('y′(X) and y″(X) read a solution’s slope; uppersum and lowersum take the largest and smallest height on each part (1.86.0)', () => {
  const ev = (...texts) => M.evaluate(texts.map((text, id) => ({ id, text })));
  // first order: y′ = x − y, y(0) = 1 is y = x − 1 + 2e^(−x)
  let r = ev('dy/dx = x - y', 'y(0) = 1', "y'(1)", "y''(1)", "y'(x)", "d/dx y'(x)", "y'([0, 1])");
  near(r[2].value, 1 - 2 * Math.exp(-1), 1e-11);
  near(r[3].value, 2 * Math.exp(-1), 1e-9);
  assert.equal(r[4].kind, 'graph');
  near(r[4].fn(2), 1 - 2 * Math.exp(-2), 1e-11);
  near(r[5].fn(2), 2 * Math.exp(-2), 1e-9);
  near(r[6].value[0], -1, 1e-12);
  // second order: y″ = −y, y(0) = 1, y′(0) = 0 is cos x
  r = ev("y'' = -y", 'y(0) = 1', "y'(0) = 0", "y'(1)", "y''(1)", 'a = 2', "y'(a) + y(a)", 'int(y\'(t), t, 0, 1)');
  near(r[3].value, -Math.sin(1), 1e-11);
  near(r[4].value, -Math.cos(1), 1e-11);
  near(r[6].value, -Math.sin(2) + Math.cos(2), 1e-11);
  near(r[7].value, Math.cos(1) - 1, 1e-10);
  // a function named y wins; no solution above says what is missing; y‴ can't be read
  assert.equal(ev('dy/dx = y', 'y(0) = 1', 'y(x) = x^2', "y'(3)")[3].value, 6);
  assert.match(ev("y'(1)")[0].message, /slope of a solution: write dy\/dx = …/);
  assert.match(ev("y'' = -y", 'y(0) = 1', "y'(0) = 0", "y'''(1)")[3].message, /y′ and y″ can be read/);
  // upper and lower sums
  const one = (t) => ev(t)[0];
  assert.equal(one('uppersum(x^2, 0, 2, 4)').value, 3.75);
  assert.equal(one('lowersum(x^2, 0, 2, 4)').value, 1.75);
  near(one('uppersum(sin(x), 0, pi, 2)').value, Math.PI, 1e-14); // the peak at π/2 is a part's end
  near(one('lowersum(x^2 - x, 0, 1, 1)').value, -0.25, 1e-14); // the lowest point is between two samples
  near(one('uppersum(sin(x), 0, 3, 1)').value, 3, 1e-13); // sin's peak inside the part, found by the search
  near(one('UpperSum(1/x, 1, 2, 3)').value, (1 + 0.75 + 0.6) / 3, 1e-15);
  near(one('uppersum(t^3, t, -1, 1, 2)').value, 1, 1e-15);
  assert.equal(one('uppersum(x^2, 2, 0, 4)').value, -3.75); // b < a: Δx < 0
  // the parts carry where each height was found, and the integral lies between the two sums
  const up = one('uppersum(x^2 - x, 0, 1, 2)');
  assert.deepEqual(up.bars.parts, [[0, 0.5, 0, 0, 0], [0.5, 1, 0, 0, 1]]);
  const lo = one('lowersum(x^2 - x, 0, 1, 2)');
  assert.deepEqual(lo.bars.parts.map((q) => q.slice(0, 4)), [[0, 0.5, -0.25, -0.25], [0.5, 1, -0.25, -0.25]]);
  near(lo.bars.parts[0][4], 0.5, 1e-7);
  assert.equal(lo.report.find((q) => q.name === 'the integral').value, '−0.16666667');
  // in a graph row, with a slider, and the errors
  near(ev('y = uppersum(t^2, t, 0, x, 4)')[0].fn(2), 3.75, 1e-14);
  assert.equal(ev('a = 3', 'uppersum(x^2, 0, a, 3)')[1].value, 14);
  assert.match(one('uppersum(1/x, 0, 1, 4)').message, /height isn’t defined at x = 0/);
  assert.match(one('lowersum(x, 0, 1)').message, /lowersum needs \(expression, from, to, how many parts\)/);
  for (const t of ['uppersum(x^2, 0, 2, 4)', 'lowersum(t^3, t, -1, 1, 2)']) assert.equal(M.fromLatex(M.toLatex(t)).replace(/\s/g, ''), t.replace(/\s/g, ''), t);
  // an integral or sum whose parts cancel is 0, not the rounding left over (−2.2 × 10⁻¹⁶ before)
  for (const t of ['int(sin(x), x, 0, 2pi)', 'int(x^3 - x, x, -2, 2)', 'int(cos(x), x, 0, pi)', 'leftsum(sin(x), 0, 2pi, 4)', 'midsum(cos(x), 0, pi, 6)']) assert.equal(one(t).value, 0, t);
  assert.equal(one('trapsum(x^2 - 2x, 0, 3, 3)').report.find((q) => q.name === 'the integral').value, '0');
  near(one('int(x, x, 0, 1e-10)').value, 5e-21, 1e-30); // small but not cancelled: kept
  near(one('int(sin(x) + 1e-9, x, 0, 2pi)').value, 2e-9 * Math.PI, 1e-14);
});

test('integrals to ∞: slow tails, oscillating tails, bumps far out, and the ones that diverge say so (1.87.0)', () => {
  const ev = (...texts) => M.evaluate(texts.map((text, id) => ({ id, text })));
  const v = (t) => ev(t)[0].value;
  const msg = (t) => ev(t)[0].message;
  // tails slower than 1/x² (NaN before 1.87), and the usual ones
  near(v('int(1/x^1.5, x, 1, inf)'), 2, 1e-12);
  near(v('int(x^(-1.1), x, 1, inf)'), 10, 1e-10);
  near(v('int(ln(x)/x^2, x, 1, inf)'), 1, 1e-12);
  near(v('int(e^(-x^2), x, -inf, inf)'), Math.sqrt(Math.PI), 1e-13);
  near(v('int(e^(-x)/sqrt(x), x, 0, inf)'), Math.sqrt(Math.PI), 1e-12);
  near(v('int(ln(x) e^(-x), x, 0, inf)'), -0.5772156649015329, 1e-12);
  near(v('int(x^9 e^(-x), x, 0, inf)'), 362880, 1e-8);
  assert.equal(v('int(x e^(-x^2), x, -inf, inf)'), 0); // the halves cancel
  // oscillating tails: NaN or wrong in the 5th digit before
  near(v('int(sin(x)/x, x, 0, inf)'), Math.PI / 2, 1e-12);
  near(v('int(cos(x)/(1 + x^2), x, 0, inf)'), Math.PI / (2 * Math.E), 1e-12);
  near(v('int(sin(x^2), x, 0, inf)'), Math.sqrt(Math.PI / 8), 1e-11);
  near(v('int(cos(x)/sqrt(x), x, 0, inf)'), Math.sqrt(Math.PI / 2), 1e-9);
  near(v('int(cos(3x)/(1 + x^2), x, -inf, inf)'), Math.PI * Math.exp(-3), 1e-12);
  near(v('int(sin(x/100)/x, x, 0, inf)'), Math.PI / 2, 1e-9);
  // a bump far from where it starts (≈ 0 before)
  for (const [m, s] of [[100, 15], [200, 10], [100, 2], [10, 0.1], [1000, 100]]) near(v(`int(normalpdf(x, ${m}, ${s}), x, -inf, inf)`), 1, 1e-10, `${m}, ${s}`);
  near(v('int(normalpdf(x, 100, 15), x, -inf, 115)'), 0.8413447460685429, 1e-12);
  // divergent: say so (NaN or ∞ before)
  for (const t of ['int(1/x, x, 1, inf)', 'int(sin(x), x, 0, inf)', 'int(1/sqrt(x), x, 1, inf)', 'int(x, x, 0, inf)', 'int(cos(x), x, -inf, inf)', 'int(x sin(x), x, 0, inf)']) {
    assert.match(msg(t), /doesn’t settle: the function doesn’t shrink fast enough toward ∞/, t);
  }
  assert.match(msg('int((sin(x)/x)^2, x, -inf, inf)'), /grows without bound in it or keeps oscillating/); // a known miss: says so
  assert.ok(Number.isNaN(v('int(sqrt(x - 1) e^(-x), x, 0, inf)'))); // not defined below 1: undefined, as on a finite range
  near(v('int(sqrt(x - 1) e^(-x), x, 1, inf)'), Math.sqrt(Math.PI) / (2 * Math.E), 1e-12);
  // on a curve: the Gaussian's running integral
  const g = ev('y = int(e^(-t^2), t, -inf, x)')[0];
  near(g.fn(0), Math.sqrt(Math.PI) / 2, 1e-12);
  near(g.fn(1.5), (Math.sqrt(Math.PI) / 2) * (1 + 0.9661051464753108), 1e-12); // √π/2·(1 + erf 1.5)
});
