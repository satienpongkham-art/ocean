import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS } from '../engine/config.js';
import { debateStandIn } from '../engine/debate.js';
import { buildFrame } from '../engine/frame.js';
const U = (s) => Date.parse(s + 'Z');
const now = U('2026-12-15T10:00:00');
const v = (score, confidence, reason) => ({ agent: 'x', score, confidence, reason: reason || 'r' + score, source: 'rules' });
const deb = (verdict) => ({ verdict, longCase: [], shortCase: [], source: 'rules' });
const reg = (regime, trend4h) => ({ regime, adx: 25, atrPct: 0.5, trend4h: trend4h || 0 });
const votes = { news: v(0, 0), chart: v(0, 0.5) };
const frame = (regime, verdict, cal) => buildFrame({ regime: reg(regime), debate: deb(verdict), votes, calendar: cal || [], now, cfg: DEFAULTS, source: 'rules' });

test('debate stand-in thresholds and cases', () => {
  assert.equal(debateStandIn([v(0.16, 1)]).verdict, 'long');
  assert.equal(debateStandIn([v(0.10, 1)]).verdict, 'no-trade');
  assert.equal(debateStandIn([v(-0.16, 1)]).verdict, 'short');
  const d = debateStandIn([v(0.5, 1, 'ขึ้น'), v(-0.5, 0.2, 'ลง'), v(0.05, 1, 'กลาง')]);
  assert.deepEqual(d.longCase, ['ขึ้น']); assert.deepEqual(d.shortCase, ['ลง']); assert.equal(d.source, 'rules');
});
test('regime table: side, setups, riskMult', () => {
  const bull = frame('bull', 'long');
  assert.equal(bull.allowedSide, 'buy'); assert.equal(bull.riskMult, 1);
  assert.deepEqual(bull.allowedSetups, ['trendPullback', 'breakout', 'sessionBreakout']);
  const bear = frame('bear', 'short');
  assert.equal(bear.allowedSide, 'sell'); assert.deepEqual(bear.allowedSetups, ['trendPullback', 'breakout', 'sessionBreakout']);
  const range = frame('range', 'short');
  assert.equal(range.allowedSide, 'sell'); assert.deepEqual(range.allowedSetups, ['rangeFade', 'sessionBreakout']);
  const hv = frame('highvol', 'long');
  assert.equal(hv.allowedSide, 'buy'); assert.equal(hv.riskMult, 0.5); assert.deepEqual(hv.allowedSetups, ['trendPullback']);
});
test('debate narrows or vetoes the side', () => {
  assert.equal(frame('bull', 'no-trade').allowedSide, 'none');
  assert.equal(frame('range', 'no-trade').allowedSide, 'none');
  assert.equal(frame('bear', 'long').allowedSide, 'none');
  assert.equal(frame('bull', 'short').allowedSide, 'none');
  assert.equal(frame('range', 'long').allowedSide, 'buy');
});
test('blackouts, expiry, notes, source', () => {
  const cal = [
    { t: U('2026-12-15T13:30:00'), title: 'CPI', impact: 'high', currency: 'USD' },
    { t: U('2026-12-15T14:00:00'), title: 'ECB', impact: 'high', currency: 'EUR' },
    { t: U('2026-12-17T13:30:00'), title: 'NFP', impact: 'high', currency: 'USD' }];
  const f = frame('bull', 'long', cal);
  assert.deepEqual(f.blackouts, [{ from: U('2026-12-15T13:00:00'), to: U('2026-12-15T14:00:00'), title: 'CPI' }]);
  assert.equal(f.expiresAt, now + 2 * 60 * 60000);
  assert.equal(f.createdAt, now);
  assert.equal(f.source, 'rules');
  assert.ok(f.notes.length > 0 && f.notes.every(n => typeof n === 'string'));
  assert.ok(frame('bull', 'no-trade').notes.some(n => n.includes('ไม่เทรด')));
});
