import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS, withDefaults } from '../engine/config.js';
import { synthetic } from '../engine/synthetic.js';
import { dayStart } from '../engine/market.js';
import { PARTS } from '../engine/trace.js';
import { runBacktest, runAblation, MINIMAL_PARTS, NEUTRAL } from '../engine/backtest.js';
const U = (s) => Date.parse(s + 'Z');
const SEGS = [{ kind: 'up', days: 12 }, { kind: 'range', days: 10 }, { kind: 'down', days: 10 }, { kind: 'volatile', days: 3 }, { kind: 'range', days: 5 }];
const S = synthetic({ seed: 31, start: U('2026-06-01T00:00:00'), segments: SEGS });
const full = runBacktest({ m5: S, cfg: DEFAULTS });

test('results are consistent and the equity curve adds up', () => {
  assert.equal(full.metrics.n, full.trades.length);
  assert.ok(full.trades.length > 0, 'no trades');
  const sum = full.trades.reduce((a, t) => a + t.pnl, 0);
  assert.ok(Math.abs(full.equityCurve.at(-1).equity - (DEFAULTS.equity + sum)) < 1e-6);
  assert.equal(full.equityCurve[0].equity, DEFAULTS.equity);
  for (const t of full.trades) { assert.equal(t.kind, 'on-plan'); assert.ok(typeof t.r === 'number'); assert.ok(t.exitAt > t.at); }
  assert.ok(full.gradeCounts.A + full.gradeCounts.B + full.gradeCounts.C > 0);
});
test('assumptions are stated', () => {
  assert.ok(full.assumptions.includes('ส่วนที่ใช้ AI ถูกแทนด้วยกฎใน backtest'));
  assert.ok(full.assumptions.includes('ผู้ใช้เข้าทุกสัญญาณเกรด A ที่ผ่าน Gate'));
  assert.ok(full.assumptions.includes('ต้นทุน: spread 0.3, slippage 0.1, ค่าคอม 0/lot'));
});
test('deterministic', () => {
  assert.deepEqual(JSON.stringify(runBacktest({ m5: S, cfg: DEFAULTS }).trades), JSON.stringify(full.trades));
});
test('no lookahead: changing the future does not change the past', () => {
  const k = Math.floor(S.length * 0.75), cut = S[k].t;
  const tail = synthetic({ seed: 99, start: S[k + 1].t, base: S[k].c, segments: [{ kind: 'volatile', days: 15 }] })
    .filter(b => b.t > cut).slice(0, S.length - k - 1);
  const S2 = S.slice(0, k + 1).concat(tail);
  const alt = runBacktest({ m5: S2, cfg: DEFAULTS });
  const before = (r) => JSON.stringify(r.trades.filter(t => t.exitAt <= cut));
  assert.ok(full.trades.some(t => t.exitAt <= cut));
  assert.equal(before(alt), before(full));
});
test('the brake caps trades per day', () => {
  const one = runBacktest({ m5: S, cfg: withDefaults({ brake: { maxTradesPerDay: 1 } }) });
  const per = {};
  for (const t of one.trades) { const d = dayStart(t.at, DEFAULTS); per[d] = (per[d] || 0) + 1; }
  assert.ok(Object.values(per).every(n => n <= 1));
});
test('minimal run covers its parts; NEUTRAL documents every optional part', () => {
  const min = runBacktest({ m5: S, cfg: DEFAULTS, parts: new Set(MINIMAL_PARTS) });
  for (const p of MINIMAL_PARTS) assert.ok(min.coverage[p] > 0, p);
  for (const p of PARTS) if (!MINIMAL_PARTS.includes(p) && !p.startsWith('out.')) assert.equal(min.coverage[p], 0, p);
  for (const p of ['in.text', 'in.chart', 'in.kb', 'a3', 'a4', 'a5', 'b1', 'b2', 'b3', 'b4', 'b5', 'c1', 'c2', 'c3', 'c4', 'c5'])
    assert.equal(typeof NEUTRAL[p], 'string', p);
});
test('ablation compares full and minimal', () => {
  const ab = runAblation({ m5: S, cfg: DEFAULTS, extraParts: ['b3'] });
  for (const k of ['full', 'minimal']) assert.equal(typeof ab[k].metrics.expectancy, 'number');
  assert.equal(typeof ab.perPart.b3.metrics.n, 'number');
});
test('60 days run in under 30 seconds', () => {
  const big = synthetic({ seed: 32, start: U('2026-06-01T00:00:00'), segments: [...SEGS, { kind: 'up', days: 20 }] });
  const t = performance.now();
  runBacktest({ m5: big, cfg: DEFAULTS });
  assert.ok(performance.now() - t < 30000);
});
