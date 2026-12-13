import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS } from '../engine/config.js';
import { synthetic } from '../engine/synthetic.js';
import { buildBars } from '../engine/candles.js';
import { computeFactors } from '../engine/factors.js';
import { detectRegime } from '../engine/regime.js';
const U = (s) => Date.parse(s + 'Z');

function factorsFor(segments, seed) {
  const m5 = synthetic({ seed: seed || 11, start: U('2026-09-07T00:00:00'), segments });
  return computeFactors(buildBars(m5, m5[m5.length - 1].t + 3e5), DEFAULTS);
}

test('up trend → bull', () => {
  const f = factorsFor([{ kind: 'up', days: 30 }]);
  const r = detectRegime(f, DEFAULTS);
  assert.equal(r.regime, 'bull', JSON.stringify(r)); assert.equal(r.trend4h, 1);
});
test('down trend → bear', () => {
  assert.equal(detectRegime(factorsFor([{ kind: 'down', days: 30 }]), DEFAULTS).regime, 'bear');
});
test('range → range', () => {
  assert.equal(detectRegime(factorsFor([{ kind: 'range', days: 30 }]), DEFAULTS).regime, 'range');
});
test('volatility burst after calm → highvol', () => {
  const r = detectRegime(factorsFor([{ kind: 'range', days: 28 }, { kind: 'volatile', days: 2 }]), DEFAULTS);
  assert.equal(r.regime, 'highvol', JSON.stringify(r));
});
test('too little history → null factors', () => {
  assert.equal(factorsFor([{ kind: 'up', days: 3 }]), null);
});
test('factors on 30 days are finite and complete', () => {
  const f = factorsFor([{ kind: 'up', days: 30 }]);
  for (const k of ['t', 'price', 'atr5', 'atr15', 'atr1h', 'atr4h', 'atrPct1h', 'ema20_15', 'ema50_15', 'rsi5', 'rsi15',
    'adx4h', 'trend4h', 'trend1h', 'bbUpper15', 'bbLower15', 'bbMid15', 'high20_15', 'low20_15']) {
    assert.ok(Number.isFinite(f[k]), k + '=' + f[k]);
  }
  assert.ok(['asia', 'london', 'ny', 'off'].includes(f.session));
  assert.ok(Array.isArray(f.levels));
  assert.ok(f.high20_15 >= f.low20_15);
});
