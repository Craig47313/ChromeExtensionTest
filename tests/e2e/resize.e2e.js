const assert = require('node:assert');
const { openInkwell, until } = require('./lib');

async function openCalc(page) {
  await page.evaluate(async () => {
    const n = Store.createNote({ type: 'calc', title: 'Resize test', calc: { v: 2, rows: [{ text: 'y = x^2' }] } });
    await Store.put(n);
    await Store.requestOpen(n.id);
  });
  await page.waitForSelector('#calcRows .calc-row');
  await page.waitForTimeout(600);
}
const rect = (page, sel) => page.$eval(sel, (e) => {
  const r = e.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom };
});
const saved = (page) => page.evaluate(async () => (await Store.getSettings()));

module.exports = {
  async 'periodic table: scale with the buttons, Ctrl+scroll and the corner handle, and it remembers'() {
    const { ctx, page, errors } = await openInkwell({ width: 1100, height: 800 });
    await page.click('#ptableBtn2');
    await page.waitForSelector('#ptable:not([hidden])');
    const width = async () => (await rect(page, '#ptable')).w;
    const w1 = await width();
    // + and −
    await page.click('#ptable .pt-size >> nth=1');
    await page.click('#ptable .pt-size >> nth=1');
    const w2 = await width();
    assert.ok(w2 > w1 * 1.25, `larger with + (${w1} → ${w2})`);
    await page.click('#ptable .pt-size >> nth=0');
    assert.ok((await width()) < w2, 'smaller with −');
    // Ctrl + scroll over it
    const before = await width();
    const box = await rect(page, '#ptable');
    await page.mouse.move(box.x + box.w / 2, box.y + box.h / 2);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -300);
    await page.keyboard.up('Control');
    await page.waitForTimeout(150);
    assert.ok((await width()) > before, 'Ctrl+scroll up grows it');
    // the corner handle: the panel is anchored bottom right, so the handle is at its top left; drag it up and left
    await page.dblclick('#ptable .pt-grip');
    const normal = await rect(page, '#ptable');
    const grip = await rect(page, '#ptable .pt-grip');
    await page.mouse.move(grip.x + 8, grip.y + 8);
    await page.mouse.down();
    await page.mouse.move(grip.x - 160, grip.y - 120, { steps: 8 });
    await page.mouse.up();
    const big = await rect(page, '#ptable');
    assert.ok(big.w > normal.w + 120, `dragging the corner makes it bigger (${normal.w} → ${big.w})`);
    assert.ok(Math.abs(big.r - normal.r) < 2 && Math.abs(big.b - normal.b) < 2, 'it stays anchored in its corner');
    assert.ok(big.x >= 0 && big.y >= 0, 'and stays on the screen');
    // limits: it never goes beyond the window, and − stops at the smallest size
    for (let i = 0; i < 12 && !(await page.isDisabled('#ptable .pt-size >> nth=1')); i++) await page.click('#ptable .pt-size >> nth=1');
    const huge = await rect(page, '#ptable');
    assert.ok(huge.x >= -1 && huge.y >= -1 && huge.r <= 1101 && huge.b <= 801, 'the biggest size still fits in the window');
    assert.equal(await page.isDisabled('#ptable .pt-size >> nth=1'), true, '+ is disabled at the biggest size');
    for (let i = 0; i < 20 && !(await page.isDisabled('#ptable .pt-size >> nth=0')); i++) await page.click('#ptable .pt-size >> nth=0');
    assert.equal(await page.isDisabled('#ptable .pt-size >> nth=0'), true, '− is disabled at the smallest size');
    // it is still usable when small and when moved to another corner
    await page.click('#ptable .pt-size >> nth=1');
    await page.click('#ptable .pt-corner');
    await page.waitForTimeout(100);
    const moved = await rect(page, '#ptable');
    assert.ok(moved.x < 40 && moved.b > 700, 'now at the bottom left');
    // remembered after a reload
    const scale = (await saved(page)).ptable.scale;
    await page.waitForTimeout(500);
    await page.reload();
    await page.waitForSelector('#ptable:not([hidden])');
    assert.equal(await page.$eval('#ptable', (e) => Number(e.style.getPropertyValue('--s'))), scale);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'graph: drag the divider to make it bigger, it remembers, double-click resets (side by side)'() {
    const { ctx, page, errors } = await openInkwell({ width: 1100, height: 800 });
    await openCalc(page);
    const g0 = await rect(page, '#calcGraph');
    const s0 = await rect(page, '.calc-side');
    assert.ok(Math.abs(s0.w - 360) < 2, 'the list starts at its usual width');
    const sp = await rect(page, '#calcSplit');
    await page.mouse.move(sp.x + sp.w / 2, sp.y + sp.h / 2);
    await page.mouse.down();
    await page.mouse.move(sp.x + sp.w / 2 - 100, sp.y + sp.h / 2, { steps: 6 });
    await page.mouse.up();
    const g1 = await rect(page, '#calcGraph');
    assert.ok(g1.w > g0.w + 90, `dragging left gives the graph more room (${g0.w} → ${g1.w})`);
    assert.ok((await rect(page, '.calc-side')).w >= 240, 'the list keeps a usable width');
    // too far: the list stops at its minimum
    const sp2 = await rect(page, '#calcSplit');
    await page.mouse.move(sp2.x + 5, sp2.y + 200);
    await page.mouse.down();
    await page.mouse.move(40, sp2.y + 200, { steps: 6 });
    await page.mouse.up();
    assert.equal(Math.round((await rect(page, '.calc-side')).w), 240);
    // wider than the window allows: the graph keeps some room
    const sp3 = await rect(page, '#calcSplit');
    await page.mouse.move(sp3.x + 5, sp3.y + 200);
    await page.mouse.down();
    await page.mouse.move(1090, sp3.y + 200, { steps: 6 });
    await page.mouse.up();
    assert.ok((await rect(page, '#calcGraph')).w >= 150, 'the graph is never squeezed out');
    // arrow keys on the divider
    await page.focus('#calcSplit');
    const w0 = (await rect(page, '.calc-side')).w;
    await page.keyboard.press('ArrowLeft');
    assert.equal(Math.round(w0 - (await rect(page, '.calc-side')).w), 24);
    // remembered
    await until(async () => (await saved(page)).calcSplit && (await saved(page)).calcSplit.side, { what: 'the width to be saved' });
    const side = (await saved(page)).calcSplit.side;
    await page.reload();
    await page.waitForTimeout(800);
    await openCalc(page);
    assert.equal(Math.round((await rect(page, '.calc-side')).w), side);
    // double-click puts it back
    const sp4 = await rect(page, '#calcSplit');
    await page.dblclick('#calcSplit', { position: { x: 5, y: 100 } });
    assert.equal(Math.round((await rect(page, '.calc-side')).w), 360);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'graph: in a narrow panel the divider sets the graph height'() {
    const { ctx, page, errors } = await openInkwell({ width: 440, height: 800 });
    await openCalc(page);
    const g0 = await rect(page, '#calcGraph');
    const sp = await rect(page, '#calcSplit');
    assert.ok(sp.y > g0.y && sp.y <= g0.b + 8, 'the divider sits under the graph');
    await page.mouse.move(sp.x + 200, sp.y + sp.h / 2);
    await page.mouse.down();
    await page.mouse.move(sp.x + 200, sp.y + sp.h / 2 + 150, { steps: 6 });
    await page.mouse.up();
    const g1 = await rect(page, '#calcGraph');
    assert.ok(g1.h > g0.h + 130, `dragging down makes the graph taller (${g0.h} → ${g1.h})`);
    const rows = await rect(page, '.calc-side');
    assert.ok(rows.h >= 120, 'the list keeps some room');
    // the graph really uses the new size (its canvas follows)
    assert.ok(Math.abs((await rect(page, '#graphCanvas')).h - g1.h) < 2);
    // and a drag on the graph itself still pans it
    const view0 = await page.evaluate(() => JSON.stringify(document.querySelector('#graphCanvas').dataset.view || null));
    const c = await rect(page, '#graphCanvas');
    await page.mouse.move(c.x + 100, c.y + 100);
    await page.mouse.down();
    await page.mouse.move(c.x + 160, c.y + 130, { steps: 4 });
    await page.mouse.up();
    assert.equal(await page.evaluate(() => document.body.classList.contains('calc-resizing')), false);
    assert.deepEqual(errors, []);
    await ctx.close();
  },
};
