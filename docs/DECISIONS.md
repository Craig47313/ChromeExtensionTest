# Decisions (why things are the way they are)

Rule: see `CLAUDE.md`. Add an entry when you choose between approaches. Format: decision, reason, rejected alternatives.

## Timecheck without Onitry: one source and an edition flag, switched by the store build (2026-12-23)

- Chosen: `timecheck/lib/edition.js` sets `TC_EDITION`; the source says `{ onitry: true }` and `scripts/build-store.js`
  writes `{ onitry: false, store: true }` into the package. Code and pages read `TC_ONITRY` (stub bridge, forced-off
  setting, `data-onitry` hidden by CSS, `withOnitry` texts). The manifest edits (no `key`, `nativeMessaging`, localhost) are
  done by the build too.
- Why: the user wants to publish Timecheck before the Onitry link is tested, without losing it. One source means every fix
  lands in both; the unit test and an e2e run against the build keep the store variant honest.
- Rejected: deleting Onitry code from the source (loses the feature, and it has to come back later); a separate folder or
  branch (two copies drift); a user setting "hide Onitry" (the manifest would still ask for native messaging and localhost,
  which the store review asks to justify).

## Store build drops the manifest `key`; Inkwell gets Timecheck's store ID at build time (2026-12-23)

- Chosen: strip `key`, upload Timecheck first, then `build-store.js --timecheck-id <store ID>` for Inkwell.
- Why: there is no private key (`.pem`) in the repo for the development ID, so the store gives a new ID either way, and the
  hardcoded ID in Inkwell (`app.js`, `background.js`, `externally_connectable`) must match it. A build-time rewrite keeps the
  development ID in the source, where the e2e tests and the Onitry native host rely on it.
- Rejected: uploading with `key` (the store can't keep an ID without the matching private key); making Inkwell discover
  Timecheck's ID at runtime (needs `management` permission or a hello in the other direction; more surface for review).

## Store build seeds general subjects and tasks (`store: true`) (2026-12-23)

- Chosen: `STORE_COURSES` and four general first-run tasks in the store build; the developer's own courses and projects
  stay the default in the source.
- Why: the source seeds came from the developer's journal (ISAK, Kaggle, "Work on Onitry", internship emails), which
  would be odd and a little personal for strangers. The source keeps them so the existing e2e tests and the developer's
  profile are unchanged.

## Inkwell guide as a page in the extension, sharing Timecheck's guide styles (1.88.0)

- Chosen: `guide.html` in the package, opened in a tab from ⋯ and the calculator's ?, styled by `shared/docs.css`, with
  "Open in a calculator" buttons that make real notes.
- Why: Inkwell had grown far past what the ? panel and the README show, and the store version can't link to the README
  usefully. A page inside the extension works offline, needs no website and no network call, and matches Timecheck's
  guide. Every example is checked by a unit test, so the guide can't promise something the calculator refuses.
- Rejected: a hosted website (needs a domain and deploy first, and a network request to read); growing the ? panel
  (already long, narrow).

## 12-hour schedule text (0.9.0)

- Chosen: in `parseSchedule`, a morning time that would go backwards within a day becomes p.m.
- Why: school timetables are written `1:00-2:20`; reading that as 1 AM silently broke the day (found in a screenshot).
- Rejected: requiring 24-hour times (people paste what their school gives them); an AM/PM marker parser alone (most
  timetables don't write one).

## Integrals to ∞ by exp-sinh, centred where the weight is, with zeros + Wynn's ε for oscillating tails (1.87.0)

- Chosen: the double-exponential exp-sinh rule, scaled to the largest |f(a + d)|·d on a 16-per-doubling grid; if it
  fails and the tail changes sign, integrate between zeros and accelerate the partial sums with Wynn's ε; else refuse
  with a message that says why (doesn't shrink toward ∞ / grows or oscillates).
- Why: the old map x = a + t/(1 − t) put a singularity at t = 1 for any tail slower than 1/x² (∫ x^−1.5 from 1 was NaN,
  a textbook p-integral), aliased oscillating tails (∫ cos x/(1 + x²) wrong in the 6th digit with no warning), and
  missed a normal curve centred at 200 (∫ normalpdf(x, 200, 10) over ℝ ≈ 0). exp-sinh handles algebraic and
  exponential tails and endpoint singularities with a few hundred points; integrating between zeros turns an
  oscillating tail into an alternating series, which ε sums to 1e-12 in 30–60 pieces. Measured on 57 convergent
  integrals with known values: 53 right against 34 before; 8 divergent ones refused (NaN or ∞ before).
- Rejected: keeping t/(1 − t) and only cross-checking (detects but doesn't fix); Gauss–Laguerre/Hermite (assume a
  weight e^−x the integrand may not have); QUADPACK's QAWF (needs the frequency ω, which a typed integrand doesn't give);
  chunks of fixed length + ε (when the length is a multiple of the period the sums converge like 1/k, where ε is weak);
  claiming ∞ for positive divergent integrands (would need proof of divergence; "doesn't settle" is true either way).

## uppersum/lowersum by sampling and a golden-section search; cancelled integrals are 0 (1.86.0)

- Chosen: each part's largest (smallest) height = best of 9 samples, then golden-section search between the samples
  either side of it. And a settled integral or Riemann sum below 1e-13 of ∫|f| (Σ|heights|) is shown as 0.
- Why: upper and lower (Darboux) sums are the textbook definition of the integral, and GeoGebra has `UpperSum`/`LowerSum`;
  the search finds a peak inside a part (sin on [0, 3]) to ~1e-14, the samples make a non-unimodal part safe enough at
  ~41 heights per part. The 0: −2.2 × 10⁻¹⁶ for ∫ sin x from 0 to 2π is rounding, and a student reads it as wrong.
- Rejected: endpoints only (wrong whenever the peak is inside a part, the case the sums exist to show); solving f′ = 0 per
  part symbolically (many functions have no symbolic derivative path here, and it is slower); a global "round tiny
  values to 0" in `format` (would hide real small answers like ∫ x from 0 to 1e-10 = 5e-21: the test must be relative to
  the size of what was added up).
- 1.87.0 addition: when the best sample is an end and one probe 1e-7 of a sample gap inside is no better, return the end
  without the search. Why: a monotone part (the usual exercise) spent ~36 heights to find the end it started at; an
  equation with `lowersum(…, 3000)` in it took 3.9 s to solve. Same answer under the search's own assumption (one peak
  between samples); identical on 204 test sums. Rejected: a looser search tolerance (1e-5 of the gap would cost the 10th
  digit at a smooth peak) and fewer samples (the samples are what make a part with two bumps safe).

## y′(X) reads the solution through the equation, not by differentiating the curve (1.86.0)

- Chosen: y′(X) of a first-order solution is f(X, y(X)); of a second-order one, the solved Y[1]; y″(X) of a second-order
  one is the right side f(X, y, y′). Only y″ of a first-order solution uses a five-point difference.
- Why: the equation gives the slope exactly at the solution's point, as accurate as y itself (1e-12); a difference of
  the interpolated curve would lose about half the digits.
- Rejected: requiring the user to type f(X, y(X)) themselves (the point of the feature is that a student asks the
  slope at x = 2 the way they write it); symbolic f_x + f_y·f for y″ (needs the field's AST through `derive`, and the
  difference is already ~1e-10).

## Second-order equations as y″ = … with y(a) = b and y′(a) = c rows (1.85.0)

- Chosen: the textbook notation, one row each: `y'' = -0.5y' - 4y`, `y(0) = 1`, `y'(0) = 0`; the solution hangs on
  the `y(a) = b` row (the dot to drag, as for first order). Solved as the system Y = [y, y′] by a second, vector
  version of the Dormand–Prince stepper (`odeSystem`); `odeCurve` stays scalar.
- Why: physics and differential-equations classes write springs and pendulums this way; the y(a) = b row already has
  the start dot, dragging and `y(2)` readouts. A separate stepper keeps the first-order path (fields draw thousands of
  solutions' worth of evaluations) free of array allocation, and leaves the 1.80 accuracy checks untouched.
- Rejected: `y(0) = [1, 0]` or `y(0) = 1, y'(0) = 0` on one row (not how books write it; a list start would clash with
  lists elsewhere); a phase-plane picture for y″ (a field in (y, y′) needs a second graph or axes; queued with systems
  dx/dt, dy/dt); generalising `odeCurve` to arrays (slower for the common case, and a rewrite of tested code); Euler's
  method for y″ (rarely taught that way; it says so instead).

## Dragging a complex dot: nudge the sliders, and `rect` for a + b i that is real (1.84.0)

- Chosen: one complex value's dot is draggable through the existing point machinery, with its two "parts" never a
  slider name, so which slider moves re and which moves im is always found by nudging (`_pointDeps`). A row written
  a + b i keeps its dot when b = 0 (`rect`).
- Why: `z = a + b i` with sliders is how a teacher shows the complex plane; the point machinery (1.46.0, 1.50.0) already
  solves a slider from a coordinate, so no new drag code was needed. Without `rect`, dragging the dot onto the real axis
  made the row a plain real number, the dot vanished mid-drag and couldn't be picked up again.
- Rejected: reading a and b from the text like `(a, b)` (`a + b i` can be written many ways: `a + i b`, `b i + a`,
  `a − b i`; nudging handles all of them, and `a(1 + i)` too); drawing every real result as a dot on the real axis (a
  sheet of plain numbers would fill the x axis with dots); keeping the dot only while a drag is in progress (it would
  still vanish when the drag ends at b = 0).

## Polar form as report chips, and `cis` as a function (1.83.0)

- Chosen: every complex result lists r and θ under it (θ in the sheet's angle unit, exact forms in radians), and
  `cis(θ)` writes a number in polar form.
- Why: precalculus writes complex numbers as r cis θ and asks to convert both ways; the chips cost nothing to read and
  need no setting. `cis` is the textbook name.
- Rejected: a setting that shows results as r∠θ instead of a + bi (a second display mode to test everywhere, and the
  exact forms of a + bi would be lost); `polar(z)` returning a list [r, θ] (a list isn't how students write it); an `∠`
  operator (not on keyboards; `cis` covers it). Cost: `cis` is reserved, so a sheet that meant c·i·s by typing `cis` now
  gets cos + i sin; unlikely (three one-letter names in a row, one of them i).

## Riemann sums as `leftsum(f, a, b, n)` …, with an AST node of their own (1.82.0)

- Chosen: four words, `leftsum`, `rightsum`, `midsum`, `trapsum`, each `(f, a, b, n)` with f in x (or `(f, v, a, b, n)`),
  GeoGebra's `LeftSum`/`TrapezoidalSum`/… as aliases. A new node `rsum` (like `int`, the body binds its variable), with n in
  the generic child field `c` so the walkers that copy `a, b, c, lo, hi` carry it without a case each.
- Why: AP Calculus asks for left, right, midpoint and trapezoid sums with n equal parts; one word each reads like the
  question. A plain function call would leave x free in the body, so the row would be graphed as a function of x.
- Rejected: `riemann(f, a, b, n, 'left')` (a text argument, which the row language doesn't have); GeoGebra's
  `RectangleSum(f, a, b, n, d)` with d = 0, ½, 1 as the only form (obscure); upper and lower sums (need the max/min on
  each part: later); bare `midpoint`/`trapezoid` as names (reserved names would break sheets that define them).

## An integral that doesn't settle throws instead of returning its last total (1.82.0)

- Chosen: when `integrate` runs out of its 400 splits and its narrowest part is ≤ 1e-12 of the interval, throw "This
  integral doesn’t settle …".
- Why: found while adding the integral beside a Riemann sum: ∫ 1/x from 0 to 1 showed 285.68, ∫ 1/x² 7.2 × 10¹²³, ∫ tan
  from 0 to 2 7.67. Every divergent case bisects down to rounding size at the blow-up; the hard convergent cases tried
  (sin(1/x), sin² over 1000, x^−0.9) stop far wider. An audit of 30 integrals is in PROGRESS (1.82.0).
- Rejected: a threshold on the error estimate alone (tan across π/2 ends with a relative estimate of 3e-6, smaller than
  sin(1/x)'s honest 1.5e-5); returning ∞ (tan across π/2 has no sign; x^−0.99 converges to 100, just too slowly to compute).

## Euler's method as `euler(X, n)` reading the start above (1.81.0)

- Chosen: `euler(X, n)` — the x to reach and the number of equal steps — under a `y(a) = b` row, like `y(2)`; it lists
  h and the steps, the solution's own value to compare, and draws the steps.
- Why: AP questions say "starting at x = a with n steps of equal size, approximate f(X)"; the field and start are
  already rows, so repeating them in the call would be noise.
- Rejected: `euler(f, a, b, h, X)` (repeats the field and start); a step size argument h (n is what the questions give
  most; h = (X − a)/n is listed); drawing the steps always (only for n ≤ 2000).

## Slope fields: rows `dy/dx = …` and `y(a) = b`, solved with Dormand–Prince (1.80.0)

- Chosen: a field row and a separate starting-point row `y(a) = b` that uses the nearest field above (several starting
  points per field, each its own colour and dot); `y(2)` in a later row reads the nearest solution above. Solver:
  adaptive Dormand–Prince 5(4) at tolerance 1e-12 with its 4th-order dense output, both ways from the start, lazily.
- Why: matches how AP Calculus writes it (dy/dx = x − y, y(0) = 1, "find y(2)"); rows stay one idea each; values are
  right to the 10 digits the calculator shows (checked against exact solutions).
- Rejected: Desmos-style `y(0) = 1` inside the field row or a draggable point (more UI, one solution per row);
  classical RK4 with a fixed step (no error control: wrong near blow-ups, wasteful when smooth); cubic Hermite between
  steps (off by ~1e-7 at e^0.5); tolerance 1e-9 (10th digit of e wrong); Euler's method as the drawing method (it is a
  topic students compute by hand — left for a separate `euler(…)` if wanted).

## Sums to ∞: numeric, with acceleration, and say when it can't tell (1.79.0)

- Chosen: add terms (up to 2^20 for one number, 2^11 per point of a curve) and accelerate with Wynn's ε on the sums at
  2^j terms (and on the first / last 64 sums for alternating / geometric terms); keep a value only when consecutive
  estimates agree to 1e-10 (1e-8 on a curve); call it ±∞ only when the steps between those sums don't shrink at all
  (ratio ≥ 1 − 1e-9) or the terms don't go to 0 and keep one sign; otherwise say it settles too slowly.
- Why: a value students check (π²/6, ln 2, e) must be right to the digits shown, and a divergent series must never get a
  finite number. Checked on 45 series against mpmath and on 20 adversarial divergent ones: none got a wrong value; three
  hard cases (Σ 1/(n ln n), Σ 1/(n ln² n), Σ sin n/n) say "too slowly" rather than guess.
- Rejected: Richardson extrapolation in 1/n (one of the methods mpmath's nsum tries by default) — it assumes the rest is a series in 1/n, so it fails for
  n^-1.5 tails, and mpmath's own nsum gets two of our cases wrong by 6e-4 and 8e-3; Levin u — unstable at the orders
  double precision allows; a symbolic sum (Σ 1/n² = ζ(2) by rule) — a different product; a fixed cut-off with a
  "≈" — wrong digits for slow series (Σ 1/n² to 10⁶ is off in the 7th digit); a "diverges" verdict from the ratio
  threshold 0.98 — it called Σ 1/n^1.01 divergent.
- Curves get fewer terms (2^11) because a graph evaluates a row about once per pixel; one number (`valueOf`) and constant
  sums get 2^20. Products are e^Σ ln, so only factors > 0 (a factor 0 makes 0).

## Second derivatives as nested d/dx with an `order` mark (1.79.0)

- Chosen: `d^2/dx^2 f` parses to two `deriv` nodes, the outer marked `order: 2`; only the LaTeX/MathML writers read the
  mark. Rejected: a new node type or an `n` field on `deriv` (every consumer — derive, expand, simp, compile, walk —
  would need a case); writing every nested pair as d²/dx² (would rewrite a typed d/dx d/dx).

## Unknown function names: say so, only when the row fails (1.78.0)

- Chose: keep reading an unknown word as a product of letters (Desmos does the same, and `kx(x − 2)` must stay k·x·(x − 2)),
  but when that row then fails with "Undefined variable", look for a ≥ 3-letter word before `(` made only of single
  letters and replace the message with "“rnak” isn’t a function Inkwell knows — did you mean rank(…)?". A row that
  works (all letters defined) is left alone. Rejected: making every unknown multi-letter word before `(` an error
  (breaks products like `abc(x + 1)` with sliders a, b, c); suggestions by prefix only (misses transpositions like
  `rnak`). Two-letter words and 3-letter words with x, y or t are never flagged, to keep `kx(…)`, `ax(…)` products.
- `mad` is the mean absolute deviation from the mean (Desmos), not the median absolute deviation (R, scipy's
  `median_abs_deviation`). `cov` is the sample covariance (n − 1), `covp` the population one, as Desmos names them.
- `stats(L)` gives the five-number summary as its value (Desmos's `stats`), with the TI's 1-Var Stats numbers as chips.

## Slope test, ANOVA and F test follow the TI-84 (1.77.0)

- Chose: the TI-84's four procedures by their lower-case names (`linregttest`, `linregtint`, `anova`, `ftest`) plus the
  TI spellings as aliases, reporting through `STAT_REPORTS` like the 1.56.0 tests (value = p or [lo, hi]; the rest as
  chips). `ftest` takes standard deviations, not variances, in its summary form, as the TI-84's 2-SampFTest does.
  ANOVA reports only the right-tail p (an F of 0 is not evidence for anything). A blank cell drops its pair (`slopeFit`)
  or its value (anova), like the table columns elsewhere.
- Rejected: `linregttest` taking a regression row (`y_1 ~ m x_1 + b`) as its argument: a regression row is not a value
  in the language; the lists are what a student has. Rejected for now: two-way ANOVA (needs a design layout argument).

## Complex coefficients: one root finder for both kinds of polynomial (1.77.0)

- Chose: generalize `polyRoots`, `polish` and `polyExpand` to [re, im] pairs, keeping a real polynomial's arithmetic
  bit-identical (real leading coefficient divides part by part; adding a 0 imaginary part changes no value), checked by
  comparing 5,904 results before and after. Rejected: a second copy of Aberth for complex coefficients (two root finders
  to keep in step).
- Roots of a complex polynomial are listed one by one, not in ± pairs (they aren't conjugates). Rejected: showing them in
  polar form (r∠θ); a + bi with the exact form matches the rest of the calculator, and `abs`/`arg` give r and θ.
- Only inside `solve(…)`: a row `z^2 = i` has no real curve to draw, and `x` rows list solutions under a curve.

## solve(…) of one polynomial uses the polynomial's roots (1.76.0)

- Chose: route a single polynomial equation in `solve(…)` through the same `polyCoefs` → `polyRoots` path as a row in x,
  so `solve(z^3 = 1)` and `x^3 = 1` agree, complex solutions included. Rejected: complex Newton in `solveSystem` (it finds
  roots near its starting points only, and the polynomial path is already complete and tested to degree 20).
- Real coefficients only: `solve(z^2 = i)` still says complex numbers don't work there; complex coefficients need
  `polyExpand` over complex numbers and a complex Aberth start, left for later.
- A linear equation keeps `linear: true` (and its "solved exactly by elimination" title) rather than becoming a degree-1
  polynomial.

## Eigenvectors as columns, scaled to whole numbers where they can be (1.76.0)

- Chose: `eigvec(A)` returns the matrix P whose columns are the eigenvectors in `eig(A)`'s order (as numpy's `eig` and the
  TI-Nspire's `eigVc`), so `P * diag(eig(A)) * inv(P)` is A again. Rejected: a list of vectors (rows), which reads
  naturally but makes P the transpose of what a textbook writes.
- Scaling: eigenvectors are defined up to a factor, so pick the one a student will recognize: whole numbers when a small
  multiple gives them ((1, −2), not (−0.447, 0.894)), else largest entry 1. Rejected: unit length (numpy, the Nspire),
  which hides (1, −2) behind √5; `unit(v)` gives it when wanted.
- Null space by elimination with complete pivoting and a tolerance, per group of equal eigenvalues, rather than inverse
  iteration: it gives a basis for a repeated eigenvalue (identity(3) → three vectors) and detects a defective matrix,
  which is then an error naming the eigenvalue instead of returning a singular P.
- Real-only for now: complex eigenvectors need complex matrices, which `compileC` doesn't have.
- `eig` of a constant matrix is worked out at compile time in `compile` so real eigenvalues can meet matrices in one row;
  before, every `eig` row went to `compileC`, which has no matrices, so `P * diag(eig(A))` was an error.

## What students type: accept the common spellings rather than teach one (1.75.0)

- Chose: accept `∛`, `[1..5]`, `arcsinh`/`arsinh`, `limit`, and the TI-84's `seq(expr, n, a, b, step)` as other spellings
  of what Inkwell already had, mapped in `normalize`, the tokenizer, `ALIASES` and the parser. A student who types what
  their calculator or textbook says should get an answer, not an error that names another syntax.
- `seq` is parsed into the existing comprehension node instead of being a new function: one evaluator, and the editor
  shows it as `[n^2 for n = [1...5]]`. Rejected: a `seq` builtin (it would need its own variable binding, as `sum` has).
- `mode` lists all tied values (sorted) rather than the first or smallest: the textbook definition, and a list is a
  normal value here. Rejected: an error for "no mode" when nothing repeats (it gives the whole list; a teacher can say
  that means no mode).
- Branch cuts of asinh/acosh/atanh: kept the formula's own side (limit from below on (1, ∞)), consistent with `asin` and
  `acos` from 1.72.0, rather than copying `cmath`'s signed-zero rule; Inkwell has no signed zeros.
- Not done: `∜` and `±` (no clear meaning in a row: ± would need two results), and a comma restriction like
  `y = x^2, x > 0` (braces already do it: `y = x^2 {x > 0}`).

## Eigenvalues by Hessenberg QR, not from the characteristic polynomial (1.74.0)

- Chosen: balance, Hessenberg reduction and the Francis double-shift QR iteration (EISPACK's hqr). Backward stable;
  repeated eigenvalues come out whole (identity → 1, 1, 1); 100×100 in under 50 ms. Rejected: the characteristic
  polynomial (Faddeev–LeVerrier) and the 1.65.0 root finder: its coefficients lose digits fast as n grows, and a triple
  root comes back as 0.999994 (error ~ ε^(1/3)).
- Chosen name `eig` (MATLAB, NumPy's `eigvals` aside). Rejected: `eigenvalues` (long to type in a row); TI-84 has none.
  Cost: `eig` typed to mean e·i·g changes meaning (rare; a sheet function named eig still wins).
- Chosen: eigenvalues sorted by real part, then imaginary part, so a list is the same every time and a conjugate pair
  sits together (−i before i). Rejected: by size (ties between ±λ are common).
- Chosen: only eigenvalues for now; eigenvectors need a complex null space for complex eigenvalues (no complex matrices
  yet), so they are the next step.

## Complex results are dots of the complex plane; complex lists only flat (1.73.0)

- Chosen: a value or definition row whose result is complex (or a list with a complex item) is also drawn as a dot at
  (re, im), keeping its result; the icon hides it like any graphed row. It makes the 1.72.0 entry's "not drawn" item
  go away the way Desmos does it. Rejected: a separate `point(z)` function (another name to learn, and `(real(z),
  imag(z))` already does that); rejected: dots only behind a setting (every other graphable row draws by default).
- Chosen: the dots aren't dragged. Dragging would have to rewrite `3 + 4i` or solve for a slider inside a complex
  expression; the real-point drag code (1.46/1.50) solves real equations only. Left for later if asked for.
- Chosen: complex lists are flat lists inside `compileC` (`cZipN` mirrors the real `bin`'s item-by-item rule), with the
  list functions that make sense for complex numbers (`total`, `product`, `mean`, `length`, `reverse`, `join`).
  Rejected for now: `sort`, `median`, filters and other ordering functions (complex numbers have no order; they say they
  don't work); lists of lists and matrices (would need a complex matrix type through `matMul`, `det`, `inv`).
- Chosen: `SETTLE` raised from 1e-15 to 1e-14 of the larger part, because the fifth roots of unity to the 5th gave
  1 − 1.1·10⁻¹⁵ i (5 multiplications of round-off) and so a list of 1s showed as complex. 1e-14 is still 100 times below
  what 10 significant digits can show. Rejected: settling by the shown digits (a row's value would depend on its display).

## Complex numbers: a second compiler entered on demand, i reserved unless defined (1.72.0)

- Chosen: `compile` stays real and throws `NeedComplex` at compile time; such rows are compiled again by `compileC`
  (all values Complex). The real hot path (graphs, fits, implicit grids) pays nothing. Rejected: a Complex value type
  inside `compile` (every `bin` would test for it, like matrices, and every builtin would need a complex version or a
  guard); rejected: compileC lifting every real subtree through `compile` (then `sqrt(−4) + i` would be NaN + i, since
  the lifted `sqrt(−4)` is real).
- Chosen: per row, a row is complex when it uses i or reads a complex value; `sqrt(−4)` alone stays undefined and
  `(−8)^(1/3)` stays −2, as before. Rejected: Desmos's sheet-wide complex mode (one row with i would change what every
  other row means).
- Chosen: `i` is the imaginary unit only when the sheet doesn't define it; `i = 3`, `f(i) = …`, `[… for i = …]`,
  `sum(…, i, …)` keep it a name, so old sheets that define i don't change. Rejected: always reserving i (would break
  those sheets); rejected: keeping undefined i a slider (then `2 + 3i` would offer a slider).
- Chosen: results settle to real when the imaginary part is ≤ 1e-15 of the larger part, so e^(iπ) = −1 and its rows stay
  real. Rejected: exact zero only (e^(iπ) would show −1 + 1.2 × 10⁻¹⁶i); rejected: 1e-12 (would hide real small parts).
- Chosen: curves and equations draw where the value is real, and say so when it isn't at a probe point. Rejected: drawing
  the real part silently (`y = x + i` would draw y = x, which is wrong).
- Chosen names: `real`, `imag`, `conj`, `arg` (Desmos's). Rejected: TI's `angle(` (taken by the angle between vectors)
  and `re`/`im` (short words that split other names: `time` → t·im·e).

## Remember solutions by what the row reads, before moving them to a worker (1.71.0)

- Chosen: a memo keyed like the fits' (`readsKey`: the row, the angle, every value it reads through functions). It makes
  rows that don't read a playing slider free, with no async results and no change to calc.js. Rejected for now: solving in
  a Worker (results arrive a frame late, the chips need a loading state, and the POI worker's plumbing would have to carry
  solutions); it is still the way for rows that read the slider. Rejected: fingerprinting a row by sampling its function
  at fixed points (cheap, but a change outside the samples, like a piecewise branch far out, would serve stale solutions).
- Chosen: a null key (no memo) when reading a name throws, so error behaviour can't change.
- Chosen (round trips): fix each bug where it starts (`fromLatex` reading MathQuill's LaTeX, `toLatex` writing ambiguous
  LaTeX), and keep a 400-row seeded fuzz in the unit tests (0.3 s). Rejected: making the text parser read `e^2x` as
  e^(2x) (it would change what typed text means; `e^2x` = e²·x is the documented rule, like `1/2x` = x/2).
- Chosen: a row calling a restricted function is never solved as a polynomial. Rejected: carrying the restriction into
  the polynomial path (filter roots by it, test pieces inside it): more code for a case the numeric search handles.

## Two-root exact forms by a sorted table; dots for x, y systems without moving the view (1.70.0)

- Chosen: all a√s + b√t (s < t ≤ 30, |a|, |b| ≤ 6) in one sorted Float64Array, built on first use (~6 ms), and a binary
  search per denominator; the roots are named by a loop only when the search hits. Rejected: the loop for every value
  (0.36 ms per miss, tripling what every value row costs); a table of [value, i, j, a, b] rows sorted with a comparator
  (20 ms to build).
- Chosen: bounds 30 and 6 (and q ≤ 12): they cover sin and cos of the multiples of 15° that need two roots (15°, 75°,
  105°, …) and 1/(√a ± √b) when b − a ≤ 12 (1/(√2 + √13) = (√13 − √2)/11; not 1/(√2 + √29)); each step out multiplies
  the candidates and the chance of a false match. Fuzz: 0 false forms in 200,000 random decimals at SURD_TOL. Not
  covered and not attempted: nested roots like sin 36° = √(10 − 2√5)/4 and cos 18°.
- Chosen: memoise exactForm (512 numbers). Rejected: caching in calc.js per chip (several call sites; mathlib is the one
  place that knows it is pure).
- Chosen: a solve row in x and y is also a list of points, so it draws dots; but it is left out of the step that brings
  off-screen data into view. Rejected: always revealing (a far solution would move the view off the curves being solved);
  dots for other names (p, q aren't the graph's axes) or for 3 unknowns (no single picture).

## Systems of equations: a solve(…) row, elimination when linear, multi-start Newton otherwise (1.69.0)

- Chosen: an explicit row `solve(eq, eq, …)`. Rejected: solving any group of rows automatically (which rows belong
  together is a guess; the graph already marks where curves cross). Rejected: braces `{eq, eq}` (taken by restrictions and
  piecewise).
- Chosen: test linearity numerically (differences, then three probes, one far out) and solve linear systems by
  elimination, so they are complete: one, none or infinitely many. Rejected: symbolic linearity from the AST (sliders,
  user functions and builtins of constants make it long; numbers already settle it).
- Chosen: Newton from a fixed grid of starts with a time budget, honest in the title that far solutions can be missed.
  Rejected: interval or homotopy methods (complete but much more code and time per keystroke); reusing the graph's
  crossing search (works only for two unknowns in the visible window).
- Chosen: no rounding of irrational coordinates (only short decimals snap), so exact forms like (3 − √5)/2 still match.

## Derivatives through taylor, and how products are written (1.68.0)

- Chosen: write each taylor(…) out as its polynomial before differentiating (`writeTaylor`), then use the ordinary
  `derive`. Rejected: differentiating the coefficients (jets) directly: the written-out polynomial is needed anyway for the
  symbolic form, and derive/simp already handle polynomials. A taylor that needs a parameter still errors: its
  coefficients aren't numbers until the function is called.
- Chosen: one number in front of an implicit product, factors in a fixed rank order (letters, functions, brackets), and a
  whole-number gcd in `div`. This is a normal form only for products; sums are left alone. Rejected: a general
  simplifier (collecting like terms, powers of powers): larger, and every rule changes many written-out results; left for
  later if it's asked for.
- Chosen: d/dx takes a quotient as well as a product, and the editor's `/` stops at a d/dx fraction. Rejected: keeping
  d/dx at product level and asking for brackets: `d/dx 1/x` = 0 was a wrong answer, not a style; and in the editor the
  numerator `d/dx 1` was MathQuill's choice, not the person's. Rejected: patching the vendored minified MathQuill.

## Polynomial rows: the roots decide, the grid fills in (1.67.0)

- Chosen: for a polynomial, take the real solutions and the inequality pieces from its roots (complete at any size), and
  add any grid solution not near one (in case Aberth leaves a real root of an ill-conditioned polynomial slightly off the
  axis). Rejected: widening the grid (it would still stop somewhere, and costs time on every row).
- Chosen: cancellation round-off is judged per coefficient against its magnitude (the same sum with absolute values).
  Rejected: comparing with the largest coefficient (1.65.0's rule): legitimately large constants (x² − 10¹⁴) look the
  same as round-off that way. Rejected: exact rational arithmetic (slower, and sliders and √2 aren't rational).

## Quadratic surds in exactForm: a brute-force search with a tight tolerance (1.66.0)

- Chosen: try every (p + r√s)/q with q, r ≤ 12 and square-free s ≤ 100, requiring p whole within 1e-13 of q·v. It is
  general (any value: solutions, inequality ends, list items, cos(π/5)) and cheap enough (~0.15 ms). Rejected: the
  quadratic formula from the polynomial's coefficients (exact by construction, but only for solutions of degree-2 rows,
  not for x^4 − 6x² + 7 or tan(π/8)). Rejected: an integer-relation search (PSLQ/LLL on v², v, 1): more code, and it would
  also need a size limit to avoid nonsense like (4127 + 93√7)/811.
- Chosen: the tolerance 100× double precision instead of EXACT_TOL (1e-11), because the candidate count is ~17,000:
  measured 1 false surd in 7,000 random decimals at 1e-11, none in 600,000 at 1e-13.
- Left: two-surd forms ((√6 + √2)/4 = cos 15°), surds of π.

## Complex solutions: only for polynomials, found by Aberth on exact coefficients (1.65.0)

- Chosen: list non-real solutions only when the row is structurally a polynomial in its variable (`polyDegree`), with its
  coefficients from jets. Rejected: a complex Newton search on any expression (needs complex versions of every builtin,
  and for sin(x) = 2 there are infinitely many; not worth it). Rejected: fitting a polynomial to samples and checking it
  at test points (a first idea): `abs(x^2 + 1) = 0.5` agrees with x² + 0.5 on the real line, so it would have listed
  ±0.707i, which are not solutions of the equation as typed.
- Chosen: Aberth–Ehrlich (all roots together, no deflation), then merging clusters and Newton on the (m − 1)-th derivative
  for multiple roots. Rejected: Durand–Kerner (slower, same results), companion-matrix eigenvalues (needs a QR eigen solver
  we don't have), deflation one root at a time (error builds up).
- Chosen: show each conjugate pair once as `a ± bi`; multiplicity is not shown (real solutions don't show it either).
- Chosen: no complex solutions under a restriction (`{x > 0}` is about real x), for degree 1, or above degree 20.

## Taylor polynomials: Taylor-mode arithmetic, not repeated symbolic derivatives (1.64.0)

- Chosen: compute the coefficients with truncated power series ("jets"): each operation has a recurrence on the
  coefficient arrays, cost O(n²) per operation. Rejected: differentiating symbolically n times (`derive` exists) and
  substituting the point: the expression trees grow exponentially (tan to degree 12 ran out of memory; degree 9 took
  0.36 s), and it was the first prototype. Rejected: numeric differentiation (finite differences lose all accuracy by
  the 5th derivative).
- Chosen: the coefficients are numbers, then written exactly where they are (D/k! with D whole, a fraction, or a·√b, a·π),
  else as 10-figure decimals. Rejected: keeping symbolic coefficients like e^(−1)/2 (they need the symbolic route above).
- Chosen: `taylor(f, x, a, n)` with the same argument order as lim and int (expression, variable, point, degree), and
  short forms `taylor(f, n)`, `taylor(f, a, n)` in x. Its variable stays free (it is the polynomial's variable).
- Not supported, with a clear error: derivatives of a Taylor polynomial (d/dx taylor(…)), and expanding floor, abs at 0,
  piecewise, sums, integrals, lists.

## Exact values in lists and matrices: all items or none, only when one doesn't end (1.63.0)

- Chosen: a second, exact copy of the whole list or matrix (fractions, roots, π) beside the decimal one, only when every
  item has an exact form and at least one of them is a decimal that doesn't end. Reason: rref and inverses in an algebra
  class are full of thirds and sevenths, and 0.333333 in a grid hides them; but a half-exact grid (1/3 next to 0.1234)
  reads as wrong, and a copy of a grid of integers and 0.5s adds nothing.
- Chosen: inside that copy, terminating items are written as fractions too (0.6 → 3/5) so the grid has one style.
  Rejected: fractions only for the items that need them (1/3 next to 0.6 in one grid looks inconsistent).
- Rejected: replacing the decimals with the exact values (the decimal grid is what the TI-84 and Desmos show and what
  tests compare against; the exact one is the extra).

## Limits: numeric (Wynn's ε on a halving sequence), a number anywhere, the reasons under the row (1.62.0)

- Chosen: numbers, not algebra. The app has no symbolic simplifier able to do l'Hôpital or series in general, and a numeric
  limit works on anything the app can evaluate (user functions, sliders, piecewise, floor). Wynn's ε-algorithm on f at
  a ± 0.1·2^-j: it is exact for sums of geometric terms (L + c₁h + c₂h² …, also L + c√h), so 24 samples give 10+ correct
  figures for the usual textbook limits, and the best-agreeing pair of estimates is kept, so the round-off at tiny h is
  never used. Rejected: just evaluating at a tiny h (sin(x)/x is fine, (1 − cos x)/x² at 1e-8 is 0 by cancellation);
  Richardson extrapolation (assumes the powers of h, fails on √h and on (1 + 1/x)^x at ∞ where Wynn does fine).
- Chosen: ±∞ only when the samples move away from 0 with steps that don't shrink (ratio ≥ 0.999). A size threshold
  (|f| > 10) was tried first and missed x^0.1 at ∞ (still 6 at x = 8·10⁷), which Wynn then "accelerated" to its anti-limit
  0; the half-travel guard rejects such estimates as well.
- Chosen: `lim(f, x, a, side)` with side ±1 as a fourth argument, like int's argument order, and a two-argument
  `lim(f, a)` in x. Rejected: `0+` / `0^+` in the text (the parser has no postfix + and it would clash with addition).
  The pasted textbook `\lim_{x\to 0^+}` form is still read by `fromLatex`.
- Chosen: the value is NaN ("undefined") when there is no limit, and the reasons are chips under the row (sides,
  "keeps changing", "not defined near"). Rejected: throwing an error (a graph or slider expression that hits one point
  without a limit would fail as a whole). When only one side is defined (√x at 0) the value is that side's, as most
  textbooks take a limit within the domain, with a chip saying so.
- Chosen: the editor shows `lim(f, x, 0)` as a function call (`\lim\left(…\right)`), not as lim under x → 0. Reason:
  that form round-trips through MathQuill exactly; the subscript form would need `\to` typed inside a subscript and the
  extent of f guessed from the operators. The typeset result (MathML) does show lim over x → 0.

## Inequality solutions: edges of "holds and defined", one chip in textbook notation (1.61.0)

- Chosen: find where the inequality holds directly (bisect the edges of "g defined and g rel 0") rather than from the
  equation's roots alone: poles and domain ends bound pieces too (1/x > 0 is x > 0; sqrt(x) < 2 is 0 ≤ x < 4), and roots
  alone would miss them.
- Chosen: written as chained inequalities joined by "or" (−2 < x < 2; x ≤ −2 or x ≥ 2), as in school, not interval
  notation ((−2, 2) ∪ …): students meet inequalities first. Rejected: shading the solution on the x-axis (the region
  is already shaded on the graph).
- Chosen: include an end only when g is defined there (a pole is never in), and decide equality by a tolerance (|g| ≤
  1e-9 of the nearby size) rather than g's computed sign: at √2, x² − 2 computes as −4e-16, which would wrongly put the
  end into x² < 2.

## Equation solutions: listed under the row by itself, found numerically (1.60.0)

- Chosen: an equation in one variable (`x^2 - 3x = 4`) lists its solutions under the row with no new syntax, rather than
  a `solve(…)` function: the row already exists (it draws vertical lines) and students type the equation as written. A
  `solve(eq, x)` call would need `=` inside function arguments, which the parser doesn't allow (comparisons are row-level).
- Chosen: sign changes + bisection and |g| dips + golden section on a fixed grid (dense near 0, logarithmic to 10⁶), rather
  than the graph's view: the answer shouldn't depend on where the graph is panned. Rejected: Newton from many starts
  (fails at double roots and jumps between roots) and symbolic solving (no CAS).
- Chosen: at most 8 listed; past that (periodic) the 6 nearest 0 and a "there are more" chip. Rejected: a general
  `π/6 + 2πk` form (would need to recognise the period).

## Whole numbers and vectors: lists as vectors, factor as a list with a product form beside it (1.59.0)

- Chosen: `factor(360)` is the list [2, 2, 2, 3, 3, 5] with "360 = 2³ · 3² · 5" under the row, rather than a text
  result: a list can be used (`product`, `length`, indexing), and the chip shows the form a worksheet asks for.
  Rejected: TI-Nspire's factor (a CAS expression; there is no CAS here) and a pairs list [[2, 3], [3, 2], [5, 1]]
  (unreadable as a value).
- Chosen: Miller–Rabin with 12 fixed bases for `isprime`: exact for every whole number a double holds, and fast enough to
  map over a list of 10⁴. Trial division alone takes up to ~0.3 s near 2⁵³ per call. Rejected: a sieve (memory for big n).
- Chosen: vectors are lists, not a new type: lists already add, scale and index item by item, so only the products and
  length were missing. `abs([3, 4])` stays [3, 4] (item by item, as before and as on the TI-84); the length is `norm`.
- Chosen: TI-84 / Nspire spellings as aliases (`crossP`, `dotP`, `isPrime`) with short lower-case names as the main ones.

## Exact values: shown beside the decimal, found numerically, three forms only (1.58.0)

- Chosen: show the exact form next to the decimal (`= 0.8660254038 = √3/2`) rather than a toggle (Desmos's fraction
  button, TI's ►Frac): students check answers against a book that says √3/2, and a toggle is a step they don't know to
  take. The decimal stays first because other rows use it and it is what most rows need.
- Chosen: recognise the number afterwards (continued fractions on v, v/π, v²) rather than carry exact arithmetic
  through evaluation: no symbolic engine to keep in step with every builtin, and the same code covers sin(60°), acos(−½),
  sums of fractions and anything else that lands on a small exact value. Cost: a 1e-11 tolerance instead of proof, and
  only three shapes (p/q, pπ/q, a√b/q). Sums like 1 + √2 and π² are left out: more shapes means more chance matches.
- Chosen: nothing for terminating decimals (0.5, 0.1 + 0.2) or when the row already reads as the form (`1/3`): it would
  repeat what is on screen.
- Rejected: a global "fractions" setting: one more thing in Calc settings, and the TI behaviour (fractions only when
  asked) is what this replaces.

## Matrices: nested brackets, a class of their own, * is the matrix product (1.57.0)

- Chosen: `[[1, 2], [3, 4]]` (rows in brackets, as in Desmos's matrix calculator, NumPy and most CAS) rather than a
  matrix editor or TI's `[[1,2][3,4]]`: it types with the brackets the editor already has and copies as text.
- Chosen: a `Matrix` class, not nested arrays: every list path (`zip`, builtins mapping item by item, `needList`)
  checks `Array.isArray`, and a nested array there turned `+` into string joining. A class falls through to explicit
  checks; the few places that must refuse a matrix say so.
- Chosen: `*` between matrices is the matrix product (TI-84 and every textbook), while `*` between lists stays item by
  item. A list next to a matrix is a vector (column on the right, row on the left), so `inv(A) * b` solves Ax = b.
  Rejected: item-by-item `*` for matrices (nobody writes that in a maths class) and a separate `matmul`.
- Chosen: the result drawn as a CSS grid with border brackets, not MathML `<mtable>`: MathML fences only stretch with
  a math font, which a school laptop may not have (this container didn't: the brackets stayed one line tall).
- Chosen: `|A|` stays an error that points to `det(A)`. Textbooks mean the determinant; the TI-84's abs is item by item.
  Guessing either would be wrong for someone.

## Tests and intervals: functions whose value is p or [lo, hi], with the details under the row (1.56.0)

- Chosen: typed functions (`ttest(L, 5)`) rather than a form like the TI-84's STAT TESTS menu: a row is the unit here, a
  form would be a new kind of UI, and a function composes (`y = ttest(L, x)`, `tinterval(L)[2]`).
- Chosen: the value is the p-value for the alternative asked for (≠ unless the last argument is −1 or 1, TI-Nspire's codes);
  the row shows t / z / χ², df and p for all three alternatives under it. Rejected: one function per alternative (three
  times the names) and returning a list [t, p, df] (unreadable, and an index to remember).
- Chosen: one name per test, told apart by the arguments (a list or summary numbers; a second list → two samples; a whole
  third argument to proptest → two proportions). Rejected: `ttest2`-style names: a digit after letters becomes a subscript
  in the editor, and MathQuill operator names must be letters only.
- Chosen: Welch (unpooled) for two means, Wald for proportion intervals: the TI-84 defaults students compare against.
- Chosen: fix MathQuill's auto-commands inside names in a keydown guard (hold the letter while it still starts a longer
  name) rather than renaming (`tinterval` → `tconf`) or dropping `int` / `prod` / `pi` from auto-commands. The same bug
  already broke typing `intercept` and `product`; textbook names are worth keeping. Rejected: post-processing the LaTeX
  (the ∫'s boxes have already swallowed what followed).

## Inverse distributions: TI-Nspire names and meanings, one root finder (1.55.0)

- Chosen: `invBinom(area, n, p)` = the smallest k with binomcdf(n, p, k) ≥ area, as the TI-Nspire reference guide defines it
  (from memory, not checked on a device; the TI-84 DISTR menu has no invBinom as far as I know). `invPoisson(area, μ)` the
  same way (Casio calculators call it InvPoissonCD). Argument order follows the
  matching cdf minus k, so a student can swap one for the other. Rejected: returning a fractional k by interpolation (no
  textbook does), and R's names (`qbinom`), which no school calculator uses.
- Chosen: `invChisq(area, df)` and `invF(area, df1, df2)`: area to the left, like `invNorm` and `invT`. `chisq` for χ² as in
  `chisqcdf` (a digit after letters becomes a subscript in the editor).
- Chosen: one generic `invertArea` (Newton inside a bisection bracket, comparing right tails above ½) for χ² and F, instead of
  special-purpose formulas (Best & Roberts for χ², via ibeta inversion for F): the cdfs already keep both tails exact, so
  Newton on them gives full precision with ~5–10 cdf calls, and there is one piece of code to test.
- Chosen: a slack of 1e-12·min(area, 1 − area) in the discrete search, so a cdf value typed back (`invBinom(0.171875, 10,
  0.5)` = 3) gives its own k even if binomcdf is off in the last bits. Measured: binomcdf is within 1.6e-13 of exact BigInt
  sums (n ≤ 150, p = k/16). Rejected: a plain 1e-12·area slack, which merged neighbouring k near area 1 (n = 40, p = 0.05,
  k = 17 and 18 differ by less than 1e-12 there); and no slack, which made 0.171875 give 4 when the computed cdf was 1 ulp low.

## Open and filled dots at piecewise boundaries, found from the conditions (1.54.0)

- Chosen: draw textbook dots (filled where the value is, open at a limit it misses) automatically for piecewise rows. Desmos,
  GeoGebra and the TI-84 don't; teachers add them as extra points by hand, and students are graded on them.
- Chosen: the boundaries come from the parsed conditions (`x < 1` → 1), then the graph checks the values there numerically. The
  exact boundary matters (a filled dot needs f(b) at b itself), and numeric jump detection only narrows a jump to a float-sized
  interval without knowing which end is the boundary. Rejected: dots at every sampler cut (floor(x) would get 40 dots and tan(x)
  dots at its asymptotes) and snapping cut positions to "nice" numbers (guesswork).
- Chosen: no dots for `{…}` restrictions; they are often used to draw a shape, not to state a domain, and Desmos shows none there.

## χ² and F names; shading by an inequality row (1.53.0)

- Chosen: `chisqpdf` / `chisqcdf` for TI's χ²pdf / χ²cdf. Rejected `chi2cdf` (the editor makes a digit after letters a subscript,
  so it would type as chi₂cdf) and a χ symbol (no χ key; people would have to paste it). `Fpdf` / `Fcdf` keep TI's capital F, with
  lower-case aliases.
- Chosen: no `shadeNorm` command. `y <= normalpdf(x) {y >= 0, -1 <= x <= 1}` already shades the area (inequality + restriction,
  both existing features), and it works for any density (tpdf, chisqpdf, a user's own f). It is an example in the help panel.
  Rejected: a special shading mode for normalcdf rows (a second way to do the same thing, and a value row would start drawing).

## Probability distributions: TI-84 names, own numerics, no library (1.52.0)

- Chosen: the TI-84 function names and argument orders (`normalcdf(lo, hi, μ, σ)`, `binompdf(n, p, k)`, `invT(p, df)`), because
  that is what stats classes teach and what students already type; lower-case `invnorm` / `invt` as aliases.
- Chosen: own implementations (~250 lines in `lib/mathlib.js`) of erf/erfc, the normal quantile, the regularized incomplete beta and
  gamma, with Stirling folded in wherever big arguments would cancel (`lgammaDiff`, Temme's `betaFront`, `poissonLnPdf`) and an
  Edgeworth term for t with > 2e5 df. Reason: no network/vendor additions (the extension stays self-contained and small), and the
  naive versions were measurably wrong (binompdf(1e7, ½, 5e6) off 2e-8; tcdf with 1e12 df off 1.6e-6; poissoncdf summing k terms
  needed a cap on k). Checked against R reference values and independent sums in the unit tests.
- Rejected: jStat or a similar library (a dependency to vendor and audit for ~15 functions); summing pmf terms for the cdfs (slow
  for big k, and loses digits in the upper tail); Desmos's names (`normaldist(μ, σ).cdf(x)` objects) — a bigger language change
  for little gain over the TI names.
- Rejected for now: `binompdf(n, p)` with no k returning the whole list (TI does it), because builtins have a fixed minimum argument
  count shared with the item-by-item list mapping; `binompdf(n, p, [0...n])` does the same.

## Piecewise: Desmos braces, a parser node, and jumps lift the pen (1.51.0)

- Chosen: Desmos's notation `{cond: value, …, default}` parsed into an AST node `pw` with a flat `items` list, so the generic walkers
  (dependencies, simplify, expand) work unchanged and only compile, derive, LaTeX and MathML know the node. Braces were already
  restrictions; the rule that tells them apart is "a `:` inside, or not at the end, or after an operator → piecewise", which keeps
  every old restriction row meaning what it meant (all restriction unit tests pass unchanged, including `r = 2θ {0 ≤ θ ≤ 6pi}`).
- The first try decided "restriction" by the text before the brace ending in a letter or digit; `θ` is neither, so the polar spiral
  test failed. Deciding by "ends in an operator" instead is the safer side: anything else keeps the old meaning.
- Jumps: `_sampleCurve` bisects between samples more than 4 px apart and lifts the pen where the gap doesn't close. Without it a
  piecewise step drew a vertical line (so did `floor`, which was always wrong). Cost measured at 1–2.5 ms per curve on a 1000 px
  canvas. The POI search drops points found at a jump (`jumpAt`), else the top of a step showed as a "maximum".
- Rejected: rewriting braces to a function call in the text (`piecewise(cond, value, …)`) before parsing: comparisons aren't
  expressions in the evaluator, and errors would point at text the user never typed; drawing open/closed dots at piece ends (left for
  later: needs the end points from the parser, not the samples); treating `{x > 0}` after `d/dx` as piecewise (ambiguous with a
  restriction; write it with a value).

## Draggable points with expression coordinates: probe the sheet, secant solve (1.50.0)

- Chosen: find which sliders a coordinate depends on by nudging each slider and evaluating the whole sheet again, and while dragging
  solve the coordinate for its slider with secant steps from the current value. Measured: one evaluation is 0.23 ms on a typical
  sheet, 2.3 ms with a 500-point non-linear fit, so a handful per pointer move is fine. Probing (not reading the text) also finds a
  slider through another row (`k = h/2; (k, 1)`) and needs no list of built-in names (`e` is Euler's number, `sin` is not s·i·n).
- Starting from the current value picks the answer on the near side for a non-linear coordinate (`c^2` from c = 1 → c = 2, not −2),
  which is what the hand expects. A target with no answer leaves the point as close as the steps got.
- Rounding: on the slider's own step, else on a 1-2-5 step worth about one grid step of the coordinate (`niceStep(grid / |slope|)`),
  so the text stays short (a = 1.65, not 1.6499999).
- Rejected: parsing the coordinate for slider names (misses names reached through other rows, needs mathlib's reserved words, which it
  doesn't export); symbolic inversion (only works for simple forms); a 2-D Newton solve for `(a + b, a − b)` (rare; left undraggable);
  re-probing on every `update()` (would cost a sheet evaluation per slider per frame while a slider plays, so the result is cached
  until a row other than a slider's value changes).

## Slider play options: in the limits editor, defaults not stored (1.49.0)

- Chosen: speed (¼×–4×) and mode (back and forth / loop / once) as two `<select>`s in the limits editor, saved in `row.slider` only
  when they differ from 1× / back and forth. The editor is already where a slider's settings live; native selects are keyboard and
  screen-reader friendly without extra code; not storing defaults keeps old notes byte-identical.
- Loop shows the top value for one frame before jumping to the bottom (`p.wrap`), so a slider with a step reaches its last value
  instead of rounding past it. Once stops at the top and saves; ▶ on a value at the top restarts from the bottom (in loop / once).
- Rejected: a free speed number (harder to read, needs validation; five steps cover slow demos to quick sweeps); a per-slider
  long-press menu on ▶ (hidden, no keyboard route); a "seconds per sweep" field (the same thing as the speed, since a sweep of any
  range takes PLAY_MS / speed, but typed and validated).

## Draggable points: only coordinates that are a slider's bare variable (1.46.0)

- Chosen: `(a, b)`, `(a, 3)`, `(a, a^2)` drag; the coordinate must be the variable itself. Cheap to detect from the row text, predictable,
  and covers the common Desmos use (a point you move by hand, and a point riding a curve).
- Rejected for now: solving `(2a + 1, b)` for a (needs a re-evaluation per pointer move, and a non-linear coordinate has 0 or several
  answers); dragging points of a list `(L, M)` (a table column already does that with "drag points").
- Note (2026-12-13): solving `(2a + 1, b)` was added in 1.50.0; see the entry above.

## Slider play: bounce, one shared frame loop, not saved while playing (1.45.0)

- Chosen: ▶ moves the value across the range and back (5 s per crossing), like Desmos's default "oscillate" mode. All playing sliders share
  one `requestAnimationFrame` loop and one `update()` per frame. Nothing is saved while it plays; the value is saved when it stops.
- Rejected: saving every frame (the save is debounced 450 ms, so it would never fire while playing; and other open windows would reload the
  note on every write); a setInterval timer (keeps running in a hidden tab; rAF pauses there); speed and loop-mode options (can be added
  later as fields of `row.slider` if asked for).
- Dragging or playing freezes an automatic range into `row.slider` (saved). Rejected: keeping the range automatic, which made the thumb
  jump when the value crossed a round number (25 → 12 changed ±30 to ±20).
- Worker answers for points of interest are now used even when the rows changed since the search began (filtered to rows still shown).
  Rejected: keep dropping them, which left dots at the old curve for the whole time a slider played or was dragged.

## Undo for deletes is a toast button, not an undo stack (1.44.0)

- Chosen: after deleting a row or table, or Clear all, a toast offers Undo for 4.2 s; it restores the previous row array only if the rows
  are untouched since (else it says why). Cheap (the old array is already immutable), covers the destructive actions that had no way back,
  and can't put rows back on top of later edits.
- Rejected: a full Ctrl+Z history over all calc edits. Each row's MathQuill/`<input>` already has its own text undo, and a calc-wide stack
  would have to fight those for Ctrl+Z focus and keep snapshots in sync with saves and storage reloads from other windows. Not worth it
  for the cases that matter. Rejected too: a confirm dialog before Clear all (slower every time, and people click through confirms).

## Audio trace: Web Audio tones, off by default, one app-wide setting (1.43.0)

- **Decision:** T on the focused graph toggles a short tone per trace step (220–880 Hz, exponential in y across the view, panned by x);
  H plays the chosen graph or t-curve as a 2 s sweep. Saved as `settings.graphTones`, also a checkbox in the ⚙ panel.
- **Why:** blind and low-vision students use the shape of a graph by ear (Desmos and SAS Graphics Accelerator do this); the speech already
  gives numbers. Pitch relative to the view, not absolute y, so any zoom uses the whole range. Off by default: sound in a classroom
  without asking is unwelcome.
- **Rejected:** a per-note setting (it is about the person, not the note); speech-only (no sense of shape); continuous tone while holding
  an arrow (repeat rate makes it a buzz; the H sweep covers "hear the whole curve").


- **Decision:** move only the POI search into a Worker (`lib/poi-worker.js`); the worker gets the rows as data and evaluates them with
  its own copy of `InkMath`, then runs the same pure `InkPOI.compute` the page uses. Drawing stays on the page (with the 1.41.0 cache).
- **Why:** measured first: after 1.41.0 a pan's frames were 13 ms, but the search after it was 277 ms in one block (a freeze); compiled
  row functions are closures and can't be posted, so the rows go instead. Keeping a sync fallback (`_computePOIs`) keeps the unit tests
  and any browser without workers working.
- **Rejected:** contours in the worker too (async drawing would leave curves missing or stale while panning, and frames are already
  ~13 ms); slicing the search across frames with a generator (one row's search alone was 115 ms, so slices would still be long);
  OffscreenCanvas rendering (a rewrite of the drawing code for little gain).


- **Decision:** ←/→ on an equation predict a step along the tangent and project back onto F = 0 with Newton (`_walkCurve`), keeping a
  "→ direction" (`k.tan`) so the walk goes continuously round closed curves and straight through self-crossings.
- **Why:** points are exact (not the marching-squares chords, which are off by up to a cell), it works off screen (the view follows),
  and it needs no stitching of the contour segments into ordered polylines (they come unordered from `InkContour.segments`).
- **Rejected:** stepping along the drawn segments (needs ordering/joining, coarse at a cell of 4 px, breaks at the view edge); "→ always
  means x increases" (stops dead at the right end of a circle, and makes vertical stretches unreachable).


- **Decision:** a `.csv`/`.tsv`/`.txt` dropped on a typed table cell fills from that cell (same as a paste); dropped anywhere else in the
  calculator pane (rows or graph) it makes a new table. A menu item does the same for keyboard users. Column names stay x_k, y_k; a header
  line in the file is skipped, not used as names.
- **Why:** drop targets that only cover the rows would let a file dropped on the graph replace the app with the file. Reusing `_pasteBlock`
  keeps one parser for pasted and dropped data (separators, decimal commas, header skip, 5000-line cap).
- **Rejected:** naming columns from the file's header (`time`, `height`) — table columns must be subscripted names the parser reads as
  lists, and renaming is one click; replacing a table's contents on drop (loses typed data silently); reading `.xlsx` (needs a zip/XML parser
  in the extension; export as CSV instead).


- **Decision:** `sin 2x` = sin(2x), `ln 3x` = ln(3x), `cos 60°` = cos(60°). For `RUN_ON` functions the bare argument takes the following
  numbers and plain names; it stops at operators, brackets and other functions (`sin x cos x` = sin(x)·cos(x)). `sqrt` is excluded.
- **Why:** this is how textbooks and students write it, and the MathQuill editor stores `\sin2x` as `sin2x`, which meant sin(2)·x: a
  wrong graph with no error. Desmos reads `sin 2x` the same way.
- **Rejected:** keeping the strict "next factor only" rule (silently wrong for common input); making it an error ("write sin(2x)")
  (annoying, and the editor produced the bad form itself); running on for `sqrt` too (`√2 x` is conventionally √2·x).

## round() rounds halves away from zero (1.38.0)

- **Decision:** `round(-2.5)` = −3, `round(2.5)` = 3. **Why:** school calculators (TI, Casio) and Desmos do; `Math.round` gives −2.
- **Rejected:** banker's rounding (surprising in class); leaving `Math.round` (inconsistent for negatives).

## Calculator rows stay plain text; the editor is a view

- **Decision:** `row.text` is the stored, evaluated, graphed value. MathQuill edits it through `fromLatex` / `toLatex`.
- **Why:** old notes keep working; graphing/evaluation didn't change; turning the editor off is trivial; copy/paste of text works.
- **Rejected:** storing LaTeX per row (migration, two sources of truth); building our own structured editor (months of work).

## MathQuill (vendored) over MathLive or a custom overlay

- **Why:** MathQuill is what Desmos-style editing is based on; click-into-fraction, selection, auto-subscripts and `/`
  behaviour come free. 0.10.1 is MPL-2.0 (file-level copyleft: keep its header, note it in `lib/vendor/LICENSES.md`).
- **Rejected:** the earlier MathML preview with a caret marker (could not place the caret in the typeset view); MathLive (larger,
  different semantics).

## One journal note for all reflections

- **Why:** the user asked for "just 1 Inkwell notebook". Per-activity notes scattered reflections.
- **Consequence:** old per-activity notes are not migrated or deleted. Messages `timecheck:page`/`timecheck:append` were removed (both
  extensions ship together from this repo).

## Timecheck extension ID is pinned

`timecheck/manifest.json` has a `key`, fixing the ID. Inkwell, the Onitry native host and `externally_connectable` rely on
it. Never change it.

## Storage keys are never renamed

User data lives under `pl:*`, `note:<id>`, `settings`. New keys only.

## Timecheck never holds an API key

Weekly review and AI features go through the Onitry desktop app's bridge (`/v1/review`) with the user's own key there.

## Element data is generated, not hand-typed

`scripts/build-elements.py` builds `lib/elements.js` from the `mendeleev` DB (MIT). 118 elements and ~3.5k isotopes with
half-lives; hand-typing would be error-prone. A few missing electronegativities are filled in the script (`EN_FILL`).

## Periodic table scales with `transform: scale`

Simple, crisp (vector), anchored to its corner; width and max-height are divided by the scale so it stays inside the window.

## Graph divider instead of a "bigger graph" mode

"Increase the view size" was read as making the graph area bigger. Dragging on the graph already pans and the wheel zooms.
If the user meant a maximize/fullscreen graph, add it as a separate feature.

## Shared code is copied, not imported

Chrome extensions cannot load files outside their folder. `shared/` is the source; `scripts/sync-shared.sh` copies; a test
fails on drift.

## Break budget and off-switch are enforced in the service worker

UI checks are convenience only. `focusStart` / `focusExtend` / `offSwitch` in `planner-bg.js` are the authority (budget cap,
code check, lockout).

## Curve parameter range defaults to 0..2pi, set by a restriction

Polar `theta` and parametric `t` run 0..2pi unless the row has `{a<=t<=b}`. Desmos defaults `t` to 0..1; rejected here because `(cos(t), sin(t))` would show a 1-radian arc
and look broken to someone who has not met that default, while a full turn is the least surprising result for the common cases (circles, roses, cardioids).
The range uses the restriction syntax rather than new syntax, so there is one way to say "only here". Rejected: a range pair `t in [0,1]` (new syntax and parser).

## Palette accents are tuned for contrast; Onitry dark uses dark text on its green

axe-core showed white on the dark Onitry green `#2ea043` was 3.37:1. The brand green can't give white button text and also pass as text on the dark background, so the dark
palette uses `#36a44b` with `#121212` text (and Ocean dark the same); light accents were darkened a few percent (`#1c7a37`, `#0967d6`, `#c32e62`, `#926119`) and the
danger reds too. Rejected: only darkening the dark green (then the accent fails as text on the tinted background), and per-element colour overrides (a hundred special cases).
`tests/palettes.test.js` now fails if any palette drifts below 4.5:1.

## `°` is 1 in degree mode (calculator)

- **Decision:** the degree sign is a constant `deg` whose value is 1 when the calculator's angle setting is degrees and π/180 in radians.
- **Why:** `sin(30°)` should be 0.5 whichever mode the user is in. Desmos has no degree mode, so there `°` is always π/180; with a mode switch that would make `sin(30°)` in degree mode read 0.0091.
- **Rejected:** always π/180 (wrong in degree mode); making `°` an error in degree mode (unfriendly).

## 2026-12-12: calculator tables are expanded into ordinary rows before evaluation

- **Chosen:** `InkMath.evaluate` turns each table into synthetic rows (`x_1 = [...]` per column, `(x_1, y_k)` per pair) and evaluates everything in one
  pass, then folds the results back into the table's row. Cells are wrapped in `( )` so any expression works, blanks become `0/0` (NaN).
- **Why:** lists, points, dependency order, "defined more than once", slider offers for unknown names and every list function already worked for rows;
  a table is just several rows. No new AST node, no second evaluator to keep in step.
- **Rejected:** a separate table evaluator (duplicated scoping rules); storing a table as plain text rows `x_1 = [1, 2, 3]` (editing a grid would mean
  rewriting text, and blank cells/columns don't round-trip).
- **Blank cells:** NaN in the middle (Desmos shows them as gaps), trailing blank lines dropped. `mean(y_1)` of a column with a gap is undefined; that is
  the honest answer, not a silent skip.


## 2026-12-12: regression rows (`data ~ model`) fit undefined names; exact when linear, Levenberg–Marquardt otherwise

- **Chosen:** the unknowns are whatever names in the row nothing defines (the same rule that offers sliders), like Desmos. Before any iteration the
  row is tested for being affine in its unknowns; if so it is solved exactly by Householder QR. Otherwise Levenberg–Marquardt with a
  central-difference Jacobian from five fixed starting points, keeping the best. Fitted values become variables for other rows.
- **Why:** most fits people type (lines, polynomials, `a sin(x) + b`) are linear in the unknowns, and an exact solve gives exact numbers
  (m = 1.99, not 1.9899999997) with no tuning; QR instead of the normal equations because polynomial fits on x up to ~100 make XᵀX
  ill-conditioned. LM is the standard robust choice for small nonlinear least squares and needs no derivative code (the symbolic `derive`
  exists but not for every function, and lists complicate it).
- **Blank cells are skipped in a fit** (unlike `mean(y_1)`, which is undefined with a gap): a fit over "the points that exist" is what a table
  with a missing measurement means, and Desmos does the same.
- **Display:** 6 significant figures; other rows use the exact values. r² for a line (linear, ≤ 2 unknowns), R² for anything else.
- **Rejected:** symbolic Jacobians (not every builtin differentiates, more code); gradient descent (slow, needs a step size); normal equations for the
  linear case (loses digits); a model parser separate from rows (the row parser already handles everything a model needs); random restarts
  (non-deterministic results that change on every keystroke).
- **`mx_1` splits to `m·x_1`:** MathQuill writes "m x₁" as `mx_{1}`, which the tokenizer used to take as one name. Desmos treats multi-letter names
  as products unless defined; we now do the same for subscripted words (whole word kept when defined, or for internal `el_`/`fm_`/`log_` names).

## 2026-12-12: the gate knows a few alias domains; they are in host_permissions

- **Chosen:** a small fixed map `SITE_ALIASES` (youtube.com → youtube-nocookie.com, youtubekids.com; x.com ↔ twitter.com), gated together with their
  site, sharing its passes; the two YouTube aliases added to `host_permissions` so the redirect works without asking.
- **Why:** these serve the same content as a page of their own; a gate that misses them is easy to get round. A redirect needs host access, and
  an optional permission can only be requested on a user gesture.
- **Rejected:** a long alias list (alternate front ends come and go, and most redirect browsers to the real site anyway); adding aliases as visible
  entries in the user's site list (clutters it, and removing youtube.com would leave its aliases behind); asking for `*://*/*` up front (a much
  broader permission warning for every user). Cost: an installed copy that updates to this version will ask the user to accept the new hosts
  (no published installs yet).

## 2026-12-12: periodic fits start from a periodogram; results tidied only when provably the same curve

- **Chosen:** a least-squares periodogram of the data gives up to 3 frequencies; the unknown that sets a sin/cos rate is mapped to each (measured
  numerically, so `b x`, `2π x/p` and other forms work) and LM starts there, with the frequency held for a first pass.
- **Rejected:** a blind grid of starting values for every unknown (slow: dozens of LM runs on a long table, and still misses fast frequencies);
  recognising model shapes by pattern (`a sin(b x + c) + d` only) — users write `sin(2π(x − c)/p)`, `cos(w x)`, damped waves.
- **Tidy:** rewrite θ by sign flips and whole/half periods only when the model is equal on the data AND at probe points off the data. A data-only
  check would accept frequency aliases (b + 2π for integer x) that draw a different curve. Fewer negative amplitudes/offsets beats fewer negative
  phases (a = 8.05, c = −2.23 rather than a = −8.05, c = 0.91).

## 2026-12-12: residuals are an ordinary row; asin no longer an editor operator name

- **Residuals:** the button inserts `e_k = data - (model)` as a normal row, rather than a hidden variable e₁ that every fit defines (Desmos). A
  visible row explains itself, can be edited or deleted, and can't collide with a name the user has. Cost: it doesn't follow later edits of the fit row.
- **asin/acos/atan:** removed from MathQuill `autoOperatorNames` and `fromLatex` spaces a function name after a letter. "a sin" (amplitude × sine)
  is far more common in a graphing calculator than typing "asin" for arcsin; `arcsin` and `sin^-1` remain. Plain-text `asin` keeps its meaning so
  saved notes don't change.
- **Fit to data** is its own button, not a second meaning of Home: Home stays predictable (the default view), and the button only appears when
  there are points to frame.

## 2026-12-12: column formulas are a field on the column, typed in the header

- **Chosen:** `formula` stored next to `name`/`cells`; the header box takes `name = formula` or a bare formula (Desmos does the same in its headers).
  Cells are kept (ignored) while a formula is set, so trying a formula and going back loses nothing.
- **Rejected:** storing the header text in `name` (older versions would then show an invalid-name error instead of the old cells; and every reader
  of `name` would have to parse it); a separate "computed column" button (one more control for something the header already expresses).
- Unnamed formula columns are allowed (plotted only) because typing `x1^2` into a header is the natural first try; a name makes it a list for other rows.

## 2026-12-12: statistics plots — conventions

- **Quartiles:** median of each half, the median itself left out for odd counts (TI-84, most school textbooks). Rejected: interpolated quartiles
  (R type 7) — they disagree with what students check by hand. `quantile` is the interpolated one, named differently on purpose.
- **Histogram bars** aligned to multiples of the width (60–70, 70–80), not to the minimum: round edges are what people expect to read off.
  Default width from √n bars rounded to 1/2/5 × 10ᵏ. Rejected: Desmos' fixed default of 1 (useless for scores out of 100).
- **histogram/boxplot only as whole rows:** they are pictures, not numbers; inside an expression they give a clear error. Rejected: returning a
  list of counts (would need a second name for the drawing, and `2 histogram(L)` would silently mean something odd).

## 2026-12-12: fit uncertainty as ± one standard error

- **Chosen:** the classical asymptotic standard error, s²(JᵀJ)⁻¹, shown as "± se" to 2 significant figures. Same as spreadsheet LINEST and
  most fitting tools for least squares, so numbers can be compared.
- **Rejected:** 95% confidence intervals (need the t distribution and a choice of level users rarely know they made); bootstrap (slow, random).


## 2026-12-12: points of interest round 2 — one dot per place, touches, level points

- **One dot per place with every name** (`(0, 2)  maximum, y-intercept`) instead of first-found-wins. Rejected: a priority order between kinds
  (any order hides something true: the top of a circle is both), and separate stacked dots (they cover each other and the click picks one at random).
- **Level points of equations** (top/bottom) only, not leftmost/rightmost points: "maximum/minimum" means largest/smallest y everywhere else in the
  calculator. Classification from y'' = −Fxx/Fy; singular points (vanishing gradient compared with 3 px away) are skipped rather than guessed.
- **Touches** are accepted only when the curves come within 0.05 px after refining. A near miss of a few pixels gets no dot: a dot claims the
  curves meet. For two equations the touch is refined with Newton on (F, Fx·Hy − Fy·Hx) because (F, H) has a singular Jacobian at a tangency.
- **No search while the view is moving:** equations can take ~40 ms (contour grid); the previous points are kept during drag/zoom and the search
  runs once it settles. Rejected: a coarser grid while moving (points would jump between two answers).

## 2026-12-12: table column looks and dragging points

- **Looks saved on the column** (`color`, `style`, `drag` next to `name`/`cells`), only when not the default, so older saved notes and older
  Inkwell versions are unaffected. Rejected: a per-row style (two y columns usually want different looks) and a style row in the table grid
  (takes a line of every table for something set once).
- **Default colours per column** follow the row's colour round the palette. Rejected: keeping every column in the row's colour (the old
  behaviour; two series look like one).
- **Dragging is opt-in per column.** Rejected: every table point draggable — a press on a point would stop panning there, and data typed from
  an experiment would get nudged by accident.
- **Dragged values snap to a power-of-ten step** about one pixel wide (0.1 at 40 px/unit) and are written as short decimals (`stepText`).
  Rejected: raw coordinates (cells like 2.3171875) and a fixed step (useless zoomed in or out).
- **Saved once when the drag ends** (`onPointDragEnd` → `onChange`); cells and graph update on every move without a store write.

## 2026-12-12: keyboard and screen-reader access to the graph

- **The canvas itself is the focus target** with `role=application` and a live region, rather than an offscreen list of every point.
  Arrow keys need to reach the page (application role), and one focus stop keeps Tab order short. Rejected: a hidden `<ul>` of all
  points of interest (stale on every pan/zoom, long for busy graphs, and no way to trace a curve); `role=img` (screen readers would keep
  the arrow keys for reading).
- **↑/↓ choose, ←/→ trace, Page Up/Down points of interest**, close to Desmos' audio-trace keys so people who know one know the other.
  Rejected: Alt+←/→ for points (Chrome's Back), Ctrl+arrows for panning (macOS switches desktops).
- **Trace steps on the minor grid** (0.5 at the default zoom) and snaps to it, so spoken x values are round. Zoom changes the step.
  Rejected: a pixel step (unreadable numbers like 0.4625, hundreds of presses to cross the view).
- **Choosing with ↑/↓ selects the row without focusing it**, so the highlight on the graph and in the list agree but focus stays put.
- **Spoken labels come from the row text**, lightly rewritten for speech (x₁, θ, ², minus sign). Rejected: MathQuill's mathspeak
  (only exists for mounted rows, and is verbose: "y equals sine left parenthesis x right parenthesis").

## 2026-12-12: random numbers are hashed from a per-row seed

- **Value = hash(seed, place in row, index)**, the seed being the row's `seed` or a hash of its id. Every evaluation (each keystroke)
  gives the same numbers, and two `random()` calls in one row differ. Rejected: `Math.random()` at evaluation (numbers jump on every
  keystroke and every graph redraw); a seeded stream consumed in call order (the order of compiles varies: lazy definitions, a row
  compiled twice for graph and value, so the same call would get different numbers).
- **The seed lives on the row that has the call**, and only after the first 🎲 press, so existing notes don't change shape.
  Rejected: one seed per note with a global "reroll all" (rolling one die would reroll every other row's numbers).
- `randint` included because dice and "pick a number from 1 to 30" are the common classroom uses; `random(L)` (pick from a list)
  left out: `L[randint(1, length(L))]` does it.

## 2026-12-12: fits over part of the data; no weights yet

- **`{ }` after a fit picks data points**, read per point (`{x_1 < 10}` keeps the points whose x₁ is under 10). Same braces as graph
  restrictions, so nothing new to learn. The curve is still drawn everywhere (as Desmos does), so you can see how the model extrapolates.
  Rejected: drawing the curve only over the kept range (hides the extrapolation, which is often the point of fitting part of the data).
- **Weights deferred.** School calculators have no standard notation for weighted fits; candidates (`weights w_1` after the model,
  `{weight = w_1}`) are either new syntax or overload `{ }`. Mathematically `sqrt(w_1) y_1 ~ sqrt(w_1)(m x_1 + b)` gives the weighted
  estimates today, but then no curve is drawn and R² is computed on the scaled values, so it is not offered as the answer.

