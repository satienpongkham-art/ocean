// Gemini: คำขอแบบ JSON ตาม schema, ตัวตรวจคำตอบ (ตัดราคา/lot ทิ้งเสมอ), งบรายวัน และโหมด "AI ออฟไลน์"
import { dayStart } from '../engine/market.js';

export const MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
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

export function geminiRequest(o) {
  const body = { contents: [{ role: 'user', parts: o.parts }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: o.schema, temperature: 0.2 } };
  return { url: API + o.model + ':generateContent', headers: { 'x-goog-api-key': o.key, 'Content-Type': 'application/json' },
    payload: JSON.stringify(body) };
}

function fail(error, code) {
  return { ok: false, error: error, retryable: code === 429 || code >= 500, modelGone: code === 404 };
}

export function parseGemini(code, text) {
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

export function toVote(agent, obj) {
  if (!isObj(obj) || !num(obj.score) || !num(obj.confidence)) return null;
  return { agent: agent, score: clamp(obj.score, -1, 1), confidence: clamp(obj.confidence, 0, 1),
    reason: typeof obj.reason_th === 'string' ? obj.reason_th.slice(0, 300) : '', source: 'ai' };
}

export function toDebate(obj) {
  if (!isObj(obj) || ['long', 'short', 'no-trade'].indexOf(obj.verdict) < 0) return null;
  const longCase = obj.longCase === undefined ? [] : strs(obj.longCase, 5, 200);
  const shortCase = obj.shortCase === undefined ? [] : strs(obj.shortCase, 5, 200);
  if (!longCase || !shortCase) return null;
  const d = { verdict: obj.verdict, longCase: longCase, shortCase: shortCase, source: 'ai' };
  if (typeof obj.viewReply === 'string' && obj.viewReply.trim()) d.viewReply = obj.viewReply.trim().slice(0, 400);
  return d;
}

export function toLessons(obj) {
  const l = isObj(obj) ? strs(obj.lessons_th, 3, 200) : null;
  return l && l.length ? l : null;
}

function prompt(text, schema, check) { return { parts: [{ text: text + '\n\n' + RULES }], schema: schema, check: check }; }

export function newsPrompt(events, titles, now) {
  const ev = (events || []).map(function (e) {
    return '- ' + bkk(e.t) + ' น. (เวลาไทย, ' + Math.round((e.t - now) / MIN) + ' นาทีจากตอนนี้) ' + e.currency + ' ' + e.title + ' [' + e.impact + ']';
  });
  const tl = (titles || []).map(function (t) { return '- ' + t; });
  return prompt('คุณเป็นนักวิเคราะห์ข่าวของทองคำ (XAU/USD) ตอนนี้ ' + bkk(now) + ' น. เวลาไทย\n' +
    'ให้คะแนนผลของข่าวต่อราคาทองในอีกไม่กี่ชั่วโมงข้างหน้า: score จาก -1 (ลบต่อทอง) ถึง +1 (บวกต่อทอง), confidence 0 ถึง 1, reason_th สั้นๆ ไม่เกิน 200 ตัวอักษร\n' +
    'You are a gold news analyst. Score the next few hours.\n\nปฏิทินข่าว USD:\n' + (ev.length ? ev.join('\n') : '- ไม่มี') +
    '\n\nหัวข้อข่าวล่าสุด:\n' + (tl.length ? tl.join('\n') : '- ไม่มี'), VOTE_SCHEMA, function (v) { return toVote('news', v); });
}

export function chartPrompt(levels) {
  return prompt('ภาพที่แนบคือกราฟแท่งเทียน XAU/USD: ภาพแรกเป็น 1H ภาพที่สองเป็น 4H\n' +
    'อ่านโครงสร้างราคา (ยอด/ฐานสูงขึ้นหรือต่ำลง, การทดสอบแนว, รูปแบบแท่งเทียน) แล้วให้ score -1 (ขาลง) ถึง +1 (ขาขึ้น), confidence 0 ถึง 1, reason_th สั้นๆ\n' +
    'Read the chart structure of the attached 1H and 4H candlestick images.\n' +
    'แนวที่ระบบคำนวณได้ (ใช้ประกอบเท่านั้น): ' + ((levels || []).length ? levels.map(function (x) { return fx(x, 2); }).join(', ') : '-'),
    VOTE_SCHEMA, function (v) { return toVote('chart', v); });
}

export function sidePrompt(side, pack) {
  const who = side === 'long' ? 'Long Analyst: หาเหตุผลที่สนับสนุนการ Buy ทอง' : 'Short Analyst: หาเหตุผลที่สนับสนุนการ Sell ทอง';
  return prompt('คุณคือ ' + who + ' จากหลักฐานด้านล่างเท่านั้น ไม่เกิน 5 ข้อ ข้อละสั้นๆ ใน points_th\n' +
    'You argue one side of a debate using only this evidence.\n\nหลักฐาน:\n' + pack, POINTS_SCHEMA,
    function (v) { return isObj(v) ? strs(v.points_th, 5, 200) : null; });
}

export function facilitatorPrompt(pack, longCase, shortCase, userView) {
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

export function reflectPrompt(stats) {
  return prompt('คุณคือโค้ชการเทรดทองของผู้ใช้ ทบทวนการตัดสินใจเทียบกับผลลัพธ์ด้านล่าง (รวมไม้ตามแผนเทียบนอกแผน)\n' +
    'เขียนบทเรียนสั้นๆ ที่นำไปใช้ได้ ไม่เกิน 3 ข้อ ใน lessons_th\nReflect on decisions versus outcomes.\n\nข้อมูล:\n' +
    JSON.stringify(stats).slice(0, 6000), LESSONS_SCHEMA, toLessons);
}

export function evidencePack(f, regime, votes, events, userRules) {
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

export function aiAllowed(ai, now, cfg) {
  if (ai.offlineUntil && ai.offlineUntil > now) return false;
  const calls = ai.day === dayStart(now, cfg) ? ai.calls : 0;
  return calls < cfg.ai.maxCallsPerDay;
}

export function aiAfter(ai, now, result, cfg) {
  const next = counted(ai, now, cfg);
  if (result.ok) { next.offlineUntil = null; next.lastError = null; return next; }
  next.offlineUntil = now + cfg.ai.offlineMin * MIN;
  next.lastError = String(result.error || 'AI ผิดพลาด');
  return next;
}

export function callAi(io, key, aiState, now, cfg, p, images) {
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
