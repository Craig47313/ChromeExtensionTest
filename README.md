# Inkwell: notes and drawing for Chrome

Inkwell is a Manifest V3 Chrome extension for notes, drawings, stickies and a Desmos-style graphing calculator. It runs in Chrome's side panel, next to the page you're reading, and it can also open in a full tab. You can clip text from websites and draw directly on top of any page.

> The planner that briefly lived here is now its own extension, **Timecheck**, in [`timecheck/`](timecheck/).

**The guide is built in:** ⋯ → **Guide** (or the link at the bottom of the calculator's **?** panel) opens a page with every feature and buttons that open its examples in a new calculator note. The source is `guide.html`.

**Chrome Web Store:** `node scripts/build-store.js` makes the upload zips for both extensions in `build/store/`; listing text, permission reasons and the upload order are in [`docs/STORE.md`](docs/STORE.md), the privacy policy in [`PRIVACY.md`](PRIVACY.md).

## Features


**Rich-text notes**
- Bold, italic, underline, strikethrough, headings, bulleted/numbered lists, **checklists**, quotes, code blocks, links and dividers
- Markdown-style shortcuts: at the start of a line type `#`, `##`, `-`, `1.`, `[]`, `>` or ```` ``` ```` and then a space
- Images, whether pasted, dropped or inserted, always sit on their own line, with the text continuing below
- **Inline sketches:** insert a fixed-size sketch (or a copy of one of your stickies) into a note. Double-click it to edit.
- Paste rich content: pasted web content is cleaned of scripts and styles
- Export a note to Markdown, or copy it as Markdown

**New ▾ menu:** create a Note, Drawing, Sticky or Calculator, or open Quick calc

**Stickies**
- Fixed-size drawings (wide, square, tall or banner) on colored paper, made for quick sketches
- You can insert them into any note as inline sketches

**Drawing notes**
- Pen, highlighter, eraser, line, arrow, rectangle, ellipse, text and pan tools
- Select tool: click or drag a box to select shapes, then move them, resize them from the corner handle, recolor them, duplicate them, bring them to the front or send them to the back, or delete them. Double-click text to edit it.
- Smooth strokes. The eraser end of a stylus works as an eraser.
- Color palette and custom colors, adjustable brush sizes (each tool remembers its own)
- Infinite canvas with pan (scroll, Space+drag or the hand tool) and zoom (Ctrl+scroll)
- Plain, dotted, grid or lined paper
- Paste, drop or insert images to sketch over
- Undo/redo, export to PNG, copy as an image
- Drawings are stored as vectors, so they stay sharp at any zoom level

**Calculator and graphing (Desmos-style)**
- A **Calculator** note type: a numbered list of expressions next to a live graph. Each row has an ✕ to delete it (an **Undo** button appears for a few seconds after deleting a row or table, or clearing them all), and like Desmos there's always an empty row at the bottom for the next expression.
- **Points of interest:** gray dots mark zeros, intersections between curves (also where two curves only touch, and where a curve crosses itself, like a figure eight), maxima/minima (also the top and bottom of an equation's curve, like a circle) and y-intercepts. One place gets one dot, with every name it has (`maximum, y-intercept`). Hover over a dot to see its coordinates, or click it to pin them.
- **The graph from the keyboard (and screen readers):** Tab to the graph. ↑ ↓ choose a curve, ← → trace along it (an equation like a circle too, all the way round), Page Up / Page Down jump between its points of interest, + and − zoom, 0 goes home, Shift + arrows move the view, Enter pins a point's label, Esc stops. **T** turns on tones (each step beeps, higher further up, left/right by x) and **H** plays the chosen curve from left to right as a rising and falling tone. Each step is read aloud by a screen reader, for example "intersection with y = 2, (2.449, 2)". Curves are named the way they read: a piecewise row as "y = (−x if x < 0, x² otherwise)", a restriction as "y = x² when 0 ≤ x ≤ 2".
- **Resize the graph:** drag the divider between the expression list and the graph (or focus it and use the arrow keys). Side by side it sets the list's width; in a narrow panel, where the graph is on top, it sets the graph's height. Double-click the divider to reset. Dragging on the graph itself still pans it, and the scroll wheel zooms.
- **Tables:** `+ Table` under the rows adds a table with columns x₁ and y₁. Type values (Enter moves down a line); the points are plotted, and each column is a list you can use in other rows, like `mean(y_1)` or `slope(x_1, y_1)`. `+` adds a column, the × on a column header removes it, and you can rename a column (type `x1` for x₁). Paste a block copied from a spreadsheet into a cell to fill the table from there, or drop a `.csv` / `.tsv` / `.txt` file on the calculator (onto a cell to fill from it, anywhere else for a new table); **Import table from a file…** (and **Download table as CSV** to take a table out again) in the note menu does the same from the keyboard. Type a formula in a column header (`y1 = x1^2`, or just `x1^2`) and the column is worked out from the others; sliders in it update the cells. The coloured dot on a column's header picks its colour, points or a line through them, and **Drag points on the graph**: then you can move that column's points with the mouse and the cells follow.
- **Statistics plots:** `histogram(L, 10)` draws bars of width 10 (leave the width out for a round one), `boxplot(L)` a box and whiskers with outliers marked; the numbers (quartiles, bar width) show under the row. `quartile(L, 1)` and `quantile(L, 0.9)` give single values.
- **Textbook notation:** `sin 2x` is sin(2x), `cos 60°` is 0.5, `ln 3x` is ln(3x) (a function without brackets takes the plain product after it; `sin x cos x` is still sin(x)·cos(x)). `2E3`, `10⁻²`, `x²` and fractions like `1½` are read as typed. `round(-2.5)` is −3, as on a calculator.
- **Random numbers:** `random()` (0 to 1), `random(10)` (a list of ten), `randint(1, 6)` (a die), `randint(1, 6, 20)` (twenty dice). They stay the same while you type; the 🎲 button on the row rolls again.
- **Fitting (regression):** under a table, type `y1~mx1+b` (shows as y₁ ~ m x₁ + b) to fit a line: the row shows m, b and r², draws the line, and other rows can use m and b. Any model works, like `y_1 ~ a e^(k x_1)` or `y_1 ~ a x_1^2 + b x_1 + c`; the names you haven't defined are the ones it finds; each value shows ± its standard error when there are more points than unknowns. Blank cells are skipped. Waves like `y_1 ~ a sin(b x_1 + c) + d` find their frequency from the data. Put a condition after a fit to use only part of the data: `y_1 ~ m x_1 + b {x_1 < 10}` (the fit says how many points it used). The **residuals** button under a fit adds a row with data − model, and the fit-to-data button under the table's + frames your points.
- **Examples panel (? icon, under the wrench):** a short list of what the calculator understands (powers, roots, `mod`, `choose`, `log2`, curves, regions, lists, statistics, derivatives, sums, limits, Taylor polynomials). Click an example to add it as a row.
- **Calc settings (wrench icon):** turn typeset math on or off, switch radians/degrees, toggle the grid, minor gridlines, axis numbers and axes, set the exact x/y view range, add axis labels, use a square grid, and choose which points of interest to show
- **Quick calc** (the calculator icon in the header, or Ctrl+Alt+C) is a scratch calculator that isn't saved to your notes. Press **✓ Save** to keep it.
- Plain math shows its answer (`1348 - 4` = 1344). Click the answer to copy it.
- Anything with `x` is graphed: `x^2 - 3`, `y = sin(x)`, `f(x) = x^2/4`. `x = 2` draws a vertical line and `(1, 2)` plots a point.
- Variables and sliders: `a = 3` gets a slider. If you use an undefined letter, an **add slider** button appears for it. Press ▶ to play a slider (the value moves back and forth and everything that uses it follows); click the numbers at its ends to set its limits and step (`0 ≤ n ≤ 10`, step 1), how fast ▶ plays it (¼× to 4×) and whether it goes back and forth, loops from the bottom again, or plays once up to the top and stops. A point like `(a, b)` whose coordinates are sliders has a soft ring: drag it on the graph and the sliders follow (`(a, a^2)` slides along its curve). Coordinates can be expressions too, like `(2a + 1, -b)` or `(c^2, 3)`: the slider is worked out so the point lands under the pointer (a coordinate that needs two sliders, like `(a + b, a - b)`, can't be dragged). From the keyboard: choose it on the graph, press Enter to pick it up, move it with the arrows, Enter to put it down or Escape to put it back.
- Define your own functions and reuse them: `g(t) = 2t` then `g(4)`
- Textbook notation: `sin^2(x)`, `cos^-1(x)` (arccos), `log_2(8)`, `atan2(y, x)`, and the degree sign (`sin(30°)`, also `60 deg`).
- Implicit multiplication (`2x`, `3(x+1)`, `2pi`), `|x|`, `5!`, `%`, and functions such as `sin cos tan asin acos atan sinh cosh tanh asinh acosh atanh sqrt cbrt ln log exp abs floor ceil round trunc min max mod gcd lcm nCr nPr` (`arcsin`, `arcsinh` and `arsinh` work too, and `∛8` is `cbrt(8)`), plus statistics of the numbers you give (`mean(2,4,9)`, `median`, `mode`, `stdev`, `stdevp`, `variance`, `iqr`). `mode` lists every value that ties for most frequent.
- **Lists** like Desmos: `L = [1, 2, 3]`, ranges `[1...10]` and `[2, 4...20]`, `L[2]` (numbered from 1), filters `L[L>2]`, comprehensions `[n^2 for n = [1...5]]` (or the TI-84's `seq(n^2, n, 1, 5)`, with an optional step as a fifth number; `[1..5]` with two dots is a range too), a least-squares line (`slope`, `intercept`, `corr` of two lists), maths on whole lists (`L^2 + 1`, `sqrt(L)`), `total mean median mode stdev iqr min max length sort reverse join` of a list, and scatter plots `(L, M)`.
- Drag to pan and scroll to zoom. Hover over a curve to see coordinates. Click a row's color dot to hide that curve, or right-click it to change the color.
- **Derivatives:** `d/dx x^2`, `d/dx sin(2x)`, `diff(x^3, x)`, or `f'(x)` / `f''(x)` for a function you defined. They're exact (product, quotient, chain and power rules; degrees mode is respected), graphed like any curve, and the row shows the derivative it worked out (`d/dx x^3` shows `3x²`). `d/dx` takes the whole product or quotient after it, so `d/dx 5x` is 5 and `d/dx 1/x` is −1/x²; a `+` or `−` ends it (`d/dx x^2 + 1` is 2x + 1). In the typeset editor, `/` after `d/dx` puts only what follows d/dx on top. Results read like you'd write them: `d/dx (x^2 + 1)^3` shows 6x(x² + 1)², `d/dx x^3/6` shows x²/2. A decimal that's a multiple of e shows it too (= e/2). Second derivatives can be written as in a textbook: `d^2/dx^2 x^3` is 6x (`d^3/dx^3` and so on), and in the typeset editor `d^2`, →, `/` puts d² over the bar.
- **Integrals:** `int(x^2, x, 0, 1)` or `int_0^1 x^2 dx` (also `∫`, `integral`). Bounds can be `inf` or `∞`, and a bound can be `x`, so `F(x) = int(sin(t), t, 0, x)` draws the area function. Computed numerically (adaptive Gauss–Kronrod).
- **Limits:** `lim(sin(x)/x, x, 0)` = 1 (`limit(…)` works too), `lim((1 + 1/n)^n, n, inf)` = 2.718281828, `lim(1/x^2, x, 0)` = ∞. Add `1` or `-1` as a fourth argument for the limit from the right or left (`lim(floor(x), x, 2, -1)` = 1); `lim(f, 0)` means in x. When there is no limit the row says why: the two sides differ (`lim(abs(x)/x, x, 0)`: from the left −1, from the right 1), it keeps changing (`sin(1/x)` at 0), or it isn't defined there. A limit is a number anywhere, so `f(x) = lim((sin(x + h) - sin(x))/h, h, 0)` draws cos x; a limit that doesn't depend on x is worked out once, so even a limit of a limit inside an equation is quick. Worked out numerically, so limits that settle extremely slowly (like `1/ln(x)` at ∞) come out undefined. Pasted LaTeX `\lim_{x\to 0^+}` works too.
- **Taylor polynomials:** `taylor(sin(x), x, 0, 5)` draws the polynomial and writes it out under the row (x − x³/6 + x⁵/120). The arguments are the expression, the variable, the point and the degree (up to 20); `taylor(cos(x), 6)` means in x at 0. Works with your own functions and sliders (`taylor(e^(a x), x, 0, 3)`), and `T(x) = taylor(…)` makes a function you can use (`T(1)`). Coefficients are exact where they can be (1/6, √2/2, 62/2835). Not for floor, piecewise or lists. `d/dx taylor(sin(x), x, 0, 5)` and `T'(x)` give the derivative (1 − x²/2 + x⁴/24), and around a point other than 0 the coefficients can be exact in e (`taylor(e^x, x, 1, 3)` = e + e(x − 1) + …).
- **Typeset math editor (Desmos-style):** every row is an editor that shows the math as you type it. Click anywhere in it, including inside a numerator, denominator, exponent or under a root, and keep typing there; drag or use Shift+arrows to select. Typing `/` makes a fraction with the caret in the denominator (everything you type stays in it until you press →), `^` opens an exponent (a `+` or `-` after a digit leaves it), `sqrt` gives a root, `int` gives ∫ with boxes for the limits (↑ for the upper one), `d/dx` is a fraction too, and `pi`, `tau` turn into symbols. Brackets close themselves and show both sides at once, `*` shows as ·, and **a number typed after a letter becomes a subscript, so `x1` is the variable x₁** (`x12` is x₁₂, and `x1 = 5` gets a slider like any variable). Arrow keys move between rows; Enter starts the next one. Rows are still stored as plain text (`x^2/(4+1)`), so older notes, graphing and copying work as before. **Wrench → Calc settings → Typeset math** turns the editor off for plain text rows. The editor is MathQuill (MPL-2.0) with jQuery, in `lib/vendor/`.
- Download the graph as a PNG, copy it as an image (to paste into a document), or copy the expressions
- **Periodic table** (the atom icon in the header, or New ▾ → Periodic table) floats in a corner and stays there while you move between notes. Click an element, or type a symbol, name or number in its search box. The chips under the table copy the atomic number, atomic mass and electronegativity as bare numbers, ready to paste into a calculator row. The ▸ button shows everything else (ionization energy, electron affinity, density, melting and boiling points in K and °C, radius, configuration, oxidation states) and the isotope list (mass, abundance, half-life, spin), each value one click to copy. ⇲ moves it to the next corner; Esc closes it. **− / +** (or Ctrl + scroll over it, or dragging the handle on its inner corner) scale the whole table up or down, and the size is remembered; double-click the handle for normal size. Data comes from the `mendeleev` package (MIT); `scripts/build-elements.py` regenerates `lib/elements.js`.
- **Piecewise functions:** `y = {x < 0: -x, x^2}` takes the first part whose condition holds; the last part can have no condition (everything else), and without one the curve stops there. Conditions can chain (`0 <= x < 1: 2`), and `{x > 0}` on its own is 1 where it holds. Works in functions (`f(x) = {x < 1: x^3, 2 - x}`, then `f'(x)`), equations and sliders. Jumps are drawn as breaks, with no vertical line (floor(x) too), and get no points of interest. Where a piece starts or ends at one of its conditions the graph puts the textbook dots there: filled where the function has its value, open where it doesn't (`{x < 1: 0, 2}` has an open dot at (1, 0) and a filled one at (1, 2)); a boundary the curve passes through smoothly gets none.
- **Probability (TI-84 names):** `normalpdf(x, μ, σ)`, `normalcdf(lo, hi, μ, σ)` (μ and σ can be left off for the standard normal; use `-inf` / `inf` for an open end), `invNorm(area, μ, σ)`; `binompdf(n, p, k)`, `binomcdf(n, p, k)`; `poissonpdf(μ, k)`, `poissoncdf(μ, k)`; `geometpdf(p, k)`, `geometcdf(p, k)`; `tpdf(t, df)`, `tcdf(lo, hi, df)`, `invT(area, df)`; `chisqpdf(x, df)`, `chisqcdf(lo, hi, df)` (TI's χ²pdf, χ²cdf); `Fpdf(x, df1, df2)`, `Fcdf(lo, hi, df1, df2)`; and `erf(x)`. Critical values without a table: `invChisq(area, df)` and `invF(area, df1, df2)` (area to the left, like `invNorm`), `invBinom(area, n, p)` and `invPoisson(area, μ)` (the smallest k whose cdf reaches the area, as on the TI-Nspire). To shade an area, write it as an inequality with a restriction: `y <= normalpdf(x) {y >= 0, -1 <= x <= 1}`. They take lists (`binompdf(10, 0.5, [0...10])`), graph (`y = normalpdf(x, 70, 10)`) and say which argument is wrong (`binompdf: p must be from 0 to 1`). Accurate to about 12 digits, also for big n and degrees of freedom. Lower-case spellings (`invnorm`, `invt`, `fpdf`, `fcdf`, `invbinom`, `invchisq`, …) work too.
- **Solving equations:** an equation in x alone, like `x^2 - 3x = 4` or `sin(x) = 0.5`, lists its real solutions under the row (x = −1, x = 4), with exact forms where they have one (x = 1.414213562 = √2, π/6, (3 − √5)/2). Equations in y alone work the same way, and the list follows sliders. Solutions are searched from −1,000,000 to 1,000,000 (a polynomial's are all found, at any size); an equation with infinitely many shows the 6 nearest 0. A polynomial equation also lists its complex solutions: `x^2 + 2x + 5 = 0` gives x = −1 ± 2i, and `x^3 = 1` gives x = 1 and x = −1/2 ± (√3/2)i. An inequality in x alone shows where it holds: `x^2 < 4` gives −2 < x < 2, `x^2 >= 2` gives x ≤ −√2 or x ≥ √2, `1/x > 0` gives x > 0.
- **Complex numbers:** `i` is √−1 (unless you define `i` yourself): `(1 + 2i)(3 - i)` = 5 + 5i, `e^(i pi)` = −1, `sqrt(-4) + i` = 3i, `(1 + i)^8` = 16. `|z|`, `arg(z)`, `real(z)`, `imag(z)` and `conj(z)` give the parts; `sqrt`, `exp`, `ln`, `log`, the trig functions and powers work on complex numbers (principal values). Name one (`z = 3 + 4i`) and use it in other rows or functions (`f(1 + i)`). Results show exact forms where they have one (`cos(pi/3) + i sin(pi/3)` = 0.5 + 0.8660254038i = 1/2 + √3/2 i). A curve or equation can use complex numbers where its value is real: `y = real(e^(i x))`, `|x + i y| = 2` (a circle). Lists of complex numbers work too: `[e^(2 pi i k/5) for k = [1...5]]` gives the fifth roots of unity, and `total`, `product`, `mean` and `length` take them. A complex result is drawn on the graph as a dot at (real part, imaginary part); click its icon to hide it. Under a complex result its polar form is listed: `1 + i` shows r = √2 and θ = π/4 (θ in degrees when the angle setting is degrees). `2 cis(pi/3)` writes a number in polar form (cis θ = cos θ + i sin θ). When a and b are sliders, drag the dot of `z = a + b i` around the plane and the sliders follow; it stays on the graph when it lands on the real axis. A row without `i` stays real, so `sqrt(-4)` alone is undefined.
- **Systems of equations:** `solve(2x + y = 5, x - y = 1)` lists x = 2, y = 1 under the row. Up to 6 equations; the unknowns are x and y and any name you haven't defined (`solve(p + q = 10, p - q = 4)`), while sliders and other rows count as numbers. Linear systems are solved exactly and say when there is no solution or there are infinitely many. Others, like a circle and a line (`solve(x^2 + y^2 = 25, y = x + 1)` gives (−4, −3) and (3, 4)), are searched for near 0, so a solution far away can be missed. One polynomial equation in one unknown gets all its solutions, complex ones too: `solve(z^3 = 1)` lists z = 1 and z = −1/2 ± (√3/2)i, and `solve(x^2 = -4)` lists x = ±2i. Complex coefficients work too, for the De Moivre exercises: `solve(z^3 = -8i)` lists −√3 − i, 2i and √3 − i, and `solve(z^2 = w)` with `w = 3 + 4i` gives ±(2 + i). Values come with exact forms ((3 − √5)/2, π/6) when they have one. When the unknowns are x and y, the solutions are also drawn as dots on the graph (click the row's dot to hide them).
- **Exact values:** when a result is a fraction, a multiple of π or a square root that the decimal can't show, it is written next to it: `sin(60°)` = 0.8660254038 = √3/2, `atan(1)` = 0.7853981634 = π/4, `2/7 + 1/3` = 0.619047619 = 13/21. Click it to copy (`sqrt(3)/2`). Sums with roots are found too: (3 − √5)/2, 1 + √2, and two roots like `cos(15°)` = (√2 + √6)/4 or `1/(sqrt(3) + sqrt(2))` = √3 − √2; longer sums like 1 + √2 + √3 aren't. Found by checking the number against small fractions and roots, so it appears only when the match is exact to about 11 digits (13 for roots). Lists and matrices get an exact copy too when one of their items needs it: `[1...4]/3` = [1/3, 2/3, 1, 4/3], and `rref` or `inv` with thirds shows a second grid in fractions.
- **Whole numbers and vectors:** `factor(360)` gives the prime factors [2, 2, 2, 3, 3, 5] and shows 360 = 2³ · 3² · 5; `divisors(36)`, `isprime(97)` (1 or 0, so `total(isprime([1...100]))` counts primes), `primes(1, 50)`. Vectors are lists: `dot(u, v)`, `cross(u, v)`, `norm(v)` (length), `unit(v)`, `angle(u, v)` (in degrees or radians, following the angle setting). TI spellings `isPrime`, `crossP`, `dotP` work too.
- **Matrices:** type rows in brackets, `A = [[4, 7], [2, 6]]`, and the result is drawn as a matrix. `A + B`, `A − B`, `2A`, `A * B` (the matrix product; a list is a column, so `inv(A) * [5, 1]` solves a system), `A^2`, `A^(-1)`; `det(A)`, `inv(A)`, `rref(A)` (the last column of `rref([[2, 1, 5], [1, -1, 1]])` is the solution of 2x + y = 5, x − y = 1), `transpose(A)`, `trace(A)`, `dim(A)`, `identity(3)`; `A[2]` is row 2 and `A[2][1]` an entry. `eig(A)` lists the eigenvalues, complex ones too (`eig([[1, 2], [3, 4]])` = (5 ± √33)/2, `eig([[0, -1], [1, 0]])` = [−i, i], drawn as dots). `eigvec(A)` gives the eigenvectors as the columns of a matrix, in the same order, in whole numbers where they can be (`eigvec([[4, 1], [2, 3]])` has columns (1, −2) and (1, 1)); a matrix with too few eigenvectors, or complex ones, says so. `diag([2, 5])` is a diagonal matrix (and `diag(A)` the diagonal of A), so `P * diag(eig(A)) * inv(P)` gives A back. `eigenvalues`, `eigenvectors`, `eigVl` and `eigVc` work too. `chisqtest(A)` is the χ² test of independence on a table of counts. Click a matrix to copy it as `[[0.6, -0.7], [-0.2, 0.4]]`.
- **Tests and confidence intervals:** `ttest(L, μ₀)` (or from summary numbers `ttest(x̄, s, n, μ₀)`, two samples `ttest(L₁, L₂)`), `ztest(L, σ, μ₀)`, `proptest(x, n, p₀)` and `proptest(x₁, n₁, x₂, n₂)`, `chisqgof(observed, expected)`; `tinterval(L, 95)`, `zinterval(L, σ)`, `propinterval(x, n)`. A test's row shows the statistic, df and the p-value for ≠, < and > (the value is p for ≠; −1 or 1 as a last argument picks < or >); an interval's row shows [low, high] with the centre and margin of error. Two-sample t is Welch's (unpooled), proportion intervals are the usual (Wald) ones. The slope of a line has its own test and interval, `linregttest(X, Y)` and `linregtint(X, Y, 95)` (t, df, p, a, b, s, r², r), `anova(L₁, L₂, L₃)` compares the means of 2 to 20 groups, and `ftest(L₁, L₂)` (or `ftest(s₁, n₁, s₂, n₂)`) compares two variances; the TI-84 names `LinRegTTest`, `LinRegTInt` and `ANOVA` work too. `stats(L)` gives the five-number summary with n, x̄, s, σ, Σx and Σx² under it; `unique`, `var`, `varp`, `cov`, `covp`, `spearman`, `mad` and `count` work as in Desmos, and `rank(A)`, `nullspace(A)` and `proj(u, v)` for matrices and vectors. A misspelt function name says so and suggests the nearest one (`rnak(A)`: did you mean rank?).
- **Equations and inequalities:** type `x^2+y^2=1`, `x^2/9+y^2/4=1`, `x=y^2`, `sin(x)=cos(y)` or `x*y=1` and the curve is drawn (in the editor `+`, `-` and `=` leave an exponent, so it types as written). `y>x^2`, `y<=-x+1`, `x>3` (also `≤ ≥`) shade the region where they hold, with a dashed edge for `<` and `>` and a solid one for `<=` and `>=`. Sliders and your own functions work inside them (`x^2+y^2=r^2`, `y<f(x)`). Click a curve to select its row. Not supported yet: chained inequalities as a row of their own (`1<x<3`).
- **Slope fields:** `dy/dx = x - y` (or `y' = x - y`; in the editor type `dy/dx`) draws short segments of that slope all over the graph. Under it, `y(0) = 1` draws the solution through (0, 1), with a dot where it starts; add as many starting points as you like, and each uses the nearest slope field above it. Then `y(2)` in a row below gives the solution's value at 2 (`y([1, 2, 3])` for several). Solutions are worked out numerically to about 12 digits and stop where they blow up (`dy/dx = y^2`, `y(0) = 1` ends at x = 1) or the slope stops being defined. With sliders in the start (`y(a) = b`), drag its dot on the graph to move the solution. **Second-order equations:** `y'' = -y` (or `y″`, or d²y/dx²; `y'` may appear on the right, as in `y'' = -0.5y' - 4y` for a damped spring) with `y(0) = 1` and `y'(0) = 0` in rows under it draws the solution through (0, 1) starting with slope 0, here cos x. **Euler's method:** `euler(2, 4)` under a start goes from it to x = 2 in 4 equal steps: the row shows the estimate, the step size, each step and the solution's own value to compare, and the steps are drawn on the graph. **Riemann sums:** `leftsum(x^2, 0, 2, 4)` adds up 4 rectangles of width 0.5 whose heights are taken at their left ends (`rightsum`, `midsum` for the middles, `trapsum` for trapezoids; `leftsum(t^2, t, 0, 2, 4)` with another variable). The row shows the sum, Δx and the integral it estimates, and the rectangles are drawn under the curve. Make n a slider with limits 1 to 50 and step 1, and drag it to watch the rectangles get thinner. `uppersum` and `lowersum` take each rectangle's height as the largest or smallest the function reaches on it, with a dot where that is, so the integral lies between the two. Under a solution, `y'(2)` gives its slope at 2 and `y''(2)` its second derivative; `y'(x)` draws the slope as a curve. An integral that doesn't settle (`int(1/x, 0, 1)`) now says so instead of showing a number. Integrals to ∞ handle slow tails (`int(1/x^1.5, x, 1, inf)` = 2), oscillating ones (`int(sin(x)/x, x, 0, inf)` = π/2) and curves far from 0 (`int(normalpdf(x, 200, 10), x, -inf, inf)` = 1), and one that diverges (`int(1/x, x, 1, inf)`) says it doesn't settle.
- **Sums and products:** type `sum` (or `prod`) for the big Σ (Π) with boxes: `n=1` below, press up for the upper limit (`10`), then right for the summand (`n^2`). In plain text rows write `sum(n^2, n, 1, 10)`. The summand stops at the next `+` or `−` like in a textbook; the limits can use sliders and other rows; at most 100,000 terms. `d/dx` of a sum works when the limits don't use x. **Sums to infinity:** type `infty` (∞) as the upper limit, or `sum(1/n^2, n, 1, inf)`: the row shows 1.644934067 and its exact value π²/6 (Σ (−1)ⁿ⁺¹/n shows ln 2). A sum that grows without end is ∞ (`sum(1/n, n, 1, inf)`), one whose terms don't shrink to 0 says so (`sum((-1)^n, n, 0, inf)`), and one that settles too slowly to work out says that rather than guess. −∞ to ∞ works (`sum(e^(-n^2), n, -inf, inf)`), and so do products of positive factors (`prod(1 - 1/n^2, n, 2, inf)` = 0.5). A curve can be a sum too (`y = sum(x^n/n!, n, 0, inf)` draws eˣ; nothing is drawn where it doesn't settle). Worked out numerically, with real numbers only.
- **Polar and parametric curves:** `r=1+cos(theta)` (type `theta` or `θ`) and `(cos(t), sin(t))` are drawn with the angle or `t` running from 0 to 2π. Give another range with a restriction: `r=2θ{0<=θ<=6π}`, `(t, t^2){-1<=t<=1}`. If you define your own `t` (`t=2`) then `(cos(t), sin(t))` is just a point. Click a curve to select its row.
- **Restrictions:** end a row with `{ ... }` to draw it only where the conditions hold: `y=x^2{0<x<2}`, `f(x)=1/x{x>0}`, `x^2+y^2=4{y>=0}`, `y=sin(x){y>0.5}`. A comma means "and", and `<  >  ≤  ≥  =  !=` and chains like `0<x<2` work. In the editor press the right arrow to leave an exponent before typing `{`.
- **Element and isotope data in calculator rows:** `mass(Fe)`, `mass(iron)`, `protons(Au)`, `EN(O)`, `IE(Na)`, `EA(Cl)`, `density(Au)`, `mp(Fe)`, `bp(Fe)` (kelvin), `radius(Cs)` (pm) for elements; `mass(Fe, 56)` or `mass(Fe-56)`, `abundance(C-13)` (%), `halflife(C-14)` (seconds, ∞ for stable) and `neutrons(Fe-56)` for isotopes; and `molar(H2O)`, `molar(Ca(OH)2)`, `molar(CuSO4.5H2O)` for the molar mass of a formula. They work in expressions and definitions (`n = 10 / molar(NaCl)`), and the row shows them typeset with upright symbols and subscripts. Names such as `mass` or `radius` still work as ordinary variables.
- Quick math anywhere: type something like `12*4+sqrt(9)` in the search box to see the answer. Press Enter to copy it, or Ctrl+Enter to open it in Quick calc.

**Right-click menus**
- Right-click opens a menu for what's under the pointer (the menu key or Shift+F10 works from the keyboard). **Shift+right-click** gives Chrome's own menu, and text in a note keeps the normal text menu.
- **A shape or selection in a drawing:** Layer (bring to front, bring forward, send backward, send to back), Cut, Copy, Paste, Duplicate, Delete, Colour, Stroke width, Opacity, Flip horizontal/vertical, Lock. An image adds Crop, Reset crop, Replace image…, Copy image and Save image as…. Two or more shapes add **Align** (left, centre, right, top, middle, bottom) and **Distribute** (across, down; needs three).
- **Empty canvas:** Paste, Select all, Insert image…, Paper, Zoom to fit.
- **An image in a note:** Crop, Size (small, medium, large, full width), Copy image, Save image as…, Replace…, Delete. **A sketch:** Edit sketch, Size, Copy image, Save image as…, Delete.
- **A note in the list:** Open in a tab, Pin, Duplicate, Link to current page, Add to Timecheck queue, Export, Delete.
- Opacity, flip and lock are saved with the drawing. A locked shape can't be picked, dragged, drag-selected or erased: right-click it to unlock.
- Layer shortcuts: **Ctrl+]** / **Ctrl+[** move a step forward / backward, **Ctrl+Shift+]** / **Ctrl+Shift+[** go to the front / back. **Ctrl+C / X / V** copy, cut and paste shapes (within Inkwell).

**Crop images**
- In a note, hover an image and press **Crop** (or double-click it). The crop window has a draggable box, aspect buttons (Free, Original, 1:1, 4:3, 16:9), width and height steppers in pixels, **Rotate**, **Reset**, **Cancel** and **Apply**.
- Apply replaces the image with the cropped one. The original is kept beside the note, so you can re-crop later, **Reset** to bring it back, or press **Undo** in the toast.
- In drawings, stickies and sketches, double-click an image (or select it and press **Enter**) and drag the handles: hold **Shift** to keep the shape, **Enter** applies, **Esc** cancels. Nothing is cut out: the image keeps all its pixels and is drawn through a crop rectangle, so you can widen it again. A crop is one undo step and shows in PNG export and copy as image.

**Timecheck (optional)**
- If the Timecheck planner extension is also installed, Inkwell introduces itself and Timecheck asks you to approve it. After that:
  - every reflection goes into one note, **Timecheck journal**, under that day's heading (it is created the first time, and recreated if you delete it)
  - a note linked to an activity (through Add to Timecheck queue) shows a thin Timecheck strip (total time, last session, **▶ Start a block**)
  - a note's ⋮ menu has **Add to Timecheck queue**
- Inkwell only talks to Timecheck's fixed extension ID, and Timecheck only answers the extension you approve. Without Timecheck nothing changes.

**Draw on any web page**
- Press **Alt+Shift+D**, right-click and choose **Draw on this page**, or use **⋯ → Draw on current page** in the panel
- Annotations stay attached to the page as you scroll, and they're saved for that URL
- Click-through mode lets you use the page without closing your drawings
- The 📷 button saves a screenshot of the page and your annotations as a new drawing note

**Notes for the page you're on**
- The side panel shows the notes and drawings you've saved from the current site, with the ones from this exact page marked
- One click creates a note linked to the current page, or shows your saved drawings on it
- The toolbar icon shows a badge with how many notes you have for the current site
- Link any existing note to the current page from the note's ⋯ menu
- Turned on with one click; it uses Chrome's optional "tabs" permission to see which page you're on

**Clipping**
- Right-click selected text and choose **Save selection to Inkwell** to save it as a quote with a link to the source page
- **Save link to Inkwell** and **Save this page to Inkwell** save links

**Organizing**
- The notes list opens and closes with a toggle button (or Ctrl+\\), and remembers your choice. In a narrow side panel it slides over the editor.
- Instant search, pinned notes, duplicate, and a delete button on every note (with undo)
- Light, dark and system themes, plus color palettes (⋯ → Appearance). The default palette, **Onitry**, matches the Onitry product suite; Indigo, Ocean, Rose, Amber and Graphite are also available.
- Full backup and restore as JSON
- The side panel and any open Inkwell tabs stay in sync

## Install (developer mode)

1. Clone this repo.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the repo folder.
4. Pin Inkwell from the puzzle-piece menu, then click its icon (or press **Alt+Shift+N**) to open the side panel.

Requires Chrome 116 or later.

## Keyboard shortcuts

| Where | Keys | Action |
| --- | --- | --- |
| Chrome | Alt+Shift+N | Open Inkwell side panel |
| Chrome | Alt+Shift+D | Draw on the current page (press again or Esc to exit) |
| App | Ctrl+Alt+N / Ctrl+Alt+D / Ctrl+Alt+C | New note / new drawing / Quick calc |
| App | / | Search |
| Notes | Ctrl+B / I / U, Ctrl+K | Bold / italic / underline, insert link |
| Notes | Tab / Shift+Tab | Indent / outdent list items |
| Notes | Ctrl+click | Open a link |
| Drawing | V P H E L A R O T M | Select, pen, highlighter, eraser, line, arrow, rect, ellipse, text, pan |
| Drawing (selection) | Delete, Ctrl+D, Ctrl+A, arrow keys (Shift for 10px) | Delete, duplicate, select all, nudge |
| Drawing (selection) | Ctrl+] / Ctrl+[ | Forward / backward one step |
| Drawing (selection) | Ctrl+Shift+] / Ctrl+Shift+[ | Bring to front / send to back |
| Drawing (selection) | Ctrl+C / Ctrl+X / Ctrl+V | Copy / cut / paste shapes |
| Drawing | [ and ] | Smaller / larger brush |
| Drawing | Shift while dragging | Snap lines to 45°, make perfect squares and circles |
| Drawing | Space + drag, Ctrl+scroll | Pan, zoom |
| Drawing | Ctrl+Z / Ctrl+Shift+Z | Undo / redo |

You can change the Chrome-level shortcuts at `chrome://extensions/shortcuts`.

## Permissions

| Permission | Why |
| --- | --- |
| `storage`, `unlimitedStorage` | Notes, drawings and screenshots are saved locally in `chrome.storage.local` |
| `sidePanel` | The main UI lives in the side panel |
| `contextMenus` | Right-click clipping and "Draw on this page" |
| `activeTab`, `scripting` | Inject the drawing overlay into the current tab, but only when you ask for it |
| `tabs` (optional) | Requested only when you turn on "Notes for the site you're on", to read the current tab's address |
| `externally_connectable` | Lets Timecheck (and only Timecheck) send messages to Inkwell |
| `<all_urls>` (optional) | Requested only if you start page drawing from the panel on a tab Inkwell hasn't been invoked on |

Nothing is sent over the network. All data stays in your browser profile.

## Project layout

```
manifest.json         MV3 manifest
background.js         service worker: side panel, context menus, commands, screenshots
app.html/.css/.js     the notes app (side panel and full tab)
guide.html/.js        the user guide (opens in a tab from ⋯ → Guide)
calc.js               calculator editor (expression rows, sliders, graph settings)
lib/ink-canvas.js     vector drawing engine (free canvas + fixed-size stickies/sketches)
lib/mathlib.js        safe math parser/evaluator (no eval): derivatives, integrals, limits, element data, LaTeX <-> row text
lib/vendor/           MathQuill and jQuery (the typeset editor), with licenses
lib/crop.js           crop geometry (crop window and drawing images)
lib/ptable.js         the floating periodic table; lib/elements.js is its generated data
lib/graph.js          graph renderer with points of interest
lib/palettes.js       color palettes (copy of shared/palettes.js)
timecheck/            separate extension: Timecheck (planner)
shared/               one source for icons, palettes, stepper, menu, date helpers and the guide styles (docs.css)
scripts/sync-shared.sh  copies shared/ into lib/ and timecheck/lib/
scripts/build-store.js  Chrome Web Store zips (Timecheck without Onitry); scripts/store-shots.js their screenshots
tests/*.test.js       unit tests (math, crop, drawing ops, shared drift, planner)
tests/e2e/            browser tests: both extensions loaded in Chromium via Playwright
lib/store.js          chrome.storage wrapper
lib/icons.js          inline SVG icon set (copy of shared/icons.js)
content/annotate.js   on-page drawing overlay (injected on demand, isolated in a closed shadow root)
icons/                extension icons (icon.svg is the source)
```

## Tests

```
node --test tests/*.test.js timecheck/tests/planner.test.js   # unit tests, no browser needed
node tests/e2e/run.js [name-filter]                           # both extensions in real Chromium
```

The browser tests need Playwright and Chromium. They are found automatically, or set `PLAYWRIGHT_PATH` and `CHROME` to point at them.
