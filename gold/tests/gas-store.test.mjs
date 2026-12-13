import test from 'node:test'; import assert from 'node:assert/strict';
import { CHUNK, toCells, fromCells, TABS, configRows, frameRow, signalRow, tradeRow, outcomeRow, memoryRow, lessonRow,
  weightsRow, metricsRow, traceRow, newState, loadState, saveState, SETTINGS_KEYS, applySettings, cfgFrom } from '../gas/store.js';
import { DEFAULTS } from '../engine/config.js';
import { fakeIo } from './helpers/fake-io.mjs';

const U = (s) => Date.parse(s + 'Z');
const NOW = U('2026-12-15T06:00:00');

test('toCells splits big JSON and fromCells restores it', () => {
  const big = { m5: Array.from({ length: 2500 }, (_, i) => ({ t: i * 3e5, o: 3700.12345, h: 3701.5, l: 3699.25, c: 3700.75 })) };
  const cells = toCells(big);
  assert.ok(JSON.stringify(big).length > 150000);
  assert.ok(cells.length >= 4);
  assert.ok(cells.every((c) => typeof c === 'string' && c.length <= CHUNK));
  assert.equal(CHUNK, 40000);
  assert.deepEqual(fromCells(cells), big);
  assert.equal(fromCells(['{"a":']), null);
  assert.equal(fromCells([]), null);
  assert.equal(fromCells(['', '']), null);
});

test('newState has every field and loadState fills what a stored state lacks', () => {
  const s = newState();
  for (const k of ['v', 'm5', 'lastBarAt', 'lastFastAt', 'lastSlowAt', 'lastNightlyDay', 'frame', 'plan', 'gate', 'votes', 'factors',
    'paper', 'memory', 'weights', 'health', 'tuned', 'calendar', 'ai', 'td', 'notify', 'view', 'reflectQueue', 'sigUntil', 'parts', 'status']) {
    assert.ok(k in s, k);
  }
  const io = fakeIo();
  io.kv.set('state', { v: 1, m5: [{ t: 1, o: 1, h: 1, l: 1, c: 1 }], ai: { calls: 7 } });
  const l = loadState(io);
  assert.equal(l.m5.length, 1);
  assert.equal(l.ai.calls, 7); assert.equal(l.ai.offlineUntil, null);
  assert.deepEqual(l.calendar, { events: [], fetchedAt: null });
  assert.deepEqual(l.status, { error: null, priceAgeMin: null, closed: false, lastRunAt: null });
  assert.deepEqual(loadState(fakeIo()), newState());
  saveState(io, { ...l, lastSlowAt: NOW });
  assert.equal(loadState(io).lastSlowAt, NOW);
});

test('applySettings accepts whitelisted values and rejects the rest', () => {
  const a = applySettings({ riskPct: 0.5 }, { brake: { maxTradesPerDay: 2 }, userRules: 'ไม่เทรดตอนข่าว' });
  assert.deepEqual(a.rejected, []);
  assert.deepEqual(a.settings, { riskPct: 0.5, brake: { maxTradesPerDay: 2 }, userRules: 'ไม่เทรดตอนข่าว' });
  for (const [patch, bad] of [[{ riskPct: 50 }, 'riskPct'], [{ secret: 'x' }, 'secret'], [{ brake: { maxTradesPerDay: 'a' } }, 'brake.maxTradesPerDay'],
    [{ slowEveryMin: 90 }, 'slowEveryMin'], [{ dayEndReminder: '25:99' }, 'dayEndReminder'], [{ userRules: 'x'.repeat(2001) }, 'userRules'],
    [{ equity: NaN }, 'equity'], [{ gate: { minRR: 1.8, slAtrMax: 9 } }, 'gate.slAtrMax']]) {
    const r = applySettings({}, patch);
    assert.ok(r.rejected.includes(bad), bad);
  }
  const ok = applySettings({}, { slowEveryMin: 120, dayEndReminder: '22:30', gate: { minRR: 1.8 }, brake: { allowAgainst4h: true } });
  assert.deepEqual(ok.rejected, []);
  assert.equal(ok.settings.slowEveryMin, 120); assert.equal(ok.settings.brake.allowAgainst4h, true);
  assert.ok(SETTINGS_KEYS.includes('brake.dailyLossLockPct'));
});

test('cfgFrom merges settings onto defaults and applies tuned setup params', () => {
  const cfg = cfgFrom({ riskPct: 0.5 }, { breakout: { lookback: 20, slAtr: 1.5, tp1R: 1.5, tp2R: 2.5 } });
  assert.equal(cfg.riskPct, 0.5);
  assert.equal(cfg.setupParams.breakout.slAtr, 1.5);
  assert.deepEqual(cfg.setupParams.trendPullback, DEFAULTS.setupParams.trendPullback);
  assert.equal(DEFAULTS.setupParams.breakout.slAtr, 1.2, 'defaults untouched');
});

test('every row mapper fills its tab header with no undefined', () => {
  const plan = { id: 'p1', setup: 'breakout', side: 'sell', entryType: 'stop', entry: 3700, sl: 3710, tp1: 3685, tp2: 3675, lots: 0.02,
    rr: 1.5, score: 0.7, grade: 'A', createdAt: NOW, validUntil: NOW + 45 * 6e4, explanation: [] };
  const frame = { allowedSide: 'sell', regime: 'bear', riskMult: 1, allowedSetups: ['breakout'], blackouts: [], votes: [],
    debate: { verdict: 'short', longCase: [], shortCase: [], source: 'ai' }, notes: ['a', 'b'], createdAt: NOW, expiresAt: NOW + 7.2e6, source: 'ai' };
  const rows = {
    frames: frameRow(frame),
    signals: signalRow(plan),
    trades: tradeRow({ id: 't1', at: NOW, side: 'buy', lots: 0.01, entry: 3700, sl: null, tp: null, exitAt: null, exitPrice: null,
      pnl: null, planId: null, kind: 'off-plan' }),
    outcomes: outcomeRow({ plan, outcome: { status: 'tp', fillAt: NOW, fillPrice: 3700, exitAt: NOW + 6e5, exitPrice: 3685, r: 1.5, tp2Reached: false } }),
    memory: memoryRow({ id: 'm1', at: NOW, kind: 'signal', situation: { regime: 'bear', session: 'london', setup: 'breakout', side: 'sell' }, text: 'x', r: null }),
    lessons: lessonRow(NOW, ['ไม่ไล่ราคา', 'รอยืนยัน'], 'ai'),
    weights: weightsRow(NOW, { trend: 1.1, news: 0.9 }),
    metrics: metricsRow(NOW, { n: 3, winRate: 0.66, expectancy: 0.3, sumR: 0.9, sharpe: 0.5, maxDrawdownR: 1, profitFactor: 1.8 }, { breakout: 'active' }),
    trace: traceRow(NOW, 'fast', ['a1', 'b5'], 'ok'),
  };
  for (const [tab, row] of Object.entries(rows)) {
    assert.equal(row.length, TABS[tab].length, tab);
    assert.ok(row.every((c) => c !== undefined && !(typeof c === 'number' && isNaN(c))), tab);
  }
  assert.equal(rows.frames[0], '2026-12-15 13:00');
  const cr = configRows({ riskPct: 0.5, brake: { maxTradesPerDay: 2 } });
  assert.deepEqual(cr, [['riskPct', 0.5], ['brake.maxTradesPerDay', 2]]);
  for (const r of cr) assert.equal(r.length, TABS.config.length);
  for (const t of Object.keys(TABS)) assert.ok(TABS[t].every((h) => typeof h === 'string' && h.length));
  assert.deepEqual(Object.keys(TABS).sort(), ['config', 'frames', 'lessons', 'memory', 'metrics', 'outcomes', 'signals', 'state', 'trace', 'trades', 'weights']);
});
