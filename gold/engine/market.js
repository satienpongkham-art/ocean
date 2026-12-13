// Market clock for XAUUSD (UTC). DST is ignored on purpose: broker hours shift ~1h in US summer.
const H = 3600000, DAY = 86400000;

export function isMarketOpen(t) {
  const d = new Date(t), wd = d.getUTCDay(), h = d.getUTCHours();
  if (wd === 6) return false;                 // Saturday
  if (wd === 5) return h < 21;                // Friday closes 21:00
  if (wd === 0) return h >= 22;               // Sunday opens 22:00
  return h !== 21;                            // Mon–Thu daily break 21:00–22:00
}

export function sessionOf(t) {
  const h = new Date(t).getUTCHours();
  if (h >= 23 || h < 7) return 'asia';
  if (h < 12) return 'london';
  if (h < 21) return 'ny';
  return 'off';
}

// UTC ms of the trading-day boundary (cfg.dayStartHour local time) at or before t.
export function dayStart(t, cfg) {
  const tz = cfg.tzOffsetMin * 60000;
  const local = t + tz;
  let start = Math.floor(local / DAY) * DAY + cfg.dayStartHour * H;
  if (local < start) start -= DAY;
  return start - tz;
}
