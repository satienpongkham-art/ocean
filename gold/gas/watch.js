// รอบ 5 นาทีของตัวเฝ้า: ราคา → ข่าว → ชั้นช้า (AI ทุกชั่วโมง) → ชั้นเร็ว → ทบทวนไม้ที่ปิด → Telegram → บันทึก
import { runSlowCycle, runFastCycle } from '../engine/cycle.js';
import { slowDue } from '../engine/planner.js';
import { isMarketOpen, sessionOf, dayStart } from '../engine/market.js';
import { trackOutcome, pnlOf } from '../engine/outcome.js';
import { remember } from '../engine/memory.js';
import { brakeState } from '../engine/brake.js';
import { buildBars } from '../engine/candles.js';
import { fetchLatest, mergeBars } from './prices.js';
import { FF_URL, RSS_URL, parseCalendar, parseRssTitles, upcoming } from './news.js';
import { aiAllowed, callAi, newsPrompt, chartPrompt, sidePrompt, facilitatorPrompt, reflectPrompt, evidencePack } from './ai.js';
import { decideMessages, markSent, sendAll } from './notify.js';
import { loadState, saveState, cfgFrom, frameRow, signalRow, tradeRow, memoryRow, lessonRow, traceRow } from './store.js';

const MIN = 60000, H = 60 * MIN, DAY = 24 * H;
const KEEP_BARS = 3600;
const TD_DAILY_CAP = 780;

function num(x) { return typeof x === 'number' && isFinite(x); }
function last(a) { return a.length ? a[a.length - 1] : null; }
function round2(x) { return Math.round(x * 100) / 100; }

export function autoTrack(trades, m5, cfg) {
  const changed = [];
  const out = (trades || []).map(function (t) {
    if (t.kind === 'unlogged' || num(t.pnl) || num(t.exitPrice)) return t;
    if (!num(t.entry) || !num(t.sl) || !num(t.tp) || (t.side !== 'buy' && t.side !== 'sell')) return t;
    const plan = { side: t.side, entryType: 'market', entry: t.entry, sl: t.sl, tp1: t.tp, tp2: t.tp,
      createdAt: Math.floor(t.at / (5 * MIN)) * 5 * MIN, validUntil: Infinity };
    const oc = trackOutcome(plan, m5, cfg);
    if (oc.status !== 'tp' && oc.status !== 'sl') return t;
    changed.push(t.id);
    const pnl = round2(pnlOf({ side: t.side, lots: t.lots, fillPrice: t.entry, exitPrice: oc.exitPrice }, cfg));
    return Object.assign({}, t, { exitAt: oc.exitAt, exitPrice: oc.exitPrice, pnl: pnl, auto: true });
  });
  return { trades: out, changed: changed };
}

function refreshCalendar(io, s, now) {
  const cal = s.calendar;
  if (cal.fetchedAt && now - cal.fetchedAt < H) return;
  if (cal.triedAt && now - cal.triedAt < 15 * MIN) return;
  cal.triedAt = now;
  const res = io.http.fetch(FF_URL, { method: 'get' });
  if (res.code !== 200 || String(res.text).trim().charAt(0) !== '[') return;
  cal.events = parseCalendar(res.text).filter(function (e) { return e.t >= now - DAY && e.t <= now + 8 * DAY; });
  cal.fetchedAt = now;
}

function headlines(io) {
  const res = io.http.fetch(RSS_URL, { method: 'get' });
  return res.code === 200 ? parseRssTitles(res.text, 8) : [];
}

function slowLayer(io, s, base, settings, now, cfg, entries) {
  const rules = runSlowCycle(base);
  if (rules.status !== 'ok') { for (const e of rules.trace.entries) entries.push(e); return; }
  const ai = {};
  const gKey = io.props.get('GEMINI_KEY');
  if (gKey && aiAllowed(s.ai, now, cfg)) {
    const ask = function (p, images) { const r = callAi(io, gKey, s.ai, now, cfg, p, images); s.ai = r.ai; return r.value; };
    const events = upcoming(s.calendar.events, now, 24);
    const news = ask(newsPrompt(events, headlines(io), now));
    if (news) ai.news = news;
    if (aiAllowed(s.ai, now, cfg)) {
      const bars = buildBars(base.m5, now);
      const png = io.chartPng({ h1: bars.h1.slice(-120), h4: bars.h4.slice(-60) });
      const images = png ? (Array.isArray(png) ? png : [png]) : null;
      if (images) { const chart = ask(chartPrompt(rules.factors.levels), images); if (chart) ai.chart = chart; }
    }
    if (aiAllowed(s.ai, now, cfg)) {
      const votes = rules.votes.map(function (v) { return v.agent === 'news' && ai.news ? ai.news : v.agent === 'chart' && ai.chart ? ai.chart : v; });
      const pack = evidencePack(rules.factors, rules.regime, votes, events, settings.userRules || '');
      const longs = ask(sidePrompt('long', pack));
      const shorts = longs ? ask(sidePrompt('short', pack)) : null;
      if (longs && shorts) {
        const view = s.view && dayStart(s.view.at, cfg) === dayStart(now, cfg) ? s.view : null;
        const debate = ask(facilitatorPrompt(pack, longs, shorts, view ? view.text : null));
        if (debate) {
          ai.debate = debate;
          if (view && debate.viewReply) s.view = { text: view.text, at: view.at, reply: debate.viewReply };
        }
      }
    }
  }
  const slow = Object.keys(ai).length ? runSlowCycle(Object.assign({}, base, { ai: ai })) : rules;
  for (const e of slow.trace.entries) entries.push(e);
  s.frame = slow.frame;
  s.lastSlowAt = now;
  io.log.append('frames', [frameRow(slow.frame)]);
}

function fastLayer(io, s, base, now, cfg, entries) {
  const fast = runFastCycle(Object.assign({}, base, { frame: s.frame }));
  for (const e of fast.trace.entries) entries.push(e);
  s.plan = fast.plan; s.gate = fast.gate; s.votes = fast.votes;
  if (fast.factors) s.factors = fast.factors;
  const p = fast.plan;
  if (!p) return;
  const key = p.setup + '|' + p.side + '|' + p.grade;
  if (s.sigUntil[key] > now) return;
  s.sigUntil[key] = p.validUntil;
  io.log.append('signals', [signalRow(p)]);
  if (p.grade !== 'C') {
    s.paper.push({ plan: p, outcome: null, votes: fast.votes, gate: fast.gate,
      situation: { regime: s.frame ? s.frame.regime : 'unknown', session: fast.factors.session, setup: p.setup, side: p.side } });
  }
  for (const m of fast.memoryEntries) { s.memory = remember(s.memory, m, cfg); io.log.append('memory', [memoryRow(m)]); }
}

function reflectClosed(io, s, trades, now, cfg, entries) {
  const gKey = io.props.get('GEMINI_KEY');
  let n = 0;
  while (s.reflectQueue.length && n < 2 && gKey && aiAllowed(s.ai, now, cfg)) {
    const id = s.reflectQueue[0];
    const t = trades.filter(function (x) { return x.id === id; })[0];
    if (!t) { s.reflectQueue.shift(); continue; }
    const rec = t.planId ? s.paper.filter(function (x) { return x.plan.id === t.planId; })[0] : null;
    const r = callAi(io, gKey, s.ai, now, cfg, reflectPrompt({ trade: t, plan: rec ? rec.plan : null, gate: rec ? rec.gate : null,
      votes: rec ? rec.votes : [] }));
    s.ai = r.ai; n++;
    if (!r.value) break;
    s.reflectQueue.shift();
    const entry = { id: 'lesson-' + id, at: now, kind: 'lesson', source: 'ai', text: r.value.join(' · '), r: null,
      situation: rec && rec.situation ? rec.situation : { regime: s.frame ? s.frame.regime : 'unknown', session: sessionOf(t.at), setup: null, side: t.side } };
    s.memory = remember(s.memory, entry, cfg);
    io.log.append('lessons', [lessonRow(now, r.value, 'ai')]);
    io.log.append('memory', [memoryRow(entry)]);
    entries.push({ part: 'c2', at: now, summary: 'บทเรียนหลังไม้ ' + id + ': ' + r.value.join(' · ') });
  }
}

function notifyStep(io, s, trades, now, cfg, open) {
  const brake = brakeState(trades, now, cfg.equity, cfg);
  const fresh = s.status.priceAgeMin !== null && s.status.priceAgeMin <= 10;
  const d = decideMessages(s.notify, { plan: fresh ? s.plan : null, frame: s.frame, brake: brake, now: now, cfg: cfg,
    priceAgeMin: s.status.priceAgeMin, marketOpen: open });
  let ns = d.next;
  if (d.messages.length) {
    const tok = io.props.get('TELEGRAM_TOKEN'), chat = io.props.get('TELEGRAM_CHAT_ID');
    if (!tok || !chat) ns.lastError = 'ยังไม่ได้ตั้ง TELEGRAM_TOKEN หรือ TELEGRAM_CHAT_ID';
    else {
      const r = sendAll(io, tok, chat, d.messages);
      ns = markSent(ns, r.sentKeys, now);
      ns.lastError = r.error;
    }
  }
  s.notify = ns;
  return d.messages;
}

export function runWatch(io, now, opts) {
  opts = opts || {};
  return io.lock(function () {
    const s = loadState(io);
    const settings = io.kv.get('settings') || {};
    let trades = io.kv.get('trades') || [];
    const cfg = cfgFrom(settings, s.tuned);
    s.status.lastRunAt = now;
    const tdKey = io.props.get('TWELVEDATA_KEY');
    if (!tdKey) {
      s.status.error = 'ยังไม่ได้ตั้ง TWELVEDATA_KEY ใน Script Properties';
      saveState(io, s);
      return { ran: false, state: s, messages: [] };
    }
    s.status.error = null;
    const open = isMarketOpen(now);
    const lb0 = last(s.m5);
    s.status.closed = !open;
    if (!open && (!lb0 || now - (lb0.t + 5 * MIN) > 15 * MIN)) { saveState(io, s); return { ran: false, state: s, messages: [] }; }

    // Prices (5m only; 15m/1H/4H are built from them)
    const utcDay = Math.floor(now / DAY);
    if (s.td.day !== utcDay) s.td = { day: utcDay, calls: 0, lastError: s.td.lastError };
    if (s.td.calls < TD_DAILY_CAP) {
      // Enough bars to cover the time since the last stored bar (one call costs the same whatever the size).
      const gap = lb0 ? Math.ceil((now - lb0.t) / (5 * MIN)) + 2 : 5000;
      const r = fetchLatest(io, tdKey, s.m5.length < cfg.warmupBars5m ? 5000 : Math.min(5000, Math.max(24, gap)));
      s.td.calls++;
      if (r.ok) { s.m5 = mergeBars(s.m5, r.bars, now, KEEP_BARS); s.td.lastError = null; } else s.td.lastError = r.error;
    } else s.td.lastError = 'ใช้โควตา Twelve Data วันนี้ครบแล้ว';
    const lb = last(s.m5);
    s.lastBarAt = lb ? lb.t : null;
    s.status.priceAgeMin = lb ? Math.max(0, Math.floor((now - (lb.t + 5 * MIN)) / MIN)) : null;

    const entries = [];
    let ran = false, tradesChanged = [];
    const newBar = lb && (s.lastFastAt === null || lb.t > s.lastFastAt);
    if (newBar || (opts.forceSlow && lb)) {
      ran = true;
      refreshCalendar(io, s, now);
      const tracked = autoTrack(trades, s.m5, cfg);
      if (tracked.changed.length) {
        trades = tracked.trades; tradesChanged = tracked.changed;
        s.reflectQueue = s.reflectQueue.concat(tracked.changed);
      }
      const base = { m5: s.m5, now: now, trades: trades, equity: cfg.equity, cfg: cfg, memory: s.memory, weights: s.weights,
        setupHealth: s.health, calendar: s.calendar.events };
      if (opts.forceSlow || slowDue(s.lastSlowAt, now, s.calendar.events, cfg)) slowLayer(io, s, base, settings, now, cfg, entries);
      fastLayer(io, s, Object.assign({}, base, { memory: s.memory }), now, cfg, entries);
      s.lastFastAt = lb.t;
      reflectClosed(io, s, trades, now, cfg, entries);
      for (const k of Object.keys(s.sigUntil)) if (s.sigUntil[k] < now - DAY) delete s.sigUntil[k];
    }
    const messages = notifyStep(io, s, trades, now, cfg, open);

    const parts = [];
    for (const e of entries) {
      s.parts[e.part] = { at: e.at, summary: String(e.summary).slice(0, 200) };
      if (parts.indexOf(e.part) < 0) parts.push(e.part);
    }
    if (ran) io.log.append('trace', [traceRow(now, entries.some(function (e) { return e.part === 'b3'; }) ? 'ช้า+เร็ว' : 'เร็ว', parts,
      s.plan ? 'เกรด ' + s.plan.grade + ' ' + s.plan.setup + ' ' + s.plan.side : 'ไม่มีแผน')]);
    saveState(io, s);
    if (tradesChanged.length) {
      io.kv.set('trades', trades);
      for (const t of trades) if (tradesChanged.indexOf(t.id) >= 0) io.log.upsert('trades', t.id, tradeRow(t));
    }
    return { ran: ran, state: s, messages: messages };
  });
}
