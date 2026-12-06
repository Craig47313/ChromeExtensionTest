// Contours of a function of two variables, for implicit equations (x^2 + y^2 = 1) and inequalities (y > x^2) on the graph.
//
//   InkContour.segments(fn, bounds, nx, ny)       the curve fn(x, y) = 0 as line segments [x1, y1, x2, y2, ...] in world coordinates
//   InkContour.region(fn, test, bounds, nx, ny)   runs of grid cells where test(fn(x, y)) is true: [[row, firstCol, lastCol], ...]
//
// `bounds` is { x0, x1, y0, y1 } in world coordinates and the grid has nx by ny cells. Pure functions, no canvas: unit tested.
//
// Marching squares with linear interpolation along each cell edge. Two guards keep the picture honest:
//  - a cell with a corner where fn is not a finite number is skipped (outside the domain, a pole);
//  - a sign change that is really a pole (1/x jumping from -inf to +inf) is rejected: a true root has a mid-edge value no bigger
//    than the edge's ends, a pole has a huge or non-finite one.
(function (root) {
  'use strict';

  const num = (fn, x, y) => {
    try {
      const v = fn(x, y);
      return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
    } catch (_) {
      return NaN;
    }
  };

  // Which edges (0 bottom, 1 right, 2 top, 3 left) each corner pattern joins. Bit 0 = bottom-left, 1 = bottom-right,
  // 2 = top-right, 3 = top-left corner is positive. The two saddle cases (5, 10) are resolved by the centre value.
  const PAIRS = {
    1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 6: [[0, 2]], 7: [[3, 2]],
    8: [[3, 2]], 9: [[0, 2]], 11: [[1, 2]], 12: [[3, 1]], 13: [[0, 1]], 14: [[3, 0]],
  };

  function segments(fn, bounds, nx, ny) {
    const { x0, x1, y0, y1 } = bounds;
    const dx = (x1 - x0) / nx;
    const dy = (y1 - y0) / ny;
    const w = nx + 1;
    const vals = new Float64Array(w * (ny + 1));
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) vals[j * w + i] = num(fn, x0 + i * dx, y0 + j * dy);

    // The point on the edge between two corners where fn crosses zero, or null if it doesn't (or it is a pole).
    const cross = (va, vb, xa, ya, xb, yb) => {
      if (!(va > 0 !== vb > 0)) return null;
      const m = num(fn, (xa + xb) / 2, (ya + yb) / 2);
      if (!Number.isFinite(m) || Math.abs(m) > 2 * Math.max(Math.abs(va), Math.abs(vb))) return null;
      const t = va / (va - vb);
      return [xa + (xb - xa) * t, ya + (yb - ya) * t];
    };

    const out = [];
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = vals[j * w + i];
        const b = vals[j * w + i + 1];
        const c = vals[(j + 1) * w + i + 1];
        const d = vals[(j + 1) * w + i];
        if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d))) continue;
        let idx = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0);
        if (idx === 0 || idx === 15) continue;
        const xa = x0 + i * dx;
        const ya = y0 + j * dy;
        const xb = xa + dx;
        const yb = ya + dy;
        let pairs = PAIRS[idx];
        if (!pairs) {
          const centre = (a + b + c + d) / 4 > 0;
          // 5: a and c positive. If the centre is positive they join, so b and d are cut off; otherwise a and c are.
          if (idx === 5) pairs = centre ? [[0, 1], [3, 2]] : [[3, 0], [1, 2]];
          else pairs = centre ? [[3, 0], [1, 2]] : [[0, 1], [3, 2]]; // 10
        }
        const edge = [
          () => cross(a, b, xa, ya, xb, ya), // bottom
          () => cross(b, c, xb, ya, xb, yb), // right
          () => cross(d, c, xa, yb, xb, yb), // top
          () => cross(a, d, xa, ya, xa, yb), // left
        ];
        for (const [e1, e2] of pairs) {
          const p = edge[e1]();
          const q = edge[e2]();
          if (p && q) out.push(p[0], p[1], q[0], q[1]);
        }
      }
    }
    return out;
  }

  // Cells whose centre satisfies `test(value)`, merged into horizontal runs so a big region is a few rectangles.
  function region(fn, test, bounds, nx, ny) {
    const { x0, x1, y0, y1 } = bounds;
    const dx = (x1 - x0) / nx;
    const dy = (y1 - y0) / ny;
    const runs = [];
    for (let j = 0; j < ny; j++) {
      let start = -1;
      for (let i = 0; i <= nx; i++) {
        let on = false;
        if (i < nx) {
          const v = num(fn, x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dy);
          on = Number.isFinite(v) && test(v);
        }
        if (on && start < 0) start = i;
        else if (!on && start >= 0) {
          runs.push([j, start, i - 1]);
          start = -1;
        }
      }
    }
    return runs;
  }

  // How far (in world units) the point is from the curve fn = 0, to first order: |f| / |grad f|. Infinity where it can't be told.
  function distance(fn, x, y, h = 1e-4) {
    const f = num(fn, x, y);
    if (!Number.isFinite(f)) return Infinity;
    const gx = (num(fn, x + h, y) - num(fn, x - h, y)) / (2 * h);
    const gy = (num(fn, x, y + h) - num(fn, x, y - h)) / (2 * h);
    const g = Math.hypot(gx, gy);
    if (!Number.isFinite(g) || g === 0) return Infinity;
    return Math.abs(f) / g;
  }

  root.InkContour = { segments, region, distance };
  if (typeof module !== 'undefined') module.exports = root.InkContour;
})(typeof self !== 'undefined' ? self : globalThis);
