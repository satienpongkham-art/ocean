// The nightly pass (after the 05:00 BKK day cut): settle paper signals, learn (c-3 reward, c-4 performance,
// c-2 reflection, c-1 memory), tune setups (a-2 on in.backtest), and summarise the risk picture.
import { createTrace } from './trace.js';
import { normalize } from './candles.js';
import { dayStart, sessionOf } from './market.js';
import { planSteps } from './planner.js';
import { trackOutcome } from './outcome.js';
import { updateWeights, rewardRecords } from './reward.js';
import { metrics, setupHealth } from './performance.js';
import { reflectDay } from './reflect.js';
import { remember } from './memory.js';
import { tuneSetup } from './tune.js';

const BAR = 300000, DAY = 86400000;
const FINAL = { tp: true, sl: true, expired: true };

export function runNightly(o) {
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
