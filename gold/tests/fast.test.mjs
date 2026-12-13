import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS } from '../engine/config.js';
import { synthetic } from '../engine/synthetic.js';
import { runSlowCycle, runFastCycle } from '../engine/cycle.js';
import { slowDue } from '../engine/planner.js';
import { coverage } from '../engine/trace.js';
const U = (s) => Date.parse(s + 'Z');

const up = synthetic({ seed: 11, start: U('2026-09-07T00:00:00'), segments: [{ kind: 'up', days: 40 }] });
const ctx = (i, extra) => ({ m5: up.slice(Math.max(0, i - 3600), i + 1), now: up[i].t + 3e5, trades: [], equity: 1000, cfg: DEFAULTS,
  memory: [], weights: {}, setupHealth: {}, calendar: [], ...extra });

test('too little history → insufficient-data without NaN', () => {
  const r = runFastCycle({ ...ctx(1000), m5: up.slice(0, 1001), frame: null });
  assert.equal(r.status, 'insufficient-data');
  assert.equal(r.plan, null);
  assert.doesNotMatch(JSON.stringify(r), /NaN/);
  assert.equal(r.factors, undefined);
});
test('locked brake → locked, no plan', () => {
  const i = 5000, c = ctx(i);
  const frame = runSlowCycle(c).frame;
  const trades = [1, 2, 3].map(k => ({ id: 'x' + k, at: c.now - k * 6e4, side: 'buy', lots: 0.01, entry: 1, sl: 0, tp: 2,
    exitAt: c.now - k * 3e4, exitPrice: 1, pnl: 1, planId: null, kind: 'off-plan' }));
  const r = runFastCycle({ ...c, frame, trades });
  assert.equal(r.status, 'locked'); assert.equal(r.plan, null); assert.equal(r.brake.lockReason, 'maxTrades');
});

const plans = [];
let frameNone = 0;
for (let i = DEFAULTS.warmupBars5m; i < up.length; i += 12) {
  const c = ctx(i);
  const slow = runSlowCycle(c);
  if (slow.status !== 'ok') continue;
  const r = runFastCycle({ ...c, frame: slow.frame });
  if (r.plan) plans.push(r);
  const n = runFastCycle({ ...c, frame: { ...slow.frame, allowedSide: 'none' } });
  if (n.plan && n.plan.grade !== 'C') frameNone++;
}

test('an up-trend produces plans with real sizes or a minLot rejection', () => {
  assert.ok(plans.length > 0);
  for (const r of plans) {
    const p = r.plan;
    assert.ok(p.lots > 0 || (p.grade === 'C' && r.gate.checks.some(c => c.rule === 'minLot' && !c.ok)));
    assert.ok(p.validUntil > p.createdAt); assert.ok(Array.isArray(p.explanation) && p.explanation.length > 0);
    assert.equal(p.id, 'p' + p.createdAt);
    if (p.grade === 'A') { assert.equal(r.gate.approved, true); assert.equal(p.side, 'buy'); }
  }
});
test('a frame of none never yields more than grade C', () => {
  assert.equal(frameNone, 0);
});
test('one trading day covers every fast and slow part', () => {
  const vol = synthetic({ seed: 5, start: U('2026-09-07T00:00:00'), segments: [{ kind: 'up', days: 30 }, { kind: 'volatile', days: 1 }] });
  const end = vol.length - 1, startI = end - 276;
  const cpiT = vol[startI + 140].t;
  const calendar = [{ t: cpiT, title: 'CPI', impact: 'high', currency: 'USD' }];
  const entries = [];
  let frame = null, last = null;
  for (let i = startI; i <= end; i++) {
    const c = { m5: vol.slice(Math.max(0, i - 3600), i + 1), now: vol[i].t + 3e5, trades: [], equity: 1000, cfg: DEFAULTS,
      memory: [], weights: {}, setupHealth: {}, calendar };
    if (slowDue(last, c.now, calendar, DEFAULTS)) {
      const s = runSlowCycle(c);
      entries.push(...s.trace.entries);
      if (s.status === 'ok') { frame = s.frame; last = c.now; }
    }
    if (frame) entries.push(...runFastCycle({ ...c, frame }).trace.entries);
  }
  const cov = coverage(entries);
  for (const p of ['in.text', 'in.ohlcv', 'in.chart', 'in.kb', 'in.quant', 'a1', 'a3', 'a4', 'a5', 'b1', 'b2', 'b3', 'b4', 'b5',
    'c1', 'c5', 'out.factors', 'out.signals', 'out.weights', 'out.orders', 'out.risk']) assert.ok(cov[p] > 0, p);
});
test('kb recall ignores entries without an outcome', () => {
  const i = 5000, c = ctx(i);
  const slow = runSlowCycle(c);
  const sit = { regime: slow.frame.regime, session: slow.factors.session, setup: 'breakout', side: 'buy' };
  const memory = [{ id: 'o1', at: c.now - 864e5, kind: 'outcome', situation: sit, text: 'TP', r: 1.5 }];
  for (let k = 0; k < 6; k++) memory.push({ id: 's' + k, at: c.now - k * 6e4, kind: 'signal', situation: sit, text: 'sig', r: null });
  const r = runFastCycle({ ...c, frame: slow.frame, memory });
  const kb = r.votes.find(v => v.agent === 'kb');
  assert.ok(kb.confidence > 0, kb.reason);
});
