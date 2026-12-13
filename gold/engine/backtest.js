// Backtester: walks closed 5m bars, runs the slow/fast cycles as live would, simulates a user who takes
// every grade-A plan the gate approves, and runs a nightly-lite adaptation at each trading-day boundary.
// No bar after the current one is ever passed to a cycle or to outcome tracking.
import { PARTS, createTrace } from './trace.js';
import { normalize, resampleAll, barsAt } from './candles.js';
import { dayStart } from './market.js';
import { slowDue } from './planner.js';
import { runSlowCycle, runFastCycle } from './cycle.js';
import { trackOutcome, pnlOf } from './outcome.js';
import { updateWeights } from './reward.js';
import { metrics, setupHealth } from './performance.js';
import { remember } from './memory.js';
import { reflectDay } from './reflect.js';

const BAR = 300000;

export const MINIMAL_PARTS = ['in.ohlcv', 'in.quant', 'a1', 'b5', 'out.factors', 'out.signals', 'out.weights', 'out.orders', 'out.risk'];

// What each optional part does when switched off (ablation). Shown by the CLI.
export const NEUTRAL = {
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

export function runBacktest(o) {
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
      weights = updateWeights(weights, fresh.map(function (rec) { return { r: rec.outcome.r, votes: rec.votes }; }), cfg);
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

export function runAblation(o) {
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
