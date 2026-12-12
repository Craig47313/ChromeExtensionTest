# Work plan (living document)

What is being worked on now, what is queued, and why. Update it when a task starts or finishes. History lives in
`PROGRESS.md`; how things work lives in `ARCHITECTURE.md`. This file is the "what next".

Last updated: 2026-12-12.

## Now

1. **Heavy equations off the main thread** (next-round item 2).

## Next round (rough priority; also in the session report artifact)

1. ~~Points of interest round 3~~ done in 1.32.0.
2. Heavy equations off the main thread: contour + points of interest in a Worker (`sin(x y) = 0.5` costs ~40 ms per search today).
3. ~~Save the graph as an image~~: download existed; copy as image added in 1.33.0. SVG not planned.
4. ~~Tables: per-column colours, lines between points, drag a plotted point to edit its cell.~~ Done in 1.34.0.
5. Fits: ~~a restricted range `y_1 ~ m x_1 + b {x_1 < 10}`~~ done in 1.37.0; weights deferred (no clear notation, see DECISIONS).
6. ~~Keyboard / screen reader access to the graph~~ done in 1.35.0 (trace, points of interest, live region). Left: hearing it with a real screen reader.
7. ~~Small parser gaps~~: `log_{x+1}(8)` done in 1.35.0; `random()` / `randint()` with a reroll button done in 1.36.0; `typeset()` for `=` and `{ }` dropped (unused by the app).
   A parser audit (~150 typed expressions) gave 1.38.0: `sin 2x`, `cos 60°`, `2E3`, `10⁻²`, `1½`, `round(-2.5)`, `2\pi r` in the editor.
8. Timecheck 0.8.4: check Chrome's prompt for the two new host permissions on a real profile updated from 0.8.3 (**needs a person**).
9. Store listing prep for Inkwell and Timecheck (screenshots, descriptions). **Needs the user's go-ahead** before anything is published.

## Done this session (2026-12-12), newest first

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
