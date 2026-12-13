import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS, withDefaults } from '../engine/config.js';
import { isMarketOpen, sessionOf, dayStart } from '../engine/market.js';
import { normalize, resample, closedOnly, buildBars, barsAt, resampleAll, TF_WINDOW } from '../engine/candles.js';
import { synthetic } from '../engine/synthetic.js';
const U = (s) => Date.parse(s + 'Z');

test('withDefaults deep-merges', () => {
  const c = withDefaults({ brake: { maxTradesPerDay: 5 } });
  assert.equal(c.brake.maxTradesPerDay, 5); assert.equal(c.brake.cooldownAfterLossMin, 30);
  assert.equal(DEFAULTS.brake.maxTradesPerDay, 3);
  assert.equal(c.setupParams.breakout.lookback, 20);
});
test('market hours', () => {
  // Winter (New York on EST, UTC−5): close Fri 22:00, open Sun 23:00, daily break 22:00–23:00 UTC.
  assert.equal(isMarketOpen(U('2026-12-11T21:55:00')), true);   // Fri
  assert.equal(isMarketOpen(U('2026-12-11T22:00:00')), false);
  assert.equal(isMarketOpen(U('2026-12-12T12:00:00')), false);  // Sat
  assert.equal(isMarketOpen(U('2026-12-13T22:59:00')), false);  // Sun
  assert.equal(isMarketOpen(U('2026-12-13T23:00:00')), true);
  assert.equal(isMarketOpen(U('2026-12-15T21:30:00')), true);   // Tue, still trading
  assert.equal(isMarketOpen(U('2026-12-15T22:30:00')), false);  // Tue break
  assert.equal(isMarketOpen(U('2026-12-15T23:00:00')), true);
  assert.equal(sessionOf(U('2026-12-15T08:00:00')), 'london');
  assert.equal(sessionOf(U('2026-12-15T13:00:00')), 'ny');
  assert.equal(sessionOf(U('2026-12-15T23:30:00')), 'asia');
  assert.equal(sessionOf(U('2026-12-15T21:30:00')), 'off');
});
test('dayStart is 05:00 Bangkok', () => {
  assert.equal(dayStart(U('2026-12-15T21:59:00'), DEFAULTS), U('2026-12-14T22:00:00')); // 04:59 BKK
  assert.equal(dayStart(U('2026-12-15T22:00:00'), DEFAULTS), U('2026-12-15T22:00:00')); // 05:00 BKK
  assert.equal(dayStart(U('2026-12-16T03:00:00'), DEFAULTS), U('2026-12-15T22:00:00')); // 10:00 BKK
});
test('normalize sorts and dedupes', () => {
  const a = { t: 2, o: 1, h: 1, l: 1, c: 1 }, b = { t: 1, o: 1, h: 1, l: 1, c: 1 }, b2 = { ...b, c: 9 };
  assert.deepEqual(normalize([a, b, b2, { t: 3, o: NaN, h: 1, l: 1, c: 1 }]).map(x => [x.t, x.c]), [[1, 9], [2, 1]]);
});
test('resample 15m OHLC and closedOnly', () => {
  const t0 = U('2026-12-15T10:00:00');
  const m5 = [0, 1, 2].map(i => ({ t: t0 + i * 3e5, o: 10 + i, h: 20 + i, l: 5 - i, c: 11 + i }));
  const [b] = resample(m5, 15);
  assert.deepEqual(b, { t: t0, o: 10, h: 22, l: 3, c: 13 });
  assert.equal(closedOnly([b], t0 + 14 * 6e4, 15).length, 0);
  assert.equal(closedOnly([b], t0 + 15 * 6e4, 15).length, 1);
});
test('resample does not bridge weekend', () => {
  const m5 = synthetic({ seed: 1, start: U('2026-12-10T00:00:00'), segments: [{ kind: 'range', days: 6 }] });
  const h4 = resample(m5, 240);
  assert.ok(h4.length > 10);
  for (const b of h4) assert.equal(isMarketOpen(b.t), true);
});
test('synthetic is deterministic and only in market hours', () => {
  const s = { seed: 7, start: U('2026-12-14T00:00:00'), segments: [{ kind: 'up', days: 3 }] };
  assert.deepEqual(synthetic(s), synthetic(s));
  const m5 = synthetic(s); assert.ok(m5.length > 700);
  assert.ok(m5.every(b => isMarketOpen(b.t) && b.h >= Math.max(b.o, b.c) && b.l <= Math.min(b.o, b.c)));
  assert.ok(m5.at(-1).c > m5[0].o);
});
test('buildBars keeps only closed bars per timeframe', () => {
  const m5 = synthetic({ seed: 2, start: U('2026-12-14T00:00:00'), segments: [{ kind: 'range', days: 2 }] });
  const last = m5[m5.length - 1];
  const bars = buildBars(m5, last.t + 3e5);
  assert.equal(bars.m5.length, TF_WINDOW.m5);
  assert.equal(bars.m5.at(-1).t, last.t);
  const now = last.t + 3e5;
  for (const [k, tf] of [['m15', 15], ['h1', 60], ['h4', 240]]) for (const b of bars[k]) assert.ok(b.t + tf * 6e4 <= now);
  assert.equal(buildBars(m5, last.t + 1).m5.at(-1).t, m5[m5.length - 2].t);
});
test('per-timeframe windows are the same from a 3600-bar slice and from the full series', () => {
  assert.deepEqual(TF_WINDOW, { m5: 300, m15: 300, h1: 240, h4: 60 });
  const m5 = synthetic({ seed: 4, start: U('2026-09-07T00:00:00'), segments: [{ kind: 'up', days: 40 }] });
  const series = resampleAll(m5);
  for (const i of [5000, 7000, m5.length - 1]) {
    const now = m5[i].t + 3e5;
    const live = buildBars(m5.slice(i - 3599, i + 1), now);
    const bt = barsAt(series, now);
    assert.deepEqual(live, bt, 'i=' + i);
    assert.equal(bt.h4.length, 60); assert.equal(bt.h1.length, 240);
  }
});
test('market hours follow New York daylight time', () => {
  // Summer (EDT, UTC−4): close Fri 21:00, open Sun 22:00, break 21:00–22:00 UTC.
  assert.equal(isMarketOpen(U('2026-07-10T20:55:00')), true);
  assert.equal(isMarketOpen(U('2026-07-10T21:00:00')), false);
  assert.equal(isMarketOpen(U('2026-07-12T21:59:00')), false);
  assert.equal(isMarketOpen(U('2026-07-12T22:00:00')), true);
  assert.equal(isMarketOpen(U('2026-07-14T21:30:00')), false);
  assert.equal(isMarketOpen(U('2026-07-14T22:30:00')), true);
  // 2026 switches: 8 March and 1 November.
  assert.equal(isMarketOpen(U('2026-10-26T21:30:00')), false);
  assert.equal(isMarketOpen(U('2026-11-02T21:30:00')), true);
  assert.equal(isMarketOpen(U('2026-03-06T21:30:00')), true);   // Fri before the switch: EST
  assert.equal(isMarketOpen(U('2026-03-09T21:30:00')), false);  // Mon after: EDT break
});
test('4H bars start at the New York daily open in both seasons', () => {
  const H = 3600000;
  for (const [start, off] of [['2026-07-13T00:00:00', 2], ['2026-12-14T00:00:00', 3]]) {
    const h4 = resample(synthetic({ seed: 3, start: U(start), segments: [{ kind: 'range', days: 3 }] }), 240);
    assert.ok(h4.length > 10);
    for (const b of h4) { assert.equal(((b.t % (4 * H)) + 4 * H) % (4 * H), off * H); assert.equal(isMarketOpen(b.t), true); }
  }
});
