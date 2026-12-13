// Top of the hierarchy (a-3): 4H/1H regime + debate → the frame the fast layer must respect.
const TABLE = {
  bull:    { side: 'buy',  setups: ['trendPullback', 'breakout', 'sessionBreakout'], riskMult: 1 },
  bear:    { side: 'sell', setups: ['trendPullback', 'breakout', 'sessionBreakout'], riskMult: 1 },
  range:   { side: 'both', setups: ['rangeFade', 'sessionBreakout'], riskMult: 1 },
  highvol: { side: 'both', setups: ['trendPullback'], riskMult: 0.5 },
};
const REGIME_TH = { bull: 'ขาขึ้น', bear: 'ขาลง', range: 'ไซด์เวย์', highvol: 'ผันผวนสูง' };

function narrow(base, verdict) {
  if (verdict === 'no-trade') return 'none';
  if (verdict === 'long') return base === 'buy' || base === 'both' ? 'buy' : 'none';
  if (verdict === 'short') return base === 'sell' || base === 'both' ? 'sell' : 'none';
  return base;
}

export function buildFrame(o) {
  const row = TABLE[o.regime.regime];
  const side = narrow(row.side, o.debate.verdict);
  const win = o.cfg.brake.newsBlackoutMin * 60000, horizon = o.now + 24 * 3600000;
  const blackouts = [];
  for (const e of o.calendar || []) {
    if (e.impact === 'high' && e.currency === 'USD' && e.t + win >= o.now && e.t <= horizon) {
      blackouts.push({ from: e.t - win, to: e.t + win, title: e.title });
    }
  }
  const notes = ['สภาพตลาด: ' + REGIME_TH[o.regime.regime]];
  if (o.debate.verdict === 'no-trade') notes.push('ดีเบตสรุป: ไม่เทรด');
  else if (side === 'none') notes.push('ดีเบตขัดกับเทรนด์หลัก — ไม่เทรด');
  else notes.push('ดีเบตสรุป: ' + (o.debate.verdict === 'long' ? 'หาจังหวะ Buy' : 'หาจังหวะ Sell'));
  if (row.riskMult < 1) notes.push('ลดขนาดไม้เหลือ ' + row.riskMult * 100 + '%');
  for (const b of blackouts) notes.push('ห้ามเข้าช่วงข่าว ' + b.title);
  return {
    allowedSide: side, regime: o.regime.regime, riskMult: row.riskMult, allowedSetups: row.setups.slice(),
    blackouts: blackouts, votes: o.votes, debate: o.debate, notes: notes,
    createdAt: o.now, expiresAt: o.now + 2 * o.cfg.slowEveryMin * 60000, source: o.source || 'rules',
  };
}
