import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS } from '../engine/config.js';
import { synthetic } from '../engine/synthetic.js';
import { createTrace, coverage } from '../engine/trace.js';
import { tuneSetup } from '../engine/tune.js';
const U = (s) => Date.parse(s + 'Z');
const S = synthetic({ seed: 41, start: U('2026-06-01T00:00:00'), segments: [{ kind: 'up', days: 14 }, { kind: 'range', days: 8 }, { kind: 'down', days: 14 }] });
const cur = DEFAULTS.setupParams.trendPullback;
const grid = [{ slAtr: 1.2, tp1R: 1.5, tp2R: 2.5 }, { slAtr: 2.0, tp1R: 1.8, tp2R: 3 }];
const trace = createTrace(0);
const r = tuneSetup({ m5: S, setup: 'trendPullback', grid, cfg: DEFAULTS, trace });

test('only the current params → not accepted, current kept', () => {
  const same = tuneSetup({ m5: S, setup: 'trendPullback', grid: [cur], cfg: DEFAULTS });
  assert.equal(same.accepted, false);
  assert.deepEqual(same.chosen, cur);
  assert.deepEqual(same.current, cur);
});
test('more than 12 param sets throws', () => {
  assert.throws(() => tuneSetup({ m5: S, setup: 'trendPullback', grid: Array.from({ length: 13 }, () => cur), cfg: DEFAULTS }));
});
test('iterations equal the grid length; acceptance follows the margin and sample rule', () => {
  assert.equal(r.iterations, 2);
  assert.equal(typeof r.testExpectancy.current, 'number'); assert.equal(typeof r.testExpectancy.chosen, 'number');
  if (r.accepted) {
    assert.ok(r.testExpectancy.chosen > r.testExpectancy.current + 0.05);
    assert.ok(r.trainBest.testN >= DEFAULTS.perf.minN);
    assert.deepEqual(r.chosen, r.trainBest.params);
  } else assert.deepEqual(r.chosen, cur);
});
test('logs a2 and in.backtest', () => {
  const cov = coverage(trace.entries);
  assert.ok(cov.a2 > 0); assert.ok(cov['in.backtest'] > 0);
});
test('deterministic', () => {
  assert.deepEqual(tuneSetup({ m5: S, setup: 'trendPullback', grid, cfg: DEFAULTS }), r);
});
