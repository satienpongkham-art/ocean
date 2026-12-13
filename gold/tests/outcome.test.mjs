import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS } from '../engine/config.js';
import { trackOutcome, pnlOf } from '../engine/outcome.js';
import { reconcileDay } from '../engine/reconcile.js';
const U = (s) => Date.parse(s + 'Z');
const S = 300000;
const t0 = U('2026-12-15T10:00:00');
const bar = (i, o, h, l, c) => ({ t: t0 + i * S, o, h, l, c });
const near = (a, b) => Math.abs(a - b) < 1e-9;
const buy = { side: 'buy', entryType: 'market', entry: 2000, sl: 1997, tp1: 2004.5, tp2: 2007.5, createdAt: t0, validUntil: t0 + 45 * 60000, lots: 0.02 };
const sell = { ...buy, side: 'sell', sl: 2003, tp1: 1995.5, tp2: 1992.5 };

test('buy market hits TP1', () => {
  const o = trackOutcome(buy, [bar(0, 2000, 2001, 1999, 2000.5), bar(1, 2000.5, 2005, 2000, 2004)], DEFAULTS);
  assert.equal(o.status, 'tp'); assert.ok(near(o.fillPrice, 2000.4)); assert.equal(o.exitPrice, 2004.5);
  assert.ok(near(o.r, 4.1 / 3.4)); assert.equal(o.fillAt, t0); assert.equal(o.exitAt, t0 + 2 * S);
});
test('buy market hits SL with slippage', () => {
  const o = trackOutcome(buy, [bar(0, 2000, 2001, 1999, 2000.5), bar(1, 2000, 2000.2, 1996.5, 1996.8)], DEFAULTS);
  assert.equal(o.status, 'sl'); assert.ok(near(o.exitPrice, 1996.9)); assert.ok(o.r < -1 && o.r > -1.1);
});
test('SL and TP in the same bar counts as SL', () => {
  const o = trackOutcome(buy, [bar(0, 2000, 2001, 1999, 2000.5), bar(1, 2000, 2006, 1996, 2001)], DEFAULTS);
  assert.equal(o.status, 'sl');
});
test('the fill bar only checks SL', () => {
  const o = trackOutcome(buy, [bar(0, 2000, 2006, 1999, 2005)], DEFAULTS);
  assert.equal(o.status, 'open');
});
test('sell mirror uses the ask for exits', () => {
  const tp = trackOutcome(sell, [bar(0, 2000, 2001, 1999, 1999.5), bar(1, 1999.5, 1999.6, 1995.2, 1995.4)], DEFAULTS);
  assert.equal(tp.status, 'tp'); assert.ok(near(tp.fillPrice, 1999.9)); assert.equal(tp.exitPrice, 1995.5);
  const notYet = trackOutcome(sell, [bar(0, 2000, 2001, 1999, 1999.5), bar(1, 1999.5, 1999.6, 1995.3, 1995.4)], DEFAULTS);
  assert.equal(notYet.status, 'open');
  const sl = trackOutcome(sell, [bar(0, 2000, 2001, 1999, 1999.5), bar(1, 2001, 2002.8, 2000, 2002)], DEFAULTS);
  assert.equal(sl.status, 'sl'); assert.ok(near(sl.exitPrice, 2003.1));
});
test('limit that is never reached expires', () => {
  const lim = { ...buy, entryType: 'limit', entry: 1995, sl: 1992, tp1: 1999.5, tp2: 2002.5 };
  const bars = Array.from({ length: 12 }, (_, i) => bar(i, 2000, 2001, 1999, 2000));
  const o = trackOutcome(lim, bars, DEFAULTS);
  assert.equal(o.status, 'expired'); assert.equal(o.fillAt, null); assert.equal(o.r, null);
  assert.equal(trackOutcome(lim, bars.slice(0, 3), DEFAULTS).status, 'pending');
});
test('buy stop fills at the gap-adjusted price', () => {
  const stp = { ...buy, entryType: 'stop', entry: 2002, sl: 1999, tp1: 2006.5, tp2: 2009.5 };
  const o = trackOutcome(stp, [bar(0, 2000, 2001, 1999.5, 2000.5), bar(1, 2003, 2003.5, 2002.5, 2003)], DEFAULTS);
  assert.equal(o.status, 'open'); assert.ok(near(o.fillPrice, 2003.4));
});
test('gap through SL across a weekend exits at the gap open', () => {
  const fri = U('2026-12-11T20:50:00'), sun = U('2026-12-13T22:00:00');
  const p = { ...buy, createdAt: fri, validUntil: fri + 45 * 60000 };
  const o = trackOutcome(p, [{ t: fri, o: 2000, h: 2000.5, l: 1999, c: 2000 }, { t: fri + S, o: 2000, h: 2000.5, l: 1999.5, c: 2000 },
    { t: sun, o: 1990, h: 1991, l: 1989, c: 1990.5 }], DEFAULTS);
  assert.equal(o.status, 'sl'); assert.ok(near(o.exitPrice, 1989.9)); assert.ok(o.r < -1);
});
test('tp2Reached is informational after a TP1 exit', () => {
  const o = trackOutcome(buy, [bar(0, 2000, 2001, 1999, 2000.5), bar(1, 2000.5, 2005, 2000, 2004), bar(2, 2004, 2008, 2003, 2007)], DEFAULTS);
  assert.equal(o.status, 'tp'); assert.equal(o.tp2Reached, true);
});
test('pnlOf and reconcileDay', () => {
  assert.ok(near(pnlOf({ side: 'buy', lots: 0.02, fillPrice: 2000, exitPrice: 2005 }, DEFAULTS), 10));
  assert.ok(near(pnlOf({ side: 'sell', lots: 0.02, fillPrice: 2000, exitPrice: 2005 }, DEFAULTS), -10));
  const r = reconcileDay({ prevBalance: 1000, balance: 964.5, loggedPnl: 0, now: 7, cfg: DEFAULTS });
  assert.equal(r.diff, -35.5);
  assert.equal(r.unlogged.kind, 'unlogged'); assert.equal(r.unlogged.pnl, -35.5); assert.equal(r.unlogged.at, 7);
  assert.equal(r.unlogged.exitAt, 7); assert.equal(r.unlogged.lots, 0); assert.equal(r.unlogged.side, null);
  assert.equal(reconcileDay({ prevBalance: 1000, balance: 1012.6, loggedPnl: 12, now: 7, cfg: DEFAULTS }).unlogged, null);
});
