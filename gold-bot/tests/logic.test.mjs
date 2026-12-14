import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGas } from './load.mjs';

const L = loadGas(['Logic.js']);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} !~ ${b}`);

test('pointsToPrice', () => { near(L.pointsToPrice(500), 5.0); near(L.pointsToPrice(1000), 10.0); });

test('trend', () => {
  assert.equal(L.trendDir(2010, 2000, 1995), 1);
  assert.equal(L.trendDir(1990, 2000, 2005), -1);
  assert.equal(L.trendDir(2010, 2000, 2005), 0);
  assert.equal(L.confirmedTrend(1, 1), 1);
  assert.equal(L.confirmedTrend(1, -1), 0);
  assert.equal(L.confirmedTrend(0, 0), 0);
  assert.equal(L.confirmedTrend(-1, -1), -1);
});

test('rejection', () => {
  assert.equal(L.isBullRejection(2000, 2003, 1994, 2002, 2001, 1999), true);
  assert.equal(L.isBullRejection(2002, 2003, 1999, 2000.5, 2001, 1999), false);
  assert.equal(L.isBullRejection(1998, 2004, 1997, 2003, 2001, 1999), true);
  assert.equal(L.isBearRejection(2000, 2006, 1997, 1998, 1999, 2001), true);
  assert.equal(L.isBearRejection(2002, 2003, 1996, 1997, 1999, 2001), true);
  assert.equal(L.isBearRejection(1998, 2004, 1997, 2003, 2001, 1999), false);
});

test('setup1 vectors', () => {
  assert.equal(L.setup1Signal(1, 2000.5, 2003, 2000.2, 2002.5, 2001.0, 2000.6, 2000, 1.0), 1);
  assert.equal(L.setup1Signal(0, 2000.5, 2003, 2000.2, 2002.5, 2001.0, 2000.6, 2000, 1.0), 0);
  assert.equal(L.setup1Signal(1, 2001.6, 2004, 2001.5, 2003.5, 2002.0, 2001.6, 2000, 1.0), 0);
  assert.equal(L.setup1Signal(1, 1999.0, 2000.5, 1998.0, 1999.8, 2000.2, 1999.0, 2000, 1.0), 0);
  assert.equal(L.setup1Signal(-1, 1999.5, 1999.8, 1997.0, 1997.5, 1999.0, 1999.4, 2000, 1.0), -1);
});

test('setup3 buy at support', () => {
  assert.equal(L.setup3Signal(1990, 1, true, 1990.5, 1993, 1989.5, 1992.5, 1991.0, 1990.6, 1.0), 1);
});
test('setup3 sell at resistance', () => {
  assert.equal(L.setup3Signal(2010, -1, true, 2009.5, 2010.5, 2007.0, 2007.5, 2009.0, 2009.4, 1.0), -1);
});
test('setup3 filter blocks without trend', () => {
  assert.equal(L.setup3Signal(1990, 0, true, 1990.5, 1993, 1989.5, 1992.5, 1991.0, 1990.6, 1.0), 0);
  assert.equal(L.setup3Signal(1990, 0, false, 1990.5, 1993, 1989.5, 1992.5, 1991.0, 1990.6, 1.0), 1);
});

test('swings', () => {
  assert.equal(L.isSwingHigh(1, 2, 5, 3, 4), true);
  assert.equal(L.isSwingHigh(1, 5, 5, 3, 4), false);
  assert.equal(L.isSwingLow(5, 4, 1, 3, 4), true);
  assert.equal(L.isSwingLow(5, 1, 1, 3, 4), false);
});

test('inWindow edges', () => {
  assert.equal(L.inWindow(1439, 840, 1440), true);
  assert.equal(L.inWindow(0, 840, 1440), false);
  assert.equal(L.inWindow(840, 840, 1440), true);
  assert.equal(L.inWindow(839, 840, 1440), false);
  assert.equal(L.inWindow(60, 1320, 240), true);
});

test('shouldForceClose', () => {
  assert.equal(L.shouldForceClose(240, 240, 840), true);
  assert.equal(L.shouldForceClose(239, 240, 840), false);
  assert.equal(L.shouldForceClose(839, 240, 840), true);
  assert.equal(L.shouldForceClose(900, 240, 840), false);
});

test('pickSignal', () => {
  assert.equal(L.pickSignal(1, -1), 1);
  assert.equal(L.pickSignal(0, -1), -1);
});

test('stops', () => {
  const b = L.computeStops(1, 2000, 500, 1000);
  near(b.sl, 1995); near(b.tp, 2010);
  const s = L.computeStops(-1, 2000, 500, 1000);
  near(s.sl, 2005); near(s.tp, 1990);
});

test('thai time helpers', () => {
  const t = L.thaiMs(Date.UTC(2026, 11, 14, 7, 0)); // 07:00 UTC Mon = 14:00 Thai
  assert.equal(L.minuteOfDay(t), 840);
  assert.equal(L.dayKey(L.thaiMs(Date.UTC(2026, 11, 14, 17, 30))), '2026-12-15'); // 00:30 Thai next day
  assert.equal(L.isWeekday(t), true);
  assert.equal(L.isWeekday(L.thaiMs(Date.UTC(2026, 11, 19, 7, 0))), false); // Saturday
});

test('GB config values', () => {
  assert.equal(L.GB.SL_POINTS, 500);
  assert.equal(L.GB.START_MIN, 840);
  assert.equal(L.GB.SYMBOL, 'XAU/USD');
  assert.equal(L.GB.SPREAD_PRICE, 0.30);
});
