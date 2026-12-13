// Points of interest on the graph: zeros, extrema, y-intercepts, intersections (crossing and touching) of functions y = f(x),
// equations F(x, y) = 0 and curves given by t, for the part of the plane in view. Moved out of GraphView._computePOIs (1.42.0)
// so it can run in a Worker (lib/poi-worker.js) as well as on the page. Pure: no DOM, no canvas.
//
//   InkPOI.compute(items, view, width, height) → [{ x, y, kind, kinds, owners, key }] (at most 400)
//
// items: graph items as GraphView gets them ({ kind: 'graph' | 'implicit' | 'param', fn, rowId, rel, lo, hi, ... }); others are
// ignored. view: { cx, cy, sx, sy } (world centre, pixels per unit); width, height: the canvas in CSS pixels.
(function (root) {
  'use strict';
  if (root.InkPOI) return;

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

  function compute(items, view, width, height) {
    if (!width || !height) return [];
    const xmin = view.cx - width / 2 / view.sx;
    const xmax = view.cx + width / 2 / view.sx;
    const ymin = view.cy - height / 2 / view.sy;
    const ymax = view.cy + height / 2 / view.sy;
    const graphs = items.filter((i) => i.kind === 'graph');
    const implicits = items.filter((i) => i.kind === 'implicit' && i.rel === '=');
    const params = items.filter((i) => i.kind === 'param');
    if (!graphs.length && !implicits.length && !params.length) return [];
    const N = Math.max(40, Math.ceil(width / 2));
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
      const tolX = 3 / view.sx;
      const tolY = 3 / view.sy;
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

    // A jump at x (a piecewise function, floor): the values a hair either side differ by more than a pixel. A sign change or a
    // "maximum" there is the jump, not a point of interest (1.51.0).
    const hair = (xmax - xmin) * 1e-9;
    const jumpAt = (h, x) => {
      const l = h(x - hair);
      const r = h(x + hair);
      return Number.isFinite(l) && Number.isFinite(r) && Math.abs(r - l) * view.sy > 1;
    };
    // A piecewise curve's boundary (`breaks`, 1.54.0) where it isn't continuous: no value there, or the value a hair to either
    // side differs from it by more than a pixel ({x != 4: x - 4, 1} is 1 at 4 and about 0 beside it).
    const brokenAt = (h, b) => {
      const v = h(b);
      if (!Number.isFinite(v)) return true;
      return [h(b - hair), h(b + hair)].some((s) => Number.isFinite(s) && Math.abs(s - v) * view.sy > 1);
    };
    // A zero, crossing or extremum at x that is really such a boundary (within a millionth of the view): not a point of interest.
    // Found when a sample lands exactly on the hole too (the search then compares the hole's value with itself).
    const holeAt = (h, x, breaks) => !!breaks && breaks.some((b) => Math.abs(x - b) <= hair * 1000 && brokenAt(h, b));
    // An extremum is looked for between two samples; one with such a boundary inside is the spike or step there.
    const brokenIn = (h, lo, hi, breaks) => !!breaks && breaks.some((b) => b >= lo && b <= hi && brokenAt(h, b));

    // Sign changes of h on the sample grid → refined roots.
    const roots = (h, vals, kind, owners, yOf, breaks) => {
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
        if (Math.abs(h(x)) > (Math.abs(a) + Math.abs(b)) * 0.5 || jumpAt(h, x) || holeAt(h, x, breaks)) continue;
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
      return Math.abs(F(x, y)) / Math.hypot(gx / view.sx, gy / view.sy);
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
    const vlines = items.filter((it) => it.kind === 'vline' && it.value >= xmin && it.value <= xmax);

    graphs.forEach((g, gi) => {
      const f = (x) => safe(g.fn, x);
      const vals = samples[gi];
      const owners = [g.rowId];
      roots(f, vals, 'zero', owners, () => 0, g.breaks);
      touches(xs, vals, f, (x) => holeAt(f, x, g.breaks) || add(x, 0, 'zero', owners), (x, v) => Math.abs(v) * view.sy);
      // Local extrema from slope sign changes.
      for (let i = 1; i < N; i++) {
        const [a, b, c] = [vals[i - 1], vals[i], vals[i + 1]];
        if (![a, b, c].every(Number.isFinite)) continue;
        const d1 = b - a;
        const d2 = c - b;
        if (Math.abs(d1) + Math.abs(d2) < 1e-12) continue; // flat
        if ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) {
          if (brokenIn(f, xs[i - 1], xs[i + 1], g.breaks)) continue;
        }
        if (d1 > 0 && d2 < 0) {
          const x = golden((t) => -f(t), xs[i - 1], xs[i + 1]);
          if (!jumpAt(f, x) && !holeAt(f, x, g.breaks)) add(x, f(x), 'max', owners);
        } else if (d1 < 0 && d2 > 0) {
          const x = golden(f, xs[i - 1], xs[i + 1]);
          if (!jumpAt(f, x) && !holeAt(f, x, g.breaks)) add(x, f(x), 'min', owners);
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
        const breaks = graphs[i].breaks || graphs[j].breaks ? [...(graphs[i].breaks || []), ...(graphs[j].breaks || [])] : null;
        roots(h, vals, 'intersection', owners, fi, breaks);
        touches(xs, vals, h, (x) => holeAt(h, x, breaks) || add(x, fi(x), 'intersection', owners), (x, v) => Math.abs(v) * view.sy);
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
        const d = 3 / view.sy;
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
            const dx = 3 / view.sx;
            const dy = 3 / view.sy;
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
        return Math.abs(v) / Math.hypot(gx / view.sx, gy / view.sy);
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
          if (!r || Math.hypot(r[0] - x1, r[1] - y1) > reach + 3 / Math.min(view.sx, view.sy)) continue;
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
        touches(ts, scan(ts, h, found), h, found, (t, v) => Math.abs(v) * view.sy);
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
      const closed = self && Math.hypot((A.X[0] - A.X[n]) * view.sx, (A.Y[0] - A.Y[n]) * view.sy) < 1e-6;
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
          if (Math.hypot((x1 - x2) * view.sx, (y1 - y2) * view.sy) > 0.01) continue;
          // it must land near this pair of segments, not on some other crossing
          if (Math.hypot((x1 - (ax0 + u * dax)) * view.sx, (y1 - (ay0 + u * day)) * view.sy) > 4) continue;
          add(x1, y1, 'intersection', owners);
        }
      }
    };
    for (let i = 0; i < curves.length; i++) {
      crossCurves(curves[i], curves[i], [curves[i].p.rowId]);
      for (let j = i + 1; j < curves.length; j++) crossCurves(curves[i], curves[j], [curves[i].p.rowId, curves[j].p.rowId]);
    }
    return out.slice(0, 400);
  }

  root.InkPOI = { compute };
})(typeof globalThis !== 'undefined' ? globalThis : this);
