// งานกลางคืน (หลัง 05:00 น. เวลาไทย), คลังประวัติราคา (ต่อเดือน) และการดึงประวัติย้อนหลังตอนติดตั้ง
import { runNightly } from '../engine/nightly.js';
import { reflectDay } from '../engine/reflect.js';
import { dayStart } from '../engine/market.js';
import { normalize } from '../engine/candles.js';
import { SETUPS } from '../engine/setups.js';
import { backfillPages, mergeBars } from './prices.js';
import { aiAllowed, callAi, reflectPrompt } from './ai.js';
import { loadState, saveState, cfgFrom, outcomeRow, memoryRow, lessonRow, weightsRow, metricsRow, traceRow } from './store.js';

const MIN = 60000, DAY = 86400000;
const FINAL = { tp: true, sl: true, expired: true };
const TD_DAILY_CAP = 780;

function pad(n) { return (n < 10 ? '0' : '') + n; }

export function monthKey(t) {
  const d = new Date(t);
  return 'h:' + d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1);
}

function pack(bars) { return bars.map(function (b) { return [b.t, b.o, b.h, b.l, b.c]; }); }
function unpack(rows) { return (rows || []).map(function (r) { return { t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] }; }); }

export function appendHistory(io, bars) {
  const groups = {};
  for (const b of normalize(bars)) (groups[monthKey(b.t)] = groups[monthKey(b.t)] || []).push(b);
  for (const k of Object.keys(groups)) io.kv.set(k, pack(normalize(unpack(io.kv.get(k)).concat(groups[k]))));
}

export function readHistory(io, from, to) {
  let out = [];
  const d = new Date(from);
  let y = d.getUTCFullYear(), m = d.getUTCMonth();
  for (let guard = 0; guard < 240; guard++) {
    const start = Date.UTC(y, m, 1);
    if (start > to) break;
    out = out.concat(unpack(io.kv.get('h:' + y + '-' + pad(m + 1))));
    m++; if (m === 12) { m = 0; y++; }
  }
  return normalize(out).filter(function (b) { return b.t >= from && b.t <= to; });
}

export function runBackfill(io, now, pages) {
  const key = io.props.get('TWELVEDATA_KEY');
  if (!key) return { added: 0, calls: 0, error: 'ยังไม่ได้ตั้ง TWELVEDATA_KEY ใน Script Properties' };
  const s0 = loadState(io);
  const utcDay = Math.floor(now / DAY);
  const used = s0.td.day === utcDay ? s0.td.calls : 0;
  const n = Math.max(0, Math.min(pages === undefined ? 11 : pages, TD_DAILY_CAP - used));
  // Network first, outside the lock (the pages wait 8 s apart); then one short locked write.
  const got = backfillPages(io, key, n, 8000);
  return io.lock(function () {
    const s = loadState(io);
    if (s.td.day !== utcDay) s.td = { day: utcDay, calls: 0, lastError: s.td.lastError };
    s.td.calls += got.calls;
    if (got.error) s.td.lastError = got.error;
    appendHistory(io, mergeBars([], got.bars, now, Infinity));
    s.m5 = mergeBars(s.m5, got.bars, now, 3600);
    saveState(io, s);
    return { added: mergeBars([], got.bars, now, Infinity).length, calls: got.calls, error: got.error };
  });
}

function settled(rec) { return rec.outcome && FINAL[rec.outcome.status]; }
function endOf(rec) { return rec.outcome && rec.outcome.exitAt !== null ? rec.outcome.exitAt : rec.plan.validUntil; }

export function runNightlyJob(io, now, opts) {
  opts = opts || {};
  return io.lock(function () {
    const s = loadState(io);
    const settings = io.kv.get('settings') || {};
    const trades = io.kv.get('trades') || [];
    const cfg = cfgFrom(settings, s.tuned);
    const day = dayStart(now, cfg);
    if (s.lastNightlyDay === day) return { ran: false, tuned: {}, lessons: [] };
    appendHistory(io, s.m5);

    const ai = {};
    const gKey = io.props.get('GEMINI_KEY');
    if (gKey && aiAllowed(s.ai, now, cfg)) {
      const stats = reflectDay({ trades: trades, paper: s.paper, from: day - DAY, to: day });
      stats.lessons = undefined;
      const r = callAi(io, gKey, s.ai, now, cfg, reflectPrompt(stats));
      s.ai = r.ai;
      if (r.value) ai.reflection = { lessons: r.value };
    }

    const elapsed = (opts.clock ? opts.clock() : now) - (opts.startedAt === undefined ? now : opts.startedAt);
    const hist = readHistory(io, now - 35 * DAY, now);
    const setup = SETUPS[Math.floor(day / DAY) % SETUPS.length];
    const grids = {};
    if (elapsed < 120000 && hist.length > cfg.warmupBars5m + 1000) {
      const cur = cfg.setupParams[setup].slAtr;
      grids[setup] = [{ slAtr: Math.round(cur * 0.8 * 100) / 100 }, { slAtr: Math.round(cur * 1.25 * 100) / 100 }];
    }
    const before = {};
    for (const p of s.paper) before[p.plan.id] = settled(p);
    const memIds = {};
    for (const m of s.memory) memIds[m.id] = true;

    const res = runNightly({ m5: grids[setup] ? hist : s.m5, now: now, trades: trades, paper: s.paper, memory: s.memory,
      weights: s.weights, cfg: cfg, ai: ai, tuneGrids: grids });

    const tuned = res.tuned || {};
    for (const k of Object.keys(tuned)) if (tuned[k].accepted) s.tuned[k] = tuned[k].chosen;
    const fresh = res.paper.filter(function (p) { return settled(p) && !before[p.plan.id]; });
    s.paper = res.paper.filter(function (p) { return endOf(p) >= now - 14 * DAY; });
    s.weights = res.weights; s.health = res.setupHealth; s.memory = res.memory;
    s.reflectQueue = [];

    if (fresh.length) io.log.append('outcomes', fresh.map(outcomeRow));
    const newMem = res.memory.filter(function (m) { return !memIds[m.id]; });
    if (newMem.length) io.log.append('memory', newMem.map(memoryRow));
    io.log.append('lessons', [lessonRow(now, res.reflection.lessons, res.reflection.source)]);
    io.log.append('weights', [weightsRow(now, res.weights)]);
    io.log.append('metrics', [metricsRow(now, res.metrics, res.setupHealth)]);
    const parts = [];
    for (const e of res.trace.entries) {
      s.parts[e.part] = { at: e.at, summary: String(e.summary).slice(0, 200) };
      if (parts.indexOf(e.part) < 0) parts.push(e.part);
    }
    io.log.append('trace', [traceRow(now, 'กลางคืน', parts, grids[setup] ? 'จูน ' + setup : 'ไม่ได้จูน')]);
    s.lastNightlyDay = day;
    saveState(io, s);
    return { ran: true, tuned: tuned, lessons: res.reflection.lessons, source: res.reflection.source };
  });
}
