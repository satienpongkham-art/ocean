// The two cycles. Slow: 4H/1H → regime, news, chart, debate → frame. Fast (Task 12): 5m/15m → plan.
import { createTrace } from './trace.js';
import { buildBars } from './candles.js';
import { computeFactors } from './factors.js';
import { detectRegime } from './regime.js';
import { trendAnalyst, momentumAnalyst, structureAnalyst, newsStandIn, chartStandIn, kbAnalyst } from './analysts.js';
import { debateStandIn } from './debate.js';
import { buildFrame } from './frame.js';
import { brakeState } from './brake.js';
import { planSteps } from './planner.js';
import { recallSimilar } from './memory.js';
import { createBus } from './bus.js';
import { aggregate } from './aggregate.js';
import { detectCandidates } from './setups.js';
import { selectTop, gradeOf } from './select.js';
import { positionSize } from './sizing.js';
import { gate } from './gate.js';
import { explainPlan } from './human.js';

// Each cycle reads at most this many recent 5m bars (≈ 300 1H bars) to bound cost.
export const WINDOW_5M = 3600;
function recent(m5) { return m5.length > WINDOW_5M ? m5.slice(m5.length - WINDOW_5M) : m5; }

function has(steps, p) { return steps.indexOf(p) >= 0; }
function quietNews() { return { agent: 'news', score: 0, confidence: 0, reason: 'ไม่มีข่าวสำคัญใกล้ๆ', source: 'rules' }; }

export function runSlowCycle(o) {
  const cfg = o.cfg, now = o.now, ai = o.ai || {};
  const trace = createTrace(now);
  const brake = brakeState(o.trades || [], now, o.equity, cfg);
  const steps = planSteps('slow', { now: now, brake: brake, calendar: o.calendar, cfg: cfg });
  if (!steps.length) return { status: 'closed', frame: null, regime: null, trace: trace };
  trace.log('a4', 'รอบภาพใหญ่: ' + steps.join(', '));
  const bars = buildBars(recent(o.m5), now);
  trace.log('in.ohlcv', 'แท่ง 1H ' + bars.h1.length + ' · 4H ' + bars.h4.length);
  const f = o.m5.length >= cfg.warmupBars5m ? computeFactors(bars, cfg) : null;
  if (!f) return { status: 'insufficient-data', frame: null, regime: null, trace: trace };
  trace.log('in.quant', 'ATR1H ' + f.atr1h.toFixed(2) + ' · ADX4H ' + f.adx4h.toFixed(1));
  const regime = detectRegime(f, cfg);
  trace.log('c5', 'regime ' + regime.regime);
  let usedAi = false;
  let news;
  if (ai.news) { news = ai.news; usedAi = true; }
  else news = has(steps, 'in.text') ? newsStandIn(o.calendar, now, cfg) : quietNews();
  if (has(steps, 'in.text')) trace.log('in.text', news.reason);
  let chart;
  if (ai.chart) { chart = ai.chart; usedAi = true; } else chart = chartStandIn(bars);
  trace.log('in.chart', chart.reason);
  const similar = recallSimilar(o.memory || [], { regime: regime.regime, session: f.session, setup: null, side: null }, 5);
  trace.log('c1', 'ค้นความจำได้ ' + similar.length + ' รายการ');
  const kb = kbAnalyst(similar);
  trace.log('in.kb', kb.reason);
  const votes = [trendAnalyst(f), momentumAnalyst(f), structureAnalyst(f), news, chart, kb];
  let debate;
  if (ai.debate) { debate = ai.debate; usedAi = true; }
  else if (has(steps, 'b3')) debate = debateStandIn(votes);
  else debate = { verdict: 'no-trade', longCase: [], shortCase: [], source: 'rules' };
  if (has(steps, 'b3') || ai.debate) trace.log('b3', 'ดีเบต: ' + debate.verdict);
  const frame = buildFrame({ regime: regime, debate: debate, votes: { news: news, chart: chart }, calendar: o.calendar,
    now: now, cfg: cfg, source: usedAi ? 'ai' : 'rules' });
  trace.log('a3', 'กรอบ: ' + frame.allowedSide + ' · ' + frame.allowedSetups.join('/'));
  return { status: 'ok', frame: frame, regime: regime, factors: f, votes: votes, trace: trace };
}

const MIN = 60000;
const RISK_TH = { dailyLoss: 'ขาดทุนถึงเพดาน', maxTrades: 'ครบจำนวนไม้' };

export function runFastCycle(o) {
  const cfg = o.cfg, now = o.now, frame = o.frame;
  const trace = createTrace(now);
  const brake = brakeState(o.trades || [], now, o.equity, cfg);
  const steps = planSteps('fast', { now: now, brake: brake, calendar: o.calendar, cfg: cfg });
  const res = { status: 'ok', brake: brake, votes: [], agg: null, candidates: [], plan: null, gate: null,
    messages: [], memoryEntries: [], trace: trace };
  if (!steps.length) { res.status = 'closed'; return res; }
  trace.log('a4', 'รอบหาจุดเข้า: ' + steps.length + ' ขั้น');
  const bars = buildBars(recent(o.m5), now);
  trace.log('in.ohlcv', 'แท่ง 5m ' + bars.m5.length + ' · 15m ' + bars.m15.length);
  const f = o.m5.length >= cfg.warmupBars5m ? computeFactors(bars, cfg) : null;
  if (!f) { res.status = 'insufficient-data'; return res; }
  res.factors = f;
  trace.log('in.quant', 'ATR15 ' + f.atr15.toFixed(2) + ' · RSI15 ' + f.rsi15.toFixed(0));
  trace.log('out.factors', 'price ' + f.price.toFixed(2) + ' · trend4H ' + f.trend4h + ' · atr%1H ' + f.atrPct1h.toFixed(2));
  trace.log('out.risk', 'ไม้วันนี้ ' + brake.tradesToday + '/' + cfg.brake.maxTradesPerDay + ' · ขาดทุน ' +
    brake.lossTodayPct.toFixed(2) + '%/' + cfg.brake.dailyLossLockPct + '%' + (brake.locked ? ' · ล็อก: ' + RISK_TH[brake.lockReason] : ''));
  if (brake.locked) { res.status = 'locked'; return res; }
  if (!frame) { res.status = 'no-setup'; return res; }

  // Analysts: news and chart readings come from the slow layer's frame (AI or rules).
  const news = frame.votes.news, chart = frame.votes.chart;
  trace.log('in.text', news.reason);
  trace.log('in.chart', chart.reason);
  const situation = { regime: frame.regime, session: f.session, setup: null, side: null };
  const similar = recallSimilar(o.memory || [], situation, 5);
  trace.log('c1', 'ค้นความจำได้ ' + similar.length + ' รายการ');
  const kb = kbAnalyst(similar);
  trace.log('in.kb', kb.reason);
  const votes = [trendAnalyst(f), momentumAnalyst(f), structureAnalyst(f), news, chart, kb];
  res.votes = votes;

  // b-1: risk talks to alpha directly when volatility is abnormal.
  const bus = createBus(trace);
  if (f.atrPct1h >= cfg.regime.highVolPct) bus.post('risk', 'alpha', 'ATR สูงผิดปกติ — งดเข้าแบบทันที');
  const noMarket = bus.inbox('alpha').length > 0;
  res.messages = bus.messages;

  const agg = aggregate(votes, o.weights || {});
  res.agg = agg;
  trace.log('b2', 'คะแนนรวม ' + agg.score.toFixed(2) + ' (มั่นใจ ' + agg.confidence.toFixed(2) + ')');

  const health = o.setupHealth || {};
  const cands = detectCandidates(bars, f, cfg).filter(function (c) {
    return frame.allowedSetups.indexOf(c.setup) >= 0 && health[c.setup] !== 'paused' && !(noMarket && c.entryType === 'market');
  });
  res.candidates = cands;
  trace.log('a3', 'กรอบ ' + frame.allowedSide + ' → setup ที่เข้าเกณฑ์ ' + cands.length + ' แบบ');
  if (!cands.length) { res.status = 'no-setup'; return res; }

  const top = selectTop(cands, agg, cfg.kTop)[0];
  trace.log('b4', 'เลือก ' + top.cand.setup + ' ' + top.cand.side + ' คะแนน ' + top.score.toFixed(2));
  const c = top.cand;
  const size = positionSize({ equity: o.equity, riskPct: cfg.riskPct, riskMult: frame.riskMult, entry: c.entry, sl: c.sl,
    contractSize: cfg.contractSize, minLot: cfg.minLot, lotStep: cfg.lotStep });
  trace.log('out.weights', (c.side === 'buy' ? 'long ' : 'short ') + size.lots.toFixed(2) + ' lot · เสี่ยง $' + size.riskAmount.toFixed(2));
  const risk = Math.abs(c.entry - c.sl);
  const plan = {
    setup: c.setup, side: c.side, entryType: c.entryType, entry: c.entry, sl: c.sl, tp1: c.tp1, tp2: c.tp2,
    strength: c.strength, reason: c.reason, id: 'p' + now, createdAt: now,
    validUntil: now + cfg.plan.validBars15m * 15 * MIN, lots: size.lots, riskAmount: size.riskAmount,
    rr: risk > 0 ? Math.abs(c.tp1 - c.entry) / risk : 0, score: top.score, grade: 'C', explanation: [],
  };
  trace.log('a1', 'Alpha ' + c.setup + ' → Portfolio ' + size.lots.toFixed(2) + ' lot → Trader ' + c.entryType);
  trace.log('out.orders', c.side + ' ' + c.entryType + ' ' + c.entry + ' SL ' + c.sl + ' TP ' + c.tp1 + '/' + c.tp2);
  const g = gate({ cand: c, lots: size.lots, brake: brake, frame: frame, f: f, now: now, cfg: cfg });
  res.gate = g;
  trace.log('b5', g.approved ? 'ผ่าน' : 'ไม่ผ่าน: ' + g.checks.filter(function (x) { return !x.ok; }).map(function (x) { return x.rule; }).join(', '));
  plan.grade = gradeOf(top.score, g.approved, frame.allowedSide === c.side, cfg);
  trace.log('out.signals', 'เกรด ' + plan.grade + ' ' + c.side);
  plan.explanation = explainPlan(plan, g, votes, frame, cfg);
  trace.log('a5', 'คำอธิบาย ' + plan.explanation.length + ' บรรทัด');
  const entry = { id: 'sig-' + plan.id, at: now, kind: 'signal',
    situation: { regime: frame.regime, session: f.session, setup: c.setup, side: c.side },
    text: 'เกรด ' + plan.grade + ' ' + c.setup + ' ' + c.side, r: null };
  res.memoryEntries = [entry];
  trace.log('c1', 'บันทึกสัญญาณลงความจำ');
  res.plan = plan;
  return res;
}
