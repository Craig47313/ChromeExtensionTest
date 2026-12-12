// Regression rows: data ~ model fits the model's unknowns to a table by least squares, shows them and draws the curve.
const assert = require('node:assert');
const { openInkwell } = require('./lib');

async function openCalc(page, rows) {
  await page.evaluate(async (rows) => {
    const n = Store.createNote({ type: 'calc', title: 'Fit test', calc: { v: 2, rows } });
    await Store.put(n);
    await Store.requestOpen(n.id);
  }, rows);
  await page.waitForSelector('#calcRows .calc-row');
  await page.waitForTimeout(700);
}
const extra = (page) => page.$$eval('#calcRows .row-extra', (r) => r.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
const row = (n) => `#calcRows .calc-row:nth-child(${n})`;
const text = (page, n) => page.$eval(`${row(n)} .row-input`, (i) => i.value);
// The canvas pixel at a point of the graph (the default view is 40 px per unit with the origin in the middle).
const pixel = (page, wx, wy) =>
  page.evaluate(([wx, wy]) => {
    const c = document.querySelector('#graphCanvas');
    const r = c.getBoundingClientRect();
    const k = c.width / r.width;
    return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
  }, [wx, wy]);

module.exports = {
  async 'y1~mx1+b typed under a table fits the line, shows m, b and r², draws it, and other rows use m'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, [
      { text: 'table', table: { cols: [{ name: 'x_1', cells: ['1', '2', '3', '4', '5'] }, { name: 'y_1', cells: ['2.1', '3.9', '6.2', '7.8', '10.1'] }] } },
      { text: '' },
    ]);
    await page.click(`${row(2)} .row-mq`, { position: { x: 4, y: 12 } });
    await page.keyboard.type('y1~mx1');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('+b');
    await page.waitForTimeout(300);
    assert.equal(await text(page, 2), 'y_1~ mx_1+b', 'the editor writes \\sim as ~ and keeps the subscripts');
    assert.ok(await page.$(`${row(2)} .row-mq .mq-binary-operator`), '~ is typeset as an operator');
    const fit = (await extra(page))[1];
    assert.match(fit, /m = 1\.99 ± 0\.06\b/, fit);
    assert.match(fit, /b = 0\.05 ± 0\.2\b/, fit);
    assert.match(fit, /r² = 0\.9973/, fit);
    assert.equal(await page.$$eval(`${row(2)} .fit-item`, (i) => i.length), 3);
    assert.ok(await page.$(`${row(2)} .row-icon.graphable`), 'the fit is a curve on the graph');
    // the line y = 1.99x + 0.05 passes through (−3, −5.92), far from any data point
    const colour = await page.$eval(`${row(2)} .row-icon`, (i) => getComputedStyle(i).color);
    const [r, g, b] = colour.match(/\d+/g).map(Number);
    const px = await pixel(page, -3, -5.92);
    assert.ok(Math.abs(px[0] - r) + Math.abs(px[1] - g) + Math.abs(px[2] - b) < 90, `the line is drawn in its colour (${px} vs ${colour})`);
    const off = await pixel(page, -3, -3);
    assert.ok(Math.abs(off[0] - r) + Math.abs(off[1] - g) + Math.abs(off[2] - b) >= 90, `and not elsewhere (${off})`);

    // the fitted values are variables
    await page.keyboard.press('Enter');
    await page.keyboard.type('m*10');
    await page.waitForTimeout(300);
    assert.match((await extra(page))[2], /= ?19\.9\b/);

    // a table edit refits
    await page.click('.calc-table tbody input[data-line="4"][data-col="1"]');
    await page.keyboard.press('End');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('10');
    await page.waitForTimeout(300);
    assert.doesNotMatch((await extra(page))[1], /m = 1\.99\b/, 'a changed cell changes the fit');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'the ? panel’s fitting example brings a table of sample data with it'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, [{ text: '' }]);
    assert.equal(await page.isVisible('#calcGraph .graph-ctl button[data-graph=fit]'), false, 'no data, no fit-to-data button');
    await page.click('#calcGraph .graph-ctl button[data-graph=help]');
    await page.click('.calc-help .help-ex:has-text("y_1 ~ a e^(k x_1)")');
    await page.waitForTimeout(400);
    assert.equal(await page.$$eval('.calc-table', (t) => t.length), 1, 'a table was added');
    const out = await extra(page);
    const fit = out.find((t) => /a = /.test(t));
    assert.ok(fit && /k = 0\.\d+/.test(fit) && /R² = 0\.9\d/.test(fit), `fitted: ${out.join(' | ')}`);
    // a second fitting example uses the same table instead of adding another
    await page.click('.calc-help .help-ex:has-text("y_1 ~ m x_1 + b")');
    await page.waitForTimeout(300);
    assert.equal(await page.$$eval('.calc-table', (t) => t.length), 1);
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0, 'no errors (each fit has its own unknowns)');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a sine typed in the editor fits (a sin is not arcsin); residuals button; fit-to-data button'() {
    const { ctx, page, errors } = await openInkwell();
    const xs = Array.from({ length: 24 }, (_, i) => i);
    const ys = xs.map((x) => (2.5 * Math.sin(0.5 * x + 1) + 4).toFixed(4));
    await openCalc(page, [{ text: 'table', table: { cols: [{ name: 'x_1', cells: xs.map(String) }, { name: 'y_1', cells: ys }] } }, { text: '' }]);
    await page.click(`${row(2)} .row-mq`, { position: { x: 4, y: 12 } });
    // typed as one word: the editor must not join a and sin into asin (arcsin)
    await page.keyboard.type('y1~asin(bx1+c'); // a digit after a letter is a subscript, and the editor leaves it by itself
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('+d');
    await page.waitForTimeout(400);
    assert.equal(await text(page, 2), 'y_1~ a sin(bx_1+c)+d');
    const fit = (await extra(page))[1];
    for (const want of [/a = 2\.5\b/, /b = 0\.5\b/, /c = 1\b/, /d = 4\b/, /R² = 1\b/]) assert.match(fit, want, fit);

    // the data run to x = 23, y up to 6.5: off the default view until the fit-to-data button frames them
    assert.equal(await page.isVisible('#calcGraph .graph-ctl button[data-graph=fit]'), true, 'shown: the graph has data points');
    await page.click('#calcGraph .graph-ctl button[data-graph=fit]');
    await page.click('#calcGraph .graph-ctl button[data-graph=settings]');
    await page.waitForTimeout(300);
    const range = await page.$$eval('.gs-num', (i) => Object.fromEntries(i.map((n) => [n.dataset.key, Number(n.value)])));
    // x from 0 to 23 and y from 1.5 to 6.5, with 15% margins
    assert.ok(Math.abs(range.xmin + 3.45) < 0.01 && Math.abs(range.xmax - 26.45) < 0.01, JSON.stringify(range));
    assert.ok(range.ymin < 1.5 && range.ymin > 0.5 && range.ymax > 6.5 && range.ymax < 7.5, JSON.stringify(range));
    await page.click('#calcGraph .graph-ctl button[data-graph=settings]');

    await page.click(`${row(2)} .fit-resid`);
    await page.waitForTimeout(300);
    assert.equal(await text(page, 3), 'e_1 = y_1 - (a sin(bx_1+c)+d)');
    const list = (await extra(page))[2];
    assert.match(list, /^= ?\[/, 'the residuals are a list');
    const nums = list.replace(/\(\d+ items\)/, '').replace(/[−–]/g, '-').match(/-?\d+(\.\d+)?(e-?\d+)?/g).map(Number);
    assert.ok(nums.length >= 10 && nums.every((v) => Math.abs(v) < 1e-3), `the data were rounded to 4 places, so residuals are tiny: ${list}`);
    // a second click picks the next free name
    await page.click(`${row(2)} .fit-resid`);
    await page.waitForTimeout(300);
    assert.equal(await text(page, 3), 'e_2 = y_1 - (a sin(bx_1+c)+d)', 'inserted right under the fit');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  },
  async 'a fit over part of the data: y₁ ~ m x₁ + b {x₁ < 5} uses 4 of 6 points'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, [
      { text: 'table', table: { cols: [{ name: 'x_1', cells: ['1', '2', '3', '4', '5', '6'] }, { name: 'y_1', cells: ['2', '4', '6', '8', '20', '30'] }] } },
      { text: 'y_1 ~ m x_1 + b {x_1 < 5}' },
    ]);
    const fit = (await extra(page))[1];
    assert.match(fit, /m = 2\b/, fit);
    assert.match(fit, /b = 0\b/, fit);
    assert.match(fit, /4 of 6 points/, 'says how many points the { } kept');
    assert.match(fit, /r² = 1\b/, 'r² over the points used');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    const [r, g, b] = await pixel(page, 3.5, 7);
    assert.ok(!(r > 200 && g > 200 && b > 200), 'the fitted line y = 2x is drawn');
    assert.deepEqual(errors, []);
    await ctx.close();
  },
};
