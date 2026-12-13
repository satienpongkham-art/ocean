import test from 'node:test'; import assert from 'node:assert/strict';
import { PARTS, PART_LABELS, createTrace, coverage } from '../engine/trace.js';
import { createBus } from '../engine/bus.js';

test('PARTS has the 26 taxonomy ids in order, unique, all labelled', () => {
  assert.equal(PARTS.length, 26);
  assert.equal(new Set(PARTS).size, 26);
  assert.deepEqual(PARTS.slice(0, 6), ['in.text', 'in.ohlcv', 'in.chart', 'in.kb', 'in.quant', 'in.backtest']);
  assert.deepEqual(PARTS.slice(-5), ['out.factors', 'out.signals', 'out.weights', 'out.orders', 'out.risk']);
  for (const p of PARTS) assert.equal(typeof PART_LABELS[p], 'string');
  assert.match(PART_LABELS.b3, /Debate/);
});
test('log rejects unknown parts and coverage counts every part', () => {
  const tr = createTrace(1000);
  assert.throws(() => tr.log('zz', 'x'));
  tr.log('b2', 'รวมคะแนน'); tr.log('b2', 'อีกรอบ'); tr.log('c5', 'regime');
  const cov = coverage(tr.entries);
  assert.equal(Object.keys(cov).length, 26);
  assert.equal(cov.b2, 2); assert.equal(cov.c5, 1); assert.equal(cov.a1, 0);
  assert.equal(tr.entries[0].at, 1000);
});
test('bus delivers direct messages and logs b1', () => {
  const tr = createTrace(0);
  const bus = createBus(tr);
  bus.post('risk', 'alpha', 'ATR สูง');
  assert.deepEqual(bus.inbox('alpha'), [{ from: 'risk', text: 'ATR สูง' }]);
  assert.deepEqual(bus.inbox('trader'), []);
  assert.equal(coverage(tr.entries).b1, 1);
});
