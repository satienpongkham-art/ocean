// API ของแอปมือถือ (doGet/doPost ผ่าน entry.gs) — ทุกคำตอบเป็น {ok:true,…} หรือ {ok:false, error:<ไทย>}
import { brakeState } from '../engine/brake.js';
import { checkManual } from '../engine/gate.js';
import { applyFeedback, explainGate } from '../engine/human.js';
import { reconcileDay } from '../engine/reconcile.js';
import { pnlOf } from '../engine/outcome.js';
import { dayStart } from '../engine/market.js';
import { loadState, saveState, cfgFrom, applySettings, configRows, tradeRow, memoryRow } from './store.js';
import { runWatch } from './watch.js';
import { readHistory } from './job.js';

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

export function handleGet(p, io, now) {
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

export function handlePost(b, io, now) {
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
