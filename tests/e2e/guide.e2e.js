const assert = require('node:assert');
const { openInkwell, until, watch } = require('./lib');

module.exports = {
  async 'the guide opens from ⋯ and the calculator help; an example button makes a calculator note and shows it in the Inkwell tab'() {
    const { ctx, page, errors } = await openInkwell({ width: 1100 });
    // ⋯ → Guide opens guide.html in a new tab
    const opened = ctx.waitForEvent('page');
    if (!(await page.isVisible('#appMenuBtn'))) await page.evaluate(() => [...document.querySelectorAll('.sidebar-toggle')].find((b) => b.offsetParent)?.click());
    await page.click('#appMenuBtn');
    await page.click('.menu-item:has-text("Guide")');
    const guide = await opened;
    const gerr = watch(guide);
    await guide.waitForLoadState();
    assert.match(guide.url(), /guide\.html$/);
    await guide.waitForSelector('#version:not(:empty)');
    const buttons = await guide.$$eval('[data-calc]', (b) => b.map((x) => x.textContent));
    assert.ok(buttons.length >= 10 && buttons.every((t) => t === 'Open in a calculator'), JSON.stringify(buttons));
    // the contents link scrolls and highlights
    await guide.click('#nav a[href="#stats"]');
    await until(() => guide.$eval('#nav a[href="#stats"]', (a) => a.classList.contains('on')), { what: 'contents highlight' });

    // an example set becomes a note, shown in the Inkwell tab that is already open
    const before = ctx.pages().length;
    await guide.click('#calculus [data-calc]');
    await until(() => page.evaluate(() => document.querySelector('#calcRows') && document.querySelectorAll('#calcRows .calc-row').length >= 8), { what: 'the calculus note opened in the Inkwell tab' });
    assert.equal(ctx.pages().length, before, 'no new tab when one is open');
    const rows = await page.$$eval('#calcRows .calc-row', (r) => r.length);
    assert.equal(rows, 9, 'eight examples and the empty row');
    const notes = await page.evaluate(async () => (await Store.all()).filter((n) => n.title === 'Guide: calculus').length);
    assert.equal(notes, 1);
    const msgs = await page.$$eval('#calcRows .row-msg', (m) => m.map((x) => x.textContent.trim()).filter(Boolean));
    assert.ok(!msgs.some((m) => /error|unknown|isn.t defined/i.test(m)), JSON.stringify(msgs));

    // with no Inkwell tab open, the button opens one
    await page.close();
    const tab = ctx.waitForEvent('page');
    await guide.click('#matrices [data-calc]');
    const app = await tab;
    await app.waitForSelector('#calcRows .calc-row');
    await until(() => app.$eval('#titleInput', (t) => t.value === 'Guide: matrices').catch(() => false), { what: 'the matrices note in a new tab' });

    // the calculator's ? panel links to the guide's calculator section
    const help = ctx.waitForEvent('page');
    await app.click('button[title^="What can I type"]');
    await app.click('.calc-help .help-guide');
    const g2 = await help;
    await g2.waitForLoadState();
    assert.match(g2.url(), /guide\.html#calc$/);
    assert.deepEqual([...errors, ...gerr], []);
    await ctx.close();
  },
};
