// c-5 Regime: bull / bear / range / highvol from 4H trend + ADX and the 1H ATR percentile.
export function detectRegime(f, cfg) {
  const base = { adx: f.adx4h, atrPct: f.atrPct1h, trend4h: f.trend4h };
  let regime = 'range';
  if (f.atrPct1h >= cfg.regime.highVolPct) regime = 'highvol';
  else if (f.adx4h >= cfg.regime.adxTrend && f.trend4h === 1) regime = 'bull';
  else if (f.adx4h >= cfg.regime.adxTrend && f.trend4h === -1) regime = 'bear';
  return { regime: regime, adx: base.adx, atrPct: base.atrPct, trend4h: base.trend4h };
}
