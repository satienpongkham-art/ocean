// out.weights for a single instrument: lot size from % risk and SL distance.
export function positionSize(o) {
  const dist = Math.abs(o.entry - o.sl);
  if (!(dist > 0)) return { lots: 0, riskAmount: 0 };
  const budget = o.equity * o.riskPct / 100 * o.riskMult;
  const raw = budget / (dist * o.contractSize);
  let lots = Math.floor(raw / o.lotStep + 1e-9) * o.lotStep;
  lots = Math.round(lots * 100) / 100;
  if (lots < o.minLot) lots = 0;
  return { lots: lots, riskAmount: Math.round(lots * dist * o.contractSize * 100) / 100 };
}
