// c-4 Performance metrics on R-multiples, IC (Pearson), and per-setup health.
export function metrics(rs) {
  const n = rs.length;
  if (!n) return { n: 0, winRate: 0, expectancy: 0, sumR: 0, sharpe: 0, maxDrawdownR: 0, profitFactor: 0 };
  let sum = 0, wins = 0, gw = 0, gl = 0, cum = 0, peak = 0, mdd = 0;
  for (const r of rs) {
    sum += r;
    if (r > 0) { wins++; gw += r; } else if (r < 0) gl += -r;
    cum += r; if (cum > peak) peak = cum; if (peak - cum > mdd) mdd = peak - cum;
  }
  const mean = sum / n;
  let v = 0; for (const r of rs) v += (r - mean) * (r - mean);
  const sd = n > 1 ? Math.sqrt(v / (n - 1)) : 0;
  return {
    n: n, winRate: wins / n, expectancy: mean, sumR: Math.round(sum * 1e9) / 1e9,
    sharpe: n > 1 && sd > 0 ? mean / sd : 0, maxDrawdownR: Math.round(mdd * 1e9) / 1e9,
    profitFactor: gl === 0 ? (gw > 0 ? Infinity : 0) : gw / gl,
  };
}

export function pearson(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
  mx /= n; my /= n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const a = xs[i] - mx, b = ys[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxx === 0 || syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
}

// A pause is temporary: with `now`, records older than perf.maxAgeDays no longer count, so a paused setup
// (which produces no new signals) comes back once its losing stretch ages out.
export function setupHealth(records, cfg, now) {
  const p = cfg.perf, by = {};
  const oldest = typeof now === 'number' ? now - p.maxAgeDays * 86400000 : -Infinity;
  for (const r of records || []) if (r.at >= oldest) (by[r.setup] = by[r.setup] || []).push(r);
  const out = {};
  for (const s of Object.keys(by)) {
    const recent = by[s].slice().sort(function (a, b) { return a.at - b.at; }).slice(-p.window);
    const m = metrics(recent.map(function (x) { return x.r; }));
    out[s] = recent.length >= p.minN && m.expectancy < p.pauseExpectancyR ? 'paused' : 'active';
  }
  return out;
}
