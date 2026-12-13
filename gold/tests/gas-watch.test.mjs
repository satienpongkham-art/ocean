import test from 'node:test'; import assert from 'node:assert/strict';
import { runWatch, autoTrack } from '../gas/watch.js';
import { loadState } from '../gas/store.js';
import { synthetic } from '../engine/synthetic.js';
import { DEFAULTS } from '../engine/config.js';
import { fakeIo } from './helpers/fake-io.mjs';

const U = (s) => Date.parse(s + 'Z');
const MIN = 60000;
const SERIES = synthetic({ seed: 11, start: U('2026-09-07T00:00:00'), segments: [{ kind: 'up', days: 40 }] });
const T0 = U('2026-10-07T10:00:00') + 30000; // Wednesday, London session, 30 s after a bar closed
const KEYS = { TWELVEDATA_KEY: 'TDKEY', GEMINI_KEY: 'GKEY', TELEGRAM_TOKEN: '1:TG', TELEGRAM_CHAT_ID: '42' };

const p2 = (n) => (n < 10 ? '0' : '') + n;
const fmt = (t) => { const d = new Date(t); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) + ' ' +
  p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ':00'; };
function tdPage(now, n) {
  const page = SERIES.filter((b) => b.t <= now).slice(-n).reverse();
  return JSON.stringify({ meta: { symbol: 'XAU/USD' }, status: 'ok', values: page.map((b) => ({ datetime: fmt(b.t),
    open: b.o.toFixed(5), high: b.h.toFixed(5), low: b.l.toFixed(5), close: b.c.toFixed(5) })) });
}
const gem = (obj) => ({ code: 200, text: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }) });

// A world the watcher talks to. `clock.now` moves with the test; `mode` switches failures on.
function world(o) {
  o = o || {};
  const clock = { now: T0 };
  const mode = Object.assign({ td: 'ok', gemini: 'ok' }, o.mode || {});
  const answers = Object.assign({
    vote: { score: 0.4, confidence: 0.7, reason_th: 'ข่าวหนุนทอง' },
    points: { points_th: ['เทรนด์ขึ้น'] },
    verdict: { verdict: 'long', viewReply_th: 'หลักฐานยังเป็นขาขึ้น' },
    lessons: { lessons_th: ['อย่าวาง SL ชิดเกินไป'] },
  }, o.answers || {});
  const io = fakeIo({ props: Object.assign({}, KEYS, o.props || {}), responses(url, req) {
    if (url.includes('api.twelvedata.com')) {
      if (mode.td === 'down') return { code: 500, text: '' };
      return { code: 200, text: tdPage(clock.now, Number(/outputsize=(\d+)/.exec(url)[1])) };
    }
    if (url.includes('nfs.faireconomy.media')) return { code: 200, text: JSON.stringify(o.calendar || []) };
    if (url.includes('news.google.com')) return { code: 200, text: '<rss><item><title>Gold steady</title></item></rss>' };
    if (url.includes('generativelanguage')) {
      if (mode.gemini === '429') return { code: 429, text: '{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}' };
      if (mode.gemini === 'down') return { code: 500, text: '' };
      const props = JSON.parse(req.payload).generationConfig.responseSchema.properties;
      if (props.score) return gem(answers.vote);
      if (props.points_th) return gem(answers.points);
      if (props.verdict) return gem(answers.verdict);
      if (props.lessons_th) return gem(answers.lessons);
    }
    if (url.includes('api.telegram.org')) return { code: 200, text: '{"ok":true}' };
    return { code: 404, text: '' };
  } });
  return { io, clock, mode };
}
const tick = (w, opts) => runWatch(w.io, w.clock.now, opts);
const callsTo = (w, host, from) => w.io.t.calls.slice(from || 0).filter((c) => c.url.includes(host));

test('first tick fetches 5000 bars, builds an AI frame and runs the fast layer', () => {
  const w = world();
  const r = tick(w);
  assert.equal(r.ran, true);
  const td = callsTo(w, 'twelvedata');
  assert.equal(td.length, 1); assert.match(td[0].url, /outputsize=5000/);
  assert.equal(td[0].opts.headers.Authorization, 'apikey TDKEY');
  const s = loadState(w.io);
  assert.ok(s.m5.length >= DEFAULTS.warmupBars5m, 'warm after one call: ' + s.m5.length);
  assert.ok(s.frame, 'frame built'); assert.equal(s.frame.source, 'ai');
  assert.equal(s.frame.votes.news.reason, 'ข่าวหนุนทอง');
  assert.equal(callsTo(w, 'generativelanguage').length, 5, 'news, chart, long, short, facilitator');
  for (const p of ['a4', 'in.ohlcv', 'in.quant', 'c5', 'in.text', 'in.chart', 'b3', 'a3', 'b2', 'out.factors', 'out.risk']) {
    assert.ok(s.parts[p] && s.parts[p].at > 0, p);
  }
  assert.equal(s.lastSlowAt, T0); assert.ok(s.lastFastAt > 0);
  assert.equal(w.io.t.tabs.frames.length, 1);
  assert.equal(w.io.t.tabs.trace.length, 1);
  assert.equal(s.status.lastRunAt, T0); assert.equal(s.status.error, null);
});

test('next tick fetches 24 bars without re-running the slow layer; no new bar → ran:false', () => {
  const w = world();
  tick(w);
  const n0 = w.io.t.calls.length;
  w.clock.now = T0 + 5 * MIN;
  const r = tick(w);
  assert.equal(r.ran, true);
  const td = callsTo(w, 'twelvedata', n0);
  assert.equal(td.length, 1); assert.match(td[0].url, /outputsize=24/);
  assert.equal(callsTo(w, 'generativelanguage', n0).length, 0);
  assert.equal(loadState(w.io).lastSlowAt, T0);
  w.clock.now = T0 + 6 * MIN;
  const r2 = tick(w);
  assert.equal(r2.ran, false);
  assert.equal(loadState(w.io).status.lastRunAt, T0 + 6 * MIN);
});

test('Gemini 429 → rules frame, AI offline, and only one Gemini call that tick', () => {
  const w = world({ mode: { gemini: '429' } });
  tick(w);
  const s = loadState(w.io);
  assert.equal(s.frame.source, 'rules');
  assert.equal(s.ai.offlineUntil, T0 + 15 * MIN);
  assert.equal(callsTo(w, 'generativelanguage').length, 1);
});

test('price fields from Gemini never reach the engine and the plan matches the rule-only run', () => {
  const ai = world({ answers: { vote: { score: 0.0, confidence: 0.0, reason_th: 'x', entry: 1, sl: 2, tp: 3 },
    verdict: { verdict: 'long', entry: 1 } } });
  const rules = world({ mode: { gemini: 'down' } });
  const prices = (p) => p && [p.grade, p.setup, p.side, p.entry, p.sl, p.tp1, p.tp2].join(' ');
  const seq = { ai: [], rules: [] };
  for (let k = 0; k < 5; k++) {
    for (const [name, w] of [['ai', ai], ['rules', rules]]) {
      w.clock.now = T0 + k * 5 * MIN;
      tick(w);
      seq[name].push(prices(loadState(w.io).plan) || '-');
    }
  }
  const s = loadState(ai.io), r = loadState(rules.io);
  assert.equal(s.frame.source, 'ai'); assert.equal(r.frame.source, 'rules');
  assert.deepEqual(Object.keys(s.frame.votes.news).sort(), ['agent', 'confidence', 'reason', 'score', 'source']);
  assert.doesNotMatch(JSON.stringify(s.frame), /"(entry|sl|tp)":[123]\b/);
  assert.ok(seq.ai.some((x) => x !== '-'), 'a plan was produced: ' + seq.ai.join(' | '));
  assert.deepEqual(seq.ai, seq.rules);
});

test('price feed down: no new plan, price age grows, one stale alert after 20 minutes', () => {
  const w = world();
  tick(w);
  const planAt = loadState(w.io).lastFastAt;
  w.mode.td = 'down';
  const sent = () => callsTo(w, 'api.telegram.org').map((c) => JSON.parse(c.opts.payload).text).filter((t) => t.includes('ราคาเก่า'));
  for (let k = 1; k <= 6; k++) {
    w.clock.now = T0 + k * 5 * MIN;
    const r = tick(w);
    assert.equal(r.ran, false);
    const s = loadState(w.io);
    assert.equal(s.lastFastAt, planAt);
    assert.ok(s.td.lastError);
    assert.equal(s.status.priceAgeMin, k * 5);
  }
  assert.equal(sent().length, 1);
});

test('missing Twelve Data key → ran:false, Thai error naming the key, no http', () => {
  const w = world({ props: { TWELVEDATA_KEY: null } });
  delete w.io.t.props.TWELVEDATA_KEY;
  const r = tick(w);
  assert.equal(r.ran, false);
  assert.equal(w.io.t.calls.length, 0);
  const s = loadState(w.io);
  assert.match(s.status.error, /TWELVEDATA_KEY/);
  assert.equal(s.status.lastRunAt, T0);
});

test('autoTrack closes a logged buy at SL and leaves user exits alone', () => {
  const i = SERIES.findIndex((b) => b.t >= T0 - 60 * MIN);
  const b = SERIES[i];
  const trades = [
    { id: 't1', at: b.t, side: 'buy', lots: 0.1, entry: b.o, sl: b.l + 0.01, tp: b.o + 100, exitAt: null, exitPrice: null, pnl: null, planId: null, kind: 'off-plan' },
    { id: 't2', at: b.t, side: 'buy', lots: 0.1, entry: b.o, sl: b.l + 0.01, tp: b.o + 100, exitAt: null, exitPrice: 3000, pnl: null, planId: null, kind: 'off-plan' },
    { id: 'u1', at: b.t, side: null, lots: 0, entry: null, sl: null, tp: null, exitAt: b.t, exitPrice: null, pnl: -5, planId: null, kind: 'unlogged' },
  ];
  const r = autoTrack(trades, SERIES.slice(i - 10, i + 30), DEFAULTS);
  assert.deepEqual(r.changed, ['t1']);
  const t1 = r.trades[0];
  assert.equal(t1.auto, true);
  assert.equal(t1.exitAt, b.t + 5 * MIN);
  assert.ok(Math.abs(t1.exitPrice - (b.l + 0.01 - DEFAULTS.slippage)) < 1e-9);
  assert.ok(t1.pnl < 0);
  assert.equal(Math.round(t1.pnl * 100) / 100, t1.pnl);
  assert.deepEqual(r.trades[1], trades[1]); assert.deepEqual(r.trades[2], trades[2]);
});

function withTrade(w) {
  const i = SERIES.findIndex((b) => b.t >= T0 - 60 * MIN);
  const b = SERIES[i];
  w.io.kv.set('trades', [{ id: 't1', at: b.t, side: 'buy', lots: 0.01, entry: b.o, sl: b.l + 0.01, tp: b.o + 100, exitAt: null,
    exitPrice: null, pnl: null, planId: null, kind: 'off-plan' }]);
}
const reflectCalls = (w) => callsTo(w, 'generativelanguage').filter((c) => c.opts.payload.includes('lessons_th'));

test('a trade closed by auto-tracking is reflected on the same tick', () => {
  const w = world();
  withTrade(w);
  tick(w);
  const s = loadState(w.io);
  assert.equal(reflectCalls(w).length, 1);
  const lesson = s.memory.find((m) => m.kind === 'lesson');
  assert.ok(lesson); assert.equal(lesson.source, 'ai'); assert.match(lesson.text, /SL/);
  assert.deepEqual(s.reflectQueue, []);
  assert.equal(w.io.kv.get('trades')[0].auto, true);
  assert.ok(w.io.t.upserts.trades.t1);
  assert.equal(w.io.t.tabs.lessons.length, 1);
  assert.ok(s.parts.c2);
});

test('with Gemini down the closed trade waits in the reflect queue', () => {
  const w = world({ mode: { gemini: 'down' } });
  withTrade(w);
  tick(w);
  const s = loadState(w.io);
  assert.deepEqual(s.reflectQueue, ['t1']);
  assert.equal(callsTo(w, 'generativelanguage').length, 1);
});

test("the user's view reaches the facilitator and the reply is stored", () => {
  const w = world();
  w.io.kv.set('state', { v: 1, view: { text: 'วันนี้ทองน่าจะลง', at: T0 - 30 * MIN, reply: null } });
  tick(w);
  const fac = callsTo(w, 'generativelanguage').filter((c) => c.opts.payload.includes('viewReply_th'));
  assert.equal(fac.length, 1);
  assert.match(fac[0].opts.payload, /วันนี้ทองน่าจะลง/);
  assert.equal(loadState(w.io).view.reply, 'หลักฐานยังเป็นขาขึ้น');
});

test('every state write happens inside the lock, once deep', () => {
  const w = world();
  for (let k = 0; k < 3; k++) { w.clock.now = T0 + k * 5 * MIN; tick(w); }
  assert.ok(w.io.t.kvWrites.length > 0);
  assert.ok(w.io.t.kvWrites.every((x) => x.depth === 1), JSON.stringify(w.io.t.kvWrites));
  assert.equal(w.io.t.maxDepth, 1);
});

test('after a 3-hour price outage the next tick fetches enough bars to close the gap', () => {
  const w = world();
  tick(w);
  w.mode.td = 'down';
  for (let k = 1; k <= 36; k++) { w.clock.now = T0 + k * 5 * MIN; tick(w); }
  w.mode.td = 'ok';
  const n0 = w.io.t.calls.length;
  w.clock.now = T0 + 37 * 5 * MIN;
  tick(w);
  const td = callsTo(w, 'twelvedata', n0);
  assert.ok(Number(/outputsize=(\d+)/.exec(td[0].url)[1]) >= 38, td[0].url);
  const recent = loadState(w.io).m5.filter((b) => b.t >= T0 - 10 * MIN);
  assert.ok(recent.length >= 38, 'bars since the outage began: ' + recent.length);
  for (let i = 1; i < recent.length; i++) assert.equal(recent[i].t - recent[i - 1].t, 5 * MIN, 'gap before ' + new Date(recent[i].t).toISOString());
});
