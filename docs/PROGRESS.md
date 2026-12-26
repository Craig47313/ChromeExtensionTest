# Progress log (newest first)

Rule: see `CLAUDE.md`. Add an entry for every change. Don't edit old entries except to add a correction note beneath.
Each entry: what, why, files, how verified, not verified, known issues, what's left.

---

## 2026-12-26: store screenshots retaken for 1.89.0; website pages made from them (no code change here)

- `node scripts/build-store.js` then `node scripts/store-shots.js` re-made `build/store/shots/*.png` (git-ignored) with
  Inkwell 1.89.0's graph controls (only the wrench and ?). Upload these, not older ones. The same 8 shots, converted to WebP,
  are on the new Inkwell and Timecheck pages of the Onitry website (Monitry repo, `website/public/shots/`, commit 6b9a735).
  Those pages describe both extensions from this repo's `guide.html`, `timecheck/README.md`, `timecheck/docs.html` and
  `timecheck/lib/planner.js`; if you change a behaviour they mention, the Monitry repo's `docs/WEBSITE_BRIEF.md` lists the
  facts to update.
- The pages' "download the ZIP" link is `https://github.com/Craig47313/ChromeExtensionTest/archive/refs/heads/main.zip`.
  On 2026-12-26 `main` still held an old page (`40a4b32 Update disp.html`), so this branch must be merged to `main`
  before the site is deployed.
- Known flake: once, the first `store-shots.js` run after a build failed at `store-shots.js:118` (the `evaluate` that
  shifts `Date` in Timecheck's service worker), with the error thrown inside the evaluated function; the message was cut
  off. Rerunning worked. It did not come back in 2 more runs (build, run, run: both exit 0). If it happens, run it again;
  if it keeps happening, print the full error before guessing at a fix.
- Verified: both runs above exit 0 and write all 10 files. Unit tests not re-run: no file in this repo changed except docs.

## 2026-12-26: graph buttons trimmed, Fit to data beside the table (Inkwell 1.89.0); user requests logged

- What (user request with an annotated screenshot): the graph's + and − zoom buttons and its home button are gone from
  `.graph-ctl` in `calc.js` `_buildControls`. Only the wrench and ? are left. "Default view" stays as a chip in the
  settings panel (now with the title "Also: double-click the graph"). Fit to data (the `maximize` icon) moved from the
  graph controls to a button under each table's + column button (`button.tbl-fit` in `.tbl-side`, `_renderTable`;
  CSS in `app.css`). `.ctl-gap` CSS removed. README fitting line updated. Version 1.89.0.
- Logged in `docs/PLAN.md` for after launch, at the user's request:
  - **Cmd/Ctrl+Z undo and redo in the calculator.** This is the top priority. It doesn't exist today: only the toast
    Undo after a row is deleted or the sheet is cleared.
  - **Moving rows** (drag by the tab, Alt+↑/↓).
  - **An "Advanced" panel** for Tones and other less-used settings.
  - **Two bugs:**
    - `ln(x)` stops at about y = −15 near 0 (`_sampleCurve` never refines between a finite sample and a NaN).
    - `x_1 ~ m y_1 + b` is drawn as y = m·x + b (`getFit` `curve` always puts the model's list on the x-axis). The user
      had typed that by mistake, and the numbers it showed were right.
- The user asked how Tones work: ⚙ wrench → "Tones while tracing with the keyboard". Or Tab to the graph and press T.
  Then ← → trace with a tone per step (pitch follows y), and H plays the chosen curve left to right.
- Verified:
  - `node --test tests/*.test.js timecheck/tests/planner.test.js`: 241 pass.
  - e2e with only the buttons removed: `a11y calc fit graphkeys ptable stats table`, all 7 pass.
  - After the move to the table: `fit table a11y` (+ptable), 4 pass. `fit.e2e.js` now checks the graph has only
    settings and help, and clicks `.calc-table .tbl-fit`.
  - I looked at a screenshot of the table with both buttons.
- Not verified: a real trackpad pinch (only the wheel is covered by tests); Chrome on a Mac.

## 2026-12-23: store builds, Timecheck without Onitry, Inkwell guide, store listings (Inkwell 1.88.0, Timecheck 0.9.0)

- Why: the user wants Inkwell and Timecheck on the Chrome Web Store before Christmas, Timecheck without the Onitry link
  (not yet tested by them), the calculator frozen ("good enough"; no more TI-84 parity work), the docs to cover the core
  and new features, and a launch checklist and marketing plan.
- What:
  - `timecheck/lib/edition.js` + `TC_ONITRY` checks in `lib/onitry.js` (stub), `lib/planner.js` (forced off, store
    seeds), `today.html/js`, `guard.html`, `docs.html/js`, `base.css` (`data-onitry` / `data-no-onitry`). See
    ARCHITECTURE "Timecheck" and DECISIONS.
  - `scripts/build-store.js` (zips into `build/store/`, now git-ignored), `scripts/store-shots.js` (screenshots and promo
    tiles), `docs/STORE.md` (listing text, single purpose, permission justifications, upload order), `PRIVACY.md`.
  - Inkwell `guide.html` / `guide.js`: a user guide in the extension (21 sections: notes, drawing, pages, 11 calculator
    sections with "Open in a calculator" buttons, Timecheck, backups and privacy, shortcuts, questions). ⋯ → Guide and the
    calculator's ? panel open it. `timecheck/docs.css` moved to `shared/docs.css` (both guides use it).
  - Fixes found on the way: store seeds had no titles (a `?:` bound tighter than `.map`; caught by the a11y e2e against the
    build); both guides' sticky header scrolled away after one screen (`body.docs-body` now `height: auto`);
    `parseSchedule` read `1:00-2:20` after a 12:20 class as 1 AM (now p.m., `laterHalf`); the Timecheck guide still said
    "managed edition" in one place.
  - Tests: `tests/build-store.test.js` (3), `tests/guide.test.js` (12), a 12-hour schedule test in
    `timecheck/tests/planner.test.js`, `tests/e2e/guide.e2e.js`, the Inkwell guide in `a11y.e2e.js`, `E2E_TIMECHECK` in
    `tests/e2e/lib.js`.
- Verified:
  - `node --test tests/*.test.js timecheck/tests/planner.test.js`: 241 pass.
  - Full e2e on the source before the guide and schedule changes: 16 files, all passed. After them: `a11y`, `guide`,
    `queue`, `activities`, `link`, `notes` all pass.
  - Against the store build (`E2E_TIMECHECK=build/store/timecheck`): `a11y`, `advance`, `allow`, `breaks`, `queue` pass.
    A smoke script loaded both store builds together (Inkwell built with the Timecheck build's ID): no page errors, no
    visible "Onitry" text in the planner, settings or guide, Inkwell's hello reaches Timecheck, a focus block gates
    youtube.com, the calculator works.
  - Screenshots looked at by eye (all 8 and a promo tile).
- Not verified: an actual Chrome Web Store upload and review (needs the user's developer account); real Chrome (only
  Playwright's Chromium); the `--timecheck-id` Inkwell talking to a store-installed Timecheck (only the unpacked build's
  ID); the side-panel screenshots are composites.
- Left: the user registers the developer account and uploads (order in `docs/STORE.md`); the privacy policy needs a public
  URL (`PRIVACY.md` on GitHub after merge to `main`, or the site); launch checklist and marketing plan (next).

## 2026-12-21: integrals to ∞ redone: slow and oscillating tails, curves far from 0, divergence said (Inkwell 1.87.0)

- What: `int(f, x, a, inf)`, `int(f, x, -inf, b)` and `int(f, x, -inf, inf)` use a new path (`toInfinity`): the
  exp-sinh rule centred where |f(x)|·(x − a) is largest; if that fails and the tail changes sign, the pieces between
  its zeros summed with Wynn's ε; else a message saying why it doesn't settle. Finite integrals are unchanged.
- Why: found while testing 1.86's cancellation fix. Before: `int(1/x^1.5, x, 1, inf)` (= 2, a textbook p-integral)
  showed "undefined"; `int(sin(x)/x, x, 0, inf)`, `int(cos(x)/sqrt(x), x, 0, inf)`, `int(sin(x^2), x, 0, inf)` too;
  `int(cos(x)/(1 + x^2), x, 0, inf)` was 0.5778587 (true 0.5778637) with no warning; `int(normalpdf(x, 200, 10), x,
  -inf, inf)` was 3 × 10⁻¹⁶; divergent ones (`int(1/x, x, 1, inf)`) "undefined" or ∞.
- Files: `lib/mathlib.js` (`integrate`'s infinite branches; new `NO_TAIL`, `NO_LEVELS`, `GROWS`, `fail`, `toInfinity`,
  `ES_TMAX`, `ES_LEVELS`, `expSinh`, `OSC_ZEROS`, `oscillating` after `integrate`; the end shortcut in `riemann`'s `extreme`), `manifest.json` 1.87.0,
  `tests/mathlib.test.js` (new test "integrals to ∞ …"), `tests/e2e/calc.e2e.js` (new test), docs (ARCHITECTURE
  "Infinite ends", DECISIONS, PLAN, README).
- Verified:
  - Unit tests: 225 pass (`node --test tests/*.test.js timecheck/tests/planner.test.js`).
  - Against known values (`$S/inf/run.js` with `battery.js`, `battery2.js`, `battery3.js`, the integration code cut
    out of `lib/mathlib.js`; scratch only): 53 of 57 convergent integrals right to ≤ 1e-8 (sin x/x to 1e-15, cos x/(1 +
    x²) to 1e-16, x^−1.5 and x^−1.1 to 1e-15, 16 of 16 offset normal curves), all 8 divergent ones refused. The old code
    on the same set: 34 of 57, divergent ones NaN or ∞. The 4 misses: (sin x/x)² over ℝ and 1/(x ln²x) from e say they
    don't settle; normalpdf(x, 500, 1) and e^(−(x − 500)²) from 0 come out ~0 (the old code gave 0 too).
  - Speed (Node, 800 samples of a curve): `y = int(e^(-t^2), t, -inf, x)` 82 ms (18 ms before),
    `y = int(normalpdf(t), t, x, inf)` 113 ms, `y = int(sin(x t)/t, t, 0, inf)` 875 ms (NaN before),
    `y = int(cos(t)/(1+(x t)^2), t, 0, inf)` 2.0 s.
  - The new e2e test alone ("integrals to ∞ that used to be undefined or wrong …"): passes in 2.9 s. Its first run
    failed on the test itself: row 5 (a curve) has no `.row-msg` element at all, so `$eval` threw; now `$$eval`.
  - Fuzz (`$S/fuzz/fuzzc186.js 4000`, seeds 122–124, 125 with ODE=1, 126 with ODE=2, against a copy of
    `lib/mathlib.js` that exposes internal errors): 0 internal errors, 0 LaTeX round-trip failures, 1 slow row
    (`lowersum(-1, pi, x, 3000)` in an equation, 9.8 s with five fuzzers sharing the CPU; fixed, see "Also" below).
  - Editor round trip: not run (1.87 adds no syntax).
  - Full e2e run: 16 of 16 files, 111 tests, all passed.
- Not verified: how the slower curves (0.9–2 s a redraw for oscillating ones) feel while panning in the browser.
- Also (found by the fuzz run above): upper and lower sums skip the golden-section search when the best sample of a part is
  an end and a probe 1e-7 of a sample gap inside is no better (`extreme` in `riemann`). A monotone part now costs 10
  heights, not 45. Same values to the last bit on 204 sums (17 functions × 6 ranges × upper/lower, old against new,
  `$S/extcmp.js`), 3.7× faster over the set; the fuzz's slowest row (`lowersum(-1, pi, x, 3000)` inside an equation)
  went from 3.9 s to 1.0 s; the 1.86 e2e sums test still passes (3.7 s).
- Known issues: a bump narrower than about 2% of its distance from a is missed (documented in ARCHITECTURE).
- Left: a Levin-type transform for tails that oscillate without changing sign ((sin x/x)²); a finer centring probe for
  narrow far bumps; drawing an oscillating integral as a curve (0.9–2 s) in a worker.

## 2026-12-21: y′(X) and y″(X) under a solution; upper and lower sums; integrals that cancel are 0 (Inkwell 1.86.0)

- What: under a solution (`dy/dx = …` or `y'' = …` with its start rows), `y'(2)` is the solution's slope at 2 and
  `y''(2)` its second derivative; `y'(x)` draws the slope as a curve, `y'([0, 1])` lists it, `d/dx y'(x)` works.
  `uppersum(f, a, b, n)` and `lowersum(…)` (GeoGebra's `UpperSum`, `LowerSum`) take each part's largest or smallest
  height, drawn as rectangles with a dot where the height was found; keyboard reading says "the largest there". An
  integral or a Riemann sum whose parts cancel is 0 instead of ±2.2 × 10⁻¹⁶ (`int(sin(x), x, 0, 2pi)`).
- Why: PLAN "Upper and lower sums, and y′(X)" (queued with 1.85); the 10⁻¹⁶ was found while writing the e2e test
  (`trapsum(x^2 - 2x, 0, 3, 3)` listed "the integral = 2.220446 × 10⁻¹⁶").
- Files: `lib/mathlib.js` (`compile` `case 'prime'`: the `y` branch; `odeCurve` `.slope`/`.accel`; `secondOrder`
  `.accel`; `RSUM_WORDS` + aliases; `EXT_SAMPLES`, `GOLDEN`, `extreme` in `riemann`, parts' 5th element; `gk15` `abs`,
  `CANCELLED`, `noRounding` in `integrate`; `mag` in `riemann`; `symbolicOf` returns undefined when a prime
  is left unresolved, so `y''(1)` doesn't show "= y″(1)" before its number; help text), `lib/graph.js` (`_kbdEntries`, `_drawRiemann`
  dots), `calc.js` (`OPERATOR_NAMES`), `manifest.json` 1.86.0, tests, docs (ARCHITECTURE "Reading a solution's slope",
  Riemann and integral notes; DECISIONS two entries; PLAN; README).
- Verified:
  - `node --test tests/*.test.js timecheck/tests/planner.test.js`: 224 pass, 0 fail. The new unit test checks y′ and
    y″ of y′ = x − y, y(0) = 1 against 1 − 2e^(−x) and 2e^(−x) (1e-11, 1e-9), of cos x (1e-11), `y'(a) + y(a)`,
    `int(y'(t), t, 0, 1)`, a function named y winning, the three messages; upper/lower sums of x², sin, x² − x (peak
    between samples), sin on [0, 3] (peak inside the part), 1/x, t³, b < a, the parts' 5th element, a graph row, a
    slider, two errors, the LaTeX round trip; and five integrals/sums that cancel to exactly 0, `int(x, x, 0, 1e-10)`
    kept as 5e-21, `int(sin(x) + 1e-9, x, 0, 2pi)` = 2π·1e-9.
  - The new e2e test alone: ok (3.6 s). First run failed twice, both fixed: "= y″(1) = −0.5403…" echoed the input
    (→ the `symbolicOf` change), and probes at x = 1.5, y = −0.5 sat on grid lines (→ probes at 1.3, 2.6, −0.6).
  - Real-editor round trip (`roundtrip.js`): every help example plus `uppersum(x^2 - 2x, 0, 3, 3)`,
    `lowersum(t^3, t, -1, 1, 2)`, `UpperSum(1/x, 1, 2, 3)`, `y'(1)`, `y''(2)`, `y'([0, 1])`, `d/dx y'(x)`,
    `int(sin(x), x, 0, 2pi)`: 108 rows, 0 differ.
  - Fuzz (`fuzzc186.js`: the 1.83 fuzzer plus uppersum/lowersum, `y'(…)`, `y''(…)`, `d/dx y'(x)`, integrals that
    cancel; env ODE=1 adds `dy/dx = x - y`, `y(0) = b` above every row, ODE=2 `y'' = -y`, `y(0) = 1`, `y'(0) = a`):
    seeds 117 (none), 118 and 121 (ODE=1), 119 and 120 (ODE=2), 4000 rows each: 0 internal errors, 0 round-trip
    failures, 0 slow rows.
  - By hand (node): uppersum(sin(x), 0, 10, 40000) in 421 ms; 100,000 parts say "too many steps".
  - Full e2e run: 16 of 16 files, 110 tests, all passed.
- Not verified: a spike narrower than Δx/8 between samples can be missed by upper/lower sums (by design, documented);
  `int(sin(x)/x, x, 0, inf)` is still NaN (pre-existing: the transform reaches t = 1 exactly; queued below).
- Left: the Dirichlet-type improper integral NaN should say "doesn't settle"; phase planes; complex matrices.

## 2026-12-21: second-order equations y″ = f(x, y, y′) (Inkwell 1.85.0)

- What: `y'' = f(x, y, y')` (also `y″`, `d^2y/dx^2`, and y′ written `dy/dx` on the right) with `y(a) = b` and
  `y'(a) = c` in rows under it draws the solution through (a, b) with slope c: `y'' = -y`, `y(0) = 1`, `y'(0) = 0` is
  cos x; `y'' = -0.5y' - 4y` a damped spring. The curve hangs on the `y(a) = b` row, so its start dot, dragging it with
  sliders (1.81.0), `y(2)` readouts and points of interest work as for a first-order solution.
- Why: PLAN item 5b ("second order y″"); springs and pendulums are the standard second-order examples in physics and
  differential-equations classes, and the 1.80 solver only did first order.
- Files: `lib/mathlib.js` (`FIELD2_RE`, `YP`, `primeSide`, `ivp1Row` after `FIELD_RE`; `parseRow` → `field2` / `ivp1`;
  `odeSystem` after `odeCurve`; `XYP`, `fieldAbove`, `startAt`, `secondOrder` before `parsed.map`; cases `field2`,
  `ivp1` and the `ivp` case reworked; `eulerSteps` refuses a second-order curve; `typesetPlain`, `toLatex`, `varML`,
  `latexVar` for y″ and y′; help example `y'' = -y`), `manifest.json` 1.85.0, `tests/mathlib.test.js` (new test
  "second-order equations: …"), `tests/e2e/calc.e2e.js` (two new tests), docs (ARCHITECTURE "Second-order equations",
  DECISIONS, PLAN, README).
- Verified:
  - `node --test tests/*.test.js timecheck/tests/planner.test.js`: 223 pass, 0 fail. The new unit test checks cos x and
    −sin x (`curve.slope`) to 1e-10 at x = 0.5, 1, π, −2, 10; the damped spring against its exact y(2) (within 4e-13
    when run by hand); `y″`, `d^2y/(dx^2)`, `dy/dx` on the right and the start rows in either order; `y'' = xy'`
    against ∫₀¹ e^(t²/2) dt; a slider in `y'(0) = a`; six error messages; a first-order field below a second-order one;
    the LaTeX round trip and typesetting.
  - By hand (node): y″ = −y through (0, 1, 0) is within 3e-12 of cos x at x = 0.5, 1, π, −2, 10, 30.
  - The two new e2e tests alone: ok. "a second-order equation y″ = −y typed in the editor …" types `y''=-y` in the
    editor (it reads back `y''=-y`), checks there are no errors, y(π) shows −1, one graphable row, the curve's colour at
    x = 1, 2.5, −2 (probes at multiples of π/2 hit the grey points-of-interest dots: the first version of the test
    probed x = 1.5 and failed there), then replaces `y'(0) = 0` and checks the message. "the start of a second-order
    solution drags …" drags (0, 1) to (1, 2): a = 1, b = 2 and `y(a + 1)` = 2cos 1 to 1e-8.
  - Fuzz of the 1.84 + 1.85 code (`fuzzc183.js`, seeds 111 to 116, 4000 rows each): 0 internal errors, 0 round-trip
    failures, 0 slow rows. (The fuzzer doesn't write y″ rows; the unit test covers their round trip.)
  - Real-editor round trip (`roundtrip.js`: stored text → toLatex → MathQuill → latex() → fromLatex, evaluated both
    ways): every help example plus `y'' = -y`, `y'' = -0.5y' - 4y`, `y'(0) = 0`, `d^2y/(dx^2) = -y`, `y'' = sin(y')`,
    `y″ = -y`: 106 rows, 0 differ.
  - Full e2e run: 16 of 16 files, 109 tests, all passed.
- Not verified: a solution that blows up (y″ = y², say) was not looked at on screen; the 1e15 cut-off is the same code
  path as first order.
- Known issues: `y'(X)` doesn't read a solution's slope yet (the curve has `.slope`); no picture of the phase plane
  (y against y′); `euler` works with first order only and says so.
- Left: y′(X) readouts; systems dx/dt, dy/dt (phase planes).

## 2026-12-21: drag the dot of z = a + b i (Inkwell 1.84.0)

- What: when a and b are sliders, the dot that `z = a + b i` puts on the graph (1.73.0) can be dragged: the sliders
  follow (a with x, b with y), snapped like a point's (1.46.0). The dot stays on the graph when it lands on the real
  axis (z = a is real there), so it can be dragged off again. Rows written another way work too (`a + i b`, `b i + a`,
  `a - b i`), and Enter + arrows move it from the keyboard (1.48.0), a step of the slider at a time.
- Why: PLAN "Next round" item 2, left over from 1.83.0; the dots were fixed. Dragging z around the complex plane with
  its r and θ chips updating is how the polar form is taught.
- Files: `lib/mathlib.js` (`rectangular(ast)` before `prettyExact`; value and def rows get `rect: true` when their value
  is real, `i` isn't defined and the row is written a + b i), `calc.js` (`complexPoint` counts `rect`; `oneComplex`;
  `dotOf`, `dragParts` and `update()`'s drag targets take one complex value), `manifest.json` 1.84.0,
  `tests/mathlib.test.js` (new test "a + b i written out is flagged `rect` …"), `tests/e2e/calc.e2e.js` (new test "a
  complex dot drags when z = a + b i uses sliders …"), docs (ARCHITECTURE "Dragging one", DECISIONS, PLAN, README).
- Verified:
  - `node --test tests/*.test.js timecheck/tests/planner.test.js`: 222 pass, 0 fail. The new unit test checks `rect` on
    `a + b i`, `a - b i`, `a + i b`, `(a + b i)`, `b i + a`, `a - b*i`, `3 + 0i`, and its absence on `e^(i pi)`,
    `abs(3 + 4i)`, `(a + b i)^2`, `i^2`, `real(a + b i)`, `a + b`, on a sheet that defines `i`, and on a complex value.
  - The new e2e test alone: ok, 4.2 s. It drags the dot of `z = a + b i` from (3, 1) to (2, −1) (a = 2, b = −1, "= 2 −
    i"), onto the real axis at (1, 0) (b = 0, "= 1", the cursor still "grab" there), off again to (−2, 2), checks that
    `w = 2 + i` (no sliders) can't be grabbed and is unchanged, then picks the dot up from the keyboard (↓ until "…
    Enter picks it up", Enter, →, Enter: "Put down at (−1.8, 2)", a = −1.8, the slider's step 0.2).
  - Full e2e run: 16 of 16 files, 107 tests, all passed.
- Not verified: dragging a complex dot by touch (the pointer code is shared with point rows, which have touch tests).
- Known issues: a complex list's dots still can't be dragged. Not tried in a browser: rows like `2a + b i` (solved for
  a, as `(2a + 1, b)` is since 1.50.0) and `z = a(1 + i)` (both coordinates need a, so by `_pointDragTargets` x moves a
  and y rides along).
- Left: complex matrices; phase planes.

## 2026-12-21: polar form under a complex result, and `cis(θ)`; two editor round-trip fixes (Inkwell 1.83.0)

- What: a row whose value is one complex number lists r and θ under it, like the stats chips: `1 + i` shows
  "r = √2 ≈ 1.4142136" and "θ = π/4 ≈ 0.78539816"; `3 + 4i` shows "r = 5", "θ = 0.92729522"; with the sheet in degrees
  θ reads "45°" or "53.130102°". `cis(θ)` = cos θ + i sin θ (θ in the angle unit), so `2 cis(pi/3)` is 1 + √3 i.
- Why: precalculus converts between a + bi and r cis θ both ways; the dots on the graph showed where z is but not its
  modulus and argument. Queued as PLAN "Next round" item 2.
- Files: `lib/mathlib.js` (`prettyExact`, `polarItems` before `exactParts`; value and def rows use them when
  `isComplex(value)`; `BUILTINS.cis` placeholder; `CX_FUNCS.cis`; compile's call case throws `NeedComplex` for `cis`;
  help example `2 cis(pi/3)`; `toLatex` `expCall`, `fromLatex` `exprEnd` stops at ` for `), `calc.js` (`cis` in
  `OPERATOR_NAMES`; a complex value's exact form shows beside its chips), `manifest.json` 1.83.0, `tests/mathlib.test.js`
  (new test "polar form: …"), `tests/e2e/calc.e2e.js` (new test "a complex result lists its polar form … (1.83.0)"),
  docs (ARCHITECTURE "Polar form of complex values", DECISIONS, PLAN, README).
- Verified:
  - `node --test tests/*.test.js timecheck/tests/planner.test.js`: 220 pass, 0 fail (221 with the fuzz fixes below).
  - The new e2e test alone (`one.js calc.e2e.js "(1.83.0)"`): ok, 2.7 s. It checks the chips of three rows and that
    `cis` renders as an operator name (`.mq-operator-name`) in the editor.
  - Editor round trip of all 99 help examples plus `2 cis(pi/3)`, `z = 3 cis(45)`, `abs(cis(x))`, `cis(pi)^2`, `1+i`:
    104 rows, 0 differ.
  - Fuzz (`fuzzc182.js` with `cis` added to the one-argument function names, 4000 rows a seed, seeds 97 to 110): 0
    internal errors, 0 slow rows. The first pass found 3 LaTeX round-trip failures, all older than 1.83 (seeds 102 and
    103): `exp(a)!` → `e^{a}!` → e^(a!) (now `\left(e^{a}\right)!`), and `seq(sum(i, n, 1, 3), k, 0, -1)` →
    `[sum(i for k, n, 1, 3)=[0...-1]]` (`exprEnd` now ends a summand at ` for `). After the fixes: 0 round-trip failures on
    all 14 seeds. A new unit test "found by fuzzing: exp(a)! and a Σ inside [… for k = L] … (1.83.0)" keeps them (221
    tests in total).
  - Editor round trip again with `exp(2)!`, `[sum(n, n, 1, k) for k = [1...3]]`, `[prod(n, n, 1, k) + 1 for k = [1...4]]`
    added: 107 rows, 0 differ.
  - The first full e2e run failed "complex numbers: … (1.72.0)": `calc.js` `_renderExtra` showed a value's exact form
    only when it had no `report`, so the new polar chips hid `1/2 + sqrt(3)/2i`. Fixed (`!res.report ||
    InkMath.isComplex(res.value)`), and the 1.83.0 e2e test now also checks that `2 cis(π/3)` shows `1 + sqrt(3)i`. The
    1.72, 1.73, 1.74 and 1.83 complex tests pass alone after the fix.
  - Full e2e rerun after the fix: 16 of 16 files, 106 tests, all passed.
- Gotchas found on the way:
  - `abs(3 cis(2))` is 2.9999999999999996 (cos² + sin² rounding), so the unit test uses `near`.
  - The LaTeX round trip of `2 cis(pi/3)` reads back as `2cis((pi)/3)` (the editor brackets a fraction's top); same
    value, asserted as such.
  - `e^(i pi)` comes out real (−1, the imaginary part below the snap), so it gets no polar chips; a list `[1, i]` gets
    none either (chips are for one number).
- Not verified: how the chips read with a screen reader beyond what the existing report-chip tests cover.
- Known issues: `cis` is now a reserved name; a sheet that typed `cis` meaning c·i·s (three variables) changes meaning.
- Left: drag a complex dot to change a + bi when a and b are sliders (1.84.0, next).

## 2026-12-21: Riemann sums; integrals that don't settle say so; decimal log bases (Inkwell 1.82.0)

- What: `leftsum(f, a, b, n)`, `rightsum`, `midsum`, `trapsum` (and `(f, v, a, b, n)`; GeoGebra's `LeftSum`,
  `TrapezoidalSum`, `MidpointSum` … as aliases). The row shows the sum, `Δx` and "the integral" (minor) to compare, and
  draws the rectangles or trapezoids (n ≤ 2000) under the curves, with a dot where each height is taken; keyboard stops
  per part. Why: AP Calculus AB asks for these by hand with a table or a graph; next to 1.80/1.81's slope fields and Euler.
- Found and fixed while adding "the integral": `integrate` returned its unsettled total for divergent integrals.
  Audit of 30 integrals (`$S/intaudit.js`, `$S/intaudit2.js` in the session scratchpad; totals every 50 splits):
  ∫ 1/x, 1/x², x^−0.99 from 0 to 1 and tan, sec² from 0 to 2 all ended with parts ≤ 2.2e-16 wide (1/x at 0 went to
  1e-106) and showed 285.68, 7.2e123, 94.26, 7.67, 1.26e17; now "This integral doesn’t settle: the function grows without
  bound in it, so it may not converge". Unchanged: 1/√x (2), ln x (−1), x^−0.9 (10), e^(−x²) over ℝ, 1/(1 + x²) over ℝ,
  sin(1/x) (0.50405, ~1e-5 off as before, narrowest part 4.8e-7), sin² over [0, 1000] (right to 8 digits), sign/floor
  jumps, ∫ 1/(x − 1) from 0 to 2 (still ∞: a Kronrod node lands on the pole).
- Found by fuzzing (seed 94): `log(|2.5|, 0.5x)` came back from the editor as `log(x, 0.5)(|2.5|)`: `logSubscripts`
  matched `log_(\w+)(`, and `.` isn't `\w`; now `[\w.]+`.
- Files: `lib/mathlib.js` (`RSUM_WORDS`, aliases, `rsum` parse/walk/subst/derive/expand `c`/simp/compile/compileC
  name/toML/toLatex, `riemann`, `RSUM_DRAW`, `rsumRow`, `integrate`'s not-settled throw, `logSubscripts`, help example),
  `lib/graph.js` (`_drawRiemann`, hit test, `_dataPoints`, `_kbdEntries`, `KBD_WORDS.riemann`), `calc.js` (`graphable`
  with `bars`, the `riemann` item, bars icon, `OPERATOR_NAMES`), `manifest.json` 1.82.0, tests, README, docs.
- Verified:
  - Unit: 219 pass (new: "Riemann sums: …" — the four AP values for x² on [0, 2] with n = 4 (1.75, 3.75, 2.625, 2.75),
    aliases, a named variable, n = 100,000, b < a, report items, parts, a definition, no parts past 2000 or inside an
    expression, a curve when a bound is x, d/dx error, errors, LaTeX round trip; "an integral that doesn’t settle …";
    two log-base round-trip asserts in the 1.79.0 fuzz test).
  - e2e alone: "a Riemann sum lists Δx and the integral and draws its rectangles, under the curve and below the axis
    (1.82.0)" passes (3.1 s): tint inside the 4th rectangle, none above the 3rd, trapezoids below the axis, hidden by its icon.
  - Editor round trip (`$S/roundtrip.js`, real MathQuill): 98 help examples + 6 new forms, 0 differ.
  - Fuzz (`fuzzc182.js`, adds the four sums with odd n and bounds, named variables, and divergent integrals): seeds 94,
    95 on the first build: 0 internal, 0 slow, 1 round trip (the log base above, fixed); seed 96 on the fixed build:
    0 internal, 0 round trip, 0 slow.
  - Screenshot checked (`$S/rshots/riemann-light.png`): left rectangles under x², trapezoids under sin x + 2, midpoint
    rectangles of −x/2 left of the axis, dots at the sample points.
  - Full e2e run: 16 of 16 files, 105 tests, all passed.
- Not verified: a screen reader on the per-part stops; 2,000 thin parts on a slow laptop.
- Known issues: n from a plain slider is continuous, so dragging it passes through non-whole n (an error until it lands
  on a whole number); the README says to give it step 1. Upper and lower sums are not done.

## 2026-12-20: Euler's method; drag the start of a solution (Inkwell 1.81.0)

- What: `euler(X, n)` under a `y(a) = b` row (Euler's method from (a, b) to x = X in n equal steps): the value, a
  report (h, the steps — first 8 and last 2 when n > 10 — and "the solution’s y(X)" to compare) and, for n ≤ 2000,
  the steps drawn as dots joined by lines (hideable with the row icon). The start dot of a solution is now its own
  point item from `calc.js`, so `y(a) = b` with sliders drags (and moves from the keyboard) like the point `(a, b)`.
  Why: AP Calculus asks for Euler's method by hand; following 1.80.0's slope fields (PLAN 5b).
- Files: `lib/mathlib.js` (`BUILTINS.euler`, `eulerSteps`, `EULER_PATH`, `odeCurve` `.start`, compile intercept,
  euler report in the `expr` case), `calc.js` (`ivpParts`, `dotOf`, `dragParts`, start item, `graphable` with `path`,
  euler series), `lib/graph.js` (start dot no longer drawn there), `manifest.json` 1.81.0, tests, docs, README.
- Verified:
  - Unit: 217 pass (new test "Euler’s method: …": 2.5 in two steps for x + y from (0, 1), report items, n = 100,000
    within 1e-4 of 2e − 2, leftward steps, inside expressions and definitions, errors, LaTeX round trip).
  - e2e alone: "the start of a solution y(a) = b drags …(1.81.0)" and "euler(X, n) under a start lists its steps …
    (1.81.0)" pass (3.9 s and 3.0 s). The euler test first failed: its probe at the step (0.5, 1.5) sat under the
    start's "(0, 1)" tag; it now probes the last step (1, 2.5) and the line at (0.75, 2).
  - Full e2e run: 16 of 16 files, 104 tests, all passed.
  - Also: `euler` added to `OPERATOR_NAMES` in `calc.js` (it showed in italics in the editor, seen in a screenshot).
- Not verified: a screen reader on the start's keyboard stop ("…, start, point"); drag feel on a touch screen.
- Known issues: none new.

## 2026-12-20: slope fields and their solutions; y(2) of a solution; x(y + 1) = 3 fix (Inkwell 1.80.0)

- What: `dy/dx = f(x, y)` / `y' = …` rows are slope fields (segments on a 19–42 px grid of round numbers, under every
  curve); `y(a) = b` under one is the solution through (a, b) (adaptive Dormand–Prince with dense output, tolerance
  1e-12, lazy both ways, ends at blow-ups / undefined slopes / 20,000 steps) drawn as a graph with a dot at its start;
  `y(2)` (or a list) in a later row is the nearest solution's value. Details in ARCHITECTURE "Slope fields and their
  solutions". Why: AP Calculus BC/AB slope fields and initial value problems; it was 5b in PLAN.
- Found on the way: `x(y + 1) = 3` and `y(x + 1) = 3` listed one-variable "solutions" as if x were y (a call named x/y
  wasn't counted as using it); now curves in x and y with no list.
- Files: `lib/mathlib.js` (`FIELD_RE`, `ivpParts`, `ivpRow`, `odeCurve`, `field`/`ivp` cases, `solutionY` in `compile`,
  `usesXY`, typeset/toLatex/fromLatex, help example), `lib/graph.js` (`_drawField`, start dots), `calc.js`
  (`GRAPHABLE`, field icon), `manifest.json` 1.80.0, `tests/mathlib.test.js`, `tests/e2e/calc.e2e.js`, `README.md`.
- Verified:
  - `node --test tests/*.test.js timecheck/tests/planner.test.js`: 216 pass (new test "slope fields: …": parse forms,
    exact solutions of y′ = y, x − y, −x/y, y² (blow-up at 1), sliders, nearest field, y(2), errors, a 400 ms budget for
    a full screen, LaTeX/MathML).
  - Accuracy script (10 fields, 1,460 points each on [−10, 10], vs exact solutions): worst relative error 2e-12 for
    smooth ones, 5e-11 next to a vertical slope, 3e-11 next to a blow-up; 1–13 ms per screen.
  - 18 awkward fields × 4 starts (tan y, 1/(x − y), √y from 0, 1e300·y, random(), 1000 sin(1000x), piecewise, d/dx and
    ∫ inside, i·y, `{x > 0}`): no exceptions, none slower than 52 ms; the `{ }` case gave a solution before the fix in
    `case 'ivp'` (now "The slope field above has an error").
  - Fuzz seed 92 (4,000 rows, `fuzzc178.js`): 0 internal, 0 round trip, 0 slow. Editor round trip (`roundtrip.js` with
    7 field / start rows added): 104 rows, 0 differ.
  - e2e: `calc.e2e.js` "a slope field typed as dy/dx draws segments; …(1.80.0)" passes alone (3.7 s): types `dy/dx`, →,
    `=x-y` and `y(0`, →, `=1` in the editor, checks the curve pixels of x − 1 + 2e^(−x) both sides of 0 and of the
    logistic solution, `y(2)` = 2.054… in the row, the field's pixels vanish when its icon hides it.
  Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 102 tests, all passed.
- Not verified: how it looks to a screen reader (fields have no keyboard stops; the solution curves do, as graphs); a
  slow laptop with several fields and a slider playing (each frame re-solves; measured 1–13 ms per solution here).
- Known issues: a field with a jump (`{y < 0: -1, 1}`) stops its solution where it chatters; a lazily computed
  definition above the solution can't use `y(…)`; no Euler's method yet.

## 2026-12-20: sums and products to ∞; d²/dx²; constant limits worked out once; two round-trip fixes (Inkwell 1.79.0)

- What: `sum(f, n, a, inf)` (and from `-inf`, and −∞…∞; `prod` of positive factors) is worked out instead of "A sum
  needs finite limits": `seriesSum` / `endlessSum` in `lib/mathlib.js` (method in ARCHITECTURE "Sums and products to
  ∞"). Grows without end → ∞ / −∞; terms that don't go to 0 → "This sum doesn’t settle: its terms don’t go to 0"; too slow
  to tell → "This sum settles too slowly to work out (it may not settle at all)"; a bad term names its n. On a curve each
  point is a sum of at most 2^11 terms and an unsettled point is a gap. Exact forms gained multiples of π² and ln 2, so
  Σ 1/n² shows π²/6. New help example `sum(1/n^2, n, 1, inf)`.
- `d^2/dx^2 f` (up to 9): nested `deriv` nodes, the outer one marked `order` so the editor shows one d²/dx² fraction
  (`\frac{d^{2}}{dx^{2}}`); `d^2/dx^3` says to write the same power. Help example `d^2/dx^2 x^3`.
- A `lim` that reads none of the row's names is folded to a constant at compile time (solving
  `y − 1 = lim(lim(7, x, 1), x, 0)` 1,798 → 13 ms; the known slow row from the 1.72 fuzz audit).
- Found by fuzzing (seeds 86–91, 24,000 rows; 0 internal errors, 0 slow), both older than this round:
  `||sum(pi, n, 1, 3)||` came back from the editor as `||sum(pi||, n, 1, 3)` (the 1.78.0 bar-parity guess; now
  `\left|`/`\right|` keep their direction through `fromLatex` as U+E000/U+E001), and `log(round(x, inv(e)), 7b)` as
  `log_7b(…)`, an error (a regex allowed one level of nested brackets; now `logSubscripts` counts them). I first changed
  `toLatex` to avoid `\log_{7b}`, then found the existing test that says any base is a subscript on purpose (1.7x), and
  put it back.
- Changed old tests (behaviour changed on purpose): `sum(n, n, 1, inf)` is ∞, not /finite/ (`sum(n, n, inf, 1)` still
  is); the exact-values test no longer lists `ln(2)` and `pi^2` as having no form (now `ln(3)`, `pi^3`).
- Files: `lib/mathlib.js`, `tests/mathlib.test.js` (+4 tests), `tests/e2e/calc.e2e.js` (+1), `manifest.json` 1.79.0,
  README, docs.
- Verified:
  - Unit: `node --test tests/*.test.js timecheck/tests/planner.test.js`: 215 pass.
  - Series against mpmath 1.4.1 (30 digits): 45 cases (p-series p = 4, 3, 2, 1.5, 1.1, 1.01, 1.001; alternating 1/n,
    1/(2n+1), 1/√n, 1/ln n, n/(n²+1), 1/n²; geometric 0.5, 0.99, 0.9999, −0.999; 1/n!, 2ⁿ/n!, n/2ⁿ, n²/2ⁿ, (2/3)ⁿn³;
    telescoping; 1/(n²+1), 1/(n²−0.5), ln n/n², sin n/n², cos n/n², e^(−n²), 1/(2n−1)², atan(1/n²), 1/(n³+n),
    1/(n^1.5+n); divergent 1, n, 1/n, 1/√n, (−1)ⁿ, sin n, 1/(n ln n)): every value within 1e-9 relative (nearly all
    1e-15) through the real library, every divergent one ∞ or an error. 20 more divergent or tricky ones ((1+1/n)(−1)ⁿ,
    1/n^0.99, ln n/n, 1/ln n, (−1)ⁿn, 1/(n√ln n), 1/(n ln n ln ln n), ln ln n/n, sin n (1+1/n), cos n, n/(n+1),
    floor(n/100), a sum that switches from 1/n² to 1/n at n = 5000, (−1)ⁿ/ln ln n (= −8.7495512411, matches)): no
    wrong value. Too slow (honest message): 1/(n ln² n), sin n/n, 1/(n√ln n).
  - mpmath's `nsum` was itself wrong on two: Σ ln n/n² (gave 0.93697; −ζ′(2) = 0.93754825) and Σ 1/(n^1.5 + n) (gave
    1.67073; `method='euler-maclaurin'` 1.68400947). Seen because our partial sums of positive terms passed its value.
  - Random decimals: 200,000 in ±10, none got a π² or ln 2 form.
  - Editor round trip (`roundtrip.js`, real MathQuill): 106 rows (every help example + 10 new forms), 0 differ.
  - e2e: `calc.e2e.js` "a sum to ∞ typed with the Σ sign … (1.79.0)" passes alone (8.5 s): types Σ, n=1, ↑, infty, →,
    1/n^2 and d^2 → / dx^2 → → x^3 in the editor.
  Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 101 tests, all passed.
- Not verified: speed on a slow school laptop (a curve that is a sum to ∞ everywhere, e.g. ζ, costs ~300 ms per 1,000
  samples here); a screen reader on d²/dx² (MathML checked as text only).
- Known issues: conditionally convergent sums with irregular signs (Σ sin n/n, Fourier series) and very slow ones say
  "too slowly"; sums inside sums to ∞ hit "too many steps" quickly; complex terms aren't supported to ∞.

## 2026-12-20: names students try; unknown function names say so (Inkwell 1.78.0)

- What: probing 60 function names from Desmos, the TI-84/Nspire and textbooks found many read letter by letter
  (`rank(A)` → "Undefined variable “r”"). Added `stats(L)` (five-number summary; n, x̄, s, σ, Σx, Σx² as chips),
  `unique`, `varp`, `mad`, `cov`, `covp`, `spearman`, `fpart`, `rank`, `nullspace`, `proj`; aliases `var`, `count`, `sgn`,
  `fnInt`, `iPart`/`ipart`, `fPart`, `kernel`. A row that fails because a ≥ 3-letter word before `(` was read as letters
  now says "“rnak” isn’t a function Inkwell knows — did you mean rank(…)?" without slider chips for its letters. Details:
  ARCHITECTURE "Names students try"; choices in DECISIONS "Unknown function names".
- Files: `lib/mathlib.js` (BUILTINS, `STATS`, `numberPairs`, `covariance`, `ranksOf`, `spearman`, `matrixTol`,
  `oneVarStats` in `STAT_REPORTS`, `ALIASES`, `NOT_TYPOS`, `unknownCall`, `editDistance`, `unknownCallMessage`, the error
  case of `evaluateRows`, `EXAMPLES`), `calc.js` (`OPERATOR_NAMES`), `manifest.json` (1.78.0), `tests/mathlib.test.js`
  (+1), `tests/e2e/calc.e2e.js` (+1), README, docs.
- Bug fix (older than 1.73.0 at least): `fromLatex`'s `exprEnd` took a `|` after a number or letter for a closing bar, so the
  editor's Σ k|k − 2| became `sum(k, k, 1, 3)|k-2|` (an error, or a wrong value when k was defined) and Σ 2|k − 2| became
  `sum(2, k, 1, 3)|k-2|`. Now such a bar opens when its partner is still to come (`barsAhead`). Found by fuzz seed 83
  (`prod(d/dx |0|, k, 1, 3)`); shown on the 1.76.0 lib too.
- Verified: `node --test tests/*.test.js timecheck/tests/planner.test.js`: 211 pass. Numbers checked against numpy/scipy:
  2,831 checks (ARCHITECTURE "Names students try"), 0 wrong. Editor round trip (scratchpad `roundtrip.js`, the 94 help
  examples plus extras): 106 rows with the new names, 102 with `sum(k|k - 2|, k, 1, 3)`, `sum(2|k - 2|, k, 1, 3) + 1`,
  `prod(d/dx |x|, k, 1, 3)`, `lim(x|x|, x, 0)`, `|sum(k, k, 1, 3)| + |x|`; 0 differ both times. Fuzz (`fuzzc178.js`: the
  1.76 generator plus the new names and misspellings rnak, shuffle, abc, fact): seeds 81–85, 20,000 rows, 0 internal
  errors; seed 83's round trip is the bar bug above (0 after the fix on 83–85); the slow row is the known nested lim.
  New e2e test passes alone.
  Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 100 tests, all passed.
- Not verified: how often the unknown-name message fires on a legitimate product of ≥ 3 undefined letters before a
  bracket (`abc(x + 1)` with no sliders yet): it then says "abc isn't a function" instead of offering sliders a, b, c.
- Left: `shuffle` (needs the random-seed plumbing), `covariance` as a long name, complex `rank`/`nullspace`.

## 2026-12-20: solve(…) with complex coefficients; linregttest, linregtint, anova, ftest; exponent brackets (Inkwell 1.77.0)

- What (Version 7 plan item 3, second part): `solve(z^2 = i)` lists ±(√2/2)(1 + i), `solve(z^3 = -8i)` lists −√3 − i, 2i,
  √3 − i (the De Moivre exercises), `solve(z^2 - (1 + i) z + i = 0)` lists 1 and i; a named complex number is a
  coefficient (`w = 3 + 4i`, `solve(z^2 = w)` → ±(2 + i)). Before, any `solve` with i said complex numbers don't work
  there. Each root is one chip with its exact form, as the conjugate pairs are. Details in ARCHITECTURE, "solve(…) of a
  polynomial with complex coefficients"; the choice in DECISIONS.
- Statistics (the TI-84 procedures the 1.56.0 list left out): `linregttest(X, Y[, alt])`, `linregtint(X, Y[, C])`,
  `anova(L₁, …)` (2–20 groups), `ftest(L₁, L₂[, alt])` / `ftest(s₁, n₁, s₂, n₂[, alt])`; aliases `LinRegTTest`,
  `LinRegTInt`, `ANOVA`; four help examples under "Tests and intervals". Checked against scipy on 1,200 random cases
  (worst relative error 8e-13). ARCHITECTURE, "Tests and intervals"; DECISIONS, "Slope test, ANOVA and F test".
- Bug fix (since 1.71.0 at least): `fromLatex` took an exponent that begins with ( and ends with ) for one group, so the
  editor's `e^{(x+1)(x-1)}` became `e^(x+1)(x-1)`, read as e^(x+1)·(x−1); typing `2^(1+1)(1+2)` gave 12. Now `oneGroup`
  counts brackets. Found by fuzz seed 72 (`exp(d/dx z * 3)` → `e^(d/dx z)* (3)`).
- Checked, not changed: typing `randint` and `linregtint` (ending in the auto-command `int`) in the editor keeps the
  letters without help from `guardAutoCommands` (e2e asserts it; why MathQuill doesn't make ∫ there was not looked into).
- Files: `lib/mathlib.js` (`polyRoots` and `polish` take [re, im] pairs; `polyExpand(node, v, complex)`; `polyCoefsC`;
  the `system` case; `slopeFit`, `linRegTTest`, `linRegTInt`, `anova`, `fTest`, `STAT_REPORTS`, `ALIASES`, `EXAMPLES`;
  `oneGroup` in `fromLatex`), `calc.js` (`complexText`/`complexExact` with `one`; `_systemEl`; `OPERATOR_NAMES`),
  `manifest.json` (1.77.0), `tests/mathlib.test.js` (+3), `tests/e2e/calc.e2e.js` (+2), README, docs.
- Verified: `node --test tests/*.test.js timecheck/tests/planner.test.js`: 209 pass. Real polynomials unchanged:
  scratchpad `polycmp.js` (3,000 random real polynomials of degree 1–8, whole and 4-figure decimal coefficients, as rows
  with =, < and ≥ and as one-unknown `solve`s: 5,904 results) gives byte-identical JSON before and after. Editor round trip (scratchpad `roundtrip.js`: the 89 help examples plus `solve(z^3 = -8i)`, `solve(z^2 - (1 + i) z + i = 0)`,
  `solve(z^2 = i)`, `solve(i z^2 + z = 1)`, `linregtint(…, 90)`, `ftest(…, -1)` through the real editor): 95 rows, 0 differ.
  Fuzz (`fuzzc176.js`, which includes one-equation `solve`s with i): seeds 71–74, 16,000 rows, 0 internal errors; seed 72's
  round-trip finding is the exponent bug above (0 after the fix on 72–74). The new e2e test fails with the old exponent
  check put back (checked) and passes with the fix.
  Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 99 tests, all passed.
- Not verified: complex polynomials of high degree with clustered roots (only the real-coefficient cluster handling was
  tested at length in 1.65–1.67).
- Known issues: the row `x^2 = i` outside `solve` is still the "can't be drawn" error. Older, seen by fuzz seed 71: the
  implicit row `y - 1 = lim(lim(7, x, 1), x, 0)` takes 1.8 s the first time (a lim over x nested in a lim over x, inside
  an implicit row; 1.76.0 the same; one lim takes 64 ms, nested lims over t 1 ms). Not fixed.
- Left: complex matrices (plan item 3).

## 2026-12-20: eigenvectors eigvec(A), diag; solve(…) lists complex solutions (Inkwell 1.76.0)

- What (Version 7 plan item 1, real part): `eigvec(A)` is the matrix of eigenvectors as columns in `eig(A)`'s order,
  scaled to whole numbers where a small multiple makes them whole: `eigvec([[4, 1], [2, 3]])` = [[1, 1], [−2, 1]]
  (columns (1, −2) for 2 and (1, 1) for 5). A repeated eigenvalue gets a basis (`eigvec(identity(3))`); a defective
  matrix (`[[2, 1], [0, 2]]`) and complex eigenvalues are errors that say why. `diag(L)` makes a diagonal matrix and
  `diag(A)` reads one. `eig` of a matrix that doesn't change along a curve is now worked out by the real compiler when
  its eigenvalues are real, so `P * diag(eig(A)) * inv(P)` gives A back (it was "Matrices don't mix with complex numbers
  yet"). `eigenvalues`, `eigenvectors`, `eigVl`, `eigVc` are other names. Details in ARCHITECTURE, "Eigenvectors and diag".
- Also (Version 7 plan item 3, first part): `solve(…)` of one polynomial equation lists every solution, complex ones in
  conjugate pairs with exact forms, as a row in x does: `solve(z^3 = 1)` gives z = 1 and z = −0.5 ± 0.8660254038i =
  −1/2 ± (√3/2)i (it gave only z = 1), `solve(x^2 = -4)` gives x = ±2i (it said "no solution found near 0"). ARCHITECTURE,
  "solve(…) of one polynomial equation".
- Files: `lib/mathlib.js` (`eigenvectors`, `nullSpace`, `niceVector`; `BUILTINS.eigvec`, `BUILTINS.diag`; `ALIASES`;
  `compile`'s `call` case for `eig`; the `system` case's polynomial path; `EXAMPLES`), `calc.js` (`OPERATOR_NAMES`,
  `_systemEl`), `manifest.json` (1.76.0), `tests/mathlib.test.js` (+2), `tests/e2e/calc.e2e.js` (+2), README, docs.
- Verified: `node --test tests/*.test.js timecheck/tests/planner.test.js`: 206 pass. Scratchpad `eigvcheck.js`: 3,000
  random matrices 1×1–7×7 (integer and decimal symmetric, triangular, Q·D·Q⁻¹): worst |Av − λv| / (max|A|·max|v|)
  1.0·10⁻¹², P never singular, no symmetric matrix called defective. Speed: 30×30 30 ms, 100×100 0.36 s. Scratchpad
  `roundtrip.js` with 9 extra rows (eigvec, eigenvectors, eigVc, diag both ways, eigenvalues, three solve rows): 94 rows, 0
  differ. Fuzzing with eigvec/diag/one-equation solve added (`fuzzc176.js`, seeds 61 and 62, 8,000 rows): 0 internal
  errors, 0 LaTeX differences, 0 slow rows. The two new e2e tests pass alone, as do the eig (1.74), matrices (1.57), solve
  (1.69) and complex (1.65, 1.72, 1.73) ones. Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 97 tests, all passed.
- Not verified: badly conditioned matrices (close but distinct eigenvalues within 1e-7·max|A| are treated as one
  repeated eigenvalue).
- Known issues: 100×100 takes about a third of a second per evaluation. Complex eigenvectors: not supported.
- Left: complex eigenvectors with complex matrices (plan item 3).

## 2026-12-20: what students type: ∛, [1..5], asinh/acosh/atanh, trunc, mode, iqr, seq, limit (Inkwell 1.75.0)

- What: a scratchpad audit (`common.js`, 160 inputs a student would type from the TI-84, Desmos and textbooks; `common2.js`,
  graph rows) found these missing. Now: `∛27` = 3, `[1..5]` and `[1, 3..9]` are ranges, `asinh acosh atanh` (also
  `arcsinh`/`arsinh`…; complex with i), `trunc(−2.7)` = −2, `mode(L)` (ties give a sorted list), `iqr(L)` (Q₃ − Q₁ with
  `quartile`'s quartiles), `seq(n^2, n, 1, 5[, step])` as a list comprehension, `limit(…)` as `lim`. Help examples mention
  `trunc`, `mode`, `iqr` and `seq`. Details in ARCHITECTURE, "What students type"; choices in DECISIONS.
- Files: `lib/mathlib.js` (`normalize`, tokenizer `..`, `BUILTINS`, `STATS`, `ALIASES`, `SPECIAL` + parser for `seq`,
  `CX_FUNCS`, `RUN_ON`, `compileC` STATS path, `EXAMPLES`), `calc.js` (`OPERATOR_NAMES`), `manifest.json` (1.75.0),
  `tests/mathlib.test.js` (+1), `tests/e2e/calc.e2e.js` (+1), README, docs.
- Verified: `node --test tests/*.test.js timecheck/tests/planner.test.js`: 204 pass. Complex values against Python's
  `cmath` at 60 points (scratchpad `cxcheck.js`): equal except 3 on branch cuts, where Inkwell takes the other side (see
  ARCHITECTURE). Scratchpad `roundtrip.js` with 16 extra rows (∛, `..`, seq, mode, iqr, arcsinh, limit, trunc, artanh
  curves): 100 rows through the real editor and back, 0 differ. Fuzzing with the new forms added (`fuzzc175.js`, seeds 51
  and 52, 8,000 rows): 0 internal errors, 0 LaTeX round-trip differences, 0 slow rows. New e2e test alone passes (4.0 s).
  Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 95 tests, all passed.
- Not verified: how a screen reader says the new names (they are ordinary operator names).
- Known issues: `∛-8` and `√-4` typed as text are errors (a function name before a minus sign); in the editor the root
  sign takes its argument in a box, so this only affects pasted text. A sheet that used `mode`, `iqr`, `seq` or `trunc` as
  a product of letters (m·o·d·e) now gets the function.
- Left: `∜`, `±`; the Version 7 plan in PLAN.md.

## 2026-12-19: eigenvalues, eig(A) (Inkwell 1.74.0)

- What (Version 7 plan item 1, first half): `eig(A)` lists the eigenvalues of a real square matrix, complex ones too:
  `eig([[2, 1], [1, 2]])` = [1, 3], `eig([[1, 2], [3, 4]])` = [−0.3722813233, 5.372281323] with exact forms
  (5 ± √33)/2, `eig([[0, −1], [1, 0]])` = [−i, i] (drawn as two dots, 1.73.0), the 3×3 cyclic permutation gives the cube
  roots of unity with exact forms −1/2 ± √3/2 i. Sorted by real part, then imaginary part (a conjugate pair lower first).
  Repeated and defective ones (`eig(identity(3))` = [1, 1, 1], `[[2, 1], [0, 2]]` → [2, 2]); a companion matrix gives its
  polynomial's roots. The result is a list like any other (`total(eig(A))` = trace, `eig(A)[2]`, `eig(A) + 1`).
  - Exact forms of a list now include its complex items (`[sqrt(i), 2]` → √2/2 + √2/2 i, 2); before, a list with a complex
    item had none.
  - Help panel: `eig([[2, 1], [1, 2]])` in "Matrices". The editor sets `eig` as a function name.
  - Not done: eigenvectors (plan item 1, second half).
- Files: `lib/mathlib.js` (`eigenvalues(A)` after `rref`; `BUILTINS.eig`; `compile`'s `call` case throws `NeedComplex` for
  `eig` so the row goes to `compileC`, whose `call` case works it out; `exactItems` split into `exactParts` and
  `complexJoin`; `EXAMPLES`), `calc.js` (`OPERATOR_NAMES`), `manifest.json` (1.74.0), `tests/mathlib.test.js` (+1),
  `tests/e2e/calc.e2e.js` (+1), README, docs.
- Verified: `node --test tests/*.test.js timecheck/tests/planner.test.js`: 203 pass. Scratchpad `eigcheck.js`: 3,000
  random matrices from 1×1 to 9×9 (whole numbers, decimals over 6 orders of size, triangular, symmetric): the eigenvalues'
  sum, product and sum of squares against trace(A), det(A) and trace(A²), worst relative error 1.5·10⁻¹⁵; no symmetric
  matrix gave a complex eigenvalue. Speed: a random 30×30 in 16 ms, 100×100 (the size limit) 47 ms. New e2e test alone
  passes; every help example through the real editor and back gives the same result. Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 94 tests, all passed.
- Not verified: badly conditioned or defective matrices beyond small ones (a defective eigenvalue is only good to about
  √ε, ~10⁻⁸, as with any method).
- Known issues: a sheet that used `eig` to mean e·i·g now gets eigenvalues (unless it defines a function `eig`).
- Left: eigenvectors; complex matrices.

## 2026-12-19: complex lists; complex results drawn as dots (Inkwell 1.73.0)

- What (the 1.72.0 entry's "Left" items 1 and 2):
  - Lists of complex numbers: `[1, i, −1, −i]`; `R = [e^(2 pi i k/5) for k = [1...5]]` (the fifth roots of unity);
    item-by-item arithmetic and functions (`|R|`, `real(R)`, `R^5` = [1, 1, 1, 1, 1], `R + 1`, `f([1, i])` = [1, −1]);
    indexing (`R[2]`, `R[[1, 3]]`); `total`, `product`, `mean` (also `mean(1, i, −1)`), `length`, `reverse`, `join`; `max`,
    `min` and the other statistics take `real(R)`/`|R|`. `sort`, filters (`R[R > 0]`) and lists of lists say they don't
    work with complex numbers yet.
  - A value or definition row whose result is complex, or a list with a complex item, is drawn as dots of the complex
    plane at (real, imag) (a real item on the real axis), with the dot icon; clicking the icon hides them. The result,
    exact form and copy are unchanged; the dots don't drag. The keyboard trace reads them as numbers: "z = 3 + 4i, point,
    1 of 2. 3 + 4i, at (3, 4)", "i, point 1 of 4: (0, 1)".
  - `SETTLE` (the share of the larger part below which an imaginary part is round-off) 1e-15 → 1e-14: R^5 gave
    1 − 1.1·10⁻¹⁵ i, so a list of ones showed as complex. `1 + 1e-14i` now shows 1 (the 1.72.0 entry's known issue says
    1e-15).
  - Help panel: a 7th "Complex numbers" example, `[e^(2 pi i k/5) for k = [1...5]]`.
  - Editor round trip (found by the fuzzer, older grammar): a piecewise after a term inside a sum, `sum(2 {x < 1: 2, k},
    k, 1, 3)` or `prod(d/dx {x < τ: 2, k}, k, 1, 3)`, came back with the braces moved out of the sum as a restriction
    (`sum(2, k, 1, 3){x<1:2,k}`: "Undefined variable k"). `fromLatex`'s `exprEnd` now ends the summand at a `{` only when
    the braces hold no `:` (`braceHasColon`).
- Files: `lib/mathlib.js` (`cZipN`, `cMap`, `hasComplex`, `CX_LIST` after `CX_OPS`; `settle` maps arrays; `realArg` refuses
  arrays; `compile` `var` case uses `hasComplex`; `compileC` `neg`/`fact`/`bin`/`call`/`sum` item by item, new `list`, `comp`,
  `index` cases; `toCx` takes flat lists; `EXAMPLES`; `isComplex` exported; `fromLatex` `braceHasColon`), `calc.js` (`complexPoint`, `planePoint`,
  `graphable` replace the 4 `GRAPHABLE.has` checks; the graph item built from them), `lib/graph.js` (`complexWord`;
  `_kbdEntries` and `_kbdSpot` read complex dots), `manifest.json` (1.73.0), `tests/mathlib.test.js` (+1 test; the 1.72.0
  test's `[z]` line now expects a list, not an error; +1 round-trip test), `tests/e2e/calc.e2e.js` (+1), `tests/e2e/graphkeys.e2e.js` (+1),
  README, docs.
- Verified: `node --test tests/*.test.js timecheck/tests/planner.test.js`: 202 pass. Fuzz (scratchpad `fuzz/fuzzc173.js`,
  the 1.72.0 grammar plus complex lists, comprehensions over complex items, list functions and indexing): 12,000 rows
  (seeds 31, 32, 33), no JavaScript errors, no round-trip differences after the fix above; 1 slow row, the known
  `int(lim(…))` with `lim(…, x, inf)` one (2.5 s). The two new e2e tests alone pass
  (calc 3.2 s: dots at (3, 4), (3, 1) and the four of `[2i^k for k = [1...4]]` in their row colours, hidden by the icon,
  not dragged; graphkeys 3.1 s). Every help example through the real MathQuill editor and back gives the same result
  (scratchpad `roundtrip.js`: 0 differ). Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 93 tests, all passed.
- Not verified: a screen reader reading the new trace text; whether people expect the dots (Desmos draws them too).
- Known issues: a single complex dot off screen (`z = 100i`) doesn't move the view (like a point row; a list does);
  `mean(R)` of the roots of unity shows round-off (≈ 10⁻¹⁷), as real rows do; round-off in `total(R)` the same.
- Left: complex `solve(…)`; complex matrices; dragging a complex dot.

## 2026-12-19: complex numbers with i (Inkwell 1.72.0)

- What (Version 6 plan item 5, "arithmetic with i"):
  - `i` is the imaginary unit wherever the sheet doesn't define it (a row `i = …`, a function parameter `i`, the `n` of a
    sum or the `i` of `[… for i = …]` keep it a plain name). `(1 + 2i)(3 − i)` = 5 + 5i, `e^(iπ)` = −1, `(1 + i)^8` = 16,
    `i^i` = 0.2078795764, `sqrt(−4) + i` = 3i, `sum(i^n, n, 0, 3)` = 0.
  - New functions `real`, `imag`, `conj`, `arg` (of a real number too: `arg(−2)` = π); `|z|` / `abs`, `sqrt`, `exp`, `ln`,
    `log`, the trig and hyperbolic functions and their inverses take complex numbers (principal values). Other builtins
    take real numbers in a complex row (`round(real(z))`; `round(z)` says "round takes real numbers, not 3 + 4i").
  - Definitions (`z = 3 + 4i`), rows reading them (`z^2`, `|z|`), sheet functions called with complex arguments
    (`f(1 + i)`), functions with i in them (`g(w) = w + i`, then `g(2)` = 2 + i), piecewise values.
  - Curves and equations that use complex numbers draw where their value is real: `y = real(e^(ix))`, `y = |z|x`,
    `h(x) = |x + i|`, `|x + iy| = 2` (a circle), and one-variable solutions work (`|x + i| = 2` → x = ±√3). One whose value
    isn't real at the probe point says so: "That isn’t a real number (at x = 0.5 it is 0.5 + i), so it can’t be drawn".
  - Results: `3 + 4i`, `−7 + 24i`, `−i`; copied as row text (`3 + 4i`); exact forms beside them (`1/2 + √3/2 i` for
    cos(π/3) + i sin(π/3), `√2/2 + √2/2 i` for √i).
  - A complex result whose imaginary part is round-off is a plain number (e^(iπ) = −1 + 1.2·10⁻¹⁶ i → −1), so rows reading
    it stay real.
  - Help panel: a "Complex numbers" section (6 examples). The editor sets `real`, `imag`, `conj`, `arg` as function names
    (`OPERATOR_NAMES` in calc.js; MathQuill writes `\arg`, now read back).
  - Not changed: a row without i stays real (`sqrt(−4)` is undefined, `(−8)^(1/3)` = −2 as before; with i in the row it is
    the principal root 1 + √3 i). Lists, matrices, integrals, limits, taylor, solve(…), points and fits don't take complex
    numbers yet: they say so.
  - Round-trip fixes found by fuzzing the new grammar and the old one again: `exp(10)^e` was written `e^{10}^{e}` (=
    e^(10^e)), now `\left(e^{10}\right)^{e}`; a left side wholly in brackets keeps them (`(y) = 3x` came back as the graph
    `y = 3x`, `(a) = x` as a definition of a: the 1.71.0 entry's "not fixed" item); the d of `normalpdf` (any function
    name) was taken for an integral's d (`int(normalpdf(2, -1), x, 0, 2)` came back as `int(normalp, f, 0, 2)(2,-1)dx`).
- Files: `lib/mathlib.js` (complex block before the builtins: `Complex`, `cx`, `NeedComplex`, `settle`, `realArg`,
  `complexText`, `c*` arithmetic, `CX_FUNCS`, `CX_OPS`; in `evaluateRows`: `valueOf`, `compileR`, `compileC`, `toCx`,
  `getFuncC`; `compile`'s `var` case; the row cases; `format`, `exactItems` → `complexExact`; `missingNames`; `EXAMPLES`;
  `LATEX_FUNCS`; `toLatex` `^`, relation left side, `wholeBracket`; `fromLatex` `inName`), `calc.js` (`OPERATOR_NAMES`),
  `manifest.json` (1.72.0), `tests/mathlib.test.js` (+2 tests), `tests/fuzz-calc.test.js` (i and the new functions in the
  grammar, complex values compared), `tests/e2e/calc.e2e.js` (+1 test), README, docs.
- Verified: `node --test tests/*.test.js timecheck/tests/planner.test.js`: 200 pass. New e2e test alone passes (3.1 s) and
  the help-panel e2e test; every help example (94 rows with 12 extra complex rows) through the real MathQuill editor and
  back gives the same result (scratchpad `roundtrip.js`: 0 differ). Fuzz (scratchpad `fuzz/fuzzc.js`, grammar with i, z =
  3 − 4i, real/imag/conj/arg): 8,000 rows, no JavaScript errors, no round-trip differences after the fixes above; exact
  forms pasted back give the same number. Speed (node): `|x + iy| = 2` evaluates at 86 ms per million points against 74
  for `x^2 + y^2 = 4`; `y = real(e^(ix))` 152 ms per million. Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 91 tests, all passed.
- Not verified: how the new results read in a screen reader (the text is "3 + 4i"); a real Chrome profile.
- Known issues: an imaginary part below 10⁻¹⁵ of the real part is dropped (`1 + 1e-20i` shows 1). Complex numbers are
  not drawn as points (Desmos does); write `(real(z), imag(z))`. In `solve(…)` an undefined i is no longer an unknown.
- Left: points for complex values; complex lists; complex solve.

## 2026-12-19: solutions remembered; editor round-trip bugs found by fuzzing (e^{kx} was e^k·x); restricted functions (Inkwell 1.71.0)

- What (part of Version 6 plan item 4, "solve rows while a slider plays"):
  - One-variable solutions and `solve(…)` systems are remembered across evaluations (`SOLVE_MEMO`, 48 entries LRU), keyed
    by the row and the values of everything it reads (`readsKey`, the fits' key generalised). A slider playing, or typing
    in another row, no longer re-solves rows that don't read it. Bench (node, this container, while an e2e run was going):
    a 7-row sheet with a stepping slider, median 10.2 ms → 1.0 ms per evaluation.
  - Bug found while testing (since 1.65.0/1.67.0): a row calling a sheet function with a restriction was solved from the
    inlined polynomial, ignoring the restriction: `g(x) = x^2 - 1 {x > 0}`, `3 = g(x)` listed x = −2 and 2, `g(x) < 3`
    found nothing, `0.5 = g(x)` for `g(x) = x - 1 {x > 2}` listed 1.5. `polyCoefs` now returns null when the row calls
    such a function (`callsRestricted`), so the numeric search (which honours it) answers: 2; 0 < x < 2; none.
  - A fuzz audit of the row language (random rows from a grammar through `evaluate` and through the editor's round trip
    text → `toLatex` → `fromLatex` → text; script in the session scratchpad `fuzz/fuzz.js`, ~25,000 rows over 10 seeds)
    found no JavaScript errors and no row over 1 s except one (below), but these round-trip bugs, all fixed:
    - **Typed exponents of two or more tokens lost their braces**: the editor's `e^{kx}` became the text `e^kx`, which the
      parser reads as e^k·x; `2^{3x}` → `2^3x` = 8x. So `y = e^{kx}` typed in the editor drew the wrong curve (x = 2,
      k = 0.5: 3.30 instead of 2.72). `fromLatex` now leaves an exponent bare only when it is one number or one letter
      (`e^(kx)`, `2^(3x)`, `x^(ab)`, `x^2`, `x^n`); subscripts are unchanged (`x_12`).
    - A Σ / Π / lim inside brackets or bars took the closing one: `\sin\left(\sum_{n=1}^{3}n\right)` → `sin(sum(n), n,
      1, 3)` (an error). `exprEnd(rest)` now also ends at a `)` `]` `}` `|` that closes one opened before it, at `:`, and at
      a `{` after the summand (a restriction); a piecewise as the summand still works.
    - ∫: `d/dx` inside an integrand was taken for the differential (`int(d/, …)`); `\int\int a\,dxdx` and a Σ as the
      integrand lost the outer `dx` (`differential(rest, k)`, `intDepth`); `toLatex` wrote `\pidx` (an unknown command) for
      `int(pi, x, 0, 1)`, now `\pi dx`.
    - `toLatex` wrote Σ, ∫, d/dx on the left of a product without brackets (`sum(n, n, 1, 3)·a` came back as `sum(n·a, …)`)
      and a Σ or ∫ integrand bare; both are bracketed now (`bigOperator`).
    - `sin(1)^b` was written `\sin^{b}(1)` and came back as `sin^b(1)` (an error); `cos(x)^-2` as `cos^(-2)(x)` likewise.
      `powerOfFunction` now needs a plain number exponent (also for the MathML display).
    - Not fixed (rare): `(tau) = …` / `(a) = x` lose their brackets and come back as a definition. Slow: an inequality with a
      constant `lim(int(sum(…)))` took 2.2 s (the constant is worked out at every grid point).
      - Note (1.72.0): the brackets case is fixed (`wholeBracket` in `toLatex`); the slow case is not.
    - New `tests/fuzz-calc.test.js`: 400 seeded rows, no JavaScript errors, round trip keeps the value / the curve at three
      points; fails on the 1.70.0 code (checked), passes now, 0.3 s.
  - Keys write NaN / ±∞ distinctly (`keyJSON`); with plain JSON a value going from NaN to ∞ would give the same key (seen
    only by reading the code; no case found where it changed a result).
- Files: `lib/mathlib.js` (`readsKey`, `fitKey` as a wrapper, `solveKey`, `SOLVE_MEMO`, `memoSolve`, `keyJSON`,
  `callsRestricted`; the `implicit` and `system` cases; `fromLatex`: `exprEnd`, `differential`, `intDepth`, the `^` rule;
  `toLatex`: `bigOperator`, int's space; `powerOfFunction`), `manifest.json` 1.71.0; `tests/mathlib.test.js`,
  `tests/fuzz-calc.test.js` (new); ARCHITECTURE (new section "Solutions remembered…", polynomial rows, the fit memo, the
  editor round trip); DECISIONS; PLAN.
- Verified: unit tests 198 pass (+1 memo: the same sheet twice gives equal solutions and the second is < 1/3 of the time;
  a copy changed by the caller doesn't change the memo; a slider read / not read; through a function, its restriction, a
  fitted value, the angle unit, a random seed; a self-dependent name; the restriction fix in four forms. +1 round trips:
  each fix above, 15 rows whose value must survive the trip. +1 file: the fuzz sample). All 76 help examples give the same
  result after the round trip (node check). E2E: calc.e2e +1 (the restricted function's solutions in the page, the
  slider moved: the row reading it follows, the other stays; `y=2^3x` typed in the real MathQuill editor is stored as
  `y=2^(3x)`); the 1.60.0 test already moves a slider under a solve row. Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 90 tests, all passed.
- Not verified: the effect on a real slow laptop.
- Left: rows that read the playing slider are still solved on the main thread every frame (plan item 4, a worker).

## 2026-12-19: exact forms with two square roots; a system in x and y drawn as dots (Inkwell 1.70.0)

- What (Version 6 plan item 3, and item 1's follow-up):
  - `exactForm` finds (a√s + b√t)/q (step 5, `twoSurds`): cos(π/12) = 0.9659258263 = (√2 + √6)/4, 1/(√3 + √2) = √3 − √2,
    sin 15° = (√6 − √2)/4. s, t square-free ≤ 30, a, b in ±1…6, q ≤ 12. Searched with a sorted table of all 22,032 sums
    built once (~6 ms) and a binary search per q (a first version looped over every q, pair and a: 0.36 ms per miss; the
    table brings the whole exactForm miss back to ~0.14 ms). Same answers as the loop on 20,000 random two-root numbers.
  - `exactForm` remembers its last ≤ 512 answers (`EXACT_MEMO`): calc.js asks about the same numbers on every edit, twice
    per chip.
  - `solve(…)` with unknowns exactly x and y and at least one solution is a `points` row as well as a system: the
    solutions are dots on the graph, with the usual dot icon (show/hide, colour), hover and keyboard stepping. The view
    doesn't jump to far solutions (they're left out of the "bring off-screen data into view" step).
  - README: the exact-values line said "sums like 1 + √2 aren't recognised", stale since 1.66.0; now it lists what is.
- Files: `lib/mathlib.js` (`twoSurds`, `twoSurdSums`, `twoSurdParts`, `TWO_SURD_*`; `exactForm` → memo + `exactFormOf`;
  the `system` case returns kind `points` for x, y), `calc.js` (the reveal filter `!i.system`), `manifest.json` 1.70.0;
  tests; ARCHITECTURE (exact values step 5 and memo; systems); DECISIONS; PLAN; README.
- Verified: unit tests 195 pass (+1: cos/sin 15°, 75°, 105°, √3 − √2, both negative, 2√3 − √2, (3√5 − 2√7)/11, simpler
  forms first, six nulls, 300 seeded random decimals with none, the memo's speed, `points` for x, y and `system` for five
  other cases; the 1.66.0 test's "two surds → null" case removed with a note). E2E: calc.e2e +1 ("two-root exact forms
  beside decimals, and a system in x and y drawn as dots": the exact chips' copy text and MathML, dot icons on solved rows
  and none on the row with no solution, row 3's colour at (2, 1), hidden after its icon is clicked, and then no pixel of
  the far solution's colour). Checked that this last assertion fails with the reveal filter undone (it did: "the view
  stayed put (row 5's colour 250,126,25)") and passes with it. The 1.69.0 test now expects a dot icon on its solved row and
  none on the no-solution row. Single runs: 1.70.0, 1.69.0 and the 1.58.0 exact-values test pass. Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 89 tests, all passed.
- Not verified: a screen reader reading the dots (same code path as any list of points).
- Known: a two-root form is offered for any value within 1e-13 relative of one; a value computed with more round-off
  (a numeric integral) gets none, as with step 4.

## 2026-12-19: systems of equations, solve(eq, eq, …) (Inkwell 1.69.0)

- What (Version 6 plan item 1): a row `solve(2x + y = 5, x - y = 1)` lists x = 2, y = 1 under it; up to 6 equations and 6
  unknowns. Linear systems are solved exactly by elimination and say "no solution: the equations contradict each other" or
  "infinitely many solutions"; others (circles, sin, xy = 1) by Newton's method from a grid of starting points near 0.
  Each value gets its exact form ((3 − √5)/2, −19π/6); more than 3 solutions are one list; a periodic system shows the ones
  with every value within ±12 and "there are more". The unknowns: x and y when used, then any name nothing defines (p, q,
  a_1); sliders and other rows are numbers. Not drawn on the graph (the curves' own rows already show where they cross).
- Also fixed: `toLatex` and `typesetPlain` read `sqrt(x) = y`, `sin(x) = cos(y)` as definitions of sqrt and sin (LHS_RE
  matched), so the editor showed s·q·r·t(x) = y; now a reserved name with parameters is an equation, as in `parseRow`.
- Found while building: the solver's elimination was first called `eliminate`, the name of the matrix code's function;
  renamed `elimSystem` (both are top-level declarations in the same IIFE).
- Files: `lib/mathlib.js` (`SPECIAL` has `solve`; `systemParts`, `systemRow`, `SYSTEM_MAX`; `parseRow`; `primary` throws
  for solve inside an expression; the `system` case in `evaluateRows`; `solveSystem`, `linearSystem`, `newtonSystem`,
  `elimSystem`, `snapPoint`, `systemStarts`, `jacobian`, `SYSTEM_*`; `toLatex`; the help example), `calc.js`
  (`OPERATOR_NAMES` has solve; `_systemEl`; `_renderExtra`), `manifest.json` 1.69.0. ARCHITECTURE (new section); DECISIONS;
  PLAN; README.
- Verified: unit tests 194 pass (+1: the linear cases (one, none, infinitely many, round-off, 10¹⁴, a slider, other
  names, x_1), x² + y² = 10¹⁴ not taken for linear, circle and line, xy = 1 keeping (3 − √5)/2, tangent meetings snapped
  to 0 and (1, 1, 1), x³ = x, x = cos y, x² = 2, no and infinitely many curve solutions, sin x = 0.5 with "more", every
  error, LaTeX both ways and the sqrt(x) = y fix, a time bound). E2E: calc.e2e +1 (typed `solve(2x+y=5,x-y=1` in the editor
  as an operator name; the chips and titles of five rows; no show/hide icon). Looked at a screenshot of the five rows at
  1100 px: chips wrap inside the rows panel. Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 88 tests, all passed.
- Timing (node, this container): linear systems ≤ 4 ms; curve systems 2–20 ms with two unknowns, ~50 ms for the 3-unknown
  tangent case; the Newton search stops starting new points after `SYSTEM_MS` = 150 ms.
- Not verified: how it feels on a slow laptop with a slider in a curve system (the row is solved again every frame).
- Known: the Newton search can miss solutions far from 0 (the title says so); for more than 2 unknowns the starts are
  sparser (6³ grid, or 240 random points for 4–6). Infinitely many is decided for curves only when at least 3 solutions
  were found and the Jacobian is singular at all of them.

## 2026-12-13: derivatives of Taylor polynomials, tidier products, d/dx of a quotient, exact multiples of e (Inkwell 1.68.0)

- What, from the Version 6 plan ("Calculus on Taylor polynomials", part of "More exact forms"):
  - `d/dx taylor(sin(x), x, 0, 5)` = 1 − x²/2 + x⁴/24 and `T'(x)`, `T''(x)` for `T(x) = taylor(e^x, x, 0, 4)` work (before:
    "Can’t take the derivative of a Taylor polynomial yet"). `writeTaylor(ast)` writes each taylor node out as its polynomial
    (`taylorAst`) before `derive`, in `symbolicOf` and in `compile` for `deriv` and `prime`. One that needs a parameter
    (`g(x, c) = d/dx taylor(e^x, x, c, 2)`) still gives the old error.
  - Exact coefficients with e: `taylor(e^x, x, 1, 3)` = e + e(x − 1) + e(x − 1)²/2 + e(x − 1)³/6 (`taylorCoefAst` accepts
    `e`), and `exactForm` finds k·e/q after π: `e`, `e/2`, `-3e/4`, `2e` (q ≤ 24, k ≤ 100); not e + 1, e², 1/e.
  - Products read like hand-written ones: `mul` keeps one number in front and orders the other factors (letters and their
    powers, then functions, then brackets): d/dx (x² + 1)³ = 6x(x² + 1)² (before 3(x² + 1)²(2x)); d/dx x sin(2x) =
    sin(2x) + 2x cos(2x) (before x(2cos(2x))). `div` cancels a whole number: d/dx x³/6 = x²/2 (before 3x²/6); 2e(x − 1)/2 =
    e(x − 1). `ln(e)` is 1 in derivatives: d/dx 3x e^(2x) = 3e^(2x) + 6x e^(2x) (before … ·ln(e)).
  - Bug fix: `d/dx 1/x` was (d/dx 1)/x = 0. The parser's d/dx now takes the quotient too (d/dx 1/x = −1/x²; d/dx sin(x)/x
    the quotient rule; `d/dx 1/x + 1` still stops at +). In the typeset editor MathQuill's `/` put `d/dx 1` on top, so
    `guardDerivFraction` in `calc.js` selects only what follows a d/dx fraction before `/` (text `d/dx (1/x)`).
  - Files: `lib/mathlib.js` (parser `primary` d/dx body; `mul`, `factors`, `coefSplit`, `product`, `factorRank`, `div`,
    `lnOf`, `derive` '^'; `writeTaylor`; `taylorCoefAst` regex; `exactForm` e step), `calc.js` (`guardDerivFraction`,
    `DERIV_LATEX`, `STOPS_FRACTION`), `manifest.json` 1.68.0. ARCHITECTURE (typeset editor, Taylor, exact values, a new
    "Symbolic results" section); DECISIONS; PLAN (the Version 6 plan copied in); README.
- Old tests changed with the behaviour, each marked: 1.58 (`e` now has a form), 1.64 (the derivative error case is now the
  parameter one), 1.66 (`Math.E + 1` instead of `Math.E` in the "not a surd" list); the `d/dx (1/x)` comment.
- Verified: unit tests 193 pass (+1: the written-out derivatives above as strings, values at points, T′(1) = 8/3, the
  parameter error, d/dx 1/x and sin(x)/x, exact e forms and the null ones). E2E: calc.e2e +1 (d/dx then 1/x typed in the
  editor → `d/dx (1/x)` and −1/x²; T′, d/dx taylor(sin), 6x(x² + 1)² under rows; Σ1/n! has exact value e).
  LaTeX round trip checked by hand: `d/dx 1/x` → `\frac{d}{dx}\frac{1}{x}` → `d/dx (1/x)`, same values at 1.7 (before:
  `\frac{\frac{d}{dx}1}{x}`). Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 87 tests, all passed.
- Not verified: the editor guard with other MathQuill symbols left of the caret than the ones tested (letters, numbers,
  powers); it only acts when a d/dx fraction is found before an operator, otherwise `/` is MathQuill's own.
- Known: like terms are still not collected (d/dx x²/2 + x = x + x, not 2x); powers of powers stay ((x²)² in d/dx 2/x²).

## 2026-12-13: polynomial solutions and inequalities at any size (Inkwell 1.67.0)

- What: for a polynomial row in one variable (degree 1 to 20, no restriction), the real solutions and the pieces of an
  inequality now come from the polynomial's roots: `x^2 = 1e14` → x = ±10000000 (before: "no real solution", the grid
  stops at ±10⁶); `x^2 < 1e14` → −10000000 < x < 10000000 (before: "true for every x"); `1e-20 x^2 + x = 1` → −1 × 10²⁰
  and 1; `2x = 1e7` → 5000000. Files: `lib/mathlib.js` (`polyExpand`; `polyCoefs` takes degree 1 and zeroes round-off by
  magnitude; `polyRoots` only drops exact zeros at the top; `complexPairs(roots, reals)`; `realRoots`, `polyRelation`,
  `limitPieces`; the implicit case), `calc.js` (the chips' title), `manifest.json` 1.67.0. ARCHITECTURE (solutions);
  DECISIONS.
- Found while testing: 1.65.0's rule for cancellation (drop a top coefficient ≤ 1e-14 of the largest) dropped the 1 of
  x² − 10¹⁴ and x³ − 10¹⁸, so those had no solutions and no complex pair. Replaced by a per-coefficient magnitude.
- Verified: unit tests 192 pass (+1: values past ±10⁶ and inside 10⁻⁶, degree 1, 10⁻²⁰x², x³ = 10¹⁸ with its pair; pieces
  for x² < / > 10¹⁴, (x − 1)² > 0 and ≥ 0, x² ≤ 0, (x − 1)²(x − 3) ≤ 0, x³ − x > 0, x² + 1 < 0, x² − 2 ≥ 0 with √2;
  cancellation; a user function with its parameters swapped; non-polynomials and restrictions keep the grid). E2E:
  calc.e2e +1 (typed `x^2=10^14`, chips and titles, 10⁻²⁰, (x − 1)² > 0, x² > 10¹⁴); the 1.65 test now expects the new
  title. Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 86 tests, all passed.
- Known: a polynomial whose roots are clustered and ill-conditioned (high degree, close roots) may give real roots a few
  digits off; the grid's are added when they differ by more than 1e-6.

## 2026-12-13: exact forms of quadratic surds (Inkwell 1.66.0)

- What: `exactForm` now also finds (p + r√s)/q: `x^2 - x - 1 = 0` → x = −0.6180339887 = (1 − √5)/2 and x = 1.618033989 =
  (1 + √5)/2; `x^2 - 3x + 1 < 0` → 0.3819660113 < x < 2.618033989 ((3 − √5)/2 < x < (3 + √5)/2); `tan(pi/8)` = √2 − 1;
  `[1, 2] + sqrt(2)` = [1 + √2, 2 + √2]; cos(π/5) = (1 + √5)/4. Files: `lib/mathlib.js` (`SURD_TOL`, `SQUARE_FREE`,
  `quadSurd` after `exactForm`; `exactItems` stops at the first item without a form), `calc.js` (`exactText` turns every
  `-` into `−`), `manifest.json` 1.66.0. README; ARCHITECTURE "Exact values"; DECISIONS.
- Found while testing: the first version used EXACT_TOL (1e-11 of q·v) and took 27 of 200,000 random decimals for surds
  (e.g. 536.6204993504195 = 521 + 2√61). SURD_TOL 1e-13: none in 600,000. Separately, the old fraction step already
  matches random decimals of size ~100 about 1 in 10⁴ (q ≤ 1000 at 1e-11 relative); left as it was (means of data are
  real fractions).
- Verified: unit tests 191 pass (+1: 9 surds, the simpler forms still first, 6 non-surds, a 20,000-decimal fuzz with no
  false surd, every text parses back to the same double, solutions / inequality ends / list items, exactItems stops at
  a non-exact item). None of the 75 help examples changes. E2E: calc.e2e +1 (solution chips with (1 − √5)/2, no copy
  under a row typed as (1 + sqrt(5))/2, tan(pi/8)'s chip and its copy text `sqrt(2) - 1` with msqrt, the inequality's
  bracketed exact ends, a list's exact chip). Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 85 tests, all passed.

## 2026-12-13: complex solutions of polynomial equations (Inkwell 1.65.0)

- What: an equation in x (or y) alone that is a polynomial of degree 2 to 20 also lists its non-real solutions, one chip per
  conjugate pair, after the real ones: `x^2 + 2x + 5 = 0` → x = −1 ± 2i; `x^3 = 1` → x = 1 and x = −0.5 ± 0.8660254038i
  = −1/2 ± (√3/2)i; `x^2 + 2 = 0` → ±1.414213562i = ±i√2; `x^20 = 1` → ±1 and one list of 9 pairs. Follows sliders.
  Files: `lib/mathlib.js` (`POLY_MAX`, `POLY_CLUSTER`, `polyRoots`, `polish`, `complexPairs` before the numeric integrals;
  `polyDegree`, `polyCoefs` in `evaluateRows`; the implicit case; example row; `polyRoots` exported), `calc.js`
  (`complexText`, `complexExact`, `_solveEl`), `manifest.json` 1.65.0. README; ARCHITECTURE (solutions section); DECISIONS.
- Found while testing: multiple roots came back off by 4e-10 ((x² + 1)²) and 3e-7 ((x² + 1)³) from the cluster's mean;
  fixed with Newton on the (m − 1)-th derivative (`polish`), now exact. A triple real root ((x − 1)³) came back as three
  points, two slightly off the axis; they are dropped because they sit on a real solution.
- Verified: unit tests 190 pass (+1: pairs for quadratics, cubics, x^4 = 16, x^20 = 1 (9 pairs on the unit circle, sorted),
  multiple roots exact, (x − 1)³ and the degree-10 Wilkinson-style product have none, sliders, user functions (also with a
  parameter named x), a Taylor row, x^n with a slider n; none for abs(x² + 1), sqrt(x⁴), sin, 2^x, 1/x², x^21, degree 1,
  x^(1/2), a restriction; `polyRoots` directly). E2E: calc.e2e +1 (typed `x^2+2x+5=0`, the chips' text with exact forms,
  title, restriction, the 9-pair list wraps with no sideways scroll, a slider moves the pair to −0.5 ± 1.5i); the 1.60 test's
  `x^2 = -1` now expects `x = ±i` before "no real solution". Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 84 tests, all passed.
- Not verified: ill-conditioned high-degree polynomials (clustered roots of degree ~20 with large coefficients) may give
  complex parts that are round-off; nothing checks the conditioning.

## 2026-12-13: Taylor polynomials (Inkwell 1.64.0)

- What: `taylor(f, x, a, n)` (also `taylor(f, n)` and `taylor(f, a, n)` in x) is the degree-n Taylor polynomial of f at a:
  graphed, usable as `T(x) = taylor(…)`, and written out under the row with exact coefficients: `taylor(sin(x), x, 0, 5)`
  = x − x³/6 + x⁵/120; tan to degree 12 gives …+ 1382x¹¹/155925; ln at 1 gives (x − 1) − (x − 1)²/2 + …; sin at π/4 gives
  √2/2 + √2(x − π/4)/2 − …. Files: `lib/mathlib.js` (parser, walk/subst/simp/derive/hasCalculus/toML/prec/toLatex,
  Taylor-mode arithmetic block, `jetOf`/`taylorCoefs`/`taylorAst` and the compile case, `paren` flag, example row),
  `calc.js` (`taylor` in `OPERATOR_NAMES`), `manifest.json` 1.64.0. README; ARCHITECTURE "Taylor polynomials"; DECISIONS.
- First version (prototype in a scratch copy, never committed): n symbolic derivatives with `derive` + `simp`. Correct but
  tan to degree 9 took 362 ms and to degree 12 exhausted node's 8 GB heap. Replaced by Taylor-mode arithmetic: the same
  rows plus a dozen more evaluate in ~8 ms.
- Verified: unit tests 189 pass (+1: values against hand-computed polynomials for sin, cos, sqrt at 4, tan, e^x via T(1),
  a slider, a user function, a two-parameter function, e^(sin x), atan, asin, degrees mode; the written form's x³/6,
  1382/155925, (x − 1) brackets, √2; six errors; LaTeX both ways). E2E: calc.e2e +1 (types `taylor(sin(x),x,0,5` → stored
  text, operator name, the written polynomial `=x−x36+x5120` with 2 fractions; ln at 0 is the row's error). Full run:
  `node tests/e2e/run.js` (AXE_PATH set): 16 files, 83 tests, all passed.
- Not verified: how the written-out form looks for degree 20 in the narrow rows panel (it is one long MathML line; the
  row's own horizontal scroll applies, as for any long result).

## 2026-12-13: exact values of lists and matrices (Inkwell 1.63.0); editor round-trip audit

- What: a list or matrix whose items have exact forms, at least one of them a decimal that doesn't end, shows an exact copy
  after the decimal one: `[1...4]/3` → `= [1/3, 2/3, 1, 4/3]` (one typeset chip), `inv([[1, 2], [3, 3]])` and
  `rref([[1, 2, 1], [3, 3, 1]])` → a second grid with typeset fractions. `exactItems` in `lib/mathlib.js` (exported);
  `_exactMatrixEl`, `exactML`, `matrixText`, `_copyOnClick` in `calc.js` (`_exactEl` and the value button's copy now share
  them); `.row-exact .val-exact .mat` spacing in `app.css`. README; ARCHITECTURE ("Exact values", new bullet); DECISIONS.
- Audit (task from the det bug in 1.62): every help-panel example (73) plus 62 more rows covering each function family
  were opened in the real editor, read back with MathQuill's `latex()`, run through `fromLatex` and evaluated; all 135 gave
  the same result as their stored text (scratchpad script, not committed: it would duplicate the e2e tests' coverage at
  a minute a run). So the det/dim/lim gap was the only name MathQuill rewrote. Typing keystrokes (where `/` and `^`
  move the cursor) is not covered by it.
- Verified: unit tests 188 pass (+1: 11 lists/matrices incl. round-off near integers from inv, a terminating item written
  as a fraction, nulls for integers, ending decimals, a non-exact item, NaN, 145 items). E2E: calc.e2e +1 (list chip with
  3 mfrac; a 2×2 exact grid, its aria-label and copy text; none for `[1/3, 2/3]` and `inv([[1, 2], [3, 4]])`; √ typeset;
  no sideways scroll); the 1.57 matrices and 1.58 exact tests pass after the refactor. Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 82 tests, all passed.
  Screenshot light.
- Not verified: the copy (clipboard) in a real Chrome (headless e2e can't read the clipboard; the button's title holds
  the same text and is checked).

## 2026-12-13: limits, and a typed det(A) works again (Inkwell 1.62.0)

- What: `lim(f, x, a)` (or `lim(f, a)` in x; a fourth argument 1 / −1 for one side; `inf` for ∞) works out a limit
  numerically: `lim(sin(x)/x, x, 0)` = 1, `lim((1 + 1/n)^n, n, inf)` = 2.718281828, `lim(x/sin(3x), x, 0)` =
  0.3333333333 = 1/3, `lim(1/x^2, x, 0)` = ∞. When there is none the row shows "= undefined" with chips saying why: "from
  the left = −1 · from the right = 1 · the two sides differ, so there is no limit", "no limit: it keeps changing as
  x → 0", "it isn’t defined near x = −1"; `lim(sqrt(x), x, 0)` = 0 "only from the right: …". It is a number anywhere, so
  `f(x) = lim((sin(x + h) − sin(x))/h, h, 0)` graphs cos x. Typeset as lim under x → 0⁺; pasted `\lim_{x\to 0^+}` LaTeX is
  read. Files: `lib/mathlib.js` (limit block after `integrate`, parser, walk/subst/simp/derive/compile/prec/toML/toLatex/
  fromLatex, `limitReport` via `statReport`, example row in Calculus), `calc.js` (`lim` in `OPERATOR_NAMES`; `_reportEl`
  shows a value-less item as a sentence), `app.css` (minor report chips wrap), `manifest.json` 1.62.0. README;
  ARCHITECTURE "Numeric limits"; DECISIONS entry.
- Bug fixed on the way (since 1.57.0): typing `det(A)` or `dim(A)` in the editor stored `\det(A)` and the row showed
  nothing. MathQuill writes the names on its own built-in operator list as `\det`, `\dim` (and `\lim`), and `fromLatex`
  passed unknown commands through with the backslash. The 1.57 e2e test opened the rows as stored text and never typed
  det, so it didn't see it. Found by typing it in a browser while checking how `lim` would arrive. Fix: `det`, `dim`, `lim` in
  `LATEX_FUNCS`.
- Prototype (scratchpad, 43 cases) before integrating; three fixes came from it: a two-sided check that treated ∞ and −∞
  as equal (`|∞ − (−∞)| ≤ 1e-7·∞` is true), a size threshold for ±∞ that let Wynn turn x^0.1 at ∞ into 0, and a
  1e-9 anti-limit margin that rejected (√(x+1) − 1)/x at 0 (round-off overshoot at the smallest step).
- Verified: unit tests 187 pass (+1 test: 16 values incl. squeezes, ∞ cases, one-sided floor, 6 report texts, a slider, a
  function graph, the bound variable, errors, MathML, LaTeX both ways, `\det` / `\dim`). E2E: calc.e2e +1 (types
  `lim(1/x` → → `,x,0,1` and gets ∞; lim is a MathQuill operator name; chips for 3 rows; the exact 1/3; a long reason
  wraps with no sideways scroll; types `det(A` and gets −2). Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 81 tests, all passed. Screenshots light and dark.
- Measured (node): 4 limit rows 0.86 ms; 2,000 samples of the cos-from-a-limit graph 70 ms.
- Not verified: how a graph whose every point is a limit feels while panning on a slow laptop (each sample ~35 µs here).
- Known misses (numeric): 20 − 1/ln x and ln(ln x) at ∞, x^0.01 at 0⁺ give undefined (they settle or grow too slowly
  for 24 halvings to show).

## 2026-12-13: where an inequality in one variable holds (Inkwell 1.61.0)

- What: `x^2 < 4` shows "−2 < x < 2" under the row; `x^2 >= 2` "x ≤ −1.414213562 or x ≥ 1.414213562 (x ≤ −√2 or
  x ≥ √2)"; `1/x > 0` "x > 0"; `sqrt(x) < 2` "0 ≤ x < 4"; `(x − 1)² <= 0` "x = 1"; also "true for every x", "no real x
  makes it true", and the 4 pieces nearest 0 for periodic ones. `solveRelation` + shared `solveGrid` in `lib/mathlib.js`
  (exported); `_solveSetEl` in `calc.js`; `.row-solve .fit-item { white-space: normal }` in `app.css`. The example
  `x^2 - 3x = 4` mentions < and ≤. README; ARCHITECTURE (same section, renamed); DECISIONS entry.
- Behaviour change: the 1.60 unit test listed `x^2 < 4` among rows with no solutions; it now has pieces (test updated,
  `x + y < 1` used instead).
- Found on the way: a nowrap minor chip ("it keeps repeating; …", 318 px) was wider than the 359 px rows panel and made
  it scroll sideways (seen in a screenshot, measured with a script listing elements past the panel's right edge). Every
  chip in a solve row now wraps; the e2e test checks the panel's `scrollWidth`.
- Verified: unit tests 186 pass (+1 test: 15 inequalities incl. poles, the sqrt domain end, a touching point at 1.234
  off the grid, a slider, a same-variable restriction; ends exact enough that `exactForm` gives ±sqrt(2), π/6, 5π/6).
  E2E: calc.e2e +1 (types `x^2` → `<4`; 6 rows' chips; no sideways scroll). Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 80 tests, all passed. Screenshots light
  and dark.
- Measured (node, `M.evaluate` of the row and its slider, 50 runs): `a x^2 = 8` 0.69 ms, `x^2 <= a` 0.47 ms,
  `sin(a x) = 0.5` 5.6 ms, `sin(a x) > 0.5` 4.3 ms, a plain `y = a x^2` 0.03 ms. That is the cost per frame while `a` plays.
- Not verified: as for 1.60, speed on a slow laptop.

## 2026-12-13: solutions under an equation in one variable (Inkwell 1.60.0)

- What: a row like `x^2 = 2`, `2x + 3 = 7`, `sin(x) = 0.5`, `y^2 + y = 6` or `a x^2 = 8` (slider) lists its real solutions
  under it: "x = −1.414213562 = −√2", "x = 1.414213562 = √2". `solveOne` in `lib/mathlib.js` (exported), `solutions` on
  'implicit' results; `_solveEl` / `exactText` in `calc.js`; `.solve-list` in `app.css`. Example row `x^2 - 3x = 4` in
  "Curves and regions". README bullet; ARCHITECTURE "Solutions of an equation in one variable"; DECISIONS entry.
- Iterations: the first display put each of sin's 12 solutions on its own line in the narrow panel; now ≤ 3 get a chip
  each and more share one wrapping chip at 6 figures, and periodic equations show the 6 nearest 0 (was 12).
- Verified: unit tests 185 pass (+1 test: 20 equations incl. a double root, roots at 10⁵ and 0.02, poles of 1/x and tan
  not taken for roots, sin(x) = 0.5 → 6 values = kπ/6 with exact π/6, floor(x) = 2 → stretch [2, 3], 2x = x + x → all,
  a slider, restrictions in the same and the other variable, none for curves / inequalities / x = 3; under 200 ms).
  E2E: calc.e2e +1 (types `x^2` → `=2`; chips for 6 rows; moving slider a to 8 changes ±2 to ±1). Full run: in progress when this was committed (result in the next entry note).
  Screenshots light and dark.
- Not verified: speed with several solved rows and a playing slider on a slow laptop (≈3–14 ms per row per frame here).
- Known limits: see ARCHITECTURE (beyond ±10⁶, inside ±10⁻⁶, roots closer than the grid).
- Note (added after the commit): the full run finished, `node tests/e2e/run.js` (AXE_PATH set): 16 files, 79 tests, all
  passed.

## 2026-12-13: primes, factoring, divisors; vector products (Inkwell 1.59.0)

- What: `isprime(n)` (1 / 0, maps over lists), `factor(n)` (the prime factors as a list; "360 = 2³ · 3² · 5" under the
  row through `STAT_REPORTS`), `divisors(n)`, `primes(a, b)`; `dot`, `cross`, `norm`, `unit`, `angle` on lists. Aliases
  `isPrime`, `crossP`, `dotP`. EXAMPLES section "Whole numbers and vectors" (8 rows); README bullet; ARCHITECTURE "Whole
  numbers and vectors"; DECISIONS entry. `calc.js`: names in `OPERATOR_NAMES`; report labels starting with a digit are upright.
- Found on the way: re-testing `isPrime` of the remainder at every trial divisor made factoring two primes near 9.5·10⁷
  take 66 s in the prototype; testing only after a factor is removed takes 0.3 s.
- Verified: unit tests 184 pass (+1 test: π(10⁴) = 1229 through `total(isprime(…))`, five Carmichael / strong-pseudoprime
  numbers incl. 3215031751 → 0, 2⁵³ − 111 and 2³¹ − 1 prime, factor of 2⁵² − 1 multiplies back, 94906247 · 94906249,
  errors for 0, 2.5, 2⁶⁰; divisors(720720) has 240; cross of xy vectors; angle 45° in degrees, 180° clamped). E2E:
  calc.e2e +1 (types factor( / isprime( / divisors( / cross( / angle( whole; chip "360 = 2³ · 3² · 5" upright;
  `invnorm` still types with `norm` a name; angle shows the exact chip π/4). Full run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 78 tests, all passed (covers 1.58 too).
- Not verified: speed on a slow laptop (factor's worst case ~0.3 s here; `isprime` over a list of 10⁶ would be seconds).

## 2026-12-13: exact values beside decimals (Inkwell 1.58.0)

- What: a value row whose number is a small fraction, a multiple of π or a square root shows it after the decimal:
  `sin(60°)` = 0.8660254038 = √3/2, `atan(1)` = … = π/4, `2/7 + 1/3` = … = 13/21. `InkMath.exactForm(v)` (`lib/mathlib.js`,
  after `format`) returns row text (`sqrt(3)/2`); `calc.js` `_exactEl` typesets it in a second, dashed `.row-result.row-exact`
  button that copies that text; `saysExact` leaves it off when the row already reads that way (`1/3`, `a = 3pi/4`).
  Nothing for terminating decimals, integers, lists, matrices or test rows. README bullet; ARCHITECTURE "Exact values";
  DECISIONS entry.
- Verified: unit tests 183 pass (+1 test: 16 forms incl. cos(150°) → −√3/2, sqrt(2/3) → √6/3, 10 values that must get
  nothing incl. 0.1 + 0.2, e, ln 2, π², 0.3333333333 typed; each form typed back equals the value to 1e-15). Screenshots
  in light and dark (first try: inline `mfrac` was tiny; fixed with `math-style: normal`). E2E: calc.e2e +1 (types `2/7` → `+1/3`; titles of the exact buttons on 7 rows, incl. none for `1/3`, `0.1 + 0.2`, `a = 3pi/4`; mfrac / mi / msqrt and the leading `<mo>−</mo>`; clipboard `-sqrt(3)/2` and the decimal still copied as a number). `node tests/e2e/run.js calc fit stats table graphkeys a11y` (7 files incl. ptable) all passed with the chip in place, before the new test was added; the new test alone passes.
- Not verified: how a screen reader reads the MathML in the button (Chromium exposes MathML; not listened to).
- Known limits: sums (1 + √2), π², e, logs and √ inside π forms aren't recognised; 1e-11 is a tolerance, not a proof
  (chance match ≈ 1 in 10⁵ per value).

## 2026-12-13: matrices (Inkwell 1.57.0)

- What: `[[1, 2], [3, 4]]` makes a matrix (a `Matrix` class, not nested arrays); `+ − *` (matrix product; a list is a
  column or a row), number scaling, `^` whole powers and −1; `det`, `inv`, `rref`, `transpose`, `trace`, `dim`,
  `identity`; `A[i]`, `A[i][j]`, `A[[i, j]]`; `chisqtest(A)` (χ² test of independence). Results drawn as a grid with CSS
  brackets (`calc.js` `matrixEl`, `.mat` in `app.css`), read out by an aria-label, copied as `[[…], […]]`. EXAMPLES section
  "Matrices" (8 rows); README bullet. ARCHITECTURE "Matrices"; DECISIONS entry.
- Behaviour changes: `[[1] for n = [1, 2]]` is now a 2×1 matrix (was "can’t hold a list"; the unit test was updated).
  `sum`/`prod` of list or matrix terms now add item by item / as matrices; before, `sum([n, 2n], n, 1, 3)` returned the
  text "01,22,43,6" (pre-existing bug found while checking where matrices can reach).
- Found on the way: MathML `<mtable>` brackets didn't stretch in Chromium here (no math font), and the entries came out
  small, so the grid is HTML/CSS. A bracket right after a value is an index (`A [[5, 6], [7, 8]]` is `A[…]`), so
  products need `*`; documented, and a test pins the error.
- Verified: unit tests 182 pass (+1 test, ~45 checks: products, det 49 for a 3×3, singular from decimals → 0, inverse
  and A·A⁻¹ = I, Fibonacci from [[1, 1], [1, 0]]^10, rref of a dependent system, χ² = 4 → p = 2(1 − Φ(2))). Probed 33
  edge cases by hand (matrix in a curve, point, condition, x = …, sum, user function, factorial, filters): each a value or
  a clear error. E2E: calc.e2e +1 (typed `A=[[4,7],[2,6`, grids for A, A⁻¹, rref, aria-label, det, χ² chips, clipboard).
  Looked at light and dark screenshots. Full e2e run: `node tests/e2e/run.js` (AXE_PATH set): 16 files, 76 tests, all passed.
- Not verified: with a screen reader (the aria-label is only checked as text); very large matrices for speed (capped at 100×100).

## 2026-12-13: tests and confidence intervals; names with int / pi / prod inside type whole (Inkwell 1.56.0)

- What: `ttest`, `ztest`, `proptest`, `chisqgof`, `tinterval`, `zinterval`, `propinterval` (`STAT_REPORTS` in
  `lib/mathlib.js`). A test's value is its p-value (≠, or < / > with −1 / 1 last); an interval's is [lo, hi]. A row that is
  just one of these shows t / z / χ², df, p for all three alternatives and the sample numbers under it (`res.report`,
  `calc.js` `_reportEl`, `.row-report` in `app.css`). Data as lists or summary numbers. New EXAMPLES section "Tests and
  intervals" (7 rows); README bullet. Details: ARCHITECTURE "Tests and intervals"; choices: DECISIONS.
- Found on the way, fixed: MathQuill's auto-commands fired inside longer names, so typing `intercept(` gave `int(, x,
  ercept(…), )` and `product(` gave a Π (bugs since those names were added). `guardAutoCommands` in `calc.js` holds the
  letter while the word still starts a longer name and makes the symbol on the next key otherwise (ARCHITECTURE, "Auto-
  commands inside names"). `int`/`prod`/`sum` typing flows unchanged (existing e2e tests).
- Verified: values against hand calculation and R where known (Welch `t.test(c(1,2,3,4), c(2,4,6,8,10))`: t = −2.2514, df =
  5.5211, p = 0.06913; z = 2 → p = 0.0227501319; χ² GOF with 2 df = e^(−χ²/2) exactly; interval ends = centre ± critical
  value × SE). Unit tests: 181 pass (+1 test with ~45 checks). E2E: calc.e2e +1 test (report chips, df upright, typed
  `tinterval`, `propinterval`, `intercept`, `product`). Looked at light and dark screenshots of a sheet with each kind.
  Full e2e run (`node tests/e2e/run.js`, AXE_PATH set): 16 files, 75 tests, all passed.
- Not verified: against a real TI-84 / Nspire; the guard with an IME or a phone keyboard (it only acts on keydown).
- Left (ARCHITECTURE "Not done"): pooled and paired t, χ² independence (needs matrices), regression t-test, ANOVA.

## 2026-12-13: critical values without a table: invChisq, invF, invBinom, invPoisson (Inkwell 1.55.0)

- What: four inverse distributions in `DISTRIBUTIONS` (`lib/mathlib.js`): `invChisq(area, df)`, `invF(area, df1, df2)` (area to
  the left), `invBinom(area, n, p)`, `invPoisson(area, μ)` (smallest k whose cdf reaches the area). Lower-case aliases; all
  eight spellings in `calc.js` `autoOperatorNames`; an EXAMPLES row; README. Numerics in ARCHITECTURE (`invertArea`,
  `invChisqAt`, `invFAt`, `smallestReaching`); choices in DECISIONS.
- Why: item 2 of the Version 4 report plan; students look these up in tables (χ² critical values, F tables).
- Found on the way: the bracket stop test returned the start value while the top of the bracket was still ∞ (invChisq(0.95,
  1) gave 3.7468 instead of 3.8415); and a 1e-12·area slack merged neighbouring k near area 1. Both fixed before commit.
- Verified: R reference values (qchisq 0.95 for 1 and 10 df, 0.05 for 10 df; qf 0.95 for (2, 10), (5, 20)) to 1e-12; closed
  forms (χ²₂, F(1, 1), χ²₁ near 0); round trips over wide df and both tails within 1e-10 in the test (2e-12 measured);
  invBinom of every binomcdf value typed back gives its k (n = 7, 40, 1000). binomcdf checked against exact BigInt sums
  (n ≤ 150, p = k/16): worst 1.6e-13 relative. Unit tests: 180 pass (`node --test tests/*.test.js
  timecheck/tests/planner.test.js`). E2E: calc.e2e +1 test (values, typed `invF` set as one name). `node tests/e2e/run.js
  calc a11y` (with AXE_PATH): 32 tests, 31 passed; the new one failed on its own expectation (editor text is stored without
  spaces after commas, `invF(0.95,2,10)`), fixed, and passed when rerun alone.
- Not verified: the TI-Nspire's exact invBinom definition (from memory of its reference guide, not a device).
- Left: `invNorm` / `invT` with a tail argument (Nspire's LEFT / RIGHT / CENTER); statistical tests and intervals (next).

## 2026-12-13: no points of interest at a hole a grid sample lands on (Inkwell 1.54.1)

- Found while taking report screenshots: with the view at cx = 0.5, `y = {x != 3: (x^2 - 9)/(x - 3) - 8, 1}` still showed a zero at
  (3, 0) and a maximum at (3.05, −1.95). A grid sample fell exactly on 3 (value 1, a spike): bisection returned 3 itself, and
  1.54.0's `holeAt` compared h(3) with h(3). Now `brokenAt(h, b)` compares the boundary's value with both sides, `holeAt` uses it,
  and `brokenIn` skips an extremum whose sample bracket holds a broken boundary (`lib/poi.js`).
- Tests: `tests/graph-poi.test.js` hole test +3 checks (`{x != 3: x - 5, 1}` in the default view, where sample 260 is exactly 3:
  nothing within 0.1 of x = 3, the zero at 5 stays; a continuous boundary keeps its zero). The new checks fail on 1.54.0's
  `lib/poi.js` and pass now.
- Verified: unit tests 179 pass. E2E `node tests/e2e/run.js calc graphkeys stats fit`: 4 files, 41 tests, all passed.

## 2026-12-13: open and filled dots at piecewise boundaries; no POIs at holes (Inkwell 1.54.0)

- What: graph rows with a piecewise part carry `breaks` (from the conditions, `pwBreaks` in `evaluate`), and `lib/graph.js`
  draws a filled dot at the value and an open dot at a missed limit there (`_breakDots`, `_drawBreakDots`). `lib/poi.js`
  `holeAt` keeps zeros, crossings and extrema off a hole. Details in ARCHITECTURE (Piecewise section).
- Why: textbooks and teachers draw these dots for piecewise functions; no common graphing tool does it automatically.
- Found on the way: `y = {x != 4: x - 4, 1}` showed a "zero" at (4, 0) where the function is 1 (a grid sample landed on 4 and
  the tangent-zero search took the hole for a dip). Fixed with `holeAt`.
- Looked at a screenshot of six rows (jump, closed interval, undefined point with equal sides, hole with a value elsewhere,
  continuous corner, `{x > -6}`): dots as described, none on the continuous corner.
- Tests: `tests/graph-poi.test.js` +2 (holes have no POIs; `_breakDots` for 8 cases incl. a slider boundary, a sheet function,
  off screen, and no `breaks` for a plain restriction); `calc.e2e.js` piecewise test +3 checks (filled centre, open centre, ring).
- Verified: unit tests 179 pass. E2E: full run `node tests/e2e/run.js` (with AXE_PATH): 16 files, 73 tests, all passed.
- Not verified: dot sizes on a high-DPI screen other than the test's; dark theme (open dots are filled with `theme.bg`, so
  they should follow it; not looked at).
- Left: dots for parametric/implicit piecewise rows; conditions on expressions of x (`x^2 < 4`) give no dots.

## 2026-12-13: χ² and F distributions; braces read aloud; shaded areas (Inkwell 1.53.0)

- What: `chisqpdf`, `chisqcdf`, `Fpdf`, `Fcdf` (+ `fpdf` / `fcdf` aliases, all in `autoOperatorNames`). The Poisson-only
  incomplete gamma from 1.52 became `gammaLnFront` + `regGamma(a, x)` → [P, Q], shared by Poisson and χ². `tcdf` with lo > 0 now
  works from the left by symmetry (`tcdf(50, inf, 10)` had 3 good digits, now full). `speakBraces` in `calc.js`: the graph's
  keyboard trace names `y = {x < 0: -x, x^2}` "y = (−x if x < 0, x² otherwise)" and `y = x^2 + 1 {0 <= x <= 2}` "y = x² + 1 when
  0 ≤ x ≤ 2" (it used to read the braces and `<=` symbol by symbol). Two help examples: the shaded area under a bell curve
  (`y <= normalpdf(x) {y >= 0, -1 <= x <= 1}`, which already worked) and χ² / F.
- Files: `lib/mathlib.js`, `calc.js`, `manifest.json` 1.53.0, tests, README, docs.
- Checked: χ² and F 95% points from R (qchisq, qf) give 0.95 to 1e-12; densities integrated by Simpson match the CDFs (1e-12 for
  χ²₆ on [0, 7], 1e-9 for the F(3, 12) tail); χ²₄ beyond 50 equals e^−25·26 exactly.
- Tests: `tests/mathlib.test.js` +1 (all of the above, errors, the shaded row's kind); `calc.e2e.js` +1 (shaded inside the
  curve and −2 ≤ x ≤ 2, clear right of 2, above the curve and below 0; χ² value); `graphkeys.e2e.js` +1 (the two spoken names).
- Verified: unit tests 177 pass. E2E `node tests/e2e/run.js calc graphkeys a11y` (with AXE_PATH): 3 files, 37 tests, all passed.
- Not verified: how a real screen reader pronounces "(−x if x < 0, x² otherwise)" (needs a person with NVDA/VoiceOver).
- Left: inverse χ² / F; open/closed dots at piecewise ends.

## 2026-12-13: probability distributions with the TI-84 names (Inkwell 1.52.0)

- What: `erf`, `normalpdf`, `normalcdf`, `invNorm`, `binompdf`, `binomcdf`, `poissonpdf`, `poissoncdf`, `geometpdf`, `geometcdf`,
  `tpdf`, `tcdf`, `invT` as builtins (`DISTRIBUTIONS` in `lib/mathlib.js`, spread at the end of `BUILTINS`); `invnorm` / `invt`
  aliases; all in `calc.js` `autoOperatorNames`; a "Probability" section in `EXAMPLES` (help panel). Why: stats students use these
  daily and the calculator had no way to get a normal or binomial probability. Details in ARCHITECTURE "Probability distributions".
- How it went: the first, textbook version was checked against reference values and was wrong in three places, all fixed:
  `normalcdf(-inf, 0)` was NaN (`erfc(Infinity)` → ∞·0 in the continued fraction); `tcdf` with ≥ 1e12 df drifted (lgamma
  differences lose digits, and the continued fraction needs ~√v steps) → `lgammaDiff`, passing 1 − x exactly, and an Edgeworth term
  above 2e5 df; `binompdf(1e7, ½, 5e6)` was off 2e-8 and `binomcdf` there 8e-9 → Temme's form in `betaFront`. `poissoncdf` went
  from a k-term sum (capped at k ≤ 1e6) to the incomplete gamma. Two of my remembered "expected" values were wrong
  (`tcdf(-2, 2, 10)`, `poissoncdf(1000, 1000)`); I checked them by Simpson integration and log-space summation before trusting either.
- Tests: `tests/mathlib.test.js` +2 (33 reference values at 1e-10 relative, lists, graph rows; big n / μ / df, the 2e5 switch,
  every error message, LaTeX round trip); `calc.e2e.js` +1 ("probability functions with the TI-84 names…": values, a list, the bell
  curve's pixels, `invNorm(0.975` typed in the editor → one operator name, `= 1.959963985`).
- Verified: unit tests 176 pass. E2E `node tests/e2e/run.js calc a11y` (with AXE_PATH): 2 files, 30 tests, all passed.
- Not verified: how the help panel's new section reads on a narrow window (it is the same list markup as the others); a TI-84
  side-by-side (values were compared with R's and with independent computations instead).
- Left: invBinom, χ² and F distributions, shading the area for normalcdf on the graph.

## 2026-12-13: piecewise functions; jumps drawn as breaks (Inkwell 1.51.0)

- Found by probing the evaluator for gaps after the Version 3 list ran out of items I could do alone: `y = {x < 0: -x, x}` was an
  error ("Each condition needs <, >…": the braces were read as a restriction). Piecewise is one of the most used Desmos features.
- `lib/mathlib.js`: `{ } :` tokens; `primary()` parses `{cond: value, …, default}` into node `pw` (flat `items`, `arms`, `dflt`);
  `compile` (first true arm, `compare` = the restriction's tolerance rule), `derive` (piece by piece), `simp`, `toML`, `toLatexNode`;
  `pieces()`, `hasTopColon()`. `splitRestriction` now only takes the last `{ }` group as a restriction when it ends the row, has no
  `:` and doesn't follow an operator; `splitRelation` / `hasEqualsOutsideBrackets` count braces. A help example was added.
- `lib/graph.js`: `_sampleCurve(fn)` returns `{ ys, cut }`: samples more than `JUMP_PX` = 4 px apart are bisected and the pen lifts
  at a real jump. So piecewise steps, `floor(x)` and `tan(x)` have no vertical risers (floor always had them).
- `lib/poi.js`: `jumpAt(h, x)` drops zeros, crossings and extrema found at a jump (the top of a step was shown as a "maximum").
- Gotchas: (1) my first rule for "restriction or value" looked at whether the text before the brace ended in a letter or digit; `θ`
  isn't `\w`, so `r = 2θ {0 <= θ <= 6pi}` turned into a piecewise value and the polar unit test failed. Now: "ends in an operator →
  value", anything else keeps the old meaning. (2) `y = d/dx {x > 0}` still reads the braces as a restriction.
- Tests: `tests/mathlib.test.js` +2 (values, defaults, chained and `=` / `!=` conditions, `{x > 0}`, `3{…}`, in functions, sliders,
  rows, equations, derivatives, restriction + piecewise together, error messages, LaTeX round trip, MathML); `tests/graph-poi.test.js`
  +1 (no max / crossing at a jump; the real minimum, crossing and a continuous corner stay); `calc.e2e.js` +1 (pixels: both pieces,
  no riser at the jump, floor's steps without risers; typed in the editor as `y={x<0:-x,x^2` → `y={x<0:-x,x^2}`, drawn).
- Measured `_sampleCurve` (headless, 1000 px): 0.8–2.4 ms per curve (numbers in ARCHITECTURE, "Jumps in y = f(x)").
- Verified: unit tests 174 pass (171 + 3). Full e2e run `node tests/e2e/run.js` (with AXE_PATH): 16 files, 70 tests, all passed. Looked at a screenshot with five piecewise / floor / derivative rows: pieces,
  breaks and the POI dots as expected.
- Not verified: open/closed end dots (not built); how the brace looks in the editor for a long piecewise row (it scrolls like any
  long row).

## 2026-12-13: drag points whose coordinates are expressions (Inkwell 1.50.0)

- Next-round item 2 of the report (Version 3). Before, only `(a, b)`-style points (bare slider variables) dragged; now `(2a + 1, −b)`,
  `(c^2, 3)`, `(a + b, b)` and `(k, 1)` with `k = h/2` drag too. `(a + b, a − b)` still doesn't (both coordinates need both sliders).
- How (calc.js): `_pointDeps` nudges each slider once and re-evaluates the sheet (`_probe`) to see which coordinates move; cached until a
  row other than a slider's value changes. `_pointDragTargets` assigns one slider per axis. While dragging, `_solveCoord` does secant
  steps from the current value (near-side root), and the value is rounded to the slider's step or `niceStep(grid / |slope|)`.
  `_nudgeSliders` (keyboard) moves a solved slider by the sign of the slope. graph.js unchanged. Details in ARCHITECTURE
  ("Points that drag their sliders"), choice in DECISIONS.
- Gotcha found writing the test: `e` is a built-in name (Euler's number), so `e = 1` is not a slider; the test uses m and n.
- Measured (node, `InkMath.evaluate`): 0.23 ms per sheet evaluation on a typical sheet, 2.3 ms with a 500-point non-linear fit.
- Test: `calc.e2e.js` "a point whose coordinates are expressions drags too …": grab cursors (four draggable, `(f + g, f − g)` not),
  `(2a + 1, −b)` to (5, 1) → a = 2, b = −1; to x = 4.3 → a = 1.65; `(c^2, 3)` to x = 4 → c = 2; `(m + n, n)` to (−3, 4) → m = −7,
  n = 4, then (0, 2) → −2, 2; `(k, −3)` with `k = h / 2` to x = 2.5 → h = 5 (the k row unchanged); keyboard ↑ lowers b, → raises a,
  Escape restores; all saved.
- Verified: unit tests 171 pass; the new test passes; the 1.46 drag test and `graphkeys` (5/5) still pass. `AXE_PATH=… node tests/e2e/run.js calc graphkeys table fit a11y` (6 files with ptable): all passed, 45 tests.
- Not verified: pointer feel on a slow machine with a heavy sheet (each move costs a few evaluations; 2.3 ms each on the heaviest sheet
  measured); a real screen reader with a solved point.

## 2026-12-13: slider speed and play mode (Inkwell 1.49.0)

- Next-round item 3 of the report (Version 3). The limits editor (click either end of a slider) has two more controls after the
  step: `.lim-speed` (¼× ½× 1× 2× 4×) and `.lim-mode` (back and forth / loop / once). Saved in `row.slider.speed` and
  `row.slider.mode`; the defaults (1×, back and forth) are not stored, so older notes and the saved shape of untouched sliders are
  unchanged.
- `calc.js`: `SPEEDS`, `MODES`, `sliderLimits()` keeps a valid speed / mode; `_limitsEl` builds the two selects and `apply()` passes
  them; `_startPlay` freezes `mode` and `speed` in the player and, in loop / once mode, starts from the low end when the value is
  already at the top; `_playTick` multiplies by `speed`; at the top, loop shows the top for one frame then jumps to the low end
  (`p.wrap`), once sets `p.done` and the tick stops it after `update()` (saved through `_stopPlay`). The ▶ title says what the mode
  does. `app.css`: `.row-limits .lim-sel`.
- Test: `calc.e2e.js` "a slider plays faster, loops, or plays once to the top and stops; the choices are saved": 0…5 step 1 at 4×
  once (4 → 5 then stops, saved 5; ▶ again goes 0,1,…,5 and stops), loop at 2× (0…5 then 0 again, still playing), reopening shows
  the choices, 1× back and forth saves `{ min, max, step }` only.
- Verified: unit tests 171 pass; the new test passed 3 runs in a row (12.2–12.4 s) next to the other two slider tests;
  `node tests/e2e/run.js a11y` passed (axe audits the open limits editor, now with the selects). Looked at the editor in light and
  dark (screenshot): one extra line under the fields, fits the row at the default width.
- Not verified: how the native `<select>` looks on macOS / Windows Chrome (checked in headless Chromium on Linux only); a screen
  reader reading the two selects (they have aria-labels "a: play speed", "a: how ▶ plays").

## 2026-12-13: e2e runs no longer depend on the hour (CI fix)

- CI failed on the 1.47.0 commit (ad460cb) in `queue.e2e.js`, "reorder … set a time": "a block at 11 PM comes last". It was not
  caused by that commit. The job ran at 21:45 UTC.
  - The test pins a block at 23:00. The unpinned blocks are scheduled from "now", so late in the evening one of them lands after
    23:00.
  - "classes and set-time blocks route the times" breaks the same way: it puts a block at now + 2 h, which wraps past midnight.
  - Reproduced locally with `TZ=Etc/GMT+5` (22:49 local): both tests failed.
- Fix: `tests/e2e/run.js` sets `TZ` to a fixed-offset zone where it is late morning, unless `TZ` is already set (`lateMorningZone`;
  see ARCHITECTURE "Time zone of the e2e run"). Checked that every UTC hour maps to 11:xx.
- Product behaviour unchanged. Placing a block after a pinned 11 PM block when the evening is full is what the planner should do.
- Files: `tests/e2e/run.js`, `docs/ARCHITECTURE.md`.
- Verified: `node tests/e2e/run.js queue` with no TZ (UTC 03:5x, so Etc/GMT-7, 11:5x local): 5/5 passed. Full run `AXE_PATH=… node tests/e2e/run.js` with no TZ: all 16 files passed (67 tests, about 11 min). Unit tests: 171 pass (unchanged).
- Not verified: the CI run itself until it reports (the next push).

## 2026-12-13: move a slider point from the keyboard (Inkwell 1.48.0)

- The keyboard route for 1.46.0's draggable points, and next-round item 1 of the report (Version 3).
  - With the graph focused, choose a point like `(a, b)` with ↑ ↓. It is announced with ". Enter picks it up to move it".
  - Enter picks it up. The arrows move its sliders by one step: the slider's own step, else the graph's minor grid step (0.5 at the
    default zoom). Each move is announced.
  - Enter puts it down and saves. Escape puts it back where it was. Tabbing away puts it down.
  - `(c, c^2)` moves only left and right, and ↑ says so.
- Files:
  - `lib/graph.js`: `_kbdStepY`, `_putDown`, `_grabKey`; `_key` (Enter picks up; keys go to `_grabKey` first); `_kbdSpot` (hint for
    points); blur listener; the dashed ring in `_drawKbd`.
  - `calc.js`: `onPointNudge` → `_nudgeSliders`; `_dragSliders` has an `exact` flag for the restore; the ⚙ help text.
  - `app.html`: `#graphKeys`.
  - `tests/e2e/graphkeys.e2e.js` (+1).
  - `manifest.json` 1.48.0, `README.md`, `docs/ARCHITECTURE.md`, `docs/PLAN.md`.
- Verified:
  - Unit tests 171 pass.
  - `AXE_PATH=… node tests/e2e/run.js graphkeys calc.e2e a11y`: all passed. The new test covers pick up, → and ↑ (read from the
    announcement, so it doesn't assume the grid step), Escape restoring a = 1 and b = 2 exactly, put down + save, and (c, c²) with
    step 1: ↑ refused, → gives "(2, 4)", Tab puts it down and saves c = 2.
- Not verified: with a real screen reader (the announcements go through the same polite live region as the rest of the trace).

## 2026-12-12: download tables as CSV (Inkwell 1.47.0)

- New note-menu item for calculator notes with a table: "Download table as CSV" ("…tables…" for more than one). Each table becomes a
  file, the other half of 1.39.0's import:
  - The header line holds the column names as you'd type them (`x1`, `y2 = x1^2 + a`).
  - Typed cells are written as typed; formula columns are written as their worked-out numbers; blank cells stay blank.
  - Fields are quoted per RFC 4180, with CRLF line ends and a byte order mark (so Excel reads ₁ and é as UTF-8).
  - Re-importing the file gives the same numbers: the header is skipped and the BOM stripped.
- Files:
  - `calc.js`: `hasTables`, `tablesCSV`.
  - `app.js`: `downloadTablesCSV`, `tablesItem` in both note menus.
  - `tests/e2e/table.e2e.js` (+1): records downloads by wrapping `HTMLAnchorElement.prototype.click` and reading the blob bytes. It
    checks two tables (formula column, blank cell, quoting), the toast, re-import, the singular label, and that the item is absent
    with no table.
  - `manifest.json` 1.47.0, `README.md`, `docs/ARCHITECTURE.md` ("CSV out"), `docs/PLAN.md`.
- Gotcha found in the test: `Response.text()` drops a leading BOM, so the test decodes the bytes with
  `TextDecoder('utf-8', { ignoreBOM: true })`.
- Verified:
  - Unit tests 171 pass.
  - `AXE_PATH=… node tests/e2e/run.js table.e2e calc.e2e notes a11y`: all passed.
- Not verified:
  - A real download to disk in Chrome, and Chrome's "download multiple files" prompt when there are several tables.
  - Opening the file in Excel or Sheets.

## 2026-12-12: drag a point whose coordinates are sliders (Inkwell 1.46.0)

- A point row like `(a, b)`, where a and b are sliders, can be dragged on the graph and the sliders follow. `(c, c^2)` moves c only, so
  the point slides along y = x². A soft ring marks the points that can be dragged. A slider with its own step snaps to it; otherwise
  values round to the graph's grid (0.1 at the default zoom). A fixed point like `(3, 1)` still pans the view.
- Files:
  - `calc.js`: `pointParts`, `plainName`, `update` (slider map, `item.drag`, `_pointDrags`), `_pointDragTargets`, `_dragSliders`,
    `_dragPoint` (`point` flag).
  - `lib/graph.js`: `_dragTargetAt`, `_move`, `_drawPoint` ring.
  - `tests/e2e/calc.e2e.js` (+1, and a `screenOf` helper).
  - `manifest.json` 1.46.0, `README.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/PLAN.md`.
- Verified:
  - Unit tests 171 pass.
  - e2e `calc.e2e`: all passed. The new test grabs (1, 2) and drops it at (3, −1) (a = 3, b = −1), drags (c, c²) to x = 2, snaps to
    step 1, checks that a fixed point pans the view, and checks the save.
  - `AXE_PATH=… node tests/e2e/run.js table.e2e graphkeys stats a11y resize`: all passed (6 files with ptable).
  - Screenshot check of the rings in light and dark.
- Not verified: dragging with touch on a real touchscreen (pointer events, same as the table points of 1.34.0).
- Not done:
  - Coordinates like `2a + 1` don't drag (see DECISIONS).
  - The graph's keyboard mode can't move a point; the sliders themselves are the keyboard route.

## 2026-12-12: slider play and limits (Inkwell 1.45.0)

- Sliders get a ▶ button: the value moves to one end of the range and back (5 s per crossing) and every row that uses it follows,
  until ▶ again, a drag on the slider, typing in the row, or another note. Several can play at once. The numbers at the ends open a
  limits editor (`0 ≤ n ≤ 10`, step 1; blank = automatic); with a step, dragging and playing go in whole steps.
- Fixed on the way:
  - The automatic range follows the value (±10, else ±the next round number), so after dragging 25 → 12 the range jumped from ±30
    to ±20. Dragging or playing now saves the range it had (`row.slider`).
  - Since 1.42.0, answers from the points-of-interest worker were thrown away if the rows had changed while it searched. While a
    slider moved, every answer was out of date, so the dots stayed where the curve had been. Answers are now used, minus dots of rows
    no longer drawn.
- Speed: contours use the coarse grid while a slider plays, as while panning. `a` under three heavy rows went from about 15 fps
  to a 16.7 ms median frame (p95 33 ms). `perf-play.js` is in the session scratchpad.
- Files:
  - `calc.js`: `PLAY_MS`, `PLAY_SVG`/`PAUSE_SVG`, `sliderLimits`, `row.slider` in `load`/`toJSON`, `_sliderBounds`, `_sliderValue`,
    `_keepRange`, `_slider`, `_fillSlider`, `_refreshRow`, `_openLimits`, `_limitsEl`, `togglePlay`, `isPlaying`, `_startPlay`,
    `_stopPlay`, `_stopAllPlay`, `_playTick`; `_renderExtra` updates a slider in place; `_textChanged` stops playing.
  - `lib/graph.js`: `setAnimating`, `_contourGrid`, `_requestPOIs`.
  - `app.css`: `.sl-*`, `.row-limits`.
  - `lib/mathlib.js`: the `?` example text.
  - Tests: `tests/e2e/calc.e2e.js` (+1), `tests/e2e/a11y.e2e.js` (audits a playing slider and the limits editor),
    `tests/graph-poi.test.js` (worker test updated to the new rule).
  - `manifest.json` 1.45.0, `README.md`, `docs/ARCHITECTURE.md` ("Sliders", the POI worker paragraph, saved data shape),
    `docs/DECISIONS.md`, `docs/PLAN.md`.
- Verified: unit tests 171 pass; full e2e `AXE_PATH=… node tests/e2e/run.js`: all passed, 16 files, 64 tests (incl. the axe audit of the
  new controls in light and dark).
- Not verified:
  - Play in Chrome's side panel on a real profile (e2e uses a tab).
  - With a screen reader: ▶ is a button whose label changes ("Play a" / "Pause a"), and the limits editor is a labelled group.
- Known:
  - An Undo toast shown while a slider plays refuses ("changed since"), because the playing row's text changes every frame.
  - Play speed and mode (once, loop) can't be changed.

## 2026-12-12: undo for deleted rows, tables and Clear all (Inkwell 1.44.0)

- Deleting an expression that had text, deleting a table, or **Clear all expressions** now shows a toast with **Undo** ("Expression
  deleted", "Table deleted", "All expressions cleared"). Undo puts the rows back exactly as they were (ids, text, table cells, colours,
  hidden state) and focuses the restored row. Removing an empty row with Backspace shows nothing. Undo is refused ("Can’t undo: the
  expressions changed since") once the rows were edited, another note was loaded, or anything else replaced the row list after the delete.
- Files: `calc.js` (`load` counts `_loads`; `deleteRow` and `clear` keep the previous `rows` array; new `_undoable(message, before,
  focusId)`), `app.js` (`onNotice` passes the toast options through), `tests/e2e/calc.e2e.js` (+1), `manifest.json` 1.44.0, `README.md`,
  `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/PLAN.md`.
- Also fixed here: the 1.43.0 commit had replaced, not kept, the headings of the 1.38.0–1.42.0 entries below (each new entry had been
  written over the previous heading line). The five headings were restored from git history (`git show <commit>:docs/PROGRESS.md`);
  the entries' text is unchanged.
- Verified: unit tests 171 pass; `AXE_PATH=… node tests/e2e/run.js calc.e2e table.e2e notes a11y`: all passed (5 files with ptable).
  The new e2e test deletes a text row, a table, and clears all, undoing each; then deletes a row, edits another, and checks Undo refuses.
- Not verified: the toast's Undo button with a screen reader (it is a normal `<button>` in the `role=status` toast).

## 2026-12-12: audio trace (Inkwell 1.43.0)

- With the graph focused, **T** turns tones on or off: each keyboard trace step then plays a short tone whose pitch follows y across the
  view (220 Hz at the bottom, 880 at the top) and whose stereo position follows x; above or below the view it is a buzzier tone at the
  edge pitch. **H** plays the chosen graph (or t-curve) left to right in two seconds. Saved in the app settings (`graphTones`), with a
  checkbox in the ⚙ panel. Next-round item 4.
- Files: `lib/graph.js` (`TONE_LO`/`TONE_HI`, `toneFrequency`, `tones`, `_audioContext`, `_voice`, `_tone`, `_playItem`, T/H keys),
  `calc.js` (`onTonesChange`, `setTones`, `.gs-tones` checkbox, help text), `app.js` (`graphTones` setting both ways), `app.html`
  (`#graphKeys`), `tests/e2e/graphkeys.e2e.js` (+1, with a recording AudioContext), `tests/graph-poi.test.js` (+1 `toneFrequency`),
  `manifest.json` 1.43.0, `README.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/PLAN.md`.
- Verified: unit tests 171 pass; `AXE_PATH=… node tests/e2e/run.js a11y calc.e2e graphkeys`: all passed.
- Not verified: how it sounds. The container has no audio; the test checks the scheduled frequencies, pans and gains through a stand-in
  `AudioContext`, not real output. Volume (gain 0.16–0.18) and tone length were chosen, not listened to.

## 2026-12-12: points of interest in a Worker (Inkwell 1.42.0)

- Finishes next-round item 1. The POI search (zeros, extrema, intersections) moved into `lib/poi.js` as the pure `InkPOI.compute` and runs
  in `lib/poi-worker.js`, which evaluates the rows itself. The page keeps the previous dots until the answer comes. With four heavy rows
  the worst redraw during and after a pan went from 296 ms to 24.5 ms (the search no longer runs on the page at all).
- Files: `lib/poi.js` (new), `lib/poi-worker.js` (new), `lib/graph.js` (`_computePOIs` delegates; `_requestPOIs`; `setItems` drops dots
  of removed rows; `bisect`/`golden` moved), `calc.js` (`POI_TIMEOUT`, `_poiSearcher`, `_postRows`, `searchPOIs` option), `app.html`
  (script tag), `tests/graph-poi.test.js` (+4), `manifest.json` 1.42.0, `docs/ARCHITECTURE.md` (new section, POI section renamed),
  `docs/DECISIONS.md`, `docs/PLAN.md`.
- Verified: unit tests 170 pass; full e2e `AXE_PATH=… node tests/e2e/run.js`: all passed, 16 files, 61 tests (every POI assertion now
  goes through the worker); probe `perf-pan2.js` (no page-side search during the pan) in the session scratchpad.
- Not verified: on a slow real laptop (numbers are from headless Chromium in a cloud container); the worker in Chrome's side panel
  specifically (e2e opens app.html in a tab; same extension origin, so the same rules should apply).
- Known: right after a view change the keyboard trace may use the previous search's points until the worker answers (ms to a few
  hundred ms with heavy rows).

## 2026-12-12: redraws reuse sampled curves (Inkwell 1.41.0)

- First step of next-round item 1 (heavy equations). Measured before changing anything: every pointer move over the graph re-renders,
  and every render resampled every function, contour, shaded region and t-curve. `GraphView._memo` now keeps those per item for the
  current view and size. Hover redraw with four heavy rows: median 24 ms → 1.4 ms (max 52 → 5). Panning unchanged (13 ms median).
- Found: the real freeze is the POI search after a pan or zoom settles (277 ms for those rows; the 60-term sum graph alone 115 ms).
  That is the next step (a Worker).
- Files: `lib/graph.js` (`_memos`, `_memo`, `_drawCurve`, `_drawImplicit`, `_drawRegion`, `_paramPoints` → `_sampleParam`),
  `manifest.json` 1.41.0, `docs/ARCHITECTURE.md` (new section), `docs/PLAN.md`.
- Verified: unit tests 166 pass; e2e `calc.e2e graphkeys stats fit table.e2e resize draw`: all passed (8 files with ptable). Timing probes
  (`perf-hover.js`, `perf-pan2.js`, `perf-poi.js`) are in the session scratchpad, not the repo; numbers are from headless Chromium here.

## 2026-12-12: the keyboard trace follows an equation's curve (Inkwell 1.40.0)

- ← → on an equation now walk along its curve by the minor grid step (was: jump between its points of interest), stopping at each of its
  points of interest on the way. ↓ onto an equation starts at its point nearest the last trace position. Goes round closed curves and
  straight through self-crossings (x² = y², a figure eight). Next-round item 2.
- Fixed on the way (since 1.22): POI keys held only x, so two points of interest of the same kind and rows at the same x (a circle and
  x² = y² meet at (2.121, ±2.121)) shared a key: pinning one pinned both, and the trace announced the wrong one. Keys now include y.
- Files: `lib/graph.js` (`_onCurve`, `_crossing`, `_tangent`, `_kbdStartCurve`, `_walkCurve`, `_kbdSpot` / `_kbdStart` / `_key` for
  implicit, POI key), `app.html` (`#graphKeys` text), `tests/e2e/graphkeys.e2e.js` (first test's equation part rewritten; +1 test),
  `manifest.json` 1.40.0, `README.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/PLAN.md`.
- Verified: probes on x² + y² = 9 (40 steps round, every POI once), x² = y² (through the origin both ways), the lemniscate
  (x²+y²)² = 8(x²−y²) (figure eight through the crossing); unit tests 166 pass; full e2e `AXE_PATH=… node tests/e2e/run.js`: all passed, 16 files, 61 tests.
- Known: Home/End do nothing on an equation; at a crossing reached by Page Up/Down (no direction yet) the walk leaves along the branch
  towards (+x, +y); curves whose gradient vanishes along the whole curve (like (x²+y²−1)³ = 0) can't be followed ("can’t be followed").

## 2026-12-12: import a data file into a table (Inkwell 1.39.0)

- Drop a `.csv`, `.tsv` or `.txt` file on the calculator: onto a typed table cell it fills from there (like a paste), anywhere else (rows or
  graph) it makes a new table. Note menu → **Import table from a file…** does the same with a file chooser (the keyboard route). Read
  locally with `file.text()`; nothing uploaded. Excel's byte order mark is stripped; a header line is skipped; 2 MB / 5000-line cap; a toast
  says "Table filled: 3 lines, 2 columns" or why nothing happened. From the new next-round plan in the session report.
- Files: `calc.js` (`MAX_IMPORT`, `onNotice` option, `importTable`, `importFile`, `_listenForFileDrops`), `app.js` (`onNotice: toast`,
  `importTableFile`, two menu entries), `app.css` (`.calc-pane.file-over`), `tests/e2e/table.e2e.js` (+1: drop on the last row → new table
  x₂/y₂ with BOM and header; drop a .tsv on a cell → fills from it and adds y₃; a .png on the graph → notice only; menu + file chooser →
  x₄/y₄; saved), `manifest.json` 1.39.0, `README.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/PLAN.md`.
- Verified: unit tests 166 pass; `AXE_PATH=… node tests/e2e/run.js table.e2e calc.e2e notes a11y`: all passed.
- Not verified: a real drag from the desktop (Finder/Explorer) into the Chrome side panel; the test dispatches `DragEvent`s with a
  `DataTransfer` built in the page, which exercises the same handlers but not the OS drag source. Whether Chrome lets a side panel receive a
  file drop at all was not checked on a real profile.

## 2026-12-12: parser audit fixes (Inkwell 1.38.0)

- Ran ~150 typed expressions through `InkMath` (script in the session scratchpad, not in the repo) and fixed what read wrongly:
  - `sin 2x`, `sin 2πx`, `ln 3x`, `cos ωt` were sin(2)·x etc. Now the bare argument of trig/log/exp runs on over the plain product
    (`RUN_ON`, `functionArgument`). This mattered most in the editor: MathQuill's `\sin2x` becomes the text `sin2x`.
  - `cos 60°` was cos(60)·° (≈ −0.95·0.017); now 0.5. The `deg` after a bare argument belongs to it.
  - `2E3` was an error (only `e` was read); superscripts other than ²/³ (`10⁻²`, `2¹⁰`) and vulgar fractions (`½`, `1¾`) were errors.
  - `round(-2.5)` was −2; now −3 (halves away from zero).
  - **Pre-existing bug found on the way:** `toLatex` joined `\pi` and a following letter (`2\pir`), an unknown command, so rows like
    `2 pi r` or `y = sin(2 pi x)` opened in the editor with **nothing** shown (the row still evaluated). Fixed with a space.
- Left as is (judged acceptable): `5 % 3` = 0.15 (% is percent), `50 + 10%` = 50.1, `1,000` is an error (comma separates arguments),
  `sin x (x+1)` = sin(x(x+1)) (`x(…)` is a product; unchanged from before).
- Files: `lib/mathlib.js` (`normalize` + `VULGAR`, number regex, `round`, `functionArgument` run-on + `degree`, `RUN_ON`, bare-builtin
  path calls `functionArgument`, `toLatexNode` implicit-product gap), `tests/mathlib.test.js` (+3), `tests/e2e/calc.e2e.js` (+1: rows with
  π before a letter open with content; `sin 2x` typed in the editor evaluates as sin(2x)), `manifest.json` 1.38.0, `README.md`,
  `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/PLAN.md`.
- Verified: unit tests 166 pass; `AXE_PATH=… node tests/e2e/run.js calc.e2e a11y graphkeys stats fit table.e2e`: all passed (7 files, ptable matched too).
- Not verified: every saved note in the wild. A row someone typed as `sin 2x` meaning sin(2)·x now graphs differently; that reading
  was almost certainly unintended, so no migration was added.

## 2026-12-12: fit over part of the data (Inkwell 1.37.0)

- `y_1 ~ m x_1 + b {x_1 < 10}` fits only the data points where the condition holds (any list of the data, chains like `{2 <= x_1 <= 4}`,
  linear and non-linear models). The fit shows "4 of 6 points". Before, a `{ }` on a fit was an error. Help example added.
  Next-round item 5, half: weights were not done (no clear notation; see DECISIONS).
- Files: `lib/mathlib.js` (`regress` keep/use, `fitKey` includes the restriction, `of` in the result, restriction check allows
  `regression`, EXAMPLES), `calc.js` (`_fitEl` chip `.fit-of`), `tests/mathlib.test.js` (+1, and one old assertion changed: `{x > 0}` on
  a fit now says "put a list in it" instead of "restriction only works…"), `tests/e2e/fit.e2e.js` (+1), `manifest.json` 1.37.0,
  `README.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/PLAN.md`.
- Verified: unit tests 163 pass; e2e `fit` all passed; editor round trip of `y_1 ~ m x_1 + b {x_1 < 5}` evaluates the same.

## 2026-12-12: random numbers with a reroll button (Inkwell 1.36.0)

- `random()`, `random(n)`, `randint(a, b)`, `randint(a, b, n)`. The numbers stay the same while you type (seeded per row by its id);
  the 🎲 button on the row rolls again (stores an integer `seed` on the row, saved with the note). Help example `randint(1, 6, 20)`.
  Finishes next-round item 7.
- Files: `lib/mathlib.js` (`BUILTINS` random/randint, `hashText`, `rand01`, `markRandom`, `scalarArg`, `usesRandom`, `compile` 'call',
  pass 2 of `evaluateRows`, EXAMPLES), `calc.js` (`load`/`toJSON` seed, `_rerollEl`, `_renderExtra`, `autoOperatorNames`), `app.css`
  (`.row-reroll`), `shared/icons.js` `dice` (synced to `lib/` and `timecheck/lib/` with `scripts/sync-shared.sh`),
  `tests/mathlib.test.js` (+1), `tests/e2e/calc.e2e.js` (+1; `openCalc` now returns the note id), `manifest.json` 1.36.0,
  `README.md`, `docs/ARCHITECTURE.md` (new section, saved calc shape), `docs/DECISIONS.md`, `docs/PLAN.md`.
- Verified: unit tests 162 pass; e2e `calc` all passed; screenshots of the button in light and dark checked.
- Not verified: statistical quality beyond mean/stdev of 5000 values and every die face turning up in 600 rolls (the hash is a
  murmur-style finaliser, fine for classroom use, not for anything that needs real randomness).
- Known: `random( )` shows MathQuill's empty-argument box inside the brackets, like any empty call.

## 2026-12-12: the graph from the keyboard and screen readers (Inkwell 1.35.0)

- The graph canvas is focusable (`role=application`, keys described by `#graphKeys`). ↑/↓ choose a curve or plot (and select its row,
  focus stays on the graph), ←/→ trace (graphs by the minor grid step, t-curves by t, points/bars/box plot values one by one), Page Up/Down
  or `[`/`]` jump between the item's points of interest, Home/End, +/− zoom, 0 home, Shift+arrows pan, Enter pins a label, Escape stops.
  Each step is spoken through a polite live region ("intersection with x² + y² = 9, (1.099, −2.791)") and drawn as a ring with a label.
  Next-round plan item 6.
- Fixed while testing (since 1.22): the minimum of `y = x^2 - 4` was labelled "(1.49 × 10⁻⁸, −4)" (golden-section noise). Snapping to 0
  is now 1e-7 × the view span (was 1e-12), and a merged y-intercept / zero keeps its exact 0.
- Files: `lib/graph.js` (`KBD_WORDS`, `POI_WORDS`, `BOX_PARTS`, `announce`, `_key`, `_kbdItems`, `_kbdItem`, `_kbdStart`, `_kbdSpot`,
  `_kbdEntries`, `_kbdStep`, `_summary`, `_rangeText`, `_onScreen`, `_centreOn`, `_nearestT`, `_drawKbd`, `_placed`; POI snapping/merge),
  `calc.js` (`onSelect(rowId, { keyboard })`, `_speakLabel`, `item.label`, `series[].label`, help panel section), `lib/mathlib.js`
  (`polar: true` on polar results), `app.html` (canvas attributes, `#graphKeys`), `app.css` (focus outline inset), `tests/e2e/graphkeys.e2e.js`
  (new, 2 tests), `manifest.json` 1.35.0, `README.md`, `docs/ARCHITECTURE.md` (new section), `docs/DECISIONS.md`, `docs/PLAN.md`.
- Verified: unit tests 161 pass; e2e `graphkeys` 2/2; full e2e run `AXE_PATH=… node tests/e2e/run.js`: all passed, 16 files, 56 tests
  (the run started before the ? panel text and the log-base change; `calc a11y graphkeys` were rerun after them, see the commit);
  screenshot of the trace ring and focus outline checked.
- Not verified: with a real screen reader (NVDA/VoiceOver/ChromeVox were not available here). The live region text and the
  `role=application` pass-through of arrow keys are standard, but how each reader voices "x²", "−" and "θ" was not heard.
- Known: equations are stepped by their points of interest only (no tracing along the contour); no audio tones (Desmos-style sonification).
- Also in 1.35.0 (next-round item 7, part): a log base that is an expression. Typing `\log_{x+1}(8)` in the editor gave an error
  ("Unexpected _"); `log_2.5(8)` silently gave −8 (log₂(.5)·8). `rewriteLogBase` in `lib/mathlib.js` fixes both; `toLatex` writes any
  base as a subscript. +1 unit test in `tests/mathlib.test.js` (round trip through the editor LaTeX for 5 bases). Unit tests: 161 pass.
- Dropped from item 7: "`typeset()` for `=` and `{ }` rows". `InkMath.typeset` is not called by the app (only by tests); the editor
  shows MathQuill. Nothing user-visible to fix.

## 2026-12-12: table columns: colours, lines, dragging points (Inkwell 1.34.0)

- Each y column of a table has a colour dot in its header. Clicking it opens a small panel: 6 colours, Points / Line / Points and line, and
  "Drag points on the graph". With dragging on, pressing a point of that column on the graph and moving it rewrites its x and y cells,
  rounded to the grid step (0.1 at the default zoom). Next-round plan item 4.
- Behaviour change: a table's second, third… y columns are now drawn in the next colours after the row's colour (they were all the row's
  colour, so two series couldn't be told apart). The e2e assertion for that moved from blue to green.
- Files: `lib/graph.js` (`pointDrag`, `_dragTargetAt`, `_dragSteps`, `_down`/`_move`/`_up`, `_drawPoints` series and lines), `calc.js`
  (`STYLES`, `columnLooks`, `stepText`, `_columnColor`, `_tableSeries`, `_dragPoint`, `_columnMenu`, header `.tbl-dot`, load/toJSON keep the
  new column fields), `app.css` (`.tbl-dot`, `.tbl-pop`, swatches, styles), `tests/e2e/table.e2e.js` (+1 test, 1 assertion changed),
  `manifest.json` 1.34.0, `README.md`, `docs/ARCHITECTURE.md` (Tables: "Column looks and dragging"), `docs/DECISIONS.md`, `docs/PLAN.md`.
- Verified: unit tests 160 pass; e2e `table.e2e calc stats a11y` (+ `ptable`, matched by the filter) all passed with `AXE_PATH` set;
  screenshots of the open panel in light and dark checked by eye (the panel was clipped at the panel edge in the first draft; now clamped).
- Not verified: dragging with touch or a pen on a real device (pointer events, should work, not run); dragging when the graph is zoomed so
  far that the step is ≥ 10 (only the 0.1 case is in the test).
- Known: dragging is mouse/touch only; the keyboard path is typing in the cells. A column with a formula can't be dragged (box disabled).

## 2026-12-12: copy the graph as an image (Inkwell 1.33.0)

- Calc notes' "…" menu has **Copy graph as image**: the same 2× PNG as "Download graph as PNG" (pinned point labels included), put on the
  clipboard for pasting into a document. Next-round item 3 ("save the graph as an image") turned out to be half done already: the
  download existed; copying was the missing half. SVG export was not added (would need a second renderer).
- Files: `app.js` (`copyGraphImage`, menu entries for normal and quick-calc notes), `tests/e2e/stats.e2e.js` (menu click, stubbed
  `navigator.clipboard.write`, PNG header 2× the canvas, toast), `manifest.json` 1.33.0, `README.md`, `docs/ARCHITECTURE.md`, `docs/PLAN.md`.
- Verified: e2e `stats` passes; unit tests unchanged (160).
- Not verified: pasting into a real document (headless Chromium can't read the clipboard).

## 2026-12-12: points of interest round 3 (Inkwell 1.32.0)

- Curves given by t (parametric and polar) now cross things: function graphs, equations, `x = c` rows, other t-curves and themselves
  (a figure eight gets a dot where it crosses; a rose `r = sin(3θ)` at the origin). A circle drawn twice (`{0 < t < 4π}`) gets none.
- Equations that cross themselves get an intersection dot there (`x^2 = y^2`, the folium's corner, the lemniscate's centre, a nodal cubic);
  cusps and isolated points don't.
- Fixed (since 1.22): a curve lying along an axis (`y = 0`, `x y = 0`) put a zero dot on every sample, up to 200 dots.
- Faster: the touch search skipped flat stretches (`sin(x y) = 0.5` did 48k pointless evaluations on each axis); the self-crossing
  Newton uses one 3×3 stencil per step and gives up early. `sin(x y) = 0.5` costs 36 ms (66 ms in the first draft of this change).
- Files: `lib/graph.js` (`_computePOIs`: `curves`, `crossCurves`, `saddle`, `scan`/`roots` zero runs, `touches` strict dip, `newton2` `keep`),
  `tests/graph-poi.test.js` (+3 tests), `manifest.json` 1.32.0, `README.md`, `docs/ARCHITECTURE.md`, `docs/PLAN.md`.
- Verified: unit tests 160 pass; e2e `calc a11y resize` all passed; probe of 12 equations and 8 t-curves checked by hand (output in
  this session's scratchpad, not kept).
- Checked: t-curves with jumps, `(tan(t), t) {-3<t<3}` and `(t, tan(t))` with `y = 1`: no false crossings at the jumps, the two real
  crossings at −3π/4 and π/4. Not verified: other wild curves; self-crossings at shallow angles below ~2° are missed (Hessian threshold).

## 2026-12-12: points of interest round 2 (Inkwell 1.31.0)

- Equations (`x^2 + y^2 = 4`, `y^2 = x^3 - x`, the folium) get **maximum / minimum dots at their top and bottom** (level points: ∂F/∂x = 0
  along the contour, Newton on (F, Fx), y'' = −Fxx/Fy). Singular points are skipped. Curves given by t get them too (y(t) turning round).
- **Tangent touches** count as intersections: function × function (`y = x^2` and `y = 2x - 1`), equation × function, equation × `x = c`,
  equation × equation (two circles touching at (1.2, 1.6), via Newton on (F, Fx·Hy − Fy·Hx)). Touching an axis (`sin(x) = cos(y)` at (π/2, 0)) is a zero.
- Equations crossing `x = c` rows get intersection dots (they had none).
- **One dot per place**: points within 3 px merge; the label lists every name (`maximum, y-intercept`) and the dot belongs to every curve it
  came from. Rounding noise below 1e-12 × the view span is shown as 0 (was `−1.11 × 10⁻¹⁶`).
- Pinned labels of nearby points no longer overlap (`_tag` tries below and to the left; `placed` list per frame).
- Points are not searched again while a drag or wheel zoom moves the view (kept from before, recomputed when it settles): equations can cost ~40 ms.
- Files: `lib/graph.js` (`_computePOIs` helpers `grad`, `pxDist`, `newton2`, `touches`, `segsOf`; `add` merging; `_visiblePOIs`; `_drawPOIs`;
  `_tag`), `tests/graph-poi.test.js` (+2 tests, helper reads `kinds`), `tests/e2e/calc.e2e.js` (two curve probes moved off points that now
  carry a dot), `manifest.json` 1.31.0, `README.md`, `docs/ARCHITECTURE.md` (POI section rewritten), `docs/DECISIONS.md`, `docs/PLAN.md`.
- Verified: unit tests 157 pass (`node --test tests/*.test.js timecheck/tests/planner.test.js`); e2e `calc a11y` all passed (with AXE_PATH);
  probe of 20 curves (circle, ellipse, nodal cubic, folium, lemniscate, sin(x)+cos(y)=0.5, touching pairs) all correct by hand;
  screenshots light and dark of two touching circles and a tangent line with pinned labels.
- Before this change the full e2e suite (15 files) passed on 7e023cf.
- Not verified: very steep or nearly flat equations at extreme zoom (the 1e-5 / 0.1 thresholds were tuned on curves of size ~1–10 at 40 px/unit);
  the cost on slow machines (measured 3–12 ms per equation here, 40 ms for `sin(x y) = 0.5`).
- Known limits: leftmost/rightmost points are not marked; self-intersections of one equation are not marked (only axis crossings there);
  param × anything intersections are still not searched.

## 2026-12-12: fitted values show ± their standard error (Inkwell 1.30.0)

- The fit card shows `m = 3.31429 ± 0.6`: one standard error from s²(JᵀJ)⁻¹ at the solution (Jacobian by central differences). Hidden for exact
  fits and when points = unknowns. `regression.params[].se` holds the value.
- Files: `lib/mathlib.js` (`regress`, result), `calc.js` (`_fitEl`), `app.css` (`.fit-se`), `manifest.json` (1.30.0), `tests/mathlib.test.js`
  (se of the hand-checked line), `tests/e2e/fit.e2e.js` (`m = 1.99 ± 0.06`, `b = 0.05 ± 0.2`), README, ARCHITECTURE, DECISIONS, PLAN.
- Verified: unit 155 pass; `node tests/e2e/run.js fit` 3/3; se(m) = 0.059722, se(b) = 0.198074 match the textbook formulas; screenshot of the
  fit card checked by eye.
- Not verified against another tool (no network to compare with e.g. a stats package); the formulas are the standard asymptotic ones.

## 2026-12-12: histograms, box plots, quartile, quantile (Inkwell 1.29.0)

- `histogram(L, w)` and `boxplot(L, y, h)` as rows of their own draw on the graph (bars aligned to multiples of w; box Q1–Q3, median, whiskers to
  1.5 IQR, outlier rings) and list their numbers under the row. `quartile(L, k)` (TI method) and `quantile(L, p)` (linear) are ordinary functions.
  The fit-to-data button and the automatic reveal include them, so `histogram` of exam scores (50–100) is on screen at once.
- Files: `lib/mathlib.js` (BUILTINS, `sortedNumbers`, `quartiles`, `niceWidth`, `statsPlot`, `case 'expr'`, EXAMPLES), `lib/graph.js`
  (`_drawHistogram`, `_drawBoxplot`, `_curveAt`, `_dataPoints`/`dataPoints`), `calc.js` (GRAPHABLE, `_statsEl`, reveal key, autoOperatorNames),
  `manifest.json` (1.29.0), `tests/mathlib.test.js` (+1), new `tests/e2e/stats.e2e.js`, README, ARCHITECTURE, DECISIONS, PLAN.
- Verified: unit 155 pass; `node tests/e2e/run.js calc a11y fit stats` all pass (with AXE_PATH); screenshots light/dark (a histogram
  of 20 scores and a box plot under it) checked by eye. quantile(S, 0.9) = 91.2 checked by hand (h = 17.1 → 91 + 0.1 × 2).
- First run of the e2e failed on my own threshold: the 28% fill over the grid is b − r ≈ 37, the test asked for 40; relaxed to 25 and b > g.

## 2026-12-12: table column formulas, y₂ = x₁² in a header (Inkwell 1.28.0)

- A column header can be a formula: `y1 = x1^2` (named: other rows can use y_2) or just `x1^2` / `2x1 + 1` (unnamed: plotted only). The column's
  cells become read-only and show the values (6 significant figures); sliders and fitted values in the formula update them live. Every column may
  be a formula: `t_1 = [0, 0.25...2.5]`, `h_1 = v t_1 - 4.9 t_1^2` makes a table from a range.
- Saved as a new optional field `formula` on the column (`calc.rows[].table.cols[].formula`); no key renamed. The typed cells are kept while there
  is a formula and come back if the header goes back to a plain name.
- `_renderTable` split: header vs `_renderTableBody`; `_fillComputed` after each evaluation refreshes values or rebuilds the lines (keeping the caret).
- Files: `lib/mathlib.js` (`tableColumns`, `readTableHeader`, `tableProblem`, `evaluate`), `calc.js`, `app.css`, `manifest.json` (1.28.0),
  `tests/mathlib.test.js` (+1), `tests/e2e/table.e2e.js` (+1), `tests/e2e/a11y.e2e.js` (formula column in the audited note), README, docs.
- Found while testing: `2x1` in a formula stayed `2x1` (= 2·x·1) because `\b` has no boundary between 2 and x; `readFormula` uses a lookbehind.
- Verified: unit 154 pass; `node tests/e2e/run.js table` 4/4 (+ptable), `a11y` pass (light and dark, with the computed cells), `fit` 3/3; screenshots
  of a projectile table (light/dark) checked by eye.
- Known: with two long formula headers the table scrolls sideways in the 360 px side panel (headers capped at 140 px; full text in the tooltip).

## 2026-12-12: fits, round 2: periodic models, residuals, fit-to-data; `a sin` no longer arcsin (Inkwell 1.27.0)

- **Periodic fits.** `y_1 ~ a sin(b x_1 + c) + d` only fitted when b happened to be near the plain LM starts (b = 4 or 0.02: R² 0.05 / 0.01).
  Now a least-squares periodogram (`periodogramPeaks`) gives starting frequencies for the unknown that sets each sin/cos rate; each start holds the
  frequency while fitting the rest, then frees it. Two frequencies get different peaks; ½× and 2× are tried when nothing fits (`cos(b x)²`).
  Early exits keep a 2000-point noisy fit at ~85 ms (it was ~950 ms with every start run). Details: ARCHITECTURE "Periodic models".
- **Plain values.** Fits that were right but odd (a = −2.5, b = −0.5, c = 49.27) are rewritten to the same curve with plain values (2.5, 0.5, 1)
  by `tidyPeriodic`: sign flips and whole/half periods, each kept only if the model is unchanged on the data and at 8 points between and beyond it.
- **Residuals.** A "residuals" button under a fit adds `e_1 = y_1 - (model)` below it (`InkMath.residualText`, `addResiduals`).
- **Fit to data.** A graph control (`data-graph=fit`, shown only when there are data points) frames all points (`Graph.fitPoints`).
- **Bug found while testing:** typing `a sin(…)` in the editor gave `asin(…)` = arcsin (`fromLatex` glued `a` + `sin`; MathQuill also drew it as
  one name because `asin acos atan` were in `autoOperatorNames`). Affected any `a sin`, `a cos`, `a tan` typed in the editor, fits included. Fixed in
  both places; stored text `asin(x)` still means arcsin.
- Files: `lib/mathlib.js`, `calc.js`, `lib/graph.js`, `app.css` (`.fit-resid`), `manifest.json` (1.27.0), `tests/mathlib.test.js` (+2 tests, more
  `fromLatex` cases), `tests/e2e/fit.e2e.js` (+1 test, typed in the editor), README, ARCHITECTURE, DECISIONS, PLAN.
- Verified: unit tests 153 pass; fuzz clean; `node tests/e2e/run.js calc table a11y resize fit` all pass except see below; screenshots
  (a 12-month temperature table, light and dark) checked by eye: sine through the points, `a sin` typeset with a gap, view framed.
- Note: the first run of `calc` failed "polar … theta" because `fromLatex` then also spaced `2\sin` → `2 sin`; narrowed to letters and subscripts,
  then `calc` and `fit` passed.
- Not verified: periodograms of very uneven x spacing beyond the 60-point random case; fits with more than 6 unknowns skip the tidy step.

## 2026-12-12: the gate covers other domains of a gated site (Timecheck 0.8.4)

- Pen test against the default site list, by domain: `youtube-nocookie.com/embed/<id>` (a full-page player for any video) and `youtubekids.com` were open
  while youtube.com was gated, and a list with only `twitter.com` left `x.com` open (or the reverse). Now `P.SITE_ALIASES` / `P.gateHosts` add those
  hosts to the gate with their site; `P.matchSite` maps them back, so the gate page names youtube.com and passes work.
- Found on the way: a redirect rule for a host without host permission is accepted but never fires. `timecheck/manifest.json` `host_permissions` gains
  `*://*.youtube-nocookie.com/*` and `*://*.youtubekids.com/*`; Settings → Save also requests aliases of newly added sites (`today.js`).
  The `key` is unchanged.
- Files: `timecheck/lib/planner.js`, `timecheck/planner-bg.js` (`syncGuardNow`, `gateOpenTabs`), `timecheck/today.js`, `timecheck/manifest.json` (0.8.4),
  `timecheck/tests/planner.test.js`, `tests/e2e/allow.e2e.js` (new test).
- Verified: unit tests 151 pass; `node tests/e2e/run.js allow` 2/2 in real Chromium (nocookie and kids redirect to the gate showing youtube.com; x.com
  gated; a pass for listed x.com lets x.com through while twitter.com stays gated; with only twitter.com listed, x.com is gated).
- Not verified: Chrome's behaviour when updating an installed Timecheck that gains host permissions (it normally disables the extension until the user
  accepts; Timecheck isn't published, so no installs are affected yet). Other alternate hosts for the defaults were reasoned about, not tried
  (the network here blocks them): `fb.watch`, `redd.it`, `instagr.am`, `t.co` redirect to the gated host; fxtwitter/vxtwitter-style front ends redirect browsers to x.com.

## 2026-12-12: regression rows, y₁ ~ m x₁ + b (Inkwell 1.26.0)

- `data ~ model` fits the model's undefined names by least squares: `y_1 ~ m x_1 + b` shows m, b and r², draws the line, and other rows can use m and b.
  Any model works (`y_1 ~ a e^(k x_1)`, `y_1 ~ a x_1^k`, `ln(y_1) ~ k x_1 + c`). Linear-in-the-unknowns models are solved exactly (QR), others by
  Levenberg–Marquardt from 5 starting points. Blank table cells are skipped. Details: ARCHITECTURE "Regression rows"; choices: DECISIONS 2026-12-12 (regression).
- Also: `mx_1` (what MathQuill produces for "m x₁") is now m·x_1 instead of one unknown name `mx_1` (`splitIdent`); this affected every row, not just fits.
  `zipN` (every list operation) has fast paths for 1 and 2 arguments: a 4-unknown sine fit to 200 points went from ~290 ms to ~70 ms.
- Help panel: new section "Fitting a table (adds sample data)": clicking `y_1 ~ m x_1 + b` with no x_1/y_1 yet adds a sample table first (`addExample`).
- Tables: pasting a block (from a spreadsheet: tabs and newlines; or `;`/`,`/space separated text) into a cell fills the grid from there, adding lines
  and columns; a header line of words is skipped; `2,5` is 2.5 when the separator is a tab or `;` (`_pasteBlock`, `_freeColumnName` in `calc.js`).
  e2e "pasting a block from a spreadsheet ..." in `table.e2e.js` (synthetic `ClipboardEvent` with a `DataTransfer`; a real OS clipboard paste was not tried).
- Files: `lib/mathlib.js` (`splitTilde`, regression branch in `parseRow`, `FIT_MEMO`/`memoFit`, `solveSquare`, `leastSquares`, `levenbergMarquardt`,
  `getFit`/`listsIn`/`fitKey`/`regress` in `evaluateRows`, `splitIdent`, `zipN`, `subst` now also visits a range's step `c`, `\sim` in LaTeX both ways,
  `∼` in `normalize`, typeset), `calc.js` (`_fitEl`, `addExample`, `addTable(sample)`), `app.css` (`.row-fit`, `.fit-item`), tests (4 unit tests, the
  examples test runs `_1` examples next to a table, new `tests/e2e/fit.e2e.js`, a11y note has a fit row), manifest 1.26.0, README.
- Verified: unit tests 151 pass; `node tests/e2e/run.js fit` 2/2; full e2e (with AXE_PATH) all passed, 48 tests in 14 files (run before the paste
  change; `node tests/e2e/run.js table` 3/3 after it); screenshots light/dark at 1100×760 checked by eye
  (table of 7 points, a line and an exponential fit, `a e^(7k)` using the fitted values). r² for the test line checked by hand (1 − 0.107/39.708).
- Not verified: fits that need good starting values (a sine with a frequency far from 1 can land in a local minimum: no frequency guess from the data);
  very large tables with nonlinear models (each refit is O(points × unknowns × iterations), memoised, but the first fit after an edit can take
  ~100 ms at 200 points); no residuals list (Desmos's e₁) and no parameter uncertainties.
- Left: residuals as a list, a frequency/phase guess for periodic models, fitting a restricted range of the data.

## 2026-12-12: calculator tables (Inkwell 1.25.0)

- Desmos-style tables: `+ Table` under the rows adds columns x₁, y₁; type values (Enter moves down), they are plotted as points, and every column is a
  list other rows can use (`mean(y_1)`, `slope(x_1, y_1)`). Add/remove/rename columns. Design and data shape: ARCHITECTURE "Tables", DECISIONS 2026-12-12.
- Files: `lib/mathlib.js` (table expansion in `evaluate`, `tableText`, old `evaluate` is now `evaluateRows`), `calc.js` (table rows, `addTable`,
  `_renderTable`, `_markTableError`, guards in `focusRow`/`_renumber`/MathQuill), `app.css`, `tests/mathlib.test.js`, new `tests/e2e/table.e2e.js`,
  `tests/e2e/a11y.e2e.js` (calculator note now has a table with a bad cell), manifest 1.25.0, README.
- Found by the a11y audit on the way: `.row-msg` (the error text under a calculator row) was #d9480f, 4.3:1 on white; now #c2410c (5.2:1). It was never
  audited before because the audited calculator note had no error row.
- Verified: unit tests 147 pass; `node tests/e2e/run.js table.e2e` 2/2; a11y passes; screenshots light/dark checked by eye.
- Not verified: very long tables (hundreds of lines: every keystroke re-evaluates all rows; the list cap is 10000 items); paste of a block of numbers from a
  spreadsheet into a cell (goes into one cell as text, no split); screen-reader use of the grid beyond axe's checks.
- Left: regression (`y_1 ~ m x_1 + b`), paste-to-fill, column formulas (`y_1 = x_1^2` as a header), per-column colours.

## 2026-12-12: "1 000" is an error, "50% of 80" works, help panel fits a narrow graph (Inkwell 1.24.1)

- `lib/mathlib.js` `tokenize`: a number right after a number throws (was implicit multiplication, so `1 000` gave 0); allowed after `^` for `sin^2 0.5`. `of` after `%` is `*`. New example `15% of 80` in the ? panel.
- `app.css` `.graph-settings`: `max-width: calc(100% - 64px)` so the settings and help panels don't cover the graph's buttons in a narrow (stacked) layout. Checked by screenshot at 520 px wide, light scheme.
- Verified: unit tests 146 pass (new test), fuzz at 4 extra seeds clean, `node tests/e2e/run.js calc` all pass.
- Not verified: whether MathQuill emits `\ ` (a typed space) between digits in a way that now errors where it used to multiply; no e2e for it.

## 2026-12-12: a ? panel of examples in the calculator (Inkwell 1.24.0)

- Why: the calculator now has many features (lists, stats, sums, curves, `mod`, `choose`, ...) with no in-app way to discover them. New `?` button under the wrench opens a panel of clickable examples; a click adds the example as a row. Details in ARCHITECTURE "The ? help panel".
- Files: `lib/mathlib.js` (`EXAMPLES`), `calc.js`, `app.css`, `tests/mathlib.test.js`, `tests/e2e/calc.e2e.js`, manifest 1.24.0.
- Verified: unit tests 145 pass; `node tests/e2e/run.js calc` all pass (new test: open, add an example, panels exclusive, Escape); screenshot of the dark scheme checked by eye. Not verified: light scheme visually, narrow-width layout, screen-reader reading of the panel.
- Known: `typeset()` returns null for rows with `=` or `{ }` (the editor doesn't use it for those), so the examples test does not assert typesetting.

## 2026-12-12: infix mod / choose, log2 / log10, nthroot (Inkwell 1.23.0)

- Found by probing ~95 typed inputs through `evaluate`: `log10(1000)` gave 1000 and `log2(8)` gave 2.41 (read as log times a number), `5 choose 2` / `7 mod 3` errored, `nthroot` did not exist, and `\sqrt[n]{x}` from the editor gave NaN for negative x. All fixed in `lib/mathlib.js` (details: ARCHITECTURE "Word operators and glued log bases").
- Files: `lib/mathlib.js`, `tests/mathlib.test.js` (new test), `tests/e2e/calc.e2e.js` (new scenario typing all five in the editor), manifest 1.23.0, docs.
- Verified: `node --test tests/*.test.js timecheck/tests/planner.test.js` 144 pass; `node tests/e2e/run.js calc` all pass.
- Same day: the typeset (MathML) row now writes `log(8, 2)` as log with a subscript 2 (it used to show `log(8, 2)`); asserted in the same unit test.
- Not done: `50% of 80`, `random()`, `log_{x+1}(8)`; `1 000` (space as thousands separator) still reads as 1 times 000 = 0.

## 2026-12-12: points of interest for implicit and parametric curves (Inkwell 1.22.0)

- Before, only function graphs `y = f(x)` got dots at zeros / extrema / intersections; circles, ellipses, polar and parametric curves got none. `lib/graph.js` `_computePOIs()` now also finds axis intercepts of `=` implicit rows, their intersections with function graphs, and axis crossings of param/polar rows (details in ARCHITECTURE, "Points of interest for implicit and parametric curves").
- Files: `lib/graph.js`, new `tests/graph-poi.test.js`, `manifest.json` (1.22.0), docs.
- Verified: `node --test tests/*.test.js timecheck/tests/planner.test.js` -> 141 pass (5 new). Screenshot with `x^2+y^2=9`, `y=x+1`, `(4cos(t),2sin(t))`, `r=2+2cos(theta)` shows dots at the expected axis crossings and the line/circle intersections. Not verified: dark scheme visually, performance with many rows beyond the 400 cap.
- Follow-up same day (still 1.22.0): implicit x implicit intersections added (circle x circle, circle x hyperbola; 2 more tests in `tests/graph-poi.test.js`, 143 unit tests). Not done: tangent touches, extrema of implicit curves.
- e2e: the new grey POI dots sit on axis crossings, which broke pixel probes in `tests/e2e/calc.e2e.js` (circle at (1, 0), cardioid (2, 0), `r = 2 sin(theta)` at (0, 2)) and a click on (-1, 0) that now picks the POI instead of the row. Tests now probe points a little round the curve (angle 0.3, 1.9 ...) and click off-axis. Full `node tests/e2e/run.js` (with AXE_PATH) passes.

## 2026-12-12: LaTeX \binom and floor/ceiling brackets (Inkwell 1.21.0)

- Found by probing 30 typical editor LaTeX strings through `fromLatex` + `evaluate`: everything worked except `\binom{5}{2}` (left as `\binom(5)(2)`) and `\lfloor x\rfloor` / `\lceil x\rceil` (became `lfloor xrfloor`). Fixed in `lib/mathlib.js` `fromLatex`.
- Verified: unit tests pass (new `editor LaTeX for binomials and floor / ceiling brackets`). Not verified: whether MathQuill itself emits these when typing (it does for `\binom` via `choose` in current builds as far as I know; not tested in the browser).

---

## 2026-12-12: the degree sign (Inkwell 1.20.0)

- `30°`, `sin(30°)` and `60 deg` errored ("Unexpected °"). Now `°` -> `deg`, a constant that is 1 in degree mode and π/180 in radian mode (so `sin(30°)` = 0.5 either way). Chosen over "always π/180" because in degree mode that gives a tiny angle (see DECISIONS).
- Files: `lib/mathlib.js` (normalize, CONSTANTS, compile `var`, `varML`, `latexVar`), tests, README, manifest 1.20.0. Verified: unit tests 135 pass.
- Full e2e at this commit (24e4d62): `node tests/e2e/run.js` all 12 files passed.
- Not verified: typing `°` in MathQuill itself (it is a plain character there; the LaTeX round trip is unit-tested).

---

## 2026-12-12: sin^2(x), cos^-1, log_2(8), atan2, and an accurate gamma (Inkwell 1.19.0)

- **Found by probing ~50 things a student types** (script run ad hoc; not committed): `sin^2(x)`, `sin^2 x`, `cos^-1(x)` and `log_2(8)` all errored ("Undefined variable sin"), `atan2(1,1)` was read as a point, and `gamma(5)` gave 23.9999981
  (the Lanczos coefficients were only good to about 1e-8, so `gamma(1)` was 0.9999999905).
- **Fixes:** see ARCHITECTURE "Textbook function notation". `gamma` is now exact for whole numbers and Stirling-with-shift otherwise (relative error under 1e-13 in the tests); poles at 0, -1, -2... are NaN (they used to be Infinity or garbage like -2.5e16).
- **Verified:** unit tests 134 pass (new: gamma accuracy, function powers/log bases, LaTeX round trips); `calc.e2e.js` passes with `sin^2(x)`, `cos^-1(0.5)`, `log_2(8)` typed in MathQuill; fuzz at 3 more seeds x 6000 rounds clean (atoms now include `log_2 atan2 sin^2`).
- **Not done / known:** `7 mod 3` infix (Desmos doesn't have it either), `5 choose 2` (word form; `nCr(5,2)` works), `log_{x+1}(8)` (only simple bases; use `log(8, x+1)`).

---

## 2026-12-12: slope / intercept / corr of two lists (Inkwell 1.18.0)

- `lib/mathlib.js` `fit()` + three raw builtins; `calc.js` `autoOperatorNames`; README; manifest 1.18.0. Hand-checked against the normal equations for X = 1..5, Y = [2.1, 3.9, 6.2, 7.8, 10.1] (slope 1.99, intercept 0.05, r = 19.9 / sqrt(10 x 39.708)).
- Verified: unit tests 131 pass (new `least-squares line` test). Eyeballed a screenshot of a calculator note with lists, a scatter plot, a filter, a comprehension and a mean line in light and dark (looked right; screenshots not kept).
- Full e2e after this change (and the comprehension one): `node tests/e2e/run.js` all 12 files passed.
- Not verified: typing these words in MathQuill (same autoOperatorNames path as `mean`, which is covered).

---

## 2026-12-12: list comprehensions `[n^2 for n = [1...5]]` (Inkwell 1.17.0)

- `lib/mathlib.js`: `comp` node (parser in `bracketBody`, walk/subst/simp/derive/compile/toML/toLatexNode), `for` word, `hasEqualsOutsideBrackets`, `fromLatex` keeps spaces around `for`; `calc.js` `autoOperatorNames`; README; manifest 1.17.0.
- Gotcha found while testing: `n^2 for n` parsed as `n^2 * for * n` (implicit multiplication swallowed the word), and a row `M = [n/2 for n = ...]` hit the "Only one =" check. Both fixed (see ARCHITECTURE "Comprehensions").
- Verified: unit tests 130 pass (new `lists: [body for n = list] ...`); fuzz at 3 more seeds x 6000 rounds with `for` added; `node tests/e2e/run.js calc` passes with a comprehension typed in MathQuill (`[n^2`, Right, `for n=L]` -> `[1, 4, 9, 16, 25]`).
- Not verified: the rest of the e2e files after this change (CI runs them).

---

## 2026-12-12: list filters `L[L > 2]` (Inkwell 1.16.0, same version)

- `lib/mathlib.js`: comparison tokens in the tokenizer (`< > <= >= !=`, and `≤ ≥ ≠` normalised), `{t:'filter'}` inside `[ ]`, `FILTER_OPS`, typeset/LaTeX for it. Docs: ARCHITECTURE "Filtering", README.
- Verified: `node --test tests/*.test.js timecheck/tests/planner.test.js` 129 pass (new `lists: L[L > 2] keeps the items where the test holds`, incl. LaTeX round trip); calculator fuzz at 3 more seeds x 6000 rounds clean.
- E2E: `node tests/e2e/run.js calc` passes with a filter typed in MathQuill (`L[L>3]` → `[4, 5]`). Not run: the other e2e files after this small change (CI does).

---

## 2026-12-12: lists in the calculator (Inkwell 1.16.0)

- **What:** list values (`[1, 2, 3]`, `[1...10]`, `[2, 4...20]`, `L[2]`, `L[1...3]`), whole-list arithmetic and functions, `total product length sort reverse join`, `mean/median/min/max/stdev…` of a list,
  `sum(L)`, scatter plots `(L, M)`. Details and the exact mechanics are in `docs/ARCHITECTURE.md` "Lists and statistics" (replaces the short "Statistics builtins" note, which said lists didn't exist).
- **Files:** `lib/mathlib.js` (tokenizer, `bracketBody`/`postfix`, `compile` ops with `BIN_OPS`/`zip`/`zipN`, `scalar` probe, `points` result, `toML`/`toLatexNode`/`fromLatex`, `format`),
  `lib/graph.js` (`_drawPoints`, `revealPoints`, hit test), `calc.js` (`GRAPHABLE`, icon, copy, `autoOperatorNames`, reveal call), tests, README, manifest 1.16.0.
- **Behaviour change to know about:** `\left[ \right]` from the editor used to be read as parentheses; now it is a list bracket. `sum(x)` with one argument used to say "needs (expression, variable, from, to)", now it is a list total
  (`sum(5)` says "total needs a list").
- **Verified:** `node --test tests/*.test.js timecheck/tests/planner.test.js` all pass (4 new mathlib tests; the calculator fuzz now includes `[ ] ... L= total sort length mean join`, also run at 6 other seeds x 6000 rounds, 0 failures);
  `node tests/e2e/run.js calc` passes including two new scenarios (typing `L=[1...5]`, `L[2]+total(L)`, `(L,L^2)` in MathQuill and reading the three dots off the canvas; an off-screen scatter plot is brought into view).
- **Full e2e after the change:** `AXE_PATH=... node tests/e2e/run.js` all 12 files passed (a11y, activities, advance, allow, breaks, calc, draw, link, notes, ptable, queue, resize).
- **Not verified:** CI for this commit; looks of the dots in dark mode beyond the row colour (same colour logic as other curves); very long lists (10,000 items) in the UI.
- **Left:** filtering `L[L > 2]`, comprehensions, lists in restrictions, histograms / tables / regression.

---

## 2026-12-12: calculator statistics words (Inkwell 1.15.0)

- **What:** `mean`, `median`, `stdev` (sample), `stdevp` (population), `variance` as variadic builtins in `lib/mathlib.js`; added to `calc.js` `autoOperatorNames`; README line; manifest 1.15.0.
  Chosen over real lists (see `docs/ARCHITECTURE.md` "Statistics builtins") because they need no new value type or parser syntax and cover the common stats-class use.
- **Verified:** `node --test tests/*.test.js timecheck/tests/planner.test.js` 124 pass (new unit test `statistics of the numbers given`); `node tests/e2e/run.js calc` 11/11 including the new
  `statistics words (mean, median, stdev) typed in the editor evaluate` (MathQuill typing, Enter between rows).
- **Not verified:** CI run of this commit.
- **Left:** real list values (`[1,2,3]`, indexing, elementwise maths, `sort`, `(L1, L2)` point plots) if wanted.

---

## 2026-12-07: axe audit also covers the task dialog and the blocks editor

- `tests/e2e/a11y.e2e.js` now opens `#taskDialog` (via the `button.icon-btn[title="Edit"]` on a list row) and `#blocksDialog` (`today.html#blocks`) and runs axe on each, light and dark. No violations, so no product change.
- Verified: `AXE_PATH=... node tests/e2e/run.js a11y` -> passes (34 s).
- Not covered by axe yet: the Appearance/settings sub-panels beyond the open settings dialog, Onitry's tkinter window (not a web page; axe can't see it).

---

## 2026-12-07: axe audit also covers the task dialog and the blocks editor

- `tests/e2e/a11y.e2e.js` now opens `#taskDialog` (via the `button.icon-btn[title="Edit"]` on a list row) and `#blocksDialog` (`today.html#blocks`) and runs axe on each, light and dark. No violations, so no product change.
- Verified: `AXE_PATH=... node tests/e2e/run.js a11y` -> passes (34 s).
- Not covered by axe: Onitry's tkinter window (not a web page).

---

## 2026-12-07: seeded fuzz of the Timecheck parsers

- Added `tests/fuzz-planner.test.js` (seeded LCG, 2000 random inputs each) for `InkPlan.parseSchedule`, `parseAllow`, `parseBackup`, `expandRange`, `domainOf`, `actKey`, `validCode`, `dateRanges`, `fromKey`, `minutesOfDay`, plus 2000 JSON-shaped junk backups through `parseBackup`. Requirement: never throw. An earlier ad hoc run of 30,000 inputs found nothing, so this is a regression guard, not a fix; no behaviour changed.
- Verified: `node --test tests/*.test.js timecheck/tests/planner.test.js` -> 123 pass, 0 fail (0.1 s for the new file).
- Not verified: CI run of this commit (the previous three pushes were still running when I wrote this).

---

## 2026-12-07: fuzzing the calculator, and a work budget for nested sums

- **Fuzz:** 4000 random rows (random atoms and operators, up to 5 per evaluation, evaluated at four points, LaTeX round-tripped) through `InkMath.evaluate/toLatex/fromLatex`:
  no uncaught exception and nothing over 500 ms. Now committed as `tests/fuzz.test.js` (seeded LCG, ~30 atoms and ~28 operator strings, 1500 rounds, 0.2 s); it also requires that anything thrown from a compiled row function is a `MathError`.
- **Found by reasoning, not the fuzz:** nested sums multiplied their term limits (`sum(sum(sum(...)))` with 1e5 each would freeze the page), so `MAX_WORK` = 2,000,000 terms per
  evaluation is shared by nested sums (`lib/mathlib.js`). Test: `sum(sum(1, j, 1, 5e4), i, 1, 5e4)` is an error, 100x100x100 is 1e6 and fine.
- **Verified:** `node --test tests/mathlib.test.js` 38 pass.


## 2026-12-07: Inkwell calc sums and products (Inkwell 1.14.0)

- **What:** `sum(n^2, n, 1, 10)` and `prod(...)`, also typed with Σ/Π boxes in the editor. Design in ARCHITECTURE "Sums and products". Files: `lib/mathlib.js` (parser, walk, subst, derive, simp,
  compile, toML, toLatexNode, fromLatex), `calc.js` (`autoCommands`), tests, README, manifest 1.14.0.
- **Verified:** whole suite after the change: unit 111 pass, e2e 12 files pass. `node --test tests/mathlib.test.js` 38 pass (4 new); `node tests/e2e/run.js calc` all pass (new scenario types `sum`, `n=1`, Up, `10`, Right, `n^2` and
  `prod`; results 385 and 120 on screen).
- **Not verified:** very long sums in a graph row (capped at 100000 terms, speed not measured).


## 2026-12-07: the gate could be bypassed with `reddit.com.`; fixed (Timecheck 0.8.3)

- **Found by:** reading the gate regex while looking for edge cases, then proving it in real Chromium: with the old pattern `^https?://([^/]*\.)?site([:/?#].*)?$`,
  `https://reddit.com./r/all` (trailing-dot hostname) and `https://me@reddit.com/` (user info) are not matched by the redirect rule, so a gated site opens. Separately, the
  allowed-site pattern matched `https://evil.com?.desmos.com/` and `https://desmos.com:pw@evil.com/` (the host is evil.com), so a crafted address got through an allowed site.
- **Fix:** `siteRegex(site)` in `timecheck/lib/planner.js`, used by `timecheck/planner-bg.js` (gate rules) and `allowRegex` (allowed sites). See ARCHITECTURE "The gate".
- **Tests:** `timecheck/tests/planner.test.js` (new test: 9 spellings gated, 10 look-alikes not, allow cases); `tests/e2e/allow.e2e.js` navigates to the spellings in real Chromium
  (it fails on the old code: stash the two files to see `https://reddit.com./r/all is reddit.com and stays gated`).
- **Verified:** unit 107 pass after this change; e2e allow passes.
- **Pen test afterwards:** 26 more spellings in real Chromium (list and result in ARCHITECTURE "Known limitations"); no further bypass of the domain rule found.
- **Not verified / left:** other bypasses are not ruled out: IP-address or alternate-host spellings of a site, sites reachable only through a proxy or cached copy (translate/AMP-style
  hosts), `http` URL in non-main frames (rules apply to `main_frame` only, on purpose), the Onitry side. A pen test of the gate against the list of default sites would be worth doing.


## 2026-12-07: accessibility audit, more states (Inkwell 1.13.2)

- **What:** `tests/e2e/a11y.e2e.js` now also audits Inkwell with the periodic table open and a drawing note open, and Timecheck's activity page. Found and fixed in the periodic table:
  118 element buttons whose label ("Hydrogen, atomic number 1") did not contain their visible text, and the atomic-number text (`.pt-z`) was 4.2:1 on dark category colours.
  The label is now `"1H Hydrogen"` (no space between number and symbol: tested with axe, `"1 H Hydrogen"` still fails the rule). `lib/ptable.js`, `app.css`.
- **Verified:** `node tests/e2e/run.js a11y ptable` pass (with `AXE_PATH` set). Whole suite: 12 e2e files pass, unit 106 pass.
- **Not verified:** the Appearance dialog, other Timecheck dialogs (break budget, class blocks), the Onitry window.


## 2026-12-07: accessibility audit of both extensions (Timecheck 0.8.2, Inkwell 1.13.1)

- **Found by axe-core (33 findings before, none after):** palette contrast (white on the dark Onitry green 3.37:1; Ocean dark 3.10; light Amber 3.64; accent text and danger red
  slightly under 4.5 elsewhere); `.course` chips 3.1:1; dropdown buttons (Type/Subject/About) whose `aria-label` did not contain their visible text; task checkboxes with only a
  `title`; no `<h1>` on app pages; the guide's heading skipped h2 and a table had an empty header cell; Inkwell's `#calcSplit` separator lacked `aria-valuenow`;
  calc row colour dots with an empty name.
- **Fixed:** `shared/palettes.js` (re-synced into `lib/` and `timecheck/lib/` with `sh scripts/sync-shared.sh`), `timecheck/today.css`, `shared/menu.js`, `timecheck/today.js`,
  `timecheck/today.html`, `app.html`, `app.css`, `app.js` (`ariaCalcSplit`), `calc.js`, `timecheck/docs.html`/`docs.css`, `timecheck/base.css` (`.sr-only`).
- **New tests:** `tests/e2e/a11y.e2e.js` (axe on 7 pages x light/dark; installed in CI: `npm install --no-save playwright axe-core`) and `tests/palettes.test.js` (12 tests).
- **Verified:** `node tests/e2e/run.js` all 12 files pass (with `AXE_PATH` set); unit 106 pass.
- **Follow-up, same day:** ran axe on the Timecheck planner and Inkwell with each of the other palettes (indigo, ocean, rose, amber, graphite) x light/dark: muted text
  (`--muted`) was 3.0-4.5:1 on tints, so `muted` is now `#5f5f5f` / `#a0a0a0` (gray) and `#62626e` / `#9a9aa8` (cool); the connect bar `<section>` got an `aria-label` (landmark).
  `tests/palettes.test.js` also checks muted on bg, surface, surface-2 and the accent tint; 0 findings across all palettes. The palette run was an ad hoc script, not in the e2e file.
- **Not verified:** pages in states the audit doesn't reach (open dialogs other than settings, the drawing editor, the periodic table, the guide's interactive tutorial);
  keyboard-only use and a real screen reader.


## 2026-12-07: Inkwell calc polar and parametric curves (Inkwell 1.13.0)

- **What:** `r = 1 + cos(theta)` and `(cos(t), sin(t))` are drawn as curves, with the range set by a `{ }` restriction. `theta` (or `θ`) is now a reserved name.
  Design in `docs/ARCHITECTURE.md` "Polar and parametric curves"; default range 0..2pi (DECISIONS). Files: `lib/mathlib.js`, `lib/graph.js` (`_paramPoints`,
  `_drawParam`, `_paramDistance`), `calc.js` (`GRAPHABLE`, `autoCommands`), tests, README, manifest 1.13.0.
- **Verified:** `node --test tests/mathlib.test.js` 34 pass (3 new); `node tests/e2e/run.js calc` all pass (new scenario: cardioid, circle, parabola piece on the real canvas,
  clicking selects the row, typing `theta` in the editor shows θ and draws `r=2sin(theta)`).
- **Found by the e2e:** the cardioid's (0, 1) is also on the unit circle row drawn later, so the colour check saw the circle; the test now uses a point only the cardioid has.
- **Also:** whole suite: unit 94 pass, e2e 11 files all pass.
- **Not verified:** very large ranges (6000 pi) sample coarsely (1600 steps), and no trace/hover readout for these curves.


## 2026-12-07: Inkwell calc restrictions `{ 0 < x < 2 }` (Inkwell 1.12.0)

- **What:** rows can end in `{conditions}` to limit a graph, function or equation (`y=x^2{0<x<2}`, `f(x)=1/x{x>0,x!=3}`, `x^2+y^2=4{y>=0}`).
  Design in `docs/ARCHITECTURE.md` "Restrictions". Files: `lib/mathlib.js` (`splitRestriction`, `parseRow`, `restriction`, `getFunc`, evaluate cases, `toLatex`,
  `fromLatex` brace mapping), `tests/mathlib.test.js` (+4 tests), `tests/e2e/calc.e2e.js` (new scenario with canvas pixel checks and typing in the editor), manifest 1.12.0.
- **Verified:** `node --test tests/mathlib.test.js` 31 pass; `node tests/e2e/run.js calc` 12/12 (new scenario: parabola only on 0..2, -1/x only for x>0, upper half circle, a typed `{x>1}` row).
- **Gotcha found:** typing `{` right after `x^2` puts it inside the exponent (cursor is in the superscript): `y=x^(2(0<x<2))`. Press the right arrow first, as in Desmos.
- **Also:** whole suite after the change: unit 91 pass, e2e 11 files all pass.
- **Not verified:** end-point markers (open and closed circles) do not exist.


## 2026-12-07: add earlier reflections to the journal (Timecheck 0.8.1, Inkwell 1.11.1)

- **What:** the one-journal change (2026-11-26) left reflections made earlier in per-activity notes, or lost when the journal note was deleted. ⚙ → Inkwell
  now has "Add earlier reflections to the journal": every reflection in `pl:activities` goes into the journal, oldest first, skipping any already there.
  Files: `background.js` (`appendToJournal` `dedupe`, `squash`), `timecheck/lib/inkwell.js` (`journal(..., {dedupe})`), `timecheck/today.js`
  (`sendToInkwell` returns the response; `addEarlierReflections`), `tests/e2e/link.e2e.js` (deletes the journal, presses the button, checks nothing is
  doubled, order, and pressing twice changes nothing; also dropped a second `#settingsBtn` click that the open dialog would block), docs.html, README.
- **Decision:** copy from `pl:activities` (structured, dated) rather than parse old Inkwell notes (free text, user-edited); non-destructive: old notes are left alone.
- **Verified:** `node tests/e2e/run.js link` passes.
- **Also:** unit tests 87 pass (`node --test tests/*.test.js timecheck/tests/planner.test.js`).
- **Not verified:** real browser with real older data.


## 2026-12-06: test automation on GitHub, and a flaw in the e2e runner

- **Flaw found:** `tests/e2e/run.js` only read its first filter argument, so `run.js queue breaks activities` ran only `queue`. Several "all passed"
  claims from earlier sessions that used several names covered only the first file. Fixed (any number of filters; the summary lists the files run;
  an unmatched filter is an error). Then ran every file for real in this session: queue, breaks, activities, advance, allow, link, notes, ptable,
  resize, calc, draw all pass.
- **What:** `.github/workflows/test.yml`: unit tests, and the full e2e suite on `ubuntu-latest` with `npx playwright install --with-deps chromium`
  (pushes to `claude/**` and `main`, and pull requests); `.gitignore` (`node_modules/`).
- **Verified:** see the next note once the first run finishes.

## 2026-12-06: equations and inequalities in the calculator (Inkwell 1.11.0)

- **Why:** the engine answered `x^2+y^2=1` with "Equations like this aren't supported yet". Circles, ellipses, `x = y^2` and shaded regions are basic
  Desmos behaviour.
- **What:** `lib/contour.js` (new), `lib/mathlib.js` (`splitRelation`, `relationRow`, `usesName`, `case 'implicit'`, relations in `toLatex`), `lib/graph.js`
  (`_drawImplicit`, `_drawRegion`, `_contourGrid`, hit-testing, coarser sampling while dragging/zooming), `calc.js` (`GRAPHABLE`), `app.html` (loads
  `contour.js`), tests, README.
- **Verified:** unit 87 pass (9 new contour tests incl. circle radius, poles, saddles, domain edges; 7 new relation tests). e2e `calc` 10/10: reads real canvas
  pixels (circle through 5 points and empty inside/outside, tinted above `y > x^2` and clear below, dashed boundary along the parabola, `x = y^2` points,
  `sin(x) = cos(y)` at (pi/2, 0)), the slider chip for `r`, clicking a curve selects its row, typing `x^2+y^2=4` in the editor. Looked at light and dark
  screenshots. Timing in node on a 250 x 160 grid: 3-13 ms per curve per frame at full detail.
- **Not verified:** a long pan with many equations on a slow machine; implicit curves in the PNG export and thumbnails beyond a visual check that
  they use the same `render`.
- **Limitations:** no points of interest (intersections) for implicit curves; no chained inequalities (`1 < x < 3`); no `>=`-style dashing difference
  beyond solid vs dashed; first-order click distance is inaccurate far from a curve (it only needs to be right within 10 px).

## 2026-11-26: Timecheck reflections go into one Inkwell note (`870a58d`)

- **What:** every reflection from Timecheck is appended to a single Inkwell note titled "Timecheck journal", under an `<h3>`
  for the day. Before, each activity had its own note.
- **Where:** `background.js` (`journalNote`, `appendToJournal`, `journalQueue`, messages `timecheck:journal`,
  `timecheck:journal-append`, `timecheck:open`; the old `timecheck:page`/`timecheck:append` handlers were removed),
  `timecheck/lib/inkwell.js` (`openJournal`, `journal`), `timecheck/today.js` (`sendToInkwell`, button "Open the journal in
  Inkwell"), `app.js` (strip only for notes with `timecheck.activityId`), docs/READMEs.
- **Verified:** unit 71 pass; e2e `link`, `activities`, `advance`, `allow` pass (the link test now covers two activities
  sharing one note and one day heading, recreation after deletion, and no strip on the journal).
- **Not verified:** nothing with real user data. Old per-activity notes are left as they are (no migration written).
- **Versions:** Timecheck 0.8.0, Inkwell 1.10.0.

## 2026-11-19: scalable periodic table, resizable calc graph (`82da8d3`)

- Periodic table scales (−/+, Ctrl+scroll, corner grip), persisted in `settings.ptable.scale`. Divider `#calcSplit` between
  the expression list and the graph, persisted in `settings.calcSplit`. Files: `lib/ptable.js`, `app.js`, `app.css`,
  `app.html`, `tests/e2e/resize.e2e.js`. Verified: e2e `resize` 3/3, `ptable`, `calc`, `draw`, `notes`.
- Mistake worth remembering: a test clicked a button that had become disabled and hung for 30 s; check `isDisabled` first.

## 2026-11-18: real math editor in calculator rows (`ff1f2b5`)

- **Why:** the earlier overlay (plain input plus a MathML preview with a fake caret) could not place the caret inside a
  numerator/denominator, hid brackets until closed, and hid `*` and `.`. Replaced by MathQuill, per row.
- **What:** `lib/vendor/` (jQuery, MathQuill, license notes); `InkMath.fromLatex` / `toLatex` in `lib/mathlib.js`;
  `CalcEditor._mountMq` etc. in `calc.js`; typeset switch moved into "Calc settings" (renamed from "Graph settings"); `x1`
  becomes the subscript variable `x_1` (`autoSubscriptNumerals`).
- **Verified:** unit 71 pass (new LaTeX round-trip tests); e2e `calc` 8/8.
- **Bugs found on the way:** opening a note rewrote stored text through the edit handler (fixed with the `active`/`silent`
  guards); `1/2x` parsed as `(1/2)x`, so denominators are bracketed (`isAtom`).
- **Not verified:** MathQuill behaviour with IME/composition input; very long rows on narrow panels.

## 2026-11-06: element and isotope functions in calc (`1c41172`)

`mass(Fe)`, `mass(Fe-56)`, `abundance`, `halflife`, `molar(H2O)` etc. (see ARCHITECTURE). Verified: unit tests
(`tests/mathlib.test.js`), e2e `calc`. Limitation: a variable named like an element symbol is shadowed inside these calls.

## 2026-11-04: floating periodic table (`11057b3`)

`lib/ptable.js`, `lib/elements.js` (generated from the `mendeleev` DB by `scripts/build-elements.py`), `tests/ptable.test.js`,
`tests/e2e/ptable.e2e.js`. Compact and full modes, search, quick-copy chips, isotope list, corners, persisted state.

## 2026-11-02 to 11-04: first typeset attempt, replaced on 11-18

`3e33f5d`, `06f5f97`, `f8835cd`: MathML preview with a caret marker, `/` auto-bracketing. Superseded by MathQuill. Kept in
history only; the code is gone.

## 2026-10-31: refinement phase

- `0dbc971`: first committed e2e suite (`tests/e2e/`), plus fixes it exposed (skip queued breaks over budget; break length
  keeps a hand-set value).
- `88cae3b`: "Time ran out on X. Did you finish it?" prompt (`meta.advancedFrom/advancedFocus`), time taken and on-task
  % on Done rows (`P.taskEffort`).
- `ef828e1`: visual pass (off-switch rows on phones, `f′(x)` typesetting, scrollbar on derivative results).
- `19b92eb`: code review fixes: allowed tabs no longer sent to the gate (`lastSites`/`lastAllow`), break budget caps
  length and `+5`, 5-try code lockout (`tryCode`), UI layout skips spent breaks, Clear keeps locked shapes.
- `0893b51`: docs sync. Timecheck 0.7.0, Inkwell 1.6.0.

## 2026-10-23 to 10-31: the plan "Timecheck + Inkwell redesign", phases 0-6

- **Phase 0** (`944cb22`): rename Onitry Plan to Timecheck, fixed extension ID via manifest `key`, backup/restore.
- **Phase 1** (`6537521`, `b52b902`): queue replaces the calendar; add row; stepper and menu shared components.
- **Phase 2** (`9cf3099`): breaks, break budget, off-switch code.
- **Phase 3** (`70d60de`): activities, suggestions, reflections, the Log.
- **Phase 4** (`a19cce9`, `417dfd3`, `541d4bf`): `shared/` + sync script + drift test; allowed pages (YouTube videos/sites
  let through the gate); Inkwell ↔ Timecheck link.
- **Calc** (`0cc905e`): derivatives, integrals, LaTeX-style typeset rows.
- **Phase 5** (`0f9871e`): crop images in notes (dialog; originals kept in `note.originals`) and in drawings.
- **Phase 6** (`70ac1fa`): right-click menus, layer steps, align/distribute, lock, flip, opacity, copy/paste in drawings.

## Before that (2026-10-07 to 10-22)

Inkwell notes/drawing/calc existed first; the planner started inside Inkwell ("Today", `42864bb`), was split into its own
extension "Onitry Plan" (`82117a9`), then got class blocks, a real alarm, an honest badge and unique gate-rule ids.

## Open items / ideas not done

- Migrate old per-activity Inkwell notes into the journal (not requested; they are untouched).
- Timecheck is not published anywhere; Inkwell has no store listing. Neither has been tested in a real long-lived browser
  profile with real data, only in Playwright Chromium.
- Show a full-width layout option for the calc graph (maximize) if users ask.
