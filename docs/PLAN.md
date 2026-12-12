# Work plan (living document)

What is being worked on now, what is queued, and why. Update it when a task starts or finishes. History lives in
`PROGRESS.md`; how things work lives in `ARCHITECTURE.md`. This file is the "what next".

Last updated: 2026-12-12.

## Now

1. **Calculator tables** (Desmos-style). A row type with editable columns (`x_1`, `y_1`, ...). The table's points are
   plotted, and each column is a list that other rows can use (`mean(y_1)`, `y = m x + b` next to the data). Students
   use tables constantly, and they're the biggest gap left compared with Desmos.
2. **Regression rows**: `y_1 ~ m x_1 + b` fits the unknown names by least squares (Gauss-Newton, so it also handles
   `y_1 ~ a e^(k x_1)`), shows the fitted values and r², and draws the curve. Builds on tables and lists.

## Queued (rough priority)

- Points of interest: tangent touches between curves, extrema of implicit curves (`x^2 + y^2 = 9` top/bottom).
- `log_{x+1}(8)` (a base that is an expression), `random()` (needs a reroll button: values change every evaluation).
- `typeset()` for rows with `=` and `{ }` (the plain-text mode shows those untypeset).
- Histograms / box plots of a list.
- Timecheck: pen test of the gate against the default site list (see PROGRESS 2026-12-0x "Not verified / left").
- Store listing prep for Inkwell and Timecheck (screenshots, descriptions). Needs the user's go-ahead before anything is published.

## Done this session (2026-12-12), newest first

- 1.24.1: `1 000` is an error (was 0), `50% of 80`, panels fit a narrow graph.
- 1.24.0: `?` panel of clickable examples (`InkMath.EXAMPLES`, each one tested).
- 1.23.0: `7 mod 3`, `5 choose 2`, `log2(8)` / `log10(x)` (were wrong), `nthroot`, `\sqrt[n]{x}`, log base typeset as a subscript.
- 1.22.0: points of interest on implicit and parametric curves, and between two equations.
- 1.15.0 to 1.21.0: statistics, lists, filters, comprehensions, `fit`, `sin^2(x)`, `log_2`, degrees `°`, `gamma` accuracy, `\binom`, floor/ceil.
