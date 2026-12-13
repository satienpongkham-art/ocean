// Day-end check: MT5 balance vs the sum of logged trades. A gap becomes an 'unlogged' trade.
export function reconcileDay(o) {
  const diff = Math.round((o.balance - o.prevBalance - o.loggedPnl) * 100) / 100;
  if (Math.abs(diff) <= o.cfg.reconcileTolerance) return { diff: diff, unlogged: null };
  return {
    diff: diff,
    unlogged: { id: 'u' + o.now, at: o.now, side: null, lots: 0, entry: null, sl: null, tp: null,
      exitAt: o.now, exitPrice: null, pnl: diff, planId: null, kind: 'unlogged' },
  };
}
