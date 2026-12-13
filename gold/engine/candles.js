// Candle utilities. Candle = { t (bar open, ms UTC), o, h, l, c }.
const MIN = 60000;
// 4H buckets start at 22:00 UTC (= broker daily open) so no bar spans the daily break or the weekend.
const ALIGN = { 5: 0, 15: 0, 60: 0, 240: 2 * 60 * MIN };

function finite(b) { return b && isFinite(b.t) && isFinite(b.o) && isFinite(b.h) && isFinite(b.l) && isFinite(b.c); }

export function normalize(candles) {
  const ok = (candles || []).filter(finite).map((b, i) => ({ b: b, i: i }));
  ok.sort(function (x, y) { return x.b.t - y.b.t || x.i - y.i; });
  const out = [];
  for (const { b } of ok) {
    const c = { t: b.t, o: b.o, h: b.h, l: b.l, c: b.c };
    if (out.length && out[out.length - 1].t === c.t) out[out.length - 1] = c; else out.push(c);
  }
  return out;
}

export function resample(m5, minutes) {
  const size = minutes * MIN, off = ALIGN[minutes] || 0;
  const out = [];
  let cur = null, key = null;
  for (const b of m5) {
    const k = Math.floor((b.t - off) / size) * size + off;
    if (cur && k === key) {
      if (b.h > cur.h) cur.h = b.h;
      if (b.l < cur.l) cur.l = b.l;
      cur.c = b.c;
    } else {
      cur = { t: k, o: b.o, h: b.h, l: b.l, c: b.c };
      key = k;
      out.push(cur);
    }
  }
  return out;
}

export function closedOnly(candles, now, tfMin) {
  const size = tfMin * MIN;
  return candles.filter(function (b) { return b.t + size <= now; });
}

export function buildBars(m5raw, now) {
  const m5 = closedOnly(normalize(m5raw), now, 5);
  return {
    m5: m5,
    m15: closedOnly(resample(m5, 15), now, 15),
    h1: closedOnly(resample(m5, 60), now, 60),
    h4: closedOnly(resample(m5, 240), now, 240),
  };
}
