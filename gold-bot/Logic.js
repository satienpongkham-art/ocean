// Logic.js - ตรรกะล้วน (pure logic) ของ GoldBot
// ใช้ร่วมกันทั้งใน Google Apps Script และ Node (โหลดผ่าน node:vm เพื่อทดสอบ)
// ห้ามเรียกบริการของ Google (UrlFetchApp, SpreadsheetApp ฯลฯ) ในไฟล์นี้
// ใช้เฉพาะฟังก์ชันระดับบนสุดและ var (ไม่มี import/export/const/let ระดับบนสุด)
// พอร์ต 1:1 จาก mt5/GoldDaySetup/Logic.mqh

var GB = {
  SYMBOL: 'XAU/USD',
  SL_POINTS: 500,
  TP_POINTS: 1000,
  TOUCH_POINTS: 100,
  EMA_TREND: 50,
  EMA_SLOPE_BARS: 3,
  EMA_PULLBACK: 20,
  SWING_LOOKBACK: 50,
  SWING_COUNT: 3,
  START_MIN: 840,
  END_MIN: 1440,
  FORCE_CLOSE_MIN: 240,
  USE_SETUP1: true,
  USE_SETUP3: true,
  SETUP3_TREND_FILTER: true,
  LOT: 0.1,
  OZ_PER_LOT: 100,
  SPREAD_PRICE: 0.30
};

var GB_PRICE_PER_POINT = 0.01;

function pointsToPrice(points) { return points * GB_PRICE_PER_POINT; }

function trendDir(close, ema, emaPrev) {
  if (close > ema && ema > emaPrev) return 1;
  if (close < ema && ema < emaPrev) return -1;
  return 0;
}

function confirmedTrend(dirH4, dirH1) {
  if (dirH4 === dirH1 && dirH4 !== 0) return dirH4;
  return 0;
}

function isBullRejection(o, h, l, c, po, pc) {
  if (!(c > o)) return false;
  if (Math.min(o, c) - l >= c - o) return true;
  return (c >= Math.max(po, pc) && o <= Math.min(po, pc));
}

function isBearRejection(o, h, l, c, po, pc) {
  if (!(c < o)) return false;
  if (h - Math.max(o, c) >= o - c) return true;
  return (c <= Math.min(po, pc) && o >= Math.max(po, pc));
}

function setup1Signal(trend, o, h, l, c, po, pc, ema20, touch) {
  if (trend === 1 && l <= ema20 + touch && c > ema20 && isBullRejection(o, h, l, c, po, pc)) return 1;
  if (trend === -1 && h >= ema20 - touch && c < ema20 && isBearRejection(o, h, l, c, po, pc)) return -1;
  return 0;
}

function setup3Signal(level, trendFilterDir, filterOn, o, h, l, c, po, pc, touch) {
  if (l <= level + touch && c > level && isBullRejection(o, h, l, c, po, pc) &&
      (!filterOn || trendFilterDir === 1)) return 1;
  if (h >= level - touch && c < level && isBearRejection(o, h, l, c, po, pc) &&
      (!filterOn || trendFilterDir === -1)) return -1;
  return 0;
}

function isSwingHigh(h0, h1, h2, h3, h4) {
  return (h2 > h0 && h2 > h1 && h2 > h3 && h2 > h4);
}

function isSwingLow(l0, l1, l2, l3, l4) {
  return (l2 < l0 && l2 < l1 && l2 < l3 && l2 < l4);
}

function inWindow(minute, startMin, endMin) {
  if (endMin <= startMin) return (minute >= startMin || minute < endMin);
  return (minute >= startMin && minute < endMin);
}

function shouldForceClose(thaiMin, closeMin, startMin) {
  return inWindow(thaiMin, closeMin, startMin);
}

function pickSignal(s1, s3) { return (s1 !== 0) ? s1 : s3; }

function computeStops(dir, entry, slPts, tpPts) {
  var slD = pointsToPrice(slPts);
  var tpD = pointsToPrice(tpPts);
  if (dir > 0) return { sl: entry - slD, tp: entry + tpD };
  return { sl: entry + slD, tp: entry - tpD };
}

// ---- เวลาไทย: "Thai-local ms" = เวลาผนังไทยที่ถือเป็น UTC (ใช้เฉพาะ getUTC*) ----

function thaiMs(utcMs) { return utcMs + 7 * 3600 * 1000; }

function minuteOfDay(tMs) {
  var d = new Date(tMs);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function dayKey(tMs) {
  var d = new Date(tMs);
  var m = d.getUTCMonth() + 1;
  var day = d.getUTCDate();
  return d.getUTCFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
}

function isWeekday(tMs) {
  var w = new Date(tMs).getUTCDay();
  return w >= 1 && w <= 5;
}

// ---- แท่งราคา, อินดิเคเตอร์, แนว และการสแกนสัญญาณ ----

var GB_BAD_BARS = 'ข้อมูลแท่งไม่ถูกต้อง';

// ว่าง/null/undefined ต้องเป็น NaN ไม่ใช่ 0
function gbNum(x) {
  if (x === null || x === undefined || String(x).trim() === '') return NaN;
  return Number(x);
}

// values จาก Twelve Data (ใหม่สุดมาก่อน) -> Bar[] เรียงเก่าไปใหม่ {t,o,h,l,c}
function parseBars(values) {
  if (!values || !values.length) throw new Error(GB_BAD_BARS);
  var out = [];
  for (var n = 0; n < values.length; n++) {
    var v = values[n];
    var m = v && typeof v.datetime === 'string'
      ? /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(v.datetime) : null;
    if (!m) throw new Error(GB_BAD_BARS);
    var b = {
      t: Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)),
      o: gbNum(v.open), h: gbNum(v.high), l: gbNum(v.low), c: gbNum(v.close)
    };
    if (isNaN(b.o) || isNaN(b.h) || isNaN(b.l) || isNaN(b.c)) throw new Error(GB_BAD_BARS);
    out.push(b);
  }
  out.sort(function (a, b) { return a.t - b.t; });
  return out;
}

// ดัชนีแท่งสุดท้ายที่ปิดแล้ว ณ atMs (t + interval <= atMs) หรือ -1
function lastClosedIndex(bars, intervalMin, atMs) {
  var lo = 0, hi = bars.length - 1, ans = -1;
  while (lo <= hi) {
    var mid = (lo + hi) >> 1;
    if (bars[mid].t + intervalMin * 60000 <= atMs) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
  }
  return ans;
}

function ema(values, period) {
  var out = [];
  for (var i = 0; i < values.length; i++) out.push(NaN);
  if (values.length < period) return out;
  var sum = 0;
  for (var j = 0; j < period; j++) sum += values[j];
  out[period - 1] = sum / period;
  var a = 2 / (period + 1);
  for (var k = period; k < values.length; k++) out[k] = a * values[k] + (1 - a) * out[k - 1];
  return out;
}

function trendAt(bars, emaArr, i, slopeBars) {
  if (i < 0 || i < slopeBars) return 0;
  var e = emaArr[i], ep = emaArr[i - slopeBars];
  if (isNaN(e) || isNaN(ep) || isNaN(bars[i].c)) return 0;
  return trendDir(bars[i].c, e, ep);
}

// แนว swing ของ H4 (fractal 2 แท่งแต่ละข้าง) ใหม่สุดก่อน; i = ดัชนีแท่งปิดล่าสุด
function swingLevels(h4, i, lookback, count) {
  var out = [], nh = 0, nl = 0;
  var lowest = Math.max(2, i - lookback + 1);
  for (var j = i - 2; j >= lowest && (nh < count || nl < count); j--) {
    if (nh < count && isSwingHigh(h4[j - 2].h, h4[j - 1].h, h4[j].h, h4[j + 1].h, h4[j + 2].h)) {
      nh++; out.push({ price: h4[j].h, kind: 'H' });
    }
    if (nl < count && isSwingLow(h4[j - 2].l, h4[j - 1].l, h4[j].l, h4[j + 1].l, h4[j + 2].l)) {
      nl++; out.push({ price: h4[j].l, kind: 'L' });
    }
  }
  return out;
}

// แท่งรายวันล่าสุดที่ t < dayStartMs (ข้ามแท่งวันเสาร์/อาทิตย์)
function prevDayHL(d1, dayStartMs) {
  for (var i = d1.length - 1; i >= 0; i--) {
    if (d1[i].t < dayStartMs && isWeekday(d1[i].t)) return { h: d1[i].h, l: d1[i].l };
  }
  return null;
}

function closesOf(bars) {
  var c = [];
  for (var i = 0; i < bars.length; i++) c.push(bars[i].c);
  return c;
}

function buildContext(data, p) {
  p = p || GB;
  return {
    m15: data.m15, h1: data.h1, h4: data.h4, d1: data.d1, p: p,
    ema20: ema(closesOf(data.m15), p.EMA_PULLBACK),
    emaH1: ema(closesOf(data.h1), p.EMA_TREND),
    emaH4: ema(closesOf(data.h4), p.EMA_TREND)
  };
}

function trendReady(emaArr, i, slopeBars) {
  return i >= 0 && i >= slopeBars && !isNaN(emaArr[i]) && !isNaN(emaArr[i - slopeBars]);
}

function marketView(ctx, atMs) {
  var p = ctx.p;
  var i1 = lastClosedIndex(ctx.h1, 60, atMs);
  var i4 = lastClosedIndex(ctx.h4, 240, atMs);
  var trendH1 = trendAt(ctx.h1, ctx.emaH1, i1, p.EMA_SLOPE_BARS);
  var trendH4 = trendAt(ctx.h4, ctx.emaH4, i4, p.EMA_SLOPE_BARS);
  var dayStart = atMs - (((atMs % 86400000) + 86400000) % 86400000);
  var pd = prevDayHL(ctx.d1, dayStart);
  var levels = null;
  if (pd && i4 + 1 >= 5) {
    levels = [{ price: pd.h, label: 'PDH' }, { price: pd.l, label: 'PDL' }];
    var sw = swingLevels(ctx.h4, i4, p.SWING_LOOKBACK, p.SWING_COUNT);
    var nh = 0, nl = 0;
    for (var s = 0; s < sw.length; s++) {
      if (sw[s].kind === 'H') { nh++; levels.push({ price: sw[s].price, label: 'H4H' + nh }); }
      else { nl++; levels.push({ price: sw[s].price, label: 'H4L' + nl }); }
    }
  }
  var trendOk = trendReady(ctx.emaH1, i1, p.EMA_SLOPE_BARS) && trendReady(ctx.emaH4, i4, p.EMA_SLOPE_BARS);
  return { trendH4: trendH4, trendH1: trendH1, trend: confirmedTrend(trendH4, trendH1), trendOk: trendOk, levels: levels };
}

// สัญญาณของแท่ง 15m ที่ปิดแล้วที่ดัชนี k (สะท้อน mt5/GoldDaySetup.mq5 OnNewBar)
function signalAt(ctx, k) {
  var p = ctx.p;
  if (k < 1 || k >= ctx.m15.length) return null;
  var cur = ctx.m15[k], prev = ctx.m15[k - 1];
  var closeT = cur.t + 15 * 60000;
  if (!isWeekday(cur.t)) return null;
  if (!inWindow(minuteOfDay(closeT), p.START_MIN, p.END_MIN)) return null;
  var e20 = ctx.ema20[k];
  if (isNaN(e20)) return null;
  var view = marketView(ctx, closeT);
  if (!view.trendOk) return null; // เหมือน MT5: EMA เทรนด์ยังไม่พร้อม
  var touch = pointsToPrice(p.TOUCH_POINTS);
  var s1 = 0, s3 = 0;
  if (p.USE_SETUP1) {
    s1 = setup1Signal(view.trend, cur.o, cur.h, cur.l, cur.c, prev.o, prev.c, e20, touch);
  }
  if (p.USE_SETUP3 && view.levels) {
    for (var i = 0; i < view.levels.length && s3 === 0; i++) {
      s3 = setup3Signal(view.levels[i].price, view.trendH4, p.SETUP3_TREND_FILTER,
        cur.o, cur.h, cur.l, cur.c, prev.o, prev.c, touch);
    }
  }
  var dir = pickSignal(s1, s3);
  if (dir === 0) return null;
  var st = computeStops(dir, cur.c, p.SL_POINTS, p.TP_POINTS);
  return {
    k: k, t: cur.t, closeT: closeT, day: dayKey(cur.t),
    setup: s1 !== 0 ? 1 : 3, dir: dir, entry: cur.c, sl: st.sl, tp: st.tp
  };
}

// สแกน fromK..toK (รวมปลาย) วันละไม่เกิน 1 สัญญาณ ข้ามวันใน usedDays; ไม่แก้ค่าที่รับเข้ามา
function scanSignals(ctx, fromK, toK, usedDays) {
  var used = {}, key;
  for (key in (usedDays || {})) { if (usedDays[key]) used[key] = true; }
  var out = [];
  for (var k = Math.max(1, fromK), end = Math.min(toK, ctx.m15.length - 1); k <= end; k++) {
    var day = dayKey(ctx.m15[k].t);
    if (used[day]) continue;
    var s = signalAt(ctx, k);
    if (s) { used[s.day] = true; out.push(s); }
  }
  return out;
}

function formatSignal(sig, p) {
  p = p || GB;
  var risk = Math.round(pointsToPrice(p.SL_POINTS) * p.LOT * p.OZ_PER_LOT);
  return 'GoldBot Setup' + sig.setup + ' ' + (sig.dir > 0 ? 'BUY' : 'SELL') + ' ' + p.SYMBOL +
    ' @' + sig.entry.toFixed(2) + ' SL ' + sig.sl.toFixed(2) + ' TP ' + sig.tp.toFixed(2) +
    ' | เสี่ยง ≈$' + risk + ' ที่ ' + p.LOT + ' lot';
}

function trendWord(d) { return d > 0 ? 'ขึ้น' : (d < 0 ? 'ลง' : 'ไม่ชัด'); }

function formatReady(view, thaiNowMs) {
  var d = new Date(thaiNowMs);
  var dd = d.getUTCDate(), mm = d.getUTCMonth() + 1;
  var date = (dd < 10 ? '0' : '') + dd + '/' + (mm < 10 ? '0' : '') + mm + '/' + d.getUTCFullYear();
  var lv = [];
  if (view.levels) for (var i = 0; i < view.levels.length; i++) lv.push(view.levels[i].price.toFixed(2));
  return 'GoldBot ระบบพร้อม ' + date + ' · เทรนด์ 4h ' + trendWord(view.trendH4) +
    ' · 1h ' + trendWord(view.trendH1) + ' · แนว ' + (lv.length ? lv.join(' / ') : '-');
}

// ---- จำลองเทรดและสรุปผลสำหรับ backtest ----

function tradeUsd(sig, exit, p) {
  var mult = p.LOT * p.OZ_PER_LOT;
  var usd = (exit - sig.entry) * sig.dir * mult - p.SPREAD_PRICE * mult;
  var r = Math.round(usd * 100) / 100;
  return r === 0 ? 0 : r; // ไม่คืน -0
}

// เวลาไทย FORCE_CLOSE_MIN (04:00) ครั้งแรกที่อยู่หลัง closeT อย่างเคร่งครัด
function forceCloseDeadline(closeT, p) {
  var d = closeT - (((closeT % 86400000) + 86400000) % 86400000) + p.FORCE_CLOSE_MIN * 60000;
  return d > closeT ? d : d + 86400000;
}

// เดินแท่งหลังสัญญาณ: บังคับปิดตามเวลาก่อน แล้ว SL ก่อน TP ในแท่งเดียวกัน (แบบระมัดระวัง)
// ถ้าไม่มีแท่ง 04:00 (ตลาดพัก/ปิดสุดสัปดาห์) ปิดที่ราคาปิดของแท่งสุดท้ายก่อนเส้นตาย โดยเวลาออก = เส้นตาย
function simulateTrade(m15, sig, p) {
  p = p || GB;
  var closeT = sig.closeT !== undefined ? sig.closeT : m15[sig.k].t + 15 * 60000;
  var deadline = forceCloseDeadline(closeT, p);
  for (var j = sig.k + 1; j < m15.length; j++) {
    var b = m15[j];
    if (b.t >= deadline) {
      var px = b.t === deadline ? b.o : m15[j - 1].c;
      return { exitT: deadline, exit: px, result: 'TIME', usd: tradeUsd(sig, px, p) };
    }
    var slHit = sig.dir > 0 ? b.l <= sig.sl : b.h >= sig.sl;
    var tpHit = sig.dir > 0 ? b.h >= sig.tp : b.l <= sig.tp;
    if (slHit) return { exitT: b.t, exit: sig.sl, result: 'SL', usd: tradeUsd(sig, sig.sl, p) };
    if (tpHit) return { exitT: b.t, exit: sig.tp, result: 'TP', usd: tradeUsd(sig, sig.tp, p) };
  }
  return { exitT: null, exit: null, result: 'OPEN', usd: 0 };
}

function summarize(trades) {
  var s = { count: 0, wins: 0, losses: 0, timeouts: 0, open: 0, winRate: 0, totalUsd: 0, maxLossStreak: 0 };
  var streak = 0, total = 0;
  for (var i = 0; i < trades.length; i++) {
    var t = trades[i];
    if (t.result === 'OPEN') { s.open++; continue; }
    s.count++;
    if (t.result === 'TIME') s.timeouts++;
    total += t.usd;
    if (t.usd > 0) s.wins++;
    if (t.usd < 0) { s.losses++; streak++; if (streak > s.maxLossStreak) s.maxLossStreak = streak; }
    else streak = 0;
  }
  s.winRate = s.count ? s.wins / s.count : 0;
  s.totalUsd = Math.round(total * 100) / 100;
  return s;
}

function runBacktest(ctx) {
  var sigs = scanSignals(ctx, 1, ctx.m15.length - 1, {});
  var trades = [];
  for (var i = 0; i < sigs.length; i++) {
    var sig = sigs[i], r = simulateTrade(ctx.m15, sig, ctx.p), t = {}, key;
    for (key in sig) t[key] = sig[key];
    for (key in r) t[key] = r[key];
    trades.push(t);
  }
  return { trades: trades, summary: summarize(trades) };
}
