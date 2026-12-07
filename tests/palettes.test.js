// Every palette, in light and dark, keeps text readable (WCAG AA, 4.5:1): button text on the accent, the accent used as text
// on the page, cards, secondary surfaces and its own tinted background, and the danger colour as text. axe-core found the
// original palettes short of this on 2026-12-07 (white on #2ea043 was 3.37). Not required: accent text on its tint over surface-2
// (about 4.0); the one place that does that, the docs side nav, mixes in the text colour instead (docs.css `.d-nav a.on`).
const test = require('node:test');
const assert = require('node:assert');
require('../shared/palettes.js');
const P = globalThis.InkPalettes;

const rgb = (h) => [(parseInt(h.slice(1), 16) >> 16) & 255, (parseInt(h.slice(1), 16) >> 8) & 255, parseInt(h.slice(1), 16) & 255];
const lum = (h) => rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg, bg, alpha) => '#' + rgb(fg).map((c, i) => Math.round(c * alpha + rgb(bg)[i] * (1 - alpha)).toString(16).padStart(2, '0')).join('');

for (const id of Object.keys(P.PALETTES)) {
  for (const dark of [false, true]) {
    test(`${id} ${dark ? 'dark' : 'light'}: text is readable`, () => {
      const v = P.vars(id, dark);
      const soft = (base) => over(v.accent, base, dark ? 0.18 : 0.12);
      const checks = {
        'button text on accent': ratio(v.accent, v['accent-contrast']),
        'accent on bg': ratio(v.accent, v.bg),
        'accent on surface': ratio(v.accent, v.surface),
        'accent on surface-2': ratio(v.accent, v['surface-2']),
        'accent on its tint over surface': ratio(v.accent, soft(v.surface)),
        'danger on bg': ratio(v.danger, v.bg),
        'danger on surface': ratio(v.danger, v.surface),
        'danger on its tint': ratio(v.danger, over(v.danger, v.surface, 0.12)),
        'text on bg': ratio(v.text, v.bg),
        'muted on bg': ratio(v.muted, v.bg),
        'muted on surface': ratio(v.muted, v.surface),
        'muted on surface-2': ratio(v.muted, v['surface-2']),
        'muted on the accent tint': ratio(v.muted, soft(v.surface)),
        'muted on the accent tint over bg': ratio(v.muted, soft(v.bg)),
      };
      for (const [what, r] of Object.entries(checks)) assert.ok(r >= 4.5, `${what} is ${r.toFixed(2)}:1 (${id} ${dark ? 'dark' : 'light'})`);
    });
  }
}
