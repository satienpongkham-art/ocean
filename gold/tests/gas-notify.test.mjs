import test from 'node:test'; import assert from 'node:assert/strict';
import { tgRequest, alertText, lockText, dayEndText, staleText, decideMessages, markSent, sendAll } from '../gas/notify.js';
import { withDefaults } from '../engine/config.js';

const U = (s) => Date.parse(s + 'Z');
const MIN = 60000, H = 60 * MIN;
const CFG = withDefaults({ brokerOffset: 1.5 });
const NOW = U('2026-12-15T06:00:00'); // Tue 13:00 Bangkok, market open
const fresh = () => ({ sent: {}, lockFor: null, dayEndFor: null, staleAt: null, lastError: null });
const OPEN = { locked: false, lockReason: null, lockedUntil: null, pausedUntil: null, tradesToday: 1, lossTodayPct: 0.4 };

function planA(extra) {
  return Object.assign({ id: 'p1', setup: 'trendPullback', side: 'buy', entryType: 'limit', entry: 3725.4, sl: 3718.2, tp1: 3736.2,
    tp2: 3743.4, lots: 0.05, grade: 'A', createdAt: NOW, validUntil: NOW + 45 * MIN, rr: 1.5,
    explanation: ['เกรด A · Buy', 'Entry …', 'สภาพตลาด: ขาขึ้น', 'เหตุผลของ setup: ย่อถึง EMA20', '• trend: EMA เรียงขึ้น',
      '• structure: ยืนเหนือแนวรับ', '• news: ไม่มีข่าว', '✓ RR 1.50'] }, extra || {});
}
const input = (o) => Object.assign({ plan: null, frame: null, brake: OPEN, now: NOW, cfg: CFG, priceAgeMin: 1, marketOpen: true }, o);
function tick(ns, o) {
  const d = decideMessages(ns, input(o));
  return { msgs: d.messages, ns: markSent(d.next, d.messages.map((m) => m.key), o.now || NOW) };
}

test('tgRequest posts HTML text to the bot', () => {
  const r = tgRequest('123:ABC', '42', 'hi');
  assert.equal(r.url, 'https://api.telegram.org/bot123:ABC/sendMessage');
  assert.deepEqual(JSON.parse(r.payload), { chat_id: '42', text: 'hi', parse_mode: 'HTML', disable_web_page_preview: true });
});

test('alertText shows broker prices, lots, Bangkok expiry and the top reasons', () => {
  const t = alertText(planA(), null, CFG);
  for (const bit of ['เกรด A', 'Buy', 'trendPullback', '3726.90', '3719.70', '3737.70', '3744.90', '0.05', '13:45',
    'EMA เรียงขึ้น', 'ยืนเหนือแนวรับ', 'ตามแผน ไม่ใช่คำสั่ง — กดเองใน MT5']) assert.ok(t.includes(bit), bit);
  assert.ok(!t.includes('ไม่มีข่าว'), 'only the top-2 reasons');
  assert.doesNotMatch(t, /NaN|undefined/);
  assert.match(alertText(planA({ setup: 'a<b', explanation: [] }), null, CFG), /a&lt;b/);
});

test('the same plan on consecutive ticks alerts once', () => {
  let s = tick(fresh(), { plan: planA() });
  assert.equal(s.msgs.length, 1); assert.equal(s.msgs[0].key, 'A|trendPullback|buy');
  s = tick(s.ns, { plan: planA({ id: 'p2', createdAt: NOW + 5 * MIN }), now: NOW + 5 * MIN });
  assert.equal(s.msgs.length, 0);
  s = tick(s.ns, { plan: planA({ id: 'p3', createdAt: NOW + 50 * MIN, validUntil: NOW + 95 * MIN }), now: NOW + 50 * MIN });
  assert.equal(s.msgs.length, 1, 'alerts again once the earlier plan window has passed');
});

test('a failed send is not marked, so the next tick tries again', () => {
  const d1 = decideMessages(fresh(), input({ plan: planA() }));
  const calls = [];
  const io = { http: { fetch(url, opts) { calls.push(url); return { code: 500, text: '{"ok":false,"description":"oops"}' }; } } };
  const r = sendAll(io, '123:SECRET', '42', d1.messages);
  assert.deepEqual(r.sentKeys, []); assert.ok(r.error && !r.error.includes('SECRET'));
  const ns = markSent(d1.next, r.sentKeys, NOW);
  const d2 = decideMessages(ns, input({ plan: planA(), now: NOW + 5 * MIN }));
  assert.equal(d2.messages.length, 1);
  const ok = { http: { fetch() { return { code: 200, text: '{"ok":true}' }; } } };
  const r2 = sendAll(ok, '123:SECRET', '42', d2.messages);
  assert.deepEqual(r2.sentKeys, ['A|trendPullback|buy']); assert.equal(r2.error, null);
});

test('while locked: no alerts and exactly one lock message per lock', () => {
  const locked = { ...OPEN, locked: true, lockReason: 'dailyLoss', lockedUntil: U('2026-12-15T22:00:00') };
  let s = tick(fresh(), { plan: planA(), brake: locked });
  assert.deepEqual(s.msgs.map((m) => m.key), ['lock|' + locked.lockedUntil]);
  assert.match(s.msgs[0].text, /ล็อกแล้ว/); assert.match(s.msgs[0].text, /05:00/);
  for (const k of [1, 2]) {
    s = tick(s.ns, { plan: planA(), brake: locked, now: NOW + k * 5 * MIN });
    assert.equal(s.msgs.length, 0);
  }
  const nextLock = { ...locked, lockedUntil: locked.lockedUntil + 24 * H };
  s = tick(s.ns, { brake: nextLock, now: NOW + 24 * H });
  assert.deepEqual(s.msgs.map((m) => m.key), ['lock|' + nextLock.lockedUntil]);
});

test('a pause after losses also blocks alerts', () => {
  const s = tick(fresh(), { plan: planA(), brake: { ...OPEN, pausedUntil: NOW + 30 * MIN } });
  assert.equal(s.msgs.length, 0);
});

test('only grade A plans that are still valid alert', () => {
  assert.equal(tick(fresh(), { plan: planA({ grade: 'B' }) }).msgs.length, 0);
  assert.equal(tick(fresh(), { plan: planA({ validUntil: NOW - MIN }) }).msgs.length, 0);
});

test('day-end reminder fires once at 23:00 Bangkok', () => {
  const at = (hhmm) => U('2026-12-15T' + hhmm + ':00') - 7 * H; // Bangkok clock → UTC
  let s = tick(fresh(), { now: at('22:59') });
  assert.equal(s.msgs.length, 0);
  s = tick(s.ns, { now: at('23:00') });
  assert.equal(s.msgs.length, 1); assert.match(s.msgs[0].key, /^dayend\|/); assert.match(s.msgs[0].text, /ปิดวัน/);
  s = tick(s.ns, { now: at('23:05') });
  assert.equal(s.msgs.length, 0);
  assert.equal(tick(fresh(), { now: at('23:00'), marketOpen: false }).msgs.length, 0, 'no reminder on a closed-market day');
});

test('stale prices alert at 20 minutes, then at most every 2 hours', () => {
  let s = tick(fresh(), { priceAgeMin: 19 });
  assert.equal(s.msgs.length, 0);
  s = tick(s.ns, { priceAgeMin: 20, now: NOW + MIN });
  assert.deepEqual(s.msgs.map((m) => m.key), ['stale']); assert.match(s.msgs[0].text, /20 นาที/);
  s = tick(s.ns, { priceAgeMin: 60, now: NOW + 41 * MIN });
  assert.equal(s.msgs.length, 0);
  s = tick(s.ns, { priceAgeMin: 140, now: NOW + 2 * H + MIN });
  assert.equal(s.msgs.length, 1);
  assert.equal(tick(fresh(), { priceAgeMin: 300, marketOpen: false }).msgs.length, 0);
});

test('texts are Thai and free of NaN', () => {
  for (const t of [lockText({ ...OPEN, locked: true, lockReason: 'maxTrades', lockedUntil: NOW + H }, CFG), dayEndText(OPEN, CFG), staleText(25)]) {
    assert.doesNotMatch(t, /NaN|undefined/); assert.match(t, /[฀-๿]/);
  }
});
