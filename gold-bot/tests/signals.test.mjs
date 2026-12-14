import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGas } from './load.mjs';
import { bar, series, fmtThai, thaiToMs } from './fixtures.mjs';

const g = loadGas(['Logic.js']);
const T = (iso) => thaiToMs(iso);
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const B = (h, l = 0) => ({ t: 0, o: h, h, l, c: h });

test('parseBars sorts ascending and parses date-only', () => {
  const bars = g.parseBars([
    bar('2026-12-14 15:00:00', 2, 3, 1, 2),
    bar('2026-12-14 14:45:00', 1, 2, 1, 1.5)
  ]);
  assert.ok(bars[0].t < bars[1].t);
  assert.equal(bars[0].c, 1.5);
  assert.equal(g.parseBars([bar('2026-12-14', 1, 2, 1, 1)])[0].t, Date.UTC(2026, 11, 14));
  assert.throws(() => g.parseBars([{ close: 'x' }]), /ข้อมูลแท่งไม่ถูกต้อง/);
  assert.throws(() => g.parseBars([]), /ข้อมูลแท่งไม่ถูกต้อง/);
});

test('lastClosedIndex excludes forming bar', () => {
  const bars = g.parseBars(series('2026-12-14 14:00:00', 15, 2, (i) => 100 + i));
  assert.equal(g.lastClosedIndex(bars, 15, T('2026-12-14 14:29')), 0);
  assert.equal(g.lastClosedIndex(bars, 15, T('2026-12-14 14:30')), 1);
  assert.equal(g.lastClosedIndex(bars, 15, T('2026-12-14 13:59')), -1);
});

test('ema seed', () => {
  const e = g.ema([1, 2, 3, 4], 3);
  assert.ok(Number.isNaN(e[0]) && Number.isNaN(e[1]));
  assert.equal(e[2], 2);
  assert.equal(e[3], 3);
});

test('swingLevels newest first and lookback', () => {
  const h4 = [1, 2, 5, 3, 4, 2, 1].map((h) => B(h, 0));
  const r = g.swingLevels(h4, 6, 5, 3);
  assert.equal(r.length, 1);
  assert.equal(r[0].price, 5);
  assert.equal(r[0].kind, 'H');
  assert.equal(g.swingLevels(h4, 6, 4, 3).length, 0); // j = i-lookback ถูกตัดออก
});

test('prevDayHL returns yesterday, null when none', () => {
  const d1 = g.parseBars([bar('2026-12-11', 1, 9, 0.5, 2), bar('2026-12-10', 1, 7, 0.4, 2)]);
  const r = g.prevDayHL(d1, T('2026-12-14 00:00'));
  assert.equal(r.h, 9);
  assert.equal(r.l, 0.5);
  assert.equal(g.prevDayHL(d1, T('2026-12-10 00:00')), null);
});

test('no lookahead on HTF', () => {
  const build = (lastClose) => {
    const h1 = g.parseBars(series('2026-12-11 07:00:00', 60, 80, (i) => 2000 + i)); // แท่งท้ายเปิด 14:00 วันที่ 14
    assert.equal(fmtThai(h1[79].t), '2026-12-14 14:00:00');
    h1[79].c = lastClose;
    return g.buildContext({ m15: [], h1, h4: [], d1: [] });
  };
  const at = T('2026-12-14 14:15'); // แท่ง 15m ปิด 14:15 ต้องใช้แท่ง H1 ที่ปิด 14:00 ไม่ใช่แท่ง 14:00-15:00
  assert.equal(g.marketView(build(2079), at).trendH1, 1);
  assert.equal(g.marketView(build(1), at).trendH1, 1);
  assert.equal(g.marketView(build(1), T('2026-12-14 15:00')).trendH1, -1); // เมื่อแท่งปิดแล้วจึงเห็นผล
});

// ---- Setup 1 end-to-end ----
// pins = จำนวนแท่ง pin bar ที่ต่อท้าย (แต่ละแท่งแตะ ema20 แล้วปิดเหนือ ema20)
function buildSetup1(lastOpenIso, pins = 1) {
  const lastOpen = T(lastOpenIso);
  const n = 60;
  const start = fmtThai(lastOpen - (n - 1) * 15 * 60000);
  const m15 = g.parseBars(series(start, 15, n - pins, (i) => 2090 + 0.2 * i));
  const closes = [];
  let c = 0;
  for (let p = 0; p < pins; p++) {
    const e1 = g.ema(m15.map((x) => x.c), 20).pop();
    c = e1 + 3;
    const t = lastOpen - (pins - 1 - p) * 15 * 60000;
    m15.push({ t, o: c - 0.5, h: c + 0.1, l: e1 - 0.2, c });
    closes.push(c);
  }
  const h1 = g.parseBars(series('2026-12-10 00:00:00', 60, 80, (i) => 2000 + i));
  const h4 = g.parseBars(series('2026-11-30 00:00:00', 240, 60, (i) => 1900 + 4 * i));
  const d1 = g.parseBars(series('2026-12-01', 1440, 10, (i) => 2000 + 10 * i));
  return { ctx: g.buildContext({ m15, h1, h4, d1 }), c, k: m15.length - 1 };
}

test('setup1 end-to-end', () => {
  const { ctx, c, k } = buildSetup1('2026-12-14 14:45'); // ปิด 15:00 วันจันทร์
  const s = g.signalAt(ctx, k);
  assert.ok(s);
  assert.equal(s.setup, 1);
  assert.equal(s.dir, 1);
  near(s.entry, c);
  near(s.sl, c - 5);
  near(s.tp, c + 10);
  assert.equal(s.day, '2026-12-14');
  assert.equal(s.closeT, T('2026-12-14 15:00'));
  assert.equal(g.signalAt(buildSetup1('2026-12-14 23:45').ctx, 59), null); // ปิด 24:00 อยู่นอกช่วง
  assert.equal(g.signalAt(buildSetup1('2026-12-19 14:45').ctx, 59), null); // วันเสาร์
});

test('one signal per day', () => {
  const { ctx, k } = buildSetup1('2026-12-14 14:45', 2); // สองแท่งที่เข้าเงื่อนไขในวันเดียวกัน
  assert.ok(g.signalAt(ctx, k - 1));
  assert.ok(g.signalAt(ctx, k));
  const all = g.scanSignals(ctx, k - 1, k, {});
  assert.equal(all.length, 1);
  assert.equal(all[0].k, k - 1);
  const used = { '2026-12-14': true };
  assert.equal(g.scanSignals(ctx, k - 1, k, used).length, 0);
  assert.deepEqual(Object.keys(used), ['2026-12-14']);
});

test('formatSignal exact', () => {
  assert.equal(
    g.formatSignal({ setup: 1, dir: 1, entry: 2001.2, sl: 1996.2, tp: 2011.2 }),
    'GoldBot Setup1 BUY XAU/USD @2001.20 SL 1996.20 TP 2011.20 | เสี่ยง ≈$50 ที่ 0.1 lot'
  );
  assert.ok(g.formatSignal({ setup: 3, dir: -1, entry: 1, sl: 2, tp: 0 }).startsWith('GoldBot Setup3 SELL XAU/USD @1.00'));
});

test('formatReady exact', () => {
  const now = T('2026-12-14 13:55');
  assert.equal(
    g.formatReady({ trendH4: 1, trendH1: -1, levels: [{ price: 2650.1 }, { price: 2633.4 }] }, now),
    'GoldBot ระบบพร้อม 14/12/2026 · เทรนด์ 4h ขึ้น · 1h ลง · แนว 2650.10 / 2633.40'
  );
  assert.ok(g.formatReady({ trendH4: 0, trendH1: 0, levels: null }, now).endsWith('4h ไม่ชัด · 1h ไม่ชัด · แนว -'));
});
