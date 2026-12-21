// GraphView: renders a Cartesian grid with function curves, vertical lines and
// points onto a canvas. Supports drag-to-pan, wheel zoom, hover tracing and
// Desmos-style points of interest (zeros, intersections, extrema, y-intercepts).
(function () {
  'use strict';
  if (globalThis.GraphView) return;

  const FONT = '11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const DEFAULT_VIEW = { cx: 0, cy: 0, sx: 40, sy: 40 }; // world center + pixels per unit
  const DEFAULT_OPTIONS = { grid: true, minor: true, axisNumbers: true, xAxis: true, yAxis: true, xLabel: '', yLabel: '', poi: 'all' };
  const POI_RADIUS = 4.5;
  const CELL = 4; // pixels per sample cell for implicit curves and regions (lib/contour.js)
  const JUMP_PX = 4; // samples of y = f(x) further apart than this (px) are checked for a jump (_sampleCurve; 1.51.0)

  // Pick a "nice" grid step (1, 2 or 5 × 10^n) close to the target size in world units.
  function niceStep(target) {
    const p = Math.pow(10, Math.floor(Math.log10(target)));
    const m = target / p;
    const step = m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10;
    return { step: step * p, minor: step === 2 ? 4 : 5 };
  }

  // What the keyboard trace calls each kind of item, the names of points of interest, and the box plot's five numbers.
  const KBD_WORDS = { graph: 'graph', vline: 'vertical line', implicit: 'equation', param: 'curve', point: 'point', points: 'points', histogram: 'histogram', boxplot: 'box plot', riemann: 'Riemann sum' };
  const POI_WORDS = { zero: 'zero', intersection: 'intersection', max: 'maximum', min: 'minimum', 'y-intercept': 'y-intercept' };
  // A complex number drawn as its point (re, im) (1.73.0), read aloud as "a + bi".
  function complexWord([re, im]) {
    const f = (v) => InkMath.format(v, 4);
    if (!im) return f(re);
    const b = Math.abs(im) === 1 ? '' : f(Math.abs(im));
    return re ? `${f(re)} ${im < 0 ? '−' : '+'} ${b}i` : `${im < 0 ? '−' : ''}${b}i`;
  }

  const BOX_PARTS = [
    ['min', 'minimum'],
    ['q1', 'lower quartile'],
    ['median', 'median'],
    ['q3', 'upper quartile'],
    ['max', 'maximum'],
  ];

  function label(v, step) {
    if (Math.abs(v) < step / 1e6) return '0';
    if (Math.abs(v) >= 1e6 || Math.abs(v) < 1e-4) return v.toExponential(1).replace('e+', 'e').replace('-', '−');
    const decimals = Math.max(0, -Math.floor(Math.log10(step)));
    return v.toFixed(Math.min(decimals, 8)).replace('-', '−');
  }

  function safe(fn, x) {
    try {
      const y = fn(x);
      return Number.isFinite(y) ? y : NaN;
    } catch (_) {
      return NaN;
    }
  }

  // Audio trace (1.43.0): pitch follows y across the view, from TONE_LO at the bottom to TONE_HI at the top (two octaves), on an
  // exponential scale so equal steps in y sound like equal steps in pitch. null for a value that isn't a number.
  const TONE_LO = 220;
  const TONE_HI = 880;
  function toneFrequency(y, ymin, ymax) {
    if (!Number.isFinite(y) || !(ymax > ymin)) return null;
    const t = Math.max(0, Math.min(1, (y - ymin) / (ymax - ymin)));
    return TONE_LO * (TONE_HI / TONE_LO) ** t;
  }

  class GraphView {
    constructor(canvas, opts = {}) {
      this._memos = new WeakMap(); // item → Map(name → { key, value }): sampled curves, contours, regions for the current view (_memo)
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.opts = opts;
      this.view = { ...DEFAULT_VIEW };
      this.options = { ...DEFAULT_OPTIONS };
      this.items = []; // { kind: 'graph'|'vline'|'point'|'points', fn, value, point, points, color, rowId }
      this.selected = null; // rowId of the highlighted curve
      this.theme = { bg: '#fff', minor: 'rgba(0,0,0,.05)', major: 'rgba(0,0,0,.12)', axis: 'rgba(0,0,0,.6)', text: 'rgba(0,0,0,.6)', poi: '#8a8a8a' };
      this.pois = [];
      this.pinned = new Set(); // keys of POIs whose label stays open
      this.hover = null;
      this.dragging = null;
      this.pointDrag = null; // a table point being dragged: { rowId, col, line, dragX, moved }
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this._raf = 0;
      this._poiDirty = true;

      canvas.style.touchAction = 'none';
      canvas.addEventListener('pointerdown', (e) => this._down(e));
      canvas.addEventListener('pointermove', (e) => this._move(e));
      canvas.addEventListener('pointerup', (e) => this._up(e));
      canvas.addEventListener('pointercancel', (e) => this._up(e));
      canvas.addEventListener('pointerleave', () => {
        this.hover = null;
        this.requestRender();
      });
      canvas.addEventListener('wheel', (e) => this._wheel(e), { passive: false });
      canvas.addEventListener('dblclick', () => this.home());
      // keyboard and screen readers (the canvas is focusable in app.html): see _key
      this.kbd = null; // { rowId, x?, t?, y?, i?, poi?, at: [x, y] } where the keyboard trace is
      this.tones = false; // audio trace: a tone per trace step (T toggles; CalcEditor keeps it in the app settings)
      canvas.addEventListener('keydown', (e) => this._key(e));
      canvas.addEventListener('focus', () => {
        this._focused = true;
        this.announce(this._summary());
        this.requestRender();
      });
      canvas.addEventListener('blur', () => {
        this._focused = false;
        this._putDown(); // Tab away while holding a point: it stays where it was moved
        this.requestRender();
      });
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(canvas);
      this.resize();
    }

    // ---------- state ----------

    setItems(items) {
      this.items = items;
      // while a worker searches, don't leave dots of deleted or hidden rows up
      const ids = new Set(items.map((i) => i.rowId));
      this.pois = this.pois.filter((p) => p.owners.every((o) => ids.has(o)));
      this._poiDirty = true;
      this.requestRender();
    }

    // A slider is playing: draw contours on the coarser grid (as while panning) until it stops.
    setAnimating(on) {
      if (this.animating === !!on) return;
      this.animating = !!on;
      this.requestRender();
    }

    setSelected(rowId) {
      if (this.selected === rowId) return;
      this.selected = rowId;
      this.requestRender();
    }

    setTheme(theme) {
      Object.assign(this.theme, theme);
      this.requestRender();
    }

    setOptions(options) {
      this.options = { ...DEFAULT_OPTIONS, ...options };
      this.requestRender();
    }

    setView(view) {
      const v = { ...DEFAULT_VIEW, ...(view || {}) };
      if (view && Number.isFinite(view.scale) && !Number.isFinite(view.sx)) v.sx = v.sy = view.scale; // old saves
      this.view = { cx: v.cx, cy: v.cy, sx: v.sx, sy: v.sy };
      this._poiDirty = true;
      this.requestRender();
    }

    // Visible world bounds.
    bounds() {
      const [xmin, ymax] = this.toWorld(0, 0);
      const [xmax, ymin] = this.toWorld(this.width, this.height);
      return { xmin, xmax, ymin, ymax };
    }

    setBounds({ xmin, xmax, ymin, ymax }) {
      if (!(xmax > xmin) || !(ymax > ymin) || !this.width || !this.height) return false;
      this.view = { cx: (xmin + xmax) / 2, cy: (ymin + ymax) / 2, sx: this.width / (xmax - xmin), sy: this.height / (ymax - ymin) };
      this._viewChanged();
      return true;
    }

    // Zoom to fit the dots of scatter plots, but only when none of them is on screen (otherwise the view is the user's).
    // The finite data points of point and points items (tables, lists of points, single points), and the corners of histograms and box plots.
    _dataPoints(items) {
      return items
        .flatMap((i) => {
          if (i.kind === 'points') return i.points;
          if (i.kind === 'point' && i.point) return [i.point];
          if (i.kind === 'histogram' && i.bins.length) return [[i.bins[0][0], 0], [i.bins[i.bins.length - 1][0] + i.width, Math.max(...i.bins.map((b) => b[1]))]];
          if (i.kind === 'boxplot') return [[i.stats.min, i.y - i.h / 2], [i.stats.max, i.y + i.h / 2]];
          if (i.kind === 'riemann' && i.parts.length) {
            const xs = i.parts.flatMap((q) => [q[0], q[1]]);
            const hs = i.parts.flatMap((q) => [q[2], q[3]]);
            return [[Math.min(...xs), Math.min(0, ...hs)], [Math.max(...xs), Math.max(0, ...hs)]];
          }
          return [];
        })
        .filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    }

    dataPoints(items) {
      return this._dataPoints(items);
    }

    hasDataPoints() {
      return this._dataPoints(this.items).length > 0;
    }

    revealPoints(items) {
      const pts = this._dataPoints(items);
      if (!pts.length) return;
      const b = this.bounds();
      if (pts.some(([x, y]) => x >= b.xmin && x <= b.xmax && y >= b.ymin && y <= b.ymax)) return;
      this.fitPoints(items);
    }

    // Frame every data point on the graph, with a margin (each axis scaled on its own, like the settings' range fields).
    fitPoints(items = this.items) {
      const pts = this._dataPoints(items);
      if (!pts.length) return false;
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      let x0 = Math.min(...xs);
      let x1 = Math.max(...xs);
      let y0 = Math.min(...ys);
      let y1 = Math.max(...ys);
      const padX = (x1 - x0 || Math.abs(x0) || 1) * 0.15;
      const padY = (y1 - y0 || Math.abs(y0) || 1) * 0.15;
      this.setBounds({ xmin: x0 - padX, xmax: x1 + padX, ymin: y0 - padY, ymax: y1 + padY });
      return true;
    }

    home() {
      this.view = { ...DEFAULT_VIEW };
      this._viewChanged();
    }

    zoom(factor, sx = this.width / 2, sy = this.height / 2) {
      const [wx, wy] = this.toWorld(sx, sy);
      const k = Math.min(1e6 / Math.max(this.view.sx, this.view.sy), Math.max(1e-4 / Math.min(this.view.sx, this.view.sy), factor));
      const nsx = this.view.sx * k;
      const nsy = this.view.sy * k;
      // Keep the world point under the cursor fixed.
      this.view = { sx: nsx, sy: nsy, cx: wx - (sx - this.width / 2) / nsx, cy: wy + (sy - this.height / 2) / nsy };
      this._viewChanged();
    }

    toScreen(x, y) {
      return [(x - this.view.cx) * this.view.sx + this.width / 2, this.height / 2 - (y - this.view.cy) * this.view.sy];
    }

    toWorld(sx, sy) {
      return [(sx - this.width / 2) / this.view.sx + this.view.cx, (this.height / 2 - sy) / this.view.sy + this.view.cy];
    }

    resize() {
      const r = this.canvas.getBoundingClientRect();
      this.dpr = window.devicePixelRatio || 1;
      this.width = r.width;
      this.height = r.height;
      const w = Math.max(1, Math.round(r.width * this.dpr));
      const h = Math.max(1, Math.round(r.height * this.dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this._poiDirty = true;
      this.render();
    }

    requestRender() {
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => {
        this._raf = 0;
        this.render();
      });
    }

    _viewChanged() {
      this._poiDirty = true;
      this.requestRender();
      if (this.opts.onViewChange) this.opts.onViewChange(this.view);
    }

    // ---------- input ----------

    _pos(e) {
      const r = this.canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    }

    _down(e) {
      if (e.button !== 0) return;
      this.canvas.setPointerCapture(e.pointerId);
      const [sx, sy] = this._pos(e);
      const target = this._dragTargetAt(sx, sy);
      if (target) {
        // a table point that drags: move it instead of the view (the table's cells follow, see CalcEditor)
        this.pointDrag = { ...target, moved: false };
        this.canvas.style.cursor = 'grabbing';
        return;
      }
      this.dragging = { x: e.clientX, y: e.clientY, cx: this.view.cx, cy: this.view.cy, moved: false };
    }

    // Grid steps for a dragged point: the power of ten closest above one pixel (40 px per unit → 0.1).
    _dragSteps() {
      return [10 ** Math.ceil(Math.log10(1 / this.view.sx)), 10 ** Math.ceil(Math.log10(1 / this.view.sy))];
    }

    _move(e) {
      const [sx, sy] = this._pos(e);
      if (this.pointDrag) {
        const d = this.pointDrag;
        d.moved = true;
        const [x, y] = this.toWorld(sx, sy);
        const [stepX, stepY] = this._dragSteps();
        this.opts.onPointDrag({ rowId: d.rowId, col: d.col, line: d.line, point: !!d.point, x: d.dragX || d.point ? x : null, y, stepX, stepY });
        return;
      }
      if (this.dragging) {
        const d = this.dragging;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        d.moved = true;
        this.canvas.style.cursor = 'grabbing';
        this.view = { ...this.view, cx: d.cx - dx / this.view.sx, cy: d.cy + dy / this.view.sy };
        this.hover = null;
        this._viewChanged();
        return;
      }
      this.hover = [sx, sy];
      this.canvas.style.cursor = this._dragTargetAt(sx, sy) ? 'grab' : this._poiAt(sx, sy) || this._curveAt(sx, sy) ? 'pointer' : '';
      this.requestRender();
    }

    _up(e) {
      if (this.pointDrag) {
        const d = this.pointDrag;
        this.pointDrag = null;
        this.canvas.style.cursor = '';
        if (d.moved && this.opts.onPointDragEnd) this.opts.onPointDragEnd(d);
        else if (!d.moved) this._click(...this._pos(e)); // a plain click on the point still selects its row
        this.requestRender();
        return;
      }
      if (!this.dragging) return;
      const moved = this.dragging.moved;
      this.dragging = null;
      this.pointDrag = null;
      this.canvas.style.cursor = '';
      const [sx, sy] = this._pos(e);
      this.hover = [sx, sy];
      if (!moved) this._click(sx, sy);
      this.requestRender();
    }

    _click(sx, sy) {
      const poi = this._poiAt(sx, sy);
      if (poi) {
        if (this.pinned.has(poi.key)) this.pinned.delete(poi.key);
        else this.pinned.add(poi.key);
        return;
      }
      const curve = this._curveAt(sx, sy);
      this.pinned.clear();
      if (this.opts.onSelect) this.opts.onSelect(curve ? curve.rowId : null);
    }

    // ---------- keyboard (1.35.0) ----------
    // With the canvas focused: ↑/↓ choose a curve or plot (and select its row), ←/→ trace along it (a grid step at a time; points,
    // bars and box plot values one by one), Page Up/Down or [ ] jump between its points of interest, Home/End go to the ends,
    // + / − zoom, 0 goes back home, Shift+arrows pan, Enter shows or hides a point of interest's label, Escape stops.
    // Each move is read out through a polite live region (announce) and drawn as a ring with a label.

    announce(text) {
      if (!this._live) {
        const host = this.canvas.parentElement;
        if (!host || typeof document === 'undefined') return;
        this._live = document.createElement('div');
        this._live.className = 'sr-only graph-speech';
        this._live.setAttribute('aria-live', 'polite');
        host.appendChild(this._live);
      }
      // the same words twice in a row would not be read again: alternate a trailing no-break space
      this._live.textContent = text + (this._live.textContent === text ? ' ' : '');
    }

    _kbdItems() {
      return this.items.filter((i) => KBD_WORDS[i.kind]);
    }

    _rangeText() {
      const b = this.bounds();
      const f = (v) => InkMath.format(v, 3);
      return `x from ${f(b.xmin)} to ${f(b.xmax)}, y from ${f(b.ymin)} to ${f(b.ymax)}`;
    }

    _summary() {
      const n = this._kbdItems().length;
      if (!n) return `Graph, empty. ${this._rangeText()}.`;
      return `Graph, ${n} ${n === 1 ? 'item' : 'items'}. ${this._rangeText()}.`;
    }

    _itemName(item) {
      return item.label ? `${item.label}, ${KBD_WORDS[item.kind]}` : KBD_WORDS[item.kind];
    }

    // The flat list a points item is stepped through: every y column of a table in turn, or the list's points.
    _kbdEntries(item) {
      if (item.kind === 'points') {
        if (item.series) return item.series.flatMap((s) => s.points.map((p, line) => ({ p, text: `${s.label ? `${s.label}, ` : ''}line ${line + 1}` }))).filter((e) => Number.isFinite(e.p[0]) && Number.isFinite(e.p[1]));
        const pts = item.points.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
        return pts.map((p, i) => ({ p, text: `${item.complex ? `${complexWord(p)}, ` : ''}point ${i + 1} of ${pts.length}` }));
      }
      if (item.kind === 'histogram') return item.bins.map(([x0, c]) => ({ p: [x0 + item.width / 2, c], text: `bar ${InkMath.format(x0, 4)} to ${InkMath.format(x0 + item.width, 4)}: ${c}`, bare: true }));
      if (item.kind === 'riemann') {
        // each part at the point its height is taken (1.82.0)
        const n = item.parts.length;
        const f = (v) => InkMath.format(v, 4);
        const ext = item.sum === 'upper' ? ', the largest there' : item.sum === 'lower' ? ', the smallest there' : ''; // (1.86.0)
        return item.parts.map(([a, b, h0, h1, t], i) => {
          const p = item.sum === 'left' ? [a, h0] : item.sum === 'right' ? [b, h1] : ext ? [t, h0] : [(a + b) / 2, (h0 + h1) / 2];
          const what = item.sum === 'trap' ? `trapezoid ${i + 1} of ${n}, ${f(a)} to ${f(b)}, heights ${f(h0)} and ${f(h1)}` : `rectangle ${i + 1} of ${n}, ${f(a)} to ${f(b)}, height ${f(h0)}${ext}`;
          return { p, text: what, bare: true };
        });
      }
      if (item.kind === 'boxplot') return BOX_PARTS.map(([key, word]) => ({ p: [item.stats[key], item.y], text: `${word} ${InkMath.format(item.stats[key], 4)}`, bare: true }));
      return null;
    }

    // Where the trace is, as { at: [x, y], text }, from this.kbd.
    _kbdSpot(item) {
      const k = this.kbd;
      const f = (v) => (Number.isFinite(v) ? InkMath.format(v, 4) : 'undefined');
      if (k.poi) {
        const p = this.pois.find((q) => q.key === k.poi);
        if (p) {
          const names = p.kinds.map((kind) => POI_WORDS[kind]);
          const others = p.kinds.includes('intersection') ? p.owners.filter((o) => o !== k.rowId).map((o) => this.items.find((i) => i.rowId === o)).filter((i) => i && i.label) : [];
          const withText = others.length ? ` with ${others.map((i) => i.label).join(' and ')}` : '';
          return { at: [p.x, p.y], text: `${names.join(', ')}${withText}, (${f(p.x)}, ${f(p.y)})`, tag: `(${f(p.x)}, ${f(p.y)})  ${names.join(', ')}`, poi: p };
        }
        k.poi = null;
      }
      if (item.kind === 'graph') {
        const y = safe(item.fn, k.x);
        return { at: [k.x, y], text: `x ${f(k.x)}, y ${f(y)}`, tag: `(${f(k.x)}, ${f(y)})` };
      }
      if (item.kind === 'param') {
        let xy = [NaN, NaN];
        try {
          xy = item.fn(k.t);
        } catch (_) {}
        return { at: xy, text: `${item.polar ? 'θ' : 't'} ${f(k.t)}: x ${f(xy[0])}, y ${f(xy[1])}`, tag: `(${f(xy[0])}, ${f(xy[1])})  ${item.polar ? 'θ' : 't'} = ${f(k.t)}` };
      }
      if (item.kind === 'vline') return { at: [item.value, k.y], text: `x ${f(item.value)}, y ${f(k.y)}`, tag: `(${f(item.value)}, ${f(k.y)})` };
      if (item.kind === 'point') {
        const hint = item.drag && this.opts.onPointNudge && !k.grab ? '. Enter picks it up to move it' : '';
        // a complex result's point (1.73.0) is read as the number too
        const z = item.complex ? `${complexWord(item.point)}, at ` : '';
        return { at: item.point, text: `${z}(${f(item.point[0])}, ${f(item.point[1])})${hint}`, tag: `(${f(item.point[0])}, ${f(item.point[1])})` };
      }
      const entries = this._kbdEntries(item);
      if (entries) {
        if (!entries.length) return { at: [NaN, NaN], text: 'no values' };
        const e = entries[Math.max(0, Math.min(entries.length - 1, k.i))];
        return { at: e.p, text: e.bare ? e.text : `${e.text}: (${f(e.p[0])}, ${f(e.p[1])})`, tag: e.bare ? e.text : `(${f(e.p[0])}, ${f(e.p[1])})` };
      }
      if (item.kind === 'implicit' && k.curve) return { at: [k.x, k.y], text: `x ${f(k.x)}, y ${f(k.y)}`, tag: `(${f(k.x)}, ${f(k.y)})` };
      if (item.kind === 'implicit') return { at: [NaN, NaN], text: 'not in view. Page Up and Page Down go through its points of interest' };
      return { at: k.at || [NaN, NaN], text: 'Page Up and Page Down go through its points of interest' };
    }

    // ---- equations: following the curve F(x, y) = 0 ----

    // A point on the curve near (x, y): Newton steps along the gradient. Returns { x, y, gx, gy } (gradient at the point), or null where
    // the curve can't be reached (outside the domain, a singular point with no gradient, no convergence in 16 steps).
    _onCurve(item, x, y) {
      const F = (a, b) => {
        try {
          const v = item.fn(a, b);
          return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
        } catch (_) {
          return NaN;
        }
      };
      const { sx, sy } = this.view;
      const hx = 0.01 / sx;
      const hy = 0.01 / sy;
      const grad = (a, b) => [(F(a + hx, b) - F(a - hx, b)) / (2 * hx), (F(a, b + hy) - F(a, b - hy)) / (2 * hy)];
      for (let i = 0; i < 16; i++) {
        const v = F(x, y);
        const [gx, gy] = grad(x, y);
        const g2 = gx * gx + gy * gy;
        if (!Number.isFinite(v) || !Number.isFinite(g2) || g2 === 0) return null;
        const dx = (v * gx) / g2;
        const dy = (v * gy) / g2;
        x -= dx;
        y -= dy;
        if (Math.abs(dx * sx) < 1e-3 && Math.abs(dy * sy) < 1e-3) {
          const [ex, ey] = grad(x, y);
          return Number.isFinite(ex) && Number.isFinite(ey) && (ex || ey) ? { x, y, gx: ex, gy: ey } : null;
        }
      }
      return null;
    }

    // A crossing of the curve with itself (the origin of x² = y²): the gradient there is far weaker than 3 px away, so it gives no tangent.
    _crossing(item, p) {
      const { sx, sy } = this.view;
      const size = (q) => Math.hypot(q.gx / sx, q.gy / sy);
      const near = this._onCurve(item, p.x + 3 / sx, p.y + 3 / sy);
      return !!near && size(p) < 0.2 * size(near);
    }

    // The tangent at a curve point, as a world vector, turned to agree with `like` (the direction → has been going), else pointing right
    // (or up, on a vertical tangent). Compared in screen units, where the arrow keys live.
    _tangent(p, like) {
      const { sx, sy } = this.view;
      let t = [-p.gy, p.gx];
      const dot = like ? t[0] * like[0] * sx * sx + t[1] * like[1] * sy * sy : Math.abs(t[0] * sx) > 1e-9 * Math.hypot(t[0] * sx, t[1] * sy) ? t[0] : t[1];
      if (dot < 0) t = [-t[0], -t[1]];
      const len = Math.hypot(t[0] * sx, t[1] * sy);
      return [t[0] / len, t[1] / len]; // one screen pixel long
    }

    // Start on an equation's curve: the point of its visible contour nearest `from` (or the middle of the view), refined onto the curve.
    _kbdStartCurve(item, from) {
      const k = this.kbd;
      k.curve = false;
      k.tan = null;
      const { bounds, nx, ny } = this._contourGrid();
      const segs = globalThis.InkContour ? globalThis.InkContour.segments(item.fn, bounds, nx, ny) : [];
      if (!segs.length) return;
      const [fx, fy] = this.toScreen(...(from && Number.isFinite(from[0]) && Number.isFinite(from[1]) && this._onScreen(from) ? from : [this.view.cx, this.view.cy]));
      let best = Infinity;
      let near = null;
      for (let i = 0; i + 3 < segs.length; i += 4) {
        const [ax, ay] = this.toScreen(segs[i], segs[i + 1]);
        const [bx, by] = this.toScreen(segs[i + 2], segs[i + 3]);
        const dx = bx - ax;
        const dy = by - ay;
        const u = Math.max(0, Math.min(1, ((fx - ax) * dx + (fy - ay) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(ax + u * dx - fx, ay + u * dy - fy);
        if (d < best) [best, near] = [d, [segs[i] + u * (segs[i + 2] - segs[i]), segs[i + 1] + u * (segs[i + 3] - segs[i + 1])]];
      }
      const p = near && (this._onCurve(item, near[0], near[1]) || { x: near[0], y: near[1] });
      if (!p) return;
      k.x = p.x;
      k.y = p.y;
      k.curve = true;
      // on one of its points of interest (often a crossing, where the curve point is least exact): be exactly there
      this._visiblePOIs();
      const [px, py] = this.toScreen(p.x, p.y);
      const at = this.pois.find((q) => q.owners.includes(item.rowId) && Math.hypot(...((a) => [a[0] - px, a[1] - py])(this.toScreen(q.x, q.y))) < 3);
      if (at) [k.poi, k.x, k.y] = [at.key, at.x, at.y];
    }

    // One step along the curve: dir 1 forward (→), -1 back (←), by the minor grid step's length on screen. Steps over a crossing or a
    // corner by trying a half step, then a double one. Stops at the first of this curve's points of interest it passes (within 4 px of
    // the step) or that lies within 0.6 of a step beyond where it lands.
    // Returns false (and does not move) when the curve can't be followed from here.
    _walkCurve(item, dir) {
      const k = this.kbd;
      const leaving = k.poi;
      // at a crossing (x² = y², a figure eight) the gradient is 0: start from the curve two pixels on, the way we were going
      const { sx, sy } = this.view;
      const on = k.tan ? [k.tan[0] * 2 * dir, k.tan[1] * 2 * dir] : [2 / sx, 2 / sy];
      let here = this._onCurve(item, k.x, k.y);
      if (here && this._crossing(item, here)) here = null;
      here = here || this._onCurve(item, k.x + on[0], k.y + on[1]) || this._onCurve(item, k.x - 2 / sx, k.y + 2 / sy);
      if (!here) return false;
      const t = this._tangent(here, k.tan);
      const L = this._kbdStep() * this.view.sx;
      const [hx, hy] = this.toScreen(here.x, here.y);
      for (const len of [L, L / 2, L * 2]) {
        const p = this._onCurve(item, here.x + t[0] * len * dir, here.y + t[1] * len * dir);
        if (!p) continue;
        const [px, py] = this.toScreen(p.x, p.y);
        const moved = Math.hypot(px - hx, py - hy);
        // forward along the tangent, and about as far as asked (not onto another branch)
        const ahead = ((px - hx) * t[0] * this.view.sx - (py - hy) * t[1] * this.view.sy) * dir;
        if (moved < len * 0.25 || moved > len * 2.5 || ahead <= 0) continue;
        k.tan = this._tangent(p, t);
        k.x = p.x;
        k.y = p.y;
        k.poi = null;
        // the first of this curve's points of interest passed on the way (near the step's line), or one just beyond where it lands
        this._visiblePOIs();
        let poi = null;
        let first = Infinity;
        for (const q of this.pois) {
          if (!q.owners.includes(item.rowId)) continue;
          const [qx, qy] = this.toScreen(q.x, q.y);
          const fromHere = Math.hypot(qx - hx, qy - hy);
          if (q.key === leaving || fromHere < 2) continue; // where we start
          const u = ((qx - hx) * (px - hx) + (qy - hy) * (py - hy)) / (moved * moved);
          const off = Math.abs((qx - hx) * (py - hy) - (qy - hy) * (px - hx)) / moved;
          const passed = u > 0 && u <= 1 && off < 4;
          if ((passed || Math.hypot(qx - px, qy - py) < L * 0.6) && fromHere < first) [poi, first] = [q, fromHere];
        }
        if (poi) {
          k.poi = poi.key;
          k.x = poi.x;
          k.y = poi.y;
        }
        return true;
      }
      return false;
    }

    // Start tracing an item: at the middle of the view for a graph, at its first value for points.
    _kbdStart(item, from) {
      const b = this.bounds();
      const k = { rowId: item.rowId, i: 0, poi: null };
      const step = this._kbdStep();
      const x0 = from && Number.isFinite(from[0]) && from[0] >= b.xmin && from[0] <= b.xmax ? from[0] : this.view.cx;
      k.x = Math.round(x0 / step) * step;
      const gy = niceStep(90 / this.view.sy);
      const stepY = gy.step / gy.minor;
      k.y = Math.round((from && Number.isFinite(from[1]) ? from[1] : this.view.cy) / stepY) * stepY;
      if (item.kind === 'param') k.t = item.lo;
      this.kbd = k;
      if (item.kind === 'implicit') this._kbdStartCurve(item, from);
      const entries = this._kbdEntries(item);
      if (entries && from) {
        let best = Infinity;
        entries.forEach((e, i) => {
          const d = Math.abs(e.p[0] - from[0]);
          if (d < best) [best, k.i] = [d, i];
        });
      }
    }

    // ---- audio trace ----

    _audioContext() {
      if (this._audio) return this._audio;
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return null;
      try {
        this._audio = new AC();
      } catch (_) {
        return null;
      }
      return this._audio;
    }

    // An oscillator → gain → stereo pan chain started at `at` (seconds, the context's clock) and stopped at `until`. The caller shapes it.
    _voice(ac, at, until, type) {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      gain.gain.setValueAtTime(0, at);
      let out = gain;
      osc.connect(gain);
      if (ac.createStereoPanner) {
        const pan = ac.createStereoPanner();
        gain.connect(pan);
        out = pan;
      }
      out.connect(ac.destination);
      osc.start(at);
      osc.stop(until);
      return { osc, gain, pan: out === gain ? null : out };
    }

    // One short tone for a trace step at world point `at`: pitch from y, left/right from x. Above or below the view: a buzzier
    // triangle wave at the top or bottom pitch. Nothing when tones are off, for a point that isn't a number, or without Web Audio.
    _tone(at) {
      if (!this.tones || !at) return false;
      const b = this.bounds();
      const f = toneFrequency(at[1], b.ymin, b.ymax);
      const ac = f && this._audioContext();
      if (!ac) return false;
      if (ac.state === 'suspended' && ac.resume) ac.resume();
      const t0 = ac.currentTime + 0.01;
      const outside = at[1] < b.ymin || at[1] > b.ymax;
      const v = this._voice(ac, t0, t0 + 0.14, outside ? 'triangle' : 'sine');
      v.osc.frequency.setValueAtTime(f, t0);
      v.gain.gain.linearRampToValueAtTime(0.18, t0 + 0.015);
      v.gain.gain.linearRampToValueAtTime(0, t0 + 0.13);
      if (v.pan) v.pan.pan.setValueAtTime(Math.max(-1, Math.min(1, ((at[0] - b.xmin) / (b.xmax - b.xmin)) * 2 - 1)), t0);
      return true;
    }

    // H: the whole curve as one sweep, left to right over PLAY_SECONDS (a graph across the view; a t-curve over its t range).
    // Silent where it has no value. Returns false without Web Audio.
    _playItem(item) {
      const ac = this._audioContext();
      if (!ac) return false;
      if (ac.state === 'suspended' && ac.resume) ac.resume();
      const b = this.bounds();
      const N = 96;
      const T = 2;
      const t0 = ac.currentTime + 0.05;
      const v = this._voice(ac, t0, t0 + T + 0.1, 'sine');
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        let p = [NaN, NaN];
        if (item.kind === 'graph') {
          const x = b.xmin + u * (b.xmax - b.xmin);
          p = [x, safe(item.fn, x)];
        } else {
          try {
            p = item.fn(item.lo + u * (item.hi - item.lo));
          } catch (_) {}
        }
        const at = t0 + u * T;
        const f = toneFrequency(p && p[1], b.ymin, b.ymax);
        const inView = f && p[1] >= b.ymin && p[1] <= b.ymax;
        if (f) v.osc.frequency.linearRampToValueAtTime(f, at);
        v.gain.gain.linearRampToValueAtTime(inView ? 0.16 : 0, at);
        if (v.pan && p && Number.isFinite(p[0])) v.pan.pan.linearRampToValueAtTime(Math.max(-1, Math.min(1, ((p[0] - b.xmin) / (b.xmax - b.xmin)) * 2 - 1)), at);
      }
      v.gain.gain.linearRampToValueAtTime(0, t0 + T + 0.05);
      return true;
    }

    _kbdStep() {
      const g = niceStep(90 / this.view.sx);
      return g.step / g.minor;
    }

    // The same minor grid step up the y axis.
    _kbdStepY() {
      const g = niceStep(90 / this.view.sy);
      return g.step / g.minor;
    }

    // Holding a point from the keyboard (1.48.0): put it down where it is (Enter, or the graph loses focus) and save.
    _putDown() {
      const grab = this.kbd && this.kbd.grab;
      if (!grab) return null;
      this.kbd.grab = null;
      if (grab.moved && this.opts.onPointDragEnd) this.opts.onPointDragEnd({ keyboard: true });
      return grab;
    }

    // Keys while a point is held: arrows move its sliders, Enter puts it down, Escape puts it back. Returns true when handled.
    _grabKey(key, done, say) {
      const grab = this.kbd && this.kbd.grab;
      if (!grab) return false;
      const item = this._kbdItems().find((i) => i.rowId === this.kbd.rowId);
      if (!item || item.kind !== 'point' || !item.drag) {
        this.kbd.grab = null; // the row went away or stopped being a slider point
        return false;
      }
      const f = (v) => InkMath.format(v, 4);
      const where = (p) => `(${f(p[0])}, ${f(p[1])})`;
      if (key.startsWith('Arrow')) {
        done();
        const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
        const dy = key === 'ArrowDown' ? -1 : key === 'ArrowUp' ? 1 : 0;
        const moved = this.opts.onPointNudge({ rowId: item.rowId, dx, dy, stepX: this._kbdStep(), stepY: this._kbdStepY() });
        if (!moved) return say(dx ? 'This point moves only up and down' : 'This point moves only left and right'), true;
        grab.moved = true;
        const now = this._kbdItems().find((i) => i.rowId === this.kbd.rowId) || item;
        this.kbd.at = now.point;
        if (!this._onScreen(now.point)) this._centreOn(now.point[0], now.point[1]);
        this._tone(now.point);
        say(where(now.point));
        return true;
      }
      if (key === 'Enter' || key === ' ') {
        done();
        this._putDown();
        say(`Put down at ${where(item.point)}`);
        return true;
      }
      if (key === 'Escape') {
        done();
        this.kbd.grab = null;
        if (grab.moved) {
          this.opts.onPointDrag({ rowId: item.rowId, point: true, x: grab.x0, y: grab.y0, exact: true });
          if (this.opts.onPointDragEnd) this.opts.onPointDragEnd({ keyboard: true });
        }
        say(`Put back at ${where([grab.x0, grab.y0])}`);
        return true;
      }
      return false;
    }

    _kbdItem() {
      const items = this._kbdItems();
      if (!items.length) return null;
      const want = this.selected || (this.kbd && this.kbd.rowId);
      let item = items.find((i) => i.rowId === want);
      if (!item) item = items[0];
      if (!this.kbd || this.kbd.rowId !== item.rowId) this._kbdStart(item, this.kbd && this.kbd.at);
      return item;
    }

    _key(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key;
      const say = (text) => {
        this.requestRender();
        this.announce(text);
      };
      const done = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      // view keys work with nothing on the graph too
      if (key === '+' || key === '=' || key === '-' || key === '_') {
        done();
        const at = this.kbd && this.kbd.at && this._onScreen(this.kbd.at) ? this.toScreen(...this.kbd.at) : [this.width / 2, this.height / 2];
        this.zoom(key === '+' || key === '=' ? 1.25 : 0.8, at[0], at[1]);
        return say(`${key === '+' || key === '=' ? 'Zoomed in' : 'Zoomed out'}: ${this._rangeText()}`);
      }
      if (key === '0') {
        done();
        this.home();
        return say(`Home view: ${this._rangeText()}`);
      }
      if (e.shiftKey && key.startsWith('Arrow')) {
        done();
        const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
        const dy = key === 'ArrowDown' ? -1 : key === 'ArrowUp' ? 1 : 0;
        this.view = { ...this.view, cx: this.view.cx + (dx * this.width) / 10 / this.view.sx, cy: this.view.cy + (dy * this.height) / 10 / this.view.sy };
        this._viewChanged();
        return say(`Moved: ${this._rangeText()}`);
      }
      if (key === 't' || key === 'T') {
        done();
        this.tones = !this.tones;
        if (this.opts.onTonesChange) this.opts.onTonesChange(this.tones);
        say(this.tones ? 'Tones on: the pitch follows y' : 'Tones off');
        if (this.tones && this.kbd && this.kbd.at) this._tone(this.kbd.at);
        return;
      }
      if (key === 'h' || key === 'H') {
        done();
        const item = this._kbdItem();
        if (!item) return say('The graph is empty');
        if (item.kind !== 'graph' && item.kind !== 'param') return say('H plays graphs and curves given by t; use the arrows for this one');
        const played = this._playItem(item);
        return say(played ? `Playing ${item.label || this._itemName(item)}, left to right` : 'Sound is not available here');
      }
      if (this._grabKey(key, done, say)) return;
      if (key === 'Escape') {
        if (!this.kbd) return;
        done();
        this.kbd = null;
        return say('Stopped tracing');
      }
      const moves = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', '[', ']', 'Home', 'End', 'Enter', ' '];
      if (!moves.includes(key)) return;
      done();
      const items = this._kbdItems();
      if (!items.length) return say('The graph is empty');
      const chosen = items.some((i) => i.rowId === this.selected || (this.kbd && i.rowId === this.kbd.rowId));
      let item = this._kbdItem();
      if (key === 'ArrowUp' || key === 'ArrowDown') {
        const at = items.indexOf(item);
        // nothing chosen yet: ↓ goes to the first item and ↑ to the last
        item = !chosen ? items[key === 'ArrowDown' ? 0 : items.length - 1] : items[(at + (key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
        const from = this.kbd && this.kbd.at;
        this._kbdStart(item, from);
        if (this.opts.onSelect) this.opts.onSelect(item.rowId, { keyboard: true });
        else this.setSelected(item.rowId);
        const spot = this._kbdSpot(item);
        this.kbd.at = spot.at;
        this._tone(spot.at);
        return say(`${this._itemName(item)}, ${items.indexOf(item) + 1} of ${items.length}. ${spot.text}`);
      }
      const k = this.kbd;
      const dir = key === 'ArrowLeft' || key === 'PageUp' || key === '[' || key === 'Home' ? -1 : 1;
      const entries = this._kbdEntries(item);
      if (key === 'Enter' || key === ' ') {
        if (item.kind === 'point' && item.drag && this.opts.onPointNudge && Number.isFinite(item.point[0]) && Number.isFinite(item.point[1])) {
          // pick the point up: the arrows now move it (1.48.0)
          k.grab = { x0: item.point[0], y0: item.point[1], moved: false };
          const how = item.drag.x && item.drag.y ? 'the arrows move it' : item.drag.x ? 'left and right move it' : 'up and down move it';
          this.requestRender();
          return say(`Holding (${InkMath.format(item.point[0], 4)}, ${InkMath.format(item.point[1], 4)}): ${how}. Enter puts it down, Escape puts it back`);
        }
        const spot = this._kbdSpot(item);
        if (!spot.poi) return say(spot.text);
        if (this.pinned.has(spot.poi.key)) this.pinned.delete(spot.poi.key);
        else this.pinned.add(spot.poi.key);
        return say(this.pinned.has(spot.poi.key) ? 'Label shown' : 'Label hidden');
      }
      const toPoi = key === 'PageUp' || key === 'PageDown' || key === '[' || key === ']';
      if (toPoi) {
        this._visiblePOIs();
        const mine = this.pois.filter((p) => p.owners.includes(item.rowId)).sort((a, b) => a.x - b.x || a.y - b.y);
        const [cx, cy] = k.at && Number.isFinite(k.at[0]) ? k.at : [dir > 0 ? -Infinity : Infinity, NaN];
        // within half a pixel counts as the same place
        const eps = Number.isFinite(cx) ? 0.5 / this.view.sx : 0;
        const epsY = 0.5 / this.view.sy;
        const after = (p) => p.x > cx + eps || (Math.abs(p.x - cx) <= eps && p.y > (Number.isFinite(cy) ? cy : -Infinity) + epsY);
        const before = (p) => p.x < cx - eps || (Math.abs(p.x - cx) <= eps && p.y < (Number.isFinite(cy) ? cy : Infinity) - epsY);
        const next = dir > 0 ? mine.find(after) : [...mine].reverse().find(before);
        if (!next) return say(mine.length ? `No more points of interest ${dir > 0 ? 'to the right' : 'to the left'}` : 'No points of interest on screen');
        k.poi = next.key;
        k.x = next.x;
        k.y = next.y;
        if (item.kind === 'param') k.t = this._nearestT(item, next.x, next.y);
        if (item.kind === 'implicit') k.curve = true; // ← → go on along the curve from here (k.tan kept: same way round)
        if (entries) k.i = entries.reduce((best, e, i) => (Math.hypot(e.p[0] - next.x, e.p[1] - next.y) < Math.hypot(entries[best].p[0] - next.x, entries[best].p[1] - next.y) ? i : best), 0);
      } else {
        k.poi = null;
        const b = this.bounds();
        const home = key === 'Home' || key === 'End';
        if (entries) {
          const was = k.i;
          k.i = home ? (dir < 0 ? 0 : entries.length - 1) : Math.max(0, Math.min(entries.length - 1, k.i + dir));
          if (!home && k.i === was && entries.length) {
            const spot = this._kbdSpot(item);
            return say(`${dir < 0 ? 'First' : 'Last'} one. ${spot.text}`);
          }
        } else if (item.kind === 'graph') {
          const step = this._kbdStep();
          k.x = home ? (dir < 0 ? Math.ceil(b.xmin / step) : Math.floor(b.xmax / step)) * step : (Math.round(k.x / step) + dir) * step;
        } else if (item.kind === 'vline') {
          const step = this._kbdStepY();
          k.y = home ? (dir < 0 ? Math.ceil(b.ymin / step) : Math.floor(b.ymax / step)) * step : (Math.round(k.y / step) + dir) * step;
        } else if (item.kind === 'param') {
          const span = item.hi - item.lo;
          const step = niceStep(span / 100).step;
          k.t = home ? (dir < 0 ? item.lo : item.hi) : Math.max(item.lo, Math.min(item.hi, (Math.round(k.t / step) + dir) * step));
        } else if (item.kind === 'implicit' && !home) {
          if (!k.curve) return say(this._kbdSpot(item).text);
          if (!this._walkCurve(item, dir)) return say(`The curve can’t be followed from here. ${this._kbdSpot(item).text}`);
        }
      }
      const spot = this._kbdSpot(item);
      k.at = spot.at;
      let where = '';
      if (Number.isFinite(spot.at[0]) && Number.isFinite(spot.at[1]) && !this._onScreen(spot.at)) {
        if (item.kind === 'graph') {
          const b = this.bounds();
          if (spot.at[0] < b.xmin || spot.at[0] > b.xmax) this._centreOn(spot.at[0], this.view.cy);
          if (spot.at[1] > b.ymax) where = ', above the view';
          else if (spot.at[1] < b.ymin) where = ', below the view';
        } else this._centreOn(spot.at[0], spot.at[1]);
      }
      this._tone(spot.at);
      return say(spot.text + where);
    }

    _onScreen([x, y]) {
      const b = this.bounds();
      return x >= b.xmin && x <= b.xmax && y >= b.ymin && y <= b.ymax;
    }

    _centreOn(x, y) {
      this.view = { ...this.view, cx: x, cy: y };
      this._viewChanged();
    }

    _nearestT(item, x, y) {
      let best = item.lo;
      let bd = Infinity;
      for (let j = 0; j <= 600; j++) {
        const t = item.lo + ((item.hi - item.lo) * j) / 600;
        let p;
        try {
          p = item.fn(t);
        } catch (_) {
          continue;
        }
        const d = Math.hypot(p[0] - x, p[1] - y);
        if (d < bd) [bd, best] = [d, t];
      }
      return best;
    }

    _drawKbd(ctx) {
      const item = this._kbdItems().find((i) => i.rowId === this.kbd.rowId);
      if (!item) return;
      const spot = this._kbdSpot(item);
      if (!Number.isFinite(spot.at[0]) || !Number.isFinite(spot.at[1]) || !this._onScreen(spot.at)) return;
      const [px, py] = this.toScreen(spot.at[0], spot.at[1]);
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, 9, 0, Math.PI * 2);
      ctx.stroke();
      if (this.kbd.grab) {
        // a held point: a second, dashed ring
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      this._tag(ctx, spot.tag || spot.text, px + 12, py - 10, item.color, this._placed);
    }

    _wheel(e) {
      e.preventDefault();
      const [sx, sy] = this._pos(e);
      this._zooming = true;
      clearTimeout(this._zoomTimer);
      this._zoomTimer = setTimeout(() => {
        this._zooming = false;
        this.requestRender();
      }, 160);
      this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), sx, sy);
    }

    _curveAt(sx, sy) {
      const x = this.toWorld(sx, sy)[0];
      let best = null;
      for (const item of this.items) {
        let d = Infinity;
        if (item.kind === 'graph') {
          const y = safe(item.fn, x);
          if (Number.isFinite(y)) d = Math.abs(this.toScreen(0, y)[1] - sy);
        } else if (item.kind === 'vline') {
          d = Math.abs(this.toScreen(item.value, 0)[0] - sx);
        } else if (item.kind === 'implicit') {
          const [wx, wy] = this.toWorld(sx, sy);
          d = globalThis.InkContour.distance(item.fn, wx, wy) * Math.min(this.view.sx, this.view.sy); // to first order, in pixels
        } else if (item.kind === 'param') {
          d = this._paramDistance(item, sx, sy);
        } else if (item.kind === 'point') {
          const [px, py] = this.toScreen(item.point[0], item.point[1]);
          d = Math.hypot(px - sx, py - sy);
        } else if (item.kind === 'points') {
          for (const [wx, wy] of item.points) {
            const [px, py] = this.toScreen(wx, wy);
            d = Math.min(d, Math.hypot(px - sx, py - sy));
          }
        } else if (item.kind === 'histogram') {
          const [wx, wy] = this.toWorld(sx, sy);
          const bar = item.bins.find(([a, c]) => c > 0 && wx >= a && wx <= a + item.width);
          if (bar && wy >= 0 && wy <= bar[1]) d = 0;
        } else if (item.kind === 'riemann') {
          // inside a part: picked, but anything drawn on top within 9 px (the curve it estimates) wins
          const [wx, wy] = this.toWorld(sx, sy);
          const part = item.parts.find(([a, b]) => wx >= Math.min(a, b) && wx <= Math.max(a, b));
          if (part) {
            const t = part[1] === part[0] ? 0 : (wx - part[0]) / (part[1] - part[0]);
            const h = part[2] + (part[3] - part[2]) * t;
            if ((wy >= 0 && wy <= h) || (wy <= 0 && wy >= h)) d = 9;
          }
        } else if (item.kind === 'boxplot') {
          const [wx, wy] = this.toWorld(sx, sy);
          const [lo, hi] = item.whiskers;
          const [, cy] = this.toScreen(0, item.y);
          if (wx >= item.stats.q1 && wx <= item.stats.q3 && Math.abs(wy - item.y) <= item.h / 2) d = 0;
          else if (wx >= lo && wx <= hi) d = Math.abs(cy - sy);
        }
        if (d < 10 && (!best || d < best.d)) best = { d, rowId: item.rowId };
      }
      return best;
    }

    _poiAt(sx, sy) {
      let best = null;
      for (const p of this._visiblePOIs()) {
        const [px, py] = this.toScreen(p.x, p.y);
        const d = Math.hypot(px - sx, py - sy);
        if (d <= POI_RADIUS + 5 && (!best || d < best.d)) best = { ...p, d };
      }
      return best;
    }

    // ---------- points of interest ----------

    // The search in a worker (CalcEditor passes opts.searchPOIs): the dots found before stay up (they are in world coordinates)
    // until the answer comes. One search at a time; a change meanwhile asks again when it is back. Results for rows that have
    // changed since are dropped. If the worker fails, searching moves back onto the page for good.
    _requestPOIs() {
      this._poiDirty = false;
      if (this._poiBusy) {
        this._poiAgain = true;
        return;
      }
      this._poiBusy = true;
      const items = this.items;
      this.opts.searchPOIs(this.view, this.width, this.height).then(
        (pois) => {
          this._poiBusy = false;
          // Take the answer even if the rows changed meanwhile (a playing or dragged slider changes them every frame, so a
          // strict match would leave the old dots up until it stops); dots of rows gone since are dropped, and the change
          // has already asked for another search (_poiAgain). (1.45.0)
          const ids = items === this.items ? null : new Set(this.items.map((i) => i.rowId));
          this.pois = ids ? pois.filter((p) => p.owners.every((o) => ids.has(o))) : pois;
          this.requestRender();
          if (this._poiAgain) {
            this._poiAgain = false;
            this._requestPOIs();
          }
        },
        () => {
          this._poiBusy = false;
          this._poiAgain = false;
          this.opts.searchPOIs = null;
          this._poiDirty = true;
          this.requestRender();
        }
      );
    }

    _computePOIs() {
      this._poiDirty = false;
      this.pois = this.options.poi === 'off' ? [] : globalThis.InkPOI.compute(this.items, this.view, this.width, this.height);
    }

    _visiblePOIs() {
      // While a drag or wheel zoom is moving the view, keep the points found before (they are in world coordinates, so
      // they still sit on their curves) and search again once it settles: the search can take tens of ms per frame.
      const moving = (this.dragging && this.dragging.moved) || this._zooming;
      if (this._poiDirty && !(moving && this.pois.length)) {
        if (this.opts.searchPOIs && this.options.poi !== 'off') this._requestPOIs();
        else this._computePOIs();
      }
      if (this.options.poi === 'selected') return this.pois.filter((p) => this.selected && p.owners.includes(this.selected));
      return this.pois;
    }

    // ---------- rendering ----------

    render(ctx = this.ctx, width = this.width, height = this.height, dpr = this.dpr, { hover = true, pois = true } = {}) {
      const { theme } = this;
      const saveW = this.width;
      const saveH = this.height;
      this.width = width;
      this.height = height;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, width, height);
      this._drawGrid(ctx);
      for (const item of this.items) if (item.kind === 'field') this._drawField(ctx, item); // slope fields under everything (1.80.0)
      for (const item of this.items) if (item.kind === 'implicit' && item.rel !== '=') this._drawRegion(ctx, item); // shading under the lines
      for (const item of this.items) if (item.kind === 'riemann') this._drawRiemann(ctx, item); // under the curve they estimate (1.82.0)
      for (const item of this.items) {
        if (item.kind === 'graph') this._drawCurve(ctx, item);
        else if (item.kind === 'vline') this._drawVLine(ctx, item);
        else if (item.kind === 'implicit') this._drawImplicit(ctx, item);
        else if (item.kind === 'param') this._drawParam(ctx, item);
      }
      for (const item of this.items) if (item.kind === 'histogram') this._drawHistogram(ctx, item);
      for (const item of this.items) if (item.kind === 'boxplot') this._drawBoxplot(ctx, item);
      for (const item of this.items) if (item.kind === 'points') this._drawPoints(ctx, item);
      for (const item of this.items) if (item.kind === 'point') this._drawPoint(ctx, item);
      this._placed = [];
      if (pois) this._drawPOIs(ctx, hover);
      if (hover && this.hover) this._drawTrace(ctx);
      if (hover && this.kbd && this._focused) this._drawKbd(ctx);
      this.width = saveW;
      this.height = saveH;
    }

    _drawGrid(ctx) {
      const { width, height, theme, options } = this;
      const gx = niceStep(90 / this.view.sx);
      const gy = niceStep(90 / this.view.sy);
      const { xmin: x0, xmax: x1, ymin: y0, ymax: y1 } = this.bounds();

      const lines = (sxStep, syStep, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = Math.ceil(x0 / sxStep) * sxStep; x <= x1; x += sxStep) {
          const px = Math.round(this.toScreen(x, 0)[0]) + 0.5;
          ctx.moveTo(px, 0);
          ctx.lineTo(px, height);
        }
        for (let y = Math.ceil(y0 / syStep) * syStep; y <= y1; y += syStep) {
          const py = Math.round(this.toScreen(0, y)[1]) + 0.5;
          ctx.moveTo(0, py);
          ctx.lineTo(width, py);
        }
        ctx.stroke();
      };
      if (options.grid) {
        if (options.minor) lines(gx.step / gx.minor, gy.step / gy.minor, theme.minor);
        lines(gx.step, gy.step, theme.major);
      }

      // Axes
      const [ax, ay] = this.toScreen(0, 0);
      ctx.strokeStyle = theme.axis;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (options.yAxis && ax >= 0 && ax <= width) {
        ctx.moveTo(Math.round(ax) + 0.5, 0);
        ctx.lineTo(Math.round(ax) + 0.5, height);
      }
      if (options.xAxis && ay >= 0 && ay <= height) {
        ctx.moveTo(0, Math.round(ay) + 0.5);
        ctx.lineTo(width, Math.round(ay) + 0.5);
      }
      ctx.stroke();

      ctx.font = FONT;
      ctx.fillStyle = theme.text;
      ctx.strokeStyle = theme.bg;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      const text = (t, x, y) => {
        ctx.strokeText(t, x, y);
        ctx.fillText(t, x, y);
      };

      if (options.axisNumbers) {
        // Labels, pinned to the edge when the axis is off-screen.
        if (options.xAxis) {
          const ly = Math.min(Math.max(ay + 4, 4), height - 16);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          for (let x = Math.ceil(x0 / gx.step) * gx.step; x <= x1; x += gx.step) {
            if (Math.abs(x) < gx.step / 2) continue;
            text(label(x, gx.step), this.toScreen(x, 0)[0], ly);
          }
        }
        if (options.yAxis) {
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          const lx = Math.min(Math.max(ax - 5, 30), width - 4);
          for (let y = Math.ceil(y0 / gy.step) * gy.step; y <= y1; y += gy.step) {
            if (Math.abs(y) < gy.step / 2) continue;
            text(label(y, gy.step), lx, this.toScreen(0, y)[1]);
          }
        }
        if (options.xAxis && options.yAxis && ax >= 0 && ax <= width && ay >= 0 && ay <= height) {
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          text('0', ax - 4, ay + 4);
        }
      }

      // Axis titles
      ctx.font = `italic 600 14px "Cambria Math", "Times New Roman", serif`;
      if (options.xLabel && options.xAxis) {
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        text(options.xLabel, width - 8, Math.min(Math.max(ay - 6, 20), height - 4));
      }
      if (options.yLabel && options.yAxis) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        text(options.yLabel, Math.min(Math.max(ax + 8, 4), width - 60), 8);
      }
    }

    // A slope field, dy/dx = f(x, y) (1.80.0): a short segment of slope f at each point of a grid 19 to 42 px apart, on
    // round numbers (so the segments stay put while panning), vertical where f is ±∞ and none where f isn't a number.
    _drawField(ctx, item) {
      const { sx, sy } = this.view;
      const { xmin, xmax, ymin, ymax } = this.bounds();
      const stepX = niceStep(28 / sx).step;
      const stepY = niceStep(28 / sy).step;
      const half = 0.36 * Math.min(stepX * sx, stepY * sy);
      const selected = item.rowId && item.rowId === this.selected;
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.globalAlpha = selected ? 0.9 : 0.55;
      ctx.lineWidth = selected ? 2.2 : 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const i0 = Math.ceil(xmin / stepX);
      const j0 = Math.ceil(ymin / stepY);
      for (let i = i0; i * stepX <= xmax && i - i0 < 400; i++) {
        for (let j = j0; j * stepY <= ymax && j - j0 < 400; j++) {
          const x = i * stepX;
          const y = j * stepY;
          let m;
          try {
            m = item.fn(x, y);
          } catch (_) {
            continue;
          }
          if (typeof m !== 'number' || Number.isNaN(m)) continue;
          // on screen a slope m goes sx px right for every sy·m px up
          let dx = sx;
          let dy = -sy * m;
          if (!Number.isFinite(dy)) {
            dx = 0;
            dy = 1;
          }
          const d = Math.hypot(dx, dy);
          const [px, py] = this.toScreen(x, y);
          ctx.moveTo(px - (dx / d) * half, py - (dy / d) * half);
          ctx.lineTo(px + (dx / d) * half, py + (dy / d) * half);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    _drawCurve(ctx, item) {
      const { width, height } = this;
      ctx.strokeStyle = item.color;
      ctx.lineWidth = item.rowId && item.rowId === this.selected ? 4 : 2.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      let pen = false;
      let prevY = null;
      const { ys, cut } = this._memo(item, 'curve', '', () => this._sampleCurve(item.fn));
      for (let px = -1; px <= width + 1; px += 1) {
        const y = ys[px + 1];
        if (!Number.isFinite(y)) {
          pen = false;
          prevY = null;
          continue;
        }
        const py = this.toScreen(0, y)[1];
        // Break on asymptotes so tan(x) doesn't draw vertical lines, and on jumps ({x < 1: 0, 2}, floor(x); 1.51.0).
        if ((prevY !== null && Math.abs(py - prevY) > height * 2) || cut[px + 1]) pen = false;
        const cy = Math.max(-height * 4, Math.min(height * 5, py));
        if (pen) ctx.lineTo(px, cy);
        else ctx.moveTo(px, cy);
        pen = true;
        prevY = py;
      }
      ctx.stroke();
      if (item.breaks) this._drawBreakDots(ctx, item);
    }

    // Where a piecewise curve jumps or ends at one of its conditions' boundaries (item.breaks, from mathlib; 1.54.0): a filled dot
    // at the value the function has there, an open dot at a one-sided limit it doesn't reach. {x < 1: 0, 2} gets an open dot at
    // (1, 0) and a filled one at (1, 2); {0 <= x <= 1: x^2} a filled dot at each end; a boundary the curve passes through without
    // a break ({x < 0: -x, x^2} at 0) gets none.
    _breakDots(item) {
      return this._memo(item, 'breakDots', '', () => {
        const out = [];
        const [x0] = this.toWorld(-8, 0);
        const [x1] = this.toWorld(this.width + 8, 0);
        const k = this.view.sy;
        const near = (p, q) => Number.isFinite(p) && Number.isFinite(q) && Math.abs(p - q) * k <= 1;
        for (const b of item.breaks) {
          if (b < x0 || b > x1) continue;
          const h = Math.max(Math.abs(b), x1 - x0) * 1e-9;
          const v = safe(item.fn, b);
          const sides = [safe(item.fn, b - h), safe(item.fn, b + h)];
          if (near(sides[0], v) && near(sides[1], v)) continue;
          if (Number.isFinite(v)) out.push({ x: b, y: v, filled: true });
          const open = [];
          for (const s of sides) if (Number.isFinite(s) && !near(s, v) && !open.some((o) => near(o, s))) open.push(s);
          for (const s of open) out.push({ x: b, y: s, filled: false });
        }
        return out;
      });
    }

    _drawBreakDots(ctx, item) {
      const r = item.rowId && item.rowId === this.selected ? 5.5 : 4.5;
      for (const d of this._breakDots(item)) {
        const [px, py] = this.toScreen(d.x, d.y);
        if (py < -r || py > this.height + r) continue;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = d.filled ? item.color : this.theme.bg;
        ctx.fill();
        if (!d.filled) {
          ctx.strokeStyle = item.color;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    }

    // y = f(x) sampled once per pixel column (ys[px + 1] for px = -1 … width + 1), and where the line must lift (cut[i] = 1: don't
    // join sample i to i - 1). Two samples more than JUMP_PX apart are checked by halving the gap, keeping the half that changes
    // more: a steep but continuous curve closes to under a pixel in a few steps, a jump (a piecewise function, floor, an
    // asymptote) keeps its size until the gap is a float apart. A value that isn't a number on the way is a gap too. (1.51.0)
    _sampleCurve(fn) {
      const { width } = this;
      const ys = new Float64Array(width + 3);
      const xAt = (i) => this.toWorld(i - 1, 0)[0];
      for (let i = 0; i < ys.length; i++) ys[i] = safe(fn, xAt(i));
      const cut = new Uint8Array(width + 3);
      const k = this.view.sy; // px per unit
      for (let i = 1; i < ys.length; i++) {
        let ya = ys[i - 1];
        let yb = ys[i];
        if (!Number.isFinite(ya) || !Number.isFinite(yb) || Math.abs(yb - ya) * k <= JUMP_PX) continue;
        let a = xAt(i - 1);
        let b = xAt(i);
        let open = true;
        for (let n = 0; n < 60 && Math.abs(yb - ya) * k > 1; n++) {
          const m = (a + b) / 2;
          if (m <= a || m >= b) break; // a float apart: a jump
          const ym = safe(fn, m);
          if (!Number.isFinite(ym)) break; // a hole between them
          if (Math.abs(ym - ya) > Math.abs(yb - ym)) {
            b = m;
            yb = ym;
          } else {
            a = m;
            ya = ym;
          }
        }
        if (Math.abs(yb - ya) * k <= 1) open = false;
        if (open) cut[i] = 1;
      }
      return { ys, cut };
    }

    // A value computed from an item for the current view and canvas size, kept until either changes. Hover, the keyboard trace,
    // selection and pinned labels redraw without resampling every curve (an equation like sin(x y) = 0.5 is ~10k evaluations).
    // Items are new objects on every setItems, so a changed row is never served from the cache.
    _memo(item, name, extra, compute) {
      const v = this.view;
      const key = `${v.cx},${v.cy},${v.sx},${v.sy},${this.width},${this.height},${extra}`;
      let m = this._memos.get(item);
      if (!m) this._memos.set(item, (m = new Map()));
      const hit = m.get(name);
      if (hit && hit.key === key) return hit.value;
      const value = compute();
      m.set(name, { key, value });
      return value;
    }

    // The grid an implicit curve or region is sampled on: about one cell per CELL pixels, in world coordinates.
    _contourGrid() {
      const { width, height } = this;
      const [x0, yTop] = this.toWorld(0, 0);
      const [x1, yBottom] = this.toWorld(width, height);
      // coarser while the view is being dragged or zoomed (smooth panning with many equations), sharp again when it stops
      // (and while a slider plays: the rows change every frame; 1.45.0)
      const cell = (this.dragging && this.dragging.moved) || this._zooming || this.animating ? CELL * 2 : CELL;
      return { bounds: { x0, x1, y0: yBottom, y1: yTop }, nx: Math.max(8, Math.ceil(width / cell)), ny: Math.max(8, Math.ceil(height / cell)) };
    }

    // x^2 + y^2 = 1 and the edge of an inequality: the curve F(x, y) = 0 (dashed for < and >, which don't include it).
    // A curve given by t -> [x, y]: sampled over [lo, hi] as screen points; null marks a gap (a value that isn't a number, or a jump).
    _paramPoints(item) {
      return this._memo(item, 'param', '', () => this._sampleParam(item));
    }

    _sampleParam(item) {
      const N = 1600;
      const pts = [];
      let prev = null;
      const far = Math.max(this.width, this.height) * 3;
      for (let i = 0; i <= N; i++) {
        let p = null;
        try {
          const [x, y] = item.fn(item.lo + ((item.hi - item.lo) * i) / N);
          if (Number.isFinite(x) && Number.isFinite(y)) p = this.toScreen(x, y);
        } catch (_) {
          p = null;
        }
        if (p && prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) > far) pts.push(null); // an asymptote
        pts.push(p);
        prev = p;
      }
      return pts;
    }

    _drawParam(ctx, item) {
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = item.rowId && item.rowId === this.selected ? 4 : 2.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      let pen = false;
      for (const p of this._paramPoints(item)) {
        if (!p) {
          pen = false;
          continue;
        }
        const x = Math.max(-1e5, Math.min(1e5, p[0]));
        const y = Math.max(-1e5, Math.min(1e5, p[1]));
        if (pen) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        pen = true;
      }
      ctx.stroke();
      ctx.restore();
    }

    // Distance in pixels from a screen point to the nearest part of a curve.
    _paramDistance(item, sx, sy) {
      const pts = this._paramPoints(item);
      let best = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        if (!a) continue;
        best = Math.min(best, Math.hypot(a[0] - sx, a[1] - sy));
        const b = pts[i + 1];
        if (!b) continue;
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len2 = dx * dx + dy * dy;
        if (len2 < 1e-9) continue;
        const u = Math.max(0, Math.min(1, ((sx - a[0]) * dx + (sy - a[1]) * dy) / len2));
        best = Math.min(best, Math.hypot(a[0] + u * dx - sx, a[1] + u * dy - sy));
      }
      return best;
    }

    _drawImplicit(ctx, item) {
      const { bounds, nx, ny } = this._contourGrid();
      const segs = this._memo(item, 'contour', `${nx}x${ny}`, () => globalThis.InkContour.segments(item.fn, bounds, nx, ny));
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = item.rowId && item.rowId === this.selected ? 4 : 2.5;
      ctx.lineCap = 'round';
      if (item.rel === '<' || item.rel === '>') ctx.setLineDash([7, 6]);
      ctx.beginPath();
      for (let i = 0; i < segs.length; i += 4) {
        const [ax, ay] = this.toScreen(segs[i], segs[i + 1]);
        const [bx, by] = this.toScreen(segs[i + 2], segs[i + 3]);
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      }
      ctx.stroke();
      ctx.restore();
    }

    // y > x^2: tint every cell where the inequality holds.
    _drawRegion(ctx, item) {
      const test = { '<': (v) => v < 0, '<=': (v) => v <= 0, '>': (v) => v > 0, '>=': (v) => v >= 0 }[item.rel];
      if (!test) return;
      const { bounds, nx, ny } = this._contourGrid();
      const runs = this._memo(item, 'region', `${nx}x${ny}`, () => globalThis.InkContour.region(item.fn, test, bounds, nx, ny));
      const dx = (bounds.x1 - bounds.x0) / nx;
      const dy = (bounds.y1 - bounds.y0) / ny;
      ctx.save();
      ctx.globalAlpha = item.rowId && item.rowId === this.selected ? 0.24 : 0.16;
      ctx.fillStyle = item.color;
      ctx.beginPath();
      for (const [j, i0, i1] of runs) {
        const [left, top] = this.toScreen(bounds.x0 + i0 * dx, bounds.y0 + (j + 1) * dy);
        const [right, bottom] = this.toScreen(bounds.x0 + (i1 + 1) * dx, bounds.y0 + j * dy);
        ctx.rect(left, top, right - left + 0.5, bottom - top + 0.5);
      }
      ctx.fill();
      ctx.restore();
    }

    _drawVLine(ctx, item) {
      if (!Number.isFinite(item.value)) return;
      const px = this.toScreen(item.value, 0)[0];
      ctx.strokeStyle = item.color;
      ctx.lineWidth = item.rowId && item.rowId === this.selected ? 4 : 2.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, this.height);
      ctx.stroke();
    }

    // A scatter plot, (L, M): a dot per pair (not tagged, there can be hundreds)
    // Bars from 0 up to each count, filled lightly in the row's colour.
    _drawHistogram(ctx, item) {
      const sel = item.rowId && item.rowId === this.selected;
      const [, y0] = this.toScreen(0, 0);
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.fillStyle = item.color;
      ctx.lineWidth = sel ? 2.5 : 1.5;
      for (const [a, c] of item.bins) {
        if (!c) continue;
        const [x1] = this.toScreen(a, 0);
        const [x2, y1] = this.toScreen(a + item.width, c);
        if (x2 < 0 || x1 > this.width) continue;
        ctx.globalAlpha = sel ? 0.4 : 0.28;
        ctx.fillRect(x1, y1, x2 - x1, y0 - y1);
        ctx.globalAlpha = 1;
        ctx.strokeRect(x1, y1, x2 - x1, y0 - y1);
      }
      ctx.restore();
    }

    // A Riemann sum's parts (1.82.0): rectangles or trapezoids from the x-axis up (or down) to each height, lightly filled
    // and outlined, with a dot where each height is taken when the parts are wide enough to see it. Parts under 3 px
    // are only filled, so 2,000 of them read as an area rather than a block of outlines.
    _drawRiemann(ctx, item) {
      const sel = item.rowId && item.rowId === this.selected;
      const [, y0] = this.toScreen(0, 0);
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.fillStyle = item.color;
      ctx.lineWidth = sel ? 2 : 1.25;
      ctx.lineJoin = 'round';
      const dots = [];
      for (const [a, b, h0, h1, t] of item.parts) {
        const [x0, ya] = this.toScreen(a, h0);
        const [x1, yb] = this.toScreen(b, h1);
        if (Math.max(x0, x1) < 0 || Math.min(x0, x1) > this.width) continue;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0, ya);
        ctx.lineTo(x1, yb);
        ctx.lineTo(x1, y0);
        ctx.closePath();
        ctx.globalAlpha = sel ? 0.32 : 0.2;
        ctx.fill();
        ctx.globalAlpha = 1;
        const wide = Math.abs(x1 - x0);
        if (wide >= 3) ctx.stroke();
        if (wide >= 14) {
          if (item.sum === 'left' || item.sum === 'trap') dots.push([x0, ya]);
          if (item.sum === 'right' || item.sum === 'trap') dots.push([x1, yb]);
          if (item.sum === 'mid') dots.push([(x0 + x1) / 2, ya]);
          if (item.sum === 'upper' || item.sum === 'lower') dots.push([this.toScreen(t, h0)[0], ya]); // where the height was found (1.86.0)
        }
      }
      for (const [x, y] of dots) {
        ctx.beginPath();
        ctx.arc(x, y, sel ? 3.5 : 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Box from Q1 to Q3 with a line at the median, whiskers to the furthest values within 1.5 IQR, outliers as rings.
    _drawBoxplot(ctx, item) {
      const sel = item.rowId && item.rowId === this.selected;
      const { q1, median, q3 } = item.stats;
      const [lo, hi] = item.whiskers;
      const S = (x, y) => this.toScreen(x, y);
      const [, top] = S(0, item.y + item.h / 2);
      const [, bottom] = S(0, item.y - item.h / 2);
      const [, mid] = S(0, item.y);
      const cap = (bottom - top) / 4;
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.fillStyle = item.color;
      ctx.lineWidth = sel ? 3 : 2;
      const [b1] = S(q1, 0);
      const [b2] = S(q3, 0);
      ctx.globalAlpha = sel ? 0.3 : 0.18;
      ctx.fillRect(b1, top, b2 - b1, bottom - top);
      ctx.globalAlpha = 1;
      ctx.strokeRect(b1, top, b2 - b1, bottom - top);
      const [m] = S(median, 0);
      const [w1] = S(lo, 0);
      const [w2] = S(hi, 0);
      ctx.beginPath();
      ctx.moveTo(m, top);
      ctx.lineTo(m, bottom);
      ctx.moveTo(w1, mid);
      ctx.lineTo(b1, mid);
      ctx.moveTo(b2, mid);
      ctx.lineTo(w2, mid);
      ctx.moveTo(w1, mid - cap);
      ctx.lineTo(w1, mid + cap);
      ctx.moveTo(w2, mid - cap);
      ctx.lineTo(w2, mid + cap);
      ctx.stroke();
      ctx.lineWidth = 1.8;
      for (const o of item.outliers) {
        const [ox] = S(o, 0);
        ctx.beginPath();
        ctx.arc(ox, mid, 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // A list of points, or a table: `series` = one entry per y column ({ points, color, style: 'points' | 'lines' | 'both' }),
    // lines joining the points in table order and breaking at a blank cell.
    _drawPoints(ctx, item) {
      const r = item.rowId && item.rowId === this.selected ? 5.5 : 4;
      const series = item.series || [{ points: item.points, color: item.color, style: 'points' }];
      for (const s of series) {
        if (s.style === 'lines' || s.style === 'both') {
          ctx.strokeStyle = s.color;
          ctx.lineWidth = item.rowId && item.rowId === this.selected ? 3.5 : 2.5;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          let open = false;
          for (const [x, y] of s.points) {
            if (!Number.isFinite(x) || !Number.isFinite(y)) {
              open = false;
              continue;
            }
            const [px, py] = this.toScreen(x, y);
            if (open) ctx.lineTo(px, py);
            else ctx.moveTo(px, py);
            open = true;
          }
          ctx.stroke();
        }
        if (s.style === 'lines') continue;
        ctx.fillStyle = s.color;
        for (const [x, y] of s.points) {
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          const [px, py] = this.toScreen(x, y);
          if (px < -r || py < -r || px > this.width + r || py > this.height + r) continue;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // The draggable point under (sx, sy), nearest first: a table point { rowId, col, line, dragX } (series opt in with
    // `drag`) or a point row whose coordinates are sliders { rowId, point: true } (item.drag, 1.46.0).
    _dragTargetAt(sx, sy) {
      if (!this.opts.onPointDrag) return null;
      let best = null;
      for (const item of this.items) {
        if (item.kind === 'point' && item.drag) {
          const [x, y] = item.point;
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          const [px, py] = this.toScreen(x, y);
          const d = Math.hypot(px - sx, py - sy);
          if (d <= 11 && (!best || d < best.d)) best = { d, rowId: item.rowId, point: true };
          continue;
        }
        if (item.kind !== 'points' || !item.series) continue;
        for (const s of item.series) {
          if (!s.drag) continue;
          s.points.forEach(([x, y], line) => {
            if (!Number.isFinite(x) || !Number.isFinite(y)) return;
            const [px, py] = this.toScreen(x, y);
            const d = Math.hypot(px - sx, py - sy);
            if (d <= 9 && (!best || d < best.d)) best = { d, rowId: item.rowId, col: s.col, line, dragX: !!s.dragX };
          });
        }
      }
      return best;
    }

    _drawPoint(ctx, item) {
      const [x, y] = item.point;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const [px, py] = this.toScreen(x, y);
      ctx.fillStyle = item.color;
      if (item.drag) {
        // a point that can be dragged: a soft ring round it (Desmos-style)
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(px, py, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
      this._tag(ctx, `(${InkMath.format(x, 4)}, ${InkMath.format(y, 4)})`, px + 8, py - 8, item.color);
    }

    _drawPOIs(ctx, hover) {
      const pois = this._visiblePOIs();
      const hot = hover && this.hover ? this._poiAt(this.hover[0], this.hover[1]) : null;
      for (const p of pois) {
        const [px, py] = this.toScreen(p.x, p.y);
        const big = (hot && hot.key === p.key) || this.pinned.has(p.key);
        const mine = this.selected && p.owners.includes(this.selected);
        ctx.beginPath();
        ctx.arc(px, py, big ? POI_RADIUS + 1.5 : POI_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = this.theme.poi;
        ctx.globalAlpha = this.selected && !mine ? 0.45 : 1;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = this.theme.bg;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      const placed = (this._placed = []);
      for (const p of pois) {
        if (!this.pinned.has(p.key) && !(hot && hot.key === p.key)) continue;
        const [px, py] = this.toScreen(p.x, p.y);
        const name = p.kinds.map((k) => POI_WORDS[k]).join(', ');
        this._tag(ctx, `(${InkMath.format(p.x, 4)}, ${InkMath.format(p.y, 4)})  ${name}`, px + 9, py - 9, this.theme.poi, placed);
      }
    }

    // A rounded label whose top-left corner sits near (x, y - 20). With `placed` (a list of rectangles already drawn this
    // frame), it tries below the point and to its left as well, so pinned labels of close points don't cover each other.
    _tag(ctx, text, x, y, color, placed) {
      ctx.font = `600 ${FONT}`;
      const w = ctx.measureText(text).width + 12;
      const at = (tx, ty) => [Math.max(4, Math.min(tx, this.width - w - 4)), Math.max(4, ty - 20)];
      let [bx, by] = at(x, y);
      if (placed) {
        const spots = [at(x, y), at(x, y + 38), at(x - w - 18, y), at(x - w - 18, y + 38)];
        const free = spots.find(([sx, sy]) => !placed.some((r) => sx < r.x + r.w && sx + w > r.x && sy < r.y + 20 && sy + 20 > r.y));
        if (free) [bx, by] = free;
        placed.push({ x: bx, y: by, w });
      }
      ctx.fillStyle = this.theme.bg;
      ctx.globalAlpha = 0.94;
      ctx.beginPath();
      ctx.roundRect(bx, by, w, 20, 6);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = this.theme.text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + 6, by + 10);
    }

    // Snap to the nearest curve under the cursor and show its coordinates.
    _drawTrace(ctx) {
      const [sx, sy] = this.hover;
      if (this._poiAt(sx, sy)) return;
      const x = this.toWorld(sx, sy)[0];
      let best = null;
      for (const item of this.items) {
        if (item.kind !== 'graph') continue;
        const y = safe(item.fn, x);
        if (!Number.isFinite(y)) continue;
        const py = this.toScreen(0, y)[1];
        const d = Math.abs(py - sy);
        if (d < 24 && (!best || d < best.d)) best = { d, y, py, color: item.color };
      }
      if (!best) return;
      ctx.fillStyle = best.color;
      ctx.beginPath();
      ctx.arc(sx, best.py, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = this.theme.bg;
      ctx.lineWidth = 2;
      ctx.stroke();
      this._tag(ctx, `(${InkMath.format(x, 4)}, ${InkMath.format(best.y, 4)})`, sx + 10, best.py - 8, best.color);
    }

    // Small JPEG snapshot for the note list.
    thumbnail(size = 240) {
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const ctx = c.getContext('2d');
      const saved = this.view;
      const k = (size / Math.max(1, Math.min(this.width, this.height))) * 0.9;
      this.view = { ...saved, sx: saved.sx * k, sy: saved.sy * k };
      this.render(ctx, size, size, 1, { hover: false, pois: false });
      this.view = saved;
      return c.toDataURL('image/jpeg', 0.8);
    }

    toPNG() {
      const c = document.createElement('canvas');
      c.width = Math.round(this.width * 2);
      c.height = Math.round(this.height * 2);
      this.render(c.getContext('2d'), this.width, this.height, 2, { hover: false });
      return c.toDataURL('image/png');
    }
  }

  GraphView.DEFAULT_OPTIONS = DEFAULT_OPTIONS;
  GraphView.toneFrequency = toneFrequency;
  globalThis.GraphView = GraphView;
})();
