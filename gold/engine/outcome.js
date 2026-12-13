// Paper/real outcome tracking from 5m bid candles. Conservative: SL wins ties, gaps fill at the open.
const BAR = 300000;

export function pnlOf(t, cfg) {
  const dir = t.side === 'buy' ? 1 : -1;
  return (t.exitPrice - t.fillPrice) * dir * t.lots * cfg.contractSize - (cfg.commissionPerLot || 0) * t.lots;
}

function fillOf(p, b, s, g) {
  const buy = p.side === 'buy';
  if (p.entryType === 'market') return buy ? b.o + s + g : b.o - g;
  if (p.entryType === 'limit') {
    if (buy) return b.l <= p.entry - s ? p.entry : null;
    return b.h >= p.entry ? p.entry : null;
  }
  if (buy) return b.h >= p.entry - s ? Math.max(p.entry, b.o + s) + g : null;
  return b.l <= p.entry ? Math.min(p.entry, b.o) - g : null;
}

function slExit(p, b, s, g) {
  if (p.side === 'buy') return b.l <= p.sl ? Math.min(p.sl, b.o) - g : null;
  return b.h + s >= p.sl ? Math.max(p.sl, b.o + s) + g : null;
}

function tpHit(p, b, s, level) {
  return p.side === 'buy' ? b.h >= level : b.l + s <= level;
}

export function trackOutcome(plan, m5After, cfg) {
  const s = cfg.spread, g = cfg.slippage, dir = plan.side === 'buy' ? 1 : -1;
  const out = { status: 'pending', fillAt: null, fillPrice: null, exitAt: null, exitPrice: null, r: null, tp2Reached: false };
  let i = 0;
  const bars = (m5After || []).filter(function (b) { return b.t >= plan.createdAt; });
  for (; i < bars.length; i++) {
    const b = bars[i];
    if (plan.entryType !== 'market' && b.t >= plan.validUntil) { out.status = 'expired'; return out; }
    const fp = fillOf(plan, b, s, g);
    if (fp === null) continue;
    out.status = 'open'; out.fillAt = b.t; out.fillPrice = fp;
    const x = slExit(plan, b, s, g);
    if (x !== null) return close(out, plan, 'sl', x, b.t + BAR, dir);
    i++;
    break;
  }
  if (out.status !== 'open') return out;
  for (; i < bars.length; i++) {
    const b = bars[i];
    const x = slExit(plan, b, s, g);
    if (x !== null) return close(out, plan, 'sl', x, b.t + BAR, dir);
    if (tpHit(plan, b, s, plan.tp1)) {
      close(out, plan, 'tp', plan.tp1, b.t + BAR, dir);
      if (tpHit(plan, b, s, plan.tp2)) { out.tp2Reached = true; return out; }
      for (let j = i + 1; j < bars.length; j++) {
        if (slExit(plan, bars[j], s, g) !== null) break;
        if (tpHit(plan, bars[j], s, plan.tp2)) { out.tp2Reached = true; break; }
      }
      return out;
    }
  }
  return out;
}

function close(out, plan, status, price, at, dir) {
  out.status = status; out.exitPrice = price; out.exitAt = at;
  out.r = dir * (price - out.fillPrice) / Math.abs(out.fillPrice - plan.sl);
  return out;
}
