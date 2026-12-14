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
