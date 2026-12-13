// Alpha: candidate setups. Prices come from engine math only (never from an LLM).
// Exact trigger thresholds are the builder's call (spec §9); invariants are tested.
export const SETUPS = ['trendPullback', 'breakout', 'rangeFade', 'sessionBreakout'];

function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
function r2(x) { return Math.round(x * 100) / 100; }

function build(setup, side, entryType, entry, riskDist, p, strength, reason) {
  const d = side === 'buy' ? 1 : -1;
  return {
    setup: setup, side: side, entryType: entryType,
    entry: r2(entry), sl: r2(entry - d * riskDist),
    tp1: r2(entry + d * p.tp1R * riskDist), tp2: r2(entry + d * p.tp2R * riskDist),
    strength: clamp(strength, 0, 1), reason: reason,
  };
}

function trendPullback(bars, f, p) {
  const dir = f.trend1h;
  if (dir === 0 || Math.sign(f.ema20_15 - f.ema50_15) !== dir) return null;
  const recent = bars.m5.slice(-6), last = bars.m5[bars.m5.length - 1];
  const zone = 0.3 * f.atr15;
  if (dir === 1) {
    const touched = Math.min.apply(null, recent.map(function (b) { return b.l; })) <= f.ema20_15 + zone;
    if (!touched || !(last.c > last.o) || last.c < f.ema20_15 - zone) return null;
  } else {
    const touched = Math.max.apply(null, recent.map(function (b) { return b.h; })) >= f.ema20_15 - zone;
    if (!touched || !(last.c < last.o) || last.c > f.ema20_15 + zone) return null;
  }
  const strength = 0.4 + 0.3 * (f.trend4h === dir ? 1 : 0) + 0.3 * Math.min(1, f.adx4h / 40);
  return build('trendPullback', dir === 1 ? 'buy' : 'sell', 'market', last.c, p.slAtr * f.atr15, p, strength,
    dir === 1 ? 'ย่อลงมาแตะ EMA20 (15m) แล้วแท่ง 5m ปิดกลับขึ้นตามเทรนด์' : 'เด้งขึ้นแตะ EMA20 (15m) แล้วแท่ง 5m ปิดกลับลงตามเทรนด์');
}

function breakout(bars, f, p) {
  const prior = bars.m15.slice(-(p.lookback + 1), -1);
  if (prior.length < p.lookback) return null;
  const hi = Math.max.apply(null, prior.map(function (b) { return b.h; }));
  const lo = Math.min.apply(null, prior.map(function (b) { return b.l; }));
  const c = bars.m15[bars.m15.length - 1].c, near = 0.3 * f.atr15;
  const dUp = hi - c, dDn = c - lo;
  const up = dUp >= 0 && dUp <= near, dn = dDn >= 0 && dDn <= near;
  if (!up && !dn) return null;
  if (up && (!dn || dUp <= dDn)) {
    return build('breakout', 'buy', 'stop', hi + 0.1 * f.atr15, p.slAtr * f.atr15, p, 0.5 + 0.5 * (1 - dUp / near),
      'ราคาจ่อกรอบบน ' + p.lookback + ' แท่ง 15m ที่ ' + hi.toFixed(2) + ' — ตั้ง buy stop เหนือกรอบ');
  }
  return build('breakout', 'sell', 'stop', lo - 0.1 * f.atr15, p.slAtr * f.atr15, p, 0.5 + 0.5 * (1 - dDn / near),
    'ราคาจ่อกรอบล่าง ' + p.lookback + ' แท่ง 15m ที่ ' + lo.toFixed(2) + ' — ตั้ง sell stop ใต้กรอบ');
}

function rangeFade(bars, f, p) {
  const last = bars.m15[bars.m15.length - 1];
  if (last.h >= f.bbUpper15 && last.c < f.bbUpper15 && f.price < f.bbUpper15) {
    return build('rangeFade', 'sell', 'limit', f.bbUpper15, p.slAtr * f.atr15, p, 0.4 + 0.3 * clamp((f.rsi15 - 50) / 30, 0, 1),
      'แตะขอบบน Bollinger (15m) แล้วถูกตบลง — ตั้ง sell limit ที่ขอบบน');
  }
  if (last.l <= f.bbLower15 && last.c > f.bbLower15 && f.price > f.bbLower15) {
    return build('rangeFade', 'buy', 'limit', f.bbLower15, p.slAtr * f.atr15, p, 0.4 + 0.3 * clamp((50 - f.rsi15) / 30, 0, 1),
      'แตะขอบล่าง Bollinger (15m) แล้วเด้งขึ้น — ตั้ง buy limit ที่ขอบล่าง');
  }
  return null;
}

function sessionBreakout(bars, f, p) {
  const h = new Date(f.t - 300000).getUTCHours();
  const opening = (f.session === 'london' && h === 7) || (f.session === 'ny' && h === 12);
  if (!opening || !isFinite(f.sessionHigh) || !isFinite(f.sessionLow)) return null;
  const near = 0.5 * f.atr15, dUp = f.sessionHigh - f.price, dDn = f.price - f.sessionLow;
  const name = f.session === 'london' ? 'ลอนดอน' : 'นิวยอร์ก';
  if (dUp >= 0 && dUp <= near && (dDn < 0 || dUp <= dDn)) {
    return build('sessionBreakout', 'buy', 'stop', f.sessionHigh + 0.1 * f.atr15, p.slAtr * f.atr15, p, 0.6,
      'เปิดตลาด' + name + ' ราคาจ่อยอดของ session ก่อน — buy stop เหนือยอด');
  }
  if (dDn >= 0 && dDn <= near) {
    return build('sessionBreakout', 'sell', 'stop', f.sessionLow - 0.1 * f.atr15, p.slAtr * f.atr15, p, 0.6,
      'เปิดตลาด' + name + ' ราคาจ่อฐานของ session ก่อน — sell stop ใต้ฐาน');
  }
  return null;
}

const DETECT = { trendPullback: trendPullback, breakout: breakout, rangeFade: rangeFade, sessionBreakout: sessionBreakout };

export function detectCandidates(bars, f, cfg) {
  if (!bars || !f || !(f.atr15 > 0)) return [];
  const out = [];
  for (const s of SETUPS) {
    const c = DETECT[s](bars, f, cfg.setupParams[s]);
    if (c) out.push(c);
  }
  return out;
}
