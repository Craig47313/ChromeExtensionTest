#!/usr/bin/env node
// Chrome Web Store images for Inkwell and Timecheck, taken from the store builds in real Chromium (Playwright):
//   node scripts/build-store.js && node scripts/store-shots.js
// Writes build/store/shots/{inkwell,timecheck}-N.png (1280×800, what the store asks for) and promo-{inkwell,timecheck}.png
// (440×280 small promo tile). Pictures of the side panel next to a page are two screenshots put side by side: headless
// Chromium can't capture the real side panel. The "web page" in them is a made-up article page served from memory.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const STORE = path.join(ROOT, 'build', 'store');
const OUT = path.join(STORE, 'shots');
process.env.E2E_TIMECHECK = path.join(STORE, 'timecheck');
const { launchMany } = require(path.join(ROOT, 'tests/e2e/lib.js'));
if (!fs.existsSync(path.join(STORE, 'inkwell', 'manifest.json'))) {
  console.error('Build first: node scripts/build-store.js');
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });
const W = 1280;
const H = 800;

const ARTICLE = `<!doctype html><meta charset="utf-8"><title>Photosynthesis</title><style>
body{margin:0;font:17px/1.6 Georgia,serif;color:#222;background:#fff}header{background:#24543a;color:#fff;padding:14px 32px;font:600 18px system-ui}
main{max-width:640px;margin:28px auto;padding:0 24px}h1{font:700 34px/1.2 system-ui;margin:0 0 12px}p{margin:0 0 16px}
.fig{background:#eef5ef;border-radius:8px;padding:18px;text-align:center;font:14px system-ui;color:#3c5a45}</style>
<header>Open Biology Notes</header><main><h1>Photosynthesis</h1>
<p>Plants, algae and some bacteria turn light into chemical energy. In the chloroplast, the light reactions split water and make ATP and NADPH; the Calvin cycle then uses them to fix carbon dioxide into sugar.</p>
<p class="fig">6 CO₂ + 6 H₂O + light → C₆H₁₂O₆ + 6 O₂</p>
<p>The rate depends on light intensity, the concentration of carbon dioxide and temperature. Past a point, adding more light no longer speeds it up: another factor becomes limiting.</p>
<p>Chlorophyll a absorbs mostly blue and red light and reflects green, which is why leaves look green. Accessory pigments such as carotenoids widen the range of light that can be used.</p></main>`;

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name) });
  console.log(name);
}

// Two pictures side by side (a page on the left, the side panel on the right), as one 1280×800 image.
async function sideBySide(ctx, leftPng, rightPng, name, rightW) {
  const p = await ctx.newPage();
  await p.setViewportSize({ width: W, height: H });
  const b64 = (f) => fs.readFileSync(f).toString('base64');
  await p.setContent(`<body style="margin:0;display:flex;background:#888"><img src="data:image/png;base64,${b64(leftPng)}" style="width:${W - rightW - 1}px;height:${H}px;object-fit:cover;object-position:left top"><div style="width:1px;background:#bbb"></div><img src="data:image/png;base64,${b64(rightPng)}" style="width:${rightW}px;height:${H}px"></body>`);
  await p.waitForTimeout(200);
  await shot(p, name);
  await p.close();
}

async function articlePng(ctx, w, file) {
  const p = await ctx.newPage();
  await p.setViewportSize({ width: w, height: H });
  await p.setContent(ARTICLE);
  await p.screenshot({ path: file });
  await p.close();
}

async function inkPage(ctx, id, note, { width = W, panel = false } = {}) {
  const page = await ctx.newPage();
  await page.setViewportSize({ width, height: H });
  await page.goto(`chrome-extension://${id}/app.html${panel ? '' : '?tab=1'}`);
  await page.waitForTimeout(900);
  await page.evaluate(async (note) => {
    const n = Store.createNote(note);
    await Store.put(n);
    await Store.requestOpen(n.id);
  }, note);
  await page.waitForTimeout(1800);
  return page;
}

const NOTES = {
  text: {
    type: 'text',
    title: 'Biology: photosynthesis',
    html: '<h1>Photosynthesis</h1><p>Light energy → chemical energy, in the <strong>chloroplast</strong>.</p><h2>Two stages</h2><ol><li><strong>Light reactions</strong> (thylakoid): split water, make ATP and NADPH, release O₂</li><li><strong>Calvin cycle</strong> (stroma): fix CO₂ into sugar</li></ol><blockquote>6 CO₂ + 6 H₂O + light → C₆H₁₂O₆ + 6 O₂</blockquote><h2>For Friday</h2><ul class="checklist"><li class="checked">Read 8.1 and 8.2</li><li class="checked">Lab write-up: leaf disks</li><li>Practice questions 1–12</li><li>Make flashcards for the pigments</li></ul>',
  },
  calc: {
    type: 'calc',
    title: 'Calculus review',
    calc: { v: 2, view: { cx: 3.2, cy: 1.2, sx: 72, sy: 72 }, rows: ['f(x) = sin(x) + x/2', "f'(x)", 'n = 8', 'midsum(sin(x) + x/2, 0, 6, n)', 'int(sin(x) + x/2, x, 0, 6)', 'lim(sin(x)/x, x, 0)', ''].map((text) => ({ text })) },
  },
  stats: {
    type: 'calc',
    title: 'Statistics',
    calc: { v: 2, view: { cx: 0, cy: 0.2, sx: 140, sy: 900 }, rows: ['y = normalpdf(x)', 'y <= normalpdf(x) {y >= 0, -1.96 <= x <= 1.96}', 'normalcdf(-1.96, 1.96)', 'invNorm(0.975)', 'L = [5.1, 4.9, 5.6, 5.8, 6.0, 5.2, 5.5]', 'ttest(L, 5)', 'tinterval(L, 95)', ''].map((text) => ({ text })) },
  },
  drawing: {
    type: 'drawing',
    title: 'Cell diagram',
    drawing: {
      v: 1,
      background: 'dots',
      shapes: [
        { type: 'ellipse', color: '#1971c2', size: 4, x1: 140, y1: 90, x2: 640, y2: 470 },
        { type: 'ellipse', color: '#7048e8', size: 3, x1: 320, y1: 210, x2: 470, y2: 330 },
        { type: 'ellipse', color: '#2f9e44', size: 3, x1: 190, y1: 330, x2: 290, y2: 390 },
        { type: 'ellipse', color: '#2f9e44', size: 3, x1: 500, y1: 150, x2: 590, y2: 200 },
        { type: 'rect', color: '#e8590c', size: 3, x1: 470, y1: 360, x2: 560, y2: 420 },
        { type: 'arrow', color: '#495057', size: 3, x1: 760, y1: 250, x2: 480, y2: 265 },
        { type: 'arrow', color: '#495057', size: 3, x1: 760, y1: 380, x2: 300, y2: 365 },
        { type: 'arrow', color: '#495057', size: 3, x1: 760, y1: 470, x2: 565, y2: 405 },
        { type: 'text', text: 'Nucleus', color: '#212529', fontSize: 26, x: 775, y: 232, w: 110, h: 36 },
        { type: 'text', text: 'Chloroplast', color: '#212529', fontSize: 26, x: 775, y: 362, w: 150, h: 36 },
        { type: 'text', text: 'Vacuole', color: '#212529', fontSize: 26, x: 775, y: 452, w: 110, h: 36 },
        { type: 'text', text: 'Plant cell', color: '#1971c2', fontSize: 40, x: 150, y: 24, w: 200, h: 52 },
        { type: 'highlighter', color: '#fcc419', size: 18, points: [[150, 80], [220, 82], [290, 80], [345, 81]] },
      ],
    },
  },
};

(async () => {
  const { ctx, ids, sws } = await launchMany([path.join(STORE, 'timecheck'), path.join(STORE, 'inkwell')], { width: W, height: H });
  // An after-school clock (4:05 PM today) in the pages and in Timecheck's service worker, so the times look real.
  const fake = new Date();
  fake.setHours(16, 5, 0, 0);
  const offset = fake.getTime() - Date.now();
  await ctx.clock.install({ time: fake });
  await sws[ids.timecheck].evaluate((off) => {
    const RealDate = Date;
    class ShiftedDate extends RealDate {
      constructor(...a) {
        if (a.length) super(...a);
        else super(RealDate.now() + off);
      }
      static now() {
        return RealDate.now() + off;
      }
    }
    globalThis.Date = ShiftedDate;
  }, offset);
  const tmp = path.join(OUT, '.parts');
  fs.mkdirSync(tmp, { recursive: true });

  // ---------- Inkwell ----------
  let p = await inkPage(ctx, ids.inkwell, NOTES.calc);
  await shot(p, 'inkwell-1.png');
  await p.close();
  p = await inkPage(ctx, ids.inkwell, NOTES.text, { width: 400, panel: true });
  await p.screenshot({ path: path.join(tmp, 'ink-panel.png') });
  await p.close();
  await articlePng(ctx, W - 401, path.join(tmp, 'article.png'));
  await sideBySide(ctx, path.join(tmp, 'article.png'), path.join(tmp, 'ink-panel.png'), 'inkwell-2.png', 400);
  p = await inkPage(ctx, ids.inkwell, NOTES.drawing);
  await shot(p, 'inkwell-3.png');
  await p.close();
  p = await inkPage(ctx, ids.inkwell, NOTES.stats);
  await shot(p, 'inkwell-4.png');
  await p.close();

  // ---------- Timecheck ----------
  const tc = await ctx.newPage();
  await tc.setViewportSize({ width: W, height: H });
  await tc.goto(`chrome-extension://${ids.timecheck}/today.html`);
  await tc.waitForSelector('#arName');
  // a class schedule for every letter day
  await tc.evaluate(async () => {
    const P = InkPlan;
    const day = (a, b, c, d) => `8:00-9:20 ${a}\n9:30-10:50 ${b}\n11:00-12:20 ${c}\n1:00-2:20 ${d}`;
    const sched = P.parseSchedule(`A\n${day('Math', 'English', 'Chemistry', 'Free')}\nB\n${day('History', 'Spanish', 'Physics', 'Study')}\nC\n${day('Math', 'English', 'Chemistry', 'Art')}\nD\n${day('History', 'Spanish', 'Physics', 'CS')}`);
    const s = await P.getSettings();
    await P.setSettings({ blocks: { ...s.blocks, schedule: sched } });
  });
  await tc.reload();
  await tc.waitForSelector('#arName');
  for (const [name, min] of [['Calc problem set 4.3', 40], ['Read Gatsby ch. 5', 30], ['Chem lab write-up', 45], ['Spanish vocab', 15]]) {
    await tc.fill('#arName', name);
    await tc.click('#arAdd');
    await tc.waitForTimeout(250);
  }
  await tc.evaluate(async () => {
    const t = (await InkPlan.store.get(InkPlan.K.tasks, [])).find((x) => x.title === 'Calc problem set 4.3');
    await new Promise((r) => chrome.runtime.sendMessage({ type: 'plan:focus', action: 'start', taskId: t.id, title: t.title, minutes: 40 }, r));
  });
  await tc.waitForTimeout(5000); // the "Added" toast goes
  await shot(tc, 'timecheck-1.png');
  const panel = await ctx.newPage();
  await panel.setViewportSize({ width: 400, height: H });
  await panel.goto(`chrome-extension://${ids.timecheck}/today.html?view=panel`);
  await panel.waitForTimeout(1500);
  await panel.screenshot({ path: path.join(tmp, 'tc-panel.png') });
  await sideBySide(ctx, path.join(tmp, 'article.png'), path.join(tmp, 'tc-panel.png'), 'timecheck-2.png', 400);
  const gate = await ctx.newPage();
  await gate.setViewportSize({ width: W, height: H });
  await gate.goto(`chrome-extension://${ids.timecheck}/guard.html#https://www.youtube.com/`);
  await gate.waitForTimeout(1200);
  await shot(gate, 'timecheck-3.png');
  const docs = await ctx.newPage();
  await docs.setViewportSize({ width: W, height: H });
  await docs.goto(`chrome-extension://${ids.timecheck}/today.html#blocks`);
  await docs.waitForTimeout(1200);
  await shot(docs, 'timecheck-4.png');

  // ---------- promo tiles (440×280) ----------
  const icon = (dir) => fs.readFileSync(path.join(STORE, dir, 'icons', 'icon-128.png')).toString('base64');
  for (const [dir, name, line, bg] of [
    ['inkwell', 'Inkwell', 'Notes, drawing and a graphing calculator in your side panel', '#1c3d5a'],
    ['timecheck', 'Timecheck', 'Plan your day, focus in blocks, keep distractions out', '#1c5a37'],
  ]) {
    const t = await ctx.newPage();
    await t.setViewportSize({ width: 440, height: 280 });
    await t.setContent(`<body style="margin:0;width:440px;height:280px;background:${bg};color:#fff;font-family:system-ui,sans-serif;display:flex;align-items:center;gap:22px;padding:0 30px;box-sizing:border-box"><img src="data:image/png;base64,${icon(dir)}" width="96" height="96" style="border-radius:20px;background:#fff;padding:6px"><div><div style="font-size:38px;font-weight:700">${name}</div><div style="font-size:17px;line-height:1.35;opacity:.92;margin-top:6px">${line}</div></div></body>`);
    await t.screenshot({ path: path.join(OUT, `promo-${dir}.png`) });
    console.log(`promo-${dir}.png`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  await ctx.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
