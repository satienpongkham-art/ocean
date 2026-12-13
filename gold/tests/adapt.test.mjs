import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS } from '../engine/config.js';
import { updateWeights, rewardRecords } from '../engine/reward.js';
import { metrics, pearson, setupHealth } from '../engine/performance.js';
const near = (a, b, e) => Math.abs(a - b) < (e || 1e-9);
const v = (agent, score, confidence) => ({ agent, score, confidence });

test('metrics on a small R series', () => {
  const m = metrics([1, -1, 2, -1]);
  assert.equal(m.n, 4); assert.equal(m.winRate, 0.5); assert.equal(m.expectancy, 0.25); assert.equal(m.sumR, 1);
  assert.equal(m.maxDrawdownR, 1); assert.equal(m.profitFactor, 1.5); assert.ok(near(m.sharpe, 0.25 / 1.5));
  assert.equal(metrics([]).n, 0); assert.equal(metrics([]).sharpe, 0); assert.equal(metrics([1]).sharpe, 0);
  assert.equal(metrics([1, 2]).profitFactor, Infinity); assert.equal(metrics([-1, -2]).profitFactor, 0);
});
test('pearson', () => {
  assert.ok(near(pearson([1, 2, 3], [2, 4, 6]), 1));
  assert.ok(near(pearson([1, 2, 3], [6, 4, 2]), -1));
  assert.equal(pearson([1, 1, 1], [1, 2, 3]), 0);
});
test('reward raises agreeing analysts, lowers disagreeing, clamps, ignores r=0', () => {
  const w = updateWeights({}, [{ votes: [v('trend', 1, 1), v('momentum', -1, 1), v('news', 0.5, 0)], r: 2 }], DEFAULTS);
  assert.ok(near(w.trend, Math.exp(0.05))); assert.ok(near(w.momentum, Math.exp(-0.05))); assert.equal(w.news, 1);
  const zero = updateWeights({ trend: 1.3 }, [{ votes: [v('trend', 1, 1)], r: 0 }], DEFAULTS);
  assert.equal(zero.trend, 1.3);
  const many = Array.from({ length: 200 }, () => ({ votes: [v('trend', 1, 1), v('chart', 1, 1)], r: -1 }));
  const low = updateWeights({ chart: 1 }, many, DEFAULTS);
  assert.equal(low.trend, 0.2); assert.equal(low.chart, 0.2);
  const up = updateWeights({}, Array.from({ length: 400 }, () => ({ votes: [v('trend', 1, 1)], r: 1 })), DEFAULTS);
  assert.equal(up.trend, 3);
  const input = { trend: 1 }; updateWeights(input, [{ votes: [v('trend', 1, 1)], r: 1 }], DEFAULTS);
  assert.equal(input.trend, 1, 'input not mutated');
});
test('setupHealth pauses only with enough poor recent trades', () => {
  const recs = [
    ...Array.from({ length: 12 }, (_, i) => ({ setup: 'breakout', r: -0.5, at: i })),
    ...Array.from({ length: 5 }, (_, i) => ({ setup: 'rangeFade', r: -1, at: i })),
    ...Array.from({ length: 30 }, (_, i) => ({ setup: 'trendPullback', r: i < 10 ? -1 : 0.5, at: i })),
  ];
  const h = setupHealth(recs, DEFAULTS);
  assert.equal(h.breakout, 'paused'); assert.equal(h.rangeFade, 'active'); assert.equal(h.trendPullback, 'active');
});
test('a setup pause lifts once its losing records age out', () => {
  const DAY = 864e5, now = 100 * DAY;
  const recs = (ageDays) => Array.from({ length: 12 }, (_, i) => ({ setup: 'breakout', r: -0.5, at: now - ageDays * DAY + i }));
  assert.equal(setupHealth(recs(1), DEFAULTS, now).breakout, 'paused');
  assert.notEqual(setupHealth(recs(DEFAULTS.perf.maxAgeDays + 1), DEFAULTS, now).breakout, 'paused');
  assert.equal(setupHealth(recs(DEFAULTS.perf.maxAgeDays + 1), DEFAULTS).breakout, 'paused', 'no now → no ageing');
});
test('rewardRecords orients votes to the trade side and skips unresolved or vote-less records', () => {
  const recs = rewardRecords([
    { plan: { side: 'sell' }, votes: [v('trend', 0.8, 1)], outcome: { r: -1 } },
    { plan: { side: 'buy' }, votes: [v('trend', 0.5, 0.5)], outcome: { r: 2 } },
    { plan: { side: 'buy' }, votes: [v('trend', 1, 1)], outcome: { r: null } },
    { plan: { side: 'buy' }, outcome: { r: 1 } },
  ]);
  assert.equal(recs.length, 2);
  assert.equal(recs[0].votes[0].score, -0.8); assert.equal(recs[0].r, -1);
  assert.equal(recs[1].votes[0].score, 0.5);
  assert.ok(updateWeights({}, recs.slice(0, 1), DEFAULTS).trend > 1, 'a bullish vote against a losing sell was right');
});
