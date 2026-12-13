// ===== Gold Desk — ไฟล์นี้สร้างอัตโนมัติ ห้ามแก้ด้วยมือ =====
// สร้างใหม่ด้วยคำสั่ง: node gold/tools/build-gas.mjs
// ต้นฉบับอยู่ที่ gold/engine/*.js, gold/gas/*.js และ gold/gas/entry.gs

var GD = {};

GD['engine/aggregate.js'] = (function () {
'use strict';
// b-2 Aggregation: weighted vote of the analysts.
function aggregate(votes, weights) {
  let num = 0, den = 0, wsum = 0;
  const breakdown = [];
  for (const v of votes) {
    const w = weights && typeof weights[v.agent] === 'number' ? weights[v.agent] : 1;
    num += w * v.confidence * v.score;
    den += w * v.confidence;
    wsum += w;
    breakdown.push({ agent: v.agent, w: w, contribution: w * v.confidence * v.score });
  }
  return { score: den ? num / den : 0, confidence: wsum ? den / wsum : 0, breakdown: breakdown };
}
return { aggregate: aggregate };
})();

GD['engine/bus.js'] = (function () {
'use strict';
// b-1 Direct: a blackboard where agents leave messages for each other.
function createBus(trace) {
  const messages = [];
  return {
    messages: messages,
    post: function (from, to, text) {
      messages.push({ from: from, to: to, text: text });
      trace.log('b1', from + ' → ' + to + ': ' + text);
    },
    inbox: function (agent) {
      return messages.filter(function (m) { return m.to === agent; })
        .map(function (m) { return { from: m.from, text: m.text }; });
    },
  };
}
return { createBus: createBus };
})();

GD['engine/config.js'] = (function () {
'use strict';
// Gold Desk — default configuration (spec §6.5, plan Task 1). All values are user-editable later.
const DEFAULTS = {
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

function withDefaults(partial) { return merge(DEFAULTS, partial || {}); }
return { DEFAULTS: DEFAULTS, withDefaults: withDefaults };
})();

GD['engine/debate.js'] = (function () {
'use strict';
// b-3 Debate (rule stand-in). Plan 2's AI debate returns the same shape with source 'ai'.
function debateStandIn(votes) {
  const longCase = [], shortCase = [];
  let net = 0;
  for (const v of votes) {
    if (v.score > 0.1) longCase.push(v.reason);
    if (v.score < -0.1) shortCase.push(v.reason);
    net += v.score * v.confidence;
  }
  const verdict = net > 0.15 ? 'long' : net < -0.15 ? 'short' : 'no-trade';
  return { verdict: verdict, longCase: longCase, shortCase: shortCase, source: 'rules' };
}
return { debateStandIn: debateStandIn };
})();

GD['engine/frame.js'] = (function () {
'use strict';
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

function buildFrame(o) {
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
return { buildFrame: buildFrame };
})();

GD['engine/gate.js'] = (function () {
'use strict';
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

function gate(o) {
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
function checkManual(o) {
  const checks = behaviourChecks(o.side, o.brake, o.frame, o.f, o.now, o.cfg)
    .concat(tailChecks(o.side, o.frame, o.f, o.now, o.cfg));
  return { approved: checks.every(function (x) { return x.ok; }), checks: checks };
}
return { gate: gate, checkManual: checkManual };
})();

GD['engine/indicators.js'] = (function () {
'use strict';
// Quant tools. Every series function returns an array aligned to its input, NaN until warm.
function nanArray(n) { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = NaN; return a; }

function sma(xs, n) {
  const out = nanArray(xs.length);
  let sum = 0;
  for (let i = 0; i < xs.length; i++) {
    sum += xs[i];
    if (i >= n) sum -= xs[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

function ema(xs, n) {
  const out = nanArray(xs.length);
  if (xs.length < n) return out;
  let seed = 0;
  for (let i = 0; i < n; i++) seed += xs[i];
  out[n - 1] = seed / n;
  const k = 2 / (n + 1);
  for (let i = n; i < xs.length; i++) out[i] = xs[i] * k + out[i - 1] * (1 - k);
  return out;
}

// Wilder smoothing of a series that starts at index `from` (first value = mean of n values).
function wilder(xs, n, from) {
  const out = nanArray(xs.length);
  if (xs.length < from + n) return out;
  let s = 0;
  for (let i = from; i < from + n; i++) s += xs[i];
  let prev = s / n;
  out[from + n - 1] = prev;
  for (let i = from + n; i < xs.length; i++) { prev = (prev * (n - 1) + xs[i]) / n; out[i] = prev; }
  return out;
}

function rsi(closes, n) {
  n = n || 14;
  const len = closes.length, out = nanArray(len);
  if (len <= n) return out;
  const gains = [0], losses = [0];
  for (let i = 1; i < len; i++) {
    const d = closes[i] - closes[i - 1];
    gains.push(d > 0 ? d : 0); losses.push(d < 0 ? -d : 0);
  }
  const g = wilder(gains, n, 1), l = wilder(losses, n, 1);
  for (let i = n; i < len; i++) {
    if (l[i] === 0) out[i] = g[i] === 0 ? 50 : 100;
    else out[i] = 100 - 100 / (1 + g[i] / l[i]);
  }
  return out;
}

function trueRanges(c) {
  const tr = [];
  for (let i = 0; i < c.length; i++) {
    if (i === 0) { tr.push(c[i].h - c[i].l); continue; }
    const pc = c[i - 1].c;
    tr.push(Math.max(c[i].h - c[i].l, Math.abs(c[i].h - pc), Math.abs(c[i].l - pc)));
  }
  return tr;
}

function atr(candles, n) {
  n = n || 14;
  return wilder(trueRanges(candles), n, 1);
}

function adx(candles, n) {
  n = n || 14;
  const len = candles.length, out = nanArray(len);
  if (len < 2 * n + 1) return out;
  const plus = [0], minus = [0];
  for (let i = 1; i < len; i++) {
    const up = candles[i].h - candles[i - 1].h, dn = candles[i - 1].l - candles[i].l;
    plus.push(up > dn && up > 0 ? up : 0);
    minus.push(dn > up && dn > 0 ? dn : 0);
  }
  const tr = wilder(trueRanges(candles), n, 1), p = wilder(plus, n, 1), m = wilder(minus, n, 1);
  const dx = nanArray(len);
  for (let i = n; i < len; i++) {
    const pdi = tr[i] ? 100 * p[i] / tr[i] : 0, mdi = tr[i] ? 100 * m[i] / tr[i] : 0;
    dx[i] = pdi + mdi === 0 ? 0 : 100 * Math.abs(pdi - mdi) / (pdi + mdi);
  }
  const a = wilder(dx, n, n);
  for (let i = 0; i < len; i++) out[i] = a[i];
  return out;
}

function bollinger(closes, n, k) {
  n = n || 20; k = k === undefined ? 2 : k;
  const mid = sma(closes, n), upper = nanArray(closes.length), lower = nanArray(closes.length);
  for (let i = n - 1; i < closes.length; i++) {
    let v = 0;
    for (let j = i - n + 1; j <= i; j++) v += (closes[j] - mid[i]) * (closes[j] - mid[i]);
    const sd = Math.sqrt(v / n);
    upper[i] = mid[i] + k * sd; lower[i] = mid[i] - k * sd;
  }
  return { mid: mid, upper: upper, lower: lower };
}

function swings(candles, left, right) {
  left = left === undefined ? 2 : left; right = right === undefined ? 2 : right;
  const highs = [], lows = [];
  for (let i = left; i < candles.length - right; i++) {
    let isH = true, isL = true;
    for (let j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      if (candles[j].h >= candles[i].h) isH = false;
      if (candles[j].l <= candles[i].l) isL = false;
    }
    if (isH) highs.push({ i: i, price: candles[i].h });
    if (isL) lows.push({ i: i, price: candles[i].l });
  }
  return { highs: highs, lows: lows };
}

function levels(candles, tolerance) {
  const s = swings(candles, 2, 2);
  const prices = s.highs.concat(s.lows).map(function (x) { return x.price; }).sort(function (a, b) { return a - b; });
  const out = [];
  let group = [];
  for (const p of prices) {
    if (group.length && p - group[group.length - 1] > tolerance) { out.push(mean(group)); group = []; }
    group.push(p);
  }
  if (group.length) out.push(mean(group));
  return out;
}

function mean(xs) { let s = 0; for (const x of xs) s += x; return s / xs.length; }

function percentileRank(xs, x) {
  let n = 0, le = 0;
  for (const v of xs) { if (!isFinite(v)) continue; n++; if (v <= x) le++; }
  return n ? le / n : 0;
}
return { sma: sma, ema: ema, rsi: rsi, atr: atr, adx: adx, bollinger: bollinger, swings: swings, levels: levels, percentileRank: percentileRank };
})();

GD['engine/analysts.js'] = (function () {
'use strict';
const swings = GD['engine/indicators.js'].swings;
// Rule-based analysts. Each returns a Vote { agent, score -1..1, confidence 0..1, reason (Thai), source }.
// news/chart are stand-ins for the AI analysts of Plan 2 (same output shape, source 'ai' there).

function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
function sign(x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }
function vote(agent, score, confidence, reason) {
  return { agent: agent, score: clamp(score, -1, 1), confidence: clamp(confidence, 0, 1), reason: reason, source: 'rules' };
}
function dirText(s) { return s > 0.1 ? 'เอียงขึ้น' : s < -0.1 ? 'เอียงลง' : 'เป็นกลาง'; }

function trendAnalyst(f) {
  const s = 0.5 * f.trend4h + 0.3 * f.trend1h + 0.2 * sign(f.ema20_15 - f.ema50_15);
  return vote('trend', s, Math.min(1, f.adx4h / 40),
    'เทรนด์ ' + dirText(s) + ' (4H ' + f.trend4h + ', 1H ' + f.trend1h + ', ADX ' + f.adx4h.toFixed(0) + ')');
}

function momentumAnalyst(f) {
  const s = (f.rsi15 - 50) / 25;
  return vote('momentum', s, 0.5, 'โมเมนตัม ' + dirText(s) + ' (RSI15 ' + f.rsi15.toFixed(0) + ')');
}

function structureAnalyst(f) {
  const nearSup = f.nearestBelow && f.nearestBelow.distAtr15 <= 0.5;
  const nearRes = f.nearestAbove && f.nearestAbove.distAtr15 <= 0.5;
  let s = 0, why = 'ไม่ได้อยู่ใกล้แนวสำคัญ';
  if (nearSup && !nearRes) { s = 0.5; why = 'อยู่ใกล้แนวรับ ' + f.nearestBelow.price.toFixed(2); }
  if (nearRes && !nearSup) { s = -0.5; why = 'อยู่ใกล้แนวต้าน ' + f.nearestAbove.price.toFixed(2); }
  if (nearRes && nearSup) why = 'อยู่ระหว่างแนวรับและแนวต้านที่ชิดกัน';
  return vote('structure', s, 0.6, why);
}

function newsStandIn(calendar, now, cfg) {
  const win = cfg.brake.newsBlackoutMin * 60000;
  let hit = null;
  for (const e of calendar || []) {
    if (e.impact !== 'high' || e.currency !== 'USD') continue;
    if (Math.abs(e.t - now) <= win && (hit === null || Math.abs(e.t - now) < Math.abs(hit.t - now))) hit = e;
  }
  if (!hit) return vote('news', 0, 0, 'ไม่มีข่าวแรงช่วงนี้');
  const mins = Math.round((hit.t - now) / 60000);
  const when = mins >= 0 ? 'อีก ' + mins + ' นาที' : 'ผ่านมา ' + (-mins) + ' นาที';
  return vote('news', 0, 1, 'ข่าว ' + hit.title + ' ' + when + ' — ความเสี่ยงสูง ไม่มีทิศชัด');
}

function chartStandIn(bars) {
  const s = swings(bars.h1.slice(-120), 2, 2);
  const hs = s.highs.slice(-2), ls = s.lows.slice(-2);
  if (hs.length < 2 || ls.length < 2) return vote('chart', 0, 0.5, 'โครงสร้างกราฟ 1H ยังไม่ชัด');
  const hh = hs[1].price > hs[0].price, hl = ls[1].price > ls[0].price;
  const lh = hs[1].price < hs[0].price, ll = ls[1].price < ls[0].price;
  if (hh && hl) return vote('chart', 0.6, 0.5, 'กราฟ 1H ทำยอดสูงขึ้นและฐานยกตัว (HH/HL)');
  if (lh && ll) return vote('chart', -0.6, 0.5, 'กราฟ 1H ทำยอดต่ำลงและฐานต่ำลง (LH/LL)');
  return vote('chart', 0, 0.5, 'กราฟ 1H สวิงปนกัน ไม่มีทิศ');
}

function kbAnalyst(similar) {
  // r is per trade; a sell's R is evidence in the opposite market direction.
  const rs = (similar || []).filter(function (m) { return typeof m.r === 'number' && isFinite(m.r); })
    .map(function (m) { return m.situation && m.situation.side === 'sell' ? -m.r : m.r; });
  if (!rs.length) return vote('kb', 0, 0, 'ยังไม่มีสถานการณ์คล้ายกันในบันทึก');
  let sum = 0; for (const r of rs) sum += r;
  const mean = sum / rs.length;
  return vote('kb', mean / 2, rs.length / 10,
    'สถานการณ์คล้ายกัน ' + rs.length + ' ครั้ง ผลเฉลี่ย' + (mean >= 0 ? 'เอียงขึ้น ' : 'เอียงลง ') + Math.abs(mean).toFixed(2) + 'R');
}
return { trendAnalyst: trendAnalyst, momentumAnalyst: momentumAnalyst, structureAnalyst: structureAnalyst, newsStandIn: newsStandIn, chartStandIn: chartStandIn, kbAnalyst: kbAnalyst };
})();

GD['engine/market.js'] = (function () {
'use strict';
// Market clock for XAUUSD. Hours follow New York: open Sunday 18:00, close Friday 17:00, daily break 17:00–18:00 ET.
// That is 22:00/21:00 UTC in US daylight time and 23:00/22:00 UTC in winter. Sessions below stay on fixed UTC hours.
const H = 3600000, DAY = 86400000;

function nthSunday(y, month, n) {
  const first = new Date(Date.UTC(y, month, 1)).getUTCDay();
  return 1 + ((7 - first) % 7) + 7 * (n - 1);
}

// Hours New York is behind UTC: 4 in daylight time (2nd Sunday of March 07:00 UTC → 1st Sunday of November 06:00 UTC), else 5.
function etOffsetHours(t) {
  const y = new Date(t).getUTCFullYear();
  const start = Date.UTC(y, 2, nthSunday(y, 2, 2), 7), end = Date.UTC(y, 10, nthSunday(y, 10, 1), 6);
  return t >= start && t < end ? 4 : 5;
}

function isMarketOpen(t) {
  const e = new Date(t - etOffsetHours(t) * H), wd = e.getUTCDay(), h = e.getUTCHours();
  if (wd === 6) return false;                 // Saturday
  if (wd === 5) return h < 17;                // Friday closes 17:00 ET
  if (wd === 0) return h >= 18;               // Sunday opens 18:00 ET
  return h !== 17;                            // Mon–Thu daily break 17:00–18:00 ET
}

function sessionOf(t) {
  const h = new Date(t).getUTCHours();
  if (h >= 23 || h < 7) return 'asia';
  if (h < 12) return 'london';
  if (h < 21) return 'ny';
  return 'off';
}

// UTC ms of the trading-day boundary (cfg.dayStartHour local time) at or before t.
function dayStart(t, cfg) {
  const tz = cfg.tzOffsetMin * 60000;
  const local = t + tz;
  let start = Math.floor(local / DAY) * DAY + cfg.dayStartHour * H;
  if (local < start) start -= DAY;
  return start - tz;
}
return { etOffsetHours: etOffsetHours, isMarketOpen: isMarketOpen, sessionOf: sessionOf, dayStart: dayStart };
})();

GD['engine/brake.js'] = (function () {
'use strict';
const dayStart = GD['engine/market.js'].dayStart;
// The brake: today's state derived from every trade the user made (on-plan, off-plan, unlogged).

const MIN = 60000, DAY = 86400000;

function brakeState(trades, now, equity, cfg) {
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
return { brakeState: brakeState };
})();

GD['engine/candles.js'] = (function () {
'use strict';
const etOffsetHours = GD['engine/market.js'].etOffsetHours;
const isMarketOpen = GD['engine/market.js'].isMarketOpen;
// Candle utilities. Candle = { t (bar open, ms UTC), o, h, l, c }.
const MIN = 60000, HOUR = 60 * MIN;
// 4H buckets start at the New York daily open (18:00 ET = 22:00 UTC in summer, 23:00 UTC in winter),
// so no bar spans the daily break or the weekend. DST switches happen on Sunday while the market is shut.
function alignOf(minutes, t) { return minutes === 240 ? ((18 + etOffsetHours(t)) % 4) * HOUR : 0; }

// Feeds that quote around the clock (e.g. Twelve Data) fill closed hours with flat bars: drop them.
function marketHoursOnly(candles) {
  return (candles || []).filter(function (b) { return isMarketOpen(b.t); });
}

function finite(b) { return b && isFinite(b.t) && isFinite(b.o) && isFinite(b.h) && isFinite(b.l) && isFinite(b.c); }

function normalize(candles) {
  const ok = (candles || []).filter(finite).map((b, i) => ({ b: b, i: i }));
  ok.sort(function (x, y) { return x.b.t - y.b.t || x.i - y.i; });
  const out = [];
  for (const { b } of ok) {
    const c = { t: b.t, o: b.o, h: b.h, l: b.l, c: b.c };
    if (out.length && out[out.length - 1].t === c.t) out[out.length - 1] = c; else out.push(c);
  }
  return out;
}

function resample(m5, minutes) {
  const size = minutes * MIN;
  const out = [];
  let cur = null, key = null;
  for (const b of m5) {
    const off = alignOf(minutes, b.t);
    const k = Math.floor((b.t - off) / size) * size + off;
    if (cur && k === key) {
      if (b.h > cur.h) cur.h = b.h;
      if (b.l < cur.l) cur.l = b.l;
      cur.c = b.c;
    } else {
      cur = { t: k, o: b.o, h: b.h, l: b.l, c: b.c };
      key = k;
      out.push(cur);
    }
  }
  return out;
}

function closedOnly(candles, now, tfMin) {
  const size = tfMin * MIN;
  return candles.filter(function (b) { return b.t + size <= now; });
}

// Fixed per-timeframe windows: the live path (last 3600 5m bars) and the backtest (full series)
// then see exactly the same bars, and every cycle stays cheap.
const TF_WINDOW = { m5: 300, m15: 300, h1: 240, h4: 60 };
const TF_MIN = { m5: 5, m15: 15, h1: 60, h4: 240 };

function resampleAll(m5) {
  return { m5: m5, m15: resample(m5, 15), h1: resample(m5, 60), h4: resample(m5, 240) };
}

// Index just past the last bar that is closed at `now` (binary search on t + tf <= now).
function closedEnd(candles, now, tfMin) {
  const size = tfMin * MIN;
  let lo = 0, hi = candles.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].t + size <= now) lo = mid + 1; else hi = mid;
  }
  return lo;
}

function barsAt(series, now) {
  const out = {};
  for (const k of Object.keys(TF_WINDOW)) {
    const end = closedEnd(series[k], now, TF_MIN[k]);
    out[k] = series[k].slice(Math.max(0, end - TF_WINDOW[k]), end);
  }
  return out;
}

function buildBars(m5raw, now) {
  const m5 = closedOnly(normalize(m5raw), now, 5);
  return barsAt(resampleAll(m5), now);
}
return { marketHoursOnly: marketHoursOnly, normalize: normalize, resample: resample, closedOnly: closedOnly, TF_WINDOW: TF_WINDOW, resampleAll: resampleAll, barsAt: barsAt, buildBars: buildBars };
})();

GD['engine/csv.js'] = (function () {
'use strict';
const normalize = GD['engine/candles.js'].normalize;
const marketHoursOnly = GD['engine/candles.js'].marketHoursOnly;
// CSV loader for 5m candles: header `time,open,high,low,close[,volume]` (any order, case-insensitive).
// `time` is ISO (no zone = UTC) or epoch seconds/ms. Bad rows and bars outside market hours are skipped.

function parseTime(s) {
  if (/^\d+(\.\d+)?$/.test(s)) { const n = Number(s); return n < 1e11 ? n * 1000 : n; }
  let iso = s.replace(' ', 'T');
  if (!/(Z|[+-]\d\d:?\d\d)$/.test(iso)) iso += 'Z';
  return Date.parse(iso);
}

function parseCandlesCsv(text) {
  const lines = String(text || '').split(/\r?\n/).filter(function (l) { return l.trim() !== ''; });
  if (!lines.length) return [];
  const head = lines[0].split(',').map(function (h) { return h.trim().toLowerCase(); });
  const col = {};
  for (const k of ['time', 'open', 'high', 'low', 'close']) col[k] = head.indexOf(k);
  if (col.time < 0) col.time = Math.max(head.indexOf('date'), head.indexOf('datetime'));
  for (const k of Object.keys(col)) if (col[k] < 0) throw new Error('CSV: ไม่พบคอลัมน์ ' + k);
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const f = lines[i].split(',').map(function (x) { return x.trim(); });
    out.push({ t: parseTime(f[col.time] || ''), o: Number(f[col.open]), h: Number(f[col.high]), l: Number(f[col.low]), c: Number(f[col.close]) });
  }
  return marketHoursOnly(normalize(out));
}
return { parseCandlesCsv: parseCandlesCsv };
})();

GD['engine/factors.js'] = (function () {
'use strict';
const ema = GD['engine/indicators.js'].ema;
const rsi = GD['engine/indicators.js'].rsi;
const atr = GD['engine/indicators.js'].atr;
const adx = GD['engine/indicators.js'].adx;
const bollinger = GD['engine/indicators.js'].bollinger;
const levels = GD['engine/indicators.js'].levels;
const percentileRank = GD['engine/indicators.js'].percentileRank;
const sessionOf = GD['engine/market.js'].sessionOf;
// Factor snapshot across timeframes (Quant Tools → out.factors).

const NEED = { m5: 30, m15: 60, h1: 210, h4: 60 };

function last(xs) { return xs[xs.length - 1]; }
function closes(c) { return c.map(function (b) { return b.c; }); }

function trendOf(candles, fast, slow) {
  const cl = closes(candles), f = last(ema(cl, fast)), s = last(ema(cl, slow)), c = last(cl);
  if (f > s && c > f) return 1;
  if (f < s && c < f) return -1;
  return 0;
}

function previousSessionRange(m5) {
  let i = m5.length - 1;
  const cur = sessionOf(m5[i].t);
  while (i >= 0 && sessionOf(m5[i].t) === cur) i--;
  while (i >= 0 && sessionOf(m5[i].t) === 'off') i--;
  if (i < 0) return { high: NaN, low: NaN };
  const prev = sessionOf(m5[i].t);
  let hi = -Infinity, lo = Infinity;
  while (i >= 0 && sessionOf(m5[i].t) === prev) { hi = Math.max(hi, m5[i].h); lo = Math.min(lo, m5[i].l); i--; }
  return { high: hi, low: lo };
}

function computeFactors(bars, cfg) {
  if (!bars) return null;
  for (const k of Object.keys(NEED)) if (!bars[k] || bars[k].length < NEED[k]) return null;
  const m5 = bars.m5, m15 = bars.m15, h1 = bars.h1, h4 = bars.h4;
  const price = last(m5).c;
  const atr15 = last(atr(m15, 14));
  const atr1hSeries = atr(h1, 14);
  const atr1h = last(atr1hSeries);
  const recentAtr = atr1hSeries.slice(-100);
  const bb = bollinger(closes(m15), 20, 2);
  const prior = m15.slice(-21, -1);
  const lv = levels(h1.slice(-300), 0.5 * atr1h);
  let below = null, above = null;
  for (const l of lv) {
    if (l < price) below = l;
    else if (l > price && above === null) above = l;
  }
  const sess = previousSessionRange(m5);
  return {
    t: last(m5).t + 300000,
    price: price,
    atr5: last(atr(m5, 14)),
    atr15: atr15,
    atr1h: atr1h,
    atr4h: last(atr(h4, 14)),
    atrPct1h: percentileRank(recentAtr, atr1h),
    ema20_15: last(ema(closes(m15), 20)),
    ema50_15: last(ema(closes(m15), 50)),
    rsi5: last(rsi(closes(m5), 14)),
    rsi15: last(rsi(closes(m15), 14)),
    adx4h: last(adx(h4, 14)),
    trend4h: trendOf(h4, 20, 50),
    trend1h: trendOf(h1, 50, 200),
    levels: lv,
    nearestBelow: below === null ? null : { price: below, distAtr15: (price - below) / atr15 },
    nearestAbove: above === null ? null : { price: above, distAtr15: (above - price) / atr15 },
    session: sessionOf(last(m5).t),
    bbUpper15: last(bb.upper), bbLower15: last(bb.lower), bbMid15: last(bb.mid),
    high20_15: Math.max.apply(null, prior.map(function (b) { return b.h; })),
    low20_15: Math.min.apply(null, prior.map(function (b) { return b.l; })),
    sessionHigh: sess.high, sessionLow: sess.low,
  };
}
return { computeFactors: computeFactors };
})();

GD['engine/memory.js'] = (function () {
'use strict';
// c-1 Memory: store decisions/observations, recall similar situations.
function remember(mem, entry, cfg) {
  const out = (mem || []).concat([entry]);
  const cap = cfg && cfg.memoryCap ? cfg.memoryCap : 2000;
  return out.length > cap ? out.slice(out.length - cap) : out;
}

function similarity(s, q) {
  if (!s || !q) return 0;
  return (s.regime === q.regime ? 2 : 0) + (q.setup && s.setup === q.setup ? 2 : 0)
    + (q.side && s.side === q.side ? 1 : 0) + (s.session === q.session ? 1 : 0);
}

function recallSimilar(mem, situation, k) {
  k = k || 5;
  return (mem || []).map(function (m) { return { m: m, s: similarity(m.situation, situation) }; })
    .filter(function (x) { return x.s >= 2; })
    .sort(function (a, b) { return b.s - a.s || b.m.at - a.m.at; })
    .slice(0, k)
    .map(function (x) { return x.m; });
}
return { remember: remember, recallSimilar: recallSimilar };
})();

GD['engine/human.js'] = (function () {
'use strict';
const remember = GD['engine/memory.js'].remember;
// a-5 Human collaboration: explanations for the user and their feedback into memory.

const REGIME_TH = { bull: 'ขาขึ้น', bear: 'ขาลง', range: 'ไซด์เวย์', highvol: 'ผันผวนสูง' };
const VERDICT_TH = { long: 'ฝั่ง Buy ชนะ', short: 'ฝั่ง Sell ชนะ', 'no-trade': 'ไม่เทรด' };
const TYPE_TH = { market: 'เข้าทันที', limit: 'ตั้ง limit', stop: 'ตั้ง stop' };

function px(x, cfg) { return (x + (cfg.brokerOffset || 0)).toFixed(2); }

function explainGate(gate) {
  return gate.checks.filter(function (c) { return !c.ok; }).map(function (c) { return 'ไม่ผ่าน: ' + c.detail; });
}

function explainPlan(plan, gate, votes, frame, cfg) {
  const side = plan.side === 'buy' ? 'Buy' : 'Sell';
  const lines = [
    'เกรด ' + plan.grade + ' · ' + side + ' · ' + plan.setup + ' (' + TYPE_TH[plan.entryType] + ')',
    'Entry ' + px(plan.entry, cfg) + ' · SL ' + px(plan.sl, cfg) + ' · TP1 ' + px(plan.tp1, cfg) + ' · TP2 ' + px(plan.tp2, cfg)
      + ' · ' + plan.lots.toFixed(2) + ' lot (ราคาฝั่งโบรก)',
    'สภาพตลาด: ' + (REGIME_TH[frame.regime] || frame.regime) + ' · ดีเบต: ' + (frame.debate ? VERDICT_TH[frame.debate.verdict] : '-'),
    'เหตุผลของ setup: ' + plan.reason,
  ];
  const top = (votes || []).slice().sort(function (a, b) {
    return Math.abs(b.score * b.confidence) - Math.abs(a.score * a.confidence);
  }).slice(0, 3);
  for (const v of top) lines.push('• ' + v.agent + ': ' + v.reason);
  for (const g of explainGate(gate)) lines.push(g);
  return lines;
}

function applyFeedback(mem, fb, cfg) {
  return remember(mem, {
    id: 'fb-' + fb.planId + '-' + fb.at, at: fb.at, kind: 'feedback', situation: fb.situation,
    text: fb.action + (fb.reason ? ': ' + fb.reason : ''), r: null,
  }, cfg);
}
return { explainGate: explainGate, explainPlan: explainPlan, applyFeedback: applyFeedback };
})();

GD['engine/outcome.js'] = (function () {
'use strict';
// Paper/real outcome tracking from 5m bid candles. Conservative: SL wins ties, gaps fill at the open.
const BAR = 300000;

function pnlOf(t, cfg) {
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

function trackOutcome(plan, m5After, cfg) {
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
return { pnlOf: pnlOf, trackOutcome: trackOutcome };
})();

GD['engine/performance.js'] = (function () {
'use strict';
// c-4 Performance metrics on R-multiples, IC (Pearson), and per-setup health.
function metrics(rs) {
  const n = rs.length;
  if (!n) return { n: 0, winRate: 0, expectancy: 0, sumR: 0, sharpe: 0, maxDrawdownR: 0, profitFactor: 0 };
  let sum = 0, wins = 0, gw = 0, gl = 0, cum = 0, peak = 0, mdd = 0;
  for (const r of rs) {
    sum += r;
    if (r > 0) { wins++; gw += r; } else if (r < 0) gl += -r;
    cum += r; if (cum > peak) peak = cum; if (peak - cum > mdd) mdd = peak - cum;
  }
  const mean = sum / n;
  let v = 0; for (const r of rs) v += (r - mean) * (r - mean);
  const sd = n > 1 ? Math.sqrt(v / (n - 1)) : 0;
  return {
    n: n, winRate: wins / n, expectancy: mean, sumR: Math.round(sum * 1e9) / 1e9,
    sharpe: n > 1 && sd > 0 ? mean / sd : 0, maxDrawdownR: Math.round(mdd * 1e9) / 1e9,
    profitFactor: gl === 0 ? (gw > 0 ? Infinity : 0) : gw / gl,
  };
}

function pearson(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
  mx /= n; my /= n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const a = xs[i] - mx, b = ys[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxx === 0 || syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
}

// A pause is temporary: with `now`, records older than perf.maxAgeDays no longer count, so a paused setup
// (which produces no new signals) comes back once its losing stretch ages out.
function setupHealth(records, cfg, now) {
  const p = cfg.perf, by = {};
  const oldest = typeof now === 'number' ? now - p.maxAgeDays * 86400000 : -Infinity;
  for (const r of records || []) if (r.at >= oldest) (by[r.setup] = by[r.setup] || []).push(r);
  const out = {};
  for (const s of Object.keys(by)) {
    const recent = by[s].slice().sort(function (a, b) { return a.at - b.at; }).slice(-p.window);
    const m = metrics(recent.map(function (x) { return x.r; }));
    out[s] = recent.length >= p.minN && m.expectancy < p.pauseExpectancyR ? 'paused' : 'active';
  }
  return out;
}
return { metrics: metrics, pearson: pearson, setupHealth: setupHealth };
})();

GD['engine/planner.js'] = (function () {
'use strict';
const isMarketOpen = GD['engine/market.js'].isMarketOpen;
// a-4 Orchestration: which parts run this cycle, and when the slow layer is due.

const MIN = 60000;
const FAST_PARTS = ['a4', 'in.ohlcv', 'in.quant', 'out.factors', 'out.risk', 'in.text', 'in.chart', 'in.kb', 'c1',
  'b1', 'b2', 'a3', 'b4', 'out.weights', 'a1', 'out.orders', 'b5', 'out.signals', 'a5'];
const SLOW_PARTS = ['a4', 'in.ohlcv', 'in.quant', 'c5', 'in.text', 'in.chart', 'in.kb', 'c1', 'b3', 'a3'];
const NIGHTLY_PARTS = ['a4', 'c1', 'c2', 'c3', 'c4', 'a2', 'in.backtest', 'out.risk'];

function newsWindow(calendar, now) {
  for (const e of calendar || []) {
    if (e.currency !== 'USD' || (e.impact !== 'high' && e.impact !== 'medium')) continue;
    if (e.t >= now - 60 * MIN && e.t <= now + 240 * MIN) return true;
  }
  return false;
}

function planSteps(kind, o) {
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

function slowDue(lastSlowAt, now, calendar, cfg) {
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
return { FAST_PARTS: FAST_PARTS, SLOW_PARTS: SLOW_PARTS, planSteps: planSteps, slowDue: slowDue };
})();

GD['engine/reconcile.js'] = (function () {
'use strict';
// Day-end check: MT5 balance vs the sum of logged trades. A gap becomes an 'unlogged' trade.
function reconcileDay(o) {
  const diff = Math.round((o.balance - o.prevBalance - o.loggedPnl) * 100) / 100;
  if (Math.abs(diff) <= o.cfg.reconcileTolerance) return { diff: diff, unlogged: null };
  return {
    diff: diff,
    unlogged: { id: 'u' + o.now, at: o.now, side: null, lots: 0, entry: null, sl: null, tp: null,
      exitAt: o.now, exitPrice: null, pnl: diff, planId: null, kind: 'unlogged' },
  };
}
return { reconcileDay: reconcileDay };
})();

GD['engine/reflect.js'] = (function () {
'use strict';
// c-2 Reflection (rule stand-in). Plan 2's AI reflection replaces `lessons`, same shape.
function fmt(x) {
  const s = Math.abs(x).toFixed(2);
  return (x < 0 ? '−$' : '+$') + s;
}

function reflectDay(o) {
  const res = { onPlan: { n: 0, pnl: 0 }, offPlan: { n: 0, pnl: 0 }, unlogged: { n: 0, pnl: 0 }, paperA: { n: 0, sumR: 0 } };
  const key = { 'on-plan': 'onPlan', 'off-plan': 'offPlan', unlogged: 'unlogged' };
  for (const t of o.trades || []) {
    const at = t.kind === 'unlogged' ? t.at : t.exitAt;
    if (t.pnl === null || at === null || at < o.from || at >= o.to) continue;
    const b = res[key[t.kind]];
    b.n++; b.pnl = Math.round((b.pnl + t.pnl) * 100) / 100;
  }
  for (const p of o.paper || []) {
    const oc = p.outcome;
    if (p.plan.grade !== 'A' || !oc || typeof oc.r !== 'number' || oc.exitAt === null || oc.exitAt < o.from || oc.exitAt >= o.to) continue;
    res.paperA.n++; res.paperA.sumR = Math.round((res.paperA.sumR + oc.r) * 1000) / 1000;
  }
  const lessons = [];
  if (res.offPlan.n > 0) lessons.push('ไม้นอกแผน ' + res.offPlan.n + ' ไม้ รวม ' + fmt(res.offPlan.pnl));
  if (res.offPlan.n > 0 && res.onPlan.pnl > res.offPlan.pnl) lessons.push('ไม้ตามแผนทำได้ดีกว่าไม้นอกแผน');
  if (res.unlogged.n > 0) lessons.push('มีไม้ที่ไม่ได้บันทึก ' + fmt(res.unlogged.pnl));
  lessons.push('สัญญาณเกรด A วันนี้ ' + res.paperA.n + ' ครั้ง รวม ' + res.paperA.sumR.toFixed(1) + 'R');
  return { onPlan: res.onPlan, offPlan: res.offPlan, unlogged: res.unlogged, paperA: res.paperA, lessons: lessons, source: 'rules' };
}
return { reflectDay: reflectDay };
})();

GD['engine/regime.js'] = (function () {
'use strict';
// c-5 Regime: bull / bear / range / highvol from 4H trend + ADX and the 1H ATR percentile.
function detectRegime(f, cfg) {
  const base = { adx: f.adx4h, atrPct: f.atrPct1h, trend4h: f.trend4h };
  let regime = 'range';
  if (f.atrPct1h >= cfg.regime.highVolPct) regime = 'highvol';
  else if (f.adx4h >= cfg.regime.adxTrend && f.trend4h === 1) regime = 'bull';
  else if (f.adx4h >= cfg.regime.adxTrend && f.trend4h === -1) regime = 'bear';
  return { regime: regime, adx: base.adx, atrPct: base.atrPct, trend4h: base.trend4h };
}
return { detectRegime: detectRegime };
})();

GD['engine/reward.js'] = (function () {
'use strict';
// c-3 Reward: multiplicative weight update of each analyst from resolved (paper) signal outcomes.
function sign(x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }

function updateWeights(weights, records, cfg) {
  const rw = cfg.reward, w = {};
  for (const k of Object.keys(weights || {})) w[k] = weights[k];
  for (const rec of records || []) {
    const s = sign(rec.r);
    for (const v of rec.votes || []) {
      const cur = typeof w[v.agent] === 'number' ? w[v.agent] : 1;
      if (s === 0) { w[v.agent] = cur; continue; }
      const next = cur * Math.exp(rw.lr * s * v.score * v.confidence);
      w[v.agent] = Math.max(rw.min, Math.min(rw.max, next));
    }
  }
  return w;
}

// Paper records → reward records. Vote scores are market direction (+ bullish); flip them for sell signals
// so a positive score always means "backed this trade". Unresolved or vote-less records are skipped.
function rewardRecords(recs) {
  const out = [];
  for (const rec of recs || []) {
    if (!rec.votes || !rec.outcome || typeof rec.outcome.r !== 'number') continue;
    const dir = rec.plan.side === 'sell' ? -1 : 1;
    out.push({ r: rec.outcome.r, votes: rec.votes.map(function (v) {
      return { agent: v.agent, score: dir * v.score, confidence: v.confidence };
    }) });
  }
  return out;
}
return { updateWeights: updateWeights, rewardRecords: rewardRecords };
})();

GD['engine/select.js'] = (function () {
'use strict';
// b-4 Selection and grading.
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

function scoreCandidate(cand, agg) {
  const dir = cand.side === 'buy' ? 1 : -1;
  return clamp(0.5 * cand.strength + 0.5 * Math.max(0, dir * agg.score), 0, 1);
}

function selectTop(cands, agg, k) {
  return cands.map(function (c, i) { return { cand: c, score: scoreCandidate(c, agg), i: i }; })
    .sort(function (a, b) { return b.score - a.score || a.i - b.i; })
    .slice(0, k)
    .map(function (x) { return { cand: x.cand, score: x.score }; });
}

function gradeOf(score, gateApproved, frameAligned, cfg) {
  if (!gateApproved) return 'C';
  if (score >= cfg.grade.a && frameAligned) return 'A';
  if (score >= cfg.grade.b) return 'B';
  return 'C';
}
return { scoreCandidate: scoreCandidate, selectTop: selectTop, gradeOf: gradeOf };
})();

GD['engine/setups.js'] = (function () {
'use strict';
// Alpha: candidate setups. Prices come from engine math only (never from an LLM).
// Exact trigger thresholds are the builder's call (spec §9); invariants are tested.
const SETUPS = ['trendPullback', 'breakout', 'rangeFade', 'sessionBreakout'];

function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
function r2(x) { return Math.round(x * 100) / 100; }

function build(setup, side, entryType, entry, riskDist, p, strength, reason) {
  const d = side === 'buy' ? 1 : -1;
  return {
    setup: setup, side: side, entryType: entryType,
    entry: r2(entry), sl: r2(entry - d * riskDist),
    tp1: r2(entry + d * p.tp1R * riskDist), tp2: r2(entry + d * p.tp2R * riskDist),
    strength: clamp(strength, 0, 1), reason: reason,
  };
}

function trendPullback(bars, f, p) {
  const dir = f.trend1h;
  if (dir === 0 || Math.sign(f.ema20_15 - f.ema50_15) !== dir) return null;
  const recent = bars.m5.slice(-6), last = bars.m5[bars.m5.length - 1];
  const zone = 0.3 * f.atr15;
  if (dir === 1) {
    const touched = Math.min.apply(null, recent.map(function (b) { return b.l; })) <= f.ema20_15 + zone;
    if (!touched || !(last.c > last.o) || last.c < f.ema20_15 - zone) return null;
  } else {
    const touched = Math.max.apply(null, recent.map(function (b) { return b.h; })) >= f.ema20_15 - zone;
    if (!touched || !(last.c < last.o) || last.c > f.ema20_15 + zone) return null;
  }
  const strength = 0.4 + 0.3 * (f.trend4h === dir ? 1 : 0) + 0.3 * Math.min(1, f.adx4h / 40);
  return build('trendPullback', dir === 1 ? 'buy' : 'sell', 'market', last.c, p.slAtr * f.atr15, p, strength,
    dir === 1 ? 'ย่อลงมาแตะ EMA20 (15m) แล้วแท่ง 5m ปิดกลับขึ้นตามเทรนด์' : 'เด้งขึ้นแตะ EMA20 (15m) แล้วแท่ง 5m ปิดกลับลงตามเทรนด์');
}

function breakout(bars, f, p) {
  const prior = bars.m15.slice(-(p.lookback + 1), -1);
  if (prior.length < p.lookback) return null;
  const hi = Math.max.apply(null, prior.map(function (b) { return b.h; }));
  const lo = Math.min.apply(null, prior.map(function (b) { return b.l; }));
  const c = bars.m15[bars.m15.length - 1].c, near = 0.3 * f.atr15;
  const dUp = hi - c, dDn = c - lo;
  const up = dUp >= 0 && dUp <= near, dn = dDn >= 0 && dDn <= near;
  if (!up && !dn) return null;
  if (up && (!dn || dUp <= dDn)) {
    return build('breakout', 'buy', 'stop', hi + 0.1 * f.atr15, p.slAtr * f.atr15, p, 0.5 + 0.5 * (1 - dUp / near),
      'ราคาจ่อกรอบบน ' + p.lookback + ' แท่ง 15m ที่ ' + hi.toFixed(2) + ' — ตั้ง buy stop เหนือกรอบ');
  }
  return build('breakout', 'sell', 'stop', lo - 0.1 * f.atr15, p.slAtr * f.atr15, p, 0.5 + 0.5 * (1 - dDn / near),
    'ราคาจ่อกรอบล่าง ' + p.lookback + ' แท่ง 15m ที่ ' + lo.toFixed(2) + ' — ตั้ง sell stop ใต้กรอบ');
}

function rangeFade(bars, f, p) {
  const last = bars.m15[bars.m15.length - 1];
  if (last.h >= f.bbUpper15 && last.c < f.bbUpper15 && f.price < f.bbUpper15) {
    return build('rangeFade', 'sell', 'limit', f.bbUpper15, p.slAtr * f.atr15, p, 0.4 + 0.3 * clamp((f.rsi15 - 50) / 30, 0, 1),
      'แตะขอบบน Bollinger (15m) แล้วถูกตบลง — ตั้ง sell limit ที่ขอบบน');
  }
  if (last.l <= f.bbLower15 && last.c > f.bbLower15 && f.price > f.bbLower15) {
    return build('rangeFade', 'buy', 'limit', f.bbLower15, p.slAtr * f.atr15, p, 0.4 + 0.3 * clamp((50 - f.rsi15) / 30, 0, 1),
      'แตะขอบล่าง Bollinger (15m) แล้วเด้งขึ้น — ตั้ง buy limit ที่ขอบล่าง');
  }
  return null;
}

function sessionBreakout(bars, f, p) {
  const h = new Date(f.t - 300000).getUTCHours();
  const opening = (f.session === 'london' && h === 7) || (f.session === 'ny' && h === 12);
  if (!opening || !isFinite(f.sessionHigh) || !isFinite(f.sessionLow)) return null;
  const near = 0.5 * f.atr15, dUp = f.sessionHigh - f.price, dDn = f.price - f.sessionLow;
  const name = f.session === 'london' ? 'ลอนดอน' : 'นิวยอร์ก';
  if (dUp >= 0 && dUp <= near && (dDn < 0 || dUp <= dDn)) {
    return build('sessionBreakout', 'buy', 'stop', f.sessionHigh + 0.1 * f.atr15, p.slAtr * f.atr15, p, 0.6,
      'เปิดตลาด' + name + ' ราคาจ่อยอดของ session ก่อน — buy stop เหนือยอด');
  }
  if (dDn >= 0 && dDn <= near) {
    return build('sessionBreakout', 'sell', 'stop', f.sessionLow - 0.1 * f.atr15, p.slAtr * f.atr15, p, 0.6,
      'เปิดตลาด' + name + ' ราคาจ่อฐานของ session ก่อน — sell stop ใต้ฐาน');
  }
  return null;
}

const DETECT = { trendPullback: trendPullback, breakout: breakout, rangeFade: rangeFade, sessionBreakout: sessionBreakout };

function detectCandidates(bars, f, cfg) {
  if (!bars || !f || !(f.atr15 > 0)) return [];
  const out = [];
  for (const s of SETUPS) {
    const c = DETECT[s](bars, f, cfg.setupParams[s]);
    if (c) out.push(c);
  }
  return out;
}
return { SETUPS: SETUPS, detectCandidates: detectCandidates };
})();

GD['engine/sizing.js'] = (function () {
'use strict';
// out.weights for a single instrument: lot size from % risk and SL distance.
function positionSize(o) {
  const dist = Math.abs(o.entry - o.sl);
  if (!(dist > 0)) return { lots: 0, riskAmount: 0 };
  const budget = o.equity * o.riskPct / 100 * o.riskMult;
  const raw = budget / (dist * o.contractSize);
  let lots = Math.floor(raw / o.lotStep + 1e-9) * o.lotStep;
  lots = Math.round(lots * 100) / 100;
  if (lots < o.minLot) lots = 0;
  return { lots: lots, riskAmount: Math.round(lots * dist * o.contractSize * 100) / 100 };
}
return { positionSize: positionSize };
})();

GD['engine/synthetic.js'] = (function () {
'use strict';
const isMarketOpen = GD['engine/market.js'].isMarketOpen;
// Deterministic synthetic XAUUSD-like 5m series for tests and demos (not market data).

const STEP = 300000, DAY = 86400000;
const KIND = {
  up:       { drift: 0.04,  sigma: 0.6, revert: 0 },
  down:     { drift: -0.04, sigma: 0.6, revert: 0 },
  range:    { drift: 0,     sigma: 0.6, revert: 0.02 },
  volatile: { drift: 0,     sigma: 2.4, revert: 0 },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round2(x) { return Math.round(x * 100) / 100; }

function synthetic(opts) {
  const rnd = mulberry32(opts.seed);
  const gauss = function () {
    const u = Math.max(rnd(), 1e-12), v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const base = opts.base === undefined ? 2000 : opts.base;
  const start = Math.ceil(opts.start / STEP) * STEP;
  const out = [];
  let price = base, t = start;
  for (const seg of opts.segments) {
    const p = KIND[seg.kind];
    const anchor = price;
    const end = t + seg.days * DAY;
    for (; t < end; t += STEP) {
      if (!isMarketOpen(t)) continue;
      const o = price;
      const c = o + p.drift - p.revert * (o - anchor) + p.sigma * gauss();
      const h = Math.max(o, c) + Math.abs(p.sigma * 0.5 * gauss());
      const l = Math.min(o, c) - Math.abs(p.sigma * 0.5 * gauss());
      const bar = { t: t, o: round2(o), h: round2(h), l: round2(l), c: round2(c) };
      bar.h = Math.max(bar.h, bar.o, bar.c);
      bar.l = Math.min(bar.l, bar.o, bar.c);
      out.push(bar);
      price = bar.c;
    }
  }
  return out;
}
return { synthetic: synthetic };
})();

GD['engine/trace.js'] = (function () {
'use strict';
// The 26 parts of the agentic trading taxonomy (Hua et al. 2026, Fig. 2) and a trace of which ran.
const PARTS = [
  'in.text', 'in.ohlcv', 'in.chart', 'in.kb', 'in.quant', 'in.backtest',
  'a1', 'a2', 'a3', 'a4', 'a5',
  'b1', 'b2', 'b3', 'b4', 'b5',
  'c1', 'c2', 'c3', 'c4', 'c5',
  'out.factors', 'out.signals', 'out.weights', 'out.orders', 'out.risk',
];

const PART_LABELS = {
  'in.text': 'ข่าว/ปฏิทินเศรษฐกิจ (Textual Data)',
  'in.ohlcv': 'ราคาแท่งเทียน (Price/OHLCV)',
  'in.chart': 'อ่านภาพกราฟ (Visual Charts)',
  'in.kb': 'คลังความรู้/บันทึก (Retrieval/Knowledge Base)',
  'in.quant': 'indicator (Quant Tools)',
  'in.backtest': 'ทดสอบย้อนหลัง (Backtester/Simulator)',
  a1: 'ลำดับ Alpha→Portfolio→Trader (a-1 Sequential)',
  a2: 'วนจูนด้วย backtest (a-2 Iterative)',
  a3: 'ลำดับชั้น 4H→1H→15m→5m (a-3 Hierarchical)',
  a4: 'ตัววางแผนสั่งงาน (a-4 Orchestration)',
  a5: 'คุยกับผู้ใช้ (a-5 Human-collaboration)',
  b1: 'ส่งข้อความตรง (b-1 Direct)',
  b2: 'รวมคะแนนนักวิเคราะห์ (b-2 Aggregation)',
  b3: 'ดีเบต (b-3 Debate)',
  b4: 'คัดสัญญาณ (b-4 Selection)',
  b5: 'ด่านตรวจ/เบรก (b-5 Gating)',
  c1: 'ความจำ (c-1 Memory)',
  c2: 'ทบทวนตัวเอง (c-2 Reflection)',
  c3: 'ปรับน้ำหนักตามผล (c-3 Reward)',
  c4: 'วัดผลงาน (c-4 Performance)',
  c5: 'สภาพตลาด (c-5 Regime)',
  'out.factors': 'ค่า factor (Factors)',
  'out.signals': 'สัญญาณ (Trading Signals)',
  'out.weights': 'ทิศ+ขนาด lot (Portfolio Weights)',
  'out.orders': 'แผนออเดอร์ (Orders/Actions)',
  'out.risk': 'รายงานความเสี่ยง (Risk Reports)',
};

const KNOWN = {};
for (const p of PARTS) KNOWN[p] = true;

function createTrace(now) {
  const entries = [];
  return {
    entries: entries,
    log: function (part, summary, data) {
      if (!KNOWN[part]) throw new Error('unknown part: ' + part);
      entries.push({ part: part, at: now, summary: summary, data: data });
    },
  };
}

function coverage(entries) {
  const cov = {};
  for (const p of PARTS) cov[p] = 0;
  for (const e of entries) if (KNOWN[e.part]) cov[e.part]++;
  return cov;
}
return { PARTS: PARTS, PART_LABELS: PART_LABELS, createTrace: createTrace, coverage: coverage };
})();

GD['engine/cycle.js'] = (function () {
'use strict';
const createTrace = GD['engine/trace.js'].createTrace;
const buildBars = GD['engine/candles.js'].buildBars;
const computeFactors = GD['engine/factors.js'].computeFactors;
const detectRegime = GD['engine/regime.js'].detectRegime;
const trendAnalyst = GD['engine/analysts.js'].trendAnalyst;
const momentumAnalyst = GD['engine/analysts.js'].momentumAnalyst;
const structureAnalyst = GD['engine/analysts.js'].structureAnalyst;
const newsStandIn = GD['engine/analysts.js'].newsStandIn;
const chartStandIn = GD['engine/analysts.js'].chartStandIn;
const kbAnalyst = GD['engine/analysts.js'].kbAnalyst;
const debateStandIn = GD['engine/debate.js'].debateStandIn;
const buildFrame = GD['engine/frame.js'].buildFrame;
const brakeState = GD['engine/brake.js'].brakeState;
const planSteps = GD['engine/planner.js'].planSteps;
const FAST_PARTS = GD['engine/planner.js'].FAST_PARTS;
const SLOW_PARTS = GD['engine/planner.js'].SLOW_PARTS;
const isMarketOpen = GD['engine/market.js'].isMarketOpen;
const recallSimilar = GD['engine/memory.js'].recallSimilar;
const createBus = GD['engine/bus.js'].createBus;
const aggregate = GD['engine/aggregate.js'].aggregate;
const detectCandidates = GD['engine/setups.js'].detectCandidates;
const SETUPS = GD['engine/setups.js'].SETUPS;
const selectTop = GD['engine/select.js'].selectTop;
const gradeOf = GD['engine/select.js'].gradeOf;
const positionSize = GD['engine/sizing.js'].positionSize;
const gate = GD['engine/gate.js'].gate;
const explainPlan = GD['engine/human.js'].explainPlan;
// The two cycles. Slow: 4H/1H → regime, news, chart, debate → frame. Fast: 5m/15m → plan.
// `o.parts` (Set of part ids) switches parts off for ablation; behaviour when off = NEUTRAL in backtest.js.
// `o.bars` lets the backtest pass precomputed windows (identical to buildBars on the live path).

// Each live cycle reads at most this many recent 5m bars (enough for every TF_WINDOW).
const WINDOW_5M = 3600;
const MIN = 60000;
const RISK_TH = { dailyLoss: 'ขาดทุนถึงเพดาน', maxTrades: 'ครบจำนวนไม้' };

function recent(m5) { return m5.length > WINDOW_5M ? m5.slice(m5.length - WINDOW_5M) : m5; }
function has(steps, p) { return steps.indexOf(p) >= 0; }
function partOn(o, p) { return !o.parts || o.parts.has(p); }
function neutral(agent, reason) { return { agent: agent, score: 0, confidence: 0, reason: reason, source: 'rules' }; }
// The kb analyst reads only outcomes (r); recalling from them keeps fresh signals from crowding them out.
function withOutcome(mem) { return (mem || []).filter(function (m) { return typeof m.r === 'number'; }); }
function makeLog(trace, o) { return function (p, s) { if (partOn(o, p)) trace.log(p, s); }; }

function barsAndFactors(o, cfg) {
  const bars = o.bars || buildBars(recent(o.m5), o.now);
  const enough = o.bars ? true : o.m5.length >= cfg.warmupBars5m;
  return { bars: bars, f: enough ? computeFactors(bars, cfg) : null };
}

function runSlowCycle(o) {
  const cfg = o.cfg, now = o.now, ai = o.ai || {};
  const trace = createTrace(now), log = makeLog(trace, o);
  const brake = brakeState(o.trades || [], now, o.equity, cfg);
  let steps = planSteps('slow', { now: now, brake: brake, calendar: o.calendar, cfg: cfg });
  if (!partOn(o, 'a4')) steps = isMarketOpen(now) ? SLOW_PARTS.slice() : [];
  if (!steps.length) return { status: 'closed', frame: null, regime: null, trace: trace };
  log('a4', 'รอบภาพใหญ่: ' + steps.join(', '));
  const bf = barsAndFactors(o, cfg), bars = bf.bars, f = bf.f;
  log('in.ohlcv', 'แท่ง 1H ' + bars.h1.length + ' · 4H ' + bars.h4.length);
  if (!f) return { status: 'insufficient-data', frame: null, regime: null, trace: trace };
  log('in.quant', 'ATR1H ' + f.atr1h.toFixed(2) + ' · ADX4H ' + f.adx4h.toFixed(1));
  let regime = detectRegime(f, cfg);
  if (!partOn(o, 'c5')) regime = { regime: 'range', adx: regime.adx, atrPct: regime.atrPct, trend4h: regime.trend4h };
  log('c5', 'regime ' + regime.regime);

  let usedAi = false, news, chart, debate;
  const textOn = partOn(o, 'in.text');
  if (ai.news && textOn) { news = ai.news; usedAi = true; }
  else news = textOn && has(steps, 'in.text') ? newsStandIn(o.calendar, now, cfg) : neutral('news', 'ไม่มีข่าวสำคัญใกล้ๆ');
  if (has(steps, 'in.text')) log('in.text', news.reason);
  if (!partOn(o, 'in.chart')) chart = neutral('chart', 'ปิดส่วนอ่านกราฟ');
  else if (ai.chart) { chart = ai.chart; usedAi = true; } else chart = chartStandIn(bars);
  log('in.chart', chart.reason);
  let kb = neutral('kb', 'ปิดส่วนความจำ');
  if (partOn(o, 'in.kb') && partOn(o, 'c1')) {
    const similar = recallSimilar(withOutcome(o.memory), { regime: regime.regime, session: f.session, setup: null, side: null }, 5);
    log('c1', 'ค้นความจำได้ ' + similar.length + ' รายการ');
    kb = kbAnalyst(similar);
    log('in.kb', kb.reason);
  }
  const votes = [trendAnalyst(f), momentumAnalyst(f), structureAnalyst(f), news, chart, kb];
  if (!partOn(o, 'b3')) {
    const follow = regime.regime === 'bull' ? 'long' : regime.regime === 'bear' ? 'short' : 'neutral';
    debate = { verdict: follow, longCase: [], shortCase: [], source: 'rules' };
  } else if (ai.debate) { debate = ai.debate; usedAi = true; }
  else if (has(steps, 'b3')) debate = debateStandIn(votes);
  else debate = { verdict: 'no-trade', longCase: [], shortCase: [], source: 'rules' };
  if (has(steps, 'b3') || ai.debate) log('b3', 'ดีเบต: ' + debate.verdict);
  const frame = buildFrame({ regime: regime, debate: debate, votes: { news: news, chart: chart },
    calendar: textOn ? o.calendar : [], now: now, cfg: cfg, source: usedAi ? 'ai' : 'rules' });
  if (!partOn(o, 'c5')) { frame.allowedSetups = SETUPS.slice(); frame.riskMult = 1; }
  log('a3', 'กรอบ: ' + frame.allowedSide + ' · ' + frame.allowedSetups.join('/'));
  return { status: 'ok', frame: frame, regime: regime, factors: f, votes: votes, trace: trace };
}

function runFastCycle(o) {
  const cfg = o.cfg, now = o.now;
  const trace = createTrace(now), log = makeLog(trace, o);
  const brake = brakeState(o.trades || [], now, o.equity, cfg);
  let steps = planSteps('fast', { now: now, brake: brake, calendar: o.calendar, cfg: cfg });
  if (!partOn(o, 'a4')) steps = isMarketOpen(now) ? FAST_PARTS.slice() : [];
  const res = { status: 'ok', brake: brake, votes: [], agg: null, candidates: [], plan: null, gate: null,
    messages: [], memoryEntries: [], trace: trace };
  if (!steps.length) { res.status = 'closed'; return res; }
  log('a4', 'รอบหาจุดเข้า: ' + steps.length + ' ขั้น');
  const bf = barsAndFactors(o, cfg), bars = bf.bars, f = bf.f;
  log('in.ohlcv', 'แท่ง 5m ' + bars.m5.length + ' · 15m ' + bars.m15.length);
  if (!f) { res.status = 'insufficient-data'; return res; }
  res.factors = f;
  log('in.quant', 'ATR15 ' + f.atr15.toFixed(2) + ' · RSI15 ' + f.rsi15.toFixed(0));
  log('out.factors', 'price ' + f.price.toFixed(2) + ' · trend4H ' + f.trend4h + ' · atr%1H ' + f.atrPct1h.toFixed(2));
  log('out.risk', 'ไม้วันนี้ ' + brake.tradesToday + '/' + cfg.brake.maxTradesPerDay + ' · ขาดทุน ' +
    brake.lossTodayPct.toFixed(2) + '%/' + cfg.brake.dailyLossLockPct + '%' + (brake.locked ? ' · ล็อก: ' + RISK_TH[brake.lockReason] : ''));
  if (brake.locked && partOn(o, 'a4')) { res.status = 'locked'; return res; }
  if (!o.frame) { res.status = 'no-setup'; return res; }
  const hierarchy = partOn(o, 'a3');
  const frame = hierarchy ? o.frame : Object.assign({}, o.frame, { allowedSide: 'both', allowedSetups: SETUPS.slice() });

  // Analysts: news and chart readings come from the slow layer's frame (AI or rules).
  const news = partOn(o, 'in.text') ? frame.votes.news : neutral('news', 'ปิดส่วนข่าว');
  const chart = partOn(o, 'in.chart') ? frame.votes.chart : neutral('chart', 'ปิดส่วนอ่านกราฟ');
  log('in.text', news.reason);
  log('in.chart', chart.reason);
  const memOn = partOn(o, 'in.kb') && partOn(o, 'c1');
  let kb = neutral('kb', 'ปิดส่วนความจำ');
  if (memOn) {
    const similar = recallSimilar(withOutcome(o.memory), { regime: frame.regime, session: f.session, setup: null, side: null }, 5);
    log('c1', 'ค้นความจำได้ ' + similar.length + ' รายการ');
    kb = kbAnalyst(similar);
    log('in.kb', kb.reason);
  }
  const votes = [trendAnalyst(f), momentumAnalyst(f), structureAnalyst(f), news, chart, kb];
  res.votes = votes;

  // b-1: risk talks to alpha directly when volatility is abnormal.
  const bus = createBus(trace);
  if (partOn(o, 'b1') && f.atrPct1h >= cfg.regime.highVolPct) bus.post('risk', 'alpha', 'ATR สูงผิดปกติ — งดเข้าแบบทันที');
  const noMarket = bus.inbox('alpha').length > 0;
  res.messages = bus.messages;

  const agg = partOn(o, 'b2') ? aggregate(votes, o.weights || {}) : aggregate([votes[0]], {});
  res.agg = agg;
  log('b2', 'คะแนนรวม ' + agg.score.toFixed(2) + ' (มั่นใจ ' + agg.confidence.toFixed(2) + ')');

  const health = partOn(o, 'c4') ? (o.setupHealth || {}) : {};
  const cands = detectCandidates(bars, f, cfg).filter(function (c) {
    return frame.allowedSetups.indexOf(c.setup) >= 0 && health[c.setup] !== 'paused' && !(noMarket && c.entryType === 'market');
  });
  res.candidates = cands;
  log('a3', 'กรอบ ' + frame.allowedSide + ' → setup ที่เข้าเกณฑ์ ' + cands.length + ' แบบ');
  if (!cands.length) { res.status = 'no-setup'; return res; }

  const top = partOn(o, 'b4') ? selectTop(cands, agg, cfg.kTop)[0] : { cand: cands[0], score: cands[0].strength };
  log('b4', 'เลือก ' + top.cand.setup + ' ' + top.cand.side + ' คะแนน ' + top.score.toFixed(2));
  const c = top.cand;
  const size = positionSize({ equity: o.equity, riskPct: cfg.riskPct, riskMult: frame.riskMult, entry: c.entry, sl: c.sl,
    contractSize: cfg.contractSize, minLot: cfg.minLot, lotStep: cfg.lotStep });
  log('out.weights', (c.side === 'buy' ? 'long ' : 'short ') + size.lots.toFixed(2) + ' lot · เสี่ยง $' + size.riskAmount.toFixed(2));
  const risk = Math.abs(c.entry - c.sl);
  const plan = {
    setup: c.setup, side: c.side, entryType: c.entryType, entry: c.entry, sl: c.sl, tp1: c.tp1, tp2: c.tp2,
    strength: c.strength, reason: c.reason, id: 'p' + now, createdAt: now,
    validUntil: now + cfg.plan.validBars15m * 15 * MIN, lots: size.lots, riskAmount: size.riskAmount,
    rr: risk > 0 ? Math.abs(c.tp1 - c.entry) / risk : 0, score: top.score, grade: 'C', explanation: [],
  };
  log('a1', 'Alpha ' + c.setup + ' → Portfolio ' + size.lots.toFixed(2) + ' lot → Trader ' + c.entryType);
  log('out.orders', c.side + ' ' + c.entryType + ' ' + c.entry + ' SL ' + c.sl + ' TP ' + c.tp1 + '/' + c.tp2);
  let g;
  if (partOn(o, 'b5')) g = gate({ cand: c, lots: size.lots, brake: brake, frame: frame, f: f, now: now, cfg: cfg });
  else {
    const lotOk = size.lots >= cfg.minLot;
    g = { approved: lotOk, checks: [{ rule: 'minLot', ok: lotOk, detail: lotOk ? 'lot ' + size.lots.toFixed(2) : 'lot ต่ำกว่าขั้นต่ำ' }] };
  }
  res.gate = g;
  log('b5', g.approved ? 'ผ่าน' : 'ไม่ผ่าน: ' + g.checks.filter(function (x) { return !x.ok; }).map(function (x) { return x.rule; }).join(', '));
  const aligned = hierarchy ? frame.allowedSide === c.side : true;
  plan.grade = gradeOf(top.score, g.approved, aligned, cfg);
  log('out.signals', 'เกรด ' + plan.grade + ' ' + c.side);
  if (partOn(o, 'a5')) {
    plan.explanation = explainPlan(plan, g, votes, frame, cfg);
    log('a5', 'คำอธิบาย ' + plan.explanation.length + ' บรรทัด');
  }
  if (memOn) {
    res.memoryEntries = [{ id: 'sig-' + plan.id, at: now, kind: 'signal',
      situation: { regime: frame.regime, session: f.session, setup: c.setup, side: c.side },
      text: 'เกรด ' + plan.grade + ' ' + c.setup + ' ' + c.side, r: null }];
    log('c1', 'บันทึกสัญญาณลงความจำ');
  }
  res.plan = plan;
  return res;
}
return { WINDOW_5M: WINDOW_5M, runSlowCycle: runSlowCycle, runFastCycle: runFastCycle };
})();

GD['engine/backtest.js'] = (function () {
'use strict';
const PARTS = GD['engine/trace.js'].PARTS;
const createTrace = GD['engine/trace.js'].createTrace;
const normalize = GD['engine/candles.js'].normalize;
const resampleAll = GD['engine/candles.js'].resampleAll;
const barsAt = GD['engine/candles.js'].barsAt;
const dayStart = GD['engine/market.js'].dayStart;
const slowDue = GD['engine/planner.js'].slowDue;
const runSlowCycle = GD['engine/cycle.js'].runSlowCycle;
const runFastCycle = GD['engine/cycle.js'].runFastCycle;
const trackOutcome = GD['engine/outcome.js'].trackOutcome;
const pnlOf = GD['engine/outcome.js'].pnlOf;
const updateWeights = GD['engine/reward.js'].updateWeights;
const rewardRecords = GD['engine/reward.js'].rewardRecords;
const metrics = GD['engine/performance.js'].metrics;
const setupHealth = GD['engine/performance.js'].setupHealth;
const remember = GD['engine/memory.js'].remember;
const reflectDay = GD['engine/reflect.js'].reflectDay;
// Backtester: walks closed 5m bars, runs the slow/fast cycles as live would, simulates a user who takes
// every grade-A plan the gate approves, and runs a nightly-lite adaptation at each trading-day boundary.
// No bar after the current one is ever passed to a cycle or to outcome tracking.

const BAR = 300000;

const MINIMAL_PARTS = ['in.ohlcv', 'in.quant', 'a1', 'b5', 'out.factors', 'out.signals', 'out.weights', 'out.orders', 'out.risk'];

// What each optional part does when switched off (ablation). Shown by the CLI.
const NEUTRAL = {
  'in.text': 'ข่าว: ความมั่นใจ 0 และไม่มีช่วงงดเทรด',
  'in.chart': 'อ่านกราฟ: ความมั่นใจ 0',
  'in.kb': 'คลังความรู้: ความมั่นใจ 0 และไม่บันทึกความจำ',
  'c1': 'ความจำ: ไม่ค้นและไม่บันทึก',
  'a3': 'ไม่ใช้กรอบ 4H/1H กำหนดฝั่งและ setup (ฝั่ง both ทุก setup)',
  'a4': 'ทุกขั้นทำงานทุกรอบ ไม่ข้าม',
  'a5': 'ไม่มีคำอธิบายแผน',
  'b1': 'ไม่มีข้อความตรงระหว่างเอเจนต์ (alpha ยังเข้าแบบทันทีได้)',
  'b2': 'ใช้เฉพาะโหวตเทรนด์',
  'b3': 'ไม่ดีเบต ใช้ฝั่งตาม regime',
  'b4': 'เลือก setup ตัวแรก คะแนน = strength',
  'b5': 'Gate ผ่านทุกอย่าง ยกเว้น lot ต่ำกว่าขั้นต่ำ',
  'c2': 'ไม่สรุปบทเรียนรายวัน',
  'c3': 'น้ำหนักนักวิเคราะห์คงที่ 1',
  'c4': 'ทุก setup ทำงาน ไม่พักตามผลงาน',
  'c5': 'regime คงที่ range, riskMult 1, ทุก setup',
  'a2': 'ไม่จูนพารามิเตอร์ (จูนเฉพาะรอบกลางคืนจริง)',
  'in.backtest': 'ไม่รัน backtest ซ้อน (ใช้เฉพาะรอบกลางคืนจริง)',
};

function round2(x) { return Math.round(x * 100) / 100; }
function addCoverage(cov, entries) { for (const e of entries) cov[e.part]++; }

function runBacktest(o) {
  const cfg = o.cfg, parts = o.parts || null, calendar = o.calendar || [];
  const on = function (p) { return !parts || parts.has(p); };
  const m5 = normalize(o.m5), series = resampleAll(m5);
  let equity = typeof o.startEquity === 'number' ? o.startEquity : cfg.equity;
  const cov = {}; for (const p of PARTS) cov[p] = 0;
  const trades = [], paper = [], equityCurve = [], gradeCounts = { A: 0, B: 0, C: 0 };
  const lastSignal = {};
  let memory = [], weights = {}, health = {}, frame = null, lastSlowAt = null, day = null, active = null;
  if (m5.length > cfg.warmupBars5m) equityCurve.push({ t: m5[cfg.warmupBars5m].t, equity: equity });

  function closeTrade(tr, oc) {
    tr.exitAt = oc.exitAt; tr.exitPrice = oc.exitPrice; tr.r = oc.r;
    tr.pnl = round2(pnlOf({ side: tr.side, fillPrice: tr.entry, exitPrice: oc.exitPrice, lots: tr.lots }, cfg));
    equity = round2(equity + tr.pnl);
    equityCurve.push({ t: oc.exitAt, equity: equity });
  }

  // The simulated user's order: pending until filled, then an open Trade, then closed.
  function stepActive(i) {
    const oc = trackOutcome(active.plan, m5.slice(active.from, i + 1), cfg);
    if (oc.status === 'pending') return;
    if (oc.status === 'expired') { active = null; return; }
    if (!active.trade) {
      const p = active.plan;
      active.trade = { id: 'bt-' + p.id, at: oc.fillAt, side: p.side, lots: p.lots, entry: oc.fillPrice, sl: p.sl, tp: p.tp1,
        exitAt: null, exitPrice: null, pnl: null, planId: p.id, kind: 'on-plan', setup: p.setup, grade: p.grade, r: null };
      trades.push(active.trade);
    }
    if (oc.status === 'tp' || oc.status === 'sl') { closeTrade(active.trade, oc); active = null; }
  }

  // Paper records resolve only from bars up to the current one.
  function resolvePaper(i) {
    const fresh = [];
    for (const rec of paper) {
      if (rec.done) continue;
      const oc = trackOutcome(rec.plan, m5.slice(rec.from, i + 1), cfg);
      if (oc.status === 'expired') { rec.done = true; rec.outcome = oc; continue; }
      if (oc.status !== 'tp' && oc.status !== 'sl') continue;
      rec.done = true; rec.outcome = oc;
      fresh.push(rec);
    }
    return fresh;
  }

  function nightly(i, now, from) {
    const trace = createTrace(now);
    const fresh = resolvePaper(i);
    const memOn = on('c1') && on('in.kb');
    if (memOn) {
      for (const rec of fresh) {
        memory = remember(memory, { id: 'out-' + rec.plan.id, at: rec.outcome.exitAt, kind: 'outcome', situation: rec.situation,
          text: (rec.outcome.status === 'tp' ? 'ถึง TP ' : 'โดน SL ') + rec.plan.setup + ' ' + rec.plan.side, r: rec.outcome.r }, cfg);
      }
      trace.log('c1', 'บันทึกผลสัญญาณ ' + fresh.length + ' รายการลงความจำ');
    }
    if (on('c3')) {
      weights = updateWeights(weights, rewardRecords(fresh), cfg);
      trace.log('c3', 'ปรับน้ำหนักจาก ' + fresh.length + ' สัญญาณ');
    }
    if (on('c4')) {
      const recs = paper.filter(function (r) { return r.outcome && typeof r.outcome.r === 'number'; })
        .map(function (r) { return { setup: r.plan.setup, at: r.outcome.exitAt, r: r.outcome.r }; });
      health = setupHealth(recs, cfg, now);
      const paused = Object.keys(health).filter(function (k) { return health[k] === 'paused'; });
      trace.log('c4', paused.length ? 'พัก setup: ' + paused.join(', ') : 'ทุก setup ทำงาน');
    }
    if (on('c2') && from !== null) {
      const ref = reflectDay({ trades: trades, paper: paper, from: from, to: dayStart(now, cfg) });
      if (memOn) {
        memory = remember(memory, { id: 'lesson-' + from, at: now, kind: 'lesson',
          situation: { regime: frame ? frame.regime : 'range', session: 'off', setup: null, side: null },
          text: ref.lessons.join(' · '), r: null }, cfg);
      }
      trace.log('c2', ref.lessons[ref.lessons.length - 1]);
    }
    addCoverage(cov, trace.entries);
  }

  for (let i = cfg.warmupBars5m; i < m5.length; i++) {
    const now = m5[i].t + BAR;
    const d = dayStart(now, cfg);
    if (day !== d) { nightly(i, now, day); day = d; }
    if (active) stepActive(i);

    const bars = barsAt(series, now);
    const base = { bars: bars, now: now, cfg: cfg, parts: parts, trades: trades, equity: equity, memory: memory,
      weights: on('c3') ? weights : {}, setupHealth: on('c4') ? health : {}, calendar: on('in.text') ? calendar : [] };
    if (slowDue(lastSlowAt, now, base.calendar, cfg)) {
      const slow = runSlowCycle(base);
      addCoverage(cov, slow.trace.entries);
      if (slow.status === 'ok') { frame = slow.frame; lastSlowAt = now; }
    }
    base.frame = frame;
    const fast = runFastCycle(base);
    addCoverage(cov, fast.trace.entries);
    const plan = fast.plan;
    if (!plan) continue;

    if (!active && plan.grade === 'A' && fast.gate.approved) active = { plan: plan, from: i + 1, trade: null };
    const key = plan.setup + '|' + plan.side + '|' + plan.grade;
    if (lastSignal[key] && now < lastSignal[key]) continue;
    lastSignal[key] = plan.validUntil;
    gradeCounts[plan.grade]++;
    if (plan.grade !== 'C') {
      paper.push({ plan: plan, from: i + 1, votes: fast.votes, done: false, outcome: null,
        situation: { regime: frame.regime, session: fast.factors.session, setup: plan.setup, side: plan.side } });
    }
    if (on('c1') && on('in.kb')) for (const e of fast.memoryEntries) memory = remember(memory, e, cfg);
  }
  if (m5.length > cfg.warmupBars5m) resolvePaper(m5.length - 1);

  const closed = trades.filter(function (t) { return t.pnl !== null; });
  const assumptions = [
    'ส่วนที่ใช้ AI ถูกแทนด้วยกฎใน backtest',
    'ผู้ใช้เข้าทุกสัญญาณเกรด A ที่ผ่าน Gate',
    'ต้นทุน: spread ' + cfg.spread + ', slippage ' + cfg.slippage + ', ค่าคอม ' + (cfg.commissionPerLot || 0) + '/lot',
    'ราคาเป็น bid · SL กับ TP แตะแท่งเดียวกันนับเป็น SL · gap ผ่าน SL ออกที่ราคาเปิด',
    'ออกทั้งไม้ที่ TP1',
  ];
  if (!calendar.length) assumptions.push('ไม่มีปฏิทินข่าว');
  if (parts) assumptions.push('ส่วนที่ปิด: ' + PARTS.filter(function (p) { return !parts.has(p); }).join(', '));
  return {
    trades: closed, metrics: metrics(closed.map(function (t) { return t.r; })), equityCurve: equityCurve, coverage: cov,
    gradeCounts: gradeCounts, paper: paper.map(function (r) { return { plan: r.plan, outcome: r.outcome }; }),
    weights: weights, assumptions: assumptions,
  };
}

function runAblation(o) {
  const full = runBacktest({ m5: o.m5, cfg: o.cfg, calendar: o.calendar });
  const minimal = runBacktest({ m5: o.m5, cfg: o.cfg, calendar: o.calendar, parts: new Set(MINIMAL_PARTS) });
  const perPart = {};
  for (const p of o.extraParts || []) {
    const r = runBacktest({ m5: o.m5, cfg: o.cfg, calendar: o.calendar,
      parts: new Set(PARTS.filter(function (x) { return x !== p; })) });
    perPart[p] = { metrics: r.metrics, gradeCounts: r.gradeCounts };
  }
  return { full: full, minimal: minimal, perPart: perPart };
}
return { MINIMAL_PARTS: MINIMAL_PARTS, NEUTRAL: NEUTRAL, runBacktest: runBacktest, runAblation: runAblation };
})();

GD['engine/tune.js'] = (function () {
'use strict';
const runBacktest = GD['engine/backtest.js'].runBacktest;
const metrics = GD['engine/performance.js'].metrics;
// a-2 Iterative tuning: try up to 12 parameter sets for one setup on the first 70% of history,
// and adopt the best only if it also beats the current set out-of-sample (last 30%) by a margin.

const MAX_GRID = 12, MARGIN = 0.05;

function withParams(cfg, setup, params) {
  const sp = {};
  for (const k of Object.keys(cfg.setupParams)) sp[k] = cfg.setupParams[k];
  sp[setup] = params;
  return Object.assign({}, cfg, { setupParams: sp });
}

function score(m5, cfg, setup) {
  const rs = runBacktest({ m5: m5, cfg: cfg }).trades
    .filter(function (t) { return t.setup === setup; }).map(function (t) { return t.r; });
  return metrics(rs);
}

function tuneSetup(o) {
  const cfg = o.cfg, setup = o.setup, grid = o.grid || [];
  if (grid.length > MAX_GRID) throw new Error('tuneSetup: grid has ' + grid.length + ' sets, max ' + MAX_GRID);
  const current = cfg.setupParams[setup];
  const k = Math.floor(o.m5.length * 0.7);
  // The test run starts warmupBars5m before the split: those bars are indicator history only, every test trade is after it.
  const train = o.m5.slice(0, k), test = o.m5.slice(Math.max(0, k - cfg.warmupBars5m));
  let best = null, runs = 0;
  for (const g of grid) {
    const params = Object.assign({}, current, g);
    const m = score(train, withParams(cfg, setup, params), setup); runs++;
    if (!best || m.expectancy > best.trainExpectancy) best = { params: params, trainExpectancy: m.expectancy, trainN: m.n };
  }
  const curTest = score(test, cfg, setup); runs++;
  let chosenTest = curTest;
  if (best) { chosenTest = score(test, withParams(cfg, setup, best.params), setup); runs++; }
  const accepted = !!best && chosenTest.expectancy > curTest.expectancy + MARGIN && chosenTest.n >= cfg.perf.minN;
  const trainBest = best ? { params: best.params, trainExpectancy: best.trainExpectancy, trainN: best.trainN,
    testExpectancy: chosenTest.expectancy, testN: chosenTest.n } : null;
  if (o.trace) {
    o.trace.log('in.backtest', 'backtest ' + runs + ' รอบ (train 70% / test 30%) สำหรับ ' + setup);
    o.trace.log('a2', accepted
      ? 'จูน ' + setup + ': ใช้ค่าใหม่ (test ' + chosenTest.expectancy.toFixed(2) + 'R เทียบ ' + curTest.expectancy.toFixed(2) + 'R)'
      : 'จูน ' + setup + ': คงค่าเดิม');
  }
  return {
    chosen: accepted ? best.params : current, current: current, trainBest: trainBest,
    testExpectancy: { current: curTest.expectancy, chosen: chosenTest.expectancy }, accepted: accepted, iterations: grid.length,
  };
}
return { tuneSetup: tuneSetup };
})();

GD['engine/nightly.js'] = (function () {
'use strict';
const createTrace = GD['engine/trace.js'].createTrace;
const normalize = GD['engine/candles.js'].normalize;
const dayStart = GD['engine/market.js'].dayStart;
const sessionOf = GD['engine/market.js'].sessionOf;
const planSteps = GD['engine/planner.js'].planSteps;
const trackOutcome = GD['engine/outcome.js'].trackOutcome;
const updateWeights = GD['engine/reward.js'].updateWeights;
const rewardRecords = GD['engine/reward.js'].rewardRecords;
const metrics = GD['engine/performance.js'].metrics;
const setupHealth = GD['engine/performance.js'].setupHealth;
const reflectDay = GD['engine/reflect.js'].reflectDay;
const remember = GD['engine/memory.js'].remember;
const tuneSetup = GD['engine/tune.js'].tuneSetup;
// The nightly pass (after the 05:00 BKK day cut): settle paper signals, learn (c-3 reward, c-4 performance,
// c-2 reflection, c-1 memory), tune setups (a-2 on in.backtest), and summarise the risk picture.

const BAR = 300000, DAY = 86400000;
const FINAL = { tp: true, sl: true, expired: true };

function runNightly(o) {
  const cfg = o.cfg, now = o.now, trace = createTrace(now);
  trace.log('a4', 'รอบกลางคืน: ' + planSteps('nightly', { now: now }).join(', '));
  const m5 = normalize(o.m5).filter(function (b) { return b.t + BAR <= now; });

  // Re-track paper signals that are still pending or open, using closed bars only.
  const fresh = [];
  const paper = (o.paper || []).map(function (rec) {
    if (rec.outcome && FINAL[rec.outcome.status]) return rec;
    const oc = trackOutcome(rec.plan, m5, cfg);
    const next = Object.assign({}, rec, { outcome: oc });
    if (oc.status === 'tp' || oc.status === 'sl') fresh.push(next);
    return next;
  });

  const weights = updateWeights(o.weights || {}, rewardRecords(fresh), cfg);
  trace.log('c3', 'ปรับน้ำหนักนักวิเคราะห์จาก ' + fresh.length + ' สัญญาณที่จบแล้ว');

  const resolved = paper.filter(function (p) { return p.outcome && typeof p.outcome.r === 'number'; });
  const health = setupHealth(resolved.map(function (p) { return { setup: p.plan.setup, at: p.outcome.exitAt, r: p.outcome.r }; }), cfg, now);
  const perf = metrics(resolved.filter(function (p) { return p.plan.grade === 'A'; }).map(function (p) { return p.outcome.r; }));
  const paused = Object.keys(health).filter(function (k) { return health[k] === 'paused'; });
  trace.log('c4', 'เกรด A: ' + perf.n + ' สัญญาณ · expectancy ' + perf.expectancy.toFixed(2) + 'R'
    + (paused.length ? ' · พัก ' + paused.join(', ') : ''));

  const to = dayStart(now, cfg), from = to - DAY;
  const reflection = reflectDay({ trades: o.trades, paper: paper, from: from, to: to });
  const ai = o.ai || {};
  if (ai.reflection && ai.reflection.lessons) { reflection.lessons = ai.reflection.lessons.slice(); reflection.source = 'ai'; }
  trace.log('c2', reflection.lessons.join(' · '));

  let memory = o.memory || [];
  for (const p of fresh) {
    const sit = p.situation || { regime: 'unknown', session: sessionOf(p.plan.createdAt), setup: p.plan.setup, side: p.plan.side };
    memory = remember(memory, { id: 'out-' + p.plan.id, at: p.outcome.exitAt, kind: 'outcome', situation: sit,
      text: (p.outcome.status === 'tp' ? 'ถึง TP ' : 'โดน SL ') + p.plan.setup + ' ' + p.plan.side, r: p.outcome.r }, cfg);
  }
  memory = remember(memory, { id: 'lesson-' + from, at: now, kind: 'lesson',
    situation: { regime: 'unknown', session: 'off', setup: null, side: null }, text: reflection.lessons.join(' · '), r: null }, cfg);
  trace.log('c1', 'บันทึกผลสัญญาณ ' + fresh.length + ' รายการ และบทเรียนวันนี้ลงความจำ');

  const tuned = {};
  const grids = o.tuneGrids || {};
  for (const s of Object.keys(grids)) tuned[s] = tuneSetup({ m5: m5, setup: s, grid: grids[s], cfg: cfg, trace: trace });

  const day = reflection.onPlan, off = reflection.offPlan, un = reflection.unlogged;
  const pnl = Math.round((day.pnl + off.pnl + un.pnl) * 100) / 100;
  trace.log('out.risk', 'สรุปวัน: ' + (day.n + off.n + un.n) + ' ไม้ · P/L ' + (pnl < 0 ? '−$' : '+$') + Math.abs(pnl).toFixed(2)
    + ' · ไม้นอกแผน ' + off.n);
  return { paper: paper, weights: weights, setupHealth: health, metrics: perf, reflection: reflection, memory: memory,
    tuned: tuned, trace: trace };
}
return { runNightly: runNightly };
})();

GD['gas/ai.js'] = (function () {
'use strict';
const dayStart = GD['engine/market.js'].dayStart;
// Gemini: คำขอแบบ JSON ตาม schema, ตัวตรวจคำตอบ (ตัดราคา/lot ทิ้งเสมอ), งบรายวัน และโหมด "AI ออฟไลน์"

const MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
const MIN = 60000, H = 60 * MIN;
const RULES = 'กติกา: ห้ามระบุราคา จุด SL จุด TP แนวราคา หรือขนาด lot ใดๆ ในคำตอบ ตอบเป็นภาษาไทยตามรูปแบบ JSON ที่กำหนดเท่านั้น\n' +
  'Rules: Never output prices, price levels, stop-loss, take-profit or lot sizes. Answer in Thai, using only the given JSON schema.';

const VOTE_SCHEMA = { type: 'OBJECT', properties: { score: { type: 'NUMBER' }, confidence: { type: 'NUMBER' }, reason_th: { type: 'STRING' } },
  required: ['score', 'confidence', 'reason_th'] };
const POINTS_SCHEMA = { type: 'OBJECT', properties: { points_th: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['points_th'] };
const LESSONS_SCHEMA = { type: 'OBJECT', properties: { lessons_th: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['lessons_th'] };

function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
function num(x) { return typeof x === 'number' && isFinite(x); }
function strs(a, n, len) {
  if (!Array.isArray(a)) return null;
  return a.filter(function (s) { return typeof s === 'string' && s.trim(); }).slice(0, n).map(function (s) { return s.trim().slice(0, len); });
}
function pad(n) { return (n < 10 ? '0' : '') + n; }
function bkk(t) {
  const d = new Date(t + 7 * H);
  return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
}
function fx(x, d) { return num(x) ? x.toFixed(d) : '-'; }

function geminiRequest(o) {
  const body = { contents: [{ role: 'user', parts: o.parts }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: o.schema, temperature: 0.2 } };
  return { url: API + o.model + ':generateContent', headers: { 'x-goog-api-key': o.key, 'Content-Type': 'application/json' },
    payload: JSON.stringify(body) };
}

function fail(error, code) {
  return { ok: false, error: error, retryable: code === 429 || code >= 500, modelGone: code === 404 };
}

function parseGemini(code, text) {
  let j = null;
  try { j = JSON.parse(text); } catch (e) { j = null; }
  if (code !== 200) return fail('Gemini ตอบ HTTP ' + code + (j && j.error && j.error.status ? ' ' + j.error.status : ''), code);
  if (!isObj(j)) return fail('Gemini ตอบข้อมูลที่อ่านไม่ได้', 0);
  if (j.promptFeedback && j.promptFeedback.blockReason) return fail('Gemini ปฏิเสธคำขอ (' + j.promptFeedback.blockReason + ')', 0);
  const c = j.candidates && j.candidates[0];
  const parts = c && c.content && c.content.parts;
  const out = Array.isArray(parts) ? parts.map(function (p) { return p && typeof p.text === 'string' ? p.text : ''; }).join('') : '';
  if (!out) return fail('Gemini ไม่ได้ส่งคำตอบมา', 0);
  let v = null;
  try { v = JSON.parse(out); } catch (e) { v = null; }
  if (!isObj(v)) return fail('Gemini ตอบไม่ใช่ JSON ตามรูปแบบ', 0);
  return { ok: true, value: v };
}

function toVote(agent, obj) {
  if (!isObj(obj) || !num(obj.score) || !num(obj.confidence)) return null;
  return { agent: agent, score: clamp(obj.score, -1, 1), confidence: clamp(obj.confidence, 0, 1),
    reason: typeof obj.reason_th === 'string' ? obj.reason_th.slice(0, 300) : '', source: 'ai' };
}

function toDebate(obj) {
  if (!isObj(obj) || ['long', 'short', 'no-trade'].indexOf(obj.verdict) < 0) return null;
  const longCase = obj.longCase === undefined ? [] : strs(obj.longCase, 5, 200);
  const shortCase = obj.shortCase === undefined ? [] : strs(obj.shortCase, 5, 200);
  if (!longCase || !shortCase) return null;
  const d = { verdict: obj.verdict, longCase: longCase, shortCase: shortCase, source: 'ai' };
  if (typeof obj.viewReply === 'string' && obj.viewReply.trim()) d.viewReply = obj.viewReply.trim().slice(0, 400);
  return d;
}

function toLessons(obj) {
  const l = isObj(obj) ? strs(obj.lessons_th, 3, 200) : null;
  return l && l.length ? l : null;
}

function prompt(text, schema, check) { return { parts: [{ text: text + '\n\n' + RULES }], schema: schema, check: check }; }

function newsPrompt(events, titles, now) {
  const ev = (events || []).map(function (e) {
    return '- ' + bkk(e.t) + ' น. (เวลาไทย, ' + Math.round((e.t - now) / MIN) + ' นาทีจากตอนนี้) ' + e.currency + ' ' + e.title + ' [' + e.impact + ']';
  });
  const tl = (titles || []).map(function (t) { return '- ' + t; });
  return prompt('คุณเป็นนักวิเคราะห์ข่าวของทองคำ (XAU/USD) ตอนนี้ ' + bkk(now) + ' น. เวลาไทย\n' +
    'ให้คะแนนผลของข่าวต่อราคาทองในอีกไม่กี่ชั่วโมงข้างหน้า: score จาก -1 (ลบต่อทอง) ถึง +1 (บวกต่อทอง), confidence 0 ถึง 1, reason_th สั้นๆ ไม่เกิน 200 ตัวอักษร\n' +
    'You are a gold news analyst. Score the next few hours.\n\nปฏิทินข่าว USD:\n' + (ev.length ? ev.join('\n') : '- ไม่มี') +
    '\n\nหัวข้อข่าวล่าสุด:\n' + (tl.length ? tl.join('\n') : '- ไม่มี'), VOTE_SCHEMA, function (v) { return toVote('news', v); });
}

function chartPrompt(levels) {
  return prompt('ภาพที่แนบคือกราฟแท่งเทียน XAU/USD: ภาพแรกเป็น 1H ภาพที่สองเป็น 4H\n' +
    'อ่านโครงสร้างราคา (ยอด/ฐานสูงขึ้นหรือต่ำลง, การทดสอบแนว, รูปแบบแท่งเทียน) แล้วให้ score -1 (ขาลง) ถึง +1 (ขาขึ้น), confidence 0 ถึง 1, reason_th สั้นๆ\n' +
    'Read the chart structure of the attached 1H and 4H candlestick images.\n' +
    'แนวที่ระบบคำนวณได้ (ใช้ประกอบเท่านั้น): ' + ((levels || []).length ? levels.map(function (x) { return fx(x, 2); }).join(', ') : '-'),
    VOTE_SCHEMA, function (v) { return toVote('chart', v); });
}

function sidePrompt(side, pack) {
  const who = side === 'long' ? 'Long Analyst: หาเหตุผลที่สนับสนุนการ Buy ทอง' : 'Short Analyst: หาเหตุผลที่สนับสนุนการ Sell ทอง';
  return prompt('คุณคือ ' + who + ' จากหลักฐานด้านล่างเท่านั้น ไม่เกิน 5 ข้อ ข้อละสั้นๆ ใน points_th\n' +
    'You argue one side of a debate using only this evidence.\n\nหลักฐาน:\n' + pack, POINTS_SCHEMA,
    function (v) { return isObj(v) ? strs(v.points_th, 5, 200) : null; });
}

function facilitatorPrompt(pack, longCase, shortCase, userView) {
  const props = { verdict: { type: 'STRING', enum: ['long', 'short', 'no-trade'] } };
  const req = ['verdict'];
  let text = 'คุณคือ Facilitator: ชั่งเหตุผลของสองฝ่ายกับหลักฐาน แล้วสรุป verdict เป็น long, short หรือ no-trade ถ้าหลักฐานไม่ชัดให้ตอบ no-trade\n' +
    'You weigh both sides and decide the direction for the next hour.\n\nหลักฐาน:\n' + pack +
    '\n\nฝั่ง Buy:\n' + (longCase.length ? longCase.map(function (s) { return '- ' + s; }).join('\n') : '- ไม่มี') +
    '\n\nฝั่ง Sell:\n' + (shortCase.length ? shortCase.map(function (s) { return '- ' + s; }).join('\n') : '- ไม่มี');
  if (userView) {
    props.viewReply_th = { type: 'STRING' };
    req.push('viewReply_th');
    text += '\n\nมุมมองของผู้ใช้วันนี้: «' + String(userView).slice(0, 500) + '»\n' +
      'ตอบใน viewReply_th ว่าหลักฐานสนับสนุนหรือขัดแย้งกับมุมมองนี้อย่างไร อ้างหลักฐานที่ให้ไว้ ตรงไปตรงมา ไม่เกิน 3 ประโยคสั้นๆ (ไม่เกิน 300 ตัวอักษร)';
  }
  return prompt(text, { type: 'OBJECT', properties: props, required: req }, function (v) {
    if (!isObj(v)) return null;
    return toDebate({ verdict: v.verdict, longCase: longCase, shortCase: shortCase, viewReply: userView ? v.viewReply_th : undefined });
  });
}

function reflectPrompt(stats) {
  return prompt('คุณคือโค้ชการเทรดทองของผู้ใช้ ทบทวนการตัดสินใจเทียบกับผลลัพธ์ด้านล่าง (รวมไม้ตามแผนเทียบนอกแผน)\n' +
    'เขียนบทเรียนสั้นๆ ที่นำไปใช้ได้ ไม่เกิน 3 ข้อ ใน lessons_th\nReflect on decisions versus outcomes.\n\nข้อมูล:\n' +
    JSON.stringify(stats).slice(0, 6000), LESSONS_SCHEMA, toLessons);
}

function evidencePack(f, regime, votes, events, userRules) {
  f = f || {};
  const r = typeof regime === 'string' ? regime : (regime && regime.regime) || '-';
  const tr = function (x) { return x === 1 ? 'ขึ้น' : x === -1 ? 'ลง' : x === 0 ? 'ข้าง' : '-'; };
  const lvl = function (x) { return x ? fx(x.price, 2) + ' (ห่าง ' + fx(x.distAtr15, 1) + ' ATR15)' : '-'; };
  const lines = [
    'ราคาล่าสุด: ' + fx(f.price, 2),
    'regime: ' + r + ' | เทรนด์ 4H: ' + tr(f.trend4h) + ' | เทรนด์ 1H: ' + tr(f.trend1h),
    'ADX 4H: ' + fx(f.adx4h, 1) + ' | RSI 15m: ' + fx(f.rsi15, 1) + ' | ATR 1H percentile: ' + fx(f.atrPct1h, 2),
    'แนวรับใกล้: ' + lvl(f.nearestBelow) + ' | แนวต้านใกล้: ' + lvl(f.nearestAbove),
    'session: ' + (f.session || '-'),
    'คะแนนจาก analyst แบบกฎ:',
  ];
  for (const v of votes || []) lines.push('- ' + v.agent + ': ' + fx(v.score, 2) + ' (มั่นใจ ' + fx(v.confidence, 2) + ') ' + (v.reason || ''));
  lines.push('ข่าวที่จะมา (เวลาไทย):');
  if (!(events || []).length) lines.push('- ไม่มี');
  for (const e of events || []) lines.push('- ' + bkk(e.t) + ' ' + e.currency + ' ' + e.title + ' [' + e.impact + ']');
  if (userRules) lines.push('กฎการเทรดของผู้ใช้: ' + String(userRules).slice(0, 2000));
  return lines.join('\n');
}

function counted(ai, now, cfg) {
  const d = dayStart(now, cfg);
  return { offlineUntil: ai.offlineUntil, day: d, calls: (ai.day === d ? ai.calls : 0) + 1, lastError: ai.lastError };
}

function aiAllowed(ai, now, cfg) {
  if (ai.offlineUntil && ai.offlineUntil > now) return false;
  const calls = ai.day === dayStart(now, cfg) ? ai.calls : 0;
  return calls < cfg.ai.maxCallsPerDay;
}

function aiAfter(ai, now, result, cfg) {
  const next = counted(ai, now, cfg);
  if (result.ok) { next.offlineUntil = null; next.lastError = null; return next; }
  next.offlineUntil = now + cfg.ai.offlineMin * MIN;
  next.lastError = String(result.error || 'AI ผิดพลาด');
  return next;
}

function callAi(io, key, aiState, now, cfg, p, images) {
  let ai = aiState;
  if (!aiAllowed(ai, now, cfg)) return { value: null, ai: ai };
  const parts = p.parts.concat((images || []).map(function (d) { return { inlineData: { mimeType: 'image/png', data: d } }; }));
  for (let m = 0; m < MODELS.length; m++) {
    const req = geminiRequest({ model: MODELS[m], key: key, parts: parts, schema: p.schema });
    const res = io.http.fetch(req.url, { method: 'post', headers: req.headers, payload: req.payload });
    let r = parseGemini(res.code, res.text);
    if (r.ok) {
      const v = p.check ? p.check(r.value) : r.value;
      if (v !== null) return { value: v, ai: aiAfter(ai, now, { ok: true }, cfg) };
      r = fail('AI ตอบไม่ตรงรูปแบบที่กำหนด', 0);
    }
    if (r.modelGone && m < MODELS.length - 1) { ai = counted(ai, now, cfg); continue; }
    const err = key ? String(r.error).split(key).join('***') : r.error;
    return { value: null, ai: aiAfter(ai, now, { ok: false, error: err }, cfg) };
  }
  return { value: null, ai: ai };
}
return { MODELS: MODELS, geminiRequest: geminiRequest, parseGemini: parseGemini, toVote: toVote, toDebate: toDebate, toLessons: toLessons, newsPrompt: newsPrompt, chartPrompt: chartPrompt, sidePrompt: sidePrompt, facilitatorPrompt: facilitatorPrompt, reflectPrompt: reflectPrompt, evidencePack: evidencePack, aiAllowed: aiAllowed, aiAfter: aiAfter, callAi: callAi };
})();

GD['gas/news.js'] = (function () {
'use strict';
// ข่าว: ปฏิทินเศรษฐกิจ (Forex Factory รายสัปดาห์) + หัวข้อข่าว (Google News RSS)
const FF_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
const RSS_URL = 'https://news.google.com/rss/search?q=gold+price+OR+federal+reserve+OR+dollar&hl=en-US&gl=US&ceid=US:en';

const H = 3600000;
const IMPACT = { High: 'high', Medium: 'medium', Low: 'low' };

function parseCalendar(text) {
  let rows = null;
  try { rows = JSON.parse(text); } catch (e) { return []; }
  if (!Array.isArray(rows)) return [];
  const out = [];
  for (const r of rows) {
    if (!r || !IMPACT[r.impact]) continue;
    const t = Date.parse(r.date);
    if (!isFinite(t)) continue;
    out.push({ t: t, title: String(r.title || ''), impact: IMPACT[r.impact], currency: String(r.country || '') });
  }
  out.sort(function (a, b) { return a.t - b.t; });
  return out;
}

function decode(s) {
  return s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function parseRssTitles(xml, max) {
  const out = [];
  const items = String(xml || '').match(/<item>[\s\S]*?<\/item>/g) || [];
  for (const it of items) {
    if (out.length >= max) break;
    const m = it.match(/<title>([\s\S]*?)<\/title>/);
    if (!m) continue;
    let t = m[1].trim();
    const cd = t.match(/^<!\[CDATA\[([\s\S]*)\]\]>$/);
    t = cd ? cd[1].trim() : decode(t);
    if (t) out.push(t);
  }
  return out;
}

function upcoming(events, now, hours) {
  return (events || []).filter(function (e) {
    return e.currency === 'USD' && (e.impact === 'high' || e.impact === 'medium') && e.t >= now - H && e.t <= now + hours * H;
  });
}
return { FF_URL: FF_URL, RSS_URL: RSS_URL, parseCalendar: parseCalendar, parseRssTitles: parseRssTitles, upcoming: upcoming };
})();

GD['gas/notify.js'] = (function () {
'use strict';
const dayStart = GD['engine/market.js'].dayStart;
// Telegram: ข้อความแจ้งเตือน (ภาษาไทย ราคาฝั่งโบรก เวลาไทย) และการตัดสินว่าจะส่งอะไร โดยไม่ส่งซ้ำ

const MIN = 60000, H = 60 * MIN;
const TYPE_TH = { market: 'เข้าทันที', limit: 'ตั้ง Limit', stop: 'ตั้ง Stop' };
const LOCK_TH = { dailyLoss: 'ขาดทุนวันนี้ถึงเพดานแล้ว', maxTrades: 'ครบจำนวนไม้ต่อวันแล้ว' };

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function pad(n) { return (n < 10 ? '0' : '') + n; }
function hhmm(t, cfg) {
  const d = new Date(t + cfg.tzOffsetMin * MIN);
  return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
}
function px(x, cfg) { return (x + (cfg.brokerOffset || 0)).toFixed(2); }

function tgRequest(token, chatId, text) {
  return { url: 'https://api.telegram.org/bot' + token + '/sendMessage',
    payload: JSON.stringify({ chat_id: chatId, text: text, parse_mode: 'HTML', disable_web_page_preview: true }) };
}

function alertText(plan, frame, cfg) {
  const side = plan.side === 'buy' ? 'Buy' : 'Sell';
  const reasons = (plan.explanation || []).filter(function (l) { return l.indexOf('• ') === 0; }).slice(0, 2);
  const lines = [
    (plan.side === 'buy' ? '🟢' : '🔴') + ' <b>เกรด A · ' + side + ' XAUUSD</b>',
    'setup: ' + esc(plan.setup) + ' (' + (TYPE_TH[plan.entryType] || esc(plan.entryType)) + ')',
    'Entry ' + px(plan.entry, cfg) + ' · SL ' + px(plan.sl, cfg),
    'TP1 ' + px(plan.tp1, cfg) + ' · TP2 ' + px(plan.tp2, cfg),
    'Lot ' + plan.lots.toFixed(2) + ' · ใช้ได้ถึง ' + hhmm(plan.validUntil, cfg) + ' น.',
  ];
  if (frame && frame.regime) lines.push('สภาพตลาด: ' + esc(frame.regime));
  for (const r of reasons) lines.push(esc(r));
  lines.push('<i>ตามแผน ไม่ใช่คำสั่ง — กดเองใน MT5</i>');
  return lines.join('\n');
}

function lockText(brake, cfg) {
  return '🔒 <b>ล็อกแล้ว</b> — ' + (LOCK_TH[brake.lockReason] || 'ถึงเพดานความเสี่ยง') + '\n' +
    'ปลดล็อก ' + hhmm(brake.lockedUntil, cfg) + ' น. · ระหว่างนี้ระบบจะไม่ส่งสัญญาณ';
}

function dayEndText(brake, cfg) {
  return '🌙 <b>ได้เวลาปิดวัน</b>\nเปิดแอป กด "ปิดวัน" แล้วใส่ balance จาก MT5\n' +
    'วันนี้ใช้ไป ' + (brake.tradesToday || 0) + '/' + cfg.brake.maxTradesPerDay + ' ไม้ · ขาดทุน ' +
    (brake.lossTodayPct || 0).toFixed(1) + '%/' + cfg.brake.dailyLossLockPct + '%';
}

function staleText(ageMin) {
  return '⚠️ <b>ราคาเก่า ' + Math.round(ageMin) + ' นาที</b>\nดึงราคาไม่ได้ ระบบหยุดออกสัญญาณจนกว่าราคาจะกลับมา';
}

function reminderAt(now, cfg) {
  const p = String(cfg.dayEndReminder || '23:00').split(':');
  const mins = ((parseInt(p[0], 10) * 60 + parseInt(p[1] || '0', 10) - cfg.dayStartHour * 60) % 1440 + 1440) % 1440;
  return dayStart(now, cfg) + mins * MIN;
}

function decideMessages(ns, o) {
  const now = o.now, cfg = o.cfg, brake = o.brake || {}, plan = o.plan, out = [];
  const sent = {};
  for (const k of Object.keys(ns.sent || {})) if (ns.sent[k] > now - 24 * H) sent[k] = ns.sent[k];
  const next = { sent: sent, lockFor: ns.lockFor, dayEndFor: ns.dayEndFor, staleAt: ns.staleAt, lastError: ns.lastError };
  const paused = brake.pausedUntil && brake.pausedUntil > now;
  if (brake.locked && next.lockFor !== brake.lockedUntil) {
    out.push({ key: 'lock|' + brake.lockedUntil, text: lockText(brake, cfg) });
  }
  if (plan && plan.grade === 'A' && plan.validUntil > now && !brake.locked && !paused) {
    const key = 'A|' + plan.setup + '|' + plan.side;
    if (!(sent[key] > now - cfg.plan.validBars15m * 15 * MIN)) out.push({ key: key, text: alertText(plan, o.frame, cfg) });
  }
  if (o.marketOpen && o.priceAgeMin !== null && o.priceAgeMin >= 20 && !(next.staleAt > now - 2 * H)) {
    out.push({ key: 'stale', text: staleText(o.priceAgeMin) });
  }
  const day = dayStart(now, cfg);
  if (o.marketOpen && next.dayEndFor !== day && now >= reminderAt(now, cfg)) {
    out.push({ key: 'dayend|' + day, text: dayEndText(brake, cfg) });
  }
  return { messages: out, next: next };
}

function markSent(ns, keys, now) {
  const next = { sent: Object.assign({}, ns.sent), lockFor: ns.lockFor, dayEndFor: ns.dayEndFor, staleAt: ns.staleAt,
    lastError: ns.lastError };
  for (const k of keys) {
    if (k.indexOf('lock|') === 0) next.lockFor = Number(k.slice(5));
    else if (k.indexOf('dayend|') === 0) next.dayEndFor = Number(k.slice(7));
    else if (k === 'stale') next.staleAt = now;
    else next.sent[k] = now;
  }
  return next;
}

function sendAll(io, token, chatId, messages) {
  const sentKeys = [];
  let error = null;
  for (const m of messages) {
    const req = tgRequest(token, chatId, m.text);
    const res = io.http.fetch(req.url, { method: 'post', headers: { 'Content-Type': 'application/json' }, payload: req.payload });
    let j = null;
    try { j = JSON.parse(res.text); } catch (e) { j = null; }
    if (res.code === 200 && j && j.ok) { sentKeys.push(m.key); continue; }
    const why = j && j.description ? ' ' + String(j.description).slice(0, 120) : '';
    error = ('ส่ง Telegram ไม่สำเร็จ (HTTP ' + res.code + ')' + why).split(token).join('***');
  }
  return { sentKeys: sentKeys, error: error };
}
return { tgRequest: tgRequest, alertText: alertText, lockText: lockText, dayEndText: dayEndText, staleText: staleText, decideMessages: decideMessages, markSent: markSent, sendAll: sendAll };
})();

GD['gas/prices.js'] = (function () {
'use strict';
const normalize = GD['engine/candles.js'].normalize;
const marketHoursOnly = GD['engine/candles.js'].marketHoursOnly;
const closedOnly = GD['engine/candles.js'].closedOnly;
// ราคา XAU/USD จาก Twelve Data (แท่ง 5 นาทีเท่านั้น — 15m/1H/4H ย่อเองใน engine)

const TD_BASE = 'https://api.twelvedata.com';
const MIN = 60000;

function pad(n) { return (n < 10 ? '0' : '') + n; }
function tdTime(t) {
  const d = new Date(t);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' +
    pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
}

function tdRequest(o) {
  let url = TD_BASE + '/time_series?symbol=' + encodeURIComponent('XAU/USD') + '&interval=5min&outputsize=' + o.outputsize +
    '&timezone=UTC';
  if (o.endDate !== undefined && o.endDate !== null) url += '&end_date=' + encodeURIComponent(tdTime(o.endDate));
  return { url: url, headers: { Authorization: 'apikey ' + o.key } };
}

function parseTd(code, text) {
  let j = null;
  try { j = JSON.parse(text); } catch (e) { j = null; }
  if (j && j.status === 'error') {
    const noData = j.code === 400 && /no data/i.test(String(j.message || ''));
    return { ok: false, empty: noData, error: 'Twelve Data ตอบข้อผิดพลาด ' + j.code + ': ' + String(j.message || '').slice(0, 120) };
  }
  if (code !== 200) return { ok: false, empty: false, error: 'Twelve Data ตอบ HTTP ' + code };
  if (!j) return { ok: false, empty: false, error: 'Twelve Data ตอบข้อมูลที่อ่านไม่ได้' };
  if (!Array.isArray(j.values)) return { ok: false, empty: false, error: 'Twelve Data ไม่ได้ส่งแท่งราคามา' };
  if (!j.values.length) return { ok: false, empty: true, error: 'Twelve Data ไม่มีข้อมูลในช่วงนี้' };
  const bars = j.values.map(function (v) {
    return { t: Date.parse(String(v.datetime).replace(' ', 'T') + 'Z'), o: parseFloat(v.open), h: parseFloat(v.high),
      l: parseFloat(v.low), c: parseFloat(v.close) };
  });
  return { ok: true, bars: normalize(bars) };
}

function mergeBars(stored, fresh, now, cap) {
  const all = closedOnly(marketHoursOnly(normalize((stored || []).concat(fresh || []))), now, 5);
  return all.length > cap ? all.slice(all.length - cap) : all;
}

function scrub(r, key) {
  if (r.ok || !key) return r;
  return { ok: false, empty: r.empty, error: String(r.error).split(key).join('***') };
}

function call(io, key, n, endDate) {
  const req = tdRequest({ key: key, outputsize: n, endDate: endDate });
  const res = io.http.fetch(req.url, { method: 'get', headers: req.headers });
  return scrub(parseTd(res.code, res.text), key);
}

function fetchLatest(io, key, n) { return call(io, key, n, null); }

function backfillPages(io, key, pages, sleepMs) {
  let bars = [], calls = 0, error = null, end = null;
  for (let p = 0; p < pages; p++) {
    if (calls > 0) io.sleep(sleepMs);
    const r = call(io, key, 5000, end);
    calls++;
    if (!r.ok) { if (!r.empty) error = r.error; break; }
    bars = normalize(r.bars.concat(bars));
    end = r.bars[0].t - 5 * MIN;
  }
  return { bars: bars, calls: calls, error: error };
}
return { TD_BASE: TD_BASE, tdRequest: tdRequest, parseTd: parseTd, mergeBars: mergeBars, fetchLatest: fetchLatest, backfillPages: backfillPages };
})();

GD['gas/selftest.js'] = (function () {
'use strict';
// รายงาน selfTest (ภาษาไทย) และการหา chat id ของ Telegram จาก getUpdates
const REQUIRED_PROPS = ['TWELVEDATA_KEY', 'GEMINI_KEY', 'TELEGRAM_TOKEN', 'TELEGRAM_CHAT_ID', 'APP_SECRET'];

const HOW = {
  TWELVEDATA_KEY: 'สมัครฟรีที่ twelvedata.com แล้ววาง API key ใน Script Properties',
  GEMINI_KEY: 'สร้าง key ฟรีที่ aistudio.google.com แล้ววางใน Script Properties',
  TELEGRAM_TOKEN: 'สร้างบอทกับ @BotFather (/newbot) แล้ววาง token ใน Script Properties',
  TELEGRAM_CHAT_ID: 'ส่ง /start ให้บอทของคุณ แล้วรัน selfTest อีกครั้ง ระบบจะหาให้เอง',
  APP_SECRET: 'รันฟังก์ชัน setup หนึ่งครั้ง ระบบจะสร้างให้',
};

function check(label, r) {
  if (!r) return '⏭️ ' + label + ': ข้ามไป (ยังตั้งค่าไม่ครบ)';
  return r.ok ? '✅ ' + label + (r.detail ? ' — ' + r.detail : ' ใช้ได้') : '❌ ' + label + ': ' + (r.error || 'ไม่ผ่าน');
}

function selfTestReport(o) {
  const lines = [];
  for (const n of REQUIRED_PROPS) {
    lines.push(o.props && o.props[n] ? '✅ ตั้ง ' + n + ' แล้ว' : '❌ ยังไม่ได้ตั้ง ' + n + ' — ' + HOW[n]);
  }
  lines.push(check('ราคา Twelve Data', o.td));
  lines.push(check('Gemini', o.gemini));
  lines.push(check('Telegram', o.telegram));
  return lines;
}

function findChatId(updatesText) {
  let j = null;
  try { j = JSON.parse(updatesText); } catch (e) { return null; }
  const list = j && Array.isArray(j.result) ? j.result : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i].message;
    if (m && m.chat && m.chat.id !== undefined) return String(m.chat.id);
  }
  return null;
}
return { REQUIRED_PROPS: REQUIRED_PROPS, selfTestReport: selfTestReport, findChatId: findChatId };
})();

GD['gas/store.js'] = (function () {
'use strict';
const withDefaults = GD['engine/config.js'].withDefaults;
// ที่เก็บของตัวเฝ้า: สถานะเป็น JSON แบ่งหลายช่องในแท็บ state, การตั้งค่า (เฉพาะที่อนุญาต) และแถวของแท็บที่คนอ่านได้

const CHUNK = 40000;
const MIN = 60000;

function toCells(value) {
  const s = JSON.stringify(value);
  const out = [];
  for (let i = 0; i < s.length; i += CHUNK) out.push(s.slice(i, i + CHUNK));
  return out.length ? out : [''];
}

function fromCells(cells) {
  const s = (cells || []).join('');
  if (!s) return null;
  try { return JSON.parse(s); } catch (e) { return null; }
}

const TABS = {
  state: ['คีย์', 'อัปเดต', 'ข้อมูล JSON (ต่อหลายช่อง)'],
  config: ['ค่า', 'ตั้งเป็น'],
  frames: ['เวลา (ไทย)', 'ทิศที่อนุญาต', 'regime', 'ตัวคูณความเสี่ยง', 'setup ที่อนุญาต', 'ดีเบต', 'ที่มา', 'หมายเหตุ', 'JSON'],
  signals: ['เวลา (ไทย)', 'id', 'เกรด', 'ทิศ', 'setup', 'ประเภทคำสั่ง', 'Entry', 'SL', 'TP1', 'TP2', 'lot', 'RR', 'คะแนน', 'JSON'],
  trades: ['id', 'เวลาเข้า (ไทย)', 'ชนิดไม้', 'ทิศ', 'lot', 'Entry', 'SL', 'TP', 'เวลาออก (ไทย)', 'ราคาออก', 'กำไร/ขาดทุน', 'planId',
    'ตามผลอัตโนมัติ', 'JSON'],
  outcomes: ['เวลาปิด (ไทย)', 'planId', 'เกรด', 'setup', 'ทิศ', 'ผล', 'R', 'JSON'],
  memory: ['เวลา (ไทย)', 'id', 'ชนิด', 'regime', 'session', 'setup', 'ทิศ', 'ข้อความ', 'R'],
  lessons: ['เวลา (ไทย)', 'ที่มา', 'บทเรียน'],
  weights: ['เวลา (ไทย)', 'น้ำหนัก analyst (JSON)'],
  metrics: ['เวลา (ไทย)', 'จำนวนสัญญาณ A', 'ชนะ %', 'expectancy (R)', 'Sharpe', 'Max DD (R)', 'Profit factor', 'สถานะ setup (JSON)'],
  trace: ['เวลา (ไทย)', 'รอบ', 'จำนวนส่วน', 'ส่วนที่ทำงาน', 'หมายเหตุ'],
};

function pad(n) { return (n < 10 ? '0' : '') + n; }
function bkk(t) {
  if (typeof t !== 'number' || !isFinite(t)) return '';
  const d = new Date(t + 420 * MIN);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
}
function c(x) { return x === undefined || x === null || (typeof x === 'number' && !isFinite(x)) ? '' : x; }
function json(x) { const s = JSON.stringify(x === undefined ? null : x); return s.length > 45000 ? s.slice(0, 45000) : s; }
function r3(x) { return typeof x === 'number' && isFinite(x) ? Math.round(x * 1000) / 1000 : ''; }

function frameRow(f) {
  return [bkk(f.createdAt), c(f.allowedSide), c(f.regime), c(f.riskMult), (f.allowedSetups || []).join(', '),
    f.debate ? c(f.debate.verdict) : '', c(f.source), (f.notes || []).join(' | '), json(f)];
}

function signalRow(p) {
  return [bkk(p.createdAt), c(p.id), c(p.grade), c(p.side), c(p.setup), c(p.entryType), c(p.entry), c(p.sl), c(p.tp1), c(p.tp2),
    c(p.lots), r3(p.rr), r3(p.score), json(p)];
}

function tradeRow(t) {
  return [c(t.id), bkk(t.at), c(t.kind), c(t.side), c(t.lots), c(t.entry), c(t.sl), c(t.tp), bkk(t.exitAt), c(t.exitPrice), c(t.pnl),
    c(t.planId), t.auto ? 'ใช่' : '', json(t)];
}

function outcomeRow(rec) {
  const p = rec.plan || {}, o = rec.outcome || {};
  return [bkk(o.exitAt), c(p.id), c(p.grade), c(p.setup), c(p.side), c(o.status), r3(o.r), json(o)];
}

function memoryRow(m) {
  const s = m.situation || {};
  return [bkk(m.at), c(m.id), c(m.kind), c(s.regime), c(s.session), c(s.setup), c(s.side), c(m.text), r3(m.r)];
}

function lessonRow(at, lessons, source) { return [bkk(at), c(source), (lessons || []).join(' / ')]; }

function weightsRow(at, weights) { return [bkk(at), json(weights || {})]; }

function metricsRow(at, m, health) {
  m = m || {};
  return [bkk(at), c(m.n), r3((m.winRate || 0) * 100), r3(m.expectancy), r3(m.sharpe), r3(m.maxDrawdownR), r3(m.profitFactor), json(health || {})];
}

function traceRow(at, kind, parts, note) { return [bkk(at), c(kind), (parts || []).length, (parts || []).join(' '), c(note)]; }

function newState() {
  return {
    v: 1, m5: [], lastBarAt: null, lastFastAt: null, lastSlowAt: null, lastNightlyDay: null,
    frame: null, plan: null, gate: null, votes: [], factors: null,
    paper: [], memory: [], weights: {}, health: {}, tuned: {},
    calendar: { events: [], fetchedAt: null },
    ai: { offlineUntil: null, day: null, calls: 0, lastError: null },
    td: { day: null, calls: 0, lastError: null },
    notify: { sent: {}, lockFor: null, dayEndFor: null, staleAt: null, lastError: null },
    view: null, reflectQueue: [], sigUntil: {}, parts: {},
    status: { error: null, priceAgeMin: null, closed: false, lastRunAt: null },
  };
}

const NESTED = ['calendar', 'ai', 'td', 'notify', 'status'];

function loadState(io) {
  const s = newState();
  const got = io.kv.get('state');
  if (!got || typeof got !== 'object') return s;
  for (const k of Object.keys(s)) {
    if (!(k in got)) continue;
    s[k] = NESTED.indexOf(k) >= 0 && got[k] && typeof got[k] === 'object' ? Object.assign(s[k], got[k]) : got[k];
  }
  return s;
}

function saveState(io, s) { io.kv.set('state', s); }

// path → [type, min, max] (numbers), or a validator
const RULES = {
  equity: ['n', 1, 1e9], riskPct: ['n', 0.1, 5], brokerOffset: ['n', -1000, 1000], spread: ['n', 0, 20], slippage: ['n', 0, 20],
  commissionPerLot: ['n', 0, 100],
  dayEndReminder: function (v) { return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v); },
  slowEveryMin: function (v) { return v === 60 || v === 120; },
  'brake.maxTradesPerDay': ['i', 1, 20], 'brake.maxOpen': ['i', 1, 5], 'brake.cooldownAfterLossMin': ['n', 0, 600],
  'brake.lossStreak': ['i', 1, 10], 'brake.lossStreakPauseMin': ['n', 0, 1440], 'brake.dailyLossLockPct': ['n', 0.1, 20],
  'brake.newsBlackoutMin': ['n', 0, 180],
  'brake.allowAgainst4h': function (v) { return typeof v === 'boolean'; },
  'gate.minRR': ['n', 0.5, 5], 'grade.a': ['n', 0, 1], 'grade.b': ['n', 0, 1],
  userRules: function (v) { return typeof v === 'string' && v.length <= 2000; },
};
const SETTINGS_KEYS = Object.keys(RULES);

function valid(path, v) {
  const r = RULES[path];
  if (typeof r === 'function') return r(v);
  if (typeof v !== 'number' || !isFinite(v) || v < r[1] || v > r[2]) return false;
  return r[0] !== 'i' || Math.floor(v) === v;
}

function flatten(obj, prefix, out) {
  for (const k of Object.keys(obj || {})) {
    const p = prefix ? prefix + '.' + k : k;
    const v = obj[k];
    if (v !== null && typeof v === 'object' && !Array.isArray(v) && !RULES[p]) flatten(v, p, out); else out.push([p, v]);
  }
  return out;
}

function setPath(obj, path, v) {
  const ks = path.split('.');
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) { if (!o[ks[i]] || typeof o[ks[i]] !== 'object') o[ks[i]] = {}; o = o[ks[i]]; }
  o[ks[ks.length - 1]] = v;
}

function applySettings(cur, patch) {
  const settings = JSON.parse(JSON.stringify(cur || {}));
  const rejected = [];
  for (const pv of flatten(patch, '', [])) {
    if (RULES[pv[0]] && valid(pv[0], pv[1])) setPath(settings, pv[0], pv[1]); else rejected.push(pv[0]);
  }
  return { settings: settings, rejected: rejected };
}

function configRows(settings) {
  return flatten(settings, '', []).filter(function (pv) { return RULES[pv[0]]; }).map(function (pv) { return [pv[0], pv[1]]; });
}

function cfgFrom(settings, tuned) {
  const cfg = withDefaults(settings || {});
  for (const s of Object.keys(tuned || {})) cfg.setupParams[s] = Object.assign({}, cfg.setupParams[s], tuned[s]);
  return cfg;
}
return { CHUNK: CHUNK, toCells: toCells, fromCells: fromCells, TABS: TABS, frameRow: frameRow, signalRow: signalRow, tradeRow: tradeRow, outcomeRow: outcomeRow, memoryRow: memoryRow, lessonRow: lessonRow, weightsRow: weightsRow, metricsRow: metricsRow, traceRow: traceRow, newState: newState, loadState: loadState, saveState: saveState, SETTINGS_KEYS: SETTINGS_KEYS, applySettings: applySettings, configRows: configRows, cfgFrom: cfgFrom };
})();

GD['gas/job.js'] = (function () {
'use strict';
const runNightly = GD['engine/nightly.js'].runNightly;
const reflectDay = GD['engine/reflect.js'].reflectDay;
const dayStart = GD['engine/market.js'].dayStart;
const normalize = GD['engine/candles.js'].normalize;
const SETUPS = GD['engine/setups.js'].SETUPS;
const backfillPages = GD['gas/prices.js'].backfillPages;
const mergeBars = GD['gas/prices.js'].mergeBars;
const aiAllowed = GD['gas/ai.js'].aiAllowed;
const callAi = GD['gas/ai.js'].callAi;
const reflectPrompt = GD['gas/ai.js'].reflectPrompt;
const loadState = GD['gas/store.js'].loadState;
const saveState = GD['gas/store.js'].saveState;
const cfgFrom = GD['gas/store.js'].cfgFrom;
const outcomeRow = GD['gas/store.js'].outcomeRow;
const memoryRow = GD['gas/store.js'].memoryRow;
const lessonRow = GD['gas/store.js'].lessonRow;
const weightsRow = GD['gas/store.js'].weightsRow;
const metricsRow = GD['gas/store.js'].metricsRow;
const traceRow = GD['gas/store.js'].traceRow;
// งานกลางคืน (หลัง 05:00 น. เวลาไทย), คลังประวัติราคา (ต่อเดือน) และการดึงประวัติย้อนหลังตอนติดตั้ง

const MIN = 60000, DAY = 86400000;
const FINAL = { tp: true, sl: true, expired: true };
const TD_DAILY_CAP = 780;

function pad(n) { return (n < 10 ? '0' : '') + n; }

function monthKey(t) {
  const d = new Date(t);
  return 'h:' + d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1);
}

function pack(bars) { return bars.map(function (b) { return [b.t, b.o, b.h, b.l, b.c]; }); }
function unpack(rows) { return (rows || []).map(function (r) { return { t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] }; }); }

function appendHistory(io, bars) {
  const groups = {};
  for (const b of normalize(bars)) (groups[monthKey(b.t)] = groups[monthKey(b.t)] || []).push(b);
  for (const k of Object.keys(groups)) io.kv.set(k, pack(normalize(unpack(io.kv.get(k)).concat(groups[k]))));
}

function readHistory(io, from, to) {
  let out = [];
  const d = new Date(from);
  let y = d.getUTCFullYear(), m = d.getUTCMonth();
  for (let guard = 0; guard < 240; guard++) {
    const start = Date.UTC(y, m, 1);
    if (start > to) break;
    out = out.concat(unpack(io.kv.get('h:' + y + '-' + pad(m + 1))));
    m++; if (m === 12) { m = 0; y++; }
  }
  return normalize(out).filter(function (b) { return b.t >= from && b.t <= to; });
}

function runBackfill(io, now, pages) {
  const key = io.props.get('TWELVEDATA_KEY');
  if (!key) return { added: 0, calls: 0, error: 'ยังไม่ได้ตั้ง TWELVEDATA_KEY ใน Script Properties' };
  const s0 = loadState(io);
  const utcDay = Math.floor(now / DAY);
  const used = s0.td.day === utcDay ? s0.td.calls : 0;
  const n = Math.max(0, Math.min(pages === undefined ? 11 : pages, TD_DAILY_CAP - used));
  // Network first, outside the lock (the pages wait 8 s apart); then one short locked write.
  const got = backfillPages(io, key, n, 8000);
  return io.lock(function () {
    const s = loadState(io);
    if (s.td.day !== utcDay) s.td = { day: utcDay, calls: 0, lastError: s.td.lastError };
    s.td.calls += got.calls;
    if (got.error) s.td.lastError = got.error;
    appendHistory(io, mergeBars([], got.bars, now, Infinity));
    s.m5 = mergeBars(s.m5, got.bars, now, 3600);
    saveState(io, s);
    return { added: mergeBars([], got.bars, now, Infinity).length, calls: got.calls, error: got.error };
  });
}

function settled(rec) { return rec.outcome && FINAL[rec.outcome.status]; }
function endOf(rec) { return rec.outcome && rec.outcome.exitAt !== null ? rec.outcome.exitAt : rec.plan.validUntil; }

function runNightlyJob(io, now, opts) {
  opts = opts || {};
  return io.lock(function () {
    const s = loadState(io);
    const settings = io.kv.get('settings') || {};
    const trades = io.kv.get('trades') || [];
    const cfg = cfgFrom(settings, s.tuned);
    const day = dayStart(now, cfg);
    if (s.lastNightlyDay === day) return { ran: false, tuned: {}, lessons: [] };
    appendHistory(io, s.m5);

    const ai = {};
    const gKey = io.props.get('GEMINI_KEY');
    if (gKey && aiAllowed(s.ai, now, cfg)) {
      const stats = reflectDay({ trades: trades, paper: s.paper, from: day - DAY, to: day });
      stats.lessons = undefined;
      const r = callAi(io, gKey, s.ai, now, cfg, reflectPrompt(stats));
      s.ai = r.ai;
      if (r.value) ai.reflection = { lessons: r.value };
    }

    const elapsed = (opts.clock ? opts.clock() : now) - (opts.startedAt === undefined ? now : opts.startedAt);
    const hist = readHistory(io, now - 35 * DAY, now);
    const setup = SETUPS[Math.floor(day / DAY) % SETUPS.length];
    const grids = {};
    if (elapsed < 120000 && hist.length > cfg.warmupBars5m + 1000) {
      const cur = cfg.setupParams[setup].slAtr;
      grids[setup] = [{ slAtr: Math.round(cur * 0.8 * 100) / 100 }, { slAtr: Math.round(cur * 1.25 * 100) / 100 }];
    }
    const before = {};
    for (const p of s.paper) before[p.plan.id] = settled(p);
    const memIds = {};
    for (const m of s.memory) memIds[m.id] = true;

    const res = runNightly({ m5: grids[setup] ? hist : s.m5, now: now, trades: trades, paper: s.paper, memory: s.memory,
      weights: s.weights, cfg: cfg, ai: ai, tuneGrids: grids });

    const tuned = res.tuned || {};
    for (const k of Object.keys(tuned)) if (tuned[k].accepted) s.tuned[k] = tuned[k].chosen;
    const fresh = res.paper.filter(function (p) { return settled(p) && !before[p.plan.id]; });
    s.paper = res.paper.filter(function (p) { return endOf(p) >= now - 14 * DAY; });
    s.weights = res.weights; s.health = res.setupHealth; s.memory = res.memory;
    s.reflectQueue = [];

    if (fresh.length) io.log.append('outcomes', fresh.map(outcomeRow));
    const newMem = res.memory.filter(function (m) { return !memIds[m.id]; });
    if (newMem.length) io.log.append('memory', newMem.map(memoryRow));
    io.log.append('lessons', [lessonRow(now, res.reflection.lessons, res.reflection.source)]);
    io.log.append('weights', [weightsRow(now, res.weights)]);
    io.log.append('metrics', [metricsRow(now, res.metrics, res.setupHealth)]);
    const parts = [];
    for (const e of res.trace.entries) {
      s.parts[e.part] = { at: e.at, summary: String(e.summary).slice(0, 200) };
      if (parts.indexOf(e.part) < 0) parts.push(e.part);
    }
    io.log.append('trace', [traceRow(now, 'กลางคืน', parts, grids[setup] ? 'จูน ' + setup : 'ไม่ได้จูน')]);
    s.lastNightlyDay = day;
    saveState(io, s);
    return { ran: true, tuned: tuned, lessons: res.reflection.lessons, source: res.reflection.source };
  });
}
return { monthKey: monthKey, appendHistory: appendHistory, readHistory: readHistory, runBackfill: runBackfill, runNightlyJob: runNightlyJob };
})();

GD['gas/watch.js'] = (function () {
'use strict';
const runSlowCycle = GD['engine/cycle.js'].runSlowCycle;
const runFastCycle = GD['engine/cycle.js'].runFastCycle;
const slowDue = GD['engine/planner.js'].slowDue;
const isMarketOpen = GD['engine/market.js'].isMarketOpen;
const sessionOf = GD['engine/market.js'].sessionOf;
const dayStart = GD['engine/market.js'].dayStart;
const trackOutcome = GD['engine/outcome.js'].trackOutcome;
const pnlOf = GD['engine/outcome.js'].pnlOf;
const remember = GD['engine/memory.js'].remember;
const brakeState = GD['engine/brake.js'].brakeState;
const buildBars = GD['engine/candles.js'].buildBars;
const fetchLatest = GD['gas/prices.js'].fetchLatest;
const mergeBars = GD['gas/prices.js'].mergeBars;
const FF_URL = GD['gas/news.js'].FF_URL;
const RSS_URL = GD['gas/news.js'].RSS_URL;
const parseCalendar = GD['gas/news.js'].parseCalendar;
const parseRssTitles = GD['gas/news.js'].parseRssTitles;
const upcoming = GD['gas/news.js'].upcoming;
const aiAllowed = GD['gas/ai.js'].aiAllowed;
const callAi = GD['gas/ai.js'].callAi;
const newsPrompt = GD['gas/ai.js'].newsPrompt;
const chartPrompt = GD['gas/ai.js'].chartPrompt;
const sidePrompt = GD['gas/ai.js'].sidePrompt;
const facilitatorPrompt = GD['gas/ai.js'].facilitatorPrompt;
const reflectPrompt = GD['gas/ai.js'].reflectPrompt;
const evidencePack = GD['gas/ai.js'].evidencePack;
const decideMessages = GD['gas/notify.js'].decideMessages;
const markSent = GD['gas/notify.js'].markSent;
const sendAll = GD['gas/notify.js'].sendAll;
const loadState = GD['gas/store.js'].loadState;
const saveState = GD['gas/store.js'].saveState;
const cfgFrom = GD['gas/store.js'].cfgFrom;
const frameRow = GD['gas/store.js'].frameRow;
const signalRow = GD['gas/store.js'].signalRow;
const tradeRow = GD['gas/store.js'].tradeRow;
const memoryRow = GD['gas/store.js'].memoryRow;
const lessonRow = GD['gas/store.js'].lessonRow;
const traceRow = GD['gas/store.js'].traceRow;
// รอบ 5 นาทีของตัวเฝ้า: ราคา → ข่าว → ชั้นช้า (AI ทุกชั่วโมง) → ชั้นเร็ว → ทบทวนไม้ที่ปิด → Telegram → บันทึก

const MIN = 60000, H = 60 * MIN, DAY = 24 * H;
const KEEP_BARS = 3600;
const TD_DAILY_CAP = 780;

function num(x) { return typeof x === 'number' && isFinite(x); }
function last(a) { return a.length ? a[a.length - 1] : null; }
function round2(x) { return Math.round(x * 100) / 100; }

function autoTrack(trades, m5, cfg) {
  const changed = [];
  const out = (trades || []).map(function (t) {
    if (t.kind === 'unlogged' || num(t.pnl) || num(t.exitPrice)) return t;
    if (!num(t.entry) || !num(t.sl) || !num(t.tp) || (t.side !== 'buy' && t.side !== 'sell')) return t;
    const plan = { side: t.side, entryType: 'market', entry: t.entry, sl: t.sl, tp1: t.tp, tp2: t.tp,
      createdAt: Math.floor(t.at / (5 * MIN)) * 5 * MIN, validUntil: Infinity };
    const oc = trackOutcome(plan, m5, cfg);
    if (oc.status !== 'tp' && oc.status !== 'sl') return t;
    changed.push(t.id);
    const pnl = round2(pnlOf({ side: t.side, lots: t.lots, fillPrice: t.entry, exitPrice: oc.exitPrice }, cfg));
    return Object.assign({}, t, { exitAt: oc.exitAt, exitPrice: oc.exitPrice, pnl: pnl, auto: true });
  });
  return { trades: out, changed: changed };
}

function refreshCalendar(io, s, now) {
  const cal = s.calendar;
  if (cal.fetchedAt && now - cal.fetchedAt < H) return;
  if (cal.triedAt && now - cal.triedAt < 15 * MIN) return;
  cal.triedAt = now;
  const res = io.http.fetch(FF_URL, { method: 'get' });
  if (res.code !== 200 || String(res.text).trim().charAt(0) !== '[') return;
  cal.events = parseCalendar(res.text).filter(function (e) { return e.t >= now - DAY && e.t <= now + 8 * DAY; });
  cal.fetchedAt = now;
}

function headlines(io) {
  const res = io.http.fetch(RSS_URL, { method: 'get' });
  return res.code === 200 ? parseRssTitles(res.text, 8) : [];
}

function slowLayer(io, s, base, settings, now, cfg, entries) {
  const rules = runSlowCycle(base);
  if (rules.status !== 'ok') { for (const e of rules.trace.entries) entries.push(e); return; }
  const ai = {};
  const gKey = io.props.get('GEMINI_KEY');
  if (gKey && aiAllowed(s.ai, now, cfg)) {
    const ask = function (p, images) { const r = callAi(io, gKey, s.ai, now, cfg, p, images); s.ai = r.ai; return r.value; };
    const events = upcoming(s.calendar.events, now, 24);
    const news = ask(newsPrompt(events, headlines(io), now));
    if (news) ai.news = news;
    if (aiAllowed(s.ai, now, cfg)) {
      const bars = buildBars(base.m5, now);
      const png = io.chartPng({ h1: bars.h1.slice(-120), h4: bars.h4.slice(-60) });
      const images = png ? (Array.isArray(png) ? png : [png]) : null;
      if (images) { const chart = ask(chartPrompt(rules.factors.levels), images); if (chart) ai.chart = chart; }
    }
    if (aiAllowed(s.ai, now, cfg)) {
      const votes = rules.votes.map(function (v) { return v.agent === 'news' && ai.news ? ai.news : v.agent === 'chart' && ai.chart ? ai.chart : v; });
      const pack = evidencePack(rules.factors, rules.regime, votes, events, settings.userRules || '');
      const longs = ask(sidePrompt('long', pack));
      const shorts = longs ? ask(sidePrompt('short', pack)) : null;
      if (longs && shorts) {
        const view = s.view && dayStart(s.view.at, cfg) === dayStart(now, cfg) ? s.view : null;
        const debate = ask(facilitatorPrompt(pack, longs, shorts, view ? view.text : null));
        if (debate) {
          ai.debate = debate;
          if (view && debate.viewReply) s.view = { text: view.text, at: view.at, reply: debate.viewReply };
        }
      }
    }
  }
  const slow = Object.keys(ai).length ? runSlowCycle(Object.assign({}, base, { ai: ai })) : rules;
  for (const e of slow.trace.entries) entries.push(e);
  s.frame = slow.frame;
  s.lastSlowAt = now;
  io.log.append('frames', [frameRow(slow.frame)]);
}

function fastLayer(io, s, base, now, cfg, entries) {
  const fast = runFastCycle(Object.assign({}, base, { frame: s.frame }));
  for (const e of fast.trace.entries) entries.push(e);
  s.plan = fast.plan; s.gate = fast.gate; s.votes = fast.votes;
  if (fast.factors) s.factors = fast.factors;
  const p = fast.plan;
  if (!p) return;
  const key = p.setup + '|' + p.side + '|' + p.grade;
  if (s.sigUntil[key] > now) return;
  s.sigUntil[key] = p.validUntil;
  io.log.append('signals', [signalRow(p)]);
  if (p.grade !== 'C') {
    s.paper.push({ plan: p, outcome: null, votes: fast.votes, gate: fast.gate,
      situation: { regime: s.frame ? s.frame.regime : 'unknown', session: fast.factors.session, setup: p.setup, side: p.side } });
  }
  for (const m of fast.memoryEntries) { s.memory = remember(s.memory, m, cfg); io.log.append('memory', [memoryRow(m)]); }
}

function reflectClosed(io, s, trades, now, cfg, entries) {
  const gKey = io.props.get('GEMINI_KEY');
  let n = 0;
  while (s.reflectQueue.length && n < 2 && gKey && aiAllowed(s.ai, now, cfg)) {
    const id = s.reflectQueue[0];
    const t = trades.filter(function (x) { return x.id === id; })[0];
    if (!t) { s.reflectQueue.shift(); continue; }
    const rec = t.planId ? s.paper.filter(function (x) { return x.plan.id === t.planId; })[0] : null;
    const r = callAi(io, gKey, s.ai, now, cfg, reflectPrompt({ trade: t, plan: rec ? rec.plan : null, gate: rec ? rec.gate : null,
      votes: rec ? rec.votes : [] }));
    s.ai = r.ai; n++;
    if (!r.value) break;
    s.reflectQueue.shift();
    const entry = { id: 'lesson-' + id, at: now, kind: 'lesson', source: 'ai', text: r.value.join(' · '), r: null,
      situation: rec && rec.situation ? rec.situation : { regime: s.frame ? s.frame.regime : 'unknown', session: sessionOf(t.at), setup: null, side: t.side } };
    s.memory = remember(s.memory, entry, cfg);
    io.log.append('lessons', [lessonRow(now, r.value, 'ai')]);
    io.log.append('memory', [memoryRow(entry)]);
    entries.push({ part: 'c2', at: now, summary: 'บทเรียนหลังไม้ ' + id + ': ' + r.value.join(' · ') });
  }
}

function notifyStep(io, s, trades, now, cfg, open) {
  const brake = brakeState(trades, now, cfg.equity, cfg);
  const fresh = s.status.priceAgeMin !== null && s.status.priceAgeMin <= 10;
  const d = decideMessages(s.notify, { plan: fresh ? s.plan : null, frame: s.frame, brake: brake, now: now, cfg: cfg,
    priceAgeMin: s.status.priceAgeMin, marketOpen: open });
  let ns = d.next;
  if (d.messages.length) {
    const tok = io.props.get('TELEGRAM_TOKEN'), chat = io.props.get('TELEGRAM_CHAT_ID');
    if (!tok || !chat) ns.lastError = 'ยังไม่ได้ตั้ง TELEGRAM_TOKEN หรือ TELEGRAM_CHAT_ID';
    else {
      const r = sendAll(io, tok, chat, d.messages);
      ns = markSent(ns, r.sentKeys, now);
      ns.lastError = r.error;
    }
  }
  s.notify = ns;
  return d.messages;
}

function runWatch(io, now, opts) {
  opts = opts || {};
  return io.lock(function () {
    const s = loadState(io);
    const settings = io.kv.get('settings') || {};
    let trades = io.kv.get('trades') || [];
    const cfg = cfgFrom(settings, s.tuned);
    s.status.lastRunAt = now;
    const tdKey = io.props.get('TWELVEDATA_KEY');
    if (!tdKey) {
      s.status.error = 'ยังไม่ได้ตั้ง TWELVEDATA_KEY ใน Script Properties';
      saveState(io, s);
      return { ran: false, state: s, messages: [] };
    }
    s.status.error = null;
    const open = isMarketOpen(now);
    const lb0 = last(s.m5);
    s.status.closed = !open;
    if (!open && (!lb0 || now - (lb0.t + 5 * MIN) > 15 * MIN)) { saveState(io, s); return { ran: false, state: s, messages: [] }; }

    // Prices (5m only; 15m/1H/4H are built from them)
    const utcDay = Math.floor(now / DAY);
    if (s.td.day !== utcDay) s.td = { day: utcDay, calls: 0, lastError: s.td.lastError };
    if (s.td.calls < TD_DAILY_CAP) {
      // Enough bars to cover the time since the last stored bar (one call costs the same whatever the size).
      const gap = lb0 ? Math.ceil((now - lb0.t) / (5 * MIN)) + 2 : 5000;
      const r = fetchLatest(io, tdKey, s.m5.length < cfg.warmupBars5m ? 5000 : Math.min(5000, Math.max(24, gap)));
      s.td.calls++;
      if (r.ok) { s.m5 = mergeBars(s.m5, r.bars, now, KEEP_BARS); s.td.lastError = null; } else s.td.lastError = r.error;
    } else s.td.lastError = 'ใช้โควตา Twelve Data วันนี้ครบแล้ว';
    const lb = last(s.m5);
    s.lastBarAt = lb ? lb.t : null;
    s.status.priceAgeMin = lb ? Math.max(0, Math.floor((now - (lb.t + 5 * MIN)) / MIN)) : null;

    const entries = [];
    let ran = false, tradesChanged = [];
    const newBar = lb && (s.lastFastAt === null || lb.t > s.lastFastAt);
    if (newBar || (opts.forceSlow && lb)) {
      ran = true;
      refreshCalendar(io, s, now);
      const tracked = autoTrack(trades, s.m5, cfg);
      if (tracked.changed.length) {
        trades = tracked.trades; tradesChanged = tracked.changed;
        s.reflectQueue = s.reflectQueue.concat(tracked.changed);
      }
      const base = { m5: s.m5, now: now, trades: trades, equity: cfg.equity, cfg: cfg, memory: s.memory, weights: s.weights,
        setupHealth: s.health, calendar: s.calendar.events };
      if (opts.forceSlow || slowDue(s.lastSlowAt, now, s.calendar.events, cfg)) slowLayer(io, s, base, settings, now, cfg, entries);
      fastLayer(io, s, Object.assign({}, base, { memory: s.memory }), now, cfg, entries);
      s.lastFastAt = lb.t;
      reflectClosed(io, s, trades, now, cfg, entries);
      for (const k of Object.keys(s.sigUntil)) if (s.sigUntil[k] < now - DAY) delete s.sigUntil[k];
    }
    const messages = notifyStep(io, s, trades, now, cfg, open);

    const parts = [];
    for (const e of entries) {
      s.parts[e.part] = { at: e.at, summary: String(e.summary).slice(0, 200) };
      if (parts.indexOf(e.part) < 0) parts.push(e.part);
    }
    if (ran) io.log.append('trace', [traceRow(now, entries.some(function (e) { return e.part === 'b3'; }) ? 'ช้า+เร็ว' : 'เร็ว', parts,
      s.plan ? 'เกรด ' + s.plan.grade + ' ' + s.plan.setup + ' ' + s.plan.side : 'ไม่มีแผน')]);
    saveState(io, s);
    if (tradesChanged.length) {
      io.kv.set('trades', trades);
      for (const t of trades) if (tradesChanged.indexOf(t.id) >= 0) io.log.upsert('trades', t.id, tradeRow(t));
    }
    return { ran: ran, state: s, messages: messages };
  });
}
return { autoTrack: autoTrack, runWatch: runWatch };
})();

GD['gas/api.js'] = (function () {
'use strict';
const brakeState = GD['engine/brake.js'].brakeState;
const checkManual = GD['engine/gate.js'].checkManual;
const applyFeedback = GD['engine/human.js'].applyFeedback;
const explainGate = GD['engine/human.js'].explainGate;
const reconcileDay = GD['engine/reconcile.js'].reconcileDay;
const pnlOf = GD['engine/outcome.js'].pnlOf;
const dayStart = GD['engine/market.js'].dayStart;
const loadState = GD['gas/store.js'].loadState;
const saveState = GD['gas/store.js'].saveState;
const cfgFrom = GD['gas/store.js'].cfgFrom;
const applySettings = GD['gas/store.js'].applySettings;
const configRows = GD['gas/store.js'].configRows;
const tradeRow = GD['gas/store.js'].tradeRow;
const memoryRow = GD['gas/store.js'].memoryRow;
const runWatch = GD['gas/watch.js'].runWatch;
const readHistory = GD['gas/job.js'].readHistory;
// API ของแอปมือถือ (doGet/doPost ผ่าน entry.gs) — ทุกคำตอบเป็น {ok:true,…} หรือ {ok:false, error:<ไทย>}

const MIN = 60000, DAY = 86400000;
const SECRET_NAMES = ['TWELVEDATA_KEY', 'GEMINI_KEY', 'TELEGRAM_TOKEN', 'TELEGRAM_CHAT_ID'];

function err(msg) { return { ok: false, error: msg }; }
function num(x) { return typeof x === 'number' && isFinite(x); }
function round2(x) { return Math.round(x * 100) / 100; }

function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function auth(io, key) {
  const secret = io.props.get('APP_SECRET');
  if (!secret) return 'ยังไม่ได้ตั้ง APP_SECRET — รัน setup ใน Apps Script ก่อน';
  if (!sameSecret(key, secret)) return 'รหัสลับไม่ถูกต้อง';
  return null;
}

function read(io) {
  const s = loadState(io);
  const settings = io.kv.get('settings') || {};
  return { s: s, settings: settings, trades: io.kv.get('trades') || [], cfg: cfgFrom(settings, s.tuned) };
}

function stateView(io, now) {
  const r = read(io), s = r.s, cfg = r.cfg;
  const gKey = !!io.props.get('GEMINI_KEY');
  const tg = !!(io.props.get('TELEGRAM_TOKEN') && io.props.get('TELEGRAM_CHAT_ID'));
  return {
    ok: true, now: now, status: s.status, brake: brakeState(r.trades, now, cfg.equity, cfg),
    frame: s.frame, plan: s.plan, gate: s.gate, votes: s.votes, factors: s.factors, view: s.view,
    signals: s.paper.slice(-20).map(function (p) { return { plan: p.plan, outcome: p.outcome }; }),
    trades: r.trades.filter(function (t) { return (t.exitAt || t.at) >= now - 60 * DAY; }),
    lessons: s.memory.filter(function (m) { return m.kind === 'lesson'; }).slice(-10),
    weights: s.weights, health: s.health, parts: s.parts, settings: r.settings,
    cfg: { brake: cfg.brake, grade: cfg.grade, riskPct: cfg.riskPct, brokerOffset: cfg.brokerOffset, equity: cfg.equity,
      dayEndReminder: cfg.dayEndReminder, slowEveryMin: cfg.slowEveryMin },
    ai: { offline: !gKey || !!(s.ai.offlineUntil && s.ai.offlineUntil > now), offlineUntil: s.ai.offlineUntil,
      calls: s.ai.day === dayStart(now, cfg) ? s.ai.calls : 0, lastError: s.ai.lastError },
    td: { calls: s.td.calls, lastError: s.td.lastError },
    telegram: { lastError: s.notify.lastError },
    setup: { twelvedata: !!io.props.get('TWELVEDATA_KEY'), gemini: gKey, telegram: tg },
  };
}

function handleGet(p, io, now) {
  p = p || {};
  if (p.action === 'ping') return { ok: true, hello: 'gold-desk' };
  const bad = auth(io, p.key);
  if (bad) return err(bad);
  if (p.action === 'state') return io.lock(function () { return stateView(io, now); });
  if (p.action === 'candles') {
    const from = Number(p.from), to = Number(p.to);
    if (!isFinite(from) || !isFinite(to) || to < from) return err('ช่วงเวลาไม่ถูกต้อง');
    const c = readHistory(io, from, to);
    return { ok: true, candles: c.length > 40000 ? c.slice(c.length - 40000) : c };
  }
  return err('ไม่รู้จักคำสั่ง ' + String(p.action).slice(0, 40));
}

function situationOf(s, plan, side) {
  const rec = plan ? s.paper.filter(function (x) { return x.plan.id === plan; })[0] : null;
  if (rec && rec.situation) return rec.situation;
  return { regime: s.frame ? s.frame.regime : 'unknown', session: s.factors ? s.factors.session : 'off', setup: null, side: side || null };
}

function remember(io, s, fb, cfg) {
  s.memory = applyFeedback(s.memory, fb, cfg);
  io.log.append('memory', [memoryRow(s.memory[s.memory.length - 1])]);
}

function validTrade(t, s) {
  if (!t || typeof t !== 'object') return 'ไม่มีข้อมูลไม้';
  if (typeof t.id !== 'string' || !t.id || t.id.length > 64) return 'id ของไม้ไม่ถูกต้อง';
  if (!num(t.at)) return 'เวลาเข้าไม่ถูกต้อง';
  if (t.side !== 'buy' && t.side !== 'sell') return 'ทิศต้องเป็น buy หรือ sell';
  if (!num(t.lots) || t.lots <= 0 || t.lots > 100) return 'lot ไม่ถูกต้อง';
  if (!num(t.entry)) return 'ราคาเข้าไม่ถูกต้อง';
  for (const k of ['sl', 'tp', 'exitAt', 'exitPrice', 'pnl']) {
    if (t[k] !== null && t[k] !== undefined && !num(t[k])) return 'ค่า ' + k + ' ไม่ถูกต้อง';
  }
  if (t.kind !== 'on-plan' && t.kind !== 'off-plan') return 'ชนิดไม้ต้องเป็นตามแผนหรือนอกแผน';
  if (t.kind === 'on-plan') {
    const known = s.paper.some(function (p) { return p.plan.id === t.planId; }) || (s.plan && s.plan.id === t.planId);
    if (!known) return 'ไม่พบการ์ดแผนที่อ้างถึง';
  }
  return null;
}

function postTrade(io, b, now) {
  const r = read(io), s = r.s, cfg = r.cfg;
  const why = validTrade(b.trade, s);
  if (why) return err(why);
  const src = b.trade;
  const t = { id: src.id, at: src.at, side: src.side, lots: src.lots, entry: src.entry,
    sl: num(src.sl) ? src.sl : null, tp: num(src.tp) ? src.tp : null, exitAt: num(src.exitAt) ? src.exitAt : null,
    exitPrice: num(src.exitPrice) ? src.exitPrice : null, pnl: num(src.pnl) ? src.pnl : null,
    planId: src.kind === 'on-plan' ? src.planId : null, kind: src.kind };
  if (t.exitPrice !== null) {
    if (t.exitAt === null) t.exitAt = now;
    if (t.pnl === null) t.pnl = round2(pnlOf({ side: t.side, lots: t.lots, fillPrice: t.entry, exitPrice: t.exitPrice }, cfg));
  }
  const i = r.trades.map(function (x) { return x.id; }).indexOf(t.id);
  const had = i >= 0 && num(r.trades[i].pnl);
  if (i >= 0) r.trades[i] = t; else r.trades.push(t);
  if (num(t.pnl) && !had && s.reflectQueue.indexOf(t.id) < 0) s.reflectQueue.push(t.id);
  io.kv.set('trades', r.trades);
  io.log.upsert('trades', t.id, tradeRow(t));
  saveState(io, s);
  return { ok: true, trade: t, brake: brakeState(r.trades, now, cfg.equity, cfg) };
}

function closeDay(io, b, now) {
  if (!num(b.balance) || b.balance <= 0) return err('balance ต้องเป็นตัวเลขมากกว่า 0');
  const r = read(io);
  const prev = io.kv.get('balance');
  let res = { diff: null, unlogged: null };
  if (prev && num(prev.value)) {
    let logged = 0;
    for (const t of r.trades) {
      const at = t.exitAt || t.at;
      if (num(t.pnl) && at > prev.at && at <= now) logged += t.pnl;
    }
    res = reconcileDay({ balance: b.balance, prevBalance: prev.value, loggedPnl: round2(logged), now: now, cfg: r.cfg });
    if (res.unlogged) {
      r.trades.push(res.unlogged);
      io.kv.set('trades', r.trades);
      io.log.upsert('trades', res.unlogged.id, tradeRow(res.unlogged));
    }
  }
  io.kv.set('balance', { value: b.balance, at: now });
  const st = applySettings(r.settings, { equity: b.balance });
  io.kv.set('settings', st.settings);
  return { ok: true, diff: res.diff, unlogged: res.unlogged };
}

function writeAction(io, b, now) {
  const a = b.action;
  if (a === 'trade') return postTrade(io, b, now);
  if (a === 'closeDay') return closeDay(io, b, now);
  const r = read(io), s = r.s, cfg = r.cfg;
  if (a === 'feedback') {
    if (b.act !== 'accept' && b.act !== 'skip') return err('feedback ต้องเป็น accept หรือ skip');
    remember(io, s, { planId: String(b.planId || ''), at: now, action: b.act, reason: typeof b.reason === 'string' ? b.reason.slice(0, 300) : '',
      situation: situationOf(s, b.planId, null) }, cfg);
    saveState(io, s);
    return { ok: true };
  }
  if (a === 'view') {
    if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > 500) return err('มุมมองต้องยาว 1–500 ตัวอักษร');
    s.view = { text: b.text.trim(), at: now, reply: null };
    remember(io, s, { planId: 'view', at: now, action: 'มุมมองผู้ใช้', reason: s.view.text, situation: situationOf(s, null, null) }, cfg);
    saveState(io, s);
    return { ok: true };
  }
  if (a === 'checkManual') {
    if (b.side !== 'buy' && b.side !== 'sell') return err('ทิศต้องเป็น buy หรือ sell');
    if (!s.factors || !s.frame) return err('ยังไม่มีข้อมูลพอให้ตรวจ — รอตัวเฝ้ารันก่อน');
    const brake = brakeState(r.trades, now, cfg.equity, cfg);
    const g = checkManual({ side: b.side, f: s.factors, frame: s.frame, brake: brake, now: now, cfg: cfg });
    const p = s.plan;
    const match = p && (p.grade === 'A' || p.grade === 'B') && p.side === b.side && p.validUntil > now ? p : null;
    remember(io, s, { planId: 'manual', at: now, action: 'อยากเข้าไม้ ' + b.side, reason: g.approved ? 'ผ่านกฎ' : 'ไม่ผ่านกฎ',
      situation: situationOf(s, null, b.side) }, cfg);
    saveState(io, s);
    const why = explainGate(g);
    return { ok: true, gate: g, explanation: why.length ? why : ['ผ่านกฎทุกข้อ (' + g.checks.length + ' ข้อ) — ไม้นี้ยังนับเป็นไม้นอกแผน'],
      matchingPlan: match };
  }
  if (a === 'settings') {
    const st = applySettings(r.settings, b.patch || {});
    io.kv.set('settings', st.settings);
    for (const row of configRows(st.settings)) io.log.upsert('config', row[0], row);
    return { ok: true, settings: st.settings, rejected: st.rejected };
  }
  return null;
}

function handlePost(b, io, now) {
  b = b || {};
  const bad = auth(io, b.key);
  if (bad) return err(bad);
  if (b.action === 'secret') {
    if (SECRET_NAMES.indexOf(b.name) < 0) return err('ตั้งได้เฉพาะ ' + SECRET_NAMES.join(', '));
    if (typeof b.value !== 'string' || !b.value.trim() || b.value.length > 4096) return err('ค่าว่างหรือยาวเกินไป');
    io.props.set(b.name, b.value.trim());
    return { ok: true, saved: b.name };
  }
  if (b.action === 'state' || b.action === 'candles') return handleGet(b, io, now);
  if (b.action === 'analyze') {
    const w = runWatch(io, now, { forceSlow: true });
    const v = io.lock(function () { return stateView(io, now); });
    v.ran = w.ran;
    return v;
  }
  const out = io.lock(function () { return writeAction(io, b, now); });
  return out || err('ไม่รู้จักคำสั่ง ' + String(b.action).slice(0, 40));
}
return { handleGet: handleGet, handlePost: handlePost };
})();

// ===== Gold Desk — ส่วนเชื่อมกับ Google Apps Script =====
// ไฟล์นี้เป็นส่วนเดียวที่ใช้บริการของ Apps Script โดยตรง ส่วนตรรกะทั้งหมดอยู่ใน GD[...] ด้านบน
// ฟังก์ชันที่รันเองได้จากเมนู Apps Script: setup, selfTest   (onWatch / onNightly รันจาก trigger)
// หรือใช้เมนู "Gold Desk" ใน Google Sheet (onOpen) — ใส่ key, ตั้งค่าครั้งแรก, ทดสอบระบบ, แสดงรหัสลับ

function gdVersion() { return 'gold-desk'; }

// ---------- Sheet ----------

function tab_(ss, name) {
  var s = ss.getSheetByName(name);
  if (s) return s;
  s = ss.insertSheet(name);
  var head = GD['gas/store.js'].TABS[name];
  if (head) { s.appendRow(head); s.setFrozenRows(1); }
  return s;
}

// ค่าที่จะเขียนลงช่อง: ข้อความที่ Sheets อาจตีความเป็นสูตรหรือตัวเลข ให้ขึ้นต้นด้วย ' (Sheets ไม่เก็บ ' ตัวแรก)
function cell_(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return isFinite(v) ? v : '';
  if (typeof v === 'boolean') return v;
  if (v instanceof Date) return v;
  var s = typeof v === 'string' ? v : JSON.stringify(v);
  if (s.length > 49000) s = s.slice(0, 49000);
  return /^[=+\-@']/.test(s) ? "'" + s : s;
}
function text_(s) { return "'" + s; }

function widen_(sh, w) {
  var max = sh.getMaxColumns();
  if (w > max) sh.insertColumnsAfter(max, w - max);
}

// kv บนแท็บ state: หนึ่งแถวต่อคีย์ [คีย์, เวลาอัปเดต, JSON ช่องละ ≤40000 ตัวอักษร ...]
// แคชใช้ได้เฉพาะในช่วงที่ถือ lock อยู่ — lock() ล้างแคชตอนเข้าและออก เพื่อไม่ให้อ่านค่าเก่าที่งานอื่นเขียนทับไปแล้ว
function kvStore_(ss) {
  var rows = null, cells = {};
  function sheet() { return tab_(ss, 'state'); }
  function index() {
    if (rows) return rows;
    rows = {};
    var sh = sheet(), n = sh.getLastRow();
    if (n > 1) {
      var keys = sh.getRange(2, 1, n - 1, 1).getValues();
      for (var i = 0; i < keys.length; i++) if (keys[i][0] !== '') rows[String(keys[i][0])] = i + 2;
    }
    return rows;
  }
  return {
    get: function (key) {
      if (!Object.prototype.hasOwnProperty.call(cells, key)) {
        var r = index()[key], sh = sheet(), w = sh.getLastColumn();
        cells[key] = r && w > 2 ? sh.getRange(r, 3, 1, w - 2).getValues()[0].map(String) : [];
      }
      return GD['gas/store.js'].fromCells(cells[key]);
    },
    set: function (key, value) {
      var chunks = GD['gas/store.js'].toCells(value);
      var sh = sheet(), ix = index(), r = ix[key];
      if (!r) { r = Math.max(sh.getLastRow(), 1) + 1; ix[key] = r; }
      var w = Math.max(chunks.length + 2, sh.getLastColumn());
      widen_(sh, w);
      var row = [text_(key), new Date()];
      for (var i = 0; i < w - 2; i++) row.push(i < chunks.length ? text_(chunks[i]) : '');
      sh.getRange(r, 1, 1, w).setValues([row]);
      cells[key] = chunks;
    },
    reset: function () { rows = null; cells = {}; },
  };
}

function append_(ss, tab, rows) {
  if (!rows || !rows.length) return;
  var sh = tab_(ss, tab), w = 0;
  for (var i = 0; i < rows.length; i++) w = Math.max(w, rows[i].length);
  if (!w) return;
  widen_(sh, w);
  var vals = rows.map(function (r) { var o = []; for (var j = 0; j < w; j++) o.push(cell_(r[j])); return o; });
  sh.getRange(sh.getLastRow() + 1, 1, vals.length, w).setValues(vals);
}

function upsert_(ss, tab, id, row) {
  var sh = tab_(ss, tab), n = sh.getLastRow(), r = 0;
  if (n > 1) {
    var ids = sh.getRange(2, 1, n - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) { r = i + 2; break; }
  }
  if (!r) r = n + 1;
  widen_(sh, row.length);
  sh.getRange(r, 1, 1, row.length).setValues([row.map(cell_)]);
}

// ---------- io จริงของ Apps Script ----------

function fetch_(url, o) {
  o = o || {};
  var params = { method: o.method || 'get', muteHttpExceptions: true };
  var headers = {};
  for (var k in (o.headers || {})) if (k.toLowerCase() !== 'content-type') headers[k] = o.headers[k];
  params.headers = headers;
  if (o.payload !== undefined && o.payload !== null) { params.payload = o.payload; params.contentType = 'application/json'; }
  try {
    var res = UrlFetchApp.fetch(url, params);
    return { code: res.getResponseCode(), text: res.getContentText() };
  } catch (e) {
    return { code: 0, text: '' }; // ข้อความ error ของ UrlFetchApp อาจมี URL (token ของ Telegram) จึงไม่ส่งต่อ
  }
}

function gasIo_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  var kv = kvStore_(ss);
  return {
    props: {
      get: function (n) { return props.getProperty(n); },
      set: function (n, v) { props.setProperty(n, String(v)); },
    },
    kv: { get: kv.get, set: kv.set },
    log: {
      append: function (tab, rows) { append_(ss, tab, rows); },
      upsert: function (tab, id, row) { upsert_(ss, tab, id, row); },
    },
    http: { fetch: fetch_ },
    chartPng: function (bars) { return chartPng_(bars); },
    sleep: function (ms) { Utilities.sleep(ms); },
    lock: function (fn) {
      var l = LockService.getScriptLock();
      l.waitLock(30000);
      kv.reset();
      try { return fn(); } finally { kv.reset(); l.releaseLock(); }
    },
  };
}

// ---------- กราฟแท่งเทียนเป็นรูป PNG ให้ Gemini อ่าน (ใช้ไม่ได้ → null แล้วระบบใช้กฎแทน) ----------

function chartPng_(bars) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName('chart') || ss.insertSheet('chart');
    sh.hideSheet();
    var old = sh.getCharts();
    for (var i = 0; i < old.length; i++) sh.removeChart(old[i]);
    sh.clearContents();
    var out = [], specs = [['h1', 1], ['h4', 7]];
    for (var k = 0; k < specs.length; k++) {
      var list = (bars && bars[specs[k][0]]) || [];
      if (list.length < 10) continue;
      var rows = list.map(function (b) {
        var d = new Date(b.t + 7 * 3600000);
        var hh = ('0' + d.getUTCHours()).slice(-2) + ':' + ('0' + d.getUTCMinutes()).slice(-2);
        return [text_(d.getUTCDate() + ' ' + hh), b.l, b.o, b.c, b.h];
      });
      var range = sh.getRange(1, specs[k][1], rows.length, 5);
      range.setValues(rows);
      var chart = sh.newChart().asCandlestickChart().addRange(range).setPosition(1, specs[k][1] + 12, 0, 0)
        .setOption('title', 'XAUUSD ' + specs[k][0].toUpperCase()).setOption('legend', { position: 'none' })
        .setOption('width', 900).setOption('height', 500).build();
      sh.insertChart(chart);
      out.push(Utilities.base64Encode(chart.getAs('image/png').getBytes()));
    }
    return out.length ? out : null;
  } catch (e) {
    return null;
  }
}

// ---------- จุดเข้าใช้งาน ----------

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function scrub_(msg) {
  var props = PropertiesService.getScriptProperties();
  var names = GD['gas/selftest.js'].REQUIRED_PROPS;
  var s = String(msg);
  for (var i = 0; i < names.length; i++) {
    var v = props.getProperty(names[i]);
    if (v) s = s.split(v).join('***');
  }
  return s.slice(0, 200);
}

function safe_(fn) {
  try { return fn(); } catch (e) {
    var m = String(e && e.message ? e.message : e);
    if (/lock/i.test(m)) return { ok: false, error: 'ระบบกำลังทำงานอีกงานอยู่ ลองใหม่อีกครั้งในอีกครู่' };
    return { ok: false, error: 'ระบบขัดข้อง: ' + scrub_(m) };
  }
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  return json_(safe_(function () { return GD['gas/api.js'].handleGet(p, gasIo_(), Date.now()); }));
}

function doPost(e) {
  var body = null;
  try { body = JSON.parse(e && e.postData ? e.postData.contents : ''); } catch (x) { body = null; }
  if (!body || typeof body !== 'object') return json_({ ok: false, error: 'ข้อมูลที่ส่งมาอ่านไม่ได้ (ต้องเป็น JSON)' });
  return json_(safe_(function () { return GD['gas/api.js'].handlePost(body, gasIo_(), Date.now()); }));
}

function onWatch() {
  return GD['gas/watch.js'].runWatch(gasIo_(), Date.now()).ran;
}

function onNightly() {
  var t0 = Date.now();
  return GD['gas/job.js'].runNightlyJob(gasIo_(), t0, { startedAt: t0, clock: function () { return Date.now(); } }).ran;
}

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tabs = Object.keys(GD['gas/store.js'].TABS);
  for (var i = 0; i < tabs.length; i++) tab_(ss, tabs[i]);
  var io = gasIo_();
  io.lock(function () {
    var rows = GD['gas/store.js'].configRows(io.kv.get('settings') || {});
    for (var j = 0; j < rows.length; j++) io.log.upsert('config', rows[j][0], rows[j]);
  });

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('APP_SECRET')) {
    var secret = Utilities.getUuid().replace(/-/g, '');
    props.setProperty('APP_SECRET', secret);
    Logger.log('APP_SECRET (คัดลอกไปใส่ในแอป แล้วอย่าส่งให้ใคร): ' + secret);
  }

  var old = ScriptApp.getProjectTriggers();
  for (var k = 0; k < old.length; k++) {
    var fn = old[k].getHandlerFunction();
    if (fn === 'onWatch' || fn === 'onNightly') ScriptApp.deleteTrigger(old[k]);
  }
  ScriptApp.newTrigger('onWatch').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('onNightly').timeBased().everyDays(1).atHour(5).inTimezone('Asia/Bangkok').create();
  Logger.log('ตั้งเวลาแล้ว: onWatch ทุก 5 นาที, onNightly ทุกวัน 05:00 น. (เวลาไทย)');

  var b = GD['gas/job.js'].runBackfill(io, Date.now());
  Logger.log(backfillText_(b));
  return b;
}

function backfillText_(b) {
  return b.error ? 'ดึงประวัติราคาไม่สำเร็จ: ' + b.error + ' — ตั้งค่าให้ครบแล้วรัน setup อีกครั้ง'
    : 'ดึงประวัติราคาแล้ว ' + b.added + ' แท่ง (เรียก Twelve Data ' + b.calls + ' ครั้ง)';
}

function selfTestGemini_(io, key) {
  var prompt = {
    parts: [{ text: 'ทดสอบการเชื่อมต่อ ตอบ JSON โดยให้ ok_th เป็นคำว่า "พร้อม"' }],
    schema: { type: 'OBJECT', properties: { ok_th: { type: 'STRING' } }, required: ['ok_th'] },
    check: function (v) { return v && typeof v.ok_th === 'string' ? v : null; },
  };
  var cfg = GD['gas/store.js'].cfgFrom({}, {});
  var r = GD['gas/ai.js'].callAi(io, key, { offlineUntil: null, day: null, calls: 0, lastError: null }, Date.now(), cfg, prompt);
  return r.value ? { ok: true, detail: 'ตอบได้' } : { ok: false, error: r.ai.lastError };
}

function selfTestTelegram_(io, token) {
  var base = 'https://api.telegram.org/bot' + token + '/';
  var parse = function (t) { try { return JSON.parse(t); } catch (e) { return null; } };
  var me = io.http.fetch(base + 'getMe', { method: 'get' });
  var mj = parse(me.text);
  if (me.code !== 200 || !mj || !mj.ok) {
    return { ok: false, error: me.code === 401 || me.code === 404 ? 'token ไม่ถูกต้อง — ตรวจ TELEGRAM_TOKEN อีกครั้ง'
      : 'ติดต่อ Telegram ไม่ได้ (HTTP ' + me.code + ')' };
  }
  var bot = '@' + (mj.result && mj.result.username ? mj.result.username : 'bot');
  var chat = io.props.get('TELEGRAM_CHAT_ID');
  if (!chat) {
    var up = io.http.fetch(base + 'getUpdates', { method: 'get' });
    chat = up.code === 200 ? GD['gas/selftest.js'].findChatId(up.text) : null;
    if (!chat) return { ok: false, error: 'บอท ' + bot + ' ใช้ได้ แต่ยังหา chat id ไม่เจอ — ส่ง /start ให้บอทใน Telegram แล้วรัน selfTest อีกครั้ง' };
    io.props.set('TELEGRAM_CHAT_ID', chat);
  }
  var req = GD['gas/notify.js'].tgRequest(token, chat, '✅ Gold Desk เชื่อมต่อ Telegram แล้ว');
  var res = io.http.fetch(req.url, { method: 'post', headers: { 'Content-Type': 'application/json' }, payload: req.payload });
  var sj = parse(res.text);
  if (res.code !== 200 || !sj || !sj.ok) {
    return { ok: false, error: 'ส่งข้อความทดสอบไม่ได้ — ' + (sj && sj.description ? String(sj.description).slice(0, 120) : 'HTTP ' + res.code) };
  }
  return { ok: true, detail: 'บอท ' + bot + ' ส่งข้อความทดสอบแล้ว' };
}

function selfTest() {
  var io = gasIo_();
  var td = null, gemini = null, telegram = null;
  var tdKey = io.props.get('TWELVEDATA_KEY');
  if (tdKey) {
    var r = GD['gas/prices.js'].fetchLatest(io, tdKey, 1);
    td = r.ok ? { ok: true, detail: 'ดึงราคาได้' } : { ok: false, error: r.error };
  }
  var gKey = io.props.get('GEMINI_KEY');
  if (gKey) gemini = selfTestGemini_(io, gKey);
  var tok = io.props.get('TELEGRAM_TOKEN');
  if (tok) telegram = selfTestTelegram_(io, tok);
  var names = GD['gas/selftest.js'].REQUIRED_PROPS, has = {};
  for (var i = 0; i < names.length; i++) has[names[i]] = !!io.props.get(names[i]);
  var lines = GD['gas/selftest.js'].selfTestReport({ props: has, td: td, gemini: gemini, telegram: telegram });
  Logger.log(lines.join('\n'));
  return lines;
}

// ---------- เมนู "Gold Desk" ใน Google Sheet ----------
// ติดตั้งได้โดยไม่ต้องเข้าหน้าตั้งค่าของ Apps Script: วาง key ในกล่อง, กดตั้งค่า, กดทดสอบ (ใช้บนคอมพิวเตอร์ — แอป Sheets บนมือถือไม่แสดงเมนูนี้)

var KEY_ASK_ = [
  ['TWELVEDATA_KEY', 'Twelve Data', 'วาง API key ของ Twelve Data (twelvedata.com › API Keys)'],
  ['GEMINI_KEY', 'Gemini', 'วาง API key ของ Gemini (aistudio.google.com › Get API key)'],
  ['TELEGRAM_TOKEN', 'Telegram', 'วาง token ของบอท Telegram ที่ได้จาก @BotFather (หน้าตาแบบ 123456789:AA...)'],
];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Gold Desk')
    .addItem('1) ใส่ key', 'menuKeys')
    .addItem('2) ตั้งค่าครั้งแรก', 'menuSetup')
    .addItem('3) ทดสอบระบบ', 'menuSelfTest')
    .addSeparator()
    .addItem('แสดงรหัสลับของแอป', 'menuShowSecret')
    .addToUi();
}

function keyProblem_(name, v) {
  if (v.length < 8 || /\s/.test(v)) return 'สั้นเกินไปหรือมีช่องว่าง';
  if (name === 'TELEGRAM_TOKEN' && !/^\d+:[A-Za-z0-9_-]{20,}$/.test(v)) return 'ไม่ใช่รูปแบบ token ของ Telegram';
  return null;
}

function menuKeys() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var saved = [], kept = [], bad = [];
  for (var i = 0; i < KEY_ASK_.length; i++) {
    var name = KEY_ASK_[i][0], has = !!props.getProperty(name);
    var r = ui.prompt('Gold Desk — key ' + KEY_ASK_[i][1] + ' (' + (i + 1) + '/' + KEY_ASK_.length + ')',
      KEY_ASK_[i][2] + (has ? '\n\nมีค่าอยู่แล้ว — เว้นว่างแล้วกด OK เพื่อใช้ค่าเดิม' : ''), ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) break;
    var v = String(r.getResponseText() || '').trim();
    if (!v) { if (has) kept.push(name); continue; }
    var why = keyProblem_(name, v);
    if (why) { bad.push(name + ' (' + why + ')'); continue; }
    props.setProperty(name, v);
    saved.push(name);
  }
  var lines = [];
  if (saved.length) lines.push('✅ บันทึกแล้ว: ' + saved.join(', '));
  if (kept.length) lines.push('ใช้ค่าเดิม: ' + kept.join(', '));
  if (bad.length) lines.push('❌ ไม่ได้บันทึก: ' + bad.join(', ') + ' — คัดลอกใหม่แล้วกดเมนู 1) ใส่ key อีกครั้ง');
  if (!lines.length) lines.push('ยังไม่ได้บันทึก key ใดๆ');
  lines.push('');
  lines.push(props.getProperty('APP_SECRET') ? 'ขั้นต่อไป: เมนู 3) ทดสอบระบบ' : 'ขั้นต่อไป: เมนู 2) ตั้งค่าครั้งแรก');
  ui.alert('Gold Desk — key', lines.join('\n'), ui.ButtonSet.OK);
}

function menuSetup() {
  var ui = SpreadsheetApp.getUi();
  SpreadsheetApp.getActiveSpreadsheet().toast('กำลังสร้างแท็บ ตั้งเวลา และดึงประวัติราคา — ใช้เวลาประมาณ 2 นาที อย่าปิดหน้านี้', 'Gold Desk', 180);
  var b = setup();
  var secret = PropertiesService.getScriptProperties().getProperty('APP_SECRET');
  ui.alert('Gold Desk — ตั้งค่าครั้งแรกเสร็จแล้ว', [
    '✅ สร้างแท็บ และตั้งให้ตัวเฝ้าทำงานทุก 5 นาที (งานกลางคืน 05:00 น.)',
    (b.error ? '❌ ' : '✅ ') + backfillText_(b),
    '',
    'รหัสลับของแอป (ใส่ในแอปมือถือ อย่าส่งให้ใคร):',
    secret,
    '',
    'ขั้นต่อไป: เมนู 3) ทดสอบระบบ',
  ].join('\n'), ui.ButtonSet.OK);
}

function menuSelfTest() {
  var ui = SpreadsheetApp.getUi();
  var lines = selfTest();
  ui.alert('Gold Desk — ผลการทดสอบ', lines.join('\n'), ui.ButtonSet.OK);
}

function menuShowSecret() {
  var ui = SpreadsheetApp.getUi();
  var secret = PropertiesService.getScriptProperties().getProperty('APP_SECRET');
  ui.alert('Gold Desk — รหัสลับของแอป', secret
    ? secret + '\n\nใส่ในหน้าตั้งค่าของแอปมือถือ อย่าส่งให้ใคร'
    : 'ยังไม่มีรหัสลับ — กดเมนู 2) ตั้งค่าครั้งแรก ก่อน', ui.ButtonSet.OK);
}
