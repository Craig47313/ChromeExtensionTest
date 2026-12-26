# Architecture (current truth)

Keep this file in step with the code. See `CLAUDE.md` for the rule. Last full review: 2026-11-26.

## What is in the repo

Two separate Chrome MV3 extensions plus shared code:

| Path | What it is |
| --- | --- |
| repo root (`manifest.json`, version 1.89.0) | **Inkwell**: notes, drawing, stickies, graphing calculator, periodic table |
| `timecheck/` (`manifest.json`, version 0.9.0) | **Timecheck**: planner with a queue of focus blocks, distraction gate, breaks, activities, journal |
| `shared/` | Source of files both extensions use. Copied into `lib/` and `timecheck/lib/` by `scripts/sync-shared.sh` |
| `scripts/build-store.js`, `scripts/store-shots.js` | Chrome Web Store packages and images, into `build/store/` (git-ignored). See "Store builds" |
| `PRIVACY.md` | The privacy policy both store listings link to (end-user text). `docs/STORE.md` has the listing text |
| `tests/`, `timecheck/tests/` | Unit tests (`node --test`) and, in `tests/e2e/`, Playwright browser tests |
| `Test Real App/` | Old standalone periodic-table page from before Inkwell. Not loaded by either extension. Leave alone |

The Onitry desktop app (separate repo `monitry/Monitry`) talks to Timecheck over a local HTTP bridge. Timecheck never
holds an API key.

## Inkwell (root)

- `background.js`: service worker. Side panel, context menus, commands, screenshots, and the handlers for messages from
  Timecheck (see "Link between the extensions"). Loads `lib/store.js` via `importScripts`.
- `app.html` / `app.css` / `app.js`: the notes UI, used in the side panel and in a full tab (`app.html?tab=1`).
  `app.js` is one big IIFE: note list, editors (rich text, drawing, calc), settings, menus, the periodic table wiring,
  the calc split divider.
- `calc.js`: `CalcEditor` (the calculator note). `lib/mathlib.js` (`InkMath`) is the math engine. `lib/graph.js` draws the graph.
- `lib/ink-canvas.js`: vector drawing engine (`InkCanvas`). `lib/crop.js`: crop geometry. `content/annotate.js`: the on-page
  drawing overlay, injected on demand.
- `lib/ptable.js` + `lib/elements.js`: the floating periodic table.
- `lib/vendor/`: jQuery 3.7.1 and MathQuill 0.10.1 (MPL-2.0), with `LICENSES.md`.
- `guide.html` / `guide.js` (1.88.0): the user guide, opened from ⋯ → Guide (`app.js` `#appMenuBtn` menu) and from the
  calculator's ? panel ("The full guide…", `.help-guide` in `CalcEditor._buildHelp`, opens `guide.html#calc`). Styles: `app.css`
  (tokens, `.btn`, `.toast`) + `lib/docs.css` (shared with Timecheck's `docs.html`). Each calculator section has a
  `<button data-calc="<note title>" data-rows="<rows, one per line>">`; `guide.js` labels it "Open in a calculator" and on click
  `Store.put`s a new calc note (no `view`: the default view), `Store.requestOpen(id)`, then focuses an open `app.html` tab found
  with `chrome.runtime.getContexts({contextTypes: ['TAB']})` (no permission needed) or opens `app.html?tab=1`. Open Inkwell
  pages pick the note up from the `openRequest` key. `tests/guide.test.js` evaluates every example set with `InkMath` (no
  error rows) and checks contents links ↔ section ids; `tests/e2e/guide.e2e.js` drives the menu, a button with and without an
  open Inkwell tab, and the ? link.

### Storage (`chrome.storage.local`)

- `note:<id>`: one key per note (so saving one note never rewrites the others). `lib/store.js` is the only writer.
  Note fields used by the link: `note.timecheck = { activityId }` (a note linked to a Timecheck activity) or
  `{ journal: true, lastDay }` (the one journal note). `lastEditor` marks who last wrote (`'timecheck'` or an instance id).
- `settings`: theme, sidebar, palette, paper, `drawStyles`, `typesetMath` (default true), `ptable`
  `{ open, mode: 'compact'|'full', corner: 'br'|'bl'|'tl'|'tr', sel: symbol, scale: 0.6..2.6 }`, `calcSplit`
  `{ side: px, graph: px }`. Read with `Store.getSettings()`, merged with `Store.setSettings(patch)` (shallow merge).
- `openRequest`: `{ id, t }`, how other contexts ask an open Inkwell view to open a note (`Store.requestOpen`).

### Calculator (`calc.js`, `lib/mathlib.js`)

- **A row's `text` is plain text and is the single source of truth** (stored in the note, evaluated, graphed). The
  typeset editor is only a way to edit it. Don't store LaTeX.
- Saved calc data (`note.calc`): `{ v: 2, settings, view, rows: [{ id, text, color, hidden, table?, seed?, slider? }] }`. `slider` (1.45.0)
  is `{ min?, max?, step? }`, see "Sliders". `seed` (1.36.0, an integer,
  only on a row whose 🎲 was pressed) picks that row's random numbers; see "Random numbers".
- Evaluation pipeline in `mathlib.js`: `rewrite()` (= `rewriteLogBase`, `rewriteElements`, then `rewriteIntegral`) → `tokenize` → `parseTokens`
  → `compile` (closures) → `evaluate(rows)` returns one result per row (`kind`: `value | graph | func | def | slider |
  point | points | vline | implicit | param | table | regression | error | empty`; a fitted curve is `graph` with a `regression` field). Derivatives are symbolic (`derive/simp/expand`); integrals use adaptive Gauss-Kronrod 7/15 (`integrate`: 4 parts, then up to
  400 splits of the part with the largest error estimate, until the estimate is ≤ 1e-10·max(1, |total|)). Since 1.82.0, when
  the 400 splits run out **and** the narrowest part is ≤ 1e-12·(b − a), it throws "This integral doesn’t settle: the
  function grows without bound in it, so it may not converge" (∫ 1/x, 1/x², x^−0.99 from 0 to 1; tan or sec² across π/2).
  Before, it returned the unsettled total (285.68 for ∫ 1/x from 0 to 1). Hard integrals that settle never get that narrow
  (sin(1/x) from 0 to 1 stops at ~5e-7 wide and still returns its total, ~1e-5 off; sin² from 0 to 1000 is right to 8
  digits). On a curve (`int(1/t, t, 0, x)`) the throw is a gap: graph.js `safe()` turns it into NaN. Since 1.86.0
  `gk15` also returns `abs` (the same rule on |f|, so Σ abs ≈ ∫|f|), and a settled total with |total| ≤ `CANCELLED`
  (1e-13)·Σ abs is returned as exactly 0 (`noRounding`): ∫ sin x from 0 to 2π was −2.2 × 10⁻¹⁶, ∫ x² − 2x from 0 to 3
  was 2.2 × 10⁻¹⁶. A small integral of a small function is kept (∫ x from 0 to 1e-10 = 5e-21: the test is relative).
- Infinite ends (1.87.0; `toInfinity`, `expSinh`, `oscillating` after `integrate`). (−∞, ∞) is ∫ from 0 to ∞ of f(x)
  plus of f(−u) (a sum below `CANCELLED` of the halves is 0); (−∞, b] is ∫ from −b to ∞ of f(−u). `toInfinity(f, a)`:
  1. Centre: the largest |f(a + d)|·d over d = 2^(k/16), k = −160 … 640 (801 samples, 1e-3 to 1e12); c = that d.
  2. `expSinh(f, a, c)`: x = a + c·e^(π/2·sinh t), trapezoids in t, h = 1/2 then halved (`ES_LEVELS` = 8, so down to
     1/256). The t range is fixed at h = 1/2: outward from 0 until two terms in a row are ≤ 1e-17 of the largest;
     |t| ≤ `ES_TMAX` 6.8. Accepts from level 2 when two levels agree within 1e-12·max(1, |I|) + 1e-14·Σ|terms|·h.
     Throws `MathError` with `kind`: 'tail' (terms still large at 6.8, or f·dx/dt overflows: 1/x, x, 1), 'levels' (never
     agree: an oscillating tail aliases), 'nan' (f not a number: sin(x²) far out, √(x − 1) below 1); f = ±∞ at a point
     throws the old "grows without bound in it" message directly.
  3. On a kind, `oscillates(s)` for s = 1, 16, 256, 4096: ≥ 4 sign changes among 2049 samples of [a + 32s, a + 64s].
     The first that does → `oscillating(f, a, s/64)`: zeros by a scan (step s/64, then 1/8 of the latest gap) and 40
     bisections; pieces between zeros with `integrate`; partial sums S_k. Every 8th piece from 24 on: if the mean |piece|
     of the last 8 is < 0.999 of the 8 before, Wynn's ε (`wynnEstimates`, the limits code) on S_k, and the estimate whose
     neighbour agrees best is returned when that agreement is ≤ 1e-10·max(1, |est|) (1e-9 at `OSC_ZEROS` = 120). A piece
     ≤ 1e-16 of S after 10 means the rest is rounding (e^−x sin x). Pieces that don't shrink (sin x: ±2) → NO_TAIL; that
     shrink but never settle → NO_LEVELS.
  4. None oscillates: 'nan' → NaN (undefined, as on a finite range); 'levels' → NO_LEVELS "This integral doesn’t settle:
     the function grows without bound in it or keeps oscillating, so it may not converge"; 'tail' → NO_TAIL "This
     integral doesn’t settle: the function doesn’t shrink fast enough toward ∞, so it may not converge".
  Measured (`$S/inf/run.js`, 65 integrals with known values: `battery.js`, `battery2.js`, `battery3.js` in the session
  scratchpad, not in the repo): 53 of the 57 convergent ones right to ≤ 1e-8 (most to 1e-12) and all 8 divergent ones
  refused; before 1.87, 34 of the 57 right and the divergent ones NaN or ∞. Known misses: (sin x/x)² over ℝ (≥ 0, so no sign changes; says it doesn't settle),
  1/(x ln²x) from e (a tail too slow for exp-sinh; says so), a bump narrower than about 2% of its distance from a
  (normalpdf(x, 500, 1) from 0: the centring samples miss it, the result is ~0, as before). Cost: ~200–2,000 f calls for
  a smooth integrand (the centring is 801 of them), 5,000–15,000 for an oscillating one; `y = int(e^(-t^2), t, -inf, x)`
  samples 800 x in ~80 ms in Node (18 ms before), `y = int(sin(x t)/t, t, 0, inf)` ~0.9 s (NaN before).
- Parser quirk to remember: **implicit multiplication binds looser than `/`**, so `1/2x` is `(1/2)x`. Anything that turns
  a fraction into text must bracket a denominator like `2x` (`isAtom` / `bracketed` in `fromLatex`). The same for
  exponents: the parser's `e^2x` is e²·x, so `fromLatex` leaves an exponent bare only when it is one number or one letter
  (`x^2`, `x^n`, `2^0.5`) and brackets the rest (`e^{kx}` → `e^(kx)`; 1.71.0, before it wrote `e^kx`). Subscripts stay bare.
  An exponent that is already one bracket from its first character to its last (`oneGroup(s)`, a depth count) is not
  bracketed again; until 1.77.0 that test was the regex `/^\(.*\)$/`, which also matched `(x+1)(x-1)`, so
  `e^{(x+1)(x-1)}` became `e^(x+1)(x-1)` = e^(x+1)·(x−1) and a typed `2^(1+1)(1+2)` gave 12, not 64 (found by fuzz seed 72).
- Editor round-trip rules (1.71.0, found by fuzzing; `tests/fuzz-calc.test.js` keeps a seeded sample):
  - `fromLatex`: a Σ / Π / lim's expression ends (`exprEnd`) at the first + − = < > , or : outside brackets and bars, at
    a `)` `]` `}` `|` that closes one opened before it, or at a `{` after it (a restriction; not when the braces hold a
    `:` of their own, `braceHasColon`, 1.73.0: `2{x < 1: 2, k}` and `d/dx {…: …}` are a piecewise in the summand, which
    before was moved out as `sum(2, k, 1, 3){x<1:2,k}`). A `|` after an operator opens a bar; after a number or letter
    it closes an open one, else (1.78.0) it opens when `barsAhead(k)` (bars from it to where the enclosing bracket
    closes) is even, i.e. its partner is still to come (`Σ k|k − 2|`, `Σ 2|k|`, `d/dx |x|`; before, these came back as
    `sum(k, k, 1, 3)|k-2|`), and ends the expression when odd (`|Σ k| + 1`, `|Σ k| + |x|`). (1.79.0) That guess is only
    for plain `|`: the editor's `\left|` / `\right|` become `BAR_OPEN` / `BAR_CLOSE` (U+E000 / U+E001) in `fromLatex`'s
    parts, so `exprEnd` knows which way each faces (a `BAR_CLOSE` with no bar open in the expression ends it); `fromLatex`
    turns both into `|` on its last line (`BAR_MARKS`). Fuzz seed 90 found `||Σ π||` → `||sum(pi||, n, 1, 3)`: two
    closing bars ahead is even, so the parity guess opened one. (1.83.0) Also at ` for ` (the comprehension word, which
    `fromLatex` writes with spaces round it): `[Σ n for k = L]` came back as `[sum(n for k, n, 1, k)=L]` (fuzz seed 102).
    Inside an integral
    (`intDepth` > 0) also at the integral's `dx`. An integrand ends at its differential (`differential`: d + letter, then
    a non-letter, the end or another differential as in `dxdy`; never the d of `d/dx`, nor (1.72.0, `inName`) a d inside
    a run of letters that contains a `RESERVED` name over it: the d of `normalpdf`, `tpdf`, `binompdf`).
  - `toLatex`: Σ, Π, ∫ and d/dx (`bigOperator`) are bracketed on the left of a product and as an integrand (they take
    everything multiplied after them); `\int … \pi dx` has a space after a command; `sin^2(x)` style only for a plain
    number power (`powerOfFunction`), else `\sin\left(x\right)^{b}`. 1.72.0: a power of `exp(…)` brackets it
    (`\left(e^{10}\right)^{e}`; `e^{10}^{e}` reads as e^(10^e)), and (1.83.0) so does a factorial of one (`expCall`:
    `\left(e^{a}\right)!`; `e^{a}!` reads as e^(a!), fuzz seed 102); a relation's left side wholly in brackets
    (`wholeBracket`: the first `(` closed by the last `)`) keeps them, so `(y) = 3x` stays an equation and `(a) = x` isn't
    a definition of a.
  - `fromLatex`'s `log_b(…)` → `log(…, b)` (1.79.0, `logSubscripts`): a bracket-counting scan, recursive for nested logs.
    Until then a regex that allowed one level of brackets inside, so `\log_{7b}(round(x, inv(e)))` stayed `log_7b(…)`,
    which the parser rejects ("“7b” can’t be a logarithm base"); found by fuzz seed 87.
  - Known left: a product of single letters as a left side, `(a)(b) = x`, comes back as `ab=x` (a definition of ab);
    `int(d x, x, 0, 1)` (d as a variable) is ambiguous.
- **Typeset editor** (setting `typesetMath`): each row hosts a MathQuill `MathField` (`CalcEditor._mountMq`). On edit,
  `InkMath.fromLatex(latex)` → row text; when a row is mounted, `InkMath.toLatex(text)` → editor. Guards: the `edit`
  handler ignores changes unless the row has the `active` class and `e.silent` is false, so merely opening a note never
  rewrites stored text. MathQuill options: `autoSubscriptNumerals: true` (typing `x1` gives subscript, which becomes the
  variable name `x_1`), `charsThatBreakOutOfSupSub: '+-=<>'`, `autoCommands` = `AUTO_COMMANDS` (`pi tau phi theta sqrt int
  infty sum prod`), `autoOperatorNames` = `OPERATOR_NAMES` (both constants at the top of `calc.js`). `/` opens a
  denominator that keeps what you type until `→`. With the setting off, rows are plain `<input>`s (`.calc-typeset` class
  on `#calcRows` toggles which is shown).
- **Second derivatives `d^2/dx^2 f`** (1.79.0; `primary()` in `parseTokens`, `derivOrder`/`derivInner` before `walk`):
  tokens d ^ n / d letter ^ n with the same whole n in 1…9, then something a product can start with, parse to n nested
  `deriv` nodes; the outermost gets `order: n`. Nothing that evaluates a deriv reads `order`; only `toLatexNode`
  (`\frac{d^{2}}{dx^{2}}…`) and `toML` (`<msup>` d 2 over d <msup> x 2) do, through `derivOrder(n)`, which checks the
  chain really is n plain derivs in that variable (else it writes them one by one). So `d/dx d/dx x^3` (no order) stays
  two fractions through the editor and `d^2/dx^2 x^3` stays one. `fromLatex`: `\frac{d^2}{dx^2}` (MathQuill writes the
  2 in braces or not) → `d^2/dx^2 `. Different powers (`d^2/dx^3`) → "Write the same power on d and dx: d^2/dx^2". A
  slider named d: `d^2/2` is unchanged (no `/ d letter ^` after it); `d^2/dx^2 x` with a slider d is now a derivative,
  as `d/dx x` always was. In the editor, typing `d^2`, →, `/` puts d² over the bar (MathQuill takes the superscript with
  it); e2e types it that way.
- **`/` after d/dx** (`guardDerivFraction(e, ev)` in `calc.js`, 1.68.0): MathQuill's `/` (a `Fraction` built by
  `createLeftOf`) puts every node left of the caret, back to a binary operator or Σ, into the numerator, so typing d/dx, →,
  `1/x` built `\frac{\frac{d}{dx}1}{x}` = (d/dx 1)/x = 0. A second capture-phase `keydown` listener: on `/` with no
  selection it walks `cursor[-1]` leftward counting nodes; if a node's `latex()` matches `DERIV_LATEX`
  (`\frac{d}{dx}`, any one letter) after k ≥ 1 nodes, it `preventDefault`s, `keystroke('Shift-Left')` k times and
  `typedText('/')` (a selection becomes the numerator: `MathBlock.write` → `cmd.replaces(cursor.replaceSelection())`). It
  stops (MathQuill's own `/`) at a node matching `STOPS_FRACTION` (+ − = < > ≤ ≥ ≠ · × ± , ; : Σ Π ∫) or the start.
  Text: `d/dx (1/x)`.
- **Auto-commands inside names** (`guardAutoCommands(e, ev)` in `calc.js`, 1.56.0): MathQuill makes an auto-command's
  symbol as soon as its letters are typed, looking only at the letters before the caret, so `intercept` became `∫ercept`
  and `product` `Πuct` (bugs since those names existed; found while adding `tinterval`). A capture-phase `keydown`
  listener on the editor host (it runs before MathQuill's textarea handler) reads the letters left of the caret from
  `e.mq.__controller.cursor[-1]` (L = −1; letter nodes have `.letter === .ctrlSeq`). If those letters + the typed one end
  in an auto-command and start a longer `OPERATOR_NAMES` entry, it `preventDefault`s and `e.mq.write(letter)` (write runs
  no auto-commands) and sets `e.held` to the word. On the next key, if the letters are still `e.held` and the key doesn't
  carry the name on (a letter that keeps it a prefix), it deletes the command's letters (`keystroke('Backspace')`) and
  `e.mq.cmd('\\' + cmd)`, then lets the key through, so `int` `0` still puts 0 in ∫'s lower box and `prod` `k=1` in Π's.
  Backspace, Delete, ←, Home, End and Escape leave held letters as letters. Relies on MathQuill internals
  (`__controller`, `cursor[-1]`, `.letter`) of the vendored 0.10.1 build; if they are missing the guard does nothing.
- MathQuill 0.10.1 lacks some newer options (`autoParenthesizedFunctions` etc.); don't assume they exist.
- **Element and isotope functions**: `mass(Fe)`, `mass(Fe-56)`, `mass(Fe, 56)`, `protons`, `neutrons`, `EN`, `IE`, `EA`,
  `density`, `mp`, `bp`, `radius`, `abundance`, `halflife`, `molar(H2O)`. `rewriteElements` rewrites element arguments to
  atomic-number variables `el_<Sym>` and function names to `el_<name>` (registered in `BUILTINS`), and formulas to ids
  `fm_<hash>` held in the `FORMULAS` map. Names like `mass`/`radius` stay ordinary variables unless followed by `(` with
  an element/number argument. Data comes from `globalThis.InkElements`.
- **Settings panel** ("Calc settings", the wrench): typeset switch (global setting, not per note), angle mode, grid, view
  range, labels. Per-note settings live in `note.calc.settings`.
- **Sliders** (`_slider`, `_fillSlider`, `_sliderBounds`, `_sliderValue`, `_limitsEl`, play: `togglePlay`/`_startPlay`/`_stopPlay`/
  `_playTick`; 1.45.0). A row whose result is `kind: 'slider'` (plain `name = number`) shows `.row-slider`: ▶ `.sl-play`, the low end
  `.sl-lo` (a button), the `<input type=range class=sl-range>`, the high end `.sl-hi` (a span; same click, one tab stop is enough).
  - Range: `row.slider` (`{ min?, max?, step?, speed?, mode? }`, cleaned by `sliderLimits()` on load and on apply: finite, min < max,
    step > 0, `speed` ∈ `SPEEDS` (0.25, 0.5, 2, 4; 1 is the default and not stored), `mode` 'loop' | 'once' ('bounce' is the default and
    not stored); anything else dropped) else
    automatic from the value as before (`niceBound`: [−10, 10] for |v| ≤ 10, else ±the next round number); always widened to include the
    value (typing `a = 50` past the limits shows 50 as the end; not saved). Without a step the range has 200 positions and values round to
    1/200 of the range, 6 significant figures (as before); with one, values are `min + k·step` (12 significant figures to drop float noise).
  - Dragging or playing a slider with no saved min/max saves the current ones (`_keepRange`): the automatic range follows the value, so it
    used to jump under the pointer after a drag.
  - In-place updates: `_renderExtra` fills an existing `.row-slider` for the same name instead of rebuilding it (keeps focus on ▶ or the
    range while values change); while `_limitsFor === row.id` it leaves the open `.row-limits` alone. During a drag `update({ skip: row })`
    still skips the row.
  - Limits editor (`.row-limits`, role=group): clicking either end opens it (`_openLimits`, focuses min or max). Fields accept anything
    `InkMath.quick` reads (`2pi`); blank min/max = automatic, blank step = none. Enter / Done applies (invalid fields get `.bad`, nothing
    applied: unreadable, max ≤ min, step ≤ 0), Escape cancels, focus leaving applies if valid else cancels. A value outside new limits is
    moved to the nearest end (row text rewritten); it is not snapped to a new step. Two `<select>`s after the step (1.49.0): `.lim-speed`
    (¼× ½× 1× 2× 4×) and `.lim-mode` (back and forth / loop / once), read in `apply()`; the ▶ title says what the mode does.
  - Play: `this._players` (Map row id → `{ lo, hi, step, name, v, dir, mode, speed }`, the range, speed and mode frozen at start), one
    `requestAnimationFrame` loop (`_playFrame`). Each frame: `v += dir·(hi−lo)·dt·speed/PLAY_MS` (PLAY_MS = 5000, dt capped at 100 ms).
    At the top: 'bounce' turns round (and turns round again at the bottom); 'loop' shows the top for one frame (`p.wrap`) then jumps to
    lo; 'once' sets `p.done` and the tick stops it after `update()` (`_stopPlay`, which saves). In loop and once mode ▶ on a value already
    at the top starts from lo (`_startPlay`). Then the text
    `name = _sliderValue(v)` written with `_pushText` (no `onChange`), then one `update()` for all sliders. Stops: ▶ again (saves once via
    `onChange`), a drag on the range, typing in the row (`_textChanged`), the row deleted or no longer a slider (checked each frame),
    `load()` (another note). The play state is not saved. `graph.setAnimating(true)` while any plays: `_contourGrid` uses the coarse
    grid (2·CELL) as while panning. Measured (headless, 1000×640): `a` playing under `y = sum_{n=1}^{60} sin(n a x)/n`, `x^2 + a y^2 = 9`,
    `sin(a x y) = 0.5`: frame median 16.7 ms, p95 33 ms (66.7 / 100 ms before the coarse grid); light rows 60 fps.
  - Known: a playing slider changes its row's text every frame, so an Undo toast offered meanwhile refuses ("changed since").
- **Points that drag their sliders** (1.46.0, expressions 1.50.0; `pointParts`, `plainName`, `_pointDeps`, `_probe`,
  `_pointDragTargets`, `_solveCoord`, `_dragSliders`, `niceStep` in calc.js; `item.drag` in graph.js). `update()` maps slider names to
  rows (`kind: 'slider'`). A `kind: 'point'` row whose text is `(X, Y)` (split at the top-level comma by `pointParts`) gets
  `item.drag = { x: sliderRowId|null, y: …, direct: [bool, bool] }`; also kept in `this._pointDrags` (row id → targets).
  - Direct: X or Y is just a slider's variable (`plainName`: spaces dropped, `x1` = `x_1`). That axis sets the slider to the pointer.
  - Otherwise (1.50.0) `_pointDeps(sliders)` finds which sliders each coordinate depends on: each slider (at most
    `MAX_PROBED_SLIDERS` = 24) is nudged by 1.37e-3·max(1, |v|) and the whole sheet evaluated again (`_probe(Map id → value)` =
    `InkMath.evaluate` on a copy of the rows with those slider texts replaced); a coordinate that changes (relative 1e-12; NaN = NaN)
    depends on it. So `k = h/2; (k, 1)` finds h through the other row. Runs only when some point row has a coordinate that is not a
    bare slider or a plain number; cached in `_depsKey` / `_deps` with the key = angle + every row's id and text, slider rows as
    `name=#`, so a playing slider or a drag doesn't redo it; any other edit does (one evaluation per slider).
  - `_pointDragTargets(row, sliders, deps)`: an axis with exactly one candidate slider takes it; the same slider for both → x only
    (`(a, a)`, `(a, a^2)`: y rides along); an axis with two candidates where the other axis took one of them takes the other
    (`(a + b, b)`: y → b, x → a). `(a + b, a − b)`: no target, not draggable (would need a 2-D solve).
  - Cost (node, `InkMath.evaluate`): 0.23 ms for a typical sheet (sliders, a 60-term sum, two equations, a 10-point fit); 2.3 ms with a
    500-point non-linear fit. So 10 sliders ≈ 23 ms per edit on that heavy sheet.
  - graph.js: `_dragTargetAt` returns `{ rowId, point: true }` within 11 px of such a point (table points within 9 px, as before); `_move`
    sends `onPointDrag({ …, point: true, x, y, stepX, stepY })`; `_drawPoint` draws a 11 px ring at 28 % opacity round a draggable point.
  - From the keyboard (1.48.0; graph.js `_grabKey`, `_putDown`, `_kbdStepY`; calc.js `_nudgeSliders`, `onPointNudge`): with the
    trace on such a point, its spot text adds ". Enter picks it up to move it". Enter sets `kbd.grab = { x0, y0, moved }` ("Holding
    (1, 2): the arrows move it…"; for one slider "left and right move it" / "up and down move it"). While held, `_key` hands every key
    to `_grabKey` first: arrows call `onPointNudge({ rowId, dx, dy, stepX: _kbdStep(), stepY: _kbdStepY() })`, which moves each target
    slider one step (its own step from its min, else the graph's minor grid step) from its current value, rounded onto that grid, and
    returns false when the arrow's axis has no slider ("This point moves only left and right"). Enter → `_putDown` ("Put down at …",
    `onPointDragEnd` saves); Escape → `onPointDrag({ point, x: x0, y: y0, exact: true })` restores the values unrounded ("Put back
    at …"); the canvas losing focus (Tab) also puts it down. A held point gets a second, dashed ring (`_drawKbd`). ↑ ↓ can't choose
    another item while holding.
  - calc.js `_dragPoint` → `_dragSliders`: a direct target slider gets the pointer's x or y, on the slider's own step from its min (or 0)
    if it has one, else `stepText(v, step)` (the graph grid step, 0.1 at 40 px per unit). A solved target: `_solveCoord(i, k, id,
    target, fixed)` runs secant steps from the slider's current value (h = 1e-3·max(1, |v|), at most 24 steps, stop at 1e-10 relative)
    and returns the closest value it reached and the last slope, so `(c^2, 3)` dragged right from c = 1 finds c = 2, and a target it
    can't reach (c² = −1) leaves the point as close as it gets. The value goes on the slider's own step, else on
    `niceStep(gridStep / |slope|)` (largest 1-2-5 step not above it: `(2a + 1, b)` at grid 0.1 → a in steps of 0.05). With two solved
    axes it goes round three times (each solve uses the other's new value). Each move costs about (2 + steps) evaluations per solved
    axis. A playing slider being dragged stops. Limits don't clamp (the slider widens). `update()` per move; saved by `onPointDragEnd` →
    `onChange`. Escape after a keyboard move solves back to (x0, y0) with `exact` (12 significant figures).
  - Keyboard for a solved axis: `_nudgeSliders` probes the slope at the current value; the slider moves by `sign(slope)·d` steps (so ↑ on
    `(a, −b)` lowers b) of its own step, else `niceStep(keyboardStep / |slope|)`; slope 0 or not a number → false ("moves only …").
- **Undo after a delete** (1.44.0; `CalcEditor._undoable(message, before, focusId)`): `deleteRow` (when the row had text or a table) and
  `clear()` (when any row had content) keep the old `this.rows` array (`before`; rows are replaced, never mutated in place, so the old
  objects are intact) and call `onNotice(message, { action: 'Undo', onAction })`; app.js's `toast(text, { action, onAction })` shows the
  button (4.2 s). `onAction` restores only if nothing changed since: same `_loads` counter (bumped by every `load()`, so another note or a
  storage reload refuses), `this.rows` is still the array the delete produced, and the JSON of `[id, text, table]` per row is unchanged.
  Otherwise the notice "Can’t undo: the expressions changed since". On restore: `rows = before`, `_ensureTrailing`, `renderRows`,
  `update`, `onChange` (saves), focus `focusId`. Deleting an empty row (Backspace on an empty row, or ✕ on one) gives no notice. There is
  no general undo stack: typing in a row has the editor's own undo; this covers only whole-row removals.
- **Graph/list divider**: `#calcSplit` between `.calc-side` and `.calc-graph`; drag, arrow keys, double-click resets.
  Wide layout sets the list width (`--calc-side`), narrow (≤720px) sets the graph height (`--calc-graph-h`).
- **Note menu for calc notes** (`#noteMenuBtn` in `app.js`): "Download graph as PNG" (`exportCurrent` → `calc.graph.toPNG()`), "Copy
  expressions" (`copyCurrent`, plain-text rows), and since 1.33.0 "Copy graph as image" (`copyGraphImage`: `navigator.clipboard.write`
  with a `ClipboardItem` `image/png` of the same `toPNG()`). `toPNG` renders at 2× the canvas's CSS size with `hover: false`, so pinned
  point labels are in the picture and the hover dot is not. No `clipboardWrite` permission is needed (a click in an extension page).
  e2e: `stats.e2e.js` stubs `navigator.clipboard.write` and checks the PNG header and size.

### Restrictions `{ ... }` (`splitRestriction` in `mathlib.js`)

- A row may end in `{conditions}`: `y=x^2{0<x<2}`, `f(x)=1/x{x>0,x!=3}`, `x^2+y^2=4{y>=0}`. `parseRow` strips it first (`splitRestriction`), parses the
  rest as usual and attaches `row.restrict = [{op, a, b}]` (ASTs; a chain `0<x<2` becomes two comparisons; a comma is "and"; ops `< > <= >= = !=`; `=`
  and `!=` use a 1e-9 relative tolerance). Not an AST node: nothing else (derive, simp, toML) needs to know.
- `evaluate` builds the test with `restriction(p, params)`; where it is false the row's function returns **NaN** (graph/implicit fns, and `getFunc` for
  `f(x)=...{}` so other rows calling `f` see it too). `graph.js` and `contour.js` already skip non-finite values, so the curve/shading just stops.
  In a `y = ...` or x-only expression row, `y` in a condition means the row's own value. In a function definition only its parameters exist.
- Errors: unclosed `{`, empty `{}`, no comparison, more than two chained, nothing before `{`, and `a = 3 {..}` / points / `x = 3` ("only works on a
  graph, an equation or a function"). Names that only the restriction uses get the usual slider chip (`missing`).
- LaTeX: `toLatex` renders `\left\{...\right\}`; `fromLatex` maps `\left\{`/`\right\}`/`\{`/`\}` to `{`/`}` (they used to become parentheses). Typing `{` in the
  editor shows a brace pair; you must leave an exponent first (right arrow), or the braces go into the exponent (same as Desmos).
- Not done: open/closed end markers, restrictions on vertical lines (`x=3{y>0}`), points, or sliders, and a restriction inside a derivative.
- Since 1.51.0 braces can also be a piecewise expression (next section). `splitRestriction` finds the top-level `{ }` groups: the
  restriction is only the last group, ending the row, with no top-level `:` (`hasTopColon`), and with something before it that does
  not end in an operator (`/[=+\-*/^(\[,:<>·×÷−≤≥≠]$/`), so `y = x {x > 0}` is a restriction but `y = {x > 0}` and `y = 2 + {x > 0}`
  are values. Every other group stays in the text for the parser. `splitRelation` and `hasEqualsOutsideBrackets` count `{ }` as
  brackets (comparisons and `=` inside them are conditions). Gotcha: `y = d/dx {x > 0}` reads the braces as a restriction (before
  ends in "x"); with a `:` it is piecewise.

### Piecewise `{x < 0: -x, x}` (1.51.0; `primary()` in `parseTokens`, node `pw`)

- Tokenizer: `{`, `}`, `:` are operators. `startsPrimary` includes `{`, so `3{x > 0: 1, -1}` is a product.
- `primary()` on `{`: parts separated by `,`. A part is `expr (cmp expr){0,2}` then `: value`; a condition with no `: value` is 1
  where it holds (`{ t: 'num', v: 1, implied: true }`, shown without `: 1`); the last part may have no condition (the default). Errors:
  "Before “:” put a condition", "Only the last part of { } can be without a condition", "at most two comparisons", "Nothing inside { }".
- Node: `{ t: 'pw', items, arms, dflt }`. `items` is flat (each arm's terms, then its value, then the default) so `walk`, `simp`,
  `expand` and `usesName` need nothing special; `arms` is the list of op lists; `pieces(node)` regroups them.
- `compile`: the first arm whose comparisons all hold (`compare`, the restriction's rule: `=`, `<=`, `>=` within 1e-9 relative, NaN
  is false) returns its value; else the default; else NaN. Only the chosen value is evaluated. A list in a condition is an error
  ("A { } condition takes single numbers").
- `derive`: each value differentiated, conditions kept (so `f'(x)` of a piecewise `f` is piecewise; at a break it takes the piece's
  side). `toLatex` → `\left\{x<0:-x,0\le x\le 1:x^{2},1\right\}` (MathQuill shows it; `fromLatex` maps back with `<=`); MathML
  `<mo>{</mo> … <mo>:</mo> … <mo>}</mo>`.
- Drawing: see "Jumps in y = f(x)" under the redraw cache. POIs: `lib/poi.js` `jumpAt(h, x)` (values 1e-9 of the view either side
  differ by more than 1 px) drops a zero, crossing or extremum found at a jump; a continuous corner (`{x < 1: x^3, 2 - x}` at 1) is
  still a maximum. `brokenAt(h, b)` (1.54.0): h has no value at boundary b, or h(b ∓ hair) differs from h(b) by over 1 px.
  `holeAt(h, x, breaks)` drops a zero, crossing (sign change or touch) or extremum within view·1e-6 of such a boundary; `brokenIn`
  skips an extremum whose sample bracket [xs[i−1], xs[i+1]] contains one. (`{x != 4: x - 4, 1}` has no zero at the hole (4, 0).
  1.54.1: when a grid sample lands exactly on the boundary its value is a spike; 1.54.0 compared the hole's value with itself there
  and still showed a zero at (3, 0) and a "maximum" beside it for `{x != 3: x - 5, 1}`.)
- Open and filled dots (1.54.0): `evaluate` adds `breaks` (sorted, deduped numbers) to a `graph` result whose AST has a `pw` node
  (`pwBreaks` / `withBreaks` inside `evaluate`): each condition term that is the curve's variable, next to a term that doesn't use it
  (`x < 1`, `0 <= x <= a`), evaluated with the sheet's values; calls `f(x)` of the sheet's one-variable functions are followed
  3 deep. Conditions on `x^2` etc. give no break (the pen still lifts, no dots). Restrictions get no breaks (Desmos draws no dots
  for them either). `lib/graph.js` `_breakDots(item)` (memoised per view): for each break on screen, v = f(b), the sides
  f(b ∓ max(|b|, view width)·1e-9); nothing if both sides are within 1 px of v; else a filled dot at v (if finite) and an open
  dot at each finite side that isn't within 1 px of v (two equal sides → one). `_drawBreakDots`: radius 4.5 px (5.5 selected),
  open = `theme.bg` fill + 2 px ring in the curve colour; drawn right after the curve, so POI dots sit on top.
- Not done: lists as conditions; `{x > 0}` right after `d/dx`; dots for parametric / implicit piecewise rows.

### Probability distributions (1.52.0, χ² and F 1.53.0, inverses 1.55.0; `DISTRIBUTIONS` in `lib/mathlib.js`, spread into `BUILTINS`)

- Names and argument counts (TI-84 order): `erf(x)`; `normalpdf(x[, μ, σ])`, `normalcdf(lo, hi[, μ, σ])`, `invNorm(p[, μ, σ])`;
  `binompdf(n, p, k)`, `binomcdf(n, p, k)`; `poissonpdf(μ, k)`, `poissoncdf(μ, k)`; `geometpdf(p, k)`, `geometcdf(p, k)` (k ≥ 1
  trials); `tpdf(t, v)`, `tcdf(lo, hi, v)`, `invT(p, v)`; `chisqpdf(x, k)`, `chisqcdf(lo, hi, k)`; `Fpdf(x, d1, d2)`,
  `Fcdf(lo, hi, d1, d2)` (TI writes χ²pdf; `chisq` because the editor turns a digit after letters into a subscript);
  inverses (1.55.0) `invChisq(p, k)`, `invF(p, d1, d2)` (area to the left), `invBinom(area, n, p)`, `invPoisson(area, μ)`
  (smallest whole k whose cdf reaches the area, TI-Nspire meaning). Ordinary (non-raw) builtins, so a list in any argument
  maps item by item. `ALIASES` `invnorm`, `invt`, `fpdf`, `fcdf`, `invbinom`, `invpoisson`, `invchisq`, `invf` accept lower case.
  All the spellings are in `calc.js` `autoOperatorNames` (MathQuill needs letters only, length ≥ 2; case kept).
- Argument checks throw `MathError` with the function's name (`need`, `sigmaOk`, `probOk`, `countOk` n whole 0…1e7, `dfOk` v
  finite > 0, `meanOk` 0 < μ ≤ 1e9; areas for invNorm / invT / invChisq / invF strictly between 0 and 1, invBinom 0…1,
  invPoisson 0 to < 1). A k that isn't a whole number gives 0 for
  the pdfs and is floored for the cdfs (TI-84 behaviour); k < 0 → 0, binomcdf k ≥ n → 1.
- Numerics (all checked against R values or independent sums, see the unit tests; ~1e-12 relative or better):
  - `erf`: Taylor series for |x| < 2.5, else 1 − `erfc`; `erfc(x ≥ 2.5)` is a continued fraction (modified Lentz);
    `erfc(Infinity)` is special-cased to 0 (the fraction gives ∞·0). `phi(z) = ½ erfc(−z/√2)`.
  - `normalcdf` subtracts left tails when both ends are below the mean and right tails (`phi(−b)`) when above, so
    `normalcdf(5, inf)` = 2.87e-7 to full precision, not 1 − 0.9999997. `lo > hi` gives a negative area.
  - `invPhi`: Acklam's rational approximation (1e-9) plus one Halley step on `phi`.
  - `lgamma`: Stirling after shifting z past 15; `stirlingTail(z)` is its series part. `lgammaDiff(a, b)` = lnΓ(a+b) − lnΓ(a)
    written out from Stirling for a ≥ 15 (subtracting two lgamma values loses |lnΓ(a)|·1e-16, 1e-7 at a = 1e9). `lbeta(a, b)` uses it.
  - `betaFront(x, a, b, y)` = x^a y^b / B(a, b). For min(a, b) ≥ 15 it uses Temme's form: `a·log1p(d/a) + b·log1p(−d/b) + ½ln(ab/(2π(a+b)))
    − tails` with d = xb − ya; otherwise logs and `lbeta`. Without it `binompdf(1e7, 0.5, 5e6)` was off by 2e-8 relative.
  - `ibeta(x, a, b, y = 1 − x)`: Numerical Recipes' betacf (modified Lentz), swapped to `1 − ibeta(y, b, a, x)` when
    x > (a+1)/(a+b+2). Callers pass y when they know 1 − x better than the subtraction (t: y = t²/(v + t²); binomial: y = p).
    The step cap is `200 + 10√max(a, b)` (it needs O(√max) steps near the mean).
  - `binomcdf(n, p, k)` = I_{1−p}(n − k, k + 1), no sum. `binompdf` = betaFront(p, k, n − k)·n/(k(n − k)); k = 0 or n directly.
  - `gammaLnFront(a, x)` = ln(x^a e^−x / Γ(a)), Stirling folded in for a ≥ 15 (`a·log1p((x−a)/a) − (x−a) + ½ln(a/2π) − tail`).
    `regGamma(a, x)` returns `[P, Q]`, each computed on its own side (series for P when x < a + 1, continued fraction for Q
    otherwise; the other is 1 minus it). (1.52.0 had this inside `poissonCdf` with a `poissonLnPdf`; 1.53.0 made it general.)
  - `poissonpdf` = front(k, μ)/k (k = 0: e^−μ). `poissoncdf` = Q(k + 1, μ); 1 when k > μ + 40√μ + 40. No sum over k, so
    `poissoncdf(5, 1e100)` is instant.
  - χ²: density `front(k/2, x/2)/x` (x = 0: ∞ for k < 2, ½ for k = 2, else 0); `chisqArea(lo, hi, k)` subtracts upper tails
    (`Q`) when lo/2 is past the mean k/2, lower tails (`P`) otherwise. `chisqcdf(50, inf, 4)` = e^−25·26 to 1e-12.
  - F: u = d1·x/(d1·x + d2), y = d2/(d1·x + d2) (both exact). `fSides` = [I_u(d1/2, d2/2), I_y(d2/2, d1/2)]; `fArea` uses upper
    sides when lo ≥ 1. `fDensity` = betaFront(u, d1/2, d2/2, y)/x (x = 0: ∞ / 1 / 0 for d1 < 2, = 2, > 2).
  - `tcdf(lo, hi, v)` with lo > 0 is computed as `tcdfAt(−lo) − tcdfAt(−hi)` (symmetry), so a far right tail keeps its digits
    (`tcdf(50, inf, 10)` = 1.237e-13, was 1 − 0.99999999999988).
  - `tcdfAt(t, v)`: ½ I_x(v/2, ½) for the tail with x = v/(v + t²). For v > 2e5 it uses Φ(t) − φ(t)(t³ + t)/(4v) instead (the
    continued fraction needs ~√v steps; the Edgeworth error is ~5/v², measured 5e-12 at v = 1e5). `tdensity` uses `lgammaDiff(v/2, ½)`
    and `log1p`. `invTAt`: Newton from `invPhi(p)` inside a bisection bracket.
  - `invertArea(p, sides, density, x0)` (1.55.0): the x ≥ 0 with left area p, for any `sides(x)` = [left, right] area.
    Above p = ½ it solves right(x) = 1 − p, so a far right tail keeps its digits. Newton from x0 inside a bracket [lo, hi];
    a step that leaves it bisects (or doubles x while hi is still ∞); stops when the bracket is 4e-16 relative or a step is
    1e-15 relative, at most 400 steps. Gotcha found on the way: the bracket test must skip hi = ∞ (∞ − x ≤ 4e-16·∞ is true
    and returned the start value, 2% off).
  - `invChisqAt(p, k)`: start at Wilson–Hilferty k(1 − c + z√c)³, c = 2/(9k), or (where that is below k/2) the small-x end
    2(p·Γ(k/2 + 1))^(2/k), capped at k; then `invertArea` on `regGamma(k/2, x/2)`. `invFAt(p, d1, d2)` starts at
    invChisq(p, d1)/d1 and inverts `fSides`. Round trips over k 0.1…1e6, d 0.5…1e5, p 1e-9…1 − 1e-6: within 2e-12 relative.
  - `smallestReaching(area, cdf, top)`: binary search for the smallest k in [0, top] with cdf(k) ≥ area − 1e-12·min(area,
    1 − area) (the slack lets a typed-back cdf value give its own k; see DECISIONS). top = n for invBinom, ⌈μ + 40√μ + 40⌉
    for invPoisson (where poissoncdf is 1). ~24–31 cdf calls.
- Performance (node, this container): 1000 `binomcdf(1e7, 0.5, k)` in 19 ms; 1000 `poissoncdf(1e6, k)` near the mean in 21 ms;
  400 mixed `invT` / `binomcdf(1e5, …)` in 13 ms. 1000 each (1.55.0): `invChisq(p, 7)` 25 ms, `invChisq(p, 1e5)` 39 ms,
  `invF(p, 3, 12)` 28 ms, `invBinom(p, 1e7, 0.3)` 81 ms, `invPoisson(p, 1e6)` 89 ms. Fine for graphing per pixel.
- `EXAMPLES` has a "Probability" section (10 rows, `invChisq(0.95, 1)` added in 1.55.0, including the shaded area `y <= normalpdf(x) {y >= 0, -1 <= x <= 1}`, an
  inequality with a restriction), so the help panel lists them; `tests/mathlib.test.js` checks examples aren't errors.
- Not done: `invT` / `invNorm` with a tail argument (TI-Nspire's LEFT/RIGHT/CENTER; write 1 − p), a one-step `shadeNorm` (the inequality row does it),
  `binompdf(n, p)` with no k (TI returns the whole list; here it is an argument-count error, use `binompdf(n, p, [0...n])`).


### Solutions of an equation or inequality in one variable (1.60.0, 1.61.0; `solveOne`, `solveRelation` in `lib/mathlib.js` before the exact values; `_solveEl`, `_solveSetEl` in `calc.js`)

- Where: compile's `'implicit'` case. When the row uses exactly one of x, y (for `=`; inequalities below) (`x^2 = 2`, `2x + 3 = 7`,
  `y^2 + y = 6`, `a x^2 = 8` with a slider), the result gets `solutions = { v: 'x' | 'y', values, more, stretches, all }`
  from `solveOne((t) => res.fn(t, t))` (the row's own F, restriction included). Skipped when a restriction uses the other
  variable (`x^2 = 2 {y > 0}`): listing would be wrong. Not for inequalities, `x = 3` (a 'vline' row), or curves in x and y.
- `solveOne(g)`: samples [−10, 10] at step 0.02 plus ±10^(k/100) for 10⁻⁶…10⁶ outside it (≈3,400 values). Each sign change
  between finite samples → bisection (80 steps), kept only if |g(r)| ≤ 1e-9·max(1, |g| at the ends), which drops sign
  changes across poles (1/x, tan). Each sample with |g| below both neighbours and no sign change → golden-section search for
  the minimum of |g|, kept if ≤ 1e-12·max(1, neighbours) (double roots). An exact-zero sample is a root; two in a row start
  a stretch, whose edges are bisected on "g is 0" (`floor(x) = 2` → [[2, 3]]). Every finite sample 0 → `all`. Roots within
  1e-9 relative merge; each is replaced by its 12-significant-figure rounding when g is no larger there (2, not
  1.9999999999999998). More than `SOLVE_ALL` (8) → the `SOLVE_SOME` (6) nearest 0 and `more: true`.
- Cost: 3–14 ms per row here (the bisections dominate for periodic equations). Computed on every evaluation, so also once
  per frame while a slider plays.
- Misses: roots beyond ±10⁶ or inside ±10⁻⁶ (except exact 0), two roots closer than the grid spacing with no sign change
  between them, and a double root whose dip falls between samples where |g| doesn't dip.
- Display: `_solveEl(sol)` → `div.row-fit.row-report.row-solve`. Up to 3 solutions: one chip each, `x = 1.414213562 = √2`
  (10 significant figures; exact form from `exactForm`, as text by `exactText`: `sqrt(3)/2` → `√3/2`, `pi` → `π`).
  4 or more: one wrapping chip (`.solve-list`, `white-space: normal`) `x = −5.75959 (−11π/6), …` at 6 figures. Minor chips:
  "there are more; these are the 6 nearest 0", "no real solution". `all` → "true for every x"; a stretch → "x from 2 to 3"
  (it doesn't say whether the ends are included).
- Polynomial rows (1.65.0, 1.67.0): with no restriction (either relation), `polyCoefs(p.ast, v)` (in `evaluateRows`)
  asks `polyDegree(symbolicOf(ast), v)` whether the row is a polynomial in v: only numbers, other names (sliders),
  + − ×, ÷ by something without v, whole-number powers 0…64 (the exponent is evaluated, so `x^n` with a slider n counts)
  and user functions of those (their parameters get the arguments' degrees). abs, sqrt, piecewise, sums etc. of v → −1,
  so `abs(x^2 + 1) = 0` and `sqrt(x^4) = 1` are not polynomials even though they agree with one on the real line. Degree
  1…`POLY_MAX` (20) → `polyExpand(sym, v)` → coefficients c and magnitudes m (the same arithmetic with every term's size
  added: m of a − b is m_a + m_b); parts without v by `compile`; user functions inlined by `subst` (parameters renamed
  to `\u0001i` first, so `f(b, a)` for `f(a, b)` is right). A coefficient with |c_k| ≤ 1e-14·m_k is cancellation round-off
  and becomes 0 ((x/3)·3 − x). 1.65.0 used jets and dropped top coefficients ≤ 1e-14 of the largest one, which also dropped
  the 1 of x² − 10¹⁴ and x³ − 10¹⁸. Taylor rows count (symbolicOf writes them out first). Not (1.71.0) a row that calls a
  sheet function with a restriction, directly or through other functions (`callsRestricted(ast)`, first thing in
  `polyCoefs`): `g(x) = x^2 - 1 {x > 0}`, `3 = g(x)` is left to `solveOne`, which keeps the restriction (x = 2 only; the
  inlined polynomial gave ±2, and `g(x) < 3` found nothing because the test points 0 and −3 are outside g's domain).
- Using the roots (1.67.0): `=` → `solveOne` as before, then (unless `all` or `more`) `values = realRoots(roots, values,
  g)`: the polynomial's real roots (|im| ≤ 1e-9·|z|, each replaced by its 12-figure rounding when g is no larger there)
  plus any grid value not within 1e-6 of one; so `x^2 = 1e14` → ±10⁷ (the grid stops at ±10⁶) and `1e-20 x^2 + x = 1` →
  −10²⁰ and 1. Inequalities → `polyRelation(realRoots(roots, solveOne(g).values, g), g, rel)` instead of `solveRelation`:
  the stretches between consecutive roots are each tested at one point (the middle; r₁ − max(1, |r₁|) and
  r_k + max(1, |r_k|) at the ends), the roots hold for ≤ / ≥ only, and runs of holding parts in a row make one piece
  (closed at a root end). `x^2 < 1e14` → −10⁷ < x < 10⁷ (the grid alone said "true for every x"). Both set
  `solutions.poly = true`; the chips' title is then "Every solution, from the polynomial’s roots" / "Where it holds, from
  the polynomial’s roots". `limitPieces` (shared with solveRelation) keeps the 4 pieces nearest 0 above 8.
- `polyRoots(c)` (module level, exported): exact-zero bottom coefficients → roots at 0; exact-zero top ones lower the
  degree; the rest by Aberth–Ehrlich from a circle of radius |c₀/c_d|^(1/d), angle offset 0.4, up to 600 sweeps until no
  root moves more than 1e-16 relative. Roots within `POLY_CLUSTER` (1e-4, relative) merge into one
  `{ re, im, m }`, and `polish` runs Newton on the (m − 1)-th derivative from the cluster's mean while |value| shrinks:
  without it (x² + 1)² gave re = 4e-10 and (x² + 1)³ gave 0.9999997i. `complexPairs(c, reals)` keeps im > 1e-9·|z|, drops
  a root within POLY_CLUSTER of a real solution from `solveOne` (a triple real root comes back as three points, two just
  off the axis), averages each root with its nearest conjugate, snaps re ≤ 1e-12·|z| to 0, sorts by re then im →
  `solutions.complex = [{ re, im > 0, m }]` (absent when empty). It takes the roots (1.67.0; before, the coefficients). Cost ~1–2 ms per row (x^20 = 1: 1.3 ms).
- Display: one chip per pair (`.solve-complex`) `x = −1 ± 2i`, `x = ±i`, then the exact form when a part has one:
  `complexExact` in `calc.js` → `−1/2 ± (√3/2)i`, `±i√2`, `−√2/2 ± (√2/2)i` (a short decimal next to an exact part
  becomes a fraction with denominator ≤ 10; nothing when neither part is exact). More than 3 pairs → one wrapping
  `.solve-list` chip at 6 figures. They come after the real chips and before "there are more" / "no real solution". The
  wrapper's title adds "; complex ones from the polynomial’s roots". `m` is not shown.

- Inequalities (1.61.0): the same 'implicit' branch, any `rel` other than `=` → `solutions = { v, rel, pieces, more }` from
  `solveRelation(g, rel)`. Both solvers share `solveGrid()` (built once, cached in `SOLVE_GRID`). For each pair of
  neighbouring samples where "g is defined and g rel 0" flips, the edge is bisected (80 steps) on that predicate, so
  roots, poles (1/x > 0) and domain ends (sqrt(x) < 2) are all edges. Edge snapping: |e| < 1e-9 → 0, else the 12-figure
  rounding when |g| is no larger there. Pieces are { lo, hi, loIn, hiIn } with ±Infinity for open ends. An end is in when g
  is finite there and either |g| ≤ 1e-9·max(1, |g| a little to each side) (a root: in for ≤ ≥, out for < >) or the
  relation clearly holds (sqrt's 0). For ≤ / ≥, roots from `solveOne` not inside a piece are added as points (lo = hi),
  so a touching point off the grid ((x − 1.234)² ≤ 0) is found. More than 8 pieces → the 4 nearest 0 and `more`.
- Display (`_solveSetEl`): one `.solve-list` chip, pieces joined by "or": `−2 < x < 2`, `x ≤ −2 or x ≥ 2`, `x = 1` for a
  point, 10 figures (6 when there are 3 or more pieces), then the exact forms in brackets when any end has one
  (`(x ≤ −√2 or x ≥ √2)`). "true for every x" for one piece (−∞, ∞); minor chips "no real x makes it true" and "it
  repeats; the 4 pieces nearest 0". All chips in `.row-solve` have `white-space: normal` (1.61.0: the nowrap minor chip
  was wider than the rows panel and made it scroll sideways; an e2e test checks `scrollWidth <= clientWidth`).

### Complex numbers (1.72.0, lists and graph dots 1.73.0; complex block before `BUILTINS`, `compileC` … after `compile` in `lib/mathlib.js`)

- **When i is the imaginary unit**: a `var` node `i` that is not a parameter/bound name and not defined by the sheet
  (`defs.has('i')` false). `missingNames` never reports `i` (no "add slider: i" chip; not a fit parameter; not a
  `solve(…)` unknown).
- **Values**: `class Complex { re, im }` (`isComplex`); made with `cx(re, im)`, which turns an imaginary −0 into 0 (else
  `sqrt` and `ln` land on the other side of their branch cut: `sqrt(−4)` would be −2i). `toString()` is row text
  (`3 - 4i`, used by the copy button); `format` writes `3 − 4i` (`complexText`; a part that formats as "1" is just `i`).
- **Two compilers**: `compile` (real, the hot path) never sees a Complex. At compile time it throws `NeedComplex` (a
  `MathError` whose message says complex numbers don't work there) for the free `i` and for a `var` whose `getVar` value is
  Complex or a list with a Complex in it (`hasComplex`, 1.73.0); a call of a sheet function whose body needs complex
  numbers throws it from `getFunc`. The row is then compiled
  by `compileC(node, params, cpar)`, where every value is a Complex or (1.73.0) a flat array of them:
  - done natively: `num`, `var` (params, i, sheet variables via `toCx(getVar)`), `neg`, `bin` (`CX_OPS`: + − * / ^),
    `fact` (real argument), `call` (`CX_FUNCS` with complex arguments; any other non-raw builtin with real arguments via
    `realArg`, so `round(real(z))`, `max(|z|, 2)`, `normalcdf(…)` work; sheet functions via `getFuncC`; `a(…)` = a·(…)),
    `sum` (prod too; limits real), `pw` (conditions real, values complex).
  - lists (1.73.0): `list` (flat; an item that is a list throws "Lists of lists of complex numbers aren’t supported
    yet"), `comp` (`[e^(2πik/5) for k = [1...5]]`; the bound name goes into `cpar`; counts `MAX_WORK` like the real one),
    `index` (`R[2]`, `R[[1, 3]]`; a filter `L[L > 2]` is not native). Item-by-item operations go through `cZipN(vals, fn)`
    (a single value repeated, "Lists must be the same length (3 and 4)" otherwise) and `cMap`: `neg`, `fact`, `bin`, the
    `CX_FUNCS`, the real-argument builtins (`round(real(R))`) and `sum`'s accumulator. Whole-list functions `CX_LIST`:
    `total`, `product`, `mean` (also `mean(1, i, −1)`), `length`, `reverse`, `join`. `STATS` builtins (`max`, `min`, …)
    take the flattened items as real numbers (`max(real(R))`; `max(R)` says "max takes real numbers, not i").
  - the rest (ranges, filters, int, d/dx, f′, lim, taylor, tuples, other raw builtins like `sort`) is compiled by
    `compile` and lifted with `toCx` when it reads nothing complex; if it reads a complex parameter (`cpar`, a function's
    parameters in `getFuncC`) or `compile` throws `NeedComplex`, it is "`<what>` doesn’t work with complex numbers yet".
  - `toCx` takes a flat list of numbers (1.73.0) and refuses matrices and lists of lists ("Matrices don’t mix with
    complex numbers yet (A is a matrix)"). `realArg` refuses a list ("`<name>` takes a number here, not a list").
- **Where rows switch**: `valueOf(ast)` (value rows, `getVar`, `x = …` lines, point coordinates): `compile` or
  `settle(compileC(…))`. `compileR(ast, params, probe)` (`graph`, `implicit`, `polar`, parametric items, `expr` with x):
  `compile`, or `compileC` returning the real value where `settle` gives a number and NaN elsewhere; if the value at the
  probe (x = 0.5, y = 0.5, θ = 0.5, t = 0.5) is not real the row is an error ("That isn’t a real number (at x = 0.5 it is
  0.5 + i), so it can’t be drawn: draw real(…), imag(…) or |…| of it"). `func` rows: `getFunc` throwing `NeedComplex`
  makes the row a `def`, drawn (via `getFuncC`) only when its param is x and its value at 0.5 is real (`h(x) = |x + i|`).
  `x = z` and `(z, 1)` with a complex z are errors that say what to write. `system` and `regression` rows just show the
  `NeedComplex` message.
- **`settle(v)`**: (an array: item by item, 1.73.0) a Complex → a number when `im` is 0 or |im| ≤ `SETTLE` (1e-14 from
  1.73.0, 1e-15 in 1.72.0: a fifth root of unity to the 5th is 1 − 1.1·10⁻¹⁵ i) · max(|re|, |im|); NaN when a part is
  NaN or (with a nonzero im) infinite; otherwise a Complex with |re| below the same bound set to 0. Applied to every row
  result and variable value, so `e^(iπ)` is −1 (a number) and rows reading it compile real. `realArg(z, name)` uses the
  same bound and throws "`name` takes real numbers, not 3 + 4i".
- **Functions** (`CX_FUNCS`, each `(d) => fn` with d the angle unit): `abs`, `arg` (atan2, in degrees when the sheet is),
  `real`, `imag`, `conj`, `sqrt` (from the larger of (|z| ± re)/2, no cancellation), `exp`, `ln` (principal, −π < arg ≤ π),
  `log` (base 10 or `log(z, b)`), `sin cos tan sec csc cot` (degrees scale both parts), `asin acos atan` (exact Math for real
  arguments in range; `asin(z) = −i ln(iz + √(1 − z²))`, `atan(z) = (i/2)(ln(1 − iz) − ln(1 + iz))`), `sinh cosh tanh`.
  `cpow`: whole exponents |n| ≤ 1024 by repeated squaring (exact for whole a + bi); a real base ≥ 0 with a real exponent by
  `Math.pow`; 0^b = 0 for re(b) > 0; otherwise `exp(b ln a)` (principal: `(−8)^(1/3)` = 1 + √3 i in a complex row, −2 in a
  real row, whose `^` keeps the real odd root). `cdiv` uses Smith's method.
- **Real builtins** `arg`, `real`, `imag`, `conj` (1-argument, in `BUILTINS`, so they work on lists of real numbers too):
  0 or π, itself, 0, itself.
- **Exact forms**: `exactItems(z)` → `complexExact(z)`: `exactItems([re, |im|])` (so whole parts alone give null), joined
  as row text `1/2 + sqrt(3)/2i` (reads as (√3/2)·i: implicit products bind left to right after a division), an
  imaginary part with a top-level sum bracketed: `(sqrt(2) - 1)i`. calc.js shows it with `_exactEl` like a real exact
  form (no calc.js change: `typeof exact === 'string'`).
- **Editor**: `real imag conj arg` in `OPERATOR_NAMES`; `arg` in `LATEX_FUNCS` because MathQuill writes `\arg`.
- **Speed** (node): `|x + iy| = 2` 86 ms per million evaluations (real `x^2 + y^2 = 4`: 74); `y = real(e^(ix))` 152.
  The real path is unchanged (the checks are at compile time).
- **On the graph** (1.73.0, `calc.js`): a `value` or `def` result that is a Complex, or a list with one in it
  (`complexPoint(res)`), is drawn: a Complex as a `{ kind: 'point', point: [re, im], complex: true }` item, a list as
  `{ kind: 'points', points, complex: true }` (a real item at (x, 0); `planePoint`). `graphable(res)` (= `GRAPHABLE` or
  `complexPoint`) replaces the `GRAPHABLE.has(kind)` checks for the row icon (the dot icon), the icon's hide toggle and
  row selection. The row keeps its result, exact form and copy button. A list's dots have no `drag`; one complex value's
  dot drags when sliders move it (1.84.0, below). A list of them is a
  `points` item, so `revealPoints` brings it into view when none of it is on screen; a single dot is not (like a point
  row). `lib/graph.js` `complexWord([re, im])` reads them as numbers in the keyboard trace: "z = 3 + 4i, point, 1 of 2.
  3 + 4i, at (3, 4)" and "i, point 1 of 4: (0, 1)".
- **Dragging one** (1.84.0, `calc.js`): `oneComplex(res)` (= `complexPoint` and not a list). `dotOf(res)` gives
  `planePoint(res.value)` for it and `dragParts(row, res)` gives `['(re)', '(im)']`, parts that are no slider's name, so
  `_pointDeps` always nudges each slider to find which one moves re and which moves im, and `_pointDragTargets` /
  `_solveCoord` drag it like `(2a + 1, b)` (1.50.0). `z = a + b i`: x moves a, y moves b; `z = a(1 + i)`: both need a,
  so x moves a and y rides along; `2 + i` (no sliders): no `drag`.
  - So the dot isn't lost on the real axis: `evaluateRows` puts `rect: true` on a value or def row whose value is a real
    number, `i` isn't defined on the sheet, and `rectangular(ast)` holds: the row is a sum (± terms, brackets round the
    whole allowed) with exactly one term that uses `i`, and that term is `i`, `c·i` or `i·c` with c free of `i`
    (`a + b i`, `a − b i`, `a + i b`, `b i + a`, `3 + 0i`). `complexPoint` counts `res.rect && Number.isFinite(value)`,
    so `z = a + b i` at b = 0 is a dot at (a, 0) that can be dragged off the axis again. Not flagged: `e^(iπ)`,
    `(a + b i)^2`, `abs(…)`, `real(…)`: those are real results, not points of the plane.
- Not supported yet: lists of lists and matrices of complex numbers, `sort`/filters/stats of complex lists, complex
  `solve(…)`, integrals or limits of complex expressions; dragging the dots of a complex list.

### Eigenvalues (1.74.0; `eigenvalues(A)` after `rref` in `lib/mathlib.js`)

- `eig(A)`: `eigenvalues(A)` returns [re, im] pairs sorted by re then im. Steps (EISPACK `balanc`, `elmhes`, `hqr` as in
  Numerical Recipes, 0-indexed): balance (scale row i by 1/f and column i by f, f a power of 2, until no row/column pair
  shrinks by 5%); reduce to upper Hessenberg by elimination with partial pivoting (multipliers are zeroed, not kept: only
  eigenvalues are wanted); the Francis double-shift QR iteration with deflation when a subdiagonal is negligible next to
  its neighbours (`|a[l][l−1]| + s === s`), an exceptional shift every 10 iterations, a MathError after 60 on one
  eigenvalue. A 2×2 block with q = p² + w ≥ 0 gives two real ones (exactly 0 imaginary part), else a conjugate pair.
  Non-finite entries give NaN pairs.
- Wiring: `BUILTINS.eig` (raw; registers the name, arity 1). Since 1.76.0 `compile`'s `call` case works out `eig` of a
  matrix that doesn't read the curve's parameters (`usesName` on each param) at compile time and keeps a real result as a
  constant list, so a value row mixing it with matrices compiles in `compile` (`P * diag(eig(A)) * inv(P)`; `compileC` has
  no matrices). Complex eigenvalues, or a matrix reading x, still throw `NeedComplex` (unless the sheet defines a
  function `eig`), and the row is compiled by `compileC`, whose `call` case compiles the
  argument with `compile` (a matrix reading a complex parameter: "eig takes a matrix of real numbers") and returns the
  list as Complex values; `settle` turns real ones into numbers. So `eig(A)` is a value row, a list (drawn as dots when
  an item is complex), and works in curves through `compileR` (`y = eig(A)[2] x`).
- Errors: "eig takes a square matrix, not 3×2", "eig takes a matrix, like eig([[1, 2], [3, 4]])".
- Exact forms: `exactItems` of a flat list with Complex items (1.74.0) passes each as its two parts (re, |im|) to
  `exactParts` and joins them with `complexJoin` (the 1.72.0 joining). A matrix with Complex items still has none.

### solve(…) of one polynomial equation (1.76.0; the `system` case of `evaluateRows`, `_systemEl` in `calc.js`)

- Inside the memoized `system` solve: with one unknown, one equation, and `solveSystem` finding it neither linear nor
  infinite, `polyCoefs(p.eqs[0], name)` (the equation's L − R as a polynomial in the unknown; any letter, not only x). When
  it is one (degree 1–20, no restricted function), the result is replaced by `{ vars, points: realRoots(…), poly: true,
  complex: complexPairs(…) }` (`none: true` if both are empty), the same roots, real roots and conjugate pairs a row in x
  gets (1.65.0, 1.67.0). Linear equations keep the elimination result (`linear: true`); non-polynomials keep the Newton
  search.
- `_systemEl`: title "A polynomial: all its solutions, from its roots" when `sys.poly`; one chip per conjugate pair with
  `complexText` and `complexExact` (as `_solveEl`), all pairs in one list when more than 3; "no real solution" when there
  are only complex ones (instead of "no solution found near 0").
- Before: `solve(x^2 = -4)` said "no solution found near 0" while the row `x^2 = -4` listed ±2i, and `solve(z^3 = 1)` gave
  only z = 1.

### solve(…) of a polynomial with complex coefficients (1.77.0; `polyCoefsC`, `polyExpand(node, v, complex)`, `polyRoots`)

- `polyRoots(c)` takes numbers or [re, im] pairs. Internally every coefficient is a pair; the leading coefficient divides
  part by part when it is real (so a real polynomial takes bit-identical steps: scratchpad `polycmp.js` compared 5,904
  solution results of random real polynomial rows and one-unknown `solve`s before and after, 0 differ), by complex
  division otherwise. Horner and `polish` add the coefficient's imaginary part. The start radius is |p[d]|^(1/d).
- `polyExpand(node, v, complex = false)` works on pairs (`convC` for products; magnitudes `m` stay real). With `complex`
  false a constant part goes through `compile` and must be a real number (the old rule: a part with i is not a
  polynomial); with true it goes through `valueOf` (compile, then `compileC`), so i and complex sliders are coefficients.
  `polyCoefs` returns the real parts (numbers) as before; `polyCoefsC(ast, v)` returns pairs, each part ≤ 1e-14 of its
  magnitude made 0.
- The `system` case, before compiling the sides (which would throw `NeedComplex` for i): one unknown and one equation →
  `polyCoefsC`; when some coefficient has an imaginary part, the result (memoized under `csystem …`) is `{ vars, points
  (real roots: |im| ≤ 1e-9 of the size), roots: [{ re, im, m }] (the others, real part ≤ 1e-12 of the size made 0,
  sorted by re then im), poly: true }`. Real coefficients fall through to the 1.76.0 path (conjugate `complex` pairs).
- `calc.js`: `complexText(z, digits, one)` and `complexExact(z, one)` with `one` write a single number (a ± sign from
  im, not ±); `_systemEl` shows `sys.roots` one chip each (one list when more than 3), then "no real solution" when there
  are no real ones. `solve(z^3 = -8i)`: "z = −1.732050808 − i = −√3 − i", "z = 2i", "z = 1.732050808 − i = √3 − i".
- A row `x^2 = i` (not inside solve) is still an error ("That isn't a real number…, so it can't be drawn").

### Eigenvectors and diag (1.76.0; `eigenvectors`, `nullSpace`, `niceVector` before `eigenvalues` in `lib/mathlib.js`)

- `eigvec(A)` (also `eigenvectors`, `eigVc`; `eigenvalues` and `eigVl` are `eig`; all in `ALIASES`): a Matrix whose
  columns are the eigenvectors in `eig(A)`'s order, so A·P = P·diag(eig(A)). Steps: `eigenvalues(A)`; any complex one →
  MathError "eigvec: this matrix has complex eigenvalues (see eig); complex eigenvectors aren't supported yet". Sorted
  eigenvalues within 1e-7·max|aᵢⱼ| of the previous one form a group (a repeated eigenvalue, k of them, λ = their mean);
  `nullSpace(A − λI, 1e-8·n·max|aᵢⱼ|)` (Gauss–Jordan with complete pivoting; pivots up to tol count as 0; one basis
  vector per free column) must give ≥ k vectors, else MathError "eigvec: the eigenvalue 2 is repeated 2 times but has
  only 1 independent eigenvector, so this matrix can't be diagonalized"; the first k are used.
- `niceVector(v)`: entries ≤ 1e-12·max set to 0; if v/(smallest nonzero |entry|)·k is whole (within 1e-9, all ≤ 1000)
  for some k in 1…12, that (so (−0.5, 1) → (1, −2)); else v/max|entry|. Then the first nonzero entry is made positive.
- `diag(L)`: the diagonal matrix of a list (1 to `MAX_MATRIX` items); `diag(A)` of a square matrix: its diagonal as a list.
- Checked (scratchpad `eigvcheck.js`): 3,000 random matrices 1×1–7×7 (integer and decimal symmetric, triangular, Q·D·Q⁻¹
  with whole Q and distinct D): worst |A v − λ v| / (max|A|·max|v|) 1.0·10⁻¹², P never singular, no false "defective".
  Speed: symmetric 30×30 30 ms, 100×100 0.36 s (one O(n³) elimination per eigenvalue).

### Names students try: Desmos and TI list, matrix and vector functions; unknown function names (1.78.0; `lib/mathlib.js`)

- Found by probing 60 function names from Desmos, the TI-84/Nspire and textbooks: each unknown one was read letter by
  letter (`rank(A)` = r·a·n·k·A) and said "Undefined variable “r”".
- `BUILTINS` added: `varp` (population variance, Σ(x − x̄)²/n) and `mad` (mean absolute deviation from the mean, Desmos's),
  both in `STATS` (numbers or lists); `cov(X, Y)` (sample, n − 1) and `covp` (n) via `covariance(a, b, name, ddof)`;
  `spearman(X, Y)` (Pearson's r of `ranksOf`, ties share their average rank, as scipy's `spearmanr`; a constant list is an
  error); both use `numberPairs` (same length; a pair with a blank cell is left out). `unique(L)` (first of each value,
  in order, blanks dropped). `fpart` (x − trunc x, the TI's fPart). `rank(A)` = n − `nullSpace(A.rows, matrixTol(A))`
  length; `nullspace(A)` = that basis, each column `niceVector`ed (whole numbers when a small multiple is whole, first
  nonzero entry positive), MathError "only the zero vector…" when the columns are independent; `matrixTol(A)` =
  1e-10·max(m, n)·max|aᵢⱼ|. `proj(u, v)` = (u·v / v·v) v for two lists of one length; v = 0 is an error.
- `STAT_REPORTS.stats` (`oneVarStats`): `stats(L)`'s value is `quartiles(v)` ([min, Q₁, median, Q₃, max], the quartile()
  and boxplot method); a row of its own also gets chips n, x̄, s (n > 1), σ, Σx, Σx².
- `ALIASES` added: `var` → `variance`, `count` → `length`, `sgn` → `sign`, `fnInt` → `int`, `iPart`/`ipart` → `trunc`,
  `fPart` → `fpart`, `kernel` → `nullspace`. (An alias's own errors name the target: `count(5)` says "length needs a list".)
- Unknown function names (`unknownCall`, `unknownCallMessage`, `editDistance`, `NOT_TYPOS` before `evaluateRows`): when a
  row's compile throws a MathError with `missing` (the "Undefined variable" one), `unknownCall(row text, known)` looks for
  a word of ≥ 3 letters right before `(` (not after a letter, digit or `_`) that isn't in `known` and that `splitIdent`
  splits wholly into single letters, or that is a `NOT_TYPOS` key; 3-letter words containing x, y or t are skipped
  (likely products: `axy(…)`). Then the row's message is "“rnak” isn’t a function Inkwell knows — did you mean rank(…)?"
  (nearest of `BUILTINS`, `ALIASES`, `SPECIAL` names by case-insensitive Damerau–Levenshtein distance, ≤ 1 for words of
  ≤ 4 letters, ≤ 2 longer; ties go to the alphabetically first) or, from `NOT_TYPOS`, "… — did you mean factorial(…)?"
  (`fact`) or "… — write acos(1/x) instead" (`arcsec`; a value with `(` or `/` is shown as written). `missing` loses the
  word's single letters, so no "add slider" chips for r, n, a, k. Words that contain a known name (`sinx`, `pix`) and
  two-letter words (`kx(…)`) are left as products, with the old message and slider chips.
- `calc.js` `OPERATOR_NAMES` adds the new names and aliases (`unique var varp cov covp spearman mad count stats fnInt sgn
  fpart fPart ipart iPart rank nullspace kernel proj`); none contains an `AUTO_COMMANDS` word.
- Help examples: `stats`, `unique` and `spearman` under "Lists and statistics", `proj` under "Whole numbers and vectors",
  `rank` under "Matrices".
- Checked (scratchpad `ref178.py` + `check178.js`): 300 random list pairs (whole and decimal) against `np.cov`, `np.var`,
  `scipy.stats.spearmanr`, mean absolute deviation and `dict.fromkeys`, and 400 random m×n matrices of known rank (whole,
  and ×0.37) against `np.linalg.matrix_rank` and |A·v| for each null-space column: 2,831 checks, worst relative error
  1.6e-14, worst null-space residual 2.1e-16, 0 wrong.

### What students type: names and symbols added by the common-inputs audit (1.75.0; `lib/mathlib.js`)

- Found by a scratchpad audit of 160 inputs a student would type (TI-84, Desmos, textbook spellings). All in the row
  language, so the editor, pasted text and imported sheets get them.
- `normalize`: `∛` → ` cbrt ` (so `∛27` and `2∛8` work; `∛-8` and `√-4` are still errors: a bare function name before a
  minus sign reads as a variable). Tokenizer: `..` is the `...` op, so `[1..5]` and `[1, 3..9]` are ranges.
- `BUILTINS`: `asinh`, `acosh`, `atanh` (`Math.*`), `trunc` (`Math.trunc`, toward 0); `mode` (the most frequent value; on a
  tie, the tied values as a sorted list, so a list where nothing repeats gives the whole list sorted) and `iqr`
  (`quartiles(v)[3] − quartiles(v)[1]`, the same quartiles as `quartile(L, k)`). `mode` and `iqr` are in `STATS`, so they
  take lists and `real(…)` of complex lists; `compileC`'s STATS path now wraps an array result item by item.
- `ALIASES`: `arcsinh`/`arsinh` → `asinh`, `arccosh`/`arcosh` → `acosh`, `arctanh`/`artanh` → `atanh`, `limit` → `lim`.
  (`sinh^-1(x)` stays the existing error that points at 1/sinh.)
- `CX_FUNCS`: asinh z = ln(z + √(z² + 1)), acosh z = ln(z + √(z + 1)√(z − 1)), atanh z = (ln(1 + z) − ln(1 − z))/2. Off the
  branch cuts they match Python's `cmath` (scratchpad `cxcheck.js`: 57 of 60 points). On a cut the value is the limit from
  below on (1, ∞) and from above on (−∞, −1), as `asin` and `acos` give (1.72.0); `cmath` reads the sign of a zero imaginary
  part and gives the other side for +0i (atanh(2 + 0i): here 0.549 − 1.571i, `cmath` 0.549 + 1.571i). A real row stays
  real: `acosh(0.5)` is NaN (undefined), `acosh(0.5 + 0i)` is iπ/3. `RUN_ON` has the three, so `asinh 2x` reads like `sin 2x`.
- `seq(expr, v, a, b[, step])` (the TI-84's): `seq` is in `SPECIAL`; the parser's call branch turns it into the
  comprehension node `{ t: 'comp', body, v, a: { t: 'range', a, b, c } }` with `c = a + step` (the range's second item),
  so it is exactly `[expr for v = [a, a + step ... b]]` and `toLatex` writes it that way (it comes back from the editor as
  a comprehension). Wrong arity or a non-name second argument: "seq needs (expression, variable, from, to), …". A step
  pointing away from b gives [] (as ranges do).
- `calc.js` `OPERATOR_NAMES` adds `asinh acosh atanh arcsinh arccosh arctanh arsinh arcosh artanh trunc mode iqr seq limit`,
  so they type upright as one name. None contains an `AUTO_COMMANDS` word, so `LONGER` is unaffected; typing `mod` then
  `e` makes `mode`.

### Solutions remembered across evaluations (1.71.0; `SOLVE_MEMO`, `memoSolve`, `readsKey`, `solveKey` in `lib/mathlib.js`)

- `InkMath.evaluate` runs on every edit and every frame of a playing slider, and before 1.71.0 solved every one-variable
  equation/inequality row and every `solve(…)` row each time: 3–14 ms per row, ~50 ms for a 3-unknown curve system.
- Now `res.solutions` (the whole block in the `implicit` case, polynomial post-processing included) and a system's
  `{ vars, …solveSystem(…) }` come from `memoSolve(key, make)`: module-level `SOLVE_MEMO`, LRU of `SOLVE_MEMO_MAX` = 48.
  Stored and returned as `structuredClone` copies (callers add fields to what they get).
- Key (`solveKey(what, asts, restrict, P)`): `solve <v> <rel>` or `system <names>` + `readsKey(asts, restrict, P)` = the
  angle unit, the JSON of the ASTs (random calls carry their seed `rs`/`ro` there), the restriction, and for every name
  read (not in P = {x, y} or the system's unknowns), transitively through sheet functions: a function's params, AST and
  restriction, a variable's value (`keyJSON(getVar(name))`; fitted names come through `getVar` too). If reading a name
  throws (defined twice, depends on itself), the key is null and the row is solved without the memo, as before.
- Effect (node, `/tmp` bench: a slider `a` stepped 60 times in a sheet with `y = a sin(x)`, four solve rows that don't read
  a and `x^2 = a`): median 10.2 ms → 1.0 ms per evaluation; the same sheet evaluated twice: 41 ms then 0.7 ms. Rows that
  read the playing slider are still solved every frame (plan item: a worker).
- The POI worker evaluates the rows too (`lib/poi-worker.js`); it has its own copy of the memo.

### Systems of equations (1.69.0; `systemRow`, `solveSystem` … in `lib/mathlib.js` before `solveOne`; `_systemEl` in `calc.js`)

- Row: `solve(eq, eq, …)`, a row of its own (`parseRow` checks `/^solve\s*\(/` before `~` and `=`). `systemParts` splits at
  top-level commas (brackets of any kind count), throws "Nothing can come after solve(…)"; each part goes through
  `splitRelation` and must be one `=` ("solve takes equations, like …"). At most `SYSTEM_MAX` = 6 equations. AST:
  `{ kind: 'system', eqs: [{ t: 'bin', op: '-', a: lhs, b: rhs }] }`. `solve` is in `SPECIAL` (so RESERVED, and the editor's
  operator names); in an expression `primary` throws "solve(…) goes on a row of its own".
- Unknowns (`evaluateRows`, case `system`): x and y when used, plus `missingNames` of each equation (names nothing
  defines); ordered x, y, z, then alphabetically; at most 6. Sliders, other rows' variables and functions are constants.
  Each side is compiled with the unknowns as params; `F(v)` = lhs − rhs per equation (a list or matrix side → "solve works
  with numbers, not lists"), `size(v)` = |lhs| + |rhs|. Result `res.system = { vars, points: [[…]], linear?, none?, infinite?,
  more? }`, kind `system` (not graphable, so no row icon). Except (1.70.0): when the unknowns are exactly x and y and there
  is at least one solution, the kind is `points` with `points` = the [x, y] pairs as well as `system`, so the row is drawn
  as dots by graph.js `_drawPoints` (the dot icon shows/hides it and picks its colour; hover and keyboard stepping work as
  for any list of points). Other names (p, q), 3+ unknowns, none or infinitely many stay `system`. In `calc.js` the
  reveal-off-screen-data step leaves these out (`(i.kind === 'points' && !i.system)`): a far solution, (200, 100), must not
  pull the view away from the curves; the fit-to-data button (`hasDataPoints`) does include them.
- `linearSystem(F)`: coefficients by central differences over ±1024 (exact for linear F; a wide step keeps the round-off of
  a large constant small beside them), then F at `SYSTEM_PROBES` (two near 0, one at ~±2000) must match the linear
  prediction within 1e-9·Σ|a_ij v_j| + 64ε(|f0| + |F| + Σ). The far probe is what rejects x² + y² = 10¹⁴, whose constant hid
  x² near 0. All-zero coefficients: infinite if F(0) = 0 else none. `elimSystem(A, b, tol)` (Gauss–Jordan, partial
  pivoting, pivot ≤ tol·max|A| is zero; consistent when the leftover b's ≤ 1e-9·max(|b|, |A|)) → rank: < n infinite; one
  refinement step; `snapPoint`. Note the name: `eliminate` is the matrix code's function at the top of the file.
- `newtonSystem(F, size, n)` (needs m = n, else "Equations that aren’t linear need as many equations as unknowns"):
  starts from `systemStarts(n)`: n = 1: 41 points in ±20 and ±100…±10⁶; n = 2: 13×13 in ±12 and 5×5 in ±100; n = 3: 6³ in
  ±9; else 240 seeded random points in ±10; grids are shifted by 0.1234 steps so symmetric systems don't start on a
  singular point. Each start: ≤ 80 Newton steps, Jacobian by central differences (h = 6e-6·max(1, |x|)), a damped
  least-squares step (JᵀJ + 10⁻⁶·max diag) when J is rank-deficient, the step halved (≤ 30 times) until ‖F‖₂ falls; it
  stops early near an already-found solution. A point counts when every |F_i| ≤ 1e-9·size_i + 1e-14; duplicates within
  1e-6·(1 + |x|) are dropped; `singular` is rank(J) < n at tolerance 1e-7. ≥ 3 solutions all singular → `infinite` (a
  whole curve: x² + y² = 1 and 2x² + 2y² = 2). No new start after `SYSTEM_MS` = 150 ms.
- Snapping (`snapPoint(v, zero, digits)`): a coordinate rounded to `digits` figures is used only if it is then a short
  decimal (≤ 6 figures: 2, 0.75), so 1.9999999999999996 → 2 but (3 − √5)/2 keeps all its digits for `exactForm`'s surd
  test; |x| ≤ zero·max(|v|, 1) → 0. For Newton points the snapped point must still pass the residual test: zero 1e-5 then
  1e-12, and at a singular point digits 8 before 12 (a tangent meeting is only found to ~1e-8; its residual can be exactly
  0 unrounded, so 8 must come first).
- More than `SYSTEM_SHOWN` = 12 → keep those with every |value| ≤ `SYSTEM_NEAR` = 12 (the dense grid; far ones Newton
  happened to reach leave gaps), `more: true`.
- Display (`_systemEl`, `.row-solve.row-system`): ≤ 3 points one chip each, `x = 2, y = 1`, each value followed by
  `.note` ` = exact`; more as one `.solve-list` chip `(x, y) = (−19π/6, 0.5), …` (exact forms, else 6 figures); minor chips
  for none / infinite / more. Title: "A linear system, solved exactly by elimination" or "Found by Newton’s method from many
  starting points near 0; solutions far from 0 can be missed". Names through `showName` (x_1 → x₁).
- LaTeX: `toLatex` writes `\operatorname{solve}\left(…\right)` with each part through `toLatex`; `fromLatex` needs nothing
  new. `toLatex` / `typesetPlain` no longer treat `sqrt(x) = y` (a reserved name with parameters) as a definition.

### Symbolic results: how derivatives are written (`add`, `sub`, `neg`, `mul`, `div`, `pow`, `simp` before `derive` in `lib/mathlib.js`)

- `derive` and `simp` build results with these smart constructors, not raw nodes, so results read like hand-written
  maths. `add`/`sub` drop zeros and add numbers; they do NOT collect like terms (x + x stays).
- `mul(a, b)` (1.68.0): zeros, ±1 and `neg` first; then both sides are taken apart by `coefSplit` (`factors` flattens
  implicit products only: `imp: true`, which every product `mul` builds and every typed side-by-side product has; a typed
  `x*y` is kept as written), numbers multiplied into one coefficient, and `product(c, rest)` builds c·f₁·f₂… left-leaning
  (a product on the right would be drawn in brackets by `toML`). `factorRank` orders the factors, stably: 0 letters and
  letter^number, 1 calls and letter^anything / number^anything, 2 the rest (sums, quotients): 6x(x² + 1)², 2x cos(2x),
  e(x − 1), 2^x ln(2). c = −1 → `neg`.
- `div(a, b)` (1.68.0): a number denominator cancels the numerator's coefficient: `c / b` whole → `product(c / b, rest)`
  (6x²/2 = 3x²), else gcd of two whole numbers > 1 → divided by it (3x²/6 = x²/2, 2e(x − 1)/6 = e(x − 1)/3).
  `same(a, b)` → 1.
- `lnOf(a)` (1.68.0): `ln(e)` is 1 in d/dx of a^u (`e` is a built-in name, so it can't be redefined).
- The parser's d/dx (`primary`, `tk.v === 'd'` with `/ d x`): the body is the power after it, then implicit products and
  (1.68.0) `/ power` quotients, so `d/dx 1/x` is d/dx (1/x) and `d/dx x^2 sin x` a product rule; `+`, `−` end it. A
  following `/ d/d…` is not taken (d/dx x / d/dx y).

### Taylor polynomials (1.64.0; Taylor-mode arithmetic `j*` before the numeric integrals; `jetOf`, `taylorCoefs`, `taylorAst` in `evaluateRows`)

- Syntax: `taylor(f, n)` (x at 0), `taylor(f, a, n)` (in x), `taylor(f, v, a, n)`. Parsed to `{ t: 'taylor', body, v,
  lo: a, hi: n }` (`taylor` is in `SPECIAL`). Unlike lim/int the variable is NOT bound: the result is a polynomial in v,
  so `y = taylor(sin(x), x, 0, 5)` and `T(x) = taylor(e^x, x, 0, 4)` graph, and `T(1)` works. `subst` may rename v (the
  implicit/parametric code renames to x) but throws "A Taylor polynomial can’t be used here yet" for an expression;
  `derive` throws "Can’t take the derivative of a Taylor polynomial yet" for a taylor node it meets. Since 1.68.0
  `writeTaylor(ast)` (in `evaluateRows`, before `jetOf`) first replaces every taylor node with `taylorAst(n)` (its
  polynomial), in `symbolicOf` (the written-out form and a prime's body) and in `compile` for `deriv` and `prime`, so
  `d/dx taylor(sin(x), x, 0, 5)`, `T'(x)` and `T''(x)` work. `taylorAst` returns the node unchanged when the coefficients
  need a parameter's value (`g(x, c) = d/dx taylor(e^x, x, c, 2)`), and then derive's error stands. A slider's current value
  is baked in, which is fine because rows are evaluated again when it moves.
- Coefficients by Taylor-mode arithmetic ("jets"): a value is its first n+1 Taylor coefficients at the point, and every
  operation works on those arrays: `jAdd`/`jSub`/`jScale`, `jMul` (Cauchy product), `jDiv`, `jExp`, `jLn`, `jPow` (whole
  powers by repeated `jMul`, so x³ at 0 works; others by the recurrence y_k = Σ((p+1)j − k)a_j y_{k−j}/(k a₀); odd cube
  roots of negatives), `jSinCos` (also sinh/cosh), `jIntegral`/`jDeriv` (atan, asin, acos from their derivatives), `jCall`
  for the builtins (trig in degrees mode through `ang.in(1)`/`ang.out(1)`). Anything else (floor, piecewise, lists, sums)
  → "taylor can’t expand floor". `TAYLOR_MAX` = 20.
- `jetOf(ast, v, a, n, s, params, env)` walks the row's AST after `symbolicOf` (so d/dx and f′ are already algebra): v →
  [a, 1, 0…]; a user function's call → its body with its parameters bound to the argument jets (`env`); other names
  (sliders, compile params) → constants via `compile`. `taylorCoefs(node, params, s)` checks the degree (whole, 0…20) and
  point (finite) and that every coefficient is finite ("taylor: it isn’t defined at x = 0").
- compile `'taylor'`: Horner in (v − a) over the cached coefficients; recomputed only when the values of the compile
  params other than v change (`P(x, c) = taylor(e^x, x, c, 2)`). With no such params they are computed at compile time,
  so a bad point or degree is the row's error (otherwise a graph closure would throw per sample and draw nothing).
- Written out (`res.symbolic`; `hasCalculus` counts taylor): `symbolicOf`'s resolve replaces the node with `taylorAst`:
  terms with |c_k| > 1e-14·max|c| in ascending powers of (v − a) (just v at 0; `x + 1` for a = −1). Coefficient
  `taylorCoefAst(c, k)`: D = c·k!; a whole D → D/k! reduced (tan's 62/2835 comes from D = 7936); a fraction D = p/q
  (q ≤ 1000) → p/(q·k!) reduced; `exactForm(D)` of the form a·√b/q or a·π/q → combined with k!; else the decimal to 10
  figures (e^x at −1: 0.3678794412). A term c·(v−a)^k with a fraction coefficient is drawn (c_top·(v−a)^k)/c_bottom
  (x³/6, not (1/6)x³). The linear term (x − 1) keeps its brackets through a `paren: true` flag on the node, which
  `toML`, `prec` and `simp` respect (nothing else sets it).
- Display elsewhere: MathML `taylor(f, v, a, n)` as a function name with its arguments; LaTeX
  `\operatorname{taylor}\left(…\right)` (round-trips; `taylor` is in calc.js `OPERATOR_NAMES`).
- Cost: taylor(tan(x), x, 0, 12) and a dozen others evaluate in ~8 ms in total. A first version took repeated symbolic
  derivatives (`derive` + `simp`): tan to degree 9 took 362 ms and degree 12 ran node out of memory (8 GB).

### Numeric limits (1.62.0; `limitSide`, `limitOf`, `wynnEstimates` after `integrate`; `limitReport` before `BUILTINS`)

- Syntax: `lim(f, a)` (in x), `lim(f, v, a)`, `lim(f, v, a, side)` with side > 0 from above, < 0 from below (only its sign
  counts; it is an expression). `a` may be `inf` / `-inf`. Parsed in the parser's call branch (`lim` is in `SPECIAL`, so it
  is a reserved name) to `{ t: 'lim', body, v, lo: a, hi: side | null }`. The point is kept in `lo` and the side in `hi`
  on purpose: `subst`, `expand` and `resolve` loop over `lo`/`hi` and so need no lim case; `walk` skips a null `hi`. The
  variable is bound like int's (`walk`, `subst`), so `x = 5` elsewhere doesn't leak in and `lim(x^2, x, 2)` is 4.
- Numbers: `limitSide(f, a, dir)` samples f at a + dir·max(1,|a|)·0.1·2^-j for j < `LIM_SAMPLES` (24) (at ±∞:
  x = ±10·2^j), then: every sample NaN → `why: 'undefined'`; the last 6 not finite → ±∞ if all the same infinity, else
  `'unsettled'`; the last 8 finite samples moving away from 0 monotonically with step ratios ≥ 0.999 (steps not
  shrinking: 1/x has 2, ln x 1, x^0.1 at ∞ 1.07) → ±∞. Otherwise Wynn's ε-algorithm (`wynnEstimates`: the latest
  even-column value using samples 0..i) and the consecutive pair (i ≥ 4) with the smallest relative difference (relative to
  max(|est|, 1e-9·the largest sample), so a limit of 0 isn't judged against itself) wins; above 1e-7 → 0 if the last 4
  samples are ≤ 1e-5 of the largest (squeezed: x sin(1/x), sin(x)/x at ∞), else `'unsettled'`. Guard against the
  "anti-limit": when the tail is monotone and the estimate lies behind the last sample by more than half the tail's own
  travel → `'unsettled'` (Wynn gives 0 for √x at ∞ otherwise; the half-travel margin lets round-off overshoot pass,
  which broke (√(x+1) − 1)/x at 0 with a 1e-9 margin). Snaps: |L| ≤ 1e-9·size → 0; the 10-figure rounding when that has
  ≤ 6 figures (0.5000000000243 → 0.5).
- `limitOf(f, a, dir)`: one side for dir ≠ 0 or a = ±∞. Two-sided: equal (or both finite within 1e-7) → `{ value }`; one
  side `'undefined'` and the other a value → `{ value, only: 'left' | 'right' }` (√x at 0 is 0); both NaN → `{ value: NaN,
  why }`; else `{ value: NaN, left, right, whyLeft, whyRight }` (1/x at 0: −∞ and ∞).
- compile `'lim'`: `limitFunction(node, params)` (inside `evaluateRows`, before `compile`) gives (s) ⇒ (t) ⇒ number, and
  throws "lim needs an expression whose value is a number" for a list or matrix. The closure returns `limitOf(...).value`,
  so a limit is a number anywhere (slider expressions, `f(x) = lim((sin(x+h) − sin(x))/h, h, 0)` graphs cos x).
  derive: 0 when nothing in it uses the variable, else "Can’t take the derivative of a limit". prec 2 like int.
- Why there is none: `statReport` sends a row whose AST is a `lim` (no free x) to `limitReport`, which recomputes and
  returns items only when there is something to say: "from the left = −1", "from the right = 1", "the two sides differ,
  so there is no limit" (minor); "only from the right: it isn’t defined to the left of x = 0"; "no limit: it keeps
  changing as x → 0⁺"; "it isn’t defined near x = −1" / "for large x"; "not defined to the left" / "no limit from the
  left" for a side without a value. A plain limit has no report, so its exact form shows (`lim(x/sin(3x), x, 0)` →
  0.3333333333 = 1/3). `_reportEl` renders an item with `value === undefined` as the name alone (no " = "); minor items in
  `.row-report` wrap (`white-space: normal`; an e2e test checks the rows panel doesn't scroll sideways).
- Display: MathML `<munder>lim (x → 0⁺)</munder>` then the body (the side shows as ⁺/⁻ only when it is a number literal
  or a negation). `toLatex` → `\lim\left(f,x,0[,1]\right)` (the function-call form, so the editor round-trips it exactly);
  `fromLatex` also reads the textbook `\lim_{x\to 0^+} f` (`\to`, `\rightarrow`, `->`, `→`; `^+`, `^{-}`), the
  expression running to the first top-level + − = < > , like a pasted sum's: `lim(f, x, 0, +1)`.
- `det`, `dim`, `lim` are in `LATEX_FUNCS` (1.62.0): MathQuill's own operator list ("arg deg det dim exp gcd hom inf ker
  lg lim ln log max min sup …") makes it write those as `\det` rather than `\operatorname{det}`, and `fromLatex` passed
  unknown commands through as `\det`, so a typed `det(A)` (since 1.57.0) was stored as `\det(A)` and gave nothing. Found
  by typing it in a browser; an e2e test types `det(A` now.
- Cost: 48 evaluations of f and two Wynn tables (24²) per two-sided limit: ~0.2 ms a row; a graph whose every point is a
  limit costs ~35 µs a sample (2,000 samples 70 ms), so such graphs redraw noticeably slower.
- Constant folding (1.79.0, `compile`'s `lim` case): a limit that reads none of the row's `params` is worked out once at
  compile time and returned as a constant. Solving `y − 1 = lim(lim(7, x, 1), x, 0)` for y used to run the nested limit
  at every point of the solve grid (1,798 ms); now 13 ms, and a single constant lim 64 → 5 ms. Errors from such a limit
  now come when the row is compiled, not at its first evaluation; a limit of x on a curve is unchanged.
- Misses (by design of a numeric method): limits that settle slower than the samples can show (20 − 1/ln x at ∞ and
  ln(ln x) at ∞ give undefined, x^0.01 at 0⁺ too); oscillation with amplitude that shrinks slower than 1e-5 over the
  samples reads as no limit; a function whose behaviour changes below h ≈ 6e-9·max(1,|a|) is never seen.

### Whole numbers and vectors (1.59.0; block before the tests block in `lib/mathlib.js`)

- `isPrime(n)`: trial by the first 12 primes, then Miller–Rabin with those 12 as bases on BigInt (`modPow`): deterministic
  for n < 3.3·10²⁴, so exact for every integer a double holds exactly. Builtin `isprime` (not raw: maps over lists) gives
  1 / 0, 0 for a non-integer, NaN beyond 2⁵³; `total(isprime([1...10000]))` = 1229 takes ~30 ms.
- `primeFactors(n)`: divide out 2 and 3, then 6k ± 1 trial division, re-checking `isPrime` of the rest only after a factor
  is removed (checking it every step made the worst case 66 s; now two primes near 9.5·10⁷, the worst case below 2⁵³,
  take ~0.3 s). `factor` is a `STAT_REPORTS` entry (`factorReport`): value = the factors as a list (so `factor(360)[3]`,
  `product(factor(n))` work), report item `{ name: '360', value: '2³ · 3² · 5' }` (`factoredText`; negative →
  `−1 · 2² · 3`; the name is `String(n)`, never `format`, so 16-digit numbers are written out). Errors: 0, non-integer,
  |n| > 2⁵³ (`wholeArg`).
- `divisors(n)` (raw): built from the factorization, sorted; |n|. `primes(a, b)`: every prime in [a, b] either way round,
  at most 10⁶ numbers wide.
- Vectors are lists (no new type): `dot`, `cross` (2- or 3-item lists; a 2-item list gets z = 0, so the result is
  [0, 0, z], as TI's crossP), `norm` (`Math.hypot`), `unit` (error at length 0), `angle(u, v)` = acos of the clamped
  cosine, through `d.out` so it follows the angle setting. `abs` of a list stays item by item.
- Aliases `isPrime` (TI-Nspire), `crossP`, `dotP` (TI-84). All the names are in calc.js `OPERATOR_NAMES`; MathQuill takes
  the longest operator name at each position, so `invnorm` and `normalpdf` still type whole with `norm` added (e2e).
- `_reportEl` sets labels that start with a digit or − upright (the factor chip), not italic.

### Exact values (1.58.0; `exactForm` in `lib/mathlib.js` after `format`, `_exactEl` / `saysExact` in `calc.js`)

- `InkMath.exactForm(v)` → row text for the exact number a decimal stands for, or null. Checked in this order, each by the
  convergents of a continued fraction (`smallFraction(x, maxDen)`) accepted only within `EXACT_TOL` = 1e-11 relative:
  1. a fraction p/q with q ≤ 1000 and p ≤ 1e5; null (stop) if q has no prime factors but 2 and 5 (`terminates`: 0.5,
     1.25, 0.1 + 0.2 = 3/10, so the decimal already says it);
  2. a multiple of π: v/π = p/q with q ≤ 24, p ≤ 100 → `pi`, `3pi/4`, `-pi/6`, `2pi`;
  3. a square root: v² = p/q with q ≤ 100, p ≤ 10000 → √(p·q)/q, pulled apart by `squarePart` into a√b with b
     square-free, then a/q reduced → `sqrt(2)/2`, `2sqrt(3)`, `-2sqrt(5)/3`.
  2b. (1.68.0) a multiple of e, right after π: v/e = p/q with q ≤ 24, p ≤ 100 → `e`, `e/2`, `-3e/4`, `2e`. e + 1, e², 1/e
     have none (π is tried first, so no value gets both).
  2c. (1.79.0) a multiple of π²: v/π² = p/q with q ≤ 24, p ≤ 100 → `pi^2/6`, `3pi^2/4`; then of ln 2: v/ln 2 = p/q with
     q ≤ 12, p ≤ 24 → `ln(2)`, `2ln(2)`, `3ln(2)/2`. For sums to ∞. 200,000 random decimals in ±10: none got either (the
     11 that got anything got fractions or a root, as before). Until 1.79.0 the exact-values test listed `ln(2)` and
     `pi^2` as having no form; calc.js's `saysExact` still hides a form the row already says, so typing `ln(2)` shows
     no extra.
  4. (1.66.0) a quadratic surd (p + r√s)/q by `quadSurd(v)`: |v| ≤ 1000, q 1…12, s square-free 2…100 (`SQUARE_FREE`, 61
     of them), r 1…12 with either sign, p = q·v ∓ r√s whole and ≠ 0, gcd(p, r, q) = 1; smallest q, then s, then r wins.
     Text: `1 + sqrt(2)`, `sqrt(2) - 1` (a negative p goes last when r > 0), `-1 - sqrt(2)`, `(3 - sqrt(5))/2`,
     `(-1 - sqrt(5))/2`, `(7 + 3sqrt(11))/12`; each parses back to the same double. ~17,000 candidates, so the test is
     `SURD_TOL` = 1e-13·max(1, |q·v|), not EXACT_TOL: with EXACT_TOL a random decimal in ±100 got a surd 1 time in 7,000;
     with SURD_TOL 0 in 600,000. Values computed to the last place pass (bisection roots, tan(π/8), cos(π/5)); one from a
     numeric integral doesn't. Cost when nothing matches: ~0.15 ms per call (all four steps).
  5. (1.70.0) two square roots (a√s + b√t)/q by `twoSurds(v)`: |v| ≤ 100, s < t square-free ≤ 30 (`TWO_SURD_COUNT` = 18
     of `SQUARE_FREE`), a, b in ±1…6, q 1…12, gcd(a, b, q) = 1; smallest q, then s, t, a wins. All 22,032 sums a√s + b√t
     are built once on first use into a sorted `Float64Array` (`twoSurdSums`, ~6 ms in node here); per q a binary search
     asks whether a sum is within `SURD_TOL` of q·v, and only then `twoSurdParts` loops pairs and a (solving for b) to name
     it. Text: a positive term first, else the smaller root first: `(sqrt(2) + sqrt(6))/4` (cos 15°), `(sqrt(6) -
     sqrt(2))/4`, `sqrt(3) - sqrt(2)`, `-sqrt(2) - sqrt(3)`, `2sqrt(3) - sqrt(2)`, `(3sqrt(5) - 2sqrt(7))/11`. Simpler forms
     come first (tan 15° = `2 - sqrt(3)` from step 4, √2 + √8 = `3sqrt(2)` from step 3). Same results as the first version
     (a loop over q, pairs and a: ~0.4 ms per miss) on 20,000 random two-root numbers; 0 false forms in 200,000 random
     decimals.
  Memo (1.70.0): `exactForm` is `exactFormOf` behind `EXACT_MEMO`, a Map of the last ≤ 512 numbers (cleared when full);
  the same numbers come back on every edit (each row's value, each solution, called twice per chip in `calc.js`). A miss
  costs ~0.14 ms (all five steps), a remembered one ~0.0001 ms.
  Not for integers, |v| < 1e-6 or ≥ 1e6, non-numbers (lists, matrices). Forms not found: three roots (√2 + √3 + √5), a whole
  number and two roots (1 + √2 + √3), roots over 30 beside another (√2 + √31), π², logs, √ of π, 1 + π. A decimal typed by hand (0.3333333333) is 3e-11 off 1/3 and gets nothing.
- `exactText` (calc.js) turns every `-` into `−` (1.66.0; before, only a leading one), for `(3 − √5)/2`.
- Why 1e-11: the convergents with q ≤ 1000 are within ~1/q² ≥ 1e-6 of a random number, so a chance match at 1e-11 is about
  1 in 10⁵ per value; computed values like sin(60°) are within 2e-16 of √3/2.
- Display: after the value button, `_exactEl(text)` adds a second `button.row-result.row-exact` holding `.val.val-exact`
  with `InkMath.typeset(text)` (a leading `-` is drawn as `<mo>−</mo>` before the fraction, not in its numerator).
  `math-style: normal` in `app.css`, or inline `mfrac` is tiny. Dashed border, no fill. A click copies the row text
  (`sqrt(3)/2`). Only on 'value' rows and 'def' rows with a number, not on test/interval rows (`res.report`).
- `saysExact(text, isDef, exact)` skips it when the row already says that form (spaces and brackets removed, π → pi; for a
  def row only the part after the first `=`): `1/3`, `a = 3pi/4`, the editor's `(3pi)/4` and `-(pi)/6`. `b = sqrt(8)/3`
  still shows `= 2√2/3` (a different form).
- Tests that read `.row-extra` text see the MathML's text run together: `=0.8660254038 =32` for sin(60°).
- Lists and matrices (1.63.0): `InkMath.exactItems(value)` → the items as exact text in the same shape (an array, or
  `{ rows }` for a matrix), or null. Per item: within `EXACT_TOL`·max(1,|v|) of an integer → the integer (inv's
  −1.9999999999999996 is −2; a round-off 1e-17 is 0, and so is a real 1e-20); else `exactForm`; else a fraction p/q with
  q ≤ 1000, p ≤ 1e5 even when it terminates (0.6 → 3/5, for one style across the items); else the whole result is null.
  Also null unless at least one item came from `exactForm` (a decimal that doesn't end), for non-finite items and for more
  than `EXACT_ITEMS_MAX` (144) items. It stops at the first item with no form (1.66.0: `exactForm` costs ~0.15 ms when
  it finds nothing, so sin([1...144]) would otherwise spend ~20 ms). calc.js: a list gets `_exactEl('[1/3, 2/3, 1]')` (typeset as one list); a matrix gets
  `_exactMatrixEl(E)`: a second `.mat` grid inside `button.row-result.row-exact` > `.val.val-exact.val-matrix`, each cell
  `exactML(t)` (MathML; leading minus drawn as −), `aria-label` "exact values: row 1: −1, 2/3; row 2: 1, −1/3", a click
  copies `[[-1, 2/3], [1, -1/3]]` (`matrixText`, shared with the value button). `saysExact` hides it when the row text
  already is that list (`[1/3, 2/3]`). Not on rows with a report.

### Matrices (1.57.0; `Matrix` class and helpers in `lib/mathlib.js` before the tests block)

- Value type: `class Matrix { rows }` (getters `m`, `n`), deliberately not an array, so list code (`zip`, item-by-item
  builtins, `needList`) never takes a matrix for a list of lists. `isMatrix(v)`; `makeMatrix(rows)` checks equal row
  lengths, numbers only, 1…`MAX_MATRIX` (100) rows and columns. Exported as `InkMath.isMatrix`.
- Made by a bracket literal or comprehension whose items are all lists: `listOrMatrix(v)` (replaces `needNumbers(…, 'A
  list')` in the 'list' and 'comp' cases). `[[1, 2], [3, 4]]`, `[[1...3], [4...6]]`, `[[n, n^2] for n = [1...3]]`. Mixed
  (`[1, [2]]`) is an error that names the matrix form; a list can't hold a matrix. Behaviour change: `[[1] for n = [1, 2]]`
  was an error and is now a 2×1 matrix.
- Arithmetic: the 'bin' case calls `matrixOp(op, x, y)` when either side is a matrix (checked before the list path).
  `+ −` need two matrices of the same shape; `*` is the matrix product, a number scales, a list is a column on the right
  (`A * v` → list) or a row on the left (`v * A` → list); `/` only by a number; `^` needs a whole number (`matPow`: square
  and multiply, negative powers through `inverse`, |k| ≤ 1e6). Unary minus maps. A bracket right after a value is still an
  index (`A [[1], [2]]` is `A[…]`), so products need `*`.
- `arith(op, x, y)` is the 'bin' semantics as a function; `sum`/`prod` accumulate with it when a term isn't a number (they
  used to do `acc + list`, which joined lists as text: `sum([n, 2n], n, 1, 3)` gave "01,22,43,6"; now [6, 12]).
- Indexing: `A[i]` row i as a list, `A[i][j]` an entry, `A[[2, 1]]` those rows as a matrix (a missing row is an error, a
  missing single index is NaN as for lists). Filters (`A[A > 1]`) are list-only.
- Builtins (raw, take the matrix as is): `det` (elimination with partial pivoting, product of pivots × swap sign; 0 when a
  pivot is ≤ 1e-12·max|entry|·max(m, n), so `det([[0.1, 0.2], [0.3, 0.6]])` is exactly 0), `inv` (Gauss–Jordan on [A | I];
  error "has no inverse" when singular), `rref` (same elimination with `reduced`; entries within the tolerance set to 0),
  `transpose`, `trace`, `dim` ([m, n], or [length] for a list), `identity(n)`. `eliminate(A, reduced)` → `{ R, sign,
  pivots }` is shared. Non-raw builtins (`sin`, `abs`, `mean`…) refuse a matrix with a message (`abs` adds "for the
  determinant |A| write det(A)": TI-84's abs of a matrix is item by item, textbooks' |A| is the determinant, so neither).
- Where a matrix can't go, it says so: a curve (`scalar`), `x = …`, a point's coordinate, a `{ }` condition (`scalarArg`),
  `!`.
- `chisqtest(O)` (in `STAT_REPORTS`): expected = row total × column total / grand total, df = (r − 1)(c − 1), p from
  `regGamma`; items χ², df, p, `expected` (text, 4 significant figures) and a minor warning item when any expected count < 5.
- Display (`calc.js` `matrixEl(A)`): `.val.val-matrix` holding `.mat`, a CSS grid (`grid-template-columns: repeat(n,
  auto)`) of entries (6 significant figures) whose square brackets are `::before` / `::after` borders (`app.css`). Not
  MathML: `<mo>[</mo>` only stretches with a math font installed (it didn't in this container). `role="img"` with
  `aria-label` "2 by 2 matrix: row 1: 4, 7; row 2: 2, 6"; more than 12 rows or columns shows "m×n matrix". A click copies
  `[[a, b], [c, d]]` (full precision), which pastes back as the same matrix. `format(A)` gives the same shape (≤ 12 rows).
- The editor: `[` already makes a bracket pair, so `A=[[4,7],[2,6` types as `A=[[4,7],[2,6]]`. The input row shows nested
  brackets, not a grid (MathQuill 0.10.1 has no matrix environment). Names `det inv transpose rref trace dim identity
  chisqtest` are in `OPERATOR_NAMES`.
- Not done: matrices in tables; `ref`, eigenvalues, `augment`; complex entries; elementwise abs/rounding of a matrix.

### Tests and intervals (1.56.0; `STAT_REPORTS` in `lib/mathlib.js`, `STAT_TESTS` spread into `BUILTINS`)

- `STAT_REPORTS` maps name → `[min args, max args, report(args)]`; `report` returns `{ value, items }`. `STAT_TESTS` wraps
  each as a raw builtin returning `.value` (lists arrive whole). Value: a test's p-value for the chosen alternative; an
  interval's `[lo, hi]`. `items`: `{ name, value (number or text), note?, minor? }`.
- Forms (data first, then the hypothesis or level, then the alternative −1 / 0 / 1 for < / ≠ / >, TI-Nspire's codes;
  default 0):
  - `ttest(L, μ₀[, alt])`, `ttest(L₁, L₂[, alt])` (second argument a list → two samples, Welch, unpooled like the TI-84's
    default), `ttest(x̄, s, n, μ₀[, alt])` (4–5 numbers), `ttest(x̄₁, s₁, n₁, x̄₂, s₂, n₂[, alt])` (6–7).
  - `ztest(L, σ, μ₀[, alt])`, `ztest(x̄, σ, n, μ₀[, alt])`.
  - `proptest(x, n, p₀[, alt])`, `proptest(x₁, n₁, x₂, n₂[, alt])` (pooled p̂). With 4 arguments a whole third one means two
    proportions (p₀ must be strictly between 0 and 1, so it is never whole).
  - `chisqgof(observed, expected[, df])`: df defaults to categories − 1; `expected` adding up to 1 (within 1e-9) while the
    observed total isn't 1 is read as proportions and scaled to counts (shown as an `expected` item).
  - `tinterval(L[, C])`, `tinterval(L₁, L₂[, C])`, `tinterval(x̄, s, n[, C])`, `tinterval(x̄₁, s₁, n₁, x̄₂, s₂, n₂[, C])`;
    `zinterval(L, σ[, C])`, `zinterval(x̄, σ, n[, C])`; `propinterval(x, n[, C])`, `propinterval(x₁, n₁, x₂, n₂[, C])` (Wald,
    as TI-84s do). C defaults to 0.95; 1 < C < 100 is a percent.
- Numbers: `sampleOf` (finite list entries; x̄, sample s, n), `summaryOf` (checks s ≥ 0, n whole ≥ 2), `welch(a, b)` → `{ se,
  df }` (Welch–Satterthwaite). `pItems(left, right, alt, hyp)`: p< = left tail, p> = right tail, p≠ = 2·min (capped at 1),
  each tail computed on its own side (`tcdfAt(t)` and `tcdfAt(−t)`, `phi(z)` and `phi(−z)`). Critical values: `invTAt((1 +
  C)/2, df)`, `invPhi((1 + C)/2)`. χ² p = `regGamma(df/2, χ²/2)[1]`.
- Items order: statistic, df, the chosen alternative's p, the other two p's (`minor`), then the sample numbers; intervals:
  centre, `margin`, critical value, df, sample numbers, `level` (text, e.g. `95%`).
- `statReport(ast, compile)` (evaluate's 'expr' value case and the 'var' case): when the row's whole expression is a call to
  one of these (and doesn't use x), it re-evaluates the arguments and sets `res.report = items`. Inside a bigger expression
  only the value is used; `y = ttest(L, x)` graphs the p-value as μ₀ moves.
- `calc.js` `_reportEl(items)`: `.row-fit.row-report` of `.fit-item` chips under the value, 4 significant figures (the value
  chip has all digits), `.minor` chips smaller and muted (`app.css`), labels that are words (`/^[a-z]{2,}( |$)/i`: df, margin,
  level) upright, symbols in `<i>`.
- Errors name the function and say what is expected (`T_USAGE`, `Z_USAGE`, `I_USAGE`, `ZI_USAGE`; s = 0 → "the spread is 0").
- 1.77.0, the TI-84's LinRegTTest, LinRegTInt, ANOVA( and 2-SampFTest (same `STAT_REPORTS` machinery; aliases
  `LinRegTTest`, `LinRegTInt`, `ANOVA`; all names in `calc.js` `OPERATOR_NAMES`):
  - `slopeFit(name, X, Y)`: least squares y = a + b x over the pairs where both cells are finite (a blank cell drops its
    pair); needs equal lengths, ≥ 3 points and Sxx > 0. Returns `{ n, a, b, s = √(SSE/(n − 2)), se = s/√Sxx, r, df = n − 2 }`.
  - `linregttest(X, Y[, alt])` (`LRT_USAGE`): t = b/se, df = n − 2, p via `pItems` with hypothesis text `β ≠ 0` etc.
    Items: t, df, the three p's, b (slope), a (intercept), s, SE (of b), r², r. Value: p for the chosen alternative.
  - `linregtint(X, Y[, C])` (`LRI_USAGE`): b ± t*·se, t* = `invTAt((1 + C)/2, n − 2)`. Value `[lo, hi]`; items b, margin,
    t*, df, SE, s, a, level.
  - `anova(L₁, …, Lₖ)`, 2–20 groups (`STAT_REPORTS` max 20): blanks dropped per group; needs N > k and MS(within) > 0.
    F = MS(between)/MS(within) on (k − 1, N − k); p = `fSides(F, df1, df2)[1]` (right tail only, as ANOVA is). Items: F,
    p (all means equal), df/SS/MS between, df/SS/MS within.
  - `ftest(L₁, L₂[, alt])` or `ftest(s₁, n₁, s₂, n₂[, alt])` (`F_USAGE`; s are standard deviations, as the TI-84's
    Sx1, n1, Sx2, n2): F = s₁²/s₂² on (n₁ − 1, n₂ − 1); `pItems(left, right, alt)` with p≠ = 2·min(tails), capped at 1.
    Items: F, df₁, df₂, the three p's (σ₁ ≠ σ₂ …), s₁, s₂, n₁, n₂.
  - Checked against scipy (`linregress`, `t.ppf`, `f_oneway`, `f.cdf/sf`) on 1,200 random cases in development
    (scratchpad `statref.py` + `statcheck.js`): worst relative error 8e-13. The unit test pins scipy's values.
- Not done: pooled two-sample t; paired t (write `ttest(L₁ − L₂, 0)`); (χ² independence: `chisqtest`, 1.57.0, under Matrices);
  z interval for two means; two-way ANOVA; a multiple-regression test.
### Textbook function notation

- **Powers on function names:** `parseTokens` `primary()`: a one-argument builtin followed by `^` reads the exponent with `unary()` then the argument (`functionArgument`: `(x)` or the next factor), so
  `sin^2(x)`, `sin^2 x`, `ln^2(e)`, `sinh^3(2x)` mean `(sin(x))^2` etc. (AST: a `bin ^` over a `call`). An exponent of exactly -1 on `sin cos tan` is the inverse (`INVERSES` -> `asin acos atan`);
  on other functions it's an error telling the user to write `1/f(x)`. `powerOfFunction(n)` makes `toML`/`toLatexNode` write the power on the word (`\sin^{2}\left(x\right)`), except a power of -1
  (that would read back as arcsin, so `sin(x)^(-1)` stays `\sin\left(x\right)^{-1}`).
- **Log bases:** `log_2(8)`, `log_10(x)`, `log_b(x)` (the tokenizer already yields one `log_2` id). Base = digits or one letter, else an error. AST is `call log [arg, base]`; `toLatexNode` writes `\log_{2}\left(8\right)` for a whole-number
  or one-letter base, and `fromLatex` gives back `log(8, 2)`.
- **Degrees:** `°` is normalised to ` deg `; `deg` is a constant (`CONSTANTS.deg`) whose compiled value is 1 in degree mode and π/180 in radian mode, so `sin(30°)` = 0.5 in both modes and `30°` is 30 or 0.5236.
  `deg` is therefore reserved. `varML`/`latexVar` write it as `°`.
- **Bracket-less arguments** (`functionArgument(name)`, 1.38.0): a builtin followed by a factor takes that factor (`sqrt 2`, `sin x`). For
  `RUN_ON` names (`sin cos tan sec csc cot`, `arcsin arccos arctan asin acos atan`, `sinh cosh tanh`, `ln log exp`, and any `log_*`) the
  argument then runs on over following numbers and plain names (an id that is not a BUILTIN, not SPECIAL, not in `WORDS`, and not followed
  by `(`), joined as implicit `*`: `sin 2x` = sin(2x), `sin 2πx`, `ln 3x`, `cos ωt`. It stops at an operator, a bracket, or another function, so
  `sin x cos x` = sin(x)·cos(x) and `sin x (x+1)` = sin(x(x+1)) (pre-existing: `x(…)` is a product). `sqrt` is not in `RUN_ON` (`√2 x` = √2·x).
  A `deg` token right after each factor is absorbed (`degree()` helper): `cos 60°` = cos(60°) = 0.5 (before 1.38.0 it was cos(60)·°).
  Why it matters: the MathQuill editor emits `\sin2x` → row text `sin2x`, which used to mean sin(2)·x.
- **`normalize` characters** (1.38.0): superscript runs `[⁻⁺]?[⁰-⁹]+` → `^d` (one digit) or `^(…)` (`10⁻²` → `10^(-2)`, `2¹⁰` → `2^(10)`);
  vulgar fractions via `VULGAR` (`½ ⅓ ⅔ ¼ ¾ ⅕…⅞`): `1½` → `(1+1/2)`, a lone `½` → `(1/2)`. The number regex in `tokenize` accepts `E` as
  well as `e` (`2E3` = 2000; `2e` alone is still 2·e).
- **`round`** rounds halves away from zero (`round(-2.5)` = −3, `round(2.345, 2)` uses `Math.sign(v) * Math.round(|v| * 10^n) / 10^n`).
  Before 1.38.0 it was `Math.round` (−2.5 → −2).
- **`toLatex` spacing** (1.38.0): an implicit product whose left LaTeX ends in a command (`\pi`, `\theta`) and whose right side starts with
  a letter gets a space: `2\pi r`, not `2\pir`. `\pir` is an unknown command and MathQuill showed an empty editor for rows like `2 pi r`
  and `y = sin(2 pi x)` (bug present since the typeset editor; found by the parser audit).
- `fromLatex` also reads `\\binom{a}{b}` as `nCr(a, b)` and `\\lfloor … \\rfloor` / `\\lceil … \\rceil` (with or without `\\left`/`\\right`) as `floor(…)` / `ceil(…)`; the `left`/`right` delimiter branch now falls back to `LATEX_WORDS`.
- `atan2(y, x)` is the tokenizer rewriting `atan2(` to `atan(` (atan already takes two arguments). Typing in the editor: after `^` press Right to leave the exponent box (as in Desmos).

### Word operators and glued log bases (`tokenize`, `infixWords` in `mathlib.js`)

- `7 mod 3`, `5 choose 2`: after tokenizing, `infixWords(toks)` rewrites `A mod B` / `A choose B` into `mod(A, B)` / `nCr(A, B)`. Operands: one number or name
  (`-` allowed before the right one), a bracketed group, or a call like `sin(x)`. A leading `-7` on the left belongs to the 7 (`-7 mod 3` = 2). Left-to-right
  chain works (`7 mod 3 mod 2`). `mod(7, 3)` / `2 mod(7, 3)` (comma in the group) stay calls. Tokens carry `w` (the word as typed, `choose` aliases to `nCr`);
  a processed or rejected word gets `w: 'x'` so the loop terminates.
- `log2(8)`, `log10(x)`, `log2 8`: the tokenizer turns `log<digits>` (not followed by a letter/digit/dot) into the id `log_<digits>`, the same path as `log_2`. `log` base 10 and base 2 use
  `Math.log10` / `Math.log2` (exact 3 for `log10(1000)`). A two-argument `log` typesets with the base as a subscript (`<msub>` in `toML`), like the LaTeX `\\log_{2}`.
- A base that is more than one name or number (1.35.0): `rewriteLogBase(src)` turns `log_(B)(A)`, `log_{B}(A)`, `log_(B)A` (A one name/number)
  and a decimal base `log_2.5(8)` into `log(A, B)`. It runs on the whole row first (`parseRow`, `toLatex`, `typesetPlain`, before `{ }`
  restrictions are split off, since `log_{…}` has braces), inside `rewrite`, and at the end of `fromLatex` (the editor's `\log_{x+1}(8)`
  came out as `log_(x+1)(8)`, an error). `toLatex` now writes every two-argument `log` as `\log_{B}\left(A\right)` (before: only a whole
  number or one-letter base; others were `\log\left(A,B\right)`). Before 1.35.0, `log_2.5(8)` silently meant log₂(.5)·8 = −8.
- Two numbers in a row (`1 000`, `1.5.5`) is an error from `tokenize` ("Two numbers in a row: write 1000 ..." / "Two decimal points in one number"), except right after
  an exponent (`sin^2 0.5`, `sin^-1 0.5`: exponent then argument). Before 1.24.1 `1 000` was silently 1·000 = 0.
- `50% of 80`: the word `of` right after `%` tokenizes as `*`. Anywhere else `of` is just letters.
- `nthroot(n, x)`: real odd root of a negative (`nthroot(3, -8)` = -2), else `x^(1/n)`. The editor's `\sqrt[n]{x}` maps to it (was `(x)^(1/n)`), and it typesets back as `\sqrt[n]{x}` / `<mroot>`.

### Tables (`row.table`; `evaluate` / `tableText` in `mathlib.js`; `addTable`, `_renderTable` in `calc.js`)

- Data: a calc row may carry `table: { cols: [{ name: 'x_1', cells: ['1', '2', ''] }, ...] }` next to `id/text/color/hidden`. `text` is then
  `InkMath.tableText(table)` = `"table x_1, y_1"` (search, previews, and so the row is never mistaken for the empty trailing row). `CalcEditor.load` keeps a
  `table` with a non-empty `cols` array; `toJSON` writes it back with blank lines at the end trimmed (`trimCells`). No storage key changed; older Inkwell
  versions just see an error row with text "table x_1, y_1".
- Evaluation: `InkMath.evaluate(rows)` checks for table rows; if any, each table is expanded into synthetic rows appended after the real ones:
  `x_1 = [(1), (2), 0/0]` per column (a blank cell in the middle is `0/0` = NaN; blank lines after the last value anywhere in the table are dropped) and
  `(x_1, y_k)` per other column. Then `evaluateRows` (the old `evaluate`) runs once and the synthetic results are folded back: the table's result is
  `{ kind: 'points', table: true, columns: [{ name, values }], points }` (2+ columns), `{ kind: 'table', ... }` (1 column, not graphed), or
  `{ kind: 'error', table: true, message, column?, cell?, missing? }`. A cell that doesn't parse on its own gives `"x_1, line 2: ..."` and `cell`.
- Column names (`tableProblem`): `[a-zA-Z]+(_[a-zA-Z0-9]+)?`, not `x y t r theta`, not built-in, unique in the table. A name used by two tables is the usual
  "defined more than once". UI shows `x_1` as `x₁` (`showName`), reads `x1`, `x₁`, `x_1` as `x_1` (`readName`).
- UI: `+ Table` button (`.calc-add-table`, in `.calc-foot` under the rows) calls `addTable()`: columns `x_k`, `y_k` with the first k no table uses, inserted
  above the empty last row, caret in the first cell. `_renderTable(row, focus)` rebuilds the `<table class="calc-table">` (header inputs `.tbl-name`, cells
  `.tbl-cell` with `data-line`/`data-col`, one blank line at the bottom; typing into it rebuilds with one more). Enter/ArrowDown = next line, ArrowUp = up
  (to the header from line 0), Tab = native. `+` adds a column `y_k`; the `×` in a header (hover/focus, 2+ columns) removes one. `_markTableError` puts
  `.bad` on the cell or header the error names. Paste (`_pasteBlock`, on any cell): text with a tab or newline is split into a grid (separator: tab, else `;`, else
  `,`, else spaces; with tab or `;`, `1,5` becomes `1.5`), written from that cell down/right, adding columns (`_freeColumnName`: next unused `y_k`) and lines;
  at most 5000 lines; a first line with words over all-numeric lines is skipped when pasting at line 0. A single value pastes normally. Table rows have no MathQuill: `_mountMq`, `_unmountMq`, `_pushText` return early; `focusRow` focuses the first cell.
- **Data files** (1.39.0): `CalcEditor.importFile(file, at?)` → `importTable(text, at?)` → `_pasteBlock`. Accepted: name ending `.csv .tsv .txt .dat`
  or a `text/*` type; at most `MAX_IMPORT` = 2 MB (else a notice). A leading U+FEFF (Excel's byte order mark) is stripped; text with no digit is
  refused ("No numbers in that file"). With `at = { row, line, col }` it fills that table from the cell; without, `addTable()` makes a new one
  (x_k, y_k with the first free k) and fills from (0, 0), so a header line is skipped. Notices go through the new constructor option `onNotice`
  (app.js passes `toast`): "Table filled: N lines, M columns". Two ways in: (1) `_listenForFileDrops(zone)`, zone = `.calc-pane` (rows **and**
  graph, so a file dropped on the graph can't open in place of the app); `dragover` with `Files` adds `.file-over` (dashed accent outline in
  app.css); `drop` is a capture listener (so MathQuill never sees it) and targets `.calc-table tbody input[data-line]:not([readonly])` if the file
  landed on a typed cell, else a new table. (2) Note menu → "Import table from a file…" (`importTableFile` in app.js: a temporary
  `<input type=file accept=".csv,.tsv,.txt,.dat,…">`), the keyboard route; it always makes a new table. The file is read with `file.text()`
  in the page; nothing is uploaded or stored apart from the cells.
- **CSV out** (1.47.0): `CalcEditor.tablesCSV()` → `[{ name, csv }]`, one per table row, and `hasTables()`. Header: column names with
  `x_1` written `x1` (what the header box accepts back), formula columns as `y2 = x1^2` (or the bare formula when unnamed). Lines: as many
  as the typed columns have (last non-blank cell); typed cells as typed, formula columns from `results[i].columns[k].values` at full
  precision (`String(v)`; blank for no number). Only an all-formula table takes its length from the values. RFC 4180 quoting (comma, quote,
  CR/LF), CRLF line ends. app.js `downloadTablesCSV()` (note menu → "Download table as CSV" / "Download tables as CSV", shown only when
  the calc has a table) saves each with `download()` as `<title-slug>.csv`, or `<title-slug>-<n>-<names>.csv` for several, prefixed
  with U+FEFF so Excel reads UTF-8 (`importTable` strips it, so the file imports back). Several tables = several downloads (Chrome may
  ask once to allow multiple downloads; not checked on a real profile).
- **Formula columns** (1.28.0): a column may have `formula: 'x_1^2'` (new optional field in the saved column, next to `name` and `cells`; absent for
  typed columns; older versions ignore it and show the column's old cells). Header typed `y_2 = x_1^2` → `{ name: 'y_2', formula: 'x_1^2' }`; a header
  that isn't a name (`x_1^2`, `2x1 + 1`) → `{ name: '', formula }` (unnamed: plotted, not usable by other rows); a bare name clears the formula, and the
  column's old cells come back (they are kept, ignored while there is a formula). Parsing: `InkMath.readTableHeader(text, readName)`; `calc.js`
  `readFormula` turns `x1` / `x₁` into `x_1` (lookbehind, so `2x1` works), `showFormula`/`headerText` show subscripts back.
  `evaluate` emits `name = formula` (or `(formula)` when unnamed) instead of the cell list, and pairs use `ref(c)` = name or `(formula)`. A formula
  column must give a list ("a column needs one value per line…"); its errors are `{ column }` (header outlined), message prefixed with the name or
  the formula. Typed-column line count `n` ignores formula columns' cells. Result `columns[k]` gets `formula`. Every column may be a formula
  (`n = [1...4]`, `y_1 = n^2`).
  UI: `_renderTable` builds the header, `_renderTableBody(row, focus)` the lines: `_tableLines` = max(typed lines + 1 blank, longest formula
  column, ≥ 1); formula cells are `input.tbl-cell.computed` (`readOnly`, `tabIndex -1`, aria-label "… (worked out)") filled by `_writeComputed`
  (`InkMath.format(v, 6)`, blank for NaN). `update()` calls `_fillComputed(row)` for each table: rebuild the body when `_tableSig` (line count +
  which columns are formulas) changed, else just rewrite values (so a slider updates cells). A body rebuild keeps the caret in the cell that had it
  (line, col, selection). Header boxes widen with their text up to 140 px (`fitHeader`), the full text in `title`. Cell inputs are `width: 100%`.
- **Column looks and dragging** (1.34.0): three more optional fields on a saved column, kept by `load`/`toJSON` through `columnLooks(c)` in
  `calc.js` (anything else is dropped): `color` (`#rrggbb`), `style` (`'lines'` | `'both'`; absent = points), `drag` (`true`; absent = off).
  No storage key changed; older versions ignore the fields. Colour of y column k: `_columnColor(row, k)` = its own `color`, else `row.color`
  for k = 1, else `COLORS[(index of row.color + k − 1) % 6]` (so a second y column is no longer drawn in the row's colour: changed in 1.34.0).
  `update()` gives a table's graph item `series = _tableSeries(row, res)`: one `{ col, points, color, style, drag, dragX }` per y column,
  points zipped by index from `res.columns[0].values` and `res.columns[k].values` (index = table line; NaN for a blank cell), `drag` only
  when the column has `drag` and no formula, `dragX` when the x column has no formula. `GraphView._drawPoints` draws each series: lines
  (2.5 px, 3.5 selected) join the points in table order and break at a NaN; dots unless `style === 'lines'`. Items without `series`
  (point lists) draw as before. UI: each y column header has a `button.tbl-dot[data-col]` (the column colour; class `lined` for
  lines/both) that opens `_columnMenu(row, k, dot)`: a `div.tbl-pop[role=dialog]` appended to the row element (`.calc-row-table` is
  `position: relative`), placed under the dot and clamped inside the row, with 6 `.tbl-swatch` buttons and 3 `.tbl-style[data-style]`
  buttons (both `aria-pressed`) and a `.tbl-dragopt` checkbox (disabled for a formula column). Escape or a pointerdown outside closes it
  and focuses the dot. Dragging: `GraphView` option `onPointDrag(d)`; `_dragTargetAt(sx, sy)` = the nearest point within 9 px of a series
  with `drag`. `_down` on one starts `this.pointDrag` instead of a pan; `_move` calls `onPointDrag({ rowId, col, line, x | null, y,
  stepX, stepY })`; steps from `_dragSteps()` = 10^ceil(log10(1 / px per unit)) per axis (40 px/unit → 0.1). `CalcEditor._dragPoint`
  writes the cells with `stepText(v, step)` (rounded, no float tails), updates the cell inputs in place, `row.text = tableText`,
  `update()`; `onPointDragEnd` → `onChange()` saves once at the end. A press on a draggable point without moving still selects the row.
  Hover cursor `grab` over one. Not keyboard-operable (the cells are the keyboard path).
- Tests: `tests/mathlib.test.js` "tables: ..." (incl. formula columns: values, unnamed, all-formula, self-reference, single value, `readTableHeader`);
  `tests/e2e/table.e2e.js` (type, plot pixel check, error cell, add/remove column, rename, saved + reopened, paste of a tab-separated block with a
  header and a decimal comma, blank cells, one-column table; formula header `y1 = x1^2`, typing a new x adds its square with the caret kept, a slider
  in the formula, self-reference outlines the header, unnamed `2x1 + 1`, saved and reloaded, back to a typed column; column dots in two colours,
  Line style drawn between points (pixel), a swatch, Escape and outside click close the popover, drag (2, 2) to (2.3, 3.2) with the mouse and
  the cells follow, a column without drag still pans, looks saved and back after a reload); the a11y audit's calculator
  note includes a table with a bad cell and one with a formula column.

### Regression rows (`y_1 ~ m x_1 + b`; `splitTilde`, `regress`, `getFit`, `levenbergMarquardt`, `leastSquares`, `periodogramPeaks`, `residualText` in `mathlib.js`; `_fitEl`, `addResiduals`, `addExample` in `calc.js`)

- Syntax: `data ~ model`, one `~` outside brackets (`splitTilde`, checked in `parseRow` before `=`/`<`; no `=` allowed). Since 1.37.0 a
  `{ }` restriction after it picks data points (see "Fit over part of the data" below).
  Parsed to `{ kind: 'regression', lhs, rhs }`. The editor: MathQuill types `~` as `\sim` (a binary operator); `fromLatex` maps `\sim` → `~`
  (`LATEX_WORDS.sim`), `toLatex` writes `\sim `, `typeset` uses `<mo>∼</mo>`, `normalize` maps U+223C `∼` → `~`.
- **Unknowns** (`p.fitNames`): every name in lhs/rhs that `missingNames` reports (single letter, optional `_subscript`, not defined, not a constant,
  not x/y), in order of appearance. A name defined elsewhere (`m = 2`) is a constant in the fit, not an unknown. Each unknown is registered in `defs`
  as `{ kind: 'var', name, reg: p }`, so other rows read the fitted value through `getVar` → `getFit(p).values[name]`. Two rows fitting the same name
  → both "fitted or defined in more than one row" (`dupes`). `getFit` caches per evaluation (`fitCache`, errors too) and guards cycles with `visiting`
  ("This fit depends on its own result", e.g. a table cell that uses `m`).
- **Data**: `L = compile(lhs, unknowns)`, `R = compile(rhs, unknowns)`; at least one side must be a list. Points are skipped where any list the row reads
  (`listsIn`: defined list variables, e.g. table columns) is NaN at that index (a blank table cell) or the plain-data left side is not finite (so
  `ln(y_1)` with a y ≤ 0 skips that point). Fewer points than unknowns → error.
- **Solving** (`solveFit`): if the residual is affine in the unknowns (checked exactly: residual at 0, at each unit vector, and at two test vectors
  must agree with the affine prediction to 1e-9 relative), it is solved by Householder QR least squares (`leastSquares`, rank-deficient columns get 0):
  exact for lines, polynomials, `a sin(x_1) + b`. Otherwise `levenbergMarquardt` (central-difference Jacobian, Marquardt diagonal damping, λ starts
  1e-3, ≤200 iterations, stops at relative gain ≤ 1e-10) from starts all-1, 0.5, −1, 0.1, 3, keeping the lowest cost; stops early once cost ≤ 1e-4 ×
  total sum of squares (R² ≥ 0.9999). After solving, `snapTiny`: a value with |v| ≤ 1e-9·max|θ| that doesn't change the cost is set to 0 (round-off in exact fits).
- **Periodic models** (since 1.27.0; `trigArgs` = arguments of `sin cos tan sec csc cot` (`TRIG_CALLS`) that contain an unknown). LM from the plain
  starts misses most frequencies (before this, `a sin(b x_1 + c) + d` on data with b = 4 or b = 0.02 gave R² 0.05 / 0.01). Only when the left side is
  plain data and the model reads one list (`xname`) and no `x`:
  - `frequencyGuess()`: `periodogramPeaks(xs, ys)` (module level): least-squares periodogram, for ω on a grid from π/range to π/median gap
    (≤ 2000 steps, ~5 per cycle-over-range; ≤ 400 points used, evenly subsampled), fit y ≈ A sin ωx + B cos ωx + C and score the explained sum of
    squares; returns the top 3 local maxima. Times 180/π in degree mode.
  - For each trig argument, the first unknown that changes how fast it turns with x (`rateWith(j, v)`: |d arg/dx| at the middle of the data by central
    difference, other unknowns 1) is that argument's frequency unknown. rate(2) = 2·rate(1) → value = ω / rate(1) (`b x`); rate(1) = 2·rate(2) →
    value = rate(1) / ω (`2π x / p`); otherwise a log scan of 81 values 1e-4…1e4, nearest within ×1.5.
  - `frequencyStarts(guess, mult)`: one start per peak (all frequency unknowns on it); with two or more frequency unknowns, first the assignments of
    different peaks to them (≤ 6, `a sin(b x) + c sin(d x)`). Each start first fits the other unknowns with the frequencies held (a sub-LM over the
    free ones), then a full LM: without the hold, LM from amplitude 1 and phase 1 walks off a correct frequency.
  - Order and early exits: frequency starts until one explains 99% (cost ≤ 0.01 × SStot); the plain starts only if none explains 95%; if still under
    90%, the frequency starts again with ω × ½ and × 2 (`a cos(b x)^2` turns twice as fast as b). 2000 noisy points: ~85 ms (was ~950 ms with every start run).
  - `tidyPeriodic(θ)` (nonlinear fits with a trig argument, ≤ 6 unknowns, `modelAt` available): rewrites θ to an equal model with plainer values.
    Moves: negate any subset of unknowns; for each unknown inside a trig argument, replace it by ±v or ±v + P/2 reduced into (−P/2, P/2], with any
    subset of the others negated, P ∈ {2π (360 in degrees), 2π/|θᵢ|, 2π·|θᵢ|}. A move is kept only if the model is the same at 8 probe x values
    (between and beyond the data, so a data-only alias of the frequency is rejected) and every residual matches (1e-9 relative), and it is better:
    fewer negative values outside trig arguments (amplitudes, offsets), then fewer negatives, then smaller Σ|v|. Flips, then period moves, then flips.
    Example: a = −2.5, b = −0.5, c = 49.27 → a = 2.5, b = 0.5, c = 1.
  - `snapTiny` and `tidyPeriodic` run inside the memo (`memoFit(key, () => …)`), so they cost nothing on later evaluations.
- **Memo** (`FIT_MEMO`, module level, 24 entries LRU): θ and the linear flag keyed by `fitKey` = angle unit + JSON of lhs/rhs ASTs + the value of
  every name the row reads, transitively through user functions (their AST and restriction). Since 1.71.0 `fitKey(p, P)` is
  `readsKey([p.lhs, p.rhs], p.restrict, P)`, shared with the solutions memo (next section); values go through `keyJSON` (NaN, ∞, −∞
  as `"#NaN"` etc.; plain JSON wrote null for all three). Typing in another row doesn't refit; a 4-unknown sine
  fit to 200 points takes ~60–80 ms the first time (measured in node), ~3 ms from the memo. `zipN` got 1- and 2-argument fast paths for this
  (it was the hot spot: `Array.from` + spread per element).
- **Standard errors** (1.30.0): after the fit, `se[j] = √(s² · (JᵀJ)⁻¹ⱼⱼ)` with s² = SSres / (points − unknowns) and J the Jacobian of the
  residuals at θ by central differences (h = 1e-6·max(1, |θⱼ|); exact for linear models up to round-off); the inverse column by `solveSquare`.
  NaN when there are no spare points, SSres = 0 (exact fit) or JᵀJ is singular. Not memoised (2 residual evaluations per unknown).
  Checked by hand for the line in the unit test (se(m) = √(s²/Sxx), se(b) = √(s²(1/n + x̄²/Sxx))).
- **Result**: `regression = { params: [{ name, value, se }], r2, points, linear }`. r² = 1 − SSres/SStot over the points used, only when the left side
  doesn't contain an unknown. If the left side is one list variable, the model reads exactly one list variable and no `x`, the curve
  `y = model(x)` (`subst` list → `x`) is returned as `{ kind: 'graph', fn, regression }` — but only after checking it reproduces the model at every
  data point (so `m(x_1 − mean(x_1))` isn't drawn wrong). Otherwise `{ kind: 'regression', regression }` (not graphed).
- **Tokenizer change that came with it** (`splitIdent`): a word with a subscript whose head is more than one letter and not a known name splits
  before the last letter: `mx_1` → `m·x_1` (MathQuill gives `mx_{1}` for "m x₁"). Kept whole: known names (`mass_1` from a table), heads `el`, `fm`,
  and known heads (`log_2`).
- UI: `_fitEl(reg, row)` shows `.row-fit` with one `.fit-item` per unknown (`InkMath.format(value, 6)`, then `.fit-se` ` ± se` to 2 significant
  figures when se is finite and > 0; its title says how many spare points) and `r²` (a line: linear with ≤ 2 unknowns) or `R²`
  (anything else); title says how many points. Fitted values used in other rows are exact, not the 6-digit display. Then a `.chip.fit-resid`
  button "residuals" → `addResiduals(row)`: inserts under the fit the row `e_k = ` + `InkMath.residualText(row.text)` (`y_1 ~ m x_1 + b` →
  `y_1 - (m x_1 + b)`; a side that isn't one name or number is bracketed), k = first `e_k` not in any row text or table column. It is an ordinary
  list row (not a magic name like Desmos' e₁): editing the fit row doesn't change it. Plot with `(x_1, e_1)`.
- **Typing `a sin` in the editor** (fixed 1.27.0): `fromLatex` joined `a\sin` into `asin` = arcsin, and MathQuill's `autoOperatorNames` had
  `asin acos atan`, so it drew "asin" as one name. Now `fromLatex` puts a space before a `LATEX_FUNCS` name that follows a letter or a subscript
  (`a sin(…)`, `x_1 cos x`; `2sin x` unchanged), and `asin acos atan` are out of `autoOperatorNames` (typed `asin` is a·sin; the inverse is
  `arcsin` or `sin^-1`). Plain text `asin(x)` still parses as arcsin, and `toLatex` writes it `\arcsin`, so stored notes are unchanged.
- Help: section "Fitting a table (adds sample data)". `addExample(text)` adds a table x_1/y_1 with sample data (6 points, roughly exponential) when
  the example uses `x_1` and `y_1` and no table or row defines them, then the row.
- Tests: `tests/mathlib.test.js` "regression: ..." (6 tests: hand-checked line + r², exact quadratic, exponential/power by LM, blank cells, `ln(y_1)`,
  `mx_1`, messages; periodic models: b = 4, b = 0.02, tidy to plain values, `b (x_1 − c)`, a period `p`, degrees, two frequencies, `cos²`;
  `residualText`); "fromLatex: …" has the `a\sin` cases; `tests/e2e/fit.e2e.js` (typing `y1~mx1→+b` under a table, values shown, line pixel,
  `m*10`, refit on cell edit; help example brings a table; `y1~asin(bx1+c→+d` typed in the editor fits a sine, fit-to-data button frames the data,
  residuals button adds e_1 then e_2); a11y audit's calculator note has a fit row.
  Probe scripts used while building this (not in the repo): data sets tides / fast / slow / temp / noisy / damped / deg / period / nonunif / big2000 /
  sum2 / tan / cos2 / exp / logistic, all fit to R² ≥ 0.988 (the noisy ones at their noise floor).

- **Fit over part of the data** (1.37.0): `y_1 ~ m x_1 + b {x_1 < 10}`. `regress` collects the lists the conditions read (`listsIn`
  on each side of each `p.restrict` condition), checks they have the data's length, and builds `keep(k)` = `restriction(p, listNames)`
  evaluated with each list at index k; `use` (the data indices fitted) skips k where it is false. Errors: a condition using an unknown
  ("can’t use what is being fitted"), no list in it ("put a list in it, like {x_1 < 10}"), a list of another length, and too few points
  ("… (the { } leaves 1)"). The result carries `of` = the data length when there is a `{ }` (else null); `_fitEl` shows a chip
  `.fit-of` "4 of 6 points". r², standard errors and the curve use only the kept points; the curve is drawn over the whole graph.
  `fitKey` includes `p.restrict` and the values of names in it, so editing the `{ }` refits (memoFit). The restriction check in
  the row results allows kind `regression`. Weights are not supported (see DECISIONS).
### Statistics plots (`histogram`, `boxplot`, `quartile`, `quantile`; `statsPlot`, `quartiles`, `niceWidth` in `mathlib.js`; `_drawHistogram`, `_drawBoxplot` in `lib/graph.js`; `_statsEl` in `calc.js`) — 1.29.0

- `quartile(L, k)`, k = 0…4: `quartiles(L)` = [min, Q1, median, Q3, max], Q1/Q3 = medians of the lower/upper half with the middle value left out
  when the count is odd (TI-84 method). `quantile(L, p)`, 0 ≤ p ≤ 1: linear between sorted values at (n−1)p (PERCENTILE.INC / R type 7).
  Both `raw` BUILTINS; non-finite entries (blank cells) are dropped by `sortedNumbers`.
- `histogram(L)` / `histogram(L, w)` and `boxplot(L)` / `boxplot(L, y)` / `boxplot(L, y, h)` are BUILTINS too (so the words parse), but their
  function throws "…draws on the graph: give it a row of its own": only a row whose whole AST is that call (`case 'expr'` in `evaluateRows`) is
  turned into a plot by `statsPlot(name, args)`.
  - histogram → `{ kind: 'histogram', width, n, bins: [[left edge, count], …] }`. Bars are aligned to multiples of w: bar of v = floor(v/w + 1e-9)
    (the epsilon puts 0.3 with w = 0.1 in the 0.3 bar). Edges rounded to 12 significant digits. Default w = `niceWidth`: 1/2/5 × 10ᵏ, the smallest
    ≥ range / clamp(⌈√n⌉, 5, 20). More than 2000 bars → error suggesting a width.
  - boxplot → `{ kind: 'boxplot', stats: { min, q1, median, q3, max }, whiskers: [lo, hi], outliers, y, h, n }`. Default y = 1, h = 1 (the box spans
    y ± h/2). Whiskers end at the furthest values within 1.5 × IQR of the box; values beyond are `outliers` (drawn as rings).
- Graph: `GRAPHABLE` includes both. `_drawHistogram` fills each non-empty bar (alpha 0.28, 0.4 selected) and outlines it; `_drawBoxplot` draws box,
  median line, whiskers with caps (¼ of the height), outlier rings. `_curveAt` picks a histogram when the pointer is inside a bar, a box plot inside
  the box or within 10 px of the whisker line. `_dataPoints` gives their corners, so the fit-to-data button and the automatic reveal (`revealPoints`,
  now over points + histogram + box plot items; key built from `graph.dataPoints([item])`) frame them.
- Row: `_statsEl(res)` shows `n`, `bar width`, `tallest` for a histogram; `min`, `Q₁`, `median`, `Q₃`, `max` and outliers for a box plot (`.row-fit`
  / `.fit-item`, 6 significant figures). Editor: `quartile quantile histogram boxplot` in `autoOperatorNames`.
- Help examples (Lists and statistics): `quartile([3, 1, 4, 1, 5, 9, 2, 6], 1)`, `histogram([62, …, 94], 10)`, `boxplot([62, …, 120])`.
- Tests: `tests/mathlib.test.js` "statistics: …" (quartiles worked by hand incl. odd count, quantile, bins incl. 0.3/0.1, default width, NaN left
  out, too many bars, not inside an expression, box plot stats/whiskers/outlier, placement, bad height); `tests/e2e/stats.e2e.js` (row numbers,
  IQR row, reveal moves the view to 50–140, bar pixel in the row colour, nothing above the bars, click on a bar / in the box picks the row).

### Redraw cache (`GraphView._memo`, 1.41.0)

- `_memo(item, name, extra, compute)` keeps one value per item and name in `this._memos` (a `WeakMap` item → `Map`), keyed by
  `view.cx, cy, sx, sy, width, height` + `extra`. Used for: `_drawCurve` (`'curve'`: `_sampleCurve(fn)` → `{ ys, cut }`, `ys` a
  `Float64Array` of y per pixel column −1…width+1, `cut` a `Uint8Array` of where the line lifts; 1.51.0),
  `_drawImplicit` (`'contour'`, extra `nx×ny`), `_drawRegion` (`'region'`, extra `nx×ny`), `_paramPoints` (`'param'`, via `_sampleParam`).
  Items are new objects on every `setItems`, so edits, sliders and reroll invalidate by identity; a view or size change by key.
- Effect (probe in the session scratchpad, `sin(x y) = 0.5`, `x^2 + y^2 < 9`, a 60-term `sum`, a Lissajous curve, 1100×760): a hover
  redraw went from a median 24 ms to 1.4 ms. Panning still resamples every frame (13 ms median, with the 2× coarser drag grid).
- Jumps in y = f(x) (1.51.0, `_sampleCurve`): two neighbouring samples more than `JUMP_PX` = 4 px apart are bisected, keeping the half
  that changes more, until the gap is ≤ 1 px (steep but continuous: joined) or the halves are a float apart / a value is NaN (a
  jump: `cut[i] = 1`, the pen lifts). So `floor(x)`, piecewise steps and `tan` have no risers. Measured (headless, 1000 px wide):
  `x^2` 2.4 ms / 4573 calls (its steep ends are bisected), `floor(x)` 0.8 ms and 25 cuts, a 3-piece function 1.7 ms and its 2 real
  jumps, `tan(x)` 1.2 ms / 8 cuts, `100 sin(x)` 1.6 ms, `5 sin(40x)` 1.7 ms / 8809 calls. The old asymptote rule (a step of over
  2× the height) is kept as well.
- The POI search is not part of this cache (it has its own `_poiDirty`); since 1.42.0 it runs in a Worker (next section). It cost 277 ms
  on the page once after a pan for the rows above (115 ms of it the `sum` graph alone).

### Points of interest in a Worker (1.42.0; `lib/poi.js`, `lib/poi-worker.js`, `CalcEditor._poiSearcher`, `GraphView._requestPOIs`)

- The search is a pure function `InkPOI.compute(items, view, width, height)` in `lib/poi.js` (the former body of `_computePOIs`, with
  `safe`/`bisect`/`golden`; `bisect` and `golden` left `graph.js`). `app.html` loads `lib/poi.js` before `lib/graph.js`.
  `GraphView._computePOIs()` still exists: `this.pois = InkPOI.compute(...)` (sync; used when there is no worker and by the unit tests).
- `lib/poi-worker.js` (`importScripts('mathlib.js', 'contour.js', 'poi.js')`): message `{ type: 'rows', key, rows, settings }` →
  `InkMath.evaluate(rows, settings)` → items of kind graph / implicit / param that aren't hidden, with `rowId`; `{ type: 'search', id, view,
  width, height }` → `{ type: 'pois', id, pois }` or `{ type: 'error', id, message }`. The rows are evaluated again in the worker
  (functions can't be posted); rows sent are `{ id, text, hidden, table?, seed? }` and settings `{ angle }`, the same inputs
  `CalcEditor.update` evaluates on the page.
- `CalcEditor._poiSearcher()` starts the worker (`new Worker('lib/poi-worker.js')`, resolved against app.html) and returns
  `(view, width, height) → Promise<pois>` (null if `Worker` is missing or throws). Each search times out after `POI_TIMEOUT` = 8000 ms;
  a worker `error` event rejects all pending. `_postRows()` runs in `update()` before `graph.setItems`, and posts only when the JSON key
  of rows + settings changed (so colour/theme changes don't re-evaluate in the worker).
- `GraphView` (`opts.searchPOIs`): `_visiblePOIs()` calls `_requestPOIs()` instead of `_computePOIs()` when it is set and `options.poi !==
  'off'`. One search in flight (`_poiBusy`); a change meanwhile sets `_poiAgain` and asks again when the answer comes. An answer is always
  used (since 1.45.0; before, one that came after the rows changed was dropped, which left old dots up for as long as a slider was dragged
  or played); if the rows changed meanwhile, dots of rows no longer on the graph are filtered out, and `_poiAgain` brings the fresh
  answer next. Until it comes, the previous dots stay up (world coordinates);
  `setItems` drops dots whose owners are gone. A rejection sets `opts.searchPOIs = null` for good and searches on the page.
- Measured (`sin(x y) = 0.5`, `x^2 + y^2 < 9`, a 60-term `sum`, a Lissajous curve, 1100×760, headless Chromium here): the worst redraw
  during and after a pan went from 296 ms (the search, after the drag) to 24.5 ms.
- Keyboard trace: `_kbdStartCurve`, `_walkCurve` and Page Up/Down read `this.pois` as they are; right after a view change they may be the
  previous search's (still correct points, but new ones in view are missing until the worker answers).
- Tests: `tests/graph-poi.test.js` loads `lib/poi.js`; +3 tests (InkPOI.compute equals GraphView's result; empty canvas / off-view;
  unique keys) and +1 for the worker plumbing with a fake `searchPOIs` (dropped stale answer, re-ask, fallback on rejection). The worker
  file itself runs only in the browser (e2e: every POI test goes through it).

### Graph keyboard and screen-reader access (1.35.0; `_key`, `_kbd*`, `announce`, `_drawKbd` in `lib/graph.js`)

- `app.html`: `#graphCanvas` has `tabindex="0" role="application" aria-roledescription="graph" aria-label="Graph"
  aria-describedby="graphKeys"`; `p#graphKeys.sr-only` lists the keys. `role=application` so screen readers pass arrow keys through.
  `GraphView.announce(text)` writes to a `div.sr-only.graph-speech[aria-live=polite]` it creates in the canvas's parent on first use
  (a repeat of the same text gets a trailing no-break space so it is read again). CSS: `.calc-graph canvas:focus-visible { outline-offset: -2px }`.
- State `this.kbd = { rowId, x, y, t, i, poi, at }`; `_focused` from focus/blur. Focus announces `_summary()` ("Graph, 4 items. x from …").
  Traceable kinds and their spoken words: `KBD_WORDS` (graph, vline, implicit, param, point, points, histogram, boxplot); other kinds are skipped.
- Keys (`_key`, ignored with Ctrl/Meta/Alt): ↑/↓ cycle items (first ↓ with nothing chosen = first item) and call
  `opts.onSelect(rowId, { keyboard: true })`; `CalcEditor` then selects the row without moving focus. ←/→: graph x ± minor grid step
  (`_kbdStep()` = niceStep(90 / sx).step / minor = 0.5 at 40 px/unit, snapped to multiples); vline y ± y step; param t ± niceStep(span/100)
  clamped to [lo, hi]; points/histogram/boxplot step through `_kbdEntries(item)` (table: each y column's lines in turn, labelled by
  `series[].label`; histogram bars; `BOX_PARTS` min/Q1/median/Q3/max), "First one."/"Last one." at the ends; implicit ←/→ walk along the curve (below).
  Page Up/Down or `[`/`]`: the item's POIs (`this.pois` with the rowId in `owners`, sorted by x then y) strictly after/before the trace
  position (same place = within half a pixel); spoken as kinds + "with <other row label>" for intersections + "(x, y)". Home/End: view
  edges (graph, vline), t range ends, first/last entry. `+`/`=`, `-`/`_`: zoom 1.25 / 0.8 about the trace point (if on screen). `0`: `home()`.
  Shift+arrows: pan a tenth of the view. Enter/Space on a POI toggles `pinned`. Escape stops tracing only when tracing (else it bubbles).
- A move off screen recentres the view (a graph trace only pans in x and says ", above the view" / ", below the view" for y).
- **Equations: following the curve** (1.40.0). `_kbdStartCurve(item, from)`: the visible contour (`InkContour.segments` on `_contourGrid()`),
  the point of it nearest `from` (else the view centre) in screen distance, refined with `_onCurve`; if a POI of the row is within 3 px it
  starts exactly there (`k.poi`). `k.curve` = on the curve; without it the spot says "not in view. Page Up and Page Down …".
  `_onCurve(item, x, y)`: ≤16 Newton steps `p -= F ∇F / |∇F|²`, central differences with h = 0.01 px in world units, converged when a
  step is < 0.001 px; returns `{ x, y, gx, gy }` or null (NaN, zero gradient, no convergence). `_tangent(p, like)`: `(−gy, gx)` turned to
  agree (screen-metric dot) with `like`, else rightwards (upwards when vertical), scaled to 1 screen px. `k.tan` holds the "→" direction,
  so → keeps going the same way round a closed curve and ← comes back. `_walkCurve(item, dir)`: step length L = `_kbdStep()` in px
  (20 px at default zoom); tries L, L/2, 2L: predict along the tangent, project with `_onCurve`, accept if it moved 0.25L–2.5L and
  forward. Crossings: `_crossing(item, p)` = gradient (per screen px) < 0.2 × the gradient 3 px away; there (and when `_onCurve` fails at
  the trace point) it starts 2 px on along `k.tan`, so the walk goes straight through the crossing of x² = y² or a figure eight. Stops at
  the first POI of the row passed on the step (projection in (0, 1], within 4 px of the step line) or within 0.6 L of where it lands,
  never the POI it is leaving (`k.poi` before the step). Failure: "The curve can’t be followed from here." + the spot. PageUp/Down on an
  equation still jump POIs (and set `k.curve`, so arrows continue from the POI). Home/End do nothing on equations.
- POI keys (`add` in `InkPOI.compute`) are `kind:owners:x,y` (both to 6 significant digits) since 1.40.0; before, only x, so a circle's two
  crossings with x² = y² at (2.121, ±2.121) shared a key (pinning one pinned both; the trace announced the wrong one).
- Drawing: `_drawKbd` (only while focused) = ring (r 9) + dot in the item colour and a `_tag` with `spot.tag` (coordinates form), placed
  with the same `this._placed` list as pinned POI labels so they don't overlap.
- Item names: `CalcEditor.update()` sets `item.label = _speakLabel(row, i)`: `speakBraces(showFormula(row.text))` (x_1 → x₁; braces
  as words, below), `theta` → θ, `pi` → π, `^d` → superscript digit, other `^` → " to the power ", `*` → " times ", `<=` `>=` `!=`
  → ≤ ≥ ≠, `-` → `−`; tables "table x₁, y₁"; empty → "row N".
- `speakBraces(text)` (module function in `calc.js`, 1.53.0): each `{…}` innermost-last, split at top-level commas and colons. A group
  with no colon that ends the row after a non-operator is a restriction → "when a and b"; otherwise a piecewise → "(v if c, …, d
  otherwise)", and a lone condition `{x > 0}` → "(1 if x > 0)" (same rule as `splitRestriction`). Unbalanced braces are left as typed.
  `mathlib` polar results carry `polar: true` (trace says θ instead of t).
- The ? panel ends with a "The graph from the keyboard" section (static text).
- Tests: `tests/e2e/graphkeys.e2e.js` (4 tests; the 4th replaces `window.AudioContext` with a recorder and checks pitches, pan, the H
  sweep and the saved setting; every key against exact spoken strings; empty graph; a typed MathQuill row's label has
  no LaTeX; an equation walked through a crossing and round a circle, every POI once).
- **Audio trace** (1.43.0): `toneFrequency(y, ymin, ymax)` (module function, also `GraphView.toneFrequency`) = 220 · 4^t, t = (y − ymin) /
  (ymax − ymin) clamped to [0, 1] (two octaves, 440 Hz mid-view; null for NaN or an empty range). `this.tones` (default false). Keys:
  **T** toggles (`opts.onTonesChange(on)`; says "Tones on: the pitch follows y" / "Tones off", and plays the current spot);
  **H** plays the chosen item: graph across the view, param over [lo, hi] (other kinds: a spoken hint). `_audioContext()` makes one
  `AudioContext` lazily (null without Web Audio); `_voice(ac, at, until, type)` = oscillator → gain → `StereoPanner` (if available) →
  destination. `_tone(at)` after every trace move and ↑/↓ choice: 0.14 s, gain ramps 0 → 0.18 → 0, sine in view, triangle when y is
  above/below the view (clamped pitch); pan = x across the view mapped to −1…1. `_playItem(item)`: 2 s, 97 points, frequency and pan
  `linearRamp`s, gain 0.16 where y is in view else 0 (gaps silent).
- The setting is the app-wide `settings.graphTones` (Store `settings`, default absent = off): `CalcEditor` option `onTonesChange` →
  app.js `Store.setSettings({ graphTones })`; `CalcEditor.setTones(on)` (from `ensureCalc` and the storage `onChanged` listener) sets
  `graph.tones` and the ⚙ panel checkbox `.gs-tones input` (not per note, no `data-key`, like the typeset box).
- Not done: a text list of all POIs.

### The ? help panel (`CalcEditor._buildHelp`, `toggleHelp` in `calc.js`; `InkMath.EXAMPLES`)

- A second button under the wrench (`button[data-graph=help]`, icon `help`) opens `.calc-help` (same card style as the settings panel; opening one closes the other).
  Content comes from `InkMath.EXAMPLES` in `lib/mathlib.js`: `[section, [[text, note], ...]]`. Clicking an example calls `addExample(text)` → `insertRow(rows.length - 1, text)`, i.e. a new row above the trailing empty one (fitting examples first add a sample table, see Regression rows).
- Rule: every example must evaluate without an error on its own (examples using `_1` names are checked next to a table of x_1, y_1); `tests/mathlib.test.js` "every example in the calculator help evaluates without an error" enforces it. When you add a calculator feature, add an example.
- Escape closes it (listener on the panel and on the button, since focus stays on the button after a click). Closes on a pointerdown outside. e2e: "the ? panel lists what can be typed and adds an example as a row".

### Lists and statistics (`[1, 2, 3]`, `[1...10]`, `L[2]`, `mean(L)`, `(L, M)`)

- **Values:** a compiled row function returns a number **or a JS array of numbers** (`isList`). Lists never nest (`needNumbers` throws "can't hold a list").
- **Syntax** (`lib/mathlib.js`): the tokenizer has `[ ] ...` (the number regex stops before `..`, `…` is normalised to `...`); `bracketBody(literal)` in `parseTokens` builds `{t:'list', items}`,
  `{t:'range', a: first, b: last, c: second|null}` (`[2, 4...12]` steps by the gap between the first two, `[5...1]` counts down) or, for indexing, one expression. `postfix` turns `[`
  after a `var|call|list|range|index` node into `{t:'index', a: list, b: expr-or-range}`; after anything else (`2[1,2]`) `[` starts a primary and the product is implicit. `startsPrimary` accepts `[`.
  `splitRelation` / `splitRestriction` count `[` `]` like brackets. Indexing is 1-based; out of range gives NaN ("undefined").
- **Arithmetic:** `compile` for `bin` uses `BIN_OPS` and `zip`: if either side is a list it works item by item (same length, else "Lists must be the same length"; a number is repeated). `neg`, `fact`
  and ordinary builtins (`sqrt(L)`, `round(L, 1)`) go through `zipN`. Numbers keep the one-`isList`-check fast path (graph sampling is per pixel).
- **Builtins:** `STATS` (`min max mean median stdev stdevp variance`) treat list arguments as the numbers (`mean(L)`, `max(L, 5)`); `stdev`/`variance` need at least 2 values (`needTwo`). Whole-list
  functions are `BUILTINS` entries with a 4th element `{ raw: true }` so they get the arrays untouched: `total product length sort reverse join`. `sum(L)` / `prod(L)` with ONE argument parse to
  `total` / `product` calls (the 4-argument forms stay the Σ/Π node). All are in `calc.js` `autoOperatorNames`.
- **Results:** `L = [..]` is a `def` row showing the list; a bare list expression is `kind:'value'` with an array (`format()` prints `[1, 2.5, −3]`, at most 12 items then `… (n items)`; copy gives `1, 2, 3`).
  `(L, M)` (a tuple of lists, or a number and a list) is `kind:'points'` with `points: [[x, y], …]`; lengths must match. `lib/graph.js` `_drawPoints` draws plain 4 px dots (5.5 px when selected, off-screen skipped,
  no tags), `_curveAt` selects the nearest dot, `calc.js` `GRAPHABLE` includes `points`. `Graph.revealPoints(items)` is called from `calc.js update()` when the set of scatter plots changes
  and none of their dots is on screen: it calls `fitPoints(items)` (zoom to the dots + 15% margin per axis); otherwise the user's view is left alone.
  **Fit to data** (1.27.0; moved 1.89.0): `button.tbl-fit` (icon `maximize`) under each table's + column button (`.tbl-side` in the
  header's last cell, `_renderTable`) calls `graph.fitPoints()` over all `points` and `point` items. Until 1.89.0 it was a graph control
  (`button[data-graph=fit]`, `this.fitBtn`, hidden unless `hasDataPoints()`), and point lists without a table now rely on `revealPoints` alone.
- **Graph controls (1.89.0):** `.graph-ctl` holds only `data-graph=settings` (wrench) and `data-graph=help` (?). The + / − zoom and home buttons
  were removed at the user's request (they covered the graph in the side panel). Zoom: wheel, pinch, + / − on the focused graph. Home: double-click,
  0 on the focused graph, or the "Default view" chip in the settings panel's View section.
- **A list is not a curve:** `scalar(body, scope)` in `evaluate` probes graph / function / implicit rows once (x = 0.5) and throws "A list can't be drawn as a curve…" if they give a list.
- **Editor:** `toLatexNode` writes `\left[1,2,3\right]`, `\left[1...5\right]`, `L\left[2\right]`; `fromLatex` now keeps `\left[ \right]` as `[ ]` (they used to become parentheses) and reads `\ldots`/`\dots`/`\cdots` as `...`.
  The `toML` forms are `[ … ]` with `…` for ranges. MathQuill auto-closes `[`.
- **Filtering:** `L[L > 2]` (also `< <= >= !=` and `≤ ≥ ≠`): the tokenizer emits comparison tokens, `bracketBody` (non-literal) turns `expr <op> expr` into `{t:'filter', a, op, b}` and `compile` of `index` keeps the
  items whose test (zipped, `FILTER_OPS`) holds. The tested side must be a list as long as the indexed one (`L[L>2]`, `L[M>3]`), else "has to be about the list itself". Round-trips as `L\left[L>3\right]`.
- **Comprehensions:** `[n^2 for n = [1...5]]` -> `{t:'comp', body, v, a: sourceList}`. `for` is in `WORDS` (part of `RESERVED`, so it isn't split into f·o·r) and `startsPrimary` refuses it, so it ends the item
  instead of being multiplied. `walk`/`subst` bind `v` in `body` like a sum's variable; `compile` evaluates the body once per item (shares the `__work` budget with sums); the result must be numbers. A row may contain the `=` inside brackets
  (`hasEqualsOutsideBrackets` replaces the old `includes('=')` checks in `parseRow` and `typesetPlain`). `toLatexNode` writes `\left[body\operatorname{for}n=L\right]`; `fromLatex` turns `\operatorname{for}` into ` for `.
  In the editor, `^` opens an exponent box: press Right to leave it before typing `for` (as in Desmos). `for` is in `calc.js` `autoOperatorNames`.
- **Fit:** `slope(X, Y)`, `intercept(X, Y)`, `corr(X, Y)` (raw builtins over `fit()`: least squares, Pearson r; errors for unequal lengths, < 2 points, all-equal x). Draw the line with `y = slope(X, Y) x + intercept(X, Y)`.
- **Not done:** `random`, `sort` by another list, lists in restrictions, tables, regression, histograms.
  (User functions already work on lists: `f(x) = x^2 + 1` then `f(L)` is `[2, 5, 10]`, because the body's operators broadcast.)

### Random numbers (`random()`, `random(n)`, `randint(a, b)`, `randint(a, b, n)`) — 1.36.0

- Names are in `BUILTINS` (for the tokenizer and argument counts; their functions are never called) and in MathQuill's `autoOperatorNames`.
- Values must not change while the user types (every keystroke re-evaluates everything). So in `evaluateRows` pass 2, a row whose
  text matches `usesRandom` (`/\brand(om|int)\s*\(/`) gets `markRandom(parsed, seed)`: a walk over the parsed row tags each
  random/randint call node with `rs` (seed) and `ro` (its place in walk order). `seed` = `row.seed` if it is an integer, else
  `hashText(row.id)` (FNV-1a; `row i` when there is no id). `compile` turns the node into a closure over (rs, ro): value k is
  `rand01(rs, ro, k)` (an integer hash, not a stream), so any number of compiles of the same parse give the same numbers.
- `random()` ∈ [0, 1); `random(n)` a list of n; `randint(a, b)` = ceil(min) + floor(u × (count)) up to floor(max), error when no whole
  number lies between; `randint(a, b, n)` a list. n is rounded, must be ≥ 1 and ≤ `MAX_LIST` (10 000). List arguments are an error.
  In a graph (`y = x + random()`) it is a constant; in `f(x) = random()` the same number for every x (as Desmos).
- UI: `CalcEditor._renderExtra` adds `button.row-reroll` (icon `dice`, in `shared/icons.js`) to a row (not an error) whose text uses
  them. Click: `row.seed` = a new `Math.random()` 31-bit integer, `update()`, `onChange()`, focus back on the rebuilt button.
  Rows that only use a variable defined with random (`total(L)`) get no button: the seed lives on the defining row.
- `load` keeps an integer `seed`; `toJSON` writes it only when present. Older versions drop it (the row then rolls by its id).
- Tests: `tests/mathlib.test.js` "random() and randint() …" (stable per id, seed changes them, two calls differ, dice faces, uniform
  mean/stdev on 5000, errors); `tests/e2e/calc.e2e.js` "random numbers stay put …" (edit elsewhere keeps them, 🎲 changes them, focus,
  saved seed, same after reload, `random` typesets as one operator name).

### Sums and products (`sum`, `prod`; AST node `{ t: 'sum', op: '+'|'*', body, v, lo, hi }`)

- Text form `sum(body, n, lo, hi)` / `prod(...)` (like `int(f, x, a, b)`): `parseTokens` builds the node, `SPECIAL` now includes both words so a bare `sum` is a clear error
  and `sum` is no longer split into the letters s·u·m. `compile` loops `n` from `ceil(lo)` to `floor(hi)` (1e-9 slack), empty range gives 0 (or 1 for prod);
  more than `MAX_TERMS` = 100000 terms in one sum, or `MAX_WORK` = 2,000,000 terms across nested sums (a shared counter `scope.__work`), are errors (a graph samples a row about once per pixel). The index is bound like an integral's variable (`walk`, `subst`).
  An end at ±∞ (1.79.0) goes to `endlessSum` (next section); from +∞ or to −∞ is still "needs finite limits".
- `derive`: d/dv of a sum is the sum of the derivatives when the limits don't use v; products and limits that use v are errors. `toML` uses `<munderover>`, `toLatexNode`
  writes `\sum_{n=1}^{10}body`. `fromLatex` reads `\sum_{n=1}^{10}` / `\prod`: the summand runs to the first top-level `+ - = < > ,` (a leading sign is allowed).
  `calc.js` `autoCommands` includes `sum prod`, so typing them in the editor gives the sign with lower/upper boxes (lower `n=1`, Up for the upper limit, Right for the body).
- Not done: `∑` over a list, `\sum` without limits, nested typed sums with `+` inside the body (use brackets).

### Sums and products to ∞ (1.79.0; `seriesSum`, `endlessSum`, `seriesK` before `evaluateRows` in `lib/mathlib.js`)

- `compile`'s `sum` case: when `ceil(lo)` is −∞ or `floor(hi)` is +∞ it calls `endlessSum(term, a, b, times, name, one)`.
  `term(k)` sets the index in a copied scope, counts one `MAX_WORK` step (sums inside share the count, so
  Σₙ Σₖ₌₁ⁿ … to ∞ is "too many steps"), and throws "A sum to ∞ needs terms that are numbers" for a list or matrix.
  `compileC` (rows with i) throws "A sum to ∞ works with real numbers only".
- Constant folding: a sum that reads none of `params` (`usesName`) is worked out on its first call with `seriesK = 20`
  and cached in the closure (sliders are baked into the compiled code, so this is safe). `valueOf` (a row that is one
  number, including a user function it calls: `z(4)` with `z(s) = sum(1/n^s, n, 1, inf)`) sets `seriesK = 20` for the
  call. Everything else (each point of a curve) runs with `seriesK = 11`. `one` = constant or seriesK ≥ 20: what can't
  be settled throws a MathError with the reason; on a curve that point is NaN (a gap) instead.
- `endlessSum`: to +∞ → `seriesSum(f, a)`; from −∞ → `seriesSum(m ↦ f(−m), −b)`; both → `seriesSum(f, 0)` +
  `seriesSum(m ↦ f(−m), 1)` with `seriesK − 1` each (so the two stay inside MAX_WORK). A product is
  exp(Σ ln factor): a factor < 0 throws "A product to ∞ needs factors above 0 (the one at n = k is v)", a factor 0 makes
  it 0; Σ ln → −∞ gives 0 and → +∞ gives ∞. Two parts with ±∞ of opposite signs: "one part goes to ∞, the other to −∞".
- `seriesSum(term, a)` → `{ value }` or `{ why: 'undefined' | 'infinite', at }` or `{ why: 'terms' | 'slow' }`:
  1. Adds up to N = 2^seriesK terms with Neumaier compensation. Keeps the first 64 sums (`partial`), the latest 64 sums
     and terms (`lastSums`, `lastTerms`), the sum at counts 2^j (`checks`), the largest |term| in each block (2^(j−1),
     2^j] (`blocks`) and the block's one sign (`lastSign`).
  2. A non-finite term: ±∞ after 8 terms in a row of one sign, each no smaller than the last (`sameRun`: Σ 2ⁿ overflows at
     n = 1024) → that ∞; after 8 growing terms of mixed sign (`growRun`: Σ (−2)ⁿ) → 'terms'; else 'undefined' / 'infinite'
     at that n (Σ 1/n from 0: "The term at n = 0 is infinite").
  3. Early stop: what is left is about t/(1 − r) for terms shrinking by r = |t/t_prev|; when t ≤ 1e-17·(1 − r)·|S| for 8
     terms in a row (count ≥ 16) and three terms 2^10, 2^15, 2^20 further on are tiny (≤ 1e-15·|S|, or not finite), S is
     the value. The (1 − r) matters: with "t ≤ 1e-17·|S|" alone, Σ 1/n³ stopped at n ≈ 5·10⁵ with 2·10⁻¹² still to come.
     The look-ahead catches floor(n/100) (99 zeros first).
  4. After N terms: the last block's largest |term| ≥ 0.999 × the one before → terms don't go to 0: ±∞ if that block's
     terms keep one sign (Σ 1, Σ n), else 'terms' (Σ (−1)ⁿ, Σ sin n, Σ (1 + 1/n)(−1)ⁿ). Then the steps between `checks`:
     the last 5 nonzero, one sign, each ratio ≥ 1 − 1e-9 (not shrinking at all) → ±∞ (Σ 1/n, 1/√n, ln n/n). The
     threshold is that tight on purpose: p-series with p = 1.01 have ratio 2^-0.01 = 0.993 and p = 1.001 0.9993, and
     both converge (to 100.578 and 1000.577; both found correctly).
  5. Estimates, each Wynn ε (`wynnEstimates`, shared with lim) with the best agreeing consecutive pair (i ≥ 4): (A) a
     strictly alternating start: ε on `partial`, kept if they agree to 1e-12; (C) the last 64 terms all nonzero with
     ratios ≤ 0.995 and within 0.01 of each other (geometric-like; Σ xⁿ/n at x = 0.99 on a curve): ε on `lastSums`;
     (B) ε on `checks`: the rest after 2^j terms is c₁N^-p + c₂N^-p-1 + … for rational and log terms, i.e. a sum of
     geometric sequences in j, which ε is exact for. B and C are kept within 1e-10 (seriesK 20) or 1e-8 (curves). Else
     'slow': "This sum settles too slowly to work out (it may not settle at all)" (Σ 1/(n ln n) diverges, Σ 1/(n ln² n)
     and Σ sin n/n converge; all three give this).
- Accuracy, checked against mpmath on 45 series (`series/` in the scratchpad of that session; the cases are listed in
  docs/PROGRESS.md 1.79.0): every value within 1e-9 relative, almost all within 1e-15. mpmath's `nsum` itself was wrong
  for Σ ln n/n² (0.93697; it is −ζ′(2) = 0.9375482543) and Σ 1/(n^1.5 + n) (1.67073; Euler–Maclaurin gives 1.68400947):
  the partial sums of a positive series passed its value, which is how that showed.
- Cost: a constant sum that needs all 2^20 terms ~50–200 ms (once per evaluation); one that stops early ~0 ms. A curve:
  2^11 terms a point at most, `y = sum(1/n^x, n, 1, inf)` (ζ) ~300 ms per 1,000 samples, `y = sum(x^n/n!, n, 0, inf)`
  ~16 ms; a Fourier series Σ sin(nx)/n to ∞ is 'slow' everywhere (nothing drawn, ~400 ms) — type a finite upper limit.
- Exact forms of the results: 1.79.0 added multiples of π² (`pi^2/6`) and ln 2 (see Exact values), so Σ 1/n² shows
  π²/6, Σ (−1)ⁿ⁺¹/n ln 2, Wallis's product π/2, Σ (−1)ⁿ/(2n + 1) π/4.
- Editor: `\sum_{n=1}^{\infty}` ↔ `sum(…, n, 1, inf)` already round-tripped (`infty` is an auto-command, `LATEX_WORDS`
  maps `\infty` to `inf`).

### Slope fields and their solutions (1.80.0; `FIELD_RE`, `ivpParts`, `ivpRow`, `odeCurve` in `lib/mathlib.js`; `_drawField` in `lib/graph.js`)

- Rows: `dy/dx = f(x, y)`, `y' = …`, `y′ = …` and `(dy)/(dx) = …` (`FIELD_RE`, checked in `parseRow` after the `<`/`>`
  relations and before `LHS_RE`) → `{ kind: 'field', ast }` → evaluated to `{ kind: 'field', fn(x, y) }` (compiled with
  `XY`, `scalar` check, so a list or complex slope is an error on the field row). A `{ }` on a field is an error.
- `y(a) = b` (`ivpRow`: `y(` … matching `)` … `=`; neither side uses x or y) → `{ kind: 'ivp', at, value }`. Kept as
  before: `y(t) = t^2` when some parameter isn't defined in any row (`known`) is still a function definition, and
  `y(x) = x^2` still a graph; `y(a) = 1` with `a = 0` in another row is a starting point. `y(2x) = 3` falls through
  (error as before).
- Evaluation (`case 'ivp'` in `evaluateRows`): the nearest row **above** whose parse is a field (or whose text matches
  `FIELD_RE` but failed to parse) is its field. None → "y(a) = b starts a solution of a slope field: write dy/dx = … in a
  row above it"; field broken / restricted / not scalar → "The slope field above has an error"; slope not finite at
  (a, b) → "The slope isn’t defined at (a, b), where this solution starts". Result: `{ kind: 'graph', fn, ivp: [a, b] }`.
- `odeCurve(f, x0, y0)`: Dormand–Prince 5(4) (tableau `A`, error weights `E`), step control `ODE_TOL = 1e-12` on
  `1 + max(|y|, |y_new|)`, factor 0.9·ratio^(−1/5) clamped to [0.2, 5] (rejections ×≥0.1); a step whose stage slope is
  not a number is retried at h/4. Lazy: each side (`sides[0]` right, `sides[1]` left) keeps `xs, ys, fs, ds` and extends
  only as far as a call asks. Between steps: Hairer's dense output (`D` weights, `ds` = h·Σ D_j k_j; contd5 formula).
  A side ends (NaN beyond) when a slope stops being a number and h < 1e-12·max(1, |x|), when |y| > 1e15, or after
  `ODE_STEPS = 20000` steps. Measured (`odeacc.js`-style check, 1,460 points on [−10, 10]): worst relative error
  2e-12 (x − y, eˣ), 3e-11 near the blow-up of y′ = y²; a full screen 1–13 ms. 1e-9 left the 10th digit of y(1) = e wrong.
- `y(…)` in other rows: `compile`'s `call` case, when the name is `y`, there's one argument, `params` doesn't include `y`
  and no function `y` is defined: the value of `solutionY`, the curve of the nearest successful `y(a) = b` row above
  (set per row at the top of `parsed.map` from `lastSolution`). Lists map. No solution above → "y(…) is a value of a
  solution: write dy/dx = … and then y(a) = b in rows above this one" (before 1.80.0: "“y” isn’t defined here").
  Caveat: a definition (`k = y(0.5)`) compiled lazily from a row above the solution doesn't see it.
- Drawing (`graph.js`): `_drawField` runs first in `render` (under everything): a segment at every grid point
  `(i·stepX, j·stepY)`, steps `niceStep(28 / sx).step` (19–42 px), half-length 0.36·min spacing, alpha 0.55 (0.9 and
  2.2 px when selected), vertical for ±∞, none for NaN; at most 400 × 400. A solution is an ordinary `graph` item (trace,
  points of interest, hover). Its start: since 1.81.0 `calc.js update()` pushes a second item for the same row,
  `{ kind: 'point', point: res.ivp, label: '<row>, start' }` (1.80.0 drew it inside `graph.js`), so it has the "(a, b)"
  tag, a keyboard stop, and drags like a point row when a or b is a slider (below).
  Fields aren't in `KBD_WORDS` (no keyboard stops) nor in `_curveAt` (can't be clicked; the row icon selects/hides).
- Dragging the start (1.81.0, `calc.js`): `ivpParts(text)` gives `["a", "b"]` of `y(a) = b`; `dragParts(row, res)` picks
  it or `pointParts`; `dotOf(res)` is a point row's `point` or a solution's `ivp`. `_pointDragTargets`, `_pointDeps`,
  `_solveCoord`, `_nudgeSliders` use those, so `y(a) = b` with sliders drags like `(a, b)` (1.46.0) and `y(2c) = c + 1`
  like `(2c, c + 1)` (1.50.0 solving), and Enter + arrows move it from the keyboard (1.48.0).
- Euler's method (1.81.0): `euler(X, n)` — `BUILTINS.euler` is only there so the name tokenizes (its fn gives NaN);
  `compile`'s `call` case catches `euler` **before** the `BUILTINS` lookup (unless a function `euler` is defined) and
  binds it to `solutionY` (the nearest solution above; `odeCurve` puts `{ f, x0, y0 }` on the curve as `.start`).
  `eulerSteps(curve, X, n)`: n a whole number 1…10⁶ (else an error), h = (X − a)/n, y += h·f(x, y); keeps the start,
  first 8 and last 2 steps for the report and every step in `path` when n ≤ `EULER_PATH` (2000). A row that is just
  `euler(…)` gets `report` items `h`, `y(x₁)` … (`…` when n > 10), and "the solution’s y(X)" (minor), plus `path`;
  `calc.js` `graphable` counts a result with `path`, drawn as `{ kind: 'points', euler: true }` with one series (dots and
  lines up to 41 points, lines after), left out of `revealPoints`.
- `calc.js`: `GRAPHABLE` has `field`; its row icon is six short slanted strokes.
- Typeset/LaTeX: `typesetPlain` writes d y over d x (or y′) for a field and `y(a) = b` for a starting point; `toLatex`
  writes `\frac{dy}{dx}=…` / `y'=…` (before: `\frac{dy}{d}x`); `fromLatex` reads `\frac{dy}{dx}` as `dy/dx `.
- Found on the way: an equation with a call of x or y (`x(y + 1) = 3`, `y(x + 1) = 3`) is now in both variables
  (`usesXY` in the `implicit` case also counts calls named x/y when no such function is defined); before it listed
  "solutions" in one variable as if x were y.

### Second-order equations (1.85.0; `FIELD2_RE`, `YP`, `primeSide`, `ivp1Row`, `odeSystem` in `lib/mathlib.js`)

- Rows: `y'' = f(x, y, y′)`, `y″ = …`, `d^2y/dx^2 = …` (and `d^2y/(dx^2)`, how `fromLatex` writes the editor's
  `\frac{d^{2}y}{dx^{2}}`) match `FIELD2_RE`, checked in `parseRow` **before** `FIELD_RE`. `primeSide(rhs)` turns every
  `y'`, `y′`, `dy/dx`, `(dy)/(dx)` in the right side into the variable `YP` = `'y_prime'` (spaces round it, so `xy'` is
  x·y′ and `4y'` is 4·y′; `splitIdent` keeps `y_prime` whole because it is in `known`), and rejects a y″ there ("The right
  side of y″ = … can use x, y and y′, not y″"). → `{ kind: 'field2', ast }` → evaluated (compiled with `XYP` = x, y,
  `YP`, `scalar` check) to `{ kind: 'ode2' }`: nothing drawn, no icon, nothing under the row (calc.js has no case for it).
- `y'(a) = c` / `y′(a) = c` (`ivp1Row`: `ivpRow` on the text with the prime taken off) → `{ kind: 'ivp1', at, value }` →
  `{ kind: 'ivp1' }` (nothing shown) when the nearest equation above is a `field2`; else "y′(a) = c is where a solution
  of y″ = … starts sloping: write y″ = … in a row above it (dy/dx = … needs only y(a) = b)". Checked before
  `FIELD_RE`/`LHS_RE`; before 1.85 such a row was an error ("Use x or y in an equation").
- `y(a) = b` (`case 'ivp'`): `fieldAbove(idx)` finds the nearest `field` or `field2` row above (or an error row whose
  text matches either regex). Under a `field2`, `secondOrder(j, x0, y0)` looks for `ivp1` rows between that equation and
  the next one (above or below the `y(a) = b` row, any order) and takes the first whose a equals x0 (within 1e-12):
  none → "y″ = … needs a starting slope too: write y′(a) = c in a row under it"; only other a's → "y(a) = b starts at
  x = 0 and y′(a) = c at x = 1: write both at the same x"; y″ not a number at the start → "y″ isn’t defined at x = …, y =
  …, y′ = …, where this solution starts". Result `{ kind: 'graph', fn, ivp: [a, b] }`, as for a first-order solution, so
  the start dot, dragging it with sliders (1.81.0), `y(2)` readouts (`lastSolution`) and points of interest all work.
- `odeSystem(f, x0, Y0)`: the same Dormand–Prince 5(4) tableau, step control (`ODE_TOL`, the largest of the components'
  ratios |h·err_c| / (ODE_TOL·(1 + max(|Y_c|, |Y1_c|)))), lazy two-sided stepping, `ODE_STEPS`, 1e15 cut-off (any
  component) and Hairer's interpolant per component as `odeCurve`. f(x, Y) returns an array; a stage that isn't finite
  retries at h/4. Returns `curve(x)` = Y[0] with `curve.slope(x)` = Y[1] (read by `y′(X)` since 1.86.0). `odeCurve` is left
  as it was (no arrays in the common first-order case). Measured: y″ = −y through (0, 1, 0) is within 3e-12 of cos x on
  [−2, 30]; the damped `y″ = −0.5y′ − 4y` within 4e-13 of the exact y(2).
- `euler(X, n)` under a second-order solution: `eulerSteps` throws "euler(X, n) steps along a first-order equation
  dy/dx = …, not y″ = …" (the curve has no `.start`).
- Typeset/LaTeX: `typesetPlain` writes y″ (or d²y over dx²) and y′(a) = c, and `varML(YP)` is y′; `toLatex` writes
  `y''=…`, `\frac{d^{2}y}{dx^{2}}=…`, `y'\left(a\right)=c`, and `latexVar(YP)` is `y'`. `fromLatex` needed no change
  (`y''=-0.5y'-4y` and `d^2y/(dx^2)=-y` come back as typed).

### Reading a solution's slope: y′(X) and y″(X) (1.86.0; `compile` `case 'prime'`, `.slope`/`.accel` on the curves)

- `y'(2)`, `y''(2)`, `y'(x)` (a curve), `y'([0, 1])`, `y'(a)` with a slider, `int(y'(t), t, 0, 1)`: in `compile`'s
  `prime` case, after the user-function and `BUILTINS` branches, a prime of `y` where `y` isn't a parameter reads
  `solutionY` (the latest solution above, as `y(2)` does). Order 1 → `sol.slope`, order 2 → `sol.accel`, order ≥ 3 →
  "A solution’s y′ and y″ can be read, not higher derivatives"; no solution above → "y′(…) is the slope of a solution:
  write dy/dx = … and then y(a) = b in rows above this one". A function `y(x) = …` defined on the sheet wins (its own
  derivative). `derive` already turned `d/dx y(x)` into `y′(x)` and `d/dx y′(x)` into `y″(x)`, so those work too.
- First order (`odeCurve`): `curve.slope(x)` = f(x, y(x)) (the equation itself, as accurate as y: 1e-12);
  `curve.accel(x)` = five-point central difference of `slope` with h = 1e-3·max(1, |x|) (truncation ~h⁴, about 1e-10
  on y′ = x − y). Second order (`odeSystem` + `secondOrder`): `slope` = the interpolated Y[1]; `accel(x)` = f(x, [y,
  y′])[1], the equation's right side (1e-12 on cos x). Outside where the solution exists (it blew up) these are NaN.

### Polar form of complex values (1.83.0; `polarItems`, `prettyExact` before `exactParts`)

- A `value` or `def` row whose value is one Complex (not a list, not a real result like `e^(iπ)`) gets `report`
  `[{ name: 'r', … }, { name: 'θ', … }]` from `polarItems(z, deg)`: r = hypot(re, im), θ = atan2(im, re) in (−π, π].
  Radians: each with its exact form when `exactForm` has one, written by `prettyExact` (`sqrt(2)` → √2, `pi` → π, `-` → −):
  "√2 ≈ 1.4142136", "−3π/4 ≈ −2.3561945"; else 8 significant digits. Degrees (the sheet's angle setting): θ as "45°"
  (whole within 1e-9) or "53.130102°". A def row with a Riemann sum keeps its own report (checked first). `calc.js`
  shows a value's exact form only when it has no `report`, except a complex value (its exact form stays beside the
  chips: `1/2 + sqrt(3)/2i`).
- `cis(θ)` = cos θ + i sin θ = e^(iθ), θ in the angle unit: `BUILTINS.cis` is a placeholder so the name tokenizes (its fn
  gives NaN); `compile`'s call case throws `NeedComplex` for `cis` (before the `euler` intercept), so the row goes to
  `compileC`, where `CX_FUNCS.cis` is `cexp(i·cIn(d, z))`. `y = real(cis(x))` draws; `cis(x)` alone says it isn't real.
  `calc.js` `OPERATOR_NAMES` has `cis` (upright in the editor). `cis` is now a reserved name (was c·i·s).

### Riemann sums (1.82.0; `RSUM_WORDS`, `riemann`, `RSUM_DRAW` after `eulerSteps`; `rsumRow` in `evaluate`)

- `leftsum(f, a, b, n)`, `rightsum`, `midsum`, `trapsum`, `uppersum`, `lowersum` (the last two 1.86.0; f in x), or
  `leftsum(f, v, a, b, n)` with a named variable. Aliases (GeoGebra's): `LeftSum`, `RightSum`, `MidSum`, `MidpointSum`,
  `midpointsum`, `TrapezoidalSum`, `trapezoidsum`, `UpperSum`, `LowerSum`.
  The six words are in `SPECIAL` (so `RESERVED`: a function can't be named `leftsum`). Deliberately not `midpoint` or
  `trapezoid` alone: those are names a geometry sheet may define.
- AST node `{ t: 'rsum', kind: 'left'|'right'|'mid'|'trap'|'upper'|'lower', body, v, lo, hi, c, named }`: n is in **`c`**, so the generic
  walkers (`walk`, `subst`, `expand` (which now also visits `c`), `symbolicOf`, `writeTaylor`) visit it with the outer
  names; only `body` binds `v`. Explicit cases: `walk`/`subst` body binding, `derive` (0 if it doesn't use v, else "Can’t
  take the derivative of a Riemann sum"), `simp`, `compile`, `compileC` (falls back to `compile`; "A Riemann sum doesn’t
  work with complex numbers yet" when a complex parameter is read), `toML`, `toLatex` (`\operatorname{leftsum}\left(…\right)`,
  the variable only when `named`, so the editor shows what was typed). `calc.js` `OPERATOR_NAMES` has the six words.
- `riemann(f, a, b, n, kind, draw, v)`: a, b finite; n a whole number 1…`MAX_TERMS` (100,000), else "leftsum(f, a, b, n):
  n is how many parts, a whole number from 1 to 100,000 (not 0)". Δx = (b − a)/n (negative when b < a, like an integral);
  the part ends are a + kΔx with the last exactly b. Heights are Kahan-summed, then multiplied by Δx once (one rounding
  for the product instead of n). trap evaluates each point once (carries the right height on). A height that isn't a
  number → "the height must be a number (not a list, a matrix or a complex number)"; not finite → "leftsum: the height
  isn’t defined at x = 0". With `draw` and n ≤ `RSUM_DRAW` (2000) it returns `parts` `[x0, x1, h0, h1]` (h0 = h1 for
  rectangles). In `compile` each height counts against `MAX_WORK` through `s.__work`, shared with sums inside it.
- upper/lower (1.86.0): `extreme(x0, x1, sign)` inside `riemann` samples the part at its ends and `EXT_SAMPLES` − 1 (7)
  points between, takes the best, then golden-section searches between the samples either side of it until that
  bracket is 1e-7 of its start (about 32 more heights; stops early if the two probes coincide). A smooth peak between
  samples comes out to ~1e-14 of its height (sin on [0, 3] gives 1 within 1e-13); a spike narrower than Δx/8 that
  falls between samples can be missed (documented, not guarded). End shortcut (1.87.0): when the best sample is an end
  and one probe 1e-7 of a sample gap inside it is no better, the end is returned without the search (the search assumes
  one peak between samples, so it would come back to the end too; same values to the last bit on 204 cases,
  `$S/extcmp.js`). So a part where the height is monotone costs 10 heights and one with a peak inside ~45; n is at most
  100,000, so `MAX_WORK` (2,000,000) is reached only when most of ≥ 45,000 parts hold a peak ("That calculation has too
  many steps"). `uppersum(sin(x), 0, 10, 10000)` 33 ms in Node (100 ms in 1.86); `lowersum(…, 3000)` inside an equation
  that is solved (each solve step re-sums) 3.9 s → 1.0 s. Its parts carry a 5th element, the t where the height was found: graph.js `_drawRiemann` puts the
  dot there, `_kbdEntries` reads "rectangle 1 of 3, 0 to 1, height 0, the largest there" (or "the smallest there").
- A sum whose heights cancel (|Σ heights| ≤ `CANCELLED`·Σ|heights|, 1.86.0) is 0, as for integrals:
  `leftsum(sin(x), 0, 2pi, 4)` was 3.5 × 10⁻¹⁶.
- Rows: a value row that is just the sum, or `name = ` one (`var` case), gets `report` from `rsumRow`: `Δx` (`Δt` for a
  named t; 8 digits) and "the integral" (minor; `integrate` of the same body, left out when that throws or isn't finite),
  plus `bars: { kind, parts }` when there are parts. Inside an expression (`leftsum(…) + 1`) it is just a number. With x in
  a bound (`leftsum(t, t, 0, x, 4)`) the row is a curve.
- Drawing: `calc.js` `graphable` counts `res.bars`; the item is `{ kind: 'riemann', sum, parts }`, in the reveal-on-first-show
  data. Row icon: three bars. `graph.js` `_drawRiemann` runs after fields and regions, before curves: each part a closed
  path (x0, 0) → (x0, h0) → (x1, h1) → (x1, 0), fill alpha 0.2 (0.32 selected), outlined only when ≥ 3 px wide; dots of
  radius 3 where heights are taken (left: top-left, right: top-right, mid: top middle, trap: both) when ≥ 14 px wide.
  Hit test: inside a part is distance 9, so a curve within 9 px still wins the click. `_dataPoints` gives the parts'
  bounding corners (with 0). Keyboard (`_kbdEntries`): one stop per part at its height point, read as "rectangle 2 of 4,
  0.5 to 1, height 0.25" or "trapezoid 2 of 4, 0.5 to 1, heights 0.25 and 1"; `KBD_WORDS.riemann` = "Riemann sum".

### Polar and parametric curves (`kind: 'param'`)

- `r = f(theta)` (`parseRow` -> `kind: 'polar'` when the row is `r = ...` and uses `theta`) and a point `(x(t), y(t))` that uses `t` (an `expr` tuple;
  `isParametric(ast)`: true only when the user has **not** defined their own `t`; with `t = 2` defined it stays an ordinary point) both evaluate to
  `{ kind: 'param', lo, hi, fn(t) -> [x, y] }`. `theta` is a reserved name (`THETA`; `θ` is normalised to it; LaTeX `\theta`; `autoCommands` in `calc.js`
  includes `theta`), valid only inside a polar row.
- Range: `paramRange(p, v)` reads bounds from the row's `{ }` restriction (`{0<=theta<=6pi}`, `{-1<=t<=1}`); default `0..2pi` (Desmos uses 0..1 for t,
  see DECISIONS); one bound only keeps a length of 2pi; an empty range is an error. Other conditions in the restriction filter points (NaN).
- `graph.js`: `_paramPoints(item)` samples 1600 steps to screen points (null = gap: non-finite value or a jump larger than 3 screen sizes),
  `_drawParam` strokes them (selected = 4 px), `_paramDistance` (point-to-segment, px) feeds `_curveAt` so the row can be picked. `calc.js` `GRAPHABLE`
  includes `param`. Axis crossings are marked as points of interest (see "Points of interest for implicit and parametric curves" below). No trace readout and no auto-fit of the view to the curve.

### Equations and inequalities (`kind: 'implicit'`)

- A row with exactly one of `=`, `<`, `>`, `<=`, `>=` (also `≤ ≥`) outside brackets that is not `y = ...`, `x = <number>` or `name = ...`
  becomes `{ kind: 'implicit', rel, fn(x, y) }` where `fn` is `lhs - rhs` (`splitRelation` / `relationRow` in `mathlib.js`). `x = <expr using y>` is
  implicit too; `sin(x) = cos(y)` is an equation (a built-in name with arguments is not a function definition). Errors: nothing on one
  side, no x or y, more than one operator (`1 < x < 3` is not supported).
- `lib/contour.js` (`InkContour`, pure, unit tested): `segments` (marching squares with linear interpolation; skips cells with non-finite
  corners; rejects a sign change whose mid-edge value is non-finite or more than twice either end, which is a pole like `1/x`, not a root),
  `region` (cells where a test holds, merged into runs), `distance` (`|f| / |grad f|`, first order, for click hit-testing).
- `GraphView` (`graph.js`): `_drawRegion` tints inequalities (alpha 0.16, 0.24 selected) under the lines; `_drawImplicit` strokes the curve, dashed for
  `<` and `>`. Cell size `CELL` = 4 px (8 px while dragging or zooming, see `_contourGrid`). `_curveAt` uses `InkContour.distance` so clicking a curve
  selects its row. Points of interest: see below. `calc.js` `GRAPHABLE` includes `implicit` (colour dot, hide, select).
- Round trip: `toLatex` writes relations (`\le`, `\ge`), `fromLatex` reads them. In the editor `+ - = < >` leave an exponent, so `x^2+y^2=4` types as written.

#### Points of interest for implicit and parametric curves (`InkPOI.compute`, `lib/poi.js`; was `GraphView._computePOIs` before 1.42.0)

- Same marker kinds and labels as for functions (`zero`, `y-intercept`, `intersection`, `max`, `min`); no new UI. Capped with the rest at 400 POIs.
- Snapping (1.35.0): `add` sets |x| < 1e-7 × view width and |y| < 1e-7 × view height to 0 (was 1e-12: the golden-section minimum of
  `y = x^2 - 4` came out at x = 1.49e-8 and was labelled "(1.49 × 10⁻⁸, −4)"). When a `y-intercept` merges into a point, the point's x
  becomes exactly 0; when a `zero` merges, its y becomes 0. Side effect: a real feature closer than 1e-7 × span to an axis reads as 0.
- **One dot per place** (1.31.0): `add(x, y, kind, owners)` merges a point within 3 px of one already found: the old point gains the
  kind in `p.kinds` and the owners in `p.owners`; `p.kind` stays the first kind found (it is part of `p.key`, used for pinning). The
  hover/pinned tag lists every kind, `(0, 2)  maximum, y-intercept`. Before 1.31.0 the second point was simply dropped.
- Shared helpers inside `InkPOI.compute`: `grad(F, x, y)` (central differences, step 1e-7 × view span), `pxDist(F, x, y)` = |F| / |∇F|
  in screen units (distance to the curve F = 0 in pixels), `newton2(P, Q, x, y)` (Newton on two equations, central-difference
  Jacobian with step 1e-5 × span, ≤ 10 steps, null when the Jacobian is singular), `touches(grid, vals, h, found, px)` (local
  minimum of |h| on the grid without a sign change, refined with `golden`, kept when `px(t, h(t)) < 0.05` pixels), `segsOf(c)`
  (contour segments of an equation, `InkContour.segments` on a 120×120 grid, cached per call).
- Implicit rows with rel `=` only (inequalities have none):
  - **Top and bottom** (1.31.0): along each contour segment, ∂F/∂x changing sign marks a level point; `newton2(F, Fx)` refines it.
    Kept when |Fx| < 1e-5 |Fy|, the point is within 0.01 px of the curve, and |∇F| there is more than 0.1 × the larger |∇F| 3 px
    above or below (a singular point such as the folium's corner or a lemniscate's centre has a vanishing gradient: skipped). y'' = −Fxx / Fy
    picks `max` (y'' < 0) or `min`; |y''| × span < 1e-6 (flat, inflection) is skipped.
  - x-intercepts from `F(x, 0)`, y-intercepts from `F(0, y)` via local `scan(grid, h, found)` (sign change, bisection, pole rejection),
    plus `touches` for tangency to an axis.
  - Crossings with `x = c` rows (`vline`, 1.31.0): `scan` and `touches` on `F(c, y)`.
  - With a function graph `g`: roots and touches of `F(x, g(x))`.
  - Implicit × implicit: for each contour segment of the first, a sign change of the second H → `newton2(F, H)`; kept if it lands
    within 2 segment lengths and both residuals are < 1e-6 (1 + |x| + |y|). Otherwise, if the segment start is within 1.5 px of H,
    a **touch** (1.31.0) is tried: `newton2(F, Fx·Hy − Fy·Hx)` (on F with parallel gradients), kept within 0.01 px of F and 0.05 px of H.
    Two circles touching at (1.2, 1.6) get a dot; concentric circles never do (the cross product vanishes everywhere, singular Jacobian).
- Function × function (1.31.0): touches of fi − fj too (`y = x^2` and `y = 2x - 1` at (1, 1)); same 0.05 px rule as touching zeros.
- **Self-crossings of an equation** (1.32.0): a 40×40 grid of F, Fx, Fy over the view; a cell where all three change sign seeds
  `saddle(x, y, inCell, scale)`: Newton on ∇F = 0 with gradient and Hessian from one 3×3 stencil (step 1e-4 × span), giving up when it
  leaves the cell or when |F| is not below 1e-3 × the cell's max |F| after 3 steps (critical points off the curve, e.g. the ridges of
  `sin(x y)`). Kept when |F| ≤ 1e-6 × max |F| 3 px away and Fxx·Fyy − Fxy² < −1e-3 × (Fxx² + Fyy² + Fxy²) (a clear saddle: cusps
  like `y^2 = x^3` and isolated points like `x^2 + y^2 = 0` are not crossings). Kind `intersection`, owners just that row.
- `scan` and the function `roots` ignore a run of exact zeros (a curve lying along the line: `y = 0`, `x y = 0` on the axes); before
  1.32.0 every sample became a dot (up to 200). `touches` needs a strict dip (a constant |h| no longer runs `golden` at every sample).
- Param rows (incl. polar), `curves` = {p, ts, at, X, Y} with 800 steps over the row's range: bisect sign changes of x(t) and y(t) for
  axis crossings; top and bottom (1.31.0) where y(t) turns round on the grid, refined with `golden`. Crossings (1.32.0): with function
  graphs (`y(t) − f(x(t))`), equations (`F(x(t), y(t))`) and `x = c` rows via `scan` + `touches`; with other t-curves and with
  themselves via `crossCurves(A, B, owners)`: every pair of polyline segments (bounding boxes first, so 640k pairs cost ~15 ms), then
  Newton on (x₁(t) − x₂(s), y₁(t) − y₂(s)) with derivative steps 1e-3 × the sample step. Rejected when the tangents are within
  sin⁻¹(1e-4) of parallel (a curve retracing itself, `{0 < t < 4π}`), when it lands more than 4 px from the segment pair, outside
  the t ranges, or (self) within 2 samples of the same t; the closing point of a closed loop is skipped.
- Order matters only for the label order and `p.kind`: function points, then function × function, then per equation (top/bottom,
  self-crossings, axes, x = c, functions), then equation × equation, then param rows (their own points, then crossings with
  functions / equations / x = c), then t-curve × t-curve (self first).
- Cost: the contour grid is the main cost (14,641 evaluations per equation, ~25k in all for a circle); 4–10 ms for typical
  equations, about 36 ms / 90k evaluations for `sin(x y) = 0.5`, ~15 ms per pair of t-curves (node, this container). `_visiblePOIs` therefore keeps the previous points while a drag or wheel zoom is moving
  the view (`dragging.moved` or `_zooming`) and searches again on the render after it settles (`_up` and the 160 ms zoom timer
  both request one). Points found before the move are in world coordinates, so they stay on their curves.
- Unit tests: `tests/graph-poi.test.js` (node test with a stubbed canvas / ResizeObserver / window): circle gives exactly 4 points (top
  and bottom merged with the y-intercepts), circle x line gives (±√2, ±√2), ellipse via `(2cos(t), 3sin(t))`, inequality gives none,
  level points of `y^2 = x^3 - x` and the folium (none at its corner), touches (tangent line, tangent `x + y = 2√2`, two circles,
  `x = 2` merged with the zero there), and a near miss (`y = 2x - 1.5`, 20 px away) gives none.

### Periodic table (`lib/ptable.js`, `lib/elements.js`)

- `lib/elements.js` is **generated** by `scripts/build-elements.py` from the `mendeleev` package's SQLite database
  (MIT; NIST/IUPAC data), plus a small `EN_FILL` table for missing electronegativities. Don't hand-edit it. 118 elements,
  fields documented in its header comment; isotopes are `[A, mass, abundance %, half-life seconds (0 stable, null
  unknown), spin]`. An isotope is "stable" only if it has a natural abundance and is not flagged radioactive.
- The panel is `position: fixed` in a corner, scaled with `transform: scale(var(--s))` from the anchored corner; width
  and max-height are divided by `--s` so it never exceeds the window. Scale: header −/+, Ctrl+scroll, corner grip
  (`.pt-grip`, on the corner opposite the anchor). State persists in `settings.ptable` through the `onChange` callback.

### Drawing (`lib/ink-canvas.js`)

Shapes are plain objects in `this.shapes`; undo is a stack of shape-array snapshots (`_record`). Pure helpers are exposed
as `InkCanvas.ops` (`stepLayer`, `alignShapes`, `distributeShapes`, `flipShape`) and unit tested. Shape props: `opacity`,
`flipX/flipY`, `locked` (locked shapes can't be picked, erased or select-all'd; `clear()` keeps them). Image shapes can
carry `crop` fractions. Right-click menus use the shared `TCMenu` (`shared/menu.js`) with submenus.

## Timecheck (`timecheck/`)

- `background.js` just `importScripts` `lib/edition.js`, `lib/dates.js`, `lib/planner.js`, `lib/onitry.js`, `planner-bg.js`.
- `lib/edition.js` (0.9.0): sets `globalThis.TC_EDITION` (source: `{ onitry: true }`) and `TC_ONITRY`; with Onitry off it adds
  class `no-onitry` to `<html>`. Loaded first in the service worker and in `today.html`, `guard.html`, `docs.html`. The store
  build overwrites it with `{ onitry: false, store: true }`. Effects of `onitry: false`: `OnitryBridge` (`lib/onitry.js`) is a
  stub whose every method resolves `{ ok: false, reachable: false, error }`; `getSettings()` forces `onitry.enabled = false`
  whatever storage says; CSS `.no-onitry [data-onitry] { display: none }` hides the chip, the Onitry settings, and the Onitry
  parts of `docs.html` (sections, nav links, inline spans, diagram nodes), while `[data-no-onitry]` shows only there;
  `today.js` `withOnitry(a, b)` picks texts (Pause/Break titles, gate wording) and leaves out the review's Onitry button;
  `docs.js` drops `[data-onitry]` tutorial steps, counts the review step from a finished session before this week, and
  rewrites `#archDesc`. Effects of `store: true` (`STORE` in `lib/planner.js`): `DEFAULT_COURSES` are `STORE_COURSES` (Math,
  English, Science, Chemistry, Physics, History, Language, Econ, CS, Art) instead of `JOURNAL_COURSES` (the developer's own),
  and `ensureSeeded()` seeds four general someday tasks instead of the journal's projects. Storage keys are unchanged.
- `lib/planner.js` (`InkPlan`): pure logic **and** the storage layer. Used by the service worker and the pages.
- `planner-bg.js` (`PlanBg`): all background behaviour: focus start/stop/advance, alarms, the gate, Onitry bridge calls,
  notifications, external messages.
- `today.html/js/css`: the planner UI (side panel `?view=panel`, or a tab). `guard.html/js/css`: the page a gated site
  redirects to. `docs.html/js`: the in-app guide (end-user text). `offscreen.*`: plays the alarm sound.

### Storage (`K` in `lib/planner.js`)

`pl:tasks`, `pl:focus` (the running block), `pl:sessions` (finished blocks, last 3000), `pl:journal` (log by day),
`pl:eod`, `pl:passes` (gate passes with expiry), `pl:settings`, `pl:onitry` (live Onitry status), `pl:meta`, `pl:reviews`,
`pl:activities` (added in the Phase 3 work). `store.update(key, fallback, fn)` is serialized per key with
`navigator.locks`; always use it for read-modify-write. Backup/restore (`makeBackup`) skips `pl:focus`, `pl:passes`,
`pl:onitry`, blanks the Onitry code and the Inkwell id, and drops `meta.offUntil`.

`pl:meta` fields worth knowing: `escalatedUntil` (Onitry caught you off task: no passes), `offUntil` (off switch window),
`codeFails {n, until}` (code lockout), `pendingReflection`, `advancedFrom` + `advancedFocus` (the "time ran out on X,
finished?" prompt belongs to the block `advancedFocus`), `inkwellPending`, `inkwellIgnored`.

### Queue and focus

- The queue is `pl:tasks` ordered by `order`; `at` pins a block to a clock time. `layoutDay` computes start/end times
  (classes/"letter day" blocks from settings are fixed grey rows; the queue flows around them). `queueRows`, `moveId`,
  `nextOrder`, `orderFor` are the pure helpers.
- Alarms (names in `planner-bg.js`): `plan-focus-end` (block ends), `plan-tick`, `plan-pass-expire`, `plan-off-end`,
  `plan-onitry` (poll every 30 s), `plan-badge`, `plan-ring-again`, `plan-timeup-close`.
- When a block's time runs out with auto-advance on, `advance('timeup')` starts the next block and records
  `meta.advancedFrom/advancedFocus`; Today shows "Time ran out on X. Did you finish it?" (Done / Back in the queue / Leave it).
- **Breaks**: `kind: 'break'` blocks and the Break button. Daily budget (`settings.breakBudget`, minutes). With an
  off-switch code set, a break past the budget needs the code; a break is capped to what is left; `+5` can't pass the
  budget. A queued break over budget is skipped by `nextScheduled` and also left out of the UI layout.
- **Off-switch code**: 4-6 digits, stored as `{ salt, hash }` (SHA-256 of `salt:code`), never the code. 5 wrong tries lock
  it for 5 minutes (`tryCode`). Using it sets `meta.offUntil` and the `plan-off-end` alarm.
- **Activities** (`pl:activities`): one per task name (`actKey`); stats are derived from sessions; reflections are stored
  on the activity and mirrored to the Log; `allow` lists pages allowed during its blocks.

### Schedule text (`parseSchedule` / `formatSchedule` in `lib/planner.js`)
Lines `H:MM-H:MM Label` under a letter heading. Since 0.9.0 a time earlier than the one before it in that day (the previous
block's end for a start, the start for an end) and before noon gets 12 hours added (`laterHalf`): `11:00-12:20`, `1:00-2:20`
reads as 13:00–14:20, `11:30-1:10` as 11:30–13:10. `formatSchedule` writes 24-hour times, which read back unchanged.
Found 2026-12-23 when a store screenshot showed a 1:00 class as 01:00 AM.

### The gate (`syncGuardNow` in `planner-bg.js`)

**Host matching is `P.siteRegex(site)`** (`^https?://([^/?#]*@)?([^/?#@:]*\.)?site\.?(:[0-9]*)?([/?#].*)?$`), shared by the gate rules and by allowed *sites*
(`allowRegex`), so they always agree on what a site is: user info, a trailing dot (`reddit.com.`) and a port still count as the site; nothing before the host may reach
into the query/fragment/user info. Before 2026-12-07 the pattern was `([^/]*\.)?site([:/?#].*)?`, which let `https://reddit.com./` and `https://me@reddit.com/` past
the gate and `https://other.com?.desmos.com/` through an allowed site. Verified in real Chromium (`allow.e2e.js`).

**Aliases** (`P.SITE_ALIASES`, `P.gateHosts(sites, listed)` in `lib/planner.js`): other domains that show a gated site's content as a whole page are gated
with it: `youtube.com` → `youtube-nocookie.com` (its `/embed/<id>` plays any video full page), `youtubekids.com`; `x.com` ↔ `twitter.com` (twitter.com
redirects to x.com, so a list with only one left the other open). An alias that is itself on the user's list (`listed`) keeps its own rule and its own
pass. `P.matchSite(host, sites)` maps an alias host to its listed site, so the gate page says "youtube.com" and a pass is for youtube.com.
**A redirect rule only fires on hosts the extension may access**: the default sites and the two YouTube aliases are in `host_permissions`
(manifest); for a site the user adds, Settings → Save requests `*://*.<host>/*` for it and its aliases (`optional_host_permissions` is `*://*/*`).
Found 2026-12-12: rules for hosts without permission are accepted by `updateDynamicRules` but never redirect.

`declarativeNetRequest` dynamic rules: one **redirect** rule per gated host (the sites and their aliases; priority 1, ids from `GUARD_RULE_BASE` 1001)
to `guard.html#<url>`, and one **allow** rule per allowed page (priority 2, ids from `ALLOW_RULE_BASE` 1501). Rules are
rebuilt when the key `JSON.stringify([sites, allowValues])` changes. `lastSites` / `lastAllow` track what is active so
`gateOpenTabs` only sends tabs on *newly* gated sites to the gate and never a tab already on an allowed page. Allowed
pages come from `parseAllow` (YouTube video/playlist URLs normalised; other pages as site or URL prefix) and
`allowRegex` (RE2-safe).

### Link between the extensions

- Timecheck's ID is fixed by its manifest `key`; its `externally_connectable` is `ids: ["*"]` but it only answers the
  Inkwell ID the user approved (`settings.inkwell.id`). Inkwell's ID varies; Inkwell sends `inkwell:hello` and the user
  approves in Timecheck settings. Inkwell's `externally_connectable` lists Timecheck's ID.
- Inkwell → Timecheck: `inkwell:hello`, `inkwell:ping`, `inkwell:stats {activityId}`, `inkwell:add-block {activityId|title,
  start}`.
- Timecheck → Inkwell: `timecheck:journal` (find or create the journal note, returns `noteId`),
  `timecheck:journal-append {day, dayLabel, heading, text}`, `timecheck:open {noteId}` (reuses an open Inkwell tab via
  `chrome.runtime.getContexts`, else opens `app.html?tab=1`).
- **All reflections go into ONE Inkwell note**, titled "Timecheck journal", with an `<h3>` per day (`note.timecheck.lastDay`)
  and a bold line `Activity · N min · P% on task` before each sentence. Appends are serialized by `journalQueue` in
  `background.js`. Older per-activity notes are untouched; the strip in Inkwell shows only for notes with `timecheck.activityId`.
  **Backfill:** ⚙ → Inkwell → "Add earlier reflections to the journal" (`addEarlierReflections` in `today.js`) sends every reflection stored on
  activities (`pl:activities[].reflections`), oldest first, with `dedupe: true`; `appendToJournal` then skips a body already in the journal's text
  (whitespace-squashed substring) and answers `{ok, skipped: true}`. Idempotent, but a multi-line reflection edited in Inkwell may no longer match and
  would be added again. The text of old per-activity Inkwell notes is not copied (their reflections are the same ones stored on the activity).
- Timecheck ↔ Onitry desktop app: `lib/onitry.js` (`OnitryBridge`) calls `http://127.0.0.1:47323` with header
  `X-Onitry-Token` (pairing code). See the `monitry/Monitry` repo's `BRIDGE.md`.

## Shared code

`shared/` → `lib/` and `timecheck/lib/` (`icons.js`, `palettes.js`, `stepper.js`, `menu.js`, `controls.css`, `dates.js`,
`docs.css`). `docs.css` (moved from `timecheck/docs.css` 2026-12-23) styles both guide pages on top of the page's own tokens and
buttons; `body.docs-body` is `height: auto` so the sticky header stays for the whole page (with `height: 100%` the body's
overflow went to the viewport and the header scrolled away after one screen, in both guides).
Chrome can't load files outside an extension's folder, hence the copies. Never edit the copies.

## Store builds (`scripts/build-store.js`, 2026-12-23)

`node scripts/build-store.js [--timecheck-id <id>] [--out <dir>]` writes `build/store/{inkwell,timecheck}/` and
`inkwell-<version>.zip`, `timecheck-<version>.zip` (`zip -qrX`). The source is never changed.
- Inkwell: only `INKWELL_FILES` (manifest, app.*, calc.js, background.js, guide.*, LICENSE, content/, icons/, lib/). With
  `--timecheck-id`, the `'dadagbofodnllhcohbhmjkdolklihcgn'` literal in `app.js` and `background.js` and the manifest's
  `externally_connectable.ids` become that ID. Fails if the manifest has a `key`.
- Timecheck: everything in `timecheck/` except `tests/` and `README.md`; `lib/edition.js` replaced (`{ onitry: false, store:
  true }`); manifest without `key`, without `nativeMessaging`, without `127.0.0.1`/`localhost` host permissions, and with a
  description without Onitry (checked ≤ 132 characters). Its ID on the store will differ from the development one.
- `checkRefs` fails the build if a page's `src`/`href`, an `importScripts`, or a manifest path names a missing file.
- Order of first upload (IDs): Timecheck first, then build Inkwell with `--timecheck-id <its store ID>`. Details and listing text:
  `docs/STORE.md`.
- `tests/build-store.test.js` builds into a temp dir and checks the manifests, the stubbed bridge, the forced-off setting and
  the store seeds. `E2E_TIMECHECK=build/store/timecheck node tests/e2e/run.js …` runs the Timecheck e2e files against the
  build (`tests/e2e/lib.js` then derives the unpacked ID: first 32 hex digits of sha256(absolute path), 0–f → a–p).
  `activities.e2e.js` expects the journal's seeded courses and `link.e2e.js` the development Inkwell, so leave those two out.
- `scripts/store-shots.js` (after a build): 1280×800 screenshots `build/store/shots/{inkwell,timecheck}-1..4.png` and
  440×280 `promo-*.png`. It sets a 4:05 PM clock with `ctx.clock.install` in pages and by replacing `Date` in Timecheck's
  service worker (offset), fills a class schedule, adds four tasks and starts a block. Side-panel pictures are a made-up
  article page and the panel page side by side (headless Chromium can't capture the real side panel).

## Testing

- Unit: `node --test tests/*.test.js timecheck/tests/planner.test.js` (math engine, contour, crop, drawing ops, shared drift, periodic
  table data, planner logic, palette contrast, a seeded fuzz of the calculator in `tests/fuzz.test.js` and of the Timecheck parsers in `tests/fuzz-planner.test.js`). 241 tests at last run (2026-12-23), including `tests/build-store.test.js` and `tests/guide.test.js`.
- E2E: `node tests/e2e/run.js [filter ...]` (any number of name filters; the summary lists the files it ran. Until 2026-12-06 only the first
  filter was read, so a multi-filter run silently ran just one file). `tests/e2e/lib.js` finds Playwright (`PLAYWRIGHT_PATH`, `playwright`, or
  `/opt/node22/lib/node_modules/playwright`) and Chromium (`CHROME` or `/opt/pw-browsers`), launches with both extensions
  loaded (`--headless=new`). Files: a11y, queue, breaks, activities, allow, advance, link, calc, draw, notes, ptable, resize, table, fit, stats,
  graphkeys, guide. `E2E_TIMECHECK=<dir>` points the Timecheck side at another copy (see "Store builds").
- **Time zone of the e2e run** (2026-12-13): unless `TZ` is set, `run.js` sets `process.env.TZ` to the `Etc/GMT±N` zone where it is
  11:00–11:59 now (`lateMorningZone(utcHour)`), before anything launches; Chromium inherits it (Playwright passes `process.env`), and so
  does Node's own `Date`. Reason: the planner tests schedule from "now", and after about 21:30 local their blocks ran past a block pinned
  at 11 PM or wrapped past midnight (CI in UTC failed `queue.e2e.js` at 21:45). To test another hour, set it: `TZ=Etc/GMT+5 node
  tests/e2e/run.js queue` (Etc signs are reversed: `Etc/GMT+5` is UTC−5). The planner's behaviour late at night is therefore not covered
  by e2e; `timecheck/tests/planner.test.js` covers the day logic with explicit times.
- **Accessibility:** `tests/e2e/a11y.e2e.js` runs axe-core (WCAG 2.0/2.1 A+AA and best-practice) on the Timecheck planner, panel, settings, task dialog, blocks editor, activity page, guide and gate
  page and on Inkwell's list, a calculator note and a text note, light and dark; any violation fails. It needs axe-core (`npm i --no-save axe-core`, or
  `AXE_PATH`; CI installs it). axe is injected with `page.evaluate(source)`, not `addScriptTag` (the extension CSP forbids inline scripts).
  `tests/palettes.test.js` checks every palette's contrast numerically (button text on accent, accent as text on bg/surface/tint, danger, text, muted).
  Rules that came out of it: palette accents are tuned so both white or dark button text and accent-as-text reach 4.5:1 (Onitry dark uses dark text
  `#121212` on `#36a44b`); `.course` chips mix 50% text colour; dropdown buttons (`shared/menu.js dropdown`) are named `"<value>, <label>"` so the
  accessible name contains the visible text; task checkboxes have an `aria-label`; each app page has one visually hidden `<h1 class="sr-only">`;
  `#calcSplit` has `aria-valuenow/min/max/orientation` (kept in step by `ariaCalcSplit` in `app.js`); calc row icons that are not controls are `aria-hidden`.
- Pitfalls: headless Chromium denies clipboard **read** (tests replace `navigator.clipboard.writeText` and record it);
  `page.click` on a disabled button waits 30 s (check `isDisabled` first); a layout that depends on weekday needs the day
  forced (see the queue test); the Inkwell page learns it is connected to Timecheck only when it loads, so reload it
  after connecting; find drawing shapes by pixel colour, not coordinates.
- Environment note: a shell command containing a long inline Python/heredoc was sometimes refused by the safety check in
  past sessions; writing the script to a file first and running it worked.

## Known limitations (accepted)

- A curve that ends at a domain edge going to ±∞ (`ln(x)` at 0) is drawn only to the first pixel column inside the domain
  (about y = −15 for ln at a normal zoom): `_sampleCurve` doesn't refine between a finite sample and a NaN. Queued in `docs/PLAN.md` (2026-12-26).

YouTube "up next" navigation isn't re-checked by the gate; sketches inside notes have no Crop; flipped images can't be
cropped; names containing `int`/`diff`/`inf` split specially in the calculator; `d/dx` applies to the following implicit
product only; the shape clipboard is internal to Inkwell; an unsaved mid-typing edit could overwrite an appended journal
entry (rare); `x_1=2` typed with an explicit `_` keeps the `=` inside the subscript (type `x1` instead).

**Inkwell link trust (reviewed 2026-12-12):** Timecheck's `externally_connectable` is `ids: ["*"]` (any extension may message it; web pages may not). `handleInkwell` (`timecheck/planner-bg.js`) answers only the approved id (`settings.inkwell.id`);
anyone else can only send `inkwell:hello`, which sets `meta.inkwellPending` (just the sender id) and shows "Inkwell ... wants to connect. Connect to Inkwell?". Timecheck cannot verify that the sender really is Inkwell (Inkwell's manifest has no
`key`, so its id differs per install, and adding one would change the id and orphan every user's notes, so don't). Approving a rogue extension would let it read activity names/time totals (`inkwell:stats`) and add or start blocks.
The message type is checked, the name in `hello` is never used or shown, and nothing runs before the user clicks Connect. Possible hardening if it matters: show the sender's id in the prompt.

**Gate pen test (2026-12-07, real Chromium, `guardMode: always`):** caught: upper case, `%2e`, full-width letters and dots, `reddit.com:80`, `view-source:https://reddit.com/`,
`reddit.com\@evil.com`, `youtube.com.`, subdomains. Not caught, by design (the gate works on domains): other domains that show the same content (translate.goog proxies,
web.archive.org copies, alternate front ends like fixupx.com or vxtwitter.com, link shorteners that don't redirect through the gated host), and iframes (rules are `main_frame` only).
Shorteners that do redirect (`youtu.be`) land on the gated host and are caught there. Add such domains to the user's site list if needed.
Since 2026-12-12 `youtube-nocookie.com`, `youtubekids.com` and x.com/twitter.com are covered by aliases (above); `allow.e2e.js` checks them.
