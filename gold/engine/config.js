// Gold Desk — default configuration (spec §6.5, plan Task 1). All values are user-editable later.
export const DEFAULTS = {
  symbol: 'XAUUSD', tzOffsetMin: 420, dayStartHour: 5, dayEndReminder: '23:00',
  equity: 1000, currency: 'USD', riskPct: 1, contractSize: 100, minLot: 0.01, lotStep: 0.01,
  spread: 0.30, slippage: 0.10, commissionPerLot: 0, brokerOffset: 0, reconcileTolerance: 1,
  brake: { maxTradesPerDay: 3, maxOpen: 1, cooldownAfterLossMin: 30, lossStreak: 2,
           lossStreakPauseMin: 120, dailyLossLockPct: 2, newsBlackoutMin: 30, allowAgainst4h: false },
  gate: { minRR: 1.5, slAtrMin: 0.5, slAtrMax: 4 },
  grade: { a: 0.6, b: 0.35 },            // initial; backtest CLI reports distribution for retuning
  plan: { validBars15m: 3 },
  setupParams: {
    trendPullback:   { slAtr: 1.5, tp1R: 1.5, tp2R: 2.5 },
    breakout:        { lookback: 20, slAtr: 1.2, tp1R: 1.5, tp2R: 2.5 },
    rangeFade:       { bbStd: 2, slAtr: 1.0, tp1R: 1.5, tp2R: 2.0 },
    sessionBreakout: { slAtr: 1.2, tp1R: 1.5, tp2R: 2.5 },
  },
  reward: { lr: 0.05, min: 0.2, max: 3 },
  perf: { window: 20, minN: 10, pauseExpectancyR: -0.1, maxAgeDays: 14 },
  regime: { highVolPct: 0.9, adxTrend: 20 },
  ai: { maxCallsPerDay: 150, offlineMin: 15 },   // Gemini budget per trading day; offline window after a failure
  slowEveryMin: 60, kTop: 1, lookback: 300, warmupBars5m: 3000, memoryCap: 2000,
};

function isPlainObject(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }

function merge(base, over) {
  const out = {};
  for (const k of Object.keys(base)) out[k] = isPlainObject(base[k]) ? merge(base[k], {}) : base[k];
  if (!isPlainObject(over)) return out;
  for (const k of Object.keys(over)) {
    out[k] = isPlainObject(over[k]) && isPlainObject(base[k]) ? merge(base[k], over[k]) : over[k];
  }
  return out;
}

export function withDefaults(partial) { return merge(DEFAULTS, partial || {}); }
