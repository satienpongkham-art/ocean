// a-4 Orchestration: which parts run this cycle, and when the slow layer is due.
import { isMarketOpen } from './market.js';

const MIN = 60000;
export const FAST_PARTS = ['a4', 'in.ohlcv', 'in.quant', 'out.factors', 'out.risk', 'in.text', 'in.chart', 'in.kb', 'c1',
  'b1', 'b2', 'a3', 'b4', 'out.weights', 'a1', 'out.orders', 'b5', 'out.signals', 'a5'];
export const SLOW_PARTS = ['a4', 'in.ohlcv', 'in.quant', 'c5', 'in.text', 'in.chart', 'in.kb', 'c1', 'b3', 'a3'];
const NIGHTLY_PARTS = ['a4', 'c1', 'c2', 'c3', 'c4', 'a2', 'in.backtest', 'out.risk'];

function newsWindow(calendar, now) {
  for (const e of calendar || []) {
    if (e.currency !== 'USD' || (e.impact !== 'high' && e.impact !== 'medium')) continue;
    if (e.t >= now - 60 * MIN && e.t <= now + 240 * MIN) return true;
  }
  return false;
}

export function planSteps(kind, o) {
  if (kind === 'nightly') return NIGHTLY_PARTS.slice();
  if (!isMarketOpen(o.now)) return [];
  if (kind === 'fast') {
    if (o.brake && o.brake.locked) return ['a4', 'in.ohlcv', 'in.quant', 'out.factors', 'out.risk'];
    return FAST_PARTS.slice();
  }
  return SLOW_PARTS.filter(function (p) {
    if (p === 'in.text') return newsWindow(o.calendar, o.now);
    if (p === 'b3') return !(o.brake && o.brake.locked && o.brake.lockReason === 'dailyLoss');
    return true;
  });
}

export function slowDue(lastSlowAt, now, calendar, cfg) {
  if (lastSlowAt === null || lastSlowAt === undefined) return true;
  if (now - lastSlowAt >= cfg.slowEveryMin * MIN) return true;
  for (const e of calendar || []) {
    if (e.impact !== 'high' || e.currency !== 'USD') continue;
    if (e.t > now && e.t - now <= 35 * MIN && lastSlowAt < e.t - 35 * MIN) return true;
    const since = now - e.t;
    if (since >= 5 * MIN && since <= 35 * MIN && lastSlowAt < e.t + 5 * MIN) return true;
  }
  return false;
}
