// CalcEditor: Desmos-style expression list + live graph for "calc" notes.
(function () {
  'use strict';

  const COLORS = ['#c74440', '#2d70b3', '#388c46', '#6042a6', '#fa7e19', '#1e1e2e'];
  const GRAPHABLE = new Set(['graph', 'vline', 'point', 'points', 'implicit', 'param', 'histogram', 'boxplot', 'field']);
  // A complex result (z = 3 + 4i, (1 + 2i)(3 − i)) is also a point of the complex plane, drawn at (re, im) (1.73.0), and a
  // list with complex numbers in it one point per item (a real item on the real axis); the row stays a value row (the
  // result, exact form and copy button are unchanged). One complex value's dot drags when sliders move it (1.84.0, `dotOf`);
  // a list's dots don't. A row written a + b i that came out real (`rect`, b = 0) keeps its dot on the real axis.
  const complexPoint = (res) =>
    !!res &&
    (res.kind === 'value' || res.kind === 'def') &&
    (InkMath.isComplex(res.value) || (Array.isArray(res.value) && res.value.some(InkMath.isComplex)) || (res.rect && Number.isFinite(res.value)));
  const planePoint = (v) => (InkMath.isComplex(v) ? [v.re, v.im] : [v, 0]);
  // (a value with a path: euler(X, n)'s steps, drawn as dots joined by lines, 1.81.0)
  const graphable = (res) => !!res && (GRAPHABLE.has(res.kind) || complexPoint(res) || Array.isArray(res.path) || !!res.bars);
  const INK = '#1e1e2e'; // the black curve color, flipped to light ink in dark mode
  const DEFAULT_SETTINGS = { angle: 'rad', ...GraphView.DEFAULT_OPTIONS };
  const newId = () => Math.random().toString(36).slice(2, 10);

  const LIGHT = { minor: 'rgba(20,20,20,.05)', major: 'rgba(20,20,20,.13)', axis: 'rgba(20,20,20,.62)', text: 'rgba(20,20,20,.68)', poi: '#7d7d7d' };
  const DARK = { minor: 'rgba(255,255,255,.05)', major: 'rgba(255,255,255,.12)', axis: 'rgba(255,255,255,.6)', text: 'rgba(255,255,255,.7)', poi: '#9a9a9a' };

  // Column names: stored as x_1, shown as x₁; typed x1, x₁ or x_1 all mean x_1.
  const SUB = '₀₁₂₃₄₅₆₇₈₉';
  const showName = (name) => name.replace(/_(\d+)$/, (_, d) => [...d].map((c) => SUB[c]).join(''));
  const readName = (text) =>
    text
      .trim()
      .replace(/[₀-₉]+$/, (m) => `_${[...m].map((c) => SUB.indexOf(c)).join('')}`)
      .replace(/^([a-zA-Z]+)(\d+)$/, '$1_$2');

  // A column formula as typed → row text: x1 and x₁ are the column x_1 (as in names); shown back with subscripts.
  const readFormula = (text) =>
    text
      .replace(/([a-zA-Z])([₀-₉]+)/g, (_, l, d) => `${l}_${[...d].map((c) => SUB.indexOf(c)).join('')}`)
      .replace(/(?<![A-Za-z_])([a-zA-Z])(\d+)\b/g, '$1_$2'); // 2x1 too (no word boundary between 2 and x)
  const showFormula = (text) => text.replace(/(?<![A-Za-z_])([a-zA-Z]+_\d+)\b/g, (m) => showName(m));
  // Braces read aloud (1.52.0): a piecewise {x < 0: −x, x²} as "−x if x < 0, x² otherwise", a restriction at the end of the row
  // {0 < x < 2} as "when 0 < x < 2" (a comma there means "and"). Nested braces are read the same way, inside out.
  function speakBraces(text) {
    const OPEN = '([{';
    const CLOSE = ')]}';
    // the top-level pieces of s split at ch (',' or ':'), brackets respected
    const splitTop = (s, ch) => {
      const out = [];
      let depth = 0;
      let start = 0;
      for (let i = 0; i < s.length; i++) {
        if (OPEN.includes(s[i])) depth++;
        else if (CLOSE.includes(s[i])) depth--;
        else if (s[i] === ch && depth === 0) {
          out.push(s.slice(start, i));
          start = i + 1;
        }
      }
      out.push(s.slice(start));
      return out.map((p) => p.trim());
    };
    let i = text.indexOf('{');
    while (i >= 0) {
      // the matching close brace
      let depth = 0;
      let j = i;
      for (; j < text.length; j++) {
        if (OPEN.includes(text[j])) depth++;
        else if (CLOSE.includes(text[j]) && --depth === 0) break;
      }
      if (j >= text.length) return text; // unbalanced: leave it as typed
      const inner = text.slice(i + 1, j);
      const before = text.slice(0, i).trimEnd();
      const parts = splitTop(inner, ',');
      const piecewise = parts.some((p) => splitTop(p, ':').length > 1);
      const atEnd = text.slice(j + 1).trim() === '';
      let said;
      if (!piecewise && atEnd && before && !/[=+\-*/^(\[,:<>·×÷−≤≥≠]$/.test(before)) {
        said = `when ${parts.map(speakBraces).join(' and ')}`;
      } else {
        said = parts
          .map((p, k) => {
            const cv = splitTop(p, ':');
            if (cv.length > 1) return `${speakBraces(cv.slice(1).join(':'))} if ${speakBraces(cv[0])}`;
            return piecewise && k === parts.length - 1 ? `${speakBraces(p)} otherwise` : `1 if ${speakBraces(p)}`;
          })
          .join(', ');
        said = `(${said})`;
      }
      text = `${before}${before ? ' ' : ''}${said}${text.slice(j + 1)}`;
      i = text.indexOf('{');
    }
    return text;
  }
  const headerText = (c) => (c.formula ? (c.name ? `${showName(c.name)} = ${showFormula(c.formula)}` : showFormula(c.formula)) : showName(c.name));
  // a header box wide enough for a short formula (at most 140 px: the side panel is narrow; the box scrolls, the tooltip has it all)
  const fitHeader = (input) => {
    input.style.width = `${Math.min(140, Math.max(84, Math.ceil(input.value.length * 8.4) + 22))}px`;
    input.title = input.value.length > 12 ? input.value : 'A name (x₁), or a formula worked out from other columns (y₂ = x₁^2)';
  };

  // A table column's cells without the blank lines at the end of the whole table (what is saved).
  function trimCells(cells, table) {
    let n = 0;
    for (const c of table.cols) c.cells.forEach((v, k) => String(v).trim() && (n = Math.max(n, k + 1)));
    return cells.slice(0, n).concat(Array(Math.max(0, n - cells.length)).fill(''));
  }

  // How a table's y column is drawn (saved on the column only when it differs from the default).
  // MathQuill: letters that become a symbol as soon as they are typed, and words set upright as one function name
  const AUTO_COMMANDS = ['pi', 'tau', 'phi', 'theta', 'sqrt', 'int', 'infty', 'sum', 'prod'];
  const OPERATOR_NAMES = 'sin cos tan sec csc cot arcsin arccos arctan sinh cosh tanh ln log exp abs floor ceil round sign min max mod random randint gcd lcm nCr nPr gamma mean median stdev stdevp variance total product length sort reverse join quartile quantile histogram boxplot for slope intercept corr mass protons neutrons abundance halflife molar density radius erf normalpdf normalcdf invNorm binompdf binomcdf poissonpdf poissoncdf geometpdf geometcdf tpdf tcdf invT invnorm invt chisqpdf chisqcdf Fpdf Fcdf fpdf fcdf invBinom invPoisson invChisq invF invbinom invpoisson invchisq invf ttest ztest proptest chisqgof tinterval zinterval propinterval det inv transpose rref trace dim identity chisqtest isprime isPrime factor divisors primes dot cross crossP dotP norm unit angle lim taylor solve real imag conj arg eig asinh acosh atanh arcsinh arccosh arctanh arsinh arcosh artanh trunc mode iqr seq limit eigvec eigenvectors eigenvalues eigVc eigVl diag linregttest linregtint anova ftest LinRegTTest LinRegTInt ANOVA unique var varp cov covp spearman mad count stats fnInt sgn fpart fPart ipart iPart rank nullspace kernel proj euler leftsum rightsum midsum trapsum cis uppersum lowersum'.split(' ');
  // An auto-command inside a longer name: MathQuill makes the symbol as soon as its letters are typed, so intercept became
  // ∫ercept, product Πuct and tinterval t∫erval. While the letters before the caret plus the typed one still start a longer
  // name, the letter is written plainly (write() runs no auto-commands) and remembered in e.held; when the next key doesn't
  // carry the name on, the held letters become the symbol after all and the key goes through to it (int then 0: ∫ with 0
  // in its lower box). Backspace, Delete, ← and Escape leave the letters as letters.
  const LONGER = (w) => OPERATOR_NAMES.some((n) => n.length > w.length && n.startsWith(w));
  const KEEPS_LETTERS = new Set(['Backspace', 'Delete', 'ArrowLeft', 'Home', 'End', 'Escape']);
  function guardAutoCommands(e, ev) {
    if (!e.mq || ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing || ev.key === 'Shift' || ev.key === 'CapsLock') return;
    const cursor = e.mq.__controller && e.mq.__controller.cursor;
    if (!cursor) return;
    let word = '';
    for (let n = cursor[-1]; n && n.letter && n.ctrlSeq === n.letter; n = n[-1]) word = n.letter + word;
    const letter = /^[a-zA-Z]$/.test(ev.key);
    const held = e.held;
    e.held = null;
    if (held && word === held && !(letter && LONGER(word + ev.key)) && !KEEPS_LETTERS.has(ev.key)) {
      const cmd = AUTO_COMMANDS.find((a) => word.endsWith(a));
      for (let i = 0; i < cmd.length; i++) e.mq.keystroke('Backspace');
      e.mq.cmd(`\\${cmd}`);
      return;
    }
    if (!letter) return;
    const w = word + ev.key;
    if (AUTO_COMMANDS.some((a) => w.endsWith(a)) && LONGER(w)) {
      ev.preventDefault();
      e.mq.write(ev.key);
      e.held = w;
    }
  }
  // `/` after d/dx (1.68.0): MathQuill's `/` puts every symbol left of the caret, back to an operator, on top, so d/dx then 1/x
  // built (d/dx 1)/x, which is 0. When a d/dx fraction is among them, the symbols after it are selected first (Shift-← each)
  // and `/` puts a selection on top instead: d/dx (1/x). Relies on the same MathQuill internals as guardAutoCommands.
  const DERIV_LATEX = /^\\frac\{d\}\{d[a-zA-Z]\}$/;
  const STOPS_FRACTION = /^(\+|-|=|<|>|\\le|\\ge|\\ne|\\cdot|\\times|\\pm|,|;|:|\\sum|\\prod|\\int)/;
  function guardDerivFraction(e, ev) {
    if (!e.mq || ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing) return;
    const cursor = e.mq.__controller && e.mq.__controller.cursor;
    if (!cursor || cursor.selection) return;
    let k = 0;
    for (let n = cursor[-1]; n; n = n[-1], k++) {
      const latex = typeof n.latex === 'function' ? n.latex().trim() : '';
      if (DERIV_LATEX.test(latex)) {
        if (!k) return;
        ev.preventDefault();
        for (let i = 0; i < k; i++) e.mq.keystroke('Shift-Left');
        e.mq.typedText('/');
        return;
      }
      if (STOPS_FRACTION.test(latex)) return;
    }
  }
  const POI_TIMEOUT = 8000; // ms before a points-of-interest search in the worker is given up and done on the page
  const MAX_IMPORT = 2 * 1024 * 1024; // bytes; _pasteBlock reads at most 5000 lines anyway
  const PLAY_MS = 5000; // a playing slider crosses its whole range in this time, then turns back (1.45.0)
  const PLAY_SVG = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5v9l7.5-4.5z" fill="currentColor"/></svg>';
  const PAUSE_SVG = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.5h2.6v9H2.5zM6.9 1.5h2.6v9H6.9z" fill="currentColor"/></svg>';

  // How a slider plays (1.49.0): speed multiplies 1 / PLAY_MS; mode is what happens at the high end.
  const SPEEDS = [
    [0.25, '¼×'],
    [0.5, '½×'],
    [1, '1×'],
    [2, '2×'],
    [4, '4×'],
  ];
  const MODES = [
    ['bounce', 'back and forth'],
    ['loop', 'loop'],
    ['once', 'once'],
  ];

  // A row's saved slider settings: { min?, max?, step?, speed?, mode? } with finite numbers, min < max, step > 0, speed one of
  // SPEEDS but 1, mode 'loop' or 'once' (defaults are not stored); null when there are none.
  function sliderLimits(v) {
    if (!v || typeof v !== 'object') return null;
    const out = {};
    for (const k of ['min', 'max', 'step']) if (Number.isFinite(v[k])) out[k] = v[k];
    if (!(out.step > 0)) delete out.step;
    if (v.speed !== 1 && SPEEDS.some(([s]) => s === v.speed)) out.speed = v.speed;
    if (v.mode === 'loop' || v.mode === 'once') out.mode = v.mode;
    if ('min' in out && 'max' in out && !(out.max > out.min)) {
      delete out.min;
      delete out.max;
    }
    return Object.keys(out).length ? out : null;
  }
  const STYLES = [
    ['points', 'Points'],
    ['lines', 'Line'],
    ['both', 'Points and line'],
  ];
  // Extra column fields kept as they are by load/toJSON (1.34.0): color, style, drag.
  function columnLooks(c) {
    const out = {};
    if (c && typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color)) out.color = c.color;
    if (c && (c.style === 'lines' || c.style === 'both')) out.style = c.style;
    if (c && c.drag === true) out.drag = true;
    return out;
  }
  // Round a dragged coordinate to the grid step and write it as a short number (0.1 → "2.3", 10 → "40").
  function stepText(v, step) {
    const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
    return String(+(Math.round(v / step) * step).toFixed(digits));
  }

  // The two coordinate texts of a point row "(x, y)", split at its top-level comma; null for anything else.
  function pointParts(text) {
    const t = text.trim();
    if (t[0] !== '(' || t[t.length - 1] !== ')') return null;
    const parts = [];
    let depth = 0;
    let start = 1;
    for (let i = 1; i < t.length - 1; i++) {
      const c = t[i];
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) {
        if (--depth < 0) return null; // "(1, 2) + (3, 4)": not one point
      } else if (c === ',' && depth === 0) {
        parts.push(t.slice(start, i));
        start = i + 1;
      }
    }
    parts.push(t.slice(start, t.length - 1));
    return parts.length === 2 && depth === 0 ? parts.map((p) => p.trim()) : null;
  }

  // A starting point "y(a) = b" of a slope field's solution (1.81.0): ["a", "b"] like a point's coordinates; null otherwise.
  function ivpParts(text) {
    const m = /^\s*y\s*\(/.exec(text);
    if (!m) return null;
    let depth = 1;
    let k = m[0].length;
    for (; k < text.length && depth; k++) {
      if (text[k] === '(') depth++;
      else if (text[k] === ')') depth--;
    }
    const eq = depth ? null : /^\s*=(?!=)/.exec(text.slice(k));
    return eq ? [text.slice(m[0].length, k - 1).trim(), text.slice(k + eq[0].length).trim()] : null;
  }
  // The point a row puts on the graph that can be dragged: a point row's, or where a solution starts (1.81.0).
  // One complex value's dot drags too (1.84.0); which slider moves which axis is found by nudging each (`_pointDeps`).
  const oneComplex = (res) => complexPoint(res) && !Array.isArray(res.value);
  const dotOf = (res) =>
    res && res.kind === 'point' ? res.point : res && res.kind === 'graph' && res.ivp ? res.ivp : oneComplex(res) ? planePoint(res.value) : null;
  // a complex row's parts are left to the nudging: no text is a plain slider name
  const dragParts = (row, res) => (res && res.ivp ? ivpParts(row.text) : oneComplex(res) ? ['(re)', '(im)'] : pointParts(row.text));

  // The largest 1, 2 or 5 × 10^k not above s (0 for anything that isn't a positive number): a round step for a dragged slider.
  function niceStep(s) {
    if (!(s > 0) || !Number.isFinite(s)) return 0;
    const p = 10 ** Math.floor(Math.log10(s));
    const m = s / p;
    return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
  }
  // Point rows are checked against at most this many sliders for which ones move them (each check evaluates the sheet once).
  const MAX_PROBED_SLIDERS = 24;

  // "x1", "x_1", " a " → the variable name a slider row has ("x_1", "a").
  const plainName = (text) => text.replace(/\s+/g, '').replace(/^([A-Za-z])_?(\d+)$/, '$1_$2');

  function niceBound(v) {
    const a = Math.abs(v);
    if (a <= 10) return 10;
    const p = Math.pow(10, Math.floor(Math.log10(a)));
    return Math.ceil(a / p) * p;
  }

  function el(tag, props = {}, children = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k === 'html') n.innerHTML = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k in n) n[k] = v;
      else n.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c != null) n.append(c);
    return n;
  }

  // A matrix result: its entries in a grid between square brackets drawn in CSS (MathML brackets only stretch with a math
  // font installed), read out row by row; a big one only by its size.
  function matrixEl(A) {
    const [m, n] = [A.rows.length, A.rows[0].length];
    if (m > 12 || n > 12) return el('span', { class: 'val' }, `${m}×${n} matrix`);
    const shown = A.rows.map((r) => r.map((v) => InkMath.format(v, 6)));
    const label = `${m} by ${n} matrix: ${shown.map((r, i) => `row ${i + 1}: ${r.join(', ')}`).join('; ')}`;
    const grid = el('span', { class: 'mat', style: `grid-template-columns: repeat(${n}, auto)`, 'aria-hidden': 'true' }, shown.flat().map((t) => el('span', {}, t)));
    return el('span', { class: 'val val-matrix', role: 'img', 'aria-label': label }, grid);
  }

  // A matrix as rows in brackets, ready to paste back: [[1, 2], [3, 4]]
  const matrixText = (A) => `[${A.rows.map((r) => `[${r.join(', ')}]`).join(', ')}]`;

  // An exact form typeset (MathML), a leading minus as a real minus sign
  function exactML(text) {
    const neg = text.startsWith('-');
    const ml = InkMath.typeset(neg ? text.slice(1) : text) || '';
    return neg ? ml.replace('<math>', '<math><mo>−</mo>') : ml;
  }

  // An exact form as plain text for a chip: sqrt(3)/2 → √3/2, 3pi/4 → 3π/4, -1/3 → −1/3.
  const exactText = (t) => t.replace(/sqrt\((\d+)\)/g, '√$1').replace(/pi/g, 'π').replace(/-/g, '−');

  // A conjugate pair { re, im } as text (1.65.0): −1 ± 2i, ±i, 0.5 ± 0.8660254038i; with `one`, the number itself
  // (1.77.0, a root of a polynomial with complex coefficients): 0.7071067812 + 0.7071067812i, −2i
  function complexText({ re, im }, digits = 10, one = false) {
    const b = InkMath.format(one ? Math.abs(im) : im, digits);
    const i = b === '1' ? 'i' : `${b}i`;
    if (one) return re === 0 ? `${im < 0 ? '−' : ''}${i}` : `${InkMath.format(re, digits)} ${im < 0 ? '−' : '+'} ${i}`;
    return re === 0 ? `±${i}` : `${InkMath.format(re, digits)} ± ${i}`;
  }
  // …and its exact form when a part has one and neither part is left as a long decimal: −1/2 ± (√3/2)i, ±i√2; null when
  // the decimals already say it all
  function complexExact({ re, im }, one = false) {
    const part = (v) => {
      const e = InkMath.exactForm(v);
      if (e) return { text: exactText(e), exact: true };
      if (Number.isInteger(v)) return { text: InkMath.format(v), exact: false };
      // a short decimal beside an exact part reads better as a fraction: −1/2 ± (√3/2)i
      const q = [2, 3, 4, 5, 6, 8, 10].find((d) => Math.abs(v * d - Math.round(v * d)) <= 1e-12 * Math.max(1, Math.abs(v * d)));
      return q ? { text: `${Math.round(v * q) < 0 ? '−' : ''}${Math.abs(Math.round(v * q))}/${q}`, exact: false } : null;
    };
    const [a, b] = [re === 0 ? { text: '0', exact: false } : part(re), part(one ? Math.abs(im) : im)];
    if (!a || !b || (!a.exact && !b.exact)) return null;
    const surd = /^(\d*)√(\d+)$/.exec(b.text);
    const i = b.text === '1' ? 'i' : surd ? `${surd[1]}i√${surd[2]}` : /^[\d.]+$/.test(b.text) ? `${b.text}i` : `(${b.text})i`;
    if (one) return re === 0 ? `${im < 0 ? '−' : ''}${i}` : `${a.text} ${im < 0 ? '−' : '+'} ${i}`;
    return re === 0 ? `±${i}` : `${a.text} ± ${i}`;
  }

  // Whether a row already says its exact value (a row `1/3` or `a = 3pi/4` needs no "= 1/3" after its decimal). Compared
  // without spaces and brackets, so the editor's `(3pi)/4` and `-(pi)/6` count.
  function saysExact(text, isDef, exact) {
    const bare = (s) => s.replace(/[\s()]/g, '').replace(/π/g, 'pi').replace(/−/g, '-');
    return bare(isDef ? text.slice(text.indexOf('=') + 1) : text) === bare(exact);
  }

  class CalcEditor {
    constructor({ rowsEl, canvas, graphEl, onChange, onTypesetChange, onNotice, onTonesChange }) {
      this.rowsEl = rowsEl;
      this.graphEl = graphEl;
      this.onChange = onChange || (() => {});
      this.onNotice = onNotice || (() => {});
      this.onTonesChange = onTonesChange || (() => {});
      this.onTypesetChange = onTypesetChange || (() => {});
      this.rows = [];
      this.settings = { ...DEFAULT_SETTINGS };
      this.dark = false;
      this._players = new Map(); // row id → a playing slider (1.45.0)
      this._playFrame = 0;
      this._limitsFor = null; // row id whose slider limits are being edited
      // The math editor (MathQuill + jQuery, lib/vendor). Without it rows are plain text.
      this.MQ = globalThis.MathQuill ? globalThis.MathQuill.getInterface(2) : null;
      this.typeset = !!this.MQ; // rows are edited as typeset math (fractions, roots, ∫) instead of plain text
      this.results = [];
      this.els = new Map(); // row id → elements
      this.graph = new GraphView(canvas, {
        onViewChange: () => {
          this._syncRangeInputs();
          this.onChange();
        },
        onSelect: (rowId, how) => this.select(rowId, { focus: !(how && how.keyboard) }),
        onPointDrag: (d) => this._dragPoint(d),
        onPointNudge: (d) => this._nudgeSliders(d),
        onPointDragEnd: () => this.onChange(),
        searchPOIs: this._poiSearcher(),
        onTonesChange: (on) => {
          if (this.tonesBox) this.tonesBox.checked = on;
          this.onTonesChange(on);
        },
      });

      // Clicking the blank area under the list jumps to the empty last row.
      rowsEl.addEventListener('mousedown', (e) => {
        if (e.target !== rowsEl) return;
        e.preventDefault();
        this.focusRow(this.rows[this.rows.length - 1].id);
      });
      this._buildControls();
      rowsEl.classList.add('calc-typeset');
      // Under the rows: add a table (Desmos-style columns of numbers)
      this.footEl = el('div', { class: 'calc-foot' }, [
        el('button', { class: 'chip calc-add-table', title: 'Add a table of values (x₁, y₁ columns you can plot and use as lists)', onclick: () => this.addTable(), html: `${InkIcons.svg('plus', 14)}<span>Table</span>` }),
      ]);
      rowsEl.after(this.footEl);
      this._listenForFileDrops(rowsEl.closest('.calc-pane') || rowsEl.parentElement || rowsEl); // the graph too: a file dropped there must not open in place of the app
    }

    // ---------- points of interest in a Worker ----------

    // A function (view, width, height) → Promise of the points of interest, computed in lib/poi-worker.js from the rows that
    // _postRows sent last. null where workers can't start (GraphView then searches on the page, as before 1.42.0).
    _poiSearcher() {
      let worker;
      try {
        if (typeof Worker !== 'function') return null;
        worker = new Worker('lib/poi-worker.js');
      } catch (_) {
        return null;
      }
      const waiting = new Map();
      let n = 0;
      const failAll = (err) => {
        for (const w of waiting.values()) {
          clearTimeout(w.timer);
          w.reject(err);
        }
        waiting.clear();
      };
      worker.onmessage = (e) => {
        const m = e.data || {};
        const w = waiting.get(m.id);
        if (!w) return;
        waiting.delete(m.id);
        clearTimeout(w.timer);
        if (m.type === 'pois') w.resolve(m.pois);
        else w.reject(new Error(m.message || 'search failed'));
      };
      worker.onerror = (e) => {
        e.preventDefault();
        failAll(new Error(e.message || 'worker failed'));
      };
      this._poiWorker = worker;
      this._poiRowsKey = '';
      return (view, width, height) =>
        new Promise((resolve, reject) => {
          const id = ++n;
          // a worker that never answers (it shouldn't) must not leave the graph without points: the page searches instead
          const timer = setTimeout(() => {
            waiting.delete(id);
            reject(new Error('timed out'));
          }, POI_TIMEOUT);
          waiting.set(id, { resolve, reject, timer });
          worker.postMessage({ type: 'search', id, view: { cx: view.cx, cy: view.cy, sx: view.sx, sy: view.sy }, width, height });
        });
    }

    // Send the rows to the worker when they changed (before GraphView asks it to search, so the search sees them).
    _postRows() {
      if (!this._poiWorker) return;
      const rows = this.rows.map((r) => ({ id: r.id, text: r.text, hidden: !!r.hidden, ...(r.table ? { table: r.table } : {}), ...(Number.isInteger(r.seed) ? { seed: r.seed } : {}) }));
      const settings = { angle: this.settings.angle };
      const key = JSON.stringify([rows, settings]);
      if (key === this._poiRowsKey) return;
      this._poiRowsKey = key;
      this._poiWorker.postMessage({ type: 'rows', key, rows, settings });
    }

    // ---------- importing data files ----------

    // Fill a table from the text of a .csv / .tsv / .txt file (read locally; nothing leaves the machine). With `at` ({ row, line, col })
    // the values go in from that cell, as a paste would; without it a new table is added. Returns the row, or null for an unusable file.
    importTable(text, at) {
      const body = String(text || '').replace(/^\uFEFF/, ''); // a byte order mark from Excel
      if (!/[0-9]/.test(body)) {
        this.onNotice('No numbers in that file');
        return null;
      }
      const row = at && at.row && at.row.table ? at.row : this.addTable();
      this._pasteBlock(row, at && at.row ? at.line : 0, at && at.row ? at.col : 0, body);
      const lines = row.table.cols.reduce((n, c) => Math.max(n, c.cells.filter((v) => String(v).trim()).length), 0);
      this.onNotice(`Table filled: ${lines} line${lines === 1 ? '' : 's'}, ${row.table.cols.length} columns`);
      return row;
    }

    // Read a dropped or chosen file and import it. Text files only, at most MAX_IMPORT bytes.
    async importFile(file, at) {
      if (!file) return null;
      if (!/\.(csv|tsv|txt|dat)$/i.test(file.name || '') && !/^text\//.test(file.type || '')) {
        this.onNotice('Drop a .csv, .tsv or .txt file of numbers');
        return null;
      }
      if (file.size > MAX_IMPORT) {
        this.onNotice('That file is too big for a table (over 2 MB)');
        return null;
      }
      return this.importTable(await file.text(), at);
    }

    // Drop a data file anywhere on the calculator (rows or graph): onto a table cell it fills from that cell, elsewhere it makes a new table.
    _listenForFileDrops(zone) {
      const hasFiles = (e) => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
      zone.addEventListener('dragover', (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        zone.classList.add('file-over');
      });
      zone.addEventListener('dragleave', (e) => {
        if (!zone.contains(e.relatedTarget)) zone.classList.remove('file-over');
      });
      zone.addEventListener(
        'drop',
        (e) => {
          zone.classList.remove('file-over');
          if (!hasFiles(e)) return;
          e.preventDefault();
          e.stopPropagation(); // not into the MathQuill field underneath
          const cell = e.target.closest && e.target.closest('.calc-table tbody input[data-line]:not([readonly])'); // a computed cell: a new table
          const rowEl = cell && cell.closest('.calc-row');
          const row = rowEl && this.rows.find((r) => r.id === rowEl.dataset.id && r.table);
          const at = row ? { row, line: Number(cell.dataset.line), col: Number(cell.dataset.col) } : null;
          this.importFile(e.dataTransfer.files[0], at);
        },
        true
      );
    }

    // The audio trace on or off (an app setting, graphTones; the T key on the graph toggles it too).
    setTones(on) {
      this.graph.tones = !!on;
      if (this.tonesBox) this.tonesBox.checked = !!on;
    }

    // Typeset rows on or off (a setting). Rows keep their plain text either way.
    setTypeset(on) {
      const next = !!on && !!this.MQ;
      if (this.typesetBox) this.typesetBox.checked = !!on;
      if (next === this.typeset && this.rowsEl.classList.contains('calc-typeset') === next) return;
      this.typeset = next;
      this.rowsEl.classList.toggle('calc-typeset', next);
      for (const row of this.rows) {
        if (next) this._mountMq(row);
        else this._unmountMq(row);
      }
    }

    // ---------- data ----------

    load(data) {
      this._loads = (this._loads || 0) + 1; // an Undo offered for one note must not act on the next (_undoable)
      this._stopAllPlay();
      this._limitsFor = null;
      const d = data || {};
      this.rows = (Array.isArray(d.rows) ? d.rows : [])
        .filter((r) => r && typeof r.text === 'string')
        .map((r, i) => {
          const row = { id: r.id || newId(), text: r.text, color: r.color || COLORS[i % COLORS.length], hidden: !!r.hidden };
          if (Number.isInteger(r.seed)) row.seed = r.seed; // random() / randint() numbers of this row (1.36.0)
          const limits = sliderLimits(r.slider); // a slider's own range and step (1.45.0)
          if (limits) row.slider = limits;
          if (r.table && Array.isArray(r.table.cols) && r.table.cols.length) {
            row.table = {
              cols: r.table.cols.map((c) => {
                const col = { name: String((c && c.name) || ''), cells: Array.isArray(c && c.cells) ? c.cells.map((v) => String(v ?? '')) : [] };
                if (c && typeof c.formula === 'string' && c.formula.trim()) col.formula = c.formula;
                return Object.assign(col, columnLooks(c));
              }),
            };
            row.text = InkMath.tableText(row.table);
          }
          return row;
        });
      this.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
      if (d.angle && !(d.settings && d.settings.angle)) this.settings.angle = d.angle === 'deg' ? 'deg' : 'rad';
      this.graph.setOptions(this.settings);
      this.graph.setView(d.view);
      this.graph.setSelected(null);
      this._ensureTrailing(false);
      this.renderRows();
      this.update();
      this._syncSettings();
    }

    toJSON() {
      const rows = this.rows.slice();
      while (rows.length && !rows[rows.length - 1].text.trim()) rows.pop();
      return {
        v: 2,
        settings: { ...this.settings },
        view: { ...this.graph.view },
        rows: rows.map(({ id, text, color, hidden, table, seed, slider }) => {
          const out = { id, text, color, hidden };
          if (Number.isInteger(seed)) out.seed = seed;
          if (slider) out.slider = { ...slider };
          if (table) out.table = { cols: table.cols.map((c) => ({ name: c.name, cells: trimCells(c.cells, table), ...(c.formula ? { formula: c.formula } : {}), ...columnLooks(c) })) };
          return out;
        }),
      };
    }

    isEmpty() {
      return !this.rows.some((r) => r.text.trim());
    }

    plainText() {
      return this.rows.map((r) => r.text.trim()).filter(Boolean).join(' · ');
    }

    thumbnail() {
      return this.graph.thumbnail(240);
    }

    setDark(dark, paper) {
      this.dark = dark;
      this.graph.setTheme({ ...(dark ? DARK : LIGHT), bg: paper });
      if (this.rows.length) this.update();
    }

    shown(color) {
      return this.dark && color === INK ? '#ececf1' : color;
    }

    _newRow(text) {
      const used = new Set(this.rows.filter((r) => r.text.trim()).map((r) => r.color));
      const color = COLORS.find((c) => !used.has(c)) || COLORS[this.rows.length % COLORS.length];
      return { id: newId(), text, color, hidden: false };
    }

    // Desmos-style: there's always one empty row at the bottom.
    _ensureTrailing(dom = true) {
      const last = this.rows[this.rows.length - 1];
      if (last && !last.text.trim()) return;
      const row = this._newRow('');
      this.rows.push(row);
      if (dom) {
        this.rowsEl.appendChild(this._rowEl(row));
        this._mountMq(row);
        this._renumber();
      }
    }

    insertRow(index, text, { focus = true } = {}) {
      const row = this._newRow(text);
      this.rows.splice(index, 0, row);
      this._ensureTrailing(false);
      this.renderRows();
      this.update();
      this.onChange();
      if (focus) this.focusRow(row.id);
      return row;
    }

    deleteRow(id, { focusPrev = false } = {}) {
      const i = this.rows.findIndex((r) => r.id === id);
      if (i < 0) return;
      const before = this.rows.slice();
      const [gone] = this.rows.splice(i, 1);
      this._ensureTrailing(false);
      if (this.graph.selected === id) this.graph.setSelected(null);
      this.renderRows();
      this.update();
      this.onChange();
      if (focusPrev) this.focusRow(this.rows[Math.max(0, i - 1)].id, true);
      // an empty row (Backspace on it) loses nothing; anything else can be put back from the notice
      if (gone.table || gone.text.trim()) this._undoable(gone.table ? 'Table deleted' : 'Expression deleted', before, gone.id);
    }

    // Offer Undo for a change that removed rows: `before` is the row list to go back to. Only while the same note is open and
    // nothing has been typed since (then the rows are still the ones the notice is about). (1.44.0)
    _undoable(message, before, focusId) {
      const loads = this._loads;
      const after = this.rows;
      const texts = () => JSON.stringify(this.rows.map((r) => [r.id, r.text, r.table || null]));
      const now = texts();
      this.onNotice(message, {
        action: 'Undo',
        onAction: () => {
          if (this._loads !== loads || this.rows !== after || texts() !== now) return this.onNotice('Can’t undo: the expressions changed since');
          this.rows = before;
          this._ensureTrailing(false);
          this.renderRows();
          this.update();
          this.onChange();
          if (focusId && this.els.has(focusId)) this.focusRow(focusId);
        },
      });
    }

    focusRow(id, atEnd = true) {
      const e = this.els.get(id);
      if (!e) return;
      if (e.table) {
        const cell = e.table.querySelector('tbody input');
        if (cell) cell.focus();
        return;
      }
      if (e.mq) {
        e.mq.focus();
        if (atEnd) e.mq.moveToRightEnd();
        return;
      }
      e.input.focus();
      if (atEnd) e.input.setSelectionRange(e.input.value.length, e.input.value.length);
    }

    select(rowId, { focus = false } = {}) {
      this.graph.setSelected(rowId);
      for (const [id, e] of this.els) e.el.classList.toggle('selected', id === rowId);
      if (rowId && focus) {
        const e = this.els.get(rowId);
        if (e) {
          e.el.scrollIntoView({ block: 'nearest' });
          this.focusRow(rowId);
        }
      }
    }

    clear() {
      const before = this.rows;
      this.rows = [];
      this._ensureTrailing(false);
      this.graph.setSelected(null);
      this.renderRows();
      this.update();
      this.onChange();
      if (before.some((r) => r.table || r.text.trim())) this._undoable('All expressions cleared', before);
    }

    // ---------- rows ----------

    renderRows() {
      this.els.clear();
      this.rowsEl.replaceChildren(...this.rows.map((r) => this._rowEl(r)));
      for (const r of this.rows) this._mountMq(r);
      this._renumber();
    }

    _renumber() {
      this.rows.forEach((row, i) => {
        const e = this.els.get(row.id);
        if (!e) return;
        e.num.textContent = i + 1;
        if (row.table) {
          e.table.setAttribute('aria-label', `Table ${i + 1}`);
          e.el.classList.remove('trailing');
          return;
        }
        e.input.setAttribute('aria-label', `Expression ${i + 1}`);
        const area = e.mq && e.mq.el().querySelector('textarea');
        if (area) area.setAttribute('aria-label', `Expression ${i + 1}`);
        const trailing = i === this.rows.length - 1 && !row.text.trim();
        e.el.classList.toggle('trailing', trailing);
        const hint = this.rows.length === 1 ? 'Type math: 2+2, y = x^2, a = 3, (1, 2)' : '';
        e.input.placeholder = hint;
        e.mqHost.dataset.ph = hint;
      });
    }

    _rowEl(row) {
      const num = el('span', { class: 'row-num' });
      const icon = el('button', { class: 'row-icon', tabIndex: -1 });
      icon.addEventListener('click', () => {
        if (!graphable(this.results[this.rows.indexOf(row)])) return;
        row.hidden = !row.hidden;
        this.update();
        this.onChange();
      });
      icon.addEventListener('contextmenu', (e) => {
        // Right-click cycles the curve color.
        e.preventDefault();
        row.color = COLORS[(COLORS.indexOf(row.color) + 1) % COLORS.length];
        this.update();
        this.onChange();
      });
      const extra = el('div', { class: 'row-extra' });
      const del = el('button', { class: 'row-del', title: row.table ? 'Delete table' : 'Delete expression', html: InkIcons.svg('x', 18) });
      del.setAttribute('aria-label', row.table ? 'Delete table' : 'Delete expression');
      del.addEventListener('click', () => this.deleteRow(row.id));
      if (row.table) {
        const table = el('table', { class: 'calc-table' });
        const node = el('div', { class: 'calc-row calc-row-table' }, [el('div', { class: 'row-gutter' }, [num, icon]), el('div', { class: 'row-main' }, [table, extra]), del]);
        node.dataset.id = row.id;
        node.addEventListener('focusin', () => this._focused(row));
        node.addEventListener('focusout', (e) => {
          if (!node.contains(e.relatedTarget)) this._blurred(row);
        });
        this.els.set(row.id, { el: node, num, icon, extra, table, mq: null, silent: false });
        this._renderTable(row);
        return node;
      }
      const mqHost = el('div', { class: 'row-mq is-empty' });
      const input = el('input', { class: 'row-input', value: row.text, spellcheck: false, autocomplete: 'off' });
      const node = el('div', { class: 'calc-row' }, [el('div', { class: 'row-gutter' }, [num, icon]), el('div', { class: 'row-main' }, [mqHost, input, extra]), del]);
      node.dataset.id = row.id;

      // Plain-text editing (typeset math off)
      input.addEventListener('input', () => this._textChanged(row, input.value));
      input.addEventListener('keydown', (e) => this._onKey(e, row));
      input.addEventListener('focus', () => this._focused(row));
      input.addEventListener('blur', () => this._blurred(row));
      // Typeset editing: focus moves between the editor's inner textarea and the page, so listen on the host
      mqHost.addEventListener('focusin', () => this._focused(row));
      mqHost.addEventListener('focusout', (e) => {
        if (!mqHost.contains(e.relatedTarget)) this._blurred(row);
      });
      this.els.set(row.id, { el: node, num, icon, input, extra, mqHost, mq: null, silent: false });
      return node;
    }

    _focused(row) {
      const e = this.els.get(row.id);
      if (!e) return;
      e.el.classList.add('active');
      this.select(graphable(this.results[this.rows.indexOf(row)]) ? row.id : null);
    }

    _blurred(row) {
      const e = this.els.get(row.id);
      if (!e) return;
      e.el.classList.remove('active');
      // Show any error message once the user leaves the row.
      const i = this.rows.indexOf(row);
      if (i >= 0 && this.results[i]) this._renderExtra(row, this.results[i], e);
    }

    // The text of a row changed (typed in either editor): re-evaluate.
    _textChanged(row, text) {
      const e = this.els.get(row.id);
      if (this._players && this._players.has(row.id)) this._stopPlay(row.id, false); // typing wins over playing
      row.text = text;
      if (e) {
        if (e.input.value !== text) e.input.value = text;
        e.mqHost.classList.toggle('is-empty', !text.trim());
      }
      this._ensureTrailing();
      this._renumber();
      this.update();
      this.onChange();
    }

    // Set a row's text from outside the editor (a slider, undo …) and show it in whichever editor is on.
    _pushText(row) {
      const e = this.els.get(row.id);
      if (!e || row.table) return;
      e.input.value = row.text;
      if (e.mq) this._setLatex(row, e);
    }

    _setLatex(row, e) {
      e.silent = true;
      try {
        e.mq.latex(InkMath.toLatex(row.text, this.rows.map((r) => r.text)));
      } finally {
        e.silent = false;
      }
      e.mqHost.classList.toggle('is-empty', !row.text.trim());
    }

    // Put the math editor in a row. Rows keep their plain text; the editor just edits it.
    _mountMq(row) {
      const e = this.els.get(row.id);
      if (!e || e.mq || row.table || !this.typeset || !this.MQ) return;
      const MQ = this.MQ;
      const host = document.createElement('span');
      e.mqHost.replaceChildren(host);
      const at = () => this.rows.indexOf(row);
      e.mq = MQ.MathField(host, {
        spaceBehavesLikeTab: false,
        autoSubscriptNumerals: true, // x1 becomes x₁ (the variable x_1), like Desmos
        supSubsRequireOperand: true,
        charsThatBreakOutOfSupSub: '+-=<>', // x^2+1: the + leaves the exponent
        autoCommands: AUTO_COMMANDS.join(' '), // typing int gives ∫ with boxes for its limits
        // no asin/acos/atan: typing "a sin" would join into one name, read as arcsin. Typed "asin" is a·sin; arcsin or sin^-1 for the inverse.
        autoOperatorNames: OPERATOR_NAMES.join(' '),
        handlers: {
          edit: () => {
            // Only what is typed in the focused row counts: loading and re-laying-out the editor must not rewrite stored text.
            if (e.silent || !e.el.classList.contains('active')) return;
            const text = InkMath.fromLatex(e.mq.latex());
            if (text !== row.text) this._textChanged(row, text);
          },
          enter: () => {
            const i = at();
            const next = this.rows[i + 1];
            if (next && !next.text.trim()) this.focusRow(next.id);
            else this.insertRow(i + 1, '');
          },
          upOutOf: () => {
            const i = at();
            if (i > 0) this.focusRow(this.rows[i - 1].id);
          },
          downOutOf: () => {
            const i = at();
            if (i < this.rows.length - 1) this.focusRow(this.rows[i + 1].id);
          },
          deleteOutOf: (dir) => {
            const i = at();
            if (dir !== MQ.L || e.mq.latex() !== '' || this.rows.length < 2 || i < 1) return;
            if (i === this.rows.length - 1) this.focusRow(this.rows[i - 1].id);
            else this.deleteRow(row.id, { focusPrev: true });
          },
        },
      });
      host.addEventListener('keydown', (ev) => guardAutoCommands(e, ev), true); // before MathQuill's own handler
      host.addEventListener('keydown', (ev) => guardDerivFraction(e, ev), true); // d/dx then 1/x is d/dx (1/x) (1.68.0)
      this._setLatex(row, e);
      e.silent = true;
      try {
        e.mq.reflow();
      } finally {
        e.silent = false;
      }
    }

    _unmountMq(row) {
      const e = this.els.get(row.id);
      if (!e || !e.mq || row.table) return;
      e.mq = null;
      e.mqHost.textContent = '';
      e.mqHost.classList.add('is-empty');
      e.input.value = row.text;
    }

    _onKey(e, row) {
      const i = this.rows.indexOf(row);
      const e2 = this.els.get(row.id);
      if (e.key === 'Enter') {
        e.preventDefault();
        const next = this.rows[i + 1];
        if (next && !next.text.trim()) this.focusRow(next.id);
        else this.insertRow(i + 1, '');
      } else if (e.key === 'Backspace' && !e2.input.value && this.rows.length > 1 && i > 0) {
        e.preventDefault();
        if (i === this.rows.length - 1) this.focusRow(this.rows[i - 1].id);
        else this.deleteRow(row.id, { focusPrev: true });
      } else if (e.key === 'ArrowUp' && i > 0) {
        e.preventDefault();
        this.focusRow(this.rows[i - 1].id);
      } else if (e.key === 'ArrowDown' && i < this.rows.length - 1) {
        e.preventDefault();
        this.focusRow(this.rows[i + 1].id);
      }
    }

    // ---------- tables ----------

    // A new table (x_k, y_k with the first k no other table uses) above the empty last row, with the caret in its first cell.
    // `sample` ({ x, y } cell texts) fills it, for the help panel's regression examples.
    addTable(sample) {
      const used = new Set();
      for (const r of this.rows) if (r.table) for (const c of r.table.cols) used.add(c.name);
      let k = 1;
      while (used.has(`x_${k}`) || used.has(`y_${k}`)) k++;
      const row = this._newRow('');
      row.table = { cols: [{ name: `x_${k}`, cells: sample ? sample.x.slice() : [] }, { name: `y_${k}`, cells: sample ? sample.y.slice() : [] }] };
      row.text = InkMath.tableText(row.table);
      const at = this.rows.length && !this.rows[this.rows.length - 1].text.trim() ? this.rows.length - 1 : this.rows.length;
      this.rows.splice(at, 0, row);
      this._ensureTrailing(false);
      this.renderRows();
      this.update();
      this.onChange();
      this.focusRow(row.id);
      return row;
    }

    // The colour of a table's y column: its own, else the row's for the first one and the next colours after it for the others.
    _columnColor(row, k) {
      const c = row.table.cols[k];
      if (c && c.color) return c.color;
      return k <= 1 ? row.color : COLORS[(Math.max(0, COLORS.indexOf(row.color)) + k - 1) % COLORS.length];
    }

    // One series per y column for the graph: (x, y) in table order (blank cells stay NaN, so a line breaks there).
    _tableSeries(row, res) {
      const xs = res.columns[0] && Array.isArray(res.columns[0].values) ? res.columns[0].values : [];
      const cols = row.table.cols;
      return res.columns.slice(1).map((c, j) => {
        const k = j + 1;
        const ys = Array.isArray(c.values) ? c.values : [];
        const n = Math.min(xs.length, ys.length);
        const col = cols[k] || {};
        return {
          col: k,
          points: Array.from({ length: n }, (_, i) => [xs[i], ys[i]]),
          color: this.shown(this._columnColor(row, k)),
          style: col.style || 'points',
          drag: !!col.drag && !col.formula,
          dragX: !(cols[0] && cols[0].formula),
          label: headerText(col),
        };
      });
    }

    // 🎲 on a row with random() / randint(): a new seed, so new numbers (the same text keeps its numbers while you type).
    _rerollEl(row) {
      const b = el('button', { class: 'row-reroll', title: 'New random numbers', html: InkIcons.svg('dice', 16) });
      b.setAttribute('aria-label', 'New random numbers for this row');
      b.addEventListener('click', () => {
        let seed;
        do seed = Math.floor(Math.random() * 2 ** 31);
        while (seed === row.seed);
        row.seed = seed;
        this.update();
        this.onChange();
        const again = this.els.get(row.id) && this.els.get(row.id).extra.querySelector('.row-reroll');
        if (again) again.focus(); // the row's extra was rebuilt: keep focus on the button for another roll
      });
      return b;
    }

    // How the graph's keyboard trace names a row: its text with subscripts (y₁), or "table x₁, y₁"; "row 3" when it has no text.
    // Braces are read as words (speakBraces): "y = (−x if x < 0, x² otherwise)", "y = x² when 0 < x < 2".
    _speakLabel(row, i) {
      const text = (row.table ? `table ${row.table.cols.map(headerText).join(', ')}` : speakBraces(showFormula(row.text || ''))).replace(/\s+/g, ' ').trim();
      const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
      const said = text
        .replace(/\btheta\b/g, 'θ')
        .replace(/\bpi\b/g, 'π')
        .replace(/\^(\d)(?!\d)/g, (_, d) => SUP[d])
        .replace(/\^/g, ' to the power ')
        .replace(/\*/g, ' times ')
        .replace(/<=/g, '≤')
        .replace(/>=/g, '≥')
        .replace(/!=/g, '≠')
        .replace(/-/g, '−') // a minus sign is read as "minus", a hyphen often as "dash"
        .replace(/\s+/g, ' ');
      return said || `row ${i + 1}`;
    }

    // Which sliders a point row moves (1.46.0; expressions 1.50.0): { x: slider row id | null, y: …, direct: [bool, bool] }, or null.
    // A coordinate that is just a slider's variable moves that slider directly. Any other coordinate moves the one slider it depends
    // on (`deps`, from `_pointDeps`) and is solved for while dragging. (a, a^2): x moves a, y rides along; (a + b, b): y moves b and
    // x moves a; (a + b, a − b): nothing (both coordinates need both sliders).
    _pointDragTargets(row, sliders, deps, res) {
      const parts = dragParts(row, res);
      if (!parts) return null;
      const direct = parts.map((p) => sliders.get(plainName(p)) || null);
      const found = deps && deps.get(row.id);
      const cand = [0, 1].map((k) => (direct[k] ? [direct[k].id] : found ? found[k] : []));
      let ax = cand[0].length === 1 ? cand[0][0] : null;
      let ay = cand[1].length === 1 ? cand[1][0] : null;
      if (ay && ay === ax) ay = null;
      if (!ax && ay && cand[0].length === 2 && cand[0].includes(ay)) ax = cand[0].find((id) => id !== ay);
      if (!ay && ax && cand[1].length === 2 && cand[1].includes(ax)) ay = cand[1].find((id) => id !== ax);
      if (!ax && !ay) return null;
      return { x: ax, y: ay, direct: [!!direct[0] && direct[0].id === ax, !!direct[1] && direct[1].id === ay] };
    }

    // For each point row with a coordinate that is more than a slider's variable or a number: the sliders each coordinate depends
    // on, Map row id → [[slider ids for x], [… for y]]. Each slider is nudged once and the sheet evaluated again (`_probe`, about
    // 0.2 ms on a typical sheet). Cached until a row other than a slider's value changes, so a playing slider doesn't redo it.
    _pointDeps(sliders) {
      if (!sliders.size) return null;
      const points = [];
      let need = false;
      this.rows.forEach((row, i) => {
        if (!dotOf(this.results[i])) return;
        points.push(i);
        const parts = dragParts(row, this.results[i]);
        if (parts && parts.some((p) => !sliders.has(plainName(p)) && /[^\d\s.,+\-−]/.test(p))) need = true;
      });
      if (!need) return null;
      const key = `${this.settings.angle}\n${this.rows.map((row, i) => `${row.id}:${this.results[i].kind === 'slider' ? `${this.results[i].name}=#` : row.text}`).join('\n')}`;
      if (this._depsKey === key) return this._deps;
      const deps = new Map(points.map((i) => [this.rows[i].id, [[], []]]));
      const same = (p, q) => p === q || (Number.isNaN(p) && Number.isNaN(q)) || Math.abs(p - q) <= 1e-12 * (1 + Math.abs(p));
      for (const s of [...sliders.values()].slice(0, MAX_PROBED_SLIDERS)) {
        const v = this.results[this.rows.indexOf(s)].value;
        const probe = this._probe(new Map([[s.id, v + 1.37e-3 * Math.max(1, Math.abs(v))]]));
        for (const i of points) {
          const a = dotOf(this.results[i]);
          const b = dotOf(probe[i]) || [NaN, NaN];
          for (const k of [0, 1]) if (!same(a[k], b[k])) deps.get(this.rows[i].id)[k].push(s.id);
        }
      }
      this._depsKey = key;
      this._deps = deps;
      return deps;
    }

    // The sheet evaluated with some sliders at other values (Map slider row id → number); nothing on screen changes.
    _probe(values) {
      const rows = this.rows.map((r, i) => (values.has(r.id) ? { ...r, text: `${this.results[i].name} = ${values.get(r.id)}` } : r));
      return InkMath.evaluate(rows, { angle: this.settings.angle });
    }

    // Solve "coordinate k of point row i = target" for one slider, other sliders as in `fixed` (Map id → value) else as they are.
    // Secant steps from the slider's value (so (c^2, …) dragged right from c = 1 finds c = 2, not −2). Returns the closest value it
    // reached and the slope there ({ value, slope }), or null when the coordinate isn't a number at the start. (1.50.0)
    _solveCoord(i, k, sliderId, target, fixed) {
      const si = this.rows.findIndex((r) => r.id === sliderId);
      const at = (s) => {
        const values = new Map(fixed);
        values.set(sliderId, s);
        const r = dotOf(this._probe(values)[i]);
        return r ? r[k] : NaN;
      };
      let s0 = fixed.has(sliderId) ? fixed.get(sliderId) : this.results[si].value;
      let f0 = at(s0);
      if (!Number.isFinite(f0)) return null;
      let s1 = s0 + 1e-3 * Math.max(1, Math.abs(s0));
      let f1 = at(s1);
      let slope = (f1 - f0) / (s1 - s0);
      let best = Math.abs(f1 - target) < Math.abs(f0 - target) ? { s: s1, f: f1 } : { s: s0, f: f0 };
      const tol = 1e-10 * (1 + Math.abs(target));
      for (let n = 0; n < 24 && Math.abs(best.f - target) > tol; n++) {
        if (!Number.isFinite(slope) || slope === 0) break;
        const s2 = s1 + (target - f1) / slope;
        if (!Number.isFinite(s2) || s2 === s1) break;
        const f2 = at(s2);
        if (!Number.isFinite(f2)) break;
        if (Math.abs(f2 - target) < Math.abs(best.f - target)) best = { s: s2, f: f2 };
        slope = (f2 - f1) / (s2 - s1);
        s0 = s1;
        f0 = f1;
        s1 = s2;
        f1 = f2;
      }
      return { value: best.s, slope };
    }

    // A point dragged on the graph moves its sliders. A coordinate that is the variable itself: the value at the pointer, on the
    // slider's own step if it has one (from its low end), else rounded to the graph's grid step. Any other coordinate: the slider
    // value that puts it at the pointer (`_solveCoord`), on the slider's own step, else on a round step worth about one grid step
    // of the coordinate. Limits don't stop it (the slider widens to show it).
    _dragSliders(rowId, x, y, stepX, stepY, exact = false) {
      const t = this._pointDrags && this._pointDrags.get(rowId);
      const i = this.rows.findIndex((r) => r.id === rowId);
      if (!t || i < 0) return;
      const sliderOf = (id) => {
        const s = id && this.rows.find((r) => r.id === id);
        const res = s && this.results[this.rows.indexOf(s)];
        return res && res.kind === 'slider' ? { s, res } : null;
      };
      const onStep = (s, v, step) => {
        const own = s.slider || {};
        const base = Number.isFinite(own.min) ? own.min : 0;
        if (exact) return parseFloat(v.toPrecision(12));
        if (own.step > 0) return parseFloat((base + Math.round((v - base) / own.step) * own.step).toPrecision(12));
        return step > 0 ? Number(stepText(v, step)) : parseFloat(v.toPrecision(10));
      };
      const values = new Map();
      const axes = [
        [t.x, x, stepX, 0],
        [t.y, y, stepY, 1],
      ];
      for (const [id, target, step, k] of axes) {
        const o = t.direct[k] && sliderOf(id);
        if (o && Number.isFinite(target)) values.set(id, onStep(o.s, target, step));
      }
      const solve = axes.filter(([id, target, , k]) => id && !t.direct[k] && Number.isFinite(target));
      // two coordinates solved for: each can move the other ((a + b, a) moves a by y, then b by x), so go round a few times
      for (let pass = 0; pass < (solve.length > 1 ? 3 : 1); pass++) {
        for (const [id, target, step, k] of solve) {
          const o = sliderOf(id);
          const r = o && this._solveCoord(i, k, id, target, values);
          if (r) values.set(id, onStep(o.s, r.value, niceStep(step / Math.abs(r.slope))));
        }
      }
      for (const [id, v] of values) {
        const o = sliderOf(id);
        if (!o || !Number.isFinite(v)) continue;
        if (this._players.has(id)) this._stopPlay(id, false);
        o.s.text = `${o.res.name} = ${v}`;
        this._pushText(o.s);
      }
      this.update();
    }

    // A table point dragged on the graph: write its cells (rounded to the graph's grid step) and redraw. Saved when the drag ends.
    // A point moved from the keyboard (1.48.0): each of its sliders goes one step (its own, else the graph's) in the arrow's direction.
    // For a coordinate that is an expression (1.50.0) the slider goes the way that moves the point with the arrow, by its own step
    // else a round step worth about one keyboard step of the coordinate. false when the arrow's direction has no slider.
    _nudgeSliders({ rowId, dx, dy, stepX, stepY }) {
      const t = this._pointDrags && this._pointDrags.get(rowId);
      const i = this.rows.findIndex((r) => r.id === rowId);
      if (!t || i < 0) return false;
      const move = (sliderId, d, step, k) => {
        if (!sliderId || !d) return false;
        const s = this.rows.find((r) => r.id === sliderId);
        const res = s && this.results[this.rows.indexOf(s)];
        if (!res || res.kind !== 'slider') return false;
        const own = s.slider || {};
        let st = own.step > 0 ? own.step : step;
        let dir = d;
        if (!t.direct[k]) {
          const h = 1e-3 * Math.max(1, Math.abs(res.value));
          const p = dotOf(this._probe(new Map([[s.id, res.value + h]]))[i]);
          const slope = p ? (p[k] - dotOf(this.results[i])[k]) / h : NaN;
          if (!Number.isFinite(slope) || slope === 0) return false;
          dir = d * Math.sign(slope);
          if (!(own.step > 0)) st = niceStep(step / Math.abs(slope));
        }
        if (this._players.has(s.id)) this._stopPlay(s.id, false);
        const base = own.step > 0 && Number.isFinite(own.min) ? own.min : 0;
        const value = parseFloat((base + (Math.round((res.value - base) / st) + dir) * st).toPrecision(12));
        s.text = `${res.name} = ${value}`;
        this._pushText(s);
        return true;
      };
      const moved = move(t.x, dx, stepX, 0) | move(t.y, dy, stepY, 1);
      if (moved) this.update();
      return !!moved;
    }

    _dragPoint({ rowId, col, line, x, y, stepX, stepY, point, exact }) {
      if (point) return this._dragSliders(rowId, x, y, stepX, stepY, exact);
      const row = this.rows.find((r) => r.id === rowId);
      if (!row || !row.table) return;
      const set = (k, v, step) => {
        const c = row.table.cols[k];
        if (!c || c.formula || !Number.isFinite(v)) return;
        while (c.cells.length <= line) c.cells.push('');
        c.cells[line] = stepText(v, step);
        const e = this.els.get(row.id);
        const input = e && e.table && e.table.querySelector(`input.tbl-cell[data-line="${line}"][data-col="${k}"]`);
        if (input) input.value = c.cells[line];
      };
      set(col, y, stepY);
      if (x !== null) set(0, x, stepX);
      row.text = InkMath.tableText(row.table);
      this.update();
    }

    // The colour dot in a y column's header opens this: colour swatches, points / line / both, and "drag points".
    _columnMenu(row, k, anchor) {
      document.querySelectorAll('.tbl-pop').forEach((p) => p.remove());
      const c = row.table.cols[k];
      const pop = el('div', { class: 'tbl-pop', role: 'dialog' });
      pop.setAttribute('aria-label', `Column ${headerText(c) || k + 1}: colour and style`);
      const close = () => {
        pop.remove();
        document.removeEventListener('pointerdown', outside, true);
        anchor.focus();
      };
      const outside = (ev) => {
        if (!pop.contains(ev.target) && ev.target !== anchor) close();
      };
      const changed = () => {
        this._renderTable(row);
        this._tableChanged(row);
        const dot = this.els.get(row.id).table.querySelector(`.tbl-dot[data-col="${k}"]`);
        if (dot) anchor = dot;
      };
      const swatches = el(
        'div',
        { class: 'tbl-swatches' },
        COLORS.map((color) => {
          const b = el('button', { class: 'tbl-swatch', title: 'Colour' });
          b.style.background = this.shown(color);
          b.setAttribute('aria-label', `Colour ${COLORS.indexOf(color) + 1}`);
          b.setAttribute('aria-pressed', String(this._columnColor(row, k) === color));
          b.addEventListener('click', () => {
            c.color = color;
            pop.querySelectorAll('.tbl-swatch').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
            changed();
          });
          return b;
        })
      );
      const styles = el(
        'div',
        { class: 'tbl-styles' },
        STYLES.map(([value, label]) => {
          const b = el('button', { class: 'tbl-style' }, label);
          b.dataset.style = value;
          b.setAttribute('aria-pressed', String((c.style || 'points') === value));
          b.addEventListener('click', () => {
            if (value === 'points') delete c.style;
            else c.style = value;
            pop.querySelectorAll('.tbl-style').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
            changed();
          });
          return b;
        })
      );
      const box = el('input', { type: 'checkbox' });
      box.checked = !!c.drag;
      box.disabled = !!c.formula;
      box.addEventListener('change', () => {
        if (box.checked) c.drag = true;
        else delete c.drag;
        changed();
      });
      const drag = el('label', { class: 'tbl-dragopt', title: c.formula ? 'A worked-out column can’t be dragged' : 'Drag this column’s points on the graph to change their numbers' }, [box, 'Drag points on the graph']);
      pop.append(swatches, styles, drag);
      pop.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          close();
        }
      });
      const e = this.els.get(row.id);
      e.el.appendChild(pop);
      const a = anchor.getBoundingClientRect();
      const r = e.el.getBoundingClientRect();
      pop.style.left = `${Math.max(4, Math.min(a.left - r.left, e.el.clientWidth - pop.offsetWidth - 8))}px`;
      pop.style.top = `${a.bottom - r.top + 4}px`;
      document.addEventListener('pointerdown', outside, true);
      pop.querySelector('.tbl-swatch[aria-pressed="true"]')?.focus();
    }

    _tableChanged(row) {
      row.text = InkMath.tableText(row.table);
      this.update();
      this.onChange();
    }

    // (Re)build a table's grid: a header of column names, the filled lines, and one blank line to type into.
    // `focus` = { line, col } puts the caret back after a rebuild (line -1 is the header).
    _renderTable(row, focus) {
      const e = this.els.get(row.id);
      if (!e) return;
      const cols = row.table.cols;
      const head = el(
        'tr',
        {},
        cols.map((c, col) => {
          const name = el('input', { class: 'tbl-name', value: headerText(c), spellcheck: false, autocomplete: 'off' });
          name.dataset.col = col;
          name.setAttribute('aria-label', `Column ${col + 1} name, or a formula like y₂ = x₁²`);
          fitHeader(name);
          name.addEventListener('input', () => {
            const h = InkMath.readTableHeader(name.value, readName);
            c.name = h.name;
            if (h.formula) c.formula = readFormula(h.formula);
            else delete c.formula;
            fitHeader(name);
            this._tableChanged(row);
          });
          name.addEventListener('keydown', (ev) => this._tableKeys(row, ev, -1, col));
          name.addEventListener('blur', () => {
            if (name.value !== headerText(c)) name.value = headerText(c); // x1 → x₁ once you leave the box
            fitHeader(name);
          });
          const cell = el('th', {}, [name]);
          if (col > 0) {
            const dot = el('button', { class: 'tbl-dot', title: 'Colour, points or line, dragging' });
            dot.dataset.col = col;
            dot.style.background = this.shown(this._columnColor(row, col));
            if (c.style === 'lines' || c.style === 'both') dot.classList.add('lined');
            dot.setAttribute('aria-label', `Column ${headerText(c) || col + 1}: colour and style`);
            dot.addEventListener('click', () => this._columnMenu(row, col, dot));
            cell.classList.add('has-dot');
            cell.insertBefore(dot, name);
          }
          if (cols.length > 1) {
            const drop = el('button', { class: 'tbl-drop', title: `Remove column ${headerText(c)}`, html: InkIcons.svg('x', 12) });
            drop.setAttribute('aria-label', `Remove column ${headerText(c) || col + 1}`);
            drop.addEventListener('click', () => {
              cols.splice(col, 1);
              this._renderTable(row, { line: -1, col: Math.max(0, col - 1) });
              this._tableChanged(row);
            });
            cell.appendChild(drop);
          }
          return cell;
        })
      );
      const addCol = el('button', { class: 'tbl-add', title: 'Add a column', html: InkIcons.svg('plus', 14) });
      addCol.setAttribute('aria-label', 'Add a column');
      addCol.addEventListener('click', () => {
        cols.push({ name: this._freeColumnName(), cells: [] });
        this._renderTable(row, { line: 0, col: cols.length - 1 });
        this._tableChanged(row);
      });
      // Fit the graph's view to the data (every table and point list), under the + (1.89.0; was a button on the graph)
      const fit = el('button', { class: 'tbl-add tbl-fit', title: 'Fit the graph to the data', html: InkIcons.svg('maximize', 14) });
      fit.setAttribute('aria-label', 'Fit the graph to the data');
      fit.addEventListener('click', () => this.graph.fitPoints());
      head.appendChild(el('th', { class: 'tbl-add-cell' }, [el('div', { class: 'tbl-side' }, [addCol, fit])]));
      e.table.replaceChildren(el('thead', {}, [head]));
      this._renderTableBody(row, focus && focus.line >= 0 ? focus : null);
      if (focus && focus.line < 0) {
        const target = e.table.querySelector(`thead input[data-col="${focus.col}"]`);
        if (target) target.focus();
      }
    }

    // Lines to show: the filled lines of the typed columns and one blank line to type into, or as many as a formula column has.
    _tableLines(row) {
      const res = this.results && this.results[this.rows.indexOf(row)];
      const typed = row.table.cols.filter((c) => !c.formula);
      let n = 0;
      for (const c of typed) n = Math.max(n, c.cells.reduce((m, v, k) => (String(v).trim() ? k + 1 : m), 0));
      const worked = res && res.columns ? Math.max(0, ...res.columns.filter((c) => c.formula && Array.isArray(c.values)).map((c) => c.values.length)) : 0;
      return Math.max(1, n + (typed.length ? 1 : 0), Math.min(worked, 5000));
    }

    _tableSig(row) {
      return `${this._tableLines(row)}|${row.table.cols.map((c) => (c.formula ? 'f' : 'd')).join('')}`;
    }

    _tableMove(row, line, col) {
      const e = this.els.get(row.id);
      const target = line < 0 ? e.table.querySelector(`thead input[data-col="${col}"]`) : e.table.querySelector(`tbody input[data-line="${line}"][data-col="${col}"]`);
      if (target) {
        target.focus();
        target.select();
      }
      return !!target;
    }

    _tableKeys(row, ev, line, col) {
      if (ev.key === 'Enter' || (ev.key === 'ArrowDown' && !ev.shiftKey)) {
        ev.preventDefault();
        this._tableMove(row, line + 1, col);
      } else if (ev.key === 'ArrowUp' && !ev.shiftKey) {
        ev.preventDefault();
        this._tableMove(row, line - 1, col);
      }
    }

    // (Re)build the lines of a table. Cells of a formula column are read-only and show the worked-out values. The caret stays in the cell
    // it was in (or goes to `focus`).
    _renderTableBody(row, focus) {
      const e = this.els.get(row.id);
      if (!e || !e.table) return;
      const cols = row.table.cols;
      const lines = this._tableLines(row);
      const active = document.activeElement;
      if (!focus && active && e.table.contains(active) && active.classList.contains('tbl-cell')) {
        focus = { line: Number(active.dataset.line), col: Number(active.dataset.col), pos: active.selectionStart };
      }
      const body = [];
      for (let line = 0; line < lines; line++) {
        body.push(
          el(
            'tr',
            {},
            cols.map((c, col) => {
              const label = headerText(c) || `Column ${col + 1}`;
              if (c.formula) {
                const out = el('input', { class: 'tbl-cell computed', readOnly: true, tabIndex: -1, spellcheck: false, autocomplete: 'off' });
                out.dataset.line = line;
                out.dataset.col = col;
                out.setAttribute('aria-label', `${label}, line ${line + 1} (worked out)`);
                out.addEventListener('keydown', (ev) => this._tableKeys(row, ev, line, col));
                return el('td', {}, [out]);
              }
              const input = el('input', { class: 'tbl-cell', value: c.cells[line] ?? '', spellcheck: false, autocomplete: 'off', inputMode: 'decimal' });
              input.dataset.line = line;
              input.dataset.col = col;
              input.setAttribute('aria-label', `${label}, line ${line + 1}`);
              input.addEventListener('input', () => {
                while (c.cells.length <= line) c.cells.push('');
                c.cells[line] = input.value;
                this._tableChanged(row); // typing in the blank last line adds the next blank line (update → _fillComputed)
              });
              input.addEventListener('keydown', (ev) => this._tableKeys(row, ev, line, col));
              input.addEventListener('paste', (ev) => {
                const text = ev.clipboardData ? ev.clipboardData.getData('text/plain') : '';
                if (!/[\t\n\r]/.test(text.trim())) return; // one value: an ordinary paste into this cell
                ev.preventDefault();
                this._pasteBlock(row, line, col, text);
              });
              return el('td', {}, [input]);
            })
          )
        );
      }
      const tbody = el('tbody', {}, body);
      const old = e.table.querySelector('tbody');
      if (old) old.replaceWith(tbody);
      else e.table.appendChild(tbody);
      e.tableSig = this._tableSig(row);
      this._writeComputed(row);
      if (focus) {
        const target = e.table.querySelector(`tbody input[data-line="${focus.line}"][data-col="${focus.col}"]`);
        if (target) {
          target.focus();
          const at = focus.caretEnd ? target.value.length : focus.pos;
          if (at != null && !target.readOnly) target.setSelectionRange(at, at);
        }
      }
      this._markTableError(row);
    }

    // Write a formula column's values into its read-only cells (6 significant figures; blank where undefined or on an error).
    _writeComputed(row) {
      const e = this.els.get(row.id);
      const res = this.results && this.results[this.rows.indexOf(row)];
      row.table.cols.forEach((c, col) => {
        if (!c.formula) return;
        const vals = res && res.columns && res.columns[col] && Array.isArray(res.columns[col].values) ? res.columns[col].values : [];
        for (const out of e.table.querySelectorAll(`tbody input[data-col="${col}"]`)) {
          const v = vals[Number(out.dataset.line)];
          out.value = typeof v === 'number' && !Number.isNaN(v) ? InkMath.format(v, 6) : '';
        }
      });
    }

    // After an evaluation: rebuild the lines if their number or the formula columns changed, else just refresh the worked-out values.
    _fillComputed(row) {
      const e = this.els.get(row.id);
      if (!e || !e.table) return;
      if (e.tableSig !== this._tableSig(row)) this._renderTableBody(row);
      else this._writeComputed(row);
    }

    hasTables() {
      return this.rows.some((r) => r.table);
    }

    // Each table as CSV (1.47.0): { name, csv }. Header line: the column names as typed (x1, y2 = x1^2); then one line per
    // table line: typed cells as typed, worked-out columns at full precision (blank where there is no number). Fields with a
    // comma, quote or line break are quoted; lines end in CRLF (RFC 4180). name: the column names joined with "-".
    tablesCSV() {
      const plain = (t) => t.replace(/\b([A-Za-z])_(\d+)\b/g, '$1$2');
      const q = (t) => (/[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);
      const out = [];
      this.rows.forEach((row, i) => {
        if (!row.table) return;
        const cols = row.table.cols;
        const res = this.results[i];
        const vals = cols.map((c, k) => (c.formula && res && res.columns && res.columns[k] && Array.isArray(res.columns[k].values) ? res.columns[k].values : []));
        let n = 0;
        cols.forEach((c, k) => {
          if (c.formula) return;
          c.cells.forEach((v, l) => String(v).trim() && (n = Math.max(n, l + 1)));
        });
        if (cols.every((c) => c.formula)) n = Math.max(0, ...vals.map((v) => v.length));
        const head = cols.map((c) => q(c.formula ? (c.name ? `${plain(c.name)} = ${plain(c.formula)}` : plain(c.formula)) : plain(c.name)));
        const lines = [head.join(',')];
        for (let l = 0; l < n; l++) {
          lines.push(
            cols
              .map((c, k) => {
                if (!c.formula) return q(String(c.cells[l] ?? '').trim());
                const v = vals[k][l];
                return typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
              })
              .join(',')
          );
        }
        out.push({ name: cols.map((c) => plain(c.name)).filter(Boolean).join('-') || 'table', csv: `${lines.join('\r\n')}\r\n` });
      });
      return out;
    }

    // y_k with the smallest k no table column uses yet (also counting columns about to be added to `extra`).
    _freeColumnName(extra = []) {
      const used = new Set(extra.map((c) => c.name));
      for (const r of this.rows) if (r.table) for (const c of r.table.cols) used.add(c.name);
      let k = 1;
      while (used.has(`y_${k}`)) k++;
      return `y_${k}`;
    }

    // Paste a block copied from a spreadsheet or a text file into a table, from the cell at (line, col): values split by tabs
    // (spreadsheets), else ; or , or spaces. Adds lines and columns as needed. A first line of words over numbers (a header) is skipped
    // when pasting at the top. With tabs or ; as separators, 1,5 is 1.5 (a decimal comma).
    _pasteBlock(row, line, col, text) {
      const lines = text.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '').split('\n').slice(0, 5000);
      const sep = /\t/.test(text) ? '\t' : /;/.test(text) ? ';' : /,/.test(text) ? ',' : /\s+/;
      let grid = lines.map((l) => (sep instanceof RegExp ? l.trim().split(sep) : l.split(sep)).map((c) => c.trim()));
      if (sep !== ',') grid = grid.map((r) => r.map((c) => (/^[-+]?\d+,\d+$/.test(c) ? c.replace(',', '.') : c)));
      const numeric = (c) => c === '' || Number.isFinite(Number(c));
      if (line === 0 && grid.length > 1 && grid[0].some((c) => c && !numeric(c)) && grid.slice(1).every((r) => r.every(numeric))) grid.shift();
      if (!grid.length) return;
      const cols = row.table.cols;
      const width = Math.max(...grid.map((r) => r.length));
      while (cols.length < col + width) cols.push({ name: this._freeColumnName(cols), cells: [] });
      grid.forEach((r, i) =>
        r.forEach((v, j) => {
          const c = cols[col + j];
          while (c.cells.length <= line + i) c.cells.push('');
          c.cells[line + i] = v;
        })
      );
      this._renderTable(row, { line: line + grid.length - 1, col: col + width - 1, caretEnd: true });
      this._tableChanged(row);
    }

    // Outline the cell or column a table's error is about.
    _markTableError(row) {
      const e = this.els.get(row.id);
      const res = this.results[this.rows.indexOf(row)];
      if (!e || !e.table) return;
      for (const i of e.table.querySelectorAll('.bad')) i.classList.remove('bad');
      if (!res || res.kind !== 'error') return;
      if (res.cell !== undefined) {
        const c = e.table.querySelector(`tbody input[data-line="${res.cell}"][data-col="${res.column}"]`);
        if (c) c.classList.add('bad');
      } else if (res.column !== undefined) {
        const h = e.table.querySelector(`thead input[data-col="${res.column}"]`);
        if (h) h.classList.add('bad');
      }
    }

    // Re-evaluate everything and refresh results, icons and the graph.
    update({ skip } = {}) {
      this.results = InkMath.evaluate(this.rows, { angle: this.settings.angle });
      const items = [];
      // a point whose coordinate is a slider's variable, (a, b) or (a, a^2), can be dragged on the graph (1.46.0), and one whose
      // coordinates are expressions of sliders, (2a + 1, b), by solving for the slider (1.50.0)
      const sliders = new Map();
      this.results.forEach((r, i) => r.kind === 'slider' && sliders.set(r.name, this.rows[i]));
      const deps = this._pointDeps(sliders);
      this._pointDrags = new Map();
      this.rows.forEach((row, i) => {
        const res = this.results[i];
        const e = this.els.get(row.id);
        if (e && row !== skip) this._renderExtra(row, res, e);
        if (e && row.table) {
          this._fillComputed(row);
          this._markTableError(row);
        }
        if (graphable(res) && !row.hidden) {
          const shape = res.bars
            ? { kind: 'riemann', sum: res.bars.kind, parts: res.bars.parts } // a Riemann sum's parts (1.82.0)
            : Array.isArray(res.path)
              ? { kind: 'points', points: res.path, euler: true }
              : !complexPoint(res)
                ? res
                : Array.isArray(res.value)
                  ? { kind: 'points', points: res.value.map(planePoint), complex: true }
                  : { kind: 'point', point: planePoint(res.value), complex: true };
          const item = { ...shape, color: this.shown(row.color), rowId: row.id, label: this._speakLabel(row, i) };
          if (shape.euler) item.series = [{ points: res.path, color: item.color, style: res.path.length <= 41 ? 'both' : 'lines' }];
          if (row.table && res.kind === 'points' && Array.isArray(res.columns)) item.series = this._tableSeries(row, res);
          if (res.kind === 'point' || oneComplex(res)) {
            const drag = this._pointDragTargets(row, sliders, deps, res);
            if (drag) {
              item.drag = drag;
              this._pointDrags.set(row.id, drag);
            }
          }
          items.push(item);
          if (res.kind === 'graph' && res.ivp) {
            // where a solution starts: its own dot, dragged like a point's when a or b is a slider (1.81.0)
            const dot = { kind: 'point', point: res.ivp, color: item.color, rowId: row.id, label: `${item.label}, start` };
            const drag = this._pointDragTargets(row, sliders, deps, res);
            if (drag) {
              dot.drag = drag;
              this._pointDrags.set(row.id, drag);
            }
            items.push(dot);
          }
        }
      });
      this._postRows();
      this.graph.setItems(items);
      // a scatter plot, histogram or box plot that starts entirely off screen (data like (L, M) with big numbers): bring it into view once
      // (not a solve(…) row's dots: they sit on curves already in view, or far off where following them would lose the curves)
      const data = items.filter((i) => (i.kind === 'points' && !i.system && !i.euler) || i.kind === 'histogram' || i.kind === 'boxplot' || i.kind === 'riemann');
      const key = data.map((i) => `${i.rowId}:${i.kind}:${this.graph.dataPoints([i]).join(';')}:${i.points ? i.points.length : ''}`).join('|');
      if (key && key !== this._pointsKey) this.graph.revealPoints(data);
      this._pointsKey = key;
    }

    _renderExtra(row, res, { el: node, icon, extra, input }) {
      node.classList.toggle('error', res.kind === 'error');
      icon.className = 'row-icon';
      icon.style.color = this.shown(row.color);
      icon.title = '';
      icon.removeAttribute('aria-hidden');
      if (res.kind === 'error') {
        icon.classList.add('warn');
        icon.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24"><path d="M12 3 2 21h20z" fill="#e8743b"/><path d="M12 10v5M12 18h.01" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>';
        icon.title = res.message;
      } else if (graphable(res)) {
        icon.classList.add('graphable');
        if (row.hidden) icon.classList.add('off');
        icon.title = row.hidden ? 'Show on graph' : 'Hide from graph (right-click: change color)';
        icon.innerHTML =
          res.kind === 'point' || res.kind === 'points' || complexPoint(res)
            ? '<svg width="14" height="14" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="#fff"/></svg>'
            : res.bars // a Riemann sum (1.82.0): bars
              ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><path d="M3 20h4v-7H3zM9 20h4V9H9zM15 20h4V5h-4z"/></svg>'
              : res.kind === 'field' // a slope field (1.80.0): little slanted segments
                ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M3 9l4-3M10 7l4 0M17 8l4 3M3 18l4-1M10 16l4-2M17 14l4-4"/></svg>'
                : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"><path d="M3 16c3 0 3.5-8 6-8s3.5 8 6 8 3.5-8 6-8"/></svg>';
      } else {
        icon.innerHTML = '';
        icon.setAttribute('aria-hidden', 'true'); // nothing to hide or show: not a control for this row
      }

      if (res.kind === 'slider') {
        // update a slider in place (keeps focus on its button or range while it plays); leave limits being edited alone
        const cur = extra.childElementCount === 1 ? extra.firstElementChild : null;
        if (this._limitsFor === row.id && cur && cur.classList.contains('row-limits')) return;
        if (this._limitsFor !== row.id && cur && cur.classList.contains('row-slider') && cur.dataset.name === res.name) {
          this._fillSlider(cur, row, res);
          return;
        }
      }
      extra.textContent = '';
      if (res.kind !== 'error' && /\brand(om|int)\s*\(/.test(row.text)) extra.appendChild(this._rerollEl(row));
      if (res.regression) extra.appendChild(this._fitEl(res.regression, row));
      if (res.kind === 'histogram' || res.kind === 'boxplot') extra.appendChild(this._statsEl(res));
      if (res.solutions) extra.appendChild(this._solveEl(res.solutions));
      if (res.system) extra.appendChild(this._systemEl(res.system));
      if (res.symbolic && res.kind !== 'error') extra.appendChild(el('div', { class: 'row-sym', title: 'The derivative, worked out', html: `<span class="eq">=</span>${InkMath.toMathML(res.symbolic)}` }));
      if (res.kind === 'value' || (res.kind === 'def' && res.value !== undefined)) {
        const matrix = InkMath.isMatrix(res.value);
        const val = matrix ? matrixEl(res.value) : el('span', { class: 'val' }, InkMath.format(res.value));
        const out = el('button', { class: 'row-result', title: 'Copy result', html: '<span class="eq">=</span>' }, val);
        out.addEventListener('click', () => {
          // a matrix as rows in brackets, ready to paste back: [[1, 2], [3, 4]]
          const text = matrix ? matrixText(res.value) : Array.isArray(res.value) ? res.value.join(', ') : String(res.value);
          navigator.clipboard.writeText(text).catch(() => {});
          out.classList.add('copied');
          setTimeout(() => out.classList.remove('copied'), 900);
        });
        extra.appendChild(out);
        // (a complex value keeps its exact form beside its polar chips, 1.83.0)
        if (!res.report || InkMath.isComplex(res.value)) {
          // a number's exact form, or (1.63.0) a list's or matrix's, item by item: [1/3, 2/3], rref with thirds
          const exact = typeof res.value === 'number' ? InkMath.exactForm(res.value) : InkMath.exactItems(res.value);
          const said = (t) => saysExact(row.text, res.kind === 'def', t);
          if (typeof exact === 'string' && !said(exact)) extra.append(' ', this._exactEl(exact));
          else if (Array.isArray(exact) && !said(`[${exact.join(', ')}]`)) extra.append(' ', this._exactEl(`[${exact.join(', ')}]`));
          else if (exact && exact.rows && !said(matrixText(exact))) extra.append(' ', this._exactMatrixEl(exact));
        }
        if (res.report) extra.appendChild(this._reportEl(res.report));
      } else if (res.kind === 'slider') {
        extra.appendChild(this._limitsFor === row.id ? this._limitsEl(row, res) : this._slider(row, res));
      } else if (res.kind === 'error') {
        if (res.missing && res.missing.length) {
          const add = (list) => {
            const idx = this.rows.indexOf(row);
            list.forEach((n, k) => this.insertRow(idx + 1 + k, `${n} = 1`, { focus: false }));
          };
          const wrap = el('div', { class: 'row-sliders' }, 'add slider:');
          for (const n of res.missing) wrap.appendChild(el('button', { class: 'chip', onclick: () => add([n]) }, n));
          if (res.missing.length > 1) wrap.appendChild(el('button', { class: 'chip primary', onclick: () => add(res.missing) }, 'all'));
          extra.appendChild(wrap);
        } else if (!node.classList.contains('active')) {
          extra.appendChild(el('div', { class: 'row-msg' }, res.message));
        }
      }
    }

    // A regression row's result: the fitted values (6 significant figures; other rows use them exactly), r², and a button
    // that adds the residuals (data − model) as a list row under it.
    _fitEl(reg, row) {
      const wrap = el('div', { class: 'row-fit', title: `Least-squares fit to ${reg.points} data point${reg.points === 1 ? '' : 's'}` });
      for (const { name, value, se } of reg.params) {
        // ± one standard error, to 2 significant figures (none for an exact fit or with no spare points)
        const pm = Number.isFinite(se) && se > 0 ? el('span', { class: 'fit-se', title: `± one standard error (${reg.points - reg.params.length} spare point${reg.points - reg.params.length === 1 ? '' : 's'})` }, ` ± ${InkMath.format(se, 2)}`) : '';
        wrap.append(el('span', { class: 'fit-item' }, [el('i', {}, showName(name)), ` = ${InkMath.format(value, 6)}`, pm]), ' ');
      }
      if (reg.of) wrap.appendChild(el('span', { class: 'fit-item fit-of', title: 'The { } after the fit picks these data points' }, `${reg.points} of ${reg.of} points`));
      if (Number.isFinite(reg.r2)) {
        // r² for a straight line, R² (the coefficient of determination) for any other model
        const simple = reg.linear && reg.params.length <= 2;
        wrap.appendChild(el('span', { class: 'fit-item fit-r2' }, [el('i', {}, simple ? 'r' : 'R'), `² = ${InkMath.format(reg.r2, 4)}`]));
      }
      if (row && InkMath.residualText(row.text)) {
        wrap.append(
          ' ',
          el('button', { class: 'chip fit-resid', title: 'Add a row with the residuals (data − model, one per data point)', onclick: () => this.addResiduals(row) }, 'residuals'),
        );
      }
      return wrap;
    }

    // The exact value after the decimal (= √3/2), typeset; a click copies it as row text (sqrt(3)/2) to paste back.
    _exactEl(text) {
      const btn = el('button', { class: 'row-result row-exact', title: `Exact value: click to copy ${text}`, html: `<span class="eq">=</span><span class="val val-exact">${exactML(text)}</span>` });
      return this._copyOnClick(btn, text);
    }

    // A matrix's exact values (1.63.0) as a second grid, each cell typeset; a click copies [[1, 0, 1/3], [0, 1, 2/3]]
    _exactMatrixEl(E) {
      const text = matrixText(E);
      const n = E.rows[0].length;
      const label = `exact values: ${E.rows.map((r, i) => `row ${i + 1}: ${r.map(exactText).join(', ')}`).join('; ')}`;
      const grid = el('span', { class: 'mat', style: `grid-template-columns: repeat(${n}, auto)`, 'aria-hidden': 'true' }, E.rows.flat().map((t) => el('span', { html: exactML(t) })));
      const btn = el('button', { class: 'row-result row-exact', title: `Exact values: click to copy ${text}`, html: '<span class="eq">=</span>' }, el('span', { class: 'val val-exact val-matrix', role: 'img', 'aria-label': label }, grid));
      return this._copyOnClick(btn, text);
    }

    _copyOnClick(btn, text) {
      btn.addEventListener('click', () => {
        navigator.clipboard.writeText(text).catch(() => {});
        btn.classList.add('copied');
        setTimeout(() => btn.classList.remove('copied'), 900);
      });
      return btn;
    }

    // Under an equation in one variable (x^2 = 2): its real solutions, each with its exact form when it has one
    // (x = 1.414213562 = √2), a stretch where it always holds, or why there is nothing to list.
    _solveEl(sol) {
      // a polynomial's come from its roots, so they are all there (1.67.0); otherwise the grid's reach
      const title = sol.poly ? `${sol.rel === '=' ? 'Every solution' : 'Where it holds'}, from the polynomial’s roots` : 'Real solutions, searched from −1,000,000 to 1,000,000';
      const wrap = el('div', { class: 'row-fit row-report row-solve', title });
      const v = () => el('i', {}, sol.v);
      const chip = (kids, cls = '') => wrap.append(el('span', { class: `fit-item${cls}` }, kids), ' ');
      if (sol.pieces) return this._solveSetEl(sol, wrap, v, chip);
      if (sol.all) chip(['true for every ', v()]);
      // where it holds on a whole stretch (floor(x) = 2): its ends, without claiming whether each end is in it
      for (const [a, b] of sol.stretches || []) chip([v(), ` from ${InkMath.format(a)} to ${InkMath.format(b)}`]);
      const exact = (r) => InkMath.exactForm(r);
      if (sol.values.length <= 3) {
        for (const r of sol.values) chip([v(), ` = ${InkMath.format(r)}`, exact(r) ? el('span', { class: 'note' }, ` = ${exactText(exact(r))}`) : '']);
      } else {
        // many (sin(x) = 0.5): one wrapping list, 6 significant figures, exact forms in brackets
        const items = sol.values.map((r) => `${InkMath.format(r, 6)}${exact(r) ? ` (${exactText(exact(r))})` : ''}`);
        chip([v(), ` = ${items.join(', ')}${sol.more ? ', …' : ''}`], ' solve-list');
      }
      // a polynomial's non-real solutions (1.65.0), one chip per conjugate pair: x = −1 ± 2i, then the exact form
      const cx = sol.complex || [];
      if (cx.length <= 3) {
        for (const z of cx) {
          const ex = complexExact(z);
          chip([v(), ` = ${complexText(z)}`, ex ? el('span', { class: 'note' }, ` = ${ex}`) : ''], ' solve-complex');
        }
      } else chip([v(), ` = ${cx.map((z) => complexText(z, 6)).join(', ')}`], ' solve-list solve-complex');
      if (sol.more) chip(`there are more; these are the ${sol.values.length} nearest 0`, ' minor');
      if (!sol.all && !sol.values.length && !(sol.stretches || []).length) chip('no real solution', ' minor');
      return wrap;
    }

    // Under solve(…) (1.69.0): one chip per solution, x = 2, y = 1, each value followed by its exact form when it has one; more
    // than 3 as one list of points at 6 figures (exact forms instead where they exist); or that there is none, or infinitely
    // many. The title says how they were found: elimination is complete, the Newton search near 0 may miss far ones.
    _systemEl(sys) {
      const title = sys.poly
        ? 'A polynomial: all its solutions, from its roots'
        : sys.linear
          ? 'A linear system, solved exactly by elimination'
          : 'Found by Newton’s method from many starting points near 0; solutions far from 0 can be missed';
      const wrap = el('div', { class: 'row-fit row-report row-solve row-system', title });
      const chip = (kids, cls = '') => wrap.append(el('span', { class: `fit-item${cls}` }, kids), ' ');
      const name = (n) => el('i', {}, showName(n));
      const exact = (r) => InkMath.exactForm(r);
      const { vars, points } = sys;
      if (sys.infinite) chip(sys.linear ? 'infinitely many solutions: the equations don’t fix every unknown' : 'infinitely many solutions: the equations meet along a whole curve', ' minor');
      else if (!points.length) {
        if (!sys.complex && !(sys.roots || []).length) chip(sys.linear ? 'no solution: the equations contradict each other' : 'no solution found near 0', ' minor');
      }
      else if (points.length <= 3) {
        for (const p of points) chip(p.flatMap((r, i) => [i ? ', ' : '', name(vars[i]), ` = ${InkMath.format(r)}`, exact(r) ? el('span', { class: 'note' }, ` = ${exactText(exact(r))}`) : '']));
      } else {
        const num = (r) => (exact(r) ? exactText(exact(r)) : InkMath.format(r, 6));
        const list = points.map((p) => (vars.length === 1 ? num(p[0]) : `(${p.map(num).join(', ')})`)).join(', ');
        const head = vars.length === 1 ? [name(vars[0])] : ['(', ...vars.flatMap((n, i) => (i ? [', ', name(n)] : [name(n)])), ')'];
        chip([...head, ` = ${list}${sys.more ? ', …' : ''}`], ' solve-list');
      }
      // a polynomial's non-real solutions (1.76.0), one chip per conjugate pair, as under a row in x
      const cx = sys.complex || [];
      if (cx.length <= 3) {
        for (const z of cx) {
          const ex = complexExact(z);
          chip([name(vars[0]), ` = ${complexText(z)}`, ex ? el('span', { class: 'note' }, ` = ${ex}`) : ''], ' solve-complex');
        }
      } else chip([name(vars[0]), ` = ${cx.map((z) => complexText(z, 6)).join(', ')}`], ' solve-list solve-complex');
      // a polynomial with complex coefficients (1.77.0): each root on its own, not in pairs
      const rs = sys.roots || [];
      if (rs.length <= 3) {
        for (const z of rs) {
          const ex = complexExact(z, true);
          chip([name(vars[0]), ` = ${complexText(z, 10, true)}`, ex ? el('span', { class: 'note' }, ` = ${ex}`) : ''], ' solve-complex');
        }
      } else chip([name(vars[0]), ` = ${rs.map((z) => complexText(z, 6, true)).join(', ')}`], ' solve-list solve-complex');
      if ((cx.length || rs.length) && !points.length) chip('no real solution', ' minor');
      if (sys.more) chip('there are more; these are the ones near 0', ' minor');
      return wrap;
    }

    // Under an inequality in one variable (x^2 < 4): where it holds, as pieces joined by "or" (−2 < x < 2; x ≤ −2 or
    // x ≥ 2), in decimals with the exact form after it in brackets when an end has one ((−√2 < x < √2)).
    _solveSetEl(sol, wrap, v, chip) {
      const { pieces } = sol;
      if (!pieces.length) {
        chip(['no real ', v(), ' makes it true'], ' minor');
        return wrap;
      }
      if (pieces.length === 1 && pieces[0].lo === -Infinity && pieces[0].hi === Infinity) {
        chip(['true for every ', v()]);
        return wrap;
      }
      const lt = (inc) => (inc ? '≤' : '<');
      const gt = (inc) => (inc ? '≥' : '>');
      const set = (num) =>
        pieces.flatMap(({ lo, hi, loIn, hiIn }, i) => {
          const or = i ? [' or '] : [];
          if (lo === hi) return [...or, v(), ` = ${num(lo)}`];
          if (lo === -Infinity) return [...or, v(), ` ${lt(hiIn)} ${num(hi)}`];
          if (hi === Infinity) return [...or, v(), ` ${gt(loIn)} ${num(lo)}`];
          return [...or, `${num(lo)} ${lt(loIn)} `, v(), ` ${lt(hiIn)} ${num(hi)}`];
        });
      const digits = pieces.length > 2 ? 6 : 10;
      const ends = pieces.flatMap((p) => [p.lo, p.hi]).filter(Number.isFinite);
      const exact = ends.some((e) => InkMath.exactForm(e));
      const kids = set((e) => InkMath.format(e, digits));
      if (exact) kids.push(el('span', { class: 'note' }, [' (', ...set((e) => (InkMath.exactForm(e) ? exactText(InkMath.exactForm(e)) : InkMath.format(e, digits))), ')']));
      chip(kids, ' solve-list');
      if (sol.more) chip(`it repeats; the ${pieces.length} pieces nearest 0`, ' minor');
      return wrap;
    }

    // What a test or interval row shows under its value: the statistic, df, p for each alternative (the one the row asks
    // for first, the other two smaller) and the sample's numbers, to 4 significant figures (the row's value has them all).
    // Symbols (t, p, x̄, χ²) are set in math italic, words (df, margin, level) and numbers (factor's 360 = 2³ · 3² · 5) upright.
    _reportEl(items) {
      const wrap = el('div', { class: 'row-fit row-report' });
      for (const { name, value, note, minor } of items) {
        const shown = typeof value === 'number' ? InkMath.format(value, 4) : value;
        const label = /^([a-z]{2,}( |$)|[\d−])/i.test(name) ? name : el('i', {}, name); // words and numbers upright
        // an item without a value is a sentence (lim: "the two sides differ, so there is no limit")
        wrap.append(el('span', { class: `fit-item${minor ? ' minor' : ''}` }, [label, value === undefined ? '' : ` = ${shown}`, note ? el('span', { class: 'note' }, ` (${note})`) : '']), ' ');
      }
      return wrap;
    }

    // What a histogram or box plot row shows under it: its numbers (5 quartile values; the bar width and count).
    _statsEl(res) {
      const item = (label, value) => el('span', { class: 'fit-item' }, [label, ` = ${typeof value === 'number' ? InkMath.format(value, 6) : value}`]);
      const wrap = el('div', { class: 'row-fit' });
      if (res.kind === 'histogram') {
        wrap.append(item('n', res.n), ' ', item('bar width', res.width), ' ', item('tallest', Math.max(...res.bins.map((b) => b[1]))));
      } else {
        const s = res.stats;
        wrap.append(item('min', s.min), ' ', item('Q₁', s.q1), ' ', item('median', s.median), ' ', item('Q₃', s.q3), ' ', item('max', s.max));
        if (res.outliers.length) wrap.append(' ', item(res.outliers.length === 1 ? 'outlier' : 'outliers', res.outliers.map((v) => InkMath.format(v, 6)).join(', ')));
      }
      return wrap;
    }

    // A row "e_k = data − (model)" under a regression row; k is the first e_k no row or table column uses.
    addResiduals(row) {
      const text = InkMath.residualText(row.text);
      if (!text) return;
      const used = new Set();
      for (const r of this.rows) {
        for (const m of (r.text || '').matchAll(/\be_\d+/g)) used.add(m[0]);
        if (r.table) for (const c of r.table.cols) used.add(c.name);
      }
      let k = 1;
      while (used.has(`e_${k}`)) k++;
      this.insertRow(this.rows.indexOf(row) + 1, `e_${k} = ${text}`);
    }

    // ---------- sliders (1.45.0: own limits and step, ▶ play) ----------

    // The range a slider shows: its own limits (row.slider; any may be missing) else ones picked from the value, always
    // widened to take in a value typed outside them. step 0 = none of its own (200 positions across the range).
    _sliderBounds(row, value) {
      const own = row.slider || {};
      const bound = niceBound(value);
      let lo = Number.isFinite(own.min) ? own.min : value < 0 || bound > 10 ? -bound : -10;
      let hi = Number.isFinite(own.max) ? own.max : bound;
      lo = Math.min(lo, value);
      hi = Math.max(hi, value);
      if (!(hi > lo)) hi = lo + (Math.abs(lo) || 1);
      return { lo, hi, step: own.step > 0 ? own.step : 0 };
    }

    // A slider position → the value written into the row: on the step grid from the low end (own step), else rounded to
    // 1/200 of the range (as before 1.45.0), kept inside the range.
    _sliderValue(v, { lo, hi, step }) {
      if (step) {
        let x = lo + Math.round((v - lo) / step) * step;
        if (x > hi + step * 1e-9) x -= step;
        return parseFloat(Math.max(lo, x).toPrecision(12));
      }
      const s = (hi - lo) / 200;
      return parseFloat(Math.min(hi, Math.max(lo, Math.round(v / s) * s)).toPrecision(6));
    }

    // Dragging or playing a slider fixes its range (saved with the row), so it doesn't move under the pointer.
    _keepRange(row, lo, hi) {
      const own = row.slider || {};
      if (Number.isFinite(own.min) && Number.isFinite(own.max)) return;
      row.slider = { ...own, min: Number.isFinite(own.min) ? own.min : lo, max: Number.isFinite(own.max) ? own.max : hi };
    }

    _slider(row, res) {
      const wrap = el('div', { class: 'row-slider' });
      const play = el('button', { class: 'sl-play', type: 'button', onclick: () => this.togglePlay(row.id) });
      const lo = el('button', { class: 'sl-bound sl-lo', type: 'button', title: 'Change the slider’s limits and step', onclick: () => this._openLimits(row, 'min') });
      const range = el('input', { type: 'range', class: 'sl-range' });
      // the high end opens the same editor; one tab stop for both is enough
      const hi = el('span', { class: 'sl-bound sl-hi', title: 'Change the slider’s limits and step', onclick: () => this._openLimits(row, 'max') });
      range.addEventListener('input', () => {
        if (this._players.has(row.id)) this._stopPlay(row.id, false); // grabbing the slider stops it
        const b = { lo: Number(range.min), hi: Number(range.max), step: row.slider && row.slider.step > 0 ? row.slider.step : 0 };
        this._keepRange(row, b.lo, b.hi);
        row.text = `${wrap.dataset.name} = ${this._sliderValue(Number(range.value), b)}`;
        this._pushText(row);
        this.update({ skip: row }); // don't touch this slider mid-drag
        this.onChange();
      });
      wrap.append(play, lo, range, hi);
      this._fillSlider(wrap, row, res);
      return wrap;
    }

    _fillSlider(wrap, row, res) {
      const p = this._players.get(row.id);
      const b = p || this._sliderBounds(row, res.value);
      const name = showName(res.name);
      wrap.dataset.name = res.name;
      const play = wrap.querySelector('.sl-play');
      const range = wrap.querySelector('.sl-range');
      play.innerHTML = p ? PAUSE_SVG : PLAY_SVG;
      play.classList.toggle('on', !!p);
      play.setAttribute('aria-label', `${p ? 'Pause' : 'Play'} ${name}`);
      const how = (row.slider && row.slider.mode) || 'bounce';
      play.title = p ? 'Pause' : how === 'loop' ? 'Play: up to the top, then again from the bottom' : how === 'once' ? 'Play once, up to the top' : 'Play: move the value back and forth';
      range.min = b.lo;
      range.max = b.hi;
      range.step = b.step || (b.hi - b.lo) / 200;
      range.value = res.value;
      range.setAttribute('aria-label', `${res.name} slider`);
      const fmt = (v) => InkMath.format(v);
      wrap.querySelector('.sl-lo').textContent = fmt(b.lo);
      wrap.querySelector('.sl-hi').textContent = fmt(b.hi);
      wrap.querySelector('.sl-lo').setAttribute('aria-label', `Limits of ${name}: ${fmt(b.lo)} to ${fmt(b.hi)}${b.step ? `, step ${fmt(b.step)}` : ''}. Change`);
    }

    // Re-show one row's slider (its play button changed).
    _refreshRow(row) {
      const i = this.rows.indexOf(row);
      const e = this.els.get(row.id);
      if (i >= 0 && e && this.results[i]) this._renderExtra(row, this.results[i], e);
    }

    // The limits editor: lowest ≤ name ≤ highest, step. Enter or Done applies, Escape cancels, leaving it applies if valid.
    _openLimits(row, which) {
      this._limitsFor = row.id;
      this._refreshRow(row);
      const e = this.els.get(row.id);
      const field = e && e.extra.querySelector(which === 'max' ? '.lim-max' : '.lim-min');
      if (field) {
        field.focus();
        field.select();
      }
    }

    _limitsEl(row, res) {
      const b = this._sliderBounds(row, res.value);
      const name = showName(res.name);
      const fmt = (v) => String(parseFloat(v.toPrecision(10)));
      const field = (cls, label, value, placeholder = '') => {
        const i = el('input', { class: `lim ${cls}`, spellcheck: false, value, placeholder, autocomplete: 'off' });
        i.setAttribute('aria-label', label);
        return i;
      };
      const min = field('lim-min', `${name}: lowest value`, fmt(b.lo));
      const max = field('lim-max', `${name}: highest value`, fmt(b.hi));
      const step = field('lim-step', `${name}: step (blank for any)`, b.step ? fmt(b.step) : '', 'any');
      const done = el('button', { class: 'chip lim-done', type: 'button' }, 'Done');
      const own = row.slider || {};
      const choice = (cls, label, options, value) => {
        const s = el('select', { class: `lim-sel ${cls}` }, options.map(([v, text]) => el('option', { value: String(v), selected: v === value }, text)));
        s.setAttribute('aria-label', label);
        return s;
      };
      const speed = choice('lim-speed', `${name}: play speed`, SPEEDS, own.speed || 1);
      const mode = choice('lim-mode', `${name}: how ▶ plays`, MODES, own.mode || 'bounce');
      const wrap = el('div', { class: 'row-limits', role: 'group' }, [
        min,
        el('span', { class: 'lim-name' }, ` ≤ ${name} ≤ `),
        max,
        el('span', { class: 'lim-step-wrap' }, [el('span', { class: 'lim-label' }, 'step'), step]),
        el('span', { class: 'lim-step-wrap' }, [el('span', { class: 'lim-label', 'aria-hidden': 'true' }, '▶'), speed, mode]),
        done,
      ]);
      wrap.setAttribute('aria-label', `Limits of ${name}`);
      const read = (i) => {
        const t = i.value.trim();
        if (!t) return null;
        const v = InkMath.quick(t) ?? Number(t);
        return Number.isFinite(v) ? v : NaN;
      };
      const finish = (focus) => {
        this._limitsFor = null;
        this._refreshRow(row);
        const e = this.els.get(row.id);
        if (focus && e) e.extra.querySelector('.sl-lo')?.focus();
      };
      const apply = (focus) => {
        const lo = read(min);
        const hi = read(max);
        const st = read(step);
        const badLo = Number.isNaN(lo);
        const badHi = Number.isNaN(hi);
        const order = lo !== null && hi !== null && !badLo && !badHi && !(hi > lo);
        const badStep = Number.isNaN(st) || (st !== null && !(st > 0));
        min.classList.toggle('bad', badLo || order);
        max.classList.toggle('bad', badHi || order);
        step.classList.toggle('bad', badStep);
        if (badLo || badHi || order || badStep) return false;
        const limits = sliderLimits({ min: lo ?? undefined, max: hi ?? undefined, step: st ?? undefined, speed: Number(speed.value), mode: mode.value });
        if (limits) row.slider = limits;
        else delete row.slider;
        // a value outside the new limits moves to the nearest end
        const i = this.rows.indexOf(row);
        const r = this.results[i];
        if (r && r.kind === 'slider') {
          let v = r.value;
          if (limits && Number.isFinite(limits.min) && v < limits.min) v = limits.min;
          if (limits && Number.isFinite(limits.max) && v > limits.max) v = limits.max;
          if (v !== r.value) {
            row.text = `${r.name} = ${v}`;
            this._pushText(row);
          }
        }
        this._limitsFor = null;
        this.update();
        this.onChange();
        finish(focus);
        return true;
      };
      wrap.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          apply(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(true);
        }
      });
      done.addEventListener('click', () => apply(true));
      wrap.addEventListener('focusout', (e) => {
        if (wrap.contains(e.relatedTarget) || this._limitsFor !== row.id) return;
        // clicked elsewhere: keep what is valid, drop what isn't; leave the focus where it went
        setTimeout(() => {
          if (this._limitsFor === row.id && !wrap.contains(document.activeElement) && !apply(false)) finish(false);
        }, 0);
      });
      return wrap;
    }

    // ▶ on a slider: the value moves from one end of the range to the other and back (PLAY_MS per crossing) until paused,
    // the slider is dragged, the row is typed in, or another note is opened. Several sliders can play at once; one
    // animation frame loop moves them all and re-evaluates once per frame. Not saved while playing; saved when it stops.
    togglePlay(rowId) {
      if (this._players.has(rowId)) this._stopPlay(rowId);
      else this._startPlay(rowId);
    }

    isPlaying(rowId) {
      return this._players.has(rowId);
    }

    _startPlay(rowId) {
      const row = this.rows.find((r) => r.id === rowId);
      const res = row && this.results[this.rows.indexOf(row)];
      if (!res || res.kind !== 'slider') return;
      const b = this._sliderBounds(row, res.value);
      this._keepRange(row, b.lo, b.hi);
      const own = row.slider || {};
      const mode = own.mode || 'bounce';
      // loop and once start again from the low end when the value is already at the top
      const restart = mode !== 'bounce' && res.value >= b.hi;
      this._players.set(row.id, { ...b, name: res.name, v: restart ? b.lo : res.value, dir: res.value >= b.hi && !restart ? -1 : 1, mode, speed: own.speed || 1 });
      this._refreshRow(row);
      this.graph.setAnimating(true);
      if (!this._playFrame) {
        this._playLast = performance.now();
        this._playFrame = requestAnimationFrame((t) => this._playTick(t));
      }
    }

    _stopPlay(rowId, save = true) {
      if (!this._players.delete(rowId)) return;
      if (!this._players.size) {
        cancelAnimationFrame(this._playFrame);
        this._playFrame = 0;
        this.graph.setAnimating(false);
      }
      const row = this.rows.find((r) => r.id === rowId);
      if (row) this._refreshRow(row);
      if (save) this.onChange();
    }

    _stopAllPlay() {
      if (!this._players) this._players = new Map();
      this._players.clear();
      if (this._playFrame) cancelAnimationFrame(this._playFrame);
      this._playFrame = 0;
      if (this.graph) this.graph.setAnimating(false);
    }

    _playTick(now) {
      this._playFrame = 0;
      const dt = Math.min(100, Math.max(0, now - this._playLast)); // a hidden tab pauses rAF: don't jump on return
      this._playLast = now;
      let changed = false;
      for (const [id, p] of this._players) {
        const row = this.rows.find((r) => r.id === id);
        const res = row && this.results[this.rows.indexOf(row)];
        if (!res || res.kind !== 'slider' || res.name !== p.name) {
          this._players.delete(id); // row deleted or no longer a slider
          continue;
        }
        if (p.wrap) {
          p.v = p.lo; // loop: the top was shown for one frame, now from the bottom again
          p.wrap = false;
        } else p.v += (p.dir * (p.hi - p.lo) * dt * p.speed) / PLAY_MS;
        if (p.v >= p.hi) {
          p.v = p.hi;
          if (p.mode === 'loop') p.wrap = true;
          else if (p.mode === 'once') p.done = true;
          else p.dir = -1;
        } else if (p.v <= p.lo) {
          p.v = p.lo;
          p.dir = 1;
        }
        const text = `${p.name} = ${this._sliderValue(p.v, p)}`;
        if (text !== row.text) {
          row.text = text;
          this._pushText(row);
          changed = true;
        }
      }
      if (changed) this.update();
      for (const [id, p] of [...this._players]) if (p.done) this._stopPlay(id); // "once" reached the top: stop and save
      if (this._players.size) this._playFrame = requestAnimationFrame((t) => this._playTick(t));
      else this.graph.setAnimating(false);
    }

    // ---------- graph controls & settings ----------

    _buildControls() {
      const ctl = el('div', { class: 'graph-ctl' });
      const btn = (name, title, icon, fn) => {
        const b = el('button', { title, html: InkIcons.svg(icon, 18), onclick: fn });
        b.dataset.graph = name;
        return b;
      };
      this.settingsBtn = btn('settings', 'Calc settings', 'wrench', () => this.toggleSettings());
      this.helpBtn = btn('help', 'What can I type? Examples to add', 'help', () => this.toggleHelp());
      // Only settings and help on the graph (1.89.0, the user's call: zoom with the scroll wheel, a pinch or + − on the focused
      // graph; double-click goes home). Default view is in the settings panel's View section; Fit to data is a button beside each
      // table, under its + (`_renderTable`).
      ctl.append(this.settingsBtn, this.helpBtn);

      const check = (key, label) => {
        const box = el('input', { type: 'checkbox', onchange: (e) => this._set({ [key]: e.target.checked }) });
        box.dataset.key = key;
        return el('label', { class: 'gs-check' }, [box, label]);
      };
      const numInput = (key) => {
        const i = el('input', { class: 'gs-num', spellcheck: false });
        i.dataset.key = key;
        const apply = () => this._applyRange();
        i.addEventListener('change', apply);
        i.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            apply();
            i.blur();
          }
        });
        return i;
      };
      const seg = (key, options) =>
        el(
          'div',
          { class: 'gs-seg' },
          options.map(([value, label]) => {
            const b = el('button', { onclick: () => this._set({ [key]: value }) }, label);
            b.dataset.value = value;
            b.dataset.key = key;
            return b;
          })
        );
      const labelInput = (key, ph) => {
        const i = el('input', { class: 'gs-text', placeholder: ph, maxLength: 24 });
        i.dataset.key = key;
        i.addEventListener('input', () => this._set({ [key]: i.value }));
        return i;
      };

      // Not a per-note setting: it is stored with the app's settings, so it has no data-key.
      this.typesetBox = el('input', { type: 'checkbox', onchange: (e) => this.onTypesetChange(e.target.checked) });
      this.typesetBox.checked = this.typeset;
      this.tonesBox = el('input', {
        type: 'checkbox',
        onchange: (e) => {
          this.graph.tones = e.target.checked;
          this.onTonesChange(e.target.checked);
        },
      });
      this.tonesBox.checked = !!this.graph.tones;
      this.panel = el('div', { class: 'graph-settings', hidden: true, role: 'dialog' }, [
        el('div', { class: 'gs-title' }, 'Calc settings'),
        el('div', { class: 'gs-sec' }, 'Math input'),
        el('label', { class: 'gs-check gs-typeset' }, [this.typesetBox, ' Typeset math, like Desmos (fractions, roots, ∫). Off for plain text.']),
        el('div', { class: 'gs-sec' }, 'Graph'),
        seg('angle', [['rad', 'Radians'], ['deg', 'Degrees']]),
        el('div', { class: 'gs-grid' }, [check('grid', 'Grid'), check('axisNumbers', 'Axis numbers'), check('minor', 'Minor gridlines'), check('xAxis', 'X-axis'), el('span'), check('yAxis', 'Y-axis')]),
        el('label', { class: 'gs-check gs-tones' }, [this.tonesBox, ' Tones while tracing with the keyboard (pitch follows y; T on the graph)']),
        el('div', { class: 'gs-sec' }, 'View'),
        el('div', { class: 'gs-range' }, [numInput('xmin'), el('span', { class: 'gs-var' }, '≤ x ≤'), numInput('xmax')]),
        el('div', { class: 'gs-range' }, [numInput('ymin'), el('span', { class: 'gs-var' }, '≤ y ≤'), numInput('ymax')]),
        el('div', { class: 'gs-row' }, [
          el('button', { class: 'chip', onclick: () => this._squareUp(), title: 'Make one unit the same size on both axes' }, 'Square grid'),
          el('button', { class: 'chip', onclick: () => this.graph.home(), title: 'Also: double-click the graph' }, 'Default view'),
        ]),
        el('div', { class: 'gs-sec' }, 'Axis labels'),
        el('div', { class: 'gs-row' }, [labelInput('xLabel', 'x-axis, e.g. “time”'), labelInput('yLabel', 'y-axis')]),
        el('div', { class: 'gs-sec' }, 'Points of interest'),
        el('p', { class: 'gs-help' }, 'Zeros, intersections, maxima/minima and y-intercepts. Click a gray dot to pin its coordinates.'),
        seg('poi', [['all', 'All curves'], ['selected', 'Selected'], ['off', 'Off']]),
      ]);
      this.helpPanel = this._buildHelp();
      this.graphEl.append(ctl, this.panel, this.helpPanel);

      document.addEventListener('pointerdown', (e) => {
        if (!this.panel.hidden && !this.panel.contains(e.target) && !this.settingsBtn.contains(e.target)) this.toggleSettings(false);
        if (!this.helpPanel.hidden && !this.helpPanel.contains(e.target) && !this.helpBtn.contains(e.target)) this.toggleHelp(false);
      });
      this.panel.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') this.toggleSettings(false);
      });
      const closeHelp = (e) => {
        if (e.key === 'Escape' && !this.helpPanel.hidden) {
          this.toggleHelp(false);
          this.helpBtn.focus();
        }
      };
      this.helpPanel.addEventListener('keydown', closeHelp);
      this.helpBtn.addEventListener('keydown', closeHelp); // focus stays on the button after a click
    }

    // The ? panel: what the calculator understands, as examples that add themselves as a row when clicked (InkMath.EXAMPLES).
    _buildHelp() {
      const panel = el('div', { class: 'graph-settings calc-help', hidden: true, role: 'dialog' }, [
        el('div', { class: 'gs-title' }, 'What can I type?'),
        el('p', { class: 'gs-help' }, 'Click an example to add it as a row. Type a number after a letter for a subscript (x1 is x₁), ^ for powers, / for fractions. For a table of values, use + Table under the rows.'),
      ]);
      panel.setAttribute('aria-label', 'Calculator examples');
      for (const [section, items] of InkMath.EXAMPLES) {
        panel.append(el('div', { class: 'gs-sec' }, section));
        for (const [text, note] of items) {
          panel.append(
            el('button', { class: 'help-ex', title: `Add “${text}” as a row`, onclick: () => this.addExample(text) }, [
              el('code', {}, text),
              el('span', {}, note),
            ])
          );
        }
      }
      panel.append(
        el('div', { class: 'gs-sec' }, 'The graph from the keyboard'),
        el('p', { class: 'gs-help' }, 'Tab to the graph. ↑ ↓ choose a curve, ← → trace along it, Page Up / Page Down jump between its points, + − zoom, 0 goes home, Shift + arrows move the view, Enter shows a point’s label (on a point you can drag, Enter picks it up: arrows move it, Enter puts it down, Esc puts it back), Esc stops. A screen reader reads each step. T plays a tone at each step (higher is further up); H plays the chosen curve from left to right.')
      );
      // the full guide (guide.html), when running as the extension
      if (globalThis.chrome && chrome.tabs && chrome.runtime && chrome.runtime.getURL)
        panel.append(el('button', { class: 'btn help-guide', type: 'button', onclick: () => chrome.tabs.create({ url: chrome.runtime.getURL('guide.html#calc') }) }, 'The full guide: everything the calculator does'));
      return panel;
    }

    // A help example as a new row. One that fits a table (y_1 ~ …) brings a table of sample data when x_1 and y_1 don't exist yet.
    addExample(text) {
      const names = new Set();
      for (const r of this.rows) if (r.table) for (const c of r.table.cols) names.add(c.name);
      if (/\bx_1\b/.test(text) && /\by_1\b/.test(text) && !names.has('x_1') && !names.has('y_1') && !this.rows.some((r) => /^\s*[xy]_1\s*=/.test(r.text))) {
        this.addTable({ x: ['1', '2', '3', '4', '5', '6'], y: ['2.1', '2.9', '4.2', '6.1', '8.8', '12.9'] });
      }
      this.insertRow(this.rows.length - 1, text);
    }

    toggleHelp(open = this.helpPanel.hidden) {
      this.helpPanel.hidden = !open;
      this.helpBtn.classList.toggle('on', open);
      if (open) this.toggleSettings(false);
    }

    toggleSettings(open = this.panel.hidden) {
      this.panel.hidden = !open;
      this.settingsBtn.classList.toggle('on', open);
      if (open) {
        this._syncSettings();
        this.toggleHelp(false);
      }
    }

    _set(patch) {
      Object.assign(this.settings, patch);
      this.graph.setOptions(this.settings);
      if ('angle' in patch) this.update();
      this._syncSettings();
      this.onChange();
    }

    _syncSettings() {
      for (const b of this.panel.querySelectorAll('.gs-seg button')) b.classList.toggle('on', this.settings[b.dataset.key] === b.dataset.value);
      for (const c of this.panel.querySelectorAll('.gs-check input[data-key]')) c.checked = !!this.settings[c.dataset.key];
      for (const t of this.panel.querySelectorAll('.gs-text')) if (document.activeElement !== t) t.value = this.settings[t.dataset.key] || '';
      this._syncRangeInputs();
    }

    _syncRangeInputs() {
      if (!this.panel || this.panel.hidden) return;
      const b = this.graph.bounds();
      for (const i of this.panel.querySelectorAll('.gs-num')) if (document.activeElement !== i) i.value = parseFloat(b[i.dataset.key].toPrecision(5));
    }

    _applyRange() {
      const vals = {};
      for (const i of this.panel.querySelectorAll('.gs-num')) {
        const v = InkMath.quick(i.value) ?? Number(i.value);
        vals[i.dataset.key] = v;
        i.classList.toggle('bad', !Number.isFinite(v));
      }
      const ok = vals.xmax > vals.xmin && vals.ymax > vals.ymin;
      for (const i of this.panel.querySelectorAll('.gs-num')) if (!ok) i.classList.add('bad');
      if (ok && this.graph.setBounds(vals)) this._syncRangeInputs();
    }

    _squareUp() {
      const v = this.graph.view;
      const s = Math.sqrt(v.sx * v.sy);
      this.graph.setView({ ...v, sx: s, sy: s });
      this._syncRangeInputs();
      this.onChange();
    }
  }

  globalThis.CalcEditor = CalcEditor;
})();
