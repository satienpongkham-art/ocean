import test from 'node:test'; import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { DEFAULTS } from '../engine/config.js';
import { synthetic } from '../engine/synthetic.js';
import { PARTS, coverage } from '../engine/trace.js';
import { runSlowCycle, runFastCycle } from '../engine/cycle.js';
import { slowDue } from '../engine/planner.js';
import { dayStart } from '../engine/market.js';
import { runNightly } from '../engine/nightly.js';
import { parseCandlesCsv } from '../engine/csv.js';
const U = (s) => Date.parse(s + 'Z');
const MIN = 60000, DAY = 864e5;

test('acceptance: one simulated day plus the nightly pass covers all 26 parts', () => {
  const S = synthetic({ seed: 7, start: U('2026-06-01T00:00:00'), segments: [{ kind: 'up', days: 17 }, { kind: 'volatile', days: 3 }] });
  const lastDay = dayStart(S.at(-1).t, DEFAULTS), first = S.findIndex(b => b.t >= lastDay - DAY);
  const mid = S[first + 140].t;
  const calendar = [{ t: mid, title: 'US CPI', impact: 'high', currency: 'USD' }];
  const entries = [];
  let frame = null, lastSlowAt = null;
  const paper = [], memory = [];
  for (let i = first; i < first + 276 && i < S.length; i++) {
    const now = S[i].t + 5 * MIN;
    const ctx = { m5: S.slice(Math.max(0, i - 3600), i + 1), now, trades: [], equity: 1000, cfg: DEFAULTS,
      memory, weights: {}, setupHealth: {}, calendar };
    if (slowDue(lastSlowAt, now, calendar, DEFAULTS)) {
      const s = runSlowCycle(ctx); entries.push(...s.trace.entries);
      if (s.status === 'ok') { frame = s.frame; lastSlowAt = now; }
    }
    const f = runFastCycle({ ...ctx, frame }); entries.push(...f.trace.entries);
    if (f.plan && f.plan.grade !== 'C') paper.push({ plan: f.plan, outcome: null, votes: f.votes });
  }
  const end = S[Math.min(first + 276, S.length - 1)].t + 5 * MIN;
  const n = runNightly({ m5: S, now: end, trades: [], paper, memory: [], weights: {}, cfg: DEFAULTS,
    tuneGrids: { trendPullback: [{ slAtr: 1.2 }, { slAtr: 2 }] } });
  entries.push(...n.trace.entries);
  const cov = coverage(entries);
  const missing = PARTS.filter(p => !(cov[p] > 0));
  assert.deepEqual(missing, []);
});

test('parseCandlesCsv: ISO and epoch rows, duplicates, unsorted and closed-market rows', () => {
  const t0 = U('2026-06-01T00:00:00');
  const text = 'time,open,high,low,close,volume\r\n'
    + '2026-06-01T00:10:00Z,3,4,2,3.5,1\n'
    + (t0 / 1000) + ',1,2,0.5,1.5,1\n'
    + '2026-06-01 00:05:00,2,3,1,2.5,1\n'
    + (t0 + 5 * MIN) + ',2,3,1,2.6,1\n'
    + '\nnot-a-date,1,1,1,1\n'
    + '2026-06-06T12:00:00Z,9,9,9,9\n';   // Saturday: market closed, dropped
  const c = parseCandlesCsv(text);
  assert.deepEqual(c.map(b => b.t), [t0, t0 + 5 * MIN, t0 + 10 * MIN]);
  assert.equal(c[1].c, 2.6, 'later duplicate wins');
  assert.deepEqual(c[0], { t: t0, o: 1, h: 2, l: 0.5, c: 1.5 });
});

test('runNightly lowers an analyst that backed two losing paper trades and raises one that opposed them', () => {
  const T = U('2026-06-02T03:00:00');
  const mk = (id, side, at, sl, tp) => ({ id, setup: 'breakout', side, entryType: 'market', entry: 2000, sl, tp1: tp, tp2: tp,
    createdAt: at, validUntil: at + 45 * MIN, lots: 0.01, riskAmount: 5, rr: 2, score: 0.7, grade: 'A', explanation: [] });
  const vote = (agent, score) => ({ agent, score, confidence: 1, reason: '', source: 'rules' });
  const m5 = [
    { t: T, o: 2000, h: 2001, l: 1990, c: 1992 },
    { t: T + 5 * MIN, o: 2000, h: 2010, l: 1999, c: 2008 },
  ];
  const paper = [
    { plan: mk('p1', 'buy', T, 1995, 2010), outcome: null, votes: [vote('trend', 0.8), vote('momentum', -0.8)] },
    { plan: mk('p2', 'sell', T + 5 * MIN, 2005, 1990), outcome: null, votes: [vote('trend', -0.8), vote('momentum', 0.8)] },
  ];
  const n = runNightly({ m5, now: T + DAY, trades: [], paper, memory: [], weights: {}, cfg: DEFAULTS });
  assert.deepEqual(n.paper.map(p => p.outcome.status), ['sl', 'sl']);
  assert.ok(n.weights.trend < 1, 'trend backed both losers');
  assert.ok(n.weights.momentum > 1, 'momentum opposed both losers');
  assert.ok(n.memory.some(m => m.kind === 'outcome' && m.r < 0));
  assert.ok(n.memory.some(m => m.kind === 'lesson'));
  assert.equal(n.reflection.paperA.n, 2);
});

test('nightly uses AI lessons when given', () => {
  const n = runNightly({ m5: [], now: U('2026-06-03T00:00:00'), trades: [], paper: [], memory: [], weights: {}, cfg: DEFAULTS,
    ai: { reflection: { lessons: ['บทเรียนจาก AI'] } } });
  assert.deepEqual(n.reflection.lessons, ['บทเรียนจาก AI']);
  assert.equal(n.reflection.source, 'ai');
});

test('CLI runs a synthetic backtest', () => {
  const r = spawnSync(process.execPath, ['gold/tools/backtest-cli.mjs', '--synthetic', '--days', '20', '--seed', '2'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /out\.risk/);
  assert.match(r.stdout, /สัญญาณเกรด/);
});
