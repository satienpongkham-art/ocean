import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS } from '../engine/config.js';
import { synthetic } from '../engine/synthetic.js';
import { buildBars } from '../engine/candles.js';
import { computeFactors } from '../engine/factors.js';
import { trendAnalyst, momentumAnalyst, structureAnalyst, newsStandIn, chartStandIn, kbAnalyst } from '../engine/analysts.js';
import { aggregate } from '../engine/aggregate.js';
const U = (s) => Date.parse(s + 'Z');

function ctx(kind) {
  const m5 = synthetic({ seed: 11, start: U('2026-09-07T00:00:00'), segments: [{ kind, days: 30 }] });
  const bars = buildBars(m5, m5[m5.length - 1].t + 3e5);
  return { bars, f: computeFactors(bars, DEFAULTS) };
}
const inRange = (v) => v.score >= -1 && v.score <= 1 && v.confidence >= 0 && v.confidence <= 1 && v.source === 'rules';

test('every analyst returns a bounded rules vote', () => {
  const { bars, f } = ctx('up');
  const votes = [trendAnalyst(f), momentumAnalyst(f), structureAnalyst(f),
    newsStandIn([], f.t, DEFAULTS), chartStandIn(bars), kbAnalyst([])];
  for (const v of votes) { assert.ok(inRange(v), JSON.stringify(v)); assert.equal(typeof v.reason, 'string'); }
  assert.deepEqual(votes.map(v => v.agent), ['trend', 'momentum', 'structure', 'news', 'chart', 'kb']);
});
test('trend analyst follows the trend', () => {
  assert.ok(trendAnalyst(ctx('up').f).score > 0);
  assert.ok(trendAnalyst(ctx('down').f).score < 0);
});
test('news stand-in flags a nearby high-impact USD event', () => {
  const now = U('2026-12-15T13:10:00');
  const cal = [{ t: U('2026-12-15T13:30:00'), title: 'CPI', impact: 'high', currency: 'USD' }];
  const near = newsStandIn(cal, now, DEFAULTS);
  assert.equal(near.confidence, 1); assert.equal(near.score, 0); assert.match(near.reason, /CPI/);
  assert.equal(newsStandIn(cal, now - 3 * 3600e3, DEFAULTS).confidence, 0);
  assert.equal(newsStandIn([{ ...cal[0], currency: 'EUR' }], now, DEFAULTS).confidence, 0);
});
test('kb analyst averages past R of similar situations', () => {
  const v = kbAnalyst([{ r: 1 }, { r: 1 }, { r: null }, { r: -0.5 }]);
  assert.equal(v.score, 0.25); assert.equal(v.confidence, 0.3);
});
test('aggregate weights score by weight × confidence', () => {
  const a = aggregate([{ agent: 'a', score: 1, confidence: 1 }, { agent: 'b', score: -1, confidence: 1 }], { a: 3, b: 1 });
  assert.equal(a.score, 0.5);
  assert.equal(a.breakdown.length, 2);
  assert.equal(aggregate([{ agent: 'a', score: 1, confidence: 0 }], {}).score, 0);
  assert.equal(aggregate([{ agent: 'a', score: 1, confidence: 0.5 }], {}).confidence, 0.5);
});
test('kb analyst reads outcomes in the direction of their trade', () => {
  const sell = (r) => ({ r, situation: { regime: 'bear', session: 'ny', setup: 'breakout', side: 'sell' } });
  assert.ok(kbAnalyst([sell(1), sell(1)]).score < 0, 'winning sells are bearish evidence');
  assert.ok(kbAnalyst([sell(-1)]).score > 0, 'a losing sell is bullish evidence');
});
