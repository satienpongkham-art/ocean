import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS, withDefaults } from '../engine/config.js';
import { gate, checkManual } from '../engine/gate.js';
const now = 1_000_000_000_000, M = 60000;
const cand = { setup: 'trendPullback', side: 'buy', entryType: 'market', entry: 2000, sl: 1997, tp1: 2004.5, tp2: 2007.5, strength: 0.7, reason: 'x' };
const brake = { locked: false, lockReason: null, pausedUntil: null, openCount: 0 };
const frame = { allowedSide: 'buy', allowedSetups: ['trendPullback'], expiresAt: now + 60 * M, blackouts: [] };
const f = { atr15: 2, trend4h: 1 };
const ok = (o) => gate({ cand, lots: 0.03, brake, frame, f, now, cfg: DEFAULTS, ...o });
const failed = (r) => r.checks.filter(c => !c.ok).map(c => c.rule);

test('baseline passes every rule in order', () => {
  const r = ok({});
  assert.equal(r.approved, true);
  assert.deepEqual(r.checks.map(c => c.rule),
    ['locked', 'paused', 'maxOpen', 'frameSide', 'frameSetup', 'frameFresh', 'against4h', 'news', 'rr', 'slAtr', 'minLot']);
  assert.ok(r.checks.every(c => typeof c.detail === 'string' && c.detail.length > 0));
});
test('each rule rejects on its own', () => {
  const cases = [
    ['locked', { brake: { ...brake, locked: true, lockReason: 'dailyLoss' } }],
    ['paused', { brake: { ...brake, pausedUntil: now + 5 * M } }],
    ['maxOpen', { brake: { ...brake, openCount: 1 } }],
    ['frameSide', { frame: { ...frame, allowedSide: 'sell' } }],
    ['frameSetup', { frame: { ...frame, allowedSetups: ['breakout'] } }],
    ['frameFresh', { frame: { ...frame, expiresAt: now } }],
    ['against4h', { f: { ...f, trend4h: -1 } }],
    ['news', { frame: { ...frame, blackouts: [{ from: now - M, to: now + M, title: 'CPI' }] } }],
    ['rr', { cand: { ...cand, tp1: 2004 } }],
    ['slAtr', { cand: { ...cand, sl: 1999.5, tp1: 2001 } }],
    ['minLot', { lots: 0 }],
  ];
  for (const [rule, o] of cases) {
    const r = ok(o);
    assert.equal(r.approved, false, rule);
    assert.deepEqual(failed(r), [rule], rule);
  }
});
test('frame side none and both', () => {
  assert.deepEqual(failed(ok({ frame: { ...frame, allowedSide: 'none' } })), ['frameSide']);
  assert.equal(ok({ frame: { ...frame, allowedSide: 'both' } }).approved, true);
});
test('allowAgainst4h lets a counter-trend plan through', () => {
  const cfg = withDefaults({ brake: { allowAgainst4h: true } });
  assert.equal(gate({ cand, lots: 0.03, brake, frame, f: { ...f, trend4h: -1 }, now, cfg }).approved, true);
});
test('checkManual runs the 7 behaviour/frame rules only', () => {
  const r = checkManual({ side: 'buy', brake, frame, f, now, cfg: DEFAULTS });
  assert.equal(r.approved, true);
  assert.deepEqual(r.checks.map(c => c.rule), ['locked', 'paused', 'maxOpen', 'frameSide', 'frameFresh', 'against4h', 'news']);
  const n = checkManual({ side: 'buy', brake, frame: { ...frame, blackouts: [{ from: now - M, to: now + M, title: 'NFP' }] }, f, now, cfg: DEFAULTS });
  assert.deepEqual(failed(n), ['news']);
});
test('a pending order is rejected when its validity runs into a news blackout', () => {
  const stop = { ...cand, entryType: 'stop' };
  const news = (from) => ({ ...frame, blackouts: [{ from: now + from * M, to: now + (from + 60) * M, title: 'CPI' }] });
  assert.deepEqual(failed(ok({ cand: stop, frame: news(20) })), ['news']);
  assert.deepEqual(failed(ok({ cand: stop, frame: news(50) })), [], 'validity (45 min) ends before the blackout');
  assert.deepEqual(failed(ok({ frame: news(20) })), [], 'a market entry fills now');
});
