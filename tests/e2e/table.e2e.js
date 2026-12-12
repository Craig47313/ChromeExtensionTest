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
const isGreen = ([r, g, b]) => g > 110 && r < 90 && b < 110; // the third colour, #388c46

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
    assert.ok(isGreen(await pixel(page, 1, 5)), 'the new column is plotted against x₁ too, in the next colour');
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

  async 'a formula in a column header works the column out: y₂ = x₁², a slider in it, an unnamed formula, saved'() {
    const { ctx, page, errors } = await openInkwell();
    const id = await openCalc(page, [
      { text: 'table', table: { cols: [{ name: 'x_1', cells: ['1', '2', '3'] }, { name: 'y_1', cells: [] }] } },
      { text: 'total(y_1)' },
      { text: 'a = 2' },
    ]);
    const head = '.calc-table thead input[data-col="1"]';
    const column = (col) => page.$$eval(`.calc-table tbody input[data-col="${col}"]`, (i) => i.map((x) => x.value));
    await page.fill(head, 'y1 = x1^2');
    await page.waitForTimeout(300);
    assert.deepEqual(await column(1), ['1', '4', '9', ''], 'worked out; the blank typing line stays blank');
    assert.equal(await page.$eval('.calc-table tbody input[data-col="1"]', (i) => i.readOnly), true, 'worked-out cells are read-only');
    assert.match((await extra(page))[1], /= ?14\b/, 'other rows use the column');
    const isRed = ([r, g, b]) => r > 150 && g < 110 && b < 110; // the table is the first row: the first colour, #c74440
    assert.ok(isRed(await pixel(page, 2, 4)), 'and (2, 4) is plotted');

    // typing a new x adds a line with its square, and the caret stays in the x cell
    await page.click('.calc-table tbody input[data-line="3"][data-col="0"]');
    await page.keyboard.type('1');
    await page.keyboard.type('0');
    await page.waitForTimeout(300);
    assert.deepEqual(await column(1), ['1', '4', '9', '100', '']);
    assert.equal(await page.evaluate(() => document.activeElement.value), '10', 'typing went on in the same cell');

    // a slider in the formula: the cells follow it
    await page.fill(head, 'y1 = a x1');
    await page.waitForTimeout(300);
    assert.deepEqual(await column(1), ['2', '4', '6', '20', '']);
    await page.$eval('#calcRows .calc-row:nth-child(3) input[type=range]', (r) => {
      r.value = '3';
      r.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(300);
    assert.deepEqual(await column(1), ['3', '6', '9', '30', ''], 'a = 3 from the slider');
    // a column that refers to itself: the header is marked and the message says why
    await page.fill(head, 'y1 = y1 + 1');
    await page.waitForTimeout(300);
    assert.ok(await page.$('.calc-table thead input.bad'), 'the header is outlined');
    assert.match(await page.$eval('#calcRows .calc-row:nth-child(1)', (r) => r.textContent + (r.querySelector('.row-icon') || {}).title), /depends on itself/);

    // an unnamed formula: plotted, nothing else can use it
    await page.fill(head, '2x1 + 1');
    await page.waitForTimeout(300);
    assert.deepEqual(await column(1), ['3', '5', '7', '21', '']);
    assert.ok(isRed(await pixel(page, 1, 3)), '(1, 3) is plotted');
    await page.press(head, 'Tab');
    assert.equal(await page.$eval(head, (i) => i.value), '2x₁ + 1', 'shown with subscripts');

    await until(async () => {
      const n = await page.evaluate((id) => Store.get(id), id);
      const t = n.calc.rows.find((r) => r.table);
      return t && t.table.cols[1].formula === '2x_1 + 1' && t.table.cols[1].name === '';
    }, { what: 'the formula is saved' });
    await page.reload();
    await page.waitForTimeout(800);
    await page.evaluate((id) => Store.requestOpen(id), id);
    await page.waitForSelector('.calc-table');
    await page.waitForTimeout(500);
    assert.deepEqual(await column(1), ['3', '5', '7', '21', ''], 'back after a reload');
    // a name alone makes it a typed column again, with what was typed before
    await page.fill(head, 'y1');
    await page.waitForTimeout(300);
    assert.deepEqual(await column(1), ['', '', '', '', '']);
    assert.equal(await page.$eval('.calc-table tbody input[data-col="1"]', (i) => i.readOnly), false);
    assert.deepEqual(errors, []);
    await ctx.close();
  },
  async 'column colours, a line through the points, and dragging a point on the graph edits its cell (saved)'() {
    const { ctx, page, errors } = await openInkwell();
    const id = await openCalc(page, [{ text: 'table', table: { cols: [{ name: 'x_1', cells: ['1', '2', '3'] }, { name: 'y_1', cells: ['1', '2', '3'] }, { name: 'y_2', cells: ['3', '2', '1'] }] } }]);
    const dots = await page.$$eval('.calc-table .tbl-dot', (d) => d.map((x) => [x.dataset.col, getComputedStyle(x).backgroundColor]));
    assert.deepEqual(dots.map((d) => d[0]), ['1', '2'], 'a colour dot on each y column, none on x');
    assert.notEqual(dots[0][1], dots[1][1], 'the two y columns have different colours');
    const between = await pixel(page, 1.5, 2.5); // on the line from (1, 3) to (2, 2), between the points
    assert.ok(between[0] > 200 && between[1] > 200 && between[2] > 200, 'points only: nothing between them yet');

    // y₂: a line through its points
    await page.click('.calc-table .tbl-dot[data-col="2"]');
    await page.waitForSelector('.tbl-pop');
    assert.equal(await page.$eval('.tbl-pop .tbl-style[aria-pressed="true"]', (b) => b.dataset.style), 'points');
    await page.click('.tbl-pop .tbl-style[data-style="lines"]');
    await page.waitForTimeout(200);
    const line = await pixel(page, 1.5, 2.5);
    assert.ok(!(line[0] > 200 && line[1] > 200 && line[2] > 200), `the line is drawn between (1, 3) and (2, 2): ${line}`);
    assert.ok(await page.$('.calc-table .tbl-dot[data-col="2"].lined'), 'the dot shows it is a line');
    // a colour of its own
    await page.click('.tbl-pop .tbl-swatch:nth-child(4)');
    await page.waitForTimeout(150);
    assert.equal(await page.$$eval('.tbl-pop .tbl-swatch[aria-pressed="true"]', (b) => b.length), 1);
    await page.keyboard.press('Escape');
    assert.equal(await page.$('.tbl-pop'), null, 'Escape closes it');

    // y₁: drag its points
    await page.click('.calc-table .tbl-dot[data-col="1"]');
    await page.click('.tbl-pop .tbl-dragopt input');
    await page.mouse.click(5, 5); // a click outside closes it
    assert.equal(await page.$('.tbl-pop'), null);
    const box = await page.$eval('#graphCanvas', (c) => { const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(box.x + 2 * 40, box.y - 2 * 40);
    await page.waitForTimeout(100);
    assert.equal(await page.$eval('#graphCanvas', (c) => c.style.cursor), 'grab', 'the cursor says the point can be dragged');
    await page.mouse.down();
    await page.mouse.move(box.x + 2.2 * 40, box.y - 2.6 * 40, { steps: 4 });
    await page.mouse.move(box.x + 2.3 * 40, box.y - 3.2 * 40, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const cell = (l, c) => page.inputValue(`.calc-table tbody input[data-line="${l}"][data-col="${c}"]`);
    assert.equal(await cell(1, 1), '3.2', 'y₁ on line 2 follows the drag, on the 0.1 grid');
    assert.equal(await cell(1, 0), '2.3', 'and so does x₁');
    assert.equal(await cell(1, 2), '2', 'y₂ is not touched');
    // a point of a column without dragging pans the graph instead
    await page.mouse.move(box.x + 3 * 40, box.y - 1 * 40);
    await page.waitForTimeout(100);
    assert.notEqual(await page.$eval('#graphCanvas', (c) => c.style.cursor), 'grab');

    // saved with the note
    await until(async () => {
      const n = await page.evaluate((id) => Store.get(id), id);
      const cols = n.calc.rows.find((r) => r.table).table.cols;
      return cols[1].drag === true && cols[1].cells[1] === '3.2' && cols[0].cells[1] === '2.3' && cols[2].style === 'lines' && /^#[0-9a-f]{6}$/.test(cols[2].color) && !('style' in cols[1]);
    }, { what: 'the looks and the dragged cells are saved' });
    await page.reload();
    await page.waitForTimeout(800);
    await page.evaluate((id) => Store.requestOpen(id), id);
    await page.waitForSelector('.calc-table');
    await page.waitForTimeout(500);
    assert.ok(await page.$('.calc-table .tbl-dot[data-col="2"].lined'), 'the line style comes back');
    assert.equal(await cell(1, 1), '3.2');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a data file dropped on the rows makes a table; dropped on a cell it fills from there; the menu imports one too'() {
    const { ctx, page, errors } = await openInkwell();
    const id = await openCalc(page, [{ text: 'table', table: { cols: [{ name: 'x_1', cells: ['1', '2'] }, { name: 'y_1', cells: ['5', '6'] }] } }, { text: 'mean(y_2)' }]);
    const drop = (sel, name, text, type = 'text/csv') =>
      page.$eval(sel, (target, [name, text, type]) => {
        const dt = new DataTransfer();
        dt.items.add(new File([text], name, { type }));
        target.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
        target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      }, [name, text, type]);
    const toastText = () => page.$eval('#toast', (t) => t.textContent);
    const tables = () =>
      page.$$eval('.calc-table', (ts) =>
        ts.map((t) => [[...t.querySelectorAll('thead input')].map((i) => i.value).join(','), ...[...t.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('input')].map((i) => i.value).join('|'))])
      );

    // onto the empty last row: a new table, header skipped, a byte order mark from Excel ignored
    await drop('#calcRows .calc-row:last-child', 'spring.csv', '﻿load,stretch\n0,1.2\n1,3.4\n2,5.1\n');
    await until(async () => (await tables()).length === 2);
    assert.deepEqual((await tables())[1], ['x₂,y₂', '0|1.2', '1|3.4', '2|5.1', '|'], 'a new table x₂, y₂ with the three lines');
    assert.equal(await toastText(), 'Table filled: 3 lines, 2 columns');
    assert.match((await extra(page))[1], /3\.2/, 'mean(y_2) uses it');

    // onto a cell of the first table: from that cell on, like a paste
    await drop('.calc-table tbody input[data-line="1"][data-col="1"]', 'more.tsv', '7\t70\n8\t80\n', '');
    await page.waitForTimeout(300);
    assert.deepEqual((await tables())[0], ['x₁,y₁,y₃', '1|5|', '2|7|70', '|8|80', '||'], 'filled from line 2, column 2; a column added (y₂ is taken)');

    // not a text file: nothing happens but a note
    await drop('#graphCanvas', 'photo.png', 'PNG…', 'image/png'); // the graph is part of the drop zone too
    await page.waitForTimeout(200);
    assert.equal(await toastText(), 'Drop a .csv, .tsv or .txt file of numbers');
    assert.equal((await tables()).length, 2);

    // the note menu: Import table from a file…
    await page.click('#noteMenuBtn');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=Import table from a file…')]);
    await chooser.setFiles({ name: 'tides.txt', mimeType: 'text/plain', buffer: Buffer.from('1 0.5\n2 0.9\n') });
    await until(async () => (await tables()).length === 3);
    assert.deepEqual((await tables())[2], ['x₄,y₄', '1|0.5', '2|0.9', '|'], 'space separated values; x₄, y₄ as y₃ is taken');

    // saved with the note
    await page.waitForTimeout(900);
    const saved = await page.evaluate(async (id) => (await Store.get(id)).calc.rows.filter((r) => r.table).map((r) => r.table.cols.map((c) => c.name).join(',')), id);
    assert.deepEqual(saved, ['x_1,y_1,y_3', 'x_2,y_2', 'x_4,y_4']);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'tables download as CSV files: typed cells as typed, worked-out columns as numbers, and a CSV comes back in the same'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, [
      { text: '', table: { cols: [{ name: 'x_1', cells: ['1', '2', '3', ''] }, { name: 'y_1', cells: ['2', '', '6.5'] }, { name: 'y_2', formula: 'x_1^2 + a', cells: [] }] } },
      { text: 'a = 0.5' },
      { text: '', table: { cols: [{ name: 'x_2', cells: ['a,b', '4'] }, { name: 'y_3', cells: ['say "hi"', '5'] }] } },
    ]);
    // record downloads instead of saving them: the blob's text and the file name
    await page.evaluate(() => {
      window.__downloads = [];
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (!this.download) return click.call(this);
        // the bytes as they are: Response.text() would drop the byte order mark
        const decode = (b) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(b);
        window.__downloads.push(fetch(this.href).then((r) => r.arrayBuffer()).then((b) => ({ name: this.download, text: decode(b) })));
      };
    });
    await page.click('#noteMenuBtn');
    await page.click('text=Download tables as CSV');
    const files = await page.evaluate(() => Promise.all(window.__downloads));
    assert.deepEqual(files.map((f) => f.name), ['Table-test-1-x1-y1-y2.csv', 'Table-test-2-x2-y3.csv']);
    assert.equal(files[0].text, '﻿x1,y1,y2 = x1^2 + a\r\n1,2,1.5\r\n2,,4.5\r\n3,6.5,9.5\r\n', 'a blank cell stays blank; the formula column is worked out');
    assert.equal(files[1].text, '﻿x2,y3\r\n"a,b","say ""hi"""\r\n4,5\r\n', 'quoted where needed');
    assert.equal(await page.$eval('#toast span', (s) => s.textContent), '2 tables saved as CSV files');

    // the first file, imported again, gives the same numbers (the header line is skipped)
    await page.evaluate((text) => {
      const zone = document.querySelector('.calc-pane');
      const dt = new DataTransfer();
      dt.items.add(new File([text], 'back.csv', { type: 'text/csv' }));
      zone.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, files[0].text);
    await page.waitForTimeout(400);
    const tables = await page.$$eval('.calc-table', (ts) => ts.map((t) => [...t.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('input.tbl-cell')].map((i) => i.value))));
    assert.deepEqual(tables[2].slice(0, 3), [['1', '2', '1.5'], ['2', '', '4.5'], ['3', '6.5', '9.5']]);

    // one table: singular wording; no table: no item
    await page.evaluate(async () => {
      const n = Store.createNote({ type: 'calc', title: 'One', calc: { v: 2, rows: [{ text: '', table: { cols: [{ name: 'x_1', cells: ['1'] }, { name: 'y_1', cells: ['2'] }] } }] } });
      await Store.put(n);
      await Store.requestOpen(n.id);
    });
    await page.waitForTimeout(600);
    await page.click('#noteMenuBtn');
    assert.ok(await page.$('text=Download table as CSV'));
    await page.keyboard.press('Escape');
    await openCalc(page, [{ text: 'y = x' }]);
    await page.click('#noteMenuBtn');
    assert.equal(await page.$('text=/Download tables? as CSV/'), null);
    await page.keyboard.press('Escape');
    assert.deepEqual(errors, []);
    await ctx.close();
  },
};
