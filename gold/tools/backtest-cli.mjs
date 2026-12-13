#!/usr/bin/env node
// Gold Desk backtest CLI.
//   node gold/tools/backtest-cli.mjs --synthetic [--days 60] [--seed 1] [--ablation]
//   node gold/tools/backtest-cli.mjs --csv path/to/xauusd_5m.csv [--ablation]
import { readFileSync } from 'node:fs';
import { DEFAULTS } from '../engine/config.js';
import { synthetic } from '../engine/synthetic.js';
import { parseCandlesCsv } from '../engine/csv.js';
import { PARTS, PART_LABELS } from '../engine/trace.js';
import { runBacktest, runAblation, MINIMAL_PARTS, NEUTRAL } from '../engine/backtest.js';
import { runNightly } from '../engine/nightly.js';

const USAGE = 'ใช้: node gold/tools/backtest-cli.mjs (--synthetic [--days N] [--seed S] | --csv ไฟล์.csv) [--ablation]';
const WARMUP_DAYS = 15;                 // calendar days that cover cfg.warmupBars5m (3000 bars) incl. weekends
const PATTERN = [['up', 7], ['range', 5], ['down', 7], ['range', 5], ['volatile', 2]];

function args(argv) {
  const a = { synthetic: false, csv: null, days: 60, seed: 1, ablation: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--synthetic') a.synthetic = true;
    else if (k === '--ablation') a.ablation = true;
    else if (k === '--csv') a.csv = argv[++i];
    else if (k === '--days') a.days = Number(argv[++i]);
    else if (k === '--seed') a.seed = Number(argv[++i]);
    else throw new Error('ไม่รู้จัก ' + k);
  }
  if (a.synthetic === !!a.csv) throw new Error('เลือก --synthetic หรือ --csv อย่างใดอย่างหนึ่ง');
  if (!(a.days > 0) || !Number.isInteger(a.seed)) throw new Error('--days ต้องมากกว่า 0 และ --seed เป็นจำนวนเต็ม');
  return a;
}

function syntheticSeries(days, seed) {
  const segments = [];
  let left = days + WARMUP_DAYS, k = 0;
  while (left > 0) {
    const [kind, d] = PATTERN[k++ % PATTERN.length];
    segments.push({ kind, days: Math.min(d, left) });
    left -= d;
  }
  return synthetic({ seed, start: Date.parse('2026-01-05T00:00:00Z'), segments });
}

const pct = (x) => (x * 100).toFixed(1) + '%';
const r2 = (x) => (x >= 0 ? '+' : '') + x.toFixed(2) + 'R';
const pf = (x) => (x === Infinity ? '∞' : x.toFixed(2));
const day = (t) => new Date(t).toISOString().slice(0, 10);

function metricRows(m, curve) {
  const end = curve.length ? curve[curve.length - 1].equity : DEFAULTS.equity;
  return [
    ['ไม้', String(m.n)], ['ชนะ', pct(m.winRate)], ['expectancy', r2(m.expectancy)], ['รวม', r2(m.sumR)],
    ['sharpe ต่อไม้', m.sharpe.toFixed(2)], ['max drawdown', m.maxDrawdownR.toFixed(2) + 'R'], ['profit factor', pf(m.profitFactor)],
    ['equity', '$' + DEFAULTS.equity.toFixed(2) + ' → $' + end.toFixed(2)],
  ].map(([k, v]) => '  ' + k.padEnd(16) + v);
}

function main() {
  let a;
  try { a = args(process.argv.slice(2)); } catch (e) { console.error(e.message + '\n' + USAGE); process.exit(2); }
  const cfg = DEFAULTS;
  let m5, source;
  if (a.csv) {
    try { m5 = parseCandlesCsv(readFileSync(a.csv, 'utf8')); } catch (e) { console.error('อ่าน CSV ไม่ได้: ' + e.message); process.exit(1); }
    source = 'CSV ' + a.csv;
  } else {
    m5 = syntheticSeries(a.days, a.seed);
    source = 'synthetic seed ' + a.seed + ' · ทดสอบ ~' + a.days + ' วัน (+ warmup ' + WARMUP_DAYS + ' วัน)';
  }
  if (m5.length <= cfg.warmupBars5m) {
    console.error('ข้อมูลน้อยเกินไป: ' + m5.length + ' แท่ง ต้องมากกว่า ' + cfg.warmupBars5m + ' แท่ง (warmup)');
    process.exit(1);
  }

  const out = [];
  out.push('Gold Desk — backtest XAUUSD 5m');
  out.push('ข้อมูล: ' + source + ' · ' + m5.length + ' แท่ง · ช่วงทดสอบ ' + day(m5[cfg.warmupBars5m].t) + ' → ' + day(m5[m5.length - 1].t) + ' (UTC)');
  const ab = a.ablation ? runAblation({ m5, cfg, extraParts: Object.keys(NEUTRAL).filter((p) => p !== 'a2' && p !== 'in.backtest') }) : null;
  const bt = ab ? ab.full : runBacktest({ m5, cfg });

  out.push('', 'ผลลัพธ์ (ไม้ที่ผู้ใช้จำลองเข้าตามแผนเกรด A)');
  out.push(...metricRows(bt.metrics, bt.equityCurve));
  const by = {};
  for (const t of bt.trades) by[t.setup] = (by[t.setup] || 0) + 1;
  out.push('  ตาม setup       ' + (Object.keys(by).map((s) => s + ' ' + by[s]).join(' · ') || '-'));
  out.push('', 'สัญญาณเกรด A ' + bt.gradeCounts.A + ' · B ' + bt.gradeCounts.B + ' · C ' + bt.gradeCounts.C
    + ' (นับสัญญาณใหม่ ไม่นับซ้ำทุกแท่ง)');

  // One nightly pass at the end shows a-2 tuning on in.backtest, which the bar-by-bar backtest never runs.
  const night = runNightly({ m5, now: m5[m5.length - 1].t + 300000, trades: bt.trades, paper: bt.paper, memory: [],
    weights: bt.weights, cfg, tuneGrids: { trendPullback: [{ slAtr: 1.2 }, { slAtr: 2.0 }] } });
  const tune = night.tuned.trendPullback;
  out.push('จูน trendPullback (รอบกลางคืน 1 ครั้ง): ' + (tune.accepted ? 'ใช้ค่าใหม่ ' + JSON.stringify(tune.chosen) : 'คงค่าเดิม')
    + ' · test: เดิม ' + r2(tune.testExpectancy.current) + ' / ตัวเลือก ' + r2(tune.testExpectancy.chosen));

  out.push('', 'สมมติฐาน');
  for (const s of bt.assumptions) out.push('  - ' + s);
  out.push('  - ผล backtest ไม่ใช่การรับประกันกำไร');

  const cov = {};
  for (const p of PARTS) cov[p] = bt.coverage[p];
  for (const e of night.trace.entries) cov[e.part]++;
  out.push('', 'ส่วนที่ทำงาน 26 ส่วน (จำนวนครั้ง: backtest + รอบกลางคืน)');
  for (const p of PARTS) out.push('  ' + p.padEnd(12) + String(cov[p]).padStart(7) + '  ' + PART_LABELS[p]);
  const zero = PARTS.filter((p) => !(cov[p] > 0));
  out.push('  ' + (zero.length ? 'ยังไม่ทำงาน: ' + zero.join(', ') : 'ครบทั้ง 26 ส่วน'));

  if (ab) {
    out.push('', 'Ablation: ปิดส่วนต่างๆ แล้วเทียบผล (minimal = ' + MINIMAL_PARTS.join(', ') + ')');
    const row = (name, m, note) => '  ' + name.padEnd(14) + String(m.n).padStart(5) + r2(m.expectancy).padStart(10)
      + pct(m.winRate).padStart(8) + pf(m.profitFactor).padStart(7) + (note ? '  ' + note : '');
    out.push('  ' + 'ชุด'.padEnd(14) + 'ไม้'.padStart(5) + 'expect.'.padStart(10) + 'ชนะ'.padStart(8) + 'PF'.padStart(7));
    out.push(row('full', ab.full.metrics), row('minimal', ab.minimal.metrics));
    for (const p of Object.keys(ab.perPart)) out.push(row('ปิด ' + p, ab.perPart[p].metrics, NEUTRAL[p]));
  }
  console.log(out.join('\n'));
}

main();
