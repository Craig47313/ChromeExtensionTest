const assert = require('node:assert');
const { launchMany, until, TC, INK, TC_ID } = require('./lib');

module.exports = {
  async 'Timecheck and Inkwell: connect, one journal for every reflection, add to queue, start a block, disconnect'() {
    const { ctx, ids } = await launchMany([TC, INK], { width: 420, height: 900 });
    assert.equal(ids.timecheck, TC_ID, 'Timecheck keeps its fixed extension ID');
    const errors = [];
    const mk = async (url) => {
      const p = await ctx.newPage();
      p.on('pageerror', (e) => errors.push(String(e)));
      await p.goto(url);
      return p;
    };
    const ink = await mk(`chrome-extension://${ids.inkwell}/app.html?tab=1`);
    await ink.waitForTimeout(1200);
    const tc = await mk(`chrome-extension://${TC_ID}/today.html?view=panel`);
    await tc.waitForSelector('#connectBar:not([hidden])', { timeout: 8000 });
    assert.match(await tc.textContent('#connectBar'), /Connect to Inkwell\?/);
    await tc.click('#connectBar .btn.primary');
    await tc.waitForSelector('#connectBar', { state: 'hidden' });
    assert.equal(await tc.evaluate(async () => (await InkPlan.getSettings()).inkwell.id), ids.inkwell);

    // reflections from different activities all land in ONE Inkwell note, the journal, under the day's heading
    await tc.fill('#arName', 'CAD the claw');
    await tc.click('#arAdd');
    await tc.fill('#arName', 'Strandbeest legs');
    await tc.click('#arAdd');
    await tc.waitForFunction(() => document.querySelectorAll('#queue .q-task').length === 2);
    await tc.waitForTimeout(1200);
    const reflect = async (rowIndex, sentence) => {
      await tc.click(`#queue .q-task:nth-child(${rowIndex}) .q-title`);
      await tc.waitForSelector('#activityDialog[open]');
      assert.equal(await tc.$eval('#actInk', (e) => !e.hidden), true, 'the journal button shows once connected');
      assert.equal(await tc.textContent('#actInkBtn'), 'Open the journal in Inkwell');
      const before = await tc.$$eval('#actNotes .act-note', (n) => n.length);
      await tc.fill('#actNote', sentence);
      await tc.keyboard.press('Enter');
      await until(async () => (await tc.$$eval('#actNotes .act-note', (n) => n.length)) === before + 1, { what: 'the reflection to save' });
    };
    await reflect(1, 'Hinge needs a stronger pin');
    const journal = async () =>
      ink.evaluate(async () => {
        const all = (await Store.all()).filter((x) => x.timecheck && x.timecheck.journal);
        return { count: all.length, html: all[0] ? all[0].html : '', title: all[0] ? all[0].title : null };
      });
    const found = await until(async () => {
      const n = await journal();
      return /Hinge needs a stronger pin/.test(n.html) ? n : null;
    }, { what: 'the reflection in the journal' });
    assert.equal(found.title, 'Timecheck journal');
    assert.match(found.html, /<h3>[A-Za-z]+, [A-Za-z]+ \d+<\/h3><p><strong>CAD the claw<\/strong><\/p><p>Hinge needs a stronger pin/, 'a day heading, then the activity and the sentence');
    // the journal is the note that opens, and it reuses the open Inkwell tab
    const tabs = () => ctx.pages().filter((p) => p.url().includes('app.html')).length;
    const before = tabs();
    await tc.click('#actInkBtn');
    await tc.waitForTimeout(1500);
    assert.equal(tabs(), before, 'no second Inkwell tab');
    await tc.click('#actClose');
    // a second activity, same day: the same note, no second heading
    await reflect(2, 'Leg ratio is off');
    await until(async () => /Leg ratio is off/.test((await journal()).html), { what: 'the second reflection in the same journal' });
    const both = await journal();
    assert.equal(both.count, 1, 'still one journal note');
    assert.equal((both.html.match(/<h3>/g) || []).length, 1, 'one heading for the day');
    assert.match(both.html, /<strong>Strandbeest legs<\/strong><\/p><p>Leg ratio is off/);
    assert.equal(await ink.evaluate(async () => (await Store.all()).filter((x) => x.title === 'CAD the claw' || x.title === 'Strandbeest legs').length), 0, 'no per-activity notes any more');
    await tc.click('#actClose');
    // deleting the journal: the next reflection starts a fresh one
    await ink.evaluate(async () => {
      const n = (await Store.all()).find((x) => x.timecheck && x.timecheck.journal);
      await Store.remove(n.id);
    });
    await reflect(1, 'Second try with a steel pin');
    await until(async () => /steel pin/.test((await journal()).html), { what: 'a new journal' });
    assert.doesNotMatch((await journal()).html, /Leg ratio/);
    await tc.click('#actClose');

    // earlier reflections (here: the two that went into the journal we just deleted) can be added back; the one already there is skipped
    await tc.click('#settingsBtn');
    await tc.click('#inkBtns >> text=Add earlier reflections to the journal');
    await until(async () => /Leg ratio is off/.test((await journal()).html), { what: 'earlier reflections added' });
    const back = await journal();
    assert.equal(back.count, 1, 'still one journal note');
    assert.equal((back.html.match(/steel pin/g) || []).length, 1, 'a reflection already in the journal is not added twice');
    assert.equal((back.html.match(/Hinge needs a stronger pin/g) || []).length, 1);
    assert.ok(back.html.indexOf('Hinge needs') < back.html.indexOf('Leg ratio'), 'oldest first');
    await tc.click('#inkBtns >> text=Add earlier reflections to the journal');
    await tc.waitForTimeout(1200);
    assert.equal((await journal()).html, back.html, 'pressing it again changes nothing');

    // Add to Timecheck queue from another note (Inkwell learns it is connected when it loads)
    await ink.setViewportSize({ width: 1100, height: 800 });
    await ink.reload();
    await ink.waitForTimeout(1500);
    await ink.evaluate(async () => {
      const n = Store.createNote({ type: 'text', title: 'Read the Strandbeest paper', html: '<p>x</p>', text: 'x' });
      await Store.put(n);
      await Store.requestOpen(n.id);
    });
    await ink.waitForTimeout(1500);
    await ink.click('#noteMenuBtn');
    await ink.click('.menu >> text=Add to Timecheck queue');
    await until(async () => (await tc.$$eval('#queue .q-title', (r) => r.map((x) => x.textContent))).includes('Read the Strandbeest paper'), { what: 'the block in the queue' });

    // the note is now linked: the Timecheck strip, and ▶ Start a block
    await ink.evaluate(async () => {
      const n = (await Store.all()).find((x) => x.title === 'Read the Strandbeest paper');
      await Store.requestOpen(n.id);
    });
    await ink.waitForSelector('#tcStrip:not([hidden])', { timeout: 8000 });
    assert.match(await ink.textContent('#tcStrip'), /Timecheck/);
    await ink.click('#tcStrip .btn');
    await until(async () => tc.evaluate(async () => (await chrome.storage.local.get('pl:focus'))['pl:focus']?.title === 'Read the Strandbeest paper'), { what: 'the block to start in Timecheck' });
    await tc.evaluate(() => chrome.runtime.sendMessage({ type: 'plan:focus', action: 'stop' }));
    // the journal note itself has no strip
    await ink.evaluate(async () => {
      const n = (await Store.all()).find((x) => x.timecheck && x.timecheck.journal);
      await Store.requestOpen(n.id);
    });
    await ink.waitForTimeout(1200);
    assert.equal(await ink.$eval('#tcStrip', (e) => e.hidden), true, 'no per-activity strip on the journal');

    // disconnect: Inkwell's messages are refused
    await tc.click('#inkBtns >> text=Disconnect'); // the settings dialog is still open from above
    await tc.waitForTimeout(500);
    const refused = await ink.evaluate(async (id) => chrome.runtime.sendMessage(id, { type: 'inkwell:add-block', title: 'sneaky' }), TC_ID);
    assert.deepEqual(refused, { ok: false, error: 'not connected' });
    assert.equal(await tc.evaluate(async () => ((await chrome.storage.local.get('pl:tasks'))['pl:tasks'] || []).filter((t) => t.title === 'sneaky').length), 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  },
};
