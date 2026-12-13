import test from 'node:test'; import assert from 'node:assert/strict';
import { monthKey, appendHistory, readHistory, runBackfill, runNightlyJob } from '../gas/job.js';
import { loadState, saveState, newState } from '../gas/store.js';
import { synthetic } from '../engine/synthetic.js';
import { marketHoursOnly } from '../engine/candles.js';
import { SETUPS } from '../engine/setups.js';
import { dayStart } from '../engine/market.js';
import { DEFAULTS } from '../engine/config.js';
import { fakeIo } from './helpers/fake-io.mjs';

const U = (s) => Date.parse(s + 'Z');
const MIN = 60000, DAY = 86400000;
const gem = (obj) => ({ code: 200, text: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }) });

test('monthKey names the UTC month', () => {
  assert.equal(monthKey(U('2026-12-31T23:55:00')), 'h:2026-12');
  assert.equal(monthKey(U('2027-01-01T00:00:00')), 'h:2027-01');
});

test('appendHistory merges across a month boundary without duplicates', () => {
  const io = fakeIo();
  const bar = (s, c) => ({ t: U(s), o: c, h: c + 1, l: c - 1, c: c });
  appendHistory(io, [bar('2026-11-30T21:50:00', 1), bar('2026-11-30T21:55:00', 2), bar('2026-12-01T00:00:00', 3)]);
  appendHistory(io, [bar('2026-11-30T21:55:00', 22), bar('2026-12-01T00:00:00', 3), bar('2026-12-01T00:05:00', 4)]);
  const h = readHistory(io, U('2026-11-01T00:00:00'), U('2026-12-31T00:00:00'));
  assert.deepEqual(h.map((b) => b.c), [1, 22, 3, 4]);
  assert.deepEqual(h[0], bar('2026-11-30T21:50:00', 1));
  assert.deepEqual(readHistory(io, U('2026-12-01T00:00:00'), U('2026-12-01T00:00:00')).map((b) => b.c), [3]);
  assert.ok(io.t.cells['h:2026-11'] && io.t.cells['h:2026-12']);
});

const p2 = (n) => (n < 10 ? '0' : '') + n;
const fmt = (t) => { const d = new Date(t); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) + ' ' +
  p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ':00'; };
const page = (bars) => JSON.stringify({ status: 'ok', values: bars.slice().reverse().map((b) => ({ datetime: fmt(b.t),
  open: String(b.o), high: String(b.h), low: String(b.l), close: String(b.c) })) });

test('runBackfill pages back, sleeps between calls and fills history and state', () => {
  const series = marketHoursOnly(synthetic({ seed: 3, start: U('2026-11-02T00:00:00'), segments: [{ kind: 'range', days: 6 }] }));
  const n = Math.floor(series.length / 3);
  const pages = [series.slice(2 * n), series.slice(n, 2 * n), series.slice(0, n)];
  const io = fakeIo({ props: { TWELVEDATA_KEY: 'K' }, responses: pages.map((p) => ({ code: 200, text: page(p) })) });
  const now = series[series.length - 1].t + 10 * MIN;
  const r = runBackfill(io, now, 3);
  assert.equal(r.calls, 3); assert.equal(r.error, null);
  assert.deepEqual(io.t.sleeps, [8000, 8000]);
  const h = readHistory(io, series[0].t, now);
  assert.equal(h.length, series.length);
  const s = loadState(io);
  assert.equal(s.m5.length, Math.min(3600, series.length));
  assert.equal(s.td.calls, 3);
  assert.equal(r.added, series.length);
  assert.ok(io.t.kvWrites.filter((w) => w.key === 'state').every((w) => w.depth === 1));
});

test('runBackfill without a key does nothing', () => {
  const io = fakeIo();
  const r = runBackfill(io, U('2026-12-15T00:00:00'), 3);
  assert.equal(r.calls, 0); assert.match(r.error, /TWELVEDATA_KEY/);
});

// 40 days of trend history, the last 3600 open bars in state, a resolved A paper signal and a closed trade yesterday.
const SERIES = marketHoursOnly(synthetic({ seed: 11, start: U('2026-09-07T00:00:00'), segments: [{ kind: 'up', days: 40 }] }));
const NOW = U('2026-10-15T22:10:00'); // 05:10 Bangkok, Friday 16 Oct trading day just started
function seeded(responses) {
  const io = fakeIo({ props: { TWELVEDATA_KEY: 'K', GEMINI_KEY: 'G' }, responses });
  const upto = SERIES.filter((b) => b.t + 5 * MIN <= NOW);
  appendHistory(io, upto);
  const s = newState();
  s.m5 = upto.slice(-3600);
  const t = U('2026-10-15T08:00:00');
  s.paper = [
    { plan: { id: 'pa', setup: 'trendPullback', side: 'buy', entryType: 'market', entry: 1, sl: 0, tp1: 2, tp2: 3, grade: 'A',
      createdAt: t, validUntil: t + 45 * MIN, lots: 0.01 }, outcome: { status: 'tp', fillAt: t, fillPrice: 1, exitAt: t + 30 * MIN,
      exitPrice: 2, r: 1, tp2Reached: false }, votes: [], situation: { regime: 'bull', session: 'london', setup: 'trendPullback', side: 'buy' } },
    { plan: { id: 'old', setup: 'breakout', side: 'buy', entryType: 'market', entry: 1, sl: 0, tp1: 2, tp2: 3, grade: 'B',
      createdAt: t - 20 * DAY, validUntil: t - 20 * DAY + 45 * MIN, lots: 0.01 }, outcome: { status: 'sl', fillAt: t - 20 * DAY, fillPrice: 1,
      exitAt: t - 20 * DAY + 5 * MIN, exitPrice: 0, r: -1, tp2Reached: false }, votes: [], situation: null },
  ];
  s.reflectQueue = ['t1'];
  saveState(io, s);
  io.kv.set('trades', [{ id: 't1', at: t, side: 'buy', lots: 0.01, entry: 1, sl: 0, tp: 2, exitAt: t + 60 * MIN, exitPrice: 0.5,
    pnl: -0.5, planId: null, kind: 'off-plan' }]);
  return io;
}
const STALE_START = { startedAt: NOW - 3 * MIN };

test('nightly job writes AI lessons, metrics and the day marker, once per day', () => {
  const io = seeded((url, req) => url.includes('generativelanguage') ? gem({ lessons_th: ['ไม้นอกแผนขาดทุน ควรรอการ์ด'] }) : { code: 404, text: '' });
  const r = runNightlyJob(io, NOW, STALE_START);
  assert.equal(r.ran, true);
  assert.deepEqual(r.lessons, ['ไม้นอกแผนขาดทุน ควรรอการ์ด']);
  const s = loadState(io);
  assert.equal(s.lastNightlyDay, dayStart(NOW, DEFAULTS));
  assert.deepEqual(s.reflectQueue, []);
  assert.equal(io.t.tabs.metrics.length, 1); assert.equal(io.t.tabs.weights.length, 1);
  assert.equal(io.t.tabs.lessons.length, 1); assert.equal(io.t.tabs.lessons[0][1], 'ai');
  assert.equal(io.t.tabs.trace.length, 1);
  assert.ok(s.memory.some((m) => m.kind === 'lesson' && /ไม้นอกแผน/.test(m.text)));
  assert.deepEqual(s.paper.map((p) => p.plan.id), ['pa'], 'paper resolved more than 14 days ago is pruned');
  for (const p of ['c2', 'c3', 'c4', 'c1', 'out.risk']) assert.ok(s.parts[p], p);
  const again = runNightlyJob(io, NOW + 30 * MIN, STALE_START);
  assert.equal(again.ran, false);
  assert.equal(io.t.tabs.metrics.length, 1);
});

test('nightly job falls back to rule lessons when Gemini fails, and skips tuning when late', () => {
  const io = seeded(() => ({ code: 500, text: '' }));
  const seededWrites = io.t.kvWrites.length;
  const r = runNightlyJob(io, NOW, STALE_START);
  assert.equal(r.ran, true);
  assert.equal(io.t.tabs.lessons[0][1], 'rules');
  assert.ok(r.lessons.length >= 1);
  assert.deepEqual(r.tuned, {});
  const writes = io.t.kvWrites.slice(seededWrites);
  assert.ok(writes.some((w) => w.key === 'state'));
  assert.ok(writes.every((w) => w.depth === 1));
});

test('nightly job tunes one setup per night, round-robin, on recent history', () => {
  const io = seeded(() => ({ code: 500, text: '' }));
  const r = runNightlyJob(io, NOW, { startedAt: NOW });
  const setup = SETUPS[Math.floor(dayStart(NOW, DEFAULTS) / DAY) % SETUPS.length];
  assert.deepEqual(Object.keys(r.tuned), [setup]);
  const t = r.tuned[setup];
  assert.equal(t.iterations >= 2, true);
  const s = loadState(io);
  if (t.accepted) assert.deepEqual(s.tuned[setup], t.chosen); else assert.equal(s.tuned[setup], undefined);
  assert.ok(s.parts.a2 && s.parts['in.backtest']);
});
