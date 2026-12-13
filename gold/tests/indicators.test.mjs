import test from 'node:test'; import assert from 'node:assert/strict';
import { sma, ema, rsi, atr, adx, bollinger, swings, levels, percentileRank } from '../engine/indicators.js';
import { synthetic } from '../engine/synthetic.js';
import { resample } from '../engine/candles.js';
const U = (s) => Date.parse(s + 'Z');
const close = (xs) => xs.map((c, i) => ({ t: i, o: c, h: c, l: c, c }));

test('sma', () => {
  const r = sma([1, 2, 3, 4], 2);
  assert.ok(Number.isNaN(r[0])); assert.deepEqual(r.slice(1), [1.5, 2.5, 3.5]);
});
test('ema seeded with sma', () => {
  const r = ema([1, 2, 3, 4, 5], 3);
  assert.ok(Number.isNaN(r[0]) && Number.isNaN(r[1])); assert.deepEqual(r.slice(2), [2, 3, 4]);
});
test('rsi of strictly rising closes is 100', () => {
  const r = rsi(Array.from({ length: 15 }, (_, i) => 100 + i), 14);
  assert.equal(r.length, 15); assert.equal(r[14], 100); assert.ok(Number.isNaN(r[13]));
});
test('atr of constant range is that range', () => {
  const bars = Array.from({ length: 30 }, (_, i) => ({ t: i, o: 100, h: 101, l: 99, c: 100 }));
  const r = atr(bars, 14);
  assert.equal(r[29], 2); assert.ok(Number.isNaN(r[12]));
});
test('bollinger of a flat series collapses to the mean', () => {
  const b = bollinger(Array(20).fill(2), 20, 2);
  assert.equal(b.mid[19], 2); assert.equal(b.upper[19], 2); assert.equal(b.lower[19], 2);
});
test('swings finds the vertex of a V', () => {
  const xs = [10, 9, 8, 7, 6, 5, 6, 7, 8, 9, 10];
  const s = swings(close(xs), 2, 2);
  assert.deepEqual(s.lows, [{ i: 5, price: 5 }]);
  assert.deepEqual(s.highs, []);
});
test('levels clusters swing prices', () => {
  // swing highs 100, 100.2, 110 and swing lows 95, 96 → 100 and 100.2 merge (tolerance 0.5)
  const xs = [95, 97, 100, 97, 95, 98, 100.2, 98, 96, 105, 110, 105, 100];
  const lv = levels(close(xs), 0.5);
  assert.deepEqual(lv.map(x => Math.round(x * 10) / 10), [95, 96, 100.1, 110]);
});
test('percentileRank', () => {
  assert.equal(percentileRank([1, 2, 3, 4], 3), 0.75);
  assert.equal(percentileRank([1, NaN, 3], 3), 1);
});
test('adx is high on a trending series', () => {
  const m5 = synthetic({ seed: 3, start: U('2026-12-14T00:00:00'), segments: [{ kind: 'up', days: 5 }] });
  const r = adx(resample(m5, 60), 14);
  assert.ok(r.at(-1) > 20, 'adx=' + r.at(-1));
});
