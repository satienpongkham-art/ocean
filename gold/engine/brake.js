// The brake: today's state derived from every trade the user made (on-plan, off-plan, unlogged).
import { dayStart } from './market.js';

const MIN = 60000, DAY = 86400000;

export function brakeState(trades, now, equity, cfg) {
  const start = dayStart(now, cfg), next = start + DAY, b = cfg.brake;
  let tradesToday = 0, openCount = 0, pnlToday = 0;
  const closedToday = [];
  for (const t of trades || []) {
    if (t.at >= start) tradesToday++;
    if (t.pnl === null && t.kind !== 'unlogged') openCount++;
    const exitAt = t.kind === 'unlogged' ? t.at : t.exitAt;
    if (t.pnl !== null && exitAt !== null && exitAt >= start && exitAt <= now) {
      pnlToday += t.pnl;
      closedToday.push({ exitAt: exitAt, pnl: t.pnl });
    }
  }
  closedToday.sort(function (x, y) { return y.exitAt - x.exitAt; });
  let lossStreak = 0;
  for (const c of closedToday) { if (c.pnl < 0) lossStreak++; else break; }
  let lastLossAt = null;
  for (const c of closedToday) if (c.pnl < 0) { lastLossAt = c.exitAt; break; }
  let pausedUntil = null;
  if (lastLossAt !== null) {
    let until = lastLossAt + b.cooldownAfterLossMin * MIN;
    if (lossStreak >= b.lossStreak) until = Math.max(until, lastLossAt + b.lossStreakPauseMin * MIN);
    if (until > now) pausedUntil = until;
  }
  pnlToday = Math.round(pnlToday * 100) / 100;
  const lossTodayPct = Math.round(Math.max(0, -pnlToday) / equity * 100 * 1e6) / 1e6;
  let lockReason = null;
  if (lossTodayPct >= b.dailyLossLockPct) lockReason = 'dailyLoss';
  else if (tradesToday >= b.maxTradesPerDay) lockReason = 'maxTrades';
  return {
    dayStart: start, tradesToday: tradesToday, openCount: openCount, pnlToday: pnlToday,
    lossTodayPct: lossTodayPct, lossStreak: lossStreak, lastLossAt: lastLossAt, pausedUntil: pausedUntil,
    locked: lockReason !== null, lockReason: lockReason, lockedUntil: lockReason !== null ? next : null,
  };
}
