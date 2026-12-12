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

  // Pick a "nice" grid step (1, 2 or 5 × 10^n) close to the target size in world units.
  function niceStep(target) {
    const p = Math.pow(10, Math.floor(Math.log10(target)));
    const m = target / p;
    const step = m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10;
    return { step: step * p, minor: step === 2 ? 4 : 5 };
  }

  // What the keyboard trace calls each kind of item, the names of points of interest, and the box plot's five numbers.
  const KBD_WORDS = { graph: 'graph', vline: 'vertical line', implicit: 'equation', param: 'curve', point: 'point', points: 'points', histogram: 'histogram', boxplot: 'box plot' };
  const POI_WORDS = { zero: 'zero', intersection: 'intersection', max: 'maximum', min: 'minimum', 'y-intercept': 'y-intercept' };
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

  // Root of a continuous f on [a, b] with a sign change.
  function bisect(f, a, b, fa) {
    for (let i = 0; i < 60; i++) {
      const m = (a + b) / 2;
      const fm = f(m);
      if (!Number.isFinite(fm)) return null;
      if (fm === 0) return m;
      if (Math.sign(fm) === Math.sign(fa)) {
        a = m;
        fa = fm;
      } else b = m;
    }
    return (a + b) / 2;
  }

  // Minimum of f on [a, b] (golden-section search).
  function golden(f, a, b) {
    const g = (Math.sqrt(5) - 1) / 2;
    let c = b - g * (b - a);
    let d = a + g * (b - a);
    for (let i = 0; i < 60; i++) {
      if (f(c) < f(d)) b = d;
      else a = c;
      c = b - g * (b - a);
      d = a + g * (b - a);
    }
    return (a + b) / 2;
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
      canvas.addEventListener('keydown', (e) => this._key(e));
      canvas.addEventListener('focus', () => {
        this._focused = true;
        this.announce(this._summary());
        this.requestRender();
      });
      canvas.addEventListener('blur', () => {
        this._focused = false;
        this.requestRender();
      });
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(canvas);
      this.resize();
    }

    // ---------- state ----------

    setItems(items) {
      this.items = items;
      this._poiDirty = true;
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
        this.opts.onPointDrag({ rowId: d.rowId, col: d.col, line: d.line, x: d.dragX ? x : null, y, stepX, stepY });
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
        return pts.map((p, i) => ({ p, text: `point ${i + 1} of ${pts.length}` }));
      }
      if (item.kind === 'histogram') return item.bins.map(([x0, c]) => ({ p: [x0 + item.width / 2, c], text: `bar ${InkMath.format(x0, 4)} to ${InkMath.format(x0 + item.width, 4)}: ${c}`, bare: true }));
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
      if (item.kind === 'point') return { at: item.point, text: `(${f(item.point[0])}, ${f(item.point[1])})` };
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

    _kbdStep() {
      const g = niceStep(90 / this.view.sx);
      return g.step / g.minor;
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
        return say(`${this._itemName(item)}, ${items.indexOf(item) + 1} of ${items.length}. ${spot.text}`);
      }
      const k = this.kbd;
      const dir = key === 'ArrowLeft' || key === 'PageUp' || key === '[' || key === 'Home' ? -1 : 1;
      const entries = this._kbdEntries(item);
      if (key === 'Enter' || key === ' ') {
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
          const g = niceStep(90 / this.view.sy);
          const step = g.step / g.minor;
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

    _computePOIs() {
      this._poiDirty = false;
      this.pois = [];
      if (this.options.poi === 'off' || !this.width) return;
      const { xmin, xmax, ymin, ymax } = this.bounds();
      const graphs = this.items.filter((i) => i.kind === 'graph');
      const implicits = this.items.filter((i) => i.kind === 'implicit' && i.rel === '=');
      const params = this.items.filter((i) => i.kind === 'param');
      if (!graphs.length && !implicits.length && !params.length) return;
      const N = Math.max(40, Math.ceil(this.width / 2));
      const xs = [];
      for (let i = 0; i <= N; i++) xs.push(xmin + ((xmax - xmin) * i) / N);
      const samples = graphs.map((g) => xs.map((x) => safe(g.fn, x)));
      const pad = (ymax - ymin) * 0.02;
      const out = [];
      const add = (x, y, kind, owners) => {
        if (!Number.isFinite(x) || !Number.isFinite(y) || y < ymin - pad || y > ymax + pad) return;
        // rounding noise like -1.1e-16, and a minimum found to 1.5e-8 (the golden-section limit), read as 0: far below a pixel
        if (Math.abs(x) < (xmax - xmin) * 1e-7) x = 0;
        if (Math.abs(y) < (ymax - ymin) * 1e-7) y = 0;
        // A point already found within 3 px (a root found from both sides, the top of a circle that is also its
        // y-intercept) is the same point: it gains the new kind and owners instead of a second dot.
        const tolX = 3 / this.view.sx;
        const tolY = 3 / this.view.sy;
        const same = out.find((p) => Math.abs(p.x - x) < tolX && Math.abs(p.y - y) < tolY);
        if (same) {
          // a y-intercept is exactly at x = 0 and a zero at y = 0: keep that rather than the merged point's search noise
          if (kind === 'y-intercept') same.x = 0;
          if (kind === 'zero') same.y = 0;
          if (!same.kinds.includes(kind)) same.kinds.push(kind);
          for (const o of owners) if (!same.owners.includes(o)) same.owners.push(o);
          return;
        }
        out.push({ x, y, kind, kinds: [kind], owners: [...owners], key: `${kind}:${owners.join(',')}:${x.toPrecision(6)},${y.toPrecision(6)}` }); // y too: a circle meets x² = y² at (2.1, ±2.1)
      };

      // Sign changes of h on the sample grid → refined roots.
      const roots = (h, vals, kind, owners, yOf) => {
        for (let i = 0; i < N; i++) {
          const a = vals[i];
          const b = vals[i + 1];
          if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
          if (a === 0) {
            if (b !== 0 && vals[i - 1] !== 0) add(xs[i], yOf(xs[i]), kind, owners); // a run of zeros: the curve lies on the line
            continue;
          }
          if (Math.sign(a) === Math.sign(b) || b === 0) continue;
          const x = bisect(h, xs[i], xs[i + 1], a);
          if (x === null) continue;
          // Reject asymptotes like tan(x) or 1/x: a real root has a small residual.
          if (Math.abs(h(x)) > (Math.abs(a) + Math.abs(b)) * 0.5) continue;
          add(x, yOf(x), kind, owners);
        }
      };

      // Helpers shared by the searches below.
      // `pxDist(F, x, y)`: how far (x, y) is from the curve F = 0, in pixels (first order: |F| / |∇F| in screen units).
      const ex = (xmax - xmin) * 1e-7;
      const ey = (ymax - ymin) * 1e-7;
      const grad = (F, x, y) => [(F(x + ex, y) - F(x - ex, y)) / (2 * ex), (F(x, y + ey) - F(x, y - ey)) / (2 * ey)];
      const pxDist = (F, x, y) => {
        const [gx, gy] = grad(F, x, y);
        return Math.abs(F(x, y)) / Math.hypot(gx / this.view.sx, gy / this.view.sy);
      };
      // Newton's method on two equations P = Q = 0 from (x, y); null when the Jacobian is singular.
      const span = Math.max(xmax - xmin, ymax - ymin);
      const newton2 = (P, Q, x, y, keep) => {
        const e = span * 1e-5;
        for (let it = 0; it < 10; it++) {
          if (keep && !keep(x, y)) return null; // wandered off the region it was started for
          const p0 = P(x, y);
          const q0 = Q(x, y);
          if (!Number.isFinite(p0) || !Number.isFinite(q0)) return null;
          const px = (P(x + e, y) - P(x - e, y)) / (2 * e);
          const py = (P(x, y + e) - P(x, y - e)) / (2 * e);
          const qx = (Q(x + e, y) - Q(x - e, y)) / (2 * e);
          const qy = (Q(x, y + e) - Q(x, y - e)) / (2 * e);
          const det = px * qy - py * qx;
          if (!Number.isFinite(det) || Math.abs(det) <= 1e-12 * (Math.abs(px) + Math.abs(py)) * (Math.abs(qx) + Math.abs(qy))) return null;
          const dx = (p0 * qy - py * q0) / det;
          const dy = (px * q0 - p0 * qx) / det;
          x -= dx;
          y -= dy;
          if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
          if (Math.abs(dx) + Math.abs(dy) < span * 1e-14) break;
        }
        return [x, y];
      };
      // Touches without a sign change (x^2 on the x-axis, a tangent line): a local minimum of |h| on the grid whose
      // refined value is under 0.05 px away (`px(t, h(t))` turns a value of h into pixels).
      const touches = (grid, vals, h, found, px) => {
        for (let i = 1; i < grid.length - 1; i++) {
          const [a, b, c] = [vals[i - 1], vals[i], vals[i + 1]];
          if (![a, b, c].every(Number.isFinite) || b === 0) continue;
          const [A, B, C] = [Math.abs(a), Math.abs(b), Math.abs(c)];
          // a strict dip (not a flat stretch: a constant like F(x, 0) = -0.5 would refine at every sample)
          if (B <= A && B <= C && (B < A || B < C) && Math.sign(a) === Math.sign(b) && Math.sign(b) === Math.sign(c)) {
            const t = golden((s) => Math.abs(h(s)), grid[i - 1], grid[i + 1]);
            const v = h(t);
            if (Number.isFinite(v) && px(t, v) < 0.05) found(t);
          }
        }
      };
      const vlines = this.items.filter((it) => it.kind === 'vline' && it.value >= xmin && it.value <= xmax);

      graphs.forEach((g, gi) => {
        const f = (x) => safe(g.fn, x);
        const vals = samples[gi];
        const owners = [g.rowId];
        roots(f, vals, 'zero', owners, () => 0);
        touches(xs, vals, f, (x) => add(x, 0, 'zero', owners), (x, v) => Math.abs(v) * this.view.sy);
        // Local extrema from slope sign changes.
        for (let i = 1; i < N; i++) {
          const [a, b, c] = [vals[i - 1], vals[i], vals[i + 1]];
          if (![a, b, c].every(Number.isFinite)) continue;
          const d1 = b - a;
          const d2 = c - b;
          if (Math.abs(d1) + Math.abs(d2) < 1e-12) continue; // flat
          if (d1 > 0 && d2 < 0) {
            const x = golden((t) => -f(t), xs[i - 1], xs[i + 1]);
            add(x, f(x), 'max', owners);
          } else if (d1 < 0 && d2 > 0) {
            const x = golden(f, xs[i - 1], xs[i + 1]);
            add(x, f(x), 'min', owners);
          }
        }
        // y-intercept
        if (xmin <= 0 && xmax >= 0) add(0, f(0), 'y-intercept', owners);
      });

      // Intersections between each pair of curves, crossing or touching.
      for (let i = 0; i < graphs.length; i++) {
        for (let j = i + 1; j < graphs.length; j++) {
          const fi = (x) => safe(graphs[i].fn, x);
          const fj = (x) => safe(graphs[j].fn, x);
          const h = (x) => fi(x) - fj(x);
          const vals = samples[i].map((v, k) => v - samples[j][k]);
          if (vals.every((v) => !Number.isFinite(v) || Math.abs(v) < 1e-12)) continue; // same curve
          const owners = [graphs[i].rowId, graphs[j].rowId];
          roots(h, vals, 'intersection', owners, fi);
          touches(xs, vals, h, (x) => add(x, fi(x), 'intersection', owners), (x, v) => Math.abs(v) * this.view.sy);
        }
        // Curve × vertical line
        for (const v of vlines) add(v.value, safe(graphs[i].fn, v.value), 'intersection', [graphs[i].rowId, v.rowId]);
      }
      // Equations and curves given by t: where they cross the axes, and (equations) where they cross a graph y = f(x).
      // `scan` finds the sign changes of h along a grid and refines each one.
      const scan = (grid, h, found) => {
        const vals = grid.map(h);
        for (let i = 0; i < grid.length - 1; i++) {
          const a = vals[i];
          const b = vals[i + 1];
          if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
          if (a === 0) {
            if (b !== 0 && vals[i - 1] !== 0) found(grid[i]); // a run of zeros is a curve lying along the line, not a crossing
            continue;
          }
          if (Math.sign(a) === Math.sign(b) || b === 0) continue;
          const r = bisect(h, grid[i], grid[i + 1], a);
          if (r === null || Math.abs(h(r)) > (Math.abs(a) + Math.abs(b)) * 0.5) continue; // not a pole
          found(r);
        }
        return vals;
      };
      const ys = Array.from({ length: N + 1 }, (_, i) => ymin + ((ymax - ymin) * i) / N);
      const num = (c) => (x, y) => {
        try {
          const v = c.fn(x, y);
          return Number.isFinite(v) ? v : NaN;
        } catch (_) {
          return NaN;
        }
      };
      // Contour segments of each equation, [x1, y1, x2, y2, ...], computed once.
      const bnd = { x0: xmin, x1: xmax, y0: ymin, y1: ymax };
      const G = 120;
      const segCache = new Map();
      const segsOf = (c) => {
        if (!segCache.has(c)) segCache.set(c, globalThis.InkContour ? globalThis.InkContour.segments(num(c), bnd, G, G) : []);
        return segCache.get(c);
      };
      for (const c of implicits) {
        const F = num(c);
        const owners = [c.rowId];
        // Top and bottom of the curve: where it runs level (∂F/∂x = 0 with ∂F/∂y ≠ 0). ∂F/∂x changes sign along a contour
        // segment there; Newton on (F, ∂F/∂x) refines it, and y'' = -Fxx / Fy says which one it is.
        const Fx = (x, y) => (F(x + ex, y) - F(x - ex, y)) / (2 * ex);
        const segs = segsOf(c);
        for (let k = 0; k + 3 < segs.length; k += 4) {
          const [x1, y1, x2, y2] = [segs[k], segs[k + 1], segs[k + 2], segs[k + 3]];
          const a = Fx(x1, y1);
          const b = Fx(x2, y2);
          if (!Number.isFinite(a) || !Number.isFinite(b) || a * b > 0 || a === b) continue;
          const t = a / (a - b);
          const r = newton2(F, Fx, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
          if (!r) continue;
          const [x, y] = r;
          if (Math.hypot(x - x1, y - y1) > Math.hypot(x2 - x1, y2 - y1) * 2 + span * 1e-6) continue;
          const [gx, gy] = grad(F, x, y);
          if (!(Math.abs(gx) < 1e-5 * Math.abs(gy)) || !(pxDist(F, x, y) < 0.01)) continue; // not level, or off the curve
          // A singular point (where branches cross, like the folium's corner) has a vanishing gradient that is much
          // larger 3 px away; its y'' means nothing, so skip it.
          const d = 3 / this.view.sy;
          const around = Math.max(Math.hypot(...grad(F, x, y + d)), Math.hypot(...grad(F, x, y - d)));
          if (!(Math.abs(gy) > 0.1 * around)) continue;
          const e2 = span * 1e-5;
          const curv = -((Fx(x + e2, y) - Fx(x - e2, y)) / (2 * e2)) / gy;
          if (!Number.isFinite(curv) || Math.abs(curv) * span < 1e-6) continue; // flat or an inflection
          add(x, y, curv < 0 ? 'max' : 'min', owners);
        }
        // Where the curve crosses itself (x^2 = y^2 at the origin, the folium's corner): a saddle of F that lies on F = 0.
        // Cells of a 40x40 grid where F, Fx and Fy all change sign seed Newton on ∇F = 0 (gradient and Hessian from one
        // 3x3 stencil). Kept when F there is tiny next to F 3 px away and the Hessian is clearly indefinite (a cusp or an
        // isolated point is not a crossing). Newton gives up when it leaves the cell, or when F is not heading to 0 (a
        // critical point off the curve, like the ridges of sin(x y)).
        {
          const K = 40;
          const fv = [];
          const gx = [];
          const gy = [];
          for (let i = 0; i <= K; i++) {
            for (let j = 0; j <= K; j++) {
              const x = xmin + ((xmax - xmin) * i) / K;
              const y = ymin + ((ymax - ymin) * j) / K;
              const [a, b] = grad(F, x, y);
              fv.push(F(x, y));
              gx.push(a);
              gy.push(b);
            }
          }
          const spans0 = (v) => Math.min(...v) <= 0 && Math.max(...v) >= 0;
          const hs = span * 1e-4;
          const saddle = (x, y, inCell, scale) => {
            for (let it = 0; it < 12; it++) {
              const f = (dx, dy) => F(x + dx * hs, y + dy * hs);
              const f00 = F(x, y);
              const [fp0, fm0, f0p, f0m] = [f(1, 0), f(-1, 0), f(0, 1), f(0, -1)];
              const fx = (fp0 - fm0) / (2 * hs);
              const fy = (f0p - f0m) / (2 * hs);
              const fxx = (fp0 - 2 * f00 + fm0) / (hs * hs);
              const fyy = (f0p - 2 * f00 + f0m) / (hs * hs);
              const fxy = (f(1, 1) - f(1, -1) - f(-1, 1) + f(-1, -1)) / (4 * hs * hs);
              const det = fxx * fyy - fxy * fxy;
              if (!Number.isFinite(det) || det === 0) return null;
              const dx = (fyy * fx - fxy * fy) / det;
              const dy = (fxx * fy - fxy * fx) / det;
              if (Math.abs(dx) + Math.abs(dy) < span * 1e-13) return [x, y, fxx, fyy, fxy];
              x -= dx;
              y -= dy;
              if (!inCell(x, y) || (it >= 3 && !(Math.abs(F(x, y)) < 1e-3 * scale))) return null;
            }
            return null;
          };
          for (let i = 0; i < K; i++) {
            for (let j = 0; j < K; j++) {
              const ids = [i * (K + 1) + j, i * (K + 1) + j + 1, (i + 1) * (K + 1) + j, (i + 1) * (K + 1) + j + 1];
              const cf = ids.map((k) => fv[k]);
              const cx = ids.map((k) => gx[k]);
              const cy = ids.map((k) => gy[k]);
              if (![...cf, ...cx, ...cy].every(Number.isFinite) || !spans0(cf) || !spans0(cx) || !spans0(cy)) continue;
              const x0 = xmin + ((xmax - xmin) * (i + 0.5)) / K;
              const y0 = ymin + ((ymax - ymin) * (j + 0.5)) / K;
              const inCell = (x, y) => Math.abs(x - x0) <= (xmax - xmin) / K && Math.abs(y - y0) <= (ymax - ymin) / K;
              const r = saddle(x0, y0, inCell, Math.max(...cf.map(Math.abs)));
              if (!r) continue;
              const [x, y, fxx, fyy, fxy] = r;
              const dx = 3 / this.view.sx;
              const dy = 3 / this.view.sy;
              const around = Math.max(Math.abs(F(x + dx, y)), Math.abs(F(x - dx, y)), Math.abs(F(x, y + dy)), Math.abs(F(x, y - dy)));
              if (!(Math.abs(F(x, y)) <= 1e-6 * around)) continue;
              if (!(fxx * fyy - fxy * fxy < -1e-3 * (fxx * fxx + fyy * fyy + fxy * fxy))) continue;
              add(x, y, 'intersection', owners);
            }
          }
        }
        const near = (pointAt) => (s, v) => {
          const [x, y] = pointAt(s);
          const [gx, gy] = grad(F, x, y);
          return Math.abs(v) / Math.hypot(gx / this.view.sx, gy / this.view.sy);
        };
        const ax = scan(xs, (x) => F(x, 0), (x) => add(x, 0, 'zero', owners));
        touches(xs, ax, (x) => F(x, 0), (x) => add(x, 0, 'zero', owners), near((x) => [x, 0]));
        if (xmin <= 0 && xmax >= 0) {
          const ay = scan(ys, (y) => F(0, y), (y) => add(0, y, 'y-intercept', owners));
          touches(ys, ay, (y) => F(0, y), (y) => add(0, y, 'y-intercept', owners), near((y) => [0, y]));
        }
        for (const v of vlines) {
          const h = (y) => F(v.value, y);
          const found = (y) => add(v.value, y, 'intersection', [c.rowId, v.rowId]);
          touches(ys, scan(ys, h, found), h, found, near((y) => [v.value, y]));
        }
        for (const g of graphs) {
          const fy = (x) => safe(g.fn, x);
          const h = (x) => {
            const y = fy(x);
            return Number.isFinite(y) ? F(x, y) : NaN;
          };
          const found = (x) => add(x, fy(x), 'intersection', [c.rowId, g.rowId]);
          touches(xs, scan(xs, h, found), h, found, near((x) => [x, fy(x)]));
        }
      }
      // Two equations cross where the first one's contour segments change sign of the second; refine with Newton on (F, G) = 0.
      // Where they touch instead (parallel gradients, no sign change), Newton on (F, Fx·Hy − Fy·Hx) finds the touching point.
      for (let i = 0; i < implicits.length - 1; i++) {
        const F = num(implicits[i]);
        const segs = segsOf(implicits[i]);
        for (let j = i + 1; j < implicits.length; j++) {
          const H = num(implicits[j]);
          const owners = [implicits[i].rowId, implicits[j].rowId];
          const cross = (x, y) => {
            const [fx, fy] = grad(F, x, y);
            const [hx, hy] = grad(H, x, y);
            return fx * hy - fy * hx;
          };
          for (let k = 0; k + 3 < segs.length; k += 4) {
            const [x1, y1, x2, y2] = [segs[k], segs[k + 1], segs[k + 2], segs[k + 3]];
            const h1 = H(x1, y1);
            const h2 = H(x2, y2);
            if (!Number.isFinite(h1) || !Number.isFinite(h2)) continue;
            const reach = Math.hypot(x2 - x1, y2 - y1) * 2 + 1e-9;
            const tiny = (x, y) => Math.abs(F(x, y)) < 1e-6 * (1 + Math.abs(x) + Math.abs(y)) && Math.abs(H(x, y)) < 1e-6 * (1 + Math.abs(x) + Math.abs(y));
            if (!(Math.sign(h1) === Math.sign(h2) && h1 !== 0)) {
              const t = h1 === h2 ? 0.5 : h1 / (h1 - h2);
              const r = newton2(F, H, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
              // keep it only if it landed back inside this segment's neighbourhood and both residuals are tiny
              if (r && Math.hypot(r[0] - x1, r[1] - y1) <= reach && tiny(r[0], r[1])) {
                add(r[0], r[1], 'intersection', owners);
                continue;
              }
            }
            // within a pixel and a half of the other curve: maybe a touch
            if (!(pxDist(H, x1, y1) < 1.5)) continue;
            const r = newton2(F, cross, x1, y1);
            if (!r || Math.hypot(r[0] - x1, r[1] - y1) > reach + 3 / Math.min(this.view.sx, this.view.sy)) continue;
            if (pxDist(F, r[0], r[1]) < 0.01 && pxDist(H, r[0], r[1]) < 0.05) add(r[0], r[1], 'intersection', owners);
          }
        }
      }
      // Curves given by t, sampled at 800 steps over their range; X/Y hold the samples for the crossing search below.
      const curves = params.map((p) => {
        const T = 800;
        const ts = Array.from({ length: T + 1 }, (_, i) => p.lo + ((p.hi - p.lo) * i) / T);
        const at = (t) => {
          try {
            const [x, y] = p.fn(t);
            return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : [NaN, NaN];
          } catch (_) {
            return [NaN, NaN];
          }
        };
        const X = new Float64Array(T + 1);
        const Y = new Float64Array(T + 1);
        ts.forEach((t, i) => ([X[i], Y[i]] = at(t)));
        return { p, ts, at, X, Y };
      });
      for (const { p, ts, at, Y } of curves) {
        const T = ts.length - 1;
        const owners = [p.rowId];
        // Top and bottom: y(t) turns round.
        for (let i = 1; i < T; i++) {
          const [a, b, c] = [Y[i - 1], Y[i], Y[i + 1]];
          if (![a, b, c].every(Number.isFinite)) continue;
          const d1 = b - a;
          const d2 = c - b;
          if (d1 > 0 && d2 < 0) {
            const t = golden((s) => -at(s)[1], ts[i - 1], ts[i + 1]);
            add(...at(t), 'max', owners);
          } else if (d1 < 0 && d2 > 0) {
            const t = golden((s) => at(s)[1], ts[i - 1], ts[i + 1]);
            add(...at(t), 'min', owners);
          }
        }
        scan(ts, (t) => at(t)[1], (t) => add(at(t)[0], 0, 'zero', owners));
        scan(ts, (t) => at(t)[0], (t) => add(0, at(t)[1], 'y-intercept', owners));
        // Crossing (or touching) function graphs, equations and x = c rows: sign changes of a function of t.
        for (const g of graphs) {
          const h = (t) => {
            const [x, y] = at(t);
            return y - safe(g.fn, x);
          };
          const found = (t) => add(...at(t), 'intersection', [p.rowId, g.rowId]);
          touches(ts, scan(ts, h, found), h, found, (t, v) => Math.abs(v) * this.view.sy);
        }
        for (const c of implicits) {
          const F = num(c);
          const h = (t) => F(...at(t));
          const found = (t) => add(...at(t), 'intersection', [p.rowId, c.rowId]);
          touches(ts, scan(ts, h, found), h, found, (t) => pxDist(F, ...at(t)));
        }
        for (const v of vlines) scan(ts, (t) => at(t)[0] - v.value, (t) => add(v.value, at(t)[1], 'intersection', [p.rowId, v.rowId]));
      }
      // Two curves given by t (or one with itself) cross where their sampled polylines do; Newton on
      // (x₁(t) − x₂(s), y₁(t) − y₂(s)) refines it. Nearly parallel tangents at the answer (a curve retracing itself) are skipped.
      const crossCurves = (A, B, owners) => {
        const self = A === B;
        const n = A.ts.length - 1;
        const m = B.ts.length - 1;
        const dtA = (A.ts[n] - A.ts[0]) / n;
        const dtB = (B.ts[m] - B.ts[0]) / m;
        const closed = self && Math.hypot((A.X[0] - A.X[n]) * this.view.sx, (A.Y[0] - A.Y[n]) * this.view.sy) < 1e-6;
        const d = (C, t, h) => {
          const [x1, y1] = C.at(t + h);
          const [x0, y0] = C.at(t - h);
          return [(x1 - x0) / (2 * h), (y1 - y0) / (2 * h)];
        };
        for (let i = 0; i < n; i++) {
          const ax0 = A.X[i];
          const ay0 = A.Y[i];
          const dax = A.X[i + 1] - ax0;
          const day = A.Y[i + 1] - ay0;
          if (!Number.isFinite(dax) || !Number.isFinite(day)) continue;
          const lox = Math.min(ax0, ax0 + dax);
          const hix = Math.max(ax0, ax0 + dax);
          const loy = Math.min(ay0, ay0 + day);
          const hiy = Math.max(ay0, ay0 + day);
          for (let j = self ? i + 2 : 0; j < m; j++) {
            if (closed && i === 0 && j === m - 1) continue; // the closing point of a loop, not a crossing
            const bx0 = B.X[j];
            const by0 = B.Y[j];
            const bx1 = B.X[j + 1];
            const by1 = B.Y[j + 1];
            if (!(Math.max(bx0, bx1) >= lox && Math.min(bx0, bx1) <= hix && Math.max(by0, by1) >= loy && Math.min(by0, by1) <= hiy)) continue;
            const dbx = bx1 - bx0;
            const dby = by1 - by0;
            const den = dax * dby - day * dbx;
            if (!den) continue;
            const u = ((bx0 - ax0) * dby - (by0 - ay0) * dbx) / den;
            const v = ((bx0 - ax0) * day - (by0 - ay0) * dax) / den;
            if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) continue;
            let t = A.ts[i] + u * dtA;
            let s = B.ts[j] + v * dtB;
            let ok = false;
            for (let it = 0; it < 8; it++) {
              const [x1, y1] = A.at(t);
              const [x2, y2] = B.at(s);
              const gx = x1 - x2;
              const gy = y1 - y2;
              const [xt, yt] = d(A, t, dtA * 1e-3);
              const [xs, ys] = d(B, s, dtB * 1e-3);
              const det = xs * yt - xt * ys;
              if (!(Math.abs(det) > 1e-4 * Math.hypot(xt, yt) * Math.hypot(xs, ys))) break;
              const st = (xs * gy - gx * ys) / det;
              const ss = (xt * gy - yt * gx) / det;
              t -= st;
              s -= ss;
              if (!Number.isFinite(t) || !Number.isFinite(s)) break;
              if (Math.abs(st) < dtA * 1e-9 && Math.abs(ss) < dtB * 1e-9) {
                ok = true;
                break;
              }
            }
            if (!ok || t < A.ts[0] || t > A.ts[n] || s < B.ts[0] || s > B.ts[m] || (self && Math.abs(t - s) < 2 * dtA)) continue;
            const [x1, y1] = A.at(t);
            const [x2, y2] = B.at(s);
            if (Math.hypot((x1 - x2) * this.view.sx, (y1 - y2) * this.view.sy) > 0.01) continue;
            // it must land near this pair of segments, not on some other crossing
            if (Math.hypot((x1 - (ax0 + u * dax)) * this.view.sx, (y1 - (ay0 + u * day)) * this.view.sy) > 4) continue;
            add(x1, y1, 'intersection', owners);
          }
        }
      };
      for (let i = 0; i < curves.length; i++) {
        crossCurves(curves[i], curves[i], [curves[i].p.rowId]);
        for (let j = i + 1; j < curves.length; j++) crossCurves(curves[i], curves[j], [curves[i].p.rowId, curves[j].p.rowId]);
      }
      this.pois = out.slice(0, 400);
    }

    _visiblePOIs() {
      // While a drag or wheel zoom is moving the view, keep the points found before (they are in world coordinates, so
      // they still sit on their curves) and search again once it settles: the search can take tens of ms per frame.
      const moving = (this.dragging && this.dragging.moved) || this._zooming;
      if (this._poiDirty && !(moving && this.pois.length)) this._computePOIs();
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
      for (const item of this.items) if (item.kind === 'implicit' && item.rel !== '=') this._drawRegion(ctx, item); // shading under the lines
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

    _drawCurve(ctx, item) {
      const { width, height } = this;
      ctx.strokeStyle = item.color;
      ctx.lineWidth = item.rowId && item.rowId === this.selected ? 4 : 2.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      let pen = false;
      let prevY = null;
      const ys = this._memo(item, 'curve', '', () => {
        const out = new Float64Array(width + 3);
        for (let px = -1; px <= width + 1; px += 1) out[px + 1] = safe(item.fn, this.toWorld(px, 0)[0]);
        return out;
      });
      for (let px = -1; px <= width + 1; px += 1) {
        const y = ys[px + 1];
        if (!Number.isFinite(y)) {
          pen = false;
          prevY = null;
          continue;
        }
        const py = this.toScreen(0, y)[1];
        // Break on asymptotes so tan(x) doesn't draw vertical lines.
        if (prevY !== null && Math.abs(py - prevY) > height * 2) pen = false;
        const cy = Math.max(-height * 4, Math.min(height * 5, py));
        if (pen) ctx.lineTo(px, cy);
        else ctx.moveTo(px, cy);
        pen = true;
        prevY = py;
      }
      ctx.stroke();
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
      const cell = (this.dragging && this.dragging.moved) || this._zooming ? CELL * 2 : CELL;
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

    // The draggable table point under (sx, sy), nearest first: { rowId, col, line, dragX }; series opt in with `drag`.
    _dragTargetAt(sx, sy) {
      if (!this.opts.onPointDrag) return null;
      let best = null;
      for (const item of this.items) {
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
  globalThis.GraphView = GraphView;
})();
