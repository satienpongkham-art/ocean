// Factor snapshot across timeframes (Quant Tools → out.factors).
import { ema, rsi, atr, adx, bollinger, levels, percentileRank } from './indicators.js';
import { sessionOf } from './market.js';

const NEED = { m5: 30, m15: 60, h1: 210, h4: 60 };

function last(xs) { return xs[xs.length - 1]; }
function closes(c) { return c.map(function (b) { return b.c; }); }

function trendOf(candles, fast, slow) {
  const cl = closes(candles), f = last(ema(cl, fast)), s = last(ema(cl, slow)), c = last(cl);
  if (f > s && c > f) return 1;
  if (f < s && c < f) return -1;
  return 0;
}

function previousSessionRange(m5) {
  let i = m5.length - 1;
  const cur = sessionOf(m5[i].t);
  while (i >= 0 && sessionOf(m5[i].t) === cur) i--;
  while (i >= 0 && sessionOf(m5[i].t) === 'off') i--;
  if (i < 0) return { high: NaN, low: NaN };
  const prev = sessionOf(m5[i].t);
  let hi = -Infinity, lo = Infinity;
  while (i >= 0 && sessionOf(m5[i].t) === prev) { hi = Math.max(hi, m5[i].h); lo = Math.min(lo, m5[i].l); i--; }
  return { high: hi, low: lo };
}

export function computeFactors(bars, cfg) {
  if (!bars) return null;
  for (const k of Object.keys(NEED)) if (!bars[k] || bars[k].length < NEED[k]) return null;
  const m5 = bars.m5, m15 = bars.m15, h1 = bars.h1, h4 = bars.h4;
  const price = last(m5).c;
  const atr15 = last(atr(m15, 14));
  const atr1hSeries = atr(h1, 14);
  const atr1h = last(atr1hSeries);
  const recentAtr = atr1hSeries.slice(-100);
  const bb = bollinger(closes(m15), 20, 2);
  const prior = m15.slice(-21, -1);
  const lv = levels(h1.slice(-300), 0.5 * atr1h);
  let below = null, above = null;
  for (const l of lv) {
    if (l < price) below = l;
    else if (l > price && above === null) above = l;
  }
  const sess = previousSessionRange(m5);
  return {
    t: last(m5).t + 300000,
    price: price,
    atr5: last(atr(m5, 14)),
    atr15: atr15,
    atr1h: atr1h,
    atr4h: last(atr(h4, 14)),
    atrPct1h: percentileRank(recentAtr, atr1h),
    ema20_15: last(ema(closes(m15), 20)),
    ema50_15: last(ema(closes(m15), 50)),
    rsi5: last(rsi(closes(m5), 14)),
    rsi15: last(rsi(closes(m15), 14)),
    adx4h: last(adx(h4, 14)),
    trend4h: trendOf(h4, 20, 50),
    trend1h: trendOf(h1, 50, 200),
    levels: lv,
    nearestBelow: below === null ? null : { price: below, distAtr15: (price - below) / atr15 },
    nearestAbove: above === null ? null : { price: above, distAtr15: (above - price) / atr15 },
    session: sessionOf(last(m5).t),
    bbUpper15: last(bb.upper), bbLower15: last(bb.lower), bbMid15: last(bb.mid),
    high20_15: Math.max.apply(null, prior.map(function (b) { return b.h; })),
    low20_15: Math.min.apply(null, prior.map(function (b) { return b.l; })),
    sessionHigh: sess.high, sessionLow: sess.low,
  };
}
