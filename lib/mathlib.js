// InkMath: a small, safe math language for the calculator (no eval).
//
//   2+3*4          → value              f(x) = x^2 + 1   → function (graphed)
//   a = 3          → variable (slider)   y = sin(a x)     → graph
//   x^2 - 4        → graph (uses x)      (1, 2)           → point
//   x = 2          → vertical line       2pi, 3(x+1), |x| → implicit multiplication, abs bars
(function () {
  'use strict';
  if (globalThis.InkMath) return;
  const root = globalThis;

  class MathError extends Error {
    constructor(message, extra = {}) {
      super(message);
      Object.assign(this, extra);
    }
  }

  // ---------- complex numbers (1.72.0) ----------
  // i is the imaginary unit wherever the sheet doesn't define it (a row i = …, a function's parameter i, the n of a sum or a
  // list's "for i" are still plain names). compile never sees a complex value: where it meets i, or a name whose value is
  // complex, it throws NeedComplex, and the row is compiled again by compileC (in evaluateRows), where every value is a
  // Complex. A row's result goes through settle, so e^(iπ) is −1, a plain number, and rows that read it stay real.
  class Complex {
    constructor(re, im) {
      this.re = re;
      this.im = im;
    }
    // row text, to copy and paste back: 3 - 4i, -0.5i, 1 + 1e-20i
    toString() {
      return complexText(this, String, '-');
    }
  }
  const isComplex = (v) => v instanceof Complex;
  // −0 as an imaginary part would put ln and sqrt on the other side of their cut: sqrt(−4) must be 2i, not −2i
  const cx = (re, im = 0) => new Complex(re, im === 0 ? 0 : im);
  const CX_I = cx(0, 1);
  const CX_ONE = cx(1);
  const CX_NAN = cx(NaN, NaN);
  class NeedComplex extends MathError {
    constructor() {
      super('Complex numbers (with i) don’t work here yet: they work in rows that work out a value, like (1 + 2i)(3 − i), and in curves whose value is real, like y = real(e^(ix))');
    }
  }
  // 3 + 4i, −2i, 1 − i; num writes each part (format, or String for row text)
  function complexText(z, num = format, minus = '−') {
    const t = num(Math.abs(z.im));
    const im = t === '1' ? 'i' : `${t}i`;
    if (z.re === 0) return z.im < 0 ? `${minus}${im}` : im;
    return `${num(z.re)} ${z.im < 0 ? minus : '+'} ${im}`;
  }
  const SETTLE = 1e-14; // a part this small next to the other (relative) is round-off: e^(iπ) = −1 + 1.2 × 10⁻¹⁶ i, a fifth root of 1 to the 5th = 1 − 1.1 × 10⁻¹⁵ i (1.73.0; 1e-15 in 1.72.0)
  // A complex result as the sheet keeps it: a plain number when it is real, NaN when it is undefined or infinite.
  function settle(v) {
    if (Array.isArray(v)) return v.map(settle);
    if (!isComplex(v)) return v;
    const { re, im } = v;
    if (Number.isNaN(re) || Number.isNaN(im)) return NaN;
    if (im === 0) return re;
    if (!Number.isFinite(re) || !Number.isFinite(im)) return NaN;
    const big = Math.max(Math.abs(re), Math.abs(im));
    const m = Math.abs(im) <= SETTLE * big ? 0 : im;
    if (m === 0) return re;
    return cx(Math.abs(re) <= SETTLE * big ? 0 : re, m);
  }
  // A number a function or a comparison needs real: round(z), a { } condition
  function realArg(z, name) {
    if (Array.isArray(z)) throw new MathError(`${name} takes a number here, not a list`);
    if (Number.isNaN(z.re) || Number.isNaN(z.im)) return NaN;
    if (z.im === 0 || Math.abs(z.im) <= SETTLE * Math.abs(z.re)) return z.re;
    throw new MathError(`${name} takes real numbers, not ${complexText(z, (x) => format(x, 6))}`);
  }
  const cadd = (a, b) => cx(a.re + b.re, a.im + b.im);
  const csub = (a, b) => cx(a.re - b.re, a.im - b.im);
  const cneg = (a) => cx(-a.re, -a.im);
  const cmul = (a, b) => (a.im === 0 && b.im === 0 ? cx(a.re * b.re) : cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re));
  function cdiv(a, b) {
    if (b.im === 0) return cx(a.re / b.re, a.im === 0 ? 0 : a.im / b.re);
    // Smith's method: no overflow or underflow from b.re² + b.im²
    if (Math.abs(b.re) >= Math.abs(b.im)) {
      const r = b.im / b.re;
      const d = b.re + b.im * r;
      return cx((a.re + a.im * r) / d, (a.im - a.re * r) / d);
    }
    const r = b.re / b.im;
    const d = b.re * r + b.im;
    return cx((a.re * r + a.im) / d, (a.im * r - a.re) / d);
  }
  const cabs = (z) => Math.hypot(z.re, z.im);
  function cexp(z) {
    const m = Math.exp(z.re);
    return z.im === 0 ? cx(m) : cx(m * Math.cos(z.im), m * Math.sin(z.im));
  }
  const cln = (z) => cx(Math.log(cabs(z)), Math.atan2(z.im, z.re)); // the principal value: −π < arg ≤ π
  function csqrt(z) {
    if (z.im === 0) return z.re >= 0 ? cx(Math.sqrt(z.re)) : cx(0, Math.sqrt(-z.re));
    // from the larger of (|z| ± re)/2, so neither part loses digits to cancellation
    const r = cabs(z);
    if (z.re >= 0) {
      const t = Math.sqrt((r + z.re) / 2);
      return cx(t, z.im / (2 * t));
    }
    const t = Math.sqrt((r - z.re) / 2);
    return cx(Math.abs(z.im) / (2 * t), z.im < 0 ? -t : t);
  }
  function cpow(a, b) {
    if (b.im === 0 && Number.isInteger(b.re) && Math.abs(b.re) <= 1024) {
      // whole powers by repeated squaring: exact for whole a + bi, (1 + i)^8 = 16
      let n = Math.abs(b.re);
      let r = CX_ONE;
      let p = a;
      while (n) {
        if (n & 1) r = cmul(r, p);
        n = Math.floor(n / 2);
        if (n) p = cmul(p, p);
      }
      return b.re < 0 ? cdiv(CX_ONE, r) : r;
    }
    if (a.im === 0 && b.im === 0 && a.re >= 0) return cx(Math.pow(a.re, b.re));
    if (a.re === 0 && a.im === 0) return b.re > 0 ? cx(0) : CX_NAN;
    return cexp(cmul(b, cln(a))); // the principal value: (−8)^(1/3) = 1 + √3 i here, −2 in a real row
  }
  const csin = (z) => cx(Math.sin(z.re) * Math.cosh(z.im), Math.cos(z.re) * Math.sinh(z.im));
  const ccos = (z) => cx(Math.cos(z.re) * Math.cosh(z.im), -Math.sin(z.re) * Math.sinh(z.im));
  const csinh = (z) => cx(Math.sinh(z.re) * Math.cos(z.im), Math.cosh(z.re) * Math.sin(z.im));
  const ccosh = (z) => cx(Math.cosh(z.re) * Math.cos(z.im), Math.sinh(z.re) * Math.sin(z.im));
  // asin(z) = −i ln(iz + √(1 − z²)), acos = π/2 − asin, atan(z) = (i/2)(ln(1 − iz) − ln(1 + iz)); a real argument inside
  // their real range goes to Math, so asin(0.5) is exactly π/6
  function casin(z) {
    if (z.im === 0 && Math.abs(z.re) <= 1) return cx(Math.asin(z.re));
    const w = cln(cadd(cmul(CX_I, z), csqrt(csub(CX_ONE, cmul(z, z)))));
    return cx(w.im, -w.re);
  }
  function catan(z) {
    if (z.im === 0) return cx(Math.atan(z.re));
    const iz = cmul(CX_I, z);
    const d = csub(cln(csub(CX_ONE, iz)), cln(cadd(CX_ONE, iz)));
    return cx(-d.im / 2, d.re / 2);
  }
  // In degrees, trig takes and gives degrees: an angle's parts are scaled alike
  const cIn = (d, z) => cx(d.in(z.re), d.in(z.im));
  const cOut = (d, z) => cx(d.out(z.re), d.out(z.im));
  // the functions that take a complex number (the rest take real numbers in a complex row, see compileC)
  const CX_FUNCS = {
    abs: () => (z) => cx(cabs(z)),
    arg: (d) => (z) => cx(d.out(Math.atan2(z.im, z.re))),
    real: () => (z) => cx(z.re),
    imag: () => (z) => cx(z.im),
    conj: () => (z) => cx(z.re, -z.im),
    cis: (d) => (z) => cexp(cmul(CX_I, cIn(d, z))), // e^(iθ), θ in the angle unit (1.83.0)
    sqrt: () => csqrt,
    exp: () => cexp,
    ln: () => cln,
    log: () => (z, b) => cdiv(cln(z), b ? cln(b) : cx(Math.LN10)),
    sin: (d) => (z) => csin(cIn(d, z)),
    cos: (d) => (z) => ccos(cIn(d, z)),
    tan: (d) => (z) => cdiv(csin(cIn(d, z)), ccos(cIn(d, z))),
    sec: (d) => (z) => cdiv(CX_ONE, ccos(cIn(d, z))),
    csc: (d) => (z) => cdiv(CX_ONE, csin(cIn(d, z))),
    cot: (d) => (z) => cdiv(ccos(cIn(d, z)), csin(cIn(d, z))),
    asin: (d) => (z) => cOut(d, casin(z)),
    acos: (d) => (z) => cOut(d, z.im === 0 && Math.abs(z.re) <= 1 ? cx(Math.acos(z.re)) : csub(cx(Math.PI / 2), casin(z))),
    atan: (d) => (z) => cOut(d, catan(z)),
    sinh: () => csinh,
    cosh: () => ccosh,
    tanh: () => (z) => cdiv(csinh(z), ccosh(z)),
    // 1.75.0: asinh z = ln(z + √(z² + 1)), acosh z = ln(z + √(z + 1)√(z − 1)), atanh z = (ln(1 + z) − ln(1 − z))/2
    asinh: () => (z) => cln(cadd(z, csqrt(cadd(cmul(z, z), CX_ONE)))),
    acosh: () => (z) => cln(cadd(z, cmul(csqrt(cadd(z, CX_ONE)), csqrt(csub(z, CX_ONE))))),
    atanh: () => (z) => cmul(cx(0.5), csub(cln(cadd(CX_ONE, z)), cln(csub(CX_ONE, z)))),
  };
  const CX_OPS = { '+': cadd, '-': csub, '*': cmul, '/': cdiv, '^': cpow };
  // Lists of complex numbers (1.73.0): a value in compileC is a Complex or a flat array of them; operations go item by
  // item, a single number repeated, as in the real 'bin'
  function cZipN(vals, fn) {
    const lens = vals.filter(Array.isArray).map((l) => l.length);
    if (!lens.length) return fn(...vals);
    if (lens.some((n) => n !== lens[0])) throw new MathError(`Lists must be the same length (${lens.join(' and ')})`);
    const out = new Array(lens[0]);
    for (let k = 0; k < lens[0]; k++) out[k] = fn(...vals.map((v) => (Array.isArray(v) ? v[k] : v)));
    return out;
  }
  const cMap = (v, fn) => (Array.isArray(v) ? v.map(fn) : fn(v));
  // a value that needs compileC: a Complex, or a list with one in it
  const hasComplex = (v) => isComplex(v) || (Array.isArray(v) && v.some(isComplex));
  // whole-list functions in a complex row; mean also takes several numbers, mean(1, i, −1)
  const CX_LIST = {
    total: (l) => l.reduce(cadd, cx(0)),
    product: (l) => l.reduce(cmul, CX_ONE),
    mean: (l) => cdiv(l.reduce(cadd, cx(0)), cx(l.length)),
    length: (l) => cx(l.length),
    reverse: (l) => l.slice().reverse(),
    join: (l) => l,
  };

  // ---------- builtins ----------

  // Γ(z): exact for whole numbers; otherwise shift z up to 15 and use Stirling's series (about 1e-15 relative error).
  // (The Lanczos coefficients this used to carry were only good to ~1e-8: gamma(5) came out 23.9999981.)
  function gamma(z) {
    if (Number.isNaN(z)) return NaN;
    if (Number.isInteger(z)) return z <= 0 ? NaN : z > 171 ? Infinity : factorial(z - 1); // poles at 0, -1, -2, …
    if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
    let shift = 1;
    while (z < 15) {
      shift *= z;
      z += 1;
    }
    const z2 = z * z;
    const series = (1 / 12 - (1 / 360 - (1 / 1260 - (1 / 1680 - 1 / (1188 * z2)) / z2) / z2) / z2) / z;
    return Math.exp((z - 0.5) * Math.log(z) - z + 0.5 * Math.log(2 * Math.PI) + series) / shift;
  }

  function factorial(n) {
    if (Number.isInteger(n)) {
      if (n < 0) return NaN;
      if (n > 170) return Infinity;
      let r = 1;
      for (let i = 2; i <= n; i++) r *= i;
      return r;
    }
    return gamma(n + 1);
  }

  const MAX_LIST = 10000; // a list this long is already more than a row can show

  // Random numbers that stay put while you type (1.36.0). Each random/randint call is tagged when its row is parsed with the
  // row's seed (row.seed, else a hash of the row id) and its place in the row (markRandom), and every value is a hash of
  // (seed, place, item index): the same text gives the same numbers until the row's 🎲 button gives it a new seed.
  function hashText(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  function rand01(seed, place, k) {
    let h = (seed ^ Math.imul(place + 1, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca77)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
    h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }
  // Tag the random/randint calls of one parsed row, in a fixed walk order, with { rs: seed, ro: place }.
  function markRandom(parsed, seed) {
    let place = 0;
    const seen = new Set();
    const walk = (v) => {
      if (!v || typeof v !== 'object' || seen.has(v)) return;
      seen.add(v);
      if (Array.isArray(v)) return v.forEach(walk);
      if (v.t === 'call' && (v.n === 'random' || v.n === 'randint')) {
        v.rs = seed;
        v.ro = place++;
      }
      for (const k of Object.keys(v)) if (k !== 'error' && typeof v[k] === 'object') walk(v[k]);
    };
    walk(parsed);
  }
  function scalarArg(v, name) {
    if (Array.isArray(v)) throw new MathError(`${name} takes single numbers, not lists`);
    if (v instanceof Matrix) throw new MathError(`${name} takes single numbers, not matrices`);
    return v;
  }
  const usesRandom = (text) => /\brand(om|int)\s*\(/.test(text || '');
  const isList = Array.isArray;
  // A range [a...b] or [a, b...c]: whole steps from a (by b - a, or 1 up or down) through c.
  function makeRange(first, last, second) {
    const step = second == null ? (last >= first ? 1 : -1) : second - first;
    if (![first, last, step].every(Number.isFinite)) throw new MathError('A range needs finite numbers');
    if (step === 0) throw new MathError('A range can’t step by 0');
    const n = Math.floor((last - first) / step + 1e-9) + 1;
    if (n < 1) return [];
    if (n > MAX_LIST) throw new MathError(`That list is too long (the limit is ${MAX_LIST.toLocaleString('en-US')} items)`);
    return Array.from({ length: n }, (_, k) => first + k * step);
  }
  const FILTER_OPS = {
    '<': (a, b) => a < b,
    '>': (a, b) => a > b,
    '<=': (a, b) => a <= b,
    '>=': (a, b) => a >= b,
    '!=': (a, b) => a !== b,
  };
  const needNum = (v) => {
    if (isList(v)) throw new MathError('A range needs numbers, not lists');
    return v;
  };
  const BIN_OPS = {
    '+': (a, b) => a + b,
    '-': (a, b) => a - b,
    '*': (a, b) => a * b,
    '/': (a, b) => a / b,
    '^': (base, ex) => {
      // Real odd roots of negatives, e.g. (-8)^(1/3) = -2.
      if (base < 0 && !Number.isInteger(ex)) {
        const inv = 1 / ex;
        if (Math.abs(inv - Math.round(inv)) < 1e-9 && Math.round(inv) % 2) return -Math.pow(-base, ex);
      }
      return Math.pow(base, ex);
    },
  };
  // fn over several values where some are lists: lists must have the same length, a number is repeated
  function zipN(vals, fn) {
    const lens = vals.filter(isList).map((l) => l.length);
    if (lens.some((n) => n !== lens[0])) throw new MathError(`Lists must be the same length (${lens.join(' and ')})`);
    const n = lens[0];
    const out = new Array(n);
    // one and two arguments are nearly every call (sin(L), L + 1, L * M); a fit evaluates them thousands of times
    if (vals.length === 1) {
      const a = vals[0];
      for (let k = 0; k < n; k++) out[k] = fn(a[k]);
    } else if (vals.length === 2) {
      const [a, b] = vals;
      const la = isList(a);
      const lb = isList(b);
      for (let k = 0; k < n; k++) out[k] = fn(la ? a[k] : a, lb ? b[k] : b);
    } else {
      for (let k = 0; k < n; k++) out[k] = fn(...vals.map((v) => (isList(v) ? v[k] : v)));
    }
    return out;
  }
  const zip = (x, y, op) => zipN([x, y], op);
  // x op y as the 'bin' node does it: lists item by item, matrices as matrices
  function arith(op, x, y) {
    if (x instanceof Matrix || y instanceof Matrix) return matrixOp(op, x, y);
    return isList(x) || isList(y) ? zip(x, y, BIN_OPS[op]) : BIN_OPS[op](x, y);
  }
  const needNumbers = (v, what) => {
    if (v.some(isList)) throw new MathError(`${what} can’t hold a list`);
    return v;
  };
  // [1, 2, 3] is a list; [[1, 2], [3, 4]] (every item a list) is a matrix, its items the rows
  function listOrMatrix(v) {
    if (v.length && v.every(isList)) return makeMatrix(v);
    if (v.some(isList)) throw new MathError('A list can’t hold a list, except in a matrix, where every row is in brackets: [[1, 2], [3, 4]]');
    if (v.some((x) => x instanceof Matrix)) throw new MathError('A list can’t hold a matrix');
    return v;
  }
  const needTwo = (v) => {
    if (v.length < 2) throw new MathError('A sample needs at least 2 numbers (stdevp works with 1)');
    return v;
  };
  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const squares = (v) => {
    const m = mean(v);
    return v.reduce((a, b) => a + (b - m) * (b - m), 0);
  };
  function gcd(a, b) {
    a = Math.abs(Math.round(a));
    b = Math.abs(Math.round(b));
    while (b) [a, b] = [b, a % b];
    return a;
  }

  // name → [minArgs, maxArgs, (angle) => fn]
  // ---------- probability distributions (1.52.0): the TI-84 names, so a stats class can type what it knows ----------

  // ln Γ(z) for z > 0 (Stirling's series after shifting z up past 15, as gamma() does, but in logs so big n don't overflow).
  function lgamma(z) {
    if (!(z > 0)) return NaN;
    let shift = 0;
    while (z < 15) {
      shift += Math.log(z);
      z += 1;
    }
    return (z - 0.5) * Math.log(z) - z + 0.5 * Math.log(2 * Math.PI) + stirlingTail(z) - shift;
  }
  function stirlingTail(z) {
    const z2 = z * z;
    return (1 / 12 - (1 / 360 - (1 / 1260 - (1 / 1680 - 1 / (1188 * z2)) / z2) / z2) / z2) / z;
  }
  // ln Γ(a + b) − ln Γ(a) for a ≥ b > 0. Subtracting two lgamma values loses ~|ln Γ(a)|·1e−16, which is 1e−7 by the time a
  // is 1e9 (a t with a billion degrees of freedom); written out from Stirling's formula the big terms cancel on paper instead.
  function lgammaDiff(a, b) {
    if (a < 15) return lgamma(a + b) - lgamma(a);
    return (a - 0.5) * Math.log1p(b / a) + b * Math.log(a + b) - b + stirlingTail(a + b) - stirlingTail(a);
  }
  // ln B(a, b) = ln Γ(a) + ln Γ(b) − ln Γ(a + b)
  const lbeta = (a, b) => (a >= b ? lgamma(b) - lgammaDiff(a, b) : lgamma(a) - lgammaDiff(b, a));

  // erf to about 1e-15: its Taylor series near 0, 1 − erfc (a continued fraction, modified Lentz) further out.
  function erfc(x) {
    if (Number.isNaN(x)) return NaN;
    if (x === Infinity) return 0; // the continued fraction would give ∞·0
    if (x < 2.5) return 1 - erf(x);
    let f = x;
    let C = x;
    let D = 0;
    for (let k = 1; k < 500; k++) {
      const a = k / 2;
      D = x + a * D;
      C = x + a / C;
      D = 1 / D;
      const delta = C * D;
      f *= delta;
      if (Math.abs(delta - 1) < 1e-16) break;
    }
    return Math.exp(-x * x) / (Math.sqrt(Math.PI) * f);
  }
  function erf(x) {
    if (Number.isNaN(x)) return NaN;
    const a = Math.abs(x);
    if (a >= 2.5) return Math.sign(x) * (1 - erfc(a));
    let sum = 0;
    let term = a; // (−1)^n a^(2n+1) / n!
    for (let n = 0; n < 200; n++) {
      const add = term / (2 * n + 1);
      sum += add;
      if (Math.abs(add) < 1e-17 * Math.abs(sum)) break;
      term *= (-a * a) / (n + 1);
    }
    return (Math.sign(x) * 2 * sum) / Math.sqrt(Math.PI);
  }
  const phi = (z) => 0.5 * erfc(-z / Math.SQRT2); // the standard normal CDF; accurate far into the left tail

  // The standard normal quantile: Acklam's rational approximation (1e-9), then one Halley step on phi (to ~1e-15).
  function invPhi(p) {
    if (Number.isNaN(p) || p < 0 || p > 1) return NaN;
    if (p === 0) return -Infinity;
    if (p === 1) return Infinity;
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const tail = (q) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    let x;
    if (p < 0.02425) x = tail(Math.sqrt(-2 * Math.log(p)));
    else if (p > 1 - 0.02425) x = -tail(Math.sqrt(-2 * Math.log(1 - p)));
    else {
      const q = p - 0.5;
      const r = q * q;
      x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    }
    const e = phi(x) - p;
    const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
    return x - u / (1 + (x * u) / 2);
  }

  // The regularized incomplete beta I_x(a, b), by its continued fraction (Numerical Recipes' betacf, modified Lentz).
  // x^a (1 − x)^b / B(a, b), the factor in front of both I_x(a, b) and a binomial probability. When a and b are both big,
  // ln B is ~a·ln 2 and adding it to a·ln x loses digits, so Stirling's formula is folded in first (Temme's form): only
  // a·ln(x(a+b)/a) and b·ln(y(a+b)/b), each near 0 around the mean, are left to add.
  function betaFront(x, a, b, y = 1 - x) {
    if (Math.min(a, b) >= 15) {
      const d = x * b - y * a; // (a + b)x − a
      const tails = stirlingTail(a) + stirlingTail(b) - stirlingTail(a + b);
      return Math.exp(a * Math.log1p(d / a) + b * Math.log1p(-d / b) + 0.5 * (Math.log(a) + Math.log(b) - Math.log(a + b) - Math.log(2 * Math.PI)) - tails);
    }
    const lnx = x < 0.5 ? Math.log(x) : Math.log1p(-y);
    const lny = y < 0.5 ? Math.log(y) : Math.log1p(-x);
    return Math.exp(a * lnx + b * lny - lbeta(a, b));
  }
  // y is 1 − x, passed in when the caller knows it more exactly than 1 − x (x near 1: a t with many degrees of freedom).
  function ibeta(x, a, b, y = 1 - x) {
    if (Number.isNaN(x) || x < 0 || x > 1) return NaN;
    if (x === 0 || x === 1) return x;
    if (x > (a + 1) / (a + b + 2)) return 1 - ibeta(y, b, a, x);
    const front = betaFront(x, a, b, y);
    const tiny = 1e-300;
    let C = 1;
    let D = 1 - ((a + b) * x) / (a + 1);
    if (Math.abs(D) < tiny) D = tiny;
    D = 1 / D;
    let f = D;
    const steps = 200 + 10 * Math.sqrt(Math.max(a, b)); // it needs O(√max(a, b)) steps near the mean
    for (let m = 1; m < steps; m++) {
      for (const k of [0, 1]) {
        const num = k === 0 ? (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)) : (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
        D = 1 + num * D;
        if (Math.abs(D) < tiny) D = tiny;
        C = 1 + num / C;
        if (Math.abs(C) < tiny) C = tiny;
        D = 1 / D;
        f *= C * D;
      }
      if (Math.abs(C * D - 1) < 1e-15) break;
    }
    return (front * f) / a;
  }

  // Student's t with v degrees of freedom: density and CDF.
  const tdensity = (t, v) => Math.exp(lgammaDiff(v / 2, 0.5) - 0.5 * Math.log(v * Math.PI) - ((v + 1) / 2) * Math.log1p((t * t) / v));
  function tcdfAt(t, v) {
    if (t === Infinity) return 1;
    if (t === -Infinity) return 0;
    if (v > 2e5) {
      // The continued fraction needs ~√v steps when v is huge; the first-order Edgeworth term is off by ~5/v² instead
      // (measured against it: 5e−12 at v = 1e5, the error falls as 1/v²).
      return Math.abs(t) > 40 ? (t > 0 ? 1 : 0) : phi(t) - (Math.exp((-t * t) / 2) / Math.sqrt(2 * Math.PI)) * ((t * t * t + t) / (4 * v));
    }
    // P(T > |t|) = ½ I_x(v/2, ½) with x = v / (v + t²); 1 − x = t² / (v + t²) is passed exactly
    const tailArea = 0.5 * ibeta(v / (v + t * t), v / 2, 0.5, (t * t) / (v + t * t));
    return t >= 0 ? 1 - tailArea : tailArea;
  }
  function invTAt(p, v) {
    if (Number.isNaN(p) || p < 0 || p > 1) return NaN;
    if (p === 0) return -Infinity;
    if (p === 1) return Infinity;
    // Newton from the normal quantile, kept inside a bracket that bisection narrows when a step jumps out
    let lo = -1e6;
    let hi = 1e6;
    let t = invPhi(p);
    for (let k = 0; k < 200; k++) {
      const f = tcdfAt(t, v) - p;
      if (Math.abs(f) < 1e-15) break;
      if (f > 0) hi = t;
      else lo = t;
      let next = t - f / tdensity(t, v);
      if (!(next > lo && next < hi)) next = (lo + hi) / 2;
      if (Math.abs(next - t) <= 1e-15 * (1 + Math.abs(t))) {
        t = next;
        break;
      }
      t = next;
    }
    return t;
  }

  // Arguments checked the way a TI-84 does: say which one is wrong.
  const need = (ok, message) => {
    if (!ok) throw new MathError(message);
  };
  const sigmaOk = (name, s) => need(s > 0, `${name}: σ (the standard deviation) must be more than 0`);
  const probOk = (name, p) => need(p >= 0 && p <= 1, `${name}: p must be from 0 to 1`);
  const countOk = (name, n) => need(Number.isInteger(n) && n >= 0 && n <= 1e7, `${name}: n must be a whole number from 0 to 10,000,000`);
  const dfOk = (name, v) => need(v > 0 && v < Infinity, `${name}: the degrees of freedom must be a number more than 0`);
  function binomPdf(n, p, k) {
    countOk('binompdf', n);
    probOk('binompdf', p);
    if (!Number.isInteger(k) || k < 0 || k > n) return 0;
    if (p === 0) return k === 0 ? 1 : 0;
    if (p === 1) return k === n ? 1 : 0;
    if (k === 0) return Math.exp(n * Math.log1p(-p));
    if (k === n) return Math.exp(n * Math.log(p));
    // C(n, k) = n / (k (n − k) B(k, n − k))
    return (betaFront(p, k, n - k, 1 - p) * n) / (k * (n - k));
  }
  function binomCdf(n, p, k) {
    countOk('binomcdf', n);
    probOk('binomcdf', p);
    if (k < 0) return 0;
    if (k >= n) return 1;
    // P(X ≤ k) = I_{1−p}(n − k, k + 1): no sum of up to ten million terms
    const m = Math.floor(k);
    if (p === 0) return 1;
    if (p === 1) return 0;
    return ibeta(1 - p, n - m, m + 1, p);
  }
  // ln(x^a e^−x / Γ(a)), the factor in front of the incomplete gamma. For a ≥ 15 Stirling's formula is folded in
  // (a·ln(x/a) + (a − x) + ½ ln(a/2π) − tail), so a big a and x don't subtract two numbers near a·ln a.
  function gammaLnFront(a, x) {
    if (a < 15) return a * Math.log(x) - x - lgamma(a);
    return a * Math.log1p((x - a) / a) - (x - a) + 0.5 * Math.log(a / (2 * Math.PI)) - stirlingTail(a);
  }
  // The regularized incomplete gamma as [P(a, x), Q(a, x)] = [lower, upper], each computed directly on its own side so a tiny tail
  // keeps its digits (Numerical Recipes' gser below x = a + 1, gcf by modified Lentz above).
  function regGamma(a, x) {
    if (!(x > 0)) return [0, 1];
    if (x === Infinity) return [1, 0];
    const front = Math.exp(gammaLnFront(a, x));
    const steps = 1000 + 10 * Math.sqrt(a);
    if (x < a + 1) {
      let term = 1 / a;
      let sum = term;
      for (let n = 1; n < steps; n++) {
        term *= x / (a + n);
        sum += term;
        if (term < sum * 1e-17) break;
      }
      const P = Math.min(1, front * sum);
      return [P, 1 - P];
    }
    const tiny = 1e-300;
    let b = x + 1 - a;
    let c = 1 / tiny;
    let d = 1 / b;
    let h = d;
    for (let i = 1; i < steps; i++) {
      const an = -i * (i - a);
      b += 2;
      d = an * d + b;
      if (Math.abs(d) < tiny) d = tiny;
      c = b + an / c;
      if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d;
      const delta = d * c;
      h *= delta;
      if (Math.abs(delta - 1) < 1e-16) break;
    }
    const Q = Math.min(1, front * h);
    return [1 - Q, Q];
  }
  const meanOk = (name, mu) => need(mu > 0 && mu <= 1e9, `${name}: μ (the mean) must be more than 0 and at most 1,000,000,000`);
  function poissonPdf(mu, k) {
    meanOk('poissonpdf', mu);
    if (!Number.isInteger(k) || k < 0) return 0;
    return k === 0 ? Math.exp(-mu) : Math.exp(gammaLnFront(k, mu) - Math.log(k)); // μ^k e^−μ / k! = front(k, μ) / k
  }
  // P(X ≤ k) = Q(k + 1, μ): no sum over k terms, so any k works
  function poissonCdf(mu, k) {
    meanOk('poissoncdf', mu);
    if (k < 0) return 0;
    if (k >= mu + 40 * Math.sqrt(mu) + 40) return 1; // more than 40 σ above the mean
    return regGamma(Math.floor(k) + 1, mu)[1];
  }
  // χ² with k degrees of freedom: density x^(k/2−1) e^(−x/2) / (2^(k/2) Γ(k/2)) = front(k/2, x/2) / x; area from P / Q(k/2, x/2)
  const chisqDensity = (x, k) => (x < 0 ? 0 : x === 0 ? (k < 2 ? Infinity : k === 2 ? 0.5 : 0) : Math.exp(gammaLnFront(k / 2, x / 2)) / x);
  function chisqArea(lo, hi, k) {
    if (lo > hi) return -chisqArea(hi, lo, k);
    const a = k / 2;
    const L = regGamma(a, lo / 2);
    const H = regGamma(a, hi / 2);
    return lo / 2 > a ? L[1] - H[1] : H[0] - L[0]; // above the mean subtract upper tails, so a far tail keeps its digits
  }
  // F with d1, d2 degrees of freedom: with u = d1·x/(d1·x + d2), the CDF is I_u(d1/2, d2/2) and the density betaFront(u, …)/x
  function fSides(x, d1, d2) {
    if (!(x > 0)) return [0, 1];
    if (x === Infinity) return [1, 0];
    const u = (d1 * x) / (d1 * x + d2);
    const y = d2 / (d1 * x + d2);
    return [ibeta(u, d1 / 2, d2 / 2, y), ibeta(y, d2 / 2, d1 / 2, u)];
  }
  function fDensity(x, d1, d2) {
    if (x < 0) return 0;
    if (x === 0) return d1 < 2 ? Infinity : d1 === 2 ? 1 : 0;
    const u = (d1 * x) / (d1 * x + d2);
    return betaFront(u, d1 / 2, d2 / 2, d2 / (d1 * x + d2)) / x;
  }
  function fArea(lo, hi, d1, d2) {
    if (lo > hi) return -fArea(hi, lo, d1, d2);
    const L = fSides(lo, d1, d2);
    const H = fSides(hi, d1, d2);
    return lo >= 1 ? L[1] - H[1] : H[0] - L[0];
  }
  // The x ≥ 0 with area p to its left, for a distribution whose sides(x) gives [left area, right area], each computed
  // directly. Above p = ½ it matches the right area to 1 − p, so a far right tail keeps its digits. Newton from x0, kept
  // inside a bracket that bisection narrows when a step jumps out (and that doubles while it has no top yet).
  function invertArea(p, sides, density, x0) {
    const right = p > 0.5;
    const q = right ? 1 - p : p;
    const g = (x) => {
      const s = sides(x);
      return right ? q - s[1] : s[0] - q; // grows with x either way
    };
    let lo = 0;
    let hi = Infinity;
    let x = x0 > 0 && x0 < Infinity ? x0 : 1;
    for (let k = 0; k < 400; k++) {
      const f = g(x);
      if (f === 0) return x;
      if (f > 0) hi = x;
      else lo = x;
      if (hi < Infinity && hi - lo <= 4e-16 * hi) return x;
      let next = x - f / density(x);
      if (!(next > lo && next < hi)) next = hi === Infinity ? 2 * x : (lo + hi) / 2;
      if (Math.abs(next - x) <= 1e-15 * x) return next;
      x = next;
    }
    return x;
  }
  // χ² starting point: Wilson–Hilferty, or below where that is useful the small-x end P ≈ (x/2)^(k/2) / Γ(k/2 + 1)
  function invChisqAt(p, k) {
    const z = invPhi(p);
    const c = 2 / (9 * k);
    const wh = k * Math.pow(1 - c + z * Math.sqrt(c), 3);
    const small = 2 * Math.exp((Math.log(p) + lgamma(k / 2 + 1)) / (k / 2));
    const x0 = wh > 0.5 * k ? wh : Math.min(Math.max(wh, small), k);
    return invertArea(p, (x) => regGamma(k / 2, x / 2), (x) => chisqDensity(x, k), x0);
  }
  // F from the χ² one: F ≈ (χ²(d1)/d1) / (χ²(d2)/d2) at the mean of the bottom, i.e. χ²_p(d1)/d1, a start Newton refines
  const invFAt = (p, d1, d2) => invertArea(p, (x) => fSides(x, d1, d2), (x) => fDensity(x, d1, d2), invChisqAt(p, d1) / d1);
  // The smallest whole k in [0, top] whose cdf(k) reaches the area: the TI-Nspire's invBinom. A cdf value typed back in
  // (binomcdf(10, 0.5, 3) = 0.171875) gives its own k even when the computed cdf is a few units in the last place off:
  // the slack is 1e-12 of the smaller of area and 1 − area (binomcdf is within 2e-13 of exact, checked against BigInt
  // sums for n ≤ 150), so near 1, where neighbouring cdf values differ by less than 1e-12, they still stay apart.
  function smallestReaching(area, cdf, top) {
    const want = area - 1e-12 * Math.min(area, 1 - area);
    let lo = -1; // cdf(lo) < want; cdf(−1) is 0
    let hi = top; // cdf(hi) ≥ want
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (cdf(mid) >= want) hi = mid;
      else lo = mid;
    }
    return hi;
  }
  const DISTRIBUTIONS = {
    erf: [1, 1, () => erf],
    normalpdf: [1, 3, () => (x, mu = 0, s = 1) => {
      sigmaOk('normalpdf', s);
      const z = (x - mu) / s;
      return Math.exp((-z * z) / 2) / (s * Math.sqrt(2 * Math.PI));
    }],
    normalcdf: [2, 4, () => (lo, hi, mu = 0, s = 1) => {
      sigmaOk('normalcdf', s);
      const a = (lo - mu) / s;
      const b = (hi - mu) / s;
      if (a > b) return -(a > 0 ? phi(-b) - phi(-a) : phi(a) - phi(b));
      return a > 0 ? phi(-a) - phi(-b) : phi(b) - phi(a); // the right tail from the left one: no 1 − 0.9999999
    }],
    invNorm: [1, 3, () => (p, mu = 0, s = 1) => {
      sigmaOk('invNorm', s);
      need(p > 0 && p < 1, 'invNorm: the area must be between 0 and 1');
      return mu + s * invPhi(p);
    }],
    binompdf: [3, 3, () => binomPdf],
    binomcdf: [3, 3, () => binomCdf],
    poissonpdf: [2, 2, () => poissonPdf],
    poissoncdf: [2, 2, () => poissonCdf],
    geometpdf: [2, 2, () => (p, k) => {
      need(p > 0 && p <= 1, 'geometpdf: p must be more than 0 and at most 1');
      return Number.isInteger(k) && k >= 1 ? Math.pow(1 - p, k - 1) * p : 0;
    }],
    geometcdf: [2, 2, () => (p, k) => {
      need(p > 0 && p <= 1, 'geometcdf: p must be more than 0 and at most 1');
      return k >= 1 ? 1 - Math.pow(1 - p, Math.floor(k)) : 0;
    }],
    tpdf: [2, 2, () => (t, v) => {
      dfOk('tpdf', v);
      return tdensity(t, v);
    }],
    tcdf: [3, 3, () => (lo, hi, v) => {
      dfOk('tcdf', v);
      return lo > 0 ? tcdfAt(-lo, v) - tcdfAt(-hi, v) : tcdfAt(hi, v) - tcdfAt(lo, v); // right of 0, by symmetry: no 1 − 0.99999…
    }],
    invT: [2, 2, () => (p, v) => {
      dfOk('invT', v);
      need(p > 0 && p < 1, 'invT: the area must be between 0 and 1');
      return invTAt(p, v);
    }],
    chisqpdf: [2, 2, () => (x, k) => {
      dfOk('chisqpdf', k);
      return chisqDensity(x, k);
    }],
    chisqcdf: [3, 3, () => (lo, hi, k) => {
      dfOk('chisqcdf', k);
      return chisqArea(lo, hi, k);
    }],
    Fpdf: [3, 3, () => (x, d1, d2) => {
      dfOk('Fpdf', d1);
      dfOk('Fpdf', d2);
      return fDensity(x, d1, d2);
    }],
    Fcdf: [4, 4, () => (lo, hi, d1, d2) => {
      dfOk('Fcdf', d1);
      dfOk('Fcdf', d2);
      return fArea(lo, hi, d1, d2);
    }],
    invBinom: [3, 3, () => (area, n, p) => {
      need(area >= 0 && area <= 1, 'invBinom: the area must be from 0 to 1');
      countOk('invBinom', n);
      probOk('invBinom', p);
      return smallestReaching(area, (k) => binomCdf(n, p, k), n);
    }],
    invPoisson: [2, 2, () => (area, mu) => {
      need(area >= 0 && area < 1, 'invPoisson: the area must be from 0 to less than 1');
      meanOk('invPoisson', mu);
      return smallestReaching(area, (k) => poissonCdf(mu, k), Math.ceil(mu + 40 * Math.sqrt(mu) + 40));
    }],
    invChisq: [2, 2, () => (p, k) => {
      need(p > 0 && p < 1, 'invChisq: the area must be between 0 and 1');
      dfOk('invChisq', k);
      return invChisqAt(p, k);
    }],
    invF: [3, 3, () => (p, d1, d2) => {
      need(p > 0 && p < 1, 'invF: the area must be between 0 and 1');
      dfOk('invF', d1);
      dfOk('invF', d2);
      return invFAt(p, d1, d2);
    }],
  };

  // ---------- matrices (1.57.0) ----------
  // A matrix is a Matrix holding its rows (arrays of numbers, all the same length): not an array, so list code (zip, item-
  // by-item builtins) never mistakes it for a list of lists. [[1, 2], [3, 4]] makes one; A[i] is row i (a list), A[i][j] an entry.
  class Matrix {
    constructor(rows) {
      this.rows = rows;
    }
    get m() {
      return this.rows.length;
    }
    get n() {
      return this.rows[0].length;
    }
  }
  const isMatrix = (v) => v instanceof Matrix;
  const needMatrix = (A, name) => {
    if (!isMatrix(A)) throw new MathError(`${name} takes a matrix, like ${name}([[1, 2], [3, 4]])`);
    return A;
  };
  const MAX_MATRIX = 100; // rows or columns: elimination is n³, and a bigger grid doesn't fit a row anyway
  function makeMatrix(rows) {
    if (!rows.length) throw new MathError('A matrix needs at least one row');
    const n = rows[0].length;
    if (!n) throw new MathError('A matrix row needs at least one number');
    if (rows.some((r) => r.length !== n)) throw new MathError(`Every row of a matrix needs the same number of entries (${rows.map((r) => r.length).join(', ')})`);
    if (rows.length > MAX_MATRIX || n > MAX_MATRIX) throw new MathError(`That matrix is too big (at most ${MAX_MATRIX} rows and columns)`);
    if (rows.some((r) => r.some((v) => typeof v !== 'number'))) throw new MathError('A matrix holds numbers');
    return new Matrix(rows);
  }
  const shape = (A) => `${A.m}×${A.n}`;
  const mapMatrix = (A, f) => new Matrix(A.rows.map((r, i) => r.map((v, j) => f(v, i, j))));
  const identity = (n) => new Matrix(Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))));
  function matMul(A, B) {
    if (A.n !== B.m) throw new MathError(`Can’t multiply a ${shape(A)} matrix by a ${shape(B)} one: the first needs as many columns as the second has rows`);
    return new Matrix(A.rows.map((r) => Array.from({ length: B.n }, (_, j) => r.reduce((s, v, k) => s + v * B.rows[k][j], 0))));
  }
  const needSquare = (A, what) => {
    if (A.m !== A.n) throw new MathError(`${what} needs a square matrix (this one is ${shape(A)})`);
  };
  // Gaussian elimination with partial pivoting on a copy: [upper rows, sign of the row swaps, pivot columns]. Entries
  // below tol (relative to the largest entry) count as 0, so a singular matrix built from decimals is found singular.
  function eliminate(A, reduced) {
    const R = A.rows.map((r) => r.slice());
    const m = R.length;
    const n = R[0].length;
    const scale = Math.max(...R.map((r) => Math.max(...r.map(Math.abs)))) || 1;
    const tol = scale * 1e-12 * Math.max(m, n);
    let sign = 1;
    const pivots = [];
    let row = 0;
    for (let col = 0; col < n && row < m; col++) {
      let best = row;
      for (let i = row + 1; i < m; i++) if (Math.abs(R[i][col]) > Math.abs(R[best][col])) best = i;
      if (Math.abs(R[best][col]) <= tol) {
        for (let i = row; i < m; i++) R[i][col] = 0;
        continue;
      }
      if (best !== row) {
        [R[best], R[row]] = [R[row], R[best]];
        sign = -sign;
      }
      if (reduced) {
        const p = R[row][col];
        for (let j = col; j < n; j++) R[row][j] /= p;
        R[row][col] = 1;
      }
      for (let i = reduced ? 0 : row + 1; i < m; i++) {
        if (i === row) continue;
        const f = R[i][col] / R[row][col];
        if (f === 0) continue;
        for (let j = col; j < n; j++) R[i][j] -= f * R[row][j];
        R[i][col] = 0;
      }
      pivots.push(col);
      row++;
    }
    if (reduced) for (const r of R) for (let j = 0; j < n; j++) if (Math.abs(r[j]) <= tol) r[j] = 0; // −0 and 1e-17 dust
    return { R, sign, pivots };
  }
  function det(A) {
    needSquare(A, 'det');
    const { R, sign, pivots } = eliminate(A, false);
    if (pivots.length < A.n) return 0;
    return R.reduce((p, r, i) => p * r[i], sign);
  }
  function inverse(A) {
    needSquare(A, 'The inverse');
    const n = A.n;
    const { R, pivots } = eliminate(new Matrix(A.rows.map((r, i) => [...r, ...identity(n).rows[i]])), true);
    if (pivots.length < n || pivots[n - 1] !== n - 1) throw new MathError('This matrix has no inverse (its determinant is 0)');
    return new Matrix(R.map((r) => r.slice(n)));
  }
  const rref = (A) => new Matrix(eliminate(A, true).R);

  // Eigenvectors of a real square matrix whose eigenvalues are real (1.76.0): a matrix whose columns are the eigenvectors,
  // in eig(A)'s order, so A·P = P·diag(eig(A)). Eigenvalues within 1e-7·max|A| of each other are one repeated eigenvalue;
  // its vectors are the null space of A − λI (λ their mean), found by Gauss–Jordan elimination with complete pivoting,
  // pivots up to 1e-8·n·max|A| counting as 0. Fewer vectors than the repeat count: the matrix is defective (an error).
  // Each vector is scaled to whole numbers when a multiple of 1…12 of it over its smallest entry is whole (1, −2), else
  // so its largest entry is 1; its first nonzero entry is positive.
  function eigenvectors(A) {
    const n = A.m;
    if (A.n !== n) throw new MathError(`eigvec takes a square matrix, not ${n}×${A.n}`);
    const ev = eigenvalues(A);
    if (ev.some(([, im]) => im)) throw new MathError('eigvec: this matrix has complex eigenvalues (see eig); complex eigenvectors aren’t supported yet');
    const scale = Math.max(...A.rows.map((r) => Math.max(...r.map(Math.abs)))) || 1;
    const lam = ev.map(([re]) => re);
    const cols = [];
    for (let g = 0; g < n; ) {
      let h = g + 1;
      while (h < n && lam[h] - lam[h - 1] <= 1e-7 * scale) h++;
      const k = h - g;
      const mu = lam.slice(g, h).reduce((s, v) => s + v, 0) / k;
      const basis = nullSpace(A.rows.map((r, i) => r.map((v, j) => (i === j ? v - mu : v))), 1e-8 * n * scale);
      if (basis.length < k) {
        const say = format(mu);
        throw new MathError(`eigvec: the eigenvalue ${say} is repeated ${k} times but has only ${basis.length} independent eigenvector${basis.length === 1 ? '' : 's'}, so this matrix can’t be diagonalized`);
      }
      for (let j = 0; j < k; j++) cols.push(niceVector(basis[j]));
      g = h;
    }
    return new Matrix(Array.from({ length: n }, (_, i) => cols.map((c) => c[i])));
  }
  // What counts as 0 in elimination on A: 1e-10 of its largest entry, times its larger size (rank, nullspace; 1.78.0)
  const matrixTol = (A) => 1e-10 * Math.max(A.m, A.n) * Math.max(...A.rows.flat().map(Math.abs), 1e-300);
  // A basis of the null space of the matrix M (rows), by Gauss–Jordan elimination with complete pivoting.
  function nullSpace(M, tol) {
    const R = M.map((r) => r.slice());
    const m = R.length;
    const n = R[0].length;
    const perm = Array.from({ length: n }, (_, j) => j);
    let r = 0;
    for (; r < Math.min(m, n); r++) {
      let bi = r;
      let bj = r;
      for (let i = r; i < m; i++) for (let j = r; j < n; j++) if (Math.abs(R[i][j]) > Math.abs(R[bi][bj])) [bi, bj] = [i, j];
      if (Math.abs(R[bi][bj]) <= tol) break;
      [R[bi], R[r]] = [R[r], R[bi]];
      if (bj !== r) {
        for (const row of R) [row[bj], row[r]] = [row[r], row[bj]];
        [perm[bj], perm[r]] = [perm[r], perm[bj]];
      }
      const p = R[r][r];
      for (let j = r; j < n; j++) R[r][j] /= p;
      for (let i = 0; i < m; i++) {
        if (i === r || !R[i][r]) continue;
        const f = R[i][r];
        for (let j = r; j < n; j++) R[i][j] -= f * R[r][j];
      }
    }
    const basis = [];
    for (let free = r; free < n; free++) {
      const x = Array(n).fill(0);
      x[perm[free]] = 1;
      for (let i = 0; i < r; i++) x[perm[i]] = -R[i][free];
      basis.push(x);
    }
    return basis;
  }
  // An eigenvector scaled for reading: whole numbers when it is a small multiple of whole numbers, else largest entry 1.
  function niceVector(v) {
    const big = Math.max(...v.map(Math.abs));
    const tiny = big * 1e-12;
    const w = v.map((x) => (Math.abs(x) <= tiny ? 0 : x));
    const small = Math.min(...w.filter((x) => x).map(Math.abs));
    let out = null;
    for (let k = 1; k <= 12 && !out; k++) {
      const u = w.map((x) => (x / small) * k);
      if (u.every((x) => Math.abs(x - Math.round(x)) <= 1e-9 * Math.max(1, Math.abs(x)) && Math.abs(x) <= 1000)) out = u.map(Math.round);
    }
    if (!out) out = w.map((x) => x / big);
    const first = out.find((x) => x);
    return out.map((x) => (first < 0 ? -x : x) + 0);
  }

  // Eigenvalues of a real square matrix (1.74.0), as [re, im] pairs sorted by real part, then imaginary part. Balanced
  // (rows and columns scaled by powers of 2 to similar sizes), reduced to upper Hessenberg form by elimination with
  // pivoting, then the shifted QR algorithm with Francis double steps; EISPACK's balanc, elmhes and hqr (as in
  // Numerical Recipes), 0-indexed. Real eigenvalues come out with an imaginary part of exactly 0.
  function eigenvalues(A) {
    const n = A.m;
    if (A.n !== n) throw new MathError(`eig takes a square matrix, not ${n}×${A.n}`);
    if (A.rows.some((r) => r.some((v) => !Number.isFinite(v)))) return Array.from({ length: n }, () => [NaN, NaN]);
    const a = A.rows.map((r) => r.slice());
    // balance
    for (let done = false; !done; ) {
      done = true;
      for (let i = 0; i < n; i++) {
        let c = 0;
        let r = 0;
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          c += Math.abs(a[j][i]);
          r += Math.abs(a[i][j]);
        }
        if (!c || !r) continue;
        const sum = c + r;
        let f = 1;
        for (let g = r / 2; c < g; ) {
          f *= 2;
          c *= 4;
        }
        for (const g = r * 2; c > g; ) {
          f /= 2;
          c /= 4;
        }
        if ((c + r) / f < 0.95 * sum) {
          done = false;
          for (let j = 0; j < n; j++) a[i][j] /= f;
          for (let j = 0; j < n; j++) a[j][i] *= f;
        }
      }
    }
    // to upper Hessenberg form
    for (let m = 1; m < n - 1; m++) {
      let x = 0;
      let piv = m;
      for (let j = m; j < n; j++) {
        if (Math.abs(a[j][m - 1]) > Math.abs(x)) {
          x = a[j][m - 1];
          piv = j;
        }
      }
      if (piv !== m) {
        for (let j = m - 1; j < n; j++) [a[piv][j], a[m][j]] = [a[m][j], a[piv][j]];
        for (let j = 0; j < n; j++) [a[j][piv], a[j][m]] = [a[j][m], a[j][piv]];
      }
      if (!x) continue;
      for (let i = m + 1; i < n; i++) {
        const y = a[i][m - 1] / x;
        if (!y) continue;
        a[i][m - 1] = 0;
        for (let j = m; j < n; j++) a[i][j] -= y * a[m][j];
        for (let j = 0; j < n; j++) a[j][m] += y * a[j][i];
      }
    }
    for (let i = 2; i < n; i++) for (let j = 0; j < i - 1; j++) a[i][j] = 0;
    // shifted QR
    const wr = new Array(n).fill(0);
    const wi = new Array(n).fill(0);
    let anorm = 0;
    for (let i = 0; i < n; i++) for (let j = Math.max(i - 1, 0); j < n; j++) anorm += Math.abs(a[i][j]);
    const sign = (u, v) => (v >= 0 ? Math.abs(u) : -Math.abs(u));
    let nn = n - 1;
    let t = 0;
    while (nn >= 0) {
      let its = 0;
      let l;
      do {
        for (l = nn; l >= 1; l--) {
          let s = Math.abs(a[l - 1][l - 1]) + Math.abs(a[l][l]);
          if (s === 0) s = anorm;
          if (Math.abs(a[l][l - 1]) + s === s) {
            a[l][l - 1] = 0;
            break;
          }
        }
        let x = a[nn][nn];
        if (l === nn) {
          wr[nn] = x + t;
          wi[nn] = 0;
          nn--;
        } else {
          let y = a[nn - 1][nn - 1];
          let w = a[nn][nn - 1] * a[nn - 1][nn];
          if (l === nn - 1) {
            const p = 0.5 * (y - x);
            const q = p * p + w;
            let z = Math.sqrt(Math.abs(q));
            x += t;
            if (q >= 0) {
              z = p + sign(z, p);
              wr[nn - 1] = wr[nn] = x + z;
              if (z) wr[nn] = x - w / z;
              wi[nn - 1] = wi[nn] = 0;
            } else {
              wr[nn - 1] = wr[nn] = x + p;
              wi[nn - 1] = -z;
              wi[nn] = z;
            }
            nn -= 2;
          } else {
            if (its >= 60) throw new MathError('eig didn’t settle on the eigenvalues of that matrix');
            if (its % 10 === 0 && its > 0) {
              // an exceptional shift, to break a cycle
              t += x;
              for (let i = 0; i <= nn; i++) a[i][i] -= x;
              const s = Math.abs(a[nn][nn - 1]) + Math.abs(a[nn - 1][nn - 2]);
              y = x = 0.75 * s;
              w = -0.4375 * s * s;
            }
            its++;
            let m;
            let p;
            let q;
            let r;
            let z;
            for (m = nn - 2; m >= l; m--) {
              z = a[m][m];
              r = x - z;
              const s0 = y - z;
              p = (r * s0 - w) / a[m + 1][m] + a[m][m + 1];
              q = a[m + 1][m + 1] - z - r - s0;
              r = a[m + 2][m + 1];
              const s = Math.abs(p) + Math.abs(q) + Math.abs(r);
              p /= s;
              q /= s;
              r /= s;
              if (m === l) break;
              const u = Math.abs(a[m][m - 1]) * (Math.abs(q) + Math.abs(r));
              const v = Math.abs(p) * (Math.abs(a[m - 1][m - 1]) + Math.abs(z) + Math.abs(a[m + 1][m + 1]));
              if (u + v === v) break;
            }
            for (let i = m + 2; i <= nn; i++) {
              a[i][i - 2] = 0;
              if (i !== m + 2) a[i][i - 3] = 0;
            }
            for (let k = m; k <= nn - 1; k++) {
              if (k !== m) {
                p = a[k][k - 1];
                q = a[k + 1][k - 1];
                r = k !== nn - 1 ? a[k + 2][k - 1] : 0;
                x = Math.abs(p) + Math.abs(q) + Math.abs(r);
                if (x !== 0) {
                  p /= x;
                  q /= x;
                  r /= x;
                }
              }
              const s = sign(Math.sqrt(p * p + q * q + r * r), p);
              if (s === 0) continue;
              if (k === m) {
                if (l !== m) a[k][k - 1] = -a[k][k - 1];
              } else a[k][k - 1] = -s * x;
              p += s;
              x = p / s;
              y = q / s;
              z = r / s;
              q /= p;
              r /= p;
              for (let j = k; j <= nn; j++) {
                p = a[k][j] + q * a[k + 1][j];
                if (k !== nn - 1) {
                  p += r * a[k + 2][j];
                  a[k + 2][j] -= p * z;
                }
                a[k + 1][j] -= p * y;
                a[k][j] -= p * x;
              }
              const mmin = nn < k + 3 ? nn : k + 3;
              for (let i = l; i <= mmin; i++) {
                p = x * a[i][k] + y * a[i][k + 1];
                if (k !== nn - 1) {
                  p += z * a[i][k + 2];
                  a[i][k + 2] -= p * r;
                }
                a[i][k + 1] -= p * q;
                a[i][k] -= p;
              }
            }
          }
        }
      } while (l < nn - 1);
    }
    return wr.map((re, k) => [re, wi[k]]).sort((u, v) => u[0] - v[0] || u[1] - v[1]);
  }
  const transpose = (A) => new Matrix(Array.from({ length: A.n }, (_, j) => A.rows.map((r) => r[j])));
  function matPow(A, k) {
    needSquare(A, 'A power');
    if (!Number.isInteger(k)) throw new MathError('A matrix power must be a whole number');
    if (Math.abs(k) > 1e6) throw new MathError('That matrix power is too big');
    let base = k < 0 ? inverse(A) : A;
    let e = Math.abs(k);
    let out = identity(A.n);
    while (e) {
      if (e & 1) out = matMul(out, base);
      base = matMul(base, base);
      e >>= 1;
    }
    return out;
  }
  // +, −, ×, ÷ and ^ when a matrix is involved; a list next to a matrix is a column (A·v) or a row (v·A)
  function matrixOp(op, x, y) {
    const X = isMatrix(x);
    const Y = isMatrix(y);
    const column = (v) => new Matrix(v.map((t) => [t]));
    if (op === '+' || op === '-') {
      if (!(X && Y)) throw new MathError(`Can’t ${op === '+' ? 'add' : 'subtract'} a ${X ? 'matrix and a number or list' : 'number or list and a matrix'}: both sides need to be matrices`);
      if (x.m !== y.m || x.n !== y.n) throw new MathError(`Can’t ${op === '+' ? 'add' : 'subtract'} a ${shape(x)} and a ${shape(y)} matrix: they need the same shape`);
      return mapMatrix(x, (v, i, j) => (op === '+' ? v + y.rows[i][j] : v - y.rows[i][j]));
    }
    if (op === '*') {
      if (X && Y) return matMul(x, y);
      if (X && isList(y)) return matMul(x, column(y)).rows.map((r) => r[0]);
      if (Y && isList(x)) return matMul(new Matrix([x]), y).rows[0];
      return X ? mapMatrix(x, (v) => v * y) : mapMatrix(y, (v) => x * v);
    }
    if (op === '/') {
      if (X && !Y && !isList(y)) return mapMatrix(x, (v) => v / y);
      throw new MathError('Matrices can only be divided by a number; multiply by inv(B) instead');
    }
    if (op === '^') {
      if (X && !Y && !isList(y)) return matPow(x, y);
      throw new MathError('A matrix power needs a matrix and a whole number: A^2, A^(-1)');
    }
    throw new MathError('Unknown operator');
  }
  // χ² test of independence (or homogeneity) on a table of counts: expected = row total × column total / grand total
  function chisqTest(a) {
    const O = a[0];
    if (!isMatrix(O)) throw new MathError('chisqtest takes a matrix of counts, like chisqtest([[20, 30], [25, 25]])');
    if (O.m < 2 || O.n < 2) throw new MathError('chisqtest needs at least 2 rows and 2 columns');
    if (O.rows.some((r) => r.some((v) => !(v >= 0 && v < Infinity)))) throw new MathError('chisqtest: the counts must be numbers, 0 or more');
    const rowSum = O.rows.map((r) => r.reduce((s, v) => s + v, 0));
    const colSum = O.rows[0].map((_, j) => O.rows.reduce((s, r) => s + r[j], 0));
    const total = rowSum.reduce((s, v) => s + v, 0);
    if (rowSum.some((v) => v === 0) || colSum.some((v) => v === 0)) throw new MathError('chisqtest: a row or column adds up to 0');
    const E = new Matrix(rowSum.map((r) => colSum.map((c) => (r * c) / total)));
    let chi = 0;
    O.rows.forEach((r, i) => r.forEach((v, j) => (chi += (v - E.rows[i][j]) ** 2 / E.rows[i][j])));
    const df = (O.m - 1) * (O.n - 1);
    const p = regGamma(df / 2, chi / 2)[1];
    const small = E.rows.flat().filter((v) => v < 5).length;
    return {
      value: p,
      items: [
        { name: 'χ²', value: chi },
        { name: 'df', value: df },
        { name: 'p', value: p },
        { name: 'expected', value: format(E, 4) },
        ...(small ? [{ name: 'expected counts under 5', value: small, note: 'the χ² approximation may be poor', minor: true }] : []),
      ],
    };
  }

  // ---------- whole numbers and vectors (1.59.0) ----------
  // isprime by Miller–Rabin with the first 12 primes as bases (exact for every n < 3.3·10²⁴, so for every whole number a
  // double holds exactly, up to 2⁵³); factor by trial division by 6k ± 1, stopping once what's left is prime (the worst
  // case, two primes near 9.5·10⁷, takes about a third of a second).
  const SMALL_PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
  function wholeArg(n, name) {
    scalarArg(n, name);
    if (!Number.isInteger(n)) throw new MathError(`${name} takes a whole number`);
    if (Math.abs(n) > Number.MAX_SAFE_INTEGER) throw new MathError(`${name}: ${format(n)} is too big to be exact (the limit is 2⁵³ ≈ 9·10¹⁵)`);
    return n;
  }
  function modPow(b, e, m) {
    let r = 1n;
    b %= m;
    for (; e > 0n; e >>= 1n) {
      if (e & 1n) r = (r * b) % m;
      b = (b * b) % m;
    }
    return r;
  }
  function isPrime(n) {
    if (n < 2) return false;
    for (const p of SMALL_PRIMES) {
      if (n === p) return true;
      if (n % p === 0) return false;
    }
    if (n < 37 * 37) return true;
    const N = BigInt(n);
    let d = N - 1n;
    let s = 0;
    for (; !(d & 1n); s++) d >>= 1n;
    next: for (const a of SMALL_PRIMES) {
      let x = modPow(BigInt(a), d, N);
      if (x === 1n || x === N - 1n) continue;
      for (let i = 1; i < s; i++) {
        x = (x * x) % N;
        if (x === N - 1n) continue next;
      }
      return false;
    }
    return true;
  }
  // prime factors of |n| ≥ 2 with repeats, smallest first
  function primeFactors(n) {
    const out = [];
    n = Math.abs(n);
    for (const p of [2, 3]) {
      for (; n % p === 0; n /= p) out.push(p);
    }
    let prime = n === 1 || isPrime(n);
    for (let f = 5; !prime && f * f <= n; f += 6) {
      for (const p of [f, f + 2]) {
        if (n % p) continue;
        for (; n % p === 0; n /= p) out.push(p);
        prime = n === 1 || isPrime(n);
      }
    }
    if (n > 1) out.push(n);
    return out;
  }
  // 360 → '2³ · 3² · 5', −12 → '−1 · 2² · 3'
  function factoredText(n, ps) {
    if (Math.abs(n) < 2) return String(n).replace('-', '−');
    const parts = [];
    for (const p of ps) {
      const last = parts[parts.length - 1];
      if (last && last[0] === p) last[1]++;
      else parts.push([p, 1]);
    }
    const sup = (k) => String(k).split('').map((c) => SUP[c]).join('');
    return `${n < 0 ? '−1 · ' : ''}${parts.map(([p, k]) => (k === 1 ? `${p}` : `${p}${sup(k)}`)).join(' · ')}`;
  }
  function factorReport([n]) {
    wholeArg(n, 'factor');
    if (n === 0) throw new MathError('factor: 0 has no prime factorization');
    const ps = primeFactors(n);
    // the number written out in full (it is at most 2⁵³, so exact), not 9.007 × 10¹⁵
    return { value: Math.abs(n) < 2 ? [] : ps, items: [{ name: String(n).replace('-', '−'), value: factoredText(n, ps) }] };
  }
  function divisors(n) {
    wholeArg(n, 'divisors');
    if (n === 0) throw new MathError('divisors: every whole number divides 0');
    let ds = [1];
    const ps = primeFactors(n);
    for (let i = 0; i < ps.length; ) {
      let j = i;
      while (j < ps.length && ps[j] === ps[i]) j++;
      const powers = [];
      for (let k = 1, q = ps[i]; k <= j - i; k++, q *= ps[i]) powers.push(q);
      ds = ds.concat(...powers.map((q) => ds.map((d) => d * q)));
      i = j;
    }
    return ds.sort((a, b) => a - b);
  }
  function primesBetween(a, b) {
    [a, b] = [Math.ceil(Math.min(a, b)), Math.floor(Math.max(a, b))];
    if (![a, b].every(Number.isFinite)) throw new MathError('primes needs two finite numbers');
    if (b - a > 1e6) throw new MathError('primes: give a range of at most 1,000,000 numbers');
    const out = [];
    for (let n = Math.max(a, 2); n <= b; n++) if (isPrime(n)) out.push(n);
    return out;
  }

  // vectors are lists; cross takes 2 or 3 items (a 2-item list is in the xy plane, so its cross product is [0, 0, z])
  function needVector(v, name, len) {
    if (!isList(v) || (len && !len.includes(v.length))) throw new MathError(`${name} takes vectors as lists, like ${name}([1, 2, 3], [4, 5, 6])`);
    return v;
  }
  function dot(u, v) {
    needVector(u, 'dot');
    needVector(v, 'dot');
    if (u.length !== v.length) throw new MathError(`dot: the vectors have ${u.length} and ${v.length} items`);
    return u.reduce((s, x, i) => s + x * v[i], 0);
  }
  function cross(u, v) {
    const [a, b] = [needVector(u, 'cross', [2, 3]), needVector(v, 'cross', [2, 3])].map((w) => (w.length === 2 ? [...w, 0] : w));
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  const norm = (v) => Math.hypot(...needVector(v, 'norm'));
  const unitVector = (v) => {
    const len = norm(v);
    if (!len) throw new MathError('unit: a vector of length 0 has no direction');
    return v.map((x) => x / len);
  };
  // the angle between two vectors, in the angle setting (0 to 180°)
  const angleBetween = (d) => (u, v) => {
    const c = dot(u, v) / (norm(u) * norm(v));
    if (!Number.isFinite(c)) throw new MathError('angle: a vector of length 0 has no direction');
    return d.out(Math.acos(Math.max(-1, Math.min(1, c))));
  };

  // ---------- tests and intervals (1.56.0) ----------
  // Each takes the evaluated arguments and gives { value, items }: value is what the call is worth inside an expression
  // (a test's p-value for the alternative asked for; an interval's [lo, hi]); items are what a row of its own shows under
  // it ({ name, value, note, minor }). Data come as lists or as summary numbers, told apart by the arguments.
  const SIDE = { '-1': '<', 0: '≠', 1: '>' };
  function altOf(name, h) {
    if (h === undefined) return 0;
    need(h === -1 || h === 0 || h === 1, `${name}: the last argument picks the alternative: −1 for <, 0 for ≠, 1 for >`);
    return h;
  }
  function levelOf(name, c) {
    if (c === undefined) return 0.95;
    const level = c > 1 && c < 100 ? c / 100 : c; // 95 means 95%
    need(level > 0 && level < 1, `${name}: the confidence level is between 0 and 1 (0.95) or a percent (95)`);
    return level;
  }
  // x̄, s and n of a list (blank table cells left out)
  function sampleOf(name, l, least = 2) {
    const v = needList(l, name).filter(Number.isFinite);
    need(v.length >= least, `${name}: a list needs at least ${least} number${least === 1 ? '' : 's'}`);
    const m = mean(v);
    return { m, s: v.length > 1 ? Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1)) : NaN, n: v.length };
  }
  function summaryOf(name, m, s, n, least = 2) {
    need([m, s].every(Number.isFinite), `${name}: x̄ and s must be numbers`);
    need(s >= 0, `${name}: s (the standard deviation) can’t be negative`);
    need(Number.isInteger(n) && n >= least, `${name}: n must be a whole number of at least ${least}`);
    return { m, s, n };
  }
  const countsOk = (name, x, n) =>
    need(Number.isInteger(n) && n >= 1 && Number.isInteger(x) && x >= 0 && x <= n, `${name}: x (successes) and n (trials) must be whole numbers with 0 ≤ x ≤ n`);
  const spreadOk = (name, se) => need(se > 0, `${name}: the spread is 0 (every value the same), so the statistic is undefined`);
  // p for each alternative from the statistic's two tails (each computed on its own side, so a tiny p keeps its digits);
  // the chosen alternative's p comes first, the other two after it, shown smaller
  function pItems(left, right, alt, hyp) {
    const p = { '-1': left, 0: Math.min(1, 2 * Math.min(left, right)), 1: right };
    const order = [alt, ...[0, -1, 1].filter((a) => a !== alt)];
    return { value: p[alt], items: order.map((a, i) => ({ name: 'p', value: p[a], note: hyp(SIDE[a]), minor: i > 0 })) };
  }
  const welch = (a, b) => {
    const va = (a.s * a.s) / a.n;
    const vb = (b.s * b.s) / b.n;
    return { se: Math.sqrt(va + vb), df: (va + vb) ** 2 / ((va * va) / (a.n - 1) + (vb * vb) / (b.n - 1)) };
  };
  const shown = (v) => format(v, 6);
  function oneT(name, d, mu0, alt) {
    const se = d.s / Math.sqrt(d.n);
    spreadOk(name, se);
    const t = (d.m - mu0) / se;
    const df = d.n - 1;
    const p = pItems(tcdfAt(t, df), tcdfAt(-t, df), alt, (op) => `μ ${op} ${shown(mu0)}`);
    return { value: p.value, items: [{ name: 't', value: t }, { name: 'df', value: df }, ...p.items, { name: 'x̄', value: d.m }, { name: 's', value: d.s }, { name: 'n', value: d.n }] };
  }
  function twoT(name, a, b, alt) {
    const { se, df } = welch(a, b);
    spreadOk(name, se);
    const t = (a.m - b.m) / se;
    const p = pItems(tcdfAt(t, df), tcdfAt(-t, df), alt, (op) => `μ₁ ${op} μ₂`);
    return {
      value: p.value,
      items: [{ name: 't', value: t }, { name: 'df', value: df }, ...p.items, { name: 'x̄₁', value: a.m }, { name: 'x̄₂', value: b.m }, { name: 's₁', value: a.s }, { name: 's₂', value: b.s }, { name: 'n₁', value: a.n }, { name: 'n₂', value: b.n }],
    };
  }
  const T_USAGE = 'ttest takes a list and μ₀ (ttest(L, 5)), two lists (ttest(L₁, L₂)), x̄, s, n, μ₀ (ttest(5.6, 0.8, 10, 5)) or x̄₁, s₁, n₁, x̄₂, s₂, n₂; then −1, 0 or 1 for <, ≠, >';
  function tTest(a) {
    if (isList(a[0])) {
      if (isList(a[1])) {
        need(a.length <= 3, T_USAGE);
        return twoT('ttest', sampleOf('ttest', a[0]), sampleOf('ttest', a[1]), altOf('ttest', a[2]));
      }
      need(a.length <= 3, T_USAGE);
      return oneT('ttest', sampleOf('ttest', a[0]), a[1], altOf('ttest', a[2]));
    }
    need(!a.some(isList), T_USAGE);
    if (a.length === 4 || a.length === 5) return oneT('ttest', summaryOf('ttest', a[0], a[1], a[2]), a[3], altOf('ttest', a[4]));
    if (a.length === 6 || a.length === 7) return twoT('ttest', summaryOf('ttest', a[0], a[1], a[2]), summaryOf('ttest', a[3], a[4], a[5]), altOf('ttest', a[6]));
    throw new MathError(T_USAGE);
  }
  const Z_USAGE = 'ztest takes a list, σ and μ₀ (ztest(L, 2, 10)) or x̄, σ, n, μ₀ (ztest(10.4, 2, 30, 10)); then −1, 0 or 1 for <, ≠, >';
  function zTest(a) {
    let d;
    let rest;
    if (isList(a[0])) {
      need(a.length >= 3 && a.length <= 4, Z_USAGE);
      d = { ...sampleOf('ztest', a[0], 1), s: a[1] };
      rest = a.slice(2);
    } else {
      need(a.length >= 4 && a.length <= 5 && !a.some(isList), Z_USAGE);
      need(Number.isInteger(a[2]) && a[2] >= 1, 'ztest: n must be a whole number more than 0');
      d = { m: a[0], s: a[1], n: a[2] };
      rest = a.slice(3);
    }
    sigmaOk('ztest', d.s);
    const [mu0, h] = rest;
    const alt = altOf('ztest', h);
    const z = (d.m - mu0) / (d.s / Math.sqrt(d.n));
    const p = pItems(phi(z), phi(-z), alt, (op) => `μ ${op} ${shown(mu0)}`);
    return { value: p.value, items: [{ name: 'z', value: z }, ...p.items, { name: 'x̄', value: d.m }, { name: 'σ', value: d.s }, { name: 'n', value: d.n }] };
  }
  // proptest(x, n, p₀) for one proportion, proptest(x₁, n₁, x₂, n₂) for two: with 4 arguments a whole third one is x₂
  // (p₀ is strictly between 0 and 1, so it can't be whole)
  function propTest(a) {
    need(!a.some(isList), 'proptest takes numbers: proptest(x, n, p₀) or proptest(x₁, n₁, x₂, n₂)');
    const two = a.length === 5 || (a.length === 4 && Number.isInteger(a[2]));
    if (!two) {
      const [x, n, p0, h] = a;
      countsOk('proptest', x, n);
      need(p0 > 0 && p0 < 1, 'proptest: p₀ must be between 0 and 1');
      const z = (x / n - p0) / Math.sqrt((p0 * (1 - p0)) / n);
      const p = pItems(phi(z), phi(-z), altOf('proptest', h), (op) => `p ${op} ${shown(p0)}`);
      return { value: p.value, items: [{ name: 'z', value: z }, ...p.items, { name: 'p̂', value: x / n }, { name: 'n', value: n }] };
    }
    const [x1, n1, x2, n2, h] = a;
    countsOk('proptest', x1, n1);
    countsOk('proptest', x2, n2);
    const pooled = (x1 + x2) / (n1 + n2);
    const se = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
    spreadOk('proptest', se);
    const z = (x1 / n1 - x2 / n2) / se;
    const p = pItems(phi(z), phi(-z), altOf('proptest', h), (op) => `p₁ ${op} p₂`);
    return { value: p.value, items: [{ name: 'z', value: z }, ...p.items, { name: 'p̂₁', value: x1 / n1 }, { name: 'p̂₂', value: x2 / n2 }, { name: 'p̂', value: pooled, note: 'pooled' }] };
  }
  // χ² goodness of fit: observed and expected counts (or expected proportions adding up to 1), df = categories − 1
  function chisqGof(a) {
    const o = needList(a[0], 'chisqgof');
    let e = needList(a[1], 'chisqgof');
    need(o.length === e.length, `chisqgof: the two lists must be the same length (${o.length} and ${e.length})`);
    need(o.length >= 2, 'chisqgof: it needs at least 2 categories');
    need(o.every((v) => Number.isFinite(v) && v >= 0), 'chisqgof: observed counts must be numbers, 0 or more');
    need(e.every((v) => v > 0 && v < Infinity), 'chisqgof: every expected count must be more than 0');
    const total = o.reduce((s, v) => s + v, 0);
    const proportions = Math.abs(e.reduce((s, v) => s + v, 0) - 1) < 1e-9 && Math.abs(total - 1) > 1e-9;
    if (proportions) e = e.map((v) => v * total);
    const df = a[2] === undefined ? o.length - 1 : a[2];
    need(Number.isInteger(df) && df >= 1, 'chisqgof: df must be a whole number more than 0');
    const contrib = o.map((v, i) => (v - e[i]) ** 2 / e[i]);
    const chi = contrib.reduce((s, v) => s + v, 0);
    const p = regGamma(df / 2, chi / 2)[1];
    const most = contrib.indexOf(Math.max(...contrib));
    return {
      value: p,
      items: [
        { name: 'χ²', value: chi },
        { name: 'df', value: df },
        { name: 'p', value: p },
        { name: 'largest part', value: contrib[most], note: `category ${most + 1}` },
        ...(proportions ? [{ name: 'expected', value: format(e, 6), note: 'counts from the proportions' }] : []),
      ],
    };
  }
  const around = (center, margin) => [center - margin, center + margin];
  const percent = (level) => `${parseFloat((level * 100).toPrecision(10))}%`;
  const I_USAGE = 'tinterval takes a list (tinterval(L)), two lists, x̄, s, n (tinterval(5.6, 0.8, 10)) or x̄₁, s₁, n₁, x̄₂, s₂, n₂; then the confidence level (0.95 if left off)';
  function tInterval(a) {
    let one;
    let two;
    let c;
    if (isList(a[0]) && isList(a[1])) [two, c] = [[sampleOf('tinterval', a[0]), sampleOf('tinterval', a[1])], a[2]];
    else if (isList(a[0])) [one, c] = [sampleOf('tinterval', a[0]), a[1]];
    else if (a.length === 3 || a.length === 4) [one, c] = [summaryOf('tinterval', a[0], a[1], a[2]), a[3]];
    else if (a.length === 6 || a.length === 7) [two, c] = [[summaryOf('tinterval', a[0], a[1], a[2]), summaryOf('tinterval', a[3], a[4], a[5])], a[6]];
    need((one || two) && !(one && isList(c)) && (isList(a[0]) ? a.length <= (two ? 3 : 2) : !a.some(isList)), I_USAGE);
    const level = levelOf('tinterval', c);
    if (one) {
      const df = one.n - 1;
      const star = invTAt((1 + level) / 2, df);
      const margin = (star * one.s) / Math.sqrt(one.n);
      return { value: around(one.m, margin), items: [{ name: 'x̄', value: one.m }, { name: 'margin', value: margin }, { name: 't*', value: star }, { name: 'df', value: df }, { name: 's', value: one.s }, { name: 'n', value: one.n }, { name: 'level', value: percent(level) }] };
    }
    const [x, y] = two;
    const { se, df } = welch(x, y);
    const star = invTAt((1 + level) / 2, df);
    return { value: around(x.m - y.m, star * se), items: [{ name: 'x̄₁ − x̄₂', value: x.m - y.m }, { name: 'margin', value: star * se }, { name: 't*', value: star }, { name: 'df', value: df }, { name: 'level', value: percent(level) }] };
  }
  // ---------- inference for a slope, one-way ANOVA, two variances (1.77.0; the TI-84's LinRegTTest, LinRegTInt, ANOVA(,
  // 2-SampFTest) ----------
  // The least-squares line y = a + b x of two lists (pairs with a blank cell left out): b, a, s = √(SSE/(n − 2)), the
  // standard error of b = s/√Sxx, r, df = n − 2.
  function slopeFit(name, X, Y) {
    const x = needList(X, name);
    const y = needList(Y, name);
    need(x.length === y.length, `${name}: the two lists must be the same length (they have ${x.length} and ${y.length})`);
    const pts = x.map((v, i) => [v, y[i]]).filter(([u, w]) => Number.isFinite(u) && Number.isFinite(w));
    need(pts.length >= 3, `${name}: it needs at least 3 points`);
    const n = pts.length;
    const mx = pts.reduce((t, [u]) => t + u, 0) / n;
    const my = pts.reduce((t, [, w]) => t + w, 0) / n;
    let [sxx, sxy, syy] = [0, 0, 0];
    for (const [u, w] of pts) [sxx, sxy, syy] = [sxx + (u - mx) ** 2, sxy + (u - mx) * (w - my), syy + (w - my) ** 2];
    need(sxx > 0, `${name}: every x is the same, so there is no slope`);
    const b = sxy / sxx;
    const a = my - b * mx;
    const sse = pts.reduce((t, [u, w]) => t + (w - a - b * u) ** 2, 0);
    const df = n - 2;
    const sres = Math.sqrt(sse / df);
    return { n, a, b, s: sres, se: sres / Math.sqrt(sxx), r: syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN, df };
  }
  const LRT_USAGE = 'linregttest takes two lists, x and y (linregttest(X, Y)); then −1, 0 or 1 for β < 0, β ≠ 0, β > 0';
  function linRegTTest(a) {
    need(a.length >= 2 && a.length <= 3 && isList(a[0]) && isList(a[1]) && !isList(a[2]), LRT_USAGE);
    const f = slopeFit('linregttest', a[0], a[1]);
    spreadOk('linregttest', f.se);
    const t = f.b / f.se;
    const p = pItems(tcdfAt(t, f.df), tcdfAt(-t, f.df), altOf('linregttest', a[2]), (op) => `β ${op} 0`);
    return {
      value: p.value,
      items: [{ name: 't', value: t }, { name: 'df', value: f.df }, ...p.items, { name: 'b', value: f.b, note: 'slope' }, { name: 'a', value: f.a, note: 'intercept' }, { name: 's', value: f.s }, { name: 'SE', value: f.se, note: 'of b' }, { name: 'r²', value: f.r * f.r }, { name: 'r', value: f.r }],
    };
  }
  const LRI_USAGE = 'linregtint takes two lists, x and y (linregtint(X, Y)); then the confidence level (0.95 if left off)';
  function linRegTInt(a) {
    need(a.length >= 2 && a.length <= 3 && isList(a[0]) && isList(a[1]) && !isList(a[2]), LRI_USAGE);
    const f = slopeFit('linregtint', a[0], a[1]);
    const level = levelOf('linregtint', a[2]);
    const star = invTAt((1 + level) / 2, f.df);
    const margin = star * f.se;
    return {
      value: around(f.b, margin),
      items: [{ name: 'b', value: f.b, note: 'slope' }, { name: 'margin', value: margin }, { name: 't*', value: star }, { name: 'df', value: f.df }, { name: 'SE', value: f.se, note: 'of b' }, { name: 's', value: f.s }, { name: 'a', value: f.a, note: 'intercept' }, { name: 'r²', value: f.r * f.r }, { name: 'level', value: percent(level) }],
    };
  }
  // One-way ANOVA of 2 or more lists (groups): F = MS(between) / MS(within), p from F(k − 1, N − k)
  function anova(a) {
    need(a.length >= 2 && a.every(isList), 'anova takes 2 or more lists, one per group: anova(L₁, L₂, L₃)');
    const groups = a.map((l) => needList(l, 'anova').filter(Number.isFinite));
    need(groups.every((g) => g.length >= 1), 'anova: each group needs at least 1 number');
    const k = groups.length;
    const N = groups.reduce((t, g) => t + g.length, 0);
    need(N > k, 'anova: it needs more numbers than groups (some group with 2 or more)');
    const grand = groups.reduce((t, g) => t + g.reduce((u, v) => u + v, 0), 0) / N;
    const means = groups.map((g) => g.reduce((u, v) => u + v, 0) / g.length);
    const ssb = groups.reduce((t, g, i) => t + g.length * (means[i] - grand) ** 2, 0);
    const ssw = groups.reduce((t, g, i) => t + g.reduce((u, v) => u + (v - means[i]) ** 2, 0), 0);
    const [df1, df2] = [k - 1, N - k];
    const [msb, msw] = [ssb / df1, ssw / df2];
    need(msw > 0, 'anova: every group has no spread (each value the same within its group), so F is undefined');
    const F = msb / msw;
    const p = fSides(F, df1, df2)[1];
    return {
      value: p,
      items: [{ name: 'F', value: F }, { name: 'p', value: p, note: 'all means equal' }, { name: 'df', value: df1, note: 'between groups' }, { name: 'SS', value: ssb, note: 'between' }, { name: 'MS', value: msb, note: 'between' }, { name: 'df', value: df2, note: 'within groups' }, { name: 'SS', value: ssw, note: 'within' }, { name: 'MS', value: msw, note: 'within' }, { name: 'sp', value: Math.sqrt(msw), note: 'pooled' }],
    };
  }
  // F test of two variances: two lists, or s₁, n₁, s₂, n₂; F = s₁²/s₂² with n₁ − 1 and n₂ − 1 degrees of freedom
  const F_USAGE = 'ftest takes two lists (ftest(L₁, L₂)) or s₁, n₁, s₂, n₂ (ftest(2.1, 12, 1.4, 15)); then −1, 0 or 1 for σ₁ < σ₂, σ₁ ≠ σ₂, σ₁ > σ₂';
  function fTest(a) {
    let x;
    let y;
    let h;
    if (isList(a[0])) {
      need(isList(a[1]) && a.length <= 3 && !isList(a[2]), F_USAGE);
      [x, y, h] = [sampleOf('ftest', a[0]), sampleOf('ftest', a[1]), a[2]];
    } else {
      need((a.length === 4 || a.length === 5) && !a.some(isList), F_USAGE);
      [x, y, h] = [summaryOf('ftest', 0, a[0], a[1]), summaryOf('ftest', 0, a[2], a[3]), a[4]];
    }
    need(y.s > 0, 'ftest: the second sample has no spread, so F is undefined');
    const F = (x.s * x.s) / (y.s * y.s);
    const [df1, df2] = [x.n - 1, y.n - 1];
    const [left, right] = fSides(F, df1, df2);
    const p = pItems(left, right, altOf('ftest', h), (op) => `σ₁ ${op} σ₂`);
    return { value: p.value, items: [{ name: 'F', value: F }, { name: 'df₁', value: df1 }, { name: 'df₂', value: df2 }, ...p.items, { name: 's₁', value: x.s }, { name: 's₂', value: y.s }, { name: 'n₁', value: x.n }, { name: 'n₂', value: y.n }] };
  }
  const ZI_USAGE = 'zinterval takes a list and σ (zinterval(L, 2)) or x̄, σ, n (zinterval(10.4, 2, 30)); then the confidence level (0.95 if left off)';
  function zInterval(a) {
    let d;
    let c;
    if (isList(a[0])) {
      need(a.length >= 2 && a.length <= 3 && !isList(a[1]), ZI_USAGE);
      d = { ...sampleOf('zinterval', a[0], 1), s: a[1] };
      c = a[2];
    } else {
      need(a.length >= 3 && a.length <= 4 && !a.some(isList), ZI_USAGE);
      need(Number.isInteger(a[2]) && a[2] >= 1, 'zinterval: n must be a whole number more than 0');
      d = { m: a[0], s: a[1], n: a[2] };
      c = a[3];
    }
    sigmaOk('zinterval', d.s);
    const level = levelOf('zinterval', c);
    const star = invPhi((1 + level) / 2);
    const margin = (star * d.s) / Math.sqrt(d.n);
    return { value: around(d.m, margin), items: [{ name: 'x̄', value: d.m }, { name: 'margin', value: margin }, { name: 'z*', value: star }, { name: 'σ', value: d.s }, { name: 'n', value: d.n }, { name: 'level', value: percent(level) }] };
  }
  // propinterval(x, n) for one proportion, propinterval(x₁, n₁, x₂, n₂) for the difference of two (Wald, as TI-84s do)
  function propInterval(a) {
    need(!a.some(isList) && a.length >= 2 && a.length <= 5, 'propinterval takes x, n (propinterval(42, 100)) or x₁, n₁, x₂, n₂; then the confidence level (0.95 if left off)');
    if (a.length <= 3) {
      const [x, n, c] = a;
      countsOk('propinterval', x, n);
      const level = levelOf('propinterval', c);
      const star = invPhi((1 + level) / 2);
      const ph = x / n;
      const margin = star * Math.sqrt((ph * (1 - ph)) / n);
      return { value: around(ph, margin), items: [{ name: 'p̂', value: ph }, { name: 'margin', value: margin }, { name: 'z*', value: star }, { name: 'n', value: n }, { name: 'level', value: percent(level) }] };
    }
    const [x1, n1, x2, n2, c] = a;
    countsOk('propinterval', x1, n1);
    countsOk('propinterval', x2, n2);
    const level = levelOf('propinterval', c);
    const star = invPhi((1 + level) / 2);
    const [p1, p2] = [x1 / n1, x2 / n2];
    const margin = star * Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
    return { value: around(p1 - p2, margin), items: [{ name: 'p̂₁ − p̂₂', value: p1 - p2 }, { name: 'margin', value: margin }, { name: 'z*', value: star }, { name: 'p̂₁', value: p1 }, { name: 'p̂₂', value: p2 }, { name: 'level', value: percent(level) }] };
  }
  // stats(L), the TI's 1-Var Stats and Desmos's stats (1.78.0): the value is the five-number summary [min, Q₁, median,
  // Q₃, max] (quartiles as quartile() and boxplot take them); a row of its own also shows n, x̄, s, σ, Σx, Σx²
  function oneVarStats(a) {
    need(a.length === 1 && isList(a[0]), 'stats takes one list: stats(L)');
    const v = sortedNumbers(a[0]);
    const n = v.length;
    const m = mean(v);
    const ss = squares(v);
    const items = [{ name: 'n', value: n }, { name: 'x̄', value: m }];
    if (n > 1) items.push({ name: 's', value: Math.sqrt(ss / (n - 1)) });
    items.push({ name: 'σ', value: Math.sqrt(ss / n) }, { name: 'Σx', value: v.reduce((t, x) => t + x, 0) }, { name: 'Σx²', value: v.reduce((t, x) => t + x * x, 0) });
    return { value: quartiles(v), items };
  }
  // name → [min args, max args, report function]; the builtins below give the value, a row of its own also the items
  const STAT_REPORTS = {
    stats: [1, 1, oneVarStats],
    ttest: [2, 7, tTest],
    ztest: [3, 5, zTest],
    proptest: [3, 5, propTest],
    chisqgof: [2, 3, chisqGof],
    chisqtest: [1, 1, chisqTest],
    factor: [1, 1, factorReport],
    tinterval: [1, 7, tInterval],
    zinterval: [2, 4, zInterval],
    propinterval: [2, 5, propInterval],
    linregttest: [2, 3, linRegTTest],
    linregtint: [2, 3, linRegTInt],
    anova: [2, 20, anova],
    ftest: [2, 5, fTest],
  };
  const STAT_TESTS = Object.fromEntries(Object.entries(STAT_REPORTS).map(([name, [min, max, report]]) => [name, [min, max, () => (...a) => report(a).value, { raw: true }]]));

  // A row that is just a test or interval call (or a name = one) also shows its items; the value was already worked out
  // (and its argument count checked) by compile, so this only runs once that succeeded.
  function statReport(ast, compile) {
    if (ast.t === 'lim' && !usesX(ast)) return limitReport(ast, compile);
    if (ast.t !== 'call' || !STAT_REPORTS[ast.n] || usesX(ast)) return undefined;
    return STAT_REPORTS[ast.n][2](ast.args.map((n) => compile(n, new Set())({}))).items;
  }
  // A row that is just a limit says why when there isn't one, or when only one side has it; nothing when it simply exists
  function limitReport(ast, compile) {
    const v = ast.v;
    const body = compile(ast.body, new Set([v]));
    const a = compile(ast.lo, new Set())({});
    const dir = ast.hi ? Math.sign(compile(ast.hi, new Set())({})) || 0 : 0;
    const r = limitOf((t) => {
      const y = body({ [v]: t });
      return typeof y === 'number' ? y : NaN;
    }, a, dir);
    const at = Number.isFinite(a) ? format(a) : '';
    if (r.only) return [{ name: `only from the ${r.only}: it isn’t defined to the ${r.only === 'left' ? 'right' : 'left'} of ${v} = ${at}`, minor: true }];
    if ('left' in r) {
      const side = (word, value, why) => (Number.isNaN(value) ? { name: why === 'undefined' ? `not defined to the ${word}` : `no limit from the ${word}`, minor: true } : { name: `from the ${word}`, value });
      const items = [side('left', r.left, r.whyLeft), side('right', r.right, r.whyRight)];
      if (!Number.isNaN(r.left) && !Number.isNaN(r.right)) items.push({ name: 'the two sides differ, so there is no limit', minor: true });
      return items;
    }
    if (!Number.isNaN(r.value)) return undefined;
    const target = Number.isFinite(a) ? `${at}${dir > 0 ? '⁺' : dir < 0 ? '⁻' : ''}` : format(a);
    if (r.why === 'undefined') {
      const where = Number.isFinite(a) ? `${dir > 0 ? 'just right of' : dir < 0 ? 'just left of' : 'near'} ${v} = ${at}` : `for ${a > 0 ? 'large' : 'very negative'} ${v}`;
      return [{ name: `it isn’t defined ${where}`, minor: true }];
    }
    return [{ name: `no limit: it keeps changing as ${v} → ${target}`, minor: true }];
  }

  const BUILTINS = {
    sin: [1, 1, (d) => (v) => Math.sin(d.in(v))],
    cos: [1, 1, (d) => (v) => Math.cos(d.in(v))],
    tan: [1, 1, (d) => (v) => Math.tan(d.in(v))],
    sec: [1, 1, (d) => (v) => 1 / Math.cos(d.in(v))],
    csc: [1, 1, (d) => (v) => 1 / Math.sin(d.in(v))],
    cot: [1, 1, (d) => (v) => 1 / Math.tan(d.in(v))],
    asin: [1, 1, (d) => (v) => d.out(Math.asin(v))],
    acos: [1, 1, (d) => (v) => d.out(Math.acos(v))],
    atan: [1, 2, (d) => (a, b) => d.out(b === undefined ? Math.atan(a) : Math.atan2(a, b))],
    sinh: [1, 1, () => Math.sinh],
    cosh: [1, 1, () => Math.cosh],
    tanh: [1, 1, () => Math.tanh],
    asinh: [1, 1, () => Math.asinh], // 1.75.0, also arcsinh and arsinh
    acosh: [1, 1, () => Math.acosh],
    atanh: [1, 1, () => Math.atanh],
    trunc: [1, 1, () => Math.trunc], // toward 0: trunc(−2.7) = −2
    fpart: [1, 1, () => (v) => v - Math.trunc(v)], // 1.78.0, the TI's fPart: fpart(−2.7) = −0.7 (iPart is trunc)
    sqrt: [1, 1, () => Math.sqrt],
    cbrt: [1, 1, () => Math.cbrt],
    abs: [1, 1, () => Math.abs],
    ln: [1, 1, () => Math.log],
    log: [1, 2, () => (v, b) => (b === undefined || b === 10 ? Math.log10(v) : b === 2 ? Math.log2(v) : Math.log(v) / Math.log(b))],
    exp: [1, 1, () => Math.exp],
    floor: [1, 1, () => Math.floor],
    ceil: [1, 1, () => Math.ceil],
    round: [1, 2, () => (v, n = 0) => (Math.sign(v) * Math.round(Math.abs(v) * 10 ** n)) / 10 ** n], // halves away from zero: round(-2.5) = -3, as calculators do
    sign: [1, 1, () => Math.sign],
    min: [1, 99, () => Math.min],
    max: [1, 99, () => Math.max],
    mod: [2, 2, () => (a, b) => ((a % b) + b) % b],
    nthroot: [2, 2, () => (n, x) => (x < 0 && Number.isInteger(n) && n % 2 !== 0 ? -Math.pow(-x, 1 / n) : Math.pow(x, 1 / n))], // nthroot(3, -8) = -2
    gcd: [2, 2, () => gcd],
    lcm: [2, 2, () => (a, b) => Math.abs(Math.round(a) * Math.round(b)) / gcd(a, b)],
    nCr: [2, 2, () => (n, r) => Math.round(factorial(n) / (factorial(r) * factorial(n - r)))],
    // Euler's method under a solution's start (1.81.0); compile binds it to the start above, so this is only its name
    euler: [2, 2, () => () => NaN],
    nPr: [2, 2, () => (n, r) => Math.round(factorial(n) / factorial(n - r))],
    isprime: [1, 1, () => (n) => (Number.isInteger(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER ? +isPrime(n) : Number.isInteger(n) ? NaN : 0)],
    divisors: [1, 1, () => divisors, { raw: true }],
    primes: [2, 2, () => (a, b) => primesBetween(scalarArg(a, 'primes'), scalarArg(b, 'primes')), { raw: true }],
    dot: [2, 2, () => dot, { raw: true }],
    cross: [2, 2, () => cross, { raw: true }],
    norm: [1, 1, () => norm, { raw: true }],
    unit: [1, 1, () => unitVector, { raw: true }],
    angle: [2, 2, angleBetween, { raw: true }],
    gamma: [1, 1, () => gamma],
    // parts of a complex number (1.72.0; see CX_FUNCS): of a real number, arg is 0 or π, real itself, imag 0
    arg: [1, 1, (d) => (v) => d.out(v < 0 ? Math.PI : v >= 0 ? 0 : NaN)],
    cis: [1, 1, () => () => NaN], // cos θ + i sin θ (1.83.0): compile sends the row to compileC; here so the name tokenizes
    real: [1, 1, () => (v) => v],
    imag: [1, 1, () => (v) => (Number.isNaN(v) ? NaN : 0)],
    conj: [1, 1, () => (v) => v],
    // random numbers (1.36.0): compiled specially (see 'call' in compile and markRandom); these entries give the names and argument counts
    random: [0, 1, () => () => NaN],
    randint: [2, 3, () => () => NaN],
    // statistics of the numbers given: mean(2, 4, 9), stdev(a, b, c, d)
    mean: [1, 99, () => (...v) => mean(v)],
    median: [1, 99, () => (...v) => {
      const s = v.slice().sort((a, b) => a - b);
      const m = s.length >> 1;
      return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
    }],
    stdev: [1, 99, () => (...v) => Math.sqrt(squares(needTwo(v)) / (v.length - 1))], // sample (n-1), like a calculator's s
    stdevp: [1, 99, () => (...v) => Math.sqrt(squares(v) / v.length)], // population (n)
    variance: [1, 99, () => (...v) => squares(needTwo(v)) / (v.length - 1)],
    // 1.75.0: the most frequent value (several, as a list, when they tie: every value when none repeats), and Q₃ − Q₁
    mode: [1, 99, () => (...v) => {
      const counts = new Map();
      for (const x of v) counts.set(x, (counts.get(x) || 0) + 1);
      const top = Math.max(...counts.values());
      const modes = [...counts].filter(([, c]) => c === top).map(([x]) => x).sort((a, b) => a - b);
      return modes.length === 1 ? modes[0] : modes;
    }],
    iqr: [1, 99, () => (...v) => {
      const q = quartiles(v);
      return q[3] - q[1];
    }],
    // 1.78.0: the population variance (variance is the sample one; var is its Desmos name) and the mean absolute
    // deviation from the mean (Desmos's mad)
    varp: [1, 99, () => (...v) => squares(v) / v.length],
    mad: [1, 99, () => (...v) => {
      const m = mean(v);
      return v.reduce((t, x) => t + Math.abs(x - m), 0) / v.length;
    }],
    // functions of a whole list; the 4th entry marks them (they get the lists as they are, not item by item)
    total: [1, 1, () => (l) => needList(l, 'total').reduce((a, b) => a + b, 0), { raw: true }],
    product: [1, 1, () => (l) => needList(l, 'product').reduce((a, b) => a * b, 1), { raw: true }],
    length: [1, 1, () => (l) => needList(l, 'length').length, { raw: true }],
    sort: [1, 1, () => (l) => needList(l, 'sort').slice().sort((a, b) => a - b), { raw: true }],
    reverse: [1, 1, () => (l) => needList(l, 'reverse').slice().reverse(), { raw: true }],
    // least-squares line through (X, Y): y = slope(X, Y) x + intercept(X, Y); corr is Pearson's r
    slope: [2, 2, () => (a, b) => fit(a, b, 'slope').m, { raw: true }],
    intercept: [2, 2, () => (a, b) => fit(a, b, 'intercept').b, { raw: true }],
    corr: [2, 2, () => (a, b) => fit(a, b, 'corr').r, { raw: true }],
    // 1.78.0, as Desmos has them: covariance (sample, over n − 1; covp over n), Spearman's rank correlation, the list
    // without repeats (first of each, in order; blank cells left out)
    cov: [2, 2, () => (a, b) => covariance(a, b, 'cov', 1), { raw: true }],
    covp: [2, 2, () => (a, b) => covariance(a, b, 'covp', 0), { raw: true }],
    spearman: [2, 2, () => spearman, { raw: true }],
    unique: [1, 1, () => (l) => {
      const seen = new Set();
      return needList(l, 'unique').filter((x) => Number.isFinite(x) && !seen.has(x) && seen.add(x));
    }, { raw: true }],
    join: [1, 99, () => (...l) => l.flatMap((x) => (isList(x) ? x : [x])), { raw: true }],
    // quartile(L, 1): by the median of each half, the middle value left out when there are an odd number (as TI calculators do)
    quartile: [2, 2, () => (l, k) => {
      if (![0, 1, 2, 3, 4].includes(k)) throw new MathError('quartile(L, k): k is 0 (min), 1, 2 (median), 3 or 4 (max)');
      return quartiles(needList(l, 'quartile'))[k];
    }, { raw: true }],
    // quantile(L, 0.9): linear between the sorted values (spreadsheets' PERCENTILE.INC)
    quantile: [2, 2, () => (l, q) => {
      if (!(q >= 0 && q <= 1)) throw new MathError('quantile(L, p): p is between 0 and 1, like 0.9');
      const v = sortedNumbers(needList(l, 'quantile'));
      const h = (v.length - 1) * q;
      const i = Math.floor(h);
      return i + 1 < v.length ? v[i] + (h - i) * (v[i + 1] - v[i]) : v[i];
    }, { raw: true }],
    // drawn on the graph by a row of their own (see 'expr' in evaluateRows); inside a bigger expression they are an error
    histogram: [1, 2, () => () => { throw new MathError('histogram(…) draws on the graph: give it a row of its own'); }, { raw: true }],
    boxplot: [1, 3, () => () => { throw new MathError('boxplot(…) draws on the graph: give it a row of its own'); }, { raw: true }],

    // matrices (1.57.0): they take the matrix as it is
    det: [1, 1, () => (A) => det(needMatrix(A, 'det')), { raw: true }],
    inv: [1, 1, () => (A) => inverse(needMatrix(A, 'inv')), { raw: true }],
    transpose: [1, 1, () => (A) => transpose(needMatrix(A, 'transpose')), { raw: true }],
    rref: [1, 1, () => (A) => rref(needMatrix(A, 'rref')), { raw: true }],
    // eigenvalues (1.74.0): rows with eig are worked out by compileC, where complex ones can be held; this is for other callers
    eig: [1, 1, () => (A) => eigenvalues(needMatrix(A, 'eig')).map(([re, im]) => (im ? cx(re, im) : re)), { raw: true }],
    // eigenvectors as columns, and diagonal matrices (1.76.0)
    eigvec: [1, 1, () => (A) => eigenvectors(needMatrix(A, 'eigvec')), { raw: true }],
    // rank, a basis of the null space as columns, the projection of u onto v (1.78.0)
    rank: [1, 1, () => (A) => {
      needMatrix(A, 'rank');
      return A.n - nullSpace(A.rows, matrixTol(A)).length;
    }, { raw: true }],
    nullspace: [1, 1, () => (A) => {
      needMatrix(A, 'nullspace');
      const basis = nullSpace(A.rows, matrixTol(A));
      if (!basis.length) throw new MathError(`nullspace: only the zero vector solves A·v = 0 here (the ${A.n} columns are independent: rank ${A.n})`);
      const cols = basis.map(niceVector);
      return new Matrix(Array.from({ length: A.n }, (_, i) => cols.map((c) => c[i])));
    }, { raw: true }],
    proj: [2, 2, () => (u, v) => {
      if (!isList(u) || !isList(v) || u.length !== v.length || !u.length) throw new MathError('proj(u, v) is the projection of u onto v: two lists of the same length, like proj([3, 4], [1, 0])');
      const vv = v.reduce((t, x) => t + x * x, 0);
      if (!(vv > 0)) throw new MathError('proj(u, v): v is the zero vector, so there is no direction to project onto');
      const k = u.reduce((t, x, i) => t + x * v[i], 0) / vv;
      return v.map((x) => k * x);
    }, { raw: true }],
    diag: [1, 1, () => (v) => {
      if (isMatrix(v)) {
        needSquare(v, 'diag');
        return v.rows.map((r, i) => r[i]);
      }
      const l = needList(v, 'diag');
      if (!l.length || l.length > MAX_MATRIX) throw new MathError(`diag(L) needs a list of 1 to ${MAX_MATRIX} numbers`);
      return new Matrix(l.map((x, i) => l.map((_, j) => (i === j ? x : 0))));
    }, { raw: true }],
    trace: [1, 1, () => (A) => {
      needSquare(needMatrix(A, 'trace'), 'trace');
      return A.rows.reduce((s, r, i) => s + r[i], 0);
    }, { raw: true }],
    dim: [1, 1, () => (A) => (isMatrix(A) ? [A.m, A.n] : [needList(A, 'dim').length]), { raw: true }],
    identity: [1, 1, () => (k) => {
      if (!(Number.isInteger(k) && k >= 1 && k <= MAX_MATRIX)) throw new MathError(`identity(n): n is a whole number from 1 to ${MAX_MATRIX}`);
      return identity(k);
    }, { raw: true }],

    ...DISTRIBUTIONS,
    ...STAT_TESTS,
  };
  // The finite numbers of a list, sorted (blank table cells are NaN and left out).
  function sortedNumbers(l) {
    const v = l.filter(Number.isFinite).sort((a, b) => a - b);
    if (!v.length) throw new MathError('The list has no numbers');
    return v;
  }
  // [min, Q1, median, Q3, max]
  function quartiles(l) {
    const v = sortedNumbers(l);
    const n = v.length;
    const med = (a) => (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2);
    const lower = v.slice(0, Math.floor(n / 2));
    const upper = v.slice(Math.ceil(n / 2));
    return [v[0], lower.length ? med(lower) : v[0], med(v), upper.length ? med(upper) : v[n - 1], v[n - 1]];
  }
  // A round bar width (1, 2 or 5 × a power of ten) giving about √n bars, 5 to 20.
  function niceWidth(v) {
    const range = v[v.length - 1] - v[0];
    if (!(range > 0)) return 1;
    const raw = range / Math.min(20, Math.max(5, Math.ceil(Math.sqrt(v.length))));
    const p = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 5, 10].map((m) => m * p).find((w) => w >= raw * (1 - 1e-9));
  }
  // histogram(L, width) and boxplot(L, y, height) rows: what to draw.
  function statsPlot(name, args) {
    if (name === 'histogram') {
      const v = sortedNumbers(needList(args[0], 'histogram'));
      const w = args.length > 1 ? args[1] : niceWidth(v);
      if (!(Number.isFinite(w) && w > 0)) throw new MathError('The bar width must be a positive number, like histogram(L, 5)');
      const bin = (x) => Math.floor(x / w + 1e-9); // 0.3 / 0.1 is 2.9999999999999996
      const lo = bin(v[0]);
      const count = bin(v[v.length - 1]) - lo + 1;
      if (count > 2000) throw new MathError(`That makes ${count} bars: use a wider bar, like histogram(L, ${parseFloat(niceWidth(v).toPrecision(3))})`);
      const counts = new Array(count).fill(0);
      for (const x of v) counts[bin(x) - lo]++;
      return { kind: 'histogram', width: w, n: v.length, bins: counts.map((c, i) => [parseFloat(((lo + i) * w).toPrecision(12)), c]) };
    }
    const [min, q1, median, q3, max] = quartiles(needList(args[0], 'boxplot'));
    const y = args.length > 1 ? args[1] : 1;
    const h = args.length > 2 ? args[2] : 1;
    if (!Number.isFinite(y) || !(Number.isFinite(h) && h > 0)) throw new MathError('boxplot(L, y, height): y is where it sits, height is positive');
    // whiskers reach the furthest values within 1.5 × IQR of the box; values beyond are outliers
    const iqr = q3 - q1;
    const v = sortedNumbers(args[0]);
    const inside = v.filter((x) => x >= q1 - 1.5 * iqr && x <= q3 + 1.5 * iqr);
    return {
      kind: 'boxplot',
      stats: { min, q1, median, q3, max },
      whiskers: [inside[0], inside[inside.length - 1]],
      outliers: v.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr),
      y,
      h,
      n: v.length,
    };
  }
  // Least-squares fit of two lists of the same length (at least two points, and X not all equal).
  function fit(xs, ys, name) {
    if (!isList(xs) || !isList(ys)) throw new MathError(`${name} needs two lists, like ${name}(X, Y)`);
    if (xs.length !== ys.length) throw new MathError(`The two lists must be the same length (${xs.length} and ${ys.length})`);
    if (xs.length < 2) throw new MathError(`${name} needs at least 2 points`);
    const mx = mean(xs);
    const my = mean(ys);
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    xs.forEach((x, k) => {
      sxx += (x - mx) * (x - mx);
      syy += (ys[k] - my) * (ys[k] - my);
      sxy += (x - mx) * (ys[k] - my);
    });
    if (sxx === 0) throw new MathError('All the x values are the same, so there is no line to fit');
    const m = sxy / sxx;
    return { m, b: my - m * mx, r: syy === 0 ? NaN : sxy / Math.sqrt(sxx * syy) };
  }
  // these also accept lists: mean(L), max(L, 5), stdev(A, B); everything else goes through item by item
  const STATS = new Set(['min', 'max', 'mean', 'median', 'stdev', 'stdevp', 'variance', 'mode', 'iqr', 'varp', 'mad']);
  // The pairs of two lists where both are numbers (a blank table cell leaves its pair out), for cov and spearman (1.78.0).
  function numberPairs(a, b, name) {
    if (!isList(a) || !isList(b)) throw new MathError(`${name} needs two lists, like ${name}(X, Y)`);
    if (a.length !== b.length) throw new MathError(`${name}: the two lists must be the same length (they have ${a.length} and ${b.length})`);
    return a.map((x, i) => [x, b[i]]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  }
  function covariance(a, b, name, ddof) {
    const p = numberPairs(a, b, name);
    if (p.length < 1 + ddof) throw new MathError(`${name} needs at least ${1 + ddof} pair${ddof ? 's' : ''} of numbers`);
    const mx = mean(p.map((q) => q[0]));
    const my = mean(p.map((q) => q[1]));
    return p.reduce((t, [x, y]) => t + (x - mx) * (y - my), 0) / (p.length - ddof);
  }
  // Ranks 1…n, tied values sharing the average of their ranks: [10, 20, 20, 30] → [1, 2.5, 2.5, 4]
  function ranksOf(v) {
    const order = v.map((_, i) => i).sort((i, j) => v[i] - v[j]);
    const r = new Array(v.length);
    for (let k = 0; k < order.length; ) {
      let e = k;
      while (e + 1 < order.length && v[order[e + 1]] === v[order[k]]) e++;
      for (let t = k; t <= e; t++) r[order[t]] = (k + e) / 2 + 1;
      k = e + 1;
    }
    return r;
  }
  // Spearman's ρ: Pearson's r of the ranks (so ties are handled as scipy's spearmanr does)
  function spearman(a, b) {
    const p = numberPairs(a, b, 'spearman');
    if (p.length < 2) throw new MathError('spearman needs at least 2 pairs of numbers');
    const rx = ranksOf(p.map((q) => q[0]));
    const ry = ranksOf(p.map((q) => q[1]));
    if (rx.every((x) => x === rx[0]) || ry.every((y) => y === ry[0])) throw new MathError('spearman: one list has every value the same, so there is no correlation');
    return fit(rx, ry, 'spearman').r;
  }
  function needList(l, name) {
    if (!isList(l)) throw new MathError(`${name} needs a list, like ${name}([1, 2, 3])`);
    return l;
  }

  // ---------- chemistry: element and isotope data (lib/elements.js) ----------
  // Typed as mass(Fe), mass(Fe, 56), abundance(C, 13), molar(H2O) … rewriteElements() turns the element into its
  // atomic number (el_Fe) and the function into el_mass, so the rest of the pipeline only sees numbers.

  const elements = () => {
    const E = globalThis.InkElements;
    if (!E) throw new MathError('Element data isn’t loaded');
    return E;
  };
  function elementOf(z) {
    const e = Number.isInteger(z) ? elements()[z - 1] : null;
    if (!e) throw new MathError(`There is no element with atomic number ${z}`);
    return e;
  }
  function isotopeOf(z, a) {
    const e = elementOf(z);
    const i = Number.isInteger(a) ? e.iso.find((x) => x[0] === a) : null;
    if (!i) throw new MathError(`${e.s}-${a} isn’t in the isotope data`);
    return [e, i];
  }
  const elementProp = (key, label) => () => (z) => {
    const e = elementOf(z);
    if (e[key] == null) throw new MathError(`${e.n} has no ${label} in the data`);
    return e[key];
  };
  const mostAbundant = (e) => e.iso.filter((i) => i[2]).sort((a, b) => b[2] - a[2])[0] || e.iso.slice().sort((a, b) => (b[3] || 0) - (a[3] || 0))[0];
  Object.assign(BUILTINS, {
    el_mass: [1, 2, () => (z, a) => (a === undefined ? elementOf(z).m : isotopeOf(z, a)[1][1])],
    el_protons: [1, 1, () => (z) => elementOf(z).z],
    el_neutrons: [1, 2, () => (z, a) => (a === undefined ? mostAbundant(elementOf(z))[0] : isotopeOf(z, a)[1][0]) - elementOf(z).z],
    el_EN: [1, 1, elementProp('en', 'electronegativity')],
    el_IE: [1, 1, elementProp('ie', 'ionization energy')],
    el_EA: [1, 1, elementProp('ea', 'electron affinity')],
    el_density: [1, 1, elementProp('d', 'density')],
    el_mp: [1, 1, elementProp('mp', 'melting point')],
    el_bp: [1, 1, elementProp('bp', 'boiling point')],
    el_radius: [1, 1, elementProp('r', 'atomic radius')],
    el_abundance: [2, 2, () => (z, a) => isotopeOf(z, a)[1][2] || 0],
    el_halflife: [2, 2, () => (z, a) => {
      const [e, i] = isotopeOf(z, a);
      if (i[3] === 0) return Infinity;
      if (i[3] == null) throw new MathError(`The half-life of ${e.s}-${a} isn’t known`);
      return i[3];
    }],
    el_molar: [1, 1, () => (v) => v],
  });
  const ELEMENT_FUNCS = { mass: 1, protons: 1, neutrons: 1, EN: 1, IE: 1, EA: 1, density: 1, mp: 1, bp: 1, radius: 1, abundance: 1, halflife: 1, molar: 1 };
  const ELEMENT_ALIASES = { aluminium: 'Al', caesium: 'Cs', sulphur: 'S' };

  // What an argument refers to: a symbol (Fe), a name (iron), or a nuclide (Fe-56). Anything else is left alone.
  function elementToken(arg) {
    const E = globalThis.InkElements;
    if (!E) return null;
    const nuclide = /^([A-Z][a-z]{0,2})-(\d+)$/.exec(arg);
    const base = nuclide ? nuclide[1] : arg;
    let el = null;
    if (/^[A-Z][a-z]{0,2}$/.test(base)) el = E.find((e) => e.s === base);
    else if (/^[A-Za-z]{3,}$/.test(base)) {
      const low = base.toLowerCase();
      el = E.find((e) => e.n.toLowerCase() === low) || (ELEMENT_ALIASES[low] ? E.find((e) => e.s === ELEMENT_ALIASES[low]) : null);
    }
    return el ? { el, a: nuclide ? nuclide[2] : null } : null;
  }

  // A chemical formula such as H2O, Ca(OH)2 or CuSO4.5H2O: its molar mass and a MathML rendering with subscripts.
  function parseFormula(text) {
    const E = elements();
    const part = (str) => {
      let i = 0;
      const readInt = () => {
        const m = /^\d+/.exec(str.slice(i));
        if (!m) return 1;
        i += m[0].length;
        return Number(m[0]);
      };
      const seq = (inGroup) => {
        let mass = 0;
        let ml = '';
        while (i < str.length) {
          const c = str[i];
          if (c === ')') {
            if (!inGroup) throw new MathError('Unmatched “)” in the formula');
            break;
          }
          if (c === '(') {
            i++;
            const g = seq(true);
            if (str[i] !== ')') throw new MathError('Missing “)” in the formula');
            i++;
            const n = readInt();
            mass += g.mass * n;
            ml += n > 1 ? `<msub>${mrow(mo('('), g.ml, mo(')'))}${mn(String(n))}</msub>` : mrow(mo('('), g.ml, mo(')'));
          } else if (/[A-Z]/.test(c)) {
            let sym = c;
            let k = i + 1;
            while (k < str.length && /[a-z]/.test(str[k]) && sym.length < 3) sym += str[k++];
            while (sym.length && !E.some((e) => e.s === sym)) sym = sym.slice(0, -1);
            if (!sym) throw new MathError(`“${c}” isn’t an element symbol`);
            i += sym.length;
            const n = readInt();
            mass += E.find((e) => e.s === sym).m * n;
            ml += n > 1 ? `<msub>${mi(sym, true)}${mn(String(n))}</msub>` : mi(sym, true);
          } else throw new MathError(`Can’t read “${c}” in a formula`);
        }
        return { mass, ml };
      };
      const r = seq(false);
      if (i < str.length) throw new MathError('Unmatched “)” in the formula');
      return r;
    };
    let mass = 0;
    let ml = '';
    text.split(/[.·*]/).forEach((chunk, idx) => {
      const m = /^(\d+)?(.+)$/.exec(chunk.trim());
      if (!m) throw new MathError('Empty part in the formula');
      const coef = idx && m[1] ? Number(m[1]) : 1;
      const body = idx ? m[2] : chunk.trim();
      const r = part(body);
      mass += r.mass * coef;
      ml += (idx ? mo('·') + (coef > 1 ? mn(String(coef)) : '') : '') + r.ml;
    });
    return { mass, ml };
  }

  const FORMULAS = new Map(); // fm_xxxx → { formula, mass, ml }, filled when a row is read
  function formulaId(formula) {
    let h = 2166136261;
    for (const ch of formula) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    const id = `fm_${h.toString(36)}`;
    if (!FORMULAS.has(id)) FORMULAS.set(id, { formula, ...parseFormula(formula) });
    return id;
  }

  // Rewrite mass(Fe), abundance(C-13), molar(H2O) … into calls on atomic numbers. Other text is left as it is.
  function rewriteElements(src) {
    const re = /(^|[^A-Za-z0-9_])(mass|protons|neutrons|EN|IE|EA|density|mp|bp|radius|abundance|halflife|molar)\s*\(/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(src))) {
      const open = m.index + m[0].length - 1;
      let depth = 0;
      let close = -1;
      const cuts = [open];
      for (let i = open; i < src.length; i++) {
        const ch = src[i];
        if (ch === '(') depth++;
        else if (ch === ')' && --depth === 0) {
          close = i;
          break;
        } else if (ch === ',' && depth === 1) cuts.push(i);
      }
      if (close < 0) continue;
      const args = [];
      cuts.push(close);
      for (let k = 0; k < cuts.length - 1; k++) args.push(src.slice(cuts[k] + 1, cuts[k + 1]));
      const name = m[2];
      const first = args[0].trim().replace(/_/g, ''); // the editor writes H2O as H_2O
      let replaced = null;
      if (name === 'molar') {
        if (/^[A-Za-z0-9().·*\s]+$/.test(first) && /[A-Z]/.test(first)) {
          try {
            replaced = [formulaId(first.replace(/\s+/g, ''))];
          } catch (_) {
            replaced = null;
          }
        }
      } else {
        const hit = elementToken(first);
        if (hit) replaced = hit.a ? [`el_${hit.el.s}`, hit.a, ...args.slice(1)] : [`el_${hit.el.s}`, ...args.slice(1)];
        else if (/^\d+$/.test(first)) replaced = [args[0], ...args.slice(1)];
      }
      if (!replaced) continue;
      out += `${src.slice(last, m.index)}${m[1]}el_${name}(${replaced.join(',')})`;
      last = close + 1;
      re.lastIndex = close + 1;
    }
    return out + src.slice(last);
  }

  // f^2(x) style: a one-argument function with a plain power, typeset as sin²(x) (a power of -1 stays (…)^-1: sin^-1 means arcsin).
  // Only a plain number (1.71.0): sin(1)^b as \sin^{b}(1) came back from the editor as sin^b(1), which reads b(1) as the
  // exponent; cos(x)^-2 as cos^(-2)(x) the same way.
  const powerOfFunction = (n) =>
    n.t === 'bin' && n.op === '^' && n.a.t === 'call' && BUILTINS[n.a.n] && !n.a.n.startsWith('el_') && n.a.args.length === 1 &&
    !['sqrt', 'cbrt', 'abs', 'exp'].includes(n.a.n) && n.b.t === 'num';
  const INVERSES = { sin: 'asin', cos: 'acos', tan: 'atan' }; // sin^-1(x)
  const ALIASES = { atan2: 'atan', arcsin: 'asin', arccos: 'acos', arctan: 'atan', choose: 'nCr', lg: 'log', isPrime: 'isprime', crossP: 'cross', dotP: 'dot', arcsinh: 'asinh', arccosh: 'acosh', arctanh: 'atanh', arsinh: 'asinh', arcosh: 'acosh', artanh: 'atanh', limit: 'lim', eigenvalues: 'eig', eigVl: 'eig', eigenvectors: 'eigvec', eigVc: 'eigvec', LinRegTTest: 'linregttest', LinRegTInt: 'linregtint', ANOVA: 'anova', var: 'variance', count: 'length', sgn: 'sign', fnInt: 'int', iPart: 'trunc', ipart: 'trunc', fPart: 'fpart', kernel: 'nullspace' }; // the hyperbolic inverses and limit: 1.75.0; eigen…: 1.76.0; TI tests: 1.77.0; var … kernel: 1.78.0
  const THETA = 'theta'; // the angle of a polar row (r = 1 + cos(theta)); only exists inside one
  const CONSTANTS = { pi: Math.PI, tau: Math.PI * 2, e: Math.E, phi: (1 + Math.sqrt(5)) / 2, inf: Infinity, deg: Math.PI / 180 }; // deg: 30° = 30 deg (the value depends on the angle setting, see compile 'var')
  // Calculus words: handled by the parser rather than as ordinary functions.
  const RSUM_WORDS = { leftsum: 'left', rightsum: 'right', midsum: 'mid', trapsum: 'trap', uppersum: 'upper', lowersum: 'lower' }; // Riemann sums (1.82.0; upper, lower 1.86.0)
  const SPECIAL = new Set(['int', 'diff', 'sum', 'prod', 'lim', 'taylor', 'solve', 'seq', ...Object.keys(RSUM_WORDS)]);
  const WORDS = ['for']; // [n^2 for n = [1...5]]: a word inside list brackets, so it isn't split into f·o·r
  const MAX_TERMS = 100000; // a graph samples a row about once per pixel, so a longer sum would freeze the page
  const MAX_WORK = 2000000; // terms added up in one evaluation, nested sums included (100 x 100 x 100 is fine, 1e4 x 1e4 is not)
  const SUM_WORDS = { sum: '+', prod: '*' }; // sum(n^2, n, 1, 10), prod(n, n, 1, 5)
  ALIASES.invnorm = 'invNorm'; // TI-84 spelling, but people type it in lower case too
  ALIASES.invt = 'invT';
  ALIASES.fpdf = 'Fpdf';
  ALIASES.fcdf = 'Fcdf';
  ALIASES.invbinom = 'invBinom';
  ALIASES.invpoisson = 'invPoisson';
  ALIASES.invchisq = 'invChisq';
  ALIASES.invf = 'invF';
  ALIASES.integral = 'int';
  ALIASES.derivative = 'diff';
  ALIASES.deriv = 'diff';
  ALIASES.infinity = 'inf';
  Object.assign(ALIASES, { LeftSum: 'leftsum', RightSum: 'rightsum', MidSum: 'midsum', MidpointSum: 'midsum', midpointsum: 'midsum', TrapezoidalSum: 'trapsum', trapezoidsum: 'trapsum', UpperSum: 'uppersum', LowerSum: 'lowersum' }); // GeoGebra's names (1.82.0; Upper, Lower 1.86.0)
  const RESERVED = new Set([...Object.keys(BUILTINS), ...Object.keys(ALIASES), ...Object.keys(CONSTANTS), ...SPECIAL, ...WORDS, THETA]);

  // ---------- tokenizer ----------

  function normalize(src) {
    return src
      .replace(/[×·∙⋅]/g, '*')
      .replace(/÷/g, '/')
      .replace(/[−–]/g, '-')
      .replace(/°/g, ' deg ')
      .replace(/π/g, ' pi ')
      .replace(/τ/g, ' tau ')
      .replace(/θ/g, ' theta ')
      .replace(/√/g, ' sqrt ')
      .replace(/∛/g, ' cbrt ') // 1.75.0
      .replace(/∞/g, ' inf ')
      .replace(/∫/g, ' int ')
      .replace(/[′’]/g, "'")
      .replace(/…/g, '...')
      .replace(/≤/g, '<=')
      .replace(/≥/g, '>=')
      .replace(/≠/g, '!=')
      .replace(/∼/g, '~')
      .replace(/([0-9])\s*([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/g, (_, d, f) => `(${d}+${VULGAR[f]})`) // 1½ is one and a half
      .replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, (f) => `(${VULGAR[f]})`)
      .replace(/([⁻⁺]?)([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, sign, digits) => {
        const d = [...digits].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).join('');
        return sign || d.length > 1 ? `^(${sign === '⁻' ? '-' : ''}${d})` : `^${d}`; // x², 10⁻², 2¹⁰
      });
  }
  const VULGAR = { '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5', '⅙': '1/6', '⅚': '5/6', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' };

  // Split a run of letters into known names or single letters: "pix" → pi·x.
  function splitIdent(word, known) {
    if (known.has(word)) return [word];
    const us = word.indexOf('_');
    if (us >= 0) {
      // mx_1 (how the editor writes m x₁) is m·x_1: the subscript belongs to the last letter, unless the whole name is
      // defined (mass_1 from a table) or is one of ours (el_Fe, fm_…, log_2)
      const head = word.slice(0, us);
      if (head.length === 1 || known.has(head) || head === 'el' || head === 'fm') return [word];
      return [...splitIdent(head.slice(0, -1), known), head.slice(-1) + word.slice(us)];
    }
    const out = [];
    let i = 0;
    while (i < word.length) {
      let match = word[i];
      for (let j = word.length; j > i + 1; j--) {
        const part = word.slice(i, j);
        if (known.has(part)) {
          match = part;
          break;
        }
      }
      out.push(match);
      i += match.length;
    }
    return out;
  }

  function tokenize(src, known) {
    const s = normalize(src);
    const toks = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) {
        i++;
        continue;
      }
      const num = /^(\d+(?:\.(?!\.)\d*)?|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i)); // 1e3 = 2E3/1000, but 2e = 2·e; "1...5" is 1, then the dots
      if (num) {
        const prev = toks[toks.length - 1];
        if (prev && prev.t === 'num') {
          // "1 000" and "1.5.5" are mistakes, but sin^2 0.5 (an exponent, then the argument) is fine
          let k = toks.length - 2;
          if (toks[k] && toks[k].t === 'op' && toks[k].v === '-') k--;
          if (!(toks[k] && toks[k].t === 'op' && toks[k].v === '^')) {
            throw new MathError(num[0].startsWith('.') ? 'Two decimal points in one number' : `Two numbers in a row: write ${prev.v}${num[0]} or put an operator between them`);
          }
        }
        toks.push({ t: 'num', v: parseFloat(num[0]) });
        i += num[0].length;
        continue;
      }
      if (s.startsWith('atan2', i) && s[i + 5] === '(') {
        toks.push({ t: 'id', v: 'atan' }); // atan2(y, x) is atan with two arguments
        i += 5;
        continue;
      }
      if (/^of(?![A-Za-z0-9_])/.test(s.slice(i)) && toks.length && toks[toks.length - 1].t === 'op' && toks[toks.length - 1].v === '%') {
        toks.push({ t: 'op', v: '*' }); // 50% of 80
        i += 2;
        continue;
      }
      const lg = /^log(\d+)(?![\w.])/.exec(s.slice(i)); // log2(8), log10(x): the base is the number glued on, same as log_2
      if (lg) {
        toks.push({ t: 'id', v: `log_${lg[1]}` });
        i += lg[0].length;
        continue;
      }
      const id = /^[a-zA-Z]+(_[a-zA-Z0-9]+)?/.exec(s.slice(i));
      if (id) {
        for (const name of splitIdent(id[0], known)) toks.push({ t: 'id', v: ALIASES[name] || name, w: name });
        i += id[0].length;
        continue;
      }
      if (s.startsWith('...', i)) {
        toks.push({ t: 'op', v: '...' });
        i += 3;
        continue;
      }
      if (s.startsWith('..', i)) {
        toks.push({ t: 'op', v: '...' }); // [1..5] is [1...5] (1.75.0)
        i += 2;
        continue;
      }
      const cmp = /^(<=|>=|!=|<|>)/.exec(s.slice(i));
      if (cmp) {
        toks.push({ t: 'op', v: cmp[1] });
        i += cmp[1].length;
        continue;
      }
      if (s.startsWith('**', i)) {
        toks.push({ t: 'op', v: '^' });
        i += 2;
        continue;
      }
      if ("+-*/^!(),=|%'[]{}:".includes(c)) {
        toks.push({ t: 'op', v: c });
        i++;
        continue;
      }
      throw new MathError(`Unexpected “${c}”`);
    }
    return infixWords(toks);
  }

  // `7 mod 3` and `5 choose 2` as words between two operands become mod(7, 3) and nCr(5, 2). An operand is one number or name
  // (with an optional minus on the right), a bracketed group, or a call like sin(x). `mod(7, 3)` with a comma is left alone.
  function infixWords(toks) {
    const OPEN = { ')': '(', ']': '[' };
    const isWord = (tk) => tk && tk.t === 'id' && (tk.w === 'mod' || tk.w === 'choose');
    const groupStart = (end) => {
      let depth = 0;
      for (let k = end; k >= 0; k--) {
        const tk = toks[k];
        if (tk.t !== 'op') continue;
        if (OPEN[tk.v]) depth++;
        else if (tk.v === '(' || tk.v === '[') {
          depth--;
          if (depth === 0) return k > 0 && toks[k - 1].t === 'id' && tk.v === '(' && !isWord(toks[k - 1]) ? k - 1 : k;
        }
      }
      return -1;
    };
    const groupEnd = (start) => {
      let depth = 0;
      for (let k = start; k < toks.length; k++) {
        const tk = toks[k];
        if (tk.t !== 'op') continue;
        if (tk.v === '(' || tk.v === '[') depth++;
        else if (OPEN[tk.v]) {
          depth--;
          if (depth === 0) return k;
        }
      }
      return -1;
    };
    for (let guard = 0; guard < 50; guard++) {
      const k = toks.findIndex((tk, i) => isWord(tk) && i > 0 && i < toks.length - 1);
      if (k < 0) break;
      const prev = toks[k - 1];
      const leftOk = prev.t === 'num' || prev.t === 'id' || (prev.t === 'op' && (prev.v === ')' || prev.v === ']' || prev.v === '!'));
      let r = k + 1;
      if (toks[r].t === 'op' && toks[r].v === '-') r++;
      let rEnd = r;
      if (toks[r] && toks[r].t === 'id' && toks[r + 1] && toks[r + 1].t === 'op' && toks[r + 1].v === '(') rEnd = groupEnd(r + 1);
      else if (toks[r] && toks[r].t === 'op' && (toks[r].v === '(' || toks[r].v === '[')) rEnd = groupEnd(r);
      else if (!toks[r] || (toks[r].t !== 'num' && toks[r].t !== 'id')) rEnd = -1;
      let lStart = prev.t === 'op' && OPEN[prev.v] ? groupStart(k - 1) : k - 1;
      if (!leftOk || rEnd < 0 || lStart < 0) {
        toks[k] = { ...toks[k], w: 'x' }; // not infix: leave it to the parser (and don't look at it again)
        continue;
      }
      // -7 mod 3 means (-7) mod 3
      if (lStart === k - 1 && lStart >= 0 && toks[lStart].t === 'num' && toks[lStart - 1] && toks[lStart - 1].t === 'op' && toks[lStart - 1].v === '-' && (lStart === 1 || (toks[lStart - 2].t === 'op' && (toks[lStart - 2].v === '(' || toks[lStart - 2].v === ',')))) lStart--;
      // mod(7, 3, 2): a comma in the group on the right means this was a call
      let depth = 0;
      let comma = false;
      for (let q = r; q <= rEnd; q++) {
        const tk = toks[q];
        if (tk.t !== 'op') continue;
        if (tk.v === '(' || tk.v === '[') depth++;
        else if (OPEN[tk.v]) depth--;
        else if (tk.v === ',' && depth === 1 && toks[r].t === 'op') comma = true;
      }
      if (comma) {
        toks[k] = { ...toks[k], w: 'x' };
        continue;
      }
      const name = toks[k].v;
      const left = toks.slice(lStart, k);
      const right = toks.slice(k + 1, rEnd + 1);
      const call = [{ t: 'id', v: name, w: 'x' }, { t: 'op', v: '(' }, ...left, { t: 'op', v: ',' }, ...right, { t: 'op', v: ')' }];
      toks.splice(lStart, rEnd - lStart + 1, ...call);
    }
    return toks;
  }

  // ---------- parser ----------

  function parseTokens(toks) {
    let pos = 0;
    let absDepth = 0;
    const peek = () => toks[pos];
    const isOp = (v) => peek() && peek().t === 'op' && peek().v === v;
    const expectOp = (v) => {
      if (!isOp(v)) throw new MathError(peek() ? `Expected “${v}”` : `Missing “${v}”`);
      pos++;
    };
    const startsPrimary = () => {
      const tk = peek();
      if (!tk) return false;
      if (tk.t === 'id') return tk.v !== 'for'; // `for` ends the item in [n^2 for n = L]
      if (tk.t === 'num') return true;
      return tk.t === 'op' && (tk.v === '(' || tk.v === '[' || tk.v === '{' || (tk.v === '|' && absDepth === 0));
    };

    function expr() {
      let node = mul();
      while (isOp('+') || isOp('-')) {
        const op = toks[pos++].v;
        node = { t: 'bin', op, a: node, b: mul() };
      }
      return node;
    }

    function mul() {
      let node = unary();
      for (;;) {
        if (isOp('*') || isOp('/')) {
          const op = toks[pos++].v;
          node = { t: 'bin', op, a: node, b: unary() };
        } else if (startsPrimary()) {
          node = { t: 'bin', op: '*', a: node, b: power(), imp: true }; // implicit: 2x, 3(x+1), x sin x
        } else return node;
      }
    }

    function unary() {
      if (isOp('-')) {
        pos++;
        return { t: 'neg', a: unary() };
      }
      if (isOp('+')) {
        pos++;
        return unary();
      }
      return power();
    }

    function power() {
      const base = postfix();
      if (isOp('^')) {
        pos++;
        return { t: 'bin', op: '^', a: base, b: unary() };
      }
      return base;
    }

    function postfix() {
      let node = primary();
      for (;;) {
        // L[2], L[1...3], L[M]: pick from a list (a number before the bracket is a product, 2[1, 2] = [2, 4])
        if (isOp('[') && ['var', 'call', 'list', 'range', 'index'].includes(node.t)) {
          pos++;
          const at = bracketBody();
          expectOp(']');
          node = { t: 'index', a: node, b: at };
        } else if (isOp('!')) {
          pos++;
          node = { t: 'fact', a: node };
        } else if (isOp('%')) {
          pos++;
          node = { t: 'bin', op: '/', a: node, b: { t: 'num', v: 100 } };
        } else return node;
      }
    }

    function primary() {
      const tk = peek();
      if (!tk) throw new MathError('Incomplete expression');
      if (tk.t === 'num') {
        pos++;
        return { t: 'num', v: tk.v };
      }
      if (tk.t === 'id') {
        pos++;
        // d/dx operand: a derivative.
        const at = (i) => toks[pos + i];
        // The derivative takes the whole product that follows: d/dx 5x is 5, d/dx x^2 sin x is a product rule; and a
        // quotient (1.68.0): d/dx 1/x is −1/x², not (d/dx 1)/x = 0
        const derivBody = () => {
          let body = power();
          for (;;) {
            if (startsPrimary()) body = { t: 'bin', op: '*', a: body, b: power(), imp: true };
            else if (isOp('/') && !(at(0) && at(1) && at(1).t === 'id' && at(1).v === 'd' && at(2) && at(2).t === 'op' && at(2).v === '/')) {
              pos++;
              body = { t: 'bin', op: '/', a: body, b: power() };
            } else break;
          }
          return body;
        };
        if (tk.v === 'd' && isOp('/') && at(1) && at(1).t === 'id' && at(1).v === 'd' && at(2) && at(2).t === 'id' && /^[a-zA-Z]$/.test(at(2).v)) {
          const save = pos;
          pos += 3;
          if (startsPrimary()) return { t: 'deriv', body: derivBody(), v: toks[save + 2].v };
          pos = save;
        }
        // d^2/dx^2 x^3: the second derivative, written as in a textbook; d^3/dt^3 and so on up to 9 (1.79.0). It is d/dx taken
        // that many times; the outer one keeps the order, so the editor shows it as it was typed
        const orderAt = (k) => at(k) && at(k).t === 'num' && Number.isInteger(at(k).v) && at(k).v >= 1 && at(k).v <= 9;
        if (tk.v === 'd' && isOp('^') && orderAt(1) && at(2) && at(2).t === 'op' && at(2).v === '/' && at(3) && at(3).t === 'id' && at(3).v === 'd' &&
            at(4) && at(4).t === 'id' && /^[a-zA-Z]$/.test(at(4).v) && at(5) && at(5).t === 'op' && at(5).v === '^' && orderAt(6) && at(6).v === at(1).v) {
          const save = pos;
          const n = at(1).v;
          const v = at(4).v;
          pos += 7;
          if (startsPrimary()) {
            let node = { t: 'deriv', body: derivBody(), v };
            for (let k = 1; k < n; k++) node = { t: 'deriv', body: node, v };
            if (n > 1) node.order = n;
            return node;
          }
          pos = save;
        }
        if (tk.v === 'd' && isOp('^') && orderAt(1) && at(2) && at(2).t === 'op' && at(2).v === '/' && at(3) && at(3).t === 'id' && at(3).v === 'd' &&
            at(4) && at(4).t === 'id' && /^[a-zA-Z]$/.test(at(4).v) && at(5) && at(5).t === 'op' && at(5).v === '^' && orderAt(6)) {
          throw new MathError(`Write the same power on d and d${at(4).v}: d^${at(1).v}/d${at(4).v}^${at(1).v}`);
        }
        // log_2(8), log_b(x): a logarithm to that base
        const lg = /^log_([A-Za-z0-9]+)$/.exec(tk.v);
        if (lg) {
          if (!/^\d+$/.test(lg[1]) && lg[1].length > 1) throw new MathError(`“${lg[1]}” can’t be a logarithm base; use a number or one letter, or log(x, base)`);
          const base = /^\d/.test(lg[1]) ? { t: 'num', v: Number(lg[1]) } : { t: 'var', n: lg[1] };
          return { t: 'call', n: 'log', args: [functionArgument(tk.v), base] };
        }
        // sin^2(x), sin^2 x, cos^-1(x): a power on the function's name (an exponent of -1 on sin, cos, tan is the inverse)
        if (BUILTINS[tk.v] && !tk.v.startsWith('el_') && BUILTINS[tk.v][0] === 1 && isOp('^')) {
          pos++;
          const ex = unary();
          const inverse = ex.t === 'neg' && isNum(ex.a, 1) ? INVERSES[tk.v] : null;
          if (ex.t === 'neg' && isNum(ex.a, 1) && !inverse) throw new MathError(`There is no ${tk.v}⁻¹; write 1/${tk.v}(x) for the reciprocal`);
          const call = { t: 'call', n: inverse || tk.v, args: [functionArgument(tk.v)] };
          return inverse ? call : { t: 'bin', op: '^', a: call, b: ex };
        }
        if (tk.v === 'solve') throw new MathError('solve(…) goes on a row of its own, like solve(2x + y = 5, x − y = 1)');
        // f'(x), f''(x): the derivative of f.
        let order = 0;
        while (isOp("'")) {
          pos++;
          order++;
        }
        if (order) {
          if (!isOp('(')) throw new MathError(`Write ${tk.v}${"′".repeat(order)}(x) with an argument`);
          pos++;
          const args = list();
          expectOp(')');
          return { t: 'prime', n: tk.v, order, args };
        }
        if (isOp('(')) {
          pos++;
          const args = isOp(')') ? [] : list();
          expectOp(')');
          if (tk.v === 'int') {
            const named = args.length === 4 && args[1].t === 'var';
            if (args.length !== 3 && !named) throw new MathError('int needs (expression, from, to) or (expression, variable, from, to)');
            return named ? { t: 'int', body: args[0], v: args[1].n, lo: args[2], hi: args[3] } : { t: 'int', body: args[0], v: 'x', lo: args[1], hi: args[2] };
          }
          if (tk.v === 'lim') {
            // lim(f, a) in x; lim(f, v, a); lim(f, v, a, side) with side 1 from above, −1 from below. The node keeps the
            // point in lo and the side in hi, so the code that walks lo/hi (subst, expand, resolve) covers it.
            const named = args.length >= 3 && args.length <= 4 && args[1].t === 'var';
            if (args.length !== 2 && !named) throw new MathError('lim needs (expression, variable, value), like lim(sin(x)/x, x, 0); add 1 or −1 for one side');
            return named ? { t: 'lim', body: args[0], v: args[1].n, lo: args[2], hi: args[3] || null } : { t: 'lim', body: args[0], v: 'x', lo: args[1], hi: null };
          }
          if (tk.v === 'taylor') {
            // taylor(f, n) in x at 0; taylor(f, a, n) in x; taylor(f, v, a, n). Point in lo, degree in hi, like lim. The
            // body's variable is the polynomial's own, so it is not bound (unlike lim's and int's).
            if (args.length < 2 || args.length > 4 || (args.length === 4 && args[1].t !== 'var')) throw new MathError('taylor needs (expression, variable, point, degree), like taylor(sin(x), x, 0, 5)');
            const [body, v, at, n] = args.length === 4 ? [args[0], args[1].n, args[2], args[3]] : args.length === 3 ? [args[0], 'x', args[1], args[2]] : [args[0], 'x', { t: 'num', v: 0 }, args[1]];
            return { t: 'taylor', body, v, lo: at, hi: n };
          }
          if (RSUM_WORDS[tk.v]) {
            // leftsum(f, a, b, n) in x; leftsum(f, v, a, b, n) (1.82.0). The count is in c, which the generic walkers visit
            // with the outer names (only the body binds v).
            const named = args.length === 5 && args[1].t === 'var';
            if (args.length !== 4 && !named) throw new MathError(`${tk.v} needs (expression, from, to, how many parts), like ${tk.v}(x^2, 0, 2, 4)`);
            const [body, v, lo, hi, c] = named ? [args[0], args[1].n, args[2], args[3], args[4]] : [args[0], 'x', args[1], args[2], args[3]];
            return { t: 'rsum', kind: RSUM_WORDS[tk.v], body, v, lo, hi, c, named };
          }
          if (tk.v === 'seq') {
            // seq(n^2, n, 1, 5[, step]) (1.75.0, the TI-84's): the list [n^2 for n = [1...5]], or [1, 1 + step ... 5]
            if (args.length < 4 || args.length > 5 || args[1].t !== 'var') throw new MathError('seq needs (expression, variable, from, to), like seq(n^2, n, 1, 5); a 5th number is the step');
            const second = args[4] ? { t: 'bin', op: '+', a: args[2], b: args[4] } : null;
            return { t: 'comp', body: args[0], v: args[1].n, a: { t: 'range', a: args[2], b: args[3], c: second } };
          }
          if (SUM_WORDS[tk.v] && args.length === 1) return { t: 'call', n: tk.v === 'sum' ? 'total' : 'product', args };
          if (SUM_WORDS[tk.v]) {
            if (args.length !== 4 || args[1].t !== 'var') throw new MathError(`${tk.v} needs (expression, variable, from, to), like ${tk.v}(n^2, n, 1, 10)`);
            return { t: 'sum', op: SUM_WORDS[tk.v], body: args[0], v: args[1].n, lo: args[2], hi: args[3] };
          }
          if (tk.v === 'diff') {
            if (args.length < 1 || args.length > 2 || (args[1] && args[1].t !== 'var')) throw new MathError('diff needs (expression) or (expression, variable)');
            return { t: 'deriv', body: args[0], v: args[1] ? args[1].n : 'x' };
          }
          return { t: 'call', n: tk.v, args };
        }
        if (RSUM_WORDS[tk.v]) throw new MathError(`${tk.v} needs (expression, from, to, how many parts), like ${tk.v}(x^2, 0, 2, 4)`);
        if (SPECIAL.has(tk.v)) throw new MathError(tk.v === 'int' ? 'int needs (expression, from, to)' : tk.v === 'lim' ? 'lim needs (expression, variable, value), like lim(sin(x)/x, x, 0)' : tk.v === 'taylor' ? 'taylor needs (expression, variable, point, degree), like taylor(sin(x), x, 0, 5)' : SUM_WORDS[tk.v] ? `${tk.v} needs (expression, variable, from, to), like ${tk.v}(n^2, n, 1, 10)` : 'diff needs (expression)');
        // "sin x", "sqrt 2": builtin applied to the next factor.
        if (BUILTINS[tk.v] && startsPrimary()) return { t: 'call', n: tk.v, args: [functionArgument(tk.v)] };
        return { t: 'var', n: tk.v };
      }
      if (tk.v === '[') {
        pos++;
        const body = bracketBody(true);
        expectOp(']');
        return body;
      }
      if (tk.v === '(') {
        pos++;
        const items = list();
        expectOp(')');
        if (items.length === 1) return items[0];
        if (items.length === 2) return { t: 'tuple', items };
        throw new MathError('Points need exactly two coordinates');
      }
      if (tk.v === '{') {
        // {x < 0: -x, x}: the value of the first part whose condition holds, else the last part (if it has no condition), else
        // undefined. A condition can chain two comparisons (0 <= x < 1); one with no ": value" is 1 where it holds. (1.51.0)
        pos++;
        const items = [];
        const arms = [];
        let dflt = false;
        if (isOp('}')) throw new MathError('Nothing inside { }');
        for (;;) {
          const first = expr();
          const ops = [];
          const terms = [first];
          while (['<', '>', '<=', '>=', '!=', '='].some(isOp)) {
            ops.push(toks[pos++].v);
            terms.push(expr());
          }
          if (ops.length > 2) throw new MathError('A condition can chain at most two comparisons, like 0 < x < 2');
          if (ops.length) {
            let value = { t: 'num', v: 1, implied: true }; // shown as {x > 0}, not {x > 0: 1}
            if (isOp(':')) {
              pos++;
              value = expr();
            }
            items.push(...terms, value);
            arms.push(ops);
          } else {
            if (isOp(':')) throw new MathError('Before “:” put a condition, like {x < 0: -x, x}');
            if (!isOp('}')) throw new MathError('Only the last part of { } can be without a condition, like {x < 0: -x, x}');
            items.push(first);
            dflt = true;
          }
          if (isOp(',')) {
            pos++;
            continue;
          }
          if (!isOp('}')) throw new MathError(peek() ? `Unexpected “${peek().v}” in { }` : 'Missing “}”');
          pos++;
          break;
        }
        if (!arms.length) throw new MathError('{ } needs a condition, like {x < 0: -x, x}');
        return { t: 'pw', items, arms, dflt };
      }
      if (tk.v === '|') {
        pos++;
        absDepth++;
        const inner = expr();
        absDepth--;
        expectOp('|');
        return { t: 'call', n: 'abs', args: [inner] };
      }
      throw new MathError(`Unexpected “${tk.v}”`);
    }

    // What sits between [ and ]: a list [1, 2, 3], a range [1...5] or [2, 4...20] (the step is the gap between the first two),
    // or, for L[...], a single expression. Returns { list: [...] } | { range } | { one }.
    function bracketBody(literal) {
      if (literal && isOp(']')) return { t: 'list', items: [] };
      const first = expr();
      if (literal && peek() && peek().t === 'id' && peek().v === 'for') {
        // [body for n = list]: one item per item of the list
        pos++;
        const v = peek();
        if (!v || v.t !== 'id' || !/^[a-zA-Z](_[a-zA-Z0-9]+)?$/.test(v.v)) throw new MathError('After “for” put a variable, like [n^2 for n = [1...5]]');
        pos++;
        expectOp('=');
        return { t: 'comp', body: first, v: v.v, a: expr() };
      }
      if (isOp('...')) {
        pos++;
        return { t: 'range', a: first, b: expr(), c: null };
      }
      if (!literal && ['<', '>', '<=', '>=', '!='].some(isOp)) {
        // L[L > 2]: the items where the test holds
        const op = toks[pos++].v;
        return { t: 'filter', a: first, op, b: expr() };
      }
      if (!isOp(',')) return literal ? { t: 'list', items: [first] } : first;
      pos++;
      const second = expr();
      if (isOp('...')) {
        pos++;
        return { t: 'range', a: first, b: expr(), c: second };
      }
      const items = [first, second];
      while (isOp(',')) {
        pos++;
        items.push(expr());
      }
      if (!literal) throw new MathError('Use one number or a range inside L[ ]');
      return { t: 'list', items };
    }

    // What a function like sin or log_2 is applied to: (x) or the next factor (sin x)
    function functionArgument(name) {
      if (isOp('(')) {
        pos++;
        const args = list();
        expectOp(')');
        if (args.length !== 1) throw new MathError(`${name} takes one argument here`);
        return args[0];
      }
      if (startsPrimary()) {
        const degree = (node) => {
          // sin 30°: the degree sign belongs to the argument, sin(30°), not to (sin 30)·°
          const tk = peek();
          if (!tk || tk.t !== 'id' || tk.v !== 'deg') return node;
          pos++;
          return { t: 'bin', op: '*', a: node, b: { t: 'var', n: 'deg' } };
        };
        let arg = degree(power());
        // sin 2x, sin 2πx, ln 3x, cos ωt: the argument runs on over the plain product that follows (numbers and names), as in
        // textbooks. It stops at an operator, a bracket or another function, so sin x cos x is sin(x)·cos(x). Only for trig,
        // log and exp: √2 x is √2·x.
        if (RUN_ON.has(name) || /^log_/.test(name)) {
          for (;;) {
            const tk = peek();
            const next = toks[pos + 1];
            const plainName = tk && tk.t === 'id' && !BUILTINS[tk.v] && !SPECIAL.has(tk.v) && !WORDS.includes(tk.v) && !(next && next.t === 'op' && next.v === '(');
            if (!(tk && (tk.t === 'num' || plainName))) break;
            arg = { t: 'bin', op: '*', a: arg, b: degree(power()), imp: true };
          }
        }
        return arg;
      }
      throw new MathError(`${name} needs something to work on, like ${name}(x)`);
    }

    function list() {
      const items = [expr()];
      while (isOp(',')) {
        pos++;
        items.push(expr());
      }
      return items;
    }

    const node = expr();
    if (pos < toks.length) throw new MathError(`Unexpected “${toks[pos].v}”`);
    return node;
  }

  // ---------- rows ----------

  const LHS_RE = /^\s*([a-zA-Z]+(?:_[a-zA-Z0-9]+)?)\s*(?:\(\s*([a-zA-Z](?:\s*,\s*[a-zA-Z])*)\s*\))?\s*=(?!=)/;
  // dy/dx = f(x, y) or y′ = f(x, y): a slope field (1.80.0). (dy)/(dx) is how the editor's \frac{dy}{dx} read before 1.80.0.
  const FIELD_RE = /^\s*(?:dy\s*\/\s*dx|\(\s*dy\s*\)\s*\/\s*\(\s*dx\s*\)|y\s*['′])\s*=(?!=)/;
  // y″ = f(x, y, y′), a second-order equation (1.85.0): y'' (two primes), y″, or d^2y/dx^2 (the editor's
  // \frac{d^{2}y}{dx^{2}} comes back as d^2y/(dx^2))
  const FIELD2_RE = /^\s*(?:y\s*(?:['′]\s*['′]|″)|\(?\s*d\s*\^\s*\(?\s*2\s*\)?\s*y\s*\)?\s*\/\s*\(?\s*dx\s*\^\s*\(?\s*2\s*\)?\s*\)?)\s*=(?!=)/;
  const YP = 'y_prime'; // y′ in the right side of y″ = …, a variable there like x and y
  // The right side of y″ = … with y′ (y', y′, dy/dx) as YP; a y″ there is a mistake
  function primeSide(text) {
    if (/y\s*(?:['′]\s*['′]|″)|d\s*\^\s*\(?\s*2/.test(text)) throw new MathError('The right side of y″ = … can use x, y and y′, not y″');
    return text.replace(/\(\s*dy\s*\)\s*\/\s*\(\s*dx\s*\)|dy\s*\/\s*dx(?![A-Za-z0-9_])/g, ` ${YP} `).replace(/y\s*['′]/g, ` ${YP} `);
  }
  // y'(a) = c, the starting slope of a solution of y″ = … (1.85.0): ivpRow's { at, value } or null
  const ivp1Row = (src, known) => (/^\s*y\s*['′]\s*\(/.test(src) ? ivpRow(src.replace(/^\s*y\s*['′]/, 'y'), known) : null);

  // y(a) = b, the starting point of a solution of the slope field above (1.80.0): { at, value } as text, or null
  function ivpParts(src) {
    const m = /^\s*y\s*\(/.exec(src);
    if (!m) return null;
    let depth = 1;
    let k = m[0].length;
    for (; k < src.length && depth; k++) {
      if (src[k] === '(') depth++;
      else if (src[k] === ')') depth--;
    }
    if (depth) return null;
    const eq = /^\s*=(?!=)/.exec(src.slice(k));
    if (!eq || !src.slice(k + eq[0].length).trim()) return null;
    return { at: src.slice(m[0].length, k - 1), value: src.slice(k + eq[0].length) };
  }

  // "int_0^1 x^2 dx" or "∫_a^(b+1) f(t) dt" → int((x^2), x, 0, 1).
  const INT_OP = /^\s*(?:∫|int(?:egral)?)\s*_\s*(\([^)]*\)|[-\w.∞]+)\s*\^\s*(\([^)]*\)|[-\w.∞]+)\s+(.+?)\s*d([a-zA-Z])\s*$/;
  // Everything done to a row's text before it is tokenized.
  // log_(x+1)(8), log_{x+1}(8) (the editor's \log_{x+1}): a base that is more than one name or number → log(8, x+1).
  // The argument is a bracketed group or one name/number (log_(a+1)16). Runs on the whole row, before { } restrictions are split off.
  function rewriteLogBase(src) {
    if (!/log_([({]|\d*\.\d)/.test(src)) return src;
    const close = (i) => {
      let depth = 0;
      for (let k = i; k < src.length; k++) {
        if ('([{'.includes(src[k])) depth++;
        else if (')]}'.includes(src[k]) && --depth === 0) return k;
      }
      return -1;
    };
    // log_2.5(8): a decimal base (not log_2 times .5)
    const re = /(^|[^A-Za-z0-9_])log_(?:([({])|(\d*\.\d+))/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(src))) {
      const open = m.index + m[0].length - 1;
      const end = m[2] ? close(open) : open;
      if (end < 0) continue;
      const base = m[2] ? src.slice(open + 1, end) : m[3];
      let j = end + 1;
      while (src[j] === ' ') j++;
      let arg;
      let after;
      if (src[j] === '(') {
        const e2 = close(j);
        if (e2 < 0) continue;
        arg = src.slice(j + 1, e2);
        after = e2 + 1;
      } else {
        const t = /^[A-Za-z0-9_.]+/.exec(src.slice(j));
        if (!t) continue;
        arg = t[0];
        after = j + t[0].length;
      }
      out += `${src.slice(last, m.index + m[1].length)}log(${arg}, ${base})`;
      last = after;
      re.lastIndex = after;
    }
    return out + src.slice(last);
  }

  const rewrite = (src) => rewriteIntegral(rewriteElements(rewriteLogBase(src)));

  function rewriteIntegral(src) {
    const m = INT_OP.exec(src);
    return m ? `int((${m[3]}), ${m[4]}, ${m[1]}, ${m[2]})` : src;
  }

  // A row with exactly one relation (=, <, >, <=, >=) outside brackets: { lhs, op, rhs }. null if it has none.
  function splitRelation(src) {
    const s = src.replace(/≤/g, '<=').replace(/≥/g, '>=');
    let depth = 0;
    const found = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') depth--;
      else if (depth === 0 && (c === '<' || c === '>' || c === '=')) {
        const two = (c === '<' || c === '>') && s[i + 1] === '=';
        found.push({ at: i, op: two ? c + '=' : c });
        if (two) i++;
      }
    }
    if (!found.length) return null;
    if (found.length > 1) throw new MathError('Only one of =, <, >, <=, >= is allowed in a row');
    const { at, op } = found[0];
    return { lhs: s.slice(0, at), op, rhs: s.slice(at + op.length) };
  }

  // "data ~ model": a regression row. Returns { lhs, rhs } split at the one ~ outside brackets, or null.
  function splitTilde(src) {
    const s = src.replace(/∼/g, '~');
    let depth = 0;
    let at = -1;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') depth--;
      else if (c === '~' && depth === 0) {
        if (at >= 0) throw new MathError('Only one “~” allowed in a row');
        at = i;
      }
    }
    if (at < 0) return null;
    const lhs = s.slice(0, at);
    const rhs = s.slice(at + 1);
    if (!lhs.trim() || !rhs.trim()) throw new MathError(`Nothing ${lhs.trim() ? 'after' : 'before'} “~”: write data ~ model, like y_1 ~ m x_1 + b`);
    if (hasEqualsOutsideBrackets(lhs) || hasEqualsOutsideBrackets(rhs)) throw new MathError('A regression row has no “=”: write y_1 ~ m x_1 + b');
    return { lhs, rhs };
  }

  // solve(eq, eq, …) (1.69.0): a system of equations, a row of its own. Splits the arguments at top-level commas; each must
  // be an equation (one =). Returns the parts as text and as F = lhs − rhs; the unknowns are found in evaluateRows.
  const SYSTEM_MAX = 6;
  function systemParts(src) {
    const open = src.indexOf('(');
    const parts = [];
    let depth = 0;
    let from = open + 1;
    let end = -1;
    for (let i = open; i < src.length && end < 0; i++) {
      const c = src[i];
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') {
        if (--depth === 0) end = i;
      } else if (c === ',' && depth === 1) {
        parts.push(src.slice(from, i));
        from = i + 1;
      }
    }
    if (end < 0) throw new MathError('Expected “)”');
    if (src.slice(end + 1).trim()) throw new MathError('Nothing can come after solve(…)');
    parts.push(src.slice(from, end));
    return parts;
  }
  function systemRow(src, known) {
    const parts = systemParts(src);
    if (parts.length > SYSTEM_MAX) throw new MathError(`solve takes at most ${SYSTEM_MAX} equations`);
    const eqs = parts.map((part) => {
      const rel = part.trim() ? splitRelation(part) : null;
      if (!rel || rel.op !== '=') throw new MathError('solve takes equations, like solve(2x + y = 5, x − y = 1)');
      if (!rel.lhs.trim() || !rel.rhs.trim()) throw new MathError(`Nothing ${rel.lhs.trim() ? 'after' : 'before'} “=”`);
      const side = (t) => parseTokens(tokenize(rewrite(t), known));
      return { t: 'bin', op: '-', a: side(rel.lhs), b: side(rel.rhs) };
    });
    return { kind: 'system', eqs };
  }

  // lhs op rhs as one function F(x, y) = lhs - rhs: the curve is F = 0, a region is where F op 0.
  function relationRow({ lhs, op, rhs }, known) {
    if (!lhs.trim() || !rhs.trim()) throw new MathError(`Nothing ${lhs.trim() ? 'after' : 'before'} “${op}”`);
    const side = (text) => parseTokens(tokenize(rewrite(text), known));
    return { kind: 'implicit', ast: { t: 'bin', op: '-', a: side(lhs), b: side(rhs) }, rel: op };
  }

  // A restriction after an expression: y = x^2 {0 < x < 2}, f(x) = 1/x {x > 0, x != 3}. Returns null when the row has no braces,
  // else { main, conds: [{ terms: [t0, t1(, t2)], ops: [op1(, op2)] }] } (a chain 0 < x < 2 has two terms' worth of operators).
  function splitRestriction(text) {
    const s = text.trim().replace(/≤/g, '<=').replace(/≥/g, '>=');
    if (!/[{}]/.test(s)) return null;
    // Top-level { } groups. One with a ":" in it is a piecewise expression, {x < 0: -x, x} (1.51.0): it stays in the expression.
    // The restriction is the last group, at the very end, without one.
    const groups = [];
    let level = 0;
    let from = -1;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '{' && level++ === 0) from = i;
      else if (s[i] === '}' && --level === 0) groups.push([from, i]);
      if (level < 0) throw new MathError('A “}” without its “{”');
    }
    if (level > 0) throw new MathError('A { } restriction goes at the end of the row, and needs its closing }');
    // a group at the end with no ":" after a value (y = x {x > 0}, or nothing before it) is the restriction; after an operator
    // (y = {x > 0}, y = 2 + {x > 0}) it is a value: 1 where the condition holds
    const last = groups[groups.length - 1];
    const before = s.slice(0, last[0]).trimEnd();
    if (last[1] !== s.length - 1 || hasTopColon(s.slice(last[0] + 1, -1)) || (before && /[=+\-*/^(\[,:<>·×÷−≤≥≠]$/.test(before))) return null;
    const open = last[0];
    const inner = s.slice(open + 1, -1);
    const main = s.slice(0, open).trim();
    if (/[{}]/.test(inner)) throw new MathError('Only one { } restriction per row');
    if (!main) throw new MathError('Nothing before “{”');
    if (!inner.trim()) throw new MathError('Nothing inside { }');
    const conds = [];
    let depth = 0;
    let start = 0;
    const pieces = [];
    for (let i = 0; i <= inner.length; i++) {
      const c = inner[i];
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (i === inner.length || (c === ',' && depth === 0)) {
        pieces.push(inner.slice(start, i));
        start = i + 1;
      }
    }
    for (const piece of pieces) {
      const terms = [];
      const ops = [];
      let d = 0;
      let from = 0;
      for (let i = 0; i < piece.length; i++) {
        const c = piece[i];
        if (c === '(' || c === '[') d++;
        else if (c === ')' || c === ']') d--;
        else if (d === 0 && (c === '<' || c === '>' || c === '=' || (c === '!' && piece[i + 1] === '='))) {
          const two = piece[i + 1] === '=' && c !== '=';
          terms.push(piece.slice(from, i));
          ops.push(two ? c + '=' : c);
          i += two ? 1 : 0;
          from = i + 1;
        }
      }
      terms.push(piece.slice(from));
      if (!ops.length) throw new MathError('Each condition needs <, >, ≤, ≥, = or !=, like 0 < x < 2');
      if (ops.length > 2) throw new MathError('A condition can chain at most two comparisons, like 0 < x < 2');
      if (terms.some((t) => !t.trim())) throw new MathError('A condition is missing a number or expression');
      conds.push({ terms, ops });
    }
    return { main, conds };
  }

  const COND_OPS = new Set(['<', '>', '<=', '>=', '=', '!=']);

  // A ":" outside any brackets: what makes { } a piecewise expression rather than a restriction.
  function hasTopColon(s) {
    let depth = 0;
    for (const c of s) {
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth--;
      else if (c === ':' && depth === 0) return true;
    }
    return false;
  }

  // One comparison of a { } condition: = and the non-strict ones allow for rounding.
  function compare(op, l, r) {
    const close = Math.abs(l - r) <= 1e-9 * (1 + Math.abs(l) + Math.abs(r));
    return op === '<' ? l < r : op === '>' ? l > r : op === '<=' ? l < r || close : op === '>=' ? l > r || close : op === '=' ? close : l - r === l - r && !close;
  }

  // The parts of a piecewise node: [{ terms, ops, value }] and the default (null when there is none). (1.51.0)
  function pieces(node) {
    const arms = [];
    let k = 0;
    for (const ops of node.arms) {
      arms.push({ terms: node.items.slice(k, k + ops.length + 1), ops, value: node.items[k + ops.length + 1] });
      k += ops.length + 2;
    }
    return { arms, other: node.dflt ? node.items[k] : null };
  }

  // An "=" that isn't inside [ ] (there, `[n for n = L]` uses one) or { } (a piecewise condition, {x = 0: 1, 0}).
  function hasEqualsOutsideBrackets(s) {
    let depth = 0;
    for (const c of s) {
      if (c === '[' || c === '{') depth++;
      else if (c === ']' || c === '}') depth--;
      else if (c === '=' && depth <= 0) return true;
    }
    return false;
  }

  // Parse one row into { kind, name, params, ast }.
  // y(0) = 1, y(a) = b with a defined in another row, y(π) = 2: a starting point (1.80.0). y(t) = t^2 still defines a
  // function y of t (t defined nowhere), and y(x) = x^2 is still a function of x; a side that uses x or y isn't one.
  function ivpRow(src, known) {
    const iv = ivpParts(src);
    if (!iv) return null;
    const lone = /^\s*([a-zA-Z](?:\s*,\s*[a-zA-Z])*)\s*$/.exec(iv.at);
    if (lone && lone[1].split(',').some((q) => !known.has(q.trim()) || q.trim() === 'x' || q.trim() === 'y')) return null;
    const side = (t) => parseTokens(tokenize(rewrite(t), known));
    let at;
    let value;
    try {
      at = side(iv.at);
      value = side(iv.value);
    } catch (_) {
      return null;
    }
    if ([at, value].some((n) => usesName(n, 'x') || usesName(n, 'y'))) return null;
    return { kind: 'ivp', at, value };
  }

  function parseRow(text, known) {
    text = rewriteLogBase(text);
    const rs = splitRestriction(text);
    if (rs) {
      const row = parseRow(rs.main, known);
      const inner = new Set(known);
      if (row.params) row.params.forEach((p) => inner.add(p));
      const term = (t) => parseTokens(tokenize(rewrite(t), inner));
      row.restrict = rs.conds.flatMap(({ terms, ops }) => ops.map((op, i) => ({ op, a: term(terms[i]), b: term(terms[i + 1]) })));
      return row;
    }
    const src = text.trim();
    if (!src) return { kind: 'empty' };
    if (/^solve\s*\(/.test(src)) return systemRow(src, known);
    const tilde = splitTilde(src);
    if (tilde) {
      const side = (t) => parseTokens(tokenize(rewrite(t), known));
      return { kind: 'regression', lhs: side(tilde.lhs), rhs: side(tilde.rhs) };
    }
    const rel = splitRelation(src);
    if (rel && rel.op !== '=') return relationRow(rel, known);
    const fm2 = FIELD2_RE.exec(src);
    if (fm2) {
      const rhs = src.slice(fm2[0].length);
      if (!rhs.trim()) throw new MathError('Nothing after “=”');
      if (hasEqualsOutsideBrackets(rhs)) throw new MathError('Only one “=” allowed');
      return { kind: 'field2', ast: parseTokens(tokenize(rewrite(primeSide(rhs)), new Set([...known, YP]))) };
    }
    const iv1 = ivp1Row(src, known);
    if (iv1) return { ...iv1, kind: 'ivp1' };
    const fm = FIELD_RE.exec(src);
    if (fm) {
      const rhs = rewrite(src.slice(fm[0].length));
      if (!rhs.trim()) throw new MathError('Nothing after “=”');
      if (hasEqualsOutsideBrackets(rhs)) throw new MathError('Only one “=” allowed');
      return { kind: 'field', ast: parseTokens(tokenize(rhs, known)) };
    }
    const ivp = ivpRow(src, known);
    if (ivp) return ivp;
    const m = LHS_RE.exec(src);
    if (m) {
      const name = m[1];
      const params = m[2] ? m[2].split(',').map((p) => p.trim()) : null;
      // sin(x) = cos(y) is an equation, not an attempt to define a function called sin
      if (params && RESERVED.has(name) && rel) return relationRow(rel, known);
      const rhs = rewrite(src.slice(m[0].length));
      if (!rhs.trim()) throw new MathError('Nothing after “=”');
      if (hasEqualsOutsideBrackets(rhs)) throw new MathError('Only one “=” allowed');
      const inner = new Set(known);
      if (params) params.forEach((p) => inner.add(p));
      const ast = parseTokens(tokenize(rhs, inner));
      if (name === 'y' && !params) return { kind: 'graph', ast };
      if (name === 'r' && !params && usesName(ast, THETA)) return { kind: 'polar', ast };
      // x = 3 is a vertical line, but x = y^2 is a curve (an equation in x and y)
      if (name === 'x' && !params) return usesName(ast, 'y') ? { kind: 'implicit', ast: { t: 'bin', op: '-', a: { t: 'var', n: 'x' }, b: ast }, rel: '=' } : { kind: 'vline', ast };
      if (RESERVED.has(name)) throw new MathError(`“${name}” is a built-in name`);
      if (params) {
        if (new Set(params).size !== params.length) throw new MathError('Repeated parameter');
        return { kind: 'func', name, params, ast };
      }
      return { kind: 'var', name, ast };
    }
    if (rel) return relationRow(rel, known); // x^2 + y^2 = 1
    return { kind: 'expr', ast: parseTokens(tokenize(rewrite(src), known)) };
  }

  // Visit every node; `bound` holds the names an enclosing integral binds (they aren't free).
  // d^2/dx^2 f (1.79.0): how many d/dx in a row the outer one was typed as, checked against the nodes under it, and what
  // they act on
  function derivOrder(n) {
    let k = 1;
    for (let b = n.body; k < (n.order || 1) && b.t === 'deriv' && b.v === n.v && !b.order; b = b.body) k++;
    return k;
  }
  function derivInner(n, k) {
    let b = n;
    for (let j = 0; j < k; j++) b = b.body;
    return b;
  }

  function walk(node, fn, bound = new Set()) {
    fn(node, bound);
    if (node.a) walk(node.a, fn, bound);
    if (node.b) walk(node.b, fn, bound);
    if (node.c) walk(node.c, fn, bound);
    if (node.args) node.args.forEach((n) => walk(n, fn, bound));
    if (node.items) node.items.forEach((n) => walk(n, fn, bound));
    if (node.t === 'deriv') walk(node.body, fn, bound);
    if (node.t === 'comp') walk(node.body, fn, new Set([...bound, node.v]));
    if (node.t === 'taylor') {
      walk(node.lo, fn, bound);
      walk(node.hi, fn, bound);
      walk(node.body, fn, bound);
    }
    if (node.t === 'int' || node.t === 'sum' || node.t === 'lim' || node.t === 'rsum') {
      walk(node.lo, fn, bound);
      if (node.hi) walk(node.hi, fn, bound); // a limit's side is optional
      walk(node.body, fn, new Set([...bound, node.v]));
    }
  }

  function usesName(ast, name) {
    let found = false;
    walk(ast, (n, bound) => {
      if (n.t === 'var' && n.n === name && !bound.has(name)) found = true;
    });
    return found;
  }
  const usesX = (ast) => usesName(ast, 'x');

  const hasVar = (ast, v) => {
    let found = false;
    walk(ast, (n, bound) => {
      if (n.t === 'var' && n.n === v && !bound.has(v)) found = true;
    });
    return found;
  };

  // ---------- symbolic derivatives ----------

  const N = (v) => ({ t: 'num', v });
  const V = (n) => ({ t: 'var', n });
  const isNum = (n, v) => n.t === 'num' && (v === undefined || n.v === v);

  // Build with light simplification so results read like a person wrote them.
  const add = (a, b) => (isNum(a, 0) ? b : isNum(b, 0) ? a : isNum(a) && isNum(b) ? N(a.v + b.v) : { t: 'bin', op: '+', a, b });
  const sub = (a, b) => (isNum(b, 0) ? a : isNum(a, 0) ? neg(b) : isNum(a) && isNum(b) ? N(a.v - b.v) : { t: 'bin', op: '-', a, b });
  const neg = (a) => (isNum(a) ? N(-a.v) : a.t === 'neg' ? a.a : { t: 'neg', a });
  function mul(a, b) {
    if (isNum(a, 0) || isNum(b, 0)) return N(0);
    if (isNum(a, 1)) return b;
    if (isNum(b, 1)) return a;
    if (isNum(a, -1)) return neg(b);
    if (isNum(b, -1)) return neg(a);
    if (isNum(a) && isNum(b)) return N(a.v * b.v);
    if (a.t === 'neg') return neg(mul(a.a, b));
    if (b.t === 'neg') return neg(mul(a, b.a));
    const fa = coefSplit(a);
    const fb = coefSplit(b);
    return product(fa.c * fb.c, [...fa.rest, ...fb.rest]);
  }
  // A product reads as one number in front of the other factors, run left to right (1.68.0): 3(x² + 1)²·2x is 6(x² + 1)²x,
  // x·2cos(2x) is 2x cos(2x), and e·2(x − 1) is 2e(x − 1), so a division by 2 can cancel it. Only products `mul` built (or
  // typed side by side, 2x) are taken apart; a typed x*y stays as written.
  const factors = (n) => (n.t === 'bin' && n.op === '*' && n.imp ? [...factors(n.a), ...factors(n.b)] : [n]);
  function coefSplit(n) {
    let c = 1;
    const rest = [];
    for (const f of factors(n)) if (isNum(f)) c *= f.v; else rest.push(f);
    return { c, rest };
  }
  const lnOf = (a) => (a.t === 'var' && a.n === 'e' ? N(1) : call('ln', a)); // e is a built-in name, so ln(e) is 1 (1.68.0)
  // Letters and their powers first, then functions, then brackets: 6x(x² + 1)², 2x cos(2x), e(x − 1); the order is kept within each
  const factorRank = (f) => (f.t === 'var' || (f.t === 'bin' && f.op === '^' && f.a.t === 'var' && isNum(f.b)) ? 0 : f.t === 'call' || (f.t === 'bin' && f.op === '^' && (f.a.t === 'var' || isNum(f.a))) ? 1 : 2);
  function product(c, rest) {
    if (c === 0) return N(0);
    if (!rest.length) return N(c);
    if (c === -1) return neg(product(1, rest));
    const sorted = [...rest].sort((f, g) => factorRank(f) - factorRank(g));
    return (c === 1 ? sorted : [N(c), ...sorted]).reduce((p, f) => ({ t: 'bin', op: '*', a: p, b: f, imp: true }));
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // a/b, tidied: 0/b = 0, a/1 = a, a/a = 1, 6/3 = 2, (6x)/3 = 2x; and whole numbers over a whole number in lowest terms
  // (1.68.0): (3x²)/6 = x²/2, 3/6 = 1/2, so d/dx x³/6 reads x²/2
  function div(a, b) {
    if (isNum(a, 0)) return N(0);
    if (isNum(b, 1)) return a;
    if (same(a, b) && !isNum(a)) return N(1);
    if (isNum(b) && b.v !== 0) {
      // the number in front cancels when it can: 6x²/2 = 3x², 2e(x − 1)/6 = e(x − 1)/3 (1.68.0)
      const { c, rest } = coefSplit(a);
      if (Number.isInteger(c / b.v)) return product(c / b.v, rest);
      const g = Number.isInteger(c) && Number.isInteger(b.v) ? gcd(Math.abs(c), Math.abs(b.v)) : 1;
      if (g > 1) return div(product(c / g, rest), N(b.v / g));
    }
    return { t: 'bin', op: '/', a, b };
  }
  const pow = (a, b) => (isNum(b, 1) ? a : isNum(b, 0) ? N(1) : isNum(a, 1) ? N(1) : isNum(a) && isNum(b) && Number.isFinite(Math.pow(a.v, b.v)) ? N(Math.pow(a.v, b.v)) : { t: 'bin', op: '^', a, b });
  const call = (n, ...args) => ({ t: 'call', n, args });

  // The derivative of `node` with respect to variable `v`. `deg` rescales trig functions (degrees mode).
  function derive(node, v, deg) {
    const k = deg ? div(V('pi'), N(180)) : N(1); // d/dx sin(x°) = cos(x°)·π/180
    switch (node.t) {
      case 'num':
        return N(0);
      case 'var':
        return N(node.n === v ? 1 : 0);
      case 'neg':
        return neg(derive(node.a, v, deg));
      case 'fact':
        throw new MathError('Can’t take the derivative of a factorial');
      case 'tuple':
        throw new MathError('Can’t take the derivative of a point');
      case 'pw': {
        // each piece's derivative under the same conditions (at a break the curve may have none; it's drawn as the pieces')
        const { arms, other } = pieces(node);
        const items = arms.flatMap(({ terms, value }) => [...terms, derive(value, v, deg)]);
        if (other) items.push(derive(other, v, deg));
        return { ...node, items };
      }
      case 'list': case 'range': case 'index': case 'comp':
        throw new MathError('Can’t take the derivative of a list');
      case 'deriv':
        return derive(expand(node, deg), v, deg);
      case 'int': {
        // Leibniz: d/dv ∫_lo^hi f dt = f(hi)·hi' − f(lo)·lo' (+ ∫ ∂f/∂v, only when f doesn't use v)
        if (hasVar(node.body, v) && node.v !== v) throw new MathError('Can’t differentiate under an integral yet');
        const at = (e) => subst(node.body, node.v, e);
        return sub(mul(at(node.hi), derive(node.hi, v, deg)), mul(at(node.lo), derive(node.lo, v, deg)));
      }
      case 'lim':
        if (!hasVar(node, v)) return N(0);
        throw new MathError('Can’t take the derivative of a limit');
      case 'taylor':
        if (!hasVar(node, v)) return N(0);
        throw new MathError('Can’t take the derivative of a Taylor polynomial yet');
      case 'rsum':
        if (!hasVar(node, v)) return N(0);
        throw new MathError('Can’t take the derivative of a Riemann sum');
      case 'sum': {
        // d/dx of a sum is the sum of the derivatives (the limits must not depend on x); a product has no such shortcut
        if (node.op === '*') throw new MathError('Can’t take the derivative of a product (∏) yet');
        if (hasVar(node.lo, v) || hasVar(node.hi, v)) throw new MathError(`Can’t differentiate a sum whose limits use ${v}`);
        if (node.v === v) return N(0);
        return { ...node, body: derive(node.body, v, deg) };
      }
      case 'prime': {
        if (node.args.length !== 1) throw new MathError('Derivatives need a function of one variable');
        return mul({ ...node, order: node.order + 1 }, derive(node.args[0], v, deg));
      }
      case 'bin': {
        const { a, b } = node;
        const da = derive(a, v, deg);
        const db = derive(b, v, deg);
        switch (node.op) {
          case '+': return add(da, db);
          case '-': return sub(da, db);
          case '*': return add(mul(da, b), mul(a, db));
          case '/': return !hasVar(b, v) ? div(da, b) : div(sub(mul(da, b), mul(a, db)), pow(b, N(2)));
          case '^': {
            if (!hasVar(b, v)) return mul(mul(b, pow(a, sub(b, N(1)))), da);
            if (!hasVar(a, v)) return mul(mul(node, lnOf(a)), db);
            return mul(node, add(mul(db, lnOf(a)), div(mul(b, da), a)));
          }
        }
        throw new MathError('Unknown operator');
      }
      case 'call': {
        const u = node.args[0];
        const du = u ? derive(u, v, deg) : N(0);
        const chain = (f) => mul(f, du);
        switch (node.n) {
          case 'sin': return chain(mul(k, call('cos', u)));
          case 'cos': return chain(neg(mul(k, call('sin', u))));
          case 'tan': return chain(mul(k, pow(call('sec', u), N(2))));
          case 'sec': return chain(mul(k, mul(call('sec', u), call('tan', u))));
          case 'csc': return chain(neg(mul(k, mul(call('csc', u), call('cot', u)))));
          case 'cot': return chain(neg(mul(k, pow(call('csc', u), N(2)))));
          case 'asin': return chain(div(deg ? div(N(180), V('pi')) : N(1), call('sqrt', sub(N(1), pow(u, N(2))))));
          case 'acos': return chain(neg(div(deg ? div(N(180), V('pi')) : N(1), call('sqrt', sub(N(1), pow(u, N(2)))))));
          case 'atan': {
            const s2 = deg ? div(N(180), V('pi')) : N(1);
            if (node.args.length === 1) return chain(div(s2, add(N(1), pow(u, N(2)))));
            const w = node.args[1];
            const dw = derive(w, v, deg);
            return mul(s2, div(sub(mul(w, du), mul(u, dw)), add(pow(u, N(2)), pow(w, N(2)))));
          }
          case 'sinh': return chain(call('cosh', u));
          case 'cosh': return chain(call('sinh', u));
          case 'tanh': return chain(sub(N(1), pow(call('tanh', u), N(2))));
          case 'sqrt': return chain(div(N(1), mul(N(2), call('sqrt', u))));
          case 'cbrt': return chain(div(N(1), mul(N(3), pow(call('cbrt', u), N(2)))));
          case 'abs': return chain(call('sign', u));
          case 'ln': return chain(div(N(1), u));
          case 'exp': return chain(node);
          case 'log': {
            if (node.args.length === 1) return chain(div(N(1), mul(u, call('ln', N(10)))));
            const b = node.args[1];
            if (hasVar(b, v)) return derive(div(call('ln', u), call('ln', b)), v, deg);
            return chain(div(N(1), mul(u, call('ln', b))));
          }
          case 'floor': case 'ceil': case 'round': case 'sign': return N(0);
          case 'mod': return hasVar(node.args[1], v) ? (() => { throw new MathError('Can’t differentiate mod by a variable'); })() : du;
        }
        if (BUILTINS[node.n]) throw new MathError(`Can’t take the derivative of ${node.n}`);
        // A function you defined: f(u) → f′(u)·u′
        if (node.args.length !== 1) throw new MathError(`Can’t take the derivative of ${node.n} with several arguments`);
        return mul({ t: 'prime', n: node.n, order: 1, args: [u] }, du);
      }
    }
    throw new MathError('Can’t take this derivative');
  }

  // Replace x with `e` in `node` (used for integral limits); respects bound names.
  function subst(node, name, e) {
    const go = (n, bound) => {
      if (n.t === 'var') return n.n === name && !bound.has(name) ? e : n;
      const out = { ...n };
      for (const key of ['a', 'b', 'c', 'lo', 'hi']) if (n[key]) out[key] = go(n[key], bound);
      if (n.args) out.args = n.args.map((x) => go(x, bound));
      if (n.items) out.items = n.items.map((x) => go(x, bound));
      if (n.t === 'deriv') out.body = go(n.body, bound);
      if (n.t === 'int' || n.t === 'sum' || n.t === 'comp' || n.t === 'lim' || n.t === 'rsum') out.body = go(n.body, new Set([...bound, n.v]));
      if (n.t === 'taylor') {
        if (n.v === name && !bound.has(name)) {
          if (e.t !== 'var') throw new MathError('A Taylor polynomial can’t be used here yet');
          out.v = e.n;
        }
        out.body = go(n.body, bound);
      }
      return out;
    };
    return go(node, new Set());
  }

  // Turn every derivative operator inside `node` into explicit algebra.
  function expand(node, deg) {
    if (node.t === 'deriv') return simp(derive(expand(node.body, deg), node.v, deg));
    const out = { ...node };
    for (const key of ['a', 'b', 'c', 'lo', 'hi', 'body']) if (node[key]) out[key] = expand(node[key], deg);
    if (node.args) out.args = node.args.map((x) => expand(x, deg));
    if (node.items) out.items = node.items.map((x) => expand(x, deg));
    return out;
  }

  // Re-run the smart constructors over a finished tree.
  function simp(node) {
    if (node.paren) return { ...simp({ ...node, paren: false }), paren: true };
    switch (node.t) {
      case 'neg': return neg(simp(node.a));
      case 'bin': {
        const a = simp(node.a);
        const b = simp(node.b);
        switch (node.op) {
          case '+': return add(a, b);
          case '-': return sub(a, b);
          case '*': return node.imp ? mul(a, b) : { ...node, a, b };
          case '/': return div(a, b);
          case '^': return pow(a, b);
        }
        return { ...node, a, b };
      }
      case 'call': return { ...node, args: node.args.map(simp) };
      case 'fact': return { ...node, a: simp(node.a) };
      case 'tuple': case 'list': case 'pw': return { ...node, items: node.items.map(simp) };
      case 'int': case 'sum': return { ...node, body: simp(node.body), lo: simp(node.lo), hi: simp(node.hi) };
      case 'lim': return { ...node, body: simp(node.body), lo: simp(node.lo), hi: node.hi && simp(node.hi) };
      case 'taylor': return { ...node, body: simp(node.body), lo: simp(node.lo), hi: simp(node.hi) };
      case 'rsum': return { ...node, body: simp(node.body), lo: simp(node.lo), hi: simp(node.hi), c: simp(node.c) };
      case 'comp': return { ...node, body: simp(node.body), a: simp(node.a) };
      case 'prime': return { ...node, args: node.args.map(simp) };
    }
    return node;
  }

  const hasCalculus = (ast) => {
    let found = false;
    walk(ast, (n) => {
      if (n.t === 'deriv' || n.t === 'prime' || n.t === 'taylor') found = true;
    });
    return found;
  };

  // ---------- Taylor-mode arithmetic (1.64.0) ----------
  // A "jet" is the first n+1 Taylor coefficients of a value at a point: [c0, c1, …, cn], so f(a + t) ≈ Σ cₖ tᵏ. Each
  // operation works on the coefficients directly (the usual recurrences), so taylor(tan(x), x, 0, 12) costs a few thousand
  // multiplications, where repeated symbolic derivatives grow without bound (a first try ran out of memory on that).
  const TAYLOR_MAX = 20;
  const jConst = (c, n) => [c, ...new Array(n).fill(0)];
  const jAdd = (a, b) => a.map((x, i) => x + b[i]);
  const jSub = (a, b) => a.map((x, i) => x - b[i]);
  const jScale = (a, s) => a.map((x) => x * s);
  const jIsConst = (a) => a.every((x, i) => i === 0 || x === 0);
  function jMul(a, b) {
    return a.map((_, k) => {
      let s = 0;
      for (let j = 0; j <= k; j++) s += a[j] * b[k - j];
      return s;
    });
  }
  function jDiv(a, b) {
    if (b[0] === 0) throw new MathError('taylor: it divides by 0 at that point');
    const c = [];
    for (let k = 0; k < a.length; k++) {
      let s = a[k];
      for (let j = 1; j <= k; j++) s -= b[j] * c[k - j];
      c.push(s / b[0]);
    }
    return c;
  }
  function jExp(a) {
    const e = [Math.exp(a[0])];
    for (let k = 1; k < a.length; k++) {
      let s = 0;
      for (let j = 1; j <= k; j++) s += j * a[j] * e[k - j];
      e.push(s / k);
    }
    return e;
  }
  function jLn(a) {
    if (!(a[0] > 0)) throw new MathError('taylor: ln isn’t defined at that point');
    const l = [Math.log(a[0])];
    for (let k = 1; k < a.length; k++) {
      let s = 0;
      for (let j = 1; j < k; j++) s += j * l[j] * a[k - j];
      l.push((a[k] - s / k) / a[0]);
    }
    return l;
  }
  // a^p for a number p: whole powers by multiplying (so x³ at 0 works), others by the recurrence (needs a(0) ≠ 0)
  function jPow(a, p) {
    if (Number.isInteger(p) && Math.abs(p) <= 64) {
      let r = jConst(1, a.length - 1);
      for (let i = 0; i < Math.abs(p); i++) r = jMul(r, a);
      return p < 0 ? jDiv(jConst(1, a.length - 1), r) : r;
    }
    if (a[0] === 0) throw new MathError('taylor: that power has no Taylor polynomial at 0');
    if (a[0] < 0) {
      if (p * 3 === Math.round(p * 3) && Math.round(p * 3) % 2 !== 0) return jScale(jPow(jScale(a, -1), p), -1); // odd cube roots
      throw new MathError('taylor: that power isn’t defined at that point');
    }
    const y = [Math.pow(a[0], p)];
    for (let k = 1; k < a.length; k++) {
      let s = 0;
      for (let j = 1; j <= k; j++) s += ((p + 1) * j - k) * a[j] * y[k - j];
      y.push(s / (k * a[0]));
    }
    return y;
  }
  // sin and cos together (hyp: sinh and cosh)
  function jSinCos(a, hyp) {
    const s = [hyp ? Math.sinh(a[0]) : Math.sin(a[0])];
    const c = [hyp ? Math.cosh(a[0]) : Math.cos(a[0])];
    for (let k = 1; k < a.length; k++) {
      let ss = 0;
      let cc = 0;
      for (let j = 1; j <= k; j++) {
        ss += j * a[j] * c[k - j];
        cc += j * a[j] * s[k - j];
      }
      s.push(ss / k);
      c.push((hyp ? cc : -cc) / k);
    }
    return [s, c];
  }
  // ∫ of a series whose derivative is q, starting at c0
  const jIntegral = (q, c0) => [c0, ...q.slice(0, -1).map((x, k) => x / (k + 1))];
  const jDeriv = (a) => [...a.slice(1).map((x, k) => x * (k + 1)), 0];
  function jCall(name, args, ang) {
    const n = args[0].length - 1;
    const a = args[0];
    const toRad = ang.in(1); // 1 or π/180
    const fromRad = ang.out(1);
    const one = jConst(1, n);
    switch (name) {
      case 'sin': case 'cos': case 'tan': case 'sec': case 'csc': case 'cot': {
        const [s, c] = jSinCos(jScale(a, toRad), false);
        if (name === 'sin') return s;
        if (name === 'cos') return c;
        if (name === 'tan') return jDiv(s, c);
        if (name === 'sec') return jDiv(one, c);
        if (name === 'csc') return jDiv(one, s);
        return jDiv(c, s);
      }
      case 'sinh': case 'cosh': case 'tanh': {
        const [s, c] = jSinCos(a, true);
        return name === 'sinh' ? s : name === 'cosh' ? c : jDiv(s, c);
      }
      case 'exp': return jExp(a);
      case 'ln': return jLn(a);
      case 'log': return args[1] ? jDiv(jLn(a), jLn(args[1])) : jScale(jLn(a), 1 / Math.LN10);
      case 'sqrt': return jPow(a, 0.5);
      case 'cbrt': return jPow(a, 1 / 3);
      case 'abs':
        if (a[0] === 0) throw new MathError('taylor: abs has no Taylor polynomial where it is 0');
        return a[0] < 0 ? jScale(a, -1) : a;
      case 'atan': {
        if (args[1]) break;
        return jScale(jIntegral(jDiv(jDeriv(a), jAdd(one, jMul(a, a))), Math.atan(a[0])), fromRad);
      }
      case 'asin': case 'acos': {
        if (!(Math.abs(a[0]) < 1)) throw new MathError(`taylor: ${name} has no Taylor polynomial at ±1`);
        const q = jMul(jDeriv(a), jPow(jSub(one, jMul(a, a)), -0.5));
        const s = jIntegral(q, Math.asin(a[0]));
        return jScale(name === 'asin' ? s : jSub(jConst(Math.PI / 2, n), s), fromRad);
      }
    }
    throw new MathError(`taylor can’t expand ${name}`);
  }
  // exact text for a coefficient D/k! when D is exact (−1/6, √2/4, π/24); null otherwise
  function taylorCoefAst(c, k) {
    let fact = 1;
    for (let i = 2; i <= k; i++) fact *= i;
    const D = c * fact;
    const neg = D < 0;
    const d = Math.abs(D);
    const frac = (p, q) => {
      const g = gcd(p, q);
      return q / g === 1 ? N(p / g) : div(N(p / g), N(q / g));
    };
    const r = Math.round(d);
    if (Math.abs(d - r) <= 1e-9 * Math.max(1, d)) return { ast: frac(r, fact), neg };
    const f = smallFraction(d, 1000);
    if (f && f[1] * fact <= 1e15) return { ast: frac(f[0], f[1] * fact), neg };
    const t = exactForm(d);
    const m = t && /^(\d*)(sqrt\(\d+\)|pi|e)(?:\/(\d+))?$/.exec(t);
    if (m) {
      const [p, q] = [Number(m[1] || 1), Number(m[3] || 1) * fact];
      const g = gcd(p, q);
      const rest = parseTokens(tokenize(m[2], new Set(RESERVED)));
      const top = p / g === 1 ? rest : mul(N(p / g), rest);
      return { ast: q / g === 1 ? top : div(top, N(q / g)), neg };
    }
    return { ast: N(Number(Math.abs(c).toPrecision(10))), neg };
  }

  // ---------- roots of a polynomial (1.65.0) ----------
  // All complex roots of c[0] + c[1] z + … + c[d] z^d (real coefficients, ascending), as distinct { re, im, m } with m the
  // multiplicity. Exact zero coefficients at the bottom are roots at 0, and at the top they lower the degree (the caller
  // zeroes round-off left by cancellation first: `polyExpand`). The rest by the Aberth–Ehrlich iteration (all roots at once, cubic convergence for simple
  // roots) from a circle of radius |c0/cd|^(1/d). A multiple root comes back as a cluster about eps^(1/m) wide (1e-8 for a
  // double one, 6e-6 for a triple one); roots within POLY_CLUSTER of each other (relative) are merged and replaced by
  // their mean, which is accurate to near full precision.
  const POLY_MAX = 20;
  const POLY_CLUSTER = 1e-4;
  function polyRoots(c0) {
    // coefficients are numbers, or [re, im] pairs for a polynomial with complex coefficients (1.77.0); a real one takes
    // exactly the same steps as before (the imaginary parts are 0 and the leading coefficient divides part by part)
    const c = c0.map((x) => (typeof x === 'number' ? [x, 0] : x));
    const nil = (x) => x[0] === 0 && x[1] === 0;
    let lo = 0;
    while (lo < c.length && nil(c[lo])) lo++;
    if (lo === c.length) return [];
    let hi = c.length - 1;
    while (hi > lo && nil(c[hi])) hi--;
    const d = hi - lo;
    const zs = new Array(lo).fill(0).map(() => [0, 0]);
    if (d >= 1) {
      // monic and descending for Horner: p[0] = 1 … p[d] = c[lo] / c[hi]
      const [tr, ti] = c[hi];
      const tt = tr * tr + ti * ti;
      const over = ti === 0 ? ([a, b]) => [a / tr, b / tr] : ([a, b]) => [(a * tr + b * ti) / tt, (b * tr - a * ti) / tt];
      const p = c.slice(lo, hi + 1).map(over).reverse();
      const r = Math.pow(Math.hypot(p[d][0], p[d][1]), 1 / d) || 1;
      const z = Array.from({ length: d }, (_, k) => {
        const t = (2 * Math.PI * k) / d + 0.4;
        return [r * Math.cos(t), r * Math.sin(t)];
      });
      for (let it = 0; it < 600; it++) {
        let moved = 0;
        for (let k = 0; k < d; k++) {
          const [x, y] = z[k];
          let [fr, fi, dr, di] = [1, 0, 0, 0];
          for (let j = 1; j <= d; j++) {
            [dr, di] = [dr * x - di * y + fr, dr * y + di * x + fi];
            [fr, fi] = [fr * x - fi * y + p[j][0], fr * y + fi * x + p[j][1]];
          }
          if (fr === 0 && fi === 0) continue;
          const dd = dr * dr + di * di;
          if (!(dd > 0) || !Number.isFinite(dd)) continue;
          const [nr, ni] = [(fr * dr + fi * di) / dd, (fi * dr - fr * di) / dd]; // f / f'
          let [sr, si] = [0, 0]; // Σ 1 / (z_k − z_j)
          for (let j = 0; j < d; j++) {
            if (j === k) continue;
            const [ur, ui] = [x - z[j][0], y - z[j][1]];
            const uu = ur * ur + ui * ui;
            if (uu > 0) [sr, si] = [sr + ur / uu, si - ui / uu];
          }
          const [qr, qi] = [1 - (nr * sr - ni * si), -(nr * si + ni * sr)];
          const qq = qr * qr + qi * qi;
          const [wr, wi] = qq > 0 ? [(nr * qr + ni * qi) / qq, (ni * qr - nr * qi) / qq] : [nr, ni];
          z[k] = [x - wr, y - wi];
          moved = Math.max(moved, Math.hypot(wr, wi) / (Math.hypot(x, y) || 1));
        }
        if (!(moved > 1e-16)) break;
      }
      zs.push(...z);
    }
    const out = [];
    const used = zs.map(() => false);
    zs.forEach((z, i) => {
      if (used[i]) return;
      const group = [z];
      used[i] = true;
      const size = Math.hypot(z[0], z[1]);
      zs.forEach((w, j) => {
        if (!used[j] && Math.hypot(w[0] - z[0], w[1] - z[1]) <= POLY_CLUSTER * Math.max(size, 1e-300)) {
          group.push(w);
          used[j] = true;
        }
      });
      const m = group.length;
      out.push(polish(c, [group.reduce((s, g) => s + g[0], 0) / m, group.reduce((s, g) => s + g[1], 0) / m], m));
    });
    return out;
  }

  // A root of multiplicity m is a simple root of the (m − 1)-th derivative: Newton on that from the cluster's mean, while
  // the value keeps shrinking (Aberth leaves a multiple root's cluster spread over the round-off zone, so its mean can be
  // off by 1e-10 for a double root and 1e-7 for a triple one; this takes both to the last digit or so).
  function polish(c, [x, y], m) {
    let q = c.slice();
    const deriv = (r) => r.slice(1).map(([a, b], i) => [a * (i + 1), b * (i + 1)]);
    for (let k = 1; k < m; k++) q = deriv(q);
    const dq = deriv(q);
    const at = (r, zx, zy) => {
      let [fr, fi] = [0, 0];
      for (let j = r.length - 1; j >= 0; j--) [fr, fi] = [fr * zx - fi * zy + r[j][0], fr * zy + fi * zx + r[j][1]];
      return [fr, fi];
    };
    let [fr, fi] = at(q, x, y);
    for (let it = 0; it < 12 && (fr || fi); it++) {
      const [dr, di] = at(dq, x, y);
      const dd = dr * dr + di * di;
      if (!(dd > 0)) break;
      const [nx, ny] = [x - (fr * dr + fi * di) / dd, y - (fi * dr - fr * di) / dd];
      const [gr, gi] = at(q, nx, ny);
      if (!(Math.hypot(gr, gi) < Math.hypot(fr, fi))) break;
      [x, y, fr, fi] = [nx, ny, gr, gi];
    }
    return { re: x, im: y, m };
  }

  // The non-real roots of a real polynomial as conjugate pairs { re, im > 0, m }, each the mean of the root and its
  // partner, with a real part that is round-off of 0 (≤ 1e-12 of the size) snapped to 0. A root within POLY_CLUSTER of
  // one of `reals` (the real solutions found on the grid) belongs to it: a triple real root comes back from Aberth as three
  // points around it, two of them slightly off the axis.
  function complexPairs(roots, reals = []) {
    const pairs = [];
    for (const z of roots) {
      const size = Math.hypot(z.re, z.im);
      if (!(z.im > 1e-9 * size)) continue;
      if (reals.some((r) => Math.hypot(z.re - r, z.im) <= POLY_CLUSTER * Math.max(1e-300, Math.abs(r), size))) continue;
      let partner = null;
      for (const w of roots) if (w.im < 0 && (!partner || Math.hypot(w.re - z.re, w.im + z.im) < Math.hypot(partner.re - z.re, partner.im + z.im))) partner = w;
      const [re, im] = partner ? [(z.re + partner.re) / 2, (z.im - partner.im) / 2] : [z.re, z.im];
      pairs.push({ re: Math.abs(re) <= 1e-12 * size ? 0 : re, im, m: z.m });
    }
    return pairs.sort((a, b) => a.re - b.re || a.im - b.im);
  }

  // The real roots among polyRoots' (im ≤ 1e-9 of the size), sorted, plus any of `found` (the grid's) not within 1e-6 of
  // one of them (1.67.0). The polynomial's own are preferred: a double root polished on the derivative is exact, where the
  // grid's golden-section search may be 1e-8 off. Each is replaced by its 12-figure rounding when g is no larger there.
  function realRoots(roots, found, g) {
    const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
    const own = roots.filter((z) => !(Math.abs(z.im) > 1e-9 * Math.hypot(z.re, z.im))).map((z) => {
      const s = parseFloat(z.re.toPrecision(12));
      return Math.abs(g(s)) <= Math.abs(g(z.re)) ? s : z.re;
    });
    return [...own, ...found.filter((r) => !own.some((o) => near(o, r)))].sort((a, b) => a - b);
  }

  // Where a polynomial inequality holds (1.67.0), from its real roots r₁ < … < r_k: the line splits into the stretches
  // between them, each tested at one point (the middle; r₁ − max(1, |r₁|) and r_k + max(1, |r_k|) at the ends), and the
  // roots themselves, which hold for ≤ and ≥ only. Runs of holding pieces in a row make one interval, closed at a root
  // end. Same shape as solveRelation: { pieces: [{ lo, hi, loIn, hiIn }], more }.
  function polyRelation(rs, g, rel) {
    const strict = rel === '<' || rel === '>';
    const holds = (t) => {
      const v = g(t);
      return rel === '<' ? v < 0 : rel === '>' ? v > 0 : rel === '<=' ? v <= 0 : v >= 0;
    };
    // the sequence: stretch 0, root 1, stretch 1, …, root k, stretch k
    const seq = [];
    for (let i = 0; i <= rs.length; i++) {
      const lo = i === 0 ? -Infinity : rs[i - 1];
      const hi = i === rs.length ? Infinity : rs[i];
      const t = !rs.length ? 0 : i === 0 ? hi - Math.max(1, Math.abs(hi)) : i === rs.length ? lo + Math.max(1, Math.abs(lo)) : (lo + hi) / 2;
      seq.push({ lo, hi, in: holds(t), root: false });
      if (i < rs.length) seq.push({ lo: rs[i], hi: rs[i], in: !strict, root: true });
    }
    const out = [];
    for (let i = 0; i < seq.length; i++) {
      if (!seq[i].in) continue;
      let j = i;
      while (j + 1 < seq.length && seq[j + 1].in) j++;
      out.push({ lo: seq[i].lo, hi: seq[j].hi, loIn: seq[i].root, hiIn: seq[j].root });
      i = j;
    }
    return limitPieces(out);
  }

  // ---------- numeric integrals ----------

  // Adaptive Gauss–Kronrod (7, 15): accurate for smooth functions, copes with endpoints and infinite limits.
  const XGK = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926, 0.741531185599394439863864773280788, 0.58608723546769113029414483825873, 0.405845151377397166906606412076961, 0.207784955007898467600689403773245, 0];
  const WGK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518, 0.140653259715525918745189590510238, 0.16900472663926790282658342659855, 0.190350578064785409913256402421014, 0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
  const WG = [0, 0.129484966168869693270611432679082, 0, 0.27970539148927666790146777142378, 0, 0.381830050505118944950369775488975, 0, 0.417959183673469387755102040816327];

  function gk15(f, a, b) {
    const c = (a + b) / 2;
    const h = (b - a) / 2;
    const fc = f(c);
    let k = fc * WGK[7];
    let g = fc * WG[7];
    let m = Math.abs(fc) * WGK[7];
    for (let j = 0; j < 7; j++) {
      const dx = h * XGK[j];
      const f1 = f(c - dx);
      const f2 = f(c + dx);
      const s = f1 + f2;
      k += WGK[j] * s;
      m += WGK[j] * (Math.abs(f1) + Math.abs(f2));
      if (WG[j]) g += WG[j] * s;
    }
    return { value: k * h, err: Math.abs((k - g) * h), abs: m * Math.abs(h) };
  }
  // A total that is rounding left over from parts that cancel (∫ sin x from 0 to 2π gave −2.2 × 10⁻¹⁶) is 0: one below
  // 1e-13 of ∫|f| (1.86.0). Riemann sums do the same against Σ|heights|.
  const CANCELLED = 1e-13;
  const noRounding = (total, parts) => (Math.abs(total) <= CANCELLED * parts.reduce((s, p) => s + p.abs, 0) ? 0 : total);

  function integrate(f, a, b) {
    if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
    if (a === b) return 0;
    if (a > b) return -integrate(f, b, a);
    // an infinite end (1.87.0): toInfinity, each half of (−∞, ∞) on its own
    if (a === -Infinity && b === Infinity) {
      const right = toInfinity(f, 0);
      const left = toInfinity((u) => f(-u), 0);
      return Math.abs(right + left) <= CANCELLED * (Math.abs(right) + Math.abs(left)) ? 0 : right + left;
    }
    if (b === Infinity) return toInfinity(f, a);
    if (a === -Infinity) return toInfinity((u) => f(-u), -b);
    // Start from a handful of pieces so a narrow feature in the middle isn't missed.
    let parts = [];
    for (let i = 0; i < 4; i++) {
      const lo = a + ((b - a) * i) / 4;
      const hi = a + ((b - a) * (i + 1)) / 4;
      parts.push({ lo, hi, ...gk15(f, lo, hi) });
    }
    for (let iter = 0; iter < 400; iter++) {
      const total = parts.reduce((s, p) => s + p.value, 0);
      const err = parts.reduce((s, p) => s + p.err, 0);
      if (!Number.isFinite(total)) return total;
      if (err <= 1e-10 * Math.max(1, Math.abs(total))) return noRounding(total, parts);
      let worst = 0;
      for (let i = 1; i < parts.length; i++) if (parts[i].err > parts[worst].err) worst = i;
      const p = parts[worst];
      const mid = (p.lo + p.hi) / 2;
      parts.splice(worst, 1, { lo: p.lo, hi: mid, ...gk15(f, p.lo, mid) }, { lo: mid, hi: p.hi, ...gk15(f, mid, p.hi) });
    }
    // Not settled after 400 splits. When the narrowest part is down to rounding size, the splits went into a point where
    // the function blows up, and the total means nothing: ∫ 1/x from 0 to 1 gave 285.68 and ∫ tan(x) from 0 to 2 gave 7.67
    // before 1.82.0. Hard integrals that do settle (sin(1/x) from 0 to 1, sin(x)^2 from 0 to 1000) never get that narrow.
    let narrow = Infinity;
    for (const p of parts) narrow = Math.min(narrow, p.hi - p.lo);
    if (narrow <= 1e-12 * (b - a)) throw new MathError('This integral doesn’t settle: the function grows without bound in it, so it may not converge');
    return noRounding(parts.reduce((s, p) => s + p.value, 0), parts);
  }

  // ---------- integrals to ∞ (1.87.0) ----------
  // Before 1.87 an infinite end was mapped onto [0, 1) by x = a + t/(1 − t), which left a singularity at t = 1 for any
  // tail slower than 1/x² (∫ x^−1.5 from 1 to ∞ came out NaN) and aliased oscillating tails (∫ cos x/(1 + x²) from 0 to
  // ∞ was wrong in the 6th digit, ∫ sin x/x NaN). Now: the exp-sinh rule; if it fails and the tail changes sign, the
  // pieces between its zeros, summed and accelerated with Wynn's ε; else a message.
  const NO_TAIL = 'This integral doesn’t settle: the function doesn’t shrink fast enough toward ∞, so it may not converge';
  const NO_LEVELS = 'This integral doesn’t settle: the function grows without bound in it or keeps oscillating, so it may not converge';
  const GROWS = 'This integral doesn’t settle: the function grows without bound in it, so it may not converge';
  const fail = (message, kind, at) => Object.assign(new MathError(message), { kind, at });
  function toInfinity(f, a) {
    const val = (x) => {
      const y = f(x);
      return typeof y === 'number' ? y : NaN;
    };
    // at least 4 sign changes among 2049 samples of [a + 32s, a + 64s]
    const oscillates = (s) => {
      let changes = 0;
      let prev = NaN;
      for (let j = 0; j <= 2048; j++) {
        const y = val(a + 32 * s + (32 * s * j) / 2048);
        if (Number.isFinite(prev) && Number.isFinite(y) && Math.sign(y) * Math.sign(prev) < 0) changes++;
        if (y !== 0 && Number.isFinite(y)) prev = y;
      }
      return changes >= 4;
    };
    // where the function's weight is: the largest |f(x)|·(x − a) at x = a + 2^(k/16), k = −160 … 640 (16 a doubling, from
    // a + 0.001 to a + 10¹²). The rule is centred there, so a bump far out (normalpdf(x, 100, 2) from 0) gets its points.
    let c = 1;
    let wmax = 0;
    for (let k = -160; k <= 640; k++) {
      const d = 2 ** (k / 16);
      const w = Math.abs(val(a + d)) * d;
      if (w > wmax && Number.isFinite(w)) {
        wmax = w;
        c = d;
      }
    }
    try {
      return expSinh(val, a, c);
    } catch (err) {
      if (!(err instanceof MathError) || !err.kind) throw err;
      for (const s of [1, 16, 256, 4096]) if (oscillates(s)) return oscillating(val, a, s / 64);
      if (err.kind === 'nan') return NaN; // not a number somewhere (√(x − 1) from 0): undefined, as on a finite range
      throw new MathError(err.kind === 'levels' ? NO_LEVELS : NO_TAIL);
    }
  }
  // exp-sinh: x = a + c·e^(π/2·sinh t), dx = c·π/2·cosh t·e^(π/2·sinh t) dt; trapezoids in t with h = 1/2, 1/4 … 1/256 until
  // two in a row agree (1e-12·max(1, |I|), plus rounding of the terms), from h = 1/8 on. The t range is fixed at h = 1/2:
  // out from t = 0 until two terms in a row are below 1e-17 of the largest; still above that at |t| = 6.8 (x near the
  // largest double) → kind 'tail'. Throws kind 'levels' when the levels never agree (an oscillating tail aliases), 'nan'
  // where f isn't a number (sin(x²) at x = 10³⁰⁰, or √(x − 1) below 1).
  const ES_TMAX = 6.8;
  const ES_LEVELS = 8; // h down to 1/256: a smooth integrand agrees by level 3 to 7; more only costs time on ones that never will
  function expSinh(f, a, c = 1) {
    const H = Math.PI / 2;
    const term = (t) => {
      const s = c * Math.exp(H * Math.sinh(t));
      const x = a + s;
      if (x === a) return 0; // as near a as doubles go
      if (s === Infinity) throw fail(NO_TAIL, 'tail');
      const y = f(x);
      if (Number.isNaN(y)) throw fail(NO_TAIL, 'nan', x);
      if (!Number.isFinite(y)) throw new MathError(GROWS);
      const v = y * H * Math.cosh(t) * s;
      if (!Number.isFinite(v)) throw fail(NO_TAIL, 'tail'); // f(x)·dx/dt past the largest double: x on [0, ∞)
      return v;
    };
    let h = 0.5;
    let sum = term(0);
    let abs = Math.abs(sum);
    let big = abs;
    const end = {};
    for (const dir of [1, -1]) {
      let quiet = 0;
      let k = 1;
      for (; k * h <= ES_TMAX; k++) {
        const v = term(dir * k * h);
        sum += v;
        abs += Math.abs(v);
        big = Math.max(big, Math.abs(v));
        if (Math.abs(v) <= 1e-17 * big) {
          if (++quiet >= 2) break;
        } else quiet = 0;
      }
      if (k * h > ES_TMAX && !quiet) throw fail(NO_TAIL, 'tail');
      end[dir] = Math.min(k, Math.floor(ES_TMAX / h)) * h;
    }
    let I = sum * h;
    for (let level = 1; level <= ES_LEVELS; level++) {
      h /= 2;
      for (let t = -end[-1] + h; t < end[1]; t += 2 * h) {
        const v = term(t);
        sum += v;
        abs += Math.abs(v);
      }
      const next = sum * h;
      const done = level >= 2 && Math.abs(next - I) <= 1e-12 * Math.max(1, Math.abs(next)) + 1e-14 * abs * h;
      I = next;
      if (done) return Math.abs(I) <= CANCELLED * abs * h ? 0 : I;
    }
    throw fail(NO_TAIL, 'levels');
  }
  // A tail that changes sign: its zeros after a, found by a scan (step `step`, then an eighth of the latest gap between
  // zeros) and 40 bisections; S_k = ∫ from a to the kth zero, piece by piece with `integrate`. From 24 pieces on, every
  // 8th: when the pieces shrink (mean |piece| of the last 8 below the 8 before) Wynn's ε on S_k is tried, and the estimate
  // whose neighbour agrees best is returned once that agreement is within 1e-10 (1e-9 at the last try, OSC_ZEROS zeros).
  // sin x has pieces ±2 that don't shrink: no limit.
  const OSC_ZEROS = 120;
  function oscillating(f, a, step) {
    const zeros = [];
    const sums = [];
    const parts = [];
    let S = 0;
    let x = a;
    let y = f(x);
    let dx = step;
    let shrinking = false;
    const settled = (tol) => {
      const m = parts.length;
      const mean = (i, j) => parts.slice(i, j).reduce((t, c) => t + Math.abs(c), 0) / (j - i);
      shrinking = mean(m - 8, m) < 0.999 * mean(m - 16, m - 8);
      if (!shrinking) return NaN;
      const est = wynnEstimates(sums);
      let best = NaN;
      let bd = Infinity;
      for (let i = est.length - 12; i < est.length; i++) {
        const d = Math.abs(est[i] - est[i - 1]);
        if (Number.isFinite(d) && d < bd) {
          bd = d;
          best = est[i];
        }
      }
      return bd <= tol * Math.max(1, Math.abs(best)) ? best : NaN;
    };
    for (let guard = 0; zeros.length < OSC_ZEROS && guard < 100000; guard++) {
      const x2 = x + dx;
      const y2 = f(x2);
      if (!Number.isFinite(y2)) throw new MathError(NO_TAIL);
      if (y !== 0 && Number.isFinite(y) && Math.sign(y2) * Math.sign(y) < 0) {
        let lo = x;
        let hi = x2;
        let flo = y;
        for (let i = 0; i < 40; i++) {
          const m = (lo + hi) / 2;
          if (m === lo || m === hi) break;
          const fm = f(m);
          if (Math.sign(fm) === Math.sign(flo)) {
            lo = m;
            flo = fm;
          } else hi = m;
        }
        const z = (lo + hi) / 2;
        const c = integrate(f, zeros.length ? zeros[zeros.length - 1] : a, z);
        if (zeros.length) {
          dx = (z - zeros[zeros.length - 1]) / 8;
          parts.push(c);
        }
        S += c;
        zeros.push(z);
        if (zeros.length > 1) sums.push(S);
        if (parts.length > 10 && Math.abs(c) <= 1e-16 * Math.abs(S)) return S; // the rest is below rounding (e^−x sin x)
        if (parts.length >= 24 && parts.length % 8 === 0) {
          const v = settled(zeros.length >= OSC_ZEROS ? 1e-9 : 1e-10);
          if (!Number.isNaN(v)) return v;
        }
        x = z;
        y = f(hi);
        x = hi;
        continue;
      }
      x = x2;
      if (y2 !== 0) y = y2;
    }
    if (parts.length >= 24) {
      const v = settled(1e-9);
      if (!Number.isNaN(v)) return v;
    }
    throw new MathError(shrinking ? NO_LEVELS : NO_TAIL); // pieces that shrink but sums that don't settle; or ±2 for ever (sin x)
  }

  // ---------- numeric limits (1.62.0) ----------
  // lim(f, x, a): f is sampled at a ± h for h = 0.1·max(1,|a|)·2^-j, j < 24 (at ±∞: x = ±10·2^j), and the samples are
  // accelerated with Wynn's ε-algorithm, which is exact for L + c₁h + c₂h² … and L + c√h …. The pair of consecutive estimates
  // that agree best is kept, so the round-off at the smallest h is never reached. Before that: a steady climb whose steps
  // don't shrink is ±∞; values squeezed to nothing (x sin(1/x)) are 0.
  const LIM_SAMPLES = 24;
  function wynnEstimates(s) {
    // best[i]: the latest even-column ε value that uses s[0..i] only
    const best = s.slice();
    let prev = new Array(s.length + 1).fill(0);
    let cur = s.slice();
    for (let k = 1; k < s.length && cur.length > 1; k++) {
      const next = [];
      for (let i = 0; i + 1 < cur.length; i++) {
        const d = cur[i + 1] - cur[i];
        next.push(prev[i + 1] + (d === 0 ? Infinity : 1 / d));
      }
      if (k % 2 === 0) next.forEach((v, i) => { if (Number.isFinite(v)) best[i + k] = v; });
      prev = cur;
      cur = next;
    }
    return best;
  }
  // One side: dir 1 from above, −1 from below (ignored at ±∞). → { value } or { value: NaN, why: 'undefined' | 'unsettled' }
  function limitSide(f, a, dir) {
    const vs = [];
    for (let j = 0; j < LIM_SAMPLES; j++) {
      const x = Number.isFinite(a) ? a + dir * Math.max(1, Math.abs(a)) * 0.1 * 2 ** -j : Math.sign(a) * 10 * 2 ** j;
      vs.push(f(x));
    }
    if (vs.every((v) => Number.isNaN(v))) return { value: NaN, why: 'undefined' };
    const end = vs.slice(-6);
    if (end.every((v) => !Number.isFinite(v))) {
      // 1/0 right at the end is ±∞ when its sign is steady
      if (end.every((v) => v === Infinity) || end.every((v) => v === -Infinity)) return { value: end[5] };
      return { value: NaN, why: 'unsettled' };
    }
    const v = vs.filter(Number.isFinite);
    if (v.length < 8) return { value: NaN, why: 'unsettled' };
    const tail = v.slice(-8);
    const last = tail[7];
    const sign = Math.sign(last);
    const steps = tail.slice(1).map((t, i) => t - tail[i]);
    const stepSign = Math.sign(steps[6]);
    const monotone = stepSign !== 0 && steps.every((d) => Math.sign(d) === stepSign);
    // moving away from 0 with steps that don't shrink (1/x: ratio 2, ln x: 1, x^0.1 at ∞: 1.07) can't add up to a limit
    if (monotone && sign !== 0 && stepSign === sign && tail.every((t) => Math.sign(t) === sign) && steps.slice(1).every((d, i) => d / steps[i] >= 0.999)) {
      return { value: sign * Infinity };
    }
    const size = Math.max(...v.map(Math.abs)); // a limit of 0 is judged against the size of the values, not against itself
    const floor = 1e-9 * size;
    const est = wynnEstimates(v);
    let bi = -1;
    let bd = Infinity;
    for (let i = 4; i < est.length; i++) {
      const d = Math.abs(est[i] - est[i - 1]) / Math.max(Math.abs(est[i]), floor, Number.MIN_VALUE);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    if (!(bd <= 1e-7)) {
      // too rough to accelerate, but squeezed to nothing: the last values are tiny next to the first (x sin(1/x), sin(x)/x at ∞)
      if (Math.max(...v.slice(-4).map(Math.abs)) <= 1e-5 * size) return { value: 0 };
      return { value: NaN, why: 'unsettled' };
    }
    let L = est[bi];
    // a steady climb can't end behind where it already is (more than half its last travel): that is the "anti-limit" of a
    // growing sequence (√x, x^0.1 at ∞ → 0), not its limit. Round-off at the smallest steps overshoots by far less.
    if (monotone && (L - last) * stepSign < -0.5 * Math.abs(last - tail[0])) return { value: NaN, why: 'unsettled' };
    if (Math.abs(L) <= floor) L = 0;
    // a short number within the agreement is the answer (0.5000000000243541 → 0.5, 3.000000000000118 → 3)
    const short = parseFloat(L.toPrecision(10));
    if (Number(short.toPrecision(6)) === short) L = short;
    return { value: L };
  }
  // dir 0 both sides, 1 from above, −1 from below. → { value, left?, right?, why?, only? }
  //   both sides agree (or are the same ∞): value. They differ: value NaN with left and right. One side isn't defined at all
  //   (√x at 0): the other side's value, only: 'left' | 'right'.
  function limitOf(f, a, dir = 0) {
    if (Number.isNaN(a)) return { value: NaN, why: 'undefined' };
    if (!Number.isFinite(a)) return limitSide(f, a, -Math.sign(a));
    if (dir) return limitSide(f, a, dir);
    const R = limitSide(f, a, 1);
    const L = limitSide(f, a, -1);
    const [r, l] = [R.value, L.value];
    if (r === l || (Number.isFinite(r) && Number.isFinite(l) && Math.abs(r - l) <= 1e-7 * Math.max(1, Math.abs(r)))) {
      return { value: r === l ? r : (r + l) / 2 };
    }
    if (Number.isNaN(l) && !Number.isNaN(r) && L.why === 'undefined') return { value: r, only: 'right' };
    if (Number.isNaN(r) && !Number.isNaN(l) && R.why === 'undefined') return { value: l, only: 'left' };
    if (Number.isNaN(r) && Number.isNaN(l)) return { value: NaN, why: L.why === 'undefined' && R.why === 'undefined' ? 'undefined' : 'unsettled' };
    return { value: NaN, left: l, right: r, whyLeft: L.why, whyRight: R.why };
  }

  // ---------- sums to ∞ (1.79.0) ----------
  // sum(f, n, a, inf): the terms are added in order (compensated, Neumaier) up to 2^k of them: k = 20 for a row that is one
  // number, 11 for each point of a curve (seriesK). It stops early once t/(1 − r), what is left when terms shrink by the ratio
  // r = |t/t_prev|, is below 1e-17 of the sum for 8 terms in a row, if three terms 2^10, 2^15 and 2^20 further on are tiny
  // too (floor(n/100) starts with 99 zeros).
  // Otherwise the sum to n = 2^j (j = 0 … k) is accelerated with Wynn's ε, exact when the rest is c₁N^-p + c₂N^-p-1 …
  // (1/n², ln n/n², 1/n^1.01); a strictly alternating sum tries ε on its first 64 sums first. A value is kept only when the
  // estimates agree (1e-12 alternating, 1e-10 otherwise). Before that: the biggest term of the last block not smaller than
  // the block before (Σ 1, Σ (−1)^n, sin n) doesn't settle (±∞ when they keep one sign); sums to 2^j whose steps don't
  // shrink at all (Σ 1/n, 1/√n, ln n/n) are ±∞. Checked against mpmath (test cases in docs/PROGRESS.md 1.79.0).
  // The solution of y′ = f(x, y) through (x0, y0), as a function of x (1.80.0): Dormand–Prince 5(4) steps with step-size
  // control, taken lazily both ways from x0 as far as a call asks, read between the steps with the method's own 4th-order
  // interpolant (Hairer's contd5; plain cubic Hermite was off by ~1e-7 at e^0.5).
  // It ends (NaN beyond) where the slope stops being a number, y passes 1e15 (y′ = y² blows up at x = 1 from (0, 1)), the
  // step falls below 1e-12 of x, or after ODE_STEPS steps on that side.
  const ODE_STEPS = 20000;
  const ODE_TOL = 1e-12; // 1e-9 left the 10th digit of y(1) = e wrong (2.71828183); 1e-12 costs ~4× the steps, still ms
  function odeCurve(f, x0, y0) {
    const f0 = f(x0, y0);
    const side = (dir) => ({ dir, xs: [x0], ys: [y0], fs: [f0], ds: [0], h: 0, done: !Number.isFinite(f0) });
    const sides = [side(1), side(-1)];
    const C = [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1];
    const A = [[], [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729], [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]];
    const E = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40];
    const D = [-12715105075 / 11282082432, 0, 87487479700 / 32700410799, -10690763975 / 1880347072, 701980252875 / 199316789632, -1453857185 / 822651844, 69997945 / 29380423];
    const k = new Array(7);
    // one step of size h from (x, y) with slope fx there: [y at x + h, slope there, error estimate, the interpolant's last
    // term], or null if a slope on the way isn't a number
    const step = (x, y, fx, h) => {
      k[0] = fx;
      for (let i = 1; i < 7; i++) {
        let yi = y;
        for (let j = 0; j < i; j++) yi += h * A[i][j] * k[j];
        k[i] = f(x + C[i] * h, yi);
        if (!Number.isFinite(k[i])) return null;
      }
      let y1 = y;
      for (let j = 0; j < 6; j++) y1 += h * A[6][j] * k[j];
      let err = 0;
      let d = 0;
      for (let j = 0; j < 7; j++) {
        err += E[j] * k[j];
        d += D[j] * k[j];
      }
      return [y1, k[6], Math.abs(h * err), h * d];
    };
    const extend = (s, target) => {
      while (!s.done && s.dir * (target - s.xs[s.xs.length - 1]) > 0) {
        if (s.xs.length > ODE_STEPS) {
          s.done = true;
          break;
        }
        const n = s.xs.length - 1;
        const x = s.xs[n];
        const y = s.ys[n];
        const fx = s.fs[n];
        if (!s.h) s.h = Math.min(0.01 * Math.max(1, Math.abs(x)), (0.01 * (1 + Math.abs(y))) / Math.max(1e-9, Math.abs(fx)));
        let h = s.h;
        for (;;) {
          if (h < 1e-12 * Math.max(1, Math.abs(x))) {
            s.done = true;
            break;
          }
          const r = step(x, y, fx, s.dir * h);
          if (!r) {
            h /= 4;
            continue;
          }
          const tol = ODE_TOL * (1 + Math.max(Math.abs(y), Math.abs(r[0])));
          const ratio = r[2] / tol;
          if (ratio <= 1 && Number.isFinite(r[0]) && Number.isFinite(r[1])) {
            s.xs.push(x + s.dir * h);
            s.ys.push(r[0]);
            s.fs.push(r[1]);
            s.ds.push(r[3]);
            s.h = h * Math.min(5, Math.max(0.2, 0.9 * Math.pow(Math.max(ratio, 1e-10), -0.2)));
            if (Math.abs(r[0]) > 1e15) s.done = true;
            break;
          }
          h *= Math.max(0.1, 0.9 * Math.pow(ratio, -0.2) || 0.1);
        }
      }
    };
    const curve = (x) => {
      if (typeof x !== 'number' || !Number.isFinite(x)) return NaN;
      if (x === x0) return Number.isFinite(f0) ? y0 : NaN;
      const s = x > x0 ? sides[0] : sides[1];
      extend(s, x);
      const { xs, ys, fs, ds, dir } = s;
      const last = xs.length - 1;
      if (dir * (x - xs[last]) > 0) return NaN;
      // the step that holds x: xs runs away from x0 (up on the right side, down on the left)
      let lo = 0;
      let hi = last;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (dir * (xs[mid] - x) <= 0) lo = mid;
        else hi = mid;
      }
      const h = xs[hi] - xs[lo];
      const t = (x - xs[lo]) / h;
      const u = 1 - t;
      const dy = ys[hi] - ys[lo];
      const b = h * fs[lo] - dy;
      return ys[lo] + t * (dy + u * (b + t * (dy - h * fs[hi] - b + u * ds[hi])));
    };
    curve.start = { f, x0, y0 }; // for euler(X, n) (1.81.0)
    curve.slope = (x) => { // y′(X) (1.86.0): the equation's slope at the solution's point
      const y = curve(x);
      return Number.isFinite(y) ? f(x, y) : NaN;
    };
    curve.accel = (x) => { // y″(X) (1.86.0): the slope's own slope, by the five-point difference (error about h⁴)
      const h = 1e-3 * Math.max(1, Math.abs(x));
      const [a, b, c, d] = [x - 2 * h, x - h, x + h, x + 2 * h].map(curve.slope);
      return (a - 8 * b + 8 * c - d) / (12 * h);
    };
    return curve;
  }

  // A system Y′ = f(x, Y) through (x0, Y0) (1.85.0, for y″ = f(x, y, y′) as Y = [y, y′]): odeCurve's method on each
  // component (Dormand–Prince 5(4), the error the largest of the components' scaled errors, Hairer's interpolant per
  // component). Returns y = Y[0] as a function of x, with .slope(x) = Y[1]; NaN where the solution ends (a component
  // passes 1e15, f stops being a number, the step falls below 1e-12 of x, or ODE_STEPS steps on that side). odeCurve is
  // kept as it is for dy/dx = … (one component, no arrays: the common case stays as fast as it was).
  function odeSystem(f, x0, Y0) {
    const m = Y0.length;
    const finite = (Y) => !!Y && Y.every(Number.isFinite);
    const F0 = f(x0, Y0);
    const side = (dir) => ({ dir, xs: [x0], ys: [Y0], fs: [F0], ds: [Y0.map(() => 0)], h: 0, done: !finite(F0) });
    const sides = [side(1), side(-1)];
    const C = [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1];
    const A = [[], [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9], [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729], [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656], [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]];
    const E = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40];
    const D = [-12715105075 / 11282082432, 0, 87487479700 / 32700410799, -10690763975 / 1880347072, 701980252875 / 199316789632, -1453857185 / 822651844, 69997945 / 29380423];
    // one step: [Y at x + h, f there, the error ratio against the tolerance, the interpolant's last terms], or null
    const step = (x, Y, FX, h) => {
      const k = [FX];
      for (let i = 1; i < 7; i++) {
        const Yi = Y.slice();
        for (let j = 0; j < i; j++) for (let c = 0; c < m; c++) Yi[c] += h * A[i][j] * k[j][c];
        k[i] = f(x + C[i] * h, Yi);
        if (!finite(k[i])) return null;
      }
      const Y1 = Y.slice();
      for (let j = 0; j < 6; j++) for (let c = 0; c < m; c++) Y1[c] += h * A[6][j] * k[j][c];
      let ratio = 0;
      const d = new Array(m);
      for (let c = 0; c < m; c++) {
        let err = 0;
        let dc = 0;
        for (let j = 0; j < 7; j++) {
          err += E[j] * k[j][c];
          dc += D[j] * k[j][c];
        }
        d[c] = h * dc;
        ratio = Math.max(ratio, Math.abs(h * err) / (ODE_TOL * (1 + Math.max(Math.abs(Y[c]), Math.abs(Y1[c])))));
      }
      return [Y1, k[6], ratio, d];
    };
    const extend = (s, target) => {
      while (!s.done && s.dir * (target - s.xs[s.xs.length - 1]) > 0) {
        if (s.xs.length > ODE_STEPS) {
          s.done = true;
          break;
        }
        const n = s.xs.length - 1;
        const x = s.xs[n];
        const Y = s.ys[n];
        const FX = s.fs[n];
        if (!s.h) {
          let h0 = 0.01 * Math.max(1, Math.abs(x));
          for (let c = 0; c < m; c++) h0 = Math.min(h0, (0.01 * (1 + Math.abs(Y[c]))) / Math.max(1e-9, Math.abs(FX[c])));
          s.h = h0;
        }
        let h = s.h;
        for (;;) {
          if (h < 1e-12 * Math.max(1, Math.abs(x))) {
            s.done = true;
            break;
          }
          const r = step(x, Y, FX, s.dir * h);
          if (!r) {
            h /= 4;
            continue;
          }
          const ratio = r[2];
          if (ratio <= 1 && finite(r[0]) && finite(r[1])) {
            s.xs.push(x + s.dir * h);
            s.ys.push(r[0]);
            s.fs.push(r[1]);
            s.ds.push(r[3]);
            s.h = h * Math.min(5, Math.max(0.2, 0.9 * Math.pow(Math.max(ratio, 1e-10), -0.2)));
            if (r[0].some((v) => Math.abs(v) > 1e15)) s.done = true;
            break;
          }
          h *= Math.max(0.1, 0.9 * Math.pow(ratio, -0.2) || 0.1);
        }
      }
    };
    const at = (x, c) => {
      if (typeof x !== 'number' || !Number.isFinite(x)) return NaN;
      if (x === x0) return finite(F0) ? Y0[c] : NaN;
      const s = x > x0 ? sides[0] : sides[1];
      extend(s, x);
      const { xs, ys, fs, ds, dir } = s;
      const last = xs.length - 1;
      if (dir * (x - xs[last]) > 0) return NaN;
      let lo = 0;
      let hi = last;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (dir * (xs[mid] - x) <= 0) lo = mid;
        else hi = mid;
      }
      const h = xs[hi] - xs[lo];
      const t = (x - xs[lo]) / h;
      const u = 1 - t;
      const dy = ys[hi][c] - ys[lo][c];
      const b = h * fs[lo][c] - dy;
      return ys[lo][c] + t * (dy + u * (b + t * (dy - h * fs[hi][c] - b + u * ds[hi][c])));
    };
    const curve = (x) => at(x, 0);
    curve.slope = (x) => at(x, 1);
    return curve;
  }

  const EULER_PATH = 2000; // euler(X, n) draws its steps when n is at most this
  // Euler's method (1.81.0): from the start of `curve` (odeCurve's .start) to x = X in n equal steps.
  // { h, xs, ys, y }: xs/ys hold the start, the first 8 steps and the last 2; y is NaN where a slope on the way isn't a
  // number. n is a whole number from 1 to 10⁶.
  function eulerSteps(curve, X, n) {
    if (!curve.start) throw new MathError('euler(X, n) steps along a first-order equation dy/dx = …, not y″ = …');
    const { f, x0, y0 } = curve.start;
    if (!Number.isInteger(n) || n < 1 || n > 1e6) throw new MathError(`euler(X, n): n is how many steps, a whole number from 1 to 1,000,000 (not ${format(n)})`);
    if (!Number.isFinite(X)) throw new MathError('euler(X, n): X is the x to reach, a number');
    const h = (X - x0) / n;
    const xs = [x0];
    const ys = [y0];
    const path = n <= EULER_PATH ? [[x0, y0]] : null; // every step, to draw
    let y = y0;
    for (let k = 0; k < n; k++) {
      const x = x0 + k * h;
      y += h * f(x, y);
      const x1 = k === n - 1 ? X : x0 + (k + 1) * h;
      if (k < 8 || k >= n - 2) {
        xs.push(x1);
        ys.push(y);
      }
      if (path) path.push([x1, y]);
    }
    return { h, xs, ys, path, y: Number.isFinite(y) ? y : NaN };
  }

  const RSUM_DRAW = 2000; // a Riemann sum row draws its rectangles when n is at most this
  const EXT_SAMPLES = 8; // upper and lower sums: each part is sampled at its ends and 7 points between (1.86.0)
  const GOLDEN = (Math.sqrt(5) - 1) / 2;
  // Riemann sums (1.82.0): [a, b] in n equal parts; f(t) is the height at t. kind: left, right, mid (the middle of each
  // part), trap (trapezoids), upper or lower (the largest or smallest height on the part, 1.86.0). { value, dx, parts }
  // with parts, when `draw` and n ≤ RSUM_DRAW, as [x0, x1, h0, h1]: a rectangle (h0 = h1) or a trapezoid; upper and lower
  // add a 5th, the t where the height was found. The heights are added first (Kahan) and multiplied by Δx once: one
  // rounding for the product instead of n. b < a gives Δx < 0, as an integral would.
  function riemann(f, a, b, n, kind, draw, v = 'x') {
    const word = `${kind}sum`;
    if (!Number.isFinite(a) || !Number.isFinite(b)) throw new MathError(`${word}(f, a, b, n): a and b are where the sum starts and ends, numbers`);
    if (!Number.isInteger(n) || n < 1 || n > MAX_TERMS) throw new MathError(`${word}(f, a, b, n): n is how many parts, a whole number from 1 to ${MAX_TERMS.toLocaleString('en-US')} (not ${format(n)})`);
    const dx = (b - a) / n;
    const at = (k) => (k === n ? b : a + k * dx);
    const height = (t) => {
      const y = f(t);
      if (typeof y !== 'number') throw new MathError(`${word}: the height must be a number (not a list, a matrix or a complex number)`);
      if (!Number.isFinite(y)) throw new MathError(`${word}: the height isn’t defined at ${v} = ${format(parseFloat(t.toPrecision(12)))}`);
      return y;
    };
    // The largest (sign 1) or smallest (−1) height on [x0, x1], as [t, height]: the best of EXT_SAMPLES + 1 samples, then a
    // golden-section search between the samples either side of it, down to 1e-7 of that gap (a smooth peak between two
    // samples is found to about 1e-14 of its height). A spike narrower than a sample gap can be missed. When the best sample
    // is an end and one probe 1e-7 of a gap inside it is no better, that end is the answer: golden-section search assumes the
    // height has one peak between the samples, and then it would come back to the end too (1.87.0: a monotone height, the
    // usual exercise, costs 10 heights a part instead of 45; lowersum(…, 3000) inside an equation took 3.9 s, now 0.9 s).
    const extreme = (x0, x1, sign) => {
      const m = EXT_SAMPLES;
      const at = (j) => (j >= m ? x1 : x0 + (j / m) * (x1 - x0));
      let bj = 0;
      let bv = -Infinity;
      for (let j = 0; j <= m; j++) {
        const y = sign * height(at(j));
        if (y > bv) {
          bv = y;
          bj = j;
        }
      }
      if (bj === 0 || bj === m) {
        const g = ((x1 - x0) / m) * 1e-7;
        if (sign * height(bj === 0 ? x0 + g : x1 - g) <= bv) return [at(bj), sign * bv];
      }
      let bt = at(bj);
      let lo = at(Math.max(0, bj - 1));
      let hi = at(Math.min(m, bj + 1));
      const stop = Math.abs(hi - lo) * 1e-7;
      let c = hi - GOLDEN * (hi - lo);
      let d = lo + GOLDEN * (hi - lo);
      let fc = sign * height(c);
      let fd = sign * height(d);
      while (Math.abs(hi - lo) > stop) {
        if (fc > fd) {
          hi = d;
          d = c;
          fd = fc;
          c = hi - GOLDEN * (hi - lo);
          fc = sign * height(c);
        } else {
          lo = c;
          c = d;
          fc = fd;
          d = lo + GOLDEN * (hi - lo);
          fd = sign * height(d);
        }
        if (c === d) break; // the gap is down to one float
      }
      if (fc > bv) [bt, bv] = [c, fc];
      if (fd > bv) [bt, bv] = [d, fd];
      return [bt, sign * bv];
    };
    const parts = draw && n <= RSUM_DRAW ? [] : null;
    let S = 0;
    let comp = 0; // Kahan
    let mag = 0; // Σ|heights|, for a sum that cancels to rounding (1.86.0)
    const add = (y) => {
      mag += Math.abs(y);
      const d = y - comp;
      const t = S + d;
      comp = t - S - d;
      S = t;
    };
    let prev = kind === 'trap' ? height(a) : 0;
    for (let k = 0; k < n; k++) {
      const x0 = at(k);
      const x1 = at(k + 1);
      let h0;
      let h1;
      if (kind === 'trap') {
        h0 = prev;
        h1 = prev = height(x1);
        add((h0 + h1) / 2);
      } else if (kind === 'upper' || kind === 'lower') {
        const [t, y] = extreme(x0, x1, kind === 'upper' ? 1 : -1);
        h0 = h1 = y;
        add(y);
        if (parts) {
          parts.push([x0, x1, y, y, t]);
          continue;
        }
      } else {
        h0 = h1 = height(kind === 'left' ? x0 : kind === 'right' ? x1 : a + (k + 0.5) * dx);
        add(h0);
      }
      if (parts) parts.push([x0, x1, h0, h1]);
    }
    return { value: Math.abs(S) <= CANCELLED * mag ? 0 : S * dx, dx, parts };
  }

  let seriesK = 11;
  function seriesSum(term, a) {
    let S = 0;
    let comp = 0;
    const partial = [];
    const checks = [];
    const blocks = [];
    let blockMax = 0;
    let blockSign = null; // the one sign of the block's terms, or 0 when they have both
    let lastSign = 0;
    let count = 0;
    let tinyRun = 0;
    let prevAbs = Infinity;
    let prevSign = 0;
    let sameRun = 0; // terms in a row of one sign, each no smaller than the last
    let growRun = 0; // terms in a row, each no smaller than the last
    let alternating = true;
    const lastSums = []; // the latest 64 sums and terms, for a sum that shrinks like rⁿ
    const lastTerms = [];
    const N = 2 ** seriesK;
    for (let n = a; count < N; n++) {
      const t = term(n);
      if (!Number.isFinite(t)) {
        // terms of one sign that grow past the largest number (Σ 2ⁿ at n = 1024): the sum is ∞ too
        if (!Number.isNaN(t) && sameRun >= 8 && Math.sign(t) === prevSign) return { value: t };
        if (!Number.isNaN(t) && growRun >= 8) return { why: 'terms' }; // Σ (−2)ⁿ
        return { why: Number.isNaN(t) ? 'undefined' : 'infinite', at: n };
      }
      sameRun = Math.sign(t) === prevSign && Math.abs(t) >= prevAbs ? sameRun + 1 : 0;
      growRun = Math.abs(t) >= prevAbs ? growRun + 1 : 0;
      const y = S + t;
      comp += Math.abs(S) >= Math.abs(t) ? S - y + t : t - y + S;
      S = y;
      count++;
      const tot = S + comp;
      const at = Math.abs(t);
      const sg = Math.sign(t);
      lastSums.push(tot);
      lastTerms.push(t);
      if (lastSums.length > 64) {
        lastSums.shift();
        lastTerms.shift();
      }
      if (count <= 64) {
        partial.push(tot);
        if (count > 1 && !(sg !== 0 && sg === -prevSign)) alternating = false;
      }
      prevSign = sg;
      blockMax = Math.max(blockMax, at);
      if (sg) blockSign = blockSign === null ? sg : blockSign === sg ? sg : 0;
      if ((count & (count - 1)) === 0) {
        checks.push(tot);
        blocks.push(blockMax);
        lastSign = blockSign || 0;
        blockMax = 0;
        blockSign = null;
      }
      // what is left is about t/(1 − r) for terms shrinking by r: 1/n³ at n = 5·10⁵ has tiny terms but 2·10⁻¹² to go
      const r = at / prevAbs;
      if (r < 1 && at <= 1e-17 * (1 - r) * Math.abs(tot)) tinyRun++;
      else tinyRun = 0;
      prevAbs = at;
      if (tinyRun >= 8 && count >= 16) {
        const far = [2 ** 10, 2 ** 15, 2 ** 20].map((k) => term(n + k));
        if (far.every((f) => !Number.isFinite(f) || Math.abs(f) <= 1e-15 * Math.abs(tot))) return { value: tot };
        tinyRun = -Infinity; // not again
      }
    }
    const tot = S + comp;
    const K = blocks.length - 1;
    if (blocks[K] > 0 && blocks[K] >= 0.999 * blocks[K - 1]) return lastSign ? { value: lastSign * Infinity } : { why: 'terms' };
    const d = checks.slice(1).map((c, i) => c - checks[i]);
    const L = d.length;
    const last = d.slice(-5);
    if (last.every((x) => x !== 0 && Math.sign(x) === Math.sign(d[L - 1])) && last.slice(1).every((x, i) => x / last[i] >= 1 - 1e-9)) {
      return { value: Math.sign(d[L - 1]) * Infinity };
    }
    const agree = (est) => {
      let bi = -1;
      let bd = Infinity;
      for (let i = 4; i < est.length; i++) {
        const dd = Math.abs(est[i] - est[i - 1]) / Math.max(Math.abs(est[i]), 1e-300);
        if (dd <= bd) {
          bd = dd;
          bi = i;
        }
      }
      return { value: est[bi], d: bd };
    };
    if (alternating && partial.length === 64) {
      const A = agree(wynnEstimates(partial));
      if (A.d <= 1e-12) return { value: A.value };
    }
    const tol = seriesK >= 20 ? 1e-10 : 1e-8;
    // terms shrinking by a steady ratio r ≤ 0.995 (Σ xⁿ/n at x = 0.99 on a curve): ε on the last 64 sums
    const ratios = lastTerms.slice(1).map((t, i) => Math.abs(t / lastTerms[i]));
    if (lastTerms.every((t) => t !== 0) && Math.max(...ratios) <= 0.995 && Math.max(...ratios) - Math.min(...ratios) <= 0.01) {
      const C = agree(wynnEstimates(lastSums));
      if (C.d <= tol) return { value: C.value };
    }
    const B = agree(wynnEstimates(checks));
    if (B.d <= tol) return { value: B.value };
    return { why: 'slow', tot };
  }
  // A sum or product with an infinite end: term(k) for k from a to b, one of them ±∞. Products are e^Σ ln (factors above 0).
  // One number (`one`): what can't be worked out says why; a point of a curve is NaN there instead.
  function endlessSum(term, a, b, times, name, one) {
    if (a === Infinity || b === -Infinity) throw new MathError(`A ${times ? 'product' : 'sum'} needs finite limits`);
    let zero = false;
    const f = times
      ? (k) => {
        const v = term(k);
        if (v === 0) zero = true;
        if (v < 0) throw new MathError(`A product to ∞ needs factors above 0 (the one at ${name} = ${k} is ${format(v)})`);
        return v === 0 ? 0 : Math.log(v);
      }
      : term;
    const parts = [];
    if (b === Infinity && a !== -Infinity) parts.push(seriesSum(f, a));
    else if (a === -Infinity && b !== Infinity) parts.push(seriesSum((m) => f(-m), -b));
    else {
      // both ways: half the terms each, so the two stay within MAX_WORK
      const keep = seriesK;
      seriesK--;
      try {
        parts.push(seriesSum(f, 0), seriesSum((m) => f(-m), 1));
      } finally {
        seriesK = keep;
      }
    }
    if (zero) return 0;
    let total = 0;
    for (const r of parts) {
      if (r.why) {
        if (!one) return NaN;
        if (r.why === 'undefined') throw new MathError(`The term at ${name} = ${r.at} isn’t defined`);
        if (r.why === 'infinite') throw new MathError(`The term at ${name} = ${r.at} is infinite`);
        if (r.why === 'terms') throw new MathError(`This ${times ? 'product' : 'sum'} doesn’t settle: its ${times ? 'factors don’t go to 1' : 'terms don’t go to 0'}`);
        throw new MathError(`This ${times ? 'product' : 'sum'} settles too slowly to work out (it may not settle at all)`);
      }
      total += r.value;
    }
    if (Number.isNaN(total)) {
      if (one) throw new MathError(`This ${times ? 'product' : 'sum'} doesn’t settle: one part goes to ∞, the other to −∞`);
      return NaN;
    }
    return times ? Math.exp(total) : total;
  }

  // Evaluate a whole list of rows. Returns per-row results plus graphables.
  // ---------- tables ----------
  // A table row is { table: { cols: [{ name: 'x_1', cells: ['1', '2', ''] }, ...] } } (plus the usual id/text/color/hidden).
  // Each column is a list variable (x_1 = [1, 2]) that any other row can use; the first column is plotted against each of the
  // others. Cells are expressions; a blank cell in the middle is an undefined value, blank lines at the end are ignored.
  const TABLE_NAME_RE = /^[a-zA-Z]+(?:_[a-zA-Z0-9]+)?$/;
  const TABLE_GRAPH_VARS = new Set(['x', 'y', 't', 'r', THETA]);

  // A column may instead have a formula (`formula: 'x_1^2'`, header "y_2 = x_1^2" or just "x_1^2"): its values are worked out from it,
  // its cells are ignored, and a formula column needs no name (it is then plotted but can't be used by other rows).
  function tableColumns(table) {
    const cols = (table && Array.isArray(table.cols) ? table.cols : []).map((c) => ({
      name: String((c && c.name) || '').trim(),
      cells: (c && Array.isArray(c.cells) ? c.cells : []).map((v) => String(v ?? '')),
      formula: String((c && c.formula) || '').trim(),
    }));
    let n = 0;
    for (const c of cols) if (!c.formula) c.cells.forEach((v, k) => v.trim() && (n = Math.max(n, k + 1)));
    return { cols, n };
  }

  // The plain text a table row stores in `text` (search, previews, and "is this row empty").
  function tableText(table) {
    const { cols } = tableColumns(table);
    return `table ${cols.map((c) => c.name || c.formula || '?').join(', ')}`;
  }

  // A column header as typed → { name, formula }: "y_2 = x_1^2" → both; "x_1^2" (not a name) → a formula alone; "y2" → the name y_2.
  // `readName` turns what was typed into a name (x1 → x_1); the default only trims.
  function readTableHeader(text, readName = (s) => s.trim()) {
    const t = String(text || '');
    const eq = t.indexOf('=');
    if (eq >= 0 && !/[<>!]/.test(t[eq - 1] || '') && t[eq + 1] !== '=') {
      const name = readName(t.slice(0, eq));
      const formula = t.slice(eq + 1).trim();
      if (!name || TABLE_NAME_RE.test(name)) return { name, formula };
    }
    const name = readName(t);
    if (!name || TABLE_NAME_RE.test(name)) return { name, formula: '' };
    return { name: '', formula: t.trim() };
  }

  function tableProblem(cols) {
    if (!cols.length) return 'An empty table';
    const seen = new Set();
    for (const c of cols) {
      if (!c.name && c.formula) continue;
      if (!c.name) return 'Every column needs a name, like x_1';
      if (!TABLE_NAME_RE.test(c.name)) return `“${c.name}” can’t name a column: use a name like x_1 or y_2`;
      if (TABLE_GRAPH_VARS.has(c.name)) return `“${c.name}” is a graph variable: name the column ${c.name}_1`;
      if (RESERVED.has(c.name)) return `“${c.name}” is a built-in name`;
      if (seen.has(c.name)) return `Two columns are called “${c.name}”`;
      seen.add(c.name);
    }
    return null;
  }

  function evaluate(rows, opts = {}) {
    if (!rows.some((r) => r && r.table)) return evaluateRows(rows, opts);
    // Expand each table into rows the evaluator already understands: one list definition per column, one points row per
    // pair (first column, other column). They go after the real rows and their results are folded back into the table's.
    const expanded = rows.map((r) => (r && r.table ? { text: '' } : r));
    const plans = new Map(); // row index → { cols, defs: [index], pairs: [index], problem }
    rows.forEach((r, i) => {
      if (!r || !r.table) return;
      const { cols, n } = tableColumns(r.table);
      const problem = tableProblem(cols);
      const plan = { cols, n, defs: [], pairs: [], problem };
      plans.set(i, plan);
      if (problem) return;
      for (const c of cols) {
        plan.defs.push(expanded.length);
        if (c.formula) {
          expanded.push({ text: c.name ? `${c.name} = ${c.formula}` : `(${c.formula})` });
          continue;
        }
        const cells = c.cells.slice(0, n).concat(Array(Math.max(0, n - c.cells.length)).fill(''));
        expanded.push({ text: `${c.name} = [${cells.map((v) => (v.trim() ? `(${v})` : '0/0')).join(', ')}]` });
      }
      const ref = (c) => c.name || `(${c.formula})`;
      for (const c of cols.slice(1)) {
        plan.pairs.push(expanded.length);
        expanded.push({ text: `(${ref(cols[0])}, ${ref(c)})` });
      }
    });
    const all = evaluateRows(expanded, opts);
    return rows.map((r, i) => {
      const plan = plans.get(i);
      if (!plan) return all[i];
      if (plan.problem) return { kind: 'error', message: plan.problem, table: true };
      const values = plan.defs.map((k) => all[k]);
      const label = (c) => c.name || c.formula;
      const bad = values.findIndex((v) => v.kind === 'error');
      if (bad >= 0) {
        // Point at the cell: the first one that doesn't parse on its own (a name defined elsewhere is fine here)
        const col = plan.cols[bad];
        if (col.formula) return { kind: 'error', message: `${label(col)}: ${values[bad].message}`, missing: values[bad].missing, table: true, column: bad };
        for (let k = 0; k < plan.n; k++) {
          const cell = (col.cells[k] || '').trim();
          if (!cell) continue;
          try {
            parseTokens(tokenize(rewrite(cell), RESERVED));
          } catch (err) {
            return { kind: 'error', message: `${col.name}, line ${k + 1}: ${err.message}`, table: true, column: bad, cell: k };
          }
        }
        return { kind: 'error', message: `${col.name}: ${values[bad].message}`, missing: values[bad].missing, table: true, column: bad };
      }
      const single = plan.cols.findIndex((c, k) => c.formula && !Array.isArray(values[k].value));
      if (single >= 0) {
        const c = plan.cols[single];
        return { kind: 'error', message: `${label(c)}: a column needs one value per line; use another column in it, like ${plan.cols[0].name && plan.cols[0] !== c ? plan.cols[0].name : 'x_1'}^2`, table: true, column: single };
      }
      const columns = plan.cols.map((c, k) => ({ name: c.name, values: values[k].value, ...(c.formula ? { formula: c.formula } : {}) }));
      const points = [];
      for (const k of plan.pairs) if (all[k].kind === 'points') points.push(...all[k].points);
      if (plan.cols.length < 2) return { kind: 'table', table: true, columns };
      return { kind: 'points', table: true, columns, points };
    });
  }

  // ---------- least squares (regression rows) ----------

  // Fitted values by what they depend on (the row, the angle unit and the values it reads), so typing in another row
  // doesn't fit again. A few entries: the rows in one note.
  const FIT_MEMO = new Map();
  const memoFit = (key, make) => {
    if (FIT_MEMO.has(key)) {
      const v = FIT_MEMO.get(key);
      FIT_MEMO.delete(key);
      FIT_MEMO.set(key, v); // most recently used last
      return { theta: v.theta.slice(), linear: v.linear };
    }
    const v = make();
    FIT_MEMO.set(key, { theta: v.theta.slice(), linear: v.linear });
    if (FIT_MEMO.size > 24) FIT_MEMO.delete(FIT_MEMO.keys().next().value);
    return v;
  };

  // Solutions by what they depend on (1.71.0; key from `readsKey`): a row's solutions, in one variable or a system, are
  // worked out again only when the row or something it reads changes. Before, every evaluation solved every such row
  // again (3–14 ms each, up to ~50 ms for a system), so a slider playing elsewhere, or typing in another row, paid for all
  // of them each frame. Stored and handed out as copies (`structuredClone`): callers add to what they get.
  const SOLVE_MEMO = new Map();
  const SOLVE_MEMO_MAX = 48;
  const memoSolve = (key, make) => {
    if (key !== null && SOLVE_MEMO.has(key)) {
      const v = SOLVE_MEMO.get(key);
      SOLVE_MEMO.delete(key);
      SOLVE_MEMO.set(key, v); // most recently used last
      return structuredClone(v);
    }
    const v = make();
    if (key !== null) {
      SOLVE_MEMO.set(key, structuredClone(v));
      if (SOLVE_MEMO.size > SOLVE_MEMO_MAX) SOLVE_MEMO.delete(SOLVE_MEMO.keys().next().value);
    }
    return v;
  };
  // JSON for a key: NaN, ∞ and −∞ kept apart (plain JSON writes null for all three)
  const keyJSON = (v) => JSON.stringify(v, (_, x) => (typeof x === 'number' && !Number.isFinite(x) ? `#${x}` : x));

  const sumSq = (r) => {
    let s = 0;
    for (const v of r) s += v * v;
    return s;
  };

  // Solve the square system M d = v by Gaussian elimination with partial pivoting; null when it is singular.
  function solveSquare(M, v) {
    const n = v.length;
    const A = M.map((row, i) => [...row, v[i]]);
    for (let c = 0; c < n; c++) {
      let piv = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (!(Math.abs(A[piv][c]) > 1e-300)) return null;
      [A[c], A[piv]] = [A[piv], A[c]];
      for (let r = c + 1; r < n; r++) {
        const f = A[r][c] / A[c][c];
        if (f) for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k];
      }
    }
    const d = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) {
      let t = A[r][n];
      for (let k = r + 1; k < n; k++) t -= A[r][k] * d[k];
      d[r] = t / A[r][r];
    }
    return d.every(Number.isFinite) ? d : null;
  }

  // Least squares for J d ≈ b (J given as columns), by Householder QR: better conditioned than the normal equations, which
  // matters for polynomial fits. Columns that add nothing new (rank deficient) get 0. Returns d.
  function leastSquares(cols, b) {
    const m = b.length;
    const q = cols.length;
    const A = cols.map((c) => Float64Array.from(c));
    const y = Float64Array.from(b);
    const diag = new Array(q).fill(0);
    const scale = Math.max(1e-300, ...cols.map((c) => Math.sqrt(sumSq(c))));
    for (let j = 0; j < q; j++) {
      let norm = 0;
      for (let i = j; i < m; i++) norm += A[j][i] * A[j][i];
      norm = Math.sqrt(norm);
      if (norm <= 1e-12 * scale) continue; // nothing new in this column
      const alpha = A[j][j] > 0 ? -norm : norm;
      const v = new Float64Array(m);
      for (let i = j; i < m; i++) v[i] = A[j][i];
      v[j] -= alpha;
      const vv = sumSq(v);
      if (!(vv > 0)) continue;
      const reflect = (w) => {
        let dot = 0;
        for (let i = j; i < m; i++) dot += v[i] * w[i];
        const f = (2 * dot) / vv;
        for (let i = j; i < m; i++) w[i] -= f * v[i];
      };
      for (let k = j; k < q; k++) reflect(A[k]);
      reflect(y);
      diag[j] = A[j][j];
    }
    const d = new Array(q).fill(0);
    for (let j = q - 1; j >= 0; j--) {
      if (!diag[j]) continue;
      let t = y[j];
      for (let k = j + 1; k < q; k++) t -= A[k][j] * d[k];
      d[j] = t / A[j][j];
    }
    return d;
  }

  const TRIG_CALLS = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot']);
  // Functions whose bracket-less argument takes the whole plain product after it (sin 2x = sin(2x)); see functionArgument.
  const RUN_ON = new Set([...TRIG_CALLS, 'arcsin', 'arccos', 'arctan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'ln', 'log', 'exp']);

  // The strongest frequencies in data ys at xs (radians per unit of x), best first: a least-squares periodogram. For each ω
  // on a grid from half a cycle over the data to the fastest the spacing shows (π / median gap), fit y ≈ A sin ωx + B cos ωx
  // + C and score the variation it explains. Returns up to `count` local maxima. At most 400 points are used.
  function periodogramPeaks(xs, ys, count = 3) {
    if (xs.length > 400) {
      const step = xs.length / 400;
      const ix = Array.from({ length: 400 }, (_, i) => Math.floor(i * step));
      xs = ix.map((i) => xs[i]);
      ys = ix.map((i) => ys[i]);
    }
    const n = xs.length;
    if (n < 4) return [];
    const sorted = [...xs].sort((a, b) => a - b);
    const range = sorted[n - 1] - sorted[0];
    const gaps = [];
    for (let i = 1; i < n; i++) if (sorted[i] > sorted[i - 1]) gaps.push(sorted[i] - sorted[i - 1]);
    if (!(range > 0) || !gaps.length) return [];
    gaps.sort((a, b) => a - b);
    const lo = Math.PI / range;
    const hi = Math.PI / gaps[gaps.length >> 1];
    const steps = Math.max(2, Math.min(2000, Math.ceil((5 * range * (hi - lo)) / (2 * Math.PI))));
    const ym = ys.reduce((a, b) => a + b, 0) / n;
    const yc = ys.map((y) => y - ym);
    const power = new Float64Array(steps + 1);
    const s = new Float64Array(n);
    const c = new Float64Array(n);
    for (let g = 0; g <= steps; g++) {
      const w = lo + ((hi - lo) * g) / steps;
      let sm = 0;
      let cm = 0;
      for (let i = 0; i < n; i++) {
        s[i] = Math.sin(w * xs[i]);
        c[i] = Math.cos(w * xs[i]);
        sm += s[i];
        cm += c[i];
      }
      sm /= n;
      cm /= n;
      let ss = 0;
      let cc = 0;
      let sc = 0;
      let ys_ = 0;
      let yc_ = 0;
      for (let i = 0; i < n; i++) {
        const si = s[i] - sm;
        const ci = c[i] - cm;
        ss += si * si;
        cc += ci * ci;
        sc += si * ci;
        ys_ += yc[i] * si;
        yc_ += yc[i] * ci;
      }
      const det = ss * cc - sc * sc;
      if (!(det > 1e-12 * (ss * cc || 1))) continue;
      const A = (ys_ * cc - yc_ * sc) / det;
      const B = (yc_ * ss - ys_ * sc) / det;
      power[g] = A * ys_ + B * yc_;
    }
    const peaks = [];
    for (let g = 0; g <= steps; g++) {
      if (!(power[g] > 0)) continue;
      if ((g > 0 && power[g - 1] > power[g]) || (g < steps && power[g + 1] >= power[g])) continue;
      peaks.push({ w: lo + ((hi - lo) * g) / steps, p: power[g] });
    }
    return peaks
      .sort((a, b) => b.p - a.p)
      .slice(0, count)
      .map((k) => k.w);
  }

  // Levenberg–Marquardt from `start`: minimises the sum of squares of res(theta). res returns a Float64Array, or null where
  // the model can't be worked out. Returns { theta, cost }.
  function levenbergMarquardt(res, start) {
    const q = start.length;
    let th = start.slice();
    let r = res(th);
    let cost = r ? sumSq(r) : Infinity;
    if (!Number.isFinite(cost)) return { theta: th, cost: Infinity };
    let lambda = 1e-3;
    for (let it = 0; it < 200 && cost > 0; it++) {
      // the Jacobian by central differences (one side where the other can't be worked out)
      const J = [];
      for (let j = 0; j < q; j++) {
        const h = 6e-6 * Math.max(1, Math.abs(th[j]));
        const up = th.slice();
        up[j] += h;
        const dn = th.slice();
        dn[j] -= h;
        const ru = res(up);
        const rd = res(dn);
        const okU = ru && Number.isFinite(sumSq(ru));
        const okD = rd && Number.isFinite(sumSq(rd));
        if (okU && okD) J.push(ru.map((v, k) => (v - rd[k]) / (2 * h)));
        else if (okU) J.push(ru.map((v, k) => (v - r[k]) / h));
        else if (okD) J.push(r.map((v, k) => (v - rd[k]) / h));
        else J.push(new Float64Array(r.length));
      }
      const A = J.map((a) => J.map((b) => a.reduce((s, v, k) => s + v * b[k], 0)));
      const g = J.map((a) => a.reduce((s, v, k) => s + v * r[k], 0));
      let moved = false;
      while (lambda < 1e12) {
        const M = A.map((row, i) => row.map((v, k) => (i === k ? v + lambda * Math.max(v, 1e-12) : v)));
        const d = solveSquare(M, g.map((v) => -v));
        if (d) {
          const t2 = th.map((v, j) => v + d[j]);
          const r2 = res(t2);
          const c2 = r2 ? sumSq(r2) : Infinity;
          if (Number.isFinite(c2) && c2 <= cost) {
            const gain = cost - c2;
            const small = d.every((v, j) => Math.abs(v) <= 1e-12 * (Math.abs(th[j]) + 1e-12));
            th = t2;
            r = r2;
            cost = c2;
            lambda = Math.max(lambda / 10, 1e-12);
            moved = !(gain <= 1e-10 * (cost + gain) || small);
            break;
          }
        }
        lambda *= 10;
      }
      if (!moved) break;
    }
    return { theta: th, cost };
  }

  // A word of 3 or more letters right before "(" that is no name of ours and no defined name is read letter by letter:
  // rank(A) was r·a·n·k·A and said "Undefined variable “r”". When a row fails that way, unknownCall finds the word and the
  // row says the function isn't known instead, with the nearest name we have (1.78.0). Words with x, y or t in them of 3
  // letters (axy(…)) are left alone: those are more likely products than names.
  const NOT_TYPOS = { fact: 'factorial', root: 'nthroot', sqr: 'sqrt', avg: 'mean', average: 'mean', stddev: 'stdev', std: 'stdev', integral: 'int', integrate: 'int', derivative: 'd/dx (…)', deriv: 'd/dx (…)', nderiv: 'd/dx (…)', ncr: 'nCr', npr: 'nPr', comb: 'nCr', perm: 'nPr', arcsec: 'acos(1/x)', arccsc: 'asin(1/x)', arccot: 'atan(1/x)', asec: 'acos(1/x)', acsc: 'asin(1/x)', acot: 'atan(1/x)' };
  function unknownCall(text, known) {
    const re = /(^|[^A-Za-z_\d])([A-Za-z]{3,})\s*\(/g;
    const src = normalize(text);
    for (let m; (m = re.exec(src)); ) {
      const w = m[2];
      if (known.has(w) || (w.length === 3 && /[xyt]/.test(w))) continue;
      if (NOT_TYPOS[w.toLowerCase()] || splitIdent(w, known).every((part) => part.length === 1)) return w;
    }
    return null;
  }
  // Damerau–Levenshtein (optimal string alignment), ignoring case
  function editDistance(a, b) {
    a = a.toLowerCase();
    b = b.toLowerCase();
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }
  function unknownCallMessage(w) {
    let best = NOT_TYPOS[w.toLowerCase()];
    if (!best) {
      const names = [...Object.keys(BUILTINS), ...Object.keys(ALIASES), ...SPECIAL].filter((n) => /^[A-Za-z]{2,}$/.test(n) && !n.startsWith('el'));
      const limit = w.length <= 4 ? 1 : 2;
      let bestD = limit + 1;
      for (const n of names.sort()) {
        const dist = editDistance(w, n);
        if (dist < bestD) [best, bestD] = [n, dist];
      }
    }
    // a name is offered as name(…); a way of writing it (acos(1/x), d/dx (…)) as itself
    const offer = !best ? '' : /[(/]/.test(best) ? ` — write ${best} instead` : ` — did you mean ${best}(…)?`;
    return `“${w}” isn’t a function Inkwell knows${offer}`;
  }

  function evaluateRows(rows, { angle = 'rad' } = {}) {
    const deg = angle === 'deg';
    const ang = { in: (v) => (deg ? (v * Math.PI) / 180 : v), out: (v) => (deg ? (v * 180) / Math.PI : v) };

    // Pass 1: find user-defined names so "speed*2" isn't split into letters.
    const known = new Set([...RESERVED, 'x', 'y']);
    for (const r of rows) {
      const m = LHS_RE.exec(r.text || '');
      if (m) known.add(m[1]);
    }

    // Pass 2: parse.
    const parsed = rows.map((r, i) => {
      try {
        const p = parseRow(r.text || '', known);
        if (usesRandom(r.text)) markRandom(p, Number.isInteger(r.seed) ? r.seed >>> 0 : hashText(String(r.id ?? `row ${i}`)));
        return p;
      } catch (err) {
        return { kind: 'error', error: err };
      }
    });

    const defs = new Map(); // name → parsed row
    const dupes = new Set();
    for (const p of parsed) {
      if (p.kind !== 'var' && p.kind !== 'func') continue;
      if (defs.has(p.name)) dupes.add(p.name);
      defs.set(p.name, p);
    }

    // Regression rows (data ~ model): the names in them that nothing defines are the unknowns the row fits. They become
    // variables other rows can use, worked out once, when first needed.
    const regs = parsed.filter((p) => p.kind === 'regression');
    for (const p of regs) p.fitNames = [...new Set([...missingNames(p.lhs, new Set()), ...missingNames(p.rhs, new Set())])];
    for (const p of regs) {
      for (const name of p.fitNames) {
        if (defs.has(name)) dupes.add(name);
        defs.set(name, { kind: 'var', name, reg: p });
      }
    }

    const varCache = new Map();
    const funcCache = new Map();
    // the solution in the nearest y(a) = b row above the row being worked out, for y(2) in it (1.80.0)
    let solutionY = null;
    let lastSolution = null;
    const fitCache = new Map(); // regression row → its fit, or the error it gave
    const visiting = new Set();

    function getVar(name) {
      if (varCache.has(name)) return varCache.get(name);
      if (dupes.has(name)) throw new MathError(`“${name}” is defined more than once`);
      const def = defs.get(name);
      if (def.reg) {
        const v = getFit(def.reg).values[name];
        varCache.set(name, v);
        return v;
      }
      if (visiting.has(name)) throw new MathError(`“${name}” depends on itself`);
      visiting.add(name);
      try {
        if (usesX(def.ast)) throw new MathError(`“${name}” can’t depend on x — try ${name}(x) = …`);
        const v = valueOf(def.ast);
        varCache.set(name, v);
        return v;
      } finally {
        visiting.delete(name);
      }
    }

    function getFit(p) {
      if (fitCache.has(p)) {
        const f = fitCache.get(p);
        if (f instanceof Error) throw f;
        return f;
      }
      if (visiting.has(p)) throw new MathError('This fit depends on its own result');
      visiting.add(p);
      try {
        const f = regress(p);
        fitCache.set(p, f);
        return f;
      } catch (err) {
        fitCache.set(p, err);
        throw err;
      } finally {
        visiting.delete(p);
      }
    }

    // The lists a side of a regression reads (by name), each with its values.
    function listsIn(ast, skip) {
      const out = new Map();
      walk(ast, (n, bound) => {
        if (n.t !== 'var' || bound.has(n.n) || skip.has(n.n) || out.has(n.n)) return;
        const def = defs.get(n.n);
        if (!def || def.kind !== 'var' || def.reg) return;
        const v = getVar(n.n);
        if (isList(v)) out.set(n.n, v);
      });
      return out;
    }

    // What a result depends on, as a string: the angle unit, the asts, and the value of every name they read (through
    // functions too), the names in P aside (they are what is being solved or fitted for). Fits are remembered by it
    // (`memoFit`), and since 1.71.0 solutions (`memoSolve`). Values go through `keyJSON`, so NaN and ∞ don't both read null.
    function readsKey(asts, restrict, P) {
      const parts = [angle, ...asts.map((a) => JSON.stringify(a))];
      const seen = new Set(P);
      const visit = (ast) =>
        walk(ast, (n, bound) => {
          const name = n.t === 'var' || n.t === 'call' || n.t === 'prime' ? n.n : null;
          if (!name || bound.has(name) || seen.has(name)) return;
          seen.add(name);
          const def = defs.get(name);
          if (!def) return;
          if (def.kind === 'func') {
            parts.push(`${name}(${def.params})=${JSON.stringify(def.ast)}${JSON.stringify(def.restrict || null)}`);
            visit(def.ast);
            for (const c of def.restrict || []) visit(c.a), visit(c.b);
          } else parts.push(`${name}=${keyJSON(getVar(name))}`);
        });
      for (const a of asts) visit(a);
      if (restrict) {
        parts.push(`{${JSON.stringify(restrict)}}`);
        for (const c of restrict) visit(c.a), visit(c.b);
      }
      return parts.join('|');
    }
    const fitKey = (p, P) => readsKey([p.lhs, p.rhs], p.restrict, P);
    // the key of a row's solutions, or null (no memo) when reading a name throws: then solving shows what it always did
    const solveKey = (what, asts, restrict, P) => {
      try {
        return `${what}|${readsKey(asts, restrict, P)}`;
      } catch (_) {
        return null;
      }
    };

    // Fit a regression row: choose values for its unknowns that make the sum of (left − right)² over the data smallest.
    // Data rows where a list it reads is blank or the left side can't be worked out are left out.
    function regress(p) {
      const names = p.fitNames;
      for (const n of names) if (dupes.has(n)) throw new MathError(`“${n}” is fitted or defined in more than one row`);
      const unknownLists = names.filter((n) => n.includes('_'));
      const P = new Set(names);
      const L = compile(p.lhs, P);
      const R = compile(p.rhs, P);
      const at = (theta) => {
        const s = {};
        names.forEach((n, j) => (s[n] = theta[j]));
        return s;
      };
      const ones = names.map(() => 1);
      const l0 = L(at(ones));
      const r0 = R(at(ones));
      if (!isList(l0) && !isList(r0)) {
        if (unknownLists.length) throw new MathError(`“${unknownLists[0]}” isn’t defined: make a table (+ Table) or a list with that name first`);
        throw new MathError('A regression fits lists: write data ~ model, like y_1 ~ m x_1 + b with a table of x_1 and y_1');
      }
      if (!names.length) throw new MathError('Nothing to fit: use a name that isn’t defined yet, like m in y_1 ~ m x_1 + b');
      const n = isList(l0) ? l0.length : r0.length;
      if (isList(l0) && isList(r0) && l0.length !== r0.length) throw new MathError(`The two sides have different lengths (${l0.length} and ${r0.length})`);
      const lhsFixed = !names.some((name) => usesName(p.lhs, name));
      const data = [...listsIn(p.lhs, P).values(), ...listsIn(p.rhs, P).values()].filter((v) => v.length === n);
      // y_1 ~ m x_1 + b {x_1 < 10}: only the data points where the condition holds, each list in it read at that point (1.37.0)
      let keep = null;
      if (p.restrict) {
        const lists = new Map();
        for (const c of p.restrict) {
          for (const side of [c.a, c.b]) {
            if (names.some((u) => usesName(side, u))) throw new MathError('A { } on a fit picks data points, so it can’t use what is being fitted');
            for (const [name, v] of listsIn(side, P)) lists.set(name, v);
          }
        }
        if (!lists.size) throw new MathError('A { } on a fit picks data points: put a list in it, like {x_1 < 10}');
        for (const [name, v] of lists) if (v.length !== n) throw new MathError(`“${name}” in the { } has ${v.length} items but the data has ${n}`);
        const ok = restriction(p, new Set(lists.keys()));
        keep = (k) => {
          const s = {};
          for (const [name, v] of lists) s[name] = v[k];
          try {
            return ok(s);
          } catch (_) {
            return false;
          }
        };
      }
      const use = [];
      for (let k = 0; k < n; k++) {
        if (keep && !keep(k)) continue;
        if (data.some((v) => !Number.isFinite(v[k]))) continue;
        if (lhsFixed && !Number.isFinite(isList(l0) ? l0[k] : l0)) continue;
        use.push(k);
      }
      if (use.length < names.length) throw new MathError(`Fitting ${names.length} unknown${names.length === 1 ? '' : 's'} (${names.join(', ')}) needs at least ${names.length} data point${names.length === 1 ? '' : 's'}${keep ? ` (the { } leaves ${use.length})` : ''}`);
      const res = (theta) => {
        let l;
        let r;
        try {
          const s = at(theta);
          l = L(s);
          r = R(s);
        } catch (_) {
          return null;
        }
        const out = new Float64Array(use.length);
        use.forEach((k, i) => (out[i] = (isList(l) ? l[k] : l) - (isList(r) ? r[k] : r)));
        return out;
      };
      const rhsLists = listsIn(p.rhs, P);
      // The model as a function of x, when the left side is plain data and the model reads one list (the curve to draw).
      const xname = lhsFixed && rhsLists.size === 1 && !usesX(p.rhs) ? [...rhsLists.keys()][0] : null;
      let modelAt = null;
      if (xname) {
        try {
          const body = compile(subst(p.rhs, xname, { t: 'var', n: 'x' }), new Set([...names, 'x']));
          modelAt = (theta, x) => {
            const s = at(theta);
            s.x = x;
            return body(s);
          };
        } catch (_) {
          modelAt = null;
        }
      }
      // sin, cos, … calls whose argument has an unknown in it: a periodic model
      const trigArgs = [];
      walk(p.rhs, (nd) => {
        if (nd.t === 'call' && TRIG_CALLS.has(nd.n) && nd.args.length === 1 && names.some((u) => usesName(nd.args[0], u))) trigArgs.push(nd.args[0]);
      });

      // Starting points for a periodic model (y_1 ~ a sin(b x_1 + c) + d). Levenberg–Marquardt only finds a frequency when it
      // starts near it, so the strongest frequencies in the data (periodogramPeaks) become starts for each unknown that sets
      // how fast a sin/cos/… argument turns with x. How the rate depends on that unknown is measured: b in sin(b x) (rate = b),
      // p in sin(2π x / p) (rate = 2π / p), or anything else (a scan of values).
      function frequencyGuess() {
        if (!xname || !isList(l0) || !trigArgs.length) return null;
        const xs = use.map((k) => rhsLists.get(xname)[k]);
        const peaks = periodogramPeaks(xs, use.map((k) => l0[k]));
        if (!peaks.length) return null;
        const lo = Math.min(...xs);
        const hi = Math.max(...xs);
        const mid = (lo + hi) / 2;
        const h = 1e-3 * (hi - lo || 1);
        const unit = deg ? 180 / Math.PI : 1;
        const maps = []; // [index of the unknown, rate → value]
        for (const arg of trigArgs) {
          let g;
          try {
            g = compile(subst(arg, xname, { t: 'var', n: 'x' }), new Set([...names, 'x']));
          } catch (_) {
            continue;
          }
          const rateWith = (j, v) => {
            const s = at(ones.map((o, i) => (i === j ? v : o)));
            s.x = mid + h;
            const a = g(s);
            s.x = mid - h;
            return Math.abs((a - g(s)) / (2 * h));
          };
          for (let j = 0; j < names.length; j++) {
            if (!usesName(arg, names[j]) || maps.some(([i]) => i === j)) continue;
            const r1 = rateWith(j, 1);
            const r2 = rateWith(j, 2);
            if (!Number.isFinite(r1) || !Number.isFinite(r2) || !(r1 > 0) || Math.abs(r2 - r1) <= 1e-9 * (r1 + r2)) continue;
            if (Math.abs(r2 - 2 * r1) <= 1e-6 * r2) maps.push([j, (w) => w / r1]);
            else if (Math.abs(r1 - 2 * r2) <= 1e-6 * r1) maps.push([j, (w) => r1 / w]);
            else {
              const grid = Array.from({ length: 81 }, (_, i) => 10 ** (-4 + i / 10)).map((v) => [v, rateWith(j, v)]);
              maps.push([j, (w) => {
                let best = null;
                for (const [v, r] of grid) {
                  const d = Math.abs(Math.log(r / w));
                  if (r > 0 && Number.isFinite(d) && (!best || d < best[1])) best = [v, d];
                }
                return best && best[1] < Math.log(1.5) ? best[0] : NaN;
              }]);
            }
            break; // one frequency per argument: sin(a b x) is set by a alone
          }
        }
        return maps.length ? { peaks: peaks.map((w) => w * unit), maps } : null;
      }
      // Starts from the guess, each frequency multiplied by `mult` (½ and 2 are tried when nothing fits: cos(b x)² turns twice
      // as fast as b says). Two or more frequencies (a sin(b x) + c sin(d x)) get different peaks first.
      function frequencyStarts(guess, mult) {
        if (!guess) return [];
        const { peaks, maps } = guess;
        const k = maps.length;
        const combos = [];
        const pick = (chosen) => {
          if (chosen.length === k) return combos.push(chosen.map((i) => peaks[i]));
          for (let i = 0; i < peaks.length; i++) if (!chosen.includes(i)) pick([...chosen, i]);
        };
        if (k > 1) pick([]);
        combos.sort((x, y) => x.reduce((s, w) => s + peaks.indexOf(w), 0) - y.reduce((s, w) => s + peaks.indexOf(w), 0));
        const starts = [...combos.slice(0, 6), ...peaks.map((w) => maps.map(() => w))];
        const hold = maps.map(([j]) => j);
        return starts
          .map((ws) => {
            const t = ones.slice();
            maps.forEach(([j, f], i) => (t[j] = f(ws[i] * mult)));
            return { theta: t, hold };
          })
          .filter(({ theta: t }) => t.every(Number.isFinite));
      }

      // The same fit written more plainly: sign flips and whole or half periods that change nothing, everywhere (checked on
      // the data and on points between and beyond it), turn a = −2.5, b = −0.5, c = 49.27 into a = 2.5, b = 0.5, c = 1.
      // Fewer negative values first (amplitudes and offsets before phases), then smaller ones.
      function tidyPeriodic(theta) {
        if (!modelAt || !trigArgs.length || names.length > 6) return theta;
        const lo = Math.min(...use.map((k) => rhsLists.get(xname)[k]));
        const hi = Math.max(...use.map((k) => rhsLists.get(xname)[k]));
        const span = hi - lo || 1;
        const probes = [-0.41, 0.0713, 0.2357, 0.5, 0.618, 0.7071, 0.9239, 1.37].map((f) => lo + f * span);
        const ref = probes.map((x) => modelAt(theta, x));
        const rRef = res(theta);
        if (!rRef || !ref.every(Number.isFinite)) return theta;
        const near = (a, b) => Math.abs(a - b) <= 1e-9 * (1 + Math.abs(b));
        const same = (t) => {
          if (!probes.every((x, i) => near(modelAt(t, x), ref[i]))) return false;
          const r = res(t);
          return !!r && r.every((v, k) => Math.abs(v - rRef[k]) <= 1e-9 * (1 + Math.abs(isList(l0) ? l0[use[k]] : l0)));
        };
        // a negative amplitude or offset reads worse than a negative phase: count those first
        const inside = names.map((u) => trigArgs.some((a) => usesName(a, u)));
        const negsOut = (t) => t.filter((v, i) => v < 0 && !inside[i]).length;
        const negs = (t) => t.filter((v) => v < 0).length;
        const size = (t) => t.reduce((a, v) => a + Math.abs(v), 0);
        let best = theta;
        const better = (t) =>
          negsOut(t) < negsOut(best) ||
          (negsOut(t) === negsOut(best) && (negs(t) < negs(best) || (negs(t) === negs(best) && size(t) < size(best) * (1 - 1e-9))));
        const flipped = (t, mask) => t.map((v, i) => (mask & (1 << i) ? -v : v));
        const flips = () => {
          const from = best;
          for (let mask = 1; mask < 1 << names.length; mask++) {
            const t = flipped(from, mask);
            if (better(t) && same(t)) best = t;
          }
        };
        flips();
        const turn = deg ? 360 : 2 * Math.PI;
        for (let j = 0; j < names.length; j++) {
          if (!trigArgs.some((a) => usesName(a, names[j]))) continue;
          const from = best;
          const periods = [turn];
          from.forEach((v, i) => {
            if (i !== j && v) periods.push(turn / Math.abs(v), turn * Math.abs(v));
          });
          for (const P of periods) {
            for (const v of [from[j], from[j] + P / 2, -from[j], -from[j] + P / 2]) {
              const reduced = v - P * Math.round(v / P);
              for (let mask = 0; mask < 1 << names.length; mask++) {
                if (mask & (1 << j)) continue;
                const t = flipped(from, mask);
                t[j] = reduced;
                if (better(t) && same(t)) best = t;
              }
            }
          }
        }
        flips();
        return best;
      }

      const solved = memoFit(fitKey(p, P), () => {
        const f = solveFit();
        f.theta = snapTiny(f.theta);
        if (!f.linear) f.theta = tidyPeriodic(f.theta);
        return f;
      });
      const theta = solved.theta;
      // round-off like h = −5·10⁻¹⁷ in an exact fit: a value that tiny which changes nothing becomes 0
      function snapTiny(theta) {
        const r0 = res(theta);
        if (!r0) return theta;
        let cost = sumSq(r0);
        const scale = Math.max(1, sumSq(r0.map((_, k) => (isList(l0) ? l0[use[k]] : l0))));
        const big = Math.max(...theta.map(Math.abs));
        theta.forEach((v, j) => {
          if (!v || Math.abs(v) > 1e-9 * Math.max(1, big)) return;
          const t = theta.slice();
          t[j] = 0;
          const r = res(t);
          const c = r ? sumSq(r) : Infinity;
          if (c <= cost + 1e-20 * scale) {
            theta = t;
            cost = c;
          }
        });
        return theta;
      }
      function solveFit() {
        // A model that is linear in its unknowns (y ~ m x + b, y ~ a x^2 + b x + c) is solved exactly. Otherwise
        // Levenberg–Marquardt from a few starting points, keeping the best.
        let theta = null;
        const base = res(names.map(() => 0));
        if (base && Number.isFinite(sumSq(base))) {
          const cols = names.map((_, j) => {
            const e = names.map((__, i) => (i === j ? 1 : 0));
            const rj = res(e);
            return rj ? rj.map((v, k) => v - base[k]) : null;
          });
          const linear =
            cols.every((c) => c && c.every(Number.isFinite)) &&
            [names.map((_, j) => 0.37 + 1.3 * j), names.map((_, j) => (j % 2 ? 2.1 : -1.7))].every((t) => {
              const rt = res(t);
              if (!rt) return false;
              const tol = 1e-9 * (1 + Math.sqrt(sumSq(rt)) + Math.sqrt(sumSq(base)));
              return rt.every((v, k) => Math.abs(v - (base[k] + cols.reduce((s, c, j) => s + c[k] * t[j], 0))) <= tol * (1 + Math.abs(v)));
            });
          if (linear) return { theta: leastSquares(cols, Array.from(base, (v) => -v)), linear: true };
        }
        if (!theta) {
          let best = null;
          const ys = lhsFixed && isList(l0) ? use.map((k) => l0[k]) : [];
          const spread = ys.length ? sumSq(ys.map((y) => y - ys.reduce((a, b) => a + b, 0) / ys.length)) : 0;
          const plain = [ones, names.map(() => 0.5), names.map(() => -1), names.map(() => 0.1), names.map(() => 3)].map((theta) => ({ theta, hold: [] }));
          const guess = frequencyGuess();
          const tryStart = ({ theta: start, hold }) => {
            let from = start;
            if (hold.length) {
              // frequency held: fit the amplitude, phase and offset to it first, or the first steps wander off it
              const free = names.map((_, i) => i).filter((i) => !hold.includes(i));
              const fill = (phi) => {
                const t = start.slice();
                free.forEach((i, k) => (t[i] = phi[k]));
                return t;
              };
              from = fill(levenbergMarquardt((phi) => res(fill(phi)), free.map((i) => start[i])).theta);
            }
            const f = levenbergMarquardt(res, from);
            if (!best || f.cost < best.cost) best = f;
          };
          // Stop once a fit explains 99.99% of the variation (99% for a frequency from the data: noisy data never gets to
          // 99.99%, and each start costs tens of ms on a long table). Plain starts are skipped when a frequency start explains 95%.
          const good = (share) => best && best.cost <= share * spread;
          for (const s of frequencyStarts(guess, 1)) if (!good(0.01)) tryStart(s);
          if (!good(0.05)) for (const s of plain) if (!good(1e-4)) tryStart(s);
          if (!good(0.1)) for (const mult of [0.5, 2]) for (const s of frequencyStarts(guess, mult)) if (!good(0.01)) tryStart(s);
          if (!best || !Number.isFinite(best.cost)) throw new MathError('Couldn’t fit this model to the data');
          theta = best.theta;
        }
        return { theta, linear: false };
      }
      const rFinal = res(theta);
      const cost = rFinal ? sumSq(rFinal) : NaN;
      // Standard errors: √(s² (JᵀJ)⁻¹ⱼⱼ), s² = SSres / (points − unknowns), J = Jacobian of the residuals at the fit (central
      // differences; exact for linear models). NaN when there are no spare points, the fit is exact, or JᵀJ is singular.
      const se = names.map(() => NaN);
      const dof = use.length - names.length;
      if (dof > 0 && rFinal && cost > 0) {
        const J = names.map((_, j) => {
          const h = 1e-6 * Math.max(1, Math.abs(theta[j]));
          const up = theta.slice();
          const dn = theta.slice();
          up[j] += h;
          dn[j] -= h;
          const a = res(up);
          const b = res(dn);
          return a && b ? Array.from(a, (v, k) => (v - b[k]) / (2 * h)) : null;
        });
        if (J.every((c) => c && c.every(Number.isFinite))) {
          const A = J.map((ci) => J.map((cj) => ci.reduce((t, v, k) => t + v * cj[k], 0)));
          names.forEach((_, j) => {
            const col = solveSquare(A, names.map((__, i) => (i === j ? 1 : 0)));
            if (col && col[j] >= 0) se[j] = Math.sqrt((cost / dof) * col[j]);
          });
        }
      }
      const values = {};
      names.forEach((name, j) => (values[name] = theta[j]));
      // R² = 1 − (sum of squared residuals) / (total sum of squares of the data), when the left side is plain data
      let r2;
      if (lhsFixed && isList(l0)) {
        const ys = use.map((k) => l0[k]);
        const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
        const tot = ys.reduce((a, y) => a + (y - mean) ** 2, 0);
        r2 = tot > 0 ? 1 - cost / tot : cost === 0 ? 1 : NaN;
      }
      // The fitted curve, y = model with the data list as x: when the left side is one list and the model reads one list
      let curve = null;
      if (p.lhs.t === 'var' && lhsFixed && rhsLists.size === 1 && !usesX(p.rhs)) {
        const [[xname, xs]] = [...rhsLists];
        try {
          const body = compile(subst(p.rhs, xname, { t: 'var', n: 'x' }), new Set([...names, 'x']));
          const scope = { ...values };
          const fn = (x) => {
            scope.x = x;
            return body(scope);
          };
          const model = R(at(theta));
          // only if the curve really is the model (a list function like mean(x_1) in the model would make it differ)
          const same = use.every((k) => {
            const a = fn(xs[k]);
            const b = isList(model) ? model[k] : model;
            return Math.abs(a - b) <= 1e-9 * (1 + Math.abs(b)) || (Number.isNaN(a) && Number.isNaN(b));
          });
          if (same) curve = fn;
        } catch (_) {
          curve = null;
        }
      }
      return { values, se, r2, points: use.length, of: keep ? n : null, curve, linear: solved.linear };
    }

    // A row's { } restriction as a test on a scope: true where every condition holds (NaN anywhere makes it false).
    function restriction(p, params) {
      if (!p.restrict) return null;
      const tests = p.restrict.map(({ op, a, b }) => ({ op, a: compile(a, params), b: compile(b, params) }));
      return (s) =>
        tests.every(({ op, a, b }) => {
          const l = a(s);
          const r = b(s);
          const close = Math.abs(l - r) <= 1e-9 * (1 + Math.abs(l) + Math.abs(r));
          return op === '<' ? l < r : op === '>' ? l > r : op === '<=' ? l < r || close : op === '>=' ? l > r || close : op === '=' ? close : l - r === l - r && !close;
        });
    }

    // A point (a, b) that uses t, when the user hasn't made their own t, is a curve in t.
    function isParametric(ast) {
      return ast.t === 'tuple' && !defs.has('t') && ast.items.some((n) => usesName(n, 't'));
    }

    // The range of a curve's parameter: from conditions like 0 <= t <= 1 in its restriction, else 0 to 2pi.
    function paramRange(p, v) {
      let lo = 0;
      let hi = 2 * Math.PI;
      let loSet = false;
      let hiSet = false;
      for (const { op, a, b } of p.restrict || []) {
        const aIs = a.t === 'var' && a.n === v && !usesName(b, v);
        const bIs = b.t === 'var' && b.n === v && !usesName(a, v);
        if (!aIs && !bIs) continue;
        const k = compile(aIs ? b : a, new Set())({});
        if (!Number.isFinite(k)) continue;
        const upper = aIs ? op === '<' || op === '<=' : op === '>' || op === '>=';
        const lower = aIs ? op === '>' || op === '>=' : op === '<' || op === '<=';
        if (upper) {
          hi = hiSet ? Math.min(hi, k) : k;
          hiSet = true;
        } else if (lower) {
          lo = loSet ? Math.max(lo, k) : k;
          loSet = true;
        }
      }
      // one bound given: keep a sensible length on the other side
      if (loSet && !hiSet) hi = lo + 2 * Math.PI;
      if (hiSet && !loSet) lo = hi > 0 ? 0 : hi - 2 * Math.PI;
      if (!(hi > lo)) throw new MathError(`The range of ${v === 't' ? 't' : 'θ'} is empty`);
      return [lo, hi];
    }

    function getFunc(name) {
      if (funcCache.has(name)) return funcCache.get(name);
      if (dupes.has(name)) throw new MathError(`“${name}” is defined more than once`);
      const def = defs.get(name);
      if (visiting.has(name)) throw new MathError(`“${name}” depends on itself`);
      visiting.add(name);
      try {
        const body = compile(def.ast, new Set(def.params));
        const ok = restriction(def, new Set(def.params));
        const fn = (args) => {
          const scope = {};
          def.params.forEach((p, i) => (scope[p] = args[i]));
          return ok && !ok(scope) ? NaN : body(scope);
        };
        fn.arity = def.params.length;
        funcCache.set(name, fn);
        return fn;
      } finally {
        visiting.delete(name);
      }
    }

    // The exact form of a row that uses derivatives: operators expanded, f′(x) worked out from f's definition.
    function symbolicOf(ast) {
      let unresolved = false; // y′(1) of a solution (1.86.0): no formula to show, only the number
      const resolve = (n) => {
        const out = { ...n };
        for (const key of ['a', 'b', 'c', 'lo', 'hi', 'body']) if (n[key]) out[key] = resolve(n[key]);
        if (n.args) out.args = n.args.map(resolve);
        if (n.items) out.items = n.items.map(resolve);
        if (n.t === 'taylor') return taylorAst(n);
        if (n.t !== 'prime' || n.args.length !== 1) return out;
        const def = defs.get(n.n);
        let body;
        let param;
        if (def && def.kind === 'func' && def.params.length === 1) {
          body = writeTaylor(def.ast);
          param = def.params[0];
        } else if (BUILTINS[n.n]) {
          body = { t: 'call', n: n.n, args: [V('_t')] };
          param = '_t';
        } else {
          unresolved = true;
          return out;
        }
        for (let i = 0; i < n.order; i++) body = simp(derive(expand(body, deg), param, deg));
        return subst(resolve(body), param, out.args[0]);
      };
      const out = simp(resolve(expand(writeTaylor(ast), deg)));
      return unresolved ? undefined : out;
    }

    // Every taylor(…) whose coefficients need no parameter written out as its polynomial (1.68.0), so a derivative can go
    // through it: d/dx taylor(sin(x), x, 0, 5), T'(x) for T(x) = taylor(…). One that needs a parameter (taylor(…, c, 3)
    // inside P(x, c)) stays, and derive still says it can't.
    function writeTaylor(ast) {
      const go = (n) => {
        if (n.t === 'taylor') return taylorAst(n);
        const out = { ...n };
        for (const key of ['a', 'b', 'c', 'lo', 'hi', 'body']) if (n[key]) out[key] = go(n[key]);
        if (n.args) out.args = n.args.map(go);
        if (n.items) out.items = n.items.map(go);
        return out;
      };
      return go(ast);
    }

    // The Taylor coefficients of `ast` in v at a, to degree n (1.64.0): the AST is walked with jets. Names: v → [a, 1, 0…];
    // `env` (a user function's parameters) → their jets; compile-scope params and sliders → constants.
    function jetOf(ast, v, a, n, s, params, env = new Map()) {
      const go = (node) => {
        switch (node.t) {
          case 'num': return jConst(node.v, n);
          case 'var': {
            const name = node.n;
            if (env.has(name)) return env.get(name);
            if (name === v) return [a, 1, ...new Array(n - 1 < 0 ? 0 : n - 1).fill(0)].slice(0, n + 1);
            const value = compile(node, params)(s);
            if (typeof value !== 'number') throw new MathError(`taylor needs “${name}” to be a number`);
            return jConst(value, n);
          }
          case 'neg': return jScale(go(node.a), -1);
          case 'bin': {
            const [x, y] = [go(node.a), go(node.b)];
            switch (node.op) {
              case '+': return jAdd(x, y);
              case '-': return jSub(x, y);
              case '*': return jMul(x, y);
              case '/': return jDiv(x, y);
              case '^':
                if (jIsConst(y)) return jPow(x, y[0]);
                if (jIsConst(x)) {
                  if (!(x[0] > 0)) throw new MathError('taylor: that power isn’t defined at that point');
                  return jExp(jScale(y, Math.log(x[0])));
                }
                return jExp(jMul(y, jLn(x)));
            }
            break;
          }
          case 'call': {
            const def = defs.get(node.n);
            if (def && def.kind === 'func') {
              if (node.args.length !== def.params.length) throw new MathError(`${node.n} takes ${def.params.length} argument${def.params.length === 1 ? '' : 's'}`);
              const inner = new Map(def.params.map((p, i) => [p, go(node.args[i])]));
              return jetOf(symbolicOf(def.ast), v, a, n, s, params, inner);
            }
            if (BUILTINS[node.n]) return jCall(node.n, node.args.map(go), ang);
            if (node.args.length === 1 && defs.has(node.n)) return jMul(go({ t: 'var', n: node.n }), go(node.args[0])); // a(2+1)
            throw new MathError(`Unknown function “${node.n}”`);
          }
        }
        throw new MathError('taylor can’t expand that');
      };
      return go(ast);
    }

    // A taylor node's coefficients for scope s: [c0…cn] and the point a
    function taylorCoefs(node, params, s) {
      const n = compile(node.hi, params)(s);
      if (!Number.isInteger(n) || n < 0 || n > TAYLOR_MAX) throw new MathError(`taylor’s degree must be a whole number from 0 to ${TAYLOR_MAX}`);
      const a = compile(node.lo, params)(s);
      if (typeof a !== 'number' || !Number.isFinite(a)) throw new MathError('taylor’s point must be a number');
      const c = jetOf(symbolicOf(node.body), node.v, a, n, s, params);
      if (!c.every(Number.isFinite)) throw new MathError(`taylor: it isn’t defined at ${node.v} = ${format(a)}`);
      return { a, c };
    }

    // The polynomial written out, for the row's exact form: x − x³/6 + x⁵/120; (x − 1) − (x − 1)²/2 …
    function taylorAst(node) {
      let got;
      try {
        got = taylorCoefs(node, new Set(), {});
      } catch (_) {
        return node; // it needs a parameter's value (T(x, c) = taylor(…, c, 3)): shown as typed
      }
      const { a, c } = got;
      const shift = a === 0 ? V(node.v) : a < 0 ? add(V(node.v), node.lo.t === 'neg' ? node.lo.a : N(-a)) : sub(V(node.v), node.lo);
      const top = Math.max(...c.map(Math.abs));
      let poly = null;
      c.forEach((ck, k) => {
        if (Math.abs(ck) <= 1e-14 * top) return;
        const { ast, neg: minus } = taylorCoefAst(ck, k);
        const power = k === 0 ? null : k === 1 ? (shift.t === 'var' ? shift : { ...shift, paren: true }) : { t: 'bin', op: '^', a: shift, b: N(k) };
        const term = !power ? ast : isNum(ast, 1) ? power : ast.t === 'bin' && ast.op === '/' ? div(mul(ast.a, power), ast.b) : mul(ast, power);
        poly = !poly ? (minus ? neg(term) : term) : minus ? sub(poly, term) : add(poly, term);
      });
      return poly || N(0);
    }

    // The degree of `node` as a polynomial in v (1.65.0), or −1 when it isn't one: only numbers, other names (sliders and
    // constants), +, −, ×, ÷ by something without v, whole-number powers (0 to 64) and user functions of those count, so
    // abs(x² + 1) or sqrt(x⁴) is not one even where it agrees with one on the real line. `env` gives a user function's
    // parameters their degrees.
    function polyDegree(node, v, env = new Map()) {
      const varies = (n) => (!env.has(v) && usesName(n, v)) || [...env].some(([name, k]) => k > 0 && usesName(n, name));
      const go = (n) => {
        switch (n.t) {
          case 'num':
            return 0;
          case 'var':
            return env.has(n.n) ? env.get(n.n) : n.n === v ? 1 : 0;
          case 'neg':
            return go(n.a);
          case 'bin': {
            const [a, b] = [go(n.a), go(n.b)];
            if (a < 0 || b < 0) return -1;
            if (n.op === '+' || n.op === '-') return Math.max(a, b);
            if (n.op === '*') return a + b;
            if (n.op === '/') return b === 0 ? a : -1;
            if (n.op === '^') {
              if (b !== 0) return -1;
              if (a === 0) return 0;
              let k;
              try {
                k = compile(n.b, new Set())({});
              } catch (_) {
                return -1;
              }
              return Number.isInteger(k) && k >= 0 && k <= 64 ? a * k : -1;
            }
            return -1;
          }
          case 'call': {
            const args = n.args.map(go);
            if (args.some((k) => k < 0)) return -1;
            const def = defs.get(n.n);
            if (def && def.kind === 'func') {
              if (n.args.length !== def.params.length) return -1;
              return polyDegree(symbolicOf(def.ast), v, new Map(def.params.map((p, i) => [p, args[i]])));
            }
            if (BUILTINS[n.n]) return args.every((k) => k === 0) ? 0 : -1;
            if (n.args.length === 1 && defs.has(n.n)) return args[0]; // a(x + 1)
            return -1;
          }
        }
        return varies(n) ? -1 : 0;
      };
      return go(node);
    }

    // An equation's g = 0 as polynomial coefficients c[0…d] in v, or null when it isn't a polynomial of degree 1 to
    // POLY_MAX. A coefficient within 1e-14 of its own magnitude (the sum of the sizes of what went into it) is round-off
    // left by cancellation and becomes 0: (x/3)·3 − x has x's coefficient 2e-16 of 2. Comparing with the largest
    // coefficient instead (1.65.0) dropped the 1 of x³ − 10¹⁸ (1.67.0).
    function polyCoefs(ast, v) {
      if (callsRestricted(ast)) return null;
      try {
        const sym = symbolicOf(ast);
        const d = polyDegree(sym, v);
        if (d < 1 || d > POLY_MAX) return null;
        const { c, m } = polyExpand(sym, v);
        if (!c.every(([x]) => Number.isFinite(x))) return null;
        return c.map(([x], k) => (Math.abs(x) <= 1e-14 * m[k] ? 0 : x));
      } catch (_) {
        return null;
      }
    }
    // …with complex coefficients allowed (1.77.0): [re, im] pairs, each part that is round-off of 0 made 0; null when it
    // isn't a polynomial of degree 1 to POLY_MAX
    function polyCoefsC(ast, v) {
      if (callsRestricted(ast)) return null;
      try {
        const sym = symbolicOf(ast);
        const d = polyDegree(sym, v);
        if (d < 1 || d > POLY_MAX) return null;
        const { c, m } = polyExpand(sym, v, true);
        if (!c.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))) return null;
        return c.map(([x, y], k) => [Math.abs(x) <= 1e-14 * m[k] ? 0 : x, Math.abs(y) <= 1e-14 * m[k] ? 0 : y]);
      } catch (_) {
        return null;
      }
    }

    // Does ast call a function of the sheet that has a restriction, g(x) = x^2 - 1 {x > 0}, directly or through other
    // functions? Then its polynomial isn't the whole story (g has no value at −2), and polyCoefs leaves the row to the
    // numeric search, which keeps the restriction (1.71.0; before, 3 = g(x) listed x = −2 and g(x) < 3 found nothing).
    function callsRestricted(ast, seen = new Set()) {
      let found = false;
      walk(ast, (n) => {
        if (found || (n.t !== 'call' && n.t !== 'prime') || seen.has(n.n)) return;
        const def = defs.get(n.n);
        if (!def || def.kind !== 'func') return;
        seen.add(n.n);
        if ((def.restrict && def.restrict.length) || callsRestricted(def.ast, seen)) found = true;
      });
      return found;
    }

    // Expand a polynomial (as polyDegree accepts) into coefficients c and magnitudes m (the same sums with every term's
    // size added: |a| + |b| for a − b), ascending. A part without v is evaluated by compile; a user function is inlined
    // (its parameters renamed apart first, so f(b, a) for f(a, b) is right).
    // Coefficients are [re, im] pairs (1.77.0); with complex false (every caller but polyCoefsC) a part that isn't a real
    // number is not a polynomial, as before, and the imaginary parts stay 0.
    function polyExpand(node, v, complex = false) {
      const K = (x) => ({ c: [x], m: [Math.hypot(x[0], x[1])] });
      const conv = (p, q) => {
        const r = new Array(p.length + q.length - 1).fill(0);
        p.forEach((x, i) => q.forEach((y, j) => (r[i + j] += x * y)));
        return r;
      };
      const convC = (p, q) => {
        const r = Array.from({ length: p.length + q.length - 1 }, () => [0, 0]);
        p.forEach(([a, b], i) => q.forEach(([e, f], j) => (r[i + j] = [r[i + j][0] + a * e - b * f, r[i + j][1] + a * f + b * e])));
        return r;
      };
      const mul = (a, b) => ({ c: convC(a.c, b.c), m: conv(a.m, b.m) });
      const add = (a, b, sign) => {
        const n = Math.max(a.c.length, b.c.length);
        const at = (arr, i) => arr[i] || 0;
        const atC = (arr, i) => arr[i] || [0, 0];
        return { c: Array.from({ length: n }, (_, i) => [atC(a.c, i)[0] + sign * atC(b.c, i)[0], atC(a.c, i)[1] + sign * atC(b.c, i)[1]]), m: Array.from({ length: n }, (_, i) => at(a.m, i) + at(b.m, i)) };
      };
      const value = (n) => {
        const x = complex ? valueOf(n) : compile(n, new Set())({});
        if (typeof x === 'number' && Number.isFinite(x)) return [x, 0];
        if (complex && isComplex(x) && Number.isFinite(x.re) && Number.isFinite(x.im)) return [x.re, x.im];
        throw new MathError('not a polynomial');
      };
      const go = (n) => {
        if (!usesName(n, v)) return K(value(n));
        switch (n.t) {
          case 'var':
            return { c: [[0, 0], [1, 0]], m: [0, 1] };
          case 'neg': {
            const a = go(n.a);
            return { c: a.c.map(([x, y]) => [-x, -y]), m: a.m };
          }
          case 'bin': {
            if (n.op === '+' || n.op === '-') return add(go(n.a), go(n.b), n.op === '+' ? 1 : -1);
            if (n.op === '*') return mul(go(n.a), go(n.b));
            if (n.op === '/') {
              const [a, [kr, ki]] = [go(n.a), value(n.b)];
              const kk = kr * kr + ki * ki;
              const over = ki === 0 ? ([x, y]) => [x / kr, y / kr] : ([x, y]) => [(x * kr + y * ki) / kk, (y * kr - x * ki) / kk];
              return { c: a.c.map(over), m: a.m.map((x) => x / Math.hypot(kr, ki)) };
            }
            if (n.op === '^') {
              const [a, [k, ki]] = [go(n.a), value(n.b)];
              if (ki) throw new MathError('not a polynomial');
              let r = K([1, 0]);
              for (let i = 0; i < k; i++) r = mul(r, a);
              return r;
            }
            break;
          }
          case 'call': {
            const def = defs.get(n.n);
            if (def && def.kind === 'func') {
              let body = symbolicOf(def.ast);
              def.params.forEach((p, i) => (body = subst(body, p, V(`\u0001${i}`))));
              def.params.forEach((_, i) => (body = subst(body, `\u0001${i}`, n.args[i])));
              return go(body);
            }
            if (n.args.length === 1 && defs.has(n.n)) return mul(K(value(V(n.n))), go(n.args[0])); // a(x + 1)
            break;
          }
        }
        throw new MathError('not a polynomial');
      };
      return go(node);
    }

    // lim's expression as a function of its variable, for a scope: (s) => (t) => number
    function limitFunction(node, params) {
      const body = compile(node.body, new Set([...params, node.v]));
      const name = node.v;
      return (s) => {
        const scope = Object.assign({}, s);
        return (t) => {
          scope[name] = t;
          const v = body(scope);
          if (typeof v !== 'number') throw new MathError('lim needs an expression whose value is a number');
          return v;
        };
      };
    }

    // Compile an AST into a closure over a scope object of bound params.
    function compile(node, params) {
      switch (node.t) {
        case 'num':
          return () => node.v;
        case 'var': {
          const n = node.n;
          if (params.has(n)) return (s) => s[n];
          if (n === 'deg') return () => (deg ? 1 : Math.PI / 180); // one degree: 1 when the calculator already counts in degrees, else π/180
          if (n in CONSTANTS) return () => CONSTANTS[n];
          if (defs.has(n) && defs.get(n).kind === 'var') {
            const v = getVar(n);
            if (hasComplex(v)) throw new NeedComplex(); // the row is compiled again by compileC (1.72.0; lists 1.73.0)
            return () => v;
          }
          if (n.startsWith('el_') && elementToken(n.slice(3))) {
            const z = elementToken(n.slice(3)).el.z; // an element named in mass(Fe) etc. is its atomic number
            return () => z;
          }
          if (FORMULAS.has(n)) {
            const v = FORMULAS.get(n).mass;
            return () => v;
          }
          if (defs.has(n)) throw new MathError(`“${n}” is a function — use ${n}(…)`);
          if (n === 'i') throw new NeedComplex(); // the imaginary unit
          if (n === 'x' || n === 'y') throw new MathError(`“${n}” isn’t defined here`);
          throw new MathError(`Undefined variable “${n}”`, { missing: n });
        }
        case 'neg': {
          const a = compile(node.a, params);
          return (s) => {
            const v = a(s);
            return isList(v) ? v.map((x) => -x) : isMatrix(v) ? mapMatrix(v, (x) => -x) : -v;
          };
        }
        case 'fact': {
          const a = compile(node.a, params);
          return (s) => {
            const v = a(s);
            if (isMatrix(v)) throw new MathError('! takes a number or a list, not a matrix');
            return isList(v) ? v.map(factorial) : factorial(v);
          };
        }
        case 'list': {
          const items = node.items.map((n) => compile(n, params));
          return (s) => listOrMatrix(items.map((f) => f(s)));
        }
        case 'comp': {
          const src = compile(node.a, params);
          const body = compile(node.body, new Set([...params, node.v]));
          const name = node.v;
          return (s) => {
            const items = src(s);
            if (!isList(items)) throw new MathError('After “for n =” put a list, like [n^2 for n = [1...5]]');
            const scope = Object.assign({}, s);
            const work = s.__work || { n: 0 };
            scope.__work = work;
            return listOrMatrix(
              items.map((k) => {
                if (++work.n > MAX_WORK) throw new MathError('That calculation has too many steps');
                scope[name] = k;
                return body(scope);
              })
            );
          };
        }
        case 'range': {
          const a = compile(node.a, params);
          const b = compile(node.b, params);
          const c = node.c && compile(node.c, params);
          return (s) => makeRange(needNum(a(s)), needNum(b(s)), c ? needNum(c(s)) : null);
        }
        case 'index': {
          const l = compile(node.a, params);
          if (node.b.t === 'filter') {
            const lhs = compile(node.b.a, params);
            const rhs = compile(node.b.b, params);
            const test = FILTER_OPS[node.b.op];
            return (s) => {
              const list = l(s);
              if (!isList(list)) throw new MathError('Only a list can be filtered, like L[L > 2]');
              const keep = zip(lhs(s), rhs(s), test);
              if (!isList(keep) || keep.length !== list.length) throw new MathError('The test in [ ] has to be about the list itself, like L[L > 2], or a list as long as it');
              return list.filter((_, k) => keep[k]);
            };
          }
          const at = compile(node.b, params);
          return (s) => {
            const v = l(s);
            const list = isMatrix(v) ? v.rows : v; // A[2] is row 2, as a list; A[2][1] its first entry
            if (!isList(list)) throw new MathError('Only a list or a matrix can be indexed, like L[2]');
            const pick = (k) => (Number.isInteger(k) && k >= 1 && k <= list.length ? list[k - 1] : NaN); // numbering starts at 1
            const i = at(s);
            if (isMatrix(v) && isList(i)) {
              const rows = i.map(pick);
              if (rows.some((r) => !isList(r))) throw new MathError(`A matrix with ${v.m} rows has no row ${format(i.find((k) => !isList(pick(k))))}`);
              return makeMatrix(rows);
            }
            return isList(i) ? i.map(pick) : pick(i);
          };
        }
        case 'bin': {
          const a = compile(node.a, params);
          const b = compile(node.b, params);
          const op = BIN_OPS[node.op];
          if (!op) throw new MathError('Unknown operator');
          // numbers stay on the fast path; a list on either side works item by item (a number is repeated)
          return (s) => {
            const x = a(s);
            const y = b(s);
            if (isMatrix(x) || isMatrix(y)) return matrixOp(node.op, x, y);
            return isList(x) || isList(y) ? zip(x, y, op) : op(x, y);
          };
        }
        case 'call': {
          const n = node.n;
          if (n === 'eig' && !defs.has('eig')) {
            // Its values can be complex: compileC works those out (1.74.0). A matrix that doesn't change along a curve is
            // worked out now, and real eigenvalues stay here, so P diag(eig(A)) inv(P) can use matrices (1.76.0).
            if (node.args.length === 1 && ![...params].some((p) => usesName(node.args[0], p))) {
              const ev = eigenvalues(needMatrix(compile(node.args[0], params)({}), 'eig'));
              if (ev.every(([, im]) => !im)) {
                const v = ev.map(([re]) => re);
                return () => v.slice();
              }
            }
            throw new NeedComplex();
          }
          const args = node.args.map((x) => compile(x, params));
          if (n === 'random' || n === 'randint') {
            const [lo, hi] = n === 'random' ? [0, 1] : [2, 3];
            if (args.length < lo || args.length > hi) throw new MathError(n === 'random' ? 'random() is a number from 0 to 1; random(n) is a list of n of them' : 'randint(a, b) is a whole number from a to b; randint(a, b, n) is a list of n of them');
            const seed = node.rs || 0;
            const place = node.ro || 0;
            const count = (v) => {
              const c = Math.round(v);
              if (!(c >= 1)) throw new MathError(`How many random numbers? ${format(v)} isn’t a count`);
              if (c > MAX_LIST) throw new MathError(`That list is too long (the limit is ${MAX_LIST.toLocaleString('en-US')} items)`);
              return c;
            };
            if (n === 'random') {
              if (!args.length) return () => rand01(seed, place, 0);
              return (s) => Array.from({ length: count(scalarArg(args[0](s), 'random')) }, (_, k) => rand01(seed, place, k));
            }
            return (s) => {
              const a = Math.ceil(Math.min(scalarArg(args[0](s), 'randint'), scalarArg(args[1](s), 'randint')) - 1e-9);
              const b = Math.floor(Math.max(scalarArg(args[0](s), 'randint'), scalarArg(args[1](s), 'randint')) + 1e-9);
              if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) throw new MathError('randint(a, b) needs a whole number between a and b');
              const one = (k) => a + Math.floor(rand01(seed, place, k) * (b - a + 1));
              return args.length === 3 ? Array.from({ length: count(scalarArg(args[2](s), 'randint')) }, (_, k) => one(k)) : one(0);
            };
          }
          // euler(X, n) under a solution's start (1.81.0): Euler's method from (a, b) to x = X in n equal steps
          if (n === 'cis') throw new NeedComplex(); // its value is complex (1.83.0)
          if (n === 'euler' && !defs.has('euler')) {
            if (args.length !== 2) throw new MathError('euler(X, n) takes the x to reach and how many steps');
            const sol = solutionY;
            if (!sol) throw new MathError('euler(X, n) starts from a solution’s start: write dy/dx = … and then y(a) = b in rows above this one');
            return (s) => eulerSteps(sol, scalarArg(args[0](s), 'euler'), scalarArg(args[1](s), 'euler')).y;
          }
          const b = BUILTINS[n];
          if (b) {
            if (args.length < b[0] || args.length > b[1]) throw new MathError(`${n} takes ${b[0] === b[1] ? b[0] : `${b[0]}–${b[1]}`} argument${b[1] === 1 ? '' : 's'}`);
            const fn = b[2](ang);
            if (b[3] && b[3].raw) return (s) => fn(...args.map((a) => a(s)));
            const noMatrix = (v) => {
              if (v.some(isMatrix)) throw new MathError(`${n} takes numbers or lists, not a matrix${n === 'abs' ? ' (for the determinant |A| write det(A))' : ''}`);
              return v;
            };
            if (STATS.has(n)) {
              // mean(L): the list's items are the numbers
              return (s) => {
                const v = noMatrix(args.map((a) => a(s)));
                return v.some(isList) ? fn(...v.flat()) : fn(...v);
              };
            }
            return (s) => {
              const v = noMatrix(args.map((a) => a(s)));
              return v.some(isList) ? zipN(v, fn) : fn(...v);
            };
          }
          // y(2) under a solution y(a) = b: its value there (1.80.0); not where y is a variable (y(x + 1) = 3 is y·(x + 1))
          if (n === 'y' && args.length === 1 && !params.has('y') && !defs.has('y')) {
            const sol = solutionY;
            if (!sol) throw new MathError('y(…) is a value of a solution: write dy/dx = … and then y(a) = b in rows above this one');
            const a0 = args[0];
            return (s) => {
              const v = a0(s);
              return isList(v) ? v.map((t) => sol(t)) : typeof v === 'number' ? sol(v) : NaN;
            };
          }
          if (defs.has(n) && defs.get(n).kind === 'func') {
            const f = getFunc(n);
            if (args.length !== f.arity) throw new MathError(`${n} takes ${f.arity} argument${f.arity === 1 ? '' : 's'}`);
            return (s) => f(args.map((a) => a(s)));
          }
          // Not a function: "a(2+1)" means a·(2+1).
          if (args.length === 1) return compile({ t: 'bin', op: '*', a: { t: 'var', n }, b: node.args[0] }, params);
          throw new MathError(`Unknown function “${n}”`, { missing: n.length === 1 ? n : undefined });
        }
        case 'deriv':
          return compile(expand(writeTaylor(node), deg), params);
        case 'int': {
          const body = compile(node.body, new Set([...params, node.v]));
          const lo = compile(node.lo, params);
          const hi = compile(node.hi, params);
          const name = node.v;
          return (s) => {
            const scope = Object.assign({}, s);
            return integrate((t) => {
              scope[name] = t;
              return body(scope);
            }, lo(s), hi(s));
          };
        }
        case 'rsum': {
          const body = compile(node.body, new Set([...params, node.v]));
          const lo = compile(node.lo, params);
          const hi = compile(node.hi, params);
          const count = compile(node.c, params);
          const word = `${node.kind}sum`;
          const name = node.v;
          return (s) => {
            const scope = Object.assign({}, s);
            const work = s.__work || { n: 0 }; // shared with sums inside it, like sum's
            scope.__work = work;
            const f = (t) => {
              if (++work.n > MAX_WORK) throw new MathError('That calculation has too many steps');
              scope[name] = t;
              return body(scope);
            };
            return riemann(f, scalarArg(lo(s), word), scalarArg(hi(s), word), scalarArg(count(s), word), node.kind, false, name).value;
          };
        }
        case 'taylor': {
          // coefficients once per point, degree and parameter values; then Horner in (v − a)
          const xv = compile(V(node.v), params);
          const others = [...params].filter((p) => p !== node.v);
          let key;
          let got;
          if (!others.length) {
            // nothing but sliders: worked out now, so a bad point or degree is the row's error, not a blank graph
            got = taylorCoefs(node, params, {});
            key = '[[]]';
          }
          return (s) => {
            const k = JSON.stringify([others.map((p) => s[p])]);
            if (k !== key) {
              got = taylorCoefs(node, params, s);
              key = k;
            }
            const t = xv(s) - got.a;
            let y = 0;
            for (let i = got.c.length - 1; i >= 0; i--) y = y * t + got.c[i];
            return y;
          };
        }
        case 'lim': {
          const f = limitFunction(node, params);
          const at = compile(node.lo, params);
          const side = node.hi ? compile(node.hi, params) : () => 0;
          const run = (s) => limitOf(f(s), at(s), Math.sign(side(s)) || 0).value;
          // a limit that reads none of the row's own names (its variable is its own) is worked out once (1.79.0: solving
          // y − 1 = lim(lim(7, x, 1), x, 0) for y ran the nested limit at every point of the solve grid, 1.8 s)
          if (![...params].some((n) => usesName(node, n))) {
            const v = run({});
            return () => v;
          }
          return run;
        }
        case 'sum': {
          const body = compile(node.body, new Set([...params, node.v]));
          const lo = compile(node.lo, params);
          const hi = compile(node.hi, params);
          const name = node.v;
          const times = node.op === '*';
          // to ∞ (1.79.0): a sum that reads none of the row's names is worked out once, with all 2^20 terms
          const constant = ![...params].some((n) => usesName(node, n));
          let cached;
          return (s) => {
            const a = Math.ceil(lo(s) - 1e-9);
            const b = Math.floor(hi(s) + 1e-9);
            if ((a === -Infinity || b === Infinity) && !Number.isNaN(a) && !Number.isNaN(b)) {
              if (cached !== undefined) return cached;
              const scope = Object.assign({}, s);
              const work = s.__work || { n: 0 }; // each term is a step; sums inside it share the count
              scope.__work = work;
              const term = (k) => {
                if (++work.n > MAX_WORK) throw new MathError('That calculation has too many steps');
                scope[name] = k;
                const v = body(scope);
                if (typeof v !== 'number') throw new MathError(`A ${times ? 'product' : 'sum'} to ∞ needs terms that are numbers`);
                return v;
              };
              const keep = seriesK;
              const one = constant || seriesK >= 20;
              if (constant) seriesK = 20;
              try {
                const v = endlessSum(term, a, b, times, name, one);
                if (constant) cached = v;
                return v;
              } finally {
                seriesK = keep;
              }
            }
            if (!Number.isFinite(a) || !Number.isFinite(b)) throw new MathError(`A ${times ? 'product' : 'sum'} needs finite limits`);
            if (b - a >= MAX_TERMS) throw new MathError(`That ${times ? 'product' : 'sum'} has too many terms (the limit is ${MAX_TERMS.toLocaleString('en-US')})`);
            const scope = Object.assign({}, s);
            const work = s.__work || { n: 0 }; // shared with the sums inside this one
            scope.__work = work;
            let acc;
            for (let k = a; k <= b; k++) {
              if (++work.n > MAX_WORK) throw new MathError('That calculation has too many steps');
              scope[name] = k;
              const v = body(scope);
              // numbers on the fast path; lists item by item and matrices as matrices, like + and * (1.57.0: lists used to join as text)
              acc = acc === undefined ? v : typeof acc === 'number' && typeof v === 'number' ? (times ? acc * v : acc + v) : arith(times ? '*' : '+', acc, v);
            }
            return acc === undefined ? (times ? 1 : 0) : acc;
          };
        }
        case 'prime': {
          if (node.args.length !== 1) throw new MathError('Derivatives need a function of one variable');
          const arg = compile(node.args[0], params);
          const def = defs.get(node.n);
          let ast;
          let param;
          let inner;
          if (def && def.kind === 'func') {
            if (def.params.length !== 1) throw new MathError(`${node.n} needs exactly one variable to take its derivative`);
            param = def.params[0];
            ast = writeTaylor(def.ast);
            inner = new Set(def.params);
          } else if (BUILTINS[node.n]) {
            param = '_t';
            ast = { t: 'call', n: node.n, args: [V('_t')] };
            inner = new Set(['_t']);
          } else if (node.n === 'y' && !params.has('y')) {
            // y′(2) under a solution: its slope there (1.86.0); y″(2) under a second-order one
            const sol = solutionY;
            if (!sol) throw new MathError('y′(…) is the slope of a solution: write dy/dx = … and then y(a) = b in rows above this one');
            if (node.order > 2) throw new MathError('A solution’s y′ and y″ can be read, not higher derivatives');
            const at = node.order === 1 ? sol.slope : sol.accel;
            return (s) => {
              const v = arg(s);
              return isList(v) ? v.map((t) => at(t)) : typeof v === 'number' ? at(v) : NaN;
            };
          } else throw new MathError(`Unknown function “${node.n}”`);
          const key = `prime:${node.n}`;
          if (visiting.has(key)) throw new MathError(`“${node.n}” depends on itself`);
          visiting.add(key);
          try {
            for (let i = 0; i < node.order; i++) ast = simp(derive(expand(ast, deg), param, deg));
            const body = compile(ast, inner);
            return (s) => body({ [param]: arg(s) });
          } finally {
            visiting.delete(key);
          }
        }
        case 'tuple':
          throw new MathError('Points can only be used on their own');
        case 'pw': {
          const parts = node.items.map((x) => compile(x, params));
          const one = (v) => scalarArg(v, 'A { } condition');
          return (s) => {
            let k = 0;
            for (const ops of node.arms) {
              let ok = true;
              for (let j = 0; ok && j < ops.length; j++) ok = compare(ops[j], one(parts[k + j](s)), one(parts[k + j + 1](s)));
              if (ok) return parts[k + ops.length + 1](s);
              k += ops.length + 2;
            }
            return node.dflt ? parts[k](s) : NaN;
          };
        }
      }
      throw new MathError('Invalid expression');
    }

    // ---------- complex rows (1.72.0) ----------
    // A value: compile's, or, when the expression needs complex numbers, compileC's, settled (a real result is a number).
    function valueOf(ast) {
      // a row that is one number: a sum to ∞ in it (in a function it calls, too) gets all 2^20 terms and says why it can't settle
      const keep = seriesK;
      seriesK = 20;
      try {
        return compile(ast, new Set())({});
      } catch (err) {
        if (!(err instanceof NeedComplex)) throw err;
      } finally {
        seriesK = keep;
      }
      return settle(compileC(ast, new Set())({}));
    }

    // A curve's body: compile's, or compileC's real part where the value is real (NaN elsewhere): y = real(e^(ix)), y = |z|x,
    // |x + iy| = 2. When the value at probe isn't real, the row says so instead of drawing nothing.
    function compileR(ast, params, probe) {
      try {
        return compile(ast, params);
      } catch (err) {
        if (!(err instanceof NeedComplex)) throw err;
      }
      const f = compileC(ast, params);
      if (probe) {
        let v = 0;
        try {
          v = settle(f(probe));
        } catch (_) {
          // another problem: it shows when drawn
        }
        if (isComplex(v)) {
          const at = Object.entries(probe).map(([k, x]) => `${k === THETA ? 'θ' : k} = ${x}`).join(', ');
          throw new MathError(`That isn’t a real number (at ${at} it is ${format(v, 4)}), so it can’t be drawn: draw real(…), imag(…) or |…| of it`);
        }
      }
      return (s) => {
        const v = settle(f(s));
        return isComplex(v) ? NaN : v;
      };
    }

    // Compile for complex numbers: every value is a Complex. params are the names the scope gives (x on a curve, a
    // function's parameters); cpar those of them that can be complex (a function's parameters). Numbers, i, names, + − × ÷ ^,
    // the functions in CX_FUNCS, the sheet's functions, sums and products, piecewise and ! are done here; any other builtin
    // takes real numbers (round(real(z))); the rest (lists, integrals, limits…) is compiled by compile and lifted when it
    // reads nothing complex, and is an error otherwise.
    function compileC(node, params, cpar = new Set()) {
      const C = (n) => compileC(n, params, cpar);
      switch (node.t) {
        case 'num': {
          const z = cx(node.v);
          return () => z;
        }
        case 'var': {
          const n = node.n;
          if (params.has(n)) return (s) => toCx(s[n], n);
          if (n === 'i' && !defs.has('i')) return () => CX_I;
          if (defs.has(n) && defs.get(n).kind === 'var') {
            const z = toCx(getVar(n), n);
            return () => z;
          }
          break; // pi, deg, an element's number…: as compile has them
        }
        case 'neg': {
          const a = C(node.a);
          return (s) => cMap(a(s), cneg);
        }
        case 'bin': {
          const op = CX_OPS[node.op];
          if (!op) break;
          const a = C(node.a);
          const b = C(node.b);
          return (s) => {
            const x = a(s);
            const y = b(s);
            return Array.isArray(x) || Array.isArray(y) ? cZipN([x, y], op) : op(x, y);
          };
        }
        case 'fact': {
          const a = C(node.a);
          return (s) => cMap(a(s), (z) => cx(factorial(realArg(z, '!'))));
        }
        case 'list': {
          // [1, i, −1, −i] (1.73.0): a flat list; lists of lists (matrices) stay real
          const items = node.items.map(C);
          return (s) =>
            items.map((f) => {
              const v = f(s);
              if (Array.isArray(v)) throw new MathError('Lists of lists of complex numbers aren’t supported yet');
              return v;
            });
        }
        case 'comp': {
          // [e^(2 pi i k/5) for k = [1...5]]: the variable takes the list's items, complex ones too
          const src = C(node.a);
          const name = node.v;
          const body = compileC(node.body, new Set([...params, name]), new Set([...cpar, name]));
          return (s) => {
            const items = src(s);
            if (!Array.isArray(items)) throw new MathError('After “for n =” put a list, like [n^2 for n = [1...5]]');
            const scope = Object.assign({}, s);
            const work = s.__work || { n: 0 };
            scope.__work = work;
            return items.map((k) => {
              if (++work.n > MAX_WORK) throw new MathError('That calculation has too many steps');
              scope[name] = k;
              const v = body(scope);
              if (Array.isArray(v)) throw new MathError('Lists of lists of complex numbers aren’t supported yet');
              return v;
            });
          };
        }
        case 'index': {
          if (node.b.t === 'filter') break; // L[L > 2] compares: real lists only
          const l = C(node.a);
          const at = C(node.b);
          return (s) => {
            const list = l(s);
            if (!Array.isArray(list)) throw new MathError('Only a list can be indexed, like L[2]');
            const pick = (z) => {
              const k = realArg(z, 'A list’s index');
              return Number.isInteger(k) && k >= 1 && k <= list.length ? list[k - 1] : CX_NAN;
            };
            return cMap(at(s), pick);
          };
        }
        case 'call': {
          const n = node.n;
          if (n === 'random' || n === 'randint') break;
          if (n === 'eig' && !defs.has('eig')) {
            // eig(A) (1.74.0): A is real, its eigenvalues a list that can have complex numbers in it
            if (node.args.length !== 1) throw new MathError('eig takes 1 argument: a square matrix, like eig([[2, 1], [1, 2]])');
            const arg = node.args[0];
            const no = () => new MathError('eig takes a matrix of real numbers');
            if ([...cpar].some((v) => usesName(arg, v))) throw no();
            let f;
            try {
              f = compile(arg, params);
            } catch (err) {
              throw err instanceof NeedComplex ? no() : err;
            }
            return (s) => eigenvalues(needMatrix(f(s), 'eig')).map(([re, im]) => cx(re, im));
          }
          const b = BUILTINS[n];
          if (b) {
            if (node.args.length < b[0] || node.args.length > b[1]) throw new MathError(`${n} takes ${b[0] === b[1] ? b[0] : `${b[0]}–${b[1]}`} argument${b[1] === 1 ? '' : 's'}`);
            if (CX_LIST[n]) {
              // total, product, mean, length, reverse of a complex list; join(L, M, 2i)
              const args = node.args.map(C);
              const fn = CX_LIST[n];
              return (s) => {
                const v = args.map((a) => a(s));
                if (n === 'join' || (n === 'mean' && v.length > 1)) return fn(v.flatMap((x) => (Array.isArray(x) ? x : [x])));
                if (!Array.isArray(v[0])) {
                  if (n === 'mean') return v[0];
                  throw new MathError(`${n} takes a list, like ${n}([1, i, 2])`);
                }
                return fn(v[0]);
              };
            }
            if (b[3] && b[3].raw) break; // other whole-list and matrix functions
            const args = node.args.map(C);
            const cf = CX_FUNCS[n];
            if (cf && (args.length === 1 || n === 'log')) {
              const fn = cf(ang);
              return args.length === 1 ? (s) => cMap(args[0](s), fn) : (s) => cZipN([args[0](s), args[1](s)], fn);
            }
            const fn = b[2](ang);
            if (STATS.has(n)) {
              // max(real(L)); mode can give a list
              return (s) => {
                const r = fn(...args.flatMap((a) => [a(s)].flat()).map((z) => realArg(z, n)));
                return Array.isArray(r) ? r.map((v) => cx(v)) : cx(r);
              };
            }
            return (s) => cZipN(args.map((a) => a(s)), (...v) => cx(fn(...v.map((z) => realArg(z, n)))));
          }
          if (defs.has(n) && defs.get(n).kind === 'func') {
            const f = getFuncC(n);
            if (node.args.length !== f.arity) throw new MathError(`${n} takes ${f.arity} argument${f.arity === 1 ? '' : 's'}`);
            const args = node.args.map(C);
            return (s) => f(args.map((a) => a(s)));
          }
          // not a function: a(2 + i) is a·(2 + i), as in compile
          if (node.args.length === 1 && !SPECIAL.has(n)) return C({ t: 'bin', op: '*', a: { t: 'var', n }, b: node.args[0] });
          break;
        }
        case 'sum': {
          const name = node.v;
          const body = compileC(node.body, new Set([...params, name]), new Set([...cpar].filter((p) => p !== name)));
          const lo = C(node.lo);
          const hi = C(node.hi);
          const times = node.op === '*';
          return (s) => {
            const a = Math.ceil(realArg(lo(s), times ? 'prod' : 'sum') - 1e-9);
            const b = Math.floor(realArg(hi(s), times ? 'prod' : 'sum') + 1e-9);
            if (a === -Infinity || b === Infinity) throw new MathError(`A ${times ? 'product' : 'sum'} to ∞ works with real numbers only`);
            if (!Number.isFinite(a) || !Number.isFinite(b)) throw new MathError(`A ${times ? 'product' : 'sum'} needs finite limits`);
            if (b - a >= MAX_TERMS) throw new MathError(`That ${times ? 'product' : 'sum'} has too many terms (the limit is ${MAX_TERMS.toLocaleString('en-US')})`);
            const scope = Object.assign({}, s);
            const work = s.__work || { n: 0 };
            scope.__work = work;
            let acc = times ? CX_ONE : cx(0);
            for (let k = a; k <= b; k++) {
              if (++work.n > MAX_WORK) throw new MathError('That calculation has too many steps');
              scope[name] = k;
              acc = cZipN([acc, body(scope)], times ? cmul : cadd);
            }
            return acc;
          };
        }
        case 'pw': {
          // the conditions compare real numbers; the values can be complex
          const parts = node.items.map(C);
          return (s) => {
            let k = 0;
            for (const ops of node.arms) {
              let ok = true;
              for (let j = 0; ok && j < ops.length; j++) ok = compare(ops[j], realArg(parts[k + j](s), 'A { } condition'), realArg(parts[k + j + 1](s), 'A { } condition'));
              if (ok) return parts[k + ops.length + 1](s);
              k += ops.length + 2;
            }
            return node.dflt ? parts[k](s) : CX_NAN;
          };
        }
      }
      // the rest, as compile has it, when it needs nothing complex
      const what = { list: 'A list', comp: 'A list', range: 'A list', index: 'Picking from a list', int: 'An integral', deriv: 'A derivative', prime: 'A derivative', lim: 'A limit', taylor: 'taylor(…)', rsum: 'A Riemann sum', tuple: 'A point', call: `${node.n}(…)` }[node.t] || 'That';
      const no = () => new MathError(`${what} doesn’t work with complex numbers yet`);
      if ([...cpar].some((n) => usesName(node, n))) throw no();
      let f;
      try {
        f = compile(node, params);
      } catch (err) {
        throw err instanceof NeedComplex ? no() : err;
      }
      return (s) => toCx(f(s), what);
    }

    // A value read into a complex row: a number or a Complex; lists and matrices don't mix with complex numbers yet
    function toCx(v, name) {
      if (typeof v === 'number') return cx(v);
      if (isComplex(v)) return v;
      // a flat list (1.73.0): its numbers as Complex
      if (Array.isArray(v) && v.every((x) => typeof x === 'number' || isComplex(x))) return v.map((x) => (isComplex(x) ? x : cx(x)));
      throw new MathError(`${isMatrix(v) ? 'Matrices don’t' : 'Lists of lists don’t'} mix with complex numbers yet (${name} is ${isMatrix(v) ? 'a matrix' : 'a list of lists'})`);
    }

    // A sheet function for complex arguments, f(1 + i): its body by compileC with the parameters complex. A restriction is
    // about real numbers, so a non-real argument has no value there.
    const funcCacheC = new Map();
    function getFuncC(name) {
      if (funcCacheC.has(name)) return funcCacheC.get(name);
      if (dupes.has(name)) throw new MathError(`“${name}” is defined more than once`);
      const def = defs.get(name);
      const key = `complex ${name}`;
      if (visiting.has(key)) throw new MathError(`“${name}” depends on itself`);
      visiting.add(key);
      try {
        const P = new Set(def.params);
        const body = compileC(def.ast, P, P);
        const ok = restriction(def, P);
        const fn = (args) => {
          const scope = {};
          def.params.forEach((p, k) => (scope[p] = args[k]));
          if (ok) {
            const real = {};
            for (const p of def.params) {
              if (scope[p].im !== 0) return CX_NAN;
              real[p] = scope[p].re;
            }
            if (!ok(real)) return CX_NAN;
          }
          return body(scope);
        };
        fn.arity = def.params.length;
        funcCacheC.set(name, fn);
        return fn;
      } finally {
        visiting.delete(key);
      }
    }

    // Names that could become sliders: single letters that aren't defined.
    function missingNames(ast, params) {
      const out = new Set();
      walk(ast, (n, bound) => {
        const name = n.t === 'var' ? n.n : n.t === 'call' && n.args.length === 1 && !BUILTINS[n.n] && !defs.has(n.n) ? n.n : null;
        if (!name || bound.has(name) || params.has(name) || name in CONSTANTS || defs.has(name) || name === 'x' || name === 'y' || name === 'i') return; // i: the imaginary unit (1.72.0)
        if (/^[a-zA-Z](_[a-zA-Z0-9]+)?$/.test(name)) out.add(name);
      });
      return [...out];
    }

    const X = new Set(['x']);
    const XY = new Set(['x', 'y']);
    const XYP = new Set(['x', 'y', YP]); // y″ = f(x, y, y′) (1.85.0)
    // A curve is one number per x. If a row gives a list there, say so instead of drawing nothing.
    const scalar = (body, scope) => {
      let v;
      try {
        v = body(scope);
      } catch (_) {
        return body; // some other problem: it shows up when drawn
      }
      if (isList(v)) throw new MathError('A list can’t be drawn as a curve. For points, write (list, list), like (L, L^2)');
      if (isMatrix(v)) throw new MathError('A matrix can’t be drawn as a curve');
      return body;
    };
    // The x values where a piecewise in a curve can jump (1.54.0): a condition term that is the curve's variable next to a term
    // without it (x < 1, 0 <= x <= a), worked out with the sliders. Calls of the sheet's one-variable functions with x itself
    // (y = f(x)) are followed, 3 deep. The graph checks each one and draws open and filled dots where the curve jumps or ends.
    const pwBreaks = (ast, v = 'x', depth = 0, out = []) => {
      walk(ast, (node, bound) => {
        if (bound.has(v)) return;
        if (node.t === 'call' && depth < 3 && node.args && node.args.length === 1 && node.args[0].t === 'var' && node.args[0].n === v) {
          const def = defs.get(node.n);
          if (def && def.kind === 'func' && def.params.length === 1) pwBreaks(def.ast, def.params[0], depth + 1, out);
        }
        if (node.t !== 'pw') return;
        for (const arm of pieces(node).arms) {
          arm.terms.forEach((term, k) => {
            if (term.t !== 'var' || term.n !== v) return;
            for (const side of [arm.terms[k - 1], arm.terms[k + 1]]) {
              if (!side || usesName(side, v)) continue;
              try {
                const b = compile(side, new Set())({});
                if (typeof b === 'number' && Number.isFinite(b)) out.push(b);
              } catch (_) {
                // a boundary that needs more than the sheet's numbers: no dot there
              }
            }
          });
        }
      });
      return out;
    };
    const withBreaks = (res, ast, v = 'x') => {
      const b = [...new Set(pwBreaks(ast, v))].sort((p, q) => p - q);
      if (b.length) res.breaks = b;
      return res;
    };
    // A row that is just a Riemann sum (or a name = one) lists Δx and the integral it estimates, and gives the parts to
    // draw (1.82.0). Only called once the value worked, so the arguments are good.
    const rsumRow = (ast) => {
      const word = `${ast.kind}sum`;
      const f = compile(ast.body, new Set([ast.v]));
      const scope = {};
      const height = (t) => {
        scope[ast.v] = t;
        return f(scope);
      };
      const [a, b, n] = [ast.lo, ast.hi, ast.c].map((e) => scalarArg(valueOf(e), word));
      const r = riemann(height, a, b, n, ast.kind, true, ast.v);
      const report = [{ name: `Δ${ast.v}`, value: format(r.dx, 8) }];
      let I = NaN;
      try {
        I = integrate((t) => {
          const y = height(t);
          return typeof y === 'number' ? y : NaN;
        }, a, b);
      } catch {
        // no integral to compare (a height that isn't a number somewhere between the sample points)
      }
      if (Number.isFinite(I)) report.push({ name: 'the integral', value: format(I, 8), minor: true });
      return { report, bars: r.parts ? { kind: ast.kind, parts: r.parts } : undefined };
    };
    // The nearest dy/dx = … or y″ = … row above row idx (one with an error too), or −1 (1.80.0; y″ 1.85.0)
    const fieldAbove = (idx) => {
      let j = idx - 1;
      while (j >= 0 && parsed[j].kind !== 'field' && parsed[j].kind !== 'field2' && !(parsed[j].kind === 'error' && (FIELD_RE.test(rows[j].text || '') || FIELD2_RE.test(rows[j].text || '')))) j--;
      return j;
    };
    // a number in y(a) = b or y′(a) = c
    const startAt = (n, what, row = 'y(a) = b') => {
      const v = valueOf(n);
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new MathError(`In ${row}, ${what} must be a number`);
      return v;
    };
    // The solution of y″ = f(x, y, y′) (row j) through (x0, y0) with the slope of a y′(a) = c row of the same equation
    // (between row j and the next equation; its a must be x0) (1.85.0)
    const secondOrder = (j, x0, y0) => {
      let end = j + 1;
      while (end < parsed.length && !['field', 'field2'].includes(parsed[end].kind) && !(parsed[end].kind === 'error' && (FIELD_RE.test(rows[end].text || '') || FIELD2_RE.test(rows[end].text || '')))) end++;
      const slopes = [];
      for (let k = j + 1; k < end; k++) if (parsed[k].kind === 'ivp1') slopes.push(parsed[k]);
      if (!slopes.length) throw new MathError('y″ = … needs a starting slope too: write y′(a) = c in a row under it');
      let v0 = NaN;
      let a1 = NaN;
      for (const q of slopes) {
        let a;
        let c;
        try {
          a = startAt(q.at, 'a', 'y′(a) = c');
          c = startAt(q.value, 'c', 'y′(a) = c');
        } catch (_) {
          throw new MathError('The starting slope y′(a) = c has an error');
        }
        a1 = a;
        if (Math.abs(a - x0) <= 1e-12 * Math.max(1, Math.abs(x0))) {
          v0 = c;
          break;
        }
      }
      if (!Number.isFinite(v0)) throw new MathError(`y(a) = b starts at x = ${format(x0, 6)} and y′(a) = c at x = ${format(a1, 6)}: write both at the same x`);
      let body;
      try {
        if (parsed[j].kind === 'error' || parsed[j].restrict) throw new MathError('error');
        body = scalar(compileR(parsed[j].ast, XYP, { x: 0.5, y: 0.5, [YP]: 0.5 }), { x: 0.5, y: 0.5, [YP]: 0.5 });
      } catch (_) {
        throw new MathError('The equation y″ = … above has an error');
      }
      const f = (x, Y) => {
        let v;
        try {
          v = body({ x, y: Y[0], [YP]: Y[1] });
        } catch (_) {
          v = NaN;
        }
        return [Y[1], typeof v === 'number' ? v : NaN];
      };
      if (!Number.isFinite(f(x0, [y0, v0])[1])) throw new MathError(`y″ isn’t defined at x = ${format(x0, 6)}, y = ${format(y0, 6)}, y′ = ${format(v0, 6)}, where this solution starts`);
      const curve = odeSystem(f, x0, [y0, v0]);
      curve.accel = (x) => { // y″(X) (1.86.0): the equation's right side at the solution's point
        const y = curve(x);
        const v = curve.slope(x);
        return Number.isFinite(y) && Number.isFinite(v) ? f(x, [y, v])[1] : NaN;
      };
      return curve;
    };
    return parsed.map((p, idx) => {
      solutionY = lastSolution;
      if (p.kind === 'empty') return { kind: 'empty' };
      if (p.kind === 'error') return { kind: 'error', message: p.error.message };
      try {
        if (p.restrict && !['graph', 'implicit', 'func', 'polar', 'regression'].includes(p.kind) && !(p.kind === 'expr' && (p.ast.t === 'tuple' ? isParametric(p.ast) : usesX(p.ast)))) {
          throw new MathError('A { } restriction only works on a graph, an equation or a function');
        }
        switch (p.kind) {
          case 'var': {
            const value = getVar(p.name);
            const plain = p.ast.t === 'num' || (p.ast.t === 'neg' && p.ast.a.t === 'num');
            const rs = p.ast.t === 'rsum' && !usesX(p.ast) ? rsumRow(p.ast) : null;
            const report = rs ? rs.report : isComplex(value) ? polarItems(value, deg) : statReport(p.ast, compile);
            // a + b i that came out real (b = 0): still a point of the complex plane (1.84.0)
            const rect = !plain && typeof value === 'number' && !defs.has('i') && rectangular(p.ast);
            return { kind: plain ? 'slider' : 'def', name: p.name, value, report, ...(rs && rs.bars ? { bars: rs.bars } : {}), ...(rect ? { rect: true } : {}) };
          }
          case 'func': {
            const graph = p.params.length === 1 && p.params[0] === 'x';
            const symbolic = hasCalculus(p.ast) ? symbolicOf(p.ast) : undefined;
            let f;
            try {
              f = getFunc(p.name);
            } catch (err) {
              if (!(err instanceof NeedComplex)) throw err;
              // a function with i in it (1.72.0): other rows call it with getFuncC; drawn where its value is real, when it is
              // real at x = 0.5 (f(x) = |x + i| is a curve, f(x) = x + i only a definition)
              const fc = getFuncC(p.name);
              let real = false;
              try {
                real = graph && !isComplex(settle(fc([cx(0.5)])));
              } catch (_) {
                real = false;
              }
              if (!real) return { kind: 'def', name: p.name, symbolic };
              return withBreaks({ kind: 'graph', fn: (x) => { const v = settle(fc([cx(x)])); return isComplex(v) ? NaN : v; }, name: p.name, symbolic }, p.ast);
            }
            if (graph) scalar(f, [0.5]);
            return graph ? withBreaks({ kind: 'graph', fn: (x) => f([x]), name: p.name, symbolic }, p.ast) : { kind: 'def', name: p.name, symbolic };
          }
          case 'graph': {
            const body = scalar(compileR(p.ast, X, { x: 0.5 }), { x: 0.5 });
            const ok = restriction(p, XY); // y = … {y < 4}: y is the value
            const fn = ok ? (x) => { const y = body({ x }); return ok({ x, y }) ? y : NaN; } : (x) => body({ x });
            return withBreaks({ kind: 'graph', fn, symbolic: hasCalculus(p.ast) ? symbolicOf(p.ast) : undefined }, p.ast);
          }
          case 'system': {
            // solve(…) (1.69.0): the unknowns are x, y (when used) and the names nothing defines, in the order x, y, z, then
            // a–w; sliders and other rows are numbers
            const used = new Set();
            for (const e of p.eqs) {
              for (const v of ['x', 'y']) if (usesName(e, v)) used.add(v);
              for (const n of missingNames(e, new Set())) used.add(n);
            }
            const rank = (n) => ({ x: 0, y: 1, z: 2 })[n] ?? 3;
            const names = [...used].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
            if (!names.length) throw new MathError('Nothing to solve for: use x, y or a name nothing defines');
            if (names.length > SYSTEM_MAX) throw new MathError(`solve finds at most ${SYSTEM_MAX} unknowns`);
            const P = new Set(names);
            // one polynomial equation with complex coefficients (1.77.0): z^2 = i, z^3 = −8i: every root, each its own number
            // (they don't come in conjugate pairs); the real ones as usual
            if (names.length === 1 && p.eqs.length === 1) {
              const cc = polyCoefsC(p.eqs[0], names[0]);
              if (cc && cc.some(([, im]) => im)) {
                const system = memoSolve(solveKey(`csystem ${names}`, [p.eqs[0].a, p.eqs[0].b], null, P), () => {
                  const roots = polyRoots(cc);
                  const real = (z) => !(Math.abs(z.im) > 1e-9 * Math.hypot(z.re, z.im));
                  const snap = (z) => {
                    const size = Math.hypot(z.re, z.im);
                    return { re: Math.abs(z.re) <= 1e-12 * size ? 0 : z.re, im: z.im, m: z.m };
                  };
                  const points = roots.filter(real).map((z) => [z.re]).sort((a, b) => a[0] - b[0]);
                  const croots = roots.filter((z) => !real(z)).map(snap).sort((a, b) => a.re - b.re || a.im - b.im);
                  const sys = { vars: names, points, poly: true, roots: croots };
                  if (!points.length && !croots.length) sys.none = true;
                  return sys;
                });
                return { kind: 'system', system };
              }
            }
            const sides = p.eqs.map((e) => [compile(e.a, P), compile(e.b, P)]);
            const scope = (v) => {
              const s = {};
              names.forEach((n, i) => (s[n] = v[i]));
              return s;
            };
            const num = (r) => {
              if (typeof r !== 'number') throw new MathError(isList(r) || isMatrix(r) ? 'solve works with numbers, not lists' : 'solve works with numbers');
              return r;
            };
            const F = (v) => {
              const s = scope(v);
              return sides.map(([L, R]) => num(L(s)) - num(R(s)));
            };
            const size = (v) => {
              const s = scope(v);
              return sides.map(([L, R]) => Math.abs(L(s)) + Math.abs(R(s)));
            };
            const system = memoSolve(solveKey(`system ${names}`, p.eqs.flatMap((e) => [e.a, e.b]), null, P), () => {
              const found = { vars: names, ...solveSystem(F, size, names.length, p.eqs.length) };
              // one polynomial equation in one unknown (1.76.0): its roots are all the solutions, complex ones listed in
              // conjugate pairs as under a row in x (1.65.0), at any size (1.67.0)
              const c = names.length === 1 && p.eqs.length === 1 && !found.infinite && !found.linear ? polyCoefs(p.eqs[0], names[0]) : null;
              if (!c) return found;
              const roots = polyRoots(c);
              const g = (t) => F([t])[0];
              const reals = realRoots(roots, found.more ? [] : found.points.map((pt) => pt[0]), g);
              const pairs = complexPairs(roots, reals);
              const sys = { vars: names, points: reals.map((r) => [r]), poly: true };
              if (pairs.length) sys.complex = pairs;
              if (!reals.length && !pairs.length) sys.none = true;
              return sys;
            });
            // in x and y, the solutions are also dots on the graph, where the curves cross (1.70.0)
            if (names.length === 2 && names[0] === 'x' && names[1] === 'y' && system.points.length) return { kind: 'points', points: system.points.map((pt) => [pt[0], pt[1]]), system };
            return { kind: 'system', system };
          }
          case 'implicit': {
            // An equation or inequality in x and y: the graph draws the curve F = 0, or the region where F rel 0.
            // x(y + 1) = 3 multiplies: a call of x or y (no function of that name) uses it too (1.80.0; before, the row listed
            // "solutions" in y as if x were y)
            const usesXY = (v) => {
              if (usesName(p.ast, v)) return true;
              let found = false;
              walk(p.ast, (n) => {
                if (n.t === 'call' && n.n === v && !defs.has(v)) found = true;
              });
              return found;
            };
            if (!usesXY('x') && !usesXY('y')) throw new MathError('Use x or y in an equation');
            const body = scalar(compileR(p.ast, XY, { x: 0.5, y: 0.5 }), { x: 0.5, y: 0.5 });
            const ok = restriction(p, XY);
            const res = { kind: 'implicit', rel: p.rel, fn: ok ? (x, y) => (ok({ x, y }) ? body({ x, y }) : NaN) : (x, y) => body({ x, y }) };
            // an equation in x alone or y alone (x^2 = 2, 2y + 1 = 0) also lists its solutions, an inequality (x^2 < 4)
            // where it holds; a restriction counts only when it is in the same variable ({x > 0}), so x^2 = 2 {y > 0}
            // lists none rather than wrong ones
            const [ux, uy] = [usesXY('x'), usesXY('y')];
            const other = ux ? 'y' : 'x';
            if (ux !== uy && !(p.restrict || []).some((c) => usesName(c.a, other) || usesName(c.b, other))) {
              // an inequality (x^2 < 4) gets the pieces where it holds instead (1.61.0)
              const g = (t) => res.fn(t, t);
              const v = ux ? 'x' : 'y';
              // a polynomial (degree 1 to 20) with no restriction: its roots are all the solutions, at any size, so they
              // fill in what the grid (±10⁶) misses (1.67.0), and the non-real ones are listed as conjugate pairs (1.65.0;
              // not under a restriction: {x > 0} says nothing about complex x)
              // (remembered by what the row reads, 1.71.0)
              res.solutions = memoSolve(solveKey(`solve ${v} ${p.rel}`, [p.ast], p.restrict, XY), () => {
                const c = !p.restrict ? polyCoefs(p.ast, v) : null;
                const roots = c ? polyRoots(c) : null;
                if (p.rel === '=') {
                  const sol = { v, rel: p.rel, ...solveOne(g) };
                  if (roots && !sol.all) {
                    if (!sol.more) sol.values = realRoots(roots, sol.values, g);
                    const pairs = complexPairs(roots, sol.values);
                    if (pairs.length) sol.complex = pairs;
                    sol.poly = true;
                  }
                  return sol;
                }
                if (roots) {
                  const found = solveOne(g);
                  return { v, rel: p.rel, poly: true, ...polyRelation(realRoots(roots, found.more ? [] : found.values, g), g, p.rel) };
                }
                return { v, rel: p.rel, ...solveRelation(g, p.rel) };
              });
            }
            return res;
          }
          case 'field': {
            // dy/dx = f(x, y) (1.80.0): the graph draws a short segment of slope f at points of a grid
            const body = scalar(compileR(p.ast, XY, { x: 0.5, y: 0.5 }), { x: 0.5, y: 0.5 });
            return { kind: 'field', fn: (x, y) => body({ x, y }) };
          }
          case 'field2': {
            // y″ = f(x, y, y′) (1.85.0): nothing to draw by itself; y(a) = b and y′(a) = c under it draw a solution
            scalar(compileR(p.ast, XYP, { x: 0.5, y: 0.5, [YP]: 0.5 }), { x: 0.5, y: 0.5, [YP]: 0.5 });
            return { kind: 'ode2' };
          }
          case 'ivp1': {
            // y′(a) = c (1.85.0): read by the y(a) = b row of the same equation
            const j = fieldAbove(idx);
            if (j < 0 || parsed[j].kind === 'field' || (parsed[j].kind === 'error' && FIELD_RE.test(rows[j].text || '')))
              throw new MathError('y′(a) = c is where a solution of y″ = … starts sloping: write y″ = … in a row above it (dy/dx = … needs only y(a) = b)');
            startAt(p.at, 'a', 'y′(a) = c');
            startAt(p.value, 'c', 'y′(a) = c');
            return { kind: 'ivp1' };
          }
          case 'ivp': {
            // y(a) = b (1.80.0): the solution of the nearest slope field above through (a, b), worked out as it is drawn;
            // under y″ = … (1.85.0) with y′(a) = c from a row of the same equation
            const j = fieldAbove(idx);
            if (j < 0) throw new MathError('y(a) = b starts a solution of a slope field: write dy/dx = … in a row above it');
            const x0 = startAt(p.at, 'a');
            const y0 = startAt(p.value, 'b');
            if (parsed[j].kind === 'field2' || (parsed[j].kind === 'error' && FIELD2_RE.test(rows[j].text || ''))) {
              const curve = secondOrder(j, x0, y0);
              lastSolution = curve;
              return { kind: 'graph', fn: curve, ivp: [x0, y0] };
            }
            let body;
            try {
              if (parsed[j].kind === 'error' || parsed[j].restrict) throw new MathError('error'); // a { } on a field is an error there
              body = scalar(compileR(parsed[j].ast, XY, { x: 0.5, y: 0.5 }), { x: 0.5, y: 0.5 }); // as the field row checks it
            } catch (_) {
              throw new MathError('The slope field above has an error');
            }
            const f = (x, y) => {
              try {
                const v = body({ x, y });
                return typeof v === 'number' ? v : NaN;
              } catch (_) {
                return NaN;
              }
            };
            const s0 = f(x0, y0);
            if (!Number.isFinite(s0)) throw new MathError(`The slope isn’t defined at (${format(x0, 6)}, ${format(y0, 6)}), where this solution starts`);
            const curve = odeCurve(f, x0, y0);
            lastSolution = curve;
            return { kind: 'graph', fn: curve, ivp: [x0, y0] };
          }
          case 'polar': {
            // r = f(theta): drawn as the points (r cos theta, r sin theta) for theta in [0, 2pi], or in the range the restriction gives
            const body = compileR(p.ast, new Set([THETA]), { [THETA]: 0.5 });
            const [lo, hi] = paramRange(p, THETA);
            const ok = restriction(p, new Set([THETA]));
            return { kind: 'param', polar: true, lo, hi, fn: (t) => { const r = body({ [THETA]: t }); return ok && !ok({ [THETA]: t }) ? [NaN, NaN] : [r * Math.cos(t), r * Math.sin(t)]; } };
          }
          case 'regression': {
            const fit = getFit(p);
            const regression = { params: p.fitNames.map((name, j) => ({ name, value: fit.values[name], se: fit.se[j] })), r2: fit.r2, points: fit.points, of: fit.of, linear: fit.linear };
            return fit.curve ? { kind: 'graph', fn: fit.curve, regression } : { kind: 'regression', regression };
          }
          case 'vline': {
            if (usesX(p.ast)) throw new MathError('x = … must be a number');
            const value = valueOf(p.ast);
            if (isMatrix(value)) throw new MathError('x = … must be a number, not a matrix');
            if (isComplex(value)) throw new MathError(`x = … must be a real number, not ${format(value)}`);
            return { kind: 'vline', value };
          }
          case 'expr': {
            if (p.ast.t === 'call' && (p.ast.n === 'histogram' || p.ast.n === 'boxplot')) {
              if (usesX(p.ast)) throw new MathError(`${p.ast.n}(…) takes a list of numbers, not x`);
              return statsPlot(p.ast.n, p.ast.args.map((n) => compile(n, new Set())({})));
            }
            if (p.ast.t === 'tuple' && isParametric(p.ast)) {
              // (f(t), g(t)): a curve, t from 0 to 2pi unless the restriction says otherwise: (cos(t), sin(t)) {0 <= t <= pi}
              if (p.ast.items.length !== 2) throw new MathError('A curve needs two coordinates, (x(t), y(t))');
              const [bx, by] = p.ast.items.map((n) => compileR(n, new Set(['t']), { t: 0.5 }));
              const [lo, hi] = paramRange(p, 't');
              const ok = restriction(p, new Set(['t']));
              return { kind: 'param', lo, hi, fn: (t) => (ok && !ok({ t }) ? [NaN, NaN] : [bx({ t }), by({ t })]) };
            }
            if (p.ast.t === 'tuple') {
              const [a, b] = p.ast.items.map(valueOf);
              if (isMatrix(a) || isMatrix(b)) throw new MathError('A point’s coordinates are numbers or lists, not matrices');
              // a complex number z as a point is (real(z), imag(z)) (1.72.0)
              if (isComplex(a) || isComplex(b)) throw new MathError(`A point’s coordinates are real numbers, not ${format(isComplex(a) ? a : b, 4)}: for a complex number z as a point, write (real(z), imag(z))`);
              if (isList(a) || isList(b)) {
                // (L, M): one point per pair; a single number goes with every item
                const xs = isList(a) ? a : b.map(() => a);
                const ys = isList(b) ? b : a.map(() => b);
                if (xs.length !== ys.length) throw new MathError(`The two lists must be the same length (${xs.length} and ${ys.length})`);
                return { kind: 'points', points: xs.map((x, k) => [x, ys[k]]) };
              }
              return { kind: 'point', point: [a, b] };
            }
            const symbolic = hasCalculus(p.ast) ? symbolicOf(p.ast) : undefined;
            if (usesX(p.ast)) {
              const body = scalar(compileR(p.ast, X, { x: 0.5 }), { x: 0.5 });
              const ok = restriction(p, XY);
              return withBreaks({ kind: 'graph', fn: ok ? (x) => { const y = body({ x }); return ok({ x, y }) ? y : NaN; } : (x) => body({ x }), symbolic }, p.ast);
            }
            if (p.ast.t === 'call' && p.ast.n === 'euler' && !defs.has('euler') && solutionY) {
              // the steps under the row, and the solution's own value there to compare (1.81.0)
              const value = valueOf(p.ast);
              const [X, n] = p.ast.args.map((a) => valueOf(a));
              const st = eulerSteps(solutionY, X, n);
              const at = (x) => format(parseFloat(x.toPrecision(12)), 6);
              const items = [{ name: 'h', value: format(st.h, 6) }];
              st.xs.slice(1).forEach((x, k) => {
                if (k === 8 && n > 10) items.push({ name: '…', minor: true });
                items.push({ name: `y(${at(x)})`, value: format(st.ys[k + 1], 8) });
              });
              items.push({ name: `the solution’s y(${at(X)})`, value: format(solutionY(X), 8), minor: true });
              return { kind: 'value', value, symbolic, report: items, path: st.path || undefined };
            }
            if (p.ast.t === 'rsum') {
              const value = valueOf(p.ast);
              const rs = rsumRow(p.ast);
              return { kind: 'value', value, symbolic, report: rs.report, ...(rs.bars ? { bars: rs.bars } : {}) };
            }
            const value = valueOf(p.ast);
            const rect = typeof value === 'number' && !defs.has('i') && rectangular(p.ast); // (1.84.0)
            return { kind: 'value', value, symbolic, report: isComplex(value) ? polarItems(value, deg) : statReport(p.ast, compile), ...(rect ? { rect: true } : {}) };
          }
        }
      } catch (err) {
        const params = p.params ? new Set(p.params) : p.kind === 'polar' ? new Set([THETA]) : p.kind === 'graph' || (p.ast && usesX(p.ast)) ? X : p.ast && isParametric(p.ast) ? new Set(['t']) : new Set();
        const missing = p.ast ? [...new Set([p.ast, ...(p.restrict || []).flatMap((c) => [c.a, c.b])].flatMap((a) => missingNames(a, params)))] : [];
        const unknown = err instanceof MathError && err.missing ? unknownCall(rows[idx].text || '', known) : null;
        if (unknown) return { kind: 'error', message: unknownCallMessage(unknown), missing: missing.filter((n) => !(n.length === 1 && unknown.includes(n))) };
        return { kind: 'error', message: err.message, missing };
      }
      return { kind: 'empty' };
    });
  }

  // ---------- typesetting (MathML) ----------

  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const DISPLAY_NAMES = { asin: 'arcsin', acos: 'arccos', atan: 'arctan' };
  const GREEK = { pi: 'π', tau: 'τ', phi: 'φ', inf: '∞', theta: 'θ' };
  const mrow = (...p) => `<mrow>${p.join('')}</mrow>`;
  const mo = (t) => `<mo>${esc(t)}</mo>`;
  const mn = (t) => `<mn>${esc(t)}</mn>`;
  const mi = (t, upright) => `<mi${upright ? ' mathvariant="normal"' : ''}>${esc(t)}</mi>`;
  const paren = (inner) => mrow(mo('('), inner, mo(')'));

  function numText(v) {
    if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
    const t = String(parseFloat(v.toPrecision(12)));
    return t.replace('-', '−');
  }

  // How tightly a node binds: 1 sum, 2 product or sign, 3 power, 5 atom.
  function prec(n) {
    if (n.paren) return 5;
    switch (n.t) {
      case 'bin': return n.op === '+' || n.op === '-' ? 1 : n.op === '*' ? 2 : n.op === '/' ? 4 : 3;
      case 'neg': case 'deriv': case 'int': case 'sum': case 'lim': return 2;
      case 'num': return n.v < 0 ? 2 : 5;
      default: return 5;
    }
  }

  function varML(name) {
    if (name === 'deg') return mo('°');
    if (name === YP) return `<msup>${mi('y')}${mo('′')}</msup>`; // y′ in y″ = … (1.85.0)
    if (name.startsWith('el_')) return mi(name.slice(3), true);
    if (FORMULAS.has(name)) return `<mrow>${FORMULAS.get(name).ml}</mrow>`;
    if (GREEK[name]) return mi(GREEK[name]);
    const m = /^([a-zA-Z]+)_([a-zA-Z0-9]+)$/.exec(name);
    if (m) return `<msub>${mi(m[1], m[1].length > 1)}${mi(m[2], true)}</msub>`;
    return mi(name, name.length > 1);
  }

  function toML(n) {
    const wrap = (c, min) => (prec(c) < min ? paren(toML(c)) : toML(c));
    if (n.paren) return paren(toML({ ...n, paren: false })); // a group kept for reading: 1 + (x − 1) + …
    switch (n.t) {
      case 'num': return n.v < 0 ? mrow(mo('−'), mn(numText(-n.v))) : mn(numText(n.v));
      case 'var': return varML(n.n);
      case 'neg': return mrow(mo('−'), wrap(n.a, 3));
      case 'fact': return mrow(wrap(n.a, 5), mo('!'));
      case 'tuple': return paren(n.items.map(toML).join(mo(',')));
      case 'list': return mrow(mo('['), n.items.map(toML).join(mo(',')), mo(']'));
      case 'range': return mrow(mo('['), toML(n.a), n.c ? mrow(mo(','), toML(n.c)) : '', mo('…'), toML(n.b), mo(']'));
      case 'comp': return mrow(mo('['), toML(n.body), mi('for', true), varML(n.v), mo('='), toML(n.a), mo(']'));
      case 'filter': return mrow(toML(n.a), mo(n.op === '<=' ? '≤' : n.op === '>=' ? '≥' : n.op === '!=' ? '≠' : n.op), toML(n.b));
      case 'pw': {
        const sym = (op) => mo(op === '<=' ? '≤' : op === '>=' ? '≥' : op === '!=' ? '≠' : op);
        const { arms, other } = pieces(n);
        const parts = arms.map(({ terms, ops, value }) => mrow(...terms.flatMap((t, i) => (i ? [sym(ops[i - 1]), toML(t)] : [toML(t)])), ...(value.implied ? [] : [mo(':'), toML(value)])));
        if (other) parts.push(toML(other));
        return mrow(mo('{'), parts.join(mo(',')), mo('}'));
      }
      case 'index': return mrow(wrap(n.a, 5), mo('['), toML(n.b), mo(']'));
      case 'bin': {
        const { a, b } = n;
        if (n.op === '+') return mrow(toML(a), mo('+'), toML(b));
        if (n.op === '-') return mrow(toML(a), mo('−'), wrap(b, 2));
        if (n.op === '/') return `<mfrac>${toML(a)}${toML(b)}</mfrac>`;
        if (powerOfFunction(n)) return mrow(`<msup>${mi(DISPLAY_NAMES[a.n] || a.n, true)}${toML(b)}</msup>`, paren(toML(a.args[0])));
        if (n.op === '^') return `<msup>${wrap(a, 4)}${toML(b)}</msup>`;
        const left = wrap(a, 2);
        const right = prec(b) < 3 || (b.t === 'num' && !n.imp) ? paren(toML(b)) : toML(b);
        const tight = n.imp && !(b.t === 'num') && !(a.t === 'num' && b.t === 'num');
        return mrow(left, tight ? '' : mo('·'), right);
      }
      case 'call': {
        if (n.n === 'sqrt' && n.args.length === 1) return `<msqrt>${toML(n.args[0])}</msqrt>`;
        if (n.n === 'cbrt' && n.args.length === 1) return `<mroot>${toML(n.args[0])}${mn('3')}</mroot>`;
        if (n.n === 'log' && n.args.length === 2) return mrow(`<msub>${mi('log', true)}${toML(n.args[1])}</msub>`, mrow(mo('('), toML(n.args[0]), mo(')'))); // log base b of x
        if (n.n === 'nthroot' && n.args.length === 2) return `<mroot>${toML(n.args[1])}${toML(n.args[0])}</mroot>`;
        if (n.n === 'abs' && n.args.length === 1) return mrow(mo('|'), toML(n.args[0]), mo('|'));
        if (n.n === 'exp' && n.args.length === 1) return `<msup>${mi('e')}${toML(n.args[0])}</msup>`;
        const builtin = BUILTINS[n.n];
        const head = builtin ? mi(DISPLAY_NAMES[n.n] || (n.n.startsWith('el_') ? n.n.slice(3) : n.n), true) : varML(n.n);
        return mrow(head, paren(n.args.map(toML).join(mo(','))));
      }
      case 'prime': return mrow(varML(n.n), '<mo lspace="0" rspace="0">' + '′'.repeat(n.order) + '</mo>', paren(n.args.map(toML).join(mo(','))));
      case 'deriv': {
        const k = derivOrder(n);
        if (k > 1) return mrow(`<mfrac><msup>${mi('d')}<mn>${k}</mn></msup>${mrow(mi('d'), `<msup>${varML(n.v)}<mn>${k}</mn></msup>`)}</mfrac>`, wrap(derivInner(n, k), 3));
        return mrow(`<mfrac>${mi('d')}${mrow(mi('d'), varML(n.v))}</mfrac>`, wrap(n.body, 3));
      }
      case 'int': return mrow(`<msubsup>${mo('∫')}${toML(n.lo)}${toML(n.hi)}</msubsup>`, toML(n.body), mi('d'), varML(n.v));
      case 'taylor': return mrow(mi('taylor', true), paren([toML(n.body), varML(n.v), toML(n.lo), toML(n.hi)].join(mo(','))));
      case 'rsum': return mrow(mi(`${n.kind}sum`, true), paren([toML(n.body), ...(n.named ? [varML(n.v)] : []), toML(n.lo), toML(n.hi), toML(n.c)].join(mo(','))));
      case 'lim': {
        const side = n.hi && n.hi.t === 'num' ? (n.hi.v > 0 ? '+' : n.hi.v < 0 ? '−' : '') : n.hi && n.hi.t === 'neg' ? '−' : '';
        const at = side ? `<msup>${toML(n.lo)}${mo(side)}</msup>` : toML(n.lo);
        return mrow(`<munder>${mi('lim', true)}${mrow(varML(n.v), mo('→'), at)}</munder>`, wrap(n.body, 2));
      }
      case 'sum': return mrow(`<munderover>${mo(n.op === '*' ? '∏' : '∑')}${mrow(varML(n.v), mo('='), toML(n.lo))}${toML(n.hi)}</munderover>`, wrap(n.body, 2));
    }
    return '';
  }

  // The math inside <math>…</math>, ready for innerHTML.
  const toMathML = (ast) => `<math>${toML(ast)}</math>`;

  // Typeset one row as typed, or null when it can't be read yet (empty or mid-typing).
  // `allTexts` is every row's text, so names defined elsewhere split the way they do when evaluating.
  function typeset(text, allTexts = [text]) {
    return typesetPlain(text, allTexts);
  }

  function typesetPlain(text, allTexts = [text]) {
    const src = rewriteLogBase(String(text || '').trim());
    if (!src) return null;
    const known = new Set([...RESERVED, 'x', 'y']);
    for (const t of allTexts) {
      const m = LHS_RE.exec(t || '');
      if (m) known.add(m[1]);
    }
    try {
      const tilde = splitTilde(src);
      if (tilde) {
        const side = (t) => toML(parseTokens(tokenize(rewrite(t), known)));
        return `<math>${mrow(side(tilde.lhs), mo('∼'), side(tilde.rhs))}</math>`;
      }
      // y″ = …, y′(a) = c (1.85.0)
      const fm2 = FIELD2_RE.exec(src);
      if (fm2) {
        const rhs = parseTokens(tokenize(rewrite(primeSide(src.slice(fm2[0].length))), new Set([...known, YP])));
        const lhs = /^\s*y/.test(fm2[0]) ? `<msup>${mi('y')}${mo('″')}</msup>` : `<mfrac>${mrow('<msup><mi>d</mi><mn>2</mn></msup>', mi('y'))}${mrow(mi('d'), '<msup><mi>x</mi><mn>2</mn></msup>')}</mfrac>`;
        return `<math>${mrow(lhs, mo('='), toML(rhs))}</math>`;
      }
      const iv1 = ivp1Row(src, known);
      if (iv1) return `<math>${mrow(`<msup>${mi('y')}${mo('′')}</msup>`, paren(toML(iv1.at)), mo('='), toML(iv1.value))}</math>`;
      // dy/dx = …, y′ = … (1.80.0)
      const fm = FIELD_RE.exec(src);
      if (fm) {
        const rhs = parseTokens(tokenize(rewrite(src.slice(fm[0].length)), known));
        const lhs = /^\s*y/.test(fm[0]) ? `<msup>${mi('y')}${mo('′')}</msup>` : `<mfrac>${mrow(mi('d'), mi('y'))}${mrow(mi('d'), mi('x'))}</mfrac>`;
        return `<math>${mrow(lhs, mo('='), toML(rhs))}</math>`;
      }
      const m = LHS_RE.exec(src);
      // sin(x) = cos(y), sqrt(x) = y: an equation, as parseRow reads it, not a definition of sin (1.69.0; the editor showed
      // s·q·r·t(x) = y)
      if (m && !(m[2] && RESERVED.has(m[1]))) {
        const params = m[2] ? m[2].split(',').map((p) => p.trim()) : null;
        const inner = new Set(known);
        if (params) params.forEach((p) => inner.add(p));
        const rhs = parseTokens(tokenize(rewrite(src.slice(m[0].length)), inner));
        const lhs = params ? mrow(varML(m[1]), paren(params.map(varML).join(mo(',')))) : varML(m[1]);
        return `<math>${mrow(lhs, mo('='), toML(rhs))}</math>`;
      }
      const ivp = ivpRow(src, known); // y(0) = 1 (1.80.0)
      if (ivp) return `<math>${mrow(mi('y'), paren(toML(ivp.at)), mo('='), toML(ivp.value))}</math>`;
      if (hasEqualsOutsideBrackets(src)) return null;
      return toMathML(parseTokens(tokenize(rewrite(src), known)));
    } catch (_) {
      return null;
    }
  }

  // ---------- formatting ----------

  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };

  function format(v, digits = 10) {
    if (v instanceof Matrix) return `[${v.rows.slice(0, 12).map((r) => format(r, digits)).join(', ')}${v.m > 12 ? `, … (${v.m} rows)` : ''}]`;
    if (Array.isArray(v)) {
      const shown = v.slice(0, 12).map((x) => format(x, Math.min(digits, 6)));
      return `[${shown.join(', ')}${v.length > 12 ? `, … (${v.length} items)` : ''}]`;
    }
    if (v instanceof Complex) return complexText(v, (x) => format(x, digits));
    if (typeof v !== 'number' || Number.isNaN(v)) return 'undefined';
    if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
    if (v === 0 || Object.is(v, -0)) return '0';
    const abs = Math.abs(v);
    if (abs >= 1e12 || abs < 1e-6) {
      const [m, e] = v.toExponential(digits - 1).split('e');
      const mant = parseFloat(m).toString();
      return `${mant.replace('-', '−')} × 10${String(parseInt(e, 10)).split('').map((c) => SUP[c]).join('')}`;
    }
    const s = parseFloat(v.toPrecision(digits)).toString();
    return s.replace('-', '−');
  }

  // ---------- systems of equations (1.69.0) ----------
  // F(v) → the m residuals lhs − rhs at the n unknowns v; size(v) → |lhs| + |rhs| of each, the scale a residual is judged by.
  // Linear (F(v) = A v + F(0) to round-off at three more points): Gaussian elimination with partial pivoting gives the one
  // solution, or says there is none or infinitely many. Otherwise (m = n needed) Newton's method from a grid of starts near
  // 0 (`systemStarts`), the step halved until |F| falls, a damped least-squares step where the Jacobian is singular. A
  // point counts when every |F_i| ≤ 1e-9·size_i + 1e-14. Returns { points, linear?, none?, infinite?, more? }.
  const SYSTEM_SHOWN = 12;
  const SYSTEM_MS = 150; // the Newton search stops starting new points after this long
  const SYSTEM_NEAR = 12; // the dense grid of starts reaches this far (two unknowns; see systemStarts)
  // where F is checked against the linear prediction: near 0, and far out so x² + y² = 10¹⁴ isn't taken for linear
  const SYSTEM_PROBES = [[0.37, -1.3, 2.1, 0.55, -0.8, 1.7], [-2.9, 0.61, -0.45, 3.3, 1.1, -0.27], [1234.5, -987.6, 456.7, -2345.6, 789.1, -1567.8]];
  const EPS = 2.220446049250313e-16;
  const maxAbs = (v) => v.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const norm2 = (v) => Math.sqrt(v.reduce((m, x) => m + x * x, 0));

  // Row-reduce A|b (copies) with partial pivoting; pivots below tol·max|A| count as zero. → { x, rank, consistent }
  function elimSystem(A, b, tol = 1e-11) {
    const m = A.length;
    const n = A[0].length;
    const M = A.map((row, i) => [...row, b[i]]);
    const scale = Math.max(...A.flat().map(Math.abs)) || 1;
    const pivots = [];
    let r = 0;
    for (let c = 0; c < n && r < m; c++) {
      let best = r;
      for (let i = r + 1; i < m; i++) if (Math.abs(M[i][c]) > Math.abs(M[best][c])) best = i;
      if (!(Math.abs(M[best][c]) > tol * scale)) continue;
      [M[r], M[best]] = [M[best], M[r]];
      for (let i = 0; i < m; i++) {
        if (i === r || !M[i][c]) continue;
        const k = M[i][c] / M[r][c];
        for (let j = c; j <= n; j++) M[i][j] -= k * M[r][j];
        M[i][c] = 0;
      }
      pivots.push(c);
      r++;
    }
    const bScale = Math.max(maxAbs(b), scale);
    const consistent = M.slice(r).every((row) => Math.abs(row[n]) <= 1e-9 * bScale);
    const x = new Array(n).fill(0);
    pivots.forEach((c, k) => (x[c] = M[k][n] / M[k][c]));
    return { x, rank: r, consistent };
  }

  // A coordinate that is a short decimal (6 figures at most) when rounded to `digits` becomes it (1.9999999999999996 → 2,
  // 0.7500000000000001 → 0.75); others stay as computed, since rounding would spoil exact forms like (3 − √5)/2. `zero`: a
  // coordinate this small beside the rest (or beside 1) becomes 0.
  function snapPoint(v, zero = 1e-12, digits = 12) {
    const big = Math.max(maxAbs(v), zero === 1e-12 ? 0 : 1);
    return v.map((x) => {
      if (Math.abs(x) <= zero * big) return 0;
      const r = parseFloat(x.toPrecision(digits));
      return parseFloat(r.toPrecision(6)) === r ? r : x;
    });
  }

  function linearSystem(F, n, m) {
    const f0 = F(new Array(n).fill(0));
    if (!f0 || !f0.every(Number.isFinite)) return null;
    // coefficients by central differences over ±1024 (exact for a linear F; a wide step keeps the round-off of a big
    // constant, like 10¹⁴, small beside them)
    const h = 1024;
    const A = Array.from({ length: m }, () => new Array(n));
    for (let j = 0; j < n; j++) {
      const up = new Array(n).fill(0);
      const dn = new Array(n).fill(0);
      up[j] = h;
      dn[j] = -h;
      const fu = F(up);
      const fd = F(dn);
      if (!fu || !fd) return null;
      for (let i = 0; i < m; i++) A[i][j] = (fu[i] - fd[i]) / (2 * h);
      if (!A.every((row) => Number.isFinite(row[j]))) return null;
    }
    for (const probe of SYSTEM_PROBES) {
      const v = probe.slice(0, n);
      const fv = F(v);
      if (!fv) return null;
      for (let i = 0; i < m; i++) {
        let pred = f0[i];
        let mag = 0;
        for (let j = 0; j < n; j++) {
          pred += A[i][j] * v[j];
          mag += Math.abs(A[i][j] * v[j]);
        }
        if (!(Math.abs(fv[i] - pred) <= 1e-9 * mag + 64 * EPS * (Math.abs(f0[i]) + Math.abs(fv[i]) + mag))) return null;
      }
    }
    if (A.every((row) => row.every((a) => a === 0))) {
      // no unknown left after all (x − x = 3): true for every value or for none
      return f0.every((f) => f === 0) ? { points: [], linear: true, infinite: true } : { points: [], linear: true, none: true };
    }
    const { x, rank, consistent } = elimSystem(A, f0.map((f) => -f));
    if (!consistent) return { points: [], linear: true, none: true };
    if (rank < n) return { points: [], linear: true, infinite: true };
    // one step of refinement against the true F, then 12 figures
    const { x: d } = elimSystem(A, F(x).map((f) => -f));
    const refined = x.map((xi, i) => xi + d[i]);
    const better = maxAbs(F(refined)) <= maxAbs(F(x)) ? refined : x;
    const snapped = snapPoint(better);
    return { points: [maxAbs(F(snapped)) <= maxAbs(F(better)) * 4 + 64 * EPS * maxAbs(f0) ? snapped : better], linear: true };
  }

  // Starting points near 0: a grid a little off the axes (so a symmetric system doesn't start on a singular point), wider
  // for few unknowns, plus some far out.
  function systemStarts(n) {
    const out = [];
    const grid = (k, lo, hi) => {
      const pts = [];
      for (let i = 0; i < k; i++) pts.push(lo + ((hi - lo) * i) / (k - 1) + 0.1234 * (hi - lo) / (k - 1));
      return pts;
    };
    if (n === 1) {
      for (const a of grid(41, -20, 20)) out.push([a]);
      for (const a of [100, 1000, 1e4, 1e6]) out.push([a], [-a]);
    } else if (n === 2) {
      for (const a of grid(13, -12, 12)) for (const b of grid(13, -12, 12)) out.push([a, b]);
      for (const a of grid(5, -100, 100)) for (const b of grid(5, -100, 100)) out.push([a, b]);
    } else if (n === 3) {
      for (const a of grid(6, -9, 9)) for (const b of grid(6, -9, 9)) for (const c of grid(6, -9, 9)) out.push([a, b, c]);
    } else {
      let seed = 12345;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 240; i++) out.push(Array.from({ length: n }, () => 20 * rnd() - 10));
    }
    return out;
  }

  // the Jacobian by central differences
  function jacobian(F, x) {
    const n = x.length;
    let J = null;
    for (let j = 0; j < n; j++) {
      const h = 6e-6 * Math.max(1, Math.abs(x[j]));
      const up = x.slice();
      const dn = x.slice();
      up[j] += h;
      dn[j] -= h;
      const fu = F(up);
      const fd = F(dn);
      if (!J) J = fu.map(() => new Array(n));
      for (let i = 0; i < fu.length; i++) J[i][j] = (fu[i] - fd[i]) / (2 * h);
    }
    return J.every((row) => row.every(Number.isFinite)) ? J : null;
  }

  function newtonSystem(F, size, n) {
    const found = []; // { x, singular }
    const ok = (v, f) => {
      const s = size(v);
      return f.every((fi, i) => Math.abs(fi) <= 1e-9 * s[i] + 1e-14);
    };
    const safe = (v) => {
      try {
        const f = F(v);
        return f.every(Number.isFinite) ? f : null;
      } catch (e) {
        if (e instanceof MathError && /numbers/.test(e.message)) throw e; // a list in it: the row's error
        return null;
      }
    };
    const t0 = Date.now();
    const nearFound = (x) => found.some((g) => maxAbs(g.x.map((v, i) => v - x[i])) <= 1e-6 * (1 + maxAbs(x)));
    for (const start of systemStarts(n)) {
      if (Date.now() - t0 > SYSTEM_MS) break;
      let x = start;
      let f = safe(x);
      if (!f) continue;
      let size2 = norm2(f);
      for (let it = 0; it < 80 && size2 > 0; it++) {
        const J = jacobian((v) => safe(v) || v.map(() => NaN), x);
        if (!J) break;
        let { x: d, rank } = elimSystem(J, f.map((v) => -v), 1e-13);
        if (rank < n) {
          // singular: a damped least-squares step (JᵀJ + λI) d = −Jᵀf
          const JtJ = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => J.reduce((s, row) => s + row[a] * row[b], 0)));
          const lam = 1e-6 * Math.max(1e-300, ...JtJ.map((row, a) => row[a]));
          JtJ.forEach((row, a) => (row[a] += lam));
          d = elimSystem(JtJ, Array.from({ length: n }, (_, a) => -J.reduce((s, row, i) => s + row[a] * f[i], 0)), 1e-15).x;
        }
        let t = 1;
        let xn = null;
        let fn = null;
        let nn = Infinity;
        for (let k = 0; k < 30; k++, t /= 2) {
          xn = x.map((xi, i) => xi + t * d[i]);
          fn = safe(xn);
          nn = fn ? norm2(fn) : Infinity;
          if (nn < size2) break;
        }
        if (!(nn < size2)) break;
        const moved = maxAbs(xn.map((v, i) => v - x[i]));
        x = xn;
        f = fn;
        size2 = nn;
        if (moved <= 1e-15 * (1 + maxAbs(x)) || maxAbs(x) > 1e15) break;
        // already found from another start: this one would only polish it again
        if (it > 2 && size2 < 1e-6 && nearFound(x)) break;
      }
      if (!ok(x, f) || nearFound(x)) continue;
      const J = jacobian((v) => safe(v) || v.map(() => NaN), x);
      found.push({ x, singular: !J || elimSystem(J, new Array(n).fill(0), 1e-7).rank < n });
    }
    // a whole curve (or surface) of solutions: every start lands somewhere different on it, and none is isolated
    if (found.length >= 3 && found.every((g) => g.singular)) return { points: [], infinite: true };
    // a tangent meeting (y = x², y = 0) is only found to ~1e-8, a triple one (y = tan x, y = x) to ~1e-6, so a coordinate
    // that small becomes 0 when the point still solves it (a simple root at 3e-6 doesn't: moving it breaks the 1e-9 test)
    // and where the Jacobian is singular the point is only good to ~8 figures (1.0000000008 at a sphere touching a plane),
    // so an 8-figure rounding is tried first there (its residual can be 0 either way)
    let points = found.map((g) => {
      for (const digits of g.singular ? [8, 12] : [12]) {
        for (const zero of [1e-5, 1e-12]) {
          const s = snapPoint(g.x, zero, digits);
          const fs = safe(s);
          if (fs && ok(s, fs)) return s;
        }
      }
      return g.x;
    });
    // Too many (y = sin x, y = 0.5): the ones the dense grid covers, |every value| ≤ 12, where none is skipped; the far ones
    // Newton happened to reach leave gaps, so they aren't listed
    let more = false;
    if (points.length > SYSTEM_SHOWN) {
      more = true;
      points = points.filter((p) => maxAbs(p) <= SYSTEM_NEAR).sort((a, b) => maxAbs(a) - maxAbs(b)).slice(0, SYSTEM_SHOWN);
    }
    points.sort((a, b) => {
      for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
      return 0;
    });
    return { points, ...(points.length ? {} : { none: true }), ...(more ? { more } : {}) };
  }

  function solveSystem(F, size, n, m) {
    const tryF = (v) => {
      try {
        const f = F(v);
        return f.every(Number.isFinite) ? f : null;
      } catch (e) {
        if (e instanceof MathError && /numbers/.test(e.message)) throw e;
        return null;
      }
    };
    const lin = linearSystem(tryF, n, m);
    if (lin) return lin;
    if (m !== n) throw new MathError(`Equations that aren’t linear need as many equations as unknowns (here ${m} for ${n})`);
    return newtonSystem(F, size, n);
  }

  // ---------- solutions of an equation in one variable (1.60.0) ----------
  // Real solutions of g(t) = 0 (an equation in one variable). Samples a grid on [−10, 10] (step 0.02) and a logarithmic
  // one from ±10⁻⁶ to ±10⁶ (100 per decade), about 3,400 values; refines each sign change by bisection, and each dip of |g|
  // that doesn't change sign (a double root like (x − 1)² = 0) by golden-section search. Returns { values: every solution
  // if there are at most 8, else the 6 nearest 0, ascending; more: there were more; stretches: [[from, to]] where g is 0
  // on a whole interval (floor(x) = 2); all: g is 0 wherever it is defined }.
  const [SOLVE_ALL, SOLVE_SOME] = [8, 6];
  // the sample points both solvers use: [−10, 10] by 0.02, then ±10^(k/100) out to 10⁶ and in to 10⁻⁶; made once
  let SOLVE_GRID = null;
  function solveGrid() {
    if (SOLVE_GRID) return SOLVE_GRID;
    const ts = [0];
    for (let i = 0; i <= 1000; i++) if (i !== 500) ts.push(-10 + i * 0.02);
    for (let k = -6 * 100; k <= 6 * 100; k++) {
      const t = 10 ** (k / 100);
      if (t > 10 || t < 0.02) ts.push(t, -t);
    }
    SOLVE_GRID = ts.sort((a, b) => a - b);
    return SOLVE_GRID;
  }
  function solveOne(g) {
    const ts = solveGrid();
    const gs = ts.map((t) => g(t));
    const finite = gs.filter(Number.isFinite);
    if (finite.length && finite.every((v) => v === 0)) return { values: [], all: true };
    const roots = [];
    const add = (r) => roots.push(r);
    const stretches = [];
    // the edge between a zero sample and a non-zero one, found by bisection on "g is 0"
    const edge = (zero, other) => {
      for (let i = 0; i < 60; i++) {
        const m = (zero + other) / 2;
        if (m === zero || m === other) break;
        if (g(m) === 0) zero = m;
        else other = m;
      }
      return parseFloat(zero.toPrecision(12));
    };
    const bisect = (a, b, ga) => {
      for (let i = 0; i < 80; i++) {
        const m = (a + b) / 2;
        if (m === a || m === b) break;
        const gm = g(m);
        if (gm === 0) return m;
        if (Math.sign(gm) === Math.sign(ga)) [a, ga] = [m, gm];
        else b = m;
      }
      return (a + b) / 2;
    };
    for (let i = 0; i < ts.length; i++) {
      const ga = gs[i];
      if (ga === 0) {
        if (gs[i + 1] === 0) {
          // g is 0 on a whole stretch: report it once, from edge to edge
          let j = i;
          while (gs[j + 1] === 0) j++;
          stretches.push([i > 0 ? edge(ts[i], ts[i - 1]) : ts[i], j + 1 < ts.length ? edge(ts[j], ts[j + 1]) : ts[j]]);
          i = j;
        } else add(ts[i]);
        continue;
      }
      if (i + 1 < ts.length) {
        const gb = gs[i + 1];
        if (Number.isFinite(ga) && Number.isFinite(gb) && gb !== 0 && Math.sign(ga) !== Math.sign(gb)) {
          const r = bisect(ts[i], ts[i + 1], ga);
          // a sign change across a pole (1/x = 0) is not a root: there |g| grows instead of vanishing
          if (Math.abs(g(r)) <= 1e-9 * Math.max(1, Math.abs(ga), Math.abs(gb))) add(r);
        }
      }
      // a dip that touches 0 without crossing: |g| smaller than both neighbours
      if (i > 0 && i + 1 < ts.length) {
        const [gp, gn] = [gs[i - 1], gs[i + 1]];
        if ([gp, ga, gn].every(Number.isFinite) && Math.sign(gp) === Math.sign(ga) && Math.sign(ga) === Math.sign(gn) && Math.abs(ga) < Math.abs(gp) && Math.abs(ga) < Math.abs(gn)) {
          let [a, b] = [ts[i - 1], ts[i + 1]];
          const k = (Math.sqrt(5) - 1) / 2;
          for (let j = 0; j < 100 && b - a > 1e-15 * Math.max(1, Math.abs(a)); j++) {
            const [c, d] = [b - k * (b - a), a + k * (b - a)];
            if (Math.abs(g(c)) < Math.abs(g(d))) b = d;
            else a = c;
          }
          const m = (a + b) / 2;
          if (Math.abs(g(m)) <= 1e-12 * Math.max(1, Math.abs(gp), Math.abs(gn))) add(m);
        }
      }
    }
    roots.sort((a, b) => a - b);
    const uniq = [];
    for (const r of roots) if (!uniq.length || Math.abs(r - uniq[uniq.length - 1]) > 1e-9 * Math.max(1, Math.abs(r))) uniq.push(r);
    // snap to a whole number or a short decimal when that is a root too (bisection stops one ulp off: 2 vs 1.9999999999999998)
    const snapped = uniq.map((r) => {
      const s = parseFloat(r.toPrecision(12));
      return Math.abs(g(s)) <= Math.abs(g(r)) ? s : r;
    });
    // up to 8 are all listed; more than that (sin(x) = 0.5 repeats forever) and the 6 nearest 0 stand for them
    const show = snapped.length > SOLVE_ALL ? SOLVE_SOME : snapped.length;
    const near = snapped.slice().sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, show).sort((a, b) => a - b);
    return { values: near, more: snapped.length > show, stretches };
  }

  // Where an inequality in one variable holds (x^2 < 4 → −2 < x < 2), as intervals { lo, hi, loIn, hiIn } (ends may be
  // ±Infinity). The edges are where "g rel 0 and g is defined" changes between neighbouring samples of the same grid as
  // solveOne, found by bisection: roots, poles (1/x > 0) and ends of the domain (sqrt(x) < 2). An end is included when g is
  // defined there and either it is a root (|g| ≤ 1e-9 of its size nearby) and the relation allows equality, or g clearly
  // satisfies it (sqrt's 0). For ≤ and ≥, isolated roots where g only touches 0 ((x − 1)² ≤ 0) come from solveOne and are
  // added as single points. More than 8 pieces (periodic) → the 4 nearest 0 and more: true.
  function solveRelation(g, rel) {
    const ts = solveGrid();
    const ok = (t) => {
      const v = g(t);
      return Number.isFinite(v) && (rel === '<' ? v < 0 : rel === '>' ? v > 0 : rel === '<=' ? v <= 0 : v >= 0);
    };
    const hs = ts.map(ok);
    const edges = [];
    for (let i = 0; i + 1 < ts.length; i++) {
      if (hs[i] === hs[i + 1]) continue;
      let [a, b] = hs[i] ? [ts[i], ts[i + 1]] : [ts[i + 1], ts[i]]; // ok(a), not ok(b)
      for (let k = 0; k < 80; k++) {
        const m = (a + b) / 2;
        if (m === a || m === b) break;
        if (ok(m)) a = m;
        else b = m;
      }
      const e = (a + b) / 2;
      // next to 0 → 0 (a pole or a domain edge there); else the 12-figure rounding when g is no larger there
      const s = parseFloat(e.toPrecision(12));
      edges.push(Math.abs(e) < 1e-9 ? 0 : Math.abs(g(s)) <= Math.abs(g(e)) ? s : e);
    }
    const strict = rel === '<' || rel === '>';
    const endIn = (t) => {
      const v = g(t);
      if (!Number.isFinite(v)) return false;
      const near = Math.max(1, ...[t - 1e-3 * Math.max(1, Math.abs(t)), t + 1e-3 * Math.max(1, Math.abs(t))].map((u) => Math.abs(g(u))).filter(Number.isFinite));
      return Math.abs(v) <= 1e-9 * near ? !strict : ok(t);
    };
    const pieces = [];
    let lo = hs[0] ? -Infinity : null;
    for (const e of edges) {
      if (lo === null) lo = e;
      else {
        pieces.push({ lo, hi: e });
        lo = null;
      }
    }
    if (lo !== null) pieces.push({ lo, hi: Infinity });
    let out = pieces.map(({ lo, hi }) => ({ lo, hi, loIn: Number.isFinite(lo) && endIn(lo), hiIn: Number.isFinite(hi) && endIn(hi) }));
    if (!strict) {
      for (const r of solveOne(g).values) {
        if (!out.some((p) => (p.lo < r || (p.lo === r && p.loIn)) && (r < p.hi || (r === p.hi && p.hiIn)))) out.push({ lo: r, hi: r, loIn: true, hiIn: true });
      }
      out.sort((a, b) => a.lo - b.lo);
    }
    return limitPieces(out);
  }
  // more than SOLVE_ALL pieces (periodic): the 4 nearest 0 and more: true
  function limitPieces(out) {
    if (out.length <= SOLVE_ALL) return { pieces: out, more: false };
    const dist = (p) => (p.lo <= 0 && 0 <= p.hi ? 0 : Math.min(Math.abs(p.lo), Math.abs(p.hi)));
    return { pieces: out.slice().sort((a, b) => dist(a) - dist(b)).slice(0, 4).sort((a, b) => a.lo - b.lo), more: true };
  }

  // ---------- exact values (1.58.0) ----------
  // The fraction, multiple of π (e, π², ln 2) or square root a number stands for when its decimal can't show it: 1/3, 3π/4,
  // √3/2, −2√5/3. Returned as row text (`1/3`, `3pi/4`, `sqrt(3)/2`) so it can be typeset and pasted back. Searched in that order
  // by continued fractions with small denominators, and accepted only within 1e-11 (relative), so a value that merely
  // looks close (0.3333 typed by hand) gets nothing; a terminating decimal (0.5, 1.25, 0.1 + 0.2) gets nothing either.
  const EXACT_TOL = 1e-11;

  // the best p/q with q ≤ maxDen for x ≥ 0 (convergents of its continued fraction), or null if none is within EXACT_TOL
  function smallFraction(x, maxDen) {
    let [h0, h1, k0, k1] = [0, 1, 1, 0];
    let rest = x;
    for (let i = 0; i < 40; i++) {
      const a = Math.floor(rest);
      const [h2, k2] = [a * h1 + h0, a * k1 + k0];
      if (k2 > maxDen) return null;
      [h0, h1, k0, k1] = [h1, h2, k1, k2];
      if (Math.abs(h1 / k1 - x) <= EXACT_TOL * Math.max(1, x)) return [h1, k1];
      if (rest - a < 1e-15) return null;
      rest = 1 / (rest - a);
    }
    return null;
  }
  // a decimal ends when the denominator has no prime factors but 2 and 5
  const terminates = (q) => {
    while (q % 2 === 0) q /= 2;
    while (q % 5 === 0) q /= 5;
    return q === 1;
  };
  // n = a²·b with b square-free → [a, b]
  function squarePart(n) {
    let [a, b] = [1, n];
    for (let f = 2; f * f <= b; f++) {
      while (b % (f * f) === 0) {
        b /= f * f;
        a *= f;
      }
    }
    return [a, b];
  }
  // exactForm is pure and is asked about the same numbers again on every edit (each row's result, each solution, twice
  // over in calc.js's chips), and a miss costs ~0.1 ms: remember the last few hundred.
  const EXACT_MEMO = new Map();
  const EXACT_MEMO_MAX = 512;
  function exactForm(v) {
    if (typeof v !== 'number') return null;
    if (EXACT_MEMO.has(v)) return EXACT_MEMO.get(v);
    const r = exactFormOf(v);
    if (EXACT_MEMO.size >= EXACT_MEMO_MAX) EXACT_MEMO.clear();
    EXACT_MEMO.set(v, r);
    return r;
  }
  function exactFormOf(v) {
    if (!Number.isFinite(v) || Number.isInteger(v)) return null;
    const x = Math.abs(v);
    if (x < 1e-6 || x >= 1e6) return null;
    const sign = v < 0 ? '-' : '';
    const over = (top, q) => (q === 1 ? top : `${top}/${q}`);
    const times = (n, what) => (n === 1 ? what : `${n}${what}`);
    const f = smallFraction(x, 1000);
    if (f) return terminates(f[1]) || f[0] > 1e5 ? null : `${sign}${over(f[0], f[1])}`;
    const pi = smallFraction(x / Math.PI, 24);
    if (pi && pi[0] <= 100) return `${sign}${over(times(pi[0], 'pi'), pi[1])}`;
    // a multiple of e, the same way (1.68.0): e/2, 3e/4, for Taylor coefficients of e^x away from 0 and exp(1)
    const en = smallFraction(x / Math.E, 24);
    if (en && en[0] <= 100) return `${sign}${over(times(en[0], 'e'), en[1])}`;
    // multiples of π² and of ln 2 (1.79.0), for sums to ∞: Σ 1/n² = π²/6, Σ 1/(2n − 1)² = π²/8, Σ (−1)ⁿ⁺¹/n = ln 2
    const pi2 = smallFraction(x / (Math.PI * Math.PI), 24);
    if (pi2 && pi2[0] <= 100) return `${sign}${over(times(pi2[0], 'pi^2'), pi2[1])}`;
    const l2 = smallFraction(x / Math.LN2, 12);
    if (l2 && l2[0] <= 24) return `${sign}${over(times(l2[0], 'ln(2)'), l2[1])}`;
    const sq = smallFraction(x * x, 100);
    if (sq && sq[0] <= 10000) {
      // √(p/q) = √(p·q)/q = a√b/q, then a/q in lowest terms
      const [a, b] = squarePart(sq[0] * sq[1]);
      const g = gcd(a, sq[1]);
      if (b > 1) return `${sign}${over(times(a / g, `sqrt(${b})`), sq[1] / g)}`;
    }
    return quadSurd(v) || twoSurds(v);
  }

  // (p + r√s)/q with whole p ≠ 0, r (1…12), q (1…12) in lowest terms and square-free s ≤ 100, for |v| ≤ 1000 (1.66.0):
  // the solutions of a quadratic with whole coefficients ((3 − √5)/2), the golden ratio, tan(π/8) = √2 − 1. The smallest
  // q wins, then the smallest s, then the smallest r. About 17,000 candidates, so the test is much tighter than
  // EXACT_TOL: p must be whole to SURD_TOL of q·v (100 times double precision; a value computed to the last digit passes,
  // one from a numeric integral doesn't). Random decimals in ±10: 0 taken in 200,000 (EXACT_TOL here took 1 in 7,000).
  const SURD_TOL = 1e-13;
  const SQUARE_FREE = [];
  for (let n = 2; n <= 100; n++) if (squarePart(n)[0] === 1) SQUARE_FREE.push(n);
  const ROOTS = SQUARE_FREE.map(Math.sqrt);
  function quadSurd(v) {
    if (!(Math.abs(v) <= 1000)) return null;
    for (let q = 1; q <= 12; q++) {
      const t = q * v;
      const tol = SURD_TOL * Math.max(1, Math.abs(t));
      for (let i = 0; i < SQUARE_FREE.length; i++) {
        for (let r = 1; r <= 12; r++) {
          for (const sr of [r, -r]) {
            const p = t - sr * ROOTS[i];
            const pr = Math.round(p);
            if (pr === 0 || Math.abs(pr) > 1000 || Math.abs(p - pr) > tol || gcd(gcd(Math.abs(pr), r), q) !== 1) continue;
            const surd = `${r === 1 ? '' : r}sqrt(${SQUARE_FREE[i]})`;
            const core = pr > 0 ? `${pr} ${sr > 0 ? '+' : '-'} ${surd}` : sr > 0 ? `${surd} - ${-pr}` : `${pr} - ${surd}`;
            return q === 1 ? core : `(${core})/${q}`;
          }
        }
      }
    }
    return null;
  }

  // (1.70.0) Two square roots: (a√s + b√t)/q with s < t square-free up to 30 (18 of them), a and b whole in ±1…6, q 1…12,
  // gcd(a, b, q) = 1: cos 15° = (√2 + √6)/4, √3 − √2 = 1/(√3 + √2), sin 75°. All 22,032 sums a√s + b√t are worked out
  // once, on first use, into a sorted Float64Array (~3 ms); for each q a binary search says whether one is within
  // SURD_TOL of q·v, and only then `twoSurdParts` finds which (a miss costs ~0.01 ms; trying each a and solving for b
  // for every q cost ~0.4 ms). |v| ≤ 100. Text: a positive term first, else the smaller root first:
  // `(sqrt(2) + sqrt(6))/4`, `sqrt(3) - sqrt(2)`, `-sqrt(2) - sqrt(3)`.
  const TWO_SURD_MAX = 30;
  const TWO_SURD_COUNT = SQUARE_FREE.filter((n) => n <= TWO_SURD_MAX).length;
  let twoSurdSorted = null;
  function twoSurdSums() {
    if (twoSurdSorted) return twoSurdSorted;
    const sums = new Float64Array(((TWO_SURD_COUNT * (TWO_SURD_COUNT - 1)) / 2) * 144);
    let k = 0;
    for (let i = 0; i < TWO_SURD_COUNT; i++)
      for (let j = i + 1; j < TWO_SURD_COUNT; j++)
        for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) if (a && b) sums[k++] = a * ROOTS[i] + b * ROOTS[j];
    return (twoSurdSorted = sums.sort());
  }
  // t = a√s + b√t (s, t by index into SQUARE_FREE) → [i, j, a, b], the first in i, j, a order, gcd(a, b, q) = 1; or null
  function twoSurdParts(t, tol, q) {
    for (let i = 0; i < TWO_SURD_COUNT; i++) {
      for (let j = i + 1; j < TWO_SURD_COUNT; j++) {
        for (let a = -6; a <= 6; a++) {
          if (!a) continue;
          const b = (t - a * ROOTS[i]) / ROOTS[j];
          const br = Math.round(b);
          if (br === 0 || Math.abs(br) > 6 || Math.abs(b - br) * ROOTS[j] > tol || gcd(gcd(Math.abs(a), Math.abs(br)), q) !== 1) continue;
          return [i, j, a, br];
        }
      }
    }
    return null;
  }
  function twoSurds(v) {
    if (!(Math.abs(v) <= 100)) return null;
    const sums = twoSurdSums();
    const term = (c, i) => `${Math.abs(c) === 1 ? '' : Math.abs(c)}sqrt(${SQUARE_FREE[i]})`;
    for (let q = 1; q <= 12; q++) {
      const t = q * v;
      const tol = SURD_TOL * Math.max(1, Math.abs(t));
      // the first sum ≥ t − tol: is it ≤ t + tol?
      let [lo, hi] = [0, sums.length];
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sums[mid] < t - tol) lo = mid + 1;
        else hi = mid;
      }
      if (!(lo < sums.length && sums[lo] <= t + tol)) continue;
      const parts = twoSurdParts(t, tol, q);
      if (!parts) continue;
      const [i, j, a, b] = parts;
      const [A, B] = [term(a, i), term(b, j)];
      const core = a > 0 ? `${A} ${b > 0 ? '+' : '-'} ${B}` : b > 0 ? `${B} - ${A}` : `-${A} - ${B}`;
      return q === 1 ? core : `(${core})/${q}`;
    }
    return null;
  }

  // Lists and matrices (1.63.0): every item as exact text, in the same shape, or null. Only when it tells something: at
  // least one item whose decimal doesn't end (1/3, √2, π/4). Integers stay integers (−1.9999999999999996 from inv is −2),
  // other fractions are written as fractions (0.6 → 3/5), and one item with no exact form (0.1234…) means none at all.
  const EXACT_ITEMS_MAX = 144;
  function exactItems(value) {
    if (isComplex(value)) return complexExact(value);
    const matrix = isMatrix(value);
    const flat = matrix ? value.rows.flat() : Array.isArray(value) ? value : null;
    const finite = (v) => (typeof v === 'number' ? Number.isFinite(v) : !matrix && isComplex(v) && Number.isFinite(v.re) && Number.isFinite(v.im));
    if (!flat || !flat.length || flat.length > EXACT_ITEMS_MAX || !flat.every(finite)) return null;
    // a list's complex items (1.74.0: eig) are two numbers each, joined back as a + bi
    const r = exactParts(flat.flatMap((v) => (isComplex(v) ? [v.re, Math.abs(v.im)] : [v])));
    if (!r || !r.tells) return null;
    let k = 0;
    const items = flat.map((v) => (isComplex(v) ? complexJoin(v, r.items[k++], r.items[k++]) : r.items[k++]));
    if (!matrix) return items;
    const n = value.rows[0].length;
    return { rows: value.rows.map((_, i) => items.slice(i * n, (i + 1) * n)) };
  }

  // a + b i written out (1.84.0): a sum whose terms read no i except one, which is i, c·i or i·c (c without i). Such a
  // row's dot stays on the graph when b is 0, so dragging it across the real axis doesn't lose it.
  function rectangular(ast) {
    const terms = [];
    const flat = (n) => {
      if (!n.paren && n.t === 'bin' && (n.op === '+' || n.op === '-')) {
        flat(n.a);
        flat(n.b);
      } else if (!n.paren && n.t === 'neg') flat(n.a);
      else terms.push(n);
    };
    flat({ ...ast, paren: false });
    const isI = (n) => n.t === 'var' && n.n === 'i';
    const withI = terms.filter((n) => usesName(n, 'i'));
    if (withI.length !== 1) return false;
    const t = withI[0];
    return isI(t) || (t.t === 'bin' && t.op === '*' && ((isI(t.a) && !usesName(t.b, 'i')) || (isI(t.b) && !usesName(t.a, 'i'))));
  }

  // A complex value's polar form (1.83.0): r and θ (−π < θ ≤ π, or degrees), each with its exact form when it has one, as
  // report items: 1 + i → r = √2 ≈ 1.4142136, θ = π/4 ≈ 0.78539816.
  const prettyExact = (t) => t.replace(/sqrt\((\d+)\)/g, '√$1').replace(/pi/g, 'π').replace(/\^2/g, '²').replace(/-/g, '−');
  function polarItems(z, degrees) {
    const r = Math.hypot(z.re, z.im);
    const t = Math.atan2(z.im, z.re);
    if (!Number.isFinite(r) || !Number.isFinite(t)) return undefined;
    const show = (v, exact) => {
      const e = exact && exactForm(v);
      return e ? `${prettyExact(e)} ≈ ${format(v, 8)}` : format(v, 8);
    };
    const deg = (t * 180) / Math.PI;
    const whole = Math.round(deg);
    return [
      { name: 'r', value: show(r, true) },
      { name: 'θ', value: degrees ? `${Math.abs(deg - whole) < 1e-9 ? format(whole) : format(deg, 8)}°` : show(t, true) },
    ];
  }

  // Each number's exact text (whole, an exact form, or a small fraction), and whether one of them tells something the
  // decimal doesn't (a fraction alone doesn't); null when a number has none.
  function exactParts(flat) {
    let tells = false;
    const items = [];
    // item by item, stopping at the first without an exact form (exactForm costs ~0.1 ms when it finds none)
    for (const v of flat) {
      const r = Math.round(v);
      if (Math.abs(v - r) <= EXACT_TOL * Math.max(1, Math.abs(v))) {
        items.push(String(r === 0 ? 0 : r));
        continue;
      }
      const e = exactForm(v);
      if (e) {
        tells = true;
        items.push(e);
        continue;
      }
      const f = smallFraction(Math.abs(v), 1000);
      if (!(f && f[1] > 1 && f[0] <= 1e5)) return null;
      items.push(`${v < 0 ? '-' : ''}${f[0]}/${f[1]}`);
    }
    return { items, tells };
  }

  // A complex number's exact form as row text (1.72.0): its parts as exactItems finds them, when one of them tells something
  // the decimal doesn't: 1/2 + sqrt(3)/2i, -1/3i. A part with a sum in it is bracketed: (sqrt(2) - 1)i.
  function complexExact(z) {
    const r = exactParts([z.re, Math.abs(z.im)]);
    return r && r.tells ? complexJoin(z, r.items[0], r.items[1]) : null;
  }
  function complexJoin(z, re, m) {
    let depth = 0;
    const sum = [...m].some((c, k) => ((depth += c === '(' ? 1 : c === ')' ? -1 : 0), depth === 0 && k > 0 && (c === '+' || c === '-')));
    const im = m === '1' ? 'i' : sum ? `(${m})i` : `${m}i`;
    if (m === '0') return re;
    if (re === '0') return z.im < 0 ? `-${im}` : im;
    return `${re} ${z.im < 0 ? '-' : '+'} ${im}`;
  }

  // Evaluate a one-off expression (search-box calculator). Returns null unless it's a plain number.
  function quick(src) {
    try {
      const [res] = evaluate([{ text: src }]);
      return res.kind === 'value' && Number.isFinite(res.value) ? res.value : null;
    } catch (_) {
      return null;
    }
  }

  // ---------- LaTeX <-> row text (for the typeset math editor) ----------
  // The editor (MathQuill) works in LaTeX; rows are stored and evaluated as plain text. fromLatex turns what the editor
  // holds into the row's text, and toLatex turns a row's text into LaTeX to put in the editor. Both are tolerant: anything
  // they don't understand comes through as it is, and evaluation then reports it.

  function lexLatex(src) {
    const toks = [];
    for (let i = 0; i < src.length; ) {
      const c = src[i];
      if (c === '\\') {
        const m = /^\\([A-Za-z]+|.)/.exec(src.slice(i));
        if (!m) {
          i++;
          continue;
        }
        toks.push({ t: 'cmd', v: m[1] });
        i += m[0].length;
      } else if (c === '{' || c === '}') {
        toks.push({ t: c });
        i++;
      } else {
        toks.push({ t: 'ch', v: c });
        i++;
      }
    }
    return toks;
  }

  // Is `s` one operand on its own: a number, a single variable, a power of one, a call like sin(x), or a (bracketed group)?
  // Anything else (2x, a+b, ab) gets brackets, because here "1/2x" means (1/2)x, not 1/(2x).
  function isAtom(s) {
    if (/^(\d+\.?\d*|\.\d+)$/.test(s)) return true;
    if (/^[A-Za-z](_[A-Za-z0-9]+)?(\^(-?[\w.]+|\(.*\)))?$/.test(s) && !/\^\(.*\).+/.test(s)) return true;
    if (/^(\d+\.?\d*)\^(-?[\w.]+)$/.test(s)) return true;
    const call = /^([A-Za-z]*)\(/.exec(s);
    if (call && s.endsWith(')')) {
      let depth = 0;
      for (let k = call[1].length; k < s.length; k++) {
        if (s[k] === '(') depth++;
        else if (s[k] === ')' && --depth === 0 && k < s.length - 1) return false;
      }
      return depth === 0;
    }
    return false;
  }
  const bracketed = (s) => (isAtom(s) ? s : `(${s})`);

  const LATEX_WORDS = { cdot: '*', times: '*', div: '/', pi: 'pi', tau: 'tau', theta: 'theta', vartheta: 'theta', phi: 'phi', varphi: 'phi', infty: 'inf', le: '<=', leq: '<=', ge: '>=', geq: '>=', ne: '!=', neq: '!=', sim: '~', ',': '', ';': '', ' ': '', '!': '', quad: ' ', qquad: ' ', '%': '%', ldots: '...', dots: '...', cdots: '...', lfloor: 'floor(', rfloor: ')', lceil: 'ceil(', rceil: ')', '&': '', '|': '|', '{': '{', '}': '}' };
  // MathQuill writes these operator names as \\name (its built-in list also has det, dim and lim; 1.62.0 added them: a typed
  // det(A) used to come through as "\\det(A)", which didn't parse)
  const LATEX_FUNCS = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'sinh', 'cosh', 'tanh', 'ln', 'log', 'exp', 'arcsin', 'arccos', 'arctan', 'min', 'max', 'gcd', 'det', 'dim', 'lim', 'arg']); // arg: 1.72.0

  // "(…)" as one bracket from the first character to the last: e^{(x+1)(x-1)} needs brackets round its exponent, which
  // /^\(.*\)$/ took for one group and wrote e^(x+1)(x-1), that is e^(x+1)·(x−1) (1.77.0).
  function oneGroup(s) {
    if (s[0] !== '(' || s[s.length - 1] !== ')') return false;
    for (let k = 0, depth = 0; k < s.length; k++) {
      if (s[k] === '(') depth++;
      else if (s[k] === ')' && --depth === 0) return k === s.length - 1;
    }
    return false;
  }

  const BAR_OPEN = '\uE000';
  const BAR_CLOSE = '\uE001';
  const BAR_MARKS = /[\uE000\uE001]/g;
  function fromLatex(latex) {
    const toks = lexLatex(String(latex || ''));
    let i = 0;
    const peek = () => toks[i];

    // One argument: a {group}, or a single token.
    function arg() {
      const tk = peek();
      if (!tk) return '';
      if (tk.t === '{') {
        i++;
        const s = seq('}');
        if (peek() && peek().t === '}') i++;
        return s;
      }
      i++;
      if (tk.t === 'ch') return tk.v;
      return tk.t === 'cmd' ? LATEX_WORDS[tk.v] ?? `\\${tk.v}` : '';
    }

    // An integral's "dx" at rest[k]: d, a letter, then the end, a non-letter, or another differential (dxdy); not d/dx's d
    let intDepth = 0; // integrals being read around the current point
    const differential = (rest, k) =>
      rest[k] === 'd' && /[A-Za-z]/.test(rest[k + 1] || '') && rest[k - 1] !== '/' && (!/[A-Za-z0-9_]/.test(rest[k + 2] || '') || (rest[k + 2] === 'd' && /[A-Za-z]/.test(rest[k + 3] || ''))) && !inName(rest, k);
    // Is rest[k] inside a function's name, like the d of normalpdf (1.72.0: ∫ normalpdf(…) dx was cut at "df")?
    const inName = (rest, k) => {
      let j = k;
      while (j > 0 && /[A-Za-z]/.test(rest[j - 1])) j--;
      let e = k + 1;
      while (e < rest.length && /[A-Za-z]/.test(rest[e])) e++;
      const run = rest.slice(j, e);
      for (const name of RESERVED) {
        if (name.length < 2 || !/^[A-Za-z]+$/.test(name)) continue;
        for (let at = run.indexOf(name); at >= 0; at = run.indexOf(name, at + 1)) if (at <= k - j && k - j < at + name.length) return true;
      }
      return false;
    };

    // Where a sum's, product's or lim's expression ends in `rest` (the text after it): the first + − = < > or , outside
    // brackets and bars (it may begin with a sign), or a ) ] or | that closes one opened before it (1.71.0: in
    // \sin\left(\sum_{n=1}^{3}n\right) the ")" belongs to sin; before, the text was sin(sum(n), n, 1, 3)).
    // Does the {…} opening at rest[k] have a ":" of its own (outside brackets inside it), like a piecewise?
    function braceHasColon(rest, k) {
      let depth = 0;
      for (let j = k; j < rest.length; j++) {
        const ch = rest[j];
        if ('([{'.includes(ch)) depth++;
        else if (')]}'.includes(ch) && --depth === 0) return false;
        else if (ch === ':' && depth === 1) return true;
      }
      return false;
    }
    function exprEnd(rest) {
      let depth = 0;
      let bars = 0;
      // bars from `from` to where the expression's bracket closes
      const barsAhead = (from) => {
        let d = 0;
        let c = 0;
        for (let j = from; j < rest.length; j++) {
          const h = rest[j];
          if ('([{'.includes(h)) d++;
          else if (')]}'.includes(h)) {
            if (d === 0) break;
            d--;
          } else if (h === '|') c++;
        }
        return c;
      };
      for (let k = 0; k < rest.length; k++) {
        const ch = rest[k];
        if (intDepth && depth === 0 && bars === 0 && differential(rest, k)) return k; // ∫ Σ n dx: the dx is the integral's
        if (ch === '(' || ch === '[') depth++;
        else if (ch === '{') {
          // a piecewise as (or in) the summand opens; after the summand, a restriction {x < 1} ends it (one with a
          // ":" is a piecewise, 2{x < 1: 2, k} or d/dx {x < 1: 2, x}, part of the summand: 1.73.0)
          const before = rest.slice(0, k).trim().slice(-1);
          if (depth === 0 && bars === 0 && before && !'+-*/^=<>,(['.includes(before) && !braceHasColon(rest, k)) return k;
          depth++;
        } else if (ch === ')' || ch === ']' || ch === '}') {
          if (depth === 0) return k;
          depth--;
        } else if (depth === 0 && bars === 0 && ch === ':') return k;
        else if (ch === BAR_OPEN) bars++;
        else if (ch === BAR_CLOSE) {
          if (bars > 0) bars--;
          else if (depth === 0) return k; // it closes a bar the Σ is inside
        } else if (ch === '|') {
          const before = rest.slice(0, k).trim().slice(-1);
          if (!before || '+-*/^=<>,(['.includes(before)) bars++; // an opening bar (after a bar it closes: |n-2||)
          else if (bars > 0) bars--;
          // after a number or letter with its partner still to come it opens too: Σ k|k − 2|, Σ 2|k|, d/dx |x| (1.78.0;
          // before, Σ k|k − 2| came back from the editor as sum(k, k, 1, 3)·|k − 2|); an odd count left means it closes a
          // bar the Σ is inside: |Σ k| + 1, |Σ k| + |x|
          else if (barsAhead(k) % 2 === 0) bars++;
          else if (depth === 0) return k;
        } else if (depth === 0 && bars === 0 && k > 0 && '+-=<>,'.includes(ch)) return k;
        // [Σ n for k = L]: the `for` of a list comprehension ends the summand (1.83.0, found by fuzzing; before, the
        // text was [sum(n for k, n, 1, k)=L])
        else if (depth === 0 && bars === 0 && k > 0 && ch === ' ' && rest.startsWith(' for ', k)) return k;
      }
      return rest.length;
    }

    // A sequence of items up to `stop` ('}' or end), joined into text. A fraction gets brackets unless it stands alone
    // or sits between operators, so "½x" doesn't turn into 1/(2x).
    function seq(stop) {
      const parts = []; // { s, frac }
      while (i < toks.length) {
        const tk = peek();
        if (stop === '}' && tk.t === '}') break;
        i++;
        if (tk.t === '{') {
          const s = seq('}');
          if (peek() && peek().t === '}') i++;
          parts.push({ s: `(${s})` });
        } else if (tk.t === '}') {
          continue;
        } else if (tk.t === 'ch') {
          if (tk.v === '^' || tk.v === '_') {
            const a = arg();
            const inner = /^\(([^()]*)\)$/.test(a) ? a.slice(1, -1) : a; // x^{(2)} is x^2
            // an exponent bare only when it is one number or one letter: e^{100y} is e^(100y), not e^100·y (1.71.0)
            const bare = tk.v === '_' ? /^[A-Za-z0-9.]+$/.test(inner) : /^(\d+\.?\d*|\.\d+|[A-Za-z])$/.test(inner);
            parts.push({ s: tk.v + (bare ? inner : oneGroup(a) ? a : `(${a})`) });
          } else parts.push({ s: tk.v === '′' ? "'" : tk.v });
        } else {
          const name = tk.v;
          if (name === 'binom' || name === 'dbinom' || name === 'tbinom') {
            const a = arg();
            const b = arg();
            parts.push({ s: `nCr(${a}, ${b})` }); // \binom{5}{2}
          } else if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
            const a = arg();
            const b = arg();
            const dv = a === 'd' ? /^d([a-zA-Z])(.*)$/.exec(b) : null;
            // \frac{d^2}{dx^2}: the second derivative (1.79.0)
            const dn = /^d\^([1-9])$/.exec(a);
            const dvn = dn ? /^d([a-zA-Z])\^([1-9])$/.exec(b) : null;
            if (a === 'dy' && b === 'dx') parts.push({ s: 'dy/dx ' }); // a slope field, dy/dx = … (1.80.0)
            else if (dv) parts.push({ s: dv[2] ? `d/d${dv[1]} (${dv[2]})` : `d/d${dv[1]} ` });
            else if (dvn) parts.push({ s: `d^${dn[1]}/d${dvn[1]}^${dvn[2]} ` });
            else parts.push({ s: `${bracketed(a)}/${bracketed(b)}`, frac: true });
          } else if (name === 'sqrt') {
            let n = null;
            if (peek() && peek().t === 'ch' && peek().v === '[') {
              i++;
              n = '';
              while (peek() && !(peek().t === 'ch' && peek().v === ']')) n += peek().v ?? '', i++;
              i++;
            }
            const a = arg();
            parts.push({ s: n == null || n === '2' ? `sqrt(${a})` : n === '3' ? `cbrt(${a})` : `nthroot(${n}, ${a})` });
          } else if (name === 'left' || name === 'right') {
            const d = peek();
            i++;
            const ch = d && d.t === 'ch' ? d.v : d && d.t === 'cmd' ? (d.v === 'lbrace' ? '{' : d.v === 'rbrace' ? '}' : d.v === '{' ? '{' : d.v === '}' ? '}' : LATEX_WORDS[d.v] ?? d.v) : '';
            // \left| and \right| say which way they face: kept as BAR_OPEN / BAR_CLOSE until the end, so a Σ's summand
            // knows where it stops (1.79.0: ||Σ π|| came back as ||sum(π||, n, 1, 3), found by fuzzing)
            parts.push({ s: ch === '.' ? '' : ch === '|' ? (name === 'left' ? BAR_OPEN : BAR_CLOSE) : ch });
          } else if (name === 'operatorname' || name === 'mathrm' || name === 'text' || name === 'textrm') {
            const word = arg();
            parts.push({ s: word === 'for' ? ' for ' : word }); // [n^2 for n = L] keeps its spaces
          } else if (name === 'int') {
            let lo = '';
            let hi = '';
            for (let k = 0; k < 2; k++) {
              const n = peek();
              if (n && n.t === 'ch' && n.v === '_') {
                i++;
                lo = arg();
              } else if (n && n.t === 'ch' && n.v === '^') {
                i++;
                hi = arg();
              }
            }
            intDepth++;
            const rest = seq(stop);
            intDepth--;
            // The integrand runs up to the first "dx" (any variable) outside brackets: not the d of a d/dx in it, and "dxdx"
            // of two integrals counts (1.71.0)
            let depth = 0;
            let cut = -1;
            for (let k = 0; k < rest.length; k++) {
              const ch = rest[k];
              if (ch === '(') depth++;
              else if (ch === ')') depth--;
              else if (depth === 0 && differential(rest, k)) {
                cut = k;
                break;
              }
            }
            if (cut < 0) parts.push({ s: `int(${rest}, x, ${lo}, ${hi})` });
            else parts.push({ s: `int(${rest.slice(0, cut).trim()}, ${rest[cut + 1]}, ${lo}, ${hi})${rest.slice(cut + 2)}` });
            break;
          } else if (name === 'sum' || name === 'prod') {
            let lo = '';
            let hi = '';
            for (let k = 0; k < 2; k++) {
              const n = peek();
              if (n && n.t === 'ch' && n.v === '_') {
                i++;
                lo = arg();
              } else if (n && n.t === 'ch' && n.v === '^') {
                i++;
                hi = arg();
              }
            }
            const rest = seq(stop);
            const cut = exprEnd(rest);
            const limit = /^\s*([A-Za-z](?:_[A-Za-z0-9]+)?)\s*=\s*(.*)$/.exec(lo);
            parts.push({ s: `${name}(${rest.slice(0, cut)}, ${limit ? limit[1] : 'n'}, ${limit ? limit[2] : lo}, ${hi})${rest.slice(cut)}` });
            break;
          } else if (name === 'lim' && peek() && peek().t === 'ch' && peek().v === '_') {
            // pasted \lim_{x\to 0^+} f: the expression runs up to the first + - = < > or , outside brackets, like a sum's
            i++;
            const under = arg();
            const rest = seq(stop);
            const cut = exprEnd(rest);
            const m = /^\s*([A-Za-z](?:_[A-Za-z0-9]+)?)\s*(?:\\to|\\rightarrow|->|→)\s*(.*?)\s*$/.exec(under);
            const side = m && /^(.*?)\^\(?([+-])\)?$/.exec(m[2]);
            const at = side ? `${side[1]}, ${side[2]}1` : m ? m[2] : '';
            parts.push({ s: m ? `lim(${rest.slice(0, cut)}, ${m[1]}, ${at})${rest.slice(cut)}` : `lim_(${under})${rest}` });
            break;
          } else if (LATEX_FUNCS.has(name)) {
            // a\sin x is a·sin x: kept apart, or "a" + "sin" would read as asin (arcsin)
            const prev = parts.length ? parts[parts.length - 1].s : '';
            parts.push({ s: /(?:[A-Za-z]|_[A-Za-z0-9]+)$/.test(prev) ? ` ${name}` : name });
          }
          else if (name in LATEX_WORDS) parts.push({ s: LATEX_WORDS[name] });
          else if (/^[A-Za-z]+$/.test(name)) parts.push({ s: name.length > 1 && !LATEX_FUNCS.has(name) ? `\\${name}` : name });
          else parts.push({ s: '' });
        }
      }
      return parts
        .map((p, k) => {
          if (!p.frac || parts.length === 1) return p.s;
          const before = (parts[k - 1] || { s: '' }).s.trim().slice(-1);
          const after = (parts[k + 1] || { s: '' }).s.trim().slice(0, 1);
          const open = !before || '+-=(,*/'.includes(before);
          const close = !after || '+-=),*/<>'.includes(after);
          return open && close && !(parts[k + 1] && parts[k + 1].s.startsWith('^')) ? p.s : `(${p.s})`;
        })
        .join('');
    }

    const out = seq(null).replace(BAR_MARKS, '|').replace(/\s+/g, ' ').trim();
    return rewriteLogBase(logSubscripts(out));
  }
  // log_7b(…) → log(…, 7b), whatever is inside the brackets (1.79.0: a regex took one level of brackets only, so
  // log_{7b}(round(x, inv(e))) stayed log_7b(…), which isn't a base; found by fuzzing)
  function logSubscripts(src) {
    const re = /\blog_([\w.]+)\(/g; // [\w.]: a decimal base, log_{0.5x} (1.82.0, found by fuzzing)
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(src))) {
      let depth = 0;
      let end = -1;
      for (let k = m.index + m[0].length - 1; k < src.length; k++) {
        if (src[k] === '(') depth++;
        else if (src[k] === ')' && --depth === 0) {
          end = k;
          break;
        }
      }
      if (end < 0) break;
      out += `${src.slice(last, m.index)}log(${logSubscripts(src.slice(m.index + m[0].length, end))}, ${m[1]})`;
      last = end + 1;
      re.lastIndex = end + 1;
    }
    return out + src.slice(last);
  }

  const LATEX_GREEK = { pi: '\\pi', tau: '\\tau', phi: '\\phi', inf: '\\infty', theta: '\\theta' };
  const LATEX_NAMES = { asin: 'arcsin', acos: 'arccos', atan: 'arctan' };

  function latexVar(name) {
    if (name === 'deg') return '°'; // 30° is 30 times the constant deg
    if (name === YP) return "y'"; // y′ in y″ = … (1.85.0)
    if (LATEX_GREEK[name]) return LATEX_GREEK[name];
    if (name.startsWith('el_')) return name.slice(3);
    if (FORMULAS.has(name)) return FORMULAS.get(name).formula;
    const m = /^([a-zA-Z]+)_([a-zA-Z0-9]+)$/.exec(name);
    return m ? `${m[1]}_{${m[2]}}` : name;
  }

  // Σ, Π, ∫, d/dx (and their negatives): written as an operator whose body runs on to the right (1.71.0)
  const bigOperator = (n) => ['int', 'sum', 'deriv'].includes(n.t) || (n.t === 'neg' && bigOperator(n.a));
  const expCall = (n) => n.t === 'call' && n.n === 'exp' && n.args.length === 1; // written e^{…} in LaTeX

  function toLatexNode(n) {
    const L = toLatexNode;
    const wrap = (c, min) => (prec(c) < min ? `\\left(${L(c)}\\right)` : L(c));
    switch (n.t) {
      case 'num': {
        if (n.v < 0) return `-${L({ t: 'num', v: -n.v })}`;
        const s = String(parseFloat(n.v.toPrecision(12)));
        const e = /^([\d.]+)e([+-]?\d+)$/.exec(s);
        return e ? `${e[1]}\\cdot10^{${Number(e[2])}}` : s;
      }
      case 'var': return latexVar(n.n);
      case 'neg': return `-${wrap(n.a, 3)}`;
      // exp(a)! is written e^{a}, so it gets brackets: e^{a}! reads as e^(a!) (1.83.0, found by fuzzing)
      case 'fact': return `${expCall(n.a) ? `\\left(${L(n.a)}\\right)` : wrap(n.a, 5)}!`;
      case 'tuple': return `\\left(${n.items.map(L).join(',')}\\right)`;
      case 'list': return `\\left[${n.items.map(L).join(',')}\\right]`;
      case 'range': return `\\left[${L(n.a)}${n.c ? `,${L(n.c)}` : ''}...${L(n.b)}\\right]`;
      case 'comp': return `\\left[${L(n.body)}\\operatorname{for}${latexVar(n.v)}=${L(n.a)}\\right]`;
      case 'filter': return `${L(n.a)}${{ '<=': '\\le ', '>=': '\\ge ', '!=': '\\ne ' }[n.op] || n.op}${L(n.b)}`;
      case 'pw': {
        const op = (o) => ({ '<=': '\\le ', '>=': '\\ge ', '!=': '\\ne ' }[o] || o);
        const { arms, other } = pieces(n);
        const parts = arms.map(({ terms, ops, value }) => `${terms.map((t, i) => (i ? op(ops[i - 1]) : '') + L(t)).join('')}${value.implied ? '' : `:${L(value)}`}`);
        if (other) parts.push(L(other));
        return `\\left\\{${parts.join(',')}\\right\\}`;
      }
      case 'index': return `${wrap(n.a, 5)}\\left[${L(n.b)}\\right]`;
      case 'bin': {
        const { a, b } = n;
        if (n.op === '+') return `${L(a)}+${L(b)}`;
        if (n.op === '-') return `${L(a)}-${wrap(b, 2)}`;
        if (n.op === '/') return `\\frac{${L(a)}}{${L(b)}}`;
        if (powerOfFunction(n)) {
          const word = LATEX_NAMES[a.n] || a.n;
          return `${LATEX_FUNCS.has(word) ? `\\${word}` : `\\operatorname{${word}}`}^{${L(b)}}\\left(${L(a.args[0])}\\right)`;
        }
        // exp(10)^e is e^{10} to the e: without brackets e^{10}^{e} reads as e^(10^e) (1.72.0, found by fuzzing)
        if (n.op === '^') return `${expCall(a) ? `\\left(${L(a)}\\right)` : wrap(a, 4)}^{${L(b)}}`;
        // Σ, ∫ and d/dx take everything after them that is multiplied (Σ n·a is Σ (n·a)), so one on the left of a product
        // gets brackets: sum(n, n, 1, 3)·a came back as sum(n·a, n, 1, 3) (1.71.0)
        const left = bigOperator(a) ? `\\left(${L(a)}\\right)` : wrap(a, 2);
        const right = prec(b) < 3 || (b.t === 'num' && !n.imp) ? `\\left(${L(b)}\\right)` : L(b);
        const tight = n.imp && !(b.t === 'num') && !(a.t === 'num' && b.t === 'num');
        // \pi then x must be "\pi x": "\pix" is an unknown command and the editor shows nothing (2 pi r, sin(2 pi x) before 1.38.0)
        const gap = tight && /\\[a-zA-Z]+$/.test(left) && /^[a-zA-Z]/.test(right) ? ' ' : '';
        return `${left}${tight ? gap : '\\cdot '}${right}`;
      }
      case 'call': {
        if (n.n === 'sqrt' && n.args.length === 1) return `\\sqrt{${L(n.args[0])}}`;
        if (n.n === 'cbrt' && n.args.length === 1) return `\\sqrt[3]{${L(n.args[0])}}`;
        if (n.n === 'nthroot' && n.args.length === 2) return `\\sqrt[${L(n.args[0])}]{${L(n.args[1])}}`;
        if (n.n === 'abs' && n.args.length === 1) return `\\left|${L(n.args[0])}\\right|`;
        if (n.n === 'exp' && n.args.length === 1) return `e^{${L(n.args[0])}}`;
        if (n.n === 'log' && n.args.length === 2) {
          return `\\log_{${L(n.args[1])}}\\left(${L(n.args[0])}\\right)`; // log_2(8)
        }
        const args = `\\left(${n.args.map(L).join(',')}\\right)`;
        if (n.n.startsWith('el_')) return `\\operatorname{${n.n.slice(3)}}${args}`;
        if (BUILTINS[n.n]) {
          const word = LATEX_NAMES[n.n] || n.n;
          return LATEX_FUNCS.has(word) ? `\\${word}${args}` : `\\operatorname{${word}}${args}`;
        }
        return `${latexVar(n.n)}${args}`;
      }
      case 'prime': return `${latexVar(n.n)}${"'".repeat(n.order)}\\left(${n.args.map(L).join(',')}\\right)`;
      case 'deriv': {
        // d^2/dx^2 typed as such comes back the same (1.79.0); d/dx d/dx stays two
        const k = derivOrder(n);
        if (k > 1) return `\\frac{d^{${k}}}{d${n.v}^{${k}}}${wrap(derivInner(n, k), 3)}`;
        return `\\frac{d}{d${n.v}}${wrap(n.body, 3)}`;
      }
      case 'int': {
        // a space after a command (\pi dx): \pidx is one unknown command; a Σ or ∫ inside in brackets, or it takes the dx
        // (1.71.0)
        const body = bigOperator(n.body) ? `\\left(${L(n.body)}\\right)` : L(n.body);
        return `\\int_{${L(n.lo)}}^{${L(n.hi)}}${body}${/\\[A-Za-z]+$/.test(body) ? ' ' : ''}d${n.v}`;
      }
      case 'sum': return `\\${n.op === '*' ? 'prod' : 'sum'}_{${latexVar(n.v)}=${L(n.lo)}}^{${L(n.hi)}}${wrap(n.body, 2)}`;
      case 'taylor': return `\\operatorname{taylor}\\left(${L(n.body)},${latexVar(n.v)},${L(n.lo)},${L(n.hi)}\\right)`;
      case 'rsum': return `\\operatorname{${n.kind}sum}\\left(${L(n.body)},${n.named ? `${latexVar(n.v)},` : ''}${L(n.lo)},${L(n.hi)},${L(n.c)}\\right)`;
      case 'lim': return `\\lim\\left(${L(n.body)},${latexVar(n.v)},${L(n.lo)}${n.hi ? `,${L(n.hi)}` : ''}\\right)`;
    }
    return '';
  }

  // A row's text as LaTeX for the editor. Text that can't be read yet (half typed, odd syntax) goes in as it is.
  // "(…)" with the first bracket closed by the last: (y), (f(x)), but not (a)(b) or (a) + (b)
  function wholeBracket(text) {
    const t = text.trim();
    if (t[0] !== '(' || t[t.length - 1] !== ')') return false;
    let depth = 0;
    for (let k = 0; k < t.length; k++) {
      if ('([{'.includes(t[k])) depth++;
      else if (')]}'.includes(t[k]) && --depth === 0) return k === t.length - 1;
    }
    return false;
  }

  function toLatex(text, allTexts = [text]) {
    const src = rewriteLogBase(String(text || '').trim());
    if (!src) return '';
    const known = new Set([...RESERVED, 'x', 'y']);
    for (const t of allTexts) {
      const m = LHS_RE.exec(t || '');
      if (m) known.add(m[1]);
    }
    try {
      const rs = splitRestriction(src);
      if (rs) {
        const op = (o) => ({ '<=': '\\le ', '>=': '\\ge ', '!=': '\\ne ' }[o] || o);
        const side = (t) => toLatexNode(parseTokens(tokenize(rewrite(t), known)));
        const conds = rs.conds.map(({ terms, ops }) => terms.map((t, i) => side(t) + (ops[i] ? op(ops[i]) : '')).join('')).join(',');
        return `${toLatex(rs.main, allTexts)}\\left\\{${conds}\\right\\}`;
      }
      if (/^solve\s*\(/.test(src)) return `\\operatorname{solve}\\left(${systemParts(src).map((part) => toLatex(part, allTexts)).join(',')}\\right)`;
      const tilde = splitTilde(src);
      if (tilde) {
        const side = (t) => toLatexNode(parseTokens(tokenize(rewrite(t), known)));
        return `${side(tilde.lhs)}\\sim ${side(tilde.rhs)}`;
      }
      // y″ = … and y′(a) = c (1.85.0); y′ inside is YP, written y'
      const fm2 = FIELD2_RE.exec(src);
      if (fm2) {
        const rhs = toLatexNode(parseTokens(tokenize(rewrite(primeSide(src.slice(fm2[0].length))), new Set([...known, YP]))));
        return `${/^\s*y/.test(fm2[0]) ? "y''" : '\\frac{d^{2}y}{dx^{2}}'}=${rhs}`;
      }
      const iv1 = ivp1Row(src, known);
      if (iv1) return `y'\\left(${toLatexNode(iv1.at)}\\right)=${toLatexNode(iv1.value)}`;
      // dy/dx = … (1.80.0): it came back as \frac{dy}{d}x
      const fm = FIELD_RE.exec(src);
      if (fm) return `${/^\s*y/.test(fm[0]) ? "y'" : '\\frac{dy}{dx}'}=${toLatexNode(parseTokens(tokenize(rewrite(src.slice(fm[0].length)), known)))}`;
      const m = LHS_RE.exec(src);
      // sin(x) = cos(y), sqrt(x) = y: an equation, as parseRow reads it, not a definition of sin (1.69.0; the editor showed
      // s·q·r·t(x) = y)
      if (m && !(m[2] && RESERVED.has(m[1]))) {
        const params = m[2] ? m[2].split(',').map((p) => p.trim()) : null;
        const inner = new Set(known);
        if (params) params.forEach((p) => inner.add(p));
        const rhs = parseTokens(tokenize(rewrite(src.slice(m[0].length)), inner));
        const lhs = params ? `${latexVar(m[1])}\\left(${params.join(',')}\\right)` : latexVar(m[1]);
        return `${lhs}=${toLatexNode(rhs)}`;
      }
      const rel = splitRelation(src);
      if (rel) {
        const side = (t) => toLatexNode(parseTokens(tokenize(rewrite(t), known)));
        // a left side wholly in brackets keeps them: (y) = 3x is an equation and (a) = x is not a definition of a; without
        // the brackets they came back as a graph and a definition (1.72.0, found by fuzzing)
        const lhs = wholeBracket(rel.lhs) ? `\\left(${side(rel.lhs)}\\right)` : side(rel.lhs);
        return `${lhs}${{ '=': '=', '<': '<', '>': '>', '<=': '\\le ', '>=': '\\ge ' }[rel.op]}${side(rel.rhs)}`;
      }
      return toLatexNode(parseTokens(tokenize(rewrite(src), known)));
    } catch (_) {
      return src.replace(/\*/g, '\\cdot ').replace(/~/g, '\\sim ');
    }
  }

  // The syntax reference in the calculator's ? panel: [section, [[text, what it is], ...]]. Each text stands alone (clicking one adds it
  // as a row) and tests/mathlib.test.js checks that none of them is an error.
  const EXAMPLES = [
    ['Numbers', [['2^10', 'powers'], ['sqrt(2)', 'roots'], ['nthroot(3, 27)', 'n-th root'], ['5!', 'factorial'], ['7 mod 3', 'remainder'], ['5 choose 2', 'combinations'], ['log2(8)', 'log base 2'], ['30°', 'degrees'], ['15% of 80', 'percent'], ['gcd(12, 18)', 'gcd, lcm, floor, trunc, abs, max…']]],
    ['Graphs', [['y = x^2', 'a function'], ['f(x) = x^2 - 4', 'name it, then use f(3)'], ['y = x^2 {0<x<2}', 'restrict where it shows'], ['y = {x < 0: -x, x^2}', 'piecewise: the first part whose condition holds'], ['a = 2', 'a slider (▶ plays it), then use a in other rows'], ['sin^2(x)', 'powers on functions']]],
    ['Curves and regions', [['x^2 + y^2 = 9', 'equation'], ['x^2 - 3x = 4', 'in x alone: lists the solutions, x = −1 and x = 4 (with < or ≤: where it holds)'], ['x^2 + 2x + 5 = 0', 'a polynomial also lists its complex solutions: x = −1 ± 2i'], ['solve(2x + y = 5, x - y = 1)', 'a system: x = 2, y = 1 (up to 6 equations; curves too)'], ['y > x', 'inequality (shaded)'], ['(2cos(t), 3sin(t))', 'parametric'], ['r = 1 + cos(theta)', 'polar']]],
    ['Calculus', [['d/dx x^3', 'derivative'], ['d^2/dx^2 x^3', 'second derivative'], ['int(x^2, x, 0, 1)', 'integral'], ['leftsum(x^2, 0, 2, 4)', 'Riemann sum, its rectangles drawn (also rightsum, midsum, trapsum, uppersum, lowersum)'], ['sum(n, n, 1, 10)', 'sum (prod for products)'], ['sum(1/n^2, n, 1, inf)', 'a sum to ∞, with its exact value'], ['lim(sin(x)/x, x, 0)', 'limit; add 1 or −1 for one side, inf for ∞'], ['taylor(sin(x), x, 0, 5)', 'Taylor polynomial: drawn and written out'], ['dy/dx = x - y', 'slope field; y(0) = 1 under it draws the solution through (0, 1)'], ["y'' = -y", 'second-order equation; y(0) = 1 and y′(0) = 0 under it draw its solution, cos x']]],
    ['Complex numbers', [['(1 + 2i)(3 - i)', 'i is √−1: + − × ÷ and powers'], ['e^(i pi)', 'Euler: −1'], ['|3 + 4i|', 'modulus'], ['2 cis(pi/3)', 'polar form, 2(cos π/3 + i sin π/3); a complex result lists its r and θ'], ['arg(1 + i)', 'angle (real, imag and conj give the parts)'], ['sqrt(i)', 'principal roots and logs'], ['|x + i y| = 2', 'z = x + iy on the plane: a circle'], ['[e^(2 pi i k/5) for k = [1...5]]', 'the fifth roots of unity: a complex result is drawn as a dot at (real, imag)']]],
    ['Lists and statistics', [['[1, 2, 3, 4]', 'a list'], ['[1...10]', 'a range'], ['[n^2 for n = [1...5]]', 'comprehension (seq(n^2, n, 1, 5) too)'], ['[1...10][[1...10] > 7]', 'filter'], ['mean([2, 4, 9, 1])', 'mean, median, mode, stdev, variance, iqr, mad, total…'], ['stats([3, 1, 4, 1, 5, 9, 2, 6])', 'min, Q₁, median, Q₃, max; under it n, x̄, s, σ, Σx, Σx² (1-Var Stats)'], ['unique([3, 1, 3, 2, 1])', 'each value once, in order (also sort, reverse, count)'], ['([1, 2, 3], [1, 4, 9])', 'points on the graph'], ['slope([1, 2, 3], [2, 4, 7])', 'best-fit slope (also intercept, corr)'], ['spearman([1, 2, 3, 4], [1, 3, 2, 4])', 'rank correlation (also cov, covp for the covariance)'], ['quartile([3, 1, 4, 1, 5, 9, 2, 6], 1)', 'Q₁ (0 to 4; also quantile(L, 0.9))'], ['histogram([62, 71, 74, 78, 81, 83, 85, 88, 90, 94], 10)', 'bars of width 10'], ['boxplot([62, 71, 74, 78, 81, 83, 85, 88, 90, 120])', 'box and whiskers; 120 is an outlier'], ['randint(1, 6, 20)', '20 dice; 🎲 rolls again (also random(), random(n))']]],
    ['Probability', [['normalcdf(-1, 1)', 'area under the bell curve between −1 and 1'], ['normalcdf(60, 80, 70, 10)', 'with mean 70 and σ 10 (also normalpdf)'], ['invNorm(0.975)', 'the z with 97.5% below it'], ['binompdf(10, 0.5, 3)', 'exactly 3 heads in 10 tosses (binomcdf: at most 3)'], ['poissoncdf(4, 2)', 'Poisson, mean 4, at most 2 (also poissonpdf, geometpdf, geometcdf)'], ['tcdf(-2.1, 2.1, 9)', 't with 9 degrees of freedom (also tpdf, invT)'], ['y = normalpdf(x)', 'draw the bell curve'], ['y <= normalpdf(x) {y >= 0, -1 <= x <= 1}', 'shade the area normalcdf(-1, 1) gives'], ['chisqcdf(0, 3.84, 1)', 'χ² (also chisqpdf); Fcdf(0, 4.1, 2, 10) and Fpdf for F'], ['invChisq(0.95, 1)', 'the χ² with 5% above it (also invF, invBinom, invPoisson)']]],
    ['Whole numbers and vectors', [['factor(360)', 'prime factors: 360 = 2³ · 3² · 5'], ['divisors(36)', 'every divisor'], ['isprime(97)', '1 if prime, 0 if not; total(isprime([1...100])) counts them'], ['primes(1, 50)', 'the primes from 1 to 50'], ['dot([1, 2, 3], [4, 5, 6])', 'dot product of two vectors (lists)'], ['cross([1, 0, 0], [0, 1, 0])', 'cross product'], ['norm([3, 4])', 'length of a vector; unit(v) has length 1'], ['angle([1, 0], [1, 1])', 'angle between two vectors'], ['proj([3, 4], [1, 0])', 'projection of the first vector onto the second']]],
    ['Matrices', [['[[1, 2], [3, 4]]', 'a matrix: each row in brackets'], ['[[1, 2], [3, 4]] * [[0, 1], [1, 0]]', 'product (* between them; also + −, a number times a matrix)'], ['det([[2, -3, 1], [2, 0, -1], [1, 4, 5]])', 'determinant (also trace, dim, transpose)'], ['[[4, 7], [2, 6]]^(-1)', 'inverse (also inv(A)); A^n for powers'], ['rref([[2, 1, 5], [1, -1, 1]])', 'solve 2x + y = 5, x − y = 1: the last column is x, y'], ['inv([[2, 1], [1, -1]]) * [5, 1]', 'the same as A⁻¹b; a list is a column'], ['identity(3)', 'the 3×3 identity'], ['rank([[1, 2, 3], [4, 5, 6], [7, 8, 9]])', 'rank: 2; nullspace(A) gives a basis of A·v = 0 as columns'], ['eig([[2, 1], [1, 2]])', 'eigenvalues: 1 and 3 (complex ones too, drawn as dots)'], ['eigvec([[2, 1], [1, 2]])', 'eigenvectors as columns, in eig’s order: (1, −1) and (1, 1); diag(L) makes a diagonal matrix'], ['chisqtest([[20, 30], [30, 20]])', 'χ² test of independence on a table of counts']]],
    ['Tests and intervals', [['ttest([5.1, 4.9, 5.6, 5.8, 6.0, 5.4], 5)', 't-test of μ = 5: t, df and p for ≠, < and >; the value is p for ≠ (−1 or 1 as a last argument picks < or >)'], ['ttest(5.6, 0.8, 10, 5)', 'the same from x̄, s and n'], ['ttest([1, 2, 3, 4], [2, 4, 6, 8, 10])', 'two samples (Welch)'], ['tinterval([5.1, 4.9, 5.6, 5.8, 6.0, 5.4], 95)', '95% confidence interval for μ (also from x̄, s, n; zinterval with σ)'], ['proptest(60, 100, 0.5)', 'one proportion; proptest(x₁, n₁, x₂, n₂) for two (also ztest for a mean with σ)'], ['propinterval(42, 100)', 'confidence interval for a proportion'], ['chisqgof([30, 14, 34], [26, 26, 26])', 'χ² goodness of fit (expected counts, or proportions adding up to 1)'], ['linregttest([1, 2, 3, 4, 5], [2, 4.1, 5.9, 8.2, 9.9])', 't-test of the slope β = 0 for y = a + bx: t, df, p, a, b, s, r², r (LinRegTTest)'], ['linregtint([1, 2, 3, 4, 5], [2, 4.1, 5.9, 8.2, 9.9], 95)', '95% confidence interval for the slope (LinRegTInt)'], ['anova([1, 2, 3], [2, 3, 4], [5, 6, 7])', 'one-way ANOVA of 2 to 20 groups: F, p, and the between and within SS, df, MS'], ['ftest([1, 2, 3, 4, 9], [2, 3, 4, 5, 6])', 'F-test of two variances (also from s₁, n₁, s₂, n₂)']]],
    ['Fitting a table (adds sample data)', [['y_1 ~ m x_1 + b', 'line of best fit: finds m, b and r²'], ['y_1 ~ m x_1 + b {x_1 <= 4}', 'fit only part of the data'], ['y_1 ~ a x_1^2 + b x_1 + c', 'quadratic fit'], ['y_1 ~ a e^(k x_1)', 'any model: finds a and k']]],
  ];

  // The residuals of a regression row as an expression: "y_1 ~ m x_1 + b" → "y_1 - (m x_1 + b)" (data − model, one per data
  // point). null for a row that isn't data ~ model.
  function residualText(src) {
    let t;
    try {
      t = splitTilde(String(src));
    } catch (_) {
      return null;
    }
    if (!t) return null;
    const side = (s) => (/^\s*[A-Za-z]\w*\s*$|^\s*\d+(\.\d+)?\s*$/.test(s) ? s.trim() : `(${s.trim()})`);
    return `${side(t.lhs)} - ${side(t.rhs)}`;
  }

  root.InkMath = { evaluate, tableText, readTableHeader, format, quick, typeset, toMathML, toLatex, fromLatex, integrate, residualText, MathError, EXAMPLES, isMatrix, isComplex, exactForm, exactItems, solveOne, solveRelation, polyRoots, solveSystem };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.InkMath;
})();
