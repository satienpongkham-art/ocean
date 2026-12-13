import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS } from '../engine/config.js';
import { synthetic } from '../engine/synthetic.js';
import { buildBars } from '../engine/candles.js';
import { computeFactors } from '../engine/factors.js';
import { SETUPS, detectCandidates } from '../engine/setups.js';
const U = (s) => Date.parse(s + 'Z');
const TYPE = { trendPullback: 'market', breakout: 'stop', rangeFade: 'limit', sessionBreakout: 'stop' };

const m5 = synthetic({ seed: 21, start: U('2026-08-03T00:00:00'), segments: [
  { kind: 'up', days: 15 }, { kind: 'range', days: 15 }, { kind: 'down', days: 15 },
  { kind: 'volatile', days: 5 }, { kind: 'range', days: 10 }] });

const all = [];
for (let i = DEFAULTS.warmupBars5m; i < m5.length; i += 12) {
  const now = m5[i].t + 3e5;
  const bars = buildBars(m5.slice(Math.max(0, i - 3600), i + 1), now);
  const f = computeFactors(bars, DEFAULTS);
  if (f) for (const c of detectCandidates(bars, f, DEFAULTS)) all.push(c);
}

test('candidates respect price ordering, types and bounds', () => {
  assert.ok(all.length > 0);
  for (const c of all) {
    assert.ok(SETUPS.includes(c.setup), c.setup);
    assert.equal(c.entryType, TYPE[c.setup], c.setup);
    if (c.side === 'buy') assert.ok(c.sl < c.entry && c.entry < c.tp1 && c.tp1 < c.tp2, JSON.stringify(c));
    else { assert.equal(c.side, 'sell'); assert.ok(c.sl > c.entry && c.entry > c.tp1 && c.tp1 > c.tp2, JSON.stringify(c)); }
    assert.ok(c.strength >= 0 && c.strength <= 1);
    assert.equal(typeof c.reason, 'string');
  }
});
test('every setup fires at least once over 60 days', () => {
  for (const s of SETUPS) assert.ok(all.some(c => c.setup === s), s + ' never fired');
});
test('at most one candidate per setup per step', () => {
  const bars = buildBars(m5.slice(0, DEFAULTS.warmupBars5m + 500), m5[DEFAULTS.warmupBars5m + 499].t + 3e5);
  const cs = detectCandidates(bars, computeFactors(bars, DEFAULTS), DEFAULTS);
  assert.equal(new Set(cs.map(c => c.setup)).size, cs.length);
});
test('no factors → no candidates', () => {
  assert.deepEqual(detectCandidates(null, null, DEFAULTS), []);
});
