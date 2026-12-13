// b-5 Gating: every rule is evaluated; approved only when all pass. Details are Thai for the UI.
const MIN = 60000;

function hhmm(t, cfg) {
  const d = new Date(t + cfg.tzOffsetMin * MIN);
  const p = function (n) { return (n < 10 ? '0' : '') + n; };
  return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
}

function behaviourChecks(side, brake, frame, f, now, cfg) {
  const out = [];
  const lockText = brake.lockReason === 'dailyLoss' ? 'ขาดทุนถึงเพดานวันนี้ — ล็อกทั้งวัน'
    : brake.lockReason === 'maxTrades' ? 'ครบจำนวนไม้ของวันแล้ว — ล็อกทั้งวัน' : 'ไม่ได้ล็อก';
  out.push({ rule: 'locked', ok: !brake.locked, detail: lockText });
  const paused = brake.pausedUntil !== null && brake.pausedUntil !== undefined && now < brake.pausedUntil;
  out.push({ rule: 'paused', ok: !paused, detail: paused ? 'ช่วงพักหลังแพ้ ถึง ' + hhmm(brake.pausedUntil, cfg) : 'ไม่อยู่ในช่วงพัก' });
  const openOk = brake.openCount < cfg.brake.maxOpen;
  out.push({ rule: 'maxOpen', ok: openOk, detail: openOk ? 'ไม่มีไม้ค้างเกินกำหนด' : 'มีไม้เปิดค้างอยู่แล้ว ' + brake.openCount + ' ไม้' });
  const sideOk = frame.allowedSide !== 'none' && (frame.allowedSide === 'both' || frame.allowedSide === side);
  const sideTh = { buy: 'Buy', sell: 'Sell', both: 'ทั้งสองทาง', none: 'ไม่เทรด' };
  out.push({ rule: 'frameSide', ok: sideOk, detail: 'กรอบวันนี้: ' + sideTh[frame.allowedSide] + (sideOk ? '' : ' — ไม่ตรงกับ ' + sideTh[side]) });
  return out;
}

// `until`: the last moment the entry can fill (now for market, end of validity for limit/stop).
function tailChecks(side, frame, f, now, cfg, until) {
  const out = [];
  const fresh = now < frame.expiresAt;
  out.push({ rule: 'frameFresh', ok: fresh, detail: fresh ? 'กรอบยังไม่หมดอายุ' : 'กรอบหมดอายุ รอการวิเคราะห์ภาพใหญ่รอบใหม่' });
  const against = (side === 'buy' && f.trend4h === -1) || (side === 'sell' && f.trend4h === 1);
  const aOk = cfg.brake.allowAgainst4h || !against;
  out.push({ rule: 'against4h', ok: aOk, detail: against ? 'สวนทิศ 4H' : 'ไม่สวนทิศ 4H' });
  let hit = null;
  const last = until === undefined ? now : until;
  for (const b of frame.blackouts || []) if (b.from <= last && b.to >= now) { hit = b; break; }
  const newsText = hit === null ? 'ไม่อยู่ในช่วงข่าว' : now >= hit.from ? 'อยู่ในช่วงห้ามเข้า ข่าว ' + hit.title
    : 'คำสั่งรอเข้าอาจถูกเติมในช่วงห้ามเข้า ข่าว ' + hit.title + ' ' + hhmm(hit.from, cfg);
  out.push({ rule: 'news', ok: hit === null, detail: newsText });
  return out;
}

export function gate(o) {
  const c = o.cand, cfg = o.cfg;
  const checks = behaviourChecks(c.side, o.brake, o.frame, o.f, o.now, cfg);
  const setupOk = o.frame.allowedSetups.indexOf(c.setup) >= 0;
  checks.push({ rule: 'frameSetup', ok: setupOk, detail: setupOk ? 'แบบ setup อยู่ในกรอบ' : 'แบบ setup ' + c.setup + ' ไม่อยู่ในกรอบวันนี้' });
  const until = c.entryType === 'market' ? o.now : o.now + cfg.plan.validBars15m * 15 * MIN;
  for (const x of tailChecks(c.side, o.frame, o.f, o.now, cfg, until)) checks.push(x);
  const risk = Math.abs(c.entry - c.sl);
  const rr = risk > 0 ? Math.abs(c.tp1 - c.entry) / risk : 0;
  checks.push({ rule: 'rr', ok: rr >= cfg.gate.minRR - 1e-9, detail: 'RR ' + rr.toFixed(2) + ' (ขั้นต่ำ ' + cfg.gate.minRR + ')' });
  const slAtr = o.f.atr15 > 0 ? risk / o.f.atr15 : Infinity;
  const slOk = slAtr >= cfg.gate.slAtrMin && slAtr <= cfg.gate.slAtrMax;
  checks.push({ rule: 'slAtr', ok: slOk, detail: 'ระยะ SL ' + slAtr.toFixed(2) + ' เท่าของ ATR15 (ช่วงที่รับได้ ' + cfg.gate.slAtrMin + '–' + cfg.gate.slAtrMax + ')' });
  const lotOk = o.lots >= cfg.minLot;
  checks.push({ rule: 'minLot', ok: lotOk, detail: lotOk ? 'lot ' + o.lots.toFixed(2) : 'lot ต่ำกว่าขั้นต่ำ — ทุนหรือความเสี่ยงต่อไม้ไม่พอสำหรับ SL นี้' });
  return { approved: checks.every(function (x) { return x.ok; }), checks: checks };
}

// "อยากเข้าไม้": a trade the user proposes without a plan. Always logged as off-plan by the app.
export function checkManual(o) {
  const checks = behaviourChecks(o.side, o.brake, o.frame, o.f, o.now, o.cfg)
    .concat(tailChecks(o.side, o.frame, o.f, o.now, o.cfg));
  return { approved: checks.every(function (x) { return x.ok; }), checks: checks };
}
