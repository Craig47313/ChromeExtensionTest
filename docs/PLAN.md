# Work plan (living document)

What is being worked on now, what is queued, and why. Update it when a task starts or finishes. History lives in
`PROGRESS.md`; how things work lives in `ARCHITECTURE.md`. This file is the "what next".

Last updated: 2026-12-12.

## Now

1. **Session report** for the user (an artifact with screenshots: what changed in Inkwell, Timecheck and Onitry this session) and a fresh
   improvement plan (below, "Next round").

## Queued (rough priority)

- Points of interest: curves given by t crossing other curves (param × graph / equation / param); self-crossings of one equation.

- `log_{x+1}(8)` (a base that is an expression), `random()` (needs a reroll button: values change every evaluation).
- `typeset()` for rows with `=` and `{ }` (the plain-text mode shows those untypeset).
- Tables: per-column colours; lines between points.
- Fits: weights.
- Store listing prep for Inkwell and Timecheck (screenshots, descriptions). Needs the user's go-ahead before anything is published.

## Done this session (2026-12-12), newest first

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
