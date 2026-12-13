import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS } from '../engine/config.js';
import { synthetic } from '../engine/synthetic.js';
import { scoreCandidate, selectTop, gradeOf } from '../engine/select.js';
import { planSteps, slowDue } from '../engine/planner.js';
import { runSlowCycle } from '../engine/cycle.js';
import { coverage } from '../engine/trace.js';
const U = (s) => Date.parse(s + 'Z');
const M = 60000;
const open = U('2026-12-15T10:00:00');
const brake = { locked: false, lockReason: null };
const cand = (strength, side, id) => ({ setup: id || 's', side, strength });

test('scoreCandidate and selectTop', () => {
  assert.ok(Math.abs(scoreCandidate(cand(0.8, 'buy'), { score: 0.4 }) - 0.6) < 1e-9);
  assert.ok(Math.abs(scoreCandidate(cand(0.8, 'sell'), { score: 0.4 }) - 0.4) < 1e-9);
  const top = selectTop([cand(0.2, 'buy', 'a'), cand(0.9, 'buy', 'b'), cand(0.9, 'buy', 'c')], { score: 0 }, 2);
  assert.deepEqual(top.map(x => x.cand.setup), ['b', 'c']);
});
test('gradeOf', () => {
  assert.equal(gradeOf(0.7, true, true, DEFAULTS), 'A');
  assert.equal(gradeOf(0.7, true, false, DEFAULTS), 'B');
  assert.equal(gradeOf(0.4, true, true, DEFAULTS), 'B');
  assert.equal(gradeOf(0.2, true, true, DEFAULTS), 'C');
  assert.equal(gradeOf(0.9, false, true, DEFAULTS), 'C');
});
test('planSteps', () => {
  assert.deepEqual(planSteps('fast', { now: U('2026-12-12T12:00:00'), brake, calendar: [], cfg: DEFAULTS }), []);
  assert.ok(planSteps('nightly', { now: U('2026-12-12T12:00:00'), brake, calendar: [], cfg: DEFAULTS }).includes('c3'));
  assert.deepEqual(planSteps('fast', { now: open, brake: { locked: true, lockReason: 'maxTrades' }, calendar: [], cfg: DEFAULTS }),
    ['a4', 'in.ohlcv', 'in.quant', 'out.factors', 'out.risk']);
  const fast = planSteps('fast', { now: open, brake, calendar: [], cfg: DEFAULTS });
  for (const p of ['a1', 'a3', 'b2', 'b4', 'b5', 'out.orders']) assert.ok(fast.includes(p), p);
  const cpi = [{ t: open + 120 * M, title: 'CPI', impact: 'high', currency: 'USD' }];
  assert.ok(planSteps('slow', { now: open, brake, calendar: cpi, cfg: DEFAULTS }).includes('in.text'));
  assert.ok(!planSteps('slow', { now: open, brake, calendar: [], cfg: DEFAULTS }).includes('in.text'));
  assert.ok(planSteps('slow', { now: open, brake, calendar: [], cfg: DEFAULTS }).includes('b3'));
  assert.ok(!planSteps('slow', { now: open, brake: { locked: true, lockReason: 'dailyLoss' }, calendar: [], cfg: DEFAULTS }).includes('b3'));
  assert.deepEqual(planSteps('nightly', { now: open, brake, calendar: [], cfg: DEFAULTS }), ['a4', 'c1', 'c2', 'c3', 'c4', 'a2', 'in.backtest', 'out.risk']);
});
test('slowDue: hourly, before news, after news', () => {
  assert.equal(slowDue(null, open, [], DEFAULTS), true);
  assert.equal(slowDue(open - 59 * M, open, [], DEFAULTS), false);
  assert.equal(slowDue(open - 60 * M, open, [], DEFAULTS), true);
  const ev = [{ t: open + 30 * M, title: 'CPI', impact: 'high', currency: 'USD' }];
  assert.equal(slowDue(open - 10 * M, open, ev, DEFAULTS), true);
  assert.equal(slowDue(open - 2 * M, open, ev, DEFAULTS), false);
  const past = [{ t: open - 10 * M, title: 'CPI', impact: 'high', currency: 'USD' }];
  assert.equal(slowDue(open - 20 * M, open, past, DEFAULTS), true);
  assert.equal(slowDue(open - 3 * M, open, past, DEFAULTS), false);
});

const up = synthetic({ seed: 11, start: U('2026-09-07T00:00:00'), segments: [{ kind: 'up', days: 30 }] });
const nowUp = up[up.length - 1].t + 3e5;
const base = { m5: up, now: nowUp, calendar: [], memory: [], trades: [], equity: 1000, cfg: DEFAULTS };

test('slow cycle on an up-trend frames Buy from rules', () => {
  const r = runSlowCycle(base);
  assert.equal(r.status, 'ok'); assert.equal(r.regime.regime, 'bull');
  assert.equal(r.frame.allowedSide, 'buy'); assert.equal(r.frame.source, 'rules');
  const cov = coverage(r.trace.entries);
  for (const p of ['a4', 'in.ohlcv', 'in.quant', 'c5', 'in.chart', 'in.kb', 'c1', 'b3', 'a3']) assert.ok(cov[p] > 0, p);
});
test('AI debate veto is honoured and marks the frame as AI', () => {
  const r = runSlowCycle({ ...base, ai: { debate: { verdict: 'no-trade', longCase: [], shortCase: ['ข่าวแรง'], source: 'ai' } } });
  assert.equal(r.frame.allowedSide, 'none'); assert.equal(r.frame.source, 'ai');
});
test('slow cycle needs history and an open market', () => {
  assert.equal(runSlowCycle({ ...base, m5: up.slice(0, 800), now: up[799].t + 3e5 }).status, 'insufficient-data');
  assert.equal(runSlowCycle({ ...base, now: U('2026-10-10T12:00:00') }).status, 'closed');
});
