import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS } from '../engine/config.js';
import { positionSize } from '../engine/sizing.js';
import { brakeState } from '../engine/brake.js';
const U = (s) => Date.parse(s + 'Z');
const M = 60000;
const base = { equity: 1000, riskPct: 1, riskMult: 1, entry: 2000, sl: 1995, contractSize: 100, minLot: 0.01, lotStep: 0.01 };
let n = 0;
const trade = (o) => ({ id: 't' + (++n), side: 'buy', lots: 0.02, entry: 2000, sl: 1995, tp: 2010,
  exitAt: null, exitPrice: null, pnl: null, planId: null, kind: 'on-plan', ...o });
// 10:00 BKK on 2026-12-16 = 03:00 UTC; day started 05:00 BKK = 2026-12-15T22:00Z
const now = U('2026-12-16T03:00:00');

test('position size from risk %', () => {
  assert.deepEqual(positionSize(base), { lots: 0.02, riskAmount: 10 });
  assert.equal(positionSize({ ...base, sl: 1950 }).lots, 0);
  assert.equal(positionSize({ ...base, sl: 2002.5, riskMult: 0.5 }).lots, 0.02);
  assert.equal(positionSize({ ...base, equity: 3000, sl: 1997 }).lots, 0.1);
});
test('three trades of any kind lock for the day (maxTrades)', () => {
  const tr = [
    trade({ at: now - 120 * M, exitAt: now - 100 * M, pnl: 5 }),
    trade({ at: now - 90 * M, exitAt: now - 80 * M, pnl: -2, kind: 'off-plan' }),
    trade({ at: now - 60 * M, exitAt: now - 60 * M, pnl: -1, kind: 'unlogged', lots: 0, side: null }),
  ];
  const b = brakeState(tr, now, 1000, DEFAULTS);
  assert.equal(b.tradesToday, 3); assert.equal(b.locked, true); assert.equal(b.lockReason, 'maxTrades');
  assert.equal(b.lockedUntil, U('2026-12-16T22:00:00'));
  assert.equal(b.pnlToday, 2);
});
test('2% daily loss locks until next 05:00 BKK', () => {
  const b = brakeState([trade({ at: now - 60 * M, exitAt: now - 50 * M, pnl: -20 })], now, 1000, DEFAULTS);
  assert.equal(b.lossTodayPct, 2); assert.equal(b.locked, true); assert.equal(b.lockReason, 'dailyLoss');
  assert.equal(b.lockedUntil, U('2026-12-16T22:00:00'));
});
test('a loss closed at 04:59 BKK belongs to the previous day', () => {
  const t0559 = U('2026-12-15T22:01:00');                       // 05:01 BKK
  const tr = [trade({ at: U('2026-12-15T21:30:00'), exitAt: U('2026-12-15T21:59:00'), pnl: -25 })];
  const b = brakeState(tr, t0559, 1000, DEFAULTS);
  assert.equal(b.pnlToday, 0); assert.equal(b.locked, false); assert.equal(b.tradesToday, 0);
  assert.equal(b.dayStart, U('2026-12-15T22:00:00'));
});
test('cooldown after one loss and longer pause after two in a row', () => {
  const one = brakeState([trade({ at: now - 30 * M, exitAt: now - 10 * M, pnl: -3 })], now, 1000, DEFAULTS);
  assert.equal(one.pausedUntil, now + 20 * M); assert.equal(one.lossStreak, 1); assert.equal(one.lastLossAt, now - 10 * M);
  const two = brakeState([
    trade({ at: now - 90 * M, exitAt: now - 70 * M, pnl: -3 }),
    trade({ at: now - 30 * M, exitAt: now - 10 * M, pnl: -3 })], now, 1000, DEFAULTS);
  assert.equal(two.lossStreak, 2); assert.equal(two.pausedUntil, now - 10 * M + 120 * M);
  const won = brakeState([
    trade({ at: now - 90 * M, exitAt: now - 70 * M, pnl: -3 }),
    trade({ at: now - 30 * M, exitAt: now - 10 * M, pnl: 4 })], now, 1000, DEFAULTS);
  assert.equal(won.lossStreak, 0); assert.equal(won.pausedUntil, null);
});
test('expired pause is null and open trades are counted', () => {
  const b = brakeState([
    trade({ at: now - 300 * M, exitAt: now - 200 * M, pnl: -3 }),
    trade({ at: now - 5 * M })], now, 1000, DEFAULTS);
  assert.equal(b.pausedUntil, null); assert.equal(b.openCount, 1); assert.equal(b.locked, false);
});
