import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGas } from './load.mjs';
import { bar, series, fmtThai, thaiToMs } from './fixtures.mjs';

const g = loadGas(['Logic.js']);
const T = (iso) => thaiToMs(iso);
const mk = (iso, o, h, l, c) => ({ t: T(iso), o, h, l, c });
const buy = { k: 0, dir: 1, entry: 2000, sl: 1995, tp: 2010 };
const sell = { k: 0, dir: -1, entry: 2000, sl: 2005, tp: 1990 };
const entryBar = mk('2026-12-14 14:45', 2000, 2000, 2000, 2000);

test('TP hit', () => {
  const r = g.simulateTrade([entryBar, mk('2026-12-14 15:00', 2000, 2005, 1999, 2004), mk('2026-12-14 15:15', 2004, 2010.5, 2003, 2009)], buy);
  assert.equal(r.result, 'TP');
  assert.equal(r.exit, 2010);
  assert.equal(r.exitT, T('2026-12-14 15:15'));
  assert.equal(r.usd, 97);
});

test('SL hit', () => {
  const r = g.simulateTrade([entryBar, mk('2026-12-14 15:00', 2000, 2001, 1994, 1996)], buy);
  assert.equal(r.result, 'SL');
  assert.equal(r.exit, 1995);
  assert.equal(r.usd, -53);
});

test('both in one bar -> SL', () => {
  const r = g.simulateTrade([entryBar, mk('2026-12-14 15:00', 2000, 2011, 1994, 2000)], buy);
  assert.equal(r.result, 'SL');
  assert.equal(r.usd, -53);
});

test('force close at 04:00', () => {
  const r = g.simulateTrade([entryBar, mk('2026-12-14 23:45', 2000, 2001, 1999, 2000), mk('2026-12-15 04:00', 2002, 2003, 1990, 2000)], buy);
  assert.equal(r.result, 'TIME');
  assert.equal(r.exit, 2002);
  assert.equal(r.exitT, T('2026-12-15 04:00'));
  assert.equal(r.usd, 17);
});

test('summer Friday: market closes before 04:00 -> exit at last close before the break', () => {
  // 2026-07-10 = ศุกร์ · แท่งสุดท้ายก่อนตลาดปิดสุดสัปดาห์คือ เสาร์ 03:45 · แท่งถัดไป จันทร์ 05:00
  const sig = { k: 0, dir: 1, entry: 2000, sl: 1995, tp: 2010, closeT: T('2026-07-10 23:45') };
  const r = g.simulateTrade([
    mk('2026-07-10 23:30', 2000, 2000, 2000, 2000),
    mk('2026-07-10 23:45', 2000, 2002, 1999, 2001),
    mk('2026-07-11 03:30', 2001, 2003, 2000, 2002),
    mk('2026-07-11 03:45', 2002, 2004, 2001, 2003.5),
    mk('2026-07-13 05:00', 1990, 1991, 1980, 1985) // gap ชน SL แต่ต้องปิดตามเวลาก่อน
  ], sig);
  assert.equal(r.result, 'TIME');
  assert.equal(r.exit, 2003.5);
  assert.equal(r.exitT, T('2026-07-11 04:00'));
  assert.equal(r.usd, 32);
});

test('weekday summer break: no 04:00 bar -> exit at 03:45 close', () => {
  const sig = { k: 0, dir: -1, entry: 2000, sl: 2005, tp: 1990, closeT: T('2026-07-14 22:15') };
  const r = g.simulateTrade([
    mk('2026-07-14 22:00', 2000, 2000, 2000, 2000),
    mk('2026-07-15 03:45', 2000, 2001, 1998, 1999),
    mk('2026-07-15 05:00', 1999, 2001, 1997, 2000)
  ], sig);
  assert.equal(r.result, 'TIME');
  assert.equal(r.exit, 1999);
  assert.equal(r.exitT, T('2026-07-15 04:00'));
  assert.equal(r.usd, 7);
});

test('tradeUsd never returns -0', () => {
  const r = g.tradeUsd({ entry: 2000, dir: -1 }, 2000, { LOT: 0.1, OZ_PER_LOT: 100, SPREAD_PRICE: 0 });
  assert.ok(Object.is(r, 0), String(Object.is(r, -0) ? '-0' : r));
});

test('end of data -> OPEN', () => {
  const r = g.simulateTrade([entryBar, mk('2026-12-14 15:00', 2000, 2001, 1999, 2000)], buy);
  assert.equal(r.result, 'OPEN');
  assert.equal(r.usd, 0);
});

test('sell side symmetric', () => {
  const tp = g.simulateTrade([entryBar, mk('2026-12-14 15:00', 2000, 2001, 1989, 1991)], sell);
  assert.equal(tp.result, 'TP');
  assert.equal(tp.usd, 97);
  const sl = g.simulateTrade([entryBar, mk('2026-12-14 15:00', 2000, 2006, 1999, 2004)], sell);
  assert.equal(sl.result, 'SL');
  assert.equal(sl.usd, -53);
  const both = g.simulateTrade([entryBar, mk('2026-12-14 15:00', 2000, 2006, 1989, 2000)], sell);
  assert.equal(both.result, 'SL');
  const time = g.simulateTrade([entryBar, mk('2026-12-15 04:00', 1998, 1999, 1997, 1998)], sell);
  assert.equal(time.result, 'TIME');
  assert.equal(time.usd, 17);
});

test('summarize', () => {
  const t = (usd, result) => ({ usd, result });
  const s = g.summarize([t(97, 'TP'), t(-53, 'SL'), t(-53, 'SL'), t(17, 'TIME'), t(0, 'OPEN')]);
  assert.deepEqual({ ...s }, { count: 4, wins: 2, losses: 2, timeouts: 1, open: 1, winRate: 0.5, totalUsd: 8, maxLossStreak: 2 });
  assert.equal(g.summarize([]).winRate, 0);
});

test('runBacktest smoke', () => {
  const lastOpen = T('2026-12-14 14:45');
  const n = 60;
  const m15 = g.parseBars(series(fmtThai(lastOpen - (n - 1) * 15 * 60000), 15, n - 1, (i) => 2090 + 0.2 * i));
  const e1 = g.ema(m15.map((x) => x.c), 20).pop();
  const c = e1 + 3;
  m15.push({ t: lastOpen, o: c - 0.5, h: c + 0.1, l: e1 - 0.2, c });
  const h1 = g.parseBars(series('2026-12-10 00:00:00', 60, 80, (i) => 2000 + i));
  const h4 = g.parseBars(series('2026-11-30 00:00:00', 240, 60, (i) => 1900 + 4 * i));
  const d1 = g.parseBars(series('2026-12-01', 1440, 10, (i) => 2000 + 10 * i));
  const ctx = g.buildContext({ m15, h1, h4, d1 });
  m15.push({ t: lastOpen + 15 * 60000, o: c, h: c + 11, l: c - 1, c: c + 5 });
  const r = g.runBacktest(ctx);
  assert.equal(r.trades.length, 1);
  assert.equal(r.trades[0].result, 'TP');
  assert.equal(r.trades[0].setup, 1);
  assert.equal(r.summary.count, 1);
  assert.equal(r.summary.wins, 1);
});
