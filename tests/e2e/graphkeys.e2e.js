// The graph from the keyboard: Tab to it, choose a curve with ↑/↓, trace with ←/→, jump between points of interest, zoom;
// each step is read out through a polite live region (.graph-speech) and drawn as a ring.
const assert = require('node:assert');
const { openInkwell } = require('./lib');

async function openCalc(page, rows) {
  await page.evaluate(async (rows) => {
    const n = Store.createNote({ type: 'calc', title: 'Keys test', calc: { v: 2, rows } });
    await Store.put(n);
    await Store.requestOpen(n.id);
  }, rows);
  await page.waitForSelector('#calcRows .calc-row');
  await page.waitForTimeout(700);
}
const said = (page) => page.$eval('.graph-speech', (e) => e.textContent.trim());
const press = async (page, key) => {
  await page.keyboard.press(key);
  await page.waitForTimeout(60);
  return said(page);
};

module.exports = {
  async 'the graph from the keyboard: choose, trace, points of interest, zoom, all read out'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, [
      { text: 'y = x^2 - 4' },
      { text: 'y = 2' },
      { text: 'x^2 + y^2 = 9' },
      { text: 'L = [3, 1, 2]' },
      { text: 'table', table: { cols: [{ name: 'x_1', cells: ['1', '2', '3'] }, { name: 'y_1', cells: ['5', '6', '7'] }] } },
    ]);
    const canvas = await page.$('#graphCanvas');
    assert.equal(await canvas.getAttribute('role'), 'application');
    assert.equal(await canvas.getAttribute('tabindex'), '0', 'the graph can be reached with Tab');
    assert.match(await page.$eval('#graphKeys', (p) => p.textContent), /Left and right arrows trace/, 'the keys are described for screen readers');

    await page.focus('#graphCanvas');
    await page.waitForTimeout(80);
    assert.match(await said(page), /^Graph, 4 items\. x from −?[\d.]+ to [\d.]+, y from/, 'focus says what is there (the list L is not drawn)');

    assert.equal(await press(page, 'ArrowDown'), 'y = x² − 4, graph, 1 of 4. x 0, y −4', '↓ chooses the first curve, at the middle of the view');
    assert.ok(await page.$('#calcRows .calc-row:nth-child(1).selected'), 'and selects its row');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'graphCanvas', 'focus stays on the graph');
    assert.equal(await press(page, 'ArrowRight'), 'x 0.5, y −3.75', '→ steps half a unit (the minor grid at the default zoom)');
    assert.equal(await press(page, 'ArrowLeft'), 'x 0, y −4');
    assert.equal(await press(page, 'PageDown'), 'intersection with x² + y² = 9, (1.099, −2.791)', 'Page Down: the next point of interest to the right, naming what it crosses (the minimum at x 0 is where the trace is)');
    assert.equal(await press(page, 'PageDown'), 'zero, (2, 0)');
    assert.equal(await press(page, 'Enter'), 'Label shown');
    assert.equal(await press(page, 'Enter'), 'Label hidden');
    assert.equal(await press(page, 'PageUp'), 'intersection with x² + y² = 9, (1.099, −2.791)');
    assert.equal(await press(page, 'ArrowDown'), 'y = 2, graph, 2 of 4. x 1, y 2', '↓ moves to the next curve, keeping x (to the grid)');
    assert.match(await press(page, 'ArrowDown'), /^x² \+ y² = 9, equation, 3 of 4\. Page Up and Page Down/, 'an equation is stepped by its points');
    assert.equal(await press(page, 'ArrowRight'), 'zero, (−3, 0)', 'starting from the left');
    assert.equal(await press(page, 'ArrowDown'), 'table x₁, y₁, points, 4 of 4. y₁, line 1: (1, 5)');
    assert.equal(await press(page, 'End'), 'y₁, line 3: (3, 7)');
    assert.equal(await press(page, 'ArrowRight'), 'Last one. y₁, line 3: (3, 7)');
    assert.match(await press(page, 'ArrowDown'), /^y = x² − 4, graph, 1 of 4\./, 'and round to the first again');

    // the ring is drawn where the trace is, and moves with it
    const before = await page.evaluate(() => document.querySelector('#graphCanvas').toDataURL());
    await press(page, 'ArrowRight');
    assert.notEqual(await page.evaluate(() => document.querySelector('#graphCanvas').toDataURL()), before, 'the trace mark moves');

    // view keys
    assert.match(await press(page, '+'), /^Zoomed in: x from/);
    assert.match(await press(page, '0'), /^Home view: x from −?[\d.]+ to/);
    assert.match(await press(page, 'Shift+ArrowRight'), /^Moved: x from/);
    assert.equal(await press(page, 'Escape'), 'Stopped tracing');

    // Tab still leaves the graph
    await page.keyboard.press('Tab');
    assert.notEqual(await page.evaluate(() => document.activeElement.id), 'graphCanvas');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a typed row is named the way it reads; an empty graph says so'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, [{ text: '' }]);
    await page.focus('#graphCanvas');
    await page.waitForTimeout(80);
    assert.match(await said(page), /^Graph, empty\./);
    assert.equal(await press(page, 'ArrowDown'), 'The graph is empty');
    await page.click('#calcRows .calc-row:nth-child(1) .row-mq .mq-editable-field');
    await page.keyboard.type('y=sqrt(x)/2');
    await page.waitForTimeout(400);
    await page.focus('#graphCanvas');
    const s = await press(page, 'ArrowDown');
    assert.match(s, /, graph, 1 of 1\. x \d/, s);
    const label = s.split(', graph')[0];
    assert.ok(!/\\|\{|\}/.test(label), `no LaTeX in the label: ${label}`);
    assert.deepEqual(errors, []);
    await ctx.close();
  },
};
