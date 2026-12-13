// Rule-based analysts. Each returns a Vote { agent, score -1..1, confidence 0..1, reason (Thai), source }.
// news/chart are stand-ins for the AI analysts of Plan 2 (same output shape, source 'ai' there).
import { swings } from './indicators.js';

function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
function sign(x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }
function vote(agent, score, confidence, reason) {
  return { agent: agent, score: clamp(score, -1, 1), confidence: clamp(confidence, 0, 1), reason: reason, source: 'rules' };
}
function dirText(s) { return s > 0.1 ? 'เอียงขึ้น' : s < -0.1 ? 'เอียงลง' : 'เป็นกลาง'; }

export function trendAnalyst(f) {
  const s = 0.5 * f.trend4h + 0.3 * f.trend1h + 0.2 * sign(f.ema20_15 - f.ema50_15);
  return vote('trend', s, Math.min(1, f.adx4h / 40),
    'เทรนด์ ' + dirText(s) + ' (4H ' + f.trend4h + ', 1H ' + f.trend1h + ', ADX ' + f.adx4h.toFixed(0) + ')');
}

export function momentumAnalyst(f) {
  const s = (f.rsi15 - 50) / 25;
  return vote('momentum', s, 0.5, 'โมเมนตัม ' + dirText(s) + ' (RSI15 ' + f.rsi15.toFixed(0) + ')');
}

export function structureAnalyst(f) {
  const nearSup = f.nearestBelow && f.nearestBelow.distAtr15 <= 0.5;
  const nearRes = f.nearestAbove && f.nearestAbove.distAtr15 <= 0.5;
  let s = 0, why = 'ไม่ได้อยู่ใกล้แนวสำคัญ';
  if (nearSup && !nearRes) { s = 0.5; why = 'อยู่ใกล้แนวรับ ' + f.nearestBelow.price.toFixed(2); }
  if (nearRes && !nearSup) { s = -0.5; why = 'อยู่ใกล้แนวต้าน ' + f.nearestAbove.price.toFixed(2); }
  if (nearRes && nearSup) why = 'อยู่ระหว่างแนวรับและแนวต้านที่ชิดกัน';
  return vote('structure', s, 0.6, why);
}

export function newsStandIn(calendar, now, cfg) {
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

export function chartStandIn(bars) {
  const s = swings(bars.h1.slice(-120), 2, 2);
  const hs = s.highs.slice(-2), ls = s.lows.slice(-2);
  if (hs.length < 2 || ls.length < 2) return vote('chart', 0, 0.5, 'โครงสร้างกราฟ 1H ยังไม่ชัด');
  const hh = hs[1].price > hs[0].price, hl = ls[1].price > ls[0].price;
  const lh = hs[1].price < hs[0].price, ll = ls[1].price < ls[0].price;
  if (hh && hl) return vote('chart', 0.6, 0.5, 'กราฟ 1H ทำยอดสูงขึ้นและฐานยกตัว (HH/HL)');
  if (lh && ll) return vote('chart', -0.6, 0.5, 'กราฟ 1H ทำยอดต่ำลงและฐานต่ำลง (LH/LL)');
  return vote('chart', 0, 0.5, 'กราฟ 1H สวิงปนกัน ไม่มีทิศ');
}

export function kbAnalyst(similar) {
  // r is per trade; a sell's R is evidence in the opposite market direction.
  const rs = (similar || []).filter(function (m) { return typeof m.r === 'number' && isFinite(m.r); })
    .map(function (m) { return m.situation && m.situation.side === 'sell' ? -m.r : m.r; });
  if (!rs.length) return vote('kb', 0, 0, 'ยังไม่มีสถานการณ์คล้ายกันในบันทึก');
  let sum = 0; for (const r of rs) sum += r;
  const mean = sum / rs.length;
  return vote('kb', mean / 2, rs.length / 10,
    'สถานการณ์คล้ายกัน ' + rs.length + ' ครั้ง ผลเฉลี่ย' + (mean >= 0 ? 'เอียงขึ้น ' : 'เอียงลง ') + Math.abs(mean).toFixed(2) + 'R');
}
