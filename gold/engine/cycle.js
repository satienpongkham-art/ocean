// The two cycles. Slow: 4H/1H → regime, news, chart, debate → frame. Fast: 5m/15m → plan.
// `o.parts` (Set of part ids) switches parts off for ablation; behaviour when off = NEUTRAL in backtest.js.
// `o.bars` lets the backtest pass precomputed windows (identical to buildBars on the live path).
import { createTrace } from './trace.js';
import { buildBars } from './candles.js';
import { computeFactors } from './factors.js';
import { detectRegime } from './regime.js';
import { trendAnalyst, momentumAnalyst, structureAnalyst, newsStandIn, chartStandIn, kbAnalyst } from './analysts.js';
import { debateStandIn } from './debate.js';
import { buildFrame } from './frame.js';
import { brakeState } from './brake.js';
import { planSteps, FAST_PARTS, SLOW_PARTS } from './planner.js';
import { isMarketOpen } from './market.js';
import { recallSimilar } from './memory.js';
import { createBus } from './bus.js';
import { aggregate } from './aggregate.js';
import { detectCandidates, SETUPS } from './setups.js';
import { selectTop, gradeOf } from './select.js';
import { positionSize } from './sizing.js';
import { gate } from './gate.js';
import { explainPlan } from './human.js';

// Each live cycle reads at most this many recent 5m bars (enough for every TF_WINDOW).
export const WINDOW_5M = 3600;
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

export function runSlowCycle(o) {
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

export function runFastCycle(o) {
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
