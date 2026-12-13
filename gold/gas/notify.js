// Telegram: ข้อความแจ้งเตือน (ภาษาไทย ราคาฝั่งโบรก เวลาไทย) และการตัดสินว่าจะส่งอะไร โดยไม่ส่งซ้ำ
import { dayStart } from '../engine/market.js';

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

export function tgRequest(token, chatId, text) {
  return { url: 'https://api.telegram.org/bot' + token + '/sendMessage',
    payload: JSON.stringify({ chat_id: chatId, text: text, parse_mode: 'HTML', disable_web_page_preview: true }) };
}

export function alertText(plan, frame, cfg) {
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

export function lockText(brake, cfg) {
  return '🔒 <b>ล็อกแล้ว</b> — ' + (LOCK_TH[brake.lockReason] || 'ถึงเพดานความเสี่ยง') + '\n' +
    'ปลดล็อก ' + hhmm(brake.lockedUntil, cfg) + ' น. · ระหว่างนี้ระบบจะไม่ส่งสัญญาณ';
}

export function dayEndText(brake, cfg) {
  return '🌙 <b>ได้เวลาปิดวัน</b>\nเปิดแอป กด "ปิดวัน" แล้วใส่ balance จาก MT5\n' +
    'วันนี้ใช้ไป ' + (brake.tradesToday || 0) + '/' + cfg.brake.maxTradesPerDay + ' ไม้ · ขาดทุน ' +
    (brake.lossTodayPct || 0).toFixed(1) + '%/' + cfg.brake.dailyLossLockPct + '%';
}

export function staleText(ageMin) {
  return '⚠️ <b>ราคาเก่า ' + Math.round(ageMin) + ' นาที</b>\nดึงราคาไม่ได้ ระบบหยุดออกสัญญาณจนกว่าราคาจะกลับมา';
}

function reminderAt(now, cfg) {
  const p = String(cfg.dayEndReminder || '23:00').split(':');
  const mins = ((parseInt(p[0], 10) * 60 + parseInt(p[1] || '0', 10) - cfg.dayStartHour * 60) % 1440 + 1440) % 1440;
  return dayStart(now, cfg) + mins * MIN;
}

export function decideMessages(ns, o) {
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

export function markSent(ns, keys, now) {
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

export function sendAll(io, token, chatId, messages) {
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
