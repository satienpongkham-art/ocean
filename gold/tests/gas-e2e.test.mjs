import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { synthetic } from '../engine/synthetic.js';
import { PARTS } from '../engine/trace.js';
import { fakeGas } from './helpers/fake-gas.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = readFileSync(join(ROOT, 'apps-script', 'GoldDesk.gs'), 'utf8');
const U = (s) => Date.parse(s + 'Z');
const MIN = 60000;

// Seed 7, up 17 days then volatile 3 (Plan 1's acceptance data). The day watched: Thu 22:00 → Fri 21:00 UTC.
const SERIES = synthetic({ seed: 7, start: U('2026-06-01T00:00:00'), segments: [{ kind: 'up', days: 17 }, { kind: 'volatile', days: 3 }] });
const SETUP_AT = U('2026-06-18T21:30:00');           // during the daily break, before the day starts
const DAY_FROM = U('2026-06-18T22:05:30');           // 30 s after the first bar of the day closed
const DAY_TO = U('2026-06-19T21:00:30');             // the week's last bar closed at 21:00
const NIGHT_AT = U('2026-06-19T22:05:00');           // Saturday 05:05 Bangkok
const SECRETS = { TWELVEDATA_KEY: 'td-key-5a7b9c', GEMINI_KEY: 'gm-key-3e1f2a', TELEGRAM_TOKEN: '777000:tg-token-x9y8',
  TELEGRAM_CHAT_ID: '987654321' };
const APP_SECRET = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';   // the fake Utilities.getUuid() without dashes

const p2 = (n) => (n < 10 ? '0' : '') + n;
const fmt = (t) => { const d = new Date(t); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) + ' ' +
  p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ':00'; };
const gem = (obj) => ({ code: 200, text: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }) });
const AI_CHART_REASON = 'กราฟจาก AI';

function twelveData(url, now, series) {
  const n = Number(/outputsize=(\d+)/.exec(url)[1]);
  const m = /end_date=([^&]+)/.exec(url);
  const end = m ? Date.parse(decodeURIComponent(m[1]).replace(' ', 'T') + 'Z') : now;
  const page = series.filter((b) => b.t <= Math.min(now, end)).slice(-n).reverse();
  if (!page.length) return { code: 200, text: '{"code":400,"message":"No data is available on the specified dates.","status":"error"}' };
  return { code: 200, text: JSON.stringify({ meta: { symbol: 'XAU/USD' }, status: 'ok', values: page.map((b) => ({ datetime: fmt(b.t),
    open: b.o.toFixed(5), high: b.h.toFixed(5), low: b.l.toFixed(5), close: b.c.toFixed(5) })) }) };
}

function world(o) {
  o = o || {};
  const clock = { now: o.at || SETUP_AT };
  const series = o.series || SERIES;
  const http = (url, req) => {
    if (url.includes('api.twelvedata.com')) return twelveData(url, clock.now, series);
    if (url.includes('nfs.faireconomy.media')) {
      return { code: 200, text: JSON.stringify([{ title: 'Core CPI m/m', country: 'USD', date: '2026-06-19T08:30:00-04:00', impact: 'High',
        forecast: '0.3%', previous: '0.2%' }, { title: 'Bank Holiday', country: 'GBP', date: '2026-06-19T00:00:00-04:00', impact: 'Holiday' }]) };
    }
    if (url.includes('news.google.com')) return { code: 200, text: '<rss><item><title>Gold holds ahead of CPI</title></item></rss>' };
    if (url.includes('generativelanguage')) {
      const body = JSON.parse(req.payload);
      const props = body.generationConfig.responseSchema.properties;
      const image = body.contents[0].parts.some((p) => p.inlineData);
      if (props.score) return gem({ score: 0.3, confidence: 0.6, reason_th: image ? AI_CHART_REASON : 'ข่าวหนุนทองเล็กน้อย' });
      if (props.points_th) return gem({ points_th: ['โครงสร้างยังขึ้น'] });
      if (props.verdict) return gem({ verdict: 'long', viewReply_th: 'หลักฐานยังเอียงขาขึ้น' });
      if (props.lessons_th) return gem({ lessons_th: ['รอแท่งยืนยันก่อนเข้า'] });
      if (props.ok_th) return gem({ ok_th: 'พร้อม' });
      return { code: 400, text: '{}' };
    }
    if (url.includes('api.telegram.org')) {
      if (url.endsWith('/getMe')) return { code: 200, text: '{"ok":true,"result":{"username":"gd_test_bot"}}' };
      if (url.endsWith('/getUpdates')) return { code: 200, text: '{"ok":true,"result":[{"update_id":1,"message":{"chat":{"id":987654321}}}]}' };
      return { code: 200, text: '{"ok":true,"result":{}}' };
    }
    return { code: 404, text: '' };
  };
  const g = fakeGas({ props: o.props === undefined ? SECRETS : o.props, http, answers: o.answers });
  const ctx = vm.createContext(Object.assign({}, g.globals, { __clock: clock }));
  vm.runInContext(SRC, ctx);
  vm.runInContext('Date.now = function () { return __clock.now; };', ctx);
  return { ctx, clock, rec: g.rec, props: g.props };
}

const json = (out) => JSON.parse(out.getContent());
const cells = (rec) => Object.values(rec.sheets).flatMap((s) => s.data.flat());
const sent = (rec) => rec.calls.filter((c) => c.url.includes('/sendMessage')).map((c) => JSON.parse(c.opts.payload).text);

test('one trading day through the Apps Script entry points', () => {
  const w = world();
  w.ctx.setup();
  assert.equal(w.props.APP_SECRET, APP_SECRET);
  assert.ok(w.rec.logs.some((l) => l.includes(APP_SECRET)), 'APP_SECRET is logged once for the user to copy');
  for (let t = DAY_FROM; t <= DAY_TO; t += 5 * MIN) {
    w.clock.now = t;
    if (t === DAY_FROM) { // the user's view of the day, sent from the app before the first tick
      const okView = json(w.ctx.doPost({ postData: { contents: JSON.stringify({ key: APP_SECRET, action: 'view', text: 'วันนี้น่าจะขึ้น' }) } }));
      assert.equal(okView.ok, true);
    }
    w.ctx.onWatch();
  }
  w.clock.now = NIGHT_AT;
  w.ctx.onNightly();

  const st = json(w.ctx.doGet({ parameter: { key: APP_SECRET, action: 'state' } }));
  assert.equal(st.ok, true, st.error);
  const missing = PARTS.filter((p) => !(st.parts[p] && st.parts[p].at > 0));
  assert.deepEqual(missing, [], 'parts that never ran');
  const frames = w.rec.sheets.frames.data.slice(1);
  assert.ok(frames.length >= 20, 'about one frame per hour: ' + frames.length);
  assert.ok(frames.some((r) => r[6] === 'ai'), 'at least one AI frame');
  assert.equal(st.view.reply, 'หลักฐานยังเอียงขาขึ้น');

  const texts = sent(w.rec);
  assert.ok(texts.length >= 1, 'the day-end reminder at least');
  assert.equal(new Set(texts).size, texts.length, 'no Telegram text sent twice');

  const secrets = Object.values(SECRETS).concat([APP_SECRET]);
  for (const c of w.rec.calls.filter((c) => !c.url.includes('api.telegram.org'))) {
    for (const s of secrets) assert.ok(!c.url.includes(s), 'secret in URL ' + c.url.slice(0, 60));
  }
  for (const v of cells(w.rec)) for (const s of secrets) assert.ok(!String(v).includes(s), 'secret in a Sheet cell');
  assert.ok(!JSON.stringify(st).includes(SECRETS.TWELVEDATA_KEY) && !JSON.stringify(st).includes(APP_SECRET), 'no secret in the API');

  const stateWrites = w.rec.writes.filter((x) => x.sheet === 'state');
  assert.ok(stateWrites.length > 276, 'state written every tick');
  assert.deepEqual(stateWrites.filter((x) => !x.locked), [], 'state writes outside the lock');
  assert.equal(w.rec.nestedLocks, 0);
  assert.equal(w.rec.lockDepth, 0, 'every lock released');

  const bad = json(w.ctx.doPost({ postData: { contents: JSON.stringify({ key: 'wrong', action: 'view', text: 'x' }) } }));
  assert.equal(bad.ok, false); assert.match(bad.error, /รหัสลับ/);
});

test('grade-A plans on a trending day reach Telegram once each', () => {
  const up = synthetic({ seed: 11, start: U('2026-09-07T00:00:00'), segments: [{ kind: 'up', days: 40 }] });
  const w = world({ series: up, at: U('2026-10-07T06:00:00') });
  w.ctx.setup();
  for (let t = U('2026-10-07T06:05:30'); t <= U('2026-10-07T14:00:30'); t += 5 * MIN) { w.clock.now = t; w.ctx.onWatch(); }
  const texts = sent(w.rec);
  const alerts = texts.filter((t) => t.includes('เกรด A'));
  assert.ok(alerts.length >= 1, 'at least one grade-A alert');
  assert.equal(new Set(texts).size, texts.length, 'no Telegram text sent twice');
  const graded = w.rec.sheets.signals.data.slice(1).filter((r) => r[2] === 'A');
  assert.ok(alerts.length <= graded.length, alerts.length + ' alerts for ' + graded.length + ' A signals');
});

test('chart PNG unavailable → chartPng_ returns null, frames still come and in.chart uses the rules', () => {
  const w = world();
  w.ctx.setup();
  assert.equal(w.ctx.chartPng_({ h1: SERIES.slice(-120), h4: SERIES.slice(-60) }), null);
  for (let t = DAY_FROM; t <= DAY_FROM + 60 * MIN; t += 5 * MIN) { w.clock.now = t; w.ctx.onWatch(); }
  const st = json(w.ctx.doGet({ parameter: { key: APP_SECRET, action: 'state' } }));
  assert.ok(w.rec.sheets.frames.data.length >= 2, 'header + at least one frame');
  assert.ok(st.parts['in.chart'].at > 0);
  assert.notEqual(st.parts['in.chart'].summary, AI_CHART_REASON);
  const gemini = w.rec.calls.filter((c) => c.url.includes('generativelanguage'));
  assert.ok(gemini.length > 0);
  assert.ok(gemini.every((c) => !c.opts.payload.includes('inlineData')), 'no image sent to Gemini');
});

test('setup twice keeps one pair of triggers and the existing APP_SECRET', () => {
  const w = world({ props: Object.assign({}, SECRETS, { APP_SECRET: 'keep-me-123' }) });
  w.ctx.setup(); w.ctx.setup();
  assert.equal(w.props.APP_SECRET, 'keep-me-123');
  const byFn = (fn) => w.rec.triggers.filter((t) => t.fn === fn);
  assert.equal(byFn('onWatch').length, 1); assert.equal(byFn('onWatch')[0].every, '5m');
  assert.equal(byFn('onNightly').length, 1);
  assert.deepEqual([byFn('onNightly')[0].every, byFn('onNightly')[0].atHour, byFn('onNightly')[0].tz], ['1d', 5, 'Asia/Bangkok']);
  for (const tab of ['state', 'config', 'frames', 'signals', 'trades', 'outcomes', 'memory', 'lessons', 'weights', 'metrics', 'trace']) {
    assert.ok(w.rec.sheets[tab], 'tab ' + tab);
    assert.equal(w.rec.sheets[tab].frozen, 1);
  }
  assert.ok(!w.rec.logs.some((l) => l.includes('keep-me-123')), 'an existing secret is not logged again');
});

test('fresh install without Script Properties: onWatch records the error, the API answers in Thai', () => {
  const w = world({ props: {} });
  w.clock.now = DAY_FROM;
  w.ctx.onWatch();
  assert.equal(w.rec.calls.length, 0, 'no network without keys');
  const row = w.rec.sheets.state.data.find((r) => r[0] === 'state');
  assert.match(JSON.parse(row.slice(2).join('')).status.error, /TWELVEDATA_KEY/);
  const r = json(w.ctx.doGet({ parameter: { key: 'x', action: 'state' } }));
  assert.equal(r.ok, false); assert.match(r.error, /APP_SECRET/);
  assert.equal(json(w.ctx.doGet({ parameter: { action: 'ping' } })).ok, true);
});

test('selfTest finds and stores the Telegram chat id and logs a Thai report', () => {
  const props = Object.assign({}, SECRETS); delete props.TELEGRAM_CHAT_ID;
  const w = world({ props });
  w.ctx.setup();
  w.ctx.selfTest();
  assert.equal(w.props.TELEGRAM_CHAT_ID, '987654321');
  const report = w.rec.logs.join('\n');
  assert.match(report, /✅ ราคา Twelve Data/);
  assert.match(report, /✅ Gemini/);
  assert.match(report, /✅ Telegram/);
  assert.ok(!report.includes(SECRETS.GEMINI_KEY) && !report.includes(SECRETS.TELEGRAM_TOKEN));
});

test('kv reads inside the lock see what another run wrote after this run cached it', () => {
  const w = world();
  w.ctx.setup();
  const io = w.ctx.gasIo_();
  assert.ok(io.kv.get('state'));
  io.kv.set('probe', { v: 1 });
  const sh = w.rec.sheets.state;
  const row = sh.data.find((r) => r[0] === 'probe');
  row[2] = JSON.stringify({ v: 2 }); // another execution rewrote it
  assert.equal(JSON.stringify(io.lock(() => io.kv.get('probe'))), '{"v":2}');
  const long = 'x'.repeat(130000);
  io.lock(() => io.kv.set('big', { long }));
  assert.equal(w.ctx.gasIo_().kv.get('big').long.length, 130000);
  io.lock(() => io.kv.set('big', { long: 'short' }));
  assert.equal(w.ctx.gasIo_().kv.get('big').long, 'short', 'stale chunks are cleared');
});

// ---------- เมนู Gold Desk ใน Sheet (ติดตั้งโดยไม่ต้องเข้าหน้าตั้งค่า Apps Script) ----------
const ok = (text) => ({ text, button: 'OK' });
const TD_NEW = 'a1b2c3d4e5f60718293a4b5c6d7e8f90', GM_NEW = 'AIzaSyFakeKey_1234567890abcdef', TG_NEW = '7012345678:AAFakeToken_abcdefghij12345';

test('onOpen adds the Gold Desk menu and every item runs a real function', () => {
  const w = world({ props: {} });
  w.ctx.onOpen();
  assert.equal(w.rec.menus.length, 1);
  const m = w.rec.menus[0];
  assert.equal(m.caption, 'Gold Desk');
  assert.ok(m.items.length >= 4, 'keys, setup, test, show secret');
  for (const it of m.items) assert.equal(typeof w.ctx[it.fn], 'function', it.label + ' → ' + it.fn);
});

test('menu "ใส่ key" saves the three keys from prompt boxes and never shows them back', () => {
  const w = world({ props: {}, answers: [ok('  ' + TD_NEW + ' '), ok(GM_NEW), ok(TG_NEW)] });
  w.ctx.menuKeys();
  assert.equal(w.rec.prompts.length, 3);
  assert.equal(w.props.TWELVEDATA_KEY, TD_NEW);
  assert.equal(w.props.GEMINI_KEY, GM_NEW);
  assert.equal(w.props.TELEGRAM_TOKEN, TG_NEW);
  const shown = w.rec.alerts.map((a) => a.title + a.text).join('\n') + w.rec.prompts.map((p) => p.title + p.text).join('\n');
  for (const k of [TD_NEW, GM_NEW, TG_NEW]) assert.ok(!shown.includes(k), 'a key was shown back');
  assert.match(shown, /ตั้งค่าครั้งแรก/, 'points at the next step');
});

test('menu "ใส่ key": blank keeps the old value, a bad token is refused, cancel stops', () => {
  const w = world({ props: { TWELVEDATA_KEY: 'old-td-key-123456' }, answers: [ok(''), ok(GM_NEW), ok('not a token')] });
  w.ctx.menuKeys();
  assert.equal(w.props.TWELVEDATA_KEY, 'old-td-key-123456');
  assert.equal(w.props.GEMINI_KEY, GM_NEW);
  assert.equal(w.props.TELEGRAM_TOKEN, undefined);
  assert.match(w.rec.alerts.at(-1).text, /TELEGRAM_TOKEN/);
  assert.ok(w.rec.prompts[0].text.includes('เว้นว่าง'), 'says a blank keeps the saved key');
  const c = world({ props: {}, answers: [ok(TD_NEW), { text: GM_NEW, button: 'CANCEL' }] });
  c.ctx.menuKeys();
  assert.equal(c.props.TWELVEDATA_KEY, TD_NEW);
  assert.equal(c.props.GEMINI_KEY, undefined);
  assert.equal(c.rec.prompts.length, 2, 'stops at cancel');
});

test('menu "ตั้งค่าครั้งแรก" runs setup and shows the app secret and the history fetched', () => {
  const w = world();
  w.ctx.menuSetup();
  assert.equal(w.props.APP_SECRET, APP_SECRET);
  assert.ok(w.rec.triggers.some((t) => t.fn === 'onWatch'));
  const a = w.rec.alerts.at(-1);
  assert.ok(a.text.includes(APP_SECRET));
  assert.match(a.text, /ดึงประวัติราคาแล้ว \d+ แท่ง/);
  assert.ok(w.rec.toasts.length >= 1, 'says it takes a while');
});

test('menu "ทดสอบระบบ" shows the self-test report; "แสดงรหัสลับ" shows the secret or the next step', () => {
  const w = world();
  w.ctx.menuSelfTest();
  assert.match(w.rec.alerts.at(-1).text, /✅ Gemini/);
  w.ctx.menuShowSecret();
  assert.match(w.rec.alerts.at(-1).text, /ตั้งค่าครั้งแรก/);
  w.ctx.setup();
  w.ctx.menuShowSecret();
  assert.ok(w.rec.alerts.at(-1).text.includes(APP_SECRET));
});
