const assert = require('node:assert');
const { openInkwell, until } = require('./lib');

async function openCalc(page, rows) {
  const id = await page.evaluate(async (rows) => {
    const n = Store.createNote({ type: 'calc', title: 'Calc test', calc: { v: 2, rows: rows.map((text) => ({ text })) } });
    await Store.put(n);
    await Store.requestOpen(n.id);
    return n.id;
  }, rows);
  await page.waitForSelector('#calcRows .calc-row');
  await page.waitForTimeout(700);
  return id;
}
// World → page point on the graph canvas in the default view (origin in the middle, 40 px per unit).
async function screenOf(page, wx, wy) {
  const r = await page.$eval('#graphCanvas', (c) => c.getBoundingClientRect().toJSON());
  return [r.x + r.width / 2 + wx * 40, r.y + r.height / 2 - wy * 40];
}
const extra = (page) => page.$$eval('#calcRows .row-extra', (r) => r.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
const row = (n) => `#calcRows .calc-row:nth-child(${n})`;
// The row's plain text (what is stored and evaluated), kept in the hidden input.
const text = (page, n) => page.$eval(`${row(n)} .row-input`, (i) => i.value);
const field = (n) => `${row(n)} .row-mq .mq-editable-field`;
const typeIn = async (page, n, keys) => {
  await page.click(`${row(n)} .row-mq`, { position: { x: 4, y: 12 } });
  await page.keyboard.type(keys);
  await page.waitForTimeout(200);
};

module.exports = {
  async 'rows are typeset, derivatives show their exact form, integrals give numbers'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['f(x) = x^3/3 - 2x', "f'(x)", 'd/dx sin(2x)', 'int_0^1 x^2 dx', 'F(x) = int(cos(t), t, 0, x)', 'a = 2', 'sqrt(x+1) + a/2', 'int(e^(-x^2), x, -inf, inf)']);
    assert.equal(await page.$$eval('#calcRows .row-mq .mq-editable-field', (r) => r.length), 9, 'every row is a math editor (8 filled and the empty one)');
    assert.ok((await page.$$eval('#calcRows .mq-fraction', (m) => m.length)) >= 3, 'fractions are drawn as fractions');
    assert.ok(await page.$('#calcRows .mq-sqrt-prefix'), 'roots get a radical');
    assert.ok(await page.$('#calcRows .mq-int'), 'the integral has its sign');
    assert.equal(await text(page, 4), 'int_0^1 x^2 dx', 'opening a note does not rewrite what is stored');
    const out = await extra(page);
    assert.match(out[1], /^=.*x2.*2/, 'f′ shows x² − 2');
    assert.match(out[2], /2cos\(2x\)/, 'd/dx sin(2x) shows 2cos(2x)');
    assert.match(out[3], /0\.3333333333/);
    assert.match(out[7], /1\.772453851/);
    // curves for f, f′, d/dx, and the integral function: the sliders and numbers are not graphed
    assert.equal(await page.$$eval('#calcRows .row-icon.graphable', (r) => r.length), 5, 'the five curves have their colour dot; sliders and plain numbers don’t');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'click into the numerator or denominator and type there'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['y = x^2/4']);
    assert.ok(await page.$(`${row(1)} .mq-fraction`));
    // click the denominator, at its right end, and add to it
    let box = await (await page.$(`${row(1)} .mq-denominator`)).boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await page.keyboard.type('+1');
    await page.waitForTimeout(150);
    assert.equal(await text(page, 1), 'y=x^2/(4+1)', 'it went into the denominator');
    // click the numerator and add there: the + leaves the exponent
    box = await (await page.$(`${row(1)} .mq-numerator`)).boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await page.keyboard.type('+1');
    await page.waitForTimeout(150);
    assert.equal(await text(page, 1), 'y=(x^2+1)/(4+1)', 'it went into the numerator, outside the exponent');
    // the graph follows
    assert.equal(await page.$$eval('#calcRows .row-icon.graphable', (r) => r.length), 1);
    // select everything and delete it
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(150);
    assert.equal(await text(page, 1), '');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'typing looks like Desmos: fractions, brackets, products, decimals and subscripts are all visible as you type'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['']);
    // t/2+x puts the rest in the denominator; → steps out
    await typeIn(page, 1, 't/');
    assert.ok(await page.$(`${row(1)} .mq-fraction`), 'the fraction appears as soon as / is typed');
    assert.ok(await page.$(`${row(1)} .mq-denominator .mq-cursor`), 'the caret waits in the denominator');
    await page.keyboard.type('2+x');
    assert.equal(await text(page, 1), 't/(2+x)');
    assert.match(await page.$eval(`${row(1)} .mq-denominator`, (d) => d.textContent), /2\s*\+\s*x/);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('+1');
    assert.equal(await text(page, 1), 't/(2+x)+1');

    // brackets show both sides the moment you open one
    await page.keyboard.press('Enter');
    await page.keyboard.type('(');
    assert.equal(await page.$$eval(`${row(2)} .mq-paren`, (p) => p.length), 2, 'both brackets are there before you type what is inside');
    await page.keyboard.type('1+2');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('*3');
    assert.equal(await text(page, 2), '(1+2)*3');
    assert.match(await page.$eval(`${row(2)} .mq-editable-field`, (f) => f.textContent), /·/, '* shows as a multiplication dot');
    // decimals and a negative number
    await page.keyboard.press('Enter');
    await page.keyboard.type('2.5-1.25');
    assert.equal(await text(page, 3), '2.5-1.25');
    assert.match(await page.$eval(`${row(3)} .mq-editable-field`, (f) => f.textContent), /2\.5.*1\.25/, 'the periods are visible');
    // 1/2x is 1 over 2x, and a power does not swallow what follows a +
    await page.keyboard.press('Enter');
    await page.keyboard.type('1/2x');
    assert.equal(await text(page, 4), '1/(2x)');
    await page.keyboard.press('Enter');
    await page.keyboard.type('x^2+1');
    assert.equal(await text(page, 5), 'x^2+1');
    await page.keyboard.press('Enter');
    await page.keyboard.type('sqrt');
    await page.keyboard.type('x+1');
    assert.equal(await text(page, 6), 'sqrt(x+1)');
    assert.ok(await page.$(`${row(6)} .mq-sqrt-prefix`));
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a number typed after a letter is a subscript: x1 is the variable x₁'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['']);
    await typeIn(page, 1, 'x1=5');
    assert.equal(await text(page, 1), 'x_1=5');
    assert.match(await page.$eval(`${row(1)} .mq-sub`, (s) => s.textContent), /^1$/, 'the 1 is a subscript');
    assert.equal(await page.$$eval(`${row(1)} .row-slider`, (r) => r.length), 1, 'x₁ = 5 is a variable with a slider');
    await page.keyboard.press('Enter');
    await page.keyboard.type('x1+x12');
    // x12 is not defined yet: the slider chip offers it, and it is a different variable from x1
    assert.equal(await text(page, 2), 'x_1+x_12');
    await page.keyboard.press('Enter');
    await page.keyboard.type('y1');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('+x1');
    assert.equal(await text(page, 3), 'y_1+x_1', 'typing a letter or an operator leaves the subscript');
    // a definition that uses it
    await page.keyboard.press('Enter');
    await page.keyboard.type('x1+1');
    await page.waitForTimeout(200);
    assert.match((await extra(page))[3], /6/, 'x₁ + 1 = 6');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'integrals, derivatives, logs and roots typed the Desmos way'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['']);
    const keys = async (n, list) => {
      await page.click(`${row(n)} .row-mq`, { position: { x: 4, y: 12 } });
      for (const k of list) {
        if (/^(Up|Down|Left|Right)$/.test(k)) await page.keyboard.press(`Arrow${k}`);
        else await page.keyboard.type(k);
      }
      await page.waitForTimeout(150);
    };
    // int gives the sign with boxes for the limits: lower box first, ↑ for the upper, → to the integrand
    await keys(1, ['int', '0', 'Up', '1', 'Right', 'x', '^', '2', 'Right', 'dx']);
    assert.equal(await text(page, 1), 'int(x^2, x, 0, 1)');
    assert.ok(await page.$(`${row(1)} .mq-int`));
    await page.keyboard.press('Enter');
    // d/dx is a fraction too; → steps into the function
    await keys(2, ['d/dx', 'Right', 'x^3']);
    assert.equal(await text(page, 2), 'd/dx x^3');
    await page.keyboard.press('Enter');
    await keys(3, ['log_2', 'Right', '(8)']);
    assert.equal(await text(page, 3), 'log(8, 2)');
    await page.keyboard.press('Enter');
    await keys(4, ['sqrt', 'x+1', 'Right', '+3']);
    assert.equal(await text(page, 4), 'sqrt(x+1)+3');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
    const out = await extra(page);
    assert.match(out[0], /0\.3333/);
    assert.match(out[1], /3x2/, 'the derivative is worked out');
    assert.match(out[2], /3/, 'log base 2 of 8');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'rows move with the keyboard: Enter, up and down, Backspace on an empty row'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['1+1', '2+2']);
    await page.click(`${row(2)} .row-mq`, { position: { x: 4, y: 12 } });
    await page.keyboard.press('ArrowUp');
    await page.keyboard.type('+5');
    assert.equal(await text(page, 1), '1+1+5', 'Up moved to the row above, at its end');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('7');
    assert.equal(await text(page, 3), '7', 'Down reached the empty row at the bottom');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    assert.equal(await page.$$eval('#calcRows .calc-row', (r) => r.length), 3, 'Backspace on an empty last row goes back up, keeping the rows');
    assert.equal(await page.$eval(`${row(2)} .row-input`, (i) => i.value), '2+2');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'element and isotope data in rows: typed live, typeset, and answered'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['']);
    await typeIn(page, 1, 'mass(Fe-56)');
    assert.equal(await text(page, 1), 'mass(Fe-56)');
    await page.keyboard.press('Enter');
    await page.keyboard.type('molar(Ca(OH)2');
    await page.keyboard.press('Enter');
    await page.keyboard.type('molar(CuSO4.5H2O');
    await page.keyboard.press('Enter');
    await page.keyboard.type('EN(oxygen)');
    await page.keyboard.press('Enter');
    await page.keyboard.type('halflife(C-14)');
    await page.keyboard.press('Enter');
    await page.keyboard.type('mass(Fe, 999)');
    await page.keyboard.press('Enter'); // leave the row: its error message shows once it is no longer being edited
    await page.waitForTimeout(300);
    const out = await extra(page);
    assert.match(out[0], /55\.93493/, 'the isotope mass');
    assert.match(out[1], /74\.09/, 'molar mass of calcium hydroxide');
    assert.match(out[2], /249\.6/, 'a hydrate: the subscripts in CuSO₄·5H₂O are read as counts');
    assert.match(out[3], /3\.44/, 'electronegativity by element name');
    assert.match(out[4].replace(/[\s,]/g, ''), /1799\d*/, 'the half-life of carbon-14 in seconds (about 1.8e11)');
    assert.match(out[5], /isotope/, 'a clear message for an isotope that does not exist');
    assert.equal(await text(page, 3), 'molar(CuSO_4.5H_2O)', 'the subscripts are the editor’s, the formula reader strips them');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'plain text mode: the editor is off, the text box is back, and it still calculates'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['y = x^2/4']);
    await page.click('#calcGraph .graph-ctl button[data-graph=settings]');
    await page.uncheck('.gs-typeset input');
    await until(async () => (await page.$$('#calcRows .row-mq .mq-editable-field')).length === 0, { what: 'the editors to go' });
    assert.equal(await page.$eval(`${row(1)} .row-input`, (i) => i.getBoundingClientRect().width > 50), true, 'the plain text box shows');
    assert.equal(await text(page, 1), 'y = x^2/4');
    await page.keyboard.press('Escape');
    await page.click(`${row(2)} .row-input`);
    await page.keyboard.type('2*3+1');
    await page.waitForTimeout(200);
    assert.match((await extra(page))[1], /7/);
    // back on: the rows are editors again, with the text carried over
    await page.click('#calcGraph .graph-ctl button[data-graph=settings]');
    await page.check('.gs-typeset input');
    await until(async () => (await page.$$('#calcRows .row-mq .mq-editable-field')).length === 3, { what: 'the editors to return' });
    assert.ok(await page.$(`${row(1)} .mq-fraction`));
    assert.equal(await text(page, 2), '2*3+1');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'equations and inequalities are drawn: circles, shaded regions, x = y^2, and they can be picked'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['x^2+y^2=1', 'y>x^2', 'x=y^2', 'x^2+y^2=r^2', 'sin(x)=cos(y)']);
    // The canvas pixel at a point in the graph's own coordinates (the default view is 40 px per unit, origin in the middle).
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        const x = Math.round((r.width / 2 + wx * 40) * k);
        const y = Math.round((r.height / 2 - wy * 40) * k);
        return Array.from(c.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const bg = await pixel(-7.1, -4.3);
    const differs = (a, b = bg, tol = 30) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > tol;
    // each curve is drawn in its row's colour, so look for exactly that colour (gridlines and axes are grey)
    const rowColor = (i) => page.$eval(`#calcRows .calc-row:nth-child(${i}) .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    const onCurve = async (row, wx, wy) => {
      const want = await rowColor(row);
      // the line is 2.5 px wide: look at the exact point and a pixel either side (axis crossings carry a point-of-interest dot, so tests probe those a little round the curve)
      for (const [dx, dy] of [[0, 0], [0.025, 0], [-0.025, 0], [0, 0.025], [0, -0.025]]) if (!differs(await pixel(wx + dx, wy + dy), want, 90)) return true;
      return false;
    };
    const errorsShown = await page.$$eval('#calcRows .calc-row.error', (r) => r.length);
    assert.equal(errorsShown, 1, 'only the equation that needs a slider for r is an error');
    // circle (row 1): on it at the compass points and at 45 degrees, not at the centre or outside
    for (const [x, y] of [0.3, 1.9, 3.5, 5.1, Math.PI / 4].map((a) => [Math.cos(a), Math.sin(a)])) assert.ok(await onCurve(1, x, y), `the circle passes through (${x.toFixed(2)}, ${y.toFixed(2)})`);
    assert.equal(await onCurve(1, 0.43, -0.31), false, 'inside the circle is empty');
    assert.equal(await onCurve(1, 1.31, 0.43), false, 'outside the circle is empty');
    // y > x^2 (row 2): tinted above the parabola, clear below; the boundary is drawn (dashed: look along it)
    assert.ok(differs(await pixel(0.3, 3.1), bg, 12), 'above the parabola is tinted');
    assert.equal(differs(await pixel(4.1, -3.1), bg, 12), false, 'below the parabola is not');
    let boundary = 0;
    for (let x = 1.5; x <= 2.5; x += 0.05) if (await onCurve(2, x, x * x)) boundary += 1;
    assert.ok(boundary >= 8, `the dashed boundary is drawn along y = x^2 (${boundary} of 21 samples)`);
    // x = y^2 (row 3) opens sideways
    assert.ok((await onCurve(3, 4, 2)) && (await onCurve(3, 4, -2)) && (await onCurve(3, 1, 1)), 'x = y^2 passes through (4, 2), (4, -2) and (1, 1)');
    assert.equal(await onCurve(3, -2, 0.5), false, 'and not on the left');
    // sin(x) = cos(y) (row 5): the line y = x - pi/2 is part of it (probed off (pi/2, 0), where it touches the x-axis and has a dot)
    assert.ok(await onCurve(5, Math.PI / 2 + 0.5, 0.5), 'sin(x) = cos(y) passes through (pi/2 + 0.5, 0.5)');

    // the equation that needs r offers a slider, and once it exists the curve appears
    await page.waitForSelector('#calcRows .calc-row.error .row-sliders');
    await page.click('#calcRows .calc-row.error .row-sliders .chip');
    await page.waitForTimeout(300);
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no errors left once r exists');
    assert.ok(await onCurve(4, Math.cos(0.3), Math.sin(0.3)) || await onCurve(4, Math.cos(1.9), Math.sin(1.9)), 'r = 1 gives the unit circle again, in its own colour');

    // clicking the curve selects its row, and the row's colour dot is there
    assert.equal(await page.$$eval('#calcRows .row-icon.graphable', (r) => r.length), 5, 'every equation has its colour dot');
    const rect = await (await page.$('#graphCanvas')).boundingBox();
    await page.mouse.click(rect.x + rect.width / 2 + 4 * 40, rect.y + rect.height / 2 - 2 * 40); // on x = y^2 at (4, 2)
    await page.waitForTimeout(200);
    const selected = await page.$$eval('#calcRows .calc-row', (rows) => rows.findIndex((r) => r.classList.contains('selected')));
    assert.equal(selected, 2, 'the click picked x = y^2');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'typing an equation or an inequality in the editor draws it'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['']);
    await typeIn(page, 1, 'x^2+y^2=4');
    assert.equal(await text(page, 1), 'x^2+y^2=4', 'the + and = leave the exponents');
    await page.keyboard.press('Enter');
    await page.keyboard.type('y<');
    await page.keyboard.type('x');
    assert.equal(await text(page, 2), 'y<x');
    await page.waitForTimeout(300);
    assert.equal(await page.$$eval('#calcRows .row-icon.graphable', (r) => r.length), 2, 'both rows are graphed');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a { } restriction cuts a graph, a function and a circle to where it applies, typed in the editor'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['y=x^2{0<x<2}', 'y=-1/x{x>0}', 'x^2+y^2=4{y>=0}', '']);
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const bg = await pixel(-7.1, -4.3);
    const differs = (a, b = bg, tol = 30) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > tol;
    const rowColor = (i) => page.$eval(`#calcRows .calc-row:nth-child(${i}) .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    const onCurve = async (row, wx, wy) => {
      const want = await rowColor(row);
      for (const [dx, dy] of [[0, 0], [0.025, 0], [-0.025, 0], [0, 0.025], [0, -0.025]]) if (!differs(await pixel(wx + dx, wy + dy), want, 90)) return true;
      return false;
    };
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no row is an error');
    // the parabola exists between 0 and 2 only
    assert.ok(await onCurve(1, 1, 1), 'y = x^2 is drawn at x = 1');
    assert.ok(await onCurve(1, 1.5, 2.25), 'and at x = 1.5');
    assert.equal(await onCurve(1, 2.5, 6.25), false, 'not past x = 2');
    assert.equal(await onCurve(1, -1, 1), false, 'not at x < 0');
    // -1/x for x > 0 only: the branch in the lower right, none in the upper left
    assert.ok(await onCurve(2, 2, -0.5), 'the right branch is drawn');
    assert.equal(await onCurve(2, -2, 0.5), false, 'the left branch is cut off');
    // the upper half of the circle of radius 2 only
    assert.ok((await onCurve(3, 2 * Math.cos(1.3), 2 * Math.sin(1.3))) && (await onCurve(3, 2 * Math.cos(0.3), 2 * Math.sin(0.3))) && (await onCurve(3, -Math.SQRT2, Math.SQRT2)), 'the upper half is drawn');
    assert.equal(await onCurve(3, 0, -2), false, 'the lower half is not');

    // typed in the editor: leave the exponent with the right arrow, then { opens a restriction with its own closing brace
    await typeIn(page, 4, 'y=x^2');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('{x>1');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 4), 'y=x^2{x>1}', 'the text is what you typed, braces and all');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.ok(await onCurve(4, 2, 4), 'the typed row is drawn where x > 1');
    assert.equal(await onCurve(4, 0.5, 0.25), false, 'and not where x < 1');
    assert.match(await page.$eval(`${row(4)} .row-mq`, (e) => e.innerText), /x>1/, 'and the braces show in the editor');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'piecewise functions draw each piece with no riser at a jump (floor too), and type in the editor'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['y={x<1:0,2}', 'y=floor(x)+4', '']);
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const differs = (a, b, tol) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > tol;
    const rowColor = (i) => page.$eval(`#calcRows .calc-row:nth-child(${i}) .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    const onCurve = async (row, wx, wy) => {
      const want = await rowColor(row);
      for (const [dx, dy] of [[0, 0], [0.025, 0], [-0.025, 0], [0, 0.025], [0, -0.025]]) if (!differs(await pixel(wx + dx, wy + dy), want, 90)) return true;
      return false;
    };
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no row is an error');
    assert.ok(await onCurve(1, 0.5, 0), 'y = 0 left of 1');
    assert.ok(await onCurve(1, 2, 2), 'y = 2 right of it');
    assert.equal(await onCurve(1, 1, 1.3), false, 'no riser at the jump');
    // 1.54.0: a filled dot at (1, 2), the value at the boundary, and an open one at (1, 0), the limit from the left
    const near = async (row, wx, wy) => !differs(await pixel(wx, wy), await rowColor(row), 90);
    assert.ok(await near(1, 1, 2), 'filled dot: its centre is the curve colour');
    assert.equal(await near(1, 1, 0), false, 'open dot: its centre is not');
    let ring = 0;
    for (const [dx, dy] of [[0.11, 0], [-0.11, 0], [0, 0.11], [0, -0.11]]) if (await near(1, 1 + dx, dy)) ring += 1;
    assert.ok(ring >= 3, `open dot: its ring is (${ring} of 4 probes)`);
    assert.ok((await onCurve(2, 0.5, 4)) && (await onCurve(2, 1.5, 5)), 'floor’s steps');
    assert.equal(await onCurve(2, 1, 4.5), false, 'and no riser between them');

    // typed in the editor: { gets its closing brace, : and , as typed
    await typeIn(page, 3, 'y={x<0:-x,x^2');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 3), 'y={x<0:-x,x^2}');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.ok((await onCurve(3, -1.5, 1.5)) && (await onCurve(3, 1.5, 2.25)), 'both pieces drawn');
    assert.match(await page.$eval(`${row(3)} .row-mq`, (e) => e.innerText), /x<0:/, 'the braces and colon show in the editor');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'probability functions with the TI-84 names give values, lists and curves, and type as names in the editor'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['normalcdf(60, 80, 70, 10)', 'y=normalpdf(x, 0, 0.5)', 'binompdf(4, 0.5, [0...4])', '']);
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no row is an error');
    let out = await extra(page);
    assert.match(out[0], /0\.682689492/, 'normalcdf');
    assert.match(out[2], /0\.0625.*0\.25.*0\.375.*0\.25.*0\.0625/, 'binompdf over a list');
    // the bell curve (σ = 0.5) passes (0.5, 0.484); its top (0, 0.798) has the maximum's dot
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const want = await page.$eval(`${row(2)} .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    let hit = false;
    for (const [dx, dy] of [[0, 0], [0, 0.025], [0, -0.025]]) {
      const p = await pixel(0.5 + dx, 0.484 + dy);
      if (Math.abs(p[0] - want[0]) + Math.abs(p[1] - want[1]) + Math.abs(p[2] - want[2]) <= 90) hit = true;
    }
    assert.ok(hit, 'the curve is drawn');
    // typed: invNorm becomes one upright name, the bracket closes itself
    await typeIn(page, 4, 'invNorm(0.975');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 4), 'invNorm(0.975)');
    out = await extra(page);
    assert.match(out[3], /1\.95996398/);
    assert.match(await page.$eval(`${row(4)} .row-mq`, (e) => e.innerText), /invNorm/);
    assert.ok(await page.$(`${row(4)} .mq-operator-name`), 'set as a function name, not i·n·v·N·o·r·m');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'the area under a bell curve shades with an inequality and a restriction (1.53.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['y <= 10 normalpdf(x, 0, 2) {y >= 0, -2 <= x <= 2}', 'chisqcdf(0, 3.841458820694124, 1)']);
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const bg = await pixel(-7.1, -4.3);
    const tinted = async (wx, wy) => {
      const p = await pixel(wx, wy);
      return Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]) > 12;
    };
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no row is an error');
    assert.ok((await tinted(0.45, 0.85)) && (await tinted(-1.55, 0.45)), 'under the curve, inside −2 ≤ x ≤ 2, is shaded');
    assert.equal(await tinted(3.15, 0.45), false, 'right of x = 2 is not');
    assert.equal(await tinted(0.45, 2.55), false, 'above the curve is not');
    assert.equal(await tinted(0.45, -0.55), false, 'below y = 0 is not');
    assert.match((await extra(page))[1], /0\.95\b|0\.9500000000/, 'χ² at its 95% point');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'critical values without a table: invChisq, invBinom, invPoisson, and invF typed as one name (1.55.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['invChisq(0.95, 1)', 'invBinom(0.171875, 10, 0.5)', 'invpoisson(0.95, 1000)', '']);
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no row is an error');
    let out = await extra(page);
    assert.match(out[0], /3\.84145882/, 'χ² with 5% above it, 1 df');
    assert.match(out[1], /(^|[^\d.])3($|[^\d.])/, 'binomcdf(10, 0.5, 3) typed back gives 3');
    assert.match(out[2], /1052/, 'Poisson');
    await typeIn(page, 4, 'invF(0.95, 2, 10');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 4), 'invF(0.95,2,10)');
    out = await extra(page);
    assert.match(out[3], /4\.10282101/);
    assert.ok(await page.$(`${row(4)} .mq-operator-name`), 'set as a function name, not i·n·v·F');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'tests and intervals show t, df and p under the row; names with int, pi or prod inside type whole (1.56.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['L = [5.1, 4.9, 5.6, 5.8, 6.0, 5.4, 5.9, 6.1, 5.2, 5.7]', 'ttest(L, 5, 1)', '', '', '', '']);
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no row is an error');
    let out = await extra(page);
    assert.match(out[1], /^=\s*0\.000807728/, 'the value is p for μ > 5');
    assert.match(out[1], /t = 4\.443 df = 9 p = 0\.0008077 \(μ > 5\) p = 0\.001615 \(μ ≠ 5\) p = 0\.9992 \(μ < 5\) x̄ = 5\.57 s = 0\.4057 n = 10/);
    assert.equal(await page.$eval(`${row(2)} .row-report .fit-item:nth-child(2)`, (e) => e.querySelector('i')), null, 'df is a word, set upright');
    assert.equal(await page.$$eval(`${row(2)} .row-report .fit-item.minor`, (r) => r.length), 2, 'the other two alternatives are smaller');
    // typed in the editor: tinterval and propinterval hold int and pi; intercept and product too (they used to become ∫ercept, Πuct)
    await typeIn(page, 3, 'tinterval(L,90');
    await typeIn(page, 4, 'propinterval(42,100');
    await typeIn(page, 5, 'intercept([1,2,3],[2,4,7]');
    await typeIn(page, 6, 'product([2,3,4]');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 3), 'tinterval(L,90)');
    assert.equal(await text(page, 4), 'propinterval(42,100)');
    assert.equal(await text(page, 5), 'intercept([1,2,3],[2,4,7])');
    assert.equal(await text(page, 6), 'product([2,3,4])');
    out = await extra(page);
    assert.match(out[2], /^=\s*\[5\.33485, 5\.80515\].*x̄ = 5\.57.*margin = 0\.2352.*level = 90%/);
    assert.match(out[3], /^=\s*\[0\.323264, 0\.516736\]/);
    assert.match(out[4], /^=\s*−0\.6666666667/);
    assert.match(out[5], /^=\s*24\b/);
    assert.ok(!(await page.$('#calcRows .mq-int')), 'no integral sign was made on the way');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'matrices: typed as rows in brackets, shown as a grid, det / inverse / rref, copied back as text (1.57.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['', 'det(A)', 'A^(-1)', 'rref([[2, 1, 5], [1, -1, 1]])', 'chisqtest([[20, 30], [30, 20]])']);
    await typeIn(page, 1, 'A=[[4,7],[2,6');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 1), 'A=[[4,7],[2,6]]', 'the closing brackets come with the opening ones');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no row is an error');
    // the matrix result is a MathML grid: 2 rows of 2
    // the matrix result is a grid (its columns in the CSS), read out row by row
    const grid = (n) =>
      page.$eval(`${row(n)} .row-result .val-matrix .mat`, (g) => {
        const cols = getComputedStyle(g).gridTemplateColumns.split(' ').length;
        const cells = [...g.children].map((c) => c.textContent);
        return cells.reduce((rows, c, i) => (i % cols ? rows[rows.length - 1].push(c) : rows.push([c]), rows), []);
      });
    assert.deepEqual(await grid(1), [['4', '7'], ['2', '6']]);
    assert.deepEqual(await grid(3), [['0.6', '−0.7'], ['−0.2', '0.4']]);
    assert.deepEqual(await grid(4), [['1', '0', '2'], ['0', '1', '1']], 'x = 2, y = 1');
    assert.equal(await page.getAttribute(`${row(1)} .val-matrix`, 'aria-label'), '2 by 2 matrix: row 1: 4, 7; row 2: 2, 6');
    const out = await extra(page);
    assert.match(out[1], /^=\s*10\b/, 'det');
    assert.match(out[4], /χ² = 4 df = 1 p = 0\.0455/, 'χ² test of independence');
    // a click copies the matrix as text that pastes back as the same matrix
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click(`${row(3)} .row-result`);
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(copied, /^\[\[0\.6\d*, -0\.7\d*\], \[-0\.2\d*, 0\.4\d*\]\]$/);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'exact values: a fraction, a multiple of π or a root beside the decimal, copied as row text (1.58.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['', 'atan(1)', 'cos(150°)', '1/3', '0.1 + 0.2', 'b = sqrt(8)/3', 'a = 3pi/4']);
    await typeIn(page, 1, '2/7');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('+1/3');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 1), '2/7+1/3');
    const exact = (n) => page.$$eval(`${row(n)} .row-exact`, (b) => b.map((x) => x.title.replace('Exact value: click to copy ', '')));
    assert.deepEqual(await exact(1), ['13/21']);
    assert.deepEqual(await exact(2), ['pi/4']);
    assert.deepEqual(await exact(3), ['-sqrt(3)/2']);
    assert.deepEqual(await exact(4), [], 'the row already says 1/3');
    assert.deepEqual(await exact(5), [], '0.3 shows the value exactly');
    assert.deepEqual(await exact(6), ['2sqrt(2)/3'], 'a simpler form than the one typed');
    assert.deepEqual(await exact(7), [], 'the row already says 3π/4');
    // typeset: a fraction, π, a root with the minus sign in front of the fraction
    assert.ok(await page.$(`${row(1)} .row-exact math mfrac`));
    assert.ok(await page.$(`${row(2)} .row-exact math mi`));
    assert.equal(await page.$eval(`${row(3)} .row-exact math`, (m) => `${m.firstElementChild.tagName}:${m.firstElementChild.textContent}`), 'mo:−');
    assert.ok(await page.$(`${row(3)} .row-exact msqrt`));
    // the decimal still comes first and copies as a number; the exact value copies as text that types back
    const out = await extra(page);
    assert.match(out[0], /^=\s*0\.619047619\b/);
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click(`${row(3)} .row-exact`);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '-sqrt(3)/2');
    await page.click(`${row(1)} .row-result:not(.row-exact)`);
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^0\.6190476190476\d*$/);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'whole numbers and vectors: factor shows 2³ · 3² · 5, names type whole, angle is exact (1.59.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['', '', '', '', '', 'invnorm(0.975)', 'norm([3, 4])']);
    await typeIn(page, 1, 'factor(360');
    await typeIn(page, 2, 'isprime(97');
    await typeIn(page, 3, 'divisors(36');
    await typeIn(page, 4, 'cross([1,0,0],[0,1,0]');
    await typeIn(page, 5, 'angle([1,0],[1,1]');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 1), 'factor(360)');
    assert.equal(await text(page, 2), 'isprime(97)');
    assert.equal(await text(page, 3), 'divisors(36)');
    assert.equal(await text(page, 4), 'cross([1,0,0],[0,1,0])');
    assert.equal(await text(page, 5), 'angle([1,0],[1,1])');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no row is an error');
    const out = await extra(page);
    assert.match(out[0], /^=\s*\[2, 2, 2, 3, 3, 5\]\s*360 = 2³ · 3² · 5$/);
    assert.match(out[1], /^=\s*1$/);
    assert.match(out[2], /^=\s*\[1, 2, 3, 4, 6, 9, 12, 18, 36\]$/);
    assert.match(out[3], /^=\s*\[0, 0, 1\]$/);
    assert.match(out[4], /^=\s*0\.7853981634/);
    assert.match(out[5], /^=\s*1\.959963985/, 'invnorm still types and works with norm a name');
    assert.match(out[6], /^=\s*5$/);
    // the factored form is upright (a number, not a symbol); angle's π/4 is shown exactly
    assert.equal(await page.$$eval(`${row(1)} .row-report i`, (i) => i.length), 0);
    assert.equal(await page.$eval(`${row(5)} .row-exact`, (b) => b.title), 'Exact value: click to copy pi/4');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'an equation in one variable lists its solutions under the row, with exact forms (1.60.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['', 'sin(x) = 0.5', 'y^2 + y = 6', 'x^2 = -1', 'x^2 + y^2 = 1', 'a x^2 = 8', 'a = 2']);
    await typeIn(page, 1, 'x^2');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('=2');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 1), 'x^2=2');
    const solve = (n) => page.$$eval(`${row(n)} .row-solve .fit-item`, (c) => c.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
    assert.deepEqual(await solve(1), ['x = −1.414213562 = −√2', 'x = 1.414213562 = √2']);
    assert.deepEqual(await solve(2), ['x = −5.75959 (−11π/6), −3.66519 (−7π/6), 0.523599 (π/6), 2.61799 (5π/6), 6.80678 (13π/6), 8.90118 (17π/6), …', 'there are more; these are the 6 nearest 0']);
    assert.deepEqual(await solve(3), ['y = −3', 'y = 2']);
    assert.deepEqual(await solve(4), ['x = ±i', 'no real solution'], 'a polynomial: its complex solutions too (1.65.0)');
    assert.deepEqual(await solve(5), [], 'a curve in x and y lists nothing');
    assert.deepEqual(await solve(6), ['x = −2', 'x = 2'], 'follows the slider');
    // moving the slider changes them: a = 8 → x = ±1
    await page.evaluate(() => {
      const r = document.querySelectorAll('#calcRows .calc-row')[6].querySelector('input[type=range]');
      r.value = 8;
      r.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(300);
    assert.deepEqual(await solve(6), ['x = −1', 'x = 1']);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a polynomial equation also lists its complex solutions, in pairs, with exact forms (1.65.0)'() {
    const { ctx, page, errors } = await openInkwell({ width: 1100 });
    await openCalc(page, ['', 'x^3 = 1', 'x^2 + x + 1 = 0 {x > 0}', 'x^20 = 1', 'a x^2 + 2x + 5 = 0', 'a = 1', 'x^2 + 2 = 0']);
    await typeIn(page, 1, 'x^2+2x+5=0');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 1), 'x^2+2x+5=0');
    const solve = (n) => page.$$eval(`${row(n)} .row-solve .fit-item`, (c) => c.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
    assert.deepEqual(await solve(1), ['x = −1 ± 2i', 'no real solution']);
    assert.equal(await page.$eval(`${row(1)} .row-solve`, (w) => w.title), 'Every solution, from the polynomial’s roots', '1.67.0');
    assert.deepEqual(await solve(2), ['x = 1', 'x = −0.5 ± 0.8660254038i = −1/2 ± (√3/2)i']);
    assert.deepEqual(await solve(3), ['no real solution'], 'not under a restriction');
    const twenty = await solve(4);
    assert.deepEqual(twenty.slice(0, 2), ['x = −1', 'x = 1']);
    assert.match(twenty[2], /^x = −0\.951057 ± 0\.309017i, −0\.809017 ± 0\.587785i, .*, 0\.951057 ± 0\.309017i$/);
    assert.equal(twenty[2].split(',').length, 9);
    assert.deepEqual(await solve(7), ['x = ±1.414213562i = ±i√2', 'no real solution']);
    // the long list wraps inside the rows panel
    assert.ok(await page.$eval('#calcRows', (r) => r.scrollWidth <= r.clientWidth + 1), 'no sideways scroll');
    // follows the slider: a = 2 → 2x² + 2x + 5 = 0 → x = −0.5 ± 1.5i
    assert.deepEqual(await solve(5), ['x = −1 ± 2i', 'no real solution']);
    await page.evaluate(() => {
      const r = document.querySelectorAll('#calcRows .calc-row')[5].querySelector('input[type=range]');
      r.value = 2;
      r.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(300);
    assert.deepEqual(await solve(5), ['x = −0.5 ± 1.5i', 'no real solution']);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'quadratic surds have exact forms: solutions, inequality ends, values and lists (1.66.0)'() {
    const { ctx, page, errors } = await openInkwell({ width: 1100 });
    await openCalc(page, ['', '(1 + sqrt(5))/2', 'tan(pi/8)', 'x^2 - 3x + 1 < 0', '[1, 2] + sqrt(2)']);
    await typeIn(page, 1, 'x^2-x-1=0');
    await page.waitForTimeout(300);
    const solve = (n) => page.$$eval(`${row(n)} .row-solve .fit-item`, (c) => c.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
    assert.deepEqual(await solve(1), ['x = −0.6180339887 = (1 − √5)/2', 'x = 1.618033989 = (1 + √5)/2']);
    // typed in that form already: no second copy
    assert.equal(await page.$(`${row(2)} .row-exact`), null);
    assert.equal(await page.$eval(`${row(3)} .row-exact`, (b) => b.title), 'Exact value: click to copy sqrt(2) - 1');
    assert.ok(await page.$(`${row(3)} .row-exact math msqrt`));
    assert.deepEqual(await solve(4), ['0.3819660113 < x < 2.618033989 ((3 − √5)/2 < x < (3 + √5)/2)']);
    assert.match(await page.$eval(`${row(5)} .row-exact`, (b) => b.title), /^Exact value: click to copy \[1 \+ sqrt\(2\), 2 \+ sqrt\(2\)\]$/);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a polynomial’s solutions and inequality pieces are found at any size (1.67.0)'() {
    const { ctx, page, errors } = await openInkwell({ width: 1100 });
    await openCalc(page, ['', 'x^2 < 10^14', '10^(-20) x^2 + x = 1', '(x - 1)^2 > 0', 'x^2 > 10^14']);
    await typeIn(page, 1, 'x^2');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('=10^14');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 1), 'x^2=10^14');
    const solve = (n) => page.$$eval(`${row(n)} .row-solve .fit-item`, (c) => c.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
    const title = (n) => page.$eval(`${row(n)} .row-solve`, (w) => w.title);
    assert.deepEqual(await solve(1), ['x = −10000000', 'x = 10000000']);
    assert.equal(await title(1), 'Every solution, from the polynomial’s roots');
    assert.deepEqual(await solve(2), ['−10000000 < x < 10000000']);
    assert.equal(await title(2), 'Where it holds, from the polynomial’s roots');
    assert.deepEqual(await solve(3), ['x = −1 × 10²⁰', 'x = 1']);
    assert.deepEqual(await solve(4), ['x < 1 or x > 1']);
    assert.deepEqual(await solve(5), ['x < −10000000 or x > 10000000']);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'an inequality in one variable shows where it holds, and long answers wrap (1.61.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['', 'x^2 >= 2', 'sqrt(x) < 2', 'x^2 + 1 > 0', 'x^2 < -1', 'sin(x) > 0.5']);
    await typeIn(page, 1, 'x^2');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('<4');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 1), 'x^2<4');
    const solve = (n) => page.$$eval(`${row(n)} .row-solve .fit-item`, (c) => c.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
    assert.deepEqual(await solve(1), ['−2 < x < 2']);
    assert.deepEqual(await solve(2), ['x ≤ −1.414213562 or x ≥ 1.414213562 (x ≤ −√2 or x ≥ √2)']);
    assert.deepEqual(await solve(3), ['0 ≤ x < 4']);
    assert.deepEqual(await solve(4), ['true for every x']);
    assert.deepEqual(await solve(5), ['no real x makes it true']);
    const sin = await solve(6);
    assert.match(sin[0], /^−12\.0428 < x < −9\.94838 or .* or 6\.80678 < x < 8\.90118 \(.*π\/6 < x < 5π\/6 or/);
    assert.equal(sin[1], 'it repeats; the 4 pieces nearest 0');
    // the long answers wrap inside the rows panel: it never scrolls sideways
    assert.ok(await page.$eval('#calcRows', (r) => r.scrollWidth <= r.clientWidth), 'no horizontal scroll in the rows');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'limits: typed as lim(…), set as lim under the arrow, say why there is none; a typed det(A) works (1.62.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['', 'lim(abs(x)/x, x, 0)', 'lim(x/sin(3x), x, 0)', 'lim(sin(1/x), x, 0)', 'A = [[1, 2], [3, 4]]', 'lim(sqrt(x), x, 0)', '']);
    // typed: "/" makes a fraction, so step out of it before the commas
    await typeIn(page, 1, 'lim(1/x');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type(',x,0,1');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 1), 'lim(1/x,x,0,1)');
    assert.ok(await page.$eval(`${row(1)} .row-mq`, (m) => [...m.querySelectorAll('.mq-operator-name')].map((o) => o.textContent).join('') === 'lim'), 'lim is an operator name (one letter per element)');
    const out = await extra(page);
    assert.match(out[0], /^=\s*∞/);
    assert.match(out[1], /^=\s*undefined/);
    const chips = (n) => page.$$eval(`${row(n)} .row-report .fit-item`, (c) => c.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
    assert.deepEqual(await chips(2), ['from the left = −1', 'from the right = 1', 'the two sides differ, so there is no limit']);
    assert.match(out[2], /^=\s*0\.3333333333/);
    assert.match(await page.$eval(`${row(3)} .row-exact`, (b) => b.textContent), /1.*3/, 'the exact form 1/3');
    assert.deepEqual(await chips(4), ['no limit: it keeps changing as x → 0']);
    // a long reason wraps: the rows panel never scrolls sideways
    assert.match(out[5], /^=\s*0/);
    assert.deepEqual(await chips(6), ['only from the right: it isn’t defined to the left of x = 0']);
    assert.ok(await page.$eval('#calcRows', (r) => r.scrollWidth <= r.clientWidth), 'no horizontal scroll in the rows');
    // a typed det(A): MathQuill writes \det, which used to come through as "\det(A)" and give nothing
    await typeIn(page, 7, 'det(A');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 7), 'det(A)');
    assert.match((await extra(page))[6], /^=\s*−2/);
    // the typeset result of a lim row is read aloud and shown with the arrow: lim over x → 0⁺
    const ml = await page.evaluate(() => InkMath.typeset('lim(1/x, x, 0, 1)'));
    assert.match(ml, /<munder>.*lim.*→.*<msup><mn>0<\/mn><mo>\+<\/mo><\/msup>/);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'lists and matrices show exact values item by item when a decimal can’t (1.63.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['[1...4]/3', 'inv([[1, 2], [3, 3]])', '[1/3, 2/3]', 'inv([[1, 2], [3, 4]])', 'sqrt([2, 4])']);
    const exact = (n) => page.$(`${row(n)} .row-exact`);
    // a list: one chip, typeset, with fractions
    assert.ok(await exact(1));
    assert.equal(await page.$$eval(`${row(1)} .row-exact mfrac`, (f) => f.length), 3, '1/3, 2/3, 4/3 as fractions; 1 stays 1');
    assert.match(await page.$eval(`${row(1)} .row-exact`, (b) => b.title), /\[1\/3, 2\/3, 1, 4\/3\]/);
    // a matrix: a second grid, each cell typeset, read as rows
    assert.equal(await page.$$eval(`${row(2)} .row-exact .mat > span`, (c) => c.length), 4);
    assert.equal(await page.$eval(`${row(2)} .row-exact .val-matrix`, (v) => v.getAttribute('aria-label')), 'exact values: row 1: −1, 2/3; row 2: 1, −1/3');
    assert.match(await page.$eval(`${row(2)} .row-exact`, (b) => b.title), /\[\[-1, 2\/3\], \[1, -1\/3\]\]/);
    // nothing when the row already says it, or the decimals end
    assert.equal(await exact(3), null, '[1/3, 2/3] says it already');
    assert.equal(await exact(4), null, '−2, 1, 1.5, −0.5');
    assert.ok(await page.$(`${row(5)} .row-exact msqrt`), '√2 typeset');
    assert.ok(await page.$eval('#calcRows', (r) => r.scrollWidth <= r.clientWidth), 'no horizontal scroll in the rows');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'taylor(…) is typed as a name, drawn, and written out as a polynomial (1.64.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['', 'y = sin(x)', 'taylor(ln(x), x, 0, 3)']);
    await typeIn(page, 1, 'taylor(sin(x),x,0,5');
    await page.waitForTimeout(400);
    assert.equal(await text(page, 1), 'taylor(sin(x),x,0,5)');
    assert.ok(await page.$eval(`${row(1)} .row-mq`, (m) => [...m.querySelectorAll('.mq-operator-name')].map((o) => o.textContent).join('').startsWith('taylor')), 'taylor is an operator name');
    // written out under the row: x − x³/6 + x⁵/120
    const sym = await page.$eval(`${row(1)} .row-sym`, (s) => ({ fracs: s.querySelectorAll('mfrac').length, text: s.textContent.replace(/\s+/g, '') }));
    assert.equal(sym.fracs, 2);
    assert.match(sym.text, /^=x−x36\+x5120$/);
    // a bad point is the row's error, not a blank graph
    assert.match(await page.$eval(`${row(3)} .row-msg`, (m) => m.textContent), /ln isn’t defined/);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'derivatives of quotients and Taylor polynomials are written out, products tidily; e has an exact form (1.68.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['', 'T(x) = taylor(e^x, x, 0, 4)', "T'(x)", 'd/dx taylor(sin(x), x, 0, 5)', 'd/dx (x^2 + 1)^3', 'sum(1/n!, n, 0, 20)']);
    // d/dx is typed as a fraction, → steps into the function, and the quotient is all of it (before: (d/dx 1)/x = 0)
    await typeIn(page, 1, 'd/dx');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('1/x');
    await page.waitForTimeout(400);
    const sym = (n) => page.$eval(`${row(n)} .row-sym`, (s) => s.textContent.replace(/\s+/g, ''));
    assert.equal(await text(page, 1), 'd/dx (1/x)', 'only the 1 goes on top, not d/dx 1');
    assert.equal(await sym(1), '=−1x2');
    // through taylor: T′ of e^x’s degree-4 polynomial, and d/dx of sin’s (before: “Can’t take the derivative of a Taylor polynomial yet”)
    assert.equal(await sym(3), '=1+x+x22+x36');
    assert.equal(await sym(4), '=1−x22+x424');
    // one number in front, letters before brackets: 6x(x² + 1)², not 3(x² + 1)²(2x)
    assert.equal(await sym(5), '=6x(x2+1)2');
    const exact = (n) => page.$$eval(`${row(n)} .row-exact`, (b) => b.map((x) => x.title.replace('Exact value: click to copy ', '')));
    assert.deepEqual(await exact(6), ['e']);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'solve(…) lists a system’s solutions under the row, and types as a name in the editor (1.69.0)'() {
    const { ctx, page, errors } = await openInkwell({ width: 1100 });
    await openCalc(page, ['', 'solve(x^2 + y^2 = 25, y = x + 1)', 'solve(x + y = 1, 2x + 2y = 3)', 'solve(x y = 1, x + y = 3)', 'solve(y = sin(x), y = 0.5)']);
    await typeIn(page, 1, 'solve(2x+y=5,x-y=1');
    await page.waitForTimeout(400);
    assert.equal(await text(page, 1), 'solve(2x+y=5,x-y=1)');
    assert.ok(await page.$eval(`${row(1)} .row-mq`, (m) => [...m.querySelectorAll('.mq-operator-name')].map((o) => o.textContent).join('').startsWith('solve')), 'solve is an operator name');
    const chips = (n) => page.$$eval(`${row(n)} .row-system .fit-item`, (c) => c.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
    const title = (n) => page.$eval(`${row(n)} .row-system`, (w) => w.title);
    assert.deepEqual(await chips(1), ['x = 2, y = 1']);
    assert.equal(await title(1), 'A linear system, solved exactly by elimination');
    assert.deepEqual(await chips(2), ['x = −4, y = −3', 'x = 3, y = 4']);
    assert.match(await title(2), /Newton’s method/);
    assert.deepEqual(await chips(3), ['no solution: the equations contradict each other']);
    // exact forms after each value; many solutions as one list of points with "there are more"
    assert.deepEqual(await chips(4), ['x = 0.3819660113 = (3 − √5)/2, y = 2.618033989 = (3 + √5)/2', 'x = 2.618033989 = (3 + √5)/2, y = 0.3819660113 = (3 − √5)/2']);
    assert.deepEqual(await chips(5), ['(x, y) = (−19π/6, 0.5), (−11π/6, 0.5), (−7π/6, 0.5), (π/6, 0.5), (5π/6, 0.5), (13π/6, 0.5), (17π/6, 0.5), …', 'there are more; these are the ones near 0']);
    // a row with no solution draws nothing: no show/hide icon (since 1.70.0 the others draw their solutions as dots)
    assert.equal(await page.$eval(`${row(3)} .row-icon`, (i) => i.getAttribute('aria-hidden')), 'true');
    assert.equal(await page.$eval(`${row(1)} .row-icon`, (i) => i.classList.contains('graphable')), true);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'two-root exact forms beside decimals, and a system in x and y drawn as dots where it is solved (1.70.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['cos(pi/12)', '1/(sqrt(3) + sqrt(2))', 'solve(x + y = 3, x - y = 1)', 'solve(x + y = 1, 2x + 2y = 3)', 'solve(x + y = 300, x - y = 100)']);
    await page.waitForTimeout(400);
    const exact = (n) => page.$$eval(`${row(n)} .row-exact`, (b) => b.map((x) => x.title.replace('Exact value: click to copy ', '')));
    assert.deepEqual(await exact(1), ['(sqrt(2) + sqrt(6))/4']);
    assert.deepEqual(await exact(2), ['sqrt(3) - sqrt(2)']);
    assert.ok(await page.$(`${row(1)} .row-exact math mfrac msqrt`), 'typeset: a fraction over roots');
    // the solved rows have a dot icon; the one with no solution has none
    const graphable = (n) => page.$eval(`${row(n)} .row-icon`, (i) => i.classList.contains('graphable'));
    assert.deepEqual([await graphable(3), await graphable(4), await graphable(5)], [true, false, true]);
    assert.deepEqual(await page.$$eval(`${row(3)} .row-system .fit-item`, (c) => c.map((x) => x.textContent.trim())), ['x = 2, y = 1']);
    // the dot is at (2, 1) in row 3's colour
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const colour = (n) => page.$eval(`${row(n)} .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    const want = await colour(3);
    const got = await pixel(2, 1);
    assert.ok(Math.abs(got[0] - want[0]) + Math.abs(got[1] - want[1]) + Math.abs(got[2] - want[2]) < 40, `the dot at (2, 1): ${got} vs ${want}`);
    // clicking the dot's icon hides it
    await page.click(`${row(3)} .row-icon`);
    await page.waitForTimeout(200);
    const off = await pixel(2, 1);
    assert.ok(Math.abs(off[0] - want[0]) + Math.abs(off[1] - want[1]) + Math.abs(off[2] - want[2]) >= 40, 'hidden');
    // now only the far solution (200, 100) is left, off screen: unlike a scatter plot, it doesn't pull the view there
    const far = await colour(5);
    const count = await page.evaluate((want) => {
      const c = document.querySelector('#graphCanvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - want[0]) + Math.abs(d[i + 1] - want[1]) + Math.abs(d[i + 2] - want[2]) < 40) n++;
      return n;
    }, far);
    assert.equal(count, 0, `the view stayed put (row 5's colour ${far})`);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a function’s restriction holds in the solutions of rows that call it; solutions follow the sliders they read; a typed exponent stays whole (1.71.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['g(x) = x^2 - 1 {x > 0}', '3 = g(x)', 'g(x) < 3', 'a = 2', 'x^2 = a', '']);
    const solve = (n) => page.$$eval(`${row(n)} .row-solve .fit-item`, (c) => c.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
    assert.deepEqual(await solve(2), ['x = 2'], 'not −2: g has no value there');
    assert.deepEqual(await solve(3), ['0 < x < 2']);
    assert.deepEqual(await solve(5), ['x = −1.414213562 = −√2', 'x = 1.414213562 = √2']);
    // the slider to 3: the row that reads it follows (its solutions are remembered by what it reads), the others stay
    await page.evaluate(() => {
      const r = document.querySelectorAll('#calcRows .calc-row')[3].querySelector('input[type=range]');
      r.value = 3;
      r.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(300);
    assert.deepEqual(await solve(5), ['x = −1.732050808 = −√3', 'x = 1.732050808 = √3']);
    assert.deepEqual(await solve(2), ['x = 2']);
    // an exponent typed in the editor stays whole: 2^{3x} is 2^(3x), not 2^3·x (before 1.71.0 the row text was y=2^3x)
    await typeIn(page, 6, 'y=2^3x');
    assert.equal(await text(page, 6), 'y=2^(3x)');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'complex numbers: i is the imaginary unit; results, exact forms and copies; curves draw where real; arg types as a name (1.72.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['z = 3 + 4i', '|z|', '(1 + 2i)(3 - i)', 'e^(i pi)', 'cos(pi/3) + i sin(pi/3)', 'y = real(e^(i x))', 'y = x + i', '']);
    const out = await extra(page);
    assert.match(out[0], /^=\s*3 \+ 4i/);
    assert.match(out[1], /^=\s*5$/);
    assert.match(out[2], /^=\s*5 \+ 5i/);
    assert.match(out[3], /^=\s*−1$/, 'e^(iπ) is −1, its round-off dropped');
    assert.match(out[4], /^=\s*0\.5 \+ 0\.8660254038i/);
    const exact = (n) => page.$$eval(`${row(n)} .row-exact`, (b) => b.map((x) => x.title.replace('Exact value: click to copy ', '')));
    assert.deepEqual(await exact(5), ['1/2 + sqrt(3)/2i']);
    assert.ok(await page.$(`${row(5)} .row-exact math msqrt`), 'typeset with a root');
    assert.deepEqual(await exact(3), [], 'whole parts: nothing to add');
    // a curve from complex numbers draws (its colour dot), one that is never real says why
    assert.ok(await page.$(`${row(6)} .row-icon.graphable`), 'y = real(e^(ix)) is drawn');
    assert.ok(await page.$(`${row(7)}.error`));
    assert.match(out[6], /isn’t a real number/);
    // a click copies the row text that types back
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click(`${row(1)} .row-result:not(.row-exact)`);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '3 + 4i');
    // arg typed in the editor is a function name, and i a letter in it
    await typeIn(page, 8, 'arg(1+i');
    assert.ok(await page.$(`${row(8)} .mq-operator-name`), 'arg set as a function name, not a·r·g');
    assert.equal(await text(page, 8), 'arg(1+i)');
    await until(async () => /^=\s*0\.7853981634/.test((await extra(page))[7] || ''), { what: 'arg(1 + i) = π/4' });
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'complex results are dots of the complex plane: a number at (re, im), a list one dot per item; the icon hides them (1.73.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['z = 3 + 4i', '(1 + 2i)(1 - i)', 'R = [2i^k for k = [1...4]]', '|R|', '']);
    const out = await extra(page);
    assert.match(out[0], /^=\s*3 \+ 4i/, 'the result is unchanged');
    assert.match(out[1], /^=\s*3 \+ i/);
    assert.match(out[2], /^=\s*\[2i, −2, −2i, 2\]/);
    const graphable = (n) => page.$eval(`${row(n)} .row-icon`, (i) => i.classList.contains('graphable'));
    assert.deepEqual([await graphable(1), await graphable(2), await graphable(3), await graphable(4)], [true, true, true, false], 'a real list isn’t drawn');
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const colour = (n) => page.$eval(`${row(n)} .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    const close = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 40;
    const one = await colour(1);
    assert.ok(close(await pixel(3, 4), one), `3 + 4i at (3, 4): ${await pixel(3, 4)} vs ${one}`);
    assert.ok(close(await pixel(3, 1), await colour(2)), '3 + i at (3, 1)');
    const three = await colour(3);
    for (const [x, y] of [[0, 2], [-2, 0], [0, -2], [2, 0]]) assert.ok(close(await pixel(x, y), three), `a dot at (${x}, ${y})`);
    // the icon hides the dot, the result stays
    await page.click(`${row(1)} .row-icon`);
    await page.waitForTimeout(200);
    assert.ok(!close(await pixel(3, 4), one), 'hidden');
    assert.match((await extra(page))[0], /^=\s*3 \+ 4i/);
    // the dot isn't dragged: pressing on it leaves the row as it was
    await page.mouse.move(0, 0);
    const box = await page.$eval('#graphCanvas', (c) => { const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await page.mouse.move(box[0] + 3 * 40, box[1] - 1 * 40);
    await page.mouse.down();
    await page.mouse.move(box[0] + 4 * 40, box[1] - 2 * 40, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    assert.equal(await text(page, 2), '(1 + 2i)(1 - i)');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'eig(A) lists eigenvalues, exact where it can; complex ones are dots on the graph; eig types as a name (1.74.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['eig([[0, -2], [2, 0]])', 'eig([[1, 2], [3, 4]])', 'eig([[0, 1, 0], [0, 0, 1], [1, 0, 0]])', 'A = [[2, 1], [1, 2]]', '']);
    const out = await extra(page);
    assert.match(out[0], /^=\s*\[−2i, 2i\]/);
    assert.match(out[1], /^=\s*\[−0\.372281, 5\.37228\]/, 'a list shows 6 digits; the exact form says the rest');
    const title = (n) => page.$eval(`${row(n)} .row-exact`, (b) => b.title);
    assert.match(await title(2), /\[\(5 - sqrt\(33\)\)\/2, \(5 \+ sqrt\(33\)\)\/2\]/);
    assert.match(await title(3), /\[-1\/2 - sqrt\(3\)\/2i, -1\/2 \+ sqrt\(3\)\/2i, 1\]/, 'complex items have exact forms too');
    assert.ok(await page.$(`${row(3)} .row-exact msqrt`), 'typeset with roots');
    const graphable = (n) => page.$eval(`${row(n)} .row-icon`, (i) => i.classList.contains('graphable'));
    assert.deepEqual([await graphable(1), await graphable(2), await graphable(3)], [true, false, true], 'real eigenvalues are a plain list');
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const want = await page.$eval(`${row(1)} .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    for (const y of [2, -2]) {
      const got = await pixel(0, y);
      assert.ok(Math.abs(got[0] - want[0]) + Math.abs(got[1] - want[1]) + Math.abs(got[2] - want[2]) < 40, `a dot at (0, ${y}): ${got} vs ${want}`);
    }
    // typed: eig is one upright name
    await typeIn(page, 5, 'eig(A');
    assert.ok(await page.$(`${row(5)} .mq-operator-name`), 'eig set as a function name, not e·i·g');
    assert.equal(await text(page, 5), 'eig(A)');
    await until(async () => /^=\s*\[1, 3\]/.test((await extra(page))[4] || ''), { what: 'eig(A) = [1, 3]' });
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'what students type: ∛, [1..5], seq, mode, iqr, limit, arcsinh and trunc work, and the names type upright (1.75.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['∛27', '[1..5]', 'seq(n^2, n, 1, 4)', 'mode([3, 3, 1, 7, 7, 7])', 'limit(sin(x)/x, x, 0)', 'y = arcsinh(x)', '', '', '']);
    const out = await extra(page);
    assert.match(out[0], /^=\s*3\b/);
    assert.match(out[1], /^=\s*\[1, 2, 3, 4, 5\]/);
    assert.match(out[2], /^=\s*\[1, 4, 9, 16\]/, 'seq is a list comprehension');
    assert.match(out[3], /^=\s*7\b/);
    assert.match(out[4], /^=\s*1\b/);
    assert.ok(await page.$eval(`${row(6)} .row-icon`, (i) => i.classList.contains('graphable')), 'y = arcsinh(x) is a curve');
    // typed: each is one upright name, not letters multiplied
    await typeIn(page, 7, 'arcsinh(1');
    assert.ok(await page.$(`${row(7)} .mq-operator-name`), 'arcsinh set as a function name');
    assert.equal(await text(page, 7), 'arcsinh(1)');
    await until(async () => /^=\s*0\.881373587/.test((await extra(page))[6] || ''), { what: 'arcsinh(1) = 0.881373587' });
    await typeIn(page, 8, 'trunc(-2.7');
    assert.equal(await text(page, 8), 'trunc(-2.7)');
    await until(async () => /^=\s*−2\b/.test((await extra(page))[7] || ''), { what: 'trunc(−2.7) = −2' });
    await typeIn(page, 9, 'iqr([1,2,3,4,5,6,7,8');
    assert.ok(await page.$(`${row(9)} .mq-operator-name`), 'iqr set as a function name');
    await until(async () => /^=\s*4\b/.test((await extra(page))[8] || ''), { what: 'iqr = 4' });
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'eigvec(A) gives eigenvectors as columns, and P diag(eig(A)) inv(P) is A again; a defective matrix says so (1.76.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['A = [[4, 1], [2, 3]]', 'P = eigvec(A)', 'P * diag(eig(A)) * inv(P)', 'eigvec([[2, 1], [0, 2]])', '']);
    const grid = (n) =>
      page.$eval(`${row(n)} .row-result .val-matrix .mat`, (g) => {
        const cols = getComputedStyle(g).gridTemplateColumns.split(' ').length;
        const cells = [...g.children].map((c) => c.textContent);
        return cells.reduce((rows, c, i) => (i % cols ? rows[rows.length - 1].push(c) : rows.push([c]), rows), []);
      });
    assert.deepEqual(await grid(2), [['1', '1'], ['−2', '1']], 'columns: (1, −2) for 2 and (1, 1) for 5, in whole numbers');
    assert.deepEqual(await grid(3), [['4', '1'], ['2', '3']]);
    assert.ok(await page.$(`${row(4)}.error`), 'a defective matrix is an error');
    assert.match(await page.$eval(row(4), (r) => r.textContent), /repeated 2 times but has only 1 independent eigenvector/);
    // typed: eigenvectors is one upright name and the same function
    await typeIn(page, 5, 'eigenvectors(A');
    assert.ok(await page.$(`${row(5)} .mq-operator-name`), 'eigenvectors set as a function name');
    await until(async () => !!(await page.$(`${row(5)} .val-matrix`)), { what: 'eigenvectors(A) is a matrix' });
    assert.deepEqual(await grid(5), [['1', '1'], ['−2', '1']]);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'solve(…) of one polynomial lists its complex solutions too, in conjugate pairs with exact forms (1.76.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['solve(z^3 = 1)', 'solve(x^2 = -4)', 'solve(x^4 = 16)', '']);
    const chips = (n) => page.$$eval(`${row(n)} .row-system .fit-item`, (c) => c.map((x) => x.textContent));
    await until(async () => (await chips(1)).length === 2, { what: 'two chips under solve(z^3 = 1)' });
    const one = await chips(1);
    assert.equal(one[0], 'z = 1');
    assert.match(one[1], /^z = −0\.5 ± 0\.8660254038i = −1\/2 ± \(√3\/2\)i$/);
    assert.deepEqual(await chips(2), ['x = ±2i', 'no real solution'], 'not "no solution found near 0"');
    assert.equal(await page.getAttribute(`${row(2)} .row-system`, 'title'), 'A polynomial: all its solutions, from its roots');
    assert.deepEqual(await chips(3), ['x = −2', 'x = 2', 'x = ±2i']);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'solve(…) of a polynomial with complex coefficients lists each root on its own: the cube roots of −8i (1.77.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['solve(z^3 = -8i)', 'solve(z^2 - (1 + i) z + i = 0)', '']);
    const chips = (n) => page.$$eval(`${row(n)} .row-system .fit-item`, (c) => c.map((x) => x.textContent));
    await until(async () => (await chips(1)).length === 4, { what: 'three roots and a note under solve(z^3 = −8i)' });
    assert.deepEqual(await chips(1), ['z = −1.732050808 − i = −√3 − i', 'z = 2i', 'z = 1.732050808 − i = √3 − i', 'no real solution']);
    assert.deepEqual(await chips(2), ['z = 1', 'z = i'], 'a real root as usual, then i');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'linregttest, linregtint, anova and ftest report under the row; linregtint and randint type as names; 2^(1+1)(1+2) is 64 (1.77.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['X = [1, 2, 3, 4, 5]', 'Y = [2, 4.1, 5.9, 8.2, 9.9]', 'linregttest(X, Y)', 'anova([1, 2, 3], [2, 3, 4], [5, 6, 7])', 'ftest(2.1, 12, 1.4, 15)', '', '', '']);
    await typeIn(page, 6, 'linregtint(X,Y,95');
    await typeIn(page, 7, 'randint(1,6');
    await typeIn(page, 8, '2^(1+1)(1+2'); // both groups in the exponent: 2^6, not 2^2·3
    await page.waitForTimeout(300);
    assert.equal(await text(page, 6), 'linregtint(X,Y,95)');
    assert.equal(await text(page, 7), 'randint(1,6)');
    assert.ok(!(await page.$('#calcRows .mq-int')), 'no integral sign was made on the way');
    assert.ok(await page.$(`${row(6)} .mq-operator-name`), 'set as a function name');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no row is an error');
    const out = await extra(page);
    assert.match(out[2], /^=\s*0\.0000294754/, 'the value is p for β ≠ 0');
    assert.match(out[2], /t = 42\.11 df = 3 p = .*\(β ≠ 0\)/);
    assert.match(out[3], /^=\s*0\.006591796875.*F = 13/);
    assert.match(out[4], /^=\s*0\.155095.*F = 2\.25/);
    assert.match(out[5], /^=\s*\[1\.8396, 2\.1404\]/);
    assert.match(out[6], /^=\s*[1-6]\b/);
    assert.match(out[7], /^=\s*64\b/, 'an exponent of two bracketed groups keeps them together');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'stats(L) shows the five numbers and n, x̄, s, σ; nullspace, spearman and unique type as names; an unknown function says so (1.78.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['L = [5, 1, 4, 1, 3]', 'stats(L)', 'rnak([[1, 2], [2, 4]])', '', '', '']);
    await typeIn(page, 4, 'nullspace([[1,2],[2,4');
    await typeIn(page, 5, 'spearman(L,[2,0,9,1,3');
    await typeIn(page, 6, 'unique(L');
    await page.click(`${row(1)} .row-mq`, { position: { x: 4, y: 12 } }); // away from the typed rows
    await page.waitForTimeout(300);
    assert.equal(await text(page, 4), 'nullspace([[1,2],[2,4]])');
    assert.equal(await text(page, 5), 'spearman(L,[2,0,9,1,3])');
    assert.equal(await text(page, 6), 'unique(L)');
    for (const n of [4, 5, 6]) assert.ok(await page.$(`${row(n)} .mq-operator-name`), `row ${n}: set as a function name`);
    const out = await extra(page);
    assert.match(out[1], /^=\s*\[1, 1, 3, 4\.5, 5\]/, 'the five-number summary');
    assert.match(out[1], /n = 5 x̄ = 2\.8 s = 1\.789 σ = 1\.6 Σx = 14 Σx² = 52/);
    assert.equal(await page.$eval(`${row(3)} .row-msg`, (e) => e.textContent), '“rnak” isn’t a function Inkwell knows — did you mean rank(…)?');
    assert.equal(await page.$(`${row(3)} .row-sliders`), null, 'no slider buttons for r, n, a, k');
    assert.match(out[3], /2.*−1/, 'nullspace: the column (2, −1)');
    assert.match(out[4], /^=\s*0\.66688/);
    assert.match(out[5], /^=\s*\[5, 1, 4, 3\]/);
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 1, 'only the misspelt row is an error');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a sum to ∞ typed with the Σ sign settles (π²/6) or says why not; d²/dx² typed as a fraction; a nested limit is quick (1.79.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['', '', 'sum((-1)^n, n, 0, inf)', 'y - 1 = lim(lim(7, x, 1), x, 0)', 'y = sum(x^n/n!, n, 0, inf)', 'd^2/dx^2 (x+1)^3', '']);
    const keys = async (n, list) => {
      await page.click(`${row(n)} .row-mq`, { position: { x: 4, y: 12 } });
      for (const k of list) {
        if (/^(Up|Down|Left|Right)$/.test(k)) await page.keyboard.press(`Arrow${k}`);
        else await page.keyboard.type(k);
      }
      await page.waitForTimeout(150);
    };
    // Σ, the lower box, up to the upper box for ∞, right to the term
    await keys(1, ['sum', 'n=1', 'Up', 'infty', 'Right', '1/n^2']);
    assert.equal(await text(page, 1), 'sum(1/n^2, n, 1, inf)');
    // d^2 over dx^2: "/" takes d² as the top of the fraction
    await keys(2, ['d^2', 'Right', '/', 'dx^2', 'Right', 'Right', 'x^3']);
    assert.equal(await text(page, 2), 'd^2/dx^2 x^3');
    await page.click(`${row(7)} .row-mq`, { position: { x: 4, y: 12 } }); // away from the typed rows
    await page.waitForTimeout(400);
    const out = await extra(page);
    assert.match(out[0], /1\.644934067/, 'Σ 1/n² from 1 to ∞');
    assert.match(out[0], /π/, 'and its exact value π²/6');
    assert.equal(await page.$eval(`${row(3)} .row-msg`, (e) => e.textContent), 'This sum doesn’t settle: its terms don’t go to 0');
    assert.match(out[3], /y\s*=\s*8/, 'the nested limit is 7, so y = 8');
    assert.equal(await text(page, 6), 'd^2/dx^2 (x+1)^3', 'd²/dx² stays one fraction through the editor');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 1, 'only Σ (−1)ⁿ is an error');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a slope field typed as dy/dx draws segments; y(0) = 1 under it draws the solution through (0, 1); its icon hides it (1.80.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['y(3) = 0', '', '', "y' = y(1 - y/4)", 'y(0) = 0.5', 'y(2)', '']);
    const keys = async (n, list) => {
      await page.click(`${row(n)} .row-mq`, { position: { x: 4, y: 12 } });
      for (const k of list) {
        if (/^(Up|Down|Left|Right)$/.test(k)) await page.keyboard.press(`Arrow${k}`);
        else await page.keyboard.type(k);
      }
      await page.waitForTimeout(150);
    };
    // dy over dx: "/" takes dy as the top of the fraction
    await keys(2, ['dy/dx', 'Right', '=x-y']);
    assert.match(await text(page, 2), /^dy\/dx\s*=\s*x-y$/);
    await keys(3, ['y(0', 'Right', '=1']);
    assert.match(await text(page, 3), /^y\(0\)\s*=\s*1$/);
    await page.click(`${row(7)} .row-mq`, { position: { x: 4, y: 12 } }); // away from the typed rows
    await page.waitForTimeout(500);
    const want = (4 / (1 + 7 * Math.exp(-2))).toPrecision(10).replace(/0+$/, '');
    assert.match((await extra(page))[5], new RegExp(want.replace('.', '\\.')), `y(2) is the logistic solution's value there, ${want}`);
    assert.equal(await page.$eval(`${row(1)} .row-msg`, (e) => e.textContent), 'y(a) = b starts a solution of a slope field: write dy/dx = … in a row above it');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 1, 'only the y(a) = b with no field above it is an error');
    assert.equal(await page.$$eval('#calcRows .row-icon.graphable', (r) => r.length), 4, 'two fields and two solutions, each with its colour dot');
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const rowColor = (i) => page.$eval(`#calcRows .calc-row:nth-child(${i}) .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    const close = (a, b, tol) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= tol;
    const onCurve = async (n, wx, wy) => {
      const want = await rowColor(n);
      for (const [dx, dy] of [[0, 0], [0.025, 0], [-0.025, 0], [0, 0.025], [0, -0.025]]) if (close(await pixel(wx + dx, wy + dy), want, 90)) return true;
      return false;
    };
    // y = x − 1 + 2e^(−x) through (0, 1); the logistic curve through (0, 0.5) rises towards 4
    assert.ok(await onCurve(3, 2.5, 1.5 + 2 * Math.exp(-2.5)), 'the solution of dy/dx = x − y through (0, 1)');
    assert.ok(await onCurve(3, -1, -2 + 2 * Math.E), 'and to the left of its start');
    assert.ok(await onCurve(5, 2, 4 / (1 + 7 * Math.exp(-2))), 'the logistic solution through (0, 0.5)');
    // the segments of the field: count the pixels of row 2's colour in a box, then hide the field with its icon
    const inBox = (want) =>
      page.evaluate((want) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        const d = c.getContext('2d').getImageData(Math.round((r.width / 2 - 7 * 40) * k), Math.round((r.height / 2 + 1 * 40) * k), Math.round(120 * k), Math.round(80 * k)).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - want[0]) + Math.abs(d[i + 1] - want[1]) + Math.abs(d[i + 2] - want[2]) < 160) n++;
        return n;
      }, want);
    const fieldColor = await rowColor(2);
    const before = await inBox(fieldColor);
    assert.ok(before > 40, `the field's segments are drawn (${before} pixels of its colour)`);
    await page.click(`${row(2)} .row-icon`);
    await page.waitForTimeout(300);
    const after = await inBox(fieldColor);
    assert.ok(after < before / 4, `hidden, they go (${before} → ${after})`);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'the start of a solution y(a) = b drags when a and b are sliders, and its curve follows (1.81.0)'() {
    const { ctx, page, errors } = await openInkwell();
    const id = await openCalc(page, ['a = 0', 'b = 1', 'dy/dx = x - y', 'y(a) = b', 'y(2)', 'y(0) = -2', '']);
    const cursorAt = async (wx, wy) => {
      const [x, y] = await screenOf(page, wx, wy);
      await page.mouse.move(x, y);
      await page.waitForTimeout(50);
      return page.$eval('#graphCanvas', (c) => c.style.cursor);
    };
    const drag = async ([wx, wy], [tx, ty]) => {
      const [x, y] = await screenOf(page, wx, wy);
      const [x2, y2] = await screenOf(page, tx, ty);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move((x + x2) / 2, (y + y2) / 2, { steps: 4 });
      await page.mouse.move(x2, y2, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(250);
    };
    assert.equal(await cursorAt(0, 1), 'grab', 'the start (a, b) can be grabbed');
    assert.notEqual(await cursorAt(0, -2), 'grab', 'a start with plain numbers can’t');
    const y2 = (a, b) => 2 - 1 + (b - a + 1) * Math.exp(a - 2); // y = x − 1 + (b − a + 1)e^(a − x)
    const shown = async () => Number(((await extra(page))[4].match(/−?[\d.]+/) || [''])[0].replace('−', '-'));
    assert.ok(Math.abs((await shown()) - y2(0, 1)) < 1e-8, 'y(2) from (0, 1)');
    await drag([0, 1], [-1, 3]);
    assert.equal(await text(page, 1), 'a = -1');
    assert.equal(await text(page, 2), 'b = 3');
    assert.ok(Math.abs((await shown()) - y2(-1, 3)) < 1e-8, 'y(2) follows the new start');
    assert.equal(await cursorAt(-1, 3), 'grab', 'the start is now at (−1, 3)');
    await page.waitForTimeout(700);
    const saved = (await page.evaluate(async (id) => (await Store.get(id)).calc.rows, id)).map((r) => r.text);
    assert.deepEqual(saved.slice(0, 2), ['a = -1', 'b = 3'], 'saved when the drag ends');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'euler(X, n) under a start lists its steps, compares with the solution and draws its steps (1.81.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['dy/dx = x + y', 'y(0) = 1', 'euler(1, 2)', 'euler(-1, 2)', '']);
    await page.waitForTimeout(300);
    const out = await extra(page);
    assert.match(out[2], /=\s*2\.5/);
    for (const part of ['h = 0.5', 'y(0.5) = 1.5', 'y(1) = 2.5', 'the solution’s y(1) = 3.4365637']) assert.ok(out[2].includes(part), `${part} in “${out[2]}”`);
    assert.equal(await page.$$eval('#calcRows .row-icon.graphable', (r) => r.length), 4, 'the field, the solution and both runs of Euler’s method can be hidden');
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const rowColor = (i) => page.$eval(`#calcRows .calc-row:nth-child(${i}) .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    const close = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= 90;
    const want = await rowColor(3);
    // (the step to (0.5, 1.5) sits under the start's "(0, 1)" tag)
    assert.ok(close(await pixel(1, 2.5), want), 'the last step, (1, 2.5), is a dot of its row’s colour');
    assert.ok(close(await pixel(0.75, 2), want), 'and the line to it from (0.5, 1.5) passes (0.75, 2)');
    // hidden with its icon, the steps go; the number stays
    await page.click(`${row(3)} .row-icon`);
    await page.waitForTimeout(250);
    assert.ok(!close(await pixel(0.75, 2), want), 'hidden');
    assert.match((await extra(page))[2], /=\s*2\.5/);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a Riemann sum lists Δx and the integral and draws its rectangles, under the curve and below the axis (1.82.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['n = 4', 'leftsum(x^2, 0, 2, n)', 'trapsum(x, -2, 0, 2)', '']);
    await page.waitForTimeout(300);
    const out = await extra(page);
    assert.match(out[1], /=\s*1\.75/);
    for (const part of ['Δx = 0.5', 'the integral = 2.6666667']) assert.ok(out[1].includes(part), `${part} in “${out[1]}”`);
    assert.match(out[2], /=\s*−2/);
    assert.equal(await page.$$eval('#calcRows .row-icon.graphable', (r) => r.length), 2, 'both sums can be hidden');
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const bg = await pixel(-6.2, 3.3);
    const differs = (a, b = bg) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 30;
    // the 4th rectangle is [1.5, 2] × [0, 2.25]; the 3rd is [1, 1.5] × [0, 1]
    assert.ok(differs(await pixel(1.8, 1.2)), 'inside the last rectangle is tinted');
    assert.ok(!differs(await pixel(1.3, 1.6)), 'above the third is not');
    // trapezoids of y = x on [−2, 0] lie below the axis
    assert.ok(differs(await pixel(-1.2, -0.6)), 'between y = x and the axis, below it, is tinted');
    assert.ok(!differs(await pixel(-1.2, -1.6)), 'below the line y = x is not');
    // hidden with its icon, the rectangles go; the number stays
    await page.click(`${row(2)} .row-icon`);
    await page.waitForTimeout(250);
    assert.ok(!differs(await pixel(1.8, 1.2)), 'hidden');
    assert.match((await extra(page))[1], /=\s*1\.75/);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a complex dot drags when z = a + b i uses sliders, and stays on the graph on the real axis (1.84.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['a = 3', 'b = 1', 'z = a + b i', 'w = 2 + i', '']);
    const cursorAt = async (wx, wy) => {
      const [x, y] = await screenOf(page, wx, wy);
      await page.mouse.move(x, y);
      await page.waitForTimeout(50);
      return page.$eval('#graphCanvas', (c) => c.style.cursor);
    };
    const drag = async ([wx, wy], [tx, ty]) => {
      const [x, y] = await screenOf(page, wx, wy);
      const [x2, y2] = await screenOf(page, tx, ty);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move((x + x2) / 2, (y + y2) / 2, { steps: 4 });
      await page.mouse.move(x2, y2, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(250);
    };
    assert.equal(await cursorAt(3, 1), 'grab', 'z = a + b i can be grabbed');
    assert.notEqual(await cursorAt(2, 1), 'grab', '2 + i, with no sliders, can’t');
    await drag([3, 1], [2, -1]);
    assert.equal(await text(page, 1), 'a = 2');
    assert.equal(await text(page, 2), 'b = -1');
    assert.match((await extra(page))[2], /^=\s*2 − i/);
    // onto the real axis: z = 1 is real, and its dot stays to be dragged off again
    await drag([2, -1], [1, 0]);
    assert.equal(await text(page, 1), 'a = 1');
    assert.equal(await text(page, 2), 'b = 0');
    assert.match((await extra(page))[2], /^=\s*1\b/);
    assert.equal(await cursorAt(1, 0), 'grab', 'the dot is still there at (1, 0)');
    await drag([1, 0], [-2, 2]);
    assert.equal(await text(page, 1), 'a = -2');
    assert.equal(await text(page, 2), 'b = 2');
    assert.match((await extra(page))[2], /^=\s*−2 \+ 2i/);
    assert.equal(await text(page, 4), 'w = 2 + i', 'the other row is as it was');
    // from the keyboard (1.48.0): Enter picks the dot up, → moves a, Enter puts it down
    const press = async (key) => {
      await page.keyboard.press(key);
      await page.waitForTimeout(60);
      return page.$eval('.graph-speech', (e) => e.textContent.trim());
    };
    await page.focus('#graphCanvas');
    await page.waitForTimeout(80);
    let said = '';
    for (let k = 0; k < 4 && !/Enter picks it up/.test(said); k++) said = await press('ArrowDown');
    assert.match(said, /−2 \+ 2i.*Enter picks it up/);
    assert.match(await press('Enter'), /^Holding/);
    await press('ArrowRight');
    const put = (await press('Enter')).match(/^Put down at \((−1\.\d+), 2\)$/);
    assert.ok(put, 'one step of a to the right');
    assert.equal(await text(page, 1), `a = ${put[1].replace('−', '-')}`);
    assert.equal(await text(page, 2), 'b = 2');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a second-order equation y″ = −y typed in the editor, with y(0) = 1 and y′(0) = 0 under it, draws cos x (1.85.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['', "y'(0) = 0", 'y(0) = 1', 'y(pi)', '']);
    await page.click(`${row(1)} .row-mq`, { position: { x: 4, y: 12 } });
    await page.keyboard.type("y''=-y");
    await page.click(`${row(5)} .row-mq`, { position: { x: 4, y: 12 } }); // away from the typed row
    await page.waitForTimeout(500);
    assert.match(await text(page, 1), /^y''\s*=\s*-y$/);
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no errors');
    assert.match((await extra(page))[3], /^=\s*−(1|0\.9999999999)\b/, 'y(π) = cos π = −1');
    assert.equal(await page.$$eval('#calcRows .row-icon.graphable', (r) => r.length), 1, 'the solution, on the y(0) = 1 row');
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const want = await page.$eval(`${row(3)} .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    const close = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= 90;
    const onCurve = async (wx, wy) => {
      for (const [dx, dy] of [[0, 0], [0.025, 0], [-0.025, 0], [0, 0.025], [0, -0.025]]) if (close(await pixel(wx + dx, wy + dy), want)) return true;
      return false;
    };
    // (away from the points of interest at multiples of π/2, whose grey dots sit on the curve)
    for (const x of [1, 2.5, -2]) assert.ok(await onCurve(x, Math.cos(x)), `cos x at x = ${x}`);
    // without the slope it says what's missing
    await page.click(`${row(2)} .row-mq`, { position: { x: 4, y: 12 } });
    await page.keyboard.press('Control+A');
    await page.keyboard.type('1'); // the row is now just a number
    await page.click(`${row(5)} .row-mq`, { position: { x: 4, y: 12 } });
    await page.waitForTimeout(500);
    assert.equal(await page.$eval(`${row(3)} .row-msg`, (e) => e.textContent), 'y″ = … needs a starting slope too: write y′(a) = c in a row under it');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'the start of a second-order solution drags like a first-order one when y(a) = b uses sliders (1.85.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['a = 0', 'b = 1', "y'' = -y", 'y(a) = b', "y'(a) = 0", 'y(a + 1)', '']);
    const [x0, y0] = await screenOf(page, 0, 1);
    const [x1, y1] = await screenOf(page, 1, 2);
    await page.mouse.move(x0, y0);
    await page.waitForTimeout(50);
    assert.equal(await page.$eval('#graphCanvas', (c) => c.style.cursor), 'grab');
    await page.mouse.down();
    await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 });
    await page.mouse.move(x1, y1, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    assert.equal(await text(page, 1), 'a = 1');
    assert.equal(await text(page, 2), 'b = 2');
    // y = 2cos(x − a): one unit on from the start it is 2cos 1
    const shown = Number(((await extra(page))[5].match(/−?[\d.]+/) || [''])[0].replace('−', '-'));
    assert.ok(Math.abs(shown - 2 * Math.cos(1)) < 1e-8, `y(a + 1) = 2cos 1, not ${shown}`);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a complex result lists its polar form, and cis(θ) types as a function name (1.83.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['1 + i', 'z = 3 + 4i', '2 cis(pi/3)', '']);
    await page.waitForTimeout(300);
    const out = await extra(page);
    for (const part of ['r = √2 ≈ 1.4142136', 'θ = π/4 ≈ 0.78539816']) assert.ok(out[0].includes(part), `${part} in “${out[0]}”`);
    for (const part of ['r = 5', 'θ = 0.92729522']) assert.ok(out[1].includes(part), `${part} in “${out[1]}”`);
    for (const part of ['r = 2', 'θ = π/3 ≈ 1.0471976']) assert.ok(out[2].includes(part), `${part} in “${out[2]}”`);
    // the exact form stays beside the chips: 2 cis(π/3) = 1 + √3 i
    const exact = await page.$$eval(`${row(3)} .row-exact`, (b) => b.map((x) => x.title.replace('Exact value: click to copy ', '')));
    assert.deepEqual(exact, ['1 + sqrt(3)i']);
    // cis is upright in the editor, like sin (an operator name), not c·i·s in italics
    const cisUpright = await page.$eval(`${row(3)} .row-mq`, (e) => [...e.querySelectorAll('.mq-operator-name')].map((n) => n.textContent).join(''));
    assert.match(cisUpright, /cis/);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'polar and parametric curves are drawn, can be picked, and theta types as a symbol'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['r=1+cos(theta)', '(cos(t), sin(t))', '(t, t^2){-1<=t<=1}', '']);
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const bg = await pixel(-7.1, -4.3);
    const differs = (a, b = bg, tol = 30) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > tol;
    const rowColor = (i) => page.$eval(`#calcRows .calc-row:nth-child(${i}) .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    const onCurve = async (row, wx, wy) => {
      const want = await rowColor(row);
      for (const [dx, dy] of [[0, 0], [0.025, 0], [-0.025, 0], [0, 0.025], [0, -0.025]]) if (!differs(await pixel(wx + dx, wy + dy), want, 90)) return true;
      return false;
    };
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no row is an error');
    assert.equal(await page.$$eval('#calcRows .row-icon.graphable', (r) => r.length), 3, 'each curve has its colour dot');
    // cardioid r = 1 + cos(theta): (2, 0) on the right and nothing left of its cusp (the circle, drawn later, covers (0, 1))
    assert.ok(await onCurve(1, 2 * Math.cos(0.1) ** 2, 2 * Math.cos(0.1) * Math.sin(0.1)), 'the cardioid reaches the point at theta = 0.1, next to (2, 0)');
    // (its top at theta = pi/3 carries a maximum dot, so probe theta = 1.2)
    assert.ok(await onCurve(1, (1 + Math.cos(1.2)) * Math.cos(1.2), (1 + Math.cos(1.2)) * Math.sin(1.2)), 'and the point at theta = 1.2');
    assert.equal(await onCurve(1, -1.5, 0), false, 'but nothing to the left of its cusp');
    // the unit circle from (cos t, sin t), all the way round
    for (const [x, y] of [0.3, 1.9, 3.5, 5.1].map((a) => [Math.cos(a), Math.sin(a)])) assert.ok(await onCurve(2, x, y), `the circle passes through (${x.toFixed(2)}, ${y.toFixed(2)})`);
    // (t, t^2) only for -1 <= t <= 1
    assert.ok((await onCurve(3, 0.5, 0.25)) && (await onCurve(3, -0.9, 0.81)), 'the parabola piece is drawn');
    assert.equal(await onCurve(3, 1.5, 2.25), false, 'and stops at t = 1');
    // clicking a curve picks its row
    const rect = await (await page.$('#graphCanvas')).boundingBox();
    await page.mouse.click(rect.x + rect.width / 2 + Math.cos(3.5) * 40, rect.y + rect.height / 2 - Math.sin(3.5) * 40); // on the circle, off the axes (a click on an axis crossing picks its point of interest instead)
    await page.waitForTimeout(200);
    const selected = await page.$$eval('#calcRows .calc-row', (rows) => rows.findIndex((r) => r.classList.contains('selected')));
    assert.equal(selected, 1, 'the click picked the circle row');
    // typing theta in the editor gives the symbol and a curve
    await typeIn(page, 4, 'r=2sin(theta');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 4), 'r=2sin(theta)', 'the text keeps the word theta');
    assert.match(await page.$eval(`${row(4)} .row-mq`, (e) => e.innerText), /θ/, 'and the editor shows θ');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.ok(await onCurve(4, 2 * Math.sin(1.2) * Math.cos(1.2), 2 * Math.sin(1.2) ** 2), 'r = 2 sin(theta) is a circle through (0, 2): checked at theta = 1.2, since the dot sits on the exact point');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'sums and products typed the Desmos way: sum gives the sign with boxes for the limits'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['']);
    const keys = async (n, list) => {
      await page.click(`${row(n)} .row-mq`, { position: { x: 4, y: 12 } });
      for (const k of list) {
        if (/^(Up|Down|Left|Right)$/.test(k)) await page.keyboard.press(`Arrow${k}`);
        else await page.keyboard.type(k);
      }
      await page.waitForTimeout(150);
    };
    // lower box first (n=1), up for the upper limit, right to the summand
    await keys(1, ['sum', 'n=1', 'Up', '10', 'Right', 'n^2']);
    assert.equal(await text(page, 1), 'sum(n^2, n, 1, 10)');
    await page.keyboard.press('Enter');
    await keys(2, ['prod', 'k=1', 'Up', '5', 'Right', 'k']);
    assert.equal(await text(page, 2), 'prod(k, k, 1, 5)');
    await page.waitForTimeout(300);
    const out = await extra(page);
    assert.match(out[0], /385/, 'the sum of squares 1..10');
    assert.match(out[1], /120/, '5!');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'powers on function names and log bases typed the textbook way: sin^2(x), cos^-1, log_2(8)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['']);
    const keys = async (list) => {
      for (const k of list) {
        if (k === 'Right' || k === 'Enter') await page.keyboard.press(k === 'Right' ? 'ArrowRight' : 'Enter');
        else await page.keyboard.type(k);
      }
    };
    await page.click(`${row(1)} .row-mq`, { position: { x: 4, y: 12 } });
    await keys(['sin', '^', '2', 'Right', '(x)', 'Enter']);
    await keys(['cos', '^', '-1', 'Right', '(0.5)', 'Enter']);
    await keys(['log', '_', '2', 'Right', '(8)']);
    await page.waitForTimeout(400);
    assert.equal(await text(page, 1), 'sin^2(x)');
    assert.equal(await text(page, 2), 'cos^(-1)(0.5)');
    assert.match(await text(page, 3), /^log(_2\(8\)|\(8, ?2\))$/);
    const out = await extra(page);
    assert.match(out[1], /1\.047/, 'cos^-1(0.5) is arccos');
    assert.match(out[2], /= ?3\b/, 'log base 2 of 8');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.ok(await page.$(`${row(1)} .mq-supsub`), 'the exponent sits on the word, like sin²(x)');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'infix words and glued log bases typed in the editor: 7 mod 3, 5 choose 2, log2(8), log10(1000), nthroot'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['']);
    await page.click(`${row(1)} .row-mq`, { position: { x: 4, y: 12 } });
    for (const t of ['7 mod 3', '5 choose 2', 'log2(8)', 'log10(1000)', 'nthroot(3,27)']) {
      await page.keyboard.type(t);
      await page.keyboard.press('Enter');
    }
    await page.waitForTimeout(500);
    const out = await extra(page);
    assert.match(out[0], /= ?1\b/, '7 mod 3');
    assert.match(out[1], /= ?10\b/, '5 choose 2');
    assert.match(out[2], /= ?3\b/, 'log2(8)');
    assert.match(out[3], /= ?3\b/, 'log10(1000)');
    assert.match(out[4], /= ?3\b/, 'nthroot(3, 27)');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'statistics words (mean, median, stdev) typed in the editor evaluate'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['']);
    await page.click(`${row(1)} .row-mq`, { position: { x: 4, y: 12 } });
    await page.keyboard.type('mean(2,4,9)');
    await page.keyboard.press('Enter');
    await page.keyboard.type('median(5,1,3)');
    await page.keyboard.press('Enter');
    await page.keyboard.type('stdevp(2,4,4,4,5,5,7,9)');
    await page.waitForTimeout(400);
    assert.equal(await text(page, 1), 'mean(2,4,9)');
    const out = await extra(page);
    assert.match(out[0], /= ?5\b/);
    assert.match(out[1], /= ?3\b/);
    assert.match(out[2], /= ?2\b/);
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'lists typed in the editor: brackets, ranges, indexing and a scatter plot'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['']);
    await page.click(`${row(1)} .row-mq`, { position: { x: 4, y: 12 } });
    const line = async (t) => {
      await page.keyboard.type(t);
      await page.keyboard.press('Enter');
    };
    await line('L=[1...5]');
    await line('L[2]+total(L)');
    await line('(L,L^2)');
    await line('L[L>3]');
    await page.keyboard.type('[n^2'); // ^ opens the exponent box: Right steps out of it, as in Desmos
    await page.keyboard.press('ArrowRight');
    await line('for n=L]');
    await page.waitForTimeout(500);
    assert.equal(await text(page, 1), 'L=[1...5]');
    assert.equal(await text(page, 2), 'L[2]+total(L)');
    assert.equal(await text(page, 3), '(L,L^2)');
    const out = await extra(page);
    assert.match(out[0], /\[1, 2, 3, 4, 5\]/);
    assert.match(out[1], /17/);
    assert.equal(await text(page, 4), 'L[L>3]');
    assert.match(out[3], /\[4, 5\]/, 'a filter typed in the editor');
    assert.equal(await text(page, 5), '[n^2 for n=L]');
    assert.match(out[4], /\[1, 4, 9, 16, 25\]/, 'a comprehension typed in the editor');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    // the dots are drawn at (1, 1), (2, 4) and (3, 9) in the row's colour (the default view is 40 px per unit)
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const bg = await pixel(-7.1, -4.3);
    const want = await page.$eval(`${row(3)} .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    const near3 = (a, b, tol) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= tol;
    for (const [x, y] of [[1, 1], [2, 4], [3, 9]]) assert.ok(near3(await pixel(x, y), want, 90), `a dot at (${x}, ${y})`);
    assert.equal(near3(await pixel(2, 2), want, 90), false, 'and none between them');
    assert.ok(!near3(bg, want, 90));
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a scatter plot that starts off screen is brought into view'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['L = [1000...1004]', '(L, 2L)']);
    await page.waitForTimeout(500);
    const want = await page.$eval(`${row(2)} .row-icon`, (e) => (getComputedStyle(e).color.match(/\d+/g) || []).slice(0, 3).map(Number));
    const count = () =>
      page.evaluate((want) => {
        const c = document.querySelector('#graphCanvas');
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - want[0]) + Math.abs(d[i + 1] - want[1]) + Math.abs(d[i + 2] - want[2]) < 40) n++;
        return n;
      }, want);
    assert.ok((await count()) > 60, 'five dots are on the canvas without the user having to pan there');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'the ? panel lists what can be typed and adds an example as a row'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['x+1']);
    await page.click('#calcGraph .graph-ctl button[data-graph=help]');
    assert.equal(await page.isVisible('.calc-help'), true);
    assert.equal(await page.textContent('.calc-help .gs-title'), 'What can I type?');
    await page.click('.calc-help .help-ex:has-text("x^2 + y^2 = 9")');
    await until(async () => (await page.$$('#calcRows .calc-row')).length >= 3, { what: 'the example row' });
    assert.equal(await text(page, 2), 'x^2 + y^2 = 9');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.ok((await page.$$eval('#calcRows .row-icon.graphable', (r) => r.length)) >= 2, 'the circle is drawn: it has a colour dot');
    // the two panels don't stack, and Escape closes the help
    await page.click('#calcGraph .graph-ctl button[data-graph=settings]');
    assert.equal(await page.isVisible('.calc-help'), false);
    await page.click('#calcGraph .graph-ctl button[data-graph=help]');
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('.calc-help'), false);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'Calc settings has the typeset switch and it sticks'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['x^2/4']);
    assert.equal(await page.getAttribute('#calcGraph .graph-ctl button[data-graph=settings]', 'title'), 'Calc settings');
    await page.click('#calcGraph .graph-ctl button[data-graph=settings]');
    assert.equal(await page.textContent('.graph-settings .gs-title'), 'Calc settings');
    assert.equal(await page.isChecked('.gs-typeset input'), true, 'on by default');
    await page.uncheck('.gs-typeset input');
    await until(async () => (await page.evaluate(() => Store.getSettings())).typesetMath === false);
    await until(async () => (await page.$$('#calcRows .row-mq .mq-editable-field')).length === 0, { what: 'plain rows' });
    await page.reload();
    await page.waitForTimeout(800);
    assert.equal(await page.$('#typesetMath'), null, 'the old Appearance switch is gone');
    assert.deepEqual(errors, []);
    await ctx.close();
  },
  async 'random numbers stay put while typing; 🎲 rolls again, and the seed is saved with the note'() {
    const { ctx, page, errors } = await openInkwell();
    const id = await openCalc(page, ['L = randint(1, 6, 5)', 'total(L)']);
    const vals = async () => (await extra(page)).slice(0, 2).join(' | ');
    const first = await vals();
    assert.match(first, /^= ?\[\d, \d, \d, \d, \d\] \| = ?\d+$/, first);
    assert.ok(await page.$(`${row(1)} .row-reroll`), 'a row with randint has a 🎲 button');
    assert.equal(await page.$(`${row(2)} .row-reroll`), null, 'a row that only uses it does not');
    // typing in another row doesn't change them
    await typeIn(page, 3, '1+1');
    assert.equal(await vals(), first, 'same numbers after an edit elsewhere');
    await page.click(`${row(1)} .row-reroll`);
    await page.waitForTimeout(200);
    const second = await vals();
    assert.notEqual(second, first, 'new numbers (1 in 7776 that they match by chance)');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'row-reroll', 'focus stays on the button for another roll');
    let saved;
    await until(async () => {
      const n = await page.evaluate((id) => Store.get(id), id);
      saved = n.calc.rows[0].seed;
      return Number.isInteger(saved);
    }, { what: 'the seed is saved' });
    await page.reload();
    await page.waitForTimeout(800);
    await page.evaluate((id) => Store.requestOpen(id), id);
    await page.waitForSelector('#calcRows .calc-row');
    await page.waitForTimeout(500);
    assert.equal(await vals(), second, 'the same numbers after a reload');
    // typed in the editor: random is one upright name, not r·a·n·d·o·m
    await typeIn(page, 3, '');
    await page.keyboard.press('End');
    await page.keyboard.type('+random()');
    await page.waitForTimeout(200);
    assert.match((await extra(page))[2], /= ?2\.\d/, `the third row is 1 + 1 + random(): ${await text(page, 3)} → ${(await extra(page))[2]}`);
    assert.ok(await page.$(`${row(3)} .row-mq .mq-operator-name`), 'random typesets as one upright name');
    assert.ok(await page.$(`${row(3)} .row-reroll`));
    assert.deepEqual(errors, []);
    await ctx.close();
  },
  async 'rows with π before a letter open with their content; sin 2x typed in the editor is sin(2x)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['r = 3', '2 pi r', 'y = sin(2 pi x)', '']);
    const shown = await page.$$eval('#calcRows .calc-row .row-mq', (r) => r.map((x) => x.textContent));
    assert.equal(shown[1], '2πr', 'was empty: the editor got \\pir');
    assert.equal(shown[2], 'y=sin(2πx)');
    await typeIn(page, 4, 'sin 2x');
    await page.waitForTimeout(200);
    await typeIn(page, 5, 'sin 2x - sin(2x)');
    await page.waitForTimeout(300);
    const v = await page.evaluate(() => {
      const r = InkMath.evaluate([{ text: document.querySelectorAll('#calcRows .row-input')[4].value }])[0];
      return [r.kind, [0.3, 1.1, -2].map((x) => r.fn(x))];
    });
    assert.equal(v[0], 'graph');
    assert.ok(v[1].every((d) => Math.abs(d) < 1e-12), `sin 2x − sin(2x) is 0 everywhere: ${v[1]}`);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a point whose coordinates are sliders drags: (a, b) moves both, (c, c^2) follows its curve, a step snaps; saved'() {
    const { ctx, page, errors } = await openInkwell();
    const id = await openCalc(page, ['a = 1', 'b = 2', '(a, b)', 'c = -1', '(c, c^2)', '(1, 1)']);
    const cursorAt = async (wx, wy) => {
      const [x, y] = await screenOf(page, wx, wy);
      await page.mouse.move(x, y);
      await page.waitForTimeout(50);
      return page.$eval('#graphCanvas', (c) => c.style.cursor);
    };
    const drag = async ([wx, wy], [tx, ty]) => {
      const [x, y] = await screenOf(page, wx, wy);
      const [x2, y2] = await screenOf(page, tx, ty);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move((x + x2) / 2, (y + y2) / 2, { steps: 4 });
      await page.mouse.move(x2, y2, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(200);
    };
    assert.equal(await cursorAt(1, 2), 'grab', 'the slider point can be grabbed');
    assert.notEqual(await cursorAt(1, 1), 'grab', 'a fixed point can’t');

    await drag([1, 2], [3, -1]);
    assert.equal(await text(page, 1), 'a = 3');
    assert.equal(await text(page, 2), 'b = -1');
    assert.equal(await page.$eval(`${row(1)} .sl-range`, (r) => r.value), '3', 'the slider follows');

    // (c, c²): only c is a slider, so the point moves along y = x² wherever the pointer goes
    await drag([-1, 1], [2, 0]);
    assert.equal(await text(page, 4), 'c = 2');
    assert.equal(await cursorAt(2, 4), 'grab', 'the point is now at (2, 4)');

    // a slider with a step of its own: whole numbers
    await page.click(`${row(1)} .sl-lo`);
    await page.fill(`${row(1)} .lim-step`, '1');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    await drag([3, -1], [4.4, -1]);
    assert.equal(await text(page, 1), 'a = 4', 'on the step');

    // a fixed point: dragging pans the view instead and changes nothing
    await drag([1, 1], [2, 2]);
    assert.deepEqual([await text(page, 1), await text(page, 2), await text(page, 4)], ['a = 4', 'b = -1', 'c = 2']);
    await page.waitForTimeout(700);
    const saved = (await page.evaluate(async (id) => (await Store.get(id)).calc.rows, id)).map((r) => r.text);
    assert.deepEqual(saved.slice(0, 4), ['a = 4', 'b = -1', '(a, b)', 'c = 2'], 'saved when the drag ends');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a point whose coordinates are expressions drags too: (2a + 1, −b) solves for a and b, (c^2, 3) finds the nearer c, (m + n, n) moves both'() {
    const { ctx, page, errors } = await openInkwell();
    const id = await openCalc(page, ['a = 1', 'b = 2', '(2a + 1, -b)', 'c = 1', '(c^2, 3)', 'm = 1', 'n = 1', '(m + n, n)', 'f = 1', 'g = -1', '(f + g, f - g)', 'h = 2', 'k = h / 2', '(k, -3)']);
    const cursorAt = async (wx, wy) => {
      const [x, y] = await screenOf(page, wx, wy);
      await page.mouse.move(x, y);
      await page.waitForTimeout(50);
      return page.$eval('#graphCanvas', (c) => c.style.cursor);
    };
    const drag = async ([wx, wy], [tx, ty]) => {
      const [x, y] = await screenOf(page, wx, wy);
      const [x2, y2] = await screenOf(page, tx, ty);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move((x + x2) / 2, (y + y2) / 2, { steps: 4 });
      await page.mouse.move(x2, y2, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(200);
    };
    assert.equal(await cursorAt(3, -2), 'grab', '(2a + 1, −b) can be grabbed');
    assert.equal(await cursorAt(1, 3), 'grab', '(c², 3)');
    assert.equal(await cursorAt(2, 1), 'grab', '(m + n, n)');
    assert.notEqual(await cursorAt(0, 2), 'grab', '(f + g, f − g): each coordinate needs both sliders');
    assert.equal(await cursorAt(1, -3), 'grab', '(k, −3) with k = h/2: through another row');

    // linear in each slider: the point lands under the pointer
    await drag([3, -2], [5, 1]);
    assert.deepEqual([await text(page, 1), await text(page, 2)], ['a = 2', 'b = -1']);
    assert.equal(await cursorAt(5, 1), 'grab', 'the point is at (5, 1)');
    // rounding: one grid step of x (0.1) is half a step of a
    await drag([5, 1], [4.3, 1]);
    assert.equal(await text(page, 1), 'a = 1.65');

    // c² = 4 from c = 1: c = 2 (the root on this side); y stays 3 (nothing moves it)
    await drag([1, 3], [4, 0]);
    assert.equal(await text(page, 4), 'c = 2');
    assert.equal(await cursorAt(4, 3), 'grab', 'at (4, 3)');

    // (m + n, n): y sets n, then x sets m with that n
    await drag([2, 1], [-3, 4]);
    assert.deepEqual([await text(page, 6), await text(page, 7)], ['m = -7', 'n = 4']);
    await drag([-3, 4], [0, 2]);
    assert.deepEqual([await text(page, 6), await text(page, 7)], ['m = -2', 'n = 2']);

    // k = h/2: h moves, by a round step
    await drag([1, -3], [2.5, -3]);
    assert.equal(await text(page, 12), 'h = 5');
    assert.equal(await text(page, 13), 'k = h / 2', 'the row in between is left alone');

    // from the keyboard: → moves x by a step of the arrow keys, ↑ moves y up (so b goes down, since y = −b)
    await page.click(`${row(3)} .row-mq`);
    await page.focus('#graphCanvas');
    await page.waitForTimeout(80);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(80);
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(80);
    assert.ok(Number((await text(page, 2)).split('=')[1]) < -1, `b went down: ${await text(page, 2)}`);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(80);
    assert.ok(Number((await text(page, 1)).split('=')[1]) > 1.65, `a went up: ${await text(page, 1)}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
    assert.deepEqual([await text(page, 1), await text(page, 2)], ['a = 1.65', 'b = -1'], 'Escape puts it back');

    await page.waitForTimeout(700);
    const saved = (await page.evaluate(async (id) => (await Store.get(id)).calc.rows, id)).map((r) => r.text);
    assert.deepEqual([saved[0], saved[1], saved[3], saved[5], saved[6], saved[11]], ['a = 1.65', 'b = -1', 'c = 2', 'm = -2', 'n = 2', 'h = 5']);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a slider plays back and forth and pauses; its limits and step can be set; dragging keeps its range; all saved'() {
    const { ctx, page, errors } = await openInkwell();
    const id = await openCalc(page, ['a = 2', 'b = 10a', 'y = a x', 'c = 25']);
    const savedRows = () => page.evaluate(async (id) => (await Store.get(id)).calc.rows, id);
    const play = `${row(1)} .sl-play`;
    const range = (n) => page.$eval(`${row(n)} .sl-range`, (r) => [r.min, r.max, r.step, r.value]);
    assert.equal(await page.getAttribute(play, 'aria-label'), 'Play a');
    assert.deepEqual(await range(1), ['-10', '10', '0.1', '2'], 'the automatic range');

    // limits: the low end opens the editor; 0 ≤ a ≤ 5, step 1
    await page.click(`${row(1)} .sl-lo`);
    assert.ok(await page.$eval(`${row(1)} .lim-min`, (i) => i === document.activeElement), 'the low field has focus');
    await page.fill(`${row(1)} .lim-min`, '0');
    await page.fill(`${row(1)} .lim-max`, '5');
    await page.fill(`${row(1)} .lim-step`, '1');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    assert.ok(await page.$eval(`${row(1)} .sl-lo`, (b) => b === document.activeElement), 'focus back on the slider');
    assert.deepEqual(await range(1), ['0', '5', '1', '2']);
    assert.match(await page.getAttribute(`${row(1)} .sl-lo`, 'aria-label'), /0 to 5, step 1/);
    // high not above low: both marked, nothing applied; Escape closes
    await page.click(`${row(1)} .sl-hi`);
    await page.fill(`${row(1)} .lim-max`, '-1');
    await page.keyboard.press('Enter');
    assert.equal(await page.$$eval(`${row(1)} .lim.bad`, (b) => b.length), 2);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    assert.equal(await page.$(`${row(1)} .row-limits`), null, 'Escape closes without applying');
    assert.deepEqual(await range(1), ['0', '5', '1', '2']);

    // ▶: whole steps up to 5, then back down; b follows
    await page.click(play);
    assert.equal(await page.getAttribute(play, 'aria-label'), 'Pause a');
    const seen = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 4600) {
      const t = await text(page, 1);
      if (seen[seen.length - 1] !== t) seen.push(t);
      await page.waitForTimeout(60);
    }
    assert.deepEqual(seen.slice(0, 5), ['a = 2', 'a = 3', 'a = 4', 'a = 5', 'a = 4'], `up by the step and back: ${seen}`);
    await page.click(play);
    assert.equal(await page.getAttribute(play, 'aria-label'), 'Play a');
    const stopped = await text(page, 1);
    await page.waitForTimeout(400);
    assert.equal(await text(page, 1), stopped, 'paused');
    const a = Number(stopped.split('=')[1]);
    assert.match((await extra(page))[1], new RegExp(`${10 * a}`), 'b = 10a follows');
    await page.waitForTimeout(700);
    const rows = await savedRows();
    assert.equal(rows[0].text, stopped, 'the value it stopped at is saved');
    assert.deepEqual(rows[0].slider, { min: 0, max: 5, step: 1 }, 'with its limits');

    // typing in the row stops it; so does grabbing the slider
    await page.click(play);
    await page.waitForTimeout(300);
    await page.click(`${row(1)} .row-mq`);
    await page.keyboard.press('End');
    await page.keyboard.type('0');
    await page.waitForTimeout(300);
    assert.equal(await page.getAttribute(play, 'aria-label'), 'Play a', 'typing stopped it');
    const typed = await text(page, 1);
    await page.waitForTimeout(300);
    assert.equal(await text(page, 1), typed);
    await page.click(play);
    await page.waitForTimeout(200);
    await page.$eval(`${row(1)} .sl-range`, (r) => {
      r.value = '1';
      r.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(300);
    assert.equal(await page.getAttribute(play, 'aria-label'), 'Play a', 'dragging stopped it');
    assert.equal(await text(page, 1), 'a = 1');

    // a slider with no limits of its own keeps the range it had when dragged (it used to change with the value)
    assert.deepEqual((await range(4)).slice(0, 2), ['-30', '30']);
    await page.$eval(`${row(4)} .sl-range`, (r) => {
      r.value = '12';
      r.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(200);
    await page.click(`${row(2)} .row-mq`);
    await page.keyboard.press('End');
    await page.keyboard.type('+0');
    await page.waitForTimeout(800);
    const r4 = await range(4);
    assert.deepEqual(r4.slice(0, 3), ['-30', '30', '0.3'], 'still −30…30 after the next update');
    assert.ok(Math.abs(Number(r4[3]) - 12) < 1e-9, r4[3]);
    assert.equal(await text(page, 4), 'c = 12');
    assert.deepEqual((await savedRows())[3].slider, { min: -30, max: 30 });

    // opening the note again: the limits come back
    await page.evaluate(async (id) => Store.requestOpen(id), id);
    await page.waitForTimeout(700);
    assert.deepEqual((await range(1)).slice(0, 3), ['0', '5', '1']);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a slider plays faster, loops, or plays once to the top and stops; the choices are saved'() {
    const { ctx, page, errors } = await openInkwell();
    const id = await openCalc(page, ['a = 4', 'b = 10a']);
    const savedRows = () => page.evaluate(async (id) => (await Store.get(id)).calc.rows, id);
    const play = `${row(1)} .sl-play`;
    const watch = async (ms) => {
      const seen = [];
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const t = await text(page, 1);
        if (seen[seen.length - 1] !== t) seen.push(t);
        await page.waitForTimeout(20);
      }
      return seen;
    };
    const values = (n) => Array.from({ length: n }, (_, i) => `a = ${i}`);

    // 0 ≤ a ≤ 5, step 1, 4× (the whole range in 1.25 s), once
    await page.click(`${row(1)} .sl-lo`);
    await page.fill(`${row(1)} .lim-min`, '0');
    await page.fill(`${row(1)} .lim-max`, '5');
    await page.fill(`${row(1)} .lim-step`, '1');
    assert.equal(await page.getAttribute(`${row(1)} .lim-speed`, 'aria-label'), 'a: play speed');
    assert.equal(await page.$eval(`${row(1)} .lim-mode`, (s) => s.value), 'bounce', 'back and forth by default');
    await page.selectOption(`${row(1)} .lim-speed`, '4');
    await page.selectOption(`${row(1)} .lim-mode`, 'once');
    await page.click(`${row(1)} .lim-done`);
    await page.waitForTimeout(700);
    assert.equal(await page.$(`${row(1)} .row-limits`), null, 'Done closes the editor');
    assert.deepEqual((await savedRows())[0].slider, { min: 0, max: 5, step: 1, speed: 4, mode: 'once' });
    assert.match(await page.getAttribute(play, 'title'), /once/);

    // once, from 4: up to 5, then it stops by itself and the 5 is saved
    await page.click(play);
    let seen = await watch(700);
    assert.ok(seen.every((t) => t === 'a = 4' || t === 'a = 5') && seen[seen.length - 1] === 'a = 5', `${seen}`);
    assert.equal(await page.getAttribute(play, 'aria-label'), 'Play a', 'stopped at the top');
    await page.waitForTimeout(700);
    assert.equal((await savedRows())[0].text, 'a = 5');

    // ▶ at the top: from the bottom again, every step, 4× fast, and stops at 5
    await page.click(play);
    seen = await watch(1900);
    if (seen[0] === 'a = 5') seen.shift(); // before the first frame
    assert.deepEqual(seen, values(6), `${seen}`);
    assert.equal(await page.getAttribute(play, 'aria-label'), 'Play a');

    // loop at 2×: up to the top, then from the bottom again without stopping
    await page.click(`${row(1)} .sl-lo`);
    await page.selectOption(`${row(1)} .lim-speed`, '2');
    await page.selectOption(`${row(1)} .lim-mode`, 'loop');
    await page.click(`${row(1)} .lim-done`);
    await page.waitForTimeout(200);
    await page.click(play);
    seen = await watch(3400);
    if (seen[0] === 'a = 5') seen.shift();
    assert.deepEqual(seen.slice(0, 7), [...values(6), 'a = 0'], `${seen}`);
    assert.equal(await page.getAttribute(play, 'aria-label'), 'Pause a', 'still playing');
    await page.click(play);
    await page.waitForTimeout(700);
    assert.deepEqual((await savedRows())[0].slider, { min: 0, max: 5, step: 1, speed: 2, mode: 'loop' });

    // opening the note again: the editor shows the choices; 1× back and forth is the default and is not stored
    await page.evaluate(async (id) => Store.requestOpen(id), id);
    await page.waitForTimeout(700);
    assert.match(await page.getAttribute(play, 'title'), /again from the bottom/);
    await page.click(`${row(1)} .sl-hi`);
    assert.equal(await page.$eval(`${row(1)} .lim-speed`, (s) => s.value), '2');
    assert.equal(await page.$eval(`${row(1)} .lim-mode`, (s) => s.value), 'loop');
    await page.selectOption(`${row(1)} .lim-speed`, '1');
    await page.selectOption(`${row(1)} .lim-mode`, 'bounce');
    await page.click(`${row(1)} .lim-done`);
    await page.waitForTimeout(700);
    assert.deepEqual((await savedRows())[0].slider, { min: 0, max: 5, step: 1 });
    assert.match(await page.getAttribute(play, 'title'), /back and forth/);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a deleted expression, table or a cleared calc comes back with Undo; not once the rows have changed since'() {
    const { ctx, page, errors } = await openInkwell();
    const id = await openCalc(page, ['y = x^2', 'a = 3', 'b = a + 1']);
    const texts = () => page.$$eval('#calcRows .row-input', (i) => i.map((x) => x.value));
    const toastText = () => page.$eval('#toast', (t) => (t.classList.contains('show') ? t.querySelector('span').textContent : ''));
    const undo = () => page.click('#toast button');

    await page.hover(row(2));
    await page.click(`${row(2)} .row-del`);
    await page.waitForTimeout(200);
    assert.deepEqual(await texts(), ['y = x^2', 'b = a + 1', '']);
    assert.equal(await toastText(), 'Expression deleted');
    await undo();
    await page.waitForTimeout(300);
    assert.deepEqual(await texts(), ['y = x^2', 'a = 3', 'b = a + 1', ''], 'back in its place');
    assert.match((await extra(page))[2], /4/, 'and b = a + 1 works again');
    await page.waitForTimeout(800);
    assert.deepEqual(await page.evaluate(async (id) => (await Store.get(id)).calc.rows.map((r) => r.text).filter(Boolean), id), ['y = x^2', 'a = 3', 'b = a + 1'], 'saved');

    // a table
    await page.click('.calc-add-table');
    await page.keyboard.type('7');
    await page.waitForTimeout(200);
    const tableRow = await page.$$eval('#calcRows .calc-row', (rows) => rows.findIndex((r) => r.classList.contains('calc-row-table')) + 1);
    await page.hover(row(tableRow));
    await page.click(`${row(tableRow)} .row-del`);
    await page.waitForTimeout(200);
    assert.equal(await toastText(), 'Table deleted');
    assert.equal(await page.$('.calc-table'), null);
    await undo();
    await page.waitForTimeout(300);
    assert.equal(await page.$eval('.calc-table tbody input[data-line="0"][data-col="0"]', (i) => i.value), '7', 'the table is back with its value');

    // Clear all expressions (note menu)
    await page.click('#noteMenuBtn');
    await page.click('text=Clear all expressions');
    await page.waitForTimeout(200);
    assert.deepEqual(await texts(), ['']);
    assert.equal(await toastText(), 'All expressions cleared');
    await undo();
    await page.waitForTimeout(300);
    assert.equal((await texts()).filter(Boolean).length, 3, 'all three expressions back');
    assert.equal(await page.$$eval('.calc-table', (t) => t.length), 1, 'and the table');

    // changed since: Undo says so and does nothing
    await page.hover(row(1));
    await page.click(`${row(1)} .row-del`);
    await page.waitForTimeout(200);
    await typeIn(page, 1, '0');
    await undo();
    await page.waitForTimeout(200);
    assert.equal(await toastText(), 'Can’t undo: the expressions changed since');
    assert.ok(!(await texts()).includes('y = x^2'));
    assert.deepEqual(errors, []);
    await ctx.close();
  },
  async 'uppersum and lowersum draw each part’s largest and smallest height with a dot where it is; y′(1) and y″(1) read a solution (1.86.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['uppersum(x^2 - 2x, 0, 3, 3)', "y'' = -y", 'y(0) = 1', "y'(0) = 0", "y'(1)", "y''(1)", 'lowersum(x^2 - 2x, 0, 3, 3)', '']);
    await page.waitForTimeout(300);
    await page.click(`${row(7)} .row-icon`); // the lower sum hidden to start with
    await page.waitForTimeout(250);
    const out = await extra(page);
    // the smallest heights are −1 (at x = 1, inside the first two parts' ends) and 0: −1 − 1 + 0
    assert.match(out[6], /=\s*−2\b/);
    // the parts [0, 1], [1, 2], [2, 3] of x² − 2x have largest heights 0, 0, 3
    assert.match(out[0], /=\s*3\b/);
    for (const part of ['Δx = 1', 'the integral = 0']) assert.ok(out[0].includes(part), `${part} in “${out[0]}”`);
    // the number only: no "= y′(1)" echoed before it
    assert.match(out[4], /^=\s*−0\.84147098\d*$/);
    assert.match(out[5], /^=\s*−0\.54030230\d*$/);
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const bg = await pixel(-6.2, 3.3);
    const differs = (a, b = bg) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 30;
    assert.ok(differs(await pixel(2.6, 2.2)), 'the third rectangle, [2, 3] × [0, 3], is tinted'); // probes off the grid lines
    assert.ok(!differs(await pixel(1.3, -0.6)), 'the second is flat on the axis: nothing below it');
    // from the keyboard: the parts in turn, each read with where its height was found
    const press = async (key) => {
      await page.keyboard.press(key);
      await page.waitForTimeout(60);
      return page.$eval('.graph-speech', (e) => e.textContent.trim());
    };
    await page.focus('#graphCanvas');
    await page.waitForTimeout(80);
    let said = '';
    for (let k = 0; k < 4 && !/rectangle/.test(said); k++) said = await press('ArrowDown');
    assert.match(said, /rectangle 1 of 3, 0 to 1, height 0, the largest there/);
    assert.match(await press('End'), /rectangle 3 of 3, 2 to 3, height 3, the largest there/);
    // the lower sum instead
    await page.click(`${row(7)} .row-icon`);
    await page.click(`${row(1)} .row-icon`);
    await page.waitForTimeout(300);
    assert.ok(differs(await pixel(0.6, -0.6)), 'the first rectangle hangs below the axis to −1');
    assert.ok(!differs(await pixel(2.6, 1.2)), 'the third is flat on the axis now');
    assert.deepEqual(errors, []);
    await ctx.close();
  },
  async 'integrals to ∞ that used to be undefined or wrong: sin x/x, a slow tail, an oscillating one, a running Gaussian; a divergent one says so (1.87.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, ['int(sin(x)/x, x, 0, inf)', 'int(1/x^1.5, x, 1, inf)', 'int(cos(x)/(1 + x^2), x, 0, inf)', 'int(1/x, x, 1, inf)', 'y = int(e^(-t^2), t, -inf, x)', '']);
    await page.waitForTimeout(400);
    const out = await extra(page);
    assert.match(out[0], /1\.570796327/);
    assert.match(out[1], /^=\s*2\b/);
    assert.match(out[2], /0\.5778636749/);
    assert.equal(await page.$eval(`${row(4)} .row-msg`, (e) => e.textContent), 'This integral doesn’t settle: the function doesn’t shrink fast enough toward ∞, so it may not converge');
    assert.equal(await page.$$eval(`${row(5)} .row-msg`, (els) => els.map((e) => e.textContent.trim()).join('')), '', 'the running Gaussian is a curve, no message');
    // the curve: √π/2 at x = 0, √π at the right
    const pixel = (wx, wy) =>
      page.evaluate(([wx, wy]) => {
        const c = document.querySelector('#graphCanvas');
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
      }, [wx, wy]);
    const bg = await pixel(-6.2, 3.3);
    const differs = (a, b = bg) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 30;
    const onCurve = async (wx, wy) => {
      for (const dy of [0, 1 / 40, -1 / 40]) if (differs(await pixel(wx, wy + dy))) return true;
      return false;
    };
    assert.ok(await onCurve(0.3, (Math.sqrt(Math.PI) / 2) * (1 + 0.3286267594591274)), 'at x = 0.3 (erf 0.3 = 0.3286…)');
    assert.ok(await onCurve(2.6, Math.sqrt(Math.PI) * (1 - 0.000236 / 2)), 'near √π at x = 2.6 (erfc 2.6 = 0.000236)');
    assert.ok(!(await onCurve(0.3, 0.3)), 'not below it');
    assert.deepEqual(errors, []);
    await ctx.close();
  },
};

