// Calculator tables: columns of values you type, plotted as points and usable as lists in other rows.
const assert = require('node:assert');
const { openInkwell, until } = require('./lib');

async function openCalc(page, rows) {
  const id = await page.evaluate(async (rows) => {
    const n = Store.createNote({ type: 'calc', title: 'Table test', calc: { v: 2, rows } });
    await Store.put(n);
    await Store.requestOpen(n.id);
    return n.id;
  }, rows);
  await page.waitForSelector('#calcRows .calc-row');
  await page.waitForTimeout(700);
  return id;
}
const extra = (page) => page.$$eval('#calcRows .row-extra', (r) => r.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
// The canvas pixel at a point of the graph (the default view is 40 px per unit with the origin in the middle).
const pixel = (page, wx, wy) =>
  page.evaluate(([wx, wy]) => {
    const c = document.querySelector('#graphCanvas');
    const r = c.getBoundingClientRect();
    const k = c.width / r.width;
    return Array.from(c.getContext('2d').getImageData(Math.round((r.width / 2 + wx * 40) * k), Math.round((r.height / 2 - wy * 40) * k), 1, 1).data.slice(0, 3));
  }, [wx, wy]);
const isBlue = ([r, g, b]) => b > 150 && r < 120; // the second colour, #2d70b3

module.exports = {
  async 'a table: type values, they are plotted, and other rows use the columns as lists'() {
    const { ctx, page, errors } = await openInkwell();
    const id = await openCalc(page, [{ text: 'mean(y_1)' }]);
    await page.click('.calc-add-table');
    assert.equal(await page.$$eval('.calc-table thead input', (i) => i.map((x) => x.value).join(',')), 'x₁,y₁', 'columns x₁ and y₁');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.line), '0', 'the caret is in the first cell');
    for (const [x, y] of [['1', '2'], ['2', '4'], ['3', '6.5']]) {
      await page.keyboard.type(x);
      await page.keyboard.press('Tab');
      await page.keyboard.type(y);
      await page.keyboard.press('Enter'); // down to the next line, same column
      await page.keyboard.press('Shift+Tab');
    }
    await page.waitForTimeout(300);
    assert.equal(await page.$$eval('.calc-table tbody tr', (r) => r.length), 4, 'three lines and a blank one to type into');
    assert.match((await extra(page))[0], /= ?4\.1666/, 'mean(y₁) uses the column');
    assert.ok(await page.$('#calcRows .calc-row-table .row-icon.graphable'), 'the table has a colour dot: it is plotted');
    assert.ok(isBlue(await pixel(page, 2, 4)), 'the point (2, 4) is drawn');
    assert.ok(!isBlue(await pixel(page, 2, 2)), 'and nothing where there is no point');

    // a bad cell is outlined and the row says why
    await page.click('.calc-table tbody input[data-line="1"][data-col="1"]');
    await page.keyboard.press('End');
    await page.keyboard.type('+');
    await page.waitForTimeout(200);
    assert.equal(await page.$$eval('.calc-table input.bad', (i) => i.length), 1, 'the cell with 4+ is marked');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 2, 'the table and the row using it are errors');
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);

    // a third column; then remove it again
    await page.click('.calc-table .tbl-add');
    assert.equal(await page.$$eval('.calc-table thead input', (i) => i.map((x) => x.value).join(',')), 'x₁,y₁,y₂');
    await page.keyboard.type('5');
    await page.waitForTimeout(200);
    assert.ok(isBlue(await pixel(page, 1, 5)), 'the new column is plotted against x₁ too');
    await page.hover('.calc-table thead th:nth-child(3)');
    await page.click('.calc-table thead th:nth-child(3) .tbl-drop');
    assert.equal(await page.$$eval('.calc-table thead input', (i) => i.length), 2);

    // renaming a column: x1 typed becomes x_1 (shown x₁); a name that clashes is an error on the header
    const head = '.calc-table thead input[data-col="1"]';
    await page.fill(head, 'w1');
    await page.press(head, 'Tab');
    await page.waitForTimeout(200);
    assert.equal(await page.inputValue(head), 'w₁');
    assert.match((await extra(page))[0], /./, 'mean(y_1) has no y_1 any more');
    await page.fill(head, 'y1');
    await page.press(head, 'Tab');
    await page.waitForTimeout(200);

    // saved with the note, and back after a reload
    await until(async () => {
      const n = await page.evaluate((id) => Store.get(id), id);
      const t = n.calc.rows.find((r) => r.table);
      return t && t.table.cols[1].name === 'y_1' && t.table.cols[1].cells.join(',') === '2,4,6.5';
    }, { what: 'the table is saved' });
    await page.reload();
    await page.waitForTimeout(800);
    await page.evaluate((id) => Store.requestOpen(id), id);
    await page.waitForSelector('.calc-table');
    await page.waitForTimeout(500);
    assert.equal(await page.$$eval('.calc-table tbody tr', (r) => r.length), 4, 'the lines come back');
    assert.match((await extra(page))[0], /= ?4\.1666/);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'pasting a block from a spreadsheet fills the table, adding lines and columns; a header line is skipped'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, [{ text: 'table', table: { cols: [{ name: 'x_1', cells: [] }, { name: 'y_1', cells: [] }] } }, { text: 'total(y_1) + length(y_2)' }]);
    const paste = (sel, text) =>
      page.$eval(sel, (input, text) => {
        input.focus();
        const dt = new DataTransfer();
        dt.setData('text/plain', text);
        input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      }, text);
    await paste('.calc-table tbody input[data-line="0"][data-col="0"]', 'time\tspeed\tdistance\r\n1\t2,5\t3\r\n2\t4\t\r\n3\t6\t9\r\n');
    await page.waitForTimeout(300);
    assert.equal(await page.$$eval('.calc-table thead input', (i) => i.map((x) => x.value).join(',')), 'x₁,y₁,y₂', 'a third column was added');
    const cells = await page.$$eval('.calc-table tbody tr', (rows) => rows.map((r) => [...r.querySelectorAll('input')].map((i) => i.value).join('|')));
    assert.deepEqual(cells, ['1|2.5|3', '2|4|', '3|6|9', '||'], 'the header is skipped, 2,5 is 2.5, the blank stays blank, one empty line after');
    assert.match((await page.$$eval('#calcRows .row-extra', (r) => r.map((x) => x.textContent)))[1], /15\.5/, 'total(y_1) + length(y_2) = 12.5 + 3');
    // one value pastes normally, into the cell
    await paste('.calc-table tbody input[data-line="1"][data-col="2"]', '7');
    await page.waitForTimeout(200);
    assert.equal(await page.$$eval('.calc-table tbody tr', (r) => r.length), 4, 'no lines added');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a table loaded from a note: blank cells are gaps, and a single column is a list without points'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, [
      { text: 'table', table: { cols: [{ name: 'x_1', cells: ['1', '', '3'] }, { name: 'y_1', cells: ['1', '2', '3'] }] } },
      { text: 'table', table: { cols: [{ name: 'a_1', cells: ['10', '20'] }] } },
      { text: 'total(a_1) + length(x_1)' },
    ]);
    assert.match((await extra(page))[2], /= ?33\b/, '10 + 20 + three lines');
    assert.equal(await page.$$eval('#calcRows .row-icon.graphable', (r) => r.length), 1, 'only the two-column table is plotted');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  },
};
