// The graph's point-of-interest search, off the page's main thread (1.42.0). A heavy row (a 60-term sum, sin(x y) = 0.5) made
// the page freeze for a quarter of a second each time a pan or zoom settled; here it only delays the dots.
//
// Messages in:  { type: 'rows', key, rows, settings }        the calculator's rows ({ id, text, hidden, table, seed }), evaluated here
//               { type: 'search', id, view, width, height }   InkPOI.compute over the latest rows for that view
// Messages out: { type: 'pois', id, pois } | { type: 'error', id, message }
// Nothing leaves the machine: the worker is a file of the extension and only talks to the page that started it.
/* global importScripts, InkMath, InkPOI */
importScripts('mathlib.js', 'contour.js', 'poi.js');

const KINDS = new Set(['graph', 'implicit', 'param']); // the only kinds the search looks at
let items = [];
let rowsKey = '';

self.onmessage = (e) => {
  const m = e.data || {};
  if (m.type === 'rows') {
    if (m.key === rowsKey) return;
    rowsKey = m.key;
    try {
      const rows = m.rows || [];
      const results = InkMath.evaluate(rows, m.settings || {});
      items = [];
      results.forEach((r, i) => {
        if (KINDS.has(r.kind) && !rows[i].hidden) items.push({ ...r, rowId: rows[i].id });
      });
    } catch (_) {
      items = [];
    }
    return;
  }
  if (m.type === 'search') {
    try {
      self.postMessage({ type: 'pois', id: m.id, pois: InkPOI.compute(items, m.view, m.width, m.height) });
    } catch (err) {
      self.postMessage({ type: 'error', id: m.id, message: String((err && err.message) || err) });
    }
  }
};
