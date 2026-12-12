// Statistics plots: histogram(L, width) draws bars, boxplot(L) a box and whiskers; both show their numbers and can be picked.
const assert = require('node:assert');
const { openInkwell } = require('./lib');

const extra = (page) => page.$$eval('#calcRows .row-extra', (r) => r.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
// The canvas pixel at screen point (sx, sy) of the graph canvas, as [r, g, b].
const pixelAt = (page, sx, sy) =>
  page.evaluate(([sx, sy]) => {
    const c = document.querySelector('#graphCanvas');
    const k = c.width / c.getBoundingClientRect().width;
    return Array.from(c.getContext('2d').getImageData(Math.round(sx * k), Math.round(sy * k), 1, 1).data.slice(0, 3));
  }, [sx, sy]);
// World → canvas-relative screen point, from the view the range fields show.
async function toScreen(page, wx, wy) {
  const r = await page.$eval('#graphCanvas', (c) => c.getBoundingClientRect().toJSON());
  const b = await page.$$eval('.gs-num', (i) => Object.fromEntries(i.map((n) => [n.dataset.key, Number(n.value)])));
  return [((wx - b.xmin) / (b.xmax - b.xmin)) * r.width, ((b.ymax - wy) / (b.ymax - b.ymin)) * r.height, r];
}

module.exports = {
  async 'histogram and box plot rows: numbers under the row, drawn where the data are, picked by a click'() {
    const { ctx, page, errors } = await openInkwell();
    await page.evaluate(async () => {
      const rows = [
        { text: 'S = [52, 61, 64, 68, 70, 71, 73, 74, 75, 77, 78, 79, 81, 82, 84, 85, 88, 91, 93, 140]' },
        { text: 'histogram(S, 10)' },
        { text: 'boxplot(S, -2)' },
        { text: 'quartile(S, 3) - quartile(S, 1)' },
      ];
      const n = Store.createNote({ type: 'calc', title: 'Stats test', calc: { v: 2, rows } });
      await Store.put(n);
      await Store.requestOpen(n.id);
    });
    await page.waitForSelector('#calcRows .calc-row');
    await page.waitForTimeout(800);
    const out = await extra(page);
    assert.equal(out[1], 'n = 20 bar width = 10 tallest = 8');
    assert.equal(out[2], 'min = 52 Q₁ = 70.5 median = 77.5 Q₃ = 84.5 max = 140 outlier = 140');
    assert.match(out[3], /= ?14\b/, 'the IQR from quartile()');
    assert.equal(await page.$$eval('#calcRows .calc-row.error', (r) => r.length), 0);

    // the data (50 to 140) are off the default view, so the graph moved to show them
    await page.click('#calcGraph .graph-ctl button[data-graph=settings]');
    await page.waitForTimeout(200);
    const [bx, by] = await toScreen(page, 75, 4); // inside the 70–80 bar (8 tall)
    const bar = await pixelAt(page, bx, by);
    assert.ok(bar[2] > bar[0] + 25 && bar[2] > bar[1], `the bar is filled in the row's blue (${bar})`);
    const [ox, oy] = await toScreen(page, 75, 9.5); // above the tallest bar
    const sky = await pixelAt(page, ox, oy);
    assert.ok(Math.abs(sky[0] - sky[2]) < 30, `nothing above the bars (${sky})`);
    await page.click('#calcGraph .graph-ctl button[data-graph=settings]');

    // a click on a bar picks the histogram row, a click in the box picks the box plot
    const [, , rect] = await toScreen(page, 0, 0);
    await page.mouse.click(rect.x + bx, rect.y + by);
    await page.waitForTimeout(200);
    const picked = () => page.$$eval('#calcRows .calc-row', (rows) => rows.findIndex((r) => r.classList.contains('selected')));
    assert.equal(await picked(), 1, 'the histogram row is picked');
    await page.click('#calcGraph .graph-ctl button[data-graph=settings]');
    await page.waitForTimeout(200);
    const [qx, qy] = await toScreen(page, 80, -2);
    await page.click('#calcGraph .graph-ctl button[data-graph=settings]');
    await page.mouse.click(rect.x + qx, rect.y + qy);
    await page.waitForTimeout(200);
    assert.equal(await picked(), 2, 'the box plot row is picked');

    // the note menu copies the graph as a PNG (headless Chromium can't read the clipboard: record the write instead)
    await page.evaluate(() => {
      window.__clip = null;
      navigator.clipboard.write = async (items) => {
        const blob = await items[0].getType('image/png');
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const view = new DataView(bytes.buffer);
        window.__clip = { type: blob.type, size: blob.size, png: String.fromCharCode(...bytes.slice(1, 4)), w: view.getUint32(16), h: view.getUint32(20) };
      };
    });
    await page.click('#noteMenuBtn');
    await page.click('.menu .menu-item:has-text("Copy graph as image")');
    await page.waitForFunction(() => window.__clip);
    const clip = await page.evaluate(() => window.__clip);
    const canvas = await page.$eval('#graphCanvas', (c) => c.getBoundingClientRect().toJSON());
    assert.equal(clip.type, 'image/png');
    assert.equal(clip.png, 'PNG');
    assert.deepEqual([clip.w, clip.h], [Math.round(canvas.width * 2), Math.round(canvas.height * 2)], 'twice the size on screen');
    assert.ok(clip.size > 5000, `a real picture (${clip.size} bytes)`);
    assert.match(await page.$eval('.toast', (t) => t.textContent), /Graph copied as image/);
    assert.deepEqual(errors, []);
    await ctx.close();
  },
};
