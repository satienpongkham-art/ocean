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

function has(steps, p) { return steps.indexOf(p) >= 0; }
function quietNews() { return { agent: 'news', score: 0, confidence: 0, reason: 'ไม่มีข่าวสำคัญใกล้ๆ', source: 'rules' }; }

export function runSlowCycle(o) {
  const cfg = o.cfg, now = o.now, ai = o.ai || {};
  const trace = createTrace(now);
  const brake = brakeState(o.trades || [], now, o.equity, cfg);
  const steps = planSteps('slow', { now: now, brake: brake, calendar: o.calendar, cfg: cfg });
  if (!steps.length) return { status: 'closed', frame: null, regime: null, trace: trace };
  trace.log('a4', 'รอบภาพใหญ่: ' + steps.join(', '));
  const bars = buildBars(o.m5, now);
  trace.log('in.ohlcv', 'แท่ง 1H ' + bars.h1.length + ' · 4H ' + bars.h4.length);
  const f = computeFactors(bars, cfg);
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
