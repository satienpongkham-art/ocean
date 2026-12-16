// GoldBot.gs — ไฟล์รวม (สร้างจาก Logic.js + Bot.js ด้วย node gold-bot/build.mjs ห้ามแก้ไฟล์นี้ตรง ๆ)
// วางทั้งไฟล์นี้ในโปรเจกต์ Apps Script ไฟล์เดียว

// ปุ่ม "เรียกใช้" ของ Apps Script เลือก myFunction ไว้ให้ตั้งแต่แรก: กดเรียกใช้ได้เลย = รัน setup()
function myFunction() { setup(); }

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

// Bot.js - ส่วนเชื่อมต่อภายนอกของ GoldBot (Twelve Data, Telegram, Google Sheet, ตัวตั้งเวลา)
//
// ทำงานอย่างไร: รัน setup() หนึ่งครั้ง ระบบจะสร้างตัวตั้งเวลา (trigger) ให้เรียก tick() ทุก 5 นาที
// บนเซิร์ฟเวอร์ของ Google (ไม่ต้องเปิดคอมพิวเตอร์ทิ้งไว้) tick() ดึงแท่งราคา XAU/USD จาก Twelve Data
// ตรวจสัญญาณตามกฎใน Logic.js แล้วแจ้งเตือนและบันทึกลง Google Sheet
// การแจ้งเตือน: ถ้าใส่ TELEGRAM_TOKEN และ TELEGRAM_CHAT_ID ครบ จะส่งเข้า Telegram
// ถ้าไม่ใส่ จะส่งอีเมลถึงเจ้าของสคริปต์ (Gmail ของคุณเอง) แทน
// ชีต: ถ้าสคริปต์ผูกกับ Google Sheet จะใช้ชีตนั้น ถ้าไม่ผูก setup() จะสร้างชีตใหม่ให้ (GB_SHEET_ID)
//
// ระบบนี้เป็นผู้ช่วยแจ้งสัญญาณเท่านั้น: ไม่ส่งออเดอร์ และไม่เชื่อมต่อโบรกเกอร์ใด ๆ ทั้งสิ้น
// คีย์และโทเคนเก็บใน Script Properties เท่านั้น (TWELVE_DATA_KEY จำเป็น · TELEGRAM_TOKEN, TELEGRAM_CHAT_ID ไม่บังคับ)
// ห้ามพิมพ์คีย์ลงในโค้ดนี้
//
// ฟังก์ชันที่ลงท้ายด้วย _ เป็นฟังก์ชันภายใน (ไม่แสดงในเมนู Run ของ Apps Script)

var GB_LIVE_SIZES = { m15: 300, h1: 300, h4: 300, d1: 10 };
var GB_BACKTEST_SIZES = { m15: 5000, h1: 1500, h4: 500, d1: 100 };
var GB_BAR_MS = 15 * 60000;
var GB_SIGNAL_HEADER = ['เวลาแท่ง (ไทย)', 'setup', 'ทิศ', 'เข้า', 'SL', 'TP', 'หมายเหตุ'];
var GB_STALE_MS = 20 * 60000; // สัญญาณที่แท่งปิดนานกว่านี้แล้ว ไม่ส่ง Telegram (บันทึกในชีตอย่างเดียว)
var GB_NOTE_SENT = 'แจ้งแล้ว';
var GB_NOTE_STALE = 'ไม่แจ้ง: ช้าเกิน 20 นาที';
var GB_KV_HEADER = ['หัวข้อ', 'ค่า'];
var GB_SETUP_TEXT = 'GoldBot ตั้งค่าเสร็จ ✅ จะหาสัญญาณ 14:00–24:00 เวลาไทย (จ.–ศ.) · ระบบนี้ไม่ส่งออเดอร์';
var GB_FAIL_TEXT = 'GoldBot ดึงข้อมูลไม่สำเร็จ 3 รอบติดกัน: ';
var GB_SHEET_NAME = 'Gold Bot - สัญญาณทอง';
var GB_TEST_PREFIX = '🧪 ทดสอบ ห้ามเปิดออเดอร์ · ';
var GB_RESULT_TEXT = { TP: 'ถึงเป้า', SL: 'โดนตัดขาดทุน', TIME: 'ปิดตามเวลา', OPEN: 'ยังเปิดอยู่' };

// ---- ฟังก์ชันที่ผู้ใช้กด Run ได้ ----

// ตั้งค่าครั้งแรก (รันซ้ำได้): สร้างชีต, ตั้งเวลา tick ทุก 5 นาที (เหลือตัวเดียวเสมอ), ส่งข้อความยืนยัน
function setup() {
  props_();
  var ss = spreadsheet_(true);
  Logger.log('ชีตของ GoldBot: ' + ss.getUrl());
  sheet_('signals', GB_SIGNAL_HEADER);
  sheet_('status', GB_KV_HEADER);
  sheet_('backtest', GB_KV_HEADER);
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(5).create();
  notify_(GB_SETUP_TEXT);
}

// หา chat id จากข้อความล่าสุดที่ส่งหาบอท แล้วบันทึกเป็น TELEGRAM_CHAT_ID
function findChatId() {
  var token = prop_('TELEGRAM_TOKEN');
  var res = fetch_('https://api.telegram.org/bot' + token + '/getUpdates', { muteHttpExceptions: true }, token);
  var json = parseJson_(res.getContentText());
  if (res.getResponseCode() !== 200 || !json || !json.ok) {
    throw new Error('เรียก Telegram getUpdates ไม่สำเร็จ (HTTP ' + res.getResponseCode() + ') ตรวจ TELEGRAM_TOKEN อีกครั้ง');
  }
  var list = json.result || [];
  for (var i = list.length - 1; i >= 0; i--) {
    var msg = list[i] && list[i].message;
    if (msg && msg.chat && msg.chat.id !== undefined && msg.chat.id !== null) {
      PropertiesService.getScriptProperties().setProperty('TELEGRAM_CHAT_ID', String(msg.chat.id));
      Logger.log('บันทึก TELEGRAM_CHAT_ID = ' + msg.chat.id + ' เรียบร้อย ขั้นต่อไปให้รัน setup()');
      return;
    }
  }
  throw new Error('ยังไม่พบข้อความถึงบอท: ส่งข้อความหาบอทก่อน แล้วรันใหม่');
}

// เรียกโดยตัวตั้งเวลา ทุก 5 นาที; ข้อผิดพลาดที่ไม่คาดคิดจะถูกบันทึกใน log และชีต status
// แล้วโยนต่อ เพื่อให้ Apps Script ส่งอีเมลแจ้งเตือนเมื่อทริกเกอร์ล้มเหลว
// (ดึงข้อมูลไม่สำเร็จจัดการภายใน runTick_ แล้ว ไม่ถูกโยนมาถึงตรงนี้)
function tick() {
  try {
    runTick_(Date.now());
  } catch (e) {
    var msg = errText_(e);
    Logger.log('tick ผิดพลาด: ' + msg);
    try {
      writeStatus_(thaiMs(Date.now()), null, null, numProp_('GB_FAIL_COUNT'), msg);
    } catch (e2) {
      Logger.log('บันทึกชีต status ไม่สำเร็จ: ' + errText_(e2));
    }
    throw e;
  }
}

// ทดสอบย้อนหลังด้วยข้อมูลจาก Twelve Data แล้วเขียนผลลงชีต backtest (ไม่ส่งแจ้งเตือน)
function backtest() {
  var ss = spreadsheet_(true); // สคริปต์ที่ไม่ผูกชีต: สร้างชีตให้ถ้ายังไม่มี
  var data = fetchAll_(GB_BACKTEST_SIZES);
  var last = lastClosedIndex(data.m15, 15, thaiMs(Date.now()));
  if (last < 0) throw new Error('ไม่มีแท่ง 15 นาทีที่ปิดแล้วสำหรับทดสอบย้อนหลัง');
  data.m15 = data.m15.slice(0, last + 1); // ตัดแท่งที่ยังก่อตัวอยู่ออก
  var ctx = buildContext(data);
  var r = runBacktest(ctx);
  var s = r.summary;
  var m15 = ctx.m15;
  var summary = [
    GB_KV_HEADER,
    ['จำนวนไม้', s.count],
    ['ชนะ', s.wins],
    ['แพ้', s.losses],
    ['ปิดตามเวลา', s.timeouts],
    ['ยังเปิดอยู่', s.open],
    ['อัตราชนะ', (s.winRate * 100).toFixed(1) + '%'],
    ['กำไรรวม ($ ที่ 0.1 lot)', s.totalUsd],
    ['แพ้ติดกันสูงสุด', s.maxLossStreak],
    ['ช่วงข้อมูล', fmtThai_(m15[0].t) + ' ถึง ' + fmtThai_(m15[m15.length - 1].t)],
    ['หมายเหตุ', 'ข้อมูลย้อนหลังไม่รับประกันอนาคต']
  ];
  var table = [['เวลาแท่ง (ไทย)', 'setup', 'ทิศ', 'เข้า', 'SL', 'TP', 'ผล', 'ราคาออก', 'เวลาออก (ไทย)', '$ ที่ 0.1 lot']];
  for (var i = 0; i < r.trades.length; i++) {
    var t = r.trades[i];
    table.push(signalRow_(t).concat([
      GB_RESULT_TEXT[t.result] || t.result,
      t.exit === null ? '-' : round2_(t.exit),
      t.exitT === null ? '-' : cellTime_(t.exitT),
      t.usd
    ]));
  }
  var sh = sheet_('backtest');
  sh.clear();
  sh.getRange(1, 1, summary.length, 2).setValues(summary);
  sh.getRange(summary.length + 2, 1, table.length, table[0].length).setValues(table);
  Logger.log('backtest เสร็จ: ' + s.count + ' ไม้, กำไรรวม $' + s.totalUsd + ' (ดูแท็บ backtest ใน ' + ss.getUrl() + ')');
}

// ส่งข้อความทดสอบ 1 ครั้ง: ดูหน้าตาสัญญาณ + เช็กว่าอีเมล/Telegram ได้รับจริง + เช็กคีย์ Twelve Data
// ใช้ราคาปิดล่าสุดจริง แต่ข้อความขึ้นต้นด้วย "ทดสอบ ห้ามเปิดออเดอร์" เสมอ และไม่บันทึกลงชีต signals
function testSignal() {
  props_();
  var text;
  try {
    var bars = fetchSeries_('15min', 3);
    var c = bars[bars.length - 1].c;
    var sig = { setup: 1, dir: 1, entry: c, sl: c - pointsToPrice(GB.SL_POINTS), tp: c + pointsToPrice(GB.TP_POINTS) };
    text = GB_TEST_PREFIX + formatSignal(sig) + ' · ดึงราคาได้ ✅';
  } catch (e) {
    text = GB_TEST_PREFIX + 'การแจ้งเตือนใช้งานได้ ✅ แต่ดึงราคาไม่สำเร็จ ❌ ' + errText_(e);
  }
  notify_(text);
  Logger.log('ส่งข้อความทดสอบแล้ว: ' + text);
}

// ---- ฟังก์ชันภายใน ----

// หนึ่งรอบของตัวตั้งเวลา ณ เวลา UTC nowUtcMs (แยกออกมาเพื่อทดสอบได้)
function runTick_(nowUtcMs) {
  var nowT = thaiMs(nowUtcMs);
  var barT = Math.floor(nowT / GB_BAR_MS) * GB_BAR_MS - GB_BAR_MS; // แท่ง 15m ที่เพิ่งปิด
  var closeT = barT + GB_BAR_MS;
  if (!isWeekday(barT) || !inWindow(minuteOfDay(closeT), GB.START_MIN, GB.END_MIN)) return;
  var sp = PropertiesService.getScriptProperties();
  if (sp.getProperty('GB_LAST_FETCH_BAR') === String(barT)) return; // ดึงแท่งนี้ไปแล้ว (ประหยัดโควตา)
  try {
    props_();
  } catch (e) {
    Logger.log(errText_(e));
    return;
  }

  var data;
  try {
    data = fetchAll_(GB_LIVE_SIZES);
  } catch (e) {
    var n = numProp_('GB_FAIL_COUNT') + 1;
    sp.setProperty('GB_FAIL_COUNT', String(n));
    // แจ้งครั้งเดียวต่อช่วงที่ล้มเหลว; ตั้งธงหลังส่งสำเร็จเท่านั้น (ส่งไม่ได้ -> ลองใหม่รอบถัดไป)
    // แจ้งก่อนเขียนชีต เพื่อไม่ให้ชีตที่ล้มเหลวกลบการแจ้งเตือน
    if (n >= 3 && sp.getProperty('GB_FAIL_ALERTED') !== '1') {
      notify_(GB_FAIL_TEXT + errText_(e));
      sp.setProperty('GB_FAIL_ALERTED', '1');
    }
    try {
      writeStatus_(nowT, null, null, n, errText_(e));
    } catch (e2) {
      Logger.log('บันทึกชีต status ไม่สำเร็จ: ' + errText_(e2));
    }
    return;
  }
  sp.setProperties({ GB_FAIL_COUNT: '0', GB_LAST_FETCH_BAR: String(barT) });
  sp.deleteProperty('GB_FAIL_ALERTED');

  var ctx = buildContext(data);
  var m15 = ctx.m15;
  var last = lastClosedIndex(m15, 15, nowT);
  var view = marketView(ctx, closeT);
  if (last < 0) {
    writeStatus_(nowT, null, view, 0, 'ยังไม่มีแท่ง 15 นาทีที่ปิดแล้ว');
    return;
  }

  var today = dayKey(barT);
  if (sp.getProperty('GB_READY_DAY') !== today) {
    notify_(formatReady(view, nowT));
    sp.setProperty('GB_READY_DAY', today);
  }

  // ตรวจแท่งที่ยังไม่เคยตรวจ (รวมแท่งที่ API ส่งช้า) ย้อนหลังไม่เกิน 1 ชั่วโมง
  var lastEval = numProp_('GB_LAST_EVAL_T');
  var from = m15.length;
  for (var k = 0; k < m15.length; k++) {
    if (m15[k].t > lastEval && m15[k].t + GB_BAR_MS >= nowT - 3600000) { from = k; break; }
  }
  var used = {};
  var signalDay = sp.getProperty('GB_SIGNAL_DAY');
  if (signalDay) used[signalDay] = true;
  var sigs = scanSignals(ctx, from, last, used);
  for (var i = 0; i < sigs.length; i++) {
    // สัญญาณที่ช้าเกิน 20 นาที (เช่นรันครั้งแรกกลางช่วง หรือส่งไม่สำเร็จจนเลยเวลา) ราคาอาจไปไกลแล้ว: บันทึกอย่างเดียว
    var fresh = sigs[i].closeT >= nowT - GB_STALE_MS;
    if (fresh) notify_(formatSignal(sigs[i]));
    sp.setProperty('GB_SIGNAL_DAY', sigs[i].day); // บันทึกก่อนเขียนชีต เพื่อไม่ส่งซ้ำแม้ชีตล้มเหลว
    sheet_('signals', GB_SIGNAL_HEADER).appendRow(signalRow_(sigs[i]).concat([fresh ? GB_NOTE_SENT : GB_NOTE_STALE]));
  }
  sp.setProperty('GB_LAST_EVAL_T', String(Math.max(lastEval, m15[last].t)));
  writeStatus_(nowT, m15[last].t, view, 0, '');
}

function fetchSeries_(interval, outputsize) {
  var key = prop_('TWELVE_DATA_KEY');
  var url = 'https://api.twelvedata.com/time_series?symbol=' + encodeURIComponent(GB.SYMBOL) +
    '&interval=' + interval + '&outputsize=' + outputsize +
    '&timezone=' + encodeURIComponent('Asia/Bangkok') + '&apikey=' + encodeURIComponent(key);
  var res = fetch_(url, { muteHttpExceptions: true }, key);
  var code = res.getResponseCode();
  var text = res.getContentText();
  var where = 'Twelve Data (' + interval + ')';
  if (code !== 200) throw new Error(where + ' ตอบกลับ HTTP ' + code + ': ' + clip_(text, key));
  var json = parseJson_(text);
  if (!json) throw new Error(where + ' ส่งข้อมูลที่อ่านไม่ได้ (ไม่ใช่ JSON): ' + clip_(text, key));
  if (json.status === 'error') {
    throw new Error(where + ' แจ้งข้อผิดพลาด ' + json.code + ': ' + clip_(String(json.message), key));
  }
  if (!json.values || !json.values.length) throw new Error(where + ' ไม่มีข้อมูลแท่งราคา (values)');
  return parseBars(json.values);
}

function fetchAll_(sizes) {
  return {
    m15: fetchSeries_('15min', sizes.m15),
    h1: fetchSeries_('1h', sizes.h1),
    h4: fetchSeries_('4h', sizes.h4),
    d1: fetchSeries_('1day', sizes.d1)
  };
}

// แจ้งเตือน: Telegram ถ้าตั้งค่าครบ ไม่งั้นส่งอีเมลถึงเจ้าของสคริปต์
function notify_(text) {
  var p = props_();
  if (p.token && p.chatId) {
    sendTelegram_(text, p);
    return;
  }
  var to = Session.getEffectiveUser().getEmail();
  if (!to) throw new Error('ส่งอีเมลแจ้งเตือนไม่ได้: ไม่พบอีเมลของเจ้าของสคริปต์');
  MailApp.sendEmail(to, text.length > 120 ? text.slice(0, 120) + '…' : text, text);
}

function sendTelegram_(text, p) {
  var res = fetch_('https://api.telegram.org/bot' + p.token + '/sendMessage', {
    method: 'post',
    payload: { chat_id: p.chatId, text: text },
    muteHttpExceptions: true
  }, p.token);
  var json = parseJson_(res.getContentText());
  if (!json || !json.ok) {
    var why = json && json.description ? json.description : clip_(res.getContentText(), p.token);
    throw new Error('ส่งข้อความ Telegram ไม่สำเร็จ (HTTP ' + res.getResponseCode() + '): ' + why);
  }
}

// ชีตที่ผูกกับสคริปต์ หรือชีตที่ setup() สร้างไว้ (GB_SHEET_ID); create = true ให้สร้างถ้ายังไม่มี
function spreadsheet_(create) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  var sp = PropertiesService.getScriptProperties();
  var id = sp.getProperty('GB_SHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  if (!create) throw new Error('ยังไม่มีชีตของ GoldBot: รัน setup() ก่อน');
  ss = SpreadsheetApp.create(GB_SHEET_NAME);
  sp.setProperty('GB_SHEET_ID', ss.getId());
  return ss;
}

function sheet_(name, headerRow) {
  var ss = spreadsheet_(false);
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (headerRow && sh.getLastRow() === 0) sh.appendRow(headerRow);
  return sh;
}

// TWELVE_DATA_KEY จำเป็น · Telegram ไม่บังคับ (ค่าว่าง = ใช้อีเมลแทน)
function props_() {
  return { key: prop_('TWELVE_DATA_KEY'), token: optProp_('TELEGRAM_TOKEN'), chatId: optProp_('TELEGRAM_CHAT_ID') };
}

function optProp_(name) {
  var v = PropertiesService.getScriptProperties().getProperty(name);
  return v === null || v === undefined ? '' : String(v).trim();
}

function prop_(name) {
  var v = PropertiesService.getScriptProperties().getProperty(name);
  v = v === null || v === undefined ? '' : String(v).trim();
  if (!v) throw new Error('ยังไม่ได้ใส่ ' + name + ' ใน Script Properties');
  return v;
}

// ค่าสถานะที่ยังไม่ถูกตั้งถือเป็น 0
function numProp_(name) {
  var n = Number(PropertiesService.getScriptProperties().getProperty(name));
  return isFinite(n) ? n : 0;
}

// UrlFetchApp.fetch ที่ไม่ปล่อยคีย์/โทเคนออกไปในข้อความผิดพลาด (ข้อผิดพลาดเครือข่ายมักมี URL ติดมา)
function fetch_(url, opts, secret) {
  try {
    return UrlFetchApp.fetch(url, opts);
  } catch (e) {
    throw new Error('เชื่อมต่อไม่สำเร็จ: ' + redact_(errText_(e), secret));
  }
}

function writeStatus_(nowT, lastBarT, view, failCount, err) {
  var lv = [];
  if (view && view.levels) for (var i = 0; i < view.levels.length; i++) lv.push(view.levels[i].price.toFixed(2));
  var rows = [
    GB_KV_HEADER,
    ['รันล่าสุด', cellTime_(nowT)],
    ['แท่งล่าสุด', lastBarT === null ? '-' : cellTime_(lastBarT)],
    ['เทรนด์ 4h', view ? trendWord(view.trendH4) : '-'],
    ['เทรนด์ 1h', view ? trendWord(view.trendH1) : '-'],
    ['แนว', lv.length ? lv.join(' / ') : '-'],
    ['ผิดพลาดติดกัน', failCount],
    ['ข้อผิดพลาดล่าสุด', err || '-']
  ];
  var sh = sheet_('status');
  sh.clear();
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
}

function signalRow_(sig) {
  return [cellTime_(sig.t), sig.setup, sig.dir > 0 ? 'BUY' : 'SELL', round2_(sig.entry), round2_(sig.sl), round2_(sig.tp)];
}

// Thai-local ms -> 'YYYY-MM-DD HH:MM'
function fmtThai_(tMs) {
  var d = new Date(tMs);
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) + ' ' +
    p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes());
}

// เวลาสำหรับเขียนลงชีต: ขึ้นต้นด้วย ' ให้ Sheets เก็บเป็นข้อความ (ไม่แปลงเป็นวันที่ตาม locale)
function cellTime_(tMs) { return "'" + fmtThai_(tMs); }

function round2_(x) { return Math.round(x * 100) / 100; }

function parseJson_(text) {
  try { return JSON.parse(text); } catch (e) { return null; }
}

function errText_(e) { return (e && e.message) ? e.message : String(e); }

// ลบทั้งรูปดิบและรูปที่ encodeURIComponent แล้ว
function redact_(text, secret) {
  var s = String(text);
  if (!secret) return s;
  s = s.split(secret).join('***');
  var enc = encodeURIComponent(secret);
  return enc === secret ? s : s.split(enc).join('***');
}

function clip_(text, secret) {
  var s = redact_(String(text === null || text === undefined ? '' : text), secret);
  return s.length > 200 ? s.slice(0, 200) + '…' : s;
}
