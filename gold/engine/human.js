// a-5 Human collaboration: explanations for the user and their feedback into memory.
import { remember } from './memory.js';

const REGIME_TH = { bull: 'ขาขึ้น', bear: 'ขาลง', range: 'ไซด์เวย์', highvol: 'ผันผวนสูง' };
const VERDICT_TH = { long: 'ฝั่ง Buy ชนะ', short: 'ฝั่ง Sell ชนะ', 'no-trade': 'ไม่เทรด' };
const TYPE_TH = { market: 'เข้าทันที', limit: 'ตั้ง limit', stop: 'ตั้ง stop' };

function px(x, cfg) { return (x + (cfg.brokerOffset || 0)).toFixed(2); }

export function explainGate(gate) {
  return gate.checks.filter(function (c) { return !c.ok; }).map(function (c) { return 'ไม่ผ่าน: ' + c.detail; });
}

export function explainPlan(plan, gate, votes, frame, cfg) {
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

export function applyFeedback(mem, fb, cfg) {
  return remember(mem, {
    id: 'fb-' + fb.planId + '-' + fb.at, at: fb.at, kind: 'feedback', situation: fb.situation,
    text: fb.action + (fb.reason ? ': ' + fb.reason : ''), r: null,
  }, cfg);
}
