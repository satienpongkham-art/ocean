// Market clock for XAUUSD. Hours follow New York: open Sunday 18:00, close Friday 17:00, daily break 17:00–18:00 ET.
// That is 22:00/21:00 UTC in US daylight time and 23:00/22:00 UTC in winter. Sessions below stay on fixed UTC hours.
const H = 3600000, DAY = 86400000;

function nthSunday(y, month, n) {
  const first = new Date(Date.UTC(y, month, 1)).getUTCDay();
  return 1 + ((7 - first) % 7) + 7 * (n - 1);
}

// Hours New York is behind UTC: 4 in daylight time (2nd Sunday of March 07:00 UTC → 1st Sunday of November 06:00 UTC), else 5.
export function etOffsetHours(t) {
  const y = new Date(t).getUTCFullYear();
  const start = Date.UTC(y, 2, nthSunday(y, 2, 2), 7), end = Date.UTC(y, 10, nthSunday(y, 10, 1), 6);
  return t >= start && t < end ? 4 : 5;
}

export function isMarketOpen(t) {
  const e = new Date(t - etOffsetHours(t) * H), wd = e.getUTCDay(), h = e.getUTCHours();
  if (wd === 6) return false;                 // Saturday
  if (wd === 5) return h < 17;                // Friday closes 17:00 ET
  if (wd === 0) return h >= 18;               // Sunday opens 18:00 ET
  return h !== 17;                            // Mon–Thu daily break 17:00–18:00 ET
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
