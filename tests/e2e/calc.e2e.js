const assert = require('node:assert');
const { openInkwell, until } = require('./lib');

async function openCalc(page, rows) {
  await page.evaluate(async (rows) => {
    const n = Store.createNote({ type: 'calc', title: 'Calc test', calc: { v: 2, rows: rows.map((text) => ({ text })) } });
    await Store.put(n);
    await Store.requestOpen(n.id);
  }, rows);
  await page.waitForSelector('#calcRows .calc-row');
  await page.waitForTimeout(700);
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
};
