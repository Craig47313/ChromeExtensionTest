# Work plan (living document)

What is being worked on now, what is queued, and why. Update it when a task starts or finishes. History lives in
`PROGRESS.md`; how things work lives in `ARCHITECTURE.md`. This file is the "what next".

Last updated: 2026-12-23.

## Now: launch before Christmas (user's direction, 2026-12-23)

The calculator is frozen: no new calculator features unless the user asks for one. The "compare with a TI-84" item is
dropped. Phase planes (planned 1.88) are cancelled.

1. Done: store builds (`scripts/build-store.js`), Timecheck without Onitry (edition flag), store screenshots, listing text
   and permission justifications (`docs/STORE.md`), privacy policy (`PRIVACY.md`), Inkwell guide page (1.88.0),
   Timecheck 0.9.0.
2. Done: launch checklist and marketing plan (Monitry repo, `docs/LAUNCH.md`). Done 2026-12-26: Inkwell and Timecheck
   pages on the Onitry website (`#/inkwell`, `#/timecheck` in the Monitry repo's `website/`), with screenshots from
   `scripts/store-shots.js`. Their download link is this repo's `main.zip`, so merge this branch to `main` before that
   site goes live.
3. **First thing after launch (user, 2026-12-26): Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z in the calculator.** Today `calc.js`
   has no undo history. The only undo is the toast's Undo after a row is deleted or the sheet is cleared (`_undoable`,
   one step, only if nothing changed since). MathQuill has no undo inside a field either. Plan: an undo stack of row
   snapshots in `CalcEditor` (texts, tables, slider settings; a typing burst coalesced into one step after about 500 ms,
   per note, kept in memory only), with Cmd+Z caught on the note when a field doesn't handle it itself. Test: type, add a
   row, delete one, edit a table cell, then undo and redo each.
   **Same priority (user, 2026-12-26): move calculator rows.** There is no reordering today. Plan: drag a row by its
   number/colour tab (`.calc-row` left gutter), with Alt+↑/↓ on a focused row for the keyboard. Reorder `this.rows`, then
   `update()` and `onChange()`; each move is an undo step. Rows are evaluated by definition, not by order, so moving one
   changes only its position (check that a slider's dependants don't care). e2e: drag row 3 above row 1, and Alt+↑.
   Also later (user): move Tones and other less-used settings out of the wrench panel into an "Advanced" panel opened
   from a button in it.
3a. Known bug, fix after launch (user report 2026-12-26): `y = ln(x)` stops at about y = −15 instead of running down to
   −∞ near x = 0, and has no intersection dot with `y = -20`. Cause: `_sampleCurve` in `lib/graph.js` samples one x per
   pixel column. The column left of 0 is NaN, so the last point is the first column right of 0 (x ≈ 3e-7 at that zoom,
   ln ≈ −15). Gaps are refined only between two finite samples (`Number.isFinite(ya) && Number.isFinite(yb)`), never
   between a finite sample and a NaN. Likely fix: when a finite sample borders a NaN, bisect toward the NaN side (about
   50 steps) to find the domain edge. If the value there runs off the screen, extend the line to the clamp. The same goes
   for `sqrt`, `log`, `x^0.5`, and `1/ln`-style edges. Points of interest (`lib/poi.js`) need the same edge for the
   crossing with `y = -20`. Add a unit or e2e check that ln(x)'s drawn path reaches the bottom of the view.
4. Known bug (user report 2026-12-26): a fit whose left side is the table's x column, such as `x_1 ~ m y_1 + b`, is drawn
   as y = m·x + b, not as x = m·y + b. `getFit` in `lib/mathlib.js` (the `curve` block after `r2`) always replaces the
   model's one list with x and returns a `graph` item. The numbers are right: with x 1, 2, 4, 6 and y 10, 9, 7.4, 6 it gives
   m = −1.2554 and b = 13.418, which match the formulas by hand. Only the line is wrong. Fix: when the model's list is the
   one plotted vertically (a table's y column, or a `y…` name while the left side is an `x…` name), return
   `{ kind: 'implicit', rel: '=', fn: (x, y) => x - f(y) }`, or nothing. Add a test for the drawn line.
5. After launch: watch the store reviews for rejections (permission wording is the usual cause); turn Onitry back on in a
   later Timecheck version once the user has tested the bridge (build without the edition overwrite).

## Before (calculator work, now finished)

1. Inkwell 1.87.0: integrals to ∞ redone (exp-sinh, centred; oscillating tails between zeros with Wynn's ε): ∫ x^−1.5
   from 1, ∫ sin x/x, ∫ cos x/(1 + x²), normal curves far from 0 now right; divergent ones say so. Done before it:
   Inkwell 1.86.0: `y'(2)` and `y''(2)` read a solution's slope and curvature (`y'(x)` draws it), `uppersum` and
   `lowersum` take each part's largest and smallest height (dot drawn where), and an integral or sum that cancels shows 0
   instead of 2 × 10⁻¹⁶. Done before it: Inkwell 1.85.0: second-order equations `y'' = f(x, y, y′)` with `y(a) = b` and
   `y'(a) = c` rows draw their solution (springs, pendulums). Done before it: Inkwell 1.84.0: the dot of `z = a + b i` drags when a and b are sliders, and stays on the graph at b = 0. Done
   before it: Inkwell 1.83.0: a complex result lists its polar form (r, θ; exact in radians, degrees in degree mode), and
   `cis(θ)`; `exp(a)!` and a Σ inside `[… for k = L]` come back from the editor as typed. Done before it: Inkwell 1.82.0: Riemann sums `leftsum`, `rightsum`, `midsum`, `trapsum(f, a, b, n)` (Δx and the integral listed, the
   rectangles or trapezoids drawn); integrals that don't settle (∫ 1/x from 0 to 1) say so instead of showing a wrong
   number. Done before it: 1.81.0, Euler's method `euler(X, n)` (steps listed and drawn, the solution beside it) and dragging the start
   of a solution when `y(a) = b` uses sliders. Done before it: 1.80.0, slope fields `dy/dx = f(x, y)` (also `y' =`) with solution curves `y(a) = b` and `y(2)` readouts;
   `x(y + 1) = 3` no longer lists one-variable "solutions". Done before it: 1.79.0, sums and products to ∞ (with π²/6 and ln 2 as exact forms), `d^2/dx^2` notation, constant limits
   worked out once, and two editor round-trip fixes found by fuzzing (`||Σ π||`, `log_{7b}(…)` with nested brackets).
   Done before it: 1.78.0, names students try (Desmos/TI list, matrix and vector functions) and unknown-function
   messages. Done before it: 1.77.0, `solve(…)` with complex coefficients, the TI-84's slope test and interval, ANOVA and F test, the
   editor's exponent-bracket fix. Done before it: 1.76.0, eigenvectors `eigvec(A)`
   and `diag`, and `solve(…)` of a polynomial lists complex solutions. Done before it: 1.75.0, what students type
   (`∛`, `[1..5]`, asinh/acosh/atanh, trunc, mode, iqr, seq, limit).
2. Earlier: see "Next round" below. Found and done
   outside the list: piecewise functions (1.51.0), probability distributions with the TI-84 names (1.52.0), χ² and F, braces
   read aloud (1.53.0), open and filled dots at piecewise boundaries (1.54.0), inverse χ², F, binomial and Poisson (1.55.0), tests and intervals (1.56.0), matrices (1.57.0), exact values beside decimals (1.58.0), primes, factoring and vectors (1.59.0), solutions under one-variable equations (1.60.0) and inequalities (1.61.0), limits (1.62.0; also fixed typed det(A)), exact lists and matrices (1.63.0), Taylor polynomials (1.64.0), complex solutions of polynomial equations (1.65.0), exact forms of quadratic surds like (3 − √5)/2 (1.66.0), polynomial solutions and inequalities at any size (1.67.0),
   derivatives of Taylor polynomials, tidier products, d/dx of a quotient, exact multiples of e (1.68.0), systems of
   equations with solve(…) (1.69.0), two-root exact forms and a system's solutions as dots (1.70.0), solutions remembered
   across evaluations and a restricted function's polynomial fix (1.71.0), complex numbers with i (1.72.0), complex lists
   and complex results drawn as dots (1.73.0), eigenvalues eig(A) (1.74.0).

## Next round (from the session report, Version 7, 2026-12-20; rough priority)

1. ~~Eigenvectors~~ done real-only in 1.76.0 (`eigvec(A)`, `diag`); complex ones wait for complex matrices (item 3).
2. ~~Polar form of complex numbers~~ done in 1.83.0 (r and θ under a complex result; `cis(θ)`); ~~drag a complex dot~~
   done in 1.84.0 (one value with sliders; a complex list's dots stay fixed).
3. Complex `solve(…)` and complex matrices. ~~One polynomial equation's complex solutions~~ done in 1.76.0
   (`solve(z^3 = 1)`); ~~complex coefficients~~ done in 1.77.0 (`solve(z^3 = -8i)`). Left: complex matrices
   `[[1, i], [0, 1]]`.
4. Solve rows in a worker while a slider plays (carried over; item 4 below).
5. Open and filled dots on parametric and implicit piecewise rows (carried over).
5b. (1.79.0 follow-ups) ~~Slope fields~~ done in 1.80.0; ~~Euler's method~~ and ~~a draggable start~~ done in 1.81.0.
   Riemann sums done in 1.82.0 (upper and lower sums left: they need each part's max and min). Next for fields:
   systems / phase planes (dx/dt, dy/dt); ~~second order y″~~ done in 1.85.0 (a y′(X) readout and a phase
   picture left); complex sums
   to ∞; a Fourier series to ∞ (conditionally convergent, Σ sin(nx)/n) settles too slowly today — would need averaging
   (Cesàro) or Euler's transform on irregular signs; Σ 1/(n ln² n) likewise.
6. Need a person or a decision: weighted fits (a notation); a real screen reader (the complex results' labels, "3 + 4i, at
   (3, 4)", were checked as text, not heard); a slow school laptop; Timecheck 0.8.4's prompt on a real
   profile; Onitry token measurements and launch decisions.

## Previous round (from the session report, Version 6, 2026-12-13; rough priority)

1. ~~Systems of equations~~ done in 1.69.0 as `solve(2x + y = 5, x − y = 1)` (exact when linear, Newton for curves).
   Follow-ups: ~~draw a system's solutions as dots when the unknowns are x and y~~ done in 1.70.0; solve rows in a worker
   (item 4).
2. ~~Calculus on Taylor polynomials~~ done in 1.68.0 (d/dx taylor(…), T′(x); e in coefficients).
3. ~~More exact forms: two roots~~ done in 1.70.0 (cos 15° = (√2 + √6)/4). Multiples of e done in 1.68.0.
4. Solve rows in a worker while a slider plays. 1.71.0 remembers solutions by what the row reads, so only rows that read
   the playing slider are solved each frame (3–14 ms each); those would need the worker.
5. ~~Arithmetic with i~~ done in 1.72.0 (a second compiler, `compileC`; real, imag, conj, arg; curves where real).
   Follow-ups: ~~complex values drawn as points; complex lists~~ done in 1.73.0 (flat lists; dots not dragged); complex
   solve(…); complex matrices.
6. Open and filled dots on parametric and implicit piecewise rows.
7. Weighted fits (waiting on a notation); a real screen reader; a slow school laptop; Timecheck 0.8.4's
   prompt on a real profile; Onitry token measurements and launch decisions. **Need a person or a decision.**

## Earlier round (from the session report, Version 3, 2026-12-12)

1. ~~Move a draggable point from the keyboard~~ done in 1.48.0 (Enter picks it up, arrows move it, Escape puts it back).
2. ~~Drag points whose coordinates are expressions~~ done in 1.50.0 (`(2a + 1, −b)`, `(c^2, 3)`, `(a + b, b)`, through other rows).
3. ~~Slider speed and play once / loop~~ done in 1.49.0 (¼×–4×, back and forth / loop / once, in the limits editor).
4. Weighted fits: waiting on a notation (see DECISIONS, "2026-12-12: fits over part of the data; no weights yet").
5. Hear the graph with a real screen reader (NVDA / VoiceOver), including ▶ and the limits editor; listen to the tones. **Needs a person.**
6. Heavy equations and a playing slider on a slow school laptop. **Needs a person.**
7. Timecheck 0.8.4: check Chrome's prompt for the two new host permissions on a real profile updated from 0.8.3 (**needs a person**).
8. Store listing prep for Inkwell and Timecheck. **Needs the user's go-ahead** before anything is published.

Previous round (done): heavy equations off the main thread (1.41, 1.42), trace along an equation's curve (1.40), drop a .csv (1.39),
audio trace (1.43); also undo for deletes (1.44), slider play and limits (1.45), slider points (1.46), CSV out (1.47).
Earlier round: points of interest round 3 (1.32), copy graph as image (1.33), table colours/lines/drag (1.34), graph from the keyboard
(1.35), small parser gaps (1.35, 1.36, 1.38), fit over part of the data (1.37).

## Done this session (2026-12-12), newest first

- 1.78.0: `stats`, `unique`, `var`, `varp`, `cov`, `covp`, `spearman`, `mad`, `count`, `rank`, `nullspace`, `proj`, TI
  spellings (`sgn`, `fPart`, `iPart`, `fnInt`); a misspelt function name says so and suggests the nearest.

- 1.77.0: `solve(…)` of a polynomial with complex coefficients (`solve(z^2 = i)`, `solve(z^3 = -8i)`), each root listed;
  `linregttest`, `linregtint`, `anova`, `ftest`; an exponent such as `(x+1)(x-1)` keeps its brackets from the editor.

- 1.76.0: `eigvec(A)` (eigenvectors as columns, whole numbers where they can be; defective and complex cases are errors),
  `diag(L)` / `diag(A)`; `eig` of a constant matrix with real eigenvalues now mixes with matrices in one row.
- 1.75.0: what students type: `∛`, `[1..5]`, asinh/acosh/atanh (arcsinh, arsinh…), trunc, mode, iqr, seq, limit.

- 1.74.0: `eig(A)`: eigenvalues of a real square matrix (Hessenberg QR), complex ones as dots; exact forms of complex list
  items.
- 1.73.0: complex lists (`[e^(2πik/5) for k = [1...5]]`, `|R|`, `R^5`, `product(R)`, `mean`, `R[2]`); a complex result is
  a dot at (re, im) on the graph, read in the keyboard trace as "3 + 4i, at (3, 4)"; `SETTLE` 1e-14.
- 1.72.0: complex numbers: `(1 + 2i)(3 − i)`, `e^(iπ)` = −1, `|z|`, `arg`, `real`, `imag`, `conj`; complex definitions and
  function arguments; curves and equations where the value is real (`|x + iy| = 2`); exact forms (1/2 + √3/2 i). Editor
  round-trip fixes found by fuzzing: `exp(10)^e`, `(y) = 3x`, `normalpdf` inside ∫.
- 1.71.0: solutions remembered by what a row reads; restricted functions not solved as polynomials; typed exponents
  stay whole (e^{kx}); new fuzz test.

- 1.69.0: `solve(eq, eq, …)`: systems of up to 6 equations, exact when linear, Newton for curves, exact forms; the editor no longer shows sqrt(x) = y as s·q·r·t.

- 1.68.0: d/dx taylor(…) and T′(x); 6x(x² + 1)², x²/2, no ln(e); d/dx 1/x is −1/x² (was 0), also typed in the editor; exact e, e/2.
- Session report republished as Version 7 (1.68–1.74 and the fuzzing audit, new plan) on 2026-12-20; same link.
- Session report republished as Version 6 (1.61–1.67, new plan).
- 1.67.0: polynomial solutions and inequality pieces from the roots, at any size (x² = 10¹⁴).
- 1.66.0: exact forms (p + r√s)/q: (1 + √5)/2, √2 − 1.
- 1.65.0: complex solutions of polynomial equations (x = −1 ± 2i).

- 1.51.0: piecewise functions `{x < 0: -x, x^2}`; jumps (and floor) drawn without a vertical line; no points of interest at jumps.
- 1.52.0: probability distributions (normalpdf/cdf, invNorm, binompdf/cdf, poissonpdf/cdf, geometpdf/cdf, tpdf/tcdf, invT, erf), accurate for big n and df.
- 1.53.0: chisqpdf/chisqcdf, Fpdf/Fcdf; right tails of t by symmetry; piecewise rows and restrictions named in words for the graph's keyboard trace; a shaded-area example.
- 1.54.0: open and filled dots where a piecewise curve jumps or ends at a condition's boundary; no points of interest at holes.
- 1.54.1: no points of interest at a hole when a grid sample lands exactly on it.
- 1.55.0: invChisq, invF, invBinom, invPoisson (critical values without a table).
- 1.56.0: tests and intervals (ttest, ztest, proptest, chisqgof, tinterval, zinterval, propinterval); typing intercept / product no longer makes ∫ / Π.
- 1.57.0: matrices (`[[1, 2], [3, 4]]`, products, det, inv, rref, powers, chisqtest); sum/prod of lists fixed.
- 1.58.0: exact values beside decimals (= √3/2, = 3π/4, = 13/21).
- 1.59.0: isprime, factor (360 = 2³ · 3² · 5), divisors, primes; dot, cross, norm, unit, angle.
- 1.60.0: an equation in x alone (or y alone) lists its real solutions under the row, with exact forms.
- 1.61.0: an inequality in x alone shows where it holds (−2 < x < 2; x ≤ −√2 or x ≥ √2).
- 1.64.0: `taylor(f, x, a, n)`: Taylor polynomials, drawn and written out with exact coefficients (Taylor-mode arithmetic).
- 1.63.0: exact copies of lists and matrices ([1/3, 2/3]; rref and inv grids in fractions); every help example checked through the real editor.
- 1.62.0: limits `lim(f, x, a[, ±1])`, numerically (Wynn ε), with why there is none; typed `det(A)` / `dim(A)` work again (broken since 1.57.0).
- Session report republished as Version 5 (1.55–1.60, new plan).
- 1.50.0: drag a point whose coordinates are expressions of sliders (solved for the slider while dragging).
- 1.49.0: slider speed (¼×–4×) and how ▶ plays (back and forth, loop, once), saved in `row.slider`.
- e2e runs pinned to a late-morning time zone: the Timecheck queue tests failed in CI after 21:00 UTC (1.47's red run).

- 1.48.0: a slider point moves from the keyboard (Enter picks it up, arrows, Enter / Escape).
- Session report republished (Version 3): 1.40–1.47, new screenshot of sliders and points, new next-round plan.
- 1.47.0: Download table(s) as CSV in the note menu (formula columns worked out; imports back).
- 1.46.0: drag a point whose coordinates are sliders: (a, b) moves both, (c, c²) rides its curve; the slider's step snaps.
- 1.45.0: slider ▶ play (back and forth), editable limits and step, ranges stay put after a drag; dots follow a moving slider.
- 1.44.0: Undo (in the toast) after deleting an expression or table, or Clear all.
- 1.43.0: audio trace: T turns on a tone per keyboard step (pitch follows y, pan follows x), H plays the chosen curve.
- 1.42.0: the points-of-interest search runs in a Worker: no freeze after a pan or zoom (worst redraw 296 ms → 25 ms).
- 1.41.0: graph redraws (hover, keyboard trace, selection) reuse the sampled curves: 24 ms → 1.4 ms with heavy rows.
- 1.40.0: ← → follow an equation's curve (round a circle, straight through crossings), stopping at its points of interest.
- 1.39.0: drop a .csv / .tsv / .txt file on the calculator, or Import table from a file… in the note menu.
- 1.38.0: parser audit fixes: `sin 2x` = sin(2x), `cos 60°` = 0.5, `2E3`, superscripts and `½`, `round(-2.5)` = −3; rows like `2 pi r` no longer open blank in the editor.
- 1.37.0: fit over part of the data, `y_1 ~ m x_1 + b {x_1 < 10}` ("4 of 6 points").
- 1.36.0: `random()`, `randint()` with a 🎲 reroll button (seeded per row, stable while typing).
- 1.35.0: the graph from the keyboard and screen readers (↑↓ choose, ←→ trace, Page Up/Down points of interest, live region); log bases like `log_{x+1}(8)` and `log_2.5(8)`.
- 1.34.0: table columns: colour dot, points / line / both, drag points on the graph (cells follow, 0.1 grid).
- 1.33.0: Copy graph as image (calc note menu).
- 1.32.0: points of interest round 3: t-curves cross everything and themselves, equations' self-crossings; `y = 0` no longer gets 200 zero dots.
- Session report artifact (screenshots, test results, next-round plan) published privately to the user's claude.ai account.

- 1.31.0: points of interest round 2: top/bottom of equations and t-curves, tangent touches, `x = c` × equation, one dot per place with every name.

- 1.30.0: fitted values show ± one standard error.
- 1.29.0: `histogram(L, w)`, `boxplot(L)`, `quartile`, `quantile`; drawn, picked, framed by fit-to-data.
- 1.28.0: table column formulas (`y1 = x1^2` or `x1^2` in a header; read-only computed cells; saved as `formula`).
- 1.27.0: periodic fits (frequency from a periodogram, tidy values), residuals button, fit-to-data button; typing `a sin` no longer gives arcsin.
- Timecheck 0.8.4: the gate covers youtube-nocookie.com, youtubekids.com and x.com/twitter.com with their site (needed host permissions).
- 1.26.0: regression rows `y_1 ~ m x_1 + b` (exact for linear models, Levenberg–Marquardt otherwise), `mx_1` reads as m·x_1, faster list maths,
  paste a spreadsheet block into a table.
- 1.25.0: calculator tables (`+ Table`; columns are lists, plotted as points). Error-text contrast fixed on the way.
- 1.24.1: `1 000` is an error (was 0), `50% of 80`, panels fit a narrow graph.
- 1.24.0: `?` panel of clickable examples (`InkMath.EXAMPLES`, each one tested).
- 1.23.0: `7 mod 3`, `5 choose 2`, `log2(8)` / `log10(x)` (were wrong), `nthroot`, `\sqrt[n]{x}`, log base typeset as a subscript.
- 1.22.0: points of interest on implicit and parametric curves, and between two equations.
- 1.15.0 to 1.21.0: statistics, lists, filters, comprehensions, `fit`, `sin^2(x)`, `log_2`, degrees `°`, `gamma` accuracy, `\binom`, floor/ceil.
