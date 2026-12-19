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
    assert.match(await press(page, 'ArrowDown'), /^x² \+ y² = 9, equation, 3 of 4\. x 1\.3\d*, y 2\.6\d*$/, 'an equation starts at its point nearest the trace');
    assert.match(await press(page, 'ArrowRight'), /^x 1\.7\d*, y 2\.4\d*$/, '→ follows the curve (rightwards from here)');
    assert.equal(await press(page, 'ArrowRight'), 'intersection with y = 2, (2.236, 2)', 'and stops at each point of interest on the way');
    assert.equal(await press(page, 'ArrowRight'), 'intersection with y = x² − 4, (2.407, 1.791)');
    assert.equal(await press(page, 'ArrowLeft'), 'intersection with y = 2, (2.236, 2)', '← goes back the same way');
    await press(page, 'ArrowLeft');
    assert.match(await press(page, 'ArrowLeft'), /^x 1\.\d+, y 2\.\d+$/);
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

  async 'piecewise rows and restrictions are named in words, not braces (1.53.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, [{ text: 'y = {x < 0: -x, x^2}' }, { text: 'y = x^2 + 1 {0 <= x <= 2}' }]);
    await page.focus('#graphCanvas');
    await page.waitForTimeout(80);
    const first = await press(page, 'ArrowDown');
    assert.match(first, /^y = \(−x if x < 0, x² otherwise\), graph, 1 of 2\./, first);
    const second = await press(page, 'ArrowDown');
    assert.match(second, /^y = x² \+ 1 when 0 ≤ x ≤ 2, graph, 2 of 2\./, second);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'an equation is followed along its curve, straight through a crossing and round a circle'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, [{ text: 'x^2 = y^2' }, { text: 'x^2 + y^2 = 1' }]);
    await page.focus('#graphCanvas');
    await page.waitForTimeout(80);
    assert.equal(await press(page, 'ArrowDown'), 'x² = y², equation, 1 of 2. intersection, zero, y-intercept, (0, 0)', 'starting at the crossing, named as its point of interest');
    assert.match(await press(page, 'ArrowRight'), /^x 0\.4\d*, y 0\.4\d*$/, 'off the crossing along one line');
    assert.equal(await press(page, 'ArrowRight'), 'intersection with x² + y² = 1, (0.7071, 0.7071)');
    await press(page, 'ArrowLeft');
    assert.equal(await press(page, 'ArrowLeft'), 'intersection, zero, y-intercept, (0, 0)', 'back to the crossing');
    assert.match(await press(page, 'ArrowLeft'), /^x −0\.\d+, y −0\.\d+$/, 'and straight on through it, not round the corner');
    assert.equal(await press(page, 'ArrowLeft'), 'intersection with x² + y² = 1, (−0.7071, −0.7071)');
    // the circle, all the way round: every point of interest once, back to the start
    assert.equal(await press(page, 'ArrowDown'), 'x² + y² = 1, equation, 2 of 2. intersection with x² = y², (−0.7071, −0.7071)');
    const seen = [];
    for (let i = 0; i < 40; i++) {
      const t = await press(page, 'ArrowRight');
      if (!t.startsWith('x ')) seen.push(t);
      if (t === 'intersection with x² = y², (−0.7071, −0.7071)') break;
    }
    assert.equal(seen.length, 8, `four crossings with the lines and four of zero / y-intercept / top / bottom: ${seen.join(' | ')}`);
    assert.equal(seen[seen.length - 1], 'intersection with x² = y², (−0.7071, −0.7071)', 'round to the start');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'tones: T turns them on (and is saved), each step plays a pitch that follows y, H plays the curve left to right'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, [{ text: 'y = x' }]);
    // a stand-in for Web Audio that records what would be played
    await page.evaluate(() => {
      window.__notes = [];
      const param = (name) => ({
        value: 0,
        setValueAtTime: (v) => window.__notes.push([name, 'set', v]),
        linearRampToValueAtTime: (v) => window.__notes.push([name, 'ramp', v]),
      });
      window.AudioContext = class {
        constructor() {
          this.currentTime = 0;
          this.state = 'running';
          this.destination = {};
        }
        createOscillator() {
          const o = { type: '', frequency: param('f'), connect() {}, start: () => window.__notes.push(['start', o.type]), stop() {} };
          return o;
        }
        createGain() {
          return { gain: param('gain'), connect() {} };
        }
        createStereoPanner() {
          return { pan: param('pan'), connect() {} };
        }
      };
    });
    const notes = () => page.evaluate(() => window.__notes.splice(0));
    const pitch = (list) => list.filter(([n, how]) => n === 'f' && how === 'set').map(([, , v]) => v);
    await page.focus('#graphCanvas');
    await page.waitForTimeout(80);
    assert.match(await press(page, 'ArrowDown'), /^y = x, graph, 1 of 1\. x 0, y 0$/);
    assert.deepEqual(await notes(), [], 'silent while tones are off (the default)');

    assert.equal(await press(page, 't'), 'Tones on: the pitch follows y');
    assert.deepEqual(pitch(await notes()), [440], 'y in the middle of the view: 440 Hz (two octaves from 220 at the bottom to 880 at the top)');
    assert.equal(await page.evaluate(async () => (await Store.getSettings()).graphTones), true, 'saved in the app settings');
    assert.equal(await page.$eval('.gs-tones input', (b) => b.checked), true, 'and shown in the ⚙ panel');

    await press(page, 'ArrowRight');
    const up = await notes();
    assert.ok(pitch(up)[0] > 440, 'higher up, higher pitch');
    assert.ok(up.some(([n, , v]) => n === 'pan' && v > 0), 'right of centre: panned right');
    await press(page, 'ArrowLeft');
    await press(page, 'ArrowLeft');
    assert.ok(pitch(await notes())[1] < 440, 'below the middle: lower');

    assert.equal(await press(page, 'h'), 'Playing y = x, left to right');
    const sweep = await notes();
    const ramp = sweep.filter(([n, how]) => n === 'f' && how === 'ramp').map(([, , v]) => v);
    assert.ok(ramp.length >= 90, 'a sweep of the whole view');
    assert.ok(ramp[0] < ramp[ramp.length - 1], 'y = x rises, so the pitch does');

    assert.equal(await press(page, 'T'), 'Tones off');
    await press(page, 'ArrowRight');
    assert.deepEqual(await notes(), []);
    assert.equal(await page.evaluate(async () => (await Store.getSettings()).graphTones), false);
    assert.deepEqual(errors, []);
    await ctx.close();
  },
  async 'a complex result is a point of the complex plane, read out as the number (1.73.0)'() {
    const { ctx, page, errors } = await openInkwell();
    await openCalc(page, [{ text: 'z = 3 + 4i' }, { text: 'R = [i^k for k = [1...4]]' }]);
    await page.focus('#graphCanvas');
    await page.waitForTimeout(80);
    assert.match(await said(page), /^Graph, 2 items\./, 'both rows are drawn');
    assert.match(await press(page, 'ArrowDown'), /^z = 3 \+ 4i, point, 1 of 2\. 3 \+ 4i, at \(3, 4\)$/);
    assert.match(await press(page, 'ArrowDown'), /, points, 2 of 2\. 1, point 4 of 4: \(1, 0\)$/, 'the list starts at its point nearest the trace');
    assert.equal(await press(page, 'Home'), 'i, point 1 of 4: (0, 1)');
    assert.equal(await press(page, 'ArrowRight'), '−1, point 2 of 4: (−1, 0)', 'a real item is on the real axis');
    assert.equal(await press(page, 'ArrowRight'), '−i, point 3 of 4: (0, −1)');
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'a point whose coordinates are sliders moves from the keyboard: Enter picks it up, arrows move it, Escape puts it back'() {
    const { ctx, page, errors } = await openInkwell();
    const id = await page.evaluate(async () => {
      const rows = [{ text: 'a = 1' }, { text: 'b = 2' }, { text: '(a, b)' }, { text: 'c = 1', slider: { min: 0, max: 5, step: 1 } }, { text: '(c, c^2)' }];
      const n = Store.createNote({ type: 'calc', title: 'Keys test', calc: { v: 2, rows } });
      await Store.put(n);
      await Store.requestOpen(n.id);
      return n.id;
    });
    await page.waitForSelector('#calcRows .calc-row');
    await page.waitForTimeout(700);
    const texts = () => page.$$eval('#calcRows .row-input', (i) => i.map((x) => x.value).filter(Boolean));
    const num = (s) => Number(s.replace('−', '-'));
    await page.focus('#graphCanvas');
    await page.waitForTimeout(80);
    assert.match(await press(page, 'ArrowDown'), /\(1, 2\)\. Enter picks it up to move it/);
    assert.match(await press(page, 'Enter'), /^Holding \(1, 2\): the arrows move it\. Enter puts it down, Escape puts it back$/);
    const right = await press(page, 'ArrowRight');
    const m = right.match(/^\(([\d.]+), 2\)$/);
    assert.ok(m && num(m[1]) > 1 && num(m[1]) <= 2, right);
    const up = await press(page, 'ArrowUp');
    const m2 = up.match(/^\(([\d.]+), ([\d.]+)\)$/);
    assert.ok(m2 && m2[1] === m[1] && num(m2[2]) > 2, up);
    assert.deepEqual((await texts()).slice(0, 2), [`a = ${m[1]}`, `b = ${m2[2]}`], 'the sliders moved');
    assert.equal(await press(page, 'Escape'), 'Put back at (1, 2)');
    assert.deepEqual((await texts()).slice(0, 2), ['a = 1', 'b = 2']);
    assert.match(await press(page, 'ArrowRight'), /\(1, 2\)/, 'not holding it any more: → traces (a point has one place)');

    // pick up, move, put down: saved
    await press(page, 'Enter');
    await press(page, 'ArrowRight');
    assert.equal(await press(page, 'Enter'), `Put down at (${m[1]}, 2)`);
    await page.waitForTimeout(700);
    let saved = (await page.evaluate(async (id) => (await Store.get(id)).calc.rows, id)).map((r) => r.text);
    assert.equal(saved[0], `a = ${m[1]}`);

    // (c, c²): only c is a slider, its own step is 1
    assert.match(await press(page, 'ArrowDown'), /\(1, 1\)\. Enter picks it up/);
    assert.match(await press(page, 'Enter'), /^Holding \(1, 1\): left and right move it\./);
    assert.equal(await press(page, 'ArrowUp'), 'This point moves only left and right');
    assert.equal(await press(page, 'ArrowRight'), '(2, 4)', 'one whole step of c, along the curve');
    await page.keyboard.press('Tab'); // leaving the graph puts it down
    await page.waitForTimeout(700);
    saved = (await page.evaluate(async (id) => (await Store.get(id)).calc.rows, id)).map((r) => r.text);
    assert.equal(saved[3], 'c = 2');
    assert.deepEqual(errors, []);
    await ctx.close();
  },
};
