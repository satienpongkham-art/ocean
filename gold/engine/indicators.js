// Quant tools. Every series function returns an array aligned to its input, NaN until warm.
function nanArray(n) { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = NaN; return a; }

export function sma(xs, n) {
  const out = nanArray(xs.length);
  let sum = 0;
  for (let i = 0; i < xs.length; i++) {
    sum += xs[i];
    if (i >= n) sum -= xs[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

export function ema(xs, n) {
  const out = nanArray(xs.length);
  if (xs.length < n) return out;
  let seed = 0;
  for (let i = 0; i < n; i++) seed += xs[i];
  out[n - 1] = seed / n;
  const k = 2 / (n + 1);
  for (let i = n; i < xs.length; i++) out[i] = xs[i] * k + out[i - 1] * (1 - k);
  return out;
}

// Wilder smoothing of a series that starts at index `from` (first value = mean of n values).
function wilder(xs, n, from) {
  const out = nanArray(xs.length);
  if (xs.length < from + n) return out;
  let s = 0;
  for (let i = from; i < from + n; i++) s += xs[i];
  let prev = s / n;
  out[from + n - 1] = prev;
  for (let i = from + n; i < xs.length; i++) { prev = (prev * (n - 1) + xs[i]) / n; out[i] = prev; }
  return out;
}

export function rsi(closes, n) {
  n = n || 14;
  const len = closes.length, out = nanArray(len);
  if (len <= n) return out;
  const gains = [0], losses = [0];
  for (let i = 1; i < len; i++) {
    const d = closes[i] - closes[i - 1];
    gains.push(d > 0 ? d : 0); losses.push(d < 0 ? -d : 0);
  }
  const g = wilder(gains, n, 1), l = wilder(losses, n, 1);
  for (let i = n; i < len; i++) {
    if (l[i] === 0) out[i] = g[i] === 0 ? 50 : 100;
    else out[i] = 100 - 100 / (1 + g[i] / l[i]);
  }
  return out;
}

function trueRanges(c) {
  const tr = [];
  for (let i = 0; i < c.length; i++) {
    if (i === 0) { tr.push(c[i].h - c[i].l); continue; }
    const pc = c[i - 1].c;
    tr.push(Math.max(c[i].h - c[i].l, Math.abs(c[i].h - pc), Math.abs(c[i].l - pc)));
  }
  return tr;
}

export function atr(candles, n) {
  n = n || 14;
  return wilder(trueRanges(candles), n, 1);
}

export function adx(candles, n) {
  n = n || 14;
  const len = candles.length, out = nanArray(len);
  if (len < 2 * n + 1) return out;
  const plus = [0], minus = [0];
  for (let i = 1; i < len; i++) {
    const up = candles[i].h - candles[i - 1].h, dn = candles[i - 1].l - candles[i].l;
    plus.push(up > dn && up > 0 ? up : 0);
    minus.push(dn > up && dn > 0 ? dn : 0);
  }
  const tr = wilder(trueRanges(candles), n, 1), p = wilder(plus, n, 1), m = wilder(minus, n, 1);
  const dx = nanArray(len);
  for (let i = n; i < len; i++) {
    const pdi = tr[i] ? 100 * p[i] / tr[i] : 0, mdi = tr[i] ? 100 * m[i] / tr[i] : 0;
    dx[i] = pdi + mdi === 0 ? 0 : 100 * Math.abs(pdi - mdi) / (pdi + mdi);
  }
  const a = wilder(dx, n, n);
  for (let i = 0; i < len; i++) out[i] = a[i];
  return out;
}

export function bollinger(closes, n, k) {
  n = n || 20; k = k === undefined ? 2 : k;
  const mid = sma(closes, n), upper = nanArray(closes.length), lower = nanArray(closes.length);
  for (let i = n - 1; i < closes.length; i++) {
    let v = 0;
    for (let j = i - n + 1; j <= i; j++) v += (closes[j] - mid[i]) * (closes[j] - mid[i]);
    const sd = Math.sqrt(v / n);
    upper[i] = mid[i] + k * sd; lower[i] = mid[i] - k * sd;
  }
  return { mid: mid, upper: upper, lower: lower };
}

export function swings(candles, left, right) {
  left = left === undefined ? 2 : left; right = right === undefined ? 2 : right;
  const highs = [], lows = [];
  for (let i = left; i < candles.length - right; i++) {
    let isH = true, isL = true;
    for (let j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      if (candles[j].h >= candles[i].h) isH = false;
      if (candles[j].l <= candles[i].l) isL = false;
    }
    if (isH) highs.push({ i: i, price: candles[i].h });
    if (isL) lows.push({ i: i, price: candles[i].l });
  }
  return { highs: highs, lows: lows };
}

export function levels(candles, tolerance) {
  const s = swings(candles, 2, 2);
  const prices = s.highs.concat(s.lows).map(function (x) { return x.price; }).sort(function (a, b) { return a - b; });
  const out = [];
  let group = [];
  for (const p of prices) {
    if (group.length && p - group[group.length - 1] > tolerance) { out.push(mean(group)); group = []; }
    group.push(p);
  }
  if (group.length) out.push(mean(group));
  return out;
}

function mean(xs) { let s = 0; for (const x of xs) s += x; return s / xs.length; }

export function percentileRank(xs, x) {
  let n = 0, le = 0;
  for (const v of xs) { if (!isFinite(v)) continue; n++; if (v <= x) le++; }
  return n ? le / n : 0;
}
