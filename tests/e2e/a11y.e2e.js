// Accessibility audit with axe-core of the pages of both extensions, light and dark: Timecheck (planner, panel, settings, docs, gate page)
// and Inkwell (note list, guide, a calculator note, a text note). WCAG 2.0/2.1 A and AA plus axe's best-practice rules; any violation fails.
//
// Needs axe-core: `npm i --no-save axe-core` (found with require.resolve) or AXE_PATH=/path/to/axe.min.js.
const assert = require('node:assert');
const fs = require('node:fs');
const { launchMany, TC, INK, TC_ID } = require('./lib');

function axeSource() {
  let file = process.env.AXE_PATH;
  if (!file) {
    try {
      file = require.resolve('axe-core/axe.min.js');
    } catch (_) {
      throw new Error('axe-core not found: npm i --no-save axe-core, or set AXE_PATH to axe.min.js');
    }
  }
  return fs.readFileSync(file, 'utf8');
}

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'];

async function audit(page, label, found, source) {
  // page.evaluate, not addScriptTag: the extension pages' CSP forbids injected inline scripts
  await page.evaluate(source);
  const result = await page.evaluate(async (tags) => await axe.run(document, { runOnly: { type: 'tag', values: tags } }), TAGS);
  for (const v of result.violations) found.push(`[${v.impact}] ${label}: ${v.id}: ${v.help} (${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(', ')})`);
}

module.exports = {
  async 'axe-core finds nothing on the Timecheck and Inkwell pages, in light and dark'() {
    const source = axeSource();
    const found = [];
    for (const scheme of ['light', 'dark']) {
      const { ctx, ids } = await launchMany([TC, INK], { width: 1100, height: 900, scheme });
      const open = async (url) => {
        const p = await ctx.newPage();
        await p.goto(url);
        await p.waitForTimeout(900);
        return p;
      };
      const tc = await open(`chrome-extension://${TC_ID}/today.html`);
      await tc.fill('#arName', 'Read chapter 4');
      await tc.click('#arAdd');
      await tc.waitForSelector('#queue .q-task');
      await audit(tc, `Timecheck planner (${scheme})`, found, source);
      const panel = await open(`chrome-extension://${TC_ID}/today.html?view=panel`);
      await audit(panel, `Timecheck panel (${scheme})`, found, source);
      await panel.click('#settingsBtn');
      await panel.waitForTimeout(400);
      await audit(panel, `Timecheck settings (${scheme})`, found, source);
      await audit(await open(`chrome-extension://${TC_ID}/docs.html`), `Timecheck guide (${scheme})`, found, source);
      await audit(await open(`chrome-extension://${TC_ID}/guard.html#https://example.com/`), `Timecheck gate page (${scheme})`, found, source);
      const ink = await open(`chrome-extension://${ids.inkwell}/app.html?tab=1`);
      await audit(ink, `Inkwell notes (${scheme})`, found, source);
      await audit(await open(`chrome-extension://${ids.inkwell}/guide.html`), `Inkwell guide (${scheme})`, found, source);
      for (const [label, note] of [
        ['calculator', { type: 'calc', title: 'Calc a11y', calc: { v: 2, rows: [...['y=x^2', 'x^2+y^2=4', 'a=2'].map((text) => ({ text })), { text: 'table', table: { cols: [{ name: 'x_1', cells: ['1', '2'] }, { name: 'y_1', cells: ['3', '2+'] }] } }, { text: 'table', table: { cols: [{ name: 'x_2', cells: ['1', '2', '3'] }, { name: 'y_2', cells: ['2', '3', '5'] }, { name: 'y_3', cells: [], formula: 'x_2^2' }] } }, { text: 'y_2 ~ m x_2 + b' }, { text: '' }] } }],
        ['text note', { type: 'text', title: 'A note', html: '<p>Hello <strong>there</strong></p>' }],
      ]) {
        await ink.evaluate(async (note) => {
          const n = Store.createNote(note);
          await Store.put(n);
          await Store.requestOpen(n.id);
        }, note);
        await ink.waitForTimeout(1200);
        await audit(ink, `Inkwell ${label} (${scheme})`, found, source);
        if (label === 'calculator') {
          // a playing slider (pause button) with its limits editor open
          await ink.click('#calcRows .sl-play');
          await ink.click('#calcRows .sl-lo');
          await ink.waitForTimeout(300);
          await audit(ink, `Inkwell slider limits (${scheme})`, found, source);
          await ink.keyboard.press('Escape');
          await audit(ink, `Inkwell playing slider (${scheme})`, found, source);
          await ink.click('#calcRows .sl-play');
        }
      }
      // more states: the periodic table open, a drawing, and an activity page in Timecheck
      await ink.click('#ptableBtn2');
      await ink.waitForSelector('#ptable:not([hidden])');
      await ink.waitForTimeout(300);
      await audit(ink, `Inkwell periodic table (${scheme})`, found, source);
      await ink.click('#ptableBtn2');
      await ink.evaluate(async () => {
        const n = Store.createNote({ type: 'drawing', title: 'Draw a11y', drawing: { v: 1, background: 'none', shapes: [] } });
        await Store.put(n);
        await Store.requestOpen(n.id);
      });
      await ink.waitForSelector('#drawPane canvas');
      await ink.waitForTimeout(500);
      await audit(ink, `Inkwell drawing (${scheme})`, found, source);
      await tc.click('#queue .q-task .q-title');
      await tc.waitForSelector('#activityDialog[open]');
      await tc.waitForTimeout(300);
      await audit(tc, `Timecheck activity page (${scheme})`, found, source);
      // dialogs: edit a task, and the class blocks editor
      await tc.keyboard.press('Escape');
      await tc.waitForTimeout(200);
      await tc.click('button.icon-btn[title="Edit"]');
      await tc.waitForSelector('#taskDialog[open]');
      await audit(tc, `Timecheck task dialog (${scheme})`, found, source);
      await tc.keyboard.press('Escape');
      const blocks = await open(`chrome-extension://${TC_ID}/today.html#blocks`);
      await blocks.waitForSelector('#blocksDialog[open]');
      await audit(blocks, `Timecheck blocks editor (${scheme})`, found, source);
      await ctx.close();
    }
    assert.deepEqual(found, []);
  },
};
